/** The fight screen: the 3D arena in the middle, the HTML HUD around it. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  currentUnit,
  hexEquals,
  hexKey,
  isBlocked,
  leaderFocus,
  unitAt,
  type CombatSetup,
  type CombatState,
  type Unit,
} from "@dungeonsurge/core";
import type { ComboMember } from "../comboText.ts";
import { skillName, terrainName } from "../describe.ts";
import { h, keyed, replace } from "../dom.ts";
import { canStillAct, nothingLeftToDo } from "../actions.ts";
import { computeHighlights, NO_HIGHLIGHTS } from "../highlights.ts";
import { ENTER, ESCAPE, shortcutOf, SPACE } from "../keys.ts";
import { hintFor, turnHeading } from "../hint.ts";
import { createActionBar } from "../hud/actionBar.ts";
import { createEndScreen } from "../hud/endScreen.ts";
import { createLogPanel } from "../hud/logPanel.ts";
import { createTurnOrder } from "../hud/turnOrder.ts";
import { FOCUS_NOTE, unitCard } from "../hud/unitCard.ts";
import { unitLabels, type UnitLabel } from "../labels.ts";
import { exploitableStatuses, playerCommands, unitPart } from "../rules.ts";
import { fleeTitle, turnFightSeconds } from "../run/text.ts";
import { randomSeed, type FightChoice } from "../setup/model.ts";
import { count } from "../text.ts";
import { SPEEDS } from "../timing.ts";
import { createFight, type Fight } from "./controller.ts";
import { monsterLooks, type ArenaRenderer } from "./renderer.ts";
import { inspectedUnit, type FightSnapshot } from "./state.ts";

export interface FightScreenOptions {
  content: Content;
  root: HTMLElement;
  renderer: ArenaRenderer;
  choice: FightChoice;
  auto: boolean;
  speed: number;
  /** The debug switch: the player commands the companions too. */
  controlCompanions: boolean;
  onBack(): void;
  /** Start the fight again with this seed. */
  onRestart(seed: number): void;
  /** Auto, speed or the debug switch changed: remembered for the next fight and the link. */
  onSettings(settings: { auto: boolean; speed: number; controlCompanions: boolean }): void;
  /** The fight laid out already (a dungeon run's room): wins over the encounter of `choice`. */
  setup?: CombatSetup;
  /**
   * A fight of a dungeon run. When given, the screen offers Flee (D16) and,
   * once the fight is over, Continue, in place of Restart and the way back to
   * the setup. Called once, with the last state and the fight's seconds
   * (rounds times `rules.action.secondsPerTurn`).
   */
  onFinish?(combat: CombatState, seconds: number, fled: boolean): void;
}

export interface FightScreen {
  fight: Fight;
  close(): void;
}

const NOTICE_MS = 4000;

/** Builds the screen and starts the fight. Throws when the fight cannot be set up. */
export function openFightScreen(options: FightScreenOptions): FightScreen {
  const { content, renderer, choice } = options;
  const fight = createFight(
    { content, animator: renderer },
    {
      choice,
      auto: options.auto,
      speed: options.speed,
      controlCompanions: options.controlCompanions,
      ...(options.setup ? { setup: options.setup } : {}),
    },
  );
  const onFinish = options.onFinish;
  let finished = false;
  /** Hands the fight back to the run, once: the rules' state, not the one being drawn. */
  function finish(fled: boolean): void {
    if (!onFinish || finished) return;
    finished = true;
    const state = fight.store.get().state;
    onFinish(state, turnFightSeconds(content, state), fled);
  }
  const encounter = indexContent(content).encounters.get(choice.encounter);

  // --- elements -------------------------------------------------------------

  const turnOrder = createTurnOrder(fight);
  const actionBar = createActionBar(content, fight);
  const logPanel = createLogPanel();
  const endScreen = createEndScreen({
    retry: () => options.onRestart(choice.seed),
    newSeed: () => options.onRestart(randomSeed()),
    back: options.onBack,
    ...(onFinish ? { continue: () => finish(false) } : {}),
  });

  const acting = h("section", { class: "panel acting" });
  const inspect = h("section", { class: "panel inspect" });
  const host = h("div", { class: "arena-host" });
  const hint = h("div", { class: "hint", attrs: { role: "status" } });

  const autoBox = h("input", {
    attrs: { type: "checkbox", id: "auto-toggle" },
    on: {
      change: () => {
        fight.setAuto(autoBox.checked);
        releaseAfterClick(autoBox);
      },
    },
  });
  const controlBox = h("input", {
    attrs: { type: "checkbox", id: "control-toggle" },
    on: {
      change: () => {
        fight.setControl(controlBox.checked);
        releaseAfterClick(controlBox);
      },
    },
  });
  const speedButtons = SPEEDS.map((speed) =>
    h(
      "button",
      {
        class: "speed",
        attrs: { type: "button", "data-speed": speed },
        title: `Play events at ${speed}× speed`,
        on: { click: () => fight.setSpeed(speed) },
      },
      speed === 0.5 ? "½×" : `${speed}×`,
    ),
  );

  const element = h(
    "div",
    { class: "fight-screen" },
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
        h("span", { class: "muted" }, `seed ${choice.seed}`),
      ),
      turnOrder.element,
      h(
        "div",
        { class: "fight-controls" },
        h(
          "label",
          { class: "auto", title: "Let the AI play your character too" },
          autoBox,
          " Auto",
        ),
        h(
          "label",
          {
            class: "auto debug",
            title:
              "Debug: give the companions their orders yourself, instead of the AI playing them on their rules",
          },
          controlBox,
          " Control companions",
        ),
        h(
          "span",
          { class: "speeds", attrs: { role: "group", "aria-label": "Speed" } },
          speedButtons,
        ),
        onFinish
          ? h(
              "button",
              {
                class: "flee",
                attrs: { type: "button", "data-action": "flee" },
                title: fleeTitle(content),
                on: {
                  click: () => {
                    if (fight.store.get().state.winner === null) finish(true);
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
    h("aside", { class: "side side-left" }, acting, logPanel.element),
    h("main", { class: "arena" }, host, endScreen.element),
    h("aside", { class: "side side-right" }, inspect),
    actionBar.element,
  );
  actionBar.element.prepend(hint);
  replace(options.root, element);
  renderer.mount(host);

  // --- rendering ------------------------------------------------------------

  let labels = new Map<string, UnitLabel>();
  let labelledUnits: unknown = null;
  let shownNotice: { id: number; until: number } | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const actingChanged = keyed();
  const inspectChanged = keyed();
  const hintChanged = keyed();
  const controlsChanged = keyed();

  function render(s: FightSnapshot): void {
    if (s.view.units !== labelledUnits) {
      labelledUnits = s.view.units;
      labels = unitLabels(Object.values(s.view.units));
    }
    const name = (id: string): string => labels.get(id)?.name ?? id;

    const unit = currentUnit(s.state);
    const interactive =
      !s.busy &&
      !s.auto &&
      s.state.winner === null &&
      unit !== null &&
      playerCommands(unit, s.controlCompanions);
    const highlights = interactive
      ? computeHighlights(content, s.state, s.mode, s.hoverHex)
      : NO_HIGHLIGHTS;
    const inspected = inspectedUnit(s);
    // The enemy the companions fall back on, and whose character it is the target of.
    const focus = leaderFocus(s.view)?.id ?? null;
    const leader = Object.values(s.view.units).find((u) => unitPart(u) === "leader");
    const leaderName = leader ? name(leader.id) : undefined;
    // The player's side as its combos are read (D28): the leader first, then the companions.
    // Whoever is down no longer sets anything up.
    const party: ComboMember[] = Object.values(s.view.units)
      .filter((u) => unitPart(u) !== "enemy" && !u.downed)
      .sort((a, b) => Number(unitPart(b) === "leader") - Number(unitPart(a) === "leader"))
      .map((u) => ({ name: name(u.id), spec: u }));
    const partyKey = party.map((member) => [member.name, member.spec.loadout]);
    /** The statuses on a unit that the player's loadout pays off on, with the skills' names. */
    const exploitable = (unit: Unit): Map<string, string[]> =>
      new Map(
        leader && !leader.downed
          ? [...exploitableStatuses(content, leader, unit)].map(
              ([status, ids]): [string, string[]] => [
                status,
                ids.map((id) => skillName(content, id)),
              ],
            )
          : [],
      );

    renderer.setModel({
      content,
      view: s.view,
      highlights,
      inspected,
      focus,
      hoverHex: s.hoverHex,
      speed: s.speed,
      party: s.choice.party,
    });
    const hover = s.hoverHex;
    const attacks =
      hover !== null &&
      (highlights.targets.some((t) => hexEquals(t, hover)) ||
        highlights.attackable.some((t) => hexEquals(t, hover)));
    const clickable =
      attacks ||
      (hover !== null &&
        (unitAt(s.view, hover) !== undefined ||
          (highlights.kind === "move" && highlights.reach.has(hexKey(hover)))));
    renderer.setCursor(attacks ? "crosshair" : clickable ? "pointer" : "default");

    turnOrder.update(s, labels, focus);
    const bar = actionBar.update(s, interactive, name);
    logPanel.update(s.log);
    endScreen.update(s.view, choice.seed, labels, !s.busy);

    // Who is acting, with what is left of the turn.
    const active = s.view.turn ? s.view.units[s.view.turn.unit] : undefined;
    const heading = turnHeading(active, s.controlCompanions);
    actingChanged(
      JSON.stringify([
        active,
        s.view.turn,
        active && name(active.id),
        heading,
        leaderName,
        s.controlCompanions,
        s.turnPoints,
        partyKey,
      ]),
      () => {
        replace(
          acting,
          h("h3", { attrs: { "data-turn": active ? unitPart(active) : "" } }, heading),
          active
            ? unitCard(content, active, labels.get(active.id) as UnitLabel, {
                turn: s.view.turn,
                turnPoints: s.turnPoints,
                name,
                leader: leaderName,
                focus: focus === active.id,
                controlCompanions: s.controlCompanions,
                exploitable: exploitable(active),
                party,
              })
            : h("p", { class: "muted" }, s.view.winner !== null ? "The fight is over." : "..."),
        );
      },
    );

    // The hovered or pinned unit, and the ground under the pointer.
    const target = inspected !== null ? s.view.units[inspected] : undefined;
    const ground = hover ? s.view.arena.terrain[hexKey(hover)] : undefined;
    const wall = hover !== null && isBlocked(s.view, hover);
    inspectChanged(
      JSON.stringify([
        target,
        target && name(target.id),
        ground,
        wall,
        s.selected === inspected,
        leaderName,
        focus === inspected,
        s.controlCompanions,
        partyKey,
      ]),
      () => {
        const terrain = ground ? indexContent(content).terrains.get(ground.terrain) : undefined;
        replace(
          inspect,
          h("h3", null, target && s.selected === target.id ? "Inspect (pinned)" : "Inspect"),
          target &&
            unitCard(content, target, labels.get(target.id) as UnitLabel, {
              name,
              leader: leaderName,
              focus: focus === target.id,
              controlCompanions: s.controlCompanions,
              exploitable: exploitable(target),
              party,
            }),
          ground &&
            h(
              "div",
              { class: "ground-note" },
              h("i", { class: "dot", style: { background: terrain?.color ?? "#999999" } }),
              h("b", null, terrainName(content, ground.terrain)),
              h("span", { class: "muted" }, ` ${count(ground.turnsLeft, "round")} left. `),
              terrain?.description ?? "",
              ground.moveCost !== undefined &&
                ground.moveCost !== 1 &&
                h("span", { class: "muted" }, ` Costs ${ground.moveCost} movement to enter.`),
            ),
          wall &&
            h(
              "div",
              { class: "ground-note" },
              h("b", null, "Wall"),
              " Blocks movement and line of sight.",
            ),
          !target &&
            !ground &&
            !wall &&
            h(
              "p",
              { class: "muted" },
              "Hover a unit or a hex to inspect it. Click a unit to pin it here.",
            ),
        );
      },
    );

    // The prompt, or the latest refusal for a few seconds.
    if (s.notice && s.notice.id !== shownNotice?.id) {
      shownNotice = { id: s.notice.id, until: Date.now() + NOTICE_MS };
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => render(fight.store.get()), NOTICE_MS + 20);
    }
    const notice =
      s.notice && shownNotice?.id === s.notice.id && Date.now() < shownNotice.until
        ? s.notice
        : null;
    const prompt = hintFor(content, {
      ...s,
      name,
      highlights,
      nothingLeft: interactive && nothingLeftToDo(bar),
      canAct: !interactive || canStillAct(bar),
    });
    hintChanged(JSON.stringify([notice, prompt]), () => {
      hint.className = `hint${notice ? ` is-${notice.kind}` : ""}`;
      hint.textContent = notice ? notice.text : prompt;
    });

    // The marker on the arena explains itself to a pointer resting on it.
    const onFocus =
      hover !== null && focus !== null && unitAt(s.view, hover)?.id === focus ? FOCUS_NOTE : "";
    if (host.title !== onFocus) host.title = onFocus;

    controlsChanged(JSON.stringify([s.auto, s.speed, s.controlCompanions]), () => {
      autoBox.checked = s.auto;
      controlBox.checked = s.controlCompanions;
      for (const button of speedButtons) {
        button.classList.toggle("is-active", Number(button.dataset.speed) === s.speed);
      }
      options.onSettings({
        auto: s.auto,
        speed: s.speed,
        controlCompanions: s.controlCompanions,
      });
    });
  }

  // --- input ----------------------------------------------------------------

  host.addEventListener("pointermove", (e) => fight.hover(renderer.hexAt(e.clientX, e.clientY)));
  host.addEventListener("pointerleave", () => fight.hover(null));
  host.addEventListener("click", (e) => {
    const hex = renderer.hexAt(e.clientX, e.clientY);
    if (hex) fight.click(hex);
  });
  host.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    fight.cancel();
  });

  /**
   * The button the player last pressed with the mouse or a finger, for as long
   * as it keeps the focus. (`:focus-visible` cannot tell: it starts to match
   * as soon as any key is pressed.)
   */
  let clicked: Element | null = null;
  /** What the pointer last went down on, until a key is pressed. */
  let pointed: EventTarget | null = null;
  function onPointerDown(e: PointerEvent): void {
    clicked = e.target instanceof Element ? e.target.closest("button") : null;
    pointed = e.target;
  }
  function onFocusOut(e: FocusEvent): void {
    if (e.target === clicked) clicked = null;
  }

  /**
   * True when Space and Enter belong to the focused button, not to the fight.
   * A button reached with Tab keeps them, and so does any button once the
   * fight is over. A button the player clicked keeps the focus too, but during
   * a fight the keys must go on working after a click: Space still ends the turn.
   */
  function buttonKeepsKey(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement) || target.tagName !== "BUTTON") return false;
    return target !== clicked || fight.store.get().state.winner !== null;
  }

  /**
   * A checkbox of the header ticked with the mouse gives the focus back: left
   * on the box, the next Space would untick it instead of ending the turn.
   * Ticked with the keyboard it keeps the focus, like a button reached with Tab.
   */
  function releaseAfterClick(box: HTMLInputElement): void {
    if (pointed instanceof Node && box.closest("label")?.contains(pointed)) box.blur();
  }

  function onKey(e: KeyboardEvent): void {
    pointed = null;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const shortcut = shortcutOf(e);
    if (shortcut === "") return;
    if ((shortcut === SPACE || shortcut === ENTER) && buttonKeepsKey(e.target)) return;
    if (shortcut === ESCAPE) {
      fight.cancel();
    } else if (shortcut === ENTER) {
      fight.confirm();
    } else if (e.repeat) {
      // A held key must not end turn after turn, but Space must not scroll the page either.
      if (shortcut !== SPACE) return;
    } else if (!actionBar.pressKey(shortcut)) {
      return;
    }
    e.preventDefault();
  }

  /** Some browsers click the focused button when Space is released: here Space ended the turn. */
  function onKeyUp(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || shortcutOf(e) !== SPACE) return;
    const onButton = e.target instanceof HTMLElement && e.target.tagName === "BUTTON";
    if (onButton && !buttonKeepsKey(e.target)) e.preventDefault();
  }
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("focusout", onFocusOut);

  const unsubscribe = fight.store.subscribe(render);
  render(fight.store.get());
  let closed = false;
  void renderer
    .prepare(choice.party, monsterLooks(Object.values(fight.store.get().view.units)))
    .then(() => {
      if (!closed) fight.start();
    });

  return {
    fight,
    close() {
      closed = true;
      unsubscribe();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("focusout", onFocusOut);
      clearTimeout(noticeTimer);
      fight.dispose();
      renderer.setModel(null);
      element.remove();
    },
  };
}
