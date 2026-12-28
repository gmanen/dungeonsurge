/** What there is to be found in a place: read by the quests that ask for it. */
import { indexContent } from "./lookup.ts";
import type { Content } from "./schemas/index.ts";

/**
 * The kinds of finds (finds.json) that every run of a territory holds at least one of, in the order of finds.json: a
 * quest for one of them can always be done there. What only some runs hold is left out.
 */
export function findsIn(content: Content, territoryId: string): string[] {
  const index = indexContent(content);
  const territory = index.territories.get(territoryId);
  if (!territory) return [];
  const { path } = territory;
  const sure = [
    territory.entrance,
    ...("rooms" in path ? path.rooms : []),
    ...territory.forced.map((f) => f.room),
  ];
  const kinds = new Set(sure.map((id) => index.rooms.get(id)?.find));
  return content.finds.flatMap(({ id }) => (kinds.has(id) ? [id] : []));
}
