/**
 * The stone of a place: the shapes of its floors and walls, point by point,
 * from the hexes they stand on. It is most of the work of building a dungeon
 * and needs nothing of the page, so that it can be done on a second thread
 * while the player is still elsewhere (stoneAhead.ts). The same stone comes
 * out wherever it is laid.
 */
import { BufferAttribute, BufferGeometry, Color, MathUtils } from "three";
import type { Biome } from "@dungeonsurge/content";
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { AWAY } from "./iso.ts";
import { layWall, Soup, type FaceEnd, type Shape } from "./masonry.ts";
import { tracks } from "./paths.ts";
import { scatter } from "./shapes.ts";
import { FLOOR_TILES } from "./textures.ts";

export const WALL_HEIGHT = 3;
/** Of a room that asks for it. */
export const TALL_WALL = 4.8;
export const LOW_WALL = 0.42;
/** Where a wall was built higher than the rest, and nothing lies behind it. */
export const HIGH_WALL = 3.9;

/** So far from its middle a wall still hides whoever stands behind it, this near (hexes). */
const BESIDE = { off: 0.8, far: 3.4 };

/**
 * Whether a wall hex must be cut low: a floor lies close behind it, as the camera looks. One that
 * no floor lies before shows nothing but its dark back: it is cut for a floor behind its edges too.
 */
export function isLowWall(wall: Hex, isFloor: (h: Hex) => boolean, far = 5): boolean {
  const p = hexToPixel(wall, 1);
  /** A floor so far behind the wall (before it, if negative) and so far to its side. */
  const floorAt = (d: number, side = 0): boolean =>
    isFloor(pixelToHex(p.x + AWAY.x * d - AWAY.y * side, p.y + AWAY.y * d + AWAY.x * side, 1));
  // What a wall of full height hides behind it, on the ground.
  for (let d = 1; d <= far; d += 0.8) if (floorAt(d)) return true;
  const { off } = BESIDE;
  if ([0, off, -off].some((side) => floorAt(-1.3, side))) return false;
  for (let d = 1; d <= BESIDE.far; d += 0.8) if (floorAt(d, off) || floorAt(d, -off)) return true;
  return false;
}

/** What a room can be paved with, the later ones lying over the earlier where they meet. */
const FLOORS = ["slabs", "cobbles", "broken"] as const;
export type FloorKind = (typeof FLOORS)[number];

export interface PlaceLook {
  /** Which of the rock only fills the dark in front (`foreground`). */
  beyond?: ReadonlySet<HexKey>;
  biome: Pick<Biome, "floorColor" | "wallColor" | "look">;
  /** The rooms, each with its own floor; what lies between them is paved with the biome's. */
  rooms?: ReadonlyArray<{
    hexes: readonly HexKey[];
    floor?: FloorKind | undefined;
    tall?: boolean | undefined;
  }>;
  /** Floor that is a recess in a wall (recesses.ts): nothing hangs in there by chance. */
  recesses?: ReadonlySet<HexKey>;
  /** Floor under a landmark (landmarks.ts), which brings all that is there. */
  landmarks?: ReadonlySet<HexKey>;
  /** Floor that lies under a collapse: the walls beside it came down with it. */
  fallen?: ReadonlySet<HexKey>;
  /** Ways into a room that are shut at first: the hex of the door, and all the floor that lies behind it. */
  shut?: ReadonlyArray<{ door: HexKey; behind: readonly HexKey[] }>;
  /** Where something stands that one walks round. */
  stands?: ReadonlySet<HexKey>;
  /** Where water has come up through the floor. */
  pools?: readonly Hex[];
}

/** Corner `i` of a hex of size 1, clockwise seen from above, starting to the north-east. */
const corner = (p: Point, i: number, size = 1): [number, number] => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return [p.x + Math.cos(a) * size, p.y + Math.sin(a) * size];
};

/** The neighbour across the edge from corner `i` to the next one. */
export const ACROSS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

export const neighbour = (h: Hex, i: number): Hex => {
  const d = ACROSS[(i + 6) % 6] as Hex;
  return { q: h.q + d.q, r: h.r + d.r };
};

/** Where a thing hangs on a wall: the foot of the wall's face, and the way it faces. */
export interface Mount {
  x: number;
  z: number;
  /** Direction from the wall into the room, radians on the ground. */
  out: number;
}

/**
 * Corner `i` of a hex, as a place is built. Where floor meets rock, the hexes'
 * zigzag is drawn halfway in: a row of them makes one straight wall.
 */
export function bent(h: Hex, i: number, isFloor: (h: Hex) => boolean): [number, number] {
  const around = [h, neighbour(h, i - 1), neighbour(h, i)];
  const floors = around.map(isFloor);
  const count = floors.filter(Boolean).length;
  const [x, z] = corner(hexToPixel(h, 1), i);
  if (count === 0 || count === 3) return [x, z];
  // The one that differs from the other two gives way.
  const alone = hexToPixel(around[floors.indexOf(count === 1)]!, 1);
  return [alone.x + (x - alone.x) * 0.75, alone.y + (z - alone.y) * 0.75];
}

/** The side of a wall hex that looks on its neighbour `i`: its middle, and the way it faces. */
export function faceOf(wall: Hex, i: number, isFloor: (h: Hex) => boolean): Mount {
  const [ax, az] = bent(wall, i, isFloor);
  const [bx, bz] = bent(wall, i + 1, isFloor);
  return { x: (ax + bx) / 2, z: (az + bz) / 2, out: Math.atan2(ax - bx, bz - az) };
}

/** The room each hex belongs to. */
export const roomsByHex = (rooms: PlaceLook["rooms"] = []) =>
  new Map(rooms.flatMap((room) => room.hexes.map((key) => [key, room] as const)));

/** Slow blotches over the ground, 0 to 1: where damp and dirt gathered. */
export function blotch(x: number, z: number, salt: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - x0);
  const fz = ease(z - z0);
  const near = scatter(x0, z0, salt) * (1 - fx) + scatter(x0 + 1, z0, salt) * fx;
  const far = scatter(x0, z0 + 1, salt) * (1 - fx) + scatter(x0 + 1, z0 + 1, salt) * fx;
  return near * (1 - fz) + far * fz;
}

type Line = [ax: number, az: number, bx: number, bz: number];

/** How far a point is from a line between two others. */
function away(x: number, z: number, [ax, az, bx, bz]: Line): number {
  const [ex, ez] = [bx - ax, bz - az];
  const k = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(x - ax - ex * k, z - az - ez * k);
}

/** Where a corridor opens into a room. */
export interface Openings {
  /** Where the wall ends beside it: the wall, a place just inside it, and how the opening lies. */
  jambs: Array<{ wall: Hex; x: number; z: number; turn: number }>;
  /** Places for stones, one after the other across the opening, and how long each is. */
  sills: Array<{ x: number; z: number; turn: number; long: number }>;
  /** The middle of each. */
  gates: Point[];
}

/** How far into the wall the middle of a jamb stands: hardly in the way of who walks by. */
const INTO_WALL = 0.3;

/** The openings of all rooms. Recesses are neither room nor corridor, and a shut way brings its own frame. */
export function openings(
  floor: ReadonlySet<HexKey>,
  rooms: PlaceLook["rooms"],
  recesses: ReadonlySet<HexKey> = new Set(),
): Openings {
  const roomOf = roomsByHex(rooms);
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  type End = { x: number; z: number; wall: Hex };
  /** Sides of hexes that hang together, by the corners they have; and where walls end at them. */
  const spans = new Map<string, { corners: Set<string>; ends: Map<string, End> }>();
  for (const [key, room] of roomOf) {
    if (!floor.has(key) || recesses.has(key)) continue;
    const h = hexFromKey(key);
    for (let i = 0; i < 6; i++) {
      const out = hexKey(neighbour(h, i));
      if (!floor.has(out) || roomOf.get(out) === room || recesses.has(out)) continue;
      const span = { corners: new Set<string>(), ends: new Map<string, End>() };
      for (const [k, wall] of [
        [i, neighbour(h, i - 1)],
        [i + 1, neighbour(h, i + 1)],
      ] as const) {
        const [x, z] = bent(h, k, isFloor);
        const at = `${x.toFixed(2)},${z.toFixed(2)}`;
        span.corners.add(at);
        if (!isFloor(wall)) span.ends.set(at, { x, z, wall });
      }
      for (const other of new Set([...span.corners].flatMap((c) => spans.get(c) ?? []))) {
        for (const c of other.corners) span.corners.add(c);
        for (const [c, end] of other.ends) span.ends.set(c, end);
      }
      for (const c of span.corners) spans.set(c, span);
    }
  }
  const found: Openings = { jambs: [], sills: [], gates: [] };
  for (const { ends } of new Set(spans.values())) {
    const [a, b] = [...ends.values()];
    // One that runs round a whole side of its room is no gate.
    if (!a || !b || ends.size > 2) continue;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const wide = Math.hypot(dx, dz);
    found.gates.push({ x: a.x + dx / 2, y: a.z + dz / 2 });
    const turn = -Math.atan2(dz, dx);
    for (const { x, z, wall } of [a, b]) {
      const p = hexToPixel(wall, 1);
      const far = Math.hypot(p.x - x, p.y - z);
      found.jambs.push({
        wall,
        x: x + ((p.x - x) / far) * INTO_WALL,
        z: z + ((p.y - z) / far) * INTO_WALL,
        turn,
      });
    }
    const count = Math.max(1, Math.round(wide));
    for (let i = 0; i < count; i++) {
      const k = (i + 0.5) / count;
      found.sills.push({ x: a.x + dx * k, z: a.z + dz * k, turn, long: wide / count });
    }
  }
  return found;
}

/** Into how many parts each side of a floor triangle is cut near walls, for the shade at their feet. */
const FINE = 5;

/** How far from its middle a pool's last water stands in the joints (scene units). */
const POOL = 2.9;

/**
 * How high water stands at a point of a pool, as a share of the floor's
 * relief. Level over most of it, a little under the tops of the slabs: those
 * that have sunk are covered, the others stand out, and so the stones make
 * its edge. Round it only the joints are full.
 */
function waterAt(x: number, z: number): number {
  const a = Math.atan2(z, x);
  const wander = 1 + Math.sin(a * 2 + 1.2) * 0.12 + Math.sin(a * 3 + 2.5) * 0.08;
  const far = Math.hypot(x, z / 0.86) / wander / (POOL / 1.2);
  const between = (from: number, to: number) =>
    Math.min(1, Math.max(0, (far - from) / (to - from)));
  return 0.96 - 0.13 * between(0.15, 0.82) - 0.33 * between(0.82, 0.92) - 0.5 * between(0.92, 1);
}

/** Chunks of this many hexes a side: each is drawn only when the camera sees it. */
const CHUNK = 10;

const UP = [0, 1, 0] as const;

/** What stands where, before any stone is laid. */
export interface Ground {
  isFloor(h: Hex): boolean;
  roomOf: ReadonlyMap<HexKey, NonNullable<PlaceLook["rooms"]>[number]>;
  /** How high the walls stand. */
  low: ReadonlyMap<HexKey, number>;
  open: Openings;
  walked: readonly Line[];
  /** How worn the floor is by feet, 0 to 1. */
  trodden(x: number, z: number, lines?: readonly Line[]): number;
}

/** How high the walls stand, each hex of rock. `whole`: walls that something hangs on: their tops have not come down. */
function heights(
  rock: ReadonlySet<HexKey>,
  look: PlaceLook,
  whole: ReadonlySet<HexKey>,
  isFloor: Ground["isFloor"],
  roomOf: Ground["roomOf"],
): Map<HexKey, number> {
  // Higher, it would hide what lies further behind it.
  const tall = (h: Hex) =>
    hexNeighbors(h).some((n) => roomOf.get(hexKey(n))?.tall) && !isLowWall(h, isFloor, 7.4);
  /** Whole pieces of wall, some rooms long: the skyline of a place is not one level line. */
  const higher = (h: Hex): boolean => {
    const p = hexToPixel(h, 1);
    return blotch(p.x * 0.17, p.y * 0.17, 9) > 0.52 && !isLowWall(h, isFloor, 6.2);
  };
  const low = new Map<HexKey, number>();
  for (const key of rock) {
    const h = hexFromKey(key);
    if (look.beyond?.has(key)) {
      // One level all over: steps between them would draw the hexes.
      low.set(key, LOW_WALL * 0.6);
      continue;
    }
    // Broken tops: a cut wall is a course higher or lower, and here and there
    // the top of a tall one has come down.
    const ruined = hexNeighbors(h).some((n) => look.fallen?.has(hexKey(n)));
    const fallen = ruined
      ? 0.6 + scatter(h.q, h.r, 7) * 0.6
      : !whole.has(key) && scatter(h.q, h.r, 5) < 0.13
        ? 0.55 + scatter(h.q, h.r, 6) * 0.6
        : 0;
    low.set(
      key,
      isLowWall(h, isFloor)
        ? LOW_WALL * (0.6 + Math.floor(scatter(h.q, h.r, 3) * 3) * 0.42)
        : (ruined ? WALL_HEIGHT : tall(h) ? TALL_WALL : higher(h) ? HIGH_WALL : WALL_HEIGHT) -
            Math.round(fallen / 0.3) * 0.3,
    );
  }
  return low;
}

export function groundOf(
  floor: ReadonlySet<HexKey>,
  rock: ReadonlySet<HexKey>,
  look: PlaceLook,
  /** Walls that something hangs on: their tops have not come down. */
  whole: ReadonlySet<HexKey>,
): Ground {
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  const roomOf = roomsByHex(look.rooms);
  const low = heights(rock, look, whole, isFloor, roomOf);
  const doors = (look.shut ?? []).map(({ door }) => door);
  const open = openings(floor, look.rooms, new Set([...(look.recesses ?? []), ...doors]));
  const walked = (look.rooms ?? []).flatMap((room) => tracks(room.hexes, open.gates, look.stands));
  /** How worn the floor is by feet, 0 to 1. */
  const trodden = (x: number, z: number, lines: readonly Line[] = walked): number => {
    const near = Math.min(9, ...lines.map((line) => away(x, z, line)));
    // Nobody walks on a line: its edge wanders.
    return 1 - MathUtils.smoothstep(near + (blotch(x * 1.3, z * 1.3, 9) - 0.5) * 0.7, 0.35, 1.15);
  };
  return { isFloor, roomOf, low, open, walked, trodden };
}

/** A stretch of floor or wall, of one material. */
export interface LaidStone {
  kind: "floor" | "over" | "wet" | "wall" | "top";
  /** For floors: what it is paved with. */
  paving: FloorKind;
  shape: Shape;
  /** The same points bare, for what is pointed at. */
  points: Float32Array<ArrayBuffer>;
  /** What it all lies in: x, y, z, radius. */
  ball: readonly [number, number, number, number];
}

/** The colour of a stone at a point of this place: `c` under the damp and the moss. */
function wear(look: PlaceLook): (c: Color, x: number, z: number, damp?: number) => Color {
  const mossTone = new Color(look.biome.look.wall.moss);
  return (c, x, z, damp = 1) => {
    c.multiplyScalar(1 - 0.34 * damp * Math.max(0, blotch(x * 0.45, z * 0.45, 7) * 2 - 0.9));
    const green = Math.max(0, blotch(x * 0.3, z * 0.3, 8) * 2.4 - 1.5) * damp;
    return c.lerp(mossTone, Math.min(0.45, green * 0.6));
  };
}

/** The sides and the top of one hex of rock. */
function layWallHex(
  look: PlaceLook,
  { isFloor, low }: Pick<Ground, "isFloor" | "low">,
  key: HexKey,
  wall: Soup,
  top: Soup,
): void {
  const { look: style, wallColor } = look.biome;
  const tone = new Color();
  const dark = new Color();
  const wallTone = new Color(wallColor);
  const tints = style.wall.tints.map((c) => new Color(c));
  const worn = wear(look);
  const height = low.get(key)!;
  const hexagon = (soup: Soup, h: Hex, y: number, c: Color, uv: number) => {
    const p = hexToPixel(h, 1);
    for (let i = 0; i < 6; i++) {
      const [ax, az] = bent(h, i, isFloor);
      const [bx, bz] = bent(h, i + 1, isFloor);
      for (const [x, z] of [
        [p.x, p.y],
        [bx, bz],
        [ax, az],
      ] as const)
        soup.vertex(x, y, z, UP, x * uv, -z * uv, c);
    }
  };

  const h = hexFromKey(key);
  tone.copy(wallTone).multiplyScalar(0.92 + scatter(h.q, h.r, 2) * 0.14);
  for (let i = 0; i < 6; i++) {
    const d = ACROSS[i] as Hex;
    const next = { q: h.q + d.q, r: h.r + d.r };
    const beside = low.get(hexKey(next)) ?? (isFloor(next) ? 0 : height);
    if (beside >= height - 0.01) continue;
    const grounded = isFloor(next);
    const facing = (wall: Hex, k: number): [number, number] => {
      const { out } = faceOf(wall, k, isFloor);
      return [Math.cos(out), Math.sin(out)];
    };
    /** What is round the corner at one end: another side of this block, or the wall next to it. */
    const end = (k: number, way: 1 | -1): FaceEnd => {
      const [x, z] = bent(h, k, isFloor);
      const third = ACROSS[(i + way + 6) % 6] as Hex;
      const t = { q: h.q + third.q, r: h.r + third.r };
      const there = low.get(hexKey(t)) ?? 0;
      if (isFloor(t) || !grounded)
        return { x, z, next: facing(h, i + way), wraps: isFloor(t) ? height - 0.17 : 0 };
      return { x, z, next: facing(t, i - way), wraps: Math.min(there, height) - 0.17 };
    };
    const normal = facing(h, i);
    const { x, z } = faceOf(h, i, isFloor);
    // Damp and soot gather at the foot, and it is dark there.
    const stain = worn(dark.copy(tone), x, z, 1.6).clone();
    const dry = tone.clone();
    // A step on top of the rock is nearly as dark as the rock, or it would seem to hang there.
    const lit = grounded ? 1 : 0.3;
    layWall(wall, {
      a: end(i, -1),
      b: end(i + 1, 1),
      normal,
      from: beside,
      to: height,
      grounded,
      tone: (y, into) => {
        const up = Math.min(1, (y - beside) / 0.9);
        return into
          .copy(stain)
          .lerp(dry, up)
          .multiplyScalar((0.4 + 0.6 * Math.min(1, up * 2.4)) * lit);
      },
      course: style.wall.course,
      tints,
      salt: [h.q + i * 0.13, h.r],
    });
  }
  // Nothing to see up there: nearly black, so that the eye stays in the room.
  tone.multiplyScalar(height > 1 ? 0.16 : 0.34);
  hexagon(top, h, height - 0.05, tone, 0.3);
}

/**
 * The wall as it stands while a way through it is shut and nobody has noticed: laid as if there were nothing but rock
 * behind it. Its stones are those of the wall on either side, so that nothing gives it away.
 */
export function layShut(
  floor: ReadonlySet<HexKey>,
  look: PlaceLook,
  whole: ReadonlySet<HexKey>,
  { door, behind }: NonNullable<PlaceLook["shut"]>[number],
): Array<{ kind: "wall" | "top"; shape: Shape }> {
  const without = new Set(floor);
  for (const key of [door, ...behind]) without.delete(key);
  const isFloor = (h: Hex) => without.has(hexKey(h));
  const at = hexFromKey(door);
  const round = (keys: readonly Hex[]) => new Set(keys.map(hexKey));
  const near = round([at, ...hexNeighbors(at)]);
  // The corners of a wall depend on those next to it. Rock that no floor lies beside is nowhere drawn.
  const rock = new Set(
    [...round([...near].flatMap((key) => hexNeighbors(hexFromKey(key))))].filter(
      (key) => !without.has(key) && hexNeighbors(hexFromKey(key)).some(isFloor),
    ),
  );
  const low = heights(rock, look, whole, isFloor, roomsByHex(look.rooms));
  const [wall, top] = [new Soup(), new Soup()];
  for (const key of near) if (rock.has(key)) layWallHex(look, { isFloor, low }, key, wall, top);
  return [
    { kind: "wall", shape: wall.shape() },
    { kind: "top", shape: top.shape() },
  ];
}

/** Lays all the floors and walls of a place. */
export function layStone(floor: ReadonlySet<HexKey>, look: PlaceLook, ground: Ground): LaidStone[] {
  const { look: style } = look.biome;
  const { isFloor, roomOf, low, walked, trodden } = ground;
  const paved = (h: Hex): FloorKind => roomOf.get(hexKey(h))?.floor ?? style.floor;

  const floorSoups = () => ({ slabs: new Soup(), cobbles: new Soup(), broken: new Soup() });
  type Soups = Record<"floor" | "over" | "wet", Record<FloorKind, Soup>> & {
    wall: Soup;
    top: Soup;
  };
  const soups = new Map<string, Soups>();
  const soupOf = (h: Hex) => {
    const key = `${Math.floor(h.q / CHUNK)},${Math.floor(h.r / CHUNK)}`;
    let s = soups.get(key);
    if (!s)
      soups.set(
        key,
        (s = {
          floor: floorSoups(),
          over: floorSoups(),
          wet: floorSoups(),
          wall: new Soup(),
          top: new Soup(),
        }),
      );
    return s;
  };
  const floorTone = new Color(look.biome.floorColor);
  const tone = new Color();
  const dark = new Color();
  const dustTone = new Color(style.dust);
  const worn = wear(look);
  for (const key of floor) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    tone.copy(floorTone).multiplyScalar(0.93 + scatter(h.q, h.r, 1) * 0.12);
    const kind = paved(h);
    const beside = hexNeighbors(h).filter(isFloor);
    // Floors that run out over this one: their last stones lie among its own.
    const running = FLOORS.slice(FLOORS.indexOf(kind) + 1).filter((k) =>
      beside.some((n) => paved(n) === k),
    );
    // Where walls stand near: little light gets into the corner under them.
    const feet = [h, ...beside].flatMap((n) => {
      return ACROSS.flatMap((_, i) =>
        isFloor(neighbour(n, i)) ? [] : [[...bent(n, i, isFloor), ...bent(n, i + 1, isFloor)]],
      );
    }) as Line[];
    const pools = (look.pools ?? [])
      .map((pool) => hexToPixel(pool, 1))
      .filter((at) => Math.hypot(at.x - p.x, at.y - p.y) < POOL + 1);
    const soup = soupOf(h)[pools.length > 0 ? "wet" : "floor"][kind];
    const over = running.map((k) => ({
      soup: soupOf(h).over[k],
      from: beside
        .filter((n) => paved(n) === k)
        .flatMap((n) =>
          ACROSS.map((_, i): Line => [...bent(n, i, isFloor), ...bent(n, i + 1, isFloor)]),
        ),
    }));
    const steps = walked.filter((line) => away(p.x, p.y, line) < 2.6);
    const spot = (x: number, z: number): void => {
      let open = 1;
      let near = 9;
      for (const line of feet) near = Math.min(near, away(x, z, line));
      open -= 0.62 * Math.exp(-((near / 0.2) ** 2)) + 0.24 * Math.exp(-near / 0.6);
      const feetOn = steps.length > 0 ? trodden(x, z, steps) : 0;
      worn(dark.copy(tone).multiplyScalar(open), x, z, 1 - feetOn * 0.8);
      // Feet polish the stone pale; dust and earth stay where nobody walks, by the walls.
      const dust = Math.max(0, 1 - Math.abs(near - 0.35) / 0.75) * blotch(x * 0.9, z * 0.9, 10);
      dark.lerp(dustTone, dust * 0.6 * (1 - feetOn));
      if (roomOf.has(key)) dark.multiplyScalar(0.8 + feetOn * 1.2);
      const water = Math.max(0, ...pools.map((at) => waterAt(x - at.x, z - at.y)));
      soup.vertex(x, 0, z, UP, x * FLOOR_TILES, -z * FLOOR_TILES, dark, water);
      for (const { soup, from } of over) {
        const share = 1 - Math.min(...from.map((line) => away(x, z, line))) / 0.8;
        soup.vertex(x, 0.003, z, UP, x * FLOOR_TILES, -z * FLOOR_TILES, dark, Math.max(0, share));
      }
    };
    const parts = feet.length + over.length + pools.length + steps.length > 0 ? FINE : 1;
    for (let i = 0; i < 6; i++) {
      const [ax, az] = bent(h, i, isFloor);
      const [bx, bz] = bent(h, i + 1, isFloor);
      const at = (a: number, b: number): [number, number] => [
        p.x + ((ax - p.x) * a + (bx - p.x) * b) / parts,
        p.y + ((az - p.y) * a + (bz - p.y) * b) / parts,
      ];
      for (let a = 0; a < parts; a++)
        for (let b = 0; a + b < parts; b++) {
          spot(...at(a, b));
          spot(...at(a, b + 1));
          spot(...at(a + 1, b));
          if (a + b + 1 >= parts) continue;
          spot(...at(a + 1, b));
          spot(...at(a, b + 1));
          spot(...at(a + 1, b + 1));
        }
    }
  }

  for (const key of low.keys()) {
    const { wall, top } = soupOf(hexFromKey(key));
    layWallHex(look, ground, key, wall, top);
  }

  const laid: LaidStone[] = [];
  for (const s of soups.values()) {
    for (const [soup, kind, paving] of [
      ...FLOORS.map((k) => [s.floor[k], "floor", k] as const),
      ...FLOORS.map((k) => [s.over[k], "over", k] as const),
      ...FLOORS.map((k) => [s.wet[k], "wet", k] as const),
      [s.wall, "wall", style.floor],
      [s.top, "top", style.floor],
    ] as const) {
      const shape = soup.shape();
      const count = shape.data.length / Soup.SIZE;
      if (count === 0) continue;
      const points = new Float32Array(count * 3);
      for (let i = 0; i < count; i++)
        for (let k = 0; k < 3; k++) points[i * 3 + k] = shape.data[i * Soup.SIZE + k]!;
      const bare = new BufferGeometry().setAttribute("position", new BufferAttribute(points, 3));
      bare.computeBoundingSphere();
      const { center, radius } = bare.boundingSphere!;
      laid.push({ kind, paving, shape, points, ball: [center.x, center.y, center.z, radius] });
    }
  }
  return laid;
}
