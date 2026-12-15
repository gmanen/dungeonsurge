/**
 * Triggers (D23): the conditions a companion skill carries in the data, "when
 * this happens". They are part of the skill: `skillTargets` only offers the
 * hexes where every condition holds, so nobody can aim the skill elsewhere.
 */
import {
  skillAttributes,
  type Content,
  type Skill,
  type TriggerCondition,
} from "@dungeonsurge/content";
import { hexDistance, hexKey, type Hex } from "../hex.ts";
import { attribute } from "./passives.ts";
import { hasLineOfSight, leaderFocus, leaderOf, unitAt } from "./query.ts";
import type { CombatState, Unit } from "./types.ts";

/**
 * True when `user` may aim `skill` at `target` as far as its trigger goes: a
 * skill without a trigger can be aimed anywhere its targeting allows.
 */
export function triggerHolds(
  content: Content,
  state: CombatState,
  user: Unit,
  skill: Skill,
  target: Hex,
): boolean {
  const conditions = skill.trigger;
  if (!conditions) return true;
  const leader = leaderOf(state, user);
  const aimed = unitAt(state, target);
  const attributes = skillAttributes(content, skill, user.skills);
  const rangedReach = content.rules.companions.rangedReach;
  return conditions.every((c) => conditionHolds(state, c, attributes, leader, aimed, rangedReach));
}

function conditionHolds(
  state: CombatState,
  condition: TriggerCondition,
  attributes: Readonly<Record<string, number>>,
  leader: Unit | undefined,
  target: Unit | undefined,
  /** Reach from which a basic attack counts as ranged (`rules.companions.rangedReach`). */
  rangedReach: number,
): boolean {
  switch (condition.type) {
    case "targetHasStatus":
      return target?.statuses.some((s) => condition.statuses.includes(s.status)) === true;
    case "targetHpBelow":
      return (
        target !== undefined && target.hp < target.maxHp * attribute(attributes, condition.ratio)
      );
    case "targetIsLeader":
      return target !== undefined && target.id === leader?.id;
    case "targetAdjacentToLeader":
      return (
        target !== undefined &&
        leader !== undefined &&
        hexDistance(target.position, leader.position) === 1
      );
    case "targetThreatensLeader":
      return (
        target !== undefined &&
        leader !== undefined &&
        target.attack.range >= (condition.minReach ?? 1) &&
        hexDistance(target.position, leader.position) <= target.attack.range &&
        hasLineOfSight(state, target.position, leader.position)
      );
    case "targetIsLeaderFocus":
      return target !== undefined && target.id === leaderFocus(state)?.id;
    case "targetOnTerrain": {
      const ground = target ? state.arena.terrain[hexKey(target.position)] : undefined;
      return ground !== undefined && condition.terrains.includes(ground.terrain);
    }
    case "leaderIsRanged":
      return leader !== undefined && leader.attack.range >= rangedReach;
  }
}
