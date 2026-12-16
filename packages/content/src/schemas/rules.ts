import { z } from "zod";
import { AttackSchema, NonNegInt, PositiveInt } from "./common.ts";

/**
 * Tuning numbers. Formulas live in the rules core (`packages/core/src/combat/formulas.ts`);
 * every coefficient they use lives here. All values are drafts to tune by playtest.
 */
export const CombatRulesSchema = z.strictObject({
  /**
   * D29: action points (AP). A unit spends them during its turn on basic
   * attacks and skills, in any order and as many as they pay for. Movement is
   * a separate budget. What is left at the end of the turn is lost.
   */
  actionPoints: z.strictObject({
    /** AP per turn of a character, and of a monster that does not set its own. */
    perTurn: PositiveInt,
    /** Cost of a basic attack whose weapon (or monster) does not set its own. */
    attack: PositiveInt,
  }),
  /** Hexes per turn = floor(base + AGI * perAgi), capped at max. */
  movement: z.strictObject({ base: z.number(), perAgi: z.number(), max: PositiveInt }),
  /** Max HP = base + CON * perCon + level * perLevel. */
  hp: z.strictObject({ base: z.number(), perCon: z.number(), perLevel: z.number() }),
  /** Max mana = base + INT * perInt + SPI * perSpi; regen per turn = regenBase + SPI * regenPerSpi. */
  mana: z.strictObject({
    base: z.number(),
    perInt: z.number(),
    perSpi: z.number(),
    regenBase: z.number(),
    regenPerSpi: z.number(),
  }),
  /** Initiative each round = AGI * perAgi + a roll of 1..roll. Highest acts first. */
  initiative: z.strictObject({ perAgi: z.number(), roll: PositiveInt }),
  /** Damage = (attack damage + stat * statScale) * multipliers - armor * armorReduction, at least minimum. */
  damage: z.strictObject({
    statScale: z.number(),
    armorReduction: z.number(),
    minimum: z.number(),
  }),
  /** Hit chance = base + (attacker DEX - defender AGI) * perPoint, clamped to [min, max]. */
  hit: z.strictObject({
    base: z.number(),
    perPoint: z.number(),
    min: z.number().min(0).max(1),
    max: z.number().min(0).max(1),
  }),
  /** Crit chance = base + DEX * perDex; a crit multiplies damage. */
  crit: z.strictObject({ base: z.number(), perDex: z.number(), multiplier: z.number() }),
  /** Basic attack of a character with no weapon. */
  unarmed: AttackSchema,
  /**
   * Where a hit comes from, counted in sixths of a turn between the way the
   * target faces and the attacker (0 = straight ahead, 3 = directly behind):
   * from `flankFrom` it is a flank hit, from `rearFrom` a rear hit.
   */
  facing: z.strictObject({
    flankFrom: z.number().int().min(1).max(3),
    rearFrom: z.number().int().min(1).max(3),
  }),
});

export const RulesSchema = z.strictObject({
  /** D20: active skills a character can take into a run. */
  loadoutLimit: PositiveInt,
  /** Characters in a party: the player's own character plus its companions (D21). */
  party: z.strictObject({ size: PositiveInt }),
  /** How companions read the fight (D23). Drafts to tune by playtest. */
  companions: z.strictObject({
    /** A basic attack that reaches this far or further is a ranged one ("your leader fights at range"). */
    rangedReach: PositiveInt,
    /** With no rule to apply and nobody to attack, a companion stays within this many hexes of its leader. */
    followDistance: PositiveInt,
  }),
  character: z.strictObject({
    /** Value of every stat before job bonuses and gear. */
    baseStat: z.number(),
    /** D8: points gained per character level. */
    pointsPerLevel: PositiveInt,
  }),
  combat: CombatRulesSchema,
  /** D14 elites: thresholds in wins against players, and what being an elite adds. */
  elite: z.strictObject({
    winsToElite: PositiveInt,
    winsForExtraSkill: PositiveInt,
    winsToBoss: PositiveInt,
    /** Added to every stat of an elite. */
    statBonus: z.number(),
    /** Added to an elite's level. */
    levelBonus: NonNegInt,
  }),
});

export type CombatRules = z.infer<typeof CombatRulesSchema>;
export type Rules = z.infer<typeof RulesSchema>;
