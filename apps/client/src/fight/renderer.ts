/**
 * The arena in PixiJS: hexes, walls, terrain, highlights, unit tokens and the
 * short animations that play an event back. It draws what it is given and
 * knows no rules.
 */
// Before anything else from Pixi: it makes Pixi build its shaders without
// `new Function`, so the client runs under a content security policy that
// forbids eval (an embedded frame).
import "pixi.js/unsafe-eval";
import { Application, Container, Graphics, Text } from "pixi.js";
import { indexContent, type Content } from "@dungeonsurge/content";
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
  type Unit,
  type UnitId,
} from "@dungeonsurge/core";
import { resourceInfo, skillName, statusName } from "../describe.ts";
import type { Highlights } from "../highlights.ts";
import { unitLabels, type UnitLabel } from "../labels.ts";
import {
  alongPath,
  facingAngle,
  fitHexSize,
  hexCorners,
  hexToPixel,
  pixelToHex,
  type Point,
} from "../layout.ts";
import type { AnyEvent } from "../log.ts";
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
}

/**
 * A camera over a bigger world (the dungeon of a run): hexes keep one size,
 * the view follows a point and zooms. The arena (a fight in place) is drawn
 * at `offset`, the pixel of its centre hex in the world's pixels. Without a
 * camera the arena fills the canvas, centred (the sandbox).
 */
export interface RendererCamera {
  /** Hex size in world pixels. */
  size: number;
  /** The world pixel at the middle of the canvas. */
  x: number;
  y: number;
  zoom: number;
  /** Where the arena's (0, 0) hex is, in world pixels. */
  offset: Point;
  /** Draw the arena's own floor and walls (false: the world draws them). */
  grid: boolean;
}

export interface ArenaRenderer extends Animator {
  /** Moves the canvas into `host` and keeps it the size of `host`. */
  mount(host: HTMLElement): void;
  setModel(model: ArenaModel | null): void;
  /** The arena hex under a point of the page, or null outside the arena. */
  hexAt(clientX: number, clientY: number): Hex | null;
  /** Where a hex is on the page: for scripted clicks. */
  hexCenter(hex: Hex): Point;
  setCursor(cursor: string): void;
  /**
   * Action combat: where to draw each unit between hex centres, in pixels of
   * the arena (`hexSize`), instead of at its hex. Null draws units on their hexes.
   */
  setPositions(positions: ReadonlyMap<UnitId, Point> | null): void;
  /** Pixels from one hex's centre to the next is `hexSize() * sqrt(3)`. */
  hexSize(): number;
  /** A point of the page in arena pixels (origin at the centre hex), or null with no arena shown. */
  pointAt(clientX: number, clientY: number): Point | null;
  /** The page point of an arena pixel: for scripted mouse moves. */
  pagePoint(at: Point): Point;
  /**
   * Layers for drawings of the screen's own. `under` and `over`: in arena
   * pixels, under the tokens and over them (cleared with the model).
   * `ground` and `sky`: in world pixels (the camera's), under the whole arena
   * and over it; the screen that fills them empties them.
   */
  readonly layers: { under: Container; over: Container; ground: Container; sky: Container };
  /** Follow a bigger world with a camera, or null to fit the arena to the canvas. */
  setCamera(camera: RendererCamera | null): void;
  /** A point of the page in world pixels (the camera's), with or without an arena. */
  worldPointAt(clientX: number, clientY: number): Point;
  /** The page point of a world pixel. */
  worldPagePoint(at: Point): Point;
  /** The canvas size in CSS pixels. */
  screenSize(): { width: number; height: number };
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

interface Token {
  root: Container;
  body: Graphics;
  bars: Graphics;
  /** Status letters over the dots (action combat). */
  letters: Text[];
  flash: Graphics;
  label: Text;
  tag: Text;
  signature: string;
  /** Where to draw the token instead of its hex, while it walks or is pushed. */
  override: Point | null;
  dx: number;
  dy: number;
}

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const PADDING = 14;
/** How see-through a token is: a downed unit, a hidden one. */
const DOWNED_ALPHA = 0.28;
const HIDDEN_ALPHA = 0.42;

export async function createArenaRenderer(): Promise<ArenaRenderer> {
  const app = new Application();
  await app.init({
    background: THEME.background,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    width: 800,
    height: 600,
  });
  const canvas = app.canvas;
  canvas.classList.add("arena-canvas");

  /** The camera's space (world pixels): the ground, the arena, the sky. */
  const scene = new Container();
  const ground = new Container();
  const sky = new Container();
  /** The arena, in arena pixels (origin at its centre hex). */
  const world = new Container();
  const grid = new Graphics();
  const terrain = new Graphics();
  const marks = new Graphics();
  const flashes = new Container();
  const ring = new Graphics();
  const tokenLayer = new Container();
  tokenLayer.sortableChildren = true;
  /** Small texts that belong to the highlights: a hex's move cost, a strike's odds. */
  const notes = new Container();
  const effects = new Container();
  const under = new Container();
  const over = new Container();
  world.addChild(grid, terrain, marks, under, flashes, ring, tokenLayer, over, notes, effects);
  /** Action combat: unit positions between hex centres (`setPositions`). */
  let positions: ReadonlyMap<UnitId, Point> | null = null;
  const banner = new Text({
    text: "",
    style: {
      fontFamily: FONT,
      fontSize: 34,
      fontWeight: "700",
      fill: 0xffffff,
      stroke: { color: 0x000000, width: 5 },
    },
  });
  banner.anchor.set(0.5);
  banner.alpha = 0;
  scene.addChild(ground, world, sky);
  app.stage.addChild(scene, banner);
  let camera: RendererCamera | null = null;

  const tokens = new Map<UnitId, Token>();
  const notePool: Text[] = [];
  let notesUsed = 0;
  let anims: Anim[] = [];
  /** Recent floating texts per anchor, so that they stack instead of overlapping. */
  const stacks = new Map<string, { time: number; count: number }>();

  let model: ArenaModel | null = null;
  let labels = new Map<UnitId, UnitLabel>();
  let size = 28;
  let dirty = true;
  let gridKey = "";
  let observer: ResizeObserver | null = null;

  // --- layout ---------------------------------------------------------------

  function fit(): void {
    const host = canvas.parentElement;
    if (!host) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width <= 0 || height <= 0) return;
    if (app.screen.width !== width || app.screen.height !== height) {
      app.renderer.resize(width, height);
    }
    place();
    banner.position.set(width / 2, Math.min(64, height * 0.12));
    dirty = true;
  }

  /** Puts the scene where the camera looks, or the arena in the middle of the canvas. */
  function place(): void {
    const width = app.screen.width;
    const height = app.screen.height;
    if (camera) {
      scene.scale.set(camera.zoom);
      scene.position.set(width / 2 - camera.x * camera.zoom, height / 2 - camera.y * camera.zoom);
      world.position.set(camera.offset.x, camera.offset.y);
    } else {
      scene.scale.set(1);
      scene.position.set(width / 2, height / 2);
      world.position.set(0, 0);
    }
  }

  /** A page point in the scene's pixels (the world's), and back. */
  function toScene(clientX: number, clientY: number): Point {
    const rect = canvas.getBoundingClientRect();
    const k = scene.scale.x || 1;
    return { x: (clientX - rect.left - scene.x) / k, y: (clientY - rect.top - scene.y) / k };
  }
  function fromScene(at: Point): Point {
    const rect = canvas.getBoundingClientRect();
    const k = scene.scale.x || 1;
    return { x: rect.left + scene.x + at.x * k, y: rect.top + scene.y + at.y * k };
  }

  const center = (h: Hex): Point => hexToPixel(h, size);

  // --- static layers --------------------------------------------------------

  function redraw(m: ArenaModel): void {
    const radius = m.view.arena.radius;
    size = camera ? camera.size : fitHexSize(app.screen.width, app.screen.height, radius, PADDING);

    const drawGrid = camera ? camera.grid : true;
    const key = `${size}|${radius}|${drawGrid}|${m.view.arena.blocked.join(";")}`;
    if (key !== gridKey) {
      gridKey = key;
      grid.clear();
      if (drawGrid)
        for (const h of arenaHexes(m.view)) {
          const { x, y } = center(h);
          if (isBlocked(m.view, h)) {
            grid
              .poly(hexCorners(x, y, size - 1))
              .fill(THEME.wall)
              .stroke({ width: 2, color: THEME.wallEdge });
            grid.poly(hexCorners(x, y - size * 0.08, size * 0.62)).fill(THEME.wallTop);
          } else {
            grid
              .poly(hexCorners(x, y, size - 1))
              .fill(THEME.floor)
              .stroke({ width: 1, color: THEME.floorEdge });
          }
        }
    }

    terrain.clear();
    const terrains = indexContent(m.content).terrains;
    for (const [hexKeyText, instance] of Object.entries(m.view.arena.terrain)) {
      const { x, y } = center(hexFromKey(hexKeyText));
      const color = colorNumber(terrains.get(instance.terrain)?.color, 0x999999);
      terrain
        .poly(hexCorners(x, y, size - 2.5))
        .fill({ color, alpha: 0.4 })
        .stroke({ width: 2, color, alpha: 0.95 });
    }

    drawMarks(m);
  }

  /** Writes a small text of the highlight layer. The texts are reused from one draw to the next. */
  function note(at: Point, text: string, color: number, fontSize: number): void {
    let label = notePool[notesUsed];
    if (!label) {
      label = new Text({
        text: "",
        style: {
          fontFamily: FONT,
          fontSize: 12,
          fontWeight: "700",
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 4 },
        },
      });
      label.anchor.set(0.5);
      notes.addChild(label);
      notePool.push(label);
    }
    notesUsed++;
    label.visible = true;
    label.text = text;
    label.style.fill = color;
    label.style.fontSize = fontSize;
    label.position.set(at.x, at.y);
  }

  function drawMarks(m: ArenaModel): void {
    marks.clear();
    notesUsed = 0;
    const hl = m.highlights;
    const poly = (h: Hex, inset: number) => {
      const { x, y } = center(h);
      return marks.poly(hexCorners(x, y, size - inset));
    };

    for (const key of hl.reach.keys()) {
      poly(hexFromKey(key), 2.5)
        .fill({ color: THEME.move, alpha: 0.17 })
        .stroke({ width: 1.5, color: THEME.move, alpha: 0.55 });
    }
    // Difficult ground in reach: what stepping onto it costs.
    for (const [key, cost] of hl.slow) {
      const at = center(hexFromKey(key));
      note({ x: at.x, y: at.y + size * 0.42 }, `cost ${cost}`, 0xdcefff, Math.max(9, size * 0.3));
    }
    if (hl.path.length > 1) {
      for (const h of hl.path.slice(1)) poly(h, 2.5).fill({ color: THEME.move, alpha: 0.3 });
      const first = center(hl.path[0] as Hex);
      marks.moveTo(first.x, first.y);
      for (const h of hl.path.slice(1)) {
        const p = center(h);
        marks.lineTo(p.x, p.y);
      }
      marks.stroke({ width: 3, color: 0xffffff, alpha: 0.75 });
      const end = center(hl.path[hl.path.length - 1] as Hex);
      marks.circle(end.x, end.y, size * 0.14).fill({ color: 0xffffff, alpha: 0.9 });
    }

    // A shot a wall stops: the line up to the wall, a cross on the wall, and why.
    if (hl.blocked) {
      const from = center(hl.blocked.from);
      const wall = center(hl.blocked.wall);
      const to = center(hl.blocked.to);
      dashed(marks, from, wall, size * 0.25).stroke({ width: 2.5, color: 0xffffff, alpha: 0.7 });
      dashed(marks, wall, to, size * 0.25).stroke({ width: 2, color: SIGHT_BLOCKED, alpha: 0.45 });
      poly(hl.blocked.wall, 2)
        .fill({ color: SIGHT_BLOCKED, alpha: 0.3 })
        .stroke({ width: 3, color: SIGHT_BLOCKED, alpha: 0.95 });
      const r = size * 0.35;
      marks
        .moveTo(wall.x - r, wall.y - r)
        .lineTo(wall.x + r, wall.y + r)
        .moveTo(wall.x + r, wall.y - r)
        .lineTo(wall.x - r, wall.y + r)
        .stroke({ width: 3.5, color: SIGHT_BLOCKED, alpha: 1 });
      note(
        { x: to.x, y: to.y - size * 0.95 },
        "No line of sight",
        0xffd0c8,
        Math.max(10, size * 0.32),
      );
    }

    const aim = aimColor(hl.aim);
    // Enemies a plain click would attack.
    for (const h of hl.attackable) {
      poly(h, 3).stroke({ width: 2, color: aimColor("enemy"), alpha: 0.7 });
    }
    for (const h of hl.targets) {
      poly(h, 3).fill({ color: aim, alpha: 0.13 }).stroke({ width: 2, color: aim, alpha: 0.85 });
    }
    for (const h of hl.area) {
      poly(h, 3)
        .fill({ color: aim, alpha: 0.42 })
        .stroke({ width: 2.5, color: 0xffffff, alpha: 0.7 });
    }
    // A skill with a payoff is aimed (D28): the units that carry its setup are ringed
    // in the payoff colour, whether or not the pointer is on them.
    const paying = new Set<string>(
      (hl.focus ? hl.payoffs : hl.payoffUnits).map((found) => hexKey(found.hex)),
    );
    for (const found of hl.payoffUnits) {
      const { x, y } = center(found.hex);
      const lit = paying.has(hexKey(found.hex));
      poly(found.hex, 1.5).stroke({ width: 3, color: THEME.payoff, alpha: lit ? 1 : 0.5 });
      // A diamond on the lower rim: the mark stays readable under a preview.
      const d = size * 0.17;
      const cy = y + size * 0.86;
      marks
        .poly([x, cy - d, x + d, cy, x, cy + d, x - d, cy])
        .fill({ color: THEME.payoff, alpha: lit ? 1 : 0.6 })
        .stroke({ width: 1.5, color: 0x000000, alpha: 0.8 });
    }
    // What the aimed strike would do to each unit it reaches: odds and damage.
    const previewed = new Set<string>();
    for (const preview of hl.previews) {
      const at = center(preview.hex);
      previewed.add(hexKey(preview.hex));
      const damage = formatNumber(preview.damage);
      const text =
        preview.hitChance === null
          ? `-${damage}`
          : `${Math.round(preview.hitChance * 100)}%  -${damage}`;
      note(
        { x: at.x, y: at.y - size * 1.12 },
        preview.paysOff ? `${text}  payoff` : text,
        preview.paysOff ? THEME.payoff : preview.followUp ? 0xffd9a0 : 0xffffff,
        Math.max(11, size * (preview.followUp ? 0.36 : 0.42)),
      );
    }
    // A setup no strike preview already names: say what the ring means.
    for (const found of hl.payoffUnits) {
      const key = hexKey(found.hex);
      if (previewed.has(key) || (hl.focus !== null && !paying.has(key))) continue;
      const at = center(found.hex);
      note({ x: at.x, y: at.y - size * 1.12 }, "payoff", THEME.payoff, Math.max(11, size * 0.38));
    }
    for (let i = notesUsed; i < notePool.length; i++) (notePool[i] as Text).visible = false;

    if (m.hoverHex && inArena(m.view, m.hoverHex)) {
      poly(m.hoverHex, 1).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
    }

    const inspected = m.inspected !== null ? m.view.units[m.inspected] : undefined;
    if (inspected && !inspected.downed && inspected.id !== m.view.turn?.unit) {
      const { x, y } = center(inspected.position);
      marks.circle(x, y, size * 0.78).stroke({ width: 2, color: THEME.selectedRing, alpha: 0.8 });
    }
  }

  // --- tokens ---------------------------------------------------------------

  function createToken(): Token {
    const root = new Container();
    const body = new Graphics();
    const bars = new Graphics();
    const flash = new Graphics();
    flash.alpha = 0;
    const textStyle = {
      fontFamily: FONT,
      fontSize: 14,
      fontWeight: "700" as const,
      fill: THEME.text,
      stroke: { color: 0x000000, width: 3 },
    };
    const label = new Text({ text: "", style: { ...textStyle } });
    const tag = new Text({ text: "", style: { ...textStyle, fill: THEME.elite } });
    root.addChild(body, label, tag, flash, bars);
    tokenLayer.addChild(root);
    return {
      root,
      body,
      bars,
      letters: [],
      flash,
      label,
      tag,
      signature: "",
      override: null,
      dx: 0,
      dy: 0,
    };
  }

  function drawToken(token: Token, unit: Unit, label: UnitLabel, m: ArenaModel): void {
    const r = size * 0.56;
    // The player's own character, a companion or an enemy: told apart at a glance.
    const part = unitPart(unit);
    const colors = tokenColors(unit.team, part);
    const elite = unit.tags.includes("elite");
    const edge = elite ? THEME.elite : colors.edge;
    const edgeWidth = elite ? Math.max(3, size * 0.11) : Math.max(1.5, size * 0.06);
    const square = unit.kind === "monster";

    const body = token.body;
    body.clear();
    if (!unit.downed) {
      // Facing: a white beak on the rim, drawn first so the body covers its base.
      const a = facingAngle(unit.facing);
      const tip = r + size * 0.2;
      const base = r * 0.9;
      const spread = 0.46;
      body
        .poly([
          Math.cos(a) * tip,
          Math.sin(a) * tip,
          Math.cos(a + spread) * base,
          Math.sin(a + spread) * base,
          Math.cos(a - spread) * base,
          Math.sin(a - spread) * base,
        ])
        .fill(0xffffff)
        .stroke({ width: 1, color: 0x000000, alpha: 0.7 });
    }
    const fill = unit.downed ? 0x4a4f5a : colors.fill;
    if (square) {
      const half = r * 0.9;
      body
        .roundRect(-half, -half, half * 2, half * 2, r * 0.28)
        .fill(fill)
        .stroke({ width: edgeWidth, color: edge });
    } else {
      body.circle(0, 0, r).fill(fill).stroke({ width: edgeWidth, color: edge });
    }
    if (part === "leader" && !unit.downed) {
      // The one unit the player plays: a second ring inside the rim.
      body
        .circle(0, 0, r * 0.8)
        .stroke({ width: Math.max(1.5, size * 0.05), color: THEME.leaderRing, alpha: 0.9 });
    }
    if (elite) {
      body
        .star(-r * 0.8, -r * 0.8, 5, size * 0.26, size * 0.12)
        .fill(THEME.elite)
        .stroke({ width: 1, color: 0x000000, alpha: 0.8 });
    }
    if (m.focus === unit.id && !unit.downed) {
      // The leader's focus: a reticle on the corner the elite star leaves free.
      const x = r * 0.84;
      const y = -r * 0.84;
      const outer = size * 0.23;
      body.circle(x, y, outer).fill({ color: 0x14161c, alpha: 0.95 });
      body.circle(x, y, outer).stroke({ width: Math.max(2, size * 0.06), color: THEME.focus });
      body.circle(x, y, outer * 0.32).fill(THEME.focus);
    }
    // A status that takes something away (stunned, rooted, provoked) rings the token in its colour.
    if (!unit.downed) {
      const statuses = indexContent(m.content).statuses;
      let radius = r + size * 0.16;
      for (const s of unit.statuses) {
        if (!s.flags || s.flags.length === 0 || s.flags.includes("hidden")) continue;
        body.circle(0, 0, radius).stroke({
          width: Math.max(2, size * 0.07),
          color: colorNumber(statuses.get(s.status)?.color, 0xcccccc),
          alpha: 0.95,
        });
        radius += size * 0.1;
      }
    }

    token.flash.clear();
    token.flash.circle(0, 0, r * 1.05).fill(0xffffff);

    const fontSize = Math.max(9, size * (label.tag ? 0.42 : 0.48));
    token.label.text = label.initials;
    token.label.style.fontSize = fontSize;
    token.tag.text = label.tag;
    token.tag.style.fontSize = Math.max(8, size * 0.32);
    if (label.tag) {
      token.label.anchor.set(1, 0.5);
      token.label.position.set(size * 0.14, 0);
      token.tag.anchor.set(0, 0.5);
      token.tag.position.set(size * 0.16, size * 0.08);
    } else {
      token.label.anchor.set(0.5);
      token.label.position.set(0, 0);
    }

    const bars = token.bars;
    bars.clear();
    if (unit.downed) return;

    const width = size * 1.1;
    const height = Math.max(4, size * 0.14);
    const top = r + size * 0.1;
    const ratio = unit.maxHp > 0 ? Math.max(0, Math.min(1, unit.hp / unit.maxHp)) : 0;
    bars
      .rect(-width / 2 - 1, top - 1, width + 2, height + 2)
      .fill({ color: 0x000000, alpha: 0.85 });
    if (ratio > 0) bars.rect(-width / 2, top, width * ratio, height).fill(hpColor(ratio));

    // One dot per status, in the status colour from the data.
    const statuses = indexContent(m.content).statuses;
    const shown = unit.statuses.slice(0, 6);
    const dot = size * 0.1;
    const gap = size * 0.26;
    const letters = m.statusLetters === true;
    const big = letters ? Math.max(5, size * 0.17) : dot;
    const spacing = letters ? Math.max(gap, big * 2.3) : gap;
    for (const letter of token.letters) letter.visible = false;
    shown.forEach((s, i) => {
      const x = (i - (shown.length - 1) / 2) * spacing;
      const y = -r - size * (letters ? 0.32 : 0.2);
      bars
        .circle(x, y, big)
        .fill(colorNumber(statuses.get(s.status)?.color, 0xcccccc))
        .stroke({ width: 1.2, color: 0x000000, alpha: 0.9 });
      if (!letters) return;
      let text = token.letters[i];
      if (!text) {
        text = new Text({
          text: "",
          style: { fontFamily: FONT, fontWeight: "800", fill: 0x000000 },
        });
        text.anchor.set(0.5);
        token.letters.push(text);
        token.root.addChild(text);
      }
      text.visible = true;
      text.text = statusName(m.content, s.status).slice(0, 1).toUpperCase();
      text.style.fontSize = Math.max(7, big * 1.35);
      text.position.set(x, y + 0.5);
    });
  }

  function syncTokens(m: ArenaModel): void {
    for (const [id, token] of tokens) {
      if (m.view.units[id]) continue;
      token.root.destroy({ children: true });
      tokens.delete(id);
    }
    for (const unit of Object.values(m.view.units)) {
      let token = tokens.get(unit.id);
      if (!token) {
        token = createToken();
        token.root.alpha = unit.downed ? DOWNED_ALPHA : 1;
        tokens.set(unit.id, token);
      }
      const label = labels.get(unit.id) ?? { name: unit.name, initials: "?", tag: "" };
      const signature = [
        size,
        unit.team,
        unit.kind,
        unit.hp,
        unit.maxHp,
        unit.facing,
        unit.downed,
        unit.tags.join(","),
        unit.statuses.map((s) => `${s.status}:${(s.flags ?? []).join("+")}`).join(","),
        unit.role ?? "",
        m.statusLetters === true,
        m.focus === unit.id,
        label.initials,
        label.tag,
      ].join("|");
      if (signature !== token.signature) {
        token.signature = signature;
        drawToken(token, unit, label, m);
      }
    }
  }

  // --- animation primitives -------------------------------------------------

  const now = (): number => performance.now();
  const speed = (): number => model?.speed ?? 1;

  function addAnim(duration: number, update: (t: number) => void, finish?: () => void): void {
    const anim: Anim = { start: now(), duration, update };
    if (finish) anim.finish = finish;
    anims.push(anim);
  }

  /** Text that rises from a point and fades. Texts on the same anchor stack upwards. */
  function floater(anchor: string, at: Point, text: string, color: number, scale = 1): void {
    const life = Math.max(380, 1100 / speed());
    const time = now();
    const stack = stacks.get(anchor);
    const slot = stack && time - stack.time < life * 0.6 ? stack.count + 1 : 0;
    stacks.set(anchor, { time, count: slot });

    const label = new Text({
      text,
      style: {
        fontFamily: FONT,
        fontSize: Math.max(11, size * 0.46 * scale),
        fontWeight: "800",
        fill: color,
        stroke: { color: 0x000000, width: 4 },
      },
    });
    label.anchor.set(0.5);
    effects.addChild(label);
    const startY = at.y - size * 0.5 - slot * size * 0.5;
    addAnim(
      life,
      (t) => {
        label.position.set(at.x, startY - size * 0.75 * (1 - (1 - t) * (1 - t)));
        label.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      },
      () => label.destroy(),
    );
  }

  function flashHexes(hexes: readonly Hex[], color: number, duration: number): void {
    if (hexes.length === 0) return;
    const g = new Graphics();
    for (const h of hexes) {
      const { x, y } = center(h);
      g.poly(hexCorners(x, y, size - 2)).fill(color);
    }
    flashes.addChild(g);
    addAnim(
      Math.max(160, duration),
      (t) => {
        g.alpha = 0.6 * (1 - t);
      },
      () => g.destroy(),
    );
  }

  function walk(id: UnitId, hexes: readonly Hex[], duration: number, ease: boolean): void {
    const token = tokens.get(id);
    if (!token || hexes.length < 2) return;
    const points = hexes.map(center);
    addAnim(
      duration,
      (t) => {
        token.override = alongPath(points, ease ? 1 - (1 - t) * (1 - t) : t);
      },
      () => {
        token.override = null;
      },
    );
  }

  function nudge(id: UnitId, towards: Point, from: Point, duration: number): void {
    const token = tokens.get(id);
    const length = Math.hypot(towards.x - from.x, towards.y - from.y);
    if (!token || length === 0) return;
    const ux = ((towards.x - from.x) / length) * size * 0.45;
    const uy = ((towards.y - from.y) / length) * size * 0.45;
    addAnim(
      duration,
      (t) => {
        const k = Math.sin(Math.PI * t);
        token.dx = ux * k;
        token.dy = uy * k;
      },
      () => {
        token.dx = 0;
        token.dy = 0;
      },
    );
  }

  function hitFlash(id: UnitId, color: number, duration: number, shake: boolean): void {
    const token = tokens.get(id);
    if (!token) return;
    token.flash.tint = color;
    addAnim(
      Math.max(140, duration),
      (t) => {
        token.flash.alpha = 0.7 * (1 - t);
        if (shake) token.dx = Math.sin(t * Math.PI * 5) * size * 0.09 * (1 - t);
      },
      () => {
        token.flash.alpha = 0;
        if (shake) token.dx = 0;
      },
    );
  }

  function showBanner(text: string, duration: number): void {
    banner.text = text;
    addAnim(
      Math.max(300, duration),
      (t) => {
        banner.alpha = t < 0.15 ? t / 0.15 : t > 0.7 ? (1 - t) / 0.3 : 1;
      },
      () => {
        banner.alpha = 0;
      },
    );
  }

  // --- frame ----------------------------------------------------------------

  app.ticker.add((ticker) => {
    const m = model;
    if (!m) return;
    if (dirty) {
      dirty = false;
      redraw(m);
      syncTokens(m);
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

    const ease = Math.min(1, ticker.deltaMS / 140);
    for (const [id, token] of tokens) {
      const unit = m.view.units[id];
      if (!unit) continue;
      const at = token.override ?? positions?.get(id) ?? center(unit.position);
      token.root.position.set(at.x + token.dx, at.y + token.dy);
      token.root.visible = !m.hidden?.has(id);
      token.root.zIndex = (unit.downed ? -100_000 : 0) + at.y;
      // A hidden unit is drawn see-through, for both sides.
      const alpha = unit.downed ? DOWNED_ALPHA : isHidden(unit) ? HIDDEN_ALPHA : 1;
      token.root.alpha += (alpha - token.root.alpha) * ease;
      token.root.scale.set(
        token.root.scale.x + ((unit.downed ? 0.8 : 1) - token.root.scale.x) * ease,
      );
    }

    // The unit whose turn it is: a pulsing ring that follows its token.
    const active = m.view.turn ? tokens.get(m.view.turn.unit) : undefined;
    ring.clear();
    if (active) {
      const pulse = 0.5 + 0.5 * Math.sin(time / 260);
      ring.circle(active.root.x, active.root.y, size * (0.8 + 0.04 * pulse)).stroke({
        width: Math.max(2.5, size * 0.09),
        color: THEME.activeRing,
        alpha: 0.65 + 0.35 * pulse,
      });
    }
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
        const from = unitPoint(before, event.unit);
        const to = unitPoint(before, event.target);
        if (from && to) nudge(event.unit, to, from, duration);
        if (!event.hit) say(event.target, "miss", THEME.miss, 0.9);
        else if (event.crit) say(event.target, "crit!", THEME.crit, 1.05);
        return;
      }
      case "skillUsed": {
        const aim = indexContent(m.content).skills.get(event.skill)?.targeting?.target ?? "";
        flashHexes(event.area, aimColor(aim), duration);
        say(event.unit, skillName(m.content, event.skill), THEME.skill, 0.85);
        return;
      }
      case "damaged":
        say(event.unit, `-${formatNumber(event.amount)}`, damageColor(event.kind), 1.25);
        hitFlash(event.unit, 0xff5040, duration, true);
        return;
      case "healed":
        say(event.unit, `+${formatNumber(event.amount)}`, THEME.heal, 1.25);
        hitFlash(event.unit, THEME.heal, duration, false);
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
        hitFlash(event.unit, THEME.reaction, duration, false);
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
    stacks.clear();
  }

  return {
    mount(host) {
      observer?.disconnect();
      host.appendChild(canvas);
      observer = new ResizeObserver(fit);
      observer.observe(host);
      fit();
    },

    setModel(next) {
      if (next && next.view.units !== model?.view.units) {
        labels = unitLabels(Object.values(next.view.units));
      }
      model = next;
      dirty = true;
      if (!next) {
        reset();
        for (const token of tokens.values()) token.root.destroy({ children: true });
        tokens.clear();
        gridKey = "";
        grid.clear();
        terrain.clear();
        marks.clear();
        ring.clear();
        for (const label of notePool) label.visible = false;
        positions = null;
        under.removeChildren().forEach((child) => child.destroy());
        over.removeChildren().forEach((child) => child.destroy());
      }
    },

    hexAt(clientX, clientY) {
      if (!model) return null;
      const at = toScene(clientX, clientY);
      const h = pixelToHex(at.x - world.x, at.y - world.y, size);
      return inArena(model.view, h) ? h : null;
    },

    hexCenter(h) {
      const p = center(h);
      return fromScene({ x: world.x + p.x, y: world.y + p.y });
    },

    setCursor(cursor) {
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    },

    setPositions(next) {
      positions = next;
    },

    hexSize: () => size,

    pointAt(clientX, clientY) {
      if (!model) return null;
      const at = toScene(clientX, clientY);
      return { x: at.x - world.x, y: at.y - world.y };
    },

    pagePoint(at) {
      return fromScene({ x: world.x + at.x, y: world.y + at.y });
    },

    layers: { under, over, ground, sky },

    setCamera(next) {
      const before = camera;
      camera = next ? { ...next, offset: { ...next.offset } } : null;
      if (next) size = next.size;
      place();
      if (!before !== !next || before?.size !== next?.size || before?.grid !== next?.grid) {
        dirty = true;
      }
    },

    worldPointAt: (clientX, clientY) => toScene(clientX, clientY),
    worldPagePoint: (at) => fromScene(at),
    screenSize: () => ({ width: app.screen.width, height: app.screen.height }),

    say(id, text, color, scale = 1) {
      const token = tokens.get(id);
      const unit = model?.view.units[id];
      if (!token || !unit) return;
      floater(id, { x: token.root.x, y: token.root.y }, text, color, scale);
    },

    onFrame(draw) {
      const listener = (ticker: { deltaMS: number }) => draw(ticker.deltaMS);
      // Before the tokens are placed for the frame, so what it sets shows at once.
      app.ticker.add(listener, undefined, 1);
      return () => {
        app.ticker.remove(listener);
      };
    },

    animate,
    reset,
  };
}

/** A shot a wall stops is drawn in this red. */
const SIGHT_BLOCKED = 0xff5a4a;

/** Adds a dashed line from `a` to `b` to the path of `g`; stroke it after. */
function dashed(g: Graphics, a: Point, b: Point, dash: number): Graphics {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length <= 0) return g;
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  for (let d = 0; d < length; d += dash * 2) {
    const end = Math.min(length, d + dash);
    g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * end, a.y + uy * end);
  }
  return g;
}
