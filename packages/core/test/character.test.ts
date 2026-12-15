import type { CharacterBuild } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { buildUnitSpec, jobPoints, monsterUnitSpec, validateBuild } from "../src/index.ts";
import { content } from "./helpers.ts";

const preset = (id: string): CharacterBuild => {
  const build = content.presets.find((p) => p.id === id);
  if (!build) throw new Error(`no preset ${id}`);
  return JSON.parse(JSON.stringify(build)) as CharacterBuild;
};

describe("building a character", () => {
  it("counts job points as the points spent on that job's skills (D9)", () => {
    expect(jobPoints(content, preset("warrior-sword-and-board"))).toEqual({
      adventurer: 1,
      warrior: 11,
    });
  });

  it("gives a sword-and-shield Warrior the sword's attack, armor from every piece and the shield's block", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    expect(unit.attack).toEqual({ range: 1, damage: 6, stat: "str" });
    expect(unit.armor).toBe(2 + 1 + 3 + 1);
    expect(unit.skills["shield-block"]).toBe(1);
    expect(unit.loadout).toEqual(["swipe", "charge", "provoke", "first-aid"]);
  });

  it("adds job stat bonuses and gear affixes to the base stats", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    const base = content.rules.character.baseStat;
    // 11 Warrior points: +4 STR, +4 DEX, +6 CON from the pattern; "of the Bear" adds +2 CON.
    expect(unit.stats).toMatchObject({
      str: base + 4,
      dex: base + 4,
      con: base + 6 + 2,
      agi: base,
    });
  });

  it("passes weapon on-hit affixes to the unit", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    expect(unit.onHit).toEqual([
      {
        kind: "on-hit",
        chance: 0.3,
        apply: { type: "status", status: "bleed", turns: 2, potency: 2 },
      },
    ]);
  });

  it("a Long spear reaches three hexes", () => {
    const build = preset("warrior-sword-and-board");
    build.equipment = [{ item: "spear", rarity: "uncommon", affixes: ["long"] }];
    expect(buildUnitSpec(content, build).attack.range).toBe(3);
  });

  it("fights unarmed without a weapon", () => {
    const build = preset("mage-fire");
    build.equipment = [];
    expect(buildUnitSpec(content, build).attack).toEqual(content.rules.combat.unarmed);
  });

  it("accepts every preset and refuses an oversized or unlearned loadout", () => {
    for (const build of content.presets) expect(validateBuild(content, build)).toEqual([]);

    const build = preset("mage-fire");
    build.loadout = ["firebolt", "frost-nova", "spark-line", "heal", "swipe", "charge"];
    const issues = validateBuild(content, build);
    expect(issues).toContainEqual(expect.stringContaining("limit is 5"));
    expect(issues).toContainEqual(expect.stringContaining("has not learned Heal"));
  });
});

describe("monsters", () => {
  it("become units straight from the data", () => {
    const chief = monsterUnitSpec(content, "goblin-chief");
    expect(chief).toMatchObject({ name: "Goblin Chief", kind: "monster", ai: "rusher", level: 4 });
    expect(chief.loadout).toEqual(["war-cry"]);
    expect(() => monsterUnitSpec(content, "dragon")).toThrow(/unknown monster/);
  });
});
