/**
 * Traps, all of them in the floor: as nobody sees them, noticed, gone off, and taken apart. Before they are noticed
 * only a small thing is out of place, for those who look closely.
 */
import { ball, box, cone, put, ring, scatter, tube, type Triple } from "../shapes.ts";
import { rope } from "./craft.ts";
import { GRATE_MODEL, LIT_GRATE_MODEL } from "./grate.ts";
import {
  chunk,
  DARK_OAK,
  DARK_STONE,
  IRON,
  LIGHT_IRON,
  STONE,
  stain,
  stones,
  WARM_STONE,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const flat = (build: (b: SceneryBuilder) => void): PropModel => ({ flat: true, build });

/** Half as wide as the slab over a trap. */
const SLAB = 0.52;
const HOLE = "#120d0f";

/** The joint round a slab: a little cleaner and darker than the others. */
function seam(b: SceneryBuilder, wide: number, color = "#2a2220"): void {
  for (const s of [-1, 1]) {
    b.add("plain", box(SLAB * 2, 0.004, wide), color, { at: [0, 0.012, s * SLAB] });
    b.add("plain", box(wide, 0.004, SLAB * 2), color, { at: [s * SLAB, 0.012, 0] });
  }
}

/** The slab itself, out of its bed. */
const slab = (b: SceneryBuilder, color: string, at: Triple = [0, 0.015, 0], turn?: Triple): void =>
  void b.add("stone", box(SLAB * 2 - 0.06, 0.07, SLAB * 2 - 0.06), color, {
    at,
    ...(turn && { turn }),
  });

const hole = (b: SceneryBuilder, x: number, z: number, r: number, y = 0.055): void =>
  void b.add("plain", tube(r, r, 0.004, 10), HOLE, { at: [x, y, z] });

/** The mouths the needles come from, all round the slab. */
const mouths = Array.from({ length: 12 }, (_, i): readonly [number, number] => {
  const a = (i / 12) * Math.PI * 2 + 0.13;
  return [Math.cos(a) * 0.76, Math.sin(a) * 0.76];
});

function dartPlate(b: SceneryBuilder, color: string): void {
  seam(b, 0.045, HOLE);
  slab(b, color);
  for (const [x, z] of mouths) {
    b.add("iron", tube(0.05, 0.055, 0.012, 12), "#a98d4c", { at: [x, 0.008, z] });
    hole(b, x, z, 0.032, 0.017);
  }
}

const needle = (b: SceneryBuilder, at: Triple, turn: Triple): void => {
  b.add("iron", put(cone(0.012, 0.2, 5), {}), "#c9ccd2", { at, turn });
};

/** The holes of the spikes, in rows. */
const pits = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => [i * 0.3, k * 0.3] as const));

function spikes(b: SceneryBuilder, up: number): void {
  for (const [i, [x, z]] of pits.entries()) {
    hole(b, x, z, 0.075);
    const high = up * (0.85 + scatter(i, 931) * 0.25);
    b.add("iron", cone(0.055, high, 7), i % 3 ? LIGHT_IRON : "#8f8a86", {
      at: [x, 0.05 + high / 2, z],
      turn: [(scatter(i, 932) - 0.5) * 0.08, 0, (scatter(i, 933) - 0.5) * 0.08],
    });
  }
}

/** The two pegs a thread is tied to. */
function pegs(b: SceneryBuilder): void {
  for (const x of [-0.72, 0.72]) {
    b.add("wood", box(0.07, 0.3, 0.07), DARK_OAK, { at: [x, 0.13, 0], turn: [0, 0.4, x * 0.12] });
    b.add("iron", tube(0.045, 0.045, 0.025, 10), IRON, { at: [x, 0.24, 0] });
  }
}

const soot = (b: SceneryBuilder, size: number): void => {
  stain(b, [0, 0.005, 0], [size, 0, 0], [0, 0, size * 0.85], "#1c1614");
  stain(b, [0.1, 0.007, -0.05], [size * 0.6, 0, 0.1], [-0.1, 0, size * 0.6], "#120e0d");
};

/** The slit a blade comes out of, in an iron frame. */
function slit(b: SceneryBuilder): void {
  b.add("plain", box(0.07, 0.006, 1.6), HOLE, { at: [0, 0.022, 0] });
  for (const x of [-0.085, 0.085])
    b.add("iron", box(0.075, 0.03, 1.66), IRON, { at: [x, 0.015, 0] });
  for (const x of [-0.085, 0.085])
    for (const z of [-0.7, -0.25, 0.25, 0.7])
      b.add("iron", ball(0.02, 7), LIGHT_IRON, { at: [x, 0.032, z] });
}

/** The pipes under the edge of a slab. */
const pipes = [-0.42, -0.14, 0.14, 0.42].flatMap((k) => [
  [k, SLAB + 0.05] as const,
  [k, -SLAB - 0.05] as const,
]);
function vent(b: SceneryBuilder, color: string): void {
  seam(b, 0.05, HOLE);
  slab(b, color, [0, 0.045, 0]);
  for (const [x, z] of pipes) {
    b.add("iron", tube(0.055, 0.06, 0.1, 12), "#6f7f56", { at: [x, 0.05, z] });
    hole(b, x, z, 0.038, 0.102);
  }
  stain(b, [0.1, 0.086, 0.2], [0.34, 0, 0], [0, 0, 0.2], "#6b7a48");
}

export const TRAPS: Readonly<Record<string, PropModel>> = {
  // --- needles, for a jeweler's eye ---
  "loose-slab": flat((b) => seam(b, 0.016)),
  "dart-plate": flat((b) => dartPlate(b, STONE)),
  "spent-darts": flat((b) => {
    dartPlate(b, DARK_STONE);
    for (let i = 0; i < 22; i++) {
      const a = scatter(i, 941) * Math.PI * 2;
      const d = 0.35 + scatter(i, 942) * 0.75;
      needle(
        b,
        [Math.cos(a) * d, 0.02 + (d < 0.6 ? 0.05 : 0), Math.sin(a) * d],
        [Math.PI / 2, 0, scatter(i, 943) * 6.28],
      );
    }
  }),
  "dead-dart-plate": flat((b) => {
    seam(b, 0.045, HOLE);
    b.add("plain", box(SLAB * 2 - 0.05, 0.004, SLAB * 2 - 0.05), HOLE, { at: [0, 0.01, 0] });
    slab(b, DARK_STONE, [0.12, 0.1, -0.08], [0.12, 0.2, 0.1]);
    // Its spring lies beside it.
    b.add(
      "iron",
      rope(
        Array.from({ length: 26 }, (_, i): Triple => [
          -0.75 + i * 0.014,
          0.06 + Math.sin(i * 1.6) * 0.045,
          0.5 + Math.cos(i * 1.6) * 0.045,
        ]),
        0.01,
      ),
      LIGHT_IRON,
    );
    for (const [x, z] of mouths) hole(b, x, z, 0.032, 0.012);
  }),
  // --- spikes, for a blacksmith's ---
  "worn-slab": flat((b) => {
    seam(b, 0.012);
    stain(b, [0.28, 0.008, 0.5], [0.26, 0, 0], [0, 0, 0.12], "#7a4a2c");
    stain(b, [-0.5, 0.009, -0.1], [0.1, 0, 0], [0, 0, 0.2], "#7a4a2c");
  }),
  "spike-plate": flat((b) => {
    seam(b, 0.045, HOLE);
    slab(b, STONE);
    spikes(b, 0.07);
    stain(b, [0.2, 0.058, 0.3], [0.3, 0, 0], [0, 0, 0.16], "#7a4a2c");
  }),
  "raised-spikes": flat((b) => {
    seam(b, 0.045, HOLE);
    slab(b, DARK_STONE);
    spikes(b, 0.62);
  }),
  "dead-spike-plate": flat((b) => {
    seam(b, 0.045, HOLE);
    slab(b, DARK_STONE);
    for (const [x, z] of pits) hole(b, x, z, 0.075);
    // The wedge that holds them down.
    b.add("wood", box(0.42, 0.09, 0.16), "#b5834f", {
      at: [0.5, 0.07, 0.36],
      turn: [0, 0.6, 0.16],
    });
  }),
  // --- fire, for an alchemist's ---
  "sooty-slab": flat((b) => {
    seam(b, 0.014, "#1a1413");
    stain(b, [-0.2, 0.008, -0.5], [0.34, 0, 0], [0, 0, 0.1], "#1c1614");
  }),
  "fire-grate": {
    flat: true,
    ...(LIT_GRATE_MODEL.flames && { flames: LIT_GRATE_MODEL.flames }),
    build(b) {
      soot(b, 0.8);
      LIT_GRATE_MODEL.build(b, 0);
      // The nozzles at its corners.
      for (const x of [-0.5, 0.5])
        for (const z of [-0.38, 0.38]) {
          b.add("iron", tube(0.045, 0.06, 0.09, 10), "#8a5a34", { at: [x, 0.045, z] });
          hole(b, x, z, 0.03, 0.092);
        }
    },
  },
  "burnt-grate": flat((b) => {
    soot(b, 1.35);
    GRATE_MODEL.build(b, 0);
  }),
  "drained-grate": flat((b) => {
    GRATE_MODEL.build(b, 0);
    stain(b, [0.35, 0.012, 0.5], [0.5, 0, 0], [0, 0, 0.26], "#3a3026");
    b.add("leather", put(ball(0.13, 12), { scale: [1, 0.8, 1] }), "#8a5a35", {
      at: [0.72, 0.1, 0.34],
    });
    b.add("wood", tube(0.03, 0.035, 0.08, 8), DARK_OAK, { at: [0.72, 0.22, 0.34] });
  }),
  // --- a blade in a slit, for a blacksmith's; it lies along z, the way it runs ---
  "scored-slab": flat((b) => {
    b.add("plain", box(0.012, 0.004, 1.5), "#2f2623", { at: [0, 0.012, 0] });
  }),
  "blade-slit": flat((b) => slit(b)),
  "stuck-blade": flat((b) => {
    slit(b);
    b.add("iron", put(tube(0.42, 0.42, 0.03, 26), { turn: [0, 0, Math.PI / 2] }), "#b9bcc4", {
      at: [0, 0.12, -0.42],
    });
    b.add("iron", put(ring(0.42, 0.018, 26), { turn: [0, Math.PI / 2, 0] }), "#e4e6ea", {
      at: [0, 0.12, -0.42],
    });
  }),
  "dead-blade-slit": flat((b) => {
    slit(b);
    b.add("wood", box(0.3, 0.08, 0.14), "#b5834f", { at: [0.02, 0.05, 0.4], turn: [0, 0.3, 0] });
  }),
  // --- gas, for an alchemist's ---
  "stained-slab": flat((b) => {
    seam(b, 0.01);
    stain(b, [0.44, 0.008, -0.42], [0.2, 0, 0.04], [-0.03, 0, 0.13], "#5f6b45");
  }),
  "gas-vent": flat((b) => vent(b, STONE)),
  "spent-gas-vent": flat((b) => {
    vent(b, DARK_STONE);
    stain(b, [0, 0.062, 0], [1.1, 0, 0], [0, 0, 0.95], "#6b7a48");
  }),
  "dead-gas-vent": flat((b) => {
    vent(b, DARK_STONE);
    for (const [i, [x, z]] of pipes.entries())
      b.add(
        i % 2 ? "plain" : "cloth",
        put(ball(0.075, 9), { scale: [1, 0.7, 1] }),
        i % 2 ? "#d8cca6" : "#9a7a5c",
        {
          at: [x, 0.13, z],
        },
      );
  }),
  // --- a thread and falling stones, for a tailor's ---
  "fine-thread": flat((b) => {
    b.add("glow", put(tube(0.0035, 0.0035, 1.3, 4), { turn: [0, 0, Math.PI / 2] }), "#4a443c", {
      at: [0, 0.16, 0],
    });
  }),
  "trip-thread": flat((b) => {
    pegs(b);
    b.add("glow", put(tube(0.009, 0.009, 1.44, 5), { turn: [0, 0, Math.PI / 2] }), "#c9bfa4", {
      at: [0, 0.24, 0],
    });
    // Little stones have come down already.
    stones(b, 5, 0.7, 0.05, 951);
  }),
  "fallen-stones": flat((b) => {
    for (let i = 0; i < 9; i++) {
      const s = 0.2 + scatter(i, 952) * 0.22;
      const a = scatter(i, 953) * 6.28;
      const d = scatter(i, 954) * 0.62;
      b.add("stone", chunk(955 + i), i % 3 ? WARM_STONE : DARK_STONE, {
        at: [Math.cos(a) * d, s * 0.28, Math.sin(a) * d],
        turn: [scatter(i, 956) * 3, scatter(i, 957) * 6, 0],
        scale: s * 1.3,
      });
    }
    stones(b, 14, 0.95, 0.07, 958);
    b.add(
      "plain",
      rope(
        [
          [-0.6, 0.1, 0.3],
          [-0.1, 0.32, 0.1],
          [0.3, 0.22, 0.4],
          [0.7, 0.04, 0.2],
        ],
        0.02,
      ),
      "#a8946a",
    );
  }),
  "cut-thread": flat((b) => {
    pegs(b);
    for (const s of [-1, 1])
      b.add(
        "glow",
        rope(
          [
            [s * 0.7, 0.24, 0],
            [s * 0.56, 0.08, 0.05],
            [s * 0.4, 0.015, 0.12],
            [s * 0.22, 0.015, 0.02],
          ],
          0.008,
        ),
        "#a89f88",
      );
  }),
};
