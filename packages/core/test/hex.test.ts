import { describe, expect, it } from "vitest";
import {
  hex,
  hexDistance,
  hexEquals,
  hexKey,
  hexLine,
  hexNeighbors,
  hexRing,
  hexesWithin,
} from "../src/hex.ts";

const origin = hex(0, 0);

describe("hex grid", () => {
  it("has six neighbours, all at distance 1", () => {
    const n = hexNeighbors(origin);
    expect(n).toHaveLength(6);
    for (const h of n) expect(hexDistance(origin, h)).toBe(1);
  });

  it("measures distance symmetrically", () => {
    expect(hexDistance(hex(0, 0), hex(3, -1))).toBe(3);
    expect(hexDistance(hex(3, -1), hex(0, 0))).toBe(3);
    expect(hexDistance(hex(-2, 2), hex(2, -2))).toBe(4);
  });

  it("builds rings of 6k hexes at distance k", () => {
    for (const k of [1, 2, 3]) {
      const ring = hexRing(origin, k);
      expect(ring).toHaveLength(6 * k);
      expect(new Set(ring.map(hexKey)).size).toBe(6 * k);
      for (const h of ring) expect(hexDistance(origin, h)).toBe(k);
    }
  });

  it("fills a hexagon of 1 + 3k(k+1) hexes", () => {
    expect(hexesWithin(origin, 2)).toHaveLength(19);
  });

  it("draws lines with distance + 1 contiguous hexes", () => {
    const a = hex(-2, 1);
    const b = hex(3, -2);
    const line = hexLine(a, b);
    expect(line).toHaveLength(hexDistance(a, b) + 1);
    expect(hexEquals(line[0]!, a)).toBe(true);
    expect(hexEquals(line.at(-1)!, b)).toBe(true);
    for (let i = 1; i < line.length; i++) expect(hexDistance(line[i - 1]!, line[i]!)).toBe(1);
  });
});
