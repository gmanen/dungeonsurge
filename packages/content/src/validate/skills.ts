import { jobAncestors } from "../jobs.ts";
import type { Checker } from "./context.ts";

/** Skill trees: jobs, prerequisites (D10), evolutions (D7). */
export const checkSkills: Checker = ({ c, err, ids }) => {
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  for (const skill of c.skills) {
    const where = `skills.${skill.id}`;
    if (skill.job !== undefined && !ids.jobs.has(skill.job)) {
      err(`${where}: unknown job "${skill.job}"`);
    }
    if (skill.kind === "active" && !skill.targeting) err(`${where}: active skills need targeting`);
    if (skill.kind !== "active" && skill.targeting) {
      err(`${where}: only active skills have targeting`);
    }

    if (skill.innate) {
      if (skill.job === undefined) err(`${where}: innate skills belong to a job`);
      if (skill.kind === "active") err(`${where}: innate skills are passives or reactions`);
      if (skill.maxLevel !== 1) err(`${where}: innate skills have a max level of 1`);
    }

    for (const pre of skill.prerequisites) {
      const req = skills.get(pre.skill);
      if (!req) {
        err(`${where}: unknown prerequisite "${pre.skill}"`);
        continue;
      }
      if (pre.skill === skill.id) err(`${where}: requires itself`);
      if (req.job !== skill.job) {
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
};
