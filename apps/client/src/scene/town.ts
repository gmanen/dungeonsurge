/**
 * The town as a place: a paved square round the dungeon's entrance, and the
 * buildings its plan (town.json) names, shaped in Blender
 * (`tools/props/town.py`). All is built in the camera's own directions, x to
 * the right and z towards it, and turned as one.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RGFormat,
  Vector3,
  Vector4,
  type IUniform,
  type Material,
} from "three";
import type { Town, TownLight } from "@dungeonsurge/content";
import { Blinds } from "./columns.ts";
import { Fronts } from "./fronts.ts";
import { daylight, IN_SIGHT, opened, paved, sunlit, type InSight, type Lawns } from "./daylight.ts";
import { ELEVATION, YAW } from "./iso.ts";
import { fetchWorn, type WornParts } from "./models/worn.ts";
import { scatter } from "./shapes.ts";
import { Standing } from "./standing.ts";
import { lay, type SurfaceKind, type Surfaces } from "./surfaces.ts";
import { FLOOR_TILES } from "./textures.ts";

export type TownModels = ReadonlyMap<string, WornParts>;

const coming = new Map<string, Promise<TownModels>>();
/** Fetches each file of buildings once for the whole page; asked again after it failed, it tries again. */
export async function loadTownModels(files: readonly string[]): Promise<TownModels> {
  const all = await Promise.all(
    files.map((file) => {
      const known = coming.get(file);
      if (known) return known;
      const asked = fetchWorn(`./props/${file}.glb`).catch((error: unknown) => {
        coming.delete(file);
        throw error;
      });
      coming.set(file, asked);
      return asked;
    }),
  );
  return new Map(all.flatMap((models) => [...models]));
}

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
  readonly group: Standing;
  readonly flames: readonly TownFlame[];
  /** The buildings, for a tap on one of them. */
  readonly fronts: Fronts;
  /** Where the party stands (scene units), each frame: what hides them opens. */
  show(at: ReadonlyArray<readonly [number, number, number]>, seconds: number): void;
  dispose(): void;
}

/** Too low to hide anybody, or, like the mountain, behind everybody: they stay whole. */
const WHOLE_ALWAYS: ReadonlySet<string> = new Set([
  "cart",
  "stack",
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
  entrance: [
    ...(
      [
        [-2.85, 5.45],
        [2.85, 5.45],
        [-5.35, -1.9],
        [5.35, -1.9],
      ] as const
    ).map(([x, z]) => ({ at: [x, 2.55, z] as const, size: 0, reach: 4.2 })),
  ],
  gatehouse: [
    // One for each pair of lanterns: few lamps are painted at a time, and this place needs its own.
    { at: [0, 1.1, 0.6], size: 0, reach: 5 },
    { at: [0, -0.9, -2.9], size: 0, reach: 5.5 },
  ],
  smithy: [
    { at: [-2.95, 1.35, 0.75], size: 1.15, reach: 5.2 },
    { at: [-2.55, 1.3, 0.85], size: 0.75, reach: 0 },
  ],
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
  inn: [
    { at: [-1.15, 2, 3.4], size: 0, reach: 3.6 },
    { at: [1.15, 2, 3.4], size: 0, reach: 3.6 },
  ],
  "map-house": [{ at: [-0.2, 2.1, 3.1], size: 0, reach: 3.2 }],
  alchemist: [{ at: [4.55, 0.35, 3.5], size: 0.45, reach: 2.6 }],
  jeweler: [{ at: [0.62, 2.2, 2.9], size: 0, reach: 3 }],
};

/** How many points across the picture of the lawns has. */
const LAWN_POINTS = 512;
/** The street lamps light the ground round them: how far, and where the lamp hangs from its post. They are painted into the ground, for only a few of `FLAMES` are painted at a time. */
const STREET_LAMP = { id: "lamp-post", reach: 3.4, aside: 0.5 };
/** Where grass grows, drawn small: 0.5 is a lawn's edge; and how much light of street lamps falls there. */
function lawnsOf(town: Town): Lawns | null {
  if (town.lawns.length === 0) return null;
  const wide = Math.max(...town.lawns.map(([x, y, r]) => Math.hypot(x, y) + r)) + 2;
  const points = new Uint8Array(LAWN_POINTS * LAWN_POINTS * 2);
  const step = (2 * wide) / LAWN_POINTS;
  /** So many units on either side of an edge it is neither all grass nor none. */
  const slope = 3;
  for (const [right, away, r] of town.lawns) {
    const [x, z] = townToScene([right, away]);
    const [i0, j0, n] = [(x + wide) / step, (z + wide) / step, (r + slope) / step];
    for (let j = Math.max(0, Math.floor(j0 - n)); j < Math.min(LAWN_POINTS, j0 + n); j++)
      for (let i = Math.max(0, Math.floor(i0 - n)); i < Math.min(LAWN_POINTS, i0 + n); i++) {
        const inside = r - Math.hypot(i + 0.5 - i0, j + 0.5 - j0) * step;
        const grown = Math.max(0, Math.min(1, 0.5 + inside / (2 * slope))) * 255;
        const k = 2 * (j * LAWN_POINTS + i);
        points[k] = Math.max(points[k]!, grown);
      }
  }
  for (const { model, at, turn } of [...town.props, ...town.background]) {
    if (model !== STREET_LAMP.id) continue;
    const a = (turn * Math.PI) / 180;
    const { aside, reach } = STREET_LAMP;
    const [x, z] = townToScene([at[0] + aside * Math.cos(a), at[1] + aside * Math.sin(a)]);
    const [i0, j0, n] = [(x + wide) / step, (z + wide) / step, reach / step];
    for (let j = Math.max(0, Math.floor(j0 - n)); j < Math.min(LAWN_POINTS, j0 + n); j++)
      for (let i = Math.max(0, Math.floor(i0 - n)); i < Math.min(LAWN_POINTS, i0 + n); i++) {
        const near = 1 - Math.hypot(i + 0.5 - i0, j + 0.5 - j0) / n;
        const k = 2 * (j * LAWN_POINTS + i) + 1;
        points[k] = Math.max(points[k]!, near * 255);
      }
  }
  const map = new DataTexture(points, LAWN_POINTS, LAWN_POINTS, RGFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return { map, wide };
}

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** The hole in the paving, a little under the kerb. */
const HOLE = 5.7;
/** Before the temple the ground is whole, and rings of stones go this far out. */
const RINGS = 18.7;
/** How far the ground goes on beyond the last house. */
const FAR = 60;
/** Houses of a kind that stand in the same square of this size are drawn in one go: the rest may be out of the picture. */
const CELL = 24;

/** The square: flat rings of ground round the hole, paved, its colours in slow patches. */
function paving(whole: boolean, end: number): BufferGeometry {
  const around = 120;
  const radii = [whole ? 0.01 : HOLE];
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
      const trodden = 1 + 0.08 * Math.max(0, 1 - (whole ? r / 22 : (r - HOLE) / 7));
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
  const day = daylight(light, town.air, "round" in town.edge);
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
  /** How each matter looks, open to those in `through`. */
  const paints: Record<string, (through: InSight | null) => Material> = {
    stone: (through) => laid("rock", 0, 1, through),
    wood: (through) => laid("timber", 0, 1, through),
    iron: (through) => laid("iron", 0, 1, through),
    // Up close, the grain of stone would be a rash on these. How large their uv is: UV_SCALE in tools/props/shapes.py.
    cloth: (through) => lit(0.6, {}, through, 1.5),
    leather: (through) => laid("grain", 0, 1, through),
    plaster: (through) => lit(1, {}, through, 0.5),
    tile: (through) => lit(0.8, {}, through, 0.6),
    plain: (through) => lit(1, {}, through),
    leaf: (through) => lit(0, { side: DoubleSide }, through),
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
    "tree stone": laid("rock", 0, 1, null),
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
  /** The way in is level with the ground: there is no hole in it. */
  const whole = town.entrance.model === "cliff";
  const lawns = lawnsOf(town);
  const floor = paved(laid("grain", 0, 1, null), whole ? RINGS : HOLE, lawns);
  const group = new Standing();
  group.rotation.y = -YAW;
  const flames: TownFlame[] = [];

  const ground = new Mesh(paving(whole, "round" in town.edge ? town.edge.round + FAR : FAR), floor);
  ground.receiveShadow = true;
  group.add(ground);

  /** What burns at a thing that stands here. */
  const kindle = (id: string, at: Vector3, turned: Quaternion): void => {
    for (const flame of FLAMES[id] ?? []) {
      const p = new Vector3(...flame.at).applyQuaternion(turned).add(at);
      const [x, z] = townToScene([p.x, -p.z]);
      flames.push({ ...flame, at: [x, p.y, z] });
    }
  };
  const roofs: Roof[] = [];
  const put = (
    id: string,
    [right, away]: readonly [number, number],
    turn = 0,
    small: Top | undefined = TOPS[id],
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
        ? (materials[`${id} ${matter}`] ?? materials[matter] ?? materials.plain)
        : goes
          ? painted(`roof ${roofs.length} ${matter}`, matter, gone)
          : painted(`still ${matter}`, matter, null);
      const mesh = new Mesh(geometry, material);
      if (goes) roof?.meshes.push(mesh);
      mesh.receiveShadow = matter !== "glow";
      mesh.castShadow = matter !== "glow";
      whole.add(mesh);
    }
    group.add(whole);
    kindle(id, at, new Quaternion().setFromAxisAngle(UP, angle));
  };
  put(town.entrance.model, town.entrance.at);
  for (const { id, at, turn } of town.buildings) put(id, at, turn);
  for (const { id, at, turn } of town.stalls) put(id, at, turn, STALL_ROOF);
  for (const { model, at, turn } of town.props) put(model, at, turn);

  // Many houses, few models: those of a kind that stand together are drawn in one go.
  const kinds = new Map<string, { model: string; places: Matrix4[] }>();
  for (const { model, at, turn } of town.background) {
    const angle = new Quaternion().setFromAxisAngle(UP, (turn * Math.PI) / 180);
    const middle = new Vector3(at[0], 0, -at[1]);
    kindle(model, middle, angle);
    const place = new Matrix4().compose(middle, angle, ONE);
    const key = [model, ...at.map((v) => Math.floor(v / CELL))].join();
    const kind = kinds.get(key) ?? { model, places: [] };
    kind.places.push(place);
    kinds.set(key, kind);
  }
  const rows: InstancedMesh[] = [];
  for (const { model, places } of kinds.values())
    for (const [matter, geometry] of models.get(model) ?? []) {
      const mesh = new InstancedMesh(geometry, materials[matter] ?? materials.plain, places.length);
      places.forEach((place, i) => mesh.setMatrixAt(i, place));
      mesh.name = model;
      mesh.receiveShadow = mesh.castShadow = matter !== "glow";
      rows.push(mesh);
      group.add(mesh);
    }

  const small = new Set(roofs.map((roof) => roof.meshes[0]?.parent));
  const standing = group.children.filter(
    (child) => child !== ground && !WHOLE_ALWAYS.has(child.name) && !small.has(child as Group),
  );
  /** What may stand before somebody: found out when the first look is taken, once everything has its place. */
  let blinds: { standing: Blinds; roofs: Blinds[] } | null = null;
  const from = new Vector3();
  const hidden: boolean[] = new Array<boolean>(IN_SIGHT * 2).fill(false);
  let looked = 0;

  return {
    group,
    flames,
    fronts: new Fronts(town, models),
    show(at, seconds) {
      // One look a frame, at one of them: from the hip, then from the head.
      looked = (looked + 1) % (IN_SIGHT * 2);
      const who = at[looked >> 1];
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
    },
    dispose() {
      group.removeFromParent();
      // The models are kept for the next visit.
      ground.geometry.dispose();
      lawns?.map.dispose();
      for (const mesh of rows) mesh.dispose();
      for (const material of [floor, ...Object.values(materials)]) material.dispose();
    },
  };
}
