/**
 * How the town is lit: by a low sun, in two flat tones with a crisp edge
 * between them. What the sun does not reach is no darkness but a colour of its
 * own, cooler. Round fires and lanterns the shade turns warm. All its colours
 * are the city's (city.json), so that another hour of the day is other numbers.
 */
import {
  Color,
  MathUtils,
  type IUniform,
  type MeshBasicMaterial,
  type MeshLambertMaterial,
  type Texture,
  Vector2,
  type Vector3,
  type Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Town, TownLight } from "@dungeonsurge/content";
import { YAW } from "./iso.ts";

/**
 * The light of lamps and windows on the ground, a picture in the scene's directions, `wide` to either side.
 * Red and green: the way to where it comes from (0.5: none). Blue: how much. Alpha: how high up that is, `GLOW_HIGH` being 1.
 */
export interface GlowPicture {
  readonly map: Texture;
  readonly wide: number;
}
export const GLOW_HIGH = 8;

type Tone = "uEdge" | "uSun" | "uShade" | "uSky" | "uBelow" | "uGlow" | "uHaze";
export type Daylight = Readonly<Record<Tone, IUniform<Color>>> &
  Readonly<Record<"uColour" | "uHazy" | "uGlowWide" | "uOutside", IUniform<number>>> & {
    readonly uAir: IUniform<Vector2>;
    readonly uGlowing: IUniform<Texture>;
  };

/** `air`: how far from the entrance the haze begins and ends. `outside`: what is high up are roofs under the sky. */
export function daylight(
  light: TownLight,
  air: Town["air"],
  glow: GlowPicture,
  outside = true,
): Daylight {
  const of = (color: string, strong: number) => ({
    value: new Color(color).multiplyScalar(strong),
  });
  return {
    uSun: of(light.sun, light.sunLight),
    uEdge: of(light.edge, 1),
    uShade: of(light.shade, light.shadeLight),
    uSky: of(light.sky, light.shadeLight),
    uBelow: of(light.deep, light.shadeLight),
    uGlow: of(light.lamp, light.lampLight),
    uHaze: of(light.haze, 1),
    uColour: { value: light.colour },
    uHazy: { value: light.hazy },
    uAir: { value: new Vector2(air.from, air.to) },
    uGlowing: { value: glow.map },
    uGlowWide: { value: glow.wide },
    uOutside: { value: outside ? 1 : 0 },
  };
}

/** From 0 by day, when lamps are too weak to be seen, to 1: as `dsDusk` below. */
export const duskOf = (light: TownLight): number =>
  MathUtils.smoothstep(new Color(light.lamp).r * light.lampLight, 1, 1.5);

const LAMPS = 6;

/** The air between: houses far behind the square, and beside it, pale into it. */
const HAZE = /* glsl */ `
uniform vec3 uHaze;
uniform float uHazy;
uniform vec2 uAir;
vec3 dsHaze(vec3 color) {
  return mix(color, uHaze, uHazy * smoothstep(uAir.x, uAir.y, length(vWorld.xz)));
}
`;

/** Those a house must not hide: where they are, how far it is open for them (0 to 1), and the way to the eye. */
export interface InSight {
  people: IUniform<Vector4[]>;
  eye: IUniform<Vector3>;
  /** What is lower than this stays. */
  low: IUniform<number>;
}
export const IN_SIGHT = 4;

/** A round hole in what stands between them and the eye. */
const HOLE = /* glsl */ `
uniform vec4 uPeople[${IN_SIGHT}];
uniform vec3 uEye;
uniform float uLow;
float dsHole() {
  float hole = 9.0;
  if (vWorld.y < uLow) return hole;
  for (int i = 0; i < ${IN_SIGHT}; i++) {
    vec4 dsWho = uPeople[i];
    if (dsWho.w <= 0.01) continue;
    vec3 dsFrom = vWorld - dsWho.xyz;
    float dsAlong = dot(dsFrom, uEye);
    if (dsAlong > 0.15) hole = min(hole, length(dsFrom - uEye * dsAlong) / (1.6 * dsWho.w));
  }
  return hole + sin(vWorld.x * 5.0 + vWorld.y * 3.0) * 0.012 + sin(vWorld.z * 6.0 - vWorld.y * 4.0) * 0.012;
}
`;
const OPEN = /* glsl */ `void main() {
  float dsOpen = dsHole();
  if (dsOpen < 1.0) discard;`;

const PLACED = /* glsl */ `#include <project_vertex>
      {
        vec4 dsPlaced = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          dsPlaced = instanceMatrix * dsPlaced;
        #endif
        #ifdef USE_BATCHING
          dsPlaced = batchingMatrix * dsPlaced;
        #endif
        vWorld = (modelMatrix * dsPlaced).xyz;
      }`;

/** What shines by itself opens like the wall it is in. */
export function opened(
  material: MeshBasicMaterial,
  sight: InSight,
  { uHaze, uHazy, uAir }: Daylight,
): MeshBasicMaterial {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uPeople: sight.people,
      uEye: sight.eye,
      uLow: sight.low,
      uHaze,
      uHazy,
      uAir,
    });
    shader.vertexShader = swap(
      swap(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec3 vWorld;"),
      "#include <project_vertex>",
      PLACED,
    );
    shader.fragmentShader = swap(
      swap(
        shader.fragmentShader,
        "void main() {",
        `varying vec3 vWorld;\n${HAZE}\n${HOLE}\n${OPEN}`,
      ),
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb = dsHaze(diffuseColor.rgb);",
    );
  };
  material.customProgramCacheKey = () => "ds-town-glow";
  return material;
}

const PARS = /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
uniform vec3 uEdge, uSun, uShade, uSky, uBelow, uGlow;
uniform vec4 uLamps[${LAMPS * 2}];
uniform sampler2D uGlowing;
uniform float uGlowWide, uOutside;
varying vec3 vWorld;
`;

/** Nine even samples: three.js scatters its own, and the hard edge here would show the grain of that. */
const CAST = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float dsCastOn(sampler2DShadow map, vec2 size, float bias, vec3 at) {
  at.z += bias;
  if (any(lessThan(at.xy, vec2(0.0))) || any(greaterThan(at, vec3(1.0)))) return 1.0;
  // A drawn edge is not a ruled one.
  at.xy += (vec2(sin(vWorld.x * 3.1 + sin(vWorld.z * 2.3) * 1.4), sin(vWorld.z * 3.7 + sin(vWorld.x * 2.9) * 1.3)) * 1.6 + vec2(sin(vWorld.z * 11.0), sin(vWorld.x * 12.0)) * 0.5) / size;
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    sum += textureLod(map, vec3(at.xy + vec2(x, y) * 1.6 / size, at.z), 0.0);
  return sum / 9.0;
}
#endif
`;

/** Only whether the sun gets here: what is made of it stands below. */
const LIGHTS = /* glsl */ `
  // The tones follow the shape; its fine relief only roughens their edges.
  vec3 dsForm = normalize(mix(normalize(vNormal), normal, 0.2));
  float dsLit = dot(dsForm, directionalLights[0].direction);
  float dsReached = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow dsCast = directionalLightShadows[0];
    // A broad face the sun grazes would throw stripes of shadow on itself.
    if (receiveShadow && dsLit > 0.0) dsReached = dsCastOn(directionalShadowMap[0], dsCast.shadowMapSize, dsCast.shadowBias * mix(6.0, 1.0, smoothstep(0.15, 0.6, dsLit)), vDirectionalShadowCoord[0].xyz);
  #endif
`;

const TONES = /* glsl */ `
  float dsDusk = smoothstep(1.0, 1.5, uGlow.r);
  float dsBrush = (sin(vWorld.x * 5.1 + sin(vWorld.z * 3.7 + vWorld.y * 4.0)) + sin(vWorld.z * 6.3 + vWorld.y * 5.0 + sin(vWorld.x * 4.3))) * 0.02;
  float dsTold = dsLit + dsBrush;
  float dsSoft = fwidth(dsTold) * 0.7 + 0.015;
  float dsSunny = smoothstep(0.16 - dsSoft, 0.16 + dsSoft, dsTold) * smoothstep(0.38, 0.62, dsReached);
  vec3 dsUpward = viewMatrix[1].xyz;
  float dsUp = dot(dsForm, dsUpward);
  // Flat ground sees all of the sky, a roof only some of it.
  vec3 dsLight = mix(uShade, uSky, smoothstep(0.6, 0.95, dsUp));
  // The bright ground throws a little back at what stands on it.
  dsLight += uSun * 0.09 * (1.0 - smoothstep(0.0, 2.6, vWorld.y)) * (1.0 - max(0.0, dsUp));
  // A face that looks straight at the sun is a little brighter than one it grazes.
  dsLight = mix(dsLight, uSun * (0.86 + 0.16 * smoothstep(0.45, 0.75, dsTold)), dsSunny);
  // Light that turns to shade glows for a moment in a colour of its own: on the ground and on walls. On a roof it looks like a halo.
  float dsRoof = smoothstep(0.2, 0.35, dsUp) * smoothstep(1.0, 1.4, vWorld.y);
  float dsTurned = dsReached * (1.0 - dsReached) * 4.0 * step(0.16, dsTold) * (1.0 - dsRoof);
  dsLight += uEdge * 0.4 * smoothstep(0.25, 0.9, dsTurned) * (1.0 - 0.6 * dsSunny);
  // In the evening a roof takes a little of the cold sky: more towards its ridge, and more on the side that looks away from the eye.
  float dsRidge = dsRoof * dsDusk * smoothstep(2.5, 9.0, vWorld.y + dsBrush * 8.0);
  dsLight += vec3(0.05, 0.085, 0.14) * dsRidge * (1.0 + 1.2 * smoothstep(0.55, 0.9, dsUp) + smoothstep(0.55, 0.25, dsForm.z));
  // Below the ground it gets cold, step by step.
  float dsDown = smoothstep(0.1, -2.9, vWorld.y + dsBrush * 4.0);
  dsLight = mix(dsLight, uBelow * (1.1 - 0.62 * dsDown), dsDown * mix(1.0, 0.45, dsSunny));
  vec3 dsFire = vec3(0.0);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec4 dsAt = uLamps[i * 2];
    vec4 dsWay = uLamps[i * 2 + 1];
    if (dsWay.w <= 0.0) break;
    vec3 dsTo = dsAt.xyz - vWorld;
    float dsAway = length(dsTo);
    float dsNear = max(0.0, 1.0 - dsAway / dsAt.w) * (0.45 + 0.55 * smoothstep(-0.2, 0.5, dot(dsForm, normalize((viewMatrix * vec4(dsTo, 0.0)).xyz)))) + dsBrush * 0.35;
    float dsEdge = 0.02;
    dsFire += uGlow * dsWay.w * (1.0 - 0.7 * dsSunny) * (0.3 * smoothstep(0.02, 0.5, dsNear) + 0.4 * smoothstep(0.26 - dsEdge, 0.26 + dsEdge, dsNear) + 0.5 * smoothstep(0.56 - dsEdge, 0.56 + dsEdge, dsNear));
  }
  // Lamps and lit windows, by day too weak to be seen.
  if (dsDusk > 0.0) {
    vec3 dsWays = (vec4(dsForm, 0.0) * viewMatrix).xyz;
    // A wall is lit by what lies before it, not behind.
    vec4 dsGlow = texture2D(uGlowing, (vWorld.xz + dsWays.xz * 0.5) / (2.0 * uGlowWide) + 0.5);
    float dsHigh = dsGlow.a * ${GLOW_HIGH.toFixed(1)};
    vec2 dsFrom = dsGlow.rg * 2.0 - 1.0;
    float dsFaces = dot(dsWays, normalize(vec3(dsFrom.x, 0.25 * (dsHigh - vWorld.y), dsFrom.y) + 1e-4));
    float dsNear = dsGlow.b * mix(smoothstep(-0.25, 0.55, dsFaces), 1.0, smoothstep(0.8, 0.95, dsWays.y) * step(vWorld.y, dsHigh));
    dsNear = max(0.0, dsNear * (1.0 - smoothstep(0.6, 3.6, vWorld.y - dsHigh)) + dsBrush * 0.5 * dsGlow.b);
    // It fades out softly, with one faint step near the lamp as a brush would leave it.
    dsFire += uGlow * dsDusk * (0.72 * dsNear + 0.1 * smoothstep(0.42, 0.47, dsNear));
  }
  // On the ground lamplight takes the place of the violet shade: added to it, it would come out pink, and red on the floor warns of a blow.
  float dsFloor = smoothstep(0.9, 0.97, dsUp) * (1.0 - smoothstep(0.35, 0.9, abs(vWorld.y)));
  // The open ground would be the largest bright patch of the day: its sun is a little calmer and less gold, and thin clouds pass over it in wide, soft patches.
  float dsCloud = sin(vWorld.x * 0.115 + sin(vWorld.z * 0.083) * 1.7 + 0.8) + sin(vWorld.z * 0.137 + sin(vWorld.x * 0.071 + 2.0) * 1.9) + 0.35 * sin((vWorld.x + vWorld.z) * 0.31) + dsBrush * 2.0;
  vec3 dsVeiled = dsLight * vec3(0.93, 0.925, 0.96);
  dsVeiled = mix(dsVeiled, mix(uSky, uSun * 0.86, 0.3), 0.6 * smoothstep(0.25, 0.95, dsCloud));
  dsLight = mix(dsLight, dsVeiled, dsFloor * dsSunny * (1.0 - dsDusk));
  // Walls likewise, but there some of the fire's own orange stays. Leaves (without ink) keep their green.
  dsFloor = max(dsFloor, 0.7 * step(0.01, uInk));
  dsLight = mix(dsLight, vec3(1.0, 0.65, 0.32) * max(mix(0.85, 1.16, smoothstep(0.2, 1.5, dsFire.r)), dsLight.r), dsFloor * 0.86 * (1.0 - exp(-1.15 * dsFire.r)));
  dsFire *= 1.0 - dsFloor;
  // Where it turns sharply runs a drawn line, and where it turns away from the eye: its own colour, darker.
  vec3 dsSide = normalize(vNormal);
  float dsTurn = length(fwidth(dsSide)) / max(length(fwidth(vViewPosition)), 1e-5);
  float dsInk = smoothstep(9.0, 26.0, dsTurn);
  dsInk = max(dsInk, smoothstep(0.88, 0.95, 1.0 - abs(dsSide.z)));
  vec3 dsDrawn = mix(vec3(1.0), mix(vec3(0.42, 0.3, 0.38), vec3(0.62, 0.45, 0.42), dsSunny), dsInk * uInk);
  vec3 dsPaint = diffuseColor.rgb;
  // Violet shade on coloured tiles would come out as pure blue: up there the tiles lose some of their colour with the light. Leaves (without ink) keep theirs.
  float dsGrey = mix(dot(dsPaint, vec3(0.21, 0.72, 0.07)), max(dsPaint.r, max(dsPaint.g, dsPaint.b)), 0.35);
  // In the evening the sun itself is violet, and they would shine stronger than all else.
  float dsPale = mix(0.55 * (1.0 - dsSunny), 0.4, dsDusk) * smoothstep(1.4, 2.4, vWorld.y) * step(0.01, uInk) * uOutside;
  dsPaint = mix(dsPaint, vec3(1.08, 0.98, 0.84) * dsGrey, dsPale);
  // Nor may pale slates outshine the pools of light in the streets: the paler, the more they are held back.
  float dsHush = min(1.0, 0.11 / max(dot(dsPaint, vec3(0.21, 0.72, 0.07)), 0.01));
  dsPaint *= mix(1.0, pow(dsHush, 0.55), dsRoof * dsDusk * step(0.01, uInk));
  // Only the paint is held back: the sun keeps its gold.
  float dsKept = uInk > 0.0 ? uColour : mix(uColour, 1.0, 0.4);
  vec3 dsCalm = mix(vec3(dot(dsPaint, vec3(0.21, 0.72, 0.07))), dsPaint, dsKept);
  vec3 dsSeen = dsCalm * dsLight * dsDrawn;
  // What fire falls on keeps its colour, and leaves (without ink) some of theirs.
  dsSeen = dsHaze(dsSeen + dsPaint * dsFire * dsDrawn);
  vec3 outgoingLight = dsSeen + totalEmissiveRadiance;`;

/** A few broad strokes of the brush, and a slow change of tone, for what would else be one flat colour. */
const STROKES = /* glsl */ `
varying vec2 vBrush;
float dsStrokes(vec2 at) {
  float slow = sin(at.x * 1.3 + sin(at.y * 1.7) * 1.2) * sin(at.y * 1.1 + sin(at.x * 0.9) * 1.4);
  vec2 cell = floor(at * vec2(1.25, 2.1));
  vec2 in_ = fract(at * vec2(1.25, 2.1)) - 0.5;
  vec3 dice = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)))) * 43758.55);
  in_ -= (dice.xy - 0.5) * 0.3;
  in_.y += in_.x * (dice.z - 0.5) * 0.5 + sin(at.x * 9.0 + dice.x * 6.0) * 0.03;
  float reach = 0.16 + 0.14 * dice.y;
  float stroke = 1.0 - smoothstep(0.75, 1.0, length(in_ / vec2(reach, 0.09 * (1.0 + 0.3 * sin(at.x * 14.0)))));
  return 0.92 + slow * 0.05 + stroke * step(0.4, dice.z) * (dice.x > 0.4 ? -0.13 : 0.08);
}
`;

const swap = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`three.js changed its shaders: see daylight.ts`);
  return text.replace(from, to);
};

/** Lights a surface this way. `ink`: how strong its drawn lines are; `strokes`: it shows the brush, and this much of its uv is one scene unit; `sight`: it opens for those behind it. To be done before `lay` (surfaces.ts). */
export function sunlit(
  material: MeshLambertMaterial,
  light: Daylight,
  lamps: IUniform<Vector4[]>,
  ink = 1,
  sight: InSight | null = null,
  strokes = 0,
): MeshLambertMaterial {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, light, { uLamps: lamps, uInk: { value: ink } });
    shader.vertexShader = swap(
      swap(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec3 vWorld;"),
      "#include <project_vertex>",
      PLACED,
    );
    shader.fragmentShader = swap(
      swap(
        swap(
          shader.fragmentShader,
          "#include <lights_lambert_pars_fragment>",
          `${PARS}\nuniform float uInk, uColour;\n${HAZE}\n${CAST}`,
        ),
        "#include <lights_fragment_begin>",
        LIGHTS,
      ),
      "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
      TONES,
    );
    if (strokes > 0) {
      shader.vertexShader = swap(
        swap(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec2 vBrush;"),
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvBrush = uv / ${strokes.toFixed(2)};`,
      );
      shader.fragmentShader = swap(
        swap(shader.fragmentShader, "#include <common>", `#include <common>\n${STROKES}`),
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb *= dsStrokes(vBrush);",
      );
    }
    if (!sight) return;
    Object.assign(shader.uniforms, {
      uPeople: sight.people,
      uEye: sight.eye,
      uLow: sight.low,
    });
    shader.fragmentShader = swap(
      swap(shader.fragmentShader, "void main() {", `${HOLE}\n${OPEN}`),
      "vec3 outgoingLight = dsSeen",
      // A drawn line round the hole.
      "dsSeen *= mix(0.3, 1.0, smoothstep(1.03, 1.07, dsOpen));\n  vec3 outgoingLight = dsSeen",
    );
  };
  material.customProgramCacheKey = () => `ds-town${sight ? " open" : ""}${strokes}`;
  return material;
}

/**
 * The ground, drawn and not built: rings of long stones round the entrance, rows of
 * setts beyond a band of slabs. Each stone has its own tone, a light edge
 * towards the sun and a dark one away from it. Where people walk they are pale
 * and smooth, elsewhere some are dark or broken. A lawn ends stone by stone.
 * To be done after `sunlit` and `lay`.
 */
export function paved(
  material: MeshLambertMaterial,
  radius: number,
  ground: GroundPicture,
): MeshLambertMaterial {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uRound: { value: radius },
      uGround: { value: ground.map },
      uGroundWide: { value: ground.wide },
    });
    shader.fragmentShader = swap(
      swap(shader.fragmentShader, "void main() {", `${GROUND}\nvoid main() {`),
      "#include <color_fragment>",
      "#include <color_fragment>\n  diffuseColor.rgb = dsGround(vWorld.xz, diffuseColor.rgb);",
    );
  };
  material.customProgramCacheKey = () => `${key.call(material)} paved`;
  return material;
}

/**
 * What is where on the ground, a picture in the scene's directions, `wide` to either side.
 * Red: grass, 0.5 is a lawn's edge. Green: how much it is walked on.
 */
export interface GroundPicture {
  readonly map: Texture;
  readonly wide: number;
}

const GROUND = /* glsl */ `
uniform float uRound, uGroundWide;
uniform sampler2D uGround;
vec4 dsPicture(vec2 p) { return texture2D(uGround, p / (2.0 * uGroundWide) + 0.5); }
float dsHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float dsWave(vec2 p) { return sin(p.x + sin(p.y * 1.3) * 1.2) * sin(p.y * 0.9 + sin(p.x * 0.7 + 1.0)); }
/** One stone of a row: how far its edges are, along and across, which side they are on, and its number. */
vec4 dsStone(vec2 at, vec2 size, out vec2 cell) {
  float row = floor(at.y / size.y);
  float along = at.x / size.x + dsHash(vec2(row, 3.7)) * 7.0;
  float i = floor(along);
  float a = i + 0.5 * dsHash(vec2(i, row)) - 0.25;
  float b = i + 1.0 + 0.5 * dsHash(vec2(i + 1.0, row)) - 0.25;
  if (along < a) { b = a; i -= 1.0; a = i + 0.5 * dsHash(vec2(i, row)) - 0.25; }
  else if (along > b) { a = b; i += 1.0; b = i + 1.0 + 0.5 * dsHash(vec2(i + 1.0, row)) - 0.25; }
  cell = vec2(i, row);
  float up = fract(at.y / size.y) * size.y;
  return vec4((along - a) * size.x, (b - along) * size.x, up, size.y - up);
}
/** Grass: tufts of short strokes that spread upwards on the screen, paler patches, and flowers here and there. */
vec3 dsGrass(vec2 p, float close) {
  vec2 up = vec2(${Math.sin(YAW).toFixed(4)}, ${(-Math.cos(YAW)).toFixed(4)});
  vec2 s = vec2(dot(p, vec2(-up.y, up.x)), dot(p, up));
  float patch_ = dsWave(p * 0.42) + 0.3 * dsWave(p.yx * 1.3);
  vec3 green = mix(vec3(0.13, 0.26, 0.09), vec3(0.23, 0.36, 0.11), smoothstep(-0.35, 0.45, patch_));
  // Two rows of tufts over each other: a dark one, and a light one that catches the sun.
  for (int i = 0; i < 2; i++) {
    vec2 at = s * vec2(1.7, 2.1) + float(i) * vec2(0.47, 0.41);
    vec2 cell = floor(at);
    vec2 q = (fract(at) - 0.5 - 0.35 * (vec2(dsHash(cell), dsHash(cell + 9.0)) - 0.5)) / vec2(1.7, 2.1);
    float high = 0.12 + 0.1 * dsHash(cell + 5.0);
    float t = clamp((q.y + high) / (2.0 * high), 0.0, 1.0);
    float blade = min(abs(q.x - 0.02 * t), min(abs(q.x - 0.2 * t * t), abs(q.x + 0.17 * t * t)));
    float tuft = (1.0 - smoothstep(0.026, 0.042, blade + 0.022 * t)) * step(abs(q.y), high) * step(0.45, dsHash(cell + 3.0));
    green *= 1.0 + (i == 0 ? -0.36 : 0.42) * tuft * close;
  }
  vec2 bed = floor(s * 2.1);
  vec2 q = (fract(s * 2.1) - 0.5 - 0.5 * (vec2(dsHash(bed + 1.0), dsHash(bed + 2.0)) - 0.5)) / 2.1;
  float kind = dsHash(floor(p * 0.16) + 4.0);
  float bloom = step(0.52, dsHash(bed + 6.0)) * step(0.35, dsWave(p * 0.55 + 3.0));
  float petal = length(q) - 0.07 - 0.018 * sin(atan(q.y, q.x) * 5.0);
  vec3 flower = kind < 0.4 ? vec3(0.82, 0.8, 0.72) : kind < 0.75 ? vec3(0.8, 0.62, 0.2) : vec3(0.52, 0.42, 0.72);
  green = mix(green, flower, bloom * (1.0 - smoothstep(-0.008, 0.008, petal)) * close);
  return mix(green, vec3(0.62, 0.42, 0.12), bloom * (1.0 - smoothstep(0.02, 0.03, length(q))) * close);
}
vec3 dsGround(vec2 p, vec3 ground) {
  vec2 q = p + 0.05 * vec2(dsWave(p.yx * 2.1), dsWave(p * 1.9 + 4.0)) + 0.018 * vec2(dsWave(p * 8.0), dsWave(p.yx * 7.0));
  float far = length(q);
  float band = uRound + 3.3;
  vec2 cell;
  vec4 e;
  vec3 tone = vec3(1.0);
  // Along and across its row, on the ground.
  vec2 across = q / max(far, 0.01), along = vec2(-across.y, across.x);
  if (far < band + 0.8) {
    float around = atan(q.y, q.x);
    if (far < band) {
      float row = floor((far - uRound) / 0.66);
      float mid = uRound + (row + 0.5) * 0.66;
      // A whole number of stones goes round.
      float n = max(3.0, floor(mid * 6.2832 / 1.15));
      e = dsStone(vec2(around / 6.2832 * n * 1.15, far - uRound), vec2(1.15, 0.66), cell);
    } else {
      e = dsStone(vec2(around * (band + 0.4), far - band), vec2(1.75, 0.8), cell);
      cell += 50.0;
      tone = vec3(1.1, 1.08, 1.06);
    }
  } else {
    e = dsStone(q, vec2(0.92, 0.6), cell);
    cell += 90.0;
    along = vec2(1.0, 0.0);
    across = vec2(0.0, 1.0);
  }
  // From the middle of the stone, and what is there: a stone lies in the grass or does not, as a whole.
  vec2 own = 0.5 * vec2(e.x - e.y, e.z - e.w);
  vec2 middle = p - along * own.x - across * own.y;
  vec4 there = dsPicture(middle);
  if (far > band + 0.8) e.z = min(e.z, far - band - 0.8);
  float h = dsHash(cell + 0.5);
  float k = dsHash(cell + 7.3);
  float soft = fwidth(p.x) + fwidth(p.y);
  // From afar what is fine would only flicker.
  float close = 1.0 - smoothstep(0.05, 0.16, soft);
  // A way across a lawn stays bare.
  float grass = there.r + 0.22 * (h - 0.5) - 0.3 * there.g;
  float nearGrass = smoothstep(0.3, 0.5, grass);
  // Round corners: near two edges at once counts as nearer.
  vec2 near = min(e.xz, e.yw);
  vec2 corner = max(vec2(0.0), 0.15 - near);
  float d = min(min(near.x, near.y), 0.15 - length(corner));
  // Each stone is worn or it is not. The nearer to a way, the more of them are; worn ones are alike, the others are not.
  float worn = smoothstep(0.14, 0.42, there.g + 0.1 * dsWave(middle * 0.9));
  float wild = 1.0 - smoothstep(-0.1, 0.1, worn * 1.2 - 0.1 - dsHash(cell + 31.0));
  tone *= mix(1.07, 0.92, wild) + (0.1 + 0.18 * wild) * (h - 0.5);
  tone *= mix(vec3(1.05, 1.02, 0.96), mix(vec3(0.9, 0.97, 1.1), vec3(1.03, 1.0, 0.95), step(0.62, k)), 0.5 + 0.5 * wild);
  // Old dark ones, a few together.
  float old = step(0.8, k + 0.16 * dsWave(middle * 0.23 + 5.0)) * wild;
  tone *= 1.0 - 0.17 * old;
  if (k > 0.55) tone *= 1.0 - 0.07 * smoothstep(0.1, 0.25, dsWave(p * 2.7 + h * 20.0));
  // Broken in two: one half has sunk a little.
  if (wild > 0.35 && close > 0.0 && dsHash(cell + 13.1) > 0.93) {
    float crack = own.x * (0.75 + 0.5 * k) + own.y * (k - 0.5) * 2.0 + 0.045 * dsWave(p * 6.0 + h * 9.0);
    tone *= 1.0 - close * (0.1 * step(0.0, crack) + 0.5 * (1.0 - smoothstep(0.014, 0.014 + soft, abs(crack))));
  }
  float rim = 1.0 - smoothstep(0.075 - soft, 0.075 + soft, d);
  float lit = step(e.x, e.y) * step(near.x, near.y) + step(e.w, e.z) * step(near.y, near.x);
  tone *= mix(1.0, lit > 0.5 ? 1.0 + 0.1 * (0.4 + 0.6 * wild) : 0.84 + 0.08 * (1.0 - wild), rim);
  // Moss in some joints, dust in those that are walked on, and grass between the last stones before a lawn.
  float mossy = smoothstep(0.25, 0.7, dsWave(p * 0.33 + 1.7)) * step(0.35, dsHash(floor(p * 3.0))) * wild;
  vec3 joint = mix(mix(vec3(0.4, 0.33, 0.36), vec3(0.66, 0.58, 0.52), 1.0 - wild), vec3(0.3, 0.42, 0.16), mossy);
  float gap = 0.026 + 0.03 * mossy * dsHash(floor(p * 7.0)) ;
  if (nearGrass > 0.0) gap += nearGrass * (0.05 + 0.1 * k + 0.03 * dsWave(p * 7.0));
  float open = 1.0 - smoothstep(gap - soft * 0.6, gap + soft * 0.6, d);
  vec3 stones = ground * mix(tone, joint, open * mix(0.35, 1.0, close));
  float lawn = max(step(0.5, grass), open * smoothstep(0.2, 0.6, nearGrass));
  // One is missing now and then: earth, and a little grass that has come up.
  if (wild > 0.6 && dsHash(cell + 21.7) > 0.994) {
    float gone = smoothstep(0.0, 0.03, d - 0.05 - 0.035 * dsWave(p * 9.0));
    stones = mix(stones, vec3(0.42, 0.33, 0.25) * mix(0.7, 1.0, smoothstep(0.06, 0.13, d)), gone);
    lawn = max(lawn, gone * step(0.25, dsWave(p * 5.0 + 1.0)));
  }
  if (lawn <= 0.0) return stones;
  // Under the last stones it lies in their shade.
  vec3 green = dsGrass(p, close) * mix(1.0, 0.78, step(grass, 0.5));
  return mix(stones, green, lawn);
}
`;
