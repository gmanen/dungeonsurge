/**
 * What every material of the scene shares: the fog of war. How dark and how
 * faded each hex is sits in a small texture in axial coordinates (one texel a
 * hex); bilinear filtering makes its edges soft, and values glide to their
 * new ones over a moment. The shaders read it at the point's place on the
 * ground, so walls, furniture and figures darken with the floor they stand on.
 */
import {
  DataTexture,
  LinearFilter,
  MeshLambertMaterial,
  RGBAFormat,
  Vector4,
  type IUniform,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Hex } from "@dungeonsurge/core";
import {
  celLine,
  celShader,
  createGlow,
  createPools,
  type CelKind,
  type Glow,
  type Pools,
} from "./cel.ts";
import { keepDarks, lampShader, type Shaft } from "./lamplight.ts";
import { createMurk, MURK, type Murk } from "./murk.ts";
import { createTones, type Tones } from "./tones.ts";
import { FIGURE_TURN } from "./turns.ts";

export interface FogField {
  /** Axial bounds of the hexes that will be set. */
  setBounds(minQ: number, minR: number, maxQ: number, maxR: number): void;
  /** `light` 0 (black) to 1; `color` 0 (a grey memory) to 1. */
  set(hex: Hex, light: number, color: number): void;
  /** Moves what is shown towards what was set. */
  update(seconds: number): void;
  /** Off: everything is shown (the sandbox's arena). */
  setOn(on: boolean): void;
  /** Draws something as if there were no fog: a picture of somebody, not of the place they stand in. */
  without(draw: () => void): void;
  /** Adds the fog to a material's shader, with the figure extras where asked. */
  patch<M extends Material>(material: M, extras?: FigureShade): M;
}

/** Per figure: how see-through it is, and what is painted. */
export interface FigureShade {
  fade: IUniform<number>;
  /** Pushes the surface out along its normals: the dark hull that outlines a figure. */
  outline?: boolean;
  /** A second hull behind the first, for the edge round somebody struck: its colour, and how thick it is. */
  edge?: IUniform<Vector4>;
  /** 1: all of it is in its light tone. */
  flat?: IUniform<number>;
  /** 0: what shines by itself (eyes) has gone out. */
  lit?: IUniform<number>;
  /** The points carry how dark and how wide their outline is: one outline for all of a figure (joined.ts). */
  inked?: boolean;
  /** Cel shading for this kind of painted surface (cel.ts), or its outline. */
  cel: CelKind;
}

/** Values glide at this rate per second. */
const GLIDE = 7;

export function createFogField(
  shaft: Shaft,
  murk: Murk = createMurk(),
  glow: Glow = createGlow(),
  tones: Tones = createTones(),
  pools: Pools = createPools(),
): FogField {
  let data = new Uint8Array(4);
  let shown = new Float32Array(2);
  let wanted = new Float32Array(2);
  let width = 1;
  let height = 1;
  let moving = false;
  const texture = (): DataTexture => {
    const t = new DataTexture(data, width, height, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const uFog: IUniform<DataTexture> = { value: texture() };
  const uFogOn: IUniform<number> = { value: 0 };
  const uFogGrid: IUniform<Vector4> = { value: new Vector4(0, 0, 1, 1) };

  return {
    setBounds(minQ, minR, maxQ, maxR) {
      width = maxQ - minQ + 3;
      height = maxR - minR + 3;
      uFogGrid.value.set(minQ - 1, minR - 1, width, height);
      data = new Uint8Array(width * height * 4);
      shown = new Float32Array(width * height * 2);
      wanted = new Float32Array(width * height * 2);
      uFog.value.dispose();
      uFog.value = texture();
      moving = true;
    },
    set(hex, light, color) {
      const x = hex.q - uFogGrid.value.x;
      const y = hex.r - uFogGrid.value.y;
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const i = (y * width + x) * 2;
      if (wanted[i] === light && wanted[i + 1] === color) return;
      wanted[i] = light;
      wanted[i + 1] = color;
      moving = true;
    },
    update(seconds) {
      if (!moving) return;
      moving = false;
      const t = 1 - Math.exp(-GLIDE * seconds);
      for (let i = 0; i < shown.length; i++) {
        const gap = (wanted[i] as number) - (shown[i] as number);
        if (gap === 0) continue;
        if (Math.abs(gap) < 0.004) shown[i] = wanted[i] as number;
        else {
          shown[i] = (shown[i] as number) + gap * t;
          moving = true;
        }
      }
      for (let i = 0; i < shown.length / 2; i++) {
        data[i * 4] = 255 * (shown[i * 2] as number);
        data[i * 4 + 1] = 255 * (shown[i * 2 + 1] as number);
      }
      uFog.value.needsUpdate = true;
    },
    setOn(on) {
      uFogOn.value = on ? 1 : 0;
    },
    without(draw) {
      const was = uFogOn.value;
      const lamps = pools.uPoolsStrong.value;
      uFogOn.value = pools.uPoolsStrong.value = 0;
      try {
        draw();
      } finally {
        uFogOn.value = was;
        pools.uPoolsStrong.value = lamps;
      }
    },
    patch(material, extras) {
      const outline = extras?.outline ?? false;
      const edge = extras?.edge;
      const cel = extras?.cel;
      const inked = extras?.inked ?? false;
      if (extras) material.userData.turn = FIGURE_TURN;
      material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
        Object.assign(shader.uniforms, { uFog, uFogOn, uFogGrid });
        Object.assign(shader.uniforms, { uMurkView: murk.view, uMurkMiddle: murk.middle });
        Object.assign(shader.uniforms, { uHaze: tones.uHaze, uMemory: tones.uMemory });
        const place = !extras && material instanceof MeshLambertMaterial;
        if (place) lampShader(shader, shaft, tones);
        if (extras) Object.assign(shader.uniforms, { uFade: extras.fade });
        if (extras) {
          shader.uniforms.uFlat = extras.flat ?? { value: 0 };
          shader.uniforms.uLit = extras.lit ?? { value: 1 };
        }
        if (edge) shader.uniforms.uEdge = edge;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec2 vGround;
            varying float vHigh;
            ${extras ? "attribute float glow; varying float vGlow;" : ""}
            ${outline ? "attribute vec3 hull;" : ""}
            ${inked ? "attribute vec4 ink; varying vec3 vInk;" : ""}
            ${edge ? "uniform vec4 uEdge;" : ""}`,
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            ${extras ? "vGlow = glow;" : ""}
            ${inked ? "vInk = ink.rgb;" : ""}
            ${outline && cel ? celLine(inked ? null : cel, edge ? "(1.0 + uEdge.w)" : "1.0") : ""}`,
          )
          .replace(
            "#include <project_vertex>",
            `#include <project_vertex>
            {
              vec4 ground = vec4(transformed, 1.0);
              #ifdef USE_INSTANCING
                ground = instanceMatrix * ground;
              #endif
              ground = modelMatrix * ground;
              vGround = ground.xz;
              vHigh = ground.y;
              ${
                edge
                  ? `// Set back, so that only what sticks out all round shows; not into the floor.
              vec4 back = projectionMatrix * vec4(mvPosition.xyz - vec3(0.0, 0.0, min(0.3, max(0.0, vHigh))), 1.0);
              gl_Position.z = back.z / back.w * gl_Position.w;`
                  : outline && cel
                    ? `// A little behind the surface it goes round: between locks of hair that touch it would show as specks.
              vec4 back = projectionMatrix * vec4(mvPosition.xyz - vec3(0.0, 0.0, min(${inked ? "(ink.w < 0.0 ? 0.09 : 0.02)" : "0.02"}, max(0.0, vHigh))), 1.0);
              gl_Position.z = back.z / back.w * gl_Position.w;`
                    : ""
              }
            }`,
          );
        if (cel && !outline) {
          Object.assign(shader.uniforms, glow, pools);
          celShader(shader, cel);
          shader.fragmentShader = keepDarks(shader.fragmentShader, 0.6);
        }
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec2 vGround;
            varying float vHigh;
            uniform sampler2D uFog;
            uniform float uFogOn;
            uniform vec4 uFogGrid;
            uniform vec3 uMemory;
            ${MURK}
            ${extras ? "uniform float uFade; varying float vGlow; uniform float uFlat; uniform float uLit;" : ""}
            ${inked ? "varying vec3 vInk;" : ""}
            ${edge ? "uniform vec4 uEdge;" : ""}`,
          )
          .replace(
            "#include <clipping_planes_fragment>",
            `#include <clipping_planes_fragment>
            ${
              extras
                ? `if (uFade < 0.99) {
              // See-through as a fine screen of holes: no sorting needed.
              vec2 cell = floor(mod(gl_FragCoord.xy, 4.0));
              float order = mod(cell.x * 5.0 + cell.y * 9.0 + floor(cell.y * 0.5) * 3.0, 16.0);
              if ((order + 0.5) / 16.0 > uFade) discard;
            }`
                : ""
            }`,
          )
          .replace(
            "#include <opaque_fragment>",
            `${inked ? "outgoingLight *= vInk;" : ""}
            ${extras && !outline ? "outgoingLight *= mix(1.0, mix(0.07, 1.0, uLit), min(1.0, vGlow * 2.0)); outgoingLight += diffuseColor.rgb * vGlow * 2.2 * uLit;" : ""}
            ${edge ? "outgoingLight = uEdge.rgb;" : ""}
            if (uFogOn > 0.5) {
              float r = vGround.y / 1.5;
              float q = vGround.x / 1.7320508 - r * 0.5;
              vec4 fog = texture2D(uFog, (vec2(q, r) - uFogGrid.xy + 0.5) / uFogGrid.zw);
              ${
                extras
                  ? ""
                  : `// Nobody has seen it yet: it looks like the dark behind it, but must not hide a lit floor.
              if (fog.r < 0.02) discard;`
              }
              vec3 memory = uMemory * dot(outgoingLight, vec3(0.3, 0.59, 0.11));
              outgoingLight = mix(memory, outgoingLight, fog.g);
              // Most of the picture is in full sight: the haze is worked out only where it shows.
              if (fog.r < 0.999) outgoingLight = mix(dsMurk(), outgoingLight, fog.r);
            }
            #include <opaque_fragment>`,
          );
      };
      const key = `ds-${extras ? "figure" : "place"}-${edge ? "edge" : outline ? "line" : "surface"}-${inked ? "inked" : (cel ?? "")}`;
      material.customProgramCacheKey = () => key;
      return material;
    },
  };
}
