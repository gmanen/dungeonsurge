/**
 * The AI uses skills it has never heard of: everything below runs on skills
 * invented for the tests, described only the way skills.json describes them
 * (target, range, area, cooldown, cost, attributes).
 */
import type { Content, Skill, Targeting } from "@dungeonsurge/content";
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
  attributes: Object.fromEntries(
    Object.entries(attributes).map(([name, base]) => [name, { base, perLevel: 0 }]),
  ),
  ...extra,
});

/** The real rules without luck, plus the invented skills. */
const c: Content = (() => {
  const copy = JSON.parse(JSON.stringify(sureContent)) as Content;
  copy.skills.push(
    invented("mend", { target: "ally", range: 3, area: single }, { heal: 10 }),
    invented(
      "costly-mend",
      { target: "ally", range: 3, area: single },
      { heal: 10 },
      {
        cost: { mana: 5 },
      },
    ),
    invented("bolt", { target: "enemy", range: 4, area: single }, { damage: 8 }),
    invented(
      "costly-bolt",
      { target: "enemy", range: 4, area: single },
      { damage: 8 },
      {
        cost: { mana: 5 },
      },
    ),
    invented(
      "blast",
      { target: "ground", range: 4, area: { shape: "radius", size: 1 } },
      {
        damage: 6,
      },
    ),
    invented(
      "whirl",
      { target: "self", range: 0, area: { shape: "radius", size: 1 } },
      {
        damageMultiplier: 1,
      },
    ),
    invented(
      "rally",
      { target: "self", range: 0, area: { shape: "radius", size: 2 } },
      {
        damageBonus: 0.2,
      },
    ),
    invented("ward", { target: "ally", range: 3, area: single }, { armorBonus: 2 }),
    invented("snare", { target: "enemy", range: 3, area: single }, { rootTurns: 1 }),
    invented("brace", { target: "self", range: 0, area: single }, { braceTurns: 2 }),
    invented("judgement", { target: "enemy", range: 2, area: single }, { damagePerZeal: 5 }),
    invented("stab", { target: "enemy", range: 1, area: single }, { flankMultiplier: 2 }),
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
  it("tells what a skill is for from its target and its attributes", () => {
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
      whirl: use("whirl"),
      rally: use("rally"),
      ward: use("ward"),
      snare: use("snare"),
      brace: use("brace"),
      judgement: use("judgement"),
      stab: use("stab"),
    }).toEqual({
      mend: "heal",
      bolt: "damage",
      blast: "damage",
      whirl: "damage",
      rally: "buff",
      ward: "buff",
      snare: "control",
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
    for (const skill of active.filter((s) => "heal" in s.attributes)) {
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

  it("are never thrown where they would catch an ally", () => {
    const state = fight([
      { team: "players", at: [0, 0], spec: knows("blast") },
      { team: "players", at: [2, 1] },
      { team: "monsters", at: [3, 0], spec: tough },
      { team: "monsters", at: [3, 1], spec: tough },
    ]);
    for (const used of eventsOf(playTurn(state).events, "skillUsed")) {
      expect(used.area).not.toContainEqual(at(2, 1));
    }
  });

  it("are kept for later when they would catch one enemy of several", () => {
    const apart = fight([
      { team: "players", at: [0, 0], spec: knows("blast") },
      { team: "monsters", at: [2, 0], spec: tough },
      { team: "monsters", at: [-4, 4], spec: tough },
    ]);
    const turn = playTurn(apart);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);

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
  it("are used at the start, while closing in", () => {
    const state = fight([
      { team: "players", at: [-4, 0], spec: knows("rally", "brace") },
      { team: "players", at: [-4, 1] },
      { team: "monsters", at: [5, 0], spec: tough },
    ]);
    const turn = playTurn(state);
    expect(turn.used).toHaveLength(1);
    expect(["rally", "brace"]).toContain(turn.used[0]);
    expect(eventsOf(turn.events, "moved")).not.toHaveLength(0);
  });

  it("give way to an attack when an enemy is in reach", () => {
    const state = fight([
      { team: "players", at: [0, 0], spec: knows("rally", "brace", "ward") },
      { team: "players", at: [0, 1] },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    const turn = playTurn(state);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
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

  it("go to an ally who does not carry a buff yet", () => {
    const buff = c.statuses.find((s) => s.polarity === "buff")!;
    const state = fight([
      { team: "players", at: [-4, 0], spec: knows("ward") },
      { team: "players", at: [-4, 1] },
      { team: "players", at: [-3, -1] },
      { team: "monsters", at: [5, 0], spec: tough },
    ]);
    state.units.p1!.statuses.push({ status: buff.id, turnsLeft: 3, potency: 1 });
    state.units.p2!.statuses.push({ status: buff.id, turnsLeft: 3, potency: 1 });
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

  it("an effect the AI cannot name is used when there is no attack to make", () => {
    const far = fight([
      { team: "players", at: [-3, 0], spec: knows("snare") },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    expect(playTurn(far).used).toEqual(["snare"]);

    const near = fight([
      { team: "players", at: [0, 0], spec: knows("snare") },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    const turn = playTurn(near);
    expect(turn.used).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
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
