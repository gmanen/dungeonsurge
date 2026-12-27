/**
 * Two builds besides the usual one, for the people one passes in the street: broad, and stooped with age. All wear the same
 * clothes, made for one body (`tools/kit/body.py`). Here clothes, hands and joints are pushed to where the other body has them,
 * with the arms still out, so that every pose works on them as before. A head stays the shape it is: it only goes along.
 */
import {
  MathUtils,
  Matrix4,
  SkinnedMesh,
  Vector3,
  type Bone,
  type BufferAttribute,
  type Material,
  type Object3D,
} from "three";

export const KIT_BUILDS = ["broad", "stooped"] as const;
/** `slender`: the cut for the women a player makes. The clothes are laid out for a man's shoulders and arms. */
export type KitBuild = (typeof KIT_BUILDS)[number] | "slender";

/** Where the arms lie, stretched out, and where they begin. */
const ARM = { y: 1.336, z: -0.008, from: 0.143, wrist: 0.61 };
/** From here up the neck shows, and here the head begins: all in metres. */
const COLLAR = 1.4;
const CHIN = 1.47;

const { smoothstep: smooth } = MathUtils;

/** Steps to a metre, and how high somebody reaches with the arms out. */
const FINE = 500;
const TOP = 2;
/** A line through points that rise, worked out once: it is asked for at every point of the clothes, several times. */
function line(points: ReadonlyArray<readonly [at: number, value: number]>): Float32Array {
  return Float32Array.from({ length: TOP * FINE + 1 }, (_, k) => {
    const at = k / FINE;
    const i = points.findIndex(([x]) => x > at);
    if (i === 0) return points[0]![1];
    if (i < 0) return points.at(-1)![1];
    const [[a, from], [b, to]] = [points[i - 1]!, points[i]!];
    return from + (to - from) * smooth(at, a, b);
  });
}
function along(values: Float32Array, at: number): number {
  const k = Math.min(TOP * FINE - 1, Math.max(0, at * FINE));
  const i = Math.floor(k);
  return values[i]! + (values[i + 1]! - values[i]!) * (k - i);
}

/** By height: how much wider, how much deeper, and how far the belly stands out. */
const WIDER = line([[0.1, 0.05], [0.5, 0.12], [0.85, 0.2], [1.04, 0.3], [1.2, 0.2], [1.34, 0.17], [1.4, 0]]); // prettier-ignore
const DEEPER = line([[0.1, 0], [0.5, 0.1], [0.85, 0.12], [1.04, 0.16], [1.25, 0.12], [1.36, 0.06], [1.4, 0]]); // prettier-ignore
const BELLY = line([[0.2, 0], [0.6, 0.025], [0.86, 0.06], [1.03, 0.078], [1.17, 0.035], [1.3, 0]]); // prettier-ignore

/** How much of a point is arm: 0 at the ribs, 1 from the shoulder on. */
const armOf = (x: number, y: number): number => smooth(x, 0.1, 0.17) * smooth(y, 1.08, 1.24);

/** `joint`: a bone, which the belly does not push. */
function broad(p: Vector3, joint: boolean): void {
  const x = Math.abs(p.x);
  const arm = armOf(x, p.y);
  const wide = MathUtils.lerp(along(WIDER, p.y), 0.2, arm);
  // The trunk grows by its share; what is further out goes along with its side.
  p.x += Math.sign(p.x) * wide * 0.17 * Math.tanh(x / 0.17);
  const stout = 0.26 * (1 - smooth(x, 0.2, ARM.wrist)) * arm;
  const front = smooth(p.z, -0.03, 0.1) * Math.exp(-((x / 0.19) ** 2)) * (1 - arm);
  p.z += MathUtils.lerp(along(DEEPER, p.y) * p.z, stout * (p.z - ARM.z), arm);
  if (!joint) p.z += along(BELLY, p.y) * front;
  p.y += stout * (p.y - ARM.y);
}

/** Below it the old stand as everybody does. */
const WAIST = 0.96;

function stooped(p: Vector3): void {
  const x = Math.abs(p.x);
  const arm = armOf(x, p.y);
  const up = smooth(MathUtils.lerp(p.y, ARM.y, arm), WAIST, 1.46);
  // The back is round: the chest falls in, the shoulder blades stand out.
  const round = Math.sin(Math.PI * smooth(p.y, 1.04, 1.44)) * (1 - arm);
  const drop = 0.065 * up ** 2 + 0.014 * arm;
  p.z += 0.165 * up ** 1.5 + 0.022 * arm - 0.02 * round;
  p.y -= drop;
  p.x -= p.x * 0.05 * smooth(p.y, WAIST, 1.1) * (1 - arm) + Math.sign(p.x) * 0.012 * arm;
}

/** By height: how much narrower. The belt gathers the cloth, and below it the skirt falls as wide as before. */
const NARROWER = line([[0.9, 0], [1.0, 0.09], [1.08, 0.12], [1.22, 0.07], [1.34, 0.05], [1.39, 0]]); // prettier-ignore

function slender(p: Vector3): void {
  const x = Math.abs(p.x);
  const arm = armOf(x, p.y);
  const less = along(NARROWER, p.y) * (1 - arm);
  const inwards = 0.012 * smooth(x, 0.07, 0.15) * smooth(p.y, 1.16, 1.28);
  p.x -= p.x * less + Math.sign(p.x) * inwards;
  p.z -= p.z * less * 0.5;
  // Sleeves lose their fullness, most of all above the elbow; hands stay as they are.
  const thin = 0.24 * arm * (1 - smooth(x, 0.36, 0.58));
  p.y -= thin * (p.y - ARM.y);
  p.z -= thin * (p.z - ARM.z);
}

/** Where a point of the body goes. */
const GOES: Readonly<Record<KitBuild, (p: Vector3, joint: boolean) => void>> = {
  broad,
  stooped,
  slender,
};
/** How much further the head goes than the collar does: that of the old is carried before the chest. */
const JUTS: Readonly<Record<KitBuild, readonly [down: number, ahead: number]>> = {
  broad: [0, 0],
  stooped: [-0.018, 0.036],
  slender: [0, 0],
};

/** Whether this is of the head, whose shape stays: skin, face, ears and hair. */
const isHead = (name: string): boolean => !name.startsWith("outfit:");

/** Gives somebody put together from the shared file another build: before anything is drawn or measured. */
export function rebuild(scene: Object3D, build: KitBuild): void {
  const go = GOES[build];
  const [down, ahead] = JUTS[build];
  const whole = new Vector3(0, COLLAR, 0);
  go(whole, true);
  whole.y += down - COLLAR;
  whole.z += ahead;
  /** Skin under the clothes goes as they do; from the collar to the chin it gets to where the head is. */
  const under = new Vector3();
  const neck = (p: Vector3): void => {
    under.copy(p).setY(Math.min(p.y, COLLAR));
    const from = under.y;
    go(under, true);
    under.setY(under.y - from + p.y);
    const k = smooth(p.y, COLLAR - 0.01, CHIN);
    p.lerpVectors(under, p.add(whole), k);
  };

  scene.updateMatrixWorld(true);
  const meshes: SkinnedMesh[] = [];
  const bones = new Map<Bone, Vector3>();
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh) meshes.push(o);
  });
  for (const { skeleton } of meshes)
    for (const bone of skeleton.bones) bones.set(bone, bone.getWorldPosition(new Vector3()));

  // --- the joints: whatever hangs on the head goes as it does -------------------------
  const skull = [...bones.keys()].find((b) => b.name === "head");
  const goal = new Map<Bone, Vector3>();
  for (const [bone, at] of bones) {
    let up: Object3D | null = bone;
    while (up && up !== skull) up = up.parent;
    const to = at.clone();
    if (up) to.add(whole);
    else if (bone.name === "neck") neck(to);
    else go(to, true);
    goal.set(bone, to);
  }
  const moved = new Set<object>();
  for (const { skeleton } of meshes) {
    if (moved.has(skeleton)) continue;
    moved.add(skeleton);
    // Several may share their matrices.
    skeleton.boneInverses = skeleton.bones.map((bone, i) => {
      const by = bones.get(bone)!.clone().sub(goal.get(bone)!);
      return skeleton.boneInverses[i]!.clone().multiply(new Matrix4().makeTranslation(by));
    });
  }
  // No joint of the shared body is turned: where it is from its parent is all there is to say.
  for (const [bone, to] of goal) {
    const parent = goal.get(bone.parent as Bone);
    if (parent) bone.position.copy(to).sub(parent);
    else bone.position.add(to).sub(bones.get(bone)!);
  }
  scene.updateMatrixWorld(true);

  // --- the surfaces -------------------------------------------------------------------
  const p = new Vector3();
  const [a, b, c, n, near] = [
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
  ];
  const [ab, bc, ca] = [new Vector3(), new Vector3(), new Vector3()];
  const E = 0.002;
  for (const mesh of meshes) {
    const { name } = mesh.material as Material;
    const of = isHead(name)
      ? name.startsWith("body")
        ? neck
        : (p: Vector3) => p.add(whole)
      : null;
    const {
      position,
      normal,
      _hull: hull,
    } = mesh.geometry.attributes as Record<string, BufferAttribute>;
    if (!position || moved.has(position)) continue;
    moved.add(position);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      if (of) {
        of(p);
        position.setXYZ(i, p.x, p.y, p.z);
        continue;
      }
      if (build === "stooped" && p.y < WAIST && Math.abs(p.x) < 0.3) continue;
      // Where the points beside it go says how the surface turns.
      near.copy(p);
      go(p, false);
      position.setXYZ(i, p.x, p.y, p.z);
      go(a.copy(near).setX(near.x + E), false);
      go(b.copy(near).setY(near.y + E), false);
      go(c.copy(near).setZ(near.z + E), false);
      a.sub(p);
      b.sub(p);
      c.sub(p);
      ab.crossVectors(a, b);
      bc.crossVectors(b, c);
      ca.crossVectors(c, a);
      for (const which of [normal, hull]) {
        if (!which) continue;
        n.fromBufferAttribute(which, i);
        const long = n.length();
        const [x, y, z] = [n.x, n.y, n.z];
        n.set(0, 0, 0).addScaledVector(bc, x).addScaledVector(ca, y).addScaledVector(ab, z);
        n.setLength(long);
        which.setXYZ(i, n.x, n.y, n.z);
      }
    }
    mesh.geometry.boundingBox = mesh.geometry.boundingSphere = null;
    // Across a bent back the long triangles for the distance would cut below the shirt: those few are drawn whole.
    if (build === "stooped" && !of) delete mesh.geometry.userData.far;
  }
}
