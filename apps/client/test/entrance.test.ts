import { describe, expect, it } from "vitest";
import { createEntrance } from "../src/fight/entrance.ts";

const STEP = 1 / 60;

/** Plays it frame by frame; `at` is called after each. */
function play(at: (t: number, entrance: ReturnType<typeof createEntrance>) => void = () => {}) {
  const entrance = createEntrance();
  let t = 0;
  let struck = 0;
  while (!entrance.over && t < 10) {
    if (entrance.next(STEP)) struck++;
    t += STEP;
    at(t, entrance);
  }
  return { seconds: t, struck };
}

describe("a boss comes in", () => {
  it("in less than three seconds, with one blow, and the view is back when the fight begins", () => {
    let last = 1;
    let nearest = 0;
    const { seconds, struck } = play((_, e) => {
      last = e.close;
      nearest = Math.max(nearest, e.close);
    });
    expect(seconds).toBeGreaterThan(2);
    expect(seconds).toBeLessThan(3);
    expect(struck).toBe(1);
    expect(nearest).toBe(1);
    expect(last).toBeCloseTo(0);
  });

  it("its name can be read for most of a second", () => {
    let named = 0;
    play((_, e) => (named += e.named ? STEP : 0));
    expect(named).toBeGreaterThan(0.7);
  });

  it("a tap skips it: no blow any more, and the view does not jump", () => {
    let before = 0;
    let jump = 0;
    const { seconds, struck } = play((t, e) => {
      if (t > 0.4 && t < 0.4 + STEP) e.skip();
      jump = Math.max(jump, Math.abs(e.close - before));
      before = e.close;
    });
    expect(seconds).toBeLessThan(1);
    expect(struck).toBe(0);
    expect(jump).toBeLessThan(0.1);
  });

  it("whoever was still tapping when it began does not skip it", () => {
    expect(play((t, e) => t < 0.2 && e.skip()).seconds).toBeGreaterThan(2);
  });
});
