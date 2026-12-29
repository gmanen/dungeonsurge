/**
 * What somebody says to the player, at the bottom of the screen: their name,
 * the words as they are spoken, and what can be answered. A tap or a key first
 * gives all of the sentence, then the next one.
 */
import { h, replace } from "./dom.ts";

/** An answer; `off`: it can't be given now. */
export type Reply = string | { text: string; off: boolean };

export interface Saying {
  name: string;
  text: string;
  /** The answers to choose from; without them, a tap goes on. */
  replies?: readonly Reply[] | undefined;
  /** Something else has to be done before it goes on: a tap does not. */
  waits?: boolean;
  /** All of it at once: the words were read already, and only the answers are new. */
  known?: boolean;
  /** Whoever speaks, where they are not in the picture. */
  face?: HTMLElement | null;
}

export interface TalkBox {
  readonly element: HTMLElement;
  say(what: Saying): void;
  /** A tap or a key anywhere: all of the sentence, or on to the next one. */
  press(): void;
  close(): void;
}

/** Letters said in a second. */
const PACE = 55;

/**
 * `go`: on to what follows, with the answer given (its place in the list). `onSpeaks`: whether
 * the words are still coming.
 */
export function createTalkBox(
  go: (reply?: number) => void,
  onSpeaks: (speaks: boolean) => void = () => {},
): TalkBox {
  const who = h("span", { class: "talk-name" });
  const face = h("span", { class: "talk-face", attrs: { "aria-hidden": "true" } });
  const words = h("p", { class: "talk-words" });
  const replies = h("div", { class: "talk-replies" });
  const more = h("span", { class: "talk-more", attrs: { "aria-hidden": "true" } });
  const element = h(
    "div",
    { class: "talk-box", attrs: { "aria-live": "polite" } },
    face,
    who,
    words,
    replies,
    more,
  );

  /** All of the sentence, how much of it is said, and the clock that says it. */
  let whole = "";
  let told = 0;
  let clock = 0;
  let waits = false;
  const quiet = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  function tell(text: string, known: boolean): void {
    window.clearInterval(clock);
    whole = text;
    told = quiet || known ? text.length : 0;
    // The rest is there from the start, unseen, so that the box does not grow while they speak.
    const seen = h("span");
    const unseen = h("span", { class: "is-unsaid" });
    replace(words, seen, unseen);
    const show = (): void => {
      seen.textContent = whole.slice(0, told);
      unseen.textContent = whole.slice(told);
      element.classList.toggle("is-said", told >= whole.length);
      onSpeaks(told < whole.length);
      if (told >= whole.length) window.clearInterval(clock);
    };
    show();
    if (told >= whole.length) return;
    clock = window.setInterval(() => {
      told = Math.min(whole.length, told + 2);
      show();
    }, 2000 / PACE);
  }

  return {
    element,
    say(what) {
      waits = Boolean(what.waits ?? what.replies);
      who.textContent = what.name;
      face.replaceChildren(...(what.face ? [what.face] : []));
      element.classList.toggle("has-face", Boolean(what.face));
      tell(what.text, what.known ?? false);
      replace(
        replies,
        what.replies?.map((reply, i) => {
          const { text, off } = typeof reply === "string" ? { text: reply, off: false } : reply;
          const button = h(
            "button",
            { class: "talk-reply", attrs: { type: "button" }, on: { click: () => go(i) } },
            text,
          );
          button.disabled = off;
          return button;
        }),
      );
      element.classList.toggle("has-question", waits);
    },
    press() {
      if (told < whole.length) told = whole.length;
      else if (!waits) go();
    },
    close() {
      window.clearInterval(clock);
      element.remove();
    },
  };
}

/** A tap or a key anywhere is for the box, unless something lies over it (`busy`). Gives back how to stop that. */
export function listenForPresses(box: TalkBox, busy: () => boolean): () => void {
  const onClick = (e: MouseEvent): void => {
    if (e.target instanceof Element && e.target.closest("button")) return;
    if (!busy()) box.press();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (busy()) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target instanceof Element && e.target.closest("button, input, textarea")) return;
    e.preventDefault();
    if (!e.repeat) box.press();
  };
  window.addEventListener("click", onClick);
  window.addEventListener("keydown", onKey);
  return () => {
    window.removeEventListener("click", onClick);
    window.removeEventListener("keydown", onKey);
  };
}
