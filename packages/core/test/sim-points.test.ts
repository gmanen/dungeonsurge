/**
 * What the simulator says about action points (D29): what a unit's turns
 * gave it, what it paid for, what it left unspent. The figures are read from
 * a fight's events, so most tests here write the events of a turn by hand;
 * the last ones play tiny scripted fights.
 */
import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  actionPointUse,
  attackBlocker,
  DEFAULT_MAX_TURN_COMMANDS,
  fightReport,
  hex,
  pointRates,
  pointsByRole,
  simulateFight,
  summarizeFights,
  sumPoints,
  type CombatEvent,
  type CombatSetup,
  type CombatState,
  type Command,
  type UnitId,
} from "../src/index.ts";
import { contentWith, spec, startFight, stats, sureContent, type Placement } from "./helpers.ts";

// One turn, event by event.
const turn = (unit: UnitId, actionPoints: number): CombatEvent => ({
  type: "turnStarted",
  unit,
  actionPoints,
});
const left = (unit: UnitId, actionPoints: number): CombatEvent => ({
  type: "actionPointsChanged",
  unit,
  actionPoints,
});
const strike = (unit: UnitId, target: UnitId): CombatEvent => ({
  type: "attacked",
  unit,
  target,
  hit: true,
  crit: false,
});
const skill = (unit: UnitId, id = "cleave"): CombatEvent => ({
  type: "skillUsed",
  unit,
  skill: id,
  target: hex(1, 0),
  area: [hex(1, 0)],
});
const status = (unit: UnitId, id: string): CombatEvent => ({
  type: "statusApplied",
  unit,
  status: id,
  turns: 1,
  potency: 1,
});
const end = (unit: UnitId): CombatEvent => ({ type: "turnEnded", unit });

const pointsOf = (events: CombatEvent[], unit: UnitId, content?: Content) =>
  actionPointUse(events, content).get(unit)!;

describe("action points read from the events of a turn", () => {
  it("a unit that attacks once with 6 points left half of them unspent", () => {
    const use = pointsOf([turn("p1", 6), left("p1", 3), strike("p1", "m1"), end("p1")], "p1");
    expect(use).toMatchObject({
      turns: 1,
      available: 6,
      spent: 3,
      unspent: 3,
      basicAttacks: 1,
      skillUses: 0,
      idleTurns: 0,
    });
    expect(pointRates(use)).toMatchObject({
      availablePerTurn: 6,
      spentPerTurn: 3,
      unspentShare: 0.5,
      attacksPerTurn: 1,
      skillsPerTurn: 0,
      actionsPerTurn: 1,
    });
  });

  it("a unit that attacks twice with 6 points spent them all", () => {
    const use = pointsOf(
      [
        turn("p1", 6),
        left("p1", 3),
        strike("p1", "m1"),
        left("p1", 0),
        strike("p1", "m1"),
        end("p1"),
      ],
      "p1",
    );
    expect(use).toMatchObject({ available: 6, spent: 6, unspent: 0, basicAttacks: 2 });
    expect(pointRates(use).unspentShare).toBe(0);
  });

  it("a skill's cost is spent, and the strikes of the skill are not basic attacks", () => {
    // A sweep for 4 points and some mana that strikes two enemies, then nothing with the 2 left.
    const use = pointsOf(
      [
        turn("p1", 6),
        left("p1", 2),
        { type: "manaChanged", unit: "p1", mana: 3 },
        skill("p1"),
        strike("p1", "m1"),
        strike("p1", "m2"),
        end("p1"),
      ],
      "p1",
    );
    expect(use).toMatchObject({ spent: 4, unspent: 2, basicAttacks: 0, skillUses: 1 });
    expect(pointRates(use)).toMatchObject({ attacksPerTurn: 0, skillsPerTurn: 1 });
  });

  it("a skill then a basic attack in one turn are two actions", () => {
    const use = pointsOf(
      [
        turn("p1", 6),
        left("p1", 3),
        skill("p1"),
        strike("p1", "m1"),
        left("p1", 0),
        strike("p1", "m1"),
        end("p1"),
      ],
      "p1",
    );
    expect(use).toMatchObject({ spent: 6, unspent: 0, basicAttacks: 1, skillUses: 1 });
    expect(pointRates(use).actionsPerTurn).toBe(2);
  });

  it("a monster that walks up and pays for nothing left every point: an idle turn", () => {
    const walk: CombatEvent = { type: "moved", unit: "m1", path: [hex(3, 0), hex(2, 0)] };
    const use = pointsOf([turn("m1", 4), walk, end("m1"), turn("m1", 4), end("m1")], "m1");
    expect(use).toMatchObject({ turns: 2, available: 8, spent: 0, unspent: 8, idleTurns: 2 });
    expect(pointRates(use)).toMatchObject({ unspentShare: 1, idleTurnShare: 1, actionsPerTurn: 0 });
  });

  it("a turn the unit is stunned through gives no points, and is not an idle turn", () => {
    const use = pointsOf([turn("p1", 0), end("p1")], "p1");
    expect(use).toMatchObject({ turns: 1, available: 0, unspent: 0, idleTurns: 0 });
    expect(pointRates(use)).toMatchObject({ availablePerTurn: 0, unspentShare: null });
  });

  it("points a payoff gives back can be spent again: they count as available, and as refunded", () => {
    // A blow for 3 pays off and gives 2 back; a basic attack for 3 follows, 2 are left.
    const use = pointsOf(
      [
        turn("p1", 6),
        left("p1", 3),
        skill("p1", "telling-blow"),
        strike("p1", "m1"),
        { type: "paidOff", unit: "p1", skill: "telling-blow", on: "m1", statuses: ["weak"] },
        left("p1", 5),
        left("p1", 2),
        strike("p1", "m1"),
        end("p1"),
      ],
      "p1",
    );
    expect(use).toMatchObject({ available: 8, spent: 6, unspent: 2, refunded: 2 });
  });

  it("points a stun takes in the middle of a turn are neither spent nor left unspent", () => {
    // It attacks for 3, the guard's counter stuns it: the other 3 are simply gone.
    const use = pointsOf(
      [
        turn("m1", 6),
        left("m1", 3),
        strike("m1", "p1"),
        strike("p2", "m1"),
        status("m1", "stunned"),
        left("m1", 0),
        end("m1"),
      ],
      "m1",
    );
    expect(use).toMatchObject({ available: 3, spent: 3, unspent: 0, basicAttacks: 1 });
  });

  it("a status that takes points as the turn starts leaves less to spend", () => {
    // Dazed by the ground it stands on: 6 points become 4, an attack takes 3, 1 is left.
    const use = pointsOf(
      [
        turn("p1", 6),
        status("p1", "dazed"),
        { type: "damaged", unit: "p1", amount: 2, hpAfter: 20, kind: "magic" },
        left("p1", 4),
        left("p1", 1),
        strike("p1", "m1"),
        end("p1"),
      ],
      "p1",
    );
    expect(use).toMatchObject({ available: 4, spent: 3, unspent: 1 });
  });

  it("the points left when the fight ends in the middle of a turn are nobody's waste", () => {
    const use = pointsOf(
      [
        turn("p1", 6),
        left("p1", 3),
        strike("p1", "m1"),
        { type: "downed", unit: "m1" },
        { type: "combatEnded", winner: "players" },
      ],
      "p1",
    );
    expect(use).toMatchObject({ turns: 1, available: 3, spent: 3, unspent: 0, idleTurns: 0 });
  });

  it("nor are the points of a unit that goes down as its turn starts", () => {
    const events = [
      turn("m1", 4),
      { type: "damaged", unit: "m1", amount: 3, hpAfter: 0, kind: "magic" } as const,
      { type: "downed", unit: "m1" } as const,
      turn("p1", 6),
      end("p1"),
    ];
    // Not a turn it played: it counts for nothing in what the unit does per turn.
    expect(pointsOf(events, "m1")).toMatchObject({ turns: 0, available: 0, unspent: 0 });
    expect(pointsOf(events, "p1")).toMatchObject({ turns: 1, available: 6, unspent: 6 });
  });

  it("a guard's counter is a basic attack of nobody", () => {
    // m1 attacks p1; p2 guards and strikes back during m1's turn.
    const events = [
      turn("m1", 3),
      left("m1", 0),
      strike("m1", "p1"),
      { type: "reacted", unit: "p2", skill: "guard" } as const,
      strike("p2", "m1"),
      end("m1"),
    ];
    const uses = actionPointUse(events);
    expect(uses.get("m1")).toMatchObject({ basicAttacks: 1, spent: 3 });
    expect(uses.has("p2")).toBe(false);
  });

  describe("points a status takes in the middle of a skill", () => {
    // A sweep for 4 points; the first enemy's guard strikes back and dazes
    // the user (1 point gone); the sweep then strikes its second enemy.
    const dazedMidSkill = [
      turn("p1", 6),
      left("p1", 2),
      skill("p1"),
      strike("p1", "m1"),
      strike("m2", "p1"),
      status("p1", "dazed"),
      left("p1", 1),
      strike("p1", "m3"),
      end("p1"),
    ];
    const withDaze = contentWith((c) => {
      c.statuses.push({
        id: "dazed",
        name: "Dazed",
        color: "#888888",
        description: "Fewer action points.",
        polarity: "debuff",
        rules: [{ type: "actionPoints", perPotency: -1 }],
      });
    });

    it("are not the price of its next strike, given the data that says the status takes points", () => {
      expect(pointsOf(dazedMidSkill, "p1", withDaze)).toMatchObject({
        available: 5,
        spent: 4,
        unspent: 1,
        basicAttacks: 0,
        skillUses: 1,
      });
    });

    it("are read as a basic attack without the data: the one guess the events leave", () => {
      expect(pointsOf(dazedMidSkill, "p1")).toMatchObject({ spent: 5, basicAttacks: 1 });
    });

    it("a status that takes no points changes nothing: a buff, then an attack, is an attack", () => {
      const events = [
        turn("p1", 6),
        left("p1", 4),
        skill("p1", "blessing"),
        status("p1", "blessed"),
        left("p1", 1),
        strike("p1", "m1"),
        end("p1"),
      ];
      for (const content of [sureContent, undefined]) {
        expect(pointsOf(events, "p1", content)).toMatchObject({
          spent: 5,
          unspent: 1,
          basicAttacks: 1,
          skillUses: 1,
        });
      }
    });
  });

  it("several units, or several fights, add up; one unknown makes the sum unknown", () => {
    const a = pointsOf([turn("p1", 6), left("p1", 3), strike("p1", "m1"), end("p1")], "p1");
    const b = pointsOf([turn("p2", 6), end("p2")], "p2");
    const both = sumPoints([
      { ...a, attacksPassed: 1 },
      { ...b, attacksPassed: 0 },
    ]);
    expect(both).toMatchObject({
      turns: 2,
      available: 12,
      spent: 3,
      unspent: 9,
      idleTurns: 1,
      attacksPassed: 1,
    });
    expect(pointRates(both)).toMatchObject({
      unspentShare: 0.75,
      idleTurnShare: 0.5,
      attacksPassedShare: 0.5,
    });
    // The events alone do not say what was in reach when a turn ended.
    expect(a.attacksPassed).toBeNull();
    expect(sumPoints([a, { ...b, attacksPassed: 0 }]).attacksPassed).toBeNull();
    expect(pointRates(a).attacksPassedShare).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tiny scripted fights

const attackPoints = sureContent.rules.combat.actionPoints.attack;
const turnPoints = sureContent.rules.combat.actionPoints.perTurn;

const setupOf = (units: Placement[]): CombatSetup => ({
  seed: 1,
  arenaRadius: 5,
  blocked: [],
  units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
});

/** The units named strike their prey whenever they can pay for it; everyone else ends its turn. */
const brawl =
  (prey: Record<string, string>) =>
  (_content: Content, state: CombatState): Command => {
    const target = prey[state.turn!.unit];
    return target !== undefined && attackBlocker(state) === null && !state.units[target]!.downed
      ? { type: "attack", target }
      : { type: "endTurn" };
  };

/** A leader and a companion next to a monster with HP to spare, for two rounds. */
const skirmish = (prey: Record<string, string>, monster: Parameters<typeof spec>[0] = {}) =>
  simulateFight(
    sureContent,
    setupOf([
      { team: "players", at: [-1, 0], spec: { role: "leader", ...stats({ con: 50 }) } },
      { team: "players", at: [0, -1], spec: { role: "companion", ...stats({ con: 50 }) } },
      {
        team: "monsters",
        at: [0, 0],
        spec: { kind: "monster", ...stats({ con: 50 }), ...monster },
      },
    ]),
    { maxRounds: 2, choose: brawl(prey) },
  );

describe("action points in a simulated fight", () => {
  it("a turn's points pay for as many attacks as they cover: two for a character, one for a monster with 4", () => {
    expect([turnPoints, attackPoints]).toEqual([6, 3]);
    const fight = skirmish({ p1: "m1", m1: "p1" }, { actionPoints: 4 });
    const [p1, , m1] = fight.units;
    expect(p1!.actionPoints).toMatchObject({
      turns: 2,
      available: 12,
      spent: 12,
      unspent: 0,
      basicAttacks: 4,
    });
    // 4 points, an attack for 3: one point is left every turn, a quarter of what it had.
    expect(m1!.actionPoints).toMatchObject({ turns: 2, available: 8, spent: 6, unspent: 2 });
    expect(pointRates(m1!.actionPoints).unspentShare).toBe(0.25);
    expect(m1!.actionPoints.idleTurns).toBe(0);
  });

  it("a unit that ends its turns next to an enemy with its points unspent passed up an attack each turn", () => {
    const fight = skirmish({ p1: "m1" });
    const [p1, p2, m1] = fight.units;
    expect(p2!.actionPoints).toMatchObject({
      turns: 2,
      unspent: 12,
      idleTurns: 2,
      attacksPassed: 2,
    });
    expect(m1!.actionPoints).toMatchObject({ unspent: 12, idleTurns: 2, attacksPassed: 2 });
    // The leader spent everything: it had no attack left to pass up.
    expect(p1!.actionPoints).toMatchObject({ unspent: 0, attacksPassed: 0 });
  });

  it("an attack out of reach is not one it passed up", () => {
    const fight = simulateFight(
      sureContent,
      setupOf([
        { team: "players", at: [-3, 0], spec: { role: "leader" } },
        { team: "monsters", at: [3, 0] },
      ]),
      { maxRounds: 1, choose: () => ({ type: "endTurn" }) },
    );
    for (const unit of fight.units) {
      expect(unit.actionPoints).toMatchObject({ idleTurns: 1, attacksPassed: 0 });
    }
  });

  it("is given by part in the fight: the leader, its companions together, the monsters together", () => {
    const fight = skirmish({ p1: "m1", m1: "p1" });
    const [p1, p2, m1] = fight.units;
    expect(fight.actionPoints).toEqual({
      leader: p1!.actionPoints,
      companions: p2!.actionPoints,
      monsters: m1!.actionPoints,
    });
    expect(fight.actionPoints).toEqual(pointsByRole(fight.units));
    expect(fight.actionPoints.leader).toMatchObject({ spent: 12, unspent: 0 });
    expect(fight.actionPoints.companions).toMatchObject({ spent: 0, unspent: 12 });
  });

  it("a turn the round limit cut off before anything was done is not a turn played", () => {
    // Two rounds: the third starts, and the fight is stopped there.
    const fight = skirmish({});
    expect(fight.events.filter((e) => e.type === "turnStarted")).toHaveLength(7);
    expect(fight.units.map((u) => u.actionPoints.turns)).toEqual([2, 2, 2]);
  });

  it("a part nobody plays has no action points to speak of", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0] },
    ]);
    const points = pointsByRole(fightReport(state, []));
    expect(points.leader).toBeNull();
    expect(points.companions).toBeNull();
    expect(points.monsters).toMatchObject({ turns: 0, available: 0 });
  });
});

describe("action points over the fights of a pairing", () => {
  // In one fight the leader spends everything; in the other it does nothing.
  const summary = summarizeFights("arena", "duo", [skirmish({ p1: "m1" }), skirmish({})]);

  it("are summed over the fights, then given per turn and as a share", () => {
    expect(summary.actionPoints.leader).toMatchObject({
      turns: 4,
      available: 24,
      spent: 12,
      unspent: 12,
      basicAttacks: 4,
      idleTurns: 2,
      attacksPassed: 2,
      availablePerTurn: 6,
      spentPerTurn: 3,
      unspentShare: 0.5,
      attacksPerTurn: 1,
      idleTurnShare: 0.5,
      attacksPassedShare: 0.5,
    });
    expect(summary.actionPoints.companions).toMatchObject({ unspentShare: 1, idleTurnShare: 1 });
    expect(summary.actionPoints.monsters).toMatchObject({ turns: 4, unspentShare: 1 });
  });

  it("come per unit too", () => {
    const [p1, p2] = summary.units;
    expect(p1!.actionPoints).toEqual(summary.actionPoints.leader);
    expect(p2!.actionPoints).toEqual(summary.actionPoints.companions);
  });

  it("without fights there is nothing to give", () => {
    expect(summarizeFights("arena", "duo", []).actionPoints).toEqual({
      leader: null,
      companions: null,
      monsters: null,
    });
  });
});

describe("a turn that never ends", () => {
  // "Fidget": a skill that costs nothing, has no cooldown and changes nothing
  // that matters. The data cannot hold one (a skill costs at least a point);
  // a faulty AI could find other ways of going on for ever.
  const fidgety = contentWith((c) => {
    const fidget = c.skills.find((s) => s.id === "bone-shield")!;
    delete fidget.cooldown;
    fidget.cost = { ap: 0 };
  });
  const fidget = (state: CombatState): Command => ({
    type: "skill",
    skill: "bone-shield",
    target: state.units[state.turn!.unit]!.position,
  });
  const duel = (choose: (content: Content, state: CombatState) => Command, cap?: number) =>
    simulateFight(
      fidgety,
      setupOf([
        { team: "players", at: [-2, 0], spec: { role: "leader" } },
        {
          team: "monsters",
          at: [2, 0],
          spec: { name: "Fidget", skills: { "bone-shield": 1 }, loadout: ["bone-shield"] },
        },
      ]),
      { maxRounds: 3, choose, ...(cap === undefined ? {} : { maxTurnCommands: cap }) },
    );

  it("is ended for the unit after the command cap, and counted as a stall of that unit", () => {
    const fight = duel(
      (_c, state) => (state.turn!.unit === "m1" ? fidget(state) : { type: "endTurn" }),
      5,
    );
    // Three rounds: the leader ends its turns itself, the monster is stopped each time.
    expect(fight).toMatchObject({ timedOut: true, rounds: 3, stalls: 3 });
    expect(fight.notes.stalls).toEqual({ m1: 3 });
    expect(fight.commands).toBe(3 * 1 + 3 * (5 + 1));
    const [p1, m1] = fight.units;
    expect(m1!.actionPoints).toMatchObject({ stalls: 3, skillUses: 15 });
    expect(p1!.actionPoints.stalls).toBe(0);
    expect(fight.actionPoints.monsters!.stalls).toBe(3);
  });

  it("the cap is forty commands unless the fight is told otherwise", () => {
    expect(DEFAULT_MAX_TURN_COMMANDS).toBe(40);
    const stuck = duel((_c, state) =>
      state.turn!.unit === "m1" ? fidget(state) : { type: "endTurn" },
    );
    expect(stuck.stalls).toBe(3);
    expect(stuck.commands).toBe(3 * 1 + 3 * (DEFAULT_MAX_TURN_COMMANDS + 1));
  });

  it("a turn of many commands that ends by itself is no stall", () => {
    // Four fidgets, then the turn is ended: under the cap of five.
    let given = 0;
    const fight = duel((_c, state) => {
      if (state.turn!.unit !== "m1") return { type: "endTurn" };
      given = (given + 1) % 5;
      return given === 0 ? { type: "endTurn" } : fidget(state);
    }, 5);
    expect(fight.stalls).toBe(0);
    expect(fight.units[1]!.actionPoints).toMatchObject({ stalls: 0, skillUses: 12 });
  });

  it("the stalls of a pairing are the stalls of its fights, and each unit's are counted", () => {
    const stuck = () =>
      duel((_c, state) => (state.turn!.unit === "m1" ? fidget(state) : { type: "endTurn" }), 5);
    const summary = summarizeFights("arena", "solo", [stuck(), stuck()]);
    expect(summary.stalls).toBe(6);
    expect(summary.units.find((u) => u.id === "m1")!.actionPoints.stalls).toBe(6);
    expect(summary.actionPoints.monsters!.stalls).toBe(6);
    expect(summary.actionPoints.leader!.stalls).toBe(0);
  });
});
