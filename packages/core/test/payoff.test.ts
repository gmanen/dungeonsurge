/**
 * Payoffs (D28): what a skill gains when a setup is in place. A payoff names
 * statuses on the target (or on the user) and gives more damage, extra
 * effects or action points back when one of them is there as the skill is used.
 *
 * The test skill is Exploit Weakness turned into a plain strike anybody can
 * use, with the payoff each test is about. The striker has STR 8: a plain hit
 * deals 10.
 */
import type { Content, Payoff } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { payoffStatusesHeld, skillSummary, type CombatState, type UnitSpec } from "../src/index.ts";
import {
  act,
  at,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  missContent,
  startFight,
  stats,
  strong,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

const skillOf = (c: Content, id: string) => c.skills.find((s) => s.id === id)!;

/** The data with a plain strike for 3 action points that carries `payoff`. */
const withPayoff = (
  payoff: Payoff,
  attributes: Record<string, number> = {},
  base: Content = sureContent,
): Content =>
  contentWith((d) => {
    d.statuses.push({
      id: "focused",
      name: "Focused",
      color: "#aed6f1",
      description: "Ready for a telling blow.",
      polarity: "buff",
    });
    const skill = skillOf(d, "exploit-weakness");
    delete skill.trigger;
    delete skill.cooldown;
    skill.name = "Telling Blow";
    skill.cost = { ap: 3 };
    skill.attributes = { damageMultiplier: { base: 1, perLevel: 0 } };
    for (const [name, value] of Object.entries(attributes)) {
      skill.attributes[name] = { base: value, perLevel: 0 };
    }
    skill.effects = [{ type: "strike", multiplier: "damageMultiplier" }];
    skill.payoff = payoff;
  }, base);

const striker: Partial<UnitSpec> = {
  name: "Brakk",
  ...knows({ "exploit-weakness": 1 }),
  ...stats({ str: 8, agi: 40 }),
};

/** Brakk (p1) between two monsters with HP to spare: m1 to the east, m2 to the west. */
const fight = (c: Content): CombatState =>
  turnOf(
    startFight(
      [
        { team: "players", at: [0, 0], spec: striker },
        { team: "monsters", at: [1, 0], spec: tough },
        { team: "monsters", at: [-1, 0], spec: tough },
      ],
      { content: c },
    ),
    "p1",
    c,
  ).state;

const afflict = (state: CombatState, unitId: string, status: string): void => {
  state.units[unitId]!.statuses.push({ status, turnsLeft: 3, potency: 1 });
};
const carries = (state: CombatState, unitId: string, status: string): boolean =>
  state.units[unitId]!.statuses.some((s) => s.status === status);

const blow = (state: CombatState, c: Content, target = at(1, 0)) =>
  act(state, { type: "skill", skill: "exploit-weakness", target }, c);

describe("a payoff on the target's debuff", () => {
  it("deals more damage to a target that carries the status, and only to such a target", () => {
    const c = withPayoff(
      { on: "target", statuses: ["weak", "slow"], damage: "bonus" },
      { bonus: 2 },
    );
    const state = fight(c);
    afflict(state, "m1", "weak");

    const onWeak = blow(state, c, at(1, 0));
    expect(damageTo(onWeak.events, "m1")).toEqual([20]);
    expect(eventsOf(onWeak.events, "paidOff")).toEqual([
      { type: "paidOff", unit: "p1", skill: "exploit-weakness", on: "m1", statuses: ["weak"] },
    ]);

    const onHealthy = blow(onWeak.state, c, at(-1, 0));
    expect(damageTo(onHealthy.events, "m2")).toEqual([10]);
    expect(eventsOf(onHealthy.events, "paidOff")).toEqual([]);
  });

  it("can add an effect: the carrier is also stunned, another target is not", () => {
    const c = withPayoff(
      {
        on: "target",
        statuses: ["weak"],
        effects: [{ type: "status", status: "stunned", turns: "stunTurns" }],
      },
      { stunTurns: 1 },
    );
    let state = fight(c);
    afflict(state, "m1", "weak");
    state = blow(state, c, at(1, 0)).state;
    state = blow(state, c, at(-1, 0)).state;
    expect(carries(state, "m1", "stunned")).toBe(true);
    expect(carries(state, "m2", "stunned")).toBe(false);
  });

  it("can use the setup up: the status is gone afterwards, and the next blow is a plain one", () => {
    const c = withPayoff(
      { on: "target", statuses: ["weak"], damage: "bonus", consumes: true },
      { bonus: 2 },
    );
    const state = fight(c);
    afflict(state, "m1", "weak");
    const first = blow(state, c);
    expect(damageTo(first.events, "m1")).toEqual([20]);
    expect(carries(first.state, "m1", "weak")).toBe(false);
    const second = blow(first.state, c);
    expect(damageTo(second.events, "m1")).toEqual([10]);
  });

  it("without `consumes` the status stays, and every blow of the turn pays off", () => {
    const c = withPayoff({ on: "target", statuses: ["weak"], damage: "bonus" }, { bonus: 2 });
    const state = fight(c);
    afflict(state, "m1", "weak");
    const first = blow(state, c);
    const second = blow(first.state, c);
    expect(damageTo(second.events, "m1")).toEqual([20]);
    expect(carries(second.state, "m1", "weak")).toBe(true);
  });

  it("can give action points back, to the user and only when it pays off", () => {
    const c = withPayoff({ on: "target", statuses: ["weak"], refund: "back" }, { back: 2 });
    const state = fight(c);
    afflict(state, "m1", "weak");
    const paid = blow(state, c, at(1, 0));
    // 6, minus 3 for the skill, plus 2 back.
    expect(paid.state.turn!.actionPoints).toBe(5);
    expect(eventsOf(paid.events, "actionPointsChanged").map((e) => e.actionPoints)).toEqual([3, 5]);

    const plain = blow(state, c, at(-1, 0));
    expect(plain.state.turn!.actionPoints).toBe(3);
  });

  it("gives action points back once per use, however many carriers an area skill reaches", () => {
    const c = contentWith((d) => {
      const nova = skillOf(d, "frost-nova");
      nova.cost = { ap: 4 };
      nova.attributes = { damage: { base: 4, perLevel: 0 }, back: { base: 2, perLevel: 0 } };
      nova.effects = [{ type: "damage", to: "enemies", amount: "damage", kind: "magic" }];
      nova.payoff = { on: "target", statuses: ["weak"], refund: "back" };
    });
    const state = turnOf(
      startFight(
        [
          {
            team: "players",
            at: [0, 0],
            spec: { ...knows({ "frost-nova": 1 }), ...stats({ agi: 40 }) },
          },
          { team: "monsters", at: [1, 0], spec: tough },
          { team: "monsters", at: [-1, 0], spec: tough },
          { team: "monsters", at: [0, 1], spec: tough },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    afflict(state, "m1", "weak");
    afflict(state, "m2", "weak");
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "frost-nova", target: at(0, 0) },
      c,
    );
    expect(eventsOf(events, "paidOff").map((e) => e.on)).toEqual(["m1", "m2"]);
    expect(after.turn!.actionPoints).toBe(6 - 4 + 2);
  });

  it("does not count a status the skill itself applies on the way", () => {
    const c = contentWith(
      (d) => {
        const skill = skillOf(d, "exploit-weakness");
        skill.attributes.weakTurns = { base: 2, perLevel: 0 };
        skill.effects = [
          { type: "status", status: "weak", turns: "weakTurns" },
          { type: "strike", multiplier: "damageMultiplier" },
        ];
      },
      withPayoff({ on: "target", statuses: ["weak"], damage: "bonus" }, { bonus: 2 }),
    );
    const { state, events } = blow(fight(c), c);
    expect(carries(state, "m1", "weak")).toBe(true);
    expect(damageTo(events, "m1")).toEqual([10]);
    expect(eventsOf(events, "paidOff")).toEqual([]);
  });

  it("pays nothing off when the strike misses: the setup and the action points stay as they were", () => {
    const c = withPayoff(
      { on: "target", statuses: ["weak"], damage: "bonus", refund: "back", consumes: true },
      { bonus: 2, back: 2 },
      missContent,
    );
    const state = fight(c);
    afflict(state, "m1", "weak");
    const { state: after, events } = blow(state, c);
    expect(damageTo(events, "m1")).toEqual([]);
    expect(eventsOf(events, "paidOff")).toEqual([]);
    expect(carries(after, "m1", "weak")).toBe(true);
    expect(after.turn!.actionPoints).toBe(3);
  });

  it("is not spent on a companion that steps in front of the leader", () => {
    const c = withPayoff(
      { on: "target", statuses: ["weak"], damage: "bonus", consumes: true },
      { bonus: 2 },
    );
    // The leader at the centre, a Shieldbearer two hexes away, a brute with the blow next to the leader.
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: { role: "leader", ...tough } },
          {
            team: "players",
            at: [1, -2],
            spec: { role: "companion", ...tough, ...knows({ "guard-leader": 1 }) },
          },
          {
            team: "monsters",
            at: [1, 0],
            spec: { ...tough, ...strong, ...knows({ "exploit-weakness": 1 }) },
          },
        ],
        { content: c },
      ),
      "m1",
      c,
    ).state;
    afflict(state, "p1", "weak");
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "exploit-weakness", target: at(0, 0) },
      c,
    );
    expect(eventsOf(events, "reacted").map((e) => e.unit)).toEqual(["p2"]);
    expect(damageTo(events, "p1")).toEqual([]);
    expect(eventsOf(events, "paidOff")).toEqual([]);
    expect(carries(after, "p1", "weak")).toBe(true);
  });
});

describe("a payoff on the user's own buff", () => {
  const c = withPayoff(
    { on: "self", statuses: ["focused"], damage: "bonus", consumes: true },
    { bonus: 1.5 },
  );

  it("deals more damage while the user carries the buff, whoever the target is", () => {
    const state = fight(c);
    expect(damageTo(blow(state, c).events, "m1")).toEqual([10]);

    afflict(state, "p1", "focused");
    const { state: after, events } = blow(state, c, at(-1, 0));
    expect(damageTo(events, "m2")).toEqual([15]);
    expect(eventsOf(events, "paidOff")).toEqual([
      { type: "paidOff", unit: "p1", skill: "exploit-weakness", on: "p1", statuses: ["focused"] },
    ]);
    // Used up: the buff is spent on that blow.
    expect(carries(after, "p1", "focused")).toBe(false);
  });

  it("ignores the same status on the target", () => {
    const state = fight(c);
    afflict(state, "m1", "focused");
    const { events } = blow(state, c);
    expect(damageTo(events, "m1")).toEqual([10]);
    expect(eventsOf(events, "paidOff")).toEqual([]);
  });
});

describe("what a screen can read about a payoff", () => {
  const c = withPayoff(
    { on: "target", statuses: ["weak", "slow"], damage: "bonus", refund: "back", consumes: true },
    { bonus: 2, back: 1 },
  );

  it("the skill's summary gives its action point cost and its payoff with the numbers worked out", () => {
    const state = fight(c);
    const summary = skillSummary(c, state.units.p1!, "exploit-weakness")!;
    expect(summary.apCost).toBe(3);
    expect(summary.payoff).toEqual({
      on: "target",
      statuses: ["weak", "slow"],
      damage: 2,
      effects: [],
      refund: 1,
      consumes: true,
    });
    // A skill without a payoff has none to show; a passive costs nothing.
    const plain = skillSummary(sureContent, state.units.p1!, "firebolt")!;
    expect("payoff" in plain).toBe(false);
    expect(skillSummary(sureContent, state.units.p1!, "toughness")!.apCost).toBe(0);
  });

  it("says which statuses a use on a given target would pay off on, before it is used", () => {
    const state = fight(c);
    const skill = skillOf(c, "exploit-weakness");
    const [brakk, east, west] = [state.units.p1!, state.units.m1!, state.units.m2!];
    afflict(state, "m1", "slow");
    expect(payoffStatusesHeld(skill, brakk, east)).toEqual(["slow"]);
    expect(payoffStatusesHeld(skill, brakk, west)).toEqual([]);
    expect(payoffStatusesHeld(skillOf(c, "firebolt"), brakk, east)).toEqual([]);
  });
});
