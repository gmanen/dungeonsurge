/**
 * What-ifs on the monsters of a fight (`MonsterTuning`): more or fewer action
 * points, more or less HP, harder or softer hits, tried without editing the
 * data. With the plain weapon (6 damage) a hit deals 8 at STR 4 and 10 at
 * STR 8; a unit of level 1 has 28 HP at CON 5 (see `helpers.ts`).
 */
import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  attackBlocker,
  encounterSetup,
  hex,
  partyBuilds,
  simulateBatch,
  simulateFight,
  simulateMatchup,
  tuneCombat,
  tunes,
  tuneSetup,
  type CombatSetup,
  type CombatState,
  type Command,
  type MonsterTuning,
} from "../src/index.ts";
import {
  content,
  damageTo,
  knows,
  spec,
  startFight,
  stats,
  sureContent,
  type Placement,
} from "./helpers.ts";

const setupOf = (units: Placement[]): CombatSetup => ({
  seed: 1,
  arenaRadius: 5,
  blocked: [],
  units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
});

/** A leader with HP to spare next to two monsters: a rat with 3 action points and a chief with 6. */
const duel = (): CombatSetup =>
  setupOf([
    { team: "players", at: [0, 0], spec: { role: "leader", ...stats({ str: 8, con: 50 }) } },
    { team: "monsters", at: [1, 0], spec: { name: "Rat", actionPoints: 3, ...stats({ str: 4 }) } },
    { team: "monsters", at: [-1, 0], spec: { name: "Chief", ...stats({ str: 4 }) } },
  ]);

/** Everybody strikes whenever it can pay for it: the monsters the leader, the leader the rat. */
const brawl = (_content: Content, state: CombatState): Command => {
  const unit = state.units[state.turn!.unit]!;
  const target = unit.team === "monsters" ? "p1" : "m1";
  return attackBlocker(state) === null && !state.units[target]!.downed
    ? { type: "attack", target }
    : { type: "endTurn" };
};

const play = (monsters?: MonsterTuning, setup: CombatSetup = duel()) =>
  simulateFight(sureContent, setup, {
    maxRounds: 1,
    choose: brawl,
    ...(monsters ? { monsters } : {}),
  });

const pointsOf = (setup: CombatSetup) => setup.units.map((u) => u.spec.actionPoints);
const perTurn = sureContent.rules.combat.actionPoints.perTurn;

describe("a what-if on the monsters' action points", () => {
  it("one more point: every monster gets it, the party does not", () => {
    const tuned = tuneSetup(sureContent, duel(), { actionPoints: 1 });
    // The leader keeps the rules' points (none of its own); the chief had the rules' 6.
    expect(pointsOf(tuned)).toEqual([undefined, 4, perTurn + 1]);
  });

  it("three more points give the rat a second attack every turn", () => {
    const plain = play();
    const tuned = play({ actionPoints: 3 });
    const rat = (fight: typeof plain) => fight.units.find((u) => u.id === "m1")!.actionPoints;
    expect(rat(plain)).toMatchObject({ available: 3, basicAttacks: 1 });
    expect(rat(tuned)).toMatchObject({ available: 6, basicAttacks: 2 });
    // The chief goes from two attacks to three: five hits on the leader instead of three.
    expect(damageTo(plain.events, "p1")).toHaveLength(1 + 2);
    expect(damageTo(tuned.events, "p1")).toHaveLength(2 + 3);
  });

  it("fewer points never leave a monster short of its attack: the rat keeps its 3", () => {
    const tuned = tuneSetup(sureContent, duel(), { actionPoints: -2 });
    expect(pointsOf(tuned)).toEqual([undefined, 3, perTurn - 2]);
  });

  it("nor short of the costliest of its skills", () => {
    // Swipe costs 4 points: a monster that has it keeps 4, whatever is taken.
    const swipe = sureContent.skills.find((s) => s.id === "swipe")!.cost!.ap;
    const setup = setupOf([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0], spec: { actionPoints: 5, ...knows({ swipe: 1 }) } },
    ]);
    expect(swipe).toBe(4);
    expect(pointsOf(tuneSetup(sureContent, setup, { actionPoints: -3 }))[1]).toBe(4);
    expect(pointsOf(tuneSetup(sureContent, setup, { actionPoints: -1 }))[1]).toBe(4);
    expect(pointsOf(tuneSetup(sureContent, setup, { actionPoints: 2 }))[1]).toBe(7);
  });
});

describe("a what-if on the monsters' HP", () => {
  it("half as much again: a monster of 28 HP starts the fight with 42, the party with what it had", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0] },
    ]);
    const tuned = tuneCombat(state, { hp: 1.5 });
    expect([state.units.m1!.maxHp, state.units.p1!.maxHp]).toEqual([28, 28]);
    expect(tuned.units.m1).toMatchObject({ maxHp: 42, hp: 42 });
    expect(tuned.units.p1).toMatchObject({ maxHp: 28, hp: 28 });
  });

  it("is rounded, and never leaves a monster without HP", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0] },
    ]);
    expect(tuneCombat(state, { hp: 0.9 }).units.m1!.maxHp).toBe(25);
    expect(tuneCombat(state, { hp: 0.001 }).units.m1!.maxHp).toBe(1);
  });

  it("in a fight: the rat takes the same two hits and has more HP left", () => {
    const hpLeft = (monsters?: MonsterTuning) => play(monsters).units.find((u) => u.id === "m1")!;
    expect(hpLeft()).toMatchObject({ maxHp: 28, hp: 8, damageTaken: 20 });
    expect(hpLeft({ hp: 2 })).toMatchObject({ maxHp: 56, hp: 36, damageTaken: 20 });
  });
});

describe("a what-if on the monsters' damage", () => {
  it("twice the damage: a monster's hit of 8 deals 16, the leader's hit of 10 still deals 10", () => {
    const plain = play();
    const tuned = play({ damage: 2 });
    expect(new Set(damageTo(plain.events, "p1"))).toEqual(new Set([8]));
    expect(new Set(damageTo(tuned.events, "p1"))).toEqual(new Set([16]));
    expect(damageTo(tuned.events, "m1")).toEqual(damageTo(plain.events, "m1"));
    expect(damageTo(plain.events, "m1")).toEqual([10, 10]);
  });

  it("is of the whole hit, not of the weapon alone: three quarters of 8 is 6", () => {
    expect(new Set(damageTo(play({ damage: 0.75 }).events, "p1"))).toEqual(new Set([6]));
  });
});

describe("what-ifs", () => {
  it("that change nothing play the very same fight", () => {
    for (const nothing of [{}, { actionPoints: 0 }, { hp: 1, damage: 1 }]) {
      expect(tunes(nothing)).toBe(false);
      expect(play(nothing).events).toEqual(play().events);
    }
    expect(tunes(undefined)).toBe(false);
    expect(tunes({ hp: 1.1 })).toBe(true);
    expect(tunes({ actionPoints: -1 })).toBe(true);
    expect(tunes({ damage: 0.9 })).toBe(true);
  });

  it("leave the setup they are given as it was", () => {
    const setup = duel();
    const before = JSON.stringify(setup);
    const tuned = tuneSetup(sureContent, setup, { actionPoints: 2, damage: 3 });
    expect(JSON.stringify(setup)).toBe(before);
    expect(tuned).not.toBe(setup);
    expect(tuneSetup(sureContent, setup, { hp: 2 })).toBe(setup);
  });

  it("can be combined", () => {
    const fight = play({ actionPoints: 3, hp: 2, damage: 2 });
    expect(fight.units.find((u) => u.id === "m1")).toMatchObject({ maxHp: 56 });
    expect(fight.units.find((u) => u.id === "m1")!.actionPoints.basicAttacks).toBe(2);
    expect(new Set(damageTo(fight.events, "p1"))).toEqual(new Set([16]));
  });

  it("on the same seeds give the same numbers every time, and other numbers than the data as it is", () => {
    const encounter = content.encounters[0]!.id;
    const party = content.parties[0]!.id;
    const run = (monsters?: MonsterTuning) =>
      simulateMatchup(content, {
        encounter,
        party,
        seeds: [1, 2],
        ...(monsters ? { monsters } : {}),
      });
    const tough = { hp: 3, actionPoints: 2 };
    // Each run plays two whole fights, so play each case once and compare.
    const plain = run();
    const toughened = run(tough);
    expect(run(tough)).toEqual(toughened);
    expect(run({})).toEqual(plain);
    expect(toughened).not.toEqual(plain);
    // With three times the HP the monsters take more killing.
    const taken = (summary: ReturnType<typeof run>) =>
      summary.units.filter((u) => u.team === "monsters").reduce((n, u) => n + u.damageTaken, 0);
    expect(taken(toughened)).toBeGreaterThan(taken(plain));
  });

  it("apply to every fight of a batch", () => {
    const encounter = content.encounters[0]!.id;
    const party = content.parties[0]!.id;
    const monsters = { hp: 1.5 };
    const [batch] = simulateBatch(content, {
      encounters: [encounter],
      parties: [party],
      seeds: 1,
      monsters,
    });
    expect(batch).toEqual(simulateMatchup(content, { encounter, party, seeds: 1, monsters }));
    const setup = encounterSetup(content, {
      encounter,
      party: partyBuilds(content, party),
      seed: 1,
    });
    const plain = simulateFight(content, setup, { maxRounds: 1 });
    const tuned = simulateFight(content, setup, { maxRounds: 1, monsters });
    for (const unit of plain.units) {
      const other = tuned.units.find((u) => u.id === unit.id)!;
      expect(other.maxHp).toBe(
        unit.team === "monsters" ? Math.round(unit.maxHp * 1.5) : unit.maxHp,
      );
    }
  });
});
