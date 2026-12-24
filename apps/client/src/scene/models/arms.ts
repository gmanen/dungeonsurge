/**
 * The arms of single companions (`own` in gear.ts): forged, used and mended.
 * Nothing on them is quite straight or quite flat: edges are chipped, faces
 * dented, shafts a little bent, and every band sits on rivets.
 */
import { BufferAttribute, Vector3, type BufferGeometry } from "three";
import type { Grain } from "../grain.ts";
import type { Paint, PropBuilder } from "../rig.ts";
import { ball, bend, box, loft, lumps, put, ring, tube, type Triple } from "../shapes.ts";
import {
  BRIGHT,
  DARK_GOLD,
  DARK_LEATHER,
  DARK_STEEL,
  DARK_WOOD,
  GOLD,
  GRAVE_IRON,
  LEATHER,
  STEEL,
  WOOD,
} from "./paints.ts";

/** What things of these colours are made of. */
const MADE: ReadonlyMap<Paint, Grain> = new Map<Paint, Grain>([
  [DARK_STEEL, "beaten"],
  [GRAVE_IRON, "beaten"],
  [WOOD, "wood"],
  [DARK_WOOD, "wood"],
  [LEATHER, "hide"],
  [DARK_LEATHER, "hide"],
]);

/**
 * Whether the short list is being made: the same thing without what a phone
 * cannot show. An arm is made in one go, so nothing else ever sees it set.
 */
let brief = false;

type Make = (p: PropBuilder, trim: string) => void;

/** An arm with both its lists of triangles, the whole one first. */
const inTwo =
  (make: Make): Make =>
  (p, trim) => {
    p.grains = MADE;
    make(p, trim);
    p.short();
    brief = true;
    try {
      make(p, trim);
    } finally {
      brief = false;
    }
  };

const FORWARD = [Math.PI / 2, 0, 0] as const;
const between = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Moves the corners of a thing with flat faces, which stay flat. */
function dented(geometry: BufferGeometry, f: (v: Vector3) => void): BufferGeometry {
  const at = geometry.getAttribute("position") as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < at.count; i++) {
    f(v.fromBufferAttribute(at, i));
    at.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The head of a nail that looks along y: six cut sides. */
const rivet = (r: number): BufferGeometry =>
  loft(
    [
      [-0.8, 0.5],
      [0, 1],
      [0.8, 0.5],
    ].map(([y, wide]): Triple[] =>
      Array.from({ length: 6 }, (_, i): Triple => {
        const a = (i / 6) * Math.PI * 2;
        return [
          Math.sin(a) * r * (wide as number),
          r * (y as number),
          Math.cos(a) * r * (wide as number),
        ];
      }),
    ),
  );

/** One cut through a forged block: where along it, half as wide and high as this, its edges cut off by so much. */
type Cut = readonly [z: number, wide: number, high: number, cut: number];

/** How a forged block is less than even. */
interface Wear {
  /** Pieces gone from its long edges: how far along, at which edge (0 to 3), how long, how deep. */
  chips?: ReadonlyArray<readonly [z: number, edge: number, long: number, deep: number]>;
  /** A groove down the middle of the two sides that look along y: from where to where, how deep. */
  groove?: readonly [from: number, to: number, deep: number];
  /** The longest step along it. */
  fine?: number;
}

/** A block forged along +z, its four long edges worn unevenly. */
function forged(
  cuts: readonly Cut[],
  salt: number,
  { chips = [], groove, fine = 0.02 }: Wear = {},
): BufferGeometry {
  const steps: Cut[] = [];
  cuts.forEach((c, i) => {
    const next = cuts[i + 1];
    if (!next) return void steps.push(c);
    const n = brief ? 1 : Math.max(1, Math.round(Math.abs(next[0] - c[0]) / fine));
    for (let k = 0; k < n; k++)
      steps.push(c.map((v, j) => between(v, next[j] as number, k / n)) as unknown as Cut);
  });
  return loft(
    steps.map(([z, w, h, c]): Triple[] => {
      const worn = [0, 1, 2, 3].map((edge) => {
        let k = c * (1 + 0.35 * lumps(z * 26, edge * 3.1, salt, salt));
        for (const [at, which, long, deep] of chips)
          if (which === edge) k += deep * Math.max(0, 1 - Math.abs(z - at) / long);
        return Math.min(k, w * 0.9, h * 0.9);
      }) as [number, number, number, number];
      const corners: Triple[] = [
        [-w, h - worn[0], z],
        [-w + worn[0], h, z],
        [w - worn[1], h, z],
        [w, h - worn[1], z],
        [w, -h + worn[2], z],
        [w - worn[2], -h, z],
        [-w + worn[3], -h, z],
        [-w, -h + worn[3], z],
      ];
      if (!groove) return corners;
      let deep = 0;
      if (z > groove[0] && z < groove[1])
        deep = groove[2] * Math.min(1, (z - groove[0]) / 0.012, (groove[1] - z) / 0.012);
      const side = (y: number): Triple[] =>
        [-0.46, -0.2, 0.2, 0.46].map((k): Triple => {
          const x = k * w * Math.sign(y);
          return [x, y - (Math.abs(k) < 0.3 ? Math.sign(y) * deep : 0), z];
        });
      return [
        ...corners.slice(0, 2),
        ...side(h),
        ...corners.slice(2, 6),
        ...side(-h),
        ...corners.slice(6),
      ];
    }),
  );
}

/** A strip bent along these points, `wide` across and `thick` high, with its edges ground off. */
function strip(
  points: ReadonlyArray<readonly [x: number, y: number, z: number, wide: number]>,
  thick: number,
): BufferGeometry {
  return loft(
    points.map(([x, y, z, w]): Triple[] => [
      [x - w, y, z],
      [x - w * 0.72, y + thick, z],
      [x + w * 0.72, y + thick, z],
      [x + w, y, z],
      [x + w * 0.72, y - thick, z],
      [x - w * 0.72, y - thick, z],
    ]),
  );
}

/** Something too small for the short list: a rivet, a scratch. */
const nail: (p: PropBuilder, ...part: Parameters<PropBuilder["add"]>) => void = (p, ...part) => {
  if (!brief) p.add(...part);
};

/** Leather wound round a grip that swells in the middle, bound off with cord at both ends. */
function grip(p: PropBuilder, from: number, to: number, radius: number, swell = 0): void {
  if (brief) {
    const [r, middle] = [radius + 0.0065 + swell / 2, (from + to) / 2];
    p.add(tube(r, r, to - from, 8), LEATHER, { at: [0, 0, middle], turn: FORWARD });
    return;
  }
  const turns = Math.round((to - from) / 0.026);
  const long = (to - from) / turns;
  for (let i = 0; i < turns; i++) {
    const r = radius + swell * Math.sin((Math.PI * (i + 0.5)) / turns);
    p.add(tube(r + 0.003, r + 0.0075, long * 1.1, 12), i % 3 === 1 ? DARK_LEATHER : LEATHER, {
      at: [0, 0, from + (i + 0.5) * long],
      turn: [Math.PI / 2 + 0.13, 0, 0],
    });
  }
  for (const z of [from, to])
    for (const d of [-0.006, 0.004])
      p.add(tube(radius + 0.0105, radius + 0.0105, 0.0085, 10), DARK_LEATHER, {
        at: [0, 0, z + d],
        turn: FORWARD,
        line: false,
      });
}

/**
 * Dame Ysolt's hammer: a broad striking face on one side, a blunt wedge on
 * the other. A copper band and two long riveted straps hold it on a shaft of
 * ash that was never quite straight.
 */
function hammer(p: PropBuilder, trim: string): void {
  const HEAD = 0.86;
  const across = { at: [0, 0, HEAD], turn: [0, Math.PI / 2, 0] } as const;
  const crook = (z: number): number =>
    0.006 * Math.sin(z * 5.2 + 0.4) * Math.min(1, (HEAD - z) * 4);
  const rows = brief ? 5 : 18;
  // The shaft: eight sides cut with a drawknife, thicker here and thinner there.
  p.add(
    loft(
      Array.from({ length: rows + 1 }, (_, i): Triple[] => {
        const z = between(-0.25, HEAD - 0.06, i / rows);
        const r = 0.0275 + 0.0018 * Math.sin(z * 9) + 0.0016 * lumps(z * 11, 0, 2, 7);
        return Array.from({ length: 8 }, (_, k): Triple => {
          const a = (k / 8) * Math.PI * 2 + 0.39;
          return [crook(z) + Math.sin(a) * r, Math.cos(a) * r, z];
        });
      }),
    ),
    WOOD,
  );
  grip(p, -0.2, 0.17, 0.0275, 0.002);
  // Bound again higher up, where the left hand goes to swing it; the end of the thong hangs down.
  grip(p, 0.34, 0.46, 0.0275);
  p.add(
    strip(
      [
        [0.03, 0.01, 0.35, 0.007],
        [0.036, 0.006, 0.31, 0.0075],
        [0.033, 0.004, 0.265, 0.007],
        [0.037, 0.006, 0.235, 0.003],
      ],
      0.0025,
    ),
    DARK_LEATHER,
  );
  p.add(
    forged(
      [
        [0.178, 0.034, 0.034, 0.012],
        [0.2, 0.036, 0.036, 0.012],
      ],
      4,
    ),
    trim,
  );
  // The foot: an iron cap with a ring and a blunt spike.
  p.add(
    forged(
      [
        [-0.258, 0.034, 0.034, 0.012],
        [-0.225, 0.036, 0.036, 0.013],
      ],
      5,
    ),
    DARK_STEEL,
  );
  p.add(
    forged(
      [
        [-0.3, 0.012, 0.012, 0.005],
        [-0.275, 0.026, 0.026, 0.011],
        [-0.258, 0.029, 0.029, 0.012],
      ],
      6,
    ),
    STEEL,
  );
  nail(p, ring(0.031, 0.0055, 10), trim, { at: [0, 0, -0.262] });

  // The block: a waist, and cheeks that swell towards both ends.
  p.add(
    forged(
      [
        [-0.15, 0.078, 0.074, 0.02],
        [-0.1, 0.07, 0.066, 0.02],
        [-0.055, 0.076, 0.072, 0.024],
        [0.055, 0.08, 0.076, 0.024],
        [0.1, 0.084, 0.078, 0.022],
        [0.15, 0.108, 0.1, 0.026],
      ],
      11,
      { chips: [[0.118, 1, 0.02, 0.012]], groove: [-0.142, 0.14, 0.009] },
    ),
    DARK_STEEL,
    across,
  );
  // The striking face: a groove, a thick lip with pieces broken from it, and the face itself, bulged by use.
  p.add(
    forged(
      [
        [0.148, 0.112, 0.103, 0.028],
        [0.164, 0.112, 0.103, 0.028],
      ],
      12,
    ),
    GRAVE_IRON,
    across,
  );
  p.add(
    forged(
      [
        [0.162, 0.121, 0.112, 0.03],
        [0.174, 0.132, 0.122, 0.034],
        [0.214, 0.134, 0.124, 0.034],
        [0.23, 0.118, 0.108, 0.034],
      ],
      13,
      {
        chips: [
          [0.216, 1, 0.022, 0.034],
          [0.196, 3, 0.016, 0.022],
          [0.222, 0, 0.014, 0.016],
        ],

        fine: 0.02,
      },
    ),
    STEEL,
    { ...across, grain: "beaten" },
  );
  p.add(
    forged(
      [
        [0.228, 0.1, 0.09, 0.026],
        [0.238, 0.092, 0.082, 0.026],
        [0.244, 0.05, 0.044, 0.018],
      ],
      14,
    ),
    DARK_STEEL,
    across,
  );
  // The wedge: it tapers to a blunt edge that stands along the shaft, and dips a little.
  p.add(
    forged(
      [
        [-0.166, 0.088, 0.082, 0.022],
        [-0.148, 0.088, 0.082, 0.022],
      ],
      15,
    ),
    GRAVE_IRON,
    across,
  );
  p.add(
    dented(
      forged(
        [
          [-0.262, 0.088, 0.011, 0.005],
          [-0.25, 0.09, 0.019, 0.007],
          [-0.2, 0.086, 0.052, 0.016],
          [-0.176, 0.094, 0.084, 0.022],
          [-0.164, 0.094, 0.084, 0.022],
        ],
        16,
        { chips: [[-0.25, 0, 0.018, 0.012]], fine: 0.026 },
      ),
      (v) => {
        const out = Math.max(0, -v.z - 0.17) / 0.09;
        v.x -= 0.018 * out * out;
        // A notch in the edge.
        if (out > 0.85 && Math.abs(v.x - 0.03) < 0.03) v.z += 0.006;
      },
    ),
    STEEL,
    { ...across, grain: "beaten" },
  );

  for (const side of [-1, 1]) {
    // Copper round the middle on both sides of the shaft, each with a raised lip and nails.
    p.add(
      forged(
        [
          [0.031 * side, 0.08, 0.076, 0.024],
          [0.034 * side, 0.088, 0.084, 0.026],
          [0.04 * side, 0.088, 0.084, 0.026],
          [0.043 * side, 0.084, 0.08, 0.025],
          [0.057 * side, 0.084, 0.08, 0.025],
          [0.06 * side, 0.088, 0.084, 0.026],
          [0.066 * side, 0.088, 0.084, 0.026],
          [0.069 * side, 0.08, 0.076, 0.024],
        ].filter((_, i) => !brief || i < 2 || i > 5) as unknown as Cut[],
        17,
        { fine: 0.03 },
      ),
      trim,
      { ...across, grain: "beaten" },
    );
    for (const face of [-1, 1])
      for (const z of [-0.036, 0.036])
        nail(p, rivet(0.0085), BRIGHT, {
          at: [0.05 * side, 0.081 * face, HEAD + z],
          scale: [1, 0.7, 1],
          line: false,
        });
    // The straps run down the shaft, waisted between their rivets, and end in a point.
    p.add(
      strip(
        [
          [0, 0.03 * side, HEAD - 0.33, 0.003],
          [0, 0.031 * side, HEAD - 0.3, 0.017],
          [0, 0.031 * side, HEAD - 0.285, 0.018],
          [0, 0.031 * side, HEAD - 0.24, 0.0115],
          [0, 0.031 * side, HEAD - 0.2, 0.018],
          [0, 0.031 * side, HEAD - 0.15, 0.0125],
          [0, 0.031 * side, HEAD - 0.1, 0.02],
          [0, 0.034 * side, HEAD - 0.05, 0.022],
        ],
        0.0045,
      ),
      STEEL,
    );
    for (const z of [0.288, 0.2, 0.105])
      nail(p, rivet(0.0085), trim, { at: [0, side * 0.0355, HEAD - z], scale: [1, 0.6, 1] });
  }
  // The block once cracked beside the band: two iron staples hold it, on one side only.
  nail(
    p,
    strip(
      [
        [0.082, -0.0755, HEAD - 0.044, 0.0008],
        [0.09, -0.0765, HEAD - 0.02, 0.003],
        [0.085, -0.0765, HEAD + 0.006, 0.0026],
        [0.094, -0.0765, HEAD + 0.03, 0.0022],
        [0.09, -0.0755, HEAD + 0.05, 0.0006],
      ],
      0.0055,
    ),
    "#17161c",
    { line: false },
  );
  for (const [z, tilt] of [
    [-0.024, 0.16],
    [0.02, -0.1],
  ] as const) {
    nail(p, box(0.046, 0.007, 0.011), STEEL, {
      at: [0.089, -0.0835, HEAD + z],
      turn: [0, tilt, 0],
    });
    for (const m of [-1, 1])
      nail(p, rivet(0.007), BRIGHT, {
        at: [0.089 + m * 0.018, -0.0865, HEAD + z - m * 0.018 * tilt],
        line: false,
      });
  }
  // The shaft comes through the eye, split by an iron wedge.
  p.add(
    forged(
      [
        [HEAD + 0.066, 0.046, 0.042, 0.014],
        [HEAD + 0.096, 0.038, 0.034, 0.012],
      ],
      18,
    ),
    GRAVE_IRON,
  );
  p.add(tube(0.021, 0.024, 0.03, 8), WOOD, { at: [0, 0, HEAD + 0.104], turn: FORWARD });
  p.add(box(0.034, 0.007, 0.03), STEEL, { at: [0, 0, HEAD + 0.111], turn: [0, 0, 0.3] });
}

/** Where Ser Aldric's blade has met others: how far along, on which side, how deep. */
const NICKS: ReadonlyArray<readonly [number, number, number]> = [
  [0.36, 1, 0.006],
  [0.55, -1, 0.008],
  [0.63, 1, 0.005],
  [0.79, 1, 0.007],
];

/** Ser Aldric's sword: an old blade in a good hilt. */
function sword(p: PropBuilder, trim: string): void {
  const [from, long, w] = [0.09, 0.78, 0.049];
  /** The flat of the blade with its groove, out to where the edge begins. */
  const BEVEL = 0.62;
  const at = (t: number, k: number, groove: number): Triple[] => {
    const z = from + long * t;
    const deep = 0.0083 * (0.35 + 0.65 * k);
    const x = [-BEVEL, -0.48, -0.2, 0.2, 0.48, BEVEL].map((v) => v * w * k);
    const y = [0.8, 1, groove, groove, 1, 0.8].map((v) => v * deep);
    const top = x.map((v, i): Triple => [v, y[i] as number, z]);
    return [...top, ...[...top].reverse().map(([a, b, c]): Triple => [a, -b, c])];
  };
  /** One edge, ground brighter than the flat and nicked. */
  const edge = (t: number, k: number, side: number): Triple[] => {
    const z = from + long * t;
    const nick = NICKS.reduce(
      (sum, [n, s, deep]) =>
        sum + (s === side ? deep * Math.max(0, 1 - Math.abs(t - n) / 0.014) : 0),
      0,
    );
    const deep = 0.0083 * (0.35 + 0.65 * k) * 0.8;
    const inner = side * (BEVEL - 0.02) * w * k;
    return [
      [inner, deep, z],
      [side * Math.max(w * k * (BEVEL + 0.05), w * k - nick), 0, z],
      [inner, -deep, z],
    ];
  };
  const size = (t: number): number =>
    t < 0.07
      ? 0.8
      : t < 0.1
        ? between(0.8, 1, (t - 0.07) / 0.03)
        : t < 0.8
          ? between(1, 0.77, (t - 0.1) / 0.7)
          : 0.77 * Math.sqrt(Math.max(0, 1 - ((t - 0.8) / 0.2) ** 1.7));
  const stops = new Set<number>([
    0, 0.07, 0.1, 0.2, 0.3, 0.45, 0.6, 0.62, 0.7, 0.8, 0.86, 0.92, 0.965, 0.99,
  ]);
  if (brief) for (const t of [0.2, 0.3, 0.45, 0.7, 0.86, 0.965]) stops.delete(t);
  else for (const [n] of NICKS) for (const d of [-0.014, 0, 0.014]) stops.add(n + d);
  const along = [...stops].sort((a, b) => a - b);
  p.add(loft(along.map((t) => at(t, Math.max(0.03, size(t)), t < 0.61 ? 0.76 : 1))), STEEL);
  for (const side of [-1, 1])
    p.add(loft(along.map((t) => edge(t, Math.max(0.03, size(t)), side))), BRIGHT);
  // The guard: arms that drop towards the point, waisted, with a cut knob at each end.
  p.add(
    dented(
      forged(
        [
          [-0.136, 0.013, 0.011, 0.005],
          [-0.128, 0.021, 0.018, 0.008],
          [-0.112, 0.02, 0.017, 0.007],
          [-0.104, 0.012, 0.011, 0.004],
          [-0.03, 0.017, 0.015, 0.006],
          [0, 0.02, 0.02, 0.007],
          [0.03, 0.017, 0.015, 0.006],
          [0.104, 0.012, 0.011, 0.004],
          [0.112, 0.02, 0.017, 0.007],
          [0.128, 0.021, 0.018, 0.008],
          [0.136, 0.013, 0.011, 0.005],
        ],
        21,
        { chips: [[0.12, 1, 0.01, 0.008]], fine: 0.03 },
      ),
      (v) => void (v.x -= 0.03 * (v.z / 0.13) ** 2),
    ),
    GOLD,
    { at: [0, 0, 0.074], turn: [0, Math.PI / 2, 0] },
  );
  for (const m of [-1, 1]) {
    // A small shield over the root of the blade, on both faces.
    const plate = (k: number, up: number): Triple[] => [
      [-0.026 * k, up * m, 0.082],
      [-0.021 * k, up * m, 0.112],
      [0, up * m, 0.082 + 0.068 * k],
      [0.021 * k, up * m, 0.112],
      [0.026 * k, up * m, 0.082],
      [0, up * m, 0.082 - 0.032 * k],
    ];
    p.add(loft([plate(1, 0.004), plate(1, 0.0155), plate(0.72, 0.02)]), GOLD);
    nail(p, loft([plate(0.6, 0.016), plate(0.5, 0.0225), plate(0.05, 0.025)]), DARK_GOLD, {
      line: false,
    });
  }
  // The grip swells in the hand; wire over the leather.
  grip(p, -0.074, 0.054, 0.0165, 0.003);
  for (const z of [-0.076, 0.057]) nail(p, ring(0.0215, 0.0045, 10), GOLD, { at: [0, 0, z] });
  // The pommel: a wheel with a raised hub, and the end of the tang hammered over it.
  const spokes = brief ? 8 : 12;
  const wheel = (r: number, y: number): Triple[] =>
    Array.from({ length: spokes }, (_, i): Triple => {
      const a = (i / spokes) * Math.PI * 2;
      return [Math.sin(a) * r, y, -0.112 + Math.cos(a) * r];
    });
  p.add(
    loft([
      wheel(0.018, -0.0215),
      wheel(0.02, -0.017),
      wheel(0.028, -0.0165),
      wheel(0.036, -0.009),
      wheel(0.036, 0.009),
      wheel(0.028, 0.0165),
      wheel(0.02, 0.017),
      wheel(0.018, 0.0215),
    ]),
    GOLD,
  );
  for (const m of [-1, 1])
    p.add(ball(0.0125, brief ? 5 : 9), trim, {
      at: [0, 0.0215 * m, -0.112],
      scale: [1, 0.5, 1],
      line: false,
    });
  p.add(
    forged(
      [
        [-0.158, 0.007, 0.007, 0.003],
        [-0.144, 0.0105, 0.0105, 0.004],
      ],
      22,
    ),
    DARK_STEEL,
  );
}

/** What Ser Aldric's sword goes into: leather on wood, with a seam, three bands and a shod point. */
function sheath(p: PropBuilder): void {
  const [from, long, w] = [0.09, 0.78, 0.049];
  const at = (t: number, k: number, more = 0, dip = 0): Triple[] => {
    const [x, y, z] = [w * 1.16 * k + more, w * 0.47 * k + more, from + long * t];
    return [
      [-x, 0, z],
      [-x * 0.5, y, z + dip * 0.5],
      [0, y * 1.12, z + dip],
      [x * 0.5, y, z + dip * 0.5],
      [x, 0, z],
      [x * 0.5, -y, z + dip * 0.5],
      [0, -y * 1.12, z + dip],
      [-x * 0.5, -y, z + dip * 0.5],
    ];
  };
  const size = (t: number): number => 1.02 - 0.22 * t;
  p.add(
    loft(
      [0.05, 0.2, 0.36, 0.52, 0.7, 0.88, 1].map((t) => at(t, size(t) + 0.012 * Math.sin(t * 17))),
    ),
    DARK_LEATHER,
  );
  // The mouth and the foot are steel, cut to a point where they end, with a lip.
  p.add(loft([at(0.03, 1.02, 0.008), at(0.046, 1.02, 0.008)]), STEEL);
  p.add(loft([at(0.044, 1.02, 0.0045), at(0.115, 1, 0.0045, 0.045)]), STEEL);
  p.add(loft([at(0.85, 0.84, 0.0045, -0.05), at(0.99, 0.78, 0.004), at(1.05, 0.42, 0.004)]), STEEL);
  p.add(rivet(0.0145), GOLD, { at: [0, 0, from + long * 1.065] });
  for (const t of [0.5, 0.66]) {
    p.add(loft([at(t, size(t), 0.005), at(t + 0.028, size(t), 0.005)]), DARK_STEEL);
    for (const m of [-1, 1])
      nail(p, rivet(0.0065), BRIGHT, {
        at: [0, (w * 0.55 * size(t) + 0.005) * m, from + long * (t + 0.014)],
        line: false,
      });
  }
  // The frog, bound and riveted round the sheath.
  p.add(loft([at(0.154, 1, 0.007), at(0.25, 0.985, 0.0085), at(0.346, 0.97, 0.007)]), LEATHER);
  for (const t of [0.166, 0.334])
    p.add(loft([at(t - 0.006, 0.985, 0.0105), at(t + 0.006, 0.985, 0.0105)]), DARK_LEATHER, {
      line: false,
    });
  for (const t of [0.2, 0.3])
    for (const x of [-0.6, 0.6])
      for (const m of [-1, 1])
        nail(p, rivet(0.0085), BRIGHT, {
          at: [w * x, (w * 0.5 + 0.008) * m, from + long * t],
          line: false,
        });
}

/** Ser Aldric's shield: painted leather over boards, bound in steel that has been struck and hammered out again. */
function shield(p: PropBuilder): void {
  const ahead = 0.085;
  const bow = (x: number): number => (x / 0.29) ** 2 * 0.075 - ahead;
  // Its corners, and how far the edge after each swells beyond a straight line.
  const corners: ReadonlyArray<readonly [x: number, z: number, swell: number]> = [
    [0, 0.485, -0.02],
    [0.29, 0.415, -0.012],
    [0.268, -0.1, 0.028],
    [0, -0.53, 0.028],
    [-0.268, -0.1, -0.012],
    [-0.29, 0.415, -0.02],
  ];
  /** Notches cut into the rim: at which edge, how far along it, how deep. */
  const hits = [
    [1, 0.4, 0.022],
    [2, 0.6, 0.016],
    [5, 0.5, 0.018],
  ] as const;
  const STEPS = brief ? 5 : 10;
  const outline = corners.flatMap(([x, z, swell], i) => {
    const [x2, z2] = corners[(i + 1) % corners.length] as (typeof corners)[number];
    const length = Math.hypot(x2 - x, z2 - z);
    const [nx, nz] = [-(z2 - z) / length, (x2 - x) / length];
    return Array.from({ length: STEPS }, (_, j) => {
      const t = j / STEPS;
      const out = swell * Math.sin(Math.PI * t);
      const hit = hits.reduce(
        (sum, [e, at, deep]) =>
          sum + (e === i ? deep * Math.max(0, 1 - Math.abs(t - at) / 0.085) : 0),
        0,
      );
      return { x: x + (x2 - x) * t + nx * out, z: z + (z2 - z) * t + nz * out, hit };
    });
  });
  // Dents in the face: where, how wide, how deep.
  const dents = [
    [0.17, 0.2, 0.05, 0.012],
    [-0.16, -0.05, 0.045, 0.01],
    [0.1, -0.27, 0.04, 0.009],
  ] as const;
  /** The face over a point: bowed, with a ridge down the middle, dented. */
  const face = (x: number, z: number): number =>
    bow(x) -
    0.045 * (1 - Math.abs(x) / 0.29) +
    dents.reduce(
      (sum, [dx, dz, wide, deep]) =>
        sum + deep * Math.exp(-(((x - dx) ** 2 + (z - dz) ** 2) / wide ** 2)),
      0,
    );
  const at = (k: number, up: number, bite = 0): Triple[] =>
    outline.map(({ x, z, hit }): Triple => {
      const kk = k - hit * bite * 3;
      return [x * kk, face(x * kk, z * kk) - up, z * kk];
    });
  const back = (k: number, up: number): Triple[] =>
    outline.map(({ x, z }): Triple => [x * k, bow(x * k) - up, z * k]);

  p.add(
    loft(
      (brief ? [0.02, 0.45, 0.87] : [0.02, 0.16, 0.3, 0.45, 0.6, 0.73, 0.82, 0.87]).map((k) =>
        at(k, 0.012),
      ),
      true,
    ),
    "#d8ccb0",
    // The boards beneath show through the leather.
    { grain: "wood" },
  );
  // Where it is set down and carried the paint has gone: bare leather with a torn edge.
  for (const [x, z, wide, tall, salt] of [
    [0.075, -0.33, 0.05, 0.062, 3],
    [-0.185, 0.305, 0.036, 0.052, 8],
    [-0.03, -0.395, 0.026, 0.03, 5],
  ] as const) {
    const turns = brief ? 7 : 14;
    const torn = (k: number, up: number): Triple[] =>
      Array.from({ length: turns }, (_, i): Triple => {
        const a = (i / turns) * Math.PI * 2;
        const r = k * (0.78 + 0.42 * lumps(Math.cos(a) * 2.6, Math.sin(a) * 2.6, salt, salt));
        const [px, pz] = [x + Math.sin(a) * wide * r, z + Math.cos(a) * tall * r];
        return [px, face(px, pz) - up, pz];
      });
    p.add(
      loft([torn(1, 0.0125), torn(0.94, 0.0142), torn(0.05, 0.0142)].slice(brief ? 1 : 0), true),
      LEATHER,
      {
        line: false,
      },
    );
  }
  // A second, narrow line of leather sewn on inside the rim.
  p.add(
    loft(
      brief
        ? [at(0.79, 0.0165), at(0.812, 0.0165)]
        : [at(0.785, 0.01), at(0.79, 0.0165), at(0.812, 0.0165), at(0.817, 0.01)],
      true,
      false,
    ),
    DARK_LEATHER,
    { line: false },
  );
  // The rim: a flat with a raised bead inside, turned over the edge, bitten where blows landed.
  p.add(
    loft(
      [
        at(0.85, 0.008),
        at(0.856, 0.026),
        at(0.868, 0.031),
        at(0.882, 0.026),
        at(0.89, 0.022),
        at(0.96, 0.022, 0.5),
        at(0.985, 0.019, 1),
        at(1, 0.008, 1),
        back(1, -0.02),
        back(0.9, -0.022),
      ].filter((_, i) => !brief || [0, 2, 5, 7, 9].includes(i)),
      true,
      false,
    ),
    STEEL,
  );
  p.add(loft([back(0.9, -0.018), back(0.02, -0.018)], true), DARK_WOOD);
  // Joints of the rim: a second plate over each corner, with two rivets; one rivet between them.
  const on = (i: number, k: number, up: number): Triple => {
    const n = outline.length;
    const o = outline[((i % n) + n) % n] as (typeof outline)[number];
    return [o.x * k, face(o.x * k, o.z * k) - up, o.z * k];
  };
  corners.forEach((_, c) => {
    const reach = brief ? 1 : c === 3 || c === 0 ? 3 : 2;
    const cut = (i: number): Triple[] => {
      const end = Math.abs(i) === reach;
      const [a, b] = end ? [0.912, 0.95] : [0.888, 1.004];
      return [
        on(c * STEPS + i, a, 0.018),
        on(c * STEPS + i, a, 0.031),
        on(c * STEPS + i, b, 0.028),
        on(c * STEPS + i, b, 0.004),
      ];
    };
    p.add(loft(Array.from({ length: reach * 2 + 1 }, (_, i) => cut(i - reach))), DARK_STEEL);
    for (const i of [-1.0, 1.0])
      nail(p, rivet(0.011), BRIGHT, {
        at: on(c * STEPS + i, 0.94, 0.032),
        scale: [1, 0.7, 1],
        line: false,
      });
    nail(p, rivet(0.011), BRIGHT, {
      at: on(c * STEPS + Math.floor(STEPS / 2) + (c === 5 || c === 2 ? -2 : 1), 0.925, 0.024),
      scale: [1, 0.7, 1],
      line: false,
    });
  });
  // Cuts that went through the paint: the leather beneath shows, one lip stands up.
  for (const [x, z, x2, z2] of [
    [-0.2, 0.24, -0.105, 0.13],
    [0.205, 0.06, 0.15, -0.045],
    [-0.13, -0.2, -0.075, -0.27],
  ] as const)
    for (const [side, paint, up] of [
      [0, DARK_LEATHER, 0.0135],
      [1, "#efe6d0", 0.0165],
    ] as const) {
      const line = Array.from({ length: 6 }, (_, i) => {
        const t = i / 5;
        const wide = 0.0062 * Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, t))) + 0.0004;
        return [between(x, x2, t) + side * 0.0075, between(z, z2, t), wide] as const;
      });
      nail(
        p,
        loft(
          line.map(([a, b, wide]): Triple[] => [
            [a - wide, face(a - wide, b) - 0.01, b],
            [a, face(a, b) - up, b],
            [a + wide, face(a + wide, b) - 0.01, b],
          ]),
        ),
        paint,
        { line: false },
      );
    }
  oakLeaf(p, face);
  arm(p, bow, ahead);
}

/** The oak leaf of his house, raised: every lobe has its own vein, and four pins hold it. */
function oakLeaf(p: PropBuilder, face: (x: number, z: number) => number): void {
  const long = 0.27 * 1.62;
  const z = (t: number): number => 0.27 - t * long;
  const lobes = (t: number): number =>
    0.004 +
    0.152 *
      Math.sin(Math.PI * Math.min(1, t ** 0.8)) ** 0.55 *
      (0.4 + 0.6 * Math.abs(Math.sin(t * 3.5 * Math.PI + 0.6)) ** 0.6);
  const steps = brief ? 12 : 42;
  const rows = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  // Each half slopes from the middle to a rounded edge, so that the lobes catch the light one by one.
  p.add(
    loft(
      rows.map((t): Triple[] => {
        const w = lobes(t);
        const wave = 0.005 * Math.abs(Math.sin(t * 3.5 * Math.PI + 0.6));
        return [
          [-w, face(w, z(t)) - 0.013, z(t)],
          [-w * 0.86, face(w * 0.86, z(t)) - 0.026, z(t)],
          [-w * 0.45, face(w * 0.45, z(t)) - 0.027 - wave, z(t)],
          [0, face(0, z(t)) - 0.026, z(t)],
          [w * 0.45, face(w * 0.45, z(t)) - 0.027 - wave, z(t)],
          [w * 0.86, face(w * 0.86, z(t)) - 0.026, z(t)],
          [w, face(w, z(t)) - 0.013, z(t)],
          [0, face(0, z(t)) - 0.01, z(t)],
        ];
      }),
      true,
    ),
    GOLD,
  );
  const vein = (points: ReadonlyArray<readonly [x: number, t: number, wide: number]>): void => {
    p.add(
      loft(
        points.map(([x, t, wide]): Triple[] => [
          [x - wide, face(x, z(t)) - 0.024, z(t)],
          [x, face(x, z(t)) - 0.0375, z(t)],
          [x + wide, face(x, z(t)) - 0.024, z(t)],
        ]),
      ),
      DARK_GOLD,
      { line: false },
    );
  };
  vein(
    [0.06, 0.3, 0.6, 0.95, 1.12, 1.24].map(
      (t) => [0.004 * Math.sin(t * 5), t, 0.003 + 0.0062 * t] as const,
    ),
  );
  for (const side of [-1, 1])
    for (const [t, out] of [
      [0.33, 0.085],
      [0.58, 0.1],
      [0.82, 0.07],
    ] as const)
      vein(
        (brief ? [0, 1] : [0, 0.35, 0.7, 1]).map(
          (k) => [side * out * k, t - 0.13 * k ** 1.2, 0.0052 * (1 - k * 0.8)] as const,
        ),
      );
  for (const [x, t] of [
    [0, 0.12],
    [0.075, 0.47],
    [-0.075, 0.47],
    [0, 1.2],
  ] as const)
    nail(p, rivet(0.0085), GOLD, {
      at: [x, face(x, z(t)) - 0.036, z(t)],
      scale: [1, 0.7, 1],
      line: false,
    });
}

/** Behind a shield: two iron bands, on each a loop of leather, a wide one for the forearm and a narrow one for the hand. */
function arm(p: PropBuilder, bow: (x: number) => number, ahead: number): void {
  for (const [z, half, wide] of [
    [0.2, 0.1, 0.09],
    [-0.04, 0.062, 0.045],
  ] as const) {
    p.add(
      bend(box(0.46, 0.012, 0.05), (v) => void (v.y += bow(v.x))),
      DARK_STEEL,
      { at: [0, 0.024, z] },
    );
    for (const x of [-0.205, 0.205])
      nail(p, put(rivet(0.011), { scale: [1, 0.7, 1] }), BRIGHT, {
        at: [x, bow(x) + 0.032, z],
        line: false,
      });
    const strap = [-1, -0.75, -0.35, 0.35, 0.75, 1].map((t): Triple[] => {
      const y = 0.036 - ahead + 0.062 * Math.min(1, (1 - Math.abs(t)) * 1.9);
      return [
        [half * t, y, z - wide / 2],
        [half * t, y, z + wide / 2],
        [half * t, y + 0.01, z + wide / 2],
        [half * t, y + 0.01, z - wide / 2],
      ];
    });
    p.add(loft(strap), LEATHER);
    for (const m of [-1, 1])
      nail(p, rivet(0.012), BRIGHT, { at: [m * half * 0.93, 0.052 - ahead, z], line: false });
  }
}

export const warHammer = inTwo(hammer);
export const knightSword = inTwo(sword);
export const knightSheath = (p: PropBuilder): void => inTwo(sheath)(p, "");
export const leafShield = (p: PropBuilder): void => inTwo(shield)(p, "");
