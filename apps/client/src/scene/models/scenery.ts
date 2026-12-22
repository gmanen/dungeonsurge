/**
 * What scenery is built from: parts collected by the material that draws
 * them, the palette of the dungeon, and the small things many models share.
 */
import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import {
  ball,
  bend,
  box,
  boxUv,
  cone,
  join,
  limb,
  paint,
  put,
  rock,
  scatter,
  tube,
  type Placement,
  type Triple,
} from "../shapes.ts";

/** What a part is made of: which material draws it. */
export type Matter = "stone" | "wood" | "plain" | "glow" | "web";

export type Scenery = Partial<Record<Matter, BufferGeometry>>;

const SCENERY_ATTRIBUTES = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["color", 3],
] as const;

/** How many scene units one tile of each surface covers. */
const UV_SCALE: Record<Matter, number> = { stone: 0.6, wood: 0.9, plain: 1, glow: 1, web: 1 };

export class SceneryBuilder {
  private readonly parts: Partial<Record<Matter, BufferGeometry[]>> = {};

  add(matter: Matter, geometry: BufferGeometry, color: string, place: Placement = {}): this {
    // Textured in its own space, then put in place: planks follow their board.
    // Cobwebs come with their own coordinates.
    const mapped = matter === "web" ? geometry : boxUv(geometry, UV_SCALE[matter]);
    const part = put(paint(mapped, new Color(color)), place);
    (this.parts[matter] ??= []).push(part);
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
export const DARK_STONE = "#7f7684";
export const OAK = "#a8693c";
export const DARK_OAK = "#6e4428";
export const PALE_WOOD = "#c08850";
export const IRON = "#4c4a58";
export const LIGHT_IRON = "#7a7888";
export const GOLD = "#e0aa38";
export const BONE = "#e2d8bd";
export const CLOTH = "#a02c34";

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
    const s = size * (0.45 + scatter(i, salt, 3) * 0.75) * (1.25 - d / (reach * 1.6));
    const cut = scatter(i, salt, 4) < 0.6;
    b.add("stone", cut ? box(1.4, 1, 1.1) : rock(0.8), scatter(i, salt, 5) < 0.4 ? PALE : STONE, {
      at: [Math.cos(a) * d, s * 0.42 + Math.max(0, reach * 0.45 - d) * 0.45, Math.sin(a) * d],
      turn: [scatter(i, salt, 6) * 0.9, scatter(i, salt, 7) * 6, scatter(i, salt, 8) * 0.9],
      scale: s,
    });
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

export const bone = (b: SceneryBuilder, length: number, place: Placement): void => {
  b.add("plain", put(limb(0.022, 0.022, length, 6), { at: [0, length / 2, 0] }), BONE, place);
  for (const end of [-1, 1])
    b.add("plain", put(ball(0.04, 6), { at: [0, (end * length) / 2, 0] }), BONE, place);
};

/** A skull looking along `turn` around the y axis (0: towards +z). */
export const skull = (b: SceneryBuilder, x: number, y: number, z: number, turn: number): void => {
  b.add(
    "plain",
    bend(ball(0.14, 11), (v) => {
      if (v.y < -0.02) v.x *= 0.75;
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
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(points.flat(), 3));
  g.setAttribute(
    "normal",
    new Float32BufferAttribute(
      points.flatMap(() => [...normal]),
      3,
    ),
  );
  g.setAttribute("uv", new Float32BufferAttribute(uv ?? points.flatMap(() => [0, 0]), 2));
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
