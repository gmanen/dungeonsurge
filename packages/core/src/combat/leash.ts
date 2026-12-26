/** How far companions go from the player's character in a fight, in walking steps: round the walls, not through them. */
import type { Move } from "@dungeonsurge/content";
import { fieldTo } from "../grid.ts";
import { worldToHex, type Vec } from "../space.ts";
import { arenaGrid, standable } from "./arena.ts";
import { bodyOf, leader, type View } from "./context.ts";

/** Walking steps from the player's character to `p`: 0 without one, Infinity where nobody can walk. */
export function stepsFromPlayer({ s, content }: View, p: Vec): number {
  const player = leader(s);
  if (!player) return 0;
  const { bodyRadius } = content.combat;
  const grid = arenaGrid(s.arena);
  const cellAt = (v: Vec): number => grid.cell(worldToHex(standable(s.arena, v, bodyRadius)));
  const from = grid.hexes[cellAt(bodyOf(s, player.id).pos)];
  const steps = from && fieldTo(grid, from)[cellAt(p)];
  return steps === undefined || steps < 0 ? Infinity : steps;
}

/** Whether going from `from` to `to` leads past the leash, and farther away than before. */
export function goesTooFar(ctx: View, from: Vec, to: Vec): boolean {
  const steps = stepsFromPlayer(ctx, to);
  return steps > ctx.content.combat.minds.leash && steps > stepsFromPlayer(ctx, from);
}

/** Whether `move` is a rush at somebody that would end past the leash. */
export const rushesTooFar = (ctx: View, from: Vec, at: Vec, move: Move): boolean =>
  move.shape.type === "dash" && goesTooFar(ctx, from, at);
