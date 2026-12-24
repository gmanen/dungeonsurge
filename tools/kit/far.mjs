/**
 * Gives every solid part of a character's file a second, much shorter list of
 * triangles over the same points, for phones and for shadows (`far` in the
 * primitive's `extras`; `scene/models/joined.ts` draws it).
 *
 *     node tools/kit/far.mjs <in.glb> <out.glb>
 *
 * The file that comes out is not squeezed; `squeeze.py` does both.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "meshoptimizer";
import { unsqueeze } from "../../apps/client/src/scene/models/squeezed.ts";

/** Triangles kept, at best, and how far a surface may move for it, in metres: a third of a pixel from the game's camera. */
const KEPT = 0.2;
const MOVES = 0.007;
/** Parts with fewer triangles than this stay as they are. */
const FEW = 600;
/** What a bend in the shading, and in the picture's place, weighs against a move. */
const BENDS = [0.012, 0.012, 0.012, 0.02, 0.02];

const [from, to] = process.argv.slice(2);
const file = readFileSync(from);
const plain = Buffer.from(await unsqueeze(new Uint8Array(file).buffer));
const length = plain.readUInt32LE(12);
const gltf = JSON.parse(plain.subarray(20, 20 + length).toString());
const body = plain.subarray(28 + length, 28 + length + plain.readUInt32LE(20 + length));
await MeshoptSimplifier.ready;

const KINDS = {
  5120: [1, "readInt8", 127],
  5121: [1, "readUInt8", 255],
  5122: [2, "readInt16LE", 32767],
  5123: [2, "readUInt16LE", 65535],
  5125: [4, "readUInt32LE", 1],
  5126: [4, "readFloatLE", 1],
};
function numbers(index, wide) {
  const a = gltf.accessors[index];
  const v = gltf.bufferViews[a.bufferView];
  const [size, read, most] = KINDS[a.componentType];
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = v.byteStride ?? size * wide;
  const out = new Float64Array(a.count * wide);
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < wide; k++)
      out[i * wide + k] = body[read](start + i * stride + k * size) / (a.normalized ? most : 1);
  return out;
}

const added = [];
let end = body.length;
let [was, is] = [0, 0];
for (const mesh of gltf.meshes)
  for (const p of mesh.primitives) {
    delete p.extras?.far;
    const { alphaMode } = gltf.materials[p.material];
    const index = Uint32Array.from(numbers(p.indices, 1));
    was += index.length / 3;
    if (alphaMode === "BLEND" || index.length < FEW * 3) {
      is += index.length / 3;
      continue;
    }
    const at = Float32Array.from(numbers(p.attributes.POSITION, 3));
    const normal = numbers(p.attributes.NORMAL, 3);
    const uv = numbers(p.attributes.TEXCOORD_0, 2);
    const looks = new Float32Array((at.length / 3) * 5);
    for (let i = 0; i < at.length / 3; i++)
      looks.set([...normal.subarray(i * 3, i * 3 + 3), ...uv.subarray(i * 2, i * 2 + 2)], i * 5);
    const [far] = MeshoptSimplifier.simplifyWithAttributes(
      index,
      at,
      3,
      looks,
      5,
      BENDS,
      null,
      Math.floor((index.length / 3) * KEPT) * 3,
      MOVES,
      ["ErrorAbsolute"],
    );
    is += far.length / 3;
    const { componentType } = gltf.accessors[p.indices];
    const bytes = Buffer.from(
      (componentType === 5125 ? far : Uint16Array.from(far)).slice().buffer,
    );
    const pad = Buffer.alloc(-end & 3);
    added.push(pad, bytes);
    end += pad.length;
    gltf.bufferViews.push({ buffer: 0, byteOffset: end, byteLength: bytes.length, target: 34963 });
    end += bytes.length;
    gltf.accessors.push({
      bufferView: gltf.bufferViews.length - 1,
      componentType,
      count: far.length,
      type: "SCALAR",
    });
    p.extras = { ...p.extras, far: gltf.accessors.length - 1 };
  }
added.push(Buffer.alloc(-end & 3));
const blob = Buffer.concat([body, ...added]);
gltf.buffers = [{ byteLength: blob.length }];
let head = Buffer.from(JSON.stringify(gltf));
head = Buffer.concat([head, Buffer.alloc(-head.length & 3, 0x20)]);
const lead = Buffer.alloc(20);
lead.write("glTF");
lead.writeUInt32LE(2, 4);
lead.writeUInt32LE(28 + head.length + blob.length, 8);
lead.writeUInt32LE(head.length, 12);
lead.write("JSON", 16);
const middle = Buffer.alloc(8);
middle.writeUInt32LE(blob.length);
middle.write("BIN\0", 4);
writeFileSync(to, Buffer.concat([lead, head, middle, blob]));
console.log(`  from afar: ${is} of ${was} triangles`);
