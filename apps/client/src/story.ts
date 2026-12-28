/**
 * How far somebody who signed up at the guild has come: who is in the party
 * now, the player's character first, and where the dungeon's door leads.
 * Kept between visits where the browser allows it.
 */
import {
  CharacterBuildSchema,
  indexContent,
  TownStoreSchema,
  type CharacterBuild,
  type Content,
  type ItemInstance,
  type TownStore,
} from "@dungeonsurge/content";
import {
  broughtHome,
  emptyStore,
  gain,
  isTogether,
  type RunState,
  type RunSummary,
  withoutPacked,
} from "@dungeonsurge/core";
import { keptBuilds } from "./run/keep.ts";
import type { StorageLike } from "./setup/library.ts";

export interface Story {
  party: CharacterBuild[];
  /** The territory behind the door (territories.json). */
  territory: string;
  /** Companions who stay in the city this time (`party` is who goes in). */
  others?: CharacterBuild[];
  /** What was last chosen at the door (difficulties.json). */
  difficulty?: string;
  /** What the player owns in town. */
  store: TownStore;
  /** The party has been behind the door since it leads there. */
  entered?: true;
}

/** Everybody of the story, wherever they are: the player's character first, then who last went along, then the others. */
export const everybody = (story: Story): CharacterBuild[] => [
  ...story.party,
  ...(story.others ?? []),
];

/** The same story with other people going in: `companions` are ids, and everybody else stays. */
export function withCompanions(story: Story, companions: readonly string[]): Story {
  const [me, ...all] = everybody(story);
  const others = all.filter((one) => !companions.includes(one.id));
  const { others: _, ...rest } = story;
  return {
    ...rest,
    party: [...(me ? [me] : []), ...all.filter((one) => companions.includes(one.id))],
    ...(others.length > 0 && { others }),
  };
}

export const STORY_KEY = "dungeonsurge.story.v1";

/** Somebody new, alone, on the day they sign up. */
export const newStory = (content: Content, build: CharacterBuild): Story => ({
  party: [build],
  territory: content.registration.territory,
  store: emptyStore(content),
});

/**
 * What the sign in the city says that leads to the dungeon's door; null when nobody needs it: only
 * newcomers do, until their first run is done, and whoever has yet to see where the door leads now.
 */
export function signFor(content: Content, story: Story): string | null {
  const there = indexContent(content).territories.get(story.territory);
  if (there?.newcomers) return "The dungeon";
  return story.entered ? null : (there?.name ?? null);
}

/** What the people met gave is theirs again; what `before` had in its place is back in hand. */
function withoutGift(
  content: Content,
  me: CharacterBuild,
  meeting: string,
  before: CharacterBuild | undefined,
): CharacterBuild {
  const { items, meetings } = indexContent(content);
  const gift = meetings.get(meeting)?.gift?.item;
  const kept = me.equipment.filter(({ item }) => item !== gift);
  if (kept.length === me.equipment.length) return me;
  const slots = ({ item }: { item: string }): readonly string[] => items.get(item)?.occupies ?? [];
  const taken = new Set(kept.flatMap(slots));
  const back = (before?.equipment ?? []).filter((worn) => !slots(worn).some((s) => taken.has(s)));
  return { ...me, equipment: [...kept, ...back] };
}

/**
 * After a run: everybody as they came out, and the next dungeon once this one's boss is beaten.
 * Newcomers have done it as soon as the boss is beaten, as nothing can be lost there any more.
 * What is in the pack stays in town from then on: when the party walked out, or can lose nothing any more.
 * Until then the first run begins again as it was: alone, with those to be met still to be met.
 */
export function storyAfter(
  content: Content,
  before: Story,
  state: RunState,
  summary: RunSummary,
): Story {
  const here = indexContent(content).territories.get(state.territory);
  const done = summary.complete && (summary.outcome === "extracted" || here?.newcomers === true);
  const party = keptBuilds(state, summary);
  const { entered: _, ...kept } = before;
  // What they took along comes home with them, or is lost with the pack.
  const left = withoutPacked(content, before.store);
  const store =
    done || summary.outcome === "extracted" ? storeAfter(content, left, state, done) : left;
  if (!done && state.meeting && isTogether(state))
    return {
      ...kept,
      party: party
        .slice(0, 1)
        .map((me) => withoutGift(content, me, state.meeting!.id, before.party[0])),
      territory: state.territory,
      store,
      entered: true,
    };
  if (done && here?.next) return { ...kept, party, territory: here.next, store };
  return { ...kept, party, territory: state.territory, store, entered: true };
}

/** The store with what the run brought. A gift of people who are yet to be met again is theirs until then. */
function storeAfter(content: Content, store: TownStore, state: RunState, done: boolean): TownStore {
  const home = broughtHome(state);
  const gift = done ? undefined : indexContent(content).meetings.get(state.meeting?.id ?? "")?.gift;
  return gain(store, { ...home, items: home.items.filter(({ item }) => item !== gift?.item) });
}

/** A build from an older version of the game, without what the game no longer knows. */
function known(content: Content, build: CharacterBuild): CharacterBuild {
  const index = indexContent(content);
  const { special, craft: _, ...rest } = build;
  const craft = index.companions.get(build.id)?.craft;
  return {
    ...rest,
    ...(craft !== undefined && { craft }),
    ...(special !== undefined && index.skills.has(special) && { special }),
    skills: Object.fromEntries(Object.entries(build.skills).filter(([id]) => index.skills.has(id))),
    loadout: build.loadout.filter((id) => index.skills.has(id)),
    equipment: build.equipment.filter((item) => isKnown(content, item)),
  };
}

function isKnown(content: Content, { item, rarity, affixes }: ItemInstance): boolean {
  const index = indexContent(content);
  return (
    index.items.has(item) &&
    index.rarities.has(rarity) &&
    affixes.every((id) => index.affixes.has(id))
  );
}

/** The store of an earlier visit, without what the game no longer knows. Before there was one, everybody had nothing. */
function knownStore(content: Content, raw: unknown): TownStore {
  const parsed = TownStoreSchema.safeParse(raw);
  if (!parsed.success) return emptyStore(content);
  const { materials, supplies } = indexContent(content);
  const only = (counts: Record<string, number>, known: ReadonlyMap<string, unknown>) =>
    Object.fromEntries(Object.entries(counts).filter(([id]) => known.has(id)));
  return {
    ...parsed.data,
    items: parsed.data.items.filter((item) => isKnown(content, item)),
    materials: only(parsed.data.materials, materials),
    supplies: only(parsed.data.supplies, supplies),
  };
}

/**
 * The story of an earlier visit; null without one, or when it cannot be read. One from an older
 * version opens too: what the game no longer knows is left out, and a door that is gone leads to
 * where everybody begins.
 */
export function loadStory(content: Content, storage: StorageLike | null): Story | null {
  try {
    const raw = JSON.parse(storage?.getItem(STORY_KEY) ?? "null") as Partial<Story> | null;
    const party = CharacterBuildSchema.array().min(1).safeParse(raw?.party);
    if (!party.success) return null;
    const there = raw?.territory ?? "";
    const others = CharacterBuildSchema.array().min(1).safeParse(raw?.others);
    const difficulty = indexContent(content).difficulties.get(raw?.difficulty ?? "")?.id;
    return {
      party: party.data.map((build) => known(content, build)),
      territory: indexContent(content).territories.has(there)
        ? there
        : content.registration.territory,
      ...(others.success && { others: others.data.map((build) => known(content, build)) }),
      ...(difficulty !== undefined && { difficulty }),
      store: knownStore(content, raw?.store),
      ...(raw?.entered === true && { entered: true }),
    };
  } catch {
    return null;
  }
}

export function saveStory(storage: StorageLike | null, story: Story): void {
  try {
    storage?.setItem(STORY_KEY, JSON.stringify(story));
  } catch {
    // It lasts until the page closes.
  }
}
