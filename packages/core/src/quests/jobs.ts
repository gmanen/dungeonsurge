/** The quests that lead to a job (`requirements.quest` in jobs.json): when they are pinned up, and what can be chosen. */
import {
  indexContent,
  isJobQuest,
  type CharacterBuild,
  type Content,
  type Job,
  type QuestLog,
} from "@dungeonsurge/content";
import { withJob } from "../character/edit.ts";
import { createRng } from "../rng.ts";
import { draw, targetsIn, type QuestPlace } from "./board.ts";

/** The jobs a quest leads this character to: those that follow the one they took last, at their level. */
export function jobsFor(content: Content, build: CharacterBuild, template: string): Job[] {
  const now = build.jobs.at(-1) ?? "";
  return content.jobs.filter(
    (job) =>
      job.requirements.quest === template &&
      !job.hidden &&
      job.parents.includes(now) &&
      withJob(content, build, job.id).ok,
  );
}

/** The boards, with the quest that leads to a new job once the player's character `me` is ready for one. */
export function withJobQuests(
  content: Content,
  log: QuestLog,
  me: CharacterBuild,
  territory: QuestPlace["territory"],
): QuestLog {
  // Newcomers have one thing to do.
  if (!log.begun || indexContent(content).territories.get(territory)?.newcomers) return log;
  const known = new Set([...log.taken, ...Object.values(log.boards).flat()].map((q) => q.template));
  const rng = createRng({ state: log.rngState });
  let { next } = log;
  const boards = { ...log.boards };
  for (const t of content.quests.templates) {
    if (!isJobQuest(content, t.id) || known.has(t.id)) continue;
    const targets = targetsIn(content, t, territory);
    if (targets.length === 0 || jobsFor(content, me, t.id).length === 0) continue;
    const quest = draw(content, t, targets, me.level, `q${next++}`, rng);
    boards[t.guild] = [quest, ...(boards[t.guild] ?? [])];
  }
  return next === log.next ? log : { ...log, boards, next, rngState: rng.state };
}
