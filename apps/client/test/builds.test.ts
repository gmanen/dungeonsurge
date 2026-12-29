import { describe, expect, it } from "vitest";
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  MeshBasicMaterial,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import { FOLK_BUILDS, FOLK_FACES, loadCity } from "@dungeonsurge/content";
import { KIT_BUILDS, rebuild, type KitBuild } from "../src/scene/models/builds.ts";
import { KIT_CROWD } from "../src/scene/models/kit.ts";

/** A body of a few joints as the shared file has them, and one surface for clothes, skin and hair each. */
function somebody() {
  const scene = new Group();
  const bones: Record<string, Bone> = {};
  const add = (name: string, parent: string | null, x: number, y: number, z: number): void => {
    const bone = new Bone();
    bone.name = name;
    (parent ? bones[parent]! : scene).add(bone);
    scene.updateMatrixWorld(true);
    bone.position.copy(bone.parent!.worldToLocal(new Vector3(x, y, z)));
    scene.updateMatrixWorld(true);
    bones[name] = bone;
  };
  add("hips", null, 0, 0.955, 0);
  add("chest", "hips", 0, 1.12, 0);
  add("neck", "chest", 0, 1.405, -0.018);
  add("head", "neck", 0, 1.452, -0.012);
  add("leftUpperArm", "chest", 0.143, 1.336, -0.008);
  add("leftHand", "leftUpperArm", 0.618, 1.336, -0.004);
  const skeleton = new Skeleton(Object.values(bones));
  /** Points, each held by one bone. */
  const surface = (name: string, points: Array<[string, number, number, number]>): SkinnedMesh => {
    const geometry = new BufferGeometry();
    const at = points.flatMap(([, ...p]) => p);
    const names = Object.keys(bones);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    geometry.setAttribute(
      "normal",
      new BufferAttribute(new Float32Array(points.flatMap(() => [0, 0, 1])), 3),
    );
    geometry.setAttribute(
      "skinIndex",
      new BufferAttribute(new Uint16Array(points.flatMap(([b]) => [names.indexOf(b), 0, 0, 0])), 4),
    );
    geometry.setAttribute(
      "skinWeight",
      new BufferAttribute(new Float32Array(points.flatMap(() => [1, 0, 0, 0])), 4),
    );
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial({ name }));
    scene.add(mesh);
    mesh.bind(skeleton);
    return mesh;
  };
  const clothes = surface("outfit:town:shirt", [
    ["chest", 0, 1.04, 0.12],
    ["chest", 0.15, 1.04, 0],
    ["leftHand", 0.62, 1.336, 0],
  ]);
  const hair = surface("hair:elder", [
    ["head", 0, 1.7, 0],
    ["head", 0.09, 1.6, 0.05],
    ["head", 0, 1.35, 0.1],
  ]);
  return { scene, bones, clothes, hair };
}

const place = (mesh: SkinnedMesh, i: number): Vector3 =>
  new Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position") as BufferAttribute, i);
const drawn = (mesh: SkinnedMesh, i: number): Vector3 =>
  mesh.applyBoneTransform(i, place(mesh, i)).clone();
const joint = (bone: Bone): Vector3 => bone.getWorldPosition(new Vector3());

describe("the builds of people in the street", () => {
  it("are those the data may name, and so are their heads", () => {
    expect([...KIT_BUILDS]).toEqual([...FOLK_BUILDS]);
    expect([...KIT_CROWD]).toEqual([...FOLK_FACES]);
  });

  it.each([...KIT_BUILDS, "slender"] as const)(
    "%s: at rest everything is drawn where its points are",
    (build: KitBuild) => {
      const { scene, clothes, hair } = somebody();
      rebuild(scene, build);
      for (const mesh of [clothes, hair])
        for (let i = 0; i < 3; i++)
          expect(drawn(mesh, i).distanceTo(place(mesh, i))).toBeLessThan(1e-5);
    },
  );

  it.each([...KIT_BUILDS, "slender"] as const)(
    "%s: the head keeps its shape and its place on its joint",
    (build) => {
      const { scene, bones, hair } = somebody();
      const from = [0, 1, 2].map((i) => place(hair, i).sub(joint(bones.head!)));
      rebuild(scene, build);
      from.forEach((was, i) =>
        expect(place(hair, i).sub(joint(bones.head!)).distanceTo(was)).toBeLessThan(1e-5),
      );
    },
  );

  it("somebody broad has a belly and wider sides, and arms further out", () => {
    const { scene, bones, clothes } = somebody();
    const [belly, side, hand] = [0, 1, 2].map((i) => place(clothes, i)) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    const wrist = joint(bones.leftHand!);
    rebuild(scene, "broad");
    expect(place(clothes, 0).z).toBeGreaterThan(belly.z + 0.05);
    expect(place(clothes, 1).x).toBeGreaterThan(side.x + 0.02);
    const out = place(clothes, 2).x - hand.x;
    expect(out).toBeGreaterThan(0.02);
    // The hand goes along with its joint.
    expect(joint(bones.leftHand!).x - wrist.x).toBeCloseTo(out, 3);
    expect(joint(bones.head!).toArray()).toEqual(
      [0, 1.452, -0.012].map((v) => expect.closeTo(v, 5)),
    );
  });

  it("a slender cut takes from the waist and leaves head and hips where they are", () => {
    const { scene, bones, clothes } = somebody();
    const side = place(clothes, 1);
    const [head, hips] = [joint(bones.head!), joint(bones.hips!)];
    rebuild(scene, "slender");
    expect(place(clothes, 1).x).toBeLessThan(side.x - 0.01);
    expect(joint(bones.head!).distanceTo(head)).toBeLessThan(1e-5);
    expect(joint(bones.hips!).distanceTo(hips)).toBeLessThan(1e-5);
  });

  it("somebody stooped carries the head lower and before the hips", () => {
    const { scene, bones } = somebody();
    const was = joint(bones.head!);
    rebuild(scene, "stooped");
    expect(joint(bones.head!).z).toBeGreaterThan(was.z + 0.1);
    expect(joint(bones.head!).y).toBeLessThan(was.y - 0.03);
    expect(joint(bones.hips!).z).toBeCloseTo(0, 5);
  });

  it("nobody in the town stands beside a double", () => {
    const { folk } = loadCity();
    const still = folk.filter((f) => !f.way);
    for (const [i, a] of still.entries())
      for (const b of still.slice(i + 1)) {
        if (Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 5) continue;
        const same = a.face === b.face && a.build === b.build && a.wears === b.wears;
        expect(same && a.colors.hair === b.colors.hair, `${a.id} and ${b.id}`).toBe(false);
      }
  });
});

it("a surface keeps the side it faces, also where rounding made its normal a little too long", () => {
  const { scene, clothes } = somebody();
  // As the files have them: whole steps of 1/32767, here each up to one step longer than it should be.
  const many = 4000;
  const one = 32767;
  const steps = Array.from({ length: many }, (_, i) => {
    const y = (i - many / 2) * 8;
    return [0, y, Math.min(one, Math.ceil(Math.sqrt(one ** 2 - y ** 2)))];
  });
  const at = steps.flatMap(() => [0, 1.1, 0.1]);
  clothes.geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  clothes.geometry.setAttribute(
    "normal",
    new BufferAttribute(new Int16Array(steps.flat()), 3, true),
  );
  rebuild(scene, {
    base: "male",
    head: 1,
    weight: 1,
    muscle: 0,
    shoulders: 0,
    waist: 0,
    hips: 0,
    bust: 0,
  });
  const { normal } = clothes.geometry.attributes;
  const turned = steps.filter((_, i) => normal!.getZ(i) < 0);
  expect(turned).toEqual([]);
});
