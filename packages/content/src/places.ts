/** What a territory can hold, whatever its dungeon turns out to be like. */
import type { Content, Territory } from "./schemas/index.ts";
import { indexContent } from "./lookup.ts";

/** The rooms that may be in a run there. */
function roomsOf(content: Content, territory: Territory): Content["rooms"] {
  const { rooms } = indexContent(content);
  const named = [
    territory.entrance,
    ...("rooms" in territory.path ? territory.path.rooms : []),
    ...territory.forced.map((f) => f.room),
    ...territory.filler.map((f) => f.room),
  ].flatMap((id) => rooms.get(id) ?? []);
  return [...new Set([...named, ...named.flatMap((r) => rooms.get(r.again ?? "") ?? [])])];
}

/** The ids of the rooms, the monsters and the materials somebody may come across there. */
export interface Holds {
  rooms: ReadonlySet<string>;
  monsters: ReadonlySet<string>;
  materials: ReadonlySet<string>;
}

export function holds(content: Content, territoryId: string): Holds {
  const { territories, encounters, loot, props } = indexContent(content);
  const territory = territories.get(territoryId);
  const rooms = territory ? roomsOf(content, territory) : [];
  const fights = rooms.flatMap((r) => r.encounters ?? []).flatMap((id) => encounters.get(id) ?? []);
  const tables = rooms.flatMap((r) => [
    ...(r.encounters?.length && r.fightLoot ? [r.fightLoot] : []),
    ...(r.chest ? [props.get(r.chest.prop)?.chest?.loot ?? ""] : []),
  ]);
  return {
    rooms: new Set(rooms.map((r) => r.id)),
    monsters: new Set(
      fights
        .flatMap((e) => [e, ...(e.waves ?? [])])
        .flatMap(({ monsters }) => monsters.map((m) => m.monster)),
    ),
    materials: new Set(
      tables
        .flatMap((id) => loot.get(id)?.entries ?? [])
        .flatMap((entry) => (entry.kind === "material" ? [entry.material] : [])),
    ),
  };
}
