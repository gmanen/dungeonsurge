/**
 * An odd encounter (events.json) as the player reads it: what is there, what can be done about it, and then what came of
 * it. The dungeon waits meanwhile. The rules hear only what was chosen; walking away is always one of the answers.
 */
import type { Content, DungeonEvent } from "@dungeonsurge/content";
import { canChoose, type RunState } from "@dungeonsurge/core";
import { createTalkBox, listenForPresses } from "../talkBox.ts";

const LEAVE_IT = "Leave it alone";

export interface Choice {
  readonly element: HTMLElement;
  close(): void;
}

export interface ChoiceOptions {
  content: Content;
  state: RunState;
  event: DungeonEvent;
  /** Something lies over it, such as the pause: taps and keys are not for it. */
  busy(): boolean;
  /** Does it. What came of it, or null when there is nothing to read in peace. */
  choose(choice: number): string | null;
  /** It is over, and closed. */
  onEnd(): void;
}

export function openChoice(options: ChoiceOptions): Choice {
  const { event, state } = options;
  const box = createTalkBox((reply) => {
    const came = reply !== undefined && reply < event.choices.length ? options.choose(reply) : null;
    if (came !== null) return box.say({ name: event.name, text: came });
    close();
    options.onEnd();
  });
  const stopListening = listenForPresses(box, options.busy);
  function close(): void {
    stopListening();
    box.close();
  }
  box.say({
    name: event.name,
    text: event.text,
    replies: [
      ...event.choices.map((c) => ({ text: c.label, off: !canChoose(state, c) })),
      LEAVE_IT,
    ],
  });
  return { element: box.element, close };
}
