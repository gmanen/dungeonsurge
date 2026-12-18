/**
 * The world screen's camera: the world pixel at the middle of the view and
 * a zoom. It follows the leader smoothly and zooms with the mouse wheel.
 * Pure maths, no Pixi.
 */
import type { Point } from "../layout.ts";

export interface Camera {
  /** The world pixel at the middle of the view. */
  x: number;
  y: number;
  zoom: number;
}

export interface Screen {
  width: number;
  height: number;
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2.5;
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

/** A point of the view (CSS pixels from its top left) in world pixels. */
export function screenToWorld(camera: Camera, screen: Screen, at: Point): Point {
  return {
    x: camera.x + (at.x - screen.width / 2) / camera.zoom,
    y: camera.y + (at.y - screen.height / 2) / camera.zoom,
  };
}

/** A world pixel as a point of the view. */
export function worldToScreen(camera: Camera, screen: Screen, at: Point): Point {
  return {
    x: screen.width / 2 + (at.x - camera.x) * camera.zoom,
    y: screen.height / 2 + (at.y - camera.y) * camera.zoom,
  };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** What the view shows, in world pixels, grown by `margin` world pixels on every side. */
export function viewBounds(camera: Camera, screen: Screen, margin = 0): Bounds {
  const halfW = screen.width / 2 / camera.zoom + margin;
  const halfH = screen.height / 2 / camera.zoom + margin;
  return {
    minX: camera.x - halfW,
    minY: camera.y - halfH,
    maxX: camera.x + halfW,
    maxY: camera.y + halfH,
  };
}

/** Whether two boxes overlap: a chunk of the map is drawn only when it does with the view. */
export const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
