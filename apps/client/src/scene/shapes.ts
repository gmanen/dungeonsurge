/** Small helpers over three.js geometries: the pieces models are put together from. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export type Triple = readonly [number, number, number];

export interface Placement {
  at?: Triple;
  /** Euler angles, XYZ. */
  turn?: Triple;
  scale?: number | Triple;
}

/** Moves, turns and scales a geometry in place. */
export function put(geometry: BufferGeometry, p: Placement): BufferGeometry {
  delete geometry.userData.box;
  const s = p.scale ?? 1;
  const scale = typeof s === "number" ? new Vector3(s, s, s) : new Vector3(...s);
  return geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3(...(p.at ?? [0, 0, 0])),
      new Quaternion().setFromEuler(new Euler(...(p.turn ?? [0, 0, 0]))),
      scale,
    ),
  );
}

export const ball = (r: number, detail = 12): BufferGeometry =>
  new SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.7)));
/** A plain box. Where it is stone or wood, `SceneryBuilder` makes a hewn block or a board of it. */
export const box = (x: number, y: number, z: number): BufferGeometry => {
  const geometry = new BoxGeometry(x, y, z);
  geometry.userData.box = [x, y, z];
  return geometry;
};
export const cone = (r: number, h: number, sides = 8): BufferGeometry =>
  new ConeGeometry(r, h, sides);
export const tube = (top: number, bottom: number, h: number, sides = 10): BufferGeometry =>
  new CylinderGeometry(top, bottom, h, sides);
export const ring = (r: number, thick: number, sides = 16, arc = Math.PI * 2): BufferGeometry =>
  new TorusGeometry(r, thick, 6, sides, arc);
/** A cut stone: flat faces, no smoothing over their edges. */
export const gem = (r: number): BufferGeometry => {
  const cut = new IcosahedronGeometry(r, 1);
  cut.computeVertexNormals();
  return cut;
};
export const rock = (r: number, detail = 0): BufferGeometry => new IcosahedronGeometry(r, detail);

/** A profile of [radius, height] points turned around the y axis. */
export const turned = (
  profile: ReadonlyArray<readonly [number, number]>,
  sides = 12,
  /** Leaves this angle open on either side of +z (a coat). */
  open = 0,
) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    sides,
    open,
    Math.PI * 2 - open * 2,
  );

/** A limb hanging from the origin: rounded at both ends, `r1` wide at the top, `r2` at the bottom. */
export function limb(r1: number, r2: number, length: number, sides = 9): BufferGeometry {
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= 3; i++) {
    const a = (Math.PI / 2) * (i / 3);
    points.push([r2 * Math.sin(a), -length - r2 * Math.cos(a)]);
  }
  for (let i = 0; i <= 3; i++) {
    const a = (Math.PI / 2) * (i / 3);
    points.push([r1 * Math.cos(a), r1 * Math.sin(a)]);
  }
  return turned(points, sides);
}

/**
 * A skin over rings of as many points each, facing away from its middle. Its
 * faces are flat, for things with edges, unless `soft`. Both ends are closed,
 * unless `caps` is off (a hoop, whose last ring is its first).
 */
export function loft(
  rings: ReadonlyArray<readonly Triple[]>,
  soft = false,
  caps = true,
): BufferGeometry {
  const n = rings[0]?.length ?? 0;
  const points = rings.flat();
  const index: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [r * n + i, r * n + ((i + 1) % n)];
      index.push(a, b, b + n, a, b + n, a + n);
    }
  for (const [end, turn] of [
    [0, 1],
    [(rings.length - 1) * n, -1],
  ] as const)
    for (let i = 1; caps && i + 1 < n; i++)
      index.push(end, ...(turn > 0 ? [end + i + 1, end + i] : [end + i, end + i + 1]));
  // Which way round the rings run is up to the caller: the volume tells inside from out.
  let volume = 0;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.length; i += 3) {
    a.set(...(points[index[i] as number] as Triple));
    b.set(...(points[index[i + 1] as number] as Triple));
    c.set(...(points[index[i + 2] as number] as Triple));
    volume += a.dot(b.cross(c));
  }
  if (volume < 0) index.reverse();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points.flat()), 3));
  geometry.setIndex(index);
  const out = soft ? geometry : geometry.toNonIndexed();
  out.computeVertexNormals();
  return out;
}

/** Changes every vertex with `f`, then smooths the normals again. */
export function bend(geometry: BufferGeometry, f: (v: Vector3) => void): BufferGeometry {
  delete geometry.userData.box;
  const position = geometry.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    f(v);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Changes every vertex with `f`, which also says how much light and dirt leave
 * of the colour there: 0 deep in a hollow, 1 in the open. Points that lie
 * together stay together.
 */
export function sculpt(geometry: BufferGeometry, f: (v: Vector3) => number): BufferGeometry {
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("normal");
  const merged = mergeVertices(geometry, 1e-4);
  const shade: number[] = [];
  bend(merged, (v) => void shade.push(f(v)));
  merged.setAttribute("shade", new BufferAttribute(new Float32Array(shade), 1));
  return merged;
}

/** One colour over the whole geometry, as a vertex attribute (linear), under what `sculpt` shaded. */
export function paint(geometry: BufferGeometry, color: Color): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  const shade = geometry.getAttribute("shade");
  for (let i = 0; i < count; i++) {
    const k = shade ? shade.getX(i) : 1;
    colors[i * 3] = color.r * k;
    colors[i * 3 + 1] = color.g * k;
    colors[i * 3 + 2] = color.b * k;
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

/** Texture coordinates from the position, along whichever axis each face looks. */
export function boxUv(geometry: BufferGeometry, scale: number): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = flat.getAttribute("position").array;
  const uv = new Float32Array((p.length / 3) * 2);
  const at = (i: number) => p[i] as number;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [at(i), at(i + 1), at(i + 2)];
    const [ux, uy, uz] = [at(i + 3) - ax, at(i + 4) - ay, at(i + 5) - az];
    const [vx, vy, vz] = [at(i + 6) - ax, at(i + 7) - ay, at(i + 8) - az];
    const x = Math.abs(uy * vz - uz * vy);
    const y = Math.abs(uz * vx - ux * vz);
    const z = Math.abs(ux * vy - uy * vx);
    const top = y >= x && y >= z;
    const s = top || x < z ? 0 : 2;
    const t = top ? 2 : 1;
    for (let k = 0; k < 3; k++) {
      const from = i + k * 3;
      const to = (from / 3) * 2;
      uv[to] = at(from + s) * scale;
      uv[to + 1] = at(from + t) * scale;
    }
  }
  flat.setAttribute("uv", new BufferAttribute(uv, 2));
  return flat;
}

/** Joins geometries that carry the attributes named; anything else on them is dropped. */
export function join(
  parts: readonly BufferGeometry[],
  attributes: ReadonlyArray<readonly [string, number]>,
): BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = flat.reduce((n, g) => n + g.getAttribute("position").count, 0);
  const out = new BufferGeometry();
  for (const [name, size] of attributes) {
    const data = new Float32Array(total * size);
    let offset = 0;
    for (const g of flat) {
      const from = g.getAttribute(name);
      if (!from) throw new Error(`a part has no "${name}"`);
      if (from.itemSize === size && from instanceof BufferAttribute) {
        data.set(from.array, offset);
        offset += from.count * size;
        continue;
      }
      for (let i = 0; i < from.count; i++) {
        for (let k = 0; k < size; k++) data[offset++] = from.getComponent(i, k);
      }
    }
    out.setAttribute(name, new BufferAttribute(data, size));
  }
  return out;
}

/**
 * Normals averaged over vertices in the same place: a hull pushed along them stays closed. `split`: where a second
 * list of points begins, with a hull of its own.
 */
export function hullNormals(geometry: BufferGeometry, split = 0): Float32Array {
  const p = geometry.getAttribute("position");
  const n = geometry.getAttribute("normal");
  const sums = new Map<string, Vector3>();
  const keys: string[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${i < split},${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    keys.push(key);
    let sum = sums.get(key);
    if (!sum) sums.set(key, (sum = new Vector3()));
    sum.add(new Vector3().fromBufferAttribute(n, i));
  }
  for (const sum of sums.values()) sum.normalize();
  const out = new Float32Array(p.count * 3);
  keys.forEach((key, i) => (sums.get(key) as Vector3).toArray(out, i * 3));
  return out;
}

/** A number 0 to 1 from two integers: the same variation at the same place, every time. */
export function scatter(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth noise in space, -1 to 1. */
export function lumps(x: number, y: number, z: number, salt = 0): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [fx, fy, fz] = [ease(x - i), ease(y - j), ease(z - k)];
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    sum +=
      scatter(i + a, j + b, k + d + salt) *
      (a ? fx : 1 - fx) *
      (b ? fy : 1 - fy) *
      (d ? fz : 1 - fz);
  }
  return sum * 2 - 1;
}

/** Joins the points that lie together, so that light runs smoothly round the edges. */
const softened = (geometry: BufferGeometry): BufferGeometry => {
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("normal");
  const merged = mergeVertices(geometry, 1e-4);
  merged.computeVertexNormals();
  return merged;
};

/** Cuts off what lies beyond planes `reach` from the middle. */
const cut = (v: Vector3, planes: ReadonlyArray<{ n: Vector3; reach: number }>): void => {
  for (const { n, reach } of planes) {
    const over = v.dot(n) - reach;
    if (over > 0) v.addScaledVector(n, -over);
  }
};

export interface Hewing {
  /** How far its edges are worn round. */
  round?: number;
  /** How uneven its faces are. */
  rough?: number;
  /** The share of its eight corners that are knocked off, 0 to 1. */
  chipped?: number;
  /** Fewer triangles, for boards and what is seen small. */
  plain?: boolean;
}

/** A block cut by hand: worn edges, uneven faces, knocked corners. */
export function hewn(
  x: number,
  y: number,
  z: number,
  salt: number,
  { round = 0.035, rough = 0.012, chipped = 0.4, plain = false }: Hewing = {},
): BufferGeometry {
  const half = new Vector3(x / 2, y / 2, z / 2);
  const r = Math.min(round, half.x * 0.6, half.y * 0.6, half.z * 0.6);
  const rows = plain ? 1 : 2;
  const parts = (size: number) =>
    Math.max(1, Math.min(8, Math.round((size - r * 2) / (plain ? 0.22 : 0.12)))) + rows * 2;
  const count = { x: parts(x), y: parts(y), z: parts(z) };
  const geometry = new BoxGeometry(x, y, z, count.x, count.y, count.z);
  const planes: Array<{ n: Vector3; reach: number }> = [];
  for (let i = 0; i < 8; i++) {
    if (scatter(i, salt, 801) > chipped) continue;
    const corner = new Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1);
    const n = corner
      .clone()
      .multiply(
        new Vector3(
          0.4 + scatter(i, salt, 802),
          0.4 + scatter(i, salt, 803),
          0.4 + scatter(i, salt, 804),
        ),
      )
      .normalize();
    const smallest = Math.min(x, y, z);
    planes.push({
      n,
      reach: corner.multiply(half).dot(n) - smallest * (0.12 + scatter(i, salt, 805) * 0.24),
    });
  }
  // The outer rows of each side belong to its worn edge.
  const grid = (v: number, h: number, n: number): number => {
    const i = Math.round(((v + h) / (h * 2)) * n);
    const inner = h - r;
    if (i < rows) return i === 0 ? -h : -h + r * 0.35;
    if (i > n - rows) return i === n ? h : h - r * 0.35;
    return -inner + ((i - rows) / (n - rows * 2)) * inner * 2;
  };
  const position = geometry.getAttribute("position");
  const v = new Vector3();
  const core = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    v.set(grid(v.x, half.x, count.x), grid(v.y, half.y, count.y), grid(v.z, half.z, count.z));
    core.set(
      Math.max(-half.x + r, Math.min(half.x - r, v.x)),
      Math.max(-half.y + r, Math.min(half.y - r, v.y)),
      Math.max(-half.z + r, Math.min(half.z - r, v.z)),
    );
    const out = v.clone().sub(core);
    if (out.lengthSq() > 0) v.copy(core).addScaledVector(out.normalize(), r);
    cut(v, planes);
    const k = 1 + (lumps(v.x * 5, v.y * 5, v.z * 5, salt) * rough) / Math.max(0.1, v.length());
    v.multiplyScalar(k);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  return softened(geometry);
}

/** A broken stone about a unit across: split faces, edges just worn, no two alike. */
export function boulder(salt: number, flat = 0.62, detail = 3): BufferGeometry {
  const planes: Array<{ n: Vector3; reach: number }> = [
    { n: new Vector3(0, 1, 0), reach: flat * 0.5 },
    { n: new Vector3(0, -1, 0), reach: flat * 0.5 },
  ];
  for (let i = 0; i < 9; i++) {
    const a = ((i + scatter(i, salt, 811) * 0.8) / 9) * Math.PI * 2;
    const lean = (scatter(i, salt, 812) - 0.45) * 1.3;
    planes.push({
      n: new Vector3(Math.cos(a) * 0.8, lean, Math.sin(a)).normalize(),
      reach: 0.3 + scatter(i, salt, 813) * 0.17,
    });
  }
  return softened(
    bend(new IcosahedronGeometry(0.72, detail), (v) => {
      cut(v, planes);
      cut(v, planes);
      v.multiplyScalar(1 + lumps(v.x * 6, v.y * 6, v.z * 6, salt) * 0.035);
    }),
  );
}
