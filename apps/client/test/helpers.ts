/** Shared by the client tests: the real game data and a fight from it. */
import { loadContent, type Content } from "@dungeonsurge/content";
import {
  createCombat,
  encounterSetup,
  partyBuilds,
  type CombatEvent,
  type CombatState,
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
