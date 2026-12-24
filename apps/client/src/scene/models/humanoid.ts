/**
 * People, goblins and skeletons: one skeleton of bones, dressed from a
 * `FigureSpec`. The proportions are those of anime heroes, near an adult's (a
 * slightly large head, long legs, large eyes), about 1.9 scene units tall; the figure faces +z, its right hand at -x.
 */
import { BoxGeometry } from "three";
import type { FigureSpec } from "../appearance.ts";
import { RigBuilder, type FigureInk, type Rig, type Weights } from "../rig.ts";
import { ball, bend, box, cone, limb, put, ring, scatter, tube, turned } from "../shapes.ts";

const LEATHER = "#5a3b25";
const DARK_LEATHER = "#3a271a";
const STEEL = "#6a7078";
const DARK_STEEL = "#545a62";
const CHAIN = "#60666e";
const METALS = new Set([STEEL, DARK_STEEL, CHAIN]);
/** The cold light in an empty eye socket. */
const DEAD_EYES = "#4fa892";
const LINEN = "#cfc1a6";
const TROUSERS = "#4a4038";

/** Where the joints are, in scene units. */
export const HIP_HEIGHT = 0.93;
const THIGH = 0.43;
const SHIN = 0.42;
const SHOULDER = 0.2;
const UPPER_ARM = 0.27;
const FOREARM = 0.26;

function skeleton(b: RigBuilder, head: number): void {
  b.size("head", head).size("tail", head);
  b.bone("hips", null, 0, HIP_HEIGHT, 0);
  b.bone("chest", "hips", 0, 0.16, 0);
  b.bone("head", "chest", 0, 0.42, 0);
  for (const [side, x] of [
    ["R", -1],
    ["L", 1],
  ] as const) {
    b.bone(`arm${side}`, "chest", SHOULDER * x, 0.31, 0);
    b.bone(`fore${side}`, `arm${side}`, 0, -UPPER_ARM, 0);
    b.bone(`hand${side}`, `fore${side}`, 0, -FOREARM, 0);
    b.bone(`thigh${side}`, "hips", 0.1 * x, -0.04, 0);
    b.bone(`shin${side}`, `thigh${side}`, 0, -THIGH, 0);
    b.bone(`foot${side}`, `shin${side}`, 0, -SHIN, 0);
  }
  b.bone("cape", "chest", 0, 0.3, -0.13);
  b.bone("capeLow", "cape", 0, -0.42, 0);
  b.bone("tail", "head", 0, 0.3 * head, -0.24 * head);
  // Things stowed: on the back, at the belt.
  b.bone("back", "chest", 0, 0.12, -0.2);
  b.bone("belt", "hips", 0.2, 0, 0);
}

const SIDES = [
  ["R", -1],
  ["L", 1],
] as const;

/** A skirt or a robe: the hem goes with the legs, a long one nearly all the way. */
const hem =
  (length: number): Weights =>
  (v) => {
    const down = Math.min(1, Math.max(0, -v.y / length));
    const left = 0.5 + Math.max(-0.5, Math.min(0.5, v.x * 3));
    const legs = down * (length > 0.6 ? 0.85 : 0.62);
    return [
      ["hips", 1 - legs],
      ["thighL", legs * left],
      ["thighR", legs * (1 - left)],
    ];
  };

/** `open`: how far it stands open in front, in radians either side: a coat over the trousers. */
function skirt(
  b: RigBuilder,
  color: string,
  trim: string,
  length: number,
  wide: number,
  open = 0,
): void {
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    profile.push([wide * (0.62 + 0.38 * t ** 0.8) + (i % 2 ? 0.006 : 0), -t * length + 0.05]);
  }
  profile.reverse();
  // A wide closed one is deep enough for the knees.
  const deep = wide > 0.3 && open === 0 ? 0.96 : 0.82;
  b.add("hips", turned(profile, 16, open), color, { scale: [1, 1, deep], weights: hem(length) });
  const border = [
    [wide * 1.0, -length + 0.05],
    [wide * 0.99, -length + 0.1],
  ] as const;
  b.add("hips", turned(border, 16, open), trim, {
    scale: [1.03, 1, deep + 0.03],
    weights: hem(length),
  });
  if (open === 0) return;
  // The border runs up both sides of the opening.
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5;
      const r = wide * (0.62 + 0.38 * t ** 0.8) * 1.02;
      const a = side * (open + 0.05);
      b.add("hips", box(0.035, length / 5 + 0.012, 0.012), trim, {
        at: [Math.sin(a) * r, 0.05 - t * length, Math.cos(a) * r * 0.82],
        turn: [-0.12, a, 0],
        weights: hem(length),
      });
    }
}

function torso(b: RigBuilder, color: string, puff = 1): void {
  b.add(
    "chest",
    turned(
      [
        [0.001, -0.17],
        [0.135, -0.16],
        [0.125, -0.06],
        [0.145, 0.05],
        [0.18, 0.17],
        [0.185, 0.25],
        [0.15, 0.33],
        [0.06, 0.38],
        [0.001, 0.385],
      ],
      14,
    ),
    color,
    { scale: [puff, 1, 0.74 * puff] },
  );
}

function limbs(
  b: RigBuilder,
  look: { arm: string; fore: string; hand: string; thigh: string; shin: string; foot: string },
  thick = 1,
): void {
  for (const [s] of SIDES) {
    b.add(`arm${s}`, limb(0.066 * thick, 0.05 * thick, UPPER_ARM), look.arm);
    b.add(`fore${s}`, limb(0.052 * thick, 0.042 * thick, FOREARM), look.fore);
    b.add(`hand${s}`, ball(0.052 * thick, 9), look.hand, { scale: [0.8, 1.15, 1] });
    b.add(`thigh${s}`, limb(0.088 * thick, 0.066 * thick, THIGH), look.thigh);
    b.add(`shin${s}`, limb(0.07 * thick, 0.052 * thick, SHIN), look.shin);
    b.add(
      `foot${s}`,
      bend(box(0.115, 0.1, 0.25), (v) => {
        if (v.y > 0 && v.z > 0) v.y -= 0.045;
        if (v.z > 0) v.x *= 0.85;
      }),
      look.foot,
      { at: [0, -0.012, 0.045] },
    );
  }
}

/** Tall boots with a turned cuff and a strap. */
function boots(b: RigBuilder, color: string): void {
  for (const [s] of SIDES) {
    b.add(`shin${s}`, limb(0.086, 0.064, 0.34, 10), color, { at: [0, -0.04, 0] });
    b.add(`shin${s}`, tube(0.105, 0.088, 0.08, 10), "#6e5038", { at: [0, -0.05, 0] });
    b.add(`shin${s}`, ring(0.074, 0.013, 12), DARK_LEATHER, {
      at: [0, -0.27, 0.004],
      turn: [Math.PI / 2, 0, 0],
    });
    b.add(`foot${s}`, box(0.13, 0.1, 0.13), color, { at: [0, 0, 0] });
  }
}

/** A short cape over the shoulders, edged; `hood`: one lies folded on the back. */
function mantle(b: RigBuilder, color: string, trim: string, length: number, hood: boolean): void {
  const at = (t: number): [number, number] => [0.1 + 0.19 * t ** 0.75, 0.37 - length * t];
  const cloth = turned([at(1), at(0.75), at(0.5), at(0.25), at(0)], 16, 0.2);
  b.add("chest", cloth, color, { scale: [1.02, 1, 0.86] });
  b.add("chest", turned([at(1), at(0.86)], 16, 0.2), trim, { scale: [1.05, 1, 0.89] });
  b.add("chest", ball(0.03, 8), "#e6c25a", { at: [0, 0.33, 0.125] });
  if (!hood) return;
  b.add("chest", ring(0.115, 0.045, 14), color, {
    at: [0, 0.375, -0.02],
    turn: [Math.PI / 2 + 0.3, 0, 0],
  });
  b.add("chest", cone(0.12, 0.24, 9), color, {
    at: [0, 0.27, -0.17],
    turn: [Math.PI + 0.25, 0, 0],
    scale: [1, 1, 0.5],
  });
}

function gloves(b: RigBuilder, color: string): void {
  for (const [s] of SIDES) {
    b.add(`hand${s}`, ball(0.056, 9), color, { scale: [0.82, 1.15, 1] });
    b.add(`fore${s}`, tube(0.064, 0.05, 0.12, 9), color, { at: [0, -0.2, 0] });
  }
}

// --- heads ---------------------------------------------------------------------

function skull(width: number, chin: number) {
  return bend(ball(0.25, 18), (v) => {
    v.x *= width;
    // The jaw narrows to the chin; the back of the head stays round.
    if (v.y < 0.02) {
      const t = Math.min(1, (0.02 - v.y) / 0.25);
      v.x *= 1 - t * t * chin;
      if (v.z > 0) v.z *= 1 - t * 0.12;
    }
    v.z *= 0.94;
  });
}

function eyes(b: RigBuilder, iris: string, brow: string): void {
  for (const [, x] of SIDES) {
    const turn = [0.02, x * 0.4, 0] as const;
    b.add("head", ball(1, 10), "#fbfaff", {
      at: [x * 0.094, 0.2, 0.205],
      scale: [0.056, 0.078, 0.016],
      turn,
      line: false,
      glow: 0.12,
    });
    b.add("head", ball(1, 10), iris, {
      at: [x * 0.091, 0.193, 0.217],
      scale: [0.04, 0.066, 0.012],
      turn,
      line: false,
      glow: 0.2,
    });
    b.add("head", ball(1, 8), "#1a1220", {
      at: [x * 0.091, 0.196, 0.226],
      scale: [0.018, 0.036, 0.008],
      turn,
      line: false,
    });
    b.add("head", ball(1, 6), "#ffffff", {
      at: [x * 0.091 - 0.013, 0.22, 0.231],
      scale: [0.012, 0.015, 0.006],
      glow: 0.7,
      line: false,
    });
    b.add("head", box(0.108, 0.02, 0.02), "#1f1620", {
      at: [x * 0.095, 0.272, 0.206],
      turn: [0, x * 0.4, x * -0.12],
      line: false,
    });
    b.add("head", box(0.09, 0.016, 0.016), brow, {
      at: [x * 0.092, 0.316, 0.207],
      turn: [0, x * 0.38, x * -0.16],
      line: false,
    });
  }
  b.add("head", box(0.05, 0.01, 0.01), "#a0504a", { at: [0, 0.088, 0.216], line: false });
  b.add("head", ball(0.016, 6), "#e0a48c", { at: [0, 0.145, 0.232], line: false });
}

/** The skull cap of hair: open at the face, down to the nape. */
function cap(b: RigBuilder, color: string, size = 1): void {
  b.add(
    "head",
    bend(ball(0.283 * size, 18), (v) => {
      // Cut away in front, below the fringe.
      if (v.z > 0.03 && v.y < 0.1) {
        v.z = 0.03 + (v.z - 0.03) * 0.2;
        v.x *= 0.93;
      }
      if (v.y < -0.12) v.y = -0.12 + (v.y + 0.12) * 0.4;
    }),
    color,
    { at: [0, 0.225, -0.026] },
  );
}

function fringe(b: RigBuilder, color: string, locks: number, length: number, slant = 0): void {
  for (let i = 0; i < locks; i++) {
    const t = locks === 1 ? 0 : i / (locks - 1) - 0.5;
    const a = t * 1.9;
    const l = length * 0.82 * (1 + Math.abs(t) * 0.5) * (i % 2 ? 0.8 : 1);
    b.add("head", cone(0.075, l, 6), color, {
      at: [Math.sin(a) * 0.235, 0.415 - l * 0.36, Math.cos(a) * 0.212 - 0.004],
      turn: [Math.PI - 0.22, -a, slant + t * 0.5],
      scale: [1, 1, 0.5],
    });
  }
}

const HAIR: Readonly<Record<string, (b: RigBuilder, color: string) => void>> = {
  bald: () => undefined,
  short(b, c) {
    cap(b, c, 0.985);
    fringe(b, c, 5, 0.13, 0.15);
  },
  swept(b, c) {
    cap(b, c);
    fringe(b, c, 5, 0.22, 0.5);
    for (let i = 0; i < 4; i++)
      b.add("head", cone(0.09, 0.26, 6), c, {
        at: [0.14 - i * 0.09, 0.36 - Math.abs(i - 1.5) * 0.03, -0.22],
        turn: [-2.1, 0, (i - 1.5) * 0.35],
      });
  },
  spiky(b, c) {
    cap(b, c);
    fringe(b, c, 6, 0.2);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const back = Math.cos(a) < 0 ? 0.35 : 0;
      b.add("head", cone(0.085, 0.27, 6), c, {
        at: [Math.sin(a) * 0.17, 0.44 - back * 0.25, Math.cos(a) * 0.15 - 0.05],
        turn: [Math.cos(a) * 0.75 - back, 0, -Math.sin(a) * 0.8],
      });
    }
    b.add("head", cone(0.09, 0.26, 6), c, { at: [0, 0.54, -0.05], turn: [-0.3, 0, 0] });
  },
  bob(b, c) {
    cap(b, c, 1.02);
    fringe(b, c, 6, 0.19);
    for (const [, x] of SIDES)
      b.add("head", limb(0.075, 0.055, 0.24, 8), c, {
        at: [x * 0.225, 0.24, 0.02],
        scale: [0.6, 1, 1.3],
      });
    b.add("head", limb(0.16, 0.15, 0.2, 10), c, { at: [0, 0.16, -0.13], scale: [1.3, 1, 0.7] });
  },
  long(b, c) {
    cap(b, c, 1.02);
    fringe(b, c, 6, 0.21, 0.1);
    for (const [, x] of SIDES)
      b.add("head", limb(0.06, 0.02, 0.42, 7), c, {
        at: [x * 0.225, 0.22, 0.06],
        scale: [0.7, 1, 1],
      });
    b.add("tail", limb(0.17, 0.09, 0.72, 10), c, { at: [0, -0.06, 0.06], scale: [1.15, 1, 0.5] });
  },
  ponytail(b, c) {
    cap(b, c);
    fringe(b, c, 5, 0.2, 0.25);
    b.add("tail", ball(0.075, 8), c, { at: [0, 0.03, 0] });
    b.add("tail", limb(0.085, 0.02, 0.6, 8), c, { at: [0, 0.02, -0.03], turn: [0.35, 0, 0] });
  },
  bun(b, c) {
    cap(b, c);
    fringe(b, c, 5, 0.14);
    b.add("head", ball(0.115, 10), c, { at: [0, 0.4, -0.23] });
    for (const [, x] of SIDES)
      b.add("head", limb(0.03, 0.008, 0.22, 6), c, { at: [x * 0.23, 0.24, 0.08] });
  },
};

export const HAIR_STYLES: readonly string[] = Object.keys(HAIR);

function personHead(b: RigBuilder, spec: FigureSpec, covered: boolean): void {
  const face = spec.face ?? { hair: "short", hairColor: "#5c4028", eyes: "#5a4030" };
  b.add("head", skull(0.96, 0.42), spec.skin, { at: [0, 0.21, 0], glow: 0.07 });
  b.add("head", tube(0.062, 0.075, 0.14, 9), spec.skin, { at: [0, -0.02, -0.01] });
  for (const [, x] of SIDES)
    b.add("head", ball(0.05, 8), spec.skin, { at: [x * 0.24, 0.17, -0.01], scale: [0.45, 1, 0.7] });
  eyes(b, face.eyes, face.hairColor);
  if (!covered) (HAIR[face.hair] ?? HAIR.short)?.(b, face.hairColor);
}

function goblinHead(b: RigBuilder, spec: FigureSpec): void {
  b.add("head", skull(1.12, 0.5), spec.skin, { at: [0, 0.2, 0] });
  b.add("head", tube(0.06, 0.07, 0.12, 8), spec.skin, { at: [0, -0.02, 0] });
  for (const [, x] of SIDES) {
    b.add("head", cone(0.085, 0.46, 7), spec.skin, {
      at: [x * 0.43, 0.27, -0.05],
      turn: [-0.15, 0, x * -1.25],
      scale: [1, 1, 0.45],
    });
    b.add("head", ball(1, 9), "#d2d653", {
      at: [x * 0.105, 0.22, 0.212],
      scale: [0.062, 0.043, 0.02],
      turn: [0, x * 0.4, x * 0.25],
      glow: 0.5,
    });
    b.add("head", ball(1, 6), "#1c1408", {
      at: [x * 0.1, 0.218, 0.23],
      scale: [0.016, 0.04, 0.008],
    });
    b.add("head", box(0.13, 0.034, 0.05), spec.skin, {
      at: [x * 0.1, 0.272, 0.21],
      turn: [0, x * 0.3, x * 0.32],
    });
    b.add("head", cone(0.016, 0.06, 5), "#f2ead2", { at: [x * 0.06, 0.095, 0.212] });
  }
  b.add("head", cone(0.055, 0.2, 7), spec.skin, { at: [0, 0.155, 0.29], turn: [1.9, 0, 0] });
  b.add("head", box(0.17, 0.016, 0.014), "#3c1c14", { at: [0, 0.075, 0.208] });
}

function boneHead(b: RigBuilder, spec: FigureSpec): void {
  b.add(
    "head",
    bend(ball(0.235, 16), (v) => {
      if (v.y < -0.03) v.x *= 0.74;
      if (v.y < -0.13) v.y = -0.13;
    }),
    spec.skin,
    { at: [0, 0.25, 0] },
  );
  b.add("head", box(0.2, 0.07, 0.16), spec.skin, { at: [0, 0.075, 0.09] });
  for (const [, x] of SIDES) {
    b.add("head", ball(1, 9), "#17110f", {
      at: [x * 0.09, 0.225, 0.2],
      scale: [0.064, 0.066, 0.034],
      turn: [0, x * 0.3, 0],
    });
    b.add("head", ball(0.024, 7), DEAD_EYES, { at: [x * 0.09, 0.22, 0.232], glow: 0.7 });
  }
  b.add("head", cone(0.03, 0.06, 4), "#17110f", { at: [0, 0.15, 0.215] });
  for (let i = 0; i < 5; i++)
    b.add("head", box(0.008, 0.045, 0.01), "#4a4034", { at: [(i - 2) * 0.034, 0.1, 0.172] });
  b.add("head", limb(0.03, 0.03, 0.1, 6), spec.skin, { at: [0, 0.06, -0.02] });
}

function boneBody(b: RigBuilder, spec: FigureSpec): void {
  const bone = spec.skin;
  b.add("hips", put(ring(0.11, 0.036, 12), { turn: [Math.PI / 2, 0, 0] }), bone, {
    scale: [1.15, 1.3, 0.8],
  });
  b.add("chest", limb(0.034, 0.034, 0.44, 7), bone, { at: [0, 0.32, -0.045] });
  for (let i = 0; i < 4; i++)
    b.add("chest", ring(0.15 - Math.abs(i - 1) * 0.016, 0.019, 14), bone, {
      at: [0, 0.27 - i * 0.082, 0],
      turn: [Math.PI / 2 + 0.16, 0, 0],
      scale: [1.08, 0.78, 1],
    });
  b.add("chest", box(0.035, 0.25, 0.02), bone, { at: [0, 0.17, 0.115] });
  b.add("chest", limb(0.026, 0.026, 0.36, 6), bone, {
    at: [0.18, 0.33, 0.02],
    turn: [0, 0, -Math.PI / 2],
  });
  for (const [s] of SIDES) {
    b.add(`arm${s}`, limb(0.034, 0.028, UPPER_ARM, 7), bone);
    b.add(`arm${s}`, ball(0.046, 7), bone);
    b.add(`fore${s}`, limb(0.03, 0.022, FOREARM, 7), bone);
    b.add(`hand${s}`, ball(0.042, 7), bone, { scale: [0.7, 1.2, 1] });
    b.add(`thigh${s}`, limb(0.042, 0.034, THIGH, 7), bone);
    b.add(`shin${s}`, limb(0.038, 0.026, SHIN, 7), bone);
    b.add(`shin${s}`, ball(0.048, 7), bone);
    b.add(`foot${s}`, box(0.085, 0.05, 0.21), bone, { at: [0, -0.035, 0.05] });
  }
}

// --- clothes -------------------------------------------------------------------

function belt(b: RigBuilder, buckle: string, wide = 1): void {
  b.add(
    "hips",
    turned(
      [
        [0.158, -0.03],
        [0.166, 0],
        [0.158, 0.035],
      ],
      14,
    ),
    DARK_LEATHER,
    {
      at: [0, 0.03, 0],
      scale: [wide, 1, 0.8 * wide],
    },
  );
  b.add("hips", box(0.07, 0.06, 0.02), buckle, { at: [0, 0.03, 0.135 * wide] });
}

function shoulders(b: RigBuilder, color: string, edge: string, r: number): void {
  for (const [s, x] of SIDES) {
    b.add(
      `arm${s}`,
      bend(ball(r, 12), (v) => {
        if (v.y < 0) v.y *= 0.35;
      }),
      color,
      { at: [x * 0.025, 0.03, 0], turn: [0, 0, x * -0.3], scale: [1.05, 0.95, 1.1] },
    );
    b.add(`arm${s}`, ring(r * 1.0, 0.014, 14), edge, {
      at: [x * 0.032, 0.012, 0],
      turn: [Math.PI / 2, x * -0.3, 0],
      scale: [1.05, 1.1, 1],
    });
  }
}

/** What each body model from the data looks like. `null` limbs: the figure's own. */
const OUTFITS: Readonly<Record<string, (b: RigBuilder, spec: FigureSpec) => void>> = {
  tunic(b, { colors }) {
    torso(b, colors.main, 1.02);
    skirt(b, colors.main, colors.trim, 0.26, 0.21);
    belt(b, STEEL);
    b.add("chest", box(0.045, 0.56, 0.02), DARK_LEATHER, {
      at: [0, 0.1, 0.15],
      turn: [-0.1, 0, 0.7],
    });
    b.add("chest", ring(0.075, 0.018, 12), colors.trim, {
      at: [0, 0.355, 0.01],
      turn: [Math.PI / 2 - 0.2, 0, 0],
    });
  },
  leather(b, { colors }) {
    torso(b, colors.main, 1.02);
    skirt(b, colors.main, colors.trim, 0.24, 0.215);
    // The vest over the shirt, laced in front.
    b.add(
      "chest",
      turned(
        [
          [0.15, -0.15],
          [0.15, -0.04],
          [0.172, 0.07],
          [0.204, 0.19],
          [0.2, 0.27],
        ],
        14,
      ),
      LEATHER,
      {
        scale: [1.02, 1, 0.8],
      },
    );
    b.add("chest", box(0.022, 0.32, 0.02), LINEN, { at: [0, 0.05, 0.142] });
    b.add("chest", box(0.05, 0.56, 0.02), DARK_LEATHER, {
      at: [0, 0.1, 0.156],
      turn: [-0.14, 0, 0.7],
    });
    b.add("hips", box(0.09, 0.1, 0.06), DARK_LEATHER, { at: [-0.16, -0.03, 0.05] });
    belt(b, colors.trim, 1.06);
    shoulders(b, LEATHER, DARK_LEATHER, 0.086);
    gloves(b, DARK_LEATHER);
  },
  "light-leather"(b, { colors }) {
    torso(b, colors.main, 0.98);
    skirt(b, colors.main, colors.trim, 0.5, 0.25, 0.75);
    mantle(b, colors.main, colors.trim, 0.2, true);
    gloves(b, LEATHER);
    b.add(
      "chest",
      turned(
        [
          [0.142, -0.15],
          [0.138, -0.05],
          [0.158, 0.04],
          [0.17, 0.08],
        ],
        14,
      ),
      LEATHER,
      {
        scale: [1.02, 1, 0.8],
      },
    );
    belt(b, colors.trim, 1.02);
    b.add("hips", box(0.07, 0.09, 0.06), DARK_LEATHER, { at: [-0.155, -0.04, 0.04] });
    b.add("hips", box(0.07, 0.09, 0.06), DARK_LEATHER, { at: [0.155, -0.04, 0.04] });
  },
  chain(b, { colors }) {
    torso(b, CHAIN, 1.06);
    skirt(b, CHAIN, DARK_STEEL, 0.32, 0.225);
    // The tabard in the job's colours.
    for (const z of [1, -1]) {
      b.add("chest", box(0.2, 0.42, 0.02), colors.main, {
        at: [0, 0.09, 0.152 * z],
        turn: [-0.1 * z, 0, 0],
      });
      b.add("hips", box(0.2, 0.34, 0.02), colors.main, {
        at: [0, -0.14, 0.18 * z],
        turn: [-0.14 * z, 0, 0],
        weights: hem(0.34),
      });
    }
    b.add("chest", box(0.05, 0.2, 0.014), colors.trim, {
      at: [0, 0.12, 0.168],
      turn: [-0.1, 0, 0],
    });
    b.add("chest", box(0.13, 0.05, 0.014), colors.trim, {
      at: [0, 0.15, 0.166],
      turn: [-0.1, 0, 0],
    });
    belt(b, colors.trim, 1.12);
    shoulders(b, CHAIN, colors.trim, 0.092);
  },
  plate(b, { colors }) {
    torso(b, DARK_STEEL, 1.04);
    b.add(
      "chest",
      bend(
        turned(
          [
            [0.13, -0.13],
            [0.14, -0.04],
            [0.185, 0.08],
            [0.21, 0.2],
            [0.18, 0.31],
            [0.08, 0.37],
          ],
          16,
        ),
        (v) => {
          // A breastplate with a ridge down the middle.
          if (v.z > 0) v.z *= 1.12 - Math.min(0.2, Math.abs(v.x)) * 0.6;
        },
      ),
      STEEL,
      { scale: [1.03, 1, 0.86] },
    );
    b.add("chest", ring(0.085, 0.024, 12), colors.trim, {
      at: [0, 0.365, 0.01],
      turn: [Math.PI / 2 - 0.15, 0, 0],
    });
    b.add("chest", box(0.09, 0.09, 0.02), colors.trim, {
      at: [0, 0.17, 0.2],
      turn: [-0.1, 0, Math.PI / 4],
    });
    skirt(b, colors.main, colors.trim, 0.52, 0.26, 0.55);
    for (const [s, x] of SIDES) {
      b.add(
        `thigh${s}`,
        bend(box(0.17, 0.25, 0.05), (v) => {
          v.z -= Math.abs(v.x) * 0.4;
        }),
        STEEL,
        { at: [x * 0.045, -0.1, 0.13] },
      );
      b.add(`shin${s}`, limb(0.086, 0.066, 0.3, 10), STEEL, { at: [0, -0.02, 0.008] });
      b.add(`shin${s}`, ball(0.075, 8), STEEL, { at: [0, 0.01, 0.045] });
      b.add(`arm${s}`, limb(0.075, 0.06, 0.2, 9), DARK_STEEL);
      b.add(`fore${s}`, tube(0.07, 0.054, 0.2, 10), STEEL, { at: [0, -0.13, 0] });
    }
    belt(b, colors.trim, 1.1);
    shoulders(b, STEEL, colors.trim, 0.128);
  },
  robe(b, { colors, body }) {
    torso(b, colors.main, 1.04);
    // Bare bones have nothing to show underneath: theirs is closed.
    skirt(b, colors.main, colors.trim, 0.72, 0.31, body === "human" ? 0.42 : 0);
    mantle(b, colors.main, colors.trim, 0.24, true);
    b.add("chest", box(0.05, 0.42, 0.014), colors.trim, {
      at: [0, 0.06, 0.143],
      turn: [-0.12, 0, 0],
    });
    for (const [s] of SIDES)
      b.add(
        `fore${s}`,
        turned(
          [
            [0.1, -0.24],
            [0.105, -0.22],
            [0.06, 0.02],
          ],
          10,
        ),
        colors.main,
      );
    for (const [s] of SIDES)
      b.add(`fore${s}`, ring(0.1, 0.014, 12), colors.trim, {
        at: [0, -0.23, 0],
        turn: [Math.PI / 2, 0, 0],
      });
    belt(b, colors.trim, 1.06);
  },
  vestments(b, { colors }) {
    torso(b, colors.main, 1.04);
    skirt(b, colors.main, colors.trim, 0.72, 0.28);
    mantle(b, colors.main, colors.trim, 0.2, false);
    // A stole down the front.
    for (const [, x] of SIDES) {
      b.add("chest", box(0.055, 0.44, 0.016), colors.trim, {
        at: [x * 0.075, 0.11, 0.148],
        turn: [-0.12, 0, x * 0.06],
      });
      b.add("hips", box(0.055, 0.44, 0.016), colors.trim, {
        at: [x * 0.075, -0.19, 0.196],
        turn: [-0.18, 0, 0],
        weights: hem(0.44),
      });
    }
    b.add("chest", ring(0.1, 0.03, 12), colors.trim, {
      at: [0, 0.345, 0],
      turn: [Math.PI / 2 - 0.15, 0, 0],
    });
    b.add("chest", ball(0.032, 8), "#ffe28a", { at: [0, 0.2, 0.168], glow: 0.3 });
    for (const [s] of SIDES)
      b.add(
        `fore${s}`,
        turned(
          [
            [0.082, -0.23],
            [0.088, -0.21],
            [0.06, 0.02],
          ],
          10,
        ),
        colors.main,
      );
  },
};

export const OUTFIT_MODELS: readonly string[] = Object.keys(OUTFITS);

const HEADGEAR: Readonly<Record<string, (b: RigBuilder, spec: FigureSpec) => void>> = {
  /** A leather headband with a steel plate, tied behind: the hair stays in sight. */
  cap(b, spec) {
    const { colors } = spec;
    // A goblin's skull is lower: up there it is narrower.
    const wide = spec.body === "goblin" ? 0.86 : 1;
    b.add("head", tube(0.292 * wide, 0.296 * wide, 0.075, 20), LEATHER, {
      at: [0, 0.335, -0.02],
      turn: [-0.12, 0, 0],
    });
    b.add("head", box(0.17, 0.085, 0.03), STEEL, {
      at: [0, 0.36, 0.27 * wide],
      turn: [-0.15, 0, 0],
    });
    b.add("head", box(0.05, 0.05, 0.034), colors.trim, {
      at: [0, 0.36, 0.274 * wide],
      turn: [-0.15, 0, Math.PI / 4],
    });
    for (const [, x] of SIDES)
      b.add("tail", limb(0.04, 0.015, 0.36, 6), LEATHER, {
        at: [x * 0.03, 0, -0.08],
        turn: [0.3, 0, x * 0.25],
        scale: [1, 1, 0.4],
      });
  },
  helm(b, { colors }) {
    b.add(
      "head",
      bend(ball(0.312, 18), (v) => {
        // Open at the face, cheek guards down the sides.
        if (v.z > 0.05 && v.y < 0.07) v.z = 0.05;
        if (v.y < -0.2) v.y = -0.2;
      }),
      STEEL,
      { at: [0, 0.235, -0.02] },
    );
    b.add("head", ring(0.3, 0.022, 20), DARK_STEEL, {
      at: [0, 0.31, -0.02],
      turn: [Math.PI / 2, 0, 0],
    });
    b.add("head", box(0.035, 0.17, 0.03), STEEL, { at: [0, 0.27, 0.27], turn: [0.15, 0, 0] });
    b.add(
      "head",
      bend(box(0.05, 0.16, 0.5), (v) => {
        v.y -= (v.z / 0.25) ** 2 * 0.1;
      }),
      colors.trim,
      { at: [0, 0.57, -0.05] },
    );
  },
  gauntlets(b) {
    for (const [s] of SIDES) {
      b.add(`fore${s}`, tube(0.078, 0.056, 0.16, 10), STEEL, { at: [0, -0.16, 0] });
      b.add(`hand${s}`, ball(0.064, 9), DARK_STEEL, { scale: [0.85, 1.1, 1] });
    }
  },
  boots: (b) => boots(b, LEATHER),
};

export const WORN_MODELS: readonly string[] = [...OUTFIT_MODELS, ...Object.keys(HEADGEAR)];

/** `off`: how much farther from the back it hangs, over armour. */
function cape(b: RigBuilder, color: string, trim: string, off: number): void {
  // Two folds that deepen on the way down, and a hem worn ragged: both from `from` to `to`.
  const cloth = (
    [top, bottom]: readonly [number, number],
    [wide, low]: readonly [number, number],
    [from, to]: readonly [number, number],
  ) =>
    bend(new BoxGeometry(1, 1, 0.022, 14, 3), (v) => {
      const t = 0.5 - v.y;
      const w = wide + (low - wide) * t;
      const x = v.x * 2;
      const down = from + (to - from) * t;
      v.x = x * w;
      v.y =
        top + (bottom - top) * t + scatter(Math.round(x * 7), 3) * 0.09 * Math.max(0, down * 2 - 1);
      v.z += -0.05 * (1 - x * x) - 0.02 - off - 0.035 * down * Math.cos(x * Math.PI * 2.5);
    });
  b.add("cape", cloth([0.05, -0.42], [0.17, 0.24], [0, 0.5]), color);
  b.add("capeLow", cloth([0, -0.36], [0.24, 0.3], [0.5, 1]), color);
  b.add("capeLow", cloth([-0.33, -0.38], [0.297, 0.305], [1, 1]), trim, { at: [0, 0, 0.002] });
  for (const [, x] of SIDES) b.add("cape", ball(0.035, 7), trim, { at: [x * 0.15, 0.03, 0.09] });
}

/** Builds a humanoid from its spec: its body, its clothes, its head. */
export function buildHumanoid(spec: FigureSpec, ink: FigureInk): Rig {
  const b = new RigBuilder(METALS);
  skeleton(b, spec.body === "goblin" ? 0.68 : spec.body === "skeleton" ? 0.6 : 0.78);
  const worn = spec.gear.filter((model) => WORN_MODELS.includes(model));
  const outfit = worn.find((model) => OUTFITS[model]);
  const covered = worn.includes("helm");
  const { colors } = spec;
  if (spec.body === "skeleton") {
    boneBody(b, spec);
    boneHead(b, spec);
    if (outfit) OUTFITS[outfit]?.(b, spec);
    else {
      // Rags round the hips.
      skirt(b, colors.main, colors.main, 0.3, 0.19);
      belt(b, colors.trim);
    }
  } else {
    const goblin = spec.body === "goblin";
    const sleeved = outfit !== undefined && outfit !== "light-leather" && !goblin;
    const mailed = outfit === "chain";
    limbs(
      b,
      {
        arm: mailed ? CHAIN : sleeved || outfit === undefined ? colors.main : spec.skin,
        fore: sleeved ? (mailed ? CHAIN : colors.main) : spec.skin,
        hand: spec.skin,
        thigh: goblin ? spec.skin : TROUSERS,
        shin: goblin ? spec.skin : TROUSERS,
        foot: goblin ? spec.skin : DARK_LEATHER,
      },
      goblin ? 0.95 : 1,
    );
    OUTFITS[outfit ?? "tunic"]?.(b, spec);
    if (goblin) goblinHead(b, spec);
    else personHead(b, spec, covered);
  }
  for (const model of worn) HEADGEAR[model]?.(b, spec);
  if (colors.cape) cape(b, colors.cape, colors.trim, outfit === "plate" ? 0.07 : 0);
  return b.build(ink, spec.body === "human" ? "gear" : "monster");
}
