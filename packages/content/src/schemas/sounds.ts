import { z } from "zod";
import { Id, PositiveInt } from "./common.ts";

/**
 * What the fully action fight sounds like. The files are the client's
 * (`apps/client/public/audio`); this says which sound goes with what.
 */
const Volume = z.number().min(0).max(1);

export const SoundSchema = z.strictObject({
  /** Files `effects/<id>-1.mp3` up to `effects/<id>-<takes>.mp3`, one picked at random. */
  id: Id,
  takes: PositiveInt,
  volume: Volume,
  /** Each time played up to this share faster or slower, so that repeats do not sound alike. */
  vary: z.number().min(0).max(0.5).optional(),
});

/** The moments of a move that can be heard. All optional: a silent one is not in the data. */
export const MoveSoundsSchema = z.strictObject({
  move: Id,
  start: Id.optional(),
  /** Goes on, swelling, from its start until it lands or is given up. */
  during: Id.optional(),
  /** When it lands, whether or not somebody is there. */
  strike: Id.optional(),
  /** On whoever it strikes. */
  hit: Id.optional(),
});

/** Everything else that makes a sound. */
export const SOUND_MOMENTS = [
  "leaderHurt",
  "dodged",
  "evaded",
  "shielded",
  "refused",
  "opened",
  "paidOff",
  "waveArrived",
  "monsterDown",
  "companionDown",
  "won",
  "lost",
] as const;

export const SoundsSchema = z.strictObject({
  /** How loud a move is, by who makes it: the player's own come first. */
  sides: z.strictObject({ leader: Volume, companions: Volume, monsters: Volume }),
  /** While a companion speaks, the effects drop to this share, and somebody else's chant to that one. */
  whileSpeaking: z.strictObject({ effects: Volume, chant: Volume }),
  sounds: z.array(SoundSchema).min(1),
  moves: z.array(MoveSoundsSchema),
  moments: z.partialRecord(z.enum(SOUND_MOMENTS), Id),
});

export type Sounds = z.infer<typeof SoundsSchema>;
export type MoveSounds = z.infer<typeof MoveSoundsSchema>;
export type SoundMoment = (typeof SOUND_MOMENTS)[number];
