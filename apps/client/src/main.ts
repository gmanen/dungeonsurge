/**
 * Dungeon Surge M1 client: a combat sandbox. A setup screen picks the
 * encounter, the player's character, its companions and the seed; the fight
 * screen plays it. The client holds no rules: it shows the state from the
 * rules core and sends commands.
 */
import { loadContent, type Content } from "@dungeonsurge/content";
import { createArenaRenderer, type ArenaRenderer } from "./fight/renderer.ts";
import { openFightScreen, type FightScreen } from "./fight/screen.ts";
import { orderName } from "./action/orders.ts";
import { openActionScreen, type ActionScreen } from "./action/screen.ts";
import type { ActionHook, TestHook } from "./hook.ts";
import { h, replace } from "./dom.ts";
import { formatParams, parseParams, type LinkParams } from "./params.ts";
import { browserStorage, createLibrary } from "./setup/library.ts";
import {
  fightChoice,
  modelFromParams,
  paramsFromModel,
  setupProblems,
  type SetupModel,
} from "./setup/model.ts";
import { openSetupScreen } from "./setup/screen.ts";
import "./style.css";

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

async function boot(root: HTMLElement): Promise<void> {
  let content: Content;
  try {
    content = loadContent();
  } catch (error) {
    replace(root, h("pre", { class: "fatal" }, message(error)));
    return;
  }

  let renderer: ArenaRenderer | null = null;
  /** One Pixi application for the whole page, created when the first fight starts. */
  let rendererReady: Promise<ArenaRenderer> | null = null;
  let screen: { close(): void } | null = null;
  let fightScreen: FightScreen | null = null;
  let actionScreen: ActionScreen | null = null;
  let kind: TestHook["screen"] = "loading";

  // Without a query string the page opens on the setup screen; a link with an
  // encounter jumps straight into the fight.
  const link = modelFromParams(content, parseParams(window.location.search));
  let model: SetupModel = link.model;
  /** The builds made in the editor. Falls back to memory where storage is not allowed. */
  const library = createLibrary(browserStorage());

  /** Keeps the address bar a link to what is on screen, where the page is allowed to. */
  function setUrl(params: LinkParams | null): void {
    const query = params ? formatParams(params) : "";
    try {
      window.history.replaceState(null, "", `${window.location.pathname}${query}`);
    } catch {
      // A sandboxed or embedded page may not rewrite its address: the game does not need it.
    }
  }

  function showSetup(notes: string[] = []): void {
    screen?.close();
    fightScreen = null;
    actionScreen = null;
    kind = "setup";
    setUrl(null);
    screen = openSetupScreen({
      content,
      root,
      model,
      library,
      notes,
      onChange: (next) => {
        model = next;
      },
      onStart: (next) => {
        model = next;
        void showFight();
      },
    });
  }

  async function showFight(): Promise<void> {
    const problems = setupProblems(content, model);
    if (problems.length > 0) {
      showSetup(problems);
      return;
    }
    try {
      rendererReady ??= createArenaRenderer();
      renderer = await rendererReady;
      screen?.close();
      fightScreen = null;
      actionScreen = null;
      if (model.mode === "action") {
        actionScreen = openActionScreen({
          content,
          root,
          renderer,
          choice: fightChoice(content, model),
          auto: model.auto,
          onBack: () => showSetup(),
          onRestart: (seed) => {
            model = { ...model, seed };
            void showFight();
          },
          onSettings: (settings) => {
            model = { ...model, ...settings };
            setUrl(paramsFromModel(content, model));
          },
        });
        screen = actionScreen;
        kind = "action";
        setUrl(paramsFromModel(content, model));
        return;
      }
      fightScreen = openFightScreen({
        content,
        root,
        renderer,
        choice: fightChoice(content, model),
        auto: model.auto,
        speed: model.speed,
        controlCompanions: model.controlCompanions,
        onBack: () => showSetup(),
        onRestart: (seed) => {
          model = { ...model, seed };
          void showFight();
        },
        onSettings: (settings) => {
          model = { ...model, ...settings };
          setUrl(paramsFromModel(content, model));
        },
      });
      screen = fightScreen;
      kind = "fight";
      setUrl(paramsFromModel(content, model));
    } catch (error) {
      console.error(error);
      showSetup([`The fight could not start: ${message(error)}`]);
    }
  }

  const fight = () => fightScreen?.fight ?? null;
  const action = (): ActionHook | null => {
    const shown = actionScreen;
    if (!shown) return null;
    const f = shown.fight;
    return {
      get state() {
        return f.state;
      },
      get time() {
        return f.state.time;
      },
      events: f.events,
      acts: f.acts,
      get log() {
        return f.log.map((line) => line.text);
      },
      get notice() {
        return shown.notice();
      },
      get paused() {
        return f.paused;
      },
      get pauseReason() {
        return f.pauseReason;
      },
      get auto() {
        return f.auto;
      },
      get speed() {
        return f.speed;
      },
      get queue() {
        return f.orders.map((order) => orderName(content, order));
      },
      get callouts() {
        return f.callouts.map((c) => `${c.unit}: ${c.text}`);
      },
      leader: f.leaderId,
      steps(count, input = {}) {
        const { act, ...held } = input;
        if (act) f.queue(act);
        for (let i = 0; i < count && !f.over; i++) f.step(held);
        return f.state;
      },
      setPaused: (on) => f.setPaused(on),
      setAuto: (on) => f.setAuto(on),
      setSpeed: (speed) => f.setSpeed(speed),
      pagePoint: (at) => shown.pagePoint(at),
    };
  };
  const hook: TestHook = {
    get screen() {
      return kind;
    },
    get mode() {
      return model.mode;
    },
    get action() {
      return action();
    },
    content,
    get state() {
      return fight()?.store.get().state ?? null;
    },
    get view() {
      return fight()?.store.get().view ?? null;
    },
    get busy() {
      return fight()?.store.get().busy ?? false;
    },
    get events() {
      return fight()?.events() ?? [];
    },
    get commands() {
      return fight()?.commands() ?? [];
    },
    get log() {
      return (
        fight()
          ?.store.get()
          .log.map((line) => line.text) ?? []
      );
    },
    start(params) {
      const next = modelFromParams(content, params, model);
      const problems = [...next.notes, ...setupProblems(content, next.model)];
      if (problems.length > 0) throw new Error(problems.join(" "));
      model = next.model;
      void showFight();
    },
    command(command) {
      return fight()?.command(command) ?? { ok: false, error: "No fight is running." };
    },
    step: () => fight()?.step() ?? null,
    runToEnd: (maxCommands) => fight()?.runToEnd(maxCommands) ?? null,
    whenIdle: () => fight()?.whenIdle() ?? Promise.resolve(),
    setAuto: (on) => fight()?.setAuto(on),
    setControl: (companions) => fight()?.setControl(companions),
    setSpeed: (speed) => fight()?.setSpeed(speed),
    hexCenter: (hex) => (fight() && renderer ? renderer.hexCenter(hex) : null),
    setup: () => showSetup(),
  };
  window.__ds = hook;

  if (link.start) await showFight();
  else showSetup(link.notes);
}

const root = document.getElementById("app");
if (root) void boot(root);
