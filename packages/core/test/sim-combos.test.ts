/**
 * What the simulator says about setups and payoffs (D28): which payoffs held
 * and on what, who had set them up, what became of the setups a companion
 * laid for its leader, and which of a companion's rules never fired.
 *
 * The leader's payoff skill is Exploit Weakness turned into "Telling Blow":
 * a plain strike that deals double damage to a Weak target. The companion's
 * setup rule is Web Spit turned into "Mark": leaves an enemy Weak, and is
 * only used when the leader can exploit that (`leaderExploits`).
 */
import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  comboReport,
  hex,
  simulateFight,
  skillTargets,
  summarizeFights,
  type CombatEvent,
  type CombatSetup,
  type CombatState,
  type Command,
  type FightResult,
  type UnitId,
  type UnitSpec,
} from "../src/index.ts";
import { contentWith, knows, spec, startFight, stats, type Placement } from "./helpers.ts";

const skillOf = (c: Content, id: string) => c.skills.find((s) => s.id === id)!;

const twoWay: Content = contentWith((d) => {
  const blow = skillOf(d, "exploit-weakness");
  delete blow.trigger;
  blow.name = "Telling Blow";
  blow.attributes = {
    damageMultiplier: { base: 1, perLevel: 0 },
    bonus: { base: 2, perLevel: 0 },
  };
  blow.payoff = { on: "target", statuses: ["weak", "slow", "poison", "stunned"], damage: "bonus" };

  const mark = skillOf(d, "web-spit");
  mark.name = "Mark";
  mark.cost = { ap: 2 };
  mark.attributes = { weakTurns: { base: 2, perLevel: 0 } };
  mark.effects = [{ type: "status", status: "weak", turns: "weakTurns" }];
  mark.trigger = [{ type: "leaderExploits" }, { type: "targetLacksStatus", statuses: ["weak"] }];

  // "Anoint": the companion coats its leader's blade, whose hits then poison.
  const anoint = skillOf(d, "poison-blade");
  delete anoint.job;
  anoint.name = "Anoint";
  anoint.prerequisites = [];
  anoint.targeting = { target: "ally", range: 2, area: { shape: "single", size: 0 } };
  anoint.effects = [
    {
      type: "status",
      status: "poisoned-blade",
      turns: "coatingTurns",
      potency: "poisonPerTurn",
      charges: "charges",
    },
  ];
  anoint.trigger = [{ type: "leaderExploits" }];

  // "Snare": the companion leaves charged ground, which stuns whoever steps on it.
  const snare = skillOf(d, "spark-line");
  delete snare.job;
  snare.name = "Snare";
  snare.prerequisites = [];
  snare.trigger = [{ type: "leaderExploits" }];
});

const BLOW = "exploit-weakness";
const MARK = "web-spit";
const ANOINT = "poison-blade";
const SNARE = "spark-line";

const leader: Partial<UnitSpec> = { role: "leader", name: "Brakk", ...knows({ [BLOW]: 1 }) };
const companion = (...rules: string[]): Partial<UnitSpec> => ({
  role: "companion",
  name: "Sela",
  skills: Object.fromEntries(rules.map((id) => [id, 1])),
  loadout: rules,
});

/** Brakk (p1) and Sela (p2) facing two monsters. */
const party = (sela: Partial<UnitSpec> = companion(MARK), brakk: Partial<UnitSpec> = leader) =>
  startFight(
    [
      { team: "players", at: [0, 0], spec: brakk },
      { team: "players", at: [0, 1], spec: sela },
      { team: "monsters", at: [1, 0], spec: stats({ con: 50 }) },
      { team: "monsters", at: [2, 0], spec: stats({ con: 50 }) },
    ],
    { content: twoWay },
  );

// Events written by hand. A status comes with who applied it, as whoever
// plays the fight notes it down from the state (`FightNotes.statusSources`).
type Step = CombatEvent | [CombatEvent, by: UnitId];
const applied = (unit: UnitId, status: string, by?: UnitId): Step => {
  const event: CombatEvent = { type: "statusApplied", unit, status, turns: 2, potency: 1 };
  return by === undefined ? event : [event, by];
};
const used = (unit: UnitId, skill: string): CombatEvent => ({
  type: "skillUsed",
  unit,
  skill,
  target: hex(1, 0),
  area: [hex(1, 0)],
});
const paid = (on: UnitId, ...statuses: string[]): CombatEvent => ({
  type: "paidOff",
  unit: "p1",
  skill: BLOW,
  on,
  statuses,
});
const gone = (unit: UnitId, status: string): CombatEvent => ({
  type: "statusExpired",
  unit,
  status,
});

function combos(steps: Step[], state: CombatState = party()) {
  const events: CombatEvent[] = [];
  const sources: Record<number, UnitId> = {};
  for (const step of steps) {
    if (Array.isArray(step)) sources[events.length] = step[1];
    events.push(Array.isArray(step) ? step[0] : step);
  }
  return comboReport(twoWay, state, events, sources);
}

const nobody = { self: 0, leader: 0, companion: 0, ally: 0, enemy: 0, unknown: 0 };

describe("payoffs that fired", () => {
  it("are counted for the unit and the skill, under the status they held on", () => {
    const { payoffs } = combos([
      applied("m1", "weak", "p2"),
      used("p1", BLOW),
      paid("m1", "weak"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]);
    expect(payoffs).toEqual([
      {
        unit: "p1",
        skill: BLOW,
        times: 2,
        setUpByAllies: 2,
        statuses: { weak: { ...nobody, companion: 2 } },
      },
    ]);
  });

  it("set up by a companion: the companion last applied the status the leader's blow held on", () => {
    const [blow] = combos([
      applied("m1", "weak", "p2"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]).payoffs;
    expect(blow!.statuses.weak).toEqual({ ...nobody, companion: 1 });
    expect(blow!.setUpByAllies).toBe(1);
  });

  it("set up by the leader itself: it applied the status its own blow held on", () => {
    const [blow] = combos([
      applied("m1", "weak", "p1"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]).payoffs;
    expect(blow!.statuses.weak).toEqual({ ...nobody, self: 1 });
    expect(blow!.setUpByAllies).toBe(0);
  });

  it("the last one to apply a status is the one who set it up", () => {
    const [blow] = combos([
      applied("m1", "weak", "p2"),
      applied("m1", "weak", "p1"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]).payoffs;
    expect(blow!.statuses.weak).toEqual({ ...nobody, self: 1 });
  });

  it("what the paying skill itself applies on the way does not count as its setup", () => {
    // The blow refreshes Weak on its target before its payoff is announced.
    const [blow] = combos([
      applied("m1", "weak", "p2"),
      used("p1", BLOW),
      applied("m1", "weak", "p1"),
      paid("m1", "weak"),
    ]).payoffs;
    expect(blow!.statuses.weak).toEqual({ ...nobody, companion: 1 });
  });

  it("each carrier is its own payoff, with its own setup", () => {
    const [blow] = combos([
      applied("m1", "weak", "p2"),
      applied("m2", "weak", "p1"),
      used("p1", BLOW),
      paid("m1", "weak"),
      paid("m2", "weak"),
    ]).payoffs;
    expect(blow).toMatchObject({ times: 2, setUpByAllies: 1 });
    expect(blow!.statuses.weak).toEqual({ ...nobody, companion: 1, self: 1 });
  });

  it("a payoff that held on two statuses counts under both, and once as a payoff", () => {
    const [blow] = combos([
      applied("m1", "weak", "p2"),
      applied("m1", "slow", "p1"),
      used("p1", BLOW),
      paid("m1", "weak", "slow"),
    ]).payoffs;
    expect(blow).toMatchObject({ times: 1, setUpByAllies: 1 });
    expect(blow!.statuses).toEqual({
      weak: { ...nobody, companion: 1 },
      slow: { ...nobody, self: 1 },
    });
  });

  it("an enemy can have set it up: the monster that stunned itself on its own trap", () => {
    const [blow] = combos([
      applied("m1", "stunned", "m2"),
      used("p1", BLOW),
      paid("m1", "stunned"),
    ]).payoffs;
    expect(blow!.statuses.stunned).toEqual({ ...nobody, enemy: 1 });
    expect(blow!.setUpByAllies).toBe(0);
  });

  it("a status nobody is known to have applied is set up by 'unknown': nothing is guessed", () => {
    // No note says who applied it, as in a report made from the events alone.
    const [blow] = combos([applied("m1", "weak"), used("p1", BLOW), paid("m1", "weak")]).payoffs;
    expect(blow!.statuses.weak).toEqual({ ...nobody, unknown: 1 });
    expect(blow!.setUpByAllies).toBe(0);
  });

  it("once a status has run out, or its bearer has gone down, who applied it is forgotten", () => {
    const ranOut = combos([
      applied("m1", "weak", "p2"),
      gone("m1", "weak"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]).payoffs[0]!;
    expect(ranOut.statuses.weak).toEqual({ ...nobody, unknown: 1 });
    const wentDown = combos([
      applied("m1", "weak", "p2"),
      { type: "downed", unit: "m1" },
      used("p1", BLOW),
      paid("m1", "weak"),
    ]).payoffs[0]!;
    expect(wentDown.statuses.weak).toEqual({ ...nobody, unknown: 1 });
  });

  it("a fight without payoffs has none to report", () => {
    expect(combos([applied("m1", "weak", "p2"), used("p1", BLOW)]).payoffs).toEqual([]);
  });
});

describe("setups a companion lays for its leader", () => {
  it("each use of a rule that carries leaderExploits is a setup laid; a payoff on what it applied uses it", () => {
    const { setups } = combos([
      used("p2", MARK),
      applied("m1", "weak", "p2"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]);
    expect(setups).toEqual([{ unit: "p2", skill: MARK, laid: 1, used: 1 }]);
  });

  it("a setup that ran out before any payoff was laid for nothing", () => {
    const { setups } = combos([
      used("p2", MARK),
      applied("m1", "weak", "p2"),
      gone("m1", "weak"),
      used("p2", MARK),
      applied("m2", "weak", "p2"),
      used("p1", BLOW),
      paid("m2", "weak"),
    ]);
    expect(setups).toEqual([{ unit: "p2", skill: MARK, laid: 2, used: 1 }]);
  });

  it("two payoffs on the same setup use it once", () => {
    const { setups, payoffs } = combos([
      used("p2", MARK),
      applied("m1", "weak", "p2"),
      used("p1", BLOW),
      paid("m1", "weak"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]);
    expect(payoffs[0]!.times).toBe(2);
    expect(setups).toEqual([{ unit: "p2", skill: MARK, laid: 1, used: 1 }]);
  });

  it("when the leader applies the status again itself, the payoff is its own doing", () => {
    const { setups, payoffs } = combos([
      used("p2", MARK),
      applied("m1", "weak", "p2"),
      applied("m1", "weak", "p1"),
      used("p1", BLOW),
      paid("m1", "weak"),
    ]);
    expect(setups).toEqual([{ unit: "p2", skill: MARK, laid: 1, used: 0 }]);
    expect(payoffs[0]!.statuses.weak).toEqual({ ...nobody, self: 1 });
  });

  it("a setup rule never used is listed with 0, and a rule without leaderExploits is no setup rule", () => {
    const state = party(companion(MARK, "shield-bash"));
    expect(combos([], state).setups).toEqual([{ unit: "p2", skill: MARK, laid: 0, used: 0 }]);
    // The leader's own skills are not setups for a leader either.
    expect(combos([used("p1", BLOW)], state).setups).toEqual([
      { unit: "p2", skill: MARK, laid: 0, used: 0 },
    ]);
  });

  it("a blade the rule coated: the poison its hits apply comes from that setup", () => {
    // Sela anoints Brakk's blade; Brakk's hit poisons m1; his blow pays off on the poison.
    const { setups, payoffs } = combos(
      [
        used("p2", ANOINT),
        applied("p1", "poisoned-blade", "p2"),
        applied("m1", "poison", "p1"),
        used("p1", BLOW),
        paid("m1", "poison"),
      ],
      party(companion(ANOINT)),
    );
    expect(setups).toEqual([{ unit: "p2", skill: ANOINT, laid: 1, used: 1 }]);
    // Who last applied the poison is the leader, with the blade it was handed.
    expect(payoffs[0]!.statuses.poison).toEqual({ ...nobody, self: 1 });
  });

  it("ground the rule left: the status it gives later comes from that setup", () => {
    // Sela's snare stuns m1 when it walks onto it, on its own turn.
    const { setups, payoffs } = combos(
      [
        used("p2", SNARE),
        { type: "terrainChanged", hex: hex(2, 0), terrain: "charged-ground" },
        { type: "turnEnded", unit: "p2" },
        { type: "turnStarted", unit: "m1", actionPoints: 6 },
        { type: "moved", unit: "m1", path: [hex(1, 0), hex(2, 0)] },
        applied("m1", "stunned", "p2"),
        { type: "turnEnded", unit: "m1" },
        { type: "turnStarted", unit: "p1", actionPoints: 6 },
        used("p1", BLOW),
        paid("m1", "stunned"),
      ],
      party(companion(SNARE)),
    );
    expect(setups).toEqual([{ unit: "p2", skill: SNARE, laid: 1, used: 1 }]);
    expect(payoffs[0]!.statuses.stunned).toEqual({ ...nobody, companion: 1 });
  });
});

// ---------------------------------------------------------------------------
// A tiny scripted fight

const setupOf = (units: Placement[]): CombatSetup => ({
  seed: 1,
  arenaRadius: 5,
  blocked: [],
  units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
});

/**
 * Sela marks whenever her rule lets her; Brakk uses his blow whenever it is
 * ready, on the monster next to him; nobody does anything else.
 */
const drill = (content: Content, state: CombatState): Command => {
  const unit = state.turn!.unit;
  const skill = unit === "p2" ? MARK : unit === "p1" ? BLOW : null;
  const target = skill === null ? undefined : skillTargets(content, state, skill)[0];
  return skill !== null && target ? { type: "skill", skill, target } : { type: "endTurn" };
};

/** Sela acts first, then Brakk, then the monster with HP to spare, for `rounds` rounds. */
const fight = (rounds: number, sela = companion(MARK), brakk = leader): FightResult =>
  simulateFight(
    twoWay,
    setupOf([
      { team: "players", at: [0, 0], spec: { ...brakk, ...stats({ agi: 20 }) } },
      { team: "players", at: [0, 1], spec: { ...sela, ...stats({ agi: 40 }) } },
      { team: "monsters", at: [1, 0], spec: stats({ con: 50, agi: 1 }) },
    ]),
    { maxRounds: rounds, choose: drill },
  );

describe("setups and payoffs in a simulated fight", () => {
  it("the companion marks, the leader's blow pays off on the mark: set up by a companion, and the setup is used", () => {
    const { combos: report, notes, events } = fight(1);
    expect(report.payoffs).toEqual([
      {
        unit: "p1",
        skill: BLOW,
        times: 1,
        setUpByAllies: 1,
        statuses: { weak: { ...nobody, companion: 1 } },
      },
    ]);
    expect(report.setups).toEqual([{ unit: "p2", skill: MARK, laid: 1, used: 1 }]);
    // The simulator wrote down who applied the status: the events do not say.
    const mark = events.findIndex((e) => e.type === "statusApplied");
    expect(notes.statusSources).toEqual({ [mark]: "p2" });
    expect(report).toEqual(comboReport(twoWay, fight(1).state, events, notes.statusSources));
    // Without those notes the same events leave the setter unknown.
    expect(comboReport(twoWay, fight(1).state, events).payoffs[0]!.statuses.weak).toEqual({
      ...nobody,
      unknown: 1,
    });
  });

  it("a mark that runs out before the blow is ready again was laid for nothing", () => {
    // Round 1: mark, blow (pays off). Round 3: blow again, the mark has run
    // out. Round 4: a second mark, with the blow still cooling down.
    const { combos: report } = fight(4);
    expect(report.payoffs[0]).toMatchObject({ times: 1, setUpByAllies: 1 });
    expect(report.setups).toEqual([{ unit: "p2", skill: MARK, laid: 2, used: 1 }]);
  });

  it("a leader with no payoff for it never gets the setup: nothing laid, nothing paid off", () => {
    const { combos: report } = fight(2, companion(MARK), { role: "leader", name: "Brakk" });
    expect(report).toEqual({
      payoffs: [],
      setups: [{ unit: "p2", skill: MARK, laid: 0, used: 0 }],
    });
  });
});

describe("setups and payoffs over the fights of a pairing", () => {
  const summary = summarizeFights("arena", "duo", [fight(1), fight(4)]);

  it("payoffs are given per fight, with the part somebody else in the party had set up", () => {
    expect(summary.combos).toMatchObject({ payoffs: 1, payoffsSetUpByAllies: 1 });
    expect(summary.combos.byUnit).toEqual([
      {
        unit: "p1",
        name: "Brakk",
        team: "players",
        role: "leader",
        skill: BLOW,
        times: 1,
        setUpByAllies: 1,
        statuses: { weak: { ...nobody, companion: 1 } },
      },
    ]);
  });

  it("setups are given per fight, with the share of them a payoff used", () => {
    // One laid and used in the short fight; two laid, one used in the long one.
    expect(summary.combos.setupsLaid).toBe(1.5);
    expect(summary.combos.setupsUsedShare).toBeCloseTo(2 / 3);
    expect(summary.combos.setups).toEqual([
      { unit: "p2", name: "Sela", skill: MARK, laid: 1.5, usedShare: 2 / 3 },
    ]);
  });

  it("no setup laid, no share to give", () => {
    const idle = summarizeFights("arena", "duo", [
      fight(2, companion(MARK), { role: "leader", name: "Brakk" }),
    ]);
    expect(idle.combos).toMatchObject({ payoffs: 0, setupsLaid: 0, setupsUsedShare: null });
    expect(idle.combos.setups).toEqual([
      { unit: "p2", name: "Sela", skill: MARK, laid: 0, usedShare: null },
    ]);
  });

  it("a monster's payoff is listed, and is not the party's", () => {
    const theirs = fight(1);
    theirs.combos.payoffs.push({
      unit: "m1",
      skill: "maul",
      times: 2,
      setUpByAllies: 0,
      statuses: { weak: { ...nobody, self: 2 } },
    });
    const both = summarizeFights("arena", "duo", [theirs]);
    expect(both.combos.payoffs).toBe(1);
    expect(both.combos.byUnit.map((p) => [p.unit, p.team, p.times])).toEqual([
      ["p1", "players", 1],
      ["m1", "monsters", 2],
    ]);
  });
});

describe("a companion's rules that never fired in a pairing", () => {
  // Sela's rules, in order: Mark (needs a leader who exploits Weak), the real
  // Shield Bash (needs a slowed, rooted or stunned enemy: nobody here brings
  // one) and the real Rebuke (needs nothing from the party).
  const rules = companion(MARK, "shield-bash", "rebuke");

  it("a rule that was used is not idle; one the party cannot trigger says what it waits for; one it could is simply unused", () => {
    const summary = summarizeFights("arena", "duo", [fight(1, rules), fight(4, rules)]);
    expect(summary.combos.idleRules).toEqual([
      {
        unit: "p2",
        name: "Sela",
        skill: "shield-bash",
        unmet: [{ kind: "status", ids: ["slow", "root", "stunned"], met: false }],
      },
      { unit: "p2", name: "Sela", skill: "rebuke", unmet: [] },
    ]);
  });

  it("a setup rule whose leader has no payoff for it cannot trigger: it waits for a leader who exploits Weak", () => {
    const summary = summarizeFights("arena", "duo", [
      fight(2, rules, { role: "leader", name: "Brakk" }),
    ]);
    expect(summary.combos.idleRules[0]).toEqual({
      unit: "p2",
      name: "Sela",
      skill: MARK,
      unmet: [{ kind: "leaderPayoff", ids: ["weak"], met: false }],
    });
    expect(summary.combos.idleRules.map((r) => r.skill)).toEqual([MARK, "shield-bash", "rebuke"]);
  });

  it("a rule used in one fight of the pairing only is not idle", () => {
    const never = fight(2, rules, { role: "leader", name: "Brakk" });
    const once = fight(1, rules);
    const skills = (summary: ReturnType<typeof summarizeFights>) =>
      summary.combos.idleRules.map((r) => r.skill);
    expect(skills(summarizeFights("arena", "duo", [never]))).toContain(MARK);
    expect(skills(summarizeFights("arena", "duo", [never, once]))).not.toContain(MARK);
  });

  it("only companions have rules: the leader's unused skills and the monsters' are not listed", () => {
    const quiet = simulateFight(
      twoWay,
      setupOf([
        { team: "players", at: [0, 0], spec: leader },
        { team: "players", at: [0, 1], spec: rules },
        { team: "monsters", at: [3, 0], spec: knows({ "war-cry": 1 }) },
      ]),
      { maxRounds: 1, choose: () => ({ type: "endTurn" }) },
    );
    const summary = summarizeFights("arena", "duo", [quiet]);
    expect(new Set(summary.combos.idleRules.map((r) => r.unit))).toEqual(new Set(["p2"]));
    expect(summary.combos.idleRules.map((r) => r.skill)).toEqual([MARK, "shield-bash", "rebuke"]);
    // Mark is live here (the leader has the blow): never used, with nothing in its way.
    expect(summary.combos.idleRules[0]!.unmet).toEqual([]);
  });

  it("without the game data nobody can say what an idle rule waits for", () => {
    const blind = fight(2, rules, { role: "leader", name: "Brakk" });
    for (const unit of blind.units) unit.ruleNeeds = null;
    const summary = summarizeFights("arena", "duo", [blind]);
    expect(summary.combos.idleRules.map((r) => r.unmet)).toEqual([null, null, null]);
  });
});
