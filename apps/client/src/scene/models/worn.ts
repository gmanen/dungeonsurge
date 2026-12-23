/**
 * Props shaped in Blender (`tools/props/build.py`): uneven boards, beaten
 * iron, sagging shelves, used books. One file holds them all, a mesh for
 * every matter of every prop, named `prop:matter`; their colours already hold
 * the dirt and the shade in their corners. They are drawn with the same
 * materials as everything else.
 */
import { BufferAttribute, BufferGeometry } from "three";
import type { Matter } from "./scenery.ts";

export type WornParts = ReadonlyArray<readonly [Matter, BufferGeometry]>;

interface Json {
  meshes: Array<{
    name: string;
    primitives: Array<{ attributes: Record<string, number>; indices: number }>;
  }>;
  accessors: Array<{ bufferView: number; componentType: number; count: number; type: string }>;
  bufferViews: Array<{ byteOffset: number; byteStride?: number }>;
}

/** How each kind of number is read, and what it is divided by when it stands for a share. */
const NUMBERS: Record<number, [size: number, read: keyof DataView, whole: number]> = {
  5120: [1, "getInt8", 127],
  5123: [2, "getUint16", 65535],
  5125: [4, "getUint32", 1],
  5126: [4, "getFloat32", 1],
};

const WIDE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3 };

/** The props in a file, by name. */
export function readWorn(file: ArrayBuffer): Map<string, WornParts> {
  const view = new DataView(file);
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as Json;
  const start = 20 + length + 8;
  const numbers = (index: number, share: boolean): Float32Array | Uint32Array => {
    const accessor = json.accessors[index]!;
    const { byteOffset, byteStride } = json.bufferViews[accessor.bufferView]!;
    const [size, read, whole] = NUMBERS[accessor.componentType]!;
    // Colours carry a fourth number that nothing uses.
    const wide = WIDE[accessor.type] ?? 3;
    const step = byteStride ?? wide * size;
    const out = share
      ? new Float32Array(accessor.count * wide)
      : new Uint32Array(accessor.count * wide);
    const get = (view[read] as (at: number, little: boolean) => number).bind(view);
    for (let i = 0; i < accessor.count; i++)
      for (let k = 0; k < wide; k++) {
        const n = get(start + byteOffset + i * step + k * size, true);
        out[i * wide + k] = share ? n / whole : n;
      }
    return out;
  };
  const props = new Map<string, Array<[Matter, BufferGeometry]>>();
  for (const { name, primitives } of json.meshes) {
    const [prop, matter] = name.split(":") as [string, Matter];
    const { attributes, indices } = primitives[0]!;
    const geometry = new BufferGeometry();
    for (const [attribute, from, wide] of [
      ["position", "POSITION", 3],
      ["normal", "NORMAL", 3],
      ["uv", "TEXCOORD_0", 2],
      ["color", "COLOR_0", 3],
    ] as const)
      geometry.setAttribute(
        attribute,
        new BufferAttribute(numbers(attributes[from]!, true) as Float32Array, wide),
      );
    geometry.setIndex(new BufferAttribute(numbers(indices, false) as Uint32Array, 1));
    const parts = props.get(prop);
    if (parts) parts.push([matter, geometry]);
    else props.set(prop, [[matter, geometry]]);
  }
  return props;
}

let props: Map<string, WornParts> | null = null;
let settled = false;
let coming: Promise<void> | null = null;

/** Fetches the props once for the whole page. Resolves when they are there, or known not to come. */
export function loadWorn(): Promise<void> {
  return (coming ??= fetch("./props/worn.glb")
    .then(async (answer) => {
      if (!answer.ok) throw new Error("no shaped props");
      props = readWorn(await answer.arrayBuffer());
    })
    .catch((error: unknown) => console.warn("Some props stay away:", error))
    .finally(() => (settled = true)));
}

/** Whether nothing more will come. */
export const wornLoaded = (): boolean => settled;

/** The parts of a prop, or none while the file is not there. */
export const wornParts = (name: string): WornParts => props?.get(name) ?? [];
