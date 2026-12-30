import { loadContent, type TownStore } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyTownCommand,
  emptyStore,
  missingCost,
  packedFor,
  partyBuilds,
  plainItem,
  withoutPacked,
  type TownCommand,
  type TownState,
} from "../../src/index.ts";

const content = loadContent();
const smiths = content.guilds.find((g) => g.id === "blacksmiths")!;
const { sells, buys } = smiths.quartermaster;
const dagger = sells.findIndex((w) => w.kind === "item" && w.item === "dagger");
const party = partyBuilds(content, content.parties[0]!.id);
const town = (store: Partial<TownStore> = {}): TownState => ({
  store: { ...emptyStore(content), ...store },
  party,
});
const done = (state: TownState, command: TownCommand): TownState => {
  const result = applyTownCommand(content, state, command);
  if (!result.ok) throw new Error(result.error);
  return result;
};
const refusal = (state: TownState, command: TownCommand): string | null => {
  const result = applyTownCommand(content, state, command);
  return result.ok ? null : result.error;
};

describe("a guild's quartermaster", () => {
  it("sells plain gear for money, and it goes into the store", () => {
    const price = sells[dagger]!.price;
    const before = town({ gold: price + 3 });
    const { store } = done(before, { type: "buy", guild: smiths.id, ware: dagger });
    expect(store.gold).toBe(3);
    expect(store.items).toEqual([{ item: "dagger", rarity: "common", affixes: [] }]);
    expect(before.store.items).toEqual([]);
  });

  it("gives nothing on credit, and never a part of a thing or less than none", () => {
    const poor = town({ gold: 1 });
    const buy = (count?: number): TownCommand => ({
      type: "buy",
      guild: smiths.id,
      ware: dagger,
      ...(count !== undefined && { count }),
    });
    expect(refusal(poor, buy())).toBe(
      `That costs ${sells[dagger]!.price} gold, and you have 1 gold.`,
    );
    const rich = town({ gold: 1000 });
    for (const count of [0, -1, 0.5, NaN]) expect(refusal(rich, buy(count))).toBeTruthy();
    expect(refusal(rich, { type: "buy", guild: "bakers", ware: 0 })).toBe(
      "There is no such guild.",
    );
    expect(refusal(rich, { type: "buy", guild: smiths.id, ware: 99 })).toBe(
      "That is not for sale here.",
    );
  });

  it("buys the materials of its craft, as many as one has, and no others", () => {
    const { material, price } = buys[0]!;
    const sell = (count: number, what = material): TownCommand => ({
      type: "sell",
      guild: smiths.id,
      material: what,
      count,
    });
    const before = town({ gold: 0, materials: { [material]: 3, cloth: 1 } });
    const { store } = done(before, sell(2));
    expect([store.gold, store.materials]).toEqual([2 * price, { [material]: 1, cloth: 1 }]);
    expect(refusal(before, sell(4))).toContain("and you have 3");
    expect(refusal(before, sell(-4))).toBe("Choose how many.");
    expect(refusal(before, sell(1, "cloth"))).toBe("Nobody here has any use for that.");
  });
});

describe("the player's own craft", () => {
  it("everything there is to know can be made from what it takes, and uses that up", () => {
    for (const recipe of content.recipes) {
      const materials = Object.fromEntries(recipe.needs.map((n) => [n.material, n.count]));
      const make: TownCommand = { type: "make", recipe: recipe.id };
      const { store } = done(town({ materials, surveys: recipe.surveys ?? 0 }), make);
      const { makes } = recipe;
      if (makes.kind === "supply") expect(store.supplies).toEqual({ [makes.supply]: makes.count });
      else expect(store.items).toEqual([plainItem(content, makes.item)]);
      expect([store.materials, store.surveys]).toEqual([{}, 0]);
      expect(refusal(town(), make)).toContain("That takes");
    }
  });

  it("what is missing can be bought on the spot, for what the guilds ask", () => {
    const bow = content.recipes.find((r) => r.id === "shortbow")!;
    const poor = town({ materials: { timber: 1 }, gold: 100 });
    const cost = missingCost(content, poor.store, bow)!;
    expect(cost).toBeGreaterThan(0);
    const { store } = done(poor, { type: "make", recipe: bow.id, buy: true });
    expect([store.gold, store.materials]).toEqual([100 - cost, {}]);
    expect(store.items).toEqual([plainItem(content, "shortbow")]);
    expect(
      refusal(town({ gold: cost - 1, materials: { timber: 1 } }), {
        type: "make",
        recipe: bow.id,
        buy: true,
      }),
    ).toContain("That costs");
  });

  it("a surveyed room can't be bought", () => {
    const map = content.recipes.find((r) => r.surveys)!;
    const rich = town({ gold: 1000 });
    expect(missingCost(content, rich.store, map)).toBeNull();
    expect(refusal(rich, { type: "make", recipe: map.id, buy: true })).toContain("That takes");
  });

  it("somebody new can afford to make a weapon of each type they can fight with", () => {
    const { store } = town({ gold: content.rules.money.start });
    for (const type of content.jobs.find((j) => j.id === "adventurer")!.weapons!) {
      const costs = content.recipes
        .filter(
          ({ makes }) =>
            makes.kind === "item" &&
            content.items.find((i) => i.id === makes.item)!.attack?.type === type,
        )
        .map((r) => missingCost(content, store, r) ?? Infinity);
      expect(Math.min(...costs), type).toBeLessThanOrEqual(store.gold);
    }
  });

  it("a map needs rooms that were surveyed", () => {
    const map = content.recipes.find((r) => r.surveys)!;
    const materials = Object.fromEntries(map.needs.map((n) => [n.material, n.count]));
    expect(refusal(town({ materials }), { type: "make", recipe: map.id })).toContain(
      "surveyed rooms",
    );
  });
});

describe("dressing from the store", () => {
  const helm = { item: "iron-helm", rarity: "common", affixes: [] };
  const wearer = party.findIndex((b) => b.equipment.some((e) => e.item === "leather-cap"));

  it("what is put on leaves the store, and what it takes the place of goes there", () => {
    const had = party[wearer]!.equipment.find((e) => e.item === "leather-cap")!;
    const after = done(town({ items: [helm] }), { type: "equip", item: 0, member: wearer });
    expect(after.store.items).toEqual([had]);
    expect(after.party[wearer]!.equipment).toContainEqual(helm);
    expect(party[wearer]!.equipment).toContainEqual(had);
  });

  it("what is taken off goes into the store", () => {
    const at = party[wearer]!.equipment.findIndex((e) => e.item === "leather-cap");
    const after = done(town(), { type: "unequip", member: wearer, item: at });
    expect(after.store.items).toEqual([party[wearer]!.equipment[at]]);
    expect(after.party[wearer]!.equipment).toHaveLength(party[wearer]!.equipment.length - 1);
  });

  it("of two rings, the one to go can be chosen", () => {
    const ring = (affix: string) => ({ item: "copper-ring", rarity: "uncommon", affixes: [affix] });
    const [first, second, third] = content.affixes
      .filter((a) => a.slots.includes("ring"))
      .map((a) => ring(a.id));
    const me = { ...party[0]!, equipment: [first!, second!] };
    const state = { store: { ...emptyStore(content), items: [third!] }, party: [me] };
    const after = done(state, { type: "equip", item: 0, member: 0, replace: 1 });
    expect(after.party[0]!.equipment).toEqual([first, third]);
    expect(after.store.items).toEqual([second]);
  });

  it("gear can be broken down for materials, but not what there is only one of", () => {
    const { store } = done(town({ items: [helm] }), { type: "disassemble", item: 0 });
    expect(store.items).toEqual([]);
    expect(store.materials).toEqual({ "iron-scrap": 2 });
    const sword = { item: "kept-sword", rarity: "common", affixes: [] };
    expect(refusal(town({ items: [sword] }), { type: "disassemble", item: 0 })).toContain(
      "the only one there is",
    );
  });
});

describe("what comes along into the dungeon", () => {
  it("some of each supply does, and the others stay in town", () => {
    const { carry } = content.rules.run;
    const store = { ...emptyStore(content), supplies: { ration: carry + 2, "route-map": 1 } };
    expect(packedFor(content, store)).toEqual({ ration: carry, "route-map": 1 });
    expect(withoutPacked(content, store).supplies).toEqual({ ration: 2 });
  });
});
