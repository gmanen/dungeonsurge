import { hexDirection } from "../hex.ts";
import type { Ctx } from "./context.ts";
import { applyOnHit, dealDamage } from "./effects.ts";
import { attackDamage, critChance, hitChance } from "./formulas.ts";
import type { Unit } from "./types.ts";

export interface AttackOptions {
  /** Multiplies the weapon damage (skills). Default 1. */
  multiplier?: number;
  /** Skip the hit roll. Default false. */
  alwaysHits?: boolean;
  /** Skip gear on-hit effects. Default false. */
  noOnHit?: boolean;
}

export interface AttackOutcome {
  hit: boolean;
  crit: boolean;
  /** Damage the target actually took. */
  damage: number;
}

/**
 * One weapon strike from attacker to target: turn to face, roll to hit, roll
 * a crit, deal physical damage, then roll each on-hit effect from gear.
 * Basic attacks and weapon-based skills both go through here.
 */
export function weaponStrike(
  ctx: Ctx,
  attacker: Unit,
  target: Unit,
  options: AttackOptions = {},
): AttackOutcome {
  attacker.facing = hexDirection(attacker.position, target.position);

  const hit =
    options.alwaysHits === true ||
    ctx.rng.chance(hitChance(ctx.content, attacker.stats, target.stats));
  const crit = hit && ctx.rng.chance(critChance(ctx.content, attacker.stats));
  ctx.events.push({ type: "attacked", unit: attacker.id, target: target.id, hit, crit });
  if (!hit) return { hit, crit, damage: 0 };

  const critMultiplier = crit ? ctx.content.rules.combat.crit.multiplier : 1;
  const raw = attackDamage(
    ctx.content,
    attacker.attack,
    attacker.stats,
    (options.multiplier ?? 1) * critMultiplier,
  );
  const damage = dealDamage(ctx, target, raw, "physical", attacker);

  if (!options.noOnHit) {
    for (const effect of attacker.onHit) {
      if (target.downed) break;
      if (ctx.rng.chance(effect.chance)) applyOnHit(ctx, attacker, target, effect.apply);
    }
  }
  return { hit, crit, damage };
}
