/**
 * The AI with the real skills: characters on autoplay and monsters use what
 * their jobs and the engine's rules give them (momentum and Charge, Backstab
 * and facing, devotion and Smite, statuses, terrain, shields). The AI knows
 * none of these by name; `ai-skills.test.ts` proves that on invented skills.
 */
import { describe, expect, it } from "vitest";
import {
  attackArc,
  buildUnitSpec,
  chooseCommand,
  hexDistance,
  type CombatEvent,
  type CombatState,
  type Command,
  type UnitSpec,
} from "../src/index.ts";
import {
  act,
  at,
  eventsOf,
  knows,
  startFight,
  stats,
  sureContent,
  tough,
  turnOf,
} from "./helpers.ts";

const preset = (id: string): UnitSpec =>
  buildUnitSpec(
    sureContent,
    sureContent.presets.find((p) => p.id === id)!,
  );
/**
 * A monster that plays a profile, with 3 action points: the price of one
 * basic attack, so that the tests it is in are about one decision.
 */
const monster = (ai: string, extra: Partial<UnitSpec> = {}): Partial<UnitSpec> => ({
  kind: "monster",
  ai,
  actionPoints: 3,
  ...extra,
});

/** Plays the current unit's whole turn with the AI. `before[i]` is the state `commands[i]` was chosen in. */
function playTurn(state: CombatState) {
  const unit = state.turn?.unit;
  const commands: Command[] = [];
  const before: CombatState[] = [];
  const events: CombatEvent[] = [];
  for (let i = 0; i < 30 && state.turn?.unit === unit; i++) {
    const command = chooseCommand(sureContent, state);
    before.push(state);
    commands.push(command);
    const step = act(state, command);
    events.push(...step.events);
    state = step.state;
    if (command.type === "endTurn") break;
  }
  const used = eventsOf(events, "skillUsed").map((e) => e.skill);
  /** The state in which the unit first attacked or used a skill, if it did. */
  const acting = before[commands.findIndex((c) => c.type === "attack" || c.type === "skill")];
  /** The state in which the unit used a given skill, if it did. */
  const when = (skill: string): CombatState | undefined =>
    before[commands.findIndex((c) => c.type === "skill" && c.skill === skill)];
  return { state, commands, events, used, acting, when };
}

const between = (state: CombatState, a: string, b: string): number =>
  hexDistance(state.units[a]!.position, state.units[b]!.position);

describe("a Warrior on autoplay", () => {
  it("charges an enemy it could not reach on foot, arrives with momentum and strikes on", () => {
    // Seven hexes away: four of walking would leave it three short.
    let state = startFight([
      { team: "players", at: [-4, 0], spec: preset("warrior-sword-and-board") },
      { team: "monsters", at: [3, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    const turn = playTurn(state);
    expect(turn.used).toEqual(["charge"]);
    // The charge strikes, and the action points it leaves pay for more blows.
    const attacks = eventsOf(turn.events, "attacked");
    expect(attacks.length).toBeGreaterThanOrEqual(2);
    for (const attack of attacks) expect(attack).toMatchObject({ unit: "p1", target: "m1" });
    expect(between(turn.state, "p1", "m1")).toBe(1);
    // Every hex walked and run built momentum; the first strike spent it all.
    const momentum = eventsOf(turn.events, "resourceChanged").map((e) => e.value);
    expect(Math.max(...momentum)).toBe(4);
    expect(turn.state.units.p1!.resources.momentum).toBe(0);
  });

  it("takes the long way round to a strike when that builds more momentum", () => {
    // The enemy is two hexes away and looks at the Warrior: one step would
    // do, a longer walk hits harder.
    let state = startFight([
      { team: "players", at: [-2, 0], spec: { ...preset("warrior-sword-and-board"), loadout: [] } },
      { team: "monsters", at: [0, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    state.units.m1!.facing = 3; // looks west
    const turn = playTurn(state);
    // One walk, then every blow it can pay for.
    expect(turn.commands.map((c) => c.type)).toEqual(["move", "attack", "attack", "endTurn"]);
    expect(turn.acting!.units.p1!.resources.momentum).toBeGreaterThanOrEqual(3);
  });

  it("goes around a shield instead of hitting it", () => {
    // The enemy faces the Warrior with a shield that blocks half of a frontal hit.
    let state = startFight([
      { team: "players", at: [2, 0], spec: { ...preset("warrior-sword-and-board"), loadout: [] } },
      { team: "monsters", at: [0, 0], spec: { ...tough, skills: { "shield-block": 1 } } },
    ]);
    state = turnOf(state, "p1").state;
    state.units.m1!.facing = 0; // looks east, at the Warrior
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).not.toHaveLength(0);
    expect(eventsOf(turn.events, "reacted")).toEqual([]);
    expect(attackArc(sureContent, turn.acting!.units.p1!.position, state.units.m1!)).not.toBe(
      "front",
    );
  });
});

describe("a Thief on autoplay", () => {
  const behindItsTarget = () => {
    let state = startFight([
      { team: "players", at: [2, -1], spec: preset("thief-daggers") },
      { team: "monsters", at: [0, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    state.units.m1!.facing = 0; // looks east; its back is to the west
    return playTurn(state);
  };

  it("walks behind its target and backstabs", () => {
    const turn = behindItsTarget();
    expect(turn.used).toContain("backstab");
    expect(turn.when("backstab")!.units.p1!.position).toEqual(at(-1, 0));
  });

  it("with 6 action points it coats its blade and stabs twice: a Backstab and its dagger", () => {
    const turn = behindItsTarget();
    expect([...turn.used].sort()).toEqual(["backstab", "poison-blade"]);
    // Two weapon strikes: the Backstab's and a plain one.
    expect(eventsOf(turn.events, "attacked")).toHaveLength(2);
    expect(turn.commands.filter((c) => c.type === "attack")).toHaveLength(1);
    // The blade was coated before the last of them: the target is poisoned.
    expect(turn.state.units.m1!.statuses.map((s) => s.status)).toContain("poison");
  });

  it("coats its blade on the way in, while there is nobody to stab yet", () => {
    let state = startFight([
      { team: "players", at: [-5, 0], spec: preset("thief-daggers") },
      { team: "monsters", at: [4, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    const turn = playTurn(state);
    expect(turn.used).toContain("poison-blade");
    expect(eventsOf(turn.events, "attacked")).toEqual([]);
    expect(between(turn.state, "p1", "m1")).toBeLessThan(between(state, "p1", "m1"));
  });
});

describe("an Acolyte on autoplay", () => {
  const scene = () =>
    turnOf(
      startFight([
        { team: "players", at: [0, 0], spec: preset("acolyte-healer") },
        { team: "players", at: [1, 0], spec: tough },
        { team: "monsters", at: [2, 0], spec: tough },
      ]),
      "p1",
    ).state;

  it("heals a wounded ally, which builds devotion", () => {
    const state = scene();
    state.units.p2!.hp = 20;
    const turn = playTurn(state);
    expect(turn.used).toContain("heal");
    expect(eventsOf(turn.events, "healed")).toMatchObject([{ unit: "p2", source: "p1" }]);
    expect(eventsOf(turn.events, "resourceChanged")[0]).toMatchObject({
      unit: "p1",
      resource: "devotion",
      value: 1,
    });
  });

  it("spends its devotion on a Smite once nobody needs healing", () => {
    const state = scene();
    state.units.p1!.resources.devotion = 3;
    const turn = playTurn(state);
    expect(turn.used).toContain("smite");
    expect(eventsOf(turn.events, "healed")).toEqual([]);
    expect(turn.state.units.p1!.resources.devotion).toBe(0);
  });

  it("blesses a fighter rather than smiting with nothing to spend", () => {
    const turn = playTurn(scene());
    expect(turn.used).toEqual(["blessing"]);
    expect(eventsOf(turn.events, "statusApplied")).toMatchObject([
      { unit: "p2", status: "blessed" },
    ]);
  });
});

describe("a Mage on autoplay", () => {
  it("burns from a distance and keeps away", () => {
    let state = startFight([
      { team: "players", at: [-3, 0], spec: preset("mage-fire") },
      { team: "players", at: [-1, 0], spec: tough },
      { team: "monsters", at: [2, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    const turn = playTurn(state);
    expect(turn.used).toEqual(["firebolt"]);
    expect(eventsOf(turn.events, "terrainChanged")).toMatchObject([{ hex: at(2, 0) }]);
    expect(between(turn.state, "p1", "m1")).toBeGreaterThanOrEqual(3);
  });

  it("casts along a line that catches two enemies", () => {
    let state = startFight([
      { team: "players", at: [-3, 0], spec: preset("mage-fire") },
      { team: "monsters", at: [0, 0], spec: tough },
      { team: "monsters", at: [1, 0], spec: tough },
    ]);
    state = turnOf(state, "p1").state;
    const turn = playTurn(state);
    expect(turn.used).toEqual(["spark-line"]);
    const hurt = new Set(eventsOf(turn.events, "damaged").map((e) => e.unit));
    expect(hurt).toEqual(new Set(["m1", "m2"]));
  });
});

describe("statuses and the ground, for any unit", () => {
  it("does not aim at a hidden enemy: it goes for one it can see", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: monster("rusher") },
      { team: "players", at: [1, 0], spec: tough },
      { team: "players", at: [3, 2], spec: tough },
    ]);
    state = turnOf(state, "m1").state;
    state.units.p1!.statuses.push({
      status: "hidden",
      turnsLeft: 2,
      potency: 1,
      flags: ["hidden"],
    });
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p2" }]);
  });

  it("a taunted unit goes for whoever taunted it, even past an easier target", () => {
    let state = startFight([
      { team: "monsters", at: [0, 0], spec: monster("rusher") },
      { team: "players", at: [1, 0] },
      { team: "players", at: [-3, 0], spec: tough },
    ]);
    state = turnOf(state, "m1").state;
    state.units.p1!.hp = 3;
    state.units.m1!.statuses.push({
      status: "taunted",
      turnsLeft: 1,
      potency: 1,
      source: "p2",
      flags: ["taunt"],
    });
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p2" }]);
  });

  it("does not step on charged ground when another hex will do", () => {
    // The hex straight in front of the target is trapped; the ones beside it are not.
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: monster("rusher") },
      { team: "players", at: [-1, 0], spec: tough },
    ]);
    state = turnOf(state, "m1").state;
    state.arena.terrain["0,0"] = { terrain: "charged-ground", turnsLeft: 2, potency: 1 };
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "statusApplied")).toEqual([]);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
  });

  it("does not end its move in a fire, and leaves one it stands in", () => {
    let state = startFight([
      {
        team: "monsters",
        at: [4, 0],
        spec: monster("kiter", { attack: { range: 4, damage: 6, stat: "dex" } }),
      },
      { team: "players", at: [0, 0], spec: tough },
    ]);
    state = turnOf(state, "m1").state;
    state.arena.terrain["4,0"] = { terrain: "burning-ground", turnsLeft: 3, potency: 4 };
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
    expect(turn.state.arena.terrain["4,0"]).toBeDefined();
    expect(turn.state.units.m1!.position).not.toEqual(at(4, 0));
    expect(
      turn.state.arena.terrain[
        `${turn.state.units.m1!.position.q},${turn.state.units.m1!.position.r}`
      ],
    ).toBeUndefined();
  });
});

describe("monster skills", () => {
  it("a monster with a poisonous bite uses it on a target that is not poisoned yet", () => {
    const biter = monster("rusher", knows({ "venom-bite": 1 }));
    let state = startFight([
      { team: "monsters", at: [0, 0], spec: biter },
      { team: "players", at: [1, 0], spec: tough },
    ]);
    state = turnOf(state, "m1").state;
    expect(playTurn(state).used).toEqual(["venom-bite"]);
  });

  it("a monster raises its bone shield when enemies are upon it, not before", () => {
    const shielded = monster("rusher", { ...knows({ "bone-shield": 1 }), ...stats({ con: 30 }) });
    const far = turnOf(
      startFight(
        [
          { team: "monsters", at: [6, 0], spec: shielded },
          { team: "players", at: [-6, 0], spec: tough },
        ],
        { radius: 6 },
      ),
      "m1",
    ).state;
    expect(playTurn(far).used).toEqual([]);

    // Three archers have it in their sights: a third less damage from each beats one bite.
    const archer = { attack: { range: 5, damage: 6, stat: "dex" } };
    const near = turnOf(
      startFight([
        { team: "monsters", at: [0, 0], spec: shielded },
        { team: "players", at: [4, 0], spec: archer },
        { team: "players", at: [4, -1], spec: archer },
        { team: "players", at: [4, 1], spec: archer },
      ]),
      "m1",
    ).state;
    expect(playTurn(near).used).toEqual(["bone-shield"]);
  });
});
