import {
  BatchedMesh,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { crosses, outlineOf, Together } from "../src/scene/together.ts";

describe("the town drawn together", () => {
  it("throws the shadow of all paints of a thing as one", () => {
    const box = new BoxGeometry(1, 1, 1);
    const lid = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
    const outline = outlineOf([box, lid]);
    expect(outline.getAttribute("position").count).toBe(24 + 4);
    expect(outline.index!.count).toBe(36 + 6);
    // The lid's corners come after the box's.
    expect([...outline.index!.array].slice(36).every((corner) => corner >= 24)).toBe(true);
  });
  it("draws a shadow that falls into the picture from outside, and none that falls away from it", () => {
    expect(crosses([-8, 0], [6, 0], 5, 5)).toBe(true);
    expect(crosses([-8, 0], [-6, 0], 5, 5)).toBe(false);
    expect(crosses([-8, 0], [2, 0], 5, 5)).toBe(false);
    // Past a corner, though it is left and right, and above and below, on its way.
    expect(crosses([-12, 0], [12, 12], 5, 5)).toBe(false);
    expect(crosses([0, 0], [0, 0], 5, 5)).toBe(true);
    // Right across, with both ends outside.
    expect(crosses([-8, 1], [16, 0], 5, 5)).toBe(true);
  });
  it("knows the ball round all of it as three.js would find it, without looking at every point", () => {
    const paint = new MeshBasicMaterial();
    const things = [0, 1, 2].map((i) => {
      const thing = new Group();
      const mesh = new Mesh(new BoxGeometry(1 + i, 2, 3), paint);
      mesh.castShadow = true;
      thing.add(mesh);
      thing.position.set(i * 7, i, -i * 3);
      thing.rotation.y = i;
      return thing;
    });
    const up = new Vector3(0, 1, 0);
    const batches = new Together(things, 0.6, up, up).children as BatchedMesh[];
    expect(batches).toHaveLength(2);
    for (const batch of batches) {
      const known = batch.boundingSphere!.clone();
      batch.computeBoundingSphere();
      expect(known.center.distanceTo(batch.boundingSphere!.center)).toBeLessThan(1e-4);
      expect(known.radius).toBeCloseTo(batch.boundingSphere!.radius, 4);
    }
  });
});
