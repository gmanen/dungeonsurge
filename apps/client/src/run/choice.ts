/**
 * Something in the dungeon that the player reads and answers: an odd encounter (events.json), or a door with a puzzle to
 * it (puzzles.json). The dungeon waits meanwhile. The rules hear only what was chosen; walking away is always one of the
 * answers.
 */
import { createTalkBox, listenForPresses, type Reply } from "../talkBox.ts";

const LEAVE_IT = "Leave it alone";

/** What is to be read. Without answers, a tap ends it. */
export interface Page {
  name: string;
  text: string;
  answers?: readonly Reply[];
}

export interface Choice {
  readonly element: HTMLElement;
  close(): void;
}

export interface ChoiceOptions {
  page: Page;
  /** Something lies over it, such as the pause: taps and keys are not for it. */
  busy(): boolean;
  /** Does it. What there is to read then, or null when it is over. */
  choose(choice: number): Page | null;
  /** It is over, and closed. */
  onEnd(): void;
}

export function openChoice(options: ChoiceOptions): Choice {
  let { page } = options;
  const box = createTalkBox((reply) => {
    const answers = page.answers?.length ?? 0;
    const next = reply !== undefined && reply < answers ? options.choose(reply) : null;
    // A dial that turns changes the answers, not the words: they don't start over.
    if (next) return show(next, next.text === page.text);
    close();
    options.onEnd();
  });
  const stopListening = listenForPresses(box, options.busy);
  function close(): void {
    stopListening();
    box.close();
  }
  function show(next: Page, known = false): void {
    page = next;
    const { name, text, answers } = next;
    box.say({ name, text, replies: answers && [...answers, LEAVE_IT], known });
  }
  show(page);
  return { element: box.element, close };
}
