/**
 * What time did to the place: cracks and holes in the slabs, fallen blocks,
 * moss, roots and cobwebs. Pure decoration the client scatters by itself.
 * Things on the floor lie around the origin; things on a wall have its
 * surface at z = 0 and the room towards +z.
 */
import { ball, box, limb, put, rock, scatter, type Triple } from "../shapes.ts";
import {
  BONE,
  DARK_OAK,
  IRON,
  PALE,
  PALE_WOOD,
  STONE,
  bone,
  sheet,
  skull,
  stones,
  web,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const GAP = "#2a1a17";
const EDGE = "#a58c7c";
const DIRT = "#4a3830";
const MOSSES = ["#5f6d3e", "#73804a", "#4f5f42"] as const;

/** Lays a flat drawing on the floor (y up) or on a wall's face (z towards the room). */
type Lay = (x: number, y: number, lift: number) => Triple;
const onFloor: Lay = (x, y, lift) => [x, lift, -y];
const onWall: Lay = (x, y, lift) => [x, y, lift];
const facing = (lay: Lay): Triple => (lay === onFloor ? [0, 1, 0] : [0, 0, 1]);

/** A crack that wanders, thins out and forks; one lip of it catches the light. */
function crack(
  b: SceneryBuilder,
  lay: Lay,
  salt: number,
  at: readonly [number, number],
  heading: number,
  length: number,
  width: number,
  forks = 2,
): void {
  const steps = Math.max(3, Math.round(length / 0.13));
  const line: Array<[number, number, number]> = [];
  let [x, y] = at;
  let a = heading;
  for (let i = 0; i <= steps; i++) {
    line.push([x, y, a]);
    a = heading + (scatter(i, salt, 301) - 0.5) * 1.9;
    const l = (length / steps) * (0.6 + scatter(i, salt, 302) * 0.8);
    x += Math.cos(a) * l;
    y += Math.sin(a) * l;
  }
  const strip = (w: number, dx: number, dy: number, lift: number, color: string) => {
    const points: Triple[] = [];
    const side = (i: number, s: number): Triple => {
      const [px, py, pa] = line[i] as [number, number, number];
      const half = (w * (1 - i / steps) * (0.6 + scatter(i, salt, 303) * 0.8)) / 2 + 0.003;
      return lay(px - Math.sin(pa) * half * s + dx, py + Math.cos(pa) * half * s + dy, lift);
    };
    for (let i = 0; i < steps; i++)
      points.push(
        side(i, -1),
        side(i + 1, -1),
        side(i + 1, 1),
        side(i, -1),
        side(i + 1, 1),
        side(i, 1),
      );
    b.add("plain", sheet(points, facing(lay)), color);
  };
  strip(width, 0.006, -0.01, 0.008, EDGE);
  strip(width, 0, 0, 0.014, GAP);
  for (let f = 0; f < forks; f++) {
    const [fx, fy] = line[1 + Math.floor(scatter(f, salt, 304) * (steps - 2))] as [
      number,
      number,
      number,
    ];
    const turn = heading + (f % 2 ? 1 : -1) * (0.6 + scatter(f, salt, 305) * 0.6);
    crack(b, lay, salt + 17 * (f + 1), [fx, fy], turn, length * 0.45, width * 0.6, 0);
  }
}

/** An uneven patch: a hole, a stain, moss. */
function patch(
  b: SceneryBuilder,
  lay: Lay,
  salt: number,
  at: readonly [number, number],
  size: readonly [number, number],
  lift: number,
  color: string,
  sides = 9,
  jagged = 0.5,
): void {
  const points: Triple[] = [];
  const rim = (i: number): Triple => {
    const a = ((i % sides) / sides) * Math.PI * 2;
    const r = 0.62 + scatter(i % sides, salt, 306) * jagged;
    return lay(at[0] + Math.cos(a) * r * size[0], at[1] + Math.sin(a) * r * size[1], lift);
  };
  for (let i = 0; i < sides; i++) points.push(lay(at[0], at[1], lift), rim(i), rim(i + 1));
  b.add("plain", sheet(points, facing(lay)), color);
}

const moss = (b: SceneryBuilder, lay: Lay, salt: number, at: [number, number], size: number) => {
  for (let i = 0; i < 6; i++)
    patch(
      b,
      lay,
      salt + i,
      [
        at[0] + (scatter(i, salt, 307) - 0.5) * size * 1.7,
        at[1] + (scatter(i, salt, 308) - 0.5) * size * 1.2,
      ],
      [size * (0.2 + scatter(i, salt, 309) * 0.3), size * (0.14 + scatter(i, salt, 310) * 0.2)],
      0.016 + i * 0.002,
      MOSSES[i % 3] as string,
      8,
    );
};

/** Cracks in the floor's slabs, the most common wear of all. */
export const FLOOR_CRACKS: readonly PropModel[] = [
  ...[1, 2, 3, 4].map((n): PropModel => ({
    build: (b) => crack(b, onFloor, n * 41, [-0.6, 0], 0, 1.25, 0.066 + n * 0.007, 3),
  })),
  {
    // Struck by something heavy: cracks run out from one point.
    build(b) {
      patch(b, onFloor, 320, [0, 0], [0.13, 0.12], 0.012, GAP);
      for (let i = 0; i < 6; i++) crack(b, onFloor, 321 + i * 7, [0, 0], i * 1.05, 0.72, 0.055, 1);
      stones(b, 5, 0.3, 0.06, 322);
    },
  },
  {
    // A slab gone: earth, and what is left of the slab.
    build(b) {
      patch(b, onFloor, 330, [0.02, -0.02], [0.5, 0.42], 0.007, EDGE, 7);
      patch(b, onFloor, 330, [0, 0], [0.48, 0.4], 0.012, DIRT, 7);
      patch(b, onFloor, 331, [0.05, 0.03], [0.3, 0.24], 0.016, GAP, 8);
      for (let i = 0; i < 5; i++)
        b.add("stone", box(0.24, 0.06, 0.18), i % 2 ? PALE : STONE, {
          at: [(scatter(i, 332) - 0.5) * 0.7, 0.04, (scatter(i, 333) - 0.5) * 0.6],
          turn: [(scatter(i, 334) - 0.5) * 0.6, scatter(i, 335) * 6, (scatter(i, 336) - 0.5) * 0.6],
        });
      stones(b, 5, 0.45, 0.05, 337);
    },
  },
];

/** What lies about, low enough to walk over. */
export const LITTER: readonly PropModel[] = [
  { build: (b) => stones(b, 9, 0.62, 0.095, 341) },
  { build: (b) => stones(b, 13, 0.8, 0.06, 342) },
  {
    // Splintered boards.
    build(b) {
      for (let i = 0; i < 5; i++)
        b.add("wood", box(0.08, 0.03, 0.34 + scatter(i, 343) * 0.3), i % 2 ? PALE_WOOD : DARK_OAK, {
          at: [(scatter(i, 344) - 0.5) * 0.8, 0.02 + i * 0.008, (scatter(i, 345) - 0.5) * 0.7],
          turn: [0, scatter(i, 346) * 6, 0],
        });
    },
  },
  {
    // Shards of a pot.
    build(b) {
      for (let i = 0; i < 9; i++)
        b.add("plain", box(0.11, 0.014, 0.08), i % 3 ? "#b06a44" : "#7d4830", {
          at: [(scatter(i, 347) - 0.5) * 0.6, 0.025, (scatter(i, 348) - 0.5) * 0.6],
          turn: [scatter(i, 349) * 0.5, scatter(i, 350) * 6, scatter(i, 351) * 0.5],
        });
    },
  },
  {
    build(b) {
      skull(b, 0, 0.11, 0, 0.7);
      bone(b, 0.3, { at: [0.28, 0.035, 0.12], turn: [Math.PI / 2, 0.4, 0] });
      bone(b, 0.24, { at: [-0.2, 0.035, 0.26], turn: [Math.PI / 2, 1.7, 0] });
    },
  },
  { build: (b) => moss(b, onFloor, 352, [0, 0], 0.62) },
  { build: (b) => moss(b, onFloor, 361, [0, 0], 0.8) },
  {
    // Water that dripped for years.
    build(b) {
      patch(b, onFloor, 371, [0, 0], [0.66, 0.46], 0.008, "#6b5650", 16, 0.16);
      patch(b, onFloor, 371, [0, 0], [0.55, 0.36], 0.013, "#584a45", 16, 0.16);
      patch(b, onFloor, 373, [-0.14, 0.08], [0.2, 0.05], 0.017, "#8d8a94", 8);
    },
  },
  {
    // A rag and a broken blade.
    build(b) {
      patch(b, onFloor, 374, [0.1, 0.05], [0.3, 0.16], 0.02, "#6a3a3c", 6);
      b.add("plain", box(0.06, 0.02, 0.5), "#8a5238", {
        at: [-0.18, 0.02, 0.1],
        turn: [0, 0.6, 0],
      });
      b.add("plain", box(0.2, 0.03, 0.045), IRON, { at: [-0.32, 0.025, -0.1], turn: [0, 0.6, 0] });
    },
  },
];

/** Wear on the face of a wall of full height. */
export const WALL_WEAR: readonly PropModel[] = [
  { build: (b) => crack(b, onWall, 401, [-0.2, 2.35], -1.5, 1.9, 0.075, 3) },
  { build: (b) => crack(b, onWall, 411, [0.3, 0.2], 1.9, 1.5, 0.065, 3) },
  { build: (b) => crack(b, onWall, 421, [-0.42, 1.7], -0.6, 1.0, 0.06, 2) },
  {
    // Blocks fallen out, and lying below.
    build(b) {
      for (const [x, y, w] of [
        [-0.1, 1.45, 0.4],
        [0.14, 1.22, 0.36],
        [-0.16, 1.0, 0.24],
      ] as const) {
        b.add("plain", box(w + 0.05, 0.27, 0.012), EDGE, { at: [x + 0.01, y - 0.01, 0.004] });
        b.add("plain", box(w, 0.23, 0.02), "#20161a", { at: [x, y, 0.006] });
      }
      crack(b, onWall, 431, [0.05, 1.6], 1.4, 0.7, 0.05, 1);
      crack(b, onWall, 433, [-0.12, 0.88], -1.7, 0.6, 0.05, 1);
      for (const [x, z, t] of [
        [-0.2, 0.36, 0.4],
        [0.24, 0.3, 1.2],
        [0.05, 0.62, 2.1],
      ] as const)
        b.add("stone", box(0.34, 0.2, 0.22), t > 1 ? STONE : PALE, {
          at: [x, 0.1, z],
          turn: [0.1, t, 0.08],
        });
    },
  },
  {
    // Moss climbing from the foot.
    build(b) {
      moss(b, onWall, 441, [0, 0.4], 0.75);
      moss(b, onWall, 447, [0.1, 0.75], 0.4);
    },
  },
  {
    // Damp running down from the top.
    build(b) {
      for (let i = 0; i < 4; i++)
        patch(
          b,
          onWall,
          451 + i,
          [(i - 1.5) * 0.17, 1.75 - scatter(i, 452) * 0.3],
          [0.07, 0.65],
          0.006 + i * 0.002,
          "#5d4a4c",
          9,
        );
      moss(b, onWall, 455, [0, 0.3], 0.5);
    },
  },
  {
    // Roots that found a way through.
    build(b) {
      for (let r = 0; r < 5; r++) {
        let at: Triple = [(r - 2) * 0.15, 2.4, 0.03];
        const n = 4 + Math.floor(scatter(r, 461) * 4);
        for (let i = 0; i < n; i++) {
          const lean = (scatter(i, r, 462) - 0.5) * 0.9;
          const l = 0.24;
          const thick = 0.03 * (1 - i / (n + 1));
          b.add("plain", limb(thick, thick * 0.8, l, 5), "#5e4a34", { at, turn: [0, 0, lean] });
          at = [at[0] + Math.sin(lean) * l, at[1] - Math.cos(lean) * l, at[2]];
          if (scatter(i, r, 463) < 0.45)
            b.add(
              "plain",
              put(ball(0.06, 6), { scale: [1.2, 0.8, 0.4] }),
              MOSSES[(i + r) % 3] as string,
              { at },
            );
        }
      }
    },
  },
];

/** Loose blocks and grit on top of a wall that was cut or broken. */
export const WALL_TOPS: readonly PropModel[] = [
  { build: (b) => stones(b, 8, 0.7, 0.17, 471) },
  {
    build(b) {
      b.add("stone", box(0.6, 0.26, 0.42), PALE, { at: [-0.2, 0.12, 0.1], turn: [0, 0.5, 0.04] });
      b.add("stone", box(0.42, 0.24, 0.36), STONE, { at: [0.34, 0.11, -0.2], turn: [0, 1.3, 0] });
      stones(b, 5, 0.75, 0.1, 473);
    },
  },
  {
    build(b) {
      stones(b, 5, 0.6, 0.13, 475);
      for (let i = 0; i < 4; i++)
        b.add("plain", rock(0.22, 1), MOSSES[i % 3] as string, {
          at: [(scatter(i, 476) - 0.5) * 0.9, 0, (scatter(i, 477) - 0.5) * 0.9],
          scale: [1.4, 0.2, 1],
        });
    },
  },
];

/** What came down from a broken wall, at its foot. */
export const FALLEN_BLOCKS: PropModel = {
  build(b) {
    for (let i = 0; i < 5; i++)
      b.add("stone", box(0.36, 0.2, 0.24), i % 2 ? PALE : STONE, {
        at: [(scatter(i, 481) - 0.5) * 0.9, 0.09, 0.16 + scatter(i, 482) * 0.4],
        turn: [(scatter(i, 483) - 0.5) * 0.4, scatter(i, 484) * 6, (scatter(i, 485) - 0.5) * 0.4],
      });
    stones(b, 9, 0.6, 0.09, 486);
  },
};

/**
 * Cobwebs in the corner of two walls, which meet at the origin and run off
 * 60 degrees to either side of +z.
 */
export const CORNER_WEBS: readonly PropModel[] = [
  [2.3, 0.95],
  [1.9, 0.7],
].map(([y = 0, size = 0]): PropModel => ({
  build(b) {
    const along = (s: number, l: number, lift: number): Triple => [
      s * Math.sin(Math.PI / 3) * l,
      lift,
      Math.cos(Math.PI / 3) * l,
    ];
    // One on each wall, a little off it, and one slung between them.
    for (const s of [-1, 1]) web(b, [0, y, 0.05], along(s, size, 0.02), [0, -size, 0.03]);
    web(b, [0, y - size * 0.45, 0.02], along(-1, size, size * 0.3), along(1, size, size * 0.22));
    // Dust hanging by a thread.
    b.add("plain", box(0.008, 0.5, 0.008), BONE, { at: [0.05, y - size * 0.75, size * 0.4] });
  },
}));
