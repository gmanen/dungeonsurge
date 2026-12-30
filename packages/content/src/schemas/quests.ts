/**
 * Quests (GDD 6.10): the notices on the guilds' boards. Each is drawn from a template: a guild, words with
 * blanks, a goal that can be counted, how many of it, and a reward. The rules core does the drawing and the
 * counting; nothing in code names a quest or a guild.
 */
import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";

const Range = z.strictObject({ min: PositiveInt, max: PositiveInt });

/** What is counted for a quest. With several to choose from, each quest asks for one that the dungeon can hold. */
export const QuestGoalSchema = z.discriminatedUnion("kind", [
  /** Things to be located: treasure rooms, traps... (finds.json). */
  z.strictObject({ kind: z.literal("find"), finds: z.array(Id).min(1) }),
  /** One room to be reached (rooms.json). */
  z.strictObject({ kind: z.literal("room"), room: Id }),
  /** Any rooms to be walked into. */
  z.strictObject({ kind: z.literal("visit") }),
  /** Rooms to be drawn with a survey kit. */
  z.strictObject({ kind: z.literal("survey") }),
  /** Chests to be opened. */
  z.strictObject({ kind: z.literal("open") }),
  /** Monsters to be beaten. `one` and `many` are how the notice calls them. */
  z.strictObject({
    kind: z.literal("defeat"),
    prey: z
      .array(
        z.strictObject({
          id: Id,
          one: z.string().min(1),
          many: z.string().min(1),
          /** All of these count (monsters.json). */
          monsters: z.array(Id).min(1),
        }),
      )
      .min(1),
  }),
  /** The boss of a dungeon to be beaten. */
  z.strictObject({ kind: z.literal("boss") }),
  /**
   * Materials to be handed over (materials.json). They leave the party's store with the quest. `one` and
   * `many` are how the notice calls them: "lengths of cloth".
   */
  z.strictObject({
    kind: z.literal("bring"),
    materials: z
      .array(z.strictObject({ material: Id, one: z.string().min(1), many: z.string().min(1) }))
      .min(1),
  }),
]);

/**
 * One that a job names as its quest (`requirements` in jobs.json) is never drawn: it is pinned up, beside the others, as
 * soon as the player's character can take such a job, and the job is chosen when it is handed in.
 */
export const QuestTemplateSchema = z.strictObject({
  id: Id,
  /** On whose board it is pinned (guilds.json). */
  guild: Id,
  /**
   * The heading of the notice; one is drawn. In all words of a quest `{count}` is how many, `{what}` what is asked
   * for ("treasure rooms"), `{What}` the same with a capital, and `{some}` both together ("a treasure room", "3 traps").
   */
  titles: z.array(z.string().min(1)).min(1),
  /** What the guild writes; one is drawn. */
  texts: z.array(z.string().min(1)).min(1),
  /** What is to be done, in a few words, beside how far one is: "Locate {some}". */
  task: z.string().min(1),
  goal: QuestGoalSchema,
  /** How many are asked for. */
  count: Range,
  /** A supply (supplies.json) the guild gives along on every run, one for each that is still missing. What is left of it goes back. */
  lends: Id.optional(),
  /** Only for a player's character of these levels. */
  levels: z.strictObject({ min: PositiveInt.optional(), max: PositiveInt.optional() }).optional(),
  /** How often it is drawn, beside the others of its guild. */
  weight: z.number().positive(),
  /** For the quest itself (`base`), and for each one that is asked for. Higher levels get more (`perLevel` of the quest rules). */
  reward: z.strictObject({
    gold: z.strictObject({ base: NonNegInt, each: NonNegInt }),
    /** Everybody in the party gets this much. */
    xp: z.strictObject({ base: NonNegInt, each: NonNegInt }),
  }),
});

export const QuestsSchema = z.strictObject({
  /** The quest a new member sees first. Until it is done, nothing else is pinned up anywhere. */
  first: Id,
  /** How many notices hang on a board. */
  perBoard: PositiveInt,
  /** How many quests one can have taken at once. */
  most: PositiveInt,
  /** Rewards grow by this share with each level of the player's character after the first. */
  perLevel: z.number().nonnegative(),
  /** Gold is rounded to a multiple of this. */
  goldStep: PositiveInt,
  templates: z.array(QuestTemplateSchema).min(1),
});

/** A quest somebody can take or has taken: what a template came to be. Kept with the player's story. */
export const QuestSchema = z.strictObject({
  /** Its own: two quests of one template are told apart by it. */
  id: z.string(),
  template: z.string(),
  /** Which of the template's things is asked for: a find, a room, a prey, a material; "" when there is no choice. */
  target: z.string(),
  count: PositiveInt,
  /** Which of the template's titles and texts it goes by. */
  title: NonNegInt,
  text: NonNegInt,
  reward: z.strictObject({ gold: NonNegInt, xp: NonNegInt }),
  /** How many have been counted in earlier runs. For things to be brought the store is counted instead. */
  done: NonNegInt,
});

export const QuestLogSchema = z.strictObject({
  /** What the next notices are drawn with. */
  rngState: NonNegInt,
  /** The number of the next quest. */
  next: PositiveInt,
  /** By guild: what one can take there. */
  boards: z.record(z.string(), z.array(QuestSchema)),
  taken: z.array(QuestSchema),
  /** The first quest is behind them. */
  begun: z.boolean(),
});

export type Quest = z.infer<typeof QuestSchema>;
export type QuestLog = z.infer<typeof QuestLogSchema>;
export type QuestGoal = z.infer<typeof QuestGoalSchema>;
export type QuestTemplate = z.infer<typeof QuestTemplateSchema>;
export type QuestRules = z.infer<typeof QuestsSchema>;
