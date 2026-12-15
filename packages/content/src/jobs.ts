import type { Content, Job } from "./schemas/index.ts";

/** The job every character starts with: the one without parents. */
export function rootJob(content: Pick<Content, "jobs">): Job | undefined {
  return content.jobs.find((j) => j.parents.length === 0);
}

/** Every job above `jobId` in the tree (parents, their parents...), not including itself. */
export function jobAncestors(content: Pick<Content, "jobs">, jobId: string): Set<string> {
  const byId = new Map(content.jobs.map((j) => [j.id, j]));
  const seen = new Set<string>();
  const walk = (id: string): void => {
    for (const p of byId.get(id)?.parents ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      walk(p);
    }
  };
  walk(jobId);
  return seen;
}

/**
 * Stats gained from `points` points spent in a job (Q14 option, GDD 6.1).
 * The entry with `points: n` is gained when the nth point is spent; the
 * pattern repeats after its last entry.
 */
export function jobStatBonuses(job: Job, points: number): Record<string, number> {
  const out: Record<string, number> = {};
  const cycle = Math.max(0, ...job.statBonuses.map((b) => b.points));
  if (cycle === 0) return out;
  for (let p = 1; p <= points; p++) {
    const step = ((p - 1) % cycle) + 1;
    for (const bonus of job.statBonuses) {
      if (bonus.points !== step) continue;
      for (const [stat, value] of Object.entries(bonus.stats)) {
        out[stat] = (out[stat] ?? 0) + value;
      }
    }
  }
  return out;
}
