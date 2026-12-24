import { expect, test } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { joinStill } from "../src/scene/still.ts";

test("things that lie still are drawn as one, where they were, until they are taken apart", () => {
  const root = new Group();
  root.position.set(5, 0, -2);
  root.rotation.y = 1;
  const hand = new Group();
  hand.position.set(1, 2, 3);
  root.add(hand);
  const paint = new MeshBasicMaterial();
  const make = (x: number, material = paint) => {
    const mesh = new Mesh(new BoxGeometry(), material);
    mesh.position.x = x;
    hand.add(mesh);
    return mesh;
  };
  const alike = [make(0), make(4)];
  const other = make(8, new MeshBasicMaterial());
  const undo = joinStill(root);
  expect(alike.map((m) => m.visible)).toEqual([false, false]);
  expect(other.visible).toBe(true);
  const joined = root.children.find((c): c is Mesh => c instanceof Mesh)!;
  joined.geometry.computeBoundingBox();
  const middle = joined.geometry.boundingBox!.getCenter(new Vector3());
  expect(middle.distanceTo(new Vector3(3, 2, 3))).toBeLessThan(1e-5);
  undo();
  expect(root.children).toEqual([hand]);
  expect(alike.map((m) => m.visible)).toEqual([true, true]);
});
