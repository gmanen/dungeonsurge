import { describe, expect, it } from "vitest";
import { encounterSetup, monsterUnitSpec, partyBuilds } from "../src/index.ts";
import { content } from "./helpers.ts";

describe("monsters", () => {
  it("become units straight from the data", () => {
    const chief = monsterUnitSpec(content, "goblin-chief");
    expect(chief).toMatchObject({ name: "Goblin Chief", kind: "monster", ai: "rusher", level: 4 });
    expect(chief.loadout).toEqual(["war-cry"]);
    expect(() => monsterUnitSpec(content, "dragon")).toThrow(/unknown monster/);
  });

  it("an elite has its own name, an extra skill and better stats (D14)", () => {
    const plain = monsterUnitSpec(content, "giant-rat");
    const elite = monsterUnitSpec(content, "giant-rat", {
      name: "Old Gnawer",
      extraSkills: ["web-spit"],
    });
    const { statBonus, levelBonus } = content.rules.elite;
    expect(elite.name).toBe("Old Gnawer");
    expect(elite.tags).toContain("elite");
    expect(elite.loadout).toContain("web-spit");
    expect(elite.level).toBe(plain.level + levelBonus);
    expect(elite.stats.con).toBe(plain.stats.con! + statBonus);
  });
});

describe("encounters", () => {
  it("place the party on the player starts and the monsters where the data says", () => {
    const setup = encounterSetup(content, {
      encounter: "rat-cellar",
      party: partyBuilds(content, "starter"),
      seed: 1,
    });
    const encounter = content.encounters.find((e) => e.id === "rat-cellar")!;
    expect(setup.units.filter((u) => u.team === "players").map((u) => u.position)).toEqual(
      encounter.playerStarts.slice(0, 4),
    );
    expect(setup.units.filter((u) => u.team === "monsters")).toHaveLength(
      encounter.monsters.length,
    );
  });
});
