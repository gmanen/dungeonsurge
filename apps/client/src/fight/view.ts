/**
 * A fight on screen: the player's keys and pointer, what each event looks and
 * sounds like, and the pieces of the display. The screen it is on (a single
 * fight, a dungeon run) places the pieces, moves the camera, pauses, and
 * calls `frame`. It holds no rules.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { moveOf, type CombatEvent, type UnitId, type Vec } from "@dungeonsurge/core";
import { cuesFor } from "../audio/cues.ts";
import type { Mixer } from "../audio/mixer.ts";
import { h } from "../dom.ts";
import { unitLabels } from "../labels.ts";
import type { Point } from "../layout.ts";
import { screenToGround, toPixels, UNIT } from "../scene/iso.ts";
import { skillTooltip } from "../skillText.ts";
import { THEME } from "../theme.ts";
import type { Fight } from "./fight.ts";
import { DODGE_CODE, isWalkKey, skillSlotOf, walkDirection } from "./input.ts";
import { createFightOverlay, SLASH_MS, type Slash, type Speech } from "./overlay.ts";
import type { MemberCard } from "./cards.ts";
import type { FightRenderer, Placed } from "./renderer.ts";
import { drawSymbol, symbolOf } from "./symbols.ts";
import { doing } from "./words.ts";

export interface FightViewOptions {
  content: Content;
  renderer: FightRenderer;
  mixer: Mixer;
  /** The canvas's place: a click there strikes. */
  host: HTMLElement;
  fight: Fight;
  /** The builds of the characters, for their looks. */
  party: readonly CharacterBuild[];
  /** The party's cards on the screen, kept up to date here. */
  cards: ReadonlyMap<UnitId, MemberCard>;
  /** In a run: the figures the units had while exploring, and those out of sight. */
  figures?(): ReadonlyMap<UnitId, string>;
  hidden?(): ReadonlySet<UnitId>;
}

export interface FightView {
  readonly fight: Fight;
  readonly opening: HTMLElement;
  readonly bar: HTMLElement;
  /** Lights the edge of the screen when a payoff lands. */
  readonly flash: HTMLElement;
  /** Moves the clock on and draws. */
  frame(deltaMs: number): void;
  /** Where the player's character is drawn. */
  leaderPoint(): Point;
  /** How far a heavy blow has shaken the view. */
  jolt(): Point;
  /** Lets go of every key. */
  release(): void;
  close(): void;
}

/** How long a refusal stays on screen, and speech (fight seconds). */
const NOTICE_MS = 1600;
const SPEECH_SECONDS = 2.6;
/** From the start of a strike to the moment it lands, as a share of the movement. */
const SWING = 0.28;

export function createFightView(options: FightViewOptions): FightView {
  const { content, renderer, mixer, host, fight } = options;
  const { skills } = indexContent(content);
  const overlay = createFightOverlay(renderer);
  const units = Object.values(fight.state.units);
  const me = units.find((u) => u.role === "leader");
  if (!me) throw new Error("the fight has no player's character");
  const leaderId = me.id;

  let labels = new Map<UnitId, { name: string }>();
  let named = 0;
  /** Everybody has a name before they come in, so that names stay put when a wave does. */
  function nameEverybody(): void {
    const s = fight.state;
    const everybody = [
      ...Object.values(s.units),
      ...s.reserve.flatMap((w) => w.units.map((u) => u.unit)),
    ];
    if (everybody.length === named) return;
    named = everybody.length;
    labels = unitLabels(everybody);
  }
  const name = (id: UnitId): string => (id === leaderId ? "you" : (labels.get(id)?.name ?? id));

  const held = new Set<string>();
  let pointer: { x: number; y: number } | null = null;
  let attacking = false;
  let speech: Speech[] = [];
  let slashes: Slash[] = [];
  let notice = { text: "", until: 0 };
  let shake = 0;
  let positions = new Map<UnitId, Placed>();

  // --- elements
  const flash = h("div", { class: "payoff-flash" });
  const noticeLine = h("div", {
    class: "fight-notice",
    attrs: { role: "status", "data-notice": "" },
  });
  const opening = h("div", { class: "fight-opening", attrs: { hidden: true } });
  const slots = me.loadout.map((id, i) => {
    const move = moveOf(content, me, id);
    const sweep = h("span", { class: "cd-sweep" });
    const seconds = h("span", { class: "cd-seconds" });
    const element = h(
      "button",
      {
        class: "skill-slot",
        attrs: { type: "button", "data-skill": id, tabindex: -1 },
        title: [skills.get(id)?.description, ...skillTooltip(content, me, id)].join("\n"),
        on: { click: () => fight.press({ skill: id }) },
      },
      h(
        "span",
        { class: "slot-face" },
        drawSymbol(symbolOf(move)),
        sweep,
        seconds,
        h("kbd", null, String(i + 1)),
      ),
      h("span", { class: "slot-name" }, move.name),
    );
    return { id, element, sweep, seconds, cooldown: move.cooldown ?? 1 };
  });
  const dodgeSweep = h("span", { class: "cd-sweep" });
  const bar = h(
    "div",
    { class: "fight-bar" },
    noticeLine,
    h(
      "div",
      { class: "skill-slots" },
      slots.map((s) => s.element),
      h(
        "button",
        {
          class: "skill-slot dodge-slot",
          attrs: { type: "button", tabindex: -1 },
          on: { click: () => fight.press("dodge") },
        },
        h("span", { class: "slot-face" }, drawSymbol("dodge"), dodgeSweep, h("kbd", null, "Space")),
        h("span", { class: "slot-name" }, "Dodge"),
      ),
    ),
  );

  // --- input
  function release(): void {
    held.clear();
    attacking = false;
  }
  function aim(): Vec | null {
    if (!pointer) return null;
    const at = renderer.pointAt(pointer.x, pointer.y);
    return { x: at.x / UNIT, y: at.y / UNIT };
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || fight.over || fight.paused) return;
    const slot = skillSlotOf(e.code);
    if (isWalkKey(e.code)) held.add(e.code);
    else if (e.code === DODGE_CODE) {
      if (!e.repeat) fight.press("dodge");
    } else if (slot !== null) {
      const skill = me.loadout[slot];
      if (skill && !e.repeat) fight.press({ skill });
    } else return;
    e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onMove = (e: PointerEvent): void => {
    pointer = { x: e.clientX, y: e.clientY };
  };
  const onDown = (e: PointerEvent): void => {
    onMove(e);
    if (e.button === 0) attacking = true;
  };
  const onUp = (e: PointerEvent): void => {
    if (e.button === 0) attacking = false;
  };
  const onMenu = (e: Event): void => e.preventDefault();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", release);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  host.addEventListener("pointerdown", onDown);
  host.addEventListener("contextmenu", onMenu);

  // --- what happens, as it looks
  function place(): void {
    positions = new Map();
    for (const [id, body] of Object.entries(fight.state.bodies)) {
      const before = fight.previous.bodies[id]?.pos ?? body.pos;
      const between = (a: number, b: number) => a + (b - a) * fight.blend;
      const at = { x: between(before.x, body.pos.x), y: between(before.y, body.pos.y) };
      positions.set(id, { ...toPixels(at), angle: body.angle });
    }
  }

  function started(e: Extract<CombatEvent, { type: "moveStarted" }>): void {
    const unit = fight.state.units[e.unit];
    if (!unit) return;
    const move = moveOf(content, unit, e.move);
    // The player's blow shows from its first moment; the others are seen winding up.
    if (e.unit === leaderId)
      renderer.gesture(
        e.unit,
        move.brace ? "block" : move.power === 0 ? "cast" : "strike",
        Math.max(0.3, move.windup / SWING),
      );
    else if (move.brace) renderer.gesture(e.unit, "block");
  }

  function struck(e: Extract<CombatEvent, { type: "moveStruck" }>): void {
    const unit = fight.state.units[e.unit];
    const body = fight.state.bodies[e.unit];
    if (!unit || !body) return;
    const move = moveOf(content, unit, e.move);
    const { shape } = move;
    const friendly = unit.team === "players";
    const from = toPixels(body.pos);
    if (e.unit !== leaderId && !move.brace)
      renderer.gesture(e.unit, move.shot === "magic" || move.power === 0 ? "cast" : "strike");
    if (shape.type === "arc" && friendly)
      slashes.push({
        at: from,
        angle: body.angle,
        reach: shape.reach,
        degrees: shape.degrees,
        from: performance.now(),
        heavy: move.heavy === true,
      });
    if (move.shot && shape.type !== "spot") {
      const target = fight.state.bodies[e.hit[0] ?? ""]?.pos;
      const end =
        target ??
        (shape.type === "line"
          ? {
              x: body.pos.x + Math.cos(body.angle) * shape.length,
              y: body.pos.y + Math.sin(body.angle) * shape.length,
            }
          : null);
      if (end) renderer.shoot(from, toPixels(end), move.shot === "arrow");
    }
    const big = move.power >= content.combat.minds.bigBlow;
    if (big && (shape.type === "spot" || shape.type === "circle")) {
      const at = shape.type === "spot" && e.at ? toPixels(e.at) : from;
      renderer.blast(at, shape.radius * UNIT, friendly ? 0xff8a30 : 0xd9a066);
      shake = 1;
    } else if (move.heavy && e.hit.length > 0 && e.unit === leaderId) shake = Math.max(shake, 0.35);
    if (move.heavy && e.hit.includes(leaderId)) shake = Math.max(shake, 0.6);
  }

  function show(events: readonly CombatEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case "moveStarted":
          started(e);
          break;
        case "moveStruck":
          struck(e);
          break;
        case "dodged":
          renderer.gesture(e.unit, "dodge");
          break;
        case "evaded":
          renderer.say(e.unit, "Dodged", THEME.reaction);
          break;
        case "shielded":
          renderer.say(e.unit, "Shielded", THEME.reaction, 0.95);
          break;
        case "setBack":
          renderer.say(e.unit, "Set back", THEME.miss, 0.9);
          break;
        case "said":
          speech = speech.filter((x) => x.unit !== e.unit);
          speech.push({
            unit: e.unit,
            text: e.text,
            loud: e.kind === "release",
            until: fight.state.time + SPEECH_SECONDS,
          });
          break;
        case "waveArrived":
          renderer.say(leaderId, "More are coming!", THEME.down, 1.2);
          break;
        case "refused":
          notice = { text: e.reason, until: performance.now() + NOTICE_MS };
          break;
        case "paidOff":
          flash.classList.remove("is-on");
          void flash.offsetWidth;
          flash.classList.add("is-on");
          renderer.animate(e);
          break;
        case "damaged":
          // Bleeding shows on the health bar; a number each time would bury the blows.
          if (e.kind !== "pure") renderer.animate(e);
          break;
        case "healed":
        case "downed":
          renderer.animate(e);
          break;
        default:
      }
    }
    mixer.play(cuesFor(content, fight.state, events), (id) => {
      const box = host.getBoundingClientRect();
      const at = positions.get(id);
      return at ? ((renderer.pagePoint(at).x - box.left) / box.width) * 2 - 1 : 0;
    });
  }

  function setText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  function updateHud(): void {
    const s = fight.state;
    const body = s.bodies[leaderId];
    for (const [id, card] of options.cards) {
      const unit = s.units[id];
      if (!unit) continue;
      card.update({
        hp: unit.hp,
        maxHp: unit.maxHp,
        down: unit.downed,
        talking: mixer.speaking.has(id),
        doing: id === leaderId ? "" : doing(content, s, id, name),
      });
    }
    const turn = (share: number) => `${(Math.min(1, share) * 360).toFixed(0)}deg`;
    for (const slot of slots) {
      const left = Math.max(0, (body?.ready[slot.id] ?? 0) - s.time);
      slot.sweep.style.setProperty("--cd", turn(left / slot.cooldown));
      setText(slot.seconds, left > 0 ? String(Math.ceil(left)) : "");
      slot.element.classList.toggle("is-dim", left > 0);
      slot.element.classList.toggle("is-open", s.opening?.skill === slot.id);
    }
    const dodge = content.combat.player.dodge;
    const wait = Math.max(0, (body?.dodgeReadyAt ?? 0) - s.time);
    dodgeSweep.style.setProperty("--cd", turn(wait / (dodge.seconds + dodge.cooldown)));
    opening.hidden = s.opening === null;
    if (s.opening) {
      const { on, skill } = s.opening;
      const slot = slots.findIndex((x) => x.id === skill) + 1;
      const target = labels.get(on)?.name ?? "An enemy";
      setText(opening, `${target} is open: ${skills.get(skill)?.name} (${slot})`);
    }
    setText(noticeLine, performance.now() < notice.until ? notice.text : "");
  }

  function model(): void {
    renderer.setModel({
      content,
      combat: fight.state,
      party: options.party,
      ...(options.figures ? { figures: options.figures() } : {}),
      ...(options.hidden ? { hidden: options.hidden() } : {}),
    });
  }

  nameEverybody();
  model();
  place();
  renderer.setPositions(positions);
  updateHud();
  let shown = fight.state;

  return {
    fight,
    opening,
    bar,
    flash,
    frame(deltaMs) {
      const direction = walkDirection(held);
      const at = aim();
      const events = fight.advance(deltaMs / 1000, {
        ...(direction ? { move: screenToGround(direction) } : {}),
        ...(at ? { aim: at } : {}),
        attack: attacking,
      });
      if (shown !== fight.state) {
        shown = fight.state;
        nameEverybody();
        model();
      }
      place();
      renderer.setPositions(positions);
      if (events.length > 0) show(events);
      renderer.setTimeScale(fight.paused ? 0 : 1);
      const now = performance.now();
      slashes = slashes.filter((s) => now - s.from < SLASH_MS);
      speech = speech.filter((s) => s.until > fight.state.time);
      shake = Math.max(0, shake - deltaMs / 260);
      overlay.draw({
        content,
        state: fight.state,
        positions,
        speech,
        slashes,
        now,
        aim: at && toPixels(at),
      });
      updateHud();
    },
    leaderPoint: () => positions.get(leaderId) ?? { x: 0, y: 0 },
    jolt() {
      const now = performance.now();
      const far = shake * shake * 9;
      return { x: Math.sin(now / 17) * far, y: Math.cos(now / 13) * far };
    },
    release,
    close() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("contextmenu", onMenu);
      renderer.setModel(null);
    },
  };
}
