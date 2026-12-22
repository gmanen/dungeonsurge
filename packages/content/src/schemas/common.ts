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

/** A basic attack: what a weapon (or a monster's claws) does. */
export const AttackSchema = z.strictObject({
  /** In hexes. A spear has 2, a bow 5. */
  range: PositiveInt,
  damage: PositiveInt,
  /** Stat that scales this attack. */
  stat: Id,
  /**
   * Action points one basic attack costs (D29): 2 for a light weapon, 4 for a
   * heavy one. Default `rules.combat.actionPoints.attack`.
   */
  ap: PositiveInt.optional(),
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
export type Attack = z.infer<typeof AttackSchema>;
