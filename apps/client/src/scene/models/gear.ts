/**
 * Weapons, shields and other things held in the hands, by the model names
 * the data uses (`items[].model`, `monsters[].figure.gear`). Each is built
 * with its grip at the origin and pointing along +z, its flat facing up.
 */
import type { Group } from "three";
import type { Trinket } from "../idles.ts";
import { PropBuilder, type FigureMaterials } from "../rig.ts";
import { ball, bend, box, cone, limb, put, ring, tube, turned } from "../shapes.ts";

/** How a weapon is used: which strike the figure makes with it. */
export type StrikeStyle = "slash" | "thrust" | "heavy" | "shoot" | "magic" | "claw";

export interface HeldModel {
  hand: "right" | "left";
  /** Both hands go to it. */
  both?: boolean;
  /** Weapons: how it strikes. Shields and orbs have none. */
  style?: StrikeStyle;
  /** Where it goes while exploring. */
  stow: "belt" | "back";
  build(p: PropBuilder, trim: string): void;
}

const STEEL = "#c3cad6";
const DARK_STEEL = "#7d8696";
const WOOD = "#7a5230";
const LEATHER = "#4a3020";
const GOLD = "#d9a63c";

/** Along +z: three.js cylinders and cones point up. */
const FORWARD = [Math.PI / 2, 0, 0] as const;

function blade(p: PropBuilder, length: number, width: number, from: number): void {
  const shape = bend(box(width, 0.022, length), (v) => {
    // Tapers to a point, thin at the edges.
    const t = v.z / length + 0.5;
    if (t > 0.5) v.x *= 0.12;
  });
  p.add(shape, STEEL, { at: [0, 0, from + length / 2] });
  p.add(box(width * 0.24, 0.034, length * 0.72), "#e9edf4", {
    at: [0, 0, from + length * 0.36],
  });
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

function shield(p: PropBuilder, wide: number, tall: number, square: boolean, trim: string): void {
  // Held on the forearm: its face looks along -y... turned outwards by the hand.
  const face = square
    ? bend(box(wide * 2, 0.05, tall * 2), (v) => {
        v.y += (v.x / wide) ** 2 * 0.07;
        if (v.z < 0) v.x *= 0.62;
      })
    : bend(put(ball(1, 18), { scale: [wide, 0.1, tall] }), (v) => {
        if (v.y > 0) v.y *= 0.2;
      });
  p.add(face, square ? DARK_STEEL : WOOD);
  if (square) {
    p.add(box(wide * 0.3, 0.06, tall * 1.7), trim, { at: [0, -0.025, 0] });
    p.add(box(wide * 1.5, 0.06, tall * 0.26), trim, { at: [0, -0.01, tall * 0.35] });
  } else {
    p.add(ring(wide, 0.03, 20), DARK_STEEL, { turn: FORWARD });
    p.add(ring(wide * 0.55, 0.018, 18), trim, { at: [0, -0.085, 0], turn: FORWARD });
  }
  p.add(ball(0.08, 10), GOLD, { at: [0, square ? -0.05 : -0.1, 0], scale: [1, 0.7, 1] });
}

export const HELD: Readonly<Record<string, HeldModel>> = {
  sword: {
    hand: "right",
    style: "slash",
    stow: "belt",
    build(p, trim) {
      blade(p, 0.72, 0.085, 0.09);
      p.add(box(0.24, 0.04, 0.045), GOLD, { at: [0, 0, 0.08] });
      p.add(tube(0.02, 0.022, 0.17, 7), LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
      p.add(ball(0.033, 8), trim, { at: [0, 0, -0.11] });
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
      p.add(tube(0.013, 0.022, 0.42, 6), WOOD, { at: [0, 0, 0.14], turn: FORWARD });
      p.add(ball(0.05, 8), trim, { at: [0, 0, 0.38], glow: 0.9 });
      p.add(ring(0.04, 0.012, 10), GOLD, { at: [0, 0, 0.33] });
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
    stow: "belt",
    build(p, trim) {
      p.add(ball(0.1, 12), trim, { at: [0, 0, 0.1], glow: 0.9 });
      p.add(ring(0.115, 0.014, 14), GOLD, { at: [0, 0, 0.1], turn: [0.5, 0.4, 0] });
    },
  },
};

export const isHeld = (model: string): boolean => model in HELD;

export function buildHeld(model: string, trim: string, materials: FigureMaterials): Group | null {
  const held = HELD[model];
  if (!held) return null;
  const p = new PropBuilder();
  held.build(p, trim);
  return p.build(materials);
}

/** The torch every explorer carries: light is how the party sees. */
export function buildTorch(materials: FigureMaterials): Group {
  const p = new PropBuilder();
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
  const p = new PropBuilder();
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
