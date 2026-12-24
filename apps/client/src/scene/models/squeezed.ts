/**
 * Undoes `tools/kit/squeeze.py`: character files travel at about a quarter of
 * their size. A mesh's numbers are stored as steps from the point before, byte
 * by byte in rows of their own, and deflated. What comes out is the plain glTF
 * file the loader reads.
 */

/** How one buffer view is written: as it is, or as `n` rows of `c` whole numbers of `w` bytes. */
type View =
  | { raw: number }
  | {
      n: number;
      c: number;
      w: 1 | 2 | 4;
      /** 0: the numbers themselves, 1: steps between them, 2: how the step changes. */
      by: number;
      /** Points: whole steps of 1 / `grid` from `low` on. */
      grid?: number;
      low?: number[];
    };

interface Head {
  gltf: { bufferViews: Array<{ byteOffset: number; byteLength: number }> };
  views: View[];
}

const NEED = "DS_squeezed";

async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Response(stream).arrayBuffer();
}

/** One column of numbers, its low bytes first, back into `out` at every `c`th place. */
function column(
  from: Uint8Array,
  at: number,
  view: Extract<View, { n: number }>,
  out: Uint8Array | Uint16Array | Uint32Array | Float32Array,
  k: number,
): void {
  const { n, c, w, by, grid } = view;
  const low = view.low?.[k] ?? 0;
  const mask = w === 1 ? 0xff : 0xffff;
  let value = 0;
  let step = 0;
  for (let i = 0; i < n; i++) {
    let v = from[at + i] as number;
    if (w > 1) v |= (from[at + n + i] as number) << 8;
    if (w > 2)
      v |= ((from[at + 2 * n + i] as number) << 16) | ((from[at + 3 * n + i] as number) << 24);
    if (by > 0) {
      // Small steps either way were made small numbers.
      v = (v >>> 1) ^ -(v & 1);
      if (by > 1) v = step = (step + v) | 0;
      v = value = (value + v) | 0;
    }
    if (w < 4) v &= mask;
    out[i * c + k] = grid ? (v + low) / grid : v;
  }
}

/** The plain file; one that was not squeezed comes back as it is. */
export async function unsqueeze(file: ArrayBuffer): Promise<ArrayBuffer> {
  const length = new DataView(file).getUint32(12, true);
  const outer = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as {
    extensionsRequired?: string[];
    extensions?: Record<string, { size: number }>;
  };
  if (!outer.extensionsRequired?.includes(NEED)) return file;
  const size = outer.extensions?.[NEED]?.size ?? 0;
  const all = await inflate(new Uint8Array(file, 28 + length, size));
  const bytes = new Uint8Array(all);
  const long = new DataView(all).getUint32(0, true);
  const { gltf, views } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as Head;

  const text = new TextEncoder().encode(JSON.stringify(gltf));
  const start = 28 + Math.ceil(text.length / 4) * 4;
  const last = gltf.bufferViews.reduce((end, v) => Math.max(end, v.byteOffset + v.byteLength), 0);
  const body = Math.ceil(last / 4) * 4;
  const out = new ArrayBuffer(start + body);
  const plain = new Uint8Array(out);
  const head = new DataView(out);
  head.setUint32(0, 0x46546c67, true); // "glTF"
  head.setUint32(4, 2, true);
  head.setUint32(8, out.byteLength, true);
  head.setUint32(12, start - 28, true);
  head.setUint32(16, 0x4e4f534a, true); // "JSON"
  plain.fill(0x20, 20, start - 8);
  plain.set(text, 20);
  head.setUint32(start - 8, body, true);
  head.setUint32(start - 4, 0x004e4942, true); // "BIN"

  let at = 4 + long;
  views.forEach((view, i) => {
    const to = start + (gltf.bufferViews[i]?.byteOffset ?? 0);
    if ("raw" in view) {
      plain.set(bytes.subarray(at, at + view.raw), to);
      at += view.raw;
      return;
    }
    const { n, c, w, grid } = view;
    const Kind = grid ? Float32Array : w === 1 ? Uint8Array : w === 2 ? Uint16Array : Uint32Array;
    const into = new Kind(out, to, n * c);
    for (let k = 0; k < c; k++) {
      column(bytes, at, view, into, k);
      at += n * w;
    }
  });
  return out;
}
