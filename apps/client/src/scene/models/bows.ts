/**
 * Bows and daggers: what the archers and thieves of the party set out with.
 * A bow is a stave cut from one piece of wood, so its light sapwood is on the
 * side that looks at the enemy and its dark heartwood on the side of the string.
 * Its ends are where `strung` (gear.ts) ties the string.
 */
import type { Paint, PropBuilder } from "../rig.ts";
import { loft, lumps, tube, type Triple } from "../shapes.ts";
import { DARK_LEATHER, DARK_STEEL, DARK_WOOD, LEATHER, STEEL } from "./paints.ts";
import {
  between,
  bound,
  brief,
  dented,
  forged,
  FORWARD,
  grip,
  ground,
  inTwo,
  nail,
  rivet,
  shaft,
  strip,
} from "./smith.ts";

const HORN = "#b9a684";
const CORD = "#a8946c";

/** How a stave was cut: half as long as this, and so on. */
interface Stave {
  half: number;
  sap: Paint;
  heart: Paint;
  /** How far its ends turn away from the string again. */
  back?: number;
  /** How far it winds to the side, as the tree grew. */
  crook?: number;
  knots?: readonly number[];
  /** How much thicker than most. */
  stout?: number;
  salt: number;
}

/** Points of the stave's cut at `t` (-1 to 1 along it): `more` out from the wood, from `a` to `b` through its depth. */
type Section = (t: number, more?: number, a?: number, b?: number) => Triple[];

function section({ half, back = 0, crook = 0, knots = [], stout = 1, salt }: Stave): Section {
  const depth = half * 0.42;
  const y = (t: number): number => depth * ((1 + back) * t * t - back * t ** 10);
  return (t, more = 0, a = -1, b = 1) => {
    const [dy, dz] = [y(t + 0.01) - y(t - 0.01), half * 0.02];
    const long = Math.hypot(dy, dz);
    // Away from the enemy, square to the wood.
    const [ny, nz] = [dz / long, -dy / long];
    const thin = Math.abs(t) ** 1.5;
    const knot = knots.reduce(
      (sum, k) => sum + 0.0055 * Math.max(0, 1 - (Math.abs(t - k) * half) / 0.024),
      0,
    );
    const uneven = brief ? 0 : 0.0012 * lumps(t * half * 16, 0, 1, salt);
    const w = between(0.0235, 0.0105, thin) * stout + uneven + more;
    const d = between(0.0195, 0.0095, thin) * stout + uneven + more;
    const x0 =
      crook * Math.sin(t * 5.2 + salt) * (1 - t * t) - crook * Math.sin(salt) * (1 - Math.abs(t));
    const side = knot * Math.sign(Math.sin(salt * 3));
    // Across: flat before, round behind.
    const cut: ReadonlyArray<readonly [number, number]> = [
      [-0.62, -1],
      [0.62, -1],
      [1, -0.45],
      [0.94, 0.3],
      [0.5, 1],
      [-0.5, 1],
      [-0.94, 0.3],
      [-1, -0.45],
    ];
    return cut.map(([u, v]): Triple => {
      const k = Math.min(b, Math.max(a, v)) * d;
      const x = x0 + u * w + (u * side > 0 ? side : 0);
      return [x, y(t) + ny * k, t * half + nz * k];
    });
  };
}

/** A ring of something laid round the stave from `from` to `to`. */
const round = (
  p: PropBuilder,
  at: Section,
  from: number,
  to: number,
  more: number,
  paint: Paint,
): PropBuilder => p.add(loft([at(from, more), at(to, more)]), paint, { line: false });

/** Thread or a strip wound round the stave, turn by turn. */
function wound(
  p: PropBuilder,
  at: Section,
  from: number,
  to: number,
  turns: number,
  paints: readonly Paint[],
  more = 0.003,
): void {
  const n = brief ? 1 : turns;
  for (let i = 0; i < n; i++) {
    const [a, b] = [between(from, to, i / n), between(from, to, (i + (brief ? 1 : 0.86)) / n)];
    const paint = paints[i % paints.length] as Paint;
    if (brief) round(p, at, a, b, more, paint);
    else
      p.add(
        loft([
          at(a, more - 0.002),
          at(between(a, b, 0.3), more),
          at(between(a, b, 0.7), more),
          at(b, more - 0.002),
        ]),
        paint,
        { line: i === 0 || i === n - 1 },
      );
  }
}

function stave(p: PropBuilder, s: Stave): Section {
  const at = section(s);
  const rows = brief ? 12 : 34;
  const stops = Array.from({ length: rows + 1 }, (_, i) => -1 + (2 * i) / rows);
  if (!brief) for (const k of s.knots ?? []) stops.push(k - 0.02 / s.half, k, k + 0.026 / s.half);
  stops.sort((a, b) => a - b);
  p.add(loft(stops.map((t) => at(t, 0, -1, 1))), s.heart);
  // The sapwood: a skin before the rest, a hair wider, which ends a little before the tips.
  p.add(loft(stops.filter((t) => Math.abs(t) < 0.97).map((t) => at(t, 0.0012, -1, -0.28))), s.sap);
  return at;
}

/** Tips of horn with a notch for the string, which is tied on with thread. */
function tips(p: PropBuilder, at: Section, half: number, thread: Paint): void {
  for (const m of [-1, 1]) {
    p.add(
      loft([
        at(m * 0.965, 0.003),
        at(m * 0.985, 0.004),
        at(m, 0.0015),
        at(m * (1 + 0.014 / half), 0.003),
        at(m * (1 + 0.034 / half), -0.004),
      ]),
      HORN,
    );
    wound(p, at, m * 0.915, m * 0.955, 4, [thread]);
  }
}

const YEW: Stave = {
  half: 0.68,
  sap: "#b08a58",
  heart: "#7a4c30",
  crook: 0.006,
  knots: [-0.52, 0.33, 0.7],
  salt: 2.3,
};

/** Wren cut it herself: yew, a feather tied on it for the wind, a notch for every deer. */
function yewBow(p: PropBuilder): void {
  const at = stave(p, YEW);
  tips(p, at, YEW.half, DARK_LEATHER);
  wound(p, at, -0.115, 0.115, 9, [LEATHER, LEATHER, DARK_LEATHER], 0.0055);
  for (const m of [-1, 1]) wound(p, at, m * 0.115, m * 0.14, 2, [CORD], 0.007);
  if (!brief)
    for (let i = 0; i < 5; i++) round(p, at, 0.17 + i * 0.019, 0.176 + i * 0.019, 0.002, DARK_WOOD);
  // The feather hangs from a thread under the upper end.
  wound(p, at, 0.76, 0.79, 3, [CORD], 0.004);
  const [x, y, z] = at(0.775, 0.006)[2] as Triple;
  p.add(
    strip(
      [
        [x, y, z, 0.002],
        [x + 0.008, y - 0.002, z - 0.03, 0.009],
        [x + 0.014, y - 0.005, z - 0.075, 0.013],
        [x + 0.013, y - 0.003, z - 0.11, 0.0095],
        [x + 0.007, y, z - 0.135, 0.001],
      ],
      0.0018,
    ),
    "#8a6245",
  );
  nail(
    p,
    strip(
      [
        [x, y, z, 0.0012],
        [x + 0.014, y - 0.005, z - 0.075, 0.0015],
        [x + 0.007, y, z - 0.134, 0.0008],
      ],
      0.003,
    ),
    "#d8c6a2",
    { line: false },
  );
}

const ELM: Stave = {
  half: 0.68,
  sap: "#6d5138",
  heart: "#44301f",
  back: 0.3,
  crook: 0.013,
  knots: [-0.66, -0.3, 0.24, 0.5],
  salt: 5.1,
};

/** Rhosyn's: dark elm, bent as the branch was; it cracked once and was splinted with horn. */
function elmBow(p: PropBuilder): void {
  const at = stave(p, ELM);
  tips(p, at, ELM.half, "#59613c");
  wound(p, at, -0.12, 0.11, 8, ["#59613c", "#59613c", "#4a5233"], 0.0055);
  for (const m of [-1, 1]) wound(p, at, m * 0.12, m * 0.135, 1, [LEATHER], 0.0085);
  // The splint, bound at both ends.
  p.add(
    loft([-0.47, -0.45, -0.36, -0.34].map((t, i) => at(t, i % 3 ? 0.0055 : 0.001, -1, -0.5))),
    HORN,
  );
  for (const t of [-0.455, -0.375]) wound(p, at, t - 0.014, t + 0.014, 3, [CORD], 0.0085);
  // The end of the wool that is wound round the grip.
  const [x, y, z] = at(-0.12, 0.004)[2] as Triple;
  for (const [dx, long] of [
    [0.012, 0.085],
    [-0.004, 0.06],
  ] as const)
    p.add(
      strip(
        [
          [x, y, z, 0.004],
          [x + dx * 0.7, y - 0.004, z - long * 0.4, 0.007],
          [x + dx, y - 0.002, z - long * 0.9, 0.0085],
          [x + dx, y - 0.002, z - long, 0.004],
        ],
        0.002,
      ),
      "#59613c",
    );
}

const ASH: Stave = {
  half: 0.48,
  sap: "#a37a48",
  heart: "#6b3f2a",
  back: 0.5,
  knots: [0.42],
  salt: 7.7,
};

/** Finch's: short, its ends turned over as riders have them, the grip in fine red leather, a won coin nailed on. */
function ridersBow(p: PropBuilder): void {
  const at = stave(p, ASH);
  tips(p, at, ASH.half, "#b58a3c");
  wound(p, at, -0.15, 0.15, 8, ["#6b3029", "#6b3029", "#58261f"], 0.0055);
  for (const m of [-1, 1]) {
    wound(p, at, m * 0.15, m * 0.185, 3, ["#b58a3c"], 0.0065);
    wound(p, at, m * 0.58, m * 0.63, 4, [CORD], 0.0035);
  }
  // It sits where the knuckles are when he aims.
  const [a, b] = [at(0.255, 0.001)[0] as Triple, at(0.255, 0.001)[1] as Triple];
  p.add(tube(0.0165, 0.0165, 0.005, brief ? 7 : 12), DARK_STEEL, {
    at: [(a[0] + b[0]) / 2, a[1], a[2]],
    turn: [0.1, 0, 0],
  });
  nail(p, rivet(0.0045), STEEL, {
    at: [(a[0] + b[0]) / 2, a[1] - 0.003, a[2]],
    turn: [Math.PI, 0, 0],
  });
}

/** Whoever has no bow of their own: plain ash, the grip in their colour. */
const plainBow =
  (half: number) =>
  (p: PropBuilder, trim: string): void => {
    const s: Stave = {
      half,
      sap: "#8d6a42",
      heart: "#6b4a30",
      crook: 0.005,
      knots: [-0.4, 0.55],
      salt: 3.4,
    };
    const at = stave(p, s);
    tips(p, at, half, DARK_LEATHER);
    const k = 0.075 / half;
    wound(p, at, -k, k, 7, [trim], 0.0055);
    for (const m of [-1, 1]) wound(p, at, m * k, m * k * 1.22, 2, [DARK_LEATHER], 0.0075);
    wound(p, at, 0.26, 0.31, 4, [CORD], 0.0035);
  };

/** Bows of the goblins and the dead: thick and rough, so that nobody takes them for a stick. */
const roughBow =
  (s: Stave, hold: Paint, hung?: Paint) =>
  (p: PropBuilder): void => {
    const at = stave(p, s);
    tips(p, at, s.half, DARK_LEATHER);
    const k = 0.085 / s.half;
    wound(p, at, -k, k, 6, [hold], 0.0065);
    for (const t of [-0.62, 0.36, 0.66]) wound(p, at, t, t + 0.05 / s.half, 3, [CORD], 0.005);
    if (!hung) return;
    // Rags tied on, for luck.
    for (const [t, long] of [
      [0.68, 0.16],
      [-0.6, 0.12],
    ] as const) {
      const [x, y, z] = at(t, 0.007)[2] as Triple;
      p.add(
        strip(
          [
            [x, y, z, 0.006],
            [x + 0.012, y - 0.006, z - long * 0.4, 0.016],
            [x + 0.004, y - 0.002, z - long * 0.8, 0.02],
            [x + 0.014, y - 0.004, z - long, 0.007],
          ],
          0.003,
        ),
        hung,
      );
    }
  };

/** A branch as it grew. */
export const branchBow = inTwo(
  roughBow(
    {
      half: 0.48,
      sap: "#8a7a54",
      heart: "#4c3b28",
      crook: 0.03,
      knots: [-0.55, -0.2, 0.45],
      stout: 1.45,
      salt: 4.4,
    },
    "#8f8468",
    "#7a6a3a",
  ),
);
/** Two horns of the same ox, tied together. */
export const oxBow = inTwo(
  roughBow(
    { half: 0.48, sap: "#c2b08a", heart: "#54443a", back: 0.95, stout: 1.6, salt: 1.2 },
    "#4d3a2c",
  ),
);
/** A rib of something that was larger. */
export const ribBow = inTwo(
  roughBow(
    {
      half: 0.68,
      sap: "#bdb39a",
      heart: "#8d836c",
      back: 0.45,
      crook: 0.008,
      stout: 1.5,
      salt: 6.6,
    },
    "#352720",
  ),
);
/** Black from the bog, with what is left of a banner on it. */
export const bogBow = inTwo(
  roughBow(
    {
      half: 0.68,
      sap: "#5a4a3c",
      heart: "#2f2722",
      crook: 0.02,
      knots: [-0.4, 0.28, 0.6],
      stout: 1.4,
      salt: 8.8,
    },
    "#7d745c",
    "#7d5a2c",
  ),
);

export const shortbow = inTwo(plainBow(0.48));
export const longbow = inTwo(plainBow(0.68));
export const finchsBow = inTwo(ridersBow);
export const wrensBow = inTwo(yewBow);
export const rhosynsBow = inTwo(elmBow);

/** The blade starts here and is this long; the sheaths are made round it. */
const [ROOT, LONG] = [0.06, 0.34];

const shortBlade = (
  p: PropBuilder,
  wide: number,
  nicks: ReadonlyArray<readonly [number, number, number, number?]>,
): void =>
  ground(
    p,
    [
      [ROOT, wide, 0.0085],
      [0.14, wide * 0.97, 0.0085],
      [0.24, wide * 0.84, 0.0075],
      [0.32, wide * 0.6, 0.006],
      [0.37, wide * 0.28, 0.004],
      [ROOT + LONG, 0.0012, 0.0012],
    ],
    { nicks },
  );

/** A bar across, its ends bent: `lean` towards the point. */
const guard = (
  p: PropBuilder,
  half: number,
  thick: number,
  lean: number,
  twist: number,
  salt: number,
): PropBuilder =>
  p.add(
    dented(
      forged(
        [
          [-half, thick * 0.9, thick * 0.9, thick * 0.4],
          [-half * 0.86, thick * 1.25, thick * 1.2, thick * 0.5],
          [-half * 0.68, thick * 0.8, thick * 0.8, thick * 0.35],
          [-half * 0.26, thick * 1.05, thick * 1.05, thick * 0.4],
          [half * 0.26, thick * 1.05, thick * 1.05, thick * 0.4],
          [half * 0.68, thick * 0.8, thick * 0.8, thick * 0.35],
          [half * 0.86, thick * 1.25, thick * 1.2, thick * 0.5],
          [half, thick * 0.9, thick * 0.9, thick * 0.4],
        ],
        salt,
        { fine: 0.02 },
      ),
      (v) => void (v.x -= lean * (v.z / half) ** 2 * (v.z > 0 ? 1 : twist)),
    ),
    DARK_STEEL,
    { at: [0, 0, 0.052], turn: [0, Math.PI / 2, 0] },
  );

/** Pim's: its guard bent both ways, the grip wound with string, a big button for a pommel. */
function pimsKnife(p: PropBuilder, trim: string): void {
  shortBlade(p, 0.031, [
    [0.15, 1, 0.006],
    [0.262, 1, 0.007, 0.01],
    [0.21, -1, 0.004],
  ]);
  guard(p, 0.066, 0.0105, 0.022, -1, 31);
  shaft(p, -0.066, 0.045, 0.0125, { crook: 0, paint: DARK_WOOD });
  bound(p, -0.05, 0.02, 0.0125, CORD);
  bound(p, 0.02, 0.041, 0.0135, trim);
  p.add(tube(0.0225, 0.0245, 0.011, brief ? 8 : 14), HORN, { at: [0, 0, -0.071], turn: FORWARD });
  p.add(tube(0.018, 0.0185, 0.005, brief ? 8 : 14), "#8d7a5a", {
    at: [0, 0, -0.0785],
    turn: FORWARD,
    line: false,
  });
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const)
    nail(p, tube(0.0026, 0.0026, 0.004, 5), DARK_WOOD, {
      at: [x * 0.006, y * 0.006, -0.0812],
      turn: FORWARD,
      line: false,
    });
}

function plainKnife(p: PropBuilder, trim: string): void {
  shortBlade(p, 0.03, [
    [0.19, -1, 0.005],
    [0.28, 1, 0.005],
  ]);
  guard(p, 0.062, 0.0115, 0.008, 1, 33);
  grip(p, -0.055, 0.04, 0.0105, 0.002);
  bound(p, 0.022, 0.036, 0.0165, trim);
  p.add(
    forged(
      [
        [-0.09, 0.011, 0.01, 0.005],
        [-0.082, 0.02, 0.017, 0.008],
        [-0.068, 0.021, 0.017, 0.008],
        [-0.058, 0.014, 0.012, 0.005],
      ],
      34,
      { fine: 0.02 },
    ),
    DARK_STEEL,
  );
}

const scabbard =
  (leather: Paint, extra?: (p: PropBuilder, cut: (t: number, more?: number) => Triple[]) => void) =>
  (p: PropBuilder): void => {
    const cut = (t: number, more = 0): Triple[] => {
      const k = between(1.04, 0.7, Math.min(1, t) ** 1.8) * (t > 1 ? 0.35 : 1);
      const worn = brief ? 0 : 0.0012 * lumps(t * 7, 1, 3, 11);
      const [x, y, z] = [0.036 * k + more + worn, 0.0155 * k + more, ROOT + LONG * t];
      return [
        [-x, 0, z],
        [-x * 0.56, y, z],
        [x * 0.56, y, z],
        [x, 0, z],
        [x * 0.56, -y, z],
        [-x * 0.56, -y, z],
      ];
    };
    const body = brief ? [0.05, 0.5, 0.94] : [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.94];
    p.add(loft(body.map((t) => cut(t))), leather);
    p.add(loft([cut(0.045, 0.003), cut(0.06, 0.005), cut(0.12, 0.004)]), DARK_STEEL);
    p.add(loft([cut(0.85, 0.002), cut(0.88, 0.0045), cut(1, 0.003), cut(1.05)]), DARK_STEEL);
    // The frog on the belt, and its two nails.
    p.add(loft([cut(0.17, 0.0055), cut(0.36, 0.0055)]), LEATHER);
    for (const t of [0.21, 0.32])
      for (const m of [-1, 1])
        nail(p, rivet(0.0055), STEEL, {
          at: [0, 0.022 * m, ROOT + LONG * t],
          turn: [m > 0 ? 0 : Math.PI, 0, 0],
        });
    extra?.(p, cut);
  };

export const dagger = inTwo(plainKnife);
export const pimsDagger = inTwo(pimsKnife);
export const daggerSheath = (p: PropBuilder): void => inTwo(scabbard(DARK_LEATHER))(p, "");
/** Pim's sheath has a hole, bound with what was left of a stocking. */
export const pimsSheath = (p: PropBuilder): void =>
  inTwo(
    scabbard("#4a3a33", (q, cut) => {
      const n = brief ? 1 : 5;
      for (let i = 0; i < n; i++)
        q.add(
          loft([cut(0.5 + (i * 0.25) / n, 0.0035), cut(0.5 + ((i + 0.92) * 0.25) / n, 0.0045)]),
          i % 2 ? "#565064" : "#b9b2ac",
          { line: i === 0 || i === n - 1 },
        );
    }),
  )(p, "");
