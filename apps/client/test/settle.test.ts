import {
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import { expect, it } from "vitest";
import { dropTo, letDown, skinOf } from "../src/scene/settle.ts";

/** Somebody made of boxes, flat on the back in the air, one arm up and the head bent forward. */
function lying() {
  const root = new Group();
  const bones = new Map<string, Bone>();
  const add = (name: string, parent: string | null, x: number, y: number) => {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, 0);
    bones.set(name, bone);
    (parent ? (bones.get(parent) as Bone) : root).add(bone);
    return bone;
  };
  add("hips", null, 0, 0.9);
  add("chest", "hips", 0, 0.2);
  add("head", "chest", 0, 0.45);
  add("armL", "chest", 0.2, 0.35);
  root.updateMatrixWorld(true);
  const boxes = [
    ["hips", 0.3, 0.2, 0.2, 0.1],
    ["chest", 0.3, 0.4, 0.24, 0.2],
    ["head", 0.2, 0.25, 0.2, 0.12],
    ["armL", 0.08, 0.5, 0.08, -0.25],
  ] as const;
  for (const [name, wide, high, deep, up] of boxes) {
    const box = new BoxGeometry(wide, high, deep, 3, 6, 3).translate(0, up, 0);
    const count = box.attributes.position?.count ?? 0;
    const weights = Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0));
    box.setAttribute("skinIndex", new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
    box.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
    const mesh = new SkinnedMesh(box);
    const bone = bones.get(name) as Bone;
    mesh.position.copy(bone.getWorldPosition(new Vector3()));
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new Skeleton([bone]));
  }
  root.position.set(7, 0, -3);
  const skin = skinOf(root, bones);
  (bones.get("hips") as Bone).rotation.x = -Math.PI / 2;
  (bones.get("hips") as Bone).position.y = 0.4;
  (bones.get("head") as Bone).rotation.x = 0.25;
  (bones.get("armL") as Bone).rotation.x = -0.6;
  const lowest = (name: string) => {
    root.updateMatrixWorld(true);
    const bone = bones.get(name) as Bone;
    return Math.min(
      ...(skin.points.get(name) as Vector3[]).map((p) => bone.localToWorld(p.clone()).y),
    );
  };
  return { root, bones, skin, lowest };
}

it("knows how far something turns down to the floor", () => {
  expect(dropTo(1, 0, -0.5)).toBeCloseTo(Math.PI / 6);
  expect(dropTo(1, 0, 0)).toBeCloseTo(0);
  // It is under the floor: up again.
  expect(dropTo(1, -0.5, 0)).toBeLessThan(0);
  expect(dropTo(0.1, 0, -0.5)).toBeNull();
});

it("lets back, head and arms down onto the floor, wherever somebody lies", () => {
  const { root, bones, skin, lowest } = lying();
  expect(lowest("chest")).toBeGreaterThan(0.2);
  letDown(root, bones, skin, 1, 1, () => {});
  for (const name of ["chest", "head", "armL"]) {
    expect(lowest(name), name).toBeLessThan(0.03);
    expect(lowest(name), name).toBeGreaterThan(-0.06);
  }
});

it("leaves whoever has not come down yet as they are", () => {
  const { root, bones, skin, lowest } = lying();
  const was = lowest("chest");
  letDown(root, bones, skin, 0, 0, () => {});
  expect(lowest("chest")).toBeCloseTo(was);
});
