import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";
import { AttackMoveSchema, Distance, Seconds } from "./moves.ts";

/**
 * How fights play (GDD 6.8, "Openings"): everybody moves freely, the player's
 * character answers at once and the others act seldom.
 */

/**
 * A type of weapon (weapons.json) and its own attacks, moves of combat.json.
 * Items name their type in `attack.type`; jobs say which types they allow.
 */
export const WeaponTypeSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** How it fights, in a sentence for the player. */
  about: z.string().min(1),
  /** The player's character: one after the other, then from the first again. */
  basic: z.array(Id).min(1),
  /** Held: a slower, stronger one. Absent (for now): holding strings the basic ones together. */
  heavy: Id.optional(),
  /** Its own trick, with a cooldown. */
  special: Id.optional(),
  /** A companion's single blow. */
  strike: Id,
});

/** How companions think. Scores are around 1: `commit` is what the current plan is worth on top. */
export const MindsSchema = z.strictObject({
  thinkSeconds: z.number().positive(),
  commit: z.number().min(0),
  /** Chance's share in every score, so fights do not repeat. */
  wander: z.number().min(0),
  /** A move that takes this long to come is a long one: its caster wants cover. */
  longCast: z.number().positive(),
  /** A blow of this power that sweeps an area is a big one: get out, or get behind a shield. */
  bigBlow: z.number().positive(),
  /**
   * Smaller blows: a companion notices some of them (a share of plain ones, and
   * of the others), `react` seconds after they are aimed, and steps out of their way.
   */
  sidestep: z.strictObject({
    react: Seconds,
    plain: z.number().min(0).max(1),
    skills: z.number().min(0).max(1),
  }),
  /** A shield goes up for others against smaller blows too once they are worth this much (a blow of power 1 on the player's character, in full health, is worth 0.7). */
  shelter: z.number().positive(),
  /** What striking at the enemy the player's character fights is worth on top. */
  focus: z.number().min(0),
  /** Seconds between two lines, and before a companion says the same kind of thing again. */
  talkGap: Seconds,
  sameLineEvery: Seconds,
  /** Enemies this far from the player's character are another front. */
  secondFront: Distance,
  /** This many enemies on somebody is too many. */
  outnumbered: PositiveInt,
  /** Below this share of its health a companion calls out, once until it has recovered. */
  hurtBelow: z.number().min(0).max(1),
  /**
   * Walking steps from the player's character. Farther than `leash`, companions
   * leave what they do and come back. They only take on enemies they can strike
   * from within `takeOn`, which is less, so that they do not turn round and
   * round at the end of the leash.
   */
  leash: Distance,
  takeOn: Distance,
});

/** How many blows, plain ones and skills alike, may be on their way, and how they are spread. */
const TurnsSchema = z.strictObject({
  /** At one character at a time. */
  onOne: PositiveInt,
  /** In all. */
  total: PositiveInt,
  /** Of those, the ones that take a stretch of floor (circles, places, rushes, shots) rather than strike at arm's length. */
  sweeping: PositiveInt,
  /** Two blows never fall on the same character closer together than this. */
  apart: Seconds,
  /** How far off the others circle while they wait. */
  waitDistance: Distance,
});

export const CombatSchema = z.strictObject({
  tickSeconds: z.number().positive(),
  damageOverTimeEvery: z.number().positive(),
  bodyRadius: z.number().positive(),
  /** How fast somebody rushes in a `dash`. */
  dashSpeed: z.number().positive(),
  player: z.strictObject({
    chainWindow: Seconds,
    /** The attack button held this long is a heavy attack; let go sooner, a basic one. */
    hold: Seconds,
    /** A key pressed this early still counts. */
    buffer: Seconds,
    damageTaken: z.number().positive(),
    /** A blow aimed near an enemy this close turns to it by up to this many degrees. */
    aimHelp: z.strictObject({ reach: Distance, degrees: NonNegInt }),
    dodge: z.strictObject({
      distance: z.number().positive(),
      seconds: z.number().positive(),
      cooldown: Seconds,
    }),
  }),
  moves: z.array(AttackMoveSchema).min(1),
  minds: MindsSchema,
  /** Companions follow up on the statuses the player lays. */
  answers: z.strictObject({
    /** One of them, once every so many seconds, and the same one no sooner than after `own`. */
    every: Seconds,
    own: Seconds,
    delay: Seconds,
    /** Who has no skill for it joins in with a plain blow, this many times as hard, from up to `within` hexes out of reach. */
    force: z.number().min(1),
    within: Distance,
    /** On these, all who can follow up at once, every so many seconds. */
    together: z.strictObject({ statuses: z.array(Id).min(1), every: Seconds }),
  }),
  /** Companions open for the player this seldom. */
  openings: z.strictObject({ first: Seconds, every: Seconds, seconds: z.number().positive() }),
  /** Monsters take turns: against several characters, and against one who stands alone. */
  attackers: z.strictObject({
    party: TurnsSchema,
    alone: TurnsSchema,
    /** The same skill is not used on somebody again for this long, whoever has it. */
    sameSkill: Seconds,
    /**
     * A monster turns with its target for this share of a blow's `windup`, then no more: stepping aside
     * works. A move may have its own (`follow`).
     */
    follow: z.number().min(0).max(1),
    /**
     * Seconds the players are given to see a blow before they walk. While others are on their way, one only
     * starts if everybody can then still walk out of all of them.
     */
    react: Seconds,
    /** With more than this share of the floor round somebody burning, frozen or webbed, no monster adds to it. */
    spoilt: z.number().min(0).max(1),
    /** Blows that follow one another by themselves (`then`) may fall this close together, if `apart` is more. */
    chained: Seconds,
    /** A monster the player strikes goes for the player for this long. */
    angerSeconds: Seconds,
    /** How much somebody in a long spell draws monsters (standing next to them is worth 1). */
    noticeCasting: z.number().min(0),
  }),
});

export type Combat = z.infer<typeof CombatSchema>;
export type WeaponType = z.infer<typeof WeaponTypeSchema>;
