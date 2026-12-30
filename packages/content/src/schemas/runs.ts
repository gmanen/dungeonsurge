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
  ThingSymbol,
} from "./common.ts";
import { ItemInstanceSchema } from "./gear.ts";
import { DoorSchema, HiddenSchema, SecretsSchema } from "./secrets.ts";

/** A crafting material (D12, D13): found as loot or from disassembled gear. */
export const MaterialSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Rarity id: crafting an item of a rarity needs materials of that rarity (D12). */
  rarity: Id,
  /** The small drawing that stands for it in the store. */
  symbol: ThingSymbol,
  /** The crafts that work with it (crafts.json). */
  crafts: z.array(Id).min(1),
});

/**
 * A kind of thing to be found in the dungeon (a treasure room, a trap). What is found names its kind in `find`; a run
 * keeps a list of what the party has found, and quests ask for so many of a kind.
 */
export const FindSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Several of them: "Treasure rooms". */
  plural: z.string().min(1),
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
  /** A map the player drew in town: it shows rooms the party has yet to find, on the way to the boss or with a chest in them. */
  z.strictObject({ kind: z.literal("chart"), shows: z.enum(["way", "chests"]) }),
]);

/** Something the party carries and uses up during a run (D16: limited heals, supplies, rest). */
export const SupplySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
  /** The small drawing that stands for it in the pack. */
  symbol: ThingSymbol,
  use: SupplyUseSchema,
});

/** `count` of one supply. */
export const SupplyCountSchema = z.strictObject({ supply: Id, count: PositiveInt });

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
  /** What is always in it, besides what is drawn. */
  always: z
    .array(z.union([ItemInstanceSchema, SupplyCountSchema]))
    .min(1)
    .optional(),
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
  /** Only done at something in the town that offers it (`things` in city.json): what the player is asked there. */
  offered: z.string().min(1).optional(),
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
  /** Nobody takes it for what it is until somebody notices it. */
  hidden: HiddenSchema.optional(),
  /** A way that is shut, and how it opens. */
  door: DoorSchema.optional(),
  /** The trap it is, for all to see (traps.json). */
  trap: Id.optional(),
  /** The puzzle it is a part of, as its door, a piece or a clue (puzzles.json). */
  puzzle: Id.optional(),
  /** The odd encounter it is about (events.json). */
  event: Id.optional(),
  /** What whoever sees it for the first time has found (finds.json). */
  find: Id.optional(),
  /** What companions with these interests may do with it while exploring. The player may not: it is there to be seen. */
  interests: z.array(Id).optional(),
  /** The client's 3D model for it. */
  model: Id,
  /** One character and a colour, for text maps and as the fallback of a missing model. */
  glyph: z.string().min(1).max(2),
  color: Color,
});

/**
 * Two kinds of props (Guillaume, 28 Dec 2026). A gameplay one does something for the party: the player may use it in
 * the dungeon. Anything else is there to be seen, and only companions toy with it (`interests`, `warm`). What a prop
 * does is what marks it: whoever gives props something new to do adds the field to the schema and its name here.
 */
export const GAMEPLAY = [
  "chest",
  "camp",
  "door",
  "trap",
  "event",
  "puzzle",
] as const satisfies ReadonlyArray<keyof z.infer<typeof PropSchema>>;

/** Whether the player may use such a prop in the dungeon. */
export const isGameplay = (prop: Partial<z.infer<typeof PropSchema>>): boolean =>
  GAMEPLAY.some((does) => Boolean(prop[does]));

const Span = z.strictObject({ from: z.number().int(), to: z.number().int() });

/**
 * A block of hexes with straight walls: every hex with `q`, `r` and `s` (q + r)
 * in these spans, ends included. `q` 0 is the room's right back wall, `r` 0 its
 * other one, and they meet in the back corner at 0,0: the corner farthest from
 * the camera, where a room's own furniture stands. So `q` runs from below 0 up
 * to 0 and `r` from 0 up.
 */
export const ShapePartSchema = z.strictObject({ q: Span, r: Span, s: Span });

/** An outline a room can have: blocks of floor, less blocks of rock. Its mirror image is used too. */
export const ShapeSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  floor: z.array(ShapePartSchema).min(1),
  rock: z.array(ShapePartSchema).min(1).optional(),
});

/**
 * A few props that belong together (a table and its seats, a row of shelves).
 * Offsets are drawn for a scene against the upper wall: `r` 0 is the row along
 * the wall, `r` 1 the next one into the room. The generator turns it in steps
 * of 60 degrees until it fits.
 */
export const SceneSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Along a wall, in a corner (0,0 is the corner's own hex), or out in the room with a way round it. */
  place: z.enum(["wall", "corner", "open"]),
  /** Turns allowed (0 to 5, clockwise). Tall things belong on the back walls: 0, 1, 2 and 5. All when absent. */
  turns: z.array(z.number().int().min(0).max(5)).min(1).optional(),
  pieces: z
    .array(
      z.strictObject({
        prop: Id,
        at: HexSchema,
        /** It stands with its back to the wall. */
        wall: z.boolean().optional(),
        /** The neighbour it faces: 0 is east, then clockwise in steps of 60 degrees. */
        faces: z.number().int().min(0).max(5).optional(),
      }),
    )
    .min(1),
});

const Count = z.strictObject({ min: NonNegInt, max: NonNegInt });

/** How a biome's places are laid out: another biome has other rules, not only other props. */
export const LayoutSchema = z.strictObject({
  /** Hexes of corridor between one room of a path and the next. */
  corridorLength: Count,
  /** Places where a room's wall has crumbled in or out. */
  wear: Count,
  /** The same in rooms with a `broken` floor. */
  wearBroken: Count,
  /** A room gets one of its scenes for every so many hexes its own furniture leaves empty. */
  hexesPerScene: PositiveInt,
  /** Where the ceiling came down. */
  collapse: z.strictObject({
    /** The prop that fills a collapse: it must block the way and the view, so that nobody looks for a way through. */
    prop: Id,
    /** Share of rooms (never a forced one) that lost a part to it. */
    rooms: z.number().min(0).max(1),
    /** Corridors between two rooms that would have been another way, now blocked. */
    ways: Count,
    /** Corridors that lead nowhere any more. */
    deadEnds: Count,
    /** What lies at its foot. */
    around: z.array(z.strictObject({ prop: Id, weight: z.number().positive() })).min(1),
    /** A light left in a blocked corridor, so that the collapse is seen from the room. */
    light: Id,
  }),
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
  /** The colour of what gathers on it along the walls, where nobody walks. */
  dust: Color,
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
    /** Gathered at the foot of a wall. */
    foot: z.array(Id),
    /** Out on the floor. */
    floor: z.array(Id),
    /** Let into the floor in the middle of a room that is bare there, and the share of such rooms. */
    middle: z.array(Id),
    middles: z.number().min(0).max(1),
    /** The chance of a cobweb in a corner. */
    webs: z.number().min(0).max(1),
  }),
  /** How long walls are set out, so that none is bare for long. */
  bays: z.strictObject({
    /** Flat pillars along them: on walls of ordinary height, on higher ones, and in tall rooms. */
    pillars: z.strictObject({ usual: Id, higher: Id, tall: Id }),
    /** About how far apart, in scene units. */
    apart: z.number().min(2.4).max(12),
    /** Built into the wall between two pillars, and the share of walls that have it. */
    arch: Id,
    arched: z.number().min(0).max(1),
    /** The heaviest thing on a wall: a large room has one of them. An empty list has none. */
    great: z.array(Id),
    /** On pillars, where nothing else burns near them. */
    lamp: Id,
    /** So many fires stand or hang by the walls of a large room at least; a small one has one less. */
    lamps: z.int().min(0).max(6),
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
  /** The place (arenas.json) where the party sits by the fire on the start screen. */
  camp: Id,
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
  layout: LayoutSchema,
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
  /**
   * Outlines the room can have (shapes.json), in place of a disc: one that
   * leaves all of its furniture where it is. The room's middle, which the
   * furniture counts from, is `radius` hexes from both back walls.
   */
  shapes: z.array(Id).min(1).optional(),
  /**
   * Something huge in the rock behind its back corner, where nothing else lies there. Only drawn:
   * in the rules it is rock. For rooms with furniture, whose corner is always in its place.
   */
  landmark: Id.optional(),
  /** Scenes that fill what its own furniture leaves empty (scenes.json). */
  scenes: z.array(Id).min(1).optional(),
  /** What the room is paved with: the biome's slabs unless it says otherwise. */
  floor: FloorSchema.optional(),
  /** Its walls stand higher than those of other rooms, where they hide nothing. */
  tall: z.boolean().optional(),
  /** The room a run gets instead when this one has come up before, so that no two are alike. */
  again: Id.optional(),
  /** What whoever enters it for the first time has found (finds.json). */
  find: Id.optional(),
  /** Winning this room's fight completes the run (GDD 6.7, M2 proposal). */
  boss: z.boolean().optional(),
});

/**
 * Where the generator puts a forced room: at the end of the main path, about
 * halfway along it, next to the entrance, or at the end of a side path.
 */
export const PlacementSchema = z.enum(["farthest", "middle", "near", "branch"]);

/** How a run in one place ended, in the place's own words: a heading and a sentence. */
const EndingSchema = z.strictObject({ title: z.string().min(1), text: z.string().min(1) });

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
  path: z.union([
    z.strictObject({
      legs: z.strictObject({ min: PositiveInt, max: PositiveInt }),
      roomsPerLeg: z.strictObject({ min: PositiveInt, max: PositiveInt }),
    }),
    /** Every room after the entrance, in this order, shared out over the legs: a path that teaches or tells something. */
    z.strictObject({
      legs: z.strictObject({ min: PositiveInt, max: PositiveInt }),
      rooms: z.array(Id).min(1),
    }),
  ]),
  /** Side paths off the main one, and rooms on each. */
  branches: z.strictObject({
    count: z.strictObject({ min: NonNegInt, max: NonNegInt }),
    rooms: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  }),
  /** The room the party arrives in. */
  entrance: Id,
  /** Authored rooms the generator must place (a boss room...). */
  forced: z.array(z.strictObject({ room: Id, place: PlacementSchema })),
  /** The other rooms are drawn from these. Empty when there are no others. */
  filler: z.array(z.strictObject({ room: Id, weight: z.number().positive() })),
  /** Extra corridors joining rooms that are close, as a share of rooms (loops). */
  loops: z.number().min(0).max(1),
  /** Hidden rooms, locked ones, traps and odd encounters. Without: there are none. */
  secrets: SecretsSchema.optional(),
  /** Supplies the party starts the run with, by supply id. */
  supplies: z.record(z.string(), NonNegInt),
  /**
   * Made for somebody who has never been down here: whoever falls wakes
   * at the last safe place with nothing lost, and the screen says what a newcomer has to know.
   */
  newcomers: z.boolean().optional(),
  /** Somebody to be found on the main path, who comes along from then on (meetings.json). */
  meeting: Id.optional(),
  /** The territory the city's door leads to once this one's boss is beaten. */
  next: Id.optional(),
  /** What is said as a run ends here, and on the screen after it. */
  endings: z.strictObject({
    /** The boss has just been beaten. `home`: the button that leads out. */
    beaten: EndingSchema.extend({ home: z.string().min(1) }),
    /** For newcomers: what they still notice as they fall, before they wake. */
    caught: z.string().min(1).optional(),
    /** The boss is beaten, and the party is out. */
    won: EndingSchema,
    /** The party went before it had beaten the boss. */
    left: EndingSchema,
    /** The player's character fell, and the pack is lost. Not for newcomers, who wake up instead. */
    lost: EndingSchema.optional(),
    /** The same, with the boss already beaten. */
    lostLate: EndingSchema.optional(),
    /** A win that cost somebody dear: the party sits by the fire with lowered heads. */
    quiet: z.boolean().optional(),
  }),
});

/** How hard the player wants a run to be, chosen at the dungeon's door (Guillaume, 28 Dec 2026). */
export const DifficultySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** What the player is told about it. */
  description: z.string().min(1),
  /** The run is played so many levels above (or below) the player's character. */
  levels: z.number().int(),
  /** How many of a group's monsters there are, as a share. */
  monsters: z.number().positive(),
  /** Their blows against a party, next to `attackers.party` in combat.json: so many `more` at once in all (never on one character), and the time `apart` as a share. */
  pressure: z.strictObject({ more: NonNegInt, apart: z.number().positive() }),
  /** A longer way to the boss: more stretches of the main path, and more rests along it. Places with a fixed path keep theirs. */
  longer: z.strictObject({ legs: NonNegInt, camps: NonNegInt }).optional(),
  /** So many ordinary monsters on the way are elites (elites.json). */
  elites: NonNegInt.optional(),
  /** Things found, times this many. */
  loot: z.number().positive(),
  /** Draughts and rations, given and found, times this many: with less of them, the rests on the way matter. */
  healing: z.number().nonnegative(),
  /** Gear better than common is this many times as likely. */
  rarity: z.number().nonnegative(),
  /** The one chosen until the player says otherwise. */
  usual: z.boolean().optional(),
});

export type Difficulty = z.infer<typeof DifficultySchema>;
export type Find = z.infer<typeof FindSchema>;
export type Interest = z.infer<typeof InterestSchema>;
export type Prop = z.infer<typeof PropSchema>;
export type RoomShape = z.infer<typeof ShapeSchema>;
export type ShapePart = z.infer<typeof ShapePartSchema>;
export type Scene = z.infer<typeof SceneSchema>;
export type BiomeLayout = z.infer<typeof LayoutSchema>;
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
