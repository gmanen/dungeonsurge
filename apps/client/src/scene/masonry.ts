/**
 * Walls laid stone by stone. Every block is a real shape: it stands out of
 * the wall its own way, its rims are worn round and its corners chipped, so
 * it catches the light and throws shadow by itself. Courses run on along a
 * wall, and at its corners the blocks reach round in turn, as masons do.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Vector3,
} from "three";
import { scatter } from "./shapes.ts";

/** Triangles with positions, normals, texture coordinates and colours, collected one by one. */
export class Soup {
  /** Position, normal, texture coordinates, colour, share: this many numbers a point. */
  static readonly SIZE = 12;
  private data = new Float32Array(Soup.SIZE * 1024);
  private points = 0;

  /** `share` is how much of this surface shows where another lies under it (see `Laying.over`). */
  vertex(
    x: number,
    y: number,
    z: number,
    n: readonly number[],
    u: number,
    v: number,
    c: Color,
    share = 1,
  ) {
    const i = this.points++ * Soup.SIZE;
    if (i + Soup.SIZE > this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    const { data } = this;
    data[i] = x;
    data[i + 1] = y;
    data[i + 2] = z;
    data[i + 3] = n[0] as number;
    data[i + 4] = n[1] as number;
    data[i + 5] = n[2] as number;
    data[i + 6] = u;
    data[i + 7] = v;
    data[i + 8] = c.r;
    data[i + 9] = c.g;
    data[i + 10] = c.b;
    data[i + 11] = share;
  }

  /**
   * Points that are the same in every number become one that its triangles share: the picture is
   * the same, and the graphics card works each out once instead of once a triangle.
   */
  shape(): Shape {
    const { SIZE } = Soup;
    const data = this.data.slice(0, this.points * SIZE);
    const bits = new Uint32Array(data.buffer);
    const index = new Uint32Array(this.points);
    let slots = 16;
    while (slots < this.points * 2) slots *= 2;
    /** Which point is in a slot, plus one: 0 is an empty one. */
    const table = new Uint32Array(slots);
    let kept = 0;
    for (let i = 0; i < this.points; i++) {
      const from = i * SIZE;
      // Where it is and one way it faces tell nearly all apart.
      let hash = 0;
      for (let k = 0; k < 4; k++) {
        hash = Math.imul(hash ^ bits[from + k]!, 0x9e3779b1);
        hash ^= hash >>> 15;
      }
      let slot = hash & (slots - 1);
      for (; ; slot = (slot + 1) & (slots - 1)) {
        const there = table[slot]!;
        if (there === 0) {
          // What is kept never lies behind what is still to be read.
          bits.copyWithin(kept * SIZE, from, from + SIZE);
          index[i] = kept++;
          table[slot] = kept;
          break;
        }
        const at = (there - 1) * SIZE;
        let k = 0;
        while (k < SIZE && bits[at + k] === bits[from + k]) k++;
        if (k === SIZE) {
          index[i] = there - 1;
          break;
        }
      }
    }
    return { data: data.slice(0, kept * SIZE), index };
  }

  build(shared = false): BufferGeometry {
    return geometryOf(this.shape(), shared);
  }
}

/** Triangles as plain numbers, which can go from one thread to another. */
export interface Shape {
  /** `Soup.SIZE` numbers a point. */
  data: Float32Array<ArrayBuffer>;
  /** Three points a triangle. */
  index: Uint32Array<ArrayBuffer>;
}

/** `shared`: with how much of it shows where another surface lies under it. */
export function geometryOf({ data, index }: Shape, shared = false): BufferGeometry {
  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(index, 1));
  const buffer = new InterleavedBuffer(data, Soup.SIZE);
  g.setAttribute("position", new InterleavedBufferAttribute(buffer, 3, 0));
  g.setAttribute("normal", new InterleavedBufferAttribute(buffer, 3, 3));
  g.setAttribute("uv", new InterleavedBufferAttribute(buffer, 2, 6));
  g.setAttribute("color", new InterleavedBufferAttribute(buffer, 3, 8));
  if (shared) g.setAttribute("share", new InterleavedBufferAttribute(buffer, 1, 11));
  return g;
}

/** Texture tiles per scene unit on worked stone. */
export const ROCK_TILES = 0.42;
/** How deep the mortar lies behind the face of the wall. */
export const MORTAR = 0.075;
/** How wide the worn rim of a block is. */
const RIM = 0.085;

const tintOf = (tints: readonly Color[], roll: number): Color =>
  tints[Math.floor(roll * tints.length)] as Color;

/** The height at which course `i` begins; no two are quite the same. */
const courseAt = (i: number, high: number): number =>
  i <= 0 ? 0 : i * high + (scatter(i, 3, 601) - 0.5) * high * 0.42;

/** How long a block is, in heights of a course, and how much of that the joints move about. */
const LENGTH = 1.95;
const SHIFT = 0.5;
/** No block is shorter than this. */
const SHORT = 0.32;

interface Run {
  from: number;
  to: number;
  /** One block as high as two courses. */
  tall: boolean;
}

/**
 * The blocks of a course on a straight line of wall, from before `a` to past
 * `b`. The line alone decides: all faces along it find the same ones, and a
 * block runs on from one to the next. Now and then one takes up two courses.
 */
export function blocks(line: number, course: number, high: number, a: number, b: number): Run[] {
  const each = high * LENGTH;
  const joints = (c: number): number[] => {
    const out: number[] = [];
    const shift = (c % 2) * 0.5 + scatter(line, c, 591) * 0.3;
    for (let i = Math.floor(a / each) - 4; i <= Math.ceil(b / each) + 3; i++)
      out.push((i + shift + (scatter(i, line + c * 7.7, 592) - 0.5) * SHIFT) * each);
    return out;
  };
  const runs = (at: readonly number[]) =>
    at.slice(1).map((to, i) => ({ from: at[i] as number, to, tall: false }));
  const lower = course - (course % 2);
  const own = runs(joints(lower)).map((r) => ({
    ...r,
    tall: r.to - r.from < each * 0.95 && scatter(Math.round(r.from * 20), line, 593) < 0.3,
  }));
  if (course === lower) return own;
  // Beside a tall one from below, joints that would leave a sliver are gone.
  const tall = own.filter((r) => r.tall);
  const at = joints(course).filter((j) =>
    tall.every((r) => j < r.from - SHORT || j > r.to + SHORT),
  );
  for (const r of tall) at.push(r.from, r.to);
  return runs(at.sort((p, q) => p - q)).filter((r) => !tall.some((t) => t.from === r.from));
}

/** One end of a wall's face: the corner, and the way the next face looks from there. */
export interface FaceEnd {
  x: number;
  z: number;
  /** The normal of the face round the corner. */
  next: readonly [number, number];
  /** Up to this height a block may reach round it. */
  wraps: number;
}

export interface WallFace {
  a: FaceEnd;
  b: FaceEnd;
  normal: readonly [number, number];
  /** Where it begins and ends. */
  from: number;
  to: number;
  /** Whether it stands on the floor: then it has a footing. */
  grounded: boolean;
  /** The colour of the wall here, at a height. */
  tone(y: number, into: Color): Color;
  /** The height of a course of blocks. */
  course: number;
  /** The colours of the blocks, multiplied into its own. */
  tints: readonly Color[];
  salt: readonly [number, number];
}

/** A point on a patch of stone: `s` along it, `t` across it, `d` out of it. */
type Frame = (s: number, t: number, d: number, into: Vector3) => Vector3;

interface Patch {
  frame: Frame;
  s: readonly [number, number];
  t: readonly [number, number];
  /** How long it is along `s`, in scene units per unit of `s`. */
  long: number;
  proud: number;
  /** Whether each side has a rim: s low, s high, t low, t high. */
  rims: readonly [boolean, boolean, boolean, boolean];
  color(t: number): Color;
  salt: readonly [number, number, number];
  /** A piece has broken off its face. */
  broken?: boolean;
  /** Where along its block it begins, when the block began on another face, and how long that is. */
  start: number;
  whole: number;
}

const round = (e: number): number => {
  const k = Math.min(1, Math.max(0, e / RIM));
  return 1 - Math.sqrt(1 - (1 - k) * (1 - k));
};

/** One block's face: a grid of points, pressed in at its rims and corners. */
function lay(soup: Soup, p: Patch): void {
  const [s0, s1] = p.s;
  const [t0, t1] = p.t;
  const width = (s1 - s0) * p.long;
  const height = t1 - t0;
  if (width < 0.03 || height < 0.03) return;
  const lines = (size: number, low: boolean, high: boolean): number[] => {
    const rim = Math.min(RIM, size * 0.3);
    const out = low ? [0, 0.002, rim * 0.35, rim] : [0];
    const from = low ? rim : 0;
    const to = high ? size - rim : size;
    const n = Math.max(1, Math.round((to - from) / 0.13));
    for (let i = 1; i <= n; i++) out.push(from + ((to - from) * i) / n);
    if (high) out.push(size - rim * 0.35, size - 0.002, size);
    return out;
  };
  const across = lines(width, p.rims[0], p.rims[1]);
  const up = lines(height, p.rims[2], p.rims[3]);
  const [k0, k1, k2] = p.salt;
  const roll = (i: number) => scatter(k0 * 3.1 + i, k1 * 1.7 + k2 * 7.3, 611);
  // Corners knocked off, each by its own measure; one side of the face may be gone.
  const chips = [0, 1, 2, 3].map((i) => (roll(i) < 0.5 ? 0.09 + roll(i + 4) * 0.2 : 0));
  const breakAt = 0.25 + roll(9) * 0.5;
  const breakLeft = roll(10) < 0.5;

  const points: Vector3[] = [];
  const colors: Color[] = [];
  const nx = across.length;
  up.forEach((y, j) => {
    across.forEach((x, i) => {
      const left = p.rims[0] ? x : 9;
      const right = p.rims[1] ? width - x : 9;
      const below = p.rims[2] ? y : 9;
      const above = p.rims[3] ? height - y : 9;
      const edge = Math.min(left, right, below, above);
      let d = p.proud - round(edge) * 0.06;
      // Uneven, but still where a block round the corner meets it.
      const free = Math.min(1, Math.min(x, width - x) / 0.12);
      d += (scatter(k0 + i * 1.3, k1 + j * 2.1, k2 + 621) - 0.5) * 0.034 * free;
      const corner = [left + below, right + below, left + above, right + above];
      corner.forEach((c, n) => {
        const cut = chips[n] as number;
        if (c < cut) d -= (cut - c) * 0.6;
      });
      let raw = 0;
      if (p.broken) {
        const line =
          breakAt * p.whole + (scatter(j, k0, k1 + 631) - 0.5) * 0.14 + (y - height / 2) * 0.5;
        const past = breakLeft ? line - x - p.start : x + p.start - line;
        if (past > 0) {
          raw = Math.min(1, past / 0.05);
          d -= raw * (0.055 + scatter(i, j, k0 + 641) * 0.04 * free);
        }
      }
      const outer = (p.rims[0] && i === 0) || (p.rims[1] && i === nx - 1);
      const brim = (p.rims[2] && j === 0) || (p.rims[3] && j === up.length - 1);
      if (outer || brim) d = -MORTAR - 0.01;
      points.push(p.frame(s0 + x / p.long, t0 + y, d, new Vector3()));
      const shade = outer || brim ? 0.3 : 0.62 + 0.38 * Math.min(1, edge / (RIM * 0.6));
      colors.push(
        p
          .color(t0 + y)
          .clone()
          .multiplyScalar(shade * (1 - raw * 0.28)),
      );
    });
  });

  const normals = points.map(() => new Vector3());
  const e = new Vector3();
  const f = new Vector3();
  const quads: Array<[number, number, number, number]> = [];
  for (let j = 0; j + 1 < up.length; j++)
    for (let i = 0; i + 1 < nx; i++) {
      const q: [number, number, number, number] = [
        j * nx + i,
        j * nx + i + 1,
        (j + 1) * nx + i + 1,
        (j + 1) * nx + i,
      ];
      quads.push(q);
      e.subVectors(points[q[2]]!, points[q[0]]!);
      f.subVectors(points[q[3]]!, points[q[1]]!);
      e.cross(f).negate();
      for (const k of q) normals[k]!.add(e);
    }
  const facings = normals.map((n) => n.normalize().toArray());
  const shiftU = scatter(k0, k1, k2 + 651);
  const shiftV = scatter(k0, k1, k2 + 652);
  for (const [a, b, c, d] of quads)
    for (const k of [a, c, b, a, d, c]) {
      const at = points[k]!;
      soup.vertex(
        at.x,
        at.y,
        at.z,
        facings[k]!,
        ((across[k % nx] as number) + p.start) * ROCK_TILES + shiftU,
        (up[Math.floor(k / nx)] as number) * ROCK_TILES + shiftV,
        colors[k]!,
      );
    }
}

/** A step of `d` out of the wall at one of its ends, so that both faces there meet. */
function mitre(end: FaceEnd, n: readonly [number, number]): [number, number] {
  const x = n[0] + end.next[0];
  const z = n[1] + end.next[1];
  const k = 2 / (x * x + z * z);
  return [x * k, z * k];
}

/** The blocks of one face, its mortar and its coping. */
export function layWall(soup: Soup, face: WallFace): void {
  const { a, b, normal, from, to } = face;
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  const ma = mitre(a, normal);
  const mb = mitre(b, normal);
  const [k0, k1] = face.salt;
  const ground = (s: number, out: number): [number, number] => [
    a.x + ma[0] * out + (b.x + mb[0] * out - a.x - ma[0] * out) * s,
    a.z + ma[1] * out + (b.z + mb[1] * out - a.z - ma[1] * out) * s,
  ];
  const upright: Frame = (s, t, d, into) => {
    const [x, z] = ground(s, d);
    return into.set(x, t, z);
  };
  const n3 = [normal[0], 0, normal[1]];
  const tone = new Color();

  // Where it lies on its line of wall, and whether the wall goes straight on past an end.
  const [tx, tz] = [(b.x - a.x) / long, (b.z - a.z) / long];
  const begins = a.x * tx + a.z * tz;
  const off = a.x * normal[0] + a.z * normal[1];
  const line =
    Math.round(off * 8) + Math.round(normal[0] * 20) * 37 + Math.round(normal[1] * 20) * 91;
  const key = (end: FaceEnd) => [Math.round(end.x * 20), Math.round(end.z * 20)] as const;
  const straight = (end: FaceEnd) => end.next[0] * normal[0] + end.next[1] * normal[1] > 0.999;

  // The mortar behind it all.
  const q: Array<[number, number]> = [
    [0, from],
    [0, to],
    [1, to],
    [0, from],
    [1, to],
    [1, from],
  ];
  for (const [s, y] of q) {
    const [x, z] = ground(s, -MORTAR);
    soup.vertex(
      x,
      y,
      z,
      n3,
      s * long * ROCK_TILES + k0 * 0.3,
      y * ROCK_TILES,
      face.tone(y, tone).multiplyScalar(0.3),
    );
  }

  const coping = Math.min(0.17, (to - from) * 0.4);
  const top = to - coping;
  for (let course = 0; ; course++) {
    const y0 = Math.max(from, courseAt(course, face.course));
    let y1 = Math.min(top, courseAt(course + 1, face.course));
    if (y0 >= top - 0.02) break;
    if (top - y1 < 0.12) y1 = top;
    if (y1 <= from + 0.02) continue;
    const footing = face.grounded && course === 0;
    // The next course's height, for a block that takes up both.
    const y2 = Math.min(top, courseAt(course + 2, face.course));
    const higher = top - y2 < 0.12 ? top : y2;
    // Which blocks reach round the corners: both faces there find the same answer.
    const reaches = (end: FaceEnd, y: number) => {
      const [x, z] = key(end);
      return end.wraps >= y - 0.01 && (straight(end) || scatter(x, z, 660 + course) < 0.7);
    };
    for (const run of blocks(line, course, face.course, begins, begins + long)) {
      let [s0, s1] = [run.from - begins, run.to - begins];
      // At a corner of the wall no sliver is left over.
      if (!straight(a)) {
        if (s1 < SHORT) continue;
        if (s0 < SHORT) s0 = 0;
      }
      if (!straight(b)) {
        if (s0 > long - SHORT) continue;
        if (s1 > long - SHORT) s1 = long;
      }
      if (s1 <= 0.001 || s0 >= long - 0.001) continue;
      const high = run.tall ? higher : y1;
      const l = s0 <= 0.001 && reaches(a, high);
      const r = s1 >= long - 0.001 && reaches(b, high);
      // It belongs to the line, or to the corner that it reaches round.
      const id =
        l && !straight(a)
          ? key(a)
          : r && !straight(b)
            ? key(b)
            : ([Math.round(run.from * 20) + 0.31, line] as const);
      const roll = (salt: number) => scatter(id[0], id[1], salt + course * 17);
      const bends = (l && !straight(a)) || (r && !straight(b));
      const fate = roll(700);
      const tint = tintOf(face.tints, roll(701));
      const light = 0.68 + roll(702) * 0.46;
      // Now and then a block has come out and left its hole.
      const lost = !bends && !footing && !run.tall && s1 - s0 < 1.2 && fate < 0.05;
      const out = roll(704) < 0.12 ? 0.065 : (roll(703) - 0.42) * 0.085;
      const [begin, end_] = [Math.max(0, s0), Math.min(long, s1)];
      lay(soup, {
        frame: upright,
        s: [begin / long, end_ / long],
        t: [y0, high],
        long,
        proud: lost ? -MORTAR + 0.012 : (footing ? 0.05 : 0) + out,
        rims: [!l, !r, true, true],
        color: (y) =>
          face
            .tone(y, tone)
            .multiply(tint)
            .multiplyScalar(lost ? 0.38 : light),
        salt: [id[0], id[1], course],
        broken: !bends && fate > 0.8,
        start: r && !straight(b) ? begin - long : l && !straight(a) ? 0 : begin - s0,
        whole: s1 - s0,
      });
    }
    if (y1 >= top) break;
  }

  // The coping: flat stones laid along the edge, a little over it.
  for (const run of blocks(line, 40, 0.62, begins, begins + long)) {
    let [s0, s1] = [run.from - begins, run.to - begins];
    if (!straight(a) && s1 < SHORT) continue;
    if (!straight(b) && s0 > long - SHORT) continue;
    if (!straight(a) && s0 < SHORT) s0 = 0;
    if (!straight(b) && s1 > long - SHORT) s1 = long;
    if (s1 <= 0.001 || s0 >= long - 0.001) continue;
    const on = (end: FaceEnd) => straight(end) && end.wraps >= top - 0.001;
    const l = s0 <= 0.001 && on(a);
    const r = s1 >= long - 0.001 && on(b);
    const id = [Math.round(run.from * 20) + 0.57, line] as const;
    const roll = (salt: number) => scatter(id[0], id[1], salt);
    const tint = tintOf(face.tints, roll(711));
    const light = 0.9 + roll(712) * 0.25;
    const proud = 0.05 + roll(713) * 0.03;
    const color = (): Color => face.tone(to, tone).multiply(tint).multiplyScalar(light);
    const lift = (roll(714) - 0.5) * 0.05;
    const [begin, end_] = [Math.max(0, s0), Math.min(long, s1)];
    const shared = {
      s: [begin / long, end_ / long],
      long,
      color,
      start: begin - s0,
      whole: s1 - s0,
    } as const;
    lay(soup, {
      ...shared,
      frame: upright,
      t: [top + 0.004, to + lift],
      proud,
      rims: [!l, !r, true, false],
      salt: [id[0], id[1], 40],
    });
    // Its upper side runs back over the wall.
    lay(soup, {
      ...shared,
      frame: (along, t, d, into) => {
        const [x, z] = ground(along, proud - t);
        return into.set(x, to + lift + d, z);
      },
      t: [0, 0.27],
      proud: 0,
      rims: [!l, !r, false, true],
      salt: [id[0], id[1], 50],
    });
  }
}
