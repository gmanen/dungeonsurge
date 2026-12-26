/** Time passing in a run: exploring, or the fight in progress. */
import type { Content } from "@dungeonsurge/content";
import type { Hands } from "../combat/auto.ts";
import { createRng } from "../rng.ts";
import { stepExplore } from "./explore.ts";
import { stepFight } from "./fight.ts";
import { addMinutes, draft, round, type Ctx } from "./shared.ts";
import type { RunInput, RunState, RunStep } from "./types.ts";

export interface StepOptions {
  /** The leader fights by itself (simulations, tests), if need be with clumsier hands. */
  autoLeader?: boolean | Hands;
  /** How many `combat.tickSeconds` pass, with the same input held (default 1). */
  ticks?: number;
}

export function stepRun(
  content: Content,
  state: RunState,
  input: RunInput,
  options: StepOptions = {},
): RunStep {
  if (state.outcome !== null) return { state, events: [] };
  const { ticks = 1, autoLeader = false } = options;
  const ctx: Ctx = {
    content,
    s: draft(state),
    rng: createRng({ state: state.rngState }),
    events: [],
  };
  const dt = content.combat.tickSeconds * ticks;
  if (ctx.s.fight) stepFight(ctx, input, { ticks, autoLeader });
  else stepExplore(ctx, input, dt);
  ctx.s.time = round(ctx.s.time + dt);
  addMinutes(ctx, dt * content.rules.run.explore.minutesPerSecond);
  ctx.s.rngState = ctx.rng.state;
  return { state: ctx.s, events: ctx.events };
}
