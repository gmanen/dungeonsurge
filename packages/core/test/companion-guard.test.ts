/**
 * Guard, the `intercept` reaction (GDD 6.2): when an enemy strikes at the
 * leader and the leader has no block for it, a companion rushes to the
 * leader's side and takes the strike instead.
 */
import type { OnHitEffect } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { hexDistance, interceptorFor, type CombatEvent, type CombatState } from "../src/index.ts";
import {
  act,
  at,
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
  type Placement,
} from "./helpers.ts";

const leader = { role: "leader", ...tough } as const;
/** A companion that knows Guard, the Shieldbearer's intercept reaction. */
const guard = { role: "companion", ...tough, ...knows({ "guard-leader": 1 }) } as const;
/** The same with a shield of its own. */
const shielded = {
  role: "companion",
  ...tough,
  ...knows({ "guard-leader": 1, "shield-block": 1 }),
} as const;
/** Hits for exactly 10 before armor. */
const brute = { ...tough, ...strong } as const;

const status = (id: string, flags: Array<"root" | "stun">) => ({
  status: id,
  turnsLeft: 3,
  potency: 1,
  flags,
});

/**
 * The leader at the centre, looking east; a Shieldbearer two hexes away to
 * the north-east; a brute next to the leader, in front of it. The free hex
 * between the Shieldbearer and the leader is (1, -1), next to the brute.
 */
const fight = (companion: Placement["spec"] = guard, extra: Placement[] = []) =>
  startFight([
    { team: "players", at: [0, 0], spec: leader },
    { team: "players", at: [1, -2], spec: companion },
    { team: "monsters", at: [1, 0], spec: brute },
    ...extra,
  ]);

/** `attacker` makes a basic attack on the leader, on its own turn. */
const strikeLeader = (state: CombatState, attacker = "m1") =>
  act(turnOf(state, attacker).state, { type: "attack", target: "p1" });

const reactions = (events: CombatEvent[]) =>
  eventsOf(events, "reacted").map((e) => `${e.unit} ${e.skill}`);

/** No two standing units on one hex, and everybody inside the arena. */
function expectConsistent(state: CombatState): void {
  const standing = Object.values(state.units).filter((u) => !u.downed);
  const hexes = standing.map((u) => `${u.position.q},${u.position.r}`);
  expect(new Set(hexes).size, `two units share a hex: ${hexes.join(" ")}`).toBe(hexes.length);
  for (const u of standing) {
    expect(hexDistance(u.position, at(0, 0))).toBeLessThanOrEqual(state.arena.radius);
    expect(state.arena.blocked).not.toContain(`${u.position.q},${u.position.r}`);
  }
}

describe("Guard: a companion takes the strike aimed at its leader", () => {
  it("a Shieldbearer two hexes away steps in and takes the strike aimed at its leader", () => {
    const { state, events } = strikeLeader(fight());

    expect(state.units.p2!.position).toEqual(at(1, -1));
    expect(damageTo(events, "p1")).toEqual([]);
    expect(damageTo(events, "p2")).toEqual([10]);
    expect(state.units.p1!.hp).toBe(state.units.p1!.maxHp);
    // Told in order: the reaction and who it is for, the rush, then the strike on the one who stepped in.
    // (The attacker's action points are spent first.)
    const told = events.filter((e) => e.type !== "actionPointsChanged");
    expect(told.map((e) => e.type)).toEqual(["reacted", "moved", "attacked", "damaged"]);
    expect(told[0]).toEqual({
      type: "reacted",
      unit: "p2",
      skill: "guard-leader",
      protects: "p1",
    });
    expect(told[1]).toEqual({ type: "moved", unit: "p2", path: [at(1, -2), at(1, -1)] });
    expect(told[2]).toMatchObject({ type: "attacked", unit: "m1", target: "p2", hit: true });
    expectConsistent(state);
  });

  it("the attacker turns to the one who stepped in, and the Shieldbearer faces the attacker", () => {
    const { state } = strikeLeader(fight());
    // (1, -1) is north-west of the brute on (1, 0): direction 2; the brute is south of it: direction 5.
    expect(state.units.m1!.facing).toBe(2);
    expect(state.units.p2!.facing).toBe(5);
  });

  it("it uses its own shield on the strike it takes", () => {
    const { events } = strikeLeader(fight(shielded));
    expect(reactions(events)).toEqual(["p2 guard-leader", "p2 shield-block"]);
    expect(damageTo(events, "p2")).toEqual([5]);
    expect(damageTo(events, "p1")).toEqual([]);
  });

  it("a Shieldbearer already next to its leader takes the strike without moving", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [-1, 0], spec: shielded },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { state: after, events } = strikeLeader(state);
    expect(eventsOf(events, "moved")).toEqual([]);
    expect(after.units.p2!.position).toEqual(at(-1, 0));
    // It turns to the attacker, so its shield still works.
    expect(damageTo(events, "p2")).toEqual([5]);
    expect(damageTo(events, "p1")).toEqual([]);
  });

  it("a missed strike misses the one who stepped in: the leader is not hit either", () => {
    const state = turnOf(fight(), "m1", missContent).state;
    const { events } = act(state, { type: "attack", target: "p1" }, missContent);
    expect(eventsOf(events, "attacked")).toMatchObject([{ target: "p2", hit: false }]);
    expect(eventsOf(events, "damaged")).toEqual([]);
  });

  it("an archer's shot is taken too, from the side the shot comes from", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, -2], spec: guard },
      {
        team: "monsters",
        at: [4, -4],
        spec: { ...brute, attack: { range: 6, damage: 6, stat: "str" } },
      },
    ]);
    const { state: after, events } = strikeLeader(state);
    // (0, -1) is one step away and (1, -1) two: it takes the one nearer to the archer.
    expect(eventsOf(events, "moved")).toEqual([
      { type: "moved", unit: "p2", path: [at(0, -2), at(1, -2), at(1, -1)] },
    ]);
    expect(after.units.p2!.position).toEqual(at(1, -1));
    expect(damageTo(events, "p1")).toEqual([]);
    expect(damageTo(events, "p2")).toHaveLength(1);
  });
});

describe("Guard: when it does not fire", () => {
  const withShield = { ...leader, ...knows({ "shield-block": 1 }) };

  it("it does not when the leader's own shield is up", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: withShield },
      { team: "players", at: [1, -2], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { state: after, events } = strikeLeader(state);
    expect(reactions(events)).toEqual(["p1 shield-block"]);
    expect(damageTo(events, "p1")).toEqual([5]);
    expect(after.units.p2!.position).toEqual(at(1, -2));
  });

  it("it does once the leader's shield has been used this round", () => {
    // In every round: the leader, the Shieldbearer, then the two monsters.
    let state = startFight([
      { team: "players", at: [0, 0], spec: { ...withShield, ...stats({ con: 50, agi: 60 }) } },
      { team: "players", at: [1, -2], spec: { ...guard, ...stats({ con: 50, agi: 45 }) } },
      { team: "monsters", at: [1, 0], spec: stats({ con: 50, str: 8, agi: 30 }) },
      { team: "monsters", at: [0, 1], spec: brute },
    ]);
    const first = strikeLeader(state, "m1");
    expect(reactions(first.events)).toEqual(["p1 shield-block"]);
    state = first.state;
    const second = strikeLeader(state, "m2");
    expect(reactions(second.events)).toEqual(["p2 guard-leader"]);
    expect(damageTo(second.events, "p1")).toEqual([]);
    expect(damageTo(second.events, "p2")).toEqual([10]);
  });

  it("it does when the strike comes from behind the leader, where its shield is no use", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: withShield },
      { team: "players", at: [-1, -1], spec: guard },
      { team: "monsters", at: [-1, 0], spec: brute },
    ]);
    const { state: after, events } = strikeLeader(state);
    expect(reactions(events)).toEqual(["p2 guard-leader"]);
    expect(damageTo(events, "p1")).toEqual([]);
    expect(after.units.p2!.position).toEqual(at(0, -1));
  });

  it("once per round: a second strike in the same round lands on the leader", () => {
    // In every round: the Shieldbearer, then the two monsters one after the other.
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -2], spec: { ...guard, ...stats({ con: 50, agi: 60 }) } },
      { team: "monsters", at: [1, 0], spec: stats({ con: 50, str: 8, agi: 40 }) },
      { team: "monsters", at: [-1, 0], spec: stats({ con: 50, str: 8, agi: 20 }) },
    ]);
    const first = strikeLeader(state, "m1");
    expect(damageTo(first.events, "p1")).toEqual([]);
    expect(first.state.units.p2!.cooldowns["guard-leader"]).toBe(1);
    const second = strikeLeader(first.state, "m2");
    expect(reactions(second.events)).toEqual([]);
    expect(damageTo(second.events, "p1")).toEqual([10]);

    // Ready again once the Shieldbearer's own turn has come round.
    const next = strikeLeader(turnOf(second.state, "p2").state, "m1");
    expect(reactions(next.events)).toEqual(["p2 guard-leader"]);
    expect(damageTo(next.events, "p1")).toEqual([]);
  });

  it("not from further away than its range", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, -3], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { state: after, events } = strikeLeader(state);
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
    expect(after.units.p2!.position).toEqual(at(0, -3));
  });

  it("not while rooted: it cannot rush in", () => {
    const state = fight();
    state.units.p2!.statuses.push(status("root", ["root"]));
    const { state: after, events } = strikeLeader(state);
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
    expect(after.units.p2!.position).toEqual(at(1, -2));
    // The reaction was not spent.
    expect(after.units.p2!.cooldowns["guard-leader"]).toBeUndefined();
  });

  it("a rooted Shieldbearer that already stands next to its leader still takes the strike", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, -1], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    state.units.p2!.statuses.push(status("root", ["root"]));
    const { events } = strikeLeader(state);
    expect(damageTo(events, "p1")).toEqual([]);
    expect(damageTo(events, "p2")).toEqual([10]);
  });

  it("not while stunned, even next to its leader", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, -1], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    state.units.p2!.statuses.push(status("stunned", ["stun"]));
    const { events } = strikeLeader(state);
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
  });

  it("not once it is down", () => {
    const state = fight();
    state.units.p2!.downed = true;
    const { events } = strikeLeader(state);
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
  });

  it("not when there is no free hex next to the leader to rush to", () => {
    // Walls and units all around the leader: the Shieldbearer has nowhere to stand.
    const state = startFight(
      [
        { team: "players", at: [0, 0], spec: leader },
        { team: "players", at: [1, -2], spec: guard },
        { team: "monsters", at: [1, 0], spec: brute },
        { team: "monsters", at: [1, -1], spec: tough },
      ],
      {
        blocked: [
          [0, -1],
          [-1, 0],
          [-1, 1],
          [0, 1],
        ],
      },
    );
    const { state: after, events } = strikeLeader(state);
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p1")).toEqual([10]);
    expect(after.units.p2!.position).toEqual(at(1, -2));
    expectConsistent(after);
  });

  it("only for a leader: nobody steps in for another companion", () => {
    const state = startFight([
      { team: "players", at: [-3, 3], spec: leader },
      { team: "players", at: [0, 0], spec: { role: "companion", ...tough } },
      { team: "players", at: [1, -2], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { events } = act(turnOf(state, "m1").state, { type: "attack", target: "p2" });
    expect(reactions(events)).toEqual([]);
    expect(damageTo(events, "p2")).toEqual([10]);
  });

  it("not against a guard's counter: reactions do not answer each other", () => {
    // The leader hits m1; m2 guards m1 and strikes back at the leader.
    let state = startFight([
      { team: "players", at: [0, 0], spec: { ...leader, ...stats({ con: 50, agi: 40 }) } },
      { team: "players", at: [0, -1], spec: guard },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [0, 1], spec: { ...brute, ...knows({ guard: 1 }) } },
    ]);
    state = turnOf(state, "p1").state;
    const { events } = act(state, { type: "attack", target: "m1" });
    expect(reactions(events)).toEqual(["m2 guard"]);
    expect(eventsOf(events, "attacked")).toMatchObject([
      { unit: "p1", target: "m1" },
      { unit: "m2", target: "p1" },
    ]);
    expect(damageTo(events, "p1")).toHaveLength(1);
    expect(damageTo(events, "p2")).toEqual([]);
  });
});

describe("Guard: who steps in, and where", () => {
  it("of two Shieldbearers the nearest steps in; at the same distance, the first", () => {
    const nearest = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -2], spec: guard },
      { team: "players", at: [0, -1], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    expect(reactions(strikeLeader(nearest).events)).toEqual(["p3 guard-leader"]);

    // In every round: the two Shieldbearers, then the two monsters.
    const first = { ...guard, ...stats({ con: 50, agi: 60 }) };
    const tied = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -2], spec: first },
      { team: "players", at: [-1, 2], spec: first },
      { team: "monsters", at: [1, 0], spec: stats({ con: 50, str: 8, agi: 40 }) },
      { team: "monsters", at: [-1, 0], spec: stats({ con: 50, str: 8, agi: 20 }) },
    ]);
    const { state, events } = strikeLeader(tied, "m1");
    expect(reactions(events)).toEqual(["p2 guard-leader"]);
    // The other keeps its reaction for the next strike of the round.
    expect(state.units.p3!.cooldowns["guard-leader"]).toBeUndefined();
    const second = strikeLeader(state, "m2");
    expect(reactions(second.events)).toEqual(["p3 guard-leader"]);
    expect(second.state.units.p3!.position).toEqual(at(-1, 1));
  });

  it("it walks around what stands in its way, as far as its range in hexes", () => {
    // The only hex between the two is a wall: two steps round it lead to (1, -1), next to the brute.
    const state = startFight(
      [
        { team: "players", at: [0, 0], spec: leader },
        { team: "players", at: [0, -2], spec: guard },
        { team: "monsters", at: [1, 0], spec: brute },
      ],
      { blocked: [[0, -1]] },
    );
    const { state: after, events } = strikeLeader(state);
    expect(eventsOf(events, "moved")).toEqual([
      { type: "moved", unit: "p2", path: [at(0, -2), at(1, -2), at(1, -1)] },
    ]);
    expect(damageTo(events, "p2")).toEqual([10]);
    expectConsistent(after);
  });

  it("the ground it rushes onto acts on it: it is burnt, then struck", () => {
    const state = fight();
    // Every hex next to the leader it could reach burns: it comes anyway.
    for (const key of ["1,-1", "0,-1"]) {
      state.arena.terrain[key] = { terrain: "burning-ground", turnsLeft: 3, potency: 2 };
    }
    const { events } = strikeLeader(state);
    expect(events.map((e) => e.type).filter((type) => type !== "actionPointsChanged")).toEqual([
      "reacted",
      "moved",
      "damaged",
      "attacked",
      "damaged",
    ]);
    expect(damageTo(events, "p2")).toEqual([2, 10]);
    expect(eventsOf(events, "damaged")[0]).toMatchObject({ kind: "magic" });
  });

  it("it takes a hex without fire or traps when there is one, even further from the attacker", () => {
    const state = fight();
    state.arena.terrain["1,-1"] = { terrain: "burning-ground", turnsLeft: 3, potency: 2 };
    const { state: after, events } = strikeLeader(state);
    expect(after.units.p2!.position).toEqual(at(0, -1));
    expect(damageTo(events, "p2")).toEqual([10]);
  });

  it("stopped by a trap on its way, it does not take the strike, and the reaction is spent", () => {
    // Walls leave one way in, over charged ground: (0, -2) to (0, -1), then on to (1, -1).
    const state = startFight(
      [
        { team: "players", at: [0, 0], spec: leader },
        { team: "players", at: [0, -2], spec: guard },
        { team: "monsters", at: [1, 0], spec: brute },
      ],
      {
        blocked: [
          [1, -2],
          [-1, -1],
        ],
      },
    );
    state.arena.terrain["0,-1"] = { terrain: "charged-ground", turnsLeft: 3, potency: 1 };
    const { state: after, events } = strikeLeader(state);
    // The charged ground stunned it on its first step.
    expect(reactions(events)).toEqual(["p2 guard-leader"]);
    expect(after.units.p2!.position).toEqual(at(0, -1));
    expect(after.units.p2!.statuses.map((s) => s.status)).toEqual(["stunned"]);
    expect(eventsOf(events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(damageTo(events, "p1")).toEqual([10]);
    expect(after.units.p2!.cooldowns["guard-leader"]).toBe(1);
    expectConsistent(after);
  });

  it("downed by the fire it rushes into, it does not take the strike", () => {
    const state = fight();
    state.arena.terrain["1,-1"] = { terrain: "burning-ground", turnsLeft: 3, potency: 50 };
    state.arena.terrain["0,-1"] = { terrain: "burning-ground", turnsLeft: 3, potency: 50 };
    state.units.p2!.hp = 5;
    const { state: after, events } = strikeLeader(state);
    expect(after.units.p2!.downed).toBe(true);
    expect(eventsOf(events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(damageTo(events, "p1")).toEqual([10]);
  });
});

describe("Guard: what the strike then does", () => {
  it("what the weapon carries lands on the one who stepped in", () => {
    const poisons: OnHitEffect[] = [
      {
        kind: "on-hit",
        chance: 1,
        apply: { type: "status", status: "poison", turns: 2, potency: 1 },
      },
    ];
    const state = fight(guard);
    state.units.m1!.onHit = poisons;
    const { state: after } = strikeLeader(state);
    expect(after.units.p2!.statuses.map((s) => s.status)).toEqual(["poison"]);
    expect(after.units.p1!.statuses).toEqual([]);
  });

  it("what a skill does on a hit lands on the one who stepped in: a Charge leaves it Weak, not the leader", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -2], spec: guard },
      { team: "monsters", at: [3, 0], spec: { ...brute, ...knows({ charge: 1 }) } },
    ]);
    state = turnOf(state, "m1").state;
    const { state: after, events } = act(state, {
      type: "skill",
      skill: "charge",
      target: at(0, 0),
    });
    expect(eventsOf(events, "attacked")).toMatchObject([{ unit: "m1", target: "p2" }]);
    expect(after.units.p2!.statuses.map((s) => s.status)).toEqual(["weak"]);
    expect(after.units.p1!.statuses).toEqual([]);
    expect(after.units.p1!.hp).toBe(after.units.p1!.maxHp);
  });

  it("a leader who guards its allies does not take back a share of the strike taken for it", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: { ...leader, ...knows({ guard: 1 }) } },
      { team: "players", at: [1, -2], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { events } = strikeLeader(state);
    expect(reactions(events)).toEqual(["p2 guard-leader"]);
    expect(damageTo(events, "p1")).toEqual([]);
    expect(damageTo(events, "p2")).toEqual([10]);
  });

  it("another ally's guard still takes its share of the strike the Shieldbearer took", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -2], spec: guard },
      {
        team: "players",
        at: [2, -2],
        spec: { role: "companion", ...tough, ...knows({ guard: 1 }) },
      },
      { team: "monsters", at: [1, 0], spec: brute },
    ]);
    const { events } = strikeLeader(state);
    // The Shieldbearer steps to (1, -1), next to the third character, who guards it.
    expect(reactions(events)).toEqual(["p2 guard-leader", "p3 guard"]);
    expect(damageTo(events, "p1")).toEqual([]);
    expect(damageTo(events, "p2")).toEqual([5]);
    expect(damageTo(events, "p3")).toEqual([5]);
  });

  it("the fight state stays consistent: nobody shares a hex, whoever strikes and from wherever", () => {
    // Monsters all around strike the leader in turn, round after round.
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [2, -2], spec: shielded },
      { team: "players", at: [-2, 2], spec: guard },
      { team: "monsters", at: [1, 0], spec: brute },
      { team: "monsters", at: [-1, 0], spec: brute },
      { team: "monsters", at: [0, 1], spec: brute },
      {
        team: "monsters",
        at: [3, -4],
        spec: { ...brute, attack: { range: 6, damage: 6, stat: "str" } },
      },
    ]);
    let guarded = 0;
    for (let i = 0; i < 40 && state.winner === null; i++) {
      const unit = state.units[state.turn!.unit]!;
      const step =
        unit.team === "monsters"
          ? act(state, { type: "attack", target: "p1" })
          : { state, events: [] as CombatEvent[] };
      guarded += eventsOf(step.events, "reacted").filter((e) => e.protects === "p1").length;
      expectConsistent(step.state);
      state =
        step.state.turn?.unit === unit.id ? act(step.state, { type: "endTurn" }).state : step.state;
    }
    expect(guarded).toBeGreaterThan(3);
  });
});

describe("interceptorFor: who would step in", () => {
  it("names the companion that would take the strike, and nobody when the strike would land", () => {
    const state = fight();
    const { p1, p2, m1 } = state.units;
    expect(interceptorFor(sureContent, state, m1!, p1!)?.id).toBe("p2");
    // Not for a strike aimed at the companion itself, nor between allies.
    expect(interceptorFor(sureContent, state, m1!, p2!)).toBeNull();
    expect(interceptorFor(sureContent, state, p2!, p1!)).toBeNull();

    const after = strikeLeader(state).state;
    expect(interceptorFor(sureContent, after, after.units.m1!, after.units.p1!)).toBeNull();
  });
});
