import { indexContent, type Content, type EliteSpec } from "@dungeonsurge/content";
import { passivesOf } from "../combat/context.ts";
import { maxHp } from "../combat/formulas.ts";
import type { UnitSpec } from "../combat/types.ts";

/** Tag every elite carries, so the client and reports can tell them apart (D14: a visual mark). */
export const ELITE_TAG = "elite";

/**
 * The fight-ready unit of a monster from the data. With `elite`, the monster
 * gets its own name, extra skills, the "elite" tag and the bonuses in
 * `rules.elite` (D14).
 */
export function monsterUnitSpec(content: Content, monsterId: string, elite?: EliteSpec): UnitSpec {
  const index = indexContent(content);
  const monster = index.monsters.get(monsterId);
  if (!monster) throw new Error(`unknown monster "${monsterId}"`);

  const { statBonus, levelBonus } = content.rules.elite;
  const known = [...new Set([...monster.skills, ...(elite?.extraSkills ?? [])])];
  const skills = Object.fromEntries(known.map((id) => [id, 1]));
  const passives = passivesOf(content, skills);
  const level = monster.level + (elite ? levelBonus : 0);
  const stats = Object.fromEntries(
    Object.entries(monster.stats).map(([id, value]) => [id, value + (elite ? statBonus : 0)]),
  );
  const { move, damage, stat } = monster.attack;
  const boss = elite?.boss ?? monster.boss;
  const called = known.flatMap((id) => index.skills.get(id)?.move?.calls?.monster ?? []);
  return {
    name: elite?.name ?? monster.name,
    kind: "monster",
    sourceId: monster.id,
    level,
    stats,
    maxHp: Math.round(
      maxHp(content, stats, level, passives) * monster.toughness * (elite?.toughness ?? 1),
    ),
    armor: monster.armor ?? 0,
    speed: monster.speed,
    attack: { damage, stat, reach: 0 },
    chain: [move],
    strike: move,
    skills,
    loadout: known.filter((id) => index.skills.get(id)?.kind === "active"),
    passives,
    onHit: [],
    ...(boss && { boss }),
    ...(called.length > 0 && {
      brood: Object.fromEntries(called.map((id) => [id, monsterUnitSpec(content, id)])),
    }),
    tags: [...monster.tags, ...(elite ? [ELITE_TAG] : [])],
  };
}
