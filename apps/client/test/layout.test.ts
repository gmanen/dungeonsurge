import { describe, expect, it } from "vitest";
import { hex } from "@dungeonsurge/core";
import { hexCorners, hexToPixel } from "../src/layout.ts";

describe("layout", () => {
  it("puts the origin at 0,0 and neighbours one hex-width apart", () => {
    expect(hexToPixel(hex(0, 0), 10)).toEqual({ x: 0, y: 0 });
    expect(hexToPixel(hex(1, 0), 10).x).toBeCloseTo(10 * Math.sqrt(3));
  });

  it("returns six corners", () => {
    expect(hexCorners(0, 0, 10)).toHaveLength(12);
  });
});
