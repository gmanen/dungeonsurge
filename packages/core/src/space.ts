/** Points and directions on the ground. Neighbouring hex centres are 1 apart, pointy-top. */
import { hex, hexRound, type Hex } from "./hex.ts";

/** A point or a direction, in world units (hexes). */
export interface Vec {
  x: number;
  y: number;
}

const HALF_SQRT3 = Math.sqrt(3) / 2;

/** Centre of a hex, in world units. */
export function hexToWorld(h: Hex): Vec {
  return { x: h.q + h.r / 2, y: HALF_SQRT3 * h.r };
}

/** The hex a world point lies in. */
export function worldToHex(p: Vec): Hex {
  const r = p.y / HALF_SQRT3;
  const q = p.x - r / 2;
  const h = hexRound(q, r);
  return hex(h.q, h.r);
}

export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const fromAngle = (angle: number): Vec => ({ x: Math.cos(angle), y: Math.sin(angle) });
export const angleTo = (from: Vec, to: Vec): number => Math.atan2(to.y - from.y, to.x - from.x);

/** The direction of `v`, or nothing when it has none. */
export function direction(v: Vec): Vec {
  const length = Math.hypot(v.x, v.y);
  return length < 1e-6 ? { x: 0, y: 0 } : { x: v.x / length, y: v.y / length };
}

/** The point `length` away from `from` towards `to`. */
export const towards = (from: Vec, to: Vec, length: number): Vec =>
  add(from, scale(direction(sub(to, from)), length));

/** The angle between two directions, 0 to PI. */
export function turnBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

/** How far `p` is from the segment `a`-`b`. */
export function offSegment(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const square = ab.x * ab.x + ab.y * ab.y;
  const t = square < 1e-9 ? 0 : ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / square;
  return distance(p, add(a, scale(ab, Math.max(0, Math.min(1, t)))));
}
