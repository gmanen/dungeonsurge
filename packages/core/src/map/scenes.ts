/** Where a scene (scenes.json: a few props that belong together) fits in a room. */
import type { Scene } from "@dungeonsurge/content";
import { cellNeighbors, cellOf, type Cell } from "./cells.ts";

export interface ScenePiece {
  prop: string;
  cell: Cell;
  /** The neighbour it faces, clockwise from east. */
  faces?: number;
}

const ALL_TURNS = [0, 1, 2, 3, 4, 5];

/** An offset turned clockwise in steps of 60 degrees. */
function turned(q: number, r: number, turn: number): [number, number] {
  let at: [number, number] = [q, r];
  for (let k = 0; k < turn; k++) at = [-at[1], at[0] + at[1]];
  return at;
}

/**
 * Every way a scene fits: each of its pieces on a free hex, those that need
 * a wall with their back to one, the others in the open away from any.
 */
export function sceneSpots(
  scene: Scene,
  room: readonly Cell[],
  is: { free(c: Cell): boolean; rock(c: Cell): boolean },
): ScenePiece[][] {
  const found: ScenePiece[][] = [];
  for (const turn of scene.turns ?? ALL_TURNS) {
    const side = (q: number, r: number) => {
      const [dq, dr] = turned(q, r, turn);
      return cellOf(dq, dr) - cellOf(0, 0);
    };
    // The two hexes behind one that stands against the upper wall, and the one round the corner.
    const behind = [side(0, -1), side(1, -1)];
    const beside = side(1, 0);
    const pieces = scene.pieces.map((p) => ({ ...p, by: side(p.at.q, p.at.r) }));
    for (const at of room) {
      if (scene.place === "corner" && ![...behind, beside].every((d) => is.rock(at + d))) continue;
      const fits = pieces.every((p) => {
        const c = at + p.by;
        if (!is.free(c)) return false;
        if (scene.place === "open") return !cellNeighbors(c).some(is.rock);
        if (!p.wall) return true;
        return scene.place === "wall"
          ? behind.every((d) => is.rock(c + d))
          : cellNeighbors(c).some(is.rock);
      });
      if (!fits) continue;
      found.push(
        pieces.map((p) => ({
          prop: p.prop,
          cell: at + p.by,
          ...(p.faces !== undefined && { faces: (p.faces + turn) % 6 }),
        })),
      );
    }
  }
  return found;
}
