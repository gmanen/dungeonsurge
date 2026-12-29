/**
 * Changing a character build step by step, for the setup screen.
 *
 * Every function is pure and never modifies the build it is given. A change
 * returns `{ ok: true, build }` with a NEW build, or `{ ok: false, error }`
 * with a sentence for the player. Starting from a legal build (`emptyBuild`
 * or a preset), every accepted change gives a legal build again.
 *
 * The `...Options` functions say what is possible right now, so the UI can
 * grey out a button and explain why without trying the change. A `...Blocker`
 * field is null when the action is allowed.
 *
 * Builds share the parts a change did not touch: treat them as read-only.
 */
import {
  buildHolder,
  indexContent,
  isCompanionJob,
  rootJob,
  type Affix,
  type CharacterBuild,
  type Content,
  type Item,
  type ItemInstance,
  type Job,
  type Skill,
  type Slot,
} from "@dungeonsurge/content";
import { jobPoints } from "./build.ts";
import {
  countOf,
  gearSkills,
  holderProblem,
  itemProblems,
  jobProblem,
  learnedEvolution,
  learnedLevel,
  loadoutProblem,
  skillProblems,
  slotUse,
  spentPoints,
  totalPoints,
  wieldableTypes,
  wieldProblem,
} from "./rules.ts";

/** The result of a change: the new build, or why the change is refused, in words for the player. */
export type BuildEdit = { ok: true; build: CharacterBuild } | { ok: false; error: string };

const accept = (build: CharacterBuild): BuildEdit => ({ ok: true, build });
const refuse = (error: string): BuildEdit => ({ ok: false, error });

// ---------------------------------------------------------------------------
// Level and points
// ---------------------------------------------------------------------------

export interface PointsSummary {
  /** Skill points the character has at its level (D8). */
  total: number;
  /** Points spent on skills (D9). */
  spent: number;
  /** `total - spent`. Negative if the build has overspent. */
  left: number;
  /** One entry per job held, in the order the jobs were taken. `max` is null for a job without a cap. */
  perJob: Array<{ job: Job; spent: number; max: number | null }>;
}

/**
 * A new character: its first job only, no points spent, no gear. Level 1
 * unless given. Without `job` it is the player's own character and starts at
 * the root job; with a companion job id it is a companion of that job (D22).
 */
export function emptyBuild(
  content: Content,
  options: { id: string; name: string; level?: number; job?: string },
): CharacterBuild {
  const first =
    options.job === undefined ? rootJob(content) : indexContent(content).jobs.get(options.job);
  if (!first) {
    throw new Error(
      options.job === undefined
        ? "the job list has no starting job"
        : `unknown job "${options.job}"`,
    );
  }
  if (options.job !== undefined && !isCompanionJob(first)) {
    throw new Error(`"${first.id}" is not a companion job: a character starts at the root job`);
  }
  return {
    id: options.id,
    name: options.name,
    level: options.level ?? 1,
    jobs: [first.id],
    skills: {},
    loadout: [],
    equipment: [],
  };
}

/** Sets the character's level. Refused if the points spent or a job held need a higher level. */
export function withLevel(content: Content, build: CharacterBuild, level: number): BuildEdit {
  if (!Number.isInteger(level) || level < 1) {
    return refuse("A character's level is a whole number of at least 1.");
  }
  const { jobs } = indexContent(content);
  for (const jobId of build.jobs) {
    const job = jobs.get(jobId);
    if (job && job.requirements.level > level) {
      return refuse(
        `${job.name} needs level ${job.requirements.level}; drop it before going down to level ${level}.`,
      );
    }
  }
  const total = totalPoints(content, level);
  const spent = spentPoints(build);
  if (spent > total) {
    return refuse(
      `${build.name} has spent ${countOf(spent, "skill point", "skill points")}; a level ${level} character has only ${total}. Take some back first.`,
    );
  }
  return accept({ ...build, level });
}

/** Skill points of a build: total for its level, spent, left, and spent per job against each job's cap. */
export function pointsSummary(content: Content, build: CharacterBuild): PointsSummary {
  const { jobs } = indexContent(content);
  const inJob = jobPoints(content, build);
  const total = totalPoints(content, build.level);
  const spent = spentPoints(build);
  return {
    total,
    spent,
    left: total - spent,
    perJob: build.jobs.flatMap((jobId) => {
      const job = jobs.get(jobId);
      return job ? [{ job, spent: inJob[jobId] ?? 0, max: job.maxPoints ?? null }] : [];
    }),
  };
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

export interface JobOption {
  job: Job;
  held: boolean;
  canTake: boolean;
  /** Why the job cannot be taken; null when it can. */
  takeBlocker: string | null;
  canDrop: boolean;
  /** Why the job cannot be dropped; null when it can. */
  dropBlocker: string | null;
}

function takeJobBlocker(content: Content, build: CharacterBuild, job: Job): string | null {
  if (build.jobs.includes(job.id)) return `${build.name} already holds ${job.name}.`;
  const holder = holderProblem(content, build, job);
  if (holder) return holder;
  if (job.parents.length === 0) return `${job.name} is where every character starts.`;
  return jobProblem(content, build, job, build.jobs);
}

function dropJobBlocker(content: Content, build: CharacterBuild, job: Job): string | null {
  const { jobs, skills } = indexContent(content);
  if (!build.jobs.includes(job.id)) return `${build.name} does not hold ${job.name}.`;
  if (isCompanionJob(job)) return `${build.name} is a ${job.name}; a companion keeps its job.`;
  if (job.parents.length === 0) return `Every character keeps ${job.name}, the starting job.`;

  // A later job that would be left without any of its parents.
  for (const [position, otherId] of build.jobs.entries()) {
    const other = jobs.get(otherId);
    if (!other || !other.parents.includes(job.id)) continue;
    const earlier = build.jobs.slice(0, position).filter((id) => id !== job.id);
    if (!other.parents.some((p) => earlier.includes(p))) {
      return `${other.name} builds on ${job.name}; drop ${other.name} first.`;
    }
  }
  // A weapon in hand that only this job allows.
  const others = wieldableTypes(content, {
    ...build,
    jobs: build.jobs.filter((j) => j !== job.id),
  });
  for (const { item: id } of build.equipment) {
    const item = indexContent(content).items.get(id);
    if (item?.attack && job.weapons.includes(item.attack.type) && !others.has(item.attack.type))
      return `Only ${job.name} lets ${build.name} fight with the ${item.name}; put it away first.`;
  }
  // An evolved skill of another job that stands on one of this job's skills (D7).
  for (const skillId of Object.keys(build.skills)) {
    const evolved = skills.get(skillId);
    const base = evolved?.evolves === undefined ? undefined : skills.get(evolved.evolves);
    if (evolved && base?.job === job.id && evolved.job !== job.id) {
      return `${evolved.name} is the evolved form of ${base.name}, a ${job.name} skill; take the points out of ${evolved.name} first.`;
    }
  }
  return null;
}

/**
 * Every job this kind of character can hold (hidden ones only once held):
 * whether it is held, can be taken or dropped, and why not. The player's
 * character sees the job tree; a companion sees the companion jobs, of which
 * it keeps the one it has (D22).
 */
export function jobOptions(content: Content, build: CharacterBuild): JobOption[] {
  const companion = buildHolder(content, build) === "companion";
  return content.jobs
    .filter((job) => isCompanionJob(job) === companion)
    .filter((job) => !job.hidden || build.jobs.includes(job.id))
    .map((job) => {
      const takeBlocker = takeJobBlocker(content, build, job);
      const dropBlocker = dropJobBlocker(content, build, job);
      return {
        job,
        held: build.jobs.includes(job.id),
        canTake: takeBlocker === null,
        takeBlocker,
        canDrop: dropBlocker === null,
        dropBlocker,
      };
    });
}

/** Takes a job: one of its parents must be held and the level requirement met. Quests are ignored in the sandbox. */
export function withJob(content: Content, build: CharacterBuild, jobId: string): BuildEdit {
  const job = indexContent(content).jobs.get(jobId);
  if (!job) return refuse(`Unknown job "${jobId}".`);
  const blocker = takeJobBlocker(content, build, job);
  if (blocker) return refuse(blocker);
  return accept({ ...build, jobs: [...build.jobs, job.id] });
}

/** Drops a job and gives back the points spent on its skills, and on weapons none of the other jobs fights with. Refused for the starting job or while a later job builds on it. */
export function withoutJob(content: Content, build: CharacterBuild, jobId: string): BuildEdit {
  const { jobs, skills } = indexContent(content);
  const job = jobs.get(jobId);
  if (!job) return refuse(`Unknown job "${jobId}".`);
  const blocker = dropJobBlocker(content, build, job);
  if (blocker) return refuse(blocker);
  const jobsLeft = build.jobs.filter((id) => id !== job.id);
  const weapons = wieldableTypes(content, { ...build, jobs: jobsLeft });
  const kept = Object.entries(build.skills).filter(([id]) => {
    const skill = skills.get(id);
    return skill?.weapon === undefined ? skill?.job !== job.id : weapons.has(skill.weapon);
  });
  let loadout = build.loadout;
  for (const id of build.loadout) {
    const skill = skills.get(id);
    if (skill?.job === job.id) loadout = loadoutWithout(content, loadout, skill);
  }
  return accept(
    withKnownLoadout(content, {
      ...build,
      jobs: jobsLeft,
      skills: Object.fromEntries(kept),
      loadout,
    }),
  );
}

// ---------------------------------------------------------------------------
// Skill points
// ---------------------------------------------------------------------------

export interface SkillOption {
  skill: Skill;
  /** Points spent on the skill; 1 for an innate skill of a job held; 0 = not learned. */
  level: number;
  maxLevel: number;
  canAdd: boolean;
  /** Why a point cannot be added; null when it can. */
  addBlocker: string | null;
  canRemove: boolean;
  /** Why a point cannot be taken back; null when it can. */
  removeBlocker: string | null;
}

function addPointBlocker(content: Content, build: CharacterBuild, skill: Skill): string | null {
  const problem = skillProblems(content, build, skill)[0];
  if (problem) return problem;

  const level = build.skills[skill.id] ?? 0;
  if (level >= skill.maxLevel) {
    return `${skill.name} is already at its highest level (${skill.maxLevel}).`;
  }
  const job = skill.job === undefined ? undefined : indexContent(content).jobs.get(skill.job);
  const inJob = job ? (jobPoints(content, build)[job.id] ?? 0) : 0;
  if (job?.maxPoints !== undefined && inJob >= job.maxPoints) {
    return `${job.name} already has ${job.maxPoints} points, the most that job takes.`;
  }
  const total = totalPoints(content, build.level);
  if (spentPoints(build) >= total) {
    return `${build.name} has no skill points left: a level ${build.level} character has ${total}.`;
  }
  return null;
}

function removePointBlocker(content: Content, build: CharacterBuild, skill: Skill): string | null {
  const { skills, jobs } = indexContent(content);
  const level = build.skills[skill.id] ?? 0;
  if (level <= 0) {
    const job = skill.job === undefined ? undefined : jobs.get(skill.job);
    return skill.innate && job && build.jobs.includes(job.id)
      ? `${skill.name} comes with the ${job.name} job; it holds no points.`
      : `${build.name} has no points in ${skill.name}.`;
  }
  for (const otherId of Object.keys(build.skills)) {
    const other = skills.get(otherId);
    const needs = other?.prerequisites.find((pre) => pre.skill === skill.id);
    if (other && needs && needs.level > level - 1) {
      return `${other.name} needs ${skill.name} at level ${needs.level}; take the points out of ${other.name} first.`;
    }
  }
  const evolved = learnedEvolution(content, build, skill.id);
  if (evolved && level - 1 < 1) {
    return `${evolved.name} is the evolved form of ${skill.name}; take the points out of ${evolved.name} first.`;
  }
  return null;
}

/**
 * The skill tree as the character sees it: for each skill, its level, its max
 * and whether a point can be added or taken back (and why not). Lists the
 * skills of the jobs held and the masteries of the weapons they allow, or the
 * skills of `jobId` alone when given (held or not).
 */
export function skillOptions(
  content: Content,
  build: CharacterBuild,
  jobId?: string,
): SkillOption[] {
  const jobs = jobId === undefined ? build.jobs : [jobId];
  const types = jobId === undefined ? [...wieldableTypes(content, build)] : [];
  const trees = [
    ...jobs.map((id) => content.skills.filter((skill) => skill.job === id)),
    ...types.map((id) => content.skills.filter((skill) => skill.weapon === id)),
  ];
  return trees.flatMap((tree) =>
    tree.map((skill) => {
      const addBlocker = addPointBlocker(content, build, skill);
      const removeBlocker = removePointBlocker(content, build, skill);
      return {
        skill,
        level: learnedLevel(content, build, skill.id),
        maxLevel: skill.maxLevel,
        canAdd: addBlocker === null,
        addBlocker,
        canRemove: removeBlocker === null,
        removeBlocker,
      };
    }),
  );
}

/**
 * Spends one point on a skill (`+1`) or takes one back (`-1`) (D9, D10).
 * The first point of an evolved skill puts it in the loadout in place of its
 * base (D7); taking that point back returns the base. A skill that drops to
 * level 0 leaves the loadout.
 */
export function withSkillPoint(
  content: Content,
  build: CharacterBuild,
  skillId: string,
  change: 1 | -1,
): BuildEdit {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return refuse(`Unknown skill "${skillId}".`);
  if (change !== 1 && change !== -1) return refuse("Skill points change one at a time.");

  const blocker =
    change === 1
      ? addPointBlocker(content, build, skill)
      : removePointBlocker(content, build, skill);
  if (blocker) return refuse(blocker);

  const before = build.skills[skill.id] ?? 0;
  const after = before + change;
  const skills = { ...build.skills };
  if (after > 0) skills[skill.id] = after;
  else delete skills[skill.id];

  let loadout = build.loadout;
  const base = skill.evolves;
  if (before === 0 && base !== undefined && loadout.includes(base)) {
    // Learned an evolution: it takes its base's place.
    loadout = unique(loadout.map((id) => (id === base ? skill.id : id)));
  } else if (after === 0) {
    loadout = loadoutWithout(content, loadout, skill);
  }
  return accept({ ...build, skills, loadout });
}

// ---------------------------------------------------------------------------
// Loadout
// ---------------------------------------------------------------------------

export interface LoadoutOption {
  skill: Skill;
  /** In the loadout right now. */
  equipped: boolean;
  canEquip: boolean;
  /** Why the skill cannot be added to the loadout; null when it can. */
  equipBlocker: string | null;
}

function equipSkillBlocker(content: Content, build: CharacterBuild, skill: Skill): string | null {
  const problem = loadoutProblem(content, build, skill);
  if (problem) return problem;
  if (build.loadout.includes(skill.id)) return `${skill.name} is already in the loadout.`;
  // D30: the limit is the player's; a companion's loadout only orders its rules.
  const limit = content.rules.loadoutLimit;
  if (buildHolder(content, build) !== "companion" && build.loadout.length >= limit) {
    return `The loadout is full: ${build.name} takes ${countOf(limit, "active skill", "active skills")} into a fight. Remove one first.`;
  }
  return null;
}

/** Every active skill the character could take into a fight (learned or granted by gear, evolved forms in place of their base), and whether it can be added to the loadout. */
export function loadoutOptions(content: Content, build: CharacterBuild): LoadoutOption[] {
  return content.skills
    .filter((skill) => skill.kind === "active" && loadoutProblem(content, build, skill) === null)
    .map((skill) => {
      const equipBlocker = equipSkillBlocker(content, build, skill);
      return {
        skill,
        equipped: build.loadout.includes(skill.id),
        canEquip: equipBlocker === null,
        equipBlocker,
      };
    });
}

/** Adds an active skill the character knows to the loadout, up to the loadout limit (D20). */
export function withLoadoutSkill(
  content: Content,
  build: CharacterBuild,
  skillId: string,
): BuildEdit {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return refuse(`Unknown skill "${skillId}".`);
  const blocker = equipSkillBlocker(content, build, skill);
  if (blocker) return refuse(blocker);
  return accept({ ...build, loadout: [...build.loadout, skill.id] });
}

/** Takes a skill out of the loadout. The skill stays learned. */
export function withoutLoadoutSkill(
  content: Content,
  build: CharacterBuild,
  skillId: string,
): BuildEdit {
  if (!build.loadout.includes(skillId)) {
    const name = indexContent(content).skills.get(skillId)?.name ?? `"${skillId}"`;
    return refuse(`${name} is not in the loadout.`);
  }
  return accept({ ...build, loadout: build.loadout.filter((id) => id !== skillId) });
}

// ---------------------------------------------------------------------------
// Gear
// ---------------------------------------------------------------------------

export interface EquippedItem {
  /** Position in `build.equipment`: pass it to `withoutItem`, or to `withItem` as `replace`. */
  index: number;
  instance: ItemInstance;
  item: Item;
}

export interface SlotContents {
  slot: Slot;
  /** One entry per copy of the slot (two for rings); null where it is empty. */
  items: Array<EquippedItem | null>;
}

/** What sits in each slot, in the order of the slot list (D11). A multi-slot item shows in every slot it takes. */
export function equipmentBySlot(content: Content, build: CharacterBuild): SlotContents[] {
  const { items } = indexContent(content);
  const use = slotUse(content, build.equipment);
  return content.slots.map((slot) => {
    const held: Array<EquippedItem | null> = (use.get(slot.id) ?? []).flatMap((index) => {
      const instance = build.equipment[index];
      const item = instance === undefined ? undefined : items.get(instance.item);
      return instance && item ? [{ index, instance, item }] : [];
    });
    while (held.length < slot.count) held.push(null);
    return { slot, items: held };
  });
}

/** The item bases that go in a slot (a multi-slot item is listed under each of its slots). */
export function itemOptions(content: Content, slotId: string): Item[] {
  return content.items.filter((item) => item.occupies.includes(slotId));
}

/** The affixes an item base can carry: those that fit one of the slots it takes (D12). */
export function affixOptions(content: Content, itemId: string): Affix[] {
  const item = indexContent(content).items.get(itemId);
  if (!item) return [];
  return content.affixes.filter((affix) => affix.slots.some((s) => item.occupies.includes(s)));
}

/**
 * Equips an item and unequips whatever is in its way, oldest first (a
 * two-handed weapon removes the shield; a third ring removes the first).
 * With `replace`, the item at that position in `build.equipment` is swapped
 * out first: use it to pick which ring goes, or to change an equipped item's
 * rarity and affixes. Refused if the item itself is not well formed (see
 * `validateItemInstance`), or is a weapon none of the character's jobs allows.
 */
export function withItem(
  content: Content,
  build: CharacterBuild,
  instance: ItemInstance,
  options: { replace?: number } = {},
): BuildEdit {
  const index = indexContent(content);
  const problem = itemProblems(content, instance)[0];
  if (problem) return refuse(problem);
  const item = index.items.get(instance.item);
  if (!item) return refuse(`Unknown item "${instance.item}".`);
  const unfit = wieldProblem(content, build, item);
  if (unfit) return refuse(unfit);

  const equipment = [...build.equipment];
  let position = equipment.length;
  if (options.replace !== undefined) {
    if (!(options.replace in equipment)) return refuse("There is no equipped item to replace.");
    equipment.splice(options.replace, 1);
    position = options.replace;
  }

  for (const slotId of new Set(item.occupies)) {
    const room = index.slots.get(slotId)?.count ?? 0;
    const need = item.occupies.filter((s) => s === slotId).length;
    for (;;) {
      const holders = slotUse(content, equipment).get(slotId) ?? [];
      const oldest = holders[0];
      if (oldest === undefined || holders.length + need <= room) break;
      equipment.splice(oldest, 1);
      if (oldest < position) position--;
    }
  }
  equipment.splice(position, 0, { ...instance, affixes: [...instance.affixes] });
  return accept(withKnownLoadout(content, { ...build, equipment }));
}

/** Unequips the item at a position in `build.equipment` (see `equipmentBySlot`). Skills it granted leave the loadout. */
export function withoutItem(content: Content, build: CharacterBuild, index: number): BuildEdit {
  if (!(index in build.equipment)) return refuse("There is no equipped item there.");
  return accept(
    withKnownLoadout(content, {
      ...build,
      equipment: build.equipment.filter((_, position) => position !== index),
    }),
  );
}

// ---------------------------------------------------------------------------

const unique = (ids: readonly string[]): string[] => [...new Set(ids)];

/** The loadout once `skill` is unlearned: the base of an evolved skill comes back in its place (D7), any other skill just leaves. */
function loadoutWithout(content: Content, loadout: string[], skill: Skill): string[] {
  if (!loadout.includes(skill.id)) return loadout;
  const base =
    skill.evolves === undefined ? undefined : indexContent(content).skills.get(skill.evolves);
  const back = base?.kind === "active" ? [base.id] : [];
  return unique(loadout.flatMap((id) => (id === skill.id ? back : [id])));
}

/** Drops from the loadout the skills the character no longer knows (a dropped job, an unequipped shield). */
function withKnownLoadout(content: Content, build: CharacterBuild): CharacterBuild {
  const granted = gearSkills(content, build.equipment);
  const loadout = build.loadout.filter(
    (id) => learnedLevel(content, build, id) > 0 || granted.has(id),
  );
  return loadout.length === build.loadout.length ? build : { ...build, loadout };
}
