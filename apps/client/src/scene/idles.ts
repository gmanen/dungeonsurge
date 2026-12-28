/**
 * What companions do at rest while the party explores (idles.json): sitting
 * down, stretching, warming their hands. Like `pose.ts`, which calls it:
 * angles worked out each frame, no recorded clips, and pure. Here most limbs
 * are told where the hand or the foot goes, and `limb` finds the angles, so
 * the same movement fits every person, whatever the length of their arms.
 */
import { Euler, Matrix4, Vector3 } from "three";
import type { Motion, Pose, Turn } from "./pose.ts";

/** Something to do at rest: `Idle.action` in idles.json names one. */
export type Activity =
  | "sit"
  | "stretch"
  | "scan"
  | "warm-hands"
  | "fold-arms"
  | "practise"
  | "sit-read"
  | "toss"
  | "trace"
  | "meditate"
  | "lean"
  | "browse"
  | "read-notices"
  | "sit-bench"
  | "look-over"
  | "nod"
  | "wave"
  | "brood"
  | "ache";

/** A small thing in the hands meanwhile. */
export type Trinket = "book" | "pebble" | "curio" | "flask";

export interface Busy {
  /** Both hands are needed: the torch is laid on the ground first. */
  handsFree?: boolean;
  /** Both hands hold it between them, or the hand named does. */
  holds?: { what: Trinket; in: "both" | "R" | "L" };
  /** The weapon is drawn. */
  drawn?: boolean;
  /** Fingers stretched, not closed. */
  open?: boolean;
  /** Down on the ground: what hangs at the belt is swung back, clear of it. */
  low?: boolean;
  /** Eyes closed. */
  shut?: boolean;
}

export const ACTIVITIES: Readonly<Record<Activity, Busy>> = {
  sit: { handsFree: true, open: true, low: true },
  stretch: { handsFree: true },
  scan: { open: true },
  "warm-hands": { handsFree: true, open: true },
  "fold-arms": { handsFree: true },
  practise: { handsFree: true, drawn: true },
  "sit-read": { handsFree: true, low: true, holds: { what: "book", in: "both" } },
  toss: { holds: { what: "pebble", in: "L" } },
  trace: { low: true },
  meditate: { handsFree: true, open: true, low: true, shut: true },
  // At something in the town that offers it.
  lean: { handsFree: true },
  browse: { handsFree: true, open: true },
  "read-notices": { handsFree: true, open: true },
  "sit-bench": { handsFree: true, open: true, low: true },
  "look-over": { handsFree: true },
  // Greetings, once each; no idle of the data names them.
  nod: {},
  wave: { open: true },
  // After a defeat, on the ground; no idle of the data names these two.
  brood: { handsFree: true, open: true, low: true },
  ache: { handsFree: true, open: true, low: true, shut: true },
};

/** The activity an idle's `action` names, or null for one this client does not know. */
export const activityOf = (action: string | null | undefined): Activity | null =>
  action != null && Object.hasOwn(ACTIVITIES, action) ? (action as Activity) : null;

/** Lengths of a person, in the figure's own units. */
export interface Frame {
  hip: number;
  /** From the hips up to the chest's joint, from there to the shoulders' height, and half their width. */
  chest: number;
  shoulder: number;
  wide: number;
  upper: number;
  fore: number;
  /** Half the width between the legs, and how far below the hips' joint they begin. */
  leg: number;
  drop: number;
  thigh: number;
  shin: number;
}

/** The people built in code. */
export const FRAME: Frame = {
  hip: 0.93,
  chest: 0.16,
  shoulder: 0.31,
  wide: 0.2,
  upper: 0.27,
  fore: 0.26,
  leg: 0.1,
  drop: 0.04,
  thigh: 0.43,
  shin: 0.42,
};

type Point = readonly [x: number, y: number, z: number];

const turnOf = (e: Euler): Turn => [e.x, e.y, e.z];

/**
 * The turns of a limb's two bones that bring its end from `root` to `end`,
 * the elbow or knee pointing towards `pole`. A knee bends one way, an elbow
 * the other. Out of reach, the limb is stretched towards it.
 */
export function limb(
  root: Point,
  end: Point,
  lengths: readonly [upper: number, lower: number],
  pole: Point,
  joint: "elbow" | "knee",
): [Turn, Turn] {
  const [a, b] = lengths;
  const way = new Vector3(...end).sub(new Vector3(...root));
  const far = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, way.length()));
  way.normalize();
  const out = new Vector3(...pole);
  out.addScaledVector(way, -out.dot(way)).normalize();
  // The corner at the root of the triangle, and the bend at the joint.
  const corner = Math.acos((a * a + far * far - b * b) / (2 * a * far));
  const bend = Math.PI - Math.acos((a * a + b * b - far * far) / (2 * a * b));
  const upper = way.multiplyScalar(Math.cos(corner)).addScaledVector(out, Math.sin(corner));
  // The bone hangs along its -y; the joint juts out along +z (a knee) or -z (an elbow).
  const y = upper.clone().negate();
  const z = out.addScaledVector(upper, -out.dot(upper)).normalize();
  if (joint === "elbow") z.negate();
  const x = new Vector3().crossVectors(y, z);
  const turn = new Euler().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  return [turnOf(turn), [joint === "knee" ? bend : -bend, 0, 0]];
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
/** 1 for `length` seconds out of every `every`, softly, starting at `from`. */
const spell = (time: number, every: number, from: number, length: number): number => {
  const t = ((time % every) + every) % every;
  return smooth((t - from) / 0.35) * (1 - smooth((t - from - length) / 0.35));
};

const SIDE = { R: -1, L: 1 } as const;
type Side = keyof typeof SIDE;

/** Seconds it takes to lay the torch on the ground or to pick it up again. */
export const LAY_SECONDS = 0.8;
/**
 * How much of the torch's way from the hand to the ground is done, `t` (0 to 1)
 * into laying it down or picking it up. It leaves the hand, and comes back to
 * it, only while the figure is bent down to it: never through the air.
 */
export const laidDown = (t: number, down: boolean): number =>
  down ? smooth((t - 0.65) / 0.3) : 1 - smooth((t - 0.45) / 0.3);
/** Whether it is bent down to it, `t` into it. */
export const bentDown = (t: number, down: boolean): boolean => down || t < 0.78;
/** Where the end of the torch that was in the hand lies: at its right side, clear of its legs. */
export const LAID: Point = [-0.42, 0.05, 0.26];

/** Under the breast of the usual body, from the hips' joint, and how much further out it is on somebody who can't fold their arms. */
const BREAST: Point = [0, 0.28, 0.17];
const STOUT = 0.075;

/** Changes the standing pose `p` into somebody busy with `m.doing`, or bent down to its torch. */
export function idlePose(p: Pose, m: Motion): void {
  const doing = m.stoop ? "stoop" : m.doing;
  if (!doing) return;
  const f = m.frame ?? FRAME;
  const t = p.turns;
  const since = m.since ?? 0;
  const breath = Math.sin(m.time * 1.7);
  const ankle = f.hip - f.drop - f.thigh - f.shin;

  /** Puts a foot down at `x`, `z` from the figure's middle, `y` above the ground. */
  const foot = (side: Side, [x, y, z]: Point, pole: Point, tilt = 0) => {
    const [thigh, shin] = limb(
      [SIDE[side] * f.leg, -f.drop, 0],
      [x, ankle + y - (f.hip + p.lift), z],
      [f.thigh, f.shin],
      pole,
      "knee",
    );
    t[`thigh${side}`] = thigh;
    t[`shin${side}`] = shin;
    t[`foot${side}`] = [tilt - thigh[0] - shin[0], 0, 0];
  };
  /** Brings a hand to a point measured from the chest's joint, and turned with it. */
  const hand = (side: Side, to: Point, pole: Point, tilt = 0) => {
    const [x, y, z] = m.manner?.fits?.([to[0], to[1] + f.chest, to[2]]) ?? [0, 0, 0];
    const at: Point = m.manner?.fits ? [x, y - f.chest, z] : to;
    const [arm, fore] = limb(
      [SIDE[side] * f.wide, f.shoulder, 0],
      at,
      [f.upper, f.fore],
      pole,
      "elbow",
    );
    t[`arm${side}`] = arm;
    t[`fore${side}`] = fore;
    t[`hand${side}`] = [tilt, 0, 0];
  };
  /** The same for a point measured from the hips, such as a knee, however the chest leans. */
  const handAt = (side: Side, at: Point, pole: Point, tilt = 0) => {
    const lean = new Euler(...(t.chest ?? [0, 0, 0]));
    const v = new Vector3(at[0], at[1] - f.chest, at[2]);
    v.applyMatrix4(new Matrix4().makeRotationFromEuler(lean).invert());
    hand(side, [v.x, v.y, v.z], pole, tilt);
  };
  /** Folds the arms, `low` further down. Round a stout body they don't reach: then the hands go to the hips. */
  const foldArms = (low = 0) => {
    const [, , front] = m.manner?.fits?.(BREAST) ?? BREAST;
    if (front > BREAST[2] + STOUT) {
      hand("R", [-0.215, 0.105 - f.chest, 0.05], [-1, 0.1, -0.45]);
      hand("L", [0.215, 0.105 - f.chest, 0.05], [1, 0.1, -0.45]);
      return;
    }
    hand("R", [0.12, 0.11 - low, 0.17], [-1, -1, 0.25]);
    hand("L", [-0.11, 0.14 - low, 0.22], [1, -1, 0.25]);
  };
  /** How high the hips are over a bench. */
  const BENCH = 0.68;
  const seat = 0.17 - f.hip;
  const crossLegs = () => {
    p.lift = seat;
    foot("R", [0.14, 0.02, 0.2], [-1, 0.25, 0.75], 0.9);
    foot("L", [-0.12, 0.02, 0.36], [1, 0.25, 0.75], 0.9);
  };
  const knee = f.thigh * 0.62;

  p.rate = since < 1 ? 5 : 11;
  t.hips = [0, 0, 0];
  switch (doing) {
    case "sit": {
      // One knee up with an arm over it, leaning back on the other hand.
      p.lift = seat;
      const look = Math.sin(m.time * 0.55);
      t.chest = [-0.16 + breath * 0.015, 0.1, 0.05];
      t.head = [0.24, look * 0.55, 0];
      foot("L", [0.15, 0, f.thigh * 0.9], [0.25, 1, 0.3]);
      foot("R", [-0.24, 0, f.thigh + f.shin * 0.72], [-0.35, 1, 0.1], -0.35);
      handAt("L", [0.17, f.thigh * 0.72, f.thigh * 0.95], [1, -0.4, 0], 0.5);
      handAt("R", [-0.3, 0.04 - 0.17 + 0.06, -0.24], [-0.6, 0, -1], -0.9);
      break;
    }
    case "sit-read": {
      crossLegs();
      const turnPage = spell(since, 4.2, 2.4, 0.35);
      t.chest = [0.2 + breath * 0.012, 0, 0];
      t.head = [0.62, Math.sin(m.time * 0.9) * 0.08, 0];
      handAt("L", [0.12, 0.2, 0.32], [1, -0.6, -0.2], -0.5);
      handAt(
        "R",
        [mix(-0.12, 0.05, turnPage), 0.2 + 0.09 * turnPage, 0.32],
        [-1, -0.6, -0.2],
        -0.5,
      );
      break;
    }
    case "meditate": {
      crossLegs();
      const deep = Math.sin(m.time * 0.95);
      t.chest = [-0.02 + deep * 0.03, 0, 0];
      t.head = [0.38 + deep * 0.03, 0, 0];
      handAt("L", [knee, 0.04, knee * 0.85], [1, 0.1, -0.6], -0.2);
      handAt("R", [-knee, 0.04, knee * 0.85], [-1, 0.1, -0.6], -0.2);
      break;
    }
    case "brood": {
      // The knees up, the forearms on them, the head hanging; now and then it is shaken. With the feet any nearer the
      // thighs come up through a coat.
      p.lift = seat;
      const no = spell(since + 5, 11, 7, 1.6) * Math.sin(m.time * 3.4) * 0.16;
      t.chest = [0.3 + breath * 0.014, 0, 0];
      t.head = [0.52, no, 0];
      foot("L", [0.15, 0, f.thigh * 1.42], [0.3, 1, 0.3]);
      foot("R", [-0.14, 0, f.thigh * 1.32], [-0.3, 1, 0.3]);
      handAt("L", [0.03, f.thigh * 0.74, f.thigh * 1.08], [1, 0.25, 0]);
      handAt("R", [-0.03, f.thigh * 0.66, f.thigh * 1.04], [-1, 0.25, 0]);
      break;
    }
    case "ache": {
      // Bent over an arm pressed to the side, one leg stretched out: nothing moves but the breath.
      p.lift = seat;
      t.chest = [0.3 + breath * 0.02, 0.05, -0.1];
      t.head = [0.52, 0.12, -0.06];
      foot("L", [0.16, 0, f.thigh * 1.3], [0.35, 1, 0.3]);
      foot("R", [-0.2, 0, f.thigh + f.shin * 0.8], [-0.3, 1, 0.1], -0.35);
      handAt("L", [0.12, f.thigh * 0.8, f.thigh * 1.02], [1, 0.1, 0], 0.4);
      hand("R", [0.02, 0.06, 0.17], [-1, -0.7, 0.2]);
      break;
    }
    case "warm-hands": {
      // Leaning in, both palms to the fire; now and then it rubs them.
      p.forward = 0.12;
      const rub = spell(since, 5, 3, 1.1);
      const quick = Math.sin(m.time * 15) * 0.045 * rub;
      const drift = Math.sin(m.time * 1.3) * 0.02 * (1 - rub);
      t.chest = [0.2 + breath * 0.015, 0, 0];
      t.head = [0.22, Math.sin(m.time * 0.5) * 0.18, 0];
      const x = mix(0.15, 0.045, rub);
      hand("L", [x, 0.12 + drift, 0.4 + quick], [0.7, -1, 0], mix(-0.35, -0.2, rub));
      hand("R", [-x, 0.12 - drift, 0.4 - quick], [-0.7, -1, 0], mix(-0.35, -0.2, rub));
      break;
    }
    case "fold-arms": {
      // Weight on one leg, a foot tapping when the wait gets long.
      const tap = spell(since, 6, 3, 1.6) * Math.max(0, Math.sin(m.time * 9));
      p.lift = -0.03;
      foot("R", [-0.11, 0, -0.03], [-0.15, 0, 1]);
      foot("L", [0.2, 0, 0.13], [0.3, 0, 1], -0.35 * tap);
      t.chest = [-0.06 + breath * 0.02, 0.08, -0.04];
      t.head = [0.12, Math.sin(m.time * 0.6) * 0.45, 0.05];
      foldArms();
      break;
    }
    case "lean": {
      // Its back to the wall, a foot up against it, arms folded, watching who goes by.
      const look = Math.sin(m.time * 0.42) + 0.4 * Math.sin(m.time * 1.03);
      p.lift = -0.04;
      p.tip = 0.09;
      foot("R", [-0.1, 0, 0.17], [-0.15, 0, 1], -0.09);
      foot("L", [0.12, f.shin * 0.62, -0.1], [0.3, 0.15, 1], 0.35);
      t.chest = [-0.03 + breath * 0.018, 0, 0];
      t.head = [0.16, look * 0.42, 0.03];
      foldArms(0.02);
      break;
    }
    case "browse": {
      // Bent over the wares, from one end to the other; now and then a hand goes out to something.
      const along = Math.sin(since * 0.8);
      const touch = spell(since, 4.6, 1.8, 1.5);
      foot("L", [0.15, 0, 0.12], [0.2, 0, 1]);
      foot("R", [-0.13, 0, -0.07], [-0.2, 0, 1]);
      t.chest = [mix(0.2, 0.34, touch) + breath * 0.012, along * 0.22, 0];
      t.head = [mix(0.34, 0.26, touch), along * 0.3, along * 0.05];
      hand(
        "R",
        [mix(-0.09, -0.12, touch), mix(0.1, 0.1, touch), mix(0.19, 0.46, touch)],
        [-1, -1, -0.2],
        mix(0, -0.5, touch) + Math.sin(m.time * 5) * 0.12 * touch,
      );
      hand("L", [0.1, 0.04, 0.17], [1, -0.7, -0.3]);
      break;
    }
    case "read-notices": {
      // A hand at the chin, line after line; then a finger on the one that will do.
      const line = (since * 0.55) % 1;
      const point = spell(since, 6.5, 3.8, 1.6);
      foot("L", [0.16, 0, 0.1], [0.25, 0, 1]);
      foot("R", [-0.11, 0, -0.04], [-0.2, 0, 1]);
      t.chest = [mix(0.02, 0.1, point) + breath * 0.012, 0.1 * point, 0.03];
      t.head = [
        -0.06 + 0.05 * Math.floor((since * 0.55) % 4),
        mix(0.2, -0.2, smooth(line * 1.15)),
        0.06,
      ];
      hand(
        "R",
        [
          mix(-0.02, -0.12, point),
          mix(f.shoulder + 0.1, f.shoulder + 0.05, point),
          mix(0.16, 0.44, point),
        ],
        [-1, -1, 0],
        -0.2 * point,
      );
      hand("L", [-0.06, 0.06, 0.18], [1, -0.8, 0]);
      break;
    }
    case "sit-bench": {
      // Upright on a bench, hands on the thighs, one foot a little forward, watching who goes by.
      const look = Math.sin(m.time * 0.4) + 0.4 * Math.sin(m.time * 0.93);
      p.lift = BENCH - f.hip;
      t.chest = [0.06 + breath * 0.016, look * 0.06, 0];
      t.head = [0.08, look * 0.4, 0.02];
      foot("L", [0.15, 0, f.thigh * 0.95], [0.15, 0.5, 1]);
      foot("R", [-0.14, 0, f.thigh * 1.2], [-0.15, 0.5, 1]);
      handAt("L", [0.13, 0.1, f.thigh * 0.62], [1, -0.2, -0.6], -0.2);
      handAt("R", [-0.13, 0.1, f.thigh * 0.66], [-1, -0.2, -0.6], -0.2);
      break;
    }
    case "look-over": {
      // Hands behind the back, bent forward to see it closely, then straight again to see all of it.
      const near = 0.5 + 0.5 * Math.sin(since * 0.9 - 1.2);
      foot("L", [0.13, 0, 0.09], [0.2, 0, 1]);
      foot("R", [-0.12, 0, -0.06], [-0.2, 0, 1]);
      t.chest = [mix(-0.03, 0.26, near) + breath * 0.012, Math.sin(since * 0.5) * 0.12, 0];
      t.head = [mix(-0.16, 0.1, near), Math.sin(since * 0.5) * 0.28, 0.07 * near];
      hand("L", [0.05, -0.05, -0.2], [1, -0.3, -0.5]);
      hand("R", [-0.05, -0.02, -0.22], [-1, -0.3, -0.5]);
      break;
    }
    case "nod": {
      // Twice, the second one small.
      const down =
        Math.sin(Math.min(1, since / 0.55) * Math.PI) +
        0.5 * Math.sin(Math.min(1, Math.max(0, since - 0.6) / 0.45) * Math.PI);
      p.rate = 14;
      t.chest = [0.07 * down, 0, 0];
      t.head = [0.4 * down, 0, 0.04];
      break;
    }
    case "wave": {
      const up = smooth(since / 0.3) * (1 - smooth((since - 1.5) / 0.35));
      const swing = Math.sin(since * 11) * up;
      p.rate = 14;
      t.chest = [-0.03 * up, 0, 0.05 * up];
      t.head = [-0.02, 0, 0.09 * up];
      hand(
        "L",
        [
          mix(f.wide + 0.04, f.wide + 0.24 + 0.08 * swing, up),
          mix(-0.18, f.shoulder + 0.4, up),
          mix(0.04, 0.16, up),
        ],
        [1, -0.6, -0.4],
      );
      t.handL = [0, 0, 0.3 * swing];
      break;
    }
    case "scan": {
      // A hand over the eyes, turning slowly from side to side.
      const turn = Math.sin(since * 1.05);
      t.hips = [0, turn * 0.18, 0];
      t.chest = [0.1, turn * 0.5, 0];
      t.head = [0.1, turn * 0.15, 0];
      foot("L", [0.14, 0, 0.16], [0.2, 0, 1]);
      foot("R", [-0.13, 0, -0.08], [-0.2, 0, 1]);
      hand("L", [0.09, f.shoulder + 0.37, 0.27], [1, -0.1, 0.1], 0);
      t.handL = [0, 0, 0.5];
      break;
    }
    case "stretch": {
      // Arms overhead and up on the toes, then a lean to each side.
      const up = smooth(since / 0.9) * (1 - smooth((since - 2) / 0.5));
      const side = smooth((since - 2.3) / 0.4) * (1 - smooth((since - 4.1) / 0.4));
      const lean = Math.sin((since - 2.4) * 3.4) * side;
      p.lift = 0.05 * up;
      foot("L", [0.14, 0.05 * up, 0], [0, 0, 1], 0.35 * up);
      foot("R", [-0.14, 0.05 * up, 0], [0, 0, 1], 0.35 * up);
      t.chest = [-0.2 * up, 0, 0.3 * lean];
      t.head = [mix(0.1, -0.12, up), 0, 0.12 * lean];
      const top = f.shoulder + (f.upper + f.fore) * 0.92;
      const hipSide = f.wide + 0.02;
      hand(
        "L",
        [mix(hipSide, 0.07, up), mix(-0.1, top, up), mix(0.02, 0.1 * up, up)],
        [1, 0, -0.5],
      );
      hand(
        "R",
        [mix(-hipSide, -0.07, up), mix(-0.1, top, up), mix(0.02, 0.1 * up, up)],
        [-1, 0, -0.5],
      );
      break;
    }
    case "toss": {
      const beat = tossBeat(m.time);
      // The hand dips to catch and rises to throw.
      const dip = beat.air > 0 ? Math.sin(beat.air * Math.PI) * 0.02 : -0.05 * beat.held;
      foot("L", [0.16, 0, 0.08], [0.2, 0, 1]);
      foot("R", [-0.11, 0, -0.04], [-0.2, 0, 1]);
      t.chest = [0.02, -0.12, 0.03];
      t.head = [0.28 - 0.22 * Math.sin(beat.air * Math.PI), 0.3, 0];
      hand("L", [0.2, 0.06 + dip, 0.32], [0.6, -1, -0.3], -0.3);
      break;
    }
    case "trace": {
      // Down on one knee, a finger drawing in the dust.
      const a = m.time * 1.6;
      p.lift = f.thigh * 0.98 + 0.06 - f.hip;
      foot("L", [0.13, 0, 0.3], [0.2, 0, 1]);
      t.thighR = [0.12, 0, -0.1];
      t.shinR = [1.45, 0, 0];
      t.footR = [0.55, 0, 0];
      t.chest = [0.92, -0.35, 0.1];
      t.head = [0.05, 0.2, 0];
      handAt(
        "L",
        [0.3 + Math.cos(a) * 0.08, 0.1 - (f.hip + p.lift), 0.42 + Math.sin(a * 2) * 0.06],
        [1, 0.2, 0],
        0.3,
      );
      break;
    }
    case "stoop": {
      // Down on one knee, the right hand on the ground beside it.
      p.rate = 12;
      p.lift = f.thigh * 0.98 + 0.06 - f.hip;
      foot("L", [0.13, 0, 0.3], [0.2, 0, 1]);
      t.thighR = [0.12, 0, -0.1];
      t.shinR = [1.45, 0, 0];
      t.footR = [0.55, 0, 0];
      t.chest = [0.95, -0.15, 0.4];
      t.head = [-0.15, -0.3, -0.15];
      handAt("R", [LAID[0], LAID[1] + 0.05 - (f.hip + p.lift), LAID[2]], [-1, 0.2, -0.3]);
      hand("L", [f.wide + 0.02, -0.02, 0.24], [1, -0.4, -0.4]);
      break;
    }
    case "practise":
      // Blows in the air: see `poseHumanoid`.
      break;
  }
}

const TOSS_SECONDS = 1.25;
/** Where the pebble is in its round: `air` goes 0 to 1 while it flies, `held` 0 to 1 while the hand has it. */
export function tossBeat(time: number): { air: number; held: number } {
  const t = (time / TOSS_SECONDS) % 1;
  return t < 0.55
    ? { air: t / 0.55, held: 0 }
    : { air: 0, held: Math.sin(((t - 0.55) / 0.45) * Math.PI) };
}
/** How high the pebble flies over the hand. */
export const tossHeight = (time: number): number => {
  const { air } = tossBeat(time);
  return 4 * air * (1 - air) * 0.5;
};

/** A practice blow every so many seconds: drawn back slowly, struck, held. */
const PRACTICE_SECONDS = 2;
export function practice(since: number): { windup: number | null; strike: number | null } {
  const t = since - 0.6;
  if (t < 0) return { windup: null, strike: null };
  const beat = t % PRACTICE_SECONDS;
  if (beat < 0.75) return { windup: beat / 0.75, strike: null };
  if (beat < 1.35) return { windup: null, strike: (beat - 0.75) / 0.6 };
  return { windup: null, strike: null };
}
