import { describe, expect, it } from "vitest";
import { rawContent, validateContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const byId = (list: any[], id: string) => list.find((x) => x.id === id);
const fires = (mutate: (d: Record<string, any>) => void, text: string) =>
  expect(issuesFor(mutate)).toContainEqual(expect.stringContaining(text));

/** First loot entry of a kind, across all tables. */
const entry = (d: Record<string, any>, kind: string) => {
  for (const t of d.loot) {
    const e = t.entries.find((x: any) => x.kind === kind);
    if (e) return e;
  }
  throw new Error(`no ${kind} loot entry`);
};
const room = (d: Record<string, any>, pick: (r: any) => boolean) => d.rooms.find(pick);
const territory = (d: Record<string, any>) => d.territories[0];
const bossOf = (d: Record<string, any>) =>
  territory(d).forced.find((f: any) => byId(d.rooms, f.room).boss);

describe("the run data in the repo", () => {
  it("passes every check", () => {
    expect(validateContent(rawContent).issues).toEqual([]);
  });
});

describe("materials and salvage", () => {
  it("a material of an unknown rarity is refused", () => {
    fires((d) => (d.materials[0].rarity = "mythic"), 'unknown rarity "mythic"');
  });

  it("a rarity whose salvage names an unknown material is refused", () => {
    fires(
      (d) => (d.rarities.find((r: any) => r.salvage).salvage[0].material = "stardust"),
      'salvage names unknown material "stardust"',
    );
  });

  it("a rarity's extra salvage must be a material of that rarity", () => {
    fires(
      (d) => (d.rarities.find((r: any) => r.salvage).salvage[0].material = "iron-scrap"),
      "a rarity's extra salvage is a material of that rarity",
    );
  });

  it("an item whose salvage names an unknown material is refused", () => {
    fires(
      (d) => (d.items[0].salvage[0].material = "stardust"),
      'salvage names unknown material "stardust"',
    );
  });

  it("a salvage list cannot name a material twice", () => {
    fires((d) => d.items[0].salvage.push({ ...d.items[0].salvage[0] }), "twice");
  });

  it("every item can be disassembled", () => {
    fires((d) => delete d.items[0].salvage, "has no salvage");
    fires((d) => (d.items[0].salvage = []), "has no salvage");
  });

  it("at least one rarity can drop", () => {
    fires(
      (d) => d.rarities.forEach((r: any) => (r.dropWeight = 0)),
      "no rarity has a dropWeight above 0",
    );
  });
});

describe("loot tables", () => {
  it("a loot table that names an unknown material is refused", () => {
    fires((d) => (entry(d, "material").material = "stardust"), 'unknown material "stardust"');
  });

  it("a material entry with min above max is refused", () => {
    fires((d) => Object.assign(entry(d, "material"), { min: 4, max: 2 }), "min 4 is above max 2");
  });

  it("a loot table that names an unknown supply is refused", () => {
    fires((d) => (entry(d, "supply").supply = "elixir"), 'unknown supply "elixir"');
  });

  it("a loot table that names an unknown item is refused", () => {
    fires((d) => (entry(d, "item").items = ["excalibur"]), 'unknown item "excalibur"');
  });

  it("a table of nothing but nothing is refused", () => {
    fires((d) => (d.loot[0].entries = [{ kind: "nothing", weight: 1 }]), "never gives anything");
  });
});

describe("room templates", () => {
  it("a room with an unknown encounter is refused", () => {
    fires(
      (d) => (room(d, (r) => r.encounters).encounters = ["dragon-lair"]),
      'unknown encounter "dragon-lair"',
    );
  });

  it("a room with an unknown fight loot table is refused", () => {
    fires(
      (d) => (room(d, (r) => r.fightLoot).fightLoot = "dragon-hoard"),
      'unknown fightLoot table "dragon-hoard"',
    );
  });

  it("a chest with an unknown loot table is refused", () => {
    fires(
      (d) => (room(d, (r) => r.chest).chest.loot = "dragon-hoard"),
      'unknown chest loot table "dragon-hoard"',
    );
  });

  it("a chest that can never appear is refused", () => {
    fires((d) => (room(d, (r) => r.chest).chest.chance = 0), "never appears");
  });

  it("fight loot needs a fight", () => {
    fires(
      (d) => (room(d, (r) => !r.encounters).fightLoot = d.loot[0].id),
      "has fightLoot but no encounters",
    );
  });

  it("a boss room needs a fight", () => {
    fires((d) => {
      const boss = room(d, (r) => r.boss);
      delete boss.encounters;
      delete boss.fightLoot;
    }, "a boss room needs encounters");
  });
});

describe("territories", () => {
  it("an unknown entrance, forced or filler room is refused", () => {
    fires((d) => (territory(d).entrance = "nowhere"), 'unknown entrance room "nowhere"');
    fires(
      (d) => territory(d).forced.push({ room: "nowhere", place: "near" }),
      'unknown forced room "nowhere"',
    );
    fires(
      (d) => territory(d).filler.push({ room: "nowhere", weight: 1 }),
      'unknown filler room "nowhere"',
    );
  });

  it("the party arrives in a room without a fight", () => {
    fires(
      (d) => (territory(d).entrance = room(d, (r) => r.encounters && !r.boss).id),
      "the party must arrive in a room without a fight",
    );
  });

  it("the entrance is not also a forced or filler room", () => {
    fires(
      (d) => territory(d).forced.push({ room: territory(d).entrance, place: "near" }),
      "is also a forced room",
    );
    fires(
      (d) => territory(d).filler.push({ room: territory(d).entrance, weight: 1 }),
      "is also a filler room",
    );
  });

  it("a territory starts with known supplies only", () => {
    fires((d) => (territory(d).supplies.elixir = 1), 'unknown supply "elixir"');
  });

  it("rooms.min cannot be above rooms.max", () => {
    fires((d) => (territory(d).rooms = { min: 12, max: 9 }), "rooms.min 12 is above rooms.max 9");
  });

  it("rooms.min leaves room for the entrance, every forced room and a filler", () => {
    fires((d) => {
      const t = territory(d);
      t.rooms.min = t.forced.length + 1;
    }, "at least one filler room need");
  });

  it("a territory without a boss room could never be completed", () => {
    fires((d) => {
      const t = territory(d);
      t.forced = t.forced.filter((f: any) => f !== bossOf(d));
    }, "could never be completed");
  });

  it("a boss room cannot be a filler room", () => {
    fires(
      (d) => territory(d).filler.push({ room: bossOf(d).room, weight: 1 }),
      "is a boss room; place boss rooms",
    );
  });

  it("there is at least one territory", () => {
    fires((d) => (d.territories = []), "a run needs at least one territory");
  });
});

describe("run rules", () => {
  it("an injury cannot last a minimum above its maximum", () => {
    fires(
      (d) => (d.rules.run.injuryRuns = { min: 4, max: 2 }),
      "rules.run.injuryRuns: min 4 is above max 2",
    );
  });
});
