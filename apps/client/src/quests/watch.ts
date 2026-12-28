/**
 * The taken quests during a run: they show for a moment as one sets out, and again whenever one of them gets
 * further. Between that the picture is free of them; the party's things have the whole list.
 */
import { h, replace } from "../dom.ts";
import { howFar, type QuestLine } from "./lines.ts";

/** Seconds they stay. */
const STAYS = 6;

export interface QuestWatch {
  /** For the edge of the picture. */
  element: HTMLElement;
  /** For the sheet with the party's things. */
  list: HTMLElement;
  /** Something has happened in the run. */
  update(): void;
  /** Time passes. `busy`: there is a fight, or somebody speaks, so they wait. */
  step(seconds: number, busy: boolean): void;
}

export function questItem(line: QuestLine): HTMLElement {
  return h(
    "li",
    { class: line.done ? "is-done" : "", attrs: { "data-quest": line.id } },
    h("span", null, line.task),
    h("b", null, howFar(line)),
  );
}

export function createQuestWatch(lines: () => readonly QuestLine[]): QuestWatch {
  const element = h("ul", { class: "run-quests", attrs: { role: "status" } });
  const all = h("ul", { class: "quest-lines" });
  const list = h("section", { class: "things-quests" }, h("h3", null, "Quests"), all);
  let known = new Map<string, number>();
  let left = 0;
  /** What got further and has not been shown yet. */
  let waiting: readonly QuestLine[] = [];

  function draw(now: readonly QuestLine[]): void {
    replace(all, now.map(questItem));
    list.hidden = now.length === 0;
    known = new Map(now.map(({ id, have }) => [id, have]));
  }
  const first = lines();
  draw(first);
  waiting = first;

  return {
    element,
    list,
    update() {
      const now = lines();
      const further = now.filter(({ id, have }) => have > (known.get(id) ?? 0));
      if (further.length === 0 && now.every(({ id, have }) => known.get(id) === have)) return;
      draw(now);
      const again = new Set([...waiting, ...further].map(({ id }) => id));
      waiting = now.filter(({ id }) => again.has(id));
    },
    step(seconds, busy) {
      if (busy) {
        element.classList.remove("is-on");
        left = 0;
        return;
      }
      if (waiting.length > 0) {
        replace(element, waiting.map(questItem));
        element.classList.add("is-on");
        waiting = [];
        left = STAYS;
      } else if (left > 0 && (left -= seconds) <= 0) element.classList.remove("is-on");
    },
  };
}
