/** Which job suits somebody: read from how they have fought and what they have learned. */
import type { CharacterBuild, Content, Job } from "@dungeonsurge/content";
import { moveOf } from "../combat/context.ts";
import { blowOf, type Habits } from "../combat/habits.ts";
import type { Unit } from "../combat/types.ts";
import { buildUnitSpec } from "./build.ts";
import { totalPoints } from "./rules.ts";

export interface JobSuggestion {
  job: string;
  /** Why, in a sentence about the player. */
  because: string;
}

/** Somebody who has fought some more. */
export function withHabits(build: CharacterBuild, more: Habits): CharacterBuild {
  const habits = { ...build.habits };
  for (const [habit, n] of Object.entries(more)) habits[habit] = (habits[habit] ?? 0) + n;
  return Object.keys(habits).length > 0 ? { ...build, habits } : build;
}

/** The blows somebody has landed; before there are any, the one their weapon is made for. */
function habitsOf(content: Content, build: CharacterBuild): Habits {
  const known: Habits = build.habits ?? {};
  if (blowsIn(known) > 0) return known;
  const spec = buildUnitSpec(content, build);
  return { ...known, [blowOf(moveOf(content, spec as Unit, spec.strike))]: 1 };
}
const blowsIn = ({ close = 0, shot = 0, spell = 0 }: Habits): number => close + shot + spell;

/**
 * The job among `jobs` that most speaks for (`suits` in jobs.json), and the strongest of its reasons. Null when
 * nothing speaks for any. Of two that suit as well, the first.
 */
export function suggestJob(
  content: Content,
  build: CharacterBuild,
  jobs: readonly Job[],
): JobSuggestion | null {
  const habits = habitsOf(content, build);
  const blows = blowsIn(habits);
  // Of all they have had: one point of ten says little, also when nine are still in hand.
  const points = totalPoints(content, build.level);
  let best: (JobSuggestion & { speaks: number }) | null = null;
  for (const job of jobs) {
    let speaks = 0;
    let most = 0;
    let because = "";
    for (const sign of job.suits ?? []) {
      const share =
        "habit" in sign
          ? (habits[sign.habit] ?? 0) / blows
          : (build.skills[sign.skill] ?? 0) / points;
      const weighs = share * sign.worth;
      speaks += weighs;
      if (weighs > most) (({ because } = sign), (most = weighs));
    }
    if (speaks > (best?.speaks ?? 0)) best = { job: job.id, because, speaks };
  }
  return best && { job: best.job, because: best.because };
}
