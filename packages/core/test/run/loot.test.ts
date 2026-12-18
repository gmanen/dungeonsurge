import { describe, expect, it } from "vitest";
import { createRng, rollItem, rollLoot, salvageOf, validateItemInstance } from "../../src/index.ts";
import { contentWith } from "../helpers.ts";
import { content, item } from "./helpers.ts";

const rarity = (id: string) => content.rarities.find((r) => r.id === id)!;

describe("loot", () => {
  it("gear drops mostly common, by the rarities' drop weights (D13)", () => {
    const rng = createRng(11);
    const counts: Record<string, number> = {};
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const rolled = rollItem(content, "leather-vest", rng);
      counts[rolled.rarity] = (counts[rolled.rarity] ?? 0) + 1;
    }
    const total = content.rarities.reduce((s, r) => s + (r.dropWeight ?? 0), 0);
    for (const r of content.rarities) {
      const expected = (r.dropWeight ?? 0) / total;
      expect(Math.abs((counts[r.id] ?? 0) / n - expected)).toBeLessThan(0.03);
    }
    expect(counts.legendary ?? 0).toBe(0);
  });

  it("a rolled item carries its rarity's number of affixes, each fitting a slot the item takes", () => {
    const rng = createRng(5);
    for (let i = 0; i < 500; i++) {
      const base = rng.pick(content.items);
      const rolled = rollItem(content, base.id, rng);
      expect(validateItemInstance(content, rolled)).toEqual([]);
      expect(rolled.affixes).toHaveLength(rarity(rolled.rarity).affixCount);
    }
  });

  it("when too few affixes fit, the item drops to a lower rarity", () => {
    // Leather Leggings (legs) fit two affixes; an epic needs three.
    const allEpic = contentWith((c) => {
      for (const r of c.rarities) r.dropWeight = r.id === "epic" ? 1 : 0;
    }, content);
    const rolled = rollItem(allEpic, "leather-leggings", createRng(1));
    expect(rolled.rarity).toBe("rare");
    expect(validateItemInstance(content, rolled)).toEqual([]);
  });

  it("a loot table gives what its entries say, the same for the same seed", () => {
    const a = rollLoot(content, "chest", createRng(3));
    expect(rollLoot(content, "chest", createRng(3))).toEqual(a);
    const table = content.loot.find((t) => t.id === "chest")!;
    const found =
      a.items.length +
      Object.keys(a.materials).length +
      Object.values(a.supplies).reduce((x, y) => x + y, 0);
    expect(found).toBeGreaterThan(0);
    expect(a.items.length).toBeLessThanOrEqual(table.rolls);
  });

  it("an item breaks down into its base's salvage, and green and above add their essence", () => {
    expect(salvageOf(content, item("mace"))).toEqual({ "iron-scrap": 2, timber: 1 });
    expect(
      salvageOf(content, item("copper-ring", "rare", ["of-strength", "of-precision"])),
    ).toEqual({
      "iron-scrap": 1,
      "blue-essence": 1,
    });
  });
});
