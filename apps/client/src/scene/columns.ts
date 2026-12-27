/**
 * Whether something stands between somebody and the camera, asked every frame.
 * The buildings have tens of thousands of triangles, far too many to try one by
 * one on a phone. So each shape is boiled down once to columns on a fine grid,
 * from its lowest to its highest point there, and only those are asked. That
 * is done when a line first comes over the shape: most are never asked.
 */
import { InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Mesh } from "three";

/** How wide a column is. */
const WIDE = 0.4;

export interface Columns {
  /** The grid's corner, and how many columns it has along x and z. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** The highest point of all. */
  high: number;
  readonly from: Float32Array;
  readonly to: Float32Array;
}

const known = new WeakMap<BufferGeometry, Columns>();
export function columnsOf(geometry: BufferGeometry): Columns {
  const before = known.get(geometry);
  if (before) return before;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const [nx, nz] = [min.x, min.z].map(
    (low, i) => Math.floor(((i ? max.z : max.x) - low) / WIDE) + 1,
  ) as [number, number];
  let made: ReturnType<typeof heights> | undefined;
  const all: Columns = {
    x: min.x,
    z: min.z,
    nx,
    nz,
    high: max.y,
    get from() {
      return (made ??= heights(geometry, nx, nz)).from;
    },
    get to() {
      return (made ??= heights(geometry, nx, nz)).to;
    },
  };
  known.set(geometry, all);
  return all;
}

/** From where to where each column goes. */
function heights(
  geometry: BufferGeometry,
  nx: number,
  nz: number,
): { from: Float32Array; to: Float32Array } {
  const at = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const { min } = geometry.boundingBox!;
  const from = new Float32Array(nx * nz).fill(Infinity);
  const to = new Float32Array(nx * nz).fill(-Infinity);
  const reach = (i: number, j: number, y: number): void => {
    const k = j * nx + i;
    if (y < from[k]!) from[k] = y;
    if (y > to[k]!) to[k] = y;
  };
  const x = new Float32Array(at.count);
  const y = new Float32Array(at.count);
  const z = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    x[i] = (at.getX(i) - min.x) / WIDE;
    y[i] = at.getY(i);
    z[i] = (at.getZ(i) - min.z) / WIDE;
  }
  const many = index ? index.count : at.count;
  for (let t = 0; t + 2 < many; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k)) as [
      number,
      number,
      number,
    ];
    // Its corners, and for a large one points all over it, closer together than the columns are.
    const long = Math.max(
      Math.hypot(x[b]! - x[a]!, z[b]! - z[a]!),
      Math.hypot(x[c]! - x[a]!, z[c]! - z[a]!),
      Math.hypot(x[c]! - x[b]!, z[c]! - z[b]!),
    );
    const n = Math.max(1, Math.ceil(long * 1.5));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const [u, v] = [i / n, j / n];
        const w = 1 - u - v;
        reach(
          Math.min(nx - 1, Math.max(0, Math.floor(w * x[a]! + u * x[b]! + v * x[c]!))),
          Math.min(nz - 1, Math.max(0, Math.floor(w * z[a]! + u * z[b]! + v * z[c]!))),
          w * y[a]! + u * y[b]! + v * y[c]!,
        );
      }
  }
  return { from, to };
}

/**
 * How far along `way` (upwards) a line from `at` meets a column, counting only what is higher
 * than `above`: the first it comes to, or the `last`. -1: none.
 */
export function meets(
  shape: Columns,
  at: Vector3,
  way: Vector3,
  above = -Infinity,
  last = false,
): number {
  // The stretch of the line that is over the grid, and no higher than the shape.
  let near = Math.max(0, (above - at.y) / way.y);
  let far = (shape.high - at.y) / way.y;
  for (const [p, d, low, wide] of [
    [at.x, way.x, shape.x, shape.nx * WIDE],
    [at.z, way.z, shape.z, shape.nz * WIDE],
  ] as const) {
    if (Math.abs(d) < 1e-6) {
      if (p < low || p > low + wide) return -1;
      continue;
    }
    const [a, b] = [(low - p) / d, (low + wide - p) / d];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  const step = (WIDE * 0.5) / Math.max(1e-6, Math.hypot(way.x, way.z));
  let met = -1;
  for (let t = near; t <= far; t += step) {
    const i = Math.floor((at.x + way.x * t - shape.x) / WIDE);
    const j = Math.floor((at.z + way.z * t - shape.z) / WIDE);
    if (i < 0 || j < 0 || i >= shape.nx || j >= shape.nz) continue;
    const y = at.y + way.y * t;
    const k = j * shape.nx + i;
    // The line climbs on within the column.
    if (y > shape.to[k]! || y + way.y * step < shape.from[k]!) continue;
    met = t;
    if (!last) break;
  }
  return met;
}

/** The columns of things that never move, from where they stand now. */
export class Blinds {
  private readonly places: { shape: Columns; inward: Matrix4 }[] = [];
  private readonly at = new Vector3();
  private readonly way = new Vector3();

  constructor(meshes: readonly Mesh[]) {
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const shape = columnsOf(mesh.geometry);
      const add = (place: Matrix4) => this.places.push({ shape, inward: place.clone().invert() });
      if (mesh instanceof InstancedMesh)
        for (let i = 0; i < mesh.count; i++) {
          const place = new Matrix4();
          mesh.getMatrixAt(i, place);
          add(place.premultiply(mesh.matrixWorld));
        }
      else add(mesh.matrixWorld);
    }
  }

  /** Whether one of them, higher than `above`, stands before `at` when looked at from along `way`. */
  hide(at: Vector3, way: Vector3, above?: number): boolean {
    return this.places.some((place) => this.meet(place, at, way, above) >= 0);
  }

  /** How far along `way` the last of them is that a line from `at` meets. -1: none. */
  last(at: Vector3, way: Vector3): number {
    return Math.max(-1, ...this.places.map((place) => this.meet(place, at, way, undefined, true)));
  }

  private meet(
    { shape, inward }: { shape: Columns; inward: Matrix4 },
    at: Vector3,
    way: Vector3,
    above?: number,
    last?: boolean,
  ): number {
    return meets(
      shape,
      this.at.copy(at).applyMatrix4(inward),
      this.way.copy(way).transformDirection(inward),
      above,
      last,
    );
  }
}
