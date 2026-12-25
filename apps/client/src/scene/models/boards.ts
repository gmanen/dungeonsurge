/**
 * Brother Tomas's tower shield: a door's worth of old oak, held together by
 * two iron straps. One board is new, one crack is laced with rope, and the
 * pilgrim's shell he once painted on it is half worn off.
 */
import type { PropBuilder } from "../rig.ts";
import { loft, lumps, type Triple } from "../shapes.ts";
import { arm } from "./arms.ts";
import { DARK_STEEL, STEEL, WOOD } from "./paints.ts";
import { between, brief, inTwo, nail, rivet, strip } from "./smith.ts";

const NEW_WOOD = "#a07c50";
const ROPE = "#a08a62";
const PAINT = "#a3a584";
const OLD_WOOD = "#573821";
const HALF = 0.28;
const AHEAD = 0.085;

const bow = (x: number): number => (x / 0.29) ** 2 * 0.075 - AHEAD;
/** The face, 1.2 cm before the middle of the boards. */
const face = (x: number): number => bow(x) - 0.012;
const top = (x: number): number => 0.47 - 0.075 * (x / HALF) ** 2;
const foot = (x: number): number => -0.52 + 0.36 * (Math.abs(x) / HALF) ** 1.45;

function pavise(p: PropBuilder): void {
  // Five boards of unlike width, each cut by hand: its edges waver, and its ends are not quite level.
  const joins = [-HALF, -0.172, -0.058, 0.05, 0.168, HALF];
  const rows = brief ? 3 : 12;
  joins.slice(1).forEach((right, i) => {
    const left = joins[i] as number;
    const gap = 0.0022;
    p.add(
      loft(
        Array.from({ length: rows + 1 }, (_, k): Triple[] => {
          const t = k / rows;
          const waver = brief ? 0 : 0.0028 * lumps(t * 6, i * 3, 1, 4);
          const a = left + gap + (i ? waver : 0);
          const b =
            right - gap + (i < 4 ? 0.0028 * (brief ? 0 : lumps(t * 6, i * 3 + 3, 1, 4)) : 0);
          const out = 0.0016 * ((i * 2) % 3) + (brief ? 0 : 0.002 * lumps(t * 5, i, 3, 9));
          const at = (x: number, off: number, cut: number): Triple => [
            x,
            bow(x) - off,
            between(foot(x) + cut + 0.006 * (i % 2), top(x) - cut - 0.007 * ((i + 1) % 2), t),
          ];
          return [
            at(a, -0.01, 0),
            at(a, 0.007 + out, 0.002),
            at(a + 0.005, 0.012 + out, 0.006),
            at((a + b) / 2, 0.0125 + out, 0.006),
            at(b - 0.005, 0.012 + out, 0.006),
            at(b, 0.007 + out, 0.002),
            at(b, -0.01, 0),
          ];
        }),
      ),
      i === 3 ? NEW_WOOD : i === 1 ? OLD_WOOD : WOOD,
      { grain: "wood" },
    );
  });

  // The shell: seven ribs of old paint from one foot, some of them scraped short.
  const worn = [0.86, 0.97, 1, 0.74, 0.98, 0.95, 0.68];
  worn.forEach((long, i) => {
    const a = (i - 3) * 0.29;
    const reach = 0.15 * long * (1 - 0.05 * Math.abs(i - 3));
    const steps = brief ? 1 : 4;
    p.add(
      loft(
        Array.from({ length: steps + 1 }, (_, k): Triple[] => {
          const t = k / steps;
          const r = between(0.02, reach, t);
          const w = 0.0016 + 0.0205 * (r / 0.15) * (t === 1 && long > 0.85 ? 0.72 : 1);
          const x = Math.sin(a) * r;
          const z = 0.02 + Math.cos(a) * r;
          const [dx, dz] = [Math.cos(a) * w, -Math.sin(a) * w];
          const at = (m: number, off: number): Triple => [
            x + dx * m,
            face(x + dx * m) - off,
            z + dz * m,
          ];
          return [at(-1, 0), at(-0.6, 0.0046), at(0.6, 0.0046), at(1, 0)];
        }),
      ),
      PAINT,
      { line: false },
    );
  });

  // Two iron straps across, drawn out by hammer, and nailed through every board.
  for (const [z, tilt] of [
    [0.255, 0.008],
    [-0.075, -0.012],
  ] as const) {
    const steps = brief ? 6 : 20;
    const level = (x: number): number => z + (tilt * x) / HALF;
    p.add(
      loft(
        Array.from({ length: steps + 1 }, (_, k): Triple[] => {
          const x = between(-HALF - 0.004, HALF + 0.004, k / steps);
          const w = 0.0215 + (brief ? 0 : 0.0028 * lumps(x * 16, z * 9, 0, 3));
          return [
            [x, face(x) + 0.002, level(x) - w],
            [x, face(x) - 0.0085, level(x) - w * 0.82],
            [x, face(x) - 0.0085, level(x) + w * 0.82],
            [x, face(x) + 0.002, level(x) + w],
          ];
        }),
      ),
      DARK_STEEL,
      { grain: "beaten" },
    );
    for (const x of [-0.25, -0.195, -0.115, -0.005, 0.108, 0.192, 0.252])
      nail(p, rivet(0.0092), STEEL, {
        at: [x, face(x) - 0.009, level(x) + 0.004 * Math.sin(x * 90)],
        turn: [Math.PI, 0, 0],
        line: false,
      });
  }

  // Iron bent over the edge where it is struck and set down: along the top, and round the foot.
  const shoe = (from: number, to: number, edge: (x: number) => number, up: 1 | -1): void => {
    const steps = brief ? 6 : 18;
    p.add(
      loft(
        Array.from({ length: steps + 1 }, (_, k): Triple[] => {
          const x = between(from, to, k / steps);
          const bite = brief ? 0 : 0.007 * Math.max(0, 1 - Math.abs(x - from * 0.42) / 0.022);
          const deep = 0.034 + (brief ? 0 : 0.003 * lumps(x * 14, up, 0, 6));
          const z = edge(x);
          return [
            [x, face(x) - 0.002, z - up * deep],
            [x, face(x) - 0.0085, z - up * (deep - 0.005)],
            [x, face(x) - 0.0085, z + up * (0.002 - bite)],
            [x, bow(x), z + up * (0.008 - bite)],
            [x, bow(x) + 0.014, z + up * (0.002 - bite)],
            [x, bow(x) + 0.014, z - up * deep],
          ];
        }),
      ),
      DARK_STEEL,
      { grain: "beaten" },
    );
    for (const t of [0.05, 0.28, 0.52, 0.74, 0.95]) {
      const x = between(from, to, t);
      nail(p, rivet(0.0075), STEEL, {
        at: [x, face(x) - 0.009, edge(x) - up * 0.018],
        turn: [Math.PI, 0, 0],
        line: false,
      });
    }
  };
  shoe(-HALF, HALF, top, 1);
  shoe(-0.165, 0.165, foot, -1);

  // Where the second board split he laced it with the end of his belt.
  const split = -0.118;
  p.add(
    strip(
      [
        [split - 0.004, face(split) - 0.0035, -0.33, 0.0006],
        [split + 0.004, face(split) - 0.0045, -0.24, 0.003],
        [split - 0.003, face(split) - 0.0045, -0.17, 0.0026],
        [split + 0.002, face(split) - 0.0035, -0.11, 0.0006],
      ],
      0.0012,
    ),
    "#24170f",
    { line: false },
  );
  for (let i = 0; i < 4; i++) {
    const z = -0.3 + i * 0.045;
    const steps = brief ? 2 : 6;
    p.add(
      loft(
        Array.from({ length: steps + 1 }, (_, k): Triple[] => {
          const t = k / steps;
          const x = split + between(-0.026, 0.026, t);
          const high = 0.004 + 0.007 * Math.sin(Math.PI * t) ** 0.6;
          return Array.from({ length: 5 }, (_, j): Triple => {
            const a = (j / 5) * Math.PI * 2;
            const r = 0.0062 * (1 + 0.16 * Math.sin(k * 2.6 + j));
            return [x, face(x) - high + Math.sin(a) * r, z + t * 0.024 + Math.cos(a) * r];
          });
        }),
        true,
      ),
      ROPE,
      { line: false },
    );
  }
  arm(p, bow, AHEAD);
}

export const paviseOfBoards = inTwo((p) => pavise(p));
