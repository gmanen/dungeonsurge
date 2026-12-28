/**
 * What scenery is built from: parts collected by the material that draws
 * them, the palette of the dungeon, and the small things many models share.
 */
import { BufferGeometry, Color, Euler, Float32BufferAttribute, Quaternion, Vector3 } from "three";
import {
  ball,
  boulder,
  box,
  boxUv,
  cone,
  hewn,
  join,
  paint,
  lumps,
  put,
  scatter,
  sculpt,
  tube,
  turned,
  type Placement,
  type Triple,
} from "../shapes.ts";
import { ROCK_TILES } from "../masonry.ts";
import { wornParts } from "./worn.ts";

/** What a part is made of: which material draws it. */
/** "hung" is cloth on a pole at a banner's height, which stirs (life.ts). */
export type Matter =
  | "stone"
  | "wood"
  | "iron"
  | "cloth"
  | "hung"
  | "leather"
  | "plain"
  | "glow"
  | "web"
  | "stain"
  | "shade";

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
  cloth: 1.5,
  hung: 1.5,
  leather: 4.4,
  plain: 1,
  glow: 1,
  web: 1,
  stain: 1,
  shade: 1,
};

/** What is drawn with a surface of its own (surfaces.ts). */
const WORKED: ReadonlySet<Matter> = new Set(["stone", "wood", "iron", "cloth", "hung"]);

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
      matter === "web" || matter === "stain" || matter === "shade" || shape.userData.mapped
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

  /** A prop shaped in Blender, as it is: coloured, textured and shaded already. */
  worn(name: string, place: Placement = {}): this {
    for (const [matter, geometry] of wornParts(name))
      (this.parts[matter] ??= []).push(put(geometry.clone(), place));
    return this;
  }

  /** Whether nothing was added, not even by a shaped prop: its file may not have come. */
  get empty(): boolean {
    return Object.values(this.parts).every((parts) => parts.length === 0);
  }

  build(): Scenery {
    const out: Scenery = {};
    for (const [matter, parts] of Object.entries(this.parts) as Array<[Matter, BufferGeometry[]]>)
      out[matter] = join(parts, SCENERY_ATTRIBUTES);
    return out;
  }
}

/** What a light looks like when it is no plain flame: red embers, or pale caps that glow in the dark. */
export type Hue = "embers" | "pale";

export interface Flame {
  at: readonly [number, number, number];
  size: number;
  /** Behind glass: the model shows it burn, the scene adds only its light. */
  covered?: boolean;
  hue?: Hue;
  /** How far its light reaches, in hexes, where its size does not tell; 0 on a wall: a flame that lights nothing. */
  reach?: number;
  /**
   * A small lamp on a wall that faces this way (x, z, in the scene): it lights stone and things
   * before it, but no figures, and throws no shadows. There can be many at hardly any cost.
   */
  onWall?: readonly [number, number];
}

export interface PropModel {
  build(b: SceneryBuilder, variant: number): void;
  /** Where it burns. */
  flames?: readonly Flame[];
  /** Daylight falls on it, through a hole this wide (its radius). */
  daylight?: number;
  /** Stands with its back against a wall where there is one. */
  wall?: boolean;
  /** Stands turned this far (radians) from facing the camera, to be seen from the side. */
  angled?: number;
  /**
   * Hangs on a wall of full height, its back this far behind the origin. Where
   * there is no such wall next to it, `standing` is what is there instead.
   */
  hung?: { back: number; standing: PropModel };
  /** What stands in the line of the wall before a recess, facing out of it. */
  front?: PropModel;
  /** One sits on it: next to a table it is drawn up to it and faces it. */
  seat?: boolean;
  /** What it has besides where no seat stands on a hex next to it. */
  alone?: PropModel;
  /** What fills the gap to another one next to it, and to a wall of full height. */
  joined?: PropModel;
  /** What it is instead where open floor lies beside it: it runs down that way, to +z. */
  downhill?: PropModel;
  /** How many variants it has (1 when they are all alike). */
  variants?: number;
  /**
   * It stands in a way through a wall, in the line of that wall and facing out of it: all of it, with its frame, as high
   * as the wall (`high`).
   */
  doorway?(b: SceneryBuilder, high: number): void;
  /** The wall beside it goes on over it, as if there were no way (`layShut`); what it builds comes on top. */
  walled?: boolean;
  /** Lies in the floor, or level with it: no shade gathers under it. */
  flat?: boolean;
  /** What it looks like once used (an open chest, dead ashes); the same when absent. */
  used?(b: SceneryBuilder): void;
}

export const STONE = "#a0968c";
export const PALE = "#b0a699";
/** Warm like most of the masonry's blocks: what breaks off a wall looks like the wall. */
export const WARM_STONE = "#ab9785";
export const DARK_STONE = "#78716a";
export const OAK = "#a8693c";
export const DARK_OAK = "#6e4428";
export const PALE_WOOD = "#c08850";
export const IRON = "#4a4748";
export const LIGHT_IRON = "#7a7674";
export const GOLD = "#e0aa38";
export const BONE = "#a3957a";
export const CLOTH = "#a02c34";

/** Stands in for shapes while a model only says what it is made of (`needs.ts`). */
const NOTHING = new BufferGeometry();
let noting = false;

/** Does something with models of which nothing is to be seen: their stones, which take long, are not made. */
export function onlyNoting(act: () => void): void {
  noting = true;
  try {
    act();
  } finally {
    noting = false;
  }
}

/** A fragment of a block, about a unit across: split faces, no two alike. `detail`: how finely it is made. */
export const chunk = (salt: number, flat = 0.62, detail = 3): BufferGeometry =>
  noting ? NOTHING : boulder(salt, flat, detail);

const RUBBLE = ["#7d6f62", "#746b63", "#85766a", "#6c645d"] as const;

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
  matter: "stain" | "shade" = "stain",
): void => {
  const to = (s: number, t: number): Triple => [
    at[0] + u[0] * s + v[0] * t,
    at[1] + u[1] * s + v[1] * t,
    at[2] + u[2] * s + v[2] * t,
  ];
  b.add(
    matter,
    sheet(
      [to(-1, -1), to(1, -1), to(1, 1), to(-1, -1), to(1, 1), to(-1, 1)],
      normal,
      [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
    ),
    color,
  );
};

const MOSSES = ["#4a4a34", "#54523a", "#40422f"] as const;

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

/** A candle burnt down some way, its wax run over the side. */
export const candle = (b: SceneryBuilder, x: number, y: number, z: number, h: number): void => {
  b.add(
    "plain",
    sculpt(tube(0.033, 0.036, h, 14), (v) => {
      const a = Math.atan2(v.z, v.x);
      const drip = Math.max(0, Math.sin(a * 3 + x * 40)) ** 2;
      const k = 1 + drip * 0.3;
      if (Math.hypot(v.x, v.z) > 0.01) {
        v.x *= k;
        v.z *= k;
        if (v.y > 0) v.y -= drip * 0.012;
      }
      return v.y > 0 ? 1 : 0.8;
    }),
    "#f0e4c4",
    { at: [x, y + h / 2, z] },
  );
  b.add("plain", tube(0.046, 0.058, 0.012, 12), "#e4d6b2", { at: [x, y + 0.006, z] });
  b.add("plain", tube(0.004, 0.004, 0.025, 4), "#241a18", { at: [x, y + h + 0.01, z] });
  b.add("glow", cone(0.016, 0.075, 8), "#ffc14a", { at: [x, y + h + 0.052, z] });
};

/** How many books there are to choose from, each bound and worn in its own way. */
export const BOOKS = 6;

/** A book standing up on the origin of `place`, its spine towards +z. */
export const book = (b: SceneryBuilder, which: number, place: Placement): void =>
  void b.worn(`book-${which % BOOKS}`, place);

/** A long bone along y: thin in the shaft, two knuckles at each end. */
export const bone = (b: SceneryBuilder, length: number, place: Placement, thick = 0.02): void => {
  const n = 8;
  const profile = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const t = (i / n) * 2 - 1;
    return [thick * (0.78 + 0.62 * t ** 4), (t * length) / 2];
  });
  b.add(
    "plain",
    sculpt(turned(profile, 9), (v) => {
      v.x += Math.sin((v.y / length) * 3.1) * thick * 0.5;
      return 0.78 + lumps(v.x * 40, v.y * 40, v.z * 40) * 0.22;
    }),
    BONE,
    place,
  );
  for (const end of [-1, 1])
    for (const side of [-1, 1])
      b.add(
        "plain",
        put(ball(thick * 1.4, 9), {
          at: [side * thick * 0.95 + end * thick * 0.5, end * (length / 2 + thick * 0.3), 0],
          scale: [1, 0.9, 1.15],
        }),
        BONE,
        place,
      );
};

/** A skull looking along `turn` around the y axis (0: towards +z); `y` is where its middle is. */
export const skull = (b: SceneryBuilder, x: number, y: number, z: number, turn: number): void =>
  void b.worn("skull", { at: [x, y - 0.11, z], turn: [0.06, turn, 0.05] });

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
    "#a8a29a",
  );
};

/**
 * A great web, spun thread by thread: spokes out from a middle, and rounds that
 * sag between them. It gives off a little of `color`, or one would not see it
 * in the dark. `u` and `v` reach from its middle to its sides.
 */
export const orb = (
  b: SceneryBuilder,
  at: Triple,
  u: Triple,
  v: Triple,
  color = "#5a5650",
  salt = 0,
): void => {
  const spokes = 11;
  const point = (i: number, r: number): Triple => {
    const n = i % spokes;
    const a = ((n + (scatter(n, 941 + salt) - 0.5) * 0.5) / spokes) * Math.PI * 2;
    const k = r * (0.88 + scatter(n, 942 + salt) * 0.24);
    const [c, s] = [Math.cos(a) * k, Math.sin(a) * k];
    return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s];
  };
  const thread = (from: Triple, to: Triple, thick: number): void => {
    const d = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const turn = new Euler().setFromQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()),
    );
    b.add("glow", tube(thick, thick, d.length(), 3), color, {
      at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
      turn: [turn.x, turn.y, turn.z],
    });
  };
  for (let i = 0; i < spokes; i++) thread(point(i, 0.03), point(i, 1), 0.0065);
  for (let round = 1; round <= 7; round++)
    for (let i = 0; i < spokes; i++) {
      // Torn here and there.
      if (scatter(i, round, 943 + salt) < 0.1) continue;
      const [from, to] = [point(i, round / 7.6), point(i + 1, round / 7.6)];
      const sag: Triple = [
        (from[0] + to[0]) / 2 + (at[0] - (from[0] + to[0]) / 2) * 0.09,
        (from[1] + to[1]) / 2 + (at[1] - (from[1] + to[1]) / 2) * 0.09,
        (from[2] + to[2]) / 2 + (at[2] - (from[2] + to[2]) / 2) * 0.09,
      ];
      thread(from, sag, 0.0045);
      thread(sag, to, 0.0045);
    }
};
