/**
 * What a place is remembered by: something far larger than a prop, let into the rock behind the
 * back corner of a room (scene/landmarks.ts). Its pieces face the camera. Their origin is on the
 * floor, a hex behind the corner's own; the room lies towards +z.
 */
import { AWAY } from "../iso.ts";
import { ball, box, limb, ring, scatter } from "../shapes.ts";
import { lanternLight } from "./props.ts";
import {
  candle,
  DARK_STONE,
  IRON,
  LIGHT_IRON,
  moss,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

/** The platform's height, and the arch over it (tools/props/build.py, `crypt_stair`). */
const FLOOR = 0.66;
const HALF = 1.13;
const SPRING = 2.4;
const GATE = -0.82;

/** One wing of the gate, from its hinge at the side of the arch, `open` this far (radians) towards the room. */
function wing(b: SceneryBuilder, side: 1 | -1, open: number, salt: number): void {
  const n = 5;
  const at = (along: number, y: number, off = 0): [number, number, number] => [
    side * (-HALF + Math.cos(open) * along - Math.sin(open) * off),
    y,
    GATE + Math.sin(open) * along + Math.cos(open) * off,
  ];
  for (let i = 0; i < n; i++) {
    const along = ((i + 0.5) / n) * HALF;
    const top = SPRING + Math.sqrt(HALF * HALF - (HALF - along) ** 2) - 0.05;
    b.add(
      "iron",
      limb(0.036, 0.032, top - FLOOR - 0.04, 7),
      scatter(i, salt, 1) < 0.5 ? IRON : LIGHT_IRON,
      { at: at(along, top) },
    );
  }
  for (const y of [FLOOR + 0.2, FLOOR + 0.95, SPRING - 0.05]) {
    b.add("iron", box(HALF - 0.02, 0.09, 0.05), IRON, {
      at: at(HALF / 2, y),
      turn: [0, -side * open, 0],
    });
    for (let i = 0; i < n; i++)
      b.add("iron", ball(0.044, 8), LIGHT_IRON, { at: at(((i + 0.5) / n) * HALF, y, 0.035) });
  }
}

/** Straight to the camera: the way all of it faces. */
const TO_VIEW = [-AWAY.x, -AWAY.y] as const;
const LANTERNS = [-1.9, 1.9];

export const LANDMARK_MODELS: Record<string, PropModel> = {
  /** Steps, a platform, and an arch more than twice as high as a man, behind an iron gate. It is locked: an open one would
   *  promise a way that is not there. */
  "crypt-stair": {
    angled: 0,
    build(b) {
      b.worn("crypt-stair");
      wing(b, 1, 0, 1);
      wing(b, -1, 0, 2);
      b.add("iron", box(0.16, 0.24, 0.1), IRON, { at: [0, FLOOR + 0.92, GATE + 0.06] });
      b.add("iron", ring(0.05, 0.016, 12), LIGHT_IRON, { at: [0, FLOOR + 0.9, GATE + 0.12] });
      // Nothing behind it but rock, and the one who was buried here.
      b.add("stone", box(3.4, 4.2, 0.1), DARK_STONE, { at: [0, 2.1, -1.95] });
      for (const side of [-1, 1])
        b.add("stone", box(0.3, 4, 0.9), DARK_STONE, { at: [side * 1.5, 2.1, -1.5] });
      b.worn("sarcophagus-0", { at: [0, FLOOR, -1.4] });
      moss(b, 991, [-1.7, 0.23, 0.9], 0.4);
      moss(b, 992, [2.0, FLOOR + 0.01, 0], 0.35);
      const treads = [
        [0.205, 0.98],
        [0.415, 0.52],
        [FLOOR + 0.005, 0.05],
      ] as const;
      for (let i = 0; i < 14; i++) {
        const side = i < 8 ? -1 : 1;
        const [y, z] = treads[i % 3] as (typeof treads)[number];
        const x = side * (1.25 + scatter(i, 993) * 0.95);
        candle(b, x, y, z + (scatter(i, 994) - 0.5) * 0.12, 0.06 + scatter(i, 995) ** 2 * 0.2);
      }
    },
  },
  /** The light behind the gate, and the lanterns before it. Apart from it, or it would throw no shadows. */
  "crypt-light": {
    angled: 0,
    flames: [
      { at: [0, 1.75, -1.3], size: 1.3, covered: true, hue: "pale", reach: 10, onWall: TO_VIEW },
      ...LANTERNS.map((x) => ({
        at: [x, 1.72, 0.32] as const,
        size: 0.5,
        covered: true,
        reach: 3.6,
        onWall: TO_VIEW,
      })),
    ],
    build(b) {
      for (const x of LANTERNS) {
        b.worn("lantern-arm", { at: [x, 1.85, -0.12] });
        lanternLight(b, [x, 1.6, 0.225]);
      }
      for (let i = 0; i < 9; i++)
        b.add("glow", ball(0.026, 8), "#b8efe4", {
          at: [
            (scatter(i, 997) - 0.5) * 1.8,
            FLOOR + 0.6 + scatter(i, 998) * 1.8,
            -1.7 + scatter(i, 999) * 0.7,
          ],
        });
    },
  },
  /** A beast's skull over a heap of plunder that is worth nothing any more, and the fire that lights it from below. */
  "den-totem": {
    angled: 0,
    flames: [
      // Three tongues that all end below the nose: one large one would be cut off by it, like a tube.
      { at: [0.02, 1.1, 0.6], size: 1.25, reach: 0, onWall: TO_VIEW },
      { at: [-0.21, 1.08, 0.66], size: 0.95, reach: 0, onWall: TO_VIEW },
      { at: [0.23, 1.08, 0.68], size: 0.82, reach: 0, onWall: TO_VIEW },
      // Its light hangs further out than the fire, or the skull's face would lie in the dark; the
      // short arrow lets it reach back to the end of the hollow, and no further.
      {
        at: [0, 2.35, 1.9],
        size: 1.7,
        covered: true,
        reach: 9.5,
        onWall: [TO_VIEW[0] * 0.25, TO_VIEW[1] * 0.25],
      },
    ],
    build(b) {
      b.worn("den-totem");
    },
  },
};
