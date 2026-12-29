/** The adventurer card, taken out and looked at: over the city or a run. */
import { Color } from "three";
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { h, replace } from "../dom.ts";
import { count } from "../text.ts";
import { adventurerCard } from "./card.ts";
import { equipmentPage, type CardGear } from "./equipment.ts";
import { pointsPage } from "./points.ts";
import { pointsLeft } from "./spend.ts";

/** How the picture on a card is taken: a plain pale wall, head and shoulders. */
export const CARD_SITTING = { ground: new Color("#b9c6cc"), wide: 1.12 };
/** Pixels of that picture. */
export const CARD_FACE = 420;

type Side = "card" | "skills" | "gear";

export interface CardView {
  close(): void;
}

/**
 * Shows the card over `host` until a tap beside it, Escape or its button puts it away. With
 * `onBuild` it has a page to learn skills: every change is told at once. The player also
 * decides what `company`, those who come along, learn (D24): they have their page there too.
 */
export function viewCard(
  host: HTMLElement,
  content: Content,
  build: CharacterBuild,
  options: {
    /** Their picture as they look now; null while there is none. */
    face(): Node | null;
    /** With it the card has a page for what its owner wears and has on hand. */
    gear?: CardGear;
    company?: readonly CharacterBuild[];
    /** `at` is the place in the party: 0 for the card's owner, then the company. */
    onBuild?(build: CharacterBuild, at: number): void;
    onClose?(): void;
  },
): CardView {
  const before = document.activeElement;
  const party = [build, ...(options.company ?? [])];
  let face: Node | null = null;
  /** Waits for their picture. */
  let late = 0;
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

  /** The pages of the card, as tabs over it. */
  function tabs(side: Side): HTMLElement | null {
    const points = party.reduce((all, member) => all + pointsLeft(content, member), 0);
    const names: Array<[Side, string]> = [
      ["card", "Card"],
      ...(options.onBuild ? [["skills", "Skills"] as [Side, string]] : []),
      ...(options.gear ? [["gear", "Equipment"] as [Side, string]] : []),
    ];
    if (names.length < 2) return null;
    return h(
      "nav",
      { class: "card-tabs", attrs: { "aria-label": "Pages of the card" } },
      names.map(([name, text]) =>
        h(
          "button",
          {
            class: name === side ? "is-shown" : "",
            attrs: { type: "button", "data-card": name, "aria-current": name === side },
            on: { click: () => show(name) },
          },
          text,
          name === "skills" &&
            points > 0 &&
            h(
              "b",
              {
                class: "card-points",
                attrs: { "aria-label": `, ${count(points, "point")} to spend` },
              },
              String(points),
            ),
        ),
      ),
    );
  }

  /** Without `at`, the skills are those of whoever has points to spend first. */
  function show(side: Side, at?: number): void {
    const { onBuild, gear } = options;
    const who =
      at ??
      Math.max(
        0,
        party.findIndex((member) => pointsLeft(content, member) > 0),
      );
    const page = (): HTMLElement => {
      if (side === "skills" && onBuild)
        return pointsPage(content, party[who]!, (next) => {
          onBuild((party[who] = next), who);
          element.querySelector(".points-people")?.replaceWith(people(who)!);
          element.querySelector(".card-tabs")?.replaceWith(tabs(side)!);
        });
      if (side === "gear" && gear)
        return equipmentPage(content, party[0]!, gear, (next) => (party[0] = next));
      face = options.face() ?? face;
      return adventurerCard(content, party[0]!, { face });
    };
    window.clearInterval(late);
    replace(
      element,
      tabs(side),
      side === "skills" && people(who),
      page(),
      h("div", { class: "card-buttons" }, button("close", "Put it away", true, close)),
    );
    // Whoever is still being dressed has no picture yet: it is put in when it comes.
    if (side === "card")
      late = window.setInterval(() => {
        const now = options.face();
        if (!now) return;
        window.clearInterval(late);
        face = now;
        element.querySelector(".pass-face")?.replaceChildren(now);
      }, 300);
    element.scrollTop = 0;
    (
      element.querySelector<HTMLElement>(
        at === undefined ? ".card-tabs .is-shown" : ".points-people .is-shown",
      ) ?? element.querySelector<HTMLElement>(".card-buttons .primary")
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
    window.clearInterval(late);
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
