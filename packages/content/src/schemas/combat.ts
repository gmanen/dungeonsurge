import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";
import { AttackMoveSchema, Distance, Lines, Seconds } from "./moves.ts";

/**
 * How fights play (GDD 6.8, "Openings"): everybody moves freely, the player's
 * character answers at once and the others act seldom.
 */

/** How a weapon is used. */
export const AttackStyleSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The player's character: these moves one after the other while the button is held. */
  chain: z.array(Id).min(1),
  /** A companion's or a monster's single blow. */
  strike: Id,
});

/**
 * What a companion may say: when it takes something on, when it opens an
 * enemy for the player ("setup") or follows up on one ("payoff"), when it is
 * in trouble itself ("hurt"), when somebody goes down ("fallen"), and to
 * introduce itself when the player picks it ("join").
 * No line names anybody: who is in the party depends on the run. Each line
 * has a voice recording: see
 * "Voices and sounds" in docs/architecture.md after changing one.
 */
export const COMPANION_LINES = [
  "front",
  "cover",
  "shelter",
  "regroup",
  "help",
  "heal",
  "done",
  "setup",
  "payoff",
  "hurt",
  "fallen",
  "join",
] as const;

export const CompanionSchema = z.strictObject({
  preset: Id,
  /** One line for the player choosing who comes along. */
  about: z.string().min(1),
  speed: z.number().positive(),
  /** How far from an enemy it likes to fight. */
  distance: Distance,
  /** The skill it uses as its plain attack; absent: its weapon. */
  attack: Id.optional(),
  /** Seconds between two attacks. */
  every: z.number().positive(),
  /**
   * How much each kind of situation matters to it (0: never does it). All of
   * its behaviour comes from weighing these, nothing is scripted:
   * `front` takes on enemies nobody holds, `support` relieves whoever has
   * enemies on them, `cover` stands by whoever is in a long spell, `heal`.
   */
  weights: z.strictObject({
    front: z.number().min(0),
    support: z.number().min(0),
    cover: z.number().min(0),
    heal: z.number().min(0),
  }),
  lines: z.partialRecord(z.enum(COMPANION_LINES), Lines),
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
  /** Seconds between two lines, and before a companion says the same kind of thing again. */
  talkGap: Seconds,
  sameLineEvery: Seconds,
  /** Enemies this far from the player's character are another front. */
  secondFront: Distance,
  /** This many enemies on somebody is too many. */
  outnumbered: PositiveInt,
  /** Below this share of its health a companion calls out, once until it has recovered. */
  hurtBelow: z.number().min(0).max(1),
  /** The player's character this far away: companions leave what they do and follow. */
  leash: Distance,
});

export const CombatSchema = z.strictObject({
  tickSeconds: z.number().positive(),
  damageOverTimeEvery: z.number().positive(),
  bodyRadius: z.number().positive(),
  /** How fast somebody rushes in a `dash`. */
  dashSpeed: z.number().positive(),
  player: z.strictObject({
    chainWindow: Seconds,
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
  styles: z.array(AttackStyleSchema).min(1),
  companions: z.array(CompanionSchema),
  minds: MindsSchema,
  /** At most one companion answers the player, once every so many seconds. */
  answers: z.strictObject({ every: Seconds, delay: Seconds }),
  /** Companions open for the player this seldom. */
  openings: z.strictObject({ first: Seconds, every: Seconds, seconds: z.number().positive() }),
  /** Monsters take turns: how many attack one character, and in all, at a time. */
  attackers: z.strictObject({
    onOne: PositiveInt,
    total: PositiveInt,
    /** A monster stops turning with its target this long before it strikes, so stepping aside works. */
    aimLock: Seconds,
    waitDistance: Distance,
    /** A monster the player strikes goes for the player for this long. */
    angerSeconds: Seconds,
    /** How much somebody in a long spell draws monsters (standing next to them is worth 1). */
    noticeCasting: z.number().min(0),
  }),
});

export type Combat = z.infer<typeof CombatSchema>;
export type AttackStyle = z.infer<typeof AttackStyleSchema>;
export type Companion = z.infer<typeof CompanionSchema>;
export type CompanionLine = (typeof COMPANION_LINES)[number];
