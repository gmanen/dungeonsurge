import { describe, expect, it } from "vitest";
import {
  applyCommand,
  chooseCommand,
  createCombat,
  createRng,
  encounterSetup,
  hexKey,
  inArena,
  isBlocked,
  livingUnits,
  partyBuilds,
  resourceMax,
  skillTargets,
  type CombatSetup,
  type CombatState,
  type Command,
} from "../src/index.ts";
import { content } from "./helpers.ts";

/**
 * Fights where every unit uses its skills at random: any usable skill on any
 * hex `skillTargets` offers, otherwise what the baseline AI would do. They
 * check that nothing a skill does can break the fight.
 */
function playAtRandom(
  setup: CombatSetup,
  seed: number,
): { state: CombatState; skills: Set<string> } {
  const dice = createRng(seed);
  const used = new Set<string>();
  let state = createCombat(content, setup).state;

  for (let step = 0; step < 5000 && state.winner === null && state.round <= 100; step++) {
    const unit = state.units[state.turn!.unit]!;
    const options = unit.loadout.flatMap((skill) =>
      skillTargets(content, state, skill).map((target): Command => ({
        type: "skill",
        skill,
        target,
      })),
    );
    const command =
      options.length > 0 && dice.chance(0.7) ? dice.pick(options) : chooseCommand(content, state);

    const result = applyCommand(content, state, command);
    if (!result.ok) throw new Error(`${JSON.stringify(command)} was refused: ${result.error}`);
    if (command.type === "skill") used.add(command.skill);
    state = result.state;
    checkState(state);
  }
  return { state, skills: used };
}

function checkState(state: CombatState): void {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  const standing = livingUnits(state);
  expect(new Set(standing.map((u) => hexKey(u.position))).size).toBe(standing.length);
  for (const unit of Object.values(state.units)) {
    expect(unit.hp).toBeGreaterThanOrEqual(0);
    expect(unit.hp).toBeLessThanOrEqual(unit.maxHp);
    expect(unit.downed).toBe(unit.hp === 0);
    expect(unit.mana).toBeGreaterThanOrEqual(0);
    expect(unit.mana).toBeLessThanOrEqual(unit.maxMana);
    for (const [resource, value] of Object.entries(unit.resources)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(resourceMax(content, unit, resource));
    }
    if (unit.downed) continue;
    expect(inArena(state, unit.position) && !isBlocked(state, unit.position)).toBe(true);
    for (const status of unit.statuses) expect(status.turnsLeft).toBeGreaterThan(0);
  }
  if (state.turn && state.winner === null) {
    expect(state.units[state.turn.unit]?.downed).toBe(false);
    expect(state.turn.movementLeft).toBeGreaterThanOrEqual(0);
    expect(state.turn.actionsLeft).toBeGreaterThanOrEqual(0);
  }
}

describe("fights with skills used at random", () => {
  const starter = partyBuilds(content, "starter");
  /** Every encounter, with each monster also given the two elite skills. */
  const setups = content.encounters.map((encounter) => {
    const setup = encounterSetup(content, { encounter: encounter.id, party: starter, seed: 1 });
    for (const { spec } of setup.units) {
      if (spec.kind !== "monster") continue;
      for (const skill of ["venom-bite", "bone-shield"]) {
        spec.skills[skill] = 1;
        spec.loadout.push(skill);
      }
    }
    return setup;
  });

  it("stay legal and consistent, and come to an end", () => {
    const used = new Set<string>();
    for (const setup of setups) {
      for (let seed = 1; seed <= 12; seed++) {
        const { state, skills } = playAtRandom({ ...setup, seed }, seed);
        expect(state.winner, `seed ${seed} never ended`).not.toBeNull();
        for (const skill of skills) used.add(skill);
      }
    }
    // The fights really did exercise the skills: most of those brought were used.
    const brought = new Set(setups.flatMap((s) => s.units.flatMap((u) => u.spec.loadout)));
    expect(used.size).toBeGreaterThan(brought.size * 0.75);
  }, 120_000);

  it("replay exactly from the same seed", () => {
    const run = (seed: number) => playAtRandom({ ...setups[1]!, seed: 3 }, seed).state;
    expect(run(5)).toEqual(run(5));
  });
});
