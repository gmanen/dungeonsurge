/**
 * What stands in the town for good, drawn together: one call for each paint however many houses wear it, and one for
 * the shadows of them all. What is out of the picture is left out piece by piece, and so are shadows that fall
 * where nobody looks.
 */
import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  type Frustum,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  type Material,
  type Object3D,
  type OrthographicCamera,
  Sphere,
  Vector3,
} from "three";
import { Standing, type Round } from "./standing.ts";

/** One batch, and for each of its pieces the middle of a ball round it, and its radius. */
interface Batch {
  mesh: BatchedMesh;
  balls: Float32Array;
}

/** Wind moves things a little, and a shadow's edge is soft. */
const MARGIN = 0.4;
/** The stairs to the door go down this far: shadows end there. */
const DEEPEST = -3;

/** The shapes of a thing as one, for its shadow: only where its points are. */
export function outlineOf(geometries: readonly BufferGeometry[]): BufferGeometry {
  const sum = (of: (geometry: BufferGeometry) => number) =>
    geometries.reduce((all, geometry) => all + of(geometry), 0);
  const points = new Float32Array(sum((g) => g.getAttribute("position").array.length));
  const index = new Uint32Array(sum((g) => g.index!.count));
  let [corners, at] = [0, 0];
  for (const geometry of geometries) {
    const position = geometry.getAttribute("position").array;
    points.set(position, corners * 3);
    for (const corner of geometry.index!.array) index[at++] = corners + corner;
    corners += position.length / 3;
  }
  const outline = new BufferGeometry();
  outline.setAttribute("position", new BufferAttribute(points, 3));
  outline.setIndex(new BufferAttribute(index, 1));
  return outline;
}

/** Whether a ball that is drawn along a way (both as the picture sees them) touches the picture's half width and height. */
export function crosses(
  [x, y]: readonly [number, number],
  [dx, dy]: readonly [number, number],
  wide: number,
  high: number,
): boolean {
  let from = 0;
  let to = 1;
  for (const [p, d, half] of [
    [x, dx, wide],
    [y, dy, high],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > half) return false;
      continue;
    }
    const [a, b] = [(-half - p) / d, (half - p) / d];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}

export class Together extends Standing {
  private readonly painted: Batch[] = [];
  private readonly shadows: Batch;
  private readonly sun: Vector3;
  private readonly before = new Matrix4();
  private seen = "";

  /**
   * `things`: each a group of meshes, one for every paint, none of them in the scene. They are only read. `turned`: how
   * this group itself will stand. `sun`: the way to it, `eye` the way to the camera, both in the scene's directions.
   */
  constructor(things: readonly Object3D[], turned: number, sun: Vector3, eye: Vector3) {
    super();
    this.sun = sun;
    this.rotation.y = turned;
    this.updateMatrix();
    const paints = new Map<Material, { geometry: BufferGeometry; at: Matrix4; mesh: Mesh }[]>();
    const outlines = new Map<string, BufferGeometry>();
    const casting: { geometry: BufferGeometry; at: Matrix4 }[] = [];
    for (const thing of things) {
      thing.updateMatrix();
      const meshes = thing.children as Mesh[];
      for (const mesh of meshes) {
        const pieces = paints.get(mesh.material as Material) ?? [];
        pieces.push({ geometry: mesh.geometry, at: thing.matrix, mesh });
        paints.set(mesh.material as Material, pieces);
      }
      const dark = meshes.filter((mesh) => mesh.castShadow).map((mesh) => mesh.geometry);
      if (dark.length === 0) continue;
      const key = dark.map((geometry) => geometry.id).join();
      const outline = outlines.get(key) ?? outlineOf(dark);
      outlines.set(key, outline);
      casting.push({ geometry: outline, at: thing.matrix });
    }
    for (const [material, pieces] of paints) {
      const batch = this.batch(pieces, material);
      batch.mesh.receiveShadow = pieces.some(({ mesh }) => mesh.receiveShadow);
      this.painted.push(batch);
    }
    // Thrown by both sides, as a wall lets no sun through from either.
    this.shadows = this.batch(casting, new MeshBasicMaterial({ side: DoubleSide }));
    this.shadows.mesh.castShadow = true;
    // Only for the sun's own picture, never for the camera's.
    this.shadows.mesh.frustumCulled = true;
    this.shadows.mesh.intersectsFrustum = (frustum) =>
      Math.abs((frustum as Frustum).planes[4]!.normal.dot(eye)) < 0.999;
  }

  private batch(
    pieces: ReadonlyArray<{ geometry: BufferGeometry; at: Matrix4 }>,
    material: Material,
  ): Batch {
    const shapes = new Set(pieces.map(({ geometry }) => geometry));
    let [corners, index] = [0, 0];
    for (const shape of shapes) {
      corners += shape.getAttribute("position").count;
      index += shape.index!.count;
    }
    const mesh = new BatchedMesh(pieces.length, corners, index, material);
    // `showNear` does both, and only when the view has moved.
    mesh.perObjectFrustumCulled = mesh.sortObjects = false;
    mesh.frustumCulled = false;
    const ids = new Map([...shapes].map((shape) => [shape, mesh.addGeometry(shape)]));
    const ball = new Sphere();
    const balls = pieces.flatMap(({ geometry, at }) => {
      mesh.setMatrixAt(mesh.addInstance(ids.get(geometry)!), at);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      ball.copy(geometry.boundingSphere!).applyMatrix4(at).applyMatrix4(this.matrix);
      return [...ball.center.toArray(), ball.radius];
    });
    // The graphics chip has them from the first drawing on, and nothing here reads them again.
    const { index: order, attributes } = mesh.geometry;
    for (const list of [order!, ...Object.values(attributes)] as BufferAttribute[])
      list.onUpload(function (this: BufferAttribute) {
        this.array = this.array.slice(0, 0);
      });
    this.add(mesh);
    return { mesh, balls: new Float32Array(balls) };
  }

  override showAll(): void {
    super.showAll();
    this.seen = "";
    for (const { mesh, balls } of [...this.painted, this.shadows]) {
      mesh.visible = true;
      for (let i = 0; i < balls.length / 4; i++) mesh.setVisibleAt(i, true);
    }
  }

  override showNear(camera: OrthographicCamera, margin: number, rounds: readonly Round[]): void {
    super.showNear(camera, margin, rounds);
    const { matrixWorld, right, left, top, bottom, zoom } = camera;
    const size = [right, left, top, bottom, zoom].join();
    if (this.seen === size && this.before.equals(matrixWorld)) return;
    this.seen = size;
    this.before.copy(matrixWorld);
    const e = matrixWorld.elements;
    const wide = (right - left) / 2 / zoom + MARGIN;
    const high = (top - bottom) / 2 / zoom + MARGIN;
    const across = (x: number, y: number, z: number) => x * e[0]! + y * e[1]! + z * e[2]!;
    const up = (x: number, y: number, z: number) => x * e[4]! + y * e[5]! + z * e[6]!;
    const { sun } = this;
    const show = ({ mesh, balls }: Batch, near: (i: number) => boolean) => {
      let any = false;
      for (let i = 0; i < balls.length / 4; i++) {
        const there = near(i * 4);
        any ||= there;
        mesh.setVisibleAt(i, there);
      }
      mesh.visible = any;
    };
    for (const batch of this.painted) {
      const { balls } = batch;
      show(batch, (i) => {
        const [x, y, z] = [balls[i]! - e[12]!, balls[i + 1]! - e[13]!, balls[i + 2]! - e[14]!];
        const r = balls[i + 3]!;
        return Math.abs(across(x, y, z)) < wide + r && Math.abs(up(x, y, z)) < high + r;
      });
    }
    const { balls } = this.shadows;
    show(this.shadows, (i) => {
      const [x, y, z] = [balls[i]! - e[12]!, balls[i + 1]! - e[13]!, balls[i + 2]! - e[14]!];
      const r = balls[i + 3]!;
      // As far as the shadow of its highest point goes.
      const far = -Math.max(0, balls[i + 1]! + r - DEEPEST) / sun.y;
      const way = [sun.x * far, sun.y * far, sun.z * far] as const;
      return crosses(
        [across(x, y, z), up(x, y, z)],
        [across(...way), up(...way)],
        wide + r,
        high + r,
      );
    });
  }

  override dispose(): void {
    for (const { mesh } of [...this.painted, this.shadows]) mesh.dispose();
    (this.shadows.mesh.material as Material).dispose();
  }
}
