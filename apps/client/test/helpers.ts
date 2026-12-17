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
  monsterUnitSpec,
  partyBuilds,
  type CombatEvent,
  type CombatState,
  type Hex,
  type TeamId,
  type Unit,
  type UnitSpec,
} from "@dungeonsurge/core";
import type { ComboMember } from "../src/comboText.ts";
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
    return { spec: buildUnitSpec(content, build), team, at };
  });
  return fightOf(content, specs, options);
}

/**
 * Like `skirmish`, from units made by hand and with any copy of the data:
 * for fights with skills the data does not have yet.
 */
export function fightOf(
  data: Content,
  units: ReadonlyArray<{ spec: UnitSpec; team: TeamId; at: Hex }>,
  options: { nth?: number; radius?: number } = {},
): CombatState {
  const first = units[0];
  if (!first) throw new Error("a skirmish needs a unit");
  let wanted = options.nth ?? 0;
  for (let seed = 1; seed < 5000; seed++) {
    const { state } = createCombat(data, {
      seed,
      arenaRadius: options.radius ?? 4,
      blocked: [],
      units: units.map(({ spec, team, at }) => ({ spec, team, position: at })),
    });
    const acting = state.turn ? state.units[state.turn.unit] : undefined;
    if (acting && hexEquals(acting.position, first.at) && wanted-- === 0) return state;
  }
  throw new Error("the first unit never got the first turn");
}

// --- setups and payoffs the data does not have yet (D28) --------------------------

/** A copy of the data a test may change, for what the data does not show yet. */
export function contentWith(change: (draft: Content) => void, base: Content = content): Content {
  const draft = structuredClone(base);
  change(draft);
  return draft;
}

/** Ids of what `payoffData` adds to the data. */
export const INVENTED = {
  /** A status nothing in the data applies: "Marked". */
  marked: "test-marked",
  /** The leader's payoff: a strike that hits a Marked enemy harder, gives a point back and uses the mark up. */
  blow: "test-telling-blow",
  /** A companion's setup: marks an enemy that is not marked yet, when the leader can exploit it. */
  mark: "test-mark",
} as const;

/**
 * The data with one setup and one payoff of its own (D28) and no other
 * payoff, made from skills the data has: "Telling Blow" (2 action points: +50% damage against a Marked
 * enemy, 1 point back, the mark used up) and "Mark" (a companion rule: marks
 * an enemy not yet Marked, when the leader has a payoff on it).
 */
export function payoffData(): Content {
  return contentWith((data) => {
    // A clean slate: the invented payoff is the only one, whatever the game's skills pay off on.
    for (const skill of data.skills) delete skill.payoff;
    const strike = data.skills.find(
      (s) =>
        s.kind === "active" &&
        s.targeting?.target === "enemy" &&
        s.targeting.area.shape === "single" &&
        s.effects?.some((e) => e.type === "strike"),
    );
    const job = companionJobs(data)[0];
    if (!strike?.targeting || !job) throw new Error("the data has no strike or no companion job");

    data.statuses.push({
      id: INVENTED.marked,
      name: "Marked",
      color: "#e879f9",
      description: "Open to a telling blow.",
      polarity: "debuff",
    });
    const {
      trigger: _trigger,
      requires: _requires,
      evolves: _evolves,
      innate: _innate,
      ...plain
    } = strike;
    data.skills.push({
      ...plain,
      id: INVENTED.blow,
      name: "Telling Blow",
      description: "A strike that makes the most of an opening.",
      targeting: { target: "enemy", range: 1, area: { shape: "single", size: 0 } },
      cost: { ap: 2 },
      cooldown: 1,
      prerequisites: [],
      attributes: {
        damageMultiplier: { base: 1, perLevel: 0 },
        bonus: { base: 1.5, perLevel: 0 },
        back: { base: 1, perLevel: 0 },
      },
      effects: [{ type: "strike", multiplier: "damageMultiplier" }],
      payoff: {
        on: "target",
        statuses: [INVENTED.marked],
        damage: "bonus",
        refund: "back",
        consumes: true,
      },
    });
    data.skills.push({
      ...plain,
      id: INVENTED.mark,
      name: "Mark",
      job: job.id,
      description: "Points out an opening for the leader.",
      targeting: { target: "enemy", range: 4, area: { shape: "single", size: 0 } },
      cost: { ap: 2 },
      cooldown: 0,
      prerequisites: [],
      attributes: { markTurns: { base: 2, perLevel: 0 } },
      effects: [{ type: "status", status: INVENTED.marked, turns: "markTurns" }],
      trigger: [
        { type: "targetLacksStatus", statuses: [INVENTED.marked] },
        { type: "leaderExploits" },
      ],
    });
  });
}

/** The unit a preset fights as, with one more skill learned and at the end of its loadout. */
export function specWith(data: Content, preset: CharacterBuild, skillId: string): UnitSpec {
  const spec = buildUnitSpec(data, preset);
  return {
    ...spec,
    skills: { ...spec.skills, [skillId]: 1 },
    loadout: [...spec.loadout.filter((id) => id !== skillId), skillId],
  };
}

/**
 * A party for `payoffData`, as combos are read: the player's first preset
 * with Telling Blow in its loadout (unless `blow` is false), and the first
 * companion preset with Mark among its rules.
 */
export function payoffParty(data: Content, options: { blow?: boolean } = {}): ComboMember[] {
  const leader = playerPreset();
  const companion = companionPreset();
  return [
    {
      name: leader.name,
      spec:
        options.blow === false
          ? buildUnitSpec(data, leader)
          : specWith(data, leader, INVENTED.blow),
    },
    { name: companion.name, spec: specWith(data, companion, INVENTED.mark) },
  ];
}

/**
 * A monster to hit: the first one in the data that knows no reaction, so that
 * a strike on it is not blocked or taken by somebody else. Its agility is
 * taken away: the party always acts before it.
 */
export function plainEnemy(data: Content = content): UnitSpec {
  const skills = indexContent(data).skills;
  for (const monster of data.monsters) {
    const spec = monsterUnitSpec(data, monster.id);
    if (Object.keys(spec.skills).every((id) => skills.get(id)?.kind !== "reaction")) {
      return { ...spec, stats: { ...spec.stats, agi: 0 } };
    }
  }
  throw new Error("every monster in the data has a reaction");
}

/** Puts a status on a unit of a fight, as if something had applied it. */
export function afflict(state: CombatState, unitId: string, status: string, turns = 3): void {
  const unit = state.units[unitId];
  if (!unit) throw new Error(`no unit "${unitId}"`);
  unit.statuses.push({ status, turnsLeft: turns, potency: 1 });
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
