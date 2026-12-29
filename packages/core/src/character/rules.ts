/**
 * The single rules of character building. `validateBuild` (is this build
 * legal?) and the editing API (may this change be made?) both read them, so
 * they always agree and use the same words.
 *
 * Internal to `character/`, but for the few that `index.ts` lets out.
 */
import {
  buildHolder,
  indexContent,
  isCompanionJob,
  type CharacterBuild,
  type Content,
  type Item,
  type ItemInstance,
  type Job,
  type Skill,
} from "@dungeonsurge/content";

/** "a", "a and b", "a, b and c". */
export function listOf(names: readonly string[], joiner: "and" | "or" = "and"): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

/** "1 affix", "2 affixes". */
export const countOf = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;

/** Skill points a character of this level has to spend (D8). */
export function totalPoints(content: Content, level: number): number {
  return level * content.rules.character.pointsPerLevel;
}

/** Skill points a build has spent: the sum of its skill levels (D9). */
export function spentPoints(build: CharacterBuild): number {
  let spent = 0;
  for (const level of Object.values(build.skills)) spent += level;
  return spent;
}

/**
 * Level a character has in a job skill: the points spent on it, or 1 for an
 * innate skill of a job the character holds. 0 = not learned.
 */
export function learnedLevel(content: Content, build: CharacterBuild, skillId: string): number {
  const spent = build.skills[skillId] ?? 0;
  if (spent > 0) return spent;
  const skill = indexContent(content).skills.get(skillId);
  return skill?.innate && skill.job !== undefined && build.jobs.includes(skill.job) ? 1 : 0;
}

/** Ids of the skills the equipped items grant (a shield's block...). */
export function gearSkills(content: Content, equipment: readonly ItemInstance[]): Set<string> {
  const { items } = indexContent(content);
  const granted = new Set<string>();
  for (const instance of equipment) {
    for (const id of items.get(instance.item)?.grantsSkills ?? []) granted.add(id);
  }
  return granted;
}

/**
 * Companions hold one companion job, outside the player's job tree (D22):
 * why `job` is not for this build on that account; null if it is.
 */
export function holderProblem(content: Content, build: CharacterBuild, job: Job): string | null {
  const first = indexContent(content).jobs.get(build.jobs[0] ?? "");
  if (first && isCompanionJob(first) && job.id !== first.id) {
    return `${build.name} is a companion and holds only the ${first.name} job.`;
  }
  if (isCompanionJob(job) && job.id !== first?.id) {
    return `${job.name} is a companion job; ${build.name} is not a companion.`;
  }
  return null;
}

/**
 * Why a character may not hold `job` when the jobs in `earlier` are the ones
 * taken before it; null if it may. Job change quests are ignored in the sandbox.
 */
export function jobProblem(
  content: Content,
  build: CharacterBuild,
  job: Job,
  earlier: readonly string[],
): string | null {
  const { jobs } = indexContent(content);
  const holder = holderProblem(content, build, job);
  if (holder) return holder;
  if (job.parents.length > 0 && !job.parents.some((p) => earlier.includes(p))) {
    const parents = job.parents.map((p) => jobs.get(p)?.name ?? p);
    return `${job.name} can only be taken after ${listOf(parents, "or")}.`;
  }
  if (build.level < job.requirements.level) {
    return `${job.name} needs level ${job.requirements.level}; ${build.name} is level ${build.level}.`;
  }
  return null;
}

/**
 * Why a character may not have points in `skill`, budgets aside: its job,
 * its prerequisites (D10) and, for an evolved skill, its base (D7).
 */
export function skillProblems(content: Content, build: CharacterBuild, skill: Skill): string[] {
  const { jobs, skills, weapons } = indexContent(content);
  const problems: string[] = [];
  const job = skill.job === undefined ? undefined : jobs.get(skill.job);
  const weapon = weapons.get(skill.weapon ?? "");
  if (weapon && !wieldableTypes(content, build).has(weapon.id))
    problems.push(
      `${skill.name} is learned with one type of weapon, ${weapon.name}, which none of ${build.name}'s jobs fights with.`,
    );
  if (!job && !weapon) return [`${skill.name} cannot be learned with skill points.`];
  if (job && skill.innate) {
    return [`${skill.name} comes with the ${job.name} job; no points can be spent on it.`];
  }

  if (job && !build.jobs.includes(job.id)) {
    problems.push(
      `${skill.name} belongs to the ${job.name} job, which ${build.name} does not hold.`,
    );
  }
  for (const pre of skill.prerequisites) {
    const have = learnedLevel(content, build, pre.skill);
    if (have >= pre.level) continue;
    const name = skills.get(pre.skill)?.name ?? pre.skill;
    const has = have > 0 ? `has it at level ${have}` : "has not learned it";
    problems.push(`${skill.name} needs ${name} at level ${pre.level}; ${build.name} ${has}.`);
  }
  if (skill.evolves !== undefined && learnedLevel(content, build, skill.evolves) < 1) {
    const base = skills.get(skill.evolves)?.name ?? skill.evolves;
    problems.push(
      `${skill.name} is the evolved form of ${base}; ${build.name} needs at least one level of ${base} first.`,
    );
  }
  return problems;
}

/** The skill that has replaced `skillId` for this character: its learned evolution (D7), if any. */
export function learnedEvolution(
  content: Content,
  build: CharacterBuild,
  skillId: string,
): Skill | undefined {
  const evolved = indexContent(content).evolvedBy.get(skillId);
  return evolved && learnedLevel(content, build, evolved.id) > 0 ? evolved : undefined;
}

/**
 * Why `skill` may not sit in the loadout (D20), the limit aside: only active
 * skills the character knows (learned, or granted by equipped gear), and not
 * one that a learned evolution has replaced (D7).
 */
export function loadoutProblem(
  content: Content,
  build: CharacterBuild,
  skill: Skill,
): string | null {
  if (skill.kind !== "active") {
    return `${skill.name} is not an active skill: it works without a loadout slot.`;
  }
  const known =
    learnedLevel(content, build, skill.id) > 0 ||
    gearSkills(content, build.equipment).has(skill.id);
  if (!known) return `${build.name} has not learned ${skill.name}.`;
  const evolved = learnedEvolution(content, build, skill.id);
  if (evolved) {
    return `${build.name}'s ${skill.name} has become ${evolved.name}; equip ${evolved.name} instead.`;
  }
  return null;
}

/**
 * Problems with one item on its own (D12, D19): a rarity carries exactly its
 * number of affixes, each one fits a slot the item occupies, none twice.
 */
export function itemProblems(content: Content, instance: ItemInstance): string[] {
  const index = indexContent(content);
  const item = index.items.get(instance.item);
  if (!item) return [`Unknown item "${instance.item}".`];

  const problems: string[] = [];
  const rarity = index.rarities.get(instance.rarity);
  if (!rarity) {
    problems.push(`Unknown rarity "${instance.rarity}".`);
  } else if (instance.affixes.length !== rarity.affixCount) {
    const wanted =
      rarity.affixCount === 0
        ? "no affix"
        : `exactly ${countOf(rarity.affixCount, "affix", "affixes")}`;
    problems.push(
      `${item.name} is ${rarity.name}, so it carries ${wanted}, not ${instance.affixes.length}.`,
    );
  }

  const seen = new Set<string>();
  for (const affixId of instance.affixes) {
    const affix = index.affixes.get(affixId);
    if (!affix) {
      problems.push(`Unknown affix "${affixId}".`);
      continue;
    }
    if (seen.has(affixId)) {
      problems.push(`${item.name} carries the affix "${affix.name}" twice.`);
      continue;
    }
    seen.add(affixId);
    if (!affix.slots.some((slot) => item.occupies.includes(slot))) {
      const slots = affix.slots.map((slot) => index.slots.get(slot)?.name ?? slot);
      problems.push(
        `The affix "${affix.name}" does not fit ${item.name}; it goes on: ${slots.join(", ")}.`,
      );
    }
  }
  return problems;
}

/** The jobs that allow a type of weapon to whoever holds one of them: the player's, or companions'. */
const jobsWielding = (content: Content, build: CharacterBuild, type: string): Job[] => {
  const companion = buildHolder(content, build) === "companion";
  return content.jobs.filter(
    (job) => isCompanionJob(job) === companion && !job.hidden && job.weapons.includes(type),
  );
};

/** Ids of the types of weapon somebody may fight with: those of every job they hold. */
export function wieldableTypes(content: Content, build: CharacterBuild): Set<string> {
  const { jobs } = indexContent(content);
  return new Set(build.jobs.flatMap((id) => jobs.get(id)?.weapons ?? []));
}

/** Why somebody's jobs do not let them fight with an item, in words for the player; null when they do, or when it is no weapon. */
export function wieldProblem(content: Content, build: CharacterBuild, item: Item): string | null {
  const type = item.attack?.type;
  if (type === undefined || wieldableTypes(content, build).has(type)) return null;
  const jobs = jobsWielding(content, build, type).map((job) => job.name);
  return jobs.length > 0
    ? `${build.name} can't fight with the ${item.name}: it takes the ${listOf(jobs, "or")} job.`
    : `${build.name} can't fight with the ${item.name}: none of their jobs can.`;
}

/**
 * Who takes each slot (D11): slot id -> positions in `equipment`, one entry
 * per copy of the slot taken, in the order the items are listed. A two-handed
 * weapon appears under both hands. Unknown items take nothing.
 */
export function slotUse(
  content: Content,
  equipment: readonly ItemInstance[],
): Map<string, number[]> {
  const { items } = indexContent(content);
  const use = new Map<string, number[]>();
  equipment.forEach((instance, position) => {
    for (const slot of items.get(instance.item)?.occupies ?? []) {
      const holders = use.get(slot);
      if (holders) holders.push(position);
      else use.set(slot, [position]);
    }
  });
  return use;
}
