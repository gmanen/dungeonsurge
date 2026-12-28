/** Building blocks shared by every schema file. */
import { z } from "zod";

/** kebab-case identifiers, used to reference entries across files. */
export const Id = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, "ids are kebab-case");

export const PositiveInt = z.number().int().positive();
export const NonNegInt = z.number().int().nonnegative();

/** Partial map of stat id -> amount. Keys are checked against stats.json during validation. */
export const StatMap = z.record(z.string(), z.number());

/** A value that scales with skill level: value = base + perLevel * (level - 1). */
export const ScalingSchema = z.strictObject({ base: z.number(), perLevel: z.number() });

/** A number of a skill: the same at every level, or one that grows with the skill's level. */
export const ScaledSchema = z.union([z.number(), ScalingSchema]);

/** A basic attack: what a weapon (or a monster's claws) does. */
export const AttackSchema = z.strictObject({
  /** How it is swung or shot: an entry of `styles` in combat.json. */
  style: Id,
  damage: PositiveInt,
  /** Stat that scales this attack. */
  stat: Id,
  /** Hexes it reaches further than its style does. */
  reach: z.number().optional(),
});

/** Axial hex coordinate, same shape as `Hex` in the rules core. */
export const HexSchema = z.strictObject({ q: z.number().int(), r: z.number().int() });

export const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Clothes of a job or a monster, for its 3D figure: cloth, edging, and a cape where it wears one. */
export const FigureColorsSchema = z.strictObject({
  main: Color,
  trim: Color,
  cape: Color.optional(),
});

export type FigureColors = z.infer<typeof FigureColorsSchema>;
export type Scaling = z.infer<typeof ScalingSchema>;
export type Scaled = z.infer<typeof ScaledSchema>;
export type Attack = z.infer<typeof AttackSchema>;
export type Stone = z.infer<typeof StoneSchema>;
export type Light = z.infer<typeof LightSchema>;

/** What a room is paved with. */
export const FloorSchema = z.enum(["slabs", "cobbles", "broken"]);

/** What a wall can be made of. */
export const StoneSchema = z.enum(["rock", "rubble"]);

/** What a painted surface's colour is multiplied with: 1 leaves it as painted. */
export const LightSchema = z.strictObject({
  red: z.number().nonnegative(),
  green: z.number().nonnegative(),
  blue: z.number().nonnegative(),
});

/** What an item, a supply or a material looks like as a small drawing in the pack (`things.ts` of the client). */
export const ThingSymbol = z.enum([
  "sword",
  "dagger",
  "greatsword",
  "mace",
  "hammer",
  "wand",
  "staff",
  "spear",
  "bow",
  "shield",
  "tower-shield",
  "orb",
  "cap",
  "helm",
  "vest",
  "mail",
  "robe",
  "plate",
  "gloves",
  "leggings",
  "boots",
  "amulet",
  "ring",
  "flask",
  "bread",
  "map",
  "route",
  "chest",
  "metal",
  "hide",
  "cloth",
  "timber",
  "bone",
  "thread",
  "leaf",
  "gem",
  "scroll",
  "ink",
  "essence",
]);
export type ThingSymbol = z.infer<typeof ThingSymbol>;

/** The badge of a status over a head: must be told apart when it is as small as a letter. */
export const StatusSymbol = z.enum([
  "drop",
  "bubbles",
  "flame",
  "hourglass",
  "anchor",
  "star",
  "alarm",
  "unseen",
  "sun",
  "up",
  "down",
  "bolt",
  "blade",
  "shield",
  "cracked-shield",
  "target",
]);
export type StatusSymbol = z.infer<typeof StatusSymbol>;
