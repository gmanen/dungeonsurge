/**
 * The run's public functions. The rules live in generate.ts (rooms),
 * commands.ts (`applyRunCommand`), fight.ts (between the run and the combat
 * engines), loot.ts and party.ts; this file starts a run and reads it.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { createRng } from "../rng.ts";
import { generateRooms } from "./generate.ts";
import { levelWith, newMember } from "./party.ts";
import type { RoomId, RunState, RunSummary } from "./types.ts";

export { applyRunCommand } from "./commands.ts";
export { roomFightSetup, runFightReport } from "./fight.ts";
export { memberMaxHp } from "./party.ts";

/**
 * A new run in a territory: rooms generated from the seed (forced rooms
 * placed, the rest drawn from the filler), the party at the entrance with
 * full HP and the territory's supplies. Throws on an unknown territory or an
 * empty party (programming errors, not player errors).
 */
export function createRun(
  content: Content,
  options: { territory: string; party: readonly CharacterBuild[]; seed: number },
): RunState {
  const territory = indexContent(content).territories.get(options.territory);
  if (!territory) throw new Error(`unknown territory "${options.territory}"`);
  if (options.party.length === 0) throw new Error("a run needs at least one character");
  const rng = createRng(options.seed);
  const rooms = generateRooms(content, territory, rng);
  const party = (JSON.parse(JSON.stringify(options.party)) as CharacterBuild[]).map((build) =>
    newMember(content, build),
  );
  return {
    version: 1,
    territory: territory.id,
    seed: options.seed,
    rngState: rng.state,
    rooms,
    entrance: "r0",
    at: "r0",
    from: null,
    party,
    pack: { items: [], materials: {}, surveys: 0 },
    supplies: { ...territory.supplies },
    minutes: 0,
    fight: null,
    complete: false,
    outcome: null,
  };
}

/** Whether the map may show what a room holds: visited, surveyed, or next to a surveyed room. */
export function roomKnown(state: RunState, room: RoomId): boolean {
  const r = state.rooms[room];
  if (!r) return false;
  return r.visited || r.surveyed || r.links.some((id) => state.rooms[id]?.surveyed === true);
}

/** What the run brings home (all of it once extracted, the XP only once wiped). */
export function runSummary(content: Content, state: RunState): RunSummary {
  const banked = state.outcome === "extracted";
  const rooms = Object.values(state.rooms);
  return {
    outcome: state.outcome,
    complete: state.complete,
    minutes: state.minutes,
    items: banked ? JSON.parse(JSON.stringify(state.pack.items)) : [],
    materials: banked ? { ...state.pack.materials } : {},
    surveys: banked ? state.pack.surveys : 0,
    party: state.party.map((member) => {
      const { level } = levelWith(content, member.build.level, member.xp);
      return {
        name: member.build.name,
        xp: member.xp,
        levelsGained: level - member.build.level,
        level,
        injuries: member.injuries.map((injury) => ({ ...injury })),
      };
    }),
    roomsVisited: rooms.filter((r) => r.visited).length,
    roomsTotal: rooms.length,
  };
}
