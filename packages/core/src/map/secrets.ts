/**
 * What a dungeon keeps to itself (Guillaume, 28 Dec 2026): rooms behind a wall
 * that has to be noticed or a door that one craft opens, traps, and odd
 * encounters. They are added once the dungeon stands, with dice of their own,
 * and nothing that was there before depends on them: every such room is a dead
 * end behind its door, and there is a way round every trap.
 */
import type { ContentIndex, Secrets } from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { pickWeighted } from "../run/weighted.ts";
import { cellNeighbors, cellOf, cellDistance, hexOfCell, type Cell } from "./cells.ts";
import { roomAt, roomFits, type Layout, type Slot } from "./layout.ts";

/**
 * A passage leaves a room through one of its back walls, straight away from
 * the camera: those walls stand at full height, so the way in lies hidden, and
 * once it is open one looks down the length of it.
 */
const AWAY = cellOf(1, -1) - cellOf(0, 0);
/** Aslant through one of the two back walls: where a dungeon is too crowded to go straight. */
const ASLANT = [cellOf(1, 0) - cellOf(0, 0), cellOf(0, -1) - cellOf(0, 0)];
/** Hexes of a passage, its door included; longer ones only where a dungeon is too crowded for the usual. */
const LENGTHS = [4, 5];
const LONGER = [6, 7, 8];
/** Hexes of the far room that a passage may touch. */
const WIDEST_END = 3;
const ROOM_TRIES = 6;
/** Between two traps, and between a trap and where the party arrives or monsters wait, in hexes. */
const APART = { traps: 6, start: 5, monsters: 4 };
/** How often a trap lies in a corridor, where everybody passes, rather than in a room. */
const IN_CORRIDORS = 0.65;

const pickCount = (rng: Rng, { min, max }: { min: number; max: number }) => rng.int(min, max);

/** `count` of a list, by weight, none twice. */
function pickSome<T extends { weight: number }>(rng: Rng, list: readonly T[], count: number): T[] {
  const left = [...list];
  const out: T[] = [];
  while (out.length < count && left.length > 0) {
    const one = pickWeighted(rng, left, (e) => e.weight);
    left.splice(left.indexOf(one), 1);
    out.push(one);
  }
  return out;
}

/**
 * The rooms behind shut ways: their slots go to the end of `slots`, and the
 * rooms and passages into the layout. `end` is the last room of the main path,
 * which keeps its one way in. `crafts`: those of the party.
 */
export function addSecretRooms(
  rng: Rng,
  index: ContentIndex,
  layout: Layout,
  slots: Slot[],
  secrets: Secrets,
  crafts: ReadonlySet<string>,
  end: number,
): void {
  const { hidden, locked } = secrets;
  const wanted = Array.from({ length: pickCount(rng, hidden.count) }, () => ({
    room: pickWeighted(rng, hidden.rooms, (r) => r.weight).room,
    door: hidden.door,
  }));
  const craftOf = (door: string) => index.props.get(door)?.door?.craft ?? "";
  let left = [...locked.rooms];
  for (let n = pickCount(rng, locked.count); n > 0 && left.length > 0; n--) {
    const fitting = left.filter((r) => crafts.has(craftOf(r.door)));
    const others = left.filter((r) => !fitting.includes(r));
    const theirs = rng.chance(locked.fitting) ? fitting : others;
    const one = pickWeighted(rng, theirs.length > 0 ? theirs : left, (r) => r.weight);
    left = left.filter((r) => r !== one);
    wanted.push(one);
  }

  const hosts = rng.shuffle(slots.flatMap((_, i) => (i === end ? [] : [i])));
  const used = new Set<number>();
  const branches = slots.map(({ path }) => (path.main ? -1 : path.branch));
  let branch = Math.max(-1, ...branches);
  for (const { room, door } of wanted) {
    const template = index.rooms.get(room);
    if (!template) throw new Error(`There is no room called "${room}".`);
    const slot: Slot = {
      template,
      radius: template.radius.max,
      forced: true,
      path: { main: false, branch: branch + 1 },
    };
    // One such way to a room, where there are enough rooms.
    const order = [...hosts.filter((h) => !used.has(h)), ...hosts.filter((h) => used.has(h))];
    const ways: Array<Omit<Way, "from">> = [
      { step: AWAY, lengths: LENGTHS },
      { step: AWAY, lengths: LONGER },
      ...rng.shuffle(ASLANT).map((step) => ({ step, lengths: [...LENGTHS, ...LONGER] })),
    ];
    const host = ways
      .flatMap((way) => order.map((from) => ({ ...way, from })))
      .find((way) => attach(rng, index, layout, slots.length, slot, way, door))?.from;
    if (host === undefined) continue;
    used.add(host);
    slots.push(slot);
    branch++;
  }
}

/** Where a passage may go: from which room, which way, and how far. */
interface Way {
  from: number;
  step: number;
  lengths: readonly number[];
}

/** Digs a passage from room `from` and sets the new room down at its end, if there is a place for both. */
function attach(
  rng: Rng,
  index: ContentIndex,
  layout: Layout,
  to: number,
  slot: Slot,
  { from, step: ahead, lengths }: Way,
  door: string,
): boolean {
  const host = layout.rooms[from]!;
  const taken = (c: Cell) => layout.owner.has(c);
  const starts = host.cells.filter(
    (c) =>
      !taken(c + ahead) &&
      !layout.heaps.has(c) &&
      !cellNeighbors(c + ahead).some((n) => host.kept.has(n) || layout.heaps.has(n)) &&
      !host.kept.has(c + ahead) &&
      cellNeighbors(c + ahead).every((n) => !taken(n) || layout.owner.get(n) === from),
  );
  for (const start of rng.shuffle(starts)) {
    for (const length of rng.shuffle(lengths)) {
      const cells = range(1, length).map((k) => start + ahead * k);
      // Only the door touches the room it starts from.
      if (!cells.slice(1).every((c) => !taken(c) && !cellNeighbors(c).some(taken))) continue;
      const last = cells.at(-1)!;
      const dug = new Set(cells);
      for (let t = 0; t < ROOM_TRIES; t++) {
        const next = roomAt(rng, index, layout, slot);
        const drawn = next.at({ q: 0, r: 0 });
        const own = new Set(drawn.cells);
        const zero = cellOf(0, 0);
        const doorsteps = drawn.cells.filter((c) => !own.has(c - ahead) && !drawn.kept.has(c));
        for (const step of rng.shuffle(doorsteps).slice(0, ROOM_TRIES)) {
          const room = next.at(hexOfCell(last + ahead - step + zero));
          const cellsOfRoom = new Set(room.cells);
          if (room.cells.some((c) => dug.has(c)) || room.kept.has(last)) continue;
          const touching = cellNeighbors(last).filter((n) => cellsOfRoom.has(n));
          if (touching.length === 0 || touching.length > WIDEST_END) continue;
          if (cells.slice(0, -1).some((c) => cellNeighbors(c).some((n) => cellsOfRoom.has(n))))
            continue;
          if (!roomFits(layout, room.cells)) continue;
          layout.addRoom(to, room);
          layout.passages.push({ from, to, door, cells });
          for (const c of cells) layout.owner.set(c, -1);
          return true;
        }
      }
    }
  }
  return false;
}

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** What the furnished dungeon looks like to whoever hides something in it. */
export interface Ground {
  layout: Layout;
  slots: readonly Slot[];
  start: Cell;
  /** Room hexes at a doorway. */
  mouth: ReadonlySet<Cell>;
  /** Hexes monsters wait on. */
  homes: ReadonlySet<Cell>;
  isFloor(c: Cell): boolean;
  /** Free to stand on, with nothing there at all. */
  isBare(c: Cell): boolean;
  /** Whether everybody still gets everywhere with this hex closed. */
  canBlock(c: Cell): boolean;
  put(prop: string, c: Cell): boolean;
}

/** Traps in corridors and in rooms without monsters, each with a way round it. */
export function addTraps(rng: Rng, index: ContentIndex, ground: Ground, secrets: Secrets): void {
  const { layout, slots, start, homes, mouth } = ground;
  const placed: Cell[] = [];
  const ok = (c: Cell) =>
    ground.isBare(c) &&
    cellDistance(c, start) >= APART.start &&
    [...homes].every((h) => cellDistance(c, h) >= APART.monsters) &&
    placed.every((t) => cellDistance(c, t) >= APART.traps) &&
    ground.canBlock(c);
  const ways = layout.corridors.flatMap((c) => c.cells);
  const rooms = slots.flatMap(({ template }, i) =>
    template.encounters || template.camp || i === 0
      ? []
      : layout.rooms[i]!.cells.filter((c) => !mouth.has(c)),
  );
  for (let n = pickCount(rng, secrets.traps.count); n > 0; n--) {
    const { trap: id } = pickWeighted(rng, secrets.traps.kinds, (k) => k.weight);
    const trap = index.traps.get(id);
    if (!trap) throw new Error(`There is no trap called "${id}".`);
    const [first, second] = rng.chance(IN_CORRIDORS) ? [ways, rooms] : [rooms, ways];
    const at = rng.shuffle(first).find(ok) ?? rng.shuffle(second).find(ok);
    if (at === undefined || !ground.put(trap.prop, at)) continue;
    placed.push(at);
  }
}

/** An odd encounter that was placed: where, in which room, and who waits there if a choice wakes them. */
export interface PlacedEvent {
  at: Cell;
  room: number;
  ambush?: string;
}

/** Odd encounters, each against a wall of a room of its own, where nobody camps. */
export function addEvents(
  rng: Rng,
  index: ContentIndex,
  ground: Ground,
  secrets: Secrets,
): PlacedEvent[] {
  const { layout, slots, mouth } = ground;
  const { count, kinds } = secrets.events;
  // Quiet rooms first: nobody is in the way there.
  const rooms = rng
    .shuffle(slots.flatMap(({ forced }, i) => (forced ? [] : [i])))
    .sort(
      (a, b) => Number(!!slots[a]!.template.encounters) - Number(!!slots[b]!.template.encounters),
    );
  const out: PlacedEvent[] = [];
  for (const { event: id, ambush } of pickSome(rng, kinds, pickCount(rng, count))) {
    const event = index.events.get(id);
    if (!event) throw new Error(`There is no event called "${id}".`);
    for (const i of rooms) {
      if (out.some((e) => e.room === i)) continue;
      const room = layout.rooms[i]!;
      const middle = cellOf(room.centre.q, room.centre.r);
      const spots = room.cells.filter((c) => {
        const around = cellNeighbors(c);
        return (
          ground.isBare(c) &&
          !mouth.has(c) &&
          c !== middle &&
          around.some((n) => !ground.isFloor(n)) &&
          around.filter((n) => ground.isBare(n)).length >= 2
        );
      });
      const at = rng.shuffle(spots).find((c) => ground.canBlock(c) && ground.put(event.prop, c));
      if (at === undefined) continue;
      out.push({ at, room: i, ...(ambush !== undefined && { ambush }) });
      break;
    }
  }
  return out;
}
