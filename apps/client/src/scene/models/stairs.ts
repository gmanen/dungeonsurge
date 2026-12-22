/**
 * The way back up: a worn flight of steps between two walls, climbing to a
 * broken arch that daylight falls through.
 */
import { box, scatter, tube, type Triple } from "../shapes.ts";
import {
  DARK_STONE,
  IRON,
  PALE,
  STONE,
  WARM_STONE,
  chunk,
  moss,
  sheet,
  stain,
  stones,
  web,
  type PropModel,
} from "./scenery.ts";

const STEPS = 7;
const RISE = 0.17;
const RUN = 0.2;
const FRONT = 0.82;
const WIDE = 0.94;
const TOP = STEPS * RISE;
/** Where the arch stands. */
const BACK = FRONT - STEPS * RUN - 0.14;

export const STAIRS_UP: PropModel = {
  angled: 0.72,
  build(b) {
    for (let i = 0; i < STEPS; i++) {
      const y = i * RISE;
      const z = FRONT - (i + 0.5) * RUN;
      // Each tread is two or three slabs, worn hollow in the middle by feet.
      const cuts = i % 2 ? [-0.5, -0.1, 0.5] : [-0.5, -0.22, 0.2, 0.5];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [x0, x1] = [(cuts[k] as number) * WIDE, (cuts[k + 1] as number) * WIDE];
        const middle = Math.abs(x0 + x1) < 0.45 ? 0.022 : 0;
        const slip = (scatter(i, k, 651) - 0.5) * 0.035;
        // The third step has lost a corner.
        if (i === 2 && k === cuts.length - 2) {
          b.add("stone", chunk(652, 0.5), WARM_STONE, {
            at: [x0 + 0.1, y + 0.07, z - 0.02],
            scale: [0.3, 0.26, 0.24],
          });
          continue;
        }
        b.add(
          "stone",
          box(x1 - x0 - 0.012, RISE - 0.01, RUN + 0.06),
          [WARM_STONE, PALE, STONE][(i + k) % 3] as string,
          {
            at: [(x0 + x1) / 2, y + RISE / 2 - middle, z + 0.02 + slip],
            turn: [0, slip * 0.8, (scatter(i, k, 653) - 0.5) * 0.03],
          },
        );
      }
      // What the steps rest on.
      if (i > 0) b.add("stone", box(WIDE, y, RUN), DARK_STONE, { at: [0, y / 2, z] });
    }
    // The walls either side climb with the steps, block by block.
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const z = FRONT - 0.12 - i * 0.37;
        const high = 0.34 + i * 0.36 + (scatter(i, side, 654) - 0.5) * 0.08;
        const x = side * (WIDE / 2 + 0.1);
        const courses = Math.max(1, Math.round(high / 0.3));
        for (let c = 0; c < courses; c++)
          b.add(
            "stone",
            box(0.2, high / courses - 0.012, 0.36),
            [WARM_STONE, STONE, PALE][(i + c * 2 + (side + 1)) % 3] as string,
            {
              at: [x + (scatter(i, c, 655) - 0.5) * 0.025, (high * (c + 0.5)) / courses, z],
              turn: [0, (scatter(i, c, 656) - 0.5) * 0.07, 0],
            },
          );
        // Copings; one has fallen.
        if (side === 1 && i === 1) continue;
        b.add("stone", box(0.27, 0.07, 0.38), PALE, {
          at: [x, high + 0.03, z],
          turn: [(scatter(i, side, 657) - 0.5) * 0.06, 0, 0],
        });
      }
    b.add("stone", box(0.27, 0.07, 0.38), PALE, { at: [0.8, 0.06, 0.55], turn: [0.1, 0.6, 0.12] });

    // The arch: piers of blocks, wedge stones, a keystone, one side crumbling.
    const spring = TOP + 0.72;
    for (const side of [-1, 1]) {
      const x = side * (WIDE / 2 + 0.06);
      for (let c = 0; c < 6; c++) {
        const h = spring / 6;
        b.add(
          "stone",
          box(0.3 + (c % 2) * 0.05, h - 0.012, 0.36),
          [STONE, WARM_STONE, PALE][(c + side + 1) % 3] as string,
          {
            at: [x, h * (c + 0.5), BACK],
            turn: [0, (scatter(c, side, 658) - 0.5) * 0.06, 0],
          },
        );
      }
      b.add("stone", box(0.42, 0.09, 0.44), PALE, { at: [x, spring + 0.03, BACK] });
    }
    const wedges = 9;
    for (let i = 0; i < wedges; i++) {
      const a = (Math.PI * (i + 0.5)) / wedges;
      const key = i === (wedges - 1) / 2;
      const r = WIDE / 2 + 0.08 + (key ? 0.03 : 0);
      b.add("stone", box(0.17, key ? 0.36 : 0.27, 0.34), key ? PALE : i % 2 ? WARM_STONE : STONE, {
        at: [Math.cos(a) * r, spring + 0.06 + Math.sin(a) * r, BACK + (key ? 0.03 : 0)],
        turn: [0, 0, a - Math.PI / 2 + (scatter(i, 659) - 0.5) * 0.06],
      });
    }
    for (const [x, y, s] of [
      [-0.55, 0.42, 0.34],
      [0.5, 0.52, 0.26],
      [-0.28, 0.7, 0.24],
    ] as const)
      b.add("stone", chunk(660 + Math.round(y * 100), 0.9), STONE, {
        at: [x, spring + y, BACK - 0.02],
        scale: s,
        turn: [0, y * 9, 0.2],
      });

    // Daylight: the sky in the opening, brighter low down, and its light on the steps.
    const sky = BACK - 0.12;
    const half = WIDE / 2 - 0.06;
    const pane = (y0: number, y1: number, w0: number, w1: number, color: string) =>
      b.add(
        "glow",
        sheet(
          [
            [-w0, y0, sky],
            [w0, y0, sky],
            [w1, y1, sky],
            [-w0, y0, sky],
            [w1, y1, sky],
            [-w1, y1, sky],
          ],
          [0, 0, 1],
        ),
        color,
      );
    pane(TOP, TOP + 0.3, half, half, "#f4efd8");
    pane(TOP + 0.3, TOP + 0.58, half, half, "#dbe8e2");
    pane(TOP + 0.58, spring + 0.16, half, half * 0.96, "#bcd9e4");
    pane(spring + 0.16, spring + 0.34, half * 0.96, half * 0.74, "#a3c9de");
    pane(spring + 0.34, spring + 0.47, half * 0.74, half * 0.3, "#93bdd8");
    const beam = (w: number, reach: number, color: string) => {
      const foot = (x: number): Triple => [
        x,
        TOP - reach * (RISE / RUN) + 0.1,
        BACK + 0.12 + reach,
      ];
      const head = (x: number): Triple => [x, spring + 0.3, BACK + 0.12];
      b.add(
        "shine",
        sheet(
          [foot(-w), foot(w), head(half * 0.7), foot(-w), head(half * 0.7), head(-half * 0.7)],
          [0, 0.7, 0.7],
        ),
        color,
      );
    };
    beam(half * 0.9, 0.5, "#2c2a22");
    beam(half * 0.95, 0.9, "#24241f");
    beam(half, 1.3, "#1c1d1b");

    // A lantern ring, moss, a web, grit at the foot.
    b.add("plain", tube(0.012, 0.012, 0.3, 5), IRON, { at: [0.55, spring - 0.2, BACK + 0.24] });
    for (const [x, y, z] of [
      [-0.2, 0.18, 0.7],
      [0.3, 0.52, 0.32],
      [-0.32, 0.86, -0.1],
    ] as const)
      moss(b, 670 + Math.round(y * 10), [x, y, z], 0.2);
    moss(b, 680, [-0.6, 0.02, 0.72], 0.35);
    stain(b, [0, 0.01, 0.95], [0.6, 0, 0], [0, 0, 0.22], "#5a4640");
    web(b, [-half, spring + 0.02, BACK + 0.19], [0.42, 0.12, 0.02], [0.02, -0.5, 0.02]);
    stones(b, 6, 0.3, 0.09, 690);
  },
};
