import { readdirSync, readFileSync } from "node:fs";
import { unsqueeze } from "../src/scene/models/squeezed.ts";
import { expect, test } from "vitest";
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
import {
  bonesApart,
  fromAfar,
  outlined,
  shareSkeleton,
  sheetOf,
} from "../src/scene/models/joined.ts";

/** A point one unit up, on the last of these bones. */
function part(bones: Bone[]): SkinnedMesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 1, 0]), 3));
  geometry.setAttribute(
    "skinIndex",
    new BufferAttribute(new Uint16Array([bones.length - 1, 0, 0, 0]), 4),
  );
  geometry.setAttribute("skinWeight", new BufferAttribute(new Float32Array([1, 0, 0, 0]), 4));
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.bind(new Skeleton(bones), mesh.matrixWorld);
  return mesh;
}

function figure() {
  const [hips, arm, leg] = [new Bone(), new Bone(), new Bone()] as const;
  hips.add(arm, leg);
  arm.position.x = 1;
  leg.position.x = -1;
  const frame = new Group();
  frame.add(hips);
  frame.updateMatrixWorld(true);
  const parts = [part([hips, arm]), part([leg]), part([arm, leg])];
  frame.add(...parts);
  return { frame, hips, arm, leg, parts };
}

const at = (mesh: SkinnedMesh): number[] => {
  mesh.skeleton.update();
  const v = mesh.getVertexPosition(0, new Vector3()).applyMatrix4(mesh.matrixWorld);
  return v.toArray().map((n) => Math.round(n * 1e4) / 1e4 + 0);
};

test("parts that share a skeleton move as they did with their own", () => {
  const poses = [false, true].map((shared) => {
    const { frame, hips, arm, leg, parts } = figure();
    if (shared) shareSkeleton(frame);
    expect(new Set(parts.map((p) => p.skeleton)).size).toBe(shared ? 1 : 3);
    hips.position.y = 0.5;
    arm.rotation.z = 0.7;
    leg.rotation.x = -0.4;
    frame.updateMatrixWorld(true);
    return parts.map(at);
  });
  expect(poses[1]).toEqual(poses[0]);
});

test("a part that rests differently on a bone keeps its own skeleton", () => {
  const { frame, arm, parts } = figure();
  arm.position.x = 3;
  arm.updateMatrixWorld(true);
  const odd = part([arm]);
  frame.add(odd);
  shareSkeleton(frame);
  expect(odd.skeleton).not.toBe(parts[0]!.skeleton);
  expect(parts[1]!.skeleton).toBe(parts[0]!.skeleton);
});

test("less than a millimetre is no other rest, or the player's hair would not be drawn as one with the clothes", () => {
  const { frame, arm, parts } = figure();
  arm.position.x += 0.0006;
  arm.updateMatrixWorld(true);
  const hair = part([arm]);
  frame.add(hair);
  shareSkeleton(frame);
  expect(hair.skeleton).toBe(parts[0]!.skeleton);
});

test("skins beside the bones stand where they stood, and go along when the figure is moved", () => {
  const { frame, arm, parts } = figure();
  const root = new Group();
  root.add(frame);
  frame.scale.setScalar(2);
  const apart = bonesApart(frame);
  arm.rotation.z = 0.7;
  apart.placed();
  root.updateMatrixWorld();
  const before = at(parts[0]!);
  // The point rested at (0, 1), one to the left of its bone; all is twice as large.
  expect(before[0]).toBeCloseTo(2 * (1 - Math.cos(0.7) - Math.sin(0.7)));
  root.position.x = 5;
  root.updateMatrixWorld();
  const after = at(parts[0]!);
  expect(after[0]).toBeCloseTo((before[0] as number) + 5);
  expect(after[1]).toBeCloseTo(before[1] as number);
});

test("cloth whose outline has no width is not drawn dark behind the cloth in front of it", () => {
  const geometry = new BufferGeometry();
  const hull = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
  geometry.setAttribute("_hull", new BufferAttribute(new Float32Array(hull), 3));
  expect(outlined("gear", geometry)([0, 1, 2])).toBe(false);
  expect(outlined("gear", geometry)([1, 2, 3])).toBe(true);
  // At the root of a lock and round the lips it only begins gently.
  expect(outlined("hair", geometry)([0, 1, 2])).toBe(true);
  expect(outlined("skin", geometry)([0, 1, 2])).toBe(true);
});

test("pictures on a sheet lie inside it and clear of each other", () => {
  const sizes = [512, 256, 512, 1280].map((s) => ({ width: s, height: s }));
  const { width, height, places } = sheetOf(sizes);
  places.forEach((a, i) => {
    const s = sizes[i]!;
    expect(a.x % 16 || a.y % 16).toBe(0);
    expect(a.x + s.width + 16).toBeLessThanOrEqual(width);
    expect(a.y + s.height + 16).toBeLessThanOrEqual(height);
    places.slice(i + 1).forEach((b, k) => {
      const t = sizes[i + 1 + k]!;
      const clear =
        a.x + s.width + 16 <= b.x ||
        b.x + t.width + 16 <= a.x ||
        a.y + s.height + 16 <= b.y ||
        b.y + t.height + 16 <= a.y;
      expect(clear).toBe(true);
    });
  });
  // No more room than half again what is on it.
  const used = sizes.reduce((n, s) => n + s.width * s.height, 0);
  expect(width * height).toBeLessThan(used * 1.5);
});

test("every character file has a short list of triangles for its large parts", async () => {
  const folder = new URL("../public/characters/", import.meta.url);
  for (const name of readdirSync(folder).filter((n) => n.endsWith(".glb"))) {
    const file = await unsqueeze(new Uint8Array(readFileSync(new URL(name, folder))).buffer);
    const length = new DataView(file).getUint32(12, true);
    const { accessors, meshes } = JSON.parse(
      new TextDecoder().decode(new Uint8Array(file, 20, length)),
    ) as {
      accessors: Array<{ count: number }>;
      meshes: Array<{ primitives: Array<{ indices: number; extras?: { far?: number } }> }>;
    };
    const short = meshes.flatMap((m) => m.primitives).filter((p) => p.extras?.far !== undefined);
    expect(short.length, name).toBeGreaterThan(0);
    for (const { indices, extras } of short)
      expect(accessors[extras!.far!]!.count, name).toBeLessThan(accessors[indices]!.count);
  }
}, 30_000);

test("people are drawn whole only when they are large on the screen", () => {
  expect(fromAfar(100, false)).toBe(true);
  expect(fromAfar(400, true)).toBe(false);
  // At one size in between they stay as they are.
  expect(fromAfar(250, true)).toBe(true);
  expect(fromAfar(250, false)).toBe(false);
});
