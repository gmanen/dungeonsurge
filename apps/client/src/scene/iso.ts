/**
 * The isometric view: where a point of the ground is on screen and back.
 * The camera is orthographic, turned by `YAW` and looking down at
 * `ELEVATION`. Ground points are world pixels (`WORLD_HEX` per hex size, y
 * grows "south"), as the rest of the client uses them; heights are in the
 * same pixels. Pure maths, no three.js.
 */
import type { Vec } from "@dungeonsurge/core";
import type { Point } from "../layout.ts";

/** Hex size (centre to corner) in world pixels. In the 3D scene it is 1. */
export const WORLD_HEX = 30;
/** World pixels between two neighbouring hex centres: one hex of distance in the rules. */
export const UNIT = WORLD_HEX * Math.sqrt(3);
/** A place of the rules (hexes, `hexToWorld`) in world pixels. */
export const toPixels = (at: Vec): Point => ({ x: at.x * UNIT, y: at.y * UNIT });
/** How far the camera is turned: 30 degrees puts a hex direction straight up the screen. */
export const YAW = Math.PI / 6;
/** How steeply it looks down. */
export const ELEVATION = (40 * Math.PI) / 180;

const COS = Math.cos(YAW);
const SIN = Math.sin(YAW);
const FLAT = Math.sin(ELEVATION);
const UPRIGHT = Math.cos(ELEVATION);

export interface IsoView {
  /** The world pixel at the middle of the view. */
  x: number;
  y: number;
  /** CSS pixels per world pixel. */
  zoom: number;
  width: number;
  height: number;
}

/** A ground point, raised by `height`, in CSS pixels from the view's top left. */
export function worldToView(view: IsoView, at: Point, height = 0): Point {
  const dx = at.x - view.x;
  const dy = at.y - view.y;
  const right = dx * COS + dy * SIN;
  const up = dx * SIN - dy * COS;
  return {
    x: view.width / 2 + right * view.zoom,
    y: view.height / 2 - (up * FLAT + height * UPRIGHT) * view.zoom,
  };
}

/** The ground point under a point of the view. */
export function viewToWorld(view: IsoView, at: Point): Point {
  const right = (at.x - view.width / 2) / view.zoom;
  const up = -(at.y - view.height / 2) / view.zoom / FLAT;
  return { x: view.x + right * COS + up * SIN, y: view.y + right * SIN - up * COS };
}

/** A direction on screen (y down) as a direction on the ground: "up" walks away from the camera. */
export function screenToGround(dir: Vec): Vec {
  return { x: dir.x * COS - dir.y * SIN, y: dir.x * SIN + dir.y * COS };
}

/** The ground direction as seen on screen, seen from straight above (the auto-map turns with the view). */
export function groundToScreen(dir: Vec): Vec {
  return { x: dir.x * COS + dir.y * SIN, y: -dir.x * SIN + dir.y * COS };
}

/** The ground direction that goes straight up the screen, away from the camera. */
export const AWAY: Vec = screenToGround({ x: 0, y: -1 });

/** The zoom at which a hexagonal arena of `radius` hexes fits in a box, walls included. */
export function arenaZoom(width: number, height: number, radius: number): number {
  const reach = (radius + 1) * Math.sqrt(3) * WORLD_HEX;
  return Math.max(0.2, Math.min(width / (2 * reach), height / (2 * reach * FLAT + 60)));
}

/** How close (world pixels) to a unit's feet a pointer always means that unit. */
const FEET = WORLD_HEX * 0.55;
/** The part of a figure that answers to the pointer: half its width, its height. */
const HALF_WIDTH = WORLD_HEX * 0.45;
const REACH_UP = WORLD_HEX * 1.4;

/**
 * Which figure a point of the view is on, or null. Figures stand up, so the
 * ground under the pointer is often behind the one the player means: a point
 * at somebody's feet is them, else the figure in front whose body it is on.
 */
export function figureAt<T>(
  view: IsoView,
  at: Point,
  figures: Iterable<{ id: T; at: Point; scale: number }>,
): T | null {
  const ground = viewToWorld(view, at);
  let feet: { id: T; d: number } | null = null;
  let body: { id: T; y: number } | null = null;
  for (const f of figures) {
    const d = Math.hypot(f.at.x - ground.x, f.at.y - ground.y);
    if (d <= FEET && (!feet || d < feet.d)) feet = { id: f.id, d };
    const base = worldToView(view, f.at);
    const top = worldToView(view, f.at, REACH_UP * f.scale);
    const inside =
      Math.abs(at.x - base.x) <= HALF_WIDTH * f.scale * view.zoom &&
      at.y <= base.y &&
      at.y >= top.y;
    if (inside && (!body || base.y > body.y)) body = { id: f.id, y: base.y };
  }
  return feet ? feet.id : body ? body.id : null;
}
