/**
 * A drain let into a slab of the floor: a shaft cut in the stone, an iron
 * grate flush with it. The floor has no real hole. As the camera never turns,
 * the walls of the shaft are drawn where it would see them.
 */
import { box, type Triple } from "../shapes.ts";
import { AWAY, ELEVATION } from "../iso.ts";
import { IRON, LIGHT_IRON, sheet, stain, type PropModel, type SceneryBuilder } from "./scenery.ts";

export const GRATE = { x: 0.84, z: 0.6 } as const;
const DEEP = 0.34;

const flat = (b: SceneryBuilder, corners: readonly Triple[], color: string): void => {
  const [p, q, r, s] = corners as [Triple, Triple, Triple, Triple];
  b.add("plain", sheet([p, q, r, p, r, s], [0, 1, 0]), color);
};

export const GRATE_MODEL: PropModel = {
  build(b) {
    const [x, z] = [GRATE.x / 2, GRATE.z / 2];
    // Water has stained the slab around it, and worn its lip.
    stain(b, [0.05, 0.004, 0.03], [0.72, 0, 0], [0, 0, 0.55], "#4a3a3a");
    const quad = (y: number, x0: number, x1: number, z0: number, z1: number, color: string) =>
      flat(
        b,
        [
          [x0, y, z0],
          [x1, y, z0],
          [x1, y, z1],
          [x0, y, z1],
        ],
        color,
      );
    quad(0.006, -x - 0.05, x + 0.05, -z - 0.05, z + 0.05, "#6b5148");
    quad(0.008, -x, x, -z, z, "#120d12");
    // The two sides of the shaft that face the camera, down to where the dark takes them.
    const sx = Math.sign(AWAY.x);
    const sz = Math.sign(AWAY.y);
    for (const [depth, lift, tone] of [
      [1, 0.009, "#2c2126"],
      [0.6, 0.01, "#4a383a"],
      [0.28, 0.011, "#6d564f"],
    ] as const) {
      const dx = (Math.abs(AWAY.x) * DEEP * depth) / Math.tan(ELEVATION);
      const dz = (Math.abs(AWAY.y) * DEEP * depth) / Math.tan(ELEVATION);
      const strip = (x0: number, x1: number, z0: number, z1: number) =>
        quad(lift, Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), tone);
      strip(sx * x, sx * (x - dx), -z, z);
      strip(-x, x, sz * z, sz * (z - dz));
    }
    // The iron, level with the floor.
    for (const s of [-1, 1]) {
      b.add("plain", box(GRATE.x + 0.04, 0.02, 0.045), IRON, { at: [0, 0.01, s * z] });
      b.add("plain", box(0.045, 0.02, GRATE.z), IRON, { at: [s * x, 0.01, 0] });
    }
    for (let i = -3; i <= 3; i++) {
      // One bar has rusted through.
      const short = i === 2;
      b.add(
        "plain",
        box(0.036, 0.018, short ? GRATE.z * 0.55 : GRATE.z),
        i % 3 ? IRON : LIGHT_IRON,
        {
          at: [i * 0.106, 0.014, short ? -GRATE.z * 0.22 : 0],
        },
      );
    }
    b.add("plain", box(GRATE.x, 0.014, 0.034), IRON, { at: [0, 0.014, 0] });
  },
};
