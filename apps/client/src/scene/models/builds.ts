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
import type { VRMSpringBoneManager } from "@pixiv/three-vrm";
import { goingOf, type BodyShape } from "./bodies.ts";
import { WHOLE_SKIN } from "./kit.ts";
import { ARM, along, armOf, line, type Going } from "./space.ts";

export const KIT_BUILDS = ["broad", "stooped"] as const;
/** `slender`: the cut for the women a player makes. The clothes are laid out for a man's shoulders and arms. */
export type KitBuild = (typeof KIT_BUILDS)[number] | "slender";

/** From here up the neck shows, and here the head begins: all in metres. */
const COLLAR = 1.4;
const CHIN = 1.47;

const { smoothstep: smooth } = MathUtils;

/** By height: how much wider, how much deeper, and how far the belly stands out. */
const WIDER = line([[0.1, 0.05], [0.5, 0.12], [0.85, 0.2], [1.04, 0.3], [1.2, 0.2], [1.34, 0.17], [1.4, 0]]); // prettier-ignore
const DEEPER = line([[0.1, 0], [0.5, 0.1], [0.85, 0.12], [1.04, 0.16], [1.25, 0.12], [1.36, 0.06], [1.4, 0]]); // prettier-ignore
const BELLY = line([[0.2, 0], [0.6, 0.025], [0.86, 0.06], [1.03, 0.078], [1.17, 0.035], [1.3, 0]]); // prettier-ignore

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
const NARROWER = line([[0.9, 0], [1.0, 0.12], [1.08, 0.16], [1.22, 0.08], [1.34, 0.05], [1.39, 0]]); // prettier-ignore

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
export function rebuild(
  scene: Object3D,
  build: KitBuild | BodyShape,
  springs: VRMSpringBoneManager | null = null,
): void {
  const {
    go,
    juts,
    neck: thick = 1,
    throat: narrow = 1,
  }: Going = typeof build === "string" ? { go: GOES[build], juts: JUTS[build] } : goingOf(build);
  const [down, ahead] = juts;
  const measured = typeof build !== "string" && !!build.skin;
  let covered = false;
  scene.traverse((o) => {
    covered ||=
      measured && o instanceof SkinnedMesh && (o.material as Material).name === WHOLE_SKIN;
  });
  const whole = new Vector3(0, COLLAR, 0);
  go(whole, true);
  whole.y += down - COLLAR;
  whole.z += ahead;
  /** Skin under the clothes goes as they do; from the collar to the chin it gets to where the head is. */
  const under = new Vector3();
  const neck = (p: Vector3): void => {
    if (covered) {
      const jaw = p.y > 1.45 ? smooth(p.z, 0.03, 0.042) : 0;
      const far = p.y > 1.45 ? smooth(Math.hypot(p.x, p.z + 0.018), 0.056, 0.064) : 0;
      const slim = 0.3 * (1 - Math.max(jaw, far, smooth(p.y, 1.49, 1.51)));
      p.x *= 1 - slim;
      p.z -= (p.z + 0.018) * slim;
    }
    if (thick !== 1) {
      const more = (thick - 1) * (1 - smooth(p.y, 1.42, 1.485)) * smooth(p.y, 1.36, COLLAR);
      const slim = 1 - smooth(Math.hypot(p.x, p.z + 0.018), 0.05, 0.066);
      p.x *= 1 + more * slim;
      p.z += (p.z + 0.018) * more * slim;
    }
    under.copy(p).setY(Math.min(p.y, COLLAR));
    const from = under.y;
    go(under, !measured);
    under.setY(under.y - from + p.y);
    const k = smooth(p.y, COLLAR - 0.01, CHIN);
    p.lerpVectors(under, p.add(whole), k);
  };

  /** From the collar up, skin and cloth round the neck pass from the way of the body to that of the head. */
  const throat = (p: Vector3): void => {
    const k = smooth(p.y, COLLAR - 0.01, CHIN - 0.01) * (1 - smooth(Math.abs(p.x), 0.09, 0.14));
    if (k === 0) return go(p, false);
    under.copy(p).setY(Math.min(p.y, COLLAR));
    go(under, false);
    under.y += Math.max(0, p.y - COLLAR);
    const more = MathUtils.lerp(thick, narrow, smooth(p.y, 1.42, 1.485));
    p.x *= more;
    p.z += (p.z + 0.018) * (more - 1);
    p.lerpVectors(under, p.add(whole), k);
  };
  const push = measured ? throat : (p: Vector3) => go(p, false);

  /** Hair on the head goes with it; what hangs lower lies on the breast and the shoulders, and goes as they do. */
  const lying = new Vector3();
  const hair = (p: Vector3): void => {
    const k = typeof build === "string" ? 0 : 1 - smooth(p.y, COLLAR - 0.08, COLLAR + 0.02);
    if (k > 0) go(lying.copy(p), false);
    p.add(whole);
    if (k > 0) p.lerp(lying, k);
  };

  scene.updateMatrixWorld(true);
  const meshes: SkinnedMesh[] = [];
  const bones = new Map<Bone, Vector3>();
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh) meshes.push(o);
  });
  for (const { skeleton } of meshes)
    for (const bone of skeleton.bones) bones.set(bone, bone.getWorldPosition(new Vector3()));
  // Places nothing is drawn on, such as the ring for a sheath, stay with their parent in the old builds; settings move them too.
  if (typeof build !== "string")
    scene.getObjectByName("hips")?.traverse((o) => {
      if (o.name && (o as Bone).isBone && !bones.has(o as Bone))
        bones.set(o as Bone, o.getWorldPosition(new Vector3()));
    });

  // --- the joints: whatever hangs on the head goes as it does -------------------------
  const skull = [...bones.keys()].find((b) => b.name === "head");
  const goal = new Map<Bone, Vector3>();
  for (const [bone, at] of bones) {
    let up: Object3D | null = bone;
    while (up && up !== skull) up = up.parent;
    const to = at.clone();
    if (up) hair(to);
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

  // --- what hair and cloth swing against: as thick as the body is there now ------------
  if (typeof build !== "string" && springs) {
    const [front, back, breast] = [new Vector3(), new Vector3(), new Vector3()];
    /** Moves the middle of a ball at `at` (from its bone) and gives its new radius. */
    const ball = (at: Vector3, bone: Vector3, to: Vector3, radius: number): number => {
      at.add(bone);
      go(front.copy(at).setZ(at.z + radius), false);
      go(
        breast
          .copy(at)
          .setZ(at.z + radius)
          .setX(at.x || 0.06),
        false,
      );
      go(back.copy(at).setZ(at.z - radius), false);
      const ahead = Math.max(front.z, breast.z);
      go(at, true);
      at.setZ((ahead + back.z) / 2).sub(to);
      return (ahead - back.z) / 2;
    };
    for (const { shape, parent } of springs.colliders) {
      const from = bones.get(parent as Bone);
      const to = goal.get(parent as Bone);
      if (!from || !to || (parent as Bone).name === "head") continue;
      if (!("offset" in shape && "radius" in shape)) continue;
      const own = shape as { offset: Vector3; tail?: Vector3; radius: number };
      const { radius } = own;
      own.radius = ball(own.offset, from, to, radius);
      if (own.tail) own.radius = Math.max(own.radius, ball(own.tail, from, to, radius));
    }
  }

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
        : name.startsWith("hair")
          ? hair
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
      push(p);
      position.setXYZ(i, p.x, p.y, p.z);
      push(a.copy(near).setX(near.x + E));
      push(b.copy(near).setY(near.y + E));
      push(c.copy(near).setZ(near.z + E));
      a.sub(p);
      b.sub(p);
      c.sub(p);
      ab.crossVectors(a, b);
      bc.crossVectors(b, c);
      ca.crossVectors(c, a);
      for (const which of [normal, hull]) {
        if (!which) continue;
        n.fromBufferAttribute(which, i);
        // Rounded to whole steps, a normal may be a little longer than one: written back so, it would turn round.
        const long = which.normalized ? Math.min(1, n.length()) : n.length();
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
