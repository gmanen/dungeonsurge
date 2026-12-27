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
import { boundTorch } from "./carpentry.ts";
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
import { CELLARS } from "./cellars.ts";
import { FALLEN } from "./fallen.ts";
import { RELICS } from "./relics.ts";
import { REMAINS } from "./remains.ts";
import { STAIRS_UP } from "./stairs.ts";
import { STORIES } from "./stories.ts";
import {
  CLOTH,
  DARK_OAK,
  DARK_STONE,
  GOLD,
  IRON,
  LIGHT_IRON,
  OAK,
  PALE,
  STONE,
  stain,
  bone,
  book,
  candle,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

/** The size of the flame in a lantern: small, but its light reaches as far as it should. */
const LANTERN = 0.5;

/** What burns in a lantern whose foot is at a point. */
export function lanternLight(b: SceneryBuilder, [x, y, z]: Triple): void {
  b.add("glow", put(ball(0.036, 8), { scale: [1, 1.9, 1] }), "#ffd27a", { at: [x, y + 0.115, z] });
  b.add("glow", put(ball(0.02, 7), { scale: [1, 1.9, 1] }), "#fff4cf", {
    at: [x, y + 0.1, z + 0.02],
  });
}

/** A bowl of coals on three legs, `big` times the usual size. */
function brazier(big = 1, reach?: number): PropModel {
  return {
    flames: [{ at: [0, 0.95 * big, 0], size: 1.25 * big, ...(reach && { reach }) }],
    build(b) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        b.add("iron", tube(0.03 * big, 0.035 * big, 0.86 * big, 6), IRON, {
          at: [Math.cos(a) * 0.23 * big, 0.4 * big, Math.sin(a) * 0.23 * big],
          turn: [-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3],
        });
      }
      b.add("iron", ring(0.2 * big, 0.02 * big, 14), IRON, {
        at: [0, 0.36 * big, 0],
        turn: [Math.PI / 2, 0, 0],
      });
      const bowl: Array<[number, number]> = [
        [0.001, 0.62],
        [0.2, 0.64],
        [0.36, 0.76],
        [0.42, 0.9],
        [0.39, 0.9],
        [0.3, 0.8],
      ];
      b.add(
        "iron",
        turned(
          bowl.map(([out, up]) => [out * big, up * big]),
          14,
        ),
        IRON,
      );
      for (let i = 0; i < 9; i++)
        b.add("glow", rock(0.09 * big), i % 3 ? "#ff7a22" : "#ffc04a", {
          at: [
            (scatter(i, 61) - 0.5) * 0.48 * big,
            (0.85 + scatter(i, 62) * 0.05) * big,
            (scatter(i, 63) - 0.5) * 0.48 * big,
          ],
        });
    },
  };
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

/** A ring of stones with embers under the logs. */
function hearth(b: SceneryBuilder): void {
  b.worn("hearth");
  for (let i = 0; i < 11; i++)
    b.add("glow", rock(0.045 + scatter(i, 84) * 0.02), i % 3 ? "#d9581c" : "#ff8a2a", {
      at: [(scatter(i, 82) - 0.5) * 0.46, 0.03, (scatter(i, 83) - 0.5) * 0.46],
    });
}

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
  ...FALLEN,
  ...CELLARS,
  debris: {
    variants: 3,
    build(b, variant) {
      b.worn(`tumbled-${variant % 2}`, { at: [0, 0, -0.12], turn: [0, variant * 1.4, 0] });
      stones(b, 14, 0.8, 0.13, 10 + variant);
      b.worn(`beams-${variant % 2}`, {
        at: [0.05, 0.03, 0.3],
        scale: 0.8,
        turn: [0, variant * 2.1, 0],
      });
    },
  },
  // Higher than anybody: seen from afar, there is no way through.
  "cave-in": {
    variants: 6,
    build(b, variant) {
      b.worn(`cave-in-${variant % 3}`, { turn: [0, variant * 1.05, 0] });
      stones(b, 8, 1, 0.08, 330 + variant);
    },
    joined: { build: (b) => void b.worn("cave-in-join") },
    downhill: {
      variants: 3,
      build(b, variant) {
        b.worn(`cave-in-slope-${variant}`);
        stones(b, 8, 1, 0.08, 340 + variant);
      },
    },
  },
  // Waist high: in the way, but one sees over it.
  heap: {
    variants: 4,
    build(b, variant) {
      b.worn(`heap-${variant % 2}`, { turn: [0, variant * 1.6, 0] });
      stones(b, 10, 1, 0.09, 350 + variant);
    },
  },
  rubble: {
    variants: 3,
    build: (b, variant) => stones(b, 9, 0.62, 0.15, 30 + variant),
  },
  table: {
    variants: 2,
    build(b, variant) {
      b.worn("table");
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
    },
    // Pulled out by whoever sat here last.
    alone: { build: (b) => void b.worn("stool", { at: [0.2, 0, 0.68], turn: [0, 0.7, 0] }) },
  },
  "writing-desk": {
    wall: true,
    flames: [{ at: [0.46, 0.945, -0.16], size: 0.5 }],
    build(b) {
      b.worn("table");
      candle(b, 0.46, 0.72, -0.16, 0.16);
      // Two books put by, one still open under the reader's hand.
      book(b, 2, { at: [-0.42, 0.75, -0.12], turn: [0, 0.25, Math.PI / 2] });
      book(b, 5, { at: [-0.4, 0.81, -0.1], turn: [0, -0.35, Math.PI / 2] });
      for (const [x, z, turn] of [
        [0.02, 0.02, 0.12],
        [-0.16, 0.14, -0.5],
        [0.22, 0.1, 0.7],
      ] as const)
        b.add("plain", box(0.21, 0.006, 0.28), "#e0d2aa", {
          at: [x, 0.727 + turn * 0.003, z],
          turn: [0, turn, 0],
        });
      bottle(b, "#2c2a3a", { at: [0.28, 0.722, -0.14], scale: 0.55 });
    },
  },
  chair: {
    seat: true,
    variants: 3,
    build(b, variant) {
      if (variant === 2) b.worn("chair-fallen", { turn: [0, 0.5, 0] });
      else b.worn("chair", { turn: [0, variant ? 0.22 : -0.12, 0] });
    },
  },
  stool: { seat: true, build: (b) => void b.worn("stool") },
  bench: { seat: true, build: (b) => void b.worn("bench") },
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
      const barrel = (x: number, z: number, s: number) =>
        b.worn(`barrel-${s < 1 ? 1 : 0}`, {
          at: [x, 0, z],
          scale: s,
          turn: [0, x * 4 + variant, 0],
        });
      if (variant === 2) {
        b.worn("barrel-burst");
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
  brazier: brazier(),
  /** Broad and heaped with coals: it lights the middle of a hall from its sides. */
  "great-brazier": brazier(1.3, 6.4),
  candles: {
    flames: [
      { at: [0, 0.42, 0], size: 0.32 },
      { at: [-0.18, 0.28, 0.12], size: 0.26 },
      { at: [0.2, 0.32, 0.06], size: 0.26 },
    ],
    build(b) {
      b.add("stone", rock(0.36, 1), DARK_STONE, { at: [0, 0.03, 0], scale: [1.1, 0.3, 1] });
      candle(b, 0, 0.1, 0, 0.27);
      candle(b, -0.18, 0.08, 0.12, 0.15);
      candle(b, 0.2, 0.08, 0.06, 0.2);
      candle(b, 0.05, 0.08, 0.21, 0.09);
      b.add("plain", tube(0.1, 0.14, 0.03, 9), "#b8a988", { at: [0, 0.12, 0.02] });
    },
  },
  /** Two dozen stubs on the floor, lit for somebody: together they light as far as a fire. */
  "many-candles": {
    flames: [{ at: [0, 0.6, 0], size: 0.7, covered: true, reach: 5.6 }],
    build(b) {
      for (let i = 0; i < 24; i++) {
        // The tallest in the middle, the others around it in a loose spiral.
        const far = 0.1 * Math.sqrt(i) + scatter(i, 971) * 0.05;
        const round = i * 2.4;
        const [x, z] = [Math.cos(round) * far, Math.sin(round) * far];
        candle(b, x, 0.02, z, 0.06 + (1 - far / 0.6) * 0.26 + scatter(i, 972) * 0.1);
      }
      b.add("plain", tube(0.3, 0.42, 0.03, 13), "#b8a988", { at: [0, 0.015, 0] });
      b.add("plain", tube(0.16, 0.2, 0.025, 9), "#c7b99a", { at: [0.34, 0.012, 0.22] });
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
  // Under a hole in the roof.
  "daylit-well": { ...RELICS["well"]!, daylight: 1.5 },
  "daylit-lectern": { ...RELICS["lectern"]!, wall: false, angled: 0.35, daylight: 1.3 },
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
      hearth(b);
    },
  },
  // Low, and nearly out: somebody left in a hurry.
  "cook-fire": {
    angled: 0.3,
    flames: [{ at: [0, 0.2, 0], size: 0.62, hue: "embers", reach: 5.8 }],
    build(b) {
      hearth(b);
      b.worn("cook-pot");
      tankard(b, [0.62, 0, 0.3], 0.9);
    },
  },
  "crate-stack": { wall: true, build: (b) => void b.worn("crate-1") },
  ...STORIES,
  "stairs-up": STAIRS_UP,
  pier: { angled: 0.5, build: (b) => void b.worn("pier") },
  buttress: { wall: true, build: (b) => void b.worn("buttress", { at: [0, 0, -0.866] }) },
  "fallen-bookcase": {
    angled: 0.9,
    build(b) {
      b.worn("bookcase-fallen");
      // What slid off its shelves: a heap at its foot, then a trail.
      for (let i = 0; i < 16; i++) {
        const far = (i / 16) ** 1.5;
        const open = i % 5 === 3;
        book(b, i % 6, {
          at: [
            (scatter(i, 921) - 0.5) * (1.3 - far * 0.5) + far * 0.3,
            i < 6 && i % 2 ? 0.095 : 0.034,
            0.82 + far * 1.05 + scatter(i, 922) * 0.16,
          ],
          turn: open
            ? [0.5, scatter(i, 923) * 6.28, 0]
            : [0, scatter(i, 923) * 6.28, Math.PI / 2 + (scatter(i, 924) - 0.5) * 0.16],
        });
      }
    },
  },
  rug: {
    angled: 0.55,
    build(b) {
      // Trodden thin, its ends torn, one corner turned over.
      for (const side of hanging(1.5, 2.3, (v, x, down) => {
        let z = down - 1.15;
        const pattern = Math.max(Math.abs(x) / 0.75, Math.abs(z) / 1.15);
        // Torn ends, and a bite out of one side.
        const end = Math.max(0, Math.abs(z) - 0.85) / 0.3;
        const torn =
          lumps(x * 5, 0, Math.sign(z), 931) * 0.5 + scatter(Math.round(x * 30), 932) * 0.18;
        z -= Math.sign(z) * end * Math.max(0, torn) * 0.2;
        const bite = Math.exp(-(((z - 0.35) / 0.17) ** 2)) * Math.max(0, -x - 0.52) * 0.8;
        const flat = x + bite + Math.sin(z * 2.2) * 0.04;
        const ruck = Math.exp(-(((z + x * 0.4 - 0.35) / 0.09) ** 2));
        const ruck2 = Math.exp(-(((z - x * 0.3 + 0.5) / 0.07) ** 2)) * Math.max(0, x + 0.2);
        // The corner rolls back over itself.
        const past = Math.max(0, (x * 0.72 + z * 0.69 - 0.93) / 0.12);
        const roll = Math.min(past, 3.6);
        const back = past > 0 ? 0.12 * (past - Math.sin(roll)) : 0;
        v.set(
          flat - back * 0.72,
          0.008 + ruck * 0.045 + ruck2 * 0.04 + 0.1 * (1 - Math.cos(roll)),
          z - back * 0.69,
        );
        // Two bands round it with a row of lozenges between, one large lozenge in the middle.
        const band = (pattern > 0.7 && pattern < 0.74) || (pattern > 0.88 && pattern < 0.92);
        const along = Math.abs(x) / 0.75 > Math.abs(z) / 1.15 ? z : x;
        const row =
          Math.abs(pattern - 0.81) / 0.055 + Math.abs(((along * 5.2 + 20) % 1) - 0.5) * 2.2 < 0.9;
        const ring = Math.abs(x) * 1.5 + Math.abs(z);
        const middle = (ring > 0.5 && ring < 0.62) || ring < 0.24;
        const thin = 0.72 + 0.4 * lumps(x * 3, 0, z * 3, 933);
        const ink = band ? 0.3 : row || middle ? 2.1 : 1;
        return thin * ink * (1 - ruck * 0.2) * (past > 2 ? 0.7 : 1);
      }))
        b.add("cloth", side, "#8f5648");
    },
  },
  niche: {
    hung: { back: 0, standing: { build: () => {} } },
    flames: [{ at: [0.05, 1.12, 0.3], size: 0.25, covered: true }],
    build: (b) => void shrine(b),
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
          return 0.92 + 0.08 * lumps(x * 9, i, far * 9, 907);
        }))
          b.add("plain", side, roll(3) < 0.4 ? "#94866a" : "#a59879", {
            at: [(roll(4) - 0.5) * 1.2, 0, (roll(5) - 0.5) * 1.1],
            turn: [0, roll(6) * 6.28, 0],
          });
        // Two or three lines of a hurried hand, none as long as the next.
        for (let line = 0; line < 2 + (i % 2); line++) {
          const wide = 0.1 + scatter(line, i, 908) * 0.06;
          const from = -0.09 + line * 0.052;
          b.add(
            "plain",
            hanging(wide, 0.008, (v, x, down) => {
              const at = x + wide / 2 - 0.085;
              const far = from + down + Math.sin(at * 60 + line * 2) * 0.0035;
              v.set(at, 0.0135 + i * 0.003 + curl * (Math.abs(at + far * 0.6) / 0.2) ** 3, far);
              return 1;
            })[0]!,
            "#4a3a30",
            {
              at: [(roll(4) - 0.5) * 1.2, 0, (roll(5) - 0.5) * 1.1],
              turn: [0, roll(6) * 6.28, 0],
            },
          );
        }
      }
    },
  },
  banner: {
    hung: { back: 0.01, standing: { build: () => {} } },
    build: (b) => WALL_DRESSING["torn-banner"]!.build(b, 0),
  },
};

/** What a prop with a model this client does not know is drawn as: a plain block. */
export const UNKNOWN_PROP: PropModel = {
  build: (b) => void b.add("wood", box(0.7, 0.7, 0.7), OAK, { at: [0, 0.35, 0] }),
};

/** A niche somebody kept: a skull, and candles burnt out in front of it. */
function shrine(b: SceneryBuilder): void {
  b.worn("niche");
  skull(b, -0.04, 1.03, 0.13, 0.25);
  candle(b, 0.17, 0.92, 0.19, 0.12);
  candle(b, 0.24, 0.92, 0.15, 0.06);
  candle(b, -0.22, 0.92, 0.17, 0.08);
}

/** Props so low that a lamp on the wall behind them hangs clear of them. */
export const LOW_PROPS: ReadonlySet<string> = new Set([
  "barrel",
  "bench",
  "bones",
  "candles",
  "chair",
  "chest",
  "cloaked-friend",
  "crate",
  "crate-stack",
  "debris",
  "fallen-beams",
  "fallen-card",
  "fallen-pillar",
  "hoard",
  "last-owner",
  "left-packs",
  "log-seat",
  "mushrooms",
  "pallet",
  "papers",
  "pew",
  "rat-cages",
  "rat-heap",
  "rubble",
  "rug",
  "sack",
  "set-table",
  "spilled-coins",
  "stool",
  "struck-floor",
  "table",
  "urns",
  "wood-pile",
  "writing-desk",
]);

/** What sets out a long wall, its face at z = 0. */
export const BAYS: Readonly<Record<string, PropModel>> = {
  pilaster: { build: (b) => void b.worn("pilaster") },
  "pilaster-high": { build: (b) => void b.worn("pilaster-high") },
  "pilaster-tall": { build: (b) => void b.worn("pilaster-tall") },
  "blind-arch": {
    build(b) {
      b.worn("blind-arch");
      // The wall within it lies in its shade.
      stain(b, [0, 1.25, 0.075], [1, 0, 0], [0, 1.45, 0], "#ffffff", [0, 0, 1], "shade");
    },
  },
  // Each has a light of its own, or nobody would see how deep it is.
  "great-arch": {
    flames: [{ at: [0, 1.62, 0.42], size: 0.5, covered: true, reach: 3.3 }],
    build(b) {
      b.worn("great-arch");
      b.add("iron", limb(0.012, 0.012, 0.6, 5), IRON, { at: [0, 1.96, 0.36] });
      b.worn("lantern", { at: [0, 1.5, 0.36] });
      lanternLight(b, [0, 1.5, 0.36]);
      stain(b, [0, 1.15, 0.075], [0.95, 0, 0], [0, 1.4, 0], "#ffffff", [0, 0, 1], "shade");
    },
  },
  "great-door": {
    flames: [{ at: [-1.5, 1.92, 0.72], size: 0.5, covered: true, reach: 3.3 }],
    build(b) {
      b.worn("great-door");
      b.worn("lantern-arm", { at: [-1.5, 2.05, 0.34] });
      lanternLight(b, [-1.5, 1.8, 0.69]);
    },
  },
  // On the front of a flat pillar.
  "pillar-lantern": {
    flames: [{ at: [0, 1.62, 0.57], size: 0.5, covered: true, reach: 3.3 }],
    build(b) {
      b.worn("lantern-arm", { at: [0, 1.75, 0.225] });
      lanternLight(b, [0, 1.5, 0.57]);
    },
  },
};

/** Dressing on a wall's face: the wall's surface is at z = 0, the room towards +z. */
export const WALL_DRESSING: Readonly<Record<string, PropModel>> = {
  "torn-banner": {
    // A torn banner.
    build(b) {
      b.add("wood", tube(0.025, 0.025, 0.74, 6), DARK_OAK, {
        at: [0, 1.95, 0.07],
        turn: [0, 0, Math.PI / 2],
      });
      // Two hooks driven into the wall carry the pole.
      for (const x of [-0.34, 0.34]) {
        b.add("iron", box(0.05, 0.14, 0.02), IRON, { at: [x, 1.94, 0.01] });
        b.add("iron", box(0.022, 0.022, 0.1), IRON, { at: [x, 1.915, 0.055] });
        b.add("iron", box(0.022, 0.06, 0.02), IRON, { at: [x, 1.94, 0.105] });
      }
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
        b.add("hung", side, CLOTH);
      for (const at of [0.06, 0.82])
        b.add("hung", hanging(0.6, 0.045, (v, x, down) => lay(v, x, at + down, 0.007))[0]!, GOLD);
      // A sword under a crescent, sewn on.
      const sewn = (wide: number, high: number, at: number, bow = 0) =>
        b.add(
          "hung",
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
  "wall-chains": {
    // Chains and a shackle.
    build(b) {
      for (const [x, n] of [
        [-0.22, 7],
        [0.24, 5],
      ] as const) {
        // A plate on the wall, a staple in it, and the ring through that.
        b.add("iron", box(0.13, 0.15, 0.024), IRON, {
          at: [x, 1.92, 0.012],
          turn: [0, 0, x * 0.3],
        });
        b.add("iron", ring(0.04, 0.013, 10), LIGHT_IRON, {
          at: [x, 1.92, 0.045],
          turn: [0, Math.PI / 2, 0],
        });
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
  shrine: { build: (b) => void shrine(b) },
  "wall-duct": {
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
  trophy: {
    // A shield over crossed swords.
    build(b) {
      b.worn("trophy", { at: [0, 1.42, 0] });
    },
  },
};

/** Let into the floor in the middle of a room, about a unit across to either side. */
export const FLOOR_MIDDLES: Readonly<Record<string, PropModel>> = {
  inlay: { build: (b) => void b.worn("inlay-0") },
  "broken-inlay": {
    build(b) {
      b.worn("inlay-1");
      stones(b, 7, 0.8, 0.05, 107);
    },
  },
};

/** Dressing lying on the floor, underfoot: nothing that looks like it blocks the way. */
export const FLOOR_DRESSING: Readonly<Record<string, PropModel>> = {
  "few-stones": { build: (b) => stones(b, 6, 0.6, 0.065, 101) },
  "small-stones": { build: (b) => stones(b, 8, 0.7, 0.05, 103) },
  "broken-boards": {
    build(b) {
      stones(b, 3, 0.5, 0.08, 105);
      b.worn("splinters", { scale: 0.8 });
    },
  },
  "dropped-bones": {
    // A few bones, dropped.
    build(b) {
      bone(b, 0.3, { at: [0, 0.03, 0], turn: [Math.PI / 2, 0, 0.5] }, 0.017);
      bone(b, 0.2, { at: [0.2, 0.025, 0.16], turn: [Math.PI / 2, 0, 1.9] }, 0.013);
      bone(b, 0.13, { at: [-0.16, 0.025, 0.2], turn: [Math.PI / 2, 0, -0.6] }, 0.012);
    },
  },
};
