/**
 * What a dungeon keeps to itself (Guillaume, 28 Dec 2026): ways nobody sees
 * at first, doors only one craft can open, traps, and odd encounters that
 * ask the party to choose. Which of them a run holds is up to its territory
 * (`secrets` in territories.json); none of it is ever needed to get through.
 */
import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";

/** Somebody with it in sight this close, in hexes, has this chance every second. */
const NoticeSchema = z.strictObject({
  radius: PositiveInt,
  chance: z.number().positive().max(1),
});

/**
 * How well something is hidden from the party. What the place itself shows of it (`signs`) is there for the player at
 * any level: leaning against a hidden door (rules.json `explore.lean`) always finds it, and so does a survey.
 */
export const HidingSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Anybody may notice it by themselves. Without: nobody does. */
  notice: NoticeSchema.optional(),
  /** A companion of the craft with an eye for it may. */
  eye: NoticeSchema.optional(),
  /** A companion may stop at one of its signs, once, and say what is odd about it (`hunch` of the prop). */
  hunch: NoticeSchema.optional(),
});

/** What stands or lies near a hidden thing and gives it away to whoever wonders: tracks, soot, a flame that leans. */
export const SignsSchema = z.strictObject({
  /** How many there are. At least one always finds its place, or the thing is hidden somewhere else. */
  count: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  props: z
    .array(
      z.strictObject({
        /** Something flat that nobody can use (props.json). It is laid so that it points at the hidden thing. */
        prop: Id,
        /** At most so many hexes away; 1 is right beside it. */
        within: z.number().int().min(1).max(3),
        weight: z.number().positive(),
      }),
    )
    .min(1),
});

/** Something nobody takes for what it is until a member of the party notices it. */
export const HiddenSchema = z.strictObject({
  /** The prop it turns out to be (props.json). */
  becomes: Id,
  /** How well it is hidden (hiding.json). */
  level: Id,
  /** The craft with an eye for it (crafts.json). */
  eye: Id.optional(),
  /** What the place shows of it. */
  signs: SignsSchema,
  /** What {name} says at one of its signs. It must not say what is hidden, or where. */
  hunch: z.string().min(1).optional(),
});

/** A way that is shut until somebody opens it, standing next to it. */
export const DoorSchema = z.strictObject({
  /** The prop that stands there once it is open (props.json): the way is free. */
  opens: Id,
  /** Only a companion of this craft gets it open (crafts.json). Without: anybody does. */
  craft: Id.optional(),
  /** What the player is offered: "Push the stones in". */
  label: z.string().min(1),
  /** How it is done. {name} is whoever opens it. */
  line: z.string().min(1),
});

/**
 * Where somebody would think of a trap: at a `doorway`, in a `corridor`, before a `treasure`, across a `long-row` of
 * floor, in a `gap` between two things one can't walk through, or at the end of a way that leads nowhere (`dead-end`).
 */
export const PlaceSchema = z.enum([
  "doorway",
  "corridor",
  "treasure",
  "long-row",
  "gap",
  "dead-end",
]);

/** A trap in the floor: the player's character sets it off by stepping on it, and has a moment to get away. */
export const TrapSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The prop that lies there while nobody has noticed it (props.json, with `hidden`): what that becomes is the trap. */
  prop: Id,
  /** The places it is made for, and how often it is in each. */
  places: z.array(z.strictObject({ place: PlaceSchema, weight: z.number().positive() })).min(1),
  /** Seconds from the step to the harm. */
  delay: z.number().positive(),
  /** Whoever is this close by then is hurt, in hexes. */
  radius: PositiveInt,
  /**
   * It strikes along a straight row of hexes instead, this far both ways or up to the next wall: one gets away
   * sideways. `radius` counts for nothing then.
   */
  line: PositiveInt.optional(),
  /** What it leaves in the air: a cloud that hurts whoever is in it, again and again. */
  cloud: z
    .strictObject({
      radius: PositiveInt,
      seconds: z.number().positive(),
      /** Seconds between two times it hurts, and the share of full health it costs each time. */
      every: z.number().positive(),
      harm: z.number().positive().max(1),
    })
    .optional(),
  /** The share of their full health it costs. A trap wears people down, but never fells anybody. */
  harm: z.number().positive().max(1),
  /** The craft that can take it apart (crafts.json). */
  craft: Id,
  /** What is left over then for the pack (loot.json). */
  salvage: Id,
  /** The props that are left (props.json): of a trap that went off, and of one taken apart. */
  leaves: z.strictObject({ sprung: Id, disarmed: Id }),
  /** What the player reads: as it goes off, and as {name} takes it apart. */
  lines: z.strictObject({ sprung: z.string().min(1), disarmed: z.string().min(1) }),
});

/** Something that comes of a choice. */
export const EffectSchema = z.discriminatedUnion("kind", [
  /** Something for the pack. */
  z.strictObject({ kind: z.literal("loot"), loot: Id }),
  /** Everybody standing gets back this share of their full health. */
  z.strictObject({ kind: z.literal("heal"), share: z.number().positive().max(1) }),
  /** Whoever did it loses this share of their full health, but never the last of it. */
  z.strictObject({ kind: z.literal("harm"), share: z.number().positive().max(1) }),
  /** Every trap and hidden way of the dungeon is known from now on. */
  z.strictObject({ kind: z.literal("reveal") }),
  /** No trap in the dungeon works any more. */
  z.strictObject({ kind: z.literal("disarm") }),
  /** The monsters the territory names for this event were waiting. */
  z.strictObject({ kind: z.literal("ambush") }),
]);

/** One way a choice can turn out. */
export const OutcomeSchema = z.strictObject({
  weight: z.number().positive(),
  /** What the player reads. {name} is whoever did it. */
  text: z.string().min(1),
  effects: z.array(EffectSchema),
});

/** An odd encounter: a thing in a room, a few words, and a choice. The player can always walk on instead. */
export const EventSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The prop it is about, which stands for nothing else (props.json). */
  prop: Id,
  /** What the player reads on walking up to it. */
  text: z.string().min(1),
  choices: z
    .array(
      z.strictObject({
        label: z.string().min(1),
        /** What it takes: a supply, which is used up, or a companion of a craft, who does it. */
        needs: z.union([z.strictObject({ supply: Id }), z.strictObject({ craft: Id })]).optional(),
        outcomes: z.array(OutcomeSchema).min(1),
      }),
    )
    .min(1),
  /** What whoever has made a choice there has found (finds.json). */
  find: Id.optional(),
});

const Count = z.strictObject({ min: NonNegInt, max: NonNegInt });

/** A piece of a puzzle: the prop as it stands there, and as it is once touched (props.json, both with `puzzle`). */
const PieceSchema = z.strictObject({ prop: Id, lit: Id });

/** What there is to do. Which pieces a run holds, and the answer, are drawn for every run. */
const RuleSchema = z.discriminatedUnion("kind", [
  /** Things in the same room that have to be touched in the right order. {order} in the puzzle's `text`: their hints, in that order. */
  z.strictObject({
    kind: z.literal("order"),
    pieces: z.array(PieceSchema.extend({ hint: z.string().min(1) })).min(2),
    /** How many of them stand there. */
    count: Count,
    /** What the player is offered at a piece; {piece} is its name. */
    label: z.string().min(1),
    /** What the player reads after a right one, and after a wrong one, when all begins anew. */
    lines: z.strictObject({ right: z.string().min(1), wrong: z.string().min(1) }),
  }),
  /** Fires in a row in the same room: touching one turns it, and those next to it in the row. All must burn. */
  z.strictObject({
    kind: z.literal("lights"),
    piece: PieceSchema,
    count: Count,
    label: z.string().min(1),
    lines: z.strictObject({ touched: z.string().min(1) }),
  }),
  /** Dials in the door itself, each set to one of the signs. The right ones are carved in rooms near by. */
  z.strictObject({
    kind: z.literal("dials"),
    signs: z.array(z.string().min(1)).min(2),
    dials: z.number().int().min(1).max(4),
    /** The prop that gives one of them away (props.json, with `puzzle`). */
    clue: Id,
    label: z.string().min(1),
    /** What the player reads there: {which} is "first", {sign} the sign. */
    lines: z.strictObject({ clue: z.string().min(1) }),
  }),
]);

/** A door that opens once a puzzle is solved. */
export const PuzzleSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The door it opens (props.json, with `door` and `puzzle`). */
  door: Id,
  /** What the player reads at the door: what there is to do, fairly said. */
  text: z.string().min(1),
  rule: RuleSchema,
});

const Weight = z.number().positive();

/** What a run in a territory may hold besides its rooms. How many of each, and which, by weight. */
export const SecretsSchema = z.strictObject({
  /** Rooms behind a way that has to be noticed first. */
  hidden: z.strictObject({
    count: Count,
    /** The props in the wall (props.json, with `hidden`), some easier to find than others. */
    doors: z.array(z.strictObject({ door: Id, weight: Weight })).min(1),
    rooms: z.array(z.strictObject({ room: Id, weight: Weight })).min(1),
  }),
  /** Rooms behind a door for one craft. */
  locked: z.strictObject({
    count: Count,
    /** How often such a room is one that somebody of the party can open. */
    fitting: z.number().min(0).max(1),
    rooms: z.array(z.strictObject({ room: Id, door: Id, weight: Weight })).min(1),
  }),
  /** Rooms behind a door with a puzzle to it. */
  puzzles: z.strictObject({
    count: Count,
    kinds: z.array(z.strictObject({ puzzle: Id, weight: Weight })).min(1),
    rooms: z.array(z.strictObject({ room: Id, weight: Weight })).min(1),
  }),
  traps: z.strictObject({
    count: Count,
    kinds: z.array(z.strictObject({ trap: Id, weight: Weight })).min(1),
    /** Places with the signs of a trap where there is none, or no longer: signs make one careful, not certain. */
    harmless: Count,
  }),
  events: z.strictObject({
    count: Count,
    kinds: z
      .array(
        z.strictObject({
          event: Id,
          weight: Weight,
          /** Who is waiting where a choice ends in an ambush (encounters.json). */
          ambush: Id.optional(),
        }),
      )
      .min(1),
  }),
});

export type Hiding = z.infer<typeof HidingSchema>;
export type Puzzle = z.infer<typeof PuzzleSchema>;
export type PuzzleRule = Puzzle["rule"];
export type Signs = z.infer<typeof SignsSchema>;
export type TrapPlace = z.infer<typeof PlaceSchema>;
export type Trap = z.infer<typeof TrapSchema>;
export type DungeonEvent = z.infer<typeof EventSchema>;
export type EventEffect = z.infer<typeof EffectSchema>;
export type Secrets = z.infer<typeof SecretsSchema>;
