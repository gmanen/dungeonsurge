import { describe, expect, it } from "vitest";
import { attackTargets, reachableHexes, skillTargets } from "../src/index.ts";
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
  turnOf,
} from "./helpers.ts";

describe("Web Spit", () => {
  it("roots its target for a turn: it cannot move but can still attack", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { ...stats({ agi: 1, con: 50 }), name: "Brakk" } },
        {
          team: "monsters",
          at: [1, 0],
          spec: knows({ "web-spit": 1 }, stats({ agi: 40, con: 50 })),
        },
      ]),
      "m1",
    ).state;
    const spit = act(state, { type: "skill", skill: "web-spit", target: at(0, 0) });
    expect(eventsOf(spit.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "p1", status: "root", turns: 1, potency: 1 },
    ]);

    state = turnOf(spit.state, "p1").state;
    expect(state.turn?.movementLeft).toBe(0);
    expect(reachableHexes(state)).toEqual([]);
    expect(refusal(state, { type: "move", to: at(-1, 0) })).toBe(
      "Brakk is rooted and cannot move.",
    );
    expect(attackTargets(state)).toEqual(["m1"]);

    // The turn after, the web is gone.
    state = nextTurnOf(state, "p1").state;
    expect(reachableHexes(state).length).toBeGreaterThan(0);
  });
});

describe("War Cry", () => {
  it("makes the chief and its allies within 2 hexes deal 20% more damage for 2 turns", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ agi: 1, con: 80 }) },
        { team: "monsters", at: [1, 0], spec: knows({ "war-cry": 1 }, stats({ str: 8, agi: 40 })) },
        { team: "monsters", at: [0, 1], spec: stats({ str: 8, agi: 30 }) }, // 1 hex from the chief
        { team: "monsters", at: [-1, 0], spec: stats({ str: 8, agi: 20 }) }, // 2 hexes away
        { team: "monsters", at: [-3, 0], spec: stats({ str: 8, agi: 10 }) }, // 4 hexes away
      ]),
      "m1",
    ).state;
    const cry = act(state, { type: "skill", skill: "war-cry", target: at(1, 0) });
    expect(
      eventsOf(cry.events, "statusApplied")
        .map((e) => e.unit)
        .sort(),
    ).toEqual(["m1", "m2", "m3"]);
    expect(eventsOf(cry.events, "statusApplied")[0]).toMatchObject({
      status: "rallied",
      turns: 2,
      potency: 0.2,
    });

    // An ally hits for 12 instead of 10, twice.
    state = turnOf(cry.state, "m2").state;
    expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([12]);
    state = nextTurnOf(state, "m2").state;
    expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([12]);
    state = nextTurnOf(state, "m2").state;
    expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([10]);
  });

  it("gives the chief itself two full turns of it after the one it shouts on", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ agi: 1, con: 80 }) },
        { team: "monsters", at: [1, 0], spec: knows({ "war-cry": 1 }, stats({ str: 8, agi: 40 })) },
      ]),
      "m1",
    ).state;
    state = act(state, { type: "skill", skill: "war-cry", target: at(1, 0) }).state;
    for (const expected of [12, 12, 10]) {
      state = nextTurnOf(state, "m1").state;
      expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([
        expected,
      ]);
    }
  });
});

describe("Mend Bones", () => {
  it("heals an undead ally, and only an undead one", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-4, 0] },
        { team: "monsters", at: [0, 0], spec: knows({ "mend-bones": 1 }, stats({ spi: 6 })) },
        { team: "monsters", at: [1, 0], spec: { ...stats({ con: 50 }), tags: ["undead"] } },
        { team: "monsters", at: [0, 1], spec: { ...stats({ con: 50 }), tags: ["beast"] } },
      ]),
      "m1",
    ).state;
    state.units.m2!.hp -= 40;
    state.units.m3!.hp -= 40;

    expect(skillTargets(sureContent, state, "mend-bones")).toEqual([at(1, 0)]);
    expect(refusal(state, { type: "skill", skill: "mend-bones", target: at(0, 1) })).toMatch(
      /cannot target/,
    );
    const { events } = act(state, { type: "skill", skill: "mend-bones", target: at(1, 0) });
    expect(eventsOf(events, "healed")[0]).toMatchObject({ unit: "m2", amount: 11 }); // 8 + 3
  });
});

describe("Venom Bite (elite skill)", () => {
  const fight = (c = sureContent) =>
    turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: { ...stats({ agi: 1, con: 50 }), armor: 6 } },
          {
            team: "monsters",
            at: [1, 0],
            spec: knows({ "venom-bite": 1 }, stats({ str: 8, agi: 40 })),
          },
        ],
        { content: c },
      ),
      "m1",
      c,
    ).state;

  it("is a melee strike that poisons its target for 3 turns", () => {
    const bite = act(fight(), { type: "skill", skill: "venom-bite", target: at(0, 0) });
    expect(damageTo(bite.events, "p1")).toEqual([7]); // 10 less half of 6 armor
    expect(eventsOf(bite.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "p1", status: "poison", turns: 3, potency: 2 },
    ]);

    // 2 damage at the start of each of the victim's next 3 turns, armor or not.
    let state = bite.state;
    const ticks: number[] = [];
    for (let turn = 0; turn < 4; turn++) {
      const next = turn === 0 ? turnOf(state, "p1") : nextTurnOf(state, "p1");
      ticks.push(...damageTo(next.events, "p1"));
      state = next.state;
    }
    expect(ticks).toEqual([2, 2, 2]);
  });

  it("does not poison when the bite misses", () => {
    const { events } = act(
      fight(missContent),
      { type: "skill", skill: "venom-bite", target: at(0, 0) },
      missContent,
    );
    expect(eventsOf(events, "attacked")[0]?.hit).toBe(false);
    expect(eventsOf(events, "statusApplied")).toEqual([]);
  });
});

describe("Bone Shield (elite skill)", () => {
  it("makes its user take 30% less damage for 2 turns", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ str: 8, agi: 1 }) },
        {
          team: "monsters",
          at: [1, 0],
          spec: knows({ "bone-shield": 1 }, stats({ agi: 40, con: 50 })),
        },
      ]),
      "m1",
    ).state;
    const shield = act(state, { type: "skill", skill: "bone-shield", target: at(1, 0) });
    expect(eventsOf(shield.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "bone-shield", turns: 2, potency: 0.3 },
    ]);

    // Rounds 1 and 2: shielded. Round 3: it wore off at the end of the monster's turn.
    state = shield.state;
    for (const expected of [7, 7, 10]) {
      state = turnOf(state, "p1").state;
      const hit = act(state, { type: "attack", target: "m1" });
      expect(damageTo(hit.events, "m1")).toEqual([expected]);
      state = act(hit.state, { type: "endTurn" }).state;
    }
  });
});
