import { z } from "zod";
import { AttackSchema, Id, NonNegInt, PositiveInt, StatMap, ThingSymbol } from "./common.ts";
import { LaidGroundSchema } from "./moves.ts";

/** What an on-hit affix does to the target of a successful weapon hit. */
export const OnHitApplySchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("status"),
    status: Id,
    seconds: z.number().positive(),
    potency: z.number(),
  }),
  /** Pushes the target directly away from the attacker. */
  z.strictObject({ type: z.literal("push"), distance: z.number().positive() }),
  /** Leaves ground where the target stands. */
  LaidGroundSchema.extend({
    type: z.literal("ground"),
    seconds: z.number().positive(),
    potency: z.number(),
  }),
]);

export const OnHitEffectSchema = z.strictObject({
  kind: z.literal("on-hit"),
  chance: z.number().min(0).max(1),
  apply: OnHitApplySchema,
});

/**
 * What one affix adds to its item. Stat effects always count. On-hit effects
 * count on the weapon that makes the basic attack and on gear that is not a
 * weapon (a shield, a ring), not on a second weapon that does not strike.
 */
export const AffixEffectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stat"), stat: Id, value: z.number() }),
  OnHitEffectSchema,
  /** Adds to the reach of the weapon that carries it, in hexes. */
  z.strictObject({ kind: z.literal("reach"), value: z.number() }),
]);

export const AffixSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Slot ids an item must occupy (at least one of) to carry this affix. */
  slots: z.array(Id).min(1),
  effects: z.array(AffixEffectSchema).min(1),
});

/** An item base: what a looted or crafted item is before rarity and affixes. */
export const ItemSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  kind: z.enum(["weapon", "armor", "accessory"]),
  /** The client's 3D model for it on the wearer (sword, round-shield, robe...). Absent: not shown. */
  model: Id.optional(),
  /** The small drawing that stands for it in the pack. */
  symbol: ThingSymbol,
  /** Slots taken when equipped; several = multi-slot item (D11). */
  occupies: z.array(Id).min(1),
  /**
   * Weapons set a character's basic attack (gear grants verbs, GDD 6.8). With
   * several, the one in the earliest slot of slots.json strikes (main hand first).
   */
  attack: AttackSchema.optional(),
  armor: NonNegInt.optional(),
  /** Added to the wearer's stats; negative for what the item costs (heavy armor and agility). */
  stats: StatMap.optional(),
  /** Job-less skills known at level 1 while the item is equipped. They cost no points. */
  grantsSkills: z.array(Id).optional(),
  /** There is only the one, given by somebody: never found by chance, and nobody takes it apart. */
  unique: z.literal(true).optional(),
  /** M2 (D13): materials this base gives when disassembled. Every item has some, but for a `unique` one. */
  salvage: z.array(z.strictObject({ material: Id, count: PositiveInt })).optional(),
});

/** A concrete item a character owns: a base, a rarity and that rarity's affixes (D12, D19). */
export const ItemInstanceSchema = z.strictObject({
  item: Id,
  rarity: Id,
  affixes: z.array(Id),
});

export type OnHitApply = z.infer<typeof OnHitApplySchema>;
export type OnHitEffect = z.infer<typeof OnHitEffectSchema>;
export type AffixEffect = z.infer<typeof AffixEffectSchema>;
export type Affix = z.infer<typeof AffixSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type ItemInstance = z.infer<typeof ItemInstanceSchema>;
