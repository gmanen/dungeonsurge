/**
 * From a character build (jobs, skill points, loadout, gear) to a fight-ready
 * unit, and from monster data to the same.
 *
 * BASELINE: `buildUnitSpec` derives the unit correctly for a legal build, and
 * `validateBuild` only checks the basics. Still to do: the full legality
 * rules (points budget D8, prerequisites and max levels D10, job requirements,
 * evolutions D7, slot occupancy D11, affix count and slots D12/D19).
 */
import {
  indexContent,
  jobStatBonuses,
  type Attack,
  type CharacterBuild,
  type Content,
  type OnHitEffect,
} from "@dungeonsurge/content";
import type { UnitSpec } from "../combat/types.ts";

/** Points a build has spent in each job: the sum of the levels of that job's skills (D9). */
export function jobPoints(content: Content, build: CharacterBuild): Record<string, number> {
  const { skills } = indexContent(content);
  const out: Record<string, number> = {};
  for (const [skillId, level] of Object.entries(build.skills)) {
    const job = skills.get(skillId)?.job;
    if (job !== undefined) out[job] = (out[job] ?? 0) + level;
  }
  return out;
}

/** Problems with a build, in words for the player. Empty when the build is legal. */
export function validateBuild(content: Content, build: CharacterBuild): string[] {
  const index = indexContent(content);
  const issues: string[] = [];

  if (build.loadout.length > content.rules.loadoutLimit) {
    issues.push(
      `${build.name} equips ${build.loadout.length} active skills; the limit is ${content.rules.loadoutLimit}.`,
    );
  }
  for (const id of build.loadout) {
    const skill = index.skills.get(id);
    if (!skill) issues.push(`Unknown skill "${id}".`);
    else if (skill.kind !== "active") issues.push(`${skill.name} is not an active skill.`);
    else if ((build.skills[id] ?? 0) <= 0)
      issues.push(`${build.name} has not learned ${skill.name}.`);
  }
  return issues;
}

/** Derives the fight-ready unit of a build. Assumes the build is legal (see validateBuild). */
export function buildUnitSpec(content: Content, build: CharacterBuild): UnitSpec {
  const index = indexContent(content);

  const stats: Record<string, number> = {};
  for (const stat of content.stats) stats[stat.id] = content.rules.character.baseStat;
  const addStats = (bonus: Readonly<Record<string, number>> | undefined) => {
    for (const [id, value] of Object.entries(bonus ?? {})) stats[id] = (stats[id] ?? 0) + value;
  };

  for (const [jobId, points] of Object.entries(jobPoints(content, build))) {
    const job = index.jobs.get(jobId);
    if (job) addStats(jobStatBonuses(job, points));
  }

  let armor = 0;
  let attack: Attack = { ...content.rules.combat.unarmed };
  const skills: Record<string, number> = { ...build.skills };
  const onHit: OnHitEffect[] = [];

  for (const instance of build.equipment) {
    const item = index.items.get(instance.item);
    if (!item) continue;
    armor += item.armor ?? 0;
    addStats(item.stats);
    for (const granted of item.grantsSkills ?? [])
      skills[granted] = Math.max(skills[granted] ?? 0, 1);

    const isMainWeapon = item.attack !== undefined && item.occupies.includes("main-hand");
    if (isMainWeapon && item.attack) attack = { ...item.attack };

    for (const affixId of instance.affixes) {
      for (const effect of index.affixes.get(affixId)?.effects ?? []) {
        if (effect.kind === "stat") addStats({ [effect.stat]: effect.value });
        else if (effect.kind === "on-hit") onHit.push(effect);
        else if (effect.kind === "reach" && isMainWeapon) attack.range += effect.value;
      }
    }
  }

  return {
    name: build.name,
    kind: "character",
    sourceId: build.id,
    level: build.level,
    stats,
    armor,
    attack,
    skills,
    loadout: [...build.loadout],
    onHit,
    tags: [...build.jobs],
  };
}

/** The fight-ready unit of a monster from the data. */
export function monsterUnitSpec(content: Content, monsterId: string): UnitSpec {
  const monster = indexContent(content).monsters.get(monsterId);
  if (!monster) throw new Error(`unknown monster "${monsterId}"`);
  return {
    name: monster.name,
    kind: "monster",
    sourceId: monster.id,
    level: monster.level,
    stats: { ...monster.stats },
    armor: monster.armor ?? 0,
    attack: { ...monster.attack },
    skills: Object.fromEntries(monster.skills.map((id) => [id, 1])),
    loadout: [...monster.skills],
    onHit: [],
    ai: monster.ai,
    tags: [...monster.tags],
  };
}
