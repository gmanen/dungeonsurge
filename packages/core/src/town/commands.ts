/**
 * What the player does with what they own in town: buying, selling, making, and dressing the party from
 * the store. `applyTownCommand` changes nothing it is given: it returns the store and the party as they
 * are now, or a sentence that says why not.
 */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
  type TownStore,
  type Ware,
} from "@dungeonsurge/content";
import { takingOff, wearing } from "../run/commands.ts";
import { salvageOf } from "../run/loot.ts";
import { gain, pay, type StoreEdit } from "./store.ts";

/** The store, and the party that may wear what is in it, the player's character first. */
export interface TownState {
  store: TownStore;
  party: CharacterBuild[];
}

export type TownCommand =
  /** `ware`: its place in what the guild's quartermaster sells. */
  | { type: "buy"; guild: string; ware: number; count?: number }
  | { type: "sell"; guild: string; material: string; count: number }
  | { type: "make"; recipe: string }
  /**
   * `item`: its place in the store. What it takes the place of goes there. `replace`: the place among what
   * the member wears of the thing to swap for it, where there is a choice (which of two rings).
   */
  | { type: "equip"; item: number; member: number; replace?: number }
  /** `item`: its place among what the member wears. */
  | { type: "unequip"; member: number; item: number }
  | { type: "disassemble"; item: number };

export type TownResult = ({ ok: true } & TownState) | { ok: false; error: string };

const refuse = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isCount = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

/** A piece of gear as a guild sells it: of the lowest rarity, with nothing special about it. */
export const plainItem = (content: Content, item: string): ItemInstance => ({
  item,
  rarity: content.rarities[0]!.id,
  affixes: [],
});

const bought = (content: Content, ware: Ware, count: number): Partial<TownStore> => {
  switch (ware.kind) {
    case "item":
      return { items: Array.from({ length: count }, () => plainItem(content, ware.item)) };
    case "material":
      return { materials: { [ware.material]: count } };
    case "supply":
      return { supplies: { [ware.supply]: count } };
  }
};

function trade(
  content: Content,
  store: TownStore,
  command: Extract<TownCommand, { type: "buy" | "sell" }>,
): StoreEdit {
  const { count = 1 } = command;
  const keeper = indexContent(content).guilds.get(command.guild)?.quartermaster;
  if (!keeper) return refuse("There is no such guild.");
  if (!isCount(count)) return refuse("Choose how many.");
  if (command.type === "buy") {
    const ware = keeper.sells[command.ware];
    if (!ware) return refuse("That is not for sale here.");
    const paid = pay(content, store, { gold: ware.price * count });
    return paid.ok ? { ok: true, store: gain(paid.store, bought(content, ware, count)) } : paid;
  }
  const { material } = command;
  const wanted = keeper.buys.find((b) => b.material === material);
  if (!wanted) return refuse("Nobody here has any use for that.");
  const given = pay(content, store, { materials: { [material]: count } });
  return given.ok ? { ok: true, store: gain(given.store, { gold: wanted.price * count }) } : given;
}

function make(content: Content, store: TownStore, id: string): StoreEdit {
  const recipe = indexContent(content).recipes.get(id);
  if (!recipe) return refuse("Nobody knows how to make that.");
  const materials = Object.fromEntries(recipe.needs.map((n) => [n.material, n.count]));
  const given = pay(content, store, { materials, surveys: recipe.surveys ?? 0 });
  const { supply, count } = recipe.makes;
  return given.ok
    ? { ok: true, store: gain(given.store, { supplies: { [supply]: count } }) }
    : given;
}

export function applyTownCommand(
  content: Content,
  { store, party }: TownState,
  command: TownCommand,
): TownResult {
  const kept = (edit: StoreEdit): TownResult => (edit.ok ? { ...edit, party } : edit);
  const { items } = indexContent(content);
  const nameOf = (item: ItemInstance): string => items.get(item.item)?.name ?? item.item;
  switch (command.type) {
    case "buy":
    case "sell":
      return kept(trade(content, store, command));
    case "make":
      return kept(make(content, store, command.recipe));
    case "disassemble": {
      const item = store.items[command.item];
      if (!item) return refuse("There is no such item in the store.");
      if (items.get(item.item)?.unique)
        return refuse(`${nameOf(item)} is the only one there is: nobody takes it apart.`);
      const rest = { ...store, items: store.items.toSpliced(command.item, 1) };
      return { ok: true, store: gain(rest, { materials: salvageOf(content, item) }), party };
    }
    case "equip": {
      const item = store.items[command.item];
      const build = party[command.member];
      if (!item) return refuse("There is no such item in the store.");
      if (!build) return refuse("There is no such member in the party.");
      const edit = wearing(
        content,
        build,
        item,
        command.replace === undefined ? {} : { replace: command.replace },
      );
      if (!edit.ok) return refuse(`${build.name} can't wear the ${nameOf(item)}: ${edit.error}`);
      const replaced = build.equipment.filter((e) => !edit.build.equipment.includes(e));
      const rest = { ...store, items: store.items.toSpliced(command.item, 1) };
      return {
        ok: true,
        store: gain(rest, { items: replaced }),
        party: party.with(command.member, edit.build),
      };
    }
    case "unequip": {
      const build = party[command.member];
      if (!build) return refuse("There is no such member in the party.");
      const item = build.equipment[command.item];
      if (!item) return refuse(`${build.name} wears no such item.`);
      const edit = takingOff(content, build, command.item);
      if (!edit.ok)
        return refuse(`${build.name} can't take off the ${nameOf(item)}: ${edit.error}`);
      return {
        ok: true,
        store: gain(store, { items: [item] }),
        party: party.with(command.member, edit.build),
      };
    }
  }
}
