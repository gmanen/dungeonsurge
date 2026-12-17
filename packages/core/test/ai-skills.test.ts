/**
 * The AI uses skills it has never heard of: everything below runs on skills,
 * statuses and a terrain invented for the tests, described only the way the
 * data files describe them (target, range, area, cooldown, cost, attributes
 * and effects; a status by its polarity, rules and flags).
 */
import type { Content, Skill, SkillEffect, Status, Targeting } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  chooseCommand,
  hexDistance,
  readSkill,
  type CombatEvent,
  type CombatState,
  type Command,
  type UnitSpec,
} from "../src/index.ts";
import {
  act,
  at,
  eventsOf,
  spec,
  startFight,
  sureContent,
  turnOf,
  type Placement,
} from "./helpers.ts";

const single = { shape: "single", size: 0 } as const;
const invented = (
  id: string,
  targeting: Targeting,
  attributes: Record<string, number>,
  effects: SkillEffect[],
  extra: Partial<Skill> = {},
): Skill => ({
  id,
  name: id,
  kind: "active",
  maxLevel: 1,
  prerequisites: [],
  description: id,
  targeting,
  cooldown: 1,
  cost: { ap: 3 },
  attributes: Object.fromEntries(
    Object.entries(attributes).map(([name, base]) => [name, { base, perLevel: 0 }]),
  ),
  effects,
  ...extra,
});
const status = (id: string, polarity: Status["polarity"], extra: Partial<Status>): Status => ({
  id,
  name: id,
  color: "#888888",
  description: id,
  polarity,
  ...extra,
});

/** The real rules without luck, plus the invented skills, statuses and terrain. */
const c: Content = (() => {
  const copy = JSON.parse(JSON.stringify(sureContent)) as Content;
  copy.statuses.push(
    status("emboldened", "buff", { rules: [{ type: "damageDealt", perPotency: 1 }] }),
    status("warded", "buff", { rules: [{ type: "damageTaken", perPotency: -1 }] }),
    status("braced", "buff", { rules: [{ type: "damageTaken", perPotency: -1 }] }),
    status("snared", "debuff", { flags: ["root"] }),
    // Nothing in its data says what it does: only that it is bad for whoever carries it.
    status("cursed", "debuff", {}),
  );
  copy.terrains.push({
    id: "embers",
    name: "embers",
    color: "#888888",
    description: "embers",
    rules: [{ type: "damage", on: ["enter", "turnStart"], kind: "magic" }],
  });
  const mend: SkillEffect[] = [{ type: "heal", amount: "heal" }];
  const bolt: SkillEffect[] = [
    { type: "damage", amount: "damage", kind: "magic", scalesWith: "int" },
  ];
  copy.skills.push(
    invented("mend", { target: "ally", range: 3, area: single }, { heal: 10 }, mend),
    invented("costly-mend", { target: "ally", range: 3, area: single }, { heal: 10 }, mend, {
      cost: { ap: 3, mana: 5 },
    }),
    invented("bolt", { target: "enemy", range: 4, area: single }, { damage: 8 }, bolt),
    invented("costly-bolt", { target: "enemy", range: 4, area: single }, { damage: 8 }, bolt, {
      cost: { ap: 3, mana: 5 },
    }),
    invented(
      "blast",
      { target: "ground", range: 4, area: { shape: "radius", size: 1 } },
      { damage: 8 },
      [{ type: "damage", to: "enemies", amount: "damage", kind: "magic", scalesWith: "int" }],
      { cooldown: 3 },
    ),
    invented(
      "scorch",
      { target: "ground", range: 4, area: { shape: "radius", size: 1 } },
      { damage: 6, emberTurns: 2, emberDamage: 2 },
      [
        { type: "damage", to: "enemies", amount: "damage", kind: "magic", scalesWith: "int" },
        {
          type: "terrain",
          at: "area",
          terrain: "embers",
          turns: "emberTurns",
          potency: "emberDamage",
        },
      ],
    ),
    invented(
      "whirl",
      { target: "self", range: 0, area: { shape: "radius", size: 1 } },
      { damageMultiplier: 1 },
      [{ type: "strike", to: "enemies", multiplier: "damageMultiplier" }],
    ),
    invented(
      "rally",
      { target: "self", range: 0, area: { shape: "radius", size: 2 } },
      { damageBonus: 0.2, rallyTurns: 2 },
      [
        {
          type: "status",
          to: "allies",
          status: "emboldened",
          turns: "rallyTurns",
          potency: "damageBonus",
        },
      ],
    ),
    invented("ward", { target: "ally", range: 3, area: single }, { wardShare: 0.2, wardTurns: 2 }, [
      { type: "status", status: "warded", turns: "wardTurns", potency: "wardShare" },
    ]),
    invented("snare", { target: "enemy", range: 3, area: single }, { rootTurns: 1 }, [
      { type: "status", status: "snared", turns: "rootTurns" },
    ]),
    invented("hex", { target: "enemy", range: 3, area: single }, { curseTurns: 2 }, [
      { type: "status", status: "cursed", turns: "curseTurns" },
    ]),
    invented(
      "brace",
      { target: "self", range: 0, area: single },
      { braceShare: 0.3, braceTurns: 2 },
      [
        {
          type: "status",
          to: "self",
          status: "braced",
          turns: "braceTurns",
          potency: "braceShare",
        },
      ],
    ),
    invented(
      "judgement",
      { target: "enemy", range: 2, area: single },
      { damagePerZeal: 5 },
      [
        { type: "damage", amount: "damagePerZeal", perResource: "zeal", kind: "magic" },
        { type: "spendResource", resource: "zeal" },
      ],
      { requires: [{ type: "resource", resource: "zeal" }] },
    ),
    invented("stab", { target: "enemy", range: 1, area: single }, { flankMultiplier: 2 }, [
      { type: "strike", flankMultiplier: "flankMultiplier" },
    ]),
  );
  return copy;
})();

const knows = (...skills: string[]): Partial<UnitSpec> => ({
  skills: Object.fromEntries(skills.map((id) => [id, 1])),
  loadout: skills,
});
const tough = { stats: { ...spec().stats, con: 40 } };

/** Starts a fight with the invented skills and goes to p1's turn. */
function fight(units: Placement[]): CombatState {
  return turnOf(startFight(units, { content: c }), "p1", c).state;
}

function wound(state: CombatState, hp: Record<string, number>): CombatState {
  const copy = JSON.parse(JSON.stringify(state)) as CombatState;
  for (const [id, value] of Object.entries(hp)) copy.units[id]!.hp = value;
  return copy;
}

/** Plays p1's whole turn with the AI. */
function playTurn(state: CombatState) {
  const commands: Command[] = [];
  const events: CombatEvent[] = [];
  for (let i = 0; i < 30 && state.turn?.unit === "p1"; i++) {
    const command = chooseCommand(c, state);
    commands.push(command);
    const step = act(state, command, c);
    events.push(...step.events);
    state = step.state;
    if (command.type === "endTurn") break;
  }
  const used = eventsOf(events, "skillUsed").map((e) => e.skill);
  return { state, commands, events, used };
}

describe("reading a skill from its data", () => {
  it("tells what a skill is for from its target and its effects", () => {
    const all = c.skills.filter((s) => s.kind === "active").map((s) => s.id);
    const state = fight([
      { team: "players", at: [0, 0], spec: knows(...all) },
      { team: "monsters", at: [3, 0] },
    ]);
    const use = (id: string) => readSkill(c, state.units.p1!, id)?.use;
    expect({
      mend: use("mend"),
      bolt: use("bolt"),
      blast: use("blast"),
      scorch: use("scorch"),
      whirl: use("whirl"),
      rally: use("rally"),
      ward: use("ward"),
      snare: use("snare"),
      hex: use("hex"),
      brace: use("brace"),
      judgement: use("judgement"),
      stab: use("stab"),
    }).toEqual({
      mend: "heal",
      bolt: "damage",
      blast: "damage",
      scorch: "damage",
      whirl: "damage",
      rally: "buff",
      ward: "buff",
      snare: "control",
      hex: "control",
      brace: "prepare",
      judgement: "damage",
      stab: "damage",
    });
  });

  it("understands every active skill a monster or a preset brings to a fight", () => {
    const ids = new Set([
      ...sureContent.monsters.flatMap((m) => m.skills),
      ...sureContent.encounters.flatMap((e) =>
        e.monsters.flatMap((m) => m.elite?.extraSkills ?? []),
      ),
      ...sureContent.presets.flatMap((p) => p.loadout),
    ]);
    const active = sureContent.skills.filter((s) => ids.has(s.id) && s.kind === "active");
    const state = turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: knows(...active.map((s) => s.id)) },
        { team: "monsters", at: [3, 0] },
      ]),
      "p1",
    ).state;
    for (const skill of active) {
      expect(readSkill(sureContent, state.units.p1!, skill.id), skill.id).not.toBeNull();
    }
    // Skills that heal in the data read as heals, whoever they belong to.
    const heals = active.filter((s) => s.effects?.some((e) => e.type === "heal"));
    expect(heals.length).toBeGreaterThan(0);
    for (const skill of heals) {
      expect(readSkill(sureContent, state.units.p1!, skill.id)?.use, skill.id).toBe("heal");
    }
  });
});

describe("healing", () => {
  const healer = { team: "players" as const, at: [0, 0] as [number, number], spec: knows("mend") };

  it("goes to the most wounded ally in range", () => {
    const state = wound(
      fight([
        healer,
        { team: "players", at: [1, 0] },
        { team: "players", at: [0, 1] },
        { team: "monsters", at: [5, 0] },
      ]),
      { p2: 18, p3: 6 },
    );
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "skillUsed")).toMatchObject([{ skill: "mend", target: at(0, 1) }]);
  });

  it("is not wasted on allies at full health or barely scratched", () => {
    const state = wound(
      fight([
        healer,
        { team: "players", at: [1, 0] },
        { team: "players", at: [0, 1] },
        { team: "monsters", at: [5, 0] },
      ]),
      { p2: 26 },
    );
    expect(playTurn(state).used).toEqual([]);
  });

  it("includes the healer itself", () => {
    const state = wound(fight([healer, { team: "monsters", at: [5, 0] }]), { p1: 5 });
    expect(eventsOf(playTurn(state).events, "healed")).toMatchObject([{ unit: "p1" }]);
  });

  it("comes before spending mana on anything else", () => {
    const units: Placement[] = [
      { team: "players", at: [0, 0], spec: knows("costly-mend", "costly-bolt") },
      { team: "monsters", at: [3, 0], spec: tough },
    ];
    const poor = fight(units);
    poor.units.p1!.mana = 7;
    expect(playTurn(poor).used).toEqual([]);

    const rich = fight(units);
    rich.units.p1!.mana = 10;
    expect(playTurn(rich).used).toEqual(["costly-bolt"]);
  });
});

describe("area skills", () => {
  it("are aimed where they catch two enemies", () => {
    const state = fight([
      { team: "players", at: [0, 0], spec: knows("blast") },
      { team: "monsters", at: [3, 0], spec: tough },
      { team: "monsters", at: [3, 1], spec: tough },
    ]);
    const blast = eventsOf(playTurn(state).events, "skillUsed")[0];
    expect(blast?.skill).toBe("blast");
    expect(blast?.area).toEqual(expect.arrayContaining([at(3, 0), at(3, 1)]));
  });

  it("are not thrown where the ground they leave would burn an ally", () => {
    const units: Placement[] = [
      { team: "players", at: [0, 0], spec: knows("scorch") },
      { team: "players", at: [2, 1] },
      { team: "monsters", at: [3, 0], spec: tough },
      { team: "monsters", at: [3, 1], spec: tough },
    ];
    const used = eventsOf(playTurn(fight(units)).events, "skillUsed");
    // It still catches both enemies: from the far side, where the ally is out of it.
    expect(used).toMatchObject([{ skill: "scorch", target: at(4, 0) }]);
    expect(used[0]!.area).not.toContainEqual(at(2, 1));

    // An area that only hurts enemies can cover an ally: nothing happens to it.
    units[0]!.spec = knows("blast");
    const blast = eventsOf(playTurn(fight(units)).events, "skillUsed")[0];
    expect(blast?.area).toEqual(expect.arrayContaining([at(3, 0), at(3, 1)]));
  });

  it("are kept for later when they would catch one enemy of several", () => {
    const apart = fight([
      { team: "players", at: [0, 0], spec: knows("blast") },
      { team: "monsters", at: [2, 0], spec: tough },
      { team: "monsters", at: [-4, 4], spec: tough },
    ]);
    const turn = playTurn(apart);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).not.toHaveLength(0);

    // The last enemy standing gets it: there is nothing to keep it for.
    const last = fight([
      { team: "players", at: [0, 0], spec: knows("blast") },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    expect(playTurn(last).used).toEqual(["blast"]);
  });

  it("around the user are used when two enemies stand next to it", () => {
    const state = fight([
      { team: "players", at: [0, 0], spec: knows("whirl") },
      { team: "monsters", at: [1, 0], spec: tough },
      { team: "monsters", at: [0, 1], spec: tough },
    ]);
    expect(playTurn(state).used).toEqual(["whirl"]);
  });
});

describe("buffs and preparations", () => {
  it("are used on the way in, once the fight is a turn away: as many as it can pay for", () => {
    // Out of reach this turn, but the enemy could be upon the unit on its next one.
    const units: Placement[] = [
      { team: "players", at: [-4, 0], spec: knows("rally", "brace") },
      { team: "players", at: [-4, 1] },
      { team: "monsters", at: [2, 0], spec: tough },
    ];
    // Each costs 3 action points: with 6, both.
    const turn = playTurn(fight(units));
    expect([...turn.used].sort()).toEqual(["brace", "rally"]);
    expect(eventsOf(turn.events, "moved")).not.toHaveLength(0);

    // With 3, one of them.
    units[0]!.spec = { ...knows("rally", "brace"), actionPoints: 3 };
    const one = playTurn(fight(units));
    expect(one.used).toHaveLength(1);
    expect(["rally", "brace"]).toContain(one.used[0]);
  });

  it("are not spent on the walk while the enemy is still far away", () => {
    const state = fight([
      { team: "players", at: [-5, 0], spec: knows("rally", "brace") },
      { team: "players", at: [-5, 1] },
      { team: "monsters", at: [5, 0], spec: tough },
    ]);
    const turn = playTurn(state);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "moved")).not.toHaveLength(0);
  });

  it("a preparation worth less than a blow gives way to the attack when an enemy is in reach", () => {
    // The enemy makes one attack a turn. Bracing takes 30% off it for two
    // turns: less than the one blow the unit can pay for is worth.
    const state = fight([
      { team: "players", at: [0, 0], spec: { ...knows("brace"), actionPoints: 3 } },
      { team: "players", at: [0, 1] },
      { team: "monsters", at: [2, 0], spec: { ...tough, actionPoints: 3 } },
    ]);
    const turn = playTurn(state);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
  });

  it("a buff worth more than a second blow is cast before the first, which gains from it", () => {
    // Rallying adds 20% to every blow of two fighters for two turns. With 6
    // action points that beats a second attack; and the attack that is made
    // comes after it, 20% stronger.
    const units: Placement[] = [
      { team: "players", at: [0, 0], spec: knows("rally") },
      { team: "players", at: [0, 1] },
      { team: "monsters", at: [2, 0], spec: tough },
    ];
    const turn = playTurn(fight(units));
    expect(turn.commands.filter((x) => x.type !== "move").map((x) => x.type)).toEqual([
      "skill",
      "attack",
      "endTurn",
    ]);
    const plain = playTurn(fight([{ ...units[0]!, spec: {} }, ...units.slice(1)]));
    const dealt = (events: CombatEvent[]) => eventsOf(events, "damaged")[0]!.amount;
    expect(dealt(turn.events)).toBeGreaterThan(dealt(plain.events));
  });

  it("an aura is not used with no ally in its area", () => {
    // The only ally is far away to the north: walking over there would cost the approach.
    const state = fight([
      { team: "players", at: [-4, 0], spec: knows("rally") },
      { team: "players", at: [0, -5], spec: { attack: { range: 5, damage: 5, stat: "dex" } } },
      { team: "monsters", at: [5, 0], spec: tough },
    ]);
    const turn = playTurn(state);
    expect(turn.used).toEqual([]);
    expect(turn.state.units.p1!.position).toEqual(at(0, 0));
  });

  it("go to an ally who does not carry that buff yet", () => {
    const state = fight([
      { team: "players", at: [-4, 0], spec: knows("ward") },
      { team: "players", at: [-4, 1] },
      { team: "players", at: [-3, -1] },
      // An archer that could shoot any of the three on its next turn.
      {
        team: "monsters",
        at: [3, 0],
        spec: { ...tough, attack: { range: 4, damage: 6, stat: "dex" } },
      },
    ]);
    state.units.p1!.statuses.push({ status: "warded", turnsLeft: 3, potency: 0.2 });
    state.units.p2!.statuses.push({ status: "warded", turnsLeft: 3, potency: 0.2 });
    const ward = eventsOf(playTurn(state).events, "skillUsed")[0];
    expect(ward).toMatchObject({ skill: "ward", target: state.units.p3!.position });
  });
});

describe("skills aimed at enemies", () => {
  it("a ranged skill is used from range, on the enemy it hurts most", () => {
    const state = fight([
      { team: "players", at: [0, 0], spec: knows("bolt") },
      { team: "monsters", at: [4, 0], spec: tough },
      { team: "monsters", at: [4, -4], spec: tough },
    ]);
    const wounded = wound(state, { m2: 5 });
    expect(eventsOf(playTurn(wounded).events, "skillUsed")).toMatchObject([
      { skill: "bolt", target: at(4, -4) },
    ]);
  });

  it.each(["snare", "hex"])(
    "a status that hinders (%s) is used when there is no attack to make",
    (skill) => {
      // "snare" roots; "hex" gives a status the data only calls a debuff.
      const far = fight([
        { team: "players", at: [-3, 0], spec: knows(skill) },
        { team: "monsters", at: [4, 0], spec: tough },
      ]);
      expect(playTurn(far).used).toEqual([skill]);

      const near = fight([
        { team: "players", at: [0, 0], spec: knows(skill) },
        { team: "monsters", at: [2, 0], spec: tough },
      ]);
      const turn = playTurn(near);
      expect(turn.used).toEqual([]);
      expect(eventsOf(turn.events, "attacked")).not.toHaveLength(0);
    },
  );

  it("a root is kept for an enemy that still has to walk to its prey", () => {
    // Two enemies as far away as each other. One already stands next to an
    // ally: rooting it would change nothing.
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: knows("snare") },
          { team: "players", at: [5, -3], spec: tough },
          { team: "monsters", at: [6, -3], spec: tough },
          { team: "monsters", at: [-6, 3], spec: tough },
        ],
        { content: c, radius: 6 },
      ),
      "p1",
      c,
    ).state;
    const used = eventsOf(playTurn(state).events, "skillUsed");
    expect(used).toMatchObject([{ skill: "snare", target: at(-6, 3) }]);
  });

  it("does not repeat a status its target already carries", () => {
    const state = fight([
      { team: "players", at: [-3, 0], spec: knows("snare") },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    state.units.m1!.statuses.push({ status: "snared", turnsLeft: 2, potency: 1, flags: ["root"] });
    expect(playTurn(state).used).toEqual([]);
  });

  it("a skill that spends a job resource waits until there is some to spend", () => {
    const units: Placement[] = [
      { team: "players", at: [0, 0], spec: knows("judgement") },
      { team: "monsters", at: [2, 0], spec: tough },
    ];
    expect(playTurn(fight(units)).used).toEqual([]);

    const zealous = fight(units);
    zealous.units.p1!.resources.zeal = 3;
    expect(playTurn(zealous).used).toEqual(["judgement"]);
  });

  it("a strike that is stronger from behind is made from behind", () => {
    const state = fight([
      { team: "players", at: [2, -1], spec: knows("stab") },
      { team: "monsters", at: [0, 0], spec: tough },
    ]);
    state.units.m1!.facing = 0; // looks east; its back is to the west
    const commands = playTurn(state).commands;
    expect(commands[0]).toEqual({ type: "move", to: at(-1, 0) });
    expect(commands[1]).toMatchObject({ type: "skill", skill: "stab", target: at(0, 0) });
  });
});

describe("whatever the skills", () => {
  it("a unit with every invented skill plays a whole fight with legal commands", () => {
    const all = c.skills.filter((s) => s.kind === "active" && s.job === undefined).map((s) => s.id);
    let state = startFight(
      [
        { team: "players", at: [-4, 0], spec: { ...knows(...all), ...tough } },
        { team: "players", at: [-4, 1], spec: { ...knows(...all), ...tough } },
        { team: "monsters", at: [4, 0], spec: { ...knows(...all), ...tough, ai: "support" } },
        { team: "monsters", at: [4, -1], spec: { ...knows(...all), ...tough, ai: "kiter" } },
        { team: "monsters", at: [3, 1], spec: { ...knows(...all), ...tough, ai: "ambusher" } },
      ],
      { content: c },
    );
    const used = new Set<string>();
    for (let i = 0; i < 2000 && state.winner === null && state.round <= 30; i++) {
      const step = act(state, chooseCommand(c, state), c);
      for (const e of eventsOf(step.events, "skillUsed")) used.add(e.skill);
      state = step.state;
    }
    expect(used.size).toBeGreaterThanOrEqual(5);
    expect(hexDistance(state.units.p1!.position, at(-4, 0))).toBeGreaterThanOrEqual(0);
  });
});
