/**
 * A dungeon run in the client: the `RunState` from the rules core, every
 * event so far and the run log. It changes only by `step` (time passes,
 * `stepRun`) and `send` (an out-of-combat command, `applyRunCommand`). What
 * the party sees and what is lit are read from the core once per state.
 * No DOM and no rules: the core accepts or refuses, in a sentence.
 */
import type { Content } from "@dungeonsurge/content";
import type {
  HexKey,
  RunCommand,
  RunEvent,
  RunInput,
  RunResult,
  RunState,
  RunStep,
  StepOptions,
} from "@dungeonsurge/core";
import { realRunCore, type RunCore } from "./core.ts";
import { describeRunEvent } from "./log.ts";

export interface RunLogLine {
  id: number;
  text: string;
  type: RunEvent["type"];
}

export interface RunSession {
  readonly content: Content;
  readonly core: RunCore;
  readonly state: RunState;
  /** Every event since the run began, oldest first. */
  readonly events: readonly RunEvent[];
  readonly log: readonly RunLogLine[];
  /** The last refusal, until the next accepted command: the core's sentence. */
  readonly refusal: string | null;
  /** Sends a command. The state changes only when the core accepts it. */
  send(command: RunCommand): RunResult;
  /** Time passes with this input, by one tick unless `options` say more. Its events. */
  step(input: RunInput, options?: StepOptions): RunStep;
  /** The hexes the party sees now (the same set until the state changes). */
  visible(): ReadonlySet<HexKey>;
  /** The hexes lit now. */
  lit(): ReadonlySet<HexKey>;
  /** The explored hexes as a set. */
  explored(): ReadonlySet<HexKey>;
  /** Called after every accepted change with its events. Returns the way to stop. */
  subscribe(listener: (events: readonly RunEvent[]) => void): () => void;
}

const LOG_LIMIT = 300;

/** Remembers a value computed from the run state until the state changes. */
function perState<T>(compute: (state: RunState) => T): (state: RunState) => T {
  let at: RunState | null = null;
  let value: T;
  return (state) => {
    if (state !== at) {
      value = compute(state);
      at = state;
    }
    return value;
  };
}

export function createRunSession(
  content: Content,
  start: RunState,
  core: RunCore = realRunCore,
): RunSession {
  let state = start;
  const events: RunEvent[] = [];
  const log: RunLogLine[] = [];
  let refusal: string | null = null;
  let nextId = 1;
  const listeners = new Set<(events: readonly RunEvent[]) => void>();

  const visible = perState((s) => core.visibleHexes(content, s));
  const lit = perState((s) => core.litHexes(content, s));
  // The explored list grows; the set is rebuilt only when it did.
  let exploredFrom: readonly HexKey[] | null = null;
  let exploredSet = new Set<HexKey>();

  function take(next: RunState, batch: readonly RunEvent[]): void {
    const before = state;
    state = next;
    for (const event of batch) {
      events.push(event);
      const text = describeRunEvent(content, before, state, event);
      if (text !== null) log.push({ id: nextId++, text, type: event.type });
    }
    if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
    for (const listener of [...listeners]) listener(batch);
  }

  return {
    content,
    core,
    get state() {
      return state;
    },
    events,
    log,
    get refusal() {
      return refusal;
    },
    send(command) {
      let result: RunResult;
      try {
        result = core.applyRunCommand(content, state, command);
      } catch (error) {
        result = {
          ok: false,
          error: `That did not work: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      if (!result.ok) {
        refusal = result.error;
        for (const listener of [...listeners]) listener([]);
        return result;
      }
      refusal = null;
      take(result.state, result.events);
      return result;
    },
    step(input, options) {
      if (state.outcome !== null) return { state, events: [] };
      const result = core.stepRun(content, state, input, options);
      if (result.state !== state || result.events.length > 0) take(result.state, result.events);
      return result;
    },
    visible: () => visible(state),
    lit: () => lit(state),
    explored() {
      if (state.explored !== exploredFrom) {
        exploredFrom = state.explored;
        exploredSet = new Set(state.explored);
      }
      return exploredSet;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
