/** What a point of the view is on: somebody, a thing, a wall, the floor. */
import type { Hex } from "@dungeonsurge/core";
import { Raycaster, Vector2, type Object3D, type OrthographicCamera } from "three";
import { pixelToHex, type Point } from "../layout.ts";
import type { PlacePart } from "./dungeon.ts";
import type { Figure, FigureState } from "./figure.ts";
import { figureAt, WORLD_HEX, type IsoView } from "./iso.ts";

/** The part of the place under a point. */
export interface PlaceSpot {
  part: PlacePart["part"];
  /** Of a prop: the hex it was placed on. Else where the point is; of a wall, the hex of rock. */
  hex: Hex;
  /** A thing: what it was made from. */
  key?: string;
  /** A thing that was placed as a prop, not scattered about. */
  prop?: boolean;
}

export type Spot = Partial<PlaceSpot> & {
  /** The key of the figure there. */
  figure: string | null;
};

export function pickFigure(
  view: IsoView,
  at: Point,
  figures: ReadonlyMap<string, { figure: Figure; last?: FigureState }>,
): string | null {
  const shown = [...figures].flatMap(([id, { figure, last }]) =>
    figure.root.visible && last
      ? [{ id, at: last, scale: last.down ? 0.4 : figure.height / (WORLD_HEX * 1.95) }]
      : [],
  );
  return figureAt(view, at, shown);
}

/** How far into a wall its hex is told from (scene units). */
const INSIDE = 0.35;

export function pickPlace(
  place: Object3D,
  camera: OrthographicCamera,
  view: IsoView,
  at: Point,
): PlaceSpot | null {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2((at.x / view.width) * 2 - 1, 1 - (at.y / view.height) * 2), camera);
  for (const hit of ray.intersectObject(place, true)) {
    const { part, key, hexes } = hit.object.userData as Partial<PlacePart>;
    if (!part) continue;
    const { x, z } = hit.point;
    if (part !== "thing") {
      const inside = part === "wall" ? INSIDE : 0;
      const normal = hit.face?.normal;
      return {
        part,
        hex: pixelToHex(x - (normal?.x ?? 0) * inside, z - (normal?.z ?? 0) * inside, 1),
      };
    }
    const own = hexes?.[hit.instanceId ?? -1];
    return { part, hex: own ?? pixelToHex(x, z, 1), ...(key && { key }), prop: own !== undefined };
  }
  return null;
}
