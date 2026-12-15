import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { buildUnitSpec } from "../character/build.ts";
import type { CombatSetup } from "../combat/types.ts";
import { monsterUnitSpec } from "./monster.ts";

/**
 * Lays out a fight from an encounter in the data and a party of builds.
 * Party members take the encounter's player starts in order.
 */
export function encounterSetup(
  content: Content,
  options: { encounter: string; party: readonly CharacterBuild[]; seed: number },
): CombatSetup {
  const encounter = indexContent(content).encounters.get(options.encounter);
  if (!encounter) throw new Error(`unknown encounter "${options.encounter}"`);
  if (options.party.length > encounter.playerStarts.length) {
    throw new Error(`"${encounter.id}" has room for ${encounter.playerStarts.length} characters`);
  }
  return {
    seed: options.seed,
    arenaRadius: encounter.arenaRadius,
    blocked: encounter.blocked,
    units: [
      ...options.party.map((build, i) => ({
        spec: buildUnitSpec(content, build),
        team: "players" as const,
        position: encounter.playerStarts[i] as { q: number; r: number },
      })),
      ...encounter.monsters.map((m) => ({
        spec: monsterUnitSpec(content, m.monster, m.elite),
        team: "monsters" as const,
        position: m.position,
      })),
    ],
  };
}

/** The preset builds of a party from the data, in order. */
export function partyBuilds(content: Content, partyId: string): CharacterBuild[] {
  const index = indexContent(content);
  const party = index.parties.get(partyId);
  if (!party) throw new Error(`unknown party "${partyId}"`);
  return party.members.map((id) => {
    const build = index.presets.get(id);
    if (!build) throw new Error(`unknown preset "${id}"`);
    return build;
  });
}
