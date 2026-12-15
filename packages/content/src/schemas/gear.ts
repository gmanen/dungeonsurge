import { z } from "zod";
import { AttackSchema, Id, NonNegInt, PositiveInt, StatMap } from "./common.ts";

/** What an on-hit affix does to the target of a successful weapon hit. */
export const OnHitApplySchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("status"),
    status: Id,
    turns: PositiveInt,
    potency: z.number(),
  }),
  /** Pushes the target directly away from the attacker. */
  z.strictObject({ type: z.literal("push"), distance: PositiveInt }),
  /** Leaves terrain on the target's hex. */
  z.strictObject({
    type: z.literal("terrain"),
    terrain: Id,
    turns: PositiveInt,
    potency: z.number(),
  }),
]);

export const OnHitEffectSchema = z.strictObject({
  kind: z.literal("on-hit"),
  chance: z.number().min(0).max(1),
  apply: OnHitApplySchema,
});

export const AffixEffectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stat"), stat: Id, value: z.number() }),
  OnHitEffectSchema,
  /** Adds to the weapon's attack range. */
  z.strictObject({ kind: z.literal("reach"), value: z.number().int() }),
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
  /** Slots taken when equipped; several = multi-slot item (D11). */
  occupies: z.array(Id).min(1),
  /** Weapons set a character's basic attack (gear grants verbs, GDD 6.8). */
  attack: AttackSchema.optional(),
  armor: NonNegInt.optional(),
  stats: StatMap.optional(),
  grantsSkills: z.array(Id).optional(),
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
