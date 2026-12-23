/**
 * Walking over a set of hexes: a grid of the floor, distance fields ("how
 * many steps to there"), the nearest open hex. Used by dungeon runs and by
 * fights. The caches are memos of pure functions (same floor, same answer);
 * they hold nothing the rules depend on.
 */
import {
  hex,
  hexDistance,
  hexFromKey,
  hexKey,
  hexNeighbors,
  HEX_DIRECTIONS,
  type Hex,
} from "./hex.ts";

/** A hex as text, "q,r". */
export type HexKey = string;

/** A floor as a compact grid: one cell per floor hex. */
export interface WalkGrid {
  /** Cell of a hex, or -1 when it is not floor. */
  cell(h: Hex): number;
  hexes: Hex[];
  /** Cell can be entered (nothing blocks it). */
  open: Uint8Array;
  /** Open neighbours of each cell. */
  neighbors: number[][];
}

export function buildGrid(
  floor: readonly HexKey[],
  isOpen: (h: Hex) => boolean = () => true,
): WalkGrid {
  const index = new Map<HexKey, number>();
  const hexes: Hex[] = [];
  for (const key of floor) {
    if (index.has(key)) continue;
    index.set(key, hexes.length);
    hexes.push(hexFromKey(key));
  }
  const open = new Uint8Array(hexes.length);
  hexes.forEach((h, c) => {
    open[c] = isOpen(h) ? 1 : 0;
  });
  const cell = (h: Hex): number => index.get(hexKey(h)) ?? -1;
  const neighbors = hexes.map((h) =>
    HEX_DIRECTIONS.map((d) => cell(hex(h.q + d.q, h.r + d.r))).filter(
      (c) => c >= 0 && open[c] === 1,
    ),
  );
  return { cell, hexes, open, neighbors };
}

/** Whether a hex is floor that nothing blocks. */
export function isOpen(grid: WalkGrid, h: Hex): boolean {
  const c = grid.cell(h);
  return c >= 0 && grid.open[c] === 1;
}

/** Steps from every cell to `to` walking on open cells; -1 where it cannot be reached. */
export type Field = Int32Array;

const FIELDS_KEPT = 32;
const fields = new WeakMap<WalkGrid, Map<HexKey, Field>>();

/** Walking steps from every floor hex to `to` (memoised for the last few targets of a floor). */
export function fieldTo(grid: WalkGrid, to: Hex): Field {
  let memo = fields.get(grid);
  if (!memo) {
    memo = new Map();
    fields.set(grid, memo);
  }
  const key = hexKey(to);
  const known = memo.get(key);
  if (known) {
    memo.delete(key);
    memo.set(key, known);
    return known;
  }
  const field = new Int32Array(grid.hexes.length).fill(-1);
  const start = grid.cell(to);
  if (start >= 0) {
    // The target itself may be a blocking prop (a chest): walk to it, never through it.
    field[start] = 0;
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i] as number;
      const next = (field[c] as number) + 1;
      const around =
        grid.open[c] === 1 ? (grid.neighbors[c] as number[]) : openAround(grid, grid.hexes[c]!);
      for (const n of around) {
        if (field[n] !== -1) continue;
        field[n] = next;
        queue.push(n);
      }
    }
  }
  memo.set(key, field);
  if (memo.size > FIELDS_KEPT) memo.delete(memo.keys().next().value as HexKey);
  return field;
}

const openAround = (grid: WalkGrid, h: Hex): number[] =>
  hexNeighbors(h)
    .map((n) => grid.cell(n))
    .filter((c) => c >= 0 && grid.open[c] === 1);

/** Steps from `from` to `to` walking, or -1 when there is no way. */
export function walkSteps(grid: WalkGrid, from: Hex, to: Hex): number {
  const c = grid.cell(from);
  return c < 0 ? -1 : (fieldTo(grid, to)[c] as number);
}

/** The neighbour of `from` one step closer to `to`, preferring those `avoid` does not hold; null when there or stuck. */
export function nextStep(
  grid: WalkGrid,
  from: Hex,
  to: Hex,
  avoid: ReadonlySet<HexKey> = new Set(),
): Hex | null {
  const field = fieldTo(grid, to);
  const c = grid.cell(from);
  const here = c < 0 ? -1 : (field[c] as number);
  if (here <= 0) return null;
  let best: { hex: Hex; cost: number; avoided: boolean } | null = null;
  for (const n of grid.neighbors[c] as number[]) {
    const cost = field[n] as number;
    if (cost < 0 || cost >= here) continue;
    const h = grid.hexes[n] as Hex;
    const avoided = avoid.has(hexKey(h));
    if (!best || (best.avoided && !avoided) || (best.avoided === avoided && cost < best.cost)) {
      best = { hex: h, cost, avoided };
    }
  }
  return best?.hex ?? null;
}

/**
 * The open hex closest to `near` (as the crow flies, then by grid
 * order), among those `accept` allows. Null when none.
 */
export function nearestOpen(
  grid: WalkGrid,
  near: Hex,
  accept: (h: Hex) => boolean = () => true,
): Hex | null {
  let best: Hex | null = null;
  let bestDistance = Infinity;
  grid.hexes.forEach((h, c) => {
    if (grid.open[c] !== 1 || !accept(h)) return;
    const d = hexDistance(h, near);
    if (d < bestDistance) {
      best = h;
      bestDistance = d;
    }
  });
  return best;
}
