/** Where the leader stands to use a prop: what a tap on one needs to know before it sends `useProp`. */
import type { Content } from "@dungeonsurge/content";
import { isOpen, walkSteps } from "../grid.ts";
import { hexDistance, hexNeighbors, type Hex } from "../hex.ts";
import { worldToHex } from "../space.ts";
import { walkGrid } from "./paths.ts";
import type { PlacedProp, RunState } from "./types.ts";

/** Whether the leader stands near enough to use it: next to it, or on it. */
export function inReach(state: RunState, placed: PlacedProp): boolean {
  const leader = state.party[0];
  return !!leader && hexDistance(worldToHex(leader.pos), placed.hex) <= 1;
}

/** Where the leader goes to stand beside a prop: the free hex next to it with the shortest way. Null when there is none. */
export function besideProp(content: Content, state: RunState, placed: PlacedProp): Hex | null {
  const leader = state.party[0];
  if (!leader) return null;
  const grid = walkGrid(content, state.map);
  const here = worldToHex(leader.pos);
  let best: { hex: Hex; steps: number } | null = null;
  for (const hex of hexNeighbors(placed.hex)) {
    if (!isOpen(grid, hex)) continue;
    const steps = walkSteps(grid, here, hex);
    if (steps >= 0 && (!best || steps < best.steps)) best = { hex, steps };
  }
  return best?.hex ?? null;
}
