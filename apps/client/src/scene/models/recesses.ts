/**
 * What is found in the recesses of corridors (recesses.ts). The opening is
 * towards +z, the wall at its back near z = -0.85, and it is about 1.3 wide.
 */
import { ball, bend, box, limb, lumps, put, ring, scatter, tube } from "../shapes.ts";
import { PROP_MODELS } from "./props.ts";
import { cocoon } from "./relics.ts";
import {
  bone,
  book,
  candle,
  chunk,
  DARK_STONE,
  GOLD,
  IRON,
  LIGHT_IRON,
  moss,
  orb,
  PALE,
  sheet,
  skull,
  STONE,
  stain,
  stones,
  WARM_STONE,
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

/** As high as the walls of a tall room (dungeon.ts). */
const TALL = 4.8;
/** The arch in a tall wall: half its width, where it springs from, and how far out the wall's face is. */
const HALF = 0.8;
const SPRING = 1.75;
const FACE = 0.7;

/** A tall wall carried over a recess by an arch, dark between and behind its stones. */
export const TALL_ARCH: PropModel = {
  build(b) {
    const wide = 1.12;
    const dark = "#1a1315";
    // The mortar: from the arch's edge up to the wall's.
    const n = 16;
    const rim = (i: number): [number, number] => {
      const a = (i / n) * Math.PI;
      return [Math.cos(a) * (HALF + 0.1), SPRING + Math.sin(a) * (HALF + 0.1)];
    };
    const z = FACE - 0.05;
    const deep = z - 0.4;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = rim(i);
      const [bx, by] = rim(i + 1);
      const face = [
        [ax, ay, z],
        [bx, by, z],
        [bx, TALL, z],
        [ax, ay, z],
        [bx, TALL, z],
        [ax, TALL, z],
      ] as const;
      b.add("plain", sheet(face, [0, 0, 1]), dark);
      // Its underside, back into the wall.
      const under = [
        [ax, ay, z],
        [bx, by, z],
        [bx, by, deep],
        [ax, ay, z],
        [bx, by, deep],
        [ax, ay, deep],
      ] as const;
      b.add("plain", sheet(under, [0, -1, 0]), "#4a3c36");
    }
    const block = (x0: number, x1: number, y0: number, y1: number, salt: number): void => {
      if (x1 - x0 < 0.07 || y1 - y0 < 0.05) return;
      const tone = [WARM_STONE, STONE, WARM_STONE, PALE][
        Math.floor(scatter(salt, 971) * 4)
      ] as string;
      b.add("stone", box(x1 - x0 - 0.016, y1 - y0 - 0.016, 0.3), tone, {
        at: [(x0 + x1) / 2, (y0 + y1) / 2, FACE - 0.14 + scatter(salt, 972) * 0.035],
      });
    };
    const course = 0.4;
    for (let row = 0; row * course < TALL - 0.17; row++) {
      const y0 = row * course;
      const y1 = Math.min(TALL - 0.17, y0 + course);
      // They run in under the ring of the arch, but not into its opening.
      const across = (r: number, y: number) =>
        Math.sqrt(Math.max(0, r * r - Math.max(0, y - SPRING) ** 2));
      const inside =
        y1 < SPRING + 0.3
          ? HALF - 0.02
          : Math.max(across(HALF + 0.06, y0), across(HALF + 0.22, y1));
      if (inside > 0) {
        block(-wide, -inside, y0, y1, row * 3);
        block(inside, wide, y0, y1, row * 3 + 1);
        continue;
      }
      const cut = -0.35 + scatter(row, 973) * 0.7;
      const from = row % 2 ? -wide : -wide + 0.3;
      block(-wide, from, y0, y1, row * 3 + 2);
      block(from, cut, y0, y1, row * 3);
      block(cut, wide, y0, y1, row * 3 + 1);
    }
    for (let i = 0; i < 11; i++) {
      const a = ((i + 0.5) / 11) * Math.PI;
      const key = i === 5;
      const r = HALF + 0.17 - (i === 7 ? 0.035 : 0);
      const wedge = box(
        ((HALF + 0.17) * Math.PI) / 11 - 0.015,
        key ? 0.44 : 0.34,
        key ? 0.5 : 0.42,
      );
      b.add("stone", wedge, i % 2 ? STONE : PALE, {
        at: [Math.cos(a) * r, SPRING + Math.sin(a) * r, FACE - 0.02],
        turn: [0, 0, a - Math.PI / 2],
      });
    }
    for (const [x, w] of [
      [-0.74, 0.74],
      [0.02, 0.76],
      [0.76, 0.7],
    ] as const)
      b.add("stone", box(w, 0.17, 0.44), PALE, { at: [x, TALL - 0.085, FACE - 0.12] });
    // Over the recess lies the rock.
    b.add("plain", box(wide * 2, 0.04, 1.7), "#0c090b", { at: [0, TALL - 0.12, FACE - 1.1] });
    for (let i = 0; i < 26; i++)
      b.add("stone", chunk(980 + i), i % 3 ? "#2b2526" : "#393130", {
        at: [
          (((i * 5) % 13) / 12 - 0.5) * wide * 1.8 + (scatter(i, 981) - 0.5) * 0.15,
          TALL - 0.13,
          FACE - 0.42 - scatter(i, 982) * 1.35,
        ],
        turn: [scatter(i, 983) * 3, scatter(i, 984) * 6, 0],
        scale: 0.5 + scatter(i, 985) * 0.35,
      });
  },
};

/** The same arch, shut with iron bars: one is bent, as if something had wanted out. */
const BARRED_ARCH: PropModel = {
  build(b) {
    TALL_ARCH.build(b, 0);
    const z = FACE - 0.16;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 2 * HALF;
      const top = SPRING + Math.sqrt(HALF * HALF - x * x);
      const bent = i === 4;
      if (bent) {
        b.add("iron", limb(0.026, 0.03, 0.8, 7), LIGHT_IRON, {
          at: [x, 0.4, z],
          turn: [0.24, 0, 0.1],
        });
        b.add("iron", limb(0.026, 0.026, top - 0.72, 7), LIGHT_IRON, {
          at: [x, (top + 0.72) / 2, z],
          turn: [-0.08, 0, -0.03],
        });
        continue;
      }
      b.add("iron", tube(0.026, 0.028, top, 8), i % 2 ? IRON : LIGHT_IRON, { at: [x, top / 2, z] });
    }
    for (const y of [0.32, 1.12, SPRING - 0.02]) {
      b.add("iron", box(HALF * 2, 0.07, 0.035), IRON, { at: [0, y, z + 0.02] });
      for (let i = 0; i < n; i++)
        b.add("iron", ball(0.03, 8), LIGHT_IRON, {
          at: [((i + 0.5) / n - 0.5) * 2 * HALF, y, z + 0.045],
        });
    }
    // Its lock.
    b.add("iron", box(0.2, 0.26, 0.09), IRON, { at: [-0.02, 1.0, z + 0.06] });
    b.add("iron", ring(0.05, 0.014, 12), LIGHT_IRON, { at: [-0.02, 1.02, z + 0.115] });
  },
};

/** The same arch, spun shut, with a way in below that is just too small. */
const WEBBED_ARCH: PropModel = {
  build(b) {
    TALL_ARCH.build(b, 0);
    orb(b, [0.06, 1.5, FACE - 0.02], [0.8, 0.05, 0], [-0.04, 0.98, 0], "#435a57", 1);
    orb(b, [-0.18, 1.1, FACE - 0.3], [0.62, -0.1, 0], [0.1, 0.7, 0], "#2c3d3b", 2);
    web(b, [-HALF, 0.02, FACE], [0, 1.1, 0], [0.7, 0, 0.05]);
    web(b, [HALF, 0.02, FACE - 0.05], [0, 0.9, 0], [-0.6, 0, 0.05]);
    // Over the stones too, up to where nobody dusts.
    web(b, [-1.1, 3.6, FACE + 0.06], [0.05, -1.2, 0.02], [1.1, -0.1, 0.02]);
    web(b, [1.1, 3.2, FACE + 0.06], [-0.05, -1, 0.02], [-0.9, 0.1, 0.02]);
  },
};

export const RECESS_MODELS: Record<string, PropModel> = {
  /** A bricked-up doorway, knocked through from the other side (tools/props/cellars.py). */
  "broken-wall": { wall: true, build: (b) => void b.worn("broken-wall") },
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
  /** A reading place behind an arch: shelves to the back, a lantern on a pile of books. */
  "book-arch": {
    wall: true,
    front: TALL_ARCH,
    flames: [{ at: [0.2, 0.62, 0.15], size: 0.6, covered: true, reach: 5 }],
    build(b) {
      b.worn("bookcase-1", { at: [0, 0, -0.45] });
      for (let i = 0; i < 4; i++)
        book(b, i + 1, {
          at: [0.36 + (i % 2) * 0.03, 0.035 + i * 0.07, 0.08],
          turn: [0, i * 0.4 - 0.6, Math.PI / 2],
        });
      b.worn("lantern", { at: [0.36, 0.32, 0.1] });
      b.add("glow", put(ball(0.036, 8), { scale: [1, 1.9, 1] }), "#ffd27a", {
        at: [0.36, 0.435, 0.1],
      });
      candle(b, -0.35, 0, 0.3, 0.14);
      candle(b, -0.25, 0, 0.38, 0.07);
      wax(b, -0.3, 0.004, 0.34, 0.11);
    },
  },
  /** The captain's grave behind its bars. Whatever shines in there is not a flame. */
  "barred-tomb": {
    wall: true,
    front: BARRED_ARCH,
    flames: [{ at: [0, 0.95, -0.1], size: 1.15, covered: true, hue: "pale", reach: 6.4 }],
    build(b) {
      blindArch(b, 0.55, 1.45, 2);
      b.worn("sarcophagus-0", { at: [0, 0, -0.35], scale: 0.86 });
      skull(b, -0.3, 0.52, -0.2, 0.4);
      for (let i = 0; i < 7; i++)
        b.add("glow", ball(0.022, 8), "#b8efe4", {
          at: [
            (scatter(i, 981) - 0.5) * 0.9,
            0.7 + scatter(i, 982) * 0.7,
            -0.45 + scatter(i, 983) * 0.5,
          ],
        });
      stones(b, 6, 0.7, 0.07, 984);
    },
  },
  /** The dead on their shelves, and candles for them. */
  "burial-arch": {
    wall: true,
    front: TALL_ARCH,
    flames: [{ at: [-0.1, 0.55, 0.15], size: 0.55, covered: true, reach: 4.8 }],
    build(b) {
      b.add("plain", box(1.7, 2.4, 0.02), "#0e0a0d", { at: [0, 1.2, -0.82] });
      for (let row = 0; row < 3; row++) {
        const y = 0.34 + row * 0.56;
        b.add("stone", box(1.6, 0.12, 0.6), row % 2 ? PALE : WARM_STONE, { at: [0, y, -0.52] });
        for (const x of [-0.72, 0.72])
          b.add("stone", box(0.16, 0.44, 0.52), STONE, { at: [x, y + 0.28, -0.56] });
        if (row === 1) {
          // Somebody still lies here, wrapped.
          b.add("plain", limb(0.11, 0.14, 0.72, 10), "#a89a80", {
            at: [0.04, y + 0.17, -0.44],
            turn: [0, 0, Math.PI / 2],
          });
          skull(b, -0.46, y + 0.16, -0.38, 0.5);
          continue;
        }
        for (let i = 0; i < 4; i++)
          skull(
            b,
            -0.45 + i * 0.29,
            y + 0.15,
            -0.4 + scatter(i, 985 + row) * 0.08,
            (scatter(i, 986 + row) - 0.5) * 1.2,
          );
        for (let i = 0; i < 4; i++)
          bone(b, 0.42, {
            at: [-0.3 + i * 0.2, y + 0.09, -0.27],
            turn: [Math.PI / 2, 0, 1.2 + scatter(i, 987 + row) * 0.7],
          });
      }
      b.add("stone", box(1.5, 0.28, 0.5), DARK_STONE, { at: [0, 0.14, -0.5] });
      candle(b, -0.38, 0, 0.12, 0.17);
      candle(b, -0.24, 0, 0.22, 0.08);
      candle(b, 0.34, 0, 0.16, 0.12);
      wax(b, -0.32, 0.004, 0.16, 0.14);
      stones(b, 5, 0.6, 0.06, 988);
    },
  },
  /** Webs before a cold light, and somebody hanging head down in between. */
  "webbed-arch": {
    wall: true,
    front: WEBBED_ARCH,
    flames: [{ at: [0, 0.9, -0.35], size: 1.1, covered: true, hue: "pale", reach: 6 }],
    build(b) {
      blindArch(b, 0.55, 1.45, 3);
      b.add("cloth", cocoon(), "#75695c", {
        at: [0.12, 1.25, -0.1],
        turn: [0, 0.6, 0.06],
        scale: 1.05,
      });
      b.add("plain", limb(0.012, 0.007, 1, 5), "#857b70", { at: [0.1, 2.2, -0.1] });
      b.add("cloth", cocoon(), "#6d6156", {
        at: [-0.42, 0.28, -0.2],
        turn: [0, 2, 0.9],
        scale: 0.62,
      });
      orb(b, [0, 1.1, -0.6], [0.6, 0, 0], [0, 0.8, 0], "#3c5452", 3);
      PROP_MODELS["glowcaps"]?.build(b, 1);
    },
  },
  /** Gnawed right through the wall, and somebody is at home. */
  "rat-hole": {
    wall: true,
    build(b) {
      b.add("plain", box(1.4, 0.86, 0.02), "#080607", { at: [0, 0.43, -0.62] });
      // What still stands of the wall round the hole.
      for (let i = 0; i < 13; i++) {
        const a = (i / 12) * Math.PI;
        const r = 0.8 + scatter(i, 991) * 0.1;
        b.add("stone", chunk(992 + i), i % 3 ? STONE : PALE, {
          at: [Math.cos(a) * r, 0.1 + Math.sin(a) * r * 1.05, -0.42 + scatter(i, 993) * 0.16],
          turn: [scatter(i, 994) * 3, scatter(i, 995) * 6, scatter(i, 996) * 3],
          scale: 0.34 + scatter(i, 997) * 0.16,
        });
      }
      for (const [x, y, wide] of [
        [-0.22, 0.2, 0.05],
        [0.12, 0.34, 0.045],
        [0.3, 0.14, 0.04],
      ] as const)
        for (const side of [-1, 1])
          b.add("glow", ball(0.017, 8), "#ff6a3a", { at: [x + side * wide, y + 0.12, -0.56] });
      for (let i = 0; i < 5; i++)
        bone(b, 0.24 + scatter(i, 998) * 0.2, {
          at: [(scatter(i, 999) - 0.5) * 1.1, 0.03, 0.05 + scatter(i, 1000) * 0.6],
          turn: [Math.PI / 2, 0, scatter(i, 1001) * 3],
        });
      stones(b, 13, 0.85, 0.13, 1002);
      stain(b, [0, 0.006, 0.15], [0.8, 0, 0], [0, 0, 0.75], "#3c342c");
    },
  },
  /** Dug by somebody who knew what lay on this side: props, a lintel, the earth still heaped. */
  "dug-way": {
    wall: true,
    flames: [{ at: [0.1, 1.15, -0.1], size: 0.75, covered: true, reach: 5.4 }],
    build(b) {
      b.add("plain", box(1.3, 1.46, 0.02), "#0a0708", { at: [0, 0.73, -0.78] });
      for (const [x, lean] of [
        [-0.56, 0.05],
        [0.55, -0.07],
      ] as const)
        b.add("wood", box(0.15, 1.62, 0.15), x < 0 ? "#79583c" : "#5a412e", {
          at: [x, 0.8, -0.2],
          turn: [0, 0.2, lean],
        });
      b.add("wood", box(1.5, 0.17, 0.17), "#79583c", {
        at: [0.02, 1.66, -0.2],
        turn: [0, 0.03, 0.035],
      });
      b.add("wood", box(1.3, 0.05, 0.2), "#5a412e", {
        at: [0, 1.79, -0.36],
        turn: [0.1, 0, -0.03],
      });
      // The lantern on its nail.
      b.add("iron", limb(0.01, 0.01, 0.26, 5), IRON, { at: [0.12, 1.46, -0.06] });
      b.worn("lantern", { at: [0.12, 1.06, -0.06] });
      b.add("glow", put(ball(0.036, 8), { scale: [1, 1.9, 1] }), "#ffd27a", {
        at: [0.12, 1.175, -0.06],
      });
      for (let i = 0; i < 12; i++)
        b.add("stone", chunk(1031 + i), i % 3 ? DARK_STONE : STONE, {
          at: [
            (scatter(i, 1032) - 0.5) * 1.25,
            0.06 + scatter(i, 1033) * 0.16,
            -0.62 + scatter(i, 1034) * 0.35,
          ],
          turn: [scatter(i, 1035) * 3, scatter(i, 1036) * 6, 0],
          scale: 0.26 + scatter(i, 1037) * 0.3,
        });
      // A pick, left leaning.
      b.add("wood", box(0.045, 0.92, 0.045), "#94714e", {
        at: [-0.36, 0.46, 0.02],
        turn: [-0.24, 0, 0.16],
      });
      b.add("iron", limb(0.034, 0.008, 0.32, 6), LIGHT_IRON, {
        at: [-0.58, 0.87, -0.1],
        turn: [0, 0, 1.36],
      });
      b.add("iron", limb(0.034, 0.012, 0.28, 6), LIGHT_IRON, {
        at: [-0.3, 0.9, -0.1],
        turn: [0, 0, -1.3],
      });
      stones(b, 13, 0.8, 0.1, 1038);
      stain(b, [0, 0.006, 0.1], [0.85, 0, 0], [0, 0, 0.8], "#3c342c");
    },
  },
  /** A bed in the wall, dry and out of the draught. */
  "bunk-recess": {
    wall: true,
    flames: [{ at: [0.42, 0.95, 0.05], size: 0.6, covered: true, reach: 4.6 }],
    build(b) {
      blindArch(b, 0.5, 1.4, 5);
      b.add("stone", box(1.42, 0.42, 0.78), WARM_STONE, { at: [0, 0.21, -0.42] });
      const fur = (wide: number, deep: number, salt: number) =>
        bend(box(wide, 0.06, deep), (v) => {
          v.y += lumps(v.x * 6, 0, v.z * 6, salt) * 0.05;
          v.x *= 1 + lumps(0, 0, v.z * 9, salt) * 0.08;
        });
      b.add("cloth", fur(1.24, 0.72, 1041), "#6a4a30", { at: [-0.04, 0.45, -0.4] });
      b.add("cloth", fur(0.8, 0.76, 1042), "#8a5648", {
        at: [0.18, 0.5, -0.38],
        turn: [0, 0.08, 0],
      });
      b.add("cloth", put(ball(0.15, 16), { scale: [1, 0.6, 1.9] }), "#b8a888", {
        at: [-0.5, 0.56, -0.42],
        turn: [0, 0.1, 0],
      });
      candle(b, 0.56, 0.42, -0.1, 0.13);
      wax(b, 0.56, 0.424, -0.1, 0.09);
      // A shelf over it, with what one wants at night.
      b.add("wood", box(0.85, 0.045, 0.2), "#79583c", { at: [0.05, 1.22, -0.68] });
      book(b, 2, { at: [-0.2, 1.27, -0.66], turn: [0, 0.3, Math.PI / 2] });
      b.add("iron", tube(0.06, 0.05, 0.11, 10), GOLD, { at: [0.22, 1.3, -0.66] });
      stones(b, 4, 0.6, 0.05, 1043);
    },
  },
};
