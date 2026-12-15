/** The combat log: one line per event, newest at the bottom. */
import { h } from "../dom.ts";
import type { LogEntry } from "../fight/controller.ts";

export function createLogPanel(): { element: HTMLElement; update(log: readonly LogEntry[]): void } {
  const list = h("div", { class: "log-lines", attrs: { role: "log" } });
  const element = h("div", { class: "log-panel" }, h("h3", null, "Combat log"), list);
  let lastId = 0;
  /** Follow new lines until the reader scrolls up; scrolling back down follows again. */
  let following = true;
  const toBottom = (): void => {
    list.scrollTop = list.scrollHeight;
  };
  list.addEventListener("scroll", () => {
    following = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
  });
  // The panel shrinks and grows with its neighbours: stay at the bottom through that.
  new ResizeObserver(() => {
    if (following) toBottom();
  }).observe(list);

  return {
    element,
    update(log) {
      const newest = log[log.length - 1]?.id ?? 0;
      if (newest === lastId) return;
      const follow = following;
      for (const entry of log) {
        if (entry.id <= lastId) continue;
        list.appendChild(h("div", { class: `log-line tone-${entry.tone}` }, entry.text));
      }
      lastId = newest;
      while (list.childElementCount > log.length) list.firstElementChild?.remove();
      if (follow) toBottom();
    },
  };
}
