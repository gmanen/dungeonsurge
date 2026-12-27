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

/** The way each point's outline goes. */
const waysOf = (shape: BufferGeometry): number[][] => {
  const hull = shape.getAttribute("hull");
  return Array.from({ length: hull.count }, (_, i) => [hull.getX(i), hull.getY(i), hull.getZ(i)]);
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
    // Outwards, and the same for all that share a corner: the hull stays closed.
    const position = shape.getAttribute("position");
    const corners = new Map<string, string>();
    waysOf(shape).forEach((way, i) => {
      const at = [position.getX(i), position.getY(i), position.getZ(i)];
      expect(Math.hypot(...way)).toBeCloseTo(1, 5);
      expect(way.map(Math.sign)).toEqual(at.map(Math.sign));
      expect(corners.get(at.join()) ?? way.join()).toBe(way.join());
      corners.set(at.join(), way.join());
    });
    expect(corners.size).toBe(8);
  });

  it("leaves out the parts without one, and keeps the short list of a thing to itself", () => {
    const materials = figureMaterials(ink, "gear");
    const whole = () =>
      new PropBuilder().add(box(), "#808080").add(box(0.5), "#808080", { line: false });
    // Shares its corners with the first: worked out together, they would go another way.
    const few = (thing: PropBuilder) =>
      thing.add(box(), "#808080").add(box().translate(1, 0, 0), "#808080");
    const alone = [whole(), few(new PropBuilder())].map((thing) =>
      waysOf(shapeOf(thing.build(materials))),
    );
    const both = waysOf(shapeOf(few(whole().short()).build(materials)));
    expect(both).toEqual(alone.flat());
    expect(
      both
        .slice(36, 72)
        .flat()
        .every((n) => n === 0),
    ).toBe(true);
    expect(waysOf(shapeOf(few(whole()).build(materials)))).not.toEqual(both);
  });
});
