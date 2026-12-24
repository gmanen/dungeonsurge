/**
 * M2, one run (GDD 6.7, 6.5): what a dungeon run is made of. Territories say
 * how a run's rooms are generated, room templates what a room holds, loot
 * tables what is found, materials what gear breaks down into, supplies what
 * the party carries. The rules core reads them by id; nothing in code names
 * a territory, a room, a material or a supply.
 */
import { z } from "zod";
import {
  Color,
  FloorSchema,
  HexSchema,
  Id,
  LightSchema,
  NonNegInt,
  PositiveInt,
  StoneSchema,
} from "./common.ts";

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

/**
 * Something companions take an interest in while exploring (Guillaume,
 * 18 Dec 2026): books and curios, sticks and stones, shiny things. Flavour
 * only: it gives nothing. Lines use {name} for the companion and {prop} for
 * the prop's name in lower case ("{name} leafs through {prop}.").
 */
export const InterestSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** What the run log says a companion did ({name}, {prop}). */
  lines: z.array(z.string().min(1)).min(1),
  /** The animation the companion plays at the prop (the client maps it to a gesture). */
  action: Id,
  /**
   * Said aloud only when another companion stands close: a line and the
   * other's reply ({name}, {other}, {prop}).
   */
  chatter: z.array(z.strictObject({ say: z.string().min(1), reply: z.string().min(1) })).min(1),
});

/**
 * What a companion does while it rests at a spot in a room (Guillaume,
 * 22 Dec 2026): sits down, stretches, warms its hands. Only to be looked at.
 */
export const IdleSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** The animation (the client maps it to a pose). */
  action: Id,
  seconds: z.strictObject({ min: z.number().positive(), max: z.number().positive() }),
  /** Any companion may do it. Else only those who have it among their habits. */
  everyone: z.boolean().optional(),
  /** Done beside a `warm` prop, facing it; each companion does so once per prop. */
  warmth: z.boolean().optional(),
});

/** A thing standing in the dungeon: furniture, debris, a chest, a brazier. Occupies one hex. */
export const PropSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Nobody can stand on its hex (a table, a pile of debris). */
  blocksMove: z.boolean(),
  /** It stops sight and shots like a wall (a bookcase); false for what you see over (a crate). */
  blocksSight: z.boolean(),
  /** A light source: hexes within this many, in its line of sight, are lit. */
  light: z.strictObject({ radius: PositiveInt }).optional(),
  /** A fire to warm oneself at (idles.json `warmth`). */
  warm: z.boolean().optional(),
  /** Opened next to it, out of combat, it rolls this loot table once. */
  chest: z.strictObject({ loot: Id }).optional(),
  /** A safe spot: the party may rest here once without spending a supply. */
  camp: z.boolean().optional(),
  /** What companions with these interests may do with it while exploring. */
  interests: z.array(Id).optional(),
  /** The client's 3D model for it. */
  model: Id,
  /** One character and a colour, for text maps and as the fallback of a missing model. */
  glyph: z.string().min(1).max(2),
  color: Color,
});

/** What makes a biome look like itself, wherever one is in it. The names are models of the client. */
export const BiomeLookSchema = z.strictObject({
  light: z.strictObject({
    /** The two tones of a lamp's pool: next to the flame, and further out. */
    hot: LightSchema,
    lamp: LightSchema,
    /** Beyond the pool. */
    faint: LightSchema,
    /** What embers and pale caps make of these three. */
    embers: LightSchema,
    caps: LightSchema,
    /** Daylight through a hole in the roof, what its floor throws back, and the dust in it. */
    shaft: LightSchema,
    bounce: LightSchema,
    dust: LightSchema,
  }),
  dark: z.strictObject({
    /** Where no lamp reaches: what faces the sky, and what does not. */
    up: LightSchema,
    side: LightSchema,
    /** What hides all that is not seen, as a colour of its own. */
    haze: LightSchema,
    /** The tint of a place seen before. */
    memory: LightSchema,
  }),
  wall: z.strictObject({
    stone: StoneSchema,
    /** Its inside, where it was cut. */
    inside: StoneSchema,
    /** The height of a course of blocks (a wall is 3 high). */
    course: z.number().min(0.2).max(1.5),
    /** The colours of its blocks, multiplied into `wallColor`. */
    tints: z.array(Color).min(1),
    /** What grows where it is damp, on floors too. */
    moss: Color,
  }),
  /** What corridors are paved with, and rooms that do not say. */
  floor: FloorSchema,
  /** What stands in the recesses of corridors. */
  corridors: z.array(Id).min(1),
  /** What the client adds by itself; an empty list adds nothing. */
  dressing: z.strictObject({
    /** Hung on walls. */
    wall: z.array(Id),
    /** Wear on their faces. */
    wear: z.array(Id),
    /** On top of walls that have come down. */
    tops: z.array(Id),
    /** Along walls and in corners. */
    litter: z.array(Id),
    /** Out on the floor. */
    floor: z.array(Id),
    /** The chance of a cobweb in a corner. */
    webs: z.number().min(0).max(1),
  }),
  /** Where a corridor opens into a room. */
  gate: z.strictObject({
    pier: Id,
    /** Of a pier, where the wall is cut low. */
    stumps: z.array(Id).min(1),
    /** Stones across the opening. */
    sills: z.array(Id).min(1),
  }),
});

/** The look and the furniture of a kind of place (the "dungeon" biome: old stone, wood, debris). */
export const BiomeSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  floorColor: Color,
  wallColor: Color,
  look: BiomeLookSchema,
  /** Props scattered in rooms, by weight. */
  props: z.array(z.strictObject({ prop: Id, weight: z.number().positive() })).min(1),
  /** Props per room, before chests and lights. */
  propsPerRoom: z.strictObject({ min: NonNegInt, max: NonNegInt }),
  /** Light props (a brazier, candles); a room gets one with `litRooms` chance. */
  lights: z.array(Id).min(1),
  litRooms: z.number().min(0).max(1),
  /** Corridors get a light every this many hexes on average (0: never). */
  corridorLightEvery: NonNegInt,
  /** Corridors between rooms are this many hexes wide (2 lets a party walk past each other). */
  corridorWidth: z.union([z.literal(1), z.literal(2)]),
});

/** What a room of a run can hold. A generated room is one of these. */
export const RoomTemplateSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Size of the room: a blob of about this radius in hexes. */
  radius: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  /** One line the room panel shows on arrival. */
  description: z.string().min(1),
  /** Monsters: one encounter is picked from this pool when the run is generated. Entering starts the fight. */
  encounters: z.array(Id).min(1).optional(),
  /** Loot table rolled once the room's fight is won. */
  fightLoot: Id.optional(),
  /**
   * A chest prop placed with this chance (opened next to it, out of combat): somewhere at
   * the room's edge, or `at` this offset from its middle if it is free there.
   */
  chest: z
    .strictObject({ prop: Id, chance: z.number().min(0).max(1), at: HexSchema.optional() })
    .optional(),
  /** A camp prop always placed (a campfire: one free rest). */
  camp: Id.optional(),
  /**
   * Furniture placed by hand, in place of the biome's scattered props and
   * light: each piece at its offset from the room's middle. Such a room keeps
   * its whole outline. A piece one hex outside the room hangs in its wall. A
   * piece in a doorway, or one that would block the way, stands a hex aside.
   */
  furniture: z
    .array(z.strictObject({ prop: Id, at: HexSchema }))
    .min(1)
    .optional(),
  /** What the room is paved with: the biome's slabs unless it says otherwise. */
  floor: FloorSchema.optional(),
  /** Its walls stand higher than those of other rooms, where they hide nothing. */
  tall: z.boolean().optional(),
  /** The room a run gets instead when this one has come up before, so that no two are alike. */
  again: Id.optional(),
  /** Winning this room's fight completes the run (GDD 6.7, M2 proposal). */
  boss: z.boolean().optional(),
});

/**
 * Where the generator puts a forced room: at the end of the main path, about
 * halfway along it, next to the entrance, or at the end of a side path.
 */
export const PlacementSchema = z.enum(["farthest", "middle", "near", "branch"]);

/** A territory of the global map (GDD 6.5): how runs in it are generated. */
export const TerritorySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Party level the territory's fights are made for. */
  level: PositiveInt,
  biome: Id,
  /**
   * The run's main path (Guillaume, 18 Dec 2026; D14): from the entrance,
   * a few legs, each heading one compass direction for some rooms. The legs
   * are the run's shape on the global dungeon map; rooms and corridors may
   * wind around them.
   */
  path: z.strictObject({
    legs: z.strictObject({ min: PositiveInt, max: PositiveInt }),
    roomsPerLeg: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  }),
  /** Side paths off the main one, and rooms on each. */
  branches: z.strictObject({
    count: z.strictObject({ min: NonNegInt, max: NonNegInt }),
    rooms: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  }),
  /** The room the party arrives in. */
  entrance: Id,
  /** Authored rooms the generator must place (a boss room...). */
  forced: z.array(z.strictObject({ room: Id, place: PlacementSchema })),
  /** The other rooms are drawn from these. */
  filler: z.array(z.strictObject({ room: Id, weight: z.number().positive() })).min(1),
  /** Extra corridors joining rooms that are close, as a share of rooms (loops). */
  loops: z.number().min(0).max(1),
  /** Supplies the party starts the run with, by supply id. */
  supplies: z.record(z.string(), NonNegInt),
});

export type Interest = z.infer<typeof InterestSchema>;
export type Prop = z.infer<typeof PropSchema>;
export type Biome = z.infer<typeof BiomeSchema>;
export type Material = z.infer<typeof MaterialSchema>;
export type MaterialCount = z.infer<typeof MaterialCountSchema>;
export type Supply = z.infer<typeof SupplySchema>;
export type SupplyUse = z.infer<typeof SupplyUseSchema>;
export type LootEntry = z.infer<typeof LootEntrySchema>;
export type LootTable = z.infer<typeof LootTableSchema>;
export type RoomTemplate = z.infer<typeof RoomTemplateSchema>;
export type Placement = z.infer<typeof PlacementSchema>;
export type Territory = z.infer<typeof TerritorySchema>;
