/**
 * What a chest or fallen monsters leave, for a moment over the place itself:
 * each thing rises as its drawing, with its name in the colour of its rarity.
 * The log keeps the words. Holds nothing up: it lies over the room, takes no
 * taps, and is gone as soon as a fight begins.
 */
import type { Content } from "@dungeonsurge/content";
import type { RunEvent } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { besidePanels, panelsOver, type Box } from "../fight/clear.ts";
import type { Point } from "../layout.ts";
import { bestFirst, drawThing, itemFace } from "../things.ts";
import { itemLabel, materialsText } from "./text.ts";

export type Loot = Extract<RunEvent, { type: "lootFound" }>;

/** At most so many drawings: the rest is a number. */
const MANY = 4;
/** Seconds one thing stays, and how much later than the one before it comes. */
const STAYS = 3;
const AFTER = 0.22;
/** CSS pixels kept free at the edges of the screen. */
const EDGE = 8;
/** Milliseconds between two looks at where the panels are. */
const MEASURE = 300;

export interface Finds {
  element: HTMLElement;
  /** `at`: where it was found, however the caller measures places. */
  show(loot: Loot, at: Point): void;
  /** Keeps them over their place as the camera moves. */
  follow(toPage: (at: Point) => Point): void;
  clear(): void;
  /** When the last of them is gone (`performance.now`). */
  readonly until: number;
}

export function createFinds(content: Content): Finds {
  const element = h("div", { class: "run-finds", attrs: { "aria-hidden": "true" } });
  let place: Point | null = null;
  let until = 0;
  let panels: Box[] = [];
  let measured = -MEASURE;

  function lines(loot: Loot): HTMLElement[] {
    const items = bestFirst(content, loot.items).map((item) => {
      const { name, color, affixes } = itemLabel(content, item);
      return h(
        "div",
        { class: `run-find${affixes.length > 0 ? " is-fine" : ""}`, style: { "--rarity": color } },
        itemFace(content, item),
        h("b", { style: { color } }, name),
      );
    });
    const supplies = content.supplies.flatMap((supply) => {
      const count = loot.supplies[supply.id] ?? 0;
      if (count === 0) return [];
      const face = h("span", { class: "slot-face" }, drawThing(supply.symbol));
      const name = count > 1 ? `${supply.name} × ${count}` : supply.name;
      return h("div", { class: "run-find" }, face, h("b", null, name));
    });
    const things = [...items, ...supplies];
    const rest = things.length - MANY;
    const words = [rest > 0 ? `${rest} more` : "", materialsText(content, loot.materials)].filter(
      Boolean,
    );
    if (things.length === 0 && words.length === 0) words.push("Nothing worth taking");
    return [
      ...things.slice(0, MANY),
      ...(words.length > 0
        ? [h("div", { class: "run-find" }, h("span", null, words.join(", ")))]
        : []),
    ];
  }

  function clear(): void {
    if (!place) return;
    place = null;
    replace(element);
  }

  return {
    element,
    show(loot, at) {
      const shown = lines(loot);
      shown.forEach((line, i) => line.style.setProperty("--after", `${i * AFTER}s`));
      replace(element, shown);
      place = at;
      measured = -MEASURE;
      until = performance.now() + (STAYS + (shown.length - 1) * AFTER) * 1000;
    },
    follow(toPage) {
      if (!place) return;
      if (performance.now() > until) return clear();
      const screen = element.parentElement;
      if (!screen) return;
      const room = screen.getBoundingClientRect();
      // The panels of a fight have to go first.
      if (performance.now() > measured + MEASURE) {
        panels = panelsOver(screen);
        measured = performance.now();
      }
      const { x, y } = toPage(place);
      const { offsetWidth: width, offsetHeight: height } = element;
      const at = besidePanels(
        { x: x - room.left - width / 2, y: y - room.top - height },
        { width, height },
        panels,
        room,
        EDGE,
      );
      element.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    },
    clear,
    get until() {
      return place ? until : 0;
    },
  };
}
