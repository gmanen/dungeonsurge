/**
 * Plain weapons that several people carry, and Veska's spear: what a smith and
 * a carpenter make for use. Each has one mark of its own that no mirror gives.
 */
import type { PropBuilder } from "../rig.ts";
import { ball, gem, loft, ring, tube, type Triple } from "../shapes.ts";
import {
  BRIGHT,
  DARK_LEATHER,
  DARK_STEEL,
  GOLD,
  GRAVE_IRON,
  HORSEHAIR,
  LEATHER,
  STEEL,
  WOOD,
} from "./paints.ts";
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

/** An iron foot with a blunt spike, for the lower end of a shaft that ends at `z`. */
function foot(p: PropBuilder, z: number, radius: number): void {
  p.add(
    forged(
      [
        [z - 0.075, 0.004, 0.004, 0.0015],
        [z - 0.055, radius * 0.62, radius * 0.62, 0.006],
        [z - 0.006, radius + 0.002, radius + 0.002, 0.009],
        [z, radius + 0.006, radius + 0.006, 0.011],
        [z + 0.012, radius + 0.006, radius + 0.006, 0.011],
        [z + 0.016, radius + 0.003, radius + 0.003, 0.01],
        [z + 0.06, radius + 0.002, radius + 0.002, 0.01],
      ],
      41,
      { fine: 0.05 },
    ),
    GRAVE_IRON,
  );
  nail(p, rivet(0.006), BRIGHT, { at: [0, radius + 0.004, z + 0.038], line: false });
}

/** What holds a spear's head: a cone of iron with a lip, and a pin through it and the wood. */
function socket(p: PropBuilder, from: number, to: number, wide: number, thin: number): void {
  p.add(
    forged(
      [
        [from, wide + 0.004, wide + 0.004, 0.012],
        [from + 0.012, wide + 0.004, wide + 0.004, 0.012],
        [from + 0.016, wide, wide, 0.011],
        [between(from, to, 0.6), between(wide, thin, 0.5), between(wide, thin, 0.55), 0.009],
        [to, thin, thin, 0.007],
      ],
      42,
      { fine: 0.06 },
    ),
    DARK_STEEL,
  );
  for (const m of [-1, 1])
    nail(p, rivet(0.0075), BRIGHT, { at: [0, (wide - 0.002) * m, from + 0.04], line: false });
}

/** A soldier's spear: a leaf of steel on a pinned socket, bound below it, a strip of cloth knotted round the shaft. */
function plainSpear(p: PropBuilder, trim: string): void {
  shaft(p, -0.67, 1.0, 0.0205, { crook: 0.006, knots: [-0.42, 0.3, 0.66], salt: 3 });
  foot(p, -0.66, 0.0205);
  grip(p, -0.13, 0.15, 0.0205, 0.001);
  bound(p, 0.86, 0.925, 0.0205);
  socket(p, 0.93, 1.09, 0.028, 0.0155);
  ground(
    p,
    [
      [1.075, 0.016, 0.0135],
      [1.1, 0.026, 0.0135],
      [1.135, 0.045, 0.0135],
      [1.18, 0.052, 0.013],
      [1.25, 0.0445, 0.0115],
      [1.33, 0.029, 0.009],
      [1.39, 0.012, 0.006],
      [1.415, 0.0015, 0.0015],
    ],
    {
      nicks: [
        [1.21, 1, 0.009],
        [1.29, -1, 0.006, 0.009],
      ],
    },
  );
  // The cloth: a knot and two ends, one of them torn short.
  p.add(tube(0.0275, 0.0265, 0.03, 9), trim, {
    at: [0, 0, 0.835],
    turn: [Math.PI / 2 + 0.12, 0, 0],
  });
  p.add(ball(0.014, brief ? 5 : 8), trim, { at: [0.026, 0.008, 0.834], scale: [1, 0.9, 1.2] });
  p.add(
    strip(
      [
        [0.028, 0.012, 0.83, 0.008],
        [0.036, 0.017, 0.79, 0.014],
        [0.034, 0.011, 0.735, 0.0165],
        [0.04, 0.015, 0.68, 0.0175],
        [0.034, 0.012, 0.655, 0.006],
      ],
      0.0022,
    ),
    trim,
  );
  p.add(
    strip(
      [
        [0.03, 0.002, 0.83, 0.007],
        [0.045, -0.004, 0.795, 0.012],
        [0.051, -0.002, 0.752, 0.0135],
        [0.058, -0.006, 0.738, 0.004],
      ],
      0.0022,
    ),
    trim,
  );
}

/** Veska's: a broad leaf with a ridge, two short wings under it, one of them broken off, and a tassel. */
function winged(p: PropBuilder): void {
  shaft(p, -0.67, 0.93, 0.021, { crook: 0.005, knots: [-0.36, 0.36, 0.72], salt: 5 });
  foot(p, -0.665, 0.021);
  grip(p, -0.13, 0.16, 0.021, 0.001);
  grip(p, 0.44, 0.61, 0.021);
  socket(p, 0.9, 1.11, 0.03, 0.017);
  ground(
    p,
    [
      [1.085, 0.02, 0.0155],
      [1.115, 0.034, 0.016],
      [1.165, 0.056, 0.016],
      [1.215, 0.06, 0.0155],
      [1.3, 0.0465, 0.013],
      [1.37, 0.028, 0.0095],
      [1.41, 0.012, 0.006],
      [1.432, 0.0015, 0.0015],
    ],
    {
      nicks: [
        [1.255, -1, 0.01],
        [1.33, 1, 0.006, 0.009],
      ],
    },
  );
  // One raised line on the socket, and a band of brass where the wings grow out of it.
  p.add(
    forged(
      [
        [0.95, 0.0325, 0.0325, 0.012],
        [0.954, 0.036, 0.036, 0.013],
        [0.972, 0.036, 0.036, 0.013],
        [0.976, 0.031, 0.031, 0.012],
      ],
      43,
      { fine: 0.05 },
    ),
    GOLD,
  );
  for (const side of [-1, 1]) {
    const wing = (x: number, thick: number, low: number, high: number): Triple[] => [
      [side * x, thick, low],
      [side * x, thick * 0.3, low - 0.004],
      [side * x, -thick, low],
      [side * x, -thick, high],
      [side * x, thick * 0.3, high + 0.004],
      [side * x, thick, high],
    ];
    // The left one lost its tip: it ends in a rough break.
    p.add(
      loft(
        side > 0
          ? [
              wing(0.016, 0.009, 0.98, 1.032),
              wing(0.04, 0.0075, 0.994, 1.032),
              wing(0.064, 0.006, 1.012, 1.046),
              wing(0.082, 0.002, 1.046, 1.062),
            ]
          : [
              wing(0.016, 0.009, 0.98, 1.032),
              wing(0.04, 0.0075, 0.994, 1.032),
              wing(0.054, 0.0065, 1.012, 1.03),
            ],
      ),
      STEEL,
    );
  }
  // The tassel: six soft strands of dyed horsehair that lie along the shaft, gathered under a band.
  bound(p, 0.868, 0.897, 0.0275);
  for (let i = 0; i < 6; i++) {
    const long = [0.24, 0.19, 0.26, 0.21, 0.25, 0.18][i] as number;
    const sway = [0.5, -0.35, 0.3, -0.5, 0.4, -0.3][i] as number;
    const at = (t: number, out: number, w: number, thick: number): Triple[] => {
      const a = (i / 6) * Math.PI * 2 + sway * t * t;
      return Array.from({ length: 6 }, (_, k): Triple => {
        const b = (k / 6) * Math.PI * 2;
        const [along, off] = [Math.cos(b) * w, out + Math.sin(b) * thick];
        return [
          Math.cos(a) * off - Math.sin(a) * along,
          Math.sin(a) * off + Math.cos(a) * along,
          0.885 - long * t,
        ];
      });
    };
    p.add(
      loft(
        [
          at(0, 0.026, 0.012, 0.006),
          at(0.25, 0.037, 0.018, 0.01),
          at(0.55, 0.036, 0.017, 0.01),
          at(0.8, 0.031, 0.01, 0.007),
          at(1, 0.027, 0.001, 0.001),
        ].filter((_, k) => !brief || k !== 3),
      ),
      HORSEHAIR,
    );
  }
}

/** A greatsword that was paid for in furs: a long groove, a guard bent by a blow, two kinds of wrap. */
function longSword(p: PropBuilder, trim: string): void {
  const [from, to] = [0.14, 1.26];
  ground(
    p,
    [
      [from, 0.05, 0.0135],
      [from + 0.1, 0.05, 0.0135],
      [from + 0.125, 0.075, 0.0135],
      [0.5, 0.071, 0.013],
      [0.78, 0.066, 0.012],
      [0.8, 0.0655, 0.012],
      [1.02, 0.06, 0.0105],
      [1.13, 0.047, 0.009],
      [1.21, 0.025, 0.006],
      [to, 0.0015, 0.0015],
    ],
    {
      groove: 0.79,
      nicks: [
        [0.46, 1, 0.012, 0.016],
        [0.64, -1, 0.008],
        [0.7, -1, 0.013, 0.014],
        [0.93, 1, 0.009],
        [1.07, -1, 0.006, 0.009],
      ],
    },
  );
  // The groove is dark with old oil, and its two lips are worn bright.
  for (const m of [-1, 1]) {
    p.add(
      strip(
        [
          [0, 0.0085 * m, from + 0.12, 0.013],
          [0, 0.0085 * m, 0.5, 0.0125],
          [0, 0.008 * m, 0.77, 0.011],
          [0, 0.0075 * m, 0.81, 0.002],
        ],
        0.0015,
      ),
      GRAVE_IRON,
      { line: false },
    );
    for (const x of [-1, 1])
      p.add(
        strip(
          [
            [0.026 * x, 0.0132 * m, from + 0.125, 0.0035],
            [0.0245 * x, 0.0128 * m, 0.5, 0.0032],
            [0.0215 * x, 0.0118 * m, 0.77, 0.003],
            [0.006 * x, 0.0118 * m, 0.83, 0.0012],
          ],
          0.0012,
        ),
        BRIGHT,
        { line: false },
      );
  }
  // Leather over the root of the blade, for a hand that reaches past the guard.
  for (const m of [-1, 1])
    p.add(
      strip(
        [
          [0, 0.0145 * m, from + 0.012, 0.036],
          [0, 0.0155 * m, from + 0.05, 0.038],
          [0, 0.0145 * m, from + 0.086, 0.034],
        ],
        0.0035,
      ),
      DARK_LEATHER,
    );
  p.add(
    dented(
      forged(
        [
          [-0.2, 0.016, 0.013, 0.006],
          [-0.192, 0.028, 0.022, 0.01],
          [-0.166, 0.026, 0.02, 0.009],
          [-0.152, 0.016, 0.014, 0.006],
          [-0.045, 0.022, 0.02, 0.008],
          [-0.036, 0.03, 0.027, 0.01],
          [0.036, 0.03, 0.027, 0.01],
          [0.045, 0.022, 0.02, 0.008],
          [0.152, 0.016, 0.014, 0.006],
          [0.166, 0.026, 0.02, 0.009],
          [0.192, 0.028, 0.022, 0.01],
          [0.2, 0.016, 0.013, 0.006],
        ],
        51,
        { chips: [[-0.178, 1, 0.012, 0.01]], fine: 0.04 },
      ),
      // Both arms reach for the point; the left one was struck and stands further forward.
      (v) => void (v.x -= (v.z > 0 ? 0.045 : 0.022) * (v.z / 0.2) ** 2),
    ),
    DARK_STEEL,
    { at: [0, 0, 0.122], turn: [0, Math.PI / 2, 0] },
  );
  for (const m of [-1, 1]) nail(p, rivet(0.011), trim, { at: [0, 0.028 * m, 0.122] });
  // The grip: leather for the right hand, a ring, cord for the left.
  shaft(p, -0.22, 0.1, 0.019, { crook: 0 });
  grip(p, -0.045, 0.082, 0.0205, 0.003);
  p.add(
    forged(
      [
        [-0.068, 0.025, 0.025, 0.009],
        [-0.06, 0.03, 0.03, 0.011],
        [-0.052, 0.025, 0.025, 0.009],
      ],
      52,
    ),
    trim,
  );
  bound(p, -0.2, -0.07, 0.0195, LEATHER);
  // The pommel: a block of iron cut to eight sides, and the end of the tang hammered over it.
  p.add(
    forged(
      [
        [-0.284, 0.02, 0.018, 0.008],
        [-0.268, 0.042, 0.034, 0.017],
        [-0.238, 0.046, 0.037, 0.019],
        [-0.214, 0.03, 0.026, 0.012],
        [-0.202, 0.025, 0.025, 0.01],
      ],
      53,
      { chips: [[-0.256, 2, 0.014, 0.012]], fine: 0.03 },
    ),
    GRAVE_IRON,
  );
  p.add(
    forged(
      [
        [-0.297, 0.007, 0.007, 0.003],
        [-0.282, 0.012, 0.012, 0.005],
      ],
      54,
    ),
    STEEL,
  );
}

/** A mace with six blades round a core, one of them bent. */
function flanged(p: PropBuilder, trim: string): void {
  shaft(p, -0.12, 0.42, 0.0195, { crook: 0.003, knots: [0.25], salt: 8 });
  grip(p, -0.085, 0.13, 0.0195, 0.0015);
  // The socket, with a ring where it begins, and the core of the head.
  p.add(
    forged(
      [
        [0.3, 0.026, 0.026, 0.01],
        [0.308, 0.032, 0.032, 0.012],
        [0.324, 0.032, 0.032, 0.012],
        [0.33, 0.026, 0.026, 0.01],
        [0.39, 0.029, 0.029, 0.011],
        [0.42, 0.045, 0.045, 0.018],
        [0.56, 0.047, 0.047, 0.019],
        [0.586, 0.03, 0.03, 0.012],
      ],
      61,
      { fine: 0.05 },
    ),
    DARK_STEEL,
  );
  for (const m of [-1, 1])
    nail(p, rivet(0.0065), BRIGHT, { at: [0, 0.027 * m, 0.358], line: false });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    // From its foot to its tip: how far out, how thick at the edge, and how far the bent one leans.
    const outline = [
      [0.392, 0.034, 0.004],
      [0.418, 0.07, 0.0045],
      [0.448, 0.086, 0.004],
      [0.478, 0.123, 0.0028],
      [0.496, 0.126, 0.0028],
      [0.53, 0.096, 0.004],
      [0.566, 0.077, 0.0045],
      [0.592, 0.032, 0.004],
    ] as const;
    p.add(
      loft(
        outline
          .filter((_, k) => !brief || (k !== 2 && k !== 4))
          .map(([z, out, thin]): Triple[] => {
            const worn = 1 - 0.05 * (0.5 + 0.5 * Math.sin(i * 2.7 + z * 60));
            const lean = i === 2 ? 0.022 * Math.max(0, (out - 0.07) / 0.05) : 0;
            const at = (r: number, side: number): Triple => [
              sin * r + cos * side,
              cos * r - sin * side,
              z,
            ];
            return [
              at(0.02, -0.0085),
              at(0.02, 0.0085),
              at(out * worn * 0.8, 0.0075 + lean * 0.5),
              at(out * worn, thin + lean),
              at(out * worn, -thin + lean),
              at(out * worn * 0.8, -0.0075 + lean * 0.5),
            ];
          }),
      ),
      STEEL,
      i === 2 ? {} : { grain: "beaten" },
    );
  }
  p.add(
    forged(
      [
        [0.58, 0.029, 0.029, 0.011],
        [0.594, 0.031, 0.031, 0.012],
        [0.612, 0.014, 0.014, 0.006],
      ],
      62,
    ),
    GRAVE_IRON,
  );
  // The end of the shaft: a collar in the owner's colour, an iron cap and a ring.
  p.add(
    forged(
      [
        [-0.112, 0.025, 0.025, 0.009],
        [-0.096, 0.027, 0.027, 0.01],
      ],
      63,
    ),
    trim,
  );
  p.add(
    forged(
      [
        [-0.142, 0.012, 0.012, 0.005],
        [-0.13, 0.024, 0.024, 0.01],
        [-0.11, 0.026, 0.026, 0.01],
      ],
      64,
    ),
    DARK_STEEL,
  );
  nail(p, ring(0.013, 0.003, 8), DARK_STEEL, { at: [0, 0, -0.15] });
}

/** A crooked twig that three of its own roots close round a splinter of crystal. */
function twig(p: PropBuilder, trim: string): void {
  const way = (z: number): readonly [number, number] => [
    0.0085 * Math.sin(z * 34 + 0.7) * Math.min(1, Math.max(0, (z + 0.02) * 12)),
    0.005 * Math.sin(z * 23 + 2) * Math.min(1, Math.max(0, (z + 0.02) * 12)),
  ];
  const rows = brief ? 7 : 20;
  const sides = brief ? 6 : 9;
  p.add(
    loft(
      Array.from({ length: rows + 1 }, (_, i): Triple[] => {
        const z = between(-0.075, 0.208, i / rows);
        const [x, y] = way(z);
        // Thick where it was torn from the branch, a knot half way, wider again under the stone.
        const r =
          0.0112 -
          0.008 * Math.max(0, z) +
          0.006 * Math.exp(-(((z + 0.066) / 0.016) ** 2)) +
          0.0045 * Math.exp(-(((z - 0.112) / 0.011) ** 2)) +
          0.004 * Math.exp(-(((z - 0.2) / 0.016) ** 2));
        return Array.from({ length: sides }, (_, k): Triple => {
          const a = (k / sides) * Math.PI * 2;
          const bark = brief ? 1 : 1 + 0.11 * Math.sin(a * 3 + z * 22);
          return [x + Math.sin(a) * r * bark, y + Math.cos(a) * r * bark, z];
        });
      }),
    ),
    WOOD,
  );
  bound(p, -0.046, -0.03, 0.0108);
  bound(p, 0.05, 0.066, 0.0105);
  // A side shoot that was cut off.
  p.add(tube(0.0035, 0.006, 0.026, 6), WOOD, {
    at: [0.018, 0.002, 0.116],
    turn: [Math.PI / 2, 0, -1.1],
  });
  const [x, y] = way(0.2);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const claw = (
      [
        [0.008, 0.19, 0.0055],
        [0.0175, 0.208, 0.005],
        [0.0205, 0.23, 0.0042],
        [0.0155, 0.25 + 0.006 * i, 0.003],
        [0.008, 0.262 + 0.008 * i, 0.001],
      ] as const
    ).filter((_, k) => !brief || k !== 2);
    p.add(
      loft(
        claw.map(([out, z, r]): Triple[] =>
          Array.from({ length: 5 }, (_, k): Triple => {
            const b = (k / 5) * Math.PI * 2;
            return [
              x +
                Math.sin(a + (z - 0.19) * 3) * (out + Math.sin(b) * r) +
                Math.cos(a) * Math.cos(b) * r,
              y +
                Math.cos(a + (z - 0.19) * 3) * (out + Math.sin(b) * r) -
                Math.sin(a) * Math.cos(b) * r,
              z,
            ];
          }),
        ),
      ),
      WOOD,
    );
  }
  p.add(gem(0.0165), trim, { at: [x, y, 0.236], scale: [0.85, 0.85, 1.7], glow: 0.7 });
}

export const spear = inTwo(plainSpear);
export const wingedSpear = inTwo(winged);
export const greatsword = inTwo(longSword);
export const mace = inTwo(flanged);
export const wand = inTwo(twig);

const CHARRED = "#2c2322";

/** Orwen's: ash wood with the root still on. The root was burnt until it closed round an ember that never went out. */
function rooted(p: PropBuilder, trim: string): void {
  shaft(p, -0.72, 0.62, 0.0205, { crook: 0.009, knots: [-0.44, 0.31, 0.5], salt: 8 });
  shaft(p, 0.6, 0.79, 0.0225, { crook: 0, knots: [0.7], salt: 3, paint: CHARRED });
  foot(p, -0.715, 0.0205);
  grip(p, -0.12, 0.13, 0.0205, 0.001);
  bound(p, 0.585, 0.622, 0.022);
  const claws = 5;
  for (let i = 0; i < claws; i++) {
    const a = (i / claws) * Math.PI * 2 + 0.4;
    // No two are alike, and the third broke off half way.
    const long = [1, 0.88, 0.5, 1.06, 0.94][i] as number;
    const way = (
      [
        [0.012, 0, 0.0145],
        [0.044, 0.05, 0.0125],
        [0.07, 0.115, 0.0105],
        [0.062, 0.18, 0.0075],
        [0.03, 0.228, 0.0015],
      ] as const
    ).filter((_, k) => (long < 0.6 ? k < 3 : !brief || k !== 1));
    p.add(
      loft(
        way.map(([out, up, r], row): Triple[] =>
          Array.from({ length: brief ? 5 : 7 }, (_, k): Triple => {
            const b = (k / (brief ? 5 : 7)) * Math.PI * 2;
            const turn = a + up * 2.6;
            const thick = r * (1 + 0.16 * Math.sin(b * 2 + row * 1.9 + i));
            const off = out + Math.sin(b) * thick;
            const beside = Math.cos(b) * thick;
            return [
              Math.sin(turn) * off + Math.cos(turn) * beside,
              Math.cos(turn) * off - Math.sin(turn) * beside,
              0.765 + up * long,
            ];
          }),
        ),
      ),
      CHARRED,
    );
  }
  p.add(gem(0.045), trim, { at: [0, 0, 0.872], scale: [0.9, 0.9, 1.25], glow: 1 });
}
export const emberStaff = inTwo(rooted);
