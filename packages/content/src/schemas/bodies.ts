/**
 * The bodies that characters can have. Everybody shares one body, and clothes are made for that one. A base says how a woman or a man
 * differs from it, and how far each setting may go. What a setting does to the shape is in the client's `scene/models/bodies.ts`.
 */
import { z } from "zod";
import { Id } from "./common.ts";

/** The settings besides height, in steps: 0 is usual, 1 clearly more, -1 clearly less. */
export const BODY_SETTINGS = ["weight", "muscle", "shoulders", "waist", "hips", "bust"] as const;
export type BodySetting = (typeof BODY_SETTINGS)[number];

const each = <T extends z.ZodType>(one: T) =>
  z.strictObject({
    /** Body fat: slight below 0, heavy above. */
    weight: one,
    /** Thickness of arms, thighs and chest. */
    muscle: one,
    /** Width of the shoulders. */
    shoulders: one,
    /** Width of the waist. */
    waist: one,
    /** Width of the hips. */
    hips: one,
    /** Size of the bust: 0 is flat. */
    bust: one,
  });

/** From the least to the most. */
const Range = z.strictObject({ min: z.number(), max: z.number() });

export const BodyBaseSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** How this base differs from the body the clothes are made for. Added to what a character is given. */
  shape: each(z.number().min(-3).max(3)),
  /** Height in centimetres. */
  height: z.strictObject({
    usual: z.number(),
    min: z.number().min(140),
    max: z.number().max(230),
  }),
  /** How far each setting may go. Tighten these where clothes or movements stop looking right. */
  limits: each(Range),
});
export type BodyBase = z.infer<typeof BodyBaseSchema>;

/** The body of one character. What isn't given is as usual. */
export const BodySchema = z.strictObject({
  /** The base it starts from (bodies.json). */
  base: Id,
  /** In centimetres. */
  height: z.number().optional(),
  ...each(z.number().optional()).shape,
});
export type Body = z.infer<typeof BodySchema>;
