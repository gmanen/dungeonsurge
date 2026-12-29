/**
 * The world screen's camera: the world pixel at the middle of the view and
 * a zoom. It follows the leader smoothly, leans towards a fight and zooms
 * with the mouse wheel. Pure maths; how the view is turned is in scene/iso.ts.
 */
import type { Point } from "../layout.ts";
import { UNIT, viewToWorld, WORLD_HEX, worldToView } from "../scene/iso.ts";

export interface Camera {
  /** The world pixel at the middle of the view. */
  x: number;
  y: number;
  zoom: number;
}

export const ZOOM_MIN = 0.7;
export const ZOOM_MAX = 4;
/** Close enough to see faces, far enough to see a torch's light end. */
export const ZOOM_START = 1.8;
/** How fast the camera catches up: about 1 - e^-k of the way each second. */
export const FOLLOW_RATE = 6;
/** Farther than this (world pixels) from its target, the camera jumps rather than slides. */
export const SNAP_DISTANCE = 1600;

export const clampZoom = (zoom: number): number =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(zoom) ? zoom : 1));

/** The camera `seconds` later, moved towards `target` with an exponential ease. */
export function followCamera(
  camera: Camera,
  target: Point,
  seconds: number,
  rate = FOLLOW_RATE,
): Camera {
  const dx = target.x - camera.x;
  const dy = target.y - camera.y;
  if (Math.hypot(dx, dy) > SNAP_DISTANCE) return { ...camera, x: target.x, y: target.y };
  const t = seconds > 0 ? 1 - Math.exp(-rate * seconds) : 0;
  return { ...camera, x: camera.x + dx * t, y: camera.y + dy * t };
}

/**
 * How far the camera leans towards a fight: 1 puts its middle, the leader
 * counted in, at the middle of the view; 0 switches leaning off.
 */
export const LEAN = 1;
/** Who is farther from the leader than this (world pixels) does not count; the nearer, the more. */
export const LEAN_REACH = 14 * UNIT;
/** The leader stays this near the middle of the view, as shares of its width and height: clear of the panels. */
export const LEAN_ROOM = { across: 0.2, up: 0.14 };
/** About 1 - e^-k of the way each second, and never faster than this (world pixels a second). */
const LEAN_RATE = 1.5;
const LEAN_SPEED = 2 * UNIT;

/** How far from the leader the middle of the view should be, for a fight with `others` in sight. */
export function leanTowards(
  leader: Point,
  others: readonly Point[],
  view: { width: number; height: number; zoom: number },
  strength = LEAN,
): Point {
  let [x, y, all] = [0, 0, 1];
  for (const other of others) {
    const [dx, dy] = [other.x - leader.x, other.y - leader.y];
    // Fading with distance, so that nobody who comes or goes makes the view jump.
    const weight = Math.max(0, 1 - Math.hypot(dx, dy) / LEAN_REACH);
    x += dx * weight;
    y += dy * weight;
    all += weight;
  }
  const from = { ...view, x: 0, y: 0 };
  const at = worldToView(from, { x: (x / all) * strength, y: (y / all) * strength });
  const [right, down] = [at.x - view.width / 2, at.y - view.height / 2];
  const out = Math.max(
    1,
    Math.abs(right) / (LEAN_ROOM.across * view.width),
    Math.abs(down) / (LEAN_ROOM.up * view.height),
  );
  return viewToWorld(from, { x: view.width / 2 + right / out, y: view.height / 2 + down / out });
}

/** The lean `seconds` later, on its slow way to `target`. */
export function easeLean(lean: Point, target: Point, seconds: number): Point {
  const [dx, dy] = [target.x - lean.x, target.y - lean.y];
  const far = Math.hypot(dx, dy);
  if (far === 0 || seconds <= 0) return lean;
  const step = Math.min(far * (1 - Math.exp(-LEAN_RATE * seconds)), LEAN_SPEED * seconds);
  return { x: lean.x + (dx / far) * step, y: lean.y + (dy / far) * step };
}

/** On a small screen the leader stays this near the middle in a fight, as shares of its width and height, whatever else draws the view away. */
export const KEEP_ROOM = { across: 0.24, up: 0.24 };

/** The camera moved just so far that the leader is within `room` of its middle: whoever runs away sees where to. */
export function keepNear(
  camera: Camera,
  leader: Point,
  view: { width: number; height: number; zoom: number },
  room = KEEP_ROOM,
): Camera {
  const at = worldToView({ ...view, x: camera.x, y: camera.y }, leader);
  const over = (off: number, most: number) => off - Math.max(-most, Math.min(most, off));
  const right = over(at.x - view.width / 2, room.across * view.width);
  const down = over(at.y - view.height / 2, room.up * view.height);
  if (right === 0 && down === 0) return camera;
  const by = viewToWorld(
    { ...view, x: 0, y: 0 },
    { x: view.width / 2 + right, y: view.height / 2 + down },
  );
  return { ...camera, x: camera.x + by.x, y: camera.y + by.y };
}

/** A boss who comes in stands so far (world pixels) above the middle of its feet, for its size. */
const CHEST = WORLD_HEX * 0.9;
/** How close the view goes to one of size 1, and at most; on a smaller screen than this, less. */
const BOSS_ZOOM = { one: 6, most: 4.3 };
const BOSS_ROOM = { width: 390, height: 720 };

/** Somebody the view goes to: how large they are beside others, and `close`: how far it has gone (0 to 1). */
export interface Coming {
  at: Point;
  size: number;
  close: number;
}

/** The camera on its way to a boss who comes in: the larger it is, the farther off it is seen from. */
export function towardsBoss(
  camera: Camera,
  boss: Coming | null,
  screen: { width: number; height: number },
): Camera {
  if (!boss) return camera;
  const { at, size, close } = boss;
  const flat = { x: 0, y: 0, width: 0, height: 0, zoom: 1 };
  const up = viewToWorld(flat, { x: 0, y: -CHEST * Math.min(size, 1.3) });
  const room = Math.min(1, screen.width / BOSS_ROOM.width, screen.height / BOSS_ROOM.height);
  const zoom = Math.min(BOSS_ZOOM.most, BOSS_ZOOM.one / size) * room;
  return {
    x: camera.x + (at.x + up.x - camera.x) * close,
    y: camera.y + (at.y + up.y - camera.y) * close,
    zoom: camera.zoom + (zoom - camera.zoom) * close,
  };
}

/** The camera after a wheel turn (`deltaY` as the browser gives it: positive zooms out). */
export function zoomCamera(camera: Camera, deltaY: number): Camera {
  const factor = Math.exp(-deltaY * 0.0015);
  return { ...camera, zoom: clampZoom(camera.zoom * factor) };
}
