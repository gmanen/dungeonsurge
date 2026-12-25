/**
 * How people stand when nothing asks anything of them: the weight on one leg,
 * the hips turned over it, the shoulders the other way, and hands that rest on
 * something. One stance for each temperament; `STANDS` says whose is whose.
 * `pose.ts` calls it, and what somebody does at rest (`idles.ts`) goes on from
 * there. Pure.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { FRAME, limb, type Frame } from "./idles.ts";
import type { Pose, Turn } from "./pose.ts";

export type Temper = "relaxed" | "proud" | "stern" | "wary" | "weary" | "shy";

type Point = readonly [x: number, y: number, z: number];
type Side = "L" | "R";
const SIDE = { R: -1, L: 1 } as const;

/**
 * A hand that rests: where its wrist is, measured from the hips' joint, where the elbow points, and which way fingers and palm
 * do. All for the left hand: the right one is its mirror image.
 */
interface Resting {
  at: Point;
  elbow: Point;
  fingers: Point;
  palm: Point;
  /** 0 a fist, 1 stretched. */
  open: number;
}

/** Places for a hand; "hilt" is worked out from the weapon at the belt. */
const PLACES = {
  /** The back of the hand on the hip, the elbow out. */
  hip: {
    at: [0.215, 0.105, 0.03],
    elbow: [1, 0.1, -0.45],
    fingers: [-0.55, -0.35, 0.75],
    palm: [-0.7, -0.5, -0.5],
    open: 0.25,
  },
  /** A thumb behind the belt, the fingers hanging before it. */
  belt: {
    at: [0.17, 0.13, 0.15],
    elbow: [1, -0.2, -0.6],
    fingers: [-0.45, -0.85, 0.1],
    palm: [-0.35, 0.05, -1],
    open: 0.35,
  },
  /** Hands folded before the belly, one in the other. */
  folded: {
    at: [0.075, 0.06, 0.2],
    elbow: [1, -0.5, -0.5],
    fingers: [-0.85, -0.5, 0.1],
    palm: [-0.3, 0.1, -1],
    open: 0.4,
  },
  /** Hanging, a little bent, the fingers curled. */
  loose: {
    at: [0.27, -0.06, 0.06],
    elbow: [0.5, 0, -1],
    fingers: [-0.1, -1, 0.12],
    palm: [-1, 0.1, -0.25],
    open: 0.4,
  },
  /** The same, closed. */
  fist: {
    at: [0.28, -0.045, 0.05],
    elbow: [0.7, 0, -1],
    fingers: [-0.05, -1, 0.15],
    palm: [-0.8, 0, -0.6],
    open: 0.08,
  },
  /** Holding on to a strap over the breast. */
  strap: {
    at: [0.06, 0.33, 0.17],
    elbow: [0.9, -1, -0.1],
    fingers: [-0.6, 0.75, 0.05],
    palm: [-0.2, -0.1, -1],
    open: 0.15,
  },
} as const satisfies Record<string, Resting>;
type Place = keyof typeof PLACES | "hilt";

interface Stance {
  /** The leg that bears the weight. */
  on: Side;
  /** The other foot: how far out and ahead, and how far its toes turn out. */
  foot: readonly [out: number, ahead: number, toes: number];
  /** How far the hips drop over the free leg, and turn towards it. */
  sink: number;
  turn: number;
  /** Leaning back (below 0) or forward, and the same for the head, with how far it hangs to one side. */
  back: number;
  head: readonly [nod: number, turn: number, tilt: number];
  /** How far the eyes wander, and how quickly. */
  eyes: readonly [far: number, quick: number];
  /** Where the hands are; the right one only while it holds no torch. */
  L: Place;
  R: Place;
}

const STANCES: Readonly<Record<Temper, Stance>> = {
  relaxed: {
    on: "R",
    foot: [0.17, 0.13, 0.5],
    sink: 0.13,
    turn: 0.16,
    back: -0.03,
    head: [0, 0.05, 0.07],
    eyes: [0.45, 1],
    L: "hilt",
    R: "belt",
  },
  proud: {
    on: "R",
    foot: [0.18, 0.1, 0.55],
    sink: 0.09,
    turn: 0.2,
    back: -0.1,
    head: [-0.05, 0.1, 0],
    eyes: [0.35, 0.7],
    L: "hip",
    R: "loose",
  },
  stern: {
    on: "L",
    foot: [0.2, 0.02, 0.4],
    sink: 0.06,
    turn: 0.06,
    back: -0.05,
    head: [0.06, 0, 0],
    eyes: [0.25, 0.6],
    L: "hilt",
    R: "fist",
  },
  wary: {
    on: "R",
    foot: [0.13, 0.22, 0.12],
    sink: 0.08,
    turn: -0.3,
    back: 0.07,
    head: [0.1, 0.2, 0.05],
    eyes: [0.6, 1.6],
    L: "hilt",
    R: "loose",
  },
  weary: {
    on: "L",
    foot: [0.15, 0.08, 0.35],
    sink: 0.15,
    turn: 0.1,
    back: 0.1,
    head: [0.13, 0, 0.08],
    eyes: [0.25, 0.5],
    L: "belt",
    R: "loose",
  },
  shy: {
    on: "L",
    foot: [0.06, 0.05, -0.12],
    sink: 0.1,
    turn: 0.08,
    back: 0.05,
    head: [0.1, 0.06, 0.13],
    eyes: [0.4, 1.1],
    L: "folded",
    R: "folded",
  },
};

export interface Manner {
  temper: Temper;
  /** How far the clothes stand out in front, where hands lie on them, in metres. */
  round?: number;
  /** Hands of their own, instead of the temper's. */
  L?: Place;
  R?: Place;
}

/** Whose is whose. */
const STANDS: Readonly<Record<string, Manner>> = {
  brakk: { temper: "relaxed" },
  finch: { temper: "relaxed", L: "hip" },
  wren: { temper: "relaxed", L: "loose", R: "hip" },
  corvin: { temper: "proud" },
  aldric: { temper: "proud", L: "hilt" },
  ysolt: { temper: "proud" },
  isolde: { temper: "proud" },
  rhosyn: { temper: "relaxed", L: "belt", R: "loose" },
  odo: { temper: "weary", L: "hilt" },
  dorn: { temper: "weary", L: "hilt", R: "belt", round: 0.05 },
  anselma: { temper: "shy", round: 0.05 },
  orwen: { temper: "weary" },
  shade: { temper: "wary" },
  pim: { temper: "wary" },
  quill: { temper: "shy", round: 0.065 },
  elin: { temper: "shy", round: 0.04 },
  maren: { temper: "shy", round: 0.04 },
  veska: { temper: "stern" },
  rurik: { temper: "stern" },
  tomas: { temper: "stern" },
  ilse: { temper: "stern" },
};
export const mannerOf = (who: string | undefined): Manner | undefined =>
  who === undefined ? undefined : STANDS[who];

/** Whether the left hand rests on what hangs at the belt. */
export const restsOnHilt = (m: Manner | undefined): boolean =>
  !!m && (m.L ?? STANCES[m.temper].L) === "hilt";

export interface Standing {
  time: number;
  frame?: Frame | undefined;
  manner: Manner;
  /** How far it stands in it, from 0 (walking) to 1. */
  calm: number;
  /** Its right hand holds something. */
  torch: boolean;
  /** The end of a hilt at the belt, and which way it points, from the hips' joint: a hand may lie on it. */
  hilt?: { at: Point; way: Point } | undefined;
}

const turnOf = (q: Quaternion): Turn => {
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
};
const turned = (t: Turn): Quaternion => new Quaternion().setFromEuler(new Euler(...t));

/** Changes the pose `p` of somebody who stands about into the stance; how far each hand is open. */
export function standPose(p: Pose, m: Standing): { R?: number; L?: number } {
  const s = STANCES[m.manner.temper];
  const f = m.frame ?? FRAME;
  const breath = Math.sin(m.time * 1.7);
  // The weight settles now more, now less.
  const settle = 0.86 + 0.14 * Math.sin(m.time * 0.33);
  const on = SIDE[s.on];
  const t: Record<string, Turn> = {};
  const roll = on * s.sink * settle;
  t.hips = [0, -on * s.turn, roll];
  t.chest = [
    s.back + breath * 0.018,
    on * s.turn * 0.75 + 0.02 * Math.sin(m.time * 0.41),
    -roll * 1.5,
  ];
  const glance = Math.tanh(
    Math.sin(m.time * 0.37 * s.eyes[1] + 1.3) * Math.sin(m.time * 0.83 * s.eyes[1]) * 4,
  );
  t.head = [
    s.head[0] - s.back * 0.6 + breath * 0.01,
    on * s.turn * 0.25 + s.head[1] + glance * s.eyes[0],
    roll * 0.5 + on * s.head[2],
  ];

  // --- the legs ------------------------------------------------------------------
  const hips = turned(t.hips);
  const under = hips.clone().invert();
  const ankle = f.hip - f.drop - f.thigh - f.shin;
  const joint = (side: Side) => new Vector3(SIDE[side] * f.leg, -f.drop, 0);
  const bears = s.on;
  const free: Side = bears === "L" ? "R" : "L";
  // The foot that bears the weight is nearly under the middle.
  const feet = {
    [bears]: [on * 0.055, 0, -0.02] as const,
    [free]: [-on * (0.055 + s.foot[0]), 0, s.foot[1]] as const,
  } as Record<Side, Point>;
  const root = joint(bears).applyQuaternion(hips);
  const [x, , z] = feet[bears];
  const long = (f.thigh + f.shin) * 0.994;
  const lift =
    ankle + Math.sqrt(long ** 2 - (root.x - x) ** 2 - (root.z - z) ** 2) - root.y - f.hip;
  for (const side of [bears, free]) {
    const out = SIDE[side] * (side === free ? s.foot[2] : 0.14);
    const [fx, , fz] = feet[side];
    const end = new Vector3(fx, ankle - f.hip - lift, fz).applyQuaternion(under);
    const pole = new Vector3(Math.sin(out), 0, Math.cos(out)).applyQuaternion(under);
    const from = joint(side);
    const [thigh, shin] = limb(
      [from.x, from.y, from.z],
      [end.x, end.y, end.z],
      [f.thigh, f.shin],
      [pole.x, pole.y, pole.z],
      "knee",
    );
    t[`thigh${side}`] = thigh;
    t[`shin${side}`] = shin;
    const above = hips.clone().multiply(turned(thigh)).multiply(turned(shin));
    t[`foot${side}`] = turnOf(above.invert().multiply(turned([0, out, 0])));
  }

  // --- the hands -----------------------------------------------------------------
  const chest = turned(t.chest);
  const back = chest.clone().invert();
  const open: { R?: number; L?: number } = {};
  const lay = (side: Side, rest: Resting) => {
    const k = SIDE[side];
    const own = ([a, b, c]: Point) => new Vector3(a * k, b, c);
    const end = own(rest.at);
    end.y -= f.chest;
    end.applyQuaternion(back);
    const pole = own(rest.elbow).applyQuaternion(back);
    const [arm, fore] = limb(
      [k * f.wide, f.shoulder, 0],
      [end.x, end.y, end.z],
      [f.upper, f.fore],
      [pole.x, pole.y, pole.z],
      "elbow",
    );
    t[`arm${side}`] = arm;
    t[`fore${side}`] = fore;
    // The bone hangs along its -y, the palm looks at the thigh.
    const y = own(rest.fingers).normalize().negate();
    const x = own(rest.palm).multiplyScalar(-k);
    x.addScaledVector(y, -x.dot(y)).normalize();
    const aim = new Quaternion().setFromRotationMatrix(
      new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)),
    );
    const above = chest.clone().multiply(turned(arm)).multiply(turned(fore));
    t[`hand${side}`] = turnOf(above.invert().multiply(aim));
    open[side] = rest.open;
  };
  const placed = (side: Side, place: Place): Resting => {
    if (place === "folded") {
      // One hand lies over the other.
      const [x, y, z] = PLACES.folded.at;
      const over = side === "R" ? 0.026 : 0;
      return { ...PLACES.folded, at: [x, y + over * 0.6, z + (m.manner.round ?? 0) + over] };
    }
    if (place !== "hilt" && place !== "belt") return PLACES[place];
    if (place === "belt" || !m.hilt || side === "R") {
      const [x, y, z] = PLACES.belt.at;
      return { ...PLACES.belt, at: [x, y, z + (m.manner.round ?? 0)] };
    }
    // The hand lies round the grip from outside, below its end.
    const { at, way } = m.hilt;
    return {
      at: [
        at[0] - way[0] * 0.075 + 0.04,
        at[1] - way[1] * 0.075 + 0.012,
        at[2] - way[2] * 0.075 - 0.062,
      ],
      elbow: [0.55, -0.3, -1],
      fingers: [-0.3, -0.42, 1],
      palm: [-1, -0.35, -0.2],
      open: 0.22,
    };
  };
  lay("L", placed("L", m.manner.L ?? s.L));
  if (!m.torch) lay("R", placed("R", m.manner.R ?? s.R));

  const k = m.calm;
  for (const [bone, to] of Object.entries(t)) {
    const was = p.turns[bone] ?? [0, 0, 0];
    p.turns[bone] = [0, 1, 2].map((i) => was[i]! + (to[i]! - was[i]!) * k) as Turn;
  }
  p.lift += (lift - p.lift) * k;
  // Nobody snaps into it.
  p.rate += (6 - p.rate) * k;
  return open;
}
