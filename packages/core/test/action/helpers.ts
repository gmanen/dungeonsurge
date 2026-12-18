/** Helpers for real-time fight tests. Built on the turn-engine helpers in ../helpers.ts. */
import type { Content } from "@dungeonsurge/content";
import {
  createActionFight,
  hex,
  stepAction,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type StepOptions,
} from "../../src/index.ts";
import { spec, sureContent as baseContent, type Placement } from "../helpers.ts";

/**
 * The tuning these tests state their rules with (a turn of 3 s, 3 movement =
 * 2.4 hexes/s...), so that retuning `rules.action` in the data does not
 * rewrite the rules' tests. Tests of the data's own numbers read the data.
 */
export const TEST_ACTION_RULES: Content["rules"]["action"] = {
  tickSeconds: 0.05,
  secondsPerTurn: 3,
  speed: { perMovement: 0.8 },
  actionPoints: { bankTurns: 1, secondsPerPoint: 0.5 },
  windup: { base: 0.1, perAp: 0.05, area: 0, monsterFactor: 2 },
  dodge: { hexes: 2, seconds: 0.25, cooldown: 2 },
  hitRoll: false,
  aiThinkSeconds: 0.25,
};

const pinnedCache = new WeakMap<Content, Content>();
/** `c` with the action tuning of these tests. */
export function pinned(c: Content): Content {
  let out = pinnedCache.get(c);
  if (!out) {
    out = { ...c, rules: { ...c.rules, action: TEST_ACTION_RULES } };
    pinnedCache.set(c, out);
  }
  return out;
}

/** The sure-hit test content with the tests' action tuning. */
export const sureContent = pinned(baseContent);

/** Starts a real-time fight on an empty arena (ids p1, p2... and m1, m2... as in `startFight`). */
export function actionFight(
  units: Placement[],
  options: {
    seed?: number;
    radius?: number;
    blocked?: Array<[number, number]>;
    content?: Content;
  } = {},
): ActionState {
  return createActionFight(pinned(options.content ?? baseContent), {
    seed: options.seed ?? 1,
    arenaRadius: options.radius ?? 5,
    blocked: (options.blocked ?? []).map(([q, r]) => hex(q, r)),
    units: units.map((u) => ({ spec: spec(u.spec), team: u.team, position: hex(...u.at) })),
  }).state;
}

/**
 * Plays `seconds` of the fight. `input` is the input of every step, or a
 * function of the state giving it. By default nobody is on the AI, so units
 * only do what the test tells them. Stops early when the fight ends.
 */
export function play(
  state: ActionState,
  seconds: number,
  input: ActionInput | ((s: ActionState) => ActionInput) = {},
  options: StepOptions & { content?: Content } = {},
): { state: ActionState; events: Array<ActionEvent & { time: number }> } {
  const c = pinned(options.content ?? baseContent);
  const events: Array<ActionEvent & { time: number }> = [];
  const end = state.time + seconds - 1e-6;
  // A finished fight no longer advances.
  while (state.time < end && state.combat.winner === null) {
    const step = stepAction(c, state, typeof input === "function" ? input(state) : input, {
      aiUnits: [],
      ...options,
    });
    state = step.state;
    events.push(...step.events.map((e) => ({ ...e, time: state.time })));
  }
  return { state, events };
}

/** One step with an input, for the unit `controls` (default: the player's character). */
export function once(
  state: ActionState,
  input: ActionInput,
  options: StepOptions & { content?: Content } = {},
): { state: ActionState; events: Array<ActionEvent & { time: number }> } {
  return play(state, sureContent.rules.action.tickSeconds, input, options);
}

/** Events of one type, typed. */
export function ofType<T extends ActionEvent["type"]>(
  events: ActionEvent[],
  type: T,
): Array<Extract<ActionEvent, { type: T }>> {
  return events.filter((e): e is Extract<ActionEvent, { type: T }> => e.type === type);
}

/** The test content with some of the tests' action tuning changed (kept as it is by the helpers). */
export function withActionRules(change: Partial<Content["rules"]["action"]>): Content {
  const out = {
    ...baseContent,
    rules: { ...baseContent.rules, action: { ...TEST_ACTION_RULES, ...change } },
  };
  pinnedCache.set(out, out);
  return out;
}
