/** The adventurer card, taken out and looked at: over the city or a run. */
import { Color } from "three";
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import { count } from "../text.ts";
import { adventurerCard } from "./card.ts";
import { pointsPage } from "./points.ts";
import { pointsLeft } from "./spend.ts";

/** How the picture on a card is taken: a plain pale wall, head and shoulders. */
export const CARD_SITTING = { ground: new Color("#b9c6cc"), wide: 1.12 };
/** Pixels of that picture. */
export const CARD_FACE = 420;

export interface CardView {
  close(): void;
}

/**
 * Shows the card over `host` until a tap beside it, Escape or its button puts it away. With
 * `onBuild` it can be turned over, to learn skills: every change is told at once.
 */
export function viewCard(
  host: HTMLElement,
  content: Content,
  build: CharacterBuild,
  options: { face: Node | null; onBuild?(build: CharacterBuild): void; onClose?(): void },
): CardView {
  const before = document.activeElement;
  const button = (name: string, text: string, main: boolean, click: () => void) =>
    h(
      "button",
      {
        class: main ? "primary" : "",
        attrs: { type: "button", "data-card": name },
        on: { click },
      },
      text,
    );
  const element = h("div", {
    class: "card-view",
    attrs: { role: "dialog", "aria-modal": "true" },
    on: {
      click: (e) => {
        if (e.target === element) close();
      },
      // What lies below is not walked on.
      pointerdown: (e) => e.stopPropagation(),
    },
  });

  function show(side: "card" | "skills"): void {
    const { onBuild } = options;
    const away = (main: boolean) => button("close", "Put it away", main, close);
    const points = pointsLeft(content, build);
    const [sheet, ...buttons] =
      side === "skills" && onBuild
        ? [
            pointsPage(content, build, (next) => onBuild((build = next))),
            button("card", "Back to the card", false, () => show("card")),
            away(true),
          ]
        : [
            adventurerCard(content, build, { face: options.face }),
            onBuild &&
              button(
                "skills",
                points > 0 ? `Spend ${count(points, "point")}` : "Skills",
                points > 0,
                () => show("skills"),
              ),
            away(!onBuild || points === 0),
          ];
    replace(element, sheet, h("div", { class: "card-buttons" }, buttons));
    element.scrollTop = 0;
    element.querySelector<HTMLElement>(".card-buttons .primary")?.focus();
  }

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
  show("card");
  return { close };
}
