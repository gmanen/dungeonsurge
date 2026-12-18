/**
 * Dungeon Surge client: a dungeon run (M2) or a single fight of the combat
 * sandbox. The setup screen picks the territory or the encounter, the
 * player's character, its companions, the seed and the combat mode (real
 * time with pause by default, D32); the run screen walks the dungeon and the
 * fight screens play its fights. The client holds no rules: it shows the
 * state from the rules core and sends commands.
 */
import { indexContent, loadContent, type Content } from "@dungeonsurge/content";
import {
  createRun,
  roomFightSetup,
  runFightReport,
  runSummary,
  type CombatState,
  type RunCommand,
  type RunResult,
} from "@dungeonsurge/core";
import { createArenaRenderer, type ArenaRenderer } from "./fight/renderer.ts";
import { openFightScreen, type FightScreen } from "./fight/screen.ts";
import { orderName } from "./action/orders.ts";
import { openActionScreen, type ActionScreen } from "./action/screen.ts";
import type { ActionHook, RunHook, TestHook } from "./hook.ts";
import { openRunEndScreen } from "./run/end.ts";
import { keepParty } from "./run/keep.ts";
import { openRunScreen, type RunScreen } from "./run/screen.ts";
import { createRunSession, type RunSession } from "./run/session.ts";
import { h, replace } from "./dom.ts";
import { formatParams, parseParams, type LinkParams } from "./params.ts";
import { browserStorage, createLibrary } from "./setup/library.ts";
import {
  fightChoice,
  modelFromParams,
  paramsFromModel,
  randomSeed,
  runChoice,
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
  let runScreen: RunScreen | null = null;
  /** The dungeon run being played, or the one that just ended. */
  let session: RunSession | null = null;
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
    runScreen = null;
    session = null;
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
        if (model.kind === "run") startRun();
        else void showFight();
      },
    });
  }

  // --- a dungeon run (M2) -------------------------------------------------------

  /** A new run from the setup model: its territory, its party, its seed. */
  function startRun(): void {
    const problems = setupProblems(content, model);
    if (problems.length > 0) {
      showSetup(problems);
      return;
    }
    try {
      session = createRunSession(content, createRun(content, runChoice(content, model)));
    } catch (error) {
      console.error(error);
      showSetup([`The run could not start: ${message(error)}`]);
      return;
    }
    route();
  }

  /** Shows what the run's state calls for: the end of the run, the fight in progress, or the map. */
  function route(): void {
    const run = session;
    if (!run) return;
    if (run.state.outcome !== null) showRunEnd(run);
    else if (run.state.fight !== null) void showRunFight(run);
    else if (runScreen && kind === "run") runScreen.refresh();
    else showRun(run);
  }

  /** Every run command goes through here: the session asks the core, then the screen follows the state. */
  function sendRun(command: RunCommand): RunResult {
    const run = session;
    if (!run) return { ok: false, error: "No run is in progress." };
    const result = run.send(command);
    if (result.ok) route();
    else runScreen?.refresh();
    return result;
  }

  function showRun(run: RunSession): void {
    screen?.close();
    fightScreen = null;
    actionScreen = null;
    kind = "run";
    setUrl(null);
    runScreen = openRunScreen({
      content,
      root,
      session: run,
      mode: model.mode,
      send: (command) => {
        sendRun(command);
      },
      onAbandon: () => showSetup(),
    });
    screen = runScreen;
  }

  /** The fight of the room the party walked into, in the chosen combat mode, laid out by the core. */
  async function showRunFight(run: RunSession): Promise<void> {
    const state = run.state;
    const fight = state.fight;
    if (!fight) return;
    try {
      const setup = roomFightSetup(content, state);
      rendererReady ??= createArenaRenderer();
      renderer = await rendererReady;
      if (session !== run || run.state !== state) return;
      screen?.close();
      fightScreen = null;
      actionScreen = null;
      runScreen = null;
      const choice = {
        encounter: state.rooms[fight.room]?.encounter ?? "",
        party: state.party.map((member) => member.build),
        seed: fight.seed,
      };
      /** The fight is over or fled: its report goes back to the run. */
      const onFinish = (combat: CombatState, seconds: number, fled: boolean): void => {
        let report;
        try {
          report = runFightReport(content, run.state, combat, seconds);
        } catch (error) {
          console.error(error);
          showSetup([`The fight could not be handed back to the run: ${message(error)}`]);
          return;
        }
        const result = sendRun(fled ? { type: "flee", report } : { type: "endFight", report });
        // Refused (it should not be): back to the map, which says why.
        if (!result.ok) showRun(run);
      };
      const ignore = (): void => undefined;
      if (model.mode === "action") {
        actionScreen = openActionScreen({
          content,
          root,
          renderer,
          choice,
          setup,
          auto: model.auto,
          onBack: ignore,
          onRestart: ignore,
          onSettings: (settings) => {
            model = { ...model, ...settings };
          },
          onFinish,
        });
        screen = actionScreen;
        kind = "action";
      } else {
        fightScreen = openFightScreen({
          content,
          root,
          renderer,
          choice,
          setup,
          auto: model.auto,
          speed: model.speed,
          controlCompanions: model.controlCompanions,
          onBack: ignore,
          onRestart: ignore,
          onSettings: (settings) => {
            model = { ...model, ...settings };
          },
          onFinish,
        });
        screen = fightScreen;
        kind = "fight";
      }
      setUrl(null);
    } catch (error) {
      console.error(error);
      showSetup([`The fight could not start: ${message(error)}`]);
    }
  }

  function showRunEnd(run: RunSession): void {
    screen?.close();
    fightScreen = null;
    actionScreen = null;
    runScreen = null;
    kind = "runEnd";
    setUrl(null);
    const territory = indexContent(content).territories.get(run.state.territory);
    let summary;
    try {
      summary = runSummary(content, run.state);
    } catch (error) {
      console.error(error);
      showSetup([`The end of the run could not be shown: ${message(error)}`]);
      return;
    }
    screen = openRunEndScreen({
      content,
      root,
      summary,
      territory: territory?.name ?? run.state.territory,
      onNewRun: () => {
        model = { ...model, seed: randomSeed() };
        startRun();
      },
      onKeepParty: () => {
        model = { ...model, slots: keepParty(content, library, run.state, summary) };
        showSetup([
          "Your party is saved as your own builds, with its new gear and levels. Spend the new job points in Edit build.",
        ]);
      },
      onBack: () => showSetup(),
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
      runScreen = null;
      session = null;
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

  const runHook = (): RunHook | null => {
    const run = session;
    if (!run) return null;
    return {
      get state() {
        return run.state;
      },
      events: run.events,
      get log() {
        return run.log.map((line) => line.text);
      },
      get refusal() {
        return run.refusal;
      },
      send: (command) => sendRun(command),
    };
  };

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
    get run() {
      return runHook();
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
