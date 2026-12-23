/**
 * What every material of the scene shares: the fog of war. How dark and how
 * faded each hex is sits in a small texture in axial coordinates (one texel a
 * hex); bilinear filtering makes its edges soft, and values glide to their
 * new ones over a moment. The shaders read it at the point's place on the
 * ground, so walls, furniture and figures darken with the floor they stand on.
 */
import {
  Color,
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
import { celLine, celShader, type CelKind } from "./cel.ts";
import { keepDarks, lampShader, type Shaft } from "./lamplight.ts";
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
  /** Adds the fog to a material's shader, with the figure extras where asked. */
  patch<M extends Material>(material: M, extras?: FigureShade): M;
}

/** Per-figure uniforms: a colour laid over it (a hit), how see-through it is, its outline's width. */
export interface FigureShade {
  tint: IUniform<Vector4>;
  fade: IUniform<number>;
  /** Pushes the surface out along its normals: the dark hull that outlines a figure. */
  outline?: number;
  /** Cel shading for this kind of painted surface (cel.ts), or its outline. */
  cel?: CelKind;
}

/** Values glide at this rate per second. */
const GLIDE = 7;

/** From this much light on, times its own colour, a figure hardly gets any brighter (GLSL). */
const BRIGHTEST = "1.5";

export function createFogField(shaft: Shaft): FogField {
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
  const uMemory: IUniform<Color> = { value: new Color(0.55, 0.68, 1) };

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
    patch(material, extras) {
      const outline = extras?.outline;
      const cel = extras?.cel;
      if (extras) material.userData.turn = FIGURE_TURN;
      material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
        Object.assign(shader.uniforms, { uFog, uFogOn, uFogGrid, uMemory });
        const place = !extras && material instanceof MeshLambertMaterial;
        if (place) lampShader(shader, shaft);
        if (extras) Object.assign(shader.uniforms, { uTint: extras.tint, uFade: extras.fade });
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            varying vec2 vGround;
            varying float vHigh;
            ${extras ? "attribute float glow; varying float vGlow;" : ""}
            ${outline !== undefined ? "attribute vec3 hull;" : ""}`,
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            ${extras ? "vGlow = glow;" : ""}
            ${outline === undefined ? "" : cel ? celLine(cel) : `transformed += hull * ${outline.toFixed(4)};`}`,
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
            }`,
          );
        if (cel && outline === undefined) {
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
            ${extras ? "uniform vec4 uTint; uniform float uFade; varying float vGlow;" : ""}`,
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
            `${
              extras && outline === undefined && !cel
                ? `{
              // Next to a fire the light is held back, or pale clothes and skin would bleach.
              vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(0.06));
              float most = max(lit.r, max(lit.g, lit.b));
              if (most > ${BRIGHTEST}) outgoingLight *= (${BRIGHTEST} + (most - ${BRIGHTEST}) * 0.12) / most;
            }
            outgoingLight += diffuseColor.rgb * pow(1.0 - clamp(normal.z, 0.0, 1.0), 3.0) * 0.35;`
                : ""
            }
            ${extras && outline === undefined ? "outgoingLight += diffuseColor.rgb * vGlow * 2.2;" : ""}
            ${extras ? "outgoingLight = mix(outgoingLight, uTint.rgb, uTint.a);" : ""}
            if (uFogOn > 0.5) {
              float r = vGround.y / 1.5;
              float q = vGround.x / 1.7320508 - r * 0.5;
              vec4 fog = texture2D(uFog, (vec2(q, r) - uFogGrid.xy + 0.5) / uFogGrid.zw);
              vec3 memory = uMemory * dot(outgoingLight, vec3(0.3, 0.59, 0.11));
              outgoingLight = mix(memory, outgoingLight, fog.g) * fog.r;
            }
            #include <opaque_fragment>`,
          );
      };
      const key = `ds-${extras ? "figure" : "place"}-${outline ?? "surface"}-${cel ?? ""}`;
      material.customProgramCacheKey = () => key;
      return material;
    },
  };
}
