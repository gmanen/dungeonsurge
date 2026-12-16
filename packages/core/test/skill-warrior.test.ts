import { describe, expect, it } from "vitest";
import { attackTargets, skillTargets } from "../src/index.ts";
import {
  act,
  at,
  damageTo,
  eventsOf,
  knows,
  missContent,
  nextTurnOf,
  refusal,
  spec,
  startFight,
  stats,
  strong,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

// A plain hit from a `strong` unit deals 10.

describe("Swipe", () => {
  const fight = (level: number) =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ swipe: level }, strong) },
        { team: "monsters", at: [1, 0], spec: tough }, // m1: the target
        { team: "monsters", at: [2, 0], spec: tough }, // m2: next to m1
        { team: "monsters", at: [1, -1], spec: tough }, // m3: next to m1
        { team: "monsters", at: [3, 0], spec: tough }, // m4: too far
      ]),
      "p1",
    ).state;

  it("hits its target in full and spreads half the damage to the enemies next to it", () => {
    const { events } = act(fight(1), { type: "skill", skill: "swipe", target: at(1, 0) });
    expect(damageTo(events, "m1")).toEqual([10]);
    expect(damageTo(events, "m2")).toEqual([5]);
    expect(damageTo(events, "m3")).toEqual([5]);
    expect(damageTo(events, "m4")).toEqual([]);
  });

  it("hits harder with each level", () => {
    const { events } = act(fight(3), { type: "skill", skill: "swipe", target: at(1, 0) });
    expect(damageTo(events, "m1")).toEqual([12]); // x1.2
    expect(damageTo(events, "m2")).toEqual([6]);
  });

  it("spreads nothing when the main hit misses", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: knows({ swipe: 1 }) },
          { team: "monsters", at: [1, 0] },
          { team: "monsters", at: [2, 0] },
        ],
        { content: missContent },
      ),
      "p1",
      missContent,
    ).state;
    const { events } = act(state, { type: "skill", skill: "swipe", target: at(1, 0) }, missContent);
    expect(eventsOf(events, "attacked")).toEqual([
      { type: "attacked", unit: "p1", target: "m1", hit: false, crit: false },
    ]);
    expect(eventsOf(events, "damaged")).toEqual([]);
  });
});

describe("Cleave (Swipe evolved, D7 and D10)", () => {
  const fight = (skills: Record<string, number>) =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows(skills, { ...strong, loadout: ["cleave"] }) },
        { team: "monsters", at: [1, 0], spec: tough }, // m1: the target
        { team: "monsters", at: [2, 0], spec: tough }, // m2: next to m1, 2 hexes from the Knight
        { team: "monsters", at: [1, -1], spec: tough }, // m3: next to m1 and to the Knight
        { team: "monsters", at: [2, -1], spec: tough }, // m4: next to m1, 2 hexes from the Knight
      ]),
      "p1",
    ).state;

  it("hits the first target in full, then a second and a third adjacent enemy for half, and no fourth", () => {
    const { events } = act(fight({ swipe: 1, cleave: 1 }), {
      type: "skill",
      skill: "cleave",
      target: at(1, 0),
    });
    expect(damageTo(events, "m1")).toEqual([10]);
    // Nearest to the Knight first: m3, then m2.
    expect(damageTo(events, "m3")).toEqual([5]);
    expect(damageTo(events, "m2")).toEqual([5]);
    expect(damageTo(events, "m4")).toEqual([]);
    expect(eventsOf(events, "attacked").map((e) => e.target)).toEqual(["m1", "m3", "m2"]);
  });

  it("keeps growing with Swipe levels on the first hit and with Cleave levels on the share", () => {
    const { events } = act(fight({ swipe: 5, cleave: 3 }), {
      type: "skill",
      skill: "cleave",
      target: at(1, 0),
    });
    expect(damageTo(events, "m1")).toEqual([14]); // Swipe 5: x1.4
    expect(damageTo(events, "m3")).toEqual([8]); // Cleave 3: 60% of 14 = 8.4
  });
});

describe("Charge", () => {
  it("runs in a straight line to an enemy and strikes it", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-3, 0], spec: knows({ charge: 1 }, strong) },
        { team: "monsters", at: [1, 0], spec: tough },
      ]),
      "p1",
    ).state;
    const movementBefore = state.turn!.movementLeft;
    const { state: after, events } = act(state, {
      type: "skill",
      skill: "charge",
      target: at(1, 0),
    });

    expect(eventsOf(events, "moved")[0]?.path).toEqual([at(-3, 0), at(-2, 0), at(-1, 0), at(0, 0)]);
    expect(after.units.p1!.position).toEqual(at(0, 0));
    expect(damageTo(events, "m1")).toEqual([8]); // x0.8
    // The run is part of the skill: it costs the skill's action points, not the turn's movement.
    expect(after.turn).toMatchObject({ movementLeft: movementBefore, actionPoints: 6 - 3 });
  });

  it("turns each hex run into momentum, spent at once on the strike", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-3, 0], spec: knows({ charge: 1, momentum: 1 }, strong) },
        { team: "monsters", at: [1, 0], spec: tough },
      ]),
      "p1",
    ).state;
    const { state: after, events } = act(state, {
      type: "skill",
      skill: "charge",
      target: at(1, 0),
    });
    expect(eventsOf(events, "resourceChanged").map((e) => e.value)).toEqual([3, 0]);
    expect(damageTo(events, "m1")).toEqual([10]); // 10 x 0.8 x (1 + 3 x 10%) = 10.4
    expect(after.units.p1!.resources.momentum).toBe(0);
  });

  it("needs a clear line: it cannot go through another unit", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [-3, 0], spec: knows({ charge: 1 }) },
        { team: "monsters", at: [1, 0] },
        { team: "monsters", at: [-1, 0] }, // m2 stands in the way of m1
      ]),
      "p1",
    ).state;
    expect(skillTargets(sureContent, state, "charge")).toEqual([at(-1, 0)]);
    expect(refusal(state, { type: "skill", skill: "charge", target: at(1, 0) })).toMatch(
      /cannot target/,
    );
  });

  it("strikes without moving when the enemy is already adjacent", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows({ charge: 1 }, strong) },
        { team: "monsters", at: [1, 0], spec: tough },
      ]),
      "p1",
    ).state;
    const { events } = act(state, { type: "skill", skill: "charge", target: at(1, 0) });
    expect(eventsOf(events, "moved")).toEqual([]);
    expect(damageTo(events, "m1")).toEqual([8]);
  });
});

describe("Momentum (Warrior signature)", () => {
  const fight = (skills: Record<string, number>) =>
    turnOf(
      startFight([
        { team: "players", at: [-2, 0], spec: knows(skills, strong) },
        { team: "monsters", at: [1, 0], spec: tough },
      ]),
      "p1",
    ).state;

  it("builds by 1 for each hex walked and makes the next weapon hit 10% stronger per point", () => {
    let state = fight({ momentum: 1 });
    expect(state.units.p1!.resources).toEqual({ momentum: 0 });

    const walk = act(state, { type: "move", to: at(0, 0) });
    expect(eventsOf(walk.events, "resourceChanged")).toEqual([
      { type: "resourceChanged", unit: "p1", resource: "momentum", value: 2 },
    ]);

    const hit = act(walk.state, { type: "attack", target: "m1" });
    expect(damageTo(hit.events, "m1")).toEqual([12]); // 10 x 1.2
    expect(hit.state.units.p1!.resources.momentum).toBe(0);

    // The momentum is gone: the next hit is a plain one.
    state = nextTurnOf(hit.state, "p1").state;
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([10]);
  });

  it("is kept between turns and never goes above its cap", () => {
    let state = fight({ momentum: 1 });
    const cap = sureContent.skills.find((s) => s.id === "momentum")!.attributes.max!.base;
    state = act(state, { type: "move", to: at(-5, 0) }).state; // 3 hexes
    expect(state.units.p1!.resources.momentum).toBe(3);
    state = nextTurnOf(state, "p1").state;
    state = act(state, { type: "move", to: at(-2, 0) }).state; // 3 more
    expect(state.units.p1!.resources.momentum).toBe(cap);
    expect(cap).toBe(4);
  });

  it("is not gained by a unit that is not a Warrior", () => {
    const { state, events } = act(fight({}), { type: "move", to: at(0, 0) });
    expect(eventsOf(events, "resourceChanged")).toEqual([]);
    expect(state.units.p1!.resources).toEqual({});
  });

  it("is kept when the strike misses", () => {
    let state = turnOf(
      startFight(
        [
          { team: "players", at: [-2, 0], spec: knows({ momentum: 1 }) },
          { team: "monsters", at: [1, 0] },
        ],
        { content: missContent },
      ),
      "p1",
      missContent,
    ).state;
    state = act(state, { type: "move", to: at(0, 0) }, missContent).state;
    state = act(state, { type: "attack", target: "m1" }, missContent).state;
    expect(state.units.p1!.resources.momentum).toBe(2);
  });
});

describe("Toughness", () => {
  it("adds max HP when the fight starts, more with each level", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "players", at: [0, 1], spec: knows({ toughness: 1 }) },
      { team: "players", at: [0, 2], spec: knows({ toughness: 3 }) },
      { team: "monsters", at: [3, 0] },
    ]);
    const plain = state.units.p1!.maxHp;
    expect(state.units.p2!.maxHp).toBe(plain + 5);
    expect(state.units.p3!.maxHp).toBe(plain + 15);
    expect(state.units.p3!.hp).toBe(plain + 15);
  });
});

describe("Provoke", () => {
  const fight = () =>
    act(
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: knows({ provoke: 1 }, tough) }, // p1: the Warrior
          { team: "players", at: [0, 1], spec: tough }, // p2: an ally
          { team: "monsters", at: [1, 0], spec: tough }, // m1: next to both
          { team: "monsters", at: [3, 0], spec: { ...tough, attack: spec().attack } }, // m2: 3 hexes away
        ]),
        "p1",
      ).state,
      { type: "skill", skill: "provoke", target: at(0, 0) },
    );

  it("forces enemies within 2 hexes to attack the Warrior on their next turn", () => {
    const provoked = fight();
    expect(eventsOf(provoked.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "taunted", turns: 1, potency: 1 },
    ]);

    let state = turnOf(provoked.state, "m1").state;
    expect(attackTargets(state)).toEqual(["p1"]);
    expect(refusal(state, { type: "attack", target: "p2" })).toMatch(/provoked.*only attack/);

    // One turn later the monster chooses freely again.
    state = nextTurnOf(state, "m1").state;
    expect(attackTargets(state).sort()).toEqual(["p1", "p2"]);
  });

  it("no longer binds an enemy once the Warrior is down", () => {
    const state = turnOf(fight().state, "m1").state;
    state.units.p1!.downed = true;
    expect(attackTargets(state)).toEqual(["p2"]);
  });
});

describe("Guard (Knight reaction)", () => {
  // Each round: m1, m2, then the Knight, then its ally.
  const fight = (knight: Record<string, number>) =>
    startFight([
      { team: "players", at: [0, 0], spec: knows(knight, stats({ str: 8, con: 50, agi: 20 })) },
      { team: "players", at: [0, 1], spec: stats({ con: 50, agi: 10 }) }, // p2: next to the Knight
      { team: "monsters", at: [1, 0], spec: stats({ str: 8, con: 50, agi: 40 }) }, // m1: next to both
      { team: "monsters", at: [1, 1], spec: stats({ str: 8, con: 50, agi: 30 }) }, // m2: next to p2 only
    ]);

  it("takes half of a blow aimed at an adjacent ally and strikes back", () => {
    const state = turnOf(fight({ guard: 1 }), "m1").state;
    const { events } = act(state, { type: "attack", target: "p2" });

    expect(eventsOf(events, "reacted")).toEqual([{ type: "reacted", unit: "p1", skill: "guard" }]);
    expect(damageTo(events, "p2")).toEqual([5]);
    expect(damageTo(events, "p1")).toEqual([5]);
    // The counter: 40% of the Knight's 10.
    expect(eventsOf(events, "attacked")[1]).toMatchObject({ unit: "p1", target: "m1" });
    expect(damageTo(events, "m1")).toEqual([4]);
  });

  it("works once per round", () => {
    let state = turnOf(fight({ guard: 1 }), "m1").state;
    state = act(state, { type: "attack", target: "p2" }).state;
    state = turnOf(state, "m2").state;
    const second = act(state, { type: "attack", target: "p2" });
    expect(eventsOf(second.events, "reacted")).toEqual([]);
    expect(damageTo(second.events, "p2")).toEqual([10]);

    // Ready again after the Knight's own turn.
    state = turnOf(nextTurnOf(second.state, "p1").state, "m1").state;
    expect(eventsOf(act(state, { type: "attack", target: "p2" }).events, "reacted")).toHaveLength(
      1,
    );
  });

  it("the counter can be blocked by the attacker's own shield", () => {
    const state = turnOf(fight({ guard: 1 }), "m1").state;
    state.units.m1!.skills["shield-block"] = 1;
    const { events } = act(state, { type: "attack", target: "p2" });
    expect(eventsOf(events, "reacted").map((e) => `${e.unit} ${e.skill}`)).toEqual([
      "p1 guard",
      "m1 shield-block",
    ]);
    expect(damageTo(events, "m1")).toEqual([2]); // half of the counter's 4
  });

  it("does not counter an attacker out of the Knight's reach", () => {
    // m2 is next to p2 but two hexes from the Knight.
    const state = turnOf(fight({ guard: 1 }), "m2").state;
    const { events } = act(state, { type: "attack", target: "p2" });
    expect(eventsOf(events, "reacted")).toHaveLength(1);
    expect(damageTo(events, "p1")).toEqual([5]);
    expect(eventsOf(events, "attacked")).toHaveLength(1);
  });
});

describe("Guard Zone (Knight signature)", () => {
  it("makes allies next to the Knight take 15% less damage from weapon strikes", () => {
    const fight = (knight: Record<string, number>) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: knows(knight, tough) },
          { team: "players", at: [0, 1], spec: tough }, // next to the Knight
          { team: "players", at: [2, 1], spec: tough }, // not next to the Knight
          {
            team: "monsters",
            at: [1, 1],
            spec: {
              stats: { ...spec().stats, str: 12 },
              attack: { range: 1, damage: 14, stat: "str" },
            },
          }, // hits for 20
        ]),
        "m1",
      ).state;

    const zone = fight({ "guard-zone": 1 });
    expect(damageTo(act(zone, { type: "attack", target: "p2" }).events, "p2")).toEqual([17]);
    expect(damageTo(act(zone, { type: "attack", target: "p3" }).events, "p3")).toEqual([20]);
    expect(damageTo(act(fight({}), { type: "attack", target: "p2" }).events, "p2")).toEqual([20]);
  });
});

describe("Shield Block", () => {
  // The defender stands at the centre looking east, towards m1. Each round: m1, m2, m3, then the defender.
  const fight = () =>
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: knows({ "shield-block": 1 }, stats({ con: 50, agi: 10 })),
      },
      { team: "monsters", at: [1, 0], spec: stats({ str: 8, agi: 40 }) }, // m1: in front
      { team: "monsters", at: [1, -1], spec: stats({ str: 8, agi: 30 }) }, // m2: in front too
      { team: "monsters", at: [-1, 0], spec: stats({ str: 8, agi: 20 }) }, // m3: behind
    ]);

  it("blocks half of a hit from the front, once per round", () => {
    let state = turnOf(fight(), "m1").state;
    expect(state.units.p1!.facing).toBe(0);
    const first = act(state, { type: "attack", target: "p1" });
    expect(eventsOf(first.events, "reacted")).toEqual([
      { type: "reacted", unit: "p1", skill: "shield-block" },
    ]);
    expect(damageTo(first.events, "p1")).toEqual([5]);

    state = turnOf(first.state, "m2").state;
    const second = act(state, { type: "attack", target: "p1" });
    expect(eventsOf(second.events, "reacted")).toEqual([]);
    expect(damageTo(second.events, "p1")).toEqual([10]);

    // After the defender's own turn the shield is up again.
    state = turnOf(nextTurnOf(second.state, "p1").state, "m1").state;
    expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([5]);
  });

  it("does not block a hit from behind", () => {
    const state = turnOf(fight(), "m3").state;
    const { events } = act(state, { type: "attack", target: "p1" });
    expect(eventsOf(events, "reacted")).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
  });
});
