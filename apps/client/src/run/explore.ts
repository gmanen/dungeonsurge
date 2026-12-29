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
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { screenToGround, WORLD_HEX } from "../scene/iso.ts";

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

/** So far a wall reaches up the picture, in hexes of floor behind it. */
const WALL_COVERS = 2.5;

/**
 * The wall somebody means who taps where nobody can stand, or null: the one in front of that ground, whose face
 * hides it. Any wall, so that a tap doesn't tell a hidden way from rock.
 */
export function wallTapped(
  explored: ReadonlySet<HexKey>,
  walkable: (hex: Hex) => boolean,
  at: Point,
): Hex | null {
  // Straight towards the camera.
  const to = hexToPixel({ q: -1, r: 1 }, WORLD_HEX);
  let last = pixelToHex(at.x, at.y, WORLD_HEX);
  for (let k = 0; k <= WALL_COVERS; k += 0.1) {
    const next = pixelToHex(at.x + to.x * k, at.y + to.y * k, WORLD_HEX);
    if (walkable(next)) return explored.has(hexKey(next)) ? last : null;
    last = next;
  }
  return null;
}
