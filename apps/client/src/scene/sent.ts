/**
 * What the graphics chip has, the page lets go. Only for a stage: when the chip is lost it is made anew
 * (`Stage.onLost`), so nothing has to be sent twice.
 */
import { BufferAttribute, BufferGeometry, Mesh } from "three";

/** Lets go of a shape's points once they are sent. Whatever reads them later needs a copy of its own. */
export function letGoOnceSent(geometry: BufferGeometry): void {
  for (const list of [geometry.index, ...Object.values(geometry.attributes)]) {
    if (!list) continue;
    const held = "data" in list ? list.data : list;
    held.onUpload(() => {
      held.array = held.array.slice(0, 0);
    });
  }
}

/** The same for something that can be pointed at: where its points are stays in the page, for `Raycaster`. */
export function keepOnlyPoints(mesh: Mesh): void {
  const { geometry } = mesh;
  const position = geometry.getAttribute("position");
  const points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  const bare = new BufferGeometry();
  bare.setAttribute("position", new BufferAttribute(points, 3));
  if (geometry.index) bare.setIndex(new BufferAttribute(geometry.index.array.slice(), 1));
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  bare.boundingSphere = geometry.boundingSphere;
  letGoOnceSent(geometry);
  const stand = new Mesh(bare, mesh.material);
  mesh.raycast = (ray, hits) => {
    const before = hits.length;
    stand.matrixWorld = mesh.matrixWorld;
    stand.raycast(ray, hits);
    for (const hit of hits.slice(before)) hit.object = mesh;
  };
}
