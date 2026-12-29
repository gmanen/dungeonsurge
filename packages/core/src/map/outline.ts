/**
 * The outline of one room: one of its template's shapes, maybe mirrored, its
 * walls crumbled here and there away from the room's own furniture. All
 * hexes count from the room's middle.
 */
import {
  FRONT_BITE,
  frontBite,
  holdsFurniture,
  shapeHexes,
  type ContentIndex,
  type RoomTemplate,
} from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { cellDistance, cellNeighbors, cellOf, cellOfHex, hexOfCell, type Cell } from "./cells.ts";

/** Hexes left alone around a room's middle and its furniture when its walls crumble. */
const KEPT_CLEAR = 3;
const BITE_TRIES = 12;

const ORIGIN = cellOf(0, 0);
/** Moves a cell counted from (0, 0) to be counted from `by`. */
export const shifted = (c: Cell, by: Cell): Cell => c + by - ORIGIN;

export interface Outline {
  shape: string;
  mirrored: boolean;
  cells: Cell[];
}

const known = new WeakMap<RoomTemplate, Outline[]>();

/** Every outline a template can have, before its walls crumble. */
export function outlinesOf(index: ContentIndex, template: RoomTemplate): Outline[] {
  let found = known.get(template);
  if (!found) {
    found = (template.shapes ?? []).flatMap((id) => {
      const shape = index.shapes.get(id);
      if (!shape) throw new Error(`There is no shape called "${id}".`);
      return [false, true].flatMap((mirrored) => {
        const hexes = shapeHexes(shape, template.radius.max, mirrored);
        if (!holdsFurniture(hexes, template)) return [];
        return [{ shape: id, mirrored, cells: hexes.map(cellOfHex) }];
      });
    });
    known.set(template, found);
  }
  return found;
}

/** The hexes a room's own furniture stands on or hangs in, counted from its middle. */
export const furnitureCells = (template: RoomTemplate): Cell[] => [
  ...(template.furniture ?? []).map((f) => cellOfHex(f.at)),
  ...(template.chest?.at ? [cellOfHex(template.chest.at)] : []),
];

/**
 * Whether a floor is one piece with no narrow place: whoever stands anywhere
 * on it, everybody else still gets past.
 */
export function sturdy(floor: ReadonlySet<Cell>): boolean {
  const first = floor.values().next().value;
  if (first === undefined) return false;
  const reached = (without: Cell | undefined): number => {
    let start = first;
    if (start === without) {
      const other = cellNeighbors(first).find((n) => floor.has(n));
      if (other === undefined) return 0;
      start = other;
    }
    const seen = new Set<Cell>([start]);
    const queue = [start];
    while (queue.length > 0) {
      for (const n of cellNeighbors(queue.pop() as Cell)) {
        if (n === without || seen.has(n) || !floor.has(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    return seen.size;
  };
  if (reached(undefined) !== floor.size) return false;
  for (const c of floor) {
    let arcs = 0;
    let beside = 0;
    const ring = cellNeighbors(c);
    let last = floor.has(ring[5]!);
    for (const n of ring) {
      const here = floor.has(n);
      if (here) beside++;
      if (here && !last) arcs++;
      last = here;
    }
    if (beside < 2) return false;
    if (arcs > 1 && reached(c) !== floor.size - 1) return false;
  }
  return true;
}

/** An outline with `bites` places where its wall has crumbled in or out, but never far into its front. */
export function crumble(
  rng: Rng,
  cells: readonly Cell[],
  furniture: readonly Cell[],
  bites: number,
): Cell[] {
  let floor = new Set(cells);
  const clear = [ORIGIN, ...furniture];
  for (let left = bites, t = 0; left > 0 && t < BITE_TRIES; t++) {
    const edge = [...floor].filter(
      (c) =>
        clear.every((f) => cellDistance(c, f) > KEPT_CLEAR) &&
        cellNeighbors(c).some((n) => !floor.has(n)),
    );
    if (edge.length === 0) break;
    const at = rng.pick(edge);
    const next = new Set(floor);
    if (rng.chance(0.5)) {
      // Stones came in from the wall: the hexes round one just outside.
      const outside = cellNeighbors(at).filter((n) => !floor.has(n));
      for (const n of cellNeighbors(rng.pick(outside))) next.delete(n);
    } else for (const n of cellNeighbors(at)) next.add(n);
    // A wall that something hangs in stays a wall.
    if (furniture.some((f) => next.has(f) !== floor.has(f)) || !sturdy(next)) continue;
    if (frontBite([...next].map(hexOfCell)) > FRONT_BITE) continue;
    floor = next;
    left--;
  }
  return [...floor].sort((a, b) => a - b);
}
