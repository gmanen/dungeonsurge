/** Shared by the tests of `pnpm sim`. */
import { readyBuilds, buildHolder, loadContent, type Content } from "@dungeonsurge/content";

export const content: Content = loadContent();
export const encounterIds = content.encounters.map((e) => e.id);
export const partyIds = content.parties.map((p) => p.id);

/** Preset ids by who holds the build: the player's own characters, and the companions. */
export const presetIds = (holder: "player" | "companion", c: Content = content): string[] =>
  readyBuilds(c)
    .filter((b) => buildHolder(c, b) === holder)
    .map((b) => b.id);

/** A copy of the game data with a change applied. */
export function contentWith(change: (c: Content) => void): Content {
  const c = JSON.parse(JSON.stringify(content)) as Content;
  change(c);
  return c;
}
