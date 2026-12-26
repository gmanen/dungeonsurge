/**
 * What is built once and never moves: the dungeon. three.js would work out the place of each of its
 * hundreds of pieces again in every frame, and ask of each whether it is in view. Here their places
 * are kept, and what is far from the view is left out before three.js looks at it.
 */
import {
  BatchedMesh,
  Group,
  InstancedMesh,
  Mesh,
  type Object3D,
  type OrthographicCamera,
  Sphere,
} from "three";

/** The surroundings of a lamp that throws shadows: what stands there is needed though nobody sees it. */
export interface Round {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Pieces may be added and taken away again, but none may move. */
export class Standing extends Group {
  private pieces: Object3D[] | null = null;
  /** For each piece the middle of a ball round it, and its radius. */
  private balls = new Float32Array(0);

  constructor() {
    super();
    const again = (): void => {
      this.pieces = null;
    };
    this.addEventListener("childadded", again);
    this.addEventListener("childremoved", again);
  }

  override updateMatrixWorld(): void {
    if (!this.pieces) this.settle();
  }

  private settle(): Object3D[] {
    super.updateMatrixWorld(true);
    const pieces: Object3D[] = [];
    const balls: number[] = [];
    const ball = new Sphere();
    this.traverse((o) => {
      // What is never culled may be anywhere.
      if (!(o instanceof Mesh) || !o.frustumCulled || o instanceof BatchedMesh) return;
      if (o instanceof InstancedMesh) {
        if (!o.boundingSphere) o.computeBoundingSphere();
        ball.copy(o.boundingSphere!);
      } else {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        ball.copy(o.geometry.boundingSphere!);
      }
      ball.applyMatrix4(o.matrixWorld);
      pieces.push(o);
      balls.push(ball.center.x, ball.center.y, ball.center.z, ball.radius);
    });
    this.balls = new Float32Array(balls);
    return (this.pieces = pieces);
  }

  /** Everything is there again, wherever it is. */
  showAll(): void {
    for (const o of this.pieces ?? this.settle()) o.visible = true;
  }

  /** Only what is within `margin` of the picture, or near a lamp that throws shadows. */
  showNear(camera: OrthographicCamera, margin: number, rounds: readonly Round[]): void {
    const pieces = this.pieces ?? this.settle();
    const e = camera.matrixWorld.elements;
    const [rx, ry, rz] = [e[0]!, e[1]!, e[2]!];
    const [ux, uy, uz] = [e[4]!, e[5]!, e[6]!];
    const [cx, cy, cz] = [e[12]!, e[13]!, e[14]!];
    const { balls } = this;
    const wide = (camera.right - camera.left) / 2 / camera.zoom + margin;
    const high = (camera.top - camera.bottom) / 2 / camera.zoom + margin;
    for (let i = 0; i < pieces.length; i++) {
      const x = balls[i * 4]!;
      const z = balls[i * 4 + 2]!;
      const r = balls[i * 4 + 3]!;
      const dx = x - cx;
      const dy = balls[i * 4 + 1]! - cy;
      const dz = z - cz;
      let near =
        Math.abs(dx * rx + dy * ry + dz * rz) < wide + r &&
        Math.abs(dx * ux + dy * uy + dz * uz) < high + r;
      for (let k = 0; !near && k < rounds.length; k++) {
        const round = rounds[k]!;
        near = Math.hypot(x - round.x, z - round.z) < round.radius + r;
      }
      pieces[i]!.visible = near;
    }
  }
}
