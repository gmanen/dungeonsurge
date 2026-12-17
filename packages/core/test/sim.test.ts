import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  attackBlocker,
  encounterSetup,
  fightReport,
  partyBuilds,
  simulateBatch,
  simulateFight,
  simulateMatchup,
  summarizeFights,
  type CombatEvent,
  type FightResult,
} from "../src/index.ts";
import { act, content, eventsOf, startFight, sureContent } from "./helpers.ts";

const SEEDS = Array.from({ length: 10 }, (_, i) => i + 1);
const encounterIds = content.encounters.map((e) => e.id);
const partyIds = content.parties.map((p) => p.id);
const pairings = encounterIds.flatMap((encounter) =>
  partyIds.map((party) => [encounter, party] as const),
);

const fight = (encounter: string, party: string, seed: number): FightResult =>
  simulateFight(
    content,
    encounterSetup(content, { encounter, party: partyBuilds(content, party), seed }),
  );

const total = (events: CombatEvent[], type: "damaged" | "healed") =>
  eventsOf(events, type).reduce((sum, e) => sum + e.amount, 0);

describe("auto-played fights", () => {
  // `simulateFight` throws on a command the engine refuses, so a fight that
  // returns was played with legal commands only.
  it.each(pairings)(
    "%s against the %s party ends on ten seeds: no illegal command, no timeout, no stalled turn",
    (encounter, party) => {
      for (const seed of SEEDS) {
        const result = fight(encounter, party, seed);
        const where = `${encounter} x ${party}, seed ${seed}`;
        expect(result.timedOut, `${where} never ended`).toBe(false);
        expect(result.stalls, `${where}: a unit kept giving commands until it was stopped`).toBe(0);
        expect(["players", "monsters", "draw"], where).toContain(result.winner);
        expect(result.state.winner, where).toBe(result.winner);
        expect(result.rounds, where).toBeGreaterThan(0);

        // Somebody is always left standing on the winning side. The monsters
        // are beaten when none stands; the party when its leader is down,
        // whatever its companions still do (D25).
        const standing = (team: string) =>
          result.units.filter((u) => u.team === team && !u.downed).length;
        const leaderUp = Object.values(result.state.units).some(
          (u) => u.role === "leader" && !u.downed,
        );
        if (result.winner === "players") expect(standing("monsters"), where).toBe(0);
        if (result.winner === "monsters") expect(leaderUp, where).toBe(false);
        if (result.winner === "players") expect(leaderUp, where).toBe(true);
        if (result.winner !== "draw") expect(standing(result.winner), where).toBeGreaterThan(0);
      }
    },
    120_000,
  );

  it("replay exactly from the same seed", () => {
    const first = fight("goblin-camp", "starter", 7);
    const again = fight("goblin-camp", "starter", 7);
    expect(again.events).toEqual(first.events);
    expect(again.units).toEqual(first.units);
    expect(fight("goblin-camp", "starter", 8).events).not.toEqual(first.events);
  });

  it("stop as a draw at the round limit", () => {
    const setup = encounterSetup(content, {
      encounter: "rat-cellar",
      party: partyBuilds(content, "starter"),
      seed: 1,
    });
    const idle = simulateFight(content, setup, {
      maxRounds: 3,
      choose: () => ({ type: "endTurn" }),
    });
    expect(idle).toMatchObject({ winner: "draw", timedOut: true, rounds: 3, stalls: 0 });
    expect(idle.commands).toBe(3 * setup.units.length);
    expect(idle.units.every((u) => u.damageTaken === 0 && !u.downed)).toBe(true);
  });

  it("refuse to go on after an illegal command, and say which", () => {
    const setup = encounterSetup(content, {
      encounter: "rat-cellar",
      party: partyBuilds(content, "starter"),
      seed: 1,
    });
    expect(() =>
      simulateFight(content, setup, { choose: () => ({ type: "attack", target: "nobody" }) }),
    ).toThrow(/illegal command.*nobody/);
  });
});

describe("fight reports", () => {
  it("count what a unit did: strikes, damage, kills and when the target went down", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: { name: "Brakk" } },
      { team: "monsters", at: [1, 0], spec: { name: "Rat" } },
    ]);
    const events: CombatEvent[] = [];
    // Both strike whenever it is their turn, until one is down.
    for (let i = 0; i < 100 && state.winner === null; i++) {
      const me = state.units[state.turn!.unit]!;
      const target = me.id === "p1" ? "m1" : "p1";
      const command =
        attackBlocker(state) === null
          ? ({ type: "attack", target } as const)
          : ({ type: "endTurn" } as const);
      const step = act(state, command);
      state = step.state;
      events.push(...step.events);
    }
    expect(state.winner).not.toBeNull();

    const [p1, m1] = fightReport(state, events) as [
      FightResult["units"][number],
      FightResult["units"][number],
    ];
    expect([p1.id, m1.id]).toEqual(["p1", "m1"]);
    expect(p1.name).toBe("Brakk");

    const strikes = eventsOf(events, "attacked");
    expect(p1.attacks).toBe(strikes.filter((e) => e.unit === "p1").length);
    expect(p1.hits).toBe(p1.attacks); // sureContent: every attack hits
    expect(p1.damageDealt).toBe(m1.damageTaken);
    expect(m1.damageDealt).toBe(p1.damageTaken);
    expect(p1.damageDealt + m1.damageDealt).toBe(total(events, "damaged"));

    const [loser, winner] = p1.downed ? [p1, m1] : [m1, p1];
    expect(loser.downed).toBe(true);
    expect(loser.hp).toBe(0);
    expect(loser.downedInRound).toBe(state.round);
    expect(loser.damageTaken).toBe(loser.maxHp);
    expect(winner.kills).toBe(1);
    expect(winner.downed).toBe(false);
    expect(winner.downedInRound).toBeNull();
    expect(winner.hp).toBe(winner.maxHp - winner.damageTaken);
  });

  it("count healing for the healer and for the healed, and each skill used", () => {
    // A skill invented for the test: the report reads events, not skill ids.
    const c = JSON.parse(JSON.stringify(sureContent)) as Content;
    c.skills.push({
      id: "mend",
      name: "Mend",
      kind: "active",
      maxLevel: 1,
      prerequisites: [],
      description: "Heals an ally.",
      targeting: { target: "ally", range: 3, area: { shape: "single", size: 0 } },
      cooldown: 1,
      attributes: { heal: { base: 4, perLevel: 0 } },
      effects: [{ type: "heal", amount: "heal" }],
    });
    let state = startFight(
      [
        { team: "players", at: [0, 0], spec: { name: "Brakk" } },
        { team: "monsters", at: [1, 0], spec: { name: "Rat" } },
        {
          team: "monsters",
          at: [2, 0],
          spec: { name: "Priest", skills: { mend: 1 }, loadout: ["mend"] },
        },
      ],
      { content: c },
    );
    const events: CombatEvent[] = [];
    const play = (unit: string, command: Parameters<typeof act>[1]) => {
      for (let i = 0; i < 20 && state.turn?.unit !== unit; i++) {
        const skipped = act(state, { type: "endTurn" }, c);
        state = skipped.state;
        events.push(...skipped.events);
      }
      const step = act(state, command, c);
      state = step.state;
      events.push(...step.events);
    };
    play("p1", { type: "attack", target: "m1" });
    play("m2", { type: "skill", skill: "mend", target: { q: 1, r: 0 } });

    const report = fightReport(state, events);
    const rat = report.find((u) => u.id === "m1")!;
    const priest = report.find((u) => u.id === "m2")!;
    const healed = total(events, "healed");
    expect(healed).toBeGreaterThan(0);
    expect(priest.healingDone).toBe(healed);
    expect(rat.healingReceived).toBe(healed);
    expect(priest.skillsUsed).toEqual({ mend: 1 });
    expect(rat.hp).toBe(rat.maxHp - rat.damageTaken + rat.healingReceived);
    // Players come first, then monsters, each in id order.
    expect(report.map((u) => u.id)).toEqual(["p1", "m1", "m2"]);
  });

  it.each(pairings)("add up with the events of a whole fight (%s, %s)", (encounter, party) => {
    const result = fight(encounter, party, 3);
    const sum = (pick: (u: FightResult["units"][number]) => number) =>
      result.units.reduce((n, u) => n + pick(u), 0);

    expect(sum((u) => u.damageTaken)).toBe(total(result.events, "damaged"));
    expect(sum((u) => u.healingReceived)).toBe(total(result.events, "healed"));
    // Damage and healing with no author (none today) would show up as a gap here.
    expect(sum((u) => u.damageDealt)).toBeLessThanOrEqual(sum((u) => u.damageTaken));
    expect(sum((u) => u.healingDone)).toBeLessThanOrEqual(sum((u) => u.healingReceived));
    expect(sum((u) => Object.values(u.skillsUsed).reduce((a, b) => a + b, 0))).toBe(
      eventsOf(result.events, "skillUsed").length,
    );
    expect(sum((u) => u.attacks)).toBe(eventsOf(result.events, "attacked").length);
    const reacted = eventsOf(result.events, "reacted");
    expect(sum((u) => Object.values(u.reactions).reduce((a, b) => a + b, 0))).toBe(reacted.length);
    expect(sum((u) => u.protections)).toBe(
      reacted.filter((e) => e.protects !== undefined && e.protects !== e.unit).length,
    );
    // Work is what a unit does to the other side: never more than all it dealt.
    for (const unit of result.units) {
      expect(unit.damageToEnemies).toBeLessThanOrEqual(unit.damageDealt);
    }
    expect(sum((u) => (u.downed ? 1 : 0))).toBe(eventsOf(result.events, "downed").length);
    expect(sum((u) => u.kills)).toBeLessThanOrEqual(eventsOf(result.events, "downed").length);
    expect(result.rounds).toBe(eventsOf(result.events, "roundStarted").at(-1)!.round);

    for (const unit of result.units) {
      const inState = result.state.units[unit.id]!;
      expect(unit).toMatchObject({ hp: inState.hp, maxHp: inState.maxHp, downed: inState.downed });
      expect(unit.downedInRound === null).toBe(!unit.downed);
      expect(unit.hits).toBeLessThanOrEqual(unit.attacks);
    }

    // Action points (D29): what a unit spent is the price of what it did, and
    // every point it had was either spent or left at the end of a turn.
    const skills = new Map(content.skills.map((s) => [s.id, s]));
    for (const unit of result.units) {
      const points = unit.actionPoints;
      const where = `${unit.id} ${unit.name}`;
      const skillUses = Object.values(unit.skillsUsed).reduce((a, b) => a + b, 0);
      const skillCosts = Object.entries(unit.skillsUsed).reduce(
        (n, [id, times]) => n + times * (skills.get(id)?.cost?.ap ?? 0),
        0,
      );
      expect(points.skillUses, where).toBe(skillUses);
      expect(points.basicAttacks, where).toBeLessThanOrEqual(unit.attacks);
      expect(points.spent, where).toBe(
        skillCosts + points.basicAttacks * result.state.units[unit.id]!.attack.ap,
      );
      expect(points.available, where).toBe(points.spent + points.unspent);
      expect(points.idleTurns, where).toBeLessThanOrEqual(points.turns);
      expect(points.attacksPassed, where).toBeLessThanOrEqual(points.turns);
      expect(points.turns, where).toBeLessThanOrEqual(
        eventsOf(result.events, "turnStarted").filter((e) => e.unit === unit.id).length,
      );
    }
    expect(sum((u) => u.actionPoints.stalls)).toBe(result.stalls);
    const byRole = result.actionPoints;
    expect(
      (byRole.leader?.spent ?? 0) + (byRole.companions?.spent ?? 0) + (byRole.monsters?.spent ?? 0),
    ).toBe(sum((u) => u.actionPoints.spent));

    // Setups and payoffs (D28): every payoff the events announce is counted once.
    expect(result.combos.payoffs.reduce((n, p) => n + p.times, 0)).toBe(
      eventsOf(result.events, "paidOff").length,
    );
    for (const setup of result.combos.setups) {
      expect(setup.used).toBeLessThanOrEqual(setup.laid);
      expect(setup.laid).toBe(
        result.units.find((u) => u.id === setup.unit)!.skillsUsed[setup.skill],
      );
    }
    // Every status of the fight has its source written down, unless it was gone by the end of its command.
    const applied = result.events.flatMap((e, i) => (e.type === "statusApplied" ? [i] : []));
    for (const at of Object.keys(result.notes.statusSources)) {
      expect(applied).toContain(Number(at));
    }
  });
});

describe("batches", () => {
  it("summarise a pairing: wins, length and survivors", () => {
    const seeds = [1, 2, 3, 4, 5];
    const results = seeds.map((seed) => fight("goblin-camp", "starter", seed));
    const summary = simulateMatchup(content, { encounter: "goblin-camp", party: "starter", seeds });
    expect(summary).toEqual(summarizeFights("goblin-camp", "starter", results));

    const players = (r: FightResult) => r.units.filter((u) => u.team === "players");
    const mean = (pick: (r: FightResult) => number) =>
      results.reduce((n, r) => n + pick(r), 0) / results.length;

    expect(summary.fights).toBe(5);
    expect(summary.wins).toBe(results.filter((r) => r.winner === "players").length);
    expect(summary.wins + summary.losses + summary.draws + summary.timeouts).toBe(5);
    expect(summary.winRate).toBeCloseTo(summary.wins / 5);
    expect(summary.avgRounds).toBeCloseTo(mean((r) => r.rounds));
    expect(summary.partySize).toBe(partyBuilds(content, "starter").length);
    expect(summary.avgSurvivors).toBeCloseTo(
      mean((r) => players(r).filter((u) => !u.downed).length),
    );
    expect(summary.avgHpLeft).toBeGreaterThanOrEqual(0);
    expect(summary.avgHpLeft).toBeLessThanOrEqual(1);

    // One line per unit, with averages per fight.
    expect(summary.units.map((u) => u.id)).toEqual(results[0]!.units.map((u) => u.id));
    for (const unit of summary.units) {
      const reports = results.map((r) => r.units.find((u) => u.id === unit.id)!);
      expect(unit.damageDealt).toBeCloseTo(reports.reduce((n, u) => n + u.damageDealt, 0) / 5);
      expect(unit.downRate).toBeCloseTo(reports.filter((u) => u.downed).length / 5);
    }
  });

  it("a fight stopped at the round limit counts as a timeout, not as a loss", () => {
    const setup = encounterSetup(content, {
      encounter: "rat-cellar",
      party: partyBuilds(content, "starter"),
      seed: 1,
    });
    const idle = simulateFight(content, setup, {
      maxRounds: 2,
      choose: () => ({ type: "endTurn" }),
    });
    const summary = summarizeFights("rat-cellar", "starter", [idle]);
    expect(summary).toMatchObject({ fights: 1, wins: 0, losses: 0, draws: 0, timeouts: 1 });
    expect(summary.avgSurvivors).toBe(summary.partySize);
    expect(summary.avgHpLeft).toBe(1);
  });

  it("no fights, no numbers", () => {
    expect(summarizeFights("rat-cellar", "starter", [])).toMatchObject({
      fights: 0,
      winRate: 0,
      avgRounds: 0,
      avgSurvivors: 0,
      units: [],
    });
  });

  it("play every encounter with every party by default, in data order", () => {
    const batch = simulateBatch(content, { seeds: 1 });
    expect(batch.map((m) => [m.encounter, m.party])).toEqual(pairings);
    expect(batch.every((m) => m.fights === 1)).toBe(true);
  }, 60_000);

  it("play only the encounters, parties and seeds asked for", () => {
    const batch = simulateBatch(content, {
      encounters: ["rat-cellar"],
      parties: ["starter"],
      seeds: [11, 12, 13],
    });
    expect(batch).toHaveLength(1);
    expect(batch[0]).toEqual(
      simulateMatchup(content, { encounter: "rat-cellar", party: "starter", seeds: [11, 12, 13] }),
    );
    expect(() => simulateBatch(content, { encounters: ["moon"], seeds: 1 })).toThrow(
      /unknown encounter "moon"/,
    );
    expect(() => simulateBatch(content, { parties: ["nobody"], seeds: 1 })).toThrow(
      /unknown party "nobody"/,
    );
  });

  it("the easy fights are easier than the hard ones for the starter party", () => {
    // Not a balance target, only a guard: the two tiers must not be upside down.
    const levels = [...new Set(content.encounters.map((e) => e.recommendedLevel ?? 0))].sort(
      (a, b) => a - b,
    );
    expect(levels.length).toBeGreaterThanOrEqual(2);
    const winRate = (level: number) => {
      const ids = content.encounters.filter((e) => (e.recommendedLevel ?? 0) === level);
      const batch = simulateBatch(content, {
        encounters: ids.map((e) => e.id),
        parties: ["starter"],
        seeds: SEEDS,
      });
      return batch.reduce((n, m) => n + m.winRate, 0) / batch.length;
    };
    expect(winRate(levels[0]!)).toBeGreaterThan(winRate(levels.at(-1)!));
  }, 60_000);
});
