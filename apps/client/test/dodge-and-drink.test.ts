/** A dodge throws the whole body where it goes; a draught is drunk, and a fight cuts it short. */
import { Vector3 } from "three";
import { beforeAll, expect, test, vi } from "vitest";
import { createFigure } from "../src/scene/figure.ts";
import { createShaft } from "../src/scene/lamplight.ts";
import { poseHumanoid, tipped, type Motion } from "../src/scene/pose.ts";
import { createFogField } from "../src/scene/shade.ts";

const dodging = (drift: readonly [number, number], t: number): Motion => ({
  time: 0,
  stride: 0,
  pace: 1.4,
  guard: true,
  windup: null,
  gesture: { kind: "dodge", style: "slash", t },
  down: false,
  asleep: false,
  stunned: false,
  hold: { style: "slash", both: false, shield: false },
  drift,
});

const AHEAD = [1, 0] as const;
const BACK = [-1, 0] as const;
const LEFT = [0, 1] as const;
const RIGHT = [0, -1] as const;

test("a dodge leans towards where it goes, whichever way that is", () => {
  const hips = (drift: readonly [number, number]) =>
    poseHumanoid(dodging(drift, 0.3)).turns.hips ?? [0, 0, 0];
  expect(hips(AHEAD)[0]).toBeGreaterThan(hips(BACK)[0] + 0.4);
  expect(hips(LEFT)[2]).toBeLessThan(hips(RIGHT)[2] - 0.4);
});

test("a dodge stays low from the push to the landing, and ends as it began", () => {
  for (const drift of [AHEAD, BACK, LEFT, RIGHT]) {
    const lift = (t: number) => poseHumanoid(dodging(drift, t)).lift;
    const still = poseHumanoid({ ...dodging(drift, 1), gesture: null });
    for (const t of [0.15, 0.3, 0.45, 0.6]) expect(lift(t)).toBeLessThan(still.lift - 0.05);
    const over = poseHumanoid(dodging(drift, 1));
    for (const [bone, turn] of Object.entries(still.turns))
      turn.forEach((angle, i) => expect(over.turns[bone]?.[i]).toBeCloseTo(angle, 3));
  }
});

test("a flask is only tipped at the lips", () => {
  expect(tipped(0)).toBe(0);
  expect(tipped(0.5)).toBeCloseTo(1);
  expect(tipped(1)).toBe(0);
});

beforeAll(() => {
  const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});

test("a draught goes to the mouth with the left hand, and a fight cuts it short", () => {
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
  const wait = (seconds: number, guard = false) => {
    for (let i = 0; i < seconds * 60; i++)
      figure.update({ x: 0, y: 0, angle: 0, guard, down: false }, 1 / 60);
    figure.root.updateWorldMatrix(true, true);
    return figure.root.getObjectByName("handL")!.getWorldPosition(new Vector3()).y;
  };
  const rests = wait(1);
  figure.play("drink");
  expect(wait(1)).toBeGreaterThan(rests + 0.4);
  expect(wait(2)).toBeCloseTo(rests, 1);

  const guards = wait(1, true);
  wait(1);
  figure.play("drink");
  wait(0.6);
  expect(wait(0.5, true)).toBeCloseTo(guards, 1);
});
