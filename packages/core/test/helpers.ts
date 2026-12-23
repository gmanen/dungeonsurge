/** Shared helpers for rules tests. */
import { loadContent, type Content } from "@dungeonsurge/content";

/** The real game data. */
export const content: Content = loadContent();

/** A copy of the game data with a change applied, for rules that no shipped skill uses yet. */
export function contentWith(change: (c: Content) => void, base: Content = content): Content {
  const c = JSON.parse(JSON.stringify(base)) as Content;
  change(c);
  return c;
}
