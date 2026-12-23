/** Pointy-top hex geometry on screen. Pure: the hex maths itself lives in core. */
import { hexRound, type Hex } from "@dungeonsurge/core";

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
