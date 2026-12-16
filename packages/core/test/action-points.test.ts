/**
 * Action points (D29): what a unit can pay for in one turn. A turn starts
 * with a number of them; a basic attack and every active skill cost some;
 * moving costs none; what is not spent is lost.
 */
import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { actionPointsPerTurn, attackCost, attackTargets, skillTargets } from "../src/index.ts";
import {
  act,
  at,
  contentWith,
  eventsOf,
  knows,
  nextTurnOf,
  refusal,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

const perTurn = sureContent.rules.combat.actionPoints.perTurn;
const attackAp = sureContent.rules.combat.actionPoints.attack;

const skillOf = (c: Content, id: string) => c.skills.find((s) => s.id === id)!;

/** Web Spit as a plain test skill: roots an enemy, with the cost and cooldown the test is about. */
const spit = (ap: number, cooldown?: number): Content =>
  contentWith((d) => {
    const skill = skillOf(d, "web-spit");
    skill.cost = { ap };
    if (cooldown === undefined) delete skill.cooldown;
    else skill.cooldown = cooldown;
  });

/** A fighter (p1) that acts first, next to a monster (m1) with HP to spare. */
const duel = (fighter: Parameters<typeof knows>[1] = {}, c: Content = sureContent) =>
  turnOf(
    startFight(
      [
        { team: "players", at: [0, 0], spec: { name: "Brakk", ...stats({ agi: 40 }), ...fighter } },
        { team: "monsters", at: [1, 0], spec: { kind: "monster", ...tough } },
      ],
      { content: c },
    ),
    "p1",
    c,
  ).state;

describe("action points at the start of a turn", () => {
  it("a character starts its turn with the rules' action points, a monster with its own", () => {
    const start = startFight([
      { team: "players", at: [0, 0], spec: stats({ agi: 40 }) },
      { team: "monsters", at: [3, 0], spec: { kind: "monster", actionPoints: 4 } },
    ]);
    const mine = turnOf(start, "p1").state;
    expect(mine.turn!.actionPoints).toBe(perTurn);

    const { state: theirs, events } = turnOf(mine, "m1");
    expect(theirs.turn!.actionPoints).toBe(4);
    expect(eventsOf(events, "turnStarted").find((e) => e.unit === "m1")?.actionPoints).toBe(4);
  });

  it("action points that were not spent are lost when the turn ends", () => {
    let state = duel();
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.turn!.actionPoints).toBe(perTurn - attackAp);
    state = nextTurnOf(state, "p1").state;
    expect(state.turn!.actionPoints).toBe(perTurn);
  });

  it("a stunned unit has no action points", () => {
    const state = duel();
    const brakk = state.units.p1!;
    expect(actionPointsPerTurn(sureContent, brakk)).toBe(perTurn);
    brakk.statuses.push({ status: "stunned", turnsLeft: 2, potency: 1, flags: ["stun"] });
    expect(actionPointsPerTurn(sureContent, brakk)).toBe(0);

    const { events } = nextTurnOf(state, "m1");
    expect(eventsOf(events, "turnStarted").find((e) => e.unit === "p1")?.actionPoints).toBe(0);
  });
});

describe("what action points pay for", () => {
  it("a basic attack costs the rules' action points, and the turn tells every change", () => {
    const state = duel();
    expect(attackCost(state.units.p1!)).toBe(attackAp);
    const { state: after, events } = act(state, { type: "attack", target: "m1" });
    expect(after.turn!.actionPoints).toBe(perTurn - attackAp);
    expect(eventsOf(events, "actionPointsChanged")).toEqual([
      { type: "actionPointsChanged", unit: "p1", actionPoints: perTurn - attackAp },
    ]);
  });

  it("a light weapon attacks for 2 action points: three attacks in a turn of 6", () => {
    let state = duel({ attack: { range: 1, damage: 3, stat: "dex", ap: 2 } });
    expect(attackCost(state.units.p1!)).toBe(2);
    for (let i = 0; i < 3; i++) state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.turn!.actionPoints).toBe(0);
    expect(attackTargets(state)).toEqual([]);
    expect(refusal(state, { type: "attack", target: "m1" })).toBe(
      "Brakk has no action points left this turn.",
    );
  });

  it("a heavy weapon attacks for 4 action points: one attack, and the refusal says what is missing", () => {
    let state = duel({ attack: { range: 1, damage: 12, stat: "str", ap: 4 } });
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.turn!.actionPoints).toBe(2);
    expect(refusal(state, { type: "attack", target: "m1" })).toBe(
      "Brakk needs 4 action points to attack and has 2 left.",
    );
  });

  it("a skill costs its own action points, and is refused in a sentence when they are short", () => {
    const c = spit(4);
    let state = duel(knows({ "web-spit": 1 }), c);
    state = act(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, c).state;
    expect(state.turn!.actionPoints).toBe(2);
    expect(skillTargets(c, state, "web-spit")).toEqual([]);
    expect(refusal(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, c)).toBe(
      "Brakk needs 4 action points to use Web Spit and has 2 left.",
    );
    // What is left still pays for something cheaper.
    expect(refusal(state, { type: "attack", target: "m1" }, c)).toBe(
      "Brakk needs 3 action points to attack and has 2 left.",
    );
  });

  it("a cheap setup skill leaves room for an attack in the same turn", () => {
    const c = spit(2);
    let state = duel(knows({ "web-spit": 1 }), c);
    state = act(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, c).state;
    state = act(state, { type: "attack", target: "m1" }, c).state;
    expect(state.turn!.actionPoints).toBe(1);
  });

  it("a skill without a cooldown can be used again in the same turn, one with a cooldown cannot", () => {
    const free = spit(2);
    let state = duel(knows({ "web-spit": 1 }), free);
    for (let i = 0; i < 3; i++) {
      state = act(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, free).state;
    }
    expect(state.turn!.actionPoints).toBe(0);

    const once = spit(2, 1);
    state = duel(knows({ "web-spit": 1 }), once);
    state = act(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, once).state;
    expect(refusal(state, { type: "skill", skill: "web-spit", target: at(1, 0) }, once)).toBe(
      "Web Spit is ready in 1 turn(s).",
    );
    // Once per turn: it is back for the next one.
    state = nextTurnOf(state, "p1", once).state;
    expect(skillTargets(once, state, "web-spit")).toEqual([at(1, 0)]);
  });

  it("moving costs no action points", () => {
    let state = duel();
    state = act(state, { type: "move", to: at(0, 1) }).state;
    expect(state.turn!.actionPoints).toBe(perTurn);
    expect(
      eventsOf(act(state, { type: "move", to: at(0, 0) }).events, "actionPointsChanged"),
    ).toEqual([]);
  });
});

describe("statuses that give or take action points", () => {
  /** Hasted gives 1 action point per potency; Dazed takes 1. War Cry puts Hasted 2 on its user for 1 point. */
  const c = contentWith((d) => {
    d.statuses.push(
      {
        id: "hasted",
        name: "Hasted",
        color: "#f7dc6f",
        description: "Has more action points.",
        polarity: "buff",
        rules: [{ type: "actionPoints", perPotency: 1 }],
      },
      {
        id: "dazed",
        name: "Dazed",
        color: "#85929e",
        description: "Has fewer action points.",
        polarity: "debuff",
        rules: [{ type: "actionPoints", perPotency: -1 }],
      },
    );
    const cry = skillOf(d, "war-cry");
    cry.cost = { ap: 1 };
    cry.targeting = { target: "self", range: 0, area: { shape: "single", size: 0 } };
    cry.attributes = { haste: { base: 2, perLevel: 0 }, turns: { base: 2, perLevel: 0 } };
    cry.effects = [
      { type: "status", to: "self", status: "hasted", turns: "turns", potency: "haste" },
    ];
  });

  it("a buff gained in the unit's own turn adds its action points at once, and at each turn start while it lasts", () => {
    let state = duel(knows({ "war-cry": 1 }), c);
    const used = act(state, { type: "skill", skill: "war-cry", target: at(0, 0) }, c);
    state = used.state;
    // 6, minus 1 for the skill, plus 2 from the buff.
    expect(state.turn!.actionPoints).toBe(perTurn - 1 + 2);
    expect(eventsOf(used.events, "actionPointsChanged").map((e) => e.actionPoints)).toEqual([
      perTurn - 1,
      perTurn + 1,
    ]);
    state = nextTurnOf(state, "p1", c).state;
    expect(state.turn!.actionPoints).toBe(perTurn + 2);
  });

  it("a debuff takes action points from its bearer's turns, never below none", () => {
    const state = duel({}, c);
    state.units.p1!.statuses.push({ status: "dazed", turnsLeft: 3, potency: 2 });
    expect(actionPointsPerTurn(c, state.units.p1!)).toBe(perTurn - 2);
    expect(nextTurnOf(state, "p1", c).state.turn!.actionPoints).toBe(perTurn - 2);

    state.units.p1!.statuses.push({ status: "dazed", turnsLeft: 3, potency: 40 });
    expect(actionPointsPerTurn(c, state.units.p1!)).toBe(0);
  });
});
