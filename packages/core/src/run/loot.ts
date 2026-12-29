/**
 * Loot (D13): rolling a loot table, rolling an item's rarity and affixes,
 * and what disassembling an item gives.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { affixOptions } from "../character/edit.ts";
import type { Rng } from "../rng.ts";
import { roundBy } from "./scale.ts";
import type { RunScale } from "./types.ts";
import { pickWeighted } from "./weighted.ts";

/** How much more there is to find, and how much finer it is. */
export type Finds = Pick<RunScale, "loot" | "rarity" | "healing">;
const AS_MADE: Finds = { loot: 1, rarity: 1, healing: 1 };

export interface Loot {
  items: ItemInstance[];
  materials: Record<string, number>;
  supplies: Record<string, number>;
}

export const addCounts = (
  into: Record<string, number>,
  from: Readonly<Record<string, number>>,
): Record<string, number> => {
  const out = { ...into };
  for (const [id, n] of Object.entries(from)) out[id] = (out[id] ?? 0) + n;
  return out;
};

/** Whether a supply gives health back. */
const isHealing = (content: Content, supply: string): boolean => {
  const kind = indexContent(content).supplies.get(supply)?.use.kind;
  return kind === "heal" || kind === "rest";
};

/** What a territory gives the party to take along, on a run this hard. */
export const suppliesFor = (
  content: Content,
  given: Readonly<Record<string, number>>,
  scale: Pick<RunScale, "healing"> | null,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(given).map(([id, n]) => [
      id,
      isHealing(content, id) ? Math.round(n * (scale?.healing ?? 1)) : n,
    ]),
  );

/** How often a rarity comes up; those with affixes `finer` times as often. */
export const rarityWeight = (rarity: Content["rarities"][number], finer: number): number =>
  (rarity.dropWeight ?? 0) * (rarity.affixCount > 0 ? finer : 1);

/**
 * A new item of a base: its rarity drawn on `rarities[].dropWeight` (D13),
 * where those with affixes weigh `finer` times as much, then that rarity's number of affixes picked among those that fit one of the
 * slots the base occupies, none twice. When too few fit, the item drops to
 * the highest rarity before it in rarities.json whose affix count fits.
 */
export function rollItem(content: Content, itemId: string, rng: Rng, finer = 1): ItemInstance {
  const fitting = affixOptions(content, itemId).map((a) => a.id);
  const drawn = pickWeighted(rng, content.rarities, (r) => rarityWeight(r, finer));
  const order = content.rarities.indexOf(drawn);
  const rarity =
    content.rarities
      .slice(0, order + 1)
      .reverse()
      .find((r) => r.affixCount <= fitting.length) ?? drawn;
  const affixes = rng.shuffle(fitting).slice(0, rarity.affixCount);
  return { item: itemId, rarity: rarity.id, affixes };
}

/**
 * Rolls a loot table from loot.json: what is always in it, then `rolls` entries drawn by weight, each independently.
 * `finds`: a harder run has more of these rolls, finer gear, and fewer draughts and rations among it.
 */
export function rollLoot(
  content: Content,
  tableId: string,
  rng: Rng,
  finds: Finds | null = AS_MADE,
): Loot {
  const { loot: more, rarity: finer, healing } = finds ?? AS_MADE;
  const table = indexContent(content).loot.get(tableId);
  if (!table) throw new Error(`unknown loot table "${tableId}"`);
  const loot: Loot = { items: [], materials: {}, supplies: {} };
  for (const sure of table.always ?? []) {
    if ("supply" in sure) loot.supplies = addCounts(loot.supplies, { [sure.supply]: sure.count });
    else loot.items.push({ ...sure, affixes: [...sure.affixes] });
  }
  const rolls = Math.max(1, roundBy(rng, table.rolls * more));
  for (let i = 0; i < rolls; i++) {
    const entry = pickWeighted(
      rng,
      table.entries,
      (e) => e.weight * (e.kind === "supply" && isHealing(content, e.supply) ? healing : 1),
    );
    switch (entry.kind) {
      case "item": {
        const bases = entry.items ?? content.items.flatMap((i) => (i.unique ? [] : [i.id]));
        loot.items.push(rollItem(content, rng.pick(bases), rng, finer));
        break;
      }
      case "material":
        loot.materials = addCounts(loot.materials, {
          [entry.material]: rng.int(entry.min, Math.max(entry.min, entry.max)),
        });
        break;
      case "supply":
        loot.supplies = addCounts(loot.supplies, { [entry.supply]: entry.count });
        break;
      case "nothing":
        break;
    }
  }
  return loot;
}

/** What breaking an item down gives (D13): its base's salvage, plus its rarity's (an essence for green and above). */
export function salvageOf(content: Content, instance: ItemInstance): Record<string, number> {
  const index = indexContent(content);
  let materials: Record<string, number> = {};
  for (const part of [
    ...(index.items.get(instance.item)?.salvage ?? []),
    ...(index.rarities.get(instance.rarity)?.salvage ?? []),
  ]) {
    materials = addCounts(materials, { [part.material]: part.count });
  }
  return materials;
}
