/** Helpers for run tests. The run-rules work adds what its tests need. */
import type { ItemInstance } from "@dungeonsurge/content";
import { content } from "../helpers.ts";

export const TERRITORY = "upper-warrens";

export const item = (id: string, rarity = "common", affixes: string[] = []): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

export { content };
