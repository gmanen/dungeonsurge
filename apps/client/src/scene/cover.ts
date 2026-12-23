/**
 * What hides the scene while it gets ready. The bar moves by a CSS transform,
 * which the browser keeps going while the page itself is busy.
 */
import { h } from "../dom.ts";

/** Covers the page, and returns the function that uncovers it. */
export function coverPage(): () => void {
  const element = h(
    "div",
    { class: "scene-cover", attrs: { role: "status" } },
    h("p", null, "Preparing the dungeon…"),
    h("div", { class: "scene-cover-bar" }, h("i")),
  );
  document.body.append(element);
  return () => element.remove();
}
