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

export interface Relief {
  color: IUniform<Texture>;
  /** The normal's x and y, roughness, height. */
  shape: IUniform<Texture>;
}

export interface Surfaces {
  /** 1 while reliefs have real depth, 0 when the machine needs a cheaper picture. */
  readonly deep: IUniform<number>;
  readonly reliefs: Record<SurfaceKind, Relief>;
  /** Whether all pictures are there (or known not to come: then the surfaces stay plain). */
  readonly loaded: boolean;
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

async function picture(name: string, size: number): Promise<Texture> {
  const answer = await fetch(`./surfaces/${name}.webp`);
  if (!answer.ok) throw new Error(`no surface ${name}`);
  const image = await createImageBitmap(await answer.blob(), {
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
): Texture {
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
  return target.texture;
}

/** With `simple`, for a machine without a graphics card: small pictures, read once a pixel. */
export function loadSurfaces(renderer: WebGLRenderer, simple: boolean): Surfaces {
  const anisotropy = simple ? 1 : 8;
  const deep = { value: simple ? 0 : 1 };
  let waiting = 0;
  const reliefs = {} as Record<SurfaceKind, Relief>;
  for (const [kind, full] of Object.entries(SURFACES) as Array<[SurfaceKind, number]>) {
    const size = simple ? full / 4 : full;
    const relief: Relief = {
      color: { value: one(200, 190, 184, 255) },
      shape: { value: one(128, 128, 220, 255) },
    };
    reliefs[kind] = relief;
    waiting++;
    Promise.all([picture(`${kind}-color`, size), picture(`${kind}-relief`, size * 2)])
      .then(([color, shape]) => {
        color.colorSpace = SRGBColorSpace;
        relief.color.value = repeat(color, anisotropy);
        relief.shape.value = gather(renderer, shape, size, anisotropy);
        renderer.initTexture(color);
      })
      .catch((error: unknown) => console.warn("A surface stays plain:", error))
      .finally(() => waiting--);
  }
  return {
    deep,
    reliefs,
    get loaded() {
      return waiting === 0;
    },
  };
}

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
}

export function lay<M extends MeshStandardMaterial | MeshLambertMaterial>(
  material: M,
  relief: Relief,
  deep: IUniform<number>,
  { depth = 0, grain, over = false }: Laying = {},
): M {
  const fog = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    fog.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uColor: relief.color,
      uShape: relief.shape,
      uDepth: { value: depth },
      uDeep: deep,
      ...(grain && { uGrain: grain.relief.shape, uTimes: { value: grain.times } }),
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec2 vSurface;${over ? "\nattribute float share;\nvarying float vShare;" : ""}`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvSurface = uv;${over ? "\nvShare = share;" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSurface;
        ${over ? "varying float vShare;" : ""}
        uniform sampler2D uColor;
        uniform sampler2D uShape;
        uniform float uDepth;
        uniform float uDeep;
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
        }`,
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
          normal = normalize(t * k * slope.x + b * k * slope.y + dsN * sqrt(max(0.05, 1.0 - dot(slope, slope))));
        }`,
      );
  };
  material.customProgramCacheKey = () =>
    `${key}-laid-${depth > 0 ? "deep" : "flat"}${grain ? "-grain" : ""}${over ? "-over" : ""}`;
  return material;
}
