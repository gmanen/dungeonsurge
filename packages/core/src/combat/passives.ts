/**
 * What a unit's learned passives and reactions do. Every rule here is read
 * from the skill data (`passive` and `reaction` in skills.json); nothing
 * names a skill or a job.
 */
import {
  indexContent,
  skillAttributes,
  type Content,
  type PassiveRule,
  type ReactionRule,
  type Skill,
} from "@dungeonsurge/content";
import { hexDistance } from "../hex.ts";
import { alliesOf, hasStatusFlag } from "./query.ts";
import type { CombatState, Unit, UnitSpec } from "./types.ts";

type Learner = Pick<UnitSpec, "skills">;
type Attributes = Readonly<Record<string, number>>;

/** Value of a named attribute; 0 if the skill does not define it (validation rules that out). */
export const attribute = (attributes: Attributes, name: string): number => attributes[name] ?? 0;

/**
 * Learned skills of a kind that are in effect, in data order. A skill
 * replaced by a learned evolution (D7) is not: its evolved form is.
 */
export function skillsInEffect(content: Content, unit: Learner, kind: Skill["kind"]): Skill[] {
  const { evolvedBy } = indexContent(content);
  return content.skills.filter((skill) => {
    if (skill.kind !== kind || (unit.skills[skill.id] ?? 0) <= 0) return false;
    const evolution = evolvedBy.get(skill.id);
    return !evolution || (unit.skills[evolution.id] ?? 0) <= 0;
  });
}

export interface PassiveInEffect<T extends PassiveRule["type"]> {
  skill: Skill;
  rule: Extract<PassiveRule, { type: T }>;
  /** The skill's attributes at the unit's levels. */
  attributes: Attributes;
}

/** Every passive rule of one type the unit benefits from. */
export function passiveRules<T extends PassiveRule["type"]>(
  content: Content,
  unit: Learner,
  type: T,
): Array<PassiveInEffect<T>> {
  const out: Array<PassiveInEffect<T>> = [];
  for (const skill of skillsInEffect(content, unit, "passive")) {
    for (const rule of skill.passive ?? []) {
      if (rule.type !== type) continue;
      out.push({
        skill,
        rule: rule as Extract<PassiveRule, { type: T }>,
        attributes: skillAttributes(content, skill, unit.skills),
      });
    }
  }
  return out;
}

export interface ReactionInEffect<T extends ReactionRule["type"]> {
  skill: Skill;
  rule: Extract<ReactionRule, { type: T }>;
  attributes: Attributes;
}

/** The unit's reaction of one type that can fire now: learned and off cooldown. */
export function readyReaction<T extends ReactionRule["type"]>(
  content: Content,
  unit: Unit,
  type: T,
): ReactionInEffect<T> | null {
  for (const skill of skillsInEffect(content, unit, "reaction")) {
    if (skill.reaction?.type !== type || (unit.cooldowns[skill.id] ?? 0) > 0) continue;
    return {
      skill,
      rule: skill.reaction as Extract<ReactionRule, { type: T }>,
      attributes: skillAttributes(content, skill, unit.skills),
    };
  }
  return null;
}

/** Max HP added by passives (Toughness). */
export function passiveMaxHp(content: Content, unit: Learner): number {
  return passiveRules(content, unit, "maxHp").reduce(
    (sum, p) => sum + attribute(p.attributes, p.rule.amount),
    0,
  );
}

/** How many points of a job resource the unit can hold. 0 when no passive gives it a pool. */
export function resourceMax(content: Content, unit: Learner, resource: string): number {
  return Math.max(
    0,
    ...passiveRules(content, unit, "resource")
      .filter((p) => p.rule.resource === resource)
      .map((p) => attribute(p.attributes, p.rule.max)),
  );
}

export interface ResourcePool {
  /** Resource id, the key in `unit.resources`. */
  resource: string;
  value: number;
  max: number;
  /** The passive skill that gives the pool; its name and description explain the resource. */
  skill: string;
}

/** The job resources a unit has (momentum, devotion...), for display. */
export function unitResources(content: Content, unit: Unit): ResourcePool[] {
  const pools = new Map<string, ResourcePool>();
  for (const p of passiveRules(content, unit, "resource")) {
    const max = attribute(p.attributes, p.rule.max);
    const known = pools.get(p.rule.resource);
    if (known && known.max >= max) continue;
    pools.set(p.rule.resource, {
      resource: p.rule.resource,
      value: unit.resources[p.rule.resource] ?? 0,
      max,
      skill: p.skill.id,
    });
  }
  return [...pools.values()];
}

/**
 * Multiplier on weapon damage `target` takes thanks to guard zones: the best
 * zone among its standing, unstunned allies close enough. 1 = no zone.
 */
export function guardZoneMultiplier(content: Content, state: CombatState, target: Unit): number {
  let reduction = 0;
  for (const ally of alliesOf(state, target)) {
    if (ally.id === target.id || hasStatusFlag(ally, "stun")) continue;
    const distance = hexDistance(ally.position, target.position);
    for (const p of passiveRules(content, ally, "guardZone")) {
      if (distance > attribute(p.attributes, p.rule.radius)) continue;
      reduction = Math.max(reduction, attribute(p.attributes, p.rule.reduction));
    }
  }
  return Math.max(0, 1 - reduction);
}

/** Potency of terrain created by `source`, after its passives (a Mage's ground is stronger). */
export function terrainPotency(
  content: Content,
  source: Learner | undefined,
  potency: number,
): number {
  if (!source) return potency;
  const bonus = passiveRules(content, source, "terrainPotency").reduce(
    (sum, p) => sum + attribute(p.attributes, p.rule.bonus),
    0,
  );
  return potency * (1 + bonus);
}

/** Multiplier on skill damage from `source` against a unit standing on temporary terrain. */
export function damageOnTerrainMultiplier(content: Content, source: Learner): number {
  return (
    1 +
    passiveRules(content, source, "damageOnTerrain").reduce(
      (sum, p) => sum + attribute(p.attributes, p.rule.bonus),
      0,
    )
  );
}
