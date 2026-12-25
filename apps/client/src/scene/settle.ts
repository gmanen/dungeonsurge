/**
 * Whoever lies down lies on the floor: a pose knows how a body lies, not how thick this one is. So
 * points of its skin are kept for every bone, the back is let down until it touches the floor, and
 * then the shoulders, the head, the arms and the legs, each round its own joint. Nothing goes
 * through the floor either: what would is lifted onto it.
 */
import { Matrix4, type Object3D, Quaternion, SkinnedMesh, Vector3 } from "three";

/** What is let down one after the other, and the bones that go along. The legs keep their knees. */
const PARTS: ReadonlyArray<readonly [joint: string, along: readonly string[], late: boolean]> = [
  ["chest", ["chest"], false],
  ["head", ["head"], true],
  ["armR", ["armR", "foreR", "handR"], true],
  ["foreR", ["foreR", "handR"], true],
  ["armL", ["armL", "foreL", "handL"], true],
  ["foreL", ["foreL", "handL"], true],
  ["thighR", ["shinR", "footR"], false],
  ["thighL", ["shinL", "footL"], false],
];
const TRUNK = ["hips", "chest"] as const;
const BONES = [...new Set<string>([...TRUNK, ...PARTS.flatMap(([, along]) => along)])];
/** Other joints of a model whose skin goes with one of those: the neck, the fingers, the toes. */
const TAKES = /^(chest|head|hand|foot)/;
/** Bones of what is worn over them. */
const CLOTH = /hair|skirt|cape|spring|cloth|follow/i;
/** So many points for every bone, at most. */
const POINTS = 70;
/** Cloth and flesh give a little, in figure lengths. */
const GIVES_IN = 0.015;
/** How many of its points may end up lower than the floor: a pouch, a hood or a knot of hair is no back. */
const SOFT = { chest: 0.25, head: 0.03 };
/** No joint is turned further than this to reach the floor. */
const MOST = 1;
/** A neck and a back bend less. */
const STIFF = 0.3;

const at = new Vector3();
const point = new Vector3();
const way = new Vector3();
const axis = new Vector3();
const turn = new Quaternion();
const above = new Quaternion();
const inside = new Matrix4();

/**
 * How far something `along` and `up` from its joint turns down until it is `floor` high (all from
 * the joint, radians, negative: up). Null: it never gets there.
 */
export function dropTo(along: number, up: number, floor: number): number | null {
  const long = Math.hypot(along, up);
  if (Math.abs(floor) >= long) return null;
  return Math.atan2(up, along) - Math.asin(floor / long);
}

// Points are moved with `matrixWorld`, not `localToWorld`: that one works out every parent again for
// each of them, and a fall must not cost a frame.

/** The skin of a figure as it is drawn at this moment, a few points for each bone, in that bone's own space. */
export function skinOf(root: Object3D, bones: ReadonlyMap<string, Object3D>) {
  root.updateWorldMatrix(true, false);
  // Not `updateWorldMatrix`: skins take note of where they are only in this one.
  root.updateMatrixWorld(true);
  const joints = BONES.flatMap((name) => {
    const b = bones.get(name);
    return b ? [{ name, b, at: b.getWorldPosition(new Vector3()) }] : [];
  });
  const known = new Map<Object3D, string | null>();
  /** Which of them a bone of the model goes with. Hair, cloth and what hangs go with none. */
  const goesWith = (bone: Object3D): string | null => {
    let name = known.get(bone);
    if (name !== undefined) return name;
    name = null;
    if (!CLOTH.test(bone.name)) {
      bone.getWorldPosition(at);
      name = joints.find((j) => j.b === bone || j.at.distanceTo(at) < 0.012)?.name ?? null;
      const next = name || !bone.parent || bone === root ? null : goesWith(bone.parent);
      if (next && TAKES.test(next)) name = next;
    }
    known.set(bone, name);
    return name;
  };
  const all = new Map<string, Vector3[]>(joints.map(({ name }) => [name, []]));
  root.traverseVisible((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { skinIndex, skinWeight, position } = o.geometry.attributes;
    if (!skinIndex || !skinWeight || !position) return;
    const step = Math.max(1, Math.floor(position.count / 4000));
    for (let i = 0; i < position.count; i += step) {
      let [most, bone] = [0, 0];
      for (let c = 0; c < 4; c++) {
        const weight = skinWeight.getComponent(i, c);
        if (weight > most) [most, bone] = [weight, skinIndex.getComponent(i, c)];
      }
      const b = o.skeleton.bones[bone];
      const name = b && most > 0.6 ? goesWith(b) : null;
      if (name)
        all.get(name)?.push(o.getVertexPosition(i, new Vector3()).applyMatrix4(o.matrixWorld));
    }
  });
  return new Map(
    joints.map(({ name, b }) => {
      const points = all.get(name) as Vector3[];
      const step = Math.max(1, points.length / POINTS);
      const some: Vector3[] = [];
      inside.copy(b.matrixWorld).invert();
      for (let i = 0; i < points.length; i += step)
        some.push((points[Math.floor(i)] as Vector3).clone().applyMatrix4(inside));
      return [name, some] as const;
    }),
  );
}
export type Skin = ReturnType<typeof skinOf>;

/**
 * Lets a posed figure down onto the floor at the height of its `root`: the body `k` of the way, head
 * and arms `late` of it. `keep` is told of each bone before it is turned.
 */
export function letDown(
  root: Object3D,
  bones: ReadonlyMap<string, Object3D>,
  skin: Skin,
  k: number,
  late: number,
  keep: (bone: Object3D) => void,
): void {
  const first = bones.get("hips");
  if (!first || k <= 0) return;
  root.updateWorldMatrix(true, true);
  const size = root.getWorldScale(at).y;
  const floor = root.getWorldPosition(at).y - GIVES_IN * size;
  const heights = TRUNK.flatMap((name) => {
    const b = bones.get(name);
    return b ? (skin.get(name) ?? []).map((p) => point.copy(p).applyMatrix4(b.matrixWorld).y) : [];
  }).sort((a, b) => a - b);
  const low = heights[Math.floor(heights.length * SOFT.chest)];
  if (low === undefined) return;
  const parent = first.parent as Object3D;
  first.position.y += ((floor - low) * k) / parent.getWorldScale(at).y;
  first.updateWorldMatrix(false, true);
  for (const [name, along, after] of PARTS) {
    const joint = bones.get(name);
    const share = after ? late : k;
    if (!joint?.parent || share <= 0) continue;
    joint.getWorldPosition(at);
    const points = along.flatMap((n) => {
      const b = bones.get(n);
      return b ? (skin.get(n) ?? []).map((p) => p.clone().applyMatrix4(b.matrixWorld).sub(at)) : [];
    });
    way.set(0, 0, 0);
    for (const p of points) way.add(p);
    way.y = 0;
    if (points.length === 0 || way.length() / points.length < 0.02 * size) continue;
    way.normalize();
    const far = Math.max(...points.map((p) => p.dot(way)));
    const angles: number[] = [];
    for (const p of points) {
      const out = p.dot(way);
      if (out < far * 0.3) continue;
      const angle = dropTo(out, p.y, floor - at.y);
      if (angle !== null) angles.push(angle);
    }
    const soft = name === "chest" ? SOFT.chest : name === "head" ? SOFT.head : 0;
    const least = angles.sort((a, b) => a - b)[Math.floor(angles.length * soft)];
    if (least === undefined) continue;
    keep(joint);
    turn.setFromAxisAngle(
      axis.set(way.z, 0, -way.x),
      Math.max(-MOST, Math.min(name === "head" || name === "chest" ? STIFF : MOST, least)) * share,
    );
    // In the world: the turn, after what it already does.
    joint.parent.getWorldQuaternion(above);
    joint.quaternion.premultiply(above).premultiply(turn).premultiply(above.invert());
    joint.updateWorldMatrix(false, true);
  }
}
