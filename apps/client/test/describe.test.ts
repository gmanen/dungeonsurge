import { describe, expect, it } from "vitest";
import type { AffixEffect, OnHitApply, Skill } from "@dungeonsurge/content";
import {
  attackFact,
  describeAffixEffect,
  describeAttack,
  describeAttributes,
  describeCost,
  describeOnHit,
  describeTargeting,
  itemFacts,
  resourceName,
  skillName,
  statName,
  statusName,
  terrainName,
  resourceInfo,
  unusualAttackCost,
} from "../src/describe.ts";
import { content } from "./helpers.ts";

describe("game data in words", () => {
  const stat = content.stats[0];
  if (!stat) throw new Error("the data has no stat");

  it("uses names from the data, and a readable fallback for ids it does not have", () => {
    expect(statName(content, stat.id)).toBe(stat.name);
    expect(statName(content, "luck")).toBe("Luck");
    expect(statusName(content, "on-fire")).toBe("On fire");
    expect(terrainName(content, "deep-water")).toBe("Deep water");
    expect(skillName(content, "new-skill")).toBe("New skill");
  });

  it("names a resource from the data when it lists resources, and by its id otherwise", () => {
    // No list (or no entry for this id): the capitalised id.
    const unlisted = { ...content, resources: undefined } as unknown as typeof content;
    expect(resourceName(unlisted, "war-fury")).toBe("War fury");
    expect(resourceInfo(content, "not-a-resource")).toEqual({
      name: "Not a resource",
      color: null,
      description: "",
    });
    // A list, in whatever shape it arrives: only what is usable is taken.
    const listed = {
      ...content,
      resources: [
        null,
        { id: "momentum", name: "Elan", color: "#ff8800", description: "Built by moving." },
        { id: "devotion", color: "blue" },
      ],
    } as unknown as typeof content;
    expect(resourceInfo(listed, "momentum")).toEqual({
      name: "Elan",
      color: "#ff8800",
      description: "Built by moving.",
    });
    expect(resourceInfo(listed, "devotion")).toEqual({
      name: "Devotion",
      color: null,
      description: "",
    });
  });

  it("describes a weapon's basic attack", () => {
    expect(describeAttack(content, { range: 2, damage: 7, stat: stat.id })).toBe(
      `7 damage, range 2, scales with ${stat.name}`,
    );
  });

  it("says what an attack costs in action points only when the weapon sets its own price (D29)", () => {
    const usual = content.rules.combat.actionPoints.attack;
    const attack = { range: 1, damage: 4, stat: stat.id };
    // No price of its own, or the usual one: nothing to add.
    expect(unusualAttackCost(content, attack)).toBeNull();
    expect(unusualAttackCost(content, { ...attack, ap: usual })).toBeNull();
    expect(describeAttack(content, { ...attack, ap: usual })).toBe(
      `4 damage, range 1, scales with ${stat.name}`,
    );
    expect(attackFact(content, attack)).toBe(`4 (${stat.id.toUpperCase()}), range 1`);

    // A light weapon and a heavy one.
    expect(unusualAttackCost(content, { ...attack, ap: usual - 1 })).toBe(usual - 1);
    expect(describeAttack(content, { ...attack, ap: usual + 1 })).toBe(
      `4 damage, range 1, scales with ${stat.name}, ${usual + 1} action points per attack instead of ${usual}`,
    );
    expect(attackFact(content, { ...attack, ap: usual - 1 })).toBe(
      `4 (${stat.id.toUpperCase()}), range 1, ${usual - 1} AP`,
    );
  });

  it("every weapon in the data whose attack has its own price says so among its facts", () => {
    const usual = content.rules.combat.actionPoints.attack;
    const priced = content.items.filter(
      (item) => item.attack?.ap !== undefined && item.attack.ap !== usual,
    );
    expect(priced.length).toBeGreaterThan(0);
    for (const item of content.items) {
      const facts = itemFacts(content, item).join(" · ");
      if (priced.includes(item)) {
        expect(facts, item.id).toContain(`per attack instead of ${usual}`);
      } else {
        expect(facts, item.id).not.toContain("action point");
      }
    }
  });

  it("describes each kind of affix effect", () => {
    expect(describeAffixEffect(content, { kind: "stat", stat: stat.id, value: 2 })).toBe(
      `+2 ${stat.name}`,
    );
    expect(describeAffixEffect(content, { kind: "reach", value: 1 })).toBe("+1 reach");
    expect(
      describeAffixEffect(content, {
        kind: "on-hit",
        chance: 0.25,
        apply: { type: "push", distance: 1 },
      }),
    ).toBe("25% on hit: push 1 hex");
  });

  it("describes on-hit statuses and terrain by their names", () => {
    expect(describeOnHit(content, { type: "status", status: "soaked", turns: 2, potency: 1 })).toBe(
      "Soaked for 2 turns",
    );
    expect(
      describeOnHit(content, { type: "terrain", terrain: "tar-pit", turns: 1, potency: 1 }),
    ).toBe("Tar pit for 1 turn");
  });

  it("still says something about an effect kind added later", () => {
    const future = { kind: "life-steal", ratio: 0.2 } as unknown as AffixEffect;
    expect(describeAffixEffect(content, future)).toBe("life steal ratio 0.2");
    const apply = { type: "pull", distance: 2 } as unknown as OnHitApply;
    expect(describeOnHit(content, apply)).toBe("pull distance 2");
  });

  it("describes who a skill aims at and what it covers", () => {
    expect(
      describeTargeting({ target: "enemy", range: 4, area: { shape: "single", size: 0 } }),
    ).toBe("Enemy, range 4");
    expect(
      describeTargeting({ target: "self", range: 0, area: { shape: "radius", size: 2 } }),
    ).toBe("Self, radius 2");
    expect(
      describeTargeting({ target: "ground", range: 4, area: { shape: "line", size: 4 } }),
    ).toBe("Ground, range 4, line 4");
  });

  it("lists a skill's cost, cooldown and numbers at the level the unit knows", () => {
    const skill: Skill = {
      id: "test-bolt",
      name: "Test Bolt",
      kind: "active",
      maxLevel: 5,
      prerequisites: [],
      description: "A test.",
      cooldown: 3,
      cost: { ap: 3, mana: 5 },
      attributes: { damage: { base: 8, perLevel: 3 }, burningTurns: { base: 2, perLevel: 0 } },
    };
    // Action points first (D29), then mana and the cooldown.
    expect(describeCost(skill)).toEqual(["3 action points", "5 mana", "cooldown 3 turns"]);
    expect(describeCost({ ...skill, cooldown: 0, cost: { ap: 1 } })).toEqual(["1 action point"]);
    expect(describeCost({ ...skill, cooldown: 0, cost: undefined })).toEqual([]);
    expect(describeAttributes(content, skill, { "test-bolt": 3 })).toBe(
      "Damage 14 · Burning turns 2",
    );
  });
});
