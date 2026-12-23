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
