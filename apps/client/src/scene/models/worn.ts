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

interface Head {
  /** How many steps a unit has, for each of a corner's numbers: position, normal, uv, root of the colour. */
  steps: number[];
  meshes: Array<{ name: string; corners: number; index: number; low: number[] }>;
}

const PARTS = [
  ["position", 3],
  ["normal", 3],
  ["uv", 2],
  ["color", 3],
] as const;

/** The props in an unpacked file, by name. `tools/props/pack.py` tells how it is written. */
export function readWorn(file: ArrayBuffer): Map<string, WornParts> {
  const bytes = new Uint8Array(file);
  const length = new DataView(file).getUint32(0, true);
  const { steps, meshes } = JSON.parse(
    new TextDecoder().decode(bytes.subarray(4, 4 + length)),
  ) as Head;
  let at = 4 + length;
  const props = new Map<string, Array<[Matter, BufferGeometry]>>();
  for (const { name, corners, index, low } of meshes) {
    const [prop, matter] = name.split(":") as [string, Matter];
    const geometry = new BufferGeometry();
    const triangles = new Uint32Array(index);
    let next = 0;
    for (let i = 0; i < index; i++) {
      const corner = next - (bytes[at + i]! | (bytes[at + index + i]! << 8));
      if (corner === next) next++;
      triangles[i] = corner;
    }
    at += 2 * index;
    let column = 0;
    for (const [part, wide] of PARTS) {
      const out = new Float32Array(corners * wide);
      for (let k = 0; k < wide; k++, column++) {
        const from = low[column]!;
        const step = 1 / steps[column]!;
        let whole = 0;
        for (let i = 0; i < corners; i++) {
          const v = bytes[at + i]! | (bytes[at + corners + i]! << 8);
          whole += v & 1 ? -(v + 1) / 2 : v / 2;
          const n = from + whole * step;
          out[i * wide + k] = part === "color" ? n * n : n;
        }
        at += 2 * corners;
      }
      geometry.setAttribute(part, new BufferAttribute(out, wide));
    }
    geometry.setIndex(new BufferAttribute(triangles, 1));
    const parts = props.get(prop);
    if (parts) parts.push([matter, geometry]);
    else props.set(prop, [[matter, geometry]]);
  }
  return props;
}

/** The packed data in the file: the one buffer of a glTF file without anything else in it. */
export function packedIn(file: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const length = new DataView(file).getUint32(12, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as {
    buffers: [{ byteLength: number }];
  };
  return new Uint8Array(file, 28 + length, head.buffers[0].byteLength);
}

let props: Map<string, WornParts> | null = null;
let settled = false;
let coming: Promise<void> | null = null;

/** Every prop of one of these files. */
export async function fetchWorn(url: string): Promise<Map<string, WornParts>> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`no shaped props at ${url}`);
  const packed = new Blob([packedIn(await answer.arrayBuffer())]);
  const plain = packed.stream().pipeThrough(new DecompressionStream("deflate"));
  return readWorn(await new Response(plain).arrayBuffer());
}

/** Fetches the props once for the whole page. Resolves when they are there, or known not to come. */
export function loadWorn(): Promise<void> {
  return (coming ??= fetchWorn("./props/worn.glb")
    .then((all) => void (props = all))
    .catch((error: unknown) => console.warn("Some props stay away:", error))
    .finally(() => (settled = true)));
}

/** Whether nothing more will come. */
export const wornLoaded = (): boolean => settled;

/** The parts of a prop, or none while the file is not there. */
export const wornParts = (name: string): WornParts => props?.get(name) ?? [];
