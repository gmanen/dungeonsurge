/**
 * What time did to the place, over the breaks painted in the stone itself
 * (textures.ts): fallen fragments, moss, damp, roots and cobwebs. Pure
 * decoration the client scatters by itself.
 * Things on the floor lie around the origin; things on a wall have its
 * surface at z = 0 and the room towards +z.
 */
import { ball, box, limb, put, scatter, type Triple } from "../shapes.ts";
import {
  BONE,
  DARK_OAK,
  IRON,
  PALE_WOOD,
  STONE,
  WARM_STONE,
  bone,
  chunk,
  moss,
  skull,
  stain,
  stones,
  web,
  type PropModel,
} from "./scenery.ts";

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
  { build: (b) => moss(b, 352, [0, 0.012, 0], 0.62) },
  { build: (b) => moss(b, 361, [0, 0.012, 0], 0.8) },
  {
    // Water that dripped for years.
    build(b) {
      stain(b, [0, 0.01, 0], [0.8, 0, 0.1], [-0.1, 0, 0.62], "#8c766e");
      stain(b, [0.05, 0.013, 0], [0.5, 0, -0.1], [0.05, 0, 0.36], "#75635f");
    },
  },
  {
    // A broken blade.
    build(b) {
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
  {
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
  {
    // Moss climbing from the foot.
    build(b) {
      moss(b, 441, [0, 0.35, 0.012], 0.7, "wall");
      moss(b, 447, [0.1, 0.8, 0.02], 0.4, "wall");
    },
  },
  {
    // Damp running down from the top.
    build(b) {
      for (let i = 0; i < 4; i++)
        stain(
          b,
          [(i - 1.5) * 0.18, 1.7 - scatter(i, 452) * 0.3, 0.008 + i * 0.002],
          [0.13, 0, 0],
          [0, 0.85, 0],
          "#4c3b40",
          [0, 0, 1],
        );
      moss(b, 455, [0, 0.3, 0.018], 0.45, "wall");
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
              i % 2 ? "#5f6d3e" : "#73804a",
              { at },
            );
        }
      }
    },
  },
];

/** Loose fragments and grit on top of a wall that was cut or broken. */
export const WALL_TOPS: readonly PropModel[] = [
  { build: (b) => stones(b, 9, 0.7, 0.17, 471) },
  {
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
  {
    build(b) {
      stones(b, 5, 0.6, 0.13, 475);
      moss(b, 476, [0, 0.03, 0], 0.7);
    },
  },
];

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
    // Dust hanging by a thread.
    b.add("plain", box(0.008, 0.5, 0.008), BONE, { at: [0.05, y - size * 0.75, size * 0.4] });
  },
}));
