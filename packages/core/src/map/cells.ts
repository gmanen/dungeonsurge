/**
 * Hexes as small integers, for the map's hot loops (sight, light, paths).
 * A cell packs (q, r) into one number; `lineIsClear` walks the same line as
 * `hexLine` (hex.ts) without allocating, so sight while exploring is the
 * combat rule exactly: something solid strictly between two hexes stops it.
 */
import { hex, type Hex } from "../hex.ts";

const OFFSET = 4096;
const SPAN = 8192;

export type Cell = number;

export const cellOf = (q: number, r: number): Cell => (q + OFFSET) * SPAN + (r + OFFSET);
export const cellOfHex = (h: Hex): Cell => cellOf(h.q, h.r);
export const cellQ = (c: Cell): number => Math.floor(c / SPAN) - OFFSET;
export const cellR = (c: Cell): number => (c % SPAN) - OFFSET;
export const hexOfCell = (c: Cell): Hex => hex(cellQ(c), cellR(c));
export const cellKey = (c: Cell): string => `${cellQ(c)},${cellR(c)}`;

export const cellOfKey = (key: string): Cell => {
  const comma = key.indexOf(",");
  return cellOf(Number(key.slice(0, comma)), Number(key.slice(comma + 1)));
};

/** The six neighbours, in HEX_DIRECTIONS order (clockwise from east). */
const STEPS = [
  cellOf(1, 0) - cellOf(0, 0),
  cellOf(1, -1) - cellOf(0, 0),
  cellOf(0, -1) - cellOf(0, 0),
  cellOf(-1, 0) - cellOf(0, 0),
  cellOf(-1, 1) - cellOf(0, 0),
  cellOf(0, 1) - cellOf(0, 0),
] as const;
const [E, NE, NW, W, SW, SE] = STEPS;

export function cellNeighbors(c: Cell): Cell[] {
  return [c + E, c + NE, c + NW, c + W, c + SW, c + SE];
}

export const cellDistance = (a: Cell, b: Cell): number => {
  const dq = cellQ(a) - cellQ(b);
  const dr = cellR(a) - cellR(b);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

/**
 * True when no hex strictly between `from` and `to` is solid. Same steps,
 * nudge and rounding as `hexLine` + `hexRound`.
 */
export function lineIsClear(
  solid: (c: Cell) => boolean,
  fromQ: number,
  fromR: number,
  toQ: number,
  toR: number,
): boolean {
  const dq = toQ - fromQ;
  const dr = toR - fromR;
  const n = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  const eps = 1e-6;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const fq = fromQ + eps + dq * t;
    const fr = fromR + eps + dr * t;
    const fs = -fq - fr;
    let q = Math.round(fq);
    let r = Math.round(fr);
    const s = Math.round(fs);
    const ddq = Math.abs(q - fq);
    const ddr = Math.abs(r - fr);
    const dds = Math.abs(s - fs);
    if (ddq > ddr && ddq > dds) q = -r - s;
    else if (ddr > dds) r = -q - s;
    if (solid(cellOf(q, r))) return false;
  }
  return true;
}
