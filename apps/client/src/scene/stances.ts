/**
 * How people stand when nothing asks anything of them: the weight on one leg,
 * the hips turned over it, the shoulders the other way, and hands that rest on
 * something. One stance for each temperament; the data says whose is whose
 * (`stance`, beside `who`).
 * `pose.ts` calls it, and what somebody does at rest (`idles.ts`) goes on from
 * there. Pure.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { FRAME, limb, type Frame } from "./idles.ts";
import type { Pose, Turn } from "./pose.ts";

import type { Gait, StanceId } from "@dungeonsurge/content";

export type Temper = StanceId;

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
  /** The palm on the hip, the fingers ahead, the elbow out. */
  waist: {
    at: [0.232, 0.13, -0.02],
    elbow: [1, 0.15, -0.55],
    fingers: [-0.34, -0.36, 0.87],
    palm: [-0.92, -0.05, -0.38],
    open: 0.62,
  },
  /** On the hip from outside, the fingers lying over the belt, the elbow out. */
  waistband: {
    at: [0.262, 0.135, 0.02],
    elbow: [1, 0.05, -0.3],
    fingers: [-0.45, -0.25, 0.85],
    palm: [-0.6, -0.75, -0.3],
    open: 0.3,
  },
  /** A thumb behind the belt, the fingers hanging before it. */
  belt: {
    at: [0.17, 0.13, 0.15],
    elbow: [1, -0.2, -0.6],
    fingers: [-0.45, -0.85, 0.1],
    palm: [-0.35, 0.05, -1],
    // Wide enough that one sees fingers, not a mitten.
    open: 0.72,
  },
  /** Hands folded before the belly, one in the other. */
  folded: {
    at: [0.075, 0.06, 0.2],
    elbow: [1, -0.5, -0.5],
    fingers: [-0.85, -0.5, 0.1],
    palm: [-0.3, 0.1, -1],
    open: 0.4,
  },
  /** Across the body, over the wrist of the hand that lies on the hilt. */
  over: {
    at: [-0.05, 0.205, 0.245],
    elbow: [1, -0.55, -0.35],
    fingers: [-0.96, -0.12, 0.05],
    palm: [-0.05, -0.75, -0.66],
    open: 0.45,
  },
  /** On the mouth of a quiver at the hip, the fingers down its side. */
  quiver: {
    at: [0.335, 0.115, -0.045],
    elbow: [0.75, 0.1, -1],
    fingers: [-0.3, -0.9, 0.1],
    palm: [-1, 0.25, 0.05],
    open: 0.6,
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
  /** On the edge of a counter before it, the fingers spread. */
  counter: {
    at: [0.27, -0.005, 0.27],
    elbow: [0.55, 0.1, -1],
    fingers: [-0.4, -0.1, 1],
    palm: [0, -1, -0.1],
    open: 0.92,
  },
  /** Held out, palm up, for something flat that lies between thumb and fingers. */
  offer: {
    at: [0.1, 0.19, 0.45],
    elbow: [0.7, -1, -0.3],
    fingers: [-0.3, -0.4, 1],
    palm: [-0.15, 0.85, 0.45],
    open: 0.85,
  },
  /** Holding on to a strap over the breast. */
  strap: {
    at: [0.06, 0.33, 0.17],
    elbow: [0.9, -1, -0.1],
    fingers: [-0.6, 0.75, 0.05],
    palm: [-0.2, -0.1, -1],
    open: 0.15,
  },
  /** Raised beside the shoulder, the fingers up, for something small between thumb and forefinger. */
  raised: {
    at: [0.2, 0.36, 0.23],
    elbow: [0.75, -1, -0.25],
    fingers: [-0.2, 1, 0.3],
    palm: [-0.6, -0.1, 0.8],
    open: 0.5,
  },
  /** Out at the side, closed round a staff that stands on the ground. */
  staff: {
    at: [0.36, 0.2, 0.2],
    elbow: [0.5, -1, -0.6],
    fingers: [-0.3, 0.05, 1],
    palm: [-1, 0, 0],
    leans: [0, 1, 0],
    open: 0,
  },
} as const satisfies Record<string, Resting & { leans?: Point }>;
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
  /** Where the hands are; the right one only while it holds no torch. The left one of somebody with nothing at the belt: `bare`. */
  L: Place;
  R: Place;
  bare?: keyof typeof PLACES;
  /** How the right hand carries a torch: where, and which way it leans (outwards, up, ahead). Its flame stays clear of hats. */
  torch: Resting & { leans: Point };
}

/** A torch in a fist, the elbow bent and near the ribs. */
const carried = (at: Point, leans: Point): Stance["torch"] => ({
  at,
  leans,
  elbow: [0.35, -1, -0.5],
  fingers: [-0.25, -0.1, 1],
  palm: [-1, 0, 0],
  open: 0,
});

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
    bare: "belt",
    torch: carried([0.3, 0.15, 0.27], [0.3, 1, 0.2]),
  },
  /** Whoever the player made: easy, awake, a hand near what they carry. */
  ready: {
    on: "R",
    foot: [0.15, 0.1, 0.42],
    sink: 0.09,
    turn: 0.14,
    back: -0.02,
    head: [0.03, 0.04, 0.03],
    eyes: [0.45, 1],
    L: "hilt",
    R: "belt",
    bare: "loose",
    torch: carried([0.3, 0.15, 0.27], [0.3, 1, 0.2]),
  },
  proud: {
    on: "R",
    foot: [0.18, 0.1, 0.55],
    sink: 0.09,
    turn: 0.2,
    back: -0.1,
    head: [-0.05, 0.1, 0],
    eyes: [0.35, 0.7],
    L: "hilt",
    R: "loose",
    bare: "hip",
    torch: carried([0.35, 0.33, 0.27], [0.28, 1, 0.12]),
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
    bare: "belt",
    torch: carried([0.3, 0.24, 0.27], [0.14, 1, 0.14]),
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
    bare: "loose",
    torch: carried([0.23, 0.17, 0.34], [0.08, 0.85, 0.5]),
  },
  /** Up to something: one hip far out with a hand on it, the head on one side, the other hand never far from the blade. */
  sly: {
    on: "R",
    foot: [0.19, 0.16, 0.6],
    sink: 0.17,
    turn: -0.12,
    back: -0.05,
    head: [0.04, 0.12, 0.15],
    eyes: [0.55, 1.4],
    L: "hilt",
    R: "waist",
    bare: "belt",
    torch: carried([0.33, 0.22, 0.26], [0.34, 1, 0.16]),
  },
  /** Not a movement more than needed: the feet close together, the chin down, one hand over the other at the blade, only the eyes at work. */
  still: {
    on: "L",
    foot: [0.075, -0.05, 0.3],
    sink: 0.03,
    turn: 0.12,
    back: 0.0,
    head: [0.12, -0.12, 0],
    eyes: [0.7, 0.4],
    L: "hilt",
    R: "over",
    bare: "belt",
    torch: carried([0.23, 0.17, 0.34], [0.08, 0.85, 0.5]),
  },
  /** Ready to go before anybody has said where: up on one leg, the chin out, one hand on the hip and one at the arrows. */
  eager: {
    on: "L",
    foot: [0.17, 0.1, 0.5],
    sink: 0.1,
    turn: -0.12,
    back: 0.03,
    head: [-0.05, 0.05, 0.09],
    eyes: [0.6, 1.7],
    L: "hilt",
    R: "quiver",
    bare: "waistband",
    torch: carried([0.31, 0.26, 0.28], [0.26, 1, 0.24]),
  },
  weary: {
    on: "L",
    foot: [0.15, 0.08, 0.35],
    sink: 0.15,
    turn: 0.1,
    back: 0.1,
    head: [0.13, 0, 0.08],
    eyes: [0.25, 0.5],
    L: "hilt",
    R: "loose",
    bare: "belt",
    torch: carried([0.36, 0.0, 0.17], [0.5, 1, 0.25]),
  },
  serving: {
    on: "R",
    foot: [0.1, 0.06, 0.3],
    sink: 0.05,
    turn: 0.04,
    back: 0.14,
    head: [0.1, -0.17, 0.16],
    eyes: [0.3, 0.8],
    L: "counter",
    R: "counter",
    torch: carried([0.3, 0.15, 0.27], [0.3, 1, 0.2]),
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
    torch: carried([0.22, 0.17, 0.24], [0.32, 1, 0.34]),
  },
  /** A staff of their own in the right hand, as those who walked far keep it; the other hand on the hip. */
  bearing: {
    on: "R",
    foot: [0.18, 0.1, 0.55],
    sink: 0.07,
    turn: 0.12,
    back: -0.07,
    head: [-0.03, 0.08, 0.02],
    eyes: [0.4, 0.7],
    L: "hilt",
    R: "staff",
    bare: "hip",
    torch: carried([0.35, 0.33, 0.27], [0.28, 1, 0.12]),
  },
  /** Something small held up to the light, the other hand before the belly; the head a little back from it, the eyes narrow and slow. */
  appraising: {
    on: "L",
    foot: [0.11, 0.05, 0.4],
    sink: 0.06,
    turn: 0.1,
    back: -0.04,
    head: [0.04, 0.02, 0.06],
    eyes: [0.35, 0.5],
    L: "folded",
    R: "raised",
    torch: carried([0.3, 0.24, 0.27], [0.14, 1, 0.14]),
  },
};

export interface Manner {
  temper: Temper;
  /** How far the clothes stand out in front, where hands lie on them, in metres. */
  round?: number | undefined;
  /** Where a place on the usual body is on theirs (`fitsOn` in models/bodies.ts). */
  fits?: ((at: Point) => Point) | undefined;
  /** How tall they are beside the usual, for what stands before them and doesn't grow with them. */
  tall?: number | undefined;
  /** How somebody runs. */
  gait?: Gait | undefined;
  /**
   * Below 1: how little a hilt tips under its hand. The hand then comes to it from outside, the elbow away from the ribs, or
   * the forearm would lie on the grip.
   */
  lean?: number | undefined;
}

/** Whose clothes stand out in front, and how far. */
const ROUND: Readonly<Record<string, number>> = {
  quill: 0.065,
  hale: 0.11,
  thessaly: 0.04,
  rhosyn: 0.085,
  dorn: 0.125,
  finch: 0.05,
  odo: 0.1,
  anselma: 0.05,
  elin: 0.04,
  maren: 0.04,
  brakk: 0.04,
  tomas: 0.04,
  isolde: 0.02,
};
/** Whose sword stays upright under the hand, its guard clear of the belt: his bracers are too thick to lie along a hilt. */
const LEAN: Readonly<Record<string, number>> = { hale: 0.55 };
export const mannerOf = (
  who: string | undefined,
  temper: Temper | undefined,
  gait?: Gait,
): Manner | undefined =>
  temper && {
    temper,
    round: who === undefined ? undefined : ROUND[who],
    gait,
    // The player's hand only lies on the hilt, whatever they carry: the scabbard stays by the leg.
    lean: who !== undefined ? LEAN[who] : temper === "ready" ? 0.35 : undefined,
  };

/** Whether the left hand rests on what hangs at the belt. */
export const restsOnHilt = (m: Manner | undefined): boolean =>
  !!m && STANCES[m.temper].L === "hilt";

export interface Standing {
  time: number;
  frame?: Frame | undefined;
  manner: Manner;
  /** How far it stands in it, from 0 (walking) to 1. */
  calm: number;
  /** Its right hand holds something. */
  torch: boolean;
  /** Its eyes stay on whoever stands before it. */
  attentive?: boolean | undefined;
  /** Its right hand holds something out. */
  offers?: boolean | undefined;
  /** The end of a hilt at the belt, and which way it points, from the hips' joint: a hand may lie on it. */
  hilt?: { at: Point; way: Point } | undefined;
}

const turnOf = (q: Quaternion): Turn => {
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
};
const turned = (t: Turn): Quaternion => new Quaternion().setFromEuler(new Euler(...t));

/** Turns arm, forearm and hand so that the hand is there; it goes with the chest, turned like that. */
function layHand(
  t: Record<string, Turn>,
  side: Side,
  rest: Resting & { leans?: Point },
  chest: Quaternion,
  f: Frame,
): void {
  const back = chest.clone().invert();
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
  // The bone hangs along its -y, the palm looks at the thigh; what it holds lies along its z.
  const y = own(rest.fingers).normalize().negate();
  const x = new Vector3();
  if (rest.leans) {
    const z = own(rest.leans).normalize();
    y.addScaledVector(z, -y.dot(z)).normalize();
    x.crossVectors(y, z);
  } else {
    x.copy(own(rest.palm)).multiplyScalar(-k);
    x.addScaledVector(y, -x.dot(y)).normalize();
  }
  const aim = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)),
  );
  const above = chest.clone().multiply(turned(arm)).multiply(turned(fore));
  t[`hand${side}`] = turnOf(above.invert().multiply(aim));
}

/** The right arm of somebody who carries a torch, standing or on the move. */
export function carryTorch(p: Pose, m: Pick<Standing, "time" | "frame" | "manner">): void {
  const { torch } = STANCES[m.manner.temper];
  const [x, y, z] = torch.at;
  const at: Point = [x, y + 0.006 * Math.sin(m.time * 1.7), z];
  const [a, b, c] = p.turns.chest ?? [0, 0, 0];
  // It does not swing with the shoulders.
  layHand(p.turns, "R", { ...torch, at }, turned([a, b, c]), m.frame ?? FRAME);
}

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
    on * s.turn * 0.25 + s.head[1] + glance * s.eyes[0] * (m.attentive ? 0.1 : 1),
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
  // Somebody tall bends down to the counter a little.
  const over = s.L === "counter" ? Math.max(0, (m.manner.tall ?? 1) - 1) * 4 : 0;
  if (over) t.chest = [t.chest[0] + over, t.chest[1], t.chest[2]];
  const chest = turned(t.chest);
  const open: { R?: number; L?: number } = {};
  /** Where a place is for them: those on the body go with it, those off it stay. */
  const placeOf = (rest: Resting): Point => {
    const [x, y, z] = rest.at;
    const tall = m.manner.tall ?? 1;
    if (rest === PLACES.counter) return [x, (f.hip + y) / tall - f.hip, z / tall];
    return rest === PLACES.offer ? rest.at : (m.manner.fits?.(rest.at) ?? rest.at);
  };
  const lay = (side: Side, rest: Resting, hilt = false) => {
    const at = hilt ? rest.at : placeOf(rest);
    layHand(t, side, { ...rest, at }, chest, f);
    open[side] = rest.open;
  };
  const placed = (side: Side, place: Place): Resting & { leans?: Point } => {
    if (place === "folded") {
      // One hand lies over the other.
      const [x, y, z] = PLACES.folded.at;
      const front = z + (m.manner.round ?? 0);
      if (side === "L") return { ...PLACES.folded, at: [x, y, front] };
      // Its fingers lie stretched across the back of the other, so that they can be told apart.
      return {
        at: [x + 0.012, y + 0.016, front + 0.058],
        elbow: PLACES.folded.elbow,
        fingers: [-0.93, -0.36, -0.02],
        palm: [-0.05, 0.22, -1],
        open: 1,
      };
    }
    if (place === "belt") {
      const [x, y, z] = PLACES.belt.at;
      return { ...PLACES.belt, at: [x, y, z + (m.manner.round ?? 0)] };
    }
    if (place === "loose" || place === "fist") {
      const [x, y, z] = PLACES[place].at;
      return { ...PLACES[place], at: [x + (m.manner.round ?? 0), y, z] };
    }
    if (place !== "hilt") return PLACES[place];
    if (!m.hilt || side === "R") return placed(side, s.bare ?? "belt");
    // The palm lies on the pommel, the fingers hang over it, the elbow stays at the ribs.
    const { at, way } = m.hilt;
    const broad = m.manner.lean !== undefined;
    const fingers = broad ? ([-0.78, -0.2, 0.55] as const) : ([-0.3, -0.55, 0.78] as const);
    const back = broad ? 0.108 : 0.075;
    const on = (i: 0 | 1 | 2) => at[i] + way[i] * 0.03 - fingers[i] * back;
    return {
      at: [on(0), on(1), on(2)],
      elbow: broad ? [0.8, -1, -0.75] : [0.4, -1, -0.8],
      fingers,
      palm: [-way[0], -way[1], -way[2]],
      open: broad ? 0.2 : 0.45,
    };
  };
  lay("L", placed("L", s.L), s.L === "hilt" && !!m.hilt);
  if (!m.torch) lay("R", m.offers ? PLACES.offer : placed("R", s.R));

  const k = m.calm;
  for (const [bone, to] of Object.entries(t)) {
    const was = p.turns[bone] ?? [0, 0, 0];
    p.turns[bone] = [0, 1, 2].map((i) => was[i]! + (to[i]! - was[i]!) * k) as Turn;
  }
  if (m.torch) carryTorch(p, m);
  p.lift += (lift - p.lift) * k;
  // Nobody snaps into it.
  p.rate += (6 - p.rate) * k;
  return open;
}
