/**
 * People found in the dungeon (meetings.json): they wait around the camp of
 * their room, nobody goes further without them, and once the talk is over
 * they are members of the party like any other.
 */
import {
  indexContent,
  meetingBuilds,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { isOpen, nearestOpen, type HexKey, type WalkGrid } from "../grid.ts";
import {
  hexAdd,
  hexDistance,
  hexEquals,
  hexFromKey,
  hexKey,
  hexNeighbors,
  type Hex,
} from "../hex.ts";
import { hexToWorld, worldToHex, type Vec } from "../space.ts";
import { walkGrid } from "./paths.ts";
import { newMember } from "./party.ts";
import { copyOf, round, type Ctx } from "./shared.ts";
import type { DungeonMap, MetPerson, Room, RoomId, RunMeeting, RunState } from "./types.ts";

/** Hexes a party around a fire keeps from one another, where there is room. */
const APART = 2;

/** The camp's fire in a room, or its middle. */
export function hearthOf(content: Content, map: DungeonMap, room: Room): Hex {
  const { camp } = indexContent(content).rooms.get(room.template) ?? {};
  return (
    map.props.find((p) => p.prop === camp && room.hexes.includes(hexKey(p.hex)))?.hex ?? room.centre
  );
}

/** Places for so many people around a fire, everybody facing it: those they `want` first, where they are free. */
export function aroundFire(
  grid: WalkGrid,
  fire: Hex,
  count: number,
  fallback: Hex,
  want: ReadonlyArray<Hex | undefined> = [],
): Array<{ pos: Vec; angle: number }> {
  const taken: Hex[] = [];
  const to = hexToWorld(fire);
  return Array.from({ length: count }, (_, i) => {
    const free = (apart: number) =>
      nearestOpen(
        grid,
        fire,
        (h) => hexDistance(h, fire) > 0 && taken.every((t) => hexDistance(t, h) >= apart),
      );
    const own = want[i];
    const spot =
      (own && isOpen(grid, own) && !taken.some((t) => hexEquals(t, own)) ? own : null) ??
      free(APART) ??
      free(1) ??
      fallback;
    taken.push(spot);
    const pos = hexToWorld(spot);
    return { pos, angle: Math.atan2(to.y - pos.y, to.x - pos.x) };
  });
}

/**
 * The meeting of a new run: its people around their fire. Null where the territory has none, and
 * where one of them is in the party already.
 */
export function prepareMeeting(
  content: Content,
  map: DungeonMap,
  id: string | undefined,
  party: readonly CharacterBuild[],
): RunMeeting | null {
  const meeting = id === undefined ? undefined : indexContent(content).meetings.get(id);
  const room = Object.values(map.rooms).find((r) => r.template === meeting?.room);
  if (!meeting || !room) return null;
  if (meeting.members.some((m) => party.some((build) => build.id === m.companion))) return null;
  const builds = meetingBuilds(content, meeting);
  const fire = hearthOf(content, map, room);
  const want = meeting.members.map(({ at }) => at && hexAdd(fire, at));
  const spots = aroundFire(walkGrid(content, map), fire, builds.length, room.centre, want);
  const people = builds.map((build, i): MetPerson => ({ build, ...spots[i]! }));
  return { id: meeting.id, room: room.id, people };
}

const closed = new WeakMap<DungeonMap["floor"], Map<RoomId, ReadonlySet<HexKey>>>();

/** The floor that can only be reached through a room, seen from the entrance. */
function behind(map: DungeonMap, room: RoomId): ReadonlySet<HexKey> {
  const known = closed.get(map.floor) ?? new Map<RoomId, ReadonlySet<HexKey>>();
  closed.set(map.floor, known);
  let past = known.get(room);
  if (!past) {
    const own = new Set(map.rooms[room]?.hexes);
    const floor = new Set(map.floor);
    const reached = new Set([hexKey(map.start)]);
    // Grows while it is walked through.
    for (const key of reached)
      for (const next of hexNeighbors(hexFromKey(key)).map(hexKey))
        if (floor.has(next) && !own.has(next)) reached.add(next);
    past = new Set(map.floor.filter((key) => !reached.has(key) && !own.has(key)));
    known.set(room, past);
  }
  return past;
}

/** Whether somebody waits to be spoken to before the party may go there. */
export const isBarred = (state: Pick<RunState, "map" | "meeting">, hex: Hex): boolean =>
  state.meeting !== null &&
  state.meeting.people.length > 0 &&
  behind(state.map, state.meeting.room).has(hexKey(hex));

/** The people met join the party where they stand, and give what they have to give. */
export function welcome(ctx: Ctx): void {
  const { content, s, rng } = ctx;
  const { meeting } = s;
  if (!meeting) return;
  const { ambientSeconds } = content.rules.run.explore;
  const first = s.party.length;
  const members = meeting.people.map((_, i) => first + i);
  meeting.people.forEach(({ build, pos, angle }, i) => {
    s.party.push({ ...newMember(content, copyOf(build), pos), angle });
    s.ambientAt[first + i] = round(s.time + rng.next() * ambientSeconds);
  });
  s.meeting = { ...meeting, people: [] };
  // Whoever listened has stopped walking.
  s.goal = null;
  ctx.events.push({ type: "joined", members });
}

/** The people to be met in this run have joined. */
export const isTogether = (state: RunState): boolean => state.meeting?.people.length === 0;

/** The leader stands in the room of people who wait to be spoken to. */
export function isWithThem(state: RunState): boolean {
  const { meeting } = state;
  const leader = state.party[0];
  if (!meeting || meeting.people.length === 0 || !leader) return false;
  return (state.map.rooms[meeting.room]?.hexes ?? []).includes(hexKey(worldToHex(leader.pos)));
}
