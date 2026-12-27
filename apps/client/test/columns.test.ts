import { loadCity } from "@dungeonsurge/content";
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Blinds, columnsOf } from "../src/scene/columns.ts";
import { Fronts } from "../src/scene/fronts.ts";

// The camera looks from +z, as steeply as in the game.
const way = new Vector3(0, Math.sin(0.7), Math.cos(0.7));
const at = (x: number, z: number, y = 0.9) => new Vector3(x, y, z);
const house = (y = 2) => new BoxGeometry(6, 4, 3).translate(0, y, 0);

describe("what stands before somebody", () => {
  it("is a house for whoever is close behind it, not beside it or in front", () => {
    const blinds = new Blinds([new Mesh(house())]);
    expect(blinds.hide(at(0, -2), way)).toBe(true);
    expect(blinds.hide(at(0, 2), way)).toBe(false);
    expect(blinds.hide(at(4, -2), way)).toBe(false);
    // Its shadow in the camera's eye ends: 4 high hides 4.7 of ground.
    expect(blinds.hide(at(0, -7), way)).toBe(false);
  });

  it("follows how a thing is placed and turned", () => {
    const mesh = new Mesh(house());
    mesh.position.set(20, 0, 5);
    mesh.rotation.y = Math.PI / 2;
    const blinds = new Blinds([mesh]);
    expect(blinds.hide(at(20, 1.5), way)).toBe(true);
    expect(blinds.hide(at(22.5, 1.5), way)).toBe(false);
    expect(blinds.hide(at(0, -2), way)).toBe(false);
  });

  it("knows each of many that are drawn in one go", () => {
    const row = new InstancedMesh(house(), undefined, 2);
    row.setMatrixAt(0, new Matrix4().makeTranslation(-10, 0, 0));
    row.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
    const blinds = new Blinds([row]);
    expect([-10, 0, 10].map((x) => blinds.hide(at(x, -2), way))).toEqual([true, false, true]);
  });

  it("lets one look out under a roof, and counts only what is high enough", () => {
    // From 4 to 8 above the ground.
    const blinds = new Blinds([new Mesh(house(6))]);
    expect(blinds.hide(at(0, 0.9), way)).toBe(false);
    expect(blinds.hide(at(0, -4), way)).toBe(true);
    const low = new Blinds([new Mesh(house())]);
    // Where the line is as high as that, it has long passed the house.
    expect(low.hide(at(0, -1.6), way, 3.9)).toBe(false);
    expect(low.hide(at(0, -5), way, 3)).toBe(true);
  });

  it("looks closely only at what a line comes over", () => {
    let looks = 0;
    const watched = (x: number): Mesh => {
      const mesh = new Mesh(house());
      mesh.position.x = x;
      const { geometry } = mesh;
      columnsOf(geometry);
      const index = geometry.getIndex.bind(geometry);
      geometry.getIndex = () => (looks++, index());
      return mesh;
    };
    const blinds = new Blinds([watched(0), watched(20), watched(40)]);
    expect(looks).toBe(0);
    expect(blinds.hide(at(10, -2), way)).toBe(false);
    expect(looks).toBe(0);
    expect(blinds.hide(at(20, -2), way)).toBe(true);
    expect(blinds.hide(at(20.5, -2), way)).toBe(true);
    expect(looks).toBe(1);
  });
});

describe("a tap on a house", () => {
  const city = loadCity();
  /** Two houses, the second 12 behind the first and turned, and a wall before them. */
  const town = {
    ...city,
    buildings: [
      { id: "near", name: "Near", at: [0, -40] as [number, number], turn: 0 },
      { id: "far", name: "Far", at: [2, -28] as [number, number], turn: 40 },
    ],
    stalls: [],
    background: [{ model: "guild-wall", at: [0, -46] as [number, number], turn: 0 }],
  };
  // 6 wide, 8 high, 3 deep.
  const box = [["wood", new BoxGeometry(6, 8, 3).translate(0, 4, 0)]] as const;
  const fronts = new Fronts(town, new Map(["near", "far", "guild-wall"].map((id) => [id, box])));

  it("means the one that is seen there, not the ground or the house behind it", () => {
    // On its front, and high up on it, where the ground lies far behind.
    expect(fronts.over([0, -41])?.id).toBe("near");
    expect(fronts.over([0, -33])?.id).toBe("near");
    expect(fronts.over([2, -26])?.id).toBe("far");
  });
  it("means the ground where no house is, and what stands behind a wall", () => {
    expect(fronts.over([0, -43])).toBeNull();
    expect(fronts.over([9, -40])).toBeNull();
    expect(fronts.over([0, -15])).toBeNull();
  });
});
