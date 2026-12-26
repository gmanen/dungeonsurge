/**
 * Two arms with a story: the sword of somebody who looked after it, and the
 * maul that killed them. The grip is at the origin, both point along z.
 */
import type { PropBuilder } from "../rig.ts";
import { ball, loft, lumps, ring, tube, type Triple } from "../shapes.ts";
import {
  BRIGHT,
  DARK_GOLD,
  DARK_LEATHER,
  DARK_STEEL,
  DARK_WOOD,
  GOLD,
  GRAVE_IRON,
  LEATHER,
  RUST,
  STEEL,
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

/** The blade starts here and is this long; the sheath is made round it. */
const [ROOT, LONG] = [0.09, 0.84];
/** The wool of a cloak, wound round the grip and tied at the pommel. */
const WOOL = ["#6f8ba0", "#5d778b"] as const;
/** One bead for each of the four who went down together. */
const BEADS = ["#c9a04a", "#6f8f4e", "#d8cdb6", "#4f8fa0"] as const;

/** Half as wide and as thick as this: narrow at the guard, full further out, then a long point. */
const BLADE = [
  [ROOT, 0.034, 0.012],
  [0.15, 0.0345, 0.012],
  [0.3, 0.037, 0.0115],
  [0.5, 0.0405, 0.0105],
  [0.6, 0.0415, 0.01],
  [0.7, 0.039, 0.009],
  [0.8, 0.0305, 0.0075],
  [0.88, 0.0165, 0.005],
  [ROOT + LONG, 0.0015, 0.0015],
] as const;

/** One end of the ribbon: thin wool that sways aside, turns its edge once, and has frayed. */
function ribbonEnd(p: PropBuilder, side: 1 | -1, long: number): void {
  const steps = brief ? 4 : 10;
  const at = (t: number): [number, number, number, number] => [
    side * (0.002 + 0.03 * t ** 1.4 + 0.009 * Math.sin(t * 5.2 + side)),
    0.011 * Math.sin(t * 4.4 + side * 0.9) * t,
    -0.146 - long * t,
    // Gathered in the ring; narrow where it is seen from its edge.
    0.0085 *
      Math.min(1, 0.35 + t * 2.4) *
      (0.72 + 0.28 * Math.cos(t * 6.4 + side)) *
      (1 - 0.22 * t),
  ];
  p.add(
    strip(
      Array.from({ length: steps + 1 }, (_, i) => at(i / steps)),
      0.0007,
    ),
    WOOL[0],
    {
      line: false,
    },
  );
  // Threads of unlike length where it was torn off, not cut.
  const [x, y, z, wide] = at(1);
  for (const [i, more] of (brief ? [0.012] : [0.007, 0.015, 0.01, 0.017, 0.006]).entries()) {
    const across = brief ? 0 : (i / 2 - 1) * wide * 0.78;
    const [thread, off] = [brief ? wide * 0.8 : wide * 0.25, side * 0.002];
    p.add(
      strip(
        [
          [x + across, y, z + 0.002, thread],
          [x + across * 0.98 + off * 0.4, y + off * 0.5, z - more * 0.55, thread * 0.7],
          [x + across * 0.9 + off, y + off, z - more, 0.0005],
        ],
        0.0006,
      ),
      WOOL[i % 2 ? 1 : 0],
      { line: false },
    );
  }
}

/** A sword of no great price, ground and oiled every evening. */
function keptSword(p: PropBuilder): void {
  // Honed so often that only two shallow places are left where it met something.
  ground(p, BLADE, {
    groove: 0.5,
    nicks: [
      [0.42, 1, 0.003, 0.03],
      [0.66, -1, 0.0035, 0.034],
    ],
  });
  // The guard: two arms that sweep towards the point and end in a small leaf.
  p.add(
    dented(
      forged(
        [
          [-0.128, 0.004, 0.005, 0.002],
          [-0.112, 0.017, 0.013, 0.006],
          [-0.094, 0.0125, 0.0115, 0.005],
          [-0.084, 0.0085, 0.01, 0.004],
          [-0.034, 0.013, 0.0145, 0.005],
          [-0.022, 0.02, 0.0215, 0.008],
          [0.022, 0.02, 0.0215, 0.008],
          [0.034, 0.013, 0.0145, 0.005],
          [0.084, 0.0085, 0.01, 0.004],
          [0.094, 0.0125, 0.0115, 0.005],
          [0.112, 0.017, 0.013, 0.006],
          [0.128, 0.004, 0.005, 0.002],
        ],
        81,
        { fine: 0.016 },
      ),
      (v) => void (v.x -= 0.042 * (v.z / 0.128) ** 2),
    ),
    STEEL,
    { at: [0, 0, 0.076], turn: [0, Math.PI / 2, 0] },
  );
  // A tongue of brass over the root of the blade, on both faces.
  for (const m of [-1, 1]) {
    const plate = (k: number, up: number): Triple[] => [
      [-0.021 * k, up * m, 0.08],
      [-0.0165 * k, up * m, 0.112],
      [0, up * m, 0.08 + 0.066 * k],
      [0.0165 * k, up * m, 0.112],
      [0.021 * k, up * m, 0.08],
      [0, up * m, 0.076],
    ];
    p.add(loft([plate(1, 0.004), plate(1, 0.014), plate(0.7, 0.0175)]), GOLD);
    nail(p, rivet(0.0055), DARK_GOLD, { at: [0, 0.0175 * m, 0.098], line: false });
  }
  shaft(p, -0.09, 0.062, 0.0145, { crook: 0 });
  const turns = brief ? 1 : 7;
  const wide = 0.128 / turns;
  for (let i = 0; i < turns; i++) {
    const r = 0.0175 + 0.003 * Math.sin((Math.PI * (i + 0.5)) / turns);
    p.add(tube(r, r + (brief ? 0 : 0.0035), wide * 1.12, brief ? 8 : 12), WOOL[i % 2] as string, {
      at: [0, 0, -0.074 + (i + 0.5) * wide],
      turn: [Math.PI / 2 + (brief ? 0 : 0.2), 0, 0],
      grain: "hide",
    });
  }
  // The pommel: a flattened nut, drawn in at its neck.
  p.add(
    forged(
      [
        [-0.142, 0.008, 0.007, 0.003],
        [-0.135, 0.019, 0.013, 0.008],
        [-0.119, 0.026, 0.0165, 0.012],
        [-0.102, 0.021, 0.0145, 0.009],
        [-0.089, 0.0135, 0.013, 0.006],
        [-0.08, 0.0195, 0.018, 0.008],
      ],
      82,
      { fine: 0.02 },
    ),
    GOLD,
  );
  // A ribbon through a ring in it, two ends of unlike length, and four beads on a cord.
  nail(p, ring(0.0085, 0.0028, 9), DARK_GOLD, { at: [0, 0, -0.148], turn: [0, Math.PI / 2, 0] });
  ribbonEnd(p, -1, 0.15);
  ribbonEnd(p, 1, 0.105);
  p.add(tube(0.0022, 0.0022, 0.078, 5), DARK_LEATHER, {
    at: [0, 0.008, -0.186],
    turn: FORWARD,
    line: false,
  });
  if (!brief)
    BEADS.forEach((colour, i) =>
      p.add(ball(0.0072, 8), colour, {
        at: [0, 0.008, -0.17 - i * 0.0135],
        scale: [1, 1, 0.8],
      }),
    );
}

/** Its sheath: plain leather, waxed, with a steel mouth and foot. */
function keptSheath(p: PropBuilder): void {
  const cut = (z: number, k: number, more = 0): Triple[] => {
    const [x, y] = [0.0505 * k + more, 0.0215 * k + more];
    return [
      [-x, 0, z],
      [-x * 0.56, y, z],
      [x * 0.56, y, z],
      [x, 0, z],
      [x * 0.56, -y, z],
      [-x * 0.56, -y, z],
    ];
  };
  const at = (t: number): number => ROOT + LONG * t;
  const body = brief ? [0.05, 0.5, 0.92] : [0.05, 0.2, 0.36, 0.5, 0.64, 0.78, 0.92];
  p.add(loft(body.map((t) => cut(at(t), between(1, 0.76, t ** 2)))), LEATHER);
  p.add(loft([cut(at(0.036), 1.01, 0.003), cut(at(0.1), 1, 0.004)]), STEEL);
  p.add(
    loft([
      cut(at(0.87), 0.83, 0.003),
      cut(at(0.885), 0.82, 0.005),
      cut(at(0.99), 0.66, 0.003),
      cut(at(1.05), 0.16),
    ]),
    STEEL,
  );
  // The frog that holds it at the belt.
  p.add(loft([cut(at(0.15), 1, 0.006), cut(at(0.32), 0.99, 0.006)]), DARK_LEATHER);
  for (const t of [0.18, 0.29])
    for (const m of [-1, 1])
      nail(p, rivet(0.0065), GOLD, { at: [0.018, 0.0275 * m, at(t)], line: false });
}

const STONE = "#8f867a";
const BLACK_IRON = "#3b3a3d";

/** Half of the maul's head across, and how far along the shaft its middle is. */
const HALF = 0.3;
const HEAD = 0.86;

/**
 * A maul nobody else would lift: the foot of a broken pillar on a beam, with
 * an iron sole on the end that strikes, two bands and a chain that hold it.
 */
function maul(p: PropBuilder): void {
  const across = { at: [0, 0, HEAD], turn: [0, Math.PI / 2, 0] } as const;
  shaft(p, -0.3, HEAD + 0.19, 0.029, {
    crook: 0.008,
    knots: [0.28, 0.56],
    salt: 9,
    paint: DARK_WOOD,
  });
  // Where the hands go: hide for the right one, cord for the left.
  grip(p, -0.05, 0.12, 0.029, 0.002);
  bound(p, -0.22, -0.09, 0.0295, LEATHER);
  bound(p, 0.42, 0.52, 0.0295);
  p.add(
    forged(
      [
        [-0.338, 0.02, 0.02, 0.008],
        [-0.32, 0.043, 0.041, 0.017],
        [-0.28, 0.041, 0.043, 0.016],
        [-0.262, 0.034, 0.034, 0.013],
      ],
      91,
      { fine: 0.03 },
    ),
    BLACK_IRON,
  );

  // The stone, from the broken end to the sole. Its mouldings were cut by a better hand.
  p.add(
    dented(
      forged(
        [
          [-HALF, 0.105, 0.1, 0.045],
          [-HALF + 0.035, 0.135, 0.128, 0.04],
          [-0.17, 0.138, 0.13, 0.03],
          [-0.075, 0.136, 0.13, 0.028],
          [0.075, 0.138, 0.13, 0.028],
          [0.085, 0.158, 0.15, 0.034],
          [0.125, 0.162, 0.154, 0.036],
          [0.137, 0.144, 0.136, 0.03],
          [0.155, 0.144, 0.136, 0.03],
          [0.165, 0.172, 0.164, 0.03],
          [0.235, 0.174, 0.166, 0.03],
        ],
        92,
        {
          chips: [
            [-0.19, 1, 0.06, 0.05],
            [0.02, 3, 0.05, 0.035],
            [0.11, 0, 0.03, 0.04],
            [0.19, 2, 0.04, 0.045],
          ],
          fine: 0.03,
        },
      ),
      // Broken off, not cut off: the far end is uneven.
      (v) => {
        const end = Math.max(0, (-v.z - 0.2) / 0.1);
        v.z += end * 0.07 * (0.5 + lumps(v.x * 14, v.y * 14, 2, 5));
      },
    ),
    STONE,
    { ...across, grain: "beaten" },
  );
  // The sole: a thick plate, its edges beaten over the stone.
  p.add(
    forged(
      [
        [0.226, 0.182, 0.174, 0.034],
        [0.24, 0.19, 0.182, 0.036],
        [0.288, 0.19, 0.182, 0.04],
        [0.303, 0.17, 0.162, 0.04],
        [0.309, 0.1, 0.096, 0.03],
      ],
      93,
      {
        chips: [
          [0.29, 1, 0.03, 0.05],
          [0.28, 2, 0.03, 0.035],
        ],
        fine: 0.02,
      },
    ),
    DARK_STEEL,
    across,
  );
  for (const y of [-0.105, 0.105])
    for (const z of [-0.11, 0.11])
      nail(p, rivet(0.017), GRAVE_IRON, {
        at: [0.302, y, HEAD + z],
        turn: [0, 0, -Math.PI / 2],
      });

  // Two bands round stone and beam, one of them slipped a little.
  for (const [at, wide, lean] of [
    [-0.118, 0.024, 0.05],
    [0.045, 0.021, -0.03],
  ] as const)
    p.add(
      forged(
        [
          [-wide, 0.147, 0.139, 0.034],
          [-wide * 0.7, 0.152, 0.144, 0.036],
          [wide * 0.7, 0.152, 0.144, 0.036],
          [wide, 0.147, 0.139, 0.034],
        ],
        94,
        { fine: 0.02 },
      ),
      RUST,
      { at: [at, 0, HEAD], turn: [lean, Math.PI / 2, 0] },
    );
  // Straps from the bands down both faces of the shaft, with a collar that ends them.
  for (const m of [-1, 1]) {
    p.add(
      strip(
        [
          [-0.035, 0.148 * m, HEAD - 0.02, 0.022],
          [-0.03, 0.142 * m, HEAD - 0.13, 0.022],
          [-0.018, 0.075 * m, HEAD - 0.19, 0.02],
          [0, 0.036 * m, HEAD - 0.25, 0.018],
          [0, 0.034 * m, HEAD - 0.34, 0.016],
        ],
        0.006,
      ),
      BLACK_IRON,
    );
    nail(p, rivet(0.01), STEEL, { at: [0, 0.04 * m, HEAD - 0.27], line: false });
  }
  p.add(
    forged(
      [
        [HEAD - 0.36, 0.037, 0.037, 0.014],
        [HEAD - 0.352, 0.042, 0.042, 0.016],
        [HEAD - 0.318, 0.042, 0.042, 0.016],
        [HEAD - 0.31, 0.037, 0.037, 0.014],
      ],
      95,
    ),
    BLACK_IRON,
  );
  // The wedges that keep the head on, driven into the end of the beam.
  p.add(
    forged(
      [
        [HEAD + 0.17, 0.034, 0.009, 0.003],
        [HEAD + 0.215, 0.038, 0.013, 0.004],
      ],
      96,
    ),
    BRIGHT,
  );
}

export const longKeptSword = inTwo(keptSword);
export const longKeptSheath = (p: PropBuilder): void => inTwo(keptSheath)(p, "");
export const pillarMaul = inTwo(maul);
