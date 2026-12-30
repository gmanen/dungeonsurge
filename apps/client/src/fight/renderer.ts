/**
 * A fight in the 3D scene: figures for the units, the rings and grounds under
 * them, and the short effects that show a blow. It draws what it is given and
 * knows no rules. The place itself (a single fight's room, a run's dungeon)
 * is built by the screens. Points are world pixels (scene/iso.ts).
 */
import type { Spell } from "../scene/blows.ts";
import { indexContent, type CharacterBuild, type Content, type Look } from "@dungeonsurge/content";
import {
  hasStatusFlag,
  hexKey,
  type Body,
  type CombatEvent,
  type CombatState,
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";
import { Color, Vector3 } from "three";
import { unitLabels, unitPart, type UnitLabel } from "../labels.ts";
import { pixelToHex, type Point } from "../layout.ts";
import {
  characterFigure,
  eliteLook,
  monsterFigure,
  packTurns,
  type FigureSpec,
} from "../scene/appearance.ts";
import type { Tones } from "../scene/cutouts.ts";
import type { Figure } from "../scene/figure.ts";
import {
  AWAY,
  figureAt,
  toPixels,
  UNIT,
  viewToWorld,
  WORLD_HEX,
  worldToView,
} from "../scene/iso.ts";
import type { PlateRect } from "../scene/hud.ts";
import { createGroundPen, type GroundPen } from "../scene/pen.ts";
import type { Gesture } from "../scene/pose.ts";
import type { Missile, Place } from "../scene/spells.ts";
import { createStage, type Stage } from "../scene/stage.ts";
import { MENDED, PALE } from "../scene/struck.ts";
import { colorNumber, formatNumber } from "../text.ts";
import { damageColor, hpColor, THEME, tokenColors } from "../theme.ts";
import { drawBadge } from "./badges.ts";
import { createReached } from "./reached.ts";

export interface FightModel {
  content: Content;
  combat: CombatState;
  /** The builds of the characters in the fight: what each of them looks like. */
  party: readonly CharacterBuild[];
  /** Units not drawn: the monsters the party cannot see. */
  hidden?: ReadonlySet<UnitId>;
  /** The figures the units already had outside the fight (in a run), by the stage's key. */
  figures?: ReadonlyMap<UnitId, string>;
  /** Which look of their kind the monsters already had there. */
  turns?: ReadonlyMap<UnitId, number>;
}

/** Where a unit is drawn, and where it looks (radians). */
export type Placed = Point & { angle: number };

/** A kind of monster, as it looks. */
export interface MonsterLook {
  id: string;
  elite: boolean | Look;
  /** Which look of its kind (`packTurns`). */
  turn: number;
}

/** What an elite is known by, or that it is one; false for anybody else. */
const eliteOf = (content: Content, unit: Unit): boolean | Look =>
  unit.tags.includes("elite") &&
  (eliteLook(content, unit.sourceId, Object.keys(unit.skills)) ?? true);

const called = (units: readonly Pick<Unit, "brood">[]): string[] => [
  ...new Set(units.flatMap((u) => Object.keys(u.brood ?? {}))),
];

/** The monsters among these units, and those they can call. */
export function monsterLooks(content: Content, units: readonly Unit[]): MonsterLook[] {
  const monsters = units.filter((u) => u.kind === "monster");
  const turns = packTurns(
    monsters.map((u) => u.sourceId),
    "",
  );
  return [
    ...monsters.map((u, i) => ({
      id: u.sourceId,
      elite: eliteOf(content, u),
      turn: turns[i]!,
    })),
    // Those they can call must be ready too.
    ...called(monsters).map((id) => ({ id, elite: false, turn: 0 })),
  ];
}

/** Which look of its kind a monster of a fight outside a run has: they come in the order they were named. */
function turnIn({ content, combat }: FightModel, unit: Unit): number {
  const pack = Object.values(combat.units).filter((u) => u.kind === "monster");
  return monsterLooks(content, pack)[pack.findIndex((u) => u.id === unit.id)]?.turn ?? 0;
}

/** A blow being wound up, as its figure shows it. */
export interface Windup {
  /** What the body does, where it is not a blow of the weapon. */
  spell: Spell | null;
  /** 0 to 1: how far along. */
  t: number;
  /** A long spell: shown as it gathers. */
  long?: {
    /** Seconds until it hits. */
    left: number;
    /** Where it will fall, once that no longer changes, and how far round (world pixels). */
    spot: Point | null;
    radius: number;
    /** The kind of magic (looks.json). */
    look: string | undefined;
  };
}

/** What somebody was struck with. */
/** How many arrows come down at once, and from how high (hexes). */
const RAIN = 9;
const RAIN_HEIGHT = 5;

export interface StruckWith {
  heavy: boolean;
  /** The kind of magic, if it was magic. */
  magic?: string;
  /** Seconds until what was shot at them arrives: until then nothing shows. */
  flight?: number;
  /** Not a blow: a status that hurts. Only its number shows. */
  lasting?: boolean;
}

/** How a blow is drawn. */
export interface BlowStyle {
  look: string | undefined;
  heavy: boolean;
  /** Not the player's own: smaller. */
  quiet: boolean;
  /** A monster's. */
  rough?: boolean;
}

/** How something shot is drawn. */
export interface ShotStyle {
  look: string | undefined;
  /** A thing that flies and no magic. */
  missile?: Missile | undefined;
  /** Next to an ordinary spell (1). */
  size: number;
  /** Whom it strikes. */
  hit: UnitId | undefined;
  /** It does not fly: it is there at once, all the way, and strikes all of these. */
  through?: readonly UnitId[] | undefined;
}

/** The view is over a point of the world. */
export interface Camera extends Point {
  zoom: number;
}

export interface FightRenderer {
  /** Moves the canvas into `host` and keeps it the size of `host`. */
  mount(host: HTMLElement): void;
  /**
   * Once the canvas is in place: gets everybody of this fight or dungeon
   * ready to be drawn, those yet to come too, so that the first moments do
   * not stutter (`Stage.prepare`). Time waits for it.
   */
  prepare(party: readonly CharacterBuild[], monsters: readonly MonsterLook[]): Promise<void>;
  /** The fight to draw; null takes it away. */
  setModel(model: FightModel | null): void;
  /** Where everybody is this frame. */
  setPositions(positions: ReadonlyMap<UnitId, Placed>): void;
  /** The blows being wound up, by unit. */
  setWindups(windups: ReadonlyMap<UnitId, Windup>): void;
  /** How fast the figures move: 0 while the game is paused. */
  setTimeScale(scale: number): void;
  /** Whether health and statuses are written over everybody's head. */
  setBars(on: boolean): void;
  setCamera(camera: Camera): void;
  /** The canvas size in CSS pixels. */
  screenSize(): { width: number; height: number };
  /** The ground under a point of the page. */
  groundAt(clientX: number, clientY: number): Point;
  /** The same, but a point on a standing figure is where that unit stands. */
  pointAt(clientX: number, clientY: number): Point;
  /** The page point of a place, for scripted clicks and for sound. */
  pagePoint(at: Point): Point;
  /** Just over a unit's head and all that is written there (CSS pixels); null when it is not drawn. */
  headPoint(id: UnitId): Point | null;
  /** Where the health bars and what hangs on them are drawn this frame. */
  readonly bars: readonly PlateRect[];
  /** Where words and numbers rise this frame, each with all of its way up, so that a bubble moves aside once. */
  readonly rising: readonly PlateRect[];
  /** Pens for the fight's own drawings on the ground, under the units' rings and over them. */
  readonly pens: { under: GroundPen; over: GroundPen };
  /** The 3D scene itself: the screens build their places there. */
  readonly stage: Stage;
  /** A unit's figure makes a movement once, in its own time or in `seconds`; `nth`: which strike of a chain. */
  gesture(id: UnitId, gesture: Gesture, seconds?: number, nth?: number): void;
  /** An arrow or a bolt of light flies between two points. */
  shoot(from: UnitId, to: Point, shot: ShotStyle): number;
  /** Jaws close on somebody. */
  bite(on: UnitId, style: BlowStyle): void;
  /** Somebody is healed, blessed or, with `closes`, guarded. */
  aid(on: UnitId, look: string | undefined, quiet: boolean, closes: boolean): void;
  /** The ground bursts within `radius` of a point; whoever did it stands at `from`. */
  /** `wait`: seconds until what was shot arrives there. */
  blast(
    at: Point,
    from: Point,
    radius: number,
    look: string | undefined,
    quiet: boolean,
    wait?: number,
  ): void;
  /** Arrows, or bolts, come down all over a place. */
  rain(at: Point, radius: number, look: string | undefined, arrow: boolean): void;
  /** The next cut of somebody's weapon leaves a streak behind it. */
  streak(by: UnitId, degrees: number, style: BlowStyle): void;
  /** A blade of magic sweeps round `at`, `reach` (world pixels) far. */
  sweep(at: Placed, reach: number, degrees: number, style: BlowStyle): void;
  /** Magic of this kind lands on somebody, `from` there. */
  land(on: UnitId, from: Point, look: string | undefined, size: number): void;
  /** A blow lands on somebody. */
  star(on: UnitId, style: BlowStyle): void;
  /** Whoever casts a long spell was struck. */
  setBack(id: UnitId): void;
  /** A floating text over a unit, or `beside` its head (1: to the right). */
  say(id: UnitId, text: string, color: number, scale?: number, beside?: 1 | -1 | 0): void;
  /**
   * Plays back what an event did to somebody: numbers over their head, a flash, a flinch.
   * `wait`: how long its number holds back, in seconds. `blow`: what they were struck with.
   */
  animate(event: CombatEvent, wait: number, blow?: StruckWith): void;
  /** A companion joins in with the player against somebody, with a skill of this name or its plain blow. */
  joins(id: UnitId, on: UnitId, skill?: string): void;
  /** A line on the floor for a moment, from who did something to whom it is about. */
  tie(from: UnitId, to: UnitId, color: number): void;
  /** Calls `draw` once per frame, before the frame is drawn. Returns the function that stops it. */
  onFrame(draw: (deltaMs: number) => void): () => void;
}

interface Anim {
  start: number;
  duration: number;
  update(t: number): void;
}

/** What the renderer remembers about a unit between frames. */
interface Token {
  spec: FigureSpec;
  figure: Figure | null;
  at: Point;
  /** Height over its head already written on this frame, in CSS pixels. */
  head: number;
}

const HIDDEN_FADE = 0.42;
/** Up to the roof and down from it: how long it takes to be out of sight, in seconds, and how high that is (hexes). */
const CLIMBS = 0.45;
const FALLS = 0.28;
const ROOF = 7;
const size = WORLD_HEX;
/** HUD levels: bars, then what the screens add, then numbers on top. */
const LEVEL = { bars: 1, floaters: 6 } as const;
/** A shot leaves and lands at this height. */
const CHEST = size * 1.15;
/** Hits on one figure within this many seconds show as one number. */
const TOGETHER = 0.2;
/** How long a number rises over a head, in milliseconds. */
const FLOATER_MS = 1100;
/** A word rises this far, in pixels at normal size, and is out of the next one's way after so long. */
const WORD_RISE = 34;
const WORD_CLEARS = 300;
/** The one word that takes the place of all others. */
const DOWN = "down";
/** Text over the scene keeps to these sizes whatever the zoom. */
const textScale = (zoom: number): number => Math.max(0.8, Math.min(1.5, zoom));

export async function createFightRenderer(content: Content): Promise<FightRenderer> {
  const stage = createStage();
  const { canvas, hud, view } = stage;

  /** On the ground, from the floor up. */
  const reached = createReached();
  const under = createGroundPen(0.04, 2);
  const flashes = createGroundPen(0.045, 3);
  const rings = createGroundPen(0.05, 4);
  const over = createGroundPen(0.06, 5);
  const pens = [under, flashes, rings, over];
  for (const pen of pens) stage.add(pen.mesh);

  let model: FightModel | null = null;
  let positions: ReadonlyMap<UnitId, Placed> = new Map();
  let barsOn = true;
  let windups: ReadonlyMap<UnitId, Windup> = new Map();
  let camera: Camera = { x: 0, y: 0, zoom: 1 };
  let labels = new Map<UnitId, UnitLabel>();
  const tokens = new Map<UnitId, Token>();
  const bars: PlateRect[] = [];
  const rising: PlateRect[] = [];
  let anims: Anim[] = [];
  /** Floating texts over each unit, so that they stack instead of overlapping: by how many places each has to move up, and has. */
  const stacks = new Map<string, Array<{ up: number; shown: number; start: number }>>();
  /** The words drawn over heads this frame. */
  let words: Array<{ x: number; y: number; wide: number }> = [];
  let observer: ResizeObserver | null = null;

  // --- places ---------------------------------------------------------------

  function fit(): void {
    const host = canvas.parentElement;
    if (!host || host.clientWidth <= 0 || host.clientHeight <= 0) return;
    if (view.width !== host.clientWidth || view.height !== host.clientHeight)
      stage.resize(host.clientWidth, host.clientHeight);
    stage.look(camera, camera.zoom);
  }

  const toScene = (p: Point, height: number): { x: number; y: number; z: number } => ({
    x: p.x / size,
    y: height / size,
    z: p.y / size,
  });

  function fromPage(clientX: number, clientY: number): Point {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  /** The unit whose body a point of the canvas is on, but for the player's own, which is in the way more often than meant. */
  function unitUnder(at: Point): Token | undefined {
    const standing = [...tokens].flatMap(([id, token]) => {
      const unit = model?.combat.units[id];
      if (!token.figure || !unit || unit.downed || unit.role === "leader") return [];
      return [{ id, at: token.at, scale: token.figure.height / (size * 1.95) }];
    });
    return tokens.get(figureAt(view, at, standing) ?? "");
  }

  // --- kinds of magic --------------------------------------------------------

  const hand = new Vector3();
  const inks = new Map<string, Tones>();
  const lookOf = (content: Content, id: string | undefined) => {
    const { looks } = indexContent(content);
    return looks.get(id ?? "") ?? looks.get("steel") ?? content.looks[0]!;
  };
  function tonesOf(content: Content, id: string | undefined): Tones {
    const { core, color, edge } = lookOf(content, id);
    const key = core + color + edge;
    let tones = inks.get(key);
    if (!tones)
      inks.set(
        key,
        (tones = { core: new Color(core), color: new Color(color), edge: new Color(edge) }),
      );
    return tones;
  }
  /** Where there is floor in a fight. */
  let floor: { of: readonly string[]; keys: Set<string> } | null = null;
  const openIn = (m: FightModel | null) => {
    const of = m?.combat.arena.floor;
    if (of && floor?.of !== of) floor = { of, keys: new Set(of) };
    return ([x, z]: readonly [number, number]): boolean =>
      !of || floor!.keys.has(hexKey(pixelToHex(x * size, z * size, size)));
  };
  /** The rings of a long spell are arcane, whatever it calls down. */
  const ringsOf = (content: Content): string | undefined =>
    content.looks.find((l) => l.shape === "crescents")?.id;

  // --- figures ---------------------------------------------------------------

  function look(m: FightModel, unit: Unit): FigureSpec {
    const build =
      unit.kind === "character" ? m.party.find((b) => b.id === unit.sourceId) : undefined;
    return build
      ? characterFigure(m.content, build)
      : monsterFigure(
          m.content,
          unit.sourceId,
          eliteOf(m.content, unit),
          m.turns?.get(unit.id) ?? turnIn(m, unit),
        );
  }

  /** How far up it is, for one that climbed out of reach: 1 is out of sight. Null for everybody else. */
  function heightOf({ combat }: FightModel, unit: Unit): number | null {
    const body = combat.bodies[unit.id];
    if (!body?.aloft) return null;
    const rises = (combat.time - body.aloft.since) / CLIMBS;
    if (rises < 1) return Math.max(0, rises) ** 2;
    if (body.move?.id !== body.aloft.lands) return 1;
    return Math.min(1, Math.max(0, (body.move.hitsAt - combat.time) / FALLS));
  }

  /** All that is seen of one up there: its shadow, darker the sooner it comes down, with a rim that shows on a dark floor. */
  function drawShadow(m: FightModel, unit: Unit, token: Token, at: Point, up: number): void {
    const body = m.combat.bodies[unit.id]!;
    const { since, until, lands } = body.aloft!;
    const near = body.move?.id === lands ? 1 : (m.combat.time - since) / (until - since);
    const soon = Math.max(0, Math.min(1, near));
    const r = size * token.spec.scale * (0.75 + 0.25 * soon) * (0.6 + 0.4 * up);
    // It sways a little, as something that crawls.
    const sway = Math.sin(m.combat.time * 7) * size * 0.05 * up;
    const middle = { x: at.x + sway, y: at.y };
    for (const share of [1, 0.82, 0.6])
      rings.disc(middle, r * share, { color: 0x050308, alpha: 0.24 + 0.2 * soon });
    rings.ring(middle, r * 1.04, 3, { color: 0xffd9cf, alpha: 0.45 + 0.45 * soon });
  }

  /** Round a heap that will get up again: a pale ring that closes as its time comes. */
  function drawHeap({ combat }: FightModel, at: Point, heap: NonNullable<Body["fallen"]>): void {
    const { since, until } = heap;
    const t = Math.max(0, Math.min(1, (combat.time - since) / (until - since)));
    const r = size * 0.62;
    rings.disc(at, r, { color: PALE, alpha: 0.08 + 0.14 * t });
    rings.ring(at, r, 2, { color: PALE, alpha: 0.35 });
    rings.ring(at, r * (1.9 - 0.9 * t), 3, { color: PALE, alpha: 0.25 + 0.6 * t });
  }

  /** Puts a unit's figure in the scene for this frame, and its rings under it. */
  function drawUnit(m: FightModel, unit: Unit): void {
    const placed = positions.get(unit.id);
    if (!placed) return;
    let token = tokens.get(unit.id);
    if (!token)
      tokens.set(unit.id, (token = { spec: look(m, unit), figure: null, at: placed, head: 0 }));
    token.at = placed;
    if (m.hidden?.has(unit.id)) {
      token.figure = null;
      return;
    }
    const heap = m.combat.bodies[unit.id]?.fallen;
    const down = (unit.downed || Boolean(heap)) && !arriving.has(unit.id);
    const up = down ? null : heightOf(m, unit);
    if (up !== null) {
      drawShadow(m, unit, token, placed, up);
      if (up >= 1) {
        token.figure = null;
        return;
      }
    }
    token.figure = stage.figure(m.figures?.get(unit.id) ?? `unit:${unit.id}`, token.spec, {
      ...placed,
      windup: windups.get(unit.id) ?? null,
      guard: true,
      down,
      stunned: hasStatusFlag(unit, "stun"),
      fade: hasStatusFlag(unit, "hidden") && !unit.downed ? HIDDEN_FADE : 1,
      ...(up !== null && { high: up * ROOF * size }),
    });
    if (down && heap && !unit.downed) drawHeap(m, placed, heap);
    if (down || up !== null) return;
    const long = windups.get(unit.id)?.long;
    const palm = long && token.figure.magic(hand);
    if (long && palm) {
      const tones = tonesOf(m.content, long.look);
      stage.spells.gather(unit.id, {
        at: [palm.x, palm.y, palm.z],
        feet: [placed.x / size, placed.y / size],
        t: windups.get(unit.id)!.t,
        left: long.left,
        spot: long.spot && [long.spot.x / size, long.spot.y / size],
        radius: long.radius / size,
        open: openIn(m),
        tones,
        rings: tonesOf(m.content, ringsOf(m.content)),
      });
    }

    // Whose side it is on: a ring under its feet, with a beak where it looks.
    const part = unitPart(unit);
    const colors = tokenColors(unit.team, part);
    const elite = unit.tags.includes("elite");
    const r = size * 0.56 * Math.max(0.85, token.spec.scale);
    rings.disc(placed, r, { color: colors.fill, alpha: 0.3 });
    rings.ring(placed, r, elite ? 4 : 2.5, {
      color: elite ? THEME.elite : colors.edge,
      alpha: 0.95,
    });
    if (elite) {
      // A second ring breathes in the colour of what it does.
      const look = eliteOf(m.content, unit);
      const color = colorNumber(typeof look === "object" ? look.color : undefined, THEME.elite);
      const breath = 0.5 + 0.5 * Math.sin(m.combat.time * 4);
      rings.disc(placed, r * 1.35, { color, alpha: 0.22 + 0.12 * breath });
      rings.ring(placed, r * (1.28 + 0.1 * breath), 4, { color, alpha: 0.9 });
    }
    if (part === "leader") rings.ring(placed, r + 3.5, 2, { color: THEME.leaderRing, alpha: 0.95 });
    const tip = (angle: number, d: number): [number, number] => [
      placed.x + Math.cos(placed.angle + angle) * d,
      placed.y + Math.sin(placed.angle + angle) * d,
    ];
    rings.fill([...tip(0, r + size * 0.24), ...tip(0.4, r), ...tip(-0.4, r)], {
      color: 0xffffff,
      alpha: 0.9,
    });
    // A status that takes something away (stunned, rooted, provoked) rings it in its colour.
    const statuses = indexContent(m.content).statuses;
    let radius = r + size * 0.2;
    for (const s of unit.statuses) {
      if (!s.flags || s.flags.length === 0 || s.flags.includes("hidden")) continue;
      const color = colorNumber(statuses.get(s.status)?.color, 0xcccccc);
      rings.ring(placed, radius, 2.5, { color, alpha: 0.95 });
      radius += size * 0.11;
    }
    if (barsOn) writeBars(m, unit, token);
  }

  /** The health bar over a unit's head, with its statuses. */
  function writeBars(m: FightModel, unit: Unit, token: Token): void {
    const k = textScale(view.zoom);
    const head = worldToView(view, token.at, token.figure?.height ?? size * 2);
    const width = 34 * k;
    const height = Math.max(4, 4.5 * k);
    const y = head.y - 8 * k;
    const ratio = Math.min(1, (unit.hp + (arriving.get(unit.id) ?? 0)) / unit.maxHp);
    const tag = labels.get(unit.id)?.tag ?? "";
    const statuses = indexContent(m.content).statuses;
    const shown = unit.statuses.slice(0, 6);
    const dot = 7 * k;
    const named = unit.tags.includes("elite") && !unit.boss;
    token.head = 10 * k + (shown.length > 0 ? dot * 2.3 + 5 : 0) + (named ? 14 * k : 0);
    const wide = Math.max(width, shown.length * (dot * 2 + 4));
    bars.push({ x: head.x, bottom: y + height, w: wide, h: token.head - 8 * k + height });
    hud.add(LEVEL.bars, (pen) => {
      // A boss has its health across the top of the screen (boss.ts).
      if (!unit.boss) pen.bar({ x: head.x, y }, width, height, ratio, hpColor(ratio, unit.team));
      const middle = y + height / 2;
      if (named) {
        pen.star({ x: head.x - width / 2 - 8 * k, y: middle }, 6 * k, THEME.elite);
        const above = shown.length > 0 ? dot * 2.3 + 5 : 0;
        const at = { x: head.x, y: y - above - 8 * k };
        pen.text(unit.name, at, { size: 11 * k, color: THEME.elite, halo: 3 });
      }
      if (tag) {
        const at = { x: head.x + width / 2 + 7 * k, y: middle };
        pen.text(tag, at, { size: 11 * k, color: THEME.text, halo: 3 });
      }
      shown.forEach((s, i) => {
        const at = {
          x: head.x + (i - (shown.length - 1) / 2) * (dot * 2 + 4),
          y: y - dot * 1.3 - 3,
        };
        const status = statuses.get(s.status);
        if (status) drawBadge(pen, status, at, dot);
      });
    });
  }

  /** Ground on fire, frozen...: as its kind of magic (`look`) is drawn. */
  function drawGrounds(m: FightModel): void {
    const terrains = indexContent(m.content).terrains;
    const { arena, grounds, time } = m.combat;
    stage.spells.lie(
      grounds.map((ground) => {
        const at = toPixels(ground.at);
        const look = terrains.get(ground.ground)?.look;
        const rays = reached.rays(m.content, arena, at, ground.radius * UNIT);
        return {
          id: [ground.ground, ground.at.x, ground.at.y, ground.until].join(),
          at: [at.x / size, at.y / size] as const,
          radius: (ground.radius * UNIT) / size,
          rays: rays.map(({ angle, edge }) => ({ angle, edge: (edge * UNIT) / size })),
          shape: lookOf(m.content, look).shape,
          tones: tonesOf(m.content, look),
          left: ground.until - time,
        };
      }),
    );
  }

  // --- effects --------------------------------------------------------------

  function addAnim(duration: number, update: (t: number) => void): void {
    anims.push({ start: performance.now(), duration, update });
  }

  /**
   * Text that rises over a unit and fades: words above its head, numbers `beside` it (1: to the
   * right), so that its face stays free, or in a crowd over its health bar (0). Numbers stack
   * upwards; words come one at a time, each once the one before has risen out of its way.
   */
  function say(id: UnitId, text: string, color: number, scale = 1, beside?: 1 | -1 | 0): void {
    const token = tokens.get(id);
    if (!token?.figure) return;
    const word = beside === undefined;
    const pile = stacks.get(`${id}${beside}`) ?? [];
    stacks.set(`${id}${beside}`, pile);
    const now = performance.now();
    const own = { up: 0, shown: 0, start: now };
    if (!word) {
      // The newest is the lowest; those before it move up to make room.
      for (const text of pile) text.up += 1;
    } else if (text === DOWN) pile.length = 0;
    else own.start = Math.max(now, (pile.at(-1)?.start ?? -Infinity) + WORD_CLEARS);
    pile.push(own);
    const { height } = token.figure;
    addAnim(own.start - now + FLOATER_MS, () => {
      const t = Math.min(1, (performance.now() - own.start) / FLOATER_MS);
      // Not yet its turn, or "down" took its place.
      if (t < 0 || !pile.includes(own)) return;
      const k = textScale(view.zoom);
      const p = worldToView(view, token.at, height * (beside ? 0.78 : 1));
      const x = p.x + (beside ?? 0) * (31 + 4.5 * scale * text.length) * k;
      const above = beside ? 0 : token.head + 16 * k;
      own.shown += (own.up - own.shown) * 0.35;
      if (t >= 1) pile.splice(pile.indexOf(own), 1);
      const whole = word ? WORD_RISE : 14;
      const rise = whole * (1 - (1 - t) * (1 - t));
      let y = p.y - above - (own.shown * 19 + rise) * k;
      const wide = 4.6 * scale * k * text.length;
      if (!beside) {
        // Over somebody who stands close by there may be another one: this one goes above it.
        for (const w of [...words].sort((a, b) => b.y - a.y))
          if (Math.abs(w.x - x) < w.wide + wide && Math.abs(w.y - y) < 17 * k) y = w.y - 17 * k;
        words.push({ x, y, wide });
      }
      const high = 8 * scale * k;
      // Nearly gone, it needs no room any more.
      if (t < 0.85)
        rising.push({ x, bottom: y + rise * k + high, w: wide * 2, h: whole * k + high * 2 });
      const alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      hud.add(LEVEL.floaters, (pen) =>
        pen.text(text, { x, y }, { size: 15 * scale * k, color, weight: 800, halo: 4, alpha }),
      );
    });
  }

  /**
   * Where a number about somebody goes: beside them, away from whoever stands nearest on the
   * screen, or over them (0) when there is somebody on both sides.
   */
  function sideOf(id: UnitId): 1 | -1 | 0 {
    const at = tokens.get(id)?.at;
    if (!at) return 1;
    const here = worldToView(view, at, 0);
    const k = textScale(view.zoom);
    let nearest = Infinity;
    let side: 1 | -1 = 1;
    const taken = new Set<number>();
    for (const [other, token] of tokens) {
      if (other === id || !token.figure) continue;
      const p = worldToView(view, token.at, 0);
      const [dx, dy] = [p.x - here.x, p.y - here.y];
      const far = Math.hypot(dx, dy);
      const toward = dx > 0 ? 1 : -1;
      if (far < nearest) {
        nearest = far;
        side = toward > 0 ? -1 : 1;
      }
      if (Math.abs(dx) > 14 * k && Math.abs(dx) < 68 * k && Math.abs(dy) < 42 * k)
        taken.add(toward);
    }
    if (!taken.has(side)) return side;
    return taken.has(-side) ? 0 : (-side as 1 | -1);
  }

  /** Before somebody's chest, on the side the camera sees. */
  function chestOf(id: UnitId): Place | null {
    const token = tokens.get(id);
    if (!token?.figure) return null;
    const { x, y } = token.at;
    const high = (token.figure.height / size) * 0.58;
    return [x / size - AWAY.x * 0.45, high, y / size - AWAY.y * 0.45];
  }

  /** What was shot at somebody and has not arrived: they still have that health. */
  const arriving = new Map<UnitId, number>();

  /** What each one lost in the last moment, shown as one number once the blow itself has been seen. */
  const tallies = new Map<UnitId, { amount: number; most: number; color: number; down: boolean }>();

  /** Adds to a tally; the first one opens it for `wait` seconds, or long enough for quick blows to add up. */
  function tally(id: UnitId, wait: number) {
    let sum = tallies.get(id);
    if (!sum) {
      const opened = (sum = {
        amount: 0,
        most: 0,
        color: 0,
        down: false,
      });
      tallies.set(id, opened);
      addAnim(Math.max(wait, TOGETHER) * 1000, (t) => {
        if (t < 1) return;
        tallies.delete(id);
        const { amount, color } = opened;
        if (amount > 0) say(id, `-${formatNumber(amount)}`, color, 1.25, sideOf(id));
        if (opened.down) say(id, DOWN, THEME.down);
      });
    }
    return sum;
  }

  function animate(event: CombatEvent, wait: number, blow?: StruckWith): void {
    switch (event.type) {
      case "damaged": {
        const sum = tally(event.unit, wait);
        sum.amount += event.amount;
        if (event.amount > sum.most) {
          sum.most = event.amount;
          sum.color = damageColor(event.kind);
        }
        const { magic, heavy = false, flight = 0, lasting } = blow ?? {};
        if (lasting) return;
        const { unit, amount, source } = event;
        const land = () => {
          const [on, by] = [positions.get(unit), source && positions.get(source)];
          const figure = tokens.get(unit)?.figure;
          figure?.struck({
            color: magic ? colorNumber(lookOf(model?.content ?? content, magic).core, PALE) : PALE,
            heavy,
            from: on && by && source !== unit ? Math.atan2(by.y - on.y, by.x - on.x) : undefined,
            own: model?.combat.units[unit]?.role === "leader",
          });
          figure?.play("hit");
        };
        if (flight <= 0) return land();
        arriving.set(unit, (arriving.get(unit) ?? 0) + amount);
        addAnim(flight * 1000, (t) => {
          if (t < 1) return;
          const left = (arriving.get(unit) ?? 0) - amount;
          if (left > 0) arriving.set(unit, left);
          else arriving.delete(unit);
          land();
        });
        return;
      }
      case "healed":
        say(event.unit, `+${formatNumber(event.amount)}`, THEME.heal, 1.25, sideOf(event.unit));
        tokens
          .get(event.unit)
          ?.figure?.struck({ color: MENDED, heavy: false, own: false, healed: true });
        return;
      case "downed":
        tally(event.unit, wait).down = true;
        return;
      case "paidOff": {
        // Shown on whoever carried the setup (D28).
        const [helper] = (event.with ?? []).flatMap((id) => labels.get(id)?.name ?? []);
        say(event.on, helper ? `With ${helper}!` : "Payoff!", THEME.payoff, 1.05);
        const at = tokens.get(event.on)?.at;
        if (!at) return;
        stage.particles.burst(toScene(at, 4), 26, {
          speed: 0.5,
          up: 2.4,
          spread: 1.1,
          life: 0.75,
          size: 0.3,
          color: THEME.payoff,
          gravity: 1.5,
          alpha: 0.8,
        });
        addAnim(500, (t) =>
          flashes.disc(at, UNIT * (0.5 + 0.3 * t), { color: THEME.payoff, alpha: 0.6 * (1 - t) }),
        );
        return;
      }
      default:
    }
  }

  /** A companion joins in with the player: a ring under its feet, in the colour of payoffs. */
  function joins(id: UnitId, on: UnitId, skill?: string): void {
    const at = tokens.get(id)?.at;
    if (!at) return;
    say(id, skill ? `${skill}!` : "With you!", THEME.payoff, 1);
    tie(id, on, THEME.payoff);
    addAnim(450, (t) => {
      const now = tokens.get(id)?.at ?? at;
      flashes.disc(now, UNIT * (0.75 - 0.25 * t), { color: THEME.payoff, alpha: 0.55 * (1 - t) });
    });
  }

  function tie(from: UnitId, to: UnitId, color: number): void {
    addAnim(550, (t) => {
      const a = tokens.get(from)?.at;
      const b = tokens.get(to)?.at;
      if (!a || !b) return;
      // It runs from the one to the other, then fades.
      const share = Math.min(1, t * 3);
      const tip = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
      flashes.line(a, tip, UNIT * 0.09, { color, alpha: 0.7 * (1 - t) });
    });
  }

  /** What bursts on the floor at a place. */
  function blastAt(
    at: Point,
    from: Point,
    radius: number,
    look: string | undefined,
    quiet: boolean,
  ): void {
    const content_ = model?.content ?? content;
    const spot = (p: Point): [number, number] => [p.x / size, p.y / size];
    const kind = { shape: lookOf(content_, look).shape, tones: tonesOf(content_, look) };
    const floored = openIn(model);
    const seen = model && reached.from(content_, model.combat.arena, at, radius);
    const open = (p: readonly [number, number]) =>
      floored(p) && (!seen || seen({ x: p[0] * size, y: p[1] * size }));
    stage.spells.burst(spot(at), spot(from), radius / size, kind, quiet, open);
  }

  // --- frame ----------------------------------------------------------------

  stage.lastly((deltaMs) => {
    stage.look(camera, camera.zoom);
    const seconds = Math.min(deltaMs, 100) / 1000;
    flashes.clear();
    rings.clear();
    if (model) {
      drawGrounds(model);
      bars.length = 0;
      for (const unit of Object.values(model.combat.units)) drawUnit(model, unit);
    }
    const time = performance.now();
    const running = anims;
    words = [];
    rising.length = 0;
    anims = [];
    for (const anim of running) {
      const t = Math.min(1, (time - anim.start) / anim.duration);
      anim.update(t);
      if (t < 1) anims.push(anim);
    }
    for (const pen of pens) pen.flush();
  });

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
        ...party.map((build) => characterFigure(content, build)),
        ...monsters.map(({ id, elite, turn }) => monsterFigure(content, id, elite, turn)),
      ]),

    setModel(next) {
      if (next) {
        const count = Object.keys(next.combat.units).length;
        if (!model || count !== Object.keys(model.combat.units).length)
          labels = unitLabels(Object.values(next.combat.units));
      } else {
        tokens.clear();
        stacks.clear();
        tallies.clear();
        anims = [];
        arriving.clear();
        positions = new Map();
        windups = new Map();
        under.clear();
        over.clear();
      }
      model = next;
    },

    setPositions(next) {
      positions = next;
    },
    setWindups(next) {
      windups = next;
    },
    setBars(on) {
      barsOn = on;
    },
    setTimeScale(scale) {
      stage.timeScale = scale;
    },
    setCamera(next) {
      camera = next;
      stage.look(camera, camera.zoom);
    },
    screenSize: () => ({ width: view.width, height: view.height }),

    groundAt: (clientX, clientY) => viewToWorld(view, fromPage(clientX, clientY)),
    pointAt(clientX, clientY) {
      const p = fromPage(clientX, clientY);
      const { x, y } = unitUnder(p)?.at ?? viewToWorld(view, p);
      return { x, y };
    },
    pagePoint(at) {
      const rect = canvas.getBoundingClientRect();
      const p = worldToView(view, at);
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    bars,
    rising,
    headPoint(id) {
      const token = tokens.get(id);
      if (!token?.figure) return null;
      const head = worldToView(view, token.at, token.figure.height);
      return { x: head.x, y: head.y - token.head };
    },

    pens: { under, over },
    stage,
    gesture: (id, gesture, seconds, nth) => tokens.get(id)?.figure?.play(gesture, seconds, nth),

    shoot(from, to, { look, missile, size: bulk, hit, through }) {
      const token = tokens.get(from);
      if (!token?.figure) return 0;
      const content_ = model?.content ?? content;
      const { x, y } = token.at;
      const angle = Math.atan2(to.y - y, to.x - x);
      const far = Math.hypot(to.x - x, to.y - y) / size;
      // It leaves in front of whoever shoots, and lands on the near side.
      const start = Math.min(0.75, far * 0.3);
      const stop = Math.max(start + 0.1, far - (hit ? 0.3 : 0));
      const at = (d: number): Place => [
        x / size + Math.cos(angle) * d,
        CHEST / size,
        y / size + Math.sin(angle) * d,
      ];
      if (through) {
        const tones = tonesOf(content_, look);
        stage.spells.strike(at(start), at(far), tones, bulk < 1);
        for (const id of through) {
          const chest = chestOf(id);
          const { shape } = lookOf(content_, look);
          const way: Place = [Math.cos(angle), 0, Math.sin(angle)];
          if (chest) stage.spells.land(chest, way, bulk, { shape, tones });
        }
        return 0;
      }
      const [speed, longest] = missile ? [42, 0.2] : [26, 0.3];
      const life = Math.max(0.07, Math.min(longest, (stop - start) / speed));
      const kind = lookOf(content_, look);
      stage.spells.shoot({
        from: at(start),
        to: at(stop),
        life,
        tones: tonesOf(content_, look),
        shape: missile ?? kind.shape,
        size: bulk,
        hits: hit !== undefined,
      });
      return life;
    },

    bite(on, { look, heavy, quiet }) {
      const at = chestOf(on);
      const tones = tonesOf(model?.content ?? content, look);
      if (at) stage.spells.bite(at, { tones, heavy, quiet });
    },

    aid(on, look, quiet, closes) {
      const token = tokens.get(on);
      if (!token?.figure) return;
      const content_ = model?.content ?? content;
      stage.spells.aid({
        feet: () => [token.at.x / size, token.at.y / size],
        height: token.figure.height / size,
        shape: lookOf(content_, look).shape,
        tones: tonesOf(content_, look),
        quiet,
        closes,
      });
    },

    setBack: (id) => stage.spells.setBack(id),

    streak(by, degrees, { look, ...style }) {
      const half = (degrees * Math.PI) / 360;
      const figure = tokens.get(by)?.figure;
      if (figure)
        stage.trails.follow(figure, {
          tones: tonesOf(model?.content ?? content, look),
          half,
          ...style,
        });
    },

    sweep(at, reach, degrees, { look, ...style }) {
      const tones = tonesOf(model?.content ?? content, look);
      const spot = [at.x / size, at.y / size] as const;
      const half = (degrees * Math.PI) / 360;
      stage.spells.sweep(spot, at.angle, reach / size, half, { tones, ...style });
    },
    land(on, from, look, bulk) {
      const at = chestOf(on);
      if (!at) return;
      const content_ = model?.content ?? content;
      const way: Place = [at[0] - from.x / size, 0, at[2] - from.y / size];
      const { shape } = lookOf(content_, look);
      stage.spells.land(at, way, bulk, { shape, tones: tonesOf(content_, look) });
    },
    star(on, { look, ...style }) {
      const at = chestOf(on);
      const tones = tonesOf(model?.content ?? content, look);
      if (at) stage.spells.star(at, { tones, ...style });
    },

    blast(at, from, radius, look, quiet, wait = 0) {
      if (wait <= 0) blastAt(at, from, radius, look, quiet);
      else
        addAnim(wait * 1000, (t) => {
          if (t >= 1) blastAt(at, from, radius, look, quiet);
        });
    },

    rain(at, radius, look, arrow) {
      const content_ = model?.content ?? content;
      const floored = openIn(model);
      const tones = tonesOf(content_, look);
      const { shape } = lookOf(content_, look);
      for (let i = 0; i < RAIN; i++) {
        // Spread evenly, whatever chance says: a turn of the golden angle for each.
        const a = i * 2.4 + Math.random();
        const far = (radius / size) * Math.sqrt((i + 0.5) / RAIN) * 0.95;
        const x = at.x / size + Math.cos(a) * far;
        const z = at.y / size + Math.sin(a) * far;
        if (!floored([x, z])) continue;
        addAnim(1 + Math.random() * 130, (t) => {
          if (t < 1) return;
          stage.spells.shoot({
            from: [x - 1.1, RAIN_HEIGHT, z - 0.5],
            to: [x, 0.08, z],
            life: 0.16,
            tones,
            shape: arrow ? "arrow" : shape,
            size: 0.8,
            hits: false,
          });
        });
      }
    },

    say,
    animate,
    joins,
    tie,
    onFrame: (draw) => stage.onFrame(draw),
  };
}
