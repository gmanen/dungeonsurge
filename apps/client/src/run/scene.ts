/**
 * A talk with people met in the dungeon (meetings.json): the lines one after
 * the other, over the standing world. The rules know nothing of it: they hear
 * that it is over.
 */
import type { MeetingLine } from "@dungeonsurge/content";
import { nextLine } from "../guild/talk.ts";
import { createTalkBox } from "../talkBox.ts";

export interface Scene {
  readonly element: HTMLElement;
  /** The companion who speaks. */
  readonly speaker: string;
  /** The id of the line being said. */
  readonly line: string;
  /** The prop the view goes to meanwhile. */
  readonly shows: string | undefined;
  /** The first line: who is there is still to be seen. */
  readonly opening: boolean;
  close(): void;
}

export interface SceneOptions {
  lines: readonly MeetingLine[];
  /** The line to begin with: the first one, unless the talk was broken off. */
  from?: string | undefined;
  /** The player's character. */
  name: string;
  /** What to call whoever speaks, and their face. */
  who(companion: string): { name: string; face: HTMLElement | null };
  /** Something lies over the talk, such as the pause: taps and keys are not for it. */
  busy(): boolean;
  /** This line is being said now. */
  onLine?(line: MeetingLine): void;
  /** It is over; `left`: the player broke it off. */
  onEnd(left: boolean): void;
}

export function openScene(options: SceneOptions): Scene {
  const { lines } = options;
  let at = Math.max(
    0,
    lines.findIndex((line) => line.id === options.from),
  );
  /** The line being said is the last for now. */
  let leaving = false;
  const box = createTalkBox(go);

  function say(next: number): void {
    at = next;
    const line = lines[at]!;
    options.onLine?.(line);
    box.say({
      ...options.who(line.who),
      text: line.text.replaceAll("{name}", options.name),
      replies: leaving ? undefined : line.replies?.map((reply) => reply.text),
    });
  }

  function go(reply?: number): void {
    const next = leaving ? null : nextLine(lines, at, reply);
    if (next === null) {
      const left = leaving;
      close();
      options.onEnd(left);
      return;
    }
    if (reply !== undefined) leaving = lines[at]?.replies?.[reply]?.leaves === true;
    say(next);
  }

  const onClick = (e: MouseEvent): void => {
    if (e.target instanceof Element && e.target.closest("button")) return;
    if (!options.busy()) box.press();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (options.busy()) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target instanceof Element && e.target.closest("button, input, textarea")) return;
    e.preventDefault();
    if (!e.repeat) box.press();
  };
  window.addEventListener("click", onClick);
  window.addEventListener("keydown", onKey);

  function close(): void {
    window.removeEventListener("click", onClick);
    window.removeEventListener("keydown", onKey);
    box.close();
  }

  say(at);
  return {
    element: box.element,
    get speaker() {
      return lines[at]!.who;
    },
    get line() {
      return lines[at]!.id;
    },
    get shows() {
      return lines[at]!.shows;
    },
    get opening() {
      return at === 0;
    },
    close,
  };
}
