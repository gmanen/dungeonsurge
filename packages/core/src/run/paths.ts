/** The walking grid of a dungeon map: its floor, less what stands in the way. */
import type { Content } from "@dungeonsurge/content";
import { indexContent } from "@dungeonsurge/content";
import { buildGrid, walkSteps, type HexKey, type WalkGrid } from "../grid.ts";
import { isWalkable } from "./geometry.ts";
import { hexKey, type Hex } from "../hex.ts";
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

const safe = new WeakMap<WalkGrid, WalkGrid>();

/** The way somebody takes from one hex to another who looks where they step: round every trap that is known, if there is a way round. */
export function carefulGrid(content: Content, map: DungeonMap, from: Hex, to: Hex): WalkGrid {
  const grid = walkGrid(content, map);
  let careful = safe.get(grid);
  if (!careful) {
    const { props } = indexContent(content);
    const traps = new Set(
      map.props.filter((p) => props.get(p.prop)?.trap).map((p) => hexKey(p.hex)),
    );
    careful =
      traps.size === 0
        ? grid
        : buildGrid(map.floor, (h) => !traps.has(hexKey(h)) && isWalkable(content, map, h));
    safe.set(grid, careful);
  }
  return careful !== grid && walkSteps(careful, from, to) >= 0 ? careful : grid;
}
