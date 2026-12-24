/**
 * The way back up: what is left of a winding stair, under the hole in the roof
 * that it came down from.
 */
import { moss, stain, type PropModel } from "./scenery.ts";

export const STAIRS_UP: PropModel = {
  angled: 0,
  daylight: 1.7,
  build(b) {
    b.worn("stair");
    // What the rain brings in.
    for (const [x, y, z] of [
      [0.7, 0.5, 0.62],
      [-0.2, 0.75, 0.8],
      [-0.75, 1.0, 0.45],
    ] as const)
      moss(b, 670 + Math.round(y * 10), [x, y, z], 0.17);
    moss(b, 680, [-0.95, 0.02, 0.6], 0.34);
    stain(b, [0.2, 0.01, 1.1], [0.8, 0, 0], [0, 0, 0.26], "#5a4640");
  },
};
