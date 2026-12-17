import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  buildUnitSpec,
  chooseCommand,
  createCombat,
  encounterSetup,
  hexDistance,
  partyBuilds,
  profileOf,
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
  eventsOf,
  spec,
  starterSquad,
  startFight,
  sureContent,
  turnOf,
} from "./helpers.ts";

/** Plays the current unit's whole turn with the AI. `before[i]` is the state `commands[i]` was chosen in. */
function playTurn(state: CombatState, c: Content = sureContent) {
  const unit = state.turn?.unit;
  const commands: Command[] = [];
  const before: CombatState[] = [];
  const events: CombatEvent[] = [];
  for (let i = 0; i < 30 && state.turn?.unit === unit; i++) {
    const command = chooseCommand(c, state);
    before.push(state);
    commands.push(command);
    const step = act(state, command, c);
    events.push(...step.events);
    state = step.state;
    if (command.type === "endTurn") break;
  }
  expect(commands.at(-1)?.type === "endTurn" || state.winner !== null, "the turn never ended").toBe(
    true,
  );
  return { state, commands, before, events };
}

/** The state in which the unit chose to attack or use a skill this turn, if it did. */
const whenActing = (turn: ReturnType<typeof playTurn>): CombatState | undefined =>
  turn.before[turn.commands.findIndex((c) => c.type === "attack" || c.type === "skill")];

const between = (state: CombatState, a: string, b: string): number =>
  hexDistance(state.units[a]!.position, state.units[b]!.position);

/** A copy of the state with some units changed, for "what if this one were wounded". */
function withUnits(
  state: CombatState,
  changes: Record<string, Partial<CombatState["units"][string]>>,
): CombatState {
  const copy = JSON.parse(JSON.stringify(state)) as CombatState;
  for (const [id, change] of Object.entries(changes)) Object.assign(copy.units[id]!, change);
  return copy;
}

/**
 * A monster that plays a profile. It has 3 action points, the price of one
 * basic attack, so that each test below is about one decision; what a unit
 * does with a whole turn of action points is in ai-turn.test.ts.
 */
const monster = (ai: string, extra: Partial<UnitSpec> = {}): Partial<UnitSpec> => ({
  kind: "monster",
  ai,
  actionPoints: 3,
  ...extra,
});
/**
 * No turn of the AI takes more commands than this, whatever the encounter.
 * Every action costs at least one of the 6 action points and may come after
 * a walk, so 12 is as long as a turn could ever get; most take 3 to 6.
 */
const MOST_COMMANDS = 12;
const bow = { range: 4, damage: 6, stat: "dex" };
const tankStats = { ...spec().stats, con: 40 };
/** Slow on its feet: 3 hexes a turn instead of 4. */
const slow = { stats: { ...spec().stats, agi: 0 } };

describe("the AI contract", () => {
  it("ends the turn once its action points are spent, and when the fight is over", () => {
    let state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [1, 0], spec: { stats: tankStats } },
    ]);
    state = turnOf(state, "p1").state;
    const turn = playTurn(state);
    // 6 action points, 3 for each attack: nothing is left to pay for a third.
    expect(eventsOf(turn.events, "attacked")).toHaveLength(2);
    expect(turn.state.winner).toBeNull();
    expect(turn.commands.at(-1)).toEqual({ type: "endTurn" });

    const over = { ...state, winner: "players" as const, turn: null };
    expect(chooseCommand(sureContent, over)).toEqual({ type: "endTurn" });
  });

  it("gives the same command for the same state and leaves the state alone", () => {
    const setup = encounterSetup(content, {
      encounter: "goblin-camp",
      party: starterSquad(),
      seed: 3,
    });
    let state = createCombat(content, setup).state;
    for (let i = 0; i < 40 && state.winner === null; i++) {
      const frozen = JSON.stringify(state);
      const command = chooseCommand(content, state);
      expect(JSON.stringify(state)).toBe(frozen);
      expect(chooseCommand(content, JSON.parse(frozen) as CombatState)).toEqual(command);
      state = act(state, command, content).state;
    }
  });

  it("an unknown profile plays as a rusher instead of failing", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: monster("berserker") },
      { team: "players", at: [0, 0] },
    ]);
    state = turnOf(state, "m1").state;
    expect(profileOf(sureContent, state.units.m1!).id).toBe("rusher");
    expect(eventsOf(playTurn(state).events, "attacked")).toHaveLength(1);
  });

  /**
   * True when a command the engine accepted took the turn forward: it ended
   * the turn (or the fight), or it left the unit with less movement or fewer
   * action points. A skill may give its action points back (a payoff, D28):
   * then it must be on cooldown, so that it cannot be used again this turn.
   */
  function progress(before: CombatState, command: Command, after: CombatState): boolean {
    const unit = before.turn?.unit;
    if (command.type === "endTurn" || after.turn?.unit !== unit || after.round !== before.round) {
      return true;
    }
    if (command.type === "move") return after.turn!.movementLeft < before.turn!.movementLeft;
    if (after.turn!.actionPoints < before.turn!.actionPoints) return true;
    return command.type === "skill" && (after.units[unit!]?.cooldowns[command.skill] ?? 0) > 0;
  }

  describe.each(content.encounters.map((e) => e.id))("in %s", (encounter) => {
    it(
      "with the AI on both sides, its first choice is always legal, every command takes the turn forward and no turn takes more than a few commands",
      { timeout: 60_000 },
      () => {
        for (const party of content.parties) {
          for (let seed = 1; seed <= 2; seed++) {
            let longestTurn = 0;
            let thisTurn = 0;
            // A turn can end without an `endTurn` command: the unit is stunned
            // or downed on its own turn (charged ground, a counter).
            let turnInProgress = "";
            const result = simulateFight(
              content,
              encounterSetup(content, {
                encounter,
                party: partyBuilds(content, party.id),
                seed,
              }),
              {
                choose: (c, state) => {
                  const first = rankCommands(c, state)[0] as Command;
                  const check = applyCommand(c, state, first);
                  const where = `${party.id} seed ${seed} round ${state.round}, ${state.turn?.unit}`;
                  expect(check.ok, `${where}: ${JSON.stringify(first)} was refused`).toBe(true);
                  if (check.ok) {
                    expect(
                      progress(state, first, check.state),
                      `${where}: ${JSON.stringify(first)} got the turn nowhere`,
                    ).toBe(true);
                  }
                  const turn = `${state.round}:${state.turn?.unit}`;
                  if (turn !== turnInProgress) thisTurn = 0;
                  turnInProgress = turn;
                  if (first.type !== "endTurn") thisTurn++;
                  longestTurn = Math.max(longestTurn, thisTurn);
                  return first;
                },
              },
            );
            expect(result.timedOut, `${party.id} seed ${seed} never ended`).toBe(false);
            expect(longestTurn).toBeLessThanOrEqual(MOST_COMMANDS);
          }
        }
      },
    );
  });
});

describe("a rusher", () => {
  it("walks up to the nearest enemy and hits it", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: monster("rusher") },
      { team: "players", at: [0, 0] },
      { team: "players", at: [-4, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(between(turn.state, "m1", "p1")).toBe(1);
  });

  it("finds its way around a wall", () => {
    let state = startFight(
      [
        { team: "monsters", at: [4, 0], spec: monster("rusher") },
        { team: "players", at: [-2, 0], spec: { stats: { ...spec().stats, con: 30 } } },
      ],
      {
        blocked: [
          [2, -3],
          [2, -2],
          [1, -1],
          [1, 0],
          [0, 1],
          [0, 2],
          [-1, 3],
        ],
      },
    );
    const attacks: CombatEvent[] = [];
    for (let i = 0; i < 4 && attacks.length === 0; i++) {
      const turn = playTurn(turnOf(state, "m1").state);
      attacks.push(...eventsOf(turn.events, "attacked"));
      state = turn.state;
    }
    expect(attacks, "the rusher never got around the wall").not.toHaveLength(0);
  });

  it("hits the weaker of two enemies in reach", () => {
    let state = startFight([
      { team: "monsters", at: [0, 0], spec: monster("rusher") },
      { team: "players", at: [1, 0] },
      { team: "players", at: [-1, 0] },
    ]);
    state = withUnits(turnOf(state, "m1").state, { p2: { hp: 5 } });
    expect(eventsOf(playTurn(state).events, "attacked")).toMatchObject([{ target: "p2" }]);
  });
});

describe("a kiter", () => {
  const kiter = monster("kiter", { attack: bow });

  it("shoots from its weapon range instead of walking into melee", () => {
    let state = startFight([
      { team: "monsters", at: [5, 0], spec: kiter },
      { team: "players", at: [-1, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(between(whenActing(turn)!, "m1", "p1")).toBe(4);
    expect(between(turn.state, "m1", "p1")).toBeGreaterThanOrEqual(4);
  });

  it("shoots an enemy next to it and steps away, out of its reach", () => {
    let state = startFight([
      { team: "monsters", at: [0, 0], spec: kiter },
      { team: "players", at: [1, 0], spec: slow },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(eventsOf(turn.events, "moved")).not.toHaveLength(0);
    // The enemy walks 3 hexes and hits the next one: 5 hexes away is safe.
    expect(between(turn.state, "m1", "p1")).toBeGreaterThanOrEqual(5);
  });

  it("shoots anyway when it has nowhere to go", () => {
    // Backed into the east corner of the arena, a wall on each side.
    let state = startFight(
      [
        { team: "monsters", at: [5, 0], spec: kiter },
        { team: "players", at: [4, 0] },
      ],
      {
        blocked: [
          [5, -1],
          [4, 1],
        ],
      },
    );
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(turn.commands.map((c) => c.type)).toEqual(["attack", "endTurn"]);
  });

  it("keeps a slower enemy at a distance round after round, shooting all the while", () => {
    let state = startFight(
      [
        { team: "monsters", at: [3, 0], spec: kiter },
        { team: "players", at: [-3, 0], spec: { ...slow, stats: { ...slow.stats, con: 30 } } },
      ],
      { radius: 6 },
    );
    let shots = 0;
    let caught = 0;
    let turnsNextToEnemy = 0;
    while (state.winner === null && state.round <= 6) {
      const unit = state.turn!.unit;
      const turn = playTurn(state);
      const attacks = eventsOf(turn.events, "attacked").length;
      if (unit === "m1") {
        shots += attacks;
        if (between(turn.state, "m1", "p1") <= 1) turnsNextToEnemy++;
      } else {
        // The chaser has no profile: autoplay makes it a fighter, which runs straight at the kiter.
        if (attacks > 0) caught++;
      }
      state = turn.state;
    }
    expect(shots).toBe(6);
    expect(turnsNextToEnemy).toBe(0);
    // Only the edge of the arena lets the chaser catch up, for a turn once in a while.
    expect(caught).toBeLessThanOrEqual(1);
  });

  it("stands and fights once the fight has dragged on", () => {
    let state = startFight([
      { team: "monsters", at: [0, 0], spec: kiter },
      { team: "players", at: [1, 0] },
    ]);
    state = { ...turnOf(state, "m1").state, round: 13 };
    const turn = playTurn(state);
    expect(turn.commands.map((c) => c.type)).toEqual(["attack", "endTurn"]);
  });
});

describe("an ambusher", () => {
  const ambusher = monster("ambusher");

  it("holds while the enemy stays together and out of its reach", () => {
    let state = startFight([
      { team: "monsters", at: [5, 0], spec: ambusher },
      { team: "players", at: [-4, 0] },
      { team: "players", at: [-4, 1] },
    ]);
    state = turnOf(state, "m1").state;
    expect(playTurn(state).commands).toEqual([{ type: "endTurn" }]);
  });

  it("pounces on a target that comes within reach, from behind", () => {
    let state = startFight([
      { team: "monsters", at: [2, -1], spec: ambusher },
      { team: "players", at: [0, 0] },
      { team: "players", at: [0, 1] },
    ]);
    // p1 looks east; the hex behind it is the one to its west.
    state = withUnits(turnOf(state, "m1").state, { p1: { facing: 0 }, p2: { facing: 0 } });
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toHaveLength(1);
    const target = eventsOf(turn.events, "attacked")[0]!.target;
    const behind: Record<string, Hex> = { p1: at(-1, 0), p2: at(-1, 1) };
    expect(whenActing(turn)!.units.m1!.position).toEqual(behind[target]);
  });

  it("picks the wounded target", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: ambusher },
      { team: "players", at: [0, 0] },
      { team: "players", at: [0, 2] },
    ]);
    state = withUnits(turnOf(state, "m1").state, { p2: { hp: 12 } });
    expect(eventsOf(playTurn(state).events, "attacked")).toMatchObject([{ target: "p2" }]);
  });

  it("goes after a target that wandered off alone", () => {
    // Two enemies together to the west, one alone to the south-west, all 7 hexes away.
    let state = startFight([
      { team: "monsters", at: [5, -2], spec: ambusher },
      { team: "players", at: [-2, -2] },
      { team: "players", at: [-2, -3] },
      { team: "players", at: [-1, 5] },
    ]);
    state = turnOf(state, "m1").state;
    expect(between(state, "m1", "p1")).toBe(between(state, "m1", "p3"));
    const turn = playTurn(state);
    expect(turn.commands[0]?.type).toBe("move");
    expect(between(turn.state, "m1", "p3")).toBeLessThan(between(state, "m1", "p3"));
    expect(between(turn.state, "m1", "p3")).toBeLessThan(between(turn.state, "m1", "p1"));
  });

  it("stops waiting once it is hurt, or after a few rounds", () => {
    let state = startFight([
      { team: "monsters", at: [5, 0], spec: ambusher },
      { team: "players", at: [-4, 0] },
      { team: "players", at: [-4, 1] },
    ]);
    state = turnOf(state, "m1").state;
    const hurt = playTurn(withUnits(state, { m1: { hp: 10 } }));
    expect(between(hurt.state, "m1", "p1")).toBeLessThan(between(state, "m1", "p1"));
    const later = playTurn({ ...state, round: 4 });
    expect(between(later.state, "m1", "p1")).toBeLessThan(between(state, "m1", "p1"));
  });
});

describe("a support", () => {
  // Any skill that restores HP to an ally a few hexes away will do: the AI reads the data, not the id.
  const mend = content.skills.find(
    (s) =>
      s.kind === "active" &&
      s.job !== undefined &&
      s.targeting?.target === "ally" &&
      s.targeting.range >= 3 &&
      "heal" in s.attributes,
  )!;
  const support = monster("support", {
    attack: { range: 3, damage: 4, stat: "int" },
    skills: { [mend.id]: 1 },
    loadout: [mend.id],
  });

  it("heals its most wounded ally", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: support },
      { team: "monsters", at: [2, 0], spec: monster("rusher") },
      { team: "monsters", at: [2, 1], spec: monster("rusher") },
      { team: "players", at: [-3, 0] },
    ]);
    state = withUnits(turnOf(state, "m1").state, { m2: { hp: 20 }, m3: { hp: 8 } });
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "skillUsed")).toMatchObject([
      { unit: "m1", skill: mend.id, target: at(2, 1) },
    ]);
    expect(eventsOf(turn.events, "healed")).toMatchObject([{ unit: "m3", source: "m1" }]);
  });

  it("does not waste a heal on an ally at full health: it attacks instead", () => {
    let state = startFight([
      { team: "monsters", at: [3, 0], spec: support },
      { team: "monsters", at: [1, 0], spec: monster("rusher") },
      { team: "players", at: [-1, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "skillUsed")).toHaveLength(0);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
  });

  it("stays behind its front line", () => {
    let state = startFight([
      { team: "monsters", at: [2, 0], spec: support },
      { team: "monsters", at: [3, 0], spec: monster("rusher") },
      { team: "players", at: [-4, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(between(turn.state, "m1", "p1")).toBeGreaterThan(between(turn.state, "m2", "p1"));
  });

  it("does not hit back from the front: it shoots from behind an ally", () => {
    let state = startFight([
      { team: "monsters", at: [4, 0], spec: support },
      { team: "monsters", at: [1, 0], spec: monster("rusher") },
      { team: "players", at: [0, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
    expect(between(turn.state, "m1", "p1")).toBeGreaterThan(1);
  });

  it("fights on alone once its front line is gone", () => {
    let state = startFight([
      { team: "monsters", at: [5, 0], spec: support },
      { team: "players", at: [-2, 0] },
    ]);
    state = turnOf(state, "m1").state;
    const turn = playTurn(state);
    expect(eventsOf(turn.events, "attacked")).toMatchObject([{ unit: "m1", target: "p1" }]);
  });
});

describe("autoplay for characters", () => {
  it("gives each build a way to play: fighter, skirmisher or healer", () => {
    const helpful = content.skills
      .filter((s) => s.kind === "active" && s.targeting?.target === "ally")
      .slice(0, 2)
      .map((s) => s.id);
    expect(helpful).toHaveLength(2);
    const state = startFight([
      { team: "players", at: [-3, 0] },
      { team: "players", at: [-3, 1], spec: { attack: { range: 5, damage: 5, stat: "dex" } } },
      {
        team: "players",
        at: [-3, 2],
        spec: { skills: Object.fromEntries(helpful.map((id) => [id, 1])), loadout: helpful },
      },
      { team: "monsters", at: [3, 0] },
    ]);
    const profile = (id: string) => profileOf(sureContent, state.units[id]!).id;
    expect([profile("p1"), profile("p2"), profile("p3")]).toEqual([
      "fighter",
      "skirmisher",
      "healer",
    ]);
  });

  it("a fast fighter does not run ahead of a slow one", () => {
    let state = startFight(
      [
        { team: "players", at: [-5, 0], spec: slow },
        { team: "players", at: [-5, 1], spec: { stats: { ...spec().stats, agi: 15 } } },
        { team: "monsters", at: [5, 0], spec: monster("ambusher") },
      ],
      { radius: 5 },
    );
    state = turnOf(state, "p2").state;
    expect(state.units.p2!.movement).toBe(6);
    const turn = playTurn(state);
    expect(between(turn.state, "p1", "p2")).toBeLessThanOrEqual(2);
    // ...but once the slow one has caught up, both keep advancing.
    const next = playTurn(turnOf(turn.state, "p1").state);
    expect(between(next.state, "p1", "m1")).toBeLessThan(between(state, "p1", "m1"));
  });

  it("the fighter goes in first: the bow and the helper stay further back", () => {
    const helpful = content.skills
      .filter((s) => s.kind === "active" && s.targeting?.target === "ally")
      .slice(0, 2)
      .map((s) => s.id);
    let state = startFight([
      { team: "players", at: [-3, 0] },
      { team: "players", at: [-3, 1], spec: { attack: { range: 5, damage: 5, stat: "dex" } } },
      {
        team: "players",
        at: [-3, -1],
        spec: { skills: Object.fromEntries(helpful.map((id) => [id, 1])), loadout: helpful },
      },
      { team: "monsters", at: [5, 0], spec: { stats: tankStats } },
    ]);
    // Two rounds of autoplay for the party, while the enemy stands still.
    while (state.winner === null && state.round <= 2) {
      state =
        state.turn?.unit === "m1" ? act(state, { type: "endTurn" }).state : playTurn(state).state;
    }
    expect(between(state, "p1", "m1")).toBeLessThan(between(state, "p2", "m1"));
    expect(between(state, "p1", "m1")).toBeLessThan(between(state, "p3", "m1"));
    expect(between(state, "p2", "m1")).toBeGreaterThan(1);
  });

  it("the leader of every party in the data uses skills from its loadout", () => {
    const encounter = content.encounters.find((e) => e.id === "goblin-camp")!.id;
    for (const party of content.parties) {
      const used = new Map<string, number>();
      for (let seed = 1; seed <= 5; seed++) {
        const result = simulateFight(
          content,
          encounterSetup(content, { encounter, party: partyBuilds(content, party.id), seed }),
        );
        for (const unit of result.units) {
          if (unit.kind !== "character") continue;
          const uses = Object.values(unit.skillsUsed).reduce((a, b) => a + b, 0);
          used.set(unit.id, (used.get(unit.id) ?? 0) + uses);
        }
      }
      // Companions wait for their triggers (D23): whether those come up is not autoplay's doing.
      partyBuilds(content, party.id).forEach((build, i) => {
        if (build.loadout.length === 0 || buildUnitSpec(content, build).role !== "leader") return;
        expect(
          used.get(`p${i + 1}`),
          `${party.id}: ${build.name} never used a skill`,
        ).toBeGreaterThan(0);
      });
    }
  }, 60_000);
});
