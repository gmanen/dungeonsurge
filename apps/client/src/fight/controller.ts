/**
 * One fight: holds the store, sends commands to the rules core, hands the
 * returned events to the event player, and lets the AI act for the units it
 * controls.
 *
 * No DOM and no Pixi in here: the screen gives it an `Animator`, and tests
 * run it without one.
 */
import type { Content } from "@dungeonsurge/content";
import {
  applyCommand,
  attackTargets,
  chooseCommand,
  createCombat,
  currentUnit,
  encounterSetup,
  hexEquals,
  skillBlocker,
  skillTargets,
  unitAt,
  type CombatEvent,
  type CombatState,
  type CombatSetup,
  type Command,
  type CommandResult,
  type Hex,
  type UnitId,
} from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import type { UiMode } from "../highlights.ts";
import { surpriseNotice } from "../hint.ts";
import type { LogLine, Tone } from "../log.ts";
import { attackBlocker, playerCommands } from "../rules.ts";
import type { FightChoice } from "../setup/model.ts";
import { createStore, type Store } from "../store.ts";
import { AI_DELAY_MS, AI_FOLLOW_MS, AUTO_ROUND_CAP, clampSpeed } from "../timing.ts";
import { openingView } from "../view.ts";
import { createEventPlayer } from "./player.ts";
import type { Animator, FightSnapshot, LogEntry, Notice } from "./state.ts";

export interface FightDeps {
  content: Content;
  animator?: Animator;
  /** Resolves after `ms` milliseconds. Tests pass one that resolves at once. */
  wait?: (ms: number) => Promise<void>;
  /** Picks the command of an AI-controlled unit. Default: the AI of the rules core. */
  choose?: (content: Content, state: CombatState) => Command;
  /** The round after which Auto stops. Default `AUTO_ROUND_CAP`. */
  autoRoundCap?: number;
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
  /** Auto: the AI plays the player's own character too. */
  setAuto(on: boolean): void;
  /** The debug switch "Control companions": the player commands them instead of the AI. */
  setControl(companions: boolean): void;
  setSpeed(speed: number): void;

  // Scripting (window.__ds): no animation, returns at once.
  /** Applies a command for the unit whose turn it is. */
  command(command: Command): CommandResult;
  /** Lets the AI pick and apply one command for the unit whose turn it is; null once the fight is over. */
  step(): Command | null;
  /** Steps until the fight is over, or until the round cap of Auto: a fight never runs for ever. */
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
  options: {
    choice: FightChoice;
    auto?: boolean;
    speed?: number;
    controlCompanions?: boolean;
    /** The fight laid out already (a run's room, `roomFightSetup`): wins over the encounter of `choice`. */
    setup?: CombatSetup;
  },
): Fight {
  const { content } = deps;
  const wait = deps.wait ?? sleep;
  const animator: Animator = deps.animator ?? { animate() {}, reset() {} };
  const choose = deps.choose ?? chooseCommand;
  const roundCap = deps.autoRoundCap ?? AUTO_ROUND_CAP;

  const opening = createCombat(content, options.setup ?? encounterSetup(content, options.choice));
  const history: CombatEvent[] = [...opening.events];
  const sent: Command[] = [];

  const store = createStore<FightSnapshot>({
    choice: options.choice,
    state: opening.state,
    view: openingView(opening.state),
    turnPoints: 0,
    busy: false,
    mode: MOVE,
    hoverHex: null,
    hoverUnit: null,
    selected: null,
    auto: options.auto ?? false,
    controlCompanions: options.controlCompanions ?? false,
    speed: clampSpeed(options.speed ?? 1),
    log: [],
    notice: null,
  });

  let disposed = false;
  let started = false;
  let nextId = 1;
  let aiTicket = 0;
  let aiPending = false;
  let aiStreak = { unit: "", round: 0, commands: 0 };
  /** The AI could not even end a turn: it is left alone until a command goes through. */
  let aiStuck = false;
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

  const player = createEventPlayer({ content, store, animator, wait, appendLog });

  // --- commands -------------------------------------------------------------

  /**
   * Sends a command to the rules core and, if it is accepted, shows what
   * happened. A command of the player's clears the notice on screen; one the
   * AI gives (a monster, a companion) leaves it, so a message for the player
   * is not wiped by whoever acts next.
   */
  function run(command: Command, animate: boolean, byPlayer = false): CommandResult {
    player.flush();
    let result: CommandResult;
    try {
      result = applyCommand(content, store.get().state, command);
    } catch (error) {
      result = { ok: false, error: `The rules engine failed on that command: ${message(error)}` };
    }
    if (!result.ok) return result;

    sent.push(command);
    history.push(...result.events);
    aiStuck = false;
    cancelAi();
    store.set({ state: result.state, mode: MOVE, ...(byPlayer ? { notice: null } : {}) });
    player.play(result.events, result.state, { animate, done: settle });
    return result;
  }

  /**
   * The player may give orders: the turn of a unit they command (their own
   * character; a companion only with the debug switch), nothing playing, Auto off.
   */
  function playerCanAct(): boolean {
    const s = store.get();
    if (s.busy || s.auto || s.state.winner !== null) return false;
    const unit = currentUnit(s.state);
    return unit !== null && playerCommands(unit, s.controlCompanions);
  }

  function submit(command: Command): void {
    const mover = currentUnit(store.get().state);
    const result = run(command, true, true);
    if (!result.ok) {
      notify(result.error, "error");
      return;
    }
    // The log has the details; this says why the turn is suddenly somebody else's.
    const surprise = mover ? surpriseNotice(command, mover, result.state) : null;
    if (surprise !== null) notify(surprise, "info");
  }

  // --- AI -------------------------------------------------------------------

  function aiShouldAct(): boolean {
    const s = store.get();
    if (s.state.winner !== null || aiStuck) return false;
    const unit = currentUnit(s.state);
    return unit !== null && (s.auto || !playerCommands(unit, s.controlCompanions));
  }

  function cancelAi(): void {
    aiTicket++;
    aiPending = false;
  }

  /** Auto never plays past the round cap: two sides that cannot finish each other would go on for ever. */
  function capAuto(): void {
    const s = store.get();
    if (!s.auto || s.state.winner !== null || s.state.round <= roundCap) return;
    const text = `Auto stopped after ${roundCap} ${roundCap === 1 ? "round" : "rounds"} without a winner. Play on by hand, or restart.`;
    store.set({ auto: false, mode: MOVE });
    say(text);
    notify(text, "info");
  }

  /** Called whenever the fight comes to rest: either the AI acts next, or the player does. */
  function settle(): void {
    if (disposed || store.get().busy) return;
    capAuto();
    if (!aiShouldAct()) {
      cancelAi();
      for (const resolve of idleWaiters.splice(0)) resolve();
      return;
    }
    if (aiPending) return;
    const ticket = ++aiTicket;
    aiPending = true;
    // A unit that goes on with its turn (D29) takes a shorter breath than one that begins it.
    const { state, speed } = store.get();
    const goesOn =
      aiStreak.commands > 0 && aiStreak.unit === state.turn?.unit && aiStreak.round === state.round;
    void wait((goesOn ? AI_FOLLOW_MS : AI_DELAY_MS) / speed).then(() => {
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
      return choose(content, state);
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
      aiStuck = true;
      store.set({ auto: false });
      say(`The AI could not end its turn (${result.error}). Restart the fight.`);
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
      player.play(opening.events, opening.state, { animate: true, done: settle });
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
          // An enemy the basic attack reaches is attacked; any other unit is pinned for inspection.
          if (unit && attackTargets(s.state).includes(unit.id)) {
            submit({ type: "attack", target: unit.id });
          } else if (unit) {
            store.set({ selected: unit.id === s.selected ? null : unit.id });
          } else {
            submit({ type: "move", to: hex });
          }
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

    setControl(companions) {
      if (store.get().controlCompanions === companions) return;
      // Mid-turn the unit changes hands: whatever was being aimed is dropped.
      cancelAi();
      store.set({ controlCompanions: companions, mode: MOVE });
      settle();
    },

    setSpeed(speed) {
      store.set({ speed: clampSpeed(speed) });
    },

    command(command) {
      const result = run(command, false);
      if (!result.ok) settle();
      return result;
    },

    step() {
      player.flush();
      cancelAi();
      const command = aiAct(false);
      if (command === null) settle();
      return command;
    },

    runToEnd(maxCommands = 5_000) {
      for (let i = 0; i < maxCommands; i++) {
        const { state } = store.get();
        if (state.winner !== null || state.round > roundCap) break;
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
      player.dispose();
      for (const resolve of idleWaiters.splice(0)) resolve();
    },
  };

  return fight;
}
