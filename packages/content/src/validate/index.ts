/**
 * Cross-file checks that a schema alone can't express. One checker per area;
 * every rule here exists so that editing data can't silently break the game.
 *
 * To add checks for a new area: write a `Checker` in its own file and add it
 * to `checkers` below.
 */
import { ContentSchema, type Content } from "../schemas/index.ts";
import { checkBasics } from "./basics.ts";
import { checkBodies } from "./bodies.ts";
import { checkBuilds } from "./builds.ts";
import { checkCombat } from "./combat.ts";
import { checkCompanions } from "./companions.ts";
import { createContext, type Checker } from "./context.ts";
import { checkGear } from "./gear.ts";
import { checkJobs } from "./jobs.ts";
import { checkMeetings } from "./meetings.ts";
import { checkMonsters } from "./monsters.ts";
import { checkQuests } from "./quests.ts";
import { checkRegistration } from "./registration.ts";
import { checkRules } from "./rules.ts";
import { checkRuns } from "./runs.ts";
import { checkSecrets } from "./secrets.ts";
import { checkSkills } from "./skills.ts";
import { checkSounds } from "./sounds.ts";
import { checkTrade } from "./trade.ts";

export type { CheckContext, Checker } from "./context.ts";

const checkers: Checker[] = [
  checkBasics,
  checkJobs,
  checkSkills,
  checkGear,
  checkBuilds,
  checkBodies,
  checkCompanions,
  checkMonsters,
  checkRules,
  checkRuns,
  checkSecrets,
  checkTrade,
  checkMeetings,
  checkCombat,
  checkSounds,
  checkRegistration,
  checkQuests,
];

export type ValidationResult =
  { ok: true; content: Content; issues: [] } | { ok: false; issues: string[] };

export function validateContent(raw: unknown): ValidationResult {
  const parsed = ContentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }
  const issues: string[] = [];
  const ctx = createContext(parsed.data, (message) => issues.push(message));
  for (const check of checkers) check(ctx);
  return issues.length === 0
    ? { ok: true, content: parsed.data, issues: [] }
    : { ok: false, issues };
}
