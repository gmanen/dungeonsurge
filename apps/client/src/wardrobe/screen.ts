/**
 * The character test: one character whose parts can be changed, to judge
 * whether a character made of parts looks good enough. Nothing here is kept,
 * and nothing here is in the rules.
 */
import { createRng } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { HELD } from "../scene/models/gear.ts";
import { KIT_ARMOR, KIT_EARS, KIT_FACES, KIT_HAIR, type KitLook } from "../scene/models/kit.ts";
import { chanceLook, CLOTHS, EYES, FIRST_LOOK, HAIRS, SKINS } from "./looks.ts";
import { createWardrobeView, ACTS, type Shot, type WardrobeView } from "./view.ts";

export interface WardrobeScreen {
  readonly view: WardrobeView;
  look: KitLook;
  close(): void;
}

const LABELS: Readonly<Record<string, string>> = {
  tousled: "Tousled",
  spiky: "Spiky",
  ponytail: "Ponytail",
  flowing: "Long",
  bob: "Bob",
  calm: "Calm",
  bright: "Bright",
  stern: "Stern",
  round: "Round",
  pointed: "Pointed",
  plain: "No armour",
  cloth: "Cloth",
  leather: "Leather",
  plate: "Plate",
  common: "Common",
  rare: "Rare",
  face: "Face",
  body: "Whole body",
  game: "As in the game",
  stand: "Stand",
  guard: "Weapon out",
  walk: "Walk",
  run: "Run",
  sit: "Sit",
  stretch: "Stretch",
  scan: "Look about",
  "warm-hands": "Warm hands",
  "fold-arms": "Fold arms",
  practise: "Practise",
  "sit-read": "Read",
  toss: "Toss a pebble",
  trace: "Draw in the dust",
  meditate: "Meditate",
};
const label = (id: string): string => LABELS[id] ?? id;

/** What each armour is worn with here. */
const WEAPONS: Readonly<Record<string, readonly string[]>> = {
  plain: [],
  cloth: ["staff"],
  leather: ["sword"],
  plate: ["sword", "round-shield"],
};

export function openWardrobe(root: HTMLElement, onBack: () => void): WardrobeScreen {
  const view = createWardrobeView();
  let look = FIRST_LOOK;
  let dice = 1;
  const panel = h("div", { class: "wardrobe-panel" });

  function show(next: KitLook): void {
    look = next;
    view.show({
      body: "human",
      scale: 1,
      skin: look.colors.skin,
      colors: { main: look.colors.main, trim: look.colors.trim },
      gear: (WEAPONS[look.armor] ?? []).filter((model) => HELD[model]),
      parts: look,
    });
    draw();
  }

  const row = (title: string, ...children: HTMLElement[]) =>
    h(
      "div",
      { class: "wardrobe-row", attrs: { role: "group", "aria-label": title } },
      h("h3", null, title),
      h("div", { class: "wardrobe-choices" }, children),
    );
  const choice = (id: string, on: boolean, pick: () => void) =>
    h(
      "button",
      {
        class: on ? "is-on" : "",
        attrs: { type: "button", "aria-pressed": String(on) },
        on: { click: pick },
      },
      label(id),
    );
  const swatch = (color: string, title: string, on: boolean, pick: () => void, second?: string) =>
    h("button", {
      class: `swatch${on ? " is-on" : ""}`,
      title,
      style: {
        background: second ? `linear-gradient(135deg, ${color} 55%, ${second} 55%)` : color,
      },
      attrs: { type: "button", "aria-pressed": String(on), "aria-label": title },
      on: { click: pick },
    });
  const colorRow = (title: string, key: "skin" | "hair" | "eyes", list: readonly string[]) =>
    row(
      title,
      ...list.map((c, i) =>
        swatch(c, `${title} ${i + 1}`, look.colors[key] === c, () =>
          show({ ...look, colors: { ...look.colors, [key]: c } }),
        ),
      ),
    );

  function draw(): void {
    replace(
      panel,
      h(
        "div",
        { class: "wardrobe-head" },
        h("h2", null, "Character test"),
        h("button", { attrs: { type: "button" }, on: { click: onBack } }, "Back"),
      ),
      h("p", { class: "muted small" }, "One body, swappable parts. Drag the character to turn it."),
      row(
        "Armour",
        ...KIT_ARMOR.map((a) => choice(a, look.armor === a, () => show({ ...look, armor: a }))),
      ),
      row(
        "Rarity",
        ...["common", "rare"].map((r) =>
          choice(r, look.fine === (r === "rare"), () => show({ ...look, fine: r === "rare" })),
        ),
      ),
      row(
        "Clothes colours",
        ...CLOTHS.map((c) =>
          swatch(
            c.main,
            c.name,
            look.colors.main === c.main,
            () => show({ ...look, colors: { ...look.colors, main: c.main, trim: c.trim } }),
            c.trim,
          ),
        ),
      ),
      row(
        "Hair",
        ...KIT_HAIR.map((s) => choice(s, look.hair === s, () => show({ ...look, hair: s }))),
      ),
      colorRow("Hair colour", "hair", HAIRS),
      row(
        "Face",
        ...KIT_FACES.map((f) => choice(f, look.face === f, () => show({ ...look, face: f }))),
      ),
      colorRow("Eyes", "eyes", EYES),
      row(
        "Ears",
        ...KIT_EARS.map((e) => choice(e, look.ears === e, () => show({ ...look, ears: e }))),
      ),
      colorRow("Skin", "skin", SKINS),
      row(
        "View",
        ...(["face", "body", "game"] as const satisfies readonly Shot[]).map((s) =>
          choice(s, view.shot === s, () => {
            view.shot = s;
            draw();
          }),
        ),
      ),
      row(
        "Movement",
        ...ACTS.map((a) =>
          choice(a, view.act === a, () => {
            view.act = a;
            draw();
          }),
        ),
        h(
          "button",
          {
            attrs: { type: "button" },
            on: {
              click: () => {
                view.act = "guard";
                draw();
                view.strike();
              },
            },
          },
          "Strike",
        ),
      ),
      h(
        "button",
        {
          class: "primary",
          attrs: { type: "button" },
          on: { click: () => show(chanceLook(createRng(dice++))) },
        },
        "Somebody else",
      ),
    );
  }

  const stage = h("div", { class: "wardrobe-stage" }, view.canvas);
  let held: number | null = null;
  stage.addEventListener("pointerdown", (e) => {
    held = e.clientX;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (held === null) return;
    view.turn += (e.clientX - held) * 0.01;
    held = e.clientX;
  });
  for (const end of ["pointerup", "pointercancel"] as const)
    stage.addEventListener(end, () => (held = null));

  replace(root, h("div", { class: "wardrobe" }, stage, panel));
  show(look);
  return {
    view,
    get look() {
      return look;
    },
    set look(next) {
      show(next);
    },
    close: () => view.close(),
  };
}
