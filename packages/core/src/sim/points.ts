/**
 * How units use their action points (D29), read from a fight's events: what
 * their turns gave them, what they paid for, and what they left unspent.
 *
 * The events say how many points a turn starts with (`turnStarted`) and every
 * change after that (`actionPointsChanged`), but not why a number changed.
 * The reason is read from what stands next to the change:
 *
 * - a decrease followed by the unit's `skillUsed` is the cost of that skill;
 * - a decrease followed by the unit's own strike, outside a skill, is the
 *   cost of a basic attack (every attack and every skill costs at least one
 *   point, so each has its decrease);
 * - any other decrease was taken by a status (a stun, a daze): the points
 *   are gone, they were neither spent nor left;
 * - an increase after the unit's payoff held is that payoff's refund (D28);
 *   any other increase came from a status.
 *
 * One case stays a guess: a status that changes action points lands on the
 * unit in the middle of its own skill, and the skill then strikes again. The
 * game data settles it when it is given (does that status change points at
 * all?). A `reason` on `actionPointsChanged` would remove the guess.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import type { CombatEvent, UnitId } from "../combat/types.ts";

/**
 * Action points over some turns, of one unit or of several together. Plain
 * totals: `pointRates` turns them into a turn's worth and into shares.
 */
export interface ActionPointUse {
  /**
   * Turns played: every turn that ended, and a turn cut short (the unit went
   * down, the fight ended) once something was paid for in it. A turn the unit
   * was stunned through counts, with no points.
   */
  turns: number;
  /**
   * Points there were to spend: `spent` plus `unspent`. What a turn started
   * with and what payoffs and statuses gave, less what statuses took. The
   * points left when a turn was cut short (the unit went down, or the fight
   * ended) are not counted: nobody chose to leave them.
   */
  available: number;
  /** Points paid for basic attacks and skills. */
  spent: number;
  /** Points left when a turn ended: lost (D29). */
  unspent: number;
  /** Points payoffs gave back (D28). They are part of `available`. */
  refunded: number;
  /** Basic attacks paid for. A skill's strikes and a guard's counter are not basic attacks. */
  basicAttacks: number;
  /** Skills used. */
  skillUses: number;
  /** Turns ended with points left and nothing paid for. */
  idleTurns: number;
  /**
   * Turns ended although a basic attack was still paid for and had a target
   * in reach from where the unit stood: an attack it passed up. The events do
   * not say what was in reach, so this is null unless whoever played the
   * fight wrote it down (`FightNotes`, as `simulateFight` does).
   */
  attacksPassed: number | null;
  /**
   * Turns the simulator ended for the unit because it kept giving commands
   * (`maxTurnCommands`). Always 0 in a fight nobody capped.
   */
  stalls: number;
}

export const noPoints = (): ActionPointUse => ({
  turns: 0,
  available: 0,
  spent: 0,
  unspent: 0,
  refunded: 0,
  basicAttacks: 0,
  skillUses: 0,
  idleTurns: 0,
  attacksPassed: 0,
  stalls: 0,
});

/** The action points of several units, or of several fights, together. */
export function sumPoints(uses: readonly ActionPointUse[]): ActionPointUse {
  const total = noPoints();
  for (const use of uses) {
    total.turns += use.turns;
    total.available += use.available;
    total.spent += use.spent;
    total.unspent += use.unspent;
    total.refunded += use.refunded;
    total.basicAttacks += use.basicAttacks;
    total.skillUses += use.skillUses;
    total.idleTurns += use.idleTurns;
    // Unknown for one, unknown for all.
    total.attacksPassed =
      total.attacksPassed === null || use.attacksPassed === null
        ? null
        : total.attacksPassed + use.attacksPassed;
    total.stalls += use.stalls;
  }
  return total;
}

/** Action points as a turn's worth and as shares. Each is null when there is nothing to divide by. */
export interface PointRates {
  /** Points to spend in a turn, on average. */
  availablePerTurn: number | null;
  /** Points paid for attacks and skills in a turn, on average. */
  spentPerTurn: number | null;
  /** Part of the points there were to spend that was left at the end of turns, 0 to 1. */
  unspentShare: number | null;
  /** Basic attacks, skills, and both together, per turn. */
  attacksPerTurn: number | null;
  skillsPerTurn: number | null;
  actionsPerTurn: number | null;
  /** Part of the turns that ended with points left and nothing paid for, 0 to 1. */
  idleTurnShare: number | null;
  /** Part of the turns that ended with a basic attack passed up, 0 to 1; null also when nobody wrote it down. */
  attacksPassedShare: number | null;
}

const over = (part: number | null, whole: number): number | null =>
  part === null || whole <= 0 ? null : part / whole;

export const pointRates = (use: ActionPointUse): PointRates => ({
  availablePerTurn: over(use.available, use.turns),
  spentPerTurn: over(use.spent, use.turns),
  unspentShare: over(use.unspent, use.available),
  attacksPerTurn: over(use.basicAttacks, use.turns),
  skillsPerTurn: over(use.skillUses, use.turns),
  actionsPerTurn: over(use.basicAttacks + use.skillUses, use.turns),
  idleTurnShare: over(use.idleTurns, use.turns),
  attacksPassedShare: over(use.attacksPassed, use.turns),
});

/** Action points over the fights of a pairing: the totals, and what they come to per turn. */
export type ActionPointSummary = ActionPointUse & PointRates;

export const summarizePoints = (uses: readonly ActionPointUse[]): ActionPointSummary => {
  const total = sumPoints(uses);
  return { ...total, ...pointRates(total) };
};

/** A turn while its events are read. */
interface TurnInProgress {
  unit: UnitId;
  /** Points left, as the events say. */
  points: number;
  /**
   * A decrease nothing has explained yet: where it is in the events, and
   * whether a status that changes points came right before it.
   */
  pending: { amount: number; at: number; afterStatus: boolean } | null;
  /** The unit has used a skill this turn: its strikes may belong to that skill. */
  inSkill: boolean;
  /** A payoff of the unit held since its last skill: the next increase is its refund. */
  paidOff: boolean;
  /** The unit paid for something this turn. */
  acted: boolean;
  /** The turn is in the unit's `turns` already. */
  counted: boolean;
}

/**
 * What every unit did with its action points, from a fight's events. Units
 * that never started a turn are left out. `attacksPassed` is null and `stalls` 0:
 * the events do not hold them (see `FightNotes`).
 */
export function actionPointUse(
  events: readonly CombatEvent[],
  content?: Content,
): Map<UnitId, ActionPointUse> {
  const uses = new Map<UnitId, ActionPointUse>();
  const useOf = (unit: UnitId): ActionPointUse => {
    let use = uses.get(unit);
    if (!use) {
      use = { ...noPoints(), attacksPassed: null };
      uses.set(unit, use);
    }
    return use;
  };

  // Without the data no status is taken to change action points: a decrease
  // nothing follows (a stun) is still read as taken by a status.
  const statuses = content ? indexContent(content).statuses : undefined;
  const changesPoints = (id: string): boolean => {
    const status = statuses?.get(id);
    return (
      status !== undefined &&
      (status.flags?.includes("stun") === true ||
        (status.rules ?? []).some((rule) => rule.type === "actionPoints"))
    );
  };

  let turn: TurnInProgress | null = null;
  const played = (use: ActionPointUse, current: TurnInProgress): void => {
    if (!current.counted) use.turns++;
    current.counted = true;
  };
  /** The turn stops being read. `ended`: by `turnEnded`, so what is left was left by choice. */
  const close = (ended: boolean): void => {
    if (!turn) return;
    if (ended) {
      const use = useOf(turn.unit);
      played(use, turn);
      use.unspent += turn.points;
      use.available += turn.points;
      if (!turn.acted && turn.points > 0) use.idleTurns++;
    }
    turn = null;
  };
  const pay = (use: ActionPointUse, current: TurnInProgress): void => {
    if (current.pending) {
      use.spent += current.pending.amount;
      use.available += current.pending.amount;
    }
    current.pending = null;
    current.acted = true;
    played(use, current);
  };

  let previous: CombatEvent | undefined;
  for (const [at, event] of events.entries()) {
    switch (event.type) {
      case "turnStarted":
        // A turn with no `turnEnded` before the next one starts was cut short.
        close(false);
        useOf(event.unit);
        turn = {
          unit: event.unit,
          points: event.actionPoints,
          pending: null,
          inSkill: false,
          paidOff: false,
          acted: false,
          counted: false,
        };
        break;
      case "turnEnded":
        if (turn?.unit === event.unit) close(true);
        break;
      case "combatEnded":
        close(false);
        break;
      case "actionPointsChanged": {
        if (turn?.unit !== event.unit) break;
        const delta = event.actionPoints - turn.points;
        turn.points = event.actionPoints;
        const afterStatus =
          previous !== undefined &&
          (previous.type === "statusApplied" || previous.type === "statusExpired") &&
          previous.unit === event.unit &&
          changesPoints(previous.status);
        if (delta < 0) {
          // An older decrease nothing claimed was taken by a status: simply gone.
          turn.pending = { amount: -delta, at, afterStatus };
        } else if (delta > 0 && turn.paidOff && !afterStatus) {
          useOf(event.unit).refunded += delta;
          turn.paidOff = false;
        }
        break;
      }
      case "skillUsed": {
        if (turn?.unit !== event.unit) break;
        // A skill's cost is announced right before it, or before the mana it also costs.
        const costAt = previous?.type === "manaChanged" ? at - 2 : at - 1;
        if (turn.pending?.at !== costAt) turn.pending = null;
        pay(useOf(event.unit), turn);
        useOf(event.unit).skillUses++;
        turn.inSkill = true;
        turn.paidOff = false;
        break;
      }
      case "attacked":
        if (turn?.unit !== event.unit || !turn.pending) break;
        // Points a status took in the middle of a skill are not the price of its next strike.
        if (turn.pending.afterStatus && turn.inSkill) break;
        pay(useOf(event.unit), turn);
        useOf(event.unit).basicAttacks++;
        turn.inSkill = false;
        break;
      case "paidOff":
        if (turn?.unit === event.unit) turn.paidOff = true;
        break;
      default:
        break;
    }
    previous = event;
  }
  return uses;
}
