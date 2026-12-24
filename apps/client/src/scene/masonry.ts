/**
 * Walls laid stone by stone. Every block is a real shape: it stands out of
 * the wall its own way, its rims are worn round and its corners chipped, so
 * it catches the light and throws shadow by itself. Courses run on along a
 * wall, and at its corners the blocks reach round in turn, as masons do.
 */
import {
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
  private static readonly SIZE = 12;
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

  build(shared = false): BufferGeometry {
    const g = new BufferGeometry();
    const buffer = new InterleavedBuffer(this.data.slice(0, this.points * Soup.SIZE), Soup.SIZE);
    g.setAttribute("position", new InterleavedBufferAttribute(buffer, 3, 0));
    g.setAttribute("normal", new InterleavedBufferAttribute(buffer, 3, 3));
    g.setAttribute("uv", new InterleavedBufferAttribute(buffer, 2, 6));
    g.setAttribute("color", new InterleavedBufferAttribute(buffer, 3, 8));
    if (shared) g.setAttribute("share", new InterleavedBufferAttribute(buffer, 1, 11));
    return g;
  }
}

/** Texture tiles per scene unit on worked stone. */
export const ROCK_TILES = 0.42;
/** How deep the mortar lies behind the face of the wall. */
export const MORTAR = 0.075;
/** The height of a course of blocks, and how much courses differ. */
const COURSE = 0.48;
/** How wide the worn rim of a block is. */
const RIM = 0.05;

/** The colours of the blocks, multiplied into the biome's wall colour (sRGB). */
const TINTS = ["#ece0d4", "#e6dcd2", "#d8d0ca", "#e0d0c2", "#d0cac8"].map((c) => new Color(c));
export const tintOf = (roll: number): Color => TINTS[Math.floor(roll * TINTS.length)] as Color;

/** The height at which course `i` begins. */
const courseAt = (i: number): number =>
  i <= 0 ? 0 : i * COURSE + (scatter(i, 3, 601) - 0.5) * 0.12;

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
  /** It runs on past the high end of `s`: its texture is measured from there. */
  onward?: boolean;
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
  const chips = [0, 1, 2, 3].map((i) => (roll(i) < 0.35 ? 0.06 + roll(i + 4) * 0.13 : 0));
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
      let d = p.proud - round(edge) * 0.045;
      // Uneven, but still where a block round the corner meets it.
      const free = Math.min(1, Math.min(x, width - x) / 0.12);
      d += (scatter(k0 + i * 1.3, k1 + j * 2.1, k2 + 621) - 0.5) * 0.022 * free;
      const corner = [left + below, right + below, left + above, right + above];
      corner.forEach((c, n) => {
        const cut = chips[n] as number;
        if (c < cut) d -= (cut - c) * 0.6;
      });
      let raw = 0;
      if (p.broken) {
        const line =
          breakAt * width + (scatter(j, k0, k1 + 631) - 0.5) * 0.14 + (y - height / 2) * 0.5;
        const past = breakLeft ? line - x : x - line;
        if (past > 0 && free >= 1) {
          raw = Math.min(1, past / 0.05);
          d -= raw * (0.05 + scatter(i, j, k0 + 641) * 0.04);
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
        ((across[k % nx] as number) - (p.onward ? width : 0)) * ROCK_TILES + shiftU,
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
    const y0 = Math.max(from, courseAt(course));
    let y1 = Math.min(top, courseAt(course + 1));
    if (y0 >= top - 0.02) break;
    if (top - y1 < 0.12) y1 = top;
    if (y1 <= from + 0.02) continue;
    const footing = face.grounded && course === 0;
    // Which blocks reach round the corners: both faces there find the same answer.
    const key = (end: FaceEnd) => [Math.round(end.x * 20), Math.round(end.z * 20)] as const;
    const wraps = (end: FaceEnd) => {
      const [x, z] = key(end);
      return end.wraps >= y1 - 0.01 && scatter(x, z, 660 + course) < 0.7;
    };
    const wa = wraps(a);
    const wb = wraps(b);
    const cut = 0.32 + scatter(k0, k1, 670 + course) * 0.36;
    const split = (wa && wb) || scatter(k0, k1, 680 + course) < 0.42;
    const pieces: Array<{
      s: [number, number];
      id: readonly [number, number];
      l: boolean;
      r: boolean;
    }> = split
      ? [
          { s: [0, cut], id: wa ? key(a) : [k0 + 0.31, k1], l: wa, r: false },
          { s: [cut, 1], id: wb ? key(b) : [k0 + 0.67, k1], l: false, r: wb },
        ]
      : [{ s: [0, 1], id: wa ? key(a) : wb ? key(b) : [k0, k1], l: wa, r: wb }];
    for (const piece of pieces) {
      const roll = (salt: number) => scatter(piece.id[0], piece.id[1], salt + course * 17);
      const whole = !piece.l && !piece.r;
      const fate = roll(700);
      const tint = tintOf(roll(701));
      const light = 0.8 + roll(702) * 0.28;
      // Now and then a block has come out and left its hole.
      const lost = whole && !footing && fate < 0.045;
      lay(soup, {
        frame: upright,
        s: piece.s,
        t: [y0, y1],
        long,
        proud: lost ? -MORTAR + 0.012 : (footing ? 0.05 : 0) + (roll(703) - 0.4) * 0.05,
        rims: [!piece.l, !piece.r, true, true],
        color: (y) =>
          face
            .tone(y, tone)
            .multiply(tint)
            .multiplyScalar(lost ? 0.38 : light),
        salt: [piece.id[0], piece.id[1], course],
        broken: whole && fate > 0.88,
        onward: piece.r,
      });
    }
    if (y1 >= top) break;
  }

  // The coping: flat stones laid along the edge, a little over it.
  const cut = 0.35 + scatter(k0, k1, 690) * 0.3;
  for (const [i, s] of [[0, cut] as const, [cut, 1] as const].entries()) {
    const roll = (salt: number) => scatter(k0 + i * 0.5, k1, salt);
    const tint = tintOf(roll(711));
    const light = 0.9 + roll(712) * 0.25;
    const proud = 0.05 + roll(713) * 0.03;
    const color = (): Color => face.tone(to, tone).multiply(tint).multiplyScalar(light);
    const lift = (roll(714) - 0.5) * 0.03;
    const shared = { s, long, color, broken: false } as const;
    lay(soup, {
      ...shared,
      frame: upright,
      t: [top + 0.004, to + lift],
      proud,
      rims: [true, true, true, false],
      salt: [k0, k1, 40 + i],
    });
    // Its upper side runs back over the wall.
    lay(soup, {
      ...shared,
      frame: (along, t, d, into) => {
        const [x, z] = ground(along, proud - t);
        return into.set(x, to + lift + d - proud * 0, z);
      },
      t: [0, 0.27],
      proud: 0,
      rims: [true, true, false, true],
      salt: [k0, k1, 50 + i],
    });
  }
}
