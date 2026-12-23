/**
 * The arena of a fight in the 3D scene: figures for the units, the marks on
 * the ground, and the short animations that play an event back. It draws
 * what it is given and knows no rules. In the sandbox it builds a small room
 * for the arena; in a dungeon run the fight takes place in the dungeon the
 * world screen has built.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import {
  arenaHexes,
  hasStatusFlag,
  hexFromKey,
  hexKey,
  inArena,
  isBlocked,
  isHidden,
  type CombatEvent,
  type CombatState,
  type Hex,
  type HexKey,
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";
import { resourceInfo, skillName, statusName } from "../describe.ts";
import type { Highlights } from "../highlights.ts";
import { unitLabels, type UnitLabel } from "../labels.ts";
import {
  alongPath,
  facingAngle,
  hexCorners,
  hexToPixel,
  pixelToHex,
  type Point,
} from "../layout.ts";
import type { AnyEvent } from "../log.ts";
import { characterFigure, monsterFigure, type FigureSpec } from "../scene/appearance.ts";
import { rockAround, type Place } from "../scene/dungeon.ts";
import type { Figure } from "../scene/figure.ts";
import { arenaZoom, figureAt, viewToWorld, WORLD_HEX, worldToView } from "../scene/iso.ts";
import { createGroundPen, type GroundPen } from "../scene/pen.ts";
import type { Gesture } from "../scene/pose.ts";
import { createStage, type Stage } from "../scene/stage.ts";
import { colorNumber, formatNumber, humanize } from "../text.ts";
import { unitPart } from "../rules.ts";
import { aimColor, damageColor, hpColor, THEME, tokenColors } from "../theme.ts";
import type { Animator } from "./state.ts";

export interface ArenaModel {
  content: Content;
  view: CombatState;
  highlights: Highlights;
  /** Unit shown in the inspect panel: gets a ring. */
  inspected: UnitId | null;
  /** The leader's focus (`leaderFocus`): gets a small reticle. */
  focus: UnitId | null;
  hoverHex: Hex | null;
  speed: number;
  /** Writes each status's first letter on its dot over the token (action combat). */
  statusLetters?: boolean;
  /** Units not drawn (a fight in the dungeon: the monsters the party cannot see). */
  hidden?: ReadonlySet<UnitId>;
  /** The builds of the characters in the fight: what each of them looks like. */
  party?: readonly CharacterBuild[];
  /** The figures the units already had outside the fight (in a run), by the stage's key. */
  figures?: ReadonlyMap<UnitId, string>;
}

/** A kind of monster, as it looks. */
export interface MonsterLook {
  id: string;
  elite: boolean;
}

/** The monsters among these units. */
export const monsterLooks = (units: readonly Unit[]): MonsterLook[] =>
  units
    .filter((u) => u.kind === "monster")
    .map((u) => ({ id: u.sourceId, elite: u.tags.includes("elite") }));

/** A blow being wound up, as its figure shows it. */
export interface Windup {
  /** A skill, not a plain attack. */
  skill: boolean;
  /** 0 to 1: how far along. */
  t: number;
}

/**
 * A camera over a bigger world (the dungeon of a run): the view follows a
 * point and zooms. The arena (a fight in place) is at `offset`, the pixel of
 * its centre hex in the world. Without a camera the arena fills the canvas,
 * centred, in a room of its own (the sandbox).
 */
export interface RendererCamera {
  /** The world pixel at the middle of the canvas. */
  x: number;
  y: number;
  zoom: number;
  /** Where the arena's (0, 0) hex is, in world pixels. */
  offset: Point;
}

export interface ArenaRenderer extends Animator {
  /** Moves the canvas into `host` and keeps it the size of `host`. */
  mount(host: HTMLElement): void;
  /**
   * Once the canvas is in place and the model set: gets everybody of this
   * fight or dungeon ready to be drawn, those yet to come too, so that the
   * first moments do not stutter (`Stage.prepare`). Time waits for it.
   */
  prepare(party: readonly CharacterBuild[], monsters: readonly MonsterLook[]): Promise<void>;
  setModel(model: ArenaModel | null): void;
  /** The arena hex under a point of the page, or null outside the arena. */
  hexAt(clientX: number, clientY: number): Hex | null;
  /** Where a hex is on the page: for scripted clicks. */
  hexCenter(hex: Hex): Point;
  setCursor(cursor: string): void;
  /**
   * Action combat: where to draw each unit between hex centres, in pixels of
   * the arena (`hexSize`), and where it looks (radians) instead of at its hex.
   * Null draws units on their hexes.
   */
  setPositions(positions: ReadonlyMap<UnitId, Point & { angle?: number }> | null): void;
  /** Pixels from one hex's centre to the next is `hexSize() * sqrt(3)`. */
  hexSize(): number;
  /**
   * A point of the page in arena pixels (origin at the centre hex), or null
   * with no arena shown. A point on a standing figure is where that unit stands.
   */
  pointAt(clientX: number, clientY: number): Point | null;
  /** The page point of an arena pixel: for scripted mouse moves. */
  pagePoint(at: Point): Point;
  /** Action combat: the blows being wound up, by unit. Null: none. */
  setWindups(windups: ReadonlyMap<UnitId, Windup> | null): void;
  /** How fast the figures move: 0 while the game is paused. */
  setTimeScale(scale: number): void;
  /**
   * Pens for the screen's own drawings on the ground, in arena pixels:
   * `under` the units' rings and `over` them. The screen clears them.
   */
  readonly pens: { under: GroundPen; over: GroundPen };
  /** The 3D scene itself: the world screen builds its dungeon there. */
  readonly stage: Stage;
  /** A point of the arena, `height` pixels up, on the canvas (CSS pixels). */
  canvasPoint(at: Point, height?: number): Point;
  /** Just over a unit's head and all that is written there (CSS pixels); null when it is not drawn. */
  headPoint(id: UnitId): Point | null;
  /** Follow a bigger world with a camera, or null to fit the arena to the canvas. */
  setCamera(camera: RendererCamera | null): void;
  /** A point of the page in world pixels (the camera's), with or without an arena. */
  worldPointAt(clientX: number, clientY: number): Point;
  /** The page point of a world pixel. */
  worldPagePoint(at: Point): Point;
  /** The canvas size in CSS pixels. */
  screenSize(): { width: number; height: number };
  /**
   * The sandbox's view: over this arena pixel and `closer` times nearer than
   * the whole arena. Null shows all of it.
   */
  setFocus(focus: (Point & { closer: number }) | null): void;
  /** A unit's figure makes a movement once, in its own time or in `seconds`. */
  gesture(id: UnitId, gesture: Gesture, seconds?: number): void;
  /** An arrow or a bolt of light flies between two arena pixels. */
  shoot(from: Point, to: Point, arrow: boolean): void;
  /** The ground bursts within `radius` pixels of a point. */
  blast(at: Point, radius: number, color: number): void;
  /** A floating text over a unit, like the ones events raise. */
  say(id: UnitId, text: string, color: number, scale?: number): void;
  /** Calls `draw` once per frame, before the frame is drawn. Returns the function that stops it. */
  onFrame(draw: (deltaMs: number) => void): () => void;
}

interface Anim {
  start: number;
  duration: number;
  update(t: number): void;
  finish?(): void;
}

/** What the renderer remembers about a unit between frames. */
interface Token {
  spec: FigureSpec;
  figure: Figure | null;
  /** Where it was drawn last, in arena pixels. */
  at: Point;
  /** Where to draw it instead of its hex, while it walks or is pushed. */
  override: Point | null;
  /** Where it looks while it walks, in place of its facing. */
  angle: number | null;
  /** Height over its head already written on this frame, in CSS pixels. */
  head: number;
}

/** A small text of the highlights: a hex's move cost, a strike's odds. */
interface Note {
  at: Point;
  height: number;
  text: string;
  color: number;
  size: number;
}

/** Something in the air between two units. */
interface Shot {
  from: Point;
  to: Point;
  /** Seconds. */
  age: number;
  life: number;
  color: number;
  arrow: boolean;
}

const HIDDEN_FADE = 0.42;
/** The hex size: everything is drawn at one scale and the camera zooms. */
const size = WORLD_HEX;
/** HUD levels: bars, then what the screens add, then numbers and banners on top. */
const LEVEL = { bars: 1, notes: 5, floaters: 6, banner: 7 } as const;
/** A shot leaves and lands at this height, in world pixels. */
const CHEST = WORLD_HEX * 1.15;
/** Scene units a second. */
const SHOT_SPEED = 13;
/** The arena's room in the sandbox. */
const ROOM = { floorColor: 0xb09a88, wallColor: 0xa3958f };
/** Text over the scene keeps to these sizes whatever the zoom. */
const textScale = (zoom: number): number => Math.max(0.8, Math.min(1.5, zoom));

export async function createArenaRenderer(content: Content): Promise<ArenaRenderer> {
  const stage = createStage();
  const { canvas, hud, view } = stage;

  /** On the ground, from the floor up. */
  const marks = createGroundPen(0.03, 1);
  const under = createGroundPen(0.04, 2);
  const flashes = createGroundPen(0.045, 3);
  const rings = createGroundPen(0.05, 4);
  const over = createGroundPen(0.06, 5);
  const pens = [marks, under, flashes, rings, over];
  for (const pen of pens) stage.add(pen.mesh);

  let positions: ReadonlyMap<UnitId, Point & { angle?: number }> | null = null;
  let windups: ReadonlyMap<UnitId, Windup> | null = null;
  let camera: RendererCamera | null = null;
  let focus: (Point & { closer: number }) | null = null;
  /** The sandbox's room. */
  let room: { key: string; place: Place } | null = null;

  const tokens = new Map<UnitId, Token>();
  let notes: Note[] = [];
  let anims: Anim[] = [];
  let shots: Shot[] = [];
  /** Recent floating texts per anchor, so that they stack instead of overlapping. */
  const stacks = new Map<string, { time: number; count: number }>();

  let model: ArenaModel | null = null;
  let labels = new Map<UnitId, UnitLabel>();
  let dirty = true;
  let observer: ResizeObserver | null = null;

  // --- layout ---------------------------------------------------------------

  function fit(): void {
    const host = canvas.parentElement;
    if (!host) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width <= 0 || height <= 0) return;
    if (view.width !== width || view.height !== height) stage.resize(width, height);
    place();
  }

  /** Looks where the camera says, or at the whole arena. */
  function place(): void {
    if (camera) stage.look(camera, camera.zoom);
    else {
      const radius = model?.view.arena.radius ?? 6;
      const zoom = arenaZoom(view.width, view.height, radius);
      if (focus) stage.look(focus, zoom * focus.closer);
      else stage.look({ x: 0, y: 0 }, zoom);
    }
    for (const pen of pens) pen.moveOrigin(origin());
  }

  const origin = (): Point => camera?.offset ?? { x: 0, y: 0 };
  /** An arena pixel in the world, and in the scene. */
  const toWorld = (p: Point): Point => ({ x: p.x + origin().x, y: p.y + origin().y });
  const toScene = (p: Point, height: number): { x: number; y: number; z: number } => {
    const w = toWorld(p);
    return { x: w.x / WORLD_HEX, y: height / WORLD_HEX, z: w.y / WORLD_HEX };
  };
  const canvasPoint = (at: Point, height = 0): Point => worldToView(view, toWorld(at), height);

  function fromPage(clientX: number, clientY: number): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }
  function toPage(at: Point): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + at.x, y: rect.top + at.y };
  }

  const center = (h: Hex): Point => hexToPixel(h, size);

  /** The unit whose body a point of the canvas is on. */
  function unitUnder(at: Point, but?: (unit: Unit) => boolean): UnitId | null {
    const m = model;
    if (!m) return null;
    const standing: Array<{ id: UnitId; at: Point; scale: number }> = [];
    for (const unit of Object.values(m.view.units)) {
      const token = tokens.get(unit.id);
      if (!token || unit.downed || m.hidden?.has(unit.id) || but?.(unit)) continue;
      const tall = (token.figure?.height ?? size * 1.95) / (size * 1.95);
      standing.push({ id: unit.id, at: toWorld(token.at), scale: tall });
    }
    return figureAt(view, at, standing);
  }

  // --- the sandbox's room ----------------------------------------------------

  /** The arena's hexes, walls where it is blocked, and a brazier in an alcove at each corner. */
  function buildRoom(m: ArenaModel): void {
    if (camera) {
      room?.place.dispose();
      room = null;
      return;
    }
    const radius = m.view.arena.radius;
    const key = `${radius}|${m.view.arena.blocked.join(";")}`;
    if (room?.key === key) return;
    room?.place.dispose();
    const floor = new Set<HexKey>();
    for (const h of arenaHexes(m.view)) if (!isBlocked(m.view, h)) floor.add(hexKey(h));
    const r = radius + 1;
    const corners: Hex[] = [
      { q: r, r: 0 },
      { q: 0, r },
      { q: -r, r },
      { q: -r, r: 0 },
      { q: 0, r: -r },
      { q: r, r: -r },
    ];
    for (const h of corners) floor.add(hexKey(h));
    const rock = rockAround(floor);
    for (const h of arenaHexes(m.view)) if (isBlocked(m.view, h)) rock.add(hexKey(h));
    const built = stage.buildPlace(floor, rock, ROOM);
    built.setProps(corners.map((hex) => ({ model: "brazier", hex })));
    room = { key, place: built };
    stage.fog.setOn(false);
  }

  // --- the marks on the ground ------------------------------------------------

  function note(at: Point, height: number, text: string, color: number, scale = 1): void {
    notes.push({ at, height, text, color, size: 13 * scale });
  }

  function hexMark(
    h: Hex,
    inset: number,
    fill: { color: number; alpha: number } | null,
    line: { color: number; alpha: number; width: number } | null,
  ): void {
    const { x, y } = center(h);
    const corners = hexCorners(x, y, size - inset);
    if (fill) marks.fill(corners, fill);
    if (line) marks.outline(corners, line.width, line);
  }

  function drawMarks(m: ArenaModel): void {
    marks.clear();
    notes = [];
    const hl = m.highlights;
    const terrains = indexContent(m.content).terrains;
    for (const [key, instance] of Object.entries(m.view.arena.terrain)) {
      const color = colorNumber(terrains.get(instance.terrain)?.color, 0x999999);
      hexMark(hexFromKey(key), 2.5, { color, alpha: 0.34 }, { color, alpha: 0.85, width: 2 });
    }

    const move = THEME.move;
    for (const key of hl.reach.keys()) {
      hexMark(
        hexFromKey(key),
        2.5,
        { color: move, alpha: 0.2 },
        { color: move, alpha: 0.6, width: 1.5 },
      );
    }
    // Difficult ground in reach: what stepping onto it costs.
    for (const [key, cost] of hl.slow)
      note(center(hexFromKey(key)), 0, `cost ${cost}`, 0xdcefff, 0.85);
    if (hl.path.length > 1) {
      const points = hl.path.map(center);
      for (const h of hl.path.slice(1)) hexMark(h, 2.5, { color: move, alpha: 0.3 }, null);
      for (let i = 1; i < points.length; i++)
        marks.line(points[i - 1] as Point, points[i] as Point, 3, { color: 0xffffff, alpha: 0.75 });
      marks.disc(points[points.length - 1] as Point, size * 0.14, { color: 0xffffff, alpha: 0.9 });
    }

    // A shot a wall stops: the line up to the wall, a cross on the wall, and why.
    if (hl.blocked) {
      const from = center(hl.blocked.from);
      const wall = center(hl.blocked.wall);
      const to = center(hl.blocked.to);
      marks.dashes(from, wall, 2.5, size * 0.25, { color: 0xffffff, alpha: 0.7 });
      marks.dashes(wall, to, 2, size * 0.25, { color: SIGHT_BLOCKED, alpha: 0.45 });
      hexMark(
        hl.blocked.wall,
        2,
        { color: SIGHT_BLOCKED, alpha: 0.3 },
        { color: SIGHT_BLOCKED, alpha: 0.95, width: 3 },
      );
      note(wall, size * 0.8, "✕", SIGHT_BLOCKED, 2.2);
      note(to, size * 2.2, "No line of sight", 0xffd0c8, 0.95);
    }

    const aim = aimColor(hl.aim);
    // Enemies a plain click would attack.
    for (const h of hl.attackable)
      hexMark(h, 3, null, { color: aimColor("enemy"), alpha: 0.75, width: 2 });
    for (const h of hl.targets)
      hexMark(h, 3, { color: aim, alpha: 0.16 }, { color: aim, alpha: 0.9, width: 2 });
    for (const h of hl.area)
      hexMark(h, 3, { color: aim, alpha: 0.42 }, { color: 0xffffff, alpha: 0.7, width: 2.5 });
    // A skill with a payoff is aimed (D28): the units that carry its setup are ringed
    // in the payoff colour, whether or not the pointer is on them.
    const paying = new Set<string>(
      (hl.focus ? hl.payoffs : hl.payoffUnits).map((found) => hexKey(found.hex)),
    );
    for (const found of hl.payoffUnits) {
      const lit = paying.has(hexKey(found.hex));
      hexMark(found.hex, 1.5, null, { color: THEME.payoff, alpha: lit ? 1 : 0.5, width: 3.5 });
    }
    // What the aimed strike would do to each unit it reaches: odds and damage.
    const previewed = new Set<string>();
    for (const preview of hl.previews) {
      previewed.add(hexKey(preview.hex));
      const damage = formatNumber(preview.damage);
      const text =
        preview.hitChance === null
          ? `-${damage}`
          : `${Math.round(preview.hitChance * 100)}%  -${damage}`;
      note(
        center(preview.hex),
        size * 2.75,
        preview.paysOff ? `${text}  payoff` : text,
        preview.paysOff ? THEME.payoff : preview.followUp ? 0xffd9a0 : 0xffffff,
        preview.followUp ? 1 : 1.15,
      );
    }
    // A setup no strike preview already names: say what the ring means.
    for (const found of hl.payoffUnits) {
      const key = hexKey(found.hex);
      if (previewed.has(key) || (hl.focus !== null && !paying.has(key))) continue;
      note(center(found.hex), size * 2.75, "payoff", THEME.payoff);
    }

    if (m.hoverHex && inArena(m.view, m.hoverHex))
      hexMark(m.hoverHex, 1, null, { color: 0xffffff, alpha: 0.55, width: 2 });
    marks.flush();
  }

  // --- figures ---------------------------------------------------------------

  function look(m: ArenaModel, unit: Unit): FigureSpec {
    if (unit.kind === "monster")
      return monsterFigure(m.content, unit.sourceId, unit.tags.includes("elite"));
    const build =
      m.party?.find((b) => b.id === unit.sourceId) ??
      indexContent(m.content).presets.get(unit.sourceId);
    return build
      ? characterFigure(m.content, build)
      : monsterFigure(m.content, unit.sourceId, false);
  }

  function syncTokens(m: ArenaModel): void {
    for (const id of tokens.keys()) if (!m.view.units[id]) tokens.delete(id);
    for (const unit of Object.values(m.view.units)) {
      if (tokens.has(unit.id)) continue;
      tokens.set(unit.id, {
        spec: look(m, unit),
        figure: null,
        at: center(unit.position),
        override: null,
        angle: null,
        head: 0,
      });
    }
  }

  /** Puts a unit's figure in the scene for this frame, and its rings under it. */
  function drawUnit(m: ArenaModel, unit: Unit, token: Token, time: number): void {
    const placed = positions?.get(unit.id);
    const at = token.override ?? placed ?? center(unit.position);
    token.at = at;
    if (m.hidden?.has(unit.id)) {
      token.figure = null;
      return;
    }
    const w = toWorld(at);
    const windup = windups?.get(unit.id) ?? null;
    token.figure = stage.figure(m.figures?.get(unit.id) ?? `unit:${unit.id}`, token.spec, {
      x: w.x,
      y: w.y,
      angle: token.angle ?? placed?.angle ?? facingAngle(unit.facing),
      windup,
      guard: true,
      down: unit.downed,
      stunned: hasStatusFlag(unit, "stun"),
      fade: isHidden(unit) && !unit.downed ? HIDDEN_FADE : 1,
    });
    if (unit.downed) return;

    // Whose side it is on: a ring under its feet, with a beak where it looks.
    const part = unitPart(unit);
    const colors = tokenColors(unit.team, part);
    const elite = unit.tags.includes("elite");
    const r = size * 0.56 * Math.max(0.85, token.spec.scale);
    rings.disc(at, r, { color: colors.fill, alpha: 0.3 });
    rings.ring(at, r, elite ? 4 : 2.5, { color: elite ? THEME.elite : colors.edge, alpha: 0.95 });
    if (part === "leader") rings.ring(at, r + 3.5, 2, { color: THEME.leaderRing, alpha: 0.95 });
    const a = facingAngle(unit.facing);
    const facing = placed?.angle ?? a;
    const tip = (angle: number, d: number): [number, number] => [
      at.x + Math.cos(angle) * d,
      at.y + Math.sin(angle) * d,
    ];
    rings.fill(
      [...tip(facing, r + size * 0.24), ...tip(facing + 0.4, r), ...tip(facing - 0.4, r)],
      { color: 0xffffff, alpha: 0.9 },
    );
    // A status that takes something away (stunned, rooted, provoked) rings it in its colour.
    const statuses = indexContent(m.content).statuses;
    let radius = r + size * 0.2;
    for (const s of unit.statuses) {
      if (!s.flags || s.flags.length === 0 || s.flags.includes("hidden")) continue;
      const color = colorNumber(statuses.get(s.status)?.color, 0xcccccc);
      rings.ring(at, radius, 2.5, { color, alpha: 0.95 });
      radius += size * 0.11;
    }
    // The unit whose turn it is, and the one in the inspect panel.
    if (m.view.turn?.unit === unit.id) {
      const pulse = 0.5 + 0.5 * Math.sin(time / 260);
      rings.ring(at, size * (0.84 + 0.05 * pulse), 3, {
        color: THEME.activeRing,
        alpha: 0.6 + 0.4 * pulse,
      });
    } else if (m.inspected === unit.id)
      rings.ring(at, size * 0.82, 2, { color: THEME.selectedRing, alpha: 0.85 });
    writeBars(m, unit, token);
  }

  /** The health bar over a unit's head, with its statuses. */
  function writeBars(m: ArenaModel, unit: Unit, token: Token): void {
    const k = textScale(view.zoom);
    const head = canvasPoint(token.at, token.figure?.height ?? size * 2);
    const width = 34 * k;
    const height = Math.max(4, 4.5 * k);
    const y = head.y - 8 * k;
    const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0;
    const elite = unit.tags.includes("elite");
    const tag = labels.get(unit.id)?.tag ?? "";
    const statuses = indexContent(m.content).statuses;
    const shown = unit.statuses.slice(0, 6);
    const dot = (m.statusLetters ? 6 : 3.4) * k;
    token.head = 10 * k + (shown.length > 0 ? dot * 2 + 3 : 0);
    hud.add(LEVEL.bars, (pen) => {
      pen.bar({ x: head.x, y }, width, height, ratio, hpColor(ratio));
      const middle = y + height / 2;
      if (elite) pen.star({ x: head.x - width / 2 - 8 * k, y: middle }, 6 * k, THEME.elite);
      if (m.focus === unit.id) {
        pen.dot({ x: head.x + width / 2 + 8 * k, y: middle }, 5.5 * k, 0x14161c, THEME.focus);
        pen.dot({ x: head.x + width / 2 + 8 * k, y: middle }, 2 * k, THEME.focus, THEME.focus);
      } else if (tag) {
        const at = { x: head.x + width / 2 + 7 * k, y: middle };
        pen.text(tag, at, { size: 11 * k, color: THEME.text, halo: 3 });
      }
      shown.forEach((s, i) => {
        const at = {
          x: head.x + (i - (shown.length - 1) / 2) * (dot * 2 + 2.5),
          y: y - dot - 4,
        };
        pen.dot(at, dot, colorNumber(statuses.get(s.status)?.color, 0xcccccc));
        if (!m.statusLetters) return;
        const letter = statusName(m.content, s.status).slice(0, 1).toUpperCase();
        pen.text(letter, at, { size: dot * 1.4, color: 0x000000, weight: 800 });
      });
    });
  }

  // --- animation primitives -------------------------------------------------

  const now = (): number => performance.now();
  const speed = (): number => model?.speed ?? 1;

  function addAnim(duration: number, update: (t: number) => void, finish?: () => void): void {
    const anim: Anim = { start: now(), duration, update };
    if (finish) anim.finish = finish;
    anims.push(anim);
  }

  /** Text that rises over a unit and fades. Texts on the same anchor stack upwards, a few at most. */
  function floater(anchor: UnitId, at: Point, text: string, color: number, scale = 1): void {
    const life = Math.max(380, 1100 / speed());
    const time = now();
    const stack = stacks.get(anchor);
    const slot = stack && time - stack.time < life * 0.6 ? (stack.count + 1) % 5 : 0;
    stacks.set(anchor, { time, count: slot });
    const height = tokens.get(anchor)?.figure?.height ?? size * 1.9;
    addAnim(life, (t) => {
      const k = textScale(view.zoom);
      const p = canvasPoint(tokens.get(anchor)?.at ?? at, height * 0.8);
      const y = p.y - slot * 16 * k - 24 * k * (1 - (1 - t) * (1 - t));
      hud.add(LEVEL.floaters, (pen) =>
        pen.text(
          text,
          { x: p.x, y },
          {
            size: 15 * scale * k,
            color,
            weight: 800,
            halo: 4,
            alpha: t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35,
          },
        ),
      );
    });
  }

  function flashHexes(hexes: readonly Hex[], color: number, duration: number): void {
    if (hexes.length === 0) return;
    const each = Math.max(3, Math.round(26 / Math.sqrt(hexes.length)));
    for (const h of hexes)
      stage.particles.burst(toScene(center(h), 4), each, {
        speed: 0.5,
        up: 2.4,
        spread: 1.1,
        life: 0.75,
        size: 0.3,
        color,
        gravity: 1.5,
        alpha: 0.8,
      });
    addAnim(Math.max(160, duration), (t) => {
      for (const h of hexes) {
        const { x, y } = center(h);
        flashes.fill(hexCorners(x, y, size - 2), { color, alpha: 0.6 * (1 - t) });
      }
    });
  }

  function walk(id: UnitId, hexes: readonly Hex[], duration: number, pushed: boolean): void {
    const token = tokens.get(id);
    if (!token || hexes.length < 2) return;
    const points = hexes.map(center);
    addAnim(
      duration,
      (t) => {
        const eased = pushed ? 1 - (1 - t) * (1 - t) : t;
        const next = alongPath(points, eased);
        const ahead = alongPath(points, Math.min(1, eased + 0.04));
        const dx = ahead.x - next.x;
        const dy = ahead.y - next.y;
        if (!pushed && Math.hypot(dx, dy) > 0.01) token.angle = Math.atan2(dy, dx);
        token.override = next;
      },
      () => {
        token.override = null;
        token.angle = null;
      },
    );
  }

  function hitFlash(id: UnitId, color: number, duration: number): void {
    tokens.get(id)?.figure?.flash(color, Math.max(140, duration) / 1000);
  }

  function showBanner(text: string, duration: number): void {
    addAnim(Math.max(300, duration), (t) => {
      const alpha = t < 0.15 ? t / 0.15 : t > 0.7 ? (1 - t) / 0.3 : 1;
      const at = { x: view.width / 2, y: Math.min(64, view.height * 0.12) };
      hud.add(LEVEL.banner, (pen) =>
        pen.text(text, at, { size: 34, color: 0xffffff, halo: 5, alpha }),
      );
    });
  }

  /** Something flies from one unit to another: an arrow, or a bolt of light. */
  function shoot(from: Point, to: Point, color: number, arrow: boolean): void {
    const far = Math.hypot(to.x - from.x, to.y - from.y) / WORLD_HEX;
    shots.push({ from, to, age: 0, life: Math.max(0.08, far / SHOT_SPEED), color, arrow });
  }

  function moveShots(seconds: number): void {
    const flying = shots;
    shots = [];
    for (const shot of flying) {
      const before = shot.age / shot.life;
      shot.age += seconds;
      const after = Math.min(1, shot.age / shot.life);
      const point = (t: number) =>
        toScene(
          {
            x: shot.from.x + (shot.to.x - shot.from.x) * t,
            y: shot.from.y + (shot.to.y - shot.from.y) * t,
          },
          CHEST,
        );
      const steps = 7;
      for (let i = 1; i <= steps; i++)
        stage.particles.add({
          ...point(before + ((after - before) * i) / steps),
          life: shot.arrow ? 0.12 : 0.3,
          size: shot.arrow ? 0.12 : 0.42,
          end: 0.1,
          color: shot.color,
          alpha: 0.9,
        });
      if (after < 1) shots.push(shot);
      else if (!shot.arrow) {
        const end = point(1);
        stage.particles.burst(end, 14, {
          speed: 1.6,
          life: 0.4,
          size: 0.28,
          color: shot.color,
        });
        stage.glow([end.x, end.y, end.z], shot.color, 2.2, 0.35);
      }
    }
  }

  // --- frame ----------------------------------------------------------------

  stage.lastly((deltaMs) => {
    place();
    flashes.clear();
    rings.clear();
    const m = model;
    if (m) {
      if (dirty) {
        dirty = false;
        buildRoom(m);
        syncTokens(m);
        drawMarks(m);
      }
      const time = now();
      const running = anims;
      anims = [];
      for (const anim of running) {
        const t = anim.duration <= 0 ? 1 : Math.min(1, (time - anim.start) / anim.duration);
        anim.update(t);
        if (t >= 1) anim.finish?.();
        else anims.push(anim);
      }
      for (const [id, token] of tokens) {
        const unit = m.view.units[id];
        if (unit) drawUnit(m, unit, token, time);
      }
      moveShots((Math.min(deltaMs, 100) / 1000) * stage.timeScale);
      const k = textScale(view.zoom);
      for (const n of notes) {
        const at = canvasPoint(n.at, n.height);
        hud.add(LEVEL.notes, (pen) =>
          pen.text(n.text, at, { size: n.size * k, color: n.color, halo: 4 }),
        );
      }
      const terrains = indexContent(m.content).terrains;
      for (const [key, instance] of Object.entries(m.view.arena.terrain)) {
        // The ground gives off motes in its colour.
        if (Math.random() > (deltaMs / 1000) * 5 * stage.timeScale) continue;
        const p = toScene(center(hexFromKey(key)), 2);
        stage.particles.add({
          x: p.x + (Math.random() - 0.5) * 1.2,
          y: p.y,
          z: p.z + (Math.random() - 0.5) * 1.2,
          vy: 0.7,
          life: 1.1,
          size: 0.22,
          color: colorNumber(terrains.get(instance.terrain)?.color, 0x999999),
          alpha: 0.8,
        });
      }
    }
    if (room) {
      for (const { at, flame } of room.place.flames)
        stage.fire({ at, size: flame.size, radius: 5, weight: 1 });
    }
    for (const pen of pens) pen.flush();
  });

  // --- events ---------------------------------------------------------------

  function unitPoint(state: CombatState, id: UnitId): Point | null {
    const unit = state.units[id];
    return unit ? center(unit.position) : null;
  }

  function animate(
    input: AnyEvent,
    before: CombatState,
    after: CombatState,
    duration: number,
  ): void {
    const m = model;
    if (!m) return;
    const event = input as CombatEvent;
    const say = (id: UnitId, text: string, color: number, scale = 1) => {
      const at = unitPoint(after, id) ?? unitPoint(before, id);
      if (at) floater(id, at, text, color, scale);
    };

    switch (event.type) {
      case "roundStarted":
        showBanner(`Round ${event.round}`, duration);
        return;
      case "moved":
        walk(event.unit, event.path, duration, false);
        return;
      case "pushed":
        walk(event.unit, [event.from, event.to], duration, true);
        return;
      case "attacked": {
        const from = tokens.get(event.unit);
        const to = tokens.get(event.target);
        from?.figure?.play("strike");
        const style = from?.figure?.style;
        if (from && to && (style === "shoot" || style === "magic"))
          shoot(from.at, to.at, style === "shoot" ? 0xfff0c8 : 0x9fc4ff, style === "shoot");
        if (!event.hit) {
          say(event.target, "miss", THEME.miss, 0.9);
          to?.figure?.play("dodge");
        } else if (event.crit) say(event.target, "crit!", THEME.crit, 1.05);
        return;
      }
      case "skillUsed": {
        const aim = indexContent(m.content).skills.get(event.skill)?.targeting?.target ?? "";
        const color = aimColor(aim);
        const caster = tokens.get(event.unit);
        // A blow at arm's length is struck; anything further, or for a friend, is cast.
        const target = center(event.target);
        const far = caster ? Math.hypot(target.x - caster.at.x, target.y - caster.at.y) : 0;
        const near = aim === "enemy" && far < size * 2.6;
        caster?.figure?.play(near ? "strike" : "cast");
        if (caster && !near && far > size) {
          const arrow = caster.figure?.style === "shoot";
          shoot(caster.at, target, arrow ? 0xfff0c8 : color, arrow);
        }
        flashHexes(event.area, color, duration);
        say(event.unit, skillName(m.content, event.skill), THEME.skill, 0.85);
        return;
      }
      case "damaged":
        say(event.unit, `-${formatNumber(event.amount)}`, damageColor(event.kind), 1.25);
        hitFlash(event.unit, 0xff5040, duration);
        tokens.get(event.unit)?.figure?.play("hit");
        return;
      case "healed":
        say(event.unit, `+${formatNumber(event.amount)}`, THEME.heal, 1.25);
        hitFlash(event.unit, THEME.heal, duration);
        return;
      case "statusApplied": {
        const status = indexContent(m.content).statuses.get(event.status);
        say(
          event.unit,
          statusName(m.content, event.status),
          colorNumber(status?.color, 0xdddddd),
          0.85,
        );
        return;
      }
      case "statusExpired":
        say(event.unit, `${statusName(m.content, event.status)} ends`, THEME.miss, 0.75);
        return;
      case "resourceChanged": {
        const resource = resourceInfo(m.content, event.resource);
        say(
          event.unit,
          `${resource.name} ${formatNumber(event.value)}`,
          colorNumber(resource.color ?? undefined, THEME.resource),
          0.8,
        );
        return;
      }
      case "terrainChanged": {
        const data =
          event.terrain === null ? undefined : indexContent(m.content).terrains.get(event.terrain);
        flashHexes([event.hex], colorNumber(data?.color, 0xffffff), duration);
        return;
      }
      case "reacted":
        say(event.unit, skillName(m.content, event.skill), THEME.reaction, 0.85);
        hitFlash(event.unit, THEME.reaction, duration);
        tokens.get(event.unit)?.figure?.play("block");
        return;
      case "downed":
        say(event.unit, "down", THEME.down, 1);
        return;
      case "paidOff": {
        // The setup paid off (D28): shown on whoever carried it.
        const bearer = after.units[event.on] ?? before.units[event.on];
        if (bearer) flashHexes([bearer.position], THEME.payoff, duration);
        say(event.on, "payoff!", THEME.payoff, 1.05);
        return;
      }
      case "actionPointsChanged": {
        // Points coming back or gained are worth a word; a price paid shows on the display.
        const had = before.turn?.unit === event.unit ? before.turn.actionPoints : undefined;
        if (had !== undefined && event.actionPoints > had) {
          say(event.unit, `+${formatNumber(event.actionPoints - had)} AP`, THEME.points, 0.9);
        }
        return;
      }
      case "turnStarted": {
        // A stunned unit's turn passes by itself: say so where the player is looking.
        const unit = before.units[event.unit];
        if (unit && hasStatusFlag(unit, "stun"))
          say(event.unit, "loses the turn", THEME.miss, 0.85);
        return;
      }
      case "turnEnded":
      case "manaChanged":
      case "statusChargeUsed":
      case "combatEnded":
        return;
      default: {
        // An event from a newer rules core: name it on the unit it is about.
        const unknown = input as { type: string; unit?: unknown };
        if (typeof unknown.unit === "string" && after.units[unknown.unit]) {
          say(unknown.unit, humanize(unknown.type), THEME.skill, 0.8);
        }
      }
    }
  }

  function reset(): void {
    for (const anim of anims) {
      anim.update(1);
      anim.finish?.();
    }
    anims = [];
    shots = [];
    stacks.clear();
  }

  return {
    mount(host) {
      observer?.disconnect();
      host.append(canvas, hud.canvas);
      observer = new ResizeObserver(fit);
      observer.observe(host);
      fit();
    },

    prepare: (party, monsters) =>
      stage.prepare([
        ...party.map((build) => characterFigure(model?.content ?? content, build)),
        ...monsters.map(({ id, elite }) => monsterFigure(model?.content ?? content, id, elite)),
      ]),

    setModel(next) {
      if (next && next.view.units !== model?.view.units) {
        labels = unitLabels(Object.values(next.view.units));
      }
      model = next;
      dirty = true;
      if (next) stage.timeScale = positions ? stage.timeScale : next.speed;
      else {
        reset();
        tokens.clear();
        room?.place.dispose();
        room = null;
        notes = [];
        positions = null;
        windups = null;
        stage.timeScale = 1;
        for (const pen of pens) pen.clear();
      }
    },

    hexAt(clientX, clientY) {
      if (!model) return null;
      const p = fromPage(clientX, clientY);
      const unit = model.view.units[unitUnder(p) ?? ""];
      if (unit) return unit.position;
      const at = viewToWorld(view, p);
      const o = origin();
      const h = pixelToHex(at.x - o.x, at.y - o.y, size);
      return inArena(model.view, h) ? h : null;
    },

    hexCenter: (h) => toPage(canvasPoint(center(h))),

    setCursor(cursor) {
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    },

    setPositions(next) {
      positions = next;
    },
    setWindups(next) {
      windups = next;
    },
    setTimeScale(scale) {
      stage.timeScale = scale;
    },

    hexSize: () => size,

    pointAt(clientX, clientY) {
      if (!model) return null;
      const p = fromPage(clientX, clientY);
      // The player's own character is in the way more often than it is meant.
      const id = unitUnder(p, (unit) => unitPart(unit) === "leader");
      const token = id === null ? undefined : tokens.get(id);
      if (token) return { ...token.at };
      const at = viewToWorld(view, p);
      return { x: at.x - origin().x, y: at.y - origin().y };
    },

    pagePoint: (at) => toPage(canvasPoint(at)),

    pens: { under, over },
    stage,
    canvasPoint,
    headPoint(id) {
      const token = tokens.get(id);
      if (!token?.figure) return null;
      const head = canvasPoint(token.at, token.figure.height);
      return { x: head.x, y: head.y - token.head };
    },

    setCamera(next) {
      if (!camera !== !next) dirty = true;
      camera = next ? { ...next, offset: { ...next.offset } } : null;
      place();
    },

    worldPointAt: (clientX, clientY) => viewToWorld(view, fromPage(clientX, clientY)),
    worldPagePoint: (at) => toPage(worldToView(view, at)),
    screenSize: () => ({ width: view.width, height: view.height }),

    say(id, text, color, scale = 1) {
      const token = tokens.get(id);
      if (token) floater(id, token.at, text, color, scale);
    },

    setFocus(next) {
      focus = next;
      place();
    },

    gesture: (id, gesture, seconds) => tokens.get(id)?.figure?.play(gesture, seconds),

    shoot: (from, to, arrow) => shoot(from, to, arrow ? 0xfff0c8 : 0x9fc4ff, arrow),

    blast(at, radius, color) {
      const sparks = 60;
      for (let i = 0; i < sparks; i++) {
        const angle = (i / sparks) * Math.PI * 2 * 7;
        const away = radius * Math.sqrt((i + 0.5) / sparks);
        const from = { x: at.x + Math.cos(angle) * away, y: at.y + Math.sin(angle) * away };
        stage.particles.burst(toScene(from, 4), 3, {
          speed: 0.9,
          up: 4.5,
          spread: 0.8,
          life: 0.9,
          size: 0.5,
          color,
          gravity: 3,
          alpha: 0.9,
        });
      }
      const middle = toScene(at, 30);
      stage.glow([middle.x, middle.y, middle.z], color, 9, 0.8);
      addAnim(420, (t) => {
        flashes.disc(at, radius * Math.min(1, 0.4 + t * 1.8), { color, alpha: 0.6 * (1 - t) });
        flashes.ring(at, radius * Math.min(1, 0.4 + t * 1.8), 6, {
          color: 0xffffff,
          alpha: 0.8 * (1 - t),
        });
      });
    },

    onFrame: (draw) => stage.onFrame(draw),

    animate,
    reset,
  };
}

/** A shot a wall stops is drawn in this red. */
const SIGHT_BLOCKED = 0xff5a4a;
