import { isCompanionJob, jobAncestors } from "../jobs.ts";
import type { Checker } from "./context.ts";

/** Job tree: one root, known parents, tiers and level requirements increase, no loops. Companion jobs stand outside it. */
export const checkJobs: Checker = ({ c, err, ids, checkStatMap }) => {
  const jobs = new Map(c.jobs.map((j) => [j.id, j]));

  const roots = c.jobs.filter((j) => j.parents.length === 0 && !isCompanionJob(j));
  if (roots.length !== 1) {
    err(
      `jobs: expected exactly one root job, found ${roots.map((j) => j.id).join(", ") || "none"}`,
    );
  }
  for (const job of c.jobs) {
    if (isCompanionJob(job)) {
      // Companion jobs (D22): one job per companion, outside the player's tree.
      if (job.parents.length > 0) err(`jobs.${job.id}: companion jobs have no parents`);
      if (job.role === undefined) err(`jobs.${job.id}: companion jobs need a role`);
      if (job.versionOf !== undefined) {
        const original = jobs.get(job.versionOf);
        if (!original) err(`jobs.${job.id}: is a version of unknown job "${job.versionOf}"`);
        else if (isCompanionJob(original)) {
          err(`jobs.${job.id}: is a version of "${job.versionOf}", which is not a player job`);
        }
      }
    } else {
      if (job.versionOf !== undefined) err(`jobs.${job.id}: only companion jobs have versionOf`);
      if (job.role !== undefined) err(`jobs.${job.id}: only companion jobs have a role`);
    }
    for (const p of job.parents) {
      const parent = jobs.get(p);
      if (!parent) err(`jobs.${job.id}: unknown parent "${p}"`);
      else if (isCompanionJob(parent)) err(`jobs.${job.id}: parent "${p}" is a companion job`);
      else if (parent.tier >= job.tier) err(`jobs.${job.id}: tier must be above parent "${p}"`);
      else if (parent.requirements.level > job.requirements.level) {
        err(
          `jobs.${job.id}: needs level ${job.requirements.level}, below its parent "${p}" (level ${parent.requirements.level})`,
        );
      }
    }
    for (const sign of job.suits ?? [])
      if ("skill" in sign && !ids.skills.has(sign.skill))
        err(`jobs.${job.id}.suits: unknown skill "${sign.skill}"`);
    for (const w of job.weapons) {
      if (!ids.weapons.has(w)) err(`jobs.${job.id}: unknown type of weapon "${w}" (weapons.json)`);
      // Listing one twice along a branch would promise something new and give nothing.
      for (const a of jobAncestors(c, job.id))
        if (jobs.get(a)?.weapons.includes(w))
          err(`jobs.${job.id}: "${w}" is already allowed by "${a}", which comes before it`);
    }
    if (job.hidden && !job.unlock) err(`jobs.${job.id}: hidden jobs need an unlock condition`);
    job.statBonuses.forEach((b, i) => checkStatMap(`jobs.${job.id}.statBonuses[${i}]`, b.stats));
    if (job.maxPoints !== undefined) {
      for (const b of job.statBonuses) {
        if (b.points > job.maxPoints) {
          err(`jobs.${job.id}: stat bonus at ${b.points} points exceeds maxPoints`);
        }
      }
    }
    if (jobAncestors(c, job.id).has(job.id)) err(`jobs.${job.id}: job tree has a loop`);
  }
};
