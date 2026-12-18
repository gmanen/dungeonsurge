/**
 * Generating a run's rooms from a territory (GDD 6.5): a tree of rooms on a
 * grid, a few extra doors, the entrance template at the start, forced rooms
 * placed by rule and the rest drawn from the filler by weight.
 */
import { indexContent, type Content, type Territory } from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import type { Cell, Room, RoomId } from "./types.ts";

const cellKey = (cell: Cell): string => `${cell.x},${cell.y}`;
const STEPS: readonly Cell[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const around = (cell: Cell): Cell[] => STEPS.map((d) => ({ x: cell.x + d.x, y: cell.y + d.y }));

/** Picks one entry by weight. Entries with no weight are never picked. */
export function pickWeighted<T>(rng: Rng, entries: readonly T[], weight: (entry: T) => number): T {
  const total = entries.reduce((sum, e) => sum + Math.max(0, weight(e)), 0);
  if (total <= 0) throw new RangeError("nothing to pick: every weight is 0");
  let roll = rng.next() * total;
  for (const entry of entries) {
    const w = Math.max(0, weight(entry));
    if (w <= 0) continue;
    if (roll < w) return entry;
    roll -= w;
  }
  // Rounding: the last entry that has a weight.
  return [...entries].reverse().find((e) => weight(e) > 0) as T;
}

/** Doors from `start` to every room it can reach (breadth first). */
export function doorDistances(
  rooms: Readonly<Record<RoomId, Pick<Room, "links">>>,
  start: RoomId,
): Map<RoomId, number> {
  const distance = new Map<RoomId, number>([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i] as RoomId;
    const d = distance.get(id) as number;
    for (const next of rooms[id]?.links ?? []) {
      if (distance.has(next)) continue;
      distance.set(next, d + 1);
      queue.push(next);
    }
  }
  return distance;
}

/**
 * The rooms of a new run, in id order ("r0" is the entrance). Every random
 * choice comes from `rng`, so the same seed gives the same layout.
 *
 * - Count: an integer in `territory.rooms` [min, max].
 * - Layout: each new room opens off a random room that still has a free grid
 *   cell next to it, so the rooms form a tree and all are reachable.
 * - Extra doors: `branching` times the room count, rounded, each between two
 *   rooms that sit side by side on the grid and are not linked yet (fewer if
 *   the grid has no such pair). Done before placing, so distances are final.
 * - Forced rooms, in the territory's order: `farthest` takes a room at the
 *   largest door distance from the entrance, `middle` the room closest to
 *   half of that, `near` a room next to the entrance (else the closest free).
 * - Filler: every other room is drawn by weight.
 * - Contents: an encounter picked from the template's pool, a chest rolled
 *   with its chance.
 */
export function generateRooms(
  content: Content,
  territory: Territory,
  rng: Rng,
): Record<RoomId, Room> {
  const index = indexContent(content);
  const count = rng.int(territory.rooms.min, Math.max(territory.rooms.min, territory.rooms.max));
  const forced = territory.forced;
  if (count < forced.length + 1) {
    throw new Error(`"${territory.id}" needs at least ${forced.length + 1} rooms`);
  }

  // Layout: a tree on the grid.
  const cells: Cell[] = [{ x: 0, y: 0 }];
  const links: Array<Set<number>> = [new Set()];
  const taken = new Map<string, number>([[cellKey({ x: 0, y: 0 }), 0]]);
  while (cells.length < count) {
    const open = cells
      .map((cell, i) => ({ i, free: around(cell).filter((c) => !taken.has(cellKey(c))) }))
      .filter((o) => o.free.length > 0);
    const from = rng.pick(open);
    const cell = rng.pick(from.free);
    const id = cells.length;
    cells.push(cell);
    links.push(new Set([from.i]));
    links[from.i]?.add(id);
    taken.set(cellKey(cell), id);
  }

  // Extra doors between neighbours on the grid.
  const pairs: Array<[number, number]> = [];
  cells.forEach((cell, a) => {
    for (const c of around(cell)) {
      const b = taken.get(cellKey(c));
      if (b !== undefined && a < b && !links[a]?.has(b)) pairs.push([a, b]);
    }
  });
  const extra = Math.min(pairs.length, Math.round(territory.branching * count));
  for (const [a, b] of rng.shuffle(pairs).slice(0, extra)) {
    links[a]?.add(b);
    links[b]?.add(a);
  }

  const ids = cells.map((_, i) => `r${i}`);
  const linked: Record<RoomId, Pick<Room, "links">> = {};
  ids.forEach((id, i) => {
    linked[id] = { links: [...(links[i] ?? [])].sort((x, y) => x - y).map((j) => `r${j}`) };
  });
  const distance = doorDistances(linked, "r0");

  // Templates: entrance, forced rooms, filler.
  const templates: Array<{ template: string; forced: boolean } | undefined> = [];
  templates[0] = { template: territory.entrance, forced: false };
  const free = () => ids.map((_, i) => i).filter((i) => templates[i] === undefined);
  const dist = (i: number) => distance.get(`r${i}`) ?? 0;
  for (const { room, place } of forced) {
    const candidates = free();
    let target: number;
    if (place === "farthest") target = Math.max(...candidates.map(dist));
    else if (place === "near") target = 1;
    else target = Math.round(Math.max(...ids.map((_, i) => dist(i))) / 2);
    const best = Math.min(...candidates.map((i) => Math.abs(dist(i) - target)));
    const chosen = rng.pick(candidates.filter((i) => Math.abs(dist(i) - target) === best));
    templates[chosen] = { template: room, forced: true };
  }
  for (const i of free()) {
    templates[i] = {
      template: pickWeighted(rng, territory.filler, (f) => f.weight).room,
      forced: false,
    };
  }

  const rooms: Record<RoomId, Room> = {};
  ids.forEach((id, i) => {
    const { template, forced: isForced } = templates[i] as { template: string; forced: boolean };
    const data = index.rooms.get(template);
    if (!data) throw new Error(`unknown room template "${template}"`);
    const room: Room = {
      id,
      template,
      cell: cells[i] as Cell,
      links: linked[id]?.links ?? [],
      cleared: data.encounters === undefined,
      seen: false,
      visited: false,
      surveyed: false,
      forced: isForced,
    };
    if (data.encounters) room.encounter = rng.pick(data.encounters);
    if (data.chest && rng.chance(data.chest.chance)) room.chest = { opened: false };
    rooms[id] = room;
  });

  const entrance = rooms.r0 as Room;
  entrance.visited = true;
  entrance.seen = true;
  for (const id of entrance.links) (rooms[id] as Room).seen = true;
  return rooms;
}
