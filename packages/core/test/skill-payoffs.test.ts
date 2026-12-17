/**
 * The payoffs of the player's skills (D28), one by one, on the real data: what
 * each skill gains when its setup is in place, whoever laid it, and what a
 * turn of 6 action points (D29) then allows. How payoffs resolve in general is
 * in payoff.test.ts; the companions' setup rules are in skill-setups.test.ts.
 *
 * The hero has STR 8 (a plain weapon hit deals 10) and INT and SPI 6 (spells
 * get +3 from the stat), and acts before the monsters.
 */
import { describe, expect, it } from "vitest";
import { skillSummary, type CombatState, type Hex, type UnitSpec } from "../src/index.ts";
import {
  act,
  at,
  content,
  damageTo,
  eventsOf,
  knows,
  missContent,
  nextTurnOf,
  refusal,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

const hero = (skills: Record<string, number>, extra: Partial<UnitSpec> = {}) => ({
  name: "Hero",
  ...knows(skills),
  ...stats({ str: 8, int: 6, spi: 6, agi: 40 }),
  ...extra,
});

/** A monster with HP to spare, which acts last. */
const foe: Partial<UnitSpec> = stats({ con: 50, agi: 1 });

/** Puts a status on a unit, as a companion's setup rule (or the hero) would have. */
const afflict = (state: CombatState, unitId: string, status: string, potency = 1): void => {
  state.units[unitId]!.statuses.push({ status, turnsLeft: 3, potency });
};
const carries = (state: CombatState, unitId: string, status: string): boolean =>
  state.units[unitId]!.statuses.some((s) => s.status === status);
const use = (state: CombatState, skill: string, target: Hex, c = sureContent) =>
  act(state, { type: "skill", skill, target }, c);
const points = (state: CombatState): number => state.turn!.actionPoints;
/** Who the skill paid off on, and for which statuses: "m1: marked". */
const paidOff = (events: Parameters<typeof eventsOf>[0]): string[] =>
  eventsOf(events, "paidOff").map((e) => `${e.on}: ${e.statuses.join(", ")}`);

const perTurn = content.rules.combat.actionPoints.perTurn;

describe("Warrior", () => {
  describe("Swipe", () => {
    /** The Warrior, its target m1 and m2 next to the target. */
    const fight = () =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ swipe: 1 }) },
          { team: "monsters", at: [1, 0], spec: foe },
          { team: "monsters", at: [2, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("deals half again as much to a Marked enemy and uses the mark up", () => {
      const state = fight();
      afflict(state, "m1", "marked");
      const { state: after, events } = use(state, "swipe", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([15]);
      // The enemy next to it is not Marked: its half share is the usual one.
      expect(damageTo(events, "m2")).toEqual([5]);
      expect(paidOff(events)).toEqual(["m1: marked"]);
      expect(carries(after, "m1", "marked")).toBe(false);
    });

    it("is a plain Swipe on an enemy nobody marked", () => {
      const { events } = use(fight(), "swipe", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([10]);
      expect(paidOff(events)).toEqual([]);
    });

    it("a Marked enemy caught in the spread takes its share half again as hard too, and loses its mark", () => {
      const state = fight();
      afflict(state, "m2", "marked");
      const { state: after, events } = use(state, "swipe", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([10]);
      expect(damageTo(events, "m2")).toEqual([8]); // 5 x 1.5 = 7.5
      expect(carries(after, "m2", "marked")).toBe(false);
    });

    it("keeps the mark when the Swipe misses", () => {
      const state = turnOf(
        startFight(
          [
            { team: "players", at: [0, 0], spec: hero({ swipe: 1 }) },
            { team: "monsters", at: [1, 0], spec: foe },
          ],
          { content: missContent },
        ),
        "p1",
        missContent,
      ).state;
      afflict(state, "m1", "marked");
      const { state: after, events } = use(state, "swipe", at(1, 0), missContent);
      expect(paidOff(events)).toEqual([]);
      expect(carries(after, "m1", "marked")).toBe(true);
    });
  });

  describe("Cleave", () => {
    it("deals half again as much to a Marked enemy and uses the mark up", () => {
      const state = turnOf(
        startFight([
          {
            team: "players",
            at: [0, 0],
            spec: hero({ swipe: 1, cleave: 1 }, { loadout: ["cleave"] }),
          },
          { team: "monsters", at: [1, 0], spec: foe },
          { team: "monsters", at: [1, -1], spec: foe },
        ]),
        "p1",
      ).state;
      afflict(state, "m1", "marked");
      const { state: after, events } = use(state, "cleave", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([15]);
      expect(damageTo(events, "m2")).toEqual([5]);
      expect(carries(after, "m1", "marked")).toBe(false);
      // The mark is gone: the next Cleave is a plain one.
      const again = use(nextTurnOf(nextTurnOf(after, "p1").state, "p1").state, "cleave", at(1, 0));
      expect(damageTo(again.events, "m1")).toEqual([10]);
    });
  });

  describe("Charge", () => {
    /** The Warrior four hexes from its target, in a straight line. */
    const fight = (skills: Record<string, number> = { charge: 1 }, c = sureContent) =>
      turnOf(
        startFight(
          [
            { team: "players", at: [-3, 0], spec: hero(skills) },
            { team: "monsters", at: [1, 0], spec: foe },
          ],
          { content: c },
        ),
        "p1",
        c,
      ).state;

    it("gives 2 action points back when it hits a Slowed or Rooted enemy, and leaves the slow in place", () => {
      for (const status of ["slow", "root"]) {
        const state = fight();
        afflict(state, "m1", status);
        const { state: after, events } = use(state, "charge", at(1, 0));
        expect(points(after), status).toBe(perTurn - 3 + 2);
        expect(paidOff(events), status).toEqual([`m1: ${status}`]);
        expect(carries(after, "m1", status), status).toBe(true);
      }
    });

    it("costs its full 3 action points against an enemy that moves freely", () => {
      const { state: after, events } = use(fight(), "charge", at(1, 0));
      expect(points(after)).toBe(perTurn - 3);
      expect(paidOff(events)).toEqual([]);
    });

    it("gives nothing back when the strike misses", () => {
      const state = fight({ charge: 1 }, missContent);
      afflict(state, "m1", "slow");
      const { state: after } = use(state, "charge", at(1, 0), missContent);
      expect(points(after)).toBe(perTurn - 3);
    });

    it("on a Slowed enemy leaves enough for a Crushing Blow in the same turn, on the Weak that Charge just left", () => {
      const state = fight({ charge: 1, "crushing-blow": 1 });
      afflict(state, "m1", "slow");
      const charged = use(state, "charge", at(1, 0));
      expect(points(charged.state)).toBe(5);
      expect(carries(charged.state, "m1", "weak")).toBe(true);
      const blow = use(charged.state, "crushing-blow", at(1, 0));
      expect(damageTo(blow.events, "m1")).toEqual([27]); // 10 x 1.8 x 1.5
      expect(points(blow.state)).toBe(0);
    });

    it("without the slow there is no room for both: a Crushing Blow needs 5 of the 3 action points left", () => {
      const charged = use(fight({ charge: 1, "crushing-blow": 1 }), "charge", at(1, 0));
      expect(
        refusal(charged.state, { type: "skill", skill: "crushing-blow", target: at(1, 0) }),
      ).toBe("Hero needs 5 action points to use Crushing Blow and has 3 left.");
    });
  });

  describe("Provoke", () => {
    /** The Warrior with two enemies within two hexes. */
    const fight = () =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ provoke: 1 }) },
          { team: "monsters", at: [1, 0], spec: foe },
          { team: "monsters", at: [2, 0], spec: foe },
        ]),
        "p1",
      ).state;
    const provokedFor = (state: CombatState, unitId: string): number =>
      state.units[unitId]!.statuses.find((s) => s.status === "taunted")?.turnsLeft ?? 0;

    it("holds enemies for 1 turn", () => {
      const { state: after, events } = use(fight(), "provoke", at(0, 0));
      expect(provokedFor(after, "m1")).toBe(1);
      expect(provokedFor(after, "m2")).toBe(1);
      expect(paidOff(events)).toEqual([]);
    });

    it("holds them for 2 turns while the Warrior is Blessed or Inspired, and the buff stays", () => {
      for (const buff of ["blessed", "inspired"]) {
        const state = fight();
        afflict(state, "p1", buff, buff === "blessed" ? 0.1 : 1);
        const { state: after, events } = use(state, "provoke", at(0, 0));
        expect(provokedFor(after, "m1"), buff).toBe(2);
        expect(provokedFor(after, "m2"), buff).toBe(2);
        expect(paidOff(events), buff).toEqual([`p1: ${buff}`]);
        expect(carries(after, "p1", buff), buff).toBe(true);
        // Still Provoked after its first turn under it.
        const later = act(turnOf(after, "m1").state, { type: "endTurn" }).state;
        expect(provokedFor(later, "m1"), buff).toBe(1);
      }
    });
  });

  describe("Crushing Blow", () => {
    const fight = (level = 1) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ "crushing-blow": level }) },
          { team: "monsters", at: [1, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("is a heavy strike: 180% of weapon damage for 5 of the turn's 6 action points, 220% at level 5", () => {
      const { state: after, events } = use(fight(), "crushing-blow", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([18]);
      expect(points(after)).toBe(1);
      expect(damageTo(use(fight(5), "crushing-blow", at(1, 0)).events, "m1")).toEqual([22]);
    });

    it("deals half again as much to a Weak enemy, and the enemy stays Weak", () => {
      const state = fight();
      afflict(state, "m1", "weak");
      const { state: after, events } = use(state, "crushing-blow", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([27]);
      expect(paidOff(events)).toEqual(["m1: weak"]);
      expect(carries(after, "m1", "weak")).toBe(true);
    });

    it("deals half again as much to an Exposed enemy, on top of what being Exposed adds", () => {
      const state = fight();
      afflict(state, "m1", "exposed", 0.1);
      const { events } = use(state, "crushing-blow", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([30]); // 27, and 10% more on an Exposed enemy
    });

    it("rests for 3 turns", () => {
      const used = use(fight(), "crushing-blow", at(1, 0)).state;
      const next = nextTurnOf(used, "p1").state;
      expect(refusal(next, { type: "skill", skill: "crushing-blow", target: at(1, 0) })).toBe(
        "Crushing Blow is ready in 2 turn(s).",
      );
      const third = nextTurnOf(nextTurnOf(next, "p1").state, "p1").state;
      expect(damageTo(use(third, "crushing-blow", at(1, 0)).events, "m1")).toEqual([18]);
    });
  });
});

describe("Acolyte", () => {
  describe("Heal", () => {
    /** The Acolyte and a wounded ally two hexes away. */
    const fight = () => {
      const state = turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ heal: 1, devotion: 1 }) },
          { team: "players", at: [2, 0], spec: foe },
          { team: "monsters", at: [5, 0], spec: foe },
        ]),
        "p1",
      ).state;
      state.units.p2!.hp -= 50;
      return state;
    };

    it("costs 3 action points", () => {
      const { state: after, events } = use(fight(), "heal", at(2, 0));
      expect(points(after)).toBe(perTurn - 3);
      expect(paidOff(events)).toEqual([]);
    });

    it("gives 1 action point back while the Acolyte is Blessed or Inspired, and heals as much as ever", () => {
      for (const buff of ["blessed", "inspired"]) {
        const state = fight();
        afflict(state, "p1", buff, buff === "blessed" ? 0.1 : 1);
        const { state: after, events } = use(state, "heal", at(2, 0));
        expect(points(after), buff).toBe(perTurn - 3 + 1);
        expect(eventsOf(events, "healed")[0]?.amount, buff).toBe(13);
        expect(after.units.p1!.resources.devotion, buff).toBe(1);
        expect(carries(after, "p1", buff), buff).toBe(true);
      }
    });

    it("does not pay off on a blessing the ally carries: it is the healer who has to be Blessed", () => {
      const state = fight();
      afflict(state, "p2", "blessed", 0.1);
      expect(points(use(state, "heal", at(2, 0)).state)).toBe(perTurn - 3);
    });

    it("an Acolyte who blesses itself first gets the point back in the same turn: Blessing (2), then Heal (3, 1 back)", () => {
      const state = turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ heal: 1, blessing: 1, devotion: 1 }) },
          { team: "players", at: [2, 0], spec: foe },
          { team: "monsters", at: [5, 0], spec: foe },
        ]),
        "p1",
      ).state;
      state.units.p2!.hp -= 50;
      const blessed = use(state, "blessing", at(0, 0)).state;
      expect(points(blessed)).toBe(perTurn - 2);
      const { state: after, events } = use(blessed, "heal", at(2, 0));
      expect(paidOff(events)).toEqual(["p1: blessed"]);
      expect(points(after)).toBe(perTurn - 2 - 3 + 1);
    });
  });

  describe("Smite", () => {
    /** The Acolyte with 2 devotion and an enemy two hexes away. */
    const fight = () => {
      const state = turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ smite: 1, devotion: 1 }) },
          { team: "monsters", at: [2, 0], spec: foe },
        ]),
        "p1",
      ).state;
      state.units.p1!.resources.devotion = 2;
      return state;
    };

    it("deals half again as much to a Marked enemy, and the mark stays for the rest of the party", () => {
      // 2 devotion x 4, plus 3 from SPI.
      expect(damageTo(use(fight(), "smite", at(2, 0)).events, "m1")).toEqual([11]);
      const state = fight();
      afflict(state, "m1", "marked");
      const { state: after, events } = use(state, "smite", at(2, 0));
      expect(damageTo(events, "m1")).toEqual([17]); // 11 x 1.5 = 16.5
      expect(paidOff(events)).toEqual(["m1: marked"]);
      expect(carries(after, "m1", "marked")).toBe(true);
    });

    it("deals half again as much to an Exposed enemy, on top of what being Exposed adds", () => {
      const state = fight();
      afflict(state, "m1", "exposed", 0.1);
      expect(damageTo(use(state, "smite", at(2, 0)).events, "m1")).toEqual([18]); // 11 x 1.5 x 1.1
    });

    it("does not pay off on the Weak and Slowed it leaves itself", () => {
      const { state: after, events } = use(fight(), "smite", at(2, 0));
      expect(carries(after, "m1", "weak")).toBe(true);
      expect(paidOff(events)).toEqual([]);
    });
  });

  describe("Judgment", () => {
    const fight = (level = 1) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ judgment: level }) },
          { team: "monsters", at: [3, 0], spec: { ...foe, armor: 6 } },
        ]),
        "p1",
      ).state;

    it("is a heavy spell: 14 holy damage plus half of SPI from 3 hexes, through armor, for 5 action points and 8 mana", () => {
      const state = fight();
      const mana = state.units.p1!.mana;
      const { state: after, events } = use(state, "judgment", at(3, 0));
      expect(damageTo(events, "m1")).toEqual([17]);
      expect(points(after)).toBe(1);
      expect(after.units.p1!.mana).toBe(mana - 8);
      // 4 more per level.
      expect(damageTo(use(fight(3), "judgment", at(3, 0)).events, "m1")).toEqual([25]);
    });

    it("deals half again as much to a Weak or Slowed enemy, and the status stays", () => {
      for (const status of ["weak", "slow"]) {
        const state = fight();
        afflict(state, "m1", status);
        const { state: after, events } = use(state, "judgment", at(3, 0));
        expect(damageTo(events, "m1"), status).toEqual([26]); // 17 x 1.5 = 25.5
        expect(paidOff(events), status).toEqual([`m1: ${status}`]);
        expect(carries(after, "m1", status), status).toBe(true);
      }
    });

    it("follows the Acolyte's own Smite: the enemy it left Weak and Slowed takes the bonus on the next turn", () => {
      let state = turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ smite: 1, judgment: 1, devotion: 1 }) },
          { team: "monsters", at: [2, 0], spec: foe },
        ]),
        "p1",
      ).state;
      state.units.p1!.resources.devotion = 1;
      state = use(state, "smite", at(2, 0)).state;
      // Smite took 3 action points: Judgment has to wait for the next turn.
      expect(points(state)).toBe(3);
      state = nextTurnOf(state, "p1").state;
      const { events } = use(state, "judgment", at(2, 0));
      expect(damageTo(events, "m1")).toEqual([26]);
      expect(paidOff(events)).toEqual(["m1: weak, slow"]);
    });
  });
});

describe("Mage", () => {
  describe("Frost Nova", () => {
    /** The Mage between two enemies; m3 stands out of the nova. */
    const fight = (skills: Record<string, number> = { "frost-nova": 1 }) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero(skills) },
          { team: "monsters", at: [1, 0], spec: foe },
          { team: "monsters", at: [-1, 0], spec: foe },
          { team: "monsters", at: [3, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("freezes solid an enemy that was already Slowed or Rooted: Stunned, it loses its next turn", () => {
      for (const status of ["slow", "root"]) {
        const state = fight();
        afflict(state, "m1", status);
        const { state: after, events } = use(state, "frost-nova", at(0, 0));
        expect(paidOff(events), status).toEqual([`m1: ${status}`]);
        expect(carries(after, "m1", "stunned"), status).toBe(true);
        // The enemy on the other side was moving freely: it is only slowed.
        expect(carries(after, "m2", "stunned"), status).toBe(false);
        expect(carries(after, "m2", "slow"), status).toBe(true);
        // Its next turn starts with no action points and is over at once; then it is free again.
        const round = nextTurnOf(after, "p1");
        const started = eventsOf(round.events, "turnStarted");
        expect(started.find((e) => e.unit === "m1")?.actionPoints, status).toBe(0);
        expect(started.find((e) => e.unit === "m2")?.actionPoints, status).toBe(perTurn);
        expect(carries(round.state, "m1", "stunned"), status).toBe(false);
      }
    });

    it("does not stun on the slow it lays itself", () => {
      const { state: after, events } = use(fight(), "frost-nova", at(0, 0));
      expect(carries(after, "m1", "slow")).toBe(true);
      expect(carries(after, "m1", "stunned")).toBe(false);
      expect(paidOff(events)).toEqual([]);
    });

    it("leaves a Slowed enemy out of its reach alone", () => {
      const state = fight();
      afflict(state, "m3", "slow");
      const { state: after, events } = use(state, "frost-nova", at(0, 0));
      expect(paidOff(events)).toEqual([]);
      expect(carries(after, "m3", "stunned")).toBe(false);
    });

    it("follows the Mage's own Frostbite in the same turn: 2 action points to slow, 4 to freeze solid", () => {
      const slowed = use(fight({ "frost-nova": 1, frostbite: 1 }), "frostbite", at(1, 0));
      expect(points(slowed.state)).toBe(4);
      const { state: after } = use(slowed.state, "frost-nova", at(0, 0));
      expect(carries(after, "m1", "stunned")).toBe(true);
      expect(points(after)).toBe(0);
    });
  });

  describe("Spark Line", () => {
    /** The Mage and two enemies on the line. */
    const fight = () =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ "spark-line": 1 }) },
          { team: "monsters", at: [1, 0], spec: foe },
          { team: "monsters", at: [3, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("deals half again as much to each Marked or Exposed enemy on the line, and to the others as usual", () => {
      const state = fight();
      afflict(state, "m2", "marked");
      const { state: after, events } = use(state, "spark-line", at(3, 0));
      expect(damageTo(events, "m1")).toEqual([9]); // 6 + 3
      expect(damageTo(events, "m2")).toEqual([14]); // 9 x 1.5 = 13.5
      expect(paidOff(events)).toEqual(["m2: marked"]);
      // The mark is not used up: the Warrior's Swipe, say, can still spend it.
      expect(carries(after, "m2", "marked")).toBe(true);

      const exposed = fight();
      afflict(exposed, "m1", "exposed", 0.1);
      expect(damageTo(use(exposed, "spark-line", at(3, 0)).events, "m1")).toEqual([15]); // 9 x 1.5 x 1.1
    });

    it("is the Mage's heavy spell: 5 of the turn's 6 action points", () => {
      expect(points(use(fight(), "spark-line", at(3, 0)).state)).toBe(1);
    });
  });

  describe("Frostbite", () => {
    const fight = (level = 1) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ frostbite: level }) },
          { team: "monsters", at: [4, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("is a cheap setup: slows an enemy 4 hexes away for 2 turns, without damage, for 2 action points and 3 mana", () => {
      const state = fight();
      const mana = state.units.p1!.mana;
      const { state: after, events } = use(state, "frostbite", at(4, 0));
      expect(eventsOf(events, "statusApplied")).toEqual([
        { type: "statusApplied", unit: "m1", status: "slow", turns: 2, potency: 1 },
      ]);
      expect(damageTo(events, "m1")).toEqual([]);
      expect(points(after)).toBe(4);
      expect(after.units.p1!.mana).toBe(mana - 3);
    });

    it("slows for a turn more with each level", () => {
      const { events } = use(fight(3), "frostbite", at(4, 0));
      expect(eventsOf(events, "statusApplied")[0]).toMatchObject({ status: "slow", turns: 4 });
    });

    it("also roots the enemy for 1 turn while the Mage is Blessed or Inspired", () => {
      for (const buff of ["blessed", "inspired"]) {
        const state = fight();
        afflict(state, "p1", buff, buff === "blessed" ? 0.1 : 1);
        const { state: after, events } = use(state, "frostbite", at(4, 0));
        expect(paidOff(events), buff).toEqual([`p1: ${buff}`]);
        expect(
          eventsOf(events, "statusApplied").map((e) => `${e.unit} ${e.status} ${e.turns}`),
          buff,
        ).toEqual(["m1 slow 2", "m1 root 1"]);
        // Rooted, the enemy cannot move on its next turn.
        const enemyTurn = turnOf(after, "m1").state;
        expect(refusal(enemyTurn, { type: "move", to: at(3, 0) }), buff).toBe(
          "Unit is rooted and cannot move.",
        );
      }
    });
  });
});

describe("Thief", () => {
  describe("Backstab", () => {
    const fight = (c = sureContent) =>
      turnOf(
        startFight(
          [
            { team: "players", at: [0, 0], spec: hero({ backstab: 1 }) },
            { team: "monsters", at: [1, 0], spec: foe },
          ],
          { content: c },
        ),
        "p1",
        c,
      ).state;

    it("gives 1 action point back when it hits a Marked or Slowed enemy, and the status stays", () => {
      for (const status of ["marked", "slow"]) {
        const state = fight();
        afflict(state, "m1", status);
        const { state: after, events } = use(state, "backstab", at(1, 0));
        expect(points(after), status).toBe(perTurn - 3 + 1);
        expect(paidOff(events), status).toEqual([`m1: ${status}`]);
        expect(carries(after, "m1", status), status).toBe(true);
      }
    });

    it("costs its full 3 action points otherwise, and when it misses", () => {
      expect(points(use(fight(), "backstab", at(1, 0)).state)).toBe(perTurn - 3);
      const state = fight(missContent);
      afflict(state, "m1", "marked");
      expect(points(use(state, "backstab", at(1, 0), missContent).state)).toBe(perTurn - 3);
    });

    it("with a dagger, a Backstab on a Marked enemy leaves room for two more stabs in the turn", () => {
      const dagger = { range: 1, damage: 4, stat: "dex", ap: 2 };
      const state = turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ backstab: 1 }, { attack: dagger }) },
          { team: "monsters", at: [1, 0], spec: foe },
        ]),
        "p1",
      ).state;
      afflict(state, "m1", "marked");
      let after = use(state, "backstab", at(1, 0)).state;
      after = act(after, { type: "attack", target: "m1" }).state;
      after = act(after, { type: "attack", target: "m1" }).state;
      expect(points(after)).toBe(0);
    });
  });

  describe("Poison Blade", () => {
    const fight = () =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ "poison-blade": 1 }) },
          { team: "monsters", at: [1, 0], spec: foe },
        ]),
        "p1",
      ).state;
    const charges = (state: CombatState): number | undefined =>
      state.units.p1!.statuses.find((s) => s.status === "poisoned-blade")?.charges;

    it("coats 2 hits", () => {
      const { state: after, events } = use(fight(), "poison-blade", at(0, 0));
      expect(charges(after)).toBe(2);
      expect(paidOff(events)).toEqual([]);
    });

    it("coats 4 hits while the Thief is Blessed or Inspired, with the same poison", () => {
      for (const buff of ["blessed", "inspired"]) {
        const state = fight();
        afflict(state, "p1", buff, buff === "blessed" ? 0.1 : 1);
        const { state: after, events } = use(state, "poison-blade", at(0, 0));
        expect(charges(after), buff).toBe(4);
        expect(paidOff(events), buff).toEqual([`p1: ${buff}`]);
        const coating = after.units.p1!.statuses.find((s) => s.status === "poisoned-blade");
        expect(coating?.potency, buff).toBe(2);
        // The next hit poisons as usual and uses one of the four.
        const hit = act(after, { type: "attack", target: "m1" });
        expect(carries(hit.state, "m1", "poison"), buff).toBe(true);
        expect(charges(hit.state), buff).toBe(3);
      }
    });
  });

  describe("Eviscerate", () => {
    const fight = (level = 1) =>
      turnOf(
        startFight([
          { team: "players", at: [0, 0], spec: hero({ eviscerate: level, backstab: 1 }) },
          { team: "monsters", at: [1, 0], spec: foe },
        ]),
        "p1",
      ).state;

    it("is a heavy strike: 240% of weapon damage for 5 of the turn's 6 action points, 300% at level 5", () => {
      const { state: after, events } = use(fight(), "eviscerate", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([24]);
      expect(points(after)).toBe(1);
      expect(damageTo(use(fight(5), "eviscerate", at(1, 0)).events, "m1")).toEqual([30]);
    });

    it("deals half again as much to a Bleeding or Poisoned enemy and uses the wound up", () => {
      for (const status of ["bleed", "poison"]) {
        const state = fight();
        afflict(state, "m1", status);
        const { state: after, events } = use(state, "eviscerate", at(1, 0));
        expect(damageTo(events, "m1"), status).toEqual([36]);
        expect(paidOff(events), status).toEqual([`m1: ${status}`]);
        expect(carries(after, "m1", status), status).toBe(false);
      }
    });

    it("uses up both wounds of an enemy that is Bleeding and Poisoned, for one bonus", () => {
      const state = fight();
      afflict(state, "m1", "bleed");
      afflict(state, "m1", "poison");
      const { state: after, events } = use(state, "eviscerate", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([36]);
      expect(after.units.m1!.statuses).toEqual([]);
    });

    it("follows the Thief's own Backstab: the enemy it left Bleeding is finished on the next turn", () => {
      let state = use(fight(), "backstab", at(1, 0)).state;
      expect(carries(state, "m1", "bleed")).toBe(true);
      state = nextTurnOf(state, "p1").state;
      const { events } = use(state, "eviscerate", at(1, 0));
      expect(damageTo(events, "m1")).toEqual([36]);
      expect(paidOff(events)).toEqual(["m1: bleed"]);
    });
  });
});

describe("what the player reads before using a skill", () => {
  it("every payoff of the real data is in the skill's summary with its numbers worked out", () => {
    const state = startFight([{ team: "players", at: [0, 0], spec: hero({}) }]);
    const unit = state.units.p1!;
    const read = (id: string, level = 1) => {
      unit.skills = { [id]: level, swipe: 1 };
      const summary = skillSummary(sureContent, unit, id)!;
      const { on, statuses, damage, refund, consumes } = summary.payoff!;
      return { ap: summary.apCost, on, statuses, damage, refund, consumes };
    };
    const bonus = { damage: 1.5, refund: 0, consumes: false };
    expect(read("swipe")).toEqual({
      ap: 4,
      on: "target",
      statuses: ["marked"],
      ...bonus,
      consumes: true,
    });
    expect(read("cleave")).toEqual({
      ap: 4,
      on: "target",
      statuses: ["marked"],
      ...bonus,
      consumes: true,
    });
    expect(read("charge")).toEqual({
      ap: 3,
      on: "target",
      statuses: ["slow", "root"],
      damage: 1,
      refund: 2,
      consumes: false,
    });
    expect(read("provoke")).toMatchObject({ ap: 2, on: "self", statuses: ["blessed", "inspired"] });
    expect(read("crushing-blow")).toEqual({
      ap: 5,
      on: "target",
      statuses: ["weak", "exposed"],
      ...bonus,
    });
    expect(read("heal")).toEqual({
      ap: 3,
      on: "self",
      statuses: ["blessed", "inspired"],
      damage: 1,
      refund: 1,
      consumes: false,
    });
    expect(read("smite")).toEqual({
      ap: 3,
      on: "target",
      statuses: ["marked", "exposed"],
      ...bonus,
    });
    expect(read("judgment")).toEqual({ ap: 5, on: "target", statuses: ["weak", "slow"], ...bonus });
    expect(read("frost-nova")).toMatchObject({ ap: 4, on: "target", statuses: ["slow", "root"] });
    expect(read("spark-line")).toEqual({
      ap: 5,
      on: "target",
      statuses: ["marked", "exposed"],
      ...bonus,
    });
    expect(read("frostbite")).toMatchObject({
      ap: 2,
      on: "self",
      statuses: ["blessed", "inspired"],
    });
    expect(read("backstab")).toEqual({
      ap: 3,
      on: "target",
      statuses: ["marked", "slow"],
      damage: 1,
      refund: 1,
      consumes: false,
    });
    expect(read("poison-blade")).toMatchObject({
      ap: 1,
      on: "self",
      statuses: ["blessed", "inspired"],
    });
    expect(read("eviscerate")).toEqual({
      ap: 5,
      on: "target",
      statuses: ["bleed", "poison"],
      ...bonus,
      consumes: true,
    });
    // The bonus is the same at every level.
    expect(read("crushing-blow", 5).damage).toBe(1.5);
    expect(read("charge", 5).refund).toBe(2);
  });
});
