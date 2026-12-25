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
type Rim = "hide" | "iron" | "hoop" | "rope";

/** One shield of a kind that every village makes, and no two villages alike. */
interface Boards {
  /** The colour of the painted boards, where it is not the second colour of whoever holds it. */
  paint?: string;
  /** Where each begins, from left to right, how far it stands forward, whether it is painted. The last is only an end. */
  boards: ReadonlyArray<readonly [from: number, up: number, painted: boolean]>;
  /** Which way they run: 0 upright, a quarter turn level. */
  lie: number;
  /** Painted only this far from the middle, by how far to the side: a band, a disc. Without it a painted board is all paint. */
  reach?: (x: number) => number;
  rim: Rim;
  mend: "bar" | "board" | "patch" | "laced" | "keys";
  boss: "bowl" | "cone" | "small";
}

/** Upright boards, two of them painted; rawhide round the edge; an iron bar over the board that split. */
const UPRIGHT: Boards = {
  boards: [
    [-0.285, 0, true],
    [-0.172, 0.0035, true],
    [-0.05, -0.001, false],
    [0.066, 0.0025, false],
    [0.176, 0.001, false],
    [0.285, 0, false],
  ],
  lie: 0,
  rim: "hide",
  mend: "bar",
  boss: "bowl",
};
/** Level boards with a painted band down the middle; an iron edge in four pieces; one board is new and was never painted. */
const LEVEL: Boards = {
  boards: [
    [-0.285, 0.001, true],
    [-0.196, -0.001, true],
    [-0.072, 0.003, true],
    [0.058, 0.0045, false],
    [0.158, 0, true],
    [0.285, 0, true],
  ],
  lie: Math.PI / 2,
  reach: () => 0.088,
  rim: "iron",
  mend: "board",
  boss: "cone",
};
/** Boards on the slant with a painted disc; a hoop of ash, lashed on; a crack with leather sewn over it. */
const SLANTED: Boards = {
  boards: [
    [-0.285, 0, true],
    [-0.15, 0.003, true],
    [-0.006, 0, true],
    [0.128, 0.0025, true],
    [0.285, 0, true],
  ],
  lie: 0.62,
  reach: (x) => Math.sqrt(Math.max(0, 0.175 ** 2 - x * x)),
  rim: "hoop",
  mend: "patch",
  boss: "small",
};

/** Narrow boards on the other slant, painted broad at the edge and narrow at the boss; where two parted they are laced with wool. */
const LACED: Boards = {
  boards: [
    [-0.285, 0, true],
    [-0.2, 0.0025, true],
    [-0.108, -0.001, true],
    [-0.022, 0.002, true],
    [0.078, 0.0005, true],
    [0.182, 0.003, false],
    [0.285, 0, false],
  ],
  paint: "#84403a", // madder that has faded: her own bright red would shout like a warning
  lie: -0.5,
  reach: (x) => 0.05 + 0.75 * Math.abs(x),
  rim: "hide",
  mend: "laced",
  boss: "small",
};
/** The head of an old barrel: four broad boards, two of them limed, wooden keys let in over the cracks, rope round the edge. */
const LID: Boards = {
  boards: [
    [-0.285, 0, true],
    [-0.148, 0.002, false],
    [0.012, 0.0035, false],
    [0.15, 0, true],
    [0.285, 0, true],
  ],
  lie: Math.PI / 2 - 0.12,
  rim: "rope",
  mend: "keys",
  boss: "bowl",
};

const ROPE = "#a08a62";
const WOOL = "#aab0bc";
const NEW_WOOD = "#a07c50";
const ASH = "#8c6a44";

function boards(p: PropBuilder, trim: string, kind: Boards): void {
  const face = (x: number, z: number): number => -HIGH * (1 - (x * x + z * z) / WIDE ** 2);
  const reach = (x: number): number => Math.sqrt(Math.max(0.0004, 0.28 ** 2 - x * x));
  const turn = [0, kind.lie, 0] as const;
  /** Where a place on the boards is on the shield. */
  const spun = (x: number, y: number, z: number): Triple => [
    x * Math.cos(kind.lie) + z * Math.sin(kind.lie),
    y,
    z * Math.cos(kind.lie) - x * Math.sin(kind.lie),
  ];
  kind.boards.slice(0, -1).forEach(([from, up, painted], i) => {
    const to = (kind.boards[i + 1] as Boards["boards"][number])[0];
    const across = brief ? [0, 0.5, 1] : [0, 0.05, 0.35, 0.65, 0.95, 1];
    const paint = kind.reach;
    const inner = (x: number): number => Math.min(reach(x), paint ? paint(x) : 9);
    /** From where to where along the board, and what lies on it. */
    const pieces: Array<[(x: number) => number, (x: number) => number, string]> =
      paint && painted
        ? [
            [(x) => -reach(x), (x) => -inner(x), WOOD],
            [(x) => -inner(x), inner, kind.paint ?? trim],
            [inner, reach, WOOD],
          ]
        : [
            [
              (x) => -reach(x),
              reach,
              painted ? (kind.paint ?? trim) : kind.mend === "board" ? NEW_WOOD : WOOD,
            ],
          ];
    const rows = pieces.length > 1 ? (brief ? 3 : 5) : brief ? 5 : 11;
    for (const [start, end, stuff] of pieces) {
      const middle = (from + to) / 2;
      if (Math.max(...[from, middle, to].map((x) => end(x) - start(x))) < 0.004) continue;
      p.add(
        loft(
          Array.from({ length: rows }, (_, k): Triple[] => {
            const side = (back: boolean): Triple[] =>
              across.map((c): Triple => {
                const x = between(from + 0.0015, to - 0.0015, c);
                const z = between(start(x), end(x), k / (rows - 1));
                const edge = c === 0 || c === 1 ? 0.005 : 0;
                // Planed by hand: not one of them is quite flat.
                const plane = brief ? 0 : 0.0022 * lumps(x * 16, z * 9, 2, 30 + i);
                return [x, face(x, z) + (back ? 0.014 : edge - up + plane), z];
              });
            return [...side(true), ...side(false).reverse()];
          }),
        ),
        stuff,
        { grain: "wood", turn },
      );
    }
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
  if (kind.rim === "hide") {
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
  } else if (kind.rim === "iron") {
    // Four strips, bent over the edge and nailed; they do not quite meet, and one was beaten flat again.
    const steps = brief ? 6 : 13;
    for (let q = 0; q < 4; q++) {
      const at = (t: number): number => ((q + 0.022 + 0.956 * t) / 4) * Math.PI * 2 + 0.3;
      p.add(
        loft(
          Array.from({ length: steps }, (_, k): Triple[] => {
            const a = at(k / (steps - 1));
            const beaten = brief ? 0 : 0.006 * lumps(Math.sin(a) * 5, Math.cos(a) * 5, 2, 8 + q);
            return (
              [
                [0.885 + beaten, on(0.885) - 0.006],
                [0.95, on(0.95) - 0.0125],
                [1.02 + beaten, -0.006],
                [1.026 + beaten, 0.009],
                [0.96, 0.018],
                [0.9, 0.012],
              ] as const
            ).map(([k_, y]): Triple => [Math.sin(a) * k_ * WIDE, y, Math.cos(a) * k_ * WIDE]);
          }),
        ),
        DARK_STEEL,
      );
      for (const t of [0.04, 0.35, 0.66, 0.96]) {
        const a = at(t);
        nail(p, rivet(0.0068), STEEL, {
          at: [Math.sin(a) * 0.925 * WIDE, on(0.925) - 0.0115, Math.cos(a) * 0.925 * WIDE],
          turn: [Math.PI, 0, 0],
          line: false,
        });
      }
    }
  } else if (kind.rim === "rope") {
    // Three strands laid round each other, tarred, and tied through the boards with thin cord.
    const steps = brief ? 28 : 100;
    const sides = brief ? 5 : 8;
    p.add(
      loft(
        Array.from({ length: steps + 1 }, (_, k): Triple[] => {
          const a = (k / steps) * Math.PI * 2;
          return Array.from({ length: sides }, (_, j): Triple => {
            const b = (j / sides) * Math.PI * 2;
            const r = 0.0155 * (brief ? 1 : 0.86 + 0.22 * Math.abs(Math.sin(1.5 * b + 25 * a)));
            const out = 0.992 * WIDE + Math.cos(b) * r;
            return [Math.sin(a) * out, -0.002 + Math.sin(b) * r, Math.cos(a) * out];
          });
        }),
        false,
        false,
      ),
      ROPE,
    );
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.3 + 0.2 * (i % 2)) / 9) * Math.PI * 2;
      nail(
        p,
        strip(
          [
            [0, on(0.87) - 0.004, 0.87 * WIDE, 0.0055],
            [0.001, on(0.94) - 0.013, 0.935 * WIDE, 0.006],
            [0, -0.0195, 0.99 * WIDE, 0.006],
            [-0.001, -0.004, 1.052 * WIDE, 0.006],
            [0, 0.014, 1.02 * WIDE, 0.006],
          ],
          0.003,
        ),
        DARK_LEATHER,
        { turn: [0, a, 0], line: false },
      );
    }
  } else {
    // A split ash rod, bent round while it was green, and tied down with cord.
    p.add(
      loft(
        [
          circle(0.925, on(0.925) + 0.006),
          circle(0.93, on(0.93) - 0.012, 5),
          circle(0.985, on(0.985) - 0.0165, 6),
          circle(1.035, -0.003, 6),
          circle(1.02, 0.015),
          circle(0.93, 0.014),
        ],
        true,
        false,
      ),
      ASH,
      { grain: "wood" },
    );
    for (let i = 0; i < 11; i += brief ? 2 : 1) {
      const a = ((i + 0.35 + 0.16 * (i % 3)) / 11) * Math.PI * 2;
      for (const m of brief ? [0] : [-1, 1])
        p.add(
          strip(
            [
              [m * 0.006, on(0.86) - 0.002, 0.86 * WIDE, 0.0045],
              [m * 0.005, on(0.93) - 0.0165, 0.925 * WIDE, 0.005],
              [m * 0.005, on(0.985) - 0.0215, 0.985 * WIDE, 0.005],
              [m * 0.005, -0.006, 1.052 * WIDE, 0.005],
              [m * 0.005, 0.018, 1.03 * WIDE, 0.005],
            ],
            0.003,
          ),
          LEATHER,
          { turn: [0, a, 0], line: false },
        );
    }
  }
  // Two battens hold the boards from behind.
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
      { turn },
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
  if (kind.mend === "bar") {
    // It holds the board that split.
    p.add(
      loft(
        (brief ? [0.04, 0.195] : [0.036, 0.044, 0.09, 0.14, 0.19, 0.198]).map((x) =>
          strap(x, x < 0.04 || x > 0.195 ? 0.009 : 0.014),
        ),
      ),
      DARK_STEEL,
      { turn },
    );
    for (const x of [0.055, 0.105, 0.135, 0.182]) {
      const z = -0.135 + (x - 0.12) * 0.16;
      nail(p, rivet(0.0075), STEEL, { at: spun(x, face(x, z) - 0.0095, z), turn: [Math.PI, 0, 0] });
    }
  } else if (kind.mend === "patch") {
    // Leather over the crack, cut from an old boot, sewn through the boards.
    const cuts = brief ? [0.062, 0.12, 0.178] : [0.062, 0.07, 0.1, 0.135, 0.168, 0.176];
    const half = (x: number): number =>
      0.036 - 0.55 * Math.abs(x - 0.115) * 0.25 + 0.004 * Math.sin(x * 90);
    const low = (x: number, z: number, off: number): Triple => [x, face(x, z) - off, z];
    const where = (x: number): number => -0.125 + (x - 0.12) * 0.3;
    p.add(
      loft(
        cuts.map((x): Triple[] => {
          const [z, w] = [where(x), half(x)];
          const thin = x === cuts[0] || x === cuts.at(-1) ? 0.004 : 0.0085;
          return [
            low(x, z - w, 0),
            low(x, z - w * 0.9, thin),
            low(x, z, thin + 0.001),
            low(x, z + w * 0.9, thin),
            low(x, z + w, 0),
          ];
        }),
      ),
      LEATHER,
      { turn },
    );
    for (const x of brief ? [] : [0.072, 0.092, 0.112, 0.132, 0.152, 0.168])
      for (const m of [-1, 1]) {
        const z = where(x) + m * half(x);
        p.add(
          strip(
            [
              [x + 0.002, face(x, z + m * 0.008) - 0.004, z + m * 0.008, 0.002],
              [x, face(x, z) - 0.0105, z - m * 0.002, 0.0024],
              [x - 0.002, face(x, z) - 0.0105, z - m * 0.011, 0.002],
            ],
            0.002,
          ),
          "#b49a72",
          { turn, line: false },
        );
      }
  } else if (kind.mend === "laced") {
    // Grey yarn through holes on both sides of the join, crossed; the last hole was too far off.
    const join = 0.182;
    for (let i = 0; i < (brief ? 0 : 6); i++) {
      const z = -0.155 + i * 0.034;
      for (const m of [-1, 1])
        p.add(
          strip(
            [
              [join - m * 0.017, face(join, z) - 0.002, z, 0.003],
              [join, face(join, z + 0.015) - 0.009 - (m > 0 ? 0.003 : 0), z + 0.015, 0.0036],
              [
                join + m * 0.017,
                face(join, z + 0.03) - 0.002,
                z + 0.03 + (i === 5 ? 0.012 : 0),
                0.003,
              ],
            ],
            0.003,
          ),
          WOOL,
          { turn, line: false },
        );
    }
  } else if (kind.mend === "keys") {
    // Waisted keys of ash, glued and pegged over a crack: how a cooper does it.
    for (const [x0, z0, size] of [
      [0.15, -0.125, 1],
      [0.15, 0.13, 0.85],
      [-0.148, -0.095, 1.05],
    ] as const) {
      const at = (x: number, z: number, off: number): Triple => [x, face(x, z) - off, z];
      p.add(
        loft(
          [-0.034, -0.03, 0, 0.03, 0.034].map((d): Triple[] => {
            const w = (Math.abs(d) < 0.01 ? 0.0095 : 0.0215) * size;
            const x = x0 + d * size;
            const thin = Math.abs(d) > 0.032 ? 0.004 : 0.0078;
            return [
              at(x, z0 - w, 0),
              at(x, z0 - w * 0.88, thin),
              at(x, z0 + w * 0.88, thin),
              at(x, z0 + w, 0),
            ];
          }),
        ),
        NEW_WOOD,
        { grain: "wood", turn },
      );
      for (const d of [-0.022, 0.022])
        nail(p, rivet(0.0048), DARK_WOOD, {
          at: spun(x0 + d * size, face(x0 + d * size, z0) - 0.0075, z0),
          turn: [Math.PI, 0, 0],
          line: false,
        });
    }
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
  // Beaten to a point, or small and on a round of leather, or simply a bowl.
  const [broad, tall] = { bowl: [1, 1], cone: [1.12, 1.25], small: [0.74, 0.8] }[kind.boss] as [
    number,
    number,
  ];
  const drawn = (r: number, y: number): number =>
    (kind.boss === "cone" && r < 0.06 ? 0.03 + 0.036 * (1 - r / 0.06) : y) * tall;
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
  if (kind.boss === "small")
    p.add(
      loft([bowl(0.001, 0.0045), bowl(0.095, 0.0045), bowl(0.101, -0.004)], true),
      DARK_LEATHER,
    );
  p.add(
    loft(
      rings.map(([r, y]) => bowl(r * broad, drawn(r, y))),
      true,
    ),
    STEEL,
    { grain: "beaten" },
  );
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.3) / 6) * Math.PI * 2;
    nail(p, ball(0.0075, 6), DARK_STEEL, {
      at: [Math.sin(a) * 0.081 * broad, on(0) - 0.011 * tall, Math.cos(a) * 0.081 * broad],
      line: false,
    });
  }
}

export const armingSword = inTwo(soldiersSword);
export const armingSheath = (p: PropBuilder): void => inTwo(soldiersSheath)(p, "");
export const boardShield = inTwo((p, trim) => boards(p, trim, UPRIGHT));
export const levelShield = inTwo((p, trim) => boards(p, trim, LEVEL));
export const slantedShield = inTwo((p, trim) => boards(p, trim, SLANTED));
export const lacedShield = inTwo((p, trim) => boards(p, trim, LACED));
export const barrelLid = inTwo((p, trim) => boards(p, trim, LID));
