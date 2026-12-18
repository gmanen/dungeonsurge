/**
 * A dungeon run in the client: the `RunState` from the rules core, every
 * event so far and the log, changed only by `send` (which goes through
 * `applyRunCommand`). No DOM and no rules: the core accepts or refuses, in a
 * sentence.
 */
import type { Content } from "@dungeonsurge/content";
import {
  applyRunCommand,
  type RunCommand,
  type RunEvent,
  type RunResult,
  type RunState,
} from "@dungeonsurge/core";
import { describeRunEvent } from "./log.ts";

export type RunApply = (content: Content, state: RunState, command: RunCommand) => RunResult;

export interface RunLogLine {
  id: number;
  text: string;
  type: RunEvent["type"];
}

export interface RunSession {
  readonly state: RunState;
  /** Every event since the run began, oldest first. */
  readonly events: readonly RunEvent[];
  /** Every command the core accepted, oldest first. */
  readonly commands: readonly RunCommand[];
  readonly log: readonly RunLogLine[];
  /** The events of the last accepted command: what just happened (the loot of a fight...). */
  readonly last: readonly RunEvent[];
  /** The last refusal, until the next command: the core's sentence. */
  readonly refusal: string | null;
  /** Sends a command. The state changes only when the core accepts it. */
  send(command: RunCommand): RunResult;
}

const LOG_LIMIT = 300;

export function createRunSession(
  content: Content,
  start: RunState,
  apply: RunApply = applyRunCommand,
): RunSession {
  let state = start;
  const events: RunEvent[] = [];
  const commands: RunCommand[] = [];
  const log: RunLogLine[] = [];
  let last: RunEvent[] = [];
  let refusal: string | null = null;
  let nextId = 1;

  return {
    get state() {
      return state;
    },
    events,
    commands,
    log,
    get last() {
      return last;
    },
    get refusal() {
      return refusal;
    },
    send(command) {
      let result: RunResult;
      try {
        result = apply(content, state, command);
      } catch (error) {
        result = {
          ok: false,
          error: `That did not work: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      if (!result.ok) {
        refusal = result.error;
        return result;
      }
      refusal = null;
      state = result.state;
      commands.push(command);
      last = result.events;
      for (const event of result.events) {
        events.push(event);
        log.push({ id: nextId++, text: describeRunEvent(content, state, event), type: event.type });
      }
      if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
      return result;
    },
  };
}
