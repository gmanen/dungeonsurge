/**
 * What the people who used this place left behind, long ago: the racks, tombs
 * and cages that make a room worth poking around in.
 */
import { ball, bend, box, cone, limb, put, ring, rock, scatter, tube, turned } from "../shapes.ts";
import {
  BONE,
  CLOTH,
  DARK_OAK,
  DARK_STONE,
  GOLD,
  IRON,
  LIGHT_IRON,
  OAK,
  PALE,
  PALE_WOOD,
  STONE,
  bone,
  book,
  candle,
  sheet,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const RUST = "#8a5238";
const CLAY = "#b06a44";
const MOSS = "#6c7a45";

const urn = (b: SceneryBuilder, x: number, z: number, s: number, color: string): void => {
  b.add(
    "plain",
    turned(
      [
        [0.001, 0],
        [0.13, 0],
        [0.25, 0.2],
        [0.26, 0.34],
        [0.13, 0.52],
        [0.12, 0.58],
        [0.17, 0.64],
        [0.13, 0.64],
        [0.09, 0.56],
      ],
      12,
    ),
    color,
    { at: [x, 0, z], scale: s },
  );
  b.add("plain", ring(0.262, 0.014, 14), "#e0b080", {
    at: [x, 0.3 * s, z],
    turn: [Math.PI / 2, 0, 0],
    scale: s,
  });
};

export const RELICS: Readonly<Record<string, PropModel>> = {
  "weapon-rack": {
    wall: true,
    variants: 2,
    build(b, variant) {
      for (const x of [-0.62, 0.62]) {
        b.add("wood", box(0.1, 1.3, 0.1), DARK_OAK, { at: [x, 0.65, -0.3] });
        b.add("wood", box(0.12, 0.08, 0.6), DARK_OAK, { at: [x, 0.05, -0.1] });
      }
      for (const y of [0.45, 1.1]) b.add("wood", box(1.4, 0.09, 0.09), OAK, { at: [0, y, -0.24] });
      // Swords gone to rust, a spear, gaps where the good ones were.
      for (const [x, lean] of [
        [-0.42, 0.05],
        [-0.16, -0.06],
      ] as const) {
        b.add("plain", box(0.075, 0.86, 0.025), RUST, {
          at: [x, 0.6, -0.14],
          turn: [-0.12, 0, lean],
        });
        b.add("plain", box(0.26, 0.05, 0.05), IRON, { at: [x, 1.04, -0.19], turn: [0, 0, lean] });
        b.add("wood", tube(0.025, 0.025, 0.2, 6), DARK_OAK, { at: [x, 1.16, -0.2] });
      }
      b.add("wood", tube(0.026, 0.026, 1.7, 6), PALE_WOOD, {
        at: [0.3, 0.88, -0.14],
        turn: [-0.1, 0, -0.1],
      });
      b.add("plain", cone(0.06, 0.26, 4), LIGHT_IRON, {
        at: [0.39, 1.84, -0.23],
        turn: [-0.1, 0, -0.1],
      });
      if (variant) {
        b.add("wood", put(tube(0.28, 0.28, 0.05, 16), { turn: [Math.PI / 2, 0, 0] }), OAK, {
          at: [0.42, 0.29, 0.12],
          turn: [-0.45, 0, 0],
        });
        b.add("plain", ring(0.28, 0.03, 18), RUST, { at: [0.42, 0.29, 0.14], turn: [-0.45, 0, 0] });
        b.add("plain", ball(0.07, 8), IRON, { at: [0.42, 0.31, 0.17] });
      } else
        b.add("plain", box(0.075, 0.8, 0.025), RUST, {
          at: [0.3, 0.03, 0.3],
          turn: [Math.PI / 2, 0, 1.2],
        });
      web(b, [-0.6, 1.1, -0.18], [0.7, 0, 0.02], [0, -0.62, 0.04]);
    },
  },
  cage: {
    variants: 2,
    build(b, variant) {
      b.add("plain", tube(0.5, 0.52, 0.07, 14), IRON, { at: [0, 0.05, 0] });
      for (const y of [0.75, 1.45])
        b.add("plain", ring(0.48, 0.025, 20), IRON, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 12; i++) {
        // Some bars are gone from the open side.
        if (variant && (i === 2 || i === 3)) continue;
        const a = (i / 12) * Math.PI * 2;
        b.add("plain", tube(0.02, 0.02, 1.4, 5), i % 4 ? IRON : RUST, {
          at: [Math.cos(a) * 0.48, 0.75, Math.sin(a) * 0.48],
        });
        b.add("plain", tube(0.018, 0.018, 0.58, 5), IRON, {
          at: [Math.cos(a) * 0.24, 1.62, Math.sin(a) * 0.24],
          turn: [-Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95],
        });
      }
      b.add("plain", ring(0.1, 0.028, 12), IRON, { at: [0, 1.88, 0] });
      // Whoever was in there still is.
      skull(b, 0.05, 0.52, 0.02, 0.6);
      for (let i = 0; i < 5; i++)
        b.add("plain", ring(0.13 - i * 0.008, 0.016, 10, Math.PI * 1.5), BONE, {
          at: [-0.04, 0.4 - i * 0.055, -0.03],
          turn: [Math.PI / 2 + 0.2, 0, 0.6],
        });
      bone(b, 0.34, { at: [0.16, 0.12, 0.2], turn: [Math.PI / 2, 0.8, 0] });
      bone(b, 0.32, { at: [-0.2, 0.12, 0.18], turn: [Math.PI / 2, -0.5, 0] });
    },
  },
  sarcophagus: {
    wall: true,
    variants: 2,
    build(b, variant) {
      b.add("stone", box(1.5, 0.12, 0.92), DARK_STONE, { at: [0, 0.06, 0] });
      for (const z of [-0.34, 0.34])
        b.add("stone", box(1.32, 0.52, 0.1), STONE, { at: [0, 0.38, z] });
      for (const x of [-0.61, 0.61])
        b.add("stone", box(0.1, 0.52, 0.76), PALE, { at: [x, 0.38, 0] });
      for (let i = -1; i <= 1; i++)
        b.add("stone", box(0.26, 0.3, 0.03), DARK_STONE, { at: [i * 0.4, 0.38, 0.395] });
      b.add("plain", box(1.12, 0.02, 0.6), "#191420", { at: [0, 0.5, 0] });
      skull(b, -0.36, 0.54, 0.0, 0.5);
      bone(b, 0.4, { at: [0.05, 0.53, 0.08], turn: [Math.PI / 2, 1.4, 0] });
      if (variant) {
        // The lid broke in two when somebody got in, or out.
        b.add("stone", box(0.66, 0.13, 0.84), PALE, {
          at: [0.36, 0.72, -0.03],
          turn: [0, 0.12, 0.03],
        });
        b.add("stone", box(0.7, 0.13, 0.82), PALE, {
          at: [-0.5, 0.3, 0.68],
          turn: [0.95, 0.25, 0.1],
        });
      } else {
        b.add("stone", box(1.4, 0.13, 0.84), PALE, { at: [0.2, 0.71, -0.2], turn: [0, 0.3, 0] });
        b.add("stone", box(0.09, 0.05, 0.6), STONE, { at: [0.2, 0.79, -0.2], turn: [0, 0.3, 0] });
        b.add("stone", box(0.4, 0.05, 0.09), STONE, { at: [0.05, 0.79, -0.15], turn: [0, 0.3, 0] });
      }
      stones(b, 7, 0.9, 0.09, 201 + variant);
      web(b, [0.66, 0.64, 0.39], [-0.55, 0, 0.02], [0.02, -0.5, 0.08]);
    },
  },
  well: {
    build(b) {
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 11; i++) {
          const a = ((i + row * 0.5) / 11) * Math.PI * 2;
          if (row === 2 && i > 7) continue;
          b.add("stone", box(0.33, 0.2, 0.2), (i + row) % 3 ? STONE : PALE, {
            at: [Math.cos(a) * 0.58, 0.11 + row * 0.205, Math.sin(a) * 0.58],
            turn: [(scatter(i, row, 211) - 0.5) * 0.12, Math.PI / 2 - a, 0],
          });
        }
      b.add("plain", tube(0.5, 0.5, 0.02, 18), "#16243a", { at: [0, 0.3, 0] });
      b.add("plain", ring(0.3, 0.008, 20), "#4a7090", {
        at: [0.06, 0.315, 0],
        turn: [Math.PI / 2, 0, 0],
      });
      for (const x of [-0.62, 0.62])
        b.add("wood", box(0.1, 1.55, 0.1), DARK_OAK, { at: [x, 0.78, 0] });
      b.add("wood", tube(0.06, 0.06, 1.4, 8), OAK, {
        at: [0, 1.45, 0],
        turn: [0, 0, Math.PI / 2 + 0.05],
      });
      b.add("plain", tube(0.09, 0.09, 0.34, 10), PALE_WOOD, {
        at: [0, 1.45, 0],
        turn: [0, 0, Math.PI / 2 + 0.05],
      });
      b.add("plain", tube(0.012, 0.012, 0.6, 5), "#cdb58a", { at: [0.08, 1.13, 0.06] });
      b.add("wood", tube(0.14, 0.11, 0.22, 10), OAK, {
        at: [0.08, 0.76, 0.06],
        turn: [0.1, 0, 0.12],
      });
      stones(b, 5, 0.95, 0.12, 213);
    },
  },
  urns: {
    variants: 2,
    build(b, variant) {
      urn(b, -0.24, -0.16, 1.15, CLAY);
      urn(b, 0.3, -0.05, 0.85, "#8d7a86");
      if (variant) urn(b, -0.05, 0.36, 0.6, "#c08a50");
      // One that broke, and its shards.
      for (let i = 0; i < 8; i++)
        b.add("plain", box(0.13, 0.014, 0.1), i % 3 ? CLAY : "#8d5638", {
          at: [0.12 + scatter(i, 221) * 0.5, 0.03, 0.12 + scatter(i, 222) * 0.4],
          turn: [scatter(i, 223) * 0.7, scatter(i, 224) * 6, scatter(i, 225) * 0.7],
        });
      web(b, [-0.36, 0.62, 0.02], [0.62, -0.12, 0.1], [0.05, -0.5, 0.2]);
    },
  },
  lectern: {
    wall: true,
    build(b) {
      b.add("stone", box(0.6, 0.12, 0.5), DARK_STONE, { at: [0, 0.06, 0] });
      b.add("wood", box(0.18, 0.86, 0.18), DARK_OAK, { at: [0, 0.52, 0] });
      b.add("wood", box(0.74, 0.06, 0.52), OAK, { at: [0, 1.02, 0], turn: [0.45, 0, 0] });
      b.add("wood", box(0.74, 0.08, 0.05), DARK_OAK, { at: [0, 0.93, 0.25], turn: [0.45, 0, 0] });
      // An open book, its pages curling.
      for (const s of [-1, 1]) {
        b.add("plain", box(0.27, 0.02, 0.36), "#6a2c30", {
          at: [s * 0.14, 1.06, 0],
          turn: [0.45, 0, s * 0.05],
        });
        b.add("plain", box(0.25, 0.04, 0.33), "#efe2bd", {
          at: [s * 0.13, 1.09, 0],
          turn: [0.45, 0, s * 0.12],
        });
        for (let i = 0; i < 4; i++)
          b.add("plain", box(0.17, 0.006, 0.012), "#6b5a4a", {
            at: [s * 0.13, 1.155 - i * 0.027, -0.075 + i * 0.056],
            turn: [0.45, 0, s * 0.12],
          });
      }
      candle(b, 0.42, 0, 0.3, 0.2);
      candle(b, 0.34, 0, 0.4, 0.1);
      book(b, "#2f5a7a", { at: [-0.4, 0.03, 0.34], turn: [0, 0.8, Math.PI / 2] });
      b.add("plain", box(0.2, 0.008, 0.26), "#e6d8b0", {
        at: [-0.12, 0.012, 0.52],
        turn: [0, 0.5, 0],
      });
      web(b, [-0.09, 0.9, 0.1], [-0.3, 0.05, 0.02], [0.0, -0.4, 0.02]);
    },
  },
  cocoons: {
    variants: 2,
    build(b, variant) {
      const silk = "#d8d6dc";
      for (const [x, z, s, lean] of [
        [-0.1, -0.05, 1, 0.12],
        [0.38, 0.2, 0.62, -0.3],
        [-0.42, 0.3, 0.45, 0.35],
      ] as const) {
        if (variant && s === 0.62) continue;
        b.add(
          "plain",
          bend(ball(0.3, 11), (v) => {
            v.y *= 1.75;
            const pinch = 1 + Math.sin(v.y * 14) * 0.07;
            v.x *= pinch;
            v.z *= pinch;
          }),
          silk,
          { at: [x, 0.42 * s, z], scale: s, turn: [0, 0, lean] },
        );
        for (let i = 0; i < 5; i++)
          b.add("plain", ring(0.27, 0.012, 12), "#f2f0f6", {
            at: [x - lean * (i - 2) * 0.12 * s, (0.2 + i * 0.12) * s, z],
            turn: [Math.PI / 2 + (i % 2 ? 0.3 : -0.25), lean, 0],
            scale: s,
          });
      }
      // A hand of bones that did not make it out.
      if (variant) bone(b, 0.26, { at: [0.2, 0.3, 0.2], turn: [0.9, 0.6, 0.4] });
      web(b, [-0.1, 0.03, -0.05], [0.85, 0, 0.1], [-0.1, 0, 0.8]);
      web(b, [-0.1, 0.03, -0.05], [-0.8, 0, -0.1], [0.1, 0, -0.75]);
      web(b, [-0.1, 0.03, -0.05], [-0.1, 0, 0.8], [-0.8, 0, -0.1]);
    },
  },
  "fallen-pillar": {
    variants: 2,
    build(b, variant) {
      b.add("stone", box(0.5, 0.3, 0.5), DARK_STONE, {
        at: [-0.58, 0.15, -0.1],
        turn: [0, 0.2, 0],
      });
      for (let i = 0; i < 3; i++)
        b.add(
          "stone",
          put(tube(0.29, 0.29, 0.44, 10), { turn: [0, 0, Math.PI / 2] }),
          i % 2 ? STONE : PALE,
          {
            at: [-0.32 + i * 0.5, 0.29 - i * 0.015, (scatter(i, 231 + variant) - 0.5) * 0.2],
            turn: [0, (scatter(i, 233 + variant) - 0.5) * 0.5, i ? -0.05 : 0.3],
          },
        );
      b.add("stone", box(0.2, 0.62, 0.62), STONE, {
        at: [0.96, 0.28, 0.12],
        turn: [0.3, 0.3, 0.25],
      });
      stones(b, 11, 0.85, 0.14, 235 + variant);
      b.add("plain", rock(0.2, 1), MOSS, { at: [0.12, 0.5, 0.02], scale: [1.4, 0.25, 0.8] });
    },
  },
  mushrooms: {
    variants: 3,
    build(b, variant) {
      const cap = ["#b8503c", "#8a6cb0", "#c89a4c"][variant] ?? "#b8503c";
      for (let i = 0; i < 9; i++) {
        const a = scatter(i, 241 + variant) * Math.PI * 2;
        const d = scatter(i, 242 + variant) * 0.42;
        const s = 0.5 + scatter(i, 243 + variant) * 0.9;
        const at = [Math.cos(a) * d, 0, Math.sin(a) * d] as const;
        b.add("plain", tube(0.028, 0.04, 0.2 * s, 7), "#e8dcc4", { at: [at[0], 0.1 * s, at[2]] });
        b.add(
          "plain",
          turned(
            [
              [0.001, 0.09],
              [0.06, 0.08],
              [0.12, 0.01],
              [0.11, -0.01],
              [0.03, 0.01],
            ],
            10,
          ),
          cap,
          {
            at: [at[0], 0.2 * s, at[2]],
            scale: s,
            turn: [(scatter(i, 244) - 0.5) * 0.4, 0, (scatter(i, 245) - 0.5) * 0.4],
          },
        );
      }
      b.add("plain", rock(0.4, 1), MOSS, { at: [0, 0, 0], scale: [1.2, 0.09, 1] });
      b.add("plain", rock(0.2, 1), MOSS, { at: [0.4, 0, 0.25], scale: [1.2, 0.12, 1] });
    },
  },
  pallet: {
    wall: true,
    variants: 2,
    build(b, variant) {
      // Where somebody slept: straw on boards, a rag of a blanket.
      for (let i = 0; i < 4; i++)
        b.add("wood", box(1.42, 0.05, 0.17), i % 2 ? OAK : DARK_OAK, {
          at: [(scatter(i, 251) - 0.5) * 0.1, 0.09, -0.32 + i * 0.21],
        });
      for (const x of [-0.5, 0.5])
        b.add("wood", box(0.1, 0.07, 0.84), DARK_OAK, { at: [x, 0.035, 0] });
      b.add("plain", box(1.26, 0.09, 0.68), "#b99a54", { at: [0, 0.16, 0] });
      for (let i = 0; i < 26; i++)
        b.add("plain", box(0.3, 0.012, 0.016), i % 2 ? "#d8b868" : "#a5853f", {
          at: [
            (scatter(i, 252) - 0.5) * 1.5,
            0.06 + scatter(i, 253) * 0.15,
            (scatter(i, 254) - 0.5) * 0.95,
          ],
          turn: [0, scatter(i, 255) * 3, (scatter(i, 256) - 0.5) * 0.4],
        });
      b.add(
        "plain",
        bend(box(0.72, 0.03, 0.8), (v) => {
          if (Math.abs(v.z) > 0.35) v.y -= 0.1;
        }),
        variant ? "#5a5470" : CLOTH,
        { at: [0.22, 0.235, 0.03], turn: [0, 0.12, 0] },
      );
      b.add("plain", ball(0.16, 9), "#a89070", { at: [-0.5, 0.25, 0], scale: [0.8, 0.45, 1.3] });
      b.add(
        "plain",
        turned(
          [
            [0.05, 0],
            [0.06, 0.02],
            [0.05, 0.12],
            [0.065, 0.13],
          ],
          9,
        ),
        variant ? GOLD : LIGHT_IRON,
        {
          at: [-0.62, 0.06, 0.52],
          turn: [0, 0, 1.45],
        },
      );
    },
  },
  "fallen-beams": {
    variants: 2,
    build(b, variant) {
      // Part of the ceiling's timber, come down with what it carried.
      for (let i = 0; i < 4; i++)
        b.add("wood", box(0.18, 0.18, 1.35 + scatter(i, 261) * 0.3), i % 2 ? DARK_OAK : OAK, {
          at: [(i - 1.5) * 0.28, 0.16 + (i % 3) * 0.17, (scatter(i, 262 + variant) - 0.5) * 0.3],
          turn: [
            (scatter(i, 263 + variant) - 0.4) * 0.6,
            (scatter(i, 264 + variant) - 0.5) * 1.8,
            0.1,
          ],
        });
      for (const [x, y] of [
        [-0.3, 0.45],
        [0.25, 0.35],
      ] as const)
        b.add("plain", limb(0.016, 0.004, 0.16, 5), IRON, {
          at: [x, y + 0.14, 0.2],
          turn: [0, 0, 0.4],
        });
      stones(b, 12, 0.8, 0.17, 265 + variant);
      b.add(
        "plain",
        sheet(
          [
            [-0.4, 0.42, 0.5],
            [0.3, 0.5, 0.42],
            [0.1, 0.03, 0.86],
          ],
          [0, 0.7, 0.7],
        ),
        "#6d6478",
      );
      web(b, [-0.35, 0.62, 0], [0.75, 0.05, 0.1], [0.05, -0.45, 0.4]);
    },
  },
};
