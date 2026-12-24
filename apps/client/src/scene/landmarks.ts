/**
 * Where a room's landmark goes: into the rock behind its back corner, the one straight away from
 * the camera. Like recesses it is only drawn. For the game all of it stays rock: nobody walks
 * there, and nothing is seen or hit through it.
 */
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel } from "../layout.ts";
import { AWAY } from "./iso.ts";

export interface Landmark {
  /** The rock that is opened up for it. */
  hexes: Hex[];
  /** What stands in it, and where. */
  props: Array<{ model: string; hex: Hex }>;
  /** The corner of the room's floor in front of it: it is in sight when that is. */
  front: HexKey;
}

/** What each kind opens, counted from the corner, and the models it is made of (models/landmarks.ts). */
const KINDS: Record<
  string,
  { opens: ReadonlyArray<readonly [q: number, r: number]>; models: readonly string[] }
> = {
  "crypt-stair": {
    opens: [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, -2],
      [2, -2],
      [2, -1],
    ],
    models: ["crypt-stair", "crypt-light"],
  },
  "den-totem": {
    opens: [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, -2],
      [2, -2],
      [2, -1],
    ],
    models: ["den-totem"],
  },
};
export const LANDMARKS: readonly string[] = Object.keys(KINDS);

/** Half as wide as one is, and how far behind the corner it hides the floor (scene units). */
const ASIDE = 3.6;
const HIDES = 9;

/** The landmark `kind` behind the `corner` of a room, or null where something else lies in its way or behind it. */
export function landmarkAt(
  floor: ReadonlySet<HexKey>,
  /** Walls something hangs on or in. */
  taken: ReadonlySet<HexKey>,
  room: ReadonlySet<HexKey>,
  kind: string,
  corner: Hex,
): Landmark | null {
  const { opens, models } = KINDS[kind] ?? {};
  if (!opens || !models || !floor.has(hexKey(corner))) return null;
  const hexes = opens.map(([q, r]) => ({ q: corner.q + q, r: corner.r + r }));
  if (hexes.some((h) => floor.has(hexKey(h)) || taken.has(hexKey(h)))) return null;
  // Solid rock around it.
  if (hexes.flatMap(hexNeighbors).some((n) => floor.has(hexKey(n)) && !room.has(hexKey(n))))
    return null;
  const from = hexToPixel(corner, 1);
  for (const key of floor) {
    const p = hexToPixel(hexFromKey(key), 1);
    const [x, z] = [p.x - from.x, p.y - from.y];
    const behind = x * AWAY.x + z * AWAY.y;
    if (behind > 1 && behind < HIDES && Math.abs(x * AWAY.y - z * AWAY.x) < ASIDE) return null;
  }
  const hex = { q: corner.q + 1, r: corner.r - 1 };
  return { hexes, props: models.map((model) => ({ model, hex })), front: hexKey(corner) };
}

/**
 * The landmarks of a place. There is one of a kind at most, in the first room where it fits: what
 * stands in every second room is nothing to remember a place by.
 */
export function landmarksIn(
  floor: ReadonlySet<HexKey>,
  taken: ReadonlySet<HexKey>,
  rooms: ReadonlyArray<{ hexes: readonly HexKey[]; landmark: string; corner: Hex }>,
): Landmark[] {
  const found = new Map<string, Landmark>();
  for (const { hexes, landmark, corner } of rooms) {
    if (found.has(landmark)) continue;
    const made = landmarkAt(floor, taken, new Set(hexes), landmark, corner);
    if (made) found.set(landmark, made);
  }
  return [...found.values()];
}
