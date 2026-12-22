/** Pointy-top hex geometry on screen. Pure: the hex maths itself lives in core. */
import { HEX_DIRECTIONS, hexRound, type Hex } from "@dungeonsurge/core";

export interface Point {
  x: number;
  y: number;
}

const SQRT3 = Math.sqrt(3);

/** Pointy-top hex to pixel centre. */
export function hexToPixel(h: Hex, size: number): Point {
  return {
    x: size * SQRT3 * (h.q + h.r / 2),
    y: size * 1.5 * h.r,
  };
}

/** The hex under a pixel, the inverse of `hexToPixel`. */
export function pixelToHex(x: number, y: number, size: number): Hex {
  const r = y / (1.5 * size);
  const q = x / (SQRT3 * size) - r / 2;
  return hexRound(q, r);
}

/** Corner points of a pointy-top hex, as a flat list of coordinates. */
export function hexCorners(cx: number, cy: number, size: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(cx + size * Math.cos(angle), cy + size * Math.sin(angle));
  }
  return pts;
}

/** Largest hex size at which an arena of `radius` fits in a box, `padding` pixels from each edge. */
export function fitHexSize(width: number, height: number, radius: number, padding = 0): number {
  const across = SQRT3 * (2 * radius + 1);
  const down = 3 * radius + 2;
  const size = Math.min((width - 2 * padding) / across, (height - 2 * padding) / down);
  return Math.max(4, size);
}

/** Screen angle in radians (y grows downwards) of a facing, an index into HEX_DIRECTIONS. */
export function facingAngle(facing: number): number {
  const step = HEX_DIRECTIONS[((facing % 6) + 6) % 6] as Hex;
  const p = hexToPixel(step, 1);
  return Math.atan2(p.y, p.x);
}

/** Point at `t` (0..1) along a polyline, by segment count: every segment takes the same time. */
export function alongPath(points: readonly Point[], t: number): Point {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  const last = points[points.length - 1] as Point;
  if (points.length === 1 || t <= 0) return first;
  if (t >= 1) return last;
  const scaled = t * (points.length - 1);
  const i = Math.floor(scaled);
  const a = points[i] as Point;
  const b = points[i + 1] as Point;
  const f = scaled - i;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
