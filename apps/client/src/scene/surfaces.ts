/**
 * The detailed surfaces of a place: laid slabs, rock, rubble, timber and iron.
 * The pictures in public/surfaces are made in code too, ahead of time
 * (look/carve.ts): a colour, and a relief with the normal, the roughness and
 * the height. Here they are loaded and laid over the scene's materials.
 */
import {
  DataTexture,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from "three";
import { fetchFile, hurry } from "../files.ts";
import { WATER_RINGS, type Life } from "./life.ts";
import { putDown } from "./models/joined.ts";

/** Texels a side of each surface. */
export const SURFACES = {
  slabs: 2048,
  rock: 1024,
  rubble: 1024,
  timber: 1024,
  iron: 512,
  grain: 512,
  cloth: 512,
  cobbles: 1536,
  broken: 1536,
} as const;
export type SurfaceKind = keyof typeof SURFACES;
export const ALL_SURFACES = Object.keys(SURFACES) as SurfaceKind[];
/** Those that the city and the guild's hall are made of. */
export const TOWN_SURFACES = ["timber", "iron", "grain"] as const satisfies readonly SurfaceKind[];

export interface Relief {
  color: IUniform<Texture>;
  /** The normal's x and y, roughness, height. */
  shape: IUniform<Texture>;
}

export interface Surfaces {
  /** 1 while reliefs have real depth, 0 when the machine needs a cheaper picture. */
  readonly deep: IUniform<number>;
  readonly reliefs: Record<SurfaceKind, Relief>;
  /** Whether all pictures wanted now are there (or known not to come: then the surfaces stay plain). */
  readonly loaded: boolean;
  /** Keeps the pictures of these and gives back the others: a place names those it is made of. Until they come they are plain. */
  only(kinds: readonly SurfaceKind[]): void;
}

const one = (...texel: number[]): DataTexture => {
  const t = new DataTexture(new Uint8Array(texel), 1, 1);
  t.needsUpdate = true;
  return t;
};

const repeat = <T extends Texture>(t: T, anisotropy: number): T => {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  return t;
};

const surfaceUrl = (name: string): string => `./surfaces/${name}.avif`;
const picturesOf = (kind: SurfaceKind): string[] => [`${kind}-color`, `${kind}-relief`];

/** As they travel they are small, and each place asks for its own anew: they stay on the page. */
const files = new Map<string, Promise<ArrayBuffer>>();
function packed(name: string): Promise<ArrayBuffer> {
  const url = surfaceUrl(name);
  let file = files.get(url);
  if (!file) {
    file = fetchFile(url);
    files.set(url, file);
    file.catch(() => files.delete(url));
  } else hurry(url);
  return file;
}

/** The files of these surfaces that are not on the page yet. */
export const surfaceFiles = (kinds: readonly SurfaceKind[]): string[] =>
  kinds
    .flatMap(picturesOf)
    .map(surfaceUrl)
    .filter((url) => !files.has(url));

async function picture(name: string, size: number): Promise<Texture> {
  const image = await createImageBitmap(new Blob([await packed(name)], { type: "image/avif" }), {
    imageOrientation: "flipY",
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
    resizeWidth: size,
    resizeHeight: size,
    resizeQuality: "medium",
  });
  const t = new Texture(image);
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** The four grey pictures of a relief, put into the four channels of one texture. */
function gather(
  renderer: WebGLRenderer,
  relief: Texture,
  size: number,
  anisotropy: number,
): WebGLRenderTarget {
  relief.magFilter = relief.minFilter = LinearFilter;
  relief.generateMipmaps = false;
  const target = new WebGLRenderTarget(size, size, { depthBuffer: false });
  repeat(target.texture, anisotropy);
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D relief; uniform int size; out vec4 shape;
      float part(int x, int y) { return texelFetch(relief, ivec2(gl_FragCoord.xy) + ivec2(x, y) * size, 0).r; }
      void main() { shape = vec4(part(0, 0), part(1, 0), part(0, 1), part(1, 1)); }`,
    uniforms: { relief: { value: relief }, size: { value: size } },
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(before);
  material.dispose();
  quad.geometry.dispose();
  relief.dispose();
  putDown(relief.image);
  return target;
}

/**
 * With `simple`, for a machine without a graphics card: small pictures, read once a pixel. With `brief` a picture goes
 * from the page once the graphics chip has it.
 */
export function loadSurfaces(renderer: WebGLRenderer, simple: boolean, brief = false): Surfaces {
  const anisotropy = simple ? 1 : 8;
  const deep = { value: simple ? 0 : 1 };
  const plain = { color: one(200, 190, 184, 255), shape: one(128, 128, 220, 255) };
  const reliefs = {} as Record<SurfaceKind, Relief>;
  for (const kind of ALL_SURFACES)
    reliefs[kind] = { color: { value: plain.color }, shape: { value: plain.shape } };
  /** Those wanted now, and what gives back the pictures of each once they are there. */
  const kept = new Map<SurfaceKind, { drop(): void; settled: boolean }>();
  const load = (kind: SurfaceKind): void => {
    const size = simple ? SURFACES[kind] / 4 : SURFACES[kind];
    const relief = reliefs[kind];
    const own = { drop: () => {}, settled: false };
    kept.set(kind, own);
    Promise.all([picture(`${kind}-color`, size), picture(`${kind}-relief`, size * 2)])
      .then(([color, shape]) => {
        // No longer wanted, or asked for anew since.
        if (kept.get(kind) !== own) return;
        color.colorSpace = SRGBColorSpace;
        relief.color.value = repeat(color, anisotropy);
        const gathered = gather(renderer, shape, size, anisotropy);
        relief.shape.value = gathered.texture;
        renderer.initTexture(color);
        if (brief) putDown(color.image);
        own.drop = () => {
          color.dispose();
          gathered.dispose();
          relief.color.value = plain.color;
          relief.shape.value = plain.shape;
        };
      })
      .catch((error: unknown) => console.warn("A surface stays plain:", error))
      .finally(() => (own.settled = true));
  };
  return {
    deep,
    reliefs,
    get loaded() {
      return [...kept.values()].every(({ settled }) => settled);
    },
    only(kinds) {
      for (const [kind, own] of kept) {
        if (kinds.includes(kind)) continue;
        kept.delete(kind);
        own.drop();
      }
      for (const kind of kinds) {
        if (!kept.has(kind)) load(kind);
        // One may still be on its way from when nobody waited for it.
        else for (const name of picturesOf(kind)) hurry(surfaceUrl(name));
      }
    },
  };
}

/** Still, dark water in a relief: what it covers, the wet stone along it, and the light on it. */
const WATER = /* glsl */ `
        // Its edge follows the stones, not every grain on them.
        float dsUnder = vShare - mix(textureLod(uShape, dsUv, 4.0).a, dsShape.a, 0.3);
        float dsLine = max(fwidth(dsUnder), 0.002);
        float dsWet = smoothstep(0.0, dsLine, dsUnder);
        // Stone just out of the water is dark with it.
        diffuseColor.rgb *= mix(1.0, 0.6, smoothstep(-0.05, -0.035, dsUnder));
        // One sees a little way down: first the stone through it, then nothing.
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(0.5, 1.0, 1.12) + vec3(0.0, 0.006, 0.009), vec3(0.008, 0.024, 0.031), smoothstep(0.1, 0.125, dsUnder)), dsWet);
        // Light lies on it in long strokes, level to the eye, and broken by the stones.
        vec2 dsLie = (viewMatrix * vec4(vGround.x, 0.0, vGround.y, 0.0)).xy;
        float dsRow = dsLie.y * 5.2 + sin(dsLie.x * 1.3) * 0.12;
        float dsNth = floor(dsRow);
        float dsAlong = sin(dsLie.x * 1.9 + dsNth * 2.4) + sin(dsLie.x * 3.1 + dsNth * 5.3) * 0.6;
        float dsThick = 0.13 * smoothstep(0.75, 1.35, dsAlong);
        float dsGleam = smoothstep(0.0, 0.05, dsThick - abs(fract(dsRow) - 0.5)) * step(0.001, dsThick) * smoothstep(0.02, 0.04, dsUnder) * (1.0 - smoothstep(0.01, 0.03, dsLine));
        // And a fine bright line where it meets a stone.
        dsGleam = max(dsGleam, 0.3 * dsWet * (1.0 - smoothstep(dsLine * 1.4, dsLine * 2.4, dsUnder)) * (1.0 - smoothstep(0.008, 0.02, dsLine)));
        float dsFine = max(fwidth(vGround.x), fwidth(vGround.y));
        if (dsWet > 0.0) dsGleam = max(dsGleam, 0.8 * dsWet * dsRings(vGround, dsFine));`;

/**
 * Lays a surface over a material that `FogField.patch` has already been
 * through. With `depth` (in scene units) the relief has real depth: what
 * is low is hidden behind what stands out, as the camera looks.
 */
/** What `lay` may add to a surface. */
export interface Laying {
  /** How deep the relief is, in scene units. */
  depth?: number;
  /** Stone's fine grain over it, this many times as small as the surface itself. */
  grain?: { relief: Relief; times: number };
  /** Lies over another floor: by the geometry's `share`, its high stones show last and its joints first give way. */
  over?: boolean;
  /**
   * Water stands in it, up to the geometry's `share` of the relief's height: it
   * fills the joints first, then covers what lies low.
   */
  water?: Life;
}

export function lay<M extends MeshStandardMaterial | MeshLambertMaterial>(
  material: M,
  relief: Relief,
  deep: IUniform<number>,
  { depth = 0, grain, over = false, water }: Laying = {},
): M {
  const fog = material.onBeforeCompile;
  const shared = over || water !== undefined;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    fog.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uColor: relief.color,
      uShape: relief.shape,
      uDepth: { value: depth },
      uDeep: deep,
      ...(water && { uRings: water.rings }),
      ...(grain && { uGrain: grain.relief.shape, uTimes: { value: grain.times } }),
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec2 vSurface;${shared ? "\nattribute float share;\nvarying float vShare;" : ""}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvSurface = uv;${shared ? "\nvShare = share;" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSurface;
        ${shared ? "varying float vShare;" : ""}
        uniform sampler2D uColor;
        uniform sampler2D uShape;
        uniform float uDepth;
        uniform float uDeep;
        ${water ? WATER_RINGS : ""}
        ${grain ? "uniform sampler2D uGrain; uniform float uTimes;" : ""}`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 dsUv = vSurface;
        vec2 dsX = dFdx(vSurface);
        vec2 dsY = dFdy(vSurface);
        vec3 dsN = normalize(vNormal);
        // The surface's own directions, from how it lies on the screen.
        vec3 dsP = dFdx(-vViewPosition);
        vec3 dsQ = dFdy(-vViewPosition);
        vec3 dsR = cross(dsQ, dsN);
        vec3 dsS = cross(dsN, dsP);
        float dsD = dot(dsP, dsR);
        ${
          depth > 0
            ? `if (uDeep > 0.5) {
          // What the eye passes over while it goes down to the bottom of the relief.
          vec3 slide = dsN - vec3(0.0, 0.0, 1.0) / max(dsN.z, 0.25);
          vec2 whole = (dsX * dot(slide, dsR) + dsY * dot(slide, dsS)) / dsD * uDepth;
          const float STEPS = 20.0;
          float was = 0.0;
          float level = 0.0;
          for (float i = 1.0; i <= STEPS; i++) {
            float gone = i / STEPS;
            float under = 1.0 - textureGrad(uShape, vSurface + whole * gone, dsX, dsY).a - gone;
            if (under <= 0.0) {
              level = gone - (under / (under - was)) / STEPS;
              break;
            }
            was = under;
            level = gone;
          }
          dsUv = vSurface + whole * level;
        }`
            : ""
        }
        vec4 dsColor = textureGrad(uColor, dsUv, dsX, dsY);
        vec4 dsShape = textureGrad(uShape, dsUv, dsX, dsY);
        ${over ? "if (vShare + (dsShape.a - 0.5) * 0.9 < 0.5) discard;" : ""}
        diffuseColor.rgb *= dsColor.rgb;
        ${
          grain
            ? `vec4 dsGrain = textureGrad(uGrain, dsUv * uTimes, dsX * uTimes, dsY * uTimes);
        diffuseColor.rgb *= 0.9 + dsGrain.a * 0.2;`
            : ""
        }
        ${water ? WATER : ""}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        water
          ? "totalEmissiveRadiance += dsGleam * vec3(0.018, 0.075, 0.072);"
          : "#include <emissivemap_fragment>",
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = dsShape.b;")
      .replace(
        "#include <normal_fragment_maps>",
        `{
          vec3 t = (dsR * dsX.x + dsS * dsY.x) * sign(dsD);
          vec3 b = (dsR * dsX.y + dsS * dsY.y) * sign(dsD);
          float most = max(dot(t, t), dot(b, b));
          float k = most > 0.0 ? inversesqrt(most) : 0.0;
          vec2 slope = dsShape.xy * 2.0 - 1.0;
          ${grain ? "slope += (dsGrain.xy * 2.0 - 1.0) * 0.12;" : ""}
          ${water ? "slope *= 1.0 - dsWet;" : ""}
          normal = normalize(t * k * slope.x + b * k * slope.y + dsN * sqrt(max(0.05, 1.0 - dot(slope, slope))));
        }`,
      );
  };
  material.customProgramCacheKey = () =>
    `${key}-laid-${depth > 0 ? "deep" : "flat"}${grain ? "-grain" : ""}${over ? "-over" : ""}${water ? "-water" : ""}`;
  return material;
}
