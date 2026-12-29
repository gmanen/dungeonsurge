import {
  indexContent,
  partyMembers,
  type CharacterBuild,
  type Content,
  type EncounterMonster,
} from "@dungeonsurge/content";
import { buildUnitSpec } from "../character/build.ts";
import type { CombatSetup, Placement } from "../combat/types.ts";
import { hex, hexesWithin, hexKey, type Hex } from "../hex.ts";
import { hexToWorld } from "../space.ts";
import { monsterUnitSpec } from "./monster.ts";

/**
 * Lays out a fight from an encounter in the data and a party of builds.
 * Party members take the encounter's player starts in order. A build that
 * holds a companion job becomes a companion; any other becomes a leader (D21).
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
  const blocked = new Set(encounter.blocked.map(hexKey));
  const place = (m: EncounterMonster): Placement => ({
    spec: monsterUnitSpec(content, m.monster, m.elite, encounter.recommendedLevel),
    team: "monsters",
    at: hexToWorld(m.position),
  });
  return {
    seed: options.seed,
    floor: hexesWithin(hex(0, 0), encounter.arenaRadius)
      .map(hexKey)
      .filter((key) => !blocked.has(key)),
    units: [
      ...options.party.map((build, i) => ({
        spec: buildUnitSpec(content, build),
        team: "players" as const,
        at: hexToWorld(encounter.playerStarts[i] as Hex),
      })),
      ...encounter.monsters.map(place),
    ],
    waves: (encounter.waves ?? []).map((w) => ({
      when: "hurt" in w ? { hurt: w.hurt, who: 0 } : { standing: w.standing },
      units: w.monsters.map(place),
    })),
  };
}

/** The preset builds of a party from the data: its leader first, then its companions (D21). */
export function partyBuilds(content: Content, partyId: string): CharacterBuild[] {
  const index = indexContent(content);
  const party = index.parties.get(partyId);
  if (!party) throw new Error(`unknown party "${partyId}"`);
  return partyMembers(party).map((id) => {
    const build = index.builds.get(id);
    if (!build) throw new Error(`unknown preset "${id}"`);
    return build;
  });
}
