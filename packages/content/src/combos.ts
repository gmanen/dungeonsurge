/**
 * What the data says about setups and payoffs (D28): which statuses a skill
 * brings about, and which statuses its payoff holds on. The rules core and
 * the client read combos through these, so nothing has to name a skill or a
 * status in code.
 */
import { indexContent } from "./lookup.ts";
import type { Content, Skill } from "./schemas/index.ts";

const unique = (ids: string[]): string[] => [...new Set(ids)];

/** Ids of the statuses a skill leaves itself, in the order the data lists them. */
export function statusesApplied(skill: Pick<Skill, "move">): string[] {
  const { applies = [], payoff } = skill.move ?? {};
  return unique([...applies, ...(payoff?.applies ?? [])].map((a) => a.status));
}

/**
 * Ids of every status using a skill can lead to: the ones it leaves, the
 * ones those then put on whoever the bearer strikes (a coated blade), and
 * the ones of the ground it leaves.
 */
export function statusesCaused(content: Content, skill: Pick<Skill, "move">): string[] {
  const index = indexContent(content);
  const out = statusesApplied(skill);
  for (const id of [...out])
    for (const rule of index.statuses.get(id)?.rules ?? [])
      if (rule.type === "coating") out.push(rule.status);
  const ground = index.terrains.get(skill.move?.leaves?.ground ?? "");
  if (ground) out.push(ground.status);
  return unique(out);
}

/** Ids of the statuses a skill's payoff holds on (D28); empty for a skill without a payoff. */
export const payoffStatuses = (skill: Skill): string[] => [...(skill.move?.payoff?.statuses ?? [])];

/** Ids of the statuses a companion's skill follows up on. */
export const answeredStatuses = (skill: Skill): string[] =>
  skill.use?.when === "answer" ? [...skill.use.statuses] : [];
