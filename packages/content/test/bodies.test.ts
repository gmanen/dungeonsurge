import { expect, test } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const has = (text: string) => expect.arrayContaining([expect.stringContaining(text)]);
const give = (d: Record<string, any>, body: object) => {
  d.companions[0].appearance.parts.body = body;
};

test("there is a body for each sex a player can choose", () => {
  const { bodies, registration } = loadContent();
  expect(bodies.map((b) => b.id)).toEqual(
    expect.arrayContaining(registration.sexes.map((s) => s.id)),
  );
});

test("a character may have a body of its own, and only within the limits of its base", () => {
  expect(issuesFor((d) => give(d, { base: "female", height: 172, weight: 0.5 }))).toEqual([]);
  expect(issuesFor((d) => give(d, { base: "giant" }))).toEqual(has('unknown body "giant"'));
  expect(issuesFor((d) => give(d, { base: "male", height: 300 }))).toEqual(has("height is 300"));
  expect(issuesFor((d) => give(d, { base: "male", weight: 9 }))).toEqual(has("weight is 9"));
});

test("the limits of a body allow what is usual", () => {
  expect(issuesFor((d) => (d.bodies[0].limits.hips.min = 0.5))).toEqual(has("has to include 0"));
  expect(issuesFor((d) => (d.bodies[0].height.usual = 149))).toEqual(has("outside its own limits"));
});

test("a receptionist keeps to the limits of a body too", () => {
  const issues = issuesFor((d) => {
    d.receptionists[0].appearance.parts.body = { base: "female", height: 120 };
  });
  expect(issues).toEqual(has("height is 120"));
});
