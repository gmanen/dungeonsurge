/** Knives made to be thrown: one slip of steel each, without a guard, three spread in the hand and the rest in a row at the belt. */
import type { PropBuilder } from "../rig.ts";
import { box, loft, ring, tube, type Triple } from "../shapes.ts";
import { BRIGHT, DARK_LEATHER, DARK_STEEL, LEATHER, STEEL } from "./paints.ts";
import { brief, inTwo, nail, rivet } from "./smith.ts";

/** How the three are spread, in radians. */
const SPREAD = [-0.42, 0, 0.42];

/** Turned about y by `a` round the place where a hand closes, and moved aside by `y`. */
const fanned =
  (a: number, y: number) =>
  ([x, up, z]: Triple): Triple => {
    const pivot = -0.02;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [x * c + (z - pivot) * s, up + y, pivot + (z - pivot) * c - x * s];
  };

function knife(p: PropBuilder, trim: string, a: number, y: number): void {
  const at = fanned(a, y);
  const cut = (z: number, w: number, d: number): Triple[] =>
    (
      [
        [-w, 0],
        [-w * 0.45, d],
        [w * 0.45, d],
        [w, 0],
        [w * 0.45, -d],
        [-w * 0.45, -d],
      ] as const
    ).map(([x, up]) => at([x, up, z]));
  // Handle and blade are one piece: narrow behind, a broad leaf before.
  p.add(
    loft(
      [
        cut(-0.085, 0.012, 0.005),
        cut(-0.03, 0.01, 0.005),
        cut(0.045, 0.012, 0.006),
        cut(0.085, 0.031, 0.0075),
        cut(0.14, 0.036, 0.0075),
        cut(0.22, 0.025, 0.006),
        cut(0.3, 0.001, 0.001),
      ].filter((_, k) => !brief || k !== 1),
    ),
    STEEL,
  );
  // Both edges, ground bright.
  for (const side of [-1, 1])
    p.add(
      loft(
        (
          [
            [0.075, 0.026],
            [0.14, 0.0385],
            [0.22, 0.027],
            [0.303, 0.0015],
          ] as const
        ).map(([z, w]) => [
          at([side * w * 0.55, 0.0068, z]),
          at([side * w, 0, z]),
          at([side * w * 0.55, -0.0068, z]),
        ]),
      ),
      BRIGHT,
    );
  const [x, up, z] = at([0, 0, -0.098]);
  p.add(ring(0.016, 0.005, brief ? 6 : 10), DARK_STEEL, {
    at: [x, up, z],
    turn: [Math.PI / 2, 0, 0],
  });
  // Cord round the handle, in the owner's colour.
  for (const along of brief ? [0.005] : [-0.055, -0.035, -0.015, 0.005, 0.025]) {
    const [cx, cy, cz] = at([0, 0, along]);
    p.add(tube(0.0135, 0.0135, brief ? 0.09 : 0.017, brief ? 6 : 8), trim, {
      at: [cx, cy, cz],
      turn: [Math.PI / 2, 0, -a],
      line: false,
    });
  }
}

export const throwingKnives = inTwo((p, trim) => {
  for (const [k, a] of SPREAD.entries()) knife(p, trim, a, (k - 1) * 0.011);
});

/** What the three go into at the belt: a pocket for each, spread as they are in the hand, on one band of leather. */
const pouch = inTwo((p) => {
  p.add(box(0.2, 0.034, 0.05), DARK_LEATHER, { at: [0, 0, 0.115] });
  for (const [k, a] of SPREAD.entries()) {
    const at = fanned(a, (k - 1) * 0.011);
    const cut = (z: number, w: number, d: number): Triple[] =>
      (
        [
          [-w, -d * 0.5],
          [-w, d * 0.5],
          [-w * 0.6, d],
          [w * 0.6, d],
          [w, d * 0.5],
          [w, -d * 0.5],
          [w * 0.6, -d],
          [-w * 0.6, -d],
        ] as const
      ).map(([x, y]) => at([x, y, z]));
    p.add(
      loft([
        cut(0.1, 0.043, 0.014),
        cut(0.17, 0.045, 0.015),
        cut(0.25, 0.034, 0.013),
        cut(0.32, 0.012, 0.008),
      ]),
      LEATHER,
    );
    // Its mouth is bound with a darker strip.
    p.add(loft([cut(0.094, 0.046, 0.017), cut(0.116, 0.047, 0.0175)]), DARK_LEATHER);
    for (const m of [-1, 1])
      nail(p, rivet(0.007), BRIGHT, { at: at([0, 0.016 * m, 0.135]), line: false });
  }
});
export const knifePouch = (p: PropBuilder): void => pouch(p, "");
