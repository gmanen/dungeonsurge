/** Lines and places on the body everybody shares, for whatever pushes it into another shape (`builds.ts`, `bodies.ts`). */
import { MathUtils, type Vector3 } from "three";

/** A way to push every point of the body. `joint`: a bone, which the belly does not push. */
export interface Going {
  go(p: Vector3, joint: boolean): void;
  /** How much further the head goes than the collar does. */
  juts: readonly [down: number, ahead: number];
  /** How many times as thick the neck is, 1 if not said. */
  neck?: number;
  /** The same right below the jaw. */
  throat?: number;
}

/** Where the arms lie, stretched out, and where they begin. */
export const ARM = { y: 1.336, z: -0.008, from: 0.143, wrist: 0.61 };

const { smoothstep: smooth } = MathUtils;

/** Steps to a metre, and how high somebody reaches with the arms out. */
const FINE = 500;
const TOP = 2;
/** A line through points that rise, worked out once: it is asked for at every point of the clothes, several times. */
export function line(points: ReadonlyArray<readonly [at: number, value: number]>): Float32Array {
  return Float32Array.from({ length: TOP * FINE + 1 }, (_, k) => {
    const at = k / FINE;
    const i = points.findIndex(([x]) => x > at);
    if (i === 0) return points[0]![1];
    if (i < 0) return points.at(-1)![1];
    const [[a, from], [b, to]] = [points[i - 1]!, points[i]!];
    return from + (to - from) * smooth(at, a, b);
  });
}
export function along(values: Float32Array, at: number): number {
  const k = Math.min(TOP * FINE - 1, Math.max(0, at * FINE));
  const i = Math.floor(k);
  return values[i]! + (values[i + 1]! - values[i]!) * (k - i);
}

/** How much of a point is arm: 0 at the ribs, 1 from the shoulder on. */
export const armOf = (x: number, y: number): number => smooth(x, 0.1, 0.17) * smooth(y, 1.08, 1.24);
