import type { CharacterBuild, Content, Job } from "./schemas/index.ts";

/** True for a job only companions hold (D22). */
export const isCompanionJob = (job: Job): boolean => job.holder === "companion";

/** The job the player's character starts with: the player job without parents. */
export function rootJob(content: Pick<Content, "jobs">): Job | undefined {
  return content.jobs.find((j) => j.parents.length === 0 && !isCompanionJob(j));
}

/** The jobs companions can hold, in data order. */
export const companionJobs = (content: Pick<Content, "jobs">): Job[] =>
  content.jobs.filter(isCompanionJob);

/**
 * Whose build this is: a companion's when its first job is a companion job,
 * otherwise the player's own character.
 */
export function buildHolder(
  content: Pick<Content, "jobs">,
  build: Pick<CharacterBuild, "jobs">,
): "player" | "companion" {
  const first = content.jobs.find((j) => j.id === build.jobs[0]);
  return first && isCompanionJob(first) ? "companion" : "player";
}

/** Whether a quest leads to a job: whoever hands it in chooses one of those that ask for it. */
export const isJobQuest = (content: Pick<Content, "jobs">, template: string): boolean =>
  content.jobs.some((job) => job.requirements.quest === template);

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
