/**
 * The dead of the dungeon: bones thrown in a heap, or lying more or less as
 * their owner fell.
 */
import { ball, bend, limb, put, ring, scatter, type Triple } from "../shapes.ts";
import { BONE, IRON, bone, skull, stain, type PropModel, type SceneryBuilder } from "./scenery.ts";

const LOW = 0.035;

/** A bone lying on the floor from one point to another. */
function lying(
  b: SceneryBuilder,
  from: readonly [number, number],
  to: readonly [number, number],
  thick = 0.02,
  height = LOW,
): void {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  bone(
    b,
    Math.hypot(dx, dz) * 0.9,
    {
      at: [(from[0] + to[0]) / 2, height, (from[1] + to[1]) / 2],
      turn: [Math.PI / 2, 0, -Math.atan2(dx, dz)],
    },
    thick,
  );
}

/** Ribs along a spine that runs from one point to another, some of them missing. */
function ribcage(
  b: SceneryBuilder,
  from: readonly [number, number],
  to: readonly [number, number],
  wide: number,
  salt: number,
): void {
  const heading = Math.atan2(to[0] - from[0], to[1] - from[1]);
  const at = (t: number, side = 0): Triple => [
    from[0] + (to[0] - from[0]) * t + Math.cos(heading) * side,
    LOW,
    from[1] + (to[1] - from[1]) * t - Math.sin(heading) * side,
  ];
  for (let i = 0; i <= 8; i++) b.add("plain", ball(0.026, 6), BONE, { at: at(i / 8) });
  for (let i = 0; i < 5; i++)
    for (const side of [-1, 1]) {
      if (scatter(i, side, salt) < 0.18) continue;
      const w = wide * (0.8 + Math.sin(((i + 0.8) / 5.5) * Math.PI) * 0.35);
      // Half hoops, sagging towards the floor.
      const hoop = put(ring(w / 2, 0.012, 8, Math.PI * 0.85), {
        scale: [1, 0.75, 1],
        turn: [0, 0, 0.1],
      });
      b.add("plain", hoop, BONE, {
        at: at(0.06 + i * 0.13, (side * w) / 2),
        turn: [0, heading + (scatter(i, side, salt + 1) - 0.5) * 0.5, 0],
      });
    }
}

const fingers = (b: SceneryBuilder, x: number, z: number, heading: number): void => {
  for (let i = -1; i <= 1; i++) {
    const a = heading + i * 0.4;
    b.add("plain", limb(0.011, 0.008, 0.09, 5), BONE, {
      at: [x, 0.02, z],
      turn: [-Math.PI / 2, 0, -a],
    });
  }
};

const pelvis = (b: SceneryBuilder, x: number, z: number, turn: number): void => {
  b.add(
    "plain",
    bend(ball(0.11, 9), (v) => {
      v.y *= 0.45;
      v.x *= 1.25;
      if (Math.abs(v.x) < 0.04) v.z *= 0.6;
    }),
    BONE,
    { at: [x, 0.05, z], turn: [0, turn, 0] },
  );
};

export const REMAINS: PropModel = {
  variants: 4,
  build(b, variant) {
    if (variant === 0) {
      // On their back, one arm flung out, one leg drawn up.
      stain(b, [0, 0.01, 0.05], [0.6, 0, 0], [0, 0, 0.8], "#8a6e66");
      skull(b, 0.06, 0.11, -0.7, 0.9);
      ribcage(b, [0.02, -0.52], [-0.02, 0.06], 0.3, 601);
      pelvis(b, -0.02, 0.12, 0.1);
      lying(b, [0.17, -0.46], [0.45, -0.32], 0.017);
      lying(b, [0.46, -0.31], [0.62, -0.55], 0.014);
      fingers(b, 0.63, -0.57, 2.5);
      lying(b, [-0.16, -0.45], [-0.27, -0.14], 0.017);
      lying(b, [-0.26, -0.12], [-0.08, 0.02], 0.014, 0.09);
      lying(b, [0.08, 0.18], [0.36, 0.38], 0.022);
      lying(b, [0.36, 0.4], [0.14, 0.68], 0.017);
      lying(b, [-0.1, 0.18], [-0.17, 0.52], 0.022);
      lying(b, [-0.18, 0.55], [-0.2, 0.86], 0.017);
      fingers(b, 0.12, 0.7, -0.5);
      fingers(b, -0.2, 0.88, -0.2);
    } else if (variant === 1) {
      // Face down, crawling for a sword that has rusted since; the legs came apart.
      stain(b, [0, 0.01, 0], [0.55, 0, 0.1], [0, 0, 0.7], "#8a6e66");
      skull(b, -0.1, 0.1, -0.52, 2.6);
      ribcage(b, [-0.02, -0.34], [0.14, 0.2], 0.29, 611);
      pelvis(b, 0.2, 0.3, 0.6);
      lying(b, [-0.15, -0.34], [-0.36, -0.52], 0.017);
      lying(b, [-0.37, -0.53], [-0.4, -0.82], 0.014);
      fingers(b, -0.4, -0.84, 3.1);
      lying(b, [0.14, -0.28], [0.4, -0.12], 0.017);
      lying(b, [0.56, 0.02], [0.44, 0.26], 0.014);
      lying(b, [0.24, 0.4], [0.52, 0.6], 0.022);
      lying(b, [-0.12, 0.42], [-0.32, 0.2], 0.022);
      lying(b, [-0.2, 0.66], [0.12, 0.74], 0.017);
      b.add("plain", limb(0.028, 0.012, 0.62, 4), "#84503a", {
        at: [-0.62, 0.02, -0.72],
        turn: [Math.PI / 2, 0, 0.5],
      });
      b.add("plain", limb(0.022, 0.022, 0.2, 5), IRON, {
        at: [-0.71, 0.03, -0.77],
        turn: [Math.PI / 2, 0, -1.07],
      });
    } else if (variant === 2) {
      // A giant rat, curled on its side.
      stain(b, [0, 0.01, 0], [0.6, 0, 0], [0, 0, 0.5], "#8a6e66");
      b.add(
        "plain",
        bend(ball(0.13, 10), (v) => {
          v.z *= v.z > 0 ? 1.9 : 0.9;
          if (v.z > 0.05) {
            v.x *= 0.55;
            v.y *= 0.6;
          }
        }),
        BONE,
        { at: [-0.5, 0.08, 0.16], turn: [0, -0.5, 0.35] },
      );
      b.add("plain", ball(0.03, 6), "#231a1c", { at: [-0.5, 0.15, 0.24] });
      ribcage(b, [-0.36, 0.02], [0.2, -0.14], 0.32, 621);
      pelvis(b, 0.3, -0.12, 1.3);
      // The tail, bone by bone.
      for (let i = 0; i < 11; i++) {
        const a = -0.2 + i * 0.27;
        b.add("plain", ball(0.026 - i * 0.0016, 5), BONE, {
          at: [0.4 + Math.sin(a) * 0.3, 0.02, 0.18 - Math.cos(a) * 0.32],
        });
      }
      lying(b, [-0.22, 0.12], [-0.12, 0.36], 0.015);
      lying(b, [-0.12, 0.37], [-0.28, 0.5], 0.012);
      lying(b, [0.24, 0], [0.08, 0.24], 0.018);
      lying(b, [0.07, 0.26], [0.24, 0.42], 0.013);
      fingers(b, 0.26, 0.44, 0.6);
      fingers(b, -0.3, 0.51, -0.7);
    } else {
      // Thrown together: whoever they were, there is more than one of them.
      stain(b, [0, 0.01, 0], [0.7, 0, 0.1], [-0.1, 0, 0.6], "#8a6e66");
      for (let i = 0; i < 17; i++) {
        const a = scatter(i, 631) * Math.PI * 2;
        const d = 0.04 + scatter(i, 632) ** 0.7 * 0.62;
        const length = 0.16 + scatter(i, 633) * 0.26;
        bone(
          b,
          length,
          {
            at: [
              Math.cos(a) * d * 1.1,
              0.03 + Math.max(0, 0.34 - d) * 0.32,
              Math.sin(a) * d * 0.85,
            ],
            // Nearer the middle they lean on each other.
            turn: [
              Math.PI / 2 + (scatter(i, 634) - 0.5) * (d < 0.34 ? 0.8 : 0.06),
              0,
              scatter(i, 635) * Math.PI * 2,
            ],
          },
          0.013 + scatter(i, 636) * 0.009,
        );
      }
      for (let i = 0; i < 4; i++)
        b.add("plain", ring(0.12 + i * 0.01, 0.011, 8, Math.PI * 0.9), BONE, {
          at: [(scatter(i, 637) - 0.5) * 0.7, 0.03, (scatter(i, 638) - 0.5) * 0.6],
          turn: [1.1 + scatter(i, 639) * 0.8, scatter(i, 640) * 6, 0],
        });
      skull(b, -0.18, 0.12, 0.16, -0.5);
      b.add("plain", put(ball(0.125, 10), { scale: [0.85, 0.9, 1.1] }), BONE, {
        at: [0.3, 0.09, -0.22],
        turn: [1.2, 0.8, 0.4],
      });
      pelvis(b, 0.24, 0.34, 2);
    }
  },
};
