/**
 * The run's public functions (second design: one contiguous dungeon in real
 * time): the contract between the map (map/), the run rules (this folder)
 * and the client.
 */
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
  type MapBounds,
} from "../map/index.ts";

// ---------------------------------------------------------------------------
// Run rules (run work): the bodies are in their own files.

/**
 * createRun: a new run, the dungeon generated from the seed, the party at the
 * start, full HP, the territory's supplies.
 *
 * stepRun: time passes by `combat.tickSeconds`, or `ticks` of them.
 * Exploring: the leader walks (`input.move`, else towards `goal`), companions
 * follow within `explore.followDistance` along the way, sight updates
 * `explored` and rooms, companions sometimes do something with a prop of
 * their interests in sight (`ambient`), and an asleep group that sees a
 * standing member within `explore.monsterSight` starts a fight there. In a
 * fight: `stepCombat` with `input.fight`; asleep groups that see a member
 * join in. The fight ends when its monsters are all down (won: loot, XP, the
 * downed stand up), the leader is down (wiped, D25), or the party got away
 * (escaped: no fighting monster saw a standing member for
 * `explore.escapeSeconds`, or the leader is `explore.escapeDistance` from all
 * of them for `explore.escapeAwaySeconds`; the monsters go home healed, D16 losses apply). A finished run
 * comes back unchanged.
 *
 * applyRunCommand: out-of-combat actions. Pure; an illegal command changes
 * nothing and says why in a sentence.
 *
 * runSummary: what the run brings home (all of it once extracted, the XP
 * only once wiped).
 */
export { createRun, startRun } from "./create.ts";
export { stepRun, type StepOptions } from "./step.ts";
export { applyRunCommand } from "./commands.ts";
export { runSummary } from "./summary.ts";

/** A party member's max HP with its current build. */
export { memberMaxHp } from "./party.ts";
