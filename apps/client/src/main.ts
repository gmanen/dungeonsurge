/**
 * Dungeon Surge client: a dungeon run (M2) or a single fight of the combat
 * sandbox. The setup screen picks the territory or the encounter, the
 * player's character, its companions, the seed and the combat mode (real
 * time with pause by default, D32); the run screen walks the dungeon and the
 * fight screens play its fights. The client holds no rules: it shows the
 * state from the rules core and sends commands.
 */
import {
  applyDrafts,
  indexContent,
  loadContent,
  rawContent,
  sameData,
  validateContent,
  type Content,
} from "@dungeonsurge/content";
import type { RunCommand, RunResult } from "@dungeonsurge/core";
import { createArenaRenderer, type ArenaRenderer } from "./fight/renderer.ts";
import { openFightScreen, type FightScreen } from "./fight/screen.ts";
import { orderName } from "./action/orders.ts";
import { openActionScreen, type ActionScreen } from "./action/screen.ts";
import type { ActionHook, RunHook, TestHook } from "./hook.ts";
import { openRunEndScreen } from "./run/end.ts";
import { keepParty } from "./run/keep.ts";
import { realRunCore } from "./run/core.ts";
import { openWorldScreen, type WorldScreen } from "./run/screen.ts";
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
import { openBrawlScreen, type BrawlScreen } from "./brawl/screen.ts";
import { createDraftStore, pageDrafts, type DraftStore } from "./editor/drafts.ts";
import { openEditor } from "./editor/screen.ts";
import { openWardrobe, type WardrobeScreen } from "./wardrobe/screen.ts";
import "./style.css";

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One 3D scene for the whole page, created when the first fight starts. */
let rendererReady: Promise<ArenaRenderer> | null = null;

/** The game's data with the person's drafts in it, or without them when they do not make valid data. */
function contentWith(store: DraftStore): { content: Content; notes: string[] } {
  const drafts = store.list();
  const result = validateContent(applyDrafts(rawContent, drafts));
  if (result.ok) return { content: result.content, notes: [] };
  const notes = drafts.length > 0 ? ["Your edits are left out for now: see Edit game data."] : [];
  return { content: loadContent(), notes };
}

async function boot(root: HTMLElement, drafts: DraftStore): Promise<void> {
  let content: Content;
  let draftNotes: string[];
  try {
    ({ content, notes: draftNotes } = contentWith(drafts));
  } catch (error) {
    replace(root, h("pre", { class: "fatal" }, message(error)));
    return;
  }

  let renderer: ArenaRenderer | null = null;
  let screen: { close(): void } | null = null;
  let fightScreen: FightScreen | null = null;
  let actionScreen: ActionScreen | null = null;
  let runScreen: WorldScreen | null = null;
  /** The dungeon run being played, or the one that just ended. */
  let session: RunSession | null = null;
  let kind: TestHook["screen"] = "loading";
  let wardrobe: WardrobeScreen | null = null;
  let brawl: BrawlScreen | null = null;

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
    wardrobe = null;
    brawl = null;
    session = null;
    kind = "setup";
    setUrl(null);
    screen = openSetupScreen({
      content,
      root,
      model,
      library,
      notes: [...draftNotes, ...notes],
      edits: drafts.list().length,
      onChange: (next) => {
        model = next;
      },
      onStart: (next) => {
        model = next;
        if (model.kind === "run") void startRun();
        else void showFight();
      },
      onWardrobe: () => showWardrobe(),
      onBrawl: () => void showBrawl(),
      onEditor: () => showEditor(),
    });
  }

  /** The game data, open for editing. The game starts afresh with whatever changed. */
  function showEditor(): void {
    const before = drafts.list();
    screen?.close();
    screen = openEditor({
      root,
      store: drafts,
      onBack: () => {
        if (sameData(before, drafts.list())) return showSetup();
        screen?.close();
        stopWatching();
        void boot(root, drafts);
      },
    });
    kind = "editor";
  }

  /** Edits made on another device, or brought into the game, arrive while the page is open. */
  const stopWatching = drafts.subscribe((outside) => {
    if (!outside || kind !== "setup") return;
    screen?.close();
    stopWatching();
    void boot(root, drafts);
  });

  /** The fully action combat being tried out, one fight at a time. */
  async function showBrawl(): Promise<void> {
    try {
      rendererReady ??= createArenaRenderer(content);
      renderer = await rendererReady;
      if (kind !== "setup") return;
      screen?.close();
      brawl = openBrawlScreen({ content, root, renderer, onBack: () => showSetup() });
      screen = brawl;
      kind = "brawl";
    } catch (error) {
      console.error(error);
      showSetup([`The action combat test could not start: ${message(error)}`]);
    }
  }

  /** The character test: hair, faces and armour to try on. */
  function showWardrobe(): void {
    screen?.close();
    wardrobe = openWardrobe(root, () => showSetup());
    screen = wardrobe;
    kind = "wardrobe";
  }

  // --- a dungeon run (M2) -------------------------------------------------------

  /** A new run from the setup model: its territory, its party, its seed. */
  async function startRun(): Promise<void> {
    const problems = setupProblems(content, model);
    if (problems.length > 0) {
      showSetup(problems);
      return;
    }
    let run: RunSession;
    try {
      run = createRunSession(
        content,
        realRunCore.createRun(content, runChoice(content, model)),
        realRunCore,
      );
      session = run;
    } catch (error) {
      console.error(error);
      showSetup([`The run could not start: ${message(error)}`]);
      return;
    }
    try {
      rendererReady ??= createArenaRenderer(content);
      renderer = await rendererReady;
    } catch (error) {
      console.error(error);
      showSetup([`The dungeon could not be drawn: ${message(error)}`]);
      return;
    }
    if (session !== run) return;
    if (run.state.outcome !== null) showRunEnd(run);
    else showRun(run, renderer);
  }

  /** Every run command from a script goes through here, as the screen would send it. */
  function sendRun(command: RunCommand): RunResult {
    const run = session;
    if (!run) return { ok: false, error: "No run is in progress." };
    return run.send(command);
  }

  /** The world screen: the dungeon explored in real time, its fights in place. */
  function showRun(run: RunSession, view: ArenaRenderer): void {
    screen?.close();
    fightScreen = null;
    actionScreen = null;
    kind = "run";
    setUrl(null);
    try {
      runScreen = openWorldScreen({
        content,
        root,
        renderer: view,
        session: run,
        auto: model.auto,
        onSettings: (settings) => {
          model = { ...model, ...settings };
        },
        onEnd: () => showRunEnd(run),
        onAbandon: () => showSetup(),
      });
    } catch (error) {
      console.error(error);
      showSetup([`The run could not be shown: ${message(error)}`]);
      return;
    }
    screen = runScreen;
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
      summary = realRunCore.runSummary(content, run.state);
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
        void startRun();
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
      rendererReady ??= createArenaRenderer(content);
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
      get paused() {
        return runScreen?.paused ?? false;
      },
      get fighting() {
        return run.state.fight !== null;
      },
      get notice() {
        return runScreen?.notice() ?? "";
      },
      send: (command) => sendRun(command),
      step(count, input = {}, options) {
        if (runScreen) return runScreen.step(count, input, options);
        for (let i = 0; i < count && run.state.outcome === null; i++) run.step(input, options);
        return run.state;
      },
      visible: () => [...run.visible()].sort(),
      setPaused: (on) => runScreen?.setPaused(on),
      hexPage: (hex) => runScreen?.hexPage(hex) ?? null,
    };
  };

  const fight = () => fightScreen?.fight ?? null;
  const action = (): ActionHook | null => {
    const shown = actionScreen;
    const f = shown?.fight ?? runScreen?.fight ?? null;
    if (!f) return null;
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
        return shown ? shown.notice() : (runScreen?.notice() ?? "");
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
      pagePoint: (at) => (shown ? shown.pagePoint(at) : null),
    };
  };
  const hook: TestHook = {
    get screen() {
      return kind;
    },
    get wardrobe() {
      return wardrobe;
    },
    get brawl() {
      return brawl;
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
if (root) {
  const drafts = createDraftStore(browserStorage());
  void boot(root, drafts);
  void pageDrafts().then((store) => store && drafts.connect(store));
}
