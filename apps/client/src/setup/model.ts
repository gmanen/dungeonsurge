/**
 * What the workshop decides: an encounter, the player's own character, its
 * companions and a seed (D21). Pure, so deep links and the screen share one
 * set of rules for defaults and problems.
 */
import {
  buildHolder,
  companionJobs,
  indexContent,
  partyMembers,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { usualDifficulty, validateBuild } from "@dungeonsurge/core";
import type { LinkParams } from "../params.ts";
import { count } from "../text.ts";

/** Whose build a slot takes: the player's own character, or a companion (`buildHolder`). */
export type Holder = "player" | "companion";

export type SlotChoice =
  | { kind: "empty" }
  /** A preset (presets.json) or a companion (companions.json), by id. */
  | { kind: "preset"; id: string }
  /** A build made in the build editor. */
  | { kind: "custom"; build: CharacterBuild };

export interface SetupModel {
  encounter: string;
  /**
   * One entry per place in the party (`rules.party.size`). The first is the
   * player's own character, the leader; the others are its companions.
   */
  slots: SlotChoice[];
  seed: number;
  /** The AI plays the player's character too. */
  auto: boolean;
  /** A dungeon run (M2), or a single fight in the sandbox. */
  kind: SetupKind;
  /** The territory a run goes to (territories.json). */
  territory: string;
  /** How hard a run is (difficulties.json). */
  difficulty: string;
}

/** What the workshop starts: a dungeon run, or one fight of the sandbox. */
export type SetupKind = "run" | "fight";

export const SETUP_KINDS: readonly SetupKind[] = ["run", "fight"];

export const KIND_NAMES: Record<SetupKind, string> = {
  run: "Practice run",
  fight: "Single fight",
};

/** What there is to choose from for each. */
export const KIND_LISTS: Record<SetupKind, string> = {
  run: "Dungeons",
  fight: "Fights",
};

export const KIND_TITLES: Record<SetupKind, string> = {
  run: "One dungeon to explore: what the party sees by its torches, monsters that notice it, chests, camps and supplies. Leave with what you found.",
  fight: "One encounter of your choice, to try a party or a build.",
};

/** Everything needed to start a fight. */
export interface FightChoice {
  encounter: string;
  party: CharacterBuild[];
  seed: number;
}

export const EMPTY: SlotChoice = { kind: "empty" };

/** The slot of the player's own character. */
export const LEADER_SLOT = 0;

/** Whose build goes in a slot: the first is the player's character, the others are companions. */
export const slotHolder = (slot: number): Holder => (slot === LEADER_SLOT ? "player" : "companion");

/** How many companions come along at most: everyone in a party but the player's character. */
export const companionSlots = (content: Content): number =>
  Math.max(0, content.rules.party.size - 1);

/** The name of a slot on screen: "Your character", "Companion 2". */
export const slotTitle = (slot: number): string =>
  slot === LEADER_SLOT ? "Your character" : `Companion ${slot}`;

/** The presets of one kind, in data order: the ones a slot of that kind offers. */
export const presetsFor = (content: Content, holder: Holder): CharacterBuild[] =>
  [...indexContent(content).builds.values()].filter(
    (preset) => buildHolder(content, preset) === holder,
  );

export function randomSeed(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 999_999);
}

/** The slots filled from a party in the data: its leader, then its companions, the rest empty. */
export function partySlots(content: Content, partyId: string): SlotChoice[] | null {
  const party = indexContent(content).parties.get(partyId);
  if (!party) return null;
  return fitSlots(
    content,
    partyMembers(party).map((id) => ({ kind: "preset", id })),
  );
}

/** The same choices, for a party of these characters, the player's own first, and nobody else. */
export const withParty = (
  content: Content,
  model: SetupModel,
  party: readonly CharacterBuild[],
): SetupModel => ({
  ...model,
  slots: fitSlots(
    content,
    party.map((build) => ({ kind: "custom", build })),
  ),
});

function fitSlots(content: Content, slots: SlotChoice[]): SlotChoice[] {
  const size = content.rules.party.size;
  return Array.from({ length: size }, (_, i) => slots[i] ?? EMPTY);
}

/**
 * First encounter, first party, seed 1. Without a party in the data: the first
 * preset of the player's kind, and the first companion presets beside it.
 */
export function defaultModel(content: Content): SetupModel {
  const party = content.parties[0];
  const preset = (build: CharacterBuild | undefined): SlotChoice =>
    build ? { kind: "preset", id: build.id } : EMPTY;
  const slots = party
    ? (partySlots(content, party.id) as SlotChoice[])
    : fitSlots(content, [
        preset(presetsFor(content, "player")[0]),
        ...presetsFor(content, "companion").map(preset),
      ]);
  return {
    encounter: content.encounters[0]?.id ?? "",
    slots,
    seed: 1,
    auto: false,
    kind: "run",
    territory: content.territories[0]?.id ?? "",
    difficulty: usualDifficulty(content).id,
  };
}

/**
 * Applies link parameters on top of a model. `notes` lists what was ignored
 * and why; `start` is true when the link asks for a fight and nothing is wrong.
 */
export function modelFromParams(
  content: Content,
  params: LinkParams,
  base: SetupModel = defaultModel(content),
): { model: SetupModel; notes: string[]; start: boolean } {
  const index = indexContent(content);
  const model: SetupModel = { ...base, slots: [...base.slots] };
  const notes: string[] = [];

  if (params.encounter !== undefined) {
    // A link to an encounter is a single fight of the sandbox.
    model.kind = "fight";
    if (index.encounters.has(params.encounter)) model.encounter = params.encounter;
    else notes.push(`Unknown encounter "${params.encounter}".`);
  }

  if (params.builds !== undefined) {
    model.slots = fitSlots(
      content,
      params.builds.map((id) => {
        if (id === "" || id === "-") return EMPTY;
        if (index.builds.has(id)) return { kind: "preset", id };
        notes.push(`Unknown preset "${id}".`);
        return EMPTY;
      }),
    );
    if (params.builds.length > content.rules.party.size) {
      notes.push(
        `A party is your character and up to ${count(companionSlots(content), "companion")}; the extra builds were dropped.`,
      );
    }
  } else if (params.party !== undefined) {
    const slots = partySlots(content, params.party);
    if (slots) model.slots = slots;
    else notes.push(`Unknown party "${params.party}".`);
  }

  if (params.seed !== undefined) model.seed = params.seed;
  if (params.auto !== undefined) model.auto = params.auto;

  const start =
    params.encounter !== undefined &&
    notes.length === 0 &&
    setupProblems(content, model).length === 0;
  return { model, notes, start };
}

export function slotBuild(content: Content, slot: SlotChoice): CharacterBuild | null {
  if (slot.kind === "custom") return slot.build;
  if (slot.kind === "preset") return indexContent(content).builds.get(slot.id) ?? null;
  return null;
}

/** The builds that will fight, the player's character first, without the empty slots. */
export function partyOf(content: Content, model: SetupModel): CharacterBuild[] {
  return model.slots.flatMap((slot) => slotBuild(content, slot) ?? []);
}

/** The party in the data whose members are exactly the chosen slots, if any. */
export function matchingParty(content: Content, model: SetupModel): string | null {
  const chosen = JSON.stringify(model.slots);
  const match = content.parties.find(
    (party) => JSON.stringify(partySlots(content, party.id)) === chosen,
  );
  return match?.id ?? null;
}

/** Problems with one slot's build, from the rules core. */
export function slotProblems(content: Content, slot: SlotChoice): string[] {
  if (slot.kind === "preset" && !indexContent(content).builds.has(slot.id)) {
    return [`Unknown preset "${slot.id}".`];
  }
  const build = slotBuild(content, slot);
  return build ? buildProblems(content, build) : [];
}

/** What the rules core has against a build, in sentences. */
export function buildProblems(content: Content, build: CharacterBuild): string[] {
  try {
    return validateBuild(content, build);
  } catch (error) {
    return [`This build could not be checked: ${error instanceof Error ? error.message : error}`];
  }
}

/**
 * Why the build in a slot is of the wrong kind for it: a companion where the
 * player's character goes, or the other way round. Null when it fits, and for
 * an empty slot.
 */
export function kindProblem(content: Content, slot: number, choice: SlotChoice): string | null {
  const build = slotBuild(content, choice);
  if (!build) return null;
  const holder = buildHolder(content, build);
  if (holder === slotHolder(slot)) return null;
  if (holder === "companion") {
    const job = indexContent(content).jobs.get(build.jobs[0] ?? "");
    const what = job ? `a companion (${job.name})` : "a companion";
    return `${build.name} is ${what}, played by the AI: your character needs a build of its own.`;
  }
  const jobs = companionJobs(content).map((job) => job.name);
  const which = jobs.length > 0 ? ` (${jobs.join(", ")})` : "";
  return `${build.name} is not a companion: a companion slot takes a build with a companion job${which}.`;
}

/** Everything that stops the fight from starting, in words for the player. */
export function setupProblems(content: Content, model: SetupModel): string[] {
  const problems: string[] = [];
  const index = indexContent(content);
  const run = model.kind === "run";
  // A run's fights come from its rooms: the sandbox's encounter does not matter then.
  const encounter = run ? undefined : index.encounters.get(model.encounter);
  if (run && !index.territories.has(model.territory)) problems.push("Pick a territory.");
  if (run && !index.difficulties.has(model.difficulty)) problems.push("Pick a difficulty.");
  if (!run && !encounter) problems.push("Pick an encounter.");

  if (!slotBuild(content, model.slots[LEADER_SLOT] ?? EMPTY)) {
    problems.push("Choose your character: companions do not fight without the one you play.");
  }
  model.slots.forEach((choice, slot) => {
    const problem = kindProblem(content, slot, choice);
    if (problem) problems.push(problem);
  });

  const party = partyOf(content, model);
  if (encounter && party.length > encounter.playerStarts.length) {
    const room = Math.max(0, encounter.playerStarts.length - 1);
    const chosen = model.slots.filter(
      (choice, slot) => slot !== LEADER_SLOT && slotBuild(content, choice) !== null,
    ).length;
    problems.push(
      `${encounter.name} has room for your character and ${count(room, "companion")}; you chose ${count(chosen, "companion")}.`,
    );
  }
  for (const slot of model.slots) problems.push(...slotProblems(content, slot));
  return problems;
}

/** Lowest, highest and mean level of some builds; null when there are none. */
export function partyLevel(
  builds: readonly CharacterBuild[],
): { min: number; max: number; average: number } | null {
  if (builds.length === 0) return null;
  const levels = builds.map((build) => build.level);
  return {
    min: Math.min(...levels),
    max: Math.max(...levels),
    average: levels.reduce((sum, level) => sum + level, 0) / levels.length,
  };
}

/** "level 12", or "levels 12 to 20" for a mixed party. */
export function levelText(levels: { min: number; max: number }): string {
  return levels.min === levels.max
    ? `level ${levels.min}`
    : `levels ${levels.min} to ${levels.max}`;
}

/**
 * How many levels a party may be from an encounter's recommended level before
 * the workshop says so. A hint for the player, not a rule: nothing is blocked.
 */
export const LEVEL_GAP_WARNING = 4;

/** What the party goes up against and the level it is tuned for: the territory of a run, or the encounter. */
export function tunedFor(
  content: Content,
  model: SetupModel,
): { name: string; level: number | undefined } | null {
  const index = indexContent(content);
  const target =
    model.kind === "run"
      ? index.territories.get(model.territory)
      : index.encounters.get(model.encounter);
  if (!target) return null;
  return {
    name: target.name,
    level: "level" in target ? target.level : target.recommendedLevel,
  };
}

/**
 * A sentence when the party is far from the level the encounter (or territory) is tuned for; null otherwise, and for
 * a run that fits itself to the party.
 */
export function levelWarning(content: Content, model: SetupModel): string | null {
  if (model.kind === "run" && !indexContent(content).territories.get(model.territory)?.newcomers)
    return null;
  const target = tunedFor(content, model);
  const levels = partyLevel(partyOf(content, model));
  const tuned = target?.level;
  if (!target || !levels || tuned === undefined) return null;
  const gap = levels.average - tuned;
  if (Math.abs(gap) < LEVEL_GAP_WARNING) return null;
  const party = levelText(levels);
  const what = model.kind === "run" ? "run" : "fight";
  return gap < 0
    ? `The party is ${party}; ${target.name} is tuned for level ${tuned}. Expect a very hard ${what}.`
    : `The party is ${party}; ${target.name} is tuned for level ${tuned}. Expect an easy ${what}.`;
}

export function fightChoice(content: Content, model: SetupModel): FightChoice {
  return { encounter: model.encounter, party: partyOf(content, model), seed: model.seed };
}

/**
 * The deep link for a model, or null when it cannot be linked (a custom build
 * only exists in this page).
 */
export function paramsFromModel(content: Content, model: SetupModel): LinkParams | null {
  if (model.slots.some((slot) => slot.kind === "custom")) return null;
  const params: LinkParams = { encounter: model.encounter, seed: model.seed };
  const party = matchingParty(content, model);
  if (party !== null) params.party = party;
  else params.builds = model.slots.map((slot) => (slot.kind === "preset" ? slot.id : "-"));
  if (model.auto) params.auto = true;
  return params;
}

/** Everything needed to start a run (M2): the territory, the party in order (the leader first), the seed. */
export interface RunChoice {
  territory: string;
  party: CharacterBuild[];
  seed: number;
  difficulty: string;
}

export function runChoice(content: Content, model: SetupModel): RunChoice {
  const { territory, seed, difficulty } = model;
  return { territory, party: partyOf(content, model), seed, difficulty };
}
