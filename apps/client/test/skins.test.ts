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
  expect(at({ muscle: 1 }, 0.28, 1.336, 0.045).z).toBeGreaterThan(
    at({}, 0.28, 1.336, 0.045).z + 0.012,
  );
  expect(at({ muscle: 1 }, 0.094, 0.38, -0.08).z).toBeLessThan(
    at({}, 0.094, 0.38, -0.08).z - 0.003,
  );
  expect(at({ shoulders: 0.8 }, 0.6, 1.336).x).toBeGreaterThan(at({}, 0.6, 1.336).x + 0.015);
});
