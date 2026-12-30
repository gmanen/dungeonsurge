/**
 * Dungeon Surge client: a dungeon run (M2) or a single fight. The setup
 * screen picks the territory or the encounter, the player's character, its
 * companions and the seed; the run screen walks the dungeon and plays its
 * fights in place. The client holds no rules: it shows the state from the
 * rules core and sends it what the player does.
 */
import {
  applyDrafts,
  indexContent,
  loadContent,
  loadCity,
  rawContent,
  sameData,
  validateContent,
  voiceFile,
  type CharacterBuild,
  type Content,
  type Receptionist,
} from "@dungeonsurge/content";
import {
  createRng,
  broughtHome,
  applyTownCommand,
  lentFor,
  packedFor,
  pickReceptionist,
  usualDifficulty,
  withFirst,
  type TownState,
} from "@dungeonsurge/core";
import { cityAhead, deskAhead, dungeonAhead } from "./ahead.ts";
import { createMixer } from "./audio/mixer.ts";
import { loadSoundSettings } from "./audio/settings.ts";
import { inNoHurry } from "./files.ts";
import { keepMenuShut } from "./fight/input.ts";
import { createFightRenderer, type FightRenderer } from "./fight/renderer.ts";
import { openFightScreen, type FightScreen } from "./fight/screen.ts";
import type { RunHook, TestHook } from "./hook.ts";
import { openRunEndScreen } from "./run/end.ts";
import { keepParty } from "./run/keep.ts";
import { realRunCore } from "./run/core.ts";
import { openWorldScreen, type WorldScreen } from "./run/screen.ts";
import { createRunSession, type RunSession } from "./run/session.ts";
import { h, replace } from "./dom.ts";
import { formatParams, parseParams, type LinkParams } from "./params.ts";
import { browserStorage, createLibrary, freshBuildId } from "./setup/library.ts";
import {
  withParty,
  fightChoice,
  partyOf,
  modelFromParams,
  paramsFromModel,
  randomSeed,
  runChoice,
  setupProblems,
  type SetupModel,
} from "./setup/model.ts";
import { openSetupScreen } from "./setup/screen.ts";
import { openTitleScreen } from "./setup/title.ts";
import { coverPage } from "./scene/cover.ts";
import { toPixels } from "./scene/iso.ts";
import { oldBrowser } from "./oldBrowser.ts";
import { createDraftStore, pageDrafts, type DraftStore } from "./editor/drafts.ts";
import { BUILD } from "./feedback/build.ts";
import { createNotes, pageNotes, type Notes } from "./feedback/notes.ts";
import { openEditor } from "./editor/screen.ts";
import { DESK_FILES } from "./guild/desk.ts";
import type { CardGear } from "./guild/equipment.ts";
import { openGuildScreen, type GuildScreen } from "./guild/screen.ts";
import { loadTownModels } from "./scene/town.ts";
import { questBoard } from "./quests/board.ts";
import { atBoard, type Deed } from "./quests/desk.ts";
import { lineText, questLines } from "./quests/lines.ts";
import {
  callingOf,
  everybody,
  loadStory,
  newStory,
  saveStory,
  signFor,
  storyAfter,
  withCompanions,
  type Story,
} from "./story.ts";
import { openDepart } from "./town/depart.ts";
import { openTownScreen, type TownScreen } from "./town/screen.ts";
import { openSheet } from "./town/sheet.ts";
import { openTrade } from "./town/trade.ts";
import { openWardrobe, type WardrobeScreen } from "./wardrobe/screen.ts";
import "./style.css";
import "./play.css";
import "./setup.css";
import "./talk.css";
import "./guild.css";
import "./quests.css";
import "./townMap.css";

/** How long a place is left alone before the files of the next one are fetched (ms). */
const SETTLE = 1000;

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One 3D scene for the whole page, created for the picture on the start screen. */
let rendererReady: Promise<FightRenderer> | null = null;
/** Shows the screen that is open once more, on a new scene. */
let comeBack: () => Promise<void> = async () => {};

async function makeRenderer(content: Content): Promise<FightRenderer> {
  const made = await createFightRenderer(content);
  made.stage.onLost = () => {
    rendererReady = null;
    void comeBack();
  };
  return made;
}

/** The game's data with the person's drafts in it, or without them when they do not make valid data. */
function contentWith(store: DraftStore): { content: Content; notes: string[] } {
  const drafts = store.list();
  const result = validateContent(applyDrafts(rawContent, drafts));
  if (result.ok) return { content: result.content, notes: [] };
  const notes = drafts.length > 0 ? ["Your edits are left out for now: see Edit game data."] : [];
  return { content: loadContent(), notes };
}

async function boot(
  root: HTMLElement,
  drafts: DraftStore,
  notes: Notes,
  missing: string[],
  inWorkshop = false,
): Promise<void> {
  let content: Content;
  let draftNotes: string[];
  try {
    ({ content, notes: draftNotes } = contentWith(drafts));
  } catch (error) {
    replace(root, h("pre", { class: "fatal" }, message(error)));
    return;
  }

  let renderer: FightRenderer | null = null;
  let screen: { close(): void } | null = null;
  let fightScreen: FightScreen | null = null;
  let runScreen: WorldScreen | null = null;
  /** The dungeon run being played, or the one that just ended. */
  let session: RunSession | null = null;
  let kind: TestHook["screen"] = "loading";
  let wardrobe: WardrobeScreen | null = null;
  let townScreen: TownScreen | null = null;
  let guildScreen: GuildScreen | null = null;
  /** The story being played, from the guild's desk on; null for runs and fights of the workshop. */
  let story: Story | null = null;
  /** What was chosen in the workshop before the story was opened: its party is not the story's. */
  let aside: SetupModel | null = null;

  // Without a query string the page opens on the start screen; a link with an
  // encounter jumps straight into the fight.
  const link = modelFromParams(content, parseParams(window.location.search));
  let model: SetupModel = link.model;
  /** The builds made in the editor. Falls back to memory where storage is not allowed. */
  const library = createLibrary(browserStorage());

  /** Whoever is at the guild's desk, until somebody new has signed up: they are there before one goes in. */
  const someone = (): Receptionist => pickReceptionist(content, createRng(randomSeed()));
  let receptionist = someone();

  const mixer = createMixer(content, loadSoundSettings(browserStorage()));

  /** A companion introduces itself when it is picked, to know its voice again in a fight. */
  function introduce(companion: string): void {
    const line = content.companions.find((c) => c.id === companion)?.lines.join?.[0];
    if (line) mixer.preview(voiceFile(companion, line));
  }

  /** Keeps the address bar a link to what is on screen, where the page is allowed to. */
  function setUrl(params: LinkParams | null): void {
    const query = params ? formatParams(params) : "";
    try {
      window.history.replaceState(null, "", `${window.location.pathname}${query}`);
    } catch {
      // A sandboxed or embedded page may not rewrite its address: the game does not need it.
    }
  }

  /** Does something for the next place once this screen has settled, if it is still open. */
  function whileIn(place: { close(): void }, act: () => void | Promise<void>): void {
    setTimeout(async () => {
      if (screen !== place) return;
      try {
        await act();
      } catch (error) {
        // The next place finds out for itself what is wrong, and says so.
        console.warn("Nothing is fetched ahead:", error);
      }
    }, SETTLE);
  }

  /** Back to where nothing is played: what was open is gone, and the workshop's own party is there again. */
  function putAway(): void {
    screen?.close();
    fightScreen = null;
    runScreen = null;
    wardrobe = null;
    townScreen = null;
    guildScreen = null;
    session = null;
    story = null;
    if (aside) model = aside;
    aside = null;
    setUrl(null);
    // Nothing that comes next waits for the people by the fire.
    inNoHurry(true);
  }

  /** The start screen: the story, from where it stands. */
  function showTitle(said: string[] = []): void {
    putAway();
    kind = "title";
    const earlier = loadStory(content, browserStorage());
    if (earlier) cityAhead(content);
    else deskAhead(receptionist);
    screen = openTitleScreen({
      content,
      root,
      party: earlier?.party ?? null,
      territory: model.territory,
      notes: [...missing, ...draftNotes, ...said],
      onNewStory: () => void showGuild(),
      onContinue: () => earlier && void goOn(earlier),
      onWorkshop: () => showSetup(),
      scene: () => (rendererReady ??= makeRenderer(content)),
    });
  }

  /** Where one came from: the start screen for the story, the workshop for everything else. */
  const leave = (said: string[] = []): void => (story ? showTitle(said) : showSetup(said));

  /** The workshop: practice runs, single fights and our own tools. */
  function showSetup(said: string[] = []): void {
    putAway();
    kind = "setup";
    screen = openSetupScreen({
      content,
      root,
      model,
      library,
      notes: [...missing, ...draftNotes, ...said],
      edits: drafts.list().length,
      onChange: (next) => {
        model = next;
      },
      onStart: (next) => {
        model = next;
        if (model.kind === "run") void startRun();
        else void showFight();
      },
      onBack: () => showTitle(),
      onCity: () => void showCity(),
      onWardrobe: () => showWardrobe(),
      onCompanion: introduce,
      onEditor: () => showEditor(),
      scene: () => (rendererReady ??= makeRenderer(content)),
    });
  }

  /** The game data, open for editing. The game starts afresh with whatever changed. */
  function showEditor(): void {
    const before = drafts.list();
    screen?.close();
    screen = openEditor({
      root,
      store: drafts,
      notes,
      hear: (file) => mixer.preview(file),
      onBack: () => {
        if (sameData(before, drafts.list())) return showSetup();
        screen?.close();
        stopWatching();
        void boot(root, drafts, notes, missing, true);
      },
    });
    kind = "editor";
  }

  /** Edits made on another device, or brought into the game, arrive while the page is open. */
  const stopWatching = drafts.subscribe((outside) => {
    if (!outside || (kind !== "setup" && kind !== "title")) return;
    const at = kind;
    screen?.close();
    stopWatching();
    void boot(root, drafts, notes, missing, at === "setup");
  });

  /** The character test: hair, faces and armour to try on. */
  function showWardrobe(): void {
    inNoHurry(false);
    screen?.close();
    wardrobe = openWardrobe(root, () => showSetup());
    screen = wardrobe;
    kind = "wardrobe";
  }

  /** The story's beginning: somebody new signs up at the adventurers' guild. */
  async function showGuild(asked = ""): Promise<void> {
    receptionist = indexContent(content).receptionists.get(asked) ?? receptionist;
    inNoHurry(false);
    try {
      const models = await loadTownModels(DESK_FILES);
      screen?.close();
      guildScreen = openGuildScreen({
        content,
        root,
        models,
        receptionist,
        buildId: freshBuildId(content, library),
        onDone: (build) => {
          library.save(build);
          receptionist = someone();
          void goOn(newStory(content, build, randomSeed()), content.registration.hall);
        },
        onBack: () => showTitle(),
      });
      screen = guildScreen;
      kind = "guild";
      whileIn(guildScreen, () => cityAhead(content));
      setUrl({ guild: asked });
    } catch (error) {
      console.error(error);
      showTitle([`The guild could not be shown: ${message(error)}`]);
    }
  }

  /** The story from here on: its party in the city, and its dungeon behind the door. */
  async function goOn(next: Story, from?: string): Promise<void> {
    saveStory(browserStorage(), next);
    aside ??= model;
    story = next;
    model = {
      ...withParty(content, model, next.party),
      kind: "run",
      territory: next.territory,
      seed: randomSeed(),
      difficulty: next.difficulty ?? usualDifficulty(content).id,
    };
    await showCity("", from);
  }

  /** Somebody has learned something (`at` counts through `everybody`): it is theirs at once, here and behind the door. */
  function learned(build: CharacterBuild, at: number): void {
    if (!story) return;
    const goes = story.party.length;
    const { others } = story;
    story = {
      ...story,
      party: story.party.map((one, i) => (i === at ? build : one)),
      ...(others && { others: others.map((one, i) => (goes + i === at ? build : one)) }),
    };
    saveStory(browserStorage(), story);
    model = withParty(content, model, story.party);
  }

  /** Through the dungeon's door. Whoever has been through the first run says before who comes along, and how hard it is to be. */
  function atTheDoor(): void {
    const enter = (): void => {
      townScreen = null;
      void startRun();
    };
    const there = content.territories.find((t) => t.id === model.territory);
    if (!story || there?.newcomers) return enter();
    const now = story;
    const [me, ...companions] = everybody(now);
    if (!me) return;
    openDepart({
      content,
      host: townScreen?.element ?? root,
      territory: now.territory,
      me,
      companions,
      quests: questLines(content, now.quests, { store: now.store }).map(lineText),
      chosen: {
        companions: now.party.slice(1).map((one) => one.id),
        difficulty: model.difficulty,
      },
      onGo: (chosen) => {
        // What was learned while it was open is in the story of now.
        story = {
          ...withCompanions(story ?? now, chosen.companions),
          difficulty: chosen.difficulty,
        };
        saveStory(browserStorage(), story);
        model = { ...withParty(content, model, story.party), difficulty: chosen.difficulty };
        enter();
      },
    });
  }

  /** What the player owns in town, and what everybody wears of it, those who stay behind too, is so at once. */
  function traded({ store, party }: TownState): void {
    if (!story) return;
    const goes = story.party.length;
    const { others } = story;
    story = {
      ...story,
      store,
      party: party.slice(0, goes),
      ...(others && { others: party.slice(goes) }),
    };
    saveStory(browserStorage(), story);
    model = withParty(content, model, story.party);
    townScreen?.dress(party);
  }

  /** What the player's character has on hand in town: the store. */
  const myGear: CardGear = {
    items: () => story?.store.items ?? [],
    place: "in your store",
    empty: "Nothing yet. Gear you bring out of the dungeon or buy from a quartermaster waits here.",
    change(change) {
      const now = { store: story!.store, party: everybody(story!) };
      const result = applyTownCommand(
        content,
        now,
        change.type === "equip"
          ? { ...change, member: 0 }
          : { type: "unequip", member: 0, item: change.worn },
      );
      if (!result.ok) return result;
      traded(result);
      return { ok: true, build: result.party[0]! };
    },
  };

  /** A guild's quest board, near to. What is done there is so at once. */
  function openBoard(host: HTMLElement, guild: string, onClose: () => void): { close(): void } {
    const sheet = openSheet(host, { title: "Quest board", onClose });
    const does = (deed: Deed) => (quest: string, job?: string) => {
      const { story: next, ok, text } = atBoard(content, story!, deed, quest, job);
      if (ok) {
        story = next;
        traded({ store: next.store, party: everybody(next) });
      }
      return { ok, text };
    };
    sheet.body.append(
      questBoard({
        content,
        guild,
        state: () => ({ log: story!.quests, store: story!.store, me: story!.party[0]! }),
        onTake: does("take"),
        onDrop: does("drop"),
        onHandIn: does("handIn"),
      }),
    );
    return sheet;
  }

  /** The city, for the party of the setup. */
  async function showCity(light = "", from?: string): Promise<void> {
    inNoHurry(false);
    try {
      const town = loadCity();
      const models = await loadTownModels(town.files);
      rendererReady ??= makeRenderer(content);
      renderer = await rendererReady;
      screen?.close();
      townScreen = openTownScreen({
        content,
        root,
        renderer,
        town,
        models,
        party: story ? everybody(story) : partyOf(content, model),
        light,
        from,
        onBuild: story ? learned : undefined,
        gear: story ? myGear : undefined,
        onOpen: story
          ? (page, host, done, face) =>
              page.panel === "quests"
                ? openBoard(host, page.guild, done)
                : openTrade(host, {
                    content,
                    page,
                    state: { store: story!.store, party: everybody(story!) },
                    onChange: traded,
                    face,
                    onClose: done,
                  })
          : undefined,
        sign: () => story && signFor(content, story),
        onDungeon: atTheDoor,
        onBack: () => leave(),
      });
      screen = townScreen;
      kind = "town";
      // The seed is known, and so is the dungeon.
      whileIn(townScreen, () =>
        dungeonAhead(content, realRunCore.createRun(content, runChoice(content, model))),
      );
      setUrl(story ? { story: true } : { city: light });
    } catch (error) {
      console.error(error);
      leave([`The city could not be shown: ${message(error)}`]);
    }
  }

  // --- a dungeon run (M2) -------------------------------------------------------

  /** A new run from the setup model: its territory, its party, its seed. */
  async function startRun(): Promise<void> {
    inNoHurry(false);
    const problems = setupProblems(content, model);
    if (problems.length > 0) {
      leave(problems);
      return;
    }
    let run: RunSession;
    try {
      run = createRunSession(
        content,
        realRunCore.createRun(content, {
          ...runChoice(content, model),
          ...(story && {
            supplies: packedFor(content, story.store),
            lent: lentFor(content, story.quests),
          }),
        }),
        realRunCore,
      );
      session = run;
    } catch (error) {
      console.error(error);
      leave([`The run could not start: ${message(error)}`]);
      return;
    }
    try {
      rendererReady ??= makeRenderer(content);
      renderer = await rendererReady;
    } catch (error) {
      console.error(error);
      leave([`The dungeon could not be drawn: ${message(error)}`]);
      return;
    }
    if (session !== run) return;
    if (story) {
      story = { ...story, entered: true, quests: withFirst(content, story.quests) };
      saveStory(browserStorage(), story);
    }
    mixer.open(run.state.party.map((m) => m.build.id));
    if (run.state.outcome !== null) showRunEnd(run);
    else showRun(run, renderer);
  }

  /** The world screen: the dungeon explored in real time, its fights in place. */
  function showRun(run: RunSession, view: FightRenderer): void {
    screen?.close();
    fightScreen = null;
    kind = "run";
    // Whoever opens the page again goes on with the story, not with the practice party.
    setUrl(story && { story: true });
    if (story) {
      const begun = story;
      run.subscribe(() => {
        if (isWon(run)) saveStory(browserStorage(), afterRun(begun, run));
      });
    }
    try {
      runScreen = openWorldScreen({
        content,
        root,
        renderer: view,
        mixer,
        session: run,
        notes,
        auto: model.auto,
        onAuto: (auto) => {
          model = { ...model, auto };
        },
        onEnd: (faces) => showRunEnd(run, faces),
        onAbandon: () => {
          if (!story) return showSetup();
          void goOn(isWon(run) ? afterRun(story, run) : story);
        },
        home: story ? "city" : "workshop",
        quests: (now) =>
          story ? questLines(content, story.quests, { store: story.store, run: now }) : [],
      });
    } catch (error) {
      console.error(error);
      leave([`The run could not be shown: ${message(error)}`]);
      return;
    }
    screen = runScreen;
  }

  /** Newcomers who have beaten the boss: they can lose nothing any more, however they leave. */
  const isWon = (run: RunSession): boolean =>
    run.state.complete &&
    content.territories.find((t) => t.id === run.state.territory)?.newcomers === true;
  const afterRun = (before: Story, run: RunSession): Story =>
    storyAfter(content, before, run.state, realRunCore.runSummary(content, run.state));

  function showRunEnd(run: RunSession, faces?: Array<HTMLCanvasElement | null>): void {
    screen?.close();
    fightScreen = null;
    runScreen = null;
    kind = "runEnd";
    setUrl(story && { story: true });
    let summary;
    try {
      summary = realRunCore.runSummary(content, run.state);
    } catch (error) {
      console.error(error);
      leave([`The end of the run could not be shown: ${message(error)}`]);
      return;
    }
    // Kept at once: the page may be closed here.
    const before = story?.party ?? partyOf(content, model);
    const after = story && storyAfter(content, story, run.state, summary);
    if (after) saveStory(browserStorage(), after);
    const onward = after && after.territory !== story?.territory ? after.territory : null;
    screen = openRunEndScreen({
      content,
      root,
      summary,
      territory: run.state.territory,
      party: run.state.party.map((member) => member.build),
      faces,
      before,
      onward: content.territories.find((t) => t.id === onward)?.name,
      pack: run.state.pack,
      supplies: after ? broughtHome(run.state).supplies : undefined,
      calling: after !== null && !callingOf(content, story!) && !!callingOf(content, after),
      quests: after ? questLines(content, after.quests, { store: after.store }) : undefined,
      scene: () => (rendererReady ??= makeRenderer(content)),
      onCity: after ? () => void goOn(after) : undefined,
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
      onBack: () => leave(),
    });
  }

  async function showFight(): Promise<void> {
    inNoHurry(false);
    const problems = setupProblems(content, model);
    if (problems.length > 0) {
      showSetup(problems);
      return;
    }
    try {
      rendererReady ??= makeRenderer(content);
      renderer = await rendererReady;
      screen?.close();
      runScreen = null;
      session = null;
      const choice = fightChoice(content, model);
      mixer.open(choice.party.map((build) => build.id));
      const again = (seed: number): void => {
        model = { ...model, seed };
        void showFight();
      };
      fightScreen = openFightScreen({
        content,
        root,
        renderer,
        mixer,
        choice,
        notes,
        auto: model.auto,
        onAuto: (auto) => {
          model = { ...model, auto };
          setUrl(paramsFromModel(content, model));
        },
        onRetry: () => again(choice.seed),
        onNewSeed: () => again(randomSeed()),
        onBack: () => showSetup(),
      });
      screen = fightScreen;
      kind = "fight";
      setUrl(paramsFromModel(content, model));
    } catch (error) {
      console.error(error);
      showSetup([`The fight could not start: ${message(error)}`]);
    }
  }

  /** Tries until there is a graphics chip again: a run is only in the page, and would be lost with it. */
  comeBack = async () => {
    const uncover = coverPage("The picture was lost. It is coming back…");
    try {
      for (;;) {
        // A page that nobody sees may not get one.
        while (document.hidden) await pause(300);
        await pause(300);
        try {
          await (rendererReady ??= makeRenderer(content));
          break;
        } catch (error) {
          console.warn("No picture yet:", error);
          rendererReady = null;
          await pause(2000);
        }
      }
      if (kind === "run" && session) {
        showRun(session, await rendererReady);
        runScreen?.setPaused(true);
      } else if (kind === "town" && townScreen) {
        const { at, light } = townScreen;
        await showCity(light);
        townScreen?.stand(at);
      } else if (kind === "fight") await showFight();
      else if (kind === "runEnd" && session) showRunEnd(session);
      else if (kind === "setup") showSetup();
      else if (kind === "title") showTitle();
    } finally {
      uncover();
    }
  };

  const runHook = (): RunHook | null => {
    const run = session;
    if (!run) return null;
    return {
      session: run,
      get state() {
        return run.state;
      },
      get log() {
        return run.log.map((line) => line.text);
      },
      get paused() {
        return runScreen?.paused ?? false;
      },
      setPaused: (on) => runScreen?.setPaused(on),
      get notice() {
        return runScreen?.notice() ?? "";
      },
      get saying() {
        return runScreen?.saying ?? null;
      },
      send: (command) => run.send(command),
      hexPage: (hex) => runScreen?.hexPage(hex) ?? null,
    };
  };

  const hook: TestHook = {
    get screen() {
      return kind;
    },
    content,
    get fight() {
      return fightScreen?.fight ?? runScreen?.fight ?? null;
    },
    get run() {
      return runHook();
    },
    get wardrobe() {
      return wardrobe;
    },
    get town() {
      return townScreen;
    },
    get guild() {
      return guildScreen;
    },
    played: mixer.played,
    pagePoint: (at) => renderer?.pagePoint(toPixels(at)) ?? null,
    start(params) {
      const next = modelFromParams(content, params, model);
      const problems = [...next.notes, ...setupProblems(content, next.model)];
      if (problems.length > 0) throw new Error(problems.join(" "));
      model = next.model;
      void showFight();
    },
    setup: () => showSetup(),
  };
  window.__ds = hook;

  const { city, guild, story: goesOn, ...choices } = parseParams(window.location.search);
  const kept = goesOn ? loadStory(content, browserStorage()) : null;
  if (guild !== undefined) await showGuild(guild);
  else if (kept) await goOn(kept);
  else if (city !== undefined) await showCity(city);
  else if (link.start) await showFight();
  // A link to a party or a seed is one to try out.
  else if (inWorkshop || Object.values(choices).some((v) => v !== undefined)) showSetup(link.notes);
  else showTitle();
}

const root = document.getElementById("app");
if (root) {
  keepMenuShut(window);
  const drafts = createDraftStore(browserStorage());
  const notes = createNotes(() => ({
    build: BUILD,
    edits: drafts.list().map((d) => `${d.collection} ${d.entry}`.trim()),
  }));
  // Known before the game starts: starting again after an edit then waits for nothing.
  void oldBrowser().then((missing) => {
    void boot(root, drafts, notes, missing);
    void pageDrafts().then((store) => store && drafts.connect(store));
    void pageNotes().then((store) => store && notes.connect(store));
  });
}
