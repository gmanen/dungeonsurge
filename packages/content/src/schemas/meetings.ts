/**
 * People met in the dungeon, who come along from then on: who they are, what
 * is said when they are found, and what is said once the boss is beaten.
 */
import { z } from "zod";
import { HexSchema, Id, PositiveInt } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";

export const MeetingLineSchema = z.strictObject({
  id: Id,
  /** The companion who says it. */
  who: Id,
  /** What is said. `{name}` is the player's character. */
  text: z.string().min(1),
  /** A prop lying about (props.json) that whoever speaks has picked up: from now on it is gone. */
  takes: Id.optional(),
  /** A prop of the room that the view goes to while this is said, instead of whoever says it. */
  shows: Id.optional(),
  /** The line that follows, when it is not the next one. */
  to: Id.optional(),
  /**
   * What one can answer. Each leads on to a line, or, without `to`, to the next one. `leaves`: the
   * talk breaks off after the line it leads to, and goes on from `resume` when they are spoken to again.
   */
  replies: z
    .array(
      z.strictObject({
        text: z.string().min(1),
        to: Id.optional(),
        leaves: z.boolean().optional(),
      }),
    )
    .min(1)
    .optional(),
});

export const MeetingSchema = z.strictObject({
  id: Id,
  /** The room (rooms.json) they are found in, around its camp. Nobody goes further before they have joined. */
  room: Id,
  /** Companions (companions.json) as they are on that day, which is before the ones of the data. */
  members: z
    .array(
      z.strictObject({
        companion: Id,
        /** Where they are found, from the fire; anywhere around it when left out or not free. */
        at: HexSchema.optional(),
        level: PositiveInt,
        skills: z.record(z.string(), PositiveInt),
        loadout: z.array(Id),
        equipment: z.array(ItemInstanceSchema),
      }),
    )
    .min(1),
  /** At its end they join. */
  talk: z.array(MeetingLineSchema).min(1),
  /** The line the talk goes on from after it was broken off. */
  resume: Id,
  /** What they give to the player's character, who takes it in hand at once. */
  gift: ItemInstanceSchema.optional(),
  /** Said when the party fell and wakes up again. */
  again: z.strictObject({ who: Id, text: z.string().min(1) }),
  /** What is said once the boss is beaten. */
  after: z.array(MeetingLineSchema).min(1),
});

export type MeetingLine = z.infer<typeof MeetingLineSchema>;
export type Meeting = z.infer<typeof MeetingSchema>;
