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

/** Hips, legs and a robe to the ankles, or cloth that `folds` and ends higher; half a unit from joint to joint. */
function robed(hipsAt: number, folds = -0.5, hem = -0.4) {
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
      const drop = bone(`${side}${half}Drop0`, hips, 0.1 * m, folds, z);
      bone(`${side}${half}Hem`, drop, 0, hem, 0);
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

  it("hangs from its own joint where several outfits share a file", () => {
    const { scene, hips, limbs } = robed(1);
    for (const side of ["left", "right"])
      for (const half of ["Front", "Back"]) {
        scene.getObjectByName(`${side}${half}Hem`)!.name += "80";
        bone(`${side}${half}Follow90`, hips, 0, 0.3, 0);
      }
    const lap = laps(scene, hips, (name) => limbs.get(name) ?? null)!;
    limbs.get("leftUpperLeg")!.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -1);
    lap(1, 0, 1);
    const [own, other] = ["leftFrontFollow80", "leftFrontFollow90"].map(
      (name) => scene.getObjectByName(name)!.quaternion,
    );
    expect(own!.angleTo(new Quaternion())).toBeGreaterThan(0.1);
    expect(other!.angleTo(new Quaternion())).toBe(0);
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

  it("keeps the back of a short coat behind a raised thigh, or its lining would show", () => {
    const raise = (limbs: Map<string, Object3D>): void => {
      for (const side of ["left", "right"])
        limbs
          .get(`${side}UpperLeg`)!
          .quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
    };
    const [coat, robe] = [robed(0.1, -0.15, -0.1), robed(0.1)];
    for (const { limbs, lap } of [coat, robe]) {
      raise(limbs);
      lap(1, 0, 1);
    }
    expect(coat.at("rightBackDrop0").z).toBeLessThan(-0.1);
    // A robe is long enough to go along below the thigh, and closes the side.
    expect(robe.at("rightBackDrop0").z).toBeGreaterThan(0);
  });

  it("falls straight down beside a raised knee and between the knees", () => {
    const { scene, hips, limbs, at } = robed(0.4, -0.4);
    const falls = [
      ["Beside", 0.2, -0.02],
      ["Between", 0.02, 0.1],
    ] as const;
    for (const [place, x, z] of falls) {
      const fold = bone(`left${place}0`, hips, x, -0.4, z);
      bone(`tip${place}`, fold, 0, -0.4, 0);
    }
    const lap = laps(scene, hips, (name) => limbs.get(name) ?? null)!;
    const made = falls.map(([place]) => at(`tip${place}`));
    lap(0, 0, 1);
    falls.forEach(([place], i) => {
      expect(at(`tip${place}`).distanceTo(made[i]!)).toBeLessThan(1e-6);
    });
    const turn = new Vector3(1, 0, 0);
    limbs.get("leftUpperLeg")!.quaternion.setFromAxisAngle(turn, -2.2);
    limbs.get("leftLowerLeg")!.quaternion.setFromAxisAngle(turn, 1.3);
    lap(1, 0, 1);
    const slant = (upper: string, lower: string): number => {
      const way = at(lower).sub(at(upper));
      return -way.y / way.length();
    };
    for (const [place] of falls)
      expect(slant(`left${place}0`, `tip${place}`)).toBeGreaterThan(0.95);
    // Over the shin itself it lies on it, or the shin would come through.
    expect(slant("leftFrontDrop0", "leftFrontHem")).toBeLessThan(0.9);
  });

  it("has nothing to do for somebody without a long coat", () => {
    expect(laps(new Object3D(), new Object3D(), () => null)).toBeNull();
  });
});
