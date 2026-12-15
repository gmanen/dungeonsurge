import { jobAncestors } from "../jobs.ts";
import type { Checker } from "./context.ts";

/** Job tree: one root, known parents, tiers and level requirements increase, no loops. */
export const checkJobs: Checker = ({ c, err, checkStatMap }) => {
  const jobs = new Map(c.jobs.map((j) => [j.id, j]));

  const roots = c.jobs.filter((j) => j.parents.length === 0);
  if (roots.length !== 1) {
    err(
      `jobs: expected exactly one root job, found ${roots.map((j) => j.id).join(", ") || "none"}`,
    );
  }
  for (const job of c.jobs) {
    for (const p of job.parents) {
      const parent = jobs.get(p);
      if (!parent) err(`jobs.${job.id}: unknown parent "${p}"`);
      else if (parent.tier >= job.tier) err(`jobs.${job.id}: tier must be above parent "${p}"`);
      else if (parent.requirements.level > job.requirements.level) {
        err(
          `jobs.${job.id}: needs level ${job.requirements.level}, below its parent "${p}" (level ${parent.requirements.level})`,
        );
      }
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
