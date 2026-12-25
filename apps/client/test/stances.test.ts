import { expect, test } from "vitest";
import { FRAME } from "../src/scene/idles.ts";
import type { Pose } from "../src/scene/pose.ts";
import { mannerOf, standPose, type Temper } from "../src/scene/stances.ts";

const TEMPERS: Temper[] = ["relaxed", "proud", "stern", "wary", "weary", "shy"];
const pose = (): Pose => ({ turns: {}, lift: 0, rate: 12 }) as unknown as Pose;
const hilt = { at: [0.22, 0.2, 0.08], way: [0, 0.9, 0.4] } as const;

test("every stance has a pose for every bone it moves, at any time", () => {
  for (const temper of TEMPERS)
    for (const torch of [true, false])
      for (const time of [0, 3.1, 47]) {
        const p = pose();
        const open = standPose(p, {
          time,
          frame: FRAME,
          manner: { temper },
          calm: 1,
          torch,
          hilt,
        });
        expect(Object.values(p.turns).flat().every(Number.isFinite), temper).toBe(true);
        // Nobody sinks far, or floats.
        expect(Math.abs(p.lift), temper).toBeLessThan(0.06);
        // The hand with the torch is left alone.
        expect(open.R === undefined, temper).toBe(torch);
        expect("armR" in p.turns, temper).toBe(!torch);
      }
});

test("somebody who walks keeps the pose they had", () => {
  const p = pose();
  p.turns.hips = [0.1, 0.2, 0.3];
  standPose(p, { time: 1, frame: FRAME, manner: { temper: "proud" }, calm: 0, torch: false });
  expect(p.turns.hips).toEqual([0.1, 0.2, 0.3]);
  expect(p.lift).toBe(0);
});

test("only people who exist have a stance", () => {
  expect(mannerOf(undefined)).toBeUndefined();
  expect(mannerOf("nobody")).toBeUndefined();
  expect(mannerOf("brakk")?.temper).toBe("relaxed");
});
