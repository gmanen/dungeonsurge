import { describe, expect, it } from "vitest";
import { Object3D, Quaternion, Vector3 } from "three";
import { laps } from "../src/scene/models/lap.ts";

const bone = (name: string, parent: Object3D, x: number, y: number, z: number): Object3D => {
  const o = new Object3D();
  o.name = name;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
};

/** Hips, legs and a robe to the ankles, half a unit from joint to joint. */
function robed(hipsAt: number) {
  const scene = new Object3D();
  const hips = bone("hips", scene, 0, hipsAt, 0);
  const limbs = new Map<string, Object3D>();
  for (const [side, m] of [
    ["left", 1],
    ["right", -1],
  ] as const) {
    const thigh = bone(`${side}UpperLeg`, hips, 0.1 * m, 0, 0);
    limbs.set(thigh.name, thigh);
    const shin = bone(`${side}LowerLeg`, thigh, 0, -0.5, 0);
    limbs.set(shin.name, shin);
    for (const [half, z] of [
      ["Front", 0.1],
      ["Back", -0.1],
    ] as const) {
      bone(`${side}${half}Follow80`, hips, 0.1 * m, 0.1, z);
      const drop = bone(`${side}${half}Drop0`, hips, 0.1 * m, -0.5, z);
      bone(`${side}${half}Hem`, drop, 0, -0.4, 0);
    }
  }
  const lap = laps(scene, hips, (name) => limbs.get(name) ?? null)!;
  const at = (name: string): Vector3 =>
    scene.getObjectByName(name)!.getWorldPosition(new Vector3());
  return { scene, hips, limbs, lap, at };
}

describe("long cloth", () => {
  it("stays as it was made while somebody stands", () => {
    const { lap, at } = robed(1);
    const before = at("leftFrontHem");
    lap(0, 0, 1);
    expect(at("leftFrontHem").distanceTo(before)).toBeLessThan(1e-6);
  });

  it("lies on the floor, not in it, when somebody sits", () => {
    const { lap, at, limbs } = robed(0.1);
    for (const side of ["left", "right"])
      limbs
        .get(`${side}UpperLeg`)!
        .quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
    lap(1, 0, 1);
    for (const side of ["left", "right"])
      for (const half of ["Front", "Back"])
        expect(at(`${side}${half}Hem`).y).toBeGreaterThan(-1e-6);
    // In front it goes over the knee.
    expect(at("leftFrontDrop0").y).toBeGreaterThan(at("leftLowerLeg").y);
    expect(at("leftFrontDrop0").z).toBeGreaterThan(0.3);
  });

  it("has nothing to do for somebody without a long coat", () => {
    expect(laps(new Object3D(), new Object3D(), () => null)).toBeNull();
  });
});
