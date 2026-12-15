/**
 * Questions about the rules that the client needs and `core` does not answer
 * yet. Each one is built only on core's public queries. They belong in core
 * (`combat/query.ts` or next to `skillBlocker`): move them there when convenient.
 */
import {
  currentUnit,
  hexKey,
  walkDistances,
  type CombatState,
  type Hex,
  type Unit,
} from "@dungeonsurge/core";

/** True for units the person at the keyboard commands (when Auto is off). */
export const isPlayerControlled = (unit: Unit): boolean => unit.team === "players";

/**
 * The hexes the current unit would walk through to reach `to`, from its own
 * hex to `to`. Empty when `to` is out of reach this turn. Same path as the
 * `move` command takes.
 */
export function pathTo(state: CombatState, to: Hex): Hex[] {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return [];
  const reach = walkDistances(state, unit.position, state.turn.movementLeft);
  const path: Hex[] = [];
  for (let step = reach.get(hexKey(to)); step;) {
    path.unshift(step.hex);
    step = step.from === null ? undefined : reach.get(step.from);
  }
  return path.length > 1 ? path : [];
}

/**
 * Why the current unit cannot make a basic attack right now, in words for the
 * player; null if it can. The counterpart of `skillBlocker` for the Attack
 * button. Like `skillBlocker`, it does not look at whether a target is in reach.
 */
export function attackBlocker(state: CombatState): string | null {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return "The fight is over.";
  if (state.turn.actionsLeft <= 0) return `${unit.name} has already acted this turn.`;
  return null;
}
