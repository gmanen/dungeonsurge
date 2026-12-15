/** Shared by the client tests: the real game data and a fight from it. */
import {
  buildHolder,
  companionJobs,
  indexContent,
  loadContent,
  type CharacterBuild,
  type Content,
  type Job,
  type Skill,
} from "@dungeonsurge/content";
import {
  buildUnitSpec,
  createCombat,
  encounterSetup,
  hexEquals,
  partyBuilds,
  type CombatEvent,
  type CombatState,
  type Hex,
  type TeamId,
  type Unit,
} from "@dungeonsurge/core";
import type { Names } from "../src/log.ts";
import { unitPart, type UnitPart } from "../src/rules.ts";
import type { FightChoice } from "../src/setup/model.ts";

export const content: Content = loadContent();

/** The first encounter and the first party in the data: tests should not depend on which they are. */
export function firstChoice(seed = 7): FightChoice {
  const encounter = content.encounters[0];
  const party = content.parties[0];
  if (!encounter || !party) throw new Error("the data has no encounter or no party");
  return { encounter: encounter.id, party: partyBuilds(content, party.id), seed };
}

export function firstFight(seed = 7): { state: CombatState; events: CombatEvent[] } {
  return createCombat(content, encounterSetup(content, firstChoice(seed)));
}

// --- the player's character and its companions (D21) ----------------------------
// Ids come from the data: companion jobs, presets and parties are still being written.

/** The first preset of the player's own kind in the data. */
export function playerPreset(): CharacterBuild {
  const preset = content.presets.find((p) => buildHolder(content, p) === "player");
  if (!preset) throw new Error("the data has no preset for the player's character");
  return preset;
}

/** The first companion preset in the data. */
export function companionPreset(): CharacterBuild {
  const preset = content.presets.find((p) => buildHolder(content, p) === "companion");
  if (!preset) throw new Error("the data has no companion preset");
  return preset;
}

/** The first companion job in the data. */
export function companionJob(): Job {
  const job = companionJobs(content)[0];
  if (!job) throw new Error("the data has no companion job");
  return job;
}

/** The first encounter and the first party that brings at least one companion. */
export function companionChoice(seed = 7): FightChoice {
  const encounter = content.encounters[0];
  const party = content.parties.find((p) => p.companions.length > 0);
  if (!encounter || !party) throw new Error("the data has no party with a companion");
  return { encounter: encounter.id, party: partyBuilds(content, party.id), seed };
}

/** A fight with the player's character, at least one companion and monsters, as it opens. */
export function companionFight(seed = 7): CombatState {
  return createCombat(content, encounterSetup(content, companionChoice(seed))).state;
}

/** The first unit of a fight that is the player's character, a companion or an enemy. */
export function unitOfPart(state: CombatState, part: UnitPart): Unit {
  const unit = Object.values(state.units).find((u) => unitPart(u) === part);
  if (!unit) throw new Error(`the fight has no ${part}`);
  return unit;
}

/**
 * The data plus one more skill, for what the data does not show yet (a
 * condition no skill uses, a second rule for a job that has one). The new
 * skill is `base` with `patch` over it.
 */
export function contentWithSkill(base: Skill, patch: Partial<Skill> & { id: string }): Content {
  return { ...content, skills: [...content.skills, { ...base, ...patch }] };
}

/** An active skill of a job from the data: a rule a companion of that job can learn. */
export function activeSkillOf(job: Job): Skill {
  const skill = content.skills.find((s) => s.job === job.id && s.kind === "active" && !s.innate);
  if (!skill) throw new Error(`${job.name} has no active skill in the data`);
  return skill;
}

/**
 * A small fight set up by hand: preset builds placed where a test wants them,
 * on an open arena. The first one listed has the turn: seeds are tried until
 * the initiative roll says so, and `nth` picks a later such seed, for the same
 * fight with other dice.
 */
export function skirmish(
  units: ReadonlyArray<{ preset: string; team: TeamId; at: Hex }>,
  options: { nth?: number; radius?: number } = {},
): CombatState {
  const presets = indexContent(content).presets;
  const specs = units.map(({ preset, team, at }) => {
    const build = presets.get(preset);
    if (!build) throw new Error(`no preset "${preset}" in the data`);
    return { spec: buildUnitSpec(content, build), team, position: at };
  });
  const first = units[0];
  if (!first) throw new Error("a skirmish needs a unit");
  let wanted = options.nth ?? 0;
  for (let seed = 1; seed < 5000; seed++) {
    const { state } = createCombat(content, {
      seed,
      arenaRadius: options.radius ?? 4,
      blocked: [],
      units: specs,
    });
    const acting = state.turn ? state.units[state.turn.unit] : undefined;
    if (acting && hexEquals(acting.position, first.at) && wanted-- === 0) return state;
  }
  throw new Error("the first unit never got the first turn");
}

/** The unit standing on a hex of a fight made by `skirmish`. */
export function unitOn(state: CombatState, at: Hex): Unit {
  const unit = Object.values(state.units).find((u) => hexEquals(u.position, at));
  if (!unit) throw new Error(`nobody at (${at.q}, ${at.r})`);
  return unit;
}

/** Names that are easy to read in assertions: the id in brackets. */
export const plainNames: Names = {
  unit: (id) => `[${id}]`,
  skill: (id) => `<${id}>`,
  status: (id) => `<${id}>`,
  terrain: (id) => `<${id}>`,
  resource: (id) => id,
  unitAt: () => undefined,
  isUnit: (id) => /^[pm]\d+$/.test(id),
};
