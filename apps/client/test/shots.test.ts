import { describe, expect, it } from "vitest";
import { closeShot, easeShot, facing } from "../src/run/shots.ts";
import { screenToGround, UNIT, worldToView } from "../src/scene/iso.ts";

const PHONE = { width: 390, height: 780 };
const here = { x: 0, y: 0 };
/** Somewhere two steps away, in this direction of the screen. */
const towards = (x: number, y: number) => {
  const g = screenToGround({ x, y });
  return { x: g.x * 2 * UNIT, y: g.y * 2 * UNIT };
};
/** How far somebody's face is turned towards the camera: 1 is straight at it, -1 away from it. */
const faceSeen = (to: { x: number; y: number }): number => {
  const [ahead, angle] = [screenToGround({ x: 0, y: 1 }), facing(here, to)];
  return Math.cos(angle) * ahead.x + Math.sin(angle) * ahead.y;
};

describe("a talk as it is seen", () => {
  it("nobody turns their back on the camera, whomever they look at", () => {
    for (let a = 0; a < 2 * Math.PI; a += 0.3)
      expect(faceSeen(towards(Math.cos(a), Math.sin(a)))).toBeGreaterThan(0.2);
  });

  it("who can be looked at without turning away is looked at", () => {
    const to = towards(0.5, 1);
    expect(facing(here, to)).toBeCloseTo(Math.atan2(to.y, to.x));
  });

  it("whoever speaks is near the middle of a phone's picture, and large in it", () => {
    const { middle, zoom } = closeShot(here, towards(1, 0), PHONE);
    const view = { ...middle, ...PHONE, zoom };
    const feet = worldToView(view, here);
    const head = worldToView(view, here, 1.8 * UNIT);
    expect(feet.x).toBeGreaterThan(PHONE.width * 0.2);
    expect(feet.x).toBeLessThan(PHONE.width * 0.8);
    expect(feet.y - head.y).toBeGreaterThan(PHONE.height * 0.15);
  });

  it("the view glides from one to the next", () => {
    const from = { middle: here, zoom: 2 };
    const to = { middle: { x: 100, y: 0 }, zoom: 3 };
    const soon = easeShot(from, to, 1 / 60);
    expect(soon.middle.x).toBeLessThan(10);
    expect(easeShot(from, to, 3).middle.x).toBeGreaterThan(99);
  });
});
