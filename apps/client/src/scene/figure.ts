/**
 * A living figure in the scene: its rig, what it holds, and its movement from
 * one frame to the next. The screens only say where it is and what it is
 * doing; how it gets there (turning round, stepping, drawing its sword) is
 * worked out here. A character with a model file shows the body built in code
 * until its own has loaded, then changes places behind the same `Figure`.
 */
import { Group, SkinnedMesh, Vector3 } from "three";
import type { FigureSpec } from "./appearance.ts";
import { WORLD_HEX } from "./iso.ts";
import { buildRat, buildSpider } from "./models/beasts.ts";
import { buildHeld, buildTorch, HELD, type StrikeStyle } from "./models/gear.ts";
import { loadCharacter } from "./models/character.ts";
import { buildHumanoid, HIP_HEIGHT } from "./models/humanoid.ts";
import { poseHumanoid, poseRat, poseSpider, type Gesture, type Motion, type Pose } from "./pose.ts";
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
  /** Where the flame of its torch is, or null when it holds none. */
  torch(out: Vector3): Vector3 | null;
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
  /** How far one step cycle carries it. */
  step: number;
}

const PERSON: Body = {
  build: buildHumanoid,
  pose: poseHumanoid,
  rest: HIP_HEIGHT,
  height: 1.95,
  step: 1.75,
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
  let gone = false;

  /** Weapons in hand, or at the belt and on the back with a torch in hand. */
  function arm(on: boolean): void {
    if (armed === on) return;
    armed = on;
    held.forEach(({ group, hand, stow, shield: isShield }, i) => {
      const at = bone(on ? `hand${hand}` : stow);
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      if (on) group.position.y = (isShield ? 0.02 : -0.02) - (rig.grip ?? 0);
      else if (stow === "belt") {
        // Point down and back at the hip.
        group.rotation.set(2.1, 0, 0);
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
    if (torch) {
      torch.position.y = -(rig.grip ?? 0);
      if (on) torch.removeFromParent();
      else bone("handR")?.add(torch);
    }
  }

  // --- its movement ------------------------------------------------------------------
  let time = Math.random() * 10;
  let stride = 0;
  let pace = 0;
  let last: { x: number; y: number } | null = null;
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
        const on = armed;
        armed = null;
        if (on !== null) arm(on);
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

    update(state, seconds) {
      const x = state.x / WORLD_HEX;
      const z = state.y / WORLD_HEX;
      arm(state.guard || torch === null);
      if (torch) torch.visible = !state.free;

      time += seconds;
      if (seconds > 0) {
        const moved = last ? Math.hypot(x - last.x, z - last.y) : 0;
        const jumped = moved > 2;
        const speed = jumped ? 0 : moved / seconds / RUN;
        pace += (Math.min(1.2, speed) - pace) * Math.min(1, seconds * 12);
        if (pace < 0.01) pace = 0;
        if (!jumped) stride += (moved / (body.step * spec.scale)) * Math.PI * 2;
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
        hold: { style: strike, both, shield },
      });

      const k = fresh ? 1 : 1 - Math.exp(-pose.rate * seconds);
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
      rig.sync?.(seconds, state.down || (state.asleep ?? false));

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

    torch(out) {
      if (!torch?.visible || armed) return null;
      torch.updateWorldMatrix(true, false);
      return out.set(0, 0, 0.46).applyMatrix4(torch.matrixWorld);
    },

    dispose() {
      gone = true;
      root.removeFromParent();
      torch?.traverse((o) => {
        const g = (o as { geometry?: { dispose(): void } }).geometry;
        g?.dispose();
      });
      rig.dispose();
    },
  };
}
