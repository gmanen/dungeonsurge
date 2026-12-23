import { z } from "zod";
import { AttackSchema, NonNegInt, PositiveInt } from "./common.ts";

/**
 * What stats are worth. Formulas live in the rules core
 * (`packages/core/src/combat/formulas.ts`); how fights play is in combat.json.
 * All values are drafts to tune by playtest.
 */
export const CombatRulesSchema = z.strictObject({
  /** The player's character walks base + AGI * perAgi hexes a second, at most max. */
  speed: z.strictObject({ base: z.number(), perAgi: z.number(), max: z.number().positive() }),
  /** Max HP = base + CON * perCon + level * perLevel. */
  hp: z.strictObject({ base: z.number(), perCon: z.number(), perLevel: z.number() }),
  /** Damage = (attack damage + stat * statScale) * multipliers - armor * armorReduction, at least minimum. */
  damage: z.strictObject({
    statScale: z.number(),
    armorReduction: z.number(),
    minimum: z.number(),
  }),
  /** A heal with a stat behind it gives this much more per point (0.05 = +5%). */
  healPerStat: z.number().nonnegative(),
  /** Basic attack of a character with no weapon. */
  unarmed: AttackSchema,
  /** Degrees between the way a target looks and the attacker from which a blow is on its flank, or its back. */
  facing: z.strictObject({
    flank: z.number().positive().max(180),
    rear: z.number().positive().max(180),
  }),
});

/** M2, one run (D16, GDD 6.7). Drafts to tune by playtest. */
export const RunRulesSchema = z.strictObject({
  /** The run clock (D3), in minutes of dungeon time. */
  minutes: z.strictObject({
    /** Walking into the next room. */
    move: z.number().nonnegative(),
    /** Each fight, plus one per `fightSecondsPerMinute` of fight time. */
    fight: z.number().nonnegative(),
    fightSecondsPerMinute: z.number().positive(),
    /** A rest (a ration, or a camp). */
    rest: z.number().nonnegative(),
    /** Surveying a room. */
    survey: z.number().nonnegative(),
    /** About how long a run lasts (D16: about 30 minutes of play). Shown, not enforced. */
    baseline: z.number().positive(),
  }),
  /** After a won fight, a downed character stands up with this share of max HP. */
  downedHpAfterWin: z.number().positive().max(1),
  /** D16: fleeing a fight abandons this share of the items in the pack (rounded up), picked at random. */
  fleeLootLost: z.number().min(0).max(1),
  /** D16: an injury lasts between these many runs. */
  injuryRuns: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  /** XP for each monster defeated = its level times this; an elite gives `eliteXpFactor` times more. */
  xpPerMonsterLevel: z.number().nonnegative(),
  eliteXpFactor: z.number().positive(),
  /** XP to go from level L to L + 1 = base + perLevel * L (D8: each level is one job point). */
  xpToLevel: z.strictObject({ base: PositiveInt, perLevel: NonNegInt }),
  /** Exploring in real time (Guillaume, 18 Dec 2026). Distances in hexes, times in seconds. */
  explore: z.strictObject({
    /** Every character carries a torch: hexes within this many of them are lit. */
    torchRadius: PositiveInt,
    /** The party sees lit hexes in its line of sight up to this far. Unlit hexes only next to someone. */
    sightRange: PositiveInt,
    /** A monster notices a party member it can see (always lit: torches) this close. */
    monsterSight: PositiveInt,
    /** The party has got away when its leader is this far from every monster of the fight. */
    escapeDistance: PositiveInt,
    /** The party has escaped when no fighting monster has seen it for this long. */
    escapeSeconds: z.number().positive(),
    /** Companions keep within this many hexes of the leader while exploring. */
    followDistance: PositiveInt,
    /** A companion does something with a prop of its interests at most this often, each. */
    ambientSeconds: z.number().positive(),
    /** Walking speed while exploring, times the walking speed in fights. */
    walkFactor: z.number().positive(),
    /** In a room, companions wander about the leader instead of trailing it. */
    roam: z.strictObject({
      /** Hexes from the leader a companion may wander. */
      radius: PositiveInt,
      /** Hexes kept between a companion's spot and anyone else's. */
      spacing: PositiveInt,
      /** Wandering speed, times its walking speed. */
      pace: z.number().positive().max(1),
      /** Seconds it stays at a spot before wandering on. */
      rest: z.strictObject({ min: z.number().nonnegative(), max: z.number().nonnegative() }),
      /** How often such a rest is spent on something to do (idles.json) rather than standing about. */
      idleChance: z.number().min(0).max(1),
      /** How much likelier a companion's own habits are than what everyone does. */
      habitWeight: z.number().positive(),
    }),
    /** Seconds a companion spends at a prop it toys with. */
    interactSeconds: z.number().positive(),
    /** Another companion this close (hexes) makes a companion at a prop say something aloud. */
    chatRange: PositiveInt,
    /** Dungeon minutes per second of exploring (the run clock, D3). */
    minutesPerSecond: z.number().nonnegative(),
  }),
});

export const RulesSchema = z.strictObject({
  /** D20: active skills a character can take into a run. */
  loadoutLimit: PositiveInt,
  /** Characters in a party: the player's own character plus its companions (D21). */
  party: z.strictObject({ size: PositiveInt }),
  character: z.strictObject({
    /** Value of every stat before job bonuses and gear. */
    baseStat: z.number(),
    /** D8: points gained per character level. */
    pointsPerLevel: PositiveInt,
  }),
  combat: CombatRulesSchema,
  run: RunRulesSchema,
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
export type RunRules = z.infer<typeof RunRulesSchema>;
export type Rules = z.infer<typeof RulesSchema>;
