/**
 * An action fight in the client: the state from the engine, advanced one
 * fixed step at a time with the player's input, and what the screen needs to
 * show about it (log, refusals). No DOM and no rules: the engine decides.
 */
import type { Content } from "@dungeonsurge/content";
import {
  createActionFight,
  encounterSetup,
  stepAction,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type ActionStep,
  type UnitId,
} from "@dungeonsurge/core";
import type { LogEntry } from "../fight/state.ts";
import { createNames } from "../names.ts";
import { unitPart } from "../rules.ts";
import type { FightChoice } from "../setup/model.ts";
import type { Act } from "./aim.ts";
import { blend, tick, type Clock } from "./clock.ts";
import { describeActionEvent } from "./log.ts";

/** Options the screen passes to the engine for a step. */
export interface StepOptions {
  /** The AI plays the player's character too (the screen's Autoplay). */
  autoLeader?: boolean;
}

/**
 * `stepAction` with its options. The engine takes `{ autoLeader }` as a 4th
 * argument; an engine without it simply ignores it (the leader then stands).
 */
export type Stepper = (
  content: Content,
  state: ActionState,
  input: ActionInput,
  options?: StepOptions,
) => ActionStep;

const engineStep: Stepper = stepAction as Stepper;

/** The most log lines kept. */
const LOG_LIMIT = 400;

export interface Refusal {
  id: number;
  text: string;
  /** Fight time it was refused at. */
  time: number;
}

export interface ActionFight {
  readonly content: Content;
  readonly choice: FightChoice;
  /** The state now, and the one a step before (to draw between the two). */
  readonly state: ActionState;
  readonly previous: ActionState;
  /** How far the frame is between `previous` and `state` (0 to 1): to draw movement smoothly. */
  readonly blend: number;
  readonly leaderId: UnitId | null;
  readonly events: readonly ActionEvent[];
  readonly log: readonly LogEntry[];
  /** Every input sent to the engine with an act in it, oldest first. */
  readonly acts: readonly Act[];
  readonly refusal: Refusal | null;
  readonly paused: boolean;
  readonly auto: boolean;
  readonly over: boolean;
  setPaused(on: boolean): void;
  setAuto(on: boolean): void;
  /** Sends an act with the next step. One act a step; the others wait their turn. */
  queue(act: Act): void;
  /** Runs one step with `input` (plus a queued act). Returns its events. Nothing while paused or over. */
  step(input?: ActionInput): ActionEvent[];
  /** Turns a frame's real seconds into steps; `input` is asked once per step. Returns the events. */
  advance(seconds: number, input: () => ActionInput): ActionEvent[];
  /** Called after every step with its events, and when pause or auto change. */
  subscribe(listener: (events: readonly ActionEvent[]) => void): () => void;
}

export function startActionFight(
  content: Content,
  choice: FightChoice,
  options: { auto?: boolean; stepper?: Stepper } = {},
): ActionFight {
  const stepper = options.stepper ?? engineStep;
  const opening = createActionFight(content, encounterSetup(content, choice));
  let state = opening.state;
  let previous = state;
  const events: ActionEvent[] = [...opening.events];
  const log: LogEntry[] = [];
  const acts: Act[] = [];
  const pending: Act[] = [];
  const listeners = new Set<(events: readonly ActionEvent[]) => void>();
  const clock: Clock = { carry: 0 };
  let paused = false;
  let auto = options.auto ?? false;
  let refusal: Refusal | null = null;
  let nextId = 1;

  const leaderId =
    Object.values(state.combat.units).find((u) => unitPart(u) === "leader")?.id ?? null;

  function record(batch: readonly ActionEvent[], before: ActionState): void {
    const names = createNames(content, before.combat);
    const earlier: ActionEvent[] = [];
    for (const event of batch) {
      events.push(event);
      if (event.type === "refused" && event.unit === leaderId) {
        refusal = { id: nextId++, text: event.error, time: state.time };
      }
      const line = describeActionEvent(event, names, earlier);
      earlier.push(event);
      if (line) log.push({ ...line, id: nextId++ });
    }
    if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
  }
  record(opening.events, state);

  const notify = (batch: readonly ActionEvent[]): void => {
    for (const listener of [...listeners]) listener(batch);
  };

  function stepOnce(input: ActionInput): ActionEvent[] {
    if (paused || state.combat.winner !== null) return [];
    const act = pending.shift();
    const sent: ActionInput = act ? { ...input, act } : { ...input };
    if (sent.act) acts.push(sent.act);
    const before = state;
    const result = auto
      ? stepper(content, state, sent, { autoLeader: true })
      : stepper(content, state, sent);
    previous = before;
    state = result.state;
    record(result.events, before);
    return result.events;
  }

  const fight: ActionFight = {
    content,
    choice,
    get state() {
      return state;
    },
    get previous() {
      return previous;
    },
    get blend() {
      return paused ? 1 : blend(clock, content.rules.action.tickSeconds);
    },
    leaderId,
    events,
    log,
    acts,
    get refusal() {
      return refusal;
    },
    get paused() {
      return paused;
    },
    get auto() {
      return auto;
    },
    get over() {
      return state.combat.winner !== null;
    },
    setPaused(on) {
      if (paused === on) return;
      paused = on;
      clock.carry = 0;
      notify([]);
    },
    setAuto(on) {
      if (auto === on) return;
      auto = on;
      notify([]);
    },
    queue(act) {
      if (paused || state.combat.winner !== null) return;
      // A held key or a burst of clicks must not pile up blows for seconds to come.
      if (pending.length < 2) pending.push(act);
    },
    step(input = {}) {
      const batch = stepOnce(input);
      notify(batch);
      return batch;
    },
    advance(seconds, input) {
      const steps = paused ? 0 : tick(clock, seconds, content.rules.action.tickSeconds);
      const all: ActionEvent[] = [];
      for (let i = 0; i < steps; i++) all.push(...stepOnce(input()));
      if (steps > 0) notify(all);
      return all;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return fight;
}
