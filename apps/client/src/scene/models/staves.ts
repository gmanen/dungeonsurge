/**
 * Staves that carry one kind of magic each. From above a staff is little more than its head, so each head has an
 * outline of its own: ice stands up in spikes, light rises like the sun over a bar. The plain one curls round a ball.
 */
import type { PropBuilder } from "../rig.ts";
import { ball, loft, tube, type Triple } from "../shapes.ts";
import { BRIGHT, DARK_STEEL, GOLD } from "./paints.ts";
import {
  between,
  bound,
  brief,
  forged,
  FORWARD,
  grip,
  inTwo,
  nail,
  rivet,
  shaft,
  strip,
} from "./smith.ts";

const FROSTED = "#8f8c92";
const ICE = "#7cc4e6";
const PALE_ICE = "#d4f1fa";
const ASH = "#c3a272";
const DAWN = "#ffd98a";
const IVORY = "#e8dfcc";

/** A crystal that grows from `foot` along `way`: six uneven sides, broadest above its foot, cut to a slanting point. */
function crystal(
  p: PropBuilder,
  foot: Triple,
  way: Triple,
  wide: number,
  paint: string,
  glow: number,
  salt: number,
): void {
  const long = Math.hypot(...way);
  const [x, y, z] = way.map((v) => v / long) as unknown as Triple;
  // Two directions across it.
  const flat = Math.hypot(x, z) || 1;
  const a: Triple = [z / flat, 0, -x / flat];
  const b: Triple = [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]];
  p.add(
    loft(
      (
        [
          [0, 0.7],
          [0.3, 1],
          [0.68, 0.86],
          [1, 0.04],
        ] as const
      ).map(([t, w]): Triple[] =>
        Array.from({ length: 6 }, (_, k): Triple => {
          const turn = (k / 6) * Math.PI * 2 + salt;
          const r = wide * w * (1 + 0.16 * Math.sin(k * 2.3 + salt * 5));
          // One side of the point is longer than the other.
          const s = long * (t === 0.68 ? t + 0.07 * Math.cos(turn) : t);
          const [u, v] = [Math.cos(turn) * r, Math.sin(turn) * r];
          return [0, 1, 2].map(
            (i) =>
              (foot[i] as number) +
              ([x, y, z][i] as number) * s +
              (a[i] as number) * u +
              (b[i] as number) * v,
          ) as unknown as Triple;
        }),
      ),
    ),
    paint,
    { glow },
  );
}

/** The Rime Staff: grey wood that froze through, a tall crystal grown out of its split head and four that lean away from it. */
function rimed(p: PropBuilder): void {
  shaft(p, -0.72, 0.7, 0.021, { crook: 0.008, knots: [-0.4, 0.36, 0.56], salt: 6, paint: FROSTED });
  p.add(
    forged(
      [
        [-0.775, 0.006, 0.006, 0.002],
        [-0.725, 0.024, 0.024, 0.009],
        [-0.65, 0.025, 0.025, 0.01],
      ],
      71,
      { fine: 0.05 },
    ),
    DARK_STEEL,
  );
  grip(p, -0.12, 0.13, 0.021, 0.001);
  // Three prongs of steel hold the ice.
  p.add(
    forged(
      [
        [0.61, 0.026, 0.026, 0.01],
        [0.622, 0.032, 0.032, 0.012],
        [0.66, 0.031, 0.031, 0.012],
        [0.7, 0.04, 0.04, 0.016],
      ],
      72,
      { fine: 0.05 },
    ),
    DARK_STEEL,
  );
  crystal(p, [0, 0, 0.66], [0.012, 0, 0.44], 0.052, ICE, 0.75, 0.3);
  crystal(p, [0.004, 0.012, 0.7], [0.01, 0.006, 0.3], 0.026, PALE_ICE, 1, 1.1);
  const around: ReadonlyArray<readonly [turn: number, out: number, up: number, wide: number]> = [
    [0.1, 0.17, 0.2, 0.033],
    [1.75, 0.1, 0.2, 0.028],
    [3.05, 0.2, 0.13, 0.031],
    [4.6, 0.12, 0.16, 0.026],
  ];
  around.forEach(([turn, out, up, wide], i) =>
    crystal(
      p,
      [Math.cos(turn) * 0.018, Math.sin(turn) * 0.018, 0.69],
      [Math.cos(turn) * out, Math.sin(turn) * out, up],
      wide,
      i % 2 ? PALE_ICE : ICE,
      i % 2 ? 0.8 : 0.6,
      i * 1.7,
    ),
  );
  // The frost creeps down the wood.
  if (brief) return;
  for (const [z, turn, long] of [
    [0.55, 0.6, 0.05],
    [0.5, 3.4, 0.062],
    [0.42, 1.9, 0.045],
    [0.31, 5, 0.04],
    [0.24, 2.7, 0.03],
  ] as const)
    crystal(
      p,
      [Math.cos(turn) * 0.015, Math.sin(turn) * 0.015, z],
      [Math.cos(turn) * long * 0.7, Math.sin(turn) * long * 0.7, long * 0.8],
      0.011,
      PALE_ICE,
      0.6,
      turn,
    );
}

/** The Dawn Staff: pale ash, a bar of brass for the horizon, half a sun above it with seven rays, a ribbon at each end. */
function dawning(p: PropBuilder, trim: string): void {
  shaft(p, -0.72, 0.72, 0.021, { crook: 0.004, knots: [-0.38, 0.4], salt: 2, paint: ASH });
  p.add(
    forged(
      [
        [-0.76, 0.012, 0.012, 0.005],
        [-0.742, 0.026, 0.026, 0.01],
        [-0.67, 0.025, 0.025, 0.01],
      ],
      81,
      { fine: 0.05 },
    ),
    GOLD,
  );
  grip(p, -0.12, 0.13, 0.021, 0.001);
  bound(p, 0.5, 0.54, 0.0215);
  p.add(
    forged(
      [
        [0.6, 0.025, 0.025, 0.01],
        [0.612, 0.032, 0.032, 0.012],
        [0.63, 0.032, 0.032, 0.012],
        [0.64, 0.027, 0.027, 0.01],
        [0.72, 0.034, 0.03, 0.012],
      ],
      82,
      { fine: 0.05 },
    ),
    GOLD,
  );
  // The horizon.
  p.add(
    forged(
      [
        [-0.175, 0.007, 0.007, 0.003],
        [-0.16, 0.02, 0.019, 0.008],
        [-0.14, 0.013, 0.014, 0.005],
        [0, 0.02, 0.021, 0.008],
        [0.14, 0.013, 0.014, 0.005],
        [0.16, 0.02, 0.019, 0.008],
        [0.175, 0.007, 0.007, 0.003],
      ],
      83,
      { fine: 0.04 },
    ),
    GOLD,
    { at: [0, 0, 0.73], turn: [0, Math.PI / 2, 0] },
  );
  // Half a sun, thicker in the middle than at its rim.
  const steps = brief ? 8 : 16;
  const disc = (r: number, y: number): Triple[] =>
    Array.from({ length: steps + 1 }, (_, i): Triple => {
      const a = (i / steps) * Math.PI;
      return [Math.cos(a) * r, y, 0.742 + Math.sin(a) * r];
    });
  p.add(
    loft([disc(0.055, 0.026), disc(0.086, 0.012), disc(0.086, -0.012), disc(0.055, -0.026)]),
    DAWN,
    {
      glow: 1,
    },
  );
  // Its rays: long ones and short ones by turns, none quite as long as the next.
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.5) / 7) * Math.PI;
    const from = 0.078;
    const to = i % 2 ? 0.235 + 0.012 * Math.sin(i * 2) : 0.178 + 0.01 * Math.cos(i * 3);
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const cut = (r: number, w: number, deep: number): Triple[] =>
      (
        [
          [-w, 0],
          [0, deep],
          [w, 0],
          [0, -deep],
        ] as const
      ).map(([s, y]): Triple => [cos * r - sin * s, y, 0.742 + sin * r + cos * s]);
    p.add(
      loft([
        cut(from, 0.009, 0.006),
        cut(between(from, to, 0.3), 0.019, 0.011),
        cut(to, 0.0015, 0.001),
      ]),
      GOLD,
      { glow: 0.25 },
    );
  }
  nail(p, rivet(0.009), BRIGHT, { at: [0, 0.023, 0.73], line: false });
  for (const side of [-1, 1]) {
    p.add(tube(0.017, 0.017, 0.022, 8), trim, {
      at: [side * 0.128, 0, 0.73],
      turn: [0, 0, Math.PI / 2],
    });
    p.add(
      strip(
        [
          [side * 0.128, 0.012, 0.722, 0.01],
          [side * 0.134, 0.018, 0.67, 0.0175],
          [side * 0.122, 0.009, 0.61, 0.0185],
          [side * 0.133, 0.014, side > 0 ? 0.52 : 0.56, 0.018],
          [side * 0.126, 0.011, side > 0 ? 0.49 : 0.53, 0.004],
        ],
        0.0022,
      ),
      IVORY,
    );
  }
  p.add(ball(0.02, brief ? 6 : 9), GOLD, { at: [0, 0, 0.585], turn: FORWARD, scale: [1, 0.5, 1] });
}

export const rimeStaff = inTwo(rimed);
export const dawnStaff = inTwo(dawning);
