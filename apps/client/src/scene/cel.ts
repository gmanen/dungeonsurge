/**
 * Cel shading for characters with painted textures. One key light, the same for
 * the whole figure and always at the player's left, splits a surface into two flat tones. The dark
 * one is the paint times a warm or violet tint, never grey. Fires do not
 * shade: they tint, and light the edge that faces them. Skin, face, hair and
 * cloth each have their own settings. `shade.ts` adds fog and fading.
 */
import {
  Color,
  ShaderChunk,
  Vector4,
  type IUniform,
  type Material,
  type MeshBasicMaterial,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { grainShown } from "./grain.ts";
import { METAL } from "./models/kit.ts";

/** "gear" is cloth and leather that may have metal on it: what the kit's people wear and hold; "locks" their hair, whose picture says where it shines; "monster" is gear with a cool edge, so that dull bodies show on dark stone. */
export type CelKind = "face" | "skin" | "hair" | "locks" | "cloth" | "gear" | "monster" | "glow";

interface CelSettings {
  /** What the paint is multiplied with in the dark tone (linear light). */
  shade: readonly [number, number, number];
  /** Where the edge between the tones lies: 0 a quarter turn from the light, lower lights more. */
  edge: number;
  /** Half the width of that edge. */
  soft: number;
  /** How bright the edge of the figure lights up. */
  rim: number;
  /** Outline: the paint times this. */
  line: readonly [number, number, number];
  /** Outline width, as a share of the common one. */
  width: number;
}

const HAIR: CelSettings = {
  shade: [0.5, 0.3, 0.4],
  edge: 0.16,
  soft: 0.03,
  rim: 0.06,
  line: [0.1, 0.06, 0.09],
  width: 0.85,
};

const CLOTH: CelSettings = {
  shade: [0.42, 0.33, 0.52],
  edge: 0.12,
  soft: 0.02,
  rim: 0.3,
  line: [0.12, 0.07, 0.1],
  width: 1,
};

export const CEL: Readonly<Record<CelKind, CelSettings>> = {
  face: {
    shade: [0.84, 0.54, 0.54],
    edge: -0.48,
    soft: 0.03,
    rim: 0,
    line: [0.16, 0.06, 0.08],
    width: 1.15,
  },
  skin: {
    shade: [0.8, 0.46, 0.47],
    edge: 0.12,
    soft: 0.025,
    rim: 0.15,
    line: [0.3, 0.1, 0.09],
    width: 0.8,
  },
  hair: HAIR,
  locks: HAIR,
  cloth: CLOTH,
  gear: CLOTH,
  monster: CLOTH,
  /** A light of its own: the eyes of the dead. */
  glow: { ...CLOTH, rim: 0 },
};

/** Kinds with metal on them, point by point. */
const metallic = (kind: CelKind): boolean => kind === "gear" || kind === "monster";

/** What the edge of a monster gives back, whatever its own colour. */
const COOL_EDGE = [0.1, 0.135, 0.175] as const;

/** Light on the bright tone where no fire is near. */
const LEVEL = "0.86";

/** Where the key light comes from, as the camera sees it: the side, or nothing would be in shade. */
const KEY = [-0.74, 0.56, 0.37] as const;
/** On the face it comes in level, or a brow would put half of it in shade. */
const FACE_KEY = [-0.8, 0.12, 0.59] as const;

const vec3 = (v: readonly [number, number, number]): string =>
  `vec3(${v.map((x) => x.toFixed(4)).join(", ")})`;

/**
 * Lamplight painted once for a whole place (town.ts): the picture, how wide it is to either side, its light, and
 * what colour people have away from it. At a strength of 0, as in the dungeon, there is none.
 */
export interface Pools {
  uPools: IUniform<Texture | null>;
  uPoolsWide: IUniform<number>;
  uPoolsLight: IUniform<Color>;
  uPoolsStrong: IUniform<number>;
  uDusk: IUniform<Color>;
}

export const createPools = (): Pools => ({
  uPools: { value: null },
  uPoolsWide: { value: 1 },
  uPoolsLight: { value: new Color(0, 0, 0) },
  uPoolsStrong: { value: 0 },
  uDusk: { value: new Color(1, 1, 1) },
});

/** The glow of magic on whoever stands near: where it is as the camera sees it and how far it reaches, and its light. */
export interface Glow {
  uGlowAt: IUniform<Vector4>;
  uGlow: IUniform<Color>;
}

export const createGlow = (): Glow => ({
  uGlowAt: { value: new Vector4(0, 0, 0, 1) },
  uGlow: { value: new Color(0, 0, 0) },
});

/** One look at that picture, where the figure stands: all of a body has the same light, which glides as it walks. */
const POOLED = /* glsl */ `#include <project_vertex>
  vPool = vec4(0.0);
  if (uPoolsStrong > 0.0) {
    vec4 pool = texture2D(uPools, modelMatrix[3].xz / (2.0 * uPoolsWide) + 0.5);
    vec2 way = pool.rg * 2.0 - 1.0;
    // Lamps hang a little above the head.
    vPool = vec4((viewMatrix * vec4(way.x, 0.35, way.y, 0.0)).xyz, uPoolsStrong * smoothstep(0.02, 0.5, pool.b));
  }`;

const PARS = /* glsl */ `
uniform vec3 uPoolsLight, uDusk; uniform float uPoolsStrong, uKeyAhead;
varying vec4 vPool;
uniform vec4 uGlowAt; uniform vec3 uGlow;
varying vec3 vViewPosition;
struct ToonMaterial { vec3 diffuseColor; };
/** What the fires give. */
vec3 celFire = vec3(0.0);
/** The same, whichever way the surface faces. */
vec3 celRound = vec3(0.0);
/** Where they are, the brightest counting most. */
vec3 celWay = vec3(0.0);
bool celPlace = false;
void RE_Direct_Cel(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cc, const in ToonMaterial m, inout ReflectedLight r) {
  if (celPlace) return;
  celRound += light.color;
  celWay += light.direction * dot(light.color, vec3(0.33));
  celFire += light.color * (0.45 + 0.55 * smoothstep(-0.05, 0.05, dot(n, light.direction)));
}
void RE_IndirectDiffuse_Cel(const in vec3 irradiance, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cc, const in ToonMaterial m, inout ReflectedLight r) {}
#define RE_Direct RE_Direct_Cel
#define RE_IndirectDiffuse RE_IndirectDiffuse_Cel
`;

/**
 * How far the key light comes from the viewer instead of from the left: 0 in the game, where hard edges tell shapes apart from
 * afar; more where one stands before somebody and looks at their face.
 */
export const keyAhead: IUniform<number> = { value: 0 };
const AHEAD = [-0.22, 0.3, 0.93] as const;

/** The same loops over the lights; the directional ones, the scene's moon, leave the figure alone. */
const DIRECTIONAL = "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )";
const LIGHTS = ShaderChunk.lights_fragment_begin.replace(
  DIRECTIONAL,
  `celPlace = true;\n${DIRECTIONAL}`,
);
if (!LIGHTS.includes("celPlace")) throw new Error("three.js changed its light loops: see cel.ts");

/**
 * three.js makes relief as steep as the screen is fine. Here it is as steep as it is made, from any distance, and
 * goes out where its picture is drawn at under half its size, or it would flicker.
 */
const RELIEF = ShaderChunk.bumpmap_pars_fragment
  .replace("normalize( dFdx( surf_pos.xyz ) )", "dFdx( surf_pos.xyz )")
  .replace("normalize( dFdy( surf_pos.xyz ) )", "dFdy( surf_pos.xyz )")
  .replace(
    "return vec2( dBx, dBy );",
    `vec2 size = vec2( textureSize( bumpMap, 0 ) );
		float step_ = max( length( dSTdx * size ), length( dSTdy * size ) );
		return vec2( dBx, dBy ) * ( 1.0 - smoothstep( 2.0, 4.0, step_ ) );`,
  );
/** Held things have three reliefs in one picture, and say point by point which is theirs (grain.ts). */
const GRAIN = RELIEF.replaceAll(
  /texture2D\( bumpMap, ([^;]+?) \)\.x/g,
  "dot(texture2D( bumpMap, $1 ).rgb, vGrain)",
);
if (!GRAIN.includes("vGrain")) throw new Error("three.js changed its relief: see cel.ts");
if (!RELIEF.includes("= dFdy( surf_pos") || !RELIEF.includes("step_"))
  throw new Error("three.js changed its relief: see cel.ts");

/** Red, brown and blond hair darkens warm; blue, grey and white hair darkens cool. Gold keeps more light, or it would look like two colours. */
const HAIR_SHADE = `mix(mix(${vec3(CEL.hair.shade)}, vec3(0.76, 0.56, 0.46), smoothstep(0.44, 0.6, paint.r - paint.b)), vec3(0.5, 0.54, 0.66), smoothstep(-0.06, 0.04, paint.b - paint.r))`;

/** Warm cloth darkens to brown, white and cool cloth to violet grey: a shade of its own for each, as in a painted ramp. */
const CLOTH_SHADE = `mix(vec3(0.46, 0.44, 0.64), vec3(0.5, 0.4, 0.4), smoothstep(0.02, 0.16, paint.r - paint.b))`;

/** The ring round the hair: drawn in the picture, bright in the light and faint in the shade. */
const HAIR_RING = /* glsl */ `
      float ring = clamp((1.0 - diffuseColor.a) / ${(METAL * 0.62).toFixed(3)}, 0.0, 1.0);
      outgoingLight += (paint * 1.7 + vec3(0.03, 0.05, 0.055)) * lamp * ring * (0.16 + 0.84 * lit);`;

/**
 * Metal is two flat tones, its own colour and a blue brown shade, and one hard
 * narrow light. It says where it is in its picture's alpha (`kit.ts`), or point
 * by point where it has no picture.
 */
const METAL_TONES = /* glsl */ `
      #ifdef USE_MAP
        float metal = clamp((1.0 - diffuseColor.a) / ${METAL.toFixed(3)}, 0.0, 1.0);
      #else
        float metal = vMetal;
      #endif
      // Halfway to metal is leather: a broad, dull light where it faces the lamp.
      float hide = smoothstep(0.25, 0.4, metal) * (1.0 - smoothstep(0.6, 0.75, metal));
      float sheen = smoothstep(0.84, 0.9, dot(normal, normalize(${vec3(KEY)} + geometryViewDir)));
      outgoingLight += (paint * 0.32 + 0.012) * lamp * hide * sheen;
      metal = smoothstep(0.6, 0.85, metal);
      if (metal > 0.01) {
        float w = 0.012 + fwidth(facing) * 0.5;
        float tone = max(uFlat, smoothstep(0.2 - w, 0.2 + w, facing));
        vec3 steel = paint * mix(vec3(0.24, 0.22, 0.26), vec3(1.25 - 0.4 * min(1.0, paint.g * 2.0)), tone);
        #ifdef USE_BUMPMAP
          // Beaten and scaled metal gives the lamp back piece by piece.
          float glint = dot(normal, normalize(normalize(mix(${vec3(KEY)}, toLamp, near)) + geometryViewDir));
          float g = 0.008 + fwidth(glint) * 0.5;
          #ifdef USE_GRAIN
            float beaten = vGrain.r; // what is polished flat has its one hard light only
          #else
            float beaten = 1.0;
          #endif
          steel *= carved;
          steel += (paint * vec3(1.0, 1.25, 1.2) + vec3(0.07, 0.075, 0.04)) * beaten * smoothstep(0.972 - g, 0.972 + g, glint);
        #endif
        // One hard light: the streak painted near white, or a bow along the upper edge where there is no picture.
        #ifdef USE_MAP
          float streak = smoothstep(0.72, 0.8, min(paint.r, min(paint.g, paint.b)));
          steel = mix(steel, vec3(0.0), streak);
          float edge = smoothstep(0.55, 0.62, 1.0 - saturate(dot(normal, geometryViewDir))) * tone;
        #else
          float top = dot(normal, normalize(vec3(-0.42, 0.9, 0.12)));
          float v = 0.012 + fwidth(top) * 0.5;
          float streak = smoothstep(0.83 - v, 0.83 + v, top) * (1.0 - smoothstep(0.9 - v, 0.9 + v, top));
          float edge = 0.0; // a flat blade or shield would light up whole
        #endif
        // That light shows what is round it: warm by a lamp, cool and weaker away from one. The tones hardly change.
        float hot = smoothstep(9.0, 13.0, max(celRound.r, max(celRound.g, celRound.b)));
        vec3 gleam = mix(vec3(0.3, 0.41, 0.56), vec3(1.2, 0.72, 0.36), hot);
        steel = steel * lamp * mix(0.88, 1.0, hot) + gleam * (streak + 0.3 * edge);
        outgoingLight = mix(outgoingLight, steel, metal);
      }`;

/** What has relief shows it within the light and within the shade too: one flat step more in each. */
const RELIEF_TONES = /* glsl */ `
      #ifdef USE_BUMPMAP
        float cw = 0.015 + fwidth(facing) * 0.5;
        float carved = mix(
          mix(0.72, 1.0, smoothstep(-0.24 - cw, -0.24 + cw, facing)),
          mix(0.83, 1.0, smoothstep(0.6 - cw, 0.6 + cw, facing)),
          lit);
        // By a lamp, what faces it is a step brighter and what turns away from it a step darker.
        vec3 toLamp = normalize(celWay + vec3(0.0, 0.0, 0.0001));
        float faced = dot(normal, toLamp);
        float fw = 0.015 + fwidth(faced) * 0.5;
        carved *= mix(1.0, mix(0.76, 1.2, smoothstep(0.42 - fw, 0.42 + fw, faced)), near);
        // Cloth stays at one light and one dark side, or its folds break into scraps.
        #ifdef USE_GRAIN
          carved = mix(1.0, carved, min(1.0, vGrain.r + vGrain.g + vGrain.b));
        #else
          carved = mix(1.0, carved, smoothstep(0.6, 0.85, (1.0 - diffuseColor.a) / ${METAL.toFixed(3)}));
        #endif
        outgoingLight *= carved;
      #endif`;

/** Turns a toon material's shader into the cel shader of one kind of surface. */
export function celShader(shader: WebGLProgramParametersWithUniforms, kind: CelKind): void {
  const s = CEL[kind];
  shader.uniforms.uKeyAhead = keyAhead;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nuniform sampler2D uPools; uniform float uPoolsWide, uPoolsStrong; varying vec4 vPool;",
    )
    .replace("#include <project_vertex>", POOLED);
  if (metallic(kind)) {
    shader.uniforms.uGrain = grainShown;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float metal; varying float vMetal;\n#ifdef USE_GRAIN\nattribute vec3 grain; varying vec3 vGrain; uniform float uGrain;\n#endif",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvMetal = metal;\n#ifdef USE_GRAIN\nvGrain = grain * uGrain;\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      "#include <common>\nvarying float vMetal;\n#ifdef USE_GRAIN\nvarying vec3 vGrain;\n#endif",
    );
  }
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <bumpmap_pars_fragment>",
      `#ifdef USE_GRAIN\n${GRAIN}\n#else\n${RELIEF}\n#endif`,
    )
    .replace("#include <lights_toon_pars_fragment>", PARS)
    .replace("#include <lights_fragment_begin>", LIGHTS)
    .replace(
      "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
      /* glsl */ `
      vec3 paint = diffuseColor.rgb;
      vec3 key = normalize(mix(${vec3(kind === "face" ? FACE_KEY : KEY)}, ${vec3(AHEAD)}, uKeyAhead));
      if (vPool.w > 0.0) {
        // In a pool of lamplight the key light comes from the lamp, though never from behind: still two tones, one edge.
        vec3 toPool = normalize(vPool.xyz);
        key = normalize(mix(key, normalize(vec3(toPool.xy, max(toPool.z, 0.55))), ${kind === "face" ? "0.35" : "0.75"} * vPool.w));
        celRound += uPoolsLight * 14.0 * vPool.w;
        celWay += toPool * 5.0 * vPool.w;
      }
      float facing = dot(normal, key);
      float half_ = ${s.soft.toFixed(4)} + fwidth(facing) * 0.5;
      float lit = smoothstep(${s.edge.toFixed(4)} - half_, ${s.edge.toFixed(4)} + half_, facing);
      ${kind === "locks" ? "if (!gl_FrontFacing) lit = 0.0; // the inside of the hair" : ""}
      lit = max(lit, uFlat);
      // Fires warm the colour more than they brighten it, however near.
      float fire = max(celFire.r, max(celFire.g, celFire.b));
      vec3 warm = fire > 0.0 ? celFire / fire : vec3(1.0);
      float near = fire / (fire + 2.2);
      vec3 lamp = ${LEVEL} * mix(vec3(1.0), warm * 0.5 + 0.6, near) * (1.0 + ${kind === "face" || kind === "skin" ? "0.2" : "0.42"} * near);
      vec3 outgoingLight = paint * mix(${kind === "hair" || kind === "locks" ? HAIR_SHADE : metallic(kind) ? CLOTH_SHADE : vec3(s.shade)}, vec3(1.0), lit) * lamp;
      ${metallic(kind) ? RELIEF_TONES : ""}
      ${metallic(kind) ? METAL_TONES : kind === "locks" ? HAIR_RING : ""}
      ${kind === "glow" ? "outgoingLight = paint * 1.15;" : ""}
      float edgeOn = 1.0 - saturate(dot(normal, geometryViewDir));
      float rim = smoothstep(0.62, 0.7, edgeOn) * (0.25 + 0.75 * lit);
      outgoingLight += paint * lamp * rim * ${s.rim.toFixed(3)};
      if (uPoolsStrong > 0.0) {
        // Dusk, and in the pool a warm light and a shade between the two.
        vec3 gold = (0.5 + 0.5 * uPoolsLight) * 1.85;
        outgoingLight *= mix(uDusk, mix(mix(uDusk, gold, 0.4), gold, lit), max(vPool.w, smoothstep(0.0, 0.5, near)));
      }
      if (uGlow.r + uGlow.g + uGlow.b > 0.0) {
        // Magic near by: a flat tone on the side towards it, and a bright edge.
        vec3 toGlow = uGlowAt.xyz + vViewPosition;
        float by = 1.0 - smoothstep(0.55, 1.0, length(toGlow) / uGlowAt.w);
        float turned = dot(normal, normalize(toGlow));
        float w = 0.02 + fwidth(turned) * 0.5;
        float shone = smoothstep(0.05 - w, 0.05 + w, turned);
        float edged = smoothstep(0.5, 0.58, edgeOn) * smoothstep(-0.3, -0.2, turned);
        // However near, it never burns the paint out.
        vec3 glow = uGlow * by;
        glow /= 1.0 + max(glow.r, max(glow.g, glow.b)) * 0.8;
        outgoingLight += glow * ((paint * 1.1 + 0.035) * shone + 0.75 * edged);
      }
      ${
        kind === "monster"
          ? `// Dark hides are lifted where they are lit, and edged the more the farther from a fire.
      float dull = 1.0 - smoothstep(0.12, 0.3, dot(paint, vec3(0.3, 0.59, 0.11)));
      outgoingLight *= 1.0 + 0.2 * dull * lit * (1.0 - vMetal);
      outgoingLight += ${vec3(COOL_EDGE)} * rim * mix(1.5, 1.0, smoothstep(0.1, 0.5, near));`
          : ""
      }
      ${kind === "face" || kind === "skin" ? "outgoingLight *= min(1.0, 0.72 / max(outgoingLight.g, 0.001)); // pale skin keeps its colour by a lamp" : ""}`,
    );
}

/**
 * The outline's vertices: about as thick on the screen from any distance, a
 * little thicker close up, never a slab. `common` is in shares of the
 * screen's height; `times` makes it thicker.
 */
export function celLine(kind: CelKind | null, times: string): string {
  // Without a kind, the points say it themselves: a figure whose parts are joined (joined.ts).
  const w = kind ? CEL[kind].width.toFixed(3) : "abs(ink.w)";
  return /* glsl */ `{
    float away = isPerspectiveMatrix(projectionMatrix) ? -(modelViewMatrix * vec4(position, 1.0)).z : 1.0;
    float screen = 2.0 * away / projectionMatrix[1][1];
    transformed += hull * clamp(screen * 0.0013, 0.0016, 0.011) * ${w} * ${times};
  }`;
}

/**
 * Paint on skin: it counts as a little nearer than it is, or the skin comes through where the two are not bent at the same
 * points, as on the nose.
 */
export function laidOn(material: Material): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}-laid`;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      {
        vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.003 / max(0.1, length(mvPosition.xyz))), 1.0);
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;
      }`,
    );
  };
}

/** Eyes and brows drawn once more, faintly, over the hair right in front of them. */
export function seenThrough(material: MeshBasicMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      mvPosition.xyz -= normalize(mvPosition.xyz) * 0.07;
      gl_Position = projectionMatrix * mvPosition;
      // Not from the side or from behind: there the hair hides them.
      #ifdef USE_SKINNING
        vec3 ahead = normalize(normalMatrix * (skinMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
        vSeen = smoothstep(0.12, 0.4, dot(ahead, -normalize(mvPosition.xyz)));
      #else
        vSeen = 1.0;
      #endif`,
    );
    shader.vertexShader = `varying float vSeen;\n${shader.vertexShader}`;
    shader.fragmentShader = `varying float vSeen;\n${shader.fragmentShader.replace(
      "#include <map_fragment>",
      "#include <map_fragment>\ndiffuseColor.a *= vSeen;",
    )}`;
  };
  material.customProgramCacheKey = () => "ds-seen-through-2";
}

/**
 * The hair's shadow on the face: the hair drawn once more, a little down and to
 * the right as the camera sees it, darkening only pixels that show the face
 * (`dress` in character.ts marks those in the stencil).
 */
export function hairShadow(material: MeshBasicMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      mvPosition.xyz += vec3(0.009, -0.013, -0.008);
      gl_Position = projectionMatrix * mvPosition;`,
    );
    // Only the shape of the hair counts, not its colour.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "diffuseColor.a *= texture2D(map, vMapUv).a;",
    );
    // Where hair shines its picture is thinner, and that would go into the canvas as a pale dash.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <alphatest_fragment>",
      "#include <alphatest_fragment>\ndiffuseColor.a = 1.0;",
    );
  };
  material.customProgramCacheKey = () => "ds-hair-shadow-2";
}
