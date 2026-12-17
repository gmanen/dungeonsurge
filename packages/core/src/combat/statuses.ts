/**
 * What the statuses on a unit do. Every rule is read from statuses.json
 * (`flags` and `rules`); nothing here names a status.
 */
import { indexContent, type Content, type StatusRule } from "@dungeonsurge/content";
import { hasStatusFlag } from "./query.ts";
import type { StatusInstance, Unit } from "./types.ts";

export interface StatusRuleInEffect<T extends StatusRule["type"]> {
  instance: StatusInstance;
  rule: Extract<StatusRule, { type: T }>;
}

/** Every status rule of one type at work on the unit, with the status instance it comes from. */
export function statusRules<T extends StatusRule["type"]>(
  content: Content,
  unit: Pick<Unit, "statuses">,
  type: T,
): Array<StatusRuleInEffect<T>> {
  const { statuses } = indexContent(content);
  const out: Array<StatusRuleInEffect<T>> = [];
  for (const instance of unit.statuses) {
    for (const rule of statuses.get(instance.status)?.rules ?? []) {
      if (rule.type === type) {
        out.push({ instance, rule: rule as Extract<StatusRule, { type: T }> });
      }
    }
  }
  return out;
}

/**
 * Multiplier from statuses on the damage a unit deals or takes:
 * 1 + the sum of potency * perPotency, never below 0.
 */
export function statusDamageMultiplier(
  content: Content,
  unit: Pick<Unit, "statuses">,
  type: "damageDealt" | "damageTaken",
): number {
  const change = statusRules(content, unit, type).reduce(
    (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
    0,
  );
  return Math.max(0, 1 + change);
}

/** Added to the hit chance of the unit's weapon strikes by its statuses (Blessed). */
export function statusHitChance(content: Content, unit: Pick<Unit, "statuses">): number {
  return statusRules(content, unit, "hitChance").reduce(
    (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
    0,
  );
}

/**
 * Hexes the unit can walk in a turn with its current statuses: none when
 * rooted or stunned; otherwise its movement plus what statuses add or take
 * (Slowed), and always at least 1.
 */
export function effectiveMovement(content: Content, unit: Unit): number {
  if (hasStatusFlag(unit, "root") || hasStatusFlag(unit, "stun")) return 0;
  const change = statusRules(content, unit, "movement").reduce(
    (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
    0,
  );
  return Math.max(1, Math.floor(unit.movement + change));
}

/**
 * Action points the unit gets at the start of a turn with its current
 * statuses (D29): none when stunned; otherwise its own (or the rules'), plus
 * what statuses add or take, rounded and never below 0.
 */
export function actionPointsPerTurn(content: Content, unit: Unit): number {
  if (hasStatusFlag(unit, "stun")) return 0;
  const change = statusRules(content, unit, "actionPoints").reduce(
    (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
    0,
  );
  return Math.max(0, Math.round(unit.actionPoints + change));
}

/** Action points one basic attack costs the unit (D29): its weapon's, or the rules' when the weapon sets none. */
export function attackCost(unit: Pick<Unit, "attack">): number {
  return unit.attack.ap;
}
