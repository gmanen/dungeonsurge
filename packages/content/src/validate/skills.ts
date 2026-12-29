import { isCompanionJob, jobAncestors } from "../jobs.ts";
import type { Skill } from "../schemas/index.ts";
import { masteredMoves } from "../scaling.ts";
import { checkMove } from "./combat.ts";
import type { CheckContext, Checker } from "./context.ts";

/** Skill trees: jobs, prerequisites (D10), evolutions (D7); then what skills, statuses and grounds do. */
export const checkSkills: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  for (const skill of c.skills) {
    const where = `skills.${skill.id}`;
    if (skill.job !== undefined && !ids.jobs.has(skill.job)) {
      err(`${where}: unknown job "${skill.job}"`);
    }
    if (skill.innate) {
      if (skill.job === undefined) err(`${where}: innate skills belong to a job`);
      if (skill.maxLevel !== 1) err(`${where}: innate skills have a max level of 1`);
    }

    for (const pre of skill.prerequisites) {
      const req = skills.get(pre.skill);
      if (!req) {
        err(`${where}: unknown prerequisite "${pre.skill}"`);
        continue;
      }
      if (pre.skill === skill.id) err(`${where}: requires itself`);
      if (req.job !== skill.job || req.weapon !== skill.weapon) {
        err(`${where}: prerequisite "${pre.skill}" is in another job tree (D10)`);
      }
      if (pre.level > req.maxLevel) {
        err(`${where}: requires "${pre.skill}" level ${pre.level} above its max ${req.maxLevel}`);
      }
    }

    if (skill.evolves !== undefined) {
      const base = skills.get(skill.evolves);
      if (!base) {
        err(`${where}: evolves unknown skill "${skill.evolves}"`);
      } else if (skill.job === undefined || base.job === undefined) {
        err(`${where}: evolutions link two job skills`);
      } else if (!jobAncestors(c, skill.job).has(base.job)) {
        err(
          `${where}: evolves "${base.id}" from "${base.job}", which is not an earlier job of "${skill.job}" (D7)`,
        );
      } else if (base.kind !== skill.kind) {
        err(`${where}: an evolution keeps the kind of its base skill`);
      }
    }
  }

  // Prerequisite loops.
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      err(`skills.${id}: prerequisite loop`);
      return;
    }
    visiting.add(id);
    for (const p of skills.get(id)?.prerequisites ?? []) visit(p.skill);
    visiting.delete(id);
    done.add(id);
  };
  for (const s of c.skills) visit(s.id);

  // A skill is evolved at most once (one skill replaces it, D7).
  const evolvedBy = new Map<string, string>();
  for (const s of c.skills) {
    if (!s.evolves) continue;
    const other = evolvedBy.get(s.evolves);
    if (other) err(`skills: "${s.evolves}" is evolved by both "${other}" and "${s.id}"`);
    evolvedBy.set(s.evolves, s.id);
  }

  for (const skill of c.skills) checkSkillRules(ctx, skill);
  checkStatuses(ctx);
};

/** The right parts for its kind, and a use its move can serve. */
function checkSkillRules(ctx: CheckContext, skill: Skill): void {
  const { c, err } = ctx;
  const where = `skills.${skill.id}`;
  const { move, use } = skill;
  if (skill.kind === "active" && !move) err(`${where}: active skills need a move`);
  if (skill.kind === "active" && skill.passive)
    err(`${where}: active skills have no passive rules`);
  if (skill.kind === "passive" && (move || use || skill.after !== undefined))
    err(`${where}: passive skills have no move, use or after`);
  if (move) checkMove(ctx, where, move);
  checkMastery(ctx, skill);

  const holder = c.jobs.find((j) => j.id === skill.job);
  const played = holder !== undefined && !isCompanionJob(holder);
  if (played && use) err(`${where}: the player decides when to use it, so it has no use`);
  if (move && holder && !played && !use) err(`${where}: a companion's skill needs a use`);
  if (!move || !use) return;

  const allies = move.side === "allies";
  switch (use.when) {
    case "answer":
      for (const id of use.statuses)
        if (!ctx.ids.statuses.has(id)) err(`${where}: answers unknown status "${id}"`);
      if (allies) err(`${where}: an answer strikes an enemy, and this helps allies`);
      return;
    case "open":
      if (allies || !move.applies) err(`${where}: opens an enemy, so it must leave a status on it`);
      return;
    case "hurt":
      if (!allies || move.heals === undefined) err(`${where}: is for the hurt, so it must heal`);
      return;
    case "ailing":
      if (!allies || !move.cleanses) err(`${where}: is for the ailing, so it must cleanse`);
      return;
    case "fighting":
      if (!allies || !move.applies) err(`${where}: must leave a status on allies`);
      return;
    case "shelter":
      if (!move.brace) err(`${where}: shelters, so it needs a brace`);
      return;
    case "crowd":
      if (!move.long) err(`${where}: is for a crowd, so it must be a long spell`);
      return;
    case "attack":
      if (allies) err(`${where}: an attack strikes enemies, and this helps allies`);
  }
}

function checkStatuses({ c, err, ids }: CheckContext): void {
  for (const status of c.statuses) {
    const where = `statuses.${status.id}`;
    if (!status.flags && !status.rules && status.polarity === "buff")
      err(`${where}: does nothing: it needs flags or rules`);
    for (const rule of status.rules ?? [])
      if (rule.type === "coating" && !ids.statuses.has(rule.status))
        err(`${where}: coats with unknown status "${rule.status}"`);
  }
  for (const t of c.terrains) {
    const where = `terrains.${t.id}`;
    if (!ids.looks.has(t.look)) err(`${where}: unknown look "${t.look}" (looks.json)`);
    if (!ids.statuses.has(t.status)) err(`${where}: gives unknown status "${t.status}"`);
    for (const id of t.cancels ?? [])
      if (!ids.terrains.has(id)) err(`${where}: cancels unknown ground "${id}"`);
  }
}

/** A mastery belongs to one type of weapon, and each thing it changes is there to be changed. */
function checkMastery(ctx: CheckContext, skill: Skill): void {
  const { c, err, ids } = ctx;
  const where = `skills.${skill.id}`;
  if ((skill.weapon === undefined) !== (skill.mastery === undefined))
    err(`${where}: a mastery has both a \`weapon\` and a \`mastery\``);
  if (skill.weapon === undefined || !skill.mastery) return;
  if (skill.job !== undefined || skill.kind !== "passive" || skill.innate || skill.passive)
    err(`${where}: a mastery is passive, belongs to no job and only changes its weapon's attacks`);
  const weapon = c.weapons.find((w) => w.id === skill.weapon);
  if (!weapon) return err(`${where}: unknown type of weapon "${skill.weapon}" (weapons.json)`);

  for (const rule of skill.mastery) {
    const its = masteredMoves(c, weapon, rule.of);
    const moves = c.combat.moves.filter((m) => its.includes(m.id));
    if (moves.length === 0) err(`${where}: "${weapon.id}" has no ${rule.of} attack`);
    for (const other of c.weapons)
      if (
        other !== weapon &&
        [...other.basic, other.heavy, other.special].some((id) => its.includes(id ?? ""))
      )
        err(
          `${where}: "${other.id}" has the same ${rule.of} attack, and would be mastered with it`,
        );
    for (const a of rule.applies ?? [])
      if (!ids.statuses.has(a.status)) err(`${where}: unknown status "${a.status}"`);
    if (rule.leaves && !ids.terrains.has(rule.leaves.ground))
      err(`${where}: unknown ground "${rule.leaves.ground}"`);
    const needs: Array<[keyof typeof rule, (m: (typeof moves)[number]) => unknown]> = [
      ["power", (m) => m.power !== 0],
      ["quicker", (m) => m.windup > 0],
      ["sooner", (m) => m.cooldown],
      ["lasts", (m) => m.applies ?? m.parry],
      ["ground", (m) => m.leaves],
      ["parries", (m) => m.parry],
      ["bursts", (m) => m.bursts],
      ["shots", (m) => m.shape.type === "line" && m.shot],
      ["times", (m) => m.repeats],
      ["heals", (m) => m.heals],
    ];
    for (const [what, has] of needs)
      if (rule[what] !== undefined && !moves.some(has))
        err(`${where}: changes "${what}", which the ${rule.of} attack of "${weapon.id}" has not`);
  }
}
