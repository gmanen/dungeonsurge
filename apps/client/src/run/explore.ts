/**
 * The player's input while exploring, as a `RunInput`: the walking keys by
 * physical code (ZQSD on AZERTY is the WASD codes, see fight/input.ts) and
 * a click on the map. Pure.
 */
import {
  hexKey,
  type DungeonMap,
  type Hex,
  type HexKey,
  type RunInput,
  type Vec,
} from "@dungeonsurge/core";
import { walkDirection } from "../fight/input.ts";
import { screenToGround } from "../scene/iso.ts";

/**
 * The input of one exploring step. Keys held, or the stick (`pushed`), walk that way on screen and drop the
 * click's goal; a click not yet sent goes once (`goTo`); else nothing, and
 * the leader keeps walking to its goal.
 */
export function exploreInput(
  held: Iterable<string>,
  click: Hex | null | undefined,
  pushed: Vec | null = null,
): RunInput {
  const move = walkDirection(held) ?? pushed;
  if (move) return { move: screenToGround(move), goTo: null };
  if (click !== undefined) return { goTo: click };
  return {};
}

/**
 * Why a click on this hex walks nowhere, in a sentence; null when the party
 * may be sent there. Only places the party has seen and can stand on.
 */
export function clickRefusal(
  map: DungeonMap,
  explored: ReadonlySet<HexKey>,
  walkable: (hex: Hex) => boolean,
  at: Hex,
): string | null {
  const key = hexKey(at);
  if (!explored.has(key)) return "The party has not seen that place yet.";
  if (!map.floor.includes(key) || !walkable(at)) return "Nobody can stand there.";
  return null;
}
