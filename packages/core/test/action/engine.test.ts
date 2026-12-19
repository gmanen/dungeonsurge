import { describe, expect, test } from "vitest";
import {
  encounterSetup,
  hexToWorld,
  partyBuilds,
  runActionFight,
  stepAction,
  walkWay,
  worldToHex,
  type ActionState,
} from "../../src/index.ts";
import { at, content, knows, missContent, stats, sureContent, tough } from "../helpers.ts";
import { actionFight, ofType, once, play, TEST_ACTION_RULES, withActionRules } from "./helpers.ts";

const east = { x: 1, y: 0 };
const west = { x: -1, y: 0 };

/** Brakk, the player's character, and a monster to face him. */
const brakk = (extra = {}) => ({ name: "Brakk", role: "leader" as const, ...extra });
const grik = (extra = {}) => ({ name: "Grik", kind: "monster" as const, ...extra });

describe("time", () => {
  test("action points refill a turn's worth every 3 seconds and stop at the cap", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, 0], spec: grik() },
    ]);
    expect(state.bodies.p1!.ap).toBe(6); // a fight starts with a full bar
    state.bodies.p1!.ap = 0;
    state = play(state, 1.5).state;
    expect(state.bodies.p1!.ap).toBeCloseTo(3);
    state = play(state, 1.5).state;
    expect(state.bodies.p1!.ap).toBeCloseTo(6);
    state = play(state, 3).state;
    expect(state.bodies.p1!.ap).toBe(6);
  });

  test("a stunned unit's bar does not refill", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, 0], spec: grik() },
    ]);
    state.bodies.p1!.ap = 0;
    state.combat.units.p1!.statuses.push({
      status: "stunned",
      turnsLeft: 1,
      potency: 0,
      flags: ["stun"],
    });
    state = play(state, 2.9).state;
    expect(state.bodies.p1!.ap).toBe(0);
  });

  test("a 2-turn cooldown lasts 6 seconds", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk(knows({ swipe: 1 }, tough)) },
      { team: "monsters", at: [1, 0], spec: grik(tough) },
    ]);
    const swipe = { act: { type: "skill" as const, skill: "swipe", target: at(1, 0) } };
    const first = once(state, swipe);
    state = play(first.state, 1).state; // it lands
    const landed = first.state.bodies.p1!.cast!.resolvesAt;
    expect(state.combat.units.p1!.cooldowns.swipe).toBeGreaterThan(0);

    state = play(state, landed + 5.9 - state.time - 0.05).state;
    const early = once(state, swipe);
    expect(ofType(early.events, "refused")[0]?.error).toBe("Swipe is ready in 0.1 s.");
    state = play(early.state, 0.1).state;
    const ready = once(state, swipe);
    expect(ofType(ready.events, "castStarted")).toHaveLength(1);
  });

  test("a status a unit gives itself lasts its turns, in seconds", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: { ...brakk(), ...knows({ hide: 2 }) } },
      { team: "monsters", at: [4, 0], spec: grik() },
    ]);
    const { events } = play(state, 8, (s) =>
      s.time < 0.01 ? { act: { type: "skill", skill: "hide", target: at(0, 0) } } : {},
    );
    const hidden = ofType(events, "statusApplied").find((e) => e.status === "hidden");
    const gone = events.find((e) => e.type === "statusExpired" && e.status === "hidden");
    expect(hidden?.turns).toBe(2);
    const applied = events.find((e) => e.type === "statusApplied")!.time;
    expect(gone!.time - applied).toBeCloseTo(6, 1);
    void state;
  });

  test("burning ground deals its damage every 3 seconds to who stands on it", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk(tough) },
      { team: "monsters", at: [4, 0], spec: grik() },
    ]);
    state.combat.arena.terrain["0,0"] = { terrain: "burning-ground", turnsLeft: 10, potency: 4 };
    const { events } = play(state, 9);
    const burns = ofType(events, "damaged").filter((e) => e.unit === "p1") as Array<
      (typeof events)[number]
    >;
    expect(burns).toHaveLength(3);
    expect(burns[1]!.time - burns[0]!.time).toBeCloseTo(3);
    expect(burns[2]!.time - burns[1]!.time).toBeCloseTo(3);
  });

  test("temporary terrain fades after its turns, in seconds", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, 0], spec: grik() },
    ]);
    state.combat.arena.terrain["2,-2"] = { terrain: "frozen-ground", turnsLeft: 2, potency: 0 };
    state = play(state, 5.9).state;
    expect(state.combat.arena.terrain["2,-2"]).toBeDefined();
    const { state: after, events } = play(state, 0.15);
    expect(after.combat.arena.terrain["2,-2"]).toBeUndefined();
    expect(ofType(events, "terrainChanged")).toEqual([
      expect.objectContaining({ hex: at(2, -2), terrain: null }),
    ]);
  });

  test("the action engine never starts turns or rounds", () => {
    const setup = encounterSetup(content, {
      encounter: "goblin-camp",
      party: partyBuilds(content, "starter"),
      seed: 2,
    });
    const { events } = runActionFight(content, setup, { maxSeconds: 20 });
    const kinds = new Set(events.map((e) => e.type));
    expect(kinds.has("turnStarted") || kinds.has("roundStarted") || kinds.has("turnEnded")).toBe(
      false,
    );
  });
});

describe("space", () => {
  test("a unit walks 2.4 hexes per second with 3 movement", () => {
    let state = actionFight([
      { team: "players", at: [-4, 0], spec: brakk(stats({ agi: 0 })) },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    expect(state.combat.units.p1!.movement).toBe(3);
    const start = state.bodies.p1!.pos.x;
    state = play(state, 1, { move: east }).state;
    expect(state.bodies.p1!.pos.x - start).toBeCloseTo(2.4);
    // Unit.position is always the hex its body is in.
    expect(state.combat.units.p1!.position).toEqual(worldToHex(state.bodies.p1!.pos));
    expect(state.combat.units.p1!.position).toEqual(at(-2, 0));
  });

  test("two units cannot stand on one hex", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [2, 0], spec: grik() },
    ]);
    state = play(state, 2, { move: east }).state;
    expect(state.combat.units.p1!.position).toEqual(at(1, 0));
    expect(worldToHex(state.bodies.p1!.pos)).toEqual(at(1, 0));
  });

  /** Walls on both sides of row r = 0: a corridor one hex wide. */
  const corridor = (): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let q = -5; q <= 5; q++) out.push([q, -1], [q + 1, -1], [q, 1], [q - 1, 1]);
    return out;
  };

  test("allies walk past each other in a corridor one hex wide", () => {
    let state = actionFight(
      [
        { team: "players", at: [-2, 0], spec: brakk() },
        { team: "players", at: [-1, 0], spec: brakk() },
        { team: "monsters", at: [4, 0], spec: grik() },
      ],
      { blocked: corridor() },
    );
    const run = play(state, 1.5, { move: east });
    state = run.state;
    // The character got past its ally, who stepped back into the hex it left.
    expect(state.combat.units.p1!.position.q).toBeGreaterThan(0);
    expect(state.combat.units.p2!.position).toEqual(at(-2, 0));
    expect(ofType(run.events, "moved").some((e) => e.unit === "p2")).toBe(true);
  });

  test("allies never end up on the same hex while walking past each other", () => {
    let state = actionFight(
      [
        { team: "players", at: [-2, 0], spec: brakk() },
        { team: "players", at: [-1, 0], spec: brakk() },
        { team: "monsters", at: [4, 0], spec: grik() },
      ],
      { blocked: corridor() },
    );
    for (let i = 0; i < 20; i++) {
      state = once(state, { move: east }).state;
      const { p1, p2 } = state.combat.units;
      expect(p1!.position).not.toEqual(p2!.position);
      expect(worldToHex(state.bodies.p2!.pos)).toEqual(p2!.position);
    }
  });

  test("an enemy still blocks the corridor", () => {
    let state = actionFight(
      [
        { team: "players", at: [-2, 0], spec: brakk() },
        { team: "monsters", at: [0, 0], spec: grik() },
      ],
      { blocked: corridor() },
    );
    state = play(state, 2, { move: east }).state;
    expect(state.combat.units.p1!.position).toEqual(at(-1, 0));
  });

  test("an order to walk somewhere goes through allies, not round them", () => {
    let state = actionFight(
      [
        { team: "players", at: [-2, 0], spec: brakk() },
        { team: "players", at: [-1, 0], spec: brakk() },
        { team: "monsters", at: [4, 0], spec: grik() },
      ],
      { blocked: corridor() },
    );
    const way = walkWay(state.combat, state.combat.units.p1!, state.bodies.p1!, at(2, 0));
    expect(way).not.toBeNull();
    expect(way!.x).toBeGreaterThan(0);
  });

  test("walls and the edge of the arena stop a walker", () => {
    let state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [-3, 3], spec: grik() },
      ],
      { blocked: [[2, 0]], radius: 3 },
    );
    state = play(state, 2, { move: east }).state;
    expect(state.combat.units.p1!.position).toEqual(at(1, 0));
  });

  test("a rooted unit does not walk", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    state.combat.units.p1!.statuses.push({
      status: "rooted",
      turnsLeft: 1,
      potency: 0,
      flags: ["root"],
    });
    state = play(state, 1, { move: east }).state;
    expect(state.bodies.p1!.pos).toEqual(hexToWorld(at(0, 0)));
  });

  test("momentum builds per hex walked", () => {
    let state = actionFight([
      { team: "players", at: [-4, 0], spec: brakk(knows({ momentum: 1 }, stats({ agi: 0 }))) },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    state = play(state, 1.2, { move: east }).state;
    expect(state.combat.units.p1!.position).toEqual(at(-1, 0));
    expect(state.combat.units.p1!.resources.momentum).toBe(3);
  });

  test("a walk onto burning ground burns the walker", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk(tough) },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    state.combat.arena.terrain["1,0"] = { terrain: "burning-ground", turnsLeft: 5, potency: 4 };
    const { events } = play(state, 0.4, { move: east });
    expect(ofType(events, "damaged").filter((e) => e.unit === "p1")).toHaveLength(1);
  });

  test("the player's character faces the mouse, so the hex rules see where it looks", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    // West is direction 3 of HEX_DIRECTIONS.
    state = once(state, { aim: { x: -5, y: 0 } }).state;
    expect(state.combat.units.p1!.facing).toBe(3);
    state = once(state, { aim: hexToWorld(at(0, 1)) }).state;
    expect(state.combat.units.p1!.facing).toBe(5);
  });
});

describe("blows", () => {
  test("an attack lands after its windup, without a hit roll", () => {
    let state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [1, 0], spec: grik(tough) },
      ],
      { content: missContent },
    );
    const start = once(state, { act: { type: "attack", target: "m1" } }, { content: missContent });
    const cast = ofType(start.events, "castStarted")[0]!.cast;
    // 0.1 s + 0.05 s per action point, 3 points for an attack.
    expect(cast.resolvesAt - cast.startedAt).toBeCloseTo(0.25);
    expect(start.state.bodies.p1!.ap).toBe(3); // the points go at once
    const { events } = play(start.state, 0.5, {}, { content: missContent });
    expect(ofType(events, "attacked")).toEqual([
      expect.objectContaining({ unit: "p1", target: "m1", hit: true }),
    ]);
    const landed = events.find((e) => e.type === "attacked")!.time;
    expect(landed).toBeCloseTo(cast.resolvesAt);
    void state;
  });

  test("a monster's blow takes twice as long to land (0.5 s for a 3-point attack)", () => {
    const state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [1, 0], spec: grik() },
    ]);
    const { events } = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" });
    const cast = ofType(events, "castStarted")[0]!.cast;
    expect(cast.resolvesAt - cast.startedAt).toBeCloseTo(0.5);
  });

  test("a monster's blow misses if its target steps out of reach before it lands", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [1, 0], spec: grik() },
    ]);
    state = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" }).state;
    const { state: after, events } = play(state, 1, { move: west });
    expect(ofType(events, "whiffed")).toEqual([
      expect.objectContaining({
        unit: "m1",
        reason: "Grik's swing misses: Brakk got out of reach.",
      }),
    ]);
    expect(ofType(events, "attacked")).toHaveLength(0);
    // The action points are spent anyway.
    expect(after.bodies.m1!.ap).toBeLessThan(6);
  });

  test("an aimed blow follows its target while it stays in reach", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk(tough) },
      {
        team: "monsters",
        at: [1, 0],
        spec: grik({ attack: { range: 3, damage: 6, stat: "str" } }),
      },
    ]);
    state = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" }).state;
    const { events } = play(state, 1, { move: west });
    expect(ofType(events, "attacked")).toEqual([
      expect.objectContaining({ unit: "m1", target: "p1", hit: true }),
    ]);
  });

  test("a dodging character is not hit by an aimed blow", () => {
    // A wall behind Brakk: his dodge carries him nowhere, but he still dodges.
    let state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [1, 0], spec: grik() },
      ],
      { blocked: [[-1, 0]] },
    );
    state = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" }).state;
    state = play(state, 0.35).state;
    const dodge = once(state, { act: { type: "dodge", direction: west } });
    expect(ofType(dodge.events, "dodged")).toHaveLength(1);
    const { state: after, events } = play(dodge.state, 0.5);
    expect(ofType(events, "whiffed")[0]?.reason).toBe("Grik's swing misses: Brakk dodged.");
    expect(after.combat.units.p1!.hp).toBe(after.combat.units.p1!.maxHp);
  });

  test("a dodge dashes two hexes and has a cooldown", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [4, -4], spec: grik() },
    ]);
    state = once(state, { act: { type: "dodge", direction: west } }).state;
    state = play(state, 0.5).state;
    expect(state.combat.units.p1!.position).toEqual(at(-2, 0));
    const again = once(state, { act: { type: "dodge" } });
    expect(ofType(again.events, "refused")[0]?.error).toMatch(
      /^Brakk can dodge again in 1\.\d s\.$/,
    );
  });

  test("a ground skill hits whoever stands in its area when it lands", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk(knows({ "spark-line": 1 })) },
      { team: "monsters", at: [2, -1], spec: grik(tough) },
    ]);
    const start = once(state, { act: { type: "skill", skill: "spark-line", target: at(4, 0) } });
    const cast = ofType(start.events, "castStarted")[0]!.cast;
    expect(cast.area).toContainEqual(at(2, 0));
    expect(cast.area).not.toContainEqual(at(2, -1));
    // Grik steps into the line before it lands. (0, 1) is direction 5, down-right on screen.
    const { state: after, events } = play(
      start.state,
      0.5,
      { move: { x: 0, y: 1 } },
      { controls: "m1" },
    );
    expect(after.combat.units.m1!.position).toEqual(at(2, 0));
    expect(ofType(events, "damaged").filter((e) => e.unit === "m1")).not.toHaveLength(0);
    void state;
  });

  test("a payoff refund comes back into the bar", () => {
    const backstab = (marked: boolean): number => {
      const state = actionFight([
        { team: "players", at: [0, 0], spec: brakk(knows({ backstab: 1 })) },
        { team: "monsters", at: [1, 0], spec: grik(tough) },
      ]);
      if (marked) {
        state.combat.units.m1!.statuses.push({ status: "marked", turnsLeft: 5, potency: 1 });
      }
      const go = { act: { type: "skill" as const, skill: "backstab", target: at(1, 0) } };
      const { state: after, events } = play(state, 0.3, (s) => (s.time < 0.01 ? go : {}));
      expect(ofType(events, "skillUsed")).toHaveLength(1);
      return after.bodies.p1!.ap;
    };
    expect(backstab(true) - backstab(false)).toBeCloseTo(1);
  });

  test("a blow is cancelled when its caster is stunned", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [1, 0], spec: grik() },
    ]);
    state = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" }).state;
    state.combat.units.m1!.statuses.push({
      status: "stunned",
      turnsLeft: 1,
      potency: 0,
      flags: ["stun"],
    });
    const { state: after, events } = play(state, 1);
    expect(ofType(events, "castCancelled")).toHaveLength(1);
    expect(ofType(events, "attacked")).toHaveLength(0);
    expect(after.bodies.m1!.cast).toBeNull();
  });

  test("a refused blow says why in a sentence", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [3, 0], spec: grik() },
    ]);
    const far = once(state, { act: { type: "attack", target: "m1" } });
    expect(ofType(far.events, "refused")[0]?.error).toBe("Grik is out of reach.");
    state.bodies.p1!.ap = 1;
    state.combat.units.m1!.position = at(1, 0);
    state.bodies.m1!.pos = hexToWorld(at(1, 0));
    const poor = once(state, { act: { type: "attack", target: "m1" } });
    expect(ofType(poor.events, "refused")[0]?.error).toBe(
      "Brakk needs 3 action points to attack and has 1 left.",
    );
  });

  test("one blow at a time", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [1, 0], spec: grik(tough) },
    ]);
    state = once(state, { act: { type: "attack", target: "m1" } }).state;
    const second = once(state, { act: { type: "attack", target: "m1" } });
    expect(ofType(second.events, "refused")[0]?.error).toBe("Brakk is already winding up a blow.");
  });

  test("the player's character aiming at an enemy makes it the companions' focus", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "players", at: [-1, 0], spec: { name: "Tam", role: "companion" } },
      { team: "monsters", at: [1, 0], spec: grik(tough) },
    ]);
    state = once(state, { act: { type: "attack", target: "m1" } }).state;
    expect(state.combat.focus).toBe("m1");
  });
});

describe("the fight", () => {
  test("the fight is lost when the leader is downed", () => {
    let state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "players", at: [-2, 0], spec: { name: "Tam", role: "companion", ...tough } },
      { team: "monsters", at: [1, 0], spec: grik(stats({ str: 50 })) },
    ]);
    state.combat.units.p1!.hp = 1;
    state = once(state, { act: { type: "attack", target: "p1" } }, { controls: "m1" }).state;
    const { state: after, events } = play(state, 1);
    expect(ofType(events, "combatEnded")).toEqual([
      { type: "combatEnded", winner: "monsters", time: expect.any(Number) },
    ]);
    expect(after.combat.winner).toBe("monsters");
    // A finished fight does not change any more.
    expect(stepAction(sureContent, after, { move: east })).toEqual({ state: after, events: [] });
  });

  test("a paused fight does not change", () => {
    const state: ActionState = {
      ...actionFight([
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [1, 0], spec: grik() },
      ]),
      paused: true,
    };
    expect(stepAction(sureContent, state, { move: east })).toEqual({ state, events: [] });
  });

  test("a step does not change the state it is given", () => {
    const state = actionFight([
      { team: "players", at: [0, 0], spec: brakk() },
      { team: "monsters", at: [1, 0], spec: grik() },
    ]);
    const before = JSON.stringify(state);
    stepAction(sureContent, state, { move: east, act: { type: "attack", target: "m1" } });
    expect(JSON.stringify(state)).toBe(before);
  });

  test("the same seed and inputs give the same fight", () => {
    const setup = encounterSetup(content, {
      encounter: "goblin-camp",
      party: partyBuilds(content, "starter"),
      seed: 7,
    });
    const a = runActionFight(content, setup, { maxSeconds: 60 });
    const b = runActionFight(content, setup, { maxSeconds: 60 });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.events.length).toBeGreaterThan(0);
  });

  test("a whole fight with everyone on the AI comes to an end", () => {
    const setup = encounterSetup(content, {
      encounter: "rat-cellar",
      party: partyBuilds(content, "starter"),
      seed: 1,
    });
    const { state } = runActionFight(content, setup, { maxSeconds: 300 });
    expect(state.combat.winner).not.toBeNull();
    // Bodies always stand in their unit's hex, and no two standing units share one.
    const standing = Object.values(state.combat.units).filter((u) => !u.downed);
    for (const u of standing) {
      expect(worldToHex(state.bodies[u.id]!.pos)).toEqual(u.position);
    }
    const keys = standing.map((u) => `${u.position.q},${u.position.r}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("area skills show their pattern before they go off", () => {
  const withArea = withActionRules({ windup: { ...TEST_ACTION_RULES.windup, area: 1 } });

  test("a skill over several hexes takes `windup.area` seconds longer to land", () => {
    const state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [1, 0], spec: grik(knows({ "ground-slam": 1 })) },
      ],
      { content: withArea },
    );
    const start = once(
      state,
      { act: { type: "skill", skill: "ground-slam", target: at(0, 0) } },
      { controls: "m1", content: withArea },
    );
    const cast = ofType(start.events, "castStarted")[0]!.cast;
    // (0.1 + 0.05 x 4 AP + 1) x 2 for a monster
    expect(cast.resolvesAt - cast.startedAt).toBeCloseTo(2.6);
  });

  test("it goes off on the pattern shown, whoever stands there: stepping out avoids it", () => {
    const run = (stepOut: boolean) => {
      const state = actionFight(
        [
          { team: "players", at: [0, 0], spec: brakk(tough) },
          { team: "monsters", at: [1, 0], spec: grik(knows({ "ground-slam": 1 })) },
        ],
        { content: withArea },
      );
      const start = once(
        state,
        { act: { type: "skill", skill: "ground-slam", target: at(0, 0) } },
        { controls: "m1", content: withArea },
      );
      const cast = ofType(start.events, "castStarted")[0]!.cast;
      expect(cast.targetUnit).toBeUndefined(); // locked on the ground, not on Brakk
      const walk = stepOut ? { move: { x: -1, y: 0 } } : {};
      return play(start.state, 3, walk, { content: withArea }).events;
    };
    expect(ofType(run(false), "damaged").filter((e) => e.unit === "p1")).not.toHaveLength(0);
    expect(ofType(run(true), "damaged").filter((e) => e.unit === "p1")).toHaveLength(0);
  });
});

describe("the data's pacing", () => {
  test("a turn lasts longer than the first prototype's 3 seconds, and area skills telegraph", () => {
    const { action } = content.rules;
    expect(action.secondsPerTurn).toBeGreaterThan(3);
    expect(action.windup.area).toBeGreaterThan(0);
  });
});

describe("action points come back a whole point at a time", () => {
  const perSecond = withActionRules({ actionPoints: { bankTurns: 1, secondsPerPoint: 1 } });

  test("a character gets one point back each second, not a trickle", () => {
    const state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [4, 0], spec: grik() },
      ],
      { content: perSecond },
    );
    state.bodies.p1!.ap = 0;
    const half = play(state, 0.5, {}, { content: perSecond }).state;
    expect(half.bodies.p1!.ap).toBe(0);
    expect(half.bodies.p1!.apCharge).toBeCloseTo(0.5);
    const one = play(half, 0.5, {}, { content: perSecond }).state;
    expect(one.bodies.p1!.ap).toBe(1);
  });

  test("a monster with half a character's points gets one every two seconds", () => {
    const state = actionFight(
      [
        { team: "players", at: [0, 0], spec: brakk() },
        { team: "monsters", at: [4, 0], spec: grik({ actionPoints: 3 }) },
      ],
      { content: perSecond },
    );
    state.bodies.m1!.ap = 0;
    expect(play(state, 1.5, {}, { content: perSecond }).state.bodies.m1!.ap).toBe(0);
    expect(play(state, 2, {}, { content: perSecond }).state.bodies.m1!.ap).toBe(1);
  });

  test("the data gives a character one point per second", () => {
    expect(content.rules.action.actionPoints.secondsPerPoint).toBe(1);
  });
});
