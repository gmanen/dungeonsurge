/** Moving a unit hex by hex, so that the ground it crosses can affect it. */
import { hexDirection, hexLine, type Hex } from "../hex.ts";
import type { Ctx } from "./context.ts";
import { enterHex } from "./effects.ts";
import { hasStatusFlag, isFree, stepCost } from "./query.ts";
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
