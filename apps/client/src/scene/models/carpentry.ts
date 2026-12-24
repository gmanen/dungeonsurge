/**
 * Things of wood and iron, put together the way a carpenter or a cooper
 * would: board by board, stave by stave, with hoops and nails.
 */
import { BufferGeometry } from "three";
import { ball, bend, hewn, limb, put, ring, scatter, tube, type Placement } from "../shapes.ts";

import { DARK_OAK, IRON, LIGHT_IRON, grained, type SceneryBuilder } from "./scenery.ts";

/** Weathered boards: near one another, no two the same. */
const BOARDS = ["#a8764a", "#b5834f", "#94653f", "#a57d58", "#8a5d3c"] as const;
export const boardColor = (i: number, salt: number): string =>
  BOARDS[Math.floor(scatter(i, salt, 831) * BOARDS.length)] as string;

/** A torch in a ring: a wrapped, charred head on a rough shaft. */
export function boundTorch(b: SceneryBuilder, y: number, z: number, lean: number): void {
  const place: Placement = { at: [0, y, z], turn: [lean, 0, 0] };
  b.add("wood", put(limb(0.036, 0.026, 0.46, 9), { at: [0, 0.16, 0] }), DARK_OAK, place);
  // Rags soaked in pitch, bound with wire.
  b.add(
    "wood",
    bend(tube(0.07, 0.05, 0.17, 12), (v) => {
      const k = 1 + Math.sin(v.y * 90 + Math.atan2(v.z, v.x) * 2) * 0.06;
      v.x *= k;
      v.z *= k;
    }),
    "#4a3428",
    { at: [0, y + 0.2, z + lean * 0.2], turn: [lean, 0, 0] },
  );
  for (const at of [0.13, 0.19, 0.25])
    b.add(
      "iron",
      put(ring(0.064, 0.007, 14), { turn: [Math.PI / 2, 0, 0], at: [0, at, 0] }),
      IRON,
      place,
    );
  b.add("iron", put(ring(0.075, 0.017, 16), { turn: [Math.PI / 2, 0, 0] }), LIGHT_IRON, {
    at: [0, y + 0.02, z],
  });
  b.add("glow", put(ball(0.06, 9), { scale: [1, 0.8, 1] }), "#ff9a3a", {
    at: [0, y + 0.29, z + lean * 0.27],
  });
}

/** A stave fallen from a barrel, standing on its end at the origin. */
export const stave = (salt: number): BufferGeometry =>
  put(
    grained(
      bend(
        hewn(0.13, 0.86, 0.035, salt, { round: 0.01, rough: 0.004, chipped: 0.4, plain: true }),
        (v) => {
          v.z += 0.075 * (1 - (v.y / 0.43) ** 2);
          v.x *= 1 - 0.22 * (v.y / 0.43) ** 2;
        },
      ),
    ),
    { at: [0, 0.43, 0] },
  );
