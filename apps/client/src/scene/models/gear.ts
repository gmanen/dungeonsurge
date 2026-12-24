/**
 * Weapons, shields and other things held in the hands, by the model names
 * the data uses (`items[].model`, `monsters[].figure.gear`). Each is built
 * with its grip at the origin and pointing along +z, its flat facing up.
 */
import { BoxGeometry, type Group } from "three";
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
}

const STEEL = "#b4bdcc";
const DARK_STEEL = "#7d8696";
/** The ground edge of a blade. */
const BRIGHT = "#e9edf4";
const WOOD = "#7a5230";
const DARK_WOOD = "#3d2618";
const LEATHER = "#4a3020";
const GOLD = "#d9a63c";
/** Stones set in weapons, as in the outfits (tools/kit/outfits.py). */
const STONE = "#35a89a";

/** Along +z: three.js cylinders and cones point up. */
const FORWARD = [Math.PI / 2, 0, 0] as const;

const METALS: ReadonlySet<Paint> = new Set([STEEL, DARK_STEEL, GOLD, BRIGHT]);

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
  p.add(tube(0.005, 0.005, half * 2, 4), "#efe8d8", { at: [0, depth, 0], turn: FORWARD });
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

function shield(p: PropBuilder, wide: number, tall: number, square: boolean, trim: string): void {
  // Held on the forearm: its face looks along -y... turned outwards by the hand.
  if (square) {
    const face = bend(box(wide * 2, 0.05, tall * 2), (v) => {
      v.y += (v.x / wide) ** 2 * 0.07;
      if (v.z < 0) v.x *= 0.62;
    });
    p.add(face, DARK_STEEL);
    p.add(box(wide * 0.3, 0.06, tall * 1.7), trim, { at: [0, -0.025, 0] });
    p.add(box(wide * 1.5, 0.06, tall * 0.26), trim, { at: [0, -0.01, tall * 0.35] });
    p.add(ball(0.08, 10), GOLD, { at: [0, -0.05, 0], scale: [1, 0.7, 1] });
    return;
  }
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

export const HELD: Readonly<Record<string, HeldModel>> = {
  sword: {
    hand: "right",
    style: "slash",
    stow: "belt",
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
    build(p, trim) {
      blade(p, 0.34, 0.06, 0.06);
      p.add(box(0.13, 0.032, 0.03), DARK_STEEL, { at: [0, 0, 0.055] });
      p.add(tube(0.017, 0.019, 0.12, 7), trim, { at: [0, 0, -0.01], turn: FORWARD });
    },
  },
  mace: {
    hand: "right",
    style: "slash",
    stow: "belt",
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
    build(p, trim) {
      p.add(tube(0.022, 0.022, 1.75, 7), WOOD, { at: [0, 0, 0.2], turn: FORWARD });
      blade(p, 0.34, 0.1, 1.06);
      p.add(tube(0.034, 0.03, 0.1, 8), GOLD, { at: [0, 0, 1.05], turn: FORWARD });
      p.add(cone(0.07, 0.2, 7), trim, { at: [0, 0.02, 0.95], turn: [Math.PI / 2, 0, 0] });
    },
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
    build(p, trim) {
      p.add(tube(0.027, 0.03, 1.15, 7), WOOD, { at: [0, 0, 0.3], turn: FORWARD });
      p.add(box(0.44, 0.2, 0.22), DARK_STEEL, { at: [0, 0, 0.86] });
      p.add(box(0.1, 0.23, 0.25), trim, { at: [0, 0, 0.86] });
      p.add(box(0.05, 0.24, 0.26), STEEL, { at: [0.22, 0, 0.86] });
      p.add(box(0.05, 0.24, 0.26), STEEL, { at: [-0.22, 0, 0.86] });
    },
  },
  shortbow: {
    hand: "left",
    both: true,
    style: "shoot",
    stow: "back",
    build: (p, trim) => bow(p, 0.48, trim),
  },
  longbow: {
    hand: "left",
    both: true,
    style: "shoot",
    stow: "back",
    build: (p, trim) => bow(p, 0.68, trim),
  },
  staff: {
    hand: "right",
    style: "magic",
    stow: "back",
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
    build: (p, trim) => shield(p, 0.3, 0.3, false, trim),
  },
  "tower-shield": {
    hand: "left",
    stow: "back",
    build: (p, trim) => shield(p, 0.3, 0.46, true, trim),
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

export function buildHeld(model: string, trim: string, materials: FigureMaterials): Group | null {
  const held = HELD[model];
  if (!held) return null;
  const p = new PropBuilder(METALS);
  held.build(p, trim);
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
