/**
 * Makes a loaded figure cheaper to draw, without a visible change. The kit's
 * files give every part (body, ears, face, hair, clothes) a skin of its own,
 * which three.js would work out and send to the graphics chip part by part,
 * each frame, though they hang on the same bones.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  Matrix4,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Bone,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from "three";
import { CEL, type CelKind } from "../cel.ts";

/**
 * What figures are spared; the stage decides. `lists`: they are drawn from their short lists of triangles; `shadows`: their
 * shadows are; `figures`: they also go without fine relief and grain, and hair and cloth swing every other frame.
 */
export const thrift = { figures: false, lists: false, shadows: false };

/** Up to this many pixels high on the screen, nobody can tell a person drawn from the short lists from a whole one. */
const FAR = 240;

/**
 * Whether people `high` pixels tall are drawn from their short lists. `was`: whether they are now; a little room between
 * the two keeps them from changing back and forth at one size.
 */
export const fromAfar = (high: number, was: boolean): boolean => high < (was ? FAR * 1.1 : FAR);

/** The short list of a surface's triangles, over the same points (tools/kit/far.mjs). */
const farOf = (geometry: BufferGeometry): BufferAttribute | null =>
  geometry.userData.far instanceof BufferAttribute ? geometry.userData.far : null;

/** Lets these surfaces change between their whole and their short list. Call what comes back each frame. */
export function thrifty(meshes: readonly SkinnedMesh[]): () => void {
  const lists = new Map<BufferGeometry, { whole: BufferAttribute; far: BufferAttribute }>();
  for (const mesh of meshes) {
    const { geometry } = mesh;
    const far = farOf(geometry);
    if (!far || !geometry.index) continue;
    // Another who looks the same may have it on its short list just now.
    const whole = (geometry.userData.whole ??= geometry.index) as BufferAttribute;
    lists.set(geometry, { whole, far });
    if (!mesh.castShadow) continue;
    mesh.onBeforeShadow = () => {
      if (thrift.shadows) geometry.index = far;
    };
    mesh.onAfterShadow = () => {
      geometry.index = lists.get(geometry)![thrift.lists ? "far" : "whole"];
    };
  }
  return () => {
    for (const [geometry, { whole, far }] of lists) geometry.index = thrift.lists ? far : whole;
  };
}

/**
 * For a figure that lies still: its bones are worked out and sent to the
 * graphics chip once more, then never again until `wake`.
 */
export function stillness(meshes: readonly SkinnedMesh[]): { keep(): void; wake(): void } {
  const skeletons = new Set(meshes.map((mesh) => mesh.skeleton));
  let still = false;
  return {
    keep() {
      if (still) return;
      still = true;
      for (const skeleton of skeletons) {
        skeleton.update();
        skeleton.update = () => {};
      }
    },
    wake() {
      if (!still) return;
      still = false;
      for (const skeleton of skeletons) skeleton.update = Skeleton.prototype.update;
    },
  };
}

/**
 * Whether two rests of a bone count as one. Every hairstyle was made on the head of one face, and those differ by up to 0.6
 * millimetres: nobody sees that, but hair with a skeleton of its own is not drawn as one with the clothes (`joinParts`), and
 * then their metal has neither its relief nor its light. A mouth lies further off, and keeps its own.
 */
const near = (a: Matrix4, b: Matrix4): boolean =>
  a.elements.every((v, i) => Math.abs(v - (b.elements[i] as number)) < 8e-4);

/** Binds every part to one skeleton that holds the bones of all. Parts that rest differently on a bone keep their own. */
export function shareSkeleton(root: Object3D): void {
  const meshes: SkinnedMesh[] = [];
  root.traverse((o) => {
    if (o instanceof SkinnedMesh) meshes.push(o);
  });
  const bones: Bone[] = [];
  const rests: Matrix4[] = [];
  const places = new Map<Bone, number>();
  const joining: Array<{ mesh: SkinnedMesh; own: Skeleton; to: number[] }> = [];
  for (const mesh of meshes) {
    const own = mesh.skeleton;
    const agrees = own.bones.every((bone, i) => {
      const at = places.get(bone);
      return at === undefined || near(rests[at] as Matrix4, own.boneInverses[i] as Matrix4);
    });
    if (!agrees) continue;
    const to = own.bones.map((bone, i) => {
      let at = places.get(bone);
      if (at === undefined) {
        at = bones.length;
        bones.push(bone);
        rests.push(own.boneInverses[i] as Matrix4);
        places.set(bone, at);
      }
      return at;
    });
    joining.push({ mesh, own, to });
  }
  if (joining.length < 2) return;
  const shared = new Skeleton(bones, rests);
  const done = new Set<BufferAttribute>();
  for (const { mesh, own, to } of joining) {
    const index = mesh.geometry.getAttribute("skinIndex");
    if (!done.has(index as BufferAttribute)) {
      const moved = new Uint16Array(index.count * 4);
      for (let i = 0; i < index.count; i++)
        for (let k = 0; k < 4; k++) moved[i * 4 + k] = to[index.getComponent(i, k)] ?? 0;
      const attribute = new BufferAttribute(moved, 4);
      done.add(attribute);
      mesh.geometry.setAttribute("skinIndex", attribute);
    }
    mesh.bind(shared, mesh.bindMatrix);
    own.dispose();
  }
}

/** For a mesh that is never culled: three.js would work out where its middle is point by point the first time it shows. */
export function unculled(mesh: SkinnedMesh): void {
  mesh.frustumCulled = false;
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  mesh.boundingSphere = mesh.geometry.boundingSphere;
}

/**
 * Parts a figure's skins from its bones: `frame` holds a model, bones and
 * skins together. The skins go to a group beside it, which stands the same.
 * What is left has nothing to draw, so three.js need not look through its
 * hundreds of bones, nor place them a second time: `placed` does that, once
 * a frame, after they have been turned.
 */
export function bonesApart(frame: Object3D): { skins: Group; placed(): void } {
  const skins = new Group();
  skins.position.copy(frame.position);
  skins.quaternion.copy(frame.quaternion);
  skins.scale.copy(frame.scale);
  const outer: SkinnedMesh[] = [];
  frame.updateWorldMatrix(true, true);
  frame.traverse((o) => {
    if (o instanceof SkinnedMesh && !(o.parent instanceof SkinnedMesh)) outer.push(o);
  });
  frame.parent?.add(skins);
  skins.updateWorldMatrix(true, false);
  for (const mesh of outer) skins.attach(mesh);
  frame.visible = false;
  const place = frame.updateMatrixWorld.bind(frame);
  const stood = new Matrix4();
  const placed = (): void => {
    if (frame.parent) stood.copy(frame.parent.matrixWorld);
    place(true);
  };
  // Set down somewhere else since: the bones go along.
  frame.updateMatrixWorld = () => {
    if (frame.parent && !stood.equals(frame.parent.matrixWorld)) placed();
  };
  return {
    skins,
    placed() {
      frame.parent?.updateWorldMatrix(true, false);
      placed();
    },
  };
}

/** Pictures lie this far apart on the sheet, their edges drawn on in between, and start at whole steps of it, so that they shrink as they did alone. */
const GAP = 16;

export interface Place {
  x: number;
  y: number;
}

/** Where pictures go on one sheet: the widest first, the others beside each other below. */
export function sheetOf(sizes: ReadonlyArray<{ width: number; height: number }>): {
  width: number;
  height: number;
  places: Place[];
} {
  const up = (v: number): number => Math.ceil(v / GAP) * GAP;
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]!.width - sizes[a]!.width || a - b);
  const places: Place[] = sizes.map(() => ({ x: 0, y: 0 }));
  // As wide as the widest, or as two or three small ones that follow it.
  const widest = sizes[order[0] as number]?.width ?? 0;
  const rest = order.slice(1).reduce((sum, i) => sum + up(sizes[i]!.width) + GAP, 0);
  const width = up(Math.max(widest, Math.min(rest, widest * 1.25))) + 2 * GAP;
  let [x, y, row] = [GAP, GAP, 0];
  for (const i of order) {
    const size = sizes[i]!;
    if (x > GAP && x + size.width + GAP > width) {
      x = GAP;
      y += up(row) + GAP;
      row = 0;
    }
    places[i] = { x, y };
    x += up(size.width) + GAP;
    row = Math.max(row, size.height);
  }
  return { width, height: y + up(row) + GAP, places };
}

const NUMBERS = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["skinWeight", 4],
  ["_hull", 3],
] as const;

export interface Joined {
  map: CanvasTexture;
  /** How far the surface stands out at each point of the picture, where a part says so. */
  relief: CanvasTexture | null;
  /** One surface for each way of shading and of being seen from behind, with the part that lends its material. */
  surfaces: Array<{ lender: SkinnedMesh; geometry: BufferGeometry }>;
  /**
   * All of them, for one outline: `ink` says how dark and how wide it is at each point. Below 0 it is as wide, and lies farther back
   * (shade.ts).
   */
  outline: BufferGeometry;
}

/**
 * Which triangles of a part the outline goes round. Where it has no width its back would still be drawn dark: as the lining of a robe
 * (`ink=0.0` of `sheet` in tools/kit/mesh.py) it comes through the folds in front of it while somebody runs. Skin and hair keep
 * theirs, for there no width only means that it begins gently.
 */
export function outlined(
  kind: CelKind,
  geometry: BufferGeometry,
): (corners: readonly number[]) => boolean {
  const hull = geometry.getAttribute("_hull");
  if (!hull || (kind !== "cloth" && kind !== "gear")) return () => true;
  return (corners) => corners.some((i) => hull.getX(i) || hull.getY(i) || hull.getZ(i));
}

/**
 * Which points lie between the nose and the chin. Half turned, the lips and what is under the nose would each draw a piece of line
 * across the face; the outline there is only to be seen in front of what is behind the head. Null without a mouth that opens.
 */
function aroundMouth({ geometry, skeleton }: SkinnedMesh): ((i: number) => boolean) | null {
  const bone = skeleton.bones.findIndex((b) => b.name === "mouth");
  if (bone < 0) return null;
  const at = new Vector3().setFromMatrixPosition(skeleton.boneInverses[bone]!.clone().invert());
  const p = geometry.getAttribute("position");
  return (i) =>
    Math.abs(p.getX(i) - at.x) < 0.03 &&
    Math.abs(p.getY(i) - at.y) < 0.024 &&
    p.getZ(i) > at.z - 0.03;
}

/** Gives back at once what a picture holds. The browser counts it as next to nothing, and would keep it for long. */
export function putDown(image: unknown): void {
  if (image instanceof ImageBitmap) image.close();
  else if (image instanceof HTMLCanvasElement) image.width = image.height = 0;
}

/** Smaller than this a picture is not worth halving: the eyes are. */
const SMALL = 300;

/** Paints a picture anew at half its size, before it goes to the graphics chip. Places on it are shares of it, and stay. */
export function halve(texture: Texture): void {
  const image = texture.image as HTMLCanvasElement | ImageBitmap;
  if (image.width < SMALL) return;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width / 2);
  canvas.height = Math.round(image.height / 2);
  const pen = canvas.getContext("2d");
  if (!pen) return;
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  texture.image = canvas;
  // One from the file is closed with the others that nobody wears.
  if (image instanceof HTMLCanvasElement) putDown(image);
}

/**
 * Puts the solid parts of a figure on one picture and into one set of points.
 * Null where that cannot be done without a change: a picture that repeats, or
 * a part unlike the others.
 */
export function joinParts(
  parts: ReadonlyArray<{ mesh: SkinnedMesh; kind: CelKind }>,
): Joined | null {
  if (parts.length < 2) return null;
  const first = parts[0]!.mesh;
  for (const { mesh } of parts) {
    const { map } = mesh.material as MeshStandardMaterial;
    const { attributes, index, groups } = mesh.geometry;
    if (!map?.image || !index || groups.length > 1) return null;
    if (mesh.skeleton !== first.skeleton || !mesh.bindMatrix.equals(first.bindMatrix)) return null;
    mesh.updateMatrix();
    if (!mesh.matrix.equals(first.matrix) || mesh.parent !== first.parent) return null;
    if (!attributes.skinIndex || NUMBERS.some(([name]) => !attributes[name])) return null;
    const uv = attributes.uv as BufferAttribute;
    for (let i = 0; i < uv.count; i++)
      if (uv.getX(i) < 0 || uv.getX(i) > 1 || uv.getY(i) < 0 || uv.getY(i) > 1) return null;
  }

  // --- one picture --------------------------------------------------------------
  const maps = parts.map(({ mesh }) => (mesh.material as MeshStandardMaterial).map!);
  const images = maps.map((m) => m.image as HTMLCanvasElement);
  const { width, height, places } = sheetOf(images);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
  pen.imageSmoothingEnabled = false;
  images.forEach((image, i) => {
    const { x, y } = places[i]!;
    const { width: w, height: h } = image;
    const half = GAP / 2;
    pen.drawImage(image, 0, 0, 1, h, x - half, y, half, h);
    pen.drawImage(image, w - 1, 0, 1, h, x + w, y, half, h);
    pen.drawImage(image, 0, 0, w, 1, x, y - half, w, half);
    pen.drawImage(image, 0, h - 1, w, 1, x, y + h, w, half);
    pen.drawImage(image, x, y);
  });
  const map = new CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = maps[0]!.anisotropy;

  // The relief lies on a smaller sheet, laid out alike.
  let relief: CanvasTexture | null = null;
  const reliefs = parts.map(({ mesh }) => (mesh.material as MeshStandardMaterial).normalMap);
  if (reliefs.some((r) => r !== null)) {
    const sheet = document.createElement("canvas");
    const share = 0.8;
    sheet.width = Math.round(width * share);
    sheet.height = Math.round(height * share);
    const chalk = sheet.getContext("2d") as CanvasRenderingContext2D;
    chalk.fillStyle = "#808080";
    chalk.fillRect(0, 0, sheet.width, sheet.height);
    chalk.scale(sheet.width / width, sheet.height / height);
    reliefs.forEach((r, i) => {
      if (!r) return;
      const { x, y } = places[i]!;
      chalk.drawImage(r.image as ImageBitmap, x, y, images[i]!.width, images[i]!.height);
      r.dispose();
    });
    relief = new CanvasTexture(sheet);
    relief.flipY = false;
    relief.anisotropy = map.anisotropy;
  }

  // --- one set of points ----------------------------------------------------------
  const count = parts.reduce((n, { mesh }) => n + mesh.geometry.getAttribute("position").count, 0);
  const all = new BufferGeometry();
  for (const [name, size] of NUMBERS) {
    const values = new Float32Array(count * size);
    let at = 0;
    parts.forEach(({ mesh }, p) => {
      const from = mesh.geometry.getAttribute(name);
      const { x, y } = places[p]!;
      const { width: w, height: h } = images[p]!;
      for (let i = 0; i < from.count; i++)
        for (let k = 0; k < size; k++) {
          const v = from.getComponent(i, k);
          values[at++] = name !== "uv" ? v : k === 0 ? (x + v * w) / width : (y + v * h) / height;
        }
    });
    all.setAttribute(name, new BufferAttribute(values, size));
  }
  const bones = new Uint16Array(count * 4);
  const ink = new Float32Array(count * 4);
  /** Each list of triangles twice: whole, and short. */
  const lists = (): [number[], number[]] => [[], []];
  const order = lists();
  const surface = new Map<string, { lender: SkinnedMesh; index: [number[], number[]] }>();
  let at = 0;
  for (const { mesh, kind } of parts) {
    const { geometry } = mesh;
    const own = geometry.getAttribute("skinIndex");
    const { line, width: wide } = CEL[kind];
    const lips = kind === "skin" ? aroundMouth(mesh) : null;
    for (let i = 0; i < own.count; i++) {
      for (let k = 0; k < 4; k++) bones[(at + i) * 4 + k] = own.getComponent(i, k);
      ink.set([...line, lips?.(i) ? -wide : wide], (at + i) * 4);
    }
    const alike = `${kind} ${(mesh.material as MeshStandardMaterial).side}`;
    const mine = surface.get(alike)?.index ?? lists();
    if (!surface.has(alike)) surface.set(alike, { lender: mesh, index: mine });
    const whole = geometry.index as BufferAttribute;
    const goesRound = outlined(kind, geometry);
    [whole, farOf(geometry) ?? whole].forEach((index, k) => {
      for (let i = 0; i < index.count; i += 3) {
        const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        for (const c of corners) mine[k]!.push(at + c);
        if (goesRound(corners)) for (const c of corners) order[k]!.push(at + c);
      }
    });
    at += own.count;
  }
  all.setAttribute("skinIndex", new BufferAttribute(bones, 4));
  all.computeBoundingSphere();
  const listed = (index: number[]): BufferAttribute =>
    new BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1);
  const only = ([whole, far]: [number[], number[]]): BufferGeometry => {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(all.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(listed(whole));
    if (far.length < whole.length) geometry.userData.far = listed(far);
    geometry.boundingSphere = all.boundingSphere;
    return geometry;
  };
  const surfaces = [...surface.values()].map(({ lender, index }) => ({
    lender,
    geometry: only(index),
  }));
  const outline = only(order);
  outline.setAttribute("ink", new BufferAttribute(ink, 4));
  for (const { mesh } of parts) mesh.geometry.dispose();
  for (const old of maps) old.dispose();
  // Those that were dyed were drawn for this alone. A picture from the file may be somebody else's too.
  for (const image of images) if (image instanceof HTMLCanvasElement) putDown(image);
  return { map, relief, surfaces, outline };
}
