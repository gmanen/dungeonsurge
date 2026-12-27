/**
 * How the people in a talk are seen, as in a film: the view goes close to whoever speaks, and nobody
 * turns their back on it. Pure maths; the way the scene is seen from is in scene/iso.ts.
 */
import type { Point } from "../layout.ts";
import { screenToGround, UNIT, viewToWorld, worldToView } from "../scene/iso.ts";

/** Whoever looks at the camera looks this way. */
const TO_CAMERA = screenToGround({ x: 0, y: 1 });
const AHEAD = Math.atan2(TO_CAMERA.y, TO_CAMERA.x);
/** Turned farther from the camera than this, a face is not seen any more. */
const PROFILE = (58 * Math.PI) / 180;
/** The view lies so far between whoever speaks and whom they speak to. */
const BETWEEN = 0.3;
/** Somebody standing is seen from here up, something lying on the floor from there. */
const CHEST = 1.1 * UNIT;
const FLOOR = 0.2 * UNIT;
/** So many screen pixels, across and up, are for each time closer. */
const ROOM = { across: 125, up: 230 };
const CLOSEST = 3.3;
/** About 1 - e^-k of the way to the next shot each second. */
const UNHURRIED = 3.2;

/** The turn (radians, on the ground) of somebody who looks from `from` at `to`, but not away from the camera. */
export function facing(from: Point, to: Point): number {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const off = Math.atan2(Math.sin(angle - AHEAD), Math.cos(angle - AHEAD));
  return AHEAD + Math.max(-PROFILE, Math.min(PROFILE, off));
}

export interface Shot {
  middle: Point;
  zoom: number;
}

/** Close to somebody who speaks to `to`, or, without `to`, to something on the floor. */
export function closeShot(
  who: Point,
  to: Point | null,
  size: { width: number; height: number },
): Shot {
  const flat = { x: 0, y: 0, width: 0, height: 0, zoom: 1 };
  const up = viewToWorld(flat, { x: 0, y: -(to ? CHEST : FLOOR) });
  const across = to ? { x: (to.x - who.x) * BETWEEN, y: (to.y - who.y) * BETWEEN } : { x: 0, y: 0 };
  return {
    middle: { x: who.x + across.x + up.x, y: who.y + across.y + up.y },
    zoom: Math.min(CLOSEST, size.width / ROOM.across, size.height / ROOM.up),
  };
}

/** Room under somebody's feet, and over the head of whoever is looked at (shares of the view's height). */
const UNDER = 0.05;
const HEADROOM = 0.06;
const STANDING = 1.9 * UNIT;
export const LYING = 0.4 * UNIT;

/**
 * The shot, lowered so far that the words cover none of the `people` in it, as long as `seen`, whom
 * it is about and who is so `tall`, stays in the picture. On screen (shares of its height) its middle is shown at
 * `middle`, and the words begin at `words`.
 */
export function clearOfWords(
  shot: Shot,
  seen: Point,
  people: readonly Point[],
  size: { width: number; height: number },
  on: { middle: number; words: number },
  tall = STANDING,
): Shot {
  const view = { ...shot.middle, width: 0, height: 0, zoom: shot.zoom };
  const place = (p: Point, tall = 0) => {
    const { x, y } = worldToView(view, p, tall);
    return { x: x + size.width / 2, y: y + size.height * on.middle };
  };
  const feet = people.map((p) => place(p)).filter(({ x }) => x > 0 && x < size.width);
  const covered = Math.max(0, ...feet.map(({ y }) => y - size.height * (on.words - UNDER)));
  const room = Math.max(0, place(seen, tall).y - size.height * HEADROOM);
  const down = viewToWorld({ ...view, x: 0, y: 0 }, { x: 0, y: Math.min(covered, room) });
  return { ...shot, middle: { x: shot.middle.x + down.x, y: shot.middle.y + down.y } };
}

/** The shot `seconds` later on its way to another one: without hurry. */
export function easeShot(now: Shot, next: Shot, seconds: number): Shot {
  const k = 1 - Math.exp(-UNHURRIED * seconds);
  return {
    middle: {
      x: now.middle.x + (next.middle.x - now.middle.x) * k,
      y: now.middle.y + (next.middle.y - now.middle.y) * k,
    },
    zoom: now.zoom + (next.zoom - now.zoom) * k,
  };
}
