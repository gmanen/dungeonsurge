import { z } from "zod";
import { BodySchema } from "./bodies.ts";
import { Color, Id, NonNegInt, PositiveInt } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";

/** The ways to stand at rest; what each looks like is in the client's `scene/stances.ts`. */
export const StanceSchema = z.enum([
  "relaxed",
  "proud",
  "stern",
  "wary",
  "weary",
  "shy",
  "serving",
  "ready",
  "sly",
  "still",
  "eager",
  "appraising",
  "bearing",
]);
export type StanceId = z.infer<typeof StanceSchema>;

/**
 * How somebody drawn on their own runs and trails their clothes. 0 is the way everybody ran before,
 * 1 is Quill, who cannot wait to get there; up to 2 for more.
 */
export const GaitSchema = z.strictObject({
  /** How far the body leans into a run. */
  lean: z.number().min(0).max(2),
  /** How far the shoulders turn against the hips. */
  shoulders: z.number().min(0).max(2),
  /** How long both feet are off the ground. */
  bounce: z.number().min(0).max(2),
  /** How far a hem that swings trails: 1 as it was made, less for heavy cloth, more for light. */
  trail: z.number().min(0.25).max(3),
});
export type Gait = z.infer<typeof GaitSchema>;

/**
 * The face of a character, for its 3D figure. Looks only.
 */
export const AppearanceSchema = z.strictObject({
  /** One of the registration's sexes, for characters made by the player. */
  sex: Id.optional(),
  hair: Id,
  hairColor: Color,
  skin: Color,
  eyes: Color,
  /** A character file of its own, shown in place of the figure built from the rest. */
  model: Id.optional(),
  /** Put together from the parts swappable characters share, in the clothes of the armour worn. */
  parts: z
    .strictObject({
      hair: Id,
      face: Id,
      ears: Id,
      /**
       * The kind of eyes, for a character the player made: then all of the head is one of those to choose from
       * (`public/heroes`), and `face` and `hair` are names of those.
       */
      eyes: Id.optional(),
      /**
       * A body of its own (bodies.json). Whoever has one wears clothes that others wear too, also somebody drawn on their
       * own (`who`). Without it: the body the clothes are made for.
       */
      body: BodySchema.optional(),
      /** The colours of trousers and boots; without them, some that suit are picked. */
      legs: Color.optional(),
      boots: Color.optional(),
      /** Drawn on their own: face, hair and clothes come from the file of this name instead. */
      who: Id.optional(),
      /** How somebody drawn on their own stands at rest and carries a torch. Without it: upright, as everybody used to. */
      stance: StanceSchema.optional(),
      /** How somebody drawn on their own runs. Without it: as everybody used to. */
      gait: GaitSchema.optional(),
    })
    .optional(),
});

/** What a companion is like while exploring. Flavour only. */
export const PersonalitySchema = z.strictObject({
  /** What catches its eye (interests.json). */
  interests: z.array(Id),
  /** What it likes to do at rest (idles.json). */
  habits: z.array(Id).optional(),
});

/**
 * Everything the player decides about one character before a fight:
 * jobs held, points spent on skills (D8, D9), the active loadout (D20) and gear (D11).
 * The rules core turns a build into a fight-ready unit.
 *
 * A companion's build has the same shape (D24, D27): it holds one companion
 * job. Those of the predefined companions come from companions.json
 * (`companionBuild`). A companion takes every active skill it has learned into the fight
 * (D30); its `loadout` only says in which order its rules are tried, and
 * skills it does not list come after, in the order the data lists them.
 */
export const CharacterBuildSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Presets only: one line on how the build plays, for the setup screen. */
  description: z.string().min(1).optional(),
  /** Absent: picked from its name. */
  appearance: AppearanceSchema.optional(),
  /** The rank on the adventurer card, for members of the guild. */
  rank: z.string().min(1).max(3).optional(),
  /** Who registered them at the guild and signed the card (receptionists.json). */
  registeredBy: Id.optional(),
  /** One point to spend per level (D8). */
  level: PositiveInt,
  /** Earned on earlier runs towards the next level. */
  xp: NonNegInt.optional(),
  /** The player's own character: how it has fought so far, by habit (jobs.ts). */
  habits: z.record(z.string(), NonNegInt).optional(),
  /** Jobs held, in the order they were taken. Starts with the root job; a companion holds only its companion job. */
  jobs: z.array(Id).min(1),
  /** Points spent per skill id (D9). A job's points are the sum over its skills. */
  skills: z.record(z.string(), PositiveInt),
  /**
   * The player's character: active skills taken into the fight, at most
   * `rules.loadoutLimit` (D20). A companion: the order of its rules (D30).
   */
  loadout: z.array(Id),
  /** Equipped items. Slots follow from each item's `occupies`. */
  equipment: z.array(ItemInstanceSchema),
  /** Companions only. */
  personality: PersonalitySchema.optional(),
  /** Companions only: their crafting profession (crafts.json). */
  craft: Id.optional(),
  /** Companions only: the skill nobody else has, known at level 1 for no points. */
  special: Id.optional(),
});

/**
 * A named party of preset builds, for quick starts and simulations: the
 * player's own character and the companions the AI plays (D21).
 */
export const PartySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** One line on the party's tactic, for the setup screen. */
  description: z.string().min(1).optional(),
  /** The player's own character: a preset build with player jobs. */
  leader: Id,
  /** The companions (D22). */
  companions: z.array(Id),
});

export type CharacterBuild = z.infer<typeof CharacterBuildSchema>;
export type Party = z.infer<typeof PartySchema>;
