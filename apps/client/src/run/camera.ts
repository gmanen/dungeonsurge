/**
 * The world screen's camera: the world pixel at the middle of the view and
 * a zoom. It follows the leader smoothly and zooms with the mouse wheel.
 * Pure maths; how the view is turned is in scene/iso.ts.
 */
import type { Point } from "../layout.ts";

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

/** The camera after a wheel turn (`deltaY` as the browser gives it: positive zooms out). */
export function zoomCamera(camera: Camera, deltaY: number): Camera {
  const factor = Math.exp(-deltaY * 0.0015);
  return { ...camera, zoom: clampZoom(camera.zoom * factor) };
}
