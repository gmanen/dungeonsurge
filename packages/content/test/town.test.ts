import { describe, expect, it } from "vitest";
import data from "../data/city.json" with { type: "json" };
import { loadCity, TownSchema } from "../src/index.ts";

const changed = (change: (town: ReturnType<typeof loadCity>) => void) => {
  const town = structuredClone(data) as unknown as ReturnType<typeof loadCity>;
  change(town);
  return TownSchema.safeParse(town);
};

describe("the city's plan", () => {
  it("is valid and has a workshop for every craft, the inn, the bank and the market", () => {
    const town = loadCity();
    expect(town.buildings.flatMap((b) => b.craft ?? []).sort()).toEqual([
      "alchemist",
      "blacksmith",
      "cartographer",
      "jeweler",
      "leatherworker",
      "tailor",
    ]);
    const places = [...town.buildings, ...town.stalls].map((b) => b.id);
    expect(places).toEqual(expect.arrayContaining(["inn", "city-bank", "supplies"]));
  });
  it("refuses an edge of no size, haze that ends before it begins, and a lawn of no size", () => {
    expect(changed((t) => (t.edge.round = 0)).success).toBe(false);
    expect(changed((t) => (t.air = { from: 30, to: 20 })).success).toBe(false);
    expect(changed((t) => t.lawns.push([0, 0, 0])).success).toBe(false);
    expect(changed((t) => (t.paths[0]!.wide = 0)).success).toBe(false);
    expect(changed((t) => (t.paths[0]!.way.length = 1)).success).toBe(false);
  });
  it("refuses a place beyond the edge that has no size", () => {
    const beyond = (wide: number) =>
      changed((t) => (t.edge = { round: 50, beyond: [[-52, 0, wide]] })).success;
    expect(beyond(3)).toBe(true);
    expect(beyond(0)).toBe(false);
  });
  it("refuses a light that is not there", () => {
    expect(changed((t) => (t.light = "midnight")).success).toBe(false);
  });
  it("refuses colours stronger than painted, and more haze than all", () => {
    expect(changed((t) => (t.lights.afternoon!.colour = 1.2)).success).toBe(false);
    expect(changed((t) => (t.lights.afternoon!.hazy = 1.2)).success).toBe(false);
  });
  it("refuses the same person twice, and one who does what nobody can", () => {
    expect(changed((t) => t.folk.push(t.folk[0]!)).success).toBe(false);
    expect(changed((t) => (t.folk[0]!.doing = "juggle" as never)).success).toBe(false);
    expect(changed((t) => (t.folk[0]!.holds = ["ladder" as never])).success).toBe(false);
    const nothing = changed((t) => {
      t.folk[0]!.doing = "practise";
      delete t.folk[0]!.holds;
    });
    expect(nothing.success).toBe(false);
    const strolling = changed((t) => {
      t.folk[0]!.doing = "scan";
      t.folk[0]!.way = [[0, -10]];
    });
    expect(strolling.success).toBe(false);
  });
  it("refuses the same building twice, also as a stall", () => {
    expect(changed((t) => t.buildings.push(t.buildings[0]!)).success).toBe(false);
    expect(changed((t) => (t.stalls[0]!.id = t.buildings[0]!.id)).success).toBe(false);
  });
});
