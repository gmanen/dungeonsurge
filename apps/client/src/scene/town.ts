/**
 * The town as a place: paved ground before the dungeon's door, and the
 * buildings its plan (city.json) names, shaped in Blender
 * (`tools/props`). All is built in the camera's own directions, x to
 * the right and z towards it, and turned as one.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RGBAFormat,
  RGFormat,
  Vector3,
  Vector4,
  type IUniform,
  type Material,
  type Object3D,
} from "three";
import type { Town, TownLight } from "@dungeonsurge/content";
import { blown, hang } from "./breeze.ts";
import { Blinds } from "./columns.ts";
import { Fronts } from "./fronts.ts";
import {
  daylight,
  duskOf,
  GLOW_HIGH,
  IN_SIGHT,
  opened,
  paved,
  sunlit,
  type GlowPicture,
  type GroundPicture,
  type InSight,
} from "./daylight.ts";
import { ELEVATION, YAW } from "./iso.ts";
import { fetchWorn, propsUrl, type WornParts } from "./models/worn.ts";
import { scatter } from "./shapes.ts";
import { createSmoke } from "./smoke.ts";
import { lay, type SurfaceKind, type Surfaces } from "./surfaces.ts";
import { Together } from "./together.ts";
import { FLOOR_TILES } from "./textures.ts";

export type TownModels = ReadonlyMap<string, WornParts>;

const coming = new Map<string, Promise<TownModels>>();
/** Fetches each file of buildings once for the whole page; asked again after it failed, it tries again. */
export async function loadTownModels(files: readonly string[]): Promise<TownModels> {
  const all = await Promise.all(
    files.map((file) => {
      const known = coming.get(file);
      if (known) return known;
      const asked = fetchWorn(file).catch((error: unknown) => {
        coming.delete(file);
        throw error;
      });
      coming.set(file, asked);
      return asked;
    }),
  );
  return new Map(all.flatMap((models) => [...models]));
}

export const townFiles = (files: readonly string[]): string[] => files.map(propsUrl);

/** From the plan's directions, right and away, to the ground of the scene (x, z). */
export function townToScene([right, away]: readonly [number, number]): [number, number] {
  return [
    right * Math.cos(YAW) + away * Math.sin(YAW),
    right * Math.sin(YAW) - away * Math.cos(YAW),
  ];
}
export const sceneToTown = (x: number, z: number): [number, number] => [
  x * Math.cos(YAW) + z * Math.sin(YAW),
  x * Math.sin(YAW) - z * Math.cos(YAW),
];

/** The way to the sun, in the scene's directions. */
export function sunOf(light: TownLight): Vector3 {
  const [from, high] = [light.sunFrom, light.sunHigh].map((d) => (d * Math.PI) / 180) as [
    number,
    number,
  ];
  // It stands on the camera's side, so that what one sees is lit.
  const [x, z] = townToScene([Math.sin(from), -Math.cos(from)]);
  return new Vector3(x * Math.cos(high), Math.sin(high), z * Math.cos(high));
}

/** Something that burns or shines in the town. */
export interface TownFlame {
  at: [number, number, number];
  /** 0: a light behind glass, no flame. */
  size: number;
  reach: number;
}

export interface TownPlace {
  readonly group: Together;
  /** As they are now: one goes with what it burns on, where that opens for somebody behind it. */
  readonly flames: readonly TownFlame[];
  /** The buildings, for a tap on one of them. */
  readonly fronts: Fronts;
  /** The light of its lamps and windows, for the people in it. */
  readonly glow: GlowPicture;
  /** Where the party stands (scene units), each frame: what hides them opens. */
  show(at: ReadonlyArray<readonly [number, number, number]>, seconds: number): void;
  dispose(): void;
}

/** Too low to hide anybody, or, like the mountain, behind everybody: they stay whole. */
const WHOLE_ALWAYS: ReadonlySet<string> = new Set([
  "cart",
  "bench",
  "planter",
  "washing",
  "cliff",
  "great-stone",
  "great-cauldron",
  "great-spool",
  "great-hide",
  "great-compass",
]);

/** What is no higher than this hides nobody but their feet: tubs, benches and the foot of a wall stay whole. */
const LOW_ENOUGH = 0.95;

/** Seconds until a house has opened for somebody behind it. */
const OPENING = 0.25;

/**
 * Small things on posts. Holes would leave scraps of them in the air, so the
 * whole upper part goes while it hides somebody, and the rest always stays.
 * What that part is made of, and the height it begins at.
 */
interface Top {
  made: readonly string[];
  from: number;
}
const STALL_ROOF: Top = { made: ["cloth"], from: 2.1 };
/** Whatever else goes whole, by its model: a building, or what stands about. */
const TOPS: Readonly<Record<string, Top>> = {
  well: { made: ["tile", "wood", "plain"], from: 2.4 },
};
/** The hole that takes a roof is so many times as wide as the one for a person. */
const WHOLE = 4;

interface Roof {
  /** Where the hole is, and how wide. */
  hole: Vector4;
  /** Hides each of them: from the hip, then from the head. */
  hides: boolean[];
  from: number;
  meshes: Mesh[];
}

/** Where things burn, in a model's own directions. */
const FLAMES: Readonly<
  Record<string, ReadonlyArray<Omit<TownFlame, "at"> & { at: readonly [number, number, number] }>>
> = {
  // A flame over each hearth; one light for all of them, for few are painted at a time.
  "smiths-forges": [-4.6, 0, 4.6].map((x) => ({
    at: [x, 0.95, 1.15] as const,
    size: 0.8,
    reach: x ? 0 : 7.5,
  })),
  "smiths-foundry": [
    { at: [-2.7, 0.7, 1.9], size: 0, reach: 5 },
    { at: [-2.7, 5.2, 0], size: 0.9, reach: 0 },
  ],
  "smiths-hall": [0.1, 6.5].map((x) => ({
    at: [x, 1.95, 6.4] as const,
    size: 0.6,
    reach: 0,
  })),
  // In the porch, at the counter, over the way in: their fronts lie in shade.
  "adventurers-hall": [{ at: [3, 1.9, 6.2], size: 0, reach: 4.4 }],
  "adventurers-lodging": [
    { at: [-4.2, 1.9, 4.3], size: 0, reach: 4.4 },
    { at: [2.3, 2.6, 4.9], size: 0, reach: 4.6 },
  ],
  "adventurers-maps": [{ at: [0, 2.2, 2.2], size: 0, reach: 3 }],
  "alchemists-hall": [{ at: [1.4, 1.9, 5.8], size: 0, reach: 4 }],
  "alchemists-stills": [{ at: [-1.9, 0.9, 2.2], size: 0, reach: 6 }],
  "great-cauldron": [{ at: [0, 0.8, 0.75], size: 0.5, reach: 0 }],
  "tailors-board": [{ at: [0, 1.9, 1.6], size: 0, reach: 4.2 }],
  "tailors-looms": [{ at: [0, 1.9, 2.6], size: 0, reach: 5 }],
  "leather-hall": [{ at: [-0.8, 2.4, 5.9], size: 0, reach: 5.2 }],
  "leather-lodging": [
    { at: [0.6, 2.4, 4.6], size: 0, reach: 4.6 },
    { at: [4.8, 2.6, 4.6], size: 0, reach: 4.2 },
  ],
  "leather-tannery": [{ at: [0, 1.9, 2.8], size: 0, reach: 6 }],
  "city-bank": [
    { at: [0, 2.2, 5], size: 0, reach: 5 },
    { at: [3.4, 2, 4.6], size: 0, reach: 3.4 },
  ],
  // Beside the door, in bowls on the columns.
  cliff: [-4.35, 4.35].map((x) => ({ at: [x, 4.25, 5.05] as const, size: 1, reach: 0 })),
  "city-gate": [-3.4, 3.4].map((x) => ({ at: [x, 4.5, 0.75] as const, size: 0.95, reach: 0 })),
  inn: [
    { at: [-1.15, 2, 3.4], size: 0, reach: 3.6 },
    { at: [1.15, 2, 3.4], size: 0, reach: 3.6 },
  ],
};

/** Chimneys that smoke: where their mouth is, in a model's own directions, and how large it is. Few: where a fire is at work, or a hall is heated. */
const CHIMNEYS: Readonly<
  Record<string, ReadonlyArray<readonly [x: number, y: number, z: number, size: number]>>
> = {
  "smiths-forges": [
    [-4.6, 6.5, -0.6, 0.85],
    [0, 6.5, -0.6, 0.75],
    [4.6, 6.5, -0.6, 0.85],
  ],
  "smiths-hall": [[-3.4, 16.6, -1, 1.4]],
  "adventurers-hall": [[6.2, 14.6, -1.2, 0.8]],
  "alchemists-hall": [[4.6, 14.2, -1, 0.8]],
  "jewelers-lodging": [[1.6, 12.8, -0.8, 0.7]],
  "tailors-hall": [[-5.6, 13.6, -1.2, 0.7]],
  "leather-hall": [[2.9, 14.2, -1.2, 0.8]],
};

/** How many points across the picture of the ground has. */
const GROUND_POINTS = 512;
/** So many units on either side of a lawn's edge it is neither all grass nor none. */
const LAWN_EDGE = 3;

/** Where grass grows and where people walk. */
function groundOf(town: Town): GroundPicture {
  const wide = Math.max(1, ...town.lawns.map(([x, y, r]) => Math.hypot(x, y) + r)) + 2;
  const points = new Uint8Array(GROUND_POINTS * GROUND_POINTS * 2);
  const step = (2 * wide) / GROUND_POINTS;
  const channel = { grass: 0, walked: 1 } as const;
  /** Changes what lies no further than `reach` from the line between two places (scene units), by how far it does. */
  const paint = (
    into: keyof typeof channel,
    [ax, az]: readonly [number, number],
    [bx, bz]: readonly [number, number],
    reach: number,
    how: (old: number, away: number) => number,
  ) => {
    const from = (v: number) => Math.max(0, Math.floor((v - reach + wide) / step));
    const to = (v: number) => Math.min(GROUND_POINTS, (v + reach + wide) / step);
    const [dx, dz] = [bx - ax, bz - az];
    const long = dx * dx + dz * dz || 1;
    for (let j = from(Math.min(az, bz)); j < to(Math.max(az, bz)); j++)
      for (let i = from(Math.min(ax, bx)); i < to(Math.max(ax, bx)); i++) {
        const [x, z] = [(i + 0.5) * step - wide - ax, (j + 0.5) * step - wide - az];
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / long));
        const away = Math.hypot(x - t * dx, z - t * dz);
        const k = 2 * (j * GROUND_POINTS + i) + channel[into];
        if (away < reach) points[k] = Math.max(0, Math.min(1, how(points[k]! / 255, away))) * 255;
      }
  };
  for (const [right, away, r] of town.lawns) {
    const at = townToScene([right, away]);
    paint("grass", at, at, r + LAWN_EDGE, (old, d) =>
      Math.max(old, 0.5 + (r - d) / (2 * LAWN_EDGE)),
    );
  }
  for (const { way, wide: to } of town.paths) {
    const places = way.map(townToScene);
    // Where several ways lie on each other, it is worn the most.
    for (let i = 1; i < places.length; i++)
      paint("walked", places[i - 1]!, places[i]!, to * 1.8, (old, d) => {
        const here = 0.6 * (1 - d / (to * 1.8));
        return Math.max(old, here) + 0.25 * Math.min(old, here);
      });
  }
  const map = new DataTexture(points, GROUND_POINTS, GROUND_POINTS, RGFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return { map, wide };
}

/** Something that shines on what is around it in the evening: a lamp all round, a window to one side. */
interface Shine {
  at: Vector3;
  /** Which way a window looks; a lamp none. */
  way: Vector3 | null;
  reach: number;
  strong: number;
}

/** Panes no larger than this together are a lamp's. */
const LAMP_PANES = 0.3;
/** What shines from higher up is not seen on the ground. */
const TOO_HIGH = 5.2;

/** Where work is done by a small light, and the yard stays quiet: so much of a lamp's reach and strength. */
const DIM: Readonly<Record<string, number>> = { "training-yard": 0.8, "dye-yard": 0.8 };

/**
 * Lanterns beside a board of notices hang nearly in its own plane, and their light would only graze it.
 * What the brass behind them throws onto the paper, as if it came from a step before it.
 */
const THROWN: readonly Shine[] = [-1.35, 1.35].map((x) => ({
  at: new Vector3(x, 1.75, 1.5),
  way: null,
  reach: 3.4,
  strong: 1,
}));

/** How far open it is at this place for one of these people, 0 to 1: as the shader has it (`HOLE` in daylight.ts), and a hand wider. */
export function openAt(
  [x, y, z]: readonly [number, number, number],
  people: readonly Vector4[],
  eye: Vector3,
): number {
  let open = 0;
  for (const { x: u, y: v, z: w, w: much } of people) {
    if (much <= 0.01) continue;
    const [dx, dy, dz] = [x - u, y - v, z - w];
    const along = dx * eye.x + dy * eye.y + dz * eye.z;
    const off = Math.hypot(dx - eye.x * along, dy - eye.y * along, dz - eye.z * along);
    if (along > 0.15 && off < 1.6 * much + 0.4) open = Math.max(open, much);
  }
  return open;
}

/** The lamps and windows of a model, found by what glows in it, in its own directions. */
export function shinesOf(parts: WornParts): Shine[] {
  const near = new Map<string, { at: Vector3; way: Vector3; area: number }>();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const [matter, geometry] of parts) {
    if (matter !== "glow" || !geometry.index) continue;
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1));
      c.fromBufferAttribute(position, index.getX(i + 2));
      const middle = a.clone().add(b).add(c).divideScalar(3);
      const across = b.sub(a).cross(c.sub(a)).multiplyScalar(0.5);
      const area = across.length();
      const key = middle
        .toArray()
        .map((v) => Math.round(v / 0.9))
        .join();
      const pane = near.get(key) ?? { at: new Vector3(), way: new Vector3(), area: 0 };
      pane.at.addScaledVector(middle, area);
      pane.way.add(across);
      pane.area += area;
      near.set(key, pane);
    }
  }
  return [...near.values()].flatMap(({ at, way, area }) => {
    if (area < 1e-4) return [];
    at.divideScalar(area);
    if (at.y > TOO_HIGH) return [];
    way.y = 0;
    // A bowl of fire glows all round.
    const lamp = area < LAMP_PANES || way.length() < 0.3 * area;
    return [
      {
        at,
        way: lamp ? null : way.normalize(),
        reach: lamp ? 4.5 + 3 * area : 3,
        strong: lamp ? 0.85 : Math.min(0.5, 0.28 + 0.12 * area),
      },
    ];
  });
}

/** How many points across the picture of lamplight has. */
const GLOW_POINTS = 640;

/** What all lamps and lit windows light, painted once: any number of them costs the same. `placed`: every model with its places. */
function glowOf(
  town: Town,
  models: TownModels,
  placed: ReadonlyArray<{ id: string; at: Vector3; turned: Quaternion }>,
): GlowPicture {
  const wide = town.edge.round + 12;
  const step = (2 * wide) / GLOW_POINTS;
  /** The way to the light (x, z), how much, and its height, summed up. */
  const sum = new Float32Array(GLOW_POINTS * GLOW_POINTS * 4);
  /** How much of it is there: the strongest counts, others add little, so that lamps in a row stay single pools. */
  const most = new Float32Array(GLOW_POINTS * GLOW_POINTS);
  const known = new Map<string, Shine[]>();
  for (const { id, at, turned } of placed) {
    const parts = models.get(id);
    if (!parts) continue;
    let shines = known.get(id);
    if (!shines) {
      const dim = DIM[id] ?? 1;
      shines = shinesOf(parts).map((s) => ({ ...s, reach: s.reach * dim, strong: s.strong * dim }));
      if (id.endsWith("-board")) shines.push(...THROWN);
      known.set(id, shines);
    }
    for (const { at: own, way, reach, strong } of shines) {
      const p = own.clone().applyQuaternion(turned).add(at);
      const [x, z] = townToScene([p.x, -p.z]);
      const w = way?.clone().applyQuaternion(turned);
      const [wx, wz] = w ? townToScene([w.x, -w.z]) : [0, 0];
      const from = (v: number) => Math.max(0, Math.floor((v - reach + wide) / step));
      const to = (v: number) => Math.min(GLOW_POINTS, (v + reach + wide) / step);
      for (let j = from(z); j < to(z); j++)
        for (let i = from(x); i < to(x); i++) {
          const [dx, dz] = [(i + 0.5) * step - wide - x, (j + 0.5) * step - wide - z];
          const away = Math.hypot(dx, dz);
          if (away >= reach) continue;
          // A window lights what lies before it.
          const before = w ? Math.min(1, Math.max(0, (dx * wx + dz * wz) / 0.8)) : 1;
          const much = strong * (1 - away / reach) ** 1.4 * before;
          const k = 4 * (j * GLOW_POINTS + i);
          sum[k] = sum[k]! - (dx / (away + 0.4)) * much;
          sum[k + 1] = sum[k + 1]! - (dz / (away + 0.4)) * much;
          sum[k + 2] = sum[k + 2]! + much;
          sum[k + 3] = sum[k + 3]! + much * p.y;
          most[k / 4] = most[k / 4]! + much ** 4;
        }
    }
  }
  const points = new Uint8Array(sum.length);
  for (let k = 0; k < sum.length; k += 4) {
    const much = sum[k + 2]!;
    const all = much || 1;
    points[k] = 127.5 + (127.5 * sum[k]!) / all;
    points[k + 1] = 127.5 + (127.5 * sum[k + 1]!) / all;
    points[k + 2] = 255 * (1 - Math.exp(-1.35 * most[k / 4]! ** 0.25));
    points[k + 3] = 255 * Math.min(1, sum[k + 3]! / all / GLOW_HIGH);
  }
  const map = new DataTexture(points, GLOW_POINTS, GLOW_POINTS, RGBAFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return { map, wide };
}

/** Weathers all hewn stone: fresh from the quarry it would outshine the ground. */
const STONE = 0xc3bab6;

const UP = new Vector3(0, 1, 0);

/** Before the temple, rings of stones go this far out. */
const RINGS = 18.7;
/** How far the ground goes on beyond the last house. */
const FAR = 60;

/** The ground: flat rings round the dungeon's door, paved, its colours in slow patches. */
function paving(end: number): BufferGeometry {
  const around = 120;
  const radii = [0.01];
  while (radii[radii.length - 1]! < end) radii.push(radii[radii.length - 1]! * 1.06 + 0.1);
  const [position, normal, uv, color, index] = [[], [], [], [], []] as number[][] as [
    number[],
    number[],
    number[],
    number[],
    number[],
  ];
  radii.forEach((r, i) => {
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      position.push(x, 0, z);
      normal.push(0, 1, 0);
      uv.push(x / FLOOR_TILES, z / FLOOR_TILES);
      const patch =
        0.5 +
        0.25 * Math.sin(x * 0.55 + Math.sin(z * 0.43) * 1.6) +
        0.25 * Math.sin(z * 0.61 + Math.sin(x * 0.37 + 2) * 1.5);
      const k = 0.92 + 0.16 * patch + (scatter(i, j, 5) - 0.5) * 0.05;
      // Trodden pale round the entrance.
      const trodden = 1 + 0.08 * Math.max(0, 1 - r / 22);
      color.push(0.6 * k * trodden, 0.52 * k * trodden, 0.46 * k * (1.02 - 0.06 * patch));
      if (i === 0) continue;
      const next = (j + 1) % around;
      const [p, q, s, t] = [
        (i - 1) * around + j,
        i * around + j,
        i * around + next,
        (i - 1) * around + next,
      ];
      index.push(p, s, q, p, t, s);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index);
  return g;
}

export function buildTown(
  town: Town,
  light: TownLight,
  models: TownModels,
  surfaces: Surfaces,
  lamps: IUniform<Vector4[]>,
): TownPlace {
  const { entrance } = town;
  const placed = [
    { id: entrance.model, at: entrance.at, turn: 0 },
    ...town.buildings,
    ...town.stalls,
    ...[...town.props, ...town.background].map(({ model, ...place }) => ({ id: model, ...place })),
  ].map(({ id, at, turn }) => ({
    id,
    at: new Vector3(at[0], 0, -at[1]),
    turned: new Quaternion().setFromAxisAngle(UP, (turn * Math.PI) / 180),
  }));
  const glow = glowOf(town, models, placed);
  const day = daylight(light, town.air, glow);
  const people = Array.from({ length: IN_SIGHT }, () => new Vector4());
  const eye = new Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION)).applyAxisAngle(UP, -YAW);
  const sight: InSight = {
    people: { value: people },
    eye: { value: eye },
    low: { value: LOW_ENOUGH },
  };
  const lit = (ink = 1, more = {}, through: InSight | null = sight, strokes = 0) =>
    sunlit(
      new MeshLambertMaterial({ vertexColors: true, ...more }),
      day,
      lamps,
      ink,
      through,
      strokes,
    );
  const laid = (kind: SurfaceKind, depth = 0, ink = 1, through: InSight | null = sight) =>
    lay(lit(ink, {}, through), surfaces.reliefs[kind], surfaces.deep, { depth });
  const time = { value: 0 };
  /** Whoever asks their system for less motion gets a day without wind. */
  const calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  // To the right, and a little towards the eye: away from the walls one sees.
  const wind = new Vector3(0.8, 0, 0.6).applyAxisAngle(UP, -YAW);
  const windy = (kind: "cloth" | "leaf", material: Material): Material => {
    blown(material, kind, time, wind, day);
    return material;
  };
  for (const parts of models.values())
    for (const [matter, geometry] of parts) if (matter === "cloth") hang(geometry);
  /** How each matter looks, open to those in `through`. */
  const paints: Record<string, (through: InSight | null) => Material> = {
    // Hewn blocks, each of one tone with a few strokes: the fine relief of rock would read as blotches from here.
    stone: (through) => lit(1, { color: STONE }, through, 0.42),
    wood: (through) => laid("timber", 0, 1, through),
    iron: (through) => laid("iron", 0, 1, through),
    // Up close, the grain of stone would be a rash on these. How large their uv is: UV_SCALE in tools/props/shapes.py.
    cloth: (through) => windy("cloth", lit(0.6, {}, through, 1.5)),
    leather: (through) => laid("grain", 0, 1, through),
    plaster: (through) => lit(1, {}, through, 0.5),
    tile: (through) => lit(0.8, {}, through, 0.6),
    // The mountain: broad planes of light and shade, a few large strokes on them.
    crag: (through) => lit(0.7, {}, through, 0.16),
    plain: (through) => lit(1, {}, through),
    leaf: (through) => windy("leaf", lit(0, { side: DoubleSide }, through)),
    glow: (through) =>
      opened(
        new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
        // Nobody to open for.
        through ?? { ...sight, people: { value: people.map(() => new Vector4()) } },
        day,
      ),
  };
  const materials: Record<string, Material> = {
    ...Object.fromEntries(Object.entries(paints).map(([matter, paint]) => [matter, paint(sight)])),
    // Of a tree only the leaves open: its bed and trunk hide next to nothing.
    "tree stone": lit(1, { color: STONE }, null, 0.42),
    "tree wood": laid("timber", 0, 1, null),
    "tree plain": lit(1, {}, null),
  };
  // A wall lets no sun through from either side.
  for (const material of Object.values(materials)) material.shadowSide = DoubleSide;
  /** One that is made the first time it is asked for. */
  const painted = (name: string, matter: string, through: InSight | null): Material => {
    const material = (materials[name] ??= (paints[matter] ?? paints.plain!)(through));
    material.shadowSide = DoubleSide;
    return material;
  };
  const picture = groundOf(town);
  const floor = paved(laid("grain", 0, 1, null), RINGS, picture);
  /** All that stands here for good, as the plan has it: not drawn like this, see `Together`. */
  const plan = new Group();
  plan.rotation.y = -YAW;
  /** What opens as a whole is drawn by itself. */
  const tops: Group[] = [];
  const roofed = new Set<Object3D>();
  const flames: TownFlame[] = [];
  /** How large each of them is when nobody stands behind it. */
  const sizes: number[] = [];

  /** What burns at a thing that stands here. */
  const kindle = (id: string, at: Vector3, turned: Quaternion): void => {
    for (const flame of FLAMES[id] ?? []) {
      const p = new Vector3(...flame.at).applyQuaternion(turned).add(at);
      const [x, z] = townToScene([p.x, -p.z]);
      flames.push({ ...flame, at: [x, p.y, z] });
      sizes.push(flame.size);
    }
  };
  const roofs: Roof[] = [];
  const put = (
    id: string,
    [right, away]: readonly [number, number],
    turn = 0,
    small: Top | null = TOPS[id] ?? null,
    /** Whether it has paints of its own, where there are some. */
    own = true,
  ): void => {
    const parts = models.get(id);
    // Planned, but not built yet.
    if (!parts) return;
    const at = new Vector3(right, 0, -away);
    const angle = (turn * Math.PI) / 180;
    const whole = new Group();
    whole.name = id;
    whole.position.copy(at);
    whole.rotation.y = angle;
    const roof: Roof | null = small
      ? { hole: new Vector4(), hides: [], from: small.from, meshes: [] }
      : null;
    if (roof) roofs.push(roof);
    const gone: InSight | null = roof && {
      ...sight,
      people: { value: people.map((_, i) => (i ? new Vector4() : roof.hole)) },
      low: { value: roof.from },
    };
    for (const [matter, geometry] of parts) {
      const goes = small?.made.includes(matter);
      const material = !small
        ? (own && materials[`${id} ${matter}`]) || (materials[matter] ?? materials.plain)
        : goes
          ? painted(`roof ${roofs.length} ${matter}`, matter, gone)
          : painted(`still ${matter}`, matter, null);
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = matter !== "glow";
      mesh.castShadow = matter !== "glow";
      if (goes) roof?.meshes.push(mesh);
      else whole.add(mesh);
    }
    plan.add(whole);
    if (roof) {
      const top = new Group();
      top.position.copy(at);
      top.rotation.y = angle;
      top.add(...roof.meshes);
      tops.push(top);
      roofed.add(whole);
    }
    kindle(id, at, new Quaternion().setFromAxisAngle(UP, angle));
  };
  put(town.entrance.model, town.entrance.at);
  for (const { id, at, turn } of town.buildings) put(id, at, turn);
  for (const { id, at, turn } of town.stalls) put(id, at, turn, STALL_ROOF);
  for (const { model, at, turn } of town.props) put(model, at, turn);

  for (const { model, at, turn } of town.background) put(model, at, turn, null, false);

  /** Where the party stands: smoke hides none of them. */
  const party = Array.from({ length: IN_SIGHT }, () => new Vector3(0, -FAR, 0));
  const smoke = createSmoke(
    placed.flatMap(({ id, at, turned }) =>
      (CHIMNEYS[id] ?? []).map(([x, y, z, size]) => ({
        mouth: new Vector3(x, y, z).applyQuaternion(turned).add(at),
        size,
      })),
    ),
    time,
    duskOf(light),
    party,
  );

  const standing = plan.children.filter(
    (thing) => !WHOLE_ALWAYS.has(thing.name) && !roofed.has(thing),
  );
  const group = new Together(plan.children, -YAW, sunOf(light), eye);
  const ground = new Mesh(paving(town.edge.round + FAR), floor);
  ground.receiveShadow = true;
  group.add(ground, smoke, ...tops);
  /** What may stand before somebody: found out when the first look is taken, once everything has its place. */
  let blinds: { standing: Blinds; roofs: Blinds[] } | null = null;
  const from = new Vector3();
  const hidden: boolean[] = new Array<boolean>(IN_SIGHT * 2).fill(false);
  let looked = 0;

  return {
    group,
    flames,
    fronts: new Fronts(town, models),
    glow,
    show(at, seconds) {
      if (!calm) time.value += seconds;
      // One look a frame, at one of them: from the hip, then from the head.
      looked = (looked + 1) % (IN_SIGHT * 2);
      const who = at[looked >> 1];
      party.forEach((place, i) => at[i] && place.set(...at[i]));
      if (who) {
        blinds ??= {
          standing: new Blinds(
            standing.flatMap((child) =>
              child instanceof Mesh ? [child] : (child.children as Mesh[]),
            ),
          ),
          roofs: roofs.map((roof) => new Blinds(roof.meshes)),
        };
        from.set(who[0], who[1] + (looked % 2 ? 1.8 : 0.9), who[2]);
        hidden[looked] = blinds.standing.hide(from, eye);
        for (const [i, roof] of roofs.entries())
          roof.hides[looked] = blinds.roofs[i]!.hide(from, eye, roof.from);
      }
      const step = seconds / OPENING;
      for (const { hole, hides } of roofs) {
        const behind = at[hides.indexOf(true) >> 1];
        hole.w = Math.max(0, Math.min(WHOLE, hole.w + (behind ? step : -step) * WHOLE));
        // Further from the eye than the person, so that no corner of the roof is behind the hole.
        if (behind)
          hole.set(
            behind[0] - eye.x * WHOLE,
            behind[1] + 1 - eye.y * WHOLE,
            behind[2] - eye.z * WHOLE,
            hole.w,
          );
      }
      people.forEach((person, i) => {
        const place = at[i];
        const wanted = place && (hidden[i * 2] || hidden[i * 2 + 1]) ? 1 : 0;
        person.w += Math.max(-step, Math.min(step, wanted - person.w));
        if (place) person.set(place[0], place[1] + 1, place[2], person.w);
      });
      flames.forEach((flame, i) => {
        if (sizes[i]) flame.size = sizes[i] * (1 - openAt(flame.at, people, eye));
      });
    },
    dispose() {
      group.removeFromParent();
      // The models are kept for the next visit.
      ground.geometry.dispose();
      smoke.geometry.dispose();
      (smoke.material as Material).dispose();
      picture.map.dispose();
      glow.map.dispose();
      group.dispose();
      for (const material of [floor, ...Object.values(materials)]) material.dispose();
    },
  };
}
