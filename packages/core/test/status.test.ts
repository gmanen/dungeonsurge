import type { OnHitEffect } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  attackTargets,
  canAttack,
  canTarget,
  effectiveMovement,
  reachableHexes,
  skillBlocker,
} from "../src/index.ts";
import {
  act,
  at,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  nextTurnOf,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

/** A weapon that always applies a status on hit. */
const inflicts = (status: string, turns: number, potency: number): OnHitEffect[] => [
  { kind: "on-hit", chance: 1, apply: { type: "status", status, turns, potency } },
];

/** p1 (acts first) hits m1 once with a weapon that inflicts a status. */
const afflict = (status: string, turns: number, potency: number, target = {}) => {
  const state = turnOf(
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: { ...stats({ agi: 40 }), onHit: inflicts(status, turns, potency) },
      },
      { team: "monsters", at: [1, 0], spec: { ...stats({ agi: 1, con: 50 }), ...target } },
    ]),
    "p1",
  ).state;
  return act(state, { type: "attack", target: "m1" }).state;
};

describe("damage over time", () => {
  it("a bleeding unit loses HP at the start of each of its turns, whatever its armor", () => {
    let state = afflict("bleed", 2, 3, { armor: 20 });
    const ticks: number[][] = [];
    for (let turn = 0; turn < 3; turn++) {
      const next = turn === 0 ? turnOf(state, "m1") : nextTurnOf(state, "m1");
      ticks.push(damageTo(next.events, "m1"));
      state = next.state;
    }
    // Two turns of bleeding, then it has stopped.
    expect(ticks).toEqual([[3], [3], []]);
  });

  it("can down a unit at the start of its turn; the fight moves on without it", () => {
    const state = afflict("poison", 3, 2);
    state.units.m1!.hp = 2;
    const { state: after, events } = act(state, { type: "endTurn" });
    expect(eventsOf(events, "turnStarted")[0]).toMatchObject({ type: "turnStarted", unit: "m1" });
    expect(eventsOf(events, "downed")).toEqual([{ type: "downed", unit: "m1" }]);
    expect(after.winner).toBe("players");
  });
});

describe("statuses in general", () => {
  it("do not stack: hitting again refreshes the duration and keeps the stronger potency", () => {
    let state = afflict("bleed", 2, 3);
    state = nextTurnOf(state, "p1").state; // m1 has bled once: 1 turn left
    expect(state.units.m1!.statuses).toEqual([
      expect.objectContaining({ status: "bleed", turnsLeft: 1, potency: 3 }),
    ]);
    state.units.p1!.onHit = inflicts("bleed", 2, 1);
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.units.m1!.statuses).toEqual([
      expect.objectContaining({ status: "bleed", turnsLeft: 2, potency: 3 }),
    ]);
  });

  it("gained on a unit's own turn last their full number of turns after that one", () => {
    // Bone Shield lasts 2 turns: the turn it is raised on does not count.
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ "bone-shield": 1 }) },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;
    state = act(state, { type: "skill", skill: "bone-shield", target: at(0, 0) }).state;
    const left = () => state.units.p1!.statuses[0]?.turnsLeft;
    expect(left()).toBe(3);
    state = nextTurnOf(state, "p1").state;
    expect(left()).toBe(2);
    state = nextTurnOf(state, "p1").state;
    expect(left()).toBe(1);
    state = nextTurnOf(state, "p1").state;
    expect(state.units.p1!.statuses).toEqual([]);
  });

  it("are lost when the unit goes down", () => {
    const state = afflict("bleed", 5, 1);
    state.units.m1!.hp = 1;
    const { state: after } = act(state, { type: "endTurn" });
    expect(after.units.m1!.downed).toBe(true);
    expect(after.units.m1!.statuses).toEqual([]);
  });
});

describe("slow and root", () => {
  it("a slowed unit moves fewer hexes, but always at least one", () => {
    const state = turnOf(afflict("slow", 1, 2), "m1").state;
    const m1 = state.units.m1!;
    expect(effectiveMovement(sureContent, m1)).toBe(m1.movement - 2);
    expect(state.turn?.movementLeft).toBe(m1.movement - 2);

    const crawling = turnOf(afflict("slow", 1, 99), "m1").state;
    expect(crawling.turn?.movementLeft).toBe(1);
    expect(Math.max(...reachableHexes(crawling).map((r) => r.cost))).toBe(1);
  });

  it("a rooted unit cannot move at all", () => {
    const state = turnOf(afflict("root", 1, 1), "m1").state;
    expect(effectiveMovement(sureContent, state.units.m1!)).toBe(0);
    expect(reachableHexes(state)).toEqual([]);
  });

  it("a unit slowed in the middle of its own turn loses movement at once", () => {
    // p2 hits m2; m1, next to both, guards m2 and counters with a weapon that slows.
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ agi: 40, con: 50 }) },
        { team: "players", at: [0, 1], spec: stats({ agi: 30, con: 50 }) },
        {
          team: "monsters",
          at: [1, 0],
          spec: {
            ...knows({ guard: 1 }, stats({ agi: 1, con: 50 })),
            onHit: inflicts("slow", 1, 2),
          },
        },
        { team: "monsters", at: [1, 1], spec: stats({ agi: 1, con: 50 }) },
      ]),
      "p2",
    ).state;
    const before = state.turn!.movementLeft;
    state = act(state, { type: "attack", target: "m2" }).state;
    expect(state.units.p2!.statuses.map((s) => s.status)).toEqual(["slow"]);
    expect(state.turn?.movementLeft).toBe(before - 2);
  });
});

describe("stun", () => {
  const stunned = () => afflict("stunned", 1, 1, knows({ "shield-block": 1 }));

  it("a stunned unit loses its turn: it starts and ends at once", () => {
    const { state, events } = act(stunned(), { type: "endTurn" });
    expect(events.map((e) => e.type)).toEqual([
      "turnEnded", // p1
      "turnStarted", // m1...
      "statusExpired",
      "turnEnded", // ...which is over already
      "roundStarted",
      "turnStarted", // p1 again
    ]);
    expect(state.turn?.unit).toBe("p1");
    expect(state.units.m1!.statuses).toEqual([]);
  });

  it("a stunned unit cannot react: its shield does not block", () => {
    const state = nextTurnOf(afflict("stunned", 2, 1, knows({ "shield-block": 1 })), "p1").state;
    state.units.m1!.facing = 3; // looking at p1
    const { events } = act(state, { type: "attack", target: "m1" });
    expect(eventsOf(events, "reacted")).toEqual([]);

    const awake = nextTurnOf(nextTurnOf(state, "p1").state, "p1").state;
    awake.units.m1!.facing = 3;
    expect(eventsOf(act(awake, { type: "attack", target: "m1" }).events, "reacted")).toHaveLength(
      1,
    );
  });

  it("says so when asked why a skill cannot be used", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ heal: 1 }, { name: "Elin" }) },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;
    state.units.p1!.statuses.push({ status: "stunned", turnsLeft: 1, potency: 1, flags: ["stun"] });
    expect(skillBlocker(sureContent, state, "heal")).toBe("Elin is stunned.");
  });
});

describe("taunt and hidden", () => {
  const trio = () =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0] },
        { team: "players", at: [0, 1] },
        { team: "monsters", at: [1, 0] },
      ]),
      "m1",
    ).state;

  it("a taunted unit can only attack the one who taunted it", () => {
    const state = trio();
    state.units.m1!.statuses.push({
      status: "taunted",
      turnsLeft: 1,
      potency: 1,
      source: "p2",
      flags: ["taunt"],
    });
    const { m1, p1, p2 } = state.units;
    expect(canTarget(state, m1!, p1!)).toBe(false);
    expect(canAttack(state, m1!, p1!)).toBe(false);
    expect(canAttack(state, m1!, p2!)).toBe(true);
    expect(attackTargets(state)).toEqual(["p2"]);
  });

  it("a hidden unit cannot be attacked by enemies, but its allies still see it", () => {
    const state = trio();
    state.units.p1!.statuses.push({
      status: "hidden",
      turnsLeft: 2,
      potency: 1,
      flags: ["hidden"],
    });
    const { m1, p1, p2 } = state.units;
    expect(canAttack(state, m1!, p1!)).toBe(false);
    expect(canTarget(state, p2!, p1!)).toBe(true);
    expect(attackTargets(state)).toEqual(["p2"]);
  });

  it("a taunt by a hidden unit binds nobody", () => {
    const state = trio();
    state.units.m1!.statuses.push({
      status: "taunted",
      turnsLeft: 1,
      potency: 1,
      source: "p1",
      flags: ["taunt"],
    });
    state.units.p1!.statuses.push({
      status: "hidden",
      turnsLeft: 2,
      potency: 1,
      flags: ["hidden"],
    });
    expect(attackTargets(state)).toEqual(["p2"]);
  });
});

describe("damage modifiers", () => {
  it("statuses that change damage taken also apply to damage over time", () => {
    // A unit that takes double damage (a status no shipped skill uses yet) bleeds double.
    const c = contentWith((d) => {
      d.statuses.push({
        id: "exposed",
        name: "Exposed",
        color: "#ffffff",
        description: "Takes more damage.",
        polarity: "debuff",
        rules: [{ type: "damageTaken", perPotency: 1 }],
      });
    });
    let state = turnOf(
      startFight(
        [
          {
            team: "players",
            at: [0, 0],
            spec: { ...stats({ agi: 40 }), onHit: inflicts("bleed", 2, 3) },
          },
          { team: "monsters", at: [1, 0], spec: stats({ agi: 1, con: 50 }) },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    state = act(state, { type: "attack", target: "m1" }, c).state;
    state.units.m1!.statuses.push({ status: "exposed", turnsLeft: 3, potency: 1 });
    expect(damageTo(turnOf(state, "m1", c).events, "m1")).toEqual([6]);
  });
});
