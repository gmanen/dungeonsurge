/** Leaves out what nobody would see: figures out of the sight of a camera or of a lamp's shadows. */
import { Box3, SkinnedMesh, Vector3, type Bone, type Object3D } from "three";

/** How far skin, hair and cloth reach beyond the bones that carry them, for a figure of size 1. */
const FLESH = 0.45;

/**
 * three.js cannot tell where a body bent by its bones is, so it would be drawn
 * for every camera, and six times over for every lamp that throws shadows.
 * Here the bones say where it is, looked up once a frame.
 */
export function boundByBones(root: Object3D, scale: number, frame: () => number): void {
  const skins: SkinnedMesh[] = [];
  const bones = new Set<Bone>();
  root.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    skins.push(o);
    for (const b of o.skeleton.bones) bones.add(b);
  });
  const box = new Box3();
  const at = new Vector3();
  let known = -1;
  const bounds = (): Box3 => {
    if (known === frame()) return box;
    known = frame();
    box.makeEmpty();
    for (const b of bones) box.expandByPoint(at.setFromMatrixPosition(b.matrixWorld));
    return box.expandByScalar(FLESH * scale);
  };
  for (const skin of skins) {
    skin.intersectsFrustum = (frustum) => frustum.intersectsBox(bounds());
    skin.frustumCulled = true;
  }
}
