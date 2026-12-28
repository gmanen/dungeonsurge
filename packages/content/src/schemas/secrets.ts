/**
 * What a dungeon keeps to itself (Guillaume, 28 Dec 2026): ways nobody sees
 * at first, doors only one craft can open, traps, and odd encounters that
 * ask the party to choose. Which of them a run holds is up to its territory
 * (`secrets` in territories.json); none of it is ever needed to get through.
 */
import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";

/** Something nobody takes for what it is until a member of the party notices it. */
export const HiddenSchema = z.strictObject({
  /** The prop it turns out to be (props.json). */
  becomes: Id,
  /** The craft with an eye for it (crafts.json): such a companion notices it from farther off, and sooner. */
  eye: Id.optional(),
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

/** A trap in the floor: the player's character sets it off by stepping on it, and has a moment to get away. */
export const TrapSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The prop that lies there while nobody has noticed it (props.json, with `hidden`): what that becomes is the trap. */
  prop: Id,
  /** Seconds from the step to the harm. */
  delay: z.number().positive(),
  /** Whoever is this close by then is hurt, in hexes. */
  radius: PositiveInt,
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
const Weight = z.number().positive();

/** What a run in a territory may hold besides its rooms. How many of each, and which, by weight. */
export const SecretsSchema = z.strictObject({
  /** Rooms behind a way that has to be noticed first. */
  hidden: z.strictObject({
    count: Count,
    /** The prop in the wall (props.json, with `hidden`). */
    door: Id,
    rooms: z.array(z.strictObject({ room: Id, weight: Weight })).min(1),
  }),
  /** Rooms behind a door for one craft. */
  locked: z.strictObject({
    count: Count,
    /** How often such a room is one that somebody of the party can open. */
    fitting: z.number().min(0).max(1),
    rooms: z.array(z.strictObject({ room: Id, door: Id, weight: Weight })).min(1),
  }),
  traps: z.strictObject({
    count: Count,
    kinds: z.array(z.strictObject({ trap: Id, weight: Weight })).min(1),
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

export type Trap = z.infer<typeof TrapSchema>;
export type DungeonEvent = z.infer<typeof EventSchema>;
export type EventEffect = z.infer<typeof EffectSchema>;
export type Secrets = z.infer<typeof SecretsSchema>;
