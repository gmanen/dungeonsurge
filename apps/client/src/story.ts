/**
 * How far somebody who signed up at the guild has come: who is in the party
 * now, the player's character first, and where the dungeon's door leads.
 * Kept between visits where the browser allows it.
 */
import {
  CharacterBuildSchema,
  QuestLogSchema,
  indexContent,
  TownStoreSchema,
  type CharacterBuild,
  type Content,
  type ItemInstance,
  type Quest,
  type QuestLog,
  type TownStore,
} from "@dungeonsurge/content";
import {
  broughtHome,
  emptyStore,
  gain,
  isTogether,
  jobsFor,
  newQuests,
  pinBoards,
  questsAfter,
  questsFor,
  questWords,
  type RunState,
  type RunSummary,
  withJobQuests,
  wieldProblem,
  withItem,
  withoutPacked,
} from "@dungeonsurge/core";
import { questLine } from "./quests/lines.ts";
import { keptBuilds } from "./run/keep.ts";
import type { StorageLike } from "./setup/library.ts";
import type { TownSign } from "./town/screen.ts";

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
  /** What hangs on the guilds' boards, and what is taken. */
  quests: QuestLog;
  /** What the guild has handed the player's character since they signed up (item ids of registration.json). */
  issued?: string[];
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

/** Somebody new, alone, on the day they sign up. The notices on the boards are drawn from `seed`. */
export const newStory = (content: Content, build: CharacterBuild, seed: number): Story => ({
  party: [build],
  territory: content.registration.territory,
  store: emptyStore(content),
  issued: content.registration.equipment.map(({ item }) => item),
  quests: newQuests(content, seed, {
    territory: content.registration.territory,
    level: build.level,
  }),
});

/** The story, with the quest for a new job on its board once the player's character is ready for one. */
export const withCalling = (content: Content, story: Story): Story => ({
  ...story,
  quests: withJobQuests(content, story.quests, story.party[0]!, story.territory),
});

/** The quest for a new job that waits on a board. */
export const callingOf = (content: Content, { quests, party }: Story): Quest | undefined =>
  Object.values(quests.boards)
    .flat()
    .find((q) => jobsFor(content, party[0]!, q.template).length > 0);

/**
 * Where the sign in the city leads: a newcomer to the first quest, then through the dungeon's door until
 * the first run is done; whoever has done what a guild asked for, back to its board; whoever can learn a
 * new job, to the quest for it; and once to the door when it leads somewhere new. Null when nobody needs it.
 */
export function signFor(content: Content, story: Story): TownSign | null {
  const { boards, taken, begun } = story.quests;
  const guildOf = (quest: Quest) => questWords(content, quest)?.guild;
  const done = taken.find((q) => questLine(content, q, { store: story.store })?.done);
  const handsIn = done && guildOf(done);
  if (handsIn) return { text: "Hand in your quest", board: handsIn };
  const calling = callingOf(content, story);
  const calls = calling && guildOf(calling);
  if (calls) return { text: "A new job", board: calls };
  const first = begun ? undefined : Object.values(boards).flat()[0];
  const asks = first && guildOf(first);
  if (asks && !story.entered) return { text: "Quest board", board: asks };
  const there = indexContent(content).territories.get(story.territory);
  if (there?.newcomers) return { text: "The dungeon" };
  return story.entered || !there ? null : { text: there.name };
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
  const territory = done && here?.next ? here.next : state.territory;
  const quests = pinBoards(content, questsAfter(content, before.quests, state), {
    territory,
    level: party[0]?.level ?? 1,
  });
  if (!done && state.meeting && isTogether(state))
    return {
      ...kept,
      party: party
        .slice(0, 1)
        .map((me) => withoutGift(content, me, state.meeting!.id, before.party[0])),
      territory,
      store,
      quests,
      entered: true,
    };
  return withCalling(content, {
    ...kept,
    party,
    territory,
    store,
    quests,
    ...(territory === state.territory && { entered: true }),
  });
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
 * From before jobs said who fights with what (D45): a weapon that none of somebody's jobs allows waits in the
 * store, or they could not go into the dungeon any more. Nobody is left with bare hands for it: they take one
 * from the store that goes with the rest of what they wear, or the one they once began with.
 */
function fitWeapons(
  content: Content,
  build: CharacterBuild,
  store: TownStore,
): { build: CharacterBuild; store: TownStore } {
  const { items, companions } = indexContent(content);
  const unfit = ({ item }: ItemInstance): boolean => {
    const base = items.get(item);
    return base !== undefined && wieldProblem(content, build, base) !== null;
  };
  const aside = build.equipment.filter(unfit);
  if (aside.length === 0) return { build, store };
  const rest = { ...build, equipment: build.equipment.filter((worn) => !unfit(worn)) };
  const all = { ...store, items: [...store.items, ...aside] };
  const { equipment: first } = companions.get(build.id) ?? content.registration;
  for (const one of [...store.items, ...first]) {
    if (!items.get(one.item)?.attack) continue;
    const edit = withItem(content, rest, one);
    if (!edit.ok || !rest.equipment.every((worn) => edit.build.equipment.includes(worn))) continue;
    return {
      build: edit.build,
      store: { ...all, items: all.items.filter((item) => item !== one) },
    };
  }
  return { build: rest, store: all };
}

/**
 * What the guild hands out at its desk by now and did not yet when somebody signed up waits in their store.
 * In a story that does not say what they were given, it is whatever they own nothing like.
 */
function handOut(
  content: Content,
  me: CharacterBuild,
  store: TownStore,
  issued: readonly string[] | undefined,
): TownStore {
  const { items } = indexContent(content);
  const place = ({ item }: ItemInstance) => items.get(item)?.occupies.join() ?? item;
  const owned = new Set([...me.equipment, ...store.items].map(place));
  const due = content.registration.equipment.filter((one) =>
    issued ? !issued.includes(one.item) : !owned.has(place(one)),
  );
  return due.length > 0 ? gain(store, { items: due }) : store;
}

/** The quests of an earlier visit, without those the game no longer knows. */
function knownQuests(content: Content, raw: unknown, territory: string, level: number): QuestLog {
  const parsed = QuestLogSchema.safeParse(raw);
  if (!parsed.success) return questsFor(content, FIRST_BOARDS, { territory, level });
  const known = (all: readonly Quest[]) => all.filter((q) => questWords(content, q) !== null);
  const { boards, taken, ...rest } = parsed.data;
  return {
    ...rest,
    taken: known(taken),
    boards: Object.fromEntries(Object.entries(boards).map(([guild, all]) => [guild, known(all)])),
  };
}
/** What the boards are drawn from for a story that is older than they are. */
const FIRST_BOARDS = 1;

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
    const territory = indexContent(content).territories.has(there)
      ? there
      : content.registration.territory;
    const others = CharacterBuildSchema.array().min(1).safeParse(raw?.others);
    const difficulty = indexContent(content).difficulties.get(raw?.difficulty ?? "")?.id;
    let store = knownStore(content, raw?.store);
    const whole = (old: CharacterBuild): CharacterBuild => {
      const fit = fitWeapons(content, known(content, old), store);
      store = fit.store;
      return fit.build;
    };
    const goes = party.data.map(whole);
    const stay = others.success ? others.data.map(whole) : null;
    const issued = Array.isArray(raw?.issued) ? raw.issued : undefined;
    store = handOut(content, goes[0]!, store, issued);
    return withCalling(content, {
      party: goes,
      territory,
      ...(stay && { others: stay }),
      ...(difficulty !== undefined && { difficulty }),
      store,
      issued: content.registration.equipment.map(({ item }) => item),
      quests: knownQuests(content, raw?.quests, territory, party.data[0]!.level),
      ...(raw?.entered === true && { entered: true }),
    });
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
