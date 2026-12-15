import { z } from "zod";
import { Color, Id, NonNegInt, PositiveInt, ScalingSchema } from "./common.ts";

/**
 * Targeting is described in terms both turn-based hex and an action-combat
 * client could read (D17): who, how far, what area.
 */
export const TargetingSchema = z.strictObject({
  target: z.enum(["enemy", "ally", "self", "ground"]),
  /** In hexes. 0 = self. */
  range: NonNegInt,
  area: z.strictObject({
    shape: z.enum(["single", "adjacent", "radius", "line", "cone"]),
    size: NonNegInt,
  }),
});

export const SkillSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Owning job. Omitted for skills granted by gear or used by monsters. */
  job: Id.optional(),
  kind: z.enum(["active", "passive", "reaction"]),
  /** D10: typically 1 or about 5. */
  maxLevel: PositiveInt,
  /** D10: prerequisites inside the same job tree. */
  prerequisites: z.array(z.strictObject({ skill: Id, level: PositiveInt })),
  /** D7, D10: the skill this one evolves (replaces) from an earlier job. */
  evolves: Id.optional(),
  /**
   * Known at level 1 by every character who holds the skill's job: it costs no
   * points and takes no loadout slot. Used for job signature mechanics (GDD 6.8).
   */
  innate: z.boolean().optional(),
  description: z.string().min(1),
  targeting: TargetingSchema.optional(),
  /**
   * In the user's own turns: 1 = usable every turn, 2 = every other turn.
   * 0 or omitted = no cooldown.
   */
  cooldown: NonNegInt.optional(),
  cost: z.strictObject({ mana: PositiveInt }).optional(),
  /** Named, level-scaled numbers the combat rules read. */
  attributes: z.record(z.string(), ScalingSchema),
});

/** A temporary condition on a unit (bleed, slow, a blessing...). */
export const StatusSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  description: z.string().min(1),
  /** Whether it helps or hurts its bearer. Drives UI colour and AI choices. */
  polarity: z.enum(["buff", "debuff"]),
});

/** A temporary effect on a hex (burning ground, ice...). */
export const TerrainSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  description: z.string().min(1),
});

export type Targeting = z.infer<typeof TargetingSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type Terrain = z.infer<typeof TerrainSchema>;
