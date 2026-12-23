/** The walking grid of a dungeon map: its floor, less what stands in the way. */
import type { Content } from "@dungeonsurge/content";
import { buildGrid, type HexKey, type WalkGrid } from "../grid.ts";
import { isWalkable } from "./geometry.ts";
import type { DungeonMap } from "./types.ts";

const grids = new WeakMap<readonly HexKey[], WeakMap<DungeonMap["props"], WalkGrid>>();

/** The walking grid of a map. Built once per floor and props (cheap to call every step). */
export function walkGrid(content: Content, map: DungeonMap): WalkGrid {
  let byProps = grids.get(map.floor);
  if (!byProps) {
    byProps = new WeakMap();
    grids.set(map.floor, byProps);
  }
  let grid = byProps.get(map.props);
  if (!grid) {
    grid = buildGrid(map.floor, (h) => isWalkable(content, map, h));
    byProps.set(map.props, grid);
  }
  return grid;
}
