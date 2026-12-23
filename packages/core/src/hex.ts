/**
 * Hex grid maths with axial coordinates (q, r), pointy-top layout.
 * Reference: https://www.redblobgames.com/grids/hexagons/
 *
 * Pure functions only; rendering lives in the client.
 */
export interface Hex {
  readonly q: number;
  readonly r: number;
}

export const hex = (q: number, r: number): Hex => ({ q, r });

export const hexEquals = (a: Hex, b: Hex): boolean => a.q === b.q && a.r === b.r;

export const hexAdd = (a: Hex, b: Hex): Hex => hex(a.q + b.q, a.r + b.r);

export const hexKey = (h: Hex): string => `${h.q},${h.r}`;

/** The six directions, clockwise from east. */
export const HEX_DIRECTIONS: readonly Hex[] = [
  hex(1, 0),
  hex(1, -1),
  hex(0, -1),
  hex(-1, 0),
  hex(-1, 1),
  hex(0, 1),
];

export function hexNeighbors(h: Hex): Hex[] {
  return HEX_DIRECTIONS.map((d) => hexAdd(h, d));
}

export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Hexes exactly `radius` steps from center. */
export function hexRing(center: Hex, radius: number): Hex[] {
  if (radius === 0) return [center];
  const out: Hex[] = [];
  let h = hexAdd(center, hex(-radius, radius)); // start south-west, walk clockwise
  for (const dir of HEX_DIRECTIONS) {
    for (let i = 0; i < radius; i++) {
      out.push(h);
      h = hexAdd(h, dir);
    }
  }
  return out;
}

/** All hexes within `radius` steps of center (a filled hexagon). */
export function hexesWithin(center: Hex, radius: number): Hex[] {
  const out: Hex[] = [];
  for (let k = 0; k <= radius; k++) out.push(...hexRing(center, k));
  return out;
}

/** Straight line from a to b inclusive (cube lerp + rounding). */
export function hexLine(a: Hex, b: Hex): Hex[] {
  const n = hexDistance(a, b);
  if (n === 0) return [a];
  const out: Hex[] = [];
  // Nudge to avoid landing exactly on edges.
  const eps = 1e-6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(hexRound(a.q + eps + (b.q - a.q) * t, a.r + eps + (b.r - a.r) * t));
  }
  return out;
}

export function hexRound(fq: number, fr: number): Hex {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  // +0 normalises -0 so keys and equality stay stable.
  return hex(q + 0, r + 0);
}

export const hexSubtract = (a: Hex, b: Hex): Hex => hex(a.q - b.q, a.r - b.r);

export function hexFromKey(key: string): Hex {
  const [q, r] = key.split(",").map(Number);
  return hex(q ?? 0, r ?? 0);
}
