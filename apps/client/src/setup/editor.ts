/**
 * What the build editor works out besides drawing: the fight-ready result of
 * a build, the item being picked for a slot, and where an edited build goes
 * (back to its preset, or into the library). Pure, and without a rule of its
 * own: legality and numbers come from the rules core (`character/edit.ts`,
 * `buildUnitSpec`).
 */
import {
  buildHolder,
  companionJobs,
  indexContent,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import {
  affixOptions,
  buildUnitSpec,
  emptyBuild,
  fightLoadout,
  itemOptions,
  validateBuild,
  type BuildEdit,
  type UnitSpec,
} from "@dungeonsurge/core";
import { freshBuildId, type BuildLibrary } from "./library.ts";
import { buildProblems, type Holder, type SlotChoice } from "./model.ts";

/** The unit a build fights as (null when it is too broken to derive one), and what is wrong with it. */
export interface BuildResult {
  spec: UnitSpec | null;
  /** From `validateBuild`: empty when the build is legal. */
  problems: string[];
}

export function buildResult(content: Content, build: CharacterBuild): BuildResult {
  let spec: UnitSpec | null = null;
  try {
    spec = buildUnitSpec(content, build);
  } catch {
    // Its problems say why.
  }
  return { spec, problems: buildProblems(content, build) };
}

/**
 * A new character to edit: its first job, no points spent, no gear. Without
 * `job` it is the player's own character, at the starting job; with a
 * companion job id it is a companion of that job (D22).
 */
export function blankBuild(content: Content, level = 1, job?: string): CharacterBuild {
  const name =
    job === undefined
      ? "New adventurer"
      : `New ${indexContent(content).jobs.get(job)?.name ?? "companion"}`;
  return emptyBuild(content, {
    id: "new-build",
    name,
    level: Math.max(1, level),
    ...(job === undefined ? {} : { job }),
  });
}

/**
 * The new build a slot of one kind starts from: the player's character at the
 * starting job, a companion at the first companion job in the data. Null when
 * the data has no job of that kind.
 */
export function blankFor(content: Content, holder: Holder, level = 1): CharacterBuild | null {
  if (holder === "player") return blankBuild(content, level);
  const job = companionJobs(content)[0];
  return job ? blankBuild(content, level, job.id) : null;
}

// --- the order of the loadout ---------------------------------------------------

/**
 * The skills of a build in the order its editor lists them. The player's
 * character: its loadout, on the keys 1 to 5. A companion: every active skill
 * it has learned, in the order it fights with (`fightLoadout`, D30): the ones
 * its loadout puts first, then the rest as the data lists them.
 */
export function skillOrder(content: Content, build: CharacterBuild): string[] {
  return buildHolder(content, build) === "companion"
    ? fightLoadout(content, build)
    : [...build.loadout];
}

/**
 * Moves a skill one place up (`-1`) or down (`+1`) in `skillOrder`: which key
 * it is on for the player's character, and which of two skills that suit the
 * same moment a companion uses. The whole order is written to the loadout, so
 * that a skill it had never listed keeps its new place (D30). The rules core
 * has no edit for this: the reordered build is plain data, and `validateBuild`
 * has the last word.
 */
export function withLoadoutMove(
  content: Content,
  build: CharacterBuild,
  skillId: string,
  by: -1 | 1,
): BuildEdit {
  const name = indexContent(content).skills.get(skillId)?.name ?? `"${skillId}"`;
  const companion = buildHolder(content, build) === "companion";
  const loadout = skillOrder(content, build);
  const from = loadout.indexOf(skillId);
  if (from < 0) {
    return {
      ok: false,
      error: companion
        ? `${name} is not one of ${build.name}'s skills.`
        : `${name} is not in the loadout.`,
    };
  }
  const to = from + by;
  if (to < 0) return { ok: false, error: `${name} is already first.` };
  if (to >= loadout.length) return { ok: false, error: `${name} is already last.` };

  loadout[from] = loadout[to] as string;
  loadout[to] = skillId;
  const moved: CharacterBuild = { ...build, loadout };
  // Only what the move itself breaks counts: a build that was already illegal can still be sorted.
  const before = validateBuild(content, build);
  const broken = validateBuild(content, moved).find((problem) => !before.includes(problem));
  return broken === undefined ? { ok: true, build: moved } : { ok: false, error: broken };
}

// --- picking an item ---------------------------------------------------------

/** The item being put together in the picker of a slot. */
export interface ItemDraft {
  item: string;
  rarity: string;
  affixes: string[];
}

/**
 * The draft with as many affixes as its rarity carries, each one from
 * `affixOptions` and none twice: what the affix pickers start from. When too
 * few affixes fit the item it stays short, and `withItem` says why.
 */
export function fitDraft(content: Content, draft: ItemDraft): ItemDraft {
  const options = affixOptions(content, draft.item).map((affix) => affix.id);
  const wanted = indexContent(content).rarities.get(draft.rarity)?.affixCount ?? 0;
  const affixes: string[] = [];
  for (const id of [...draft.affixes, ...options]) {
    if (affixes.length >= wanted) break;
    if (options.includes(id) && !affixes.includes(id)) affixes.push(id);
  }
  return { ...draft, affixes };
}

/** The picker's first proposal for a slot: the item already there, or the slot's first item base at the lowest rarity. */
export function draftFor(
  content: Content,
  slotId: string,
  current?: ItemInstance,
): ItemDraft | null {
  if (current) return { item: current.item, rarity: current.rarity, affixes: [...current.affixes] };
  const item = itemOptions(content, slotId)[0];
  const rarity = content.rarities[0];
  if (!item || !rarity) return null;
  return fitDraft(content, { item: item.id, rarity: rarity.id, affixes: [] });
}

/** The draft with the affix at `position` changed. Picking one that is already on the item swaps the two. */
export function withDraftAffix(draft: ItemDraft, position: number, affixId: string): ItemDraft {
  const affixes = [...draft.affixes];
  const other = affixes.indexOf(affixId);
  const previous = affixes[position];
  if (other >= 0 && other !== position && previous !== undefined) affixes[other] = previous;
  affixes[position] = affixId;
  return { ...draft, affixes };
}

// --- where an edited build goes ----------------------------------------------

const canonical = (build: CharacterBuild): string =>
  JSON.stringify({
    id: build.id,
    name: build.name,
    level: build.level,
    jobs: build.jobs,
    skills: Object.entries(build.skills).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    loadout: build.loadout,
    equipment: build.equipment.map((i) => [i.item, i.rarity, i.affixes]),
  });

/** True when two builds are the same character: same id, name, level, jobs, points, loadout and gear. */
export const sameBuild = (a: CharacterBuild, b: CharacterBuild): boolean =>
  canonical(a) === canonical(b);

/**
 * The party slot for a build coming out of the editor. An untouched preset
 * stays that preset. Anything else is a custom build: it keeps its id when it
 * is already in the library and gets a new one otherwise, and is saved there.
 */
export function slotForBuild(
  content: Content,
  library: BuildLibrary,
  build: CharacterBuild,
): SlotChoice {
  const preset = indexContent(content).presets.get(build.id);
  if (preset && sameBuild(preset, build)) return { kind: "preset", id: preset.id };

  // A preset's one-line pitch no longer describes a build that was changed.
  const { description: _dropped, ...rest } = build;
  const saved: CharacterBuild = {
    ...rest,
    id: library.get(build.id) ? build.id : freshBuildId(content, library),
  };
  library.save(saved);
  return { kind: "custom", build: saved };
}
