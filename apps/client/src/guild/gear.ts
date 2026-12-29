/**
 * What the equipment page of the adventurer card shows: the places on somebody's body with what is in
 * them, and which of the gear on hand could go there. Pure; the rules are the core's (`wearing`).
 */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import { equipmentBySlot } from "@dungeonsurge/core";
import { putOn } from "../things.ts";

export interface GearPlace {
  /** Its slot, and which one of it where there are several: "ring-1". */
  id: string;
  slot: string;
  name: string;
  /** What is worn there, and its place in `build.equipment`; null when nothing is. */
  worn: { item: ItemInstance; at: number } | null;
  /** The name of the place it is shown in already, when it fills more than one: a two-handed weapon, a robe. */
  partOf: string | null;
}

/** Every place gear can be worn, in the order of the data. */
export function gearPlaces(content: Content, build: CharacterBuild): GearPlace[] {
  const first = new Map<number, string>();
  return equipmentBySlot(content, build).flatMap(({ slot, items }) =>
    items.map((held, i) => {
      const partOf = held ? (first.get(held.index) ?? null) : null;
      if (held && partOf === null) first.set(held.index, slot.name);
      return {
        id: `${slot.id}-${i}`,
        slot: slot.id,
        name: slot.name,
        worn: held && { item: held.instance, at: held.index },
        partOf,
      };
    }),
  );
}

export interface HandRow {
  item: ItemInstance;
  /** Its place among the things on hand; the first one's, when there are several alike. */
  at: number;
  many: number;
  /** What it would take the place of and what that changes, or why it can't be worn. */
  text: string;
  refused: boolean;
}

/** The thing that makes room for `item` when it goes to `place`; undefined leaves that to the rules. */
export function makesRoom(
  content: Content,
  place: GearPlace | null,
  item: ItemInstance,
): number | undefined {
  const fits = indexContent(content)
    .items.get(item.item)
    ?.occupies.includes(place?.slot ?? "");
  return fits ? place?.worn?.at : undefined;
}

/** What is on hand for a place, or all of it: what can be worn first, place by place, the finest first. */
export function handRows(
  content: Content,
  build: CharacterBuild,
  items: readonly ItemInstance[],
  place: GearPlace | null,
): HandRow[] {
  const index = indexContent(content);
  const slots = (item: ItemInstance): readonly string[] =>
    index.items.get(item.item)?.occupies ?? [];
  const alike = new Map<string, HandRow>();
  items.forEach((item, at) => {
    if (place && !slots(item).includes(place.slot)) return;
    const key = JSON.stringify([item.item, item.rarity, item.affixes]);
    const same = alike.get(key);
    if (same) return void same.many++;
    const replace = makesRoom(content, place, item);
    const { text, refused } = putOn(content, build, item, replace === undefined ? {} : { replace });
    alike.set(key, { item, at, many: 1, text, refused: refused !== null });
  });
  const order = ({ item }: HandRow): number =>
    content.slots.findIndex((slot) => slots(item).includes(slot.id));
  const fine = ({ item }: HandRow): number => index.rarities.get(item.rarity)?.affixCount ?? 0;
  return [...alike.values()].sort(
    (a, b) => Number(a.refused) - Number(b.refused) || order(a) - order(b) || fine(b) - fine(a),
  );
}
