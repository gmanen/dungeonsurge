/**
 * What the setup screen decides: an encounter, a build per party slot and a
 * seed. Pure, so deep links and the screen share one set of rules for
 * defaults and problems.
 */
import {
  indexContent,
  partyMembers,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import { validateBuild } from "@dungeonsurge/core";
import type { LinkParams } from "../params.ts";

export type SlotChoice =
  | { kind: "empty" }
  /** A preset from presets.json, by id. */
  | { kind: "preset"; id: string }
  /** A build made in the build editor. */
  | { kind: "custom"; build: CharacterBuild };

export interface SetupModel {
  encounter: string;
  /** One entry per party slot (`rules.party.size`). */
  slots: SlotChoice[];
  seed: number;
  auto: boolean;
  speed: number;
}

/** Everything needed to start a fight. */
export interface FightChoice {
  encounter: string;
  party: CharacterBuild[];
  seed: number;
}

export const EMPTY: SlotChoice = { kind: "empty" };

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

function fitSlots(content: Content, slots: SlotChoice[]): SlotChoice[] {
  const size = content.rules.party.size;
  return Array.from({ length: size }, (_, i) => slots[i] ?? EMPTY);
}

/** First encounter, first party (or the first presets when there is no party), seed 1. */
export function defaultModel(content: Content): SetupModel {
  const party = content.parties[0];
  const slots = party
    ? (partySlots(content, party.id) as SlotChoice[])
    : fitSlots(
        content,
        content.presets.map((p) => ({ kind: "preset", id: p.id })),
      );
  return { encounter: content.encounters[0]?.id ?? "", slots, seed: 1, auto: false, speed: 1 };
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
    if (index.encounters.has(params.encounter)) model.encounter = params.encounter;
    else notes.push(`Unknown encounter "${params.encounter}".`);
  }

  if (params.builds !== undefined) {
    model.slots = fitSlots(
      content,
      params.builds.map((id) => {
        if (id === "" || id === "-") return EMPTY;
        if (index.presets.has(id)) return { kind: "preset", id };
        notes.push(`Unknown preset "${id}".`);
        return EMPTY;
      }),
    );
    if (params.builds.length > content.rules.party.size) {
      notes.push(`A party has ${content.rules.party.size} slots; the extra builds were dropped.`);
    }
  } else if (params.party !== undefined) {
    const slots = partySlots(content, params.party);
    if (slots) model.slots = slots;
    else notes.push(`Unknown party "${params.party}".`);
  }

  if (params.seed !== undefined) model.seed = params.seed;
  if (params.auto !== undefined) model.auto = params.auto;
  if (params.speed !== undefined) model.speed = params.speed;

  const start =
    params.encounter !== undefined &&
    notes.length === 0 &&
    setupProblems(content, model).length === 0;
  return { model, notes, start };
}

export function slotBuild(content: Content, slot: SlotChoice): CharacterBuild | null {
  if (slot.kind === "custom") return slot.build;
  if (slot.kind === "preset") return indexContent(content).presets.get(slot.id) ?? null;
  return null;
}

/** The builds that will fight, in slot order, without the empty slots. */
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
  if (slot.kind === "preset" && !indexContent(content).presets.has(slot.id)) {
    return [`Unknown preset "${slot.id}".`];
  }
  const build = slotBuild(content, slot);
  if (!build) return [];
  try {
    return validateBuild(content, build);
  } catch (error) {
    return [`This build could not be checked: ${error instanceof Error ? error.message : error}`];
  }
}

/** Everything that stops the fight from starting, in words for the player. */
export function setupProblems(content: Content, model: SetupModel): string[] {
  const problems: string[] = [];
  const encounter = indexContent(content).encounters.get(model.encounter);
  if (!encounter) problems.push("Pick an encounter.");

  const party = partyOf(content, model);
  if (party.length === 0) problems.push("Pick at least one character.");
  if (encounter && party.length > encounter.playerStarts.length) {
    problems.push(
      `${encounter.name} has room for ${encounter.playerStarts.length} characters; the party has ${party.length}.`,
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
 * the setup screen says so. A hint for the player, not a rule: nothing is blocked.
 */
export const LEVEL_GAP_WARNING = 4;

/** A sentence when the party is far from the level the encounter is tuned for; null otherwise. */
export function levelWarning(content: Content, model: SetupModel): string | null {
  const encounter = indexContent(content).encounters.get(model.encounter);
  const levels = partyLevel(partyOf(content, model));
  const tuned = encounter?.recommendedLevel;
  if (!encounter || !levels || tuned === undefined) return null;
  const gap = levels.average - tuned;
  if (Math.abs(gap) < LEVEL_GAP_WARNING) return null;
  const party = levelText(levels);
  return gap < 0
    ? `The party is ${party}; ${encounter.name} is tuned for level ${tuned}. Expect a very hard fight.`
    : `The party is ${party}; ${encounter.name} is tuned for level ${tuned}. Expect an easy fight.`;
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
  if (model.speed !== 1) params.speed = model.speed;
  return params;
}
