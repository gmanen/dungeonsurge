import { describe, expect, it } from "vitest";
import { createEntrance } from "../src/fight/entrance.ts";
import { towardsBoss } from "../src/run/camera.ts";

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

describe("the view of a boss who comes in", () => {
  const camera = { x: 0, y: 0, zoom: 1.8 };
  const phone = { width: 390, height: 780 };
  const at = { x: 500, y: 0 };

  it("is closer to a small one than to a broad one", () => {
    const small = towardsBoss(camera, { at, size: 1.3, close: 1 }, phone);
    const broad = towardsBoss(camera, { at, size: 2, close: 1 }, phone);
    expect(small.zoom).toBeGreaterThan(broad.zoom);
    expect(broad.zoom).toBeGreaterThan(camera.zoom);
  });

  it("starts from where the view was, and goes less close on a low screen", () => {
    expect(towardsBoss(camera, { at, size: 1, close: 0 }, phone)).toEqual(camera);
    const low = towardsBoss(camera, { at, size: 1, close: 1 }, { width: 780, height: 390 });
    expect(low.zoom).toBeLessThan(towardsBoss(camera, { at, size: 1, close: 1 }, phone).zoom);
  });
});
