import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { grainHeights, lay } from "../src/scene/grain.ts";

describe("the grain of held things", () => {
  it("rises and falls, never beyond its depth, and meets itself where it repeats", () => {
    const size = 64;
    for (const [name, high] of Object.entries(grainHeights(size))) {
      let [low, top, within, across] = [1, 0, 0, 0];
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const at = (i: number, j: number): number => high[j * size + i] as number;
          low = Math.min(low, at(x, y));
          top = Math.max(top, at(x, y));
          if (x + 1 < size) within = Math.max(within, Math.abs(at(x + 1, y) - at(x, y)));
          else across = Math.max(across, Math.abs(at(0, y) - at(x, y)));
        }
      expect(low, name).toBeGreaterThanOrEqual(0);
      expect(top, name).toBeLessThanOrEqual(1);
      expect(top - low, name).toBeGreaterThan(0.1);
      expect(across, `${name}: a seam`).toBeLessThanOrEqual(within * 1.2);
    }
  });

  it("runs along a thing's length, and only where it is wanted", () => {
    const side = new Float32Array([0, 0, 0, 0, 0.1, 0, 0, 0, 0.32]);
    const made = new BufferGeometry().setAttribute("position", new BufferAttribute(side, 3));
    lay(made, "wood");
    expect(made.getAttribute("uv").getY(2)).toBeCloseTo(1);
    expect([...made.getAttribute("grain").array]).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]);
    lay(made, undefined);
    expect([...made.getAttribute("grain").array].every((v) => v === 0)).toBe(true);
  });
});
