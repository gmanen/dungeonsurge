import { describe, expect, it } from "vitest";
import { indexContent, type TriggerCondition } from "@dungeonsurge/content";
import { buildUnitSpec, skillSummary } from "@dungeonsurge/core";
import { actionBar } from "../src/actions.ts";
import {
  describeEffect,
  describeReactionRule,
  describeStatusRules,
  describeTrigger,
  fallbackRule,
  payoffGains,
  payoffHint,
  payoffText,
  reactionText,
  ruleText,
  skillFacts,
  skillTooltip,
  triggerText,
} from "../src/skillText.ts";
import {
  activeSkillOf,
  companionJob,
  companionPreset,
  content,
  contentWith,
  contentWithSkill,
  INVENTED,
  payoffData,
  payoffParty,
  playerPreset,
  skirmish,
} from "./helpers.ts";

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

  it("every active skill in the data says what it costs in action points, with its mana and cooldown (D29)", () => {
    for (const skill of content.skills) {
      if (skill.kind !== "active") continue;
      const unit = { ...user("warrior-sword-and-board"), skills: { [skill.id]: 1 } };
      const header = skillFacts(content, unit, skill.id).find((line) =>
        line.includes("action point"),
      );
      const cost = skillSummary(content, unit, skill.id)?.apCost ?? 0;
      expect(header, skill.id).toContain(cost === 1 ? "1 action point" : `${cost} action points`);
      if (skill.cost?.mana) expect(header, skill.id).toContain(`${skill.cost.mana} mana`);
      if (skill.cooldown) expect(header, skill.id).toContain("cooldown");
    }
    // A passive or a reaction costs none and says nothing about them.
    for (const skill of content.skills) {
      if (skill.kind === "active") continue;
      const unit = { ...user("warrior-sword-and-board"), skills: { [skill.id]: 1 } };
      expect(skillFacts(content, unit, skill.id).join(" "), skill.id).not.toContain("action point");
    }
  });

  it("a status that changes the action points of a turn says by how many", () => {
    const base = content.statuses[0];
    if (!base) throw new Error("the data has no status");
    const data = contentWith((d) => {
      d.statuses.push({
        ...base,
        id: "test-hasted",
        name: "Hasted",
        rules: [{ type: "actionPoints", perPotency: 1 }],
      });
      d.statuses.push({
        ...base,
        id: "test-dazed",
        name: "Dazed",
        rules: [{ type: "actionPoints", perPotency: -1 }],
      });
    });
    expect(describeStatusRules(data, "test-hasted", 1)).toEqual(["+1 action point per turn"]);
    expect(describeStatusRules(data, "test-hasted", 2)).toEqual(["+2 action points per turn"]);
    expect(describeStatusRules(data, "test-dazed", 2)).toEqual(["-2 action points per turn"]);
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

describe("a companion's rule in words: when it applies, then what it does (D23)", () => {
  const words = { target: "an enemy", leader: "the leader" };
  const say = (conditions: TriggerCondition[], attributes: Record<string, number> = {}): string =>
    describeTrigger(content, conditions, attributes, words);
  const [statusA, statusB] = content.statuses;
  const [terrainA, terrainB] = content.terrains;
  if (!statusA || !statusB || !terrainA || !terrainB) {
    throw new Error("the data needs two statuses and two terrains for these tests");
  }

  it("a status or a terrain the target must have is named as the data names it", () => {
    expect(say([{ type: "targetHasStatus", statuses: [statusA.id] }])).toBe(
      `an enemy is ${statusA.name}`,
    );
    expect(say([{ type: "targetHasStatus", statuses: [statusA.id, statusB.id] }])).toBe(
      `an enemy is ${statusA.name} or ${statusB.name}`,
    );
    expect(say([{ type: "targetOnTerrain", terrains: [terrainA.id] }])).toBe(
      `an enemy stands on ${terrainA.name}`,
    );
    expect(say([{ type: "targetOnTerrain", terrains: [terrainA.id, terrainB.id] }])).toBe(
      `an enemy stands on ${terrainA.name} or ${terrainB.name}`,
    );
  });

  it("a share of HP is the skill's attribute as a percentage", () => {
    expect(say([{ type: "targetHpBelow", ratio: "threshold" }], { threshold: 0.5 })).toBe(
      "an enemy is below 50% HP",
    );
  });

  it("conditions about the leader say where the target is to it, or how the leader fights", () => {
    expect(say([{ type: "targetAdjacentToLeader" }])).toBe("an enemy stands next to the leader");
    expect(say([{ type: "targetThreatensLeader" }])).toBe(
      "an enemy has the leader in reach of its basic attack",
    );
    expect(say([{ type: "targetThreatensLeader", minReach: 2 }])).toBe(
      "an enemy has the leader in reach of its basic attack (a reach of 2 or more)",
    );
    expect(say([{ type: "targetIsLeaderFocus" }])).toBe(
      "an enemy is the one the leader attacked last",
    );
    expect(say([{ type: "leaderIsRanged" }])).toBe(
      `the leader fights at range (a basic attack that reaches ${content.rules.companions.rangedReach} hexes or more)`,
    );
  });

  it("a rule aimed at the leader makes the leader the subject", () => {
    expect(say([{ type: "targetIsLeader" }])).toBe("the target is the leader");
    expect(
      say([{ type: "targetIsLeader" }, { type: "targetHpBelow", ratio: "threshold" }], {
        threshold: 0.4,
      }),
    ).toBe("the leader is below 40% HP");
  });

  it("every condition has to hold: they are joined with and", () => {
    expect(
      say([
        { type: "targetHasStatus", statuses: [statusA.id] },
        { type: "targetAdjacentToLeader" },
        { type: "leaderIsRanged" },
      ]),
    ).toBe(
      `an enemy is ${statusA.name} and stands next to the leader and the leader fights at range (a basic attack that reaches ${content.rules.companions.rangedReach} hexes or more)`,
    );
  });

  it("in a fight, the words are about that fight: the names, and only what the target is seen to carry", () => {
    const inFight = (conditions: TriggerCondition[]): string =>
      describeTrigger(
        content,
        conditions,
        {},
        {
          target: "it",
          leader: "Brakk",
          brief: true,
          seen: { statuses: [statusB.id], terrain: terrainB.id },
        },
      );
    expect(inFight([{ type: "targetHasStatus", statuses: [statusA.id, statusB.id] }])).toBe(
      `it is ${statusB.name}`,
    );
    expect(inFight([{ type: "targetOnTerrain", terrains: [terrainA.id, terrainB.id] }])).toBe(
      `it stands on ${terrainB.name}`,
    );
    expect(inFight([{ type: "targetThreatensLeader", minReach: 2 }])).toBe(
      "it has Brakk in reach of its basic attack",
    );
    expect(inFight([{ type: "leaderIsRanged" }])).toBe("Brakk fights at range");
  });

  it("a setup rule says what it must not double and whom it sets up (D28)", () => {
    expect(say([{ type: "targetLacksStatus", statuses: [statusA.id] }])).toBe(
      `an enemy is not already ${statusA.name}`,
    );
    expect(say([{ type: "targetLacksStatus", statuses: [statusA.id, statusB.id] }])).toBe(
      `an enemy is not already ${statusA.name} or ${statusB.name}`,
    );
    // What the leader exploits is what the skill leads to: named when the skill is known.
    expect(say([{ type: "leaderExploits" }])).toBe("the leader can exploit it");
    expect(
      describeTrigger(content, [{ type: "leaderExploits" }], {}, { ...words, setup: [statusA.id] }),
    ).toBe(`the leader has a skill that pays off on ${statusA.name}`);
    expect(
      say([{ type: "targetLacksStatus", statuses: [statusA.id] }, { type: "leaderExploits" }]),
    ).toBe(`an enemy is not already ${statusA.name} and the leader can exploit it`);
  });

  it("in a fight, a setup names the leader's skills that pay off on it, and leaves out what goes without saying", () => {
    const inFight = (conditions: TriggerCondition[], exploiters: string[]): string =>
      describeTrigger(
        content,
        conditions,
        {},
        { target: "it", leader: "Brakk", brief: true, setup: [statusA.id], exploiters },
      );
    const setup: TriggerCondition[] = [
      { type: "targetLacksStatus", statuses: [statusA.id] },
      { type: "leaderExploits" },
    ];
    expect(inFight(setup, ["Cleave"])).toBe(`Brakk's Cleave pays off on ${statusA.name}`);
    expect(inFight(setup, ["Cleave", "Smite"])).toBe(
      `Brakk's Cleave and Smite pay off on ${statusA.name}`,
    );
    // "Not already Marked" is only said when there is nothing else to say.
    expect(inFight([{ type: "targetLacksStatus", statuses: [statusA.id] }], [])).toBe(
      `it is not already ${statusA.name}`,
    );
  });

  it("a kind of condition added to the data later still gets words, with its numbers resolved", () => {
    const later = { type: "leaderManaBelow", ratio: "threshold" } as unknown as TriggerCondition;
    expect(say([later], { threshold: 0.25 })).toBe("leader mana below (ratio 0.25)");
  });

  it("every rule in the data reads as a sentence that names its statuses and terrains", () => {
    const index = indexContent(content);
    const triggered = content.skills.filter((skill) => skill.trigger);
    expect(triggered.length).toBeGreaterThan(0);
    for (const skill of triggered) {
      const user = { ...buildUnitSpec(content, companionPreset()), skills: { [skill.id]: 1 } };
      const trigger = triggerText(content, user, skill.id);
      const rule = ruleText(content, user, skill.id);
      expect(trigger, skill.id).toMatch(/\S/);
      expect(trigger, skill.id).not.toMatch(/undefined|NaN|\[object/);
      expect(rule.when, skill.id).toBe(`When ${trigger}.`);
      expect(rule.then.length, skill.id).toBeGreaterThan(0);
      // The tooltip of the skill says the same, before what the skill does.
      expect(skillFacts(content, user, skill.id), skill.id).toEqual([
        `Only when ${trigger}.`,
        ...rule.then,
      ]);
      for (const condition of skill.trigger ?? []) {
        if (condition.type === "targetHasStatus") {
          for (const id of condition.statuses) {
            expect(trigger, skill.id).toContain(index.statuses.get(id)?.name);
          }
        }
        if (condition.type === "targetOnTerrain") {
          for (const id of condition.terrains) {
            expect(trigger, skill.id).toContain(index.terrains.get(id)?.name);
          }
        }
      }
    }
  });

  it("a number in a trigger is the skill's attribute at the companion's level of it", () => {
    const base = activeSkillOf(companionJob());
    const withThreshold = contentWithSkill(base, {
      id: "test-finisher",
      trigger: [{ type: "targetHpBelow", ratio: "threshold" }],
      attributes: { ...base.attributes, threshold: { base: 0.25, perLevel: 0.25 } },
    });
    const user = buildUnitSpec(content, companionPreset());
    const at = (level: number) =>
      triggerText(withThreshold, { ...user, skills: { "test-finisher": level } }, "test-finisher");
    expect(at(1)).toMatch(/ is below 25% HP$/);
    expect(at(3)).toMatch(/ is below 75% HP$/);
  });

  it("a skill without a trigger is used whenever it can be; an unknown skill has no trigger", () => {
    const user = buildUnitSpec(content, playerPreset());
    const free = content.skills.find(
      (skill) => skill.kind === "active" && !skill.trigger && user.loadout.includes(skill.id),
    );
    if (!free) throw new Error("the player's first preset has no active skill in its loadout");
    expect(triggerText(content, user, free.id)).toBeNull();
    expect(ruleText(content, user, free.id)).toEqual({
      when: "Whenever it can.",
      then: skillFacts(content, user, free.id),
    });
    expect(triggerText(content, user, "not-a-skill")).toBeNull();
  });

  it("says what a companion does when no rule applies, with the distance from the data", () => {
    const near = content.rules.companions.followDistance;
    expect(fallbackRule(content)).toBe(
      `Otherwise: stays within ${near} hex${near === 1 ? "" : "es"} of the leader and attacks the enemy the leader attacked last.`,
    );
    expect(fallbackRule(content, "Brakk")).toContain(
      "of Brakk and attacks the enemy Brakk attacked last.",
    );
  });

  it("a reaction that takes a hit for the leader reads as a rule, with the leader's name in a fight", () => {
    expect(describeReactionRule({ type: "intercept", range: "range" }, { range: 2 })).toBe(
      "When an enemy aims a weapon strike at the leader, the leader has no block ready and this unit is within 2 hexes: rushes to the leader's side and takes the strike instead.",
    );
    expect(describeReactionRule({ type: "intercept", range: "range" }, { range: 1 }, "Brakk")).toBe(
      "When an enemy aims a weapon strike at Brakk, Brakk has no block ready and this unit is within 1 hex: rushes to Brakk's side and takes the strike instead.",
    );
  });

  it("every reaction a companion job has in the data reads as a rule for a companion that knows it", () => {
    const user = buildUnitSpec(content, companionPreset());
    const reactions = content.skills.filter(
      (skill) => skill.reaction && (user.skills[skill.id] ?? 0) > 0,
    );
    for (const skill of reactions) {
      const text = reactionText(content, user, skill.id, "Brakk");
      expect(text, skill.id).toMatch(/\S/);
      expect(text, skill.id).not.toMatch(/undefined|NaN|\[object/);
    }
    // Not a reaction: nothing to say.
    const active = activeSkillOf(companionJob());
    expect(reactionText(content, user, active.id)).toBeNull();
    expect(reactionText(content, user, "not-a-skill")).toBeNull();
  });
});

describe("a payoff in words, from the data (D28)", () => {
  // The data has no payoff yet: Telling Blow and Mark are written for the tests (`payoffData`).
  const data = payoffData();
  const [leader, companion] = payoffParty(data);
  if (!leader || !companion) throw new Error("the party needs a leader and a companion");
  const blowOf = (c: typeof data) => {
    const skill = c.skills.find((s) => s.id === INVENTED.blow);
    if (!skill?.payoff) throw new Error("Telling Blow has no payoff");
    return skill;
  };
  /** The data with Telling Blow's payoff changed. */
  const withPayoff = (change: (skill: ReturnType<typeof blowOf>) => void) =>
    contentWith((d) => change(blowOf(d)), data);
  const [statusA] = content.statuses;
  if (!statusA) throw new Error("the data has no status");

  it("says against whom it holds, what it adds and that the setup is used up", () => {
    expect(payoffText(data, leader.spec, INVENTED.blow)).toBe(
      "Payoff: against a Marked enemy, +50% damage and 1 action point back. Uses the status up.",
    );
    const either = withPayoff((skill) => {
      skill.payoff = { ...skill.payoff, statuses: [INVENTED.marked, statusA.id] } as never;
    });
    expect(payoffText(either, leader.spec, INVENTED.blow)).toContain(
      `against a Marked or ${statusA.name} enemy`,
    );
  });

  it("is a line of the skill's facts, after its effects, and so of its tooltip and its rule", () => {
    const facts = skillFacts(data, leader.spec, INVENTED.blow);
    expect(facts[0]).toBe("Enemy, range 1 · 2 action points · cooldown 1 turn.");
    expect(facts[facts.length - 1]).toBe(payoffText(data, leader.spec, INVENTED.blow));
    expect(skillTooltip(data, leader.spec, INVENTED.blow)).toContain(facts[facts.length - 1]);
    expect(payoffText(data, leader.spec, "not-a-skill")).toBeNull();
    // A skill without a payoff has no such line.
    expect(payoffText(data, companion.spec, INVENTED.mark)).toBeNull();
    expect(skillFacts(data, companion.spec, INVENTED.mark).join(" ")).not.toContain("Payoff");
  });

  it("says only what the payoff has: damage alone, points alone, an effect alone", () => {
    const damageOnly = withPayoff((skill) => {
      skill.payoff = { on: "target", statuses: [INVENTED.marked], damage: "bonus" };
    });
    expect(payoffText(damageOnly, leader.spec, INVENTED.blow)).toBe(
      "Payoff: against a Marked enemy, +50% damage.",
    );
    const refundOnly = withPayoff((skill) => {
      skill.attributes = { ...skill.attributes, back: { base: 2, perLevel: 0 } };
      skill.payoff = { on: "target", statuses: [INVENTED.marked], refund: "back" };
    });
    expect(payoffText(refundOnly, leader.spec, INVENTED.blow)).toBe(
      "Payoff: against a Marked enemy, 2 action points back.",
    );
    const effectOnly = withPayoff((skill) => {
      skill.attributes = { ...skill.attributes, turns: { base: 2, perLevel: 0 } };
      skill.payoff = {
        on: "target",
        statuses: [INVENTED.marked],
        effects: [{ type: "status", status: statusA.id, turns: "turns" }],
        consumes: true,
      };
    });
    // The effect in the words every effect gets (`describeEffect`), after the condition.
    const effect = skillSummary(effectOnly, leader.spec, INVENTED.blow)?.payoff?.effects[0];
    if (!effect) throw new Error("the payoff has no effect");
    const [line = ""] = describeEffect(effectOnly, effect);
    expect(line).toMatch(/on the target for 2 turns\.$/);
    expect(payoffText(effectOnly, leader.spec, INVENTED.blow)).toBe(
      `Payoff: against a Marked enemy: ${line.charAt(0).toLowerCase()}${line.slice(1)} Uses the status up.`,
    );
  });

  it("a payoff on a status the user carries says so", () => {
    const onSelf = withPayoff((skill) => {
      skill.payoff = { on: "self", statuses: [statusA.id], damage: "bonus" };
    });
    expect(payoffText(onSelf, leader.spec, INVENTED.blow)).toBe(
      `Payoff: while the user is ${statusA.name}, +50% damage.`,
    );
  });

  it("while aiming, says what it gives on the statuses it holds on", () => {
    const payoff = skillSummary(data, leader.spec, INVENTED.blow)?.payoff;
    if (!payoff) throw new Error("no payoff");
    expect(payoffGains(payoff)).toEqual(["+50% damage", "1 action point back"]);
    expect(payoffHint(data, payoff, [INVENTED.marked])).toBe(
      "Pays off on Marked: +50% damage, 1 action point back, uses it up.",
    );
    expect(payoffHint(data, payoff, [INVENTED.marked, statusA.id], " (ringed)")).toBe(
      `Pays off on Marked and ${statusA.name} (ringed): +50% damage, 1 action point back, uses them up.`,
    );
    expect(payoffHint(data, { ...payoff, consumes: false, refund: 0 }, [INVENTED.marked])).toBe(
      "Pays off on Marked: +50% damage.",
    );
  });

  it("a setup rule reads with what it sets up: the status its skill applies", () => {
    expect(ruleText(data, companion.spec, INVENTED.mark)).toEqual({
      when: "When an enemy is not already Marked and the leader has a skill that pays off on Marked.",
      then: ["Enemy, range 4 · 2 action points.", "Marked on the target for 2 turns."],
    });
  });
});
