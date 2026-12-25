/**
 * Whoever lies down lies on the floor: a pose knows how a body lies, not how thick this one is. So
 * points of its skin are kept for every bone, the back is let down until it touches the floor, and
 * then the shoulders, the head, the arms and the legs, each round its own joint. Nothing goes
 * through the floor either: what would is lifted onto it.
 */
import { type Matrix4, type Object3D, Quaternion, SkinnedMesh, Vector3 } from "three";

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

/**
 * How far something `along` and `up` from its joint turns down until it is `floor` high (all from
 * the joint, radians, negative: up). Null: it never gets there.
 */
export function dropTo(along: number, up: number, floor: number): number | null {
  const long = Math.hypot(along, up);
  if (Math.abs(floor) >= long) return null;
  return Math.atan2(up, along) - Math.asin(floor / long);
}

/** The figure's own bones that count here, each after the one it hangs on. */
const ORDER = [
  "hips",
  "chest",
  "head",
  ...["R", "L"].flatMap((side) =>
    ["arm", "fore", "hand", "thigh", "shin", "foot"].map((name) => name + side),
  ),
];

/** The ways in which a head or a limb is measured: the furthest points in these are all it can lie on. */
const WAYS = [-1, 0, 1].flatMap((x) =>
  [-1, 0, 1].flatMap((y) =>
    [-1, 0, 1].flatMap((z) => (x || y || z ? [new Vector3(x, y, z).normalize()] : [])),
  ),
);

/** Of all these, those that stick out furthest in some way. */
function outermost(points: readonly Vector3[]): Vector3[] {
  const found = new Set<Vector3>();
  for (const way of WAYS) {
    let [best, most]: [Vector3 | null, number] = [null, -Infinity];
    for (const p of points) {
      const out = p.dot(way);
      if (out > most) [best, most] = [p, out];
    }
    if (best) found.add(best);
  }
  return [...found];
}

/**
 * The skin of a figure, a few points for each bone, in that bone's own space. The model has to be
 * where its bones are. It takes a while: done as a figure is loaded, not as it falls.
 */
export function skinOf(root: Object3D, bones: ReadonlyMap<string, Object3D>) {
  root.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  const joints = ORDER.flatMap((name) => {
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
  // Outlines and shadows are the same skin once more.
  const seen = new Set<unknown>();
  root.traverseVisible((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { skinIndex, skinWeight, position } = o.geometry.attributes;
    if (!skinIndex || !skinWeight || !position || seen.has(position)) return;
    seen.add(position);
    // A point goes with the one bone that holds it: from the skin's space to that of the figure's bone.
    const ways = o.skeleton.bones.map((b, i) => {
      const name = b ? goesWith(b) : null;
      const own = name ? bones.get(name) : undefined;
      if (!name || !own) return null;
      const to = own.matrixWorld.clone().invert().multiply(b!.matrixWorld);
      return {
        points: all.get(name) as Vector3[],
        to: to.multiply(o.skeleton.boneInverses[i] as Matrix4).multiply(o.bindMatrix),
      };
    });
    const step = Math.max(1, Math.floor(position.count / 1500));
    for (let i = 0; i < position.count; i += step) {
      let [most, bone] = [0, 0];
      for (let c = 0; c < 4; c++) {
        const weight = skinWeight.getComponent(i, c);
        if (weight > most) [most, bone] = [weight, skinIndex.getComponent(i, c)];
      }
      const way = most > 0.6 ? ways[bone] : null;
      if (way) way.points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(way.to));
    }
  });
  const points = new Map(
    joints.map(({ name }) => {
      const found = all.get(name) as Vector3[];
      if (name !== "hips" && name !== "chest") return [name, outermost(found)] as const;
      const step = Math.max(1, found.length / POINTS);
      const some: Vector3[] = [];
      for (let i = 0; i < found.length; i += step) some.push(found[Math.floor(i)] as Vector3);
      return [name, some] as const;
    }),
  );
  return { bones: joints.map(({ b }) => b), points };
}
export type Skin = ReturnType<typeof skinOf>;

/** How a figure lies once it has come to rest: nothing has to be measured again. */
export interface Lying {
  high: number;
  turns: Array<readonly [bone: Object3D, turn: Quaternion]>;
}

/** Lays it down as it lay. */
export function layAgain(lying: Lying, bones: Skin["bones"], keep: (bone: Object3D) => void): void {
  if (bones[0]) bones[0].position.y = lying.high;
  for (const [bone, turn] of lying.turns) {
    keep(bone);
    bone.quaternion.copy(turn);
  }
}

/** What is nearer to the joint than this share of the whole, such as a wide sleeve at the elbow, holds nothing up. */
const REACH = 0.55;
const HEIGHTS: number[] = [];
const ANGLES: number[] = [];
const upwards = (a: number, b: number): number => a - b;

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
): Lying | null {
  const first = bones.get("hips");
  if (!first?.parent || k <= 0) return null;
  first.parent.updateWorldMatrix(true, false);
  // Only the figure's own bones: the model that hangs on them follows later.
  const placed = () => {
    for (const b of skin.bones) b.updateWorldMatrix(false, false);
  };
  placed();
  const size = root.getWorldScale(at).y;
  const floor = root.getWorldPosition(at).y - GIVES_IN * size;
  HEIGHTS.length = 0;
  for (const name of TRUNK) {
    const b = bones.get(name);
    for (const p of (b && skin.points.get(name)) ?? [])
      HEIGHTS.push(point.copy(p).applyMatrix4(b!.matrixWorld).y);
  }
  const low = HEIGHTS.sort(upwards)[Math.floor(HEIGHTS.length * SOFT.chest)];
  if (low === undefined) return null;
  first.position.y += ((floor - low) * k) / first.parent.getWorldScale(at).y;
  placed();
  const turns: Lying["turns"] = [];
  for (const [name, along, after] of PARTS) {
    const joint = bones.get(name);
    const share = after ? late : k;
    if (!joint?.parent || share <= 0) continue;
    at.setFromMatrixPosition(joint.matrixWorld);
    way.set(0, 0, 0);
    let count = 0;
    /** Goes through its points, from the joint. */
    const each = (what: (p: Vector3) => void) => {
      for (const n of along) {
        const b = bones.get(n);
        for (const p of (b && skin.points.get(n)) ?? [])
          what(point.copy(p).applyMatrix4(b!.matrixWorld).sub(at));
      }
    };
    each((p) => {
      way.add(p);
      count++;
    });
    way.y = 0;
    if (count === 0 || way.length() / count < 0.02 * size) continue;
    way.normalize();
    let far = 0;
    each((p) => {
      far = Math.max(far, p.dot(way));
    });
    ANGLES.length = 0;
    each((p) => {
      const out = p.dot(way);
      const angle = out < far * REACH ? null : dropTo(out, p.y, floor - at.y);
      if (angle !== null) ANGLES.push(angle);
    });
    const soft = name === "chest" ? SOFT.chest : name === "head" ? SOFT.head : 0;
    const least = ANGLES.sort(upwards)[Math.floor(ANGLES.length * soft)];
    if (least === undefined) continue;
    keep(joint);
    const most = name === "head" || name === "chest" ? STIFF : MOST;
    turn.setFromAxisAngle(
      axis.set(way.z, 0, -way.x),
      Math.max(-MOST, Math.min(most, least)) * share,
    );
    // In the world: the turn, after what it already does.
    joint.parent.getWorldQuaternion(above);
    joint.quaternion.premultiply(above).premultiply(turn).premultiply(above.invert());
    placed();
    turns.push([joint, joint.quaternion.clone()]);
  }
  return { high: first.position.y, turns };
}
