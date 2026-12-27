import { BoxGeometry, type BufferAttribute, type BufferGeometry, type Mesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { createShaft } from "../src/scene/lamplight.ts";
import { figureMaterials, PropBuilder, RigBuilder } from "../src/scene/rig.ts";
import { createFogField } from "../src/scene/shade.ts";

const ink = { fog: createFogField(createShaft()) };
const box = (wide = 1) => new BoxGeometry(wide, 1, 1);
const shapeOf = (thing: { children: unknown[] }) =>
  thing.children
    .map((child) => (child as Mesh).geometry)
    .find((shape) => shape?.getAttribute("hull")) as BufferGeometry;

/** Where the outline of a point goes: out from its corner, as far on every axis. */
const expectOut = (shape: BufferGeometry, points: Iterable<number>): void => {
  const hull = shape.getAttribute("hull");
  const position = shape.getAttribute("position");
  for (const i of points)
    for (const axis of ["getX", "getY", "getZ"] as const)
      expect(hull[axis](i)).toBeCloseTo(Math.sign(position[axis](i)) / Math.sqrt(3), 5);
};

describe("the outline round simple shapes", () => {
  it("is worked out when it is first drawn, not for a body that only waits", () => {
    const rig = new RigBuilder().bone("hips", null, 0, 0, 0).add("hips", box(), "#808080");
    const shape = shapeOf(rig.build(ink, "gear").root);
    const asked = vi.spyOn(shape, "getAttribute");
    const hull = shape.attributes.hull as BufferAttribute;
    expect(hull.count).toBe(36);
    expect(asked).not.toHaveBeenCalledWith("normal");
    // As three.js does when it sends the shape to the graphics chip.
    expect(hull.array).toHaveLength(36 * 3);
    expect(asked).toHaveBeenCalledWith("normal");
    expect(hull.array).toBe(hull.array);
    expectOut(shape, Array(36).keys());
  });

  it("leaves out the parts without one, and keeps the short list of a thing to itself", () => {
    const thing = new PropBuilder()
      .add(box(), "#808080")
      .add(box(0.5), "#808080", { line: false })
      .short()
      // Shares its corners with the first: together their hull would be another.
      .add(box(), "#808080")
      .add(box().translate(1, 0, 0), "#808080")
      .build(figureMaterials(ink, "gear"));
    const shape = shapeOf(thing);
    const hull = shape.getAttribute("hull");
    expect(hull.count).toBe(36 * 4);
    expectOut(shape, Array(36).keys());
    for (let i = 36; i < 72; i++)
      expect([hull.getX(i), hull.getY(i), hull.getZ(i)]).toEqual([0, 0, 0]);
  });
});
