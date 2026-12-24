/**
 * A fight in the 3D scene: figures for the units, the rings and grounds under
 * them, and the short effects that show a blow. It draws what it is given and
 * knows no rules. The place itself (a single fight's room, a run's dungeon)
 * is built by the screens. Points are world pixels (scene/iso.ts).
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import {
  hasStatusFlag,
  hexKey,
  type CombatEvent,
  type CombatState,
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";
import { Color, Vector3 } from "three";
import { statusName } from "../describe.ts";
import { unitLabels, unitPart, type UnitLabel } from "../labels.ts";
import { pixelToHex, type Point } from "../layout.ts";
import { characterFigure, monsterFigure, type FigureSpec } from "../scene/appearance.ts";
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
import { createGroundPen, type GroundPen } from "../scene/pen.ts";
import type { Gesture } from "../scene/pose.ts";
import { createStage, type Stage } from "../scene/stage.ts";
import { PALE } from "../scene/struck.ts";
import { colorNumber, formatNumber } from "../text.ts";
import { damageColor, hpColor, THEME, tokenColors } from "../theme.ts";

export interface FightModel {
  content: Content;
  combat: CombatState;
  /** The builds of the characters in the fight: what each of them looks like. */
  party: readonly CharacterBuild[];
  /** Units not drawn: the monsters the party cannot see. */
  hidden?: ReadonlySet<UnitId>;
  /** The figures the units already had outside the fight (in a run), by the stage's key. */
  figures?: ReadonlyMap<UnitId, string>;
}

/** Where a unit is drawn, and where it looks (radians). */
export type Placed = Point & { angle: number };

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
export interface StruckWith {
  heavy: boolean;
  /** The kind of magic, if it was magic. */
  magic?: string;
}

/** How a blow is drawn. */
export interface BlowStyle {
  look: string | undefined;
  heavy: boolean;
  /** Not the player's own: smaller. */
  quiet: boolean;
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
  /** Pens for the fight's own drawings on the ground, under the units' rings and over them. */
  readonly pens: { under: GroundPen; over: GroundPen };
  /** The 3D scene itself: the screens build their places there. */
  readonly stage: Stage;
  /** A unit's figure makes a movement once, in its own time or in `seconds`. */
  gesture(id: UnitId, gesture: Gesture, seconds?: number): void;
  /** An arrow or a bolt of light flies between two points. */
  shoot(from: Point, to: Point, arrow: boolean, look?: string): void;
  /** The ground bursts within `radius` of a point; whoever did it stands at `from`. */
  blast(at: Point, from: Point, radius: number, look?: string): void;
  /** A blade sweeps round `at`, `reach` (world pixels) far. */
  sweep(at: Placed, reach: number, degrees: number, style: BlowStyle): void;
  /** A blow lands on somebody. */
  star(on: UnitId, style: BlowStyle): void;
  /** Whoever casts a long spell was struck. */
  setBack(id: UnitId): void;
  /** A floating text over a unit. */
  say(id: UnitId, text: string, color: number, scale?: number): void;
  /**
   * Plays back what an event did to somebody: numbers over their head, a flash, a flinch.
   * `wait`: how long its number holds back, in seconds. `blow`: what they were struck with.
   */
  animate(event: CombatEvent, wait: number, blow?: StruckWith): void;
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
const size = WORLD_HEX;
/** HUD levels: bars, then what the screens add, then numbers on top. */
const LEVEL = { bars: 1, floaters: 6 } as const;
/** A shot leaves and lands at this height. */
const CHEST = size * 1.15;
/** Scene units a second. */
const SHOT_SPEED = 13;
/** How long a number rises over a head, in milliseconds. */
const FLOATER_MS = 1100;
/** Motes a burning or frozen place gives off in a second. */
const MOTES = 9;
/** Text over the scene keeps to these sizes whatever the zoom. */
const textScale = (zoom: number): number => Math.max(0.8, Math.min(1.5, zoom));

export async function createFightRenderer(content: Content): Promise<FightRenderer> {
  const stage = createStage();
  const { canvas, hud, view } = stage;

  /** On the ground, from the floor up. */
  const grounds = createGroundPen(0.03, 1);
  const under = createGroundPen(0.04, 2);
  const flashes = createGroundPen(0.045, 3);
  const rings = createGroundPen(0.05, 4);
  const over = createGroundPen(0.06, 5);
  const pens = [grounds, under, flashes, rings, over];
  for (const pen of pens) stage.add(pen.mesh);

  let model: FightModel | null = null;
  let positions: ReadonlyMap<UnitId, Placed> = new Map();
  let windups: ReadonlyMap<UnitId, Windup> = new Map();
  let camera: Camera = { x: 0, y: 0, zoom: 1 };
  let labels = new Map<UnitId, UnitLabel>();
  const tokens = new Map<UnitId, Token>();
  let anims: Anim[] = [];
  let shots: Shot[] = [];
  /** Recent floating texts per unit, so that they stack instead of overlapping. */
  const stacks = new Map<UnitId, { time: number; count: number }>();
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
      : monsterFigure(m.content, unit.sourceId, unit.tags.includes("elite"));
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
    token.figure = stage.figure(m.figures?.get(unit.id) ?? `unit:${unit.id}`, token.spec, {
      ...placed,
      windup: windups.get(unit.id) ?? null,
      guard: true,
      down: unit.downed,
      stunned: hasStatusFlag(unit, "stun"),
      fade: hasStatusFlag(unit, "hidden") && !unit.downed ? HIDDEN_FADE : 1,
    });
    if (unit.downed) return;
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
    writeBars(m, unit, token);
  }

  /** The health bar over a unit's head, with its statuses. */
  function writeBars(m: FightModel, unit: Unit, token: Token): void {
    const k = textScale(view.zoom);
    const head = worldToView(view, token.at, token.figure?.height ?? size * 2);
    const width = 34 * k;
    const height = Math.max(4, 4.5 * k);
    const y = head.y - 8 * k;
    const ratio = unit.hp / unit.maxHp;
    const tag = labels.get(unit.id)?.tag ?? "";
    const statuses = indexContent(m.content).statuses;
    const shown = unit.statuses.slice(0, 6);
    const dot = 6 * k;
    token.head = 10 * k + (shown.length > 0 ? dot * 2 + 3 : 0);
    hud.add(LEVEL.bars, (pen) => {
      pen.bar({ x: head.x, y }, width, height, ratio, hpColor(ratio, unit.team));
      const middle = y + height / 2;
      if (unit.tags.includes("elite"))
        pen.star({ x: head.x - width / 2 - 8 * k, y: middle }, 6 * k, THEME.elite);
      if (tag) {
        const at = { x: head.x + width / 2 + 7 * k, y: middle };
        pen.text(tag, at, { size: 11 * k, color: THEME.text, halo: 3 });
      }
      shown.forEach((s, i) => {
        const at = {
          x: head.x + (i - (shown.length - 1) / 2) * (dot * 2 + 2.5),
          y: y - dot - 4,
        };
        pen.dot(at, dot, colorNumber(statuses.get(s.status)?.color, 0xcccccc));
        const letter = statusName(m.content, s.status).slice(0, 1).toUpperCase();
        pen.text(letter, at, { size: dot * 1.4, color: 0x000000, weight: 800 });
      });
    });
  }

  /** Ground on fire, frozen...: its colour on the floor, and motes rising from it. */
  function drawGrounds(m: FightModel, seconds: number): void {
    const terrains = indexContent(m.content).terrains;
    for (const ground of m.combat.grounds) {
      const color = colorNumber(terrains.get(ground.ground)?.color, 0x999999);
      const at = toPixels(ground.at);
      const radius = ground.radius * UNIT;
      grounds.disc(at, radius, { color, alpha: 0.32 });
      grounds.ring(at, radius, 2.5, { color, alpha: 0.85 });
      if (Math.random() > seconds * MOTES * stage.timeScale) continue;
      const angle = Math.random() * Math.PI * 2;
      const away = radius * Math.sqrt(Math.random());
      stage.particles.add({
        ...toScene({ x: at.x + Math.cos(angle) * away, y: at.y + Math.sin(angle) * away }, 2),
        vy: 0.7,
        life: 1.1,
        size: 0.22,
        color,
        alpha: 0.8,
      });
    }
  }

  // --- effects --------------------------------------------------------------

  function addAnim(duration: number, update: (t: number) => void): void {
    anims.push({ start: performance.now(), duration, update });
  }

  /** Text that rises over a unit and fades. Texts on the same unit stack upwards, a few at most. */
  function say(id: UnitId, text: string, color: number, scale = 1): void {
    const token = tokens.get(id);
    if (!token?.figure) return;
    const time = performance.now();
    const stack = stacks.get(id);
    const slot = stack && time - stack.time < FLOATER_MS * 0.6 ? (stack.count + 1) % 5 : 0;
    stacks.set(id, { time, count: slot });
    const { height } = token.figure;
    addAnim(FLOATER_MS, (t) => {
      const k = textScale(view.zoom);
      const p = worldToView(view, token.at, height * 0.8);
      const y = p.y - slot * 16 * k - 24 * k * (1 - (1 - t) * (1 - t));
      const alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      hud.add(LEVEL.floaters, (pen) =>
        pen.text(text, { x: p.x, y }, { size: 15 * scale * k, color, weight: 800, halo: 4, alpha }),
      );
    });
  }

  function flash(id: UnitId, color: number): void {
    tokens.get(id)?.figure?.flash(color, 0.26);
  }

  /** What each one lost in the last moment, shown as one number once the blow itself has been seen. */
  const tallies = new Map<UnitId, { amount: number; most: number; color: number; down: boolean }>();

  /** Adds to a tally; the first one opens it for `wait` seconds. */
  function tally(id: UnitId, wait: number) {
    let sum = tallies.get(id);
    if (!sum) {
      const opened = (sum = { amount: 0, most: 0, color: 0, down: false });
      tallies.set(id, opened);
      addAnim(wait * 1000, (t) => {
        if (t < 1) return;
        tallies.delete(id);
        if (opened.amount > 0) say(id, `-${formatNumber(opened.amount)}`, opened.color, 1.25);
        if (opened.down) say(id, "down", THEME.down);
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
        const figure = tokens.get(event.unit)?.figure;
        const { magic } = blow ?? {};
        figure?.struck({
          color: magic ? colorNumber(lookOf(model?.content ?? content, magic).core, PALE) : PALE,
          heavy: blow?.heavy === true,
          own: model?.combat.units[event.unit]?.role === "leader",
        });
        figure?.play("hit");
        return;
      }
      case "healed":
        say(event.unit, `+${formatNumber(event.amount)}`, THEME.heal, 1.25);
        flash(event.unit, THEME.heal);
        return;
      case "downed":
        tally(event.unit, wait).down = true;
        return;
      case "paidOff": {
        // Shown on whoever carried the setup (D28).
        say(event.on, "payoff!", THEME.payoff, 1.05);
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
        stage.particles.burst(end, 14, { speed: 1.6, life: 0.4, size: 0.28, color: shot.color });
        stage.glow([end.x, end.y, end.z], shot.color, 2.2, 0.35);
      }
    }
  }

  // --- frame ----------------------------------------------------------------

  stage.lastly((deltaMs) => {
    stage.look(camera, camera.zoom);
    const seconds = Math.min(deltaMs, 100) / 1000;
    grounds.clear();
    flashes.clear();
    rings.clear();
    if (model) {
      drawGrounds(model, seconds);
      for (const unit of Object.values(model.combat.units)) drawUnit(model, unit);
    }
    const time = performance.now();
    const running = anims;
    anims = [];
    for (const anim of running) {
      const t = Math.min(1, (time - anim.start) / anim.duration);
      anim.update(t);
      if (t < 1) anims.push(anim);
    }
    moveShots(seconds * stage.timeScale);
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
        ...monsters.map(({ id, elite }) => monsterFigure(content, id, elite)),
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
        shots = [];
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
    headPoint(id) {
      const token = tokens.get(id);
      if (!token?.figure) return null;
      const head = worldToView(view, token.at, token.figure.height);
      return { x: head.x, y: head.y - token.head };
    },

    pens: { under, over },
    stage,
    gesture: (id, gesture, seconds) => tokens.get(id)?.figure?.play(gesture, seconds),

    shoot(from, to, arrow, look) {
      const far = Math.hypot(to.x - from.x, to.y - from.y) / size;
      const life = Math.max(0.08, far / SHOT_SPEED);
      shots.push({
        from,
        to,
        age: 0,
        life,
        color: arrow
          ? 0xfff0c8
          : colorNumber(look && model ? lookOf(model.content, look).color : undefined, 0x9fc4ff),
        arrow,
      });
    },

    setBack: (id) => stage.spells.setBack(id),

    sweep(at, reach, degrees, { look, heavy, quiet }) {
      const tones = tonesOf(model?.content ?? content, look);
      stage.spells.sweep(
        [at.x / size, at.y / size],
        at.angle,
        reach / size,
        (degrees * Math.PI) / 360,
        { tones, heavy, quiet },
      );
    },
    star(on, { look, heavy, quiet }) {
      const token = tokens.get(on);
      if (!token?.figure) return;
      // On the side the camera sees.
      const { x, y } = token.at;
      const high = (token.figure.height / size) * 0.58;
      const tones = tonesOf(model?.content ?? content, look);
      stage.spells.star([x / size - AWAY.x * 0.45, high, y / size - AWAY.y * 0.45], {
        tones,
        heavy,
        quiet,
      });
    },

    blast(at, from, radius, look) {
      const content_ = model?.content ?? content;
      const kind = lookOf(content_, look);
      if (kind.shape === "tongues") {
        const spot = (p: Point): [number, number] => [p.x / size, p.y / size];
        stage.spells.burst(
          spot(at),
          spot(from),
          radius / size,
          tonesOf(content_, look),
          openIn(model),
        );
        return;
      }
      // The other kinds are yet to be drawn: sparks in their colour.
      const color = colorNumber(kind.color, 0xffffff);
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
        const r = radius * Math.min(1, 0.4 + t * 1.8);
        flashes.disc(at, r, { color, alpha: 0.6 * (1 - t) });
        flashes.ring(at, r, 6, { color: 0xffffff, alpha: 0.8 * (1 - t) });
      });
    },

    say,
    animate,
    onFrame: (draw) => stage.onFrame(draw),
  };
}
