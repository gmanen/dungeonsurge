/**
 * What the simulator says about one character of the player's and its
 * companions (D21, D25): who did the party's work, who took the blows, and
 * how the fights that were not won ended. The fights here are small and
 * scripted, so every number can be worked out by hand.
 */
import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  attackBlocker,
  buildUnitSpec,
  comboReport,
  encounterSetup,
  fightReport,
  hex,
  partyBuilds,
  partyReport,
  pointsByRole,
  simulateBatch,
  simulateFight,
  simulateMatchup,
  summarizeFights,
  type CombatEvent,
  type CombatSetup,
  type CombatState,
  type Command,
  type FightResult,
} from "../src/index.ts";
import {
  act,
  content,
  spec,
  startFight,
  stats,
  sureContent,
  turnOf,
  type Placement,
} from "./helpers.ts";

const leader = { role: "leader" } as const;
const companion = { role: "companion" } as const;

/**
 * In the scripted fights below every unit has the action points for exactly
 * one basic attack per turn (D29), so "it strikes whenever it can" is one
 * strike a turn and the numbers can be worked out by hand.
 */
const oneAttackPerTurn = { actionPoints: sureContent.rules.combat.actionPoints.attack };

/** The same fight `startFight` makes, as a setup `simulateFight` can play. */
const setupOf = (units: Placement[]): CombatSetup => ({
  seed: 1,
  arenaRadius: 5,
  blocked: [],
  units: units.map((u) => ({
    spec: spec({ ...oneAttackPerTurn, ...u.spec }),
    team: u.team,
    position: hex(...u.at),
  })),
});

/** Everyone strikes its prey whenever it can (once a turn, see above), and otherwise ends its turn. */
const brawl =
  (prey: Record<string, string>) =>
  (_content: Content, state: CombatState): Command => {
    const target = prey[state.turn!.unit];
    return target !== undefined && attackBlocker(state) === null && !state.units[target]!.downed
      ? { type: "attack", target }
      : { type: "endTurn" };
  };

// With the plain weapon (6 damage) a hit deals 10 at STR 8 and 8 at STR 4,
// every attack lands (sureContent), and a unit with 10 more AGI acts first.
// A unit of level 1 has 28 HP at CON 5, 16 at CON 1 and 163 at CON 50.

/**
 * The leader (10 a hit) and its companion (8 a hit) beat a monster of 28 HP
 * in two rounds: the leader hits twice, the companion once, and the monster
 * hits the leader once for 8.
 */
const won = (): FightResult =>
  simulateFight(
    sureContent,
    setupOf([
      { team: "players", at: [-1, 0], spec: { ...leader, ...stats({ str: 8, agi: 30 }) } },
      { team: "players", at: [0, -1], spec: { ...companion, ...stats({ str: 4, agi: 20 }) } },
      { team: "monsters", at: [0, 0], spec: stats({ str: 4 }) },
    ]),
    { choose: brawl({ p1: "m1", p2: "m1", m1: "p1" }) },
  );

/**
 * A frail leader (16 HP, 8 a hit) is hit for 10 twice by a monster too tough
 * to beat: it goes down in round 2, after one hit of its own and one of its
 * companion's (10 a hit), who is left standing unharmed.
 */
const lost = (): FightResult =>
  simulateFight(
    sureContent,
    setupOf([
      { team: "players", at: [-1, 0], spec: { ...leader, ...stats({ str: 4, agi: 20, con: 1 }) } },
      { team: "players", at: [0, -1], spec: { ...companion, ...stats({ str: 8 }) } },
      { team: "monsters", at: [0, 0], spec: stats({ str: 8, agi: 30, con: 50 }) },
    ]),
    { choose: brawl({ p1: "m1", p2: "m1", m1: "p1" }) },
  );

/** Nobody does anything for two rounds, and the fight is stopped there. */
const stalled = (): FightResult =>
  simulateFight(
    sureContent,
    setupOf([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, -1], spec: companion },
      { team: "monsters", at: [0, 0] },
    ]),
    { maxRounds: 2, choose: () => ({ type: "endTurn" }) },
  );

describe("roles in a fight report", () => {
  it("every unit carries its role: leader, companion, or none for a monster", () => {
    const fight = won();
    expect(fight.units.map((u) => [u.id, u.role])).toEqual([
      ["p1", "leader"],
      ["p2", "companion"],
      ["m1", null],
    ]);
  });

  it("a character made without a role has none either", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0] },
    ]);
    const units = fightReport(state, []);
    expect(units.map((u) => u.role)).toEqual([null, null]);
    // No leader to speak of: the party is just its members.
    expect(partyReport(units)).toMatchObject({ size: 1, standing: 1, hpLeft: 1, leader: null });
    expect(partyReport(units).companions).toMatchObject({ ids: [], standing: 0 });
  });
});

describe("who did the party's work", () => {
  it("the leader's share is its part of the damage the party dealt to the monsters", () => {
    const { party, units } = won();
    expect(units.map((u) => u.damageToEnemies)).toEqual([20, 8, 8]);
    expect(party.damageToEnemies).toBe(28);
    expect(party.leader).toMatchObject({ ids: ["p1"], damageToEnemies: 20 });
    expect(party.leader!.damageShare).toBeCloseTo(20 / 28);
    expect(party.companions).toMatchObject({ ids: ["p2"], damageToEnemies: 8 });
    expect(party.companions.damageShare).toBeCloseTo(8 / 28);
  });

  it("the kill goes to whoever dealt the blow that took the monster out", () => {
    const { party, units } = won();
    expect(units.map((u) => u.kills)).toEqual([1, 0, 0]);
    expect(party.kills).toBe(1);
    expect(party.leader!.killShare).toBe(1);
    expect(party.companions.killShare).toBe(0);
  });

  it("who soaks: the damage the leader took against what its companions took", () => {
    const { party } = won();
    expect(party.damageTaken).toBe(8);
    expect(party.leader).toMatchObject({ damageTaken: 8, damageTakenShare: 1 });
    expect(party.companions).toMatchObject({ damageTaken: 0, damageTakenShare: 0 });
  });

  it("a party that did nothing has no shares to speak of", () => {
    const { party } = stalled();
    expect(party.leader).toMatchObject({
      damageToEnemies: 0,
      damageShare: null,
      killShare: null,
      damageTakenShare: null,
    });
    expect(party.companions).toMatchObject({ damageShare: null, killShare: null });
  });

  it("hurting your own side is not work: it counts as damage dealt, not as damage to enemies or a kill", () => {
    // Ground set on fire by the leader burns its own companion down.
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [3, 0] },
    ]);
    state.units.p2!.downed = true;
    const events: CombatEvent[] = [
      { type: "damaged", unit: "m1", amount: 5, hpAfter: 23, kind: "magic", source: "p1" },
      { type: "damaged", unit: "p2", amount: 28, hpAfter: 0, kind: "magic", source: "p1" },
      { type: "downed", unit: "p2" },
    ];
    const [p1] = fightReport(state, events);
    expect(p1).toMatchObject({ damageDealt: 33, damageToEnemies: 5, kills: 0 });
  });
});

describe("how the party ended up", () => {
  it("in a fight won the leader stands, with the HP the monsters left it", () => {
    const fight = won();
    expect(fight.winner).toBe("players");
    expect(fight.party).toMatchObject({ size: 2, standing: 2 });
    expect(fight.party.leader).toMatchObject({ downed: false, downedInRound: null });
    expect(fight.party.leader!.hpLeft).toBeCloseTo(20 / 28);
    expect(fight.party.companions.standing).toBe(1);
  });

  it("the fight is lost in the round the leader goes down, whatever its companion still does (D25)", () => {
    const fight = lost();
    expect(fight.winner).toBe("monsters");
    expect(fight.rounds).toBe(2);
    expect(fight.party.leader).toMatchObject({ downed: true, downedInRound: 2, hpLeft: 0 });
    expect(fight.party.companions.standing).toBe(1);
    expect(fight.party).toMatchObject({ size: 2, standing: 1 });
    // The leader took every blow, and dealt 8 of the party's 18 damage.
    expect(fight.party.leader!.damageTakenShare).toBe(1);
    expect(fight.party.leader!.damageShare).toBeCloseTo(8 / 18);
  });

  it("with several leaders, the party is down when the last one is", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: leader },
      { team: "monsters", at: [3, 0] },
    ]);
    state.units.p1!.downed = true;
    const first = fightReport(state, [
      { type: "roundStarted", round: 3, order: [] },
      { type: "downed", unit: "p1" },
    ]);
    expect(partyReport(first).leader).toMatchObject({ ids: ["p1", "p2"], downed: false });
    expect(partyReport(first).leader!.downedInRound).toBeNull();

    state.units.p2!.downed = true;
    const both = fightReport(state, [
      { type: "roundStarted", round: 3, order: [] },
      { type: "downed", unit: "p1" },
      { type: "roundStarted", round: 5, order: [] },
      { type: "downed", unit: "p2" },
    ]);
    expect(partyReport(both).leader).toMatchObject({ downed: true, downedInRound: 5 });
  });
});

describe("rules and reactions in a fight report", () => {
  const block = sureContent.skills.find((s) => s.reaction?.type === "block")!;
  const active = sureContent.skills.filter((s) => s.kind === "active").map((s) => s.id);

  it("every rule of a companion's loadout is listed in its order, the ones it never used with 0", () => {
    const [first, second] = active as [string, string];
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      {
        team: "players",
        at: [0, 1],
        spec: { ...companion, skills: { [first]: 1, [second]: 1 }, loadout: [second, first] },
      },
      { team: "monsters", at: [3, 0] },
    ]);
    const used: CombatEvent = {
      type: "skillUsed",
      unit: "p2",
      skill: first,
      target: hex(3, 0),
      area: [hex(3, 0)],
    };
    const p2 = fightReport(state, [used, used]).find((u) => u.id === "p2")!;
    expect(p2.loadout).toEqual([second, first]);
    expect(p2.skillsUsed).toEqual({ [second]: 0, [first]: 2 });
  });

  it("a block that fires is counted for the unit that blocked", () => {
    // The monster strikes the leader from the front, once.
    let state = startFight([
      { team: "players", at: [1, 0], spec: { ...leader, skills: { [block.id]: 1 } } },
      { team: "monsters", at: [0, 0] },
    ]);
    const events: CombatEvent[] = [];
    const mine = turnOf(state, "m1");
    const strike = act(mine.state, { type: "attack", target: "p1" });
    state = strike.state;
    events.push(...mine.events, ...strike.events);

    const [p1, m1] = fightReport(state, events);
    expect(p1!.reactions).toEqual({ [block.id]: 1 });
    expect(p1!.protections).toBe(0);
    expect(m1!.reactions).toEqual({});
  });

  it("a reaction for someone else counts as a reaction and as a protection", () => {
    // The companion steps in for its leader twice, and blocks for itself once.
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [1, 0] },
    ]);
    const units = fightReport(state, [
      { type: "reacted", unit: "p2", skill: "step-in", protects: "p1" },
      { type: "reacted", unit: "p2", skill: "step-in", protects: "p1" },
      { type: "reacted", unit: "p2", skill: block.id },
    ]);
    const p2 = units.find((u) => u.id === "p2")!;
    expect(p2.reactions).toEqual({ "step-in": 2, [block.id]: 1 });
    expect(p2.protections).toBe(2);
    expect(partyReport(units).companions.protections).toBe(2);
    expect(units.find((u) => u.id === "p1")!.reactions).toEqual({});
  });

  it("given the game data, a reaction a unit has that never fired is listed with 0", () => {
    const state = startFight([
      { team: "players", at: [1, 0], spec: { ...companion, skills: { [block.id]: 1 } } },
      { team: "monsters", at: [0, 0] },
    ]);
    expect(fightReport(state, [], sureContent)[0]!.reactions).toEqual({ [block.id]: 0 });
    expect(fightReport(state, [])[0]!.reactions).toEqual({});
  });
});

describe("a pairing summed up for the leader and its companions", () => {
  const results = [won(), lost(), stalled()];
  const summary = summarizeFights("arena", "duo", results);

  it("tells the losses by a leader down from the fights stopped at the round limit", () => {
    expect(summary).toMatchObject({ fights: 3, wins: 1, losses: 1, draws: 0, timeouts: 1 });
    expect(summary.leader).toMatchObject({ ids: ["p1"], downs: 1 });
    expect(summary.leader!.downRate).toBeCloseTo(1 / 3);
  });

  it("gives the round the leader went down in, on average over the fights it went down in", () => {
    expect(summary.leader!.avgDownRound).toBe(2);
    expect(summarizeFights("arena", "duo", [won()]).leader!.avgDownRound).toBeNull();
  });

  it("gives the leader's HP left on average in the fights won only", () => {
    expect(summary.leader!.avgHpLeftInWins).toBeCloseTo(20 / 28);
    expect(summarizeFights("arena", "duo", [lost(), stalled()]).leader!.avgHpLeftInWins).toBeNull();
  });

  it("gives the leader's share of all the damage the party dealt over the fights", () => {
    // 20 of 28 in the fight won, 8 of 18 in the fight lost, nothing in the third.
    expect(summary.leader!.damageShare).toBeCloseTo(28 / 46);
    expect(summary.companions.damageShare).toBeCloseTo(18 / 46);
    expect(summary.leader!.damageToEnemies).toBeCloseTo(28 / 3);
    expect(summary.leader!.killShare).toBe(1);
    expect(summary.companions.killShare).toBe(0);
  });

  it("says who soaked: the leader took 8 and 16, its companion nothing", () => {
    expect(summary.leader!.damageTaken).toBeCloseTo(24 / 3);
    expect(summary.leader!.damageTakenShare).toBe(1);
    expect(summary.companions).toMatchObject({ damageTaken: 0, damageTakenShare: 0 });
  });

  it("counts the companions still standing at the end, on average", () => {
    expect(summary.companions).toMatchObject({ ids: ["p2"], avgStanding: 1 });
    const fallen = lost();
    fallen.party.companions.standing = 0;
    expect(summarizeFights("arena", "duo", [won(), fallen]).companions.avgStanding).toBe(0.5);
  });

  it("gives each unit its role, its rules, and its share of its side's work", () => {
    const [p1, p2, m1] = summary.units as [
      (typeof summary.units)[number],
      (typeof summary.units)[number],
      (typeof summary.units)[number],
    ];
    expect([p1.role, p2.role, m1.role]).toEqual(["leader", "companion", null]);
    expect(p1.damageShare).toBeCloseTo(28 / 46);
    expect(p2.damageShare).toBeCloseTo(18 / 46);
    expect(p1.damageShare! + p2.damageShare!).toBeCloseTo(1);
    expect(p1.damageTakenShare).toBe(1);
    // The one monster did all of the monsters' work.
    expect(m1).toMatchObject({ damageShare: 1, killShare: 1, damageTakenShare: 1 });
    expect(p1.damageToEnemies).toBeCloseTo(28 / 3);
    expect(p1.downRate).toBeCloseTo(summary.leader!.downRate);
  });

  it("averages per fight how often each rule was used and each reaction fired", () => {
    const [first, second] = [won(), won()];
    const p2 = (fight: FightResult) => fight.units.find((u) => u.id === "p2")!;
    Object.assign(p2(first), {
      loadout: ["finish", "cover"],
      skillsUsed: { finish: 3, cover: 0 },
      reactions: { "step-in": 2 },
      protections: 2,
    });
    Object.assign(p2(second), {
      loadout: ["finish", "cover"],
      skillsUsed: { finish: 0, cover: 0 },
      reactions: { "step-in": 1 },
      protections: 1,
    });
    first.party = partyReport(first.units);
    second.party = partyReport(second.units);
    const both = summarizeFights("arena", "duo", [first, second]);
    expect(both.units.find((u) => u.id === "p2")).toMatchObject({
      loadout: ["finish", "cover"],
      skillsUsed: { finish: 1.5, cover: 0 },
      reactions: { "step-in": 1.5 },
      protections: 1.5,
    });
    expect(both.companions.protections).toBe(1.5);
  });

  it("a party without a leader has no leader numbers", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0] },
    ]);
    const units = fightReport(state, []);
    const fight: FightResult = {
      winner: "draw",
      timedOut: true,
      rounds: 1,
      commands: 0,
      stalls: 0,
      state,
      events: [],
      notes: { statusSources: {}, attacksPassed: {}, stalls: {} },
      units,
      party: partyReport(units),
      actionPoints: pointsByRole(units),
      combos: comboReport(sureContent, state, []),
    };
    expect(summarizeFights("arena", "nobody", [fight]).leader).toBeNull();
    expect(summarizeFights("arena", "nobody", []).leader).toBeNull();
  });
});

describe("the parties of the data, simulated", () => {
  const encounter = content.encounters[0]!.id;
  const fights = content.parties.map((party) =>
    simulateFight(
      content,
      encounterSetup(content, { encounter, party: partyBuilds(content, party.id), seed: 2 }),
    ),
  );

  it.each(content.parties.map((p, i) => [p.id, i] as const))(
    "%s: one leader, its companions, and their shares add up to the whole party's work",
    (id, i) => {
      const { party, units, state, events, notes } = fights[i]!;
      const members = content.parties.find((p) => p.id === id)!;
      expect(party.leader!.ids).toEqual(["p1"]);
      expect(party.companions.ids).toHaveLength(members.companions.length);
      expect(party.size).toBe(1 + members.companions.length);
      for (const key of ["damageToEnemies", "kills", "damageTaken"] as const) {
        expect(party.leader![key] + party.companions[key]).toBe(party[key]);
      }
      if (party.damageToEnemies > 0) {
        expect(party.leader!.damageShare! + party.companions.damageShare!).toBeCloseTo(1);
      }
      // The party's numbers are the unit reports', and those are the events'
      // and the notes taken while the fight was played.
      expect(party).toEqual(partyReport(units));
      expect(units).toEqual(fightReport(state, events, content, notes));
      // Without the data and the notes, only what they alone can say is
      // missing: reactions that never fired, what a companion's rules wait
      // for, and the attacks a unit passed up.
      for (const [n, bare] of fightReport(state, events).entries()) {
        const { reactions, ruleNeeds, actionPoints, ...rest } = units[n]!;
        expect(bare).toMatchObject(rest);
        expect(bare.reactions).toEqual(
          Object.fromEntries(Object.entries(reactions).filter(([, times]) => times > 0)),
        );
        expect(bare.ruleNeeds).toBeNull();
        expect(ruleNeeds === null).toBe(units[n]!.role !== "companion");
        expect(bare.actionPoints).toEqual({ ...actionPoints, attacksPassed: null, stalls: 0 });
      }
    },
  );

  it("a party lost exactly when its leader went down", () => {
    for (const fight of fights) {
      expect(fight.party.leader!.downed).toBe(fight.winner !== "players" && !fight.timedOut);
    }
  });

  it("every unit lists the skills it fought with: a companion every skill it learned, its loadout first (D30)", () => {
    for (const [i, party] of content.parties.entries()) {
      const builds = partyBuilds(content, party.id);
      for (const [n, unit] of fights[i]!.units.filter((u) => u.team === "players").entries()) {
        expect(unit.loadout).toEqual(buildUnitSpec(content, builds[n]!).loadout);
        expect(unit.loadout.slice(0, builds[n]!.loadout.length)).toEqual(builds[n]!.loadout);
        expect(Object.keys(unit.skillsUsed)).toEqual(expect.arrayContaining(unit.loadout));
      }
    }
  });
});

describe("a party put together for the occasion", () => {
  const encounter = content.encounters[0]!.id;
  const starter = content.parties[0]!;
  const seeds = [1, 2];

  it("plays like the same party from the data, under the name it is given", () => {
    const mine = simulateMatchup(content, {
      encounter,
      party: { id: "mine", builds: partyBuilds(content, starter.id) },
      seeds,
    });
    const theirs = simulateMatchup(content, { encounter, party: starter.id, seeds });
    expect(mine).toEqual({ ...theirs, party: "mine" });
  });

  it("can be a leader going alone: no companions, all the work is the leader's", () => {
    const [alone] = partyBuilds(content, starter.id);
    const summary = simulateMatchup(content, {
      encounter,
      party: { id: "alone", builds: [alone!] },
      seeds,
    });
    expect(summary).toMatchObject({ party: "alone", partySize: 1 });
    expect(summary.companions).toMatchObject({ ids: [], avgStanding: 0, damageShare: 0 });
    expect(summary.leader!.damageShare).toBe(1);
  });

  it("can be played next to parties from the data in one batch", () => {
    const batch = simulateBatch(content, {
      encounters: [encounter],
      parties: [starter.id, { id: "mine", builds: partyBuilds(content, starter.id) }],
      seeds: 1,
    });
    expect(batch.map((m) => [m.encounter, m.party])).toEqual([
      [encounter, starter.id],
      [encounter, "mine"],
    ]);
    expect(batch[1]).toEqual({ ...batch[0], party: "mine" });
  });

  it("needs somebody in it", () => {
    expect(() =>
      simulateMatchup(content, { encounter, party: { id: "empty", builds: [] }, seeds }),
    ).toThrow('the party "empty" has nobody in it');
  });
});
