/**
 * What using an active skill does. A skill's `effects` (skills.json) are
 * first worked out into plain numbers for the user (`summariseEffect`), then
 * applied. Tooltips read the same numbers through `skillSummary`, so what
 * the player is told is what happens.
 */
import {
  indexContent,
  skillAttributes,
  type Content,
  type DamageKind,
  type EffectWhere,
  type EffectWho,
  type FollowUpEffect,
  type Skill,
  type SkillEffect,
} from "@dungeonsurge/content";
import { hexDirection, hexDistance, hexKey, type Hex } from "../hex.ts";
import { weaponStrike } from "./attack.ts";
import type { Ctx } from "./context.ts";
import {
  applyStatus,
  dealDamage,
  gainResource,
  heal,
  pushUnit,
  removeStatus,
  setResource,
  setTerrain,
} from "./effects.ts";
import { attackDamage, damageAfterArmor } from "./formulas.ts";
import { dashPath, travel } from "./movement.ts";
import { attribute, damageOnTerrainMultiplier, terrainPotency } from "./passives.ts";
import { hasStatusFlag, unitAt } from "./query.ts";
import { statusDamageMultiplier } from "./statuses.ts";
import type { CombatState, Unit, UnitSpec } from "./types.ts";

/**
 * One effect of a skill with its numbers worked out for a unit: level
 * scaling, evolutions (D10), stats and the unit's own passives are in;
 * what depends on the target (armor, facing, statuses) is not.
 */
export type EffectSummary =
  | {
      type: "strike";
      to: EffectWho;
      /** Share of weapon damage. */
      multiplier: number;
      /** Damage of a normal hit before the target's armor. */
      damage: number;
      /** Extra multiplier from the target's flank or rear. */
      flankMultiplier?: number;
      /** Strikes at most this many units. */
      limit?: number;
      /** Cannot miss or crit, no gear on-hit effects. */
      splash: boolean;
      /** What follows for each unit the strike hit. */
      onHit: EffectSummary[];
    }
  | {
      type: "damage";
      to: EffectWho;
      kind: DamageKind;
      /** Before the target's armor, with the resource the unit holds now. */
      amount: number;
      /** Set when the damage grows with a resource: `amount` includes `perPoint` per point held. */
      perResource?: { resource: string; perPoint: number };
    }
  | { type: "heal"; to: EffectWho; amount: number }
  | {
      type: "status";
      to: EffectWho;
      status: string;
      turns: number;
      potency: number;
      charges?: number;
    }
  | { type: "terrain"; at: EffectWhere; terrain: string; turns: number; potency: number }
  | { type: "push"; to: EffectWho; distance: number }
  | { type: "cleanse"; to: EffectWho; statuses: string[] }
  | { type: "gainResource"; resource: string; amount: number }
  | { type: "spendResource"; resource: string }
  | { type: "dash"; gain?: { resource: string; perHex: number } };

/** What the numbers of a skill depend on. A `UnitSpec` is enough; resources count when present. */
export type SkillUser = Pick<UnitSpec, "skills" | "stats" | "attack"> & {
  readonly resources?: Readonly<Record<string, number>>;
};

export interface SkillSummary {
  skill: string;
  name: string;
  kind: Skill["kind"];
  /** The unit's level in the skill; 0 when it has not learned it. */
  level: number;
  /** In the unit's own turns; 0 = none. */
  cooldown: number;
  manaCost: number;
  /** Every attribute at the unit's levels, with what the skill inherits from the one it evolves (D10). */
  attributes: Record<string, number>;
  /** Active skills: each effect with its numbers worked out for this unit, in order. */
  effects: EffectSummary[];
}

/**
 * The resolved numbers of a skill for a unit, for tooltips and for the AI.
 * To preview another level, pass the unit with that level in `skills`.
 * Null for an unknown skill.
 */
export function skillSummary(
  content: Content,
  unit: SkillUser,
  skillId: string,
): SkillSummary | null {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return null;
  const attributes = skillAttributes(content, skill, unit.skills);
  return {
    skill: skill.id,
    name: skill.name,
    kind: skill.kind,
    level: unit.skills[skill.id] ?? 0,
    cooldown: skill.cooldown ?? 0,
    manaCost: skill.cost?.mana ?? 0,
    attributes,
    effects: (skill.effects ?? []).map((e) => summariseEffect(content, unit, attributes, e)),
  };
}

const wholeTurns = (value: number): number => Math.max(1, Math.floor(value));
const count = (value: number): number => Math.max(0, Math.floor(value));

function summariseEffect(
  content: Content,
  unit: SkillUser,
  attributes: Readonly<Record<string, number>>,
  effect: SkillEffect | FollowUpEffect,
): EffectSummary {
  const value = (name: string): number => attribute(attributes, name);
  const statBonus = (stat: string | undefined): number =>
    stat === undefined ? 0 : (unit.stats[stat] ?? 0) * content.rules.combat.damage.statScale;

  switch (effect.type) {
    case "strike": {
      const multiplier = [effect.multiplier ?? []].flat().reduce((m, name) => m * value(name), 1);
      return {
        type: "strike",
        to: effect.to ?? "target",
        multiplier,
        damage: attackDamage(content, unit.attack, unit.stats, multiplier),
        ...(effect.flankMultiplier !== undefined
          ? { flankMultiplier: value(effect.flankMultiplier) }
          : {}),
        ...(effect.limit !== undefined ? { limit: count(value(effect.limit)) } : {}),
        splash: effect.splash === true,
        onHit:
          "onHit" in effect
            ? (effect.onHit ?? []).map((e) => summariseEffect(content, unit, attributes, e))
            : [],
      };
    }
    case "damage": {
      const perPoint = value(effect.amount);
      const points =
        effect.perResource === undefined ? 1 : (unit.resources?.[effect.perResource] ?? 0);
      return {
        type: "damage",
        to: effect.to ?? "target",
        kind: effect.kind,
        amount: perPoint * points + statBonus(effect.scalesWith),
        ...(effect.perResource !== undefined
          ? { perResource: { resource: effect.perResource, perPoint } }
          : {}),
      };
    }
    case "heal":
      return {
        type: "heal",
        to: effect.to ?? "target",
        amount: value(effect.amount) + statBonus(effect.scalesWith),
      };
    case "status":
      return {
        type: "status",
        to: effect.to ?? "target",
        status: effect.status,
        turns: wholeTurns(value(effect.turns)),
        potency: effect.potency === undefined ? 1 : value(effect.potency),
        ...(effect.charges !== undefined
          ? { charges: Math.max(1, count(value(effect.charges))) }
          : {}),
      };
    case "terrain":
      return {
        type: "terrain",
        at: effect.at ?? "target",
        terrain: effect.terrain,
        turns: wholeTurns(value(effect.turns)),
        potency: terrainPotency(
          content,
          unit,
          effect.potency === undefined ? 1 : value(effect.potency),
        ),
      };
    case "push":
      return { type: "push", to: effect.to ?? "target", distance: count(value(effect.distance)) };
    case "cleanse":
      return { type: "cleanse", to: effect.to ?? "target", statuses: [...effect.statuses] };
    case "gainResource":
      return { type: "gainResource", resource: effect.resource, amount: value(effect.amount) };
    case "spendResource":
      return { type: "spendResource", resource: effect.resource };
    case "dash":
      return {
        type: "dash",
        ...(effect.gain
          ? { gain: { resource: effect.gain.resource, perHex: value(effect.gain.perHex) } }
          : {}),
      };
  }
}

/**
 * Everything about the situation that multiplies a skill's `damage` effect:
 * statuses on the user, and its passives against a target standing on
 * temporary terrain (a Mage's burning ground).
 */
function damageSituation(content: Content, state: CombatState, user: Unit, target: Unit): number {
  const standsOnTerrain = hexKey(target.position) in state.arena.terrain;
  return (
    statusDamageMultiplier(content, user, "damageDealt") *
    (standsOnTerrain ? damageOnTerrainMultiplier(content, user) : 1)
  );
}

/**
 * Damage a skill's `damage` effect of `amount` (as `skillSummary` gives it)
 * from `user` would deal to `target` right now, after armor. Counts statuses
 * on both and the user's passives; the counterpart of `strikeEstimate` for
 * damage that does not come from the weapon.
 */
export function damageEstimate(
  content: Content,
  state: CombatState,
  user: Unit,
  target: Unit,
  amount: number,
  kind: DamageKind,
): number {
  const scaled =
    amount *
    damageSituation(content, state, user, target) *
    statusDamageMultiplier(content, target, "damageTaken");
  return damageAfterArmor(content, scaled, target.armor, kind);
}

// ---------------------------------------------------------------------------

/** One use of a skill while it resolves. */
interface Cast {
  readonly ctx: Ctx;
  readonly user: Unit;
  readonly target: Hex;
  readonly area: Hex[];
  /** The unit that stood on the targeted hex when the skill was used. */
  readonly primary: Unit | undefined;
  /** Inside `onHit`: the unit the strike just hit. */
  readonly struck?: Unit;
}

/**
 * Applies a skill's effects in order. Stops early if the user goes down or
 * is stunned on the way, or if a dash is cut short.
 */
export function resolveEffects(ctx: Ctx, user: Unit, skill: Skill, target: Hex, area: Hex[]): void {
  const attributes = skillAttributes(ctx.content, skill, user.skills);
  const cast: Cast = { ctx, user, target, area, primary: unitAt(ctx.state, target) };
  for (const effect of skill.effects ?? []) {
    if (user.downed || hasStatusFlag(user, "stun")) return;
    // Worked out one at a time: an effect can change what the next one reads (a resource spent).
    if (!applyEffect(cast, summariseEffect(ctx.content, user, attributes, effect))) return;
  }
}

/** The standing units an effect applies to, in a fixed order. */
function chosenUnits(cast: Cast, who: EffectWho): Unit[] {
  const { ctx, user } = cast;
  const inArea = (keep: (unit: Unit) => boolean): Unit[] =>
    cast.area.flatMap((h) => {
      const unit = unitAt(ctx.state, h);
      return unit && keep(unit) ? [unit] : [];
    });

  switch (who) {
    case "self":
      return user.downed ? [] : [user];
    case "target": {
      const unit = cast.struck ?? cast.primary;
      return unit && !unit.downed ? [unit] : [];
    }
    case "enemies":
      return inArea((u) => u.team !== user.team);
    case "allies":
      return inArea((u) => u.team === user.team);
    case "otherEnemies":
      return inArea(
        (u) => u.team !== user.team && u.id !== cast.primary?.id && u.id !== cast.struck?.id,
      );
  }
}

/** Applies one worked-out effect. Returns false when the rest of the skill must not happen. */
function applyEffect(cast: Cast, effect: EffectSummary): boolean {
  const { ctx, user } = cast;

  switch (effect.type) {
    case "strike": {
      let units = chosenUnits(cast, effect.to);
      if (effect.limit !== undefined) {
        const distance = (u: Unit) => hexDistance(user.position, u.position);
        units = units
          .sort((a, b) => distance(a) - distance(b) || (a.id < b.id ? -1 : 1))
          .slice(0, effect.limit);
      }
      for (const unit of units) {
        if (user.downed || hasStatusFlag(user, "stun")) break;
        if (unit.downed) continue;
        const outcome = weaponStrike(ctx, user, unit, {
          multiplier: effect.multiplier,
          ...(effect.flankMultiplier !== undefined
            ? { flankMultiplier: effect.flankMultiplier }
            : {}),
          alwaysHits: effect.splash,
          noCrit: effect.splash,
          noOnHit: effect.splash,
        });
        if (!outcome.hit) continue;
        // What follows a hit lands on whoever was struck: an ally may have stepped in.
        for (const followUp of effect.onHit) {
          applyEffect({ ...cast, struck: outcome.struck }, followUp);
        }
      }
      return true;
    }

    case "damage":
      for (const unit of chosenUnits(cast, effect.to)) {
        const amount = effect.amount * damageSituation(ctx.content, ctx.state, user, unit);
        dealDamage(ctx, unit, amount, effect.kind, user);
      }
      return true;

    case "heal":
      for (const unit of chosenUnits(cast, effect.to)) heal(ctx, unit, effect.amount, user);
      return true;

    case "status":
      for (const unit of chosenUnits(cast, effect.to)) {
        applyStatus(
          ctx,
          unit,
          {
            status: effect.status,
            turns: effect.turns,
            potency: effect.potency,
            ...(effect.charges !== undefined ? { charges: effect.charges } : {}),
          },
          user,
        );
      }
      return true;

    case "terrain":
      for (const h of effect.at === "area" ? cast.area : [cast.target]) {
        setTerrain(ctx, h, effect, user);
      }
      return true;

    case "push":
      for (const unit of chosenUnits(cast, effect.to)) {
        if (unit.id === user.id) continue;
        pushUnit(ctx, unit, hexDirection(user.position, unit.position), effect.distance);
      }
      return true;

    case "cleanse":
      for (const unit of chosenUnits(cast, effect.to)) {
        for (const status of effect.statuses) {
          if (unit.statuses.some((s) => s.status === status)) removeStatus(ctx, unit, status);
        }
      }
      return true;

    case "gainResource":
      gainResource(ctx, user, effect.resource, effect.amount);
      return true;

    case "spendResource":
      setResource(ctx, user, effect.resource, 0);
      return true;

    case "dash": {
      const path = cast.primary && dashPath(ctx.state, user, cast.primary.position);
      if (!path) return false;
      const entered = travel(ctx, user, path, { free: true });
      if (effect.gain) gainResource(ctx, user, effect.gain.resource, entered * effect.gain.perHex);
      return entered === path.length - 1 && !user.downed && !hasStatusFlag(user, "stun");
    }
  }
}
