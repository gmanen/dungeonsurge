/**
 * An action fight in the client: the state from the engine, advanced one
 * fixed step at a time with the player's input, and what the screen needs to
 * show about it (log, refusals). No DOM and no rules: the engine decides.
 */
import type { Content } from "@dungeonsurge/content";
import {
  createActionFight,
  encounterSetup,
  hexEquals,
  payoffCallout,
  setupCallout,
  stepAction,
  walkWay,
  worldToHex,
  type Callout,
  type Hex,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type ActionStep,
  type CombatSetup,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { calloutLine } from "../callouts.ts";
import type { LogEntry } from "../fight/state.ts";
import { createNames } from "../names.ts";
import { unitPart } from "../rules.ts";
import type { FightChoice } from "../setup/model.ts";
import type { Act } from "./aim.ts";
import { blend, tick, type Clock } from "./clock.ts";
import type { StepSeen } from "./autopause.ts";
import { describeActionEvent } from "./log.ts";
import {
  addOrder,
  droppedSentence,
  makeOrder,
  readiness,
  steer,
  type Order,
  type OrderMode,
} from "./orders.ts";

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

const engineStep: Stepper = stepAction;

/** The most log lines kept. */
const LOG_LIMIT = 400;
/** A character says at most one setup line in this many seconds of fight. */
export const SETUP_LINE_SECONDS = 4;
/** ... and one payoff line in this many. */
export const PAYOFF_LINE_SECONDS = 2;
/** Walking towards a target or a point with no headway for this long: it gives up. */
const STUCK_SECONDS = 2;

export interface Refusal {
  id: number;
  text: string;
  /** Fight time it was refused at. */
  time: number;
}

/** A callout said in the fight, at what fight time. */
export interface SaidCallout extends Callout {
  id: number;
  time: number;
}

/** Decides after each step whether the fight pauses by itself: the reason, or null. */
export type AutoPauseCheck = (seen: StepSeen) => string | null;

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
  /** Why the fight paused by itself; null when the player paused it, or it runs. */
  readonly pauseReason: string | null;
  readonly auto: boolean;
  readonly over: boolean;
  /** Fight seconds per real second (0.5, 0.75, 1). */
  readonly speed: number;
  /** The action queue: orders waiting for the engine, the next first. */
  readonly orders: readonly Order[];
  /** Where the player's character walks to, in world units; null when it does not. */
  readonly walkTo: Vec | null;
  /** What characters said (callouts), oldest first. */
  readonly callouts: readonly SaidCallout[];
  setPaused(on: boolean, reason?: string | null): void;
  setAuto(on: boolean): void;
  setSpeed(speed: number): void;
  setAutoPause(check: AutoPauseCheck | null): void;
  /**
   * Gives an order: it replaces the queue, or is added at its end. It goes to
   * the engine as soon as the engine can take it. Returns why not, or null.
   */
  order(act: Act, mode?: OrderMode): string | null;
  /** Sends an act with the next step, replacing the queue: `order(act, "replace")`. */
  queue(act: Act): void;
  /** Empties the queue and drops the walk order. */
  clearOrders(): void;
  /** Walk to a point (world units), or stop walking with null. "replace" also empties the queue. */
  setWalkTo(point: Vec | null, mode?: OrderMode): void;
  /** Runs one step with `input` (plus the queue's next order). Returns its events. Nothing while paused or over. */
  step(input?: ActionInput): ActionEvent[];
  /** Turns a frame's real seconds into steps, at the game speed; `input` is asked once per step. */
  advance(seconds: number, input: () => ActionInput): ActionEvent[];
  /** Called after every step with its events, and when pause, auto, speed or the queue change. */
  subscribe(listener: (events: readonly ActionEvent[]) => void): () => void;
}

export function startActionFight(
  content: Content,
  choice: FightChoice,
  options: {
    auto?: boolean;
    stepper?: Stepper;
    speed?: number;
    /** The fight laid out already: wins over the encounter of `choice`. */
    setup?: CombatSetup;
    /**
     * A fight already running (one in place in a dungeon run): the screen
     * picks it up as it is, and `stepper` moves it on. Wins over `setup`.
     */
    initial?: ActionState;
  } = {},
): ActionFight {
  const stepper = options.stepper ?? engineStep;
  const opening: ActionStep = options.initial
    ? { state: options.initial, events: [] }
    : createActionFight(content, options.setup ?? encounterSetup(content, choice));
  let state = opening.state;
  let previous = state;
  const events: ActionEvent[] = [...opening.events];
  const log: LogEntry[] = [];
  const acts: Act[] = [];
  const callouts: SaidCallout[] = [];
  let orders: Order[] = [];
  let walkTo: Vec | null = null;
  const listeners = new Set<(events: readonly ActionEvent[]) => void>();
  const clock: Clock = { carry: 0 };
  let paused = false;
  let pauseReason: string | null = null;
  let auto = options.auto ?? false;
  let speed = options.speed ?? 1;
  let autoPause: AutoPauseCheck | null = null;
  let refusal: Refusal | null = null;
  let nextId = 1;
  /** When each unit last said a line of each kind (fight time). */
  const lastSaid = new Map<string, number>();
  /** Where the leader was when it last made headway on a walk. */
  let headway: { at: Vec; time: number } | null = null;

  const leaderId =
    Object.values(state.combat.units).find((u) => unitPart(u) === "leader")?.id ?? null;

  function refuse(text: string): void {
    refusal = { id: nextId++, text, time: state.time };
  }

  function say(callout: Callout | null, names: ReturnType<typeof createNames>): void {
    if (!callout) return;
    const key = `${callout.kind}:${callout.unit}`;
    const gap = callout.kind === "setup" ? SETUP_LINE_SECONDS : PAYOFF_LINE_SECONDS;
    const last = lastSaid.get(key);
    if (last !== undefined && state.time - last < gap - 1e-9) return;
    lastSaid.set(key, state.time);
    callouts.push({ ...callout, id: nextId++, time: state.time });
    log.push({ ...calloutLine(callout, names), id: nextId++ });
  }

  function record(batch: readonly ActionEvent[], before: ActionState): void {
    const names = createNames(content, before.combat);
    const earlier: ActionEvent[] = [];
    for (const event of batch) {
      const pick = events.length;
      events.push(event);
      const line = describeActionEvent(event, names, earlier);
      earlier.push(event);
      if (line) log.push({ ...line, id: nextId++ });
      // What characters say: a setup as its skill starts, a payoff as it lands.
      if (event.type === "castStarted" && event.cast.kind === "skill" && event.cast.skill) {
        say(
          setupCallout(
            content,
            state.combat,
            event.unit,
            event.cast.skill,
            event.cast.target,
            pick,
            (u) => names.unit(u.id),
          ),
          names,
        );
      } else if (event.type === "paidOff") {
        say(
          payoffCallout(content, state.combat, event, pick, (u) => names.unit(u.id)),
          names,
        );
      }
    }
    if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
    if (callouts.length > LOG_LIMIT) callouts.splice(0, callouts.length - LOG_LIMIT);
  }
  record(opening.events, state);

  const notify = (batch: readonly ActionEvent[]): void => {
    for (const listener of [...listeners]) listener(batch);
  };

  /** Walks towards `to`; gives up (returns false) after a while with no headway. */
  function walkTowards(sent: ActionInput, to: Vec, goal: Hex = worldToHex(to)): boolean {
    if (!leaderId) return false;
    const body = state.bodies[leaderId];
    const unit = state.combat.units[leaderId];
    const pos = body?.pos;
    if (!pos || !body || !unit) return false;
    if (!headway || Math.hypot(pos.x - headway.at.x, pos.y - headway.at.y) > 0.3) {
      headway = { at: { ...pos }, time: state.time };
    } else if (state.time - headway.time > STUCK_SECONDS) {
      headway = null;
      return false;
    }
    // Round walls along the shortest way, then straight to the point in the last hex.
    const way =
      (hexEquals(unit.position, goal) ? null : walkWay(state.combat, unit, body, goal)) ??
      steer(pos, to, 0);
    if (way) sent.move = way;
    return true;
  }

  /** The queue's next order and the walk order, added to the player's input for this step. */
  function plan(input: ActionInput): { sent: ActionInput; order: Order | null } {
    const sent: ActionInput = { ...input };
    if (auto || !leaderId) return { sent, order: null };
    const leader = state.combat.units[leaderId];
    if (!leader || leader.downed) {
      orders = [];
      walkTo = null;
      return { sent, order: null };
    }
    const walking = sent.move !== undefined && (sent.move.x !== 0 || sent.move.y !== 0);
    let steering = false;
    let order: Order | null = null;
    const head = orders[0];
    if (head) {
      const names = createNames(content, state.combat);
      const ready = readiness(content, state, leaderId, head, names.unit);
      if (ready.kind === "send") {
        sent.act = ready.act;
        order = head;
      } else if (ready.kind === "drop") {
        orders = orders.slice(1);
        refuse(droppedSentence(content, head, ready.error));
      } else if (ready.kind === "approach" && !walking) {
        steering = true;
        if (!walkTowards(sent, ready.to, ready.hex)) {
          orders = orders.slice(1);
          refuse(droppedSentence(content, head, `${leader.name} cannot find a way to the target.`));
        }
      }
      for (const waiting of orders) if (waiting !== order) waiting.waited = true;
    }
    if (!steering && !walking && walkTo) {
      const pos = state.bodies[leaderId]?.pos;
      if (pos && steer(pos, walkTo) === null) walkTo = null;
      else if (!walkTowards(sent, walkTo)) walkTo = null;
      else steering = true;
    }
    if (!steering) headway = null;
    return { sent, order };
  }

  function stepOnce(input: ActionInput): { batch: ActionEvent[]; queueDone: boolean } {
    if (paused || state.combat.winner !== null) return { batch: [], queueDone: false };
    const { sent, order } = plan(input);
    if (sent.act) acts.push(sent.act);
    const before = state;
    const result = auto
      ? stepper(content, state, sent, { autoLeader: true })
      : stepper(content, state, sent);
    previous = before;
    state = result.state;
    record(result.events, before);

    let queueDone = false;
    for (const event of result.events) {
      if (event.type === "refused" && event.unit === leaderId) {
        if (order && orders[0] === order) {
          orders = orders.slice(1);
          refuse(droppedSentence(content, order, event.error));
        } else {
          refuse(event.error);
        }
      }
    }
    const started = result.events.some(
      (e) => (e.type === "castStarted" || e.type === "dodged") && e.unit === leaderId,
    );
    if (order && started && orders[0] === order) {
      orders = orders.slice(1);
      queueDone = orders.length === 0;
    }
    return { batch: result.events, queueDone };
  }

  /** One step, then the auto-pause check. True when the fight paused by itself. */
  function stepChecked(input: ActionInput, into: ActionEvent[]): boolean {
    const before = state;
    const { batch, queueDone } = stepOnce(input);
    into.push(...batch);
    if (before === state || !autoPause) return false;
    const reason = autoPause({ events: batch, before, after: state, queueDone });
    if (reason === null) return false;
    paused = true;
    pauseReason = reason;
    clock.carry = 0;
    return true;
  }

  function give(order: Order, mode: OrderMode): string | null {
    // Given during a pause or behind another order, it is queued: a refusal will say so.
    if (paused || (mode === "append" && orders.length > 0)) order.waited = true;
    const next = addOrder(orders, order, mode);
    orders = next.orders;
    if (mode === "replace") walkTo = null;
    notify([]);
    return next.error ?? null;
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
    callouts,
    get refusal() {
      return refusal;
    },
    get paused() {
      return paused;
    },
    get pauseReason() {
      return pauseReason;
    },
    get auto() {
      return auto;
    },
    get over() {
      return state.combat.winner !== null;
    },
    get speed() {
      return speed;
    },
    get orders() {
      return orders;
    },
    get walkTo() {
      return walkTo;
    },
    setPaused(on, reason = null) {
      if (paused === on) return;
      paused = on;
      pauseReason = on ? reason : null;
      clock.carry = 0;
      notify([]);
    },
    setAuto(on) {
      if (auto === on) return;
      auto = on;
      if (on) {
        orders = [];
        walkTo = null;
      }
      notify([]);
    },
    setSpeed(value) {
      if (!(value > 0) || value === speed) return;
      speed = value;
      notify([]);
    },
    setAutoPause(check) {
      autoPause = check;
    },
    order(act, mode = "replace") {
      if (state.combat.winner !== null) return "The fight is over.";
      return give(makeOrder(nextId++, state, act), mode);
    },
    queue(act) {
      fight.order(act, "replace");
    },
    clearOrders() {
      orders = [];
      walkTo = null;
      notify([]);
    },
    setWalkTo(point, mode = "replace") {
      if (mode === "replace") orders = [];
      walkTo = point ? { ...point } : null;
      headway = null;
      notify([]);
    },
    step(input = {}) {
      const batch: ActionEvent[] = [];
      stepChecked(input, batch);
      notify(batch);
      return batch;
    },
    advance(seconds, input) {
      const steps = paused ? 0 : tick(clock, seconds * speed, content.rules.action.tickSeconds);
      const all: ActionEvent[] = [];
      for (let i = 0; i < steps; i++) {
        if (stepChecked(input(), all)) break;
      }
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
