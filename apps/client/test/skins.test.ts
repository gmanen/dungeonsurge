import { BODY_SETTINGS, loadContent, type Body } from "@dungeonsurge/content";
import { Vector3 } from "three";
import { expect, test } from "vitest";
import { bodyOf, goingOf, type BodyShape } from "../src/scene/models/bodies.ts";

const { bodies } = loadContent();
const corners: Array<[string, BodyShape]> = bodies.flatMap((base) =>
  Array.from({ length: 2 ** BODY_SETTINGS.length }, (_, n): [string, BodyShape] => {
    const body: Body = { base: base.id };
    BODY_SETTINGS.forEach((key, i) => {
      body[key] = n & (1 << i) ? base.limits[key].max : base.limits[key].min;
    });
    return [`${base.id} ${n}`, bodyOf(bodies, body, true)!.shape];
  }),
);

test("no layer of clothes passes through the one below it on a measured body", () => {
  // Three steps away from a point go the same way round as before: the space is stretched, never folded. Deep in the armpit
  // a few of the most extreme bodies do fold a little: nothing is seen there.
  const E = 0.0005;
  let [folded, all] = [0, 0];
  for (const [, shape] of corners) {
    const { go } = goingOf(shape);
    for (let x = 0.0101; x < 0.6; x += 0.041)
      for (let y = 0.05; y < 1.4; y += 0.061)
        for (let z = -0.24; z < 0.26; z += 0.053) {
          const p = new Vector3(x, y, z);
          go(p, false);
          const step = (i: number, j: number, k: number): Vector3 => {
            const q = new Vector3(x + i, y + j, z + k);
            go(q, false);
            return q.sub(p).divideScalar(E);
          };
          all++;
          if (step(E, 0, 0).dot(step(0, E, 0).cross(step(0, 0, E))) < 0.05) folded++;
        }
  }
  expect(folded / all).toBeLessThan(1e-4);
});

test("a heavy body is wider, a strong one has thicker arms and calves, and broad shoulders carry the arms further out", () => {
  const at = (own: Omit<Body, "base">, x: number, y: number, z = 0): Vector3 => {
    const p = new Vector3(x, y, z);
    goingOf(bodyOf(bodies, { base: "male", ...own }, true)!.shape).go(p, false);
    return p;
  };
  expect(at({ weight: 1 }, 0.13, 1.07).x).toBeGreaterThan(at({}, 0.13, 1.07).x + 0.03);
  const arm = (own: Omit<Body, "base">): number =>
    at(own, 0.28, 1.386).distanceTo(at(own, 0.28, 1.286));
  expect(arm({ muscle: 1 })).toBeGreaterThan(arm({}) * 1.1);
  expect(at({ muscle: 1 }, 0.094, 0.38, -0.08).z).toBeLessThan(
    at({}, 0.094, 0.38, -0.08).z - 0.003,
  );
  expect(at({ shoulders: 0.8 }, 0.6, 1.336).x).toBeGreaterThan(at({}, 0.6, 1.336).x + 0.015);
});

test("a heavy, strong body has broader hands, and feet about as wide as any", () => {
  const size = (own: Omit<Body, "base">, a: Vector3, b: Vector3): number => {
    const { go } = goingOf(bodyOf(bodies, { base: "male", ...own }, true)!.shape);
    const [p, q] = [a.clone(), b.clone()];
    go(p, false);
    go(q, false);
    return p.distanceTo(q);
  };
  const palm: [Vector3, Vector3] = [new Vector3(0.69, 1.336, -0.035), new Vector3(0.69, 1.336, 0.035)]; // prettier-ignore
  const foot: [Vector3, Vector3] = [new Vector3(0.08, 0.03, 0.08), new Vector3(0.14, 0.03, 0.08)];
  const more = ([a, b]: [Vector3, Vector3]): number =>
    size({ weight: 1, muscle: 1 }, a, b) / size({ weight: -0.3 }, a, b);
  expect(more(palm)).toBeGreaterThan(1.03);
  expect(more(palm)).toBeLessThan(1.4);
  expect(Math.abs(more(foot) - 1)).toBeLessThan(0.08);
});

test("the head sits lower on the shoulders of a measured body, which is still as tall as was said", () => {
  for (const body of [
    { base: "female", height: 170 },
    { base: "male", height: 200 },
  ]) {
    const { shape, scale } = bodyOf(bodies, body, true)!;
    const [down] = goingOf(shape).juts;
    expect(down).toBeLessThan(-0.01);
    expect(scale * (1.75 + down) * 100).toBeCloseTo(body.height, 5);
  }
});
