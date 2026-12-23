/**
 * The action fight screen of the sandbox (GDD 6.8): one encounter in real
 * time with pause, as in Baldur's Gate or Pillars of Eternity. The arena
 * fills the middle; the HUD and the input are `mountActionHud`'s, the same
 * ones a dungeon run mounts over its world view. It holds no rules.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import type { Vec } from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { browserStorage } from "../setup/library.ts";
import { monsterLooks, type ArenaRenderer } from "../fight/renderer.ts";
import { createEndScreen } from "../hud/endScreen.ts";
import { unitLabels } from "../labels.ts";
import type { Point } from "../layout.ts";
import { randomSeed, type FightChoice } from "../setup/model.ts";
import { startActionFight, type ActionFight } from "./fight.ts";
import { durationText } from "./meters.ts";
import { mountActionHud } from "./mount.ts";
import { loadActionSettings } from "./settings.ts";

export interface ActionScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: ArenaRenderer;
  choice: FightChoice;
  /** Autoplay at the start: the AI plays the player's character too. */
  auto: boolean;
  onBack(): void;
  onRestart(seed: number): void;
  onSettings(settings: { auto: boolean }): void;
}

export interface ActionScreen {
  fight: ActionFight;
  /** What the notice line near the skill bar says now ("" when nothing). */
  notice(): string;
  /** The page point of a world point: for scripted mouse moves. */
  pagePoint(at: Vec): Point | null;
  close(): void;
}

export function openActionScreen(options: ActionScreenOptions): ActionScreen {
  const { content, renderer, choice } = options;
  const storage = browserStorage();
  const settings = loadActionSettings(storage);
  const fight = startActionFight(content, choice, { auto: options.auto, speed: settings.speed });
  const encounter = indexContent(content).encounters.get(choice.encounter);
  const labels = unitLabels(Object.values(fight.state.combat.units));

  const endScreen = createEndScreen({
    retry: () => options.onRestart(choice.seed),
    newSeed: () => options.onRestart(randomSeed()),
    back: options.onBack,
  });
  const host = h("div", { class: "arena-host" });
  const element = h("div", { class: "fight-screen action-screen" });
  renderer.setCamera(null);
  const hud = mountActionHud({
    content,
    renderer,
    fight,
    host,
    frame: element,
    settings,
    storage,
    onAuto: (auto) => options.onSettings({ auto }),
    onUpdate: () =>
      endScreen.update(
        fight.state.combat,
        choice.seed,
        labels,
        fight.over,
        durationText(fight.state.time),
      ),
  });
  const p = hud.parts;
  replace(
    element,
    h(
      "header",
      { class: "top-bar" },
      h(
        "button",
        { class: "back", attrs: { type: "button" }, on: { click: options.onBack } },
        "← Setup",
      ),
      h(
        "div",
        { class: "fight-title" },
        h("b", null, encounter?.name ?? choice.encounter),
        h("span", { class: "muted" }, `seed ${choice.seed} · real time with pause`),
      ),
      h("div", { class: "action-top-mid" }, p.clock, p.speedControl),
      h(
        "div",
        { class: "fight-controls" },
        p.autoLabel,
        p.pauseButton,
        p.autoPause,
        p.helpButton,
        h(
          "button",
          {
            attrs: { type: "button" },
            title: "Start this fight again with the same seed",
            on: { click: () => options.onRestart(choice.seed) },
          },
          "Restart",
        ),
      ),
    ),
    h("aside", { class: "side side-left" }, p.leader, p.companions),
    h(
      "main",
      { class: "arena" },
      host,
      p.flash,
      p.ticker,
      p.pauseBanner,
      p.help,
      endScreen.element,
    ),
    h("aside", { class: "side side-right" }, p.enemies, p.log),
    p.skillBar,
  );
  replace(options.root, element);
  renderer.mount(host);
  void renderer.prepare(fight.choice.party, monsterLooks(Object.values(fight.state.combat.units)));

  return {
    fight,
    notice: hud.notice,
    pagePoint: hud.pagePoint,
    close() {
      hud.close();
      element.remove();
    },
  };
}
