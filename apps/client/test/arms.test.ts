import { Box3, Mesh, type BufferAttribute, type BufferGeometry, type Group } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { buildHeld, buildSheath } from "../src/scene/models/gear.ts";
import { thrift } from "../src/scene/models/joined.ts";
import { finchsBow, longbow, rhosynsBow, shortbow, wrensBow } from "../src/scene/models/bows.ts";
import { figureMaterials, PropBuilder } from "../src/scene/rig.ts";
import { createFogField } from "../src/scene/shade.ts";
import { createShaft } from "../src/scene/lamplight.ts";

const materials = figureMaterials({ fog: createFogField(createShaft()) }, "gear");
const parts = (group: Group): Mesh[] => {
  const all: Mesh[] = [];
  group.traverse((o) => void (o instanceof Mesh && all.push(o)));
  return all;
};
/** What is drawn of it now: how many triangles, and the room they take. */
const drawn = (mesh: Mesh): { count: number; room: Box3 } => {
  (mesh.onBeforeRender as () => void)();
  const { drawRange } = mesh.geometry as BufferGeometry;
  const at = mesh.geometry.getAttribute("position") as BufferAttribute;
  const some = at.array.slice(drawRange.start * 3, (drawRange.start + drawRange.count) * 3);
  return { count: drawRange.count / 3, room: new Box3().setFromArray(some) };
};

describe("forged arms", () => {
  afterEach(() => void (thrift.lists = false));

  /** A bow without its string and arrow, which have one list. */
  const wood = (make: (p: PropBuilder, trim: string) => void): Group => {
    const p = new PropBuilder();
    make(p, "#c84");
    return p.build(materials);
  };
  const made: ReadonlyArray<readonly [string, Group | null | undefined]> = [
    ["Dame Ysolt's hammer", buildHeld("hammer", "#c84", materials, "ysolt")?.group],
    ["Ser Aldric's sword", buildHeld("sword", "#c84", materials, "aldric")?.group],
    ["Ser Aldric's sheath", buildSheath("sword", materials, "aldric")],
    ["Ser Aldric's shield", buildHeld("tower-shield", "#c84", materials, "aldric")?.group],
    ["a soldier's sword", buildHeld("sword", "#c84", materials)?.group],
    ["a soldier's sheath", buildSheath("sword", materials)],
    ["a shield of boards", buildHeld("round-shield", "#c84", materials)?.group],
    ["Dorn's shield", buildHeld("round-shield", "#c84", materials, "dorn")?.group],
    ["Sister Elin's shield", buildHeld("round-shield", "#c84", materials, "elin")?.group],
    ["Maren's shield", buildHeld("round-shield", "#c84", materials, "maren")?.group],
    ["Odo's shield", buildHeld("round-shield", "#c84", materials, "odo")?.group],
    ["Brother Tomas's shield", buildHeld("tower-shield", "#c84", materials, "tomas")?.group],
    ["a spear", buildHeld("spear", "#c84", materials)?.group],
    ["Veska's spear", buildHeld("spear", "#c84", materials, "veska")?.group],
    ["a greatsword", buildHeld("greatsword", "#c84", materials)?.group],
    ["a mace", buildHeld("mace", "#c84", materials)?.group],
    ["Orwen's staff", buildHeld("staff", "#c84", materials, "orwen")?.group],
    ["an ice staff", buildHeld("ice-staff", "#c84", materials)?.group],
    ["a holy staff", buildHeld("holy-staff", "#c84", materials)?.group],
    ["throwing knives", buildHeld("throwing-knives", "#c84", materials)?.group],
    ["the pouch of throwing knives", buildSheath("throwing-knives", materials)],
    ["a wand", buildHeld("wand", "#c84", materials)?.group],
    ["a short bow", wood(shortbow)],
    ["a long bow", wood(longbow)],
    ["Finch's bow", wood(finchsBow)],
    ["Wren's bow", wood(wrensBow)],
    ["Rhosyn's bow", wood(rhosynsBow)],
    ["a dagger", buildHeld("dagger", "#c84", materials)?.group],
    ["a dagger's sheath", buildSheath("dagger", materials)],
    ["Pim's dagger", buildHeld("dagger", "#c84", materials, "pim")?.group],
    ["Pim's sheath", buildSheath("dagger", materials, "pim")],
  ];

  it.each(made)("%s has a short list that takes the same room", (_, group) => {
    const meshes = parts(group as Group);
    expect(meshes.length).toBeGreaterThan(1);
    for (const mesh of meshes) {
      thrift.lists = false;
      const whole = drawn(mesh);
      thrift.lists = true;
      const short = drawn(mesh);
      expect(short.count).toBeGreaterThan(100);
      expect(short.count).toBeLessThanOrEqual(1200);
      expect(short.count).toBeLessThan(whole.count * 0.6);
      // Rivets stand out by up to a centimetre and a half; the short list leaves them out.
      for (const end of ["min", "max"] as const)
        expect(short.room[end].distanceTo(whole.room[end])).toBeLessThan(0.02);
    }
  });
});
