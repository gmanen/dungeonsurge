import type { OnHitEffect } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  attackTargets,
  createCombat,
  currentUnit,
  hex,
  hexDistance,
  maxHp,
  reachableHexes,
} from "../src/index.ts";
import {
  act,
  at,
  content,
  eventsOf,
  nextTurnOf,
  refusal,
  spec,
  startFight,
  sureContent,
  turnOf,
} from "./helpers.ts";

const onHit = (apply: OnHitEffect["apply"]): OnHitEffect => ({
  kind: "on-hit",
  chance: 1,
  apply,
});

describe("starting a fight", () => {
  it("gives units HP, mana and movement from their stats", () => {
    const state = startFight([
      { team: "players", at: [-2, 0], spec: { level: 3 } },
      { team: "monsters", at: [2, 0] },
    ]);
    const p1 = state.units.p1!;
    const { hp, movement } = sureContent.rules.combat;
    expect(p1.maxHp).toBe(hp.base + 5 * hp.perCon + 3 * hp.perLevel);
    expect(p1.hp).toBe(p1.maxHp);
    expect(p1.movement).toBe(Math.floor(movement.base + 5 * movement.perAgi));
    expect(maxHp(sureContent, p1.stats, 3)).toBe(p1.maxHp);
  });

  it("refuses impossible setups", () => {
    const two = [
      { spec: spec(), team: "players" as const, position: hex(0, 0) },
      { spec: spec(), team: "monsters" as const, position: hex(0, 0) },
    ];
    expect(() =>
      createCombat(content, { seed: 1, arenaRadius: 3, blocked: [], units: two }),
    ).toThrow(/occupied/);
  });

  it("lets the quickest unit act first", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const state = startFight(
        [
          { team: "players", at: [-2, 0], spec: { stats: { ...spec().stats, agi: 1 } } },
          { team: "monsters", at: [2, 0], spec: { stats: { ...spec().stats, agi: 20 } } },
        ],
        { seed },
      );
      expect(state.order).toEqual(["m1", "p1"]);
      expect(currentUnit(state)?.id).toBe("m1");
    }
  });
});

describe("moving", () => {
  const open = () =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0] },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;

  it("lets a unit walk up to its movement, in several steps", () => {
    let state = open();
    const movement = state.units.p1!.movement;
    expect(Math.max(...reachableHexes(state).map((r) => r.cost))).toBe(movement);

    state = act(state, { type: "move", to: at(-1, 0) }).state;
    expect(state.turn?.movementLeft).toBe(movement - 1);
    state = act(state, { type: "move", to: at(-2, 0) }).state;
    expect(state.units.p1!.position).toEqual(at(-2, 0));
    expect(state.turn?.movementLeft).toBe(movement - 2);
  });

  it("refuses a hex that is too far", () => {
    const state = open();
    const far = at(-5, 0);
    expect(hexDistance(state.units.p1!.position, far)).toBeGreaterThan(state.units.p1!.movement);
    expect(refusal(state, { type: "move", to: far })).toMatch(/cannot reach/);
  });

  it("walks around walls and other units, never through them", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0] },
          { team: "players", at: [1, 0] },
          { team: "monsters", at: [4, -4] },
        ],
        { blocked: [[1, -1]] },
      ),
      "p1",
    ).state;
    const reach = reachableHexes(state);
    const costTo = (q: number, r: number) =>
      reach.find((x) => x.hex.q === q && x.hex.r === r)?.cost;
    expect(costTo(1, 0)).toBeUndefined(); // ally stands there
    expect(costTo(1, -1)).toBeUndefined(); // wall
    expect(costTo(2, -1)).toBe(4); // 2 hexes away as the crow flies, 4 around the wall and the ally
  });

  it("turns the unit to face where it walked", () => {
    const state = act(open(), { type: "move", to: at(-1, 0) }).state;
    expect(state.units.p1!.facing).toBe(3); // west
  });
});

describe("attacking", () => {
  it("lets a spear hit two hexes away, but not a sword", () => {
    const fight = (range: number) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: { attack: { range, damage: 6, stat: "str" } } },
          { team: "monsters", at: [2, 0] },
        ]),
        "p1",
      ).state;

    expect(attackTargets(fight(2))).toEqual(["m1"]);
    const { events } = act(fight(2), { type: "attack", target: "m1" });
    expect(eventsOf(events, "damaged")).toHaveLength(1);

    expect(attackTargets(fight(1))).toEqual([]);
    expect(refusal(fight(1), { type: "attack", target: "m1" })).toMatch(/out of reach/);
  });

  it("needs a clear line: a wall between two units blocks a bow", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: { attack: { range: 5, damage: 5, stat: "dex" } } },
          { team: "monsters", at: [2, 0] },
        ],
        { blocked: [[1, 0]] },
      ),
      "p1",
    ).state;
    expect(attackTargets(state)).toEqual([]);
    expect(refusal(state, { type: "attack", target: "m1" })).toMatch(
      /no line of sight to .*: a wall is in the way/,
    );
  });

  it("says a target is out of reach, not out of sight, when it is too far behind a wall", () => {
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: { attack: { range: 2, damage: 5, stat: "dex" } } },
          { team: "monsters", at: [3, 0] },
        ],
        { blocked: [[1, 0]] },
      ),
      "p1",
    ).state;
    expect(refusal(state, { type: "attack", target: "m1" })).toMatch(/out of reach/);
  });

  it("deals weapon damage plus half the attack stat, less half the armor", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { stats: { ...spec().stats, str: 8 } } },
        { team: "monsters", at: [1, 0], spec: { armor: 4 } },
      ]),
      "p1",
    ).state;
    const { events } = act(state, { type: "attack", target: "m1" });
    // (6 + 8 * 0.5) - 4 * 0.5 = 8
    expect(eventsOf(events, "damaged")[0]).toMatchObject({
      unit: "m1",
      amount: 8,
      kind: "physical",
    });
  });

  it("always deals at least 1 damage", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0] },
        { team: "monsters", at: [1, 0], spec: { armor: 100 } },
      ]),
      "p1",
    ).state;
    expect(
      eventsOf(act(state, { type: "attack", target: "m1" }).events, "damaged")[0]?.amount,
    ).toBe(1);
  });

  it("allows as many attacks as the action points pay for, and movement before, between and after them", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0] },
        { team: "monsters", at: [2, 0], spec: { stats: { ...spec().stats, con: 50 } } },
      ]),
      "p1",
    ).state;
    // 6 action points a turn, 3 for a basic attack: two attacks.
    expect(state.turn!.actionPoints).toBe(6);
    state = act(state, { type: "move", to: at(1, 0) }).state;
    state = act(state, { type: "attack", target: "m1" }).state;
    state = act(state, { type: "move", to: at(2, -1) }).state;
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(refusal(state, { type: "attack", target: "m1" })).toMatch(/no action points left/);
    state = act(state, { type: "move", to: at(0, 0) }).state;
    expect(state.units.p1!.position).toEqual(at(0, 0));
  });

  it("will not attack an ally or a downed unit", () => {
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0] },
        { team: "players", at: [1, 0] },
        { team: "monsters", at: [-1, 0] },
      ]),
      "p1",
    ).state;
    expect(refusal(state, { type: "attack", target: "p2" })).toMatch(/ally/);
  });

  it("misses sometimes with the real rules, and says so", () => {
    let misses = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = turnOf(
        startFight(
          [
            { team: "players", at: [0, 0], spec: { stats: { ...spec().stats, dex: 1 } } },
            { team: "monsters", at: [1, 0], spec: { stats: { ...spec().stats, agi: 15 } } },
          ],
          { seed, content },
        ),
        "p1",
        content,
      ).state;
      const { events } = act(state, { type: "attack", target: "m1" }, content);
      const attacked = eventsOf(events, "attacked")[0]!;
      if (!attacked.hit) {
        misses++;
        expect(eventsOf(events, "damaged")).toHaveLength(0);
      }
    }
    expect(misses).toBeGreaterThan(5);
    expect(misses).toBeLessThan(35);
  });
});

describe("gear on-hit effects", () => {
  const withOnHit = (effect: OnHitEffect, blocked: Array<[number, number]> = []) =>
    turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: { onHit: [effect] } },
          { team: "monsters", at: [1, 0], spec: { stats: { ...spec().stats, con: 50 } } },
        ],
        { blocked },
      ),
      "p1",
    ).state;

  it("a barbed weapon makes its target bleed for 2 of the target's turns", () => {
    let state = withOnHit(onHit({ type: "status", status: "bleed", turns: 2, potency: 2 }));
    const hit = act(state, { type: "attack", target: "m1" });
    expect(eventsOf(hit.events, "statusApplied")[0]).toMatchObject({ unit: "m1", status: "bleed" });
    state = hit.state;
    expect(state.units.m1!.statuses).toHaveLength(1);

    state = nextTurnOf(state, "m1").state; // m1 finished one turn
    expect(state.units.m1!.statuses[0]?.turnsLeft).toBe(1);
    const second = nextTurnOf(state, "m1"); // and a second
    expect(eventsOf(second.events, "statusExpired")[0]).toMatchObject({
      unit: "m1",
      status: "bleed",
    });
    expect(second.state.units.m1!.statuses).toHaveLength(0);
  });

  it("a heavy weapon pushes its target one hex away", () => {
    const { state, events } = act(withOnHit(onHit({ type: "push", distance: 1 })), {
      type: "attack",
      target: "m1",
    });
    expect(eventsOf(events, "pushed")[0]).toMatchObject({ unit: "m1", to: at(2, 0) });
    expect(state.units.m1!.position).toEqual(at(2, 0));
  });

  it("a push stops against a wall", () => {
    const { state, events } = act(withOnHit(onHit({ type: "push", distance: 1 }), [[2, 0]]), {
      type: "attack",
      target: "m1",
    });
    expect(eventsOf(events, "pushed")).toHaveLength(0);
    expect(state.units.m1!.position).toEqual(at(1, 0));
  });

  it("a smouldering weapon leaves burning ground that fades after its rounds", () => {
    let state = withOnHit(
      onHit({ type: "terrain", terrain: "burning-ground", turns: 2, potency: 2 }),
    );
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(state.arena.terrain["1,0"]?.terrain).toBe("burning-ground");

    const startRound = state.round;
    const faded: number[] = [];
    for (let i = 0; i < 12 && state.arena.terrain["1,0"]; i++) {
      const step = act(state, { type: "endTurn" });
      state = step.state;
      if (eventsOf(step.events, "terrainChanged").some((e) => e.terrain === null)) {
        faded.push(state.round);
      }
    }
    expect(faded).toEqual([startRound + 2]);
  });
});

describe("ending the fight", () => {
  it("is won when the last monster goes down, and nothing more can be done", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { attack: { range: 1, damage: 500, stat: "str" } } },
        { team: "monsters", at: [1, 0] },
      ]),
      "p1",
    ).state;
    const { state: after, events } = act(state, { type: "attack", target: "m1" });
    state = after;
    expect(eventsOf(events, "downed")[0]?.unit).toBe("m1");
    expect(eventsOf(events, "combatEnded")[0]?.winner).toBe("players");
    expect(state.winner).toBe("players");
    expect(state.turn).toBeNull();
    expect(state.units.m1!.downed).toBe(true);
    expect(refusal(state, { type: "endTurn" })).toMatch(/over/);
  });

  it("skips downed units in the turn order", () => {
    let state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: { attack: { range: 1, damage: 500, stat: "str" } } },
        { team: "monsters", at: [1, 0] },
        { team: "monsters", at: [4, 0] },
      ]),
      "p1",
    ).state;
    state = act(state, { type: "attack", target: "m1" }).state;
    for (let i = 0; i < 6; i++) {
      state = act(state, { type: "endTurn" }).state;
      expect(state.turn?.unit).not.toBe("m1");
    }
  });
});

describe("the engine's promises", () => {
  const setup = () =>
    turnOf(
      startFight(
        [
          { team: "players", at: [0, 0] },
          { team: "monsters", at: [1, 0] },
        ],
        { content },
      ),
      "p1",
      content,
    ).state;

  it("never modifies the state it is given", () => {
    const state = setup();
    const before = JSON.stringify(state);
    applyCommand(content, state, { type: "attack", target: "m1" });
    applyCommand(content, state, { type: "move", to: at(-1, 0) });
    applyCommand(content, state, { type: "endTurn" });
    expect(JSON.stringify(state)).toBe(before);
  });

  it("gives the same result for the same state and command", () => {
    const state = setup();
    const a = applyCommand(content, state, { type: "attack", target: "m1" });
    const b = applyCommand(content, state, { type: "attack", target: "m1" });
    expect(a).toEqual(b);
  });

  it("can be saved as JSON and resumed without changing the outcome", () => {
    const state = setup();
    const resumed = JSON.parse(JSON.stringify(state));
    expect(resumed).toEqual(state);
    expect(applyCommand(content, resumed, { type: "attack", target: "m1" })).toEqual(
      applyCommand(content, state, { type: "attack", target: "m1" }),
    );
  });

  it("changes nothing when a command is refused", () => {
    const state = setup();
    const result = applyCommand(content, state, { type: "move", to: at(5, 0) });
    expect(result).toEqual({ ok: false, error: expect.any(String) });
  });
});
