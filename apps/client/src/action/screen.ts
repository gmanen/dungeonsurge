/**
 * The action fight screen (GDD 6.8, "Action combat (A/B prototype)"): the
 * same arena as turn-based combat, played in real time. The screen gathers
 * the keyboard and the mouse into an `ActionInput`, runs the engine one
 * fixed step at a time from the frame clock, and draws what comes back. It
 * holds no rules: the engine accepts or refuses, in a sentence.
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
  type Unit,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { h, replace } from "../dom.ts";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { NO_HIGHLIGHTS, type Highlights } from "../highlights.ts";
import { createEndScreen } from "../hud/endScreen.ts";
import { createLogPanel } from "../hud/logPanel.ts";
import { unitLabels, type UnitLabel } from "../labels.ts";
import type { Point } from "../layout.ts";
import { unitPart } from "../rules.ts";
import { randomSeed, type FightChoice } from "../setup/model.ts";
import { THEME } from "../theme.ts";
import { attackAt, enemyNearest, skillAt, skillTarget, type Aimed } from "./aim.ts";
import { startActionFight, type ActionFight } from "./fight.ts";
import { createLeaderPanel, createSkillBar, createUnitCards } from "./hud.ts";
import {
  controlsList,
  DODGE_CODE,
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
import { createOverlay } from "./overlay.ts";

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

/** How long a refusal stays near the skill bar. */
const NOTICE_MS = 2600;
const SQRT3 = Math.sqrt(3);

export function openActionScreen(options: ActionScreenOptions): ActionScreen {
  const { content, renderer, choice } = options;
  const fight = startActionFight(content, choice, { auto: options.auto });
  const encounter = indexContent(content).encounters.get(choice.encounter);
  const leaderAtStart = fight.leaderId ? fight.state.combat.units[fight.leaderId] : undefined;
  const team = leaderAtStart?.team ?? null;
  const labels: Map<string, UnitLabel> = unitLabels(Object.values(fight.state.combat.units));
  const name = (id: string): string => labels.get(id)?.name ?? id;

  // --- input state ----------------------------------------------------------

  const held = new Set<string>();
  /** The pointer on the page, while it is over the arena. */
  let pointer: { x: number; y: number } | null = null;
  /** The skill key held down: its area is previewed at the pointer. */
  let preview: string | null = null;
  let notice: { text: string; until: number } | null = null;
  let shownRefusal = 0;
  let walkKeys = "ZQSD / WASD";

  // --- elements -------------------------------------------------------------

  const leaderPanel = createLeaderPanel(content);
  const companions = createUnitCards(content, "Companions", "companion");
  const enemies = createUnitCards(content, "Enemies", "enemy");
  const logPanel = createLogPanel();
  const skillBar = createSkillBar(content, leaderAtStart, (slot) => {
    if (slot === "attack") clickAttack();
    else useSlot(slot);
  });
  const endScreen = createEndScreen({
    retry: () => options.onRestart(choice.seed),
    newSeed: () => options.onRestart(randomSeed()),
    back: options.onBack,
  });

  const host = h("div", { class: "arena-host" });
  const flash = h("div", { class: "payoff-flash" });
  const controls = h("dl", { class: "controls-list" });
  const resume = h(
    "button",
    {
      class: "primary",
      attrs: { type: "button", "data-action": "resume" },
      on: { click: () => setPaused(false) },
    },
    "Resume",
  );
  const pauseOverlay = h(
    "div",
    { class: "pause-overlay", attrs: { hidden: true } },
    h("div", { class: "pause-card" }, h("h2", null, "Paused"), controls, resume),
  );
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
      attrs: { type: "button", "data-action": "pause" },
      title: "Pause (P or Esc)",
      on: {
        click: () => {
          setPaused(!fight.paused);
          pauseButton.blur();
        },
      },
    },
    "Pause",
  );

  const element = h(
    "div",
    { class: "fight-screen action-screen" },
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
        h("span", { class: "muted" }, `seed ${choice.seed} · action (real time)`),
      ),
      h("div", { class: "action-top-mid" }, clock),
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
    h("aside", { class: "side side-left" }, leaderPanel.element, companions.element),
    h("main", { class: "arena" }, host, flash, pauseOverlay, endScreen.element),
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

  function send(aimed: Aimed): void {
    if ("error" in aimed) say(aimed.error);
    else fight.queue(aimed.act);
  }

  /** Not while paused or over, and not when the AI plays the character. */
  function canAct(): boolean {
    if (fight.over) return false;
    if (fight.paused) {
      say("The fight is paused: press P or Esc to resume.");
      return false;
    }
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

  function clickAttack(): void {
    const at = aim() ?? leaderPos();
    if (!canAct() || !at || !fight.leaderId) return;
    send(attackAt(fight.state, fight.leaderId, at));
  }

  function useSlot(slot: number): void {
    const unit = leader();
    if (!canAct() || !unit || !fight.leaderId) return;
    const skill = unit.loadout[slot];
    if (!skill) {
      say(`Key ${slot + 1} has no skill: your loadout holds ${unit.loadout.length}.`);
      return;
    }
    const at = aim() ?? leaderPos();
    if (!at) return;
    send(skillAt(content, fight.state, fight.leaderId, skill, at));
  }

  function dodge(): void {
    if (!canAct()) return;
    const from = leaderPos();
    const at = aim();
    const direction = walkDirection(held) ?? (from && at ? towards(from, at) : null);
    fight.queue(direction ? { type: "dodge", direction } : { type: "dodge" });
  }

  function setPaused(on: boolean): void {
    if (fight.over) return;
    fight.setPaused(on);
    held.clear();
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
      if (!e.repeat) setPaused(!fight.paused);
      e.preventDefault();
      return;
    }
    if (isWalkKey(code)) {
      if (!fight.paused) held.add(code);
      e.preventDefault();
      return;
    }
    if (code === DODGE_CODE) {
      // Space would also click a focused button: the fight owns it, unless the fight is over.
      if (fight.over) return;
      if (!e.repeat) dodge();
      e.preventDefault();
      return;
    }
    const slot = skillSlotOf(code);
    if (slot !== null) {
      e.preventDefault();
      preview = leader()?.loadout[slot] ?? null;
      if (!e.repeat) useSlot(slot);
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    held.delete(e.code);
    const slot = skillSlotOf(e.code);
    if (slot !== null && leader()?.loadout[slot] === preview) preview = null;
  }

  /** Keys released while the page had no focus never come up: let go of everything. */
  function onBlur(): void {
    held.clear();
    preview = null;
  }

  host.addEventListener("pointermove", (e) => {
    pointer = { x: e.clientX, y: e.clientY };
  });
  host.addEventListener("pointerleave", () => {
    pointer = null;
  });
  host.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointer = { x: e.clientX, y: e.clientY };
    clickAttack();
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
    if (!preview || !unit || unit.downed || !at) return NO_HIGHLIGHTS;
    const targeting = indexContent(content).skills.get(preview)?.targeting;
    const target = skillTarget(content, fight.state, unit, preview, at);
    if (!targeting || !target) return NO_HIGHLIGHTS;
    const view = turnView(content, fight.state, unit.id, { actionPoints: "turn" });
    return {
      ...NO_HIGHLIGHTS,
      kind: "skill",
      aim: targeting.target,
      focus: target,
      area: skillArea(content, view, preview, target),
    };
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
    pauseOverlay.hidden = !fight.paused || fight.over;
    pauseButton.textContent = fight.paused ? "Resume" : "Pause";
    element.classList.toggle("is-paused", fight.paused);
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
    overlay.draw({
      content,
      state: fight.state,
      team,
      positions: pos,
      size: renderer.hexSize(),
      target,
      aimFrom: unit && !unit.downed ? (pos.get(unit.id) ?? null) : null,
      aimTo: at ? { x: at.x * s, y: at.y * s } : null,
    });
    updateNotice();
  });
  const unsubscribe = fight.subscribe(() => {
    dirty = true;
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
