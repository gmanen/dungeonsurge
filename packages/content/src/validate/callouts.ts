import { payoffStatuses } from "../combos.ts";
import type { Checker } from "./context.ts";

/** Names a callout line may use, replaced when it is said. */
export const CALLOUT_PLACEHOLDERS = ["user", "target"] as const;

/**
 * Callouts (what characters say about a setup): every status a skill pays
 * off on, or a trigger asks for, has lines, so no combo goes unannounced;
 * lines only use known placeholders.
 */
export const checkCallouts: Checker = ({ c, err }) => {
  const wanted = new Set<string>();
  for (const skill of c.skills) {
    for (const id of payoffStatuses(skill)) wanted.add(id);
    for (const condition of skill.trigger ?? []) {
      if (condition.type === "targetHasStatus") for (const id of condition.statuses) wanted.add(id);
    }
  }
  for (const status of c.statuses) {
    const where = `statuses.${status.id}`;
    if (wanted.has(status.id) && !status.callouts) {
      err(`${where}: skills pay off on it, so it needs callouts (setup and payoff lines)`);
    }
    for (const [kind, lines] of Object.entries(status.callouts ?? {})) {
      for (const line of lines) {
        for (const [, name] of line.matchAll(/\{(\w*)\}/g)) {
          if (!(CALLOUT_PLACEHOLDERS as readonly string[]).includes(name ?? "")) {
            err(`${where}.callouts.${kind}: unknown placeholder "{${name}}" in "${line}"`);
          }
        }
      }
    }
  }
};
