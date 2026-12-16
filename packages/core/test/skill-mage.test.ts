import { describe, expect, it } from "vitest";
import { reachableHexes, skillArea } from "../src/index.ts";
import {
  act,
  at,
  damageTo,
  eventsOf,
  knows,
  nextTurnOf,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

// INT 6: spells get +3 from the stat. The mage always acts first.
const mage = (skills: Record<string, number>) => knows(skills, stats({ int: 6, agi: 40 }));
const monster = (agi: number, extra = {}) => ({ ...stats({ con: 50, agi }), ...extra });

describe("Firebolt", () => {
  const fight = (skills: Record<string, number>) =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage(skills) },
        { team: "monsters", at: [3, 0], spec: monster(10, { armor: 10 }) },
      ]),
      "p1",
    ).state;

  it("deals 8 fire damage plus half of INT, through armor", () => {
    const { events } = act(fight({ firebolt: 1 }), {
      type: "skill",
      skill: "firebolt",
      target: at(3, 0),
    });
    expect(eventsOf(events, "damaged")).toEqual([
      expect.objectContaining({ unit: "m1", amount: 11, kind: "magic", source: "p1" }),
    ]);
  });

  it("leaves burning ground under the target, which burns it at the start of its turn", () => {
    const bolt = act(fight({ firebolt: 1 }), {
      type: "skill",
      skill: "firebolt",
      target: at(3, 0),
    });
    expect(eventsOf(bolt.events, "terrainChanged")).toEqual([
      { type: "terrainChanged", hex: at(3, 0), terrain: "burning-ground" },
    ]);
    expect(bolt.state.arena.terrain["3,0"]).toMatchObject({
      terrain: "burning-ground",
      turnsLeft: 2,
      potency: 2,
      source: "p1",
    });

    const { events } = turnOf(bolt.state, "m1");
    expect(eventsOf(events, "damaged")).toEqual([
      expect.objectContaining({ unit: "m1", amount: 2, kind: "magic", source: "p1" }),
    ]);
  });
});

describe("Elemental Attunement (Mage signature)", () => {
  const fight = (skills: Record<string, number>) =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage(skills) },
        { team: "monsters", at: [3, 0], spec: monster(10) },
      ]),
      "p1",
    ).state;

  it("makes the Mage's burning ground 50% stronger", () => {
    const { state } = act(fight({ firebolt: 1, "elemental-attunement": 1 }), {
      type: "skill",
      skill: "firebolt",
      target: at(3, 0),
    });
    expect(state.arena.terrain["3,0"]?.potency).toBe(3);
    expect(damageTo(turnOf(state, "m1").events, "m1")).toEqual([3]);
  });

  it("makes spells hit 25% harder against a unit standing on burning, frozen or charged ground", () => {
    const second = (skills: Record<string, number>) => {
      let state = act(fight(skills), { type: "skill", skill: "firebolt", target: at(3, 0) }).state;
      state = nextTurnOf(state, "p1").state; // the monster stays in the fire
      return damageTo(
        act(state, { type: "skill", skill: "firebolt", target: at(3, 0) }).events,
        "m1",
      );
    };
    expect(second({ firebolt: 1 })).toEqual([11]);
    expect(second({ firebolt: 1, "elemental-attunement": 1 })).toEqual([14]); // 11 x 1.25 = 13.75
  });
});

describe("Frost Nova", () => {
  const fight = () =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage({ "frost-nova": 1 }) },
        { team: "monsters", at: [1, 0], spec: monster(20) }, // m1: next to the mage
        { team: "monsters", at: [3, 0], spec: monster(10) }, // m2: out of the nova
      ]),
      "p1",
    ).state;
  const nova = () => act(fight(), { type: "skill", skill: "frost-nova", target: at(0, 0) });

  it("damages and slows the enemies around the mage", () => {
    const { events } = nova();
    expect(damageTo(events, "m1")).toEqual([7]); // 4 + 3
    expect(damageTo(events, "m2")).toEqual([]);
    expect(eventsOf(events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "slow", turns: 1, potency: 1 },
    ]);
  });

  it("a slowed enemy moves one hex less on its next turn, then normally again", () => {
    let state = turnOf(nova().state, "m1").state;
    const movement = state.units.m1!.movement;
    expect(state.turn?.movementLeft).toBe(movement - 1);
    expect(Math.max(...reachableHexes(state).map((r) => r.cost))).toBe(movement - 1);

    state = nextTurnOf(state, "m1").state;
    expect(state.turn?.movementLeft).toBe(movement);
  });

  it("freezes the seven hexes around the mage: stepping onto frozen ground costs 2 movement", () => {
    const frozen = nova();
    const area = skillArea(sureContent, fight(), "frost-nova", at(0, 0));
    expect(area).toHaveLength(7);
    expect(eventsOf(frozen.events, "terrainChanged")).toHaveLength(7);
    for (const h of area) {
      expect(frozen.state.arena.terrain[`${h.q},${h.r}`]).toMatchObject({
        terrain: "frozen-ground",
        moveCost: 2,
      });
    }

    // m2 at (3, 0): (2, 0) is plain ground, (1, 1) too, (0, 1) is frozen.
    const state = turnOf(frozen.state, "m2").state;
    const cost = (q: number, r: number) =>
      reachableHexes(state).find((x) => x.hex.q === q && x.hex.r === r)?.cost;
    expect(cost(2, 0)).toBe(1);
    expect(cost(1, 1)).toBe(2);
    expect(cost(0, 1)).toBe(4);

    const walked = act(state, { type: "move", to: at(0, 1) });
    expect(walked.state.turn?.movementLeft).toBe(state.turn!.movementLeft - 4);
  });
});

describe("Spark Line", () => {
  // The mage, then m1 (in the line), then m2 (beyond it).
  const fight = () =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: mage({ "spark-line": 1 }) },
        { team: "monsters", at: [1, 0], spec: monster(20) },
        { team: "monsters", at: [4, 0], spec: monster(10) },
      ]),
      "p1",
    ).state;
  const spark = () => act(fight(), { type: "skill", skill: "spark-line", target: at(3, 0) });

  it("damages the enemies along the line and charges the ground", () => {
    const { state, events } = spark();
    expect(eventsOf(events, "skillUsed")[0]?.area).toEqual([at(1, 0), at(2, 0), at(3, 0)]);
    expect(damageTo(events, "m1")).toEqual([9]); // 6 + 3
    expect(damageTo(events, "m2")).toEqual([]);
    expect(Object.keys(state.arena.terrain).sort()).toEqual(["1,0", "2,0", "3,0"]);
    expect(state.arena.terrain["1,0"]?.terrain).toBe("charged-ground");
  });

  it("stuns the next unit that steps on the charged ground: it stops and loses its next turn", () => {
    // m1 stands on charged ground already: only stepping onto it sets it off.
    let state = turnOf(spark().state, "m1").state;
    expect(state.units.m1!.statuses).toEqual([]);
    state = turnOf(state, "m2").state;

    // m2 wants to walk two hexes down the line; the first one is charged.
    const shocked = act(state, { type: "move", to: at(2, 0) });
    expect(eventsOf(shocked.events, "moved")).toEqual([
      { type: "moved", unit: "m2", path: [at(4, 0), at(3, 0)] },
    ]);
    expect(eventsOf(shocked.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m2", status: "stunned", turns: 1, potency: 1 },
    ]);
    // The charge is used up, and the stunned unit's turn is over.
    expect(shocked.state.arena.terrain["3,0"]).toBeUndefined();
    expect(eventsOf(shocked.events, "turnEnded")).toEqual([{ type: "turnEnded", unit: "m2" }]);
    expect(shocked.state.units.m2!.position).toEqual(at(3, 0));
    expect(shocked.state.turn?.unit).toBe("p1");

    // Next round m2's turn starts and ends at once; the round after it acts again.
    const skipped = turnOf(shocked.state, "m1");
    state = act(skipped.state, { type: "endTurn" }).state;
    expect(state.turn?.unit).toBe("p1");
    expect(state.units.m2!.statuses).toEqual([]);
    state = turnOf(act(state, { type: "endTurn" }).state, "m2").state;
    expect(state.turn).toMatchObject({ unit: "m2", actionPoints: 6 });
  });
});
