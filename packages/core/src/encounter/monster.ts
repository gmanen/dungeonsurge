import { indexContent, type Content, type EliteSpec } from "@dungeonsurge/content";
import type { UnitSpec } from "../combat/types.ts";

/** Tag every elite carries, so the client and reports can tell them apart (D14: a visual mark). */
export const ELITE_TAG = "elite";

/**
 * The fight-ready unit of a monster from the data. With `elite`, the monster
 * gets its own name, extra skills, the "elite" tag and the bonuses in
 * `rules.elite` (D14).
 */
export function monsterUnitSpec(content: Content, monsterId: string, elite?: EliteSpec): UnitSpec {
  const monster = indexContent(content).monsters.get(monsterId);
  if (!monster) throw new Error(`unknown monster "${monsterId}"`);

  const { statBonus, levelBonus } = content.rules.elite;
  const skillIds = [...monster.skills, ...(elite?.extraSkills ?? [])];
  return {
    name: elite?.name ?? monster.name,
    kind: "monster",
    sourceId: monster.id,
    level: monster.level + (elite ? levelBonus : 0),
    stats: Object.fromEntries(
      Object.entries(monster.stats).map(([id, value]) => [id, value + (elite ? statBonus : 0)]),
    ),
    armor: monster.armor ?? 0,
    attack: { ...monster.attack },
    skills: Object.fromEntries(skillIds.map((id) => [id, 1])),
    loadout: [...new Set(skillIds)],
    onHit: [],
    ai: monster.ai,
    ...(monster.actionPoints !== undefined ? { actionPoints: monster.actionPoints } : {}),
    tags: [...monster.tags, ...(elite ? [ELITE_TAG] : [])],
  };
}
