import { describe, expect, it } from "vitest";
import { loadContent } from "@dungeonsurge/content";
import { createRng, generateDungeon, hexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex } from "../src/layout.ts";
import { openings } from "../src/scene/stonework.ts";
import { tracks } from "../src/scene/paths.ts";

describe("worn paths", () => {
  it("run over the floor of a room from each of its openings to another", () => {
    const content = loadContent();
    let crossed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = generateDungeon(content, "upper-warrens", createRng(seed));
      const rooms = Object.values(map.rooms);
      const floor = new Set(map.floor);
      const { gates } = openings(floor, rooms);
      const report: string[] = [];
      for (const { template, hexes } of rooms) {
        const found = tracks(hexes, gates);
        report.push(`${template}:${found.length}`);
        if (found.length > 0) crossed++;
        for (const [ax, az, bx, bz] of found)
          for (const k of [0, 0.5, 1])
            expect(floor.has(hexKey(pixelToHex(ax + (bx - ax) * k, az + (bz - az) * k, 1)))).toBe(
              true,
            );
      }
      if (process.env["SHOW"]) console.log(seed, gates.length, report.join(" "));
    }
    // Most rooms lie on the way to another.
    expect(crossed).toBeGreaterThan(12 * 4);
  });

  it("a room with one opening has none, and one line joins two", () => {
    const row = [0, 1, 2, 3, 4, 5].map((q) => hexKey({ q, r: 0 }));
    const [a, b] = [hexToPixel({ q: 0, r: 0 }, 1), hexToPixel({ q: 5, r: 0 }, 1)];
    expect(tracks(row, [a])).toEqual([]);
    const line = tracks(row, [a, b]);
    expect(line[0]!.slice(0, 2)).toEqual([a.x, a.y]);
    expect(line.at(-1)!.slice(2)).toEqual([b.x, b.y]);
    // It goes round what stands in its way, and through it where there is no other.
    const wide = [...row, ...[0, 1, 2, 3, 4, 5].map((q) => hexKey({ q, r: 1 }))];
    const at = hexToPixel({ q: 3, r: 0 }, 1);
    const near = (of: typeof line) =>
      Math.min(...of.map(([x, z]) => Math.hypot(x - at.x, z - at.y)));
    const stands = new Set([hexKey({ q: 3, r: 0 })]);
    expect(near(tracks(row, [a, b], stands))).toBeLessThan(0.5);
    expect(near(tracks(wide, [a, b], stands))).toBeGreaterThan(0.6);
    line.slice(1).forEach((step, i) => expect(step.slice(0, 2)).toEqual(line[i]!.slice(2)));
  });
});
