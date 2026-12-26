import { CylinderGeometry, PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { looseness } from "../src/scene/breeze.ts";

describe("cloth in the wind", () => {
  it("hangs from its upper edge, and swings the most at its foot", () => {
    const cloth = new PlaneGeometry(2, 1, 2, 4);
    const loose = looseness(cloth);
    const y = cloth.getAttribute("position");
    loose.forEach((k, i) => {
      if (y.getY(i) === 0.5) expect(k).toBe(0);
      if (y.getY(i) === -0.5) expect(k).toBeCloseTo(1);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1);
    });
  });
  it("stays where it lies", () => {
    const lying = new PlaneGeometry(2, 2, 2, 2).rotateX(-Math.PI / 2);
    expect(Math.max(...looseness(lying))).toBe(0);
  });
  it("stays when it is rolled up", () => {
    expect(Math.max(...looseness(new CylinderGeometry(0.2, 0.2, 1, 12)))).toBe(0);
  });
});
