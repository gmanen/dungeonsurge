/**
 * The furniture of the dungeon, by the model names in props.json, and the
 * dressing the client adds by itself: banners, chains, niches, pebbles.
 * Everything stands on the origin, its front towards +z (against a wall, its
 * back to it). A model may differ by `variant`, so that two heaps of rubble
 * are not twins.
 */
import {
  ball,
  bend,
  box,
  cone,
  limb,
  put,
  ring,
  rock,
  scatter,
  tube,
  turned,
  type Placement,
} from "../shapes.ts";
import { RELICS } from "./relics.ts";
import {
  BONE,
  BOOKS,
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
  skull,
  stones,
  web,
  type Matter,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const chestBody = (b: SceneryBuilder, open: boolean, gold: boolean): void => {
  const wood = gold ? "#8a3a34" : OAK;
  const metal = gold ? GOLD : LIGHT_IRON;
  b.add("wood", box(0.86, 0.38, 0.54), wood, { at: [0, 0.22, 0] });
  for (const x of [-0.3, 0.3]) b.add("plain", box(0.08, 0.41, 0.57), metal, { at: [x, 0.22, 0] });
  b.add("plain", box(0.9, 0.05, 0.58), metal, { at: [0, 0.04, 0] });
  const lid = (m: Matter, wide: number, r: number, color: string, x: number) =>
    b.add(
      m,
      put(
        bend(tube(r, r, wide, 14), (v) => {
          if (v.z > 0) v.z *= 0.05;
        }),
        { turn: [0, 0, Math.PI / 2] },
      ),
      color,
      open
        ? { at: [x, 0.62, -0.32], turn: [Math.PI - 0.35, 0, 0] }
        : { at: [x, 0.41, 0], turn: [-Math.PI / 2, 0, 0] },
    );
  lid("wood", 0.86, 0.27, wood, 0);
  for (const x of [-0.3, 0.3]) lid("plain", 0.08, 0.285, metal, x);
  if (open) b.add("plain", box(0.74, 0.02, 0.42), "#1c1418", { at: [0, 0.415, 0] });
  else b.add("plain", box(0.13, 0.17, 0.05), GOLD, { at: [0, 0.38, 0.29] });
};

/** The torch alone, its bracket's ring around the origin's axis at `y`, `z`. */
const torch = (b: SceneryBuilder, y: number, z: number, lean: number): void => {
  b.add("wood", tube(0.06, 0.035, 0.52, 8), DARK_OAK, { at: [0, y, z], turn: [lean, 0, 0] });
  b.add("plain", ring(0.075, 0.018, 12), IRON, { at: [0, y + 0.02, z], turn: [Math.PI / 2, 0, 0] });
  b.add("glow", ball(0.075, 8), "#ff9a3a", { at: [0, y + 0.28, z + lean * 0.25] });
};

/** Where no wall can hold a torch: the stump of a column with the torch set in its top. */
const TORCH_POST: PropModel = {
  flames: [{ at: [0, 1.8, 0], size: 0.95 }],
  build(b) {
    b.add("stone", box(0.78, 0.2, 0.78), DARK_STONE, { at: [0, 0.1, 0] });
    for (let i = 0; i < 3; i++)
      b.add("stone", box(0.46, 0.33, 0.46), i % 2 ? STONE : PALE, {
        at: [(scatter(i, 171) - 0.5) * 0.05, 0.36 + i * 0.335, (scatter(i, 172) - 0.5) * 0.05],
        turn: [0, (scatter(i, 173) - 0.5) * 0.25, 0],
      });
    b.add("stone", box(0.2, 0.12, 0.3), PALE, { at: [-0.12, 1.24, 0.04], turn: [0, 0.3, 0.2] });
    b.add("plain", tube(0.12, 0.09, 0.14, 10), IRON, { at: [0, 1.25, 0] });
    torch(b, 1.45, 0, 0);
    stones(b, 5, 0.7, 0.09, 175);
  },
};

export const PROP_MODELS: Readonly<Record<string, PropModel>> = {
  ...RELICS,
  debris: {
    variants: 3,
    build(b, variant) {
      stones(b, 17, 0.72, 0.3, 10 + variant);
      for (let i = 0; i < 3; i++)
        b.add("wood", box(0.13, 0.11, 1.0 + scatter(i, variant, 9) * 0.4), DARK_OAK, {
          at: [(i - 1) * 0.3, 0.3 + i * 0.1, (scatter(i, variant, 11) - 0.5) * 0.4],
          turn: [0.45 - i * 0.35, scatter(i, variant, 10) * 3, 0.2],
        });
    },
  },
  rubble: {
    variants: 3,
    build: (b, variant) => stones(b, 9, 0.62, 0.15, 30 + variant),
  },
  table: {
    variants: 2,
    build(b, variant) {
      b.add("wood", put(box(0.74, 1.34, 0.07), { turn: [0, 0, Math.PI / 2] }), PALE_WOOD, {
        at: [0, 0.68, 0],
        turn: [-Math.PI / 2, 0, 0],
      });
      for (const x of [-0.56, 0.56])
        for (const z of [-0.26, 0.26])
          b.add("wood", box(0.09, 0.66, 0.09), DARK_OAK, { at: [x, 0.33, z] });
      b.add("wood", box(1.06, 0.07, 0.06), DARK_OAK, { at: [0, 0.2, 0] });
      if (variant === 0) {
        candle(b, 0.42, 0.72, -0.12, 0.13);
        b.add("plain", box(0.3, 0.012, 0.22), "#e6d8b0", {
          at: [-0.12, 0.725, 0.06],
          turn: [0, 0.4, 0],
        });
        book(b, BOOKS[0] as string, { at: [-0.42, 0.745, -0.1], turn: [0, 0.3, Math.PI / 2] });
        b.add(
          "plain",
          turned(
            [
              [0.04, 0],
              [0.05, 0.02],
              [0.03, 0.06],
              [0.055, 0.15],
            ],
            9,
          ),
          LIGHT_IRON,
          {
            at: [0.14, 0.72, 0.17],
          },
        );
      } else {
        b.add(
          "plain",
          turned(
            [
              [0.05, 0],
              [0.13, 0.06],
              [0.14, 0.09],
            ],
            12,
          ),
          "#8a5a3a",
          {
            at: [0.05, 0.72, 0],
          },
        );
        b.add("plain", box(0.05, 0.015, 0.3), LIGHT_IRON, {
          at: [-0.3, 0.73, 0.05],
          turn: [0, 0.6, 0],
        });
        b.add("plain", box(0.3, 0.42, 0.012), CLOTH, { at: [0.44, 0.53, 0.38] });
        b.add("plain", box(0.3, 0.012, 0.5), CLOTH, { at: [0.44, 0.725, 0.13] });
      }
      // A stool pulled out.
      b.add("wood", tube(0.17, 0.17, 0.06, 10), OAK, { at: [0.2, 0.4, 0.62] });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        b.add("wood", tube(0.025, 0.03, 0.4, 6), DARK_OAK, {
          at: [0.2 + Math.cos(a) * 0.12, 0.2, 0.62 + Math.sin(a) * 0.12],
          turn: [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15],
        });
      }
    },
  },
  bookcase: {
    wall: true,
    variants: 2,
    build(b, variant) {
      b.add("wood", box(1.3, 1.85, 0.06), DARK_OAK, { at: [0, 0.95, -0.2] });
      for (const x of [-0.66, 0.66])
        b.add("wood", box(0.08, 1.95, 0.46), OAK, { at: [x, 0.97, 0] });
      for (let shelf = 0; shelf < 5; shelf++) {
        const y = 0.1 + shelf * 0.44;
        b.add("wood", box(1.3, 0.06, 0.44), OAK, { at: [0, y, 0] });
        if (shelf === 4) break;
        for (let i = 0; i < 15; i++) {
          if (scatter(i, shelf, variant + 40) < 0.24) continue;
          const lean = scatter(i, shelf, variant + 41) < 0.2 ? 0.25 : 0;
          book(b, BOOKS[Math.floor(scatter(i, shelf, variant + 42) * BOOKS.length)] as string, {
            at: [-0.56 + i * 0.08, y + 0.15 + scatter(i, shelf, 3) * 0.03, 0.03],
            turn: [0, 0, lean],
            scale: [1.2, 0.9 + scatter(i, shelf, 5) * 0.4, 1.1],
          });
        }
      }
      b.add("wood", box(1.46, 0.1, 0.52), DARK_OAK, { at: [0, 1.98, 0] });
      skull(b, 0.35, 2.14, 0.06, 0.3);
      web(b, [-0.62, 1.9, 0.24], [0.8, 0, 0.02], [0, -0.8, 0.02]);
      if (variant) web(b, [0.62, 0.98, 0.24], [-0.5, 0, 0.02], [0, -0.45, 0.02]);
      // Books that fell and stayed.
      book(b, BOOKS[1] as string, { at: [-0.3, 0.03, 0.45], turn: [0, 0.5, Math.PI / 2] });
      book(b, BOOKS[4] as string, { at: [0.25, 0.03, 0.52], turn: [0, -0.9, Math.PI / 2] });
    },
  },
  crate: {
    variants: 4,
    build(b, variant) {
      const crate = (s: number, place: Placement) => {
        b.add("wood", box(s, s, s), PALE_WOOD, place);
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            b.add("wood", box(s * 0.13, s * 1.04, s * 0.13), DARK_OAK, {
              ...place,
              at: [
                (place.at?.[0] ?? 0) +
                  (x * Math.cos(place.turn?.[1] ?? 0) + z * Math.sin(place.turn?.[1] ?? 0)) *
                    s *
                    0.47,
                place.at?.[1] ?? 0,
                (place.at?.[2] ?? 0) +
                  (z * Math.cos(place.turn?.[1] ?? 0) - x * Math.sin(place.turn?.[1] ?? 0)) *
                    s *
                    0.47,
              ],
            });
        for (const y of [-1, 1])
          b.add("wood", box(s * 1.05, s * 0.12, s * 1.05), OAK, {
            ...place,
            at: [place.at?.[0] ?? 0, (place.at?.[1] ?? 0) + y * s * 0.45, place.at?.[2] ?? 0],
          });
      };
      if (variant === 3) {
        // Stove in: a corner still stands among its boards.
        b.add("wood", box(0.72, 0.1, 0.72), DARK_OAK, { at: [0, 0.06, 0], turn: [0, 0.2, 0] });
        b.add("wood", box(0.7, 0.5, 0.07), PALE_WOOD, {
          at: [-0.07, 0.34, -0.32],
          turn: [0, 0.2, 0],
        });
        b.add("wood", box(0.07, 0.34, 0.5), OAK, { at: [-0.37, 0.27, 0.02], turn: [0, 0.2, 0.12] });
        for (let i = 0; i < 6; i++)
          b.add("wood", box(0.13, 0.04, 0.62), i % 2 ? PALE_WOOD : OAK, {
            at: [0.1 + scatter(i, 141) * 0.4, 0.12 + i * 0.03, scatter(i, 142) * 0.6 - 0.1],
            turn: [scatter(i, 143) * 0.5 - 0.1, scatter(i, 144) * 3, scatter(i, 145) * 0.4 - 0.2],
          });
        return;
      }
      crate(0.72, { at: [variant === 2 ? 0 : -0.14, 0.38, -0.05], turn: [0, 0.15, 0] });
      if (variant === 0) crate(0.46, { at: [0.48, 0.25, 0.32], turn: [0, 0.7, 0] });
      if (variant === 2) web(b, [-0.36, 0.76, 0.32], [0.62, 0.01, 0.05], [0.02, -0.6, 0.12]);
      if (variant === 1) crate(0.5, { at: [-0.1, 1.02, -0.05], turn: [0, 0.55, 0] });
    },
  },
  barrel: {
    variants: 3,
    build(b, variant) {
      const barrel = (x: number, z: number, s: number) => {
        b.add(
          "wood",
          turned(
            [
              [0.001, 0],
              [0.27, 0],
              [0.34, 0.22],
              [0.36, 0.44],
              [0.34, 0.66],
              [0.27, 0.88],
              [0.25, 0.88],
              [0.24, 0.84],
              [0.001, 0.84],
            ],
            14,
          ),
          OAK,
          { at: [x, 0, z], scale: s },
        );
        for (const [r, y] of [
          [0.315, 0.13],
          [0.355, 0.34],
          [0.355, 0.54],
          [0.315, 0.75],
        ] as const)
          b.add("plain", tube(r, r, 0.045, 16), IRON, { at: [x, y * s, z], scale: s });
      };
      if (variant === 2) {
        // Burst: staves fallen outwards around its bottom and a loose hoop.
        b.add("wood", tube(0.28, 0.27, 0.07, 14), DARK_OAK, { at: [0, 0.04, 0] });
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const fallen = i % 3 !== 0;
          const stave = put(put(box(0.17, 0.8, 0.045), { at: [0, 0.4, 0] }), {
            turn: [fallen ? 1.3 + scatter(i, 151) * 0.2 : 0.18, 0, 0],
          });
          b.add("wood", stave, i % 2 ? OAK : PALE_WOOD, {
            at: [Math.sin(a) * 0.27, 0.05, Math.cos(a) * 0.27],
            turn: [0, a, 0],
          });
        }
        b.add("plain", ring(0.35, 0.02, 18), IRON, { at: [0.12, 0.2, 0.1], turn: [1.3, 0.2, 0] });
        return;
      }
      barrel(variant ? -0.2 : 0, variant ? -0.12 : 0, 1);
      if (variant) barrel(0.42, 0.3, 0.78);
    },
  },
  sack: {
    variants: 2,
    build(b, variant) {
      const sack = (x: number, z: number, s: number, lean: number) => {
        b.add(
          "plain",
          bend(ball(0.3, 12), (v) => {
            if (v.y < -0.12) v.y = -0.16;
            if (v.y > 0.16) {
              v.x *= 0.5;
              v.z *= 0.5;
            }
          }),
          "#b89868",
          { at: [x, 0.17 * s, z], scale: s, turn: [0, 0, lean] },
        );
        b.add("plain", cone(0.12, 0.14, 8), "#b89868", {
          at: [x - lean * 0.35, 0.52 * s, z],
          turn: [Math.PI, 0, lean],
          scale: s,
        });
        b.add("plain", ring(0.075, 0.02, 10), DARK_OAK, {
          at: [x - lean * 0.3, 0.46 * s, z],
          turn: [Math.PI / 2, lean, 0],
          scale: s,
        });
      };
      sack(0, 0, 1, 0.1);
      if (variant) sack(0.42, 0.16, 0.75, -0.25);
    },
  },
  bones: {
    variants: 2,
    build(b, variant) {
      for (let i = 0; i < 9; i++) {
        const a = scatter(i, variant, 51) * Math.PI * 2;
        const d = scatter(i, variant, 52) * 0.45;
        const l = 0.22 + scatter(i, variant, 53) * 0.2;
        bone(b, l, {
          at: [Math.cos(a) * d, 0.04 + (0.45 - d) * 0.22, Math.sin(a) * d],
          turn: [Math.PI / 2, scatter(i, variant, 54) * 6, 0],
        });
      }
      skull(b, 0.08, 0.2, 0.1, 0.4);
      skull(b, -0.3, 0.12, 0.22, -0.8);
    },
  },
  statue: {
    wall: true,
    build(b) {
      b.add("stone", box(0.95, 0.24, 0.95), DARK_STONE, { at: [0, 0.12, 0] });
      b.add("stone", box(0.76, 0.22, 0.76), STONE, { at: [0, 0.34, 0] });
      for (const x of [-0.13, 0.13])
        b.add("stone", limb(0.13, 0.1, 0.56, 9), PALE, { at: [x, 1.0, 0] });
      b.add(
        "stone",
        turned(
          [
            [0.3, 0.78],
            [0.22, 1.02],
            [0.21, 1.14],
            [0.3, 1.42],
            [0.24, 1.58],
            [0.09, 1.62],
            [0.001, 1.6],
          ],
          14,
        ),
        PALE,
        {
          scale: [1, 1, 0.72],
        },
      );
      for (const x of [-1, 1]) b.add("stone", ball(0.15, 9), PALE, { at: [x * 0.31, 1.5, 0] });
      b.add("stone", limb(0.09, 0.07, 0.44, 8), PALE, {
        at: [0.31, 1.44, 0.05],
        turn: [-0.5, 0, -0.35],
      });
      b.add("stone", limb(0.09, 0.08, 0.2, 8), PALE, {
        at: [-0.33, 1.44, 0],
        turn: [-0.3, 0, -0.2],
      });
      // Its greatsword, point down; its head lies at its feet.
      b.add("stone", box(0.1, 0.92, 0.04), STONE, { at: [0.06, 0.94, 0.34] });
      b.add("stone", box(0.36, 0.06, 0.07), STONE, { at: [0.06, 1.3, 0.34] });
      b.add("stone", ball(0.17, 10), PALE, { at: [-0.5, 0.15, 0.6], turn: [0.6, 0, 0.9] });
      stones(b, 5, 0.8, 0.1, 77);
      web(b, [0.42, 1.5, 0.12], [-0.12, -0.75, 0.24], [-0.55, -0.1, 0.18]);
    },
  },
  pillar: {
    variants: 3,
    build(b, variant) {
      b.add("stone", box(1.0, 0.2, 1.0), DARK_STONE, { at: [0, 0.1, 0] });
      b.add("stone", box(0.84, 0.18, 0.84), STONE, { at: [0, 0.29, 0] });
      // Stacked blocks, none quite over the last.
      const blocks = variant === 1 ? 3 : 4;
      for (let i = 0; i < blocks; i++)
        b.add("stone", box(0.62, 0.41, 0.62), i % 2 ? STONE : PALE, {
          at: [(scatter(i, 1) - 0.5) * 0.05, 0.6 + i * 0.425, (scatter(i, 2) - 0.5) * 0.05],
          turn: [0, (scatter(i, 3) - 0.5) * 0.12, 0],
        });
      if (variant === 1) {
        // Broken off: a splintered top, the rest of it on the floor.
        for (let i = 0; i < 5; i++)
          b.add("stone", cone(0.2, 0.3 + scatter(i, 161) * 0.35, 4), i % 2 ? STONE : PALE, {
            at: [(scatter(i, 162) - 0.5) * 0.36, 1.75, (scatter(i, 163) - 0.5) * 0.36],
            turn: [0.1, i, 0.15],
          });
        b.add("stone", box(0.46, 0.4, 0.5), PALE, { at: [0.56, 0.2, 0.5], turn: [0.3, 0.7, 0.2] });
        stones(b, 9, 0.95, 0.13, 92);
        return;
      }
      if (variant === 2) web(b, [0.32, 2.1, 0.34], [-0.6, 0, 0.03], [0.1, -0.7, 0.14]);
      b.add("stone", box(0.78, 0.14, 0.78), STONE, { at: [0, 2.17, 0] });
      b.add("stone", box(0.94, 0.16, 0.94), DARK_STONE, { at: [0, 2.32, 0] });
      stones(b, 5, 0.85, 0.09, 91);
    },
  },
  brazier: {
    flames: [{ at: [0, 0.95, 0], size: 1.25 }],
    build(b) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        b.add("plain", tube(0.03, 0.035, 0.86, 6), IRON, {
          at: [Math.cos(a) * 0.23, 0.4, Math.sin(a) * 0.23],
          turn: [-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3],
        });
      }
      b.add("plain", ring(0.2, 0.02, 14), IRON, { at: [0, 0.36, 0], turn: [Math.PI / 2, 0, 0] });
      b.add(
        "plain",
        turned(
          [
            [0.001, 0.62],
            [0.2, 0.64],
            [0.36, 0.76],
            [0.42, 0.9],
            [0.39, 0.9],
            [0.3, 0.8],
          ],
          14,
        ),
        IRON,
      );
      for (let i = 0; i < 9; i++)
        b.add("glow", rock(0.09), i % 3 ? "#ff7a22" : "#ffc04a", {
          at: [
            (scatter(i, 61) - 0.5) * 0.48,
            0.85 + scatter(i, 62) * 0.05,
            (scatter(i, 63) - 0.5) * 0.48,
          ],
        });
    },
  },
  candles: {
    flames: [
      { at: [0, 0.42, 0], size: 0.32 },
      { at: [-0.18, 0.28, 0.12], size: 0.26 },
      { at: [0.2, 0.32, 0.06], size: 0.26 },
    ],
    build(b) {
      b.add("stone", rock(0.36, 1), STONE, { at: [0, 0.03, 0], scale: [1.1, 0.3, 1] });
      candle(b, 0, 0.1, 0, 0.27);
      candle(b, -0.18, 0.08, 0.12, 0.15);
      candle(b, 0.2, 0.08, 0.06, 0.2);
      candle(b, 0.05, 0.08, 0.21, 0.09);
      b.add("plain", tube(0.1, 0.14, 0.03, 9), "#f0e4c4", { at: [0, 0.12, 0.02] });
    },
  },
  "wall-torch": {
    hung: { back: 0.705, standing: TORCH_POST },
    flames: [{ at: [0, 1.62, -0.42], size: 0.95 }],
    build(b) {
      b.add("plain", box(0.16, 0.42, 0.05), IRON, { at: [0, 1.2, -0.68] });
      b.add("plain", limb(0.028, 0.028, 0.3, 6), IRON, {
        at: [0, 1.28, -0.46],
        turn: [Math.PI / 2 - 0.35, 0, 0],
      });
      torch(b, 1.28, -0.45, 0.12);
    },
  },
  chest: {
    wall: true,
    build: (b) => chestBody(b, false, false),
    used: (b) => chestBody(b, true, false),
  },
  hoard: {
    wall: true,
    build(b) {
      b.add("stone", box(1.4, 0.16, 1.1), DARK_STONE, { at: [0, 0.08, 0] });
      chestBody(b, true, true);
      for (let i = 0; i < 60; i++) {
        const a = scatter(i, 71) * Math.PI * 2;
        const d = 0.2 + scatter(i, 72) * 0.5;
        b.add("plain", tube(0.05, 0.05, 0.016, 8), i % 5 ? GOLD : "#f6dc8a", {
          at: [Math.cos(a) * d, 0.19 + Math.max(0, 0.5 - d) * 0.3, Math.sin(a) * d * 0.8 + 0.12],
          turn: [scatter(i, 73) - 0.5, 0, scatter(i, 74) - 0.5],
        });
      }
      for (let i = 0; i < 14; i++)
        b.add("plain", tube(0.05, 0.05, 0.02, 8), GOLD, {
          at: [(scatter(i, 75) - 0.5) * 0.6, 0.45, (scatter(i, 76) - 0.5) * 0.3],
          turn: [scatter(i, 77) - 0.5, 0, scatter(i, 78) - 0.5],
        });
      b.add("glow", rock(0.06), "#5ad0ff", { at: [0.3, 0.27, 0.42] });
      b.add("glow", rock(0.055), "#ff5a7a", { at: [-0.38, 0.26, 0.36] });
    },
    used(b) {
      b.add("stone", box(1.4, 0.16, 1.1), DARK_STONE, { at: [0, 0.08, 0] });
      chestBody(b, true, true);
    },
  },
  campfire: {
    flames: [{ at: [0, 0.22, 0], size: 1.3 }],
    build(b) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        b.add("stone", box(0.24, 0.17, 0.18), i % 2 ? STONE : PALE, {
          at: [Math.cos(a) * 0.5, 0.07, Math.sin(a) * 0.5],
          turn: [0, -a + Math.PI / 2 + (scatter(i, 81) - 0.5) * 0.4, 0],
        });
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.3;
        b.add("wood", tube(0.055, 0.06, 0.6, 7), DARK_OAK, {
          at: [Math.cos(a) * 0.14, 0.16, Math.sin(a) * 0.14],
          turn: [Math.sin(a) * -1.0, 0, Math.cos(a) * 1.0],
        });
      }
      for (let i = 0; i < 7; i++)
        b.add("glow", rock(0.06), "#ff8a2a", {
          at: [(scatter(i, 82) - 0.5) * 0.4, 0.05, (scatter(i, 83) - 0.5) * 0.4],
        });
    },
  },
  "stairs-up": {
    wall: true,
    build(b) {
      // Steps climbing into the wall, between two posts under an arch.
      for (let i = 0; i < 5; i++)
        b.add("stone", box(1.16, 0.22 * (i + 1), 0.26), i % 2 ? STONE : PALE, {
          at: [0, 0.11 * (i + 1), 0.5 - i * 0.26],
        });
      for (const x of [-0.7, 0.7]) {
        b.add("stone", box(0.26, 1.7, 0.34), DARK_STONE, { at: [x, 0.85, -0.52] });
        b.add("stone", box(0.34, 0.14, 0.42), STONE, { at: [x, 1.72, -0.52] });
      }
      for (let i = 0; i < 7; i++) {
        const a = (Math.PI * (i + 0.5)) / 7;
        b.add("stone", box(0.3, 0.26, 0.36), i % 2 ? STONE : DARK_STONE, {
          at: [Math.cos(a) * 0.7, 1.78 + Math.sin(a) * 0.62, -0.52],
          turn: [0, 0, a - Math.PI / 2],
        });
      }
      // Daylight.
      b.add("glow", box(1.12, 1.5, 0.02), "#a8d4e8", { at: [0, 1.4, -0.66] });
    },
  },
};

/** What a prop with a model this client does not know is drawn as: a plain block. */
export const UNKNOWN_PROP: PropModel = {
  build: (b) => void b.add("wood", box(0.7, 0.7, 0.7), OAK, { at: [0, 0.35, 0] }),
};

/** Dressing on a wall's face: the wall's surface is at z = 0, the room towards +z. */
export const WALL_DRESSING: readonly PropModel[] = [
  {
    // A torn banner.
    build(b) {
      b.add("wood", tube(0.025, 0.025, 0.74, 6), DARK_OAK, {
        at: [0, 1.95, 0.07],
        turn: [0, 0, Math.PI / 2],
      });
      b.add(
        "plain",
        bend(box(0.6, 1.1, 0.02), (v) => {
          if (v.y < -0.5) v.y += Math.abs(v.x) < 0.05 ? 0 : 0.18;
        }),
        CLOTH,
        { at: [0, 1.4, 0.06] },
      );
      b.add("plain", box(0.62, 0.07, 0.024), GOLD, { at: [0, 1.84, 0.064] });
      b.add("plain", box(0.2, 0.2, 0.024), GOLD, {
        at: [0, 1.45, 0.064],
        turn: [0, 0, Math.PI / 4],
      });
      b.add("plain", box(0.1, 0.1, 0.03), CLOTH, {
        at: [0, 1.45, 0.067],
        turn: [0, 0, Math.PI / 4],
      });
    },
  },
  {
    // Chains and a shackle.
    build(b) {
      for (const [x, n] of [
        [-0.22, 7],
        [0.24, 5],
      ] as const) {
        b.add("plain", ring(0.075, 0.02, 10), IRON, { at: [x, 1.85, 0.06] });
        for (let i = 0; i < n; i++)
          b.add("plain", ring(0.05, 0.014, 8), LIGHT_IRON, {
            at: [x, 1.74 - i * 0.085, 0.07],
            turn: [0, i % 2 ? Math.PI / 2 : 0, 0],
            scale: [0.8, 1.2, 1],
          });
        b.add("plain", ring(0.085, 0.024, 12), IRON, { at: [x, 1.66 - n * 0.085, 0.08] });
      }
    },
  },
  {
    // An arched niche, a cold window or a shrine.
    build(b) {
      b.add("plain", box(0.44, 0.8, 0.02), "#2c2840", { at: [0, 1.15, 0.015] });
      b.add("plain", tube(0.22, 0.22, 0.02, 14), "#2c2840", {
        at: [0, 1.55, 0.015],
        turn: [Math.PI / 2, 0, 0],
      });
      for (const x of [-0.27, 0.27])
        for (let i = 0; i < 3; i++)
          b.add("stone", box(0.14, 0.25, 0.12), i % 2 ? STONE : PALE, {
            at: [x, 0.88 + i * 0.265, 0.04],
          });
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * (i + 0.5)) / 5;
        b.add("stone", box(0.17, 0.14, 0.12), i % 2 ? PALE : STONE, {
          at: [Math.cos(a) * 0.29, 1.55 + Math.sin(a) * 0.29, 0.04],
          turn: [0, 0, a - Math.PI / 2],
        });
      }
      b.add("stone", box(0.78, 0.11, 0.22), PALE, { at: [0, 0.71, 0.08] });
      b.add("plain", tube(0.03, 0.035, 0.13, 7), "#f0e4c4", { at: [0.08, 0.83, 0.09] });
    },
  },
  {
    // A grate over a dark duct.
    build(b) {
      b.add("plain", box(0.6, 0.62, 0.02), "#1d1a28", { at: [0, 0.62, 0.012] });
      for (let i = -2; i <= 2; i++)
        b.add("plain", tube(0.02, 0.02, 0.64, 6), IRON, { at: [i * 0.12, 0.62, 0.05] });
      b.add("plain", box(0.66, 0.045, 0.045), IRON, { at: [0, 0.62, 0.055] });
      b.add("stone", box(0.8, 0.12, 0.12), PALE, { at: [0, 0.98, 0.03] });
      b.add("stone", box(0.8, 0.12, 0.12), PALE, { at: [0, 0.27, 0.03] });
    },
  },
  {
    // A shield over crossed swords.
    build(b) {
      for (const s of [-1, 1])
        b.add("plain", box(0.06, 1.0, 0.025), LIGHT_IRON, {
          at: [0, 1.4, 0.05],
          turn: [0, 0, s * 0.75],
        });
      b.add("wood", put(tube(0.27, 0.27, 0.06, 16), { turn: [Math.PI / 2, 0, 0] }), OAK, {
        at: [0, 1.42, 0.09],
      });
      b.add("plain", ring(0.27, 0.032, 18), IRON, { at: [0, 1.42, 0.1] });
      b.add("plain", ball(0.075, 9), IRON, { at: [0, 1.42, 0.13] });
    },
  },
];

/** Dressing lying on the floor, underfoot: nothing that looks like it blocks the way. */
export const FLOOR_DRESSING: readonly PropModel[] = [
  { build: (b) => stones(b, 6, 0.6, 0.065, 101) },
  { build: (b) => stones(b, 8, 0.7, 0.05, 103) },
  {
    build(b) {
      stones(b, 3, 0.5, 0.08, 105);
      b.add("wood", box(0.09, 0.03, 0.6), DARK_OAK, { at: [0.1, 0.02, 0.1], turn: [0, 0.7, 0] });
    },
  },
  {
    // A drain.
    build(b) {
      b.add("plain", box(0.62, 0.012, 0.62), "#1d1a28", { at: [0, 0.008, 0] });
      for (let i = -2; i <= 2; i++)
        b.add("plain", box(0.045, 0.025, 0.62), IRON, { at: [i * 0.13, 0.02, 0] });
      for (const z of [-0.31, 0.31])
        b.add("plain", box(0.68, 0.03, 0.05), IRON, { at: [0, 0.02, z] });
    },
  },
  {
    build(b) {
      b.add("plain", put(limb(0.02, 0.02, 0.3, 6), { at: [0, 0.15, 0] }), BONE, {
        at: [0, 0.03, 0],
        turn: [Math.PI / 2, 0.5, 0],
      });
      b.add("plain", put(limb(0.02, 0.02, 0.24, 6), { at: [0, 0.12, 0] }), BONE, {
        at: [0.12, 0.03, 0.1],
        turn: [Math.PI / 2, 1.9, 0],
      });
    },
  },
];
