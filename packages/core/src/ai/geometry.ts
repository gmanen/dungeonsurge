/**
 * Arena geometry for the AI: hexes as small integers ("cells"), neighbour
 * lists, a line-of-sight memo and breadth-first walking distances.
 *
 * These are read-only questions about a fight, written here because the AI
 * asks them thousands of times per fight. They follow the same rules as
 * `combat/query.ts` (walls block movement and sight, units block movement
 * only) and could move there if the client needs them.
 *
 * The memo is keyed by the arena's shape, so every fight on the same map
 * shares it. It never changes an answer, only how fast it comes.
 */
import { hex, hexLine, HEX_DIRECTIONS, type Hex } from "../hex.ts";
import type { Arena } from "../combat/types.ts";

export interface Geometry {
  /** Number of cells, walls and corners outside the arena included. */
  readonly size: number;
  /** Cell of a hex, or -1 outside the arena. */
  cell(h: Hex): number;
  /** Hex of each cell inside the arena (walls included). */
  readonly hexes: ReadonlyArray<Hex | undefined>;
  /** Cells a unit could stand on: inside the arena and not a wall. */
  readonly open: readonly number[];
  readonly isOpen: Uint8Array;
  /** Open cells next to each open cell. */
  readonly neighbors: ReadonlyArray<readonly number[]>;
  /** True when no wall lies strictly between two cells (same rule as `hasLineOfSight`). */
  sees(from: number, to: number): boolean;
}

const cache = new Map<string, Geometry>();
const CACHE_LIMIT = 32;

/** The geometry of an arena, built once per arena shape. */
export function geometryOf(arena: Arena): Geometry {
  const key = `${arena.radius}|${arena.blocked.join(";")}`;
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = build(arena);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(key, geometry);
  }
  return geometry;
}

function build(arena: Arena): Geometry {
  const radius = arena.radius;
  const side = 2 * radius + 1;
  const size = side * side;
  const inside = (q: number, r: number) =>
    Math.abs(q) <= radius && Math.abs(r) <= radius && Math.abs(q + r) <= radius;
  const cell = (h: Hex) => (inside(h.q, h.r) ? (h.q + radius) * side + (h.r + radius) : -1);

  const walls = new Set(arena.blocked);
  const hexes: Array<Hex | undefined> = new Array(size).fill(undefined);
  const isOpen = new Uint8Array(size);
  const open: number[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (!inside(q, r)) continue;
      const h = hex(q, r);
      const c = cell(h);
      hexes[c] = h;
      if (walls.has(`${q},${r}`)) continue;
      isOpen[c] = 1;
      open.push(c);
    }
  }

  const neighbors: number[][] = Array.from({ length: size }, () => []);
  for (const c of open) {
    const h = hexes[c] as Hex;
    for (const d of HEX_DIRECTIONS) {
      const n = cell(hex(h.q + d.q, h.r + d.r));
      if (n >= 0 && isOpen[n] === 1) (neighbors[c] as number[]).push(n);
    }
  }

  const sight = new Map<number, boolean>();
  const sees = (from: number, to: number): boolean => {
    const key = from * size + to;
    let clear = sight.get(key);
    if (clear === undefined) {
      const a = hexes[from];
      const b = hexes[to];
      clear =
        a !== undefined &&
        b !== undefined &&
        hexLine(a, b)
          .slice(1, -1)
          .every((h) => !walls.has(`${h.q},${h.r}`));
      sight.set(key, clear);
    }
    return clear;
  };

  return { size, cell, hexes, open, isOpen, neighbors, sees };
}

/** Marks a distance field entry nobody can walk to. */
export const UNREACHABLE = -1;

/**
 * Walking distance from the nearest of `sources` to every cell, around walls.
 * Cells flagged in `occupied` cannot be entered (sources are always fine).
 */
export function walkField(
  geometry: Geometry,
  sources: readonly number[],
  occupied?: Uint8Array,
): Int16Array {
  const field = new Int16Array(geometry.size).fill(UNREACHABLE);
  let frontier: number[] = [];
  for (const s of sources) {
    if (s < 0 || field[s] !== UNREACHABLE) continue;
    field[s] = 0;
    frontier.push(s);
  }
  for (let cost = 1; frontier.length > 0; cost++) {
    const next: number[] = [];
    for (const c of frontier) {
      for (const n of geometry.neighbors[c] as readonly number[]) {
        if (field[n] !== UNREACHABLE || (occupied !== undefined && occupied[n] === 1)) continue;
        field[n] = cost;
        next.push(n);
      }
    }
    frontier = next;
  }
  return field;
}
