import { describe, expect, it } from "vitest";
import { loadCity, loadContent } from "@dungeonsurge/content";
import { leaving } from "../src/town/leave.ts";
import { wayOut, type Spot } from "../src/town/walk.ts";

describe("coming out of the guild", () => {
  const from: Spot = [0, 0];
  const to: Spot = [0, -6];

  it("begins behind the door, unseen", () => {
    expect(leaving(from, to, 0)).toMatchObject({ at: [0, 0], seen: 0, far: 0 });
  });
  it("ends in the open, in the light and facing ahead", () => {
    const end = leaving(from, to, 60);
    expect(end).toMatchObject({ seen: 1, far: 1 });
    expect(end.at).toEqual([0, -6]);
    expect(end.facing[1]).toBe(-1);
  });
  it("never turns back on the way", () => {
    const steps = Array.from({ length: 50 }, (_, i) => leaving(from, to, i / 10).far);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
  it("leads away from the hall's front", () => {
    const town = loadCity();
    const hall = town.buildings.find((b) => b.id === loadContent().registration.hall)!;
    const way = wayOut(town, new Set(town.buildings.map((b) => b.id)), hall, 5.5);
    const far = ([x, y]: readonly [number, number]): number =>
      Math.hypot(x - hall.at[0], y - hall.at[1]);
    expect(far(way.to)).toBeGreaterThan(far(way.from) + 3);
  });
});
