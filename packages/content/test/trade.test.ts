import { describe, expect, it } from "vitest";
import { loadCity, loadContent, moneyText, rawContent, TownSchema } from "../src/index.ts";
import { companionBuild } from "../src/companions.ts";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (d: Record<string, any>) => void, text: string) =>
  expect(issuesFor(mutate)).toContainEqual(expect.stringContaining(text));
const guild = (d: Record<string, any>, id: string) => d.guilds.find((g: any) => g.id === id);
const content = loadContent();

describe("crafts", () => {
  it("every companion has a craft of the city, and keeps it as a member of the party", () => {
    const crafts = content.crafts.filter((c) => !c.player).map((c) => c.id);
    for (const c of content.companions) {
      expect(crafts).toContain(c.craft);
      expect(companionBuild(c).craft).toBe(c.craft);
    }
    fires((d) => (d.companions[0].craft = "baker"), 'unknown craft "baker"');
  });

  it("cartography is the player's own craft, and no companion's", () => {
    fires((d) => (d.companions[0].craft = "cartographer"), "is the player's own craft");
    fires((d) => (d.presets[0].craft = "tailor"), "only companions have one");
    fires((d) => (d.crafts[0].player = true), "exactly one of them is the player's own");
  });

  it("every material is of use to a craft, and every craft has a material", () => {
    fires((d) => (d.materials[0].crafts = ["baker"]), 'unknown craft "baker"');
    fires((d) => d.materials[0].crafts.push(d.materials[0].crafts[0]), "lists a craft twice");
    fires(
      (d) => d.crafts.push({ id: "baker", name: "Baker", description: "Bread." }),
      "no guild and no companion has this craft",
    );
    fires(
      (d) => d.crafts.push({ id: "baker", name: "Baker", description: "Bread." }),
      "no material is of any use to it",
    );
  });
});

describe("guilds", () => {
  it("only sell and buy what there is, each thing once", () => {
    fires((d) => (guild(d, "tailors").craft = "baker"), 'unknown craft "baker"');
    const sells = (d: any, ware: any) => guild(d, "tailors").quartermaster.sells.push(ware);
    fires((d) => sells(d, { kind: "item", item: "hat", price: 9 }), 'sells unknown item "hat"');
    fires((d) => sells(d, { kind: "supply", supply: "pie", price: 9 }), 'unknown supply "pie"');
    fires((d) => sells(d, { kind: "material", material: "cloth", price: 9 }), "twice");
    fires((d) => sells(d, { kind: "item", item: "kept-sword", price: 9 }), "one of a kind");
    const buys = (d: any, material: string) =>
      guild(d, "tailors").quartermaster.buys.push({ material, price: 1 });
    fires((d) => buys(d, "stardust"), 'buys unknown material "stardust"');
    fires((d) => buys(d, "cloth"), 'buys material "cloth" twice');
  });

  it("no money is made by carrying things from one guild to the other", () => {
    fires(
      (d) => guild(d, "jewelers").quartermaster.buys.push({ material: "cloth", price: 4 }),
      "walking to and fro",
    );
    fires((d) => {
      const { sells } = guild(d, "blacksmiths").quartermaster;
      sells.find((w: any) => w.item === "mace").price = 3;
    }, "but taken apart its materials are bought for");
  });

  it("have their hall in the city, and money is written the same everywhere", () => {
    const halls = loadCity().buildings.map((b) => b.id);
    for (const { hall } of content.guilds) expect(halls).toContain(hall);
    expect(moneyText(content, 40)).toBe("40 gold");
  });

  it("nobody in the city opens the page of a guild that is not there", () => {
    const city = structuredClone(loadCity());
    city.folk[0]!.opens = { panel: "shop", guild: "bakers", label: "Shop" };
    expect(TownSchema.safeParse(city).error?.issues[0]?.message).toContain('guild "bakers"');
    city.folk[0]!.opens = { panel: "craft", craft: "alchemist", label: "Work" };
    expect(TownSchema.safeParse(city).error?.issues[0]?.message).toContain('"alchemist"');
    city.folk[0]!.opens = { panel: "craft", craft: "cartographer", label: "Work" };
    expect(TownSchema.safeParse(city).success).toBe(true);
  });
});

describe("recipes", () => {
  it("need and make what there is, and only of a craft that somebody in the city keeps", () => {
    expect(rawContent.recipes.length).toBeGreaterThan(0);
    fires((d) => (d.recipes[0].craft = "baker"), 'unknown craft "baker"');
    fires((d) => {
      d.guilds = d.guilds.filter((g: any) => g.id !== "tailors");
    }, "nobody could make it");
    fires((d) => delete d.crafts.find((c: any) => c.id === "tailor").page, "no title");
    fires((d) => (d.recipes[0].needs[0].material = "stardust"), 'unknown material "stardust"');
    fires((d) => d.recipes[0].needs.push({ ...d.recipes[0].needs[0] }), "twice");
    fires((d) => (d.recipes[0].makes.supply = "pie"), 'makes unknown supply "pie"');
    const sword = (d: Record<string, any>) => d.recipes.find((r: any) => r.id === "short-sword");
    fires((d) => (sword(d).makes.item = "hat"), 'makes unknown item "hat"');
    fires((d) => (sword(d).makes.item = "kept-sword"), "one of a kind");
    fires((d) => (sword(d).needs[0].count = 1), "gives more iron-scrap than it takes");
  });

  it("each has a place in the city where it is made", () => {
    const city = loadCity();
    const places = [...city.folk, ...Object.values(city.things)].flatMap(({ opens }) =>
      opens?.panel === "craft" ? [opens.craft] : [],
    );
    for (const { craft } of content.recipes) expect(places).toContain(craft);
  });

  it("make a weapon of every type the Adventurer and the first jobs fight with", () => {
    const made = new Set(
      content.recipes.flatMap(({ makes }) =>
        makes.kind === "item" ? [content.items.find((i) => i.id === makes.item)!.attack?.type] : [],
      ),
    );
    const first = content.jobs.filter((j) => j.tier <= 1 && j.holder !== "companion");
    for (const type of first.flatMap((j) => j.weapons ?? [])) expect(made).toContain(type);
  });
});
