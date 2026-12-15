import type { Content } from "@dungeonsurge/content";
import { createRng, type Rng } from "../rng.ts";
import type { CombatEvent, CombatState, UnitId } from "./types.ts";

/**
 * What rule code works with while one command resolves: a private, mutable
 * copy of the state, the seeded generator and the list of events so far.
 * Never leaves the engine; callers only see the finished state and events.
 */
export interface Ctx {
  readonly content: Content;
  readonly state: CombatState;
  readonly rng: Rng;
  readonly events: CombatEvent[];
  /**
   * The unit whose turn is in progress, or null between turns (while one turn
   * ends and the next unit's start-of-turn effects resolve).
   */
  acting: UnitId | null;
}

/** Deep copy through JSON. Also proves the state stays plain data. */
export const cloneState = (state: CombatState): CombatState =>
  JSON.parse(JSON.stringify(state)) as CombatState;

export function beginCtx(content: Content, state: CombatState): Ctx {
  const copy = cloneState(state);
  return {
    content,
    state: copy,
    rng: createRng({ state: copy.rngState }),
    events: [],
    acting: copy.winner === null && copy.turn ? copy.turn.unit : null,
  };
}

/** Stores the generator's state back so the next command continues the sequence. */
export function finishCtx(ctx: Ctx): { state: CombatState; events: CombatEvent[] } {
  ctx.state.rngState = ctx.rng.state;
  return { state: ctx.state, events: ctx.events };
}
