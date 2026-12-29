/**
 * Staves that carry one kind of magic each. From above a staff is little more than its head, so each head has an
 * outline of its own: ice stands up in spikes, light rises like the sun over a bar. The plain one curls round a ball.
 */
import { BufferGeometry, Float32BufferAttribute } from "three";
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
const ASH = "#c3a272";
const DAWN = "#ffd98a";
const IVORY = "#e8dfcc";

/** Ice from its deepest to where the light catches it. */
const DEPTHS = ["#2a6fae", "#4797cd", "#74c0e6", "#a5dcf3", "#d9f4fb"] as const;
/** The edges between its faces. */
const EDGE = "#f1fcff";
/** How much lighter or deeper each of the six faces is than the ice is there: no two neighbours alike. */
const FACES = [1, -1, 0.4, -0.7, 1.3, -0.3];

/**
 * A crystal that grows from `foot` along `way`: six uneven faces, each in its own light, deep at the foot and pale at
 * the slanting point. A `whole` one also has bright edges and a dark heart that shows through its faces.
 */
function crystal(
  p: PropBuilder,
  foot: Triple,
  way: Triple,
  wide: number,
  pale: number,
  salt: number,
  whole = !brief,
): void {
  const long = Math.hypot(...way);
  const [x, y, z] = way.map((v) => v / long) as unknown as Triple;
  // Two directions across it.
  const flat = Math.hypot(x, z) || 1;
  const a: Triple = [z / flat, 0, -x / flat];
  const b: Triple = [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]];
  const cuts: ReadonlyArray<readonly [t: number, wide: number, slant: number]> = whole
    ? [
        [0, 0.7, 0],
        [0.13, 0.84, 0.05],
        [0.3, 1, 0],
        [0.5, 0.94, 0.09],
        [0.68, 0.86, 0.07],
        [1, 0.04, 0],
      ]
    : [
        [0, 0.7, 0],
        [0.3, 1, 0],
        [0.68, 0.86, 0.07],
        [1, 0.04, 0],
      ];
  const corner = ([t, w, slant]: readonly [number, number, number], k: number): Triple => {
    const turn = (k / 6) * Math.PI * 2 + salt;
    const r = wide * w * (1 + 0.16 * Math.sin((k % 6) * 2.3 + salt * 5));
    // One side of the point is longer than the other, and the breaks below it run askew too.
    const s = long * (t + slant * Math.cos(turn * (t === 0.68 ? 1 : 2) + t * 9));
    const [u, v] = [Math.cos(turn) * r, Math.sin(turn) * r];
    return [0, 1, 2].map(
      (i) =>
        (foot[i] as number) +
        ([x, y, z][i] as number) * s +
        (a[i] as number) * u +
        (b[i] as number) * v,
    ) as unknown as Triple;
  };
  const mixed = (from: Triple, to: Triple, t: number): Triple =>
    from.map((v, i) => between(v, to[i] as number, t)) as unknown as Triple;
  /** Where each face is cut across: its edge, its heart, the heart's other side, the other edge. */
  const across = (cut: (typeof cuts)[number], k: number): Triple[] => {
    const [from, to] = [corner(cut, k), corner(cut, k + 1)];
    if (!whole) return [from, to];
    const heart = 0.27 * Math.max(0, 1 - cut[0] / 0.68);
    const middle = 0.5 + 0.1 * Math.sin(k * 2.1 + salt + cut[0] * 5);
    return [0.07, middle - heart, middle + heart, 0.93].map((t) => mixed(from, to, t));
  };
  const faces = new Map<string, number[]>();
  const quad = (paint: string, ...[q, r, s, t]: [Triple, Triple, Triple, Triple]): void => {
    const list = faces.get(paint) ?? [];
    list.push(...q, ...r, ...s, ...q, ...s, ...t);
    faces.set(paint, list);
  };
  const deep = (n: number): string =>
    DEPTHS[Math.max(0, Math.min(DEPTHS.length - 1, Math.round(n)))] as string;
  for (let c = 0; c + 1 < cuts.length; c++) {
    const [low, high] = [cuts[c], cuts[c + 1]] as [(typeof cuts)[number], (typeof cuts)[number]];
    for (let k = 0; k < 6; k++) {
      const [l, h] = [across(low, k), across(high, k)];
      const light =
        pale + 2.6 * (low[0] + high[0]) * 0.5 + (FACES[(k + c * 2) % 6] as number) * 0.9;
      for (let i = 0; i + 1 < l.length; i++)
        quad(
          deep(whole && i === 1 ? light - 1.5 : light),
          l[i] as Triple,
          l[i + 1] as Triple,
          h[i + 1] as Triple,
          h[i] as Triple,
        );
      if (!whole) continue;
      const [nextLow, nextHigh] = [across(low, k + 1), across(high, k + 1)];
      quad(EDGE, l[3] as Triple, nextLow[0] as Triple, nextHigh[0] as Triple, h[3] as Triple);
    }
  }
  for (const [paint, points] of faces) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    p.add(geometry, paint, { glow: paint === EDGE ? 0.95 : 0.6 });
  }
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
  crystal(p, [0, 0, 0.66], [0.012, 0, 0.44], 0.055, 0.6, 0.3);
  crystal(p, [0.004, 0.012, 0.7], [0.01, 0.006, 0.3], 0.027, 1.6, 1.1);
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
      i % 2 ? 1.4 : 0.5,
      i * 1.7,
    ),
  );
  if (brief) return;
  // Where the ice comes out of the steel, a crust of small ones; from there it hangs down over the wood.
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4;
    const long = 0.045 + 0.03 * Math.abs(Math.sin(i * 1.9));
    crystal(
      p,
      [Math.cos(turn) * 0.026, Math.sin(turn) * 0.026, 0.69],
      [Math.cos(turn) * long, Math.sin(turn) * long, long * (0.35 + 0.4 * (i % 3))],
      0.012,
      2.4,
      i,
      false,
    );
  }
  for (let i = 0; i < 7; i++) {
    const turn = i * 0.9 + 0.2;
    crystal(
      p,
      [Math.cos(turn) * 0.026, Math.sin(turn) * 0.026, 0.625],
      [
        Math.cos(turn) * -0.004,
        Math.sin(turn) * -0.004,
        -0.05 - 0.05 * Math.abs(Math.sin(i * 2.7)),
      ],
      0.0105,
      2,
      i * 1.3,
      false,
    );
  }
  // The frost creeps down the wood.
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
      2.4,
      turn,
      false,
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
