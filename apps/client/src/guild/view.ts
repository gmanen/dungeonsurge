/** The adventurer card, taken out and looked at: over the city or a run. */
import { Color } from "three";
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { h } from "../dom.ts";
import { adventurerCard } from "./card.ts";

/** How the picture on a card is taken: a plain pale wall, head and shoulders. */
export const CARD_SITTING = { ground: new Color("#b9c6cc"), wide: 1.12 };
/** Pixels of that picture. */
export const CARD_FACE = 420;

export interface CardView {
  close(): void;
}

/** Shows the card over `host` until a tap beside it, Escape or its button puts it away. */
export function viewCard(
  host: HTMLElement,
  content: Content,
  build: CharacterBuild,
  options: { face: Node | null; onClose?(): void },
): CardView {
  const before = document.activeElement;
  const button = h(
    "button",
    { class: "primary", attrs: { type: "button", "data-card": "close" }, on: { click: close } },
    "Put it away",
  );
  const element = h(
    "div",
    {
      class: "card-view",
      attrs: { role: "dialog", "aria-modal": "true" },
      on: {
        click: (e) => {
          if (e.target === element) close();
        },
        // What lies below is not walked on.
        pointerdown: (e) => e.stopPropagation(),
      },
    },
    adventurerCard(content, build, { face: options.face }),
    button,
  );
  /** Before anybody else hears of it: Escape would also pause the game. */
  function onKey(e: KeyboardEvent): void {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  }
  function close(): void {
    if (!element.isConnected) return;
    window.removeEventListener("keydown", onKey, true);
    element.remove();
    if (before instanceof HTMLElement) before.focus();
    options.onClose?.();
  }
  window.addEventListener("keydown", onKey, true);
  host.append(element);
  button.focus();
  return { close };
}
