/**
 * Per-map lookups, built once and remembered. The client asks for the
 * visible hexes many times a second and the run rules every step, so the
 * floor, the walls, the props that block and the light the props give are
 * kept in a WeakMap keyed by the map's `floor` array (the same array for the
 * whole run, even when the run rules copy the map to mark rooms seen). The
 * prop part is rebuilt when `map.props` or the content object changes.
 */
import type { Content } from "@dungeonsurge/content";
import { indexContent } from "@dungeonsurge/content";
import type { HexKey } from "../grid.ts";
import type { DungeonMap, PlacedProp, RoomId } from "../run/types.ts";
import {
  cellKey,
  cellNeighbors,
  cellOf,
  cellOfHex,
  cellOfKey,
  lineIsClear,
  type Cell,
} from "./cells.ts";

export interface FloorIndex {
  floor: Set<Cell>;
  /** Rock hexes next to floor, sorted by key. */
  walls: Cell[];
  wallSet: Set<Cell>;
  wallKeys: HexKey[];
  /** Room of each room hex (corridor hexes have none). */
  roomOf: Map<Cell, RoomId>;
  keyOf: Map<Cell, string>;
}

export interface PropIndex {
  props: readonly PlacedProp[];
  content: Content;
  blocksMove: Set<Cell>;
  blocksSight: Set<Cell>;
  propAt: Map<Cell, PlacedProp>;
  /** Floor that looks like rock: ways nobody has noticed yet. */
  disguised: Set<Cell>;
  /** Hexes (floor or wall) the props light, cells and keys. */
  lit: Set<Cell>;
}

const floors = new WeakMap<readonly HexKey[], FloorIndex>();
const propsOf = new WeakMap<readonly HexKey[], PropIndex>();

export function floorIndex(map: DungeonMap): FloorIndex {
  let index = floors.get(map.floor);
  if (index) return index;
  const floor = new Set<Cell>();
  const keyOf = new Map<Cell, string>();
  for (const key of map.floor) {
    const c = cellOfKey(key);
    floor.add(c);
    keyOf.set(c, key);
  }
  const wallSet = new Set<Cell>();
  for (const c of floor) {
    for (const n of cellNeighbors(c)) if (!floor.has(n)) wallSet.add(n);
  }
  for (const c of wallSet) keyOf.set(c, cellKey(c));
  const walls = [...wallSet].sort((a, b) => a - b);
  const roomOf = new Map<Cell, RoomId>();
  for (const room of Object.values(map.rooms)) {
    for (const key of room.hexes) roomOf.set(cellOfKey(key), room.id);
  }
  index = {
    floor,
    walls,
    wallSet,
    wallKeys: walls.map((c) => keyOf.get(c) as string).sort(),
    roomOf,
    keyOf,
  };
  floors.set(map.floor, index);
  return index;
}

/** The key of a cell of the map (floor or wall), without building a new string each time. */
export function keyOfCell(index: FloorIndex, c: Cell): string {
  let key = index.keyOf.get(c);
  if (key === undefined) {
    key = cellKey(c);
    index.keyOf.set(c, key);
  }
  return key;
}

export function propIndex(content: Content, map: DungeonMap): PropIndex {
  const known = propsOf.get(map.floor);
  if (known && known.props === map.props && known.content === content) return known;
  const defs = indexContent(content).props;
  const blocksMove = new Set<Cell>();
  const blocksSight = new Set<Cell>();
  const propAt = new Map<Cell, PlacedProp>();
  const disguised = new Set<Cell>();
  for (const placed of map.props) {
    const def = defs.get(placed.prop);
    const c = cellOfHex(placed.hex);
    propAt.set(c, placed);
    if (!def) continue;
    if (def.blocksMove) blocksMove.add(c);
    if (def.blocksSight) blocksSight.add(c);
    if (def.hidden && def.blocksSight) disguised.add(c);
  }
  const index: PropIndex = {
    props: map.props,
    content,
    blocksMove,
    blocksSight,
    propAt,
    disguised,
    lit: new Set(),
  };
  // Light that props give does not change during a run: compute it once.
  // Unchanged prop positions and kinds (a chest opened) keep the old light.
  if (known && known.content === content && samePlacement(known.props, map.props)) {
    index.lit = known.lit;
  } else {
    const floor = floorIndex(map);
    const solid = solidTest(floor, index);
    for (const placed of map.props) {
      const radius = defs.get(placed.prop)?.light?.radius;
      if (!radius) continue;
      const { q, r } = placed.hex;
      for (let dq = -radius; dq <= radius; dq++) {
        for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
          const c = cellOf(q + dq, r + dr);
          if (!floor.floor.has(c) && !floor.wallSet.has(c)) continue;
          if (lineIsClear(solid, q, r, q + dq, r + dr)) index.lit.add(c);
        }
      }
    }
  }
  propsOf.set(map.floor, index);
  return index;
}

function samePlacement(a: readonly PlacedProp[], b: readonly PlacedProp[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as PlacedProp;
    const y = b[i] as PlacedProp;
    if (x.prop !== y.prop || x.hex.q !== y.hex.q || x.hex.r !== y.hex.r) return false;
  }
  return true;
}

/** What stops sight: rock (anything that is not floor) and props that block sight. */
export function solidTest(floor: FloorIndex, props: PropIndex): (c: Cell) => boolean {
  return (c) => !floor.floor.has(c) || props.blocksSight.has(c);
}
