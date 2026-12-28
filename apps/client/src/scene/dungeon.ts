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
  Sphere,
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
import { geometryOf } from "./masonry.ts";
import { keepOnlyPoints } from "./sent.ts";
import { Standing } from "./standing.ts";
import { stoneFor } from "./stoneAhead.ts";
import {
  ACROSS,
  bent,
  faceOf,
  groundOf,
  HIGH_WALL,
  isLowWall,
  layShut,
  neighbour,
  roomsByHex,
  TALL_WALL,
  WALL_HEIGHT,
  type FloorKind,
  type Mount,
  type PlaceLook,
} from "./stonework.ts";
import type { FogField } from "./shade.ts";
import { scatter } from "./shapes.ts";
import { lay, loadSurfaces, type SurfaceKind, type Surfaces } from "./surfaces.ts";
import { stirred, type Life } from "./life.ts";
import { blot, cobweb, contact, floorSlab } from "./textures.ts";

/** The heights of walls that have not come down. */
const HEIGHTS: readonly number[] = [WALL_HEIGHT, HIGH_WALL, TALL_WALL];

/** Below this height a wall can hold neither a torch nor a banner. */
const HOLDS = 2;
/** No wall that came down beside a collapse is lower. */
const RUINED = 1.8;

/** From the centre of a hex to its edges. */
const REACH = Math.sqrt(3) / 2;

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

/** No two drains lie closer than this (scene units): about as far as one sees at once. */
const DRAINS_APART = 15;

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

/** A pier stands a little higher than a wall: seen from afar, two of them are a gate. */
const PIER = 1.2;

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
  const ground = groundOf(floor, rock, look, whole);
  const { isFloor, roomOf, low, open, trodden } = ground;

  for (const { kind, paving, shape, points, ball } of stoneFor(
    [floor, rock, look, whole],
    ground,
  )) {
    const [x, y, z, radius] = ball;
    const geometry = geometryOf(shape, kind === "over" || kind === "wet");
    geometry.boundingSphere = new Sphere(new Vector3(x, y, z), radius);
    const material = {
      floor: () => materials.floor[paving],
      over: () => materials.floorOver[paving],
      wet: () => materials.floorWet[paving],
      wall: () => materials.wall(style.wall.stone),
      top: () => materials.fill(style.wall.inside),
    }[kind]();
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = kind === "wall" || kind === "top";
    mesh.userData = { part: mesh.castShadow ? "wall" : "floor" } satisfies PlacePart;
    if (kind === "wall") mesh.layers.enable(BY_FIRE);
    keepOnlyPoints(mesh, points);
    group.add(mesh);
  }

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
  /** The wall over each way that is shut, made when it is first asked for. */
  const walls = new Map<HexKey, Group>();
  function wallOver(door: HexKey): Group | null {
    const way = look.shut?.find((s) => s.door === door);
    if (!way) return null;
    let over = walls.get(door);
    if (over) return over;
    over = new Group();
    for (const { kind, shape } of layShut(floor, look, whole, way)) {
      const geometry = geometryOf(shape);
      geometry.computeBoundingSphere();
      const mesh = new Mesh(
        geometry,
        kind === "wall" ? materials.wall(style.wall.stone) : materials.fill(style.wall.inside),
      );
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.userData = { part: "wall" } satisfies PlacePart;
      if (kind === "wall") mesh.layers.enable(BY_FIRE);
      over.add(mesh);
    }
    walls.set(door, over);
    return over;
  }

  /** Where what stands in a way through a wall belongs, and how high the wall beside it is. */
  function inDoorway(hex: Hex): { turn: number; high: number } {
    const p = hexToPixel(hex, 1);
    const room = hexNeighbors(hex).filter((n) => isFloor(n) && roomOf.has(hexKey(n)));
    const x = room.reduce((sum, n) => sum + hexToPixel(n, 1).x - p.x, 0);
    const z = room.reduce((sum, n) => sum + hexToPixel(n, 1).y - p.y, 0);
    // Only the walls in line with it: those beside both it and its room.
    const beside = hexNeighbors(hex)
      .filter(
        (n) =>
          !isFloor(n) && hexNeighbors(n).some((m) => room.some((r) => hexKey(r) === hexKey(m))),
      )
      .map((n) => low.get(hexKey(n)) ?? 0);
    return {
      turn: Math.PI / 2 - Math.atan2(z, x),
      high: Math.round(Math.max(WALL_HEIGHT, ...beside) * 10) / 10,
    };
  }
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
      for (const over of walls.values()) over.removeFromParent();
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
        if (named.walled) {
          const over = wallOver(hexKey(hex));
          if (over) group.add(over);
        }
        if (named.doorway) {
          const { turn, high } = inDoorway(hex);
          stand(stands, `${kind}-${high}`, (b) => named.doorway!(b, high), {
            x: p.x,
            z: p.y,
            turn,
            scale: 1,
            hex,
          });
        }
        if (named.walled || named.doorway) continue;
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
          !model.flat &&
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
      for (const over of walls.values()) group.add(over);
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
