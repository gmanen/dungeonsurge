/**
 * Long cloth on somebody who sits, kneels or has the legs crossed. Below the
 * belt it has a joint at the hip and one at the knee, before and behind each
 * leg (`hinges` and `drops` in tools/kit/outfits.py). In front it lies on the
 * thigh and falls from the knee; behind it hangs from the belt; and what is
 * too long for that lies on the floor. While somebody stands or walks, the
 * lower part goes where it always did: with the coat above it, or the shin.
 */
import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from "three";

/** One quarter of a skirt. */
interface Quarter {
  front: boolean;
  /** Turns at the belt. */
  above: Object3D;
  drop: Object3D;
  /** From the belt's joint to the one at the knee, and from there to the hem. */
  long: Vector3;
  /** How much of a bent knee the lower part goes along with. */
  share: number;
  hem: number;
  thigh: Object3D;
  shin: Object3D;
  /** Its parts beside the knee and between the knees, which fall down there: from the joint at the knee as made. */
  falls: Array<{ bone: Object3D; from: Vector3; beside: boolean }>;
  side: number;
}

/** How far over the knee's joint the cloth lies on it, and over the floor. */
const OVER_KNEE = 0.085;
const OVER_FLOOR = 0.018;
/** A swinging coat has deeper folds. */
const OVER_FLOOR_FOLDS = 0.045;
/** Lying cloth is gathered a little. */
const GATHERED = 0.8;
const HEAPED = 0.6;
/** Beside a raised knee it hangs nearly straight down: wide cloth keeps a little of its slant. */
const ASIDE = 0.98;

/** From the elbow to the hem of a poncho. */
const REACH = 0.32;

/** How much closer together the folds of a swinging coat lie on the floor. */
const DRAWN_IN = 0.75;

const DOWN = new Vector3(0, -1, 0);

export function laps(
  scene: Object3D,
  hips: Object3D,
  limb: (name: string) => Object3D | null,
): ((low: number, floor: number, scale: number) => void) | null {
  const quarters: Quarter[] = [];
  scene.traverse((drop) => {
    const [, side, half, share] = /^(left|right)(Front|Back)Drop(\d+)$/.exec(drop.name) ?? [];
    const hem = side && drop.children.find((o) => o.name.startsWith(`${side}${half}Hem`));
    const thigh = side && limb(`${side}UpperLeg`);
    const shin = side && limb(`${side}LowerLeg`);
    if (!hem || !thigh || !shin) return;
    let above: Object3D | null = null;
    // Where several outfits share a file, the hem says which joint at the belt is its own.
    const own = /\d+$/.exec(hem.name)?.[0] ?? "\\d+";
    const name = new RegExp(`^${side}${half}Follow${own}$`);
    scene.traverse((o) => {
      if (name.test(o.name)) above = o;
    });
    if (!above) return;
    const falls = [];
    for (const [place, beside] of [
      ["Beside", true],
      ["Between", false],
    ] as const) {
      const bone = half === "Front" && drop.parent?.getObjectByName(`${side}${place}${share}`);
      if (bone) falls.push({ bone, from: bone.position.clone().sub(drop.position), beside });
    }
    quarters.push({
      falls,
      side: side === "left" ? 1 : -1,
      front: half === "Front",
      above,
      drop,
      long: drop.position.clone().sub((above as Object3D).position),
      share: Number(share) / 100,
      hem: hem.position.length(),
      thigh,
      shin,
    });
  });
  if (!quarters.length) return null;

  const turn = new Quaternion();
  const over = new Quaternion();
  const lap = new Quaternion();
  const ahead = new Vector3();
  const out = new Vector3();
  const pivot = new Vector3();
  const knee = new Vector3();
  const end = new Vector3();
  const way = new Vector3();
  const size = new Vector3();
  const place = new Matrix4();
  const back = new Matrix4();
  const probe = new Vector3();
  const under = new Vector3();
  const spot = new Vector3();
  const facing = new Quaternion();
  const one = new Vector3(1, 1, 1);

  /** Down from `from`, no steeper than it hangs, as far as the floor lets it, and along the floor for the rest of `long`. */
  function hang(from: Vector3, long: number, floor: number, steep = 1): Vector3 {
    const down = MathUtils.clamp((from.y - floor) / long, -0.2, steep);
    return way
      .copy(out)
      .multiplyScalar(Math.sqrt(1 - down * down))
      .addScaledVector(DOWN, down);
  }
  /** Moves a bone `low` of the way to a place in the world. */
  function lay(bone: Object3D, to: Vector3, turned: Quaternion, long: number, low: number): void {
    const parent = bone.parent as Object3D;
    back.copy(parent.matrixWorld).invert();
    place.compose(to, turned, parent.getWorldScale(size)).premultiply(back);
    place.decompose(spot, facing, size);
    bone.position.lerp(spot, low);
    bone.quaternion.slerp(facing, low);
    bone.scale.set(1, MathUtils.lerp(1, long, low), 1);
  }

  return (low, floor, scale) => {
    // The coat's lower part goes on from its upper one.
    for (const { above, drop, shin, long, share, falls } of quarters) {
      above.scale.copy(one);
      drop.scale.copy(one);
      drop.quaternion.copy(above.quaternion);
      if (share > 0) drop.quaternion.multiply(turn.identity().slerp(shin.quaternion, share));
      drop.position.copy(long).applyQuaternion(above.quaternion).add(above.position);
      for (const { bone, from } of falls) {
        bone.scale.copy(one);
        bone.quaternion.copy(drop.quaternion);
        bone.position.copy(from).applyQuaternion(drop.quaternion).add(drop.position);
      }
    }
    if (low <= 0) return;
    hips.getWorldQuaternion(over);
    ahead.set(0, 0, 1).applyQuaternion(over).setY(0).normalize();
    const ground = floor + OVER_FLOOR * scale;
    for (const { front, above, drop, long, hem, thigh, shin, falls, side } of quarters) {
      let short = false;
      let steep = 1;
      thigh.getWorldQuaternion(turn);
      above.updateWorldMatrix(true, false);
      pivot.setFromMatrixPosition(above.matrixWorld);
      const whole = long.length() * scale;
      // How far the thigh has come up. Cloth that ends near the knee lies over a high one only in
      // part, or its lining would show all the way up; longer cloth goes over it and still covers.
      const length = (long.length() + hem) / shin.position.length();
      const covers = MathUtils.smoothstep(length, 1.6, 1.85);
      const below = 0.8 * MathUtils.smoothstep(length, 1.2, 1.5);
      const raised = probe.copy(DOWN).applyQuaternion(turn).dot(ahead);
      const up = MathUtils.smoothstep(raised, 0.25 - 0.2 * covers, 0.7 - 0.3 * covers);
      if (!front && up > 0) under.copy(probe).setY(0).normalize();
      out.copy(ahead).multiplyScalar(front ? 1 : -1);
      // Under a raised thigh long cloth goes along below it, and closes the side. A coat that ends above
      // the knee is too short for that: pulled forward it would show its lining, so it stays behind.
      if (!front && up > 0) out.lerp(under, below * up).normalize();
      // Close to the floor it is gathered where somebody sits on it.
      const least = MathUtils.clamp((pivot.y - ground) * 1.25, whole * HEAPED, whole);
      end
        .copy(hang(pivot, least, ground, -long.y / long.length()))
        .multiplyScalar(least)
        .add(pivot);
      // Over a lowered thigh the front hangs as well.
      if (front && up > 0) {
        shin.updateWorldMatrix(true, false);
        // Before a shin that slants forward the cloth lies on it, or the shin would come through.
        const slant = Math.max(0, way.copy(DOWN).transformDirection(shin.matrixWorld).dot(ahead));
        steep = MathUtils.lerp(1, Math.sqrt(Math.max(0, 1 - slant * slant)), up);
        knee.setFromMatrixPosition(shin.matrixWorld);
        knee.y += OVER_KNEE * scale;
        // A coat that ends before the knee lies along the thigh.
        short = up > 0.5 && knee.distanceTo(pivot) > whole * 1.15;
        knee.sub(pivot).clampLength(0, whole).add(pivot);
        end.lerp(knee, up);
      }
      way.copy(end).sub(pivot);
      const reach = way.length() / whole;
      way.normalize();
      // The cloth's own slant stays: what turns is the line down it.
      spot.copy(long).normalize().applyQuaternion(over);
      turn.setFromUnitVectors(spot, way).multiply(over);
      lay(above, pivot, turn, reach, low);
      lap.copy(turn);
      if (!front && up > 0)
        out
          .copy(ahead)
          .negate()
          .lerp(under, below * up)
          .normalize();
      const upper = short ? probe.copy(end).sub(pivot).normalize() : null;
      const lies = upper ? way.copy(upper) : hang(end, hem * scale, ground, steep);
      const flat = upper ? 0 : 1 - Math.max(0, -lies.y);
      turn.setFromUnitVectors(DOWN, lies).multiply(over);
      lay(drop, end, turn, MathUtils.lerp(1, GATHERED, flat), low);
      const fallen = low * up;
      if (fallen <= 0) continue;
      for (const { bone, from, beside } of falls) {
        // It goes on from the lap's edge, wherever that lies, and straight down.
        spot.copy(from).multiplyScalar(scale).applyQuaternion(lap).add(end);
        if (beside) out.set(side, 0, 0).applyQuaternion(over).setY(0).normalize();
        else out.copy(ahead);
        const falling = hang(probe.copy(spot), hem * scale, ground, beside ? ASIDE : 1);
        turn.setFromUnitVectors(DOWN, falling).multiply(over);
        lay(bone, probe, turn, 1, fallen);
      }
    }
  };
}

/** A line of joints down a swinging coat. */
interface Line {
  joints: Object3D[];
  /** From each joint to the next, as it is made. */
  steps: Vector3[];
  /** Which way it goes on where it reaches the floor, before the body turns. */
  out: Vector3;
  /** Where it starts: on the bone it hangs from, which may be a thigh, and from the hips. */
  own: Vector3;
  belt: Vector3;
}

/**
 * The same for a coat that swings (the lines called `long...` of `chains` in
 * tools/kit/outfits.py): when somebody sits, each of its lines falls to the
 * floor and lies there, away from the body. To be called after they swung.
 */
export function trains(
  scene: Object3D,
  hips: Object3D,
): ((low: number, floor: number, scale: number) => void) | null {
  const lines: Line[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const [, name] = /(long-.*\D\d+)-0$/.exec(o.name) ?? [];
    if (!name) return;
    const joints = [o];
    const steps: Vector3[] = [];
    for (let next: Object3D | undefined = o; ;) {
      next = next.children.find((c) => c.name.includes(name));
      if (!next) break;
      joints.push(next);
      steps.push(next.position.clone());
    }
    const belt = hips.worldToLocal(o.getWorldPosition(new Vector3()));
    const out = belt.clone();
    // What hangs in front falls beside the thigh.
    out.set(out.x, 0, Math.min(out.z, 0)).normalize();
    lines.push({ joints, steps, out, own: o.position.clone(), belt });
  });
  if (!lines.length) return null;
  let laid = false;
  const over = new Quaternion();
  const parent = new Quaternion();
  const turn = new Quaternion();
  const from = new Vector3();
  const rest = new Vector3();
  const out = new Vector3();
  const way = new Vector3();
  return (low, floor, scale) => {
    if (low <= 0) {
      if (laid)
        for (const { joints, steps, own } of lines)
          joints.forEach((joint, i) => {
            joint.position.copy(i ? (steps[i - 1] as Vector3) : own);
            joint.updateMatrix();
          });
      laid = false;
      return;
    }
    laid = true;
    hips.getWorldQuaternion(over);
    const ground = floor + OVER_FLOOR_FOLDS * scale;
    for (const line of lines) {
      // It hangs from the belt, wherever the thigh went.
      const first = line.joints[0] as Object3D;
      (first.parent as Object3D).worldToLocal(hips.localToWorld(from.copy(line.belt)));
      first.position.copy(line.own).lerp(from, low);
      first.updateMatrix();
      out.copy(line.out).applyQuaternion(over).setY(0).normalize();
      line.steps.forEach((step, i) => {
        const joint = line.joints[i] as Object3D;
        joint.updateWorldMatrix(i === 0, false);
        from.setFromMatrixPosition(joint.matrixWorld);
        (joint.parent as Object3D).getWorldQuaternion(parent);
        const long = step.length() * scale;
        const down = MathUtils.clamp((from.y - ground) / long, -0.2, 0.97);
        way
          .copy(out)
          .multiplyScalar(Math.sqrt(1 - down * down))
          .addScaledVector(DOWN, down);
        rest.copy(step).normalize().applyQuaternion(over);
        turn.setFromUnitVectors(rest, way).multiply(over).premultiply(parent.invert());
        joint.quaternion.slerp(turn, low);
        // The more it lies, the more it is gathered.
        const next = line.joints[i + 1] as Object3D;
        next.position.copy(step).multiplyScalar(1 - DRAWN_IN * low * (1 - Math.max(0, down)));
        // The library works these out by hand, and only where it turns them.
        next.updateMatrix();
        joint.updateMatrix();
        joint.updateMatrixWorld(true);
      });
    }
  };
}

/**
 * Cloth over the arms (`cloth_over` in tools/kit/outfits.py): from the elbow on
 * it does not stand out with a raised arm but hangs, down to the floor at most.
 * To be called once the upper parts have been turned.
 */
export function sleeves(
  scene: Object3D,
): ((hips: Object3D, floor: number, scale: number) => void) | null {
  const parts: Array<{ above: Object3D; drop: Object3D; long: Vector3; side: number }> = [];
  scene.traverse((drop) => {
    const [, side, share] = /^(left|right)OverDrop(\d+)$/.exec(drop.name) ?? [];
    const above = drop.parent?.children.find((o) => o.name === `${side}OverFollow${share}`);
    if (!above) return;
    const long = drop.position.clone().sub(above.position);
    parts.push({ above, drop, long, side: side === "left" ? 1 : -1 });
  });
  if (!parts.length) return null;
  const parent = new Quaternion();
  const turned = new Quaternion();
  const level = new Quaternion();
  const way = new Vector3();
  const from = new Vector3();
  const out = new Vector3();
  return (hips, floor, scale) => {
    hips.getWorldQuaternion(level);
    for (const { above, drop, long, side } of parts) {
      drop.position.copy(long).applyQuaternion(above.quaternion).add(above.position);
      (drop.parent as Object3D).getWorldQuaternion(parent);
      turned.copy(parent).multiply(above.quaternion);
      way.copy(DOWN).applyQuaternion(turned);
      // Nearly down: cloth keeps a little of the arm's slant.
      way.lerp(DOWN, 0.75).normalize();
      (drop.parent as Object3D).localToWorld(from.copy(drop.position));
      const down = MathUtils.clamp((from.y - floor) / (REACH * scale), 0, 1);
      if (-way.y > down) {
        out.set(side, 0, -0.4).applyQuaternion(level).setY(0).normalize();
        way
          .copy(out)
          .multiplyScalar(Math.sqrt(1 - down * down))
          .addScaledVector(DOWN, down);
      }
      from.copy(DOWN).applyQuaternion(turned);
      drop.quaternion.setFromUnitVectors(from, way).multiply(turned).premultiply(parent.invert());
    }
  };
}
