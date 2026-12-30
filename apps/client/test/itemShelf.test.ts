import { loadContent, type ItemInstance } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { filterChoices, itemStacks, passes } from "../src/itemFilter.ts";
import { popoverSpot } from "../src/popover.ts";

const content = loadContent();
const plain = (item: string): ItemInstance => ({ item, rarity: "common", affixes: [] });
const fine: ItemInstance = { item: "copper-ring", rarity: "uncommon", affixes: ["of-the-bear"] };
const items = [
  plain("copper-ring"),
  plain("iron-helm"),
  fine,
  plain("longbow"),
  plain("copper-ring"),
  plain("short-sword"),
  plain("wooden-shield"),
];
const stacks = itemStacks(content, items);

describe("gear on a shelf", () => {
  it("lies slot by slot, the finest first, with things that are alike as one", () => {
    expect(stacks.map(({ item, many }) => [item.item, item.rarity, many])).toEqual([
      ["short-sword", "common", 1],
      ["longbow", "common", 1],
      ["wooden-shield", "common", 1],
      ["iron-helm", "common", 1],
      ["copper-ring", "uncommon", 1],
      ["copper-ring", "common", 2],
    ]);
    // A command names a thing by its place among all of them.
    for (const { item, at } of stacks) expect(items[at]).toEqual(item);
  });

  it("can be filtered by every slot that something is there for", () => {
    const { slots } = filterChoices(content, stacks, null);
    expect(slots.map(({ id, many }) => [id, many])).toEqual([
      ["main-hand", 2],
      ["off-hand", 2],
      ["head", 1],
      ["ring", 3],
    ]);
  });

  it("shows a weapon for two hands under both of them", () => {
    for (const slot of ["main-hand", "off-hand"])
      expect(passes(content, plain("longbow"), { slot, type: null })).toBe(true);
    expect(passes(content, plain("longbow"), { slot: "head", type: null })).toBe(false);
  });

  it("offers the types of what goes into the chosen slot", () => {
    const types = filterChoices(content, stacks, "main-hand").types.map(({ id }) => id);
    expect(types).toEqual(["sword", "bow"]);
    const all = filterChoices(content, stacks, null).types;
    expect(all.map(({ name, many }) => [name, many])).toEqual([
      ["Weapon", 2],
      ["Armor", 2],
      ["Accessory", 3],
    ]);
    expect(passes(content, plain("longbow"), { slot: null, type: "weapon" })).toBe(true);
    expect(passes(content, plain("short-sword"), { slot: "main-hand", type: "bow" })).toBe(false);
  });
});

describe("the sheet that tells about a thing", () => {
  const screen = { width: 390, height: 844 };
  const at = (left: number, top: number) => ({ left, top, right: left + 56, bottom: top + 56 });

  it("lies under its picture, or over it near the bottom", () => {
    const sheet = { width: 300, height: 260 };
    expect(popoverSpot(at(100, 200), sheet, screen).top).toBe(264);
    expect(popoverSpot(at(100, 700), sheet, screen).top).toBe(700 - 8 - 260);
  });

  it("never leaves the screen, however much it has to tell", () => {
    for (const left of [0, 160, 334])
      for (const top of [0, 400, 788])
        for (const height of [120, 500, 2000]) {
          const spot = popoverSpot(at(left, top), { width: 350, height }, screen);
          expect(spot.left).toBeGreaterThanOrEqual(8);
          expect(spot.left + 350).toBeLessThanOrEqual(382);
          expect(spot.top).toBeGreaterThanOrEqual(8);
          expect(spot.top + spot.height).toBeLessThanOrEqual(836);
        }
  });
});
