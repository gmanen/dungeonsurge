/**
 * Sprinting with a thumb: a button in the place where a fight has the dodge,
 * as Space is both on a keyboard. It sprints for as long as it is held.
 */
import { h } from "../dom.ts";
import { drawSymbol } from "../fight/symbols.ts";

export interface SprintButton {
  readonly element: HTMLElement;
  held(): boolean;
  /** Lets go of it, whatever the finger does. */
  release(): void;
}

export function createSprintButton(): SprintButton {
  let finger: number | null = null;
  const element = h(
    "button",
    { class: "skill-slot sprint-slot", attrs: { type: "button", "data-sprint": "", tabindex: -1 } },
    h("span", { class: "slot-face" }, drawSymbol("sprint")),
    h("span", { class: "slot-name" }, "Sprint"),
  );
  function release(): void {
    finger = null;
    element.classList.remove("is-held");
  }
  element.addEventListener("pointerdown", (e) => {
    finger = e.pointerId;
    // The thumb may slide off it and still sprint.
    element.setPointerCapture(e.pointerId);
    element.classList.add("is-held");
  });
  const onEnd = (e: PointerEvent): void => {
    if (e.pointerId === finger) release();
  };
  element.addEventListener("pointerup", onEnd);
  element.addEventListener("pointercancel", onEnd);
  element.addEventListener("lostpointercapture", onEnd);
  element.addEventListener("contextmenu", (e) => e.preventDefault());

  return { element, held: () => finger !== null, release };
}
