/**
 * Things of wood and iron, put together the way a carpenter or a cooper
 * would: board by board, stave by stave, with hoops and nails.
 */
import { BufferGeometry, Euler, Vector3 } from "three";
import {
  ball,
  bend,
  box,
  hewn,
  limb,
  put,
  ring,
  rock,
  scatter,
  tube,
  type Placement,
  type Triple,
} from "../shapes.ts";
import { rope } from "./craft.ts";
import {
  DARK_OAK,
  GOLD,
  IRON,
  LIGHT_IRON,
  OAK,
  PALE_WOOD,
  grained,
  type SceneryBuilder,
} from "./scenery.ts";

/** Weathered boards: near one another, no two the same. */
const BOARDS = ["#a8764a", "#b5834f", "#94653f", "#a57d58", "#8a5d3c"] as const;
export const boardColor = (i: number, salt: number): string =>
  BOARDS[Math.floor(scatter(i, salt, 831) * BOARDS.length)] as string;

/** A sawn board along y, a little bowed. */
const plank = (wide: number, long: number, thick: number, salt: number): BufferGeometry =>
  grained(
    bend(
      hewn(wide, long, thick, salt, { round: 0.011, rough: 0.004, chipped: 0.22, plain: true }),
      (v) => {
        v.z += (v.x / wide) ** 2 * thick * 0.25;
        v.x += Math.sin(v.y * 2.4 + salt) * 0.006;
      },
    ),
  );

const nail = (b: SceneryBuilder, geometry: Placement, outer: Placement): void =>
  void b.add("iron", put(rock(0.016), geometry), LIGHT_IRON, outer);

/** How far out the staves stand at a height of the barrel, 0 to 1. */
const belly = (t: number): number => 0.268 + 0.095 * Math.sin(Math.PI * t) ** 0.85;

/** A barrel made of staves, held by iron hoops, with a sunken lid and a bung. */
export function stavedBarrel(
  b: SceneryBuilder,
  x: number,
  z: number,
  scale: number,
  salt: number,
): void {
  const place: Placement = { at: [x, 0, z], scale, turn: [0, salt * 1.3 + x, 0] };
  const high = 0.9;
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const seed = salt * 41 + i;
    const cut = 1 + (scatter(i, seed, 841) - 0.5) * 0.025;
    const stave = bend(
      hewn(1, high * cut, 0.045, seed, { round: 0.012, rough: 0.003, chipped: 0.12, plain: true }),
      (v) => {
        const t = Math.min(1, Math.max(0, v.y / high + 0.5));
        const r = belly(t) + v.z + (scatter(i, seed, 842) - 0.5) * 0.008;
        // As wide as its share of the round, less a hair's gap.
        const turn = v.x * ((Math.PI * 2) / n) * 0.955;
        v.set(Math.sin(turn) * r, v.y + high / 2, Math.cos(turn) * r);
      },
    );
    b.add("wood", put(grained(stave), { turn: [0, a, 0] }), boardColor(i, seed), place);
  }
  b.add("plain", tube(0.25, 0.25, 0.8, 16), "#1a1114", { ...place, at: [x, 0.42 * scale, z] });
  for (let i = 0; i < 4; i++) {
    const at = (i - 1.5) * 0.125;
    const long = 2 * Math.sqrt(0.262 ** 2 - (Math.abs(at) - 0.03) ** 2);
    b.add(
      "wood",
      put(plank(0.12, long, 0.03, salt * 13 + i), {
        turn: [-Math.PI / 2, 0, 0],
        at: [at, 0.845, 0],
      }),
      boardColor(i, salt + 50),
      place,
    );
  }
  for (const [t, wide] of [
    [0.09, 0.055],
    [0.29, 0.045],
    [0.71, 0.045],
    [0.91, 0.055],
  ] as const) {
    const low = belly(t - wide / 2 / high) + 0.031;
    const top = belly(t + wide / 2 / high) + 0.031;
    b.add("iron", put(tube(top, low, wide, 30), { at: [0, t * high, 0] }), IRON, place);
    // Rolled edges, and the end of the band riveted over its beginning.
    for (const [r, y] of [
      [low, -wide / 2],
      [top, wide / 2],
    ] as const)
      b.add(
        "iron",
        put(ring(r - 0.001, 0.0055, 30), { turn: [Math.PI / 2, 0, 0], at: [0, t * high + y, 0] }),
        LIGHT_IRON,
        place,
      );
    const a = scatter(salt, Math.round(t * 10), 843) * 6;
    for (const side of [-0.05, 0.05])
      nail(
        b,
        {
          at: [Math.sin(a + side) * (low + 0.002), t * high, Math.cos(a + side) * (low + 0.002)],
          scale: 1.3,
        },
        place,
      );
  }
  b.add("wood", put(tube(0.03, 0.026, 0.03, 10), { at: [0.1, 0.87, 0.04] }), PALE_WOOD, place);
}

/** A torch in a ring: a wrapped, charred head on a rough shaft. */
export function boundTorch(b: SceneryBuilder, y: number, z: number, lean: number): void {
  const place: Placement = { at: [0, y, z], turn: [lean, 0, 0] };
  b.add("wood", put(limb(0.036, 0.026, 0.46, 9), { at: [0, 0.16, 0] }), DARK_OAK, place);
  // Rags soaked in pitch, bound with wire.
  b.add(
    "wood",
    bend(tube(0.07, 0.05, 0.17, 12), (v) => {
      const k = 1 + Math.sin(v.y * 90 + Math.atan2(v.z, v.x) * 2) * 0.06;
      v.x *= k;
      v.z *= k;
    }),
    "#4a3428",
    { at: [0, y + 0.2, z + lean * 0.2], turn: [lean, 0, 0] },
  );
  for (const at of [0.13, 0.19, 0.25])
    b.add(
      "iron",
      put(ring(0.064, 0.007, 14), { turn: [Math.PI / 2, 0, 0], at: [0, at, 0] }),
      IRON,
      place,
    );
  b.add("iron", put(ring(0.075, 0.017, 16), { turn: [Math.PI / 2, 0, 0] }), LIGHT_IRON, {
    at: [0, y + 0.02, z],
  });
  b.add("glow", put(ball(0.06, 9), { scale: [1, 0.8, 1] }), "#ff9a3a", {
    at: [0, y + 0.29, z + lean * 0.27],
  });
}

/** A table top: boards side by side, over two battens. */
export function boardedTop(
  b: SceneryBuilder,
  wide: number,
  deep: number,
  y: number,
  salt: number,
): void {
  const n = 5;
  for (let i = 0; i < n; i++)
    b.add(
      "wood",
      put(
        plank(deep / n - 0.006, wide * (1 + (scatter(i, salt, 851) - 0.5) * 0.03), 0.05, salt + i),
        {
          turn: [0, 0, Math.PI / 2],
        },
      ),
      boardColor(i, salt),
      {
        at: [0, y + (scatter(i, salt, 852) - 0.5) * 0.008, (i - (n - 1) / 2) * (deep / n)],
        turn: [-Math.PI / 2, 0, 0],
      },
    );
  for (const x of [-1, 1]) {
    b.add("wood", box(0.09, 0.05, deep - 0.04), DARK_OAK, { at: [x * wide * 0.38, y - 0.045, 0] });
    for (let i = 0; i < n; i++)
      nail(b, { at: [x * wide * 0.38, y + 0.03, (i - (n - 1) / 2) * (deep / n)] }, {});
  }
}

/** A stave fallen from a barrel, standing on its end at the origin. */
export const stave = (salt: number): BufferGeometry =>
  put(
    grained(
      bend(
        hewn(0.13, 0.86, 0.035, salt, { round: 0.01, rough: 0.004, chipped: 0.4, plain: true }),
        (v) => {
          v.z += 0.075 * (1 - (v.y / 0.43) ** 2);
          v.x *= 1 - 0.22 * (v.y / 0.43) ** 2;
        },
      ),
    ),
    { at: [0, 0.43, 0] },
  );
