import { loadContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  attackFact,
  describeAffixEffect,
  describeAttack,
  describeOnHit,
  hexes,
  itemFacts,
  jobName,
  seconds,
  skillName,
  slotName,
  statName,
  statusName,
  terrainName,
} from "../src/describe.ts";

const content = loadContent();

describe("game data in words", () => {
  it("uses names from the data, and a readable fallback for ids it does not have", () => {
    expect(statName(content, "str")).toBe("Strength");
    expect(statName(content, "luck")).toBe("Luck");
    expect(statusName(content, "on-fire")).toBe("On fire");
    expect(terrainName(content, "deep-water")).toBe("Deep water");
    expect(skillName(content, "new-skill")).toBe("New skill");
    expect(jobName(content, "lion-tamer")).toBe("Lion tamer");
    expect(slotName(content, "third-hand")).toBe("Third hand");
  });

  it("counts seconds and hexes, one or many", () => {
    expect([seconds(1), seconds(0.5), seconds(6)]).toEqual([
      "1 second",
      "0.5 seconds",
      "6 seconds",
    ]);
    expect([hexes(1), hexes(2.4)]).toEqual(["1 hex", "2.4 hexes"]);
  });

  it("describes a weapon's attack, and its reach only when it is longer than usual", () => {
    const axe = { damage: 7, stat: "str", reach: 0 };
    expect(describeAttack(content, axe)).toBe("7 damage, scales with Strength");
    expect(describeAttack(content, { ...axe, reach: 1 })).toBe(
      "7 damage, scales with Strength, +1 reach",
    );
    expect(attackFact(content, axe)).toBe("7 (Strength)");
  });

  it("describes each kind of affix effect", () => {
    expect(describeAffixEffect(content, { kind: "stat", stat: "str", value: 2 })).toBe(
      "+2 Strength",
    );
    expect(describeAffixEffect(content, { kind: "reach", value: 0.6 })).toBe("+0.6 reach");
    expect(
      describeAffixEffect(content, {
        kind: "on-hit",
        chance: 0.25,
        apply: { type: "push", distance: 1 },
      }),
    ).toBe("25% on hit: push 1 hex");
  });

  it("describes on-hit statuses and ground by their names, with how long they last", () => {
    expect(
      describeOnHit(content, { type: "status", status: "soaked", seconds: 2, potency: 1 }),
    ).toBe("Soaked for 2 seconds");
    expect(
      describeOnHit(content, {
        type: "ground",
        ground: "tar-pit",
        seconds: 1,
        potency: 1,
        radius: 1,
      }),
    ).toBe("Tar pit for 1 second");
  });

  it("lists what an item gives: its attack, armor, stats and skills", () => {
    const weapon = content.items.find((item) => item.attack);
    if (!weapon?.attack) throw new Error("the data has no weapon");
    const item = {
      ...weapon,
      armor: 3,
      stats: { str: 2 },
      grantsSkills: [content.skills[0]?.id ?? ""],
    };
    expect(itemFacts(content, item)).toEqual([
      describeAttack(content, weapon.attack),
      "3 armor",
      "+2 Strength",
      `grants ${content.skills[0]?.name}`,
    ]);
  });

  it("every item and affix in the data reads as words and numbers", () => {
    for (const item of content.items) {
      expect(itemFacts(content, item).join(" "), item.id).not.toMatch(/undefined|NaN/);
    }
    for (const affix of content.affixes) {
      for (const effect of affix.effects) {
        expect(describeAffixEffect(content, effect), affix.id).not.toMatch(/undefined|NaN/);
      }
    }
  });
});
