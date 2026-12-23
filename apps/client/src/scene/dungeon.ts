/**
 * The dungeon as a place: floors of flagstones, walls of blocks, furniture
 * and dressing, from a set of floor hexes and the rock around them. Built
 * once. Walls between the camera and a floor are cut low, so that no room
 * hides behind its own wall.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
  type WebGLRenderer,
} from "three";
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { AWAY } from "./iso.ts";
import { FLOOR_DRESSING, PROP_MODELS, UNKNOWN_PROP, WALL_DRESSING } from "./models/props.ts";
import { GRATE, GRATE_MODEL } from "./models/grate.ts";
import {
  SceneryBuilder,
  stain,
  type Flame,
  type Matter,
  type PropModel,
  type Scenery,
} from "./models/scenery.ts";
import { CORNER_WEBS, FALLEN_BLOCKS, LITTER, WALL_TOPS, WALL_WEAR } from "./models/wear.ts";
import { loadWorn, wornLoaded } from "./models/worn.ts";
import { layWall, Soup, type FaceEnd } from "./masonry.ts";
import type { FogField } from "./shade.ts";
import { scatter } from "./shapes.ts";
import { lay, loadSurfaces, type SurfaceKind, type Surfaces } from "./surfaces.ts";
import { blot, cobweb, contact, FLOOR_TILES, floorSlab } from "./textures.ts";

export const WALL_HEIGHT = 2.5;
export const LOW_WALL = 0.42;

/** Whether a wall hex must be cut low: a floor lies close behind it, as the camera looks. */
export function isLowWall(wall: Hex, isFloor: (h: Hex) => boolean): boolean {
  const p = hexToPixel(wall, 1);
  // What a wall of full height hides behind it, on the ground.
  for (let d = 1; d <= 4.2; d += 0.8) {
    if (isFloor(pixelToHex(p.x + AWAY.x * d, p.y + AWAY.y * d, 1))) return true;
  }
  return false;
}

/** Below this height a wall can hold neither a torch nor a banner. */
const HOLDS = 2;

/** Hexes from the centre of a hex to its edges. */
const REACH = Math.sqrt(3) / 2;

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
  const p = hexToPixel(hex, 1);
  const inWall = !isFloor(hex);
  if (inWall && wallHeight(hex) < HOLDS) return null;
  let best: Mount | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 6; i++) {
    const d = ACROSS[i] as Hex;
    const next = { q: hex.q + d.q, r: hex.r + d.r };
    if (inWall ? !isFloor(next) : isFloor(next) || wallHeight(next) < HOLDS) continue;
    const a = (Math.PI / 3) * i;
    const out = inWall ? a : a + Math.PI;
    const score = -(Math.cos(out) * AWAY.x + Math.sin(out) * AWAY.y);
    if (score <= bestScore) continue;
    bestScore = score;
    best = { x: p.x + Math.cos(a) * REACH, z: p.y + Math.sin(a) * REACH, out };
  }
  return best;
}

export interface PlaceLook {
  floorColor: number;
  wallColor: number;
}

export interface PropPlacement {
  model: string;
  hex: Hex;
  used?: boolean;
}

export interface Place {
  readonly group: Group;
  /** Stands these props in place of the ones there. */
  setProps(props: readonly PropPlacement[]): void;
  /** Where the props' flames burn, with the hex each prop stands on. */
  readonly flames: ReadonlyArray<{ hex: Hex; flame: Flame; at: [number, number, number] }>;
  dispose(): void;
}

export interface PlaceMaterials {
  floor: Material;
  wall: Material;
  /** The inside of a wall, seen where it was cut: rubble in mortar. */
  fill: Material;
  matter: Record<Matter, Material>;
  surfaces: Surfaces;
}

/** The surfaces are loaded once for the whole page. `simple` is for a machine without a graphics card. */
export function placeMaterials(
  fog: FogField,
  renderer: WebGLRenderer,
  simple: boolean,
): PlaceMaterials {
  const surfaces = loadSurfaces(renderer, simple);
  void loadWorn();
  const laid = (kind: SurfaceKind, { depth = 0, times = 0, metalness = 0 } = {}) =>
    lay(
      fog.patch(
        simple
          ? new MeshLambertMaterial({ vertexColors: true })
          : new MeshStandardMaterial({ vertexColors: true, metalness }),
      ),
      surfaces.reliefs[kind],
      surfaces.deep,
      { depth, ...(times > 0 && !simple && { grain: { relief: surfaces.reliefs.grain, times } }) },
    );
  return {
    surfaces,
    floor: laid("slabs", { depth: 0.085, times: 7 }),
    // Walls and props look alike, but one material for both would change its shader back and forth.
    wall: laid("rock", { times: 2.3 }),
    fill: laid("rubble", { depth: 0.09, times: 3 }),
    matter: {
      stone: laid("rock", { times: 2.3 }),
      iron: laid("iron", { metalness: 0.35 }),
      wood: laid("timber"),
      cloth: laid("cloth"),
      // Seen this small, the grain of a hide is that of a stone.
      leather: laid("grain"),
      plain: fog.patch(new MeshLambertMaterial({ vertexColors: true })),
      web: fog.patch(
        new MeshLambertMaterial({
          vertexColors: true,
          map: cobweb(),
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        }),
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
      shine: fog.patch(
        new MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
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

const UP = [0, 1, 0] as const;

const sceneryCache = new Map<string, Scenery>();
function sceneryOf(key: string, build: (b: SceneryBuilder) => void): Scenery {
  let s = sceneryCache.get(key);
  if (!s) {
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
}

/** The dark under a piece of furniture. */
const CONTACT: PropModel = {
  build: (b) => stain(b, [0, 0.008, 0], [1.05, 0, 0], [0, 0, 1.05], "#ffffff", [0, 1, 0], "shade"),
};

/** The layer (three.js) of what throws shadows by the light of a fire, not only by the moon's: each is drawn six times over. */
export const BY_FIRE = 1;

/** What casts no shadow: light itself, and what is as thin as paint. */
export const UNSHADED: ReadonlySet<Matter> = new Set(["glow", "web", "stain", "shade", "shine"]);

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
      group.add(mesh);
    }
  }
  return group;
}

/** Into how many parts each side of a floor triangle is cut near walls, for the shade at their feet. */
const FINE = 5;

/** Chunks of this many hexes a side: each is drawn only when the camera sees it. */
const CHUNK = 10;

export function buildPlace(
  floor: ReadonlySet<HexKey>,
  rock: ReadonlySet<HexKey>,
  look: PlaceLook,
  materials: PlaceMaterials,
): Place {
  const group = new Group();
  const isFloor = (h: Hex) => floor.has(hexKey(h));
  const low = new Map<HexKey, number>();
  for (const key of rock) {
    const h = hexFromKey(key);
    // Broken tops: a cut wall is a course higher or lower, and here and there
    // the top of a tall one has come down.
    const fallen = scatter(h.q, h.r, 5) < 0.13 ? 0.55 + scatter(h.q, h.r, 6) * 0.6 : 0;
    low.set(
      key,
      isLowWall(h, isFloor)
        ? LOW_WALL * (0.6 + Math.floor(scatter(h.q, h.r, 3) * 3) * 0.42)
        : WALL_HEIGHT - Math.round(fallen / 0.3) * 0.3,
    );
  }

  const soups = new Map<string, { floor: Soup; wall: Soup; top: Soup }>();
  const soupOf = (h: Hex) => {
    const key = `${Math.floor(h.q / CHUNK)},${Math.floor(h.r / CHUNK)}`;
    let s = soups.get(key);
    if (!s) soups.set(key, (s = { floor: new Soup(), wall: new Soup(), top: new Soup() }));
    return s;
  };
  const floorTone = new Color(look.floorColor);
  const wallTone = new Color(look.wallColor);
  const tone = new Color();
  const dark = new Color();
  const mossTone = new Color(0x6f7a4a);
  /** The colour of a stone at a point: `c` under the damp and the moss of the place. */
  const worn = (c: Color, x: number, z: number, damp = 1): Color => {
    c.multiplyScalar(1 - 0.34 * damp * Math.max(0, blotch(x * 0.45, z * 0.45, 7) * 2 - 0.9));
    const green = Math.max(0, blotch(x * 0.3, z * 0.3, 8) * 2.4 - 1.5) * damp;
    return c.lerp(mossTone, Math.min(0.45, green * 0.6));
  };

  const hexagon = (soup: Soup, p: Point, y: number, size: number, c: Color, uv: number) => {
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corner(p, i, size);
      const [bx, bz] = corner(p, i + 1, size);
      for (const [x, z] of [
        [p.x, p.y],
        [bx, bz],
        [ax, az],
      ] as const)
        soup.vertex(x, y, z, UP, x * uv, -z * uv, c);
    }
  };

  for (const key of floor) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    tone.copy(floorTone).multiplyScalar(0.93 + scatter(h.q, h.r, 1) * 0.12);
    const soup = soupOf(h).floor;
    // Where walls stand near: little light gets into the corner under them.
    const feet = [h, ...hexNeighbors(h).filter(isFloor)].flatMap((n) => {
      const c = hexToPixel(n, 1);
      return ACROSS.flatMap((d, i) =>
        isFloor({ q: n.q + d.q, r: n.r + d.r }) ? [] : [[...corner(c, i), ...corner(c, i + 1)]],
      );
    }) as Array<[number, number, number, number]>;
    const spot = (x: number, z: number): void => {
      let open = 1;
      let near = 9;
      for (const [ax, az, bx, bz] of feet) {
        const [ex, ez] = [bx - ax, bz - az];
        const k = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
        near = Math.min(near, Math.hypot(x - ax - ex * k, z - az - ez * k));
      }
      open -= 0.5 * Math.exp(-near / 0.13) + 0.22 * Math.exp(-near / 0.6);
      worn(dark.copy(tone).multiplyScalar(open), x, z);
      soup.vertex(x, 0, z, UP, x * FLOOR_TILES, -z * FLOOR_TILES, dark);
    };
    const parts = feet.length > 0 ? FINE : 1;
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corner(p, i);
      const [bx, bz] = corner(p, i + 1);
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
      const facing = (k: number): [number, number] => [
        Math.cos((Math.PI / 3) * k),
        Math.sin((Math.PI / 3) * k),
      ];
      /** What is round the corner at one end: another side of this block, or the wall next to it. */
      const end = (k: number, way: 1 | -1): FaceEnd => {
        const [x, z] = corner(p, k);
        const third = ACROSS[(i + way + 6) % 6] as Hex;
        const t = { q: h.q + third.q, r: h.r + third.r };
        const there = low.get(hexKey(t)) ?? 0;
        if (isFloor(t) || !grounded)
          return { x, z, next: facing(i + way), wraps: isFloor(t) ? height - 0.17 : 0 };
        return { x, z, next: facing(i - way), wraps: Math.min(there, height) - 0.17 };
      };
      const normal = facing(i);
      const middle = corner(p, i + 0.5, REACH);
      // Damp and soot gather at the foot, and it is dark there.
      const stain = worn(dark.copy(tone), middle[0], middle[1], 1.6).clone();
      const dry = tone.clone();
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
            .multiplyScalar(0.62 + 0.38 * Math.min(1, up * 1.8));
        },
        salt: [h.q + i * 0.13, h.r],
      });
    }
    tone.multiplyScalar(height > 1 ? 0.5 : 0.72);
    hexagon(top, p, height - 0.05, 1, tone, 0.3);
  }

  for (const s of soups.values()) {
    for (const [soup, material] of [
      [s.floor, materials.floor],
      [s.wall, materials.wall],
      [s.top, materials.fill],
    ] as const) {
      const geometry = soup.build();
      if (geometry.getAttribute("position").count === 0) continue;
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.castShadow = soup !== s.floor;
      if (soup === s.wall) mesh.layers.enable(BY_FIRE);
      group.add(mesh);
    }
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

  /** The face of a wall that looks on a floor, if the camera sees it well: for things hung there. */
  function faceSeen(h: Hex, p: Point): Mount | null {
    for (let i = 0; i < 6; i++) {
      const d = ACROSS[i] as Hex;
      if (!isFloor({ q: h.q + d.q, r: h.r + d.r })) continue;
      const out = (Math.PI / 3) * i;
      const x = Math.cos(out);
      const y = Math.sin(out);
      if (x * AWAY.x + y * AWAY.y <= -0.4) return { x: p.x + x * REACH, z: p.y + y * REACH, out };
    }
    return null;
  }

  const dressed: Stands = new Map();
  for (const [key, height] of low) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    const broken = height < WALL_HEIGHT - 0.4;
    if (scatter(h.q, h.r, 33) < (broken ? 0.7 : 0)) {
      const pick = Math.floor(scatter(h.q, h.r, 34) * WALL_TOPS.length);
      stand(dressed, `top-${pick}`, (b) => WALL_TOPS[pick]?.build(b, 0), {
        x: p.x,
        y: height - 0.02,
        z: p.y,
        turn: scatter(h.q, h.r, 35) * 6.28,
        scale: 0.85 + scatter(h.q, h.r, 36) * 0.25,
      });
    }
    const mount = isLowWall(h, isFloor) ? null : faceSeen(h, p);
    if (!mount) continue;
    const at: Stand = { x: mount.x, z: mount.z, turn: Math.PI / 2 - mount.out, scale: 1 };
    if (broken) stand(dressed, "fallen", (b) => FALLEN_BLOCKS.build(b, 0), at);
    if (height < HOLDS) continue;
    const roll = scatter(h.q, h.r, 21);
    if (roll < 0.16) {
      const pick = Math.floor(scatter(h.q, h.r, 22) * WALL_DRESSING.length);
      stand(dressed, `wall-${pick}`, (b) => WALL_DRESSING[pick]?.build(b, 0), at);
    } else if (roll < 0.66 && !broken) {
      const pick = Math.floor(scatter(h.q, h.r, 22) * WALL_WEAR.length);
      stand(dressed, `wear-${pick}`, (b) => WALL_WEAR[pick]?.build(b, 0), at);
    }
  }
  const drains = new Set<string>();
  for (const key of floor) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    // Something lying at a point of this hex, turned any way.
    const lay = (kind: string, models: readonly PropModel[], salt: number, spread: number) => {
      const pick = Math.floor(scatter(h.q, h.r, salt) * models.length);
      stand(dressed, `${kind}-${pick}`, (b) => models[pick]?.build(b, 0), {
        x: p.x + (scatter(h.q, h.r, salt + 1) - 0.5) * spread,
        z: p.y + (scatter(h.q, h.r, salt + 2) - 0.5) * spread,
        turn: scatter(h.q, h.r, salt + 3) * 6.28,
        scale: 0.85 + scatter(h.q, h.r, salt + 4) * 0.35,
      });
    };
    // Dirt gathers along walls and in corners.
    const walls = ACROSS.filter((d) => !isFloor({ q: h.q + d.q, r: h.r + d.r })).length;
    const roll = scatter(h.q, h.r, 24);
    if (roll < 0.14 + Math.min(walls, 3) * 0.1) lay("litter", LITTER, 50, 0.7);
    else if (roll > 0.97) lay("floor", FLOOR_DRESSING, 60, 0.6);
    else if (roll > 0.88) {
      // A drain takes the middle of one unbroken slab, square with it.
      const slab = floorSlab(p.x, p.y);
      const at = { x: (slab.minX + slab.maxX) / 2, z: (slab.minZ + slab.maxZ) / 2 };
      const id = `${at.x.toFixed(2)},${at.z.toFixed(2)}`;
      const fits = slab.whole && slab.maxX - slab.minX > GRATE.x + 0.4 && !drains.has(id);
      const inside = [-1, 1].every((sx) =>
        [-1, 1].every((sz) =>
          isFloor(pixelToHex(at.x + (sx * GRATE.x) / 2, at.z + (sz * GRATE.z) / 2, 1)),
        ),
      );
      if (fits && inside) {
        drains.add(id);
        stand(dressed, "grate", (b) => GRATE_MODEL.build(b, 0), { ...at, turn: 0, scale: 1 });
      }
    }
    // Cobwebs, high up where two standing walls meet.
    for (let i = 0; i < 6; i++) {
      const stands = [ACROSS[(i + 5) % 6] as Hex, ACROSS[i] as Hex].every((d) => {
        return (low.get(hexKey({ q: h.q + d.q, r: h.r + d.r })) ?? 0) > 2.3;
      });
      if (!stands || scatter(h.q, h.r, 70 + i) > 0.6) continue;
      const [x, z] = corner(p, i);
      const pick = scatter(h.q, h.r, 80 + i) < 0.6 ? 0 : 1;
      stand(dressed, `web-${pick}`, (b) => CORNER_WEBS[pick]?.build(b, 0), {
        x,
        z,
        turn: Math.atan2(p.x - x, p.y - z),
        scale: 1,
      });
    }
  }
  group.add(instances(dressed, materials, { moon: false, fire: () => false }));

  // --- props ---------------------------------------------------------------------

  /** Which way a prop faces: away from a wall next to it, or towards the camera more or less. */
  function facing(model: PropModel, h: Hex): number {
    if (model.angled !== undefined)
      return Math.PI / 2 - Math.atan2(-AWAY.y, -AWAY.x) + model.angled;
    if (model.wall) {
      let best: { a: number; score: number } | null = null;
      for (let i = 0; i < 6; i++) {
        const d = ACROSS[i] as Hex;
        if (isFloor({ q: h.q + d.q, r: h.r + d.r })) continue;
        const a = (Math.PI / 3) * i;
        // The wall furthest from the camera shows the prop's front best.
        const score = Math.cos(a) * AWAY.x + Math.sin(a) * AWAY.y;
        if (!best || score > best.score) best = { a, score };
      }
      if (best) return Math.PI / 2 - (best.a + Math.PI);
      return Math.PI / 2 - Math.atan2(-AWAY.y, -AWAY.x);
    }
    return scatter(h.q, h.r, 31) * Math.PI * 2;
  }

  let furniture = new Group();
  group.add(furniture);
  let gone = false;
  /** What stood here before the shaped props had come is built again once they have. */
  let again: readonly PropPlacement[] | null = null;
  let flames: Array<{ hex: Hex; flame: Flame; at: [number, number, number] }> = [];

  function clearFurniture(): void {
    furniture.removeFromParent();
    for (const child of furniture.children) (child as InstancedMesh).dispose();
  }

  const place: Place = {
    group,
    get flames() {
      return flames;
    },
    setProps(props) {
      if (!wornLoaded()) {
        if (!again)
          void loadWorn().then(() => {
            if (again && !gone) place.setProps(again);
          });
        again = props;
      }
      clearFurniture();
      flames = [];
      const stands: Stands = new Map();
      /** What carries a fire: it would stand in its own light. */
      const burning = new Set<string>();
      for (const prop of props) {
        const named = PROP_MODELS[prop.model] ?? UNKNOWN_PROP;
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
        const variant = Math.floor(scatter(hex.q, hex.r, 32) * (model.variants ?? 1));
        const turn = mount ? Math.PI / 2 - mount.out : facing(model, hex);
        const used = prop.used && model.used ? model.used : null;
        const key = `${kind}-${used ? "used" : variant}`;
        if (model.flames) burning.add(key);
        stand(stands, key, used ?? ((b) => model.build(b, variant)), {
          x: p.x,
          z: p.y,
          turn,
          scale: 1,
        });
        // What rests on the floor lets little light under it. Rubble and bones lie scattered.
        if (!mount && !["debris", "rubble", "bones"].includes(kind))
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
