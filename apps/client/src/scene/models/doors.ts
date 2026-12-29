/**
 * What stands in a way through a wall (props.json: doors, and the wall nobody has noticed yet). Each stands in the
 * line of its wall, the room towards +z, and fills an opening one hex wide. The doors for a craft share one arch and
 * one leaf of planks; what holds them shut is of that craft.
 */
import { MathUtils, type BufferGeometry } from "three";
import {
  ball,
  box,
  bend,
  cone,
  gem,
  lumps,
  put,
  ring,
  scatter,
  sculpt,
  tube,
  type Triple,
} from "../shapes.ts";
import { archIn, FACE, HALF } from "./arch.ts";
import { boardColor } from "./carpentry.ts";
import { hanging, rope } from "./craft.ts";
import {
  board,
  chunk,
  DARK_OAK,
  DARK_STONE,
  IRON,
  LIGHT_IRON,
  sheet,
  stain,
  stones,
  WARM_STONE,
  type Matter,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

/** Where the arch of a doorway springs from: it has room under the lowest walls. */
const SPRING = 1.45;
/** How far back in the arch a door hangs. */
const HANGS = FACE - 0.3;
/** How far it swings, into the passage. */
const SWUNG = 1.83;

/** How high the opening is, so far from its middle. */
const highAt = (x: number): number =>
  SPRING + Math.sqrt(Math.max(0, HALF * HALF - Math.min(HALF, Math.abs(x)) ** 2));

/** Adds a part of a door's leaf, given as it lies when shut: x from the middle, z out of the leaf. */
type OnLeaf = (matter: Matter, part: BufferGeometry, color: string) => void;

/** A leaf of planks with a round top, and `more` on it. */
function leaf(
  b: SceneryBuilder,
  open: boolean,
  { boards, more }: { boards: (i: number) => string; more: (on: OnLeaf) => void },
): void {
  const on: OnLeaf = (matter, part, color) =>
    void b.add(matter, put(part, { at: [HALF, 0, 0] }), color, {
      at: [-HALF, 0, HANGS],
      turn: [0, open ? SWUNG : 0, 0],
    });
  const n = 6;
  const wide = (HALF * 2) / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * wide - HALF;
    // Cut to the arch at its lower side.
    const top = highAt(Math.abs(x) + wide * 0.3) + 0.02;
    const plank = board(wide - 0.014, top - 0.03, 0.075, 850 + i);
    const mapped = plank.userData.mapped;
    put(plank, { at: [x, top / 2 + 0.015, 0] });
    plank.userData.mapped = mapped;
    on("wood", plank, boards(i));
  }
  more(on);
}

/** A band of iron across a leaf, with nails. */
function strap(
  on: OnLeaf,
  y: number,
  high: number,
  color: string,
  nails: string,
  big = 0.026,
): void {
  on("iron", put(box(HALF * 2 - 0.1, high, 0.03), { at: [0, y, 0.05] }), color);
  for (let i = 0; i < 6; i++)
    on(
      "iron",
      put(ball(big, 8), { at: [((i + 0.5) / 6 - 0.5) * (HALF * 2 - 0.12), y, 0.068] }),
      nails,
    );
}

const doorway = (open: boolean, build: (b: SceneryBuilder, open: boolean) => void): PropModel => ({
  flat: true,
  build: (b) => build(b, open),
  doorway(b, high) {
    archIn(b, high, SPRING);
    // A worn step.
    b.add("stone", box(HALF * 2, 0.07, 0.36), WARM_STONE, { at: [0, 0.02, FACE - 0.1] });
    build(b, open);
  },
});

const RUST = "#8a4e2c";

/** For the blacksmith: plates as thick as a thumb, and bolts that have rusted solid. */
function ironBound(b: SceneryBuilder, open: boolean): void {
  leaf(b, open, {
    boards: () => DARK_OAK,
    more(on) {
      for (const [i, y] of [0.34, 0.94, 1.54].entries()) {
        on(
          "iron",
          put(box(HALF * 2 - 0.08, 0.4, 0.045), { at: [0, y, 0.055] }),
          i % 2 ? IRON : LIGHT_IRON,
        );
        for (let k = 0; k < 10; k++)
          on(
            "iron",
            put(ball(0.034, 8), {
              at: [((k % 5) / 4 - 0.5) * 1.34, y + (k < 5 ? 0.14 : -0.14), 0.08],
            }),
            scatter(k, i, 861) < 0.5 ? RUST : "#a3623a",
          );
      }
      if (open) return;
      // The two great bolts, run into the stone.
      for (const y of [0.64, 1.24]) {
        on(
          "iron",
          put(tube(0.055, 0.055, 1.5, 10), { turn: [0, 0, Math.PI / 2], at: [0.1, y, 0.13] }),
          RUST,
        );
        for (const x of [-0.42, 0.1, 0.62])
          on("iron", put(box(0.1, 0.19, 0.16), { at: [x, y, 0.12] }), IRON);
      }
    },
  });
  for (let i = 0; i < 5; i++)
    stain(
      b,
      [(scatter(i, 862) - 0.5) * 1.1, 0.062 + i * 0.001, FACE - 0.02],
      [0.24, 0, 0],
      [0, 0, 0.1],
      RUST,
    );
  if (!open) return;
  // Knocked out, they lie where they fell.
  for (const [x, z, turn] of [
    [0.3, FACE + 0.35, 0.5],
    [-0.12, FACE + 0.62, -0.3],
  ] as const)
    b.add("iron", tube(0.05, 0.05, 0.7, 10), RUST, {
      at: [x, 0.05, z],
      turn: [0, turn, Math.PI / 2],
    });
}

/** For the alchemist: a crust has grown over it, thickest round the edges. */
function crusted(b: SceneryBuilder, open: boolean): void {
  const CRUST = ["#a9b48c", "#8fa37a", "#c2c79c", "#7d9070"] as const;
  leaf(b, open, {
    boards: (i) => (i % 2 ? "#5e4a38" : "#6b5540"),
    more(on) {
      for (const y of [0.4, 1.3]) strap(on, y, 0.1, IRON, LIGHT_IRON);
      const n = open ? 9 : 64;
      for (let i = 0; i < n; i++) {
        const x = (scatter(i, 871) - 0.5) * 2;
        const y = scatter(i, 872);
        const edge = Math.max(Math.abs(x), Math.abs(y - 0.5) * 2);
        const size = 0.09 + scatter(i, 873) * 0.1 + edge * 0.07;
        on(
          "plain",
          put(
            sculpt(ball(1, 12), (v) => {
              const k = 0.8 + lumps(v.x * 2.4 + i, v.y * 2.4, v.z * 2.4) * 0.45;
              v.multiplyScalar(k);
              return 0.55 + k * 0.4;
            }),
            {
              at: [x * (HALF - 0.08), 0.1 + y * (highAt(x * HALF) - 0.15), 0.045],
              scale: [size, size * 0.9, size * 0.42],
            },
          ),
          CRUST[i % 4]!,
        );
      }
    },
  });
  stain(b, [0, 0.063, FACE], [0.85, 0, 0], [0, 0, 0.3], "#7f8a5c");
  if (!open) return;
  // What has come off lies there as foam.
  for (let i = 0; i < 26; i++) {
    const r = 0.03 + scatter(i, 874) * 0.055;
    b.add("plain", ball(r, 9), i % 3 ? "#d5d9b6" : "#b9c295", {
      at: [(scatter(i, 875) - 0.5) * 1.2, r * 0.5, FACE + 0.12 + scatter(i, 876) * 0.4],
      scale: [1, 0.7, 1],
    });
  }
}

/** For the tailor: a curtain as heavy as a door, laced shut. */
function curtain(b: SceneryBuilder, open: boolean): void {
  const RED = "#8a3440";
  b.add("iron", put(tube(0.035, 0.035, HALF * 2, 10), { turn: [0, 0, Math.PI / 2] }), LIGHT_IRON, {
    at: [0, SPRING + 0.42, HANGS],
  });
  const long = SPRING + 0.38;
  for (const side of [-1, 1]) {
    const wide = open ? 0.36 : HALF + 0.02;
    for (const cloth of hanging(wide, long, (v, x, down) => {
      const folds = open ? 60 : 26;
      const f = Math.sin(x * folds + side) * 0.6 + Math.sin(x * folds * 0.43 + 2) * 0.4;
      // Tied back, it is drawn in at the waist.
      const waist = open ? 1 - 0.55 * Math.exp(-(((down - 1.0) / 0.3) ** 2)) : 1;
      v.set(x * waist, SPRING + 0.4 - down, f * (open ? 0.075 : 0.045));
      return 0.66 + f * 0.34;
    }))
      b.add("cloth", cloth, RED, {
        at: [side * (open ? HALF - 0.17 : HALF / 2), 0, HANGS + (side > 0 ? 0.02 : 0)],
      });
    // A border in gold thread along the foot.
    if (!open)
      b.add("cloth", box(HALF - 0.04, 0.09, 0.02), "#c39a48", {
        at: [side * (HALF / 2), 0.14, HANGS + 0.075],
      });
  }
  const cord = "#d9c08a";
  if (open) {
    for (const side of [-1, 1])
      b.add("plain", put(ring(0.12, 0.024, 14), { turn: [Math.PI / 2, 0, 0] }), cord, {
        at: [side * (HALF - 0.17), SPRING - 0.6, HANGS],
      });
    b.add(
      "plain",
      rope(
        [
          [-0.4, 0.03, 0.95],
          [-0.1, 0.03, 1.2],
          [0.2, 0.03, 0.98],
          [0.42, 0.03, 1.22],
        ],
        0.022,
      ),
      cord,
    );
    return;
  }
  // Laced crosswise, a knot at every crossing.
  const rows = 6;
  const z = HANGS + 0.1;
  const at = (i: number): number => 0.3 + (i / rows) * (long - 0.55);
  for (let i = 0; i < rows; i++)
    for (const side of [-1, 1])
      b.add(
        "plain",
        rope(
          [
            [side * 0.46, at(i), z],
            [0, (at(i) + at(i + 1)) / 2, z + 0.035],
            [-side * 0.46, at(i + 1), z],
          ],
          0.019,
        ),
        cord,
      );
  for (let i = 0; i <= rows; i++)
    for (const x of i < rows ? [-0.46, 0, 0.46] : [-0.46, 0.46])
      b.add("plain", put(ball(0.055, 9), { scale: [1.15, 0.9, 0.8] }), x ? cord : "#f0dcae", {
        at: [x, x ? at(i) : (at(i) + at(i + 1)) / 2, z + 0.03],
        turn: [0, 0, scatter(i, x * 10, 881)],
      });
}

/** For the jeweler: a ring of small stones where the keyhole should be. */
function gemLock(b: SceneryBuilder, open: boolean): void {
  // Dull until all of them are turned right.
  const lit = [
    "#e8604c",
    "#f2c14e",
    "#7fd069",
    "#58c8d8",
    "#6f8cf0",
    "#c678e0",
    "#f08bb0",
    "#e8e2d0",
  ];
  const dull = [
    "#8a4038",
    "#94783a",
    "#527a48",
    "#3f7680",
    "#4a5a94",
    "#76508a",
    "#90586c",
    "#8f8a7e",
  ];
  leaf(b, open, {
    boards: (i) => (i % 2 ? "#4a5468" : "#546078"),
    more(on) {
      for (const y of [0.3, 1.72]) strap(on, y, 0.11, "#8f7a45", "#d9b45c");
      const y = 1.02;
      on(
        "iron",
        put(tube(0.46, 0.48, 0.05, 32), { turn: [Math.PI / 2, 0, 0], at: [0, y, 0.055] }),
        "#8f7a45",
      );
      on("iron", put(ring(0.46, 0.032, 36), { at: [0, y, 0.085] }), "#d9b45c");
      on("iron", put(ring(0.2, 0.024, 28), { at: [0, y, 0.085] }), "#d9b45c");
      on("iron", put(ball(0.075, 12), { at: [0, y, 0.09], scale: [1, 1, 0.6] }), "#d9b45c");
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const at: Triple = [Math.cos(a) * 0.33, y + Math.sin(a) * 0.33, 0.1];
        on(
          "glow",
          put(gem(0.068), { at, turn: [i, i * 2, 0], scale: [1, 1, 0.7] }),
          (open ? lit : dull)[i]!,
        );
        on("iron", put(ring(0.075, 0.012, 14), { at }), "#d9b45c");
      }
    },
  });
}

/** For the leatherworker: wet hide was stretched over it, sewn, and left to dry. */
function hideBound(b: SceneryBuilder, open: boolean): void {
  const HIDE = "#b07a4a";
  leaf(b, open, {
    boards: (i) => boardColor(i, 890),
    more(on) {
      for (const side of [-1, 1]) {
        // Cut along the seam, its halves curl away from it.
        const half = put(box(HALF - 0.05, highAt(0.5) - 0.12, 0.03), {
          at: [side * (HALF / 2 + (open ? 0.05 : 0)), highAt(0.5) / 2, 0.06],
        });
        on(
          "leather",
          bend(half, (v) => {
            const pull = Math.sin(v.y * 9 + side) * 0.012 + Math.sin(v.x * 14 + v.y * 5) * 0.01;
            v.z += pull + (open ? Math.max(0, 0.2 - Math.abs(v.x)) * 0.5 : 0);
          }),
          side < 0 ? HIDE : "#a06c40",
        );
        for (let i = 0; i < 9; i++)
          on(
            "iron",
            put(ball(0.026, 7), { at: [side * (HALF - 0.09), 0.16 + i * 0.175, 0.085] }),
            LIGHT_IRON,
          );
      }
      // The hide of the legs, folded over and nailed down.
      for (const [x, y, turn] of [
        [-0.5, 1.62, 0.7],
        [0.5, 1.62, -0.7],
        [-0.52, 0.22, -0.6],
        [0.52, 0.22, 0.6],
      ] as const)
        on(
          "leather",
          put(box(0.34, 0.13, 0.035), { at: [x, y, 0.09], turn: [0, 0, turn] }),
          "#8a5a35",
        );
      if (open) return;
      on(
        "leather",
        put(box(0.07, highAt(0) - 0.25, 0.03), { at: [0, highAt(0) / 2, 0.082] }),
        "#6e4428",
      );
      for (let i = 0; i < 13; i++)
        on(
          "plain",
          put(tube(0.013, 0.013, 0.26, 6), {
            at: [0, 0.2 + i * 0.145, 0.108],
            turn: [0, 0, Math.PI / 2 + (i % 2 ? 0.35 : -0.35)],
          }),
          "#e6d3a8",
        );
    },
  });
}

/** How a crack runs through courses of blocks: along a joint, down one, along the next. */
const CRACK: ReadonlyArray<readonly [number, number, number]> = [
  [0.34, 2.45, 0.012],
  [0.3, 2.12, 0.03],
  [0.02, 2.06, 0.034],
  [0.05, 1.72, 0.05],
  [-0.32, 1.66, 0.045],
  [-0.27, 1.3, 0.062],
  [0.1, 1.22, 0.066],
  [0.06, 0.84, 0.07],
  [-0.24, 0.78, 0.058],
  [-0.2, 0.42, 0.055],
  [0.12, 0.36, 0.05],
  [0.16, 0.04, 0.04],
];

/** The same wall, once somebody has noticed: cracks, stones that have come forward, dust at its foot. */
const CRACKED: PropModel = {
  walled: true,
  build: (b) => crack(b),
};
function crack(b: SceneryBuilder): void {
  const z = 0.865;
  const run = (
    corners: ReadonlyArray<readonly [number, number, number]>,
    color: string,
    out: number,
  ) => {
    // Stone breaks unevenly: the way from corner to corner wanders, now wider, now nearly shut.
    const points = corners.flatMap(([bx, by, bw], i): Array<readonly [number, number, number]> => {
      const from = corners[i - 1];
      if (!from) return [[bx, by, bw * 0.6]];
      const [ax, ay, aw] = from;
      return [0.3, 0.62, 1].map((t, n) => {
        const off = (salt: number) => (scatter(i * 3 + n, salt + corners.length) - 0.5) * 0.075;
        const wide = MathUtils.lerp(aw, bw, t) * (0.35 + 0.5 * scatter(i * 3 + n, 71));
        return [
          MathUtils.lerp(ax, bx, t) + off(61),
          MathUtils.lerp(ay, by, t) + off(67),
          Math.max(0.006, wide),
        ];
      });
    });
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, aw] = points[i - 1]!;
      const [bx, by, bw] = points[i]!;
      // Across the way it goes.
      const long = Math.hypot(bx - ax, by - ay);
      const [nx, ny] = [-(by - ay) / long, (bx - ax) / long];
      const p = (x: number, y: number, w: number): Triple => [x + nx * w, y + ny * w, z + out];
      const [a, c, d, e] = [p(ax, ay, aw), p(ax, ay, -aw), p(bx, by, -bw), p(bx, by, bw)];
      b.add("plain", sheet([a, c, d, a, d, e], [0, 0, 1]), color);
      // Its corners are not cut off.
      b.add("plain", put(ball(bw, 7), { scale: [1, 1, 0.05] }), color, { at: [bx, by, z + out] });
    }
  };
  run(CRACK, "#0b080a", 0);
  run(
    [
      [0.05, 1.72, 0.035],
      [0.4, 1.6, 0.03],
      [0.44, 1.32, 0.014],
    ],
    "#0b080a",
    0,
  );
  run(
    [
      [0.06, 0.84, 0.035],
      [0.42, 0.9, 0.026],
      [0.5, 0.62, 0.01],
    ],
    "#0b080a",
    0,
  );
  run(
    [
      [-0.27, 1.3, 0.03],
      [-0.58, 1.22, 0.022],
      [-0.62, 0.95, 0.008],
    ],
    "#0b080a",
    0,
  );
  // Blocks that have been pushed out.
  for (const [x, y, w, h, turn] of [
    [0.27, 1.42, 0.4, 0.26, 0.05],
    [-0.13, 1.03, 0.34, 0.27, -0.06],
    [0.36, 0.62, 0.36, 0.24, -0.04],
  ] as const)
    b.add("stone", box(w, h, 0.2), WARM_STONE, { at: [x, y, z - 0.05], turn: [0.05, turn, turn] });
  stones(b, 12, 0.5, 0.085, 895);
  for (let i = 0; i < 9; i++)
    b.add("stone", chunk(896 + i, 0.62, 1), i % 2 ? WARM_STONE : DARK_STONE, {
      at: [(scatter(i, 897) - 0.5) * 1.3, 0.04, 0.95 + scatter(i, 898) * 0.35],
      turn: [i, i * 2, 0],
      scale: 0.09 + scatter(i, 899) * 0.1,
    });
  stain(b, [0, 0.012, 1.05], [0.85, 0, 0], [0, 0, 0.36], "#b9a894");
}

/** The wall has fallen in: what is left of it stands on both sides, its stones lie on the floor. */
function broken(b: SceneryBuilder, high: number): void {
  const course = 0.36;
  for (const side of [-1, 1])
    for (let row = 0; row * course < high - 0.05; row++) {
      // The hole is widest at the height of the shoulders, and closes towards the top.
      const y = (row + 0.5) * course;
      const open = y > 2.15 ? 0.42 - (y - 2.15) * 0.9 : 0.74 - Math.abs(y - 1.1) * 0.12;
      const from = Math.max(-0.05, open + (scatter(row, side, 901) - 0.5) * 0.26);
      const wide = 1.12 - from;
      const deep = 0.42 + scatter(row, side, 902) * 0.12;
      b.add(
        "stone",
        box(wide, Math.min(course, high - row * course) - 0.016, deep),
        row % 3 ? WARM_STONE : "#a0968c",
        {
          at: [side * (from + wide / 2), y, FACE - 0.18 + scatter(row, side, 903) * 0.05],
          turn: [0, (scatter(row, side, 904) - 0.5) * 0.08, 0],
        },
      );
    }
  b.add("plain", box(2.2, 0.04, 0.8), "#0c090b", { at: [0, high - 0.03, FACE - 0.6] });
  for (const side of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const s = 0.18 + scatter(i, side, 905) * 0.24;
      b.add("stone", chunk(910 + i), i % 3 ? WARM_STONE : DARK_STONE, {
        at: [
          side * (0.6 + scatter(i, side, 906) * 0.36),
          s * 0.25,
          FACE - 0.75 + scatter(i, side, 907) * 1.3,
        ],
        turn: [scatter(i, 908) * 3, scatter(i, 909) * 6, 0],
        scale: s * 1.3,
      });
    }
  stones(b, 16, 0.9, 0.075, 920);
  stain(b, [0, 0.012, 0.5], [1, 0, 0], [0, 0, 0.8], "#b9a894");
}

/** A thin wedge of dust or a scrape on the floor before a wall. */
const FLOOR = 0.014;

/** Clues for sharp eyes, on a wall or before it, where nobody has noticed anything yet. */
const HAIRLINE: PropModel = {
  walled: true,
  build(b) {
    // One joint a little darker than the rest.
    b.add("plain", box(0.56, 0.024, 0.006), "#0f0b0c", {
      at: [-0.12, 1.2, 0.868],
      turn: [0, 0, 0.05],
    });
    b.add("plain", box(0.022, 0.36, 0.006), "#0f0b0c", {
      at: [0.13, 1.03, 0.868],
      turn: [0, 0, 0.06],
    });
  },
};
const SWEPT: PropModel = {
  walled: true,
  build(b) {
    // Dust lies in a bow, as far from the wall as the draught carries it.
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 2.2;
      stain(
        b,
        [Math.sin(a) * 0.72, FLOOR + i * 0.0006, 0.92 + Math.cos(a) * 0.42],
        [0.2, 0, 0],
        [0, 0, 0.09],
        "#cdbfab",
      );
    }
  },
};
const WORN: PropModel = {
  walled: true,
  build: (b) =>
    void b.add("stone", put(ball(1, 14), { scale: [0.17, 0.115, 0.03] }), "#cdc0b0", {
      at: [0.3, 1.12, 0.862],
    }),
};

/** Quarter circles in the floor, where the foot of the shelves goes. */
function scrapes(b: SceneryBuilder, color: string, deep: number): void {
  for (const r of [0.62, 1.0, 1.32])
    for (let i = 0; i < 9; i++) {
      const a = 0.12 + (i / 8) * 1.1;
      b.add("plain", box(r * 0.15, 0.004, deep), color, {
        at: [-0.7 + Math.cos(a) * r, FLOOR, 0.95 + Math.sin(a) * r * 0.62],
        turn: [0, -a + Math.PI / 2, 0],
      });
    }
}

/** Shelves let into the wall. `out`: how far they have come out of it already. */
function shelves(b: SceneryBuilder, out: number): void {
  b.worn("bookcase-0", {
    at: [0, 0, 0.94 + out * 0.5],
    turn: [0, -out, 0],
    scale: [0.92, 0.92, 0.6],
  });
}

/** Where the face of a wall is, for what is nailed to it. */
const AGAINST = 0.87;

/** The slab turns on its middle, as thick as an arm; shut, it stands out of the wall by a finger. */
const HAND_WORN: PropModel = {
  walled: true,
  build(b) {
    b.worn("turning-wall", { at: [0, 0, 0.73] });
    // All round the slab the joint is open: a thin shadow, or in a bent wall it looks like the frame of a crate.
    for (const x of [-0.765, 0.765])
      b.add("plain", box(0.018, 2.1, 0.006), "#2a201b", { at: [x, 1.05, 0.87] });
    b.add("plain", box(1.53, 0.018, 0.006), "#2a201b", { at: [0, 2.1, 0.87] });
    scrape(b);
  },
};
const scrape = (b: SceneryBuilder): void => {
  for (const s of [-1, 1])
    b.add("plain", box(0.5, 0.004, 0.02), "#4a4038", {
      at: [s * 0.46, FLOOR, 1.02],
      turn: [0, s * 0.35, 0],
    });
};

// --- doors with a puzzle to them ---------------------------------------------------------------------------------

/** A slab of stone with the four beasts on it. Open, it has sunk into the floor but for its rim. */
const beastsDoor = (b: SceneryBuilder, open: boolean): void =>
  void b.worn("beast-door", { at: [0, open ? -2.19 : 0, HANGS] });

/** A tongue of fire cut out of a plate. */
function flameShape(b: SceneryBuilder, [x, y, z]: Triple, size: number, color: string): void {
  for (const [dx, h, w, lean] of [
    [0, 1, 0.3, 0],
    [-0.2, 0.62, 0.2, 0.3],
    [0.2, 0.7, 0.2, -0.3],
  ] as const)
    b.add("iron", put(cone(w * size, h * size, 10), { scale: [1, 1, 0.22] }), color, {
      at: [x + dx * size, y + (h * size) / 2, z],
      turn: [0, 0, lean],
    });
}

function firesDoor(b: SceneryBuilder, open: boolean): void {
  // Raised, only its lower edge hangs in the arch.
  const face = (up: number) => {
    b.add("iron", box(HALF * 2 - 0.06, open ? 0.3 : SPRING + 0.35, 0.1), "#4d4648", {
      at: [0, up + (open ? 0.15 : (SPRING + 0.35) / 2), HANGS],
    });
    for (const y of open ? [0.06] : [0.12, 1.66])
      b.add("iron", box(HALF * 2 - 0.08, 0.12, 0.05), LIGHT_IRON, {
        at: [0, up + y, HANGS + 0.07],
      });
  };
  if (open) {
    face(SPRING + 0.32);
    for (const x of [-0.5, 0.5])
      b.add("iron", tube(0.02, 0.02, 0.5, 6), IRON, { at: [x, SPRING + 0.75, HANGS + 0.08] });
    return;
  }
  face(0);
  b.add("iron", put(ball(HALF - 0.05, 20), { scale: [1, 0.62, 0.06] }), "#4d4648", {
    at: [0, SPRING + 0.3, HANGS],
  });
  for (const [i, x] of [-0.51, -0.17, 0.17, 0.51].entries())
    flameShape(b, [x, 0.72 + (i % 2) * 0.02, HANGS + 0.075], 0.42, i % 2 ? "#d98a3c" : "#c9702e");
  // The chains behind it all.
  for (const x of [-0.68, 0.68])
    for (let i = 0; i < 9; i++)
      b.add(
        "iron",
        put(ring(0.05, 0.014, 10), { turn: [0, i % 2 ? Math.PI / 2 : 0.2, 0] }),
        LIGHT_IRON,
        {
          at: [x, 0.35 + i * 0.13, HANGS + 0.11],
        },
      );
}

function dialsDoor(b: SceneryBuilder, open: boolean): void {
  leaf(b, open, {
    boards: (i) => (i % 2 ? "#4c5a63" : "#55646d"),
    more(on) {
      for (const y of [0.14, 1.78]) strap(on, y, 0.1, "#7d6a42", "#cfae62");
      for (const [i, y] of [0.5, 0.97, 1.44].entries()) {
        on(
          "iron",
          put(tube(0.215, 0.225, 0.05, 28), { turn: [Math.PI / 2, 0, 0], at: [0, y, 0.06] }),
          "#8f7a45",
        );
        on("iron", put(ring(0.21, 0.018, 28), { at: [0, y, 0.09] }), "#d9b45c");
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + 0.3 + i;
          on(
            "iron",
            put(ball(0.03, 8), {
              at: [Math.cos(a) * 0.15, y + Math.sin(a) * 0.15, 0.09],
              scale: [1, 1, 0.5],
            }),
            "#f0dca4",
          );
        }
        // The hand that is turned.
        on(
          "iron",
          put(box(0.045, 0.25, 0.035), { turn: [0, 0, i * 1.9 + 0.4], at: [0, y, 0.105] }),
          IRON,
        );
        on("iron", put(ball(0.045, 10), { at: [0, y, 0.115] }), "#d9b45c");
      }
    },
  });
}

/** The beasts in the room: on blocks that sink under a hand, and wake. They look at whoever comes. */
const BEASTS = ["raven", "hound", "snake", "tortoise"] as const;
const beastOn = (kind: (typeof BEASTS)[number], awake: boolean): PropModel => ({
  angled: 0,
  // The light of its eyes falls on the floor before it, so that a phone shows it too.
  ...(awake && {
    flames: [{ at: [0, 0.95, 0.45], size: 0.5, covered: true, hue: "embers", reach: 2.6 }],
  }),
  build: (b) => void b.worn(`beast-${kind}${awake ? "-awake" : ""}`),
});

/** A bowl of oil on a foot, with the chain that runs from it into the floor. */
const fireBowl = (lit: boolean): PropModel => ({
  ...(lit && { flames: [{ at: [0, 0.9, 0], size: 0.62 }] }),
  angled: 0,
  build: (b) => void b.worn(`fire-bowl-chain${lit ? "-lit" : ""}`),
});

const CARVED: PropModel = {
  build(b) {
    b.add("stone", box(0.9, 0.16, 0.55), DARK_STONE, { at: [0, 0.08, 0] });
    b.add("stone", box(0.7, 1.05, 0.24), WARM_STONE, { at: [0, 0.66, 0], turn: [-0.08, 0, 0.02] });
    b.add(
      "plain",
      put(tube(0.25, 0.25, 0.012, 26), { turn: [Math.PI / 2 - 0.08, 0, 0] }),
      "#4a3f3a",
      {
        at: [0, 0.78, 0.118],
      },
    );
    b.add("iron", put(ring(0.25, 0.018, 26), { turn: [-0.08, 0, 0] }), "#d9b45c", {
      at: [0, 0.78, 0.128],
    });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      b.add("iron", put(ball(0.032, 8), { scale: [1, 1, 0.5] }), i === 1 ? "#ffe9a8" : "#a88d50", {
        at: [Math.cos(a) * 0.17, 0.78 + Math.sin(a) * 0.17, 0.13 - Math.sin(a) * 0.012],
      });
    }
    for (const y of [0.42, 0.34])
      b.add("plain", box(0.4 - (0.42 - y), 0.02, 0.01), "#4a3f3a", { at: [0, y, 0.15] });
  },
};

const MODELS: Readonly<Record<string, PropModel>> = {
  // --- ways nobody has noticed: next to nothing is to be seen of them ---
  "sound-wall": HAIRLINE,
  "dusty-wall": SWEPT,
  "even-wall": WORN,
  "old-shelves": {
    walled: true,
    build(b) {
      shelves(b, 0);
      scrapes(b, "#5a4e44", 0.012);
    },
  },
  // --- the same, noticed, and open ---
  "plastered-door": {
    walled: true,
    build: (b) => void b.worn("boarded-way", { at: [0, 0, AGAINST] }),
  },
  "plastered-door-open": doorway(
    true,
    (b) => void b.worn("boarded-way-broken", { at: [0, 0, FACE] }),
  ),
  "swinging-shelves": {
    walled: true,
    build(b) {
      shelves(b, 0.16);
      scrapes(b, "#cbbfae", 0.03);
    },
  },
  "swinging-shelves-open": doorway(true, (b) => {
    b.worn("bookcase-0", {
      at: [-HALF - 0.05, 0, FACE + 0.72],
      turn: [0, -1.45, 0],
      scale: [0.92, 0.92, 0.6],
    });
    scrapes(b, "#cbbfae", 0.03);
  }),
  "turning-wall": HAND_WORN,
  "turned-wall": doorway(
    true,
    (b) => void b.worn("turning-wall", { at: [0, 0, HANGS], turn: [0, 1.36, 0] }),
  ),
  // --- doors with a puzzle to them, and what belongs to it ---
  "beasts-door": doorway(false, beastsDoor),
  "beasts-door-open": doorway(true, beastsDoor),
  "fires-door": doorway(false, firesDoor),
  "fires-door-open": doorway(true, firesDoor),
  "dials-door": doorway(false, dialsDoor),
  "dials-door-open": doorway(true, dialsDoor),
  ...Object.fromEntries(
    BEASTS.flatMap((kind) => [
      [`stone-${kind}`, beastOn(kind, false)],
      [`stone-${kind}-awake`, beastOn(kind, true)],
    ]),
  ),
  "cold-bowl": fireBowl(false),
  "burning-bowl": fireBowl(true),
  "carved-sign": CARVED,
  "cracked-wall": CRACKED,
  "broken-through": { flat: true, build: (b) => broken(b, 3), doorway: broken },
  "iron-bound-door": doorway(false, ironBound),
  "iron-bound-door-open": doorway(true, ironBound),
  "crusted-door": doorway(false, crusted),
  "crusted-door-open": doorway(true, crusted),
  "knotted-curtain": doorway(false, curtain),
  "knotted-curtain-open": doorway(true, curtain),
  "gem-lock-door": doorway(false, gemLock),
  "gem-lock-door-open": doorway(true, gemLock),
  "hide-bound-door": doorway(false, hideBound),
  "hide-bound-door-open": doorway(true, hideBound),
};

/** What is only seen on the face of a wall stands in the way through it like a door does. */
export const DOORS: Readonly<Record<string, PropModel>> = Object.fromEntries(
  Object.entries(MODELS).map(([id, model]) => [
    id,
    model.walled ? { ...model, doorway: (b: SceneryBuilder) => model.build(b, 0) } : model,
  ]),
);
