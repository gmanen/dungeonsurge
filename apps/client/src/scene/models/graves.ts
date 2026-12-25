/**
 * What the dead still hold, besides the sword and shield most of them have:
 * as long and as broad to fight with, but no two alike in outline. The grip is
 * at the origin, blades go along z, and a shield looks along -y.
 */
import { BoxGeometry } from "three";
import type { PropBuilder } from "../rig.ts";
import { ball, bend, box, loft, ring, tube, type Triple } from "../shapes.ts";
import { DARK_WOOD, GRAVE_IRON, LEATHER, RUST } from "./paints.ts";

const FORWARD = [Math.PI / 2, 0, 0] as const;
const WORN = "#bcc2c6";
const CORD = "#7d745c";

/** Along a blade: how far it reaches to its back and to its edge. */
type Edge = ReadonlyArray<readonly [z: number, back: number, edge: number]>;

/** A blade with one edge: thick at the back, worn bright where it cuts. */
function oneEdged(p: PropBuilder, along: Edge, thick: number): void {
  p.add(
    loft(
      along.map(([z, back, edge]): Triple[] => [
        [-back, -thick, z],
        [-back, thick, z],
        [edge - Math.max(0.012, (edge + back) * 0.34), thick, z],
        [edge, 0, z],
        [edge - Math.max(0.012, (edge + back) * 0.34), -thick, z],
      ]),
    ),
    GRAVE_IRON,
  );
  p.add(
    loft(
      along.map(([z, back, edge]): Triple[] => {
        const inner = edge - Math.max(0.008, (edge + back) * 0.17);
        return [
          [edge + 0.002, 0, z],
          [inner, thick * 0.72, z],
          [inner, -thick * 0.72, z],
        ];
      }),
    ),
    WORN,
    { line: false },
  );
}

function hilt(p: PropBuilder): void {
  p.add(tube(0.017, 0.019, 0.16, 8), LEATHER, { at: [0, 0, -0.01], turn: FORWARD });
  for (let i = 0; i < 4; i++)
    p.add(ring(0.0195, 0.005, 9), CORD, { at: [0, 0, 0.04 - i * 0.03], line: false });
}

/** A butcher's blade made long: narrow at the guard, broad before its point, two pieces out of it. */
export function falchion(p: PropBuilder): void {
  oneEdged(
    p,
    [
      [0.09, 0.034, 0.04],
      [0.25, 0.036, 0.046],
      [0.3, 0.036, 0.05],
      [0.32, 0.036, 0.026],
      [0.35, 0.036, 0.054],
      [0.5, 0.038, 0.074],
      [0.53, 0.038, 0.05],
      [0.57, 0.039, 0.086],
      [0.68, 0.042, 0.104],
      [0.76, 0.044, 0.098],
      [0.82, 0.024, 0.068],
      [0.85, -0.02, 0.026],
    ],
    0.012,
  );
  for (const [x, z, half, long] of [
    [-0.012, 0.2, 0.01, 0.2],
    [0.016, 0.62, 0.013, 0.2],
    [-0.016, 0.7, 0.009, 0.12],
  ] as const)
    p.add(box(half * 2, 0.027, long), RUST, { at: [x, 0, z], line: false });
  p.add(box(0.2, 0.034, 0.034), RUST, { at: [0, 0, 0.082] });
  hilt(p);
  p.add(ball(0.034, 9), GRAVE_IRON, { at: [0, 0, -0.1], scale: [1.15, 0.7, 0.8] });
}

/** A rider's sword, slim and bent back, with a bow of iron round the fingers. */
export function sabre(p: PropBuilder): void {
  // How far it has bent back, at a height.
  const lean = (z: number): number => -0.16 * Math.max(0, (z - 0.12) / 0.73) ** 2 + 0.02;
  const wide: Edge = [
    [0.09, 0.02, 0.024],
    [0.22, 0.021, 0.025],
    [0.36, 0.021, 0.026],
    [0.44, 0.021, 0.026],
    [0.455, 0.021, 0.012],
    [0.48, 0.021, 0.026],
    [0.6, 0.02, 0.026],
    [0.7, 0.018, 0.025],
    [0.79, 0.012, 0.021],
    [0.86, -0.001, 0.004],
  ];
  oneEdged(
    p,
    wide.map(([z, back, edge]) => [z, back - lean(z), edge + lean(z)] as const),
    0.01,
  );
  p.add(box(0.13, 0.05, 0.022), RUST, { at: [0.012, 0, 0.082] });
  // The bow: from the guard round the fist to the pommel.
  p.add(
    loft(
      Array.from({ length: 9 }, (_, i): Triple[] => {
        const a = (i / 8) * Math.PI;
        const at = (k: number, y: number): Triple => [
          0.018 + Math.sin(a) * k,
          y,
          -0.012 + Math.cos(a) * (0.09 + (k - 0.062) * 0.6),
        ];
        return [at(0.055, -0.013), at(0.066, -0.013), at(0.066, 0.013), at(0.055, 0.013)];
      }),
    ),
    RUST,
  );
  hilt(p);
  p.add(ball(0.027, 9), GRAVE_IRON, { at: [0, 0, -0.1], scale: [1, 0.8, 1] });
}

/** Half the width of the tall shield at a height, its point below. */
const half = (z: number): number =>
  z > 0.12
    ? 0.27 - 0.03 * ((z - 0.12) / 0.26) ** 2
    : 0.27 * Math.sqrt(1 - ((0.12 - z) / 0.64) ** 2);
const [HIGH, LOW] = [0.38, -0.5];
/** What an axe left of its edge on one side: 1 is all of it. */
const kept = (x: number, z: number): number =>
  x > 0 ? 1 - 0.55 * Math.exp(-(((z - 0.12) / 0.075) ** 2)) : 1;
const bulge = (x: number): number => -0.055 * (1 - (x / 0.27) ** 2);

/** A foot soldier's shield, tall and pointed below: half of it still has its colour, and an axe went into the rim. */
export function tallShield(p: PropBuilder, trim: string): void {
  for (const side of [-1, 1]) {
    p.add(
      bend(new BoxGeometry(1, 0.034, 1, 3, 1, 22), (v) => {
        const z = LOW + (v.z + 0.5) * (HIGH - LOW);
        // Turned, not mirrored, or its faces would look inwards.
        const across = side < 0 ? 0.5 - v.x : v.x + 0.5;
        const x = side * across * half(z) * kept(side, z);
        const jag = kept(side, z) < 0.9 ? Math.sin(z * 160) * 0.012 * across : 0;
        v.set(x + jag, v.y + bulge(x), z);
      }),
      side < 0 ? trim : "#443729",
    );
  }
  // The rim, except where the axe went in. Down one side, round the point, up the other.
  const edge: Array<readonly [number, number]> = [];
  for (let i = 0; i <= 22; i++) edge.push([1, HIGH - (i / 22) * (HIGH - LOW)]);
  for (let i = 21; i >= 0; i--) edge.push([-1, HIGH - (i / 22) * (HIGH - LOW)]);
  const pieces: Array<typeof edge> = [[]];
  for (const e of edge)
    if (kept(e[0], e[1]) < 0.93) pieces.push([]);
    else pieces.at(-1)!.push(e);
  for (const piece of pieces.filter((q) => q.length > 1))
    p.add(
      loft(
        piece.map(([side, z]): Triple[] => {
          const x = side * half(z);
          const [y, k] = [bulge(x), z < LOW + 0.02 ? 0 : side];
          const down = z < LOW + 0.02 ? -1 : 0;
          return [
            [x - k * 0.032, y - 0.024, z - down * 0.032],
            [x + k * 0.012, y - 0.02, z + down * 0.012],
            [x + k * 0.012, y + 0.022, z + down * 0.012],
            [x - k * 0.032, y + 0.022, z - down * 0.032],
          ];
        }),
      ),
      GRAVE_IRON,
    );
  // A bar of iron down its middle, and the boss it was riveted under.
  p.add(box(0.05, 0.016, 0.74), GRAVE_IRON, { at: [0, bulge(0) - 0.022, -0.04] });
  for (const z of [0.27, 0.15, -0.15, -0.3])
    p.add(ball(0.013, 7), RUST, { at: [0, bulge(0) - 0.033, z], line: false });
  p.add(ball(0.1, 16), RUST, { at: [0, bulge(0) - 0.012, 0], scale: [1, 0.62, 1] });
  p.add(box(0.36, 0.05, 0.05), DARK_WOOD, { at: [0, 0.005, 0] });
}

/** All iron and no bigger than a plate: dented, with a spike. */
export function buckler(p: PropBuilder): void {
  const n = 24;
  const cut = (k: number, y: number): Triple[] =>
    Array.from({ length: n }, (_, i): Triple => {
      const a = (i / n) * Math.PI * 2;
      const out = Math.max(0, k - 0.1) / 0.13;
      const trod = out * 0.055 * Math.exp(-(((a - 4.1) / 0.45) ** 2));
      return [Math.sin(a) * (k - trod * 0.8), y + trod, Math.cos(a) * (k - trod * 0.8)];
    });
  p.add(
    loft([
      cut(0.226, 0.014),
      cut(0.236, 0),
      cut(0.226, -0.016),
      cut(0.2, -0.012),
      cut(0.105, -0.04),
      cut(0.095, -0.05),
      cut(0.075, -0.092),
      cut(0.036, -0.112),
    ]),
    GRAVE_IRON,
  );
  p.add(tube(0.004, 0.03, 0.09, 8), WORN, { at: [0, -0.15, 0], turn: [Math.PI, 0, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    p.add(ball(0.013, 7), RUST, {
      at: [Math.sin(a) * 0.15, -0.032, Math.cos(a) * 0.15],
      line: false,
    });
  }
  p.add(box(0.3, 0.03, 0.045), LEATHER, { at: [0, 0.012, 0] });
}
