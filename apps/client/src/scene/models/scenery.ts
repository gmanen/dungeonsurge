/**
 * What scenery is built from: parts collected by the material that draws
 * them, the palette of the dungeon, and the small things many models share.
 */
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import {
  ball,
  bend,
  boulder,
  box,
  boxUv,
  cone,
  hewn,
  join,
  paint,
  put,
  scatter,
  tube,
  type Placement,
  type Triple,
} from "../shapes.ts";
import { ROCK_TILES } from "../masonry.ts";

/** What a part is made of: which material draws it. */
export type Matter = "stone" | "wood" | "iron" | "plain" | "glow" | "web" | "stain" | "shine";

export type Scenery = Partial<Record<Matter, BufferGeometry>>;

const SCENERY_ATTRIBUTES = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["color", 3],
] as const;

/** How many scene units one tile of each surface covers. */
const UV_SCALE: Record<Matter, number> = {
  stone: ROCK_TILES,
  wood: 0.8,
  iron: 0.9,
  plain: 1,
  glow: 1,
  web: 1,
  stain: 1,
  shine: 1,
};

/** What is drawn with a surface of its own (surfaces.ts). */
const WORKED: ReadonlySet<Matter> = new Set(["stone", "wood", "iron"]);

/** Dirt and shadow gather at the foot of whatever stands on the floor. */
function grime(part: BufferGeometry): void {
  const position = part.getAttribute("position");
  const color = part.getAttribute("color");
  for (let i = 0; i < position.count; i++) {
    const k = 0.55 + 0.45 * Math.min(1, Math.max(0, position.getY(i) / 0.22));
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k);
  }
}

/** Its grain runs along the board, however the board is turned afterwards. */
export const grained = (geometry: BufferGeometry): BufferGeometry => {
  const mapped = boxUv(geometry, UV_SCALE.wood);
  mapped.userData.mapped = true;
  return mapped;
};

/** A board or a beam: its edges rubbed, a corner or two split off, grain along its longest side. */
export function board(x: number, y: number, z: number, salt: number): BufferGeometry {
  const least = Math.min(x, y, z);
  const hew = { round: Math.min(0.014, least * 0.3), rough: 0.004, chipped: 0.2, plain: true };
  if (x > y && x >= z) return put(grained(hewn(y, x, z, salt, hew)), { turn: [0, 0, Math.PI / 2] });
  if (z > y && z > x) return put(grained(hewn(x, z, y, salt, hew)), { turn: [Math.PI / 2, 0, 0] });
  return grained(hewn(x, y, z, salt, hew));
}

export class SceneryBuilder {
  private readonly parts: Partial<Record<Matter, BufferGeometry[]>> = {};

  add(matter: Matter, geometry: BufferGeometry, color: string, place: Placement = {}): this {
    // Textured in its own space, then put in place: planks follow their board.
    // Cobwebs and stains come with their own coordinates.
    const size = geometry.userData.box as Triple | undefined;
    const salt = (this.parts[matter]?.length ?? 0) * 7 + color.charCodeAt(1);
    let shape = geometry;
    if (size && matter === "stone") {
      const small = Math.max(...size) < 0.5;
      shape = hewn(...size, salt, {
        round: Math.min(0.035, Math.min(...size) * 0.2),
        plain: small,
      });
    } else if (size && matter === "wood") shape = board(...size, salt);
    const mapped =
      matter === "web" || matter === "stain" || shape.userData.mapped
        ? shape
        : boxUv(shape, UV_SCALE[matter]);
    const part = put(paint(mapped, new Color(color)), place);
    const parts = (this.parts[matter] ??= []);
    if (WORKED.has(matter)) {
      // Every piece is cut from another part of the stone or the tree.
      const uv = part.getAttribute("uv");
      const u = scatter(parts.length, 1, 821);
      const v = scatter(parts.length, 2, 822);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + u, uv.getY(i) + v);
      grime(part);
    }
    parts.push(part);
    return this;
  }

  build(): Scenery {
    const out: Scenery = {};
    for (const [matter, parts] of Object.entries(this.parts) as Array<[Matter, BufferGeometry[]]>)
      out[matter] = join(parts, SCENERY_ATTRIBUTES);
    return out;
  }
}

export interface Flame {
  at: readonly [number, number, number];
  size: number;
}

export interface PropModel {
  build(b: SceneryBuilder, variant: number): void;
  /** Where it burns. */
  flames?: readonly Flame[];
  /** Stands with its back against a wall where there is one. */
  wall?: boolean;
  /** Stands turned this far (radians) from facing the camera, to be seen from the side. */
  angled?: number;
  /**
   * Hangs on a wall of full height, its back this far behind the origin. Where
   * there is no such wall next to it, `standing` is what is there instead.
   */
  hung?: { back: number; standing: PropModel };
  /** How many variants it has (1 when they are all alike). */
  variants?: number;
  /** What it looks like once used (an open chest, dead ashes); the same when absent. */
  used?(b: SceneryBuilder): void;
}

export const STONE = "#a89c98";
export const PALE = "#c4b8b4";
/** Warm like most of the masonry's blocks: what breaks off a wall looks like the wall. */
export const WARM_STONE = "#b89a86";
export const DARK_STONE = "#7f7684";
export const OAK = "#a8693c";
export const DARK_OAK = "#6e4428";
export const PALE_WOOD = "#c08850";
export const IRON = "#4c4a58";
export const LIGHT_IRON = "#7a7888";
export const GOLD = "#e0aa38";
export const BONE = "#e2d8bd";
export const CLOTH = "#a02c34";

/** A fragment of a block, about a unit across: split faces, no two alike. `detail`: how finely it is made. */
export const chunk = (salt: number, flat = 0.62, detail = 3): BufferGeometry =>
  boulder(salt, flat, detail);

const RUBBLE = [WARM_STONE, STONE, WARM_STONE, "#a99aa2"] as const;

export const stones = (
  b: SceneryBuilder,
  n: number,
  reach: number,
  size: number,
  salt: number,
): void => {
  for (let i = 0; i < n; i++) {
    const a = scatter(i, salt, 1) * Math.PI * 2;
    const d = Math.sqrt(scatter(i, salt, 2)) * reach;
    // Mostly grit, a few big ones, the biggest near the middle.
    const s = size * (0.55 + scatter(i, salt, 3) ** 2 * 1.9) * (1.25 - d / (reach * 1.6));
    b.add("stone", chunk(salt + i, 0.62, s > 0.2 ? 3 : 1), RUBBLE[i % 4] as string, {
      at: [Math.cos(a) * d, s * 0.24 + Math.max(0, reach * 0.45 - d) * 0.45, Math.sin(a) * d],
      turn: [
        (scatter(i, salt, 6) - 0.5) * 0.9,
        scatter(i, salt, 7) * 6,
        (scatter(i, salt, 8) - 0.5) * 0.9,
      ],
      scale: s * 1.25,
    });
  }
};

/** A stain centred on `at`, reaching `u` and `v` from there, on a surface facing `normal`. */
export const stain = (
  b: SceneryBuilder,
  at: Triple,
  u: Triple,
  v: Triple,
  color: string,
  normal: Triple = [0, 1, 0],
): void => {
  const to = (s: number, t: number): Triple => [
    at[0] + u[0] * s + v[0] * t,
    at[1] + u[1] * s + v[1] * t,
    at[2] + u[2] * s + v[2] * t,
  ];
  b.add(
    "stain",
    sheet(
      [to(-1, -1), to(1, -1), to(1, 1), to(-1, -1), to(1, 1), to(-1, 1)],
      normal,
      [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
    ),
    color,
  );
};

const MOSSES = ["#4f5a34", "#5f6a3e", "#414c30"] as const;

/** Moss: a few stains over each other, thickest in the middle. */
export const moss = (
  b: SceneryBuilder,
  salt: number,
  at: Triple,
  size: number,
  on: "floor" | "wall" = "floor",
): void => {
  for (let i = 0; i < 5; i++) {
    const x = at[0] + (scatter(i, salt, 307) - 0.5) * size * 1.1;
    const y = (scatter(i, salt, 308) - 0.5) * size * 0.9;
    const a = scatter(i, salt, 311) * 6;
    const r = size * (0.35 + scatter(i, salt, 309) * 0.4);
    const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
    const lift = i * 0.002;
    const color = MOSSES[i % 3] as string;
    if (on === "floor")
      stain(b, [x, at[1] + lift, at[2] + y], [c, 0, s], [-s * 0.7, 0, c * 0.7], color);
    else
      stain(b, [x, at[1] + y, at[2] + lift], [c, s, 0], [-s * 0.8, c * 0.8, 0], color, [0, 0, 1]);
  }
};

export const candle = (b: SceneryBuilder, x: number, y: number, z: number, h: number): void => {
  b.add("plain", tube(0.035, 0.042, h, 8), "#f0e4c4", { at: [x, y + h / 2, z] });
  b.add("glow", cone(0.018, 0.075, 6), "#ffc14a", { at: [x, y + h + 0.045, z] });
};

export const book = (b: SceneryBuilder, color: string, place: Placement): void => {
  b.add("plain", box(0.05, 0.24, 0.17), color, place);
};

export const BOOKS = ["#8a3030", "#2f5a7a", "#3f6a44", "#8a6a2a", "#5a3a6a", "#a0583a"];

/** A long bone along y, thin in the shaft, knobbed at the ends. */
export const bone = (b: SceneryBuilder, length: number, place: Placement, thick = 0.02): void => {
  const shaft = tube(thick, thick, length, 6);
  b.add("plain", shaft, BONE, place);
  for (const end of [-1, 1])
    for (const side of [-1, 1])
      b.add(
        "plain",
        put(ball(thick * 1.45, 6), { at: [side * thick * 0.8, (end * length) / 2, 0] }),
        BONE,
        place,
      );
};

/** A skull looking along `turn` around the y axis (0: towards +z). */
export const skull = (b: SceneryBuilder, x: number, y: number, z: number, turn: number): void => {
  b.add(
    "plain",
    bend(ball(0.14, 11), (v) => {
      // Narrow at the jaw, long at the back.
      if (v.y < -0.02) v.x *= 0.72;
      if (v.z < 0) v.z *= 1.12;
    }),
    BONE,
    { at: [x, y, z], turn: [0.1, turn, 0] },
  );
  for (const s of [-1, 1])
    b.add("plain", ball(0.036, 7), "#231a1c", {
      at: [x + Math.sin(turn + s * 0.42) * 0.12, y, z + Math.cos(turn + s * 0.42) * 0.12],
    });
};

/** Flat triangles, three points each, facing `normal`. */
export function sheet(points: readonly Triple[], normal: Triple, uv?: readonly number[]) {
  const position: number[] = [];
  const across: number[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const [a, b, c] = [points[i], points[i + 1], points[i + 2]] as [Triple, Triple, Triple];
    const n = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(
      new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]),
    );
    // Whichever way the corners were given, the side the normal is on is the front.
    const order = n.dot(new Vector3(...normal)) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const k of order) {
      position.push(...(points[i + k] as Triple));
      across.push(uv?.[(i + k) * 2] ?? 0, uv?.[(i + k) * 2 + 1] ?? 0);
    }
  }
  const g = new BufferGeometry();
  const normals = points.flatMap(() => [...normal]);
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new Float32BufferAttribute(across, 2));
  return g;
}

/** A cobweb spun from the corner `at`, along `u` and along `v`. */
export const web = (b: SceneryBuilder, at: Triple, u: Triple, v: Triple): void => {
  const far = (d: Triple): Triple => [at[0] + d[0], at[1] + d[1], at[2] + d[2]];
  const both: Triple = [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
  b.add(
    "web",
    sheet(
      [at, far(u), far(both), at, far(both), far(v)],
      [0, 1, 0],
      [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
    ),
    "#ffffff",
  );
};
