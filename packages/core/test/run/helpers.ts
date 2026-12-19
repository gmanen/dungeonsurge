/** Helpers for run tests: hand-made dungeons from ASCII, a party, stepping. */
import { indexContent, type CharacterBuild, type ItemInstance } from "@dungeonsurge/content";
import { hexToWorld, worldToHex } from "../../src/action/space.ts";
import { hex, hexDistance, hexKey, type Hex } from "../../src/hex.ts";
import { startRun } from "../../src/run/create.ts";
import { stepRun } from "../../src/run/step.ts";
import type {
  DungeonMap,
  MonsterGroup,
  Room,
  RunEvent,
  RunInput,
  RunState,
} from "../../src/run/types.ts";
import { content } from "../helpers.ts";

export const TERRITORY = "upper-warrens";

export const item = (id: string, rarity = "common", affixes: string[] = []): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

export { content };

/** The starter party from the data: Brakk (leader), Dorn, Finch and Odo. */
export function starterParty(): CharacterBuild[] {
  const index = indexContent(content);
  const party = index.parties.get("starter");
  if (!party) throw new Error("no starter party");
  return [party.leader, ...party.companions].map((id) => index.presets.get(id) as CharacterBuild);
}

export interface AsciiRoom {
  id: string;
  /** Room template id (rooms.json). */
  template: string;
  /** Marker character at its middle. */
  at: string;
  /** Floor hexes within this many of the middle are the room's (default 2). */
  radius?: number;
  links?: string[];
}

export interface AsciiGroup {
  id: string;
  room: string;
  encounter?: string;
  monsters: Array<{ monster: string; at: string }>;
}

/**
 * A dungeon drawn in text, one character per hex, rows of the hidden hex
 * grid with odd rows shifted half a hex right ("odd-r": row r, column c is
 * hex (c - (r - (r & 1)) / 2, r)). `#` or space: rock. `.`: floor. `@`: the
 * start. Lower-case letters and digits: floor marked for `at` below.
 * Upper-case letters: floor with the prop `props` names for it.
 */
export function asciiMap(
  rows: readonly string[],
  options: {
    rooms: AsciiRoom[];
    props?: Record<string, string>;
    groups?: AsciiGroup[];
    entrance?: string;
    end?: string;
  },
): {
  map: DungeonMap;
  groups: MonsterGroup[];
  at: (mark: string) => Hex;
  all: (mark: string) => Hex[];
} {
  const marks = new Map<string, Hex[]>();
  const floor: string[] = [];
  const props: DungeonMap["props"] = [];
  rows.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === "#" || ch === " ") return;
      const h = hex(c - (r - (r & 1)) / 2, r);
      floor.push(hexKey(h));
      if (ch === ".") return;
      marks.set(ch, [...(marks.get(ch) ?? []), h]);
      const prop = options.props?.[ch];
      if (prop) props.push({ id: `${prop}-${props.length + 1}`, prop, hex: h });
    });
  });
  const all = (mark: string): Hex[] => marks.get(mark) ?? [];
  const at = (mark: string): Hex => {
    const found = all(mark)[0];
    if (!found) throw new Error(`no "${mark}" on the map`);
    return found;
  };
  const claimed = new Set<string>();
  const rooms: Record<string, Room> = {};
  options.rooms.forEach((spec) => {
    const centre = at(spec.at);
    const hexes = floor.filter((key) => {
      if (claimed.has(key)) return false;
      const [q, r] = key.split(",").map(Number);
      return hexDistance(hex(q ?? 0, r ?? 0), centre) <= (spec.radius ?? 2);
    });
    for (const key of hexes) claimed.add(key);
    rooms[spec.id] = {
      id: spec.id,
      template: spec.template,
      centre,
      hexes,
      links: spec.links ?? [],
      path: { main: true, leg: 0 },
      forced: false,
      seen: false,
      visited: false,
      surveyed: false,
    };
  });
  // Links both ways.
  for (const room of Object.values(rooms)) {
    for (const other of room.links) {
      const o = rooms[other];
      if (o && !o.links.includes(room.id)) o.links = [...o.links, room.id];
    }
  }
  const first = options.rooms[0]?.id ?? "";
  const map: DungeonMap = {
    biome: "dungeon",
    floor,
    rooms,
    entrance: options.entrance ?? first,
    start: at("@"),
    props,
    legs: [{ heading: "east", rooms: options.rooms.length }],
    end: options.end ?? options.rooms[options.rooms.length - 1]?.id ?? first,
  };
  const groups: MonsterGroup[] = (options.groups ?? []).map((g) => ({
    id: g.id,
    room: g.room,
    encounter: g.encounter ?? "test",
    monsters: g.monsters.map((m) => ({ monster: m.monster, home: at(m.at), down: false })),
    state: "asleep",
  }));
  return { map, groups, at, all };
}

/** A run on a hand-made map with the starter party (or `party`). */
export function runOn(
  made: { map: DungeonMap; groups: MonsterGroup[] },
  options: { party?: CharacterBuild[]; seed?: number } = {},
): RunState {
  return startRun(content, {
    territory: TERRITORY,
    party: options.party ?? starterParty(),
    seed: options.seed ?? 1,
    map: made.map,
    groups: made.groups,
  });
}

/** Steps the run `seconds` long with the same input (or until the run ends). */
export function play(
  state: RunState,
  seconds: number,
  input: RunInput | ((s: RunState) => RunInput) = {},
  options: { autoLeader?: boolean; until?: (s: RunState, e: RunEvent[]) => boolean } = {},
): { state: RunState; events: RunEvent[] } {
  const dt = content.rules.action.tickSeconds;
  const steps = Math.round(seconds / dt);
  const events: RunEvent[] = [];
  let s = state;
  for (let i = 0; i < steps && s.outcome === null; i++) {
    const step = stepRun(content, s, typeof input === "function" ? input(s) : input, options);
    s = step.state;
    events.push(...step.events);
    if (options.until?.(s, step.events)) break;
  }
  return { state: s, events };
}

/** The hex a member stands on. */
export const hexOf = (state: RunState, member: number): Hex =>
  worldToHex((state.party[member] as RunState["party"][number]).pos);

/** A state with member `i` moved to the middle of `h`. */
export function placed(state: RunState, member: number, h: Hex): RunState {
  return {
    ...state,
    party: state.party.map((m, i) => (i === member ? { ...m, pos: hexToWorld(h) } : m)),
  };
}

/** Freezes a value and everything in it, so that any change to it throws. */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}
