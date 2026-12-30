/**
 * A fight on screen: the player's keys and pointer, what each event looks and
 * sounds like, and the pieces of the display. The screen it is on (a single
 * fight, a dungeon run) places the pieces, moves the camera, pauses, and
 * calls `frame`. It holds no rules.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import {
  dodgeWait,
  moveOf,
  shotAngles,
  wallEnds,
  type CombatEvent,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { cuesFor } from "../audio/cues.ts";
import type { Mixer } from "../audio/mixer.ts";
import { h } from "../dom.ts";
import { unitLabels } from "../labels.ts";
import type { Point } from "../layout.ts";
import type { Coming } from "../run/camera.ts";
import { screenToGround, toPixels, UNIT, WORLD_HEX } from "../scene/iso.ts";
import { skillTooltip, weaponMoveText } from "../skillText.ts";
import { THEME } from "../theme.ts";
import { bearingOf } from "./bearing.ts";
import { bossOf, comesIn, createBossPlate } from "./boss.ts";
import { foeToWatch, type Foe } from "./clear.ts";
import { createEntrance } from "./entrance.ts";
import type { Fight } from "./fight.ts";
import {
  byTouch,
  DODGE_CODE,
  isPauseKey,
  isWalkKey,
  SPECIAL_CODE,
  pressed,
  foeToStrike,
  skillSlotOf,
  walkDirection,
} from "./input.ts";
import { createFightOverlay, swings, SWINGS, type Speech } from "./overlay.ts";
import { createShouts, late } from "./shout.ts";
import type { MemberCard } from "./cards.ts";
import type { FightRenderer, Placed, StruckWith } from "./renderer.ts";
import type { Stick } from "./stick.ts";
import { drawShapes, drawSymbol, symbolOf } from "./symbols.ts";
import { drawThing } from "../things.ts";
import { doing, openingText } from "./words.ts";
import { possessive } from "../text.ts";

export interface FightViewOptions {
  content: Content;
  renderer: FightRenderer;
  mixer: Mixer;
  /** The canvas's place: a click there strikes. */
  host: HTMLElement;
  fight: Fight;
  /** On a touch screen: what the player walks with. */
  stick?: Stick | null;
  /** The keys that are down already, for whoever walks into the fight; kept up to date here meanwhile. */
  held?: Set<string>;
  /** The builds of the characters, for their looks. */
  party: readonly CharacterBuild[];
  /** The party's cards on the screen, kept up to date here. */
  cards: ReadonlyMap<UnitId, MemberCard>;
  /** In a run: the figures the units had while exploring, and those out of sight. */
  figures?(): ReadonlyMap<UnitId, string>;
  turns?(): ReadonlyMap<UnitId, number>;
  hidden?(): ReadonlySet<UnitId>;
}

export interface FightView {
  readonly fight: Fight;
  readonly opening: HTMLElement;
  readonly bar: HTMLElement;
  /** Lights the edge of the screen when a payoff lands. */
  readonly flash: HTMLElement;
  /** The name and the health of a boss. */
  readonly boss: HTMLElement;
  /** A boss is coming in, and the fight waits. */
  coming(): Coming | null;
  /** Moves the clock on and draws. */
  frame(deltaMs: number): void;
  /** Where the player's character is drawn. */
  leaderPoint(): Point;
  /** Where the others who still stand are drawn, but for those the party can't see. */
  otherPoints(): Point[];
  /** Where the party stands, the leader first; the fallen are left out. */
  partyPoints(): Point[];
  /** The enemy to keep in sight, of those the party sees. */
  foe(): Foe | null;
  /** Every enemy the party sees. */
  foes(): Foe[];
  /** The other enemies the party sees. Only for fingers, whose buttons take up more of the view. */
  otherFoes(): Point[];
  /** Where the fallen enemy nearest to the player's character lies. */
  fallenPoint(): Point | null;
  /** The player is pointing at something or striking: what is under the pointer must stay there. */
  aiming(): boolean;
  /** How far a heavy blow has shaken the view. */
  jolt(): Point;
  /** Lets go of every key. */
  release(): void;
  close(): void;
}

/** How long a refusal stays on screen, and speech (fight seconds). */
const NOTICE_MS = 1600;
const SPEECH_SECONDS = 2.6;
/** How long after the pointer's last move the player is still taking aim. */
const AIM_MS = 400;
/** A place touched is aimed at for this long: time enough to tap an enemy, then a skill. */
const TOUCHED_MS = 1500;
/** The player's own blows that take this long to land are seen drawn back first (seconds). */
const DRAWN = 0.3;
/** From the start of a strike to the moment it lands, as a share of the movement. */
const SWING = 0.28;
/** A boss who comes in strikes the floor before it, not the whole hall (hexes). */
const SHOWN_BLAST = 1.4;
/** One slow frame does not swallow half of it (seconds). */
const LONGEST = 0.1;
/** It turns to whoever looks at the screen, a little to one side, */
const FACING = screenToGround({ x: 0.45, y: 1 });
/** and has a light of its own for so long: it often waits in the dark (reach in hexes, height in scene units). */
const SHOWN_LIGHT = { radius: 5, weight: 4, height: 1.2 };
/** Seconds a blow is seen before its numbers rise: a large burst, and any other. */
const AREA_WAIT = 0.25;
const BLOW_WAIT = 0.12;

/** The keys of the special attack: a mouse with its right button dark, and the letter that does the same. */
function specialKeys(): HTMLElement {
  const letter = SPECIAL_CODE.slice(-1);
  const key = h("kbd", { class: "mouse-key", attrs: { "aria-label": `Right click or ${letter}` } });
  key.append(
    drawShapes({
      paths: [
        "M24 3C35 3 41 10 41 21V29C41 39 34 45 24 45C14 45 7 39 7 29V21C7 10 13 3 24 3ZM21 8C15 9 11.5 13 11.5 21V22H21ZM11.5 26V29C11.5 36.5 16 41 24 41C32 41 36.5 36.5 36.5 29V26Z",
      ],
    }),
  );
  key.append(letter);
  return key;
}

export function createFightView(options: FightViewOptions): FightView {
  const { content, renderer, mixer, host, fight } = options;
  const { skills, looks, statuses, monsters, items } = indexContent(content);
  const overlay = createFightOverlay(renderer);
  renderer.stage.tense = true;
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

  const held = options.held ?? new Set<string>();
  let pointer: { x: number; y: number } | null = null;
  let pointedAt = -Infinity;
  /** The finger that points and strikes. The others are on the stick and the skills. */
  let finger: number | null = null;
  let touching = byTouch();
  /** Where on the ground that finger was last. */
  let touched: { at: Vec; until: number } | null = null;
  let attacking = false;
  /** The finger on the strike button. */
  let striking: number | null = null;
  /** Whom a finger that points nowhere aims at, and which way the player walks, on the ground. */
  let fought: UnitId | null = null;
  let way: Vec | null = null;
  let speech: Speech[] = [];
  const shouts = createShouts(content);
  /** Each one's last blow: how long its numbers wait, and what it was. */
  const blows = new Map<UnitId, StruckWith & { wait: number }>();
  let notice = { text: "", until: 0 };
  let shake = 0;
  let positions = new Map<UnitId, Placed>();

  const plate = createBossPlate();
  const boss = bossOf(fight.state);
  // One the party can't see yet can't be shown.
  let entrance =
    boss && !options.hidden?.().has(boss.id) && comesIn(boss) ? createEntrance() : null;

  // --- elements
  const flash = h("div", { class: "payoff-flash" });
  const noticeLine = h("div", {
    class: "fight-notice",
    attrs: { role: "status", "data-notice": "" },
  });
  const opening = h("div", { class: "fight-opening", attrs: { hidden: true } });
  const { special } = me;
  /** What the weapon does, in the order of its drawn blows: the basic ones, then the heavy one and what follows it, then the special one. */
  const plain = [
    ...me.chain,
    ...(me.heavy ? [me.heavy, ...(moveOf(content, me, me.heavy).then ?? [])] : []),
    ...(special ? [special] : []),
  ];
  const drawn = new Set(
    [me.heavy, special].flatMap((id) =>
      id && moveOf(content, me, id).windup >= DRAWN ? [id] : [],
    ),
  );
  /** A button with its symbol, its key and the wait until it is ready again. */
  const slotFor = (id: string, kind: string, data: string, key: HTMLElement, press: () => void) => {
    const move = moveOf(content, me, id);
    const sweep = h("span", { class: "cd-sweep" });
    const seconds = h("span", { class: "cd-seconds" });
    const element = h(
      "button",
      {
        class: kind,
        attrs: { type: "button", [data]: id, tabindex: -1 },
        title: (id === special
          ? weaponMoveText(content, me, id)
          : skillTooltip(content, me, id)
        ).join("\n"),
        on: pressed(press),
      },
      h("span", { class: "slot-face" }, drawSymbol(symbolOf(move)), sweep, seconds, key),
      h("span", { class: "slot-name" }, move.name),
    );
    return { id, element, sweep, seconds, cooldown: move.cooldown ?? 1 };
  };
  const slots = me.loadout.map((id, i) =>
    slotFor(id, "skill-slot", "data-skill", h("kbd", null, String(i + 1)), () =>
      fight.press({ skill: id }),
    ),
  );
  const own = special
    ? slotFor(special, "skill-slot special-slot", "data-special", specialKeys(), () =>
        fight.press("special"),
      )
    : null;
  // The player's own weapon is what is drawn on it.
  const weapon = options.party
    .find((build) => build.id === me.sourceId)
    ?.equipment.map((worn) => items.get(worn.item))
    .find((item) => item?.attack);
  const strike = h(
    "button",
    {
      class: "skill-slot strike-slot",
      attrs: { type: "button", "data-strike": "", tabindex: -1 },
      on: {
        pointerdown: (e: PointerEvent) => {
          striking = e.pointerId;
          fight.press("attack");
          strike.classList.add("is-held");
        },
        touchend: (e: TouchEvent) => {
          if (e.cancelable) e.preventDefault();
        },
      },
    },
    h("span", { class: "slot-face" }, weapon ? drawThing(weapon.symbol) : drawSymbol("smash")),
    h("span", { class: "slot-name" }, "Strike"),
  );
  function foesInSight(): Foe[] {
    const unseen = options.hidden?.();
    return Object.values(fight.state.units).flatMap((u) => {
      const at = positions.get(u.id);
      if (!at || u.team === "players" || u.downed || unseen?.has(u.id)) return [];
      if (fight.state.bodies[u.id]?.aloft) return [];
      return [{ at, size: monsters.get(u.sourceId)?.figure.scale ?? 1 }];
    });
  }
  function letGo(): void {
    striking = null;
    strike.classList.remove("is-held");
  }
  const dodgeSweep = h("span", { class: "cd-sweep" });
  const bar = h(
    "div",
    { class: "fight-bar" },
    noticeLine,
    h(
      "div",
      { class: "skill-slots" },
      slots.map((s) => s.element),
      own?.element ?? null,
      h(
        "button",
        {
          class: "skill-slot dodge-slot",
          attrs: { type: "button", tabindex: -1 },
          on: pressed(() => fight.press("dodge")),
        },
        h("span", { class: "slot-face" }, drawSymbol("dodge"), dodgeSweep, h("kbd", null, "Space")),
        h("span", { class: "slot-name" }, "Dodge"),
      ),
      strike,
    ),
  );

  // --- input
  function release(): void {
    held.clear();
    options.stick?.release();
    finger = null;
    attacking = false;
    letGo();
  }
  function pointed(): Vec | null {
    if (!pointer) return null;
    const at = renderer.pointAt(pointer.x, pointer.y);
    return { x: at.x / UNIT, y: at.y / UNIT };
  }
  function aim(): Vec | null {
    if (!touching || finger !== null) return pointed();
    if (touched && performance.now() < touched.until) return touched.at;
    const hidden = options.hidden?.();
    fought = foeToStrike(fight.state, leaderId, {
      before: fought,
      way,
      ...(hidden ? { hidden } : {}),
    });
    return (fought ? fight.state.bodies[fought]?.pos : null) ?? null;
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || fight.over || fight.paused) return;
    const slot = skillSlotOf(e.code);
    if (isWalkKey(e.code)) held.add(e.code);
    else if (e.code === DODGE_CODE) {
      if (!e.repeat) fight.press("dodge");
    } else if (e.code === SPECIAL_CODE && special) {
      if (!e.repeat) fight.press("special");
    } else if (slot !== null) {
      const skill = me.loadout[slot];
      if (skill && !e.repeat) fight.press({ skill });
    } else return;
    e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent): void => void held.delete(e.code);
  const onMove = (e: PointerEvent): void => {
    const touch = e.pointerType === "touch";
    if (touch && e.pointerId !== finger) return;
    touching = touch;
    pointer = { x: e.clientX, y: e.clientY };
    pointedAt = performance.now();
  };
  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === "touch") finger = e.pointerId;
    onMove(e);
    if (e.pointerType === "touch") strikeNow();
  };
  function strikeNow(): void {
    attacking = true;
    fight.press("attack");
  }
  // Each button of a mouse by itself: while one is down, a second one is no new pointer.
  const onButton = (e: MouseEvent): void => {
    if (e.button === 0 && finger === null && !touching) strikeNow();
  };
  // The right one anywhere: over a name or a card it is meant for the enemy behind it.
  const onRightButton = (e: MouseEvent): void => {
    if (e.button === 2 && special && !fight.over && !fight.paused) fight.press("special");
  };
  const onButtonUp = (e: MouseEvent): void => {
    if (e.button === 0 && finger === null) attacking = false;
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId === striking) letGo();
    if (e.pointerType === "touch") {
      if (e.pointerId !== finger) return;
      const at = pointed();
      touched = at && { at, until: performance.now() + TOUCHED_MS };
      finger = null;
      attacking = false;
    }
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", release);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("mouseup", onButtonUp);
  host.addEventListener("pointerdown", onDown);
  host.addEventListener("mousedown", onButton);
  window.addEventListener("mousedown", onRightButton);

  /** What is pressed while a boss comes in is for getting on with it. */
  const onSkip = (e: Event): void => {
    if (!entrance || fight.paused) return;
    if (e instanceof KeyboardEvent && (e.repeat || isPauseKey(e.code) || isWalkKey(e.code))) return;
    if (e.target instanceof Element && e.target.closest("button:not(.skill-slot)")) return;
    entrance.skip();
    // A thumb that comes down on the stick walks on from there.
    if (e.target instanceof Element && e.target.closest(".stick")) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("pointerdown", onSkip, true);
  window.addEventListener("keydown", onSkip, true);

  // --- what happens, as it looks
  function place(): void {
    positions = new Map();
    for (const [id, body] of Object.entries(fight.state.bodies)) {
      const before = fight.previous.bodies[id]?.pos ?? body.pos;
      const between = (a: number, b: number) => a + (b - a) * fight.blend;
      const at = { x: between(before.x, body.pos.x), y: between(before.y, body.pos.y) };
      positions.set(id, { ...toPixels(at), angle: body.angle });
    }
    const shown = entrance && boss && positions.get(boss.id);
    if (!shown || entrance!.leaving) return;
    shown.angle = Math.atan2(FACING.y, FACING.x);
    renderer.stage.fire({
      at: [shown.x / WORLD_HEX, SHOWN_LIGHT.height, shown.y / WORLD_HEX],
      size: 0,
      radius: SHOWN_LIGHT.radius,
      weight: SHOWN_LIGHT.weight,
      hand: true,
    });
  }

  function started(e: Extract<CombatEvent, { type: "moveStarted" }>): void {
    const unit = fight.state.units[e.unit];
    if (!unit) return;
    const move = moveOf(content, unit, e.move);
    // The player's blow shows from its first moment; the others are seen winding up.
    if (e.unit === leaderId) {
      if (drawn.has(e.move)) return;
      const nth = plain.indexOf(e.move);
      renderer.gesture(
        e.unit,
        move.brace || move.parry ? "block" : bearingOf(content, e.move, move),
        Math.max(0.3, move.windup / SWING),
        nth < 0 ? undefined : nth,
      );
      streak(e.unit, move, false);
    } else if (move.brace) renderer.gesture(e.unit, "block");
  }

  /** A weapon that cuts leaves a streak behind it; magic has its own way of showing. */
  function streak(by: UnitId, move: ReturnType<typeof moveOf>, quiet: boolean): void {
    if (move.shape.type !== "arc" || !isBlunt(move) || shapeOf(move.look) === "bite") return;
    const rough = fight.state.units[by]?.team !== "players";
    renderer.streak(by, move.shape.degrees, {
      look: move.look,
      heavy: move.heavy === true,
      quiet,
      rough,
    });
  }
  /** A blow of a weapon: nothing is shot, no magic, and it hurts. */
  const isBlunt = (move: ReturnType<typeof moveOf>): boolean =>
    !move.shot && !move.magic && move.power > 0;

  const shapeOf = (look: string | undefined) => looks.get(look ?? "")?.shape;
  /** Whoever has this status takes less damage. */
  const isGuard = (id: string): boolean =>
    statuses.get(id)?.rules?.some((r) => r.type === "damageTaken" && r.perPotency < 0) ?? false;
  /** Did `from` strike `on` in this very step? */
  const hitNow = (events: readonly CombatEvent[], from: UnitId | undefined, on: UnitId) =>
    events.some((e) => e.type === "moveStruck" && e.unit === from && e.hit.includes(on));

  /** Whom one of several shots struck, of all who were. */
  function inTheWay(hit: readonly UnitId[], from: Vec, angle: number): UnitId | undefined {
    return hit.find((id) => {
      const at = fight.state.bodies[id]?.pos;
      if (!at) return false;
      const [x, y] = [at.x - from.x, at.y - from.y];
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return x * c + y * s > 0 && Math.abs(x * s - y * c) < content.combat.bodyRadius;
    });
  }

  /** Companions about to strike together with the player, and with what. */
  const joining = new Map<UnitId, string>();

  /** The player's drawn blow, a moment before it lands. */
  let swung = -1;
  function swing(): void {
    const { state } = fight;
    const move = state.bodies[leaderId]?.move;
    if (!move || move.struck || move.startedAt === swung || !drawn.has(move.id)) return;
    const rules = moveOf(content, me!, move.id);
    if (!swings(rules) || move.hitsAt - state.time > SWINGS) return;
    swung = move.startedAt;
    renderer.gesture(
      leaderId,
      bearingOf(content, move.id, rules),
      undefined,
      plain.indexOf(move.id),
    );
    streak(leaderId, rules, false);
  }

  function struck(e: Extract<CombatEvent, { type: "moveStruck" }>): void {
    const unit = fight.state.units[e.unit];
    const body = fight.state.bodies[e.unit];
    if (!unit || !body) return;
    const move = moveOf(content, unit, e.move);
    const { shape } = move;
    const friendly = unit.team === "players";
    const from = toPixels(body.pos);
    if ((e.unit !== leaderId && !move.brace) || (drawn.has(e.move) && !swings(move))) {
      const nth = e.unit === leaderId ? plain.indexOf(e.move) : -1;
      renderer.gesture(
        e.unit,
        bearingOf(content, e.move, move),
        undefined,
        nth < 0 ? undefined : nth,
      );
    }
    // A companion striking together with the player is seen as well as the player.
    const joins = joining.get(e.unit) === e.move;
    if (joins) joining.delete(e.unit);
    const quiet = e.unit !== leaderId && !joins;
    const style = { look: move.look, heavy: move.heavy === true, quiet, rough: !friendly };
    const blunt = isBlunt(move);
    if (quiet) streak(e.unit, move, quiet);
    if (shapeOf(move.look) === "bite") for (const id of e.hit) renderer.bite(id, style);
    else {
      if (shape.type === "arc" && friendly && !blunt)
        renderer.sweep({ ...from, angle: body.angle }, shape.reach * UNIT, shape.degrees, style);
      if (blunt) for (const id of e.hit) renderer.star(id, style);
      // Magic that is struck with the weapon lands like a bolt of its kind, small: they stand close together.
      if (shape.type === "arc" && move.magic && move.power > 0)
        for (const id of e.hit) renderer.land(id, from, move.look, quiet ? 0.55 : 0.68);
    }
    // A handful of sand: dust in the face of each one.
    if (shape.type === "arc" && move.power === 0 && shapeOf(move.look) === "lumps")
      for (const id of e.hit) renderer.land(id, from, move.look, 0.9);
    // A blow all round, with body or weapon: one sweep that closes on itself.
    const round = blunt && shape.type === "circle" && shapeOf(move.look) === "sweep";
    if (round) renderer.sweep({ ...from, angle: body.angle }, shape.radius * UNIT, 360, style);
    if (move.side === "allies") {
      // What steadies the arm rather than the body (a war cry) has no light of its own.
      const guards = move.applies?.some((a) => isGuard(a.status)) ?? false;
      if (shapeOf(move.look) !== "sweep")
        for (const id of e.hit) renderer.aid(id, move.look, quiet, guards);
    }
    let flight = 0;
    // Magic along a line that nothing carries is there at once.
    const beam = !move.shot && move.magic === true && shape.type === "line" && move.power > 0;
    if ((move.shot || beam) && shape.type !== "spot")
      for (const angle of shotAngles(move, body.angle)) {
        const several = shape.type === "line" && shape.fan !== undefined;
        const passes = shape.type === "line" && shape.through === true;
        const hit =
          beam || passes || move.bursts
            ? undefined
            : several
              ? inTheWay(e.hit, body.pos, angle)
              : e.hit[0];
        const target = fight.state.bodies[hit ?? ""]?.pos;
        const end =
          target ??
          (move.bursts && e.at) ??
          (shape.type === "line"
            ? {
                x: body.pos.x + Math.cos(angle) * shape.length,
                y: body.pos.y + Math.sin(angle) * shape.length,
              }
            : null);
        const small = !skills.has(e.move);
        // A thing thrown by hand is no larger than a fist or two.
        const thrown = move.shot === "thrown";
        const knife = thrown && shapeOf(move.look) === "sweep";
        const size =
          (knife
            ? 0.95
            : thrown
              ? 0.5
              : move.heavy
                ? drawn.has(e.move) && !several
                  ? 2.6
                  : 1.2
                : small
                  ? 0.72
                  : 1) * (quiet ? 0.85 : 1);
        if (end)
          flight = renderer.shoot(e.unit, toPixels(end), {
            look: move.look,
            missile: move.shot === "arrow" ? "arrow" : knife ? "knife" : undefined,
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
    const loud = big || move.heavy === true;
    if (move.bursts && e.at) {
      const { radius } = move.bursts;
      renderer.blast(toPixels(e.at), from, radius * UNIT, move.look, friendly && quiet, flight);
      shake = Math.max(shake, 0.35);
    } else if (shape.type === "wall" && e.at) {
      // It goes up all along the way.
      for (const at of [e.at, ...wallEnds(shape.length * 0.7, body, e.at)])
        renderer.blast(toPixels(at), from, shape.width * UNIT, move.look, true);
    } else if (shape.type === "spot" && move.repeats && e.at) comeDown(move, e.at);
    // What a monster throws at a place is seen to land there, however little it hurts.
    else if (area && !round && move.power > 0 && (loud || (shape.type === "spot" && !friendly))) {
      const at = shape.type === "spot" && e.at ? toPixels(e.at) : from;
      for (const place of [at, ...(e.also ?? []).map(toPixels)])
        renderer.blast(place, from, shape.radius * UNIT, move.look, !loud || (friendly && quiet));
      if (loud) shake = Math.max(shake, big ? 1 : 0.35);
      blow.wait = AREA_WAIT;
    } else if (move.heavy && e.hit.length > 0 && e.unit === leaderId) shake = Math.max(shake, 0.35);
    if (move.heavy && e.hit.includes(leaderId)) shake = Math.max(shake, 0.6);
  }

  /** What falls on a place again and again. */
  function comeDown(move: ReturnType<typeof moveOf>, at: Vec): void {
    if (move.shape.type === "spot")
      renderer.rain(toPixels(at), move.shape.radius * UNIT, move.look, move.shot === "arrow");
  }

  function show(happened: readonly CombatEvent[]): void {
    const events = [...happened.filter((e) => !late(e)), ...shouts.due(fight.state)];
    let wait = BLOW_WAIT;
    if (events.length === 0) return;
    const several = events.filter((e) => e.type === "answered");
    if (several.length > 1) renderer.say(leaderId, "All together!", THEME.payoff, 1.2);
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
        case "fell": {
          const unit = fight.state.units[e.unit];
          if (unit) comeDown(moveOf(content, unit, e.move), e.at);
          break;
        }
        case "parried":
          renderer.say(e.unit, "Parried", THEME.reaction, 1.15);
          renderer.gesture(e.unit, "block");
          renderer.star(e.unit, { look: undefined, heavy: true, quiet: false, rough: false });
          if (e.unit === leaderId) shake = Math.max(shake, 0.4);
          break;
        case "evaded":
          renderer.say(e.unit, "Dodged", THEME.reaction);
          break;
        case "shielded":
          // Somebody else's shield is worth telling; a companion's own would bury it.
          if (e.by !== e.unit) {
            renderer.say(
              e.unit,
              `${e.by === leaderId ? "Your" : possessive(name(e.by))} shield!`,
              THEME.reaction,
              0.95,
            );
            renderer.tie(e.by, e.unit, THEME.reaction);
          } else if (e.unit === leaderId) renderer.say(e.unit, "Shielded", THEME.reaction, 0.95);
          break;
        case "answered":
          joining.set(e.unit, e.move);
          // A skill made for it is called by its name.
          renderer.joins(e.unit, e.target, e.status && skills.get(e.move)?.name);
          break;
        case "opened":
          renderer.tie(e.unit, e.target, THEME.payoff);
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
        case "fellApart":
          renderer.say(e.unit, "Still stirring!", THEME.down, 1);
          break;
        case "routed":
          for (const id of e.units) renderer.say(id, "Runs for it!", THEME.down, 0.9);
          break;
        case "refused":
          notice = { text: e.reason, until: performance.now() + NOTICE_MS };
          break;
        case "paidOff":
          flash.classList.remove("is-on");
          void flash.offsetWidth;
          flash.classList.add("is-on");
          renderer.animate(e, 0);
          for (const id of e.with ?? []) renderer.tie(id, e.on, THEME.payoff);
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
    sound(events, flight);
  }

  function sound(events: readonly CombatEvent[], flight?: (id: UnitId) => number): void {
    mixer.play(cuesFor(content, fight.state, events, flight), (id) => {
      const box = host.getBoundingClientRect();
      const at = positions.get(id);
      return at ? ((renderer.pagePoint(at).x - box.left) / box.width) * 2 - 1 : 0;
    });
  }

  /** The boss draws back for its blow, and lets it go where nobody stands. */
  function comeIn(seconds: number): void {
    if (!entrance || !boss?.boss) return;
    const id = boss.boss.entrance;
    const move = moveOf(content, boss, id);
    const bearing = bearingOf(content, id, move);
    const before = entrance.drawn;
    const strikes = entrance.next(seconds);
    const { drawn } = entrance;
    renderer.setWindups(
      new Map(
        drawn === null
          ? []
          : [[boss.id, { spell: bearing === "strike" ? null : bearing, t: drawn }]],
      ),
    );
    if (before === null && drawn !== null)
      sound([{ type: "moveStarted", unit: boss.id, move: id, seconds: 1 }]);
    if (before !== null && drawn === null)
      sound([{ type: strikes ? "moveStruck" : "moveStopped", unit: boss.id, move: id, hit: [] }]);
    if (strikes) {
      renderer.gesture(boss.id, bearing);
      const at = positions.get(boss.id);
      if (at && move.power > 0 && move.shape.type === "circle") {
        renderer.blast(at, at, SHOWN_BLAST * UNIT, move.look, true);
        shake = 1;
      }
    }
    if (entrance.over) entrance = null;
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
    for (const slot of own ? [...slots, own] : slots) {
      const left = Math.max(0, (body?.ready[slot.id] ?? 0) - s.time);
      slot.sweep.style.setProperty("--cd", turn(left / slot.cooldown));
      setText(slot.seconds, left > 0 ? String(Math.ceil(left)) : "");
      slot.element.classList.toggle("is-dim", left > 0);
      slot.element.classList.toggle("is-open", s.opening?.skill === slot.id);
    }
    const me = s.units[leaderId];
    const wait = Math.max(0, (body?.dodgeReadyAt ?? 0) - s.time);
    dodgeSweep.style.setProperty("--cd", turn(me ? wait / dodgeWait(content, me) : 0));
    opening.hidden = s.opening === null;
    if (s.opening) {
      const { by, on, skill } = s.opening;
      const slot = slots.findIndex((x) => x.id === skill) + 1;
      const target = labels.get(on)?.name ?? "an enemy";
      const move = me ? (moveOf(content, me, skill).name ?? "") : "";
      setText(opening, openingText(name(by), target, move, slot || undefined));
    }
    setText(noticeLine, performance.now() < notice.until ? notice.text : "");
  }

  function model(): void {
    renderer.setModel({
      content,
      combat: fight.state,
      party: options.party,
      ...(options.figures ? { figures: options.figures() } : {}),
      ...(options.turns ? { turns: options.turns() } : {}),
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
    boss: plate.element,
    coming() {
      const at = entrance && boss && positions.get(boss.id);
      const size = monsters.get(boss?.sourceId ?? "")?.figure.scale ?? 1;
      return at ? { at, size, close: entrance!.close } : null;
    },
    frame(deltaMs) {
      const waits = entrance !== null;
      const direction = walkDirection(held) ?? options.stick?.way() ?? null;
      way = direction && screenToGround(direction);
      const at = aim();
      const events = fight.advance(waits ? 0 : deltaMs / 1000, {
        ...(way ? { move: way } : {}),
        ...(at ? { aim: at } : {}),
        attack: attacking || striking !== null,
      });
      if (shown !== fight.state) {
        shown = fight.state;
        nameEverybody();
        model();
      }
      place();
      renderer.setPositions(positions);
      renderer.setBars(!waits || entrance!.leaving);
      show(events);
      swing();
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
        aim: at && !waits ? toPixels(at) : null,
        top: plate.bottom(),
        drawn,
      });
      if (waits && !fight.paused) comeIn(Math.min(deltaMs / 1000, LONGEST));
      plate.update(bossOf(fight.state), entrance?.named ?? false, entrance === null);
      updateHud();
    },
    leaderPoint: () => positions.get(leaderId) ?? { x: 0, y: 0 },
    otherPoints() {
      const unseen = options.hidden?.();
      return Object.values(fight.state.units).flatMap((u) => {
        const at = positions.get(u.id);
        return at && u.id !== leaderId && !u.downed && !unseen?.has(u.id) ? [at] : [];
      });
    },
    partyPoints() {
      const leader = positions.get(leaderId);
      const others = Object.values(fight.state.units).flatMap((u) => {
        const at = positions.get(u.id);
        return at && u.id !== leaderId && u.team === "players" && !u.downed ? [at] : [];
      });
      return leader ? [leader, ...others] : others;
    },
    foe() {
      const from = positions.get(leaderId);
      return from ? foeToWatch(from, foesInSight()) : null;
    },
    foes: foesInSight,
    otherFoes() {
      const from = positions.get(leaderId);
      if (!touching || !from) return [];
      const foes = foesInSight();
      const watched = foeToWatch(from, foes);
      return foes.flatMap((foe) => (foe === watched ? [] : [foe.at]));
    },
    fallenPoint() {
      const from = positions.get(leaderId);
      const fallen = Object.values(fight.state.units).flatMap((u) => {
        const at = positions.get(u.id);
        return at && u.team === "monsters" && u.downed ? [at] : [];
      });
      if (!from) return fallen[0] ?? null;
      const far = (at: Point): number => Math.hypot(at.x - from.x, at.y - from.y);
      return fallen.toSorted((a, b) => far(a) - far(b))[0] ?? null;
    },
    aiming() {
      if (touching && finger === null) return false;
      if (!pointer) return false;
      const body = fight.state.bodies[leaderId];
      const busy = body !== undefined && (body.move !== null || body.buffer !== null);
      return attacking || busy || performance.now() - pointedAt < AIM_MS;
    },
    jolt() {
      const now = performance.now();
      const far = shake * shake * 9;
      return { x: Math.sin(now / 17) * far, y: Math.cos(now / 13) * far };
    },
    release,
    close() {
      renderer.stage.tense = false;
      window.removeEventListener("pointerdown", onSkip, true);
      window.removeEventListener("keydown", onSkip, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("mouseup", onButtonUp);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("mousedown", onButton);
      window.removeEventListener("mousedown", onRightButton);
      renderer.setModel(null);
    },
  };
}
