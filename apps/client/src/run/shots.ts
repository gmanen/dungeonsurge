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
/** So many screen pixels, across and up, are for each time closer. */
const ROOM = { across: 125, up: 230 };
const CLOSEST = 3.3;
/** About 1 - e^-k of the way to the next shot each second. */
const UNHURRIED = 5;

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

/** Somebody or something in the picture: where it is on the ground, how tall, and how far to each side. */
export interface Subject {
  at: Point;
  tall: number;
  half: number;
}

/** Somebody on their feet, with their elbows and what they hold. */
export const standing = (at: Point): Subject => ({ at, tall: 1.9 * UNIT, half: 0.5 * UNIT });
export const lying = (at: Point): Subject => ({ at, tall: 0.4 * UNIT, half: UNIT });
export const burning = (at: Point): Subject => ({ at, tall: 0.8 * UNIT, half: 0.4 * UNIT });

/** The free part of the picture, as shares of its width and height: under the buttons, over the words. */
const FREE = { side: 0.03, top: 0.06, under: 0.05 };
/** Somebody else comes into the picture whole if it needn't be smaller than this for them (a share). */
const FOR_OTHERS = 0.85;
const FLAT = { x: 0, y: 0, width: 0, height: 0, zoom: 1 };

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** What they take up together on screen, at zoom 1. */
function boxOf(subjects: readonly Subject[]): Box {
  const each = subjects.map(({ at, tall, half }) => {
    const foot = worldToView(FLAT, at);
    const top = worldToView(FLAT, at, tall).y;
    return { left: foot.x - half, right: foot.x + half, top, bottom: foot.y };
  });
  return {
    left: Math.min(...each.map((b) => b.left)),
    right: Math.max(...each.map((b) => b.right)),
    top: Math.min(...each.map((b) => b.top)),
    bottom: Math.max(...each.map((b) => b.bottom)),
  };
}

/**
 * As close as all of `subjects` allow, whole and clear of the words. `others` who stand near come
 * in too where that costs little, the nearest first, so that nobody is cut in two at the edge. On
 * screen (shares of its height) the shot's middle is shown at `middle`, and the words begin at `words`.
 */
export function shotOf(
  subjects: readonly Subject[],
  others: readonly Subject[],
  size: { width: number; height: number },
  on: { middle: number; words: number },
): Shot {
  const free = {
    width: size.width * (1 - 2 * FREE.side),
    top: size.height * FREE.top,
    bottom: size.height * (on.words - FREE.under),
  };
  const zoomFor = (box: Box): number =>
    Math.min(
      CLOSEST,
      size.width / ROOM.across,
      size.height / ROOM.up,
      free.width / (box.right - box.left),
      Math.max(1, free.bottom - free.top) / (box.bottom - box.top),
    );
  let taken = [...subjects];
  let box = boxOf(taken);
  const least = zoomFor(box) * FOR_OTHERS;
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const far = (one: Subject): number => {
    const at = worldToView(FLAT, one.at);
    return Math.hypot(at.x - x, at.y - y);
  };
  for (const one of [...others].sort((a, b) => far(a) - far(b))) {
    const wider = boxOf([...taken, one]);
    if (zoomFor(wider) < least) continue;
    taken = [...taken, one];
    box = wider;
  }
  const zoom = zoomFor(box);
  const down = ((free.top + free.bottom) / 2 - size.height * on.middle) / zoom;
  return {
    middle: viewToWorld(FLAT, {
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2 - down,
    }),
    zoom,
  };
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
