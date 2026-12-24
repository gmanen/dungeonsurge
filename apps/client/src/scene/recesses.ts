/**
 * Recesses in the walls of corridors: one hex of rock opened up, with
 * something in it, often lit. They are only drawn. For the game they stay
 * rock: nobody walks into one, and nothing is seen or hit through it.
 */
import {
  hexDistance,
  hexFromKey,
  hexKey,
  hexNeighbors,
  type Hex,
  type HexKey,
} from "@dungeonsurge/core";
import { hexToPixel, pixelToHex } from "../layout.ts";
import { isLowWall } from "./dungeon.ts";
import { AWAY } from "./iso.ts";
import { RECESS_MODELS } from "./models/recesses.ts";
import { scatter } from "./shapes.ts";

export interface Recess {
  hex: Hex;
  /** What is in it: a prop's model. */
  model: string;
  /** The corridor's floor in front of it: it is in sight when that is. */
  front: HexKey;
}

/** Hexes from one recess to the next, at least. */
const APART = 4;
/** And between two that hold the same. */
const ALIKE_APART = 16;

/** What a corridor has. The others belong to one room, or need a tall wall. */
export const CORRIDOR_KINDS = [
  "candle-recess",
  "saint-recess",
  "fallen-recess",
  "watch-recess",
] as const satisfies readonly (keyof typeof RECESS_MODELS)[];

/** The next hex straight away from the camera. */
const behind = (h: Hex): Hex => {
  const p = hexToPixel(h, 1);
  const step = Math.sqrt(3);
  return pixelToHex(p.x + AWAY.x * step, p.y + AWAY.y * step, 1);
};

/** The recesses that a room's furniture asks for: they are put in its wall, like what hangs there. */
export function placedRecesses(
  floor: ReadonlySet<HexKey>,
  props: ReadonlyArray<{ model: string; hex: Hex }>,
): Recess[] {
  return props
    .filter(({ model, hex }) => RECESS_MODELS[model] && !floor.has(hexKey(hex)))
    .flatMap(({ model, hex }) => {
      const beside = hexNeighbors(hex).filter((n) => floor.has(hexKey(n)));
      const front = beside.find((n) => hexKey(behind(n)) === hexKey(hex)) ?? beside[0];
      return front ? [{ model, hex, front: hexKey(front) }] : [];
    });
}

/**
 * Where a place has recesses. `rooms`: the floor that belongs to rooms, which
 * have none. `taken`: walls something hangs on.
 */
export function recesses(
  floor: ReadonlySet<HexKey>,
  rooms: ReadonlySet<HexKey>,
  taken: ReadonlySet<HexKey>,
): Recess[] {
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  const fits: Array<{ hex: Hex; front: HexKey; roll: number }> = [];
  for (const front of floor) {
    if (rooms.has(front)) continue;
    const hex = behind(hexFromKey(front));
    if (isFloor(hex) || taken.has(hexKey(hex)) || isLowWall(hex, isFloor)) continue;
    const around = hexNeighbors(hex);
    if (around.some((n) => rooms.has(hexKey(n)) || taken.has(hexKey(n)))) continue;
    // Solid rock behind and beside it: it must not open into the next place.
    const here = hexFromKey(front);
    const open = around
      .filter((n) => !isFloor(n))
      .flatMap(hexNeighbors)
      .some((n) => isFloor(n) && hexDistance(n, here) > 2);
    if (!open) fits.push({ hex, front, roll: scatter(hex.q, hex.r, 91) });
  }
  const found: Recess[] = [];
  for (const { hex, front } of fits.sort((a, b) => a.roll - b.roll)) {
    if (found.some((r) => hexDistance(r.hex, hex) < APART)) continue;
    const near = new Set(
      found.filter((r) => hexDistance(r.hex, hex) < ALIKE_APART).map((r) => r.model),
    );
    const fresh = CORRIDOR_KINDS.filter((k) => !near.has(k));
    const from = fresh.length > 0 ? fresh : CORRIDOR_KINDS;
    const model = from[Math.floor(scatter(hex.q, hex.r, 92) * from.length)] as string;
    found.push({ hex, front, model });
  }
  return found;
}
