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
  const { path, secrets } = territory;
  const sure = [
    territory.entrance,
    ...("rooms" in path ? path.rooms : []),
    ...territory.forced.map((f) => f.room),
  ];
  const kinds = new Set(sure.map((id) => index.rooms.get(id)?.find));
  /** What there is at least one of gives a find for sure when each it may be gives the same. */
  const oneOf = (count: { min: number }, finds: Array<string | undefined>) => {
    if (count.min > 0 && new Set(finds).size === 1) kinds.add(finds[0]);
  };
  /** What a prop turns out to be once it is noticed. */
  const seen = (prop: string | undefined) => {
    const known = index.props.get(prop ?? "");
    return known?.hidden ? index.props.get(known.hidden.becomes)?.find : known?.find;
  };
  if (secrets) {
    const { hidden, locked, puzzles, traps, events } = secrets;
    oneOf(
      hidden.count,
      hidden.doors.map((d) => seen(d.door)),
    );
    oneOf(
      hidden.count,
      hidden.rooms.map((r) => index.rooms.get(r.room)?.find),
    );
    oneOf(
      locked.count,
      locked.rooms.map((r) => seen(r.door)),
    );
    oneOf(
      puzzles.count,
      puzzles.kinds.map((k) => seen(index.puzzles.get(k.puzzle)?.door)),
    );
    oneOf(
      traps.count,
      traps.kinds.map((k) => seen(index.traps.get(k.trap)?.prop)),
    );
    oneOf(
      events.count,
      events.kinds.map((k) => index.events.get(k.event)?.find),
    );
  }
  return content.finds.flatMap(({ id }) => (kinds.has(id) ? [id] : []));
}
