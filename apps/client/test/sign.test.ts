import { describe, expect, it } from "vitest";
import { signTo } from "../src/town/sign.ts";

const PHONE = { width: 390, height: 780 };
const SIGN = { width: 130, height: 40 };
const DOWN = Math.PI / 2;

describe("the sign to the dungeon", () => {
  it("stands at the edge of the picture and points to the door, however far that is", () => {
    for (const door of [
      { x: 200, y: -3000 },
      { x: 5000, y: 300 },
      { x: -4000, y: 2500 },
      { x: 195, y: 9000 },
    ]) {
      const { at, angle } = signTo(door, SIGN, PHONE, []);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.x + SIGN.width).toBeLessThanOrEqual(PHONE.width);
      expect(at.y + SIGN.height).toBeLessThanOrEqual(PHONE.height);
      const middle = { x: at.x + SIGN.width / 2, y: at.y + SIGN.height / 2 };
      const far = Math.hypot(door.x - middle.x, door.y - middle.y);
      expect(middle.x + Math.cos(angle) * far).toBeCloseTo(door.x);
      expect(middle.y + Math.sin(angle) * far).toBeCloseTo(door.y);
    }
  });

  it("stands over the door once that is in the picture, and points down at it", () => {
    const { at, angle } = signTo({ x: 200, y: 400 }, SIGN, PHONE, []);
    expect(at.x + SIGN.width / 2).toBeCloseTo(200);
    expect(at.y + SIGN.height).toBeLessThan(400);
    expect(angle).toBeCloseTo(DOWN);
  });

  it("gives way to the buttons in the corner", () => {
    const buttons = { left: 230, top: 0, right: 390, bottom: 110 };
    const { at } = signTo({ x: 900, y: -900 }, SIGN, PHONE, [buttons]);
    expect(at.x + SIGN.width <= buttons.left || at.y >= buttons.bottom).toBe(true);
  });
});
