/**
 * Walking with a thumb: a round pad at the lower left of a touch screen. It
 * follows the finger that took hold of it and no other, so that the other hand
 * is free to strike and to use skills meanwhile.
 */
import type { Vec } from "@dungeonsurge/core";
import { h } from "../dom.ts";
import { stickWay } from "./input.ts";

export interface Stick {
  readonly element: HTMLElement;
  /** The way it is pushed on the screen, of length 1; null while it is let go. */
  way(): Vec | null;
  /** Lets go of it, whatever the finger does. */
  release(): void;
}

/** How far the knob goes from the middle, as a share of the pad's width. */
const REACH = 0.32;

export function createStick(): Stick {
  const knob = h("span", { class: "stick-knob" });
  const element = h("div", { class: "stick", attrs: { "aria-hidden": "true" } }, knob);
  let finger: number | null = null;
  let way: Vec | null = null;

  function release(): void {
    finger = null;
    way = null;
    knob.style.transform = "";
    element.classList.remove("is-held");
  }
  function push(e: PointerEvent): void {
    const pad = element.getBoundingClientRect();
    const reach = pad.width * REACH;
    const x = e.clientX - (pad.left + pad.width / 2);
    const y = e.clientY - (pad.top + pad.height / 2);
    way = stickWay(x / reach, y / reach);
    const short = Math.min(1, reach / Math.max(1, Math.hypot(x, y)));
    knob.style.transform = `translate(${x * short}px, ${y * short}px)`;
  }
  element.addEventListener("pointerdown", (e) => {
    if (finger !== null) return;
    finger = e.pointerId;
    // The thumb may slide off the pad and still steer.
    element.setPointerCapture(e.pointerId);
    element.classList.add("is-held");
    push(e);
  });
  element.addEventListener("pointermove", (e) => {
    if (e.pointerId === finger) push(e);
  });
  const onEnd = (e: PointerEvent): void => {
    if (e.pointerId === finger) release();
  };
  element.addEventListener("pointerup", onEnd);
  element.addEventListener("pointercancel", onEnd);
  element.addEventListener("lostpointercapture", onEnd);
  element.addEventListener("contextmenu", (e) => e.preventDefault());

  return { element, way: () => way, release };
}
