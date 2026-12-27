/**
 * The dungeon as a place: floors of flagstones, walls of blocks, furniture
 * and dressing, from a set of floor hexes and the rock around them. Built
 * once. Walls between the camera and a floor are cut low, so that no room
 * hides behind its own wall.
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Material,
  type WebGLRenderer,
} from "three";
import type { Biome, Stone } from "@dungeonsurge/content";
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { AWAY } from "./iso.ts";
import { DRESSING } from "./models/dressing.ts";
import { LANDMARK_MODELS } from "./models/landmarks.ts";
import { LOW_PROPS, PROP_MODELS, UNKNOWN_PROP } from "./models/props.ts";
import { GRATE, GRATE_MODEL, LIT_GRATE_MODEL } from "./models/grate.ts";
import { RECESS_MODELS, TALL_ARCH } from "./models/recesses.ts";
import {
  SceneryBuilder,
  stain,
  type Flame,
  type Matter,
  type PropModel,
  type Scenery,
} from "./models/scenery.ts";
import { CORNER_WEBS, FALLEN_BLOCKS } from "./models/wear.ts";
import { shapesNamed } from "./models/needs.ts";
import { loadWorn, wornLoaded } from "./models/worn.ts";
import { layWall, Soup, type FaceEnd } from "./masonry.ts";
import { keepOnlyPoints } from "./sent.ts";
import { Standing } from "./standing.ts";
import { tracks } from "./paths.ts";
import type { FogField } from "./shade.ts";
import { scatter } from "./shapes.ts";
import { lay, loadSurfaces, type SurfaceKind, type Surfaces } from "./surfaces.ts";
import { stirred, type Life } from "./life.ts";
import { blot, cobweb, contact, FLOOR_TILES, floorSlab } from "./textures.ts";

export const WALL_HEIGHT = 3;
/** Of a room that asks for it. */
export const TALL_WALL = 4.8;
export const LOW_WALL = 0.42;
/** Where a wall was built higher than the rest, and nothing lies behind it. */
export const HIGH_WALL = 3.9;
/** The heights of walls that have not come down. */
const HEIGHTS: readonly number[] = [WALL_HEIGHT, HIGH_WALL, TALL_WALL];

/** Whether a wall hex must be cut low: a floor lies close behind it, as the camera looks. */
export function isLowWall(wall: Hex, isFloor: (h: Hex) => boolean, far = 5): boolean {
  const p = hexToPixel(wall, 1);
  // What a wall of full height hides behind it, on the ground.
  for (let d = 1; d <= far; d += 0.8) {
    if (isFloor(pixelToHex(p.x + AWAY.x * d, p.y + AWAY.y * d, 1))) return true;
  }
  return false;
}

/** Below this height a wall can hold neither a torch nor a banner. */
const HOLDS = 2;
/** No wall that came down beside a collapse is lower. */
const RUINED = 1.8;

/** From the centre of a hex to its edges. */
const REACH = Math.sqrt(3) / 2;

/**
 * Corner `i` of a hex, as a place is built. Where floor meets rock, the hexes'
 * zigzag is drawn halfway in: a row of them makes one straight wall.
 */
function bent(h: Hex, i: number, isFloor: (h: Hex) => boolean): [number, number] {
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
function faceOf(wall: Hex, i: number, isFloor: (h: Hex) => boolean): Mount {
  const [ax, az] = bent(wall, i, isFloor);
  const [bx, bz] = bent(wall, i + 1, isFloor);
  return { x: (ax + bx) / 2, z: (az + bz) / 2, out: Math.atan2(ax - bx, bz - az) };
}

/** Where a thing hangs on a wall: the foot of the wall's face, and the way it faces. */
export interface Mount {
  x: number;
  z: number;
  /** Direction from the wall into the room, radians on the ground. */
  out: number;
}

/**
 * The wall face a torch placed on `hex` hangs on, or null when no wall there
 * is tall enough to hold it. The hex may be floor, with walls around it, or
 * the wall itself, beside a corridor. Of several faces, the one the camera
 * sees best.
 */
export function wallMount(
  hex: Hex,
  isFloor: (h: Hex) => boolean,
  wallHeight: (h: Hex) => number,
): Mount | null {
  const inWall = !isFloor(hex);
  if (inWall && wallHeight(hex) < HOLDS) return null;
  let best: Mount | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 6; i++) {
    const d = ACROSS[i] as Hex;
    const next = { q: hex.q + d.q, r: hex.r + d.r };
    if (inWall ? !isFloor(next) : isFloor(next) || wallHeight(next) < HOLDS) continue;
    const face = inWall ? faceOf(hex, i, isFloor) : faceOf(next, i + 3, isFloor);
    const score = -(Math.cos(face.out) * AWAY.x + Math.sin(face.out) * AWAY.y);
    if (score <= bestScore + 1e-6) continue;
    bestScore = score;
    best = face;
  }
  return best;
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
  /** Where something stands that one walks round. */
  stands?: ReadonlySet<HexKey>;
  /** Where water has come up through the floor. */
  pools?: readonly Hex[];
}

export interface PropPlacement {
  model: string;
  hex: Hex;
  used?: boolean;
  /** The neighbour it faces (0 is east, then clockwise); without it, the way its model stands. */
  faces?: number | undefined;
}

export interface Place {
  readonly group: Standing;
  /** What plain painted things are drawn with. */
  readonly plain: Material;
  /** Stands these props in place of the ones there. */
  setProps(props: readonly PropPlacement[]): void;
  /** Where the props' flames burn, with the hex each prop stands on. */
  readonly flames: ReadonlyArray<{ hex: Hex; flame: Flame; at: [number, number, number] }>;
  /** Where daylight comes in through the roof. */
  readonly holes: ReadonlyArray<{ hex: Hex; at: [number, number]; radius: number }>;
  dispose(): void;
}

/** What seats are drawn up to. */
const TABLES: ReadonlySet<string> = new Set(["table", "set-table", "writing-desk"]);

export interface PlaceMaterials {
  floor: Record<FloorKind, Material>;
  /** The same where they run out over another floor. */
  floorOver: Record<FloorKind, Material>;
  /** The same with water standing in them. */
  floorWet: Record<FloorKind, Material>;
  wall(stone: Stone): Material;
  /** The inside of a wall, seen where it was cut. */
  fill(stone: Stone): Material;
  matter: Record<Matter, Material>;
  surfaces: Surfaces;
}

/** The surfaces are loaded once for the whole page. `simple` is for a machine without a graphics card. */
export function placeMaterials(
  fog: FogField,
  renderer: WebGLRenderer,
  simple: boolean,
  life: Life,
): PlaceMaterials {
  const surfaces = loadSurfaces(renderer, simple, true);
  const laid = (kind: SurfaceKind, { depth = 0, times = 0, over = false, water = false } = {}) =>
    lay(
      fog.patch(new MeshLambertMaterial({ vertexColors: true })),
      surfaces.reliefs[kind],
      surfaces.deep,
      {
        depth,
        over,
        ...(water && { water: life }),
        ...(times > 0 && !simple && { grain: { relief: surfaces.reliefs.grain, times } }),
      },
    );
  // Made when a biome first asks for it.
  const once = (make: (stone: Stone) => Material) => {
    const made = new Map<Stone, Material>();
    return (stone: Stone): Material => {
      const material = made.get(stone) ?? make(stone);
      made.set(stone, material);
      return material;
    };
  };
  return {
    surfaces,
    floor: {
      slabs: laid("slabs", { depth: 0.085, times: 7 }),
      cobbles: laid("cobbles", { depth: 0.085, times: 7 }),
      broken: laid("broken", { depth: 0.1, times: 7 }),
    },
    floorOver: {
      slabs: laid("slabs", { depth: 0.085, times: 7, over: true }),
      cobbles: laid("cobbles", { depth: 0.085, times: 7, over: true }),
      broken: laid("broken", { depth: 0.1, times: 7, over: true }),
    },
    floorWet: {
      slabs: laid("slabs", { depth: 0.085, times: 7, water: true }),
      cobbles: laid("cobbles", { depth: 0.085, times: 7, water: true }),
      broken: laid("broken", { depth: 0.1, times: 7, water: true }),
    },
    // Walls and props look alike, but one material for both would change its shader back and forth.
    wall: once((stone) => {
      const material = laid(stone, { times: 2.3 });
      // In the dark, its blocks differ more (lamplight.ts).
      material.defines = { ...material.defines, BLOCKS: "" };
      return material;
    }),
    fill: once((stone) => laid(stone, { depth: 0.09, times: 3 })),
    matter: {
      stone: laid("rock", { times: 2.3 }),
      iron: laid("iron"),
      wood: laid("timber"),
      cloth: laid("cloth"),
      hung: stirred(laid("cloth"), life, "cloth"),
      // Seen this small, the grain of a hide is that of a stone.
      leather: laid("grain"),
      plain: fog.patch(new MeshLambertMaterial({ vertexColors: true })),
      web: stirred(
        fog.patch(
          new MeshLambertMaterial({
            vertexColors: true,
            map: cobweb(),
            transparent: true,
            depthWrite: false,
            side: DoubleSide,
            // Or three.js draws the back and the front apart, and looks its shader up each time.
            forceSinglePass: true,
          }),
        ),
        life,
        "web",
      ),
      stain: fog.patch(
        new MeshLambertMaterial({
          vertexColors: true,
          map: blot(),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
      shade: fog.patch(
        new MeshBasicMaterial({
          vertexColors: true,
          map: contact(),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
      glow: fog.patch(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    },
  };
}

/** Corner `i` of a hex of size 1, clockwise seen from above, starting to the north-east. */
const corner = (p: Point, i: number, size = 1): [number, number] => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return [p.x + Math.cos(a) * size, p.y + Math.sin(a) * size];
};

/** The neighbour across the edge from corner `i` to the next one. */
const ACROSS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

const neighbour = (h: Hex, i: number): Hex => {
  const d = ACROSS[(i + 6) % 6] as Hex;
  return { q: h.q + d.q, r: h.r + d.r };
};

const UP = [0, 1, 0] as const;

const sceneryCache = new Map<string, Scenery>();
function sceneryOf(key: string, build: (b: SceneryBuilder) => void): Scenery {
  let s = sceneryCache.get(key);
  if (!s) {
    // Its place is built again once the shaped props are there: until then nothing is, not half of it.
    if (!wornLoaded()) return {};
    const b = new SceneryBuilder();
    build(b);
    s = b.build();
    // Until the shaped props are there, what is built may lack some of its parts.
    if (wornLoaded()) sceneryCache.set(key, s);
  }
  return s;
}

/** Slow blotches over the ground, 0 to 1: where damp and dirt gathered. */
function blotch(x: number, z: number, salt: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - x0);
  const fz = ease(z - z0);
  const near = scatter(x0, z0, salt) * (1 - fx) + scatter(x0 + 1, z0, salt) * fx;
  const far = scatter(x0, z0 + 1, salt) * (1 - fx) + scatter(x0 + 1, z0 + 1, salt) * fx;
  return near * (1 - fz) + far * fz;
}

interface Stand {
  x: number;
  /** Height it stands at; the floor when absent. */
  y?: number;
  z: number;
  turn: number;
  scale: number;
  /** The hex of the prop it is. */
  hex?: Hex;
}

/** What a mesh of a place is, to tell what a click is on (pick.ts). Kept as its `userData`. */
export interface PlacePart {
  part: "floor" | "wall" | "thing";
  /** A thing: what it was made from, and where each instance belongs when it is a prop. */
  key?: string;
  hexes?: ReadonlyArray<Hex | undefined>;
}

/** The dark under a piece of furniture. */
const CONTACT: PropModel = {
  build: (b) => stain(b, [0, 0.008, 0], [1.05, 0, 0], [0, 0, 1.05], "#ffffff", [0, 1, 0], "shade"),
};

/** The layer (three.js) of what throws shadows by the light of a fire, not only by the moon's: each is drawn six times over. */
export const BY_FIRE = 1;

/** What casts no shadow: light itself, and what is as thin as paint. */
export const UNSHADED: ReadonlySet<Matter> = new Set(["glow", "web", "stain", "shade"]);

/** Things this many scene units apart are drawn apart, so that a camera or a fire draws only what is near. */
const PLOT = 9;

/** One instanced mesh per material for every distinct model of a plot. */
function instances(
  stands: ReadonlyMap<string, { scenery: Scenery; at: Stand[] }>,
  materials: PlaceMaterials,
  /** Whether they throw shadows, of the moon and of fires. */
  casts: { moon: boolean; fire: (key: string) => boolean },
): Group {
  const group = new Group();
  const m = new Matrix4();
  const plots = [...stands].flatMap(([key, { scenery, at }]) => {
    const split = new Map<string, Stand[]>();
    for (const s of at) {
      const plot = `${Math.floor(s.x / PLOT)},${Math.floor(s.z / PLOT)}`;
      const there = split.get(plot);
      if (there) there.push(s);
      else split.set(plot, [s]);
    }
    return [...split.values()].map((stood) => ({ key, scenery, at: stood }));
  });
  for (const { key, scenery, at } of plots) {
    for (const [matter, geometry] of Object.entries(scenery) as Array<[Matter, BufferGeometry]>) {
      const mesh = new InstancedMesh(geometry, materials.matter[matter], at.length);
      at.forEach((s, i) => {
        m.compose(
          new Vector3(s.x, s.y ?? 0, s.z),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.turn),
          new Vector3(s.scale, s.scale, s.scale),
        );
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = casts.moon && !UNSHADED.has(matter);
      if (casts.fire(key)) mesh.layers.enable(BY_FIRE);
      mesh.receiveShadow = !UNSHADED.has(matter) || matter === "stain";
      mesh.computeBoundingSphere();
      if (!UNSHADED.has(matter))
        mesh.userData = { part: "thing", key, hexes: at.map((s) => s.hex) } satisfies PlacePart;
      group.add(mesh);
    }
  }
  return group;
}

type Line = [ax: number, az: number, bx: number, bz: number];

/** How far a point is from a line between two others. */
function away(x: number, z: number, [ax, az, bx, bz]: Line): number {
  const [ex, ez] = [bx - ax, bz - az];
  const k = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(x - ax - ex * k, z - az - ez * k);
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

/** No two drains lie closer than this (scene units): about as far as one sees at once. */
const DRAINS_APART = 15;

/** Chunks of this many hexes a side: each is drawn only when the camera sees it. */
const CHUNK = 10;

/** The room each hex belongs to. */
const roomsByHex = (rooms: PlaceLook["rooms"] = []) =>
  new Map(rooms.flatMap((room) => room.hexes.map((key) => [key, room] as const)));

/**
 * Where the floor has a drain: in the middle of an unbroken slab, square with
 * it. They all look alike, so a room has one at most, and none lies in sight
 * of another.
 */
export function drains(
  floor: ReadonlySet<HexKey>,
  rooms?: PlaceLook["rooms"],
  /** What the floor is where no room says. */
  paving: FloorKind = "slabs",
): Array<{ x: number; z: number }> {
  const roomOf = roomsByHex(rooms);
  const found: Array<{ x: number; z: number; room: unknown }> = [];
  for (const key of floor) {
    const h = hexFromKey(key);
    const roll = scatter(h.q, h.r, 24);
    if (roll <= 0.88 || roll > 0.97) continue;
    const p = hexToPixel(h, 1);
    const slab = floorSlab(p.x, p.y);
    if (!slab.whole) continue;
    if (slab.maxX - slab.minX <= GRATE.x + 0.4 || slab.maxZ - slab.minZ <= GRATE.z + 0.3) continue;
    const at = { x: (slab.minX + slab.maxX) / 2, z: (slab.minZ + slab.maxZ) / 2 };
    const room = roomOf.get(key);
    if ((room?.floor ?? paving) !== "slabs") continue;
    const fits = [-1, 1].every((sx) =>
      [-1, 1].every((sz) => {
        const under = hexKey(pixelToHex(at.x + (sx * GRATE.x) / 2, at.z + (sz * GRATE.z) / 2, 1));
        return floor.has(under) && roomOf.get(under) === room;
      }),
    );
    const another = found.some(
      (d) => (room && d.room === room) || Math.hypot(d.x - at.x, d.z - at.z) < DRAINS_APART,
    );
    if (fits && !another) found.push({ ...at, room });
  }
  return found.map(({ x, z }) => ({ x, z }));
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
/** A pier stands a little higher than a wall: seen from afar, two of them are a gate. */
const PIER = 1.2;

/** The openings of all rooms. Recesses are neither room nor corridor. */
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

/** A stretch of wall without a corner: from `from` to `to` along `along`, `off` out from the origin. */
export interface Stretch {
  out: number;
  from: number;
  to: number;
  off: number;
  walls: Hex[];
}

/** The straight stretches among the sides of walls. */
export function stretches(
  sides: ReadonlyArray<{ wall: Hex; out: number; a: Pair; b: Pair }>,
): Stretch[] {
  const lines = new Map<string, Stretch[]>();
  for (const { wall, out, a, b } of sides) {
    const [nx, nz] = [Math.cos(out), Math.sin(out)];
    const off = a[0] * nx + a[1] * nz;
    const ends = [a, b].map(([x, z]) => z * nx - x * nz).sort((p, q) => p - q) as [number, number];
    // Straight walls lie at quarters of a unit: no two sides of one round differently.
    const key = `${Math.round(nx * 20)},${Math.round(nz * 20)},${Math.round(off * 8)}`;
    const line = lines.get(key) ?? [];
    line.push({ out, off, from: ends[0], to: ends[1], walls: [wall] });
    lines.set(key, line);
  }
  return [...lines.values()].flatMap((line) => {
    line.sort((p, q) => p.from - q.from);
    const joined: Stretch[] = [];
    for (const side of line) {
      const last = joined.at(-1);
      if (last && side.from - last.to < 0.05) {
        last.to = Math.max(last.to, side.to);
        last.walls.push(...side.walls);
      } else joined.push(side);
    }
    return joined;
  });
}
type Pair = [number, number];

/** What stands or hangs by a wall keeps this far from the middle of a pillar on it, along the wall. */
const PILLAR_ROOM = 0.95;
/** The same for a built-in arch: half as wide as it is. */
const ARCH_ROOM = 1.15;
/** And for the heaviest thing on a wall. */
const GREAT_ROOM = 1.95;
/** Half as wide as a pillar is at its foot. */
const PILLAR_HALF = 0.37;
/** No small lamp hangs this near to another fire. */
const LAMP_APART = 3.5;
/** How far what is let into the middle of a floor reaches. */
export const MIDDLE = 1.7;
const mean = (of: readonly number[]): number => of.reduce((a, b) => a + b, 0) / of.length;
/** So much wall in sight of the camera has at least one of them. */
const LAMP_EACH = 4.6;
/** A room of fewer hexes than this is small. */
const SMALL_ROOM = 38;
/** And one of more than this is large. */
const LARGE_ROOM = 55;

export function buildPlace(
  floor: ReadonlySet<HexKey>,
  rock: ReadonlySet<HexKey>,
  look: PlaceLook,
  materials: PlaceMaterials,
  /** Walls that something hangs on: their tops have not come down. */
  whole: ReadonlySet<HexKey> = new Set(),
): Place {
  const group = new Standing();
  const { look: style } = look.biome;
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  const roomOf = roomsByHex(look.rooms);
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
  const wallTone = new Color(look.biome.wallColor);
  const tone = new Color();
  const dark = new Color();
  const mossTone = new Color(style.wall.moss);
  const dustTone = new Color(style.dust);
  const tints = style.wall.tints.map((c) => new Color(c));
  /** The colour of a stone at a point: `c` under the damp and the moss of the place. */
  const worn = (c: Color, x: number, z: number, damp = 1): Color => {
    c.multiplyScalar(1 - 0.34 * damp * Math.max(0, blotch(x * 0.45, z * 0.45, 7) * 2 - 0.9));
    const green = Math.max(0, blotch(x * 0.3, z * 0.3, 8) * 2.4 - 1.5) * damp;
    return c.lerp(mossTone, Math.min(0.45, green * 0.6));
  };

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

  const open = openings(floor, look.rooms, look.recesses);
  const walked = (look.rooms ?? []).flatMap((room) => tracks(room.hexes, open.gates, look.stands));
  /** How worn the floor is by feet, 0 to 1. */
  const trodden = (x: number, z: number, lines: readonly Line[] = walked): number => {
    const near = Math.min(9, ...lines.map((line) => away(x, z, line)));
    // Nobody walks on a line: its edge wanders.
    return 1 - MathUtils.smoothstep(near + (blotch(x * 1.3, z * 1.3, 9) - 0.5) * 0.7, 0.35, 1.15);
  };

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

  for (const [key, height] of low) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    tone.copy(wallTone).multiplyScalar(0.92 + scatter(h.q, h.r, 2) * 0.14);
    const { wall, top } = soupOf(h);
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

  for (const s of soups.values()) {
    for (const [soup, material, kind] of [
      ...FLOORS.map((k) => [s.floor[k], materials.floor[k], "floor"] as const),
      ...FLOORS.map((k) => [s.over[k], materials.floorOver[k], "over"] as const),
      ...FLOORS.map((k) => [s.wet[k], materials.floorWet[k], "wet"] as const),
      [s.wall, materials.wall(style.wall.stone), "wall"],
      [s.top, materials.fill(style.wall.inside), "top"],
    ] as const) {
      const geometry = soup.build(kind === "over" || kind === "wet");
      if (geometry.getAttribute("position").count === 0) continue;
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.castShadow = kind === "wall" || kind === "top";
      mesh.userData = { part: mesh.castShadow ? "wall" : "floor" } satisfies PlacePart;
      if (soup === s.wall) mesh.layers.enable(BY_FIRE);
      keepOnlyPoints(mesh);
      group.add(mesh);
    }
  }
  // The place is kept for as long as it is shown, and all that is in reach of it.
  soups.clear();

  // --- dressing ------------------------------------------------------------------

  type Stands = Map<string, { scenery: Scenery; at: Stand[] }>;
  const stand = (
    stands: Stands,
    key: string,
    build: (b: SceneryBuilder) => void,
    at: Stand,
  ): void => {
    let s = stands.get(key);
    if (!s) stands.set(key, (s = { scenery: sceneryOf(key, build), at: [] }));
    s.at.push(at);
  };
  /** One of these pieces of dressing: `roll`, 0 to 1, says which. */
  const put = (stands: Stands, names: readonly string[], roll: number, at: Stand): void => {
    const name = names[Math.floor(roll * names.length)];
    if (name) stand(stands, `dressing-${name}`, (b) => DRESSING[name]?.build(b, 0), at);
  };

  /** The face of a wall that looks on a floor, if the camera sees it well: for things hung there. */
  function faceSeen(h: Hex): Mount | null {
    for (let i = 0; i < 6; i++) {
      const d = ACROSS[i] as Hex;
      if (!isFloor({ q: h.q + d.q, r: h.r + d.r })) continue;
      const face = faceOf(h, i, isFloor);
      if (Math.cos(face.out) * AWAY.x + Math.sin(face.out) * AWAY.y <= -0.4) return face;
    }
    return null;
  }

  // In a corridor, somebody below has a fire.
  const grates = drains(floor, look.rooms, style.floor).map(({ x, z }) => {
    const hex = pixelToHex(x, z, 1);
    return { x, z, hex, lit: look.rooms !== undefined && !roomOf.has(hexKey(hex)) };
  });
  const below = grates
    .filter((g) => g.lit)
    .flatMap(({ x, z, hex }) =>
      (LIT_GRATE_MODEL.flames ?? []).map((flame) => ({
        hex,
        flame,
        at: [x + flame.at[0], flame.at[1], z + flame.at[2]] as [number, number, number],
      })),
    );

  const inWalls = [...(look.recesses ?? [])].map((key) => hexToPixel(hexFromKey(key), 1));
  /** The straight stretches of wall that the camera sees well. Their tops may differ. */
  const long = stretches(
    [...low].flatMap(([key, height]) => {
      const wall = hexFromKey(key);
      if (height < HOLDS) return [];
      return ACROSS.flatMap((_, i) => {
        const before = neighbour(wall, i);
        if (!isFloor(before) || look.landmarks?.has(hexKey(before))) return [];
        const { out } = faceOf(wall, i, isFloor);
        if (Math.cos(out) * AWAY.x + Math.sin(out) * AWAY.y > -0.4) return [];
        return [{ wall, out, a: bent(wall, i, isFloor), b: bent(wall, i + 1, isFloor) }];
      });
    }),
  );
  let gone = false;
  /** Where the props hang: nothing else hangs there. */
  let hung: Mount[] = [];
  /** Where props stand, which of them burn, and which are lower than a lamp on the wall. */
  let stood: Array<Point & { burns: boolean; low: boolean }> = [];
  /** The small lamps on pillars. */
  let lamps: Array<{ hex: Hex; flame: Flame; at: [number, number, number] }> = [];

  interface Run extends Stretch {
    pointAt(t: number): Point;
    /** Nothing stands or hangs this near, along the wall. */
    clear(t: number, room: number): boolean;
    /** The wall's height, when it has not come down or changed within `half` of here. */
    whole(t: number, half: number): number | null;
    /** Nowhere within `half` of here is it lower than walls usually are. */
    stands(t: number, half: number): boolean;
  }
  const runOf = (stretch: Stretch): Run => {
    const { out, off } = stretch;
    const [nx, nz] = [Math.cos(out), Math.sin(out)];
    const pointAt = (t: number): Point => ({ x: nx * off - nz * t, y: nz * off + nx * t });
    const heightAt = (t: number): number => {
      const q = pointAt(t);
      return low.get(hexKey(pixelToHex(q.x - nx * 0.5, q.y - nz * 0.5, 1))) ?? 0;
    };
    return {
      ...stretch,
      pointAt,
      clear(t, room) {
        const by = (p: Point, deep: number) =>
          Math.abs(p.y * nx - p.x * nz - t) < room && Math.abs(p.x * nx + p.y * nz - off) < deep;
        return !(
          stood.some((p) => !p.low && by(p, 1.3)) ||
          hung.some((m) => by({ x: m.x, y: m.z }, 0.3)) ||
          open.jambs.some((j) => by({ x: j.x, y: j.z }, 0.6)) ||
          inWalls.some((p) => by(p, 1.6))
        );
      },
      whole(t, half) {
        const height = heightAt(t);
        const even = [-half, half].every((aside) => heightAt(t + aside) === height);
        return even && HEIGHTS.includes(height) ? height : null;
      },
      stands: (t, half) =>
        [-1, -0.5, 0, 0.5, 1].every((part) => heightAt(t + part * half) > WALL_HEIGHT - 0.01),
    };
  };

  /**
   * Sets out the walls that the camera sees well: something heavy in each large room, flat pillars
   * along the long ones, arches between
   * them, and lamps, so that each room has a few and it is dark in between. Returns where nothing
   * else can hang now.
   */
  function setOut(dressed: Stands): Array<Point & { room: number }> {
    const { bays } = style;
    const taken: Array<Point & { room: number }> = [];
    const runs = long.map(runOf);
    const roomAt = (run: Run, t: number) => {
      const p = run.pointAt(t);
      return roomOf.get(
        hexKey(pixelToHex(p.x + Math.cos(run.out) * 0.5, p.y + Math.sin(run.out) * 0.5, 1)),
      );
    };
    const add = (name: string, run: Run, t: number): void => {
      const { x, y: z } = run.pointAt(t);
      const at: Stand = { x, z, turn: Math.PI / 2 - run.out, scale: 1 };
      stand(dressed, `dressing-${name}`, (b) => DRESSING[name]?.build(b, 0), at);
    };
    const far = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
    const great: Array<{ run: Run; t: number; kind: string }> = [];
    for (const room of look.rooms ?? []) {
      if (room.tall || room.hexes.length < LARGE_ROOM || !bays.great.length) continue;
      const spots = runs.flatMap((run) => {
        const steps = Math.floor((run.to - run.from - GREAT_ROOM * 2) / 0.3);
        const middle = (run.from + run.to) / 2;
        return Array.from({ length: Math.max(0, steps + 1) }, (_, i) => {
          const t = run.from + GREAT_ROOM + i * 0.3;
          const p = run.pointAt(t);
          return { run, t, far: p.x * AWAY.x + p.y * AWAY.y - Math.abs(t - middle) * 0.5 };
        }).filter(
          ({ t }) =>
            roomAt(run, t) === room && run.clear(t, GREAT_ROOM) && run.stands(t, GREAT_ROOM - 0.1),
        );
      });
      // As far from the camera as it can stand, which is the middle of what one sees of the walls.
      const best = spots.sort((a, b) => b.far - a.far)[0];
      if (!best) continue;
      const first = hexFromKey(room.hexes[0] as HexKey);
      const kind = bays.great[Math.floor(scatter(first.q, first.r, 96) * bays.great.length)];
      great.push({ ...best, kind: kind as string });
      taken.push({ ...best.run.pointAt(best.t), room: GREAT_ROOM });
    }
    /** Whether this much wall is free: of what stands and hangs, and of what is heavy. */
    const heavy = [...taken];
    const free = (run: Run, t: number, room: number): boolean =>
      run.clear(t, room) && heavy.every((o) => far(o, run.pointAt(t)) > o.room + room * 0.6);
    const pillars: Array<{ run: Run; t: number }> = [];
    const addPillar = (run: Run, t: number, height: number): void => {
      const { usual, higher, tall } = bays.pillars;
      add(height === TALL_WALL ? tall : height === HIGH_WALL ? higher : usual, run, t);
      taken.push({ ...run.pointAt(t), room: PILLAR_ROOM });
      pillars.push({ run, t });
    };
    for (const run of runs) {
      const count = Math.round((run.to - run.from) / bays.apart);
      for (let i = 1; i < count; i++) {
        // A little aside where something stands in its place.
        const t = [0, 0.45, -0.45, 0.9, -0.9]
          .map((aside) => run.from + (i * (run.to - run.from)) / count + aside)
          .find((place) => free(run, place, PILLAR_ROOM));
        const height = t === undefined ? null : run.whole(t, PILLAR_HALF);
        if (t !== undefined && height !== null) addPillar(run, t, height);
      }
    }

    lamps = [];
    const fires: Point[] = [
      ...stood.filter((p) => p.burns),
      ...below.map(({ at }) => ({ x: at[0], y: at[2] })),
    ];
    const nearest = (p: Point) => Math.min(...fires.map((f) => far(f, p)));
    const addLamp = (run: Run, t: number, kind: string = bays.lamp): void => {
      const p = run.pointAt(t);
      const [nx, nz] = [Math.cos(run.out), Math.sin(run.out)];
      fires.push(p);
      add(kind, run, t);
      for (const flame of DRESSING[kind]?.flames ?? []) {
        const [x, y, z] = flame.at;
        lamps.push({
          hex: pixelToHex(p.x + nx * 0.5, p.y + nz * 0.5, 1),
          flame: { ...flame, onWall: [nx, nz] },
          at: [p.x + x * nz + z * nx, y, p.y - x * nx + z * nz],
        });
      }
    };
    for (const { run, t, kind } of great) addLamp(run, t, kind);
    /** Where one could hang by itself, on a pillar of its own. */
    const places = runs.flatMap((run) => {
      const steps = Math.floor((run.to - run.from - PILLAR_HALF * 2) / 0.4);
      return Array.from({ length: Math.max(0, steps + 1) }, (_, i) => {
        return { run, t: run.from + PILLAR_HALF + i * 0.4 };
      }).filter(({ t }) => run.whole(t, PILLAR_HALF) !== null && free(run, t, PILLAR_ROOM));
    });
    for (const room of look.rooms ?? []) {
      const here = ({ run, t }: { run: Run; t: number }) => roomAt(run, t) === room;
      const walls = runs.filter((run) => here({ run, t: (run.from + run.to) / 2 }));
      const byWall = (p: Point): boolean =>
        roomOf.get(hexKey(pixelToHex(p.x, p.y, 1))) === room &&
        walls.some(({ out, off, from, to }) => {
          const along = p.y * Math.cos(out) - p.x * Math.sin(out);
          const before = p.x * Math.cos(out) + p.y * Math.sin(out) - off;
          return before < 1.7 && before > -0.5 && along > from - 0.5 && along < to + 0.5;
        });
      // One sees only so far: along a very long wall there is one for each part of it.
      const length = walls.reduce((sum, { from, to }) => sum + to - from, 0);
      const wanted = Math.max(
        bays.lamps - (room.hexes.length < SMALL_ROOM ? 1 : 0),
        Math.round(length / LAMP_EACH),
      );
      for (let lit = fires.filter(byWall).length; lit < wanted; lit++) {
        const spots = [
          ...pillars.filter(here),
          ...places
            .filter(here)
            .filter(({ run, t }) =>
              pillars.every((o) => far(o.run.pointAt(o.t), run.pointAt(t)) > PILLAR_ROOM * 2),
            ),
        ].map((spot) => ({ ...spot, apart: nearest(spot.run.pointAt(spot.t)) }));
        // The darkest place, and rather a pillar that is there already.
        const best = spots.sort((a, b) => b.apart - a.apart)[0];
        if (!best || best.apart < LAMP_APART) break;
        const old = spots.find(
          (s) => pillars.some((o) => o.run === s.run && o.t === s.t) && s.apart > best.apart * 0.75,
        );
        const { run, t } = old ?? best;
        if (!old) addPillar(run, t, run.whole(t, PILLAR_HALF) ?? WALL_HEIGHT);
        addLamp(run, t);
      }
    }
    // Corridors have fewer.
    for (const { run, t } of pillars)
      if (!roomAt(run, t) && nearest(run.pointAt(t)) > LAMP_APART * 2) addLamp(run, t);

    for (const run of runs) {
      const count = Math.round((run.to - run.from) / bays.apart);
      const first = run.walls[0] as Hex;
      if (count < 2 || scatter(first.q, first.r, 95) >= bays.arched) continue;
      for (let i = 0; i < count; i++) {
        const t = run.from + ((i + 0.5) * (run.to - run.from)) / count;
        const p = run.pointAt(t);
        // It needs its own stretch of wall, all of it standing.
        if (!run.clear(t, ARCH_ROOM) || run.whole(t, 0.9) === null) continue;
        if (taken.some((o) => far(o, p) < ARCH_ROOM + PILLAR_HALF)) continue;
        if (!free(run, t, ARCH_ROOM)) continue;
        taken.push({ ...p, room: ARCH_ROOM });
        add(bays.arch, run, t);
      }
    }
    return taken;
  }

  /** What lies and hangs about by itself. */
  function dress(): Group {
    const dressed: Stands = new Map();
    const taken = setOut(dressed);
    for (const [key, height] of low) {
      const h = hexFromKey(key);
      const p = hexToPixel(h, 1);
      const broken = height < WALL_HEIGHT - 0.4;
      if (scatter(h.q, h.r, 33) < (broken ? 0.7 : 0)) {
        put(dressed, style.dressing.tops, scatter(h.q, h.r, 34), {
          x: p.x,
          y: height - 0.02,
          z: p.y,
          turn: scatter(h.q, h.r, 35) * 6.28,
          scale: 0.85 + scatter(h.q, h.r, 36) * 0.25,
        });
      }
      const mount = isLowWall(h, isFloor) ? null : faceSeen(h);
      if (!mount) continue;
      const at: Stand = { x: mount.x, z: mount.z, turn: Math.PI / 2 - mount.out, scale: 1 };
      if (broken) stand(dressed, "fallen", (b) => FALLEN_BLOCKS.build(b, 0), at);
      if (height < HOLDS) continue;
      if (hexNeighbors(h).some((n) => look.recesses?.has(hexKey(n)))) continue;
      if (hung.some((m) => Math.hypot(m.x - mount.x, m.z - mount.z) < 0.5)) continue;
      if (taken.some((m) => Math.hypot(m.x - mount.x, m.y - mount.z) < m.room)) continue;
      const roll = scatter(h.q, h.r, 21);
      const pick = scatter(h.q, h.r, 22);
      if (roll < 0.16) put(dressed, style.dressing.wall, pick, at);
      else if (roll < 0.66 && !broken) put(dressed, style.dressing.wear, pick, at);
    }
    // A wall ends in a pier beside an opening, or in the stump of one; worn stones lie across it.
    for (const { wall, x, z, turn } of open.jambs) {
      const cut = (low.get(hexKey(wall)) ?? 0) < HOLDS;
      if (cut)
        put(dressed, style.gate.stumps, scatter(wall.q, wall.r, 90), {
          x,
          z,
          turn,
          scale: 1,
        });
      else
        stand(
          dressed,
          `gate-${style.gate.pier}`,
          (b) => PROP_MODELS[style.gate.pier]?.build(b, 0),
          {
            x,
            z,
            turn,
            scale: PIER,
          },
        );
    }
    for (const { x, z, turn, long } of open.sills) {
      put(dressed, style.gate.sills, scatter(Math.round(x * 9), Math.round(z * 9), 91), {
        x,
        z,
        turn,
        scale: long / 1.08,
      });
    }
    for (const { x, z, lit } of grates) {
      const model = lit ? LIT_GRATE_MODEL : GRATE_MODEL;
      stand(dressed, lit ? "grate-lit" : "grate", (b) => model.build(b, 0), {
        x,
        z,
        turn: 0,
        scale: 1,
      });
    }
    // In the middle of a room, or as near to it as nothing stands.
    for (const room of look.rooms ?? []) {
      const first = hexFromKey(room.hexes[0] as HexKey);
      if ((room.floor ?? style.floor) !== "slabs") continue;
      if (scatter(first.q, first.r, 90) >= style.dressing.middles) continue;
      const spots = room.hexes.map((key) => hexToPixel(hexFromKey(key), 1));
      const [mx, my] = [mean(spots.map((p) => p.x)), mean(spots.map((p) => p.y))];
      const inTheWay = [
        ...stood,
        ...(look.pools ?? []).map((h) => hexToPixel(h, 1)),
        ...grates.map(({ x, z }) => ({ x, y: z })),
      ];
      const free = spots
        .map((p) => ({ ...p, off: Math.hypot(p.x - mx, p.y - my) }))
        .filter(
          (p) =>
            p.off < 3.2 &&
            inTheWay.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > MIDDLE + 0.4) &&
            // All of it on this room's floor.
            ACROSS.every((_, i) => {
              const a = (i * Math.PI) / 3;
              const at = pixelToHex(p.x + Math.cos(a) * MIDDLE, p.y + Math.sin(a) * MIDDLE, 1);
              return roomOf.get(hexKey(at)) === room;
            }),
        )
        .sort((a, b) => a.off - b.off)[0];
      if (!free) continue;
      put(dressed, style.dressing.middle, scatter(first.q, first.r, 91), {
        x: free.x,
        z: free.y,
        turn: scatter(first.q, first.r, 92) * 6.28,
        scale: MIDDLE,
      });
    }
    for (const key of floor) {
      if (look.landmarks?.has(key)) continue;
      const h = hexFromKey(key);
      const p = hexToPixel(h, 1);
      // Something lying at a point of this hex, turned any way.
      const lay = (names: readonly string[], salt: number, spread: number) => {
        put(dressed, names, scatter(h.q, h.r, salt), {
          x: p.x + (scatter(h.q, h.r, salt + 1) - 0.5) * spread,
          z: p.y + (scatter(h.q, h.r, salt + 2) - 0.5) * spread,
          turn: scatter(h.q, h.r, salt + 3) * 6.28,
          scale: 0.85 + scatter(h.q, h.r, salt + 4) * 0.35,
        });
      };
      // Dirt gathers along walls and in corners.
      const walls = ACROSS.filter((d) => !isFloor({ q: h.q + d.q, r: h.r + d.r })).length;
      const roll = scatter(h.q, h.r, 24);
      const feetOn = trodden(p.x, p.y);
      if (feetOn > 0.5) {
        // Kicked aside long ago.
      } else if (walls > 0 && scatter(h.q, h.r, 28) < 0.42) {
        const i = [0, 1, 2, 3, 4, 5].find((k) => !isFloor(neighbour(h, k))) as number;
        const face = faceOf(neighbour(h, i), i + 3, isFloor);
        put(dressed, style.dressing.foot, scatter(h.q, h.r, 29), {
          x: face.x,
          z: face.z,
          turn: Math.PI / 2 - face.out,
          scale: 0.85 + scatter(h.q, h.r, 30) * 0.3,
        });
      } else if (roll < 0.09 + Math.min(walls, 3) * 0.12) lay(style.dressing.litter, 50, 0.7);
      else if (roll > 0.97) lay(style.dressing.floor, 60, 0.6);
      // Cobwebs, high up where two standing walls meet.
      for (let i = 0; i < 6; i++) {
        const stands = [ACROSS[(i + 5) % 6] as Hex, ACROSS[i] as Hex].every((d) => {
          return (low.get(hexKey({ q: h.q + d.q, r: h.r + d.r })) ?? 0) > 2.3;
        });
        if (!stands || scatter(h.q, h.r, 70 + i) > style.dressing.webs) continue;
        const sides = [i - 1, i].map((k) => faceOf(neighbour(h, k), k + 3, isFloor).out) as [
          number,
          number,
        ];
        // A straight wall has no corner to spin a web in.
        if (Math.cos(sides[0] - sides[1]) > 0.93) continue;
        const [x, z] = bent(h, i, isFloor);
        const pick = scatter(h.q, h.r, 80 + i) < 0.6 ? 0 : 1;
        stand(dressed, `web-${pick}`, (b) => CORNER_WEBS[pick]?.build(b, 0), {
          x,
          z,
          turn: Math.atan2(p.x - x, p.y - z),
          scale: 1,
        });
      }
    }
    return instances(dressed, materials, { moon: false, fire: () => false });
  }
  let dressing = dress();
  group.add(dressing);
  const dressAgain = (): void => {
    for (const child of dressing.children) (child as InstancedMesh).dispose();
    dressing.removeFromParent();
    group.add((dressing = dress()));
  };
  const complete = (): void => {
    if (wornLoaded()) return;
    void loadWorn().then(() => {
      if (gone) return;
      dressAgain();
      // What it is made of shows only while it is built.
      complete();
    });
  };
  complete();

  // --- props ---------------------------------------------------------------------

  /** Which way a prop faces: away from a wall next to it, or towards the camera more or less. */
  function facing(model: PropModel, h: Hex, p: Point): number {
    if (model.angled !== undefined)
      return Math.PI / 2 - Math.atan2(-AWAY.y, -AWAY.x) + model.angled;
    if (model.wall) {
      let best: Mount | null = null;
      let bestScore = -Infinity;
      for (let i = 0; i < 6; i++) {
        const wall = neighbour(h, i);
        if (isFloor(wall)) continue;
        // The wall furthest from the camera shows the prop's front best.
        const face = faceOf(wall, i + 3, isFloor);
        const score = -(Math.cos(face.out) * AWAY.x + Math.sin(face.out) * AWAY.y);
        if (score <= bestScore + 1e-6) continue;
        bestScore = score;
        best = face;
      }
      if (best) {
        // Its back against it: models reckon with a wall as far off as a hex's edge.
        const x = Math.cos(best.out);
        const z = Math.sin(best.out);
        const short = REACH - ((p.x - best.x) * x + (p.y - best.z) * z);
        p.x += x * short;
        p.y += z * short;
        return Math.PI / 2 - best.out;
      }
      return Math.PI / 2 - Math.atan2(-AWAY.y, -AWAY.x);
    }
    return scatter(h.q, h.r, 31) * Math.PI * 2;
  }

  /** A wall of full height at `next`, seen from the front, or from along or behind: there it has no back. */
  function wallBeside(h: Hex, next: Hex): "faced" | "behind" | null {
    if (isFloor(next) || (low.get(hexKey(next)) ?? 0) < RUINED) return null;
    const [from, to] = [hexToPixel(h, 1), hexToPixel(next, 1)];
    const away = (to.x - from.x) * AWAY.x + (to.y - from.y) * AWAY.y;
    return away > 0.6 ? "faced" : "behind";
  }

  /** The turn that faces the open floor beside a prop, if there is any that has no such prop. */
  function wayDown(h: Hex, same: string, at: ReadonlyMap<HexKey, string>): number | undefined {
    const open = hexNeighbors(h).filter((n) => isFloor(n) && at.get(hexKey(n)) !== same);
    const first = open[0];
    if (!first) return undefined;
    const own = hexToPixel(h, 1);
    let [x, z] = [0, 0];
    for (const n of open) {
      const to = hexToPixel(n, 1);
      x += to.x - own.x;
      z += to.y - own.y;
    }
    // Open on both sides: either will do.
    if (Math.hypot(x, z) < 0.5)
      [x, z] = [hexToPixel(first, 1).x - own.x, hexToPixel(first, 1).y - own.y];
    return Math.PI / 2 - Math.atan2(z, x);
  }

  /** Draws a seat at `p` up to a table next to it. Which way it faces then, if there is one. */
  function drawnUp(h: Hex, p: Point, tables: ReadonlySet<HexKey>): number | null {
    const table = hexNeighbors(h).find((n) => tables.has(hexKey(n)));
    if (!table) return null;
    const to = hexToPixel(table, 1);
    const [x, z] = [to.x - p.x, to.y - p.y];
    p.x += x * 0.42;
    p.y += z * 0.42;
    return Math.PI / 2 - Math.atan2(z, x);
  }

  let furniture = new Group();
  group.add(furniture);
  /** What stood here before the shaped props had come is built again once they have. */
  let again: readonly PropPlacement[] | null = null;
  let holes: Array<{ hex: Hex; at: [number, number]; radius: number }> = [];
  let flames: Array<{ hex: Hex; flame: Flame; at: [number, number, number] }> = [];

  function clearFurniture(): void {
    furniture.removeFromParent();
    for (const child of furniture.children) (child as InstancedMesh).dispose();
  }

  const place: Place = {
    group,
    plain: materials.matter.plain,
    get flames() {
      return flames;
    },
    get holes() {
      return holes;
    },
    setProps(props) {
      const shaped = loadWorn(shapesNamed(props.map(({ model }) => model)));
      if (!wornLoaded()) {
        if (!again)
          void shaped.then(() => {
            const late = again;
            again = null;
            if (late && !gone) place.setProps(late);
          });
        again = props;
      }
      clearFurniture();
      const mounts = props.flatMap(({ model, hex }) =>
        PROP_MODELS[model]?.hung
          ? (wallMount(hex, isFloor, (h) => low.get(hexKey(h)) ?? 0) ?? [])
          : [],
      );
      const moved =
        mounts.length !== hung.length ||
        mounts.some((m, i) => m.x !== hung[i]?.x || m.z !== hung[i]?.z);
      hung = mounts;
      const now = props.map(({ model, hex }) => ({
        ...hexToPixel(hex, 1),
        low: LOW_PROPS.has(model),
        // Pale caps glow, but warm no wall.
        burns:
          (PROP_MODELS[model] ?? RECESS_MODELS[model])?.flames?.some((f) => f.hue !== "pale") ??
          false,
      }));
      const other =
        now.length !== stood.length ||
        now.some((p, i) => p.x !== stood[i]?.x || p.y !== stood[i]?.y);
      stood = now;
      if (moved || other) dressAgain();
      flames = [...below, ...lamps];
      holes = [];
      const stands: Stands = new Map();
      /** What carries a fire: it would stand in its own light. */
      const burning = new Set<string>();
      const at = new Map(props.map((p) => [hexKey(p.hex), p.model]));
      const tables = new Set([...at].filter(([, m]) => TABLES.has(m)).map(([key]) => key));
      for (const prop of props) {
        const named =
          PROP_MODELS[prop.model] ??
          RECESS_MODELS[prop.model] ??
          LANDMARK_MODELS[prop.model] ??
          UNKNOWN_PROP;
        const { hex } = prop;
        const p = hexToPixel(hex, 1);
        let model = named;
        let kind = prop.model;
        let mount: Mount | null = null;
        if (named.hung) {
          mount = wallMount(hex, isFloor, (h) => low.get(hexKey(h)) ?? 0);
          if (mount) {
            p.x = mount.x + Math.cos(mount.out) * named.hung.back;
            p.y = mount.z + Math.sin(mount.out) * named.hung.back;
          } else {
            model = named.hung.standing;
            kind += "-standing";
          }
        }
        // In the line of its room's wall, whatever corridor passes beside it.
        const room = roomOf.get(hexKey(hex));
        const front = model.front ?? (RECESS_MODELS[kind] && room?.tall ? TALL_ARCH : undefined);
        if (front) {
          const beside = hexNeighbors(hex).filter(
            (n) => isFloor(n) && roomOf.get(hexKey(n)) === room,
          );
          const x = beside.reduce((sum, n) => sum + hexToPixel(n, 1).x - p.x, 0);
          const z = beside.reduce((sum, n) => sum + hexToPixel(n, 1).y - p.y, 0);
          stand(stands, `${kind}-front`, (b) => front.build(b, 0), {
            x: p.x,
            z: p.y,
            turn: Math.PI / 2 - Math.atan2(z, x),
            scale: 1,
            hex,
          });
        }
        const { joined, downhill } = model;
        const down = downhill && wayDown(hex, prop.model, at);
        if (downhill && down !== undefined) {
          model = downhill;
          kind += "-downhill";
        }
        // Clear of walls that it would show through.
        if (joined)
          for (const next of hexNeighbors(hex)) {
            if (wallBeside(hex, next) !== "behind") continue;
            const to = hexToPixel(next, 1);
            const own = hexToPixel(hex, 1);
            p.x += (own.x - to.x) * 0.13;
            p.y += (own.y - to.y) * 0.13;
          }
        const variant = Math.floor(scatter(hex.q, hex.r, 32) * (model.variants ?? 1));
        const turn = mount
          ? Math.PI / 2 - mount.out
          : ((model.seat ? drawnUp(hex, p, tables) : null) ??
            (prop.faces !== undefined
              ? Math.PI / 2 - (prop.faces * Math.PI) / 3
              : (down ?? facing(model, hex, p))));
        const used = prop.used && model.used ? model.used : null;
        const key = `${kind}-${used ? "used" : variant}`;
        if (model.flames) burning.add(key);
        if (model.daylight) holes.push({ hex, at: [p.x, p.y], radius: model.daylight });
        const build = (b: SceneryBuilder): void => {
          if (used) used(b);
          else model.build(b, variant);
          // What blocks the way is never invisible, whatever could not be loaded.
          if (b.empty && wornLoaded()) UNKNOWN_PROP.build(b, 0);
        };
        stand(stands, key, build, {
          x: p.x,
          z: p.y,
          turn,
          scale: 1,
          hex,
        });
        const { alone } = model;
        if (alone && !hexNeighbors(hex).some((n) => PROP_MODELS[at.get(hexKey(n)) ?? ""]?.seat))
          stand(stands, `${kind}-alone`, (b) => alone.build(b, 0), {
            x: p.x,
            z: p.y,
            turn,
            scale: 1,
            hex,
          });
        if (joined)
          for (let i = 0; i < 6; i++) {
            const next = neighbour(hex, i);
            const same = at.get(hexKey(next)) === prop.model;
            const to = hexToPixel(next, 1);
            // Each pair once.
            if (same ? i >= 3 : wallBeside(hex, next) !== "faced") continue;
            // Next to a wall it would show through.
            if (
              !same &&
              [i + 1, i + 5].some((k) => wallBeside(hex, neighbour(hex, k)) === "behind")
            )
              continue;
            // Low where the ground falls away on either side.
            const falls =
              down !== undefined || (same && wayDown(next, prop.model, at) !== undefined);
            stand(stands, `${prop.model}-joined`, (b) => joined.build(b, 0), {
              y: falls ? -0.75 : 0,
              x: (p.x + to.x) / 2,
              z: (p.y + to.y) / 2,
              turn: scatter(hex.q, hex.r, 38 + i) * 6.28,
              scale: 1,
              hex,
            });
          }
        // What rests on the floor lets little light under it. Rubble and bones lie scattered.
        if (
          !mount &&
          ![
            "debris",
            "heap",
            "cave-in",
            "rubble",
            "bones",
            "archway",
            "papers",
            "rug",
            "buttress",
            "fallen-card",
            "strap-hooks",
            "struck-floor",
          ].includes(kind) &&
          !RECESS_MODELS[kind] &&
          !LANDMARK_MODELS[kind]
        )
          stand(stands, "contact", (b) => CONTACT.build(b, 0), {
            x: p.x,
            z: p.y,
            turn: scatter(hex.q, hex.r, 37) * 6.28,
            scale: 1,
          });
        for (const flame of model.flames ?? []) {
          const [x, y, z] = flame.at;
          flames.push({
            hex,
            flame,
            at: [
              p.x + x * Math.cos(turn) + z * Math.sin(turn),
              y,
              p.y - x * Math.sin(turn) + z * Math.cos(turn),
            ],
          });
        }
      }
      furniture = instances(stands, materials, { moon: true, fire: (key) => !burning.has(key) });
      group.add(furniture);
    },
    dispose() {
      gone = true;
      clearFurniture();
      group.removeFromParent();
      group.traverse((o) => {
        // Models are shared between places; the floors and walls are this one's own.
        if (o instanceof InstancedMesh) o.dispose();
        else if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
      });
    },
  };
  return place;
}

/** The rock hexes next to a floor. */
export function rockAround(floor: ReadonlySet<HexKey>): Set<HexKey> {
  const rock = new Set<HexKey>();
  for (const key of floor)
    for (const n of hexNeighbors(hexFromKey(key))) {
      const k = hexKey(n);
      if (!floor.has(k)) rock.add(k);
    }
  return rock;
}

/** Rows of rock beyond a place's front, each darker than the last. */
const FOREGROUND = [0.62, 0.34, 0.14];

/**
 * More rock in front of a place, where its walls are cut low and only the
 * dark would lie beyond: the ground breaks off into it row by row. Each hex
 * comes with the rock it goes on from, to be seen and lit with it, and how
 * much of that one's light is left.
 */
export function foreground(
  floor: ReadonlySet<HexKey>,
  rock: ReadonlySet<HexKey>,
): ReadonlyMap<HexKey, { from: HexKey; light: number }> {
  const found = new Map<HexKey, { from: HexKey; light: number }>();
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  const cut = (h: Hex) => isLowWall(h, isFloor);
  let edge = [...rock].filter((key) => cut(hexFromKey(key))).map((key) => ({ key, from: key }));
  for (const light of FOREGROUND) {
    const next: typeof edge = [];
    for (const { key, from } of edge)
      for (const h of hexNeighbors(hexFromKey(key))) {
        const k = hexKey(h);
        if (floor.has(k) || rock.has(k) || found.has(k) || !cut(h)) continue;
        // Not behind the standing wall of the next room.
        if (hexNeighbors(h).some((n) => rock.has(hexKey(n)) && !cut(n))) continue;
        found.set(k, { from, light });
        next.push({ key: k, from });
      }
    edge = next;
  }
  return found;
}
