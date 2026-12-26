import { BoxGeometry, PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { crosses, outlineOf } from "../src/scene/together.ts";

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
});
