/**
 * What the statuses on a unit do. Every rule is read from statuses.json
 * (`flags` and `rules`); nothing here names a status.
 */
import {
  indexContent,
  type Content,
  type StatusFlag,
  type StatusRule,
} from "@dungeonsurge/content";
import type { StatusInstance, Unit } from "./types.ts";

export const hasStatusFlag = (unit: Pick<Unit, "statuses">, flag: StatusFlag): boolean =>
  unit.statuses.some((s) => s.flags?.includes(flag) === true);

/** Every status rule of one type at work on the unit, with the status instance it comes from. */
export function statusRules<T extends StatusRule["type"]>(
  content: Content,
  unit: Pick<Unit, "statuses">,
  type: T,
): Array<{ instance: StatusInstance; rule: Extract<StatusRule, { type: T }> }> {
  const { statuses } = indexContent(content);
  return unit.statuses.flatMap((instance) =>
    (statuses.get(instance.status)?.rules ?? [])
      .filter((rule): rule is Extract<StatusRule, { type: T }> => rule.type === type)
      .map((rule) => ({ instance, rule })),
  );
}

/** 1 + the sum of potency * perPotency over the unit's statuses, never below 0. */
export const statusFactor = (
  content: Content,
  unit: Pick<Unit, "statuses">,
  type: "speed" | "damageDealt" | "damageTaken" | "cooldowns",
): number =>
  Math.max(
    0,
    statusRules(content, unit, type).reduce(
      (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
      1,
    ),
  );
