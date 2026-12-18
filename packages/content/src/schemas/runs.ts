/**
 * M2, one run (GDD 6.7, 6.5): what a dungeon run is made of. Territories say
 * how a run's rooms are generated, room templates what a room holds, loot
 * tables what is found, materials what gear breaks down into, supplies what
 * the party carries. The rules core reads them by id; nothing in code names
 * a territory, a room, a material or a supply.
 */
import { z } from "zod";
import { Id, NonNegInt, PositiveInt } from "./common.ts";

/** A crafting material (D12, D13): found as loot or from disassembled gear. */
export const MaterialSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Rarity id: crafting an item of a rarity needs materials of that rarity (D12). */
  rarity: Id,
});

/** `count` of one material. */
export const MaterialCountSchema = z.strictObject({ material: Id, count: PositiveInt });

/** What using a supply does, out of combat. */
export const SupplyUseSchema = z.discriminatedUnion("kind", [
  /** One character gets back this share of their max HP. A downed one stands up. */
  z.strictObject({ kind: z.literal("heal"), hpShare: z.number().positive().max(1) }),
  /** The whole party rests: every standing character gets back this share of max HP. */
  z.strictObject({ kind: z.literal("rest"), hpShare: z.number().positive().max(1) }),
  /** The leader surveys the room (GDD 6.6, placeholder): records it and what lies next door. */
  z.strictObject({ kind: z.literal("survey") }),
]);

/** Something the party carries and uses up during a run (D16: limited heals, supplies, rest). */
export const SupplySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  use: SupplyUseSchema,
});

/** One weighted entry of a loot table. */
export const LootEntrySchema = z.discriminatedUnion("kind", [
  /**
   * A piece of gear: a base from `items` (all items in items.json when
   * absent), a rarity rolled on `rarities[].dropWeight` (D13: mostly
   * common), and that rarity's number of affixes picked among those that fit.
   */
  z.strictObject({
    kind: z.literal("item"),
    weight: z.number().positive(),
    items: z.array(Id).min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("material"),
    weight: z.number().positive(),
    material: Id,
    min: PositiveInt,
    max: PositiveInt,
  }),
  z.strictObject({
    kind: z.literal("supply"),
    weight: z.number().positive(),
    supply: Id,
    count: PositiveInt,
  }),
  z.strictObject({ kind: z.literal("nothing"), weight: z.number().positive() }),
]);

export const LootTableSchema = z.strictObject({
  id: Id,
  /** Entries drawn, each independently, with replacement. */
  rolls: PositiveInt,
  entries: z.array(LootEntrySchema).min(1),
});

/** What a room of a run can hold. A generated room is one of these. */
export const RoomTemplateSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** One line the room panel shows on arrival. */
  description: z.string().min(1),
  /** Monsters: one encounter is picked from this pool when the run is generated. Entering starts the fight. */
  encounters: z.array(Id).min(1).optional(),
  /** Loot table rolled once the room's fight is won. */
  fightLoot: Id.optional(),
  /** A chest, opened out of combat (after the fight, if there is one). */
  chest: z.strictObject({ loot: Id, chance: z.number().min(0).max(1) }).optional(),
  /** A safe spot: the party may rest here once without spending a supply. */
  camp: z.boolean().optional(),
  /** Winning this room's fight completes the run (GDD 6.7, M2 proposal). */
  boss: z.boolean().optional(),
});

/** Where the generator puts a forced room: furthest from the entrance, about halfway, or next to it. */
export const PlacementSchema = z.enum(["farthest", "middle", "near"]);

/** A territory of the global map (GDD 6.5): how runs in it are generated. */
export const TerritorySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Party level the territory's fights are made for. */
  level: PositiveInt,
  /** Rooms per run, entrance and forced rooms included. */
  rooms: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  /** The room the party arrives in. */
  entrance: Id,
  /** Authored rooms the generator must place (a boss room...). */
  forced: z.array(z.strictObject({ room: Id, place: PlacementSchema })),
  /** The other rooms are drawn from these. */
  filler: z.array(z.strictObject({ room: Id, weight: z.number().positive() })).min(1),
  /** Rooms with more than one way on, as a share of rooms (loops and branches). */
  branching: z.number().min(0).max(1),
  /** Supplies the party starts the run with, by supply id. */
  supplies: z.record(z.string(), NonNegInt),
});

export type Material = z.infer<typeof MaterialSchema>;
export type MaterialCount = z.infer<typeof MaterialCountSchema>;
export type Supply = z.infer<typeof SupplySchema>;
export type SupplyUse = z.infer<typeof SupplyUseSchema>;
export type LootEntry = z.infer<typeof LootEntrySchema>;
export type LootTable = z.infer<typeof LootTableSchema>;
export type RoomTemplate = z.infer<typeof RoomTemplateSchema>;
export type Placement = z.infer<typeof PlacementSchema>;
export type Territory = z.infer<typeof TerritorySchema>;
