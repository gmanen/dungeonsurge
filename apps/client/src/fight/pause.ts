/** The pause panel: the controls, the volumes and Auto. The same in a fight and in the dungeon. */
import type { Mixer } from "../audio/mixer.ts";
import { loadSoundSettings, saveSoundSettings } from "../audio/settings.ts";
import { h, type Child } from "../dom.ts";
import { browserStorage } from "../setup/library.ts";
import { ANY_WALK_KEYS, askWalkKeys, byTouch } from "./input.ts";
import { controls, TOUCH_CONTROLS } from "./words.ts";

export interface PauseOptions {
  mixer: Mixer;
  auto: boolean;
  onAuto(auto: boolean): void;
  onResume(): void;
  /** What else belongs there: in a run, where it is and the way out of it. */
  more?: Child;
}

export function createPausePanel(options: PauseOptions): HTMLElement {
  const storage = browserStorage();
  const volumes = loadSoundSettings(storage);
  const keys = h("dt", null, ANY_WALK_KEYS);
  void askWalkKeys().then((label) => (keys.textContent = label));
  const auto = h("input", {
    attrs: { type: "checkbox", id: "auto", checked: options.auto },
    on: { change: () => options.onAuto(auto.checked) },
  });
  return h(
    "div",
    { class: "pause-panel", attrs: { hidden: true, "data-paused": "" } },
    h(
      "div",
      { class: "panel" },
      h("h2", null, "Paused"),
      h(
        "dl",
        { class: "controls-list" },
        byTouch()
          ? TOUCH_CONTROLS.map(([touch, what]) => [h("dt", null, touch), h("dd", null, what)])
          : controls("").map(([key, what], i) => [
              i === 0 ? keys : h("dt", null, key),
              h("dd", null, what),
            ]),
      ),
      h(
        "div",
        { class: "volumes" },
        (["voices", "effects"] as const).map((kind) => {
          const slider = h("input", {
            attrs: {
              type: "range",
              min: 0,
              max: 100,
              value: Math.round(volumes[kind] * 100),
              "data-volume": kind,
            },
            on: {
              input: () => {
                volumes[kind] = Number(slider.value) / 100;
                options.mixer.setVolumes(volumes);
                saveSoundSettings(storage, volumes);
              },
            },
          });
          return h("label", null, kind === "voices" ? "Voices" : "Effects", slider);
        }),
      ),
      h("label", { class: "auto" }, auto, " Auto: the game plays your character in fights"),
      h(
        "button",
        {
          class: "primary",
          attrs: { type: "button", "data-resume": "" },
          on: { click: options.onResume },
        },
        "Resume",
      ),
      options.more,
    ),
  );
}
