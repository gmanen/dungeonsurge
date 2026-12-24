/**
 * Weapons, shields and other things held in the hands, by the model names
 * the data uses (`items[].model`, `monsters[].figure.gear`). Each is built
 * with its grip at the origin and pointing along +z, its flat facing up.
 */
import { BoxGeometry, Vector3, type Group } from "three";
import type { Trinket } from "../idles.ts";
import { PropBuilder, type FigureMaterials, type Paint } from "../rig.ts";
import {
  ball,
  bend,
  box,
  cone,
  gem,
  limb,
  loft,
  put,
  ring,
  tube,
  turned,
  type Triple,
} from "../shapes.ts";

/** How a weapon is used: which strike the figure makes with it. */
export type StrikeStyle = "slash" | "thrust" | "heavy" | "shoot" | "magic" | "claw";

export interface HeldModel {
  hand: "right" | "left";
  /** Both hands go to it. */
  both?: boolean;
  /** Weapons: how it strikes. Shields and orbs have none. */
  style?: StrikeStyle;
  /** It hangs in the air over the open hand. */
  floats?: boolean;
  /** Where it goes while exploring. */
  stow: "belt" | "back";
  build(p: PropBuilder, trim: string): void;
  /** Theirs looks different: by who holds it (`who` in the parts of an appearance). */
  own?: Readonly<Record<string, HeldModel["build"]>>;
  /** What holds it at the belt when it is put away, and stays there when it is drawn. */
  sheath?(p: PropBuilder): void;
  /** On the back: how high its middle is, from the chest. */
  hangs?: number;
  /** On the back its head is above the shoulder, not its handle: nobody drags a spear's point behind them. */
  headUp?: boolean;
  /** With its head up: how far along it the loop is that holds it on the back, just under a heavy head. */
  slung?: number;
  /** Bows: how far each end is from the grip. */
  strung?: number;
}

const STEEL = "#6a7078";
const DARK_STEEL = "#545a62";
/** The ground edge of a blade. */
const BRIGHT = "#8d99a3";
const WOOD = "#7a5230";
const DARK_WOOD = "#3d2618";
const LEATHER = "#4a3020";
const DARK_LEATHER = "#2f2421";
const HORSEHAIR = "#6b3029";
const GOLD = "#d9a63c";
const DARK_GOLD = "#8a5a1c";
/** Stones set in weapons, as in the outfits (tools/kit/outfits.py). */
const STONE = "#35a89a";

/** Along +z: three.js cylinders and cones point up. */
const FORWARD = [Math.PI / 2, 0, 0] as const;

/** Iron that has lain in a grave. */
const GRAVE_IRON = "#5c5a58";
const RUST = "#5e3d2b";
const DEEP_RUST = "#432a20";
const OLD_WOOD = "#5b4a38";

const METALS: ReadonlySet<Paint> = new Set([STEEL, DARK_STEEL, GOLD, BRIGHT, GRAVE_IRON]);

/**
 * A double-edged blade along +z: ground from a flat middle to thin edges, a
 * groove down its first two thirds, widest above the guard, a long point.
 * The groove is shallow: the outline of a wall turned from the camera shows
 * through its edge as a row of dots.
 */
function blade(p: PropBuilder, length: number, width: number, from: number): void {
  const w = width / 2;
  const deep = Math.min(0.015, width * 0.17);
  const at = (t: number, k: number, groove: number): Triple[] => {
    const z = from + length * t;
    const x = [-w, -w * 0.5, -w * 0.18, w * 0.18, w * 0.5, w].map((v) => v * k);
    const d = deep * (0.35 + 0.65 * k);
    const y = [0, d, d * groove, d * groove, d, 0];
    const top = x.map((v, i): Triple => [v, y[i] as number, z]);
    return [
      ...top,
      ...top
        .slice(1, -1)
        .reverse()
        .map(([a, b, c]): Triple => [a, -b, c]),
    ];
  };
  p.add(
    loft([
      at(0, 0.82, 0.8),
      at(0.05, 1, 0.8),
      at(0.4, 0.9, 0.8),
      at(0.7, 0.81, 0.8),
      at(0.74, 0.79, 1),
      at(0.82, 0.74, 1),
      at(0.92, 0.45, 1),
      at(1, 0.02, 1),
    ]),
    STEEL,
  );
}

function bow(p: PropBuilder, half: number, trim: string): void {
  // The belly faces -y, the string runs along z on the other side.
  const depth = half * 0.42;
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const a = -1 + (2 * i) / steps;
    const b = -1 + (2 * (i + 1)) / steps;
    const y = (t: number) => -depth * (1 - t * t);
    const dz = (b - a) * half;
    const dy = y(b) - y(a);
    const length = Math.hypot(dz, dy);
    const mid = (a + b) / 2;
    p.add(tube(0.02, 0.024 - Math.abs(mid) * 0.008, length * 1.1, 6), WOOD, {
      at: [0, (y(a) + y(b)) / 2 + depth, mid * half],
      turn: [Math.PI / 2 - Math.atan2(dy, dz), 0, 0],
    });
  }
  p.add(tube(0.032, 0.032, 0.14, 8), trim, { turn: FORWARD });
}

/** A bar along +z with its four edges cut off: at each `z` half as wide and as high as given. */
function bar(
  steps: ReadonlyArray<readonly [z: number, wide: number, high: number, cut: number]>,
): ReturnType<typeof loft> {
  return loft(
    steps.map(([z, w, h, c]): Triple[] => [
      [-w, h - c, z],
      [-w + c, h, z],
      [w - c, h, z],
      [w, h - c, z],
      [w, -h + c, z],
      [w - c, -h, z],
      [-w + c, -h, z],
      [-w, -h + c, z],
    ]),
  );
}

/** Leather wound round a shaft from `from` to `to`, each turn a little over the last. */
function wound(p: PropBuilder, from: number, to: number, radius: number): void {
  const turns = Math.round((to - from) / 0.034);
  const long = (to - from) / turns;
  for (let i = 0; i < turns; i++)
    p.add(
      tube(radius + 0.0045, radius + 0.0085, long * 1.08, 8),
      i % 2 === 0 ? LEATHER : DARK_LEATHER,
      { at: [0, 0, from + (i + 0.5) * long], turn: [Math.PI / 2 + 0.16, 0, 0] },
    );
}

/** Dame Ysolt's: a forged head that widens towards two bevelled faces, held on the shaft by two iron straps. */
function warHammer(p: PropBuilder, trim: string): void {
  const HEAD = 0.86;
  const across = { at: [0, 0, HEAD], turn: [0, Math.PI / 2, 0] } as const;
  p.add(tube(0.025, 0.029, 1.13, 8), WOOD, { at: [0, 0, 0.3], turn: FORWARD });
  wound(p, -0.2, 0.16, 0.027);
  p.add(tube(0.034, 0.034, 0.018, 10), trim, { at: [0, 0, 0.17], turn: FORWARD });
  p.add(tube(0.036, 0.028, 0.05, 8), STEEL, { at: [0, 0, -0.262], turn: FORWARD });
  // The block, narrow in the middle.
  p.add(
    bar([
      [-0.17, 0.106, 0.096, 0.026],
      [-0.09, 0.084, 0.076, 0.022],
      [0.09, 0.084, 0.076, 0.022],
      [0.17, 0.106, 0.096, 0.026],
    ]),
    DARK_STEEL,
    across,
  );
  for (const side of [-1, 1]) {
    // A groove, then the face with its worn edge.
    const face = (steps: ReadonlyArray<readonly [number, number, number, number]>) =>
      bar(steps.map(([z, w, h, c]) => [z * side, w, h, c] as const));
    p.add(
      face([
        [0.165, 0.112, 0.102, 0.028],
        [0.18, 0.112, 0.102, 0.028],
      ]),
      GRAVE_IRON,
      across,
    );
    p.add(
      face([
        [0.18, 0.122, 0.112, 0.03],
        [0.192, 0.13, 0.12, 0.032],
        [0.226, 0.13, 0.12, 0.032],
        [0.242, 0.112, 0.102, 0.028],
      ]),
      STEEL,
      across,
    );
    p.add(
      face([
        [0.24, 0.092, 0.082, 0.022],
        [0.25, 0.084, 0.074, 0.02],
      ]),
      DARK_STEEL,
      across,
    );
    // Copper round the middle, on both sides of the shaft.
    p.add(
      face([
        [0.034, 0.09, 0.082, 0.024],
        [0.04, 0.095, 0.087, 0.025],
        [0.056, 0.095, 0.087, 0.025],
        [0.062, 0.09, 0.082, 0.024],
      ]),
      trim,
      across,
    );
    // The straps go down the shaft, each with two rivets.
    p.add(box(0.034, 0.012, 0.3), STEEL, { at: [0, side * 0.031, HEAD - 0.2] });
    for (const z of [HEAD - 0.31, HEAD - 0.16])
      p.add(ball(0.0095, 6), trim, { at: [0, side * 0.038, z], scale: [1, 0.6, 1] });
  }
  // The shaft comes through, with a wedge in it.
  p.add(
    bar([
      [HEAD + 0.07, 0.045, 0.04, 0.012],
      [HEAD + 0.108, 0.038, 0.034, 0.012],
    ]),
    STEEL,
  );
  p.add(tube(0.02, 0.022, 0.026, 8), WOOD, { at: [0, 0, HEAD + 0.118], turn: FORWARD });
}

/** Veska's: a leaf-shaped point with a ridge, two short wings under it, and a tassel. */
function wingedSpear(p: PropBuilder): void {
  p.add(tube(0.02, 0.023, 1.72, 8), WOOD, { at: [0, 0, 0.18], turn: FORWARD });
  wound(p, -0.13, 0.16, 0.0215);
  wound(p, 0.44, 0.61, 0.021);
  p.add(cone(0.024, 0.12, 8), DARK_STEEL, { at: [0, 0, -0.73], turn: [-Math.PI / 2, 0, 0] });
  p.add(tube(0.028, 0.028, 0.022, 8), GOLD, { at: [0, 0, -0.665], turn: FORWARD });
  // The point: thin edges, high along the middle.
  const leaf = (z: number, w: number, h: number): Triple[] => [
    [-w, 0, z],
    [-w * 0.26, h * 0.62, z],
    [0, h, z],
    [w * 0.26, h * 0.62, z],
    [w, 0, z],
    [w * 0.26, -h * 0.62, z],
    [0, -h, z],
    [-w * 0.26, -h * 0.62, z],
  ];
  p.add(
    loft([
      leaf(1.08, 0.02, 0.017),
      leaf(1.12, 0.036, 0.018),
      leaf(1.17, 0.056, 0.018),
      leaf(1.22, 0.06, 0.017),
      leaf(1.3, 0.046, 0.014),
      leaf(1.37, 0.027, 0.01),
      leaf(1.43, 0.002, 0.002),
    ]),
    STEEL,
  );
  p.add(tube(0.019, 0.03, 0.2, 8), DARK_STEEL, { at: [0, 0, 1.0], turn: FORWARD });
  for (const z of [0.905, 1.085])
    p.add(tube(0.034 - (z > 1 ? 0.01 : 0), 0.034 - (z > 1 ? 0.01 : 0), 0.02, 8), GOLD, {
      at: [0, 0, z],
      turn: FORWARD,
    });
  for (const side of [-1, 1])
    p.add(
      loft([
        [
          [side * 0.015, 0.009, 0.96],
          [side * 0.015, -0.009, 0.96],
          [side * 0.015, -0.009, 1.02],
          [side * 0.015, 0.009, 1.02],
        ],
        [
          [side * 0.055, 0.007, 0.985],
          [side * 0.055, -0.007, 0.985],
          [side * 0.055, -0.007, 1.03],
          [side * 0.055, 0.007, 1.03],
        ],
        [
          [side * 0.078, 0.002, 1.03],
          [side * 0.078, -0.002, 1.03],
          [side * 0.078, -0.002, 1.05],
          [side * 0.078, 0.002, 1.05],
        ],
      ]),
      STEEL,
    );
  // The tassel: six soft strands of dyed horsehair that lie along the shaft, gathered under a band.
  p.add(tube(0.031, 0.031, 0.026, 8), DARK_LEATHER, { at: [0, 0, 0.882], turn: FORWARD });
  for (let i = 0; i < 6; i++) {
    const long = [0.24, 0.19, 0.26, 0.21, 0.25, 0.18][i] as number;
    const sway = [0.5, -0.35, 0.3, -0.5, 0.4, -0.3][i] as number;
    const at = (t: number, out: number, w: number, thick: number): Triple[] => {
      const a = (i / 6) * Math.PI * 2 + sway * t * t;
      return Array.from({ length: 6 }, (_, k): Triple => {
        const b = (k / 6) * Math.PI * 2;
        const [along, off] = [Math.cos(b) * w, out + Math.sin(b) * thick];
        return [
          Math.cos(a) * off - Math.sin(a) * along,
          Math.sin(a) * off + Math.cos(a) * along,
          0.885 - long * t,
        ];
      });
    };
    p.add(
      loft([
        at(0, 0.026, 0.012, 0.006),
        at(0.25, 0.037, 0.018, 0.01),
        at(0.55, 0.036, 0.017, 0.01),
        at(0.8, 0.031, 0.01, 0.007),
        at(1, 0.027, 0.001, 0.001),
      ]),
      HORSEHAIR,
    );
  }
}

/** A blade that rust and other blades have eaten into, on both edges. */
function chipped(p: PropBuilder): void {
  // Along it: how far it reaches to either side.
  const edge: ReadonlyArray<readonly [z: number, left: number, right: number]> = [
    [0.09, 0.05, 0.05],
    [0.2, 0.055, 0.052],
    [0.225, 0.054, 0.034],
    [0.255, 0.054, 0.05],
    [0.36, 0.053, 0.052],
    [0.385, 0.036, 0.052],
    [0.4, 0.03, 0.051],
    [0.43, 0.05, 0.051],
    [0.52, 0.05, 0.05],
    [0.54, 0.05, 0.03],
    [0.575, 0.05, 0.026],
    [0.6, 0.049, 0.045],
    [0.7, 0.046, 0.043],
    [0.715, 0.034, 0.042],
    [0.74, 0.042, 0.04],
    [0.82, 0.02, 0.03],
    // Its point is broken off.
    [0.845, 0.004, 0.024],
  ];
  p.add(
    loft(
      edge.map(([z, left, right]) => {
        const flat = 0.013;
        return [
          [-left, 0, z],
          [-left * 0.45, flat, z],
          [right * 0.45, flat, z],
          [right, 0, z],
          [right * 0.45, -flat, z],
          [-left * 0.45, -flat, z],
        ];
      }),
    ),
    GRAVE_IRON,
  );
  // Both edges are worn bright, so that the blade shows against a dark floor when the arm goes up.
  for (const side of [-1, 1])
    p.add(
      loft(
        edge.map(([z, left, right]) => {
          const reach = side < 0 ? left : right;
          const inner = reach * 0.74;
          return [
            [side * (reach + 0.002), 0, z],
            [side * inner, 0.0085, z],
            [side * inner, -0.0085, z],
          ];
        }),
      ),
      "#bcc2c6",
      { line: false },
    );
  // Rust has run along it in uneven streaks, from the guard and from the notches.
  for (const [x, z, half, long] of [
    [-0.012, 0.095, 0.011, 0.2],
    [0.013, 0.1, 0.008, 0.12],
    [0.012, 0.25, 0.007, 0.15],
    [-0.008, 0.39, 0.009, 0.17],
    [0.009, 0.55, 0.01, 0.16],
    [-0.004, 0.7, 0.006, 0.09],
  ] as const) {
    const streak = (k: number, high: number, share: number) =>
      loft(
        [0, 0.12, 0.35, 0.6, 0.82, 1].map((t, i) => {
          const w = half * k * ([0.7, 1, 0.6, 0.72, 0.3, 0.02][i] as number);
          const at = x + Math.sin(z * 40 + i * 1.9) * half * 0.3;
          const along = z + long * share * t;
          return [
            [at - w, high, along],
            [at + w, high, along],
            [at + w, -high, along],
            [at - w, -high, along],
          ];
        }),
      );
    p.add(streak(1, 0.0138, 1), RUST, { line: false });
    p.add(streak(0.45, 0.0146, 0.6), DEEP_RUST, { line: false });
  }
}

/** What is left of a round shield: six boards, two of them hacked short, and pieces of the rim. */
function wreck(p: PropBuilder): void {
  const r = 0.33;
  const wide = 0.108;
  // How far up and down each board still goes, and its colour.
  const boards = [
    [1, 1, "#483b2c"],
    [1, 0.62, "#403425"],
    [1, 1, "#504033"],
    [0.74, 1, "#443729"],
    [0.36, 1, "#4c3d2f"],
    [0.5, 1, "#3e3226"],
  ] as const;
  boards.forEach(([high, low, colour], i) => {
    const x = (i - 2.5) * wide;
    const board = bend(new BoxGeometry(wide - 0.007, 0.036, 1, 4, 1, 1), (v) => {
      const up = v.z > 0;
      const reach = up ? high : low;
      const round = Math.sqrt(Math.max(0.001, r * r - (x + v.x) ** 2));
      const jag = reach < 1 ? Math.sin((x + v.x) * 95 + i) * 0.028 : 0;
      v.z = (up ? 1 : -1) * Math.min(round, reach * r + jag);
      v.y -= 0.05 * (1 - ((x + v.x) / r) ** 2) - Math.sin(i * 1.7) * 0.004;
    });
    p.add(board, colour, { at: [x, 0, 0] });
    const y = -0.0195 - 0.05 * (1 - (x / r) ** 2) + Math.sin(i * 1.7) * 0.004;
    for (const [dx, from, to] of [
      [-0.026, -0.2, 0.1],
      [0.02, -0.24, -0.02],
    ] as const)
      p.add(new BoxGeometry(0.005, 0.004, to - from), DARK_WOOD, {
        at: [x + dx * (i % 2 ? 1 : -1), y, (from + to) / 2],
        line: false,
      });
  });
  // The iron rim, where it still holds. Angles from the top, over its left.
  for (const [from, to] of [
    [-3.35, -1.5],
    [-1.28, -0.2],
    [1.75, 2.75],
  ] as const) {
    const n = Math.max(3, Math.round((to - from) / 0.2));
    p.add(
      loft(
        Array.from({ length: n + 1 }, (_, i): Triple[] => {
          const a = from + ((to - from) * i) / n;
          const at = (k: number, y: number): Triple => [Math.sin(a) * k, y, Math.cos(a) * k];
          return [
            at(r - 0.034, -0.032),
            at(r + 0.014, -0.022),
            at(r + 0.014, 0.022),
            at(r - 0.034, 0.024),
          ];
        }),
      ),
      GRAVE_IRON,
    );
    for (let a = from + 0.15; a < to; a += 0.42)
      p.add(ball(0.0125, 7), RUST, {
        at: [Math.sin(a) * (r - 0.012), -0.03, Math.cos(a) * (r - 0.012)],
        line: false,
      });
  }
  // A band of iron across, and a dented boss.
  p.add(
    bend(new BoxGeometry(0.6, 0.012, 0.05, 10, 1, 1), (v) => {
      v.y -= 0.022 + 0.05 * (1 - (v.x / r) ** 2);
    }),
    RUST,
    { at: [0, 0, -0.1] },
  );
  p.add(ball(0.082, 16), GRAVE_IRON, { at: [0, -0.066, 0], scale: [1, 0.62, 1] });
  p.add(box(0.5, 0.03, 0.05), DARK_WOOD, { at: [0, 0.03, 0] });
}

/** A branch that grew crooked, on it a cage of ribs, in that a cold flame. */
function graveStaff(p: PropBuilder): void {
  const path: ReadonlyArray<readonly [x: number, z: number, r: number]> = [
    [0.01, -0.76, 0.02],
    [0.035, -0.55, 0.024],
    [-0.012, -0.3, 0.023],
    [0, -0.08, 0.022],
    [0, 0.08, 0.022],
    [0.03, 0.3, 0.025],
    [-0.015, 0.52, 0.024],
    [0.02, 0.66, 0.032],
    [0, 0.74, 0.046],
  ];
  p.add(
    loft(
      path.map(([x, z, r]) =>
        Array.from({ length: 8 }, (_, i): Triple => {
          const a = (i / 8) * Math.PI * 2 + z;
          const k = r * (i % 2 ? 1.08 : 0.94);
          return [x + Math.cos(a) * k, Math.sin(a) * k, z];
        }),
      ),
      true,
    ),
    OLD_WOOD,
  );
  p.add(cone(0.016, 0.13, 6), OLD_WOOD, { at: [0.06, 0.01, 0.4], turn: [Math.PI / 2, 0, -0.75] });
  p.add(cone(0.014, 0.1, 6), OLD_WOOD, { at: [-0.05, -0.01, 0.57], turn: [Math.PI / 2, 0, 0.8] });
  for (const z of [0.12, 0.15, 0.18]) p.add(ring(0.026, 0.007, 10), LEATHER, { at: [0.004, 0, z] });
  const bone = "#a89f86";
  const bar = (points: readonly Triple[], r: number) =>
    points.slice(1).forEach((to, i) => {
      const from = new Vector3(...(points[i] as Triple));
      const way = new Vector3(...to).sub(from);
      const mid = from.clone().addScaledVector(way, 0.5);
      p.add(tube(r, r, way.length() * 1.12, 6), bone, {
        at: [mid.x, mid.y, mid.z],
        turn: [Math.atan2(way.z, way.y), 0, -Math.asin(way.x / way.length())],
      });
    });
  // Five ribs that close over the flame, one of them snapped.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const along: ReadonlyArray<readonly [number, number]> = [
      [0.03, 0.74],
      [0.09, 0.79],
      [0.112, 0.87],
      [0.092, 0.95],
      [0.045, 1.01],
    ];
    bar(
      along
        .slice(0, i === 2 ? 3 : 5)
        .map(([r, z]): Triple => [Math.cos(a) * r, Math.sin(a) * r, z]),
      0.0115,
    );
  }
  // The flame: three tongues of it, white in the middle.
  const tongue = (r: number, long: number) =>
    turned(
      [
        [0.001, -0.3 * long],
        [0.7 * r, -0.2 * long],
        [r, 0],
        [0.82 * r, 0.22 * long],
        [0.4 * r, 0.5 * long],
        [0.001, 0.78 * long],
      ],
      14,
    );
  for (const [x, y, z, r, long, lean] of [
    [0, 0, 0.86, 0.066, 0.24, 0.06],
    [0.03, 0.014, 0.9, 0.036, 0.23, -0.2],
    [-0.03, -0.014, 0.88, 0.034, 0.17, 0.28],
  ] as const)
    p.add(tongue(r, long), "#4fd8bd", {
      at: [x, y, z],
      turn: [Math.PI / 2, 0, lean],
      glow: 1,
      line: false,
    });
  p.add(tongue(0.045, 0.15), "#dffff6", {
    at: [0, -0.03, 0.85],
    turn: FORWARD,
    glow: 1,
    line: false,
  });
}

/** What bends in a bow: its string, in two halves, and the arrow on it. */
export interface Bowstring {
  /** `hand`: where the fingers are, in the bow's own space. `held`: how firmly they have the string, 0 to 1. `arrow`: one is on it. */
  draw(hand: Vector3, held: number, arrow: boolean): void;
}

function strung(group: Group, half: number, materials: FigureMaterials): Bowstring {
  const wood = group.children.slice();
  const depth = half * 0.42;
  const thread = () => {
    const p = new PropBuilder();
    // One long, to be stretched.
    p.add(tube(0.005, 0.005, 1, 4), "#efe8d8", { at: [0, 0, 0.5], turn: FORWARD });
    return p.build(materials);
  };
  const strings = [thread(), thread()] as const;
  const p = new PropBuilder(METALS);
  // From the string, along +z.
  p.add(tube(0.008, 0.008, 0.88, 6), WOOD, { at: [0, 0, 0.44], turn: FORWARD });
  p.add(cone(0.026, 0.09, 5), STEEL, { at: [0, 0, 0.91], turn: FORWARD });
  for (const turn of [0, Math.PI / 2])
    p.add(box(0.062, 0.005, 0.12), "#b9b094", { at: [0, 0, 0.09], turn: [0, 0, turn] });
  const arrow = p.build(materials);
  group.add(...strings, arrow);
  const nock = new Vector3();
  const tip = new Vector3();
  const way = new Vector3();
  const ahead = new Vector3(0, 0, 1);
  const string: Bowstring = {
    draw(hand, held, nocked) {
      nock.set(0, depth, 0).lerp(hand, held);
      // The wood gives: its ends come back and closer together.
      const bend = Math.min(1, Math.max(0, nock.y - depth) / half) * 0.45;
      for (const mesh of wood) mesh.scale.set(1, 1 + bend, 1 - bend * 0.2);
      strings.forEach((part, i) => {
        tip.set(0, depth * (1 + bend), half * (1 - bend * 0.2) * (i ? -1 : 1));
        way.copy(tip).sub(nock);
        part.position.copy(nock);
        part.scale.set(1, 1, way.length());
        part.quaternion.setFromUnitVectors(ahead, way.normalize());
      });
      arrow.visible = nocked;
      arrow.position.copy(nock);
      // Past the grip, beside the hand that holds it.
      arrow.quaternion.setFromUnitVectors(ahead, way.set(0, 0, 0.03).sub(nock).normalize());
    },
  };
  string.draw(nock, 0, false);
  return string;
}

/** Points round a disc that bulges to -y, `r` out from its middle. */
function dome(radii: readonly number[], wide: number, tall: number, high: number, sides = 28) {
  return loft(
    radii.map((r) =>
      Array.from({ length: sides }, (_, i): Triple => {
        const a = (i / sides) * Math.PI * 2;
        return [Math.sin(a) * r * wide, -high * (1 - r * r), Math.cos(a) * r * tall];
      }),
    ),
    true,
  );
}

/** Five corners, the lowest a point, bowed round the arm: bare steel in front, boards behind. Its face looks along -y. */
function towerShield(p: PropBuilder, _trim = "", field = STEEL, leaf = false): void {
  /** How far before the fist its middle is: the hand holds the narrow loop behind it. */
  const ahead = 0.085;
  const bow = (x: number): number => (x / 0.29) ** 2 * 0.075 - ahead;
  const corners: ReadonlyArray<readonly [number, number]> = [
    [0, 0.47],
    [0.29, 0.4],
    [0.265, -0.1],
    [0, -0.52],
    [-0.265, -0.1],
    [-0.29, 0.4],
  ];
  /** Round the shield, `k` of its size, `up` off its bowed face. */
  const round = (k: number, up: number, steps = 5): Triple[] =>
    corners.flatMap(([x, z], i) => {
      const [x2, z2] = corners[(i + 1) % corners.length] as readonly [number, number];
      return Array.from({ length: steps }, (_, j): Triple => {
        const t = j / steps;
        const a = (x + (x2 - x) * t) * k;
        const b = (z + (z2 - z) * t) * k;
        return [a, bow(a) - up, b];
      });
    });
  // The face rises to a ridge down the middle, so that it breaks into a light and a dark half.
  const face = (k: number, up: number): Triple[] =>
    round(k, up).map(([x, y, z]): Triple => [x, y - 0.045 * (1 - Math.abs(x) / 0.29), z]);
  p.add(
    loft(
      [0.02, 0.3, 0.6, 0.82, 0.87].map((k) => face(k, 0.012)),
      true,
    ),
    field,
  );
  // The rim, turned over the edge.
  p.add(
    loft(
      [
        face(0.86, 0.008),
        face(0.865, 0.022),
        face(0.88, 0.027),
        face(0.965, 0.027),
        face(0.985, 0.022),
        face(1, 0.012),
        round(1, -0.02),
        round(0.9, -0.022),
      ],
      true,
      false,
    ),
    STEEL,
  );
  p.add(loft([round(0.9, -0.018), round(0.02, -0.018)], true), DARK_WOOD);
  corners.forEach(([x, z], i) => {
    const [x2, z2] = corners[(i + 1) % corners.length] as readonly [number, number];
    for (const t of [0.12, 0.5]) {
      const a = (x + (x2 - x) * t) * 0.925;
      const y = bow(a) - 0.045 * (1 - Math.abs(a) / 0.29) - 0.028;
      p.add(ball(0.0135, 7), BRIGHT, { at: [a, y, (z + (z2 - z) * t) * 0.925], line: false });
    }
  });
  if (leaf) oakLeaf(p, (x) => bow(x) - 0.045 * (1 - Math.abs(x) / 0.29));
  else boss(p, ahead);
  // Behind: two iron bands, on each a loop of leather, a wide one for the forearm and a narrow one for the hand.
  for (const [z, half, wide] of [
    [0.2, 0.1, 0.09],
    [-0.04, 0.062, 0.045],
  ] as const) {
    p.add(
      bend(box(0.46, 0.012, 0.05), (v) => {
        v.y += bow(v.x);
      }),
      DARK_STEEL,
      { at: [0, 0.024, z] },
    );
    const strap = [-1, -0.75, -0.35, 0.35, 0.75, 1].map((t): Triple[] => {
      const y = 0.036 - ahead + 0.062 * Math.min(1, (1 - Math.abs(t)) * 1.9);
      const across = half * t;
      return [
        [across, y, z - wide / 2],
        [across, y, z + wide / 2],
        [across, y + 0.01, z + wide / 2],
        [across, y + 0.01, z - wide / 2],
      ];
    });
    p.add(loft(strap), LEATHER);
    for (const m of [-1, 1])
      p.add(ball(0.012, 7), BRIGHT, { at: [m * half * 0.93, 0.052 - ahead, z], line: false });
  }
}

/** A lozenge, its ridge upright, so that one half is light and the other dark. */
function boss(p: PropBuilder, ahead: number): void {
  const lozenge = (k: number, y: number, long = 0.15): Triple[] => [
    [0, y, 0.03 + long * k],
    [0.088 * k, y + 0.012, 0.03],
    [0, y, 0.03 - long * k],
    [-0.088 * k, y + 0.012, 0.03],
  ];
  p.add(loft([lozenge(1, -0.05 - ahead), lozenge(0.96, -0.068 - ahead)], false, false), STEEL);
  p.add(loft([lozenge(0.96, -0.068 - ahead), lozenge(0.03, -0.118 - ahead, 3.2)], true), BRIGHT);
}

/** A golden oak leaf laid on a shield, whose face lies at `face(x)`: its lobes, the rib down its middle, the stalk. */
function oakLeaf(p: PropBuilder, face: (x: number) => number): void {
  const long = 0.27;
  const strip = (wide: (t: number) => number, up: number, from: number, to: number): Triple[][] =>
    Array.from({ length: 57 }, (_, i): Triple[] => {
      const t = from + ((to - from) * i) / 56;
      const [w, z] = [wide(t), 0.29 - t * long * 1.62];
      return [
        [-w, face(w) - up, z],
        [0, face(0) - up - 0.004, z],
        [w, face(w) - up, z],
        [0, face(0) - 0.01, z],
      ];
    });
  const lobes = (t: number): number =>
    0.004 +
    0.15 *
      Math.sin(Math.PI * Math.min(1, t ** 0.8)) ** 0.55 *
      (0.45 + 0.55 * Math.abs(Math.sin(t * 3.5 * Math.PI + 0.6)) ** 0.6);
  p.add(loft(strip(lobes, 0.024, 0, 1)), GOLD);
  p.add(
    loft(
      strip((t) => 0.004 + 0.006 * t, 0.031, 0.1, 1.24),
      true,
    ),
    DARK_GOLD,
    { line: false },
  );
}

/** A soldier's sword: a straight guard, a disc at the end, nothing on it that shines. */
function plainSword(p: PropBuilder): void {
  blade(p, 0.78, 0.098, 0.09);
  p.add(
    bend(box(0.25, 0.03, 0.034), (v) => {
      // Thicker towards the ends, and turned a little towards the point.
      const out = Math.abs(v.x) / 0.125;
      v.y *= 0.85 + 0.35 * out;
      v.z = v.z * (0.85 + 0.35 * out) + 0.014 * out * out;
    }),
    STEEL,
    { at: [0, 0, 0.08] },
  );
  p.add(box(0.046, 0.044, 0.05), DARK_STEEL, { at: [0, 0, 0.082] });
  p.add(tube(0.016, 0.02, 0.15, 9), DARK_LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
  for (let i = 0; i < 6; i++)
    p.add(ring(0.0195, 0.0036, 9), LEATHER, {
      at: [0, 0, 0.042 - i * 0.021],
      turn: [0, 0.3, 0],
      line: false,
    });
  p.add(put(ball(0.034, 10), { scale: [1, 0.55, 1] }), STEEL, { at: [0, 0, -0.106] });
}

/**
 * What a blade goes into, drawn where the blade is when it is put away: the
 * mouth under the guard, the point at its foot, and a loop of leather that
 * goes round the belt. The blade starts at `from`, is `long` and half `w` wide.
 */
const sheath =
  (from: number, long: number, w: number) =>
  (p: PropBuilder): void => {
    const at = (t: number, k: number, more = 0): Triple[] => {
      const [x, y, z] = [w * 1.16 * k + more, w * 0.47 * k + more, from + long * t];
      return [
        [-x, 0, z],
        [-x * 0.5, y, z],
        [x * 0.5, y, z],
        [x, 0, z],
        [x * 0.5, -y, z],
        [-x * 0.5, -y, z],
      ];
    };
    p.add(loft([at(0.05, 1.02), at(0.52, 0.95), at(0.91, 0.82)]), DARK_LEATHER);
    p.add(loft([at(0.036, 1.02, 0.005), at(0.11, 1, 0.005)]), STEEL);
    p.add(loft([at(0.86, 0.83, 0.004), at(0.985, 0.74, 0.003), at(1.075, 0.15)]), STEEL);
    // The frog, riveted round the sheath.
    p.add(loft([at(0.154, 1, 0.007), at(0.346, 0.97, 0.007)]), LEATHER);
    for (const t of [0.186, 0.314])
      for (const x of [-0.6, 0.6])
        for (const m of [-1, 1])
          p.add(ball(0.0085, 6), BRIGHT, {
            at: [w * x, (w * 0.47 + 0.007) * m, from + long * t],
            line: false,
          });
  };

/** A loop of leather on the belt, for what has a shaft: at `z` of it, `r` wide. */
const loop =
  (z: number, r: number) =>
  (p: PropBuilder): void => {
    p.add(tube(r, r * 1.08, 0.055, 9), LEATHER, { at: [0, 0, z], turn: FORWARD });
    p.add(box(0.035, 0.012, 0.13), LEATHER, { at: [0, -r - 0.004, z - 0.03] });
    p.add(ball(0.0085, 6), BRIGHT, { at: [0, -r - 0.012, z], line: false });
  };

function shield(p: PropBuilder, wide: number, tall: number, trim: string): void {
  // Held on the forearm: its face looks along -y... turned outwards by the hand.
  const high = 0.075;
  const on = (r: number): number => -high * (1 - r * r);
  // The boards, dark seams between them, and the back.
  p.add(dome([0.001, 0.3, 0.6, 0.86], wide, tall, high), WOOD);
  p.add(put(tube(wide * 0.95, wide * 0.95, 0.012, 28), { at: [0, 0.012, 0] }), DARK_WOOD);
  for (const x of [-0.56, -0.28, 0.28, 0.56]) {
    const long = Math.sqrt(0.8 ** 2 - x * x) * tall;
    const seam = bend(new BoxGeometry(0.007, 0.006, long * 2, 1, 1, 8), (v) => {
      v.y += on(Math.hypot(v.x / wide + x, v.z / tall)) - 0.001;
    });
    p.add(seam, DARK_WOOD, { at: [x * wide, 0, 0], line: false });
  }
  // A painted star with four long points and four short ones.
  const star = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 ? 0.24 : i % 4 ? 0.46 : 0.7;
    return [Math.sin(a) * r, Math.cos(a) * r] as const;
  });
  const lift = (k: number, up: number) =>
    star.map(([x, z]): Triple => [x * k * wide, on(Math.hypot(x, z) * k) - up, z * k * tall]);
  p.add(loft([lift(0.02, 0.02), lift(0.5, 0.014), lift(1, 0.006), lift(1, -0.004)], true), trim);
  // A broad rim of iron, turned over at its edge, with rivets; the boss in a collar of its own.
  const rim = (r: number, y: number): Triple[] =>
    Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      return [Math.sin(a) * r * wide, y, Math.cos(a) * r * tall];
    });
  p.add(
    loft(
      [
        rim(0.83, on(0.83) + 0.004),
        rim(0.84, on(0.84) - 0.012),
        rim(0.95, -0.02),
        rim(1.02, -0.004),
        rim(1.02, 0.02),
        rim(0.94, 0.022),
        rim(0.83, on(0.83) + 0.004),
      ],
      true,
      false,
    ),
    STEEL,
  );
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    p.add(ball(0.013, 7), GOLD, {
      at: [Math.sin(a) * wide * 0.905, -0.029, Math.cos(a) * tall * 0.905],
      line: false,
    });
  }
  p.add(put(tube(0.075, 0.092, 0.022, 18), { at: [0, on(0) - 0.012, 0] }), STEEL);
  p.add(ball(0.066, 16), GOLD, { at: [0, on(0) - 0.024, 0], scale: [1, 0.72, 1] });
}

/** Boards of uneven length, each with its own colour: how high and low each reaches, from the left. */
const BOARDS = [
  [0.4, -0.46, "#54443a"],
  [0.45, -0.43, "#5f4d40"],
  [0.42, -0.48, "#4b3c33"],
  [0.46, -0.36, "#5a4a3c"],
  [0.33, -0.44, "#504037"],
] as const;

/** How far before the fist the boards are. */
const OUT = -0.1;

/** A cellar door off its hinges: boards, two straps of iron, and the ring it was lifted by. */
function door(p: PropBuilder, trim: string): void {
  const wide = 0.136;
  BOARDS.forEach(([high, low, colour], i) => {
    const x = (i - 2) * wide;
    const board = bend(box(wide - 0.008, 0.05, high - low), (v) => {
      // Split and worn ends, and none of them quite flat.
      if (Math.abs(v.z) > 0.1) v.z += Math.sin(v.x * 37 + i * 2.1) * 0.022;
      v.y += Math.sin(i * 1.7) * 0.007;
    });
    p.add(board, colour, {
      at: [x, OUT, (high + low) / 2],
      turn: [0, Math.sin(i * 2.3) * 0.012, 0],
    });
    // Its grain, and a knot.
    for (const [dx, from, to] of [
      [-0.035, -0.26, 0.28],
      [0.028, -0.33, 0.05],
      [0.036, 0.12, 0.3],
    ] as const)
      p.add(new BoxGeometry(0.006, 0.004, to - from), DARK_WOOD, {
        at: [x + dx * (i % 2 ? 1 : -1), OUT - 0.0265 + Math.sin(i * 1.7) * 0.007, (from + to) / 2],
        line: false,
      });
  });
  for (const z of [-0.25, 0.25]) {
    const strap = bend(box(0.7, 0.022, 0.085), (v) => {
      // A hinge's long tongue: broad at one side, pointed at the other.
      if (v.x > 0) v.z *= 0.42;
    });
    p.add(strap, DARK_STEEL, { at: [0.005, OUT - 0.034, z], turn: [0, z * 0.12, 0] });
    p.add(tube(0.034, 0.034, 0.13, 10), DARK_STEEL, { at: [-0.35, OUT - 0.02, z], turn: FORWARD });
    for (const x of [-0.27, -0.13, 0.01, 0.15, 0.28])
      p.add(ball(0.017, 7), trim, { at: [x, OUT - 0.047, z + x * -z * 0.12], line: false });
  }
  // Behind it, a bar for the arm.
  p.add(box(0.62, 0.04, 0.07), DARK_WOOD, { at: [0, OUT + 0.045, 0] });
  p.add(box(0.13, 0.02, 0.13), DARK_STEEL, {
    at: [0.02, OUT - 0.034, 0],
    turn: [0, Math.PI / 4, 0],
  });
  p.add(ball(0.026, 8), DARK_STEEL, { at: [0.02, OUT - 0.05, 0.035] });
  p.add(ring(0.078, 0.014, 18), STEEL, {
    at: [0.02, OUT - 0.062, -0.045],
    turn: [Math.PI / 2, 0, 0],
  });
}

export const HELD: Readonly<Record<string, HeldModel>> = {
  sword: {
    hand: "right",
    style: "slash",
    stow: "belt",
    sheath: sheath(0.09, 0.78, 0.049),
    own: { hale: plainSword },
    build(p, trim) {
      blade(p, 0.78, 0.098, 0.09);
      // The guard: arms that sweep towards the point and end in knobs, a stone in the middle.
      for (const m of [-1, 1]) {
        const arm = [0, 0.045, 0.09, 0.13].map((x, i): Triple[] => {
          const z = 0.078 + (x / 0.13) ** 2 * 0.04;
          const w = [0.026, 0.02, 0.016, 0.019][i] as number;
          const h = [0.022, 0.016, 0.013, 0.015][i] as number;
          const ring: Triple[] = [
            [x * m, h, z],
            [x * m, 0, z + w],
            [x * m, -h, z],
            [x * m, 0, z - w],
          ];
          return m > 0 ? ring : ring.reverse();
        });
        p.add(loft(arm), GOLD);
        p.add(ball(0.019, 9), GOLD, { at: [0.137 * m, 0, 0.12] });
      }
      p.add(ball(0.03, 10), GOLD, { at: [0, 0, 0.085], scale: [1, 1, 1.25] });
      for (const m of [-1, 1])
        p.add(ball(0.015, 9), STONE, {
          at: [0, 0.023 * m, 0.088],
          scale: [1, 0.8, 1.3],
          line: false,
        });
      p.add(tube(0.017, 0.02, 0.15, 9), LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
      for (let i = 0; i < 6; i++)
        p.add(ring(0.0195, 0.0042, 9), "#6d4a33", {
          at: [0, 0, 0.042 - i * 0.021],
          turn: [0, 0.3, 0],
          line: false,
        });
      p.add(put(ball(0.032, 10), { scale: [1, 0.7, 1] }), GOLD, { at: [0, 0, -0.102] });
      p.add(ball(0.017, 8), trim, { at: [0, 0, -0.128], line: false });
    },
  },
  dagger: {
    hand: "right",
    style: "slash",
    stow: "belt",
    sheath: sheath(0.06, 0.34, 0.03),
    build(p, trim) {
      blade(p, 0.34, 0.06, 0.06);
      p.add(box(0.13, 0.032, 0.03), DARK_STEEL, { at: [0, 0, 0.055] });
      p.add(tube(0.017, 0.019, 0.12, 7), trim, { at: [0, 0, -0.01], turn: FORWARD });
    },
    own: {
      // Nothing on it catches the light: a dark grip, a small plain guard.
      shade(p) {
        blade(p, 0.34, 0.055, 0.06);
        p.add(box(0.1, 0.028, 0.026), DARK_STEEL, { at: [0, 0, 0.055] });
        p.add(tube(0.016, 0.018, 0.12, 7), DARK_LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
        p.add(ball(0.021, 8), DARK_STEEL, { at: [0, 0, -0.075] });
      },
    },
  },
  mace: {
    hand: "right",
    style: "slash",
    stow: "belt",
    sheath: loop(0.13, 0.03),
    build(p, trim) {
      p.add(tube(0.02, 0.024, 0.6, 7), WOOD, { at: [0, 0, 0.18], turn: FORWARD });
      p.add(ball(0.09, 10), DARK_STEEL, { at: [0, 0, 0.5] });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        p.add(box(0.022, 0.08, 0.17), STEEL, {
          at: [Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0.5],
          turn: [0, 0, a - Math.PI / 2],
        });
      }
      p.add(tube(0.03, 0.03, 0.05, 8), trim, { at: [0, 0, -0.1], turn: FORWARD });
    },
  },
  wand: {
    hand: "right",
    style: "magic",
    stow: "belt",
    sheath: loop(0.06, 0.024),
    build(p, trim) {
      // A crooked twig that has closed round a splinter of crystal.
      const bends: Triple[] = [
        [0, 0, -0.06],
        [0.004, 0.002, 0.04],
        [-0.007, 0.006, 0.1],
        [0.009, -0.002, 0.16],
        [0.001, 0.01, 0.21],
      ];
      for (let i = 1; i < bends.length; i++) {
        const [a, b] = [bends[i - 1]!, bends[i]!];
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
        const long = Math.hypot(...d);
        p.add(tube(0.0135 - i * 0.0016, 0.0155 - i * 0.0016, long + 0.01, 7), WOOD, {
          at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
          turn: [Math.PI / 2 - Math.asin(d[1] / long), 0, -Math.atan2(d[0], d[2])],
        });
      }
      p.add(tube(0.0185, 0.0185, 0.07, 8), LEATHER, { turn: FORWARD });
      p.add(cone(0.007, 0.05, 5), WOOD, { at: [0.018, 0, 0.175], turn: [Math.PI / 2, 0, -0.9] });
      p.add(gem(0.017), trim, { at: [0, 0.012, 0.225], scale: [0.8, 0.8, 1.5], glow: 0.7 });
    },
  },
  spear: {
    hand: "right",
    both: true,
    style: "thrust",
    stow: "back",
    headUp: true,
    build(p, trim) {
      p.add(tube(0.022, 0.022, 1.75, 7), WOOD, { at: [0, 0, 0.2], turn: FORWARD });
      blade(p, 0.34, 0.1, 1.06);
      p.add(tube(0.034, 0.03, 0.1, 8), GOLD, { at: [0, 0, 1.05], turn: FORWARD });
      p.add(cone(0.07, 0.2, 7), trim, { at: [0, 0.02, 0.95], turn: [Math.PI / 2, 0, 0] });
    },
    own: { veska: wingedSpear },
  },
  greatsword: {
    hand: "right",
    both: true,
    style: "heavy",
    stow: "back",
    build(p, trim) {
      blade(p, 1.12, 0.15, 0.14);
      p.add(box(0.38, 0.05, 0.06), DARK_STEEL, { at: [0, 0, 0.13] });
      p.add(tube(0.024, 0.026, 0.34, 7), trim, { at: [0, 0, -0.05], turn: FORWARD });
      p.add(ball(0.045, 8), GOLD, { at: [0, 0, -0.24] });
    },
  },
  hammer: {
    hand: "right",
    both: true,
    style: "heavy",
    stow: "back",
    headUp: true,
    slung: 0.7,
    build(p, trim) {
      p.add(tube(0.027, 0.03, 1.15, 7), WOOD, { at: [0, 0, 0.3], turn: FORWARD });
      p.add(box(0.44, 0.2, 0.22), DARK_STEEL, { at: [0, 0, 0.86] });
      p.add(box(0.1, 0.23, 0.25), trim, { at: [0, 0, 0.86] });
      p.add(box(0.05, 0.24, 0.26), STEEL, { at: [0.22, 0, 0.86] });
      p.add(box(0.05, 0.24, 0.26), STEEL, { at: [-0.22, 0, 0.86] });
    },
    own: { ysolt: warHammer },
  },
  shortbow: {
    hand: "left",
    both: true,
    style: "shoot",
    stow: "back",
    build: (p, trim) => bow(p, 0.48, trim),
    strung: 0.48,
  },
  longbow: {
    hand: "left",
    both: true,
    style: "shoot",
    stow: "back",
    build: (p, trim) => bow(p, 0.68, trim),
    strung: 0.68,
  },
  staff: {
    hand: "right",
    style: "magic",
    stow: "back",
    headUp: true,
    build(p, trim) {
      p.add(tube(0.024, 0.028, 1.55, 7), WOOD, { at: [0, 0, 0.02], turn: FORWARD });
      p.add(ring(0.11, 0.024, 12, Math.PI * 1.5), WOOD, {
        at: [0, 0, 0.88],
        turn: [Math.PI / 2, 0, -Math.PI / 4],
      });
      p.add(ball(0.068, 10), trim, { at: [0, 0, 0.88], glow: 1 });
      p.add(tube(0.034, 0.034, 0.05, 8), GOLD, { at: [0, 0, 0.74], turn: FORWARD });
    },
  },
  "round-shield": {
    hand: "left",
    stow: "back",
    build: (p, trim) => shield(p, 0.3, 0.3, trim),
  },
  "cellar-door": {
    hand: "left",
    stow: "back",
    build: door,
  },
  "chipped-sword": {
    hand: "right",
    style: "slash",
    stow: "belt",
    build(p) {
      chipped(p);
      // The guard: an iron bar, one end bent by a blow.
      p.add(
        bend(new BoxGeometry(0.25, 0.026, 0.034, 6, 1, 1), (v) => {
          if (v.x > 0.06) v.z += (v.x - 0.06) * 0.7;
        }),
        RUST,
        { at: [0, 0, 0.08] },
      );
      p.add(tube(0.016, 0.018, 0.16, 8), LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
      for (let i = 0; i < 4; i++)
        p.add(ring(0.0185, 0.005, 9), "#7d745c", { at: [0, 0, 0.04 - i * 0.03], line: false });
      p.add(ball(0.03, 9), GRAVE_IRON, { at: [0, 0, -0.1], scale: [1, 0.7, 1] });
    },
  },
  "broken-shield": { hand: "left", stow: "back", build: wreck },
  "grave-staff": { hand: "right", style: "magic", stow: "back", build: graveStaff },
  /** The leg of a table, with what held it on. */
  "nailed-club": {
    hand: "right",
    style: "slash",
    stow: "belt",
    build(p) {
      p.add(
        turned(
          [
            [0.024, -0.14],
            [0.03, -0.12],
            [0.021, -0.07],
            [0.021, 0.08],
            [0.036, 0.13],
            [0.026, 0.16],
            [0.034, 0.24],
            [0.056, 0.36],
            [0.062, 0.44],
            [0.045, 0.5],
            [0.066, 0.53],
            [0.068, 0.6],
            [0.04, 0.63],
          ],
          12,
        ),
        "#5a4432",
        { turn: FORWARD },
      );
      for (const z of [0.4, 0.46])
        p.add(tube(0.066, 0.066, 0.022, 12), DARK_STEEL, { at: [0, 0, z], turn: FORWARD });
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        p.add(cone(0.013, 0.12, 5), STEEL, {
          at: [Math.sin(a) * 0.095, Math.cos(a) * 0.095, 0.37 + (i % 4) * 0.066],
          turn: [0, 0, -a],
        });
      }
    },
  },
  "tower-shield": {
    hand: "left",
    stow: "back",
    hangs: -0.15,
    // Ser Aldric carries the leaf of his house on ivory, so that nobody takes him for Hale from behind.
    own: { aldric: (p, trim) => towerShield(p, trim, "#d8ccb0", true) },
    build: (p, trim) => towerShield(p, trim),
  },
  orb: {
    hand: "left",
    floats: true,
    stow: "belt",
    build(p, trim) {
      p.add(ball(0.05, 22), "#8fbccd", { glow: 0.4 });
      // Light gathers in its middle.
      p.add(ball(0.0512, 22), "#e2f6fa", {
        at: [-0.006, 0.004, 0],
        scale: [0.9, 0.66, 0.9],
        glow: 0.95,
        line: false,
      });
    },
  },
};

export const isHeld = (model: string): boolean => model in HELD;

export function buildHeld(
  model: string,
  trim: string,
  materials: FigureMaterials,
  who?: string,
): { group: Group; string: Bowstring | null } | null {
  const held = HELD[model];
  if (!held) return null;
  const p = new PropBuilder(METALS);
  ((who && held.own?.[who]) || held.build)(p, trim);
  const group = p.build(materials);
  return { group, string: held.strung ? strung(group, held.strung, materials) : null };
}

/** What a weapon goes into, drawn where the weapon is when it is put away. */
export function buildSheath(model: string, materials: FigureMaterials): Group | null {
  const held = HELD[model];
  if (!held?.sheath) return null;
  const p = new PropBuilder(METALS);
  held.sheath(p);
  return p.build(materials);
}

/** The torch every explorer carries: light is how the party sees. */
export function buildTorch(materials: FigureMaterials): Group {
  const p = new PropBuilder(METALS);
  p.add(limb(0.032, 0.02, 0.5, 7), WOOD, { at: [0, 0, 0.34], turn: [Math.PI / 2, 0, 0] });
  p.add(
    turned(
      [
        [0.02, 0],
        [0.05, 0.05],
        [0.06, 0.12],
        [0.03, 0.14],
      ],
      8,
    ),
    DARK_STEEL,
    {
      at: [0, 0, 0.28],
      turn: FORWARD,
    },
  );
  p.add(ball(0.055, 8), "#ff9a3c", { at: [0, 0, 0.44], scale: [1, 1, 1.4], glow: 1 });
  return p.build(materials);
}

/** Small things companions have in their hands at rest. A book lies open, its pages up, its top towards +z. */
export function buildTrinket(what: Trinket, materials: FigureMaterials): Group {
  const p = new PropBuilder(METALS);
  if (what === "pebble") p.add(ball(0.045, 7), "#a9a3ad", { scale: [1, 0.8, 1.15] });
  else if (what === "curio") {
    p.add(ball(0.05, 9), "#5fb8c4", { at: [0, 0.05, 0], glow: 0.35 });
    p.add(ring(0.055, 0.012, 14), GOLD, { at: [0, 0.05, 0], turn: [Math.PI / 2, 0, 0] });
    p.add(cone(0.035, 0.05, 8), GOLD, { at: [0, -0.01, 0] });
  } else {
    for (const x of [-1, 1]) {
      p.add(box(0.155, 0.014, 0.23), "#7a2f2a", {
        at: [x * 0.076, 0.012, 0],
        turn: [0, 0, x * 0.22],
      });
      p.add(box(0.14, 0.022, 0.21), "#eadfc4", {
        at: [x * 0.072, 0.03, 0],
        turn: [0, 0, x * 0.22],
      });
      for (let i = 0; i < 5; i++)
        p.add(box(0.1, 0.004, 0.008), "#8d8068", {
          at: [x * 0.075, 0.044, 0.07 - i * 0.035],
          turn: [0, 0, x * 0.22],
          line: false,
        });
    }
  }
  return p.build(materials);
}
