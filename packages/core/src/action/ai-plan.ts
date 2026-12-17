/**
 * The turn AI's judgement, read for a real-time fight (`ai.ts`).
 *
 * A unit's plan is what the turn AI would do if it were that unit's turn now,
 * with a full turn of action points (`turnView`) and up to `PLAN_HEXES` of
 * its movement.
 *
 * The engine runs cooldowns, statuses and terrain down continuously; the
 * planning view rounds them up to whole turns, which is how the turn AI reads
 * them ("ready", "lasts this turn", "two more turns").
 *
 * Planning is not free: measured on every encounter and party of the data,
 * about 0.4 ms per call for a monster, 1.1 ms for a companion and 3.5 ms for
 * a leader on autoplay (with its whole loadout). Remembering plans between
 * calls was tried and dropped: in a real-time fight something the plan reads
 * (a facing, a hex, hit points) changes between nearly every two calls.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { rankCommands } from "../ai/index.ts";
import { effectiveMovement } from "../combat/statuses.ts";
import type { CombatState, Command, Unit, UnitId } from "../combat/types.ts";
import type { ActionState } from "./types.ts";
import { turnView } from "./view.ts";

/**
 * How far ahead a plan walks, in hexes: at most this much of a turn's
 * movement. The engine asks again four times a second and a unit walks about
 * 2.4 hexes a second, so a walk is replanned long before it would end; the
 * horizon halves the cost of planning (fewer hexes to weigh) and played the
 * same fights as well in the simulator.
 */
export const PLAN_HEXES = 2;

/** How many of the turn AI's choices are read: the best one and cheaper ones to fill a wait. */
export const PLAN_DEPTH = 3;

const wholeTurns = (n: number): number => Math.ceil(n - 1e-9);

/**
 * The fight as the turn AI is asked about it for `unitId`: its turn, a full
 * turn of action points, `PLAN_HEXES` of movement at most, timers rounded up to whole turns and
 * the dice left out (the AI never rolls them).
 */
export function planningView(content: Content, state: ActionState, unitId: UnitId): CombatState {
  const unit = state.combat.units[unitId] as Unit;
  const view = turnView(content, state, unitId, {
    actionPoints: "turn",
    movement: Math.min(PLAN_HEXES, effectiveMovement(content, unit)),
  });
  const units: Record<UnitId, Unit> = {};
  for (const [id, unit] of Object.entries(view.units)) {
    units[id] = {
      ...unit,
      cooldowns: Object.fromEntries(
        Object.entries(unit.cooldowns)
          .map(([skill, left]) => [skill, wholeTurns(left)] as const)
          .filter(([, left]) => left > 0),
      ),
      statuses: unit.statuses.map((s) => ({
        ...s,
        turnsLeft: Math.max(1, wholeTurns(s.turnsLeft)),
      })),
    };
  }
  const terrain = Object.fromEntries(
    Object.entries(view.arena.terrain).map(([key, t]) => [
      key,
      { ...t, turnsLeft: Math.max(1, wholeTurns(t.turnsLeft)) },
    ]),
  );
  return { ...view, rngState: 0, units, arena: { ...view.arena, terrain } };
}

/**
 * What the turn AI would do for `unitId` now, best first, ending with
 * `endTurn` (at most `PLAN_DEPTH` choices before it).
 */
export function turnPlan(content: Content, state: ActionState, unitId: UnitId): Command[] {
  return rankCommands(content, planningView(content, state, unitId), PLAN_DEPTH);
}

/** Action points a command costs (0 for moving and ending the turn). */
export function commandCost(content: Content, unit: Unit, command: Command): number {
  if (command.type === "attack") return unit.attack.ap;
  if (command.type === "skill")
    return indexContent(content).skills.get(command.skill)?.cost?.ap ?? 0;
  return 0;
}
