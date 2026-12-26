/**
 * The heads a player chooses for their own character. Head, eyes and hair are a small file each (`public/heroes`, built by
 * `tools/kit/build.py heroes`), so that a phone loads only what was chosen. Any eyes go with any head: the painted faces come
 * from the file of the eyes and are laid on the shape that the file of the head has for them.
 */
import type { VRMSpringBoneManager } from "@pixiv/three-vrm";
import { Bone, Skeleton, SkinnedMesh, type Object3D } from "three";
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

function boneOf(on: Object3D, name: string): Bone {
  const bone = on.getObjectByName(name);
  if (!(bone instanceof Bone)) throw new Error(`the body has no bone "${name}"`);
  return bone;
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

/** Puts a head together on a body that has none: `on` and `springs` are the body's. */
export function assembled(
  [head, eyes, hair]: readonly [Piece, Piece, Piece],
  on: Object3D,
  springs: VRMSpringBoneManager | null,
): void {
  layOn(eyes.scene, head.scene);
  hang(head.scene, on);
  hang(eyes.scene, on);
  if (hair.springs && springs) {
    // What the hair swings against goes with the body from now on.
    for (const collider of hair.springs.colliders)
      if (collider.parent) boneOf(on, collider.parent.name).add(collider as unknown as Object3D);
    const own: Bone[] = [];
    hair.scene.traverse((o) => {
      if (o instanceof Bone && !on.getObjectByName(o.name)) own.push(o);
    });
    for (const bone of own)
      if (bone.parent && !own.includes(bone.parent as Bone)) boneOf(on, bone.parent.name).add(bone);
    for (const joint of hair.springs.joints) springs.addJoint(joint);
  }
  hang(hair.scene, on);
}
