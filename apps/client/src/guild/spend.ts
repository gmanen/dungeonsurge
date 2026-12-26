/**
 * Skill points as the adventurer card shows them: which skills one can learn,
 * what the next level of each brings, and one point given or taken back. The
 * rules are the core's (`character/edit.ts`), the same as on the setup screen.
 */
import type { CharacterBuild, Content, Skill } from "@dungeonsurge/content";
import {
  loadoutOptions,
  pointsSummary,
  skillOptions,
  withLoadoutSkill,
  withSkillPoint,
  type BuildEdit,
} from "@dungeonsurge/core";
import { skillFacts } from "../skillText.ts";

export interface SkillRow {
  skill: Skill;
  level: number;
  maxLevel: number;
  /** What the next point brings: for a new skill what it is, then only what changes. */
  brings: string;
  /** Why no point can be given, or taken back; null when it can. */
  addBlocker: string | null;
  removeBlocker: string | null;
}

export const pointsLeft = (content: Content, build: CharacterBuild): number =>
  Math.max(0, pointsSummary(content, build).left);

/** The skills of somebody's jobs. One that does nothing yet is left out, unless a point is in it. */
export function skillRows(content: Content, build: CharacterBuild): SkillRow[] {
  const facts = (id: string, level: number): string[] =>
    skillFacts(content, { skills: { ...build.skills, [id]: level } }, id);
  return skillOptions(content, build)
    .filter(({ skill, level }) => level > 0 || facts(skill.id, 1).length > 0)
    .map(({ skill, level, maxLevel, addBlocker, removeBlocker }) => {
      const now = new Set(facts(skill.id, level));
      const more = facts(skill.id, level + 1).filter((fact) => !now.has(fact));
      const brings =
        level === 0
          ? skill.description
          : level >= maxLevel
            ? "Learned as far as it goes."
            : `Next level: ${more.join(" ") || skill.description}`;
      return { skill, level, maxLevel, brings, addBlocker, removeBlocker };
    });
}

/** One point given to a skill or taken back. A new active skill can be used at once, where there is room for it. */
export function spendPoint(
  content: Content,
  build: CharacterBuild,
  skill: string,
  change: 1 | -1,
): BuildEdit {
  const edit = withSkillPoint(content, build, skill, change);
  if (!edit.ok || change < 0 || (build.skills[skill] ?? 0) > 0) return edit;
  const ready = loadoutOptions(content, edit.build).some((o) => o.skill.id === skill && o.canEquip);
  return ready ? withLoadoutSkill(content, edit.build, skill) : edit;
}
