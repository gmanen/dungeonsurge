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

/** What a room is paved with. */
export const FloorSchema = z.enum(["slabs", "cobbles", "broken"]);
