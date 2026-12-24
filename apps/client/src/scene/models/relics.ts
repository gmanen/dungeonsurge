/**
 * What the people who used this place left behind, long ago: the racks, tombs
 * and cages that make a room worth poking around in.
 */
import { ball, bend, box, limb, put, ring, scatter, tube, turned } from "../shapes.ts";
import {
  BONE,
  CLOTH,
  DARK_STONE,
  GOLD,
  IRON,
  LIGHT_IRON,
  PALE,
  STONE,
  bone,
  book,
  candle,
  moss,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";
import { hanging, straw } from "./craft.ts";

const RUST = "#8a5238";
const CLAY = "#b06a44";

const urn = (b: SceneryBuilder, x: number, z: number, s: number, kind: 0 | 1): void =>
  void b.worn(`urn-${kind}`, { at: [x, 0, z], scale: s, turn: [0, x * 5 + z, 0] });

export const RELICS: Readonly<Record<string, PropModel>> = {
  "weapon-rack": {
    wall: true,
    variants: 2,
    build(b, variant) {
      b.worn(`weapon-rack-${variant}`);
      web(b, [-0.6, 1.1, -0.18], [0.7, 0, 0.02], [0, -0.62, 0.04]);
    },
  },
  cage: {
    variants: 2,
    build(b, variant) {
      b.add("iron", tube(0.5, 0.52, 0.07, 14), IRON, { at: [0, 0.05, 0] });
      for (const y of [0.75, 1.45])
        b.add("iron", ring(0.48, 0.025, 20), IRON, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 12; i++) {
        // Some bars are gone from the open side.
        if (variant && (i === 2 || i === 3)) continue;
        const a = (i / 12) * Math.PI * 2;
        b.add("iron", tube(0.02, 0.02, 1.4, 5), i % 4 ? IRON : RUST, {
          at: [Math.cos(a) * 0.48, 0.75, Math.sin(a) * 0.48],
        });
        b.add("iron", tube(0.018, 0.018, 0.58, 5), IRON, {
          at: [Math.cos(a) * 0.24, 1.62, Math.sin(a) * 0.24],
          turn: [-Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95],
        });
      }
      b.add("iron", ring(0.1, 0.028, 12), IRON, { at: [0, 1.88, 0] });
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
      // 0 its lid pushed aside, 1 in two: somebody got in, or out.
      b.worn(`sarcophagus-${variant}`);
      skull(b, -0.4, 0.56, 0.12, 0.5);
      bone(b, 0.4, { at: [-0.1, 0.5, 0.2], turn: [Math.PI / 2, 1.4, 0] });
      stones(b, 7, 0.9, 0.09, 201 + variant);
      web(b, [0.66, 0.64, 0.39], [-0.55, 0, 0.02], [0.02, -0.5, 0.08]);
    },
  },
  well: {
    build(b) {
      b.worn("well");
      stones(b, 5, 0.95, 0.12, 213);
    },
  },
  urns: {
    variants: 2,
    build(b, variant) {
      urn(b, -0.24, -0.16, 1.15, 0);
      urn(b, 0.3, -0.05, 0.85, 1);
      if (variant) urn(b, -0.05, 0.36, 0.6, 0);
      // One that broke, and its shards.
      for (let i = 0; i < 8; i++)
        b.add("plain", box(0.13, 0.014, 0.1), i % 3 ? "#8c6048" : "#6b4a3a", {
          at: [0.12 + scatter(i, 221) * 0.5, 0.03, 0.12 + scatter(i, 222) * 0.4],
          turn: [scatter(i, 223) * 0.7, scatter(i, 224) * 6, scatter(i, 225) * 0.7],
        });
      web(b, [-0.36, 0.62, 0.02], [0.62, -0.12, 0.1], [0.05, -0.5, 0.2]);
    },
  },
  lectern: {
    wall: true,
    build(b) {
      b.worn("lectern");
      // An open book, its pages curling.
      for (const s of [-1, 1]) {
        b.add("plain", box(0.27, 0.02, 0.36), "#6a2c30", {
          at: [s * 0.14, 1.06, 0],
          turn: [0.45, 0, s * 0.05],
        });
        b.add("plain", box(0.25, 0.04, 0.33), "#b8aa88", {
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
      book(b, 1, { at: [-0.28, 0.03, 0.34], turn: [0, 0.8, Math.PI / 2] });
      b.add("plain", box(0.2, 0.008, 0.26), "#a59879", {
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
      moss(b, 237, [0.12, 0.585, 0.02], 0.3);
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
      moss(b, 246, [0, 0.012, 0], 0.62);
    },
  },
  pallet: {
    wall: true,
    variants: 2,
    build(b, variant) {
      // Where somebody slept: straw on boards, a rag of a blanket.
      b.worn("pallet");
      for (const [x, z, reach, n] of [
        [-0.45, 0.05, 0.36, 60],
        [0.1, -0.08, 0.38, 60],
        [0.5, 0.05, 0.3, 40],
      ] as const)
        straw(b, [x, 0.2, z], reach, n, 252 + n + Math.round(x * 10));
      // Some of it has been kicked out over the floor.
      straw(b, [-0.2, 0.015, 0.55], 0.34, 24, 259);
      for (const side of hanging(0.74, 0.98, (v, x, down) => {
        const z = down - 0.46;
        const fold = Math.sin(x * 13 + z * 5) * 0.5 + Math.sin(x * 29 - z * 7) * 0.3;
        const over = Math.max(0, Math.abs(z) - 0.32);
        const torn = scatter(Math.round(x * 34), 257) * 0.05 * (z > 0.4 ? 1 : 0);
        v.set(x + z * 0.12, 0.285 + fold * 0.022 - over * 1.35, z * 0.92 - torn);
        return 0.72 + fold * 0.3;
      }))
        b.add("cloth", side, variant ? "#57506a" : CLOTH, { at: [0.26, 0, 0], turn: [0, 0.14, 0] });
      b.add("cloth", ball(0.16, 18), "#7d6b54", { at: [-0.5, 0.25, 0], scale: [0.8, 0.45, 1.3] });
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
      b.worn(`beams-${variant}`, { at: [0, 0.06, 0], scale: 1.15 });
      b.worn(`beams-${1 - variant}`, { at: [0.1, 0.22, -0.1], turn: [0, 2.2, 0], scale: 0.85 });
      for (const [x, y] of [
        [-0.3, 0.45],
        [0.25, 0.35],
      ] as const)
        b.add("iron", limb(0.016, 0.004, 0.16, 5), IRON, {
          at: [x, y + 0.14, 0.2],
          turn: [0, 0, 0.4],
        });
      stones(b, 12, 0.8, 0.17, 265 + variant);
      web(b, [-0.35, 0.62, 0], [0.75, 0.05, 0.1], [0.05, -0.45, 0.4]);
    },
  },
};
