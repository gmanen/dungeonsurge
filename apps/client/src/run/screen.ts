/**
 * The world screen of a dungeon run (M2, Guillaume's continuous dungeon):
 * one dungeon explored in real time, seen through the party's sight and
 * light, with fights played in place on the same screen and the same
 * renderer. Exploring, a fixed-step clock calls `stepRun` with the walking
 * keys or a click; when monsters spot the party, the real-time fight HUD
 * (`mountActionHud`) is mounted over the view and drives `stepRun` with the
 * leader's input in fight coordinates. Side panels hold the party, the
 * supplies, the pack, the run log and the auto-map.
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
import { blend, tick, type Clock } from "../action/clock.ts";
import type { ActionFight } from "../action/fight.ts";
import { isPauseKey, isWalkKey, walkKeysLabel, type LayoutMap } from "../action/input.ts";
import { mountActionHud, type ActionHud } from "../action/mount.ts";
import { loadActionSettings, saveActionSettings, SPEEDS, speedText } from "../action/settings.ts";
import { h, replace } from "../dom.ts";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { browserStorage } from "../setup/library.ts";
import { count } from "../text.ts";
import { followCamera, ZOOM_START, zoomCamera, type Camera } from "./camera.ts";
import { clickRefusal, exploreInput } from "./explore.ts";
import { fightFromRun, hiddenUnits, type FightLink } from "./fightLink.ts";
import { spottedText } from "./log.ts";
import { createMinimap } from "./minimap.ts";
import { createRunPanels } from "./panels.ts";
import type { RunSession } from "./session.ts";
import { packLocked, propOffers, whereText } from "./status.ts";
import { clockText, escapeHint } from "./text.ts";
import {
  createWorldView,
  figureKeys,
  fightToPixels,
  HEX_SIZE,
  memberPoint,
  toPixels,
  type WorldBubble,
} from "./world.ts";

export interface WorldScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: ArenaRenderer;
  session: RunSession;
  /** Autoplay at the start of each fight. */
  auto: boolean;
  onSettings(settings: { auto: boolean }): void;
  /** The run has an outcome: the caller shows its end. Called once. */
  onEnd(): void;
  /** Back to the setup screen: nothing is banked. */
  onAbandon(): void;
}

export interface WorldScreen {
  /** The fight on screen, null while exploring. */
  readonly fight: ActionFight | null;
  /** Exploring paused (a fight has its own pause). */
  readonly paused: boolean;
  setPaused(on: boolean): void;
  /** Sends a command as the panels would. */
  send(command: RunCommand): void;
  /** Runs `n` steps at once with this input, headless. */
  step(n: number, input?: RunInput, options?: { autoLeader?: boolean }): RunState;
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

export function openWorldScreen(options: WorldScreenOptions): WorldScreen {
  const { content, renderer, session } = options;
  const index = indexContent(content);
  const storage = browserStorage();
  const settings = loadActionSettings(storage);
  const tickSeconds = content.rules.action.tickSeconds;
  const territory = index.territories.get(session.state.territory);

  // --- state of the screen -----------------------------------------------------

  const held = new Set<string>();
  /** A click not sent yet: the next exploring step walks there. */
  let click: Hex | undefined;
  let paused = false;
  const clock: Clock = { carry: 0 };
  /** The party's positions before the last exploring step: drawn between the two. */
  let before: Vec[] = session.state.party.map((m) => m.pos);
  const leader0 = toPixels(session.state.party[0]?.pos ?? { x: 0, y: 0 });
  let camera: Camera = { x: leader0.x, y: leader0.y, zoom: ZOOM_START };
  let link: FightLink | null = null;
  let hud: ActionHud | null = null;
  /** The banner's sentence when monsters spotted the party, until the fight's HUD is up. */
  let spotted: string | null = null;
  let ended = false;
  let bubbles: Array<{ member: number; text: string; from: number; until: number }> = [];
  let notice: { text: string; until: number } | null = null;
  let panelsDirty = true;
  let walkKeys = "ZQSD / WASD";

  // --- elements -------------------------------------------------------------------

  const host = h("div", { class: "world-host arena-host" });
  const where = h("span", { class: "run-where", attrs: { "data-run-where": "" } });
  const clockLine = h("span", { class: "run-clock", attrs: { "data-run-clock": "" } });
  const pauseButton = h(
    "button",
    {
      attrs: { type: "button", "data-run": "pause", tabindex: -1 },
      title: "Pause (Space, P or Esc)",
      on: {
        click: () => {
          togglePause();
          pauseButton.blur();
        },
      },
    },
    "Pause",
  );
  const speedButtons = SPEEDS.map((speed) =>
    h(
      "button",
      {
        class: "speed-option",
        attrs: { type: "button", "data-speed": speed, tabindex: -1 },
        title: `Game speed ${speedText(speed)}`,
        on: { click: () => setSpeed(speed) },
      },
      speedText(speed),
    ),
  );
  const spottedBox = h("input", {
    attrs: { type: "checkbox", "data-run": "pause-spotted" },
    on: {
      change: () => {
        settings.pauseWhenSpotted = spottedBox.checked;
        saveActionSettings(storage, settings);
        spottedBox.blur();
      },
    },
  });
  spottedBox.checked = settings.pauseWhenSpotted;
  const fightControls = h("div", { class: "fight-controls world-fight-controls" });
  const leaveButton = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-run": "extract" },
      title: "Extract now: the pack is banked and the run ends. No penalty out of combat.",
      on: { click: () => send({ type: "extract" }) },
    },
    "Leave the dungeon",
  );

  const panels = createRunPanels(content, (command) => send(command));
  const minimap = createMinimap(new Set(session.state.map.floor));
  const fightLeft = h("div", { class: "world-fight-slot" });
  const fightRight = h("div", { class: "world-fight-slot" });
  const logList = h("div", { class: "log-lines", attrs: { role: "log" } });
  const logPanel = h(
    "section",
    { class: "panel run-log", attrs: { "data-run-log": "" } },
    h("h3", null, "Run log"),
    logList,
  );
  let shownLog = 0;

  const leftBody = h(
    "div",
    { class: "world-side-body" },
    fightLeft,
    panels.party,
    panels.supplies,
    panels.pack,
  );
  const leftToggle = h(
    "button",
    {
      class: "world-toggle",
      attrs: { type: "button", "aria-expanded": "true", "data-run": "toggle-left", tabindex: -1 },
      title: "Show or hide the party, the supplies and the pack",
      on: { click: () => toggleSide(left, leftToggle) },
    },
    "Party ◂",
  );
  const left = h("aside", { class: "world-side world-left" }, leftToggle, leftBody);
  const rightBody = h("div", { class: "world-side-body" }, minimap.element, fightRight, logPanel);
  const rightToggle = h(
    "button",
    {
      class: "world-toggle",
      attrs: { type: "button", "aria-expanded": "true", "data-run": "toggle-right", tabindex: -1 },
      title: "Show or hide the map and the log",
      on: { click: () => toggleSide(right, rightToggle) },
    },
    "▸ Log",
  );
  const right = h("aside", { class: "world-side world-right" }, rightToggle, rightBody);

  const banner = h("div", { class: "world-banner", attrs: { "data-run-banner": "" } });
  const explorePause = h(
    "div",
    { class: "pause-banner", attrs: { hidden: true, "data-run-paused": "" } },
    h("b", null, "Paused"),
    h("span", { class: "pause-hint muted" }, "Space to resume"),
  );
  const overlays = h("div", { class: "world-overlays" });
  const offers = h("div", { class: "world-offers", attrs: { "data-run-offers": "" } });
  const hint = h("p", { class: "world-hint muted small" });
  const noticeLine = h("div", {
    class: "run-notice",
    attrs: { role: "status", "data-run-notice": "" },
  });
  const bottom = h("div", { class: "world-bottom" }, noticeLine, offers, hint);

  const element = h(
    "div",
    { class: "world-screen action-screen" },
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
        h("span", { class: "muted" }, `seed ${session.state.seed} · real time with pause`),
      ),
      where,
      clockLine,
      h(
        "div",
        { class: "speed-control", attrs: { role: "group", "aria-label": "Game speed" } },
        h("span", { class: "muted" }, "Speed"),
        speedButtons,
      ),
      pauseButton,
      h(
        "label",
        { class: "auto pause-spotted", title: "Pause by itself when monsters spot the party" },
        spottedBox,
        " Pause if spotted",
      ),
      fightControls,
      leaveButton,
    ),
    host,
    overlays,
    banner,
    explorePause,
    left,
    right,
    bottom,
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

  const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<LayoutMap> } })
    .keyboard;
  keyboard
    ?.getLayoutMap?.()
    .then((layout) => {
      walkKeys = walkKeysLabel(layout);
      renderHint();
    })
    .catch(() => undefined);

  function toggleSide(side: HTMLElement, button: HTMLElement): void {
    const closed = side.classList.toggle("is-closed");
    button.setAttribute("aria-expanded", String(!closed));
    button.blur();
  }

  // --- acting -------------------------------------------------------------------------

  function say(text: string): void {
    notice = { text, until: performance.now() + NOTICE_MS };
    renderNotice();
  }

  function send(command: RunCommand): void {
    const result = session.send(command);
    if (!result.ok) say(result.error);
  }

  function togglePause(): void {
    if (hud && link) hud.setPaused(!link.fight.paused);
    else setPaused(!paused);
  }

  function setPaused(on: boolean): void {
    paused = on;
    clock.carry = 0;
    held.clear();
    renderControls();
  }

  function setSpeed(speed: number): void {
    settings.speed = speed;
    saveActionSettings(storage, settings);
    hud?.setSpeed(speed);
    renderControls();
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

  function mountFight(): void {
    link = fightFromRun(session, { auto: options.auto, speed: settings.speed });
    if (!link) return;
    const fight = link.fight;
    hud = mountActionHud({
      content,
      renderer,
      fight,
      host,
      frame: element,
      settings,
      storage,
      onAuto: (auto) => options.onSettings({ auto }),
      hidden: () => hiddenUnits(session),
      figures: figureKeys(session.state),
      onUpdate: () => renderControls(),
    });
    const p = hud.parts;
    replace(fightLeft, p.leader, p.companions);
    replace(fightRight, p.enemies, p.log);
    replace(fightControls, p.autoLabel, p.autoPause, p.helpButton);
    replace(overlays, p.flash, p.ticker, p.pauseBanner, p.help);
    bottom.prepend(p.skillBar);
    element.classList.add("is-fighting");
    held.clear();
    click = undefined;
    if (spotted && settings.pauseWhenSpotted) fight.setPaused(true, `Paused: ${spotted}`);
    spotted = null;
    panelsDirty = true;
    renderHint();
    renderControls();
  }

  function unmountFight(): void {
    if (hud) {
      const bar = hud.parts.skillBar;
      hud.close();
      bar.remove();
    }
    hud = null;
    link = null;
    replace(fightLeft);
    replace(fightRight);
    replace(fightControls);
    replace(overlays);
    element.classList.remove("is-fighting");
    clock.carry = 0;
    before = session.state.party.map((m) => m.pos);
    panelsDirty = true;
    renderHint();
    renderControls();
  }

  // --- what the run says ----------------------------------------------------------------

  function onEvents(batch: readonly RunEvent[]): void {
    panelsDirty = true;
    for (const event of batch) {
      switch (event.type) {
        case "fightStarted":
          spotted = spottedText(content, session.state, event.spottedBy);
          showBanner(spotted);
          break;
        case "fightWon":
          showBanner("Victory!");
          break;
        case "escaped":
          showBanner("You got away.");
          break;
        case "runComplete":
          showBanner("The run is complete!");
          break;
        case "ambient": {
          // Mostly an animation; words only when another companion is close.
          world.interact(event.member, event.action, content.rules.run.explore.interactSeconds);
          const now = performance.now();
          const say = (member: number, text: string, from: number) => {
            bubbles = bubbles.filter((b) => b.member !== member);
            bubbles.push({ member, text, from, until: from + BUBBLE_MS });
          };
          if (event.say) say(event.member, event.say, now);
          if (event.reply) say(event.reply.member, event.reply.line, now + REPLY_DELAY_MS);
          break;
        }
        default:
          break;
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
      hud
        ? escapeHint(content)
        : `${walkKeys} to walk · click a place you have seen to walk there · mouse wheel to zoom · Space to pause`,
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

  function renderControls(): void {
    const fightPaused = link ? link.fight.paused : false;
    const isPaused = hud ? fightPaused : paused;
    setText(pauseButton, isPaused ? "Resume" : "Pause");
    explorePause.hidden = !(paused && !hud);
    element.classList.toggle("is-paused", isPaused);
    for (const button of speedButtons) {
      button.classList.toggle("is-on", Number(button.dataset.speed) === settings.speed);
    }
    const locked = packLocked(session.state);
    (leaveButton as HTMLButtonElement).disabled = locked !== null;
    leaveButton.title =
      locked ?? "Extract now: the pack is banked and the run ends. No penalty out of combat.";
  }

  function renderLog(): void {
    const log = session.log;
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
    renderControls();
    const minutes = Math.round(state.minutes);
    setText(clockLine, `Dungeon time ${clockText(state.minutes)}`);
    clockLine.title = `${count(minutes, "minute")} in the dungeon.`;
  }

  // --- input ------------------------------------------------------------------------------

  function typing(e: Event): boolean {
    const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function onKeyDown(e: KeyboardEvent): void {
    // In a fight the HUD owns the keyboard.
    if (hud || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (isPauseKey(e.code)) {
      if (!e.repeat) setPaused(!paused);
      e.preventDefault();
      return;
    }
    if (isWalkKey(e.code)) {
      held.add(e.code);
      click = undefined;
      e.preventDefault();
    }
  }
  function onKeyUp(e: KeyboardEvent): void {
    held.delete(e.code);
  }
  function onBlur(): void {
    held.clear();
  }
  function onPointerDown(e: PointerEvent): void {
    if (hud || e.button !== 0) return;
    const at = renderer.worldPointAt(e.clientX, e.clientY);
    const hex = pixelToHex(at.x, at.y, HEX_SIZE);
    const map = session.state.map;
    const why = clickRefusal(
      map,
      session.explored(),
      (h) => session.core.isWalkable(content, map, h),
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

  function exploreStep(input: RunInput, stepOptions?: { autoLeader?: boolean }): void {
    before = session.state.party.map((m) => m.pos);
    session.step(input, stepOptions);
  }

  /** Mounts or takes down the fight's HUD as the run says; true when the run ended. */
  function follow(): boolean {
    const state = session.state;
    if (hud && (!state.fight || !link?.inSync())) unmountFight();
    if (state.outcome !== null) {
      if (!ended) {
        ended = true;
        options.onEnd();
      }
      return true;
    }
    if (!hud && state.fight) mountFight();
    return false;
  }

  function leaderPoint(state: RunState, t: number): Point {
    const fight = state.fight;
    if (fight && link) {
      const id = link.fight.leaderId;
      const body = id ? link.fight.state.bodies[id] : undefined;
      if (body) return fightToPixels(body.pos, fight.centre);
    }
    const leader = state.party[0];
    return leader ? memberPoint(before[0], leader.pos, t) : { x: 0, y: 0 };
  }

  function draw(seconds: number): void {
    const state = session.state;
    if (!hud) renderer.setTimeScale(paused ? 0 : settings.speed);
    const t = paused || hud ? 1 : blend(clock, tickSeconds);
    camera = followCamera(camera, leaderPoint(state, t), seconds);
    renderer.setCamera({
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
      offset: state.fight ? hexToPixel(state.fight.centre, HEX_SIZE) : { x: 0, y: 0 },
    });
    const inFight = new Set<number>();
    if (state.fight) {
      for (const who of Object.values(state.fight.units))
        if ("member" in who) inFight.add(who.member);
    }
    const members = state.party.map((m, i) =>
      inFight.has(i) ? null : memberPoint(before[i], m.pos, t),
    );
    const now = performance.now();
    bubbles = bubbles.filter((b) => b.until > now);
    const shownBubbles: WorldBubble[] = [];
    for (const b of bubbles)
      if (b.from <= now) shownBubbles.push({ member: b.member, text: b.text });
    const visible = session.visible();
    world.draw({
      state,
      visible,
      lit: session.lit(),
      explored: session.explored(),
      members,
      bubbles: shownBubbles,
      goal: !state.fight && state.goal ? hexToPixel(state.goal, HEX_SIZE) : null,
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
    const seconds = Math.min(deltaMs, 250) / 1000;
    try {
      if (follow()) return;
      if (!hud && !paused) {
        const steps = tick(clock, seconds * settings.speed, tickSeconds);
        for (let i = 0; i < steps; i++) {
          exploreStep(exploreInput(held, click));
          click = undefined;
          if (session.state.fight || session.state.outcome !== null) break;
        }
        if (follow()) return;
      }
      draw(seconds);
    } catch (error) {
      console.error(error);
      say(`Something went wrong: ${error instanceof Error ? error.message : String(error)}`);
      setPaused(true);
    }
  });

  renderHint();
  renderPanels(session.state);

  return {
    get fight() {
      return link?.fight ?? null;
    },
    get paused() {
      return paused;
    },
    setPaused,
    send,
    step(n, input = {}, stepOptions) {
      for (let i = 0; i < n && session.state.outcome === null; i++) {
        exploreStep(input, stepOptions);
      }
      // The HUD catches up on the next frame (it is mounted again from the new state).
      panelsDirty = true;
      return session.state;
    },
    notice: () => noticeLine.textContent ?? "",
    hexPage: (hex) => renderer.worldPagePoint(hexToPixel(hex, HEX_SIZE)),
    close() {
      stopFrames();
      unsubscribe();
      if (hud) hud.close();
      hud = null;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      world.close();
      renderer.setCamera(null);
      element.remove();
    },
  };
}
