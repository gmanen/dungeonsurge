/**
 * The world screen of a dungeon run: one dungeon explored in real time, seen
 * through the party's sight and light, with fights played in place on the
 * same screen and the same renderer. Exploring, the walking keys or a click
 * step the run; when monsters spot the party, the fight's display
 * (`createFightView`) comes up over the view and steps it with the player's
 * input. Side panels hold the party, the supplies, the pack, the run log and
 * the auto-map.
 *
 * It holds no rules: every change goes through the session (`stepRun`,
 * `applyRunCommand`), and a refusal shows as the core's sentence.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  type Hex,
  type RunCommand,
  type RunEvent,
  type RunInput,
  type RunState,
  type Vec,
} from "@dungeonsurge/core";
import type { Mixer } from "../audio/mixer.ts";
import { h, replace } from "../dom.ts";
import { runFight, startFight, type Fight } from "../fight/fight.ts";
import { ANY_WALK_KEYS, askWalkKeys, isPauseKey, isWalkKey } from "../fight/input.ts";
import { createPausePanel } from "../fight/pause.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { createFightView, type FightView } from "../fight/view.ts";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { toPixels, WORLD_HEX } from "../scene/iso.ts";
import { count } from "../text.ts";
import { followCamera, ZOOM_START, zoomCamera, type Camera } from "./camera.ts";
import { clickRefusal, exploreInput } from "./explore.ts";
import { spottedText } from "./log.ts";
import { createMinimap } from "./minimap.ts";
import { createRunPanels } from "./panels.ts";
import type { RunSession } from "./session.ts";
import { hiddenUnits, packLocked, propOffers, whereText } from "./status.ts";
import { clockText, escapeHint } from "./text.ts";
import { createWorldView, figureKeys, memberPoint, type WorldBubble } from "./world.ts";

export interface WorldScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: FightRenderer;
  mixer: Mixer;
  session: RunSession;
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

/** How long an ambient line stays over a companion. */
const BUBBLE_MS = 4000;
/** The other companion answers after this long. */
const REPLY_DELAY_MS = 1400;
/** How long a banner ("Spotted by the Goblin den!") stays. */
const BANNER_MS = 2800;
const NOTICE_MS = 3200;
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
  let view: FightView | null = null;
  let ended = false;
  let bubbles: Array<{ member: number; text: string; from: number; until: number }> = [];
  let notice: { text: string; until: number } | null = null;
  let panelsDirty = true;
  let walkKeys = ANY_WALK_KEYS;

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
      class: "primary",
      attrs: { type: "button", "data-run": "extract" },
      on: { click: () => send({ type: "extract" }) },
    },
    "Leave the dungeon",
  );

  const panels = createRunPanels(content, (command) => send(command));
  const minimap = createMinimap(new Set(session.state.map.floor));
  const logList = h("div", { class: "log-lines", attrs: { role: "log" } });
  const logPanel = h(
    "section",
    { class: "panel run-log", attrs: { "data-run-log": "" } },
    h("h3", null, "Run log"),
    logList,
  );
  let shownLog = 0;

  function side(name: "left" | "right", label: string, title: string, ...body: HTMLElement[]) {
    const toggle = h(
      "button",
      {
        class: "world-toggle",
        attrs: {
          type: "button",
          "aria-expanded": "true",
          "data-run": `toggle-${name}`,
          tabindex: -1,
        },
        title,
        on: {
          click: () => {
            const closed = element.classList.toggle("is-closed");
            toggle.setAttribute("aria-expanded", String(!closed));
            toggle.blur();
          },
        },
      },
      label,
    );
    const element = h(
      "aside",
      { class: `world-side world-${name}` },
      toggle,
      h("div", { class: "world-side-body" }, body),
    );
    return element;
  }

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
  });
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
    { class: "world-screen" },
    h(
      "header",
      { class: "top-bar world-top" },
      h(
        "button",
        {
          class: "back",
          attrs: { type: "button", "data-run": "abandon" },
          title: "Back to the setup screen. The run is abandoned: nothing is banked.",
          on: { click: options.onAbandon },
        },
        "← Abandon run",
      ),
      h(
        "div",
        { class: "fight-title" },
        h("b", null, territory?.name ?? session.state.territory),
        h("span", { class: "muted" }, `seed ${session.state.seed}`),
      ),
      where,
      clockLine,
      pauseButton,
      leaveButton,
    ),
    host,
    fightLayer,
    banner,
    side(
      "left",
      "Party ◂",
      "Show or hide the party, the supplies and the pack",
      panels.party,
      panels.supplies,
      panels.pack,
    ),
    side("right", "▸ Log", "Show or hide the map and the log", minimap.element, logPanel),
    h("div", { class: "world-bottom" }, noticeLine, offers, hint),
    pausePanel,
  );
  replace(options.root, element);
  renderer.mount(host);
  const world = createWorldView(content, renderer, session.state);
  void renderer.prepare(
    session.state.party.map((m) => m.build),
    session.state.groups.flatMap((g) =>
      g.monsters
        .filter((m) => !m.down)
        .map((m) => ({ id: m.monster, elite: m.elite !== undefined })),
    ),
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

  function setPaused(on: boolean): void {
    paused = on;
    carry = 0;
    held.clear();
    view?.release();
    if (view) view.fight.paused = on;
    mixer.setPaused(on);
    pausePanel.hidden = !on;
    pauseButton.blur();
  }

  function showBanner(text: string): void {
    banner.textContent = text;
    banner.classList.remove("is-on");
    void banner.offsetWidth;
    banner.classList.add("is-on");
    window.setTimeout(() => {
      if (banner.textContent === text) banner.classList.remove("is-on");
    }, BANNER_MS);
  }

  // --- the fight in place -------------------------------------------------------------

  function beginFight(): void {
    const fight = startFight(content, runFight(session), auto);
    fight.paused = paused;
    view = createFightView({
      content,
      renderer,
      mixer,
      host,
      fight,
      party: session.state.party.map((m) => m.build),
      figures: () => figureKeys(session.state),
      hidden: () => hiddenUnits(session.state, session.visible()),
    });
    replace(fightLayer, view.flash, view.party, view.opening, view.bar);
    element.classList.add("is-fighting");
    held.clear();
    click = undefined;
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

  function onEvents(batch: readonly RunEvent[]): void {
    // A fight changes the run fifty times a second: the panels follow what it says.
    if (batch.some((e) => e.type !== "fight") || !session.state.fight) panelsDirty = true;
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
        case "runComplete":
          showBanner("The run is complete!");
          break;
        case "ambient": {
          // Mostly an animation; words only when another companion is close.
          world.interact(event.member, event.action, content.rules.run.explore.interactSeconds);
          const now = performance.now();
          const speak = (member: number, text: string, from: number) => {
            bubbles = bubbles.filter((b) => b.member !== member);
            bubbles.push({ member, text, from, until: from + BUBBLE_MS });
          };
          if (event.say) speak(event.member, event.say, now);
          if (event.reply) speak(event.reply.member, event.reply.line, now + REPLY_DELAY_MS);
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

  function renderHint(): void {
    setText(
      hint,
      view
        ? escapeHint(content)
        : `${walkKeys} to walk · click a place you have seen to walk there · mouse wheel to zoom · Esc to pause`,
    );
  }

  let shownOffers = "";
  function renderOffers(state: RunState): void {
    const list = propOffers(content, state);
    const key = list.map((o) => o.prop).join(",");
    if (key === shownOffers) return;
    shownOffers = key;
    replace(
      offers,
      list.map((offer) =>
        h(
          "button",
          {
            class: "primary",
            attrs: { type: "button", "data-use-prop": offer.prop },
            title: offer.title,
            on: { click: () => send({ type: "useProp", prop: offer.prop }) },
          },
          offer.label,
        ),
      ),
    );
  }

  function renderLog(): void {
    const { log } = session;
    const newest = log[log.length - 1]?.id ?? 0;
    if (newest === shownLog) return;
    for (const line of log) {
      if (line.id <= shownLog) continue;
      logList.appendChild(h("div", { class: `log-line run-${line.type}` }, line.text));
    }
    shownLog = newest;
    while (logList.childElementCount > log.length) logList.firstElementChild?.remove();
    logList.scrollTop = logList.scrollHeight;
  }

  function renderPanels(state: RunState): void {
    panels.update(state);
    renderLog();
    renderOffers(state);
    const locked = packLocked(state);
    leaveButton.disabled = locked !== null;
    leaveButton.title =
      locked ?? "Extract now: the pack is banked and the run ends. No penalty out of combat.";
    setText(clockLine, `Dungeon time ${clockText(state.minutes)}`);
    clockLine.title = `${count(Math.round(state.minutes), "minute")} in the dungeon.`;
  }

  // --- input ------------------------------------------------------------------------------

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isPauseKey(e.code)) {
      if (!e.repeat) setPaused(!paused);
    } else if (!view && !paused && isWalkKey(e.code)) {
      held.add(e.code);
      click = undefined;
    } else return;
    e.preventDefault();
  }
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onBlur = (): void => held.clear();
  function onPointerDown(e: PointerEvent): void {
    if (view || paused || e.button !== 0) return;
    const at = renderer.groundAt(e.clientX, e.clientY);
    const hex = pixelToHex(at.x, at.y, WORLD_HEX);
    const { map } = session.state;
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
    const input: RunInput = exploreInput(held, click);
    click = undefined;
    session.step(input, { ticks });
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
    camera = followCamera(camera, at, seconds);
    const jolt = view?.jolt() ?? { x: 0, y: 0 };
    renderer.setCamera({ x: camera.x + jolt.x, y: camera.y + jolt.y, zoom: camera.zoom });
    if (!view) renderer.setTimeScale(paused ? 0 : 1);

    const fighting = new Set(
      Object.values(state.fight?.units ?? {}).flatMap((who) =>
        "member" in who ? [who.member] : [],
      ),
    );
    const now = performance.now();
    bubbles = bubbles.filter((b) => b.until > now);
    const visible = session.visible();
    world.draw({
      state,
      visible,
      lit: session.lit(),
      explored: session.explored(),
      members: state.party.map((m, i) =>
        fighting.has(i) ? null : memberPoint(last.before[i], m.pos, t),
      ),
      bubbles: bubbles
        .filter((b) => b.from <= now)
        .map(({ member, text }): WorldBubble => ({ member, text })),
      goal: state.goal ? hexToPixel(state.goal, WORLD_HEX) : null,
      now,
    });
    minimap.draw(state, session.explored(), visible);
    setText(where, whereText(content, state));
    if (panelsDirty) {
      panelsDirty = false;
      renderPanels(state);
    }
    renderNotice();
  }

  const stopFrames = renderer.onFrame((deltaMs) => {
    try {
      if (follow()) return;
      if (view) view.frame(deltaMs);
      else if (!paused) explore(deltaMs / 1000);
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
      stopFrames();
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
