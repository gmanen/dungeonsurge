/**
 * One fight: holds the store, sends commands to the rules core, plays the
 * returned events back, and lets the AI act for the units it controls.
 *
 * No DOM and no Pixi in here: the screen gives it an `Animator`, and tests
 * run it without one.
 */
import type { Content } from "@dungeonsurge/content";
import {
  applyCommand,
  chooseCommand,
  createCombat,
  currentUnit,
  encounterSetup,
  hexEquals,
  skillBlocker,
  skillTargets,
  attackTargets,
  unitAt,
  type CombatEvent,
  type CombatState,
  type Command,
  type CommandResult,
  type Hex,
  type UnitId,
} from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import type { UiMode } from "../highlights.ts";
import { describeEvent, type AnyEvent, type LogLine, type Tone } from "../log.ts";
import { createNames } from "../names.ts";
import { attackBlocker, isPlayerControlled } from "../rules.ts";
import type { FightChoice } from "../setup/model.ts";
import { createStore, type Store } from "../store.ts";
import { AI_DELAY_MS, clampSpeed, eventTiming } from "../timing.ts";
import { applyEvent, openingView } from "../view.ts";

export interface LogEntry extends LogLine {
  id: number;
}

export interface Notice {
  id: number;
  text: string;
  kind: "error" | "info";
}

export interface FightSnapshot {
  choice: FightChoice;
  /** The real fight, as the rules core has it. Queries and commands use this. */
  state: CombatState;
  /** The fight as drawn. Lags behind `state` while events play back. */
  view: CombatState;
  /** Events are playing back; input waits. */
  busy: boolean;
  mode: UiMode;
  hoverHex: Hex | null;
  /** Unit hovered outside the arena (the turn order strip). */
  hoverUnit: UnitId | null;
  /** Unit pinned in the inspect panel. */
  selected: UnitId | null;
  /** The AI also plays the party. */
  auto: boolean;
  speed: number;
  log: LogEntry[];
  /** The latest refusal or hint for the player. */
  notice: Notice | null;
}

/** Draws events as they play. The Pixi renderer is one; tests use none. */
export interface Animator {
  /** Starts animating one event. `before` and `after` are the view around it. */
  animate(event: AnyEvent, before: CombatState, after: CombatState, durationMs: number): void;
  /** Drops running animations: playback was skipped. */
  reset(): void;
}

export interface FightDeps {
  content: Content;
  animator?: Animator;
  /** Resolves after `ms` milliseconds. Tests pass one that resolves at once. */
  wait?: (ms: number) => Promise<void>;
}

export interface Fight {
  readonly store: Store<FightSnapshot>;
  /** Plays the opening events (round 1, first turn). Call once, after subscribing. */
  start(): void;

  // What the person at the keyboard does.
  hover(hex: Hex | null): void;
  hoverUnit(id: UnitId | null): void;
  click(hex: Hex): void;
  select(id: UnitId | null): void;
  chooseAttack(): void;
  chooseSkill(skillId: string): void;
  /** Uses the chosen action on its only possible target. */
  confirm(): void;
  cancel(): void;
  endTurn(): void;
  setAuto(on: boolean): void;
  setSpeed(speed: number): void;

  // Scripting (window.__ds): no animation, returns at once.
  /** Applies a command for the unit whose turn it is. */
  command(command: Command): CommandResult;
  /** Lets the AI pick and apply one command for the unit whose turn it is; null once the fight is over. */
  step(): Command | null;
  /** Steps until the fight is over. */
  runToEnd(maxCommands?: number): CombatState;
  /** Resolves when nothing is playing and the fight waits for the player (or is over). */
  whenIdle(): Promise<void>;
  /** Every event since the fight began. */
  events(): readonly CombatEvent[];
  /** Every command applied since the fight began. */
  commands(): readonly Command[];

  dispose(): void;
}

const MOVE: UiMode = { kind: "move" };
const LOG_LIMIT = 400;
/** An AI that sends this many commands without its turn ending is stopped. */
const AI_COMMANDS_PER_TURN = 60;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Starts a fight. Throws when the encounter or the party cannot be set up. */
export function createFight(
  deps: FightDeps,
  options: { choice: FightChoice; auto?: boolean; speed?: number },
): Fight {
  const { content } = deps;
  const wait = deps.wait ?? sleep;
  const animator: Animator = deps.animator ?? { animate() {}, reset() {} };

  const opening = createCombat(content, encounterSetup(content, options.choice));
  const history: CombatEvent[] = [...opening.events];
  const sent: Command[] = [];

  const store = createStore<FightSnapshot>({
    choice: options.choice,
    state: opening.state,
    view: openingView(opening.state),
    busy: false,
    mode: MOVE,
    hoverHex: null,
    hoverUnit: null,
    selected: null,
    auto: options.auto ?? false,
    speed: clampSpeed(options.speed ?? 1),
    log: [],
    notice: null,
  });

  let disposed = false;
  let started = false;
  let nextId = 1;
  /** The events being played back and how far playback has got. */
  let playback: { events: readonly AnyEvent[]; next: number; final: CombatState } | null = null;
  let playTicket = 0;
  let aiTicket = 0;
  let aiPending = false;
  let aiStreak = { unit: "", round: 0, commands: 0 };
  const idleWaiters: Array<() => void> = [];

  // --- log and notices ------------------------------------------------------

  const entry = (line: LogLine): LogEntry => ({ ...line, id: nextId++ });
  const appendLog = (log: readonly LogEntry[], lines: readonly LogLine[]): LogEntry[] =>
    [...log, ...lines.map(entry)].slice(-LOG_LIMIT);

  function say(text: string, tone: Tone = "system"): void {
    store.set({ log: appendLog(store.get().log, [{ text, tone }]) });
  }

  function notify(text: string, kind: Notice["kind"]): void {
    store.set({ notice: { id: nextId++, text, kind } });
  }

  // --- playback -------------------------------------------------------------

  /** Shows the next event of the playback: log line, view, animation. Returns the wait before the next one. */
  function showNext(animate: boolean): number {
    const p = playback;
    if (!p) return 0;
    const event = p.events[p.next++] as AnyEvent;
    const s = store.get();
    const line = describeEvent(event, createNames(content, s.view));
    const view = applyEvent(s.view, event, p.final);
    const timing = eventTiming(event);
    if (animate) animator.animate(event, s.view, view, timing.anim / s.speed);
    store.set({ view, log: appendLog(s.log, [line]) });
    return timing.advance / s.speed;
  }

  /** Finishes the playback in progress at once: remaining events are logged, the view catches up. */
  function flush(): void {
    const p = playback;
    if (!p) return;
    playback = null;
    playTicket++;
    let view = store.get().view;
    const lines: LogLine[] = [];
    for (const event of p.events.slice(p.next)) {
      lines.push(describeEvent(event, createNames(content, view)));
      view = applyEvent(view, event, p.final);
    }
    animator.reset();
    store.set({ view: p.final, busy: false, log: appendLog(store.get().log, lines) });
  }

  async function play(
    events: readonly AnyEvent[],
    final: CombatState,
    animate: boolean,
  ): Promise<void> {
    flush();
    const ticket = ++playTicket;
    playback = { events, next: 0, final };

    // Movement and actions left are not in the events: when the turn stays
    // with the same unit, show them right away instead of after the animation.
    const view = store.get().view;
    const turnMoves = events.some((e) => e.type === "turnStarted" || e.type === "combatEnded");
    store.set({ busy: true, mode: MOVE, view: turnMoves ? view : { ...view, turn: final.turn } });

    if (animate) {
      while (playback && playback.next < events.length) {
        const pause = showNext(true);
        if (pause > 0) {
          await wait(pause);
          if (disposed || ticket !== playTicket) return;
        }
      }
      playback = null;
      store.set({ view: final, busy: false });
    } else {
      flush();
    }
    settle();
  }

  // --- commands -------------------------------------------------------------

  /** Sends a command to the rules core and, if it is accepted, shows what happened. */
  function run(command: Command, animate: boolean): CommandResult {
    flush();
    let result: CommandResult;
    try {
      result = applyCommand(content, store.get().state, command);
    } catch (error) {
      result = { ok: false, error: `The rules engine failed on that command: ${message(error)}` };
    }
    if (!result.ok) return result;

    sent.push(command);
    history.push(...result.events);
    cancelAi();
    store.set({ state: result.state, notice: null });
    void play(result.events, result.state, animate);
    return result;
  }

  /** The player may give orders: their unit's turn, nothing playing, Auto off. */
  function playerCanAct(): boolean {
    const s = store.get();
    if (s.busy || s.auto || s.state.winner !== null) return false;
    const unit = currentUnit(s.state);
    return unit !== null && isPlayerControlled(unit);
  }

  function submit(command: Command): void {
    const result = run(command, true);
    if (!result.ok) notify(result.error, "error");
  }

  // --- AI -------------------------------------------------------------------

  function aiShouldAct(): boolean {
    const s = store.get();
    if (s.state.winner !== null) return false;
    const unit = currentUnit(s.state);
    return unit !== null && (s.auto || !isPlayerControlled(unit));
  }

  function cancelAi(): void {
    aiTicket++;
    aiPending = false;
  }

  /** Called whenever the fight comes to rest: either the AI acts next, or the player does. */
  function settle(): void {
    if (disposed || store.get().busy) return;
    if (!aiShouldAct()) {
      cancelAi();
      for (const resolve of idleWaiters.splice(0)) resolve();
      return;
    }
    if (aiPending) return;
    const ticket = ++aiTicket;
    aiPending = true;
    void wait(AI_DELAY_MS / store.get().speed).then(() => {
      if (disposed || ticket !== aiTicket) return;
      aiPending = false;
      if (store.get().busy) return; // the end of that playback settles again
      if (aiShouldAct()) aiAct(true);
      else settle();
    });
  }

  /** The command the AI wants, never throwing and never looping for ever. */
  function aiCommand(): Command {
    const state = store.get().state;
    const unit = state.turn?.unit ?? "";
    if (aiStreak.unit !== unit || aiStreak.round !== state.round) {
      aiStreak = { unit, round: state.round, commands: 0 };
    }
    if (++aiStreak.commands > AI_COMMANDS_PER_TURN) {
      say("The AI kept acting without ending its turn; the turn was ended for it.");
      return { type: "endTurn" };
    }
    try {
      return chooseCommand(content, state);
    } catch (error) {
      say(`The AI failed (${message(error)}); the turn was ended for it.`);
      return { type: "endTurn" };
    }
  }

  function aiAct(animate: boolean): Command | null {
    if (store.get().state.winner !== null) return null;
    let command = aiCommand();
    let result = run(command, animate);
    if (!result.ok && command.type !== "endTurn") {
      say(`The AI chose something illegal (${result.error}); the turn was ended for it.`);
      command = { type: "endTurn" };
      result = run(command, animate);
    }
    if (!result.ok) {
      // Nothing more to try: hand the fight back instead of spinning.
      store.set({ auto: false });
      notify(`The AI is stuck: ${result.error}`, "error");
      settle();
      return null;
    }
    return command;
  }

  // --- the public face ------------------------------------------------------

  const fight: Fight = {
    store,

    start() {
      if (started) return;
      started = true;
      void play(opening.events, opening.state, true);
    },

    hover(hex) {
      const current = store.get().hoverHex;
      if (current === hex || (current && hex && hexEquals(current, hex))) return;
      store.set({ hoverHex: hex });
    },

    hoverUnit(id) {
      if (store.get().hoverUnit !== id) store.set({ hoverUnit: id });
    },

    select(id) {
      store.set({ selected: id });
    },

    click(hex) {
      const s = store.get();
      const unit = unitAt(s.view, hex);
      if (!playerCanAct()) {
        if (unit) store.set({ selected: unit.id === s.selected ? null : unit.id });
        return;
      }
      switch (s.mode.kind) {
        case "move":
          if (unit) store.set({ selected: unit.id === s.selected ? null : unit.id });
          else submit({ type: "move", to: hex });
          return;
        case "attack":
          if (unit) submit({ type: "attack", target: unit.id });
          else notify("Click an enemy to attack it, or press Esc to cancel.", "info");
          return;
        case "skill":
          submit({ type: "skill", skill: s.mode.skill, target: hex });
          return;
      }
    },

    chooseAttack() {
      if (!playerCanAct()) return;
      const s = store.get();
      const blocker = attackBlocker(s.state);
      if (blocker !== null) {
        notify(blocker, "error");
      } else if (s.mode.kind === "attack") {
        fight.confirm();
      } else if (attackTargets(s.state).length === 0) {
        notify("No enemy is in reach of a basic attack right now.", "info");
      } else {
        store.set({ mode: { kind: "attack" }, notice: null });
      }
    },

    chooseSkill(skillId) {
      if (!playerCanAct()) return;
      const s = store.get();
      const blocker = skillBlocker(content, s.state, skillId);
      if (blocker !== null) {
        notify(blocker, "error");
      } else if (s.mode.kind === "skill" && s.mode.skill === skillId) {
        fight.confirm();
      } else if (skillTargets(content, s.state, skillId).length === 0) {
        notify(`${skillName(content, skillId)} has no target in reach right now.`, "info");
      } else {
        store.set({ mode: { kind: "skill", skill: skillId }, notice: null });
      }
    },

    confirm() {
      if (!playerCanAct()) return;
      const s = store.get();
      if (s.mode.kind === "skill") {
        const targets = skillTargets(content, s.state, s.mode.skill);
        const only = targets.length === 1 ? targets[0] : undefined;
        if (only) submit({ type: "skill", skill: s.mode.skill, target: only });
      } else if (s.mode.kind === "attack") {
        const targets = attackTargets(s.state);
        const only = targets.length === 1 ? targets[0] : undefined;
        if (only !== undefined) submit({ type: "attack", target: only });
      }
    },

    cancel() {
      const s = store.get();
      if (s.mode.kind !== "move") store.set({ mode: MOVE, notice: null });
      else if (s.selected !== null) store.set({ selected: null });
    },

    endTurn() {
      if (playerCanAct()) submit({ type: "endTurn" });
    },

    setAuto(on) {
      if (store.get().auto === on) return;
      store.set({ auto: on, mode: MOVE });
      settle();
    },

    setSpeed(speed) {
      store.set({ speed: clampSpeed(speed) });
    },

    command(command) {
      return run(command, false);
    },

    step() {
      flush();
      cancelAi();
      return aiAct(false);
    },

    runToEnd(maxCommands = 20_000) {
      for (let i = 0; i < maxCommands && store.get().state.winner === null; i++) {
        if (fight.step() === null) break;
      }
      return store.get().state;
    },

    whenIdle() {
      if (!store.get().busy && !aiPending && !aiShouldAct()) return Promise.resolve();
      return new Promise((resolve) => idleWaiters.push(resolve));
    },

    events: () => history,
    commands: () => sent,

    dispose() {
      disposed = true;
      cancelAi();
      playback = null;
      animator.reset();
      for (const resolve of idleWaiters.splice(0)) resolve();
    },
  };

  return fight;
}

/** The unit the panels should describe: hovered first, then pinned. */
export function inspectedUnit(snapshot: FightSnapshot): UnitId | null {
  if (snapshot.hoverUnit !== null && snapshot.view.units[snapshot.hoverUnit]) {
    return snapshot.hoverUnit;
  }
  const hovered = snapshot.hoverHex ? unitAt(snapshot.view, snapshot.hoverHex) : undefined;
  if (hovered) return hovered.id;
  return snapshot.selected !== null && snapshot.view.units[snapshot.selected]
    ? snapshot.selected
    : null;
}
