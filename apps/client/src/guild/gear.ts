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
import { itemStacks, type ItemStack } from "../itemFilter.ts";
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

/** Things on hand that are alike. */
export interface HandRow extends ItemStack {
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

/** What is on hand, for whoever taps `place` or for no place in particular. */
export function handRows(
  content: Content,
  build: CharacterBuild,
  items: readonly ItemInstance[],
  place: GearPlace | null,
): HandRow[] {
  return itemStacks(content, items).map((stack) => {
    const replace = makesRoom(content, place, stack.item);
    const room = replace === undefined ? {} : { replace };
    const { text, refused } = putOn(content, build, stack.item, room);
    return { ...stack, text, refused: refused !== null };
  });
}
