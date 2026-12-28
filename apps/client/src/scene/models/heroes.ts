/**
 * The heads a player chooses for their own character. Head, eyes and hair are a small file each (`public/heroes`, built by
 * `tools/kit/build.py heroes`), so that a phone loads only what was chosen. Any eyes go with any head: the painted faces come
 * from the file of the eyes and are laid on the shape that the file of the head has for them.
 */
import type { VRMSpringBoneManager } from "@pixiv/three-vrm";
import { Mesh, Skeleton, SkinnedMesh, type Bone, type Object3D } from "three";
import type { KitLook } from "./kit.ts";

/** The files of a look: its head, its eyes, its hair. Null for everybody the player did not make. */
export const heroFiles = (look: KitLook): [head: string, eyes: string, hair: string] | null =>
  look.eyes && !look.who ? [`head-${look.face}`, `eyes-${look.eyes}`, `hair-${look.hair}`] : null;

export const heroUrl = (file: string): string => `./heroes/${file}.glb`;

/** A small picture of a hairstyle, a face or a pair of eyes to choose by (`scripts/choices.mjs`). */
export const choicePicture = (part: string): string => `./heroes/pictures/${part}.webp`;

/** One of those files, unpacked. */
export interface Piece {
  scene: Object3D;
  springs: VRMSpringBoneManager | null;
}

export function skinned(from: Object3D): SkinnedMesh[] {
  const parts: SkinnedMesh[] = [];
  from.traverse((o) => {
    if (o instanceof SkinnedMesh) parts.push(o);
  });
  return parts;
}

/** Hangs the surfaces of one file on the bones of another, which has bones of the same names in the same places. */
export function hang(from: Object3D, on: Object3D): void {
  for (const part of skinned(from)) {
    const bones = part.skeleton.bones.map(({ name }) => boneOf(on, name));
    const inverses = part.skeleton.boneInverses;
    part.skeleton.dispose();
    on.add(part);
    part.bind(new Skeleton(bones, inverses), part.bindMatrix);
  }
}

/** A bone that none of the body's own surfaces hang on is a plain thing to the loader; it moves all the same. */
function boneOf(on: Object3D, name: string): Bone {
  const bone = on.getObjectByName(name);
  if (!bone || bone instanceof Mesh) throw new Error(`the body has no bone "${name}"`);
  return bone as Bone;
}

/** The painted faces keep their pictures and take the shape that this head has for them. */
export function layOn(eyes: Object3D, head: Object3D): void {
  const shapes = skinned(head).filter((m) => /^(face|side)/.test(m.name));
  for (const paint of skinned(eyes)) {
    const kind = paint.name.slice(0, 4);
    const shape = shapes.find((m) => m.name.startsWith(kind));
    if (!shape) throw new Error(`the head has no place for "${paint.name}"`);
    paint.geometry.dispose();
    paint.geometry = shape.geometry;
  }
  for (const shape of shapes) shape.removeFromParent();
}

/**
 * Hangs a file that has bones and chains of its own, as hair and clothes do, on a body: they go with the body from now on. Where
 * both have a bone, it goes where this file has it: every set has its own place for the sheath at the belt.
 */
export function wearing(
  { scene, springs: own }: Piece,
  on: Object3D,
  springs: VRMSpringBoneManager | null,
): void {
  const colliders = new Set<Object3D>(own?.colliders as Iterable<unknown> as Iterable<Object3D>);
  const bones: Object3D[] = [];
  scene.traverse((o) => {
    if (o !== scene && o.name && !(o instanceof Mesh) && !colliders.has(o)) bones.push(o);
  });
  const fresh = new Set(bones.filter((bone) => !on.getObjectByName(bone.name)));
  if (springs)
    // What the chains swing against.
    for (const collider of colliders)
      if (collider.parent && !fresh.has(collider.parent))
        boneOf(on, collider.parent.name).add(collider);
  for (const bone of bones) {
    if (!fresh.has(bone)) boneOf(on, bone.name).position.copy(bone.position);
    else if (bone.parent && !fresh.has(bone.parent)) boneOf(on, bone.parent.name).add(bone);
  }
  if (own && springs) for (const joint of own.joints) springs.addJoint(joint);
  hang(scene, on);
}

/** Puts a head together on a body that has none: `on` and `springs` are the body's. */
export function assembled(
  [head, eyes, hair]: readonly [Piece, Piece, Piece],
  on: Object3D,
  springs: VRMSpringBoneManager | null,
): void {
  layOn(eyes.scene, head.scene);
  hang(head.scene, on);
  hang(eyes.scene, on);
  wearing(hair, on, springs);
}
