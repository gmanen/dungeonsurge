/**
 * What time did to the place, over the breaks painted in the stone itself
 * (textures.ts): fallen fragments, moss, damp, roots and cobwebs. Pure
 * decoration the client scatters by itself.
 * Things on the floor lie around the origin; things on a wall have its
 * surface at z = 0 and the room towards +z.
 */
import { box, scatter, type Triple } from "../shapes.ts";
import { rope } from "./craft.ts";
import {
  PALE,
  STONE,
  WARM_STONE,
  bone,
  chunk,
  moss,
  sheet,
  skull,
  stain,
  stones,
  web,
  type PropModel,
} from "./scenery.ts";

/** What lies about, low enough to walk over. */
export const LITTER: Readonly<Record<string, PropModel>> = {
  pebbles: { build: (b) => stones(b, 9, 0.62, 0.095, 341) },
  grit: { build: (b) => stones(b, 13, 0.8, 0.06, 342) },
  splinters: {
    // Splintered boards.
    build(b) {
      b.worn("splinters");
    },
  },
  potsherds: {
    // Shards of a pot.
    build(b) {
      for (let i = 0; i < 9; i++)
        b.add("plain", box(0.11, 0.014, 0.08), i % 3 ? "#8c6048" : "#6b4a3a", {
          at: [(scatter(i, 347) - 0.5) * 0.6, 0.025, (scatter(i, 348) - 0.5) * 0.6],
          turn: [scatter(i, 349) * 0.5, scatter(i, 350) * 6, scatter(i, 351) * 0.5],
        });
    },
  },
  skull: {
    build(b) {
      skull(b, 0, 0.11, 0, 0.7);
      bone(b, 0.3, { at: [0.28, 0.035, 0.12], turn: [Math.PI / 2, 0.4, 0] });
      bone(b, 0.24, { at: [-0.2, 0.035, 0.26], turn: [Math.PI / 2, 1.7, 0] });
    },
  },
  stones: { build: (b) => stones(b, 7, 0.55, 0.08, 344) },
  "fine-grit": { build: (b) => stones(b, 16, 0.75, 0.045, 345) },
};

/** What has gathered at the foot of a wall. */
export const WALL_FOOT: Readonly<Record<string, PropModel>> = {
  shards: { build: (b) => void b.worn("shards-0") },
  "more-shards": { build: (b) => void b.worn("shards-1") },
  "swept-grit": {
    build(b) {
      for (let i = 0; i < 15; i++) {
        const size = 0.03 + scatter(i, 361) ** 2 * 0.1;
        b.add("stone", chunk(362 + i, 0.75, 1), i % 3 ? WARM_STONE : STONE, {
          at: [(scatter(i, 363) - 0.5) * 1.05, size * 0.3, 0.05 + scatter(i, 364) ** 1.6 * 0.42],
          turn: [scatter(i, 365) * 3, scatter(i, 366) * 6, 0],
          scale: size,
        });
      }
    },
  },
};

/** Wear on the face of a wall of full height. */
export const WALL_WEAR: Readonly<Record<string, PropModel>> = {
  fragments: {
    // Fragments of the wall's blocks at its foot.
    build(b) {
      for (const [i, x, z, size] of [
        [0, -0.24, 0.3, 0.36],
        [1, 0.2, 0.24, 0.27],
        [2, 0.02, 0.55, 0.2],
      ] as const)
        b.add("stone", chunk(431 + i, 0.8), i === 1 ? STONE : WARM_STONE, {
          at: [x, size * 0.32, z],
          turn: [0.25 - i * 0.2, i * 1.9, 0.12],
          scale: size,
        });
      stones(b, 8, 0.45, 0.06, 434);
    },
  },
  moss: {
    // Moss climbing from the foot.
    build(b) {
      moss(b, 441, [0, 0.14, 0.012], 0.4, "wall");
      moss(b, 447, [0.3, 0.1, 0.02], 0.26, "wall");
    },
  },
  damp: {
    // Damp running down from the top.
    build(b) {
      for (let i = 0; i < 4; i++)
        stain(
          b,
          [(i - 1.5) * 0.18, 1.7 - scatter(i, 452) * 0.3, 0.008 + i * 0.002],
          [0.13, 0, 0],
          [0, 0.85, 0],
          "#4a4038",
          [0, 0, 1],
        );
      moss(b, 455, [0, 0.12, 0.018], 0.3, "wall");
    },
  },
  roots: {
    // Roots that found a way through, and ivy that followed them down.
    build(b) {
      const leaf = (at: Triple, size: number, turn: number, color: string): void => {
        const point = (x: number, y: number, z = 0): Triple => [
          at[0] + (Math.cos(turn) * x - Math.sin(turn) * y) * size,
          at[1] + (Math.sin(turn) * x + Math.cos(turn) * y) * size,
          at[2] + z * size,
        ];
        // Three lobes, folded along the middle.
        const rim = [
          [-0.14, 0.12],
          [-0.5, 0.08],
          [-0.3, -0.24],
          [0, -0.85],
          [0.3, -0.24],
          [0.5, 0.08],
          [0.14, 0.12],
        ] as const;
        const points: Triple[] = [];
        for (let k = 0; k + 1 < rim.length; k++) {
          const [a, c] = [rim[k]!, rim[k + 1]!];
          points.push(point(0, 0, 0.12), point(a[0], a[1]), point(c[0], c[1]));
        }
        b.add("plain", sheet(points, [Math.sin(turn) * 0.3, 0.25, 0.92]), color);
      };
      for (let r = 0; r < 5; r++) {
        const long = 0.75 + scatter(r, 461) * 1.05;
        const way = (t: number): Triple => [
          (r - 2) * 0.13 + Math.sin(t * 5 + r * 1.7) * 0.07 * t + (r - 2) * t * 0.05,
          2.42 - t * long,
          0.03 + Math.sin(t * 9 + r) * 0.008,
        ];
        const steps = Array.from({ length: 8 }, (_, k) => way(k / 7));
        b.add("plain", rope(steps, 0.013 + scatter(r, 464) * 0.009), r % 2 ? "#54432f" : "#4a3b2c");
        // Thick with leaves in one place, bare in another.
        const thicket = 0.25 + scatter(r, 465) * 0.55;
        for (let k = 0; k < 13; k++) {
          const t = Math.min(1, Math.max(0.04, thicket + (scatter(k, r, 466) - 0.5) * 0.55));
          const [x, y, z] = way(t);
          const side = k % 2 ? 1 : -1;
          leaf(
            [x + side * (0.02 + scatter(k, r, 467) * 0.05), y, z + 0.012 + (k % 4) * 0.007],
            0.07 + scatter(k, r, 468) * 0.05,
            side * (0.2 + scatter(k, r, 469) * 0.9),
            ["#4a4f34", "#555a3b", "#3f4530", "#625f42"][k % 4] as string,
          );
        }
      }
    },
  },
};

/** Loose fragments and grit on top of a wall that was cut or broken. */
export const WALL_TOPS: Readonly<Record<string, PropModel>> = {
  "loose-stones": { build: (b) => stones(b, 9, 0.7, 0.17, 471) },
  "loose-blocks": {
    build(b) {
      b.add("stone", chunk(472, 0.6), WARM_STONE, { at: [-0.2, 0.14, 0.1], scale: 0.58 });
      b.add("stone", chunk(474, 0.6), STONE, {
        at: [0.34, 0.1, -0.2],
        turn: [0.1, 1.3, 0],
        scale: 0.4,
      });
      stones(b, 7, 0.75, 0.1, 473);
    },
  },
  "loose-grit": {
    build(b) {
      stones(b, 5, 0.6, 0.13, 475);
    },
  },
};

/** The top of a stump lies flat under every torch: darker than the stones around it, or it is the brightest of them. */
const WORN_STONE = "#5f564e";

/** What is left of a pier where the wall beside an opening is cut low: its foot, and a course or two askew on it. */
export const JAMB_STUMPS: readonly PropModel[] = [0, 1].map((n) => ({
  build(b) {
    b.add("stone", box(1.16, 0.3, 1.16), STONE, { at: [0, 0.15, 0] });
    b.add("stone", box(0.94, 0.2, 0.94), WORN_STONE, { at: [0.01, 0.4, 0], turn: [0, 0.03, 0] });
    if (n === 0)
      b.add("stone", box(0.8, 0.36, 0.42), STONE, { at: [-0.03, 0.68, -0.2], turn: [0, -0.06, 0] });
    b.add("stone", chunk(700 + n, 0.75), WARM_STONE, {
      at: [0.5, 0.16, 0.62],
      turn: [0.2, n * 1.7 + 0.4, 0.1],
      scale: 0.34,
    });
    stones(b, 9, 0.85, 0.1, 702 + n);
  },
}));

/** Stones across an opening, a side of a hex long, worn by those who came through. */
export const SILLS: readonly PropModel[] = [0, 1, 2].map((n) => {
  const cut = [0.1, -0.17, 0.02][n]!;
  return {
    build(b) {
      for (const [side, from, to] of [
        [0, -0.54, cut - 0.014],
        [1, cut + 0.014, 0.54],
      ] as const)
        b.add(
          "stone",
          box(to - from, 0.12, 0.5 + side * 0.05),
          side === n % 2 ? PALE : WARM_STONE,
          {
            at: [(from + to) / 2, side * 0.008, (side - 0.5) * 0.05],
            turn: [0, (n - 1) * 0.025 + side * 0.02, 0],
          },
        );
    },
  };
});

/** What came down from a broken wall, at its foot. */
export const FALLEN_BLOCKS: PropModel = {
  build(b) {
    for (let i = 0; i < 5; i++) {
      const size = 0.26 + scatter(i, 480) * 0.26;
      b.add("stone", chunk(481 + i, 0.75), i % 2 ? STONE : WARM_STONE, {
        at: [(scatter(i, 481) - 0.5) * 0.9, size * 0.3, 0.2 + scatter(i, 482) * 0.4],
        turn: [(scatter(i, 483) - 0.5) * 0.7, scatter(i, 484) * 6, (scatter(i, 485) - 0.5) * 0.7],
        scale: size,
      });
    }
    stones(b, 11, 0.65, 0.09, 486);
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
  },
}));
