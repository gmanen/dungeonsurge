import { z } from "zod";
import { Color, Id, PositiveInt, ScaledSchema } from "./common.ts";

/**
 * A move: what a blow, a shot or a spell does in a fight. Skills hold theirs
 * in skills.json, plain attacks are in combat.json. Distances are in hexes
 * (neighbouring centres are 1 apart), times in seconds. A number that may
 * grow with the skill's level is written `5` or `{ "base": 5, "perLevel": 1 }`.
 */
export const Seconds = z.number().nonnegative();
export const Distance = z.number().nonnegative();
export const Lines = z.array(z.string().min(1)).min(1);

/** What a move strikes. */
export const MoveShapeSchema = z.discriminatedUnion("type", [
  /** Everyone in front, `degrees` wide. */
  z.strictObject({ type: z.literal("arc"), reach: Distance, degrees: z.number().positive() }),
  /** Everyone around the one who does it. */
  z.strictObject({ type: z.literal("circle"), radius: Distance }),
  /**
   * A shot along a line, `length` long. It stops at the first one in its way
   * (standing in front of somebody protects them), unless it goes `through`.
   */
  z.strictObject({
    type: z.literal("line"),
    length: Distance,
    width: Distance,
    through: z.boolean().optional(),
    /** Several at once, side by side: so many, `degrees` between the outermost two. */
    fan: z
      .strictObject({ shots: PositiveInt.min(2), degrees: z.number().positive().max(180) })
      .optional(),
  }),
  /** One target, wherever it goes. `range` 0: the one who does it. */
  z.strictObject({ type: z.literal("single"), range: Distance }),
  /** Everyone around a place up to `range` away. */
  z.strictObject({
    type: z.literal("spot"),
    range: Distance,
    radius: z.number().positive(),
    /** It falls on so many `places` more, up to `within` around the first. */
    scatter: z.strictObject({ places: PositiveInt, within: z.number().positive() }).optional(),
  }),
  /** Everyone on a stretch of ground `length` long across the way, up to `range` away. */
  z.strictObject({
    type: z.literal("wall"),
    range: Distance,
    length: z.number().positive(),
    width: z.number().positive(),
  }),
  /** A rush forwards that strikes everyone it runs into. */
  z.strictObject({ type: z.literal("dash"), length: Distance, width: Distance }),
]);

/** A kind of magic or of blow, as it is drawn: moves name theirs in `look`. */
export const LookSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** What it looks like, for whoever picks one. */
  about: z.string().min(1),
  /** What its effects are cut out as. Kinds are told apart by shape first, then by colour. */
  shape: z.enum([
    "tongues",
    "splinters",
    "fork",
    "crescents",
    "blades",
    "drops",
    "wisps",
    "sweep",
    "bite",
    "lumps",
    "threads",
  ]),
  /** The pale middle of its effects. */
  core: Color,
  /** The colour of its effects. Red is for the enemies' warnings alone. */
  color: Color,
  /** The dark rim of its effects: a dark version of the colour, never black. */
  edge: Color,
});

/** A status a move leaves. */
export const AppliedStatusSchema = z.strictObject({
  status: Id,
  seconds: ScaledSchema,
  /** How strong it is; what that means is in the status's rules. */
  potency: ScaledSchema,
  /** For a status used up by striking (a coated blade): how many blows. */
  charges: PositiveInt.optional(),
});

/** Ground left behind, round where the move landed. */
export const LaidGroundSchema = z.strictObject({
  /** Id in terrains.json. */
  ground: Id,
  radius: z.number().positive(),
  seconds: ScaledSchema,
  /** How strong the status it gives is. */
  potency: ScaledSchema,
});

export const MoveSchema = z.strictObject({
  /** Whom it is for. Absent: enemies. */
  side: z.enum(["enemies", "allies"]).optional(),
  shape: MoveShapeSchema,
  /** Damage, as a multiple of a weapon hit. */
  power: ScaledSchema,
  /** The stat behind it, in place of the weapon's (a spell) or on top of `heals`. */
  stat: Id.optional(),
  /** From the start to the hit, and from the hit until free again. */
  windup: Seconds,
  recover: Seconds,
  cooldown: ScaledSchema.optional(),
  /**
   * Plain moves (combat.json) that follow by themselves, one after the other, once this one is over:
   * a second cut, another rush. Whoever plays by themselves aims each anew; the player's go the same way.
   * Whatever stops one of them (a stun, a dodge, a heavy blow) ends them all.
   */
  then: z.array(Id).min(1).optional(),
  /**
   * How long a companion's or a monster's blow turns with its target, as a share of `windup`. Absent: all of it
   * for companions, `attackers.follow` in combat.json for monsters.
   */
  follow: z.number().min(0).max(1).optional(),
  /** Share of the walking speed kept during the move (0: rooted). */
  walk: z.number().min(0).max(1).optional(),
  /** A small step into the blow. */
  lunge: Distance.optional(),
  /** How long whoever is struck is thrown off, and how far back. */
  stagger: Seconds.optional(),
  push: ScaledSchema.optional(),
  /** Drags whoever is struck this far towards the one who strikes, but not onto them. */
  pull: Distance.optional(),
  /** Times the damage from the flank or the back, or out of hiding. */
  behind: ScaledSchema.optional(),
  /** The statuses it leaves on whoever it strikes, or helps. */
  applies: z.array(AppliedStatusSchema).min(1).optional(),
  /** Statuses it takes away from whoever it helps. */
  cleanses: z.array(Id).min(1).optional(),
  leaves: LaidGroundSchema.optional(),
  /** What it gains on somebody who has one of these statuses (D28). */
  payoff: z
    .strictObject({
      statuses: z.array(Id).min(1),
      /** Times the damage. */
      power: ScaledSchema.optional(),
      applies: z.array(AppliedStatusSchema).min(1).optional(),
      /** The skill can be used again at once. */
      readies: z.boolean().optional(),
      /** The statuses that made it pay off are used up. */
      consumes: z.boolean().optional(),
    })
    .optional(),
  /**
   * A shield held up: whoever stands behind it (within `reach`, `degrees`
   * wide) takes this share of any blow that comes through it. Held as long
   * as a big blow is coming.
   */
  brace: z
    .strictObject({
      reach: Distance,
      degrees: z.number().positive(),
      damageTaken: ScaledSchema,
    })
    .optional(),
  /**
   * Held against blows: from the moment it begins and for `seconds`, whatever
   * is struck or shot at its user does nothing at all, and it can be used
   * again at once. Whoever struck from close by is left with a status, a boss
   * or an elite for `strong` seconds instead. What falls on the ground or bursts all round
   * (`spot`, `circle`, `wall`) cannot be parried.
   */
  parry: z
    .strictObject({
      seconds: Seconds,
      leaves: z.strictObject({ status: Id, seconds: Seconds, strong: Seconds }),
    })
    .optional(),
  /** A shot that goes off where it ends, on the first body in its way or at its full length: everyone this near is struck. */
  bursts: z.strictObject({ radius: z.number().positive() }).optional(),
  /** A `spot` that keeps falling on the same place: so many more times, this many seconds apart, while its user is free again. */
  repeats: z.strictObject({ times: PositiveInt, every: z.number().positive() }).optional(),
  /**
   * A long spell. Being struck does not stop it, but sets it back, and breaks
   * it after so many hits. `targets`: worth starting for this many enemies.
   * What is said around it is in each companion's lines.
   */
  long: z
    .strictObject({
      setback: Seconds,
      breaksAfter: PositiveInt,
      /** The place it falls on no longer moves this long before it does. */
      lockBefore: Seconds,
      targets: PositiveInt,
    })
    .optional(),
  /** Monsters only: so many others of a kind come to its side, never more than `most` of them standing. */
  calls: z.strictObject({ monster: Id, count: PositiveInt, most: PositiveInt }).optional(),
  /**
   * Monsters only: it goes up out of reach, where nothing strikes it and only its shadow is seen. The shadow
   * goes after its target until `seconds` have passed or those it called are down; then it comes down
   * with the move `lands` (combat.json), which strikes all round.
   */
  climbs: z.strictObject({ seconds: z.number().positive(), lands: Id }).optional(),
  /** Heals by this share of max HP, more with `stat` (`rules.combat.healPerStat`). */
  heals: ScaledSchema.optional(),
  /** What flies: an arrow, magic, or a thing thrown by hand (drawn as its `look`). */
  shot: z.enum(["arrow", "magic", "thrown"]).optional(),
  magic: z.boolean().optional(),
  /** The kind of magic or blow it is drawn as (looks.json). It changes no rule. Absent: steel, for a plain blow. */
  look: Id.optional(),
  /** Felt: a freeze and a shake on screen. */
  heavy: z.boolean().optional(),
});

/** A plain attack: a move of its own, not a skill's. */
export const AttackMoveSchema = MoveSchema.extend({ id: Id, name: z.string().min(1) });

export type Look = z.infer<typeof LookSchema>;
export type MoveShape = z.infer<typeof MoveShapeSchema>;
export type MoveData = z.infer<typeof MoveSchema>;
export type AttackMove = z.infer<typeof AttackMoveSchema>;
