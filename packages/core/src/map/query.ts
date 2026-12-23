/** Small questions about a dungeon map, for the client (drawing, clicks) and the run rules (walking). */
import type { Content } from "@dungeonsurge/content";
import { hexToWorld } from "../space.ts";
import type { Hex } from "../hex.ts";
import type { HexKey } from "../grid.ts";
import type { DungeonMap, PlacedProp, Room } from "../run/types.ts";
import {
  cellDistance,
  cellNeighbors,
  cellOfHex,
  cellOfKey,
  hexOfCell,
  type Cell,
} from "./cells.ts";
import { floorIndex, propIndex } from "./lookup.ts";

export interface MapBounds {
  /** Axial ranges of every floor and wall hex. */
  minQ: number;
  maxQ: number;
  minR: number;
  maxR: number;
  /** World-point box around the same hexes' centres, padded by one hex (for a camera). */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** The extent of the map, walls included. */
export function mapBounds(map: DungeonMap): MapBounds {
  const index = floorIndex(map);
  const b: MapBounds = {
    minQ: Infinity,
    maxQ: -Infinity,
    minR: Infinity,
    maxR: -Infinity,
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };
  for (const c of index.wallSet) {
    const h = hexOfCell(c);
    const p = hexToWorld(h);
    b.minQ = Math.min(b.minQ, h.q);
    b.maxQ = Math.max(b.maxQ, h.q);
    b.minR = Math.min(b.minR, h.r);
    b.maxR = Math.max(b.maxR, h.r);
    b.minX = Math.min(b.minX, p.x - 1);
    b.maxX = Math.max(b.maxX, p.x + 1);
    b.minY = Math.min(b.minY, p.y - 1);
    b.maxY = Math.max(b.maxY, p.y + 1);
  }
  return b;
}

/** The room a hex belongs to; null on a corridor or on rock. */
export function roomAt(map: DungeonMap, h: Hex): Room | null {
  const id = floorIndex(map).roomOf.get(cellOfHex(h));
  return id === undefined ? null : (map.rooms[id] ?? null);
}

/** Floor hexes that belong to no room: the corridors. Sorted keys. */
export function corridorHexes(map: DungeonMap): HexKey[] {
  const index = floorIndex(map);
  return map.floor.filter((key) => !index.roomOf.has(cellOfKey(key)));
}

/** Rock hexes next to floor: the walls to draw. Sorted keys; the same array every call. */
export function wallHexes(map: DungeonMap): readonly HexKey[] {
  return floorIndex(map).wallKeys;
}

/** The prop standing on a hex, if any (wall-mounted lights stand on wall hexes). */
export function propAt(content: Content, map: DungeonMap, h: Hex): PlacedProp | null {
  return propIndex(content, map).propAt.get(cellOfHex(h)) ?? null;
}

/**
 * The shortest walk from `from` to `to` over walkable hexes (A*), both ends
 * included; null when there is none. With `adjacent`, the walk ends on a
 * walkable hex next to `to` instead (to open a chest or reach a prop);
 * `[from]` when `from` is already next to it. `from` itself need not be
 * walkable (a member pushed onto a prop's hex still finds its way out).
 */
export function walkPath(
  content: Content,
  map: DungeonMap,
  from: Hex,
  to: Hex,
  options: { adjacent?: boolean } = {},
): Hex[] | null {
  const floor = floorIndex(map).floor;
  const blocked = propIndex(content, map).blocksMove;
  const walkable = (c: Cell) => floor.has(c) && !blocked.has(c);
  const start = cellOfHex(from);
  const target = cellOfHex(to);
  const adjacent = options.adjacent === true;
  const done = (c: Cell) => (adjacent ? cellDistance(c, target) === 1 : c === target);
  if (!adjacent && !walkable(target)) return null;
  if (done(start) || (!adjacent && start === target)) return [from];
  const goalCost = (c: Cell) => Math.max(0, cellDistance(c, target) - (adjacent ? 1 : 0));

  const cameFrom = new Map<Cell, Cell>();
  const cost = new Map<Cell, number>([[start, 0]]);
  const heap = new MinHeap();
  heap.push(start, goalCost(start));
  while (heap.size > 0) {
    const current = heap.pop();
    if (done(current)) return rebuild(cameFrom, current);
    const g = cost.get(current) as number;
    for (const n of cellNeighbors(current)) {
      if (!walkable(n)) continue;
      const next = g + 1;
      const known = cost.get(n);
      if (known !== undefined && known <= next) continue;
      cost.set(n, next);
      cameFrom.set(n, current);
      heap.push(n, next + goalCost(n));
    }
  }
  return null;
}

function rebuild(cameFrom: Map<Cell, Cell>, end: Cell): Hex[] {
  const out: Cell[] = [end];
  let c = end;
  while (cameFrom.has(c)) {
    c = cameFrom.get(c) as Cell;
    out.push(c);
  }
  return out.reverse().map(hexOfCell);
}

/** Binary heap of cells by priority; ties go to the cell pushed first (deterministic). */
class MinHeap {
  private items: Array<{ cell: Cell; priority: number; order: number }> = [];
  private count = 0;
  get size(): number {
    return this.items.length;
  }
  push(cell: Cell, priority: number): void {
    const items = this.items;
    items.push({ cell, priority, order: this.count++ });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      [items[i], items[parent]] = [items[parent]!, items[i]!];
      i = parent;
    }
  }
  pop(): Cell {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let best = i;
        if (l < items.length && this.less(l, best)) best = l;
        if (r < items.length && this.less(r, best)) best = r;
        if (best === i) break;
        [items[i], items[best]] = [items[best]!, items[i]!];
        i = best;
      }
    }
    return top.cell;
  }
  private less(a: number, b: number): boolean {
    const x = this.items[a]!;
    const y = this.items[b]!;
    return x.priority < y.priority || (x.priority === y.priority && x.order < y.order);
  }
}
