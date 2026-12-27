/**
 * Props shaped in Blender (`tools/props/build.py`): uneven boards, beaten
 * iron, sagging shelves, used books. A few files hold them (`wornFiles.json`
 * says which holds what), and a place fetches those it needs: a mesh for
 * every matter of every prop, named `prop:matter`; their colours already hold
 * the dirt and the shade in their corners. They are drawn with the same
 * materials as everything else.
 */
import { BufferAttribute, BufferGeometry } from "three";
import { fetchFile, hurry } from "../../files.ts";
import type { Matter } from "./scenery.ts";
import FILES from "./wornFiles.json" with { type: "json" };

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

/** Where a file of shaped props is. */
export const propsUrl = (file: string): string => `./props/${file}.glb`;

/** Every prop of one of these files. */
export async function fetchWorn(file: string): Promise<Map<string, WornParts>> {
  const packed = new Blob([packedIn(await fetchFile(propsUrl(file)))]);
  const plain = packed.stream().pipeThrough(new DecompressionStream("deflate"));
  return readWorn(await new Response(plain).arrayBuffer());
}

const fileOf = new Map(
  Object.entries(FILES).flatMap(([file, names]) => names.map((name) => [name, file] as const)),
);
const props = new Map<string, WornParts>();
/** The files asked for: each is fetched once for the whole page. */
const files = new Map<string, Promise<void>>();
const settled = new Set<string>();
/** Those that the place on screen has asked for. */
const needed = new Set<string>();

function want(name: string): void {
  const file = fileOf.get(name);
  if (file === undefined) return;
  needed.add(file);
  if (files.has(file)) return hurry(propsUrl(file));
  files.set(
    file,
    fetchWorn(file)
      .then((all) => all.forEach((parts, prop) => props.set(prop, parts)))
      .catch((error: unknown) => console.warn("Some props stay away:", error))
      .finally(() => void settled.add(file)),
  );
}

/** Another place is built now: what the last one lacked is not waited for any more. */
export const newPlace = (): void => needed.clear();

/** Fetches these props. Resolves when all that this place has asked for are there, or known not to come. */
export async function loadWorn(names: Iterable<string> = []): Promise<void> {
  for (const name of names) want(name);
  await Promise.all([...needed].map((file) => files.get(file)));
}

/** Whether nothing more will come of what this place has asked for. */
export const wornLoaded = (): boolean => [...needed].every((file) => settled.has(file));

/** The parts of a prop, or none while its file is not there: then it is fetched. */
export function wornParts(name: string): WornParts {
  const parts = props.get(name);
  if (!parts) want(name);
  return parts ?? [];
}

/** The files with these props. */
export const wornFiles = (names: Iterable<string>): string[] =>
  [...new Set([...names].map((name) => fileOf.get(name)))].flatMap((file) =>
    file === undefined ? [] : propsUrl(file),
  );
