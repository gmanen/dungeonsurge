/**
 * From a character build (jobs, skill points, loadout, gear) to a fight-ready
 * unit, and the rules that say whether a build is legal.
 *
 * - `validateBuild` lists everything wrong with a build, in words for the player.
 * - `buildUnitSpec` derives the unit the combat engine fights with.
 *
 * Changing a build step by step (the setup screen) goes through `edit.ts`.
 */
import {
  buildHolder,
  companionLike,
  indexContent,
  jobStatBonuses,
  rootJob,
  type CharacterBuild,
  type Content,
  type Item,
  type ItemInstance,
  type OnHitEffect,
  type WeaponType,
} from "@dungeonsurge/content";
import { passivesOf } from "../combat/context.ts";
import { maxHp, walkSpeed } from "../combat/formulas.ts";
import type { UnitSpec } from "../combat/types.ts";
import {
  countOf,
  gearSkills,
  itemProblems,
  jobProblem,
  learnedEvolution,
  listOf,
  loadoutProblem,
  skillProblems,
  slotUse,
  spentPoints,
  totalPoints,
  wieldProblem,
} from "./rules.ts";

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

/**
 * Level of every skill the character knows, in the order of the skill list:
 * points spent (D9), plus the innate skills of the jobs held, the skills
 * granted by equipped gear and a companion's special one, which cost nothing
 * and are known at level 1.
 */
export function knownSkills(content: Content, build: CharacterBuild): Record<string, number> {
  const granted = gearSkills(content, build.equipment);
  const out: Record<string, number> = {};
  for (const skill of content.skills) {
    const innate = skill.innate && skill.job !== undefined && build.jobs.includes(skill.job);
    const free = innate || granted.has(skill.id) || build.special === skill.id;
    const level = Math.max(build.skills[skill.id] ?? 0, free ? 1 : 0);
    if (level > 0) out[skill.id] = level;
  }
  return out;
}

/** Problems with one item on its own: its rarity's affix count and where each affix fits (D12, D19). */
export function validateItemInstance(content: Content, instance: ItemInstance): string[] {
  return itemProblems(content, instance);
}

/** Problems with a build, in words for the player. Empty when the build is legal. */
export function validateBuild(content: Content, build: CharacterBuild): string[] {
  return [
    ...pointIssues(content, build),
    ...jobIssues(content, build),
    ...skillIssues(content, build),
    ...loadoutIssues(content, build),
    ...equipmentIssues(content, build),
  ];
}

/** D8: a character has one point per level, and cannot spend more. */
function pointIssues(content: Content, build: CharacterBuild): string[] {
  if (!Number.isInteger(build.level) || build.level < 1) {
    return [`${build.name}'s level must be a whole number of at least 1.`];
  }
  const total = totalPoints(content, build.level);
  const spent = spentPoints(build);
  if (spent <= total) return [];
  return [
    `${build.name} has spent ${countOf(spent, "skill point", "skill points")}, but a level ${build.level} character has only ${total}.`,
  ];
}

/** The job tree: root first, a parent before each job, level requirements, points cap per job. */
function jobIssues(content: Content, build: CharacterBuild): string[] {
  const index = indexContent(content);
  const issues: string[] = [];

  // A companion's only job is its companion job (D22); anyone else starts at the root.
  const root = rootJob(content);
  if (buildHolder(content, build) === "player" && root && build.jobs[0] !== root.id) {
    issues.push(`${build.name}'s first job must be ${root.name}.`);
  }

  const points = jobPoints(content, build);
  build.jobs.forEach((jobId, position) => {
    const job = index.jobs.get(jobId);
    if (!job) {
      issues.push(`Unknown job "${jobId}".`);
      return;
    }
    if (build.jobs.indexOf(jobId) !== position) {
      issues.push(`${build.name} holds ${job.name} twice.`);
      return;
    }
    const problem = jobProblem(content, build, job, build.jobs.slice(0, position));
    if (problem) issues.push(problem);

    const inJob = points[job.id] ?? 0;
    if (job.maxPoints !== undefined && inJob > job.maxPoints) {
      issues.push(
        `${build.name} has ${inJob} points in ${job.name}; that job takes at most ${job.maxPoints}.`,
      );
    }
  });
  return issues;
}

/** D9, D10, D7: skills of held jobs only, within max level, prerequisites met, evolutions on their base. */
function skillIssues(content: Content, build: CharacterBuild): string[] {
  const index = indexContent(content);
  const issues: string[] = [];
  for (const [skillId, level] of Object.entries(build.skills)) {
    const skill = index.skills.get(skillId);
    if (!skill) {
      issues.push(`Unknown skill "${skillId}".`);
      continue;
    }
    if (!Number.isInteger(level) || level < 1) {
      issues.push(`Points in ${skill.name} must be a whole number of at least 1.`);
      continue;
    }
    issues.push(...skillProblems(content, build, skill));
    if (level > skill.maxLevel) {
      issues.push(`${skill.name} is at level ${level}; its highest level is ${skill.maxLevel}.`);
    }
  }
  return issues;
}

/**
 * D20: at most the loadout limit, each skill once, active and known, not
 * replaced by its evolution. The limit is the player's: a companion takes
 * every skill it has learned (D30) and its loadout only orders them.
 */
function loadoutIssues(content: Content, build: CharacterBuild): string[] {
  const index = indexContent(content);
  const issues: string[] = [];
  const limit = content.rules.loadoutLimit;
  if (buildHolder(content, build) !== "companion" && build.loadout.length > limit) {
    issues.push(
      `${build.name} equips ${build.loadout.length} active skills; the limit is ${limit}.`,
    );
  }
  build.loadout.forEach((skillId, position) => {
    const skill = index.skills.get(skillId);
    if (!skill) {
      issues.push(`Unknown skill "${skillId}".`);
      return;
    }
    if (build.loadout.indexOf(skillId) !== position) {
      issues.push(`${skill.name} is in ${build.name}'s loadout twice.`);
      return;
    }
    const problem = loadoutProblem(content, build, skill);
    if (problem) issues.push(problem);
  });
  return issues;
}

/** D11, D12, D19: each item is well formed, a job of theirs allows each weapon, and no slot holds more than it has room for. */
function equipmentIssues(content: Content, build: CharacterBuild): string[] {
  const index = indexContent(content);
  const issues = build.equipment.flatMap((instance) => itemProblems(content, instance));
  for (const instance of build.equipment) {
    const item = index.items.get(instance.item);
    const problem = item && wieldProblem(content, build, item);
    if (problem) issues.push(problem);
  }

  const use = slotUse(content, build.equipment);
  for (const slot of content.slots) {
    const holders = [...new Set(use.get(slot.id) ?? [])];
    if ((use.get(slot.id)?.length ?? 0) <= slot.count) continue;
    const names = holders.map((position) => {
      const id = build.equipment[position]?.item ?? "";
      return index.items.get(id)?.name ?? id;
    });
    issues.push(
      `${build.name} cannot equip ${listOf(names)} together: there is room for ${slot.count} in the ${slot.name} slot.`,
    );
  }
  return issues;
}

interface Piece {
  instance: ItemInstance;
  item: Item;
}

/**
 * The equipped items, ordered by the slot list (the hand that comes first in
 * slots.json first), so that the same gear listed in another order gives the
 * same unit. Unknown items are left out.
 */
function equippedPieces(content: Content, build: CharacterBuild): Piece[] {
  const index = indexContent(content);
  const slotOrder = new Map(content.slots.map((slot, order) => [slot.id, order]));
  const firstSlot = (item: Item): number =>
    Math.min(...item.occupies.map((slot) => slotOrder.get(slot) ?? content.slots.length));
  return build.equipment
    .flatMap((instance) => {
      const item = index.items.get(instance.item);
      return item ? [{ instance, item }] : [];
    })
    .map((piece, position) => ({ piece, position }))
    .sort((a, b) => firstSlot(a.piece.item) - firstSlot(b.piece.item) || a.position - b.position)
    .map(({ piece }) => piece);
}

/**
 * The loadout as it is fought with: active skills the unit knows, each once,
 * in the player's order. A skill that has evolved (D7) fights as its evolved form.
 *
 * A companion fights with every active skill it has learned (D30). Its
 * loadout says which rules come first; the skills it does not list follow,
 * in the order the data lists them.
 */
export function fightLoadout(
  content: Content,
  build: CharacterBuild,
  skills: Readonly<Record<string, number>> = knownSkills(content, build),
): string[] {
  const index = indexContent(content);
  const out: string[] = [];
  for (const listed of build.loadout) {
    let id = listed;
    // Follow the chain of learned evolutions; the bound guards against a loop in bad data.
    for (let hops = 0; hops < content.skills.length; hops++) {
      const evolved = learnedEvolution(content, build, id);
      if (!evolved) break;
      id = evolved.id;
    }
    if (index.skills.get(id)?.kind !== "active" || (skills[id] ?? 0) <= 0) continue;
    if (!out.includes(id)) out.push(id);
  }
  if (buildHolder(content, build) === "companion") {
    for (const skill of content.skills) {
      if (skill.kind !== "active" || (skills[skill.id] ?? 0) <= 0 || out.includes(skill.id))
        continue;
      if (loadoutProblem(content, build, skill) === null) out.push(skill.id);
    }
  }
  return out;
}

/**
 * Derives the fight-ready unit of a build. Meant for legal builds (see
 * `validateBuild`); on an illegal one it still returns a sound unit.
 *
 * - Stats: the base value, each job's pattern for the points spent in it, item
 *   stats and stat affixes. A stat never drops below 0.
 * - Attack: the weapon in the earliest slot of the slot list (main hand
 *   before off hand); unarmed without one. Reach affixes only count on that weapon.
 * - On-hit affixes count on that weapon and on gear that is not a weapon (a
 *   shield, a ring). A second weapon that does not strike adds only its stats.
 * - Skills: every level spent, plus innate and gear-granted skills at level 1.
 */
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

  const pieces = equippedPieces(content, build);
  const weapon = pieces.find((piece) => piece.item.attack !== undefined);
  const { type, damage, stat, reach = 0 } = weapon?.item.attack ?? content.rules.combat.unarmed;
  const attack = { damage, stat, reach };
  let armor = 0;
  const onHit: OnHitEffect[] = [];

  for (const piece of pieces) {
    armor += piece.item.armor ?? 0;
    addStats(piece.item.stats);
    const strikes = piece === weapon;
    const isWeapon = piece.item.attack !== undefined;
    for (const affixId of piece.instance.affixes) {
      for (const effect of index.affixes.get(affixId)?.effects ?? []) {
        if (effect.kind === "stat") addStats({ [effect.stat]: effect.value });
        else if (effect.kind === "on-hit" && (strikes || !isWeapon)) onHit.push(effect);
        else if (effect.kind === "reach" && strikes) attack.reach += effect.value;
      }
    }
  }
  for (const id of Object.keys(stats)) stats[id] = Math.max(0, stats[id] ?? 0);

  const skills = knownSkills(content, build);
  const passives = passivesOf(content, skills);
  const fighting = index.weapons.get(type);
  if (!fighting) throw new Error(`unknown type of weapon "${type}"`);
  const companion = buildHolder(content, build) === "companion";
  return {
    name: build.name,
    kind: "character",
    sourceId: build.id,
    level: build.level,
    stats,
    maxHp: maxHp(content, stats, build.level, passives),
    armor,
    speed: (companion && companionSpeed(content, build)) || walkSpeed(content, stats),
    attack,
    chain: [...fighting.basic],
    ...(companion ? {} : attacksOf(fighting)),
    strike: fighting.strike,
    skills,
    loadout: fightLoadout(content, build, skills),
    passives,
    onHit,
    role: companion ? "companion" : "leader",
    tags: [...build.jobs],
  };
}

/** What only the player does with a weapon: companions strike seldom, with its single blow. */
const attacksOf = ({ heavy, special }: WeaponType): Pick<UnitSpec, "heavy" | "special"> => ({
  ...(heavy !== undefined ? { heavy } : {}),
  ...(special !== undefined ? { special } : {}),
});

/** Companions walk at their own pace, or at that of the first companion of their job in the data. */
function companionSpeed(content: Content, build: CharacterBuild): number | undefined {
  return companionLike(content, build.id, build.jobs)?.speed;
}
