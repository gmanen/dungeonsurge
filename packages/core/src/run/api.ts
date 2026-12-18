/**
 * The run's public functions. FOUNDATION STUBS: signatures are the contract;
 * bodies are filled in by the run engine work (generate.ts, commands.ts,
 * loot.ts...). Keep the signatures.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import type { CombatSetup, CombatState } from "../combat/types.ts";
import type { FightReport, RoomId, RunCommand, RunResult, RunState, RunSummary } from "./types.ts";

const todo = (name: string): never => {
  throw new Error(`${name} is not built yet`);
};

/**
 * A new run in a territory: rooms generated from the seed (forced rooms
 * placed, the rest drawn from the filler), the party at the entrance with
 * full HP and the territory's supplies. Throws on an unknown territory or an
 * empty party (programming errors, not player errors).
 */
export function createRun(
  _content: Content,
  _options: { territory: string; party: readonly CharacterBuild[]; seed: number },
): RunState {
  return todo("createRun");
}

/** The only way a run advances. Pure; an illegal command changes nothing and says why in a sentence. */
export function applyRunCommand(
  _content: Content,
  _state: RunState,
  _command: RunCommand,
): RunResult {
  return todo("applyRunCommand");
}

/**
 * The fight in progress (`state.fight`), laid out for `createCombat` or
 * `createActionFight`: the room's encounter, the party in order with its
 * current HP (downed members stay out), the fight's seed.
 */
export function roomFightSetup(_content: Content, _state: RunState): CombatSetup {
  return todo("roomFightSetup");
}

/** Reads a finished (or abandoned) fight of `roomFightSetup` back into a report for `endFight` / `flee`. */
export function runFightReport(
  _content: Content,
  _state: RunState,
  _combat: CombatState,
  _seconds: number,
): FightReport {
  return todo("fightReport");
}

/** A party member's max HP with its current build. */
export function memberMaxHp(_content: Content, _build: CharacterBuild): number {
  return todo("memberMaxHp");
}

/** Whether the map may show what a room holds: visited, surveyed, or next to a surveyed room. */
export function roomKnown(_state: RunState, _room: RoomId): boolean {
  return todo("roomKnown");
}

/** What the run brings home (all of it once extracted, the XP only once wiped). */
export function runSummary(_content: Content, _state: RunState): RunSummary {
  return todo("runSummary");
}
