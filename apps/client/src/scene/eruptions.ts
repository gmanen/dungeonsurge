/**
 * What stands up from the floor where a spell or a great blow lands, for every
 * kind but fire: splinters of frost, blades of light, wisps that curl inwards,
 * dust and slabs. Pure: where each piece stands and how it is drawn, twelfth of
 * a second by twelfth of a second. `spells.ts` moves them on.
 */
import { Color } from "three";
import type { CUT, Tones } from "./cutouts.ts";
import { ELEVATION, YAW } from "./iso.ts";

type Spot = readonly [x: number, z: number];

/** One drawing: how tall and wide next to its full size, how far torn from its foot up, how pale. */
type Drawing = readonly [tall: number, wide: number, torn: number, heat: number];

export interface Stand {
  piece: keyof typeof CUT;
  foot: Spot;
  /** Where it has got to a moment after the hit. */
  to: Spot;
  /** Half its height and width, in scene units. */
  high: number;
  wide: number;
  /** Turned on the screen, in radians. */
  turn: number;
  /** Curls to this side (a wisp). */
  curl: 1 | -1;
  seed: number;
  late: number;
}

export interface Trace {
  at: Spot;
  radius: number;
  seed: number;
  /** How far the floor goes (see `roomAt`). */
  room?: readonly number[];
}

/** How far there is floor round a mark that wide, in eight directions: it must not climb a wall. */
export function roomAt([x, z]: Spot, radius: number, open: (at: Spot) => boolean): number[] {
  const step = Math.max(0.12, radius / 12);
  return Array.from({ length: 8 }, (_, k) => {
    let least = 99;
    for (const off of [-0.25, 0, 0.25]) {
      const a = ((k + off) / 8) * Math.PI * 2;
      for (let d = step; d < Math.min(least, radius + step); d += step)
        if (!open([x + Math.cos(a) * d, z + Math.sin(a) * d])) least = d - step;
    }
    return least;
  });
}

/** What flies off it. */
export interface Flying {
  piece: keyof typeof CUT;
  count: number;
  size: number;
  /** Up, and outwards, in units a second; what weighs something falls again. */
  up: number;
  out: number;
  weight: number;
}

export interface Eruption {
  stands: Stand[];
  traces: Trace[];
}

interface Kind {
  sheet: readonly Drawing[];
  flying: Flying;
  /** The tones of its mark on the floor, whose field is a dark share of `edge`. */
  mark(tones: Tones): Tones;
  /** Its cracks go dark as they cool. */
  cools: boolean;
  /** How strongly it lights the room, next to fire. */
  light: number;
}

const dyed = (color: Color, by: number): Color => color.clone().multiplyScalar(by);
const pale =
  (by: number) =>
  (t: Tones): Tones => ({ core: t.core, color: t.color, edge: dyed(t.color, by) });

export const KINDS: Readonly<Record<string, Kind>> = {
  splinters: {
    // Broken off at the foot from the first, or it would seem to stand on a point.
    sheet: [
      [1, 1, 0.13, 1],
      [1.04, 1, 0.13, 1],
      [1.04, 0.95, 0.3, 0],
      [1.04, 0.85, 0.58, 0],
      [1.04, 0.7, 0.8, 0],
    ],
    flying: { piece: "splinter", count: 8, size: 0.2, up: 3.2, out: 2.6, weight: 5 },
    mark: pale(3.4),
    cools: false,
    light: 0.6,
  },
  blades: {
    sheet: [
      [1, 1, 0, 1],
      [1.04, 0.8, 0, 1],
      [1.08, 0.5, 0.16, 1],
      [1.1, 0.3, 0.4, 0],
      [1.12, 0.16, 0.65, 0],
    ],
    // Petals of gold, which sink.
    flying: { piece: "scrap", count: 9, size: 0.17, up: 0.7, out: 1.3, weight: 2.4 },
    mark: pale(1.4),
    cools: true,
    light: 0.85,
  },
  wisps: {
    sheet: [
      [0.85, 1, 0, 1],
      [1, 1, 0, 1],
      [1.08, 0.85, 0.2, 0],
      [1.12, 0.65, 0.45, 0],
      [1.15, 0.45, 0.7, 0],
    ],
    flying: { piece: "wisp", count: 6, size: 0.2, up: 2.6, out: 0.8, weight: 0 },
    mark: (t) => t,
    cools: true,
    light: 0.5,
  },
  lumps: {
    sheet: [
      [0.8, 0.8, 0, 1],
      [1, 1, 0, 1],
      [1.1, 1.12, 0.22, 0],
      [1.15, 1.2, 0.5, 0],
      [1.18, 1.22, 0.78, 0],
    ],
    flying: { piece: "slab", count: 11, size: 0.26, up: 5.6, out: 2.4, weight: 11 },
    // Split stone: the cracks are the dark part.
    mark: (t) => ({ core: dyed(t.edge, 0.08), color: dyed(t.edge, 0.2), edge: dyed(t.color, 1.5) }),
    cools: false,
    light: 0,
  },
};

const fract = (v: number): number => v - Math.floor(v);
const chance = (seed: number): number => fract(Math.sin(seed * 127.1 + 11.7) * 43758.5453);

/** Which way a direction on the floor leads across the screen, and how far back into it. */
const across = (x: number, z: number): number => x * Math.cos(YAW) + z * Math.sin(YAW);
const behind = (x: number, z: number): number => x * Math.sin(YAW) - z * Math.cos(YAW);

/** Where the middle of an upright piece is, for its foot to stand at `foot`. */
export function upright(foot: Spot, high: number, turn: number): [number, number, number] {
  const side = -Math.sin(turn) * high;
  return [
    foot[0] + Math.cos(YAW) * side,
    (Math.cos(turn) * high) / Math.cos(ELEVATION),
    foot[1] + Math.sin(YAW) * side,
  ];
}

/**
 * The pieces of a burst of this `shape` round a place. Cast round oneself (`from` is that place)
 * the middle stays free. An ally's (`quiet`) is smaller and has half the pieces. Nothing stands
 * where there is no floor.
 */
export function erupt(
  shape: string,
  [x, z]: Spot,
  from: Spot,
  radius: number,
  quiet: boolean,
  open: (at: Spot) => boolean,
): Eruption {
  const seed = fract(x * 0.371 + z * 0.733);
  const own = Math.hypot(from[0] - x, from[1] - z) < 0.6;
  const bulk = quiet ? 0.7 : 1;
  const stands: Stand[] = [];
  const traces: Trace[] = [];

  function ring(
    piece: Stand["piece"],
    many: number,
    away: number,
    high: number,
    wide: number,
    /** Leans outwards (above 0) or inwards, and runs from there by this share of the way out. */
    lean: number,
    run = 0,
    late = 0,
  ): void {
    const count = Math.max(3, Math.round(many * (quiet ? 0.5 : 1)));
    for (let i = 0; i < count; i++) {
      const n = chance(seed * 7 + i * 1.31 + away * 3.7);
      const a = ((i + 0.8 * n) / count + seed) * Math.PI * 2;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const far = radius * away * (0.9 + 0.2 * chance(seed + i * 2.7 + away));
      const at = (d: number): Spot => [x + cos * d, z + sin * d];
      if (!open(at(Math.max(far, far * (1 + run))))) continue;
      // Those in front stay low, so that whoever stands there can be seen.
      const front = behind(cos, sin) < -0.2 ? 0.72 : 1;
      stands.push({
        piece,
        foot: at(far),
        to: at(far * (1 + run)),
        high: high * (0.62 + 0.7 * chance(n * 9.1)) * bulk * front,
        wide: wide * (0.85 + 0.3 * n) * bulk,
        turn: -across(cos, sin) * lean,
        curl: across(cos, sin) > 0 ? -1 : 1,
        seed: n,
        late: late + 0.05 * n,
      });
    }
  }
  function middle(piece: Stand["piece"], high: number, wide: number, side = 0, turn = 0): void {
    const foot: Spot = [x + Math.cos(YAW) * side, z + Math.sin(YAW) * side];
    stands.push({
      piece,
      foot,
      to: foot,
      high: high * bulk,
      wide: wide * bulk,
      turn,
      curl: side > 0 ? -1 : 1,
      seed: fract(seed + side * 0.37 + 0.2),
      late: 0,
    });
  }

  switch (shape) {
    case "splinters":
      if (own) {
        ring("splinter", 4, 0.45, 0.42, 0.24, 0.5);
        ring("splinter", 15, 0.82, 0.78, 0.36, 0.45, 0, 0.04);
      } else {
        middle("splinter", 1.55, 0.6, 0.05, -0.06);
        middle("splinter", 0.98, 0.44, -0.62, 0.3);
        middle("splinter", 0.84, 0.42, 0.66, -0.36);
        ring("splinter", 8, 0.7, 0.42, 0.26, 0.55, 0, 0.02);
      }
      for (const s of stands)
        traces.push({ at: s.foot, radius: 0.35 + s.wide * 1.7, seed: s.seed });
      break;
    case "blades":
      if (!own) middle("blade", 2.3, 0.5);
      ring("blade", 7, 0.68, 1.05, 0.24, 0, 0, 0.03);
      traces.push({ at: [x, z], radius: radius * 0.72, seed });
      break;
    case "wisps":
      if (!own) middle("wisp", 1.15, 0.72);
      ring("wisp", 8, 0.95, 0.68, 0.42, -0.6, -0.42);
      traces.push({ at: [x, z], radius: radius * 0.7, seed });
      break;
    case "lumps":
      // A ring of dust runs out over the floor.
      ring("dust", 9, 0.27, 0.6, 1.5, 0, 0.75);
      ring("dust", 11, 0.4, 0.42, 1.0, 0, 0.6, 0.02);
      // The slabs round the blow tip up.
      ring("slab", 8, 0.2, 0.55, 0.5, 0.5);
      traces.push({ at: [x, z], radius: Math.min(radius * 0.6, 5.5), seed });
      break;
    default:
  }
  for (const t of traces) t.room = roomAt(t.at, t.radius, open);
  return { stands, traces };
}
