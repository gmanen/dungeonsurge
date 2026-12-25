/**
 * What goblins carry off and fight with: shields that were a wheel and a
 * table, and two things from a kitchen. The grip is at the origin, a weapon
 * points along z, and a shield looks along -y.
 */
import { BoxGeometry } from "three";
import type { PropBuilder } from "../rig.ts";
import { ball, bend, box, loft, ring, tube, turned, type Triple } from "../shapes.ts";
import { DARK_STEEL, DARK_WOOD, LEATHER, RUST, STEEL } from "./paints.ts";

const FORWARD = [Math.PI / 2, 0, 0] as const;
const WORN = "#a9aeb2";

/** Boards side by side, cut to a round. */
function roundOfBoards(p: PropBuilder, r: number, y: number, colours: readonly string[]): void {
  const wide = (2 * r) / colours.length;
  colours.forEach((colour, i) => {
    const x = (i + 0.5) * wide - r;
    p.add(
      bend(new BoxGeometry(wide - 0.007, 0.026, 1, 4, 1, 1), (v) => {
        const high = Math.sqrt(Math.max(0.001, r * r - (x + v.x) ** 2));
        v.z = Math.sign(v.z) * high * (i === 4 && v.z > 0 ? 0.5 + 0.1 * Math.sin(v.x * 90) : 1);
      }),
      colour,
      { at: [x, y + Math.sin(i * 1.9) * 0.004, 0] },
    );
  });
}

/** The wheel of a cart, boards nailed over its back so that nothing comes through. */
export function cartwheel(p: PropBuilder): void {
  const r = 0.41;
  const front = -0.1;
  roundOfBoards(p, r - 0.05, front + 0.045, [
    "#4f3e2e",
    "#5b4836",
    "#493a2c",
    "#584433",
    "#4b3b2d",
  ]);
  // The rim in six pieces, as a wheelwright makes it, and its tyre, which has come loose at one place.
  for (let k = 0; k < 6; k++) {
    const [from, to] = [(k / 6) * Math.PI * 2 + 0.012, ((k + 1) / 6) * Math.PI * 2 - 0.012];
    p.add(
      loft(
        Array.from({ length: 6 }, (_, i): Triple[] => {
          const a = from + ((to - from) * i) / 5;
          const at = (k_: number, y: number): Triple => [Math.sin(a) * k_, y, Math.cos(a) * k_];
          return [
            at(r - 0.075, front - 0.028),
            at(r, front - 0.028),
            at(r, front + 0.03),
            at(r - 0.075, front + 0.03),
          ];
        }),
      ),
      k % 2 ? "#6b4d33" : "#75563a",
    );
  }
  p.add(
    loft(
      Array.from({ length: 34 }, (_, i): Triple[] => {
        const a = 0.55 + (i / 33) * (Math.PI * 2 - 0.42);
        const off = i > 29 ? (i - 29) * 0.012 : 0;
        const at = (k: number, y: number): Triple => [Math.sin(a) * k, y, Math.cos(a) * k];
        return [
          at(r - 0.004 + off, front - 0.034),
          at(r + 0.016 + off, front - 0.034),
          at(r + 0.016 + off, front + 0.034),
          at(r - 0.004 + off, front + 0.034),
        ];
      }),
    ),
    DARK_STEEL,
  );
  // Eight spokes; one is a stump.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    const long = k === 6 ? 0.12 : r - 0.1;
    p.add(box(0.042, 0.036, long), "#7d5e40", {
      at: [Math.sin(a) * (0.05 + long / 2), front - 0.004, Math.cos(a) * (0.05 + long / 2)],
      turn: [0, a, 0],
    });
  }
  p.add(tube(0.066, 0.092, 0.14, 12), "#5a4130", {
    at: [0, front - 0.03, 0],
    turn: [Math.PI, 0, 0],
  });
  p.add(tube(0.07, 0.076, 0.024, 12), DARK_STEEL, {
    at: [0, front - 0.092, 0],
    turn: [Math.PI, 0, 0],
  });
  p.add(ball(0.034, 9), RUST, { at: [0, front - 0.104, 0], scale: [1, 0.6, 1] });
  // Behind it, a bar for the arm.
  p.add(box(0.6, 0.04, 0.07), DARK_WOOD, { at: [0, front + 0.08, 0] });
}

const TOP = ["#6d5136", "#7a5b3d", "#664b33", "#755739"] as const;

/** The top of a table, two of its legs still on: they point at whoever comes. */
export function tabletop(p: PropBuilder): void {
  const front = -0.085;
  const [wide, tall] = [0.7, 0.88];
  const board = wide / TOP.length;
  TOP.forEach((colour, i) => {
    const x = (i + 0.5) * board - wide / 2;
    p.add(
      bend(new BoxGeometry(board - 0.006, 0.042, tall, 4, 1, 1), (v) => {
        // Its corners are rounded; the last board broke off below.
        const out = Math.max(0, Math.abs(x + v.x) - (wide / 2 - 0.09));
        v.z -= Math.sign(v.z) * (out * out * 9);
        if (i === 3 && v.z < 0) v.z += 0.2 + 0.05 * Math.sin(v.x * 80);
      }),
      colour,
      { at: [x, front, 0], turn: [0, 0, Math.sin(i * 2.2) * 0.012] },
    );
    p.add(new BoxGeometry(0.006, 0.004, tall * 0.5), DARK_WOOD, {
      at: [x + 0.03 * (i % 2 ? 1 : -1), front - 0.0225, 0.05 * Math.cos(i * 2)],
      line: false,
    });
  });
  // The frame under it, which is now in front, and a cross of iron over the crack.
  for (const z of [-0.2, 0.26])
    p.add(box(wide - 0.13, 0.05, 0.055), "#4d3a2a", { at: [-0.02, front - 0.042, z] });
  for (const [x, z, long] of [
    [-0.25, 0.26, 0.27],
    [0.21, 0.26, 0.2],
    [-0.25, -0.2, 0.1],
  ] as const) {
    p.add(
      turned(
        [
          [0.04, 0],
          [0.042, 0.05],
          [0.026, 0.07],
          [0.036, 0.1],
          [long > 0.15 ? 0.034 : 0.03, long * 0.8],
          [long > 0.15 ? 0.022 : 0.012, long],
        ],
        10,
      ),
      "#5f4630",
      { at: [x, front - 0.06, z], turn: [Math.PI, 0, 0] },
    );
  }
  p.add(box(0.34, 0.014, 0.05), RUST, { at: [0.08, front - 0.026, 0.05], turn: [0, 0.5, 0] });
  for (const [x, z] of [
    [-0.045, 0.118],
    [0.205, -0.018],
  ] as const)
    p.add(ball(0.015, 7), STEEL, { at: [x, front - 0.036, z], line: false });
  p.add(box(0.6, 0.04, 0.07), DARK_WOOD, { at: [0, front + 0.04, 0] });
}

/** An iron pan with a long handle, black from many fires, a dent in its side. */
export function pan(p: PropBuilder): void {
  p.add(
    loft(
      (
        [
          [-0.13, 0.018, 0.012],
          [-0.1, 0.022, 0.014],
          [0.06, 0.017, 0.012],
          [0.24, 0.016, 0.01],
          [0.335, 0.028, 0.009],
        ] as const
      ).map(([z, w, h]): Triple[] => [
        [-w, -h, z],
        [-w, h, z],
        [w, h, z],
        [w, -h, z],
      ]),
    ),
    DARK_STEEL,
  );
  const cut = (r: number, y: number): Triple[] =>
    Array.from({ length: 22 }, (_, i): Triple => {
      const a = (i / 22) * Math.PI * 2;
      const hit = 1 - 0.1 * Math.exp(-(((a - 0.9) / 0.35) ** 2));
      return [Math.sin(a) * r * hit, y, 0.475 + Math.cos(a) * r * hit];
    });
  // Outside, over the rim and down into it.
  p.add(
    loft([
      cut(0.02, -0.038),
      cut(0.125, -0.036),
      cut(0.158, 0.02),
      cut(0.164, 0.026),
      cut(0.152, 0.026),
      cut(0.12, -0.018),
      cut(0.02, -0.02),
    ]),
    "#3c3f43",
  );
  p.add(ring(0.158, 0.006, 22), WORN, {
    at: [0, 0.026, 0.475],
    turn: [Math.PI / 2, 0, 0],
    line: false,
  });
  for (const x of [-0.014, 0.014])
    p.add(ball(0.009, 6), STEEL, { at: [x, 0.012, 0.315], line: false });
  p.add(ring(0.024, 0.006, 10), DARK_STEEL, { at: [0, 0, -0.15], turn: [Math.PI / 2, 0, 0] });
}

/** A butcher's: more plate than blade, on a haft too long for it. */
export function cleaver(p: PropBuilder): void {
  p.add(tube(0.02, 0.024, 0.36, 8), "#5a4432", { at: [0, 0, 0.05], turn: FORWARD });
  for (const z of [-0.06, 0, 0.06])
    p.add(ring(0.0245, 0.006, 9), LEATHER, { at: [0, 0, z], line: false });
  const back = -0.045;
  const rows = [
    [0.21, 0.03, 0.03],
    [0.24, back, 0.135],
    [0.33, back, 0.15],
    [0.355, back, 0.118],
    [0.38, back, 0.15],
    [0.55, back, 0.156],
    [0.62, back * 0.6, 0.135],
  ] as const;
  p.add(
    loft(
      rows.map(([z, a, b], i): Triple[] => {
        const x0 = i ? a : -a;
        return [
          [x0, -0.011, z],
          [x0, 0.011, z],
          [b - 0.03, 0.009, z],
          [b, 0, z],
          [b - 0.03, -0.009, z],
        ];
      }),
    ),
    DARK_STEEL,
  );
  p.add(
    loft(
      rows.slice(1).map(([z, , b]): Triple[] => [
        [b + 0.002, 0, z],
        [b - 0.026, 0.0095, z],
        [b - 0.026, -0.0095, z],
      ]),
    ),
    WORN,
    { line: false },
  );
  p.add(tube(0.03, 0.03, 0.04, 10), RUST, { at: [0, 0, 0.215], turn: FORWARD });
}
