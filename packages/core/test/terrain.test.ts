import type { OnHitEffect } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { reachableHexes, walkDistances } from "../src/index.ts";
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
  turnOf,
} from "./helpers.ts";
import type { CombatState } from "../src/index.ts";

/** Lays terrain on a hex of a test fight, as a skill would have. */
const lay = (
  state: CombatState,
  [q, r]: [number, number],
  terrain: string,
  extra: { potency?: number; moveCost?: number } = {},
): void => {
  state.arena.terrain[`${q},${r}`] = { terrain, turnsLeft: 3, potency: 2, ...extra };
};

const duel = () =>
  turnOf(
    startFight([
      { team: "players", at: [0, 0], spec: stats({ agi: 40, con: 50 }) },
      { team: "monsters", at: [4, 0], spec: stats({ agi: 1, con: 50 }) },
    ]),
    "p1",
  ).state;

describe("burning ground", () => {
  it("burns a unit that walks through it, on each burning hex it enters", () => {
    const state = duel();
    lay(state, [1, 0], "burning-ground");
    lay(state, [2, 0], "burning-ground", { potency: 5 });
    const { state: after, events } = act(state, { type: "move", to: at(3, 0) });

    expect(after.units.p1!.position).toEqual(at(3, 0));
    expect(damageTo(events, "p1")).toEqual([2, 5]);
    expect(eventsOf(events, "damaged")[0]).toMatchObject({ kind: "magic" });
    // The walk is told in stretches, with each burn where it happened.
    expect(events.map((e) => e.type)).toEqual(["moved", "damaged", "moved", "damaged", "moved"]);
    expect(eventsOf(events, "moved").map((e) => e.path)).toEqual([
      [at(0, 0), at(1, 0)],
      [at(1, 0), at(2, 0)],
      [at(2, 0), at(3, 0)],
    ]);
  });

  it("is walked around when another way is just as short", () => {
    // Two 2-hex ways from (0, 0) to (1, 1): through (1, 0) or through (0, 1).
    for (const fire of [
      [1, 0],
      [0, 1],
    ] as Array<[number, number]>) {
      const state = duel();
      lay(state, fire, "burning-ground");
      const { state: after, events } = act(state, { type: "move", to: at(1, 1) });
      expect(after.units.p1!.position).toEqual(at(1, 1));
      expect(eventsOf(events, "damaged")).toEqual([]);
    }
  });

  it("burns a unit that starts its turn on it", () => {
    const state = duel();
    lay(state, [4, 0], "burning-ground");
    const { events } = act(state, { type: "endTurn" });
    expect(events.map((e) => e.type)).toEqual(["turnEnded", "turnStarted", "damaged"]);
    expect(damageTo(events, "m1")).toEqual([2]);
  });

  it("stops a unit it downs where it fell", () => {
    const state = duel();
    lay(state, [1, 0], "burning-ground", { potency: 999 });
    const { state: after, events } = act(state, { type: "move", to: at(3, 0) });
    expect(after.units.p1).toMatchObject({ downed: true, position: at(1, 0) });
    expect(eventsOf(events, "combatEnded")).toEqual([{ type: "combatEnded", winner: "monsters" }]);
  });

  it("burns a unit pushed onto it", () => {
    const heavy: OnHitEffect = { kind: "on-hit", chance: 1, apply: { type: "push", distance: 1 } };
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { ...stats({ agi: 40 }), onHit: [heavy] } },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1, con: 50 }) },
      ]),
      "p1",
    ).state;
    lay(state, [2, 0], "burning-ground");
    const { events } = act(state, { type: "attack", target: "m1" });
    expect(events.map((e) => e.type)).toEqual([
      "actionPointsChanged",
      "attacked",
      "damaged",
      "pushed",
      "damaged",
    ]);
    expect(eventsOf(events, "damaged")[1]).toMatchObject({ unit: "m1", amount: 2, kind: "magic" });
  });
});

describe("frozen ground", () => {
  it("costs 2 movement to step onto, so paths go around it when that is shorter", () => {
    const state = duel();
    lay(state, [1, 0], "frozen-ground", { moveCost: 2 });
    const cost = (q: number, r: number) =>
      reachableHexes(state).find((x) => x.hex.q === q && x.hex.r === r)?.cost;
    expect(cost(1, 0)).toBe(2);
    expect(cost(1, -1)).toBe(1);
    // Straight through the ice (2 + 1) or around it (1 + 1 + 1): 3 either way.
    expect(cost(2, 0)).toBe(3);
    // Walking distances for the AI count it too.
    expect(walkDistances(state, at(0, 0), 99, { ignoreUnits: true }).get("1,0")?.cost).toBe(2);
  });

  it("cannot be entered with only 1 movement left", () => {
    let state = duel();
    lay(state, [1, 0], "frozen-ground", { moveCost: 2 });
    state.turn!.movementLeft = 1;
    expect(reachableHexes(state).some((x) => x.hex.q === 1 && x.hex.r === 0)).toBe(false);
    state = act(state, { type: "move", to: at(0, 1) }).state;
    expect(state.turn?.movementLeft).toBe(0);
  });
});

describe("fire and ice", () => {
  const mage = () =>
    turnOf(
      startFight([
        {
          team: "players",
          at: [0, 0],
          spec: knows({ firebolt: 1, "frost-nova": 1 }, stats({ agi: 40, int: 20, spi: 20 })),
        },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1, con: 80 }) },
      ]),
      "p1",
    ).state;

  it("burning ground laid on frozen ground melts it: the hex is bare again", () => {
    let state = act(mage(), { type: "skill", skill: "frost-nova", target: at(0, 0) }).state;
    expect(state.arena.terrain["1,0"]?.terrain).toBe("frozen-ground");
    state = nextTurnOf(state, "p1").state;
    const bolt = act(state, { type: "skill", skill: "firebolt", target: at(1, 0) });
    expect(eventsOf(bolt.events, "terrainChanged")).toEqual([
      { type: "terrainChanged", hex: at(1, 0), terrain: null },
    ]);
    expect(bolt.state.arena.terrain["1,0"]).toBeUndefined();
    // The other frozen hexes are untouched.
    expect(bolt.state.arena.terrain["0,1"]?.terrain).toBe("frozen-ground");
  });

  it("frozen ground laid on burning ground puts it out", () => {
    let state = act(mage(), { type: "skill", skill: "firebolt", target: at(1, 0) }).state;
    expect(state.arena.terrain["1,0"]?.terrain).toBe("burning-ground");
    state = nextTurnOf(state, "p1").state;
    state = act(state, { type: "skill", skill: "frost-nova", target: at(0, 0) }).state;
    expect(state.arena.terrain["1,0"]).toBeUndefined();
    expect(state.arena.terrain["0,1"]?.terrain).toBe("frozen-ground");
  });
});

describe("charged ground", () => {
  it("stuns the first unit to step on it and is used up; the next unit walks through", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: stats({ agi: 40 }) },
        { team: "players", at: [0, 1], spec: stats({ agi: 30 }) },
        { team: "monsters", at: [4, 0], spec: stats({ agi: 1 }) },
      ]),
      "p1",
    ).state;
    lay(state, [1, 0], "charged-ground");

    const first = act(state, { type: "move", to: at(2, 0) });
    expect(first.state.units.p1!.position).toEqual(at(1, 0));
    expect(eventsOf(first.events, "terrainChanged")).toEqual([
      { type: "terrainChanged", hex: at(1, 0), terrain: null },
    ]);
    expect(first.state.units.p1!.statuses.map((s) => s.status)).toEqual(["stunned"]);
    // Its turn is over: the next unit is up.
    state = first.state;
    expect(state.turn?.unit).toBe("p2");
    state = act(state, { type: "move", to: at(1, 1) }).state;
    expect(state.units.p2!.statuses).toEqual([]);
  });

  it("stuns a unit pushed onto it: that unit loses its next turn", () => {
    const heavy: OnHitEffect = { kind: "on-hit", chance: 1, apply: { type: "push", distance: 1 } };
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { ...stats({ agi: 40 }), onHit: [heavy] } },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1, con: 50 }) },
      ]),
      "p1",
    ).state;
    lay(state, [2, 0], "charged-ground");
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.units.m1!.statuses.map((s) => s.status)).toEqual(["stunned"]);
    const { state: after, events } = act(state, { type: "endTurn" });
    expect(eventsOf(events, "turnEnded").map((e) => e.unit)).toEqual(["p1", "m1"]);
    expect(after.turn?.unit).toBe("p1");
  });
});

describe("terrain rules in general", () => {
  it("a run into charged ground is cut short: Charge stops there and does not strike", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-3, 0], spec: knows({ charge: 1 }, stats({ agi: 40 })) },
        { team: "players", at: [-3, 1], spec: stats({ agi: 30 }) },
        { team: "monsters", at: [1, 0], spec: stats({ agi: 1 }) },
      ]),
      "p1",
    ).state;
    lay(state, [-1, 0], "charged-ground");
    const { state: after, events } = act(state, {
      type: "skill",
      skill: "charge",
      target: at(1, 0),
    });
    expect(after.units.p1!.position).toEqual(at(-1, 0));
    expect(eventsOf(events, "attacked")).toEqual([]);
    // The skill is spent all the same, and the turn passes to the next unit.
    expect(after.units.p1!.cooldowns.charge).toBeGreaterThan(0);
    expect(after.turn?.unit).toBe("p2");
  });

  it("a status the ground gives at the start of a turn lasts for that turn", () => {
    // Ice that also slows whoever starts a turn on it (not how the shipped ice works).
    const c = contentWith((d) => {
      d.terrains.find((t) => t.id === "frozen-ground")!.rules = [
        { type: "status", on: ["turnStart"], status: "slow", turns: 1, potency: 1 },
      ];
    });
    let state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: stats({ agi: 40 }) },
          { team: "monsters", at: [4, 0], spec: stats({ agi: 1 }) },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    lay(state, [0, 0], "frozen-ground", { moveCost: 2 });
    const movement = state.units.p1!.movement;

    state = nextTurnOf(state, "p1", c).state;
    expect(state.turn?.movementLeft).toBe(movement - 1);
    // It walks off the ice: next turn it is back to normal.
    state = act(state, { type: "move", to: at(-1, 0) }, c).state;
    state = nextTurnOf(state, "p1", c).state;
    expect(state.units.p1!.statuses).toEqual([]);
    expect(state.turn?.movementLeft).toBe(movement);
  });

  it("two terrains can react into a third", () => {
    // Fire on charged ground gives frozen ground: nonsense, but it shows the rule.
    const c = contentWith((d) => {
      d.terrains.find((t) => t.id === "burning-ground")!.reactions = [
        { with: "charged-ground", becomes: "frozen-ground" },
      ];
    });
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: knows({ firebolt: 1 }, stats({ agi: 40 })) },
          { team: "monsters", at: [2, 0], spec: stats({ agi: 1, con: 50 }) },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    lay(state, [2, 0], "charged-ground");
    const bolt = act(state, { type: "skill", skill: "firebolt", target: at(2, 0) }, c);
    expect(eventsOf(bolt.events, "terrainChanged")).toEqual([
      { type: "terrainChanged", hex: at(2, 0), terrain: "frozen-ground" },
    ]);
    expect(bolt.state.arena.terrain["2,0"]).toMatchObject({
      terrain: "frozen-ground",
      moveCost: 2,
    });
  });
});
