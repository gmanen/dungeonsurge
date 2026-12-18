/**
 * The action fight screen (GDD 6.8, "Action combat (A/B prototype)"): the
 * same arena as turn-based combat, played in real time with pause, as in
 * Baldur's Gate or Pillars of Eternity. The screen gathers the keyboard and
 * the mouse into orders (the action queue) and an `ActionInput`, runs the
 * engine one fixed step at a time from the frame clock at the game speed,
 * and draws what comes back: who casts what, enemy areas with their
 * countdown, callouts. It holds no rules: the engine accepts or refuses, in
 * a sentence.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  hexToWorld,
  skillArea,
  turnView,
  worldToHex,
  type ActionEvent,
  type ActionInput,
  type CombatEvent,
  type CombatSetup,
  type CombatState,
  type Unit,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import { browserStorage } from "../setup/library.ts";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { blockedAt, NO_HIGHLIGHTS, type Highlights } from "../highlights.ts";
import { createEndScreen } from "../hud/endScreen.ts";
import { createLogPanel } from "../hud/logPanel.ts";
import { unitLabels, type UnitLabel } from "../labels.ts";
import type { Point } from "../layout.ts";
import { unitPart } from "../rules.ts";
import { fleeTitle } from "../run/text.ts";
import { randomSeed, type FightChoice } from "../setup/model.ts";
import { THEME } from "../theme.ts";
import { attackAt, enemyNearest, skillAt, skillTarget, unitPoint, type Aimed } from "./aim.ts";
import { autoPauseReason } from "./autopause.ts";
import { createChatter, noteCallout, noteEvents, shown } from "./chatter.ts";
import { startActionFight, type ActionFight } from "./fight.ts";
import { createLeaderPanel, createQueueView, createSkillBar, createUnitCards } from "./hud.ts";
import {
  CLEAR_QUEUE_CODE,
  controlsList,
  DODGE_CODE,
  HELP_CODE,
  isPauseKey,
  isWalkKey,
  skillSlotOf,
  towards,
  walkDirection,
  walkKeysLabel,
  type LayoutMap,
} from "./input.ts";
import { isDodge } from "./log.ts";
import { clockText, durationText } from "./meters.ts";
import { orderTarget, type OrderMode } from "./orders.ts";
import { createOverlay, type Ghost } from "./overlay.ts";
import {
  AUTO_PAUSE_LABELS,
  loadActionSettings,
  saveActionSettings,
  SPEEDS,
  speedText,
  type AutoPause,
} from "./settings.ts";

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
  /** The fight laid out already (a dungeon run's room): wins over the encounter of `choice`. */
  setup?: CombatSetup;
  /**
   * A fight of a dungeon run. When given, the screen offers Flee (D16) and,
   * once the fight is over, Continue, in place of Restart and the way back to
   * the setup. Called once, with the last state and the fight's seconds.
   */
  onFinish?(combat: CombatState, seconds: number, fled: boolean): void;
}

export interface ActionScreen {
  fight: ActionFight;
  /** What the notice line near the skill bar says now ("" when nothing). */
  notice(): string;
  /** The page point of a world point: for scripted mouse moves. */
  pagePoint(at: Vec): Point | null;
  close(): void;
}

/** How long a refusal stays near the skill bar. */
const NOTICE_MS = 2600;
const SQRT3 = Math.sqrt(3);
/** A left click this close to an enemy (in hexes) attacks it; farther, it walks there. */
const CLICK_REACH = 0.9;

export function openActionScreen(options: ActionScreenOptions): ActionScreen {
  const { content, renderer, choice } = options;
  const storage = browserStorage();
  const settings = loadActionSettings(storage);
  const fight = startActionFight(content, choice, {
    auto: options.auto,
    speed: settings.speed,
    ...(options.setup ? { setup: options.setup } : {}),
  });
  const onFinish = options.onFinish;
  let finished = false;
  /** Hands the fight back to the run, once. */
  function finish(fled: boolean): void {
    if (!onFinish || finished) return;
    finished = true;
    onFinish(fight.state.combat, fight.state.time, fled);
  }
  const encounter = indexContent(content).encounters.get(choice.encounter);
  const leaderAtStart = fight.leaderId ? fight.state.combat.units[fight.leaderId] : undefined;
  const team = leaderAtStart?.team ?? null;
  const labels: Map<string, UnitLabel> = unitLabels(Object.values(fight.state.combat.units));
  const name = (id: string): string => labels.get(id)?.name ?? id;
  fight.setAutoPause((seen) =>
    autoPauseReason(content, seen, settings.autoPause, fight.leaderId, name),
  );

  // --- input state ----------------------------------------------------------

  const held = new Set<string>();
  /** The pointer on the page, while it is over the arena. */
  let pointer: { x: number; y: number } | null = null;
  /** The skill key held down: its area is previewed at the pointer. */
  let preview: string | null = null;
  /**
   * A skill key pressed while paused: the order is given when it comes up,
   * aimed where the pointer is then (hold, look at the area, let go).
   */
  let armed: number | null = null;
  let notice: { text: string; until: number } | null = null;
  let shownRefusal = 0;
  let walkKeys = "ZQSD / WASD";
  const chatter = createChatter();
  let lastCallout = 0;
  let ghosts: Ghost[] = [];

  // --- elements -------------------------------------------------------------

  const leaderPanel = createLeaderPanel(content);
  const companions = createUnitCards(content, "Companions", "companion");
  const enemies = createUnitCards(content, "Enemies", "enemy");
  const logPanel = createLogPanel();
  const skillBar = createSkillBar(content, leaderAtStart, (slot, shift) => {
    if (slot === "attack") clickAttack(modeOf(shift));
    else useSlot(slot, modeOf(shift));
  });
  const queueView = createQueueView(content, () => clearOrders());
  skillBar.element.prepend(queueView.element);
  const endScreen = createEndScreen({
    retry: () => options.onRestart(choice.seed),
    newSeed: () => options.onRestart(randomSeed()),
    back: options.onBack,
    ...(onFinish ? { continue: () => finish(false) } : {}),
  });

  const host = h("div", { class: "arena-host" });
  const flash = h("div", { class: "payoff-flash" });
  const controls = h("dl", { class: "controls-list" });
  const help = h(
    "aside",
    { class: "action-help panel", attrs: { hidden: true, "data-help": "" } },
    h("h3", null, "Controls"),
    controls,
    h("p", { class: "muted" }, "H or ? shows and hides this list."),
  );
  const pauseReason = h("span", { class: "pause-reason" });
  const pauseBanner = h(
    "div",
    { class: "pause-banner", attrs: { hidden: true, "data-paused": "" } },
    h("b", null, "Paused"),
    pauseReason,
    h("span", { class: "pause-hint muted" }, "Space to resume · orders still work"),
  );
  const ticker = h("div", { class: "action-ticker", attrs: { "aria-live": "polite" } });
  const clock = h("span", { class: "action-clock", attrs: { "data-clock": "" } }, "0:00");
  const autoBox = h("input", {
    attrs: { type: "checkbox", id: "auto-toggle" },
    on: {
      change: () => {
        fight.setAuto(autoBox.checked);
        options.onSettings({ auto: autoBox.checked });
        autoBox.blur();
      },
    },
  });
  autoBox.checked = fight.auto;
  const pauseButton = h(
    "button",
    {
      attrs: { type: "button", "data-action": "pause", tabindex: -1 },
      title: "Pause (Space, P or Esc)",
      on: {
        click: () => {
          setPaused(!fight.paused);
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
  const speedControl = h(
    "div",
    { class: "speed-control", attrs: { role: "group", "aria-label": "Game speed" } },
    h("span", { class: "muted" }, "Speed"),
    speedButtons,
  );
  const autoPauseBoxes = (Object.keys(AUTO_PAUSE_LABELS) as Array<keyof AutoPause>).map((key) => {
    const box = h("input", {
      attrs: { type: "checkbox", "data-autopause": key },
      on: {
        change: () => {
          settings.autoPause[key] = box.checked;
          saveActionSettings(storage, settings);
          box.blur();
        },
      },
    });
    box.checked = settings.autoPause[key];
    return h("label", null, box, ` ${AUTO_PAUSE_LABELS[key]}`);
  });
  const autoPausePanel = h(
    "div",
    { class: "autopause-panel panel", attrs: { hidden: true } },
    h("b", null, "Pause by itself when"),
    autoPauseBoxes,
  );
  const autoPauseButton = h(
    "button",
    {
      attrs: { type: "button", "data-action": "autopause", tabindex: -1 },
      title: "When the fight pauses by itself",
      on: {
        click: () => {
          autoPausePanel.hidden = !autoPausePanel.hidden;
          autoPauseButton.blur();
        },
      },
    },
    "Auto-pause ▾",
  );
  const helpButton = h(
    "button",
    {
      attrs: { type: "button", "data-action": "help", tabindex: -1 },
      title: "Controls (H)",
      on: {
        click: () => {
          toggleHelp();
          helpButton.blur();
        },
      },
    },
    "?",
  );

  const element = h(
    "div",
    { class: "fight-screen action-screen" },
    h(
      "header",
      { class: "top-bar" },
      !onFinish &&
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
      h("div", { class: "action-top-mid" }, clock, speedControl),
      h(
        "div",
        { class: "fight-controls" },
        h(
          "label",
          { class: "auto", title: "Let the AI play your character too" },
          autoBox,
          " Autoplay",
        ),
        pauseButton,
        h("div", { class: "autopause-wrap" }, autoPauseButton, autoPausePanel),
        helpButton,
        onFinish
          ? h(
              "button",
              {
                class: "flee",
                attrs: { type: "button", "data-action": "flee", tabindex: -1 },
                title: fleeTitle(content),
                on: {
                  click: () => {
                    if (!fight.over) finish(true);
                  },
                },
              },
              "Flee",
            )
          : h(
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
    h("aside", { class: "side side-left" }, leaderPanel.element, companions.element),
    h("main", { class: "arena" }, host, flash, ticker, pauseBanner, help, endScreen.element),
    h("aside", { class: "side side-right" }, enemies.element, logPanel.element),
    skillBar.element,
  );
  replace(options.root, element);
  renderer.mount(host);
  const overlay = createOverlay(renderer.layers);

  function renderControls(): void {
    replace(
      controls,
      controlsList(walkKeys).map(([key, what]) => [h("dt", null, key), h("dd", null, what)]),
    );
  }
  renderControls();
  // The walking keys as printed on this keyboard, where the browser says.
  const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<LayoutMap> } })
    .keyboard;
  keyboard
    ?.getLayoutMap?.()
    .then((layout) => {
      walkKeys = walkKeysLabel(layout);
      renderControls();
    })
    .catch(() => undefined);

  // --- reading the arena ------------------------------------------------------

  const leader = (): Unit | undefined =>
    fight.leaderId ? fight.state.combat.units[fight.leaderId] : undefined;
  const scale = (): number => renderer.hexSize() * SQRT3;

  /** The pointer in world units, or null off the arena. */
  function aim(): Vec | null {
    if (!pointer) return null;
    const at = renderer.pointAt(pointer.x, pointer.y);
    if (!at) return null;
    const s = scale();
    return { x: at.x / s, y: at.y / s };
  }

  function leaderPos(): Vec | null {
    const unit = leader();
    return unit ? (fight.state.bodies[unit.id]?.pos ?? hexToWorld(unit.position)) : null;
  }

  function gather(): ActionInput {
    const input: ActionInput = {};
    // On Autoplay the AI walks and aims for the player's character.
    if (fight.auto) return input;
    const move = walkDirection(held);
    if (move) input.move = move;
    const at = aim();
    if (at) input.aim = at;
    return input;
  }

  // --- acting -----------------------------------------------------------------

  function say(text: string): void {
    notice = { text, until: performance.now() + NOTICE_MS };
    updateNotice();
  }

  /** Shift, or a pause, adds an order to the queue; otherwise it replaces it. */
  function modeOf(shift: boolean): OrderMode {
    return shift || fight.paused ? "append" : "replace";
  }

  function send(aimed: Aimed, mode: OrderMode): void {
    if ("error" in aimed) {
      say(aimed.error);
      return;
    }
    const error = fight.order(aimed.act, mode);
    if (error) say(error);
  }

  /** Not when over, nor when the AI plays the character. Paused is fine: orders wait. */
  function canAct(): boolean {
    if (fight.over) return false;
    if (fight.auto) {
      say("Autoplay is on: the AI plays your character. Untick it to play.");
      return false;
    }
    const unit = leader();
    if (!unit || unit.downed) {
      say("Your character is down.");
      return false;
    }
    return true;
  }

  function clickAttack(mode: OrderMode): void {
    const at = aim() ?? leaderPos();
    if (!canAct() || !at || !fight.leaderId) return;
    send(attackAt(fight.state, fight.leaderId, at), mode);
  }

  /** A click on the arena: the enemy under the pointer is attacked; open ground is walked to. */
  function clickArena(mode: OrderMode): void {
    const at = aim();
    if (!canAct() || !at || !fight.leaderId) return;
    const enemy = enemyNearest(fight.state, fight.leaderId, at);
    if (enemy && Math.hypot(...diff(unitPoint(fight.state, enemy), at)) <= CLICK_REACH) {
      send({ act: { type: "attack", target: enemy.id } }, mode);
    } else {
      walkTo(mode);
    }
  }

  function diff(a: Vec, b: Vec): [number, number] {
    return [a.x - b.x, a.y - b.y];
  }

  function walkTo(mode: OrderMode): void {
    const at = aim();
    if (!canAct() || !at) return;
    fight.setWalkTo(at, mode);
  }

  function useSlot(slot: number, mode: OrderMode): void {
    const unit = leader();
    if (!canAct() || !unit || !fight.leaderId) return;
    const skill = unit.loadout[slot];
    if (!skill) {
      say(`Key ${slot + 1} has no skill: your loadout holds ${unit.loadout.length}.`);
      return;
    }
    const at = aim() ?? leaderPos();
    if (!at) return;
    send(skillAt(content, fight.state, fight.leaderId, skill, at), mode);
  }

  function dodge(mode: OrderMode): void {
    if (!canAct()) return;
    const from = leaderPos();
    const at = aim();
    const direction = walkDirection(held) ?? (from && at ? towards(from, at) : null);
    send({ act: direction ? { type: "dodge", direction } : { type: "dodge" } }, mode);
  }

  function clearOrders(): void {
    fight.clearOrders();
    say("The queue is cleared.");
  }

  function setPaused(on: boolean): void {
    if (fight.over) return;
    fight.setPaused(on);
    held.clear();
  }

  function setSpeed(speed: number): void {
    fight.setSpeed(speed);
    settings.speed = speed;
    saveActionSettings(storage, settings);
  }

  function toggleHelp(): void {
    help.hidden = !help.hidden;
  }

  // --- keyboard and mouse ------------------------------------------------------

  function typing(e: Event): boolean {
    const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    const code = e.code;
    if (isPauseKey(code)) {
      // Space would also click a focused button: the fight owns it, unless the fight is over.
      if (fight.over) return;
      if (!e.repeat) setPaused(!fight.paused);
      e.preventDefault();
      return;
    }
    if (code === HELP_CODE || e.key === "?") {
      if (!e.repeat) toggleHelp();
      e.preventDefault();
      return;
    }
    if (code === CLEAR_QUEUE_CODE) {
      if (!e.repeat) clearOrders();
      e.preventDefault();
      return;
    }
    if (isWalkKey(code)) {
      held.add(code);
      // The keys take over from a walk order.
      if (fight.walkTo) fight.setWalkTo(null, "append");
      e.preventDefault();
      return;
    }
    if (code === DODGE_CODE) {
      if (fight.over) return;
      if (!e.repeat) dodge(modeOf(e.shiftKey));
      e.preventDefault();
      return;
    }
    const slot = skillSlotOf(code);
    if (slot !== null) {
      e.preventDefault();
      preview = leader()?.loadout[slot] ?? null;
      if (e.repeat) return;
      if (fight.paused) armed = slot;
      else useSlot(slot, modeOf(e.shiftKey));
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    held.delete(e.code);
    const slot = skillSlotOf(e.code);
    if (slot === null) return;
    if (leader()?.loadout[slot] === preview) preview = null;
    if (armed === slot) {
      armed = null;
      if (!typing(e)) useSlot(slot, modeOf(e.shiftKey));
    }
  }

  /** Keys released while the page had no focus never come up: let go of everything. */
  function onBlur(): void {
    held.clear();
    preview = null;
    armed = null;
  }

  host.addEventListener("pointermove", (e) => {
    pointer = { x: e.clientX, y: e.clientY };
  });
  host.addEventListener("pointerleave", () => {
    pointer = null;
  });
  host.addEventListener("pointerdown", (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (e.button === 0) clickArena(modeOf(e.shiftKey));
    else if (e.button === 2) walkTo(modeOf(e.shiftKey));
  });
  host.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  // --- drawing ------------------------------------------------------------------

  /** Units drawn between their last two positions, in arena pixels. */
  function positions(): Map<UnitId, Point> {
    const s = scale();
    const t = fight.blend;
    const out = new Map<UnitId, Point>();
    for (const [id, body] of Object.entries(fight.state.bodies)) {
      const before = fight.previous.bodies[id]?.pos ?? body.pos;
      // A jump (a push, a dash) is drawn where it ends, not slid through walls.
      const jump = Math.hypot(body.pos.x - before.x, body.pos.y - before.y) > 1.5;
      const x = jump ? body.pos.x : before.x + (body.pos.x - before.x) * t;
      const y = jump ? body.pos.y : before.y + (body.pos.y - before.y) * t;
      out.set(id, { x: x * s, y: y * s });
    }
    return out;
  }

  function highlights(): Highlights {
    const unit = leader();
    const at = aim();
    if (!unit || unit.downed || !at || !fight.leaderId) return NO_HIGHLIGHTS;
    if (!preview) {
      // The enemy a click would attack, when a wall stands between: show the wall.
      const enemy = enemyNearest(fight.state, fight.leaderId, at);
      const blocked = enemy
        ? blockedAt(fight.state.combat, unit.position, enemy.position, unit.attack.range)
        : null;
      return blocked ? { ...NO_HIGHLIGHTS, blocked } : NO_HIGHLIGHTS;
    }
    const targeting = indexContent(content).skills.get(preview)?.targeting;
    const target = skillTarget(content, fight.state, unit, preview, at);
    if (!targeting || !target) return NO_HIGHLIGHTS;
    const view = turnView(content, fight.state, unit.id, { actionPoints: "turn" });
    const blocked =
      targeting.target === "self"
        ? null
        : blockedAt(fight.state.combat, unit.position, target, targeting.range);
    return {
      ...NO_HIGHLIGHTS,
      kind: "skill",
      aim: targeting.target,
      focus: blocked ? null : target,
      area: blocked ? [] : skillArea(content, view, preview, target),
      blocked,
    };
  }

  /** The queue's orders as ghosts: the hexes each would hit where it would land now. */
  function queueGhosts(): Ghost[] {
    const unit = leader();
    if (!unit || unit.downed || fight.orders.length === 0) return [];
    const view = turnView(content, fight.state, unit.id, { actionPoints: "turn" });
    const out: Ghost[] = [];
    fight.orders.forEach((order, i) => {
      const target = orderTarget(fight.state, order);
      if (!target) return;
      const hexes =
        order.act.type === "skill"
          ? skillArea(content, view, order.act.skill, target.hex)
          : [target.hex];
      out.push({ hexes: hexes.length > 0 ? hexes : [target.hex], number: i + 1 });
    });
    return out;
  }

  function updateNotice(): void {
    const refusal = fight.refusal;
    if (refusal && refusal.id !== shownRefusal) {
      shownRefusal = refusal.id;
      notice = { text: refusal.text, until: performance.now() + NOTICE_MS };
    }
    const text = notice && performance.now() < notice.until ? notice.text : "";
    if (skillBar.notice.textContent !== text) skillBar.notice.textContent = text;
  }

  function updateTicker(lines: ReturnType<typeof shown>["ticker"]): void {
    const key = lines.map((line) => line.id).join(",");
    if (ticker.dataset.key === key) return;
    ticker.dataset.key = key;
    replace(
      ticker,
      lines.map((line) =>
        h(
          "div",
          { class: `ticker-line side-${line.side}${line.speech ? " is-speech" : ""}` },
          line.text,
        ),
      ),
    );
  }

  /** The HUD and the arena model: after each step, not every frame. */
  function updateHud(): void {
    const state = fight.state;
    const units = Object.values(state.combat.units);
    const unit = leader();
    renderer.setModel({
      content,
      view: state.combat,
      highlights: highlights(),
      inspected: null,
      focus: null,
      hoverHex: aim() ? worldToHex(aim() as Vec) : null,
      speed: 1,
      statusLetters: true,
    });
    leaderPanel.update(state, unit, name);
    skillBar.update({ state, leader: unit, aim: aim() });
    companions.update(
      state,
      fight.previous,
      units.filter((u) => unitPart(u) === "companion"),
      labels,
      name,
    );
    enemies.update(
      state,
      fight.previous,
      units.filter((u) => unitPart(u) === "enemy"),
      labels,
      name,
    );
    logPanel.update(fight.log);
    clock.textContent = clockText(state.time);
    endScreen.update(state.combat, choice.seed, labels, fight.over, durationText(state.time));
    const paused = fight.paused && !fight.over;
    pauseBanner.hidden = !paused;
    pauseReason.textContent = fight.pauseReason ? fight.pauseReason.replace(/^Paused: /, "") : "";
    pauseBanner.classList.toggle("is-auto", fight.pauseReason !== null);
    pauseButton.textContent = fight.paused ? "Resume" : "Pause";
    element.classList.toggle("is-paused", paused);
    for (const button of speedButtons) {
      button.classList.toggle("is-on", Number(button.dataset.speed) === fight.speed);
    }
    queueView.update(fight.orders, fight.walkTo !== null, fight.paused);
    ghosts = queueGhosts();
    if (autoBox.checked !== fight.auto) autoBox.checked = fight.auto;
    updateNotice();
  }

  /** Floating numbers and flashes for what just happened. */
  function show(events: readonly ActionEvent[]): void {
    const before = fight.previous.combat;
    const after = fight.state.combat;
    for (const event of events) {
      switch (event.type) {
        case "moved":
        case "pushed":
        case "turnStarted":
        case "turnEnded":
        case "roundStarted":
        case "castStarted":
        case "dodged":
        case "refused":
          break;
        case "whiffed": {
          const target = event.cast.targetUnit ?? event.unit;
          renderer.say(target, isDodge(event.reason) ? "Dodged" : "Miss", THEME.miss, 1);
          break;
        }
        case "castCancelled":
          renderer.say(event.unit, "interrupted", THEME.miss, 0.85);
          break;
        case "paidOff":
          // Combos are the heart of the game (D28): the whole arena says so.
          flash.classList.remove("is-on");
          void flash.offsetWidth;
          flash.classList.add("is-on");
          renderer.animate(event, before, after, 650);
          break;
        default:
          renderer.animate(event as CombatEvent, before, after, 420);
      }
    }
  }

  const chatterContext = () => ({
    content,
    team,
    teamOf: (id: UnitId) => fight.state.combat.units[id]?.team,
    name,
    time: fight.state.time,
  });

  let dirty = true;
  const stopFrames = renderer.onFrame((deltaMs) => {
    const events = fight.advance(Math.min(deltaMs, 250) / 1000, gather);
    if (events.length > 0) show(events);
    if (dirty) {
      dirty = false;
      updateHud();
    }
    const pos = positions();
    renderer.setPositions(pos);
    const at = aim();
    const s = scale();
    const unit = leader();
    const target =
      at && fight.leaderId && unit && !unit.downed
        ? (enemyNearest(fight.state, fight.leaderId, at)?.id ?? null)
        : null;
    const now = shown(chatter, fight.state.time);
    updateTicker(now.ticker);
    overlay.draw({
      content,
      state: fight.state,
      team,
      positions: pos,
      size: renderer.hexSize(),
      target,
      aimFrom: unit && !unit.downed ? (pos.get(unit.id) ?? null) : null,
      aimTo: at ? { x: at.x * s, y: at.y * s } : null,
      banners: now.banners,
      bubbles: now.bubbles,
      ghosts,
      walkTo: fight.walkTo ? { x: fight.walkTo.x * s, y: fight.walkTo.y * s } : null,
      now: performance.now(),
    });
    updateNotice();
  });
  // Every step, from the frame clock or from a script: who casts what, who says what.
  const unsubscribe = fight.subscribe((batch) => {
    dirty = true;
    if (batch.length > 0) noteEvents(chatter, batch, chatterContext());
    for (const said of fight.callouts) {
      if (said.id <= lastCallout) continue;
      lastCallout = said.id;
      noteCallout(chatter, said, chatterContext());
    }
  });
  // The pointer moving or a key held changes the preview and the payoff marks.
  host.addEventListener("pointermove", () => {
    dirty = true;
  });
  window.addEventListener("keydown", markDirty);
  window.addEventListener("keyup", markDirty);
  function markDirty(): void {
    dirty = true;
  }

  return {
    fight,
    notice: () => skillBar.notice.textContent ?? "",
    pagePoint(at) {
      const s = scale();
      return renderer.pagePoint({ x: at.x * s, y: at.y * s });
    },
    close() {
      stopFrames();
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", markDirty);
      window.removeEventListener("keyup", markDirty);
      overlay.clear();
      renderer.setPositions(null);
      renderer.setModel(null);
      element.remove();
    },
  };
}
