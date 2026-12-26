/**
 * Somebody who only stands there, for a town full of people. A figure is worked
 * out bone by bone and sent to the graphics chip each frame; this one is worked
 * out once, as it stands, and drawn from its short list of triangles.
 */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from "three";

export interface Bystander {
  /** Breathes: a slight sway and swell. */
  breathe(time: number): void;
  dispose(): void;
}

/** Of a figure's layers these are for faces seen close: the shadow of the hair, and brows seen through it. */
const CLOSE_ONLY: ReadonlySet<number> = new Set([1, 2]);

/** Everybody fits in here, from the feet up. */
const ROOM = new Sphere(new Vector3(0, 1, 0), 1.5);

/** The bones as they are now, seen from the figure (`inward`), for good. */
function fixed({ skeleton, bindMatrix }: SkinnedMesh, inward: Matrix4): Skeleton {
  const { bones, boneInverses } = skeleton;
  const still = new Skeleton(
    bones,
    boneInverses.map((m) => m.clone()),
  );
  still.computeBoneTexture();
  // A detached skin takes `bindMatrix` off again at the end.
  const before = new Matrix4().multiplyMatrices(bindMatrix, inward);
  const at = new Matrix4();
  bones.forEach((bone, i) => {
    at.multiplyMatrices(bone.matrixWorld, boneInverses[i] as Matrix4).premultiply(before);
    at.toArray(still.boneMatrices as Float32Array, i * 16);
  });
  still.boneTexture!.needsUpdate = true;
  still.update = () => {};
  return still;
}

/** A dagger, a book: the shadow of who holds it hides its own. */
const SMALL = 0.35;
function small({ geometry, scale }: Mesh): boolean {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry.boundingSphere!.radius * scale.x < SMALL;
}

/**
 * Puts a still copy where a figure stands now, made of the figure's own points
 * and paint. The figure itself rests until the copy is disposed of: it is not
 * to be shown meanwhile.
 */
export function standStill(root: Object3D): Bystander {
  if (!root.visible) throw new Error("somebody who is not shown cannot stand still");
  root.updateWorldMatrix(true, true);
  const inward = new Matrix4().copy(root.matrixWorld).invert();
  const group = new Group();
  // First the way it faces, then the sway: in another order, who faces away would be put upside down.
  group.rotation.order = "YXZ";
  root.matrixWorld.decompose(group.position, group.quaternion, group.scale);
  const skeletons = new Map<Skeleton, Skeleton>();
  const made: BufferGeometry[] = [];
  root.traverseVisible((o) => {
    if (!(o instanceof Mesh) || CLOSE_ONLY.has(o.renderOrder)) return;
    let copy: Mesh;
    if (o instanceof SkinnedMesh) {
      const from = o.geometry as BufferGeometry;
      const geometry = new BufferGeometry();
      Object.assign(geometry.attributes, from.attributes);
      const { far } = from.userData;
      geometry.setIndex(far instanceof BufferAttribute ? far : from.index);
      geometry.boundingSphere = ROOM;
      made.push(geometry);
      const bones = skeletons.get(o.skeleton) ?? fixed(o, inward);
      skeletons.set(o.skeleton, bones);
      const skin = new SkinnedMesh(geometry, o.material);
      skin.bindMode = "detached";
      skin.bind(bones, o.bindMatrix);
      skin.boundingSphere = ROOM;
      copy = skin;
    } else {
      copy = new Mesh(o.geometry, o.material);
      copy.applyMatrix4(new Matrix4().multiplyMatrices(inward, o.matrixWorld));
    }
    copy.onBeforeRender = o.onBeforeRender;
    copy.renderOrder = o.renderOrder;
    copy.castShadow = o.castShadow && (copy instanceof SkinnedMesh || !small(copy));
    copy.receiveShadow = o.receiveShadow;
    copy.layers.mask = o.layers.mask;
    group.add(copy);
  });
  // The outline is all of somebody in one: it throws the shadow for every surface.
  const outline = group.children.find((o) => (o as Mesh).geometry.hasAttribute("ink"));
  if (outline instanceof SkinnedMesh) {
    for (const o of group.children) if (o instanceof SkinnedMesh) o.castShadow = o === outline;
    (outline.material as Material).shadowSide = BackSide;
  }
  root.parent?.add(group);
  root.updateMatrixWorld = () => {};
  const { y: tall } = group.scale;
  const phase = Math.random() * 6;
  return {
    breathe(time) {
      const t = time * 1.6 + phase;
      group.scale.y = tall * (1 + 0.005 * Math.sin(t));
      group.rotation.z = 0.007 * Math.sin(t * 0.37);
    },
    dispose() {
      group.removeFromParent();
      for (const geometry of made) geometry.dispose();
      for (const bones of skeletons.values()) bones.dispose();
      root.updateMatrixWorld = Object3D.prototype.updateMatrixWorld;
    },
  };
}
