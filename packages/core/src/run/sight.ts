/** What the party sees: the auto-map, rooms seen and visited. */
import { indexContent, type Content } from "@dungeonsurge/content";
import { worldToHex } from "../space.ts";
import { hexKey } from "../hex.ts";
import { searchForCraft } from "./craft.ts";
import { visibleHexes } from "./geometry.ts";
import { findInSight } from "./secrets.ts";
import { addExplored, find, patchRoom, roomAt, seeRooms, type Ctx } from "./shared.ts";
import type { HexKey } from "../grid.ts";
import type { DungeonMap, RoomId, RunState } from "./types.ts";

/** Where everyone stands, as hexes, and who is standing: what sight depends on. */
export const sightKey = (state: RunState): string =>
  state.party.map((m) => `${hexKey(worldToHex(m.pos))}${m.downed ? "d" : ""}`).join(";");

const memo = new WeakMap<DungeonMap, { key: string; hexes: Set<HexKey> }>();

/** `visibleHexes`, remembered for the last positions on each map (sight is asked many times a second). */
export function seen(content: Content, state: RunState): Set<HexKey> {
  const key = sightKey(state);
  const known = memo.get(state.map);
  if (known && known.key === key) return known.hexes;
  const hexes = visibleHexes(content, state);
  memo.set(state.map, { key, hexes });
  return hexes;
}

/**
 * The auto-map gets what the party sees now, rooms with a hex in sight are
 * seen, and the room the leader stands in is visited (`roomEntered` the
 * first time).
 */
export function updateSight(ctx: Ctx): void {
  const visible = seen(ctx.content, ctx.s);
  addExplored(ctx, visible);
  const rooms = new Set<RoomId>();
  for (const key of visible) {
    const [q, r] = key.split(",").map(Number);
    const room = roomAt(ctx.s.map, { q: q ?? 0, r: r ?? 0 });
    if (room) rooms.add(room);
  }
  seeRooms(ctx, rooms);
  findInSight(ctx, visible);
  const leader = ctx.s.party[0];
  if (!leader) return;
  const here = roomAt(ctx.s.map, worldToHex(leader.pos));
  const room = here === undefined ? undefined : ctx.s.map.rooms[here];
  if (room && indexContent(ctx.content).rooms.get(room.template)?.camp) ctx.s.refuge = room.id;
  if (room && !room.visited) {
    patchRoom(ctx, room.id, { visited: true, seen: true });
    ctx.events.push({ type: "roomEntered", room: room.id });
    find(ctx, indexContent(ctx.content).rooms.get(room.template)?.find, room.centre);
    // Whoever is only waiting for a choice at an odd encounter keeps nobody from looking around.
    const guarded = ctx.s.groups.some(
      (g) => g.room === room.id && g.state !== "dead" && g.state !== "hidden",
    );
    if (!guarded && !ctx.s.fight) searchForCraft(ctx);
  }
}
