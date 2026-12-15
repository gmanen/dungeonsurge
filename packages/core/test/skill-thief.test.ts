import { describe, expect, it } from "vitest";
import { attackArc, attackTargets, skillBlocker, skillTargets } from "../src/index.ts";
import {
  act,
  at,
  damageTo,
  eventsOf,
  knows,
  missContent,
  nextTurnOf,
  refusal,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

/**
 * A thief (plain hit: 10) next to a monster that looks east. `from` is the
 * thief's hex: [1, 0] is in front of the monster, [0, -1] and [-1, 1] on its
 * flanks, [-1, 0] behind it.
 */
const duel = (from: [number, number], skills: Record<string, number>) => {
  const state = turnOf(
    startFight([
      { team: "players", at: from, spec: knows(skills, stats({ str: 8 })) },
      { team: "monsters", at: [0, 0], spec: tough },
    ]),
    "p1",
  ).state;
  state.units.m1!.facing = 0; // east
  return state;
};

describe("facing", () => {
  it("splits the six hexes around a unit into front (3), flanks (2) and rear (1)", () => {
    const target = { position: at(0, 0), facing: 0 };
    const arc = (q: number, r: number) => attackArc(sureContent, at(q, r), target);
    expect([arc(1, 0), arc(1, -1), arc(0, 1)]).toEqual(["front", "front", "front"]);
    expect([arc(0, -1), arc(-1, 1)]).toEqual(["flank", "flank"]);
    expect(arc(-1, 0)).toBe("rear");
    // It also works at range: an archer far behind the target hits its back.
    expect(arc(-4, 0)).toBe("rear");
  });
});

describe("Backstab", () => {
  const backstab = (from: [number, number], skills: Record<string, number>) =>
    damageTo(
      act(duel(from, skills), { type: "skill", skill: "backstab", target: at(0, 0) }).events,
      "m1",
    );

  it("is a plain strike from the front", () => {
    expect(backstab([1, 0], { backstab: 1 })).toEqual([10]);
  });

  it("deals 50% more from a flank or from behind", () => {
    expect(backstab([0, -1], { backstab: 1 })).toEqual([15]);
    expect(backstab([-1, 0], { backstab: 1 })).toEqual([15]);
  });

  it("grows with its level", () => {
    expect(backstab([-1, 0], { backstab: 5 })).toEqual([21]); // x2.1
  });

  it("stacks with the Thief's flanking", () => {
    expect(backstab([-1, 0], { backstab: 1, flanking: 1 })).toEqual([20]); // 10 x 1.5 x 1.3 = 19.5
  });

  it("leaves the target Bleeding for 2 turns, from any side: 1 a turn, 3 at level 5", () => {
    const bleeding = (from: [number, number], level: number) =>
      eventsOf(
        act(duel(from, { backstab: level }), {
          type: "skill",
          skill: "backstab",
          target: at(0, 0),
        }).events,
        "statusApplied",
      );
    expect(bleeding([1, 0], 1)).toEqual([
      { type: "statusApplied", unit: "m1", status: "bleed", turns: 2, potency: 1 },
    ]);
    expect(bleeding([-1, 0], 5)).toEqual([
      { type: "statusApplied", unit: "m1", status: "bleed", turns: 2, potency: 3 },
    ]);
  });

  it("draws no blood when the stab misses", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [-1, 0], spec: knows({ backstab: 1 }, stats({ str: 8 })) },
          { team: "monsters", at: [0, 0], spec: tough },
        ],
        { content: missContent },
      ),
      "p1",
      missContent,
    ).state;
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "backstab", target: at(0, 0) },
      missContent,
    );
    expect(eventsOf(events, "attacked")).toMatchObject([{ target: "m1", hit: false }]);
    expect(after.units.m1!.statuses).toEqual([]);
  });
});

describe("Flanking (Thief signature)", () => {
  const attack = (from: [number, number], skills: Record<string, number>) =>
    damageTo(act(duel(from, skills), { type: "attack", target: "m1" }).events, "m1");

  it("adds 15% to weapon strikes from a flank and 30% from behind", () => {
    expect(attack([1, 0], { flanking: 1 })).toEqual([10]);
    expect(attack([0, -1], { flanking: 1 })).toEqual([12]); // 11.5
    expect(attack([-1, 0], { flanking: 1 })).toEqual([13]);
  });

  it("is nothing special for a unit that is not a Thief", () => {
    expect(attack([-1, 0], {})).toEqual([10]);
  });

  it("turns a unit to face what it attacks, so its back is exposed to others", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-1, 0], spec: knows({ flanking: 1 }, stats({ str: 8, agi: 1 })) },
        { team: "players", at: [1, 0], spec: stats({ con: 50, agi: 1 }) },
        { team: "monsters", at: [0, 0], spec: stats({ con: 50, agi: 40 }) },
      ]),
      "m1",
    ).state;
    // The monster attacks p2 to its east: it now has its back to the thief.
    const { state: after } = act(state, { type: "attack", target: "p2" });
    expect(after.units.m1!.facing).toBe(0);
    const thief = turnOf(after, "p1").state;
    expect(damageTo(act(thief, { type: "attack", target: "m1" }).events, "m1")).toEqual([13]);
  });
});

describe("Hide", () => {
  // The thief goes first; the monster stands 3 hexes away with a bow.
  const fight = (level = 1) =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ hide: level }, stats({ agi: 40, con: 50 })) },
        { team: "players", at: [0, 2], spec: stats({ agi: 1, con: 50 }) },
        {
          team: "monsters",
          at: [3, 0],
          spec: {
            ...knows({ "web-spit": 1 }, stats({ agi: 20, con: 50 })),
            attack: { range: 5, damage: 4, stat: "dex" },
          },
        },
      ]),
      "p1",
    ).state;
  const hide = (level = 1) => act(fight(level), { type: "skill", skill: "hide", target: at(0, 0) });

  it("makes the thief impossible to target with attacks or skills", () => {
    const hidden = hide();
    expect(eventsOf(hidden.events, "statusApplied")[0]).toMatchObject({
      unit: "p1",
      status: "hidden",
    });
    const state = turnOf(hidden.state, "m1").state;
    expect(attackTargets(state)).toEqual(["p2"]);
    expect(refusal(state, { type: "attack", target: "p1" })).toMatch(/cannot see/);
    expect(skillTargets(sureContent, state, "web-spit")).toEqual([at(0, 2)]);
  });

  it("ends when an enemy moves next to the thief", () => {
    const state = turnOf(hide().state, "m1").state;
    const { state: after, events } = act(state, { type: "move", to: at(1, 0) });
    expect(eventsOf(events, "statusExpired")).toEqual([
      { type: "statusExpired", unit: "p1", status: "hidden" },
    ]);
    expect(attackTargets(after).sort()).toEqual(["p1", "p2"]);
  });

  it("does not end when the thief itself sneaks up to an enemy, but ends when it strikes", () => {
    let state = nextTurnOf(hide(2).state, "p1").state;
    state = act(state, { type: "move", to: at(2, 0) }).state;
    expect(state.units.p1!.statuses.map((s) => s.status)).toEqual(["hidden"]);

    const strike = act(state, { type: "attack", target: "m1" });
    expect(eventsOf(strike.events, "statusExpired")[0]).toMatchObject({ status: "hidden" });
    expect(strike.state.units.p1!.statuses).toEqual([]);
  });

  it("lasts 1 turn at level 1: it is gone after the thief's next turn", () => {
    let state = nextTurnOf(hide(1).state, "p1").state;
    expect(state.units.p1!.statuses.map((s) => s.status)).toEqual(["hidden"]);
    state = turnOf(act(state, { type: "endTurn" }).state, "m1").state;
    expect(attackTargets(state).sort()).toEqual(["p1", "p2"]);
  });

  it("cannot be used with an enemy adjacent", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ hide: 1 }, { name: "Pim" }) },
        { team: "monsters", at: [1, 0] },
      ]),
      "p1",
    ).state;
    expect(skillBlocker(sureContent, state, "hide")).toBe("Pim cannot use Hide next to an enemy.");
  });
});

describe("Poison Blade", () => {
  it("makes the next 2 weapon hits poison their target, then wears off", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ "poison-blade": 1 }, stats({ agi: 40 })) },
        { team: "monsters", at: [1, 0], spec: { ...stats({ agi: 1, con: 50 }), armor: 8 } },
      ]),
      "p1",
    ).state;

    const coated = act(state, { type: "skill", skill: "poison-blade", target: at(0, 0) });
    expect(eventsOf(coated.events, "statusApplied")).toEqual([
      {
        type: "statusApplied",
        unit: "p1",
        status: "poisoned-blade",
        turns: 3,
        potency: 2,
        charges: 2,
      },
    ]);

    // First hit: the monster is poisoned for 3 turns, one charge is used.
    state = nextTurnOf(coated.state, "p1").state;
    const first = act(state, { type: "attack", target: "m1" });
    expect(eventsOf(first.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "poison", turns: 3, potency: 2 },
    ]);
    expect(eventsOf(first.events, "statusChargeUsed")).toEqual([
      { type: "statusChargeUsed", unit: "p1", status: "poisoned-blade", charges: 1 },
    ]);

    // The poison deals 2 at the start of the monster's turn, whatever its armor.
    const monsterTurn = turnOf(first.state, "m1");
    expect(eventsOf(monsterTurn.events, "damaged")).toEqual([
      expect.objectContaining({ unit: "m1", amount: 2, kind: "pure", source: "p1" }),
    ]);

    // Second hit: last charge, the coating is gone.
    state = turnOf(monsterTurn.state, "p1").state;
    const second = act(state, { type: "attack", target: "m1" });
    expect(eventsOf(second.events, "statusExpired")).toEqual([
      { type: "statusExpired", unit: "p1", status: "poisoned-blade" },
    ]);
    expect(second.state.units.p1!.statuses).toEqual([]);

    // Third hit: nothing more.
    state = nextTurnOf(second.state, "p1").state;
    expect(eventsOf(act(state, { type: "attack", target: "m1" }).events, "statusApplied")).toEqual(
      [],
    );
  });
});
