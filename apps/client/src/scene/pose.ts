/**
 * Animation: which way every bone turns, worked out each frame from what the
 * figure is doing (no recorded clips). `poseHumanoid` and the beasts' poses
 * return targets; the figure turns its bones towards them, so one movement
 * flows into the next. Pure.
 *
 * Angles, for limbs that hang down and a figure that faces +z: a negative x
 * swings forward, a positive one back; for the right side a negative z lifts
 * outwards, for the left a positive one.
 */
import {
  between,
  GIVES,
  giveWay,
  holdBoth,
  leapAside,
  momentOf,
  reelWith,
  shootWith,
  strikeWith,
  wholeBody,
  isSpell,
  type Spell,
} from "./blows.ts";
import type { StrikeStyle } from "./models/gear.ts";
import { FRAME, idlePose, practice, type Activity, type Busy, type Frame } from "./idles.ts";
import { SPIDER_SPLAY } from "./models/beasts.ts";
import { carryTorch, standPose, type Manner, type Standing } from "./stances.ts";

export type Turn = [x: number, y: number, z: number];

export interface Pose {
  turns: Record<string, Turn>;
  /** The whole figure moved: up, forwards (scene units), and tipped over backwards (radians). */
  lift: number;
  forward: number;
  /** And to its left. */
  aside?: number;
  tip: number;
  /** How far a blow has the feet: they stand where it put them (`blows.ts`). */
  plants?: number;
  /** How quickly the bones follow, per second. */
  rate: number;
  /** How far the hands are open, where the pose says so. */
  open?: { R?: number; L?: number };
}

/** A movement that plays once. */
export type Gesture =
  | "strike"
  | "cast"
  | "bless"
  | "shout"
  | "hit"
  | "block"
  | "dodge"
  | "reach"
  /** Drinks from a flask. */
  | "drink"
  // Exploring: a companion busy with a prop (interests.json `action`, see ACTION_GESTURES).
  | "read"
  | "rummage"
  | "kick"
  | "inspect";

/**
 * The gesture each interest `action` (interests.json) plays. Kept here, apart
 * from the bones it moves, so a new character model only needs the gestures.
 */
export const ACTION_GESTURES: Readonly<Record<string, Gesture>> = {
  read: "read",
  inspect: "inspect",
  kick: "kick",
  "pick-up": "reach",
  rummage: "rummage",
};

/** What only somebody exploring has time for: a fight cuts it short. */
export const isPastime = (gesture: Gesture): boolean =>
  gesture === "drink" || Object.values(ACTION_GESTURES).includes(gesture);

/** What the hands need for such a gesture (as `ACTIVITIES` says for what is done at rest). */
export const GESTURE_NEEDS: Readonly<Partial<Record<Gesture, Busy>>> = {
  read: { handsFree: true, holds: { what: "book", in: "both" } },
  rummage: { handsFree: true },
  inspect: { handsFree: true, holds: { what: "curio", in: "R" } },
  // With the left hand: the right one may keep its torch, and the feet may go on.
  drink: { holds: { what: "flask", in: "L" } },
};

/** How far a flask is tipped, `t` of the way through drinking from it. */
export const tipped = (t: number): number =>
  ease(Math.min(1, Math.max(0, (t - 0.24) / 0.16))) *
  (1 - ease(Math.min(1, Math.max(0, (t - 0.72) / 0.1))));

export interface Motion {
  /** Seconds the figure has been alive, for breathing and swaying. */
  time: number;
  /** Where it is in its step, in radians, and how fast it goes: 0 standing, 1 a full run. */
  stride: number;
  pace: number;
  /** How much of its way leads to its left (1) or right (-1) while the stride runs forwards. */
  aside?: number;
  /** Setting off (up to 1) or stopping (down to -1), and rounding a corner to its left (1) or right (-1). */
  surge?: number;
  bank?: number;
  /** How far the weapon has gone back to trail behind whoever runs on guard (0 to 1). */
  trail?: number;
  /** Turning round: how busy the feet are with it (0 to 1), and how far it still has to its left, in radians. */
  turning?: number;
  turn?: number;
  /** In a robe down to the ground: short steps, and the heels stay under it. */
  robed?: boolean;
  /** Where the last blow came from: 1 ahead to -1 behind, 1 its left to -1 its right. */
  blow?: { ahead: number; left: number; hard: number } | undefined;
  /** How it fell, and for how many seconds now. Without: flat on the back. */
  fall?: { how: Fall; side: 1 | -1; t: number } | undefined;
  /** The blow being wound up: how, and how far (0 to 1). */
  windup: { style: StrikeStyle | Spell; t: number } | null;
  /** The gesture playing, and how far. */
  gesture: {
    kind: Gesture;
    style: StrikeStyle;
    t: number;
    seconds?: number;
    wound?: boolean;
  } | null;
  /** Which of several blows in a row this is, from 0, and how far its place moved since it began: ahead, to the left. */
  beat?: number;
  drift?: readonly [ahead: number, left: number];
  /** Armed and on guard, or at ease with a torch. */
  guard: boolean;
  /** Off guard, with nothing in hand: no torch either. */
  free?: boolean;
  /** Looks at whoever stands before it. */
  attentive?: boolean;
  /** Holds something out in its right hand. */
  offers?: boolean;
  /** How it stands when it stands about (`stances.ts`), and where a hilt is to lay a hand on. */
  manner?: Manner | undefined;
  hilt?: Standing["hilt"];
  down: boolean;
  asleep: boolean;
  stunned: boolean;
  /** What it is doing at rest, and for how many seconds now. */
  doing?: Activity | null;
  /** Bent down to lay its torch on the ground, or to pick it up. */
  stoop?: boolean;
  since?: number;
  /** Its lengths, where they are not those of the people built in code. */
  frame?: Frame;
  /** It shoots from a crouch. */
  crouches?: boolean;
  /** Waits with its weapon low, as monsters do. */
  low?: boolean;
  /** What it holds: it shapes the guard. */
  hold: {
    style: StrikeStyle;
    both: boolean;
    shield: boolean;
    orb?: boolean;
    /** Its head is too heavy to hold up while waiting: it stands on the floor. */
    rests?: boolean;
  };
}

/** On its back, on its face, on one side, or first to its knees and then on its face or its side. */
export type Fall = "back" | "front" | "side" | "knees-front" | "knees-side";

/** How somebody falls who was struck from there; `chance` from 0 to 1. */
export function fallFrom(ahead: number, left: number, chance: number): Fall {
  if (ahead < -0.4) return "front";
  if (Math.abs(left) > 0.75) return "side";
  return chance < 0.45 ? "back" : chance < 0.75 ? "knees-front" : "knees-side";
}

/** A body on its side may lie at most this far from straight across the view. */
const ASLANT = Math.PI / 7;

/**
 * How far somebody facing `angle` turns while they fall on their side. Seen from above and
 * behind, a body that lies away from the camera looks half upright: across the view it lies.
 */
export function layAcross(how: Fall, angle: number, away: number): number {
  if (how !== "side" && how !== "knees-side") return 0;
  // On its side it lies square to where it faces: it has to face to or from the camera.
  const off = Math.atan(Math.tan(angle - away));
  return -Math.sign(off) * Math.max(0, Math.abs(off) - ASLANT);
}

/**
 * The same for people, who all fall on their backs: their feet do not point at the camera, or the
 * player looks up a coat or a robe and sees no face.
 */
export function backAcross(angle: number, away: number): number {
  const off = Math.atan(Math.tan(angle - away));
  return (off < 0 ? -1 : 1) * Math.max(0, Math.PI / 2 - ASLANT - Math.abs(off));
}

/** How much of that turn is done, `t` seconds after it was struck down. */
export const laid = (how: Fall, t: number): number =>
  ease(Math.min(1, Math.max(0, (how === "knees-side" ? t - ON_KNEES : t) / 0.4)));

/** The same for the body: how far it, then its head and arms, have come to lie on the floor. */
export function lies(how: Fall, t: number): readonly [body: number, late: number] {
  const since =
    t - (how === "back" ? GIVES + 0.05 : how.startsWith("knees") ? ON_KNEES + 0.1 : 0.1);
  const part = (after: number) => ease(Math.min(1, Math.max(0, (since - after) / 0.32)));
  return [part(0), part(0.13)];
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => t * t * (3 - 2 * t);
/** How far a blow is drawn back, `t` of the way to it: most of it early, then ever a little more. */
const drawnBack = (t: number): number => 0.9 * ease(Math.min(1, t * 1.6)) + 0.16 * t * t;
/** 0 at the ends, 1 in the middle. */
const arc = (t: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, t)));

const still = (): Pose => ({ turns: {}, lift: 0, forward: 0, tip: 0, rate: 14 });

/** Points the held thing at `pitch` above the horizon, whatever the arm does. */
function aimHand(p: Pose, side: "R" | "L", pitch: number): void {
  const x = (bone: string) => p.turns[bone]?.[0] ?? 0;
  p.turns[`hand${side}`] = [
    -pitch - x("hips") - x("chest") - x(`arm${side}`) - x(`fore${side}`),
    0,
    0,
  ];
}

/** From this pace on it runs. */
const RUN_FROM = 0.6;
/** 0 at a walk, 1 at a full run. */
export const running = (pace: number): number =>
  ease(Math.min(1, Math.max(0, (pace - RUN_FROM) / 0.6)));

/** How far a person gets in two steps, at a walk and at a full run, in its own lengths. */
export const STEP = 1.65;
export const LEAP = 3;
export const stepLength = (pace: number): number => STEP + (LEAP - STEP) * running(pace);

/** Legs shorter than this cannot take a whole step. */
const SHORT_LEGS = 0.6;
/** The share of a whole step that these legs can take. */
export const strideOf = (frame: Frame): number =>
  Math.min(1, (frame.thigh + frame.shin) / SHORT_LEGS);

/** In a long robe steps are this much shorter. */
export const ROBE_STEP = 0.5;
/** A step aside is this much shorter than one ahead. */
export const SIDLE = 0.65;
/** The hips turn this share of the way to where somebody goes, and no further than this (radians). */
const HIPS_FOLLOW = 0.8;
const HIPS_MOST = 0.9;
/**
 * Whoever goes `aside` (1: all of the way to the left) while facing an enemy turns the hips that way
 * and runs on, as people do: how far the hips turn to the left, and how much is left for the feet.
 */
export function hipsFollow(aside: number): { turn: number; aside: number } {
  const way = Math.asin(Math.max(-1, Math.min(1, aside)));
  const turn = Math.sign(way) * Math.min(HIPS_MOST, Math.abs(way) * HIPS_FOLLOW);
  return { turn, aside: Math.sin(way - turn) };
}
/** A foot goes no further than this across to the other side, or the legs would tangle. */
const ACROSS = 0.07;
/** Thigh, shin and foot, and how far the leg swings out to the left. */
type Leg = [thigh: number, shin: number, foot: number, out: number];

/**
 * The legs of a person on the move: thigh, shin and foot of each, and how far
 * the hips rise. A foot on the ground stays where it is while the body passes
 * over it, then swings to the front in an arc; at a run both are off the
 * ground for a moment.
 */
function stepping(m: Motion, run: number): { L: Leg; R: Leg; lift: number } {
  const { thigh, shin } = m.frame ?? FRAME;
  const long = thigh + shin;
  /** The share of the time a foot is down, and how far the body gets meanwhile. */
  const down = lerp(0.5, 0.33, run);
  // On the spot the feet go up and down only.
  const going = Math.min(1, m.pace * 3);
  const share = going > 0 ? going / Math.max(going, m.turning ?? 0) : 0;
  const short = (m.robed ? ROBE_STEP : 1) * strideOf(m.frame ?? FRAME);
  const reach = down * stepLength(m.pace) * short * share;
  // Setting off, the feet push from behind the body; to stop, they are put down well ahead of it.
  const lead = 0.44 - 0.14 * (m.surge ?? 0) * going;
  const [front, back] = [lead * reach, (lead - 1) * reach];
  // Low enough for the front leg to touch the ground, higher as the body passes over the foot.
  const drop = long - Math.sqrt((long * 0.985) ** 2 - front ** 2);
  // Stepping aside, the feet go across instead of ahead, but do not get past each other.
  const { aside } = hipsFollow(m.aside ?? 0);
  const onward = Math.sqrt(Math.max(0, 1 - aside * aside));
  const turn = m.stride / (Math.PI * 2) - 0.25;
  const half = (((turn * 2) % 1) + 1) % 1;
  const on = Math.min(1, half / (down * 2));
  const off = Math.max(0, (half - down * 2) / Math.max(0.001, 1 - down * 2));
  const lift =
    -drop * (1 - 0.4 * Math.sin(Math.PI * on) ** 2) -
    // The knees take the weight of a stop.
    0.07 * Math.max(0, -(m.surge ?? 0)) +
    (0.09 + 0.05 * (m.manner?.gait?.bounce ?? 0)) * run * Math.sin(Math.PI * off);
  const leg = (at: number, side: 1 | -1): Leg => {
    const phase = ((at % 1) + 1) % 1;
    const stands = phase < down;
    const u = stands ? phase / down : (phase - down) / (1 - down);
    const swung = stands ? lerp(front, back, u) : lerp(back, front, ease(u));
    const ahead = swung * onward;
    // The heel comes up before the toes leave the ground.
    const heel = 0.07 * short * (stands ? Math.max(0, (u - 0.65) / 0.35) ** 2 : 1 - u);
    const up = heel + (stands ? 0 : lerp(0.1, 0.34, run) * short * Math.sin(Math.PI * u ** 0.8));
    const deep = long + lift - up;
    // Short legs cannot lift a foot as high as a fast step asks: the knee bends only so far.
    const least = Math.max(long * 0.35, Math.abs(thigh - shin) * 1.02);
    const far = Math.min(long * 0.999, Math.max(least, Math.hypot(ahead, deep)));
    const knee = Math.PI - Math.acos((thigh ** 2 + shin ** 2 - far ** 2) / (2 * thigh * shin));
    const hip =
      -Math.atan2(ahead, deep) -
      Math.acos(Math.min(1, (thigh ** 2 + far ** 2 - shin ** 2) / (2 * thigh * far)));
    const tilt = stands ? heel * 6 - 0.2 * Math.max(0, 1 - u * 6) : lerp(0.42, -0.2, u);
    const out = Math.max(-ACROSS, swung * aside * SIDLE * side) * side;
    return [hip, knee, tilt - hip - knee, Math.atan2(out, deep)];
  };
  return { L: leg(turn, 1), R: leg(turn + 0.5, -1), lift };
}

export function poseHumanoid(m: Motion): Pose {
  if (m.doing === "practise" && !m.down) {
    // Blows in the air, the same as in a fight.
    const blow = practice(m.since ?? 0);
    const { style } = m.hold;
    return poseHumanoid({
      ...m,
      doing: null,
      guard: true,
      windup: blow.windup === null ? null : { style, t: blow.windup },
      gesture: blow.strike === null ? null : { kind: "strike", style, t: blow.strike },
    });
  }
  const p = still();
  const t = p.turns;
  const breath = Math.sin(m.time * 1.9);
  const { hold } = m;

  if (m.down && m.fall && m.fall.t < GIVES) {
    giveWay(p, m);
    return p;
  }
  if (m.down) {
    // Flat on the back, one arm flung out, legs together (a coat or a robe keeps them covered).
    Object.assign(t, {
      hips: [0, 0, 0],
      chest: [0.08, 0.1, 0],
      head: [-0.15, 0.5, 0],
      armR: [-0.3, 0, -1.25],
      foreR: [-0.4, 0, 0],
      armL: [0.1, 0, 0.6],
      foreL: [-0.7, 0, 0],
      thighR: [-0.06, 0, -0.1],
      shinR: [0.1, 0, 0],
      thighL: [-0.14, 0, 0.04],
      shinL: [0.3, 0, 0],
      cape: [0, 0, 0],
    } satisfies Record<string, Turn>);
    // What it held lies flat beside it; a shield lies face up.
    aimHand(p, "R", -1.5);
    aimHand(p, "L", hold.shield ? Math.PI / 2 : -1.5);
    // A bow lies on its flat side.
    if (hold.style === "shoot") (t.handL as Turn)[2] = Math.PI / 2;
    p.tip = Math.PI / 2;
    p.lift = -0.74;
    // The legs are gone: from there it goes fast.
    p.rate = m.fall ? falling(m.fall.t - GIVES + 0.12) : 7;
    return p;
  }

  if (m.asleep) {
    // Sitting on the ground, chin on the chest.
    const nod = Math.sin(m.time * 1.1) * 0.05;
    Object.assign(t, {
      hips: [-0.12, 0, 0],
      chest: [0.42 + nod, 0, 0],
      head: [0.5 + nod, 0.12, 0],
      armR: [-0.75, 0, -0.2],
      foreR: [-0.8, 0, 0.3],
      armL: [-0.75, 0, 0.2],
      foreL: [-0.8, 0, -0.3],
      thighR: [-1.55, 0, -0.3],
      shinR: [1.15, 0, 0],
      thighL: [-1.35, 0, 0.3],
      shinL: [1.35, 0, 0],
      cape: [0.1, 0, 0],
    } satisfies Record<string, Turn>);
    aimHand(p, "R", -0.15);
    aimHand(p, "L", hold.shield ? -1.2 : 0);
    p.lift = -0.76;
    return p;
  }

  // --- legs: the step, or a stance ---------------------------------------------
  const s = Math.sin(m.stride);
  const run = running(m.pace);
  const swing = 0.35 + 0.4 * Math.min(1.2, m.pace);
  const walking = Math.min(1, m.pace * 3);
  const wide = m.guard ? 0.16 : 0.05;
  /** The feet are busy walking or turning. */
  const busy = Math.max(walking, m.turning ?? 0);
  const legs = stepping(m, run);
  t.thighL = [
    lerp(m.guard ? -0.32 : 0, legs.L[0], busy),
    0,
    wide * (1 - walking * 0.7) + legs.L[3] * busy,
  ];
  t.thighR = [
    lerp(m.guard ? 0.16 : 0, legs.R[0], busy),
    0,
    -wide * (1 - walking * 0.7) + legs.R[3] * busy,
  ];
  t.shinL = [lerp(m.guard ? 0.36 : 0.02, legs.L[1], busy), 0, 0];
  t.shinR = [lerp(m.guard ? 0.3 : 0.02, legs.R[1], busy), 0, 0];
  t.footL = [lerp(m.guard ? -0.04 : 0, legs.L[2], busy), 0, 0];
  t.footR = [lerp(m.guard ? -0.42 : 0, legs.R[2], busy), 0, 0];
  p.lift = lerp(m.guard ? -0.035 : 0, legs.lift, busy) + breath * 0.004;
  // Quick steps are followed closely, or the legs would lag behind and shuffle.
  p.rate = 14 + 26 * Math.min(1, Math.max(m.pace * 1.5, (m.turning ?? 0) * 0.8));
  t.hips = [0, s * 0.14 * walking, 0];
  t.chest = [
    0.02 + breath * 0.018 + (m.guard ? 0.13 : 0.16) * m.pace * walking,
    -s * 0.24 * walking + (m.guard ? -0.22 * (1 - walking) : 0),
    0,
  ];
  // Running in a fight, the eyes stay on the enemy however far the shoulders lean.
  t.head = [
    -(m.guard ? 0.16 : 0.1) * m.pace * walking + breath * 0.012,
    m.guard ? 0.2 * (1 - walking) : 0,
    0,
  ];

  const gait = m.manner?.gait;
  if (gait && run) {
    // The whole body leans into the run, one shoulder leads and then the other, and the eyes stay ahead.
    // In a fight it is half of that.
    const much = run * (m.guard ? 0.5 : 1);
    const [lean, shoulders] = [gait.lean * much, gait.shoulders * much];
    t.chest = [
      t.chest[0] + 0.17 * lean,
      t.chest[1] - s * 0.17 * shoulders,
      Math.cos(m.stride) * 0.06 * shoulders,
    ];
    t.head = [t.head[0] - 0.12 * lean, t.head[1] + s * 0.24 * shoulders, 0];
  }

  if (!m.guard && walking < 1 && !m.manner) {
    // Standing at ease: the weight goes from one leg to the other, the eyes wander.
    const calm = 1 - walking;
    const shift = Math.tanh(Math.sin(m.time * 0.42) * 3) * calm;
    const left = Math.max(0, shift);
    const right = Math.max(0, -shift);
    // The hips sink on the free side, the shoulders answer, the head settles back over the foot.
    t.hips = [0, (t.hips[1] ?? 0) + shift * 0.1, shift * 0.085];
    t.chest[1] += shift * -0.16;
    t.chest[2] = shift * -0.15;
    t.thighL[2] -= shift * 0.085;
    t.thighR[2] -= shift * 0.085;
    t.head[2] = shift * 0.1;
    t.head[1] += shift * 0.06;
    // The leg without weight bends at the knee and stands a little out.
    t.thighL[0] -= right * 0.2;
    t.shinL[0] += right * 0.32;
    t.footL[0] -= right * 0.12;
    t.thighL[2] += right * 0.13;
    t.thighL[1] = (0.1 + right * 0.28) * calm;
    t.thighR[0] -= left * 0.2;
    t.shinR[0] += left * 0.32;
    t.footR[0] -= left * 0.12;
    t.thighR[2] -= left * 0.13;
    t.thighR[1] = -(0.1 + left * 0.28) * calm;
    const glance = Math.tanh(Math.sin(m.time * 0.37 + 1.3) * Math.sin(m.time * 0.83) * 4);
    t.head[1] += glance * (m.attentive ? 0.05 : 0.5) * calm;
  }

  if (busy) carryWeight(p, m, run * walking);

  // --- arms at rest --------------------------------------------------------------
  /** An arm that swings against its leg, `on` from 1 ahead to -1 behind: long at a walk, bent double at a run. */
  const swinging = (side: "R" | "L", on: number): void => {
    const [sign, near] = side === "L" ? [1, 0.08] : [-1, -0.02];
    const far = 0.8 * walking * Math.min(1, swing * 1.5);
    t[`arm${side}`] = [
      near + 0.12 * run - on * lerp(far, 0.72, run),
      0,
      sign * lerp(side === "L" ? 0.2 : 0.26, 0.13, run),
    ];
    t[`fore${side}`] = [
      lerp(-0.34 - (0.25 + 0.22 * on) * walking, -1.6 - 0.5 * on, run),
      0,
      -sign * 0.28 * run * Math.max(0, on),
    ];
  };
  swinging("L", -s);
  if (!m.guard && m.manner) {
    // The palms look inwards and a little back, however the forearm is held.
    t.handL = [0, -0.7, 0];
    if (m.free) t.handR = [0, 0.7, 0];
  }
  if (!m.guard && m.free) {
    // No two arms hang alike.
    swinging("R", s);
    if (!run) (t.foreR as Turn)[0] -= 0.21 * (1 - walking);
  } else if (!m.guard) {
    // The torch, held out in front and high.
    t.armR = [-0.95 + breath * 0.02 - s * 0.05 * walking, 0, -0.32];
    t.foreR = [-1.05, 0, 0];
    aimHand(p, "R", 1.25);
    if (m.manner) carryTorch(p, { time: m.time, frame: m.frame, manner: m.manner });
  } else {
    guardArms(p, m, breath);
    if (walking) armedRun(p, m, walking);
    if (m.low) lowGuard(p, m);
    if (hold.style !== "magic") alert(p, m, 0.6 * (1 - walking));
  }

  if (!m.guard && m.manner && busy < 1) {
    const { time, frame, manner, hilt } = m;
    p.open = standPose(p, {
      time,
      frame,
      manner,
      hilt,
      calm: 1 - busy,
      torch: !m.free,
      attentive: m.attentive,
      offers: m.offers,
    });
  }

  // --- blows -----------------------------------------------------------------------
  if (m.windup) {
    windUp(p, m.windup.style, drawnBack(m.windup.t), m);
    p.rate = 12;
  }
  if (m.doing || m.stoop) idlePose(p, m);
  if (m.gesture) play(p, m);

  if (m.stunned) {
    t.head = [0.35 + Math.sin(m.time * 3) * 0.12, Math.sin(m.time * 2.3) * 0.3, 0.15];
    t.chest = [0.25, Math.sin(m.time * 1.7) * 0.15, 0];
    t.armL = [-0.1, 0, 0.25];
  }

  // The hips go where the feet go, the chest stays as it was; feet that a blow has set down stay too.
  const twist = hipsFollow(m.aside ?? 0).turn * walking * (1 - (p.plants ?? 0));
  if (twist) {
    const [hips, chest] = [t.hips ?? [0, 0, 0], t.chest ?? [0, 0, 0]];
    t.hips = [hips[0], hips[1] + twist, hips[2]];
    t.chest = [chest[0], chest[1] - twist, chest[2]];
  }

  // The cape and long hair trail behind.
  const flow = 0.1 + 0.55 * m.pace * walking + Math.sin(m.time * 2.1) * 0.035;
  t.cape = [flow, 0, Math.sin(m.stride) * 0.05 * walking];
  t.capeLow = [flow * 0.45 + Math.sin(m.time * 2.1 - 0.9) * 0.05, 0, 0];
  t.tail = [flow * 0.7 - 0.05, 0, Math.sin(m.stride * 1 - 0.6) * 0.16 * walking];
  // Chin up: the camera looks down, and faces are what the player looks for.
  t.head = [(t.head?.[0] ?? 0) - 0.26, t.head?.[1] ?? 0, t.head?.[2] ?? 0];
  return p;
}

/**
 * What a body does with its weight on the move: it leans into setting off and into a corner, and back
 * against a stop; the hip sinks over the foot in the air and the shoulders answer.
 */
function carryWeight(p: Pose, m: Motion, run: number): void {
  const t = p.turns;
  const add = (bone: string, x: number, z: number) => {
    const [a, b, c] = t[bone] ?? [0, 0, 0];
    t[bone] = [a + x, b, c + z];
  };
  const { surge = 0, bank = 0 } = m;
  const walking = Math.min(1, m.pace * 3);
  // In a fight it holds itself steadier: the eyes and the weapon stay on the enemy.
  const much = m.guard ? 0.25 : 1;
  const sink = -Math.cos(m.stride) * lerp(0.05, 0.075, run) * walking * much;
  const lean = surge > 0 ? (m.guard ? 0.24 : 0.34) * surge : 0.2 * surge;
  const roll = -0.2 * bank * walking;
  add("hips", 0, sink + roll);
  // The legs hang straight down from hips that tilt.
  for (const side of ["L", "R"] as const) add(`thigh${side}`, 0, -sink - roll * 0.4);
  add(
    "chest",
    lean + (m.guard ? 0 : 0.05) * run * Math.cos(m.stride * 2),
    -sink * 1.7 + roll * 0.6,
  );
  // The head stays level, and looks where it is going.
  add("head", -lean * 1.05, sink * 0.7 - roll * 1.2);
}

/** What it holds goes with the steps of somebody armed: nothing is carried as if it were nailed on. */
function armedRun(p: Pose, m: Motion, walking: number): void {
  const t = p.turns;
  const { hold } = m;
  const s = Math.sin(m.stride) * walking;
  const beat = Math.cos(m.stride * 2) * walking;
  const add = (bone: string, x: number, z = 0) => {
    const [a, b, c] = t[bone] ?? [0, 0, 0];
    t[bone] = [a + x, b, c + z];
  };
  const both = hold.both || hold.style === "shoot" ? 0.35 : 1;
  add("armR", -0.26 * s * both, 0);
  add("foreR", 0.1 * beat);
  if (hold.shield) add("armL", 0.12 * s, 0.04 * beat);
  else if (!hold.orb) add("armL", 0.26 * s * both);
  add("handR", 0.1 * beat);
  const trail = m.trail ?? 0;
  if (!trail) return;
  // At a full run a blade is swept back, low behind the hip, and comes forward again with the blow.
  const to = (bone: string, turn: Turn) => {
    t[bone] = between(t[bone], turn, trail);
  };
  to("armR", [0.62 - 0.2 * s, 0, -0.5]);
  to("foreR", [-0.42 + 0.12 * beat, 0, 0]);
  to("handR", [-0.85 + 0.08 * beat, -2.7, 0]);
}

/** Whether a weapon held like this is swept back at a run: one that cuts, in one hand. */
export const trails = (hold: Motion["hold"]): boolean => hold.style === "slash" && !hold.both;

/** How far down the leg reaches from the hip, with the thigh and the shin turned like this. */
const reach = (thigh: number, shin: number): number =>
  0.43 * Math.cos(thigh) + 0.42 * Math.cos(thigh + shin);

/**
 * Monsters do not stand like people: knees bent, shoulders forward, head ahead
 * of the feet, one shoulder low. A blow being wound up straightens them, so
 * that it changes their outline all the more.
 */
export function poseStooped(m: Motion, crouches = false): Pose {
  if (m.down && m.fall && m.fall.how !== "back") return fallen(m, m.fall);
  const p = poseHumanoid({ ...m, crouches, low: true });
  if (m.down || m.asleep) return p;
  const t = p.turns;
  const rise = m.windup ? Math.min(1, drawnBack(m.windup.t)) : 0;
  if (m.guard && !m.windup && !m.gesture && !m.stunned)
    alert(p, m, 0.9 * (1 - Math.min(1, m.pace * 3)));
  const shot = m.gesture?.kind === "strike" && m.gesture.style === "shoot" ? m.gesture.t : 1;
  const low = !crouches ? 0 : m.windup?.style === "shoot" ? rise : ease(1 - Math.min(1, shot));
  // A blow bends the body itself, and knows where the feet stand.
  const own = 1 - (p.plants ?? 0);
  const lean = (0.34 * (1 - rise * (1 - low)) + 0.08 * low) * (0.3 + 0.7 * own);
  const bend = (0.26 * (1 - 0.6 * Math.min(1, m.pace * 3)) + 0.34 * low) * own;
  const add = (bone: string, x: number, z = 0) => {
    const [a, b, c] = t[bone] ?? [0, 0, 0];
    t[bone] = [a + x, b, c + z];
  };
  const leg = (side: "L" | "R") => reach(t[`thigh${side}`]?.[0] ?? 0, t[`shin${side}`]?.[0] ?? 0);
  const before = Math.max(leg("L"), leg("R"));
  for (const side of ["L", "R"] as const) {
    const out = (side === "L" ? 0.42 : -0.42) * low;
    add(`thigh${side}`, -bend, out);
    add(`shin${side}`, bend * 2);
    add(`foot${side}`, -bend, -out);
    // The arms hang and aim as they did, from shoulders that lean.
    add(`arm${side}`, -lean);
  }
  p.lift += Math.max(leg("L"), leg("R")) - before;
  p.lift -= 0.07 * low;
  add("chest", lean, 0.09 * (1 - rise));
  add("head", -lean * 0.75, -0.06 * (1 - rise));
  add("cape", -lean * 0.35);
  // Turning round, the head goes first and the shoulders follow.
  const lead = Math.max(-0.8, Math.min(0.8, m.turn ?? 0));
  t.head = [t.head?.[0] ?? 0, (t.head?.[1] ?? 0) + lead * 0.7, t.head?.[2] ?? 0];
  t.chest = [t.chest?.[0] ?? 0, (t.chest?.[1] ?? 0) + lead * 0.35, t.chest?.[2] ?? 0];
  return p;
}

/**
 * Monsters wait with their weapon low and out to the side: nothing hides the face, and a blow that
 * is drawn back lifts it all the way up.
 */
function lowGuard(p: Pose, m: Motion, from?: Pose): void {
  const { hold } = m;
  const t = p.turns;
  if (hold.rests) {
    // The head of it stands on the floor; walking, they lift it just clear.
    const on = Math.min(1, m.pace * 3);
    holdBoth(p, m, [-0.08, -0.6 + 0.01 * on, 0.5], [-0.46, -0.3 + 0.04 * on, 0.8], from);
  } else if (hold.style === "heavy" && hold.both) {
    // Both hands low before the belly, the point ahead of the right foot, just off the floor.
    holdBoth(p, m, [-0.08, -0.72, 0.5], [-0.42, -0.42, 0.8]);
  } else if (hold.shield && hold.style !== "thrust") {
    t.armR = [0.12, 0, -0.78];
    t.foreR = [-0.75, 0, -0.1];
    aimHand(p, "R", 0.12);
    // A little across, or from the front it is seen end on.
    (t.handR as Turn)[2] = -0.42;
  }
}

/** Goblins never straighten their backs to shoot: they sink over wide, bent legs, and the bow stands out. */
export const poseCrouched = (m: Motion): Pose => poseStooped(m, true);

/** A body tips slowly at first, then drops. */
const falling = (t: number): number => Math.min(10, 2.5 + Math.max(0, t) * 32);
/** Seconds somebody stays on their knees before they go down. */
const ON_KNEES = 0.42;

function fallen(m: Motion, { how, side, t: since }: NonNullable<Motion["fall"]>): Pose {
  const p = still();
  const { hold } = m;
  const kneels = how === "knees-front" || how === "knees-side";
  if (kneels && since < ON_KNEES) {
    // The legs give way; the head hangs, the arms too.
    Object.assign(p.turns, {
      hips: [0, 0, 0],
      chest: [0.5, 0, side * 0.12],
      head: [0.5, 0, 0],
      armR: [-0.3, 0, -0.2],
      foreR: [-0.35, 0, 0],
      armL: [-0.35, 0, 0.2],
      foreL: [-0.3, 0, 0],
      thighR: [-0.22, 0, -0.14],
      shinR: [1.75, 0, 0],
      footR: [0.6, 0, 0],
      thighL: [-0.3, 0, 0.14],
      shinL: [1.8, 0, 0],
      footL: [0.6, 0, 0],
      cape: [0, 0, 0],
    } satisfies Record<string, Turn>);
    aimHand(p, "R", -0.5);
    aimHand(p, "L", hold.shield ? 0.7 : -0.5);
    p.lift = -0.4;
    p.rate = 11;
    return p;
  }
  p.rate = falling(kneels ? since - ON_KNEES + 0.08 : since);
  if (how === "front" || how === "knees-front") {
    // On its face, one arm ahead of it.
    Object.assign(p.turns, {
      hips: [0, 0, 0],
      chest: [-0.05, side * 0.12, 0],
      head: [-0.12, side * 0.95, 0],
      armR: [-2.75, 0, -0.35],
      foreR: [-0.25, 0, 0.5],
      armL: [0.12, 0, 0.55],
      foreL: [-0.25, 0, 0],
      thighR: [0.05, 0, -0.16],
      shinR: [0.12, 0, 0],
      footR: [1, 0, 0],
      thighL: [-0.05, 0, 0.2],
      shinL: [0.4, 0, 0],
      footL: [0.9, 0, 0],
      cape: [0, 0, 0],
    } satisfies Record<string, Turn>);
    aimHand(p, "R", 1.5);
    aimHand(p, "L", hold.shield ? Math.PI / 2 : -1.5);
    if (hold.style === "shoot") (p.turns.handL as Turn)[2] = Math.PI / 2;
    p.tip = -Math.PI / 2;
    p.lift = -0.68;
    return p;
  }
  // On its side, curled up a little, the arms before it.
  Object.assign(p.turns, {
    hips: [0, 0, side * 1.5],
    chest: [0.15, 0, side * 0.05],
    head: [0.25, 0, side * 0.2],
    // The arm it lies on is stretched out past the head.
    armR: [side > 0 ? -2.6 : -0.75, 0, -0.05],
    foreR: [side > 0 ? -0.2 : -0.7, 0, 0],
    armL: [side > 0 ? -0.75 : -2.6, 0, 0.05],
    foreL: [side > 0 ? -0.7 : -0.2, 0, 0],
    thighR: [side > 0 ? -0.05 : -0.6, 0, 0],
    shinR: [side > 0 ? 0.2 : 1, 0, 0],
    footR: [0.4, 0, 0],
    thighL: [side > 0 ? -0.6 : -0.05, 0, 0],
    shinL: [side > 0 ? 1 : 0.2, 0, 0],
    footL: [0.4, 0, 0],
    cape: [0.1, 0, 0],
  } satisfies Record<string, Turn>);
  aimHand(p, "R", 0);
  aimHand(p, "L", 0);
  if (hold.shield) (p.turns.handL as Turn)[2] = Math.PI / 2;
  p.lift = -0.64;
  return p;
}

/**
 * On guard but waiting, nobody is a statue: the knees give and straighten, the shoulders turn to
 * and fro, the weapon weighs, the eyes go from one foe to the next. The feet stay where they are.
 */
function alert(p: Pose, m: Motion, k: number): void {
  if (k <= 0) return;
  const add = (bone: string, x: number, y = 0, z = 0) => {
    const [a, b, c] = p.turns[bone] ?? [0, 0, 0];
    p.turns[bone] = [a + x * k, b + y * k, c + z * k];
  };
  const leg = (side: "L" | "R") =>
    reach(p.turns[`thigh${side}`]?.[0] ?? 0, p.turns[`shin${side}`]?.[0] ?? 0);
  const slow = Math.sin(m.time * 1.05);
  const give = 0.5 - 0.5 * Math.cos(m.time * 2.6 + slow);
  const before = Math.max(leg("L"), leg("R"));
  for (const side of ["L", "R"] as const) {
    add(`thigh${side}`, -0.1 * give);
    add(`shin${side}`, 0.2 * give);
    add(`foot${side}`, -0.1 * give);
  }
  p.lift += Math.max(leg("L"), leg("R")) - before;
  // Somebody who leans on what they hold breathes, and does not sway: it would leave the floor.
  const sway = m.hold.rests ? 0.2 : 1;
  add("chest", 0.07 * give * sway, 0.13 * slow * sway, 0.05 * Math.sin(m.time * 1.05 + 0.7) * sway);
  const glance = Math.tanh(Math.sin(m.time * 0.9 + 2) * Math.sin(m.time * 0.53) * 4);
  add("head", -0.05 * give, 0.3 * glance - 0.1 * slow);
  if (m.hold.rests) return;
  add("armR", -0.09 * give, 0, -0.05 * slow);
  add("foreR", 0.1 * Math.sin(m.time * 2.6 + 0.9));
  add("handR", 0.12 * Math.sin(m.time * 2.6 + 0.4));
  add("armL", -0.06 * give);
}

function guardArms(p: Pose, m: Motion, breath: number): void {
  const t = p.turns;
  const { hold } = m;
  switch (hold.style) {
    case "thrust":
      t.armR = [0.15, 0, -0.3];
      t.foreR = [-1.35, 0, 0];
      t.armL = [-0.85, 0, -0.28];
      t.foreL = [-0.75, 0, -0.2];
      aimHand(p, "R", 0.42 + breath * 0.02);
      break;
    case "heavy":
      t.armR = [-0.35, 0, -0.1];
      t.foreR = [-1.0, 0, 0.3];
      t.armL = [-0.6, 0, -0.35];
      t.foreL = [-0.85, 0, -0.35];
      aimHand(p, "R", 1.05 + breath * 0.02);
      break;
    case "shoot":
      t.armL = [-0.7, 0, 0.14];
      t.foreL = [-0.3, 0, 0];
      t.armR = [-0.25, 0, -0.2];
      t.foreR = [-1.15, 0, 0.4];
      aimHand(p, "L", 0.35);
      break;
    case "magic":
      casterStance(p, m, breath);
      t.armR = [-0.55, 0, -0.32];
      t.foreR = [-0.85, 0, 0];
      aimHand(p, "R", 1.45 + breath * 0.03);
      break;
    case "throw":
      // The knives beside the chest, points up, spread towards whoever looks; the other hand out ahead.
      t.armR = [-0.5, 0, -0.42];
      t.foreR = [-1.5, 0, 0];
      t.armL = [-0.75, 0, 0.12];
      t.foreL = [-0.7, 0, -0.1];
      aimHand(p, "R", 1.25 + breath * 0.03);
      break;
    case "claw":
      t.armR = [-0.5, 0, -0.35];
      t.foreR = [-1.1, 0, 0];
      t.armL = [-0.6, 0, 0.35];
      t.foreL = [-1.1, 0, 0];
      break;
    default:
      t.armR = [-0.3, 0, -0.3];
      t.foreR = [-1.0, 0, 0];
      aimHand(p, "R", 0.95 + breath * 0.02);
  }
  if (hold.orb) {
    // The palm turned up under the orb.
    t.armL = [-0.42 + breath * 0.015, 0, 0.34];
    t.foreL = [-1.45 + breath * 0.02, 0.75, 0];
    t.handL = [0.12, 0.75, -0.1];
  }
  if (hold.shield) {
    // The shield covers the front: its face looks forward when the arm is bent.
    t.armL = [-0.55, 0, 0.12];
    t.foreL = [-0.95, 0, -0.45];
    aimHand(p, "L", Math.PI / 2);
  }
}

/**
 * Whoever fights from afar does not crouch: the weight on the right leg, that
 * hip out, the shoulders tilted the other way, the left foot forward and turned out.
 */
function casterStance(p: Pose, m: Motion, breath: number): void {
  const k = 1 - Math.max(Math.min(1, m.pace * 3), m.turning ?? 0);
  if (k <= 0) return;
  const t = p.turns;
  const to = (bone: string, turn: Turn) => {
    const from = t[bone] ?? [0, 0, 0];
    t[bone] = [lerp(from[0], turn[0], k), lerp(from[1], turn[1], k), lerp(from[2], turn[2], k)];
  };
  const sway = Math.sin(m.time * 0.7) * 0.015;
  to("hips", [0, -0.12, -0.13 + sway]);
  to("chest", [-0.02 + breath * 0.018, -0.12, 0.21 - sway * 1.6]);
  to("head", [-0.05 + breath * 0.012, 0.16, -0.12]);
  to("thighR", [0.06, -0.1, 0.03]);
  to("shinR", [0.04, 0, 0]);
  to("footR", [-0.08, 0, 0.08]);
  to("thighL", [-0.36, 0.42, 0.24]);
  to("shinL", [0.42, 0, 0]);
  to("footL", [-0.06, 0, -0.06]);
  p.lift = lerp(p.lift, -0.014 + breath * 0.004, k);
}

/** `k` from 0 (on guard) to 1 (fully drawn back). */
function windUp(p: Pose, style: StrikeStyle | Spell, k: number, m: Motion): void {
  const t = p.turns;
  const to = (bone: string, turn: Turn) => {
    const from = t[bone] ?? [0, 0, 0];
    t[bone] = [lerp(from[0], turn[0], k), lerp(from[1], turn[1], k), lerp(from[2], turn[2], k)];
  };
  const tremble = Math.sin(m.time * 34) * 0.02 * k;
  if (wholeBody(style)) {
    strikeWith(p, m, style, { drawn: Math.min(1, k), swung: 0, left: 1 });
    return;
  }
  switch (style) {
    case "shoot":
      to("chest", [-0.04, -0.55, 0]);
      to("head", [0, 0.5, 0]);
      to("armL", [-1.52, 0.5, 0.08]);
      to("foreL", [-0.02, 0, 0]);
      to("armR", [-1.45, 0, -0.75 * k]);
      to("foreR", [-1.5 - 0.7 * k + tremble, 0, 0.5]);
      aimHand(p, "L", lerp(0.35, Math.PI / 2, k));
      if (!m.crouches) shootWith(p, m, Math.min(1, k), 0);
      break;
  }
}

/** From straight ahead, where nothing says otherwise. */
const blowOf = (m: Motion) => m.blow ?? { ahead: 1, left: 0, hard: 1 };

function play(p: Pose, m: Motion): void {
  const g = m.gesture;
  if (!g) return;
  const t = p.turns;
  const { kind, style } = g;
  const how = isSpell(kind) ? kind : style;
  if (isSpell(kind) || (kind === "strike" && wholeBody(how))) {
    const moment = momentOf(g.t, g.seconds ?? 0.55, g.wound ?? true);
    p.rate = moment.left > 0.98 ? 45 : 18;
    strikeWith(p, m, how, moment);
    return;
  }
  if (kind === "strike") {
    // The blow falls at once, holds, then goes back to the guard.
    const swing = ease(Math.min(1, g.t / 0.28));
    const back = ease(Math.max(0, (g.t - 0.55) / 0.45));
    const k = 1 - back;
    p.rate = g.t < 0.55 ? 34 : 14;
    const to = (bone: string, turn: Turn) => {
      const from = t[bone] ?? [0, 0, 0];
      t[bone] = [lerp(from[0], turn[0], k), lerp(from[1], turn[1], k), lerp(from[2], turn[2], k)];
    };
    to("chest", [-0.06, -0.55, 0]);
    to("head", [0, 0.5, 0]);
    to("armL", [-1.52, 0.5, 0.08]);
    to("foreL", [-0.02, 0, 0]);
    to("armR", [-1.25, 0, lerp(-0.75, -1.35, swing)]);
    to("foreR", [lerp(-2.2, -0.8, swing), 0, 0]);
    aimHand(p, "L", lerp(Math.PI / 2, 0.35, back));
    if (!m.crouches) shootWith(p, m, k, swing);
    return;
  }
  const k = arc(g.t);
  switch (kind) {
    case "hit": {
      p.rate = 30;
      // Away from the blow: over backwards, forwards or to the other side; the head follows late.
      const from = blowOf(m);
      const { ahead, left, hard } = from;
      // It comes all at once, and is slow to go.
      const k = ease(Math.min(1, g.t / 0.25)) * (1 - ease(Math.max(0, (g.t - 0.4) / 0.6)));
      const j = k * hard;
      const before = { ...p, turns: { ...t } };
      const [x, y, z] = t.chest ?? [0, 0, 0];
      t.chest = [
        x - (ahead > 0 ? 0.42 : 0.34) * ahead * j,
        y + (0.22 * Math.abs(ahead) + 0.45 * Math.abs(left)) * (left < 0 ? -1 : 1) * j,
        z * (1 - k) + 0.38 * left * j,
      ];
      t.head = [-0.4 * ahead * j, 0.2 * left * j, (0.12 * Math.abs(ahead) - 0.35 * left) * j];
      // Whoever draws back for a blow keeps to it: others have to see it coming.
      if (!m.windup) reelWith(p, m, k, from);
      else p.forward -= 0.1 * ahead * j;
      // The body reels; what is too heavy to hold up stays on the floor.
      if (m.low && m.hold.rests && m.guard && !m.windup) lowGuard(p, m, before);
      break;
    }
    case "block":
      p.rate = 30;
      t.armL = [-1.25 * k - 0.3, 0, 0.05];
      t.foreL = [-0.9, 0, -0.5];
      if (m.hold.shield) aimHand(p, "L", Math.PI / 2);
      t.chest = [0.12 * k, 0.45 * k, 0];
      p.forward = -0.08 * k;
      break;
    case "drink": {
      // From the belt to the lips, the head thrown back to the last drop, a breath, and away with it.
      const up =
        ease(Math.min(1, Math.max(0, (g.t - 0.12) / 0.16))) *
        (1 - ease(Math.max(0, (g.t - 0.76) / 0.24)));
      const near = ease(Math.min(1, g.t / 0.1)) * (1 - ease(Math.max(0, (g.t - 0.9) / 0.1)));
      const tip = tipped(g.t);
      const gulp = Math.max(0, Math.sin(g.t * 44)) * 0.05 * tip;
      const blend = (bone: string, turn: Turn, by: number) => {
        t[bone] = between(t[bone], turn, by);
      };
      blend("armL", [lerp(0.2, -0.95, up) - 0.25 * tip, 0, lerp(0.22, 0.12, up)], near);
      blend("foreL", [lerp(-0.7, -2.2, up), 0, lerp(-0.1, -0.5, up)], near);
      blend("handL", [0, -0.5, 0], near);
      const [cx, cy, cz] = t.chest ?? [0, 0, 0];
      t.chest = [cx - 0.16 * tip, cy, cz];
      const [hx, hy, hz] = t.head ?? [0, 0, 0];
      t.head = [hx - 0.3 * tip + gulp + 0.1 * near * (1 - up), hy * (1 - near), hz];
      p.rate = 16;
      break;
    }
    case "dodge":
      p.rate = 30;
      leapAside(p, m, g.t);
      break;
    case "read":
    case "rummage":
    case "kick":
    case "inspect":
      busy(p, m, kind);
      break;
    case "reach": {
      // Down on one knee, a hand out to whatever caught its eye.
      const r = ease(Math.min(1, Math.min(g.t, 1 - g.t) * 5));
      const poke = Math.sin(m.time * 6) * 0.12;
      const blend = (bone: string, turn: Turn) => {
        const from = t[bone] ?? [0, 0, 0];
        t[bone] = [lerp(from[0], turn[0], r), lerp(from[1], turn[1], r), lerp(from[2], turn[2], r)];
      };
      blend("thighL", [-1.5, 0, 0.1]);
      blend("shinL", [1.55, 0, 0]);
      blend("thighR", [0.1, 0, -0.1]);
      blend("shinR", [1.5, 0, 0]);
      blend("footR", [0.6, 0, 0]);
      blend("chest", [0.45, 0, 0]);
      blend("head", [0.1, 0.1, 0]);
      blend("armL", [-1.2 + poke, 0, 0.05]);
      blend("foreL", [-0.35 - poke, 0, 0]);
      p.lift = lerp(p.lift, -0.42, r);
      break;
    }
  }
}

export function poseRat(m: Motion): Pose {
  const p = still();
  const t = p.turns;
  const s = Math.sin(m.stride);
  const walking = Math.min(1, m.pace * 3);
  const wag = Math.sin(m.time * 2.4);
  const since = m.fall?.t ?? 9;
  const side = m.fall?.side ?? 1;
  if (m.down && since < BUCKLES) {
    // Its legs give way under it first, the front ones before the hind ones: head down, rump still up.
    t.body = [0.17, 0, 0.12 * side];
    t.rump = [-0.12, 0.2 * side, 0];
    t.head = [0.45, 0.35 * side, 0.2 * side];
    t.jaw = [0.7, 0, 0];
    t.legFR = t.legFL = [-0.9, 0, 0];
    t.shinFR = t.shinFL = [2.1, 0, 0];
    t.pawFR = t.pawFL = [-1.2, 0, 0];
    t.legBR = t.legBL = [-0.5, 0, 0];
    t.shinBR = t.shinBL = [0.7, 0, 0];
    t.pawBR = t.pawBL = [-0.25, 0, 0];
    t.tail1 = [0.5, -0.3 * side, 0];
    p.lift = -0.09;
    p.rate = 16;
    return p;
  }
  if (m.down) {
    // Over on its side, the legs out, its back bent round; they kick once or twice before it lies still.
    const kick = Math.max(0, 1 - (since - BUCKLES) / 0.9) * Math.sin(since * 21) * 0.4;
    t.body = [0, 0, 1.45 * side];
    t.rump = [0, -0.12 * side, 0];
    t.jaw = [0.35, 0, 0];
    for (const [leg, x] of [
      ["legFR", -0.5],
      ["legFL", 0.4],
      ["legBR", 0.5],
      ["legBL", -0.4],
    ] as const) {
      t[leg] = [x + (x > 0 ? kick : -kick), 0, 0];
      t[leg.replace("leg", "shin")] = [0.35 + Math.abs(kick), 0, 0];
    }
    t.head = [-0.12, 0, -0.25 * side];
    t.tail1 = [0, 0.3 * side, 0];
    t.tail2 = [0, 0.35 * side, 0];
    p.lift = -0.1;
    p.rate = Math.min(16, 6 + (since - BUCKLES) * 40);
    return p;
  }
  const crouch = m.asleep ? 1 : 0;
  for (const [leg, x, z, phase] of RAT_LEGS) {
    const [dx, dz, up] = treading(m, phase, RAT_REACH, x, z);
    const swing = (d: number) => Math.asin(Math.max(-0.85, Math.min(0.85, d / RAT_LEG)));
    // Off the ground it folds, and the paw stays level.
    const [high, low] = [-swing(dz) - crouch * 1.1 - 0.4 * up, 0.85 * up + crouch * 0.9];
    t[leg] = [high, 0, swing(dx)];
    t[leg.replace("leg", "shin")] = [low, 0, 0];
    t[leg.replace("leg", "paw")] = [0.35 * up - high - low, 0, 0];
  }
  p.rate = 14 + 26 * Math.max(walking, m.turning ?? 0);
  p.lift = -crouch * 0.17 + Math.abs(s) * 0.04 * walking + Math.sin(m.time * 2) * 0.006;
  // Its back bends and stretches with every step, and swings: a rat runs with all of its body.
  const run = walking * Math.min(1, 0.4 + 0.6 * m.pace);
  const arch = Math.sin(m.stride * 2 + 0.6);
  t.body = [s * 0.05 * walking - 0.05 * arch * run, 0.09 * s * run, 0];
  t.rump = [0.13 * arch * run, -0.2 * s * run, 0.05 * s * run];
  // It sniffs in short bursts, and looks about.
  const sniff = Math.max(0, Math.sin(m.time * 0.9)) * Math.sin(m.time * 17) * 0.05 * (1 - crouch);
  const look = Math.tanh(Math.sin(m.time * 0.8) * 2.5) * 0.3 * (1 - 0.6 * walking);
  t.head = [crouch * 0.25 + Math.sin(m.time * 3.1) * 0.05 + sniff, look, 0];
  t.jaw = [0.05, 0, 0];
  const curl = crouch * 0.9;
  // The tail swings after the rump, the tip last.
  const swing = (late: number) => 0.32 * Math.sin(m.stride - late) * run;
  t.tail1 = [0.12, wag * 0.2 + curl + swing(0.5), 0];
  t.tail2 = [-0.06, wag * 0.3 + curl + swing(1.3), 0];
  t.tail3 = [-0.12, wag * 0.4 + curl + swing(2.1), 0];
  if (m.windup) {
    // Back on its haunches, head up and jaws open, the tail stiff behind it.
    const k = drawnBack(m.windup.t);
    const tremble = Math.sin(m.time * 34) * 0.02 * k;
    t.body = [-0.34 * k + tremble, 0, 0];
    t.rump = [0.16 * k, 0, 0];
    t.head = [-0.3 * k, 0, 0];
    t.jaw = [0.85 * k, 0, 0];
    t.legFR = [-0.35 * k, 0, 0];
    t.legFL = [0.1 * k, 0, 0];
    t.legBR = t.legBL = [-0.45 * k, 0, 0];
    // The hind paws stay flat under it, one front paw is ready.
    t.shinBR = t.shinBL = [0.6 * k, 0, 0];
    t.pawBR = t.pawBL = [0.19 * k, 0, 0];
    t.shinFR = [0.5 * k, 0, 0];
    t.pawFR = [0.5 * k, 0, 0];
    t.shinFL = [0, 0, 0];
    t.pawFL = [0.24 * k, 0, 0];
    t.tail1 = [0.4 * k, wag * 0.1, 0];
    p.forward = -0.3 * k;
    p.lift -= 0.02 * k;
  }
  beastGesture(p, m, "head", "jaw");
  if (m.gesture?.kind === "hit" && !m.windup) {
    // Thrown back on its haunches, bent away from the blow, one front paw off the ground, squealing.
    const { ahead, left, k } = recoil(m);
    t.body = [-0.3 * ahead * k, -0.4 * left * k, 0.24 * left * k];
    t.rump = [0.3 * Math.abs(ahead) * k, 0.55 * left * k, 0];
    t.jaw = [0.9 * k, 0, 0];
    const paw = left > 0 ? "FL" : "FR";
    t[`leg${paw}`] = [-0.7 * k, 0, 0];
    t[`shin${paw}`] = [1.1 * k, 0, 0];
    for (const hind of ["BR", "BL"]) {
      t[`leg${hind}`] = [-0.3 * k, 0, 0];
      t[`shin${hind}`] = [0.55 * k, 0, 0];
      t[`paw${hind}`] = [0.05 * k, 0, 0];
    }
    t.tail1 = [0.55 * k, -0.5 * left * k, 0];
    t.tail2 = [-0.5 * k, 0, 0];
    p.lift -= 0.04 * k;
  }
  return p;
}

/** Seconds a beast's legs take to give way when it is struck down. */
const BUCKLES = 0.16;

/** A blow that lands on a beast: all at once, held for a moment, slow to go. */
function recoil(m: Motion): { ahead: number; left: number; k: number } {
  const { ahead, left, hard } = blowOf(m);
  const t = m.gesture?.t ?? 1;
  const k = ease(Math.min(1, t / 0.2)) * (1 - ease(Math.max(0, (t - 0.35) / 0.65)));
  return { ahead, left, k: k * hard };
}

/** The rat's legs: where they hang from, and when each steps (across from one another together). */
const RAT_LEGS = [
  ["legFR", -0.2, 0.26, 0],
  ["legFL", 0.2, 0.26, 0.5],
  ["legBR", -0.22, -0.28, 0.5],
  ["legBL", 0.22, -0.28, 0],
] as const;
const RAT_LEG = 0.36;
/** How far a beast's foot goes before and behind where it stands at rest. */
const RAT_REACH = 0.18;
const SPIDER_REACH = 0.22;
/** How far round a beast gets while a foot is down, either way, in radians. */
const TREAD = 0.35;
/** One round of steps carries a beast four times its reach, or turns it by as much of `TREAD`. */
export const RAT_STEP = RAT_REACH * 4;
export const SPIDER_STEP = SPIDER_REACH * 4;
export const TREADS = (Math.PI * 2) / (TREAD * 4);

/**
 * Where a beast's foot is next to where it stands at rest at (x, z): it stays
 * put on the ground while the body goes on, sideways or round, then swings
 * ahead again. And how far up it is, 0 to 1.
 */
function treading(
  m: Motion,
  phase: number,
  reach: number,
  x: number,
  z: number,
): [dx: number, dz: number, up: number] {
  const walking = Math.min(1, m.pace * 3);
  const round = (m.turning ?? 0) * (1 - walking) * Math.sign(m.turn ?? 0);
  const at = (((m.stride / (Math.PI * 2) + phase) % 1) + 1) % 1;
  const down = at < 0.5;
  const v = down ? 1 - at * 4 : lerp(-1, 1, ease(at * 2 - 1));
  const aside = m.aside ?? 0;
  const far = v * reach * walking;
  const a = v * TREAD * round;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return [
    far * aside + x * cos + z * sin - x,
    far * Math.sqrt(Math.max(0, 1 - aside * aside)) + z * cos - x * sin - z,
    down ? 0 : arc(at * 2 - 1) * Math.max(walking, Math.abs(round)),
  ];
}

/** The spider's legs: upper and lower, how far out the feet stand, how high the body is. */
const [UPPER, LOWER, OUT, HIGH] = [0.42, 0.74, 0.53, 0.43];

/** Turns one leg of the spider so that its foot is at (x, y, z), seen from its hip. */
function spiderLeg(p: Pose, leg: string, side: 1 | -1, x: number, y: number, z: number): void {
  const out = Math.max(0.12, Math.hypot(x, z));
  const far = Math.min((UPPER + LOWER) * 0.99, Math.max(LOWER - UPPER + 0.02, Math.hypot(out, y)));
  const bend = Math.acos((UPPER ** 2 + far ** 2 - LOWER ** 2) / (2 * UPPER * far));
  const up = Math.atan2(y, out) + bend;
  const [tx, ty] = [Math.cos(up - bend) * far, Math.sin(up - bend) * far];
  const low = Math.atan2(tx - UPPER * Math.cos(up), UPPER * Math.sin(up) - ty);
  p.turns[`hip${leg}`] = [0, Math.atan2(-z * side, x * side), side * up];
  p.turns[`knee${leg}`] = [0, 0, side * (low - up)];
}

export function poseSpider(m: Motion): Pose {
  const p = still();
  const t = p.turns;
  const sides = [
    ["R", -1],
    ["L", 1],
  ] as const;
  t.abdomen = [Math.sin(m.time * 2.3) * 0.03 - 0.05, 0, 0];
  t.head = [0, 0, 0];
  t.body = [0, 0, 0];
  const since = m.fall?.t ?? 9;
  if (m.down && since < BUCKLES) {
    // Its legs slide out from under it: the belly hits the floor, the knees stand up all round.
    for (const [side, x] of sides)
      for (let i = 0; i < 4; i++)
        spiderLeg(
          p,
          `${side}${i}`,
          x,
          x * (0.8 - 0.04 * i),
          -0.14,
          0.5 * Math.sin(SPIDER_SPLAY[i] as number),
        );
    t.abdomen = [0.2, 0, 0];
    t.fangL = [-0.6, 0, 0.35];
    t.fangR = [-0.6, 0, -0.35];
    p.lift = -0.27;
    p.rate = 22;
    return p;
  }
  if (m.down) {
    // On its back the legs still reach for something, then curl in over the belly one after the other.
    const lies = since - BUCKLES;
    for (const [side, x] of sides)
      for (let i = 0; i < 4; i++) {
        const own = i * 0.07 + (x > 0 ? 0.05 : 0);
        const curl = ease(Math.min(1, Math.max(0, (lies - 0.12 - own) / 0.55)));
        const twitch = Math.sin(lies * 19 + i * 2 + x) * 0.22 * Math.max(0, 1 - lies / 1.1);
        const late = ((i * 5 + (x > 0 ? 3 : 0)) % 7) / 7;
        t[`hip${side}${i}`] = [
          0,
          -(SPIDER_SPLAY[i] as number) * x * lerp(1, 0.75, curl),
          x * (lerp(0.1, -0.62 - 0.25 * late, curl) + twitch),
        ];
        t[`knee${side}${i}`] = [0, 0, x * (lerp(-0.3, -1.5 - 0.3 * late, curl) + twitch)];
      }
    t.fangL = [-0.3, 0, 0.2];
    t.fangR = [-0.3, 0, -0.2];
    p.tip = Math.PI;
    p.lift = -0.05;
    p.rate = Math.min(16, 7 + lies * 30);
    return p;
  }
  p.lift = Math.sin(m.time * 2.3) * 0.012 - (m.asleep ? 0.18 : 0);
  p.rate = 14 + 26 * Math.max(Math.min(1, m.pace * 3), m.turning ?? 0);
  // Rears up on its back legs.
  const rear = m.windup ? drawnBack(m.windup.t) : 0;
  // Its fangs come apart before it bites.
  const gape = Math.max(rear, m.gesture?.kind === "strike" && m.gesture.t < 0.35 ? 1 : 0);
  t.fangL = [-0.75 * gape, 0, 0.4 * gape];
  t.fangR = [-0.75 * gape, 0, -0.4 * gape];
  t.body = [-0.45 * rear, 0, 0];
  p.lift += 0.1 * rear;
  beastGesture(p, m, "body", null);

  // Struck: it drops low, bent away, its fangs apart, and the legs on that side let go of the floor.
  const struck = m.gesture?.kind === "hit" && !m.windup ? recoil(m) : null;
  if (struck) {
    const { ahead, left, k } = struck;
    t.body = [-0.34 * ahead * k, -0.42 * left * k, -0.34 * left * k];
    t.abdomen = [0.38 * k, 0.3 * left * k, 0];
    t.fangL = [-0.7 * k, 0, 0.4 * k];
    t.fangR = [-0.7 * k, 0, -0.4 * k];
    p.lift -= 0.16 * k;
    p.forward -= 0.12 * ahead * k;
  }

  const [tilt, turned, rolled] = t.body;
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  for (const [side, x] of sides)
    for (let i = 0; i < 4; i++) {
      const leg = `${side}${i}`;
      const splay = SPIDER_SPLAY[i] as number;
      const twitch = Math.sin(m.time * 2.2 + i * 1.3 + x) * 0.012;
      const hip = [x * 0.14, 0.13 - i * 0.09] as const;
      const foot = [hip[0] + x * OUT * Math.cos(splay), hip[1] + OUT * Math.sin(splay)] as const;
      const phase = (i % 2) * 0.5 + (x > 0 ? 0.5 : 0);
      const [dx, dz, up] = treading(m, phase, SPIDER_REACH, ...foot);
      // The feet stay where they are while the body turns, rears or leaps; the front ones leap too.
      const fx = foot[0] + dx + twitch - turned * foot[1] * 0.6;
      const fz = foot[1] + dz - p.forward * (i < 2 ? 0.2 : 0.7) + turned * foot[0] * 0.6;
      const flinch = struck
        ? struck.k *
          [0.95, 0.5, 0.2, 0.1][i]! *
          Math.max(0, i < 2 ? struck.ahead : 0, struck.left * x)
        : 0;
      const raised = (i === 0 ? rear : 0) + flinch;
      const fy = -HIGH - p.lift + up * 0.16 + raised * 0.75 - rolled * fx * 0.3;
      // Seen from the body, which may be tilted.
      spiderLeg(
        p,
        leg,
        x,
        fx - hip[0],
        fy * cos + (fz + raised * 0.15) * sin,
        (fz + raised * 0.15) * cos - fy * sin - hip[1],
      );
    }
  return p;
}

function beastGesture(p: Pose, m: Motion, head: string, jaw: string | null): void {
  const g = m.gesture;
  if (!g) return;
  const k = arc(g.t);
  const t = p.turns;
  if (g.kind === "strike" || isSpell(g.kind)) {
    p.rate = 32;
    // It is on its prey at once, and backs off again.
    p.forward = 0.7 * arc(Math.min(1, 0.25 + g.t * 1.2));
    t[head] = [0.3 * k, 0, 0];
    if (jaw) t[jaw] = [g.t < 0.3 ? 0.8 : 0, 0, 0];
  } else if (g.kind === "hit" || g.kind === "block") {
    p.rate = 30;
    const { ahead, left, k: j } = recoil(m);
    t[head] = [-0.35 * ahead * j, -0.6 * left * j + 0.25 * Math.abs(ahead) * j, 0.25 * left * j];
    // Whoever draws back for a blow keeps to it: others have to see it coming.
    p.forward -= (m.windup ? 0.08 : 0.26) * ahead * j;
    p.aside = -(m.windup ? 0.05 : 0.16) * left * j;
  } else if (g.kind === "dodge") {
    p.lift += 0.3 * k;
  }
}

/**
 * A companion busy with a prop while exploring, for the gesture's whole
 * length: eases in, loops a small movement, eases out.
 */
function busy(p: Pose, m: Motion, kind: "read" | "rummage" | "kick" | "inspect"): void {
  const g = m.gesture;
  if (!g) return;
  const t = p.turns;
  const r = ease(Math.min(1, Math.min(g.t, 1 - g.t) * 6));
  const blend = (bone: string, turn: Turn) => {
    const from = t[bone] ?? [0, 0, 0];
    t[bone] = [lerp(from[0], turn[0], r), lerp(from[1], turn[1], r), lerp(from[2], turn[2], r)];
  };
  p.rate = 12;
  switch (kind) {
    case "read": {
      // A book held up in both hands, head bowed, a page turned now and then.
      const turnPage = Math.max(0, Math.sin(m.time * 1.4)) ** 6;
      blend("chest", [0.12, 0, 0]);
      blend("head", [0.5, 0, 0]);
      blend("armL", [-0.85, 0, 0.35]);
      blend("foreL", [-1.35, 0, 0]);
      blend("armR", [-0.85 - 0.25 * turnPage, 0, -0.35 + 0.3 * turnPage]);
      blend("foreR", [-1.35, 0, 0]);
      break;
    }
    case "rummage": {
      // Bent over, both hands digging in turn.
      const dig = Math.sin(m.time * 7);
      blend("chest", [0.8, 0.12 * dig, 0]);
      blend("head", [0.25, 0, 0]);
      blend("thighL", [-0.35, 0, 0.05]);
      blend("shinL", [0.5, 0, 0]);
      blend("thighR", [-0.35, 0, -0.05]);
      blend("shinR", [0.5, 0, 0]);
      blend("armL", [-1.1 + 0.35 * dig, 0, 0.15]);
      blend("foreL", [-0.4, 0, 0]);
      blend("armR", [-1.1 - 0.35 * dig, 0, -0.15]);
      blend("foreR", [-0.4, 0, 0]);
      p.lift = lerp(p.lift, -0.12, r);
      break;
    }
    case "kick": {
      // Two kicks at whatever lies there, arms out for balance.
      const beat = (g.t * 2) % 1;
      const swing = beat < 0.35 ? -ease(beat / 0.35) : -1 + ease((beat - 0.35) / 0.65);
      blend("thighR", [0.35 + 1.25 * swing, 0, -0.05]);
      blend("shinR", [0.3 - 0.3 * swing, 0, 0]);
      blend("chest", [-0.12 * swing, 0, 0]);
      blend("armL", [-0.5, 0, 0.45]);
      break;
    }
    case "inspect": {
      // Something small held up to the eyes, turned this way and that.
      const twist = Math.sin(m.time * 2.2) * 0.6;
      blend("head", [0.25, 0.1, 0.18]);
      blend("chest", [0.1, 0, 0]);
      blend("armR", [-1.25, 0, -0.25]);
      blend("foreR", [-1.55, 0, 0]);
      blend("handR", [0, twist, 0]);
      break;
    }
  }
}
