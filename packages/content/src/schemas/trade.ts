/**
 * What the city trades in: the crafts, the guilds that keep them and what
 * their quartermasters have for sale, and what can be made from what. Who
 * stands where is the city's own matter (`opens` in city.json).
 */
import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";
import { MaterialCountSchema, SupplyCountSchema } from "./runs.ts";

/** A crafting profession: a companion's (D22), or the player's own (D4). */
export const CraftSchema = z.strictObject({
  id: Id,
  /** What somebody of this craft is called ("Blacksmith"). */
  name: z.string().min(1),
  /** What they make, in one line for the player. */
  description: z.string().min(1),
  /** The title of the page where its things are made ("At the anvil"). Needed once it has recipes. */
  page: z.string().min(1).optional(),
  /** The player's own craft: cartography (D4). Every other one belongs to companions. */
  player: z.literal(true).optional(),
});

/** One line of what a quartermaster has for sale. There is always more of it. */
export const WareSchema = z.discriminatedUnion("kind", [
  /** A plain piece of gear: of the lowest rarity, without affixes. */
  z.strictObject({ kind: z.literal("item"), item: Id, price: PositiveInt }),
  z.strictObject({ kind: z.literal("material"), material: Id, price: PositiveInt }),
  z.strictObject({ kind: z.literal("supply"), supply: Id, price: PositiveInt }),
]);

/** A guild of the city, with its campus. */
export const GuildSchema = z.strictObject({
  id: Id,
  /** As it is said in a sentence: "the Blacksmiths' guild". */
  name: z.string().min(1),
  /** The craft that is at home there. */
  craft: Id,
  /** Its hall, a building of the city (city.json). */
  hall: Id,
  quartermaster: z.strictObject({
    /** What the quartermaster says when the player comes to trade: one of these. */
    greetings: z.array(z.string().min(1)).min(1),
    /** What is for sale, and for how much. */
    sells: z.array(WareSchema).min(1),
    /** The materials the guild takes, and what it pays for one: less than anybody asks for it. */
    buys: z.array(z.strictObject({ material: Id, price: PositiveInt })),
  }),
});

/** What comes of a recipe. */
export const MakesSchema = z.discriminatedUnion("kind", [
  /** A plain piece of gear: of the lowest rarity, without affixes. */
  z.strictObject({ kind: z.literal("item"), item: Id }),
  SupplyCountSchema.extend({ kind: z.literal("supply") }),
]);

/** Something that can be made in the city: by the player themselves, or by the guild that keeps the craft. */
export const RecipeSchema = z.strictObject({
  id: Id,
  /** The craft that knows how. */
  craft: Id,
  /** What it takes. */
  needs: z.array(MaterialCountSchema).min(1),
  /** Surveyed rooms it takes, brought home from runs. */
  surveys: PositiveInt.optional(),
  /** What comes of it. */
  makes: MakesSchema,
});

/** What the player owns in town, as it is saved. */
export const TownStoreSchema = z.strictObject({
  gold: NonNegInt,
  items: z.array(ItemInstanceSchema),
  /** By material id. */
  materials: z.record(z.string(), NonNegInt),
  /** By supply id. */
  supplies: z.record(z.string(), NonNegInt),
  /** Rooms surveyed on runs and not yet drawn on a map. */
  surveys: NonNegInt,
});

export type TownStore = z.infer<typeof TownStoreSchema>;
export type Craft = z.infer<typeof CraftSchema>;
export type Ware = z.infer<typeof WareSchema>;
export type Guild = z.infer<typeof GuildSchema>;
export type Recipe = z.infer<typeof RecipeSchema>;
