import { z } from "zod";
import { AppearanceSchema, PersonalitySchema } from "./builds.ts";
import { Id, PositiveInt } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";
import { Distance, Lines } from "./moves.ts";

/**
 * The companions a player can meet: a list of people, each with a look, a
 * personality, a voice and a way of fighting of their own.
 */

/**
 * What a companion may say. It says nothing in situations that are not here.
 */
export const CompanionLinesSchema = z.strictObject({
  /** Introduces itself, when the player picks it. */
  join: Lines.optional(),
  /** Takes on enemies nobody holds. */
  front: Lines.optional(),
  /** Stands by somebody who is in a long spell. */
  cover: Lines.optional(),
  /** Holds up a shield for the others, before a big blow. */
  shelter: Lines.optional(),
  /** Runs behind somebody's shield. */
  regroup: Lines.optional(),
  /** Goes to somebody who has enemies on them. */
  help: Lines.optional(),
  /** Heals somebody. */
  heal: Lines.optional(),
  /** Its own side of the fight is clear, and it comes to the others. */
  done: Lines.optional(),
  /** Has opened an enemy for the player to strike. */
  setup: Lines.optional(),
  /** Follows up on what the player did to an enemy. */
  payoff: Lines.optional(),
  /** Is in trouble itself. */
  hurt: Lines.optional(),
  /** Somebody of the party goes down. */
  fallen: Lines.optional(),
  /** Starts a long spell, and asks for time. */
  ask: Lines.optional(),
  /** The words of a long spell: all of them, in this order. */
  chant: Lines.optional(),
  /** The long spell falls. */
  release: Lines.optional(),
  /** The long spell was broken off. */
  broken: Lines.optional(),
});

export const BondSchema = z.strictObject({
  /** The other one. Give them a bond too if it goes both ways. */
  companion: Id,
  /** What they are to each other, in a few words. */
  about: z.string().min(1),
  /** Said instead of the usual lines when they would be about the other one. These may use their name, and no one else's. */
  lines: CompanionLinesSchema.pick({
    cover: true,
    regroup: true,
    help: true,
    heal: true,
    done: true,
    fallen: true,
  }),
});

export const CompanionSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Its companion job: the only one it ever has. */
  job: Id,
  /** Its other trade: the crafting profession it has in town (crafts.json, D22). */
  craft: Id,
  /** One line for the player choosing who comes along. */
  about: z.string().min(1),
  /** What only this companion has. */
  special: z
    .strictObject({
      /** One line for the player. */
      about: z.string().min(1),
      /** A skill nobody else has. It belongs to no job, costs no points and stays at level 1. */
      skill: Id.optional(),
    })
    .optional(),
  /** How it looks. */
  appearance: AppearanceSchema,
  /** What it does while exploring. Flavour only. */
  personality: PersonalitySchema,
  /**
   * What it says in a fight, one line picked at random each time. No line
   * names anybody: who is in the party depends on the run. Each line needs a
   * voice recording; without one it only shows as text.
   */
  lines: CompanionLinesSchema,
  /** Companions it is related to, and what it says about them. */
  bonds: z.array(BondSchema).min(1).optional(),
  /** How fast it walks in a fight, in hexes a second. */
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
  /** The level it is met at. One skill point to spend per level. */
  level: PositiveInt,
  /** Points spent on each skill of its job. */
  skills: z.record(z.string(), PositiveInt),
  /** The order in which it tries its skills. Those not listed come after. */
  loadout: z.array(Id),
  /** What it wears and wields when it is met. */
  equipment: z.array(ItemInstanceSchema),
});

export type Companion = z.infer<typeof CompanionSchema>;
export type CompanionLine = keyof Companion["lines"];
export type BondLine = keyof z.infer<typeof BondSchema>["lines"];
