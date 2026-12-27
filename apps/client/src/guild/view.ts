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
 * `onBuild` it can be turned over, to learn skills: every change is told at once. The player also
 * decides what `company`, those who come along, learn (D24): they have their page there too.
 */
export function viewCard(
  host: HTMLElement,
  content: Content,
  build: CharacterBuild,
  options: {
    face: Node | null;
    company?: readonly CharacterBuild[];
    /** `at` is the place in the party: 0 for the card's owner, then the company. */
    onBuild?(build: CharacterBuild, at: number): void;
    onClose?(): void;
  },
): CardView {
  const before = document.activeElement;
  const party = [build, ...(options.company ?? [])];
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

  /** Whose page it is, and a way to the others'. */
  const people = (at: number): HTMLElement | null =>
    party.length > 1
      ? h(
          "nav",
          { class: "points-people", attrs: { "aria-label": "Whose skills" } },
          party.map((member, i) => {
            const points = pointsLeft(content, member);
            return h(
              "button",
              {
                class: i === at ? "is-shown" : "",
                attrs: { type: "button", "data-person": i, "aria-current": i === at },
                on: { click: () => show("skills", i) },
              },
              member.name,
              points > 0 &&
                h(
                  "b",
                  {
                    class: "card-points",
                    attrs: { "aria-label": `, ${count(points, "point")} to spend` },
                  },
                  String(points),
                ),
            );
          }),
        )
      : null;

  function show(side: "card" | "skills", at = 0): void {
    const { onBuild } = options;
    const away = (main: boolean) => button("close", "Put it away", main, close);
    const waiting = party.map((member) => pointsLeft(content, member));
    const points = waiting.reduce((all, one) => all + one, 0);
    const [sheet, ...buttons] =
      side === "skills" && onBuild
        ? [
            pointsPage(content, party[at]!, (next) => {
              onBuild((party[at] = next), at);
              const names = element.querySelector(".points-people");
              if (names) names.replaceWith(people(at)!);
            }),
            button("card", "Back to the card", false, () => show("card")),
            away(true),
          ]
        : [
            adventurerCard(content, party[0]!, { face: options.face }),
            onBuild &&
              button(
                "skills",
                points > 0 ? `Spend ${count(points, "point")}` : "Skills",
                points > 0,
                // To whoever has points first.
                () =>
                  show(
                    "skills",
                    Math.max(
                      0,
                      waiting.findIndex((one) => one > 0),
                    ),
                  ),
              ),
            away(!onBuild || points === 0),
          ];
    replace(
      element,
      side === "skills" && people(at),
      sheet,
      h("div", { class: "card-buttons" }, buttons),
    );
    element.scrollTop = 0;
    (
      element.querySelector<HTMLElement>(".points-people .is-shown") ??
      element.querySelector<HTMLElement>(".card-buttons .primary")
    )?.focus();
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
