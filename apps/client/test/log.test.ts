import { describe, expect, it } from "vitest";
import {
  applyCommand,
  hex,
  type CombatEvent,
  type CombatState,
  type Command,
} from "@dungeonsurge/core";
import { endSummary } from "../src/hud/endScreen.ts";
import { describeEvent, endSentence, isHex, type Names } from "../src/log.ts";
import { createNames } from "../src/names.ts";
import { possessive } from "../src/text.ts";
import { applyEvent } from "../src/view.ts";
import {
  activeSkillOf,
  afflict,
  companionFight,
  companionJob,
  content,
  contentWithSkill,
  fightOf,
  firstFight,
  INVENTED,
  payoffData,
  payoffParty,
  plainEnemy,
  plainNames,
  skirmish,
  unitOfPart,
  unitOn,
} from "./helpers.ts";

/** The sentence for an event; "" for one that deliberately gets none. */
const line = (
  event: CombatEvent,
  names: Names = plainNames,
  earlier: readonly CombatEvent[] = [],
): string => describeEvent(event, names, earlier)?.text ?? "";

/**
 * Every event type of the contract. A type added to the rules core fails the
 * type check here until somebody decides what the log says about it.
 */
const CONTRACT: Record<CombatEvent["type"], true> = {
  roundStarted: true,
  turnStarted: true,
  turnEnded: true,
  moved: true,
  attacked: true,
  skillUsed: true,
  damaged: true,
  healed: true,
  manaChanged: true,
  actionPointsChanged: true,
  paidOff: true,
  statusApplied: true,
  statusChargeUsed: true,
  statusExpired: true,
  resourceChanged: true,
  terrainChanged: true,
  pushed: true,
  reacted: true,
  downed: true,
  combatEnded: true,
};

describe("combat log sentences", () => {
  it("has a sentence for every event in the contract", () => {
    // The fight as shown before each event: p1 has the turn, with 4 action points.
    const names: Names = { ...plainNames, actionPoints: (id) => (id === "p1" ? 4 : undefined) };
    const paid: CombatEvent = {
      type: "paidOff",
      unit: "p1",
      skill: "cleave",
      on: "m1",
      statuses: ["marked"],
    };
    const events: CombatEvent[] = [
      { type: "roundStarted", round: 2, order: ["p1", "m1"] },
      { type: "turnStarted", unit: "p1", actionPoints: 6 },
      { type: "turnEnded", unit: "p1" },
      paid,
      // A refund: more points than before, after a payoff of the unit's own.
      { type: "actionPointsChanged", unit: "p1", actionPoints: 5 },
      {
        type: "moved",
        unit: "p1",
        path: [
          { q: 0, r: 0 },
          { q: 1, r: 0 },
        ],
      },
      { type: "attacked", unit: "p1", target: "m1", hit: true, crit: false },
      { type: "skillUsed", unit: "p1", skill: "swipe", target: { q: 1, r: 0 }, area: [] },
      { type: "damaged", unit: "m1", amount: 5, hpAfter: 3, kind: "physical", source: "p1" },
      { type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p2" },
      { type: "manaChanged", unit: "p1", mana: 7 },
      { type: "statusApplied", unit: "m1", status: "bleed", turns: 2, potency: 2 },
      { type: "statusChargeUsed", unit: "m1", status: "poisoned-blade", charges: 1 },
      { type: "statusExpired", unit: "m1", status: "bleed" },
      { type: "resourceChanged", unit: "p1", resource: "momentum", value: 3 },
      { type: "terrainChanged", hex: { q: 1, r: 0 }, terrain: "burning-ground" },
      { type: "pushed", unit: "m1", from: { q: 1, r: 0 }, to: { q: 2, r: 0 } },
      { type: "reacted", unit: "p1", skill: "shield-block" },
      { type: "reacted", unit: "p2", skill: "guard", protects: "p1" },
      { type: "downed", unit: "m1" },
      { type: "combatEnded", winner: "players" },
    ];
    for (const event of events) {
      const text = line(event, names, [paid]);
      expect(text, event.type).toMatch(/\S/);
      expect(text, event.type).not.toContain("undefined");
    }
    expect(new Set(events.map((event) => event.type))).toEqual(new Set(Object.keys(CONTRACT)));
  });

  it("is deliberately silent about action points spent: the display shows them go", () => {
    const names: Names = { ...plainNames, actionPoints: () => 6 };
    // The price of an attack or a skill is the first thing its command reports.
    const cost: CombatEvent = { type: "actionPointsChanged", unit: "p1", actionPoints: 3 };
    expect(describeEvent(cost, names)).toBeNull();
    // Nothing changed, or nothing known about the points before: nothing to say.
    expect(describeEvent({ ...cost, actionPoints: 6 }, names)).toBeNull();
    expect(describeEvent(cost, plainNames)).toBeNull();
  });

  it("says when a payoff holds, on whom and thanks to which setup", () => {
    const paid: CombatEvent = {
      type: "paidOff",
      unit: "p1",
      skill: "cleave",
      on: "m1",
      statuses: ["marked"],
    };
    expect(describeEvent(paid, plainNames)).toEqual({
      tone: "payoff",
      text: "[p1]'s <cleave> pays off on [m1]: it is <marked>.",
    });
    expect(line({ ...paid, statuses: ["marked", "weak"] })).toBe(
      "[p1]'s <cleave> pays off on [m1]: it is <marked> and <weak>.",
    );
    // A payoff on a status the user itself carries.
    expect(line({ ...paid, on: "p1", statuses: ["focused"] })).toBe(
      "[p1]'s <cleave> pays off: [p1] is <focused>.",
    );
  });

  it("tells action points given back by a payoff from points gained or lost otherwise", () => {
    const names: Names = { ...plainNames, actionPoints: () => 3 };
    const up: CombatEvent = { type: "actionPointsChanged", unit: "p1", actionPoints: 4 };
    const paid: CombatEvent = {
      type: "paidOff",
      unit: "p1",
      skill: "cleave",
      on: "m1",
      statuses: ["marked"],
    };
    const moved: CombatEvent = { type: "moved", unit: "p1", path: [] };
    expect(describeEvent(up, names, [paid])).toEqual({
      tone: "payoff",
      text: "[p1] gets 1 action point back (4 left).",
    });
    // Without a payoff before it: a status gained on one's own turn.
    expect(line(up, names, [moved])).toBe("[p1] gains 1 action point (4 left).");
    expect(line({ ...up, actionPoints: 6 }, names)).toBe("[p1] gains 3 action points (6 left).");
    // Points lost to something met on the way (not the price of an action, which comes first).
    expect(line({ ...up, actionPoints: 1 }, names, [moved])).toBe(
      "[p1] loses 2 action points (1 left).",
    );
    // A stun empties the points and already has a sentence of its own.
    const stunned: Names = { ...names, hasFlag: (_id, flag) => flag === "stun" };
    expect(describeEvent({ ...up, actionPoints: 0 }, stunned, [moved])).toBeNull();
  });

  it("says who moved how far", () => {
    const path = [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 2, r: 0 },
      { q: 3, r: 0 },
    ];
    expect(line({ type: "moved", unit: "p1", path })).toBe("[p1] moves 3 hexes.");
    expect(line({ type: "moved", unit: "p1", path: path.slice(0, 2) })).toBe("[p1] moves 1 hex.");
  });

  it("tells a miss from a hit from a crit", () => {
    const attack = { type: "attacked", unit: "p1", target: "m1" } as const;
    expect(line({ ...attack, hit: false, crit: false })).toBe("[p1] attacks [m1]: miss");
    expect(line({ ...attack, hit: true, crit: false })).toBe("[p1] attacks [m1]: hit");
    expect(line({ ...attack, hit: true, crit: true })).toBe("[p1] attacks [m1]: critical hit!");
  });

  it("gives the damage, its kind, who dealt it and the HP left", () => {
    expect(
      line({ type: "damaged", unit: "m1", amount: 5, hpAfter: 3, kind: "magic", source: "p3" }),
    ).toBe("[m1] takes 5 magic damage from [p3] (3 HP left).");
    expect(line({ type: "damaged", unit: "m1", amount: 2, hpAfter: 1, kind: "pure" })).toBe(
      "[m1] takes 2 pure damage (1 HP left).",
    );
  });

  it("tells healing someone from recovering on your own", () => {
    expect(line({ type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p2" })).toBe(
      "[p2] heals [p1] for 4 (20 HP).",
    );
    expect(line({ type: "healed", unit: "p1", amount: 4, hpAfter: 20, source: "p1" })).toBe(
      "[p1] recovers 4 HP (20 HP).",
    );
  });

  it("names the unit a skill is used on, or the hex when nobody stands there", () => {
    const used: CombatEvent = {
      type: "skillUsed",
      unit: "p1",
      skill: "firebolt",
      target: { q: 2, r: -1 },
      area: [],
    };
    expect(line(used)).toBe("[p1] uses <firebolt> at (2, -1).");
    expect(line(used, { ...plainNames, unitAt: () => "[m2]" })).toBe(
      "[p1] uses <firebolt> on [m2].",
    );
    // A skill used on oneself needs no target.
    expect(line(used, { ...plainNames, unitAt: () => "[p1]" })).toBe("[p1] uses <firebolt>.");
  });

  it("says how much mana was spent or regained when it knows the amount before", () => {
    const event: CombatEvent = { type: "manaChanged", unit: "p3", mana: 10 };
    expect(line(event)).toBe("[p3] has 10 mana.");
    expect(line(event, { ...plainNames, mana: () => 15 })).toBe("[p3] spends 5 mana (10 left).");
    expect(line(event, { ...plainNames, mana: () => 8 })).toBe("[p3] regains 2 mana (10).");
  });

  it("says when terrain appears and when the ground returns to normal", () => {
    const hex = { q: 1, r: 0 };
    expect(line({ type: "terrainChanged", hex, terrain: "burning-ground" })).toBe(
      "<burning-ground> at (1, 0).",
    );
    expect(line({ type: "terrainChanged", hex, terrain: null })).toBe(
      "The ground at (1, 0) returns to normal.",
    );
  });

  it("counts the charges of a status: when it is applied, as they go, and when none is left", () => {
    const status = "poisoned-blade";
    expect(
      line({ type: "statusApplied", unit: "p4", status, turns: 3, potency: 2, charges: 3 }),
    ).toBe("[p4] is <poisoned-blade> for 3 turns (3 charges).");
    expect(line({ type: "statusApplied", unit: "p4", status, turns: 1, potency: 2 })).toBe(
      "[p4] is <poisoned-blade> for 1 turn.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 2 })).toBe(
      "[p4]'s <poisoned-blade> has 2 charges left.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 1 })).toBe(
      "[p4]'s <poisoned-blade> has 1 charge left.",
    );
    expect(line({ type: "statusChargeUsed", unit: "p4", status, charges: 0 })).toBe(
      "[p4]'s <poisoned-blade> is used up.",
    );
  });

  it("says why a stunned unit's turn is over before it did anything", () => {
    const stunned: Names = { ...plainNames, hasFlag: (id, flag) => id === "p1" && flag === "stun" };
    expect(describeEvent({ type: "turnStarted", unit: "p1", actionPoints: 6 }, stunned)).toEqual({
      tone: "status",
      text: "[p1] is stunned and loses the turn.",
    });
    // Stunned in the middle of its own turn: the turn ends by itself.
    expect(line({ type: "turnEnded", unit: "p1" }, stunned)).toBe(
      "[p1] is stunned: the turn ends.",
    );
    expect(line({ type: "turnStarted", unit: "p2", actionPoints: 6 }, stunned)).toBe(
      "[p2]'s turn.",
    );
    expect(line({ type: "turnEnded", unit: "p2" }, stunned)).toBe("[p2] ends the turn.");
  });

  it("announces each way a fight can end", () => {
    expect(line({ type: "combatEnded", winner: "players" })).toBe("The party wins.");
    expect(line({ type: "combatEnded", winner: "monsters" })).toBe("The monsters win.");
    expect(line({ type: "combatEnded", winner: "draw" })).toBe("Nobody is left standing.");
  });

  it("says a turn is a companion's: its moves are not the player's", () => {
    const parts: Names = {
      ...plainNames,
      part: (id) => (id === "p1" ? "leader" : id === "p2" ? "companion" : "enemy"),
    };
    expect(line({ type: "turnStarted", unit: "p1", actionPoints: 6 }, parts)).toBe("[p1]'s turn.");
    expect(line({ type: "turnStarted", unit: "p2", actionPoints: 6 }, parts)).toBe(
      "[p2]'s turn (companion).",
    );
    expect(line({ type: "turnStarted", unit: "m1", actionPoints: 6 }, parts)).toBe("[m1]'s turn.");
  });

  it("says why a rule with a trigger was used, after the skill and its target", () => {
    const used: CombatEvent = {
      type: "skillUsed",
      unit: "p2",
      skill: "exploit",
      target: { q: 1, r: 0 },
      area: [],
    };
    const names: Names = { ...plainNames, unitAt: () => "[m1]", reason: () => "it is Weak" };
    expect(line(used, names)).toBe("[p2] uses <exploit> on [m1]: it is Weak.");
    // A skill without a trigger has no reason to give.
    expect(line(used, { ...names, reason: () => undefined })).toBe("[p2] uses <exploit> on [m1].");
  });

  it("says when a companion attacks the enemy its leader attacked last", () => {
    const attack = { type: "attacked", unit: "p2", target: "m1", hit: true, crit: false } as const;
    const names: Names = { ...plainNames, attackNote: () => "[p1]'s target" };
    expect(line(attack, names)).toBe("[p2] attacks [m1] ([p1]'s target): hit");
    expect(line(attack, { ...names, attackNote: () => undefined })).toBe("[p2] attacks [m1]: hit");
  });

  it("a reaction that protects somebody else says who steps in for whom, after its rule in the data", () => {
    // The engine's contract: `reacted` with `protects`, the unit the reaction is for.
    const reacted: CombatEvent = { type: "reacted", unit: "p2", skill: "guard", protects: "p1" };
    const ruled = (kind: string | undefined): Names => ({ ...plainNames, reaction: () => kind });

    expect(describeEvent(reacted, ruled("intercept"))).toEqual({
      tone: "action",
      text: "[p2] steps in to take the hit for [p1] (<guard>).",
    });
    expect(line(reacted, ruled("guard"))).toBe("[p2] takes part of the hit for [p1] (<guard>).");
    // A kind of reaction added later, or names that do not know the rule.
    expect(line(reacted, ruled("mirror"))).toBe("[p2] reacts with <guard> to protect [p1].");
    expect(line(reacted)).toBe("[p2] reacts with <guard> to protect [p1].");
    // A reaction for oneself is just a reaction.
    expect(line({ type: "reacted", unit: "p2", skill: "guard" }, ruled("intercept"))).toBe(
      "[p2] reacts with <guard>.",
    );
    expect(line({ ...reacted, protects: "p2" }, ruled("intercept"))).toBe(
      "[p2] reacts with <guard>.",
    );
  });

  it("when the player's character is down the fight is lost, and the last line says so", () => {
    const lost: CombatEvent = { type: "combatEnded", winner: "monsters" };
    expect(line(lost, { ...plainNames, fallenLeader: () => "Brakk" })).toBe(
      "Brakk is down: the fight is lost.",
    );
    expect(endSentence("monsters", "Brakk")).toBe("Brakk is down: the fight is lost.");
    // A win or a draw is told the same whoever fell on the way.
    expect(endSentence("players", "Brakk")).toBe("The party wins.");
    expect(endSentence("draw", "Brakk")).toBe("Nobody is left standing.");
    expect(endSentence("monsters")).toBe("The monsters win.");
  });

  it("still writes a readable line for an event type added later", () => {
    const future = { type: "shieldRaised", unit: "p1", amount: 3, against: "m2" };
    expect(describeEvent(future, plainNames)).toEqual({
      tone: "status",
      text: "[p1]: shield raised (amount 3, against [m2]).",
    });
    const noUnit = { type: "doorOpened", hex: { q: 1, r: 2 } };
    expect(describeEvent(noUnit, plainNames)?.text).toBe("Door opened (hex (1, 2)).");
    expect(describeEvent({ type: "somethingOdd" }, plainNames)?.text).toBe("Something odd.");
  });

  it("recognises a hex among other values", () => {
    expect(isHex({ q: 1, r: 2 })).toBe(true);
    expect(isHex({ q: 1, r: 2, s: 3 })).toBe(false);
    expect(isHex("1,2")).toBe(false);
    expect(isHex(null)).toBe(false);
  });
});

describe("names from the data and the fight", () => {
  it("uses the data's display names, and letters for units that share one", () => {
    const { state } = firstFight();
    const names = createNames(content, state);
    const status = content.statuses[0];
    if (status) expect(names.status(status.id)).toBe(status.name);
    const terrain = content.terrains[0];
    if (terrain) expect(names.terrain(terrain.id)).toBe(terrain.name);
    expect(names.skill("not-a-skill-yet")).toBe("Not a skill yet");

    const units = Object.values(state.units);
    const displayed = units.map((u) => names.unit(u.id));
    expect(new Set(displayed).size).toBe(units.length);
    const first = units[0];
    if (first) expect(names.unitAt(first.position)).toBe(names.unit(first.id));
    expect(names.isUnit("p1")).toBe(true);
    expect(names.isUnit("nobody")).toBe(false);
  });

  it("a stunned unit's turn is skipped by the engine, and the log says so", () => {
    const open = skirmish([
      { preset: "warrior-greatsword", team: "players", at: hex(0, 0) },
      { preset: "mage-fire", team: "monsters", at: hex(3, 0) },
    ]);
    const foe = unitOn(open, hex(3, 0));
    const stun = { status: "stunned", turnsLeft: 1, potency: 0, flags: ["stun" as const] };
    const state: CombatState = {
      ...open,
      units: { ...open.units, [foe.id]: { ...foe, statuses: [stun] } },
    };
    const result = applyCommand(content, state, { type: "endTurn" });
    if (!result.ok) throw new Error(result.error);
    // One command: the turn passes to the stunned unit, which loses it at once.
    expect(result.events.filter((e) => e.type === "turnEnded")).toHaveLength(2);

    // Played back the way the screen does: each line is written from the fight as shown so far.
    let view = state;
    const lines = result.events.map((event) => {
      const text = line(event, createNames(content, view));
      view = applyEvent(view, event, result.state, content);
      return text;
    });
    expect(lines.slice(0, 2)).toEqual([
      `${unitOn(open, hex(0, 0)).name} ends the turn.`,
      `${foe.name} is stunned and loses the turn.`,
    ]);
    // The fight has moved on past the stunned unit by itself.
    expect(result.state.turn).not.toBeNull();
    expect(result.state.units[foe.id]?.statuses).toEqual([]);
  });

  it("knows who is stunned from the statuses the fight shows", () => {
    const { state } = firstFight();
    const [first, second] = Object.values(state.units);
    if (!first || !second) throw new Error("the fight needs two units");
    const stun = { status: "stunned", turnsLeft: 1, potency: 0, flags: ["stun" as const] };
    const names = createNames(content, {
      ...state,
      units: { ...state.units, [first.id]: { ...first, statuses: [stun] } },
    });
    expect(names.hasFlag?.(first.id, "stun")).toBe(true);
    expect(names.hasFlag?.(first.id, "hidden")).toBe(false);
    expect(names.hasFlag?.(second.id, "stun")).toBe(false);
    expect(names.hasFlag?.("nobody", "stun")).toBe(false);
  });
});

describe("what companions do, and why, from the fight and the data", () => {
  const [statusA, statusB] = content.statuses;
  if (!statusA || !statusB) throw new Error("the data needs two statuses for these tests");
  const carrying = (status: string) => ({ status, turnsLeft: 2, potency: 1 });

  /**
   * A fight where the companion knows one more rule, written for the test:
   * the companion job's own active skill with another trigger.
   */
  function fightWithRule(patch: Parameters<typeof contentWithSkill>[1]) {
    const data = contentWithSkill(activeSkillOf(companionJob()), patch);
    const open = companionFight();
    const companion = unitOfPart(open, "companion");
    const state: CombatState = {
      ...open,
      units: {
        ...open.units,
        [companion.id]: {
          ...companion,
          skills: { ...companion.skills, [patch.id]: 1 },
          loadout: [patch.id],
        },
      },
    };
    return {
      data,
      state,
      leader: unitOfPart(state, "leader"),
      companion: unitOfPart(state, "companion"),
      enemy: unitOfPart(state, "enemy"),
    };
  }

  it("knows the player's character, its companions and the enemies", () => {
    const state = companionFight();
    const names = createNames(content, state);
    expect(names.part?.(unitOfPart(state, "leader").id)).toBe("leader");
    expect(names.part?.(unitOfPart(state, "companion").id)).toBe("companion");
    expect(names.part?.(unitOfPart(state, "enemy").id)).toBe("enemy");
    expect(names.part?.("nobody")).toBeUndefined();
  });

  it("a companion uses a rule on an enemy: the log names the status the enemy carries", () => {
    const { data, state, companion, enemy } = fightWithRule({
      id: "test-rule",
      name: "Test Rule",
      trigger: [{ type: "targetHasStatus", statuses: [statusA.id, statusB.id] }],
    });
    const marked: CombatState = {
      ...state,
      units: { ...state.units, [enemy.id]: { ...enemy, statuses: [carrying(statusB.id)] } },
    };
    const names = createNames(data, marked);
    const used: CombatEvent = {
      type: "skillUsed",
      unit: companion.id,
      skill: "test-rule",
      target: enemy.position,
      area: [enemy.position],
    };
    expect(line(used, names)).toBe(
      `${names.unit(companion.id)} uses Test Rule on ${names.unit(enemy.id)}: it is ${statusB.name}.`,
    );
  });

  it("a rule aimed at the leader names the leader in its reason; 'the target is the leader' alone is no reason", () => {
    const base = activeSkillOf(companionJob());
    const aimedAtAlly = { ...base.targeting, target: "ally" } as NonNullable<typeof base.targeting>;
    const { data, state, leader, companion } = fightWithRule({
      id: "test-mend",
      name: "Test Mend",
      targeting: aimedAtAlly,
      trigger: [{ type: "targetIsLeader" }, { type: "targetHpBelow", ratio: "threshold" }],
      attributes: { ...base.attributes, threshold: { base: 0.5, perLevel: 0 } },
    });
    const names = createNames(data, state);
    const who = names.unit(leader.id);
    const used: CombatEvent = {
      type: "skillUsed",
      unit: companion.id,
      skill: "test-mend",
      target: leader.position,
      area: [leader.position],
    };
    expect(line(used, names)).toBe(
      `${names.unit(companion.id)} uses Test Mend on ${who}: ${who} is below 50% HP.`,
    );

    const plain = fightWithRule({
      id: "test-ward",
      name: "Test Ward",
      targeting: aimedAtAlly,
      trigger: [{ type: "targetIsLeader" }],
    });
    const wardNames = createNames(plain.data, plain.state);
    expect(line({ ...used, skill: "test-ward" }, wardNames)).toBe(
      `${wardNames.unit(companion.id)} uses Test Ward on ${who}.`,
    );
  });

  it("every rule a companion of the data can use has a reason in words", () => {
    const state = companionFight();
    const names = createNames(content, state);
    const enemy = unitOfPart(state, "enemy");
    const leader = unitOfPart(state, "leader");
    const companions = Object.values(state.units).filter((u) => u.role === "companion");
    for (const companion of companions) {
      for (const id of companion.loadout) {
        const skill = content.skills.find((s) => s.id === id);
        if (!skill?.trigger) continue;
        const target = skill.targeting?.target === "ally" ? leader : enemy;
        const reason = names.reason?.(companion.id, id, target.position);
        if (skill.trigger.every((c) => c.type === "targetIsLeader")) {
          expect(reason, id).toBeUndefined();
        } else {
          expect(reason, id).toMatch(/\S/);
          expect(reason, id).not.toMatch(/undefined|NaN|\[object|the leader/);
        }
      }
    }
    // A skill without a trigger, or one the data does not have: no reason.
    const first = companions[0];
    if (first) expect(names.reason?.(first.id, "not-a-skill", enemy.position)).toBeUndefined();
  });

  it("a companion attacking the enemy the leader attacked last is said to follow the leader", () => {
    const open = companionFight();
    const leader = unitOfPart(open, "leader");
    const companion = unitOfPart(open, "companion");
    const [focus, other] = Object.values(open.units).filter((u) => u.team !== leader.team);
    if (!focus) throw new Error("the fight has no enemy");
    const state: CombatState = { ...open, focus: focus.id };
    const names = createNames(content, state);
    const attack = { type: "attacked", hit: true, crit: false } as const;

    expect(line({ ...attack, unit: companion.id, target: focus.id }, names)).toBe(
      `${names.unit(companion.id)} attacks ${names.unit(focus.id)} (${names.unit(leader.id)}'s target): hit`,
    );
    // The leader's own attack, or a companion's on somebody else, needs no note.
    expect(names.attackNote?.(leader.id, focus.id)).toBeUndefined();
    if (other) expect(names.attackNote?.(companion.id, other.id)).toBeUndefined();
    // Before the leader has attacked anyone there is no target to follow.
    expect(createNames(content, open).attackNote?.(companion.id, focus.id)).toBeUndefined();
  });

  it("names the kind of a reaction from its rule in the data", () => {
    const names = createNames(content, companionFight());
    for (const skill of content.skills.filter((s) => s.reaction)) {
      expect(names.reaction?.(skill.id)).toBe(skill.reaction?.type);
    }
    expect(names.reaction?.(activeSkillOf(companionJob()).id)).toBeUndefined();
  });

  it("the leader down with a companion standing: the log and the end screen say the fight is lost", () => {
    const open = companionFight();
    const leader = unitOfPart(open, "leader");
    const companions = Object.values(open.units).filter((u) => u.role === "companion");
    const lost: CombatState = {
      ...open,
      winner: "monsters",
      turn: null,
      round: 3,
      units: { ...open.units, [leader.id]: { ...leader, hp: 0, downed: true } },
    };
    const names = createNames(content, lost);
    const who = names.unit(leader.id);

    expect(names.fallenLeader?.()).toBe(who);
    expect(createNames(content, open).fallenLeader?.()).toBeUndefined();
    expect(line({ type: "combatEnded", winner: "monsters" }, names)).toBe(
      `${who} is down: the fight is lost.`,
    );

    const summary = endSummary(lost, names.unit);
    expect(summary.sentence).toBe(`${who} is down: the fight is lost after 3 rounds.`);
    const standing = companions.map((u) => names.unit(u.id));
    expect(summary.note).toBe(
      `${standing.length === 1 ? `${standing[0]} was` : `${standing.slice(0, -1).join(", ")} and ${standing.at(-1)} were`} still standing: a fight is over when your character goes down.`,
    );

    // Everybody down, or a win: nothing to explain.
    const wiped: CombatState = {
      ...lost,
      units: Object.fromEntries(
        Object.entries(lost.units).map(([id, u]) => [
          id,
          u.team === leader.team ? { ...u, downed: true } : u,
        ]),
      ),
    };
    expect(endSummary(wiped, names.unit).note).toBeNull();
    expect(endSummary({ ...open, winner: "players", round: 2 }, names.unit)).toEqual({
      sentence: "The party wins after 2 rounds.",
      note: null,
    });
  });
});

describe("payoffs and action points, played back from a fight (D28, D29)", () => {
  // The data has no payoff yet: Telling Blow and Mark are written for the tests (`payoffData`).
  const data = payoffData();
  const [leader, companion] = payoffParty(data);
  if (!leader || !companion) throw new Error("the party needs a leader and a companion");
  const foe = plainEnemy(data);

  /** The leader next to an enemy, its companion behind it; the leader has the turn. */
  const open = (nth = 0): CombatState =>
    fightOf(
      data,
      [
        { spec: leader.spec, team: "players", at: hex(0, 0) },
        { spec: companion.spec, team: "players", at: hex(-1, 0) },
        { spec: foe, team: "monsters", at: hex(1, 0) },
      ],
      { nth },
    );

  /** One command, and its lines the way the screen writes them: each from the fight as shown so far. */
  function played(state: CombatState, command: Command) {
    const result = applyCommand(data, state, command);
    if (!result.ok) throw new Error(result.error);
    let view = state;
    const lines: string[] = [];
    result.events.forEach((event, at) => {
      const text = describeEvent(event, createNames(data, view), result.events.slice(0, at));
      if (text) lines.push(text.text);
      view = applyEvent(view, event, result.state, data);
    });
    return { ...result, lines };
  }

  it("a payoff: the log says where it held, that the setup is used up and that a point came back", () => {
    // Other dice until the blow lands: a miss pays nothing off.
    for (let nth = 0; nth < 20; nth++) {
      const state = open(nth);
      const user = unitOfPart(state, "leader");
      const target = unitOn(state, hex(1, 0));
      afflict(state, target.id, INVENTED.marked);
      const before = state.turn?.actionPoints ?? 0;
      const {
        events,
        lines,
        state: after,
      } = played(state, {
        type: "skill",
        skill: INVENTED.blow,
        target: target.position,
      });
      if (!events.some((event) => event.type === "paidOff")) continue;

      const names = createNames(data, state);
      const who = names.unit(user.id);
      const whom = names.unit(target.id);
      expect(lines).toContain(`${who}'s Telling Blow pays off on ${whom}: it is Marked.`);
      expect(lines).toContain(`${whom} is no longer Marked.`);
      // 2 points paid, 1 given back: only the refund has a line.
      expect(after.turn?.actionPoints).toBe(before - 2 + 1);
      expect(lines.filter((text) => text.includes("action point"))).toEqual([
        `${who} gets 1 action point back (${before - 1} left).`,
      ]);
      return;
    }
    throw new Error("the blow never landed");
  });

  it("an attack only spends: the log has no line about action points", () => {
    const state = open();
    const target = unitOn(state, hex(1, 0));
    const { events, lines } = played(state, { type: "attack", target: target.id });
    expect(events[0]?.type).toBe("actionPointsChanged");
    expect(lines.some((text) => text.includes("action point"))).toBe(false);
  });

  it("a companion's setup says which skill of the leader will exploit it", () => {
    const state = open();
    const names = createNames(data, state);
    const user = unitOfPart(state, "companion");
    const target = unitOn(state, hex(1, 0));
    expect(names.reason?.(user.id, INVENTED.mark, target.position)).toBe(
      `${possessive(names.unit(unitOfPart(state, "leader").id))} Telling Blow pays off on Marked`,
    );
  });

  it("knows the action points the fight shows, for the unit whose turn it is only", () => {
    const state = open();
    const names = createNames(data, state);
    expect(names.actionPoints?.(unitOfPart(state, "leader").id)).toBe(state.turn?.actionPoints);
    expect(names.actionPoints?.(unitOfPart(state, "companion").id)).toBeUndefined();
  });
});
