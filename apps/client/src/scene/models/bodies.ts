/**
 * One body with settings (bodies.json), in place of the few fixed builds of `builds.ts`. A setting says how far the space
 * round the body is stretched, not what happens to one part of it. So whatever lies in that space goes along: the bare
 * body, any clothes made for it, straps, buckles, the joints, and the places where a resting hand touches the body
 * (`fits`). Layers keep their order, because no two points ever change places (`test/bodies.test.ts`).
 */
import { BODY_SETTINGS, type Body, type BodyBase, type BodySetting } from "@dungeonsurge/content";
import { MathUtils, Vector3 } from "three";
import { ARM, along, armOf, line, type Going } from "./space.ts";

/** Somebody's body with everything added up: that of their base (bodies.json) and their own. */
export type BodyShape = Readonly<Record<BodySetting, number>>;

/** The game draws everybody as tall as this unless told otherwise, in centimetres. */
const USUAL = 175;

/** What a body in the data comes to: its shape, and its size beside the usual. */
export function bodyOf(
  bodies: readonly BodyBase[],
  body: Body,
): { shape: BodyShape; scale: number } | null {
  const base = bodies.find((b) => b.id === body.base);
  if (!base) return null;
  const shape = { ...base.shape };
  for (const key of BODY_SETTINGS) shape[key] += body[key] ?? 0;
  const height = body.height ?? base.height.usual;
  return { shape, scale: height / USUAL };
}

// By height (metres, of the body as it was made): how much wider or deeper, as a share.
const HEAVY = line([[0.1, 0.05], [0.5, 0.12], [0.85, 0.2], [1.04, 0.3], [1.2, 0.2], [1.34, 0.15], [1.4, 0]]); // prettier-ignore
const HEAVY_DEEP = line([[0.1, 0], [0.5, 0.1], [0.85, 0.12], [1.04, 0.16], [1.25, 0.12], [1.36, 0.06], [1.4, 0]]); // prettier-ignore
const BELLY = line([[0.2, 0], [0.6, 0.02], [0.86, 0.055], [1.03, 0.078], [1.17, 0.035], [1.3, 0]]); // prettier-ignore
const SLIGHT = line([[0.1, 0.05], [0.5, 0.09], [0.85, 0.08], [1.04, 0.1], [1.2, 0.09], [1.34, 0.06], [1.4, 0]]); // prettier-ignore
const WAIST = line([[0.86, 0.0], [0.98, 0.12], [1.06, 0.2], [1.15, 0.106], [1.28, 0.0]]); // prettier-ignore
const HIPS = line([[0.3, 0.0], [0.6, 0.073], [0.8, 0.176], [0.93, 0.221], [1.02, 0.044], [1.08, 0.0]]); // prettier-ignore
const SHOULDERS = line([[1.1, 0.0], [1.24, 0.079], [1.34, 0.17], [1.375, 0.105], [1.4, 0.0]]); // prettier-ignore
const STRONG = line([[0.1, 0.03], [0.32, 0.09], [0.5, 0.05], [0.72, 0.1], [0.9, 0.03], [1.04, 0.0], [1.24, 0.1], [1.34, 0.08], [1.4, 0]]); // prettier-ignore

const { smoothstep: smooth, lerp } = MathUtils;
/** Half the width of the trunk: what is further out goes along with its side. */
const SIDE = 0.17;

/**
 * Where breasts of a size are, from 0 to 1: two domes, as round below as at the sides, that run out softly above. Cloth
 * spans the middle, so between them it only goes down a little.
 */
function breastsOf(size: number): (x: number, y: number) => number {
  const s = Math.max(0, size);
  const [side, high] = [0.062 + 0.008 * s, 1.212 - 0.004 * s];
  const [wide, up, down] = [0.062 + 0.014 * s, 0.115 + 0.01 * s, 0.058 + 0.014 * s];
  return (x, y) => {
    const [across, over] = [Math.hypot(x, 0.012) - side, y - high];
    const r =
      (across / (across > 0 ? wide : side * 1.6)) ** 2 + (over / (over > 0 ? up : down)) ** 2;
    const dome = 1 - r;
    // The rim is no crease.
    return ((dome + Math.hypot(dome, 0.25)) / 2) * (1 - smooth(y, 1.34, 1.4));
  };
}

export function goingOf(shape: BodyShape): Going {
  const { weight, muscle, shoulders, waist, hips } = shape;
  const [heavy, slight] = [Math.max(0, weight), Math.max(0, -weight)];
  const wide = (y: number): number =>
    heavy * along(HEAVY, y) -
    slight * along(SLIGHT, y) +
    waist * along(WAIST, y) +
    hips * along(HIPS, y) +
    shoulders * along(SHOULDERS, y) +
    muscle * along(STRONG, y);
  const deep = (y: number): number =>
    heavy * along(HEAVY_DEEP, y) -
    0.8 * slight * along(SLIGHT, y) +
    0.55 * waist * along(WAIST, y) +
    0.6 * hips * along(HIPS, y) +
    0.9 * muscle * along(STRONG, y);
  /** An arm goes sideways as a whole, or its length would change with the breadth of the chest. */
  const out = heavy * 0.2 - slight * 0.05 + shoulders * 0.17 + muscle * 0.06;
  const breasts = breastsOf(shape.bust);
  /** How far they stand out. Larger ones are wider too, or they would come to a point. */
  const breast = shape.bust * (0.052 - 0.0045 * shape.bust);

  return {
    go(p, joint) {
      const { x: x0, y, z } = p;
      const x = Math.abs(x0);
      const arm = armOf(x, y);
      p.x += Math.sign(x0) * lerp(wide(y), out, arm) * SIDE * Math.tanh(x / SIDE);
      // Arms: heavier ones all along, strong ones above the elbow and below it, never the hands.
      const limb = 1 - smooth(x, 0.44, ARM.wrist);
      const swell =
        Math.exp(-(((x - 0.26) / 0.09) ** 2)) + 0.6 * Math.exp(-(((x - 0.45) / 0.06) ** 2));
      const stout = arm * (limb * (0.26 * heavy - 0.13 * slight) + 0.2 * muscle * swell);
      p.z += lerp(deep(y) * z, stout * (z - ARM.z), arm);
      // On top a thick arm goes over into the shoulder without a hump.
      // A sleeve that hangs far below the arm only goes along, or its folds would be pushed through each other.
      const under = 0.07 * Math.tanh((y - ARM.y) / 0.07);
      p.y += stout * under * (y > ARM.y ? smooth(x, 0.13, 0.26) : 1);
      if (joint || arm >= 1) return;
      const front = smooth(z, -0.03, 0.1) * (1 - arm);
      p.z += heavy * along(BELLY, y) * front * Math.exp(-((x / 0.19) ** 2));
      const full = front * breasts(x, y);
      p.z += breast * full;
      p.y -= 0.16 * breast * full;
    },
    juts: [0, 0],
  };
}

/** The joint of the hips in the body as made, and what one of its metres is in the scene. */
const HIP = 0.955;
const SCENE = 2 / (1.452 * 1.16);

/** Where a place on the body (from the joint of the hips, in the scene's units) is on this one: for hands that rest there. */
export function fitsOn(
  shape: BodyShape,
): (at: readonly [number, number, number]) => [number, number, number] {
  const { go } = goingOf(shape);
  const p = new Vector3();
  return ([x, y, z]) => {
    // What is held before the belly goes no further out than the belly does.
    p.set(x / SCENE, y / SCENE + HIP, MathUtils.clamp(z / SCENE, -0.16, 0.16));
    // Hands hang and rest beside the trunk, where only stretched arms are in the body as made.
    if (p.y > 1.08 && Math.abs(p.x) > 0.1) p.x = Math.sign(p.x) * Math.min(Math.abs(p.x), 0.1);
    const from = p.clone();
    go(p, false);
    p.sub(from).multiplyScalar(SCENE);
    return [x + p.x, y + p.y, z + p.z];
  };
}

/** The head of somebody short or slight is a little smaller: a big head on a small body reads as a child. */
export const headOf = (shape: BodyShape, scale: number): number =>
  1 -
  0.05 * smooth(-(shape.weight + 0.5 * shape.shoulders), 0, 0.6) -
  0.06 * smooth(1 - scale, 0, 0.06);
