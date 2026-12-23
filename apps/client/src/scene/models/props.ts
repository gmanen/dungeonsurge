/**
 * The furniture of the dungeon, by the model names in props.json, and the
 * dressing the client adds by itself: banners, chains, niches, pebbles.
 * Everything stands on the origin, its front towards +z (against a wall, its
 * back to it). A model may differ by `variant`, so that two heaps of rubble
 * are not twins.
 */
import type { Vector3 } from "three";
import {
  ball,
  bend,
  boulder,
  box,
  cone,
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
import { boardColor, boardedTop, boundTorch, stave, stavedBarrel } from "./carpentry.ts";
import {
  bottle,
  columnBase,
  columnCapital,
  columnShaft,
  hanging,
  knife,
  rope,
  straw,
  supper,
  tankard,
  turnedStone,
} from "./craft.ts";
import { RELICS } from "./relics.ts";
import { REMAINS } from "./remains.ts";
import { STAIRS_UP } from "./stairs.ts";
import {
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
  grained,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

/** The size of the flame in a lantern: small, but its light reaches as far as it should. */
const LANTERN = 0.5;

/** What burns in a lantern whose foot is at a point. */
function lanternLight(b: SceneryBuilder, [x, y, z]: Triple): void {
  b.add("glow", put(ball(0.036, 8), { scale: [1, 1.9, 1] }), "#ffd27a", { at: [x, y + 0.115, z] });
  b.add("glow", put(ball(0.02, 7), { scale: [1, 1.9, 1] }), "#fff4cf", {
    at: [x, y + 0.1, z + 0.02],
  });
}

/** Crates on each other, a lantern left burning on top. */
const CRATE_LANTERN: PropModel = {
  flames: [{ at: [-0.08, 1.42, 0], size: LANTERN, covered: true }],
  build(b) {
    b.worn("crate-1");
    b.worn("lantern", { at: [-0.08, 1.275, -0.02] });
    lanternLight(b, [-0.08, 1.275, -0.02]);
  },
};

/** Where no wall can hold a torch: the stump of a column with an iron bowl set in its top. */
const TORCH_POST: PropModel = {
  flames: [{ at: [0, 1.8, 0], size: 0.95 }],
  build(b) {
    columnBase(b, 181);
    columnShaft(b, 0.44, 2, 0.46, 186, true);
    // Three bent legs carry a bowl; the torch stands in it among old ash.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const leg: Triple[] = [
        [c * 0.24, 1.02, s * 0.24],
        [c * 0.2, 1.16, s * 0.2],
        [c * 0.09, 1.22, s * 0.09],
        [c * 0.12, 1.34, s * 0.12],
      ];
      b.add("iron", rope(leg, 0.016), IRON);
    }
    b.add(
      "iron",
      turned(
        [
          [0.001, 1.24],
          [0.09, 1.25],
          [0.16, 1.31],
          [0.18, 1.38],
          [0.195, 1.385],
          [0.195, 1.4],
          [0.165, 1.4],
          [0.12, 1.34],
          [0.001, 1.33],
        ],
        28,
      ),
      IRON,
    );
    boundTorch(b, 1.45, 0, 0);
    stones(b, 5, 0.7, 0.09, 175);
  },
};

/** A drum of the column that fell, about its own axis. */
const FALLEN_DRUM: ReadonlyArray<readonly [number, number]> = [
  [0.001, -0.3],
  [0.2, -0.29],
  [0.31, -0.24],
  [0.315, -0.1],
  [0.312, 0.05],
  [0.31, 0.2],
  [0.29, 0.22],
  [0.001, 0.21],
];

/** A leg turned on the lathe. */
const LEG: ReadonlyArray<readonly [number, number]> = [
  [0.001, 0],
  [0.035, 0],
  [0.045, 0.03],
  [0.03, 0.08],
  [0.04, 0.12],
  [0.04, 0.22],
  [0.028, 0.25],
  [0.043, 0.28],
  [0.05, 0.36],
  [0.034, 0.46],
  [0.028, 0.5],
  [0.042, 0.52],
  [0.04, 0.68],
];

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
      boardedTop(b, 1.34, 0.74, 0.69, 260 + variant);
      // Turned legs with square blocks where the rails go in.
      for (const x of [-0.54, 0.54]) {
        for (const z of [-0.26, 0.26]) {
          b.add("wood", grained(turned(LEG, 18)), DARK_OAK, { at: [x, 0, z] });
          for (const y of [0.16, 0.6])
            b.add("wood", box(0.1, 0.13, 0.1), DARK_OAK, { at: [x, y, z] });
        }
        b.add("wood", box(0.05, 0.07, 0.46), OAK, { at: [x, 0.16, 0] });
        b.add("wood", box(0.04, 0.1, 0.46), OAK, { at: [x, 0.6, 0] });
      }
      b.add("wood", box(1.14, 0.07, 0.05), OAK, { at: [0, 0.17, 0] });
      for (const z of [-0.26, 0.26]) b.add("wood", box(1.0, 0.1, 0.035), OAK, { at: [0, 0.6, z] });
      if (variant === 0) {
        candle(b, 0.42, 0.72, -0.12, 0.13);
        // A letter that will not lie flat.
        for (const side of hanging(0.3, 0.22, (v, x, down) => {
          v.set(x, 0.004 + (Math.abs(x) / 0.15) ** 3 * 0.035, down - 0.11);
          return Math.abs(x) < 0.11 && Math.sin(down * 190) > 0.35 && down > 0.03 && down < 0.19
            ? 0.5
            : 1;
        }))
          b.add("plain", side, "#e6d8b0", { at: [-0.12, 0.72, 0.06], turn: [0, 0.4, 0] });
        book(b, 0, { at: [-0.3, 0.75, -0.1], turn: [0, 0.3, Math.PI / 2] });
        tankard(b, [0.14, 0.718, 0.17], 0.6);
        supper(b, [0.38, 0.718, 0.14]);
      } else {
        supper(b, [0.02, 0.718, -0.06]);
        tankard(b, [-0.34, 0.718, -0.18], 2.4);
        knife(b, { at: [-0.24, 0.73, 0.06], turn: [0, 0.6, 0] });
        // A runner across the end, falling in folds over the edge.
        const [half, top] = [0.36, 0.742];
        for (const side of hanging(0.34, 1.16, (v, x, down) => {
          const over = down - 0.75;
          const fold = Math.sin(x * 38 + 0.8) * 0.5 + Math.sin(x * 21) * 0.5;
          if (over <= 0) {
            v.set(x, top + 0.003 + Math.max(0, fold) * 0.004, down - 0.36);
            return 0.92 + fold * 0.08;
          }
          const t = Math.min(1, over / 0.2);
          const ragged = over > 0.36 ? scatter(Math.round(x * 60), 3, 7) * 0.05 : 0;
          v.set(x * (1 - t * 0.08), top - over + ragged, half + 0.035 + (0.012 + fold * 0.026) * t);
          return 0.72 + fold * 0.28 * t;
        }))
          b.add("cloth", side, CLOTH, { at: [0.42, 0, 0] });
      }
      // A stool pulled out.
      b.add(
        "wood",
        bend(tube(0.18, 0.165, 0.055, 26), (v) => {
          // Sat hollow.
          if (v.y > 0) v.y -= Math.max(0, 1 - Math.hypot(v.x, v.z) / 0.17) * 0.012;
        }),
        OAK,
        { at: [0.2, 0.41, 0.66] },
      );
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        b.add("wood", grained(put(turned(LEG, 12), { scale: [0.55, 0.62, 0.55] })), DARK_OAK, {
          at: [0.2 + Math.cos(a) * 0.15, 0, 0.66 + Math.sin(a) * 0.15],
          turn: [-Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14],
        });
      }
    },
  },
  bookcase: {
    wall: true,
    variants: 2,
    build(b, variant) {
      b.worn(`bookcase-${variant}`);
      skull(b, 0.35, 2.15, 0.06, 0.3);
      web(b, [-0.6, 1.9, 0.24], [0.8, 0, 0.02], [0, -0.8, 0.02]);
      if (variant) web(b, [0.62, 0.98, 0.24], [-0.5, 0, 0.02], [0, -0.45, 0.02]);
      // Books that fell and stayed.
      book(b, 1, { at: [-0.18, 0.035, 0.45], turn: [0, 0.5, Math.PI / 2] });
      book(b, 4, { at: [0.36, 0.03, 0.52], turn: [0, -0.9, Math.PI / 2] });
    },
  },
  crate: {
    variants: 4,
    build(b, variant) {
      // 0 a big and a small one, 1 a small one on a big one, 2 opened, 3 stove in.
      b.worn(`crate-${variant}`);
      if (variant !== 2) return;
      // Bottles packed in straw.
      straw(b, [0, 0.58, -0.05], 0.27, 60, 311);
      for (let i = 0; i < 5; i++)
        bottle(b, ["#3f6a4a", "#6a4a2c", "#3f6a4a", "#4a5a78", "#3f6a4a"][i] as string, {
          at: [-0.18 + (i % 3) * 0.17, 0.48, -0.16 + Math.floor(i / 3) * 0.2],
          turn: [(scatter(i, 312) - 0.5) * 0.4, 0, (scatter(i, 313) - 0.5) * 0.4],
        });
    },
  },
  barrel: {
    variants: 3,
    build(b, variant) {
      const barrel = (x: number, z: number, s: number) => stavedBarrel(b, x, z, s, variant);
      if (variant === 2) {
        // Burst: staves fallen outwards around its bottom and a loose hoop.
        b.add("wood", tube(0.28, 0.27, 0.07, 14), DARK_OAK, { at: [0, 0.04, 0] });
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const fallen = i % 3 !== 0;
          const lying = put(stave(150 + i), {
            turn: [fallen ? 1.3 + scatter(i, 151) * 0.2 : 0.18, 0, 0],
          });
          b.add("wood", lying, boardColor(i, 153), {
            at: [Math.sin(a) * 0.27, 0.05, Math.cos(a) * 0.27],
            turn: [0, a, 0],
          });
        }
        b.add("iron", ring(0.35, 0.02, 18), IRON, { at: [0.12, 0.2, 0.1], turn: [1.3, 0.2, 0] });
        return;
      }
      barrel(variant ? -0.2 : 0, variant ? -0.12 : 0, 1);
      if (variant) barrel(0.42, 0.3, 0.78);
    },
  },
  sack: {
    variants: 2,
    build(b, variant) {
      /** `up` its own axis from where it stands. */
      const raised = (p: Placement, up: number): Placement => {
        const [x, , z] = p.at!;
        const [, , lean] = p.turn!;
        const s = p.scale as number;
        return { ...p, at: [x - Math.sin(lean) * up * s, Math.cos(lean) * up * s, z] };
      };
      const sack = (x: number, z: number, s: number, lean: number) => {
        const place: Placement = { at: [x, 0, z], scale: s, turn: [0, x * 9, lean] };
        b.add(
          "cloth",
          sculpt(ball(0.3, 40), (v) => {
            const a = Math.atan2(v.z, v.x);
            const up = v.y / 0.3;
            // Full and slack below, gathered in folds towards the cord, a ruff above it.
            const fold = Math.sin(a * 11 + Math.sin(a * 3) * 1.5);
            const neck = Math.max(0, (up - 0.1) / 0.9);
            const slump = 1 + lumps(v.x * 5, v.y * 5, v.z * 5, 9) * 0.12 + Math.max(0, -up) * 0.12;
            const k = slump * (1 - neck * 0.35 + fold * neck * 0.12);
            v.x *= k;
            v.z *= k;
            v.y = up < -0.55 ? -0.165 : v.y * 1.12;
            return 0.72 + 0.28 * (neck > 0 ? 0.5 + fold * 0.5 : 1);
          }),
          "#b89868",
          raised(place, 0.175),
        );
        b.add(
          "cloth",
          sculpt(tube(0.13, 0.055, 0.13, 30), (v) => {
            const a = Math.atan2(v.z, v.x);
            const k = 1 + Math.sin(a * 7) * 0.16 * (v.y > 0 ? 1.4 : 0.5);
            v.x *= k;
            v.z *= k;
            if (v.y > 0) v.y += Math.sin(a * 4) * 0.02;
            return v.y > 0 ? (Math.hypot(v.x, v.z) < 0.03 ? 0.2 : 1) : 0.6;
          }),
          "#b89868",
          raised(place, 0.55),
        );
        for (const y of [0.485, 0.505])
          b.add("cloth", ring(0.066, 0.014, 18), "#7a5c38", {
            ...raised(place, y),
            turn: [Math.PI / 2, lean, 0],
          });
      };
      sack(0, 0, 1, 0.1);
      if (variant) sack(0.42, 0.16, 0.75, -0.25);
    },
  },
  bones: REMAINS,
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
      columnBase(b, 190 + variant * 40);
      columnShaft(b, 0.44, variant === 1 ? 3 : 4, 0.4, 200 + variant * 40, variant === 1);
      if (variant === 1) {
        // Broken off: a length of it lies beside, among its splinters.
        const drum = put(turnedStone(FALLEN_DRUM, 235, { sides: 64, flutes: 16 }), {
          turn: [Math.PI / 2, 0, 0],
        });
        b.add("stone", drum, PALE, { at: [0.62, 0.29, 0.2], turn: [0.1, 0.5, 0.1] });
        stones(b, 13, 0.95, 0.12, 92);
        return;
      }
      if (variant === 2) {
        // An old crack held together with iron.
        for (const y of [1.12, 1.3]) {
          b.add("iron", tube(0.335, 0.338, 0.05, 40), IRON, { at: [0, y, 0] });
          for (let i = 0; i < 6; i++)
            b.add("iron", ball(0.018, 8), LIGHT_IRON, {
              at: [Math.cos(i * 1.047) * 0.338, y, Math.sin(i * 1.047) * 0.338],
            });
        }
        web(b, [0.32, 2.1, 0.34], [-0.6, 0, 0.03], [0.1, -0.7, 0.14]);
      }
      columnCapital(b, 2.02, 240 + variant * 40);
      stones(b, 5, 0.85, 0.09, 91);
    },
  },
  brazier: {
    flames: [{ at: [0, 0.95, 0], size: 1.25 }],
    build(b) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        b.add("iron", tube(0.03, 0.035, 0.86, 6), IRON, {
          at: [Math.cos(a) * 0.23, 0.4, Math.sin(a) * 0.23],
          turn: [-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3],
        });
      }
      b.add("iron", ring(0.2, 0.02, 14), IRON, { at: [0, 0.36, 0], turn: [Math.PI / 2, 0, 0] });
      b.add(
        "iron",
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
      b.add("iron", box(0.16, 0.42, 0.05), IRON, { at: [0, 1.2, -0.68] });
      b.add("iron", limb(0.028, 0.028, 0.3, 6), IRON, {
        at: [0, 1.28, -0.46],
        turn: [Math.PI / 2 - 0.35, 0, 0],
      });
      boundTorch(b, 1.28, -0.45, 0.12);
    },
  },
  "wall-lantern": {
    hung: { back: 0.025, standing: CRATE_LANTERN },
    flames: [{ at: [0, 1.52, 0.345], size: LANTERN, covered: true }],
    build(b) {
      b.worn("lantern-arm", { at: [0, 1.65, 0] });
      lanternLight(b, [0, 1.4, 0.345]);
    },
  },
  "crate-lantern": CRATE_LANTERN,
  archway: {
    wall: true,
    build: (b) => void b.worn("archway", { at: [0, 0, -0.8] }),
  },
  chest: {
    wall: true,
    build: (b) => void b.worn("chest"),
    used: (b) => void b.worn("chest-open"),
  },
  hoard: {
    wall: true,
    build(b) {
      b.add("stone", box(1.4, 0.16, 1.1), DARK_STONE, { at: [0, 0.08, 0] });
      b.worn("treasure-open");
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
      b.worn("treasure-open");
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
  "stairs-up": STAIRS_UP,
  pier: { angled: 0.5, build: (b) => void b.worn("pier") },
  buttress: { wall: true, build: (b) => void b.worn("buttress", { at: [0, 0, -0.866] }) },
  "fallen-bookcase": {
    angled: 0.9,
    build(b) {
      b.worn("bookcase-fallen");
      // What slid off its shelves.
      for (let i = 0; i < 9; i++)
        book(b, i % 6, {
          at: [
            (scatter(i, 921) - 0.5) * 1.5,
            i % 4 === 0 ? 0.09 : 0.034,
            1.12 + scatter(i, 922) * 0.45,
          ],
          turn: [0, scatter(i, 923) * 6.28, Math.PI / 2],
        });
    },
  },
  rug: {
    angled: 0.55,
    build(b) {
      // Trodden thin, one end frayed and turned over.
      for (const side of hanging(1.5, 2.3, (v, x, down) => {
        const z = down - 1.15;
        const ruck = Math.exp(-(((z + x * 0.4 - 0.35) / 0.09) ** 2));
        const lift = Math.max(0, x * 0.7 + z - 1.35);
        const torn = (scatter(Math.round(x * 24), 931) - 0.4) * 0.07 * Math.max(0, Math.abs(z) - 1);
        v.set(x + Math.sin(z * 2.2) * 0.03, 0.008 + ruck * 0.035 + lift * lift * 1.1, z + torn);
        const rim = Math.max(Math.abs(x) / 0.75, Math.abs(z) / 1.15);
        const band = rim > 0.78 && rim < 0.86;
        const worn = 0.75 + 0.25 * lumps(x * 3, 0, z * 3, 933);
        const middle = Math.abs(x) * 1.5 + Math.abs(z) < 0.62;
        return worn * (band ? 0.45 : middle ? 0.7 : 1) * (1 - ruck * 0.15);
      }))
        b.add("cloth", side, "#94574a");
    },
  },
  papers: {
    variants: 2,
    build(b, variant) {
      const sheets = variant ? 4 : 7;
      for (let i = 0; i < sheets; i++) {
        const roll = (salt: number) => scatter(i, variant, 900 + salt);
        const curl = 0.02 + roll(1) * 0.05;
        for (const side of hanging(0.23, 0.31, (v, x, down) => {
          const far = down - 0.155;
          // Corners lift, and one of them has been torn off.
          v.set(x, 0.006 + i * 0.003 + curl * (Math.abs(x + far * 0.6) / 0.2) ** 3, far);
          const line = Math.abs(x) < 0.085 && down > 0.04 && down < 0.2 + roll(2) * 0.08;
          return line && Math.sin(down * 165) > 0.45 ? 0.45 : 1;
        }))
          b.add("plain", side, roll(3) < 0.4 ? "#94866a" : "#a59879", {
            at: [(roll(4) - 0.5) * 1.2, 0, (roll(5) - 0.5) * 1.1],
            turn: [0, roll(6) * 6.28, 0],
          });
      }
    },
  },
  banner: {
    hung: { back: 0.01, standing: { build: () => {} } },
    build: (b) => WALL_DRESSING[0]!.build(b, 0),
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
      /** How it hangs: in soft folds, deeper towards the hem. */
      const fold = (x: number, down: number) =>
        Math.sin(x * 19 + Math.sin(down * 3) * 0.7) * (0.2 + down * 0.8);
      const lay = (v: Vector3, x: number, down: number, out: number): number => {
        const deep = fold(x, down);
        v.set(x * (1 - down * 0.05), 1.95 - down, 0.075 + out + deep * 0.03);
        return 0.7 + deep * 0.34 - Math.min(0.2, down * 0.12);
      };
      // The field, its hem torn into tails.
      for (const side of hanging(0.62, 1.2, (v, x, down) => {
        const tails = 0.16 * Math.abs(Math.sin(x * 15.2)) + scatter(Math.round(x * 33), 5) * 0.1;
        return lay(v, x, down > 0.9 ? 0.9 + (down - 0.9) * (1 - tails * 3) : down, 0);
      }))
        b.add("cloth", side, CLOTH);
      for (const at of [0.06, 0.82])
        b.add("cloth", hanging(0.6, 0.045, (v, x, down) => lay(v, x, at + down, 0.007))[0]!, GOLD);
      // A sword under a crescent, sewn on.
      const sewn = (wide: number, high: number, at: number, bow = 0) =>
        b.add(
          "cloth",
          hanging(wide, high, (v, x, down) =>
            lay(v, x, at + down + (bow ? Math.cos((x / wide) * 3.1) * bow : 0), 0.009),
          )[0]!,
          GOLD,
        );
      sewn(0.045, 0.42, 0.26);
      sewn(0.18, 0.035, 0.36);
      sewn(0.3, 0.05, 0.6, 0.09);
      // Rings hold it to the pole.
      for (const x of [-0.24, 0, 0.24])
        b.add("iron", ring(0.034, 0.007, 12), LIGHT_IRON, {
          at: [x, 1.945, 0.07],
          turn: [0, Math.PI / 2, 0],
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
        b.add("iron", ring(0.075, 0.02, 10), IRON, { at: [x, 1.85, 0.06] });
        for (let i = 0; i < n; i++)
          b.add("iron", ring(0.05, 0.014, 8), LIGHT_IRON, {
            at: [x, 1.74 - i * 0.085, 0.07],
            turn: [0, i % 2 ? Math.PI / 2 : 0, 0],
            scale: [0.8, 1.2, 1],
          });
        b.add("iron", ring(0.085, 0.024, 12), IRON, { at: [x, 1.66 - n * 0.085, 0.08] });
      }
    },
  },
  {
    // An arched niche, a cold window or a shrine.
    build(b) {
      b.add("plain", box(0.44, 0.8, 0.02), "#1b1716", { at: [0, 1.15, 0.015] });
      b.add("plain", tube(0.22, 0.22, 0.02, 14), "#1b1716", {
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
      b.add("plain", box(0.6, 0.62, 0.02), "#1b1716", { at: [0, 0.62, 0.012] });
      for (let i = -2; i <= 2; i++)
        b.add("iron", tube(0.02, 0.02, 0.64, 6), IRON, { at: [i * 0.12, 0.62, 0.05] });
      b.add("iron", box(0.66, 0.045, 0.045), IRON, { at: [0, 0.62, 0.055] });
      b.add("stone", box(0.8, 0.12, 0.12), PALE, { at: [0, 0.98, 0.03] });
      b.add("stone", box(0.8, 0.12, 0.12), PALE, { at: [0, 0.27, 0.03] });
    },
  },
  {
    // A shield over crossed swords.
    build(b) {
      for (const s of [-1, 1])
        b.add("iron", box(0.06, 1.0, 0.025), LIGHT_IRON, {
          at: [0, 1.4, 0.05],
          turn: [0, 0, s * 0.75],
        });
      b.add("wood", put(tube(0.27, 0.27, 0.06, 16), { turn: [Math.PI / 2, 0, 0] }), OAK, {
        at: [0, 1.42, 0.09],
      });
      b.add("iron", ring(0.27, 0.032, 18), IRON, { at: [0, 1.42, 0.1] });
      b.add("iron", ball(0.075, 9), IRON, { at: [0, 1.42, 0.13] });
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
    // A few bones, dropped.
    build(b) {
      bone(b, 0.3, { at: [0, 0.03, 0], turn: [Math.PI / 2, 0, 0.5] }, 0.017);
      bone(b, 0.2, { at: [0.2, 0.025, 0.16], turn: [Math.PI / 2, 0, 1.9] }, 0.013);
      bone(b, 0.13, { at: [-0.16, 0.025, 0.2], turn: [Math.PI / 2, 0, -0.6] }, 0.012);
    },
  },
];
