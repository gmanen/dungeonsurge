/**
 * The line at the bottom of the dungeon: the last thing that happened, for a moment. What comes right behind another
 * line waits until that one can have been read, or "That was not the order" would be gone before anybody saw it. Danger
 * does not wait. Everything is in the log as well.
 */
import type { RunEvent } from "@dungeonsurge/core";

/** How long a line stays when nothing follows it. */
export const LINE_MS = 4000;
/** How long it stays at least. */
export const READ_MS = 1800;
/** More than this many don't wait their turn: the oldest are only in the log. */
const WAITING = 2;

const URGENT: ReadonlySet<RunEvent["type"]> = new Set(["trapStepped", "trapSprung"]);

export interface Line {
  hear(type: RunEvent["type"], text: string, now: number): void;
  /** What is to be read now, "" for nothing. */
  at(now: number): string;
  /** Nobody has read it yet: its time starts again. */
  again(now: number): void;
  hush(): void;
}

export function createLine(): Line {
  let shown: { text: string; since: number } | null = null;
  let waiting: string[] = [];

  function at(now: number): string {
    while (shown && waiting.length > 0 && now >= shown.since + READ_MS)
      shown = { text: waiting.shift() ?? "", since: shown.since + READ_MS };
    return shown && now < shown.since + LINE_MS ? shown.text : "";
  }

  return {
    hear(type, text, now) {
      const reading = at(now) !== "" && shown !== null && now < shown.since + READ_MS;
      if (reading && !URGENT.has(type)) {
        waiting = [...waiting, text].slice(-WAITING);
        return;
      }
      waiting = [];
      shown = { text, since: now };
    },
    at,
    again(now) {
      if (shown) shown.since = now;
    },
    hush() {
      shown = null;
      waiting = [];
    },
  };
}
