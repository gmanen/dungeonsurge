/**
 * How arms are made: blocks forged along a line, ground blades, shafts, grips
 * and rivets, none of them quite even. Each arm is made twice (`inTwo`), the
 * second time without what a phone cannot show.
 */
import { BufferAttribute, Vector3, type BufferGeometry } from "three";
import type { Grain } from "../grain.ts";
import type { Paint, PropBuilder } from "../rig.ts";
import { loft, lumps, tube, type Triple } from "../shapes.ts";
import {
  BRIGHT,
  DARK_LEATHER,
  DARK_STEEL,
  DARK_WOOD,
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
export let brief = false;

export type Make = (p: PropBuilder, trim: string) => void;

/** An arm with both its lists of triangles, the whole one first. */
export const inTwo =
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

export const FORWARD = [Math.PI / 2, 0, 0] as const;
export const between = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Moves the corners of a thing with flat faces, which stay flat. */
export function dented(geometry: BufferGeometry, f: (v: Vector3) => void): BufferGeometry {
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
export const rivet = (r: number): BufferGeometry =>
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
export type Cut = readonly [z: number, wide: number, high: number, cut: number];

/** How a forged block is less than even. */
export interface Wear {
  /** Pieces gone from its long edges: how far along, at which edge (0 to 3), how long, how deep. */
  chips?: ReadonlyArray<readonly [z: number, edge: number, long: number, deep: number]>;
  /** A groove down the middle of the two sides that look along y: from where to where, how deep. */
  groove?: readonly [from: number, to: number, deep: number];
  /** The longest step along it. */
  fine?: number;
}

/** A block forged along +z, its four long edges worn unevenly. */
export function forged(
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
export function strip(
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
export const nail: (p: PropBuilder, ...part: Parameters<PropBuilder["add"]>) => void = (
  p,
  ...part
) => {
  if (!brief) p.add(...part);
};

/** Leather wound round a grip that swells in the middle, bound off with cord at both ends. */
export function grip(p: PropBuilder, from: number, to: number, radius: number, swell = 0): void {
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
 * A shaft of wood from `from` to `to`: eight sides cut with a drawknife, never
 * quite straight, thicker at its knots. Ends where the line through the hands is.
 */
export function shaft(
  p: PropBuilder,
  from: number,
  to: number,
  radius: number,
  { crook = 0.005, knots = [], salt = 1, paint = WOOD }: Shaft = {},
): void {
  const rows = brief ? 6 : Math.round((to - from) / 0.06);
  const stops = Array.from({ length: rows + 1 }, (_, i) => between(from, to, i / rows));
  if (!brief) for (const k of knots) stops.push(k - 0.018, k, k + 0.022);
  p.add(
    loft(
      stops
        .sort((a, b) => a - b)
        .map((z): Triple[] => {
          const t = (z - from) / (to - from);
          const off = crook * Math.sin(z * 4.6 + salt) * Math.min(1, t * 6, (1 - t) * 6);
          const swell = knots.reduce(
            (sum, k) => sum + 0.0035 * Math.max(0, 1 - Math.abs(z - k) / 0.02),
            0,
          );
          const r =
            radius * (1 + 0.05 * Math.sin(z * 9 + salt)) + 0.0012 * lumps(z * 11, 0, 2, salt);
          return Array.from({ length: 8 }, (_, k): Triple => {
            const a = (k / 8) * Math.PI * 2 + 0.39;
            // A knot sits on one side of the wood.
            const wide = r + swell * Math.max(0, Math.sin(a + salt));
            return [off + Math.sin(a) * wide, Math.cos(a) * wide, z];
          });
        }),
    ),
    paint,
  );
}

/** How a shaft is less than even: how far it bends, where it has knots. */
interface Shaft {
  crook?: number;
  knots?: readonly number[];
  salt?: number;
  paint?: Paint;
}

/** Cord wound tightly round a shaft. */
export function bound(
  p: PropBuilder,
  from: number,
  to: number,
  radius: number,
  paint: Paint = DARK_LEATHER,
): void {
  const turns = brief ? 1 : Math.max(2, Math.round((to - from) / 0.0095));
  const long = (to - from) / turns;
  for (let i = 0; i < turns; i++)
    p.add(tube(radius + 0.004, radius + 0.004, long * (brief ? 1 : 0.86), 8), paint, {
      at: [0, 0, from + (i + 0.5) * long],
      turn: [Math.PI / 2 + (brief ? 0 : 0.07), 0, 0],
      line: i === 0 || i === turns - 1,
    });
}

/** One place along a blade: half as wide and half as thick as this. */
type Place = readonly [z: number, wide: number, deep: number];

/**
 * A blade along +z: a flat of steel, high along the middle or grooved up to
 * `groove`, and two edges ground brighter, each with its own nicks.
 */
export function ground(
  p: PropBuilder,
  places: readonly Place[],
  { nicks = [], groove }: { nicks?: readonly Nick[]; groove?: number } = {},
): void {
  const BEVEL = 0.66;
  const size = (z: number): Place => {
    const i = Math.max(
      1,
      places.findIndex((q) => q[0] >= z),
    );
    const [a, b] = [places[i - 1] as Place, places[i] as Place];
    const t = (z - a[0]) / (b[0] - a[0]);
    return [z, between(a[1], b[1], t), between(a[2], b[2], t)];
  };
  const more = brief ? [] : nicks.flatMap(([z, , , long = 0.012]) => [z - long, z, z + long]);
  const along = [...new Set([...places.map((q) => q[0]), ...more])].sort((a, b) => a - b).map(size);
  p.add(
    loft(
      along.map(([z, w, d]): Triple[] => {
        const cut = groove !== undefined && z < groove;
        const x = cut
          ? [-BEVEL, -0.46, -0.2, 0.2, 0.46, BEVEL]
          : [-BEVEL, -0.34, -0.05, 0.05, 0.34, BEVEL];
        const y = cut ? [0.62, 1, 0.55, 0.55, 1, 0.62] : [0.5, 0.74, 1, 1, 0.74, 0.5];
        const top = x.map((v, i): Triple => [v * w, d * (y[i] as number), z]);
        return [...top, ...[...top].reverse().map(([a, b, c]): Triple => [a, -b, c])];
      }),
    ),
    STEEL,
  );
  for (const side of [-1, 1])
    p.add(
      loft(
        along.map(([z, w, d]): Triple[] => {
          const bite = nicks.reduce(
            (sum, [at, s, deep, long = 0.012]) =>
              sum + (s === side ? deep * Math.max(0, 1 - Math.abs(z - at) / long) : 0),
            0,
          );
          const inner = side * (BEVEL - 0.02) * w;
          return [
            [inner, d * 0.52, z],
            [side * Math.max(w * (BEVEL + 0.04), w - bite), 0, z],
            [inner, -d * 0.52, z],
          ];
        }),
      ),
      BRIGHT,
    );
}

/** Where a blade has met others: how far along, on which side, how deep, how long. */
type Nick = readonly [z: number, side: number, deep: number, long?: number];
