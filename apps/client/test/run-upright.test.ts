/** Nobody runs through a fight folded forward, so that only the top of the head shows. */
import { Vector3 } from "three";
import { expect, test, vi } from "vitest";
import { createFigure } from "../src/scene/figure.ts";
import { WORLD_HEX } from "../src/scene/iso.ts";
import { createShaft } from "../src/scene/lamplight.ts";
import { ACTION_GESTURES, type Gesture } from "../src/scene/pose.ts";
import { createFogField } from "../src/scene/shade.ts";

const DEGREES = 180 / Math.PI;

/** Runs three seconds into a fight, perhaps out of a gesture, and says how it held itself in the last two. */
function run(before?: Gesture) {
  const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
  const colors = { main: "#456", trim: "#ccc" };
  const figure = createFigure(
    { body: "human", scale: 1, skin: "#caa", colors, gear: ["sword"] },
    { fog: createFogField(createShaft()) },
  );
  let x = 0;
  const step = (guard: boolean, speed: number) =>
    figure.update(
      { x: (x += (speed / 60) * WORLD_HEX), y: 0, angle: 0, down: false, free: false, guard },
      1 / 60,
    );
  for (let i = 0; i < 60; i++) step(false, 0);
  if (before) figure.play(before, 6);
  for (let i = 0; i < 120; i++) step(false, 0);
  let lean = 0;
  let face = 90;
  for (let i = 0; i < 180; i++) {
    step(true, 5);
    if (i < 60) continue;
    figure.root.updateWorldMatrix(true, true);
    const [chest, head] = ["chest", "head"].map((name) => figure.root.getObjectByName(name));
    if (!chest || !head) throw new Error("no bones");
    const up = head.getWorldPosition(new Vector3()).sub(chest.getWorldPosition(new Vector3()));
    lean = Math.max(lean, Math.atan2(Math.hypot(up.x, up.z), up.y) * DEGREES);
    const ahead = new Vector3(0, 0, 1).transformDirection(head.matrixWorld);
    face = Math.min(face, Math.asin(ahead.y) * DEGREES);
  }
  return { lean, face };
}

test.each([undefined, ...Object.values(ACTION_GESTURES)])("upright and looking ahead (%s)", (g) => {
  const { lean, face } = run(g);
  expect(lean).toBeLessThan(16);
  expect(face).toBeGreaterThan(8);
});
