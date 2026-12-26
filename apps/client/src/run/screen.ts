/**
 * The world screen of a dungeon run: one dungeon explored in real time, seen
 * through the party's sight and light, with fights played in place on the
 * same screen and the same renderer. Exploring, the walking keys or a click
 * step the run; when monsters spot the party, the fight's display
 * (`createFightView`) comes up over the view and steps it with the player's
 * input. While exploring there is little on screen: the party's cards and the
 * auto-map. The gear, the supplies and the pack open over the standing game;
 * the last line of the log shows for a moment, the rest behind a button.
 *
 * It holds no rules: every change goes through the session (`stepRun`,
 * `applyRunCommand`), and a refusal shows as the core's sentence.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  besideProp,
  type Hex,
  hexKey,
  inReach,
  memberMaxHp,
  type PlacedProp,
  type RunCommand,
  type RunEvent,
  type RunInput,
  type RunState,
  type Vec,
  worldToHex,
} from "@dungeonsurge/core";
import type { Mixer } from "../audio/mixer.ts";
import { h, replace } from "../dom.ts";
import { createClearing } from "../fight/clear.ts";
import { runFight, startFight, type Fight } from "../fight/fight.ts";
import {
  ANY_WALK_KEYS,
  askWalkKeys,
  byTouch,
  isPauseKey,
  isWalkKey,
  pressed,
  USE_CODE,
} from "../fight/input.ts";
import { createStick } from "../fight/stick.ts";
import { createCard, partyOf } from "../fight/cards.ts";
import { createPausePanel } from "../fight/pause.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { createFeedbackMode } from "../feedback/mode.ts";
import type { Notes } from "../feedback/notes.ts";
import { roomNear, runSubjects } from "../feedback/subjects.ts";
import { createFightView, type FightView } from "../fight/view.ts";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { toPixels, WORLD_HEX } from "../scene/iso.ts";
import { count } from "../text.ts";
import {
  easeLean,
  followCamera,
  leanTowards,
  ZOOM_START,
  zoomCamera,
  type Camera,
} from "./camera.ts";
import { clickRefusal, exploreInput } from "./explore.ts";
import { capital, roomName, spottedText, the } from "./log.ts";
import { createFinds } from "./finds.ts";
import { createMinimap } from "./minimap.ts";
import { CARD_FACE, CARD_SITTING, viewCard, type CardView } from "../guild/view.ts";
import { createRunPanels } from "./panels.ts";
import type { RunSession } from "./session.ts";
import {
  hiddenUnits,
  inRoom,
  lookOffer,
  packLocked,
  type PropOffer,
  propOffers,
  tapCommand,
  whereText,
} from "./status.ts";
import { createTalk } from "./talk.ts";
import { clockText, escapeHint, restText } from "./text.ts";
import { memberKey } from "./keys.ts";
import { createWorldView, figureKeys, figureTurns, groupTurns, memberPoint } from "./world.ts";

export interface WorldScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: FightRenderer;
  mixer: Mixer;
  session: RunSession;
  notes: Notes;
  /** The game plays the player's character in fights. */
  auto: boolean;
  onAuto(auto: boolean): void;
  /** The run has an outcome: the caller shows its end. Called once. */
  onEnd(): void;
  /** Back to the setup screen: nothing is banked. */
  onAbandon(): void;
}

export interface WorldScreen {
  /** The fight on screen, null while exploring. */
  readonly fight: Fight | null;
  readonly paused: boolean;
  setPaused(on: boolean): void;
  /** The sentence on the notice line ("" when none). */
  notice(): string;
  /** The page point of a world hex: for scripted clicks. */
  hexPage(hex: Hex): Point;
  close(): void;
}

/** How long a banner ("Spotted by the Goblin den!") stays. */
const BANNER_MS = 2800;
const NOTICE_MS = 3200;
/** How long the name of a room stays, and the last line of the log. */
const ROOM_SECONDS = 3;
const LINE_MS = 4000;
/** After the last fight of a run the world stands and time runs slowly for so long, then the party cheers. */
const TRIUMPH = 1.3;
const SLOW = 0.35;
/** The party sits down for so long when it rests, unless the player walks on. */
const RESTING = 3.6;
/** Not said under the room as well: a room has its title, a fight its banner, a find its drawing. */
const SHOWN_OTHERWISE: ReadonlySet<RunEvent["type"]> = new Set([
  "roomEntered",
  "fightStarted",
  "ambient",
  "propUsed",
  "lookedAt",
  "lootFound",
  "xpGained",
  "rested",
  "healed",
]);
/** Half the dungeon has something to look at: it is only offered to whoever has stood still for so many seconds. */
const STOPS = 0.25;
/** What one read stays this long once one walks on. */
const WALKED_OFF_MS = 1500;
/** The walking keys stay on screen until the party has walked this many seconds. */
const LEARNING = 6;
/** A page that was away does not have to catch up. */
const LONGEST = 0.1;

export function openWorldScreen(options: WorldScreenOptions): WorldScreen {
  const { content, renderer, mixer, session } = options;
  const territory = indexContent(content).territories.get(session.state.territory);
  const { tickSeconds } = content.combat;

  // --- state of the screen -----------------------------------------------------

  const held = new Set<string>();
  /** A click not sent yet: the next exploring step walks there. */
  let click: Hex | undefined;
  /** What a tap on a thing asked for: done once the leader has walked up to it. */
  let wanted: { prop: string; command: RunCommand } | null = null;
  /** Seconds the leader has stood still. */
  let stood = 0;
  /** The leader has looked at something and not walked since. */
  let looking = false;
  /** Whoever still holds a key or the stick when they look at something stays there, until they walk anew. */
  let heldOn = false;
  let paused = false;
  let auto = options.auto;
  /** Time not yet turned into ticks, and the last exploring step, to draw in between. */
  let carry = 0;
  let last: { before: Vec[]; ticks: number } = {
    before: session.state.party.map((m) => m.pos),
    ticks: 1,
  };
  const start = toPixels(session.state.party[0]?.pos ?? { x: 0, y: 0 });
  let camera: Camera = { ...start, zoom: ZOOM_START };
  /** How far the camera looks past the leader, towards a fight. */
  let lean = { x: 0, y: 0 };
  /** And how far it gives way, so that no panel hides the party in a fight. */
  let give = { x: 0, y: 0 };
  let view: FightView | null = null;
  let ended = false;
  const talk = createTalk();
  /** Until when the banner stays (`performance.now`). */
  let bannerUntil = 0;
  let notice: { text: string; until: number } | null = null;
  let panelsDirty = true;
  let walkKeys = ANY_WALK_KEYS;
  /** The party's things are open: the dungeon waits. */
  let browsing = false;
  /** Feedback is being written: everything waits. */
  let noting = false;
  let walked = 0;
  let fights = 0;
  let room = "";
  /** Seconds its name still stays. */
  let roomLeft = 0;
  /** Seconds the last blow of the run still has to itself. */
  let triumph = 0;
  /** Seconds the party still sits, and what it sits around (world pixels). */
  let restLeft = 0;
  let restAt: Point | null = null;
  let line: { text: string; until: number } | null = null;

  // --- elements -------------------------------------------------------------------

  const host = h("div", { class: "world-host arena-host" });
  const where = h("span", { class: "run-where", attrs: { "data-run-where": "" } });
  const clockLine = h("span", { class: "run-clock", attrs: { "data-run-clock": "" } });
  const pauseButton = h(
    "button",
    {
      attrs: { type: "button", "data-run": "pause", tabindex: -1 },
      title: "Pause (Esc or P)",
      on: { click: () => setPaused(!paused) },
    },
    "Pause",
  );
  const leaveButton = h(
    "button",
    {
      attrs: { type: "button", "data-run": "extract" },
      on: { click: () => send({ type: "extract" }) },
    },
    "Leave the dungeon",
  );

  const panels = createRunPanels(
    content,
    (command) => send(command),
    (member) => cards[member]?.copy() ?? null,
  );
  // A collapse is left out of the map, like the rock it has become.
  const { map } = session.state;
  const collapse = content.biomes.find((b) => b.id === map.biome)?.layout.collapse.prop;
  const fallen = new Set(map.props.filter((p) => p.prop === collapse).map((p) => hexKey(p.hex)));
  const minimap = createMinimap(new Set(map.floor.filter((key) => !fallen.has(key))));
  const logList = h("div", { class: "log-lines", attrs: { role: "log" } });
  const logPanel = h(
    "section",
    { class: "panel run-log", attrs: { "data-run-log": "", hidden: true } },
    logList,
  );
  let shownLog = 0;
  const logButton = h(
    "button",
    {
      attrs: { type: "button", "data-run": "log", tabindex: -1, "aria-expanded": "false" },
      title: "What happened in this run",
      on: {
        click: () => {
          if (paused) setPaused(false);
          logPanel.hidden = !logPanel.hidden;
          logButton.setAttribute("aria-expanded", String(!logPanel.hidden));
          logList.scrollTop = logList.scrollHeight;
          logButton.blur();
        },
      },
    },
    "Log",
  );
  const lastLine = h("div", { class: "run-line", attrs: { "data-run-line": "" } });

  const cards = session.state.party.map((m, i) => createCard(m.build.name, i === 0));
  const party = partyOf(cards);
  party.addEventListener("click", () => browse(true));
  const thingsButton = h(
    "button",
    {
      class: "things-button",
      attrs: { type: "button", "data-run": "things", tabindex: -1 },
      title: "Gear, supplies and what the party has found. The dungeon waits meanwhile.",
      on: { click: () => browse(true) },
    },
    "Party and pack",
  );
  const things = h(
    "div",
    { class: "things", attrs: { hidden: true, "data-things": "" } },
    h(
      "div",
      { class: "panel things-sheet" },
      h(
        "header",
        null,
        h("h2", null, "Party and pack"),
        h(
          "button",
          {
            attrs: { type: "button", "data-run": "card" },
            title: "Your adventurer card: who you are and what you can do",
            on: { click: showCard },
          },
          "Adventurer card",
        ),
        h(
          "button",
          {
            class: "primary",
            attrs: { type: "button", "data-run": "close-things" },
            on: { click: () => browse(false) },
          },
          "Back to the dungeon",
        ),
      ),
      h(
        "div",
        { class: "things-columns" },
        panels.party,
        h("div", null, panels.supplies, panels.pack),
      ),
    ),
  );
  const finds = createFinds(content);
  const restWords = h("p", null);
  const restVeil = h("div", { class: "run-rest", attrs: { "aria-hidden": "true" } }, restWords);
  const roomTitle = h("div", { class: "room-title", attrs: { "aria-hidden": "true" } });

  const banner = h("div", { class: "world-banner", attrs: { "data-run-banner": "" } });
  const pausePanel = createPausePanel({
    mixer,
    auto,
    onAuto: (on) => {
      auto = on;
      if (view) view.fight.auto = on;
      options.onAuto(on);
    },
    onResume: () => setPaused(false),
    more: h(
      "div",
      { class: "pause-run" },
      h(
        "span",
        { class: "muted" },
        `${territory?.name ?? session.state.territory} · seed ${session.state.seed}`,
      ),
      h(
        "button",
        {
          attrs: { type: "button", "data-run": "abandon" },
          title: "Back to the setup screen. The run is abandoned: nothing is banked.",
          on: { click: options.onAbandon },
        },
        "Abandon run",
      ),
      byTouch() && h("div", { class: "pause-ways" }, logButton, leaveButton),
    ),
  });
  const feedback = createFeedbackMode({
    notes: options.notes,
    renderer,
    host,
    freeze(on) {
      if (on) {
        browse(false);
        if (paused) setPaused(false);
      }
      noting = on;
      freeze(on);
    },
    subjects: (spot) => runSubjects(content, session.state, session.explored(), spot),
    where({ hex }) {
      const { state } = session;
      const room = hex && roomNear(state, hex);
      const { width, height, zoom } = renderer.stage.view;
      return {
        screen: "run",
        territory: state.territory,
        seed: state.seed,
        ...(hex && { hex: hexKey(hex) }),
        room: room ? `${room} ${state.map.rooms[room]?.template}` : null,
        ...(state.party[0] && { leader: hexKey(worldToHex(state.party[0].pos)) }),
        time: Math.round(state.time),
        fighting: view !== null,
        party: state.party.map((m) => m.build.id),
        view: { width, height, zoom },
      };
    },
  });
  /** The same one all through the run: a thumb on it walks on into a fight. */
  const stick = byTouch() ? createStick() : null;
  /** What a fight puts on screen; empty while exploring. */
  const fightLayer = h("div", { class: "world-fight" });
  const offers = h("div", { class: "world-offers", attrs: { "data-run-offers": "" } });
  const hint = h("p", { class: "world-hint muted small" });
  const noticeLine = h("div", {
    class: "run-notice",
    attrs: { role: "status", "data-run-notice": "" },
  });

  const element = h(
    "div",
    { class: "play world-screen" },
    host,
    restVeil,
    finds.element,
    fightLayer,
    stick?.element,
    h("div", { class: "world-left" }, party, thingsButton),
    h(
      "div",
      { class: "world-right" },
      minimap.element,
      h("div", { class: "run-place" }, where, clockLine),
      // On a phone the scene needs the room: what is seldom used waits behind the pause.
      h(
        "div",
        { class: "world-buttons" },
        !byTouch() && logButton,
        feedback.button,
        pauseButton,
        !byTouch() && leaveButton,
      ),
      logPanel,
    ),
    roomTitle,
    banner,
    h("div", { class: "world-bottom" }, lastLine, noticeLine, offers, hint),
    things,
    pausePanel,
    feedback.element,
  );
  replace(options.root, element);
  renderer.mount(host);
  const clearing = createClearing(element);
  const world = createWorldView(content, renderer, session.state);
  void renderer.prepare(
    session.state.party.map((m) => m.build),
    session.state.groups.flatMap((g) => {
      const turns = groupTurns(session.state, g);
      return g.monsters.flatMap((m, i) =>
        m.down ? [] : [{ id: m.monster, elite: m.elite !== undefined, turn: turns[i]! }],
      );
    }),
  );
  void askWalkKeys().then((label) => {
    walkKeys = label;
    renderHint();
  });

  // --- acting -------------------------------------------------------------------------

  function say(text: string): void {
    notice = { text, until: performance.now() + NOTICE_MS };
    renderNotice();
  }

  function send(command: RunCommand): void {
    const result = session.send(command);
    if (!result.ok) say(result.error);
  }

  function use(command: RunCommand): void {
    wanted = null;
    click = undefined;
    send(command);
  }

  /** Time stands still, for whatever reason. */
  function freeze(on: boolean): void {
    carry = 0;
    held.clear();
    stick?.release();
    view?.release();
    if (view) view.fight.paused = on;
    mixer.setPaused(on);
  }

  function setPaused(on: boolean): void {
    paused = on;
    freeze(on);
    pausePanel.hidden = !on;
    pauseButton.blur();
  }

  /** Opens or closes the party's things. */
  function browse(on: boolean): void {
    if (on && (view || paused)) return;
    browsing = on;
    if (!on) {
      // Whoever was given something to drink does so once one looks at them again.
      for (const member of thirsty) if (!session.state.party[member]?.downed) world.drink(member);
      thirsty.clear();
    }
    card?.close();
    things.hidden = !on;
    carry = 0;
    held.clear();
    stick?.release();
    thingsButton.blur();
  }

  let card: CardView | null = null;
  function showCard(): void {
    const build = session.state.party[0]?.build;
    if (!build || card) return;
    const face =
      renderer.stage.portrait(memberKey(0), CARD_FACE, CARD_SITTING) ?? cards[0]?.copy() ?? null;
    card = viewCard(things, content, build, { face, onClose: () => (card = null) });
  }

  /** `under`: a second line, for what deserves more than a word. */
  function showBanner(text: string, under = ""): void {
    replace(banner, text, under && h("small", null, under));
    const shown = banner.firstChild;
    banner.classList.toggle("is-great", under !== "");
    banner.classList.remove("is-on");
    void banner.offsetWidth;
    banner.classList.add("is-on");
    const stays = BANNER_MS * (under ? 1.5 : 1);
    bannerUntil = performance.now() + stays;
    window.setTimeout(() => {
      if (banner.firstChild === shown) banner.classList.remove("is-on");
    }, stays);
  }

  // --- the fight in place -------------------------------------------------------------

  function beginFight(): void {
    browse(false);
    finds.clear();
    talk.hush();
    restLeft = 0;
    line = null;
    notice = null;
    fights++;
    const inFight = Object.entries(session.state.fight?.units ?? {});
    const fight = startFight(content, runFight(session), auto);
    fight.paused = paused;
    view = createFightView({
      content,
      renderer,
      mixer,
      host,
      fight,
      stick,
      party: session.state.party.map((m) => m.build),
      cards: new Map(
        inFight.flatMap(([id, who]) => {
          const card = "member" in who ? cards[who.member] : undefined;
          return card ? [[id, card]] : [];
        }),
      ),
      figures: () => figureKeys(session.state),
      turns: () => figureTurns(session.state),
      hidden: () => hiddenUnits(session.state, session.visible(), session.explored()),
    });
    replace(fightLayer, view.flash, view.opening, view.bar);
    element.classList.add("is-fighting");
    held.clear();
    click = undefined;
    wanted = null;
    looking = heldOn = false;
    panelsDirty = true;
    renderHint();
  }

  function closeFight(): void {
    view?.close();
    view = null;
    replace(fightLayer);
    element.classList.remove("is-fighting");
    carry = 0;
    last = { before: session.state.party.map((m) => m.pos), ticks: 1 };
    panelsDirty = true;
    renderHint();
  }

  // --- what the run says ----------------------------------------------------------------

  /** Who was handed a draught while the pack lay open before the world. */
  const thirsty = new Set<number>();

  /** Who drinks something in this batch: a supply that heals one of them. */
  function drinkers(batch: readonly RunEvent[]): number[] {
    const supplies = indexContent(content).supplies;
    if (!batch.some((e) => e.type === "supplyUsed" && supplies.get(e.supply)?.use.kind === "heal"))
      return [];
    return batch.flatMap((e) => (e.type === "healed" ? [e.member] : []));
  }

  function onEvents(batch: readonly RunEvent[]): void {
    for (const member of drinkers(batch))
      if (browsing) thirsty.add(member);
      else world.drink(member);
    // A fight changes the run fifty times a second: the panels follow what it says.
    if (batch.some((e) => e.type !== "fight") || !session.state.fight) panelsDirty = true;
    let used: Hex | null = null;
    for (const event of batch) {
      switch (event.type) {
        case "fightStarted":
          showBanner(spottedText(content, session.state, event.spottedBy));
          break;
        case "fightWon":
          showBanner("Victory!");
          break;
        case "escaped":
          // A spell still swelling has nobody left to fall on.
          mixer.stop();
          showBanner("You got away.");
          break;
        case "propUsed":
          used = session.state.map.props.find((p) => p.id === event.prop)?.hex ?? null;
          break;
        case "lookedAt":
          if (event.action)
            world.interact(0, event.action, content.rules.run.explore.interactSeconds);
          else world.leave(0);
          looking = heldOn = true;
          line = { text: event.line, until: Infinity };
          break;
        case "lootFound": {
          const leader = toPixels(session.state.party[0]?.pos ?? { x: 0, y: 0 });
          const chest = event.source === "chest" && used && hexToPixel(used, WORLD_HEX);
          finds.show(event, chest || view?.fallenPoint() || leader);
          break;
        }
        case "rested": {
          // From the pack it is only a ration: whoever reads there would not see them sit.
          if (browsing) break;
          restLeft = RESTING;
          talk.hush();
          line = null;
          roomLeft = 0;
          restAt = used && hexToPixel(used, WORLD_HEX);
          setText(restWords, restText(event.minutes));
          break;
        }
        case "runComplete":
          showBanner(
            `${capital(the(roomName(content, session.state, event.room)))} is won!`,
            "The run is complete",
          );
          triumph = TRIUMPH;
          roomLeft = 0;
          break;
        case "ambient": {
          // Mostly an animation; words only when another companion is close.
          world.interact(event.member, event.action, content.rules.run.explore.interactSeconds);
          const { member, say: words, reply } = event;
          const quiet = Math.max(bannerUntil, finds.until);
          if (words) talk.hear({ member, say: words, reply }, performance.now(), quiet);
          break;
        }
        default:
      }
    }
  }
  const unsubscribe = session.subscribe(onEvents);

  // --- drawing the HTML -----------------------------------------------------------------

  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  function renderNotice(): void {
    const text = notice && performance.now() < notice.until ? notice.text : "";
    setText(noticeLine, text);
    noticeLine.classList.toggle("is-on", text !== "");
  }

  /** Only while it is new: the first steps, the first fight. The pause panel has all the keys. */
  function renderHint(): void {
    const text = view
      ? fights === 1
        ? escapeHint(content)
        : ""
      : walked < LEARNING
        ? byTouch()
          ? "Walk with the stick, or tap a place you have seen"
          : `${walkKeys} to walk · click a place you have seen to walk there · mouse wheel to zoom · Esc to pause`
        : "";
    setText(hint, text);
  }

  /** The name of a room comes up as the party walks in. */
  function renderRoom(state: RunState): void {
    const text = whereText(content, state);
    setText(where, text);
    if (text === room) return;
    room = text;
    if (view || !inRoom(state)) return;
    roomTitle.textContent = text;
    roomLeft = ROOM_SECONDS;
  }

  function renderCards(state: RunState): void {
    state.party.forEach((m, i) => {
      if (!view)
        cards[i]?.update({
          hp: m.hp,
          maxHp: memberMaxHp(content, m.build),
          down: m.downed,
          doing: m.injuries.length > 0 ? "Injured" : "",
        });
    });
  }

  let shownOffers = "";
  let offered: readonly PropOffer[] = [];
  function renderOffers(state: RunState): void {
    const look = stood >= STOPS ? lookOffer(content, state) : null;
    const list = [...propOffers(content, state), ...(look ? [look] : [])];
    const key = [...list.map((o) => o.label + o.prop), state.complete].join(",");
    if (key === shownOffers) return;
    shownOffers = key;
    offered = list;
    replace(
      offers,
      list.map((offer, i) =>
        h(
          "button",
          {
            class: offer === look ? "run-use" : "run-use primary",
            attrs: { type: "button", "data-use-prop": offer.prop, tabindex: -1 },
            title: offer.title,
            on: pressed(() => use(offer.command)),
          },
          offer.label,
          i === 0 && !byTouch() && h("kbd", null, USE_CODE.slice(-1)),
        ),
      ),
      // Once the run is won the way out is what comes next.
      state.complete && leaveButton,
    );
    leaveButton.classList.toggle("primary", state.complete && list.length === 0);
  }

  function renderLog(): void {
    const { log } = session;
    const newest = log[log.length - 1]?.id ?? 0;
    if (newest === shownLog) return;
    for (const said of log) {
      if (said.id <= shownLog) continue;
      logList.appendChild(h("div", { class: `log-line run-${said.type}` }, said.text));
      if (!SHOWN_OTHERWISE.has(said.type))
        line = { text: said.text, until: performance.now() + LINE_MS };
    }
    shownLog = newest;
    while (logList.childElementCount > log.length) logList.firstElementChild?.remove();
    logList.scrollTop = logList.scrollHeight;
  }

  function renderPanels(state: RunState): void {
    panels.update(state);
    renderCards(state);
    renderLog();
    renderOffers(state);
    const locked = packLocked(state);
    leaveButton.disabled = locked !== null;
    leaveButton.title =
      locked ?? "Extract now: the pack is banked and the run ends. No penalty out of combat.";
    setText(clockLine, clockText(state.minutes));
    clockLine.title = `${count(Math.round(state.minutes), "minute")} in the dungeon, by its own clock.`;
  }

  // --- input ------------------------------------------------------------------------------

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isPauseKey(e.code)) {
      if (e.repeat) return;
      if (browsing) browse(false);
      else setPaused(!paused);
    } else if (!view && !paused && !browsing && isWalkKey(e.code)) {
      held.add(e.code);
      click = undefined;
    } else if (!view && !paused && !browsing && !noting && e.code === USE_CODE && !e.repeat) {
      const first = offered[0];
      if (!first) return;
      use(first.command);
    } else return;
    e.preventDefault();
  }
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onBlur = (): void => held.clear();
  /** The thing under a finger or the pointer, if there is something to do with it: as it is seen, else what stands on that ground. */
  function tappedThing(
    e: PointerEvent,
    ground: Hex,
  ): { placed: PlacedProp; command: RunCommand } | null {
    const box = renderer.stage.canvas.getBoundingClientRect();
    const spot = renderer.stage.pick({ x: e.clientX - box.left, y: e.clientY - box.top });
    const at = hexKey(spot.prop && spot.hex ? spot.hex : ground);
    const { state } = session;
    const placed = state.map.props.find((p) => hexKey(p.hex) === at);
    const command =
      placed && session.explored().has(at) ? tapCommand(content, state, placed) : null;
    return placed && command ? { placed, command } : null;
  }
  /** Walks up to a thing, then uses it. */
  function approach(placed: PlacedProp, command: RunCommand): void {
    if (inReach(content, session.state, placed)) return use(command);
    const beside = besideProp(content, session.state, placed);
    if (!beside) return say("There is no way to get there.");
    click = beside;
    wanted = { prop: placed.id, command };
  }
  function onPointerDown(e: PointerEvent): void {
    if (view || paused || browsing || noting || e.button !== 0) return;
    wanted = null;
    const at = renderer.groundAt(e.clientX, e.clientY);
    const hex = pixelToHex(at.x, at.y, WORLD_HEX);
    const { map } = session.state;
    const thing = tappedThing(e, hex);
    if (thing) return approach(thing.placed, thing.command);
    const why = clickRefusal(
      map,
      session.explored(),
      (place) => session.core.isWalkable(content, map, place),
      hex,
    );
    if (why) say(why);
    else click = hex;
  }
  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    camera = zoomCamera(camera, e.deltaY);
  }
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  host.addEventListener("pointerdown", onPointerDown);
  host.addEventListener("wheel", onWheel, { passive: false });

  // --- the frame --------------------------------------------------------------------------

  function explore(seconds: number): void {
    carry += Math.min(seconds, LONGEST);
    // A hair of slack, or rounding loses a tick now and then.
    const ticks = Math.floor(carry / tickSeconds + 1e-9);
    if (ticks === 0) return;
    carry = Math.max(0, carry - ticks * tickSeconds);
    last = { before: session.state.party.map((m) => m.pos), ticks };
    const asked = exploreInput(held, click, stick?.way());
    heldOn &&= asked.move !== undefined;
    const input: RunInput = heldOn ? {} : asked;
    if (input.move) wanted = null;
    click = undefined;
    const from = session.state.party[0]?.pos;
    session.step(input, { ticks });
    const to = session.state.party[0]?.pos;
    const moved = !!from && !!to && (from.x !== to.x || from.y !== to.y);
    stood = moved ? 0 : stood + ticks * tickSeconds;
    if (moved && looking) {
      looking = false;
      world.leave(0);
      if (line) line.until = Math.min(line.until, performance.now() + WALKED_OFF_MS);
    }
    if (wanted && !session.state.goal && !session.state.fight) {
      const { prop, command } = wanted;
      const placed = session.state.map.props.find((p) => p.id === prop);
      wanted = null;
      if (placed && inReach(content, session.state, placed)) use(command);
    }
    if (walked < LEARNING && moved) {
      walked += ticks * tickSeconds;
      renderHint();
    }
  }

  /** Puts the fight on screen or takes it off as the run says; true when the run has ended. */
  function follow(): boolean {
    const { state } = session;
    if (view && !state.fight) closeFight();
    if (state.outcome !== null) {
      if (!ended) {
        ended = true;
        options.onEnd();
      }
      return true;
    }
    if (!view && state.fight) beginFight();
    return false;
  }

  function draw(seconds: number): void {
    const { state } = session;
    // The last step went from `before` to now in `ticks`: we are in its last tick.
    const t = (last.ticks - 1 + carry / tickSeconds) / last.ticks;
    const leader = state.party[0];
    const at =
      view?.leaderPoint() ?? (leader ? memberPoint(last.before[0], leader.pos, t) : { x: 0, y: 0 });
    const { width, height } = renderer.screenSize();
    if (!view?.aiming() && !paused && !noting) {
      const towards = view
        ? leanTowards(at, view.otherPoints(), { width, height, zoom: camera.zoom })
        : { x: 0, y: 0 };
      lean = easeLean(lean, towards, seconds);
    }
    const middle = { x: at.x + lean.x, y: at.y + lean.y };
    if (!paused && !noting)
      give = clearing.next(
        { ...middle, width, height, zoom: camera.zoom },
        view?.partyPoints() ?? [],
        seconds,
        view?.aiming() ?? false,
      );
    camera = followCamera(camera, { x: middle.x + give.x, y: middle.y + give.y }, seconds);
    const jolt = view?.jolt() ?? { x: 0, y: 0 };
    renderer.setCamera({ x: camera.x + jolt.x, y: camera.y + jolt.y, zoom: camera.zoom });
    if (!view) renderer.setTimeScale(paused || browsing || noting ? 0 : triumph > 0 ? SLOW : 1);

    const fighting = new Set(
      Object.values(state.fight?.units ?? {}).flatMap((who) =>
        "member" in who ? [who.member] : [],
      ),
    );
    const now = performance.now();
    const visible = session.visible();
    world.draw({
      state,
      visible,
      lit: session.lit(),
      explored: session.explored(),
      members: state.party.map((m, i) =>
        fighting.has(i) ? null : memberPoint(last.before[i], m.pos, t),
      ),
      bubbles: talk.at(now),
      rest: restLeft > 0 ? { around: restAt } : null,
      goal: state.goal ? hexToPixel(state.goal, WORLD_HEX) : null,
      now,
    });
    element.classList.toggle("is-resting", restLeft > 0);
    finds.follow((place) => renderer.pagePoint(place));
    minimap.draw(state, session.explored(), visible);
    renderRoom(state);
    if (panelsDirty) {
      panelsDirty = false;
      renderPanels(state);
    }
    // One thing to read at a time: the name of the room waits for the banner.
    const free = !view && now > bannerUntil;
    roomTitle.classList.toggle("is-on", free && roomLeft > 0);
    if (free) roomLeft -= seconds;
    renderNotice();
    const said = line && performance.now() < line.until && logPanel.hidden ? line.text : "";
    setText(lastLine, said);
    state.party.forEach((m, i) => {
      const look = JSON.stringify(m.build.equipment);
      if (cards[i]?.face(renderer.stage, memberKey(i), look)) panels.faces();
    });
  }

  const stopFrames = renderer.onFrame((deltaMs) => {
    try {
      if (follow()) return;
      if (view) view.frame(deltaMs);
      else if (!paused && !browsing && !noting) {
        if (triumph > 0) {
          triumph -= deltaMs / 1000;
          if (triumph <= 0) world.cheer(session.state);
        } else if (restLeft > 0) {
          const { move, goTo } = exploreInput(held, click, stick?.way());
          restLeft = move || goTo ? 0 : restLeft - deltaMs / 1000;
        } else explore(deltaMs / 1000);
      }
      if (follow()) return;
      draw(Math.min(deltaMs, 250) / 1000);
    } catch (error) {
      console.error(error);
      setPaused(true);
      say(`Something went wrong: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  renderHint();
  renderPanels(session.state);

  return {
    get fight() {
      return view?.fight ?? null;
    },
    get paused() {
      return paused;
    },
    setPaused,
    notice: () => noticeLine.textContent ?? "",
    hexPage: (hex) => renderer.pagePoint(hexToPixel(hex, WORLD_HEX)),
    close() {
      card?.close();
      stopFrames();
      feedback.close();
      unsubscribe();
      view?.close();
      mixer.stop();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      world.close();
      element.remove();
    },
  };
}
