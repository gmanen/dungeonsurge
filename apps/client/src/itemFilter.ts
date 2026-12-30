/**
 * What is on hand, in order: things that are alike as one, and which of them go into a place or are of a
 * type. Pure; the slots and the weapon types come from the data.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { titleCase } from "./text.ts";

/** Things that are alike. */
export interface ItemStack {
  item: ItemInstance;
  /** The place of the first of them among all the things on hand. */
  at: number;
  many: number;
}

/** What somebody wants to see; null is all of it. */
export interface ItemFilter {
  slot: string | null;
  type: string | null;
}

export interface FilterChoice {
  id: string;
  name: string;
  /** How many things it leaves. */
  many: number;
}

export const ALL_ITEMS: ItemFilter = { slot: null, type: null };

const slotsOf = (content: Content, item: ItemInstance): readonly string[] =>
  indexContent(content).items.get(item.item)?.occupies ?? [];

/** Among all of it weapons, armor and so on; in one `slot` a weapon's own type. */
export function itemType(
  content: Content,
  item: ItemInstance,
  slot: string | null,
): { id: string; name: string } {
  const index = indexContent(content);
  const base = index.items.get(item.item);
  const weapon = slot === null ? undefined : index.weapons.get(base?.attack?.type ?? "");
  const kind = base?.kind ?? "";
  return weapon ? { id: weapon.id, name: weapon.name } : { id: kind, name: titleCase(kind) };
}

/** Everything on hand, slot by slot in the order of the data, then by type, the finest first. */
export function itemStacks(content: Content, items: readonly ItemInstance[]): ItemStack[] {
  const index = indexContent(content);
  const alike = new Map<string, ItemStack>();
  items.forEach((item, at) => {
    const key = JSON.stringify([item.item, item.rarity, item.affixes]);
    const same = alike.get(key);
    if (same) same.many++;
    else alike.set(key, { item, at, many: 1 });
  });
  const slot = ({ item }: ItemStack): number =>
    content.slots.findIndex(({ id }) => slotsOf(content, item).includes(id));
  const type = ({ item }: ItemStack): number =>
    content.weapons.findIndex(({ id }) => id === index.items.get(item.item)?.attack?.type);
  const fine = ({ item }: ItemStack): number => index.rarities.get(item.rarity)?.affixCount ?? 0;
  return [...alike.values()].sort(
    (a, b) => slot(a) - slot(b) || type(a) - type(b) || fine(b) - fine(a),
  );
}

export const passes = (content: Content, item: ItemInstance, filter: ItemFilter): boolean =>
  (filter.slot === null || slotsOf(content, item).includes(filter.slot)) &&
  (filter.type === null || itemType(content, item, filter.slot).id === filter.type);

/** What can be chosen: the slots something is there for, and the types of what goes into the chosen one. */
export function filterChoices(
  content: Content,
  stacks: readonly ItemStack[],
  slot: string | null,
): { slots: FilterChoice[]; types: FilterChoice[] } {
  const many = (some: readonly ItemStack[]): number => some.reduce((all, s) => all + s.many, 0);
  const slots = content.slots
    .map(({ id, name }) => ({
      id,
      name,
      many: many(stacks.filter(({ item }) => slotsOf(content, item).includes(id))),
    }))
    .filter((choice) => choice.many > 0);
  const types = new Map<string, FilterChoice>();
  for (const { item, many: n } of stacks) {
    if (!passes(content, item, { slot, type: null })) continue;
    const { id, name } = itemType(content, item, slot);
    const same = types.get(id);
    if (same) same.many += n;
    else types.set(id, { id, name, many: n });
  }
  return { slots, types: [...types.values()] };
}
