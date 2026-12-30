/**
 * What a thing tells about itself, in a small sheet beside its picture. A mouse resting on the picture
 * reads it; a click, a tap or Enter pins it, with what can be done. One is open at a time. Escape or a
 * tap elsewhere closes it, and does nothing else.
 */
import { h, type Child } from "./dom.ts";

export interface Told {
  /** Finds the thing again when its page is drawn anew; one of a kind on the page. */
  name: string;
  /** Read out for the picture and its sheet. */
  label: string;
  about(): Child;
  /** What can be done with it: only on a pinned sheet. */
  acts?(): Child;
}

/** How long a mouse rests on a picture before it tells, in milliseconds. */
const REST = 90;
/** Room between the sheet, the picture and the edge of the screen. */
const GAP = 8;

const told = new WeakMap<HTMLElement, Told>();
let open: { sheet: HTMLElement; anchor: HTMLElement; pinned: boolean } | null = null;
let resting = 0;

/** Makes a button tell about its thing. */
export function tells<T extends HTMLElement>(anchor: T, what: Told): T {
  told.set(anchor, what);
  anchor.dataset.thing = what.name;
  anchor.setAttribute("aria-haspopup", "dialog");
  anchor.setAttribute("aria-expanded", "false");
  anchor.addEventListener("click", (e) => {
    if (open?.pinned && open.anchor === anchor) return void closePopover();
    show(anchor, true);
    // Without a mouse or a finger, what can be done is the next thing one wants.
    if (e.detail === 0) open?.sheet.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  });
  anchor.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse" || open?.pinned) return;
    window.clearTimeout(resting);
    resting = window.setTimeout(() => {
      if (anchor.isConnected && !open?.pinned) show(anchor, false);
    }, REST);
  });
  anchor.addEventListener("pointerleave", () => {
    window.clearTimeout(resting);
    if (open && !open.pinned && open.anchor === anchor) closePopover();
  });
  return anchor;
}

/** A picture that tells: `look` adds to its class. */
export const thingTile = (what: Told, face: Child, look = ""): HTMLElement =>
  tells(
    h(
      "button",
      { class: `thing-tile ${look}`.trim(), attrs: { type: "button", "aria-label": what.label } },
      face,
    ),
    what,
  );

function show(anchor: HTMLElement, pinned: boolean): void {
  const what = told.get(anchor);
  if (!what) return;
  closePopover();
  window.clearTimeout(resting);
  const acts = what.acts?.();
  const sheet = h(
    "div",
    {
      class: `thing-popover${pinned ? " is-pinned" : ""}`,
      attrs: { popover: "manual", role: "dialog", "aria-label": what.label },
      // What lies below is neither walked on nor closed.
      on: {
        click: (e) => e.stopPropagation(),
        pointerdown: (e) => e.stopPropagation(),
        wheel: (e) => e.stopPropagation(),
      },
    },
    h("div", { class: "thing-words" }, what.about()),
    acts &&
      (pinned
        ? h("div", { class: "thing-acts" }, acts)
        : h("p", { class: "muted thing-more" }, "Click for what you can do with it.")),
  );
  // Unfolding something in it takes more room.
  sheet.addEventListener("toggle", () => place(), true);
  (anchor.closest<HTMLElement>('[role="dialog"], .things') ?? document.body).append(sheet);
  // Over everything, wherever the page scrolls or cuts off.
  sheet.showPopover?.();
  open = { sheet, anchor, pinned };
  anchor.setAttribute("aria-expanded", String(pinned));
  place();
}

/** Under the picture where there is room, else over or beside it, else wherever it fits. */
function place(): void {
  if (!open) return;
  const { sheet, anchor } = open;
  const at = anchor.getBoundingClientRect();
  if (at.width === 0) return void closePopover();
  sheet.style.maxHeight = "";
  const [wide, high] = [window.innerWidth, window.innerHeight];
  const { width } = sheet.getBoundingClientRect();
  // As tall as it would like to be: its words scroll when they have to.
  const words = sheet.querySelector<HTMLElement>(".thing-words")!;
  const tall = sheet.offsetHeight + words.scrollHeight - words.clientHeight;
  const spot = popoverSpot(at, { width, height: tall }, { width: wide, height: high });
  sheet.style.left = `${spot.left}px`;
  sheet.style.top = `${spot.top}px`;
  sheet.style.maxHeight = `${spot.height}px`;
}

interface Size {
  width: number;
  height: number;
}

/** Where a sheet of that size goes, and how tall it may be. */
export function popoverSpot(
  anchor: { left: number; right: number; top: number; bottom: number },
  sheet: Size,
  screen: Size,
): { left: number; top: number; height: number } {
  const clamp = (at: number, size: number, room: number): number =>
    Math.max(GAP, Math.min(at, room - GAP - size));
  const middle = (anchor.left + anchor.right - sheet.width) / 2;
  const left = clamp(middle, sheet.width, screen.width);
  const below = screen.height - GAP - (anchor.bottom + GAP);
  const above = anchor.top - GAP - GAP;
  if (sheet.height <= below) return { left, top: anchor.bottom + GAP, height: sheet.height };
  if (sheet.height <= above)
    return { left, top: anchor.top - GAP - sheet.height, height: sheet.height };
  const height = Math.min(sheet.height, screen.height - 2 * GAP);
  const top = clamp((anchor.top + anchor.bottom - height) / 2, height, screen.height);
  if (anchor.right + 2 * GAP + sheet.width <= screen.width)
    return { left: anchor.right + GAP, top, height };
  if (anchor.left - 2 * GAP - sheet.width >= 0)
    return { left: anchor.left - GAP - sheet.width, top, height };
  // A phone, and much to tell: the picture may be covered, the words may not be cut off.
  return { left, top, height };
}

/** Closes the sheet that is open; whether there was one that somebody had pinned. */
export function closePopover(): boolean {
  if (!open) return false;
  const { sheet, anchor, pinned } = open;
  open = null;
  const shown = sheet.isConnected;
  const inside = sheet.contains(document.activeElement);
  sheet.remove();
  anchor.setAttribute("aria-expanded", "false");
  if (inside) anchor.focus({ preventScroll: true });
  return pinned && shown;
}

/** After `pages` were drawn anew: the sheet tells what is so now, or closes when its thing is gone. */
export function refreshPopover(...pages: HTMLElement[]): void {
  if (!open || open.anchor.isConnected) return;
  const { sheet, pinned, anchor } = open;
  const name = told.get(anchor)?.name;
  const again = pages
    .flatMap((page) => [...page.querySelectorAll<HTMLElement>("[data-thing]")])
    .find((tile) => tile.dataset.thing === name);
  const button = sheet.contains(document.activeElement)
    ? [...sheet.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement)
    : -1;
  const read = sheet.querySelector(".thing-words")?.scrollTop ?? 0;
  if (!again) return void closePopover();
  show(again, pinned);
  const now = open?.sheet;
  now?.querySelector(".thing-words")?.scrollTo(0, read);
  if (button >= 0) now?.querySelectorAll("button")[button]?.focus();
}

if (typeof window !== "undefined") {
  // From the start, so that they hear of it before the page below, which would close as well.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !closePopover()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    (e) => {
      const at = e.target instanceof Element ? e.target : null;
      if (!open || !at || open.sheet.contains(at) || open.anchor.contains(at)) return;
      if (!closePopover() || at.closest("button, a, input, summary")) return;
      // The tap was for the sheet: the page behind it stays.
      const swallow = (click: Event): void => click.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 600);
    },
    true,
  );
  const follow = (e: Event): void => {
    if (open && !(e.target instanceof Node && open.sheet.contains(e.target))) place();
  };
  window.addEventListener("scroll", follow, true);
  window.addEventListener("resize", follow);
}
