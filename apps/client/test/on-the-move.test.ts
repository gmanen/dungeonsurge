/** A body has weight: it leans into a start, sits back against a stop, and swings its arms against its legs. */
import { Vector3 } from "three";
import { expect, test, vi } from "vitest";
import { createFigure } from "../src/scene/figure.ts";
import { FRAME } from "../src/scene/idles.ts";
import { WORLD_HEX } from "../src/scene/iso.ts";
import { createShaft } from "../src/scene/lamplight.ts";
import { poseHumanoid, poseStooped, trails, type Motion } from "../src/scene/pose.ts";
import { createFogField } from "../src/scene/shade.ts";

const moving = (over: Partial<Motion> = {}): Motion => ({
  time: 0,
  stride: 0,
  pace: 1.4,
  guard: false,
  free: true,
  windup: null,
  gesture: null,
  down: false,
  asleep: false,
  stunned: false,
  hold: { style: "slash", both: false, shield: false },
  ...over,
});
const lean = (m: Motion) => poseHumanoid(m).turns.chest?.[0] ?? 0;
const along = (bone: string, m: Motion) => poseHumanoid(m).turns[bone]?.[0] ?? 0;

test("setting off the body leans ahead, stopping it sits back and the knees take the weight", () => {
  expect(lean(moving({ surge: 1 }))).toBeGreaterThan(lean(moving()) + 0.2);
  expect(lean(moving({ surge: -1 }))).toBeLessThan(lean(moving()) - 0.1);
  expect(poseHumanoid(moving({ surge: -1 })).lift).toBeLessThan(poseHumanoid(moving()).lift);
});

test("each arm swings against the leg on its side", () => {
  for (const [stride, ahead, behind] of [
    [Math.PI / 2, "R", "L"],
    [-Math.PI / 2, "L", "R"],
  ] as const) {
    const m = moving({ stride });
    // Less is further ahead.
    expect(along(`arm${ahead}`, m)).toBeLessThan(along(`arm${behind}`, m) - 0.8);
    expect(along(`thigh${ahead}`, m)).toBeGreaterThan(along(`thigh${behind}`, m));
  }
});

test("knocked away faster than its short legs can run, a monster stays whole", () => {
  // As the goblins have them: one part of the leg much longer than the other.
  for (const [thigh, shin] of [
    [0.4, 0.2],
    [0.2, 0.4],
  ] as const)
    for (let stride = 0; stride < Math.PI * 2; stride += 0.1) {
      const frame = { ...FRAME, thigh, shin };
      const pose = poseStooped(moving({ stride, aside: -0.6, pace: 1.4, frame }));
      expect([pose.lift, ...Object.values(pose.turns).flat()].every(Number.isFinite)).toBe(true);
    }
});

test("it leans into a corner, not out of it", () => {
  const roll = (bank: number) => poseHumanoid(moving({ bank })).turns.hips?.[2] ?? 0;
  expect(roll(1)).toBeLessThan(roll(0));
  expect(roll(-1)).toBeGreaterThan(roll(0));
});

test("only a blade in one hand is swept back at a run", () => {
  expect(trails({ style: "slash", both: false, shield: true })).toBe(true);
  expect(trails({ style: "slash", both: true, shield: false })).toBe(false);
  for (const style of ["heavy", "thrust", "magic", "shoot"] as const)
    expect(trails({ style, both: false, shield: false })).toBe(false);
});

test("the swept blade comes forward again once somebody stops or backs off", () => {
  const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
  const figure = createFigure(
    {
      body: "human",
      scale: 1,
      skin: "#caa",
      colors: { main: "#456", trim: "#ccc" },
      gear: ["sword"],
    },
    { fog: createFogField(createShaft()) },
  );
  let x = 0;
  const go = (speed: number, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++)
      figure.update(
        { x: (x += (speed / 60) * WORLD_HEX), y: 0, angle: 0, guard: true, down: false },
        1 / 60,
      );
    figure.root.updateWorldMatrix(true, true);
    const hand = figure.root.getObjectByName("handR");
    if (!hand) throw new Error("no hand");
    // It faces along x: how far ahead its blade points.
    return new Vector3(0, 0, 1).transformDirection(hand.matrixWorld).x;
  };
  expect(go(0, 1)).toBeGreaterThan(0.3);
  expect(go(5, 1)).toBeLessThan(-0.2);
  expect(go(0, 1)).toBeGreaterThan(0.3);
  expect(go(-5, 1)).toBeGreaterThan(0.3);
});
