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

/**
 * The action-combat variant (GDD 6.8, "Action combat (A/B prototype)"): the
 * same fight in real time. Time is counted in turns of `secondsPerTurn`, so
 * every duration in the other data (cooldowns, statuses, terrain) and every
 * per-turn number (action points, movement, mana, damage over time) keeps its
 * meaning. Drafts to tune by playtest.
 */
export const ActionRulesSchema = z.strictObject({
  /** Length of one simulation step. The fight advances in steps of exactly this. */
  tickSeconds: z.number().positive().max(0.1),
  /** One turn of the turn-based rules lasts this long in real time. */
  secondsPerTurn: z.number().positive(),
  /** Walking speed in hexes per second = movement (hexes per turn) * perMovement. */
  speed: z.strictObject({ perMovement: z.number().positive() }),
  /**
   * Action points come back one whole point at a time: a character (with
   * `combat.actionPoints.perTurn`) gets one every `secondsPerPoint`; a unit
   * with more or fewer points per turn (a monster, Inspired, Stunned) refills
   * in proportion. A unit holds at most its per-turn points times `bankTurns`.
   */
  actionPoints: z.strictObject({
    bankTurns: z.number().min(1),
    secondsPerPoint: z.number().positive(),
  }),
  /**
   * Seconds between starting an attack or a skill and its effect:
   * base + perAp * its cost in action points, plus `area` for a skill that
   * covers more than one hex (its pattern is shown on the ground meanwhile),
   * times monsterFactor for monsters
   * (their blows are telegraphed so the player can step out of the way).
   */
  windup: z.strictObject({
    base: z.number().nonnegative(),
    perAp: z.number().nonnegative(),
    area: z.number().nonnegative(),
    monsterFactor: z.number().min(1),
  }),
  /** The dodge: a quick dash of `hexes` lasting `seconds`, during which aimed blows miss. */
  dodge: z.strictObject({
    hexes: PositiveInt,
    seconds: z.number().positive(),
    cooldown: z.number().positive(),
  }),
  /** false: weapon strikes always hit, and only stepping away or dodging avoids them. */
  hitRoll: z.boolean(),
  /** How often a unit played by the AI reconsiders what it is doing, in seconds. */
  aiThinkSeconds: z.number().positive(),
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
  /** Mana comes back in full between fights. */
  manaRefillsAfterFight: z.boolean(),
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
    /** A fight is played on the hexes within this many of where it starts. Monster groups at home within it join. */
    fightRadius: PositiveInt,
    /** The party has escaped when no fighting monster has seen it for this long, or the leader reaches the fight's edge. */
    escapeSeconds: z.number().positive(),
    /** Companions keep within this many hexes of the leader while exploring. */
    followDistance: PositiveInt,
    /** A companion does something with a prop of its interests at most this often, each. */
    ambientSeconds: z.number().positive(),
    /** Walking speed while exploring, times the fight walking speed. */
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
  action: ActionRulesSchema,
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
export type ActionRules = z.infer<typeof ActionRulesSchema>;
export type RunRules = z.infer<typeof RunRulesSchema>;
export type Rules = z.infer<typeof RulesSchema>;
