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

export type Triple = readonly [number, number, number];

export interface Placement {
  at?: Triple;
  /** Euler angles, XYZ. */
  turn?: Triple;
  scale?: number | Triple;
}

/** Moves, turns and scales a geometry in place. */
export function put(geometry: BufferGeometry, p: Placement): BufferGeometry {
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
export const box = (x: number, y: number, z: number): BufferGeometry => new BoxGeometry(x, y, z);
export const cone = (r: number, h: number, sides = 8): BufferGeometry =>
  new ConeGeometry(r, h, sides);
export const tube = (top: number, bottom: number, h: number, sides = 10): BufferGeometry =>
  new CylinderGeometry(top, bottom, h, sides);
export const ring = (r: number, thick: number, sides = 16, arc = Math.PI * 2): BufferGeometry =>
  new TorusGeometry(r, thick, 6, sides, arc);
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

/** One colour over the whole geometry, as a vertex attribute (linear). */
export function paint(geometry: BufferGeometry, color: Color): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

/** Texture coordinates from the position, along whichever axis each face looks. */
export function boxUv(geometry: BufferGeometry, scale: number): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = flat.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const x = Math.abs(n.x);
    const y = Math.abs(n.y);
    const z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [s, t] = y >= x && y >= z ? [v.x, v.z] : x >= z ? [v.z, v.y] : [v.x, v.y];
      uv[(i + k) * 2] = s * scale;
      uv[(i + k) * 2 + 1] = t * scale;
    });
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
      for (let i = 0; i < from.count; i++) {
        for (let k = 0; k < size; k++) data[offset++] = from.getComponent(i, k);
      }
    }
    out.setAttribute(name, new BufferAttribute(data, size));
  }
  return out;
}

/** Normals averaged over vertices in the same place: a hull pushed along them stays closed. */
export function hullNormals(geometry: BufferGeometry): Float32Array {
  const p = geometry.getAttribute("position");
  const n = geometry.getAttribute("normal");
  const sums = new Map<string, Vector3>();
  const keys: string[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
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
