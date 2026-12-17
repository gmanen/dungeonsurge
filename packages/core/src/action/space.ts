/** Hexes and world points (`Vec`): neighbouring hex centres are 1 apart, pointy-top. */
import { hex, hexRound, type Hex } from "../hex.ts";
import type { Vec } from "./types.ts";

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
