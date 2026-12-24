import { expect, test } from "vitest";
import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
} from "three";
import { Soup } from "../src/scene/masonry.ts";
import { Standing } from "../src/scene/standing.ts";

const paint = new MeshBasicMaterial();
const box = (x: number, z: number): Mesh => {
  const mesh = new Mesh(new BoxGeometry(), paint);
  mesh.position.set(x, 0, z);
  return mesh;
};
/** Straight from above, 10 wide and 6 high. */
const above = (x = 0): OrthographicCamera => {
  const camera = new OrthographicCamera(-5, 5, 3, -3, 0.1, 90);
  camera.position.set(x, 40, 0);
  camera.lookAt(x, 0, 0);
  camera.updateMatrixWorld();
  return camera;
};

test("what stands still is only drawn near the view", () => {
  const place = new Standing();
  const [middle, edge, aside, below] = [box(0, 0), box(5.6, 0), box(9, 0), box(0, 6)];
  place.add(middle, edge, aside, below);
  const seen = () => [middle, edge, aside, below].map((m) => m.visible);
  place.showNear(above(), 0.5, []);
  expect(seen()).toEqual([true, true, false, false]);
  place.showNear(above(), 4, []);
  expect(seen()).toEqual([true, true, true, true]);
  place.showNear(above(9), 0.5, []);
  expect(seen()).toEqual([false, true, true, false]);
  // A lamp's shadows need what stands round it.
  place.showNear(above(9), 0.5, [{ x: 0, z: 7, radius: 1 }]);
  expect(seen()).toEqual([false, true, true, true]);
  place.showAll();
  expect(seen()).toEqual([true, true, true, true]);
});

test("what is put there later, many at once or never left out, is found too", () => {
  const place = new Standing();
  place.showNear(above(), 0, []);
  const many = new InstancedMesh(new BoxGeometry(), paint, 2);
  many.setMatrixAt(0, new Matrix4().makeTranslation(20, 0, 0));
  many.setMatrixAt(1, new Matrix4().makeTranslation(24, 0, 0));
  const always = box(50, 0);
  always.frustumCulled = false;
  place.add(many, always);
  place.updateMatrixWorld();
  expect(always.matrixWorld.elements[12]).toBe(50);
  place.showNear(above(), 0, []);
  expect([many.visible, always.visible]).toEqual([false, true]);
  place.showNear(above(22), 0, []);
  expect(many.visible).toBe(true);
});

test("triangles share only the corners that are the same in everything", () => {
  const soup = new Soup();
  const [red, blue] = [new Color(1, 0, 0), new Color(0, 0, 1)];
  const up = [0, 1, 0];
  const corners: Array<[number, number, Color]> = [
    [0, 0, red],
    [1, 0, red],
    [1, 1, red],
    // The second triangle: two corners of the first, and a new one.
    [0, 0, red],
    [1, 1, red],
    [0, 1, red],
    // The third lies on the first in another colour.
    [0, 0, blue],
    [1, 0, blue],
    [1, 1, red],
  ];
  for (const [x, z, color] of corners) soup.vertex(x, 0, z, up, x, z, color);
  const made = soup.build();
  const position = made.getAttribute("position");
  const color = made.getAttribute("color");
  expect(position.count).toBe(6);
  const drawn = [...made.index!.array].map((i) => [
    position.getX(i),
    position.getZ(i),
    color.getX(i) ? red : blue,
  ]);
  expect(drawn).toEqual(corners);
});
