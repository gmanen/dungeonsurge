/**
 * Setups in both directions (D28): a companion lays the setups its leader's
 * loadout pays off on, and the party's combos can be read before a fight.
 *
 * The leader's payoff skill is Exploit Weakness turned into a plain strike
 * that deals double damage to a Weak target ("Telling Blow"). The companion's
 * setup rule is Web Spit turned into "Mark": leaves an enemy Weak.
 */
import type { Content, TriggerCondition } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  comboLinks,
  ruleNeeds,
  skillTargets,
  type CombatState,
  type Hex,
  type UnitSpec,
} from "../src/index.ts";
import {
  content,
  contentWith,
  knows,
  refusal,
  spec,
  startFight,
  stats,
  tough,
  turnOf,
} from "./helpers.ts";

const skillOf = (c: Content, id: string) => c.skills.find((s) => s.id === id)!;

/** The data with Telling Blow (payoff on Weak) and Mark (applies Weak, under `trigger`). */
const twoWay = (trigger: TriggerCondition[]): Content =>
  contentWith((d) => {
    const blow = skillOf(d, "exploit-weakness");
    delete blow.trigger;
    blow.name = "Telling Blow";
    blow.attributes = {
      damageMultiplier: { base: 1, perLevel: 0 },
      bonus: { base: 2, perLevel: 0 },
    };
    blow.payoff = { on: "target", statuses: ["weak"], damage: "bonus" };

    const mark = skillOf(d, "web-spit");
    mark.name = "Mark";
    mark.cost = { ap: 2 };
    mark.attributes = { weakTurns: { base: 2, perLevel: 0 } };
    mark.effects = [{ type: "status", status: "weak", turns: "weakTurns" }];
    mark.trigger = trigger;
  });

const key = (h: Hex): string => `${h.q},${h.r}`;
const aims = (c: Content, state: CombatState, unitId: string, skillId: string): string[] =>
  skillTargets(c, turnOf(state, unitId, c).state, skillId)
    .map(key)
    .sort();

/** The leader (p1) and a companion with Mark (p2), facing two monsters in the companion's reach. */
const fight = (c: Content, leaderSpec: Partial<UnitSpec>): CombatState =>
  startFight(
    [
      { team: "players", at: [0, 0], spec: { role: "leader", ...tough, ...leaderSpec } },
      {
        team: "players",
        at: [0, 1],
        spec: {
          role: "companion",
          name: "Sela",
          ...stats({ agi: 20 }),
          ...knows({ "web-spit": 1 }),
        },
      },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [2, 0], spec: tough },
    ],
    { content: c },
  );

describe("leaderExploits: a companion sets up what its leader can use", () => {
  const c = twoWay([{ type: "leaderExploits" }]);

  it("the rule holds when a skill in the leader's loadout pays off on the status it applies", () => {
    const state = fight(c, knows({ "exploit-weakness": 1 }));
    expect(aims(c, state, "p2", "web-spit")).toEqual(["1,0", "2,0"]);
  });

  it("the rule sits idle when the leader has no use for the status", () => {
    const state = fight(c, knows({ firebolt: 1 }));
    expect(aims(c, state, "p2", "web-spit")).toEqual([]);
    expect(
      refusal(
        turnOf(state, "p2", c).state,
        { type: "skill", skill: "web-spit", target: { q: 1, r: 0 } },
        c,
      ),
    ).toMatch(/Mark/);
  });

  it("goes by the loadout, not by what the leader has learned", () => {
    const state = fight(c, { skills: { "exploit-weakness": 1 }, loadout: [] });
    expect(aims(c, state, "p2", "web-spit")).toEqual([]);
  });

  it("never holds once the leader is down", () => {
    const state = fight(c, knows({ "exploit-weakness": 1 }));
    state.units.p1!.downed = true;
    expect(aims(c, state, "p2", "web-spit")).toEqual([]);
  });
});

describe("targetLacksStatus: a setup is not laid twice", () => {
  it("the rule skips a target that already carries the status", () => {
    const c = twoWay([{ type: "targetLacksStatus", statuses: ["weak", "stunned"] }]);
    const state = fight(c, {});
    expect(aims(c, state, "p2", "web-spit")).toEqual(["1,0", "2,0"]);
    state.units.m1!.statuses.push({ status: "weak", turnsLeft: 2, potency: 1 });
    expect(aims(c, state, "p2", "web-spit")).toEqual(["2,0"]);
  });
});

describe("the combos of a party, read from the data", () => {
  const c = twoWay([{ type: "leaderExploits" }, { type: "targetLacksStatus", statuses: ["weak"] }]);
  const member = (role: "leader" | "companion", skills: string[], extra: Partial<UnitSpec> = {}) =>
    spec({
      role,
      loadout: skills,
      skills: Object.fromEntries(skills.map((id) => [id, 1])),
      ...extra,
    });

  it("a companion's setup links to the leader's payoff", () => {
    const party = [member("leader", ["exploit-weakness"]), member("companion", ["web-spit"])];
    expect(comboLinks(c, party)).toEqual([
      {
        kind: "status",
        id: "weak",
        from: { member: 1, skill: "web-spit" },
        to: { member: 0, skill: "exploit-weakness", how: "payoff" },
      },
    ]);
  });

  it("the leader's setup links to a companion's rule that triggers on it, as in the real data", () => {
    // Smite leaves its target Weak; the real Exploit Weakness waits for a Weak enemy.
    const party = [member("leader", ["smite"]), member("companion", ["exploit-weakness"])];
    expect(comboLinks(content, party)).toEqual([
      {
        kind: "status",
        id: "weak",
        from: { member: 0, skill: "smite" },
        to: { member: 1, skill: "exploit-weakness", how: "trigger" },
      },
    ]);
  });

  it("a weapon that applies a status on hit is a setup too, and ground counts for rules about ground", () => {
    const venomous = member("leader", [], {
      onHit: [
        {
          kind: "on-hit",
          chance: 1,
          apply: { type: "status", status: "weak", turns: 2, potency: 1 },
        },
      ],
    });
    expect(comboLinks(content, [venomous, member("companion", ["exploit-weakness"])])).toEqual([
      {
        kind: "status",
        id: "weak",
        from: { member: 0, skill: null },
        to: { member: 1, skill: "exploit-weakness", how: "trigger" },
      },
    ]);
    // Firebolt leaves burning ground; Fan the Flames waits for an enemy standing on it.
    const links = comboLinks(content, [
      member("leader", ["firebolt"]),
      member("companion", ["fan-the-flames"]),
    ]);
    expect(links.map((l) => `${l.kind} ${l.id} ${l.from.skill} > ${l.to.skill}`)).toContain(
      "terrain burning-ground firebolt > fan-the-flames",
    );
  });

  it("a skill never links to itself, and a party without setups has no combos", () => {
    expect(comboLinks(c, [member("leader", ["firebolt"]), member("companion", ["heal"])])).toEqual(
      [],
    );
    const selfServing = contentWith((d) => {
      const blow = skillOf(d, "exploit-weakness");
      blow.attributes.weakTurns = { base: 2, perLevel: 0 };
      blow.effects!.push({ type: "status", status: "weak", turns: "weakTurns" });
    }, c);
    expect(comboLinks(selfServing, [member("leader", ["exploit-weakness"])])).toEqual([]);
  });

  it("says what a companion's rule needs from the party, and whether the party brings it", () => {
    const withPayoff = [member("leader", ["exploit-weakness"]), member("companion", ["web-spit"])];
    const without = [member("leader", ["firebolt"]), member("companion", ["web-spit"])];
    expect(ruleNeeds(c, withPayoff, 1, "web-spit")).toEqual([
      { kind: "leaderPayoff", ids: ["weak"], met: true },
    ]);
    expect(ruleNeeds(c, without, 1, "web-spit")).toEqual([
      { kind: "leaderPayoff", ids: ["weak"], met: false },
    ]);

    // The real Exploit Weakness needs somebody to make an enemy Weak.
    const smiter = [member("leader", ["smite"]), member("companion", ["exploit-weakness"])];
    const healer = [member("leader", ["heal"]), member("companion", ["exploit-weakness"])];
    expect(ruleNeeds(content, smiter, 1, "exploit-weakness")).toEqual([
      { kind: "status", ids: ["weak"], met: true },
    ]);
    expect(ruleNeeds(content, healer, 1, "exploit-weakness")).toEqual([
      { kind: "status", ids: ["weak"], met: false },
    ]);
    // A rule that depends on nobody needs nothing.
    expect(ruleNeeds(content, healer, 0, "heal")).toEqual([]);
  });

  it("a rule for ranged leaders is met by a leader whose weapon reaches far enough", () => {
    const reach = content.rules.companions.rangedReach;
    const ranged = contentWith((d) => {
      skillOf(d, "firebolt").trigger = [{ type: "leaderIsRanged" }];
    }, content);
    const party = (range: number) => [
      member("leader", [], { attack: { range, damage: 4, stat: "dex" } }),
      member("companion", ["firebolt"]),
    ];
    expect(ruleNeeds(ranged, party(reach), 1, "firebolt")).toEqual([
      { kind: "rangedLeader", ids: [], met: true },
    ]);
    expect(ruleNeeds(ranged, party(reach - 1), 1, "firebolt")).toEqual([
      { kind: "rangedLeader", ids: [], met: false },
    ]);
  });
});
