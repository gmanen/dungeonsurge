/**
 * Skill points as the adventurer card shows them: which skills one can learn,
 * what the next level of each brings, and one point given or taken back. The
 * rules are the core's (`character/edit.ts`), the same as in the workshop.
 */
import {
  buildHolder,
  indexContent,
  type CharacterBuild,
  type Content,
  type Skill,
} from "@dungeonsurge/content";
import {
  loadoutOptions,
  pointsSummary,
  skillOptions,
  withLoadoutSkill,
  withoutLoadoutSkill,
  withSkillPoint,
  type BuildEdit,
} from "@dungeonsurge/core";
import { skillFacts } from "../skillText.ts";

export interface SkillRow {
  skill: Skill;
  level: number;
  maxLevel: number;
  /** What the next point brings: for a new skill what it is, then only what changes, next to what it is now. */
  brings: string;
  /** What has to come first, however many points there are; null when nothing does. */
  needs: string | null;
  /** Why no point can be given, or taken back; null when it can. */
  addBlocker: string | null;
  removeBlocker: string | null;
}

export const pointsLeft = (content: Content, build: CharacterBuild): number =>
  Math.max(0, pointsSummary(content, build).left);

const NUMBER = /\d+(?:\.\d+)?%?/g;

/** What changes from one level to the next: "Heals 34% (now 30%) of max health." */
export function whatChanges(now: readonly string[], next: readonly string[]): string[] {
  const shape = (fact: string): string => fact.replace(NUMBER, "#");
  return next
    .filter((fact) => !now.includes(fact))
    .map((fact) => {
      const before = now.find((old) => shape(old) === shape(fact))?.match(NUMBER);
      let i = 0;
      return fact.replace(NUMBER, (number) => {
        const old = before?.[i++];
        return old === undefined || old === number ? number : `${number} (now ${old})`;
      });
    });
}

/** The skills of somebody's jobs. One that does nothing yet is left out, unless a point is in it. */
export function skillRows(content: Content, build: CharacterBuild): SkillRow[] {
  const facts = (id: string, level: number): string[] =>
    skillFacts(content, { skills: { ...build.skills, [id]: level } }, id);
  const index = indexContent(content);
  // With a point to spare, whatever still stands in the way is not a lack of points.
  const richer = new Map(
    skillOptions(content, { ...build, level: build.level + 1 }).map((o) => [
      o.skill.id,
      o.addBlocker,
    ]),
  );
  return skillOptions(content, build)
    .filter(({ skill, level }) => level > 0 || facts(skill.id, 1).length > 0)
    .map(({ skill, level, maxLevel, addBlocker, removeBlocker }) => {
      const more = whatChanges(facts(skill.id, level), facts(skill.id, level + 1));
      const brings =
        level === 0
          ? skill.description
          : level >= maxLevel
            ? "Learned as far as it goes."
            : `Next level: ${more.join(" ") || skill.description}`;
      const first = skill.prerequisites.find((pre) => (build.skills[pre.skill] ?? 0) < pre.level);
      const needs =
        level >= maxLevel
          ? null
          : first
            ? `Needs ${index.skills.get(first.skill)?.name ?? first.skill} at level ${first.level}.`
            : (richer.get(skill.id) ?? null);
      return { skill, level, maxLevel, brings, needs, addBlocker, removeBlocker };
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

/**
 * Which skills go into a fight, by id, once there is something to choose: more are known than there is room for, or one
 * was left out. Null when all are used anyway, as companions use theirs (D30).
 */
export function skillsInUse(content: Content, build: CharacterBuild): Map<string, boolean> | null {
  if (buildHolder(content, build) === "companion") return null;
  const options = loadoutOptions(content, build);
  if (options.every((o) => o.equipped)) return null;
  return new Map(options.map((o) => [o.skill.id, o.equipped]));
}

/** Takes a skill into fights from now on, or leaves it out. */
export const useSkill = (
  content: Content,
  build: CharacterBuild,
  skill: string,
  use: boolean,
): BuildEdit =>
  use ? withLoadoutSkill(content, build, skill) : withoutLoadoutSkill(content, build, skill);
