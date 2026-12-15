/** Shared by the client tests: the real game data and a fight from it. */
import { indexContent, loadContent, type Content } from "@dungeonsurge/content";
import {
  buildUnitSpec,
  createCombat,
  encounterSetup,
  hexEquals,
  partyBuilds,
  type CombatEvent,
  type CombatState,
  type Hex,
  type TeamId,
  type Unit,
} from "@dungeonsurge/core";
import type { Names } from "../src/log.ts";
import type { FightChoice } from "../src/setup/model.ts";

export const content: Content = loadContent();

/** The first encounter and the first party in the data: tests should not depend on which they are. */
export function firstChoice(seed = 7): FightChoice {
  const encounter = content.encounters[0];
  const party = content.parties[0];
  if (!encounter || !party) throw new Error("the data has no encounter or no party");
  return { encounter: encounter.id, party: partyBuilds(content, party.id), seed };
}

export function firstFight(seed = 7): { state: CombatState; events: CombatEvent[] } {
  return createCombat(content, encounterSetup(content, firstChoice(seed)));
}

/**
 * A small fight set up by hand: preset builds placed where a test wants them,
 * on an open arena. The first one listed has the turn: seeds are tried until
 * the initiative roll says so, and `nth` picks a later such seed, for the same
 * fight with other dice.
 */
export function skirmish(
  units: ReadonlyArray<{ preset: string; team: TeamId; at: Hex }>,
  options: { nth?: number; radius?: number } = {},
): CombatState {
  const presets = indexContent(content).presets;
  const specs = units.map(({ preset, team, at }) => {
    const build = presets.get(preset);
    if (!build) throw new Error(`no preset "${preset}" in the data`);
    return { spec: buildUnitSpec(content, build), team, position: at };
  });
  const first = units[0];
  if (!first) throw new Error("a skirmish needs a unit");
  let wanted = options.nth ?? 0;
  for (let seed = 1; seed < 5000; seed++) {
    const { state } = createCombat(content, {
      seed,
      arenaRadius: options.radius ?? 4,
      blocked: [],
      units: specs,
    });
    const acting = state.turn ? state.units[state.turn.unit] : undefined;
    if (acting && hexEquals(acting.position, first.at) && wanted-- === 0) return state;
  }
  throw new Error("the first unit never got the first turn");
}

/** The unit standing on a hex of a fight made by `skirmish`. */
export function unitOn(state: CombatState, at: Hex): Unit {
  const unit = Object.values(state.units).find((u) => hexEquals(u.position, at));
  if (!unit) throw new Error(`nobody at (${at.q}, ${at.r})`);
  return unit;
}

/** Names that are easy to read in assertions: the id in brackets. */
export const plainNames: Names = {
  unit: (id) => `[${id}]`,
  skill: (id) => `<${id}>`,
  status: (id) => `<${id}>`,
  terrain: (id) => `<${id}>`,
  resource: (id) => id,
  unitAt: () => undefined,
  isUnit: (id) => /^[pm]\d+$/.test(id),
};
