/**
 * The pieces a room's story is told with: the goblin chief's seat and fire,
 * still water with pale mushrooms round it, what an expedition left behind.
 */
import { PlaneGeometry, type Vector3 } from "three";
import {
  ball,
  bend,
  box,
  limb,
  lumps,
  put,
  ring,
  rock,
  scatter,
  sculpt,
  tube,
  turned,
  type Placement,
  type Triple,
} from "../shapes.ts";
import { hanging, rope, straw, supper, tankard } from "./craft.ts";
import { cocoon } from "./relics.ts";
import { REMAINS } from "./remains.ts";
import {
  DARK_STONE,
  GOLD,
  LIGHT_IRON,
  PALE,
  STONE,
  bone,
  book,
  candle,
  chunk,
  moss,
  orb,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const HIDE = "#7d6034";
const CANVAS = "#6f6048";
const STRAP = "#5a4030";

/** A flat patch on the floor, its rim wandering: `wide` from its middle, `high` over the slabs. */
const patch = (wide: number, high: number, salt: number) =>
  bend(
    turned(
      [
        [wide, 0],
        [wide * 0.5, 0],
        [0.001, 0],
      ].map(([r, y]) => [r, y] as [number, number]),
      64,
    ),
    (v) => {
      const a = Math.atan2(v.z, v.x);
      const k =
        1 +
        Math.sin(a * 2 + salt) * 0.12 +
        Math.sin(a * 3 + salt * 2.1) * 0.08 +
        Math.sin(a * 7 + salt) * 0.025;
      v.set(v.x * k, high, v.z * k * 0.86);
    },
  );

/** A round shape pressed square, like something packed: `half` its reach each way. */
const packed = (
  half: readonly [number, number, number],
  salt: number,
  shape?: (v: Vector3) => void,
) =>
  sculpt(ball(1, 36), (v) => {
    const square = (n: number) => Math.sign(n) * Math.abs(n) ** 0.5;
    const load = 1 + lumps(v.x * 2, v.y * 2, v.z * 2, salt) * 0.1;
    const up = v.y;
    // Heavier below, drawn in at the top.
    const slump = 1.04 - up * 0.12;
    v.set(
      square(v.x) * half[0] * load * slump,
      square(v.y) * half[1],
      square(v.z) * half[2] * load * slump,
    );
    shape?.(v);
    return 0.8 + 0.2 * up;
  });

/** A pack leaning back, its flap strapped down, a blanket rolled on top of it. */
function pack(b: SceneryBuilder, x: number, z: number, s: number, turn: number, roll: string) {
  const lean = -0.2;
  /** Where a point of the pack comes to lie. */
  const at = (px: number, py: number, pz: number): Triple => {
    const y = py * Math.cos(lean) - pz * Math.sin(lean);
    const d = py * Math.sin(lean) + pz * Math.cos(lean);
    return [
      x + (px * Math.cos(turn) + d * Math.sin(turn)) * s,
      y * s,
      z + (d * Math.cos(turn) - px * Math.sin(turn)) * s,
    ];
  };
  const place = (px: number, py: number, pz: number, tilt = 0): Placement => ({
    at: at(px, py, pz),
    scale: s,
    turn: [lean + tilt, turn, 0],
  });
  const salt = Math.round(x * 40);
  b.add("cloth", packed([0.23, 0.31, 0.15], salt), CANVAS, place(0, 0.31, 0));
  b.add("cloth", packed([0.15, 0.11, 0.06], salt + 1), CANVAS, place(0, 0.17, 0.16));
  // The flap comes over the top and hangs down in front.
  b.add(
    "leather",
    packed([0.245, 0.13, 0.17], salt + 2, (v) => {
      if (v.y < 0) v.y *= v.z > 0 ? 1.2 : 0.2;
    }),
    "#6b4c30",
    place(0, 0.53, 0.012),
  );
  for (const side of [-0.11, 0.11]) {
    // Sewn to the flap, through a buckle at its edge, and down behind the pouch to the pack.
    b.add("leather", box(0.032, 0.2, 0.012), STRAP, place(side, 0.47, 0.184));
    b.add("leather", box(0.03, 0.19, 0.012), STRAP, place(side, 0.3, 0.157, 0.32));
    b.add("iron", ring(0.024, 0.007, 10), LIGHT_IRON, place(side, 0.375, 0.194));
  }
  b.add(
    "cloth",
    sculpt(tube(0.105, 0.1, 0.62, 22), (v) => {
      const a = Math.atan2(v.z, v.x);
      // Rolled up: the last layer ends in a step; two cords pull it in.
      const wind = 1 + ((a + Math.PI) / (2 * Math.PI)) * 0.12;
      const tied = 1 - 0.18 * Math.exp(-(((Math.abs(v.y) - 0.17) / 0.03) ** 2));
      v.x *= wind * tied;
      v.z *= wind * tied;
      return tied < 0.9 ? 0.45 : 0.8 + 0.2 * Math.sin(a * 3 + 1);
    }),
    roll,
    { at: at(0, 0.75, -0.02), scale: s, turn: [0, turn, Math.PI / 2 + 0.05] },
  );
}

/** Pale caps on long stems, bent towards each other; the light comes from under them. */
function glowcaps(b: SceneryBuilder, n: number, reach: number, tall: number, salt: number): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + scatter(i, salt) * 0.9;
    const d = Math.sqrt(i / n) * reach;
    const s = tall * (i === 0 ? 1 : 0.3 + scatter(i, salt + 1) * 0.5);
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const lean = (scatter(i, salt + 2) - 0.5) * 0.3;
    const wide = 0.06 + s * 0.17;
    b.add("plain", limb(0.018 + s * 0.02, 0.03 + s * 0.03, s, 8), "#8f9a8c", {
      at: [x, s, z],
      turn: [lean * 0.5, 0, lean],
    });
    b.add(
      "plain",
      turned(
        [
          [0.94, -0.36],
          [1, -0.28],
          [0.88, 0.12],
          [0.6, 0.56],
          [0.3, 0.84],
          [0.001, 0.95],
        ],
        14,
      ),
      i % 3 ? "#6f948f" : "#8aa89c",
      { at: [x, s, z], scale: wide, turn: [lean, a, lean * 0.6] },
    );
    // Under the cap it glows.
    b.add(
      "glow",
      turned(
        [
          [0.12, -0.2],
          [0.6, -0.26],
          [1.03, -0.36],
          [1.02, -0.27],
        ],
        14,
      ),
      "#9fe8d2",
      { at: [x, s, z], scale: wide, turn: [lean, a, lean * 0.6] },
    );
  }
}

/** How high a cloak lies over somebody on their back: head towards -z, feet towards +z. */
function covered(x: number, z: number): number {
  const over = (cx: number, cz: number, wide: number, long: number, high: number): number =>
    high * Math.exp(-(((x - cx) / wide) ** 4) - ((z - cz) / long) ** 4);
  return Math.max(
    over(0, -0.7, 0.15, 0.17, 0.2),
    over(0, -0.32, 0.29, 0.3, 0.21),
    // Her hands were laid together.
    over(0, -0.14, 0.13, 0.12, 0.265),
    over(0, 0.12, 0.22, 0.28, 0.17),
    over(-0.1, 0.48, 0.11, 0.42, 0.13),
    over(0.1, 0.48, 0.11, 0.42, 0.13),
    over(-0.11, 0.83, 0.08, 0.09, 0.22),
    over(0.11, 0.83, 0.08, 0.09, 0.22),
  );
}

const CLOAK = "#6f8ba0";

export const STORIES: Readonly<Record<string, PropModel>> = {
  /** Somebody who died here, under their own cloak. Nothing of them is to be seen. */
  "cloaked-friend": {
    angled: 1.1,
    flames: [{ at: [-0.52, 0.17, -0.74], size: 0.34 }],
    build(b) {
      const cloak = sculpt(new PlaneGeometry(1, 1, 56, 110), (v) => {
        const [side, along] = [v.x * 2, -v.y * 2];
        // Wide at the shoulders, narrow at the feet, the corners fallen in.
        const corner = 1 - 0.3 * Math.max(0, Math.abs(along) - 0.72) * 3.2 * Math.abs(side);
        const hem = 1 + 0.05 * Math.sin(along * 14 + side * 2) + 0.03 * Math.sin(along * 31);
        const x = side * (0.4 - 0.1 * along) * hem * corner;
        const z = along * (1.02 + 0.03 * Math.sin(side * 7)) * (1 - 0.06 * side * side);
        const up = covered(x, z) * 1.4;
        // It hangs from what holds it up, and long folds run from there to the floor.
        const fold = Math.sin(z * 13 + Math.abs(x) * 5);
        const slack = Math.min(1, Math.abs(side) * 1.3) * Math.max(0, 1 - Math.abs(along) * 0.4);
        v.set(x, 0.02 + up + (fold * 0.5 + 0.5) * 0.035 * slack, z);
        return 0.8 + Math.min(1, up / 0.3) * 0.2 + fold * 0.07 * slack;
      });
      b.add("cloth", cloak, CLOAK);
      candle(b, -0.52, 0, -0.74, 0.13);
    },
  },

  /** Knocked together from what the goblins carried off. */
  "chief-seat": {
    angled: 0.32,
    build(b) {
      b.worn("chief-seat");
      // A hide thrown over it, its edge trailing down to the boards.
      for (const side of hanging(0.5, 1.5, (v, x, down) => {
        const fold = Math.sin(x * 23) * 0.5 + Math.sin(x * 11 + down * 4) * 0.5;
        const hem = 1 - Math.max(0, down - 1.1) * (0.5 + 0.6 * Math.abs(Math.sin(x * 14)));
        const [back, seat] = [0.55, 1.02];
        if (down < back) v.set(x, 1.32 - down, -0.24 + fold * 0.012);
        else if (down < seat) v.set(x * 1.06, 0.79 + fold * 0.008, -0.24 + (down - back) * 1.12);
        else v.set(x * 1.1, 0.79 - (down - seat) * hem, 0.31 + fold * 0.03);
        return 0.74 + fold * 0.26;
      }))
        b.add("cloth", side, HIDE);
      skull(b, 0.46, 1.09, 0.2, 0.3);
      skull(b, -0.62, 0.35, 0.52, 0.9);
      // The best of the plunder lies where the chief can see it.
      b.worn("urn-0", { at: [0.62, 0.24, 0.42], scale: 0.62, turn: [0, 0.4, 1.3] });
      for (let i = 0; i < 16; i++)
        b.add("iron", tube(0.03, 0.03, 0.008, 9), GOLD, {
          at: [0.3 + scatter(i, 81) * 0.42, 0.25 + (i % 3) * 0.01, 0.4 + scatter(i, 82) * 0.36],
          turn: [scatter(i, 83) * 0.5, 0, scatter(i, 84) * 0.5],
        });
      tankard(b, [-0.46, 0.96, 0.18], 0.8);
      bone(b, 0.24, { at: [-0.3, 0.27, 0.6], turn: [Math.PI / 2, 0, 0.7] });
    },
  },
  /** High: whoever built it does not care who sees the smoke. */
  bonfire: {
    angled: 0.2,
    flames: [{ at: [0, 0.42, 0], size: 2.3, reach: 7.6 }],
    build(b) {
      b.worn("hearth", { scale: 1.45 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + scatter(i, 91) * 0.5;
        const tip = 0.72 + scatter(i, 92) * 0.16;
        b.add(
          "wood",
          box(0.09 + scatter(i, 93) * 0.04, 0.78, 0.09),
          i % 2 ? "#3b2a22" : "#4c3527",
          {
            at: [Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3],
            turn: [-Math.sin(a) * tip, a, Math.cos(a) * tip],
          },
        );
      }
      for (let i = 0; i < 20; i++)
        b.add("glow", rock(0.05 + scatter(i, 94) * 0.03), i % 3 ? "#e0641c" : "#ffa63a", {
          at: [(scatter(i, 95) - 0.5) * 0.7, 0.04, (scatter(i, 96) - 0.5) * 0.7],
        });
      // What was eaten round it.
      for (let i = 0; i < 4; i++)
        bone(b, 0.16 + scatter(i, 97) * 0.1, {
          at: [0.78 - i * 0.12, 0.03, 0.62 + scatter(i, 98) * 0.3],
          turn: [Math.PI / 2, 0, i * 1.9],
        });
    },
  },
  /** What lies round water that has come up between the slabs (the floor itself holds the water). Footprints go in; none come out. */
  "still-water": {
    angled: 0,
    build(b) {
      stones(b, 9, 1.75, 0.12, 311);
      moss(b, 312, [-1.2, 0.012, 0.8], 0.6);
      moss(b, 313, [1.3, 0.012, -0.6], 0.5);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1;
        const far = 1.75 + i * 0.36;
        for (const [ahead, wide, deep] of [
          [0, 0.062, 0.1],
          [0.15, 0.05, 0.05],
        ] as const)
          b.add("plain", patch(1, 0, i), "#23221f", {
            at: [side * 0.13 + 0.1 * Math.sin(far), 0.014, far + ahead],
            scale: [wide, 1, deep],
          });
      }
    },
  },
  glowcaps: {
    variants: 2,
    flames: [{ at: [0, 0.62, 0.1], size: 0.75, covered: true, hue: "pale", reach: 4.6 }],
    build(b, variant) {
      glowcaps(b, variant ? 8 : 10, 0.58, variant ? 0.72 : 0.95, 321 + variant * 10);
      moss(b, 322, [0, 0.012, 0], 0.6);
      stones(b, 4, 0.6, 0.11, 323);
    },
  },
  /** Somebody waited here for the others, until the light burnt down. */
  "left-packs": {
    angled: 0.25,
    flames: [{ at: [0.5, 0.17, 0.42], size: 0.5, covered: true, reach: 4 }],
    build(b) {
      pack(b, -0.28, -0.3, 1.2, 0.2, "#4f6170");
      pack(b, 0.34, -0.34, 1, -0.35, "#8a5a3c");
      // A coil of rope with its end trailing off.
      for (let i = 0; i < 4; i++)
        b.add("cloth", ring(0.2 - (i % 2) * 0.03, 0.022, 26), "#a08a62", {
          at: [-0.72 + i * 0.01, 0.03 + i * 0.036, 0.2],
          turn: [Math.PI / 2 + (i % 2 ? 0.07 : -0.05), 0, 0],
        });
      b.add(
        "cloth",
        rope(
          [
            [-0.55, 0.03, 0.28],
            [-0.4, 0.025, 0.55],
            [-0.6, 0.025, 0.8],
            [-0.42, 0.025, 1],
          ],
          0.02,
        ),
        "#a08a62",
      );
      b.worn("lantern", { at: [0.5, 0, 0.42] });
      b.add("glow", ball(0.034, 8), "#ffd27a", { at: [0.5, 0.115, 0.42], scale: [1, 1.9, 1] });
      supper(b, [0.02, 0.005, 0.5]);
      candle(b, 0.76, 0, 0.2, 0.05);
      straw(b, [0, 0.012, 0.1], 0.5, 30, 341);
      b.add("iron", tube(0.05, 0.045, 0.1, 10), LIGHT_IRON, {
        at: [0.22, 0.05, 0.66],
        turn: [0, 0, 1.5],
      });
    },
  },
  /** Days, scratched into the wall. The last bundle is not full. */
  tally: {
    hung: { back: 0, standing: { build: () => {} } },
    build(b) {
      for (let row = 0; row < 3; row++)
        for (let n = 0; n < (row === 2 ? 2 : 4); n++) {
          const strokes = row === 2 && n === 1 ? 3 : 5;
          for (let i = 0; i < strokes; i++) {
            const r = (salt: number) => scatter(row * 20 + n * 5 + i, salt) - 0.5;
            const across = i === 4;
            b.add("plain", box(0.017, across ? 0.32 : 0.19 + r(1) * 0.05, 0.006), "#c4b8a4", {
              at: [
                -0.62 + n * 0.34 + (across ? 0.09 : i * 0.058) + r(2) * 0.012,
                1.68 - row * 0.3 + r(3) * 0.03,
                0.012,
              ],
              turn: [0, 0, across ? 1.15 + r(4) * 0.2 : r(5) * 0.16],
            });
          }
        }
    },
  },
  /** A bed of straw, rags and stolen things, trodden into a bowl. */
  "rat-heap": {
    wall: true,
    build(b) {
      b.add(
        "cloth",
        sculpt(ball(0.62, 30), (v) => {
          const d = Math.hypot(v.x, v.z) / 0.62;
          v.y = Math.max(0, v.y) * 0.42 * (d < 0.55 ? 0.55 + d * 0.8 : 1);
          return 0.6 + d * 0.3;
        }),
        "#6e5a3a",
      );
      for (let i = 0; i < 90; i++) {
        const a = scatter(i, 1011) * Math.PI * 2;
        const d = 0.34 + scatter(i, 1012) * 0.42;
        b.add(
          "plain",
          box(0.26 + scatter(i, 1013) * 0.2, 0.012, 0.014),
          i % 4 ? "#a88c50" : "#7c6438",
          {
            at: [
              Math.cos(a) * d,
              0.27 - Math.max(0, d - 0.45) * 0.72 + scatter(i, 1014) * 0.04,
              Math.sin(a) * d,
            ],
            turn: [
              (scatter(i, 1015) - 0.5) * 0.7,
              -a + Math.PI / 2 + (scatter(i, 1016) - 0.5) * 0.9,
              (scatter(i, 1017) - 0.5) * 0.7,
            ],
          },
        );
      }
      for (const [x, z, turn, color] of [
        [-0.38, 0.32, 0.4, "#7a2a30"],
        [0.42, 0.22, -0.7, "#4a5670"],
        [0.1, -0.42, 1.2, "#6b5a48"],
      ] as const)
        b.add(
          "cloth",
          bend(box(0.42, 0.02, 0.3), (v) => {
            v.y += Math.sin(v.x * 14 + v.z * 7) * 0.02 - Math.hypot(v.x, v.z) * 0.25;
          }),
          color,
          { at: [x, 0.3, z], turn: [0.1, turn, 0.12] },
        );
      skull(b, 0.1, 0.3, 0.2, 0.7);
      for (let i = 0; i < 4; i++)
        bone(b, 0.3, {
          at: [(scatter(i, 1018) - 0.5) * 0.9, 0.28, (scatter(i, 1019) - 0.5) * 0.7],
          turn: [Math.PI / 2, 0.2, i * 1.3],
        });
      b.worn("stool", { at: [-0.62, 0.12, -0.25], turn: [1.4, 0.6, 0.3], scale: 0.9 });
    },
  },
  /** Fell over, went on burning; the pack beside it has been gnawed open. */
  "lost-lantern": {
    angled: 0.3,
    flames: [{ at: [0.05, 0.3, 0.1], size: 1, covered: true, reach: 6.2 }],
    build(b) {
      b.worn("lantern", { at: [0.14, 0.12, 0.1], turn: [0, 0.4, 1.45], scale: 1.4 });
      b.add("glow", put(ball(0.034, 8), { scale: [2, 1.4, 1.4] }), "#ffd27a", {
        at: [0, 0.13, 0.1],
      });
      for (let i = 0; i < 6; i++)
        b.add("plain", patch(1, 0, i), "#2a1512", {
          at: [0.45 + i * 0.27, 0.012 + i * 0.0004, 0.1 + Math.sin(i * 0.9) * 0.1],
          turn: [0, i, 0],
          scale: 0.13 - i * 0.014,
        });
      stones(b, 4, 0.5, 0.06, 1021);
    },
  },
  /** A web as wide as a door, between two broken posts of stone. */
  "web-curtain": {
    angled: 0.2,
    build(b) {
      for (const [x, h] of [
        [-0.72, 2.1],
        [0.74, 1.65],
      ] as const) {
        for (let i = 0; i * 0.36 < h; i++)
          b.add("stone", box(0.3 + (i % 2) * 0.05, 0.345, 0.3), i % 2 ? STONE : PALE, {
            at: [x + (scatter(i, 1022) - 0.5) * 0.03, 0.18 + i * 0.36, 0],
            turn: [0, (scatter(i, 1023) - 0.5) * 0.16, 0],
          });
        b.add("stone", chunk(1024 + Math.round(h * 10)), DARK_STONE, {
          at: [x, 0.04, 0.12],
          scale: 0.7,
        });
      }
      orb(b, [0.04, 1.02, 0.02], [0.62, -0.04, 0], [-0.03, 0.74, 0]);
      web(b, [-0.6, 0.02, 0.05], [0, 1, 0], [0.8, 0, 0.1]);
      web(b, [-0.56, 1.95, 0.04], [0, -0.7, 0], [0.7, -0.35, 0]);
      b.add("cloth", ball(0.09, 12), "#8a8074", { at: [0.24, 0.8, 0.03], scale: [0.8, 1.4, 0.8] });
      stones(b, 5, 0.8, 0.09, 1025);
    },
  },
  /** Somebody was wound up with their lantern still lit. */
  "lit-cocoon": {
    wall: true,
    flames: [{ at: [0, 0.6, 0.4], size: 0.7, covered: true, reach: 5 }],
    build(b) {
      b.add("cloth", cocoon(), "#8d7a62", { at: [0, 0.52, 0], turn: [0, 0.4, 0.1], scale: 1.2 });
      b.add("glow", put(ball(0.1, 12), { scale: [0.9, 1.3, 0.35] }), "#ffb45a", {
        at: [0.03, 0.5, 0.3],
      });
      for (const [x, y, w] of [
        [0, 0.58, 0.3],
        [0.02, 0.46, 0.28],
        [0.03, 0.39, 0.24],
      ] as const)
        b.add("plain", box(w, 0.022, 0.012), "#6d5a44", {
          at: [x, y, 0.345],
          turn: [0, 0, x * 6 - 0.08],
        });
      web(b, [0, 0.03, 0], [0.95, 0, 0.1], [-0.1, 0, 0.85]);
      web(b, [0, 0.03, 0], [-0.1, 0, 0.85], [-0.95, 0, -0.1]);
      web(b, [0.1, 1.1, -0.1], [0.7, 0.5, -0.4], [-0.6, 0.6, -0.4]);
    },
  },
  /** Crawled towards the chest, and did not get there. */
  "last-owner": {
    angled: -0.5,
    flames: [{ at: [0.5, 0.35, 0.1], size: 0.45, covered: true, reach: 3.6 }],
    build(b) {
      REMAINS.build(b, 1);
      pack(b, 0.72, -0.62, 0.8, 0.5, "#7c5a3c");
      candle(b, 0.52, 0, -0.02, 0.13);
      candle(b, 0.63, 0, 0.06, 0.05);
      for (let i = 0; i < 9; i++)
        b.add("plain", tube(0.045, 0.045, 0.014, 8), i % 4 ? GOLD : "#f6dc8a", {
          at: [
            -0.42 + (scatter(i, 1053) - 0.5) * 0.4,
            0.014 + (i % 2) * 0.012,
            -0.95 + (scatter(i, 1054) - 0.5) * 0.3,
          ],
          turn: [(scatter(i, 1055) - 0.5) * 0.4, 0, 0],
        });
      stones(b, 5, 0.8, 0.07, 1056);
    },
  },
  "spilled-coins": {
    angled: 0.6,
    build(b) {
      for (let i = 0; i < 30; i++) {
        const t = scatter(i, 1061);
        b.add("plain", tube(0.045, 0.045, 0.014, 8), i % 4 ? GOLD : "#f6dc8a", {
          at: [
            (t - 0.5) * 1.5 + (scatter(i, 1062) - 0.5) * 0.2,
            0.012 + (i % 3) * 0.008,
            Math.sin(t * 5) * 0.2 + (scatter(i, 1063) - 0.5) * (0.2 + t * 0.35),
          ],
          turn: [(scatter(i, 1064) - 0.5) * 0.5, 0, (scatter(i, 1065) - 0.5) * 0.5],
        });
      }
    },
  },
  "log-seat": {
    angled: 0.5,
    build(b) {
      for (const x of [-0.42, 0.42])
        b.add("wood", box(0.16, 0.2, 0.42), "#5a412e", { at: [x, 0.1, 0], turn: [0, x * 0.3, 0] });
      b.add(
        "wood",
        bend(put(tube(0.19, 0.21, 1.35, 18), { turn: [0, 0, Math.PI / 2] }), (v) => {
          // Split along its middle, the round side down.
          v.y = v.y > 0.07 ? 0.07 + lumps(v.x * 5, 0, v.z * 5, 1071) * 0.012 : v.y;
        }),
        "#79583c",
        { at: [0, 0.34, 0] },
      );
      // A blanket, folded over it.
      b.add("cloth", box(0.5, 0.024, 0.42), "#7a3a36", {
        at: [-0.22, 0.43, 0],
        turn: [0, 0.06, 0],
      });
      for (const side of [-1, 1])
        b.add("cloth", box(0.5, 0.22, 0.02), "#6c322f", {
          at: [-0.22 + side * 0.012, 0.33, side * 0.212],
          turn: [side * -0.12, 0.06, 0],
        });
    },
  },
  "wood-pile": {
    wall: true,
    build(b) {
      let n = 0;
      for (let row = 0; row < 5; row++)
        for (let i = 0; i < 6 - row; i++) {
          if (row === 4 && i) continue;
          n++;
          b.add(
            "wood",
            put(tube(0.085, 0.09, 0.62 + scatter(n, 1072) * 0.12, 7), {
              turn: [Math.PI / 2, 0, 0],
            }),
            ["#79583c", "#5a412e", "#94714e"][n % 3]!,
            {
              at: [
                -0.46 + i * 0.185 + row * 0.092,
                0.09 + row * 0.155,
                -0.18 + (scatter(n, 1073) - 0.5) * 0.08,
              ],
              turn: [0, (scatter(n, 1074) - 0.5) * 0.12, scatter(n, 1075) * 3],
            },
          );
        }
      b.add("wood", tube(0.24, 0.27, 0.34, 14), "#5a412e", { at: [0.42, 0.17, 0.52] });
      b.add("wood", box(0.04, 0.55, 0.045), "#94714e", {
        at: [0.3, 0.6, 0.52],
        turn: [0, 0.4, 0.5],
      });
      b.add(
        "iron",
        bend(box(0.2, 0.15, 0.045), (v) => {
          if (v.x > 0.05) v.y *= 1.4;
        }),
        LIGHT_IRON,
        { at: [0.45, 0.37, 0.5], turn: [0, 0.4, -1.1] },
      );
      for (let i = 0; i < 9; i++)
        b.add("plain", box(0.12, 0.014, 0.04), "#94714e", {
          at: [0.4 + (scatter(i, 1076) - 0.5) * 0.8, 0.012, 0.6 + (scatter(i, 1077) - 0.5) * 0.5],
          turn: [0, scatter(i, 1078) * 3, 0],
        });
    },
  },
  "drying-line": {
    wall: true,
    build(b) {
      for (const x of [-0.78, 0.78])
        b.add("wood", tube(0.04, 0.055, 1.75, 7), "#5a412e", {
          at: [x, 0.87, -0.3],
          turn: [0, 0, x * -0.06],
        });
      b.add(
        "cloth",
        rope(
          [
            [-0.76, 1.66, -0.3],
            [-0.3, 1.54, -0.3],
            [0.3, 1.53, -0.3],
            [0.76, 1.66, -0.3],
          ],
          0.014,
        ),
        "#a08a62",
      );
      const washing = (
        x: number,
        wide: number,
        long: number,
        color: string,
        salt: number,
      ): void => {
        for (const side of hanging(wide, long, (v, across, down) => {
          v.set(
            x + across * (1 + Math.sin(down * 3 + salt) * 0.04),
            1.54 - down,
            -0.3 + Math.sin(across * 15 + salt) * 0.035 * Math.min(1, down * 2.5),
          );
          return 0.78 + Math.sin(across * 15 + salt) * 0.22;
        }))
          b.add("cloth", side, color);
      };
      washing(-0.32, 0.62, 0.98, "#8496aa", 1);
      washing(0.22, 0.2, 0.52, "#c8b894", 2);
      washing(0.48, 0.2, 0.46, "#c8b894", 3);
    },
  },
  /** A bench of a chapel, facing what stands at its far end. */
  pew: {
    angled: 0.3,
    variants: 2,
    build(b, variant) {
      const down = variant ? 0.07 : 0;
      const [light, dark] = ["#79583c", "#5a412e"];
      b.add("wood", box(1.5, 0.07, 0.42), light, { at: [0, 0.44, 0], turn: [0, 0, down] });
      b.add("wood", box(1.46, 0.2, 0.05), dark, { at: [0, 0.3, 0.16], turn: [0, 0, down] });
      for (const [y, color] of [
        [0.62, dark],
        [0.79, light],
      ] as const)
        b.add("wood", box(1.5, 0.155, 0.05), color, {
          at: [0, y, 0.22 + (y - 0.62) * 0.12],
          turn: [0.1, 0, down],
        });
      b.add("wood", box(1.6, 0.06, 0.1), light, { at: [0, 0.9, 0.26], turn: [0.1, 0, down] });
      for (const x of [-0.74, 0.74]) {
        const low = variant && x < 0;
        b.add("wood", box(0.1, low ? 0.46 : 0.6, 0.52), dark, { at: [x, low ? 0.21 : 0.3, 0.02] });
        b.add("wood", box(0.1, low ? 0.5 : 0.42, 0.13), dark, { at: [x, 0.72, 0.24] });
      }
      if (variant) stones(b, 5, 0.7, 0.06, 1081);
      else book(b, 3, { at: [0.3, 0.51, -0.04], turn: [0, 0.5, Math.PI / 2] });
    },
  },
};
