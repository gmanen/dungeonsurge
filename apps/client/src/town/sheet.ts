/** A page that lies open over the city: the frame that the store, the shops and others are put in. */
import { h, type Child } from "../dom.ts";

export interface Sheet {
  /** Where the page itself goes. */
  body: HTMLElement;
  close(): void;
}

/**
 * Opens an empty sheet over `host` until a tap beside it, Escape or its button puts it away. `aside`
 * stands in the head, before that button.
 */
export function openSheet(
  host: HTMLElement,
  options: { title: string; aside?: Child; onClose?(): void },
): Sheet {
  const before = document.activeElement;
  const back = h(
    "button",
    { class: "primary", attrs: { type: "button", "data-sheet": "close" }, on: { click: close } },
    "Back to the city",
  );
  const body = h("div", { class: "sheet-body" });
  const element = h(
    "div",
    {
      class: "things",
      attrs: { role: "dialog", "aria-modal": "true", "aria-label": options.title },
      on: {
        click: (e) => {
          if (e.target === element) close();
        },
        // What lies below is not walked on.
        pointerdown: (e) => e.stopPropagation(),
        wheel: (e) => e.stopPropagation(),
      },
    },
    h(
      "div",
      { class: "panel things-sheet" },
      h("header", null, h("h2", null, options.title), options.aside, back),
      body,
    ),
  );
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
  back.focus({ preventScroll: true });
  return { body, close };
}
