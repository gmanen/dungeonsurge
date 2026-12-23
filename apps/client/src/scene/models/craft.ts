/**
 * What takes a sculptor, a rope maker or a weaver: columns, cords, hanging
 * cloth, and the small things set out on tables.
 */
import { CatmullRomCurve3, PlaneGeometry, TubeGeometry, Vector3, type BufferGeometry } from "three";
import {
  ball,
  bend,
  hewn,
  limb,
  lumps,
  put,
  ring,
  scatter,
  sculpt,
  tube,
  turned,
  type Placement,
  type Triple,
} from "../shapes.ts";
import {
  DARK_STONE,
  IRON,
  LIGHT_IRON,
  PALE,
  PALE_WOOD,
  STONE,
  type SceneryBuilder,
} from "./scenery.ts";

/** Stone turned to a profile, then left to the years: uneven, and chipped along its edges. */
export function turnedStone(
  profile: ReadonlyArray<readonly [number, number]>,
  salt: number,
  { sides = 40, flutes = 0, rough = 0.02 } = {},
): BufferGeometry {
  return sculpt(turned(profile, sides), (v) => {
    const a = Math.atan2(v.z, v.x);
    const r = Math.hypot(v.x, v.z);
    if (r < 0.02) return 1;
    // Hollow grooves with sharp ridges between them.
    const groove = flutes ? Math.abs(Math.cos((a * flutes) / 2)) ** 0.7 : 0;
    const chip = Math.max(0, lumps(v.x * 7, v.y * 6, v.z * 7, salt + 5) - 0.42);
    const to =
      r -
      groove * r * 0.075 +
      lumps(v.x * 9, v.y * 9, v.z * 9, salt) * rough * r -
      chip * r * 0.3 * (1 - groove * 0.6);
    v.x *= to / r;
    v.z *= to / r;
    return 1 - groove * 0.34;
  });
}

/** A profile running straight from one height to another, in steps short enough to weather. */
const shaft = (r0: number, r1: number, y0: number, y1: number): Array<[number, number]> => {
  const n = 9;
  const out: Array<[number, number]> = [
    [0.001, y0],
    [r0 * 0.93, y0],
  ];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([r0 + (r1 - r0) * t, y0 + 0.02 + (y1 - y0 - 0.04) * t]);
  }
  // The top is a face of its own: it may be the one that broke.
  for (const k of [0.93, 0.78, 0.6, 0.4, 0.2, 0.005]) out.push([r1 * k, y1]);
  return out;
};

/** The foot of a column: a square plinth, two swelling rings with a hollow between them. */
export function columnBase(b: SceneryBuilder, salt: number): void {
  b.add("stone", hewn(0.98, 0.2, 0.98, salt, { round: 0.04, chipped: 0.7 }), DARK_STONE, {
    at: [0, 0.09, 0],
  });
  const torus = (r: number, y: number, h: number): Array<[number, number]> =>
    [0, 1, 2, 3, 4].map((i) => {
      const a = (Math.PI * i) / 4 - Math.PI / 2;
      return [r + Math.cos(a) * h * 0.5, y + h / 2 + (Math.sin(a) * h) / 2];
    });
  b.add(
    "stone",
    turnedStone(
      [
        [0.001, 0.18],
        ...torus(0.4, 0.18, 0.12),
        [0.38, 0.32],
        [0.36, 0.36],
        ...torus(0.35, 0.37, 0.08),
        [0.001, 0.45],
      ],
      salt + 1,
    ),
    STONE,
  );
}

/** Drums of a fluted shaft standing on each other from `y`; the last may be broken off. */
export function columnShaft(
  b: SceneryBuilder,
  y: number,
  drums: number,
  high: number,
  salt: number,
  broken = false,
): void {
  for (let i = 0; i < drums; i++) {
    const last = broken && i === drums - 1;
    const r = 0.335 - i * 0.012;
    const drum = turnedStone(shaft(r, r - 0.012, 0, high), salt + i * 3, { sides: 64, flutes: 16 });
    b.add(
      "stone",
      last
        ? bend(drum, (v) => {
            // Snapped: what stood above a slanting, splintered face is gone.
            const top =
              high * 0.55 + v.x * 0.55 + lumps(v.x * 8, 1, v.z * 8, salt) * 0.09 - v.z * 0.2;
            if (v.y > top) v.y = top + (v.y - top) * 0.04;
          })
        : drum,
      i % 2 ? STONE : PALE,
      {
        at: [
          (scatter(i, salt, 1) - 0.5) * 0.025,
          y + i * high,
          (scatter(i, salt, 2) - 0.5) * 0.025,
        ],
        turn: [0, (scatter(i, salt, 3) - 0.5) * 0.12, 0],
      },
    );
  }
}

/** A capital from `y`: a ring, a swelling cushion under leaves, a square slab. */
export function columnCapital(b: SceneryBuilder, y: number, salt: number): void {
  b.add(
    "stone",
    turnedStone(
      [
        [0.001, 0],
        [0.3, 0],
        [0.34, 0.02],
        [0.34, 0.05],
        [0.3, 0.07],
        [0.31, 0.12],
        [0.35, 0.19],
        [0.42, 0.25],
        [0.44, 0.28],
        [0.001, 0.28],
      ],
      salt,
    ),
    PALE,
    { at: [0, y, 0] },
  );
  // Broad leaves curling outwards, one here and there broken off.
  for (let i = 0; i < 12; i++) {
    if (scatter(i, salt, 4) < 0.14) continue;
    const a = (i / 12) * Math.PI * 2;
    const leaf = sculpt(hewn(0.15, 0.24, 0.05, salt + i, { round: 0.02, chipped: 0.2 }), (v) => {
      const t = v.y / 0.24 + 0.5;
      const vein = Math.abs(v.x);
      v.x *= 1.05 - t * t * 0.65;
      v.z += t * t * 0.13 - (vein / 0.075) ** 2 * 0.02;
      if (t > 0.85) v.y -= (t - 0.85) * 0.14;
      return 0.72 + Math.min(1, vein / 0.03) * 0.28;
    });
    b.add("stone", put(leaf, { at: [0, 0.17, 0.3] }), STONE, { at: [0, y, 0], turn: [0, a, 0] });
  }
  b.add("stone", hewn(0.8, 0.13, 0.8, salt + 20, { round: 0.03, chipped: 0.7 }), STONE, {
    at: [0, y + 0.35, 0],
  });
}

/** A twisted cord through these points. */
export function rope(points: readonly Triple[], thick: number): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const long = curve.getLength();
  const steps = Math.min(90, Math.max(8, Math.round(long / (thick * 0.9))));
  const sides = 6;
  const cord = new TubeGeometry(curve, steps, thick, sides);
  const p = cord.getAttribute("position");
  const middle = new Vector3();
  const v = new Vector3();
  // Three strands wound round each other.
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, middle);
    for (let k = 0; k <= sides; k++) {
      const at = i * (sides + 1) + k;
      const twist = Math.cos((k / sides) * Math.PI * 6 - (i / steps) * (long / thick) * 1.3);
      v.fromBufferAttribute(p, at)
        .sub(middle)
        .multiplyScalar(1 + twist * 0.2)
        .add(middle);
      p.setXYZ(at, v.x, v.y, v.z);
    }
  }
  cord.computeVertexNormals();
  return cord;
}

/**
 * Cloth as a sheet of `wide` by `long` hanging down from the origin; `shape`
 * lays each point (its x, and how far down it is) where it hangs and says how
 * much light it gets, 0 to 1. Both sides show.
 */
export function hanging(
  wide: number,
  long: number,
  shape: (v: Vector3, x: number, down: number) => number,
): BufferGeometry[] {
  return [1, -1].map((side) => {
    const sheet = new PlaneGeometry(
      wide,
      long,
      Math.max(6, Math.round(wide / 0.03)),
      Math.max(6, Math.round(long / 0.04)),
    );
    if (side < 0) {
      const index = sheet.getIndex()!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
    }
    return sculpt(sheet, (v) => {
      const light = shape(v, v.x, long / 2 - v.y);
      v.z += side * 0.004;
      return light;
    });
  });
}

/** Straw thrown in a heap of this reach, some of it sticking up. */
export function straw(b: SceneryBuilder, at: Triple, reach: number, n: number, salt: number): void {
  for (let i = 0; i < n; i++)
    b.add(
      "plain",
      tube(0.004, 0.006, 0.12 + scatter(i, salt, 1) * 0.16, 3),
      ["#d8b868", "#a5853f", "#c4a050"][i % 3] as string,
      {
        at: [
          at[0] + (scatter(i, salt, 2) - 0.5) * reach * 2,
          at[1] + scatter(i, salt, 3) * 0.05,
          at[2] + (scatter(i, salt, 4) - 0.5) * reach * 2,
        ],
        turn: [Math.PI / 2 + (scatter(i, salt, 5) - 0.5) * 1.1, 0, scatter(i, salt, 6) * 6.28],
      },
    );
}

/** A bottle standing at the origin of `place`. */
export const bottle = (b: SceneryBuilder, color: string, place: Placement): void => {
  b.add(
    "iron",
    turned(
      [
        [0.001, 0],
        [0.045, 0],
        [0.05, 0.02],
        [0.05, 0.13],
        [0.035, 0.17],
        [0.016, 0.19],
        [0.015, 0.25],
        [0.021, 0.255],
        [0.02, 0.27],
        [0.001, 0.27],
      ],
      14,
    ),
    color,
    place,
  );
  b.add("plain", put(tube(0.013, 0.012, 0.03, 8), { at: [0, 0.28, 0] }), PALE_WOOD, place);
};

/** A tankard: hooped staves and a bent handle. */
export const tankard = (b: SceneryBuilder, at: Triple, turn: number): void => {
  const place: Placement = { at, turn: [0, turn, 0] };
  b.add(
    "iron",
    turned(
      [
        [0.001, 0.005],
        [0.055, 0],
        [0.06, 0.012],
        [0.052, 0.03],
        [0.047, 0.13],
        [0.05, 0.15],
        [0.043, 0.15],
        [0.041, 0.05],
        [0.001, 0.05],
      ],
      18,
    ),
    LIGHT_IRON,
    place,
  );
  for (const y of [0.05, 0.115])
    b.add(
      "iron",
      put(ring(0.05, 0.005, 18), { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] }),
      IRON,
      place,
    );
  b.add(
    "iron",
    put(ring(0.04, 0.008, 12, Math.PI), { at: [0.046, 0.08, 0], turn: [0, 0, -Math.PI / 2] }),
    LIGHT_IRON,
    place,
  );
};

/** A plate with a turned rim, and what is left of a loaf on it. */
export const supper = (b: SceneryBuilder, at: Triple): void => {
  b.add(
    "iron",
    turned(
      [
        [0.001, 0.006],
        [0.075, 0.006],
        [0.088, 0.016],
        [0.125, 0.024],
        [0.128, 0.018],
        [0.08, 0],
      ],
      24,
    ),
    LIGHT_IRON,
    { at },
  );
  b.add(
    "plain",
    sculpt(ball(0.065, 18), (v) => {
      v.x *= 1.35;
      v.y = Math.max(-0.02, v.y * 0.8);
      const cut = Math.abs(Math.sin(v.x * 42));
      if (v.y > 0.02) v.y -= (1 - cut) * 0.01;
      return 0.6 + cut * 0.4;
    }),
    "#b0743a",
    { at: [at[0] - 0.02, at[1] + 0.035, at[2]], turn: [0, 0.5, 0] },
  );
};

/** A knife lying on its side, its point along +z. */
export const knife = (b: SceneryBuilder, place: Placement): void => {
  b.add(
    "iron",
    bend(hewn(0.034, 0.008, 0.2, 3, { round: 0.003, rough: 0, chipped: 0 }), (v) => {
      const t = v.z / 0.2 + 0.5;
      if (v.x > 0) v.x *= 1 - t ** 3;
      v.z += 0.1;
    }),
    LIGHT_IRON,
    place,
  );
  b.add("wood", put(limb(0.014, 0.011, 0.1, 8), { turn: [Math.PI / 2, 0, 0] }), "#5a3824", place);
};
