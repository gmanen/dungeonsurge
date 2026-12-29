/**
 * A living figure in the scene: its rig, what it holds, and its movement from
 * one frame to the next. The screens only say where it is and what it is
 * doing; how it gets there (turning round, stepping, drawing its sword) is
 * worked out here. A character with a model file shows the body built in code
 * until its own has loaded, then changes places behind the same `Figure`.
 */
import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Quaternion,
  SkinnedMesh,
  Color,
  Vector3,
  type Blending,
  type BufferGeometry,
  Object3D,
} from "three";
import { REACH, RETURN, begin, bringHand, hold, over, turnBack, type Change } from "./reach.ts";
import type { FigureSpec } from "./appearance.ts";
import {
  ACTIVITIES,
  bentDown,
  FRAME,
  LAID,
  laidDown,
  LAY_SECONDS,
  tossHeight,
  type Activity,
  type Busy,
  type Frame,
  type Trinket,
} from "./idles.ts";
import { joinStill } from "./still.ts";
import { AWAY, WORLD_HEX } from "./iso.ts";
import { buildRat, buildSpider } from "./models/beasts.ts";
import {
  buildSheath,
  buildHeld,
  buildTorch,
  buildTrinket,
  HELD,
  type Bowstring,
  type StrikeStyle,
} from "./models/gear.ts";
import { layAgain, letDown, type Lying, type Skin, skinOf } from "./settle.ts";
import { loadCharacter } from "./models/character.ts";
import { fitsOn } from "./models/bodies.ts";
import { buildHumanoid, HIP_HEIGHT } from "./models/humanoid.ts";
import {
  backAcross,
  fallFrom,
  GESTURE_NEEDS,
  hipsFollow,
  isPastime,
  laid,
  lies,
  layAcross,
  LEAP,
  poseHumanoid,
  poseRat,
  poseSpider,
  poseCrouched,
  poseStooped,
  RAT_STEP,
  ROBE_STEP,
  running,
  SIDLE,
  SPIDER_STEP,
  STEP,
  strideOf,
  tipped,
  TREADS,
  trails,
  type Gesture,
  type Motion,
  type Pose,
} from "./pose.ts";
import { isSpell, momentOf, wholeBody, type Spell } from "./blows.ts";
import type { FigureInk, Rig } from "./rig.ts";
import { mannerOf, restsOnHilt } from "./stances.ts";
import { FLAT_APART, struckLook, type Hit } from "./struck.ts";
import type { Mood } from "./models/kit.ts";

/** What a figure is doing this frame. */
export interface FigureState {
  /** Ground point, in world pixels. */
  x: number;
  y: number;
  /** How high above the ground it stands, or below it, on a stair (world pixels). */
  high?: number;
  /** What its face shows when nothing happens to it. */
  mood?: Mood | null;
  /** Where it faces on the ground, in radians (0 = +x). */
  angle: number;
  windup?: { spell: Spell | null; t: number } | null;
  /** In a fight: weapon in hand. Else it carries a torch. */
  guard: boolean;
  /** Off guard, it carries no torch. */
  free?: boolean;
  /** Somebody stands before it: its eyes do not wander off. */
  attentive?: boolean;
  /** Its mouth moves, as if it said something. */
  speaks?: boolean;
  /** Holds something out to whoever stands before it, in its right hand. */
  offers?: boolean;
  down: boolean;
  asleep?: boolean;
  /** What it does while it stands still at rest: sits, stretches, warms its hands. */
  doing?: Activity | null;
  stunned?: boolean;
  /** 1 solid, less when it hides. */
  fade?: number;
  /** Not to be seen before its model is there: no body built in code stands in. */
  whole?: boolean;
}

export interface Figure {
  readonly root: Group;
  readonly spec: FigureSpec;
  /** False while its model file is on its way and the body built in code stands in. */
  readonly loaded: boolean;
  /** Its clothes could not be fetched, and it has others on. */
  readonly lacking: boolean;
  /** Puts it where it belongs and moves it on by `seconds`. */
  update(state: FigureState, seconds: number): void;
  /** Plays a movement once. */
  /** `nth`: a strike's place in a chain of them, from 0. */
  play(gesture: Gesture, seconds?: number, nth?: number): void;
  /** Shows that it was just struck. */
  struck(hit: Hit): void;
  /** Forgets what it was doing: next it stands for somebody else, or in another fight. */
  reset(): void;
  /** Where the flame of its torch is, or null when it holds none. */
  torch(out: Vector3): Vector3 | null;
  /** The middle of its head, in the scene, and which way it looks (as `rotation.y`); null when it has none. */
  head(): { at: Vector3; turn: number } | null;
  /**
   * Holds its head up, looking straight ahead, with its torch out of sight (its
   * flame is drawn elsewhere), until the function it gives back is called.
   */
  poseForPortrait(): () => void;
  /** Where its magic gathers: the orb over its palm, or its raised hand. Null when it has none. */
  magic(out: Vector3): Vector3 | null;
  /**
   * While its weapon cuts: the part of it that does, from near the hand to the point,
   * and how far to the side that is (radians). Null when it does not cut.
   */
  edge(near: Vector3, far: Vector3): number | null;
  /** Its height in world pixels, for what is written over it. */
  readonly height: number;
  readonly style: StrikeStyle;
  dispose(): void;
}

interface Body {
  build(spec: FigureSpec, ink: FigureInk): Rig;
  pose(m: Motion): Pose;
  /** The first bone's height at rest, and the figure's height. */
  rest: number;
  height: number;
  /** How far one step cycle carries it, and at a full run where that is farther. */
  step: number;
  leap?: number;
  /** On many legs: how far its steps get as it turns by one radian on the spot. */
  treads?: number;
}

const PERSON: Body = {
  build: buildHumanoid,
  pose: poseHumanoid,
  rest: HIP_HEIGHT,
  height: 1.95,
  step: STEP,
  leap: LEAP,
};

/** Where the camera looks, as the figures count their angles. */
const CAMERA_AWAY = Math.atan2(AWAY.y, AWAY.x);

const STOOPED: Body = { ...PERSON, pose: poseStooped };

const BODIES: Readonly<Record<string, Body>> = {
  human: PERSON,
  goblin: { ...STOOPED, pose: poseCrouched },
  skeleton: STOOPED,
  rat: { build: buildRat, pose: poseRat, rest: 0.36, height: 0.95, step: RAT_STEP, treads: TREADS },
  spider: {
    build: buildSpider,
    pose: poseSpider,
    rest: 0.42,
    height: 1.1,
    step: SPIDER_STEP,
    treads: TREADS,
  },
};

export const BODY_NAMES: readonly string[] = Object.keys(BODIES);

/** How long a face keeps what it shows once the reason has passed (seconds). */
const MOOD_SECONDS: Record<Mood, number> = {
  effort: 0.25,
  hurt: 0.6,
  pleased: 1.6,
  surprised: 0.8,
  worried: 1.6,
};

const GESTURE_SECONDS: Record<Gesture, number> = {
  strike: 0.55,
  cast: 0.65,
  bless: 0.8,
  shout: 0.7,
  hit: 0.45,
  block: 0.4,
  // The way it goes takes 0.26 s; then it has to come down and stand.
  dodge: 0.42,
  reach: 2.6,
  drink: 1.9,
  // Exploring gestures last as long as the companion is busy (interactSeconds).
  read: 3,
  rummage: 3,
  kick: 3,
  inspect: 3,
};

/** Full running speed, scene units per second. */
const RUN = 3.4;
/** How soon a body has found its balance after it set off or stopped, per second. */
const SETTLES = 4;
/** A monster turns round no faster than this, in radians a second: it takes steps. */
const TURN = 9;
/** The clothes that hide the legs of bodies built in code. */
const ROBES = ["robe", "vestments"];
/** Blows that begin this soon after one another belong together (seconds). */
const CHAIN = 0.7;
const SIDE = new Vector3();
const TURNED = new Quaternion();
const TOWARD = new Euler();
/** Seconds a trinket takes to come out. */
const PUT_DOWN = 0.45;
/** Seconds a dead monster lies before it is taken for still: its hair and cloth have settled by then. */
const COMES_TO_REST = 4;
/** Seconds after which whoever fell no longer moves. */
const SETTLED = 2;
/** Seconds a monster takes to get up again. */
const STANDS_UP = 0.7;

/** Seconds it takes its time to get up again. */
const GET_UP = 0.5;
/** The torch lies flat on the ground, its head a little up and away from the clothes. */
const LAID_AT = new Vector3(...LAID);
const LAID_TURN = new Quaternion().setFromEuler(new Euler(-0.06, -0.75, 0, "YXZ"));
/** The flame of a torch on the ground is no lower than this, or the floor would hide its light. */
const LOW_FLAME = 0.12;

/** A person's lengths, as its bones have them. */
function measure(rig: Rig, rest: number): Frame {
  const at = (name: string) => rig.bones.get(name)?.position;
  const [chest, arm, fore, hand] = [at("chest"), at("armL"), at("foreL"), at("handL")];
  const [thigh, shin, foot] = [at("thighL"), at("shinL"), at("footL")];
  if (!chest || !arm || !fore || !hand || !thigh || !shin || !foot) return FRAME;
  return {
    hip: rest,
    chest: chest.y,
    shoulder: arm.y,
    wide: arm.x,
    upper: -fore.y,
    fore: -hand.y,
    leg: thigh.x,
    drop: -thigh.y,
    thigh: -shin.y,
    shin: -foot.y,
  };
}

/** A round patch on the floor, darkest or brightest in the middle, in two steps as the rest is drawn. */
let patch: CanvasTexture | null = null;
function spotTexture(): CanvasTexture {
  if (patch) return patch;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
  const fill = pen.createRadialGradient(64, 64, 0, 64, 64, 62);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.5, "rgba(255,255,255,0.9)");
  fill.addColorStop(0.62, "rgba(255,255,255,0.5)");
  fill.addColorStop(0.9, "rgba(255,255,255,0.12)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = fill;
  pen.fillRect(0, 0, 128, 128);
  return (patch = new CanvasTexture(canvas));
}

/** Where it stands, even far from any lamp: a dark patch at its feet, and the light of an orb on the floor. */
function underfoot(scale: number): { shadow: Mesh; glow: Mesh; dispose(): void } {
  const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const make = (color: number, size: number, blending: Blending, order: number): Mesh => {
    const mesh = new Mesh(
      flat,
      new MeshBasicMaterial({
        map: spotTexture(),
        color,
        transparent: true,
        depthWrite: false,
        // It lies on uneven stones.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -60,
        blending,
      }),
    );
    mesh.scale.set(size * scale, 1, size * scale * 0.8);
    mesh.position.y = 0.014;
    mesh.renderOrder = order;
    return mesh;
  };
  const shadow = make(0x0a0610, 0.95, NormalBlending, -2);
  const glow = make(0x7fb4c4, 2.6, AdditiveBlending, -1);
  return {
    shadow,
    glow,
    dispose() {
      flat.dispose();
      for (const m of [shadow, glow]) (m.material as MeshBasicMaterial).dispose();
    },
  };
}

const POINT = new Vector3();
const FLAT = new Vector3();
const EDGE = new Vector3();
const HANGS = new Matrix4();
/** How high the middle of a dropped weapon is over the floor. */
const DROPPED = 0.035;
const THIN = new Vector3();
const UP = new Vector3(0, 1, 0);
const SETTLE = new Quaternion();
const ABOVE = new Quaternion();
const LANDS = new Vector3();

/**
 * What somebody who fell had in their hand, `k` of the way from the hand to the
 * floor, flat side up. The pose alone cannot do that: which way a hand is
 * turned at the end depends on the side it fell on and on the body.
 */
function layFlat(group: Object3D, bow: boolean, k: number): void {
  const { parent } = group;
  if (!parent) return;
  parent.updateWorldMatrix(true, false);
  parent.getWorldQuaternion(ABOVE);
  SETTLE.copy(ABOVE).multiply(group.quaternion);
  // A bow is thin from side to side, all else from its face to its back.
  THIN.set(bow ? 1 : 0, bow ? 0 : 1, 0).applyQuaternion(SETTLE);
  if (THIN.y < 0) THIN.negate();
  const flat = new Quaternion().setFromUnitVectors(THIN, UP).multiply(SETTLE);
  SETTLE.slerp(flat, k);
  group.quaternion.copy(ABOVE.invert().multiply(SETTLE));
  parent.localToWorld(LANDS.copy(group.position));
  LANDS.y += (DROPPED - LANDS.y) * k;
  group.position.copy(parent.worldToLocal(LANDS));
}

/** How far a bow is turned in the hand while nobody draws it: its string is outside the forearm, not in it. */
const CANT = -1.1;

/** How far a bow in its loops is turned up behind somebody who sits. */
const TIPPED = 0.45;

/** In the loops of its strap a bow or a staff lies flat on the back, its string below; behind somebody who sits it is turned up, off the floor. */
function lieInLoops(
  bow: Group,
  grip: Vector3,
  foot: Vector3 | undefined,
  low: boolean,
  headUp: boolean,
): void {
  POINT.copy(foot ?? grip).sub(grip);
  if (low) POINT.applyAxisAngle(FLAT.set(0, 0, 1), TIPPED);
  POINT.normalize();
  if (headUp) POINT.negate();
  FLAT.set(0, 0, 1).addScaledVector(POINT, -POINT.z).normalize();
  EDGE.crossVectors(POINT, FLAT);
  // x towards the back, y (the string) down and to the right.
  bow.quaternion.setFromRotationMatrix(HANGS.makeBasis(FLAT, EDGE, POINT));
}

const PRESSED = new Vector3(0.3, -0.5, -0.81);

/**
 * At the left hip, a sword's guard over the belt, its point down, back and clear
 * of the coat; level behind somebody who sits. The flat of a blade lies along
 * the hip. The `i`th thing somebody carries hangs a little further forward.
 * `press`, 0 to 1: a hand that rests on the hilt tips it down and forward, and
 * the point up behind; it turns where the belt holds the scabbard.
 */
const THROAT = 0.13;
/** Which way a scabbard hangs from the belt over a coat. */
const HUNG = new Vector3(0.3, -0.84, -0.42).normalize();
/** `loop`: the leather some have on their belt for it. It stays round the scabbard's mouth and turns with it. */
function hangAtHip(
  worn: Group,
  low: boolean,
  i: number,
  skirted: boolean,
  press = 0,
  loop?: Object3D,
): void {
  POINT.set(
    skirted ? (low ? 0.2 : 0.3) : 0.12,
    low ? -0.25 : -0.84,
    low ? -0.95 : -0.42,
  ).normalize();
  FLAT.set(1, 0, 0).addScaledVector(POINT, -POINT.x).normalize();
  EDGE.crossVectors(FLAT, POINT);
  worn.quaternion.setFromRotationMatrix(HANGS.makeBasis(EDGE, FLAT, POINT));
  worn.position.set(-0.01, 0.25, 0.1 + i * 0.03);
  if (loop && low) worn.position.addScaledVector(HUNG, THROAT).addScaledVector(POINT, -THROAT);
  if (i === 0) loop?.quaternion.setFromUnitVectors(HUNG, POINT);
  if (press === 0) return;
  worn.position.addScaledVector(POINT, THROAT);
  worn.position.y -= 0.035 * press;
  POINT.lerp(PRESSED, press).normalize();
  FLAT.set(1, 0, 0).addScaledVector(POINT, -POINT.x).normalize();
  EDGE.crossVectors(FLAT, POINT);
  worn.quaternion.setFromRotationMatrix(HANGS.makeBasis(EDGE, FLAT, POINT));
  worn.position.addScaledVector(POINT, -THROAT);
  if (i === 0) loop?.quaternion.setFromUnitVectors(HUNG, POINT);
}

/** How far something held reaches along its own +z, away from the hand. */
function lengthOf(group: Group): number {
  let far = 0;
  group.traverse((o) => {
    const { geometry } = o as Mesh;
    if (!geometry) return;
    geometry.computeBoundingBox();
    far = Math.max(far, (geometry.boundingBox?.max.z ?? 0) + o.position.z);
  });
  return far;
}

export function createFigure(spec: FigureSpec, ink: FigureInk): Figure {
  const body = BODIES[spec.body] ?? PERSON;
  let rig = body.build(spec, ink);
  rig.root.scale.setScalar(spec.scale);
  const root = new Group();
  root.add(rig.root);
  const ground = underfoot(spec.scale);
  root.add(ground.shadow);
  const bone = (name: string) => rig.bones.get(name);

  // --- what it holds: a second one-handed weapon goes to the other hand -------------
  const held: Array<{
    group: Group;
    /** Where it is in the hand, while somebody who fell has let go of it. */
    home: { at: Vector3; turn: Quaternion } | null;
    /** Where it still is while it glides from one place to the other, and how it lies when it is there. */
    glide: { from: Matrix4; at: Vector3; turn: Quaternion } | null;
    hand: "R" | "L";
    stow: "belt" | "back";
    shield: boolean;
    floats: boolean;
    shines: boolean;
    sheath: Group | null;
    hangs: number;
    headUp: boolean;
    slung: number;
  }> = [];
  let bowstring: { group: Group; string: Bowstring } | null = null;
  /** How far what it held has come down with it, 0 to 1. */
  let dropped = 0;
  /** Where the sheaths of somebody who lies there hang otherwise. */
  const sheaths = new Map<Group, { at: Vector3; turn: Quaternion }>();
  let pulled = 0;
  /** How far an archer's arms are lined up with the shot, 0 to 1. */
  let aimed = 0;
  const who = spec.parts && "armor" in spec.parts ? spec.parts.who : undefined;
  const stance = spec.parts && "armor" in spec.parts ? spec.parts.stance : undefined;
  const gait = spec.parts && "armor" in spec.parts ? spec.parts.gait : undefined;
  const taken = new Set<string>();
  let style: StrikeStyle | null = null;
  let both = false;
  for (const model of spec.gear) {
    const info = HELD[model];
    if (!info || !bone("handR")) continue;
    let hand: "R" | "L" = info.hand === "right" ? "R" : "L";
    if (taken.has(hand)) hand = hand === "R" ? "L" : "R";
    if (taken.has(hand)) continue;
    const built = buildHeld(model, spec.colors.trim, rig.materials, who);
    if (!built) continue;
    const { group } = built;
    bowstring ??= built.string && { ...built, string: built.string };
    taken.add(hand);
    if (info.style && style === null) {
      style = info.style;
      both = info.both ?? false;
    }
    held.push({
      group,
      home: null,
      glide: null,
      hand,
      stow: info.stow,
      shield: info.style === undefined && hand === "L" && !info.floats,
      floats: info.floats ?? false,
      shines: info.shines ?? false,
      hangs: info.hangs ?? 0.03,
      headUp: info.headUp ?? false,
      slung: info.slung ?? 0,
      sheath: spec.body === "human" ? buildSheath(model, rig.materials, who) : null,
    });
  }
  const shield = held.some((h) => h.shield);
  const orb = held.some((h) => h.floats && h.hand === "L");
  // With a shield on the other arm a spear is held in one hand.
  both &&= !shield && !orb;
  const strike: StrikeStyle = style ?? "claw";
  const rests = both && strike === "heavy" && held.some((h) => h.headUp);
  const holds = { style: strike, both, shield, orb, rests };
  const torch = spec.body === "human" ? buildTorch(rig.materials) : null;
  if (torch) torch.name = "torch";
  if (orb) root.add(ground.glow);
  let armed: boolean | null = null;
  let swung = false;
  let gone = false;

  /** Those drawn on their own, and whoever the player made, wear coats and skirts that stand out from the leg. */
  const skirted = !!who || (!!spec.parts && "eyes" in spec.parts && !!spec.parts.eyes);
  const usual = mannerOf(who, stance, gait);
  const shape = spec.parts && "shape" in spec.parts ? spec.parts.shape : undefined;
  const manner = usual && shape ? { ...usual, fits: fitsOn(shape), tall: spec.scale } : usual;
  /** What a hand rests on at the belt, and how far it presses it down. */
  const leant = restsOnHilt(manner)
    ? held.findIndex((h) => h.stow === "belt" && !h.floats && !h.shines)
    : -1;
  let press = 0;
  const tips = manner?.lean ?? 1;
  const frog = () => rig.root.getObjectByName("frog");
  /** Lays a thing as it is held or worn, and says on which bone; it stays where it is. */
  function place(thing: (typeof held)[number], i: number, on: boolean, low: boolean) {
    const { group, hand, stow, shield: isShield, floats, hangs, headUp, slung } = thing;
    const isBow = group === bowstring?.group;
    const loops = !on && (isBow || (headUp && !slung)) ? bone("bow") : undefined;
    // The leather that holds a bow goes with it, and hangs straight without it.
    if (isBow) rig.root.getObjectByName("bowrest")?.rotation.set(0, 0, loops && low ? TIPPED : 0);
    const ring = !on && floats ? bone("orb") : loops;
    const at = ring ?? bone(on ? `hand${hand}` : stow);
    group.position.set(0, 0, 0);
    group.rotation.set(0, 0, 0);
    if (on && floats) group.position.set(hand === "L" ? -0.15 : 0.15, -0.06 - (rig.grip ?? 0), 0);
    else if (on) group.position.y = (isShield ? 0.02 : -0.02) - (rig.grip ?? 0);
    else if (stow === "belt") {
      if (!ring) hangAtHip(group, low, i, skirted, i === leant ? press : 0, frog());
    } else if (loops) lieInLoops(group, loops.position, bone("bowfoot")?.position, low, headUp);
    else if (isShield) {
      // Upright, its face to the back.
      group.rotation.set(Math.PI / 2, Math.PI, 0);
      group.position.set(0, low ? 0.08 : hangs, -0.03 - i * 0.04);
    } else if (slung) {
      // Its head rests on a loop behind the right shoulder, the handle down to the left; it turns in that loop.
      const tilt = low ? 1.25 : 0.6;
      group.rotation.set(-Math.PI / 2, -tilt, 0, "ZXY");
      group.position.set(
        slung * Math.sin(tilt) - 0.06,
        0.01 - slung * Math.cos(tilt),
        -0.04 - i * 0.04,
      );
    } else if (headUp) {
      // Across the back, its head over the right shoulder; flatter behind somebody who sits.
      group.rotation.set(-Math.PI / 2, low ? -1.1 : -0.5, 0, "ZXY");
      group.position.set(0, 0.02, -0.04 - i * 0.04);
    } else {
      // Across the back, handle over the right shoulder.
      // A bow hangs a little lower, its tip clear of a hat's brim. Of somebody who sits they lie flatter, off the
      // floor; a sword turns in the sleeve that holds it, a hand below its guard.
      const bow = isBow && skirted;
      const flat = low && skirted;
      group.rotation.set(Math.PI / 2, flat ? 1.05 : 0.6, 0, "ZXY");
      if (bow) group.position.set(0, low ? 0.04 : -0.07, -0.04 - i * 0.04);
      else group.position.set(flat ? -0.154 : 0, flat ? -0.002 : 0.05, -0.04 - i * 0.04);
    }
    return at;
  }
  function arm(on: boolean, low: boolean): void {
    if (armed === on && swung === low) return;
    armed = on;
    swung = low;
    held.forEach((thing, i) => {
      const { group, sheath } = thing;
      thing.home = thing.glide = null;
      place(thing, i, on, low)?.add(group);
      if (!sheath) return;
      hangAtHip(sheath, low, i, skirted, i === leant ? press : 0, frog());
      bone("belt")?.add(sheath);
    });
  }

  /** The weapon on its way between belt and hand. */
  let change: Change | null = null;
  /** `now`: there is no time for it, or nobody to see it. */
  function drawOrStow(
    on: boolean,
    low: boolean,
    now: boolean,
    hurry: boolean,
    seconds: number,
  ): void {
    if (now || armed === null || low || swung) {
      change = null;
      arm(on, low);
      return;
    }
    if (change) change = turnBack(change, on);
    else if (armed !== on) change = begin(on);
    if (!change) return;
    change.t += seconds;
    if (change.since !== null) change.since += seconds;
    if (hurry) change.hurried = true;
    if (armed !== on && (hurry || change.t >= REACH)) {
      change.since ??= (1 - hold(change)) * (hurry ? 0.05 : RETURN);
      swap(on);
    }
    if (over(change)) {
      for (const thing of held) settle(thing);
      change = null;
    }
  }
  /** Changes their places; they glide from where they were. */
  function swap(on: boolean): void {
    root.updateWorldMatrix(true, true);
    const were = held.map(({ group }) => group.matrixWorld.clone());
    arm(on, false);
    held.forEach((thing, i) => {
      const { group } = thing;
      const was = were[i];
      if (!was || !group.parent) return;
      const from = group.parent.matrixWorld.clone().invert().multiply(was);
      thing.glide = { from, at: group.position.clone(), turn: group.quaternion.clone() };
    });
  }
  function settle({ group, glide }: (typeof held)[number]): void {
    if (!glide) return;
    group.position.copy(glide.at);
    group.quaternion.copy(glide.turn);
  }
  /** Points of its skin; beasts lie as their poses say. */
  function measured(): Skin | null {
    if (!rig.bones.has("armR")) return null;
    // The model goes where its bones are.
    rig.sync?.(0, true, null);
    return skinOf(rig.root, rig.bones);
  }

  /** After the pose: the hands go to what they draw or put away. */
  function reachForIt(): void {
    if (!change) return;
    const k = hold(change);
    root.updateWorldMatrix(true, true);
    held.forEach((thing, i) => {
      const { group, hand, floats, glide } = thing;
      const [upper, fore, wrist] = [bone(`arm${hand}`), bone(`fore${hand}`), bone(`hand${hand}`)];
      if (glide) settle(thing);
      if (!floats && upper && fore && wrist) {
        for (const b of [upper, fore, wrist]) if (!posed.has(b)) posed.set(b, b.quaternion.clone());
        // Where the hand would be if it held the weapon as it is worn.
        const at = group.position.clone();
        const turn = group.quaternion.clone();
        const worn = place(thing, i, false, false);
        group.updateMatrix();
        const to = worn ? worn.matrixWorld.clone().multiply(group.matrix) : new Matrix4();
        place(thing, i, true, false);
        group.updateMatrix();
        to.multiply(group.matrix.clone().invert());
        group.position.copy(at);
        group.quaternion.copy(turn);
        // Nobody reaches the middle of their own back: for a shield or a bow the hand goes behind the side, for a long
        // hilt over the shoulder.
        const near = thing.stow === "belt" && worn === bone("belt");
        const side = thing.shield || group === bowstring?.group;
        if (!near) {
          const out = side ? (hand === "L" ? 0.1 : -0.1) : 0;
          to.makeTranslation(out, 0, side ? -0.16 : -0.1).premultiply(
            local.copy(root.matrixWorld).setPosition(upper.getWorldPosition(spot)),
          );
          to.elements[13] += (side ? -0.28 : 0.17) * spec.scale;
        }
        if (worn) bringHand([upper, fore, wrist], to, k, near, near || side ? -0.12 : 0.3);
      }
      if (glide && change?.since != null) {
        const left = Math.max(0, 1 - change.since / (RETURN * 0.7));
        glide.from.decompose(spot, turn, size);
        group.position.lerp(spot, left * left);
        group.quaternion.slerp(turn, left * left);
      }
    });
  }

  /** The end of the hilt at its left hip, measured from the hips' joint; none if nothing hangs there. */
  let hilt: Motion["hilt"];
  let sought: Rig | null = null;
  function hiltAt(): Motion["hilt"] {
    if (armed || swung || change) return hilt;
    if (sought === rig) return hilt;
    sought = rig;
    hilt = undefined;
    const thing = held[leant];
    const [belt, hips] = [bone("belt"), bone("hips")];
    if (!thing || !belt || !hips) return hilt;
    // As it lies under the hand.
    hangAtHip(thing.group, false, leant, skirted, tips);
    const room = new Box3();
    thing.group.updateWorldMatrix(true, true);
    const own = thing.group.matrixWorld.clone().invert();
    thing.group.traverse((o) => {
      const { geometry } = o as { geometry?: BufferGeometry };
      if (!geometry) return;
      geometry.computeBoundingBox();
      if (geometry.boundingBox)
        room.union(
          geometry.boundingBox.clone().applyMatrix4(local.copy(own).multiply(o.matrixWorld)),
        );
    });
    // Its point is along z: the other end is the pommel.
    const to = new Matrix4().copy(hips.matrixWorld).invert().multiply(thing.group.matrixWorld);
    const end = new Vector3(0, 0, room.min.z).applyMatrix4(to);
    const way = new Vector3(0, 0, -1).transformDirection(to);
    hangAtHip(thing.group, false, leant, skirted, press);
    hilt = { at: [end.x, end.y, end.z], way: [way.x, way.y, way.z] };
    return hilt;
  }

  // --- its torch, in hand or laid beside it, and what it busies its hands with -----------
  /** 0 in hand, 1 on the ground. */
  let grounded = 0;
  /** Laying it down or picking it up, and how far that is (0 to 1). */
  let laying: { down: boolean; t: number } | null = null;
  let trinket: { what: Trinket; group: Group; out: number } | null = null;
  const inverse = new Matrix4();
  const local = new Matrix4();
  const spot = new Vector3();
  const turn = new Quaternion();
  const size = new Vector3();

  /** The archer's bones as the pose left them, before they were lined up with the shot. */
  const posed = new Map<Object3D, Quaternion>();
  const joint = new Vector3();
  const goal = new Vector3();
  const swing = new Quaternion();
  const parent = new Quaternion();
  const facing = new Quaternion();
  /** Turns a bone, in the world, so that what points along `from` points along `to`. */
  function swingBone(b: Object3D, from: Vector3, to: Vector3, k: number): void {
    swing.setFromUnitVectors(from.normalize(), to.normalize());
    if (k < 1) swing.slerp(parent.identity(), 1 - k);
    b.parent?.getWorldQuaternion(parent);
    // world = parent * own, so own' = parent⁻¹ * swing * parent * own.
    b.quaternion.premultiply(parent).premultiply(swing).premultiply(parent.invert());
    b.updateWorldMatrix(false, true);
  }
  /**
   * Both hands on one level line along the shot. A pose is made of angles, and
   * where they bring the hands depends on the body: left alone, a long-armed
   * archer aims at the floor.
   */
  function levelShot(group: Group, k: number): void {
    const [near, far, wrist] = [bone("armR"), bone("armL"), bone("handL")];
    if (!near || !far || !wrist) return;
    for (const b of [near, far, wrist]) if (!posed.has(b)) posed.set(b, b.quaternion.clone());
    root.updateWorldMatrix(true, true);
    inverse.copy(root.matrixWorld).invert();
    root.getWorldQuaternion(facing);
    const ahead = new Vector3(0, 0, 1).applyQuaternion(facing);
    const across = new Vector3(1, 0, 0).applyQuaternion(facing);
    const drawing = handAt("R", new Vector3()).applyMatrix4(root.matrixWorld);
    const grip = group.getWorldPosition(new Vector3());
    // The line: as high as between the two hands, as far out as between them.
    const middle = drawing.clone().add(grip).multiplyScalar(0.5);
    for (const [shoulder, hand, way] of [
      [far, grip, 1],
      [near, drawing, 0],
    ] as const) {
      shoulder.getWorldPosition(joint);
      const arm = hand.clone().sub(joint);
      const reach = arm.length();
      goal.copy(middle).sub(joint);
      const up = goal.y;
      const out = goal.dot(across);
      const along = Math.sqrt(Math.max(0.0001, reach * reach - up * up - out * out));
      const sign = way || arm.dot(ahead) > 0 ? 1 : -1;
      goal
        .set(0, up, 0)
        .addScaledVector(across, out)
        .addScaledVector(ahead, along * sign);
      swingBone(shoulder, arm, goal.clone(), k);
    }
    // The bow stands square to the arrow: its belly, -y, towards the target.
    group.getWorldQuaternion(facing);
    swingBone(wrist, new Vector3(0, -1, 0).applyQuaternion(facing), ahead, k);
  }

  /** Where a hand is, in the figure's own space. */
  function handAt(side: "R" | "L", out: Vector3): Vector3 {
    const b = bone(`hand${side}`);
    if (!b) return out.set(0, 0, 0);
    b.updateWorldMatrix(true, false);
    return out
      .set(0, -(rig.grip ?? 0), 0)
      .applyMatrix4(b.matrixWorld)
      .applyMatrix4(inverse);
  }

  /** `down`: its hands are needed. `still`: it stands there, and has the time to bend down. */
  function layTorch(carries: boolean, down: boolean, still: boolean, seconds: number): void {
    if (!torch || !carries || (!still && !down) || fresh) {
      grounded = carries && down ? 1 : 0;
      laying = null;
      return;
    }
    if (laying && laying.down !== down) laying = { down, t: 1 - laying.t };
    else if (!laying && grounded !== (down ? 1 : 0)) laying = { down, t: 0 };
    if (!laying) return;
    laying.t += seconds / LAY_SECONDS;
    if (laying.t >= 1) laying = null;
    grounded = laying ? laidDown(laying.t, down) : down ? 1 : 0;
  }

  function carryTorch(shown: boolean): void {
    const hand = bone("handR");
    if (!torch || !hand) return;
    if (!shown) {
      torch.removeFromParent();
      return;
    }
    if (grounded === 0) {
      if (torch.parent !== hand) hand.add(torch);
      torch.position.set(0, -(rig.grip ?? 0), 0);
      torch.quaternion.identity();
      torch.scale.setScalar(1);
      return;
    }
    if (torch.parent !== root) root.add(torch);
    hand.updateWorldMatrix(true, false);
    local.copy(inverse).multiply(hand.matrixWorld);
    local.decompose(spot, turn, size);
    handAt("R", spot);
    torch.position.copy(spot).lerp(LAID_AT, grounded);
    torch.quaternion.copy(turn).slerp(LAID_TURN, grounded);
    torch.scale.copy(size);
  }

  function dropTrinket(): void {
    trinket?.group.removeFromParent();
    trinket?.group.traverse((o) => (o as { geometry?: { dispose(): void } }).geometry?.dispose());
    trinket = null;
  }

  function carryTrinket(holds: Busy["holds"], seconds: number): void {
    if (trinket && trinket.what !== holds?.what) {
      trinket.out -= seconds / PUT_DOWN;
      if (trinket.out <= 0) dropTrinket();
    }
    if (holds && !trinket) {
      trinket = { what: holds.what, group: buildTrinket(holds.what, rig.materials), out: 0 };
      root.add(trinket.group);
    }
    if (!trinket) return;
    if (trinket.what === holds?.what) trinket.out = Math.min(1, trinket.out + seconds / PUT_DOWN);
    const { group, what, out } = trinket;
    group.scale.setScalar(Math.max(0.01, out) * spec.scale);
    if (what === "book") {
      // Open between the hands, tilted towards the eyes. The hand that turns a page leaves it be.
      handAt("L", spot);
      group.position.set(0, spot.y + 0.01, spot.z + 0.02);
      group.rotation.set(-0.55, 0, 0);
    } else if (what === "flask") {
      handAt("L", spot);
      const tip = gesture?.kind === "drink" ? tipped(gesture.t) : 0;
      group.position.copy(spot);
      // Its neck is above the hand, and goes to the lips.
      group.rotation.set(-0.35 - 1.5 * tip, 0, 0);
    } else {
      handAt(what === "pebble" ? "L" : "R", spot);
      if (what === "pebble") spot.y += 0.05 + tossHeight(time);
      else spot.y += 0.06;
      group.position.copy(spot);
      group.rotation.set(what === "pebble" ? time * 5 : 0, time * 1.4, 0);
    }
  }

  // --- its movement ------------------------------------------------------------------
  let time = Math.random() * 10;
  let stride = 0;
  let pace = 0;
  let aside = 0;
  let turning = 0;
  /** How fast it went ahead a moment ago, how sharply it rounds a corner, and how far its blade trails behind it. */
  let eased = 0;
  let bank = 0;
  let trail = 0;
  const monster = spec.body !== "human";
  const robed = monster && spec.gear.some((g) => ROBES.includes(g));
  /** Where the last blow came from, and how it fell. */
  let blow: Motion["blow"];
  let fall: Motion["fall"];
  /** How far down it was as it began to get up. 0: it is not getting up. */
  let getsUp = 0;
  /** How far it has turned to lie across the view. */
  let roll = 0;
  let last: { x: number; y: number } | null = null;
  let doing: Activity | null = null;
  let since = 0;
  /** Seconds left of getting up from what it did. */
  let rising = 0;
  /** How far each hand is open. */
  const fingers = { R: 0, L: 0 };
  let frame = measure(rig, body.rest);
  /** Points of its skin, for when it falls: of the loaded model, not of the body it waits in. */
  let skin: Skin | null = null;
  /** How it lies, once it does. */
  let lying: Lying | null = null;
  let angle: number | null = null;
  let lift = 0;
  let forward = 0;
  /** How far the pose puts it to its left, next to its own place. */
  let beside = 0;
  let tip = 0;
  /** Its first frame: it is already in its pose, not on its way to it. */
  let fresh = true;
  let gesture: { kind: Gesture; t: number; seconds: number; wound: boolean } | null = null;
  /** Whether it is drawing back for a blow, which blow in a row it is on, when the last one ended, and where it began. */
  let winding = false;
  /** How far its weapon reaches from the hand. */
  let long: number | undefined;
  let beat = 0;
  let struckAt = -Infinity;
  const begun = { x: 0, y: 0 };
  let hurt: { hit: Hit; age: number; flat: boolean } | null = null;
  let mood: Mood | null = null;
  let moodLeft = 0;
  /** Pain shows over everything else, and effort over content. */
  function feel(now: Mood, seconds: number): void {
    const rank = (m: Mood | null) => (m === "hurt" ? 2 : m === "effort" ? 1 : 0);
    if (moodLeft > 0 && rank(mood) > rank(now)) return;
    mood = now;
    moodLeft = seconds;
  }
  let sinceFlat = Infinity;
  const { edge, edges, flat, lit } = rig.materials;
  const edgeColor = new Color();
  const fade = rig.materials.fade;

  /** While it lies still, its things are joined: this undoes it. */
  let apart: (() => void) | null = null;
  function takeApart(): void {
    if (!apart) return;
    apart();
    apart = null;
    ground.shadow.visible = true;
    root.updateMatrixWorld = Object3D.prototype.updateMatrixWorld;
  }
  /** For how long it has been lying as it does, dead, and which way it was turned. */
  let resting = 0;
  let lain: number | null = null;
  let waiting = false;
  const slung = held.some((h) => h.stow === "back" && !h.floats);
  const source =
    slung && spec.parts && "eyes" in spec.parts
      ? { ...spec.parts, strap: true }
      : (spec.parts ?? spec.model);
  if (source) {
    waiting = true;
    loadCharacter(source, ink, rig.materials)
      .then((loaded) => {
        if (gone) return loaded.dispose();
        // It stands as the first one stood, and takes over what it held.
        for (const [name, b] of loaded.bones) {
          const was = bone(name);
          if (was) b.rotation.copy(was.rotation);
        }
        const first = rig;
        rig = loaded;
        rig.root.scale.setScalar(spec.scale);
        // The player's empty loop would hang round the wrist of an arm that hangs.
        if (!who && !held.some((h) => h.stow === "belt" && !h.floats))
          frog()?.scale.setScalar(0.001);
        frame = measure(rig, rig.rest ?? body.rest);
        skin = measured();
        const on = armed;
        armed = null;
        change = null;
        if (on !== null) arm(on, swung);
        first.root.removeFromParent();
        first.root.traverse((o) => {
          if (o instanceof SkinnedMesh) {
            o.geometry.dispose();
            o.skeleton.dispose();
          }
        });
        root.add(rig.root);
        fresh = true;
      })
      // The body built in code stays.
      .catch((problem: unknown) => console.warn("Character model not loaded.", problem))
      .finally(() => (waiting = false));
  }

  return {
    root,
    spec,
    get loaded() {
      return !waiting;
    },
    get lacking() {
      return rig.lacking ?? false;
    },
    height: body.height * spec.scale * WORLD_HEX,
    style: strike,

    head() {
      const b = bone("head");
      if (!b) return null;
      b.updateWorldMatrix(true, false);
      const ahead = new Vector3(0, 0, 1).transformDirection(b.matrixWorld);
      return { at: b.getWorldPosition(new Vector3()), turn: Math.atan2(ahead.x, ahead.z) };
    },

    poseForPortrait() {
      const b = bone("head");
      const facing = this.head();
      if (!b?.parent || !facing) return () => {};
      const was = b.quaternion.clone();
      // No raised arm or sword before the face.
      const arms = (["armR", "foreR", "armL", "foreL"] as const).flatMap(
        (name) => bone(name) ?? [],
      );
      const raised = arms.map((arm) => arm.quaternion.clone());
      for (const arm of arms) arm.quaternion.identity();
      const neck = b.parent.getWorldQuaternion(new Quaternion()).invert();
      b.quaternion.setFromEuler(new Euler(0, facing.turn, 0)).premultiply(neck);
      // A loaded model has bones of its own, which follow these.
      rig.sync?.(0, false, null);
      if (torch) torch.visible = false;
      return () => {
        if (torch) torch.visible = true;
        b.quaternion.copy(was);
        arms.forEach((arm, i) => arm.quaternion.copy(raised[i] as Quaternion));
        rig.sync?.(0, false, mood);
      };
    },

    update(state, seconds) {
      const x = state.x / WORLD_HEX;
      const z = state.y / WORLD_HEX;

      // Getting up is falling the other way round.
      if (state.down) getsUp = 0;
      else if (monster && fall && !fresh) {
        if (getsUp === 0) getsUp = Math.min(fall.t, 1);
        fall.t = Math.min(fall.t, getsUp) - (seconds * getsUp) / STANDS_UP;
        lying = null;
        if (fall.t > 0) state = { ...state, down: true };
      }

      // A monster that fell and came to rest costs no more than something on the floor.
      const dead = monster && state.down;
      const stays =
        dead &&
        !waiting &&
        !fresh &&
        !hurt &&
        x === last?.x &&
        z === last.y &&
        state.angle === lain &&
        Math.abs((state.fade ?? 1) - fade.value) < 0.004;
      lain = state.angle;
      resting = stays ? resting + seconds : 0;
      if (resting > COMES_TO_REST) {
        rig.keep?.();
        if (apart) return;
        ground.shadow.visible = false;
        apart = joinStill(root);
        root.updateMatrixWorld = () => {};
        return;
      }
      takeApart();

      time += seconds;
      /** How fast it goes the way it faces. */
      let going = 0;
      if (seconds > 0) {
        const moved = last ? Math.hypot(x - last.x, z - last.y) : 0;
        const jumped = moved > 2;
        const speed = jumped ? 0 : moved / seconds / RUN;
        pace += (Math.min(1.5, speed) - pace) * Math.min(1, seconds * 12);
        if (pace < 0.01) pace = 0;
        // Longer steps, not only quicker ones, as it breaks into a run.
        const step = body.step + ((body.leap ?? body.step) - body.step) * running(pace);
        // Backing off from what it faces, it steps backwards.
        const ahead =
          last && angle !== null
            ? (x - last.x) * Math.cos(angle) + (z - last.y) * Math.sin(angle)
            : 0;
        const way = ahead < -0.4 * moved ? -1 : 1;
        // The share of its way that leads to its left.
        const left =
          last && angle !== null && moved > 1e-4
            ? ((x - last.x) * Math.sin(angle) - (z - last.y) * Math.cos(angle)) / moved
            : 0;
        aside += (left * way - aside) * Math.min(1, seconds * 10);
        going = way * pace * Math.sqrt(1 - Math.min(1, aside * aside));
        eased += (going - eased) * Math.min(1, seconds * SETTLES);
        const short =
          (body.treads ? 1 : 1 - (1 - SIDLE) * Math.abs(hipsFollow(aside).aside)) *
          (robed ? ROBE_STEP : 1) *
          (body.leap ? strideOf(frame) : 1);
        if (!jumped) stride += ((way * moved) / (step * short * spec.scale)) * Math.PI * 2;
        last = { x, y: z };
      }

      // Turn the short way round.
      if (angle === null) angle = state.angle;
      const gap = Math.atan2(Math.sin(state.angle - angle), Math.cos(state.angle - angle));
      const most = monster ? TURN * seconds : Infinity;
      const by = Math.max(-most, Math.min(most, gap * Math.min(1, seconds * 12)));
      angle += by;
      if (seconds > 0) {
        // On the spot it takes steps to turn, a quarter round each.
        const quick = state.down ? 0 : Math.min(1, Math.max(0, Math.abs(by) / seconds - 0.8) / 2);
        turning += (quick - turning) * Math.min(1, seconds * (quick > turning ? 20 : 7));
        if (turning < 0.01) turning = 0;
        const round = Math.max(-1, Math.min(1, (-by / seconds / 5) * Math.min(1, pace)));
        bank += (round - bank) * Math.min(1, seconds * 9);
        const sweeps =
          state.guard && !state.windup && !gesture && !hurt && trails(holds) && !monster;
        const back = sweeps ? running(Math.max(0, going)) : 0;
        trail += (back - trail) * Math.min(1, seconds * (back > trail ? 7 : 16));
        if (trail < 0.01) trail = 0;
        stride += Math.abs(by) * (body.treads ?? 2) * (1 - Math.min(1, pace * 3));
      }
      // A body without a model of its own is measured now.
      if (state.down && !skin && !waiting) skin = measured();
      if (!state.down) fall = undefined;
      else if (fall) fall.t += getsUp > 0 ? 0 : seconds;
      else {
        const { ahead, left } = blow ?? { ahead: 1, left: 0 };
        // From its left it falls to its right.
        const side = (Math.abs(left) > 0.3 ? left > 0 : Math.random() < 0.5) ? 1 : -1;
        fall = { how: fallFrom(ahead, left, Math.random()), side, t: fresh ? 9 : 0 };
      }

      // A fight begins: whatever it was looking into is left lying there.
      if (gesture && state.guard && isPastime(gesture.kind)) gesture = null;
      if (gesture) {
        // What takes both hands waits until the torch is down.
        const waits = laying?.down === true && GESTURE_NEEDS[gesture.kind]?.handsFree === true;
        if (!waits) gesture.t += seconds / gesture.seconds;
        if (gesture.t >= 1 || state.down) gesture = null;
      }

      // Standing still, it may have something to do.
      const now = pace < 0.15 && !state.down && !state.guard ? (state.doing ?? null) : null;
      if (now !== doing) {
        if (doing && !state.guard) rising = GET_UP;
        doing = now;
        since = 0;
      } else if (!laying) since += seconds;
      rising = Math.max(0, rising - seconds);
      const wants: Busy =
        (gesture && !state.guard ? GESTURE_NEEDS[gesture.kind] : undefined) ??
        (doing ? ACTIVITIES[doing] : {});
      const carries = !state.guard && !state.free && !state.down;
      layTorch(carries, wants.handsFree === true, pace < 0.15, seconds);
      const stoop = laying !== null && bentDown(laying.t, laying.down);
      // First the torch, then the rest.
      const needs: Busy = laying ? { low: stoop } : wants;
      const drawn = needs.drawn === true && held.length > 0;
      drawOrStow(
        state.guard || torch === null || drawn,
        needs.low === true,
        fresh || drawn || state.down || !who || held.length === 0,
        !!state.windup || !!gesture,
        seconds,
      );

      // People do not always strike from the same side. A monster does: its blow is known by how it draws back,
      // the heaviest straight up over its head.
      if (state.windup && !winding) beat = !monster ? beat + 1 : strike === "heavy" ? 1 : 0;
      winding = !!state.windup;
      const pose = body.pose({
        time,
        stride,
        pace,
        aside: Math.max(-1, Math.min(1, aside)),
        // Backing off, it gives way a little; it does not brake.
        surge: state.down ? 0 : Math.max(-1, Math.min(1, (going - eased) * (going < 0 ? 0.6 : 2))),
        bank,
        trail,
        turning,
        turn: -gap,
        robed,
        blow,
        fall,
        windup: state.windup
          ? {
              style: strike === "shoot" ? strike : (state.windup.spell ?? strike),
              t: state.windup.t,
            }
          : null,
        gesture:
          gesture && !(laying && wants.handsFree)
            ? {
                kind: gesture.kind,
                style: strike,
                t: gesture.t,
                seconds: gesture.seconds,
                wound: gesture.wound,
              }
            : null,
        beat,
        drift: gesture
          ? [
              ((x - begun.x) * Math.cos(angle) + (z - begun.y) * Math.sin(angle)) / spec.scale,
              ((x - begun.x) * Math.sin(angle) - (z - begun.y) * Math.cos(angle)) / spec.scale,
            ]
          : [0, 0],
        guard: state.guard || torch === null,
        free: state.free ?? false,
        attentive: state.attentive ?? false,
        offers: state.offers ?? false,
        down: state.down,
        asleep: state.asleep ?? false,
        stunned: state.stunned ?? false,
        doing: laying ? null : doing,
        stoop,
        since,
        frame,
        manner,
        hilt: manner && hiltAt(),
        hold: holds,
      });

      const rate = rising > 0 && !laying ? Math.min(pose.rate, 7) : pose.rate;
      const k = fresh ? 1 : 1 - Math.exp(-rate * seconds);
      const leans = held[leant];
      if (leans && !armed && !swung && change?.since == null) {
        const to = !change && pose.open && pace < 0.15 && !gesture && !doing && !laying ? tips : 0;
        const was = press;
        press = Math.abs(to - press) < 0.002 ? to : press + (to - press) * k;
        if (press !== was) {
          hangAtHip(leans.group, false, leant, skirted, press, frog());
          if (leans.sheath) hangAtHip(leans.sheath, false, leant, skirted, press);
        }
      } else press = 0;
      for (const [b, was] of posed) b.quaternion.copy(was);
      posed.clear();
      for (const [name, turn] of Object.entries(pose.turns)) {
        const b = bone(name);
        if (!b) continue;
        b.quaternion.slerp(TURNED.setFromEuler(TOWARD.set(...turn)), k);
      }
      lift += (pose.lift - lift) * k;
      forward += (pose.forward - forward) * k;
      beside += ((pose.aside ?? 0) - beside) * k;
      tip += (pose.tip - tip) * k;
      const first = rig.root.children[0];
      if (first) {
        // Poses sink as far as long legs need: shorter ones less.
        const rest = rig.rest ?? body.rest;
        first.position.y = rest + lift * (monster ? rest / body.rest : 1);
        first.position.z = forward;
        first.position.x = beside;
        first.rotation.x =
          (pose.turns[first.name]?.[0] ?? 0) * (Math.abs(tip) > 0.05 ? 0 : 1) - tip;
      }
      root.position.set(x, (state.high ?? 0) / WORLD_HEX, z);
      const across = !fall
        ? 0
        : monster
          ? layAcross(fall.how, angle, CAMERA_AWAY)
          : backAcross(angle, CAMERA_AWAY);
      const turned = fall ? across * laid(fall.how, fall.t) : 0;
      roll += (turned - roll) * (fresh || fall ? 1 : Math.min(1, seconds * 8));
      root.rotation.y = Math.PI / 2 - angle - roll;
      reachForIt();
      if (state.down && fall && skin) {
        const kept = (b: Object3D) => {
          if (!posed.has(b)) posed.set(b, b.quaternion.clone());
        };
        if (lying) layAgain(lying, skin.bones, kept);
        else {
          const down = letDown(root, rig.bones, skin, ...lies(fall.how, fall.t), kept);
          if (fall.t > SETTLED) lying = down;
        }
      } else lying = null;
      if (bowstring && !state.down) {
        const drawn = state.windup && armed ? Math.min(1, state.windup.t / 0.35) : 0;
        aimed += (drawn - aimed) * (fresh ? 1 : Math.min(1, seconds * (drawn > aimed ? 14 : 8)));
        if (aimed > 0.01) levelShot(bowstring.group, aimed);
      }
      for (const side of ["R", "L"] as const) {
        const full = held.some((h) => (armed || change) && h.hand === side && !h.floats);
        const busy = full || (both && armed) || (torch?.parent && grounded < 1 && side === "R");
        const over = armed && side === "L" && orb;
        const rests = pace < 0.15 && !gesture && !doing ? pose.open?.[side] : undefined;
        const want = needs.open
          ? 1
          : needs.holds
            ? 0
            : over
              ? 0.95
              : busy
                ? 0
                : (rests ?? (who ? 0.3 - 0.2 * running(pace) : 0.62));
        fingers[side] += (want - fingers[side]) * (fresh ? 1 : Math.min(1, seconds * 6));
      }
      rig.open?.(fingers.R, fingers.L);
      const striking = !!gesture && (gesture.kind === "strike" || isSpell(gesture.kind));
      if (state.windup || striking) feel("effort", MOOD_SECONDS.effort);
      moodLeft -= seconds;
      if (moodLeft <= 0) mood = state.mood ?? null;
      rig.sync?.(seconds, state.down || (state.asleep ?? false) || needs.shut === true, mood, {
        speaks: state.speaks ?? false,
        attentive: state.attentive ?? false,
      });
      root.updateWorldMatrix(true, false);
      dropped = state.down && fall ? laid(fall.how, fall.t) : Math.max(0, dropped - seconds * 4);
      for (const thing of held) {
        const { group } = thing;
        if (thing.sheath) {
          // The empty sheath lies on the floor beside the hip.
          const { sheath } = thing;
          const was = sheaths.get(sheath);
          if (was) {
            sheath.position.copy(was.at);
            sheath.quaternion.copy(was.turn);
          }
          if (dropped > 0) {
            if (!was)
              sheaths.set(sheath, { at: sheath.position.clone(), turn: sheath.quaternion.clone() });
            layFlat(sheath, false, dropped);
          } else sheaths.delete(sheath);
        }
        if (!armed || thing.floats || change) continue;
        if (thing.home) {
          group.position.copy(thing.home.at);
          group.quaternion.copy(thing.home.turn);
        }
        if (dropped > 0) {
          thing.home ??= { at: group.position.clone(), turn: group.quaternion.clone() };
          layFlat(group, group === bowstring?.group, dropped);
        } else thing.home = null;
      }
      inverse.copy(root.matrixWorld).invert();
      if (bowstring) {
        // The fingers reach for it, draw, and let go all at once.
        const t = state.windup && armed ? state.windup.t : 0;
        const want = Math.min(1, Math.max(0, (t - 0.12) / 0.25));
        pulled = want === 0 ? 0 : fresh ? want : pulled + (want - pulled) * k;
        if (armed && dropped === 0) bowstring.group.rotation.z = CANT * (1 - pulled);
        bowstring.group.updateWorldMatrix(true, false);
        bowstring.string.draw(
          bowstring.group.worldToLocal(handAt("R", spot).applyMatrix4(root.matrixWorld)),
          pulled,
          t > 0.06,
        );
      }
      carryTorch(!state.guard && !state.free && !change);
      carryTrinket(state.guard || state.down ? undefined : needs.holds, seconds);

      // The eyes of the dead go out.
      lit.value += ((dead ? 0 : 1) - lit.value) * (fresh ? 1 : Math.min(1, seconds * 5));

      sinceFlat += seconds;
      if (hurt) {
        const look = struckLook(hurt.age, hurt.hit);
        hurt.age += seconds;
        flat.value = look?.flat && hurt.flat ? 1 : 0;
        edge.value.w = look?.edge ?? 0;
        for (const mesh of edges) mesh.visible = look !== null;
        if (!look) hurt = null;
      }
      fade.value += ((state.fade ?? 1) - fade.value) * (fresh ? 1 : Math.min(1, seconds * 7));
      (ground.shadow.material as MeshBasicMaterial).opacity =
        0.62 * fade.value * (state.down ? 0 : 1);
      ground.glow.visible = armed === true && !state.down;
      (ground.glow.material as MeshBasicMaterial).opacity =
        (0.1 + 0.012 * Math.sin(time * 2.3)) * fade.value;
      fresh = false;
    },

    play(kind, seconds, nth) {
      // A blow is not cut short by the flinch of the one received meanwhile.
      if (gesture && gesture.kind === "strike" && kind === "hit" && gesture.t < 0.6) return;
      if (kind === "strike" || isSpell(kind)) {
        // One blow after another comes from the other side.
        if (nth !== undefined) beat = nth;
        else if (!winding) beat = time - struckAt < CHAIN ? beat + 1 : 0;
        struckAt = time + (seconds ?? 0);
      }
      if (last) Object.assign(begun, last);
      gesture = { kind, t: 0, seconds: seconds ?? GESTURE_SECONDS[kind], wound: winding };
    },

    struck(hit) {
      if (!hit.healed) {
        const from = hit.from === undefined || angle === null ? 0 : hit.from - angle;
        blow = { ahead: Math.cos(from), left: -Math.sin(from), hard: hit.heavy ? 1.3 : 1 };
      }
      edgeColor.set(hit.color);
      edge.value.set(edgeColor.r, edgeColor.g, edgeColor.b, 0);
      // Struck again and again, it does not flicker: only the edge starts anew.
      const again = sinceFlat < FLAT_APART;
      if (!again) sinceFlat = 0;
      hurt = { hit, age: 0, flat: !again };
      const feeling = hit.healed ? "pleased" : "hurt";
      feel(feeling, MOOD_SECONDS[feeling]);
    },

    reset() {
      mood = null;
      last = angle = doing = gesture = hurt = null;
      blow = fall = undefined;
      sinceFlat = Infinity;
      flat.value = 0;
      for (const mesh of edges) mesh.visible = false;
      stride = pace = aside = eased = bank = trail = turning = since = rising = grounded = 0;
      laying = null;
      dropTrinket();
      fresh = true;
    },

    torch(out) {
      if (!torch?.parent) return null;
      torch.updateWorldMatrix(true, false);
      out.set(0, 0, 0.46).applyMatrix4(torch.matrixWorld);
      if (grounded > 0) out.y = Math.max(LOW_FLAME, out.y);
      return out;
    },

    edge(near, far) {
      if (gesture?.kind !== "strike" || !wholeBody(strike) || strike === "magic") return null;
      const { swung } = momentOf(gesture.t, gesture.seconds, gesture.wound);
      if (swung < 0.08 || swung > 1.97) return null;
      const weapon = held.find((h) => h.hand === "R" && !h.shield && !h.floats)?.group;
      const by = weapon ?? bone("handR");
      if (!by) return null;
      by.updateWorldMatrix(true, false);
      long ??= weapon ? lengthOf(weapon) : 0;
      if (weapon) {
        near.set(0, 0, long * 0.42).applyMatrix4(by.matrixWorld);
        far.set(0, 0, long * 1.04).applyMatrix4(by.matrixWorld);
      } else {
        near.set(0, 0, 0).applyMatrix4(by.matrixWorld);
        far.set(0, -0.26, 0).applyMatrix4(by.matrixWorld);
      }
      SIDE.copy(far).sub(root.position);
      const way = Math.atan2(SIDE.x, SIDE.z) - root.rotation.y;
      return Math.atan2(Math.sin(way), Math.cos(way));
    },

    magic(out) {
      const at = held.find((h) => h.floats)?.group ?? bone("handL");
      if (!at?.parent) return null;
      at.updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(at.matrixWorld);
    },

    dispose() {
      gone = true;
      takeApart();
      ground.dispose();
      dropTrinket();
      root.removeFromParent();
      torch?.traverse((o) => {
        const g = (o as { geometry?: { dispose(): void } }).geometry;
        g?.dispose();
      });
      rig.dispose();
    },
  };
}
