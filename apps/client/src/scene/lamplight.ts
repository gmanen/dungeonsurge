/**
 * How a place is lit: like a painted background, not like a photograph. A
 * lamp gives a small pool of light in two tones with an edge between them,
 * hot next to the flame and amber further out, and a faint brown beyond.
 * What no lamp reaches is nearly black, with a hint of blue. The moon comes
 * in only where the roof has a hole: one pale shaft, with its own shadows.
 * Figures are lit apart from this, so that they can be told from the dark.
 * The colours of all this are the biome's (tones.ts).
 */
import {
  AdditiveBlending,
  Mesh,
  PlaneGeometry,
  ShaderChunk,
  ShaderMaterial,
  Vector2,
  Vector4,
  type IUniform,
  type Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Hue } from "./models/scenery.ts";
import type { Tones } from "./tones.ts";
import { BEAM_TURN } from "./turns.ts";

/**
 * The tone mapping takes the darks' weakest colour away, so that dark stone
 * turns orange and dark cloth garish. What it will take, or a `share` of it, is
 * added first (GLSL, before it).
 */
const trueDarks = (share: number): string => /* glsl */ `
    #ifdef TONE_MAPPING
    {
      float dsLeast = max(0.0, min(gl_FragColor.r, min(gl_FragColor.g, gl_FragColor.b)) * toneMappingExposure);
      float dsBack = dsLeast < 0.04 ? sqrt(dsLeast / 6.25) - dsLeast : 0.04;
      gl_FragColor.rgb += dsBack * ${share.toFixed(2)} / toneMappingExposure;
    }
    #endif`;

export const TRUE_DARKS = trueDarks(1);

/** How a lamp's reach (in scene units) is written into its light's `distance`, which figures are lit by too. */
export const reachOf = (radius: number): number => radius * 3 + 4;

/** Where the shaft falls on the floor (x, z), how wide it is, and how bright. */
export interface Shaft {
  spot: IUniform<Vector4>;
  /** How far it moves sideways for each unit of height. */
  lean: IUniform<Vector2>;
  /** Small lamps on walls: for each its place and reach, then the way its wall faces (x, z), with 1 as y for a cold light, and how bright it is. */
  lamps: IUniform<Vector4[]>;
  /** 1 where the finest strokes are drawn too; 0 saves their cost at every point. */
  fine: IUniform<number>;
}

/** So many small lamps are lit at once. */
const LAMPS = 6;
/** They are out of the picture this far from its middle (scene units), and dim on the way there. */
const LAMPS_FAR = 15;

interface WallLamp {
  at: readonly [number, number, number];
  radius: number;
  onWall?: readonly [number, number];
  hue?: Hue | undefined;
}

/** Lights the small lamps nearest to the middle of the view. */
export function paintLamps(
  lamps: readonly Vector4[],
  fires: readonly WallLamp[],
  x: number,
  z: number,
  clock: number,
  /** No more than this many: each costs a little at every point of the picture. */
  most = LAMPS,
): void {
  const near = fires
    .flatMap(({ at, radius, onWall, hue }) =>
      // One that reaches further counts as nearer.
      onWall && radius > 0
        ? [
            {
              at,
              radius,
              onWall,
              hue,
              far: Math.hypot(at[0] - x, at[2] - z) / Math.max(1, radius / 4),
            },
          ]
        : [],
    )
    .sort((a, b) => a.far - b.far);
  // The first one left out is dark, and so is whichever is about to change places with it.
  const edge = Math.min(LAMPS_FAR, near[most]?.far ?? LAMPS_FAR);
  for (let i = 0; i < LAMPS; i++) {
    const place = lamps[i * 2] as Vector4;
    const way = lamps[i * 2 + 1] as Vector4;
    const lamp = i < most ? near[i] : undefined;
    if (!lamp || lamp.far >= edge) {
      way.w = 0;
      continue;
    }
    const flicker = 0.94 + Math.sin(clock * 9 + lamp.at[0] * 5) * 0.03;
    place.set(...lamp.at, lamp.radius);
    way.set(
      lamp.onWall[0],
      lamp.hue === "pale" ? 1 : 0,
      lamp.onWall[1],
      Math.min(1, (edge - lamp.far) / 2) * flicker,
    );
  }
}

export const createShaft = (): Shaft => ({
  spot: { value: new Vector4(0, 0, 1, 0) },
  lean: { value: new Vector2() },
  lamps: { value: Array.from({ length: LAMPS * 2 }, () => new Vector4(0, 0, 0, 0)) },
  fine: { value: 1 },
});

/**
 * Below 1 inside the shaft. A roof does not open in one neat hole: light comes
 * through where stones are gone, past what is left of the beams.
 */
const HOLE = /* glsl */ `
  float dsGap(vec2 p, vec2 at, float wide, float salt) {
    p -= at;
    float a = atan(p.y, p.x);
    float rim = 0.88 + 0.12 * sin(a * 2.0 + salt) + 0.09 * sin(a * 3.0 + salt * 2.3) + 0.06 * sin(a * 5.0 + salt * 0.7);
    rim += 0.03 * sin(a * 9.0 + sin(a * 4.0) * 1.5);
    return length(p) / (rim * wide);
  }
  float dsHole(vec2 from) {
    vec2 p = from / uShaft.z;
    float gap = dsGap(p, vec2(-0.08, 0.04), 0.76, 0.7);
    gap = min(gap, dsGap(p, vec2(0.72, -0.42), 0.34, 2.9));
    gap = min(gap, dsGap(p, vec2(-0.5, 0.82), 0.27, 4.4));
    gap = min(gap, dsGap(p, vec2(0.66, 0.52), 0.17, 1.7));
    // A beam across it, not quite straight.
    float beam = abs(dot(p, vec2(0.52, 0.85)) - 0.5 + 0.035 * sin(p.x * 5.0 + 1.0));
    return max(gap, 1.2 - max(0.0, beam - 0.035) * 9.0);
  }`;

const PARS = /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
uniform vec4 uShaft;
uniform vec2 uLean;
uniform float uFine;
uniform vec4 uLamps[${LAMPS * 2}];
uniform vec3 uHot, uLamp, uFaint, uEmbers, uCaps, uPale, uBounce, uNightUp, uNightSide, uBlocks;
${HOLE}
/** The brightest lamp counts, not the sum: pools stay pools where they meet. */
float dsLamp = 0.0;
/** How near the flame of a small lamp is: 1 beside it, 0 from about a block away. */
float dsCore = 0.0;
float dsFar = 0.0;
/** How much of the light comes from embers, and from pale caps. */
vec2 dsHue = vec2(0.0);
float dsMoon = 0.0;
// There are lights to go through.
#define RE_Direct
void dsFire(const in float reach, const in float away, const in float facing, const in float shadow, const in float strength, const in float level, const in vec2 hue) {
  // A small pool on the floor, and on a wall no more than two or three blocks round the lamp.
  float near = max(0.0, 1.0 - away / (reach * mix(0.66, 0.74, level))) * (1.0 - 0.16 * level);
  float turned = smoothstep(-0.15, 0.75, facing);
  float lamp = near * (0.25 + 0.75 * turned) * shadow * strength;
  float far = max(0.0, 1.0 - away / (reach * 2.1));
  float glow = far * far * (0.35 + 0.65 * turned) * (0.45 + 0.55 * shadow) * strength;
  // The colour of whichever lamp is the brighter here, without a seam between them.
  float ours = lamp + glow * 0.3 + 1e-4;
  float theirs = dsLamp + dsFar * 0.3 + 1e-4;
  dsHue = mix(dsHue, hue, ours * ours / (ours * ours + theirs * theirs));
  dsLamp = max(dsLamp, lamp);
  dsFar = max(dsFar, glow);
}
`;

const swap = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`three.js changed its light loops: see lamplight.ts`);
  return text.replace(from, to);
};

/** three.js's own loops, for their shadows; what they add up is ours. */
const CALL =
  "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const [HEAD, ...REST] = ShaderChunk.lights_fragment_begin.split(CALL);
const LIGHTS =
  // The tones follow the shape; its fine relief only roughens their edges.
  "vec3 dsForm = normalize(mix(normalize(vNormal), normal, 0.28));\n" +
  swap(
    `${HEAD}`,
    "getPointLightInfo( pointLight, geometryPosition, directLight );",
    `getPointLightInfo( pointLight, geometryPosition, directLight );
    directLight.color = vec3(1.0);`,
  ) +
  /* glsl */ `if (directLight.visible) {
      vec3 dsTo = pointLight.position - geometryPosition;
      // Its colour's brightness carries the flicker and the lighting up.
      float dsReach = (pointLight.distance - 4.0) / 3.0;
      float dsBurn = clamp(pointLight.color.r / (9.0 + dsReach * 3.0), 0.0, 1.15);
      // How high it hangs counts for less than how far off it is: a torch held up still lights the floor.
      vec3 dsAloft = viewMatrix[1].xyz;
      float dsLevel = max(0.0, dot(dsForm, dsAloft));
      dsTo -= dsAloft * dot(dsTo, dsAloft) * 0.6 * dsLevel;
      dsFire(dsReach, length(dsTo), dot(dsForm, directLight.direction), directLight.color.r, dsBurn, dsLevel, vec2(1.0 - smoothstep(0.17, 0.33, pointLight.color.g / max(pointLight.color.r, 1e-4)), smoothstep(0.4, 0.9, pointLight.color.b / max(pointLight.color.r, 1e-4))));
    }` +
  REST.join(CALL)
    .replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      "getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color = vec3(1.0);",
    )
    .replaceAll(
      CALL,
      "dsMoon = directLight.color.r * smoothstep(0.02, 0.12, dot(geometryNormal, directLight.direction));",
    );

/** The small lamps, after the real ones: no shadows, only the wall that each hangs on. */
const WALL_LAMPS = /* glsl */ `
    for (int i = 0; i < ${LAMPS}; i++) {
      vec4 dsPlace = uLamps[i * 2];
      vec4 dsWay = uLamps[i * 2 + 1];
      // The lit ones come first.
      if (dsWay.w <= 0.0) break;
      vec3 dsTo = dsPlace.xyz - vec3(vGround.x, vHigh, vGround.y);
      float dsSquare = dot(dsTo, dsTo);
      // Without the finest strokes, its faint glow ends sooner too.
      if (dsSquare > dsPlace.w * dsPlace.w * mix(2.0, 4.4, uFine) || dot(dsTo.xz, dsWay.xz) > 0.9) continue;
      float dsAway = sqrt(dsSquare);
      dsCore = max(dsCore, (1.0 - smoothstep(0.3, 1.0, dsAway)) * dsWay.w * (1.0 - dsWay.y));
      // Nothing behind its wall is lit.
      float dsBefore = smoothstep(-0.9, -0.6, -dot(dsTo.xz, dsWay.xz));
      float dsEnd = mix(1.0 - smoothstep(1.2, 2.0, dsSquare / (dsPlace.w * dsPlace.w)), 1.0, uFine);
      vec3 dsWorldForm = (vec4(dsForm, 0.0) * viewMatrix).xyz;
      float dsLevel = max(0.0, dsWorldForm.y);
      dsFire(dsPlace.w, dsAway, dot(dsWorldForm, dsTo / dsAway), dsBefore, dsWay.w * dsEnd, dsLevel, vec2(0.0, dsWay.y));
    }`;

/** Lights a surface of a place (a Lambert material) this way. Needs `vGround` and `vHigh`. */
export function lampShader(
  shader: WebGLProgramParametersWithUniforms,
  shaft: Shaft,
  tones: Tones,
): void {
  Object.assign(shader.uniforms, tones, {
    uShaft: shaft.spot,
    uLean: shaft.lean,
    uLamps: shaft.lamps,
    uFine: shaft.fine,
  });
  shader.fragmentShader = swap(
    swap(shader.fragmentShader, "#include <lights_lambert_pars_fragment>", PARS),
    "#include <lights_fragment_begin>",
    LIGHTS + WALL_LAMPS,
  );
  shader.fragmentShader = swap(
    shader.fragmentShader,
    "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
    /* glsl */ `
    // The edges between the tones wander a little, as a brush would leave them.
    float dsBrush = (sin(vGround.x * 5.1 + sin(vGround.y * 3.7 + vHigh * 4.0)) + sin(vGround.y * 6.3 + vHigh * 5.0 + sin(vGround.x * 4.3))) * 0.02;
    if (uFine > 0.5) dsBrush += (sin(vGround.x * 13.0 + sin(vGround.y * 9.0) * 1.6 + vHigh * 7.0) + sin(vGround.y * 17.0 - vHigh * 11.0 + sin(vGround.x * 11.0))) * 0.008;
    float dsV = dsLamp + dsBrush * step(0.02, dsLamp);
    float dsW = fwidth(dsV) * 0.6 + 0.012;
    float dsSky = smoothstep(0.3, 0.5, dot(normal, viewMatrix[1].xyz));
    // Pale things, bone and paper, would glare next to a flame or in the shaft.
    float dsGlare = smoothstep(0.14, 0.5, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
    vec3 dsTint = mix(mix(vec3(1.0), uEmbers, dsHue.x), uCaps, dsHue.y);
    vec3 dsLight = mix(uNightSide, uNightUp, dsSky);
    dsLight += uFaint * dsTint * dsFar * 2.0;
    // How sharply the shape turns here: flat is 0, a pillar about 2, an edge 10 and more.
    vec3 dsSide = normalize(vNormal);
    float dsTurn = length(fwidth(dsSide)) / max(length(fwidth(vViewPosition)), 1e-5);
    // What is round has a thin pale edge on its left, so that it is no black hole in the dark.
    float dsEdge = smoothstep(0.62, 0.74, -dsSide.x) * smoothstep(0.9, 1.8, dsTurn) * (1.0 - dsSky);
    // The dark is not even: large shapes of it lie over the floor and climb the walls.
    vec2 dsAt = vGround + vec2(vHigh * 0.7, vHigh * 0.4);
    float dsPart = sin(dsAt.x * 0.78 + sin(dsAt.y * 0.61) * 1.5) + sin(dsAt.y * 0.92 + sin(dsAt.x * 0.53 + 1.7) * 1.4) + dsBrush * 5.0;
    if (uFine > 0.5) dsPart += 0.5 * sin(dsAt.x * 1.9 + dsAt.y * 0.7 + sin(dsAt.y * 2.3));
    dsLight *= mix(0.6, 1.12, smoothstep(-0.7, 0.4, dsPart));
    // A little more falls from above on the left: without it, every stone out of the light is flat.
    float dsOver = dot(normal, viewMatrix[1].xyz) - normal.x * 0.3;
    dsLight *= mix(clamp(1.0 + 1.1 * dsOver, 0.5, 1.7), 1.0, dsSky);
    #ifdef BLOCKS
      // Light tells the blocks of a wall apart; out of it, their own tones must, so those count for more
      // there. The foot of a wall is darker (dungeon.ts), which is not the blocks' doing.
      float dsOwn = dot(vColor.rgb, vec3(0.3, 0.59, 0.11)) / (0.4 + 0.6 * clamp(vHigh * 2.7, 0.0, 1.0));
      dsLight *= mix(clamp(pow(dsOwn / dot(uBlocks, vec3(0.3, 0.59, 0.11)), 1.3), 0.55, 1.6), 1.0, dsSky);
    #endif
    dsLight += uNightUp * 2.2 * dsEdge;
    dsLight = mix(dsLight, uLamp * dsTint * (0.62 + 0.75 * dsV), smoothstep(0.2 - dsW, 0.2 + dsW, dsV));
    dsLight = mix(dsLight, uHot * dsTint * (0.7 + 0.45 * dsV) * (1.0 - 0.45 * dsGlare), smoothstep(0.5 - dsW, 0.5 + dsW, dsV));
    // The stone right behind a small lamp is hotter still, and the edges near it catch the flame.
    float dsRim = 0.0;
    if (uFine > 0.5 && dsV > 0.02) {
      dsLight += uHot * dsTint * (0.75 * smoothstep(0.3 - dsW, 0.3 + dsW, dsCore + dsBrush * 2.0) + 0.3 * dsCore);
      dsRim = smoothstep(4.0, 9.0, dsTurn) * smoothstep(0.3, 0.55, dsV);
      dsLight += uHot * dsTint * 0.8 * dsRim;
    }
    if (uShaft.w > 0.0) {
      float dsIn = dsHole(vGround - uLean * vHigh - uShaft.xy);
      float dsPale = (1.0 - smoothstep(0.985, 1.015, dsIn)) * dsMoon;
      // Where a lamp is brighter, the shaft takes its strength but keeps its own colour.
      vec3 dsDay = uPale * (1.0 - 0.68 * dsGlare) * mix(0.42, 1.0, dsSky);
      dsDay *= max(1.0, dot(dsLight, vec3(0.3, 0.59, 0.11)) / dot(dsDay, vec3(0.3, 0.59, 0.11)));
      dsLight = mix(dsLight, dsDay, dsPale * uShaft.w);
      // What it lights up throws a little of it back.
      dsLight += uBounce * uShaft.w * (1.0 - smoothstep(0.8, 2.6, dsIn)) * (1.0 - dsPale);
    }
    // Where it turns sharply, a board's edge or a stone's, runs a drawn line: the colour of the
    // thing itself, darkened.
    float dsInk = smoothstep(9.0, 22.0, dsTurn);
    // And where it turns away from the eye.
    dsInk = max(dsInk, smoothstep(0.86, 0.94, 1.0 - abs(dsSide.z)));
    dsInk *= (1.0 - 0.35 * smoothstep(0.5, 0.9, dsV)) * (1.0 - 0.75 * dsRim);
    vec3 outgoingLight = diffuseColor.rgb * dsLight * mix(vec3(1.0), vec3(0.2, 0.13, 0.13), dsInk) + totalEmissiveRadiance;`,
  );
  shader.fragmentShader = keepDarks(shader.fragmentShader);
}

/** Adds the true darks, or a `share` of them, to a shader that is tone mapped. */
export function keepDarks(fragment: string, share = 1): string {
  return swap(
    fragment,
    "#include <tonemapping_fragment>",
    `${trueDarks(share)}
    #include <tonemapping_fragment>`,
  );
}

/** How high up the light of the shaft can be seen in the dust. */
const HIGH = 7;

/** The dust in the shaft: a flat, see-through shape that faces the camera. */
export function createBeam(shaft: Shaft, time: IUniform<number>, tones: Tones): Mesh {
  const material = new ShaderMaterial({
    uniforms: { uShaft: shaft.spot, uLean: shaft.lean, uTime: time, uDust: tones.uDust },
    vertexShader: /* glsl */ `
      uniform vec4 uShaft; uniform vec2 uLean; varying vec2 vAt;
      void main() {
        vAt = vec2(position.x * 2.0, position.y + 0.5);
        float high = vAt.y * ${HIGH.toFixed(1)};
        vec4 mid = viewMatrix * vec4(uShaft.x + uLean.x * high, high, uShaft.y + uLean.y * high, 1.0);
        vec3 along = normalize((viewMatrix * vec4(uLean.x, 1.0, uLean.y, 0.0)).xyz);
        vec3 aside = normalize(cross(along, vec3(0.0, 0.0, 1.0)));
        mid.xyz += aside * position.x * 2.0 * uShaft.z * 1.02;
        gl_Position = projectionMatrix * mid;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uShaft; uniform float uTime; uniform vec3 uDust; varying vec2 vAt;
      void main() {
        float x = vAt.x;
        float sides = 1.0 - smoothstep(0.55, 1.0, abs(x));
        // Streaks, where the hole's rim lets more or less through.
        float streaks = 0.72 + 0.16 * sin(x * 9.0 + 1.0) + 0.12 * sin(x * 21.0 + sin(uTime * 0.13) * 1.5);
        float ends = smoothstep(0.0, 0.22, vAt.y) * (1.0 - smoothstep(0.35, 1.0, vAt.y));
        gl_FragColor = vec4(uDust * sides * streaks * ends * 0.055 * uShaft.w, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending,
    depthWrite: false,
    // It would end in a line where it goes through something.
    depthTest: false,
  });
  material.userData.turn = BEAM_TURN;
  const beam = new Mesh(new PlaneGeometry(1, 1, 1, 8), material);
  beam.frustumCulled = false;
  return beam;
}

/** Aims the shaft along the moon's light. */
export function leanWith(shaft: Shaft, moon: Vector3, target: Vector3): void {
  const high = moon.y - target.y;
  shaft.lean.value.set((moon.x - target.x) / high, (moon.z - target.z) / high);
}
