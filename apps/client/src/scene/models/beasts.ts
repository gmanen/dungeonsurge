/** Four legs and more: the rat and the spider. Built facing +z, like the rest. */
import { BufferAttribute, MathUtils, type BufferGeometry } from "three";
import type { FigureSpec } from "../appearance.ts";
import { RigBuilder, type FigureInk, type Rig } from "../rig.ts";
import { ball, bend, box, cone, limb, scatter } from "../shapes.ts";

export function buildRat(spec: FigureSpec, ink: FigureInk): Rig {
  const b = new RigBuilder();
  const { main, trim } = spec.colors;
  b.bone("body", null, 0, 0.36, -0.05);
  b.bone("head", "body", 0, 0.08, 0.42);
  b.bone("jaw", "head", 0, -0.06, 0.06);
  b.bone("tail1", "body", 0, 0.0, -0.48);
  b.bone("tail2", "tail1", 0, 0, -0.32);
  b.bone("tail3", "tail2", 0, 0, -0.32);
  const legs = [
    ["legFR", -0.2, 0.26],
    ["legFL", 0.2, 0.26],
    ["legBR", -0.22, -0.28],
    ["legBL", 0.22, -0.28],
  ] as const;
  for (const [name, x, z] of legs) b.bone(name, "body", x, -0.06, z);

  b.add(
    "body",
    bend(ball(0.3, 24), (v) => {
      // Heavier behind, without a step on the way: the shade runs along it in one curve.
      const back = Math.min(1, Math.max(0, 0.5 - v.z / 0.5));
      v.x *= 1 + 0.1 * back;
      v.y *= 1 + 0.08 * back;
      v.z *= 1.65;
    }),
    main,
  );
  b.add("body", ball(0.22, 12), spec.skin, { at: [0, -0.12, 0], scale: [0.9, 0.7, 1.7] });
  // A ridge of coarse fur.
  for (let i = 0; i < 12; i++)
    b.add("body", cone(0.07, 0.2, 5), i % 2 ? trim : main, {
      at: [(scatter(i, 1) - 0.5) * 0.22, 0.27 - Math.abs(i - 6) * 0.012, 0.36 - i * 0.07],
      turn: [-1.05, 0, (scatter(i, 2) - 0.5) * 0.7],
    });
  b.add(
    "head",
    bend(ball(0.2, 14), (v) => {
      if (v.z > 0) {
        const t = v.z / 0.2;
        v.x *= 1 - t * 0.55;
        v.y *= 1 - t * 0.45;
        v.z *= 1.75;
        v.y -= t * 0.05;
      }
    }),
    main,
  );
  b.add("head", ball(0.045, 8), spec.skin, { at: [0, -0.045, 0.36] });
  for (const x of [-1, 1]) {
    b.add("head", ball(0.1, 10), spec.skin, {
      at: [x * 0.15, 0.17, -0.04],
      scale: [0.9, 1, 0.3],
      turn: [0, x * 0.5, 0],
    });
    b.add("head", ball(0.026, 8), "#b03a2e", { at: [x * 0.105, 0.05, 0.17], glow: 0.5 });
    b.add("head", box(0.018, 0.07, 0.012), "#f4ecd0", { at: [x * 0.014, -0.11, 0.31] });
    for (let i = 0; i < 2; i++)
      b.add("head", box(0.2, 0.006, 0.006), "#2a2220", {
        at: [x * 0.13, -0.03 - i * 0.02, 0.27],
        turn: [0, x * -0.35, x * (0.15 - i * 0.3)],
      });
  }
  b.add(
    "jaw",
    bend(ball(0.09, 9), (v) => {
      if (v.y > 0) v.y = 0;
      v.z *= 1.6;
    }),
    spec.skin,
    { at: [0, -0.02, 0.08] },
  );
  b.add("tail1", limb(0.05, 0.038, 0.32, 8), spec.skin, { turn: [Math.PI / 2, 0, 0] });
  b.add("tail2", limb(0.038, 0.026, 0.32, 8), spec.skin, { turn: [Math.PI / 2, 0, 0] });
  b.add("tail3", limb(0.026, 0.008, 0.34, 8), spec.skin, { turn: [Math.PI / 2, 0, 0] });
  for (const [name, , z] of legs) {
    const back = z < 0;
    b.add(name, limb(back ? 0.11 : 0.075, 0.04, 0.2, 8), main);
    b.add(name, box(0.08, 0.04, 0.18), spec.skin, { at: [0, -0.275, 0.05] });
    for (let k = -1; k <= 1; k++)
      b.add(name, cone(0.012, 0.06, 4), "#e9dfc4", {
        at: [k * 0.026, -0.275, 0.16],
        turn: [Math.PI / 2, 0, 0],
      });
  }
  return b.build(ink, "monster");
}

/** Leg pairs of the spider, front to back: how each splays. */
export const SPIDER_SPLAY = [0.95, 0.35, -0.3, -0.9] as const;

/** The spider's eyes. */
const VIOLET = "#9a8cc0";

/** A dark back whose edge, as seen from above, is lighter: in a pack each one keeps its outline. */
function pale(back: BufferGeometry, r: number): BufferGeometry {
  const p = back.getAttribute("position");
  const shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++)
    shade[i] = 1 + 1.3 * MathUtils.smoothstep(0.42 - p.getY(i) / r, 0, 0.16);
  return back.setAttribute("shade", new BufferAttribute(shade, 1));
}

export function buildSpider(spec: FigureSpec, ink: FigureInk): Rig {
  const b = new RigBuilder();
  const { main, trim } = spec.colors;
  b.bone("body", null, 0, 0.42, 0);
  b.bone("head", "body", 0, 0, 0.2);
  b.bone("abdomen", "body", 0, 0.05, -0.18);
  for (const [s, x] of [
    ["R", -1],
    ["L", 1],
  ] as const)
    for (let i = 0; i < 4; i++) {
      b.bone(`hip${s}${i}`, "body", x * 0.14, 0, 0.13 - i * 0.09);
      b.bone(`knee${s}${i}`, `hip${s}${i}`, x * 0.42, 0, 0);
    }
  b.add("body", pale(ball(0.2, 24), 0.2), main, { scale: [1, 0.72, 1.1] });
  b.add("abdomen", pale(ball(0.34, 34), 0.34), main, {
    at: [0, 0.08, -0.32],
    scale: [0.95, 0.85, 1.15],
  });
  for (let i = 0; i < 3; i++)
    b.add("abdomen", ball(0.1, 8), trim, {
      at: [0, 0.345 - i * 0.03, -0.18 - i * 0.16],
      scale: [1.5 - i * 0.3, 0.3, 0.7],
      turn: [-0.15 - i * 0.3, 0, 0],
      glow: 0.12,
    });
  for (let i = 0; i < 14; i++) {
    const a = scatter(i, 5) * Math.PI * 2;
    const h = 0.35 + scatter(i, 6) * 0.6;
    b.add("abdomen", cone(0.016, 0.13, 4), trim, {
      at: [
        Math.cos(a) * 0.3 * Math.cos(h),
        0.08 + 0.3 * Math.sin(h),
        -0.32 + Math.sin(a) * 0.36 * Math.cos(h),
      ],
      turn: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8],
    });
  }
  b.add("head", ball(0.14, 12), main, { at: [0, 0, 0.06], scale: [1.1, 0.85, 1] });
  for (const x of [-1, 1]) {
    b.add("head", ball(0.03, 8), VIOLET, { at: [x * 0.05, 0.055, 0.175], glow: 0.55 });
    b.add("head", ball(0.02, 7), VIOLET, { at: [x * 0.1, 0.075, 0.13], glow: 0.55 });
    b.add("head", ball(0.016, 7), VIOLET, { at: [x * 0.03, 0.1, 0.14], glow: 0.55 });
    b.add("head", limb(0.04, 0.03, 0.08, 7), spec.skin, { at: [x * 0.05, -0.05, 0.16] });
    b.add("head", cone(0.022, 0.12, 5), "#e8d8c0", {
      at: [x * 0.045, -0.17, 0.17],
      turn: [Math.PI, 0, 0],
    });
  }
  for (const [s, x] of [
    ["R", -1],
    ["L", 1],
  ] as const)
    for (let i = 0; i < 4; i++) {
      b.add(`hip${s}${i}`, limb(0.036, 0.03, 0.42, 6), main, { turn: [0, 0, (x * Math.PI) / 2] });
      b.add(`knee${s}${i}`, ball(0.038, 6), trim);
      b.add(`knee${s}${i}`, limb(0.03, 0.007, 0.74, 6), main);
    }
  return b.build(ink, "monster");
}
