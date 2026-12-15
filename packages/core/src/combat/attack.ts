import type { Content, Skill } from "@dungeonsurge/content";
import { hexDirection, hexDistance } from "../hex.ts";
import type { Ctx } from "./context.ts";
import {
  applyOnHit,
  applyStatus,
  dealDamage,
  removeFlagged,
  setResource,
  useStatusCharge,
} from "./effects.ts";
import { attackArc, attackDamage, critChance, damageAfterArmor, hitChance } from "./formulas.ts";
import { attribute, guardZoneMultiplier, passiveRules, readyReaction } from "./passives.ts";
import { alliesOf, hasLineOfSight, hasStatusFlag } from "./query.ts";
import { statusDamageMultiplier, statusHitChance, statusRules } from "./statuses.ts";
import type { CombatState, Unit } from "./types.ts";

export interface AttackOptions {
  /** Multiplies the weapon damage (skills). Default 1. */
  multiplier?: number;
  /** Extra multiplier when the strike comes from the target's flank or rear (Backstab). */
  flankMultiplier?: number;
  /** Skip the hit roll. Default false. */
  alwaysHits?: boolean;
  /** Never a critical hit. Default false. */
  noCrit?: boolean;
  /** Skip gear on-hit effects and weapon coatings. Default false. */
  noOnHit?: boolean;
  /** The strike is itself a reaction (a counter): no ally guards its target. */
  isReaction?: boolean;
}

export interface AttackOutcome {
  hit: boolean;
  crit: boolean;
  /** Damage the target actually took. */
  damage: number;
}

/** Chance that a weapon strike hits, with the attacker's statuses (Blessed). */
export function strikeHitChance(content: Content, attacker: Unit, target: Unit): number {
  const { min, max } = content.rules.combat.hit;
  const chance =
    hitChance(content, attacker.stats, target.stats) + statusHitChance(content, attacker);
  return Math.max(min, Math.min(max, chance));
}

/**
 * Everything about the situation that multiplies a weapon hit: the side it
 * comes from (flanking passives, Backstab), job resources it spends
 * (momentum), statuses on the attacker and guard zones around the target.
 */
function strikeSituation(
  content: Content,
  state: CombatState,
  attacker: Unit,
  target: Unit,
  options: AttackOptions,
): { multiplier: number; spends: string[] } {
  let multiplier = 1;
  const spends: string[] = [];

  const arc = attackArc(content, attacker.position, target);
  if (arc !== "front") {
    multiplier *= options.flankMultiplier ?? 1;
    for (const p of passiveRules(content, attacker, "flanking")) {
      multiplier *= 1 + attribute(p.attributes, arc === "rear" ? p.rule.rear : p.rule.flank);
    }
  }
  for (const p of passiveRules(content, attacker, "strikeBonus")) {
    const points = attacker.resources[p.rule.resource] ?? 0;
    if (points <= 0) continue;
    multiplier *= 1 + points * attribute(p.attributes, p.rule.perPoint);
    spends.push(p.rule.resource);
  }
  multiplier *= statusDamageMultiplier(content, attacker, "damageDealt");
  multiplier *= guardZoneMultiplier(content, state, target);
  return { multiplier, spends };
}

/**
 * Damage a weapon strike from `attacker` would deal to `target` right now on
 * a normal hit, after armor. Counts the attacker's position and facing rules,
 * momentum, statuses on both and guard zones; does not count crits or misses
 * (`strikeHitChance`), nor an ally's guard. With `withBlock`, the share the
 * target's own block would stop right now is taken off (`blockShare`).
 */
export function strikeEstimate(
  content: Content,
  state: CombatState,
  attacker: Unit,
  target: Unit,
  options: { multiplier?: number; flankMultiplier?: number; withBlock?: boolean } = {},
): number {
  const situation = strikeSituation(content, state, attacker, target, options);
  let raw = attackDamage(
    content,
    attacker.attack,
    attacker.stats,
    (options.multiplier ?? 1) * situation.multiplier,
  );
  if (options.withBlock) raw *= 1 - blockShare(content, attacker, target);
  const scaled = raw * statusDamageMultiplier(content, target, "damageTaken");
  return damageAfterArmor(content, scaled, target.armor, "physical");
}

/**
 * One weapon strike from attacker to target: turn to face, roll to hit, roll
 * a crit, work out the damage (positional bonuses, momentum, statuses, guard
 * zones), let the defenders react (block, guard), deal physical damage, then
 * apply gear on-hit effects and weapon coatings.
 * Basic attacks and weapon-based skills both go through here.
 */
export function weaponStrike(
  ctx: Ctx,
  attacker: Unit,
  target: Unit,
  options: AttackOptions = {},
): AttackOutcome {
  attacker.facing = hexDirection(attacker.position, target.position);
  // Striking gives a hidden unit away.
  removeFlagged(ctx, attacker, "hidden");

  const hit =
    options.alwaysHits === true || ctx.rng.chance(strikeHitChance(ctx.content, attacker, target));
  const crit =
    hit && options.noCrit !== true && ctx.rng.chance(critChance(ctx.content, attacker.stats));
  ctx.events.push({ type: "attacked", unit: attacker.id, target: target.id, hit, crit });
  if (!hit) return { hit, crit, damage: 0 };

  const situation = strikeSituation(ctx.content, ctx.state, attacker, target, options);
  for (const resource of situation.spends) setResource(ctx, attacker, resource, 0);
  const critMultiplier = crit ? ctx.content.rules.combat.crit.multiplier : 1;
  let raw = attackDamage(
    ctx.content,
    attacker.attack,
    attacker.stats,
    (options.multiplier ?? 1) * critMultiplier * situation.multiplier,
  );

  // Reactions of the defending side: the target's own block, then an ally's
  // guard. A counter can be blocked but nobody guards against it, so guards
  // never answer each other.
  const block = readyBlock(ctx.content, attacker, target);
  if (block) {
    react(ctx, target, block.skill);
    raw *= 1 - block.share;
  }
  const guard = options.isReaction ? null : guardFor(ctx, target, raw);
  if (guard) raw -= guard.amount;

  const damage = dealDamage(ctx, target, raw, "physical", attacker);
  if (guard) dealDamage(ctx, guard.unit, guard.amount, "physical", attacker);

  if (!options.noOnHit) {
    for (const effect of attacker.onHit) {
      if (target.downed) break;
      if (ctx.rng.chance(effect.chance)) applyOnHit(ctx, attacker, target, effect.apply);
    }
    for (const { instance, rule } of statusRules(ctx.content, attacker, "coating")) {
      if (target.downed) break;
      applyStatus(
        ctx,
        target,
        { status: rule.status, turns: rule.turns, potency: instance.potency },
        attacker,
      );
      useStatusCharge(ctx, attacker, instance.status);
    }
  }

  if (guard && !guard.unit.downed && !attacker.downed && inWeaponReach(ctx, guard.unit, attacker)) {
    weaponStrike(ctx, guard.unit, attacker, { multiplier: guard.counter, isReaction: true });
  }
  return { hit, crit, damage };
}

const inWeaponReach = (ctx: Ctx, attacker: Unit, target: Unit): boolean =>
  hexDistance(attacker.position, target.position) <= attacker.attack.range &&
  hasLineOfSight(ctx.state, attacker.position, target.position);

/** A reaction fires: it is announced and goes on cooldown (1 = ready again on the unit's next turn). */
function react(ctx: Ctx, unit: Unit, skill: { id: string; cooldown?: number | undefined }): void {
  ctx.events.push({ type: "reacted", unit: unit.id, skill: skill.id });
  if (skill.cooldown) unit.cooldowns[skill.id] = skill.cooldown;
}

/**
 * Share of a weapon strike from `attacker` that `target` would block right
 * now: its block reaction, when it is ready, the target is not stunned and
 * the hit comes from the front. 0 = no block.
 */
export const blockShare = (content: Content, attacker: Unit, target: Unit): number =>
  readyBlock(content, attacker, target)?.share ?? 0;

/** The block reaction `target` would answer a strike from `attacker` with, and the share it stops. */
function readyBlock(
  content: Content,
  attacker: Unit,
  target: Unit,
): { skill: Skill; share: number } | null {
  if (hasStatusFlag(target, "stun")) return null;
  if (attackArc(content, attacker.position, target) !== "front") return null;
  const block = readyReaction(content, target, "block");
  if (!block) return null;
  const share = Math.max(0, Math.min(1, attribute(block.attributes, block.rule.ratio)));
  return { skill: block.skill, share };
}

/**
 * The ally that steps in for `target`: the first standing, unstunned ally in
 * range whose guard reaction is ready. It takes `amount` of the hit and may
 * counter at `counter` times weapon damage.
 */
function guardFor(
  ctx: Ctx,
  target: Unit,
  raw: number,
): { unit: Unit; amount: number; counter: number } | null {
  for (const ally of alliesOf(ctx.state, target)) {
    if (ally.id === target.id || hasStatusFlag(ally, "stun")) continue;
    const guard = readyReaction(ctx.content, ally, "guard");
    if (!guard) continue;
    const range = attribute(guard.attributes, guard.rule.range);
    if (hexDistance(ally.position, target.position) > range) continue;
    react(ctx, ally, guard.skill);
    const share = Math.max(0, Math.min(1, attribute(guard.attributes, guard.rule.share)));
    return {
      unit: ally,
      amount: raw * share,
      counter: attribute(guard.attributes, guard.rule.counter),
    };
  }
  return null;
}
