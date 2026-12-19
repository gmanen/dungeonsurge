/**
 * The run's public functions (second design: one contiguous dungeon in real
 * time). FOUNDATION STUBS: the signatures and doc comments are the contract
 * between the map work (map/), the run rules (this folder) and the client.
 * Keep the signatures; fill the bodies in their own files and re-export.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import type { Hex } from "../hex.ts";
import type { Rng } from "../rng.ts";
import type {
  DungeonMap,
  HexKey,
  MonsterGroup,
  RunCommand,
  RunInput,
  RunResult,
  RunState,
  RunStep,
  RunSummary,
} from "./types.ts";

const todo = (name: string): never => {
  throw new Error(`${name} is not built yet`);
};

// ---------------------------------------------------------------------------
// Map (map work): generation, sight and light. Pure geometry on world hexes.

/**
 * The map functions live in ../map (see docs/architecture.md, "Dungeon map").
 *
 * generateDungeon(content, territory, rng): a territory's dungeon for one
 * run: the main path of `path.legs` legs, each heading one compass way (never
 * straight back) for `roomsPerLeg` rooms, corridors between consecutive rooms
 * (1 to 2 hexes wide, may bend), side paths of `branches`, a few loops, the
 * entrance template first, forced rooms placed by rule (farthest = end of the
 * main path; middle; near; branch = end of a side path), filler by weight.
 * Rooms are blobs of their template's radius. Props from the biome (never
 * blocking a doorway or cutting the map), chests, camps and lights; monster
 * groups from each room's encounter, placed near the room's middle keeping
 * the encounter's layout where they fit. Every floor hex is reachable from
 * `start` without crossing a blocking prop.
 *
 * isWalkable(content, map, hex): floor, no blocking prop (cached per map).
 * seesHex(content, map, from, to): line of sight; rock and sight-blocking
 * props stop it (same rule as combat).
 * litHexes(content, state): within `explore.torchRadius` of a standing party
 * member (torches), or within a light prop's radius and in its line of sight.
 * visibleHexes(content, state): what the party sees now (the player sees
 * nothing else, Guillaume): hexes in a standing member's line of sight within
 * `explore.sightRange` that are lit, plus every hex next to a member. Walls
 * (rock next to a visible floor hex) count as seen.
 */
export {
  generateDungeon,
  isWalkable,
  seesHex,
  litHexes,
  visibleHexes,
  memberHexes,
  mapBounds,
  roomAt,
  corridorHexes,
  wallHexes,
  propAt,
  walkPath,
  type MapBounds,
} from "../map/index.ts";

// ---------------------------------------------------------------------------
// Run rules (run work).

/** A new run: the dungeon generated from the seed, the party at the start, full HP, the territory's supplies. */
export function createRun(
  _content: Content,
  _options: { territory: string; party: readonly CharacterBuild[]; seed: number },
): RunState {
  return todo("createRun");
}

/**
 * Time passes by `rules.action.tickSeconds`. Exploring: the leader walks
 * (`input.move`, else towards `goal`), companions follow within
 * `explore.followDistance` along the way, sight updates `explored` and rooms,
 * companions sometimes do something with a prop of their interests in sight
 * (`ambient`), and an asleep group that sees a standing member within
 * `explore.monsterSight` starts a fight there (every asleep group with a
 * monster at home within `explore.fightRadius` of the centre joins). In a
 * fight: one `stepAction` with `input.fight`; the fight ends when its
 * monsters are all down (won: loot, XP, the downed stand up), the leader is
 * down (wiped, D25), or the party got away (escaped: no fighting monster saw
 * a standing member for `explore.escapeSeconds`, or the leader stands on the
 * arena's edge; the monsters go home healed, D16 losses apply). Paused fights
 * and finished runs come back unchanged.
 */
export function stepRun(
  _content: Content,
  _state: RunState,
  _input: RunInput,
  _options?: { autoLeader?: boolean },
): RunStep {
  return todo("stepRun");
}

/** Out-of-combat actions. Pure; an illegal command changes nothing and says why in a sentence. */
export function applyRunCommand(
  _content: Content,
  _state: RunState,
  _command: RunCommand,
): RunResult {
  return todo("applyRunCommand");
}

/** A fight hex as a world hex, and back. */
export function toWorld(_state: RunState, _fightHex: Hex): Hex {
  return todo("toWorld");
}
export function toFight(_state: RunState, _worldHex: Hex): Hex {
  return todo("toFight");
}

/** A party member's max HP with its current build. */
export { memberMaxHp } from "./party.ts";

/** What the run brings home (all of it once extracted, the XP only once wiped). */
export function runSummary(_content: Content, _state: RunState): RunSummary {
  return todo("runSummary");
}
