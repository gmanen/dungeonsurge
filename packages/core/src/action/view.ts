/**
 * Reading a real-time fight with the turn engine's questions.
 *
 * `turnView` gives a `CombatState` in which it is `unitId`'s turn, with the
 * action points it holds (or a turn's worth) and a turn's movement. With it,
 * the turn engine's helpers (`skillBlocker`, `skillTargets`, `skillArea`,
 * `attackTargets`, `strikeEstimate`...) and the turn AI answer for the
 * real-time fight too. A view is for reading: never store it.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { actionPointsPerTurn, effectiveMovement } from "../combat/statuses.ts";
import type { CombatState, Unit, UnitId } from "../combat/types.ts";
import type { ActionState } from "./types.ts";

export function turnView(
  content: Content,
  state: ActionState,
  unitId: UnitId,
  options: { actionPoints?: "held" | "turn"; movement?: number } = {},
): CombatState {
  const unit = state.combat.units[unitId] as Unit;
  const held = Math.floor((state.bodies[unitId]?.ap ?? 0) + 1e-9);
  const actionPoints = options.actionPoints === "turn" ? actionPointsPerTurn(content, unit) : held;
  const index = state.combat.order.indexOf(unitId);
  return {
    ...state.combat,
    turnIndex: index,
    turn:
      state.combat.winner === null
        ? {
            unit: unitId,
            movementLeft: options.movement ?? effectiveMovement(content, unit),
            actionPoints,
          }
        : null,
  };
}

/** The most action points a unit can hold. */
export function apCap(content: Content, unit: Unit): number {
  return actionPointsPerTurn(content, unit) * content.rules.action.actionPoints.bankTurns;
}

/**
 * Seconds between starting a blow that costs `ap` and its effect, for this
 * unit. A skill whose area covers more than one hex takes `windup.area` longer:
 * its pattern stays painted on the ground so the other side can get out.
 */
export function windupSeconds(content: Content, unit: Unit, ap: number, skillId?: string): number {
  const { base, perAp, area, monsterFactor } = content.rules.action.windup;
  const shape = skillId
    ? indexContent(content).skills.get(skillId)?.targeting?.area.shape
    : undefined;
  const wide = shape !== undefined && shape !== "single";
  return (base + perAp * ap + (wide ? area : 0)) * (unit.kind === "monster" ? monsterFactor : 1);
}

/** Hexes per second this unit walks at now (0 when it cannot walk). */
export function walkSpeed(content: Content, unit: Unit): number {
  const moves = effectiveMovement(content, unit);
  const blocked = unit.statuses.some((s) => s.flags?.includes("root") || s.flags?.includes("stun"));
  return blocked ? 0 : moves * content.rules.action.speed.perMovement;
}

/**
 * Action points a unit gets back per second: one every
 * `rules.action.actionPoints.secondsPerPoint` for a character with the usual
 * points per turn, in proportion for others (0 when stunned).
 */
export function apPerSecond(content: Content, unit: Unit): number {
  const usual = content.rules.combat.actionPoints.perTurn;
  return (
    actionPointsPerTurn(content, unit) / usual / content.rules.action.actionPoints.secondsPerPoint
  );
}
