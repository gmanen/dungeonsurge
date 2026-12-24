/** Draws what a dead monster still holds as one thing: nothing of it moves any more. */
import { Matrix4, Mesh, SkinnedMesh, type BufferGeometry, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Joins the unbending things in a figure that share a material into one mesh
 * each, where they are now. What comes back takes them apart again.
 */
export function joinStill(root: Object3D): () => void {
  root.updateWorldMatrix(true, true);
  const inward = new Matrix4().copy(root.matrixWorld).invert();
  const alike = new Map<string, Mesh[]>();
  root.traverseVisible((o) => {
    if (!(o instanceof Mesh) || o instanceof SkinnedMesh || Array.isArray(o.material)) return;
    if (o.children.some((c) => c.visible)) return;
    const { material, castShadow, renderOrder, layers } = o as Mesh & { material: { id: number } };
    const key = [material.id, castShadow, renderOrder, layers.mask].join();
    alike.set(key, [...(alike.get(key) ?? []), o]);
  });
  const joined: Mesh[] = [];
  const hidden: Mesh[] = [];
  for (const meshes of alike.values()) {
    if (meshes.length < 2) continue;
    const parts: BufferGeometry[] = meshes.map((m) =>
      m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inward, m.matrixWorld)),
    );
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    // Parts unlike each other stay as they are.
    if (!geometry) continue;
    const first = meshes[0]!;
    const mesh = new Mesh(geometry, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.layers.mask = first.layers.mask;
    for (const m of meshes) m.visible = false;
    hidden.push(...meshes);
    joined.push(mesh);
    root.add(mesh);
    mesh.updateMatrixWorld(true);
  }
  return () => {
    for (const mesh of joined) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    for (const mesh of hidden) mesh.visible = true;
  };
}
