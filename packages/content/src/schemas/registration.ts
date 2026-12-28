/**
 * How a new adventurer signs up at the guild's desk: who may serve there, what is
 * said, what can be chosen on the form, and what a new member starts with.
 */
import { z } from "zod";
import { TownLightSchema } from "../town.ts";
import { AppearanceSchema } from "./builds.ts";
import { Color, FigureColorsSchema, Id } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";

/** What a face may show while somebody talks; without one, its everyday look. */
export const TalkMoodSchema = z.enum(["effort", "hurt", "pleased", "surprised", "worried"]);

/** The parts of the form, in the order they are filled in. */
export const FORM_PARTS = ["name", "looks", "skill"] as const;
export const FormPartSchema = z.enum(FORM_PARTS);

/** What changes on the desk with a line: the papers come, they are taken back, the card is handed over. */
export const DeskMomentSchema = z.enum(["papers", "taken", "card"]);

export const TalkLineSchema = z.strictObject({
  id: Id,
  /**
   * What is said. `{name}` is the new adventurer's name, `{skill}` their skill, `{remark}` what is
   * said of that skill, `{rank}` the first rank and `{clerk}` who serves at the desk.
   */
  text: z.string().min(1),
  mood: TalkMoodSchema.optional(),
  /** The part of the form that is filled in while this is said. */
  asks: FormPartSchema.optional(),
  does: DeskMomentSchema.optional(),
  /** What one can answer. Each leads on to a line, or, without `to`, to the next one. */
  replies: z
    .array(z.strictObject({ text: z.string().min(1), to: Id.optional() }))
    .min(1)
    .optional(),
});

/** A choice of a colour or of one of the characters' parts. */
const Swatch = z.strictObject({ id: Id, name: z.string().min(1), color: Color });
const Part = z.strictObject({ id: Id, name: z.string().min(1), part: Id });

/** Somebody who may serve at the desk (receptionists.json). One of them, picked at random, registers a new adventurer. */
export const ReceptionistSchema = z.strictObject({
  id: Id,
  /** As they introduce themselves, and as they sign the adventurer card. */
  name: z.string().min(1),
  /** How they are with people, for whoever writes their lines. Not shown. */
  manner: z.string().min(1),
  appearance: AppearanceSchema,
  colors: FigureColorsSchema,
  /** What they wear of the clothes the characters share, for whoever is not drawn on their own. */
  wears: z.enum(["plain", "cloth", "leather", "plate", "uniform", "town:shirt", "town:skirt"]),
  /**
   * What they say in their own way: the id of a line of the registration's `talk`, and what they say and show instead.
   * All other lines are said as they are written there.
   */
  lines: z
    .record(Id, z.strictObject({ text: z.string().min(1), mood: TalkMoodSchema.optional() }))
    .optional(),
  /** Their own word on a skill to begin with (`{remark}`): skill id -> remark. */
  remarks: z.record(Id, z.string().min(1)).optional(),
});

export const RegistrationSchema = z.strictObject({
  /** The building of the city (city.json) with this desk in it: from there one sets out. */
  hall: Id,
  /**
   * Who sits by the fire on the start screen before anybody has signed up: builds (presets.json, companions.json), the
   * two behind the fire first. Nobody the player only meets later (meetings.json).
   */
  hearth: z.array(Id).min(1),
  /** The light at the desk. */
  light: TownLightSchema,
  /** What is said, from the first line to the last. */
  talk: z.array(TalkLineSchema).min(1),
  /** The names on the form are at most this long, so that they fit on the card. */
  longestName: z.number().int().min(4).max(40),
  /** A new character is one of these, each with their own hairstyles, faces and kinds of eyes. */
  sexes: z
    .array(
      z.strictObject({
        id: Id,
        name: z.string().min(1),
        /** The cut of the clothes that everybody shares; without it, as they were made. */
        build: z.enum(["slender"]).optional(),
        hair: z.array(Part).min(1),
        /** Any eyes go with any face; each face comes with these (`gazes`) until others are chosen. */
        faces: z.array(Part.extend({ gaze: Id })).min(1),
        gazes: z.array(Part).min(1),
      }),
    )
    .min(1),
  skins: z.array(Swatch).min(1),
  hairColors: z.array(Swatch).min(1),
  /** The colours of eyes; their shapes are a matter of the sex. */
  eyes: z.array(Swatch).min(1),
  /** The skills to begin with, one of which is chosen, and what is said of each. */
  skills: z.array(z.strictObject({ skill: Id, remark: z.string().min(1) })).min(2),
  /** The rank everybody begins at, as it is printed on the card. */
  rank: z.string().min(1).max(3),
  /** The territory a new member's first run goes to. */
  territory: Id,
  /** What the guild gives to a new member. */
  equipment: z.array(ItemInstanceSchema),
});

export type TalkLine = z.infer<typeof TalkLineSchema>;
export type Receptionist = z.infer<typeof ReceptionistSchema>;
export type FormPart = z.infer<typeof FormPartSchema>;
export type Registration = z.infer<typeof RegistrationSchema>;
