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
  hexNeighbors,
  idleOf,
  isWalkable,
  trapReach,
  worldToHex,
  type HexKey,
  type RunState,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { DANGER } from "../fight/overlay.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { hexToPixel, type Point } from "../layout.ts";
import {
  characterFigure,
  eliteIn,
  monsterFigure,
  packTurns,
  type FigureSpec,
} from "../scene/appearance.ts";
import { foreground, rockAround } from "../scene/dungeon.ts";
import type { Site } from "../scene/stoneAhead.ts";
import { activityOf } from "../scene/idles.ts";
import {
  groundToScreen,
  screenToGround,
  toPixels,
  UNIT,
  WORLD_HEX,
  worldToView,
} from "../scene/iso.ts";
import { createGroundPen } from "../scene/pen.ts";
import type { PlateItem } from "../scene/hud.ts";
import { ACTION_GESTURES } from "../scene/pose.ts";
import { landmarksIn } from "../scene/landmarks.ts";
import { createRats, ratRuns } from "../scene/rats.ts";
import { placedRecesses, recesses } from "../scene/recesses.ts";
import { scatter } from "../scene/shapes.ts";
import { bubble } from "../scene/speech.ts";
import { MENDED } from "../scene/struck.ts";
import { createVerge } from "../scene/verge.ts";
import { colorNumber } from "../text.ts";
import { THEME } from "../theme.ts";
import { darkness, fogOf, lightLevel, lightSources, sourcesKey } from "./fog.ts";
import { memberKey, monsterKey } from "./keys.ts";
import { facing } from "./shots.ts";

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
  /** Where the fight is (world pixels): the leader, and whoever they fight. */
  fighting: Point | null;
  /** The party rests: everybody who stands sits down, facing the camp (world pixels) or the leader. */
  rest: { around: Point | null } | null;
  /** Somebody talks to the leader: who (a companion's id), and they look at each other. */
  talk: { speaker: string } | null;
  /** Props (props.json) somebody has picked up in a talk: they lie there no more. */
  taken: ReadonlySet<string>;
  /** Where the leader walks to (a click), in world pixels. */
  goal: Point | null;
  now: number;
}

/** Light that goes with a fight: none this near the torch on the floor (hexes), and most of it farther than that. */
const LIGHT_ALONG = { near: 2, far: 5, most: 0.9, height: 1.2 };
/** How much light goes along with a fight this far from the torch, from 0 to 1. */
export function lightAlong(far: number): number {
  const { near, far: all, most } = LIGHT_ALONG;
  const t = Math.max(0, Math.min(1, (far - near) / (all - near)));
  return most * t * t * (3 - 2 * t);
}

export interface WorldView {
  draw(frame: WorldFrame): void;
  /** A party member busy with a prop: rummages, picks something up, leafs through a book (interests.json `action`). */
  interact(member: number, action: string, seconds: number): void;
  /** Drinks a healing draught, and shows that it helps. */
  drink(member: number): void;
  /** Flinches: something in the dungeon has hurt them. */
  hurt(member: number): void;
  /** Everybody who stands throws up their arms, one a little after the other. */
  cheer(state: RunState): void;
  close(): void;
}

/** Seconds of a cheer. */
const CHEER = 1.3;
/** Milliseconds from reaching for a flask until it has done its work. */
const DOWN_IT_GOES = 1150;

/** The figures a fight's units already have in the dungeon. */
export function figureKeys(state: RunState): Map<UnitId, string> {
  const keys = new Map<UnitId, string>();
  for (const [id, who] of Object.entries(state.fight?.units ?? {}))
    keys.set(id, "member" in who ? memberKey(who.member) : monsterKey(who.group, who.monster));
  return keys;
}

/** Which look of its kind each monster of a group has, awake or asleep, standing or fallen. */
export const groupTurns = (
  state: Pick<RunState, "seed">,
  group: RunState["groups"][number],
): number[] =>
  packTurns(
    group.monsters.map((m) => m.monster),
    `${state.seed}:${group.id}`,
  );

/** The same for the units of a fight. */
export function figureTurns(state: RunState): Map<UnitId, number> {
  const turns = new Map<UnitId, number>();
  for (const [id, who] of Object.entries(state.fight?.units ?? {})) {
    const group = "group" in who && state.groups.find((g) => g.id === who.group);
    if (group) turns.set(id, groupTurns(state, group)[who.monster] ?? 0);
  }
  return turns;
}

/**
 * Whether a monster out of any fight is drawn, by the place it is at (world
 * pixels), which for a fallen one is not its home. One asleep shows while in
 * sight; the fallen stay, like the furniture, wherever the party has been.
 */
export function monsterShown(
  down: boolean,
  at: Point,
  known: { visible: ReadonlySet<HexKey>; explored: ReadonlySet<HexKey> },
): boolean {
  const key = hexKey(worldToHex({ x: at.x / UNIT, y: at.y / UNIT }));
  return known.visible.has(key) || (down && known.explored.has(key));
}

/** The colour a remembered place keeps: a little, the rest is grey. */
const MEMORY_COLOR = 0.12;

/** How a dungeon is laid out as a place: what its stone is laid from, and what else follows from it. */
export function planPlace(content: Content, map: RunState["map"]) {
  const index = indexContent(content);
  const biome = index.biomes.get(map.biome) ?? content.biomes[0]!;
  const floor = new Set<HexKey>(map.floor);
  // What was put in the rock hangs on it.
  const hung = map.props.map((p) => hexKey(p.hex)).filter((key) => !floor.has(key));
  const inRooms = new Set(Object.values(map.rooms).flatMap((r) => r.hexes));
  const placed = placedRecesses(
    floor,
    map.props.map((p) => ({ model: index.props.get(p.prop)?.model ?? "", hex: p.hex })),
  );
  const landmarks = landmarksIn(
    floor,
    new Set(hung),
    Object.values(map.rooms).flatMap((r) => {
      const { landmark, radius } = index.rooms.get(r.template) ?? {};
      if (!landmark || !radius) return [];
      const corner = { q: r.centre.q + radius.max, r: r.centre.r - radius.max };
      return [{ hexes: r.hexes, landmark, corner }];
    }),
  );
  const deep = landmarks.flatMap(({ hexes, front }) => hexes.map((hex) => ({ hex, front })));
  const found = recesses(
    floor,
    inRooms,
    new Set([...hung, ...deep.map((d) => hexKey(d.hex))]),
    biome.look.corridors,
  );
  const opened = [...placed, ...deep, ...found];
  const drawn = new Set([...floor, ...opened.map((r) => hexKey(r.hex))]);
  const rock = rockAround(drawn);
  /** Hexes only a recess has: they are seen, lit and remembered with the floor in front of it. */
  const seenWith = new Map<HexKey, HexKey>();
  const known = rockAround(floor);
  for (const { hex, front } of opened) {
    seenWith.set(hexKey(hex), front);
    for (const n of hexNeighbors(hex).map(hexKey))
      if (!floor.has(n) && !known.has(n)) seenWith.set(n, front);
  }
  // Every way that is shut at first, with the passage and the room behind it.
  const shut = Object.values(map.rooms).flatMap(({ hexes, behind }) => {
    const at = map.props.find((p) => p.id === behind?.door)?.hex;
    if (!behind || !at) return [];
    const host = new Set(map.rooms[behind.from]?.hexes);
    const within = new Set([hexKey(at), ...hexes]);
    for (const key of within)
      for (const n of hexNeighbors(hexFromKey(key)).map(hexKey))
        if (drawn.has(n) && !host.has(n)) within.add(n);
    within.delete(hexKey(at));
    return [{ door: hexKey(at), behind: [...within] }];
  });
  const beyond = foreground(drawn, rock);
  const all = [
    ...[...drawn, ...rock].map((key) => ({ key, hex: hexFromKey(key), left: 1 })),
    ...[...beyond].map(([key, { from, light }]) => ({
      key: from,
      hex: hexFromKey(key),
      left: light,
    })),
  ].map((h) => ({ ...h, key: seenWith.get(h.key) ?? h.key }));
  const pools = map.props.filter((p) => p.prop === "still-water").map((p) => p.hex);
  const site: Site = [
    drawn,
    new Set([...rock, ...beyond.keys()]),
    {
      beyond: new Set(beyond.keys()),
      biome,
      rooms: Object.values(map.rooms).map((r) => ({
        hexes: [
          ...r.hexes,
          ...[...placed, ...deep]
            .filter((p) => r.hexes.includes(p.front))
            .map((p) => hexKey(p.hex)),
        ],
        floor: index.rooms.get(r.template)?.floor,
        tall: index.rooms.get(r.template)?.tall,
      })),
      recesses: new Set(opened.map((r) => hexKey(r.hex))),
      landmarks: new Set(deep.map((d) => hexKey(d.hex))),
      fallen: new Set(
        map.props.filter((p) => p.prop === biome.layout.collapse.prop).map((p) => hexKey(p.hex)),
      ),
      shut,
      // Nobody has walked round a trap: that would give it away.
      stands: new Set(
        map.props.filter((p) => !index.props.get(p.prop)?.hidden).map((p) => hexKey(p.hex)),
      ),
      pools,
    },
    new Set(hung),
  ];
  return { site, floor, landmarks, found, seenWith, drawn, rock, all, pools };
}

/** The floor one can walk on, and the hexes of what stands in the way and is not known until it is seen. */
export function waysOf(content: Content, map: RunState["map"]) {
  const index = indexContent(content);
  const floor = new Set(map.floor);
  const things = map.props.filter(({ prop, hex }) => {
    const is = index.props.get(prop);
    // A shut way, noticed or not, is as much of a wall as the stone beside it.
    return is && floor.has(hexKey(hex)) && !is.door && !(is.hidden && is.blocksSight);
  });
  return {
    open: new Set(map.floor.filter((key) => isWalkable(content, map, hexFromKey(key)))),
    things: new Set(things.map((p) => hexKey(p.hex))),
  };
}

/** The colour of gas from a trap. */
const GAS = 0x9fbf5a;

export function createWorldView(
  content: Content,
  renderer: FightRenderer,
  start: RunState,
): WorldView {
  const { stage } = renderer;
  const { hud, view, fog } = stage;
  const index = indexContent(content);
  const map = start.map;
  const biome = index.biomes.get(map.biome) ?? content.biomes[0]!;

  // --- the place ----------------------------------------------------------------

  const { site, floor, landmarks, found, seenWith, drawn, rock, all, pools } = planPlace(
    content,
    map,
  );
  const place = stage.buildPlace(...site);
  // Rats live where no monster does.
  // Those who wait at an odd encounter give nothing away, not even by a room without rats.
  const homes = new Set(start.groups.flatMap((g) => g.monsters.map((m) => hexKey(m.home))));
  const rats = createRats(
    ratRuns(
      Object.values(map.rooms)
        .filter((r) => !r.hexes.some((key) => homes.has(key)))
        .map((r) => new Set(r.hexes)),
      map.props.map((p) => ({ model: index.props.get(p.prop)?.model ?? "", hex: p.hex })),
    ),
    place.plain,
  );
  place.group.add(rats.mesh);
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
  let shownTaken = 0;
  function syncProps(state: RunState, taken: ReadonlySet<string>): void {
    if (state.map.props === shownProps && taken.size === shownTaken) return;
    shownProps = state.map.props;
    shownTaken = taken.size;
    const there = shownProps.filter((placed) => !taken.has(placed.prop));
    place.setProps([
      ...there.map((placed) => ({
        model: index.props.get(placed.prop)?.model ?? "",
        hex: placed.hex,
        used: placed.used === true,
        faces: placed.faces,
      })),
      ...found.map(({ hex, model }) => ({ model, hex })),
      ...landmarks.flatMap((l) => l.props),
    ]);
  }

  // --- where one can walk -----------------------------------------------------------

  const verge = createVerge();
  stage.add(verge.mesh);
  let ways: RunState["map"]["props"] | null = null;
  let drewVerge = 0;
  function drawVerge({ state, explored, visible, now }: WorldFrame): void {
    const { props } = state.map;
    if (ways !== props) {
      ways = props;
      const { open, things } = waysOf(content, state.map);
      verge.setOpen(open, things);
    }
    verge.setKnown({ explored, visible });
    verge.update(drewVerge ? Math.min(0.1, (now - drewVerge) / 1000) : 1);
    drewVerge = now;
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
    for (const { key: k, hex, left } of all) {
      const seen = fogOf(k, frame.explored, frame.visible);
      const light = seen === "visible" ? lightLevel(hex, frame.lit.has(k), sources) : 0;
      fog.set(hex, (1 - darkness(seen, light)) * left, seen === "visible" ? 1 : MEMORY_COLOR);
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
      if (group.state === "hidden") continue;
      const turns = groupTurns(state, group);
      group.monsters.forEach((monster, i) => {
        const key = monsterKey(group.id, i);
        // One who has yet to be called is not to be seen, in a fight or before it.
        if (fighting.has(key) || monster.wave !== undefined) return;
        const home = hexToPixel(monster.home, WORLD_HEX);
        const at = monster.down ? (fell.get(key) ?? { ...home, angle: 0 }) : home;
        if (!monsterShown(monster.down, at, frame)) return;
        const angle =
          monster.down && "angle" in at
            ? (at.angle as number)
            : scatter(monster.home.q, monster.home.r, 41) * Math.PI * 2;
        const spec = specOf(key, monster.elite, () =>
          monsterFigure(content, monster.monster, eliteIn(content, monster), turns[i]),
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
        rings.ring(at, WORLD_HEX * 0.56, 2, ink);
        const known = eliteIn(content, monster);
        if (typeof known === "object")
          rings.ring(at, WORLD_HEX * 0.72, 4, { color: colorNumber(known.color, 0), alpha: 0.8 });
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

  /**
   * Traps that are known: a thin line around each, so that nobody walks into one by mistake. One that is about to go
   * off warns like a monster's blow: whoever stands inside is hurt when the two lines meet.
   */
  function drawTraps({ state, visible }: WorldFrame): void {
    if (state.fight) return;
    for (const placed of state.map.props) {
      const { prop, hex, goesOffAt } = placed;
      const trap = index.traps.get(index.props.get(prop)?.trap ?? "");
      if (!trap || !visible.has(hexKey(hex))) continue;
      const at = hexToPixel(hex, WORLD_HEX);
      if (goesOffAt === undefined) {
        rings.ring(at, WORLD_HEX * 0.86, 2, { color: THEME.trap, alpha: 0.75 });
        continue;
      }
      if (trap.line !== undefined) {
        // One that strikes in a line: every hex of its row.
        const t = Math.max(0, Math.min(1, 1 - (goesOffAt - state.time) / trap.delay));
        for (const h of trapReach(content, state.map, placed)) {
          const spot = hexToPixel(h, WORLD_HEX);
          rings.disc(spot, WORLD_HEX * 0.86, { color: DANGER, alpha: 0.14 + 0.16 * t });
          rings.ring(spot, WORLD_HEX * 0.86, 4, { color: DANGER, alpha: 0.95 });
        }
        continue;
      }
      // As far as the hexes it hurts reach.
      const reach = WORLD_HEX * Math.sqrt(3) * (trap.radius + 0.5);
      const t = Math.max(0, Math.min(1, 1 - (goesOffAt - state.time) / trap.delay));
      rings.disc(at, reach, { color: DANGER, alpha: 0.12 + 0.14 * t });
      rings.ring(at, reach, 5, { color: DANGER, alpha: 0.95 });
      rings.ring(at, reach * t, 3, { color: DANGER, alpha: 0.8 });
    }
  }

  /** The spot that is being searched: a line that runs out as far as the search goes. */
  function drawSearch({ state }: WorldFrame): void {
    if (state.searchUntil === null) return;
    const { seconds, radius } = content.rules.run.explore.search;
    const t = Math.max(0, Math.min(1, 1 - (state.searchUntil - state.time) / seconds));
    const at = toPixels(state.party[0]!.pos);
    const reach = WORLD_HEX * Math.sqrt(3) * (radius + 0.5);
    rings.ring(at, reach, 2, { color: THEME.move, alpha: 0.35 });
    rings.ring(at, reach * t, 3, { color: THEME.move, alpha: 0.8 });
  }

  /** Gas in the air: drifting puffs, and the line up to which it hurts. */
  function drawClouds({ state, now }: WorldFrame): void {
    for (const { trap, at, until } of state.clouds) {
      const cloud = index.traps.get(trap)?.cloud;
      if (!cloud) continue;
      const left = Math.max(0, Math.min(1, (until - state.time) / 1.2));
      const reach = WORLD_HEX * Math.sqrt(3) * (cloud.radius + 0.5);
      const middle = hexToPixel(at, WORLD_HEX);
      rings.disc(middle, reach, { color: GAS, alpha: 0.2 * left });
      // Thicker in places, which go round slowly. They keep apart, or their edges would cut each other.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + now / 2600;
        const puff = {
          x: middle.x + Math.cos(a) * reach * 0.62,
          y: middle.y + Math.sin(a) * reach * 0.62,
        };
        rings.disc(puff, reach * (0.24 + 0.05 * Math.sin(now / 500 + i * 2)), {
          color: GAS,
          alpha: 0.2 * left,
        });
      }
      rings.disc(middle, reach * 0.26, { color: GAS, alpha: 0.24 * left });
      rings.ring(middle, reach, 4, { color: DANGER, alpha: 0.9 * left });
    }
  }

  /** Where the hero last walked with a torch in hand (scene units), and which way it lies once dropped. */
  let dropped: { at: [number, number]; angle: number; hex: HexKey } | null = null;

  /** Fighting takes both hands: the hero drops the torch, and it burns on where the fight began. */
  function dropTorch(frame: WorldFrame): void {
    const at = frame.members[0];
    if (at || !dropped) {
      const from = at ?? toPixels(frame.state.party[0]!.pos);
      const hex = worldToHex({ x: from.x / UNIT, y: from.y / UNIT });
      const middle = hexToPixel(hex, WORLD_HEX);
      // Away from the wall, for whoever stands close to one, and across the view:
      // pointing at the camera it would seem to stand on its flame.
      const [dx, dy] = [(middle.x - from.x) / WORLD_HEX, (middle.y - from.y) / WORLD_HEX];
      const seen = groundToScreen({ x: dx, y: dy });
      const across = screenToGround({
        x: seen.x < 0 ? -1 : 1,
        y: Math.max(-0.3, Math.min(0.3, seen.y)),
      });
      dropped = {
        at: [
          from.x / WORLD_HEX + dx * 0.4 + across.x * 0.1,
          from.y / WORLD_HEX + dy * 0.4 + across.y * 0.1,
        ],
        angle: Math.atan2(across.y, across.x),
        hex: hexKey(hex),
      };
    }
    if (at) return;
    stage.lay(dropped.at, dropped.angle, frame.visible.has(dropped.hex));
    if (!frame.fighting) return;
    // A fight that moves away from it takes some light along, or it would be fought in the dark.
    const [x, z] = [frame.fighting.x / WORLD_HEX, frame.fighting.y / WORLD_HEX];
    const share = lightAlong(Math.hypot(x - dropped.at[0], z - dropped.at[1]));
    if (share > 0)
      stage.fire({
        at: [x, LIGHT_ALONG.height, z],
        size: 0,
        radius: 3,
        weight: 3,
        hand: true,
        covered: true,
        share,
      });
  }

  let before = 0;
  function stirRats(frame: WorldFrame): void {
    const seconds = before ? Math.min(0.1, (frame.now - before) / 1000) * stage.timeScale : 0;
    before = frame.now;
    rats.mesh.visible = stage.lively;
    if (!stage.lively) return;
    const { state, visible } = frame;
    rats.update(seconds, {
      visible,
      people: frame.members.flatMap((at) =>
        at ? [{ x: at.x / WORLD_HEX, y: at.y / WORLD_HEX }] : [],
      ),
      danger:
        state.fight !== null ||
        state.groups.some(
          (g) =>
            g.state !== "hidden" &&
            g.monsters.some((m) => !m.down && m.wave === undefined && visible.has(hexKey(m.home))),
        ),
    });
  }

  /** Which way to look from a place to another. */
  const turned = (from: Point, to: Point | null | undefined, otherwise: number): number =>
    to && Math.hypot(to.x - from.x, to.y - from.y) > 1 ? facing(from, to) : otherwise;

  /** Where whoever speaks stands. */
  function speakerAt({ state, talk, members }: WorldFrame): Point | null | undefined {
    if (!talk) return null;
    const waiting = state.meeting?.people.find((p) => p.build.id === talk.speaker);
    if (waiting) return toPixels(waiting.pos);
    return members[state.party.findIndex((m) => m.build.id === talk.speaker)];
  }
  /** In a talk whoever speaks looks at the player, and everybody else at them. */
  const listening = (frame: WorldFrame, id: string, at: Point, otherwise: number): number =>
    turned(at, id === frame.talk?.speaker ? frame.members[0] : speakerAt(frame), otherwise);

  /** Those who have yet to be spoken to, around their fire: the first on their feet, the others sitting. */
  function drawMet(frame: WorldFrame): void {
    const { state } = frame;
    state.meeting?.people.forEach(({ build, pos, angle }, i) => {
      if (!frame.visible.has(hexKey(worldToHex(pos)))) return;
      const at = toPixels(pos);
      // The key they keep once they are in the party: nobody is made anew when they join.
      const key = memberKey(state.party.length + i);
      stage.figure(
        key,
        specOf(key, build, () => characterFigure(content, build)),
        {
          ...at,
          angle: frame.talk ? listening(frame, build.id, at, angle) : angle,
          guard: false,
          down: false,
          doing: frame.talk || i === 0 ? null : "sit",
        },
      );
      rings.ring(at, WORLD_HEX * 0.5, 2, { color: THEME.companion.edge, alpha: 0.45 });
    });
  }

  function drawParty(frame: WorldFrame): void {
    const { talk } = frame;
    const speech: PlateItem[] = [];
    frame.state.party.forEach((member, i) => {
      const at = frame.members[i];
      const key = memberKey(i);
      if (!at) return;
      const spec = specOf(key, member.build, () => characterFigure(content, member.build));
      const idle = activityOf(index.idles.get(idleOf(frame.state, i) ?? "")?.action);
      const around = frame.rest && (frame.rest.around ?? (i > 0 ? frame.members[0] : null));
      const figure = stage.figure(key, spec, {
        ...at,
        angle: around
          ? Math.atan2(around.y - at.y, around.x - at.x)
          : talk
            ? listening(frame, member.build.id, at, member.angle)
            : member.angle,
        guard: false,
        down: member.downed,
        doing: frame.rest ? "sit" : idle,
      });
      if (!member.downed) {
        const colors = i === 0 ? (THEME.teams.players ?? THEME.companion) : THEME.companion;
        const r = WORLD_HEX * 0.5;
        rings.ring(at, r, 2, { color: colors.edge, alpha: i === 0 ? 0.8 : 0.45 });
        if (i === 0) rings.ring(at, r + 3.5, 1.5, { color: THEME.leaderRing, alpha: 0.7 });
      }
      const said = frame.bubbles.find((b) => b.member === i);
      if (!said) return;
      speech.push(bubble(stage, key, said.text, at, figure.height));
    });
    // All at once, so that bubbles close together push each other apart.
    if (speech.length > 0) hud.add(4, (pen) => pen.plates(speech));
  }

  return {
    draw(frame) {
      syncProps(frame.state, frame.taken);
      updateFog(frame);
      drawVerge(frame);
      rings.clear();
      drawTraps(frame);
      drawClouds(frame);
      drawSearch(frame);
      drawMonsters(frame);
      drawMet(frame);
      drawParty(frame);
      dropTorch(frame);
      if (frame.goal) {
        const pulse = 0.6 + 0.4 * Math.sin(frame.now / 200);
        rings.ring(frame.goal, WORLD_HEX * 0.4, 2.5, { color: THEME.move, alpha: pulse });
      }
      rings.flush();
      for (const { hex, at, flame } of place.flames) {
        // A flame out of sight neither shows nor lights anything.
        if (!frame.visible.has(seenWith.get(hexKey(hex)) ?? hexKey(hex))) continue;
        // A candle gives up its light before a torch does.
        stage.fire({
          ...flame,
          at,
          radius: flame.reach ?? 2 + flame.size * 2.4,
          weight: 0.4 + flame.size * 0.65,
        });
      }
      for (const { hex, at, radius } of place.holes)
        if (frame.visible.has(hexKey(hex))) stage.shaft(at, radius);
      // No drops in a fight: their rings must not be taken for those under people.
      for (const hex of frame.state.fight ? [] : pools) {
        const { x, y } = hexToPixel(hex, 1);
        if (frame.visible.has(hexKey(hex))) stage.pool([x, y]);
      }
      stirRats(frame);
    },
    interact: (member, action, seconds) =>
      stage.find(memberKey(member))?.play(ACTION_GESTURES[action] ?? "reach", seconds),
    drink(member) {
      const drinks = () => stage.find(memberKey(member));
      drinks()?.play("drink");
      window.setTimeout(
        () => drinks()?.struck({ color: MENDED, heavy: false, own: false, healed: true }),
        DOWN_IT_GOES,
      );
    },
    hurt: (member) =>
      stage.find(memberKey(member))?.struck({
        color: THEME.damage.physical!,
        heavy: false,
        own: member === 0,
      }),
    cheer: (state) =>
      state.party.forEach((member, i) => {
        if (!member.downed) stage.find(memberKey(i))?.play("shout", CHEER + i * 0.18);
      }),
    close() {
      place.dispose();
      verge.mesh.removeFromParent();
      verge.dispose();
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
