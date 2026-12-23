import { z } from "zod";
import { HexSchema, Id, NonNegInt, PositiveInt } from "./common.ts";

/**
 * The fully action fight (GDD 6.8, "Openings"): everybody moves freely, the
 * player's character answers at once and the others act seldom. Distances
 * are in hexes (neighbouring centres are 1 apart), times in seconds.
 */
const Seconds = z.number().nonnegative();
const Distance = z.number().nonnegative();
const Lines = z.array(z.string().min(1)).min(1);

/** What a move strikes. */
export const BrawlShapeSchema = z.discriminatedUnion("type", [
  /** Everyone in front, `degrees` wide. */
  z.strictObject({ type: z.literal("arc"), reach: Distance, degrees: z.number().positive() }),
  /** Everyone around the one who does it (or around the spot a spell falls on). */
  z.strictObject({ type: z.literal("circle"), radius: Distance }),
  /** The first one in the way of a shot: standing in front of somebody protects them. */
  z.strictObject({ type: z.literal("line"), length: Distance, width: Distance }),
  /** One target, wherever it goes. */
  z.strictObject({ type: z.literal("single"), range: Distance }),
  /** Everyone around a place up to `range` away. */
  z.strictObject({ type: z.literal("spot"), range: Distance, radius: z.number().positive() }),
  /** A rush forwards that strikes everyone it runs into. */
  z.strictObject({ type: z.literal("dash"), length: Distance, width: Distance }),
]);

export const BrawlMoveSchema = z.strictObject({
  /** A skill's id for a skill of the player's loadout; any id for the rest. */
  id: Id,
  name: z.string().min(1),
  shape: BrawlShapeSchema,
  /** Damage, as a multiple of a weapon hit. */
  power: z.number().nonnegative(),
  /** From the start to the hit, and from the hit until free again. */
  windup: Seconds,
  recover: Seconds,
  cooldown: Seconds.optional(),
  /** Share of the walking speed kept during the move (0: rooted). */
  walk: z.number().min(0).max(1).optional(),
  /** A small step into the blow. */
  lunge: Distance.optional(),
  /** How long whoever is struck is thrown off, and how far back. */
  stagger: Seconds.optional(),
  push: Distance.optional(),
  /** The status it leaves on whoever it strikes. */
  applies: z
    .strictObject({ status: Id, seconds: z.number().positive(), potency: z.number() })
    .optional(),
  /** Stronger on somebody who has one of these statuses. */
  payoff: z.strictObject({ statuses: z.array(Id).min(1), power: z.number().min(1) }).optional(),
  /**
   * A shield held up: whoever stands behind it (within `reach`, `degrees`
   * wide) takes this share of any blow that comes through it. Held as long
   * as a big blow is coming.
   */
  brace: z
    .strictObject({
      reach: Distance,
      degrees: z.number().positive(),
      damageTaken: z.number().min(0).max(1),
    })
    .optional(),
  /**
   * A long spell. Being struck does not stop it, but sets it back, and breaks
   * it after so many hits. `targets`: worth starting for this many enemies.
   */
  long: z
    .strictObject({
      setback: Seconds,
      breaksAfter: PositiveInt,
      /** The place it falls on no longer moves this long before it does. */
      lockBefore: Seconds,
      targets: PositiveInt,
      ask: Lines,
      chant: Lines,
      release: Lines,
      broken: Lines,
    })
    .optional(),
  /** Heals its target (the one who does it when out of `range` of anyone: range 0) by this share. */
  heals: z.number().min(0).max(1).optional(),
  shot: z.enum(["arrow", "magic"]).optional(),
  magic: z.boolean().optional(),
  /** Felt: a freeze and a shake on screen. */
  heavy: z.boolean().optional(),
});

/**
 * What a companion may say: when it takes something on, when it opens an
 * enemy for the player ("setup") or follows up on one ("payoff"), when it is
 * in trouble itself ("hurt"), when somebody goes down ("fallen"), and to
 * introduce itself when the player picks it ("join").
 * No line names anybody: who is in the party depends on the run. Each line has
 * a voice recording: see
 * "Voices and sounds" in docs/architecture.md after changing one.
 */
export const BRAWL_LINES = [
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

export const BrawlCompanionSchema = z.strictObject({
  preset: Id,
  /** One line for the player choosing who comes along. */
  about: z.string().min(1),
  speed: z.number().positive(),
  /** How far from an enemy it likes to fight. */
  distance: Distance,
  attack: Id,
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
  /** Its long spell, its shield, its heal, when it has one. */
  big: Id.optional(),
  /** About how far into the fight it first thinks of its long spell. */
  bigAfter: Seconds.optional(),
  brace: Id.optional(),
  heal: Id.optional(),
  /** What it does about a status the player's character has just laid. */
  answers: z.array(z.strictObject({ status: Id, move: Id })),
  /** What it now and then lays for a skill of the player's that pays off on it. */
  opens: z.array(z.strictObject({ status: Id, move: Id })),
  lines: z.partialRecord(z.enum(BRAWL_LINES), Lines),
});

/** How companions think. Scores are around 1: `commit` is what the current plan is worth on top. */
export const BrawlMindsSchema = z.strictObject({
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
});

export const BrawlMonsterSchema = z.strictObject({
  monster: Id,
  speed: z.number().positive(),
  attack: Id,
  /** Its big move, and how far into its fight it may first use it. */
  special: Id.optional(),
  specialAfter: Seconds.optional(),
  every: z.number().positive(),
  /** How far from its target it likes to stand. */
  distance: Distance,
  /** Its health here, as a multiple of the monster's own. */
  hp: z.number().positive(),
  /** Only heavy blows throw it off. */
  steady: z.boolean().optional(),
});

export const BrawlFightSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  leader: Id,
  /** Who comes along unless the player picks others. */
  companions: z.array(Id),
  arenaRadius: PositiveInt,
  blocked: z.array(HexSchema),
  starts: z.array(HexSchema).min(1),
  /** Each wave comes once at most `standing` monsters of those before are left. */
  waves: z
    .array(
      z.strictObject({
        standing: NonNegInt,
        monsters: z.array(z.strictObject({ monster: Id, position: HexSchema })).min(1),
      }),
    )
    .min(1),
});

export const BrawlSchema = z.strictObject({
  tickSeconds: z.number().positive(),
  /** Gear and statuses written in turns last this long per turn. */
  statusSecondsPerTurn: z.number().positive(),
  damageOverTimeEvery: z.number().positive(),
  bodyRadius: z.number().positive(),
  /** How fast somebody rushes in a `dash`. */
  dashSpeed: z.number().positive(),
  player: z.strictObject({
    speed: z.number().positive(),
    /** The basic attack: these moves one after the other while the button is held. */
    chain: z.array(Id).min(1),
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
  moves: z.array(BrawlMoveSchema).min(1),
  companions: z.array(BrawlCompanionSchema),
  minds: BrawlMindsSchema,
  /** At most one companion answers the player, once every so many seconds. */
  answers: z.strictObject({ every: Seconds, delay: Seconds }),
  /** Companions open for the player this seldom. */
  openings: z.strictObject({ first: Seconds, every: Seconds, seconds: z.number().positive() }),
  monsters: z.array(BrawlMonsterSchema),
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
  fights: z.array(BrawlFightSchema).min(1),
});

export type Brawl = z.infer<typeof BrawlSchema>;
export type BrawlMove = z.infer<typeof BrawlMoveSchema>;
export type BrawlFight = z.infer<typeof BrawlFightSchema>;
export type BrawlCompanion = z.infer<typeof BrawlCompanionSchema>;
export type BrawlMonster = z.infer<typeof BrawlMonsterSchema>;
export type BrawlShape = z.infer<typeof BrawlShapeSchema>;
export type BrawlLine = (typeof BRAWL_LINES)[number];
