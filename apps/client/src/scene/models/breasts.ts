import { MathUtils } from "three";

const { smoothstep: smooth } = MathUtils;

/**
 * Where breasts of a size are, from 0 to 1: two domes, as round below as at the sides, that run out softly above. Cloth
 * spans the middle, so between them it only goes down a little.
 */
export function breastsOf(size: number): (x: number, y: number) => number {
  const s = Math.max(0, size);
  const [side, high] = [0.062 + 0.008 * s, 1.212 - 0.004 * s];
  const [wide, up, down] = [0.062 + 0.014 * s, 0.115 + 0.01 * s, 0.058 + 0.014 * s];
  return (x, y) => {
    const [across, over] = [Math.hypot(x, 0.012) - side, y - high];
    const r =
      (across / (across > 0 ? wide : side * 1.6)) ** 2 + (over / (over > 0 ? up : down)) ** 2;
    const dome = 1 - r;
    // The rim is no crease.
    return ((dome + Math.hypot(dome, 0.25)) / 2) * (1 - smooth(y, 1.34, 1.4));
  };
}
