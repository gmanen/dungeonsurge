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
  changeActionPoints,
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
import type { CombatState, Unit, UnitId, UnitSpec } from "./types.ts";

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

/** A skill's payoff (D28) with its numbers worked out for a unit. */
export interface PayoffSummary {
  /** Whose statuses decide: the unit the skill is used on, or the user. */
  on: "target" | "self";
  /** Carrying any one of these is enough. */
  statuses: string[];
  /** Multiplies the skill's strikes and damage effects; 1 when the payoff adds no damage. */
  damage: number;
  /** Extra effects, applied once the skill's own are done. */
  effects: EffectSummary[];
  /** Action points given back to the user, once per use; 0 for none. */
  refund: number;
  /** The statuses that made it hold are removed afterwards. */
  consumes: boolean;
}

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
  /** Action points one use costs (D29); 0 for passives and reactions. */
  apCost: number;
  /** What the skill gains when a setup is in place (D28); absent without a payoff. */
  payoff?: PayoffSummary;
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
  const payoff = summarisePayoff(content, unit, attributes, skill);
  return {
    skill: skill.id,
    name: skill.name,
    kind: skill.kind,
    level: unit.skills[skill.id] ?? 0,
    cooldown: skill.cooldown ?? 0,
    manaCost: skill.cost?.mana ?? 0,
    apCost: skill.cost?.ap ?? 0,
    ...(payoff ? { payoff } : {}),
    attributes,
    effects: (skill.effects ?? []).map((e) => summariseEffect(content, unit, attributes, e)),
  };
}

function summarisePayoff(
  content: Content,
  unit: SkillUser,
  attributes: Readonly<Record<string, number>>,
  skill: Skill,
): PayoffSummary | null {
  const payoff = skill.payoff;
  if (!payoff) return null;
  return {
    on: payoff.on,
    statuses: [...payoff.statuses],
    damage: payoff.damage === undefined ? 1 : attribute(attributes, payoff.damage),
    effects: (payoff.effects ?? []).map((e) => summariseEffect(content, unit, attributes, e)),
    refund:
      payoff.refund === undefined
        ? 0
        : Math.max(0, Math.round(attribute(attributes, payoff.refund))),
    consumes: payoff.consumes === true,
  };
}

/**
 * The statuses that make `skill`'s payoff hold right now if `user` uses it on
 * `target` (D28): those of its list that the target carries, or the user for
 * a payoff on itself. Empty when it does not hold, or the skill has none.
 */
export function payoffStatusesHeld(
  skill: Skill,
  user: Pick<Unit, "statuses">,
  target: Pick<Unit, "statuses"> | undefined,
): string[] {
  const payoff = skill.payoff;
  const bearer = payoff?.on === "self" ? user : target;
  if (!payoff || !bearer) return [];
  return payoff.statuses.filter((id) => bearer.statuses.some((s) => s.status === id));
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
  /** The skill's payoff while its own effects resolve (D28); absent without one, and for the payoff's own effects. */
  readonly payoff?: PayoffInPlay;
}

/** A payoff during one use of its skill. */
interface PayoffInPlay {
  readonly skill: string;
  readonly summary: PayoffSummary;
  /** Who carried which of the payoff's statuses when the skill was used: what it holds on. */
  readonly held: ReadonlyMap<UnitId, string[]>;
  /** The carriers the payoff has counted for so far, in the order the skill reached them. */
  readonly paid: UnitId[];
}

/** The unit whose statuses decide whether the payoff holds when the skill reaches `unit`. */
const payoffBearer = (cast: Cast, unit: Unit): Unit =>
  cast.payoff?.summary.on === "self" ? cast.user : unit;

/** The payoff's damage multiplier on `unit`: 1 when there is none or it does not hold. */
function payoffDamage(cast: Cast, unit: Unit): number {
  const payoff = cast.payoff;
  return payoff && payoff.held.has(payoffBearer(cast, unit).id) ? payoff.summary.damage : 1;
}

/** The skill has done something to `unit`: if the payoff holds there, it now counts. */
function reach(cast: Cast, unit: Unit): void {
  const payoff = cast.payoff;
  if (!payoff) return;
  const bearer = payoffBearer(cast, unit);
  if (payoff.held.has(bearer.id) && !payoff.paid.includes(bearer.id)) payoff.paid.push(bearer.id);
}

/**
 * Once the skill's own effects are done: says where the payoff held, applies
 * its extra effects, uses the setup up and gives action points back.
 */
function settlePayoff(cast: Cast): void {
  const payoff = cast.payoff;
  if (!payoff || payoff.paid.length === 0) return;
  const { ctx, user } = cast;
  const { summary } = payoff;
  for (const id of payoff.paid) {
    ctx.events.push({
      type: "paidOff",
      unit: user.id,
      skill: payoff.skill,
      on: id,
      statuses: [...(payoff.held.get(id) ?? [])],
    });
  }

  // The payoff's own effects never pay off again.
  const { payoff: _done, struck: _struck, ...plain } = cast;
  for (const id of payoff.paid) {
    const bearer = ctx.state.units[id];
    if (!bearer) continue;
    for (const effect of summary.effects) {
      if (user.downed || hasStatusFlag(user, "stun")) break;
      applyEffect(summary.on === "self" ? plain : { ...plain, struck: bearer }, effect);
    }
  }
  if (summary.consumes) {
    for (const id of payoff.paid) {
      const bearer = ctx.state.units[id];
      if (!bearer) continue;
      for (const status of payoff.held.get(id) ?? []) removeStatus(ctx, bearer, status);
    }
  }
  if (summary.refund > 0 && !user.downed && !hasStatusFlag(user, "stun")) {
    changeActionPoints(ctx, user, summary.refund);
  }
}

/**
 * Applies a skill's effects in order. Stops early if the user goes down or
 * is stunned on the way, or if a dash is cut short.
 */
export function resolveEffects(ctx: Ctx, user: Unit, skill: Skill, target: Hex, area: Hex[]): void {
  const attributes = skillAttributes(ctx.content, skill, user.skills);
  const summary = summarisePayoff(ctx.content, user, attributes, skill);
  // A payoff is judged on the setups in place when the skill is used: what
  // the skill itself applies on the way does not count.
  let payoff: PayoffInPlay | undefined;
  if (summary) {
    const held = new Map<UnitId, string[]>();
    for (const unit of Object.values(ctx.state.units)) {
      if (unit.downed) continue;
      const carried = summary.statuses.filter((id) => unit.statuses.some((s) => s.status === id));
      if (carried.length > 0) held.set(unit.id, carried);
    }
    payoff = { skill: skill.id, summary, held, paid: [] };
  }
  const cast: Cast = {
    ctx,
    user,
    target,
    area,
    primary: unitAt(ctx.state, target),
    ...(payoff ? { payoff } : {}),
  };

  let done = true;
  for (const effect of skill.effects ?? []) {
    // Worked out one at a time: an effect can change what the next one reads (a resource spent).
    done =
      !user.downed &&
      !hasStatusFlag(user, "stun") &&
      applyEffect(cast, summariseEffect(ctx.content, user, attributes, effect));
    if (!done) break;
  }
  // A payoff on the user itself counts for any use that went through, even one that touched nobody.
  if (done && payoff?.summary.on === "self") reach(cast, user);
  settlePayoff(cast);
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
          multiplier: effect.multiplier * payoffDamage(cast, unit),
          ...(effect.flankMultiplier !== undefined
            ? { flankMultiplier: effect.flankMultiplier }
            : {}),
          alwaysHits: effect.splash,
          noCrit: effect.splash,
          noOnHit: effect.splash,
        });
        if (!outcome.hit) continue;
        // A setup on the unit aimed at is not spent on an ally that stepped in.
        if (outcome.struck.id === unit.id) reach(cast, unit);
        // What follows a hit lands on whoever was struck: an ally may have stepped in.
        for (const followUp of effect.onHit) {
          applyEffect({ ...cast, struck: outcome.struck }, followUp);
        }
      }
      return true;
    }

    case "damage":
      for (const unit of chosenUnits(cast, effect.to)) {
        const amount =
          effect.amount *
          damageSituation(ctx.content, ctx.state, user, unit) *
          payoffDamage(cast, unit);
        if (effect.to !== "self") reach(cast, unit);
        dealDamage(ctx, unit, amount, effect.kind, user);
      }
      return true;

    case "heal":
      for (const unit of chosenUnits(cast, effect.to)) {
        if (effect.to !== "self") reach(cast, unit);
        heal(ctx, unit, effect.amount, user);
      }
      return true;

    case "status":
      for (const unit of chosenUnits(cast, effect.to)) {
        if (effect.to !== "self") reach(cast, unit);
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
        reach(cast, unit);
        pushUnit(ctx, unit, hexDirection(user.position, unit.position), effect.distance);
      }
      return true;

    case "cleanse":
      for (const unit of chosenUnits(cast, effect.to)) {
        if (effect.to !== "self") reach(cast, unit);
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
