/**
 * Eyes that move, for heads seen from near (`public/closeups`). Their faces are painted without an iris. The iris is a
 * picture of its own, laid between the lids by the shader: it slides under them, while the lid's shadow and the lights stay
 * (`Gaze` in tools/kit/faces.py).
 */
import { Vector2, Vector4, type Material, type Texture } from "three";

/** One eye, by a face's picture: the middle of its iris, its two radii, how wide the pupil is, and 1 or -1 for her left or right. */
export type Eye = readonly [
  u: number,
  v: number,
  ru: number,
  rv: number,
  pupil: number,
  way: number,
];

export interface Sight {
  /** The iris, dyed. */
  iris: Texture;
  /** Where the eyes look, in the iris's radii: to her left, and down. */
  at: { value: Vector2 };
}

/** The iris leaves this much of its picture free round itself (`IRIS` in faces.py), whose border is this wide. */
const FREE = 1.06;
const BORDER = 4 / 264;
/** How far it can go before it leaves the white or the lids (an eighth of the eye's width, 0.08 of its height). */
const FARTHEST = { x: 0.36, y: 0.16 };

/** `lids`: red where the iris shows, green the shadow of the lid, blue the lights. */
export function seeing(
  material: Material,
  eyes: readonly Eye[],
  lids: Texture,
  sight: Sight,
): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}-seeing`;
  // An eye pressed shut has none.
  const both = [0, 1].map((i): Eye => eyes[i] ?? [9, 9, 1, 1, 1, 1]);
  const own = {
    uIris: { value: sight.iris },
    uLids: { value: lids },
    uGaze: sight.at,
    uEyes: { value: both.map(([u, v, ru, rv]) => new Vector4(u, v, ru, rv)) },
    uPupils: { value: both.map(([, , , , pupil, way]) => new Vector2(pupil, way)) },
  };
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, own);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uIris; uniform sampler2D uLids; uniform vec2 uGaze;
        uniform vec4 uEyes[2]; uniform vec2 uPupils[2];
        vec4 irisAt(vec2 uv, vec4 eye, vec2 pupil) {
          vec2 q = (uv - eye.xy) / eye.zw - uGaze;
          q *= mix(1.0 / pupil.x, 1.0, smoothstep(0.0, 1.0, length(q)));
          q.x *= pupil.y;
          vec2 t = 0.5 + clamp(q / ${(2 * FREE).toFixed(3)}, -0.5, 0.5);
          return texture2D(uIris, mix(vec2(${BORDER.toFixed(5)}), vec2(${(1 - BORDER).toFixed(5)}), t));
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 lid = texture2D(uLids, vMapUv).rgb;
          // The lights go along with the iris, but not all the way, and never onto the skin.
          lid.b = min(1.0, lid.r + lid.b) * texture2D(uLids, vMapUv - 0.7 * uGaze * uEyes[0].zw).b;
          vec4 left = irisAt(vMapUv, uEyes[0], uPupils[0]);
          vec4 right = irisAt(vMapUv, uEyes[1], uPupils[1]);
          vec4 iris = abs(vMapUv.x - uEyes[0].x) < abs(vMapUv.x - uEyes[1].x) ? left : right;
          // Painted colours are mixed as a painter's program does it.
          vec3 paint = pow(diffuseColor.rgb, vec3(1.0 / 2.2));
          vec3 white = mix(vec3(0.953, 0.929, 0.937), vec3(0.725, 0.678, 0.776), 0.92 * lid.g);
          vec3 colour = pow(iris.rgb, vec3(1.0 / 2.2)) * mix(1.0, 0.52, lid.g);
          paint = max(paint + iris.a * lid.r * (colour - white), 0.0);
          diffuseColor.rgb = pow(mix(paint, vec3(1.0), lid.b), vec3(2.2));
        }`,
      );
  };
}

/**
 * Where somebody looks who looks at nothing in particular: it stays for a while, then it is elsewhere at once, for eyes
 * never glide. Mostly near the middle. Call it with the seconds gone by, and which share of the way they may go; true: it has just moved, a good moment to blink.
 */
export function wandering(
  at: Vector2,
  chance: () => number = Math.random,
): (seconds: number, reach?: number) => boolean {
  let left = 1 + chance() * 2;
  return (seconds, reach = 1) => {
    left -= seconds;
    if (left > 0) return false;
    left = 1 + chance() * 3;
    const back = chance() < 0.4;
    const some = (most: number): number => (chance() * 2 - 1) * most * reach;
    const from = at.x;
    if (back) at.set(0, 0);
    else at.set(some(FARTHEST.x), some(FARTHEST.y));
    return Math.abs(at.x - from) > FARTHEST.x / 2;
  };
}
