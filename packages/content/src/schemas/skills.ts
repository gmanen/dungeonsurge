import { z } from "zod";
import { Color, Id, PositiveInt, ScaledSchema, StatusSymbol } from "./common.ts";
import { AppliedStatusSchema, LaidGroundSchema, MoveSchema, Seconds } from "./moves.ts";

/** "physical" is reduced by armor; "magic" and "pure" are not. */
export const DamageKindSchema = z.enum(["physical", "magic", "pure"]);

/**
 * When a companion or a monster uses a skill (D23). The player's character
 * uses its own when the player says so. Write the skill's `description` as
 * the whole rule: "When ..., ...".
 */
export const SkillUseSchema = z.discriminatedUnion("when", [
  /** The player has just left one of these statuses on an enemy: follow up on it. */
  z.strictObject({ when: z.literal("answer"), statuses: z.array(Id).min(1) }),
  /** Now and then, on the enemy the player fights, when a skill of the player's pays off on what this leaves. */
  z.strictObject({ when: z.literal("open") }),
  /** Somebody on its side has less than this share of its health. */
  z.strictObject({ when: z.literal("hurt"), below: z.number().positive().max(1) }),
  /** Somebody on its side has one of the statuses this takes away. */
  z.strictObject({ when: z.literal("ailing") }),
  /** Somebody on its side is fighting and does not have what this gives. */
  z.strictObject({ when: z.literal("fighting") }),
  /** A big blow is coming and others cannot get out of its way: a shield. */
  z.strictObject({ when: z.literal("shelter") }),
  /** Enough enemies stand together and somebody can cover it: a long spell. */
  z.strictObject({ when: z.literal("crowd") }),
  /** In place of a plain attack, on an enemy for which all of this holds. */
  z.strictObject({
    when: z.literal("attack"),
    /** It has less than this share of its health. */
    below: z.number().positive().max(1).optional(),
    /** It is after an ally and stands close to them. */
    crowding: z.boolean().optional(),
    /** Monsters: only once it has itself less than this share of its health. */
    wounded: z.number().positive().max(1).optional(),
  }),
]);

/** What a learned passive does, all the time. */
export const PassiveRuleSchema = z.discriminatedUnion("type", [
  /** More max HP. */
  z.strictObject({ type: z.literal("maxHp"), amount: ScaledSchema }),
  /** Blows on the target's flank or back deal more (0.15 = +15%). */
  z.strictObject({ type: z.literal("flanking"), flank: ScaledSchema, rear: ScaledSchema }),
  /** Allies within `radius` hexes take less damage (0.15 = -15%). */
  z.strictObject({ type: z.literal("guardZone"), radius: ScaledSchema, reduction: ScaledSchema }),
  /** Stops this share of a blow from the front, once every so many seconds. */
  z.strictObject({ type: z.literal("block"), share: ScaledSchema, every: Seconds }),
  /** The ground it leaves is stronger (0.5 = +50%). */
  z.strictObject({ type: z.literal("groundPotency"), bonus: ScaledSchema }),
  /** More damage to whoever stands on burning, frozen... ground (0.25 = +25%). */
  z.strictObject({ type: z.literal("damageOnGround"), bonus: ScaledSchema }),
  /** The next dodge comes this many seconds sooner. For the player's character: nobody else dodges. */
  z.strictObject({ type: z.literal("dodge"), sooner: ScaledSchema }),
  /** Notices hidden things in a run more often (1 = twice as often). */
  z.strictObject({ type: z.literal("notice"), bonus: ScaledSchema }),
]);

/** What a mastery changes: every blow of the combo, only its last one, the heavy attack (with what follows it) or the special one. */
export const MasteredSchema = z.enum(["basic", "last", "heavy", "special"]);

/** How a point in a type of weapon changes its attacks. Shares are on top of what the attack does (0.1 = +10%). */
export const MasteryRuleSchema = z.strictObject({
  of: MasteredSchema,
  /** A share more damage, reach (or radius), and a share less time before it lands. */
  power: ScaledSchema.optional(),
  reach: ScaledSchema.optional(),
  quicker: ScaledSchema.optional(),
  /** Seconds sooner that it is ready again. */
  sooner: ScaledSchema.optional(),
  /** Seconds longer: the statuses it leaves (a parry's too), the ground it leaves, the moment a parry holds. */
  lasts: ScaledSchema.optional(),
  ground: ScaledSchema.optional(),
  parries: ScaledSchema.optional(),
  /** Hexes more: how far it throws back, and how far a shot bursts. */
  push: ScaledSchema.optional(),
  bursts: ScaledSchema.optional(),
  /** So many shots more at once, and so many times more on the same place. */
  shots: ScaledSchema.optional(),
  times: ScaledSchema.optional(),
  /** A larger share of health healed, and more damage from behind. */
  heals: ScaledSchema.optional(),
  behind: ScaledSchema.optional(),
  /** Statuses and ground it leaves from now on. */
  applies: z.array(AppliedStatusSchema).min(1).optional(),
  leaves: LaidGroundSchema.optional(),
});

export const SkillSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Owning job. Omitted for skills granted by gear or used by monsters. */
  job: Id.optional(),
  /** The type of weapon (weapons.json) it is a mastery of, in place of a job: learned with the same points (D45). */
  weapon: Id.optional(),
  /** Active: used in a fight, it has a `move`. Passive: always at work. */
  kind: z.enum(["active", "passive"]),
  /** D10: typically 1 or about 5. */
  maxLevel: PositiveInt,
  /** D10: prerequisites inside the same job tree. */
  prerequisites: z.array(z.strictObject({ skill: Id, level: PositiveInt })),
  /** D7, D10: the skill this one evolves (replaces) from an earlier job. Its levels keep counting. */
  evolves: Id.optional(),
  /**
   * Known at level 1 by every character who holds the skill's job: it costs no
   * points. Used for job signature mechanics (GDD 6.8).
   */
  innate: z.boolean().optional(),
  description: z.string().min(1),
  /** Active skills: what it does. */
  move: MoveSchema.optional(),
  /** Active skills of companions and monsters: when they use it. */
  use: SkillUseSchema.optional(),
  /** Companions and monsters: not in the first seconds of a fight. */
  after: Seconds.optional(),
  /** Passive skills: what it does all the time. */
  passive: z.array(PassiveRuleSchema).min(1).optional(),
  /** Masteries: how they change the attacks of their weapon. */
  mastery: z.array(MasteryRuleSchema).min(1).optional(),
});

/**
 * Yes-or-no rules of a status:
 * - `root`: cannot walk
 * - `stun`: cannot do anything
 * - `taunt`: only goes for whoever applied it
 * - `hidden`: enemies do not see it; ends when it strikes or is struck
 */
export const StatusFlagSchema = z.enum(["root", "stun", "taunt", "hidden"]);

/** Numeric rules of a status. Each is scaled by the `potency` of the status on the unit. */
export const StatusRuleSchema = z.discriminatedUnion("type", [
  /** Loses `potency` HP every `damageOverTimeEvery` seconds (combat.json). */
  z.strictObject({ type: z.literal("damageOverTime"), kind: DamageKindSchema }),
  /** Walking speed is multiplied by `1 + potency * perPotency`. */
  z.strictObject({ type: z.literal("speed"), perPotency: z.number() }),
  /** Damage dealt is multiplied by `1 + potency * perPotency`. */
  z.strictObject({ type: z.literal("damageDealt"), perPotency: z.number() }),
  /** Damage taken is multiplied by `1 + potency * perPotency`. */
  z.strictObject({ type: z.literal("damageTaken"), perPotency: z.number() }),
  /** Skills come back `potency * perPotency` faster (0.3 = 30%). */
  z.strictObject({ type: z.literal("cooldowns"), perPotency: z.number() }),
  /**
   * The bearer's weapon hits leave `status` on their target for `seconds`, at
   * this status's potency. Each hit uses one charge when the status has charges.
   */
  z.strictObject({ type: z.literal("coating"), status: Id, seconds: z.number().positive() }),
]);

/** A temporary condition on a unit (bleed, slow, a blessing...). */
export const StatusSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  /** What is drawn on its badge. */
  symbol: StatusSymbol,
  description: z.string().min(1),
  /** Whether it helps or hurts its bearer. */
  polarity: z.enum(["buff", "debuff"]),
  flags: z.array(StatusFlagSchema).min(1).optional(),
  rules: z.array(StatusRuleSchema).min(1).optional(),
  /**
   * What a companion without a line of its own says about this status:
   * `setup` when it opens an enemy with it, `payoff` when it follows up on
   * it. `{target}` is replaced by a name. One line is picked per use.
   */
  callouts: z
    .strictObject({
      setup: z.array(z.string().min(1)).min(1),
      payoff: z.array(z.string().min(1)).min(1),
    })
    .optional(),
});

/** Ground a move leaves (burning, frozen...): enemies of whoever left it get its status while they stand on it. */
export const TerrainSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The kind of magic it is drawn as (looks.json). */
  look: Id,
  description: z.string().min(1),
  /** What standing on it gives, and for how long after stepping off. */
  status: Id,
  seconds: z.number().positive(),
  /** A trap: gone once it has caught somebody. */
  consumed: z.boolean().optional(),
  /** Ground that this one puts out where they meet (ice and fire). */
  cancels: z.array(Id).min(1).optional(),
});

export type DamageKind = z.infer<typeof DamageKindSchema>;
export type SkillUse = z.infer<typeof SkillUseSchema>;
export type PassiveRule = z.infer<typeof PassiveRuleSchema>;
export type MasteryRule = z.infer<typeof MasteryRuleSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type StatusFlag = z.infer<typeof StatusFlagSchema>;
export type StatusRule = z.infer<typeof StatusRuleSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type Terrain = z.infer<typeof TerrainSchema>;
