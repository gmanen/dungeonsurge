/**
 * How the AI spends a turn of action points (D29) and cashes in setups (D28).
 *
 * Everything below runs on skills and statuses invented for the tests, so the
 * numbers are the tests' own: the striker has STR 8, a plain hit deals 10, a
 * basic attack costs 3 action points and a character has 6 a turn. Nothing
 * misses and nothing crits.
 */
import type { Content, Skill, SkillEffect, Targeting } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  chooseCommand,
  hexDirection,
  hexDistance,
  hexKey,
  type CombatEvent,
  type CombatState,
  type Command,
  type UnitSpec,
} from "../src/index.ts";
import {
  act,
  contentWith,
  eventsOf,
  spec,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
  type Placement,
} from "./helpers.ts";

const melee: Targeting = { target: "enemy", range: 1, area: { shape: "single", size: 0 } };
const onSelf: Targeting = { target: "self", range: 0, area: { shape: "single", size: 0 } };

/** A skill nobody has heard of: a strike of `multiplier` times the weapon unless `effects` says otherwise. */
const invented = (
  id: string,
  ap: number,
  multiplier: number,
  extra: Partial<Skill> & { turns?: number } = {},
): Skill => {
  const { turns, ...fields } = extra;
  return {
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
      turns: { base: turns ?? 2, perLevel: 0 },
      one: { base: 1, perLevel: 0 },
    },
    effects: [{ type: "strike", multiplier: "multiplier" }],
    ...fields,
  };
};

const weaken: SkillEffect = { type: "status", status: "weak", turns: "turns", potency: "one" };

/** The real rules without luck, plus the skills a test invents. */
const withSkills = (...skills: Skill[]): Content =>
  contentWith((c) => {
    c.statuses.push({
      id: "marked",
      name: "Marked",
      color: "#888888",
      description: "Marked for a telling blow. It does nothing by itself.",
      polarity: "debuff",
      rules: [{ type: "movement", perPotency: 0 }],
    });
    c.skills.push(...skills);
  });

const knowing = (ids: string[], extra: Partial<UnitSpec> = {}): Partial<UnitSpec> => ({
  skills: Object.fromEntries(ids.map((id) => [id, 1])),
  loadout: ids,
  ...extra,
});

/** STR 8 (a plain hit deals 10) and first to act. */
const striker = stats({ str: 8, agi: 40 });

/** Plays the current unit's whole turn with the AI. */
function playTurn(state: CombatState, c: Content) {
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
  return {
    state,
    commands,
    events,
    did: commands.map((command) => describeCommand(state, command)),
  };
}

/** A command in a few words: "attack m1", "strike-hard m1", "move", "end". */
function describeCommand(state: CombatState, command: Command): string {
  switch (command.type) {
    case "attack":
      return `attack ${command.target}`;
    case "skill": {
      const aimed = Object.values(state.units).find(
        (u) => hexKey(u.position) === hexKey(command.target),
      );
      return `${command.skill} ${aimed?.id ?? hexKey(command.target)}`;
    }
    case "move":
      return "move";
    case "endTurn":
      return "end";
  }
}

/** Everybody on the other side turns its back to `unit`, so that no side of them is better to strike from. */
function backsTurnedTo(state: CombatState, unit: string): CombatState {
  const me = state.units[unit]!;
  for (const other of Object.values(state.units)) {
    if (other.team !== me.team) other.facing = hexDirection(me.position, other.position);
  }
  return state;
}

/** The fight with p1 to play, at the centre, behind every enemy's back. */
const fight = (c: Content, me: Partial<UnitSpec>, others: Placement[]): CombatState =>
  backsTurnedTo(
    turnOf(
      startFight([{ team: "players", at: [0, 0], spec: { ...striker, ...me } }, ...others], {
        content: c,
      }),
      "p1",
      c,
    ).state,
    "p1",
  );

const foe = (q: number, r: number, extra: Partial<UnitSpec> = tough): Placement => ({
  team: "monsters",
  at: [q, r],
  spec: extra,
});

const afflict = (state: CombatState, unit: string, status: string, turns = 3): CombatState => {
  const copy = JSON.parse(JSON.stringify(state)) as CombatState;
  copy.units[unit]!.statuses.push({ status, turnsLeft: turns, potency: 1 });
  return copy;
};

describe("a turn of action points: the best combination, not the best first action", () => {
  it("with 6 points and an attack for 3, it attacks twice", () => {
    const c = withSkills();
    const turn = playTurn(fight(c, {}, [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "attack m1", "end"]);
  });

  it("a heavy blow for all 6 points gives way to two attacks when those deal more", () => {
    // 15 at once against 10 and 10.
    const c = withSkills(invented("heavy-blow", 6, 1.5));
    const turn = playTurn(fight(c, knowing(["heavy-blow"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "attack m1", "end"]);
  });

  it("the heavy blow is the one made when it deals more than two attacks", () => {
    // 25 at once against 10 and 10.
    const c = withSkills(invented("heavy-blow", 6, 2.5));
    const turn = playTurn(fight(c, knowing(["heavy-blow"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["heavy-blow m1", "end"]);
  });

  it("a strong skill for 4 points is made with the cheap one for 2 that fits beside it", () => {
    // 16 and 7 against 10 and 10, or 10 and 7.
    const c = withSkills(
      invented("strong-blow", 4, 1.6, { cooldown: 1 }),
      invented("jab", 2, 0.7, { cooldown: 1 }),
    );
    const turn = playTurn(fight(c, knowing(["strong-blow", "jab"]), [foe(1, 0)]), c);
    expect([...turn.did].sort()).toEqual(["end", "jab m1", "strong-blow m1"]);
  });

  it("the best single action is passed over when it leaves nothing to go with it", () => {
    // A blow of 13 for 5 points leaves 1 point; two attacks deal 20.
    const c = withSkills(invented("big-swing", 5, 1.3));
    const turn = playTurn(fight(c, knowing(["big-swing"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "attack m1", "end"]);
  });

  it("with 3 points left it makes the one attack they pay for", () => {
    const c = withSkills(invented("heavy-blow", 6, 2.5));
    const turn = playTurn(fight(c, knowing(["heavy-blow"], { actionPoints: 3 }), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "end"]);
  });
});

describe("setups and payoffs in the same turn", () => {
  /** A cheap strike (3 damage for 2 points) that leaves its target in a state. */
  const sap = (status: string): Skill =>
    invented("sap", 2, 0.3, {
      effects: [
        {
          type: "strike",
          multiplier: "multiplier",
          onHit: [{ type: "status", status, turns: "turns", potency: "one" }],
        },
      ],
    });
  /** A plain blow that gains from a state on its target: `damage` times as much. */
  const punish = (status: string, damage: number, extra: Partial<Skill> = {}): Skill => {
    const skill = invented("punish", 4, 1, {
      payoff: { on: "target", statuses: [status], damage: "payoffDamage" },
      ...extra,
    });
    skill.attributes.payoffDamage = { base: damage, perLevel: 0 };
    return skill;
  };

  it("a cheap setup and then the blow that pays off on it beat two plain attacks", () => {
    // Sap for 3 leaves the enemy Weak, then Punish deals 10 times 2.5: 28 against 20.
    const c = withSkills(sap("weak"), punish("weak", 2.5));
    const turn = playTurn(fight(c, knowing(["sap", "punish"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["sap m1", "punish m1", "end"]);
  });

  it("two plain attacks are made when the payoff is not worth the setup", () => {
    // Marked does nothing by itself. Sap for 3, then Punish for 10 times 1.2: 15 against 20.
    const c = withSkills(sap("marked"), punish("marked", 1.2));
    const turn = playTurn(fight(c, knowing(["sap", "punish"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "attack m1", "end"]);
  });

  it("a payoff skill goes to the enemy that carries the status, not to the one that does not", () => {
    const c = withSkills(punish("marked", 2, { cost: { ap: 3 } }));
    const me = knowing(["punish"], { actionPoints: 3 });
    const state = fight(c, me, [foe(1, 0), foe(-1, 0)]);
    expect(playTurn(afflict(state, "m2", "marked"), c).did).toEqual(["punish m2", "end"]);
    expect(playTurn(afflict(state, "m1", "marked"), c).did).toEqual(["punish m1", "end"]);
  });

  it("a payoff that uses its setup up is kept for the enemy that will live to feel it", () => {
    // Both are Marked. One plain hit downs m1 anyway: the payoff goes to m2, the plain attack to m1.
    const c = withSkills(
      punish("marked", 2, {
        cost: { ap: 3 },
        cooldown: 2,
        payoff: { on: "target", statuses: ["marked"], damage: "payoffDamage", consumes: true },
      }),
    );
    let state = fight(c, knowing(["punish"]), [foe(1, 0, stats({ con: 0 })), foe(-1, 0)]);
    state = afflict(afflict(state, "m1", "marked"), "m2", "marked");
    state.units.m1!.hp = 6;
    const turn = playTurn(state, c);
    expect([...turn.did].sort()).toEqual(["attack m1", "end", "punish m2"]);
  });

  it("a state that is worth more than the payoff adds is not used up for it", () => {
    // The enemy is Weak for three more turns. Punish would deal 13 instead of 10...
    const gentle = punish("weak", 1.3, { cost: { ap: 3 }, cooldown: 1 });
    const weakFoe = (c: Content) =>
      afflict(fight(c, knowing(["punish"]), [foe(1, 0)]), "m1", "weak");

    // ...and it does, when that leaves the enemy Weak.
    const kept = withSkills(gentle);
    expect(playTurn(weakFoe(kept), kept).did).toContain("punish m1");

    // When the payoff would end the weakness, it is not worth it: two plain attacks.
    const spent = withSkills({
      ...gentle,
      payoff: { on: "target", statuses: ["weak"], damage: "payoffDamage", consumes: true },
    });
    expect(playTurn(weakFoe(spent), spent).did).toEqual(["attack m1", "attack m1", "end"]);
  });

  it("a setup is not laid on an enemy that the next blow downs anyway", () => {
    const c = withSkills(sap("weak"), punish("weak", 2.5));
    const state = fight(c, knowing(["sap", "punish"]), [foe(1, 0, stats({ con: 0 }))]);
    state.units.m1!.hp = 8;
    const turn = playTurn(state, c);
    expect(turn.did.filter((d) => d.startsWith("sap"))).toEqual([]);
    expect(turn.state.units.m1!.downed).toBe(true);
  });

  it("action points given back are worth what they then pay for", () => {
    // Quick Cut deals 8 for 3 points; on a Weak target it gives the 3 points back.
    const quickCut = invented("quick-cut", 3, 0.8, {
      cooldown: 1,
      payoff: { on: "target", statuses: ["weak"], refund: "refund" },
    });
    quickCut.attributes.refund = { base: 3, perLevel: 0 };
    const c = withSkills(quickCut);
    const state = fight(c, knowing(["quick-cut"]), [foe(1, 0)]);

    // Nobody is Weak: two plain attacks deal more than a cut and an attack.
    expect(playTurn(state, c).did).toEqual(["attack m1", "attack m1", "end"]);
    // On a Weak enemy the cut is free: it is made on top of the two attacks.
    const turn = playTurn(afflict(state, "m1", "weak"), c);
    expect([...turn.did].sort()).toEqual(["attack m1", "attack m1", "end", "quick-cut m1"]);
  });

  it("a payoff on its own state: it readies itself, then strikes", () => {
    // Focus costs 1 point; Telling Blow deals 10, or 25 from somebody Focused.
    const focus = invented("focus", 1, 0, {
      targeting: onSelf,
      cooldown: 3,
      effects: [{ type: "status", to: "self", status: "focused", turns: "turns", potency: "one" }],
    });
    const tellingBlow = invented("telling-blow", 5, 1, {
      payoff: { on: "self", statuses: ["focused"], damage: "payoffDamage", consumes: true },
    });
    tellingBlow.attributes.payoffDamage = { base: 2.5, perLevel: 0 };
    const c = withSkills(focus, tellingBlow);
    c.statuses.push({
      id: "focused",
      name: "Focused",
      color: "#aed6f1",
      description: "Ready for a telling blow.",
      polarity: "buff",
    });
    const turn = playTurn(fight(c, knowing(["focus", "telling-blow"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["focus p1", "telling-blow m1", "end"]);
  });

  describe("a mark that does nothing by itself and is gone before its next turn", () => {
    /** Note costs 1 point and deals nothing: its target is Noted until the end of its next turn. */
    const note = invented("note", 1, 0, {
      turns: 1,
      effects: [{ type: "status", status: "noted", turns: "turns", potency: "one" }],
    });
    /** Reckoning deals 10 for 5 points, or 25 to somebody Noted. */
    const reckoning = invented("reckoning", 5, 1, {
      payoff: { on: "target", statuses: ["noted"], damage: "payoffDamage" },
    });
    reckoning.attributes.payoffDamage = { base: 2.5, perLevel: 0 };
    const noting = (...skills: Skill[]): Content => {
      const c = withSkills(...skills);
      c.statuses.push({
        id: "noted",
        name: "Noted",
        color: "#f9e79f",
        description: "Singled out for a reckoning.",
        polarity: "debuff",
      });
      return c;
    };

    it("is laid when its own blow can pay off on it in the same turn", () => {
      // Note, then Reckoning for 25: more than the 20 of two plain attacks.
      const c = noting(note, reckoning);
      const turn = playTurn(fight(c, knowing(["note", "reckoning"]), [foe(1, 0)]), c);
      expect(turn.did).toEqual(["note m1", "reckoning m1", "end"]);
    });

    it("is not laid with too few points left for the blow", () => {
      // 4 points pay for an attack and for Note, not for Note and Reckoning.
      const c = noting(note, reckoning);
      const me = knowing(["note", "reckoning"], { actionPoints: 4 });
      expect(playTurn(fight(c, me, [foe(1, 0)]), c).did).toEqual(["attack m1", "end"]);
    });

    it("is not laid by somebody who has nothing to follow it with, whatever points are left", () => {
      // Reckoning exists, but nobody in this fight knows it: 7 points are two attacks and one point unspent.
      const c = noting(note, reckoning);
      const me = knowing(["note"], { actionPoints: 7 });
      expect(playTurn(fight(c, me, [foe(1, 0)]), c).did).toEqual(["attack m1", "attack m1", "end"]);
    });
  });
});

describe("what a state is worth to the rest of the party", () => {
  /** Mark deals nothing: it only leaves its target Marked, which does nothing by itself. */
  const mark = invented("mark", 3, 0, {
    cooldown: 1,
    effects: [{ type: "status", status: "marked", turns: "turns", potency: "one" }],
  });
  const execute = invented("execute", 3, 1, {
    payoff: { on: "target", statuses: ["marked"], damage: "payoffDamage" },
  });
  execute.attributes.payoffDamage = { base: 3, perLevel: 0 };
  const c = withSkills(mark, execute);

  it("it marks an enemy for the ally whose skill pays off on the mark", () => {
    const state = fight(c, { ...knowing(["mark"]), actionPoints: 3 }, [
      { team: "players", at: [1, -1], spec: { ...stats({ str: 8 }), ...knowing(["execute"]) } },
      foe(1, 0),
    ]);
    expect(playTurn(state, c).did).toEqual(["mark m1", "end"]);
  });

  it("with nobody to use the mark, it attacks instead", () => {
    const state = fight(c, { ...knowing(["mark"]), actionPoints: 3 }, [
      { team: "players", at: [1, -1], spec: stats({ str: 8 }) },
      foe(1, 0),
    ]);
    expect(playTurn(state, c).did).toEqual(["attack m1", "end"]);
  });
});

describe("movement between actions", () => {
  it("it downs an enemy, steps to the next one and strikes again", () => {
    const c = withSkills();
    const state = fight(c, {}, [foe(1, 0, stats({ con: 0 })), foe(-3, 0)]);
    state.units.m1!.hp = 5;
    const turn = playTurn(state, c);
    expect(turn.did).toEqual(["attack m1", "move", "attack m2", "end"]);
  });

  it("it does not walk away from its only target between two attacks", () => {
    const c = withSkills();
    const turn = playTurn(fight(c, {}, [foe(1, 0)]), c);
    expect(turn.did.slice(0, 2)).toEqual(["attack m1", "attack m1"]);
  });

  it("an archer that keeps its distance shoots with all its points, then steps back", () => {
    const c = withSkills();
    const state = turnOf(
      startFight(
        [
          {
            team: "monsters",
            at: [0, 0],
            spec: {
              kind: "monster",
              ai: "kiter",
              actionPoints: 6,
              attack: { range: 4, damage: 6, stat: "dex" },
              ...stats({ agi: 40 }),
            },
          },
          { team: "players", at: [3, 0], spec: tough },
        ],
        { content: c },
      ),
      "m1",
      c,
    ).state;
    const turn = playTurn(state, c);
    expect(turn.did).toEqual(["attack p1", "attack p1", "move", "end"]);
    const apart = hexDistance(turn.state.units.m1!.position, turn.state.units.p1!.position);
    expect(apart).toBeGreaterThan(3);
  });

  it("an archer with an enemy next to it still shoots twice, and ends its turn out of reach", () => {
    const c = withSkills();
    const state = turnOf(
      startFight(
        [
          {
            team: "monsters",
            at: [0, 0],
            spec: {
              kind: "monster",
              ai: "kiter",
              actionPoints: 6,
              attack: { range: 4, damage: 6, stat: "dex" },
              ...stats({ agi: 40 }),
            },
          },
          // Slow on its feet: it walks 3 hexes a turn.
          { team: "players", at: [1, 0], spec: stats({ con: 50, agi: 0 }) },
        ],
        { content: c },
      ),
      "m1",
      c,
    ).state;
    const turn = playTurn(state, c);
    expect(turn.did.filter((d) => d === "attack p1")).toHaveLength(2);
    expect(turn.did.at(-2)).toBe("move");
    // The enemy walks 3 hexes and hits the next one: 5 hexes away is safe.
    const apart = hexDistance(turn.state.units.m1!.position, turn.state.units.p1!.position);
    expect(apart).toBeGreaterThanOrEqual(5);
  });
});

describe("never wasted", () => {
  it("it does not end its turn while it can pay for something useful in reach", () => {
    // 5 points: an attack for 3 leaves 2, which pay for a jab.
    const c = withSkills(invented("jab", 2, 0.5, { cooldown: 1 }));
    const turn = playTurn(fight(c, knowing(["jab"], { actionPoints: 5 }), [foe(1, 0)]), c);
    expect([...turn.did].sort()).toEqual(["attack m1", "end", "jab m1"]);
  });

  it("a state its target already carries is not laid again", () => {
    // Curse leaves Weak for 2 turns and costs 2 points, with no cooldown.
    const curse = invented("curse", 2, 0, { effects: [weaken] });
    const c = withSkills(curse);
    const me = knowing(["curse"], { attack: { range: 1, damage: 6, stat: "str", ap: 4 } });
    const turn = playTurn(fight(c, me, [foe(1, 0)]), c);
    expect(eventsOf(turn.events, "skillUsed")).toHaveLength(1);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);

    const weakAlready = afflict(fight(c, me, [foe(1, 0)]), "m1", "weak");
    expect(playTurn(weakAlready, c).did).toEqual(["attack m1", "end"]);
  });

  it("a buff that is running is not cast again", () => {
    const warSong = invented("war-song", 2, 0, {
      targeting: onSelf,
      turns: 3,
      effects: [{ type: "status", to: "self", status: "rallied", turns: "turns", potency: "one" }],
    });
    const c = withSkills(warSong);
    const me = knowing(["war-song"], { attack: { range: 1, damage: 6, stat: "str", ap: 4 } });
    const turn = playTurn(fight(c, me, [foe(1, 0)]), c);
    expect(turn.did.filter((d) => d.startsWith("war-song"))).toHaveLength(1);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
  });

  it("nobody is healed at full health, however many points are left", () => {
    const mend = invented("mend", 2, 0, {
      targeting: { target: "ally", range: 3, area: { shape: "single", size: 0 } },
      effects: [{ type: "heal", amount: "heal" }],
    });
    mend.attributes.heal = { base: 10, perLevel: 0 };
    const c = withSkills(mend);
    const turn = playTurn(fight(c, knowing(["mend"]), [foe(1, 0)]), c);
    expect(turn.did).toEqual(["attack m1", "attack m1", "end"]);
  });
});
