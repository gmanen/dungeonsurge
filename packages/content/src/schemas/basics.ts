import { z } from "zod";
import { Color, Id, NonNegInt, PositiveInt } from "./common.ts";

export const StatSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  description: z.string().min(1),
});

export const RaritySchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  color: Color,
  /** D12, D19: rarity sets the number of affixes. */
  affixCount: NonNegInt,
  /** M2 loot (D13): relative chance that a looted item has this rarity. 0 or absent: never dropped. */
  dropWeight: z.number().nonnegative().optional(),
  /** Extra materials an item of this rarity gives when disassembled, on top of its base's. */
  salvage: z.array(z.strictObject({ material: Id, count: PositiveInt })).optional(),
  /** Armour of this rarity shows its fine version on a character made of parts. Looks only. */
  fine: z.boolean().optional(),
});

export const SlotSchema = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** How many of this slot a character has (2 for rings, D11). */
  count: PositiveInt,
});

export type Stat = z.infer<typeof StatSchema>;
export type Rarity = z.infer<typeof RaritySchema>;
export type Slot = z.infer<typeof SlotSchema>;
