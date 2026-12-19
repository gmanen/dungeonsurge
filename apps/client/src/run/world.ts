/**
 * The dungeon of a run in PixiJS, drawn in the renderer's `ground` and
 * `sky` layers (world pixels, under and over a fight's arena): the floor and
 * the rock next to it in the biome's colours, the props as their glyph, the
 * fog of war and the light, the party while it explores and the monsters
 * asleep in sight.
 *
 * The map is cut into chunks: each has its own floor and fog drawings, drawn
 * once and redrawn only when what it shows changes (the floor never, the fog
 * when the visible set or the lights change), and hidden when off screen.
 */
import { Container, Graphics, Text } from "pixi.js";
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  hexFromKey,
  hexKey,
  hexNeighbors,
  hexToWorld,
  type Hex,
  type HexKey,
  type RunState,
  type Vec,
} from "@dungeonsurge/core";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { hexCorners, hexToPixel, type Point } from "../layout.ts";
import { colorNumber, initials } from "../text.ts";
import { THEME } from "../theme.ts";
import { overlaps, type Bounds } from "./camera.ts";
import { darkness, fogOf, lightLevel, lightSources, sourcesKey, type LightSource } from "./fog.ts";

/** Hex size in world pixels: the same scale a fight's arena is drawn at. */
export const HEX_SIZE = 30;
/** Pixels between two hex centres. */
export const UNIT = HEX_SIZE * Math.sqrt(3);
/** Chunks are this many hexes across, in q and in r. */
export const CHUNK = 12;

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
/** A remembered hex is washed in this dark grey-blue: dim and colourless. */
const MEMORY = 0x0b0d12;
/** Torchlight: a warm tint over the brightest hexes. */
const WARM = 0xffa24a;

/** A world point (hex units, `hexToWorld`) in world pixels. */
export const toPixels = (at: Vec): Point => ({ x: at.x * UNIT, y: at.y * UNIT });

/** The chunk a hex belongs to. */
export function chunkKey(h: Hex): string {
  return `${Math.floor(h.q / CHUNK)},${Math.floor(h.r / CHUNK)}`;
}

interface Chunk {
  key: string;
  /** Floor and rock hexes, by key. */
  hexes: HexKey[];
  bounds: Bounds;
  floor: Graphics;
  fog: Graphics;
}

/** A sentence over a character's head (ambient lines, a word or two). */
export interface WorldBubble {
  at: Point;
  text: string;
}

export interface WorldFrame {
  state: RunState;
  visible: ReadonlySet<HexKey>;
  lit: ReadonlySet<HexKey>;
  explored: ReadonlySet<HexKey>;
  /** Where each party member is drawn this frame (world pixels); null: not drawn (in a fight). */
  members: Array<Point | null>;
  /** What the view shows, in world pixels: chunks outside are hidden. */
  view: Bounds;
  bubbles: readonly WorldBubble[];
  /** Where the leader walks to (a click), in world pixels. */
  goal: Point | null;
  now: number;
}

export interface WorldView {
  draw(frame: WorldFrame): void;
  /** Hex and floor tests for the minimap and the clicks. */
  readonly floor: ReadonlySet<HexKey>;
  close(): void;
}

export function createWorldView(
  content: Content,
  renderer: ArenaRenderer,
  start: RunState,
): WorldView {
  const index = indexContent(content);
  const map = start.map;
  const biome = index.biomes.get(map.biome);
  const floorColor = colorNumber(biome?.floorColor, THEME.floor);
  const wallColor = colorNumber(biome?.wallColor, THEME.wall);

  const ground = new Container();
  const floorLayer = new Container();
  const propLayer = new Container();
  const fogLayer = new Container();
  const tokenLayer = new Container();
  /** Unseen is black, all around the dungeon too. */
  const night = new Graphics();
  ground.addChild(night, floorLayer, propLayer, fogLayer, tokenLayer);
  renderer.layers.ground.addChild(ground);
  const sky = new Container();
  const marks = new Graphics();
  sky.addChild(marks);
  renderer.layers.sky.addChild(sky);

  // --- the map: floor, rock, chunks -------------------------------------------

  const floor = new Set<HexKey>(map.floor);
  const rock = new Set<HexKey>();
  for (const key of floor) {
    for (const n of hexNeighbors(hexFromKey(key))) {
      const k = hexKey(n);
      if (!floor.has(k)) rock.add(k);
    }
  }
  const chunks = new Map<string, Chunk>();
  const chunkOf = new Map<HexKey, Chunk>();
  for (const key of [...floor, ...rock]) {
    const h = hexFromKey(key);
    const ck = chunkKey(h);
    let chunk = chunks.get(ck);
    if (!chunk) {
      chunk = {
        key: ck,
        hexes: [],
        bounds: { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
        floor: new Graphics(),
        fog: new Graphics(),
      };
      chunks.set(ck, chunk);
      floorLayer.addChild(chunk.floor);
      fogLayer.addChild(chunk.fog);
    }
    chunk.hexes.push(key);
    chunkOf.set(key, chunk);
    const p = hexToPixel(h, HEX_SIZE);
    const b = chunk.bounds;
    b.minX = Math.min(b.minX, p.x - HEX_SIZE);
    b.minY = Math.min(b.minY, p.y - HEX_SIZE);
    b.maxX = Math.max(b.maxX, p.x + HEX_SIZE);
    b.maxY = Math.max(b.maxY, p.y + HEX_SIZE);
  }
  {
    let minX = 0;
    let minY = 0;
    let maxX = 0;
    let maxY = 0;
    for (const chunk of chunks.values()) {
      minX = Math.min(minX, chunk.bounds.minX);
      minY = Math.min(minY, chunk.bounds.minY);
      maxX = Math.max(maxX, chunk.bounds.maxX);
      maxY = Math.max(maxY, chunk.bounds.maxY);
    }
    const far = 20_000;
    night.rect(minX - far, minY - far, maxX - minX + far * 2, maxY - minY + far * 2).fill(0x000000);
  }
  // The floor is drawn once.
  for (const chunk of chunks.values()) {
    for (const key of chunk.hexes) {
      const p = hexToPixel(hexFromKey(key), HEX_SIZE);
      if (floor.has(key)) {
        chunk.floor
          .poly(hexCorners(p.x, p.y, HEX_SIZE - 0.5))
          .fill(floorColor)
          .stroke({ width: 1, color: 0x000000, alpha: 0.25 });
      } else {
        // Rock next to the floor: raised stone blocks, lighter than the floor.
        chunk.floor
          .poly(hexCorners(p.x, p.y, HEX_SIZE - 0.5))
          .fill(wallColor)
          .stroke({ width: 2, color: 0x1a1612, alpha: 0.9 });
        chunk.floor
          .poly(hexCorners(p.x, p.y - 2, HEX_SIZE * 0.55))
          .fill({ color: 0xffffff, alpha: 0.06 });
      }
    }
  }

  // --- props ------------------------------------------------------------------

  const propTexts = new Map<string, Text>();
  let shownProps: RunState["map"]["props"] | null = null;
  function syncProps(state: RunState): void {
    for (const placed of state.map.props) {
      let text = propTexts.get(placed.id);
      const prop = index.props.get(placed.prop);
      if (!text) {
        text = new Text({
          text: prop?.glyph ?? "?",
          style: {
            fontFamily: FONT,
            fontSize: HEX_SIZE * 1.05,
            fontWeight: "700",
            fill: colorNumber(prop?.color, 0xcccccc),
            stroke: { color: 0x000000, width: 3 },
          },
        });
        text.anchor.set(0.5);
        const p = hexToPixel(placed.hex, HEX_SIZE);
        text.position.set(p.x, p.y);
        propLayer.addChild(text);
        propTexts.set(placed.id, text);
      }
      text.alpha = placed.used ? 0.45 : 1;
    }
  }

  // --- fog and light ----------------------------------------------------------

  let shownVisible: ReadonlySet<HexKey> = new Set();
  let shownLit: ReadonlySet<HexKey> = new Set();
  let shownExplored: ReadonlySet<HexKey> | null = null;
  let shownSources = "";
  let sources: LightSource[] = [];

  function drawFog(chunk: Chunk, frame: WorldFrame): void {
    const g = chunk.fog;
    g.clear();
    for (const key of chunk.hexes) {
      const h = hexFromKey(key);
      const fog = fogOf(key, frame.explored, frame.visible);
      const light = fog === "visible" ? lightLevel(h, frame.lit.has(key), sources) : 0;
      const dark = darkness(fog, light);
      const p = hexToPixel(h, HEX_SIZE);
      const corners = hexCorners(p.x, p.y, HEX_SIZE + 0.6);
      if (fog === "remembered") g.poly(corners).fill({ color: MEMORY, alpha: dark });
      else if (dark > 0.01) g.poly(corners).fill({ color: 0x000000, alpha: dark });
      if (fog === "visible" && light > 0.7) {
        g.poly(corners).fill({ color: WARM, alpha: (light - 0.7) * 0.25 });
      }
    }
  }

  function updateFog(frame: WorldFrame): void {
    const nextSources = lightSources(content, frame.state);
    const key = sourcesKey(nextSources);
    const all = shownExplored === null;
    if (
      !all &&
      frame.visible === shownVisible &&
      frame.lit === shownLit &&
      frame.explored === shownExplored &&
      key === shownSources
    ) {
      return;
    }
    const dirty = new Set<Chunk>();
    if (all) {
      for (const chunk of chunks.values()) dirty.add(chunk);
    } else {
      const mark = (k: HexKey) => {
        const c = chunkOf.get(k);
        if (c) dirty.add(c);
      };
      for (const k of shownVisible) if (!frame.visible.has(k)) mark(k);
      for (const k of frame.visible) if (!shownVisible.has(k) || key !== shownSources) mark(k);
      for (const k of frame.lit) if (!shownLit.has(k)) mark(k);
      for (const k of shownLit) if (!frame.lit.has(k)) mark(k);
      if (frame.explored !== shownExplored && shownExplored) {
        for (const k of frame.explored) if (!shownExplored.has(k)) mark(k);
      }
    }
    sources = nextSources;
    for (const chunk of dirty) drawFog(chunk, frame);
    shownVisible = frame.visible;
    shownLit = frame.lit;
    shownExplored = frame.explored;
    shownSources = key;
  }

  // --- tokens: the party exploring, the monsters asleep ------------------------

  const tokens = new Graphics();
  const glow = new Graphics();
  glow.blendMode = "add";
  tokenLayer.addChild(glow, tokens);
  const labels: Text[] = [];
  let labelsUsed = 0;
  function label(at: Point, text: string, color: number, size: number): void {
    let t = labels[labelsUsed];
    if (!t) {
      t = new Text({
        text: "",
        style: {
          fontFamily: FONT,
          fontSize: 13,
          fontWeight: "700",
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 3 },
        },
      });
      t.anchor.set(0.5);
      tokenLayer.addChild(t);
      labels.push(t);
    }
    labelsUsed++;
    t.visible = true;
    if (t.text !== text) t.text = text;
    t.style.fill = color;
    t.style.fontSize = size;
    t.position.set(at.x, at.y);
  }

  function drawTokens(frame: WorldFrame): void {
    tokens.clear();
    glow.clear();
    labelsUsed = 0;
    const r = HEX_SIZE * 0.56;
    // Monsters asleep at home, where the party sees them.
    for (const group of frame.state.groups) {
      if (group.state !== "asleep") continue;
      for (const monster of group.monsters) {
        if (monster.down || !frame.visible.has(hexKey(monster.home))) continue;
        const p = hexToPixel(monster.home, HEX_SIZE);
        const colors = THEME.teams.monsters ?? { fill: 0xc04a3c, edge: 0xffb3a6 };
        tokens
          .circle(p.x, p.y, r)
          .fill({ color: colors.fill, alpha: 0.85 })
          .stroke({ width: 2, color: monster.elite ? THEME.elite : colors.edge });
        const name = monster.elite?.name ?? index.monsters.get(monster.monster)?.name ?? "?";
        label(p, initials(name), 0xffffff, 13);
        label({ x: p.x + r * 0.9, y: p.y - r }, "z", 0xbfd4ff, 12);
      }
    }
    // The party, with its torches.
    frame.state.party.forEach((member, i) => {
      const at = frame.members[i];
      if (!at) return;
      if (!member.downed) {
        const flicker = 0.9 + 0.1 * Math.sin(frame.now / 130 + i * 1.7);
        glow.circle(at.x, at.y, HEX_SIZE * 1.6 * flicker).fill({ color: WARM, alpha: 0.07 });
        glow.circle(at.x, at.y, HEX_SIZE * 0.9 * flicker).fill({ color: WARM, alpha: 0.08 });
      }
      const colors = i === 0 ? (THEME.teams.players ?? THEME.companion) : THEME.companion;
      tokens
        .circle(at.x, at.y, r)
        .fill({ color: colors.fill, alpha: member.downed ? 0.35 : 1 })
        .stroke({ width: 2, color: colors.edge, alpha: member.downed ? 0.4 : 1 });
      if (i === 0) {
        tokens.circle(at.x, at.y, r * 0.72).stroke({ width: 2, color: THEME.leaderRing });
      }
      const dir = { x: Math.cos(member.angle), y: Math.sin(member.angle) };
      tokens
        .moveTo(at.x + dir.x * r * 0.7, at.y + dir.y * r * 0.7)
        .lineTo(at.x + dir.x * r * 1.15, at.y + dir.y * r * 1.15)
        .stroke({ width: 3, color: colors.edge });
      label(at, initials(member.build.name), 0xffffff, 13);
    });
    for (let i = labelsUsed; i < labels.length; i++) (labels[i] as Text).visible = false;
  }

  // --- the sky: bubbles and the goal ---------------------------------------------

  const bubbleTexts: Text[] = [];
  function drawSky(frame: WorldFrame): void {
    marks.clear();
    if (frame.goal) {
      const pulse = 0.6 + 0.4 * Math.sin(frame.now / 200);
      marks
        .circle(frame.goal.x, frame.goal.y, HEX_SIZE * 0.45)
        .stroke({ width: 2, color: THEME.move, alpha: pulse });
    }
    frame.bubbles.forEach((bubble, i) => {
      let t = bubbleTexts[i];
      if (!t) {
        t = new Text({
          text: "",
          style: {
            fontFamily: FONT,
            fontSize: 13,
            fill: 0x1a1a1a,
            wordWrap: true,
            wordWrapWidth: 200,
            align: "center",
          },
        });
        t.anchor.set(0.5, 1);
        sky.addChild(t);
        bubbleTexts.push(t);
      }
      t.visible = true;
      if (t.text !== bubble.text) t.text = bubble.text;
      const x = bubble.at.x;
      const y = bubble.at.y - HEX_SIZE * 0.9;
      t.position.set(x, y);
      const pad = 5;
      marks
        .roundRect(
          x - t.width / 2 - pad,
          y - t.height - pad,
          t.width + pad * 2,
          t.height + pad * 2,
          6,
        )
        .fill({ color: 0xf4efe4, alpha: 0.92 })
        .stroke({ width: 1, color: 0x000000, alpha: 0.5 });
    });
    for (let i = frame.bubbles.length; i < bubbleTexts.length; i++) {
      (bubbleTexts[i] as Text).visible = false;
    }
    // The bubbles' texts over their boxes.
    for (const t of bubbleTexts) sky.setChildIndex(t, sky.children.length - 1);
  }

  return {
    floor,
    draw(frame) {
      for (const chunk of chunks.values()) {
        const on = overlaps(chunk.bounds, frame.view);
        chunk.floor.visible = on;
        chunk.fog.visible = on;
      }
      if (frame.state.map.props !== shownProps) {
        shownProps = frame.state.map.props;
        syncProps(frame.state);
      }
      updateFog(frame);
      drawTokens(frame);
      drawSky(frame);
    },
    close() {
      ground.destroy({ children: true });
      sky.destroy({ children: true });
    },
  };
}

/** Where a party member stands, drawn between its last two positions (world pixels). */
export function memberPoint(before: Vec | undefined, after: Vec, t: number): Point {
  const from = before ?? after;
  // A jump (a fight ended, the party came back) is drawn where it ends.
  if (Math.hypot(after.x - from.x, after.y - from.y) > 1.5) return toPixels(after);
  return toPixels({ x: from.x + (after.x - from.x) * t, y: from.y + (after.y - from.y) * t });
}

/** A fight unit's point (fight world units) in world pixels, given the fight's centre hex. */
export function fightToPixels(at: Vec, centre: Hex): Point {
  const o = hexToWorld(centre);
  return toPixels({ x: at.x + o.x, y: at.y + o.y });
}
