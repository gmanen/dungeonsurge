import { expect, test } from "vitest";
import { lumpsOf, STEPS, stepOf } from "../src/scene/spells.ts";

const everywhere = () => true;

test("a long spell gathers in even steps, the last of them before it hits", () => {
  expect([0, 0.24, 0.25, 0.5, 0.75, 0.99, 1].map(stepOf)).toEqual([
    1,
    1,
    2,
    3,
    STEPS,
    STEPS,
    STEPS,
  ]);
});

test("the largest fire comes down at the moment of the hit, the others right after it", () => {
  for (let i = 0; i < 40; i++) {
    const at = [i * 1.7, i * -0.9] as const;
    const [first, ...others] = lumpsOf(at, [at[0] + 9, at[1]], 5.5, everywhere);
    expect(first).toEqual({ at, late: 0, size: 1 });
    expect(others.length).toBeGreaterThanOrEqual(5);
    expect(others.length).toBeLessThanOrEqual(7);
    for (const lump of others) {
      expect(lump.late).toBeGreaterThan(0);
      expect(lump.late).toBeLessThan(0.15);
      expect(lump.size).toBeLessThan(0.75);
      expect(Math.hypot(lump.at[0] - at[0], lump.at[1] - at[1])).toBeLessThan(5.5);
    }
  }
});

test("no fire lands in a wall, and the one in the middle always lands", () => {
  const left = ([x]: readonly [number, number]) => x < 0;
  const lumps = lumpsOf([0, 0], [9, 0], 5.5, left);
  expect(lumps[0]!.at).toEqual([0, 0]);
  for (const lump of lumps.slice(1)) expect(lump.at[0]).toBeLessThan(0);
});
