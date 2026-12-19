/**
 * How a companion plays (D21, D23, D26, D30): the first rule of its loadout
 * that it can apply, else an attack on the enemy its leader attacked last,
 * else a walk back to its leader; and never in the leader's way. Over a turn
 * of action points (D29) that is: its rules in their order while it can pay
 * for them, then its basic attack, then its place.
 */
import type { Content, Skill, TriggerCondition } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  chooseCommand,
  createCombat,
  createRng,
  encounterSetup,
  hexDistance,
  hexLine,
  partyBuilds,
  rankCommands,
  simulateFight,
  type CombatEvent,
  type CombatState,
  type Command,
  type Hex,
  type UnitSpec,
} from "../src/index.ts";
import {
  act,
  at,
  content,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  spec,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

const leader = { role: "leader", ...tough } as const;
/**
 * A companion with 3 action points, the price of one skill or one basic
 * attack: most tests below are about the one thing it chooses to do. What it
 * does with a whole turn of 6 is under "a turn of action points".
 */
const companion = { role: "companion", actionPoints: 3, ...tough } as const;
/** A companion with a whole turn of action points. */
const fresh = { role: "companion", ...tough } as const;
const bow = { range: 4, damage: 6, stat: "dex" };
const follow = sureContent.rules.companions.followDistance;

/** Plays the current unit's whole turn with the AI. */
function playTurn(state: CombatState, c: Content = sureContent) {
  const unit = state.turn?.unit;
  const commands: Command[] = [];
  const events: CombatEvent[] = [];
  for (let i = 0; i < 30 && state.turn?.unit === unit; i++) {
    const command = chooseCommand(c, state);
    commands.push(command);
    const step = act(state, command, c);
    events.push(...step.events);
    state = step.state;
    if (command.type === "endTurn") break;
  }
  expect(commands.at(-1)?.type === "endTurn" || state.winner !== null, "the turn never ended").toBe(
    true,
  );
  return { state, commands, events };
}

/** Plays `unitId`'s next turn with the AI, whoever acts before it standing still. */
const turnFor = (state: CombatState, unitId: string, c: Content = sureContent) =>
  playTurn(turnOf(state, unitId, c).state, c);

const between = (state: CombatState, a: string, b: string): number =>
  hexDistance(state.units[a]!.position, state.units[b]!.position);

const weaken = (state: CombatState, unitId: string): void => {
  state.units[unitId]!.statuses.push({ status: "weak", turnsLeft: 3, potency: 1 });
};

/** Who was attacked or aimed at with a skill, in order: "attack m1", "exploit-weakness 1,0". */
const actions = (commands: Command[]): string[] =>
  commands.flatMap((c) =>
    c.type === "attack"
      ? [`attack ${c.target}`]
      : c.type === "skill"
        ? [`${c.skill} ${c.target.q},${c.target.r}`]
        : [],
  );

/** The game data with a trigger put on a skill (and the attributes that trigger reads). */
function withTrigger(
  skillId: string,
  trigger: TriggerCondition[],
  attributes: Record<string, number> = {},
  base: Content = sureContent,
): Content {
  return contentWith((c) => {
    const skill = c.skills.find((s) => s.id === skillId);
    if (!skill) throw new Error(`no skill "${skillId}"`);
    skill.trigger = trigger;
    for (const [name, value] of Object.entries(attributes)) {
      skill.attributes = { ...skill.attributes, [name]: { base: value, perLevel: 0 } };
    }
  }, base);
}

describe("a companion's rules: the first one it can apply", () => {
  it("a companion uses Exploit Weakness on a Weak enemy even when another enemy is closer", () => {
    const state = startFight([
      { team: "players", at: [-2, 0], spec: leader },
      { team: "players", at: [0, 0], spec: { ...companion, ...knows({ "exploit-weakness": 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [3, -2], spec: tough },
    ]);
    weaken(state, "m2");
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["exploit-weakness 3,-2"]);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "p2", target: "m2" }]);
  });

  it("it goes for the Weak enemy even when that is not the one its leader attacked last", () => {
    const state = startFight([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, 0], spec: { ...companion, ...knows({ "exploit-weakness": 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [0, 1], spec: tough },
    ]);
    state.focus = "m1";
    weaken(state, "m2");
    expect(actions(turnFor(state, "p2").commands)).toEqual(["exploit-weakness 0,1"]);
  });

  it("with nobody Weak the rule does not apply: it makes its basic attack", () => {
    const state = startFight([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, 0], spec: { ...companion, ...knows({ "exploit-weakness": 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
    expect(actions(turnFor(state, "p2").commands)).toEqual(["attack m1"]);
  });

  describe("rules are tried in loadout order", () => {
    // Two rules for the same moment: both want a Weak enemy.
    const c = withTrigger("firebolt", [{ type: "targetHasStatus", statuses: ["weak"] }]);
    const fight = (loadout: string[], weak = true) => {
      const state = startFight(
        [
          { team: "players", at: [-1, 0], spec: leader },
          {
            team: "players",
            at: [0, 0],
            spec: { ...companion, skills: { firebolt: 1, "exploit-weakness": 1 }, loadout },
          },
          { team: "monsters", at: [1, 0], spec: tough },
        ],
        { content: c },
      );
      if (weak) weaken(state, "m1");
      return state;
    };

    it("the first rule of the loadout that can be applied is the one used", () => {
      const first = turnFor(fight(["firebolt", "exploit-weakness"]), "p2", c);
      expect(actions(first.commands)).toEqual(["firebolt 1,0"]);
      const other = turnFor(fight(["exploit-weakness", "firebolt"]), "p2", c);
      expect(actions(other.commands)).toEqual(["exploit-weakness 1,0"]);
    });

    it("a rule that cannot be applied now gives way to the next one", () => {
      const state = fight(["exploit-weakness", "firebolt"]);
      state.units.p2!.cooldowns["exploit-weakness"] = 2;
      expect(actions(turnFor(state, "p2", c).commands)).toEqual(["firebolt 1,0"]);
    });

    it("when none can, it falls back on its basic attack", () => {
      const state = fight(["firebolt", "exploit-weakness"], false);
      expect(actions(turnFor(state, "p2", c).commands)).toEqual(["attack m1"]);
    });
  });

  it("a skill without a trigger is a rule that always holds: it comes before the basic attack", () => {
    const state = startFight([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, 0], spec: { ...companion, ...knows({ backstab: 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
    expect(actions(turnFor(state, "p2").commands)).toEqual(["backstab 1,0"]);
  });

  it("a rule whose use would bring nothing is passed over: nobody is healed at full health", () => {
    const fight = () =>
      startFight([
        { team: "players", at: [0, 0], spec: leader },
        {
          team: "players",
          at: [-1, 0],
          spec: { ...companion, ...knows({ heal: 1, backstab: 1 }) },
        },
        { team: "monsters", at: [-2, 0], spec: tough },
      ]);
    expect(actions(turnFor(fight(), "p2").commands)).toEqual(["backstab -2,0"]);

    const hurt = fight();
    hurt.units.p1!.hp = 20;
    expect(actions(turnFor(hurt, "p2").commands)).toEqual(["heal 0,0"]);
  });

  it("it walks to where the rule can be applied, and not through a fire that costs more than the rule brings", () => {
    const fight = () => {
      const state = startFight(
        [
          { team: "players", at: [-3, 0], spec: leader },
          {
            team: "players",
            at: [-2, 0],
            spec: { ...companion, ...knows({ "exploit-weakness": 1 }) },
          },
          { team: "monsters", at: [1, 0], spec: tough },
        ],
        {
          // A wall with one gap, at (0, 0).
          blocked: [
            [0, -5],
            [0, -4],
            [0, -3],
            [0, -2],
            [0, -1],
            [0, 1],
            [0, 2],
            [0, 3],
            [0, 4],
            [0, 5],
            [-1, 1],
            [1, -1],
          ],
        },
      );
      weaken(state, "m1");
      return state;
    };
    expect(actions(turnFor(fight(), "p2").commands)).toEqual(["exploit-weakness 1,0"]);

    const burning = fight();
    burning.arena.terrain["0,0"] = { terrain: "burning-ground", turnsLeft: 3, potency: 60 };
    const turn = turnFor(burning, "p2");
    expect(actions(turn.commands)).toEqual([]);
    expect(damageTo(turn.events, "p2")).toEqual([]);
  });
});

describe("a companion with no rule to apply", () => {
  it("with no rule to apply it attacks the enemy its leader attacked last", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: { ...leader, ...stats({ con: 50, agi: 40 }) } },
      { team: "players", at: [0, 1], spec: companion },
      // m1 stands next to the companion and is badly hurt; m2 is the one the leader hits.
      { team: "monsters", at: [-1, 2], spec: tough },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
    state.units.m1!.hp = 5;
    state = act(turnOf(state, "p1").state, { type: "attack", target: "m2" }).state;
    expect(state.focus).toBe("m2");
    expect(actions(turnFor(state, "p2").commands)).toEqual(["attack m2"]);
  });

  it("it goes as far as it must for its leader's focus", () => {
    const state = startFight([
      { team: "players", at: [-3, 0], spec: { ...leader, attack: bow } },
      { team: "players", at: [-2, 0], spec: companion },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    state.focus = "m1";
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["attack m1"]);
    expect(between(turn.state, "p2", "p1")).toBeGreaterThan(follow);
  });

  it("it does not leave its leader for an enemy that is not the leader's focus", () => {
    const state = startFight([
      { team: "players", at: [-3, 0], spec: { ...leader, attack: bow } },
      { team: "players", at: [-2, 0], spec: companion },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual([]);
    expect(between(turn.state, "p2", "p1")).toBeLessThanOrEqual(follow);
  });

  it("it walks back toward its leader rather than chase a far enemy", () => {
    const state = startFight([
      { team: "players", at: [-4, 0], spec: leader },
      { team: "players", at: [1, 0], spec: companion },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual([]);
    expect(between(turn.state, "p2", "p1")).toBeLessThan(between(state, "p2", "p1"));
    expect(between(turn.state, "p2", "m1")).toBeGreaterThan(between(state, "p2", "m1"));
    // Next turn it is back at its leader's side.
    const next = turnFor(turn.state, "p2");
    expect(between(next.state, "p2", "p1")).toBeLessThanOrEqual(follow);
  });

  it("it hits an enemy within reach of its place and steps back to its leader", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [2, 0], spec: companion },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["attack m1"]);
    expect(between(turn.state, "p2", "p1")).toBeLessThanOrEqual(follow);
  });

  it("of two enemies in reach it attacks the one whose attack reaches its leader", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: companion },
      // m1 stands next to the leader; m2 does not, and is nearly down.
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [0, 2], spec: tough },
    ]);
    state.units.m2!.hp = 5;
    expect(actions(turnFor(state, "p2").commands)).toEqual(["attack m1"]);
  });

  it("with nobody threatening its leader it attacks the best target it can reach from its place", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [1, 1], spec: tough },
      { team: "monsters", at: [0, 2], spec: tough },
    ]);
    state.units.m2!.hp = 5;
    expect(actions(turnFor(state, "p2").commands)).toEqual(["attack m2"]);
  });

  it("with nothing to hit it moves up with its leader, towards the leader's enemy", () => {
    const state = startFight([
      { team: "players", at: [-2, 0], spec: leader },
      { team: "players", at: [-4, 0], spec: companion },
      { team: "monsters", at: [5, 0], spec: tough },
    ]);
    const turn = turnFor(state, "p2");
    expect(between(turn.state, "p2", "p1")).toBeLessThanOrEqual(follow);
    // Ahead of the leader rather than behind it.
    expect(between(turn.state, "p2", "m1")).toBeLessThan(between(turn.state, "p1", "m1"));
  });

  it("a Shieldbearer keeps within the reach of its Guard, even with a longer leash", () => {
    const c = contentWith((data) => {
      data.rules.companions.followDistance = 4;
    });
    const guard = c.skills.find((s) => s.id === "guard-leader")!.attributes.range!.base;
    const fight = (skills: Partial<UnitSpec>) =>
      startFight(
        [
          { team: "players", at: [-2, 0], spec: leader },
          { team: "players", at: [-2, 1], spec: { ...companion, ...skills } },
          { team: "monsters", at: [5, -1], spec: tough },
        ],
        { content: c },
      );
    // Anyone else goes as far ahead of the leader as the rules allow.
    const plain = turnFor(fight({}), "p2", c).state;
    expect(between(plain, "p2", "p1")).toBeGreaterThan(guard);
    expect(between(plain, "p2", "p1")).toBeLessThanOrEqual(4);
    const bearer = turnFor(fight(knows({ "guard-leader": 1 })), "p2", c).state;
    expect(between(bearer, "p2", "p1")).toBeLessThanOrEqual(guard);
  });

  it("without a leader on its side it plays like anyone on autoplay", () => {
    const state = startFight([
      { team: "players", at: [-4, 0], spec: companion },
      { team: "monsters", at: [0, 0], spec: tough },
    ]);
    expect(actions(turnFor(state, "p1").commands)).toEqual(["attack m1"]);
  });
});

describe("a companion is never in its leader's way", () => {
  const onLine = (state: CombatState, from: string, to: string, h: Hex): boolean =>
    hexLine(state.units[from]!.position, state.units[to]!.position)
      .slice(1, -1)
      .some((x) => x.q === h.q && x.r === h.r);

  it("it never ends its move on the hex between its leader and the leader's target when it has another", () => {
    // Walking: the hex within its leash nearest to the enemy is on the line. It takes another.
    const walking = startFight([
      { team: "players", at: [-3, 0], spec: leader },
      { team: "players", at: [-3, 1], spec: companion },
      { team: "monsters", at: [3, 0], spec: tough },
    ]);
    const walked = turnFor(walking, "p2").state;
    expect(onLine(walked, "p1", "m1", walked.units.p2!.position)).toBe(false);
    expect(between(walked, "p2", "p1")).toBeLessThanOrEqual(follow);

    // Attacking the leader's focus: from beside the line, not from the hex the leader would step on.
    const attacking = startFight([
      { team: "players", at: [-2, 0], spec: leader },
      { team: "players", at: [-1, 0], spec: companion },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    attacking.focus = "m1";
    const turn = turnFor(attacking, "p2");
    expect(actions(turn.commands)).toEqual(["attack m1"]);
    expect(onLine(turn.state, "p1", "m1", turn.state.units.p2!.position)).toBe(false);
  });

  it("it steps off the line it stands on, even with nothing else to do", () => {
    const state = startFight([
      { team: "players", at: [-3, 0], spec: leader },
      { team: "players", at: [-2, 0], spec: companion },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    const after = turnFor(state, "p2").state;
    expect(onLine(after, "p1", "m1", after.units.p2!.position)).toBe(false);
  });

  /**
   * A corridor one hex wide along r = 0, from (0, 0) to (2, 0), closed at
   * its far end: the only hex next to the monster on (3, 0) is (2, 0).
   */
  const corridor: Array<[number, number]> = [
    [0, -1],
    [1, -1],
    [2, -1],
    [3, -1],
    [4, -1],
    [-1, 1],
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 0],
  ];
  const inCorridor = (h: Hex): boolean => h.r === 0 && h.q >= 0 && h.q <= 2;

  it("in a corridor one hex wide it does not take the only hex its leader can strike from", () => {
    const state = startFight(
      [
        { team: "players", at: [-2, 0], spec: leader },
        { team: "players", at: [-1, 0], spec: companion },
        { team: "monsters", at: [3, 0], spec: tough },
      ],
      { blocked: corridor },
    );
    state.focus = "m1";
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual([]);
    expect(inCorridor(turn.state.units.p2!.position)).toBe(false);
    // The leader can now walk in and strike.
    const strike = turnFor(turn.state, "p1");
    expect(eventsOf(strike.events, "attacked")[0]).toMatchObject({ unit: "p1", target: "m1" });
  });

  it("it does strike from there when it can step out again afterwards", () => {
    const state = startFight(
      [
        { team: "players", at: [-2, 0], spec: leader },
        // Fast enough to go in, strike and come out: 6 hexes a turn.
        { team: "players", at: [0, 0], spec: { ...companion, ...stats({ con: 50, agi: 15 }) } },
        { team: "monsters", at: [3, 0], spec: tough },
      ],
      { blocked: corridor },
    );
    state.focus = "m1";
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["attack m1"]);
    expect(inCorridor(turn.state.units.p2!.position)).toBe(false);
  });

  it("it does not walk onto burning ground to stand nearer to its leader's enemy", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [-1, 0], spec: companion },
      { team: "monsters", at: [5, -1], spec: tough },
    ]);
    // The hexes on the enemy's side of the leader burn.
    for (const key of ["1,0", "2,0", "1,-1", "2,-1", "2,-2", "1,1", "0,1", "0,-1", "1,-2", "0,2"]) {
      state.arena.terrain[key] = { terrain: "burning-ground", turnsLeft: 3, potency: 3 };
    }
    const turn = turnFor(state, "p2");
    expect(damageTo(turn.events, "p2")).toEqual([]);
    const { q, r } = turn.state.units.p2!.position;
    expect(turn.state.arena.terrain[`${q},${r}`]).toBeUndefined();
  });
});

describe("companions that do not fight in the front", () => {
  it("a companion with a bow shoots its leader's focus from a distance, near its leader", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader },
      { team: "players", at: [-1, 0], spec: { ...companion, attack: bow } },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [-1, -1], spec: tough },
    ]);
    state.focus = "m1";
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["attack m1"]);
    // It stepped away from the monster next to it, and stayed with its leader.
    expect(between(turn.state, "p2", "m2")).toBeGreaterThan(1);
    expect(between(turn.state, "p2", "m1")).toBeGreaterThan(1);
    expect(between(turn.state, "p2", "p1")).toBeLessThanOrEqual(follow);
  });

  describe("a healer", () => {
    // Heal as a companion's rule: "when the leader is under half its health, heal it".
    const c = withTrigger(
      "heal",
      [{ type: "targetIsLeader" }, { type: "targetHpBelow", ratio: "threshold" }],
      { threshold: 0.5 },
    );
    const fight = () =>
      startFight(
        [
          { team: "players", at: [0, 0], spec: leader },
          { team: "players", at: [-1, 0], spec: { ...companion, ...knows({ heal: 1 }) } },
          { team: "monsters", at: [1, 0], spec: tough },
          { team: "monsters", at: [-2, 2], spec: tough },
        ],
        { content: c },
      );

    it("heals its leader when its rule says so", () => {
      const state = fight();
      state.units.p1!.hp = Math.floor(state.units.p1!.maxHp * 0.4);
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands)).toEqual(["heal 0,0"]);
      expect(eventsOf(turn.events, "healed")).toMatchObject([{ unit: "p1", source: "p2" }]);
    });

    it("with nothing to do it stays behind its leader instead of walking up to strike", () => {
      const state = startFight(
        [
          { team: "players", at: [0, 0], spec: leader },
          // Three hexes a turn: enough to reach the leader's enemy, not to come back.
          {
            team: "players",
            at: [-2, 0],
            spec: { ...companion, ...knows({ heal: 1 }), ...stats({ con: 50, agi: 0 }) },
          },
          { team: "monsters", at: [1, 0], spec: tough },
        ],
        { content: c },
      );
      state.focus = "m1";
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands)).toEqual([]);
      expect(between(turn.state, "p2", "m1")).toBeGreaterThan(between(turn.state, "p1", "m1"));
      expect(between(turn.state, "p2", "p1")).toBeLessThanOrEqual(follow);
    });

    it("it strikes its leader's focus when it can step back behind its leader afterwards", () => {
      const state = fight();
      state.focus = "m1";
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands)).toEqual(["attack m1"]);
      const nearest = (id: string) =>
        Math.min(between(turn.state, id, "m1"), between(turn.state, id, "m2"));
      expect(nearest("p2")).toBeGreaterThan(nearest("p1"));
    });

    it("it does strike an enemy next to it when it has nowhere better to stand", () => {
      const state = startFight(
        [
          { team: "players", at: [0, 0], spec: leader },
          { team: "players", at: [-1, 0], spec: { ...companion, ...knows({ heal: 1 }) } },
          { team: "monsters", at: [-2, 0], spec: tough },
        ],
        { content: c },
      );
      // Rooted next to a monster: no stepping away from it.
      state.units.p2!.statuses.push({ status: "root", turnsLeft: 2, potency: 1, flags: ["root"] });
      expect(actions(turnFor(state, "p2", c).commands)).toEqual(["attack m1"]);
    });
  });
});

describe("the leader sets up, the companion follows up", () => {
  /** A Warrior leader with Charge and a companion with Exploit Weakness, against two brutes. */
  const squad = () =>
    startFight(
      [
        {
          team: "players",
          at: [-3, 0],
          spec: { ...leader, ...knows({ charge: 1 }), ...stats({ con: 50, str: 8 }) },
        },
        {
          team: "players",
          at: [-3, 1],
          spec: { ...companion, ...knows({ "exploit-weakness": 1, "guard-leader": 1 }) },
        },
        { team: "monsters", at: [2, 0], spec: { kind: "monster", ai: "rusher", ...tough } },
        { team: "monsters", at: [2, 1], spec: { kind: "monster", ai: "rusher", ...tough } },
      ],
      { seed: 4 },
    );

  describe("a leader on autoplay sets its companion's rule up", () => {
    // A Charge that hits for much less than a plain blow, on an enemy that
    // attacks once a turn: its weakness alone is worth less than a blow, so
    // the Charge is only worth it for what it sets up.
    const c = contentWith((data) => {
      const charge = data.skills.find((s) => s.id === "charge")!;
      charge.attributes.damageMultiplier = { base: 0.3, perLevel: 0 };
    });
    const fight = (mate: Partial<UnitSpec>, at: [number, number] = [1, -1]) =>
      startFight(
        [
          { team: "players", at: [0, 0], spec: { ...leader, ...knows({ charge: 1 }) } },
          { team: "players", at, spec: { ...companion, ...mate } },
          { team: "monsters", at: [1, 0], spec: { ...tough, actionPoints: 3 } },
        ],
        { content: c },
      );

    it("it leaves an enemy Weak when a companion can exploit that on its next turn", () => {
      // The companion has trained the rule: it more than doubles its blow on a Weak enemy.
      const state = fight(knows({ "exploit-weakness": 5 }));
      // The Charge for 3 action points, then a plain blow with the 3 that are left.
      const opening = turnFor(state, "p1", c);
      expect(actions(opening.commands)).toEqual(["charge 1,0", "attack m1"]);
      const followUp = turnFor(opening.state, "p2", c);
      expect(actions(followUp.commands)).toEqual(["exploit-weakness 1,0"]);
    });

    it("it strikes plainly when nobody would follow up", () => {
      const plainly = ["attack m1", "attack m1"];
      // No companion with that rule...
      expect(actions(turnFor(fight({}), "p1", c).commands)).toEqual(plainly);
      // ...or one too far away to get there...
      const far = fight(knows({ "exploit-weakness": 5 }), [-5, 0]);
      far.units.p2!.statuses.push({ status: "root", turnsLeft: 3, potency: 1, flags: ["root"] });
      expect(actions(turnFor(far, "p1", c).commands)).toEqual(plainly);
      // ...or an enemy that is Weak already.
      const weak = fight(knows({ "exploit-weakness": 5 }));
      weaken(weak, "m1");
      expect(actions(turnFor(weak, "p1", c).commands)).toEqual(plainly);
    });
  });

  it("over a whole fight on autoplay the leader charges, the companion exploits the weakness and guards", () => {
    const result = simulateFight(sureContent, {
      seed: 4,
      arenaRadius: 5,
      blocked: [],
      units: Object.values(squad().units).map((u) => ({
        spec: spec({
          name: u.name,
          kind: u.kind,
          ...(u.ai !== undefined ? { ai: u.ai } : {}),
          ...(u.role !== undefined ? { role: u.role } : {}),
          stats: u.stats,
          skills: u.skills,
          loadout: u.loadout,
        }),
        team: u.team,
        position: u.position,
      })),
    });
    const [lead, mate] = result.units;
    expect(lead!.skillsUsed.charge).toBeGreaterThan(0);
    expect(mate!.skillsUsed["exploit-weakness"]).toBeGreaterThan(0);
    expect(mate!.reactions["guard-leader"]).toBeGreaterThan(0);
  });
});

describe("a turn of action points: its rules in order, then its attack", () => {
  const melee = { target: "enemy", range: 1, area: { shape: "single", size: 0 } } as const;
  /** A skill made up for these tests: a strike of `multiplier` times the weapon unless `extra` says otherwise. */
  const invented = (
    id: string,
    ap: number,
    multiplier: number,
    extra: Partial<Skill> = {},
  ): Skill => ({
    id,
    name: id,
    kind: "active",
    maxLevel: 1,
    prerequisites: [],
    description: id,
    targeting: melee,
    cost: { ap },
    attributes: {
      multiplier: { base: multiplier, perLevel: 0 },
      turns: { base: 2, perLevel: 0 },
      one: { base: 1, perLevel: 0 },
      payoffDamage: { base: 2, perLevel: 0 },
    },
    effects: [{ type: "strike", multiplier: "multiplier" }],
    ...extra,
  });
  const withSkills = (...skills: Skill[]): Content =>
    contentWith((c) => {
      c.statuses.push({
        id: "marked",
        name: "Marked",
        color: "#888888",
        description: "Marked for the leader's blow. It does nothing by itself.",
        polarity: "debuff",
        rules: [{ type: "movement", perPotency: 0 }],
      });
      c.skills.push(...skills);
    });
  const having = (ids: string[]): Partial<UnitSpec> => ({
    skills: Object.fromEntries(ids.map((id) => [id, 1])),
    loadout: ids,
  });

  describe("two rules that always hold, 3 action points each", () => {
    const c = withSkills(
      invented("high-cut", 3, 1.2, { cooldown: 1 }),
      invented("low-cut", 3, 1.1, { cooldown: 1 }),
    );
    const fight = (loadout: string[], points = 6) =>
      startFight(
        [
          { team: "players", at: [-1, 0], spec: leader },
          {
            team: "players",
            at: [0, 0],
            spec: { ...fresh, ...having(loadout), actionPoints: points },
          },
          { team: "monsters", at: [1, 0], spec: tough },
        ],
        { content: c },
      );

    it("with 6 action points it applies both, in the order of its loadout", () => {
      const turn = turnFor(fight(["high-cut", "low-cut"]), "p2", c);
      expect(actions(turn.commands)).toEqual(["high-cut 1,0", "low-cut 1,0"]);
      const other = turnFor(fight(["low-cut", "high-cut"]), "p2", c);
      expect(actions(other.commands)).toEqual(["low-cut 1,0", "high-cut 1,0"]);
    });

    it("with 3 it applies the first", () => {
      const turn = turnFor(fight(["low-cut", "high-cut"], 3), "p2", c);
      expect(actions(turn.commands)).toEqual(["low-cut 1,0"]);
    });

    it("the first rule comes first even when the second would bring more", () => {
      // The order of the loadout is the player's: the companion does not second-guess it.
      const turn = turnFor(fight(["low-cut", "high-cut"], 5), "p2", c);
      expect(actions(turn.commands)).toEqual(["low-cut 1,0"]);
    });
  });

  it("a rule with no cooldown is applied again while the action points last", () => {
    const c = withSkills(invented("jab", 2, 0.6));
    const state = startFight(
      [
        { team: "players", at: [-1, 0], spec: leader },
        { team: "players", at: [0, 0], spec: { ...fresh, ...having(["jab"]) } },
        { team: "monsters", at: [1, 0], spec: tough },
      ],
      { content: c },
    );
    expect(actions(turnFor(state, "p2", c).commands)).toEqual(["jab 1,0", "jab 1,0", "jab 1,0"]);
  });

  it("a rule with a cooldown is applied once, and the rest goes to basic attacks", () => {
    const c = withSkills(invented("jab", 2, 0.6, { cooldown: 1 }));
    const state = startFight(
      [
        { team: "players", at: [-1, 0], spec: leader },
        { team: "players", at: [0, 0], spec: { ...fresh, ...having(["jab"]) } },
        { team: "monsters", at: [1, 0], spec: tough },
      ],
      { content: c },
    );
    // 2 points for the jab, 3 for an attack; the last one pays for nothing.
    const turn = turnFor(state, "p2", c);
    expect(actions(turn.commands)).toEqual(["jab 1,0", "attack m1"]);
    expect(turn.commands.at(-1)).toEqual({ type: "endTurn" });
  });

  it("with what its rules leave, it attacks the enemy its leader attacked last", () => {
    // Its rule wants a Weak enemy: that is m1. Its leader fights m2.
    const state = startFight([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, 0], spec: { ...fresh, ...knows({ "exploit-weakness": 1 }) } },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [0, -1], spec: tough },
    ]);
    state.focus = "m2";
    weaken(state, "m1");
    const turn = turnFor(state, "p2");
    expect(actions(turn.commands)).toEqual(["exploit-weakness 1,0", "attack m2"]);
  });

  it("with no rule to apply it attacks its leader's enemy twice", () => {
    const state = startFight([
      { team: "players", at: [-1, 0], spec: leader },
      { team: "players", at: [0, 0], spec: fresh },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
    state.focus = "m1";
    expect(actions(turnFor(state, "p2").commands)).toEqual(["attack m1", "attack m1"]);
  });

  describe("a setup for the leader", () => {
    /**
     * Expose puts a state on an enemy within 5 hexes for 2 action points,
     * when the leader has a use for that state and the enemy does not carry
     * it yet. Execute is the leader's: it deals twice as much to an enemy in
     * that state. The state is Marked, which does nothing by itself, unless
     * a test says otherwise.
     */
    const setUpOn = (status: string): Content =>
      withSkills(
        invented("expose", 2, 0, {
          targeting: { target: "enemy", range: 5, area: { shape: "single", size: 0 } },
          cooldown: 2,
          trigger: [{ type: "leaderExploits" }, { type: "targetLacksStatus", statuses: [status] }],
          effects: [{ type: "status", status, turns: "turns", potency: "one" }],
        }),
        invented("execute", 3, 1, {
          payoff: { on: "target", statuses: [status], damage: "payoffDamage" },
        }),
      );
    const c = setUpOn("marked");
    const fight = (
      monsters: Array<[number, number]>,
      lead: Partial<UnitSpec> = having(["execute"]),
      data: Content = c,
    ) =>
      startFight(
        [
          { team: "players", at: [-2, 0], spec: { ...leader, ...lead } },
          { team: "players", at: [-1, 0], spec: { ...fresh, ...having(["expose"]) } },
          ...monsters.map((at) => ({ team: "monsters" as const, at, spec: tough })),
        ],
        { content: data },
      );

    it("it lays its setup on the enemy its leader fights, then attacks with what is left", () => {
      // Two enemies next to it. m1 is the wounded one; its leader fights m2.
      const state = fight([
        [0, 0],
        [0, -1],
      ]);
      state.focus = "m2";
      state.units.m1!.hp = 10;
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands)).toEqual(["expose 0,-1", "attack m2"]);
      expect(turn.state.units.m2!.statuses.map((s) => s.status)).toEqual(["marked"]);
    });

    it("before its leader has attacked anybody, the setup goes to an enemy the leader can get at", () => {
      // m1 is 4 hexes from the leader, who walks 4 and strikes at 1. m2 is 6 hexes from it.
      const state = fight([
        [2, 0],
        [4, -4],
      ]);
      expect(between(state, "p1", "m2")).toBe(6);
      expect(between(state, "p2", "m2")).toBeLessThanOrEqual(5);
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands).filter((a) => a.startsWith("expose"))).toEqual(["expose 2,0"]);
    });

    it("it is not laid where the leader could not use it, even when the state would hinder the enemy", () => {
      // Here Expose leaves its target Weak, which is worth something by itself.
      const weakening = setUpOn("weak");
      const state = fight([[4, -4]], having(["execute"]), weakening);
      const turn = turnFor(state, "p2", weakening);
      expect(eventsOf(turn.events, "skillUsed")).toEqual([]);

      // Within the leader's reach, it is.
      const near = fight([[2, 0]], having(["execute"]), weakening);
      expect(actions(turnFor(near, "p2", weakening).commands)).toContain("expose 2,0");
    });

    it("nor when its leader has no skill that gains from it", () => {
      const state = fight([[0, 0]], {});
      state.focus = "m1";
      const turn = turnFor(state, "p2", c);
      expect(actions(turn.commands)).toEqual(["attack m1", "attack m1"]);
    });

    it("the leader on autoplay then cashes it in", () => {
      const state = fight([[0, -1]]);
      state.focus = "m1";
      const setUp = turnFor(state, "p2", c);
      expect(actions(setUp.commands)[0]).toBe("expose 0,-1");
      const payoff = turnFor(setUp.state, "p1", c);
      expect(actions(payoff.commands)).toContain("execute 0,-1");
    });
  });
});

describe("the AI contract, for companions", () => {
  it("gives the same command for the same state and leaves the state alone", () => {
    let state = startFight([
      { team: "players", at: [-3, 0], spec: { ...leader, ...knows({ charge: 1 }) } },
      { team: "players", at: [-3, 1], spec: { ...companion, ...knows({ "exploit-weakness": 1 }) } },
      { team: "players", at: [-4, 1], spec: { ...companion, attack: bow } },
      { team: "monsters", at: [2, 0], spec: { kind: "monster", ai: "rusher" } },
      { team: "monsters", at: [3, -1], spec: { kind: "monster", ai: "kiter", attack: bow } },
    ]);
    for (let i = 0; i < 60 && state.winner === null; i++) {
      const frozen = JSON.stringify(state);
      const command = chooseCommand(sureContent, state);
      expect(JSON.stringify(state)).toBe(frozen);
      expect(chooseCommand(sureContent, JSON.parse(frozen) as CombatState)).toEqual(command);
      state = act(state, command).state;
    }
  });

  it("a companion whose leader is down has nothing left to play: the fight is over", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: { role: "leader" } },
      { team: "players", at: [0, 1], spec: companion },
      { team: "monsters", at: [1, 0], spec: stats({ str: 50 }) },
    ]);
    state = act(turnOf(state, "m1").state, { type: "attack", target: "p1" }).state;
    expect(state.winner).toBe("monsters");
    expect(chooseCommand(sureContent, state)).toEqual({ type: "endTurn" });
  });

  describe.each(content.encounters.map((e) => e.id))("in %s", (encounter) => {
    it(
      "a whole fight of every party in the data ends with legal commands only, a handful per turn",
      { timeout: 60_000 },
      () => {
        for (const party of content.parties) {
          // Counted over both seeds: a leader who dives in can fall before anyone else plays.
          let companionTurns = 0;
          for (let seed = 1; seed <= 2; seed++) {
            let longestTurn = 0;
            let thisTurn = 0;
            let turnInProgress = "";
            const result = simulateFight(
              content,
              encounterSetup(content, { encounter, party: partyBuilds(content, party.id), seed }),
              {
                choose: (c, state) => {
                  const first = rankCommands(c, state)[0] as Command;
                  const check = applyCommand(c, state, first);
                  expect(
                    check.ok,
                    `${party.id} seed ${seed}: ${JSON.stringify(first)} was refused`,
                  ).toBe(true);
                  const unit = state.units[state.turn!.unit]!;
                  if (unit.role !== "companion") return first;
                  const turn = `${state.round}:${unit.id}`;
                  if (turn !== turnInProgress) {
                    thisTurn = 0;
                    companionTurns++;
                  }
                  turnInProgress = turn;
                  if (first.type !== "endTurn") thisTurn++;
                  longestTurn = Math.max(longestTurn, thisTurn);
                  return first;
                },
              },
            );
            expect(result.timedOut, `${party.id} seed ${seed} never ended`).toBe(false);
            // Movement can be split, so a turn is: move, act, move again. Much
            // more than that would be a companion that cannot make up its mind.
            // Two setups, an attack, the walks between them and the end of the turn.
            expect(longestTurn, `${party.id} seed ${seed}`).toBeLessThanOrEqual(8);
          }
          if (party.companions.length > 0) {
            expect(companionTurns, `${party.id}: no companion ever played`).toBeGreaterThan(0);
          }
        }
      },
    );
  });

  it(
    "whatever skills of the data a companion has for rules, every command it gives is legal",
    { timeout: 60_000 },
    () => {
      // Three companions behind one leader, each with a loadout, a reaction
      // and a weapon reach drawn from the data: rules nobody wrote for them.
      const ofKind = (kind: string) =>
        content.skills.filter((s) => s.kind === kind).map((s) => s.id);
      const actives = ofKind("active");
      const reactions = ofKind("reaction");
      const isCompanion = (p: (typeof content.presets)[number]) =>
        content.jobs.some((j) => j.id === p.jobs[0] && j.holder === "companion");
      const lead = content.presets.find((p) => !isCompanion(p))!;
      const mate = content.presets.find(isCompanion)!;
      const mates = [1, 2, 3].map((n) => ({ ...mate, id: `${mate.id}-${n}` }));
      const rng = createRng(11);

      let rulesApplied = 0;
      for (const encounter of content.encounters) {
        const setup = encounterSetup(content, {
          encounter: encounter.id,
          party: [lead, ...mates],
          seed: 3,
        });
        for (const unit of setup.units) {
          if (unit.spec.role !== "companion") continue;
          const loadout = [...new Set([rng.pick(actives), rng.pick(actives), rng.pick(actives)])];
          const known = [...loadout, rng.pick(reactions)];
          unit.spec = {
            ...unit.spec,
            loadout,
            skills: Object.fromEntries(known.map((id) => [id, 1])),
            attack: { ...(unit.spec.attack ?? bow), range: rng.pick([1, 2, 5]) },
          };
        }
        const result = simulateFight(content, setup, {
          choose: (c, state) => {
            const first = rankCommands(c, state)[0] as Command;
            const unit = state.units[state.turn!.unit]!;
            const check = applyCommand(c, state, first);
            expect(
              check.ok,
              `${encounter.id}: ${unit.name} [${unit.loadout.join(", ")}] ${JSON.stringify(first)}`,
            ).toBe(true);
            if (unit.role === "companion" && first.type === "skill") rulesApplied++;
            return first;
          },
        });
        expect(result.rounds, encounter.id).toBeGreaterThan(0);
      }
      expect(rulesApplied).toBeGreaterThan(0);
    },
  );

  it(
    "a fight between any companions and any monsters of the data ends",
    { timeout: 60_000 },
    () => {
      // Every companion preset behind one leader, against every encounter.
      const companions = content.presets.filter((p) =>
        content.jobs.some((j) => j.id === p.jobs[0] && j.holder === "companion"),
      );
      expect(companions.length).toBeGreaterThan(0);
      const lead = content.presets.find((p) => !companions.includes(p))!;
      for (const encounter of content.encounters) {
        const setup = encounterSetup(content, {
          encounter: encounter.id,
          party: [lead, ...companions.slice(0, 3)],
          seed: 7,
        });
        const { state } = createCombat(content, setup);
        expect(Object.values(state.units).filter((u) => u.role === "leader")).toHaveLength(1);
        const result = simulateFight(content, setup);
        expect(result.timedOut, encounter.id).toBe(false);
      }
    },
  );
});
