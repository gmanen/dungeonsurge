/**
 * The dungeon as a place: floors of flagstones, walls of blocks, furniture
 * and dressing, from a set of floor hexes and the rock around them. Built
 * once. Walls between the camera and a floor are cut low, so that no room
 * hides behind its own wall.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";
import { AWAY } from "./iso.ts";
import {
  FLOOR_DRESSING,
  PROP_MODELS,
  SceneryBuilder,
  UNKNOWN_PROP,
  WALL_DRESSING,
  type Flame,
  type Matter,
  type PropModel,
  type Scenery,
} from "./models/props.ts";
import type { FogField } from "./shade.ts";
import { scatter } from "./shapes.ts";
import { flagstones, planks, roughStone, wallStones } from "./textures.ts";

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
  matter: Record<Matter, Material>;
}

/** The surfaces are painted once for the whole page: it takes a moment. */
export function placeMaterials(fog: FogField): PlaceMaterials {
  const rough = roughStone();
  const bumps = new Vector2(0.8, 0.8);
  const lambert = (maps: {
    map?: ReturnType<typeof roughStone>["map"];
    normalMap?: ReturnType<typeof roughStone>["map"];
  }) => fog.patch(new MeshLambertMaterial({ vertexColors: true, normalScale: bumps, ...maps }));
  return {
    floor: lambert(flagstones()),
    wall: lambert(wallStones()),
    matter: {
      stone: lambert(rough),
      wood: lambert(planks()),
      plain: fog.patch(new MeshLambertMaterial({ vertexColors: true })),
      glow: fog.patch(new MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    },
  };
}

/** Triangles with positions, normals, texture coordinates and colours, collected one by one. */
class Soup {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  vertex(x: number, y: number, z: number, n: readonly number[], u: number, v: number, c: Color) {
    this.position.push(x, y, z);
    this.normal.push(n[0] as number, n[1] as number, n[2] as number);
    this.uv.push(u, v);
    this.color.push(c.r, c.g, c.b);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const set = (name: string, data: number[], size: number) =>
      g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    set("position", this.position, 3);
    set("normal", this.normal, 3);
    set("uv", this.uv, 2);
    set("color", this.color, 3);
    return g;
  }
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
    sceneryCache.set(key, s);
  }
  return s;
}

interface Stand {
  x: number;
  z: number;
  turn: number;
  scale: number;
}

/** One instanced mesh per material for every distinct model. */
function instances(
  stands: ReadonlyMap<string, { scenery: Scenery; at: Stand[] }>,
  materials: PlaceMaterials,
): Group {
  const group = new Group();
  const m = new Matrix4();
  for (const { scenery, at } of stands.values()) {
    for (const [matter, geometry] of Object.entries(scenery) as Array<[Matter, BufferGeometry]>) {
      const mesh = new InstancedMesh(geometry, materials.matter[matter], at.length);
      at.forEach((s, i) => {
        m.compose(
          new Vector3(s.x, 0, s.z),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.turn),
          new Vector3(s.scale, s.scale, s.scale),
        );
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = matter !== "glow";
      mesh.receiveShadow = matter !== "glow";
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}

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
    // Broken tops: no two blocks of a cut wall are quite as high.
    low.set(
      key,
      isLowWall(h, isFloor)
        ? LOW_WALL * (0.75 + scatter(h.q, h.r, 3) * 0.6)
        : WALL_HEIGHT + (scatter(h.q, h.r, 4) - 0.5) * 0.22,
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
    // Darker where the floor meets a wall: soot and shadow gather there.
    const shade = (i: number): Color => {
      const a = ACROSS[(i + 5) % 6] as Hex;
      const b = ACROSS[i % 6] as Hex;
      const walls = [a, b].filter((d) => !isFloor({ q: h.q + d.q, r: h.r + d.r })).length;
      return dark.copy(tone).multiplyScalar(walls > 0 ? 0.6 : 1);
    };
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corner(p, i);
      const [bx, bz] = corner(p, i + 1);
      soup.vertex(p.x, 0, p.y, UP, p.x * 0.22, -p.y * 0.22, tone);
      soup.vertex(bx, 0, bz, UP, bx * 0.22, -bz * 0.22, shade(i + 1));
      soup.vertex(ax, 0, az, UP, ax * 0.22, -az * 0.22, shade(i));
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
      const [ax, az] = corner(p, i);
      const [bx, bz] = corner(p, i + 1);
      const mx = (ax + bx) / 2 - p.x;
      const mz = (az + bz) / 2 - p.y;
      const l = Math.hypot(mx, mz);
      const n = [mx / l, 0, mz / l];
      // Texture coordinates run on along the wall, whichever way it turns.
      const along = (x: number, z: number) => (x * -n[2]! + z * n[0]!) * 0.31 + i * 0.37;
      const face = (y0: number, y1: number, c0: Color, c1: Color) => {
        const q: Array<[number, number, number, Color]> = [
          [ax, y0, az, c0],
          [ax, y1, az, c1],
          [bx, y1, bz, c1],
          [ax, y0, az, c0],
          [bx, y1, bz, c1],
          [bx, y0, bz, c0],
        ];
        for (const [x, y, z, c] of q) wall.vertex(x, y, z, n, along(x, z), y * 0.31, c);
      };
      dark.copy(tone).multiplyScalar(0.55);
      const foot = Math.min(height, beside + 0.35);
      face(beside, foot, dark, tone);
      if (height > foot) face(foot, height, tone, tone);
      // A course of stones along the foot of a wall and a coping along its top.
      const out = (x: number, z: number, by: number): [number, number] => [
        x + n[0]! * by,
        z + n[2]! * by,
      ];
      const ledge = (y0: number, y1: number, by: number, c: Color) => {
        const [aox, aoz] = out(ax, az, by);
        const [box_, boz] = out(bx, bz, by);
        const front: Array<[number, number, number]> = [
          [aox, y0, aoz],
          [aox, y1, aoz],
          [box_, y1, boz],
          [aox, y0, aoz],
          [box_, y1, boz],
          [box_, y0, boz],
        ];
        for (const [x, y, z] of front) top.vertex(x, y, z, n, along(x, z) * 2, y * 0.6, c);
        const lid: Array<[number, number]> = [
          [aox, aoz],
          [ax, az],
          [bx, bz],
          [aox, aoz],
          [bx, bz],
          [box_, boz],
        ];
        for (const [x, z] of lid) top.vertex(x, y1, z, UP, x * 0.6, z * 0.6, c);
      };
      if (beside === 0) ledge(0, 0.14, 0.09, tone);
      ledge(height - 0.12, height, 0.06, tone);
    }
    tone.multiplyScalar(height > 1 ? 0.5 : 0.92);
    hexagon(top, p, height, 1, tone, 0.6);
  }

  for (const s of soups.values()) {
    for (const [soup, material] of [
      [s.floor, materials.floor],
      [s.wall, materials.wall],
      [s.top, materials.matter.stone],
    ] as const) {
      const geometry = soup.build();
      if (geometry.getAttribute("position").count === 0) continue;
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.castShadow = soup !== s.floor;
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

  /** Stands a wall that faces a floor, seen by the camera: for things hung on walls. */
  const dressed: Stands = new Map();
  for (const [key, height] of low) {
    if (height < 2) continue;
    const h = hexFromKey(key);
    if (scatter(h.q, h.r, 21) > 0.2) continue;
    const p = hexToPixel(h, 1);
    for (let i = 0; i < 6; i++) {
      const d = ACROSS[i] as Hex;
      if (!isFloor({ q: h.q + d.q, r: h.r + d.r })) continue;
      const a = (Math.PI / 3) * i;
      const n = { x: Math.cos(a), y: Math.sin(a) };
      if (n.x * AWAY.x + n.y * AWAY.y > -0.4) continue;
      const pick = Math.floor(scatter(h.q, h.r, 22) * WALL_DRESSING.length);
      const reach = Math.sqrt(3) / 2;
      stand(dressed, `wall-${pick}`, (b) => WALL_DRESSING[pick]?.build(b, 0), {
        x: p.x + n.x * reach,
        z: p.y + n.y * reach,
        turn: Math.PI / 2 - a,
        scale: 1,
      });
      break;
    }
  }
  for (const key of floor) {
    const h = hexFromKey(key);
    if (scatter(h.q, h.r, 23) > 0.17) continue;
    const pick = Math.floor(scatter(h.q, h.r, 24) * FLOOR_DRESSING.length);
    // Drains and bones are rarer than pebbles.
    if (pick > 2 && scatter(h.q, h.r, 25) > 0.35) continue;
    const p = hexToPixel(h, 1);
    stand(dressed, `floor-${pick}`, (b) => FLOOR_DRESSING[pick]?.build(b, 0), {
      x: p.x + (scatter(h.q, h.r, 26) - 0.5) * 0.7,
      z: p.y + (scatter(h.q, h.r, 27) - 0.5) * 0.7,
      turn: scatter(h.q, h.r, 28) * 6.28,
      scale: 0.85 + scatter(h.q, h.r, 29) * 0.3,
    });
  }
  group.add(instances(dressed, materials));

  // --- props ---------------------------------------------------------------------

  /** Which way a prop faces: away from a wall next to it, or towards the camera more or less. */
  function facing(model: PropModel, h: Hex): number {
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
  let flames: Array<{ hex: Hex; flame: Flame; at: [number, number, number] }> = [];

  function clearFurniture(): void {
    furniture.removeFromParent();
    for (const child of furniture.children) (child as InstancedMesh).dispose();
  }

  return {
    group,
    get flames() {
      return flames;
    },
    setProps(props) {
      clearFurniture();
      flames = [];
      const stands: Stands = new Map();
      for (const prop of props) {
        const model = PROP_MODELS[prop.model] ?? UNKNOWN_PROP;
        const { hex } = prop;
        const p = hexToPixel(hex, 1);
        const variant = Math.floor(scatter(hex.q, hex.r, 32) * (model.variants ?? 1));
        const turn = facing(model, hex);
        const used = prop.used && model.used ? model.used : null;
        stand(
          stands,
          `${prop.model}-${used ? "used" : variant}`,
          used ?? ((b) => model.build(b, variant)),
          { x: p.x, z: p.y, turn, scale: 1 },
        );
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
      furniture = instances(stands, materials);
      group.add(furniture);
    },
    dispose() {
      clearFurniture();
      group.removeFromParent();
      group.traverse((o) => {
        // Models are shared between places; the floors and walls are this one's own.
        if (o instanceof InstancedMesh) o.dispose();
        else if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
      });
    },
  };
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
