/**
 * The picture beside the form of whoever has a look: the same figure as in the game, and sliders for their body, which go as
 * far as the data allows (bodies.json). A body itself is shown as usual and at both ends of its limits.
 */
import { BODY_SETTINGS, type BodyBase, type Content, type RawContent } from "@dungeonsurge/content"; // prettier-ignore
import { h, replace, type Child } from "../dom.ts";
import type { FigureSpec } from "../scene/appearance.ts";
import { createWardrobeView, type Act, type WardrobeView } from "../wardrobe/view.ts";
import { label, setAt } from "./data.ts";
import {
  bodyIn,
  figureOf,
  withBody,
  withSetting,
  type Appearance,
  type End,
  type Value,
} from "./looks.ts";

export interface LookOptions {
  raw(): RawContent;
  /** `redraw`: fields came or went. `step`: what is being moved, to undo it in one go. */
  change(value: Value, redraw: boolean, step?: string): void;
  /** What was being moved is let go: the form shows the last of it. */
  settled(): void;
}

export interface LookPanel {
  readonly element: HTMLElement;
  /** Shows an entry as it is now; null for one that is nobody. */
  show(collection: string, value: Value | null): void;
  close(): void;
}

const ACTS: ReadonlyArray<[Act, string]> = [["stand", "Stand"], ["walk", "Walk"], ["run", "Run"], ["guard", "Weapon out"], ["fold-arms", "Fold arms"], ["sit-read", "Sit"]]; // prettier-ignore
const ENDS: ReadonlyArray<[End, string]> = [["min", "All at the least"], ["usual", "Usual"], ["max", "All at the most"]]; // prettier-ignore

export function createLookPanel(o: LookOptions): LookPanel {
  let view: WardrobeView | null = null;
  let end: End = "usual";
  let shown = "";
  /** A slider is being moved: it stays where it is, under the finger. */
  let moving = false;
  /** Asked for while another was getting dressed: only the last of these is worth the work. */
  let waiting: FigureSpec | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stage = h("div", { class: "ed-look-stage" });
  const note = h("p", { class: "ed-help", attrs: { role: "status" } });
  const controls = h("div", { class: "ed-look-controls" });
  const element = h(
    "section",
    { class: "ed-look", attrs: { hidden: true } },
    stage,
    note,
    controls,
  );

  let held: number | null = null;
  stage.addEventListener("pointerdown", (e) => {
    stage.setPointerCapture(e.pointerId);
    held = e.clientX;
  });
  stage.addEventListener("pointermove", (e) => {
    if (held === null || !view) return;
    view.turn += (e.clientX - held) * 0.012;
    held = e.clientX;
  });
  for (const type of ["pointerup", "pointercancel"] as const)
    stage.addEventListener(type, () => (held = null));

  function draw(spec: FigureSpec): void {
    const key = JSON.stringify(spec);
    if (key === shown) return;
    shown = key;
    if (!view) {
      view = createWardrobeView();
      // Far enough off for the tallest.
      view.lens = { at: 1.12, far: 11.5, pitch: 0.1 };
      stage.append(view.canvas);
      view.show(spec);
    } else waiting = spec;
    timer ??= setInterval(() => {
      if (!view?.ready) return;
      if (waiting) view.show(waiting);
      waiting = null;
    }, 60);
  }

  const pressed = (text: string, on: boolean, click: () => void) =>
    h(
      "button",
      { class: "ed-small", attrs: { type: "button", "aria-pressed": String(on) }, on: { click } },
      text,
    );

  function acts(again: () => void): Child {
    return h(
      "div",
      { class: "ed-actions" },
      ACTS.map(([act, text]) =>
        pressed(text, view?.act === act, () => {
          if (view) view.act = act;
          again();
        }),
      ),
    );
  }

  /** Face, hair and eyes, of those a player chooses from. Whoever is drawn on their own keeps their head. */
  function head(value: Value, base: string): Child {
    const { parts } = value.appearance as Appearance;
    if (!parts || parts.who !== undefined) return null;
    const { registration } = o.raw() as unknown as Content;
    const sex = registration.sexes.find((s) => s.id === base);
    if (!sex) return null;
    const lists = { face: sex.faces, hair: sex.hair, eyes: sex.gazes } as const;
    return (["face", "hair", "eyes"] as const).map((key) => {
      const el = h(
        "select",
        {
          attrs: { id: `look-${key}` },
          on: {
            change: () =>
              o.change(setAt(value, ["appearance", "parts", key], el.value) as Value, true),
          },
        },
        lists[key].map((x) => h("option", { attrs: { value: x.part } }, x.name)),
      );
      el.value = parts[key] ?? "";
      return h("label", { class: "ed-slider" }, label(key), el);
    });
  }

  function sliders(value: Value): Child {
    const bodies = (o.raw() as unknown as Content).bodies;
    const body = bodyIn(value);
    const give = (base: BodyBase) => () => o.change(withBody(o.raw(), value, base.id), true);
    const bases = h(
      "div",
      { class: "ed-actions" },
      bodies.map((b) => pressed(b.name, body?.base === b.id, give(b))),
    );
    const base = bodies.find((b) => b.id === body?.base);
    if (!body || !base)
      return [
        h("p", { class: "ed-help" }, "Give them a body with settings. They then wear clothes that others wear too, not ones drawn for them alone."), // prettier-ignore
        bases,
      ];
    let now = value;
    return [
      bases,
      (["height", ...BODY_SETTINGS] as const).map((key) => {
        const { min, max } = key === "height" ? base.height : base.limits[key];
        const usual = key === "height" ? base.height.usual : 0;
        const said = (n: number) => (key === "height" ? `${n} cm` : n.toFixed(2));
        const out = h("output", null, said(body[key] ?? usual));
        const set = () => {
          now = withSetting(now, key, Number(input.value), usual);
          out.textContent = said(Number(input.value));
          moving = true;
          o.change(now, false, `look-${key}`);
          moving = false;
        };
        const input: HTMLInputElement = h("input", {
          attrs: { id: `look-${key}`, type: "range", min, max, step: key === "height" ? 1 : 0.05 },
          on: { input: set, change: o.settled },
        });
        input.value = String(body[key] ?? usual);
        return h("label", { class: "ed-slider" }, label(key), input, out);
      }),
      head(value, base.id),
    ];
  }

  function show(collection: string, value: Value | null): void {
    let spec: FigureSpec | null = null;
    note.textContent = "";
    try {
      spec = value && figureOf(o.raw(), collection, value, end);
      element.hidden = !spec;
      if (spec) draw(spec);
    } catch {
      // Half written data, or a browser without 3D pictures: the form works all the same.
      element.hidden = !value;
      note.textContent = "No picture of this yet.";
    }
    if (moving) return;
    if (!value || element.hidden) return replace(controls);
    const again = () => show(collection, value);
    replace(
      controls,
      acts(again),
      collection === "bodies"
        ? h(
            "div",
            { class: "ed-actions" },
            ENDS.map(([id, text]) =>
              pressed(text, end === id, () => {
                end = id;
                again();
              }),
            ),
          )
        : sliders(value),
    );
  }

  return {
    element,
    show,
    close() {
      clearInterval(timer);
      view?.close();
    },
  };
}
