/** The rooms and ways of a dungeon while it is being laid out (generate.ts, secrets.ts). */
import type { Biome, ContentIndex, RoomTemplate } from "@dungeonsurge/content";
import { hexesWithin, type Hex } from "../hex.ts";
import type { Rng } from "../rng.ts";
import type { Room } from "../run/types.ts";
import { cellDistance, cellNeighbors, cellOfHex, type Cell } from "./cells.ts";
import { crumble, furnitureCells, outlinesOf, shifted, type Outline } from "./outline.ts";

/** Rock hexes at least between two rooms. */
export const ROOM_GAP = 2;
/** Share of a disc's outer ring kept, for rooms that name no shape. */
const OUTER_RING_KEPT = 0.6;

export interface Slot {
  template: RoomTemplate;
  radius: number;
  forced: boolean;
  path: Room["path"];
}

export interface PlacedRoom {
  centre: Hex;
  cells: Cell[];
  /** Hexes that corridors should leave alone: its furniture, and the walls it hangs in. */
  kept: ReadonlySet<Cell>;
  shape: string | null;
}

export interface Corridor {
  a: number;
  b: number;
  /** In order from room a to room b. */
  cells: Cell[];
}

/** The way from a room to one behind a shut door. */
export interface Passage {
  from: number;
  to: number;
  /** The prop that closes it, which stands on the first of its hexes. */
  door: string;
  cells: Cell[];
  /** The puzzle that opens it (puzzles.json). */
  puzzle?: string;
}

/** The rooms and corridors laid out so far. Cheap to copy (a side path is tried on a copy). */
export class Layout {
  constructor(readonly biome: Biome) {}
  owner = new Map<Cell, number>();
  rooms: PlacedRoom[] = [];
  corridors: Corridor[] = [];
  /** Corridors that were ways once: only what is left of them at each end. */
  blocked: Cell[][] = [];
  /** Floor that lies under a collapse, in rooms and in blocked corridors. */
  heaps = new Set<Cell>();
  /** Narrow ways to the rooms nobody has to find, each with a door at its beginning. */
  passages: Passage[] = [];
  /** Hexes at the foot of a blocked corridor's heap, one list for each end. */
  ends: Cell[][] = [];

  clone(): Layout {
    const copy = new Layout(this.biome);
    copy.owner = new Map(this.owner);
    copy.rooms = [...this.rooms];
    copy.corridors = [...this.corridors];
    return copy;
  }

  addRoom(index: number, room: PlacedRoom): void {
    this.rooms[index] = room;
    for (const c of room.cells) this.owner.set(c, index);
  }

  removeRoom(index: number): void {
    for (const c of this.rooms[index]?.cells ?? []) this.owner.delete(c);
    this.rooms.length = Math.min(this.rooms.length, index);
  }

  addCorridor(corridor: Corridor): void {
    this.corridors.push(corridor);
    for (const c of corridor.cells) this.owner.set(c, -1);
  }

  linked(a: number, b: number): boolean {
    return this.corridors.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  }
}

/**
 * A room for this slot, ready to be set down anywhere: one of its template's
 * outlines, those the dungeon has least of first, with crumbled walls. A
 * template without shapes gets a disc.
 */
export function roomAt(
  rng: Rng,
  index: ContentIndex,
  layout: Layout,
  slot: Slot,
): { at(centre: Hex): PlacedRoom } {
  const { template } = slot;
  const furniture = furnitureCells(template);
  const outlines = outlinesOf(index, template);
  let shape: string | null = null;
  let cells: Cell[];
  if (outlines.length === 0) cells = blob(rng, slot.radius, !!template.furniture);
  else {
    const times = (o: Outline) => layout.rooms.filter((r) => r.shape === o.shape).length;
    const least = Math.min(...outlines.map(times));
    const outline = rng.pick(outlines.filter((o) => times(o) === least));
    const { wear, wearBroken } = layout.biome.layout;
    const bites = template.floor === "broken" ? wearBroken : wear;
    shape = outline.shape;
    cells = crumble(rng, outline.cells, furniture, rng.int(bites.min, bites.max));
  }
  return {
    at: (centre) => {
      const by = cellOfHex(centre);
      return {
        centre,
        cells: cells.map((c) => shifted(c, by)),
        kept: new Set([by, ...furniture.map((c) => shifted(c, by))]),
        shape,
      };
    },
  };
}

/** A disc of `radius` hexes, its outer ring partly worn away unless it is kept `whole`. */
function blob(rng: Rng, radius: number, whole: boolean): Cell[] {
  const middle = { q: 0, r: 0 };
  const c = cellOfHex(middle);
  return hexesWithin(middle, radius)
    .map(cellOfHex)
    .filter((cell) => whole || cellDistance(cell, c) < radius || rng.chance(OUTER_RING_KEPT));
}

/** Every hex a new room may not have: floor, and the `ROOM_GAP` hexes of rock round it. For trying many places at once. */
export function crowded(layout: Layout): ReadonlySet<Cell> {
  const near = new Set(layout.owner.keys());
  let edge = [...near];
  for (let ring = 0; ring < ROOM_GAP; ring++)
    edge = edge.flatMap(cellNeighbors).filter((n) => !near.has(n) && near.add(n));
  return near;
}

/** A room fits where at least `ROOM_GAP` hexes of rock are left around it. */
export function roomFits(layout: Layout, cells: readonly Cell[]): boolean {
  if (cells.some((c) => layout.owner.has(c))) return false;
  const near = new Set(cells);
  let edge: readonly Cell[] = cells;
  for (let ring = 0; ring < ROOM_GAP; ring++) {
    const next: Cell[] = [];
    for (const c of edge)
      for (const n of cellNeighbors(c)) {
        if (near.has(n)) continue;
        if (layout.owner.has(n)) return false;
        near.add(n);
        next.push(n);
      }
    edge = next;
  }
  return true;
}
