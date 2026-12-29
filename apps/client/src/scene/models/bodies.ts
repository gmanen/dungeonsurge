/**
 * One body with settings (bodies.json), in place of the few fixed builds of `builds.ts`. A setting says how far the space
 * round the body is stretched (`skins.ts`), not what happens to one part of it. So whatever lies in that space goes along: the
 * bare body, any clothes made for it, straps, buckles, the joints, and the places where a resting hand touches the body
 * (`fits`). Layers keep their order, because no two points ever change places (`test/bodies.test.ts`).
 */
import { BODY_SETTINGS, type Body, type BodyBase } from "@dungeonsurge/content";
import { MathUtils, Vector3 } from "three";
import { NECK, skinGoing, type Settings } from "./skins.ts";
import type { Going } from "./space.ts";

const { smoothstep: smooth } = MathUtils;

/** Somebody's body: which base (bodies.json), all settings, and how large the head is beside the usual. */
export type BodyShape = Settings & { readonly base: string; readonly head: number };

/** The game draws everybody as tall as this unless told otherwise, in centimetres. */
const USUAL = 175;

/** What a body in the data comes to: its shape, and its size beside the usual. */
export function bodyOf(
  bodies: readonly BodyBase[],
  body: Body,
): { shape: BodyShape; scale: number } | null {
  const base = bodies.find((b) => b.id === body.base);
  if (!base) return null;
  const own = Object.fromEntries(BODY_SETTINGS.map((key) => [key, body[key] ?? 0])) as Settings;
  // With the head lower on the shoulders the whole body is as much larger, to be as tall as was said.
  const scale = (body.height ?? base.height.usual) / (USUAL - 100 * NECK.down);
  // A big head on a small body reads as a child: that of somebody short or slight is a little smaller.
  const less =
    0.05 * smooth(-(own.weight + 0.5 * own.shoulders), 0, 0.6) + 0.06 * smooth(1 - scale, 0, 0.06);
  return { shape: { ...own, base: base.id, head: base.head - less }, scale };
}

export const goingOf = (shape: BodyShape): Going => skinGoing(shape.base, shape);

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
