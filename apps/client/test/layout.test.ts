import { describe, expect, it } from "vitest";
import { hex, hexesWithin } from "@dungeonsurge/core";
import { hexCorners, hexToPixel, pixelToHex } from "../src/layout.ts";

describe("layout", () => {
  it("puts the origin at 0,0 and neighbours one hex-width apart", () => {
    expect(hexToPixel(hex(0, 0), 10)).toEqual({ x: 0, y: 0 });
    expect(hexToPixel(hex(1, 0), 10).x).toBeCloseTo(10 * Math.sqrt(3));
  });

  it("returns six corners", () => {
    expect(hexCorners(0, 0, 10)).toHaveLength(12);
  });

  it("finds the hex under a pixel: every hex centre maps back to its hex", () => {
    for (const h of hexesWithin(hex(0, 0), 6)) {
      const { x, y } = hexToPixel(h, 28);
      expect(pixelToHex(x, y, 28)).toEqual(h);
    }
  });

  it("a click near a hex's edge still lands on that hex", () => {
    const { x, y } = hexToPixel(hex(2, -1), 30);
    // 80% of the way to the east neighbour's shared edge, and towards a corner.
    expect(pixelToHex(x + 30 * Math.sqrt(3) * 0.4, y, 30)).toEqual(hex(2, -1));
    expect(pixelToHex(x, y - 30 * 0.9, 30)).toEqual(hex(2, -1));
    expect(pixelToHex(x + 30 * Math.sqrt(3) * 0.6, y, 30)).toEqual(hex(3, -1));
  });
});
