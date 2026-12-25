import { describe, expect, it } from "vitest";
import data from "../data/town.json" with { type: "json" };
import { loadCity, loadTown, TownSchema } from "../src/index.ts";

const changed = (change: (town: ReturnType<typeof loadTown>) => void) => {
  const town = structuredClone(data) as unknown as ReturnType<typeof loadTown>;
  change(town);
  return TownSchema.safeParse(town);
};

describe("the town's plan", () => {
  it("is valid and has a house for every craft and the market", () => {
    const town = loadTown();
    expect(town.buildings.flatMap((b) => b.craft ?? []).sort()).toEqual([
      "alchemist",
      "blacksmith",
      "cartographer",
      "jeweler",
      "leatherworker",
      "tailor",
    ]);
    expect(town.stalls.map((s) => s.id)).toContain("bank");
  });
  it("the city of guilds is valid too, and has every craft of the town", () => {
    const crafts = (plan: ReturnType<typeof loadTown>) =>
      plan.buildings.flatMap((b) => b.craft ?? []).sort();
    expect(crafts(loadCity())).toEqual(crafts(loadTown()));
  });
  it("refuses an edge that is both, haze that ends before it begins, and a lawn of no size", () => {
    expect(changed((t) => (t.edge = { ...t.edge, round: 9 } as never)).success).toBe(false);
    expect(changed((t) => (t.air = { from: 30, to: 20 })).success).toBe(false);
    expect(changed((t) => t.lawns.push([0, 0, 0])).success).toBe(false);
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
  });
  it("refuses the same building twice, also as a stall", () => {
    expect(changed((t) => t.buildings.push(t.buildings[0]!)).success).toBe(false);
    expect(changed((t) => (t.stalls[0]!.id = t.buildings[0]!.id)).success).toBe(false);
  });
});
