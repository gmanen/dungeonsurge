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
import { eliteIn } from "../scene/appearance.ts";
import { indexContent, type Content, type MeetingLine } from "@dungeonsurge/content";
import {
  besideProp,
  canChoose,
  type CombatEvent,
  type Unit,
  type Hex,
  hexEquals,
  hexFromKey,
  hexKey,
  type HexKey,
  hexNeighbors,
  hexToWorld,
  hearthOf,
  isTogether,
  isWithThem,
  inReach,
  memberMaxHp,
  type PlacedProp,
  puzzleOf,
  type RunCommand,
  type RunEvent,
  type RunInput,
  type RunState,
  type Vec,
  worldToHex,
} from "@dungeonsurge/core";
import { clothesAhead } from "../ahead.ts";
import type { Mixer } from "../audio/mixer.ts";
import { h, replace } from "../dom.ts";
import { closerBy, createClearing, easeCloser, isSmall } from "../fight/clear.ts";
import { runFight, startFight, type Fight } from "../fight/fight.ts";
import {
  ANY_WALK_KEYS,
  askWalkKeys,
  byTouch,
  isPauseKey,
  isWalkKey,
  SPRINT_CODE,
  SURVEY_CODE,
  pressed,
  USE_CODE,
} from "../fight/input.ts";
import { createStick } from "../fight/stick.ts";
import { createSprintButton } from "./sprint.ts";
import { createCard, partyOf } from "../fight/cards.ts";
import { createPausePanel } from "../fight/pause.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { createFeedbackMode } from "../feedback/mode.ts";
import type { Notes } from "../feedback/notes.ts";
import { roomNear, runSubjects } from "../feedback/subjects.ts";
import { createFightView, type FightView } from "../fight/view.ts";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { toPixels, viewToWorld, WORLD_HEX, worldToView } from "../scene/iso.ts";
import type { QuestLine } from "../quests/lines.ts";
import { createQuestWatch } from "../quests/watch.ts";
import { count } from "../text.ts";
import { standAside } from "./aside.ts";
import {
  easeLean,
  followCamera,
  towardsBoss,
  keepNear,
  leanTowards,
  ZOOM_START,
  zoomCamera,
  type Camera,
} from "./camera.ts";
import { clickRefusal, exploreInput, wallTapped } from "./explore.ts";
import { capital, roomName, spottedText, the } from "./log.ts";
import { createFinds } from "./finds.ts";
import { createMinimap } from "./minimap.ts";
import { GEAR_WAITS } from "../things.ts";
import { CARD_FACE, CARD_SITTING, viewCard, type CardView } from "../guild/view.ts";
import { createRunPanels } from "./panels.ts";
import { openChoice, type Choice, type Page } from "./choice.ts";
import { openScene, type Scene } from "./scene.ts";
import type { RunSession } from "./session.ts";
import {
  hiddenUnits,
  type PropUse,
  inRoom,
  inTheWay,
  packLocked,
  type PropOffer,
  propOffers,
  puzzlePage,
  surveyOffer,
  tapped,
  whereText,
} from "./status.ts";
import { burning, easeShot, lying, shotOf, standing, type Shot } from "./shots.ts";
import { createTalk } from "./talk.ts";
import { createLine } from "./line.ts";
import { createLessonNote, createLessons } from "./lessons.ts";
import { clockText, escapeHint, exploreHint, restText } from "./text.ts";
import { memberKey } from "./keys.ts";
import { createFall, FALLING_PACE, type Fall } from "./fall.ts";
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
  /** The run has an outcome: the caller shows its end. Called once, with the portraits there are, in party order. */
  onEnd(faces: Array<HTMLCanvasElement | null>): void;
  /** Out of the run, back `home`: nothing is banked. */
  onAbandon(): void;
  /** The taken quests, and how far they are with what this run has found by now. */
  quests?: ((run: RunState) => QuestLine[]) | undefined;
  home: "city" | "workshop";
}

export interface WorldScreen {
  /** The fight on screen, null while exploring. */
  readonly fight: Fight | null;
  readonly paused: boolean;
  setPaused(on: boolean): void;
  /** The line being said to the player's character by people met here; null when nobody talks to them. */
  readonly saying: string | null;
  /** The sentence on the notice line ("" when none). */
  notice(): string;
  /** The page point of a world hex: for scripted clicks. */
  hexPage(hex: Hex): Point;
  close(): void;
}

/** How long a banner ("Spotted by a lone rat!") stays. */
const BANNER_MS = 2800;
const NOTICE_MS = 3200;
/** How long the name of a room stays. */
const ROOM_SECONDS = 3;
/** Seconds the dark takes to lift from whoever wakes. */
/** Between the leader and whoever they fight, if somebody is there. */
const halfway = (at: Point, foe: Point | undefined): Point =>
  foe ? { x: (at.x + foe.x) / 2, y: (at.y + foe.y) / 2 } : at;

const LIFTING = 0.9;
/** After the last fight of a run the world stands and time runs slowly for so long, then the party cheers. */
const TRIUMPH = 1.3;
const SLOW = 0.35;
/** The party sits down for so long when it rests, unless the player walks on. */
const RESTING = 3.6;
const LEAVE = "Leave the dungeon";
/** Not said under the room as well: a room has its title, a fight its banner, a find its drawing. */
const SHOWN_OTHERWISE: ReadonlySet<RunEvent["type"]> = new Set([
  "roomEntered",
  "found",
  "hurt",
  "fightStarted",
  "fightWon",
  "ambient",
  "propUsed",
  "lootFound",
  "xpGained",
  "rested",
  "healed",
  "runComplete",
]);
/** The walking keys stay on screen until the party has walked this many seconds. */
const LEARNING = 6;
/** Whoever talks to the player waits so long at most for their picture to be there. */
const FACES_MS = 1500;
/** In a talk the camera looks this share of the view past them: the words are below. */
const ABOVE_WORDS = 0.13;
/** Somebody is spoken to from this near their fire (hexes). */
const EARSHOT = 3.5;
/** With less than this share of their health, the player is shown how to heal. */
const HURT = 0.75;
/** Whoever steps aside to listen has got there by then, or stays where they are (seconds). */
const ASIDE = 4;
/** Who is farther from the player's character than this (world pixels) is not part of a talk. */
const TALK_REACH = 8 * WORLD_HEX;
/** A page that was away does not have to catch up. */
const LONGEST = 0.1;

export function openWorldScreen(options: WorldScreenOptions): WorldScreen {
  const { content, renderer, mixer, session } = options;
  const territory = indexContent(content).territories.get(session.state.territory);
  const { tickSeconds } = content.combat;

  // --- state of the screen -----------------------------------------------------

  /** The walking and sprinting keys that are down. A fight shares them, so that whoever walks into one walks on. */
  const held = new Set<string>();
  /** A click not sent yet: the next exploring step walks there. */
  let click: Hex | undefined;
  /** What a tap on a thing asked for: done once the leader has walked up to it. */
  let wanted: { prop: string; command: PropUse } | null = null;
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
  /** How much closer a fight is seen, on a small screen. */
  let closer = 1;
  let view: FightView | null = null;
  /** The player's character has just fallen: what follows waits until one has seen it. */
  let fall: Fall | null = null;
  /** And then the dark lifts: from 1 to 0. */
  let lifting = 0;
  /** The run as it was drawn last: while somebody falls it is already elsewhere. */
  let drawn = {
    state: session.state,
    visible: session.visible(),
    lit: session.lit(),
    explored: session.explored(),
  };
  /** What the party sees. While somebody speaks at the camp of the people met, all of it. */
  function inView(): ReadonlySet<HexKey> {
    const seen = session.visible();
    const leader = session.state.party[0];
    if (!scene || !met || !leader || !met.hexes.includes(hexKey(worldToHex(leader.pos))))
      return seen;
    if (camp?.seen !== seen) {
      const around = met.hexes.flatMap((key) => hexNeighbors(hexFromKey(key)).map(hexKey));
      camp = { seen, all: new Set([...seen, ...met.hexes, ...around]) };
    }
    return camp.all;
  }
  let camp: { seen: ReadonlySet<HexKey>; all: ReadonlySet<HexKey> } | null = null;
  const shownState = (): RunState => (session.state.fight ? session.state : drawn.state);
  let ended = false;
  const talk = createTalk();
  /** Until when the banner stays (`performance.now`). */
  let bannerUntil = 0;
  let notice: { text: string; until: number } | null = null;
  let panelsDirty = true;
  let walkKeys = ANY_WALK_KEYS;
  /** The party's things are open: the dungeon waits. */
  let browsing = false;
  /** An odd encounter waits for an answer: the dungeon waits as well. */
  let choice: Choice | null = null;
  /** Feedback is being written: everything waits. */
  let noting = false;
  let walked = 0;
  let fights = 0;
  const learning = territory?.newcomers === true;
  const lessons = createLessons();
  const lessonNote = createLessonNote();
  /** The lesson on the screen, and the size it was placed for. */
  let taught = "";
  let room = "";
  /** Seconds its name still stays. */
  let roomLeft = 0;
  /** Seconds the last blow of the run still has to itself. */
  let triumph = 0;
  /** The win and what it brought are still to be looked at: the way home waits for that. */
  let savouring = false;
  /** Seconds the party still sits, and what it sits around (world pixels). */
  let restLeft = 0;
  let restAt: Point | null = null;
  const line = createLine();

  /** The people to be met in this run, if there are any. */
  const meeting = indexContent(content).meetings.get(session.state.meeting?.id ?? "");
  const met = Object.values(session.state.map.rooms).find(
    (r) => r.id === session.state.meeting?.room,
  );
  /** What they stand around while they talk (world pixels). */
  const hearth = met && toPixels(hexToWorld(hearthOf(content, session.state.map, met)));
  let scene: Scene | null = null;
  /** Props somebody has picked up while they talked. */
  const taken = new Set<string>();
  /** The next talk, once nothing else is to be read. */
  let upcoming: { lines: readonly MeetingLine[]; from?: string } | null = null;
  /** The player asked for a moment before they answer. */
  let thinking = false;
  /** The player steps aside before somebody speaks: the seconds left for it, and what is said then. */
  let aside: { left: number; begin: () => void } | null = null;
  /** Since when the talk waits for the faces (`performance.now`). */
  let facesSince = 0;
  /** From 0, the usual view, to 1, as close as in a talk. */
  let close = 0;
  let framed: Shot | null = null;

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
    LEAVE,
  );

  const fallWords = h("p", null);
  const fallVeil = h(
    "div",
    { class: "run-fall", attrs: { hidden: true }, on: { pointerdown: () => fall?.skip() } },
    fallWords,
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
  /** Ways nobody has noticed: on the map they are wall. */
  let wall: { props: RunState["map"]["props"]; keys: ReadonlySet<HexKey> } | null = null;
  function unnoticed({ map: { props } }: RunState): ReadonlySet<HexKey> {
    if (wall?.props !== props) {
      const known = indexContent(content).props;
      const ways = props.filter(({ prop }) => {
        const is = known.get(prop);
        return is?.hidden && is.blocksSight;
      });
      wall = { props, keys: new Set(ways.map((p) => hexKey(p.hex))) };
    }
    return wall.keys;
  }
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

  /** The people to be met have theirs from the start: their faces are shown while they talk. */
  const people = [
    ...session.state.party.map((m) => m.build),
    ...(session.state.meeting?.people.map((p) => p.build) ?? []),
  ];
  const cards = people.map((build, i) => createCard(build.name, i === 0));
  let joined = session.state.party.length;
  const party = partyOf(cards.slice(0, joined));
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
  const quests = createQuestWatch(() => options.quests?.(session.state) ?? []);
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
        h("div", null, quests.list, panels.supplies, panels.pack),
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
          title: `Back to the ${options.home}. The run is abandoned: nothing is banked.`,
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
  const sprint = byTouch() ? createSprintButton() : null;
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
    sprint?.element,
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
      quests.element,
      logPanel,
    ),
    roomTitle,
    banner,
    fallVeil,
    lessonNote.element,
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
    people,
    session.state.groups.flatMap((g) => {
      const turns = groupTurns(session.state, g);
      return g.monsters.flatMap((m, i) =>
        m.down ? [] : [{ id: m.monster, elite: eliteIn(content, m), turn: turns[i]! }],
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

  function use(command: PropUse): void {
    wanted = null;
    click = undefined;
    if (command.type === "consider") consider(command.prop);
    else send(command);
  }

  /** An odd encounter as the player reads it, or the door of a puzzle. Null: there is nothing to read. */
  function pageAt(id: string): Page | null {
    const { state } = session;
    const known = indexContent(content);
    const prop = known.props.get(state.map.props.find((p) => p.id === id)?.prop ?? "");
    const event = known.events.get(prop?.event ?? "");
    if (!event) return puzzlePage(content, state, id);
    const answers = event.choices.map((c) => ({ text: c.label, off: !canChoose(state, c) }));
    return { name: event.name, text: event.text, answers };
  }

  /** What is at this prop, and what the player wants to do about it. */
  function consider(id: string): void {
    const page = pageAt(id);
    if (!page || choice || view || scene) return;
    browse(false);
    talk.hush();
    line.hush();
    roomLeft = 0;
    element.classList.add("is-in-talk");
    const { name } = page;
    const dials = puzzleOf(session.state, id) !== undefined;
    choice = openChoice({
      page,
      busy: () => paused || noting,
      choose(at) {
        const result = session.send(
          dials
            ? { type: "turnDial", prop: id, dial: at }
            : { type: "answer", prop: id, choice: at },
        );
        if (!result.ok) return { name, text: result.error };
        // Whoever was waiting there gives nobody time to read.
        if (session.state.fight) return null;
        const text = result.events
          .flatMap((e) => (e.type === "answered" ? [e.text] : e.type === "opened" ? [e.line] : []))
          .join(" ");
        return text === "" ? pageAt(id) : { name, text };
      },
      onEnd() {
        choice = null;
        element.classList.remove("is-in-talk");
        panelsDirty = true;
      },
    });
    element.append(choice.element);
  }

  /** Time stands still, for whatever reason. */
  function freeze(on: boolean): void {
    carry = 0;
    held.clear();
    stick?.release();
    sprint?.release();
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
    if (on && (view || paused || scene || choice)) return;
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
    sprint?.release();
    thingsButton.blur();
  }

  // --- people who talk to the player ----------------------------------------------------

  function openTalk(lines: readonly MeetingLine[], from?: string): void {
    browse(false);
    click = undefined;
    talk.hush();
    restLeft = 0;
    line.hush();
    roomLeft = 0;
    // Everybody is where they were going.
    last = { before: session.state.party.map((m) => m.pos), ticks: 1 };
    element.classList.add("is-in-talk");
    scene = openScene({
      lines,
      from,
      name: people[0]?.name ?? "",
      who(companion) {
        const i = people.findIndex((build) => build.id === companion);
        return { name: people[i]?.name ?? companion, face: cards[i]?.copy() ?? null };
      },
      busy: () => paused || noting,
      onLine: (said) => said.takes && taken.add(said.takes),
      onEnd(left) {
        scene = null;
        element.classList.remove("is-in-talk");
        thinking = left;
        panelsDirty = true;
        if (!left && isWithThem(session.state)) send({ type: "welcome" });
      },
    });
    element.append(scene.element);
  }

  /** How far the player's character is from the fire of the people met here, in hexes. */
  function toHearth(): number {
    const leader = session.state.party[0];
    if (!hearth || !leader) return Infinity;
    const at = toPixels(leader.pos);
    return Math.hypot(at.x - hearth.x, at.y - hearth.y) / WORLD_HEX;
  }

  /**
   * Who is there first, then whoever speaks with the player, or with what they speak of and the
   * fire beside it. Nobody of them is cut off, and none stands behind the words.
   */
  function talkShot(at: Point, size: { width: number; height: number }, said: Scene): Shot {
    const { map, party, meeting: here } = session.state;
    const near = [...party.slice(1), ...(here?.people ?? [])].flatMap((who) => {
      const place = toPixels(who.pos);
      const apart = Math.hypot(place.x - at.x, place.y - at.y);
      return apart < TALK_REACH ? [{ id: who.build.id, ...standing(place) }] : [];
    });
    const player = standing(at);
    const on = { middle: 0.5 - ABOVE_WORDS, words: said.element.offsetTop / size.height };
    const speaker = near.find(({ id }) => id === said.speaker);
    if (said.opening || !speaker) return shotOf([player, ...near], [], size, on);
    const others = near.filter((one) => one !== speaker);
    const shown = met && said.shows && map.props.find((p) => p.prop === said.shows);
    if (!shown) return shotOf([speaker, player], others, size, on);
    const about = [speaker, lying(hexToPixel(shown.hex, WORLD_HEX))];
    if (hearth) about.push(burning(hearth));
    return shotOf(about, [player, ...others], size, on);
  }

  /** Lets the player's character stand where they hide nobody, then goes on with `begin`. */
  function stepAside(begin: () => void): void {
    const { map, party, meeting: here } = session.state;
    const leader = party[0];
    if (!met || !here || !leader) return begin();
    const floor = new Set(met.hexes);
    const blocks = new Map(content.props.map((prop) => [prop.id, prop.blocksMove]));
    const fire = hearthOf(content, map, met);
    const spot = standAside(
      (hex) => floor.has(hexKey(hex)) && session.core.isWalkable(content, map, hex),
      worldToHex(leader.pos),
      fire,
      here.people.map((who) => worldToHex(who.pos)),
      map.props
        .filter((prop) => blocks.get(prop.prop) && floor.has(hexKey(prop.hex)))
        .map((prop) => prop.hex)
        .filter((hex) => !hexEquals(hex, fire)),
    );
    if (!spot) return begin();
    aside = { left: ASIDE, begin };
    session.step({ goTo: spot }, { ticks: 1 });
  }

  /** On the way aside nothing else is asked of the player's character. */
  function walkAside(seconds: number): void {
    if (!aside) return;
    aside.left -= seconds;
    if (session.state.goal && aside.left > 0) return;
    const { begin } = aside;
    aside = null;
    begin();
  }

  /** Whether somebody has to speak now; the first time as soon as the player comes to their fire. */
  function startTalk(now: number): void {
    if (scene || choice || aside || view || paused || browsing || noting) return;
    if (upcoming) {
      if (now < Math.max(bannerUntil, finds.until) || triumph > 0) return;
      const { lines, from } = upcoming;
      upcoming = null;
      openTalk(lines, from);
    } else if (meeting && !thinking && isWithThem(session.state) && toHearth() < EARSHOT) {
      facesSince ||= now;
      if (cards.every((c) => c.copy()) || now > facesSince + FACES_MS)
        stepAside(() => openTalk(meeting.talk));
    }
  }

  /** Those who come along from now on have their place beside the others. */
  function showJoined(): void {
    for (; joined < session.state.party.length; joined++)
      cards[joined - 1]?.element.after(cards[joined]!.element);
    mixer.open(session.state.party.map((m) => m.build.id));
    last = { before: session.state.party.map((m) => m.pos), ticks: 1 };
  }

  let card: CardView | null = null;
  function showCard(): void {
    const build = session.state.party[0]?.build;
    if (!build || card) return;
    card = viewCard(things, content, build, {
      face: () =>
        renderer.stage.portrait(memberKey(0), CARD_FACE, CARD_SITTING) ?? cards[0]?.copy() ?? null,
      gear: {
        items: () => session.state.pack.items,
        place: "in the pack",
        empty: "There is no gear in the pack.",
        closed: GEAR_WAITS,
      },
      onClose: () => (card = null),
    });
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
    // Only if they are open: it lets go of the keys and the stick, and whoever walks into a fight walks on.
    if (browsing) browse(false);
    finds.clear();
    talk.hush();
    restLeft = 0;
    line.hush();
    notice = null;
    // Its name would be old by the time the fight is over.
    roomLeft = 0;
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
      held,
      party: session.state.party.map((m) => m.build),
      cards: new Map(
        inFight.flatMap(([id, who]) => {
          const card = "member" in who ? cards[who.member] : undefined;
          return card ? [[id, card]] : [];
        }),
      ),
      figures: () => figureKeys(shownState()),
      turns: () => figureTurns(shownState()),
      hidden: () => hiddenUnits(shownState(), session.visible(), session.explored()),
    });
    replace(fightLayer, view.flash, view.boss, view.opening, view.bar);
    element.classList.add("is-fighting");
    // A boss who comes in needs no other announcement.
    if (view.coming()) {
      banner.classList.remove("is-on");
      bannerUntil = 0;
    }
    sprint?.release();
    click = undefined;
    wanted = null;
    panelsDirty = true;
    if (learning) lessons.begin(hero());
    renderHint();
  }

  /** `words`: what they still notice. */
  function startFall(words = ""): void {
    fall = createFall();
    setText(fallWords, words);
    // Whoever is caught sinks into something warm.
    fallVeil.classList.toggle("is-caught", words !== "");
    lifting = 0;
    fallVeil.hidden = false;
    fallVeil.style.opacity = "0";
    element.classList.add("is-falling");
    fallVeil.classList.remove("is-lifting");
    talk.hush();
    stick?.release();
    held.clear();
  }

  function endFall(): void {
    fall = null;
    held.clear();
    element.classList.remove("is-falling");
    closeFight();
    const { outcome, party } = session.state;
    if (outcome !== null) return;
    // They wake somewhere else, and the dark lifts from there.
    camera = { ...camera, ...toPixels(party[0]?.pos ?? { x: 0, y: 0 }) };
    lean = give = { x: 0, y: 0 };
    lifting = 1;
    fallVeil.classList.add("is-lifting");
    setText(fallWords, "");
    // What was said about it in the dark has not been read.
    line.again(performance.now());
  }

  function closeFight(): void {
    view?.close();
    view = null;
    lessons.end();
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

  /** The player's character in the fight. */
  function hero(): Unit | undefined {
    const { units = {}, combat } = session.state.fight ?? {};
    const id = Object.keys(units).find((id) => "member" in units[id]! && units[id].member === 0);
    return id === undefined ? undefined : combat?.units[id];
  }
  const isHurt = (): boolean => {
    const me = hero();
    return me !== undefined && me.hp < me.maxHp * HURT;
  };

  /** What the player did in a fight need not be taught any more. */
  function learnFrom(events: readonly CombatEvent[]): void {
    const me = hero();
    if (me) lessons.watch(events, me);
  }

  function onEvents(batch: readonly RunEvent[]): void {
    // Nothing that is counted changes with a single blow.
    if (batch.some((e) => e.type !== "fight")) quests.update();
    for (const member of drinkers(batch))
      if (browsing) thirsty.add(member);
      else world.drink(member);
    // A fight changes the run fifty times a second: the panels follow what it says.
    if (batch.some((e) => e.type !== "fight") || !session.state.fight) panelsDirty = true;
    let used: Hex | null = null;
    for (const event of batch) {
      switch (event.type) {
        case "fight":
          if (learning) learnFrom(event.events);
          break;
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
        case "lootFound": {
          const leader = toPixels(session.state.party[0]?.pos ?? { x: 0, y: 0 });
          const chest = event.source === "chest" && used && hexToPixel(used, WORLD_HEX);
          finds.show(event, chest || view?.fallenPoint() || leader);
          clothesAhead(
            content,
            session.state.party.map(({ build }) => build),
            event.items,
          );
          break;
        }
        case "hunch":
          world.interact(event.member, "inspect", 1.6);
          break;
        case "hurt":
          world.hurt(event.member);
          break;
        case "craftFound":
          for (const { member } of event.finds)
            world.interact(member, "pick-up", content.rules.run.explore.interactSeconds);
          break;
        case "rested": {
          // From the pack it is only a ration: whoever reads there would not see them sit.
          if (browsing) break;
          restLeft = RESTING;
          talk.hush();
          line.hush();
          roomLeft = 0;
          restAt = used && hexToPixel(used, WORLD_HEX);
          setText(restWords, restText(event.minutes));
          break;
        }
        case "joined":
          showJoined();
          break;
        case "heldBack":
          if (meeting && !scene)
            upcoming ??= { lines: meeting.talk, ...(thinking && { from: meeting.resume }) };
          break;
        case "runEnded":
          if (event.outcome === "wiped" && view) startFall();
          break;
        case "rescued":
          if (view) startFall(territory?.endings.caught);
          if (meeting && isTogether(session.state) && !session.state.complete)
            upcoming = { lines: [{ id: "again", ...meeting.again }] };
          break;
        case "runComplete":
          if (meeting && isTogether(session.state)) upcoming = { lines: meeting.after };
          if (territory) showBanner(territory.endings.beaten.title, territory.endings.beaten.text);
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
      ? !learning && fights === 1
        ? escapeHint(content)
        : ""
      : walked < LEARNING
        ? byTouch()
          ? "Walk with the stick, or tap a place you have seen. Hold Sprint to go faster"
          : `${walkKeys} to walk · hold Space to sprint · click a place you have seen to walk there · mouse wheel to zoom · Esc to pause`
        : learning
          ? exploreHint(content, session.state)
          : "";
    setText(hint, text);
  }

  /** Not while a boss comes in, the fight waits, or the player falls. */
  function renderLesson(): void {
    const [me] = session.state.party;
    const first = indexContent(content).skills.get(me?.build.loadout[0] ?? "");
    const trick = content.combat.moves.find((m) => m.id === hero()?.special);
    const skill = {
      name: first?.name ?? "",
      heals: first?.move?.heals !== undefined,
      ...(trick ? { special: { name: trick.name, parries: trick.parry !== undefined } } : {}),
    };
    let lesson = view && !view.coming() && !paused && !fall ? lessons.now : null;
    // Nobody learns to heal while they are well, nor a skill they don't have.
    if (lesson === "skill" && (!first || (skill.heals && !isHurt()))) lesson = null;
    const key = lesson ? `${lesson} ${element.clientWidth} ${element.clientHeight}` : "";
    if (key === taught) return;
    taught = key;
    lessonNote.show(lesson, element, byTouch(), skill);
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
    const list = propOffers(content, state);
    // Whoever asked for a moment says when they are ready.
    const won = state.complete && !upcoming && !scene && !savouring;
    const ready = thinking && isWithThem(state) && meeting;
    const survey = surveyOffer(content, state);
    // Bright while a quest asks for it, else only there for who wants it.
    const asked = (options.quests?.(state) ?? []).some((q) => q.surveys && !q.done);
    const key = [
      ...list.map((o) => o.label + o.prop),
      won,
      Boolean(ready),
      survey?.title,
      asked,
    ].join(",");
    if (key === shownOffers) return;
    shownOffers = key;
    offered = list;
    replace(
      offers,
      ready &&
        h(
          "button",
          {
            class: "primary",
            attrs: { type: "button", "data-run": "talk" },
            on: { click: () => aside ?? stepAside(() => openTalk(ready.talk, ready.resume)) },
          },
          `Speak to ${people.find((build) => build.id === ready.talk.find((l) => l.id === ready.resume)?.who)?.name}`,
        ),
      list.map((offer, i) =>
        h(
          "button",
          {
            // Nothing is as bright as the way home.
            class: won ? "run-use" : "run-use primary",
            attrs: { type: "button", "data-use-prop": offer.prop, tabindex: -1 },
            title: offer.title,
            on: pressed(() => use(offer.command)),
          },
          offer.label,
          i === 0 && !byTouch() && h("kbd", null, USE_CODE.slice(-1)),
        ),
      ),
      survey &&
        h(
          "button",
          {
            class: asked && !won ? "run-use primary" : "run-use",
            attrs: { type: "button", "data-run": "survey", tabindex: -1 },
            title: survey.title,
            on: pressed(() => use(survey.command)),
          },
          survey.label,
          !byTouch() && h("kbd", null, SURVEY_CODE.slice(-1)),
        ),
      // Once the run is won the way out is what comes next.
      won && leaveButton,
    );
    leaveButton.classList.toggle("primary", won);
    leaveButton.classList.toggle("run-home", won);
    setText(leaveButton, (won && territory?.endings.beaten.home) || LEAVE);
  }

  function renderLog(): void {
    const { log } = session;
    const newest = log[log.length - 1]?.id ?? 0;
    if (newest === shownLog) return;
    for (const said of log) {
      if (said.id <= shownLog) continue;
      logList.appendChild(h("div", { class: `log-line run-${said.type}` }, said.text));
      if (!SHOWN_OTHERWISE.has(said.type)) line.hear(said.type, said.text, performance.now());
    }
    shownLog = newest;
    while (logList.childElementCount > log.length) logList.firstElementChild?.remove();
    logList.scrollTop = logList.scrollHeight;
  }

  function renderPanels(state: RunState): void {
    panels.update(state);
    renderHint();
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
    if (fall) return void (e.repeat || fall.skip());
    if (isPauseKey(e.code)) {
      if (e.repeat) return;
      if (browsing) browse(false);
      else setPaused(!paused);
    } else if (!view && !paused && !browsing && !scene && !choice && isWalkKey(e.code)) {
      held.add(e.code);
      click = undefined;
    } else if (!view && !paused && !browsing && !scene && !choice && e.code === SPRINT_CODE) {
      held.add(e.code);
    } else if (
      !view &&
      !paused &&
      !browsing &&
      !noting &&
      !scene &&
      !choice &&
      (e.code === USE_CODE || e.code === SURVEY_CODE) &&
      !e.repeat
    ) {
      const first = e.code === USE_CODE ? offered[0] : surveyOffer(content, session.state);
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
  ): { placed: PlacedProp; command: PropUse | null } | null {
    const box = renderer.stage.canvas.getBoundingClientRect();
    const spot = renderer.stage.pick({ x: e.clientX - box.left, y: e.clientY - box.top });
    const at = hexKey(spot.prop && spot.hex ? spot.hex : ground);
    const { state } = session;
    const placed = state.map.props.find((p) => hexKey(p.hex) === at);
    const means = placed && session.explored().has(at) ? tapped(content, state, placed) : null;
    return placed && means ? { placed, ...means } : null;
  }
  /** Walks up to a thing, then uses it if that is what was asked. */
  function approach(placed: PlacedProp, command: PropUse | null): void {
    if (inReach(session.state, placed)) return void (command && use(command));
    const beside = besideProp(content, session.state, placed);
    if (!beside) return say("There is no way to get there.");
    click = beside;
    wanted = command && { prop: placed.id, command };
  }
  function onPointerDown(e: PointerEvent): void {
    if (view || paused || browsing || noting || scene || choice || e.button !== 0) return;
    wanted = null;
    const at = renderer.groundAt(e.clientX, e.clientY);
    const hex = pixelToHex(at.x, at.y, WORLD_HEX);
    const { map } = session.state;
    const thing = tappedThing(e, hex);
    if (thing) return approach(thing.placed, thing.command);
    const obstacle = session.explored().has(hexKey(hex)) && inTheWay(content, session.state, hex);
    if (obstacle) return approach(obstacle, null);
    const walkable = (place: Hex) => session.core.isWalkable(content, map, place);
    const why = clickRefusal(map, session.explored(), walkable, hex);
    if (!why) return void (click = hex);
    // A tap on a wall: somebody walks up to it, whatever may be behind it.
    const wall = wallTapped(session.explored(), walkable, at);
    if (wall) click = wall;
    else say(why);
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
    const asked = exploreInput(held, click, stick?.way(), sprint?.held());
    const input: RunInput = aside ? {} : asked;
    if (input.move) wanted = null;
    click = undefined;
    const from = session.state.party[0]?.pos;
    session.step(input, { ticks });
    const to = session.state.party[0]?.pos;
    const moved = !!from && !!to && (from.x !== to.x || from.y !== to.y);
    if (wanted && !session.state.goal && !session.state.fight) {
      const { prop, command } = wanted;
      const placed = session.state.map.props.find((p) => p.id === prop);
      wanted = null;
      if (placed && inReach(session.state, placed)) use(command);
    }
    if (walked < LEARNING && moved) {
      walked += ticks * tickSeconds;
      renderHint();
    }
  }

  /** Puts the fight on screen or takes it off as the run says; true when the run has ended. */
  function follow(): boolean {
    const { state } = session;
    if (view && !state.fight && !fall) closeFight();
    if (fall) return false;
    if (state.outcome !== null) {
      if (!ended) {
        ended = true;
        options.onEnd(cards.map((c) => c.copy()));
      }
      return true;
    }
    if (!view && state.fight) beginFight();
    return false;
  }

  function draw(seconds: number): void {
    if (!fall)
      drawn = {
        state: session.state,
        visible: inView(),
        lit: session.lit(),
        explored: session.explored(),
      };
    const { state, visible } = drawn;
    // The last step went from `before` to now in `ticks`: we are in its last tick.
    const t = (last.ticks - 1 + carry / tickSeconds) / last.ticks;
    const leader = state.party[0];
    const at =
      view?.leaderPoint() ?? (leader ? memberPoint(last.before[0], leader.pos, t) : { x: 0, y: 0 });
    const { width, height } = renderer.screenSize();
    // A small screen has no room for companions who keep their distance: what matters there is the enemy.
    const watched = !view
      ? []
      : isSmall({ width, height })
        ? view.foes().map((foe) => foe.at)
        : view.otherPoints();
    if (!view?.aiming() && !paused && !noting) {
      const towards = view
        ? leanTowards(at, watched, { width, height, zoom: camera.zoom * closer })
        : { x: 0, y: 0 };
      lean = easeLean(lean, towards, seconds);
    }
    if (!paused && !noting) {
      const by = closerBy(
        { ...at, width, height, zoom: camera.zoom },
        (zoom) => {
          const towards = leanTowards(at, watched, { width, height, zoom });
          return { x: at.x + towards.x, y: at.y + towards.y };
        },
        at,
        view?.foes() ?? [],
        clearing.panels,
      );
      closer = easeCloser(closer, by, seconds);
    }
    // In a talk: whoever talks around the fire, over what is said.
    if (close === 0) framed = null;
    close = Math.max(0, Math.min(1, close + (scene ? seconds : -seconds) / 0.8));
    if (scene) {
      const next = talkShot(at, { width, height }, scene);
      framed = framed ? easeShot(framed, next, seconds) : next;
    }
    const center = scene && framed ? framed.middle : at;
    const own = camera.zoom * closer;
    const zoom = own + ((framed?.zoom ?? own) - own) * close;
    const under = scene
      ? viewToWorld(
          { x: 0, y: 0, width, height, zoom },
          { x: width / 2, y: height * (0.5 + ABOVE_WORDS) },
        )
      : { x: 0, y: 0 };
    const middle = { x: center.x + lean.x + under.x, y: center.y + lean.y + under.y };
    if (!paused && !noting)
      give = clearing.next(
        { ...middle, width, height, zoom: own },
        view?.partyPoints() ?? [],
        seconds,
        view?.aiming() ?? false,
        view?.foe(),
        view?.otherFoes(),
      );
    camera = followCamera(camera, { x: middle.x + give.x, y: middle.y + give.y }, seconds);
    if (view && !scene && isSmall({ width, height }))
      camera = keepNear(camera, at, { width, height, zoom: own });
    const jolt = view?.jolt() ?? { x: 0, y: 0 };
    const coming = view?.coming() ?? null;
    element.classList.toggle("is-boss-coming", coming !== null);
    const from = { ...camera, zoom };
    if (fall) {
      // Whoever has fallen is in the middle, wherever the fight had drawn the view.
      from.x += (at.x - from.x) * fall.centred;
      from.y += (at.y - from.y) * fall.centred;
    }
    const fallen = fall && { at, size: 1, close: fall.close };
    const seen = towardsBoss(from, fallen || coming, { width, height });
    renderer.setCamera({ ...seen, x: seen.x + jolt.x, y: seen.y + jolt.y });
    if (fall) {
      if (!paused) renderer.setTimeScale(FALLING_PACE);
      fallVeil.style.opacity = String(fall.dark);
    }
    if (lifting > 0) {
      lifting = Math.max(0, lifting - seconds / LIFTING);
      fallVeil.style.opacity = String(lifting);
      fallVeil.hidden = lifting === 0;
    }
    if (!view)
      renderer.setTimeScale(paused || browsing || noting || choice ? 0 : triumph > 0 ? SLOW : 1);

    const fighting = new Set(
      Object.values(state.fight?.units ?? {}).flatMap((who) =>
        "member" in who ? [who.member] : [],
      ),
    );
    const now = performance.now();
    world.draw({
      state,
      visible,
      lit: drawn.lit,
      explored: drawn.explored,
      members: state.party.map((m, i) =>
        fighting.has(i) ? null : memberPoint(last.before[i], m.pos, t),
      ),
      fighting: state.fight ? halfway(at, view?.foe()?.at) : null,
      bubbles: talk.at(now),
      rest: restLeft > 0 ? { around: restAt } : null,
      talk: scene && { speaker: scene.speaker },
      taken,
      goal: state.goal ? hexToPixel(state.goal, WORLD_HEX) : null,
      now,
    });
    element.classList.toggle("is-resting", restLeft > 0);
    finds.follow((place) => renderer.pagePoint(place));
    minimap.draw(state, drawn.explored, visible, unnoticed(state));
    renderRoom(state);
    renderLesson();
    const still = state.complete && (triumph > 0 || now < finds.until);
    if (still !== savouring) {
      savouring = still;
      panelsDirty = true;
    }
    if (panelsDirty) {
      panelsDirty = false;
      renderPanels(state);
    }
    // One thing to read at a time: the name of the room waits for the banner,
    // and the quests wait for both.
    const free = !view && now > bannerUntil;
    roomTitle.classList.toggle("is-on", free && roomLeft > 0);
    quests.step(seconds, !free || roomLeft > 0 || scene !== null || !logPanel.hidden);
    if (free) roomLeft -= seconds;
    renderNotice();
    setText(lastLine, !fall && logPanel.hidden ? line.at(performance.now()) : "");
    people.forEach((build, i) => {
      const look = JSON.stringify((state.party[i]?.build ?? build).equipment);
      if (cards[i]?.face(renderer.stage, memberKey(i), look)) panels.faces();
    });
  }

  const stopFrames = renderer.onFrame((deltaMs) => {
    try {
      if (fall && !paused && !noting) fall.pass(Math.min(deltaMs, 250) / 1000);
      if (fall?.over) endFall();
      if (follow()) return;
      startTalk(performance.now());
      if (view) view.frame(deltaMs);
      else if (scene) carry = 0;
      else if (!paused && !browsing && !noting && !choice) {
        if (triumph > 0) {
          triumph -= deltaMs / 1000;
          // Nobody cheers who has lost a friend here.
          if (triumph <= 0 && !meeting) world.cheer(session.state);
        } else if (restLeft > 0) {
          const { move, goTo } = exploreInput(held, click, stick?.way());
          restLeft = move || goTo ? 0 : restLeft - deltaMs / 1000;
        } else {
          explore(deltaMs / 1000);
          walkAside(deltaMs / 1000);
        }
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
    get saying() {
      return scene?.line ?? null;
    },
    notice: () => noticeLine.textContent ?? "",
    hexPage: (hex) => renderer.pagePoint(hexToPixel(hex, WORLD_HEX)),
    close() {
      card?.close();
      scene?.close();
      choice?.close();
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
