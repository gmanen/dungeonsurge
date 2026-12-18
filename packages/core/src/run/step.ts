/** Time passing in a run: one step of exploring or of the fight in progress. */
import type { Content } from "@dungeonsurge/content";
import { createRng } from "../rng.ts";
import { stepExplore } from "./explore.ts";
import { stepFight } from "./fight.ts";
import { addMinutes, draft, round, type Ctx } from "./shared.ts";
import type { RunInput, RunState, RunStep } from "./types.ts";

/** Whether the run is paused now: the fight's pause in a fight, the exploring pause otherwise. */
export const isPaused = (state: RunState): boolean =>
  state.fight ? state.fight.action.paused === true : state.paused === true;

/** The run paused or going on (D32): sets the fight's pause in a fight, the exploring pause otherwise. */
export function withPaused(state: RunState, paused: boolean): RunState {
  if (isPaused(state) === paused) return state;
  if (state.fight) {
    return { ...state, fight: { ...state.fight, action: { ...state.fight.action, paused } } };
  }
  return { ...state, paused };
}

export function stepRun(
  content: Content,
  state: RunState,
  input: RunInput,
  options: { autoLeader?: boolean } = {},
): RunStep {
  if (state.outcome !== null) return { state, events: [] };
  const start = input.pause === undefined ? state : withPaused(state, input.pause);
  if (isPaused(start)) return { state: start, events: [] };

  const ctx: Ctx = {
    content,
    s: draft(start),
    rng: createRng({ state: start.rngState }),
    events: [],
  };
  const dt = content.rules.action.tickSeconds;
  if (ctx.s.fight) stepFight(ctx, input, options);
  else stepExplore(ctx, input);
  ctx.s.time = round(ctx.s.time + dt);
  addMinutes(ctx, dt * content.rules.run.explore.minutesPerSecond);
  ctx.s.rngState = ctx.rng.state;
  return { state: ctx.s, events: ctx.events };
}
