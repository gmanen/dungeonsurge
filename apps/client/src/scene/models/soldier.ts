/**
 * What a town keeps in its guardroom for anybody who will carry it: a sword
 * with its sheath, and a round shield of five boards.
 */
import type { PropBuilder } from "../rig.ts";
import { ball, loft, lumps, tube, type Triple } from "../shapes.ts";
import { DARK_LEATHER, DARK_STEEL, DARK_WOOD, LEATHER, STEEL, WOOD } from "./paints.ts";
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

/** The blade starts here and is this long; the sheath is made round it. */
const [ROOT, LONG] = [0.09, 0.78];

function soldiersSword(p: PropBuilder, trim: string): void {
  ground(
    p,
    [
      [ROOT, 0.047, 0.012],
      [0.3, 0.045, 0.0115],
      [0.52, 0.042, 0.0105],
      [0.54, 0.0415, 0.0105],
      [0.7, 0.037, 0.009],
      [0.79, 0.027, 0.0075],
      [0.84, 0.014, 0.005],
      [ROOT + LONG, 0.0015, 0.0015],
    ],
    {
      groove: 0.53,
      nicks: [
        [0.36, 1, 0.009, 0.014],
        [0.47, -1, 0.006],
        [0.63, 1, 0.007, 0.01],
      ],
    },
  );
  // The guard: one bar, thicker at its ends; the right end was bent forward by a blow.
  p.add(
    dented(
      forged(
        [
          [-0.125, 0.014, 0.014, 0.006],
          [-0.116, 0.02, 0.019, 0.008],
          [-0.092, 0.016, 0.014, 0.006],
          [-0.034, 0.017, 0.016, 0.006],
          [-0.026, 0.023, 0.023, 0.008],
          [0.026, 0.023, 0.023, 0.008],
          [0.034, 0.017, 0.016, 0.006],
          [0.092, 0.016, 0.014, 0.006],
          [0.116, 0.02, 0.019, 0.008],
          [0.125, 0.014, 0.014, 0.006],
        ],
        71,
        { fine: 0.04 },
      ),
      (v) => void (v.x -= (v.z > 0 ? 0.034 : 0.012) * (v.z / 0.125) ** 2),
    ),
    DARK_STEEL,
    { at: [0, 0, 0.078], turn: [0, Math.PI / 2, 0] },
  );
  for (const m of [-1, 1]) nail(p, rivet(0.009), STEEL, { at: [0, 0.023 * m, 0.078] });
  shaft(p, -0.085, 0.065, 0.015, { crook: 0 });
  grip(p, -0.062, 0.05, 0.0135, 0.0025);
  // Cord in the owner's colour under the guard.
  bound(p, 0.048, 0.062, 0.0185, trim);
  // The pommel: a thick wheel, its edge cut off, the end of the tang hammered flat on it.
  p.add(
    forged(
      [
        [-0.13, 0.018, 0.013, 0.007],
        [-0.12, 0.031, 0.02, 0.012],
        [-0.1, 0.034, 0.022, 0.013],
        [-0.084, 0.024, 0.018, 0.009],
      ],
      72,
      { chips: [[-0.112, 2, 0.012, 0.008]], fine: 0.03 },
    ),
    DARK_STEEL,
  );
  nail(p, tube(0.008, 0.01, 0.008, 6), STEEL, { at: [0, 0, -0.133], turn: FORWARD });
}

/** Leather over wood, bound with iron at its mouth and foot, mended once with cord. */
function soldiersSheath(p: PropBuilder): void {
  const cut = (z: number, k: number, more = 0): Triple[] => {
    const [x, y] = [0.056 * k + more, 0.0225 * k + more];
    const worn = 1 + (brief ? 0 : 0.03 * lumps(z * 14, 1, 3, 7));
    return [
      [-x * worn, 0, z],
      [-x * 0.56, y, z],
      [x * 0.56, y, z],
      [x * worn, 0, z],
      [x * 0.56, -y, z],
      [-x * 0.56, -y, z],
    ];
  };
  const at = (t: number): number => ROOT + LONG * t;
  const body = brief ? [0.05, 0.5, 0.92] : [0.05, 0.2, 0.36, 0.5, 0.64, 0.78, 0.92];
  p.add(loft(body.map((t) => cut(at(t), between(1.02, 0.8, t ** 1.6)))), DARK_LEATHER);
  p.add(loft([cut(at(0.036), 1.03, 0.004), cut(at(0.105), 1.01, 0.005)]), DARK_STEEL);
  p.add(
    loft([
      cut(at(0.85), 0.84, 0.003),
      cut(at(0.87), 0.83, 0.005),
      cut(at(0.99), 0.7, 0.003),
      cut(at(1.06), 0.18),
    ]),
    DARK_STEEL,
  );
  // The frog, laced to the belt, with a row of nails down one side.
  p.add(loft([cut(at(0.15), 1, 0.006), cut(at(0.34), 0.97, 0.007)]), LEATHER);
  for (const t of [0.18, 0.245, 0.31])
    for (const m of [-1, 1])
      nail(p, rivet(0.0068), STEEL, {
        at: [0.022, 0.0305 * m, at(t)],
        turn: [m > 0 ? 0 : Math.PI, 0, 0],
      });
  // Where the leather split it was wound with cord.
  for (const i of brief ? [1] : [0, 1, 2, 3])
    p.add(
      loft([
        cut(at(0.6 + i * 0.016), 0.945, 0.0035),
        cut(at(0.6 + i * 0.016 + (brief ? 0.05 : 0.013)), 0.94, 0.0035),
      ]),
      LEATHER,
      { line: false },
    );
}

const WIDE = 0.29;
const HIGH = 0.075;
/** Five boards: where each begins, from left to right, how far it stands forward, whether it is painted. */
const BOARDS = [
  [-0.285, 0, true],
  [-0.172, 0.0035, true],
  [-0.05, -0.001, false],
  [0.066, 0.0025, false],
  [0.176, 0.001, false],
  [0.285, 0, false],
] as const;

function boards(p: PropBuilder, trim: string): void {
  const face = (x: number, z: number): number => -HIGH * (1 - (x * x + z * z) / WIDE ** 2);
  const reach = (x: number): number => Math.sqrt(Math.max(0.0004, 0.28 ** 2 - x * x));
  BOARDS.slice(0, -1).forEach(([from, up, painted], i) => {
    const to = (BOARDS[i + 1] as (typeof BOARDS)[number])[0];
    const rows = brief ? 5 : 11;
    const across = brief ? [0, 0.5, 1] : [0, 0.05, 0.35, 0.65, 0.95, 1];
    p.add(
      loft(
        Array.from({ length: rows }, (_, k): Triple[] => {
          const t = (k / (rows - 1)) * 2 - 1;
          const side = (back: boolean): Triple[] =>
            across.map((c): Triple => {
              const x = between(from + 0.0015, to - 0.0015, c);
              const z = t * reach(x);
              const edge = c === 0 || c === 1 ? 0.005 : 0;
              // Planed by hand: not one of them is quite flat.
              const plane = brief ? 0 : 0.0022 * lumps(x * 16, z * 9, 2, 30 + i);
              return [x, face(x, z) + (back ? 0.014 : edge - up + plane), z];
            });
          return [...side(true), ...side(false).reverse()];
        }),
      ),
      painted ? trim : WOOD,
      { grain: "wood" },
    );
  });
  const circle = (r: number, y: number, salt = 0): Triple[] => {
    const n = brief ? 18 : 40;
    return Array.from({ length: n }, (_, i): Triple => {
      const a = (i / n) * Math.PI * 2;
      // One deep cut in the rim, from above.
      const cut = Math.max(0, 1 - Math.abs(a - 0.62) / 0.13) * (salt ? 0.05 : 0);
      const k =
        r *
        (1 + (salt && !brief ? 0.008 * lumps(Math.sin(a) * 4, Math.cos(a) * 4, 2, salt) : 0) - cut);
      return [Math.sin(a) * k * WIDE, y, Math.cos(a) * k * WIDE];
    });
  };
  const on = (r: number): number => -HIGH * (1 - r * r);
  // Rawhide, sewn on wet and shrunk round the edge.
  p.add(
    loft(
      [
        circle(0.87, on(0.87) + 0.006),
        circle(0.875, on(0.875) - 0.011, 5),
        circle(0.94, on(0.94) - 0.014, 5),
        circle(1.02, -0.008, 6),
        circle(1.03, 0.008, 6),
        circle(0.97, 0.019),
        circle(0.87, 0.012),
      ].filter((_, i) => !brief || i !== 2),
      true,
      false,
    ),
    LEATHER,
  );
  for (let i = 0; i < 22; i++) {
    const a = ((i + 0.5) / 22) * Math.PI * 2;
    nail(
      p,
      strip(
        [
          [0, 0, -0.011, 0.003],
          [0, 0.003, 0, 0.0038],
          [0, 0, 0.011, 0.003],
        ],
        0.002,
      ),
      DARK_LEATHER,
      {
        at: [Math.sin(a) * 0.885 * WIDE, on(0.885) - 0.013, Math.cos(a) * 0.885 * WIDE],
        turn: [Math.PI, -a + (i % 2 ? 0.35 : 0.2), 0],
        line: false,
      },
    );
  }
  // Two battens hold the boards from behind, and an iron strap holds the split one before.
  for (const z of [-0.12, 0.12])
    p.add(
      loft(
        [-0.225, 0, 0.225].map((x): Triple[] => {
          const y = face(x, z) + 0.013;
          return [
            [x, y, z - 0.021],
            [x, y + 0.012, z - 0.017],
            [x, y + 0.012, z + 0.017],
            [x, y, z + 0.021],
          ];
        }),
      ),
      DARK_WOOD,
    );
  const strap = (x: number, w: number): Triple[] => {
    const z = -0.135 + (x - 0.12) * 0.16;
    return [
      [x, face(x, z - w) - 0.002, z - w],
      [x, face(x, z) - 0.0085, z - w * 0.7],
      [x, face(x, z) - 0.0085, z + w * 0.7],
      [x, face(x, z + w) - 0.002, z + w],
    ];
  };
  p.add(
    loft(
      (brief ? [0.04, 0.195] : [0.036, 0.044, 0.09, 0.14, 0.19, 0.198]).map((x) =>
        strap(x, x < 0.04 || x > 0.195 ? 0.009 : 0.014),
      ),
    ),
    DARK_STEEL,
  );
  for (const x of [0.055, 0.105, 0.135, 0.182]) {
    const z = -0.135 + (x - 0.12) * 0.16;
    nail(p, rivet(0.0075), STEEL, { at: [x, face(x, z) - 0.0095, z], turn: [Math.PI, 0, 0] });
  }
  // The boss: a bowl beaten out of one plate, its flange nailed to the boards, dented on one side.
  const bowl = (r: number, y: number): Triple[] => {
    const n = brief ? 10 : 22;
    return Array.from({ length: n }, (_, i): Triple => {
      const a = (i / n) * Math.PI * 2;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      const dent = 0.013 * Math.exp(-(((x + 0.03) ** 2 + (z - 0.03) ** 2) / 0.022 ** 2));
      return [x, on(0) - y + dent, z];
    });
  };
  const rings: ReadonlyArray<readonly [number, number]> = brief
    ? [
        [0.001, 0.06],
        [0.05, 0.036],
        [0.066, 0.011],
        [0.096, 0.004],
      ]
    : [
        [0.001, 0.062],
        [0.018, 0.06],
        [0.036, 0.051],
        [0.052, 0.035],
        [0.061, 0.016],
        [0.067, 0.01],
        [0.094, 0.007],
        [0.098, 0.0],
      ];
  p.add(
    loft(
      rings.map(([r, y]) => bowl(r, y)),
      true,
    ),
    STEEL,
    { grain: "beaten" },
  );
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.3) / 6) * Math.PI * 2;
    nail(p, ball(0.0075, 6), DARK_STEEL, {
      at: [Math.sin(a) * 0.081, on(0) - 0.011, Math.cos(a) * 0.081],
      line: false,
    });
  }
}

export const armingSword = inTwo(soldiersSword);
export const armingSheath = (p: PropBuilder): void => inTwo(soldiersSheath)(p, "");
export const boardShield = inTwo(boards);
