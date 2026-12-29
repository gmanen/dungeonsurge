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
 * 5. Hide: rooms behind secret and locked ways, traps and odd encounters
 *    (secrets.ts), where the territory has any.
 *
 * Everything random comes from the `Rng` given, so a seed is a dungeon.
 */
import {
  indexContent,
  type Biome,
  type Content,
  type Difficulty,
  type ContentIndex,
  type RoomTemplate,
  type Secrets,
  type Territory,
} from "@dungeonsurge/content";
import { hexToWorld, worldToHex } from "../space.ts";
import type { Vec } from "../space.ts";
import { hexDistance, hexLine, type Hex } from "../hex.ts";
import { createRng, type Rng } from "../rng.ts";
import type {
  DungeonMap,
  GroupMonster,
  Heading,
  Leg,
  MonsterGroup,
  PlacedProp,
  Room,
  RoomId,
  RunPuzzle,
} from "../run/types.ts";
import { pickWeighted } from "../run/weighted.ts";
import {
  Layout,
  ROOM_GAP,
  roomAt,
  roomFits,
  type Corridor,
  type PlacedRoom,
  type Slot,
} from "./layout.ts";
import { sturdy } from "./outline.ts";
import {
  addEvents,
  addPuzzles,
  addSecretRooms,
  addDoorSigns,
  addTraps,
  type Ground,
  type SetPuzzle,
} from "./secrets.ts";
import { sceneSpots } from "./scenes.ts";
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
/** Two rooms no farther apart than this may get a second way between them, open or blocked. */
const LOOP_REACH = 9;
const BLOCKED_REACH = 13;
/** Hexes between an odd encounter and those who were waiting for somebody to meddle with it. */
const AMBUSH_AWAY = 3;
/** Turns the generator's dice into those of what is hidden. */
const OWN_DICE = 0x5ec2e75;
const LAYOUT_ATTEMPTS = 60;
const ROOM_TRIES = 30;
/** Ways tried for a corridor, of which the best is dug. */
const CORRIDOR_TRIES = 10;
/** A corridor may be this much longer than the biome's longest, where it has to go round something. */
const DETOUR = 4;
/** Hexes of a room that one corridor may open on, at most. */
const WIDEST_MOUTH = 4;
const THROUGH_FURNITURE = 30;
/** Rows of heaped stone that close a blocked corridor. */
const HEAP_DEPTH = 2;
/** How far one can walk into a blocked corridor: the heap is seen from the room. */
const STUB = { min: 2, max: 3 };
/** A room keeps at least this share of its floor when part of it collapses. */
const COLLAPSE_LEAVES = 0.7;

export interface Dungeon {
  map: DungeonMap;
  groups: MonsterGroup[];
  /** The doors with a puzzle to them, unsolved. */
  puzzles: RunPuzzle[];
}

/** A longer way to the boss: more stretches of the main path, and more rests along it (difficulties.json). */
export type Longer = NonNullable<Difficulty["longer"]>;

/**
 * A territory's dungeon for one run: see api.ts. Throws when the territory or
 * something it names is missing (content validation prevents that). `crafts`:
 * those of the party, whose doors come up more often. `longer` changes nothing
 * where the territory names every room of the way.
 */
export function generateDungeon(
  content: Content,
  territoryId: string,
  rng: Rng,
  crafts: readonly string[] = [],
  longer?: Longer,
): Dungeon {
  const index = indexContent(content);
  const territory = index.territories.get(territoryId);
  if (!territory) throw new Error(`There is no territory called "${territoryId}".`);
  const biome = index.biomes.get(territory.biome);
  if (!biome) throw new Error(`The territory "${territoryId}" names a biome that does not exist.`);

  const { legs, branchSizes, slots } = plan(content, territory, rng, longer);
  const mainCount = legs.reduce((n, l) => n + l.rooms, 0);

  let layout: Layout | null = null;
  for (let attempt = 0; attempt < LAYOUT_ATTEMPTS && !layout; attempt++) {
    layout = layOut(rng, slots, legs, branchSizes, mainCount, index, biome);
  }
  if (!layout) throw new Error(`The dungeon of "${territoryId}" could not be laid out.`);
  addLoops(rng, layout, slots, territory.loops);
  blockDeadEnds(rng, layout, slots, blockWays(rng, layout, slots));
  collapseRooms(rng, layout, slots);

  // Dice of their own, so that a seed keeps its rooms whatever is hidden behind them.
  const dice = createRng({ state: rng.state ^ OWN_DICE });
  const { secrets } = territory;
  if (secrets) addSecretRooms(dice, index, layout, slots, secrets, new Set(crafts), mainCount);

  return furnish(content, biome, rng, layout, slots, legs, mainCount, secrets && { secrets, dice });
}

// ---------------------------------------------------------------------------
// 1. Plan

function plan(
  content: Content,
  territory: Territory,
  rng: Rng,
  longer: Longer = { legs: 0, camps: 0 },
): { legs: Leg[]; branchSizes: number[]; slots: Slot[] } {
  const index = indexContent(content);
  const template = (id: string): RoomTemplate => {
    const t = index.rooms.get(id);
    if (!t)
      throw new Error(`The territory "${territory.id}" names a room "${id}" that does not exist.`);
    return t;
  };

  const legs: Leg[] = [];
  const { path } = territory;
  const legCount = rng.int(path.legs.min, path.legs.max) + ("rooms" in path ? 0 : longer.legs);
  /** Rooms of each leg: rolled, or the named ones shared out, the first legs taking what is left over. */
  const roomsOf = (leg: number): number =>
    "rooms" in path
      ? Math.ceil((path.rooms.length - leg) / legCount)
      : rng.int(path.roomsPerLeg.min, path.roomsPerLeg.max);
  for (let i = 0; i < legCount; i++) {
    const last = legs[i - 1];
    // What is added goes on like stairs, or a long way could coil round itself.
    const same = i >= legCount - longer.legs ? legs[i - 2] : undefined;
    const heading =
      same?.heading ?? (last ? rng.pick(turnsFrom(last.heading)) : rng.pick(HEADINGS));
    legs.push({ heading, rooms: roomsOf(i) });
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
  if ("rooms" in path)
    path.rooms.forEach((id, i) => (chosen[i + 1] = { template: template(id), forced: true }));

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
  // With more rests than its own, they share the way evenly between them.
  const rest =
    longer.camps > 0 && !("rooms" in path)
      ? territory.forced.find((f) => f.place === "middle" && template(f.room).camp !== undefined)
      : undefined;
  if (rest) {
    const stretches = longer.camps + 2;
    for (let n = 1; n < stretches; n++)
      chosen[Math.round((n * mainCount) / stretches)] = {
        template: template(rest.room),
        forced: true,
      };
  }
  const shuffledEnds = rng.shuffle(branchEnds);
  for (const f of territory.forced) {
    if (f === rest) continue;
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
  index: ContentIndex,
  biome: Biome,
): Layout | null {
  const layout = new Layout(biome);
  layout.addRoom(0, roomAt(rng, index, layout, slots[0] as Slot).at({ q: 0, r: 0 }));

  let i = 1;
  for (const leg of legs) {
    const axis = hexToWorld((layout.rooms[i - 1] as PlacedRoom).centre);
    for (let k = 0; k < leg.rooms; k++, i++) {
      if (!placeNext(rng, index, layout, i - 1, i, slots[i] as Slot, leg.heading, axis))
        return null;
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
          ok = placeNext(rng, index, trial, from, next + k, slots[next + k] as Slot, heading, axis);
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
  content: ContentIndex,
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
    const next = roomAt(rng, content, layout, slot);
    const { min, max } = layout.biome.layout.corridorLength;
    const reach =
      extent(prev, dir) +
      extent(next.at({ q: 0, r: 0 }), { x: -dir.x, y: -dir.y }) +
      Math.max(ROOM_GAP, rng.int(min, max)) +
      1;
    const centre = worldToHex({ x: p.x + dir.x * reach, y: p.y + dir.y * reach });
    const room = next.at(centre);
    if (!roomFits(layout, room.cells)) continue;
    layout.addRoom(index, room);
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

/** How far a room reaches from its middle in a direction. */
function extent(room: PlacedRoom, dir: Vec): number {
  const m = hexToWorld(room.centre);
  return Math.max(
    ...room.cells.map((c) => {
      const p = hexToWorld(hexOfCell(c));
      return (p.x - m.x) * dir.x + (p.y - m.y) * dir.y;
    }),
  );
}

/** The neighbour that lies most to the left of the way from one hex to another. */
function leftOf(from: Hex, to: Hex): number {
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
}

/**
 * The hexes dug for a corridor from hex `start` in room a to hex `end` in
 * room b, or in the rock when b is null: a line, maybe bent once, as wide as
 * the biome says (1 or 2 hexes), from where it leaves a for the last time to
 * where it first enters b. Null when it would touch another room or another
 * corridor.
 */
function dig(
  layout: Layout,
  a: number,
  b: number | null,
  start: Hex,
  end: Hex,
  bend: number,
): Cell[] | null {
  const pa = hexToWorld(start);
  const pb = hexToWorld(end);
  const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
  const mid = worldToHex({
    x: (pa.x + pb.x) / 2 - ((pb.y - pa.y) / len) * bend,
    y: (pa.y + pb.y) / 2 + ((pb.x - pa.x) / len) * bend,
  });
  const wide = layout.biome.corridorWidth === 2;
  // Each half of the corridor is widened on its own left, so the two lanes
  // stay side by side through the bend (the bend hex gets both).
  const first = hexLine(start, mid);
  const widenFirst = leftOf(start, mid);
  const widenSecond = leftOf(mid, end);
  let steps: Array<{ cell: Cell; widen: number[] }> = [
    ...first.map((h, i) => ({
      cell: cellOfHex(h),
      widen: i === first.length - 1 ? [widenFirst, widenSecond] : [widenFirst],
    })),
    ...hexLine(mid, end)
      .slice(1)
      .map((h) => ({ cell: cellOfHex(h), widen: [widenSecond] })),
  ];
  const enters = b === null ? -1 : steps.findIndex((s) => layout.owner.get(s.cell) === b);
  if (enters >= 0) steps = steps.slice(0, enters + 1);
  steps = steps.slice(
    Math.max(
      0,
      steps.findLastIndex((s) => layout.owner.get(s.cell) === a),
    ),
  );

  const own = (o: number | undefined) => o === a || (b !== null && o === b);
  const cells: Cell[] = [];
  const seen = new Set<Cell>();
  const add = (c: Cell): boolean => {
    if (seen.has(c)) return true;
    seen.add(c);
    const owner = layout.owner.get(c);
    if (own(owner)) return true;
    if (owner !== undefined) return false;
    if (
      cellNeighbors(c).some((n) => {
        const o = layout.owner.get(n);
        return o !== undefined && !own(o);
      })
    )
      return false;
    cells.push(c);
    return true;
  };
  for (const { cell, widen } of steps) {
    if (!add(cell)) return null;
    if (!wide) continue;
    for (const w of widen) if (!add(cellNeighbors(cell)[w] as Cell)) return null;
  }
  return cells;
}

/**
 * How bad a way for a corridor is: through furniture first, then along walls,
 * then long. Infinite when it takes away so much of a room's wall that no
 * gate could stand there.
 */
function cost(layout: Layout, rooms: readonly number[], cells: readonly Cell[]): number {
  let furniture = 0;
  let along = 0;
  for (const i of rooms) {
    const { kept } = layout.rooms[i] as PlacedRoom;
    const mouth = new Set(cells.flatMap(cellNeighbors).filter((n) => layout.owner.get(n) === i));
    if (mouth.size > WIDEST_MOUTH) return Infinity;
    along += Math.max(0, mouth.size - 3);
    for (const c of [...cells, ...mouth]) if (kept.has(c)) furniture++;
  }
  return furniture * THROUGH_FURNITURE + along * 3 + cells.length;
}

/** Hexes of a room with only floor around them: a corridor starts from one, so that it opens squarely. */
function deep(room: PlacedRoom): Cell[] {
  const own = new Set(room.cells);
  return room.cells.filter((c) => cellNeighbors(c).every((n) => own.has(n)));
}

/** The best of several corridors between rooms a and b, or null when none fits. */
function buildCorridor(rng: Rng, layout: Layout, a: number, b: number): Corridor | null {
  const A = layout.rooms[a] as PlacedRoom;
  const B = layout.rooms[b] as PlacedRoom;
  const [fromA, fromB] = [deep(A), deep(B)];
  const { corridorWidth, layout: rules } = layout.biome;
  const longest = (rules.corridorLength.max + DETOUR) * corridorWidth;
  let best: Corridor | null = null;
  let least = Infinity;
  for (let t = 0; t < CORRIDOR_TRIES; t++) {
    const start = t === 0 ? A.centre : hexOfCell(rng.pick(fromA));
    const end = t === 0 ? B.centre : hexOfCell(rng.pick(fromB));
    const cells = dig(layout, a, b, start, end, rng.int(-2, 2));
    if (!cells || cells.length === 0 || cells.length > longest) continue;
    const c = cost(layout, [a, b], cells);
    // As wide where it enters a room as anywhere: nobody standing in it blocks the way.
    if (c >= least || (corridorWidth > 1 && !sturdy(new Set([...A.cells, ...B.cells, ...cells]))))
      continue;
    least = c;
    best = { a, b, cells };
  }
  return best;
}

/** Pairs of rooms that lie close and have no corridor yet (no forced ones: a boss room or a nook keeps its one way in). */
function closePairs(
  layout: Layout,
  slots: readonly Slot[],
  reach: number,
): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  // Two rooms are nearest to each other at their edges.
  const edges = layout.rooms.map((room) => {
    const own = new Set(room.cells);
    return room.cells.filter((c) => cellNeighbors(c).some((n) => !own.has(n))).map(hexOfCell);
  });
  for (let a = 0; a < slots.length; a++) {
    for (let b = a + 1; b < slots.length; b++) {
      if ((slots[a] as Slot).forced && a !== 0) continue;
      if ((slots[b] as Slot).forced || layout.linked(a, b)) continue;
      const B = edges[b] as Hex[];
      if ((edges[a] as Hex[]).some((c) => B.some((d) => hexDistance(c, d) <= reach)))
        pairs.push([a, b]);
    }
  }
  return pairs;
}

/** Extra corridors between close rooms. */
function addLoops(rng: Rng, layout: Layout, slots: readonly Slot[], share: number): void {
  const wanted = share * slots.length;
  let count = Math.floor(wanted) + (rng.chance(wanted - Math.floor(wanted)) ? 1 : 0);
  if (count === 0) return;
  for (const [a, b] of rng.shuffle(closePairs(layout, slots, LOOP_REACH))) {
    if (count === 0) break;
    const corridor = buildCorridor(rng, layout, a, b);
    if (!corridor) continue;
    layout.addCorridor(corridor);
    count--;
  }
}

/** Steps from a room to each hex of a corridor, along the corridor. */
function stepsFrom(layout: Layout, room: number, cells: readonly Cell[]): Map<Cell, number> {
  const dug = new Set(cells);
  const steps = new Map<Cell, number>();
  let row = cells.filter((c) => cellNeighbors(c).some((n) => layout.owner.get(n) === room));
  for (let k = 1; row.length > 0; k++) {
    for (const c of row) steps.set(c, k);
    row = [...new Set(row.flatMap(cellNeighbors))].filter((n) => dug.has(n) && !steps.has(n));
  }
  return steps;
}

/** Leaves of a corridor what can be walked from its rooms, and a heap of stone at each end. */
function block(
  layout: Layout,
  ends: ReadonlyArray<{ steps: ReadonlyMap<Cell, number>; open: number }>,
): void {
  const open = new Set<Cell>();
  const heap = new Set<Cell>();
  for (const { steps, open: far } of ends) {
    const foot: Cell[] = [];
    for (const [c, k] of steps) {
      if (k <= far) open.add(c);
      else if (k <= far + HEAP_DEPTH) heap.add(c);
      if (k === far) foot.push(c);
    }
    layout.ends.push(foot);
  }
  const left = [...open, ...[...heap].filter((c) => !open.has(c))];
  layout.blocked.push(left);
  for (const c of left) {
    layout.owner.set(c, -1);
    if (!open.has(c)) layout.heaps.add(c);
  }
}

/**
 * Corridors that would have been another way between two rooms, had the
 * ceiling held. Returns how many of those wanted found no two rooms to join.
 */
function blockWays(rng: Rng, layout: Layout, slots: readonly Slot[]): number {
  const { ways } = layout.biome.layout.collapse;
  let count = rng.int(ways.min, ways.max);
  for (const [a, b] of rng.shuffle(closePairs(layout, slots, BLOCKED_REACH))) {
    if (count === 0) break;
    const corridor = buildCorridor(rng, layout, a, b);
    if (!corridor) continue;
    const fromA = stepsFrom(layout, a, corridor.cells);
    const fromB = stepsFrom(layout, b, corridor.cells);
    // The two ends must not meet: whoever walks in from one side cannot see the other.
    const long = Math.min(
      ...[...fromA].map(([c, k]) => k + (fromB.get(c) ?? Number.POSITIVE_INFINITY)),
    );
    const most = Math.floor((long - 1 - HEAP_DEPTH) / 2);
    if (most < STUB.min) continue;
    const far = () => Math.min(most, rng.int(STUB.min, STUB.max));
    block(layout, [
      { steps: fromA, open: far() },
      { steps: fromB, open: far() },
    ]);
    count--;
  }
  return count;
}

/** Corridors that led somewhere once: a few steps, then stone. `more` than the biome asks for. */
function blockDeadEnds(rng: Rng, layout: Layout, slots: readonly Slot[], more: number): void {
  const { deadEnds } = layout.biome.layout.collapse;
  let count = rng.int(deadEnds.min, deadEnds.max) + more;
  const rooms = slots.flatMap((slot, i) => (slot.forced ? [] : [i]));
  for (const i of rng.shuffle(rooms)) {
    if (count === 0) break;
    const room = layout.rooms[i] as PlacedRoom;
    const starts = deep(room);
    const own = new Set(room.cells);
    for (let t = 0; t < CORRIDOR_TRIES; t++) {
      const start = rng.pick(starts);
      const way = rng.int(0, 5);
      let end = start;
      // Out of the room, and far enough for the heap.
      const step = () => (end = cellNeighbors(end)[way] as Cell);
      while (own.has(end)) step();
      const open = rng.int(STUB.min, STUB.max);
      for (let k = 1; k < open + HEAP_DEPTH; k++) step();
      const cells = dig(layout, i, null, hexOfCell(start), hexOfCell(end), 0);
      if (!cells) continue;
      const steps = stepsFrom(layout, i, cells);
      if (Math.max(...steps.values()) < open + HEAP_DEPTH) continue;
      if (cost(layout, [i], cells) >= THROUGH_FURNITURE) continue;
      block(layout, [{ steps, open }]);
      count--;
      break;
    }
  }
}

/** Room hexes next to a corridor, open or blocked. */
function doorways(layout: Layout): Set<Cell> {
  const found = new Set<Cell>();
  for (const c of [
    ...layout.corridors.map((d) => d.cells),
    ...layout.blocked,
    ...layout.passages.map((p) => p.cells),
  ].flat())
    for (const n of cellNeighbors(c)) if ((layout.owner.get(n) ?? -1) >= 0) found.add(n);
  return found;
}

/** In some rooms part of the ceiling came down, away from the furniture and the doorways. */
function collapseRooms(rng: Rng, layout: Layout, slots: readonly Slot[]): void {
  const doors = [...doorways(layout)];
  slots.forEach((slot, i) => {
    if (slot.forced || !rng.chance(layout.biome.layout.collapse.rooms)) return;
    const room = layout.rooms[i] as PlacedRoom;
    const clear = [...room.kept, ...doors.filter((c) => layout.owner.get(c) === i)];
    const own = new Set(room.cells);
    const edge = room.cells.filter((c) => cellNeighbors(c).filter((n) => !own.has(n)).length >= 2);
    for (const at of rng.shuffle(edge)) {
      for (const radius of [3, 2]) {
        const fallen = room.cells.filter((c) => cellDistance(c, at) <= radius);
        if (fallen.length < 5 || fallen.length > room.cells.length * (1 - COLLAPSE_LEAVES))
          continue;
        if (fallen.some((c) => clear.some((k) => cellDistance(c, k) < 2))) continue;
        const left = new Set(room.cells.filter((c) => !fallen.includes(c)));
        if (!sturdy(left)) continue;
        for (const c of fallen) layout.heaps.add(c);
        return;
      }
    }
  });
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
  hiding?: { secrets: Secrets; dice: Rng },
): Dungeon {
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
  for (const cells of layout.blocked) for (const c of cells) corridorCells.add(c);
  for (const { cells } of layout.passages) for (const c of cells) corridorCells.add(c);
  const floor = new Set<Cell>([...roomCells, ...corridorCells]);
  const mouth = doorways(layout);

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
   * Whether the open hexes around `solid`, just blocked, still reach each
   * other close by: then nothing was cut off, and the map need not be walked.
   */
  const joinedAround = (solid: readonly Cell[]): boolean => {
    const beside = new Set(solid.flatMap(cellNeighbors).filter(open));
    const near = new Set([...beside].flatMap(cellNeighbors).filter(open));
    const [first] = beside;
    if (first === undefined) return false;
    const seen = new Set<Cell>([first]);
    for (const c of seen)
      for (const n of cellNeighbors(c)) if (near.has(n) || beside.has(n)) seen.add(n);
    for (const c of beside) if (!seen.has(c)) return false;
    return true;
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
  const put = (prop: string, cell: Cell, check = true, faces?: number): boolean => {
    if (propAt.has(cell) || cell === start) return false;
    if (propDef(prop).blocksMove) {
      if (check && floor.has(cell) && !canBlock(cell)) return false;
      blocking.add(cell);
      if (floor.has(cell)) blockingFloor++;
    }
    const placed: PlacedProp = { id: `p${props.length}`, prop, hex: hexOfCell(cell) };
    if (faces !== undefined) placed.faces = faces;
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

  // Collapses: a heap on every hex of theirs, some loose stones at the foot.
  const { collapse, hexesPerScene } = biome.layout;
  for (const c of layout.heaps) put(collapse.prop, c, false);
  for (const foot of layout.ends) {
    const spots = rng.shuffle(foot);
    spots.forEach((c, k) => {
      if (k === 0) put(collapse.light, c);
      else put(pickWeighted(rng, collapse.around, (e) => e.weight).prop, c);
    });
  }
  const atFoot = [...roomCells].filter(
    (c) => !layout.heaps.has(c) && cellNeighbors(c).some((n) => layout.heaps.has(n)),
  );
  for (const c of atFoot)
    if (!mouth.has(c) && rng.chance(0.6))
      put(pickWeighted(rng, collapse.around, (e) => e.weight).prop, c);

  /** How often each scene stands in the dungeon already. */
  const staged = new Map<string, number>();
  const dress = (slot: Slot, room: PlacedRoom): void => {
    const own = new Set(room.cells.filter((c) => !layout.heaps.has(c)));
    const centre = cellOfHex(room.centre);
    const spare = room.cells.filter(
      (c) => own.has(c) && !propAt.has(c) && !cellNeighbors(c).some((n) => propAt.has(n)),
    );
    let count = Math.round(spare.length / hexesPerScene);
    const pool = rng
      .shuffle(slot.template.scenes ?? [])
      .sort((a, b) => (staged.get(a) ?? 0) - (staged.get(b) ?? 0));
    for (const id of pool) {
      if (count <= 0) break;
      const scene = index.scenes.get(id);
      if (!scene) throw new Error(`There is no scene called "${id}".`);
      // Clear of the way in, of other props, and of the middle, where monsters wait and the party gathers.
      const free = new Set(
        [...own].filter(
          (c) =>
            !mouth.has(c) &&
            c !== start &&
            cellDistance(c, centre) > 1 &&
            !propAt.has(c) &&
            !cellNeighbors(c).some((n) => propAt.has(n) || mouth.has(n)),
        ),
      );
      const spots = sceneSpots(scene, room.cells, {
        rock: (c) => !floor.has(c),
        free: (c) => free.has(c),
      });
      const placed = rng.shuffle(spots).find((spot) => {
        // All of it or nothing.
        const solid = spot.filter((p) => propDef(p.prop).blocksMove).map((p) => p.cell);
        for (const c of solid) blocking.add(c);
        blockingFloor += solid.length;
        const ok = solid.length === 0 || joinedAround(solid) || reachesAll();
        for (const c of solid) blocking.delete(c);
        blockingFloor -= solid.length;
        return ok;
      });
      if (!placed) continue;
      for (const p of placed) put(p.prop, p.cell, false, p.faces);
      staged.set(id, (staged.get(id) ?? 0) + 1);
      count--;
    }
    // A far end that none of its lights reaches gets one, as rooms of the biome do.
    const lamps = [...propAt].filter(([, p]) => propDef(p.prop).light).map(([c]) => c);
    const dark = [...own].filter(
      (c) =>
        !mouth.has(c) &&
        !propAt.has(c) &&
        cellNeighbors(c).some((n) => !floor.has(n)) &&
        lamps.every((l) => cellDistance(c, l) > 6),
    );
    if (dark.length > 0) putSomewhere(rng.pick(biome.lights), dark, 8);
  };

  slots.forEach((slot, i) => {
    const room = layout.rooms[i] as PlacedRoom;
    const centre = cellOfHex(room.centre);
    const inner = room.cells.filter((c) => !mouth.has(c) && !layout.heaps.has(c));
    if (i > 0 && slot.template.camp) {
      if (!put(slot.template.camp, centre)) putSomewhere(slot.template.camp, inner, inner.length);
    }
    const furniture = slot.template.furniture;
    const own = new Set(room.cells);
    for (const { prop, at } of furniture ?? []) {
      const cell = cellOfHex({ q: room.centre.q + at.q, r: room.centre.r + at.r });
      if (cellDistance(cell, centre) > slot.radius) {
        // It hangs in the wall, unless a corridor starts there.
        if (!floor.has(cell)) put(prop, cell);
        continue;
      }
      // Clear of the doorways: a step aside when one is in its place.
      const near = [cell, ...cellNeighbors(cell)];
      const walled = (c: Cell) => cellNeighbors(c).some((n) => !floor.has(n));
      // What stands along the room's own wall stays along a wall.
      const along = cellNeighbors(cell).some((n) => !own.has(n));
      near.some((c) => roomCells.has(c) && !mouth.has(c) && (walled(c) || !along) && put(prop, c));
    }
    if (!furniture && rng.chance(biome.litRooms)) {
      const light = rng.pick(biome.lights);
      const near = inner.filter(
        (c) => c !== centre && cellDistance(c, centre) <= Math.floor(slot.radius / 2),
      );
      if (!putSomewhere(light, near, near.length)) putSomewhere(light, inner, 8);
    }
    const chest = slot.template.chest;
    if (chest && rng.chance(chest.chance)) {
      const edge = inner.filter((c) => cellDistance(c, centre) >= slot.radius - 1);
      const own =
        chest.at && cellOfHex({ q: room.centre.q + chest.at.q, r: room.centre.r + chest.at.r });
      if (own !== undefined && inner.includes(own) && put(chest.prop, own)) {
        // It stands where the room was set out for it.
      } else if (!putSomewhere(chest.prop, edge, edge.length))
        putSomewhere(chest.prop, inner, inner.length);
    }
    if (slot.template.scenes) dress(slot, room);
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
    const everybody = [
      ...encounter.monsters.map((m) => ({ m, wave: undefined })),
      ...(encounter.waves ?? []).flatMap((w, wave) => w.monsters.map((m) => ({ m, wave }))),
    ];
    const monsters: GroupMonster[] = everybody.map(({ m, wave }) => {
      const target = cellOfHex({
        q: room.centre.q + m.position.q - meanQ,
        r: room.centre.r + m.position.r - meanR,
      });
      const home = free(target, own) ? target : nearestFree(target, room, (c) => free(c, own));
      taken.add(home);
      const out: GroupMonster = { monster: m.monster, home: hexOfCell(home), down: false };
      if (wave !== undefined) out.wave = wave;
      if (m.elite) out.elite = { ...m.elite, extraSkills: [...m.elite.extraSkills] };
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

  let set: SetPuzzle[] = [];
  // What the dungeon hides. The doors come last of all: until then every room is one that can be reached.
  if (hiding) {
    const { secrets, dice } = hiding;
    const passages = new Set(layout.passages.flatMap((p) => p.cells));
    const ground: Ground = {
      layout,
      slots,
      start,
      mouth,
      homes: new Set(groups.flatMap((g) => g.monsters.map((m) => cellOfHex(m.home)))),
      isFloor: (c) => floor.has(c),
      isBare: (c) => floor.has(c) && !propAt.has(c) && !taken.has(c) && !passages.has(c),
      isOpen: (c) => floor.has(c) && !blocking.has(c),
      chests: props.filter((p) => propDef(p.prop).chest).map((p) => cellOfHex(p.hex)),
      canBlock,
      put: (prop, c, faces) => put(prop, c, true, faces),
      undo(c) {
        props.pop();
        propAt.delete(c);
        if (blocking.delete(c)) blockingFloor--;
      },
    };
    set = addPuzzles(dice, index, ground, secrets);
    addDoorSigns(dice, index, ground);
    const events = addEvents(dice, index, ground, secrets);
    addTraps(dice, index, ground, secrets);
    for (const { at, room, ambush } of events) {
      if (ambush === undefined) continue;
      const encounter = index.encounters.get(ambush);
      if (!encounter) throw new Error(`There is no encounter called "${ambush}".`);
      const place = layout.rooms[room] as PlacedRoom;
      const own = new Set(place.cells.filter((c) => cellDistance(c, at) >= AMBUSH_AWAY));
      // Hidden until a choice wakes them, so they may wait where others do.
      const here = new Set<Cell>();
      groups.push({
        id: `g${groups.length}`,
        room: `r${room}`,
        encounter: ambush,
        monsters: encounter.monsters.map((m): GroupMonster => {
          const home = nearestFree(at, place, (c) => free(c, own) && !here.has(c));
          here.add(home);
          return { monster: m.monster, home: hexOfCell(home), down: false };
        }),
        state: "hidden",
        event: propAt.get(at)?.id as string,
      });
    }
  }
  /** Of each room behind a shut way: the prop that shuts it, and the room it starts from. */
  const behind = new Map<number, { door: string; from: RoomId }>();
  for (const { from, to, door, cells } of layout.passages) {
    const at = cells[0] as Cell;
    put(door, at, false);
    behind.set(to, { door: propAt.get(at)?.id as string, from: `r${from}` });
  }

  const idAt = (c: Cell) => propAt.get(c)?.id as string;
  const puzzles = set.map(({ puzzle, passage, pieces, answer, at }): RunPuzzle => ({
    puzzle,
    door: idAt(passage.cells[0] as Cell),
    pieces: pieces.map(idAt),
    answer,
    at,
    solved: false,
  }));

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
    const shut = behind.get(i);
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
      ...(shut && { behind: shut }),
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
  return { map, groups, puzzles };
}

/** The free hex closest to `target`, preferring the room's; the room's middle as a last resort. */
function nearestFree(target: Cell, room: PlacedRoom, ok: (c: Cell) => boolean): Cell {
  const candidates = room.cells.filter(ok);
  if (candidates.length === 0) return cellOfHex(room.centre);
  return candidates.sort(
    (a, b) => cellDistance(a, target) - cellDistance(b, target) || a - b,
  )[0] as Cell;
}
