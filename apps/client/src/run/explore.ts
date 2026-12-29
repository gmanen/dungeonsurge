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
import { SPRINT_CODE, walkDirection } from "../fight/input.ts";
import { screenToGround } from "../scene/iso.ts";

/**
 * The input of one exploring step. Keys held, or the stick (`pushed`), walk that way on screen and drop the
 * click's goal; a click not yet sent goes once (`goTo`); else nothing, and
 * the leader keeps walking to its goal. The sprint key held, or its button (`hurried`), makes any of it a sprint.
 */
export function exploreInput(
  held: Iterable<string>,
  click: Hex | null | undefined,
  pushed: Vec | null = null,
  hurried = false,
): RunInput {
  const keys = [...held];
  const move = walkDirection(keys) ?? pushed;
  return {
    ...(move
      ? { move: screenToGround(move), goTo: null }
      : click !== undefined
        ? { goTo: click }
        : {}),
    ...(hurried || keys.includes(SPRINT_CODE) ? { sprint: true } : {}),
  };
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
