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

/** A crate `s` across: boards on every side, a frame over them, nails at the corners. */
export function nailedCrate(
  b: SceneryBuilder,
  s: number,
  place: Placement,
  salt: number,
  open = false,
): void {
  const h = s / 2;
  // Dark inside, seen between the boards.
  const deep = s * (open ? 0.6 : 0.93);
  b.add(
    "plain",
    put(box(s * 0.93, deep, s * 0.93), { at: [0, deep / 2 - s * 0.465, 0] }),
    "#1a1114",
    place,
  );
  // Straps of iron round the corners, bent over the frame.
  const strap = s * 0.2;
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      for (const y of [-1, 1]) {
        const at = (dx: number, dy: number, dz: number): Triple => [
          x * (h + 0.034 - dx),
          y * (h - 0.05 - dy),
          z * (h + 0.034 - dz),
        ];
        b.add("iron", put(box(strap, 0.05, 0.01), { at: at(strap / 2, 0, 0) }), IRON, place);
        b.add("iron", put(box(0.01, 0.05, strap), { at: at(0, 0, strap / 2) }), IRON, place);
        nail(b, { at: at(strap * 0.75, 0, -0.004), scale: 1.2 }, place);
        nail(b, { at: at(-0.004, 0, strap * 0.75), scale: 1.2 }, place);
      }
  // Rope handles on two sides, knotted through the boards.
  if (s > 0.6)
    for (const x of [-1, 1]) {
      const out = h + 0.03;
      const grip: Triple[] = [
        [x * out, 0.07, -0.13],
        [x * (out + 0.035), 0.01, -0.09],
        [x * (out + 0.045), -0.05, 0],
        [x * (out + 0.035), 0.01, 0.09],
        [x * out, 0.07, 0.13],
      ];
      b.add("cloth", rope(grip, 0.016), "#a98a58", place);
      for (const z of [-0.13, 0.13])
        b.add("cloth", put(ball(0.027, 9), { at: [x * out, 0.07, z] }), "#a98a58", place);
    }
  const sides: Array<[number, number, number]> = [
    [0, 0, 0],
    [0, Math.PI / 2, 0],
    [0, Math.PI, 0],
    [0, -Math.PI / 2, 0],
    ...(open ? [] : [[-Math.PI / 2, 0, 0] as [number, number, number]]),
  ];
  const frame = s * 0.13;
  sides.forEach((turn, side) => {
    const n = 4;
    const wide = (s - 0.02) / n;
    const on = (g: BufferGeometry, x: number, y: number, z: number, spin = 0) =>
      put(put(g, { at: [x, y, z], turn: [0, 0, spin] }), { turn });
    for (let i = 0; i < n; i++) {
      const seed = salt * 31 + side * 7 + i;
      const sunk = (scatter(i, seed, 832) - 0.5) * 0.014;
      b.add(
        "wood",
        on(
          plank(wide - 0.012, s - 0.03, 0.035, seed),
          (i - (n - 1) / 2) * wide,
          0,
          h - 0.02 + sunk,
        ),
        boardColor(i, seed),
        place,
      );
    }
    const top = side === 4;
    for (const end of [-1, 1]) {
      // Rails across the boards.
      b.add(
        "wood",
        on(
          plank(frame, s + 0.02, 0.04, salt + side * 3 + end),
          0,
          end * (h - frame / 2),
          h + 0.014,
          Math.PI / 2,
        ),
        boardColor(end + 2, salt + side),
        place,
      );
      if (!top)
        b.add(
          "wood",
          on(
            plank(frame, s - frame * 2, 0.036, salt + side * 5 + end),
            end * (h - frame / 2),
            0,
            h + 0.012,
          ),
          boardColor(end + 5, salt + side),
          place,
        );
      for (let i = 0; i < n; i++)
        nail(
          b,
          {
            at: new Vector3((i - (n - 1) / 2) * wide + 0.015, end * (h - frame / 2), h + 0.036)
              .applyEuler(new Euler(...turn))
              .toArray(),
          },
          place,
        );
    }
    // A brace on two of the sides.
    if (!top && side % 2 === 0)
      b.add(
        "wood",
        on(
          plank(frame * 0.9, (s - frame * 2) * 1.32, 0.03, salt + side),
          0,
          0,
          h + 0.01,
          Math.PI / 4,
        ),
        OAK,
        place,
      );
  });
}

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

/** A chest: boards bound with iron straps, a barrelled lid, a lock. */
export function boundChest(b: SceneryBuilder, open: boolean, gold: boolean): void {
  const salt = gold ? 77 : 71;
  const metal = gold ? GOLD : LIGHT_IRON;
  const wood = (i: number) =>
    gold ? ["#8a3a34", "#7c332f", "#94443a"][i % 3]! : boardColor(i, salt);
  const [wide, high, deep] = [0.88, 0.38, 0.54];
  const flat = (g: BufferGeometry) => put(g, { turn: [0, 0, Math.PI / 2] });
  b.add("plain", box(wide - 0.06, open ? 0.06 : high, deep - 0.06), "#1a1114", {
    at: [0, open ? 0.06 : 0.22, 0],
  });
  for (let i = 0; i < 3; i++) {
    const y = 0.09 + i * 0.126;
    for (const z of [-1, 1])
      b.add("wood", flat(plank(0.122, wide, 0.04, salt + i + z * 5)), wood(i + z + 1), {
        at: [0, y, z * (deep / 2 - 0.02)],
      });
    for (const x of [-1, 1])
      b.add("wood", flat(plank(0.122, deep - 0.05, 0.04, salt + i + x * 9)), wood(i + x + 2), {
        at: [x * (wide / 2 - 0.02), y, 0],
        turn: [0, Math.PI / 2, 0],
      });
  }
  // The lid: boards laid in an arc over two rounded ends.
  const lid: Placement = open
    ? { at: [0, 0.41, -deep / 2 + 0.01], turn: [-1.85, 0, 0] }
    : { at: [0, 0.41, -deep / 2 + 0.01] };
  const r = deep / 2;
  const n = 7;
  const arc = (i: number) => (Math.PI * (i + 0.5)) / n;
  const rise = 0.78;
  for (let i = 0; i < n; i++) {
    const a = arc(i);
    b.add(
      "wood",
      put(flat(plank(((Math.PI * r) / n) * 0.97, wide, 0.035, salt + 20 + i)), {
        turn: [Math.PI / 2 - a - Math.PI / 2, 0, 0],
        at: [0, Math.sin(a) * r * rise, r + Math.cos(a) * r],
      }),
      wood(i),
      lid,
    );
  }
  const strap = (x: number, thick: number) => {
    for (let i = 0; i < n * 2; i++) {
      const a = (Math.PI * (i + 0.5)) / (n * 2);
      const o = r + 0.026;
      b.add(
        "iron",
        put(
          hewn(0.075, 0.016, ((Math.PI * o) / (n * 2)) * 1.12, i, {
            round: 0.004,
            rough: 0,
            chipped: 0,
            plain: true,
          }),
          {
            turn: [Math.PI / 2 - a, 0, 0],
            at: [x, Math.sin(a) * o * rise + 0.004, r + Math.cos(a) * o],
          },
        ),
        metal,
        lid,
      );
      if (i % 3 === 1)
        nail(
          b,
          {
            at: [x, Math.sin(a) * (o + 0.01) * rise + 0.004, r + Math.cos(a) * (o + 0.01)],
            scale: 1.2,
          },
          lid,
        );
    }
    b.add("iron", box(0.075, high - 0.02, thick), metal, { at: [x, 0.21, deep / 2 + 0.008] });
    for (const y of [0.08, 0.2, 0.34]) nail(b, { at: [x, y, deep / 2 + 0.018], scale: 1.2 }, {});
  };
  for (const x of [-0.3, 0.3]) strap(x, 0.02);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const [cx, cz] = [x * (wide / 2 - 0.018), z * (deep / 2 - 0.018)];
      b.add("iron", box(0.05, high + 0.01, 0.05), metal, { at: [cx, 0.21, cz] });
      // Feet, and flat caps over the corners with a rivet in each arm.
      b.add("iron", put(ball(0.04, 12), { scale: [1, 0.8, 1] }), metal, { at: [cx, 0.02, cz] });
      for (const y of [0.075, 0.355]) {
        b.add("iron", box(0.13, 0.06, 0.012), metal, {
          at: [cx - x * 0.05, y, z * (deep / 2 + 0.01)],
        });
        nail(b, { at: [cx - x * 0.085, y, z * (deep / 2 + 0.018)], scale: 1.1 }, {});
      }
    }
    // A ring to lift it by.
    b.add("iron", box(0.014, 0.08, 0.07), metal, { at: [x * (wide / 2 + 0.006), 0.27, 0] });
    b.add("iron", ring(0.058, 0.0105, 18), IRON, {
      at: [x * (wide / 2 + 0.028), 0.225, 0],
      turn: [0, Math.PI / 2, x * 0.2],
    });
  }
  for (const z of [-1, 1])
    b.add("iron", box(wide + 0.02, 0.035, 0.03), metal, { at: [0, 0.03, z * (deep / 2)] });
  if (open) return;
  b.add(
    "iron",
    hewn(0.15, 0.17, 0.035, 5, { round: 0.012, rough: 0, chipped: 0, plain: true }),
    GOLD,
    { at: [0, 0.35, deep / 2 + 0.024] },
  );
  b.add("plain", put(tube(0.016, 0.016, 0.01, 10), { turn: [Math.PI / 2, 0, 0] }), "#120c10", {
    at: [0, 0.355, deep / 2 + 0.044],
  });
  b.add("plain", box(0.014, 0.045, 0.008), "#120c10", { at: [0, 0.33, deep / 2 + 0.043] });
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
