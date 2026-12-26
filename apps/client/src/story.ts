/**
 * How far somebody who signed up at the guild has come: who is in the party
 * now, the player's character first, and where the dungeon's door leads.
 * Kept between visits where the browser allows it.
 */
import { CharacterBuildSchema, indexContent, type Content } from "@dungeonsurge/content";
import type { CharacterBuild } from "@dungeonsurge/content";
import type { RunState, RunSummary } from "@dungeonsurge/core";
import { keptBuilds } from "./run/keep.ts";
import type { StorageLike } from "./setup/library.ts";

export interface Story {
  party: CharacterBuild[];
  /** The territory behind the door (territories.json). */
  territory: string;
}

export const STORY_KEY = "dungeonsurge.story.v1";

/** Somebody new, alone, on the day they sign up. */
export const newStory = (content: Content, build: CharacterBuild): Story => ({
  party: [build],
  territory: content.registration.territory,
});

/** After a run: everybody as they came out, and the next dungeon once this one's boss is beaten. */
export function storyAfter(content: Content, state: RunState, summary: RunSummary): Story {
  const here = indexContent(content).territories.get(state.territory);
  const on = summary.complete && summary.outcome === "extracted" ? here?.next : undefined;
  return { party: keptBuilds(state, summary), territory: on ?? state.territory };
}

/** A build from an older version of the game, without what the game no longer knows. */
function known(content: Content, build: CharacterBuild): CharacterBuild {
  const index = indexContent(content);
  const { special, ...rest } = build;
  return {
    ...rest,
    ...(special !== undefined && index.skills.has(special) && { special }),
    skills: Object.fromEntries(Object.entries(build.skills).filter(([id]) => index.skills.has(id))),
    loadout: build.loadout.filter((id) => index.skills.has(id)),
    equipment: build.equipment.filter(
      ({ item, rarity, affixes }) =>
        index.items.has(item) &&
        index.rarities.has(rarity) &&
        affixes.every((id) => index.affixes.has(id)),
    ),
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
    return {
      party: party.data.map((build) => known(content, build)),
      territory: indexContent(content).territories.has(there)
        ? there
        : content.registration.territory,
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
