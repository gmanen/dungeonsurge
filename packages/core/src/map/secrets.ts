/**
 * What a dungeon keeps to itself (Guillaume, 28 Dec 2026): rooms behind a wall
 * that has to be noticed or a door that one craft opens, traps, and odd
 * encounters. They are added once the dungeon stands, with dice of their own,
 * and nothing that was there before depends on them: every such room is a dead
 * end behind its door, and there is a way round every trap.
 */
import type { ContentIndex, PuzzleRule, Secrets } from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { pickWeighted } from "../run/weighted.ts";
import { turned } from "../run/puzzles.ts";
import { cellNeighbors, cellOf, cellDistance, hexOfCell, type Cell } from "./cells.ts";
import { roomAt, crowded, type Layout, type Passage, type Slot } from "./layout.ts";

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

/** Hexes a room needs to hold the pieces of a puzzle, how far apart these stand, and how far from the door. */
const PUZZLE_ROOM = 30;
const PIECES_APART = 2;
/** Rooms beyond those a door's signs need, where one of the nearest has no place for a sign. */
const SPARE_ROOMS = 3;
const FROM_DOOR = 3;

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
  const { hidden, locked, puzzles } = secrets;
  const wanted: Array<{ room: string; door: string; puzzle?: string }> = Array.from(
    { length: pickCount(rng, hidden.count) },
    () => ({
      room: pickWeighted(rng, hidden.rooms, (r) => r.weight).room,
      door: pickWeighted(rng, hidden.doors, (d) => d.weight).door,
    }),
  );
  // Those with a puzzle first: they need the most room.
  for (const { puzzle } of pickSome(rng, puzzles.kinds, pickCount(rng, puzzles.count)))
    wanted.unshift({
      room: pickWeighted(rng, puzzles.rooms, (r) => r.weight).room,
      door: index.puzzles.get(puzzle)?.door ?? "",
      puzzle,
    });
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
  for (const { room, door, puzzle } of wanted) {
    const template = index.rooms.get(room);
    if (!template) throw new Error(`There is no room called "${room}".`);
    const slot: Slot = {
      template,
      radius: template.radius.max,
      forced: true,
      path: { main: false, branch: branch + 1 },
    };
    // A few shapes it could have, tried everywhere and drawn when needed: drawing them is what takes long.
    const drawn: Shape[] = [];
    const shape = (i: number) => (drawn[i] ??= shapeOf(roomAt(rng, index, layout, slot)));
    const full = crowded(layout);
    // One such way to a room, where there are enough rooms.
    let order = [...hosts.filter((h) => !used.has(h)), ...hosts.filter((h) => used.has(h))];
    if (puzzle !== undefined) {
      // Somewhere with room for its pieces, and quiet rather than not; never where the party arrives.
      const worse = (h: number) =>
        Number(layout.rooms[h]!.cells.length < PUZZLE_ROOM) * 2 +
        Number(!!slots[h]!.template.encounters);
      order = order.filter((h) => h > 0).sort((a, b) => worse(a) - worse(b));
    }
    const ways: Array<Omit<Way, "from">> = [
      { step: AWAY, lengths: LENGTHS },
      { step: AWAY, lengths: LONGER },
      ...rng.shuffle(ASLANT).map((step) => ({ step, lengths: [...LENGTHS, ...LONGER] })),
    ];
    // Rooms with a landmark last: a way through the back wall may take its place.
    const marked = (h: number) => !!slots[h]!.template.landmark;
    const host = [order.filter((h) => !marked(h)), order.filter(marked)]
      .flatMap((some) => ways.flatMap((way) => some.map((from) => ({ ...way, from }))))
      .find((way) => attach(rng, layout, slots.length, shape, full, way, door, puzzle))?.from;
    if (host === undefined) continue;
    used.add(host);
    slots.push(slot);
    branch++;
  }
}

/** A room not set down yet, its floor counted from its own middle, and where a way may come in. */
interface Shape {
  next: ReturnType<typeof roomAt>;
  floor: readonly Cell[];
  own: ReadonlySet<Cell>;
  doorsteps: Cell[];
}

function shapeOf(next: Shape["next"]): Shape {
  const { cells, kept } = next.at({ q: 0, r: 0 });
  return { next, floor: cells, own: new Set(cells), doorsteps: cells.filter((c) => !kept.has(c)) };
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
  layout: Layout,
  to: number,
  shape: (i: number) => Shape,
  full: ReadonlySet<Cell>,
  { from, step: ahead, lengths }: Way,
  door: string,
  puzzle?: string,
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
      for (let t = 0; t < ROOM_TRIES; t++) {
        const { next, floor, own, doorsteps } = shape(t);
        const steps = doorsteps.filter((c) => !own.has(c - ahead));
        for (const step of rng.shuffle(steps).slice(0, ROOM_TRIES)) {
          // Counted from the shape's own middle, so that a place that can't be costs next to nothing.
          const by = last + ahead - step;
          const isRoom = (c: Cell) => own.has(c - by);
          if (cells.some(isRoom) || floor.some((c) => full.has(c + by))) continue;
          const touching = cellNeighbors(last).filter(isRoom);
          if (touching.length === 0 || touching.length > WIDEST_END) continue;
          if (cells.slice(0, -1).some((c) => cellNeighbors(c).some(isRoom))) continue;
          const room = next.at(hexOfCell(by + cellOf(0, 0)));
          if (room.kept.has(last)) continue;
          layout.addRoom(to, room);
          layout.passages.push({ from, to, door, cells, ...(puzzle !== undefined && { puzzle }) });
          for (const c of cells) layout.owner.set(c, -1);
          return true;
        }
      }
    }
  }
  return false;
}

/** The three straight rows through a hex, in the order `faces` counts in. */
const WAYS = [cellOf(1, 0), cellOf(0, 1), cellOf(-1, 1)].map((c) => c - cellOf(0, 0));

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
  put(prop: string, c: Cell, faces?: number): boolean;
  /** Takes away what was put there last. */
  undo(c: Cell): void;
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
    if (at === undefined) continue;
    if (!ground.put(trap.prop, at, trap.line === undefined ? undefined : longest(ground, at)))
      continue;
    placed.push(at);
  }
}

/** The way (0 to 2: east, and clockwise) in which the floor goes on for longest from here: where a blade runs. */
function longest(ground: Ground, at: Cell): number {
  const long = WAYS.map((step) => {
    let n = 0;
    for (const way of [step, -step]) for (let c = at + way; ground.isFloor(c); c += way) n++;
    return n;
  });
  return long.indexOf(Math.max(...long));
}

/** A puzzle whose pieces stand in the dungeon; its door is still to come. */
export interface SetPuzzle {
  puzzle: string;
  passage: Passage;
  pieces: Cell[];
  answer: number[];
  at: number[];
}

/**
 * The pieces of every door with a puzzle to it, and the answer. A door whose pieces find no place becomes one that is
 * only hidden.
 */
export function addPuzzles(
  rng: Rng,
  index: ContentIndex,
  ground: Ground,
  secrets: Secrets,
): SetPuzzle[] {
  const { layout } = ground;
  const out: SetPuzzle[] = [];
  for (const passage of layout.passages) {
    if (passage.puzzle === undefined) continue;
    // Where its own pieces find no place, those of another may.
    const wanted = passage.puzzle;
    const taken = new Set(layout.passages.map((p) => p.puzzle));
    const others = rng.shuffle(
      secrets.puzzles.kinds.flatMap((k) => (taken.has(k.puzzle) ? [] : [k.puzzle])),
    );
    let found: SetPuzzle | null = null;
    for (const id of [wanted, ...others]) {
      const puzzle = index.puzzles.get(id);
      if (!puzzle) throw new Error(`There is no puzzle called "${id}".`);
      const set =
        puzzle.rule.kind === "dials"
          ? carveSigns(rng, ground, passage, puzzle.rule)
          : setPieces(rng, ground, passage, puzzle.rule);
      if (!set) continue;
      passage.puzzle = id;
      passage.door = puzzle.door;
      found = { puzzle: id, passage, ...set };
      break;
    }
    if (found) out.push(found);
    else {
      delete passage.puzzle;
      passage.door = pickWeighted(rng, secrets.hidden.doors, (d) => d.weight).door;
    }
  }
  return out;
}

type Drawn = Pick<SetPuzzle, "pieces" | "answer" | "at">;

/** Where something can stand in a room so that people walk up to it and past it. */
const roomFor = ({ layout, isBare, mouth }: Ground, room: number, door?: Cell): Cell[] =>
  layout.rooms[room]!.cells.filter(
    (c) =>
      isBare(c) &&
      !mouth.has(c) &&
      (door === undefined || cellDistance(c, door) >= FROM_DOOR) &&
      cellNeighbors(c).filter(isBare).length >= 3,
  );

function setPieces(
  rng: Rng,
  ground: Ground,
  passage: Passage,
  rule: Exclude<PuzzleRule, { kind: "dials" }>,
): Drawn | null {
  const wanted = pickCount(rng, rule.count);
  const free = rng.shuffle(roomFor(ground, passage.from, passage.cells[0]));
  const spots: Cell[] = [];
  for (const c of free) {
    if (spots.length === wanted) break;
    if (spots.every((s) => cellDistance(s, c) >= PIECES_APART) && ground.canBlock(c)) spots.push(c);
  }
  if (spots.length < rule.count.min) return null;
  // From left to right as the player sees them: a row has its neighbours next to each other.
  const across = (c: Cell) => hexOfCell(c).q * 2 + hexOfCell(c).r;
  spots.sort((a, b) => across(a) - across(b) || a - b);
  const kinds =
    rule.kind === "order"
      ? rng.shuffle(rule.pieces).slice(0, spots.length)
      : spots.map(() => rule.piece);
  const n = spots.length;
  let at: number[] = [];
  if (rule.kind === "lights") {
    // Back from all of them burning, so that there is a way there.
    const all = spots.map(() => 1);
    do {
      at = all;
      for (let i = 0; i < n; i++) if (rng.chance(0.5)) at = turned(at, i);
    } while (at.every(Boolean));
  }
  const pieces: Cell[] = [];
  for (const [i, c] of spots.entries())
    if (ground.put(at[i] ? kinds[i]!.lit : kinds[i]!.prop, c)) pieces.push(c);
    else return clear(ground, pieces);
  return { pieces, at, answer: rule.kind === "order" ? rng.shuffle(range(0, n - 1)) : [] };
}

/** There was no place for all of them: none is left standing about. */
function clear(ground: Ground, pieces: readonly Cell[]): null {
  for (const c of [...pieces].reverse()) ground.undo(c);
  return null;
}

/** The stones that give the dials away, each in a room of its own near the door, which nobody finds shut. */
function carveSigns(
  rng: Rng,
  ground: Ground,
  passage: Passage,
  rule: Extract<PuzzleRule, { kind: "dials" }>,
): Drawn | null {
  const { layout, slots } = ground;
  const behind = new Set(layout.passages.map((p) => p.to));
  // As far as one walks: a room behind the next wall may be a long way round.
  const steps = new Map<Cell, number>([[passage.cells[0]!, 0]]);
  for (const [c, n] of steps)
    for (const next of cellNeighbors(c))
      if (!steps.has(next) && ground.isFloor(next)) steps.set(next, n + 1);
  const walks = layout.rooms.map((room) =>
    room.cells.reduce((least, c) => Math.min(least, steps.get(c) ?? Infinity), Infinity),
  );
  const near = slots
    .flatMap(({ template }, i) => (i === passage.from || behind.has(i) || template.boss ? [] : [i]))
    .sort((a, b) => walks[a]! - walks[b]! || a - b)
    .slice(0, rule.dials + SPARE_ROOMS);
  const pieces: Cell[] = [];
  for (const room of near) {
    if (pieces.length === rule.dials) break;
    // On the side of the room one comes in by.
    const free = roomFor(ground, room).sort((a, b) => steps.get(a)! - steps.get(b)! || a - b);
    const at = rng
      .shuffle(free.slice(0, Math.ceil(free.length / 2)))
      .find((c) => ground.put(rule.clue, c));
    if (at !== undefined) pieces.push(at);
  }
  if (pieces.length < rule.dials) return clear(ground, pieces);
  const signs = rule.signs.length;
  const answer = pieces.map(() => rng.int(0, signs - 1));
  // None of them is right by chance.
  return { pieces, answer, at: answer.map((a) => (a + rng.int(1, signs - 1)) % signs) };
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
