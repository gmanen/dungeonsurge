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
import { createFightOverlay, type Speech } from "./overlay.ts";
import { createShouts, late } from "./shout.ts";
import type { FightRenderer, Placed, StruckWith } from "./renderer.ts";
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
  /** In a run: the figures the units had while exploring, and those out of sight. */
  figures?(): ReadonlyMap<UnitId, string>;
  hidden?(): ReadonlySet<UnitId>;
}

export interface FightView {
  readonly fight: Fight;
  readonly party: HTMLElement;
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
/** Seconds a blow is seen before its numbers rise: a large burst, and any other. */
const AREA_WAIT = 0.25;
const BLOW_WAIT = 0.12;

export function createFightView(options: FightViewOptions): FightView {
  const { content, renderer, mixer, host, fight } = options;
  const { skills, looks, statuses } = indexContent(content);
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
  const shouts = createShouts(content);
  /** Each one's last blow: how long its numbers wait, and what it was. */
  const blows = new Map<UnitId, StruckWith & { wait: number }>();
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
  const cards = units
    .filter((u) => u.team === "players")
    .map((unit) => {
      const fill = h("i");
      const what = h("span", { class: "fight-doing muted" });
      const element = h(
        "div",
        { class: `fight-card${unit.id === leaderId ? " is-leader" : ""}` },
        h("b", null, unit.name),
        h("div", { class: "fight-hp" }, fill),
        what,
      );
      return { id: unit.id, element, fill, what };
    });
  const party = h(
    "div",
    { class: "fight-party" },
    cards.map((c) => c.element),
  );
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
      sweep,
      h("kbd", null, String(i + 1)),
      h("span", { class: "slot-name" }, move.name),
      seconds,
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
        "div",
        { class: "skill-slot dodge-slot" },
        dodgeSweep,
        h("kbd", null, "Space"),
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

  const shapeOf = (look: string | undefined) => looks.get(look ?? "")?.shape;
  /** Whoever has this status takes less damage. */
  const isGuard = (id: string): boolean =>
    statuses.get(id)?.rules?.some((r) => r.type === "damageTaken" && r.perPotency < 0) ?? false;
  /** Did `from` strike `on` in this very step? */
  const hitNow = (events: readonly CombatEvent[], from: UnitId | undefined, on: UnitId) =>
    events.some((e) => e.type === "moveStruck" && e.unit === from && e.hit.includes(on));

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
    const quiet = e.unit !== leaderId;
    const style = { look: move.look, heavy: move.heavy === true, quiet, rough: !friendly };
    // Blows alone: magic has its own way of landing.
    const blunt = !move.shot && !move.magic && move.power > 0;
    if (shapeOf(move.look) === "bite") for (const id of e.hit) renderer.bite(id, style);
    else {
      if (shape.type === "arc" && (friendly || blunt))
        renderer.sweep({ ...from, angle: body.angle }, shape.reach * UNIT, shape.degrees, style);
      if (blunt) for (const id of e.hit) renderer.star(id, style);
    }
    if (move.side === "allies") {
      // What steadies the arm rather than the body (a war cry) has no light of its own.
      const guards = move.applies?.some((a) => isGuard(a.status)) ?? false;
      if (shapeOf(move.look) !== "sweep")
        for (const id of e.hit) renderer.aid(id, move.look, quiet, guards);
    }
    let flight = 0;
    // Magic along a line that nothing carries is there at once.
    const beam = !move.shot && move.magic === true && shape.type === "line" && move.power > 0;
    if ((move.shot || beam) && shape.type !== "spot") {
      const hit = beam ? undefined : e.hit[0];
      const target = fight.state.bodies[hit ?? ""]?.pos;
      const end =
        target ??
        (shape.type === "line"
          ? {
              x: body.pos.x + Math.cos(body.angle) * shape.length,
              y: body.pos.y + Math.sin(body.angle) * shape.length,
            }
          : null);
      const plain = !skills.has(e.move);
      const size = (move.heavy ? 1.2 : plain ? 0.72 : 1) * (quiet ? 0.85 : 1);
      if (end)
        flight = renderer.shoot(e.unit, toPixels(end), {
          look: move.look,
          arrow: move.shot === "arrow",
          size,
          hit,
          through: beam ? e.hit : undefined,
        });
    }
    const magic = move.magic || move.shot === "magic" ? move.look : undefined;
    const blow = {
      wait: flight + BLOW_WAIT,
      heavy: move.heavy === true,
      flight,
      ...(magic ? { magic } : {}),
    };
    blows.set(e.unit, blow);
    const big = move.power >= content.combat.minds.bigBlow;
    const area = shape.type === "spot" || shape.type === "circle";
    if (area && move.power > 0 && (big || move.heavy)) {
      const at = shape.type === "spot" && e.at ? toPixels(e.at) : from;
      renderer.blast(at, from, shape.radius * UNIT, move.look, friendly && quiet);
      shake = Math.max(shake, big ? 1 : 0.35);
      blow.wait = AREA_WAIT;
    } else if (move.heavy && e.hit.length > 0 && e.unit === leaderId) shake = Math.max(shake, 0.35);
    if (move.heavy && e.hit.includes(leaderId)) shake = Math.max(shake, 0.6);
  }

  function show(happened: readonly CombatEvent[]): void {
    const events = [...happened.filter((e) => !late(e)), ...shouts.due(fight.state)];
    let wait = BLOW_WAIT;
    if (events.length === 0) return;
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
          renderer.say(e.unit, "Set back", THEME.miss, 0.9, 1);
          renderer.setBack(e.unit);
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
          renderer.animate(e, 0);
          break;
        case "damaged": {
          const blow = blows.get(e.source ?? "");
          // A burn hurts long after the blow that lit it.
          const lasting = e.kind === "magic" && !hitNow(events, e.source, e.unit);
          wait = (!lasting && blow?.wait) || BLOW_WAIT;
          // Bleeding shows on the health bar; a number each time would bury the blows.
          if (e.kind !== "pure")
            renderer.animate(e, wait, lasting ? { heavy: false, lasting } : blow);
          break;
        }
        case "healed":
        case "downed":
          renderer.animate(e, wait);
          break;
        default:
      }
    }
    const flight = (id: UnitId) => blows.get(id)?.flight ?? 0;
    mixer.play(cuesFor(content, fight.state, events, flight), (id) => {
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
    for (const card of cards) {
      const unit = s.units[card.id];
      if (!unit) continue;
      card.fill.style.width = `${Math.max(0, (unit.hp / unit.maxHp) * 100).toFixed(1)}%`;
      card.element.classList.toggle("is-low", unit.hp < unit.maxHp * 0.35);
      card.element.classList.toggle("is-down", unit.downed);
      card.element.classList.toggle("is-talking", mixer.speaking.has(card.id));
      setText(card.what, card.id === leaderId ? "You" : doing(content, s, card.id, name));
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
    party,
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
      show(events);
      renderer.setTimeScale(fight.paused ? 0 : 1);
      const now = performance.now();
      speech = speech.filter((s) =>
        s.loud ? shouts.going(fight.state, s.unit) : s.until > fight.state.time,
      );
      shake = Math.max(0, shake - deltaMs / 260);
      overlay.draw({
        content,
        state: fight.state,
        positions,
        speech,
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
