/**
 * One character of the player's and its companions (D21 to D25): who the
 * player commands, when the fight is lost, the leader's focus, and the
 * triggers that say when a companion's skill may be used.
 */
import { indexContent, type Content, type TriggerCondition } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  buildUnitSpec,
  createCombat,
  emptyBuild,
  encounterSetup,
  isPlayerControlled,
  jobOptions,
  leaderFocus,
  leaderOf,
  partyBuilds,
  pointsSummary,
  skillOptions,
  skillTargets,
  triggerHolds,
  validateBuild,
  withItem,
  withJob,
  withLoadoutSkill,
  withoutJob,
  withSkillPoint,
  type CombatState,
  type Hex,
} from "../src/index.ts";
import {
  act,
  at,
  content,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  refusal,
  startFight,
  stats,
  strong,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

const leader = { role: "leader" } as const;
const companion = { role: "companion" } as const;
/** Leaves a unit one hit from going down. */
const nearlyDown = (state: CombatState, unitId: string): void => {
  state.units[unitId]!.hp = 1;
};

/** The game data with another trigger on a skill (and the attributes that trigger reads). */
function withTrigger(
  skillId: string,
  trigger: TriggerCondition[],
  attributes: Record<string, number> = {},
): Content {
  return contentWith((c) => {
    const skill = c.skills.find((s) => s.id === skillId);
    if (!skill) throw new Error(`no skill "${skillId}"`);
    skill.trigger = trigger;
    for (const [name, base] of Object.entries(attributes)) {
      skill.attributes = { ...skill.attributes, [name]: { base, perLevel: 0 } };
    }
  });
}

/** Where `unitId` may aim `skillId` on its turn, as "q,r" keys, sorted. */
function aims(c: Content, state: CombatState, unitId: string, skillId: string): string[] {
  const mine = turnOf(state, unitId, c).state;
  return skillTargets(c, mine, skillId)
    .map((h: Hex) => `${h.q},${h.r}`)
    .sort();
}

describe("the player's own character and its companions (D21)", () => {
  it("the player commands only the leader: companions and monsters are played for them", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [3, 0] },
    ]);
    expect(isPlayerControlled(state.units.p1!)).toBe(true);
    expect(isPlayerControlled(state.units.p2!)).toBe(false);
    expect(isPlayerControlled(state.units.m1!)).toBe(false);
    expect(leaderOf(state, state.units.p2!)?.id).toBe("p1");
    expect(leaderOf(state, state.units.m1!)).toBeUndefined();
  });

  it("a party from the data is the leader first, then its companions", () => {
    const index = indexContent(content);
    for (const party of content.parties) {
      const builds = partyBuilds(content, party.id);
      expect(builds.map((b) => b.id)).toEqual([party.leader, ...party.companions]);
      const encounter = content.encounters[0]!.id;
      const { state } = createCombat(
        content,
        encounterSetup(content, { encounter, party: builds, seed: 1 }),
      );
      const players = Object.values(state.units).filter((u) => u.team === "players");
      expect(players.map((u) => u.role)).toEqual([
        "leader",
        ...party.companions.map(() => "companion"),
      ]);
      expect(players.filter(isPlayerControlled).map((u) => u.sourceId)).toEqual([
        index.presets.get(party.leader)!.id,
      ]);
    }
  });
});

describe("losing the fight (D25)", () => {
  it("the fight is lost as soon as the leader goes down, even with a companion still standing", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: { ...companion, ...tough } },
      { team: "monsters", at: [1, 0], spec: strong },
    ]);
    nearlyDown(state, "p1");
    state = turnOf(state, "m1").state;
    const { state: after, events } = act(state, { type: "attack", target: "p1" });
    expect(after.units.p1!.downed).toBe(true);
    expect(after.units.p2!.downed).toBe(false);
    expect(after.winner).toBe("monsters");
    expect(after.turn).toBeNull();
    expect(eventsOf(events, "combatEnded")).toEqual([{ type: "combatEnded", winner: "monsters" }]);
  });

  it("a companion going down does not end the fight", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: { ...leader, ...tough } },
      { team: "players", at: [1, -1], spec: companion },
      { team: "monsters", at: [1, 0], spec: strong },
    ]);
    nearlyDown(state, "p2");
    state = turnOf(state, "m1").state;
    const { state: after } = act(state, { type: "attack", target: "p2" });
    expect(after.units.p2!.downed).toBe(true);
    expect(after.winner).toBeNull();
  });

  it("the leader still wins by beating every monster, with or without companions standing", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: { ...leader, ...strong } },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [1, 0] },
    ]);
    state.units.p2!.downed = true;
    nearlyDown(state, "m1");
    state = turnOf(state, "p1").state;
    expect(act(state, { type: "attack", target: "m1" }).state.winner).toBe("players");
  });

  it("characters without a role fight to the last one standing, as before", () => {
    let state = startFight([
      { team: "players", at: [0, 0] },
      { team: "players", at: [0, 1], spec: tough },
      { team: "monsters", at: [1, 0], spec: strong },
    ]);
    nearlyDown(state, "p1");
    state = turnOf(state, "m1").state;
    const { state: after } = act(state, { type: "attack", target: "p1" });
    expect(after.units.p1!.downed).toBe(true);
    expect(after.winner).toBeNull();
  });
});

describe("the leader's focus", () => {
  const fight = () =>
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: { ...leader, ...knows({ firebolt: 1 }), ...stats({ int: 9 }) },
      },
      { team: "players", at: [3, -1], spec: companion },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [3, 0], spec: tough },
    ]);

  it("is the enemy the leader last attacked; a companion's attack does not change it", () => {
    let state = fight();
    expect(leaderFocus(state)).toBeUndefined();
    state = act(turnOf(state, "p1").state, { type: "attack", target: "m1" }).state;
    expect(state.focus).toBe("m1");
    expect(leaderFocus(state)?.id).toBe("m1");

    state = act(turnOf(state, "p2").state, { type: "attack", target: "m2" }).state;
    expect(state.focus).toBe("m1");
  });

  it("follows a skill the leader aims at an enemy, and is nobody once that enemy is down", () => {
    let state = fight();
    state = act(turnOf(state, "p1").state, {
      type: "skill",
      skill: "firebolt",
      target: at(3, 0),
    }).state;
    expect(state.focus).toBe("m2");
    state.units.m2!.downed = true;
    expect(leaderFocus(state)).toBeUndefined();
  });
});

describe("Charge and Exploit Weakness: the player sets up, the companion follows up", () => {
  it("a Charge that hits leaves the target Weak for 2 turns, and a Weak unit deals a quarter less damage", () => {
    const fight = () =>
      startFight([
        { team: "players", at: [0, 0], spec: { ...leader, ...tough, ...knows({ charge: 1 }) } },
        { team: "monsters", at: [3, 0], spec: { ...tough, ...strong } },
      ]);
    // Without Charge: the monster walks up and hits for 10.
    let plain = turnOf(fight(), "m1").state;
    plain = act(plain, { type: "move", to: at(1, 0) }).state;
    expect(damageTo(act(plain, { type: "attack", target: "p1" }).events, "p1")).toEqual([10]);

    let state = turnOf(fight(), "p1").state;
    const charge = act(state, { type: "skill", skill: "charge", target: at(3, 0) });
    expect(eventsOf(charge.events, "statusApplied")).toContainEqual(
      expect.objectContaining({ unit: "m1", status: "weak", turns: 2 }),
    );
    state = turnOf(charge.state, "m1").state;
    // 10 before armor, a quarter less while Weak: 7.5, rounded to 8.
    expect(damageTo(act(state, { type: "attack", target: "p1" }).events, "p1")).toEqual([8]);
  });

  const followUp = () =>
    startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [1, -1], spec: { ...companion, ...knows({ "exploit-weakness": 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
  const weaken = (state: CombatState) =>
    state.units.m1!.statuses.push({ status: "weak", turnsLeft: 2, potency: 1 });

  it("Exploit Weakness cannot be used on an enemy that is not Weak, and says when it can", () => {
    const state = turnOf(followUp(), "p2").state;
    expect(skillTargets(sureContent, state, "exploit-weakness")).toEqual([]);
    expect(refusal(state, { type: "skill", skill: "exploit-weakness", target: at(1, 0) })).toBe(
      "Exploit Weakness cannot be used on that target now. When an enemy is Weak, strike it for heavy damage.",
    );
    // Out of reach is still out of reach.
    expect(refusal(state, { type: "skill", skill: "exploit-weakness", target: at(4, 0) })).toBe(
      "Exploit Weakness cannot target that hex.",
    );
  });

  it("Exploit Weakness hits a Weak enemy much harder than a plain strike", () => {
    const state = turnOf(followUp(), "p2").state;
    const [plain] = damageTo(act(state, { type: "attack", target: "m1" }).events, "m1");
    weaken(state);
    expect(skillTargets(sureContent, state, "exploit-weakness")).toEqual([at(1, 0)]);
    const [heavy] = damageTo(
      act(state, { type: "skill", skill: "exploit-weakness", target: at(1, 0) }).events,
      "m1",
    );
    expect(heavy).toBeGreaterThanOrEqual(Math.round(plain! * 1.5));
  });
});

describe("triggers: when a companion's skill may be used (D23)", () => {
  /** A leader, a companion with a ranged enemy skill and a heal, and three monsters. */
  const fight = (leaderReach = 1) =>
    startFight(
      [
        {
          team: "players",
          at: [0, 0],
          spec: { ...leader, ...tough, attack: { range: leaderReach, damage: 6, stat: "str" } },
        },
        {
          team: "players",
          at: [0, 2],
          spec: { ...companion, ...knows({ firebolt: 1, heal: 1 }), ...stats({ int: 9 }) },
        },
        // m1 stands next to the leader; m2 is an archer that reaches it; m3 is far from everybody.
        { team: "monsters", at: [1, 0], spec: tough },
        {
          team: "monsters",
          at: [3, 0],
          spec: { ...tough, attack: { range: 4, damage: 4, stat: "dex" } },
        },
        { team: "monsters", at: [2, 2], spec: tough },
      ],
      { radius: 6 },
    );

  it("a skill without a trigger can be aimed at anything in reach", () => {
    expect(aims(sureContent, fight(), "p2", "firebolt")).toEqual(["1,0", "2,2", "3,0"]);
  });

  it("targetHasStatus: only an enemy carrying one of the statuses", () => {
    const c = withTrigger("firebolt", [{ type: "targetHasStatus", statuses: ["weak", "slow"] }]);
    const state = fight();
    expect(aims(c, state, "p2", "firebolt")).toEqual([]);
    state.units.m3!.statuses.push({ status: "slow", turnsLeft: 2, potency: 1 });
    expect(aims(c, state, "p2", "firebolt")).toEqual(["2,2"]);
  });

  it("targetHpBelow: only a target under that share of its HP", () => {
    const c = withTrigger("heal", [{ type: "targetHpBelow", ratio: "threshold" }], {
      threshold: 0.5,
    });
    const state = fight();
    expect(aims(c, state, "p2", "heal")).toEqual([]);
    state.units.p1!.hp = Math.floor(state.units.p1!.maxHp / 2) - 1;
    expect(aims(c, state, "p2", "heal")).toEqual(["0,0"]);
  });

  it("targetIsLeader: only the leader, not the companion itself", () => {
    const c = withTrigger("heal", [{ type: "targetIsLeader" }]);
    expect(aims(sureContent, fight(), "p2", "heal")).toEqual(["0,0", "0,2"]);
    expect(aims(c, fight(), "p2", "heal")).toEqual(["0,0"]);
  });

  it("targetAdjacentToLeader: only an enemy standing next to the leader", () => {
    const c = withTrigger("firebolt", [{ type: "targetAdjacentToLeader" }]);
    expect(aims(c, fight(), "p2", "firebolt")).toEqual(["1,0"]);
  });

  it("targetThreatensLeader: only an enemy whose attack reaches the leader, and only archers with a minimum reach", () => {
    const anyone = withTrigger("firebolt", [{ type: "targetThreatensLeader" }]);
    expect(aims(anyone, fight(), "p2", "firebolt")).toEqual(["1,0", "3,0"]);
    const archers = withTrigger("firebolt", [{ type: "targetThreatensLeader", minReach: 3 }]);
    expect(aims(archers, fight(), "p2", "firebolt")).toEqual(["3,0"]);
    // A wall between the archer and the leader: no threat.
    const walled = startFight(
      [
        { team: "players", at: [0, 0], spec: leader },
        {
          team: "players",
          at: [2, 2],
          spec: { ...companion, ...knows({ firebolt: 1 }), ...stats({ int: 9 }) },
        },
        { team: "monsters", at: [3, 0], spec: { attack: { range: 4, damage: 4, stat: "dex" } } },
      ],
      {
        radius: 6,
        blocked: [
          [1, 0],
          [2, 0],
        ],
      },
    );
    expect(aims(archers, walled, "p2", "firebolt")).toEqual([]);
  });

  it("targetIsLeaderFocus: only the enemy the leader attacked last", () => {
    const c = withTrigger("firebolt", [{ type: "targetIsLeaderFocus" }]);
    let state = fight();
    expect(aims(c, state, "p2", "firebolt")).toEqual([]);
    state = act(turnOf(state, "p1", c).state, { type: "attack", target: "m1" }, c).state;
    expect(aims(c, state, "p2", "firebolt")).toEqual(["1,0"]);
  });

  it("targetOnTerrain: only a target standing on that ground", () => {
    const c = withTrigger("firebolt", [{ type: "targetOnTerrain", terrains: ["frozen-ground"] }]);
    const state = fight();
    expect(aims(c, state, "p2", "firebolt")).toEqual([]);
    state.arena.terrain["2,2"] = { terrain: "frozen-ground", turnsLeft: 2, potency: 1 };
    state.arena.terrain["1,0"] = { terrain: "burning-ground", turnsLeft: 2, potency: 1 };
    expect(aims(c, state, "p2", "firebolt")).toEqual(["2,2"]);
  });

  it("leaderIsRanged: only while the leader's weapon reaches as far as the data calls ranged", () => {
    const c = withTrigger("firebolt", [
      { type: "leaderIsRanged" },
      { type: "targetAdjacentToLeader" },
    ]);
    const ranged = c.rules.companions.rangedReach;
    expect(aims(c, fight(ranged - 1), "p2", "firebolt")).toEqual([]);
    expect(aims(c, fight(ranged), "p2", "firebolt")).toEqual(["1,0"]);
  });

  it("every condition must hold, and none about the leader holds without a leader", () => {
    const both = withTrigger("firebolt", [
      { type: "targetAdjacentToLeader" },
      { type: "targetHasStatus", statuses: ["weak"] },
    ]);
    const state = fight();
    expect(aims(both, state, "p2", "firebolt")).toEqual([]);
    state.units.m1!.statuses.push({ status: "weak", turnsLeft: 2, potency: 1 });
    expect(aims(both, state, "p2", "firebolt")).toEqual(["1,0"]);

    state.units.p1!.downed = true;
    const skill = both.skills.find((s) => s.id === "firebolt")!;
    expect(triggerHolds(both, state, state.units.p2!, skill, at(1, 0))).toBe(false);
  });
});

describe("cleansing", () => {
  it("a cleanse takes the named statuses off its target and leaves the others", () => {
    const c = contentWith((data) => {
      const heal = data.skills.find((s) => s.id === "heal")!;
      heal.effects = [{ type: "cleanse", statuses: ["weak", "poison"] }];
    });
    let state = startFight(
      [
        { team: "players", at: [0, 0], spec: { ...knows({ heal: 1 }), ...stats({ int: 9 }) } },
        { team: "players", at: [1, 0] },
        { team: "monsters", at: [4, 0] },
      ],
      { content: c },
    );
    state.units.p2!.statuses.push(
      { status: "weak", turnsLeft: 2, potency: 1 },
      { status: "poison", turnsLeft: 2, potency: 2 },
      { status: "slow", turnsLeft: 2, potency: 1 },
    );
    state = turnOf(state, "p1", c).state;
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "heal", target: at(1, 0) },
      c,
    );
    expect(after.units.p2!.statuses.map((s) => s.status)).toEqual(["slow"]);
    expect(
      eventsOf(events, "statusExpired")
        .map((e) => e.status)
        .sort(),
    ).toEqual(["poison", "weak"]);
  });
});

describe("companion builds (D22, D24)", () => {
  const index = indexContent(content);
  const recruit = index.presets.get("shieldbearer-recruit")!;

  it("a companion fights with its job's skills: rules in the loadout, reactions and passives always on", () => {
    const unit = buildUnitSpec(content, recruit);
    expect(unit.role).toBe("companion");
    expect(unit.tags).toEqual(["shieldbearer"]);
    // Its rules, in the order it tries them, as many as it has learned (D30);
    // Guard (a reaction) and its two passives are not in the loadout and still count.
    expect(unit.loadout).toEqual([
      "challenge",
      "sunder",
      "gash",
      "exploit-weakness",
      "shield-bash",
    ]);
    expect(unit.skills).toMatchObject({
      "guard-leader": 1,
      "exploit-weakness": 3,
      bulwark: 2,
      "shield-wall": 2,
    });
  });
});

describe("building a companion (D22, D24)", () => {
  const index = indexContent(content);
  const recruit = index.presets.get("shieldbearer-recruit")!;
  const brakk = index.presets.get("warrior-sword-and-board")!;
  const job = (id: string) => index.jobs.get(id)!;

  it("a new companion starts with its companion job only, and the player's character at the root job", () => {
    const dorn = emptyBuild(content, { id: "c1", name: "Dorn", level: 6, job: "shieldbearer" });
    expect(dorn.jobs).toEqual(["shieldbearer"]);
    expect(validateBuild(content, dorn)).toEqual([]);
    expect(buildUnitSpec(content, dorn).role).toBe("companion");

    expect(emptyBuild(content, { id: "p1", name: "Brakk" }).jobs).toEqual(["adventurer"]);
    expect(() => emptyBuild(content, { id: "c2", name: "Dorn", job: "warrior" })).toThrow(
      /"warrior" is not a companion job/,
    );
    expect(() => emptyBuild(content, { id: "c3", name: "Dorn", job: "pirate" })).toThrow(
      /unknown job "pirate"/,
    );
  });

  it("a companion keeps its one job: it takes no player job and cannot drop its own", () => {
    expect(withJob(content, recruit, "warrior")).toEqual({
      ok: false,
      error: "Dorn is a companion and holds only the Shieldbearer job.",
    });
    expect(withJob(content, recruit, "adventurer")).toEqual({
      ok: false,
      error: "Dorn is a companion and holds only the Shieldbearer job.",
    });
    expect(withoutJob(content, recruit, "shieldbearer")).toEqual({
      ok: false,
      error: "Dorn is a Shieldbearer; a companion keeps its job.",
    });
    expect(validateBuild(content, { ...recruit, jobs: ["shieldbearer", "adventurer"] })).toContain(
      "Dorn is a companion and holds only the Shieldbearer job.",
    );
  });

  it("the player's character cannot take a companion job", () => {
    expect(withJob(content, brakk, "shieldbearer")).toEqual({
      ok: false,
      error: "Shieldbearer is a companion job; Brakk is not a companion.",
    });
    expect(validateBuild(content, { ...brakk, jobs: [...brakk.jobs, "shieldbearer"] })).toContain(
      "Shieldbearer is a companion job; Brakk is not a companion.",
    );
  });

  it("each kind of character sees its own jobs", () => {
    const companionSees = jobOptions(content, recruit).map((o) => o.job.id);
    expect(companionSees).toEqual(
      content.jobs.filter((j) => j.holder === "companion").map((j) => j.id),
    );
    expect(jobOptions(content, recruit).find((o) => o.held)?.job).toBe(job("shieldbearer"));

    const playerSees = jobOptions(content, brakk).map((o) => o.job.id);
    expect(playerSees).toContain("warrior");
    expect(playerSees).not.toContain("shieldbearer");
  });

  it("a companion spends its points in its job's small tree, one per level like anyone (D8, D24)", () => {
    let dorn = emptyBuild(content, { id: "c1", name: "Dorn", level: 2, job: "shieldbearer" });
    const tree = skillOptions(content, dorn).map((o) => o.skill.id);
    expect(tree).toEqual(content.skills.filter((s) => s.job === "shieldbearer").map((s) => s.id));

    for (const skill of ["exploit-weakness", "bulwark"]) {
      const edit = withSkillPoint(content, dorn, skill, 1);
      expect(edit.ok, skill).toBe(true);
      if (edit.ok) dorn = edit.build;
    }
    expect(pointsSummary(content, dorn)).toMatchObject({ total: 2, spent: 2, left: 0 });
    expect(withSkillPoint(content, dorn, "bulwark", 1)).toEqual({
      ok: false,
      error: "Dorn has no skill points left: a level 2 character has 2.",
    });
    expect(withSkillPoint(content, dorn, "swipe", 1).ok).toBe(false);

    const equipped = withLoadoutSkill(content, dorn, "exploit-weakness");
    expect(equipped.ok && equipped.build.loadout).toEqual(["exploit-weakness"]);
    expect(equipped.ok && validateBuild(content, equipped.build)).toEqual([]);
  });

  it("a companion wears gear like anyone (D27)", () => {
    const dorn = emptyBuild(content, { id: "c1", name: "Dorn", level: 2, job: "shieldbearer" });
    const armed = withItem(content, dorn, { item: "short-sword", rarity: "common", affixes: [] });
    expect(armed.ok).toBe(true);
    if (armed.ok) expect(buildUnitSpec(content, armed.build).attack.damage).toBe(6);
  });
});
