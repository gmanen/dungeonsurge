import stats from "../data/stats.json" with { type: "json" };
import rarities from "../data/rarities.json" with { type: "json" };
import slots from "../data/slots.json" with { type: "json" };
import jobs from "../data/jobs.json" with { type: "json" };
import skills from "../data/skills.json" with { type: "json" };
import affixes from "../data/affixes.json" with { type: "json" };
import items from "../data/items.json" with { type: "json" };
import monsters from "../data/monsters.json" with { type: "json" };
import rules from "../data/rules.json" with { type: "json" };
import type { Content } from "./schemas.ts";
import { validateContent } from "./validate.ts";

export * from "./schemas.ts";
export * from "./validate.ts";
export * from "./scaling.ts";

/** The raw data files, unvalidated. One key per file in data/. */
export const rawContent = { stats, rarities, slots, jobs, skills, affixes, items, monsters, rules };

/** Loads and validates the game data. Throws with every issue listed if it's invalid. */
export function loadContent(): Content {
  const result = validateContent(rawContent);
  if (!result.ok) {
    throw new Error(`Invalid game data:\n- ${result.issues.join("\n- ")}`);
  }
  return result.content;
}
