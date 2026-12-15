/**
 * The rules of the four companion jobs (D22, D23), one by one: when each may
 * be used and what it then does. Where a rule follows up on the leader, the
 * opening comes from a real skill of the player's jobs.
 *
 * Exploit Weakness and the trigger conditions themselves are in
 * companions.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  skillTargets,
  strikeHitChance,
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
  missContent,
  refusal,
  startFight,
  stats,
  sureContent,
  turnOf,
} from "./helpers.ts";

// Every round goes leader, companion, monsters: the leader opens and the
// companion answers before the enemy moves.

/** The player's character: sturdy, acts first. */
const leader = (extra: Partial<UnitSpec> = {}, more: Record<string, number> = {}) => ({
  role: "leader" as const,
  name: "Leader",
  ...stats({ con: 50, agi: 40, ...more }),
  ...extra,
});

/**
 * A companion that knows `skills` and acts second. STR 8: a plain weapon hit
 * deals 10. INT and SPI 6: spells and heals get +3 from the stat.
 */
const companion = (skills: Record<string, number>, extra: Partial<UnitSpec> = {}) => ({
  role: "companion" as const,
  name: "Companion",
  ...stats({ str: 8, int: 6, spi: 6, agi: 20 }),
  ...knows(skills),
  ...extra,
});

/** A monster with HP to spare, which acts last. */
const foe = (extra: Partial<UnitSpec> = {}, more: Record<string, number> = {}) => ({
  ...stats({ con: 50, agi: 1, ...more }),
  ...extra,
});

const key = (h: Hex): string => `${h.q},${h.r}`;

/** Where `unitId` may aim `skillId` on its turn, as "q,r" keys, sorted. */
const aims = (state: CombatState, unitId: string, skillId: string): string[] =>
  skillTargets(sureContent, turnOf(state, unitId).state, skillId).map(key).sort();

/** Puts a status on a unit, as an opening by the leader would. */
const afflict = (state: CombatState, unitId: string, status: string, potency = 1): void => {
  state.units[unitId]!.statuses.push({ status, turnsLeft: 2, potency });
};

/** Lays temporary ground on a hex. */
const lay = (state: CombatState, h: Hex, terrain: string): void => {
  state.arena.terrain[key(h)] = { terrain, turnsLeft: 2, potency: 1 };
};

/** The companion (p2) uses a skill on its turn. */
const use = (state: CombatState, skill: string, target: Hex, c = sureContent) =>
  act(turnOf(state, "p2", c).state, { type: "skill", skill, target }, c);

describe("Shieldbearer", () => {
  /** The leader, the Shieldbearer beside them and an enemy in front of the Shieldbearer. */
  const fight = (skills: Record<string, number>) =>
    startFight([
      { team: "players", at: [0, -1], spec: leader() },
      { team: "players", at: [0, 0], spec: companion(skills) },
      { team: "monsters", at: [1, 0], spec: foe() },
    ]);

  it("Shield Bash can only be used on a Slowed, Rooted or Stunned enemy", () => {
    expect(aims(fight({ "shield-bash": 1 }), "p2", "shield-bash")).toEqual([]);
    for (const status of ["slow", "root", "stunned"]) {
      const state = fight({ "shield-bash": 1 });
      afflict(state, "m1", status);
      expect(aims(state, "p2", "shield-bash"), status).toEqual(["1,0"]);
    }
    const state = fight({ "shield-bash": 1 });
    afflict(state, "m1", "weak");
    expect(aims(state, "p2", "shield-bash")).toEqual([]);
  });

  it("Shield Bash strikes at 120% of weapon damage and shoves the enemy back a hex", () => {
    const state = fight({ "shield-bash": 1 });
    afflict(state, "m1", "slow");
    const { state: after, events } = use(state, "shield-bash", at(1, 0));
    expect(damageTo(events, "m1")).toEqual([12]);
    expect(eventsOf(events, "pushed")).toEqual([
      { type: "pushed", unit: "m1", from: at(1, 0), to: at(2, 0) },
    ]);
    expect(after.units.m1!.position).toEqual(at(2, 0));
  });

  it("Shield Bash follows the leader's Frost Nova: the enemies it slowed can be bashed", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader(knows({ "frost-nova": 1 })) },
      { team: "players", at: [2, -1], spec: companion({ "shield-bash": 1 }) },
      { team: "monsters", at: [1, 0], spec: foe() },
    ]);
    state = turnOf(state, "p1").state;
    state = act(state, { type: "skill", skill: "frost-nova", target: at(0, 0) }).state;
    expect(aims(state, "p2", "shield-bash")).toEqual(["1,0"]);
  });

  it("Challenge can only be used on an enemy that stands next to the leader, from up to three hexes", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: leader() },
      { team: "players", at: [0, 3], spec: companion({ challenge: 1 }) },
      // Next to the leader, three hexes from the Shieldbearer.
      { team: "monsters", at: [1, 0], spec: foe() },
      // Next to the Shieldbearer, not to the leader.
      { team: "monsters", at: [1, 2], spec: foe() },
      // Next to the leader, but four hexes from the Shieldbearer.
      { team: "monsters", at: [0, -1], spec: foe() },
    ]);
    expect(aims(state, "p2", "challenge")).toEqual(["1,0"]);
  });

  it("a challenged enemy can attack nobody but the Shieldbearer on its next turn, then is free again", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader() },
      { team: "players", at: [0, 1], spec: companion({ challenge: 1 }, { name: "Dorn" }) },
      { team: "monsters", at: [1, 0], spec: foe({ name: "Rat" }) },
    ]);
    const used = use(state, "challenge", at(1, 0));
    expect(eventsOf(used.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m1", status: "challenged", turns: 1, potency: 1 },
    ]);
    state = turnOf(used.state, "m1").state;
    expect(refusal(state, { type: "attack", target: "p1" })).toBe(
      "Rat is challenged and can only attack Dorn.",
    );
    const strike = act(state, { type: "attack", target: "p2" });
    expect(damageTo(strike.events, "p2")).toHaveLength(1);
    // Its turn over, the challenge has worn off.
    state = act(strike.state, { type: "endTurn" }).state;
    expect(state.units.m1!.statuses).toEqual([]);
  });

  it("Shield Wall: an ally next to the Shieldbearer takes 10% less from weapon strikes, 20% at level 5", () => {
    const hit = (level: number, shieldbearerAt: [number, number] = [0, 1]) => {
      const state = startFight([
        { team: "players", at: [0, 0], spec: leader() },
        {
          team: "players",
          at: shieldbearerAt,
          spec: companion(level > 0 ? { "shield-wall": level } : {}),
        },
        // STR 28: a plain hit for 20.
        { team: "monsters", at: [1, 0], spec: foe({}, { str: 28 }) },
      ]);
      const { events } = act(turnOf(state, "m1").state, { type: "attack", target: "p1" });
      return damageTo(events, "p1");
    };
    expect(hit(0)).toEqual([20]);
    expect(hit(1)).toEqual([18]);
    expect(hit(5)).toEqual([16]);
    // Two hexes away: no cover.
    expect(hit(5, [0, 2])).toEqual([20]);
  });
});

describe("Marksman", () => {
  /**
   * The leader, the Marksman two hexes behind, and three enemies: m1 a brute
   * next to the leader, m2 an archer who has the leader in reach, m3 an archer
   * too far away to shoot at them.
   */
  const fight = (skills: Record<string, number>, leaderReach = 1) =>
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: leader({ attack: { range: leaderReach, damage: 6, stat: "str" } }),
      },
      { team: "players", at: [-2, 0], spec: companion(skills) },
      { team: "monsters", at: [1, 0], spec: foe() },
      {
        team: "monsters",
        at: [2, -2],
        spec: foe({ attack: { range: 4, damage: 4, stat: "dex" } }),
      },
      {
        team: "monsters",
        at: [0, -5],
        spec: foe({ attack: { range: 4, damage: 4, stat: "dex" } }),
      },
    ]);
  const ranged = sureContent.rules.companions.rangedReach;

  it("Suppressing Fire can only be aimed at a ranged enemy that has the leader in its reach", () => {
    expect(aims(fight({ "suppressing-fire": 1 }), "p2", "suppressing-fire")).toEqual(["2,-2"]);
  });

  it("Suppressing Fire shoots at half damage and leaves the archer Suppressed: 20% less likely to hit for 2 turns", () => {
    const state = turnOf(fight({ "suppressing-fire": 1 }), "p2").state;
    const shot = act(state, { type: "skill", skill: "suppressing-fire", target: at(2, -2) });
    expect(damageTo(shot.events, "m2")).toEqual([5]);
    expect(eventsOf(shot.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "m2", status: "suppressed", turns: 2, potency: 0.2 },
    ]);
    // With the real hit rules: 85% against an equally quick target, 65% once Suppressed.
    const chance = (s: CombatState) => {
      const archer = s.units.m2!;
      const target = s.units.p1!;
      const equallyQuick = { ...target, stats: { ...target.stats, agi: archer.stats.dex! } };
      return strikeHitChance(content, archer, equallyQuick);
    };
    expect(chance(state)).toBeCloseTo(0.85);
    expect(chance(shot.state)).toBeCloseTo(0.65);
  });

  it("Suppressing Fire suppresses even when the shot misses, and harder at level 5", () => {
    const state = turnOf(fight({ "suppressing-fire": 5 }), "p2", missContent).state;
    const { events } = act(
      state,
      { type: "skill", skill: "suppressing-fire", target: at(2, -2) },
      missContent,
    );
    expect(eventsOf(events, "attacked")).toMatchObject([{ target: "m2", hit: false }]);
    expect(damageTo(events, "m2")).toEqual([]);
    expect(eventsOf(events, "statusApplied")).toMatchObject([
      { unit: "m2", status: "suppressed", turns: 2, potency: 0.4 },
    ]);
  });

  it("Leave Him Alone is only for a leader who fights at range, against an enemy next to them", () => {
    expect(aims(fight({ "leave-him-alone": 1 }, ranged - 1), "p2", "leave-him-alone")).toEqual([]);
    expect(aims(fight({ "leave-him-alone": 1 }, ranged), "p2", "leave-him-alone")).toEqual(["1,0"]);
  });

  it("Leave Him Alone shoots at 80% and knocks the enemy a hex away; two hexes and full damage at level 3", () => {
    const shot = use(fight({ "leave-him-alone": 1 }, ranged), "leave-him-alone", at(1, 0));
    expect(damageTo(shot.events, "m1")).toEqual([8]);
    expect(eventsOf(shot.events, "pushed")).toEqual([
      { type: "pushed", unit: "m1", from: at(1, 0), to: at(2, 0) },
    ]);
    const better = use(fight({ "leave-him-alone": 3 }, ranged), "leave-him-alone", at(1, 0));
    expect(damageTo(better.events, "m1")).toEqual([10]);
    expect(better.state.units.m1!.position).toEqual(at(3, 0));
  });

  it("Leave Him Alone knocks nobody back when the shot misses", () => {
    const state = turnOf(fight({ "leave-him-alone": 1 }, ranged), "p2", missContent).state;
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "leave-him-alone", target: at(1, 0) },
      missContent,
    );
    expect(eventsOf(events, "pushed")).toEqual([]);
    expect(after.units.m1!.position).toEqual(at(1, 0));
  });

  it("Wounded Prey shoots a Bleeding or Poisoned enemy, and nobody else, at 150%", () => {
    const state = fight({ "wounded-prey": 1 });
    expect(aims(state, "p2", "wounded-prey")).toEqual([]);
    afflict(state, "m1", "bleed");
    afflict(state, "m2", "poison");
    afflict(state, "m3", "slow");
    expect(aims(state, "p2", "wounded-prey")).toEqual(["1,0", "2,-2"]);
    expect(damageTo(use(state, "wounded-prey", at(2, -2)).events, "m2")).toEqual([15]);
  });

  it("Sitting Duck follows the leader's Provoke: the Provoked enemies can be shot at 140%", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader(knows({ provoke: 1 })) },
      { team: "players", at: [-2, 0], spec: companion({ "sitting-duck": 1 }) },
      { team: "monsters", at: [1, 0], spec: foe() },
      // Three hexes from the leader: out of Provoke's reach.
      { team: "monsters", at: [3, -3], spec: foe() },
    ]);
    expect(aims(state, "p2", "sitting-duck")).toEqual([]);
    state = turnOf(state, "p1").state;
    state = act(state, { type: "skill", skill: "provoke", target: at(0, 0) }).state;
    expect(aims(state, "p2", "sitting-duck")).toEqual(["1,0"]);
    expect(damageTo(use(state, "sitting-duck", at(1, 0)).events, "m1")).toEqual([14]);
  });

  it("Sitting Duck also takes a Slowed, Rooted or Stunned enemy, but not a Weak one", () => {
    for (const status of ["slow", "root", "stunned"]) {
      const state = fight({ "sitting-duck": 1 });
      afflict(state, "m2", status);
      expect(aims(state, "p2", "sitting-duck"), status).toEqual(["2,-2"]);
    }
    const state = fight({ "sitting-duck": 1 });
    afflict(state, "m2", "weak");
    expect(aims(state, "p2", "sitting-duck")).toEqual([]);
  });

  it("Finishing Shot is for an enemy under 30% of its HP: 140% of weapon damage", () => {
    const state = fight({ "finishing-shot": 1 });
    const prey = state.units.m1!;
    prey.hp = Math.ceil(prey.maxHp * 0.3);
    expect(aims(state, "p2", "finishing-shot")).toEqual([]);
    prey.hp = Math.ceil(prey.maxHp * 0.3) - 1;
    expect(aims(state, "p2", "finishing-shot")).toEqual(["1,0"]);
    expect(damageTo(use(state, "finishing-shot", at(1, 0)).events, "m1")).toEqual([14]);
  });

  it("Crossfire: a shot deals 10% more from a flank and 20% more from behind", () => {
    const shot = (from: [number, number], skills: Record<string, number>) => {
      const state = turnOf(
        startFight([
          {
            team: "players",
            at: from,
            spec: companion(skills, { attack: { range: 5, damage: 6, stat: "str" } }),
          },
          { team: "monsters", at: [0, 0], spec: foe() },
        ]),
        "p1",
      ).state;
      state.units.m1!.facing = 0; // east
      return damageTo(act(state, { type: "attack", target: "m1" }).events, "m1");
    };
    expect(shot([3, 0], { crossfire: 1 })).toEqual([10]);
    expect(shot([0, -3], { crossfire: 1 })).toEqual([11]);
    expect(shot([-3, 0], { crossfire: 1 })).toEqual([12]);
    expect(shot([-3, 0], {})).toEqual([10]);
  });
});

describe("Chaplain", () => {
  /** The leader, the Chaplain (p2), another companion (p3) and an enemy next to the leader. */
  const fight = (skills: Record<string, number>, enemy: Partial<UnitSpec> = foe()) =>
    startFight([
      { team: "players", at: [0, 0], spec: leader() },
      { team: "players", at: [0, 2], spec: companion(skills) },
      { team: "players", at: [-1, 2], spec: { role: "companion", ...stats({ con: 50, agi: 10 }) } },
      { team: "monsters", at: [1, 0], spec: enemy },
      { team: "monsters", at: [3, 0], spec: foe() },
    ]);
  const hurt = (state: CombatState, unitId: string, share: number): void => {
    const unit = state.units[unitId]!;
    unit.hp = Math.ceil(unit.maxHp * share) - 1;
  };

  it("Mend is for the leader under half of their HP, and for nobody else", () => {
    const state = fight({ mend: 1 });
    expect(aims(state, "p2", "mend")).toEqual([]);
    hurt(state, "p3", 0.2);
    expect(aims(state, "p2", "mend")).toEqual([]);
    state.units.p1!.hp = Math.ceil(state.units.p1!.maxHp / 2);
    expect(aims(state, "p2", "mend")).toEqual([]);
    hurt(state, "p1", 0.5);
    expect(aims(state, "p2", "mend")).toEqual(["0,0"]);
  });

  it("Mend heals the leader for 12 plus half of SPI, 4 more per level", () => {
    const healed = (level: number) => {
      const state = fight({ mend: level });
      hurt(state, "p1", 0.5);
      return eventsOf(use(state, "mend", at(0, 0)).events, "healed").map((e) => e.amount);
    };
    expect(healed(1)).toEqual([15]);
    expect(healed(5)).toEqual([31]);
  });

  it("Succor heals any ally under 40% of their HP, the Chaplain included, for 8 plus half of SPI", () => {
    const state = fight({ succor: 1 });
    expect(aims(state, "p2", "succor")).toEqual([]);
    hurt(state, "p3", 0.4);
    hurt(state, "p2", 0.4);
    expect(aims(state, "p2", "succor")).toEqual(["-1,2", "0,2"]);
    const { events } = use(state, "succor", at(-1, 2));
    expect(eventsOf(events, "healed")).toMatchObject([{ unit: "p3", amount: 11, source: "p2" }]);
  });

  it("Purify is for a leader who carries an ailment: it lifts them all, heals 4 and leaves blessings alone", () => {
    const state = fight({ purify: 1 });
    expect(aims(state, "p2", "purify")).toEqual([]);
    // An ailing companion is not the leader.
    afflict(state, "p3", "poison", 2);
    expect(aims(state, "p2", "purify")).toEqual([]);

    afflict(state, "p1", "poison", 2);
    afflict(state, "p1", "slow");
    afflict(state, "p1", "blessed", 0.1);
    state.units.p1!.hp -= 20;
    expect(aims(state, "p2", "purify")).toEqual(["0,0"]);
    const { state: after, events } = use(state, "purify", at(0, 0));
    expect(after.units.p1!.statuses.map((s) => s.status)).toEqual(["blessed"]);
    expect(
      eventsOf(events, "statusExpired")
        .map((e) => e.status)
        .sort(),
    ).toEqual(["poison", "slow"]);
    expect(eventsOf(events, "healed")).toMatchObject([{ unit: "p1", amount: 4 }]);
  });

  it.each(["poison", "bleed", "slow", "root", "stunned", "weak"])(
    "Purify answers a leader who is under %s",
    (status) => {
      const state = fight({ purify: 1 });
      afflict(state, "p1", status);
      expect(aims(state, "p2", "purify")).toEqual(["0,0"]);
    },
  );

  it("Ward is for the leader under three quarters of their HP: they take 15% less damage for 2 turns", () => {
    // STR 28: the enemy's plain hit deals 20.
    const state = fight({ ward: 1 }, foe({}, { str: 28 }));
    expect(aims(state, "p2", "ward")).toEqual([]);
    hurt(state, "p1", 0.75);
    expect(aims(state, "p2", "ward")).toEqual(["0,0"]);
    const warded = use(state, "ward", at(0, 0));
    expect(eventsOf(warded.events, "statusApplied")).toEqual([
      { type: "statusApplied", unit: "p1", status: "warded", turns: 2, potency: 0.15 },
    ]);
    const hit = act(turnOf(warded.state, "m1").state, { type: "attack", target: "p1" });
    expect(damageTo(hit.events, "p1")).toEqual([17]);
  });

  it("Rebuke sears an enemy next to the leader, and no other, for 4 through armor", () => {
    const state = fight({ rebuke: 1 }, foe({ armor: 10 }));
    expect(aims(state, "p2", "rebuke")).toEqual(["1,0"]);
    const { events } = use(state, "rebuke", at(1, 0));
    expect(eventsOf(events, "damaged")).toMatchObject([{ unit: "m1", amount: 4, kind: "magic" }]);
  });

  it("Condemn follows the leader's Smite: the Weak enemy takes 8 holy damage plus half of SPI", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader(knows({ smite: 1, devotion: 1 })) },
      { team: "players", at: [0, 2], spec: companion({ condemn: 1 }) },
      { team: "monsters", at: [2, 0], spec: foe() },
    ]);
    expect(aims(state, "p2", "condemn")).toEqual([]);
    state = turnOf(state, "p1").state;
    state.units.p1!.resources.devotion = 1;
    state = act(state, { type: "skill", skill: "smite", target: at(2, 0) }).state;
    expect(state.units.m1!.statuses.map((s) => s.status)).toEqual(["weak", "slow"]);
    expect(aims(state, "p2", "condemn")).toEqual(["2,0"]);
    const { events } = use(state, "condemn", at(2, 0));
    expect(eventsOf(events, "damaged")).toMatchObject([{ unit: "m1", amount: 11, kind: "magic" }]);
  });

  it("Condemn also takes a Rooted or Stunned enemy, but not one that only bleeds", () => {
    for (const status of ["root", "stunned"]) {
      const state = fight({ condemn: 1 });
      afflict(state, "m1", status);
      expect(aims(state, "p2", "condemn"), status).toEqual(["1,0"]);
    }
    const state = fight({ condemn: 1 });
    afflict(state, "m1", "bleed");
    expect(aims(state, "p2", "condemn")).toEqual([]);
  });
});

describe("Evoker", () => {
  /** A Mage of a leader (INT 6), the Evoker (p2), and two enemies side by side in a line from the leader. */
  const fight = (skills: Record<string, number>, leaderSkills: Record<string, number> = {}) =>
    startFight([
      { team: "players", at: [0, 0], spec: leader(knows(leaderSkills), { int: 6 }) },
      { team: "players", at: [0, 2], spec: companion(skills) },
      { team: "monsters", at: [2, 0], spec: foe() },
      { team: "monsters", at: [3, 0], spec: foe() },
    ]);
  const leaderCasts = (state: CombatState, skill: string, target: Hex): CombatState =>
    act(turnOf(state, "p1").state, { type: "skill", skill, target }).state;

  it("Arcane Bolt follows the leader's last target: 5 damage through armor", () => {
    let state = fight({ "arcane-bolt": 1 });
    expect(aims(state, "p2", "arcane-bolt")).toEqual([]);
    state = turnOf(state, "p1").state;
    state = act(state, { type: "move", to: at(1, 0) }).state;
    state = act(state, { type: "attack", target: "m1" }).state;
    expect(aims(state, "p2", "arcane-bolt")).toEqual(["2,0"]);
    const { events } = use(state, "arcane-bolt", at(2, 0));
    expect(eventsOf(events, "damaged")).toMatchObject([{ unit: "m1", amount: 5, kind: "magic" }]);
  });

  it("Fan the Flames follows the leader's Firebolt: the enemy on burning ground takes 8 plus half of INT", () => {
    let state = fight({ "fan-the-flames": 1 }, { firebolt: 1 });
    expect(aims(state, "p2", "fan-the-flames")).toEqual([]);
    state = leaderCasts(state, "firebolt", at(2, 0));
    expect(aims(state, "p2", "fan-the-flames")).toEqual(["2,0"]);
    expect(damageTo(use(state, "fan-the-flames", at(2, 0)).events, "m1")).toEqual([11]);
  });

  it("Resonance: an Evoker's spell deals 10% more per level to an enemy that stands on temporary ground", () => {
    const flare = (resonance: number) => {
      const state = fight({ "fan-the-flames": 5, ...(resonance > 0 ? { resonance } : {}) });
      lay(state, at(2, 0), "burning-ground");
      // The ground burns the enemy at the start of its own turn, after the Evoker's.
      return damageTo(use(state, "fan-the-flames", at(2, 0)).events, "m1");
    };
    expect(flare(0)).toEqual([23]);
    expect(flare(1)).toEqual([25]); // 23 x 1.1 = 25.3
    expect(flare(3)).toEqual([30]); // 23 x 1.3 = 29.9
  });

  it("Shatter bursts frozen ground under an enemy: it and the enemies next to it take 6 plus half of INT", () => {
    const state = fight({ shatter: 1 });
    expect(aims(state, "p2", "shatter")).toEqual([]);
    lay(state, at(2, 0), "frozen-ground");
    expect(aims(state, "p2", "shatter")).toEqual(["2,0"]);
    const { events } = use(state, "shatter", at(2, 0));
    expect(damageTo(events, "m1")).toEqual([9]);
    expect(damageTo(events, "m2")).toEqual([9]);
  });

  it("Shatter follows the leader's Frost Nova, which freezes the ground under the enemies around them", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader(knows({ "frost-nova": 1 }), { int: 6 }) },
      { team: "players", at: [0, 2], spec: companion({ shatter: 1 }) },
      { team: "monsters", at: [1, 0], spec: foe() },
      { team: "monsters", at: [3, 0], spec: foe() },
    ]);
    state = leaderCasts(state, "frost-nova", at(0, 0));
    expect(aims(state, "p2", "shatter")).toEqual(["1,0"]);
  });

  it("Overload follows the leader's Spark Line: an enemy left standing on charged ground takes 12 plus half of INT", () => {
    let state = fight({ overload: 1 }, { "spark-line": 1 });
    expect(aims(state, "p2", "overload")).toEqual([]);
    state = leaderCasts(state, "spark-line", at(4, 0));
    expect(aims(state, "p2", "overload")).toEqual(["2,0", "3,0"]);
    expect(damageTo(use(state, "overload", at(3, 0)).events, "m2")).toEqual([15]);
  });

  it("Aggravate takes a Weak, Bleeding or Poisoned enemy, and no other: 6 plus half of INT", () => {
    for (const status of ["weak", "bleed", "poison"]) {
      const state = fight({ aggravate: 1 });
      afflict(state, "m1", status);
      expect(aims(state, "p2", "aggravate"), status).toEqual(["2,0"]);
    }
    const state = fight({ aggravate: 1 });
    afflict(state, "m1", "slow");
    expect(aims(state, "p2", "aggravate")).toEqual([]);
    afflict(state, "m2", "weak");
    expect(damageTo(use(state, "aggravate", at(3, 0)).events, "m2")).toEqual([9]);
  });

  it("Aggravate follows a Thief's Backstab, which leaves its target Bleeding", () => {
    let state = startFight([
      { team: "players", at: [0, 0], spec: leader(knows({ backstab: 1 })) },
      { team: "players", at: [0, 2], spec: companion({ aggravate: 1 }) },
      { team: "monsters", at: [1, 0], spec: foe() },
    ]);
    state = leaderCasts(state, "backstab", at(1, 0));
    expect(aims(state, "p2", "aggravate")).toEqual(["1,0"]);
  });
});
