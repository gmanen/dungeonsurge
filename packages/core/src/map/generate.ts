/**
 * The dungeon of one run (Guillaume, 18 Dec 2026): one contiguous hex map.
 *
 * 1. Plan: the main path's legs (each heading a compass way, never straight
 *    back), the rooms of each leg, the side paths and their rooms, then which
 *    template each room gets (forced rooms by rule, filler by weight).
 * 2. Lay out: the entrance at (0, 0); each next room a blob of its template's
 *    radius a few hexes on in its leg's direction, with some jitter, pulled
 *    back towards the leg's axis so the path keeps its shape; a corridor
 *    (1 or 2 wide, maybe bent) to the room before. Rooms never overlap and
 *    corridors only touch the two rooms they join. Side paths leave a
 *    main-path room at a right angle. A layout that does not fit starts over
 *    (same plan, new jitter). Then a few loops between close rooms.
 * 3. Furnish: the entrance's camp (the party starts next to it), then per
 *    room its camp, maybe a light, maybe a chest, and the biome's props (or
 *    the furniture its template sets out by hand);
 *    lights along corridors. No prop on a corridor or a doorway, and no
 *    blocking prop that would cut a floor hex off from the start.
 * 4. Monsters: one encounter per room that has some, its layout kept around
 *    the room's middle where the hexes are free.
 *
 * Everything random comes from the `Rng` given, so a seed is a dungeon.
 */
import {
  indexContent,
  type Biome,
  type Content,
  type RoomTemplate,
  type Territory,
} from "@dungeonsurge/content";
import { hexToWorld, worldToHex } from "../space.ts";
import type { Vec } from "../space.ts";
import { hexesWithin, hexLine, type Hex } from "../hex.ts";
import type { Rng } from "../rng.ts";
import type {
  DungeonMap,
  GroupMonster,
  Heading,
  Leg,
  MonsterGroup,
  PlacedProp,
  Room,
  RoomId,
} from "../run/types.ts";
import { pickWeighted } from "../run/weighted.ts";
import { cellDistance, cellKey, cellNeighbors, cellOfHex, hexOfCell, type Cell } from "./cells.ts";

/** The pixel direction of each heading: north is up the screen. */
const HEADING_VECTORS: Record<Heading, Vec> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};
const HEADINGS = Object.keys(HEADING_VECTORS) as Heading[];

/** The two headings at a right angle to `h`. */
const turnsFrom = (h: Heading): Heading[] => {
  const v = HEADING_VECTORS[h];
  return HEADINGS.filter((o) => HEADING_VECTORS[o].x * v.x + HEADING_VECTORS[o].y * v.y === 0);
};

// Layout tuning: geometry, not game rules.
/** Rock hexes at least between two rooms' discs. */
const ROOM_GAP = 2;
/** Corridor length between two consecutive rooms of a path, in hexes. */
const CORRIDOR_MIN = 2;
const CORRIDOR_MAX = 5;
/** Share of a room's outer ring kept (the rest is eroded so rooms are blobs, not hexagons). */
const OUTER_RING_KEPT = 0.6;
const LAYOUT_ATTEMPTS = 60;
const ROOM_TRIES = 30;

interface Slot {
  template: RoomTemplate;
  radius: number;
  forced: boolean;
  path: Room["path"];
}

interface PlacedRoom {
  centre: Hex;
  radius: number;
  cells: Cell[];
}

interface Corridor {
  a: number;
  b: number;
  /** In order from room a to room b. */
  cells: Cell[];
}

/** The rooms and corridors laid out so far. Cheap to copy (a side path is tried on a copy). */
class Layout {
  /** Corridor width in hexes (the biome's `corridorWidth`). */
  constructor(readonly corridorWidth: 1 | 2) {}
  owner = new Map<Cell, number>();
  rooms: PlacedRoom[] = [];
  corridors: Corridor[] = [];

  clone(): Layout {
    const copy = new Layout(this.corridorWidth);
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
 * A territory's dungeon for one run: see api.ts. Throws when the territory or
 * something it names is missing (content validation prevents that).
 */
export function generateDungeon(
  content: Content,
  territoryId: string,
  rng: Rng,
): { map: DungeonMap; groups: MonsterGroup[] } {
  const index = indexContent(content);
  const territory = index.territories.get(territoryId);
  if (!territory) throw new Error(`There is no territory called "${territoryId}".`);
  const biome = index.biomes.get(territory.biome);
  if (!biome) throw new Error(`The territory "${territoryId}" names a biome that does not exist.`);

  const { legs, branchSizes, slots } = plan(content, territory, rng);
  const mainCount = legs.reduce((n, l) => n + l.rooms, 0);

  let layout: Layout | null = null;
  for (let attempt = 0; attempt < LAYOUT_ATTEMPTS && !layout; attempt++) {
    layout = layOut(rng, slots, legs, branchSizes, mainCount, biome.corridorWidth);
  }
  if (!layout) throw new Error(`The dungeon of "${territoryId}" could not be laid out.`);
  addLoops(rng, layout, slots, territory.loops);

  return furnish(content, biome, rng, layout, slots, legs, mainCount);
}

// ---------------------------------------------------------------------------
// 1. Plan

function plan(
  content: Content,
  territory: Territory,
  rng: Rng,
): { legs: Leg[]; branchSizes: number[]; slots: Slot[] } {
  const index = indexContent(content);
  const template = (id: string): RoomTemplate => {
    const t = index.rooms.get(id);
    if (!t)
      throw new Error(`The territory "${territory.id}" names a room "${id}" that does not exist.`);
    return t;
  };

  const legs: Leg[] = [];
  const legCount = rng.int(territory.path.legs.min, territory.path.legs.max);
  for (let i = 0; i < legCount; i++) {
    const last = legs[i - 1];
    const heading = last ? rng.pick(turnsFrom(last.heading)) : rng.pick(HEADINGS);
    legs.push({
      heading,
      rooms: rng.int(territory.path.roomsPerLeg.min, territory.path.roomsPerLeg.max),
    });
  }
  const mainCount = legs.reduce((n, l) => n + l.rooms, 0);

  const forcedBranches = territory.forced.filter((f) => f.place === "branch").length;
  const branchCount = Math.max(
    rng.int(territory.branches.count.min, territory.branches.count.max),
    forcedBranches,
  );
  const branchSizes = Array.from({ length: branchCount }, () =>
    rng.int(territory.branches.rooms.min, territory.branches.rooms.max),
  );

  // Slot 0: the entrance; 1..mainCount: the main path; then each side path.
  const chosen: Array<{ template: RoomTemplate; forced: boolean } | undefined> = [];
  const paths: Room["path"][] = [{ main: true, leg: 0 }];
  legs.forEach((leg, li) => {
    for (let k = 0; k < leg.rooms; k++) paths.push({ main: true, leg: li });
  });
  const branchEnds: number[] = [];
  branchSizes.forEach((size, b) => {
    for (let k = 0; k < size; k++) paths.push({ main: false, branch: b });
    branchEnds.push(paths.length - 1);
  });
  chosen[0] = { template: template(territory.entrance), forced: true };

  const free = (i: number) => i >= 1 && i <= mainCount && !chosen[i];
  const mainOrder = (start: number, step: number): number[] => {
    const out: number[] = [];
    for (let i = start; i >= 1 && i <= mainCount; i += step) out.push(i);
    return out;
  };
  const middle = Math.max(1, Math.round(mainCount / 2));
  const aroundMiddle = Array.from({ length: mainCount }, (_, i) => i + 1).sort(
    (a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b,
  );
  const shuffledEnds = rng.shuffle(branchEnds);
  for (const f of territory.forced) {
    let at: number | undefined;
    if (f.place === "branch") at = shuffledEnds.find((i) => !chosen[i]);
    else {
      const order =
        f.place === "farthest"
          ? mainOrder(mainCount, -1)
          : f.place === "near"
            ? mainOrder(1, 1)
            : aroundMiddle.filter((i) => i !== mainCount);
      at = order.find(free) ?? mainOrder(mainCount, -1).find(free);
    }
    if (at !== undefined) chosen[at] = { template: template(f.room), forced: true };
  }

  // A room that has come up before gives way to its other version, turn by turn.
  const times = new Map<string, number>();
  const inTurn = (t: RoomTemplate): RoomTemplate => {
    const n = times.get(t.id) ?? 0;
    times.set(t.id, n + 1);
    return t.again !== undefined && n % 2 === 1 ? template(t.again) : t;
  };
  const slots: Slot[] = paths.map((path, i) => {
    const pick = chosen[i] ?? {
      template: inTurn(template(pickWeighted(rng, territory.filler, (e) => e.weight).room)),
      forced: false,
    };
    return {
      template: pick.template,
      radius: rng.int(pick.template.radius.min, pick.template.radius.max),
      forced: pick.forced,
      path,
    };
  });
  return { legs, branchSizes, slots };
}

// ---------------------------------------------------------------------------
// 2. Lay out

function layOut(
  rng: Rng,
  slots: readonly Slot[],
  legs: readonly Leg[],
  branchSizes: readonly number[],
  mainCount: number,
  corridorWidth: 1 | 2,
): Layout | null {
  const layout = new Layout(corridorWidth);
  const entrance = slots[0] as Slot;
  layout.addRoom(0, {
    centre: { q: 0, r: 0 },
    radius: entrance.radius,
    cells: blob(rng, { q: 0, r: 0 }, entrance.radius, !!entrance.template.furniture),
  });

  let i = 1;
  for (const leg of legs) {
    const axis = hexToWorld((layout.rooms[i - 1] as PlacedRoom).centre);
    for (let k = 0; k < leg.rooms; k++, i++) {
      if (!placeNext(rng, layout, i - 1, i, slots[i] as Slot, leg.heading, axis)) return null;
    }
  }

  // Side paths: off a main-path room (not the last), at a right angle to its leg.
  const origins = Array.from({ length: Math.max(1, mainCount - 1) }, (_, k) =>
    mainCount > 1 ? k + 1 : 0,
  );
  const used = new Set<number>();
  let next = mainCount + 1;
  let current = layout;
  for (const size of branchSizes) {
    const shuffled = rng.shuffle(origins);
    const order = [...shuffled.filter((o) => !used.has(o)), ...shuffled.filter((o) => used.has(o))];
    let placed: Layout | null = null;
    for (const origin of order) {
      const originPath = (slots[origin] as Slot).path;
      const legHeading = originPath.main ? (legs[originPath.leg] as Leg).heading : "north";
      for (const heading of rng.shuffle(turnsFrom(legHeading))) {
        const trial = current.clone();
        const axis = hexToWorld((trial.rooms[origin] as PlacedRoom).centre);
        let ok = true;
        for (let k = 0; k < size && ok; k++) {
          const from = k === 0 ? origin : next + k - 1;
          ok = placeNext(rng, trial, from, next + k, slots[next + k] as Slot, heading, axis);
        }
        if (ok) {
          placed = trial;
          used.add(origin);
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) return null;
    current = placed;
    next += size;
  }
  return current;
}

/** Puts room `index` a corridor away from room `from`, heading `heading` around the axis through `axis`. */
function placeNext(
  rng: Rng,
  layout: Layout,
  from: number,
  index: number,
  slot: Slot,
  heading: Heading,
  axis: Vec,
): boolean {
  const prev = layout.rooms[from] as PlacedRoom;
  const h = HEADING_VECTORS[heading];
  const side = { x: -h.y, y: h.x };
  const p = hexToWorld(prev.centre);
  const drift = (p.x - axis.x) * side.x + (p.y - axis.y) * side.y;
  for (let t = 0; t < ROOM_TRIES; t++) {
    // Jitter of about +-30 degrees, pulled back towards the leg's axis.
    const pull = Math.max(-0.45, Math.min(0.45, drift * 0.08));
    const angle = (rng.next() - 0.5) * 1.1 - pull;
    const dir = {
      x: h.x * Math.cos(angle) + side.x * Math.sin(angle),
      y: h.y * Math.cos(angle) + side.y * Math.sin(angle),
    };
    const reach = prev.radius + slot.radius + ROOM_GAP + rng.int(CORRIDOR_MIN, CORRIDOR_MAX);
    const centre = worldToHex({ x: p.x + dir.x * reach, y: p.y + dir.y * reach });
    const cells = blob(rng, centre, slot.radius, !!slot.template.furniture);
    if (!roomFits(layout, centre, slot.radius, cells)) continue;
    layout.addRoom(index, { centre, radius: slot.radius, cells });
    const corridor = buildCorridor(rng, layout, from, index);
    if (!corridor) {
      layout.removeRoom(index);
      continue;
    }
    layout.addCorridor(corridor);
    return true;
  }
  return false;
}

/** A disc of `radius` hexes, its outer ring partly worn away unless it is kept `whole`. */
function blob(rng: Rng, centre: Hex, radius: number, whole: boolean): Cell[] {
  const c = cellOfHex(centre);
  return hexesWithin(centre, radius)
    .map(cellOfHex)
    .filter((cell) => whole || cellDistance(cell, c) < radius || rng.chance(OUTER_RING_KEPT));
}

function roomFits(layout: Layout, centre: Hex, radius: number, cells: readonly Cell[]): boolean {
  const c = cellOfHex(centre);
  for (const other of layout.rooms) {
    if (!other) continue;
    if (cellDistance(c, cellOfHex(other.centre)) < radius + other.radius + ROOM_GAP + 1)
      return false;
  }
  for (const cell of cells) {
    if (layout.owner.has(cell)) return false;
    for (const n of cellNeighbors(cell)) if (layout.owner.has(n)) return false;
  }
  return true;
}

/**
 * A corridor between rooms a and b: a line from middle to middle, maybe bent
 * once, as wide as the biome says (1 or 2 hexes); its hexes are the ones outside both rooms.
 * Null when it would touch another room, or another corridor away from its
 * own doorways.
 */
function buildCorridor(rng: Rng, layout: Layout, a: number, b: number): Corridor | null {
  const A = layout.rooms[a] as PlacedRoom;
  const B = layout.rooms[b] as PlacedRoom;
  const pa = hexToWorld(A.centre);
  const pb = hexToWorld(B.centre);
  const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
  const side = { x: -(pb.y - pa.y) / len, y: (pb.x - pa.x) / len };
  const bend = rng.int(-2, 2);
  const mid = worldToHex({
    x: (pa.x + pb.x) / 2 + side.x * bend,
    y: (pa.y + pb.y) / 2 + side.y * bend,
  });
  const wide = layout.corridorWidth === 2;
  // Each half of the corridor is widened on its own left, so the two lanes
  // stay side by side through the bend (the bend hex gets both).
  const leftOf = (from: Hex, to: Hex): number => {
    const f = hexToWorld(from);
    const t = hexToWorld(to);
    const l = Math.hypot(t.x - f.x, t.y - f.y) || 1;
    const sx = -(t.y - f.y) / l;
    const sy = (t.x - f.x) / l;
    let best = 0;
    let bestDot = -Infinity;
    cellNeighbors(cellOfHex({ q: 0, r: 0 })).forEach((n, i) => {
      const v = hexToWorld(hexOfCell(n));
      const dot = v.x * sx + v.y * sy;
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    });
    return best;
  };
  const first = hexLine(A.centre, mid);
  const second = hexLine(mid, B.centre).slice(1);
  const widenFirst = leftOf(A.centre, mid);
  const widenSecond = leftOf(mid, B.centre);
  const steps: Array<{ cell: Cell; widen: number[] }> = [
    ...first.map((h, i) => ({
      cell: cellOfHex(h),
      widen: i === first.length - 1 ? [widenFirst, widenSecond] : [widenFirst],
    })),
    ...second.map((h) => ({ cell: cellOfHex(h), widen: [widenSecond] })),
  ];

  const ca = cellOfHex(A.centre);
  const cb = cellOfHex(B.centre);
  const nearEnds = (c: Cell) =>
    cellDistance(c, ca) <= A.radius + 2 || cellDistance(c, cb) <= B.radius + 2;
  const cells: Cell[] = [];
  const seen = new Set<Cell>();
  const add = (c: Cell): boolean => {
    if (seen.has(c)) return true;
    seen.add(c);
    const owner = layout.owner.get(c);
    if (owner === a || owner === b) return true;
    if (owner !== undefined) return false;
    for (const n of cellNeighbors(c)) {
      const o = layout.owner.get(n);
      if (o === undefined || o === a || o === b) continue;
      if (o >= 0 || !nearEnds(c)) return false;
    }
    cells.push(c);
    return true;
  };
  for (const { cell, widen } of steps) {
    if (!add(cell)) return null;
    if (!wide) continue;
    for (const w of widen) if (!add(cellNeighbors(cell)[w] as Cell)) return null;
  }
  return { a, b, cells };
}

/** Extra corridors between close rooms (not forced ones: a boss room or a nook keeps its one way in). */
function addLoops(rng: Rng, layout: Layout, slots: readonly Slot[], share: number): void {
  const wanted = share * slots.length;
  let count = Math.floor(wanted) + (rng.chance(wanted - Math.floor(wanted)) ? 1 : 0);
  if (count === 0) return;
  const pairs: Array<[number, number]> = [];
  for (let a = 0; a < slots.length; a++) {
    for (let b = a + 1; b < slots.length; b++) {
      if ((slots[a] as Slot).forced && a !== 0) continue;
      if ((slots[b] as Slot).forced) continue;
      const A = layout.rooms[a] as PlacedRoom;
      const B = layout.rooms[b] as PlacedRoom;
      const d = cellDistance(cellOfHex(A.centre), cellOfHex(B.centre));
      if (d > A.radius + B.radius + ROOM_GAP + CORRIDOR_MAX + 2) continue;
      if (layout.linked(a, b)) continue;
      pairs.push([a, b]);
    }
  }
  for (const [a, b] of rng.shuffle(pairs)) {
    if (count === 0) break;
    const corridor = buildCorridor(rng, layout, a, b);
    if (!corridor) continue;
    layout.addCorridor(corridor);
    count--;
  }
}

// ---------------------------------------------------------------------------
// 3 and 4. Furnish and populate

function furnish(
  content: Content,
  biome: Biome,
  rng: Rng,
  layout: Layout,
  slots: readonly Slot[],
  legs: readonly Leg[],
  mainCount: number,
): { map: DungeonMap; groups: MonsterGroup[] } {
  const index = indexContent(content);
  const propDef = (id: string) => {
    const def = index.props.get(id);
    if (!def) throw new Error(`There is no prop called "${id}".`);
    return def;
  };

  const roomCells = new Set<Cell>();
  for (const room of layout.rooms) for (const c of room.cells) roomCells.add(c);
  const corridorCells = new Set<Cell>();
  for (const cor of layout.corridors) for (const c of cor.cells) corridorCells.add(c);
  const floor = new Set<Cell>([...roomCells, ...corridorCells]);
  // Doorways: room hexes next to a corridor.
  const mouth = new Set<Cell>();
  for (const c of roomCells) {
    if (cellNeighbors(c).some((n) => corridorCells.has(n))) mouth.add(c);
  }

  const props: PlacedProp[] = [];
  const propAt = new Map<Cell, PlacedProp>();
  const blocking = new Set<Cell>();
  // Set once the entrance's camp stands (the party starts next to it).
  let start: Cell = Number.NaN;

  let blockingFloor = 0;
  const open = (c: Cell) => floor.has(c) && !blocking.has(c);
  const reachesAll = (): boolean => {
    const seen = new Set<Cell>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const c = queue.pop() as Cell;
      for (const n of cellNeighbors(c)) {
        if (seen.has(n) || !open(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    return seen.size === floor.size - blockingFloor;
  };
  /**
   * Whether blocking `cell` keeps every floor hex reachable. When the open
   * hexes around it form one unbroken arc, they stay joined around it, so
   * nothing can be cut off; otherwise walk the whole map to be sure.
   */
  const canBlock = (cell: Cell): boolean => {
    const ring = cellNeighbors(cell).map(open);
    let arcs = 0;
    for (let k = 0; k < 6; k++) if (ring[k] && !ring[(k + 5) % 6]) arcs++;
    if (arcs <= 1 && ring.some(Boolean)) return true;
    blocking.add(cell);
    blockingFloor++;
    const ok = reachesAll();
    blocking.delete(cell);
    blockingFloor--;
    return ok;
  };
  /** Places a prop if the hex is free and, for a blocking one, nothing gets cut off. */
  const put = (prop: string, cell: Cell, check = true): boolean => {
    if (propAt.has(cell) || cell === start) return false;
    if (propDef(prop).blocksMove) {
      if (check && floor.has(cell) && !canBlock(cell)) return false;
      blocking.add(cell);
      if (floor.has(cell)) blockingFloor++;
    }
    const placed: PlacedProp = { id: `p${props.length}`, prop, hex: hexOfCell(cell) };
    props.push(placed);
    propAt.set(cell, placed);
    return true;
  };
  const putSomewhere = (prop: string, candidates: readonly Cell[], tries: number): boolean => {
    for (const cell of rng.shuffle(candidates).slice(0, tries)) if (put(prop, cell)) return true;
    return false;
  };

  // The entrance: its camp in the middle, the party next to it, towards the way on.
  const entrance = layout.rooms[0] as PlacedRoom;
  const entranceCentre = cellOfHex(entrance.centre);
  const entranceSlot = slots[0] as Slot;
  if (entranceSlot.template.camp) {
    put(entranceSlot.template.camp, entranceCentre, false);
    const onward = cellOfHex((layout.rooms[1] ?? entrance).centre);
    start = cellNeighbors(entranceCentre)
      .filter((c) => roomCells.has(c))
      .sort((x, y) => cellDistance(x, onward) - cellDistance(y, onward) || x - y)[0] as Cell;
  } else start = entranceCentre;

  slots.forEach((slot, i) => {
    const room = layout.rooms[i] as PlacedRoom;
    const centre = cellOfHex(room.centre);
    const inner = room.cells.filter((c) => !mouth.has(c));
    if (i > 0 && slot.template.camp) {
      if (!put(slot.template.camp, centre)) putSomewhere(slot.template.camp, inner, inner.length);
    }
    const furniture = slot.template.furniture;
    for (const { prop, at } of furniture ?? []) {
      const cell = cellOfHex({ q: room.centre.q + at.q, r: room.centre.r + at.r });
      if (cellDistance(cell, centre) > room.radius) {
        // It hangs in the wall, unless a corridor starts there.
        if (!floor.has(cell)) put(prop, cell);
        continue;
      }
      // Clear of the doorways: a step aside when one is in its place.
      const near = [cell, ...cellNeighbors(cell)];
      near.some((c) => roomCells.has(c) && !mouth.has(c) && put(prop, c));
    }
    if (!furniture && rng.chance(biome.litRooms)) {
      const light = rng.pick(biome.lights);
      const near = inner.filter(
        (c) => c !== centre && cellDistance(c, centre) <= Math.floor(room.radius / 2),
      );
      if (!putSomewhere(light, near, near.length)) putSomewhere(light, inner, 8);
    }
    const chest = slot.template.chest;
    if (chest && rng.chance(chest.chance)) {
      const edge = inner.filter((c) => cellDistance(c, centre) >= room.radius - 1);
      const own =
        chest.at && cellOfHex({ q: room.centre.q + chest.at.q, r: room.centre.r + chest.at.r });
      if (own !== undefined && inner.includes(own) && put(chest.prop, own)) {
        // It stands where the room was set out for it.
      } else if (!putSomewhere(chest.prop, edge, edge.length))
        putSomewhere(chest.prop, inner, inner.length);
    }
    if (furniture) return;
    const count = rng.int(biome.propsPerRoom.min, biome.propsPerRoom.max);
    for (let k = 0; k < count; k++) {
      const prop = pickWeighted(rng, biome.props, (e) => e.weight).prop;
      putSomewhere(prop, inner, 8);
    }
  });

  // Corridor lights, about every `corridorLightEvery` hexes. One that blocks
  // the way hangs in the wall beside the corridor.
  const every = biome.corridorLightEvery;
  if (every > 0) {
    let walked = 0;
    let nextAt = rng.int(Math.ceil(every / 2), every);
    for (const cor of layout.corridors) {
      for (const cell of cor.cells) {
        if (++walked < nextAt) continue;
        const light = rng.pick(biome.lights);
        const spots = propDef(light).blocksMove
          ? cellNeighbors(cell).filter((n) => !floor.has(n) && !propAt.has(n))
          : [cell];
        if (!putSomewhere(light, spots, spots.length)) continue;
        walked = 0;
        nextAt = rng.int(Math.ceil(every * 0.7), Math.ceil(every * 1.3));
      }
    }
  }

  // Monsters.
  const groups: MonsterGroup[] = [];
  const taken = new Set<Cell>([start]);
  const free = (c: Cell, own: Set<Cell>) => own.has(c) && !blocking.has(c) && !taken.has(c);
  slots.forEach((slot, i) => {
    const pool = slot.template.encounters;
    if (!pool) return;
    const encounterId = rng.pick(pool);
    const encounter = index.encounters.get(encounterId);
    if (!encounter) throw new Error(`There is no encounter called "${encounterId}".`);
    const room = layout.rooms[i] as PlacedRoom;
    const own = new Set(room.cells);
    const n = encounter.monsters.length;
    const meanQ = Math.round(encounter.monsters.reduce((s, m) => s + m.position.q, 0) / n);
    const meanR = Math.round(encounter.monsters.reduce((s, m) => s + m.position.r, 0) / n);
    const monsters: GroupMonster[] = encounter.monsters.map((m) => {
      const target = cellOfHex({
        q: room.centre.q + m.position.q - meanQ,
        r: room.centre.r + m.position.r - meanR,
      });
      const home = free(target, own) ? target : nearestFree(target, room, (c) => free(c, own));
      taken.add(home);
      const out: GroupMonster = { monster: m.monster, home: hexOfCell(home), down: false };
      if (m.elite) out.elite = { name: m.elite.name, extraSkills: [...m.elite.extraSkills] };
      return out;
    });
    groups.push({
      id: `g${groups.length}`,
      room: `r${i}`,
      encounter: encounterId,
      monsters,
      state: "asleep",
    });
  });

  // The map.
  const links = new Map<number, Set<number>>();
  for (const cor of layout.corridors) {
    if (!links.has(cor.a)) links.set(cor.a, new Set());
    if (!links.has(cor.b)) links.set(cor.b, new Set());
    links.get(cor.a)?.add(cor.b);
    links.get(cor.b)?.add(cor.a);
  }
  const rooms: Record<RoomId, Room> = {};
  slots.forEach((slot, i) => {
    const room = layout.rooms[i] as PlacedRoom;
    rooms[`r${i}`] = {
      id: `r${i}`,
      template: slot.template.id,
      centre: room.centre,
      hexes: [...room.cells].sort((a, b) => a - b).map(cellKey),
      links: [...(links.get(i) ?? [])].sort((a, b) => a - b).map((l) => `r${l}`),
      path: slot.path,
      forced: slot.forced,
      seen: false,
      visited: false,
      surveyed: false,
    };
  });
  const map: DungeonMap = {
    biome: biome.id,
    floor: [...floor].sort((a, b) => a - b).map(cellKey),
    rooms,
    entrance: "r0",
    start: hexOfCell(start),
    props,
    legs: legs.map((l) => ({ ...l })),
    end: `r${mainCount}`,
  };
  return { map, groups };
}

/** The free hex closest to `target`, preferring the room's; the room's middle as a last resort. */
function nearestFree(target: Cell, room: PlacedRoom, ok: (c: Cell) => boolean): Cell {
  const candidates = room.cells.filter(ok);
  if (candidates.length === 0) return cellOfHex(room.centre);
  return candidates.sort(
    (a, b) => cellDistance(a, target) - cellDistance(b, target) || a - b,
  )[0] as Cell;
}
