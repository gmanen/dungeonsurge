import { describe, expect, it } from "vitest";
import { indexContent } from "@dungeonsurge/content";
import { buildUnitSpec, skillSummary } from "@dungeonsurge/core";
import { actionBar } from "../src/actions.ts";
import { describeEffect, describeStatusRules, skillFacts, skillTooltip } from "../src/skillText.ts";
import { content, skirmish } from "./helpers.ts";

const index = indexContent(content);

function user(presetId: string) {
  const build = index.presets.get(presetId);
  if (!build) throw new Error(`no preset "${presetId}" in the data`);
  return buildUnitSpec(content, build);
}

describe("skills in words, from the numbers the rules core works out", () => {
  it("has something readable to say about every skill in the data, at every level", () => {
    for (const skill of content.skills) {
      for (let level = 1; level <= skill.maxLevel; level++) {
        const unit = { ...user("warrior-sword-and-board"), skills: { [skill.id]: level } };
        const lines = skillTooltip(content, unit, skill.id);
        const where = `${skill.id} at level ${level}`;
        expect(lines[0], where).toBe(skill.description);
        expect(lines.length, where).toBeGreaterThan(1);
        for (const line of lines) {
          expect(line, where).toMatch(/\S/);
          expect(line, where).not.toMatch(/undefined|NaN|\[object/);
        }
      }
    }
    expect(skillTooltip(content, user("mage-fire"), "not-a-skill")).toEqual([
      "Not in the game data.",
    ]);
    expect(skillFacts(content, user("mage-fire"), "not-a-skill")).toEqual([]);
  });

  it("a strike gives the damage the core works out for this unit, and what a hit sets off", () => {
    const warrior = user("warrior-greatsword");
    const strike = skillSummary(content, warrior, "swipe")?.effects[0];
    if (strike?.type !== "strike") throw new Error("Swipe no longer starts with a strike");
    const follow = strike.onHit[0];
    if (follow?.type !== "strike") throw new Error("Swipe no longer follows through");

    const lines = describeEffect(content, strike);
    expect(lines[0]).toBe(
      `Strikes the target: ${Math.round(strike.multiplier * 100)}% weapon damage (${strike.damage} before armor).`,
    );
    expect(lines[1]).toMatch(
      /^On a hit: strikes the other enemies in the area: \d+% weapon damage \(\d+(\.\d+)? before armor\), cannot miss or crit\.$/,
    );
    expect(skillFacts(content, warrior, "swipe")).toEqual(expect.arrayContaining(lines));
  });

  it("a status says what it does at the potency the skill gives it, and its charges", () => {
    const thief = user("thief-daggers");
    const coating = skillSummary(content, thief, "poison-blade")?.effects[0];
    if (coating?.type !== "status") throw new Error("Poison Blade no longer applies a status");
    const [line] = describeEffect(content, coating);
    expect(line).toContain(`for ${coating.turns} turns`);
    expect(line).toContain(`${coating.charges} charges`);
    for (const rule of describeStatusRules(content, coating.status, coating.potency)) {
      expect(line).toContain(rule);
    }
    expect(describeStatusRules(content, "not-a-status", 3)).toEqual([]);
  });

  it("passives and reactions read as rules with the unit's numbers", () => {
    const knight = user("knight-shield-wall");
    expect(skillFacts(content, knight, "momentum").join(" ")).toMatch(
      /Holds up to \d+ momentum\. \+\d+ momentum per hex walked\. A weapon hit spends all momentum: \+\d+% damage per point\./,
    );
    expect(skillFacts(content, knight, "guard").join(" ")).toMatch(
      /once per round.*When an ally within \d+ hex(es)? is hit by a weapon: takes \d+% of the damage, then strikes back at \d+% weapon damage\./,
    );
    expect(skillFacts(content, knight, "toughness")).toEqual([
      `+${skillSummary(content, knight, "toughness")?.attributes.maxHpBonus} max HP.`,
    ]);
  });

  it("the action bar shows the same facts for the unit whose turn it is", () => {
    const state = skirmish([
      { preset: "warrior-greatsword", team: "players", at: { q: 0, r: 0 } },
      { preset: "mage-fire", team: "monsters", at: { q: 1, r: 0 } },
    ]);
    const unit = state.turn ? state.units[state.turn.unit] : undefined;
    if (!unit) throw new Error("nobody has the turn");
    const bar = actionBar(content, {
      state,
      view: state,
      mode: { kind: "move" },
      interactive: true,
    });
    const swipe = bar.buttons.find((button) => button.id === "swipe");
    expect(swipe?.details).toEqual([
      `Level ${unit.skills.swipe}.`,
      ...skillFacts(content, unit, "swipe"),
    ]);
  });
});
