/**
 * The dungeon of a run in the 3D scene: its floors, walls and furniture, the
 * fog of war and the light, the party while it explores, the monsters asleep
 * in sight and the ones that fell. A fight in place is drawn over it by the
 * renderer, with the same figures (`figureKeys`), so nobody jumps when a
 * fight starts or ends.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  hexFromKey,
  hexKey,
  hexToWorld,
  idleOf,
  type Hex,
  type HexKey,
  type RunState,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import type { ArenaRenderer } from "../fight/renderer.ts";
import { hexToPixel, type Point } from "../layout.ts";
import { characterFigure, monsterFigure, type FigureSpec } from "../scene/appearance.ts";
import { rockAround } from "../scene/dungeon.ts";
import { activityOf } from "../scene/idles.ts";
import { WORLD_HEX, worldToView } from "../scene/iso.ts";
import { createGroundPen } from "../scene/pen.ts";
import type { PlateItem } from "../scene/hud.ts";
import { ACTION_GESTURES } from "../scene/pose.ts";
import { scatter } from "../scene/shapes.ts";
import { colorNumber } from "../text.ts";
import { THEME } from "../theme.ts";
import { darkness, fogOf, lightLevel, lightSources, sourcesKey } from "./fog.ts";

/** Hex size in world pixels: the same scale a fight's arena is drawn at. */
export const HEX_SIZE = WORLD_HEX;
/** Pixels between two hex centres. */
export const UNIT = HEX_SIZE * Math.sqrt(3);

/** A world point (hex units, `hexToWorld`) in world pixels. */
export const toPixels = (at: Vec): Point => ({ x: at.x * UNIT, y: at.y * UNIT });

/** A sentence over a character's head (ambient lines, a word or two). */
export interface WorldBubble {
  member: number;
  text: string;
}

export interface WorldFrame {
  state: RunState;
  visible: ReadonlySet<HexKey>;
  lit: ReadonlySet<HexKey>;
  explored: ReadonlySet<HexKey>;
  /** Where each party member is drawn this frame (world pixels); null: not drawn (in a fight). */
  members: Array<Point | null>;
  bubbles: readonly WorldBubble[];
  /** Where the leader walks to (a click), in world pixels. */
  goal: Point | null;
  now: number;
}

export interface WorldView {
  draw(frame: WorldFrame): void;
  /** A party member busy with a prop: rummages, picks something up, leafs through a book (interests.json `action`). */
  interact(member: number, action: string, seconds: number): void;
  close(): void;
}

const memberKey = (member: number): string => `member:${member}`;
const monsterKey = (group: string, monster: number): string => `monster:${group}:${monster}`;

/** The figures a fight's units already have in the dungeon. */
export function figureKeys(state: RunState): Map<UnitId, string> {
  const keys = new Map<UnitId, string>();
  for (const [id, who] of Object.entries(state.fight?.units ?? {}))
    keys.set(id, "member" in who ? memberKey(who.member) : monsterKey(who.group, who.monster));
  return keys;
}

/** The colour a remembered place keeps: a little, the rest is grey. */
const MEMORY_COLOR = 0.12;

export function createWorldView(
  content: Content,
  renderer: ArenaRenderer,
  start: RunState,
): WorldView {
  const { stage } = renderer;
  const { hud, view, fog } = stage;
  const index = indexContent(content);
  const map = start.map;
  const biome = index.biomes.get(map.biome);

  // --- the place ----------------------------------------------------------------

  const floor = new Set<HexKey>(map.floor);
  const rock = rockAround(floor);
  const all = [...floor, ...rock].map((key) => ({ key, hex: hexFromKey(key) }));
  const place = stage.buildPlace(floor, rock, {
    floorColor: colorNumber(biome?.floorColor, THEME.floor),
    wallColor: colorNumber(biome?.wallColor, THEME.wall),
  });
  let minQ = Infinity;
  let minR = Infinity;
  let maxQ = -Infinity;
  let maxR = -Infinity;
  for (const { hex } of all) {
    minQ = Math.min(minQ, hex.q);
    minR = Math.min(minR, hex.r);
    maxQ = Math.max(maxQ, hex.q);
    maxR = Math.max(maxR, hex.r);
  }
  fog.setBounds(minQ, minR, maxQ, maxR);
  fog.setOn(true);

  let shownProps: RunState["map"]["props"] | null = null;
  function syncProps(state: RunState): void {
    if (state.map.props === shownProps) return;
    shownProps = state.map.props;
    place.setProps(
      shownProps.map((placed) => ({
        model: index.props.get(placed.prop)?.model ?? "",
        hex: placed.hex,
        used: placed.used === true,
      })),
    );
  }

  // --- fog and light --------------------------------------------------------------

  let shown: { visible: unknown; lit: unknown; explored: unknown; sources: string } | null = null;
  function updateFog(frame: WorldFrame): void {
    const sources = lightSources(content, frame.state);
    const key = sourcesKey(sources);
    if (
      shown &&
      shown.visible === frame.visible &&
      shown.lit === frame.lit &&
      shown.explored === frame.explored &&
      shown.sources === key
    )
      return;
    shown = { visible: frame.visible, lit: frame.lit, explored: frame.explored, sources: key };
    for (const { key: k, hex } of all) {
      const seen = fogOf(k, frame.explored, frame.visible);
      const light = seen === "visible" ? lightLevel(hex, frame.lit.has(k), sources) : 0;
      fog.set(hex, 1 - darkness(seen, light), seen === "visible" ? 1 : MEMORY_COLOR);
    }
  }

  // --- the party and the monsters ---------------------------------------------------

  const specs = new Map<string, { source: unknown; spec: FigureSpec }>();
  function specOf(key: string, source: unknown, make: () => FigureSpec): FigureSpec {
    let entry = specs.get(key);
    if (!entry || entry.source !== source) specs.set(key, (entry = { source, spec: make() }));
    return entry.spec;
  }
  /** Where the monsters of a fight were last: a fallen one stays there. */
  const fell = new Map<string, { x: number; y: number; angle: number }>();
  const rings = createGroundPen(0.05, 4);
  stage.add(rings.mesh);

  function drawMonsters(frame: WorldFrame): void {
    const { state } = frame;
    const fighting = new Set(figureKeys(state).values());
    for (const key of fighting) {
      const last = stage.last(key);
      if (last) fell.set(key, { x: last.x, y: last.y, angle: last.angle });
    }
    for (const group of state.groups) {
      group.monsters.forEach((monster, i) => {
        const key = monsterKey(group.id, i);
        if (fighting.has(key) || !frame.visible.has(hexKey(monster.home))) return;
        const home = hexToPixel(monster.home, HEX_SIZE);
        const at = monster.down ? (fell.get(key) ?? { ...home, angle: 0 }) : home;
        const angle =
          monster.down && "angle" in at
            ? (at.angle as number)
            : scatter(monster.home.q, monster.home.r, 41) * Math.PI * 2;
        const spec = specOf(key, monster.elite, () =>
          monsterFigure(content, monster.monster, monster.elite !== undefined),
        );
        const figure = stage.figure(key, spec, {
          x: at.x,
          y: at.y,
          angle,
          guard: false,
          down: monster.down,
          asleep: !monster.down,
        });
        if (monster.down) return;
        const colors = THEME.teams.monsters ?? { fill: 0xc04a3c, edge: 0xffb3a6 };
        const ink = { color: monster.elite ? THEME.elite : colors.edge, alpha: 0.6 };
        rings.ring(at, HEX_SIZE * 0.56, 2, ink);
        // Asleep: a "z" that drifts up.
        const t = (frame.now / 2200 + i * 0.37) % 1;
        const p = worldToView(view, at, figure.height * 0.7 + t * 22);
        hud.add(1, (pen) =>
          pen.text(
            "z",
            { x: p.x + 8 + Math.sin(t * 7) * 4, y: p.y },
            { size: 11 + t * 6, color: 0xbfd4ff, halo: 3, alpha: Math.sin(t * Math.PI) },
          ),
        );
      });
    }
  }

  function drawParty(frame: WorldFrame): void {
    const speech: PlateItem[] = [];
    frame.state.party.forEach((member, i) => {
      const at = frame.members[i];
      const key = memberKey(i);
      if (!at) {
        // Fighting, its torch put away: its light stays.
        const last = stage.last(key);
        if (last && !member.downed)
          stage.fire({
            at: [last.x / WORLD_HEX, 1.2, last.y / WORLD_HEX],
            size: 0,
            radius: 3,
            weight: i === 0 ? 4 : 1,
            hand: true,
          });
        return;
      }
      const spec = specOf(key, member.build, () => characterFigure(content, member.build));
      const figure = stage.figure(key, spec, {
        ...at,
        angle: member.angle,
        guard: false,
        down: member.downed,
        doing: activityOf(index.idles.get(idleOf(frame.state, i) ?? "")?.action),
      });
      if (!member.downed) {
        const colors = i === 0 ? (THEME.teams.players ?? THEME.companion) : THEME.companion;
        const r = HEX_SIZE * 0.5;
        rings.ring(at, r, 2, { color: colors.edge, alpha: i === 0 ? 0.8 : 0.45 });
        if (i === 0) rings.ring(at, r + 3.5, 1.5, { color: THEME.leaderRing, alpha: 0.7 });
      }
      const said = frame.bubbles.find((b) => b.member === i);
      if (!said) return;
      const head = worldToView(view, at, figure.height);
      speech.push({
        text: said.text,
        at: { x: head.x, y: head.y - 10 },
        ink: { size: 13, color: 0x1a1a1a, weight: 500 },
        box: { fill: 0xf4efe4, edge: 0x1a1a1a, wrap: 200, tail: true },
      });
    });
    // All at once, so that bubbles close together push each other apart.
    if (speech.length > 0) hud.add(4, (pen) => pen.plates(speech));
  }

  return {
    draw(frame) {
      syncProps(frame.state);
      updateFog(frame);
      rings.clear();
      drawMonsters(frame);
      drawParty(frame);
      if (frame.goal) {
        const pulse = 0.6 + 0.4 * Math.sin(frame.now / 200);
        rings.ring(frame.goal, HEX_SIZE * 0.4, 2.5, { color: THEME.move, alpha: pulse });
      }
      rings.flush();
      for (const { hex, at, flame } of place.flames) {
        // A flame out of sight neither shows nor lights anything.
        if (!frame.visible.has(hexKey(hex))) continue;
        stage.fire({ at, size: flame.size, radius: 2 + flame.size * 2.4, weight: 1 });
      }
    },
    interact: (member, action, seconds) =>
      stage.find(memberKey(member))?.play(ACTION_GESTURES[action] ?? "reach", seconds),
    close() {
      place.dispose();
      rings.mesh.removeFromParent();
      rings.dispose();
      fog.setOn(false);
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
