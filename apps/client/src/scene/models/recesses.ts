/**
 * What is found in the recesses of corridors (recesses.ts). The opening is
 * towards +z, the wall at its back near z = -0.85, and it is about 1.3 wide.
 */
import { ball, box, put, scatter, tube } from "../shapes.ts";
import { PROP_MODELS } from "./props.ts";
import {
  candle,
  chunk,
  DARK_STONE,
  GOLD,
  LIGHT_IRON,
  moss,
  PALE,
  skull,
  STONE,
  stain,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

/** Wax that has run together under candles that stood here for years. */
const wax = (b: SceneryBuilder, x: number, y: number, z: number, size: number): void =>
  void b.add("plain", ball(size, 12), "#d8c9a4", { at: [x, y, z], scale: [1, 0.12, 0.8] });

/**
 * An arch let into the wall at the back, walled up long ago: the wedges stand
 * out, what fills it lies deeper and darker.
 */
function blindArch(b: SceneryBuilder, wide: number, spring: number, salt: number): void {
  const z = -0.8;
  b.add("plain", box(wide * 2, spring, 0.02), "#0e0a0d", { at: [0, spring / 2, z] });
  b.add("plain", put(tube(wide, wide, 0.02, 24), { turn: [Math.PI / 2, 0, 0] }), "#0e0a0d", {
    at: [0, spring, z],
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      b.add(
        "stone",
        box(0.2 + ((i + salt) % 2) * 0.07, spring / 4 - 0.012, 0.16),
        i % 2 ? PALE : STONE,
        {
          at: [side * (wide + 0.1), (spring / 4) * (i + 0.5), z + 0.05],
        },
      );
  }
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) / 9) * Math.PI;
    const r = wide + 0.12 - (i === 6 ? 0.03 : 0);
    b.add(
      "stone",
      box((wide + 0.12) * 0.34, i === 4 ? 0.32 : 0.25, i === 4 ? 0.24 : 0.17),
      i % 2 ? STONE : PALE,
      {
        at: [Math.cos(a) * r, spring + Math.sin(a) * r, z + 0.05],
        turn: [0, 0, a - Math.PI / 2],
      },
    );
  }
}

export const RECESS_MODELS: Record<string, PropModel> = {
  /** Candles on two worn steps, for whoever is remembered here. */
  "candle-recess": {
    wall: true,
    flames: [{ at: [0, 0.95, 0], size: 0.55, covered: true, reach: 4.2 }],
    build(b) {
      blindArch(b, 0.5, 1.35, 0);
      b.add("stone", box(1.25, 0.24, 0.62), DARK_STONE, { at: [0, 0.12, -0.5] });
      stain(b, [0, 0.006, -0.42], [0.85, 0, 0], [0, 0, 0.55], "#ffffff", [0, 1, 0], "shade");
      b.add("stone", box(0.98, 0.26, 0.34), PALE, { at: [0.02, 0.37, -0.64] });
      for (let i = 0; i < 11; i++) {
        const high = i < 5;
        const x = high ? -0.4 + i * 0.2 : -0.52 + (i - 5) * 0.21;
        const z = (high ? -0.6 : -0.32) + (scatter(i, 951) - 0.5) * 0.09;
        // One place is empty, one candle has fallen.
        if (i === 7) continue;
        candle(
          b,
          x + (scatter(i, 952) - 0.5) * 0.08,
          high ? 0.5 : 0.24,
          z,
          0.05 + scatter(i, 953) ** 2 * 0.24,
        );
      }
      wax(b, -0.35, 0.5, -0.6, 0.13);
      wax(b, 0.3, 0.24, -0.32, 0.16);
      wax(b, 0.36, 0.004, -0.12, 0.12);
      skull(b, 0.22, 0.61, -0.68, -0.2);
      b.add("iron", tube(0.09, 0.05, 0.05, 12), GOLD, { at: [-0.06, 0.27, -0.27] });
      stones(b, 4, 0.5, 0.05, 954);
    },
  },
  /** A saint nobody remembers, and somebody who still brings a light. */
  "saint-recess": {
    wall: true,
    flames: [{ at: [0, 0.6, 0.35], size: 0.5, covered: true, reach: 4 }],
    build(b) {
      blindArch(b, 0.52, 1.5, 1);
      PROP_MODELS["statue"]?.build(b, 0);
      candle(b, -0.42, 0, 0.3, 0.12);
      candle(b, -0.3, 0, 0.42, 0.06);
      candle(b, 0.4, 0, 0.34, 0.17);
      wax(b, -0.36, 0.004, 0.36, 0.15);
      moss(b, 956, [0.4, 0.012, 0], 0.4);
    },
  },
  /** The rock has come in, and pale caps have found the damp. */
  "fallen-recess": {
    wall: true,
    flames: [{ at: [0.1, 0.7, 0.2], size: 0.6, covered: true, hue: "pale", reach: 4.2 }],
    build(b) {
      for (let i = 0; i < 9; i++) {
        const s = 0.3 + scatter(i, 957) * 0.32;
        b.add("stone", chunk(965 + i), i % 3 ? DARK_STONE : PALE, {
          at: [
            (scatter(i, 958) - 0.5) * 1.2,
            s * 0.3 + (i % 3) * 0.24,
            -0.72 + scatter(i, 959) * 0.35,
          ],
          turn: [scatter(i, 960) * 3, scatter(i, 961) * 6, scatter(i, 962)],
          scale: s * 1.6,
        });
      }
      PROP_MODELS["glowcaps"]?.build(b, 1);
      stones(b, 12, 0.95, 0.12, 963);
      stain(b, [0, 0.006, 0.1], [0.9, 0, 0], [0, 0, 0.8], "#3c342c");
    },
  },
  /** Where a watchman sat: his lantern is still filled. */
  "watch-recess": {
    wall: true,
    flames: [{ at: [-0.3, 0.72, -0.2], size: 0.55, covered: true, reach: 4.6 }],
    build(b) {
      b.worn("crate-1", { at: [-0.32, 0, -0.42], scale: 0.6 });
      b.worn("lantern", { at: [-0.32, 0.52, -0.4] });
      b.add("glow", put(ball(0.036, 8), { scale: [1, 1.9, 1] }), "#ffd27a", {
        at: [-0.32, 0.635, -0.4],
      });
      b.worn("stool", { at: [0.34, 0, -0.3], turn: [0, 0.5, 0] });
      b.add("iron", tube(0.05, 0.045, 0.1, 10), LIGHT_IRON, {
        at: [0.3, 0.05, 0.12],
        turn: [0, 0.4, 1.5],
      });
      web(b, [-0.62, 1.9, -0.78], [0.6, 0.1, 0], [0, -0.55, 0.2]);
      stones(b, 5, 0.6, 0.05, 964);
    },
  },
};
