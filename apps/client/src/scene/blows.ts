/**
 * How somebody strikes with the whole body. The weight goes back and the hips turn away while the
 * blow is drawn back; the front foot steps in, the hips turn through, and the weapon follows
 * them round to the other side. The place and the moment belong to the rules: the step is only drawn,
 * and the figure is back over its own place when the blow is over. Pure.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { FRAME, limb, type Frame } from "./idles.ts";
import type { Motion, Pose, Turn } from "./pose.ts";

type Point = readonly [x: number, y: number, z: number];

/** The body at one moment of a blow. Hands and weapon are given from the chest's joint, in arm's lengths. */
interface Key {
  /** How far the hips turn to the left, and the chest on top of them; how far the chest bends down. */
  hips: number;
  chest: number;
  bow: number;
  /** Where the right hand is and where the weapon points. */
  hand: Point;
  points: Point;
  /** The other arm, where it does not hold the weapon too. */
  arm: Turn;
  fore: Turn;
}

/** Drawn back, on the target, and carried through. */
interface Blow {
  back: Key;
  on: Key;
  through: Key;
  /** How far the weight goes back, then in; how far the front foot steps, and how low the body sinks and how far it leans in. */
  recoil: number;
  lunge: number;
  step: number;
  sink: number;
  lean: number;
  /** Both hands: how far along the weapon the left one is from the right, at each of the three. */
  other?: readonly [back: number, on: number, through: number];
}

const CUT: Blow = {
  back: {
    hips: -0.5,
    chest: -0.55,
    bow: -0.12,
    hand: [-0.72, 1.02, -0.3],
    points: [-0.3, 1, -0.45],
    arm: [-1.0, 0, 0],
    fore: [-0.9, 0, -0.4],
  },
  on: {
    hips: 0.12,
    chest: 0.1,
    bow: 0.16,
    hand: [-0.16, 0.62, 0.98],
    points: [-0.1, 0.1, 1],
    arm: [-0.45, 0, 0.3],
    fore: [-1.1, 0, -0.3],
  },
  through: {
    hips: 0.5,
    chest: 0.5,
    bow: 0.3,
    hand: [0.52, 0.05, 0.62],
    points: [0.75, -0.5, 0.35],
    arm: [0.3, 0, 0.55],
    fore: [-1.2, 0, -0.1],
  },
  recoil: 0.14,
  lunge: 0.36,
  step: 0.5,
  sink: 0.15,
  lean: 0.16,
};

/** The way back: from the left shoulder out to the right. */
const BACK_CUT: Blow = {
  back: {
    hips: 0.4,
    chest: 0.55,
    bow: 0.02,
    hand: [0.34, 0.74, 0.46],
    points: [0.6, 0.55, -0.6],
    arm: [0.15, 0, 0.5],
    fore: [-1.2, 0, 0],
  },
  on: {
    hips: 0,
    chest: 0,
    bow: 0.14,
    hand: [-0.2, 0.55, 0.96],
    points: [0.1, 0.05, 1],
    arm: [-0.2, 0, 0.4],
    fore: [-1.1, 0, -0.2],
  },
  through: {
    hips: -0.35,
    chest: -0.5,
    bow: 0.14,
    hand: [-0.98, 0.5, 0.42],
    points: [-0.85, -0.12, 0.35],
    arm: [-0.7, 0, 0.1],
    fore: [-0.9, 0, -0.45],
  },
  recoil: 0.1,
  lunge: 0.33,
  step: 0.46,
  sink: 0.14,
  lean: 0.12,
};

/** One hand: drawn back past the hip, then the whole arm and the front leg behind the point. */
const STAB: Blow = {
  back: {
    hips: -0.6,
    chest: -0.6,
    bow: 0.02,
    hand: [-0.72, 0.42, -0.35],
    points: [0.3, 0.12, 1],
    arm: [-1.1, 0, 0.1],
    fore: [-0.6, 0, -0.3],
  },
  on: {
    hips: 0.3,
    chest: 0.35,
    bow: 0.12,
    hand: [-0.1, 0.62, 1.0],
    points: [0, 0.08, 1],
    arm: [0.2, 0, 0.4],
    fore: [-0.9, 0, -0.1],
  },
  through: {
    hips: 0.45,
    chest: 0.45,
    bow: 0.18,
    hand: [-0.05, 0.62, 1.12],
    points: [0, 0.04, 1],
    arm: [0.5, 0, 0.45],
    fore: [-0.8, 0, 0],
  },
  recoil: 0.2,
  lunge: 0.5,
  step: 0.7,
  sink: 0.22,
  lean: 0.24,
};

/** The first half of a cross: from high over the right shoulder down to the left hip. */
const CROSS_DOWN: Blow = {
  back: {
    hips: -0.6,
    chest: -0.6,
    bow: -0.2,
    hand: [-0.62, 1.3, -0.1],
    points: [-0.45, 1, -0.5],
    arm: [-1.0, 0, 0],
    fore: [-0.9, 0, -0.4],
  },
  on: {
    hips: 0.12,
    chest: 0.1,
    bow: 0.24,
    hand: [-0.12, 0.62, 0.96],
    points: [-0.05, 0.2, 1],
    arm: [-0.45, 0, 0.3],
    fore: [-1.1, 0, -0.3],
  },
  through: {
    hips: 0.5,
    chest: 0.5,
    bow: 0.45,
    hand: [0.5, -0.12, 0.6],
    points: [0.65, -0.75, 0.35],
    arm: [0.3, 0, 0.55],
    fore: [-1.2, 0, -0.1],
  },
  recoil: 0.18,
  lunge: 0.42,
  step: 0.55,
  sink: 0.2,
  lean: 0.2,
};

/** The other half: from high over the left shoulder down to the right hip. */
const CROSS_BACK: Blow = {
  back: {
    hips: 0.45,
    chest: 0.55,
    bow: -0.1,
    hand: [0.36, 1.2, 0.36],
    points: [0.6, 0.95, -0.45],
    arm: [0.15, 0, 0.5],
    fore: [-1.2, 0, 0],
  },
  on: {
    hips: 0,
    chest: 0,
    bow: 0.24,
    hand: [-0.2, 0.6, 0.96],
    points: [0.05, 0.2, 1],
    arm: [-0.2, 0, 0.4],
    fore: [-1.1, 0, -0.2],
  },
  through: {
    hips: -0.4,
    chest: -0.5,
    bow: 0.42,
    hand: [-0.88, -0.08, 0.45],
    points: [-0.65, -0.75, 0.35],
    arm: [-0.7, 0, 0.1],
    fore: [-0.9, 0, -0.45],
  },
  recoil: 0.12,
  lunge: 0.42,
  step: 0.52,
  sink: 0.2,
  lean: 0.18,
};

/** Both hands: round in a wide, falling arc. */
const BROAD: Blow = {
  back: {
    hips: -0.6,
    chest: -0.65,
    bow: -0.08,
    hand: [-0.52, 1.02, 0.14],
    points: [-0.4, 1, -0.3],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  on: {
    hips: 0.12,
    chest: 0.12,
    bow: 0.26,
    hand: [-0.05, 0.36, 0.86],
    points: [-0.12, 0, 1],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  through: {
    hips: 0.6,
    chest: 0.55,
    bow: 0.32,
    hand: [0.42, 0.18, 0.62],
    points: [0.85, -0.2, 0.3],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  recoil: 0.18,
  lunge: 0.42,
  step: 0.58,
  sink: 0.2,
  lean: 0.18,
};

/** Both hands: from behind the head down to the floor. */
const OVERHEAD: Blow = {
  back: {
    hips: -0.35,
    chest: -0.35,
    bow: -0.3,
    hand: [-0.14, 1.42, 0.2],
    points: [-0.12, 1, -0.4],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  on: {
    hips: 0.1,
    chest: 0.1,
    bow: 0.35,
    hand: [0, 0.62, 0.88],
    points: [0, 0.3, 1],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  through: {
    hips: 0.3,
    chest: 0.3,
    bow: 0.62,
    hand: [0.1, 0.02, 0.68],
    points: [0.12, -0.62, 0.8],
    arm: [0, 0, 0],
    fore: [0, 0, 0],
  },
  recoil: 0.18,
  lunge: 0.4,
  step: 0.58,
  sink: 0.24,
  lean: 0.2,
};

/** Both hands on a shaft: drawn back past the hip, then driven out along one line. */
const THRUST: Blow = {
  back: {
    hips: -0.55,
    chest: -0.6,
    bow: 0.02,
    hand: [-0.5, 0.2, -0.35],
    points: [0.42, 0.08, 1],
    arm: [-1.1, 0, 0.1],
    fore: [-0.6, 0, -0.3],
  },
  on: {
    hips: 0.15,
    chest: 0.2,
    bow: 0.14,
    hand: [-0.2, 0.46, 0.78],
    points: [0.02, 0.24, 1],
    arm: [0.2, 0, 0.4],
    fore: [-0.9, 0, -0.1],
  },
  through: {
    hips: 0.32,
    chest: 0.3,
    bow: 0.2,
    hand: [-0.12, 0.56, 0.94],
    points: [-0.1, 0.32, 1],
    arm: [0.4, 0, 0.45],
    fore: [-0.8, 0, 0],
  },
  recoil: 0.2,
  lunge: 0.42,
  step: 0.6,
  sink: 0.18,
  lean: 0.2,
  other: [0.62, 0.3, 0.18],
};

/** The same shaft swung round at the full length of the arms. */
const SHAFT_SWEEP: Blow = {
  back: {
    hips: -0.55,
    chest: -0.65,
    bow: 0,
    hand: [-0.55, 0.42, -0.1],
    points: [-0.75, 0.15, -0.5],
    arm: [-0.9, 0, 0],
    fore: [-0.9, 0, -0.4],
  },
  on: {
    hips: 0.1,
    chest: 0.1,
    bow: 0.18,
    hand: [-0.1, 0.45, 0.95],
    points: [-0.1, -0.04, 1],
    arm: [-0.45, 0, 0.3],
    fore: [-1.1, 0, -0.3],
  },
  through: {
    hips: 0.55,
    chest: 0.55,
    bow: 0.2,
    hand: [0.45, 0.42, 0.75],
    points: [0.95, -0.05, 0.2],
    arm: [0.3, 0, 0.55],
    fore: [-1.2, 0, -0.1],
  },
  recoil: 0.16,
  lunge: 0.36,
  step: 0.52,
  sink: 0.18,
  lean: 0.14,
  other: [0.34, 0.12, 0.12],
};

/** A staff or a wand: up over the shoulder, then its head thrown at the enemy. */
const THROW: Blow = {
  back: {
    hips: -0.5,
    chest: -0.5,
    bow: -0.14,
    hand: [-0.66, 0.98, -0.12],
    points: [-0.25, 0.8, -0.55],
    arm: [-1.25, 0, 0.1],
    fore: [-0.35, 0, 0],
  },
  on: {
    hips: 0.12,
    chest: 0.15,
    bow: 0.16,
    hand: [-0.18, 0.74, 0.95],
    points: [0, 0.85, 0.85],
    arm: [-0.2, 0, 0.5],
    fore: [-0.8, 0, -0.2],
  },
  through: {
    hips: 0.4,
    chest: 0.4,
    bow: 0.24,
    hand: [0.02, 0.62, 0.98],
    points: [0.08, 0.55, 1],
    arm: [0.5, 0, 0.5],
    fore: [-0.6, 0, 0],
  },
  recoil: 0.14,
  lunge: 0.34,
  step: 0.48,
  sink: 0.14,
  lean: 0.16,
};

/** A spell at an enemy: gathered beside the shoulder, the other hand on the target, then sent out at arm's length. */
const CAST: Blow = {
  back: {
    hips: -0.3,
    chest: -0.45,
    bow: -0.04,
    hand: [-0.78, 0.5, 0.02],
    points: [-0.12, 1, 0.2],
    arm: [-1.4, 0, 0.05],
    fore: [-0.25, 0, 0],
  },
  on: {
    hips: 0.15,
    chest: 0.2,
    bow: 0.04,
    hand: [-0.2, 0.68, 1.08],
    points: [0, 0.5, 1],
    arm: [-0.5, 0, 0.5],
    fore: [-0.8, 0, 0],
  },
  through: {
    hips: 0.25,
    chest: 0.32,
    bow: 0.05,
    hand: [-0.12, 0.68, 1.12],
    points: [0, 0.25, 1],
    arm: [0.25, 0, 0.5],
    fore: [-0.5, 0, 0],
  },
  recoil: 0.1,
  lunge: 0.16,
  step: 0.3,
  sink: 0.05,
  lean: 0.05,
};

/** A spell for one's own side: gathered before the chest with the head bowed, then lifted up high. */
const BLESS: Blow = {
  back: {
    hips: 0,
    chest: -0.05,
    bow: 0.18,
    hand: [-0.12, 0.42, 0.5],
    points: [0, 1, 0.1],
    arm: [-0.6, 0, -0.1],
    fore: [-1.6, 0, -0.45],
  },
  on: {
    hips: 0,
    chest: -0.05,
    bow: -0.1,
    hand: [-0.42, 1.3, 0.35],
    points: [0, 1, 0.05],
    arm: [-0.7, 0, 0.75],
    fore: [-0.5, 0, 0.1],
  },
  through: {
    hips: 0,
    chest: -0.05,
    bow: -0.14,
    hand: [-0.36, 1.48, 0.22],
    points: [0, 1, 0],
    arm: [-0.6, 0, 0.9],
    fore: [-0.35, 0, 0.1],
  },
  recoil: 0,
  lunge: 0.04,
  step: 0.12,
  sink: 0.02,
  lean: -0.02,
};

/** A bare hand, or claws: from over the shoulder down across. */
const SWIPE: Blow = {
  back: {
    hips: -0.45,
    chest: -0.55,
    bow: -0.14,
    hand: [-0.7, 0.95, -0.2],
    points: [-0.2, 1, -0.3],
    arm: [-0.9, 0, 0.2],
    fore: [-0.9, 0, -0.2],
  },
  on: {
    hips: 0.12,
    chest: 0.15,
    bow: 0.2,
    hand: [-0.12, 0.6, 0.95],
    points: [0, 0.1, 1],
    arm: [-0.2, 0, 0.4],
    fore: [-1.1, 0, 0],
  },
  through: {
    hips: 0.5,
    chest: 0.45,
    bow: 0.34,
    hand: [0.55, 0.05, 0.55],
    points: [0.6, -0.6, 0.5],
    arm: [0.5, 0, 0.5],
    fore: [-0.9, 0, 0],
  },
  recoil: 0.14,
  lunge: 0.36,
  step: 0.46,
  sink: 0.15,
  lean: 0.18,
};

/** A shout at everybody round: a breath drawn in, then the chest out and both arms thrown wide. */
const SHOUT: Blow = {
  back: {
    hips: -0.15,
    chest: -0.2,
    bow: 0.26,
    hand: [-0.3, 0.5, 0.55],
    points: [0.3, 0.9, 0.2],
    arm: [-0.6, 0, -0.1],
    fore: [-1.6, 0, -0.4],
  },
  on: {
    hips: 0.05,
    chest: 0,
    bow: -0.2,
    hand: [-0.95, 0.7, 0.25],
    points: [-0.7, 0.8, 0.1],
    arm: [-0.5, 0, 0.95],
    fore: [-0.6, 0, 0.1],
  },
  through: {
    hips: 0.1,
    chest: 0.05,
    bow: -0.12,
    hand: [-0.98, 0.55, 0.3],
    points: [-0.8, 0.6, 0.15],
    arm: [-0.45, 0, 0.9],
    fore: [-0.5, 0, 0.1],
  },
  recoil: 0.08,
  lunge: 0.16,
  step: 0.3,
  sink: 0.12,
  lean: 0.06,
};

/** One after the other, where blows follow quickly on each other. */
const BLOWS: Readonly<Record<string, readonly Blow[]>> = {
  slash: [CUT, BACK_CUT, STAB, CROSS_DOWN, CROSS_BACK],
  heavy: [BROAD, OVERHEAD],
  thrust: [THRUST, THRUST, SHAFT_SWEEP, THRUST, SHAFT_SWEEP],
  magic: [THROW],
  throw: [THROW],
  cast: [CAST],
  bless: [BLESS],
  shout: [SHOUT],
  claw: [SWIPE],
};
/** Done with one hand and the whole body, whatever is held: not a blow of the weapon. */
export type Spell = "cast" | "bless" | "shout";
export const isSpell = (kind: string): kind is Spell =>
  kind === "cast" || kind === "bless" || kind === "shout";
/** Out of the way of a spell, so that the hand that casts it is seen. */
const SHIELD_ASIDE: { arm: Turn; fore: Turn } = { arm: [-0.25, 0, 0.7], fore: [-0.95, 0, -0.1] };
export const wholeBody = (style: string): boolean => style in BLOWS;

/** Seconds from the start of the swing to the target. */
const SWING = 0.11;
/** Seconds the weapon stays where it was carried to, and that it takes to stand on guard again. */
const STAYS = 0.1;
const RETURNS = 0.24;
/** A blow that was not drawn back before lands this far into the movement (as `SWING` in fight/view.ts). */
const LANDS = 0.28;

/** Where a blow is: how far drawn back, how far swung (1 on the target, 2 carried through), how much of it is left. */
export interface Moment {
  drawn: number;
  swung: number;
  left: number;
}
const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const ease = (x: number): number => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** `t` of the way through a strike that lasts `seconds`; `wound`: it was drawn back before. */
export function momentOf(t: number, seconds: number, wound: boolean): Moment {
  const half = Math.min(wound ? 0.3 : 0.18, SWING / seconds);
  const lands = wound ? half : LANDS;
  const starts = lands - half;
  const ends = lands + half;
  const stays = Math.min(ends + STAYS / seconds, 0.8);
  return {
    drawn: wound ? 1 : ease(t / (starts + half * 0.5)),
    swung: 2 * ease((t - starts) / (2 * half)),
    left: 1 - ease((t - stays) / Math.min(1 - stays, RETURNS / seconds)),
  };
}

const quat = (turn: Turn | undefined): Quaternion =>
  new Quaternion().setFromEuler(new Euler(...(turn ?? [0, 0, 0])));
const turnOf = (q: Quaternion): Turn => {
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
};
/** From one turn to another the short way, `k` of it. */
export const between = (from: Turn | undefined, to: Turn, k: number): Turn =>
  k >= 1 ? to : turnOf(quat(from).slerp(quat(to), k));

/** Through three places, `s` from 0 to 2. */
function through(a: Point, b: Point, c: Point, s: number): Vector3 {
  const t = s / 2;
  const u = 1 - t;
  const at = (i: 0 | 1 | 2) => {
    const bend = 2 * b[i] - (a[i] + c[i]) / 2;
    return u * u * a[i] + 2 * u * t * bend + t * t * c[i];
  };
  return new Vector3(at(0), at(1), at(2));
}
const along = (a: number, b: number, c: number, s: number): number =>
  s < 1 ? lerp(a, b, s) : lerp(b, c, s - 1);
const turnAlong = (a: Turn, b: Turn, c: Turn, s: number): Turn => [
  along(a[0], b[0], c[0], s),
  along(a[1], b[1], c[1], s),
  along(a[2], b[2], c[2], s),
];

/** From the wrist to the middle of what the hand holds. */
const GRIP = 0.07;
/** How the chest lies, seen from the ground. */
const trunk = (p: Pose): Quaternion => quat(p.turns.hips).multiply(quat(p.turns.chest));
/** Between the hands on a long hilt. */
const HANDS = 0.17;

/**
 * An arm whose hand holds something at `at` that points along `way`, both from the chest. The
 * hand lies in line with the forearm as far as the grip lets it.
 */
function holding(side: "R" | "L", at: Vector3, way: Vector3, f: Frame): [Turn, Turn, Turn] {
  const x = side === "L" ? f.wide : -f.wide;
  const shoulder = new Vector3(x, f.shoulder, 0);
  const pole: Point = [x * 3, -1, -0.5];
  const z = way.clone().normalize();
  const wrist = at.clone();
  let arm: [Turn, Turn] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  const turned = new Quaternion();
  const basis = new Quaternion();
  // The wrist depends on how the hand lies, and that on the forearm: twice is near enough.
  for (let i = 0; i < 3; i++) {
    arm = limb(shoulder.toArray(), wrist.toArray(), [f.upper, f.fore], pole, "elbow");
    turned.copy(quat(arm[0])).multiply(quat(arm[1]));
    const y = new Vector3(0, 1, 0).applyQuaternion(turned);
    y.addScaledVector(z, -y.dot(z));
    if (y.lengthSq() < 1e-4) y.set(0, 1, 0).addScaledVector(z, -z.y);
    y.normalize();
    const right = new Vector3().crossVectors(y, z);
    basis.setFromRotationMatrix(new Matrix4().makeBasis(right, y, z));
    wrist.copy(at).addScaledVector(y, GRIP);
  }
  return [arm[0], arm[1], turnOf(turned.invert().multiply(basis))];
}

/**
 * Both hands on a long hilt at `at` (in arm lengths, from between the shoulders), its point `way`. `from`: how the
 * body was when that was so; what they hold stays there, though the body has turned or sunk since.
 */
export function holdBoth(p: Pose, m: Motion, at: Point, way: Point, from?: Pose): void {
  const f = m.frame ?? FRAME;
  const points = new Vector3(...way).normalize();
  const hand = new Vector3(...at).multiplyScalar(f.upper + f.fore);
  hand.y += f.shoulder;
  if (from) {
    const back = trunk(p).invert().multiply(trunk(from));
    points.applyQuaternion(back);
    hand.applyQuaternion(back);
    hand.add(new Vector3(0, from.lift - p.lift, 0).applyQuaternion(trunk(p).invert()));
  }
  for (const side of ["R", "L"] as const) {
    const [arm, fore, turn] = holding(side, hand, points, f);
    p.turns[`arm${side}`] = arm;
    p.turns[`fore${side}`] = fore;
    p.turns[`hand${side}`] = turn;
    hand.addScaledVector(points, -HANDS);
  }
}

/** Where the feet stand on guard: out to the side, and ahead. */
const STANDS = { L: [0.235, 0.12], R: [-0.235, -0.25] } as const;

/** Its place moved this far, and a foot takes a step after it. */
const FOLLOWS = 0.5;
/** A foot stays where it is while its place moves away from it by `far`, then steps after it: how far behind it is, and how high. */
function trails(far: number, early = 0): [behind: number, up: number] {
  const steps = Math.abs(far) / FOLLOWS + early;
  const whole = Math.floor(steps);
  const goes = ease((steps - whole - 0.4) / 0.6);
  return [
    Math.sign(far) * ((whole + goes) * FOLLOWS) - far,
    0.08 * Math.sin(Math.PI * goes) * Math.sign(Math.abs(far)),
  ];
}

/** A leg whose foot stands at `x`, `z` and `up` from the floor, its heel raised by `heel` (radians). */
function standing(
  p: Pose,
  side: "L" | "R",
  [x, up, z]: Point,
  heel: number,
  toes: number,
  f: Frame,
): [Turn, Turn, Turn] {
  const hips = quat(p.turns.hips);
  const joint = new Vector3(side === "L" ? f.leg : -f.leg, -f.drop, 0).applyQuaternion(hips);
  joint.add(new Vector3(p.aside ?? 0, f.hip + p.lift, p.forward));
  const ankle = f.hip - f.drop - f.thigh - f.shin;
  const back = hips.clone().invert();
  const way = new Vector3(x, ankle + up, z).sub(joint).applyQuaternion(back);
  const pole = new Vector3(Math.sin(toes), 0, Math.cos(toes)).applyQuaternion(back);
  const [thigh, shin] = limb(
    [0, 0, 0],
    way.toArray(),
    [f.thigh, f.shin],
    pole.toArray() as unknown as Point,
    "knee",
  );
  const leg = hips.multiply(quat(thigh)).multiply(quat(shin)).invert();
  const flat = new Quaternion().setFromEuler(new Euler(heel, toes, 0, "YXZ"));
  return [thigh, shin, turnOf(leg.multiply(flat))];
}

/** Where a foot stands, how far its heel is up and how far it is turned out (radians). */
type Foot = readonly [at: Point, heel: number, toes: number];

/** Sets both feet where they belong, `legs` of the way, with the body no higher than they reach: `weight` of that. */
function place(
  p: Pose,
  f: Frame,
  weight: number,
  legs: number,
  feet: Readonly<Record<"L" | "R", Foot>>,
): void {
  const long = (f.thigh + f.shin) * 0.99;
  const ankle = f.hip - f.drop - f.thigh - f.shin;
  const sides = ["L", "R"] as const;
  p.plants = weight;
  for (const side of sides) {
    const [at] = feet[side];
    const dx = at[0] - (p.aside ?? 0) - (side === "L" ? f.leg : -f.leg);
    const dz = at[2] - p.forward;
    const high = Math.sqrt(Math.max(0.05, long * long - dx * dx - dz * dz));
    p.lift = Math.min(p.lift, lerp(p.lift, high + at[1] + ankle + f.drop - f.hip, weight));
  }
  for (const side of sides) {
    const [at, heel, toes] = feet[side];
    const turns = standing(p, side, at, heel, toes, f);
    for (const [i, bone] of (["thigh", "shin", "foot"] as const).entries())
      p.turns[bone + side] = between(p.turns[bone + side], turns[i] as Turn, legs);
  }
}

/** How much of the feet a blow has: whoever runs or turns round goes on with that. */
const steady = (m: Motion): number => 1 - Math.max(ease((m.pace - 0.4) / 0.25), m.turning ?? 0);
const sizeOf = (f: Frame): number => (f.thigh + f.shin) / (FRAME.thigh + FRAME.shin);

/** Bends the pose into a blow. `drift`: how far its place has moved since the blow began, ahead and to the left. */
export function strikeWith(p: Pose, m: Motion, style: string, moment: Moment): void {
  const { drawn, swung, left } = moment;
  const blows = BLOWS[style];
  const blow = blows?.[(m.beat ?? 0) % blows.length];
  const k = drawn * left;
  if (!blow || k <= 0) return;
  const t = p.turns;
  const f = m.frame ?? FRAME;
  const { back, on, through: end } = blow;
  const size = sizeOf(f);
  const arms = f.upper + f.fore;
  const set = (bone: string, turn: Turn, by = k) => {
    t[bone] = between(t[bone], turn, by);
  };

  // --- hips and shoulders: the hips lead, the shoulders follow
  const late = Math.max(0, swung - 0.25 * Math.sin((Math.PI * swung) / 2));
  const hips = along(back.hips, on.hips, end.hips, swung);
  const chest = along(back.chest, on.chest, end.chest, late);
  const bow = along(back.bow, on.bow, end.bow, swung);
  const lean = lerp(-0.5 * blow.lean, blow.lean, ease(swung / 1.3));
  set("hips", turnOf(quat([lean, 0, 0]).multiply(quat([0, hips, 0]))));
  set("chest", [bow, chest, 0]);
  // The eyes stay on the enemy.
  set("head", [-bow * 0.5 - lean * 0.7, -(hips + chest) * 0.8, 0]);

  // --- arms
  const at = through(back.hand, on.hand, end.hand, late).multiplyScalar(arms);
  const way = through(back.points, on.points, end.points, late).normalize();
  const [armR, foreR, handR] = holding("R", at, way, f);
  set("armR", armR);
  set("foreR", foreR);
  set("handR", handR);
  const spell = isSpell(style);
  if (m.hold.both && !spell) {
    const other = blow.other ? along(...blow.other, late) * size : -HANDS;
    const [armL, foreL, handL] = holding("L", at.clone().addScaledVector(way, other), way, f);
    set("armL", armL);
    set("foreL", foreL);
    set("handL", handL);
  } else if (!m.hold.orb || spell) {
    const aside = m.hold.shield && (style === "cast" || style === "bless");
    const arm = aside ? SHIELD_ASIDE.arm : turnAlong(back.arm, on.arm, end.arm, late);
    const fore = aside ? SHIELD_ASIDE.fore : turnAlong(back.fore, on.fore, end.fore, late);
    set("armL", arm);
    set("foreL", fore);
    if (m.hold.shield) set("handL", [-Math.PI / 2 - bow - arm[0] - fore[0], 0, 0]);
  }

  // --- the weight and the feet; somebody on the run keeps running
  const plants = steady(m);
  if (plants <= 0) return;
  const weight = k * plants;
  const stepped = ease(swung / 0.9);
  p.forward = lerp(-blow.recoil, blow.lunge, ease(swung / 1.4)) * size * weight;
  p.lift = lerp(p.lift, -blow.sink * size * (0.15 + 0.85 * stepped), weight);
  const [ahead, aside] = m.drift ?? [0, 0];
  // The front foot goes out in a low arc, and comes back in another.
  const returning = Math.sin(Math.PI * left) * (swung >= 2 ? 1 : 0);
  const out = stepped * left;
  const [frontBehind, frontUp] = trails(ahead);
  const [rearBehind, rearUp] = trails(ahead, 0.3);
  const [beside, sideUp] = trails(aside);
  const front: Point = [
    STANDS.L[0] * size + beside * left,
    (Math.sin(Math.PI * stepped) * 0.1 + returning * 0.06) * size + (frontUp + sideUp) * left,
    (STANDS.L[1] + blow.step * out) * size + frontBehind * left,
  ];
  // The back foot stays where it was; only its heel comes up as the hips turn through.
  const up = ease((swung - 0.7) / 1.1) * left;
  const rear: Point = [
    STANDS.R[0] * size + beside * left,
    0.1 * up * size + returning * 0.03 + (rearUp + sideUp) * left,
    STANDS.R[1] * size + rearBehind * left + 0.05 * up * size,
  ];
  place(p, f, weight, plants, {
    L: [front, -0.25 * Math.sin(Math.PI * stepped), 0.1],
    R: [rear, 0.75 * up, -0.5 + 0.5 * up],
  });
}

/**
 * An archer's body, under arms that `pose.ts` has already turned: side on to the target, the weight on the
 * back leg while the string is drawn (`drawn`, 0 to 1), and over the front one as the arrow leaves (`loosed`).
 */
export function shootWith(p: Pose, m: Motion, drawn: number, loosed: number): void {
  const weight = drawn * steady(m);
  if (weight <= 0) return;
  const f = m.frame ?? FRAME;
  const size = sizeOf(f);
  // The hips take over a part of the shoulders' turn: the line of the shot stays.
  const yaw = -0.34 * weight;
  const [x, y, z] = p.turns.chest ?? [0, 0, 0];
  p.turns.hips = [0, yaw, 0];
  p.turns.chest = [x - 0.08 * weight * (1 - loosed), y - yaw, z];
  p.forward = lerp(-0.12, 0.08, loosed) * size * weight;
  p.lift = lerp(p.lift, -0.07 * size, weight);
  const [behind, up] = trails(m.drift?.[0] ?? 0);
  place(p, f, weight, steady(m), {
    L: [[STANDS.L[0] * size, up, (STANDS.L[1] + 0.16) * size + behind], 0, 0.1],
    R: [
      [STANDS.R[0] * size, up + 0.05 * loosed * size, (STANDS.R[1] - 0.06) * size + behind],
      0.4 * loosed,
      -0.95,
    ],
  });
}

/**
 * Struck: the body gives way to the other side, a foot steps after it to catch it, the knees give and
 * the arms are flung the other way. `k`: how much of it, `hard`: 1 for a plain blow.
 */
export function reelWith(
  p: Pose,
  m: Motion,
  k: number,
  { ahead, left, hard }: { ahead: number; left: number; hard: number },
): void {
  const j = k * hard;
  const f = m.frame ?? FRAME;
  const size = sizeOf(f);
  const weight = k * steady(m);
  const t = p.turns;
  const add = (bone: string, x: number, z = 0) => {
    const [a, b, c] = t[bone] ?? [0, 0, 0];
    t[bone] = [a + x, b, c + z];
  };
  // What is held stays up; the arms are late.
  add("armR", -0.35 * ahead * j, -0.3 * j);
  if (!m.hold.both) add("armL", (m.hold.shield ? -0.15 : -0.4) * ahead * j, 0.3 * j);
  if (weight <= 0) return;
  t.hips = between(t.hips, [-0.14 * ahead * j, 0, 0.14 * left * j], 1);
  p.forward = -0.2 * ahead * j * size * steady(m);
  p.aside = -0.16 * left * j * size * steady(m);
  p.lift = lerp(p.lift, -0.1 * hard * size, weight);
  const up = 0.08 * Math.sin(Math.PI * k) * size;
  const [behind, follows] = trails(m.drift?.[0] ?? 0);
  const [beside, sideways] = trails(m.drift?.[1] ?? 0);
  // Which foot catches it: the one on the side it is thrown to.
  const back = Math.max(0, ahead) * 0.3 * j * size;
  const on = Math.max(0, -ahead) * 0.3 * j * size;
  const [toLeft, toRight] = [
    Math.max(0, -left) * 0.2 * j * size,
    Math.max(0, left) * 0.2 * j * size,
  ];
  const moves = (far: number) => (far > 0.02 ? up : 0) + (follows + sideways) * k;
  place(p, f, weight, steady(m), {
    L: [
      [
        STANDS.L[0] * size + toLeft + beside * k,
        moves(on + toLeft),
        STANDS.L[1] * size + on + behind * k,
      ],
      0,
      0.1,
    ],
    R: [
      [
        STANDS.R[0] * size - toRight + beside * k,
        moves(back + toRight),
        STANDS.R[1] * size - back + behind * k,
      ],
      0.35 * Math.max(0, ahead) * k,
      -0.5,
    ],
  });
}

/**
 * A dodge: low and flat towards where it goes, off one foot and down on the other, `t` of it (0 to 1).
 * It looks where it looked before, whichever way that is.
 */
export function leapAside(p: Pose, m: Motion, t: number): void {
  const f = m.frame ?? FRAME;
  const size = sizeOf(f);
  const [x, z] = m.drift ?? [0, 0];
  const far = Math.hypot(x, z);
  const [ahead, left] = far > 0.02 ? [x / far, z / far] : [1, 0];
  const part = (from: number, to: number) => ease((t - from) / (to - from));
  const k = part(0, 0.12) * (1 - part(0.66, 1));
  if (k <= 0) return;
  /** In the air from the push to the landing. */
  const flies = part(0, 0.16) * (1 - part(0.42, 0.62));
  const lands = part(0.42, 0.62);
  const leans = lerp(1, -0.25, lands);
  const set = (bone: string, turn: Turn) => {
    p.turns[bone] = between(p.turns[bone], turn, k);
  };
  set("hips", [0.42 * ahead * leans, 0, -0.42 * left * leans]);
  set("chest", [0.2 + 0.16 * ahead * leans, -0.12, -0.18 * left * leans]);
  set("head", [-0.16 - 0.5 * ahead * leans, 0.12, 0.36 * left * leans]);
  if (!m.hold.both && m.hold.style !== "shoot") {
    // One arm goes back with what it holds, the other keeps the balance.
    set("armR", [0.55 * Math.max(0, ahead) - 0.15, 0, -0.75]);
    if (!m.hold.shield && !m.hold.orb) {
      set("armL", [-0.35 + 0.8 * Math.max(0, ahead) * leans, 0, 0.8]);
      set("foreL", [-0.55, 0, 0]);
    }
  }
  p.lift = lerp(p.lift, lerp(-0.1, -0.24, lands) * size, k);
  p.forward = lerp(p.forward, 0, k);
  // The foot on the side it goes to is the one that lands first.
  const first = left > 0.3 || (Math.abs(left) <= 0.3 && ahead > 0) ? "L" : "R";
  const foot = (side: "L" | "R"): Foot => {
    const leads = side === first;
    const reach = (leads ? lerp(0.3, 0.42, lands) : lerp(-0.72, -0.34, lands)) * size;
    const wide = (side === "L" ? 1 : -1) * f.leg * 1.2;
    const up = (leads ? 0.3 : 0.2) * flies * size;
    return [
      [wide + left * reach, up, ahead * reach],
      leads ? 0.25 * flies : 0.9 * Math.max(0, ahead) * flies + 0.4 * lands,
      side === "L" ? 0.1 : -0.3,
    ];
  };
  place(p, f, k, k, { L: foot("L"), R: foot("R") });
}

/** Seconds the legs hold out before somebody goes over on their back. */
export const GIVES = 0.26;
/** Struck down: it reels, one foot goes back but does not hold, the knees give and the arms fly up. */
export function giveWay(p: Pose, m: Motion): void {
  const f = m.frame ?? FRAME;
  const size = sizeOf(f);
  Object.assign(p.turns, {
    chest: [-0.12, 0.2, 0.08],
    head: [-0.38, 0.1, 0],
    armR: [-1.0, 0, -0.85],
    foreR: [-0.5, 0, 0],
    armL: [-0.9, 0, 0.75],
    foreL: [-0.7, 0, 0],
    cape: [0, 0, 0],
  } satisfies Record<string, Turn>);
  p.forward = -0.2 * size;
  p.lift = -0.36 * size;
  const back = 0.3;
  // The feet stay on the floor under a body that leans back already.
  p.turns.hips = [-back, 0, 0];
  place(p, f, 1, 1, {
    L: [[STANDS.L[0] * size, 0, (STANDS.L[1] + 0.06) * size], 0, 0.1],
    R: [[STANDS.R[0] * size, 0, (STANDS.R[1] - 0.12) * size], 0.6, -0.4],
  });
  p.turns.hips = [0, 0, 0];
  p.tip = back;
  p.rate = 15;
}
