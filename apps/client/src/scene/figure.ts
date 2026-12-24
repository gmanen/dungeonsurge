/**
 * A living figure in the scene: its rig, what it holds, and its movement from
 * one frame to the next. The screens only say where it is and what it is
 * doing; how it gets there (turning round, stepping, drawing its sword) is
 * worked out here. A character with a model file shows the body built in code
 * until its own has loaded, then changes places behind the same `Figure`.
 */
import { Euler, Group, Matrix4, Quaternion, SkinnedMesh, Vector3 } from "three";
import type { FigureSpec } from "./appearance.ts";
import {
  ACTIVITIES,
  FRAME,
  tossHeight,
  type Activity,
  type Busy,
  type Frame,
  type Trinket,
} from "./idles.ts";
import { WORLD_HEX } from "./iso.ts";
import { buildRat, buildSpider } from "./models/beasts.ts";
import { buildHeld, buildTorch, buildTrinket, HELD, type StrikeStyle } from "./models/gear.ts";
import { loadCharacter } from "./models/character.ts";
import { buildHumanoid, HIP_HEIGHT } from "./models/humanoid.ts";
import {
  GESTURE_NEEDS,
  poseHumanoid,
  poseRat,
  poseSpider,
  running,
  type Gesture,
  type Motion,
  type Pose,
} from "./pose.ts";
import type { FigureInk, Rig } from "./rig.ts";

/** What a figure is doing this frame. */
export interface FigureState {
  /** Ground point, in world pixels. */
  x: number;
  y: number;
  /** Where it faces on the ground, in radians (0 = +x). */
  angle: number;
  windup?: { skill: boolean; t: number } | null;
  /** In a fight: weapon in hand. Else it carries a torch. */
  guard: boolean;
  /** Off guard, it carries no torch. */
  free?: boolean;
  down: boolean;
  asleep?: boolean;
  /** What it does while it stands still at rest: sits, stretches, warms its hands. */
  doing?: Activity | null;
  stunned?: boolean;
  /** 1 solid, less when it hides. */
  fade?: number;
}

export interface Figure {
  readonly root: Group;
  readonly spec: FigureSpec;
  /** False while its model file is on its way and the body built in code stands in. */
  readonly loaded: boolean;
  /** Puts it where it belongs and moves it on by `seconds`. */
  update(state: FigureState, seconds: number): void;
  /** Plays a movement once. */
  play(gesture: Gesture, seconds?: number): void;
  /** Lays a colour over it for a moment. */
  flash(color: number, seconds: number): void;
  /** Forgets what it was doing: next it stands for somebody else, or in another fight. */
  reset(): void;
  /** Where the flame of its torch is, or null when it holds none. */
  torch(out: Vector3): Vector3 | null;
  /** The middle of its head, in the scene, and which way it looks (as `rotation.y`); null when it has none. */
  head(): { at: Vector3; turn: number } | null;
  /** Holds its head up, looking straight ahead, until the function it gives back is called. */
  holdHeadUp(): () => void;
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
}

const PERSON: Body = {
  build: buildHumanoid,
  pose: poseHumanoid,
  rest: HIP_HEIGHT,
  height: 1.95,
  step: 1.75,
  leap: 3,
};

const BODIES: Readonly<Record<string, Body>> = {
  human: PERSON,
  goblin: PERSON,
  skeleton: PERSON,
  rat: { build: buildRat, pose: poseRat, rest: 0.36, height: 0.95, step: 1.9 },
  spider: { build: buildSpider, pose: poseSpider, rest: 0.42, height: 1.1, step: 1.5 },
};

export const BODY_NAMES: readonly string[] = Object.keys(BODIES);

const GESTURE_SECONDS: Record<Gesture, number> = {
  strike: 0.55,
  cast: 0.5,
  hit: 0.35,
  block: 0.4,
  dodge: 0.35,
  reach: 2.6,
  // Exploring gestures last as long as the companion is busy (interactSeconds).
  read: 3,
  rummage: 3,
  kick: 3,
  inspect: 3,
};

/** Full running speed, scene units per second. */
const RUN = 3.4;
/** Seconds the torch takes from the hand to the ground, and a trinket to come out. */
const PUT_DOWN = 0.45;
/** Seconds it takes its time to get up again. */
const GET_UP = 0.5;
/** The torch stood on the ground at its right side: base down, a little askew. */
const PLANTED = {
  at: new Vector3(-0.52, -0.07, 0.12),
  turn: new Euler(-Math.PI / 2 + 0.1, 0.12, 0),
};
const PLANTED_TURN = new Quaternion().setFromEuler(PLANTED.turn);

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

export function createFigure(spec: FigureSpec, ink: FigureInk): Figure {
  const body = BODIES[spec.body] ?? PERSON;
  let rig = body.build(spec, ink);
  rig.root.scale.setScalar(spec.scale);
  const root = new Group();
  root.add(rig.root);
  const bone = (name: string) => rig.bones.get(name);

  // --- what it holds: a second one-handed weapon goes to the other hand -------------
  const held: Array<{ group: Group; hand: "R" | "L"; stow: "belt" | "back"; shield: boolean }> = [];
  const taken = new Set<string>();
  let style: StrikeStyle | null = null;
  let both = false;
  for (const model of spec.gear) {
    const info = HELD[model];
    if (!info || !bone("handR")) continue;
    let hand: "R" | "L" = info.hand === "right" ? "R" : "L";
    if (taken.has(hand)) hand = hand === "R" ? "L" : "R";
    if (taken.has(hand)) continue;
    const group = buildHeld(model, spec.colors.trim, rig.materials);
    if (!group) continue;
    taken.add(hand);
    if (info.style && style === null) {
      style = info.style;
      both = info.both ?? false;
    }
    held.push({ group, hand, stow: info.stow, shield: info.style === undefined && hand === "L" });
  }
  const shield = held.some((h) => h.shield);
  const strike: StrikeStyle = style ?? "claw";
  const torch = spec.body === "human" ? buildTorch(rig.materials) : null;
  let armed: boolean | null = null;
  let swung = false;
  let gone = false;

  /** Weapons in hand, or at the belt and on the back. */
  function arm(on: boolean, low: boolean): void {
    if (armed === on && swung === low) return;
    armed = on;
    swung = low;
    held.forEach(({ group, hand, stow, shield: isShield }, i) => {
      const at = bone(on ? `hand${hand}` : stow);
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      if (on) group.position.y = (isShield ? 0.02 : -0.02) - (rig.grip ?? 0);
      else if (stow === "belt") {
        // Point down and back at the hip; straight back when it sits.
        group.rotation.set(low ? 3 : 2.1, 0, 0);
        group.position.set(0.02, 0.06, 0.02 + i * 0.03);
      } else if (isShield) {
        group.rotation.set(Math.PI / 2, 0, 0);
        group.position.set(0, 0.03, -0.05 - i * 0.04);
      } else {
        // Across the back, handle over the right shoulder.
        group.rotation.set(Math.PI / 2, 0.6, 0, "ZXY");
        group.position.set(0, 0.05, -0.04 - i * 0.04);
      }
      at?.add(group);
    });
  }

  // --- its torch, in hand or stood beside it, and what it busies its hands with -----------
  /** 0 in hand, 1 on the ground. */
  let planted = 0;
  let trinket: { what: Trinket; group: Group; out: number } | null = null;
  const inverse = new Matrix4();
  const local = new Matrix4();
  const spot = new Vector3();
  const turn = new Quaternion();
  const size = new Vector3();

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

  function carryTorch(shown: boolean, down: boolean, seconds: number): void {
    const hand = bone("handR");
    if (!torch || !hand) return;
    planted = Math.min(1, Math.max(0, planted + ((down ? 1 : -1) * seconds) / PUT_DOWN));
    if (!shown) {
      planted = 0;
      torch.removeFromParent();
      return;
    }
    if (planted === 0) {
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
    const k = planted * planted * (3 - 2 * planted);
    torch.position.copy(spot).lerp(PLANTED.at, k);
    torch.quaternion.copy(turn).slerp(PLANTED_TURN, k);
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
  let last: { x: number; y: number } | null = null;
  let doing: Activity | null = null;
  let since = 0;
  /** Seconds left of getting up from what it did. */
  let rising = 0;
  let fingers = 0;
  let frame = measure(rig, body.rest);
  let angle: number | null = null;
  let lift = 0;
  let forward = 0;
  let tip = 0;
  /** Its first frame: it is already in its pose, not on its way to it. */
  let fresh = true;
  let gesture: { kind: Gesture; t: number; seconds: number } | null = null;
  let flash: { left: number; seconds: number } | null = null;
  const tint = rig.materials.tint.value;
  const fade = rig.materials.fade;

  let waiting = false;
  const source = spec.parts ?? spec.model;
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
        frame = measure(rig, rig.rest ?? body.rest);
        const on = armed;
        armed = null;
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
    height: body.height * spec.scale * WORLD_HEX,
    style: strike,

    head() {
      const b = bone("head");
      if (!b) return null;
      b.updateWorldMatrix(true, false);
      const ahead = new Vector3(0, 0, 1).transformDirection(b.matrixWorld);
      return { at: b.getWorldPosition(new Vector3()), turn: Math.atan2(ahead.x, ahead.z) };
    },

    holdHeadUp() {
      const b = bone("head");
      const facing = this.head();
      if (!b?.parent || !facing) return () => {};
      const was = b.quaternion.clone();
      const neck = b.parent.getWorldQuaternion(new Quaternion()).invert();
      b.quaternion.setFromEuler(new Euler(0, facing.turn, 0)).premultiply(neck);
      // A loaded model has bones of its own, which follow these.
      rig.sync?.(0, false);
      return () => {
        b.quaternion.copy(was);
        rig.sync?.(0, false);
      };
    },

    update(state, seconds) {
      const x = state.x / WORLD_HEX;
      const z = state.y / WORLD_HEX;

      time += seconds;
      if (seconds > 0) {
        const moved = last ? Math.hypot(x - last.x, z - last.y) : 0;
        const jumped = moved > 2;
        const speed = jumped ? 0 : moved / seconds / RUN;
        pace += (Math.min(1.5, speed) - pace) * Math.min(1, seconds * 12);
        if (pace < 0.01) pace = 0;
        // Longer steps, not only quicker ones, as it breaks into a run.
        const step = body.step + ((body.leap ?? body.step) - body.step) * running(pace);
        if (!jumped) stride += (moved / (step * spec.scale)) * Math.PI * 2;
        last = { x, y: z };
      }

      // Turn the short way round.
      if (angle === null) angle = state.angle;
      const gap = Math.atan2(Math.sin(state.angle - angle), Math.cos(state.angle - angle));
      angle += gap * Math.min(1, seconds * 12);

      if (gesture) {
        gesture.t += seconds / gesture.seconds;
        if (gesture.t >= 1 || state.down) gesture = null;
      }

      // Standing still, it may have something to do.
      const now = pace < 0.15 && !state.down && !state.guard ? (state.doing ?? null) : null;
      if (now !== doing) {
        if (doing && !state.guard) rising = GET_UP;
        doing = now;
        since = 0;
      } else since += seconds;
      rising = Math.max(0, rising - seconds);
      const needs: Busy =
        (gesture && !state.guard ? GESTURE_NEEDS[gesture.kind] : undefined) ??
        (doing ? ACTIVITIES[doing] : {});
      const drawn = needs.drawn === true && held.length > 0;
      arm(state.guard || torch === null || drawn, needs.low === true);

      const pose = body.pose({
        time,
        stride,
        pace,
        windup: state.windup
          ? {
              style:
                state.windup.skill && strike !== "shoot" && strike !== "magic" ? "cast" : strike,
              t: state.windup.t,
            }
          : null,
        gesture: gesture ? { kind: gesture.kind, style: strike, t: gesture.t } : null,
        guard: state.guard || torch === null,
        free: state.free ?? false,
        down: state.down,
        asleep: state.asleep ?? false,
        stunned: state.stunned ?? false,
        doing,
        since,
        frame,
        hold: { style: strike, both, shield },
      });

      const rate = rising > 0 ? Math.min(pose.rate, 7) : pose.rate;
      const k = fresh ? 1 : 1 - Math.exp(-rate * seconds);
      for (const [name, turn] of Object.entries(pose.turns)) {
        const b = bone(name);
        if (!b) continue;
        b.rotation.x += (turn[0] - b.rotation.x) * k;
        b.rotation.y += (turn[1] - b.rotation.y) * k;
        b.rotation.z += (turn[2] - b.rotation.z) * k;
      }
      lift += (pose.lift - lift) * k;
      forward += (pose.forward - forward) * k;
      tip += (pose.tip - tip) * k;
      const first = rig.root.children[0];
      if (first) {
        first.position.y = (rig.rest ?? body.rest) + lift;
        first.position.z = forward;
        first.rotation.x = (pose.turns[first.name]?.[0] ?? 0) * (tip > 0.05 ? 0 : 1) - tip;
      }
      root.position.set(x, 0, z);
      root.rotation.y = Math.PI / 2 - angle;
      fingers += ((needs.open ? 1 : 0) - fingers) * Math.min(1, seconds * 6);
      rig.open?.(fingers);
      rig.sync?.(seconds, state.down || (state.asleep ?? false) || needs.shut === true);
      root.updateWorldMatrix(true, false);
      inverse.copy(root.matrixWorld).invert();
      carryTorch(!state.guard && !state.free, needs.handsFree === true, fresh ? 10 : seconds);
      carryTrinket(state.guard || state.down ? undefined : needs.holds, seconds);

      if (flash) {
        flash.left -= seconds;
        tint.w = Math.max(0, flash.left / flash.seconds) * 0.75;
        if (flash.left <= 0) flash = null;
      }
      fade.value += ((state.fade ?? 1) - fade.value) * (fresh ? 1 : Math.min(1, seconds * 7));
      fresh = false;
    },

    play(kind, seconds) {
      // A blow is not cut short by the flinch of the one received meanwhile.
      if (gesture && gesture.kind === "strike" && kind === "hit" && gesture.t < 0.6) return;
      gesture = { kind, t: 0, seconds: seconds ?? GESTURE_SECONDS[kind] };
    },

    flash(color, seconds) {
      tint.set(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 0.75);
      flash = { left: seconds, seconds };
    },

    reset() {
      last = angle = doing = gesture = flash = null;
      stride = pace = since = rising = planted = 0;
      tint.w = 0;
      dropTrinket();
      fresh = true;
    },

    torch(out) {
      if (!torch?.parent) return null;
      torch.updateWorldMatrix(true, false);
      return out.set(0, 0, 0.46).applyMatrix4(torch.matrixWorld);
    },

    dispose() {
      gone = true;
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
