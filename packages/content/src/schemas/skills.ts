import { z } from "zod";
import { Color, Id, NonNegInt, PositiveInt, ScalingSchema } from "./common.ts";

/**
 * Targeting is described in terms both turn-based hex and an action-combat
 * client could read (D17): who, how far, what area.
 */
export const TargetingSchema = z.strictObject({
  target: z.enum(["enemy", "ally", "self", "ground"]),
  /** In hexes. 0 = self. */
  range: NonNegInt,
  area: z.strictObject({
    shape: z.enum(["single", "adjacent", "radius", "line", "cone"]),
    size: NonNegInt,
  }),
  /** Only units carrying this tag can be aimed at ("undead" for Mend Bones). */
  tag: Id.optional(),
});

/** "physical" is reduced by armor; "magic" and "pure" are not. */
export const DamageKindSchema = z.enum(["physical", "magic", "pure"]);

/**
 * A number in an effect is never written inline: it is the NAME of one of
 * the skill's `attributes`, so it scales with the skill's level and keeps
 * stacking through evolutions (D10).
 */
const Attr = z.string().min(1);

/**
 * Which units an effect applies to:
 * - `target`: the unit on the targeted hex (inside `onHit`: the unit just struck)
 * - `self`: the user
 * - `enemies` / `allies`: every enemy / ally of the user in the skill's area
 * - `otherEnemies`: enemies in the area except the target
 */
export const EffectWhoSchema = z.enum(["target", "self", "enemies", "allies", "otherEnemies"]);

/** Which hexes a terrain effect covers: the targeted hex or the whole area. */
export const EffectWhereSchema = z.enum(["target", "area"]);

const strikeFields = {
  type: z.literal("strike"),
  to: EffectWhoSchema.optional(),
  /** Multiplies the weapon damage. Several names multiply together. Default 1. */
  multiplier: z.union([Attr, z.array(Attr).min(1)]).optional(),
  /** Extra multiplier when the strike comes from the target's flank or rear. */
  flankMultiplier: Attr.optional(),
  /** Strikes at most this many units, nearest to the user first. */
  limit: Attr.optional(),
  /** A follow-through: cannot miss or crit, and carries no gear on-hit effects. */
  splash: z.boolean().optional(),
};

/** One weapon strike per chosen unit: hit roll, crit, weapon damage, gear on-hit effects. */
const StrikeEffectSchema = z.strictObject(strikeFields);

/** Damage that does not come from the weapon: `amount` (times a resource), plus a stat. */
const DamageEffectSchema = z.strictObject({
  type: z.literal("damage"),
  to: EffectWhoSchema.optional(),
  amount: Attr,
  kind: DamageKindSchema,
  /** Stat id added to the amount, times `rules.combat.damage.statScale`. */
  scalesWith: Id.optional(),
  /** Resource id: `amount` is dealt once per point the user holds. */
  perResource: Id.optional(),
});

const HealEffectSchema = z.strictObject({
  type: z.literal("heal"),
  to: EffectWhoSchema.optional(),
  amount: Attr,
  /** Stat id added to the amount, times `rules.combat.damage.statScale`. */
  scalesWith: Id.optional(),
});

const StatusEffectSchema = z.strictObject({
  type: z.literal("status"),
  to: EffectWhoSchema.optional(),
  status: Id,
  /** In the bearer's turns, rounded down, at least 1. */
  turns: Attr,
  /** Default 1. */
  potency: Attr.optional(),
  /** For statuses that are used up by striking (a coated blade). */
  charges: Attr.optional(),
});

const TerrainEffectSchema = z.strictObject({
  type: z.literal("terrain"),
  at: EffectWhereSchema.optional(),
  terrain: Id,
  /** In rounds, rounded down, at least 1. */
  turns: Attr,
  /** Default 1. */
  potency: Attr.optional(),
});

/** Pushes the chosen units directly away from the user. */
const PushEffectSchema = z.strictObject({
  type: z.literal("push"),
  to: EffectWhoSchema.optional(),
  distance: Attr,
});

/** The user gains a job resource, up to its pool. */
const GainResourceEffectSchema = z.strictObject({
  type: z.literal("gainResource"),
  resource: Id,
  amount: Attr,
});

/** The user spends all of a job resource. */
const SpendResourceEffectSchema = z.strictObject({
  type: z.literal("spendResource"),
  resource: Id,
});

/** Removes these statuses from the chosen units. */
const CleanseEffectSchema = z.strictObject({
  type: z.literal("cleanse"),
  to: EffectWhoSchema.optional(),
  statuses: z.array(Id).min(1),
});

/**
 * The user runs in a straight line to the hex next to the targeted enemy.
 * Nothing may stand in the way. If the run is cut short (a trap on the way),
 * the rest of the skill does not happen.
 */
const DashEffectSchema = z.strictObject({
  type: z.literal("dash"),
  /** Resource gained per hex run. */
  gain: z.strictObject({ resource: Id, perHex: Attr }).optional(),
});

/** What can follow a strike that hit. */
export const FollowUpEffectSchema = z.discriminatedUnion("type", [
  StrikeEffectSchema,
  DamageEffectSchema,
  HealEffectSchema,
  StatusEffectSchema,
  TerrainEffectSchema,
  PushEffectSchema,
  CleanseEffectSchema,
  GainResourceEffectSchema,
  SpendResourceEffectSchema,
]);

/**
 * What an active skill does, in order. A small set of primitives the rules
 * core implements; everything specific to a skill is in the data.
 */
export const SkillEffectSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...strikeFields,
    /** Applied for each unit this strike hit; nothing happens on a miss. */
    onHit: z.array(FollowUpEffectSchema).min(1).optional(),
  }),
  DamageEffectSchema,
  HealEffectSchema,
  StatusEffectSchema,
  TerrainEffectSchema,
  PushEffectSchema,
  CleanseEffectSchema,
  GainResourceEffectSchema,
  SpendResourceEffectSchema,
  DashEffectSchema,
]);

/** Something that must be true for an active skill to be usable. */
export const SkillRequirementSchema = z.discriminatedUnion("type", [
  /** The user holds at least one point of the resource. */
  z.strictObject({ type: z.literal("resource"), resource: Id }),
  /** No enemy stands next to the user. */
  z.strictObject({ type: z.literal("noEnemyAdjacent") }),
]);

/**
 * One condition of a trigger. "The leader" is the player's own character
 * (D21); "the target" is the unit on the hex the skill is aimed at.
 */
export const TriggerConditionSchema = z.discriminatedUnion("type", [
  /** The target carries at least one of these statuses. */
  z.strictObject({ type: z.literal("targetHasStatus"), statuses: z.array(Id).min(1) }),
  /** The target has less than this share of its HP left (0.5 = under half). */
  z.strictObject({ type: z.literal("targetHpBelow"), ratio: Attr }),
  /** The target is the leader. */
  z.strictObject({ type: z.literal("targetIsLeader") }),
  /** The target stands next to the leader. */
  z.strictObject({ type: z.literal("targetAdjacentToLeader") }),
  /**
   * The target's basic attack reaches the leader from where the target
   * stands. `minReach` keeps to attackers whose basic attack reaches at
   * least that far (2 = ranged attackers only).
   */
  z.strictObject({ type: z.literal("targetThreatensLeader"), minReach: PositiveInt.optional() }),
  /** The target is the enemy the leader attacked last. */
  z.strictObject({ type: z.literal("targetIsLeaderFocus") }),
  /** The target stands on one of these terrains. */
  z.strictObject({ type: z.literal("targetOnTerrain"), terrains: z.array(Id).min(1) }),
  /** The leader fights at range: its basic attack reaches at least 2 hexes. */
  z.strictObject({ type: z.literal("leaderIsRanged") }),
  /** The target carries none of these statuses (so a setup is not laid twice). */
  z.strictObject({ type: z.literal("targetLacksStatus"), statuses: z.array(Id).min(1) }),
  /**
   * D28: the leader can exploit this skill. It holds when a skill in the
   * leader's loadout has a `payoff` on one of the statuses this skill applies.
   * A companion only lays the setups its leader has a use for.
   */
  z.strictObject({ type: z.literal("leaderExploits") }),
]);

/**
 * D23: WHEN a companion uses an active skill, as a rule the player can read.
 * Every condition must hold. The conditions are part of the skill: the rules
 * core refuses to aim it at anything else, whoever gives the command. Write
 * the skill's `description` as the whole rule: "When ..., ...".
 */
export const TriggerSchema = z.array(TriggerConditionSchema).min(1);

/**
 * D28: what a skill gains when a setup is in place. The payoff holds for a
 * unit the skill is used on when that unit (`on: "target"`), or the user
 * (`on: "self"`), carried one of `statuses` at the moment the skill was used.
 * Who put the status there does not matter: a companion, the user, the ground.
 * Write it in the skill's `description` as its own sentence: "Payoff: ...".
 */
export const PayoffSchema = z.strictObject({
  on: z.enum(["target", "self"]),
  statuses: z.array(Id).min(1),
  /** Multiplies the damage of the skill's strikes and damage effects on that unit (1.5 = +50%). */
  damage: Attr.optional(),
  /**
   * Extra effects, once the skill's own are done. With `on: "target"` they
   * are applied once per unit the payoff held for, and "target" is that unit.
   */
  effects: z.array(FollowUpEffectSchema).min(1).optional(),
  /** Action points given back to the user, once per use of the skill. */
  refund: Attr.optional(),
  /** The setup is used up: the statuses that made the payoff hold are removed afterwards. */
  consumes: z.boolean().optional(),
});

/** What a learned passive does, all the time. */
export const PassiveRuleSchema = z.discriminatedUnion("type", [
  /** More max HP, applied when the fight starts. */
  z.strictObject({ type: z.literal("maxHp"), amount: Attr }),
  /** Gives the unit a job resource that holds up to `max` points. */
  z.strictObject({ type: z.literal("resource"), resource: Id, max: Attr }),
  /** Gains the resource for each hex walked. */
  z.strictObject({ type: z.literal("gainOnMove"), resource: Id, perHex: Attr }),
  /** Gains the resource each time the unit restores HP with a heal. */
  z.strictObject({ type: z.literal("gainOnHeal"), resource: Id, amount: Attr }),
  /** A weapon strike that hits spends all of the resource: +`perPoint` damage (0.1 = 10%) each. */
  z.strictObject({ type: z.literal("strikeBonus"), resource: Id, perPoint: Attr }),
  /** Weapon strikes from the target's flank or rear deal more (0.15 = +15%). */
  z.strictObject({ type: z.literal("flanking"), flank: Attr, rear: Attr }),
  /** Allies within `radius` hexes take less damage from weapon strikes (0.15 = -15%). */
  z.strictObject({ type: z.literal("guardZone"), radius: Attr, reduction: Attr }),
  /** Terrain this unit creates is stronger (0.5 = +50% potency). */
  z.strictObject({ type: z.literal("terrainPotency"), bonus: Attr }),
  /** Skill damage against a unit standing on temporary terrain is higher (0.25 = +25%). */
  z.strictObject({ type: z.literal("damageOnTerrain"), bonus: Attr }),
]);

/** When and how a reaction skill fires. It then goes on its `cooldown`. */
export const ReactionRuleSchema = z.discriminatedUnion("type", [
  /** A weapon strike that hits the bearer from the front loses `ratio` of its damage. */
  z.strictObject({ type: z.literal("block"), ratio: Attr }),
  /**
   * A weapon strike hits an ally within `range` hexes: the bearer takes
   * `share` of the damage in its place, then strikes back at `counter` times
   * weapon damage if the attacker is in reach.
   */
  z.strictObject({ type: z.literal("guard"), range: Attr, share: Attr, counter: Attr }),
  /**
   * Guard for the leader (D22): an enemy aims a weapon strike at the leader
   * while the leader has no block ready, and the bearer is within `range`
   * hexes of the leader. The bearer rushes to a free hex next to the leader
   * (unless it stands there already) and takes the strike in the leader's
   * place; its own block can then stop part of it.
   */
  z.strictObject({ type: z.literal("intercept"), range: Attr }),
]);

export const SkillSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Owning job. Omitted for skills granted by gear or used by monsters. */
  job: Id.optional(),
  kind: z.enum(["active", "passive", "reaction"]),
  /** D10: typically 1 or about 5. */
  maxLevel: PositiveInt,
  /** D10: prerequisites inside the same job tree. */
  prerequisites: z.array(z.strictObject({ skill: Id, level: PositiveInt })),
  /** D7, D10: the skill this one evolves (replaces) from an earlier job. */
  evolves: Id.optional(),
  /**
   * Known at level 1 by every character who holds the skill's job: it costs no
   * points and takes no loadout slot. Used for job signature mechanics (GDD 6.8).
   */
  innate: z.boolean().optional(),
  description: z.string().min(1),
  targeting: TargetingSchema.optional(),
  /**
   * In the user's own turns: 1 = usable every turn, 2 = every other turn.
   * 0 or omitted = no cooldown. For a reaction, 1 = once per round.
   */
  cooldown: NonNegInt.optional(),
  /**
   * Active skills: what using the skill costs. `ap` are action points (D29):
   * 1 to 2 for a setup, 3 for a standard skill, more for a strong one.
   */
  cost: z.strictObject({ ap: PositiveInt, mana: PositiveInt.optional() }).optional(),
  /** Named, level-scaled numbers the combat rules read. */
  attributes: z.record(z.string(), ScalingSchema),
  /** Active skills: what using the skill does, in order. */
  effects: z.array(SkillEffectSchema).min(1).optional(),
  /** Active skills: what must be true to use the skill. */
  requires: z.array(SkillRequirementSchema).min(1).optional(),
  /** Active skills: when a companion uses the skill, and what it may be aimed at (D23). */
  trigger: TriggerSchema.optional(),
  /** Active skills: what the skill gains when a setup is in place (D28). */
  payoff: PayoffSchema.optional(),
  /** Passive skills: what the skill does all the time. */
  passive: z.array(PassiveRuleSchema).min(1).optional(),
  /** Reaction skills: when and how the skill fires. */
  reaction: ReactionRuleSchema.optional(),
});

/**
 * Yes-or-no rules of a status:
 * - `root`: cannot move
 * - `stun`: loses its turns, cannot react
 * - `taunt`: can only aim attacks and enemy-targeted skills at whoever applied it
 * - `hidden`: enemies cannot aim at it; ends when it attacks or uses a skill,
 *   or when an enemy moves next to it
 */
export const StatusFlagSchema = z.enum(["root", "stun", "taunt", "hidden"]);

/** Numeric rules of a status. Each is scaled by the `potency` of the status on the unit. */
export const StatusRuleSchema = z.discriminatedUnion("type", [
  /** Loses `potency` HP of this kind at the start of each of its turns. */
  z.strictObject({ type: z.literal("damageOverTime"), kind: DamageKindSchema }),
  /** Movement changes by `potency * perPotency` hexes (never below 1). */
  z.strictObject({ type: z.literal("movement"), perPotency: z.number() }),
  /** Damage dealt is multiplied by `1 + potency * perPotency`. */
  z.strictObject({ type: z.literal("damageDealt"), perPotency: z.number() }),
  /** Damage taken is multiplied by `1 + potency * perPotency`. */
  z.strictObject({ type: z.literal("damageTaken"), perPotency: z.number() }),
  /** Hit chance of weapon strikes changes by `potency * perPotency`. */
  z.strictObject({ type: z.literal("hitChance"), perPotency: z.number() }),
  /** Action points per turn change by `potency * perPotency`, rounded, never below 0 (D29). */
  z.strictObject({ type: z.literal("actionPoints"), perPotency: z.number() }),
  /**
   * The bearer's weapon hits apply `status` to their target for `turns`, at
   * this status's potency. Each hit uses one charge when the status has charges.
   */
  z.strictObject({ type: z.literal("coating"), status: Id, turns: PositiveInt }),
]);

/**
 * A job resource (momentum, devotion...): points a unit builds and spends
 * during a fight. What builds and spends it is in the skills; this is how it
 * is shown. A unit holds a resource once a passive gives it a pool for it.
 */
export const ResourceSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  description: z.string().min(1),
});

/** A temporary condition on a unit (bleed, slow, a blessing...). */
export const StatusSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  description: z.string().min(1),
  /** Whether it helps or hurts its bearer. Drives UI colour and AI choices. */
  polarity: z.enum(["buff", "debuff"]),
  flags: z.array(StatusFlagSchema).min(1).optional(),
  rules: z.array(StatusRuleSchema).min(1).optional(),
  /**
   * What characters say about this status in a fight, shown as text for now
   * (a voice line later): `setup` when one of them lays it for an ally who
   * can exploit it, `payoff` when an ally cashes in on it. `{user}` and
   * `{target}` are replaced by names. One line is picked per use.
   */
  callouts: z
    .strictObject({
      setup: z.array(z.string().min(1)).min(1),
      payoff: z.array(z.string().min(1)).min(1),
    })
    .optional(),
});

/** When a terrain rule applies: a unit steps onto the hex, or starts its turn on it. */
export const TerrainTriggerSchema = z.enum(["enter", "turnStart"]);

export const TerrainRuleSchema = z.discriminatedUnion("type", [
  /** Deals the terrain's `potency` as damage of this kind. */
  z.strictObject({
    type: z.literal("damage"),
    on: z.array(TerrainTriggerSchema).min(1),
    kind: DamageKindSchema,
  }),
  /** Applies a status. Its potency is the terrain's unless given here. */
  z.strictObject({
    type: z.literal("status"),
    on: z.array(TerrainTriggerSchema).min(1),
    status: Id,
    turns: PositiveInt,
    potency: z.number().optional(),
  }),
]);

/** A temporary effect on a hex (burning ground, ice...). */
export const TerrainSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  description: z.string().min(1),
  /** Movement spent to step onto the hex. Default 1. */
  moveCost: PositiveInt.optional(),
  /** A trap: the terrain disappears once one of its rules has affected a unit. */
  consumed: z.boolean().optional(),
  rules: z.array(TerrainRuleSchema).min(1).optional(),
  /**
   * What laying this terrain over another one gives instead of simply
   * replacing it. `becomes: null` leaves the hex bare (fire and ice cancel).
   */
  reactions: z
    .array(z.strictObject({ with: Id, becomes: Id.nullable() }))
    .min(1)
    .optional(),
});

export type Targeting = z.infer<typeof TargetingSchema>;
export type DamageKind = z.infer<typeof DamageKindSchema>;
export type EffectWho = z.infer<typeof EffectWhoSchema>;
export type EffectWhere = z.infer<typeof EffectWhereSchema>;
export type FollowUpEffect = z.infer<typeof FollowUpEffectSchema>;
export type SkillEffect = z.infer<typeof SkillEffectSchema>;
export type SkillRequirement = z.infer<typeof SkillRequirementSchema>;
export type TriggerCondition = z.infer<typeof TriggerConditionSchema>;
export type Payoff = z.infer<typeof PayoffSchema>;
export type PassiveRule = z.infer<typeof PassiveRuleSchema>;
export type ReactionRule = z.infer<typeof ReactionRuleSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
export type StatusFlag = z.infer<typeof StatusFlagSchema>;
export type StatusRule = z.infer<typeof StatusRuleSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type TerrainTrigger = z.infer<typeof TerrainTriggerSchema>;
export type TerrainRule = z.infer<typeof TerrainRuleSchema>;
export type Terrain = z.infer<typeof TerrainSchema>;
