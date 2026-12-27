import { describe, expect, it } from "vitest";
import { easeShot, facing, lying, shotOf, standing, type Subject } from "../src/run/shots.ts";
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

  const ON = { middle: 0.37, words: 0.76 };
  /** Whether somebody is seen from head to foot, between the edges and over the words. */
  function whole(
    one: Subject,
    seen: readonly Subject[],
    others: readonly Subject[] = [],
    size = PHONE,
  ): boolean {
    const shot = shotOf(seen, others, size, ON);
    const view = { ...shot.middle, width: 0, height: 0, zoom: shot.zoom };
    const foot = worldToView(view, one.at);
    const head = worldToView(view, one.at, one.tall);
    const middle = { x: size.width / 2, y: size.height * ON.middle };
    return (
      middle.x + foot.x - one.half * shot.zoom >= 0 &&
      middle.x + foot.x + one.half * shot.zoom <= size.width &&
      middle.y + head.y >= 0 &&
      middle.y + foot.y <= size.height * ON.words
    );
  }

  it.each([PHONE, { width: 1280, height: 720 }])(
    "whoever speaks and whom they speak to are both in the picture, wherever they stand",
    (size) => {
      for (let a = 0; a < 2 * Math.PI; a += 0.3) {
        const pair = [standing(here), standing(towards(2 * Math.cos(a), 2 * Math.sin(a)))];
        for (const one of pair) expect(whole(one, pair, [], size)).toBe(true);
      }
    },
  );

  it("the friend on the floor is seen whole beside whoever speaks of her", () => {
    const seen = [standing(here), lying(towards(-1, -0.6))];
    for (const one of seen) expect(whole(one, seen)).toBe(true);
  });

  it("whoever speaks to somebody near them is seen from close by", () => {
    const { zoom } = shotOf([standing(here), standing(towards(0.5, 0))], [], PHONE, ON);
    const view = { x: 0, y: 0, ...PHONE, zoom };
    const tall = worldToView(view, here).y - worldToView(view, here, 1.8 * UNIT).y;
    expect(tall).toBeGreaterThan(PHONE.height * 0.15);
  });

  it("a listener at the edge comes in whole, but one far off doesn't make the picture small", () => {
    const pair = [standing(here), standing(towards(1, 0))];
    const [near, far] = [standing(towards(-0.2, 0.4)), standing(towards(-5, 0))];
    expect(whole(near, pair, [near])).toBe(true);
    expect(shotOf(pair, [far], PHONE, ON)).toEqual(shotOf(pair, [], PHONE, ON));
  });

  it("the view glides from one to the next", () => {
    const from = { middle: here, zoom: 2 };
    const to = { middle: { x: 100, y: 0 }, zoom: 3 };
    const soon = easeShot(from, to, 1 / 60);
    expect(soon.middle.x).toBeLessThan(10);
    expect(easeShot(from, to, 3).middle.x).toBeGreaterThan(99);
  });
});
