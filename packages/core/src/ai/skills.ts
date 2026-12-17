/**
 * How the AI reads a skill. It never looks at skill ids: it reads what the
 * data says the skill does, the same way a different combat client would
 * (D17):
 *
 * - who it is aimed at, how far and over which area (`targeting`);
 * - what it costs: action points, cooldown, mana, what it `requires`;
 * - its `effects`, in order: strikes, damage, heals, statuses, terrain,
 *   pushes, dashes and job resources gained or spent;
 * - its `payoff`: what it gains when a setup is in place (D28).
 *
 * The numbers of each effect come from the engine (`skillSummary`), worked
 * out for the unit: its level in the skill, what the skill inherits from the
 * one it evolves, its stats and its passives. What a status or a terrain then
 * does is read from statuses.json and terrains.json when an action is weighed
 * (`value.ts`).
 */
import {
  indexContent,
  type Content,
  type EffectWho,
  type FollowUpEffect,
  type Skill,
  type SkillEffect,
  type Targeting,
} from "@dungeonsurge/content";
import { skillSummary, type EffectSummary, type PayoffSummary } from "../combat/skill-effects.ts";
import type { Unit } from "../combat/types.ts";

export type SkillUse =
  /** Hurts the enemies it reaches: weapon strikes or damage. */
  | "damage"
  /** Does something else to enemies or to the ground: roots, taunts, slows, traps... */
  | "control"
  /** Restores HP to its user's side. */
  | "heal"
  /** Makes allies better for a while. */
  | "buff"
  /** Only affects its user: a stance, a coating, hiding, a resource... */
  | "prepare";

/** What a skill is, whoever uses it. Read from the data once per skill. */
export interface SkillShape {
  readonly id: string;
  readonly skill: Skill;
  readonly targeting: Targeting;
  /** What the skill is mainly for. Its worth in a given spot comes from its effects. */
  readonly use: SkillUse;
  readonly cooldown: number;
  readonly mana: number;
  /** Action points one use costs (D29). */
  readonly ap: number;
  /** True when the area can cover more than one hex. */
  readonly wide: boolean;
  /** How far from the aimed hex the area can stretch, in hexes. */
  readonly spread: number;
  /** True when using it runs the user up to its target. */
  readonly dashes: boolean;
  /** True when it can be used next to an enemy. */
  readonly worksInMelee: boolean;
  /** True when it hurts enemies without a job resource to spend: something to fight with turn after turn. */
  readonly hurtsFreely: boolean;
}

/** A skill as one unit would use it: its shape, plus each effect with its numbers for that unit. */
export interface SkillRead extends SkillShape {
  readonly effects: readonly EffectSummary[];
  /** What it gains when one of its setups is in place (D28), with its numbers; null without a payoff. */
  readonly payoff: PayoffSummary | null;
}

/** Whose side the units an effect applies to are on, seen from the user. */
type Side = "foes" | "friends" | "self";

function sideOf(who: EffectWho, aim: Targeting["target"], struck: Side | undefined): Side {
  switch (who) {
    case "self":
      return "self";
    case "enemies":
    case "otherEnemies":
      return "foes";
    case "allies":
      return "friends";
    case "target":
      // Inside `onHit` the target is whoever the strike hit.
      if (struck !== undefined) return struck;
      return aim === "ally" ? "friends" : aim === "self" ? "self" : "foes";
  }
}

function classify(content: Content, skill: Skill, targeting: Targeting) {
  const { statuses } = indexContent(content);
  let hurts = false;
  let hurtsFreely = false;
  let heals = false;
  let hinders = false;
  let helps = false;
  let dashes = false;

  const visit = (effect: SkillEffect | FollowUpEffect, struck?: Side): void => {
    switch (effect.type) {
      case "strike": {
        const side = sideOf(effect.to ?? "target", targeting.target, struck);
        if (side === "foes") hurts = hurtsFreely = true;
        if ("onHit" in effect) for (const next of effect.onHit ?? []) visit(next, side);
        return;
      }
      case "damage":
        if (sideOf(effect.to ?? "target", targeting.target, struck) !== "foes") return;
        hurts = true;
        if (effect.perResource === undefined) hurtsFreely = true;
        return;
      case "heal":
        if (sideOf(effect.to ?? "target", targeting.target, struck) !== "foes") heals = true;
        return;
      case "status": {
        const side = sideOf(effect.to ?? "target", targeting.target, struck);
        const good = statuses.get(effect.status)?.polarity === "buff";
        if (side === "foes" && !good) hinders = true;
        if (side === "friends" && good) helps = true;
        return;
      }
      case "push":
        if (sideOf(effect.to ?? "target", targeting.target, struck) === "foes") hinders = true;
        return;
      case "cleanse":
        if (sideOf(effect.to ?? "target", targeting.target, struck) === "friends") helps = true;
        return;
      case "terrain":
        hinders = true;
        return;
      case "dash":
        dashes = true;
        return;
      case "gainResource":
      case "spendResource":
        return;
    }
  };
  for (const effect of skill.effects ?? []) visit(effect);

  const use: SkillUse = hurts
    ? "damage"
    : heals
      ? "heal"
      : hinders
        ? "control"
        : helps
          ? "buff"
          : "prepare";
  const requires = skill.requires ?? [];
  return {
    use,
    dashes,
    worksInMelee: !requires.some((r) => r.type === "noEnemyAdjacent"),
    hurtsFreely: hurtsFreely && !requires.some((r) => r.type === "resource"),
  };
}

const shapes = new WeakMap<Content, Map<string, SkillShape | null>>();

/** The shape of an active skill, or null if `skillId` is not one. */
export function skillShape(content: Content, skillId: string): SkillShape | null {
  let known = shapes.get(content);
  if (!known) shapes.set(content, (known = new Map()));
  let shape = known.get(skillId);
  if (shape === undefined) {
    const skill = indexContent(content).skills.get(skillId);
    const targeting = skill?.targeting;
    if (!skill || skill.kind !== "active" || !targeting) {
      shape = null;
    } else {
      const wide = targeting.area.shape !== "single";
      shape = {
        id: skill.id,
        skill,
        targeting,
        cooldown: skill.cooldown ?? 0,
        mana: skill.cost?.mana ?? 0,
        ap: skill.cost?.ap ?? 0,
        wide,
        spread: wide ? Math.max(1, targeting.area.size) : 0,
        ...classify(content, skill, targeting),
      };
    }
    known.set(skillId, shape);
  }
  return shape;
}

/** The shapes of the active skills in the unit's loadout, in loadout order. */
export function loadoutShapes(content: Content, unit: Unit): SkillShape[] {
  const out: SkillShape[] = [];
  for (const id of unit.loadout) {
    const shape = (unit.skills[id] ?? 0) > 0 ? skillShape(content, id) : null;
    if (shape) out.push(shape);
  }
  return out;
}

/** The skill as the AI understands it for this unit, or null if it is not an active skill the unit knows. */
export function readSkill(content: Content, unit: Unit, skillId: string): SkillRead | null {
  const shape = (unit.skills[skillId] ?? 0) > 0 ? skillShape(content, skillId) : null;
  if (!shape) return null;
  const summary = skillSummary(content, unit, skillId);
  return { ...shape, effects: summary?.effects ?? [], payoff: summary?.payoff ?? null };
}

/** Every active skill in the unit's loadout, in loadout order. */
export function readLoadout(content: Content, unit: Unit): SkillRead[] {
  const out: SkillRead[] = [];
  for (const id of unit.loadout) {
    const read = readSkill(content, unit, id);
    if (read) out.push(read);
  }
  return out;
}

/** True when the skill is aimed at the user's own side. */
export const isHelpful = (shape: SkillShape): boolean =>
  shape.use === "heal" || shape.use === "buff" || shape.use === "prepare";
