import { Group, Matrix4, Vector3 } from "three";
import { expect, test } from "vitest";
import {
  REACH,
  RETURN,
  begin,
  bringHand,
  elbowFor,
  hold,
  over,
  turnBack,
} from "../src/scene/reach.ts";

test("the hand is at the weapon when it changes its place, and back at the end", () => {
  const change = begin(true);
  expect(hold(change)).toBe(0);
  change.t = REACH;
  expect(hold(change)).toBe(1);
  change.since = 0;
  expect(hold(change)).toBe(1);
  expect(over(change)).toBe(false);
  change.since = RETURN;
  expect(hold(change)).toBe(0);
  expect(over(change)).toBe(true);
});

test("turned round halfway, the hand does not jump", () => {
  for (const x of [0.2, 0.5, 0.8]) {
    const reaching = { ...begin(true), t: REACH * x };
    expect(hold(turnBack(reaching, false))).toBeCloseTo(hold(reaching));
    const leaving = { ...begin(true), t: REACH, since: RETURN * x };
    expect(hold(turnBack(leaving, false))).toBeCloseTo(hold(leaving));
    expect(turnBack(leaving, true)).toBe(leaving);
  }
});

test("a blow does not wait for the hand", () => {
  expect(over({ on: true, t: REACH, since: 0.05, hurried: true })).toBe(true);
});

test("an arm keeps its lengths, also when the place is out of reach", () => {
  const from = new Vector3(0, 1.4, 0);
  for (const at of [new Vector3(0.2, 1.1, 0.2), new Vector3(2, 1, 0), new Vector3(0, 1.39, 0)]) {
    const to = at.clone();
    const elbow = elbowFor(from, to, new Vector3(0.1, 1.1, -0.1), 0.26, 0.24);
    expect(elbow.distanceTo(from)).toBeCloseTo(0.26);
    expect(elbow.distanceTo(to)).toBeCloseTo(0.24);
  }
});

test("a hand arrives where it is sent", () => {
  const [root, upper, fore, hand] = [new Group(), new Group(), new Group(), new Group()];
  root.rotation.y = 0.7;
  root.add(upper);
  upper.position.set(-0.15, 1.4, 0);
  upper.rotation.x = -0.4;
  upper.add(fore);
  fore.position.y = -0.26;
  fore.rotation.x = -0.8;
  fore.add(hand);
  hand.position.y = -0.24;
  root.updateWorldMatrix(true, true);
  const to = new Matrix4().makeRotationY(1).setPosition(0.05, 1.1, 0.15);
  bringHand([upper, fore, hand], to, 1, true);
  root.updateWorldMatrix(true, true);
  hand.matrixWorld.elements.forEach((v, i) => expect(v).toBeCloseTo(to.elements[i] ?? NaN));
});
