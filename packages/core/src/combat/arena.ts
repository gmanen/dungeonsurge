/** Walls: what is not floor. Where bodies can stand, what stands between two points, the way round. */
import { buildGrid, fieldTo, isOpen, nearestOpen, type WalkGrid } from "../grid.ts";
import { hexNeighbors, type Hex } from "../hex.ts";
import {
  add,
  direction,
  distance,
  hexToWorld,
  scale,
  sub,
  towards,
  worldToHex,
  type Vec,
} from "../space.ts";
import type { Arena } from "./types.ts";

/** Half a hex: a wall fills its hex. */
const WALL = 0.5;
/** How finely a line is looked at for walls. */
const SAMPLE = 0.2;

const grids = new WeakMap<Arena["floor"], WalkGrid>();

export function arenaGrid(arena: Arena): WalkGrid {
  let grid = grids.get(arena.floor);
  if (!grid) grids.set(arena.floor, (grid = buildGrid(arena.floor)));
  return grid;
}

/** The middles of the walls around `p`. */
function wallsNear(grid: WalkGrid, p: Vec): Vec[] {
  const here = worldToHex(p);
  return [here, ...hexNeighbors(here)].filter((h) => !isOpen(grid, h)).map(hexToWorld);
}

/** The farthest point from `a` towards `b` with no wall in between. */
export function untilWall(arena: Arena, a: Vec, b: Vec): Vec {
  const grid = arenaGrid(arena);
  const steps = Math.ceil(distance(a, b) / SAMPLE);
  const step = scale(sub(b, a), 1 / Math.max(1, steps));
  let last = a;
  for (let i = 1; i <= steps; i++) {
    const p = add(a, scale(step, i));
    if (!isOpen(grid, worldToHex(p))) return last;
    last = p;
  }
  return b;
}

/** Whether a wall stands between two points. */
export const wallBetween = (arena: Arena, a: Vec, b: Vec): boolean =>
  distance(untilWall(arena, a, b), b) > 1e-6;

/** How close a body may come to the middle of a wall. */
const clearance = (radius: number): number => WALL + radius * 0.8;

/** The nearest point to `p` where a body can stand: on the floor and out of the walls. */
export function standable(arena: Arena, p: Vec, radius: number): Vec {
  const grid = arenaGrid(arena);
  const min = clearance(radius);
  let out = p;
  // Out of one wall may be into the next: a second look settles a corner.
  for (let i = 0; i < 2; i++)
    for (const w of wallsNear(grid, out)) {
      const gap = distance(out, w);
      if (gap < min) out = gap < 1e-6 ? add(w, { x: min, y: 0 }) : towards(w, out, min);
    }
  if (isOpen(grid, worldToHex(out))) return out;
  const floor = nearestOpen(grid, worldToHex(p));
  return floor ? hexToWorld(floor) : p;
}

/** Where a body ends up that moves from `from` to `to`, a short way: it slides along walls. */
export function slide(arena: Arena, from: Vec, to: Vec, radius: number): Vec {
  const out = standable(arena, to, radius);
  // Never through a wall, to the floor behind it.
  return distance(from, out) > distance(from, to) + WALL ? from : out;
}

/** Whether a body can walk straight from `a` to `b`. */
function clearWay(grid: WalkGrid, a: Vec, b: Vec, radius: number): boolean {
  const min = clearance(radius) - 0.05;
  const steps = Math.ceil(distance(a, b) / SAMPLE);
  const step = scale(sub(b, a), 1 / Math.max(1, steps));
  for (let i = 1; i <= steps; i++) {
    const p = add(a, scale(step, i));
    if (wallsNear(grid, p).some((w) => distance(w, p) < min)) return false;
  }
  return true;
}

/** The direction to walk in from `from` to get to `to`, round the walls in between. */
export function heading(arena: Arena, from: Vec, to: Vec, radius: number): Vec {
  const straight = direction(sub(to, from));
  const grid = arenaGrid(arena);
  const goal = standable(arena, to, radius);
  if (clearWay(grid, from, goal, radius)) return direction(sub(goal, from));
  const field = fieldTo(grid, worldToHex(goal));
  let cell = grid.cell(worldToHex(from));
  if (cell < 0 || (field[cell] as number) < 0) return straight;
  // Follow the shortest way a few hexes ahead, and make for the farthest of them in plain view.
  let next: Hex | undefined;
  for (let i = 0; i < 8 && (field[cell] as number) > 0; i++) {
    cell = (grid.neighbors[cell] as number[]).reduce((best, n) =>
      (field[n] as number) < (field[best] as number) ? n : best,
    );
    const ahead = grid.hexes[cell] as Hex;
    if (next && !clearWay(grid, from, hexToWorld(ahead), radius)) break;
    next = ahead;
  }
  return next ? direction(sub(hexToWorld(next), from)) : straight;
}
