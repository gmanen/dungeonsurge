/**
 * The event player. A command returns the list of events that happened; the
 * player shows them one at a time: each gets its log line, moves the drawn
 * fight (`view`) one step and starts its animation. When the last one is
 * done, the view becomes the real state.
 */
import type { Content } from "@dungeonsurge/content";
import type { CombatState } from "@dungeonsurge/core";
import { calloutLine, turnCallout } from "../callouts.ts";
import { describeEvent, type AnyEvent, type LogLine } from "../log.ts";
import { createNames } from "../names.ts";
import type { Store } from "../store.ts";
import { eventTiming } from "../timing.ts";
import { applyEvent, turnPointsAfter, viewAtPlayback } from "../view.ts";
import type { Animator, FightSnapshot, LogEntry } from "./state.ts";

export interface EventPlayer {
  /**
   * Plays `events`, which lead to the state `final`. With `animate` false
   * they are all shown at once. `done` is called once the last event has been
   * shown, unless `flush` or `dispose` cut the playback short.
   */
  play(
    events: readonly AnyEvent[],
    final: CombatState,
    options: { animate: boolean; done(): void },
  ): void;
  /** Finishes the playback in progress at once. Its remaining events are still logged. */
  flush(): void;
  dispose(): void;
}

export interface EventPlayerDeps {
  content: Content;
  store: Store<FightSnapshot>;
  animator: Animator;
  /** Resolves after `ms` milliseconds. */
  wait(ms: number): Promise<void>;
  /** The log with `lines` added. */
  appendLog(log: readonly LogEntry[], lines: readonly LogLine[]): LogEntry[];
}

export function createEventPlayer(deps: EventPlayerDeps): EventPlayer {
  const { content, store, animator } = deps;
  let current: { events: readonly AnyEvent[]; next: number; final: CombatState } | null = null;
  let ticket = 0;
  let disposed = false;
  /** Events shown so far: picks the callout lines, the same on every replay. */
  let played = 0;

  /** The log lines of one event: its sentence, then what a character says (callouts). */
  function linesOf(event: AnyEvent, view: CombatState, earlier: readonly AnyEvent[]): LogLine[] {
    const names = createNames(content, view);
    const lines: LogLine[] = [];
    const line = describeEvent(event, names, earlier);
    if (line) lines.push(line);
    const callout = turnCallout(content, view, event, played++, (u) => names.unit(u.id));
    if (callout) lines.push(calloutLine(callout, names));
    return lines;
  }

  /** Shows the next event: log line, view, animation. Returns the pause before the one after. */
  function showNext(): number {
    const playback = current;
    if (!playback) return 0;
    const at = playback.next++;
    const event = playback.events[at] as AnyEvent;
    const s = store.get();
    // No line for an event that needs no sentence (a cost paid shows on the points themselves).
    const lines = linesOf(event, s.view, playback.events.slice(0, at));
    const view = applyEvent(s.view, event, playback.final, content);
    const timing = eventTiming(event);
    animator.animate(event, s.view, view, timing.anim / s.speed);
    store.set({
      view,
      turnPoints: turnPointsAfter(s.turnPoints, event, view),
      ...(lines.length > 0 ? { log: deps.appendLog(s.log, lines) } : {}),
    });
    return timing.advance / s.speed;
  }

  function flush(): void {
    const playback = current;
    if (!playback) return;
    current = null;
    ticket++;
    let view = store.get().view;
    let turnPoints = store.get().turnPoints;
    const lines: LogLine[] = [];
    for (let at = playback.next; at < playback.events.length; at++) {
      const event = playback.events[at] as AnyEvent;
      lines.push(...linesOf(event, view, playback.events.slice(0, at)));
      view = applyEvent(view, event, playback.final, content);
      turnPoints = turnPointsAfter(turnPoints, event, view);
    }
    animator.reset();
    store.set({
      view: playback.final,
      turnPoints: Math.max(turnPoints, playback.final.turn?.actionPoints ?? 0),
      busy: false,
      log: deps.appendLog(store.get().log, lines),
    });
  }

  async function run(mine: number, final: CombatState, done: () => void): Promise<void> {
    while (current && current.next < current.events.length) {
      const pause = showNext();
      if (pause > 0) {
        await deps.wait(pause);
        if (disposed || mine !== ticket) return;
      }
    }
    current = null;
    store.set({
      view: final,
      turnPoints: Math.max(store.get().turnPoints, final.turn?.actionPoints ?? 0),
      busy: false,
    });
    done();
  }

  return {
    play(events, final, { animate, done }) {
      flush();
      const mine = ++ticket;
      current = { events, next: 0, final };

      // Movement left is not in the events: when the turn stays with the same
      // unit, show it right away instead of after the animation. The action
      // points have their own events and follow them one step at a time (D29).
      const view = store.get().view;
      const turnMoves = events.some((e) => e.type === "turnStarted" || e.type === "combatEnded");
      store.set({ busy: true, view: turnMoves ? view : viewAtPlayback(view, final) });

      if (animate) {
        void run(mine, final, done);
      } else {
        flush();
        done();
      }
    },

    flush,

    dispose() {
      disposed = true;
      current = null;
      ticket++;
      animator.reset();
    },
  };
}
