/**
 * The auto-map of a run (GDD 6.6), as plain data for the run screen to draw:
 * rooms on their grid cells, door lines, what each room shows, and where the
 * party can walk. Pure. What the map may tell about a room's contents is the
 * core's call (`roomKnown`), passed in.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import type { Room, RoomId, RunState } from "@dungeonsurge/core";
import { roomName } from "./log.ts";

/** Pixels from one cell's centre to the next. */
export const CELL = 120;
/** The size of a room's box. */
export const ROOM_W = 96;
export const ROOM_H = 64;
const PAD = 16;

export type RoomStatus = "here" | "visited" | "seen";

export interface MapRoom {
  id: RoomId;
  /** The box's centre, in pixels. */
  x: number;
  y: number;
  status: RoomStatus;
  /** Whether the map shows what it holds. */
  known: boolean;
  /** Its name, or "?" when the party has only seen its door. */
  name: string;
  /** What it holds, one short line each ("Monsters: Goblin camp", "Chest (opened)"). Empty when unknown. */
  holds: string[];
  /** A boss room whose contents are known. */
  boss: boolean;
  /** Why a click cannot walk there; null when it can. */
  blocked: string | null;
}

export interface MapDoor {
  from: RoomId;
  to: RoomId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MapLayout {
  width: number;
  height: number;
  rooms: MapRoom[];
  doors: MapDoor[];
}

/** What a room holds, for the map and the room panel. */
export function roomHolds(content: Content, room: Room): string[] {
  const index = indexContent(content);
  const template = index.rooms.get(room.template);
  const out: string[] = [];
  if (template?.boss) out.push("Boss");
  if (room.encounter) {
    const name = index.encounters.get(room.encounter)?.name ?? room.encounter;
    out.push(room.cleared ? "Cleared" : `Monsters: ${name}`);
  }
  if (room.chest) out.push(room.chest.opened ? "Chest (opened)" : "Chest");
  if (template?.camp) out.push(room.campUsed ? "Camp (used)" : "Camp");
  if (out.length === 0) out.push("Nothing here");
  return out;
}

/**
 * Why the party cannot walk to a room now, in a sentence; null when a click
 * there sends the move. The core still decides: this only says which rooms
 * the map offers.
 */
export function moveBlocker(content: Content, state: RunState, to: RoomId): string | null {
  if (state.outcome !== null) return "The run is over.";
  if (state.fight !== null) return "The party is fighting: win the fight or flee first.";
  if (to === state.at) return "The party is here.";
  const here = state.rooms[state.at];
  if (!here?.links.includes(to)) {
    return `No door leads there from ${roomName(content, state, state.at)}.`;
  }
  return null;
}

/** The rooms the map draws (seen or visited) and their doors, laid out from their cells. */
export function mapLayout(
  content: Content,
  state: RunState,
  known: (room: RoomId) => boolean,
): MapLayout {
  const shown = Object.values(state.rooms).filter((room) => room.seen || room.visited);
  if (shown.length === 0) return { width: 0, height: 0, rooms: [], doors: [] };
  const xs = shown.map((room) => room.cell.x);
  const ys = shown.map((room) => room.cell.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const at = (room: Room): { x: number; y: number } => ({
    x: PAD + ROOM_W / 2 + (room.cell.x - minX) * CELL,
    y: PAD + ROOM_H / 2 + (room.cell.y - minY) * CELL,
  });
  const index = indexContent(content);

  const rooms = shown
    .slice()
    .sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x || a.id.localeCompare(b.id))
    .map((room): MapRoom => {
      const isKnown = room.visited || known(room.id);
      const status: RoomStatus = room.id === state.at ? "here" : room.visited ? "visited" : "seen";
      return {
        id: room.id,
        ...at(room),
        status,
        known: isKnown,
        name: isKnown ? roomName(content, state, room.id) : "?",
        holds: isKnown ? roomHolds(content, room) : [],
        boss: isKnown && index.rooms.get(room.template)?.boss === true,
        blocked: moveBlocker(content, state, room.id),
      };
    });

  // A door is drawn once, when the map shows both rooms.
  const drawn = new Set(shown.map((room) => room.id));
  const doors: MapDoor[] = [];
  for (const room of shown) {
    for (const other of room.links) {
      if (!drawn.has(other) || other < room.id) continue;
      const target = state.rooms[other] as Room;
      // Two rooms only seen: the party does not know they are linked.
      if (!room.visited && !target.visited && !known(room.id) && !known(other)) continue;
      const a = at(room);
      const b = at(target);
      doors.push({ from: room.id, to: other, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }

  return {
    width: PAD * 2 + ROOM_W + (Math.max(...xs) - minX) * CELL,
    height: PAD * 2 + ROOM_H + (Math.max(...ys) - minY) * CELL,
    rooms,
    doors,
  };
}
