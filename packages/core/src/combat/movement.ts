/** Moving a unit hex by hex, so that the ground it crosses can affect it. */
import { hexDirection, hexDistance, hexKey, hexLine, hexNeighbors, type Hex } from "../hex.ts";
import type { Ctx } from "./context.ts";
import { enterHex } from "./effects.ts";
import { hasStatusFlag, isFree, stepCost, walkDistances, type Reach } from "./query.ts";
import type { CombatEvent, CombatState, Unit } from "./types.ts";

/**
 * Moves a unit along `path` (adjacent hexes; `path[0]` is where it stands)
 * and returns the number of hexes it entered. Each hex entered turns the unit
 * that way and lets the terrain there act. The unit stops early when it is
 * downed, stunned or rooted on the way, or when something blocks the path.
 *
 * Walking spends the turn's movement and stops when it runs out; `free`
 * moves (a skill's dash) spend none.
 *
 * Emits `moved` for each stretch walked, before what the last hex of the
 * stretch set off.
 */
export function travel(
  ctx: Ctx,
  unit: Unit,
  path: Hex[],
  options: { free?: boolean } = {},
): number {
  let stretch: Hex[] = [unit.position];
  let entered = 0;
  const report = (index: number): void => {
    if (stretch.length < 2) return;
    const moved: CombatEvent = { type: "moved", unit: unit.id, path: stretch };
    ctx.events.splice(index, 0, moved);
    stretch = [unit.position];
  };

  for (const next of path.slice(1)) {
    if (unit.downed || hasStatusFlag(unit, "stun") || hasStatusFlag(unit, "root")) break;
    if (!isFree(ctx.state, next)) break;
    if (!options.free) {
      const turn = ctx.state.turn;
      const cost = stepCost(ctx.state, next);
      if (!turn || turn.movementLeft < cost) break;
      turn.movementLeft -= cost;
    }
    unit.facing = hexDirection(unit.position, next);
    const mark = ctx.events.length;
    enterHex(ctx, unit, next);
    stretch.push(next);
    entered++;
    if (ctx.events.length > mark) report(mark);
  }
  report(ctx.events.length);
  return entered;
}

/**
 * The hexes a unit would run through to dash at the unit on `target`: the
 * straight line from where it stands to the hex next to the target (so
 * `path[0]` is its own hex, and a path of one hex means it is already there).
 * Null when something stands in the way, or when a rooted unit would have to move.
 */
export function dashPath(state: CombatState, unit: Unit, target: Hex): Hex[] | null {
  const path = hexLine(unit.position, target).slice(0, -1);
  if (path.length === 0) return null;
  if (path.length > 1 && hasStatusFlag(unit, "root")) return null;
  return path.slice(1).every((h) => isFree(state, h)) ? path : null;
}

/**
 * The walk a unit would make to come and stand next to the hex `beside`, with
 * at most `budget` movement: `path[0]` is its own hex, and a path of one hex
 * means it stands there already. It walks as a `move` does (around walls and
 * units, paying for difficult ground). Of the free hexes next to `beside` it
 * can get to, it takes the one whose walk crosses the least temporary terrain
 * (fire, traps), then the nearest to `toward`, then the shortest walk, then
 * the lowest q and r.
 * Null when it cannot get there: no free hex within the budget, or it is
 * rooted or stunned and would have to move.
 */
export function rushPath(
  state: CombatState,
  unit: Unit,
  beside: Hex,
  toward: Hex,
  budget: number,
): Hex[] | null {
  if (hexDistance(unit.position, beside) === 1) return [unit.position];
  if (hasStatusFlag(unit, "root") || hasStatusFlag(unit, "stun")) return null;

  const reach = walkDistances(state, unit.position, budget);
  const walkTo = (goal: Reach): Hex[] => {
    const path: Hex[] = [];
    for (let step: Reach | undefined = goal; step;) {
      path.unshift(step.hex);
      step = step.from === null ? undefined : reach.get(step.from);
    }
    return path;
  };
  const terrainOn = (path: Hex[]): number =>
    path.slice(1).filter((h) => hexKey(h) in state.arena.terrain).length;

  let best: { path: Hex[]; terrain: number; cost: number } | null = null;
  for (const h of hexNeighbors(beside)) {
    const there = reach.get(hexKey(h));
    if (!there || there.cost === 0) continue;
    const path = walkTo(there);
    const found = { path, terrain: terrainOn(path), cost: there.cost };
    if (best === null) {
      best = found;
      continue;
    }
    const end = best.path.at(-1) as Hex;
    const order =
      found.terrain - best.terrain ||
      hexDistance(h, toward) - hexDistance(end, toward) ||
      found.cost - best.cost ||
      h.q - end.q ||
      h.r - end.r;
    if (order < 0) best = found;
  }
  return best?.path ?? null;
}
