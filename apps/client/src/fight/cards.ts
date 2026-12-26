/**
 * The party in the corner of the screen: a portrait, a name and a health bar
 * each. The same cards stay up while exploring and in a fight, where they
 * also say what everybody is doing.
 */
import { h } from "../dom.ts";
import type { Stage } from "../scene/stage.ts";
import { browserStorage } from "../setup/library.ts";
import { byTouch } from "./input.ts";

export interface CardState {
  hp: number;
  maxHp: number;
  down: boolean;
  talking?: boolean;
  /** What it is doing, or what to know about it ("Injured"); "" when nothing. */
  doing: string;
}

export interface MemberCard {
  readonly element: HTMLElement;
  update(state: CardState): void;
  /** Shows the face of the figure `key` once it can be drawn; again when `look` changes. True when it has just changed. */
  face(stage: Stage, key: string, look: string): boolean;
  /** A copy of the face, for another place; null as long as there is none. */
  copy(): HTMLCanvasElement | null;
}

/** Pixels of a portrait: twice what the page shows, for fine screens. */
const FACE_PIXELS = 160;
/** Frames a figure stands before its portrait: it has to find its pose. */
const SETTLE = 20;

export function createCard(name: string, leader: boolean): MemberCard {
  const fill = h("i");
  const numbers = h("span", { class: "card-hp-text" });
  const what = h("span", { class: "card-doing" });
  const frame = h("span", { class: "card-face" });
  const element = h(
    "div",
    { class: `member-card${leader ? " is-leader" : ""}` },
    frame,
    h(
      "div",
      { class: "card-body" },
      h("b", { class: "card-name" }, name),
      h("div", { class: "card-hp" }, fill, numbers),
      what,
    ),
  );
  let shown = "";
  let waited = 0;
  let picture: HTMLCanvasElement | null = null;

  function setText(target: HTMLElement, text: string): void {
    if (target.textContent !== text) target.textContent = text;
  }

  return {
    element,
    update({ hp, maxHp, down, talking, doing }) {
      const share = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
      const width = `${(share * 100).toFixed(1)}%`;
      if (fill.style.width !== width) fill.style.width = width;
      setText(numbers, `${Math.max(0, Math.ceil(hp))} / ${maxHp}`);
      setText(what, doing);
      element.classList.toggle("is-low", share < 0.35);
      element.classList.toggle("is-down", down);
      element.classList.toggle("is-talking", talking === true);
    },
    face(stage, key, look) {
      if (look === shown || waited++ < SETTLE) return false;
      const drawn = stage.portrait(key, FACE_PIXELS);
      if (!drawn) return false;
      picture = drawn;
      shown = look;
      waited = 0;
      frame.replaceChildren(drawn);
      return true;
    },
    copy() {
      if (!picture) return null;
      const own = document.createElement("canvas");
      own.width = picture.width;
      own.height = picture.height;
      own.getContext("2d")?.drawImage(picture, 0, 0);
      return own;
    },
  };
}

const OPEN_KEY = "dungeonsurge.party-open.v1";
/** Kept here too, for where the browser stores nothing. */
let open: boolean | null = null;

/** Whether the party is shown in full: on a small screen not until somebody asks for it. */
function isOpen(): boolean {
  if (open !== null) return open;
  try {
    return (open = browserStorage()?.getItem(OPEN_KEY) === "yes");
  } catch {
    return (open = false);
  }
}
function setOpen(next: boolean): void {
  open = next;
  try {
    browserStorage()?.setItem(OPEN_KEY, next ? "yes" : "no");
  } catch {
    // It holds until the page closes.
  }
}

/**
 * The cards together. Where fingers play they are folded away: the player's own health stays, with
 * a dot for each companion that lights up when they are in danger. A tap opens and closes them.
 */
export function partyOf(cards: Iterable<MemberCard>, folds = byTouch()): HTMLElement {
  const element = h(
    "div",
    { class: "party-cards" },
    [...cards].map((c) => c.element),
  );
  if (!folds) return element;
  const show = (): void => {
    element.classList.toggle("is-folded", !isOpen());
    element.setAttribute("aria-expanded", String(isOpen()));
  };
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", "The party");
  element.append(h("span", { class: "party-fold", attrs: { "aria-hidden": "true" } }));
  element.addEventListener("click", (e) => {
    e.stopImmediatePropagation();
    setOpen(!isOpen());
    show();
  });
  show();
  return element;
}
