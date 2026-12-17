/**
 * The setup rules of the four companion jobs (D28), one by one, on the real
 * data: a companion lays a status for the leader's payoffs, only when the
 * leader's loadout has a use for it, and the leader cashes it in on a later
 * turn. The payoffs themselves are in skill-payoffs.test.ts; the trigger
 * conditions in general are in two-way-setups.test.ts.
 *
 * Every round goes leader, companion, monsters. The leader has STR 8 (a plain
 * weapon hit deals 10) and INT and SPI 6 (spells get +3 from the stat).
 */
import { indexContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  buildUnitSpec,
  comboLinks,
  ruleNeeds,
  skillTargets,
  type CombatEvent,
  type CombatState,
  type Hex,
  type UnitSpec,
} from "../src/index.ts";
import {
  act,
  at,
  content,
  damageTo,
  eventsOf,
  knows,
  nextTurnOf,
  refusal,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

/** The player's character: sturdy, acts first, fights with `skills`. */
const leader = (skills: Record<string, number>, extra: Partial<UnitSpec> = {}) => ({
  role: "leader" as const,
  name: "Leader",
  ...stats({ con: 50, str: 8, int: 6, spi: 6, agi: 40 }),
  ...knows(skills),
  ...extra,
});

/** A companion that knows `skills` and acts second. */
const companion = (skills: Record<string, number>, extra: Partial<UnitSpec> = {}) => ({
  role: "companion" as const,
  name: "Companion",
  ...stats({ str: 8, int: 6, spi: 6, agi: 20 }),
  ...knows(skills),
  ...extra,
});

/** A monster with HP to spare, which acts last. STR 8: its plain hit deals 10 too. */
const foe = (extra: Partial<UnitSpec> = {}) => ({
  name: "Brute",
  ...stats({ con: 50, str: 8, agi: 1 }),
  ...extra,
});

const key = (h: Hex): string => `${h.q},${h.r}`;

/** Where the companion (p2) may aim `skillId` on its turn, as "q,r" keys, sorted. */
const aims = (state: CombatState, skillId: string): string[] =>
  skillTargets(sureContent, turnOf(state, "p2").state, skillId).map(key).sort();

const afflict = (state: CombatState, unitId: string, status: string, potency = 1): void => {
  state.units[unitId]!.statuses.push({ status, turnsLeft: 3, potency });
};
const carried = (state: CombatState, unitId: string, status: string) =>
  state.units[unitId]!.statuses.find((s) => s.status === status);
const carries = (state: CombatState, unitId: string, status: string): boolean =>
  carried(state, unitId, status) !== undefined;

/** The leader (p1) attacks: that enemy is now its focus. */
const leaderAttacks = (state: CombatState, target = "m1"): CombatState =>
  act(turnOf(state, "p1").state, { type: "attack", target }).state;
/** The leader (p1) uses a skill on its turn. */
const leaderUses = (state: CombatState, skill: string, target: Hex) =>
  act(turnOf(state, "p1").state, { type: "skill", skill, target });
/** The companion (p2) uses a skill on its turn. */
const use = (state: CombatState, skill: string, target: Hex) =>
  act(turnOf(state, "p2").state, { type: "skill", skill, target });
const applied = (events: CombatEvent[]) => eventsOf(events, "statusApplied");
const points = (state: CombatState): number => state.turn!.actionPoints;
const describes = (skillId: string): string =>
  indexContent(content).skills.get(skillId)!.description;

describe("Shieldbearer", () => {
  /**
   * The leader, the Shieldbearer beside them, m1 next to both and m2 next to
   * the Shieldbearer only. Which of the two it goes for is the companion AI's
   * business (the enemy the leader fights first, see companion-ai.test.ts).
   */
  const fight = (leaderSkills: Record<string, number>, skills: Record<string, number>) =>
    startFight([
      { team: "players", at: [0, -1], spec: leader(leaderSkills) },
      { team: "players", at: [0, 0], spec: companion(skills) },
      { team: "monsters", at: [1, -1], spec: foe() },
      { team: "monsters", at: [0, 1], spec: foe() },
    ]);

  describe("Sunder", () => {
    it("is only for a leader who can exploit an Exposed enemy: with Crushing Blow in the loadout, not with Swipe", () => {
      expect(aims(fight({ "crushing-blow": 1 }, { sunder: 1 }), "sunder")).toEqual(["0,1", "1,-1"]);
      const state = fight({ swipe: 1 }, { sunder: 1 });
      expect(aims(state, "sunder")).toEqual([]);
      expect(
        refusal(turnOf(state, "p2").state, { type: "skill", skill: "sunder", target: at(1, -1) }),
      ).toBe(`Sunder cannot be used on that target now. ${describes("sunder")}`);
    });

    it("lands on any enemy in its reach, and not on one that is Exposed already", () => {
      const state = fight({ "crushing-blow": 1 }, { sunder: 1 });
      expect(aims(state, "sunder")).toEqual(["0,1", "1,-1"]);
      afflict(state, "m1", "exposed", 0.1);
      expect(aims(state, "sunder")).toEqual(["0,1"]);
    });

    it("leaves the enemy Exposed for 3 turns for 2 action points, without damage: it takes 10% more, 20% at level 3", () => {
      const hitAfter = (level: number) => {
        const used = use(fight({ "crushing-blow": 1 }, { sunder: level }), "sunder", at(1, -1));
        expect(damageTo(used.events, "m1")).toEqual([]);
        expect(points(used.state)).toBe(4);
        const hit = act(turnOf(used.state, "p1").state, { type: "attack", target: "m1" });
        return { applied: applied(used.events), damage: damageTo(hit.events, "m1") };
      };
      expect(hitAfter(1)).toEqual({
        applied: [{ type: "statusApplied", unit: "m1", status: "exposed", turns: 3, potency: 0.1 }],
        damage: [11],
      });
      expect(hitAfter(3).damage).toEqual([12]);
    });

    it("sets up the leader's Crushing Blow: a round later it lands half again as hard", () => {
      const sundered = use(fight({ "crushing-blow": 1 }, { sunder: 1 }), "sunder", at(1, -1));
      const blow = leaderUses(sundered.state, "crushing-blow", at(1, -1));
      // 10 x 1.8, half again as much for the payoff, and the 10% of being Exposed.
      expect(damageTo(blow.events, "m1")).toEqual([30]);
      expect(eventsOf(blow.events, "paidOff").map((e) => e.statuses)).toEqual([["exposed"]]);
      // Not used up: Exposed lasts for the rest of its 3 turns.
      expect(carries(blow.state, "m1", "exposed")).toBe(true);
    });

    it("rests for 3 turns", () => {
      let state = use(fight({ "crushing-blow": 1 }, { sunder: 1 }), "sunder", at(1, -1)).state;
      state.units.m1!.statuses = [];
      state = nextTurnOf(state, "p2").state;
      expect(refusal(state, { type: "skill", skill: "sunder", target: at(1, -1) })).toBe(
        "Sunder is ready in 2 turn(s).",
      );
      state = nextTurnOf(nextTurnOf(state, "p2").state, "p2").state;
      expect(skillTargets(sureContent, state, "sunder").map(key).sort()).toEqual(["0,1", "1,-1"]);
    });
  });

  describe("Gash", () => {
    it("is only for a leader who can exploit a Bleeding enemy: with Eviscerate in the loadout, not with Backstab alone", () => {
      expect(aims(fight({ eviscerate: 1 }, { gash: 1 }), "gash")).toEqual(["0,1", "1,-1"]);
      expect(aims(fight({ backstab: 1 }, { gash: 1 }), "gash")).toEqual([]);
    });

    it("lands on any enemy in its reach that is not Bleeding yet", () => {
      const state = fight({ eviscerate: 1 }, { gash: 1 });
      afflict(state, "m1", "bleed");
      expect(aims(state, "gash")).toEqual(["0,1"]);
    });

    it("leaves the enemy Bleeding for 3 turns for 2 action points: no damage at once, then 2 HP at the start of each of its turns, 4 at level 3", () => {
      const used = use(fight({ eviscerate: 1 }, { gash: 1 }), "gash", at(1, -1));
      expect(applied(used.events)).toEqual([
        { type: "statusApplied", unit: "m1", status: "bleed", turns: 3, potency: 2 },
      ]);
      expect(damageTo(used.events, "m1")).toEqual([]);
      expect(points(used.state)).toBe(4);
      expect(damageTo(turnOf(used.state, "m1").events, "m1")).toEqual([2]);

      const deeper = use(fight({ eviscerate: 1 }, { gash: 3 }), "gash", at(1, -1));
      expect(damageTo(turnOf(deeper.state, "m1").events, "m1")).toEqual([4]);
    });

    it("sets up the leader's Eviscerate, which uses the wound up: the Shieldbearer can open it again later", () => {
      const gashed = use(fight({ eviscerate: 1 }, { gash: 1 }), "gash", at(1, -1));
      const cut = leaderUses(gashed.state, "eviscerate", at(1, -1));
      expect(damageTo(cut.events, "m1")).toEqual([36]); // 10 x 2.4 x 1.5
      expect(carries(cut.state, "m1", "bleed")).toBe(false);
      // Gash rests for 3 turns; once rested, the enemy can be cut open again.
      expect(aims(cut.state, "gash")).toEqual([]);
      const rested = nextTurnOf(nextTurnOf(turnOf(cut.state, "p2").state, "p2").state, "p2").state;
      expect(skillTargets(sureContent, rested, "gash").map(key).sort()).toEqual(["0,1", "1,-1"]);
    });
  });
});

describe("Marksman", () => {
  /** The leader with m1 and m2 on either side, and the Marksman two hexes behind with a shortbow. */
  const bow = { attack: { range: 5, damage: 5, stat: "dex" } };
  const fight = (leaderSkills: Record<string, number>, skills: Record<string, number>) =>
    startFight([
      { team: "players", at: [0, 0], spec: leader(leaderSkills) },
      { team: "players", at: [-2, 1], spec: companion(skills, bow) },
      { team: "monsters", at: [1, 0], spec: foe() },
      { team: "monsters", at: [0, -1], spec: foe() },
    ]);

  describe("Mark Target", () => {
    it("marks an enemy only for a leader who can use it: with Swipe in the loadout, not with Charge", () => {
      expect(aims(leaderAttacks(fight({ swipe: 1 }, { "mark-target": 1 })), "mark-target")).toEqual(
        ["0,-1", "1,0"],
      );
      expect(
        aims(leaderAttacks(fight({ charge: 1 }, { "mark-target": 1 })), "mark-target"),
      ).toEqual([]);
    });

    it("does not wait for the leader to pick a target: any enemy in range can be marked ahead of the leader's blow", () => {
      const state = fight({ swipe: 1 }, { "mark-target": 1 });
      expect(aims(state, "mark-target")).toEqual(["0,-1", "1,0"]);
    });

    it("costs 1 action point and leaves the enemy Marked for 3 turns; the mark does nothing by itself", () => {
      const state = leaderAttacks(fight({ swipe: 1 }, { "mark-target": 1 }));
      const marked = use(state, "mark-target", at(1, 0));
      expect(applied(marked.events)).toEqual([
        { type: "statusApplied", unit: "m1", status: "marked", turns: 3, potency: 1 },
      ]);
      expect(damageTo(marked.events, "m1")).toEqual([]);
      expect(points(marked.state)).toBe(5);
      // A plain attack on a Marked enemy is a plain attack, and the Marked enemy hits as hard as ever.
      const enemyTurn = act(turnOf(marked.state, "m1").state, { type: "attack", target: "p1" });
      expect(damageTo(enemyTurn.events, "p1")).toEqual([10]);
      const hit = act(turnOf(enemyTurn.state, "p1").state, { type: "attack", target: "m1" });
      expect(damageTo(hit.events, "m1")).toEqual([10]);
      expect(carries(hit.state, "m1", "marked")).toBe(true);
    });

    it("is not laid twice on the same enemy", () => {
      const state = leaderAttacks(fight({ swipe: 1 }, { "mark-target": 1 }));
      afflict(state, "m1", "marked");
      expect(aims(state, "mark-target")).toEqual(["0,-1"]);
    });

    it("sets up the leader's Swipe, which uses the mark up: the Marksman marks again once rested", () => {
      // Round 1: the leader attacks, the Marksman marks.
      let state = leaderAttacks(fight({ swipe: 1 }, { "mark-target": 1 }));
      state = use(state, "mark-target", at(1, 0)).state;
      // Round 2: the leader Swipes the Marked enemy.
      const swipe = leaderUses(state, "swipe", at(1, 0));
      expect(damageTo(swipe.events, "m1")).toEqual([15]);
      expect(carries(swipe.state, "m1", "marked")).toBe(false);
      // Mark Target rests every other turn: not in round 2, again in round 3.
      const second = turnOf(swipe.state, "p2").state;
      expect(skillTargets(sureContent, second, "mark-target")).toEqual([]);
      const third = nextTurnOf(second, "p2").state;
      expect(skillTargets(sureContent, third, "mark-target").map(key).sort()).toEqual([
        "0,-1",
        "1,0",
      ]);
    });

    it("a mark outlasts two turns of the marked enemy, so the leader gets a turn at it whatever the order of the round", () => {
      let state = leaderAttacks(fight({ swipe: 1 }, { "mark-target": 1 }));
      state = use(state, "mark-target", at(1, 0)).state;
      state = act(turnOf(state, "m1").state, { type: "endTurn" }).state;
      state = act(turnOf(state, "m1").state, { type: "endTurn" }).state;
      expect(carried(state, "m1", "marked")?.turnsLeft).toBe(1);
      state = act(turnOf(state, "m1").state, { type: "endTurn" }).state;
      expect(carries(state, "m1", "marked")).toBe(false);
    });
  });

  describe("Crippling Shot", () => {
    it("is only for a leader who can exploit a Weak enemy: with Crushing Blow or Judgment in the loadout, not with Swipe", () => {
      for (const skill of ["crushing-blow", "judgment"]) {
        const state = leaderAttacks(fight({ [skill]: 1 }, { "crippling-shot": 1 }));
        expect(aims(state, "crippling-shot"), skill).toEqual(["0,-1", "1,0"]);
      }
      const state = leaderAttacks(fight({ swipe: 1 }, { "crippling-shot": 1 }));
      expect(aims(state, "crippling-shot")).toEqual([]);
    });

    it("leaves the leader's target Weak for 2 turns for 2 action points, without damage: it deals a quarter less", () => {
      const state = leaderAttacks(fight({ "crushing-blow": 1 }, { "crippling-shot": 1 }));
      const shot = use(state, "crippling-shot", at(1, 0));
      expect(applied(shot.events)).toEqual([
        { type: "statusApplied", unit: "m1", status: "weak", turns: 2, potency: 1 },
      ]);
      expect(damageTo(shot.events, "m1")).toEqual([]);
      expect(points(shot.state)).toBe(4);
      const enemyTurn = act(turnOf(shot.state, "m1").state, { type: "attack", target: "p1" });
      expect(damageTo(enemyTurn.events, "p1")).toEqual([8]); // 10 x 0.75 = 7.5
    });

    it("lasts 3 turns at level 2", () => {
      const state = leaderAttacks(fight({ "crushing-blow": 1 }, { "crippling-shot": 2 }));
      expect(applied(use(state, "crippling-shot", at(1, 0)).events)[0]?.turns).toBe(3);
    });

    it("is not shot at an enemy the leader's own Charge already left Weak", () => {
      let state = startFight([
        { team: "players", at: [-3, 0], spec: leader({ charge: 1, "crushing-blow": 1 }) },
        { team: "players", at: [-3, 1], spec: companion({ "crippling-shot": 1 }, bow) },
        { team: "monsters", at: [1, 0], spec: foe() },
      ]);
      state = leaderUses(state, "charge", at(1, 0)).state;
      expect(carries(state, "m1", "weak")).toBe(true);
      expect(aims(state, "crippling-shot")).toEqual([]);
    });

    it("sets up the leader's Crushing Blow; with Mark Target and a shot of its own, the Marksman's turn is full", () => {
      let state = leaderAttacks(
        fight({ swipe: 1, "crushing-blow": 1 }, { "mark-target": 1, "crippling-shot": 1 }),
      );
      // Mark Target 1, Crippling Shot 2 and a plain shot 3: the 6 action points of the turn.
      state = use(state, "mark-target", at(1, 0)).state;
      state = act(state, { type: "skill", skill: "crippling-shot", target: at(1, 0) }).state;
      state = act(state, { type: "attack", target: "m1" }).state;
      expect(points(state)).toBe(0);
      const blow = leaderUses(state, "crushing-blow", at(1, 0));
      expect(damageTo(blow.events, "m1")).toEqual([27]);
      // Crushing Blow pays off on Weak, not on the mark: that one is still there for a Swipe.
      expect(carries(blow.state, "m1", "marked")).toBe(true);
    });
  });
});

describe("Chaplain", () => {
  /** The leader with an enemy in front, the Chaplain two hexes behind and another companion beside. */
  const fight = (leaderSkills: Record<string, number>, skills: Record<string, number>) =>
    startFight([
      { team: "players", at: [0, 0], spec: leader(leaderSkills) },
      { team: "players", at: [-2, 0], spec: companion(skills) },
      { team: "players", at: [-1, 1], spec: companion({}, { name: "Other" }) },
      { team: "monsters", at: [1, 0], spec: foe() },
      { team: "monsters", at: [2, 0], spec: foe() },
    ]);
  const provokedFor = (state: CombatState, unitId: string): number =>
    carried(state, unitId, "taunted")?.turnsLeft ?? 0;

  describe("Benediction", () => {
    it("is only for a leader with a skill that pays off while Blessed: with Provoke in the loadout, not with Swipe", () => {
      // The leader, and nobody else: not the other companion, not the Chaplain itself.
      expect(aims(fight({ provoke: 1 }, { benediction: 1 }), "benediction")).toEqual(["0,0"]);
      expect(aims(fight({ swipe: 1 }, { benediction: 1 }), "benediction")).toEqual([]);
    });

    it("is not said over a leader who is Blessed already", () => {
      const state = fight({ provoke: 1 }, { benediction: 1 });
      afflict(state, "p1", "blessed", 0.1);
      expect(aims(state, "benediction")).toEqual([]);
    });

    it("blesses the leader for their next 2 turns, for 2 action points and 4 mana: 10% more damage, 20% at level 3", () => {
      const state = turnOf(fight({ provoke: 1 }, { benediction: 1 }), "p2").state;
      const mana = state.units.p2!.mana;
      const blessed = act(state, { type: "skill", skill: "benediction", target: at(0, 0) });
      expect(applied(blessed.events)).toEqual([
        { type: "statusApplied", unit: "p1", status: "blessed", turns: 2, potency: 0.1 },
      ]);
      expect(points(blessed.state)).toBe(4);
      expect(blessed.state.units.p2!.mana).toBe(mana - 4);

      const first = act(turnOf(blessed.state, "p1").state, { type: "attack", target: "m1" });
      expect(damageTo(first.events, "m1")).toEqual([11]);
      const second = act(nextTurnOf(first.state, "p1").state, { type: "attack", target: "m1" });
      expect(damageTo(second.events, "m1")).toEqual([11]);
      const third = act(nextTurnOf(second.state, "p1").state, { type: "attack", target: "m1" });
      expect(damageTo(third.events, "m1")).toEqual([10]);

      const stronger = use(fight({ provoke: 1 }, { benediction: 3 }), "benediction", at(0, 0));
      expect(applied(stronger.events)[0]?.potency).toBeCloseTo(0.2);
    });

    it("sets up the leader's Provoke: said in one round, it makes the next Provoke hold for 2 turns", () => {
      const blessed = use(fight({ provoke: 1 }, { benediction: 1 }), "benediction", at(0, 0));
      const { state: after } = leaderUses(blessed.state, "provoke", at(0, 0));
      expect(provokedFor(after, "m1")).toBe(2);
      expect(provokedFor(after, "m2")).toBe(2);
    });
  });

  describe("Exhort", () => {
    it("is only for a leader with a skill that pays off while Inspired, and not for one who is Inspired already", () => {
      expect(aims(fight({ heal: 1 }, { exhort: 1 }), "exhort")).toEqual(["0,0"]);
      expect(aims(fight({ smite: 1 }, { exhort: 1 }), "exhort")).toEqual([]);
      const state = fight({ heal: 1 }, { exhort: 1 });
      afflict(state, "p1", "inspired");
      expect(aims(state, "exhort")).toEqual([]);
    });

    it("gives the leader 1 more action point on their next turn, 2 at level 2, and on that turn only", () => {
      const turnsAfter = (level: number) => {
        const state = turnOf(fight({ heal: 1 }, { exhort: level }), "p2").state;
        const mana = state.units.p2!.mana;
        const urged = act(state, { type: "skill", skill: "exhort", target: at(0, 0) });
        expect(points(urged.state)).toBe(4);
        expect(urged.state.units.p2!.mana).toBe(mana - 3);
        const next = turnOf(urged.state, "p1").state;
        const later = nextTurnOf(next, "p1").state;
        return [points(next), points(later)];
      };
      expect(turnsAfter(1)).toEqual([7, 6]);
      expect(turnsAfter(2)).toEqual([8, 6]);
    });

    it("sets up an Acolyte's turn: Inspired, a Heal gives a point back and leaves room for Judgment", () => {
      let state = fight({ heal: 1, judgment: 1 }, { exhort: 1 });
      state.units.p3!.hp -= 20;
      state = use(state, "exhort", at(0, 0)).state;
      state = turnOf(state, "p1").state;
      expect(points(state)).toBe(7);
      const healed = act(state, { type: "skill", skill: "heal", target: at(-1, 1) });
      expect(points(healed.state)).toBe(5); // 7, minus 3, plus 1 back
      const judged = act(healed.state, { type: "skill", skill: "judgment", target: at(1, 0) });
      expect(damageTo(judged.events, "m1")).toEqual([17]);
      expect(points(judged.state)).toBe(0);
    });

    it("and a Warrior's: Provoke under Exhort holds for 2 turns", () => {
      const urged = use(fight({ provoke: 1 }, { exhort: 1 }), "exhort", at(0, 0));
      const { state: after } = leaderUses(urged.state, "provoke", at(0, 0));
      expect(provokedFor(after, "m1")).toBe(2);
      // Provoke does not use the inspiration up: the extra point is still the leader's to spend.
      expect(points(after)).toBe(7 - 2);
    });
  });
});

describe("Evoker", () => {
  /** The leader with a bow, two enemies three hexes away (m1 in a straight line), and the Evoker beside the leader. */
  const fight = (leaderSkills: Record<string, number>, skills: Record<string, number>) =>
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: leader(leaderSkills, { attack: { range: 4, damage: 6, stat: "str" } }),
      },
      { team: "players", at: [0, 1], spec: companion(skills) },
      { team: "monsters", at: [3, 0], spec: foe() },
      { team: "monsters", at: [3, -1], spec: foe() },
    ]);

  describe("Chill", () => {
    it("is only for a leader who can exploit a Slowed enemy: with Charge, Backstab, Judgment or Frost Nova in the loadout, not with Swipe", () => {
      for (const skill of ["charge", "backstab", "judgment", "frost-nova"]) {
        const state = leaderAttacks(fight({ [skill]: 1 }, { chill: 1 }));
        expect(aims(state, "chill"), skill).toEqual(["3,-1", "3,0"]);
      }
      expect(aims(leaderAttacks(fight({ swipe: 1 }, { chill: 1 })), "chill")).toEqual([]);
    });

    it("lands on any enemy in range, unless it is Slowed or Rooted already", () => {
      const state = leaderAttacks(fight({ charge: 1 }, { chill: 1 }));
      expect(aims(state, "chill")).toEqual(["3,-1", "3,0"]);
      for (const status of ["slow", "root"]) {
        const held = leaderAttacks(fight({ charge: 1 }, { chill: 1 }));
        afflict(held, "m1", status);
        expect(aims(held, "chill"), status).toEqual(["3,-1"]);
      }
    });

    it("slows the enemy for 3 turns for 2 action points and 3 mana, without damage: it moves 1 hex less, 2 at level 2", () => {
      const movesAfter = (level: number) => {
        const state = turnOf(leaderAttacks(fight({ charge: 1 }, { chill: level })), "p2").state;
        const mana = state.units.p2!.mana;
        const chilled = act(state, { type: "skill", skill: "chill", target: at(3, 0) });
        expect(applied(chilled.events)).toEqual([
          { type: "statusApplied", unit: "m1", status: "slow", turns: 3, potency: level },
        ]);
        expect(damageTo(chilled.events, "m1")).toEqual([]);
        expect(points(chilled.state)).toBe(4);
        expect(chilled.state.units.p2!.mana).toBe(mana - 3);
        const enemyTurn = turnOf(chilled.state, "m1").state;
        return enemyTurn.units.m1!.movement - enemyTurn.turn!.movementLeft;
      };
      expect(movesAfter(1)).toBe(1);
      expect(movesAfter(2)).toBe(2);
    });

    it("sets up the leader's Charge: on the chilled enemy it gives 2 action points back", () => {
      let state = leaderAttacks(fight({ charge: 1 }, { chill: 1 }));
      state = use(state, "chill", at(3, 0)).state;
      // The enemy stays where it is; a round later the leader Charges it.
      const charged = leaderUses(state, "charge", at(3, 0));
      expect(points(charged.state)).toBe(6 - 3 + 2);
      expect(eventsOf(charged.events, "paidOff").map((e) => e.statuses)).toEqual([["slow"]]);
    });
  });

  describe("Bind", () => {
    it("is for a leader who can exploit a Rooted enemy: with Charge or Frost Nova, not for a Thief whose Backstab only wants it Slowed", () => {
      for (const skill of ["charge", "frost-nova"]) {
        const state = leaderAttacks(fight({ [skill]: 1 }, { bind: 1, chill: 1 }));
        expect(aims(state, "bind"), skill).toEqual(["3,-1", "3,0"]);
      }
      const thief = leaderAttacks(fight({ backstab: 1 }, { bind: 1, chill: 1 }));
      expect(aims(thief, "bind")).toEqual([]);
      expect(aims(thief, "chill")).toEqual(["3,-1", "3,0"]);
    });

    it("roots the leader's target for 2 turns, for 2 action points and 4 mana: it cannot move", () => {
      const state = turnOf(leaderAttacks(fight({ charge: 1 }, { bind: 1 })), "p2").state;
      const mana = state.units.p2!.mana;
      const bound = act(state, { type: "skill", skill: "bind", target: at(3, 0) });
      expect(applied(bound.events)).toEqual([
        { type: "statusApplied", unit: "m1", status: "root", turns: 2, potency: 1 },
      ]);
      expect(damageTo(bound.events, "m1")).toEqual([]);
      expect(points(bound.state)).toBe(4);
      expect(bound.state.units.p2!.mana).toBe(mana - 4);
      const first = turnOf(bound.state, "m1").state;
      expect(refusal(first, { type: "move", to: at(2, 0) })).toBe(
        "Brute is rooted and cannot move.",
      );
      const second = nextTurnOf(first, "m1").state;
      expect(refusal(second, { type: "move", to: at(2, 0) })).toBe(
        "Brute is rooted and cannot move.",
      );
      const third = nextTurnOf(second, "m1").state;
      expect(act(third, { type: "move", to: at(2, 0) }).state.units.m1!.position).toEqual(at(2, 0));
    });

    it("is not stacked with Chill: a bound enemy is not chilled as well, nor a chilled one bound", () => {
      const state = leaderAttacks(fight({ charge: 1 }, { bind: 1, chill: 1 }));
      const bound = use(state, "bind", at(3, 0));
      expect(skillTargets(sureContent, bound.state, "chill").map(key)).toEqual(["3,-1"]);
      const chilled = use(state, "chill", at(3, 0));
      expect(skillTargets(sureContent, chilled.state, "bind").map(key)).toEqual(["3,-1"]);
    });

    it("rests for 5 turns", () => {
      const bound = use(leaderAttacks(fight({ charge: 1 }, { bind: 1 })), "bind", at(3, 0)).state;
      expect(
        refusal(nextTurnOf(bound, "p2").state, { type: "skill", skill: "bind", target: at(3, 0) }),
      ).toBe("Bind is ready in 4 turn(s).");
    });

    it("sets up a Mage's Frost Nova: the enemy bound next to the Mage is frozen solid a round later", () => {
      let state = startFight([
        { team: "players", at: [0, 0], spec: leader({ "frost-nova": 1 }) },
        { team: "players", at: [-2, 0], spec: companion({ bind: 1 }) },
        { team: "monsters", at: [1, 0], spec: foe() },
      ]);
      state = leaderAttacks(state);
      state = use(state, "bind", at(1, 0)).state;
      const nova = leaderUses(state, "frost-nova", at(0, 0));
      expect(eventsOf(nova.events, "paidOff").map((e) => e.statuses)).toEqual([["root"]]);
      expect(carries(nova.state, "m1", "stunned")).toBe(true);
    });
  });
});

describe("the preset parties, both ways (D28, D30)", () => {
  const index = indexContent(content);
  const unit = (id: string): UnitSpec => buildUnitSpec(content, index.presets.get(id)!);
  const partyOf = (id: string): UnitSpec[] => {
    const party = content.parties.find((p) => p.id === id)!;
    return [party.leader, ...party.companions].map(unit);
  };

  it("every party has a combo in each direction: the leader opens for a companion's rule, and a companion sets up one of the leader's payoffs", () => {
    for (const party of content.parties) {
      const links = comboLinks(content, partyOf(party.id));
      const leaderOpens = links.filter(
        (l) => l.from.member === 0 && l.to.member > 0 && l.to.how === "trigger",
      );
      const companionSetsUp = links.filter(
        (l) => l.from.member > 0 && l.to.member === 0 && l.to.how === "payoff",
      );
      expect(leaderOpens.length, `${party.id}: the leader opens for nobody`).toBeGreaterThan(0);
      expect(companionSetsUp.length, `${party.id}: nobody sets the leader up`).toBeGreaterThan(0);
    }
  });

  it("the starter party: Brakk's loadout decides which setups his companions lay", () => {
    const party = partyOf("starter");
    const needs = (member: number, skill: string) => ruleNeeds(content, party, member, skill);
    const [brakk, dorn, finch, odo] = party as [UnitSpec, UnitSpec, UnitSpec, UnitSpec];
    expect([brakk.name, dorn.name, finch.name, odo.name]).toEqual([
      "Brakk",
      "Dorn",
      "Finch",
      "Odo",
    ]);
    // Crushing Blow pays off on Exposed and Weak, Swipe on Marked, Provoke on Blessed and Inspired.
    for (const [member, skill] of [
      [1, "sunder"],
      [2, "mark-target"],
      [2, "crippling-shot"],
      [3, "benediction"],
      [3, "exhort"],
    ] as const) {
      expect(needs(member, skill), skill).toEqual([
        expect.objectContaining({ kind: "leaderPayoff", met: true }),
      ]);
    }
    // Nothing of Brakk's pays off on Bleeding: Dorn keeps Gash for another leader.
    expect(needs(1, "gash")).toEqual([{ kind: "leaderPayoff", ids: ["bleed"], met: false }]);

    // Take Crushing Blow out of the loadout and Sunder and Crippling Shot go idle with it.
    const lighter = [
      { ...brakk, loadout: brakk.loadout.filter((id) => id !== "crushing-blow") },
      dorn,
      finch,
      odo,
    ];
    expect(ruleNeeds(content, lighter, 1, "sunder")[0]?.met).toBe(false);
    expect(ruleNeeds(content, lighter, 2, "crippling-shot")[0]?.met).toBe(false);
    expect(ruleNeeds(content, lighter, 2, "mark-target")[0]?.met).toBe(true);
  });

  it("in a fight, the Marksman of the starter party marks what Brakk attacks, and stops when Brakk drops Swipe", () => {
    const fight = (loadout?: string[]) => {
      const [brakk, , finch] = partyOf("starter") as [UnitSpec, UnitSpec, UnitSpec];
      return startFight(
        [
          { team: "players", at: [0, 0], spec: loadout ? { ...brakk, loadout } : brakk },
          { team: "players", at: [-2, 0], spec: finch },
          { team: "monsters", at: [1, 0], spec: foe() },
        ],
        { content },
      );
    };
    const markable = (state: CombatState): string[] => {
      let s = turnOf(state, "p1", content).state;
      // Hit or miss, the enemy Brakk attacks is his focus.
      s = act(s, { type: "attack", target: "m1" }, content).state;
      s = turnOf(s, "p2", content).state;
      return skillTargets(content, s, "mark-target").map(key);
    };
    expect(markable(fight())).toEqual(["1,0"]);
    expect(markable(fight(["charge", "provoke", "first-aid"]))).toEqual([]);
  });
});
