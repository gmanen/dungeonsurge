import { describe, expect, it } from "vitest";
import { createFall, FALL } from "../src/run/fall.ts";

describe("the player's character falls", () => {
  it("is seen first, then it grows dark, and it takes two seconds", () => {
    const fall = createFall();
    fall.pass(0.6);
    expect(fall.dark).toBe(0);
    expect(fall.close).toBeGreaterThan(0);
    fall.pass(0.7);
    expect(fall.dark).toBeGreaterThan(0);
    expect(fall.dark).toBeLessThan(1);
    fall.pass(0.6);
    expect(fall.dark).toBe(1);
    expect(fall.over).toBe(false);
    fall.pass(FALL - 1.9 + 0.01);
    expect(fall.over).toBe(true);
  });

  it("can be skipped, but not by the blow somebody was about to strike", () => {
    const fall = createFall();
    fall.pass(0.3);
    fall.skip();
    expect(fall.over).toBe(false);
    fall.pass(0.4);
    fall.skip();
    expect(fall.over).toBe(true);
  });
});
