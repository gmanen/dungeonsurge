import { loadCity, loadContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { layLabels, nearestDot, placesOf, spread, type Dot } from "../src/town/places.ts";

const town = loadCity();
const content = loadContent();
const places = placesOf(town, content);
const far = (a: Dot, b: Dot) => Math.hypot(a.x - b.x, a.y - b.y);

describe("what the map of the town marks", () => {
  it("everybody and everything that opens a page, wherever they are", () => {
    const opening = [
      ...town.folk.filter(({ opens }) => opens),
      ...[...town.buildings, ...town.stalls].filter(({ id }) => town.things[id]?.opens),
      ...[...town.props, ...town.background].filter((p) => p.opens ?? town.things[p.model]?.opens),
    ];
    const marked = places.filter(({ sort }) => ["shop", "quests", "craft"].includes(sort));
    expect(marked.map(({ at }) => at.join()).sort()).toEqual(
      opening.map(({ at }) => at.join()).sort(),
    );
  });

  it("a hall, a quest board and a quartermaster on the ground of every guild", () => {
    for (const { id } of content.guilds) {
      const sorts = places.filter(({ guild }) => guild === id).map(({ sort }) => sort);
      expect(sorts, id).toEqual(expect.arrayContaining(["guild", "quests", "shop"]));
    }
  });

  it("the board in the square says whose it is, the guild's own need not", () => {
    const boards = places.filter(({ board }) => board === "adventurers");
    expect(new Map(boards.map(({ name, guild }) => [name, guild]))).toEqual(
      new Map([
        ["Quest board", "adventurers"],
        ["Quest board (Adventurers' guild)", null],
      ]),
    );
  });

  it("the dungeon, the market, the inn and the bank round the square", () => {
    const names = places.filter(({ guild, board }) => guild === null && !board).map((p) => p.name);
    expect(names.sort()).toEqual(["Bank", "Inn", "Market", "The dungeon"]);
  });

  it("a place to craft at that is added to the data, by itself", () => {
    const smith = town.folk.find(({ id }) => id === "forge-hand")!;
    const opens = { panel: "craft", craft: "blacksmith", label: "Forge something" } as const;
    const more = { ...town, folk: [...town.folk, { ...smith, id: "new-smith", opens }] };
    const added = placesOf(more, content).find(({ who }) => who === "new-smith");
    expect(added).toMatchObject({ sort: "craft", name: "Forges", guild: "blacksmiths" });
  });
});

describe("marks and names on the map", () => {
  it("no two marks lie on each other, and those with room stay where they are", () => {
    const dots = [
      { x: 10, y: 10 },
      { x: 12, y: 10 },
      { x: 10, y: 10 },
      { x: 200, y: 50 },
    ];
    const laid = spread(dots, 20);
    for (const [i, a] of laid.entries())
      for (const b of laid.slice(i + 1)) expect(far(a, b)).toBeGreaterThan(19.5);
    expect(laid[3]).toEqual(dots[3]);
  });

  it("a finger finds the nearest mark, and none far away", () => {
    const dots = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ];
    expect(nearestDot(dots, { x: 20, y: 3 }, 25)).toBe(1);
    expect(nearestDot(dots, { x: 80, y: 0 }, 25)).toBe(-1);
  });

  it("a name moves off a mark and stays on the map", () => {
    const mark = { x: 40, y: 20 };
    const [at] = layLabels([{ ...mark, wide: 60, high: 20 }], [mark], 12, { wide: 300, high: 200 });
    expect(Math.abs(at!.x - mark.x) >= 42 || Math.abs(at!.y - mark.y) >= 22).toBe(true);
    expect(at!.x).toBeGreaterThanOrEqual(30);
    expect(at!.y).toBeGreaterThanOrEqual(10);
  });
});
