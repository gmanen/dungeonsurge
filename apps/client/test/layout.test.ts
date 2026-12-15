import { describe, expect, it } from "vitest";
import { HEX_DIRECTIONS, hex, hexesWithin } from "@dungeonsurge/core";
import {
  alongPath,
  facingAngle,
  fitHexSize,
  hexCorners,
  hexToPixel,
  pixelToHex,
} from "../src/layout.ts";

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

  it("fits a whole arena inside the box it is given", () => {
    const radius = 5;
    const size = fitHexSize(700, 560, radius, 10);
    for (const h of hexesWithin(hex(0, 0), radius)) {
      const { x, y } = hexToPixel(h, size);
      expect(Math.abs(x) + (size * Math.sqrt(3)) / 2).toBeLessThanOrEqual(350 - 10 + 1e-6);
      expect(Math.abs(y) + size).toBeLessThanOrEqual(280 - 10 + 1e-6);
    }
    expect(fitHexSize(0, 0, radius)).toBeGreaterThan(0);
  });

  it("points a facing the way its direction lies on screen", () => {
    expect(facingAngle(0)).toBeCloseTo(0); // east
    expect(facingAngle(3)).toBeCloseTo(Math.PI); // west
    expect(facingAngle(2)).toBeLessThan(0); // north-west is up: y decreases
    expect(facingAngle(5)).toBeGreaterThan(0); // south-east is down
    expect(facingAngle(6)).toBeCloseTo(facingAngle(0));
    expect(HEX_DIRECTIONS).toHaveLength(6);
  });

  it("walks a path at the same pace on every segment", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(alongPath(path, 0)).toEqual({ x: 0, y: 0 });
    expect(alongPath(path, 0.25)).toEqual({ x: 5, y: 0 });
    expect(alongPath(path, 0.5)).toEqual({ x: 10, y: 0 });
    expect(alongPath(path, 0.75)).toEqual({ x: 10, y: 5 });
    expect(alongPath(path, 1)).toEqual({ x: 10, y: 10 });
    expect(alongPath(path, 7)).toEqual({ x: 10, y: 10 });
  });
});
