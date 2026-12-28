import { ownBody } from "../src/scene/appearance.ts";
import { clothesFile, kitParts } from "../src/scene/models/kit.ts";
import { BODY_SETTINGS, loadContent, type Body } from "@dungeonsurge/content";
import { Vector3 } from "three";
import { expect, test } from "vitest";
import { bodyOf, fitsOn, goingOf, headOf, type BodyShape } from "../src/scene/models/bodies.ts";

const { bodies } = loadContent();

/** Every corner of what the data allows: each setting at its least or its most. */
const corners: Array<[string, BodyShape]> = bodies.flatMap((base) =>
  Array.from({ length: 2 ** BODY_SETTINGS.length }, (_, n): [string, BodyShape] => {
    const body: Body = { base: base.id };
    BODY_SETTINGS.forEach((key, i) => {
      body[key] = n & (1 << i) ? base.limits[key].max : base.limits[key].min;
    });
    return [`${base.id} ${n}`, bodyOf(bodies, body)!.shape];
  }),
);

test("no layer of clothes ever passes through the one below it, whatever the body", () => {
  // Three steps away from a point go the same way round as before: the space is stretched, never folded.
  const E = 0.0005;
  let least = Infinity;
  for (const [, shape] of corners) {
    const { go } = goingOf(shape);
    for (let x = 0.0101; x < 0.6; x += 0.041)
      for (let y = 0.05; y < 1.4; y += 0.061)
        for (let z = -0.24; z < 0.26; z += 0.053) {
          const p = new Vector3(x, y, z);
          go(p, false);
          const [a, b, c] = (
            [
              [E, 0, 0],
              [0, E, 0],
              [0, 0, E],
            ] as const
          ).map(([i, j, k]) => {
            const q = new Vector3(x + i, y + j, z + k);
            go(q, false);
            return q.sub(p).divideScalar(E);
          }) as [Vector3, Vector3, Vector3];
          least = Math.min(least, a.dot(b.cross(c)));
        }
  }
  expect(least).toBeGreaterThan(0.15);
});

test("both sides of a body stay alike", () => {
  for (const [, shape] of corners) {
    const { go } = goingOf(shape);
    const [left, right] = [new Vector3(0.12, 1.1, 0.08), new Vector3(-0.12, 1.1, 0.08)];
    go(left, false);
    go(right, false);
    expect(right.x).toBeCloseTo(-left.x, 6);
    expect([right.y, right.z]).toEqual([left.y, left.z]);
  }
});

test("a hand on the hip lies further out on wide hips, and further in on narrow ones", () => {
  const hip = [0.215, -0.02, 0.03] as const;
  const at = (hips: number) => fitsOn(bodyOf(bodies, { base: "male", hips })!.shape)(hip)[0];
  expect(at(0)).toBeCloseTo(hip[0], 6);
  expect(at(1)).toBeGreaterThan(at(0) + 0.01);
  expect(at(-1)).toBeLessThan(at(0) - 0.01);
});

test("somebody short and slight has a smaller head, everybody else the usual one", () => {
  const usual = bodyOf(bodies, { base: "male" })!;
  expect(headOf(usual.shape, usual.scale)).toBe(1);
  const slight = bodyOf(bodies, { base: "male", height: 160, weight: -1 })!;
  expect(headOf(slight.shape, slight.scale)).toBeLessThan(0.97);
});

test("whoever has a body of their own wears clothes that others wear too, also with a head of their own", () => {
  const parts = { hair: "flowing", face: "bright", ears: "round", who: "mirelle" };
  expect(ownBody({ bodies }, parts)).toBeNull();
  const own = ownBody({ bodies }, { ...parts, body: { base: "female", height: 175 } })!;
  expect(own.scale).toBe(1);
  const colors = { skin: "#fff", hair: "#fff", eyes: "#fff", main: "#fff", trim: "#fff" };
  const look = { ...parts, ...own.look, armor: "leather", fine: true, colors } as const;
  expect(clothesFile(look)).toBe("leather-rare");
  expect(kitParts(look)).toContain("face:mirelle");
  expect(kitParts(look)).not.toContain("outfit:mirelle");
});

test("a bust is round, whatever its size: three centimetres from where it stands out most, it is nearly as full", () => {
  const { limits } = bodies.find((b) => b.id === "female")!;
  const flat = goingOf(bodyOf(bodies, { base: "female", bust: -0.55 })!.shape);
  for (const bust of [0, limits.bust.max]) {
    const own = goingOf(bodyOf(bodies, { base: "female", bust })!.shape);
    const out = (x: number, y: number) => {
      const [a, b] = [new Vector3(x, y, 0.1), new Vector3(x, y, 0.1)];
      own.go(a, false);
      flat.go(b, false);
      return a.z - b.z;
    };
    const places = Array.from({ length: 30 * 20 }, (_, i) => [0.005 * (i % 30), 1.1 + 0.01 * Math.floor(i / 30)] as const); // prettier-ignore
    const [x, y] = places.reduce((a, b) => (out(...b) > out(...a) ? b : a));
    for (const [dx, dy] of [
      [0.03, 0],
      [-0.03, 0],
      [0, 0.03],
      [0, -0.03],
    ] as const)
      // prettier-ignore
      expect(out(x + dx, y + dy) / out(x, y)).toBeGreaterThan(0.7);
  }
});
