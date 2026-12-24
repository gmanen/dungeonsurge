#!/usr/bin/env python3
"""Makes a character's file several times smaller, for phones, without changing how it looks.

    python3 tools/kit/squeeze.py apps/client/public/characters/*.glb

The numbers of a mesh are stored as steps from the point before (or as how that step changed), byte by
byte in rows of their own, and then deflated: neighbours are alike, so little is left. Points are kept to a
twentieth of a millimetre, directions to a thousandth. `scene/models/squeezed.ts` undoes it. Run on a file that is squeezed already,
it only makes the short lists of triangles anew.

The file is still a glTF container, one that says it needs `DS_squeezed`: a small JSON chunk, and in the
binary chunk, deflated, the length of a header, the header ({gltf, views}) and the views one after another.
"""

import json
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

import numpy as np

NEED = "DS_squeezed"
KINDS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
POINT, WAY = 20000, 1024  # steps to a metre, and to a direction's whole length


def chunks(data):
    n = struct.unpack_from("<I", data, 12)[0]
    m = struct.unpack_from("<I", data, 20 + n)[0]
    return json.loads(data[20 : 20 + n]), data[28 + n : 28 + n + m]


def container(head, body):
    head = json.dumps(head, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    body += b"\0" * (-len(body) % 4)
    return struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(body), b"BIN\0") + body


def rows_of(gltf, blob, accessor):
    v = gltf["bufferViews"][accessor["bufferView"]]
    kind, wide = np.dtype(KINDS[accessor["componentType"]]), WIDE[accessor["type"]]
    stride = v.get("byteStride", kind.itemsize * wide)
    raw = np.frombuffer(blob, np.uint8, v["byteLength"], v.get("byteOffset", 0))
    at = accessor.get("byteOffset", 0) + np.arange(accessor["count"])[:, None] * stride + np.arange(kind.itemsize * wide)
    return np.frombuffer(raw[at].tobytes(), kind).reshape(accessor["count"], wide)


def steps(a):
    """The smallest of three ways to write whole numbers: as they are, as steps, as changes of the step."""
    kind = {1: np.uint8, 2: np.uint16, 4: np.uint32}[a.itemsize]
    signed = {1: np.int8, 2: np.int16, 4: np.int32}[a.itemsize]
    v, best = a.view(kind) if a.flags.c_contiguous else np.ascontiguousarray(a).view(kind), None
    for order in range(3):
        d = v.copy()
        for _ in range(order):
            d[1:] = d[1:] - d[:-1].copy()
        s = d.view(signed)
        if order:  # small steps either way become small numbers
            d = ((s << 1) ^ (s >> (8 * a.itemsize - 1))).view(kind)
        # Column by column, and in each the low bytes before the high ones.
        flat = np.ascontiguousarray(d.T).view(np.uint8).reshape(a.shape[1], a.shape[0], a.itemsize).transpose(0, 2, 1).tobytes()
        size = len(zlib.compress(flat, 6))
        if best is None or size < best[0]:
            best = (size, order, flat)
    return best[1], best[2]


def with_far(data):
    """The plain file, with the short lists of triangles for phones and shadows (`far.mjs`, needs Node)."""
    with tempfile.TemporaryDirectory() as folder:
        one, two = Path(folder, "in.glb"), Path(folder, "out.glb")
        one.write_bytes(data)
        subprocess.run(["node", str(Path(__file__).with_name("far.mjs")), str(one), str(two)], check=True)
        return two.read_bytes()


def squeeze(data):
    gltf, blob = chunks(data)
    if NEED in gltf.get("extensionsRequired", []):
        return data
    role = {}
    for m in gltf["meshes"]:
        for p in m["primitives"]:
            role[p["indices"]] = "index"
            if "far" in p.get("extras", {}):
                role[p["extras"]["far"]] = "index"
            for name, a in p["attributes"].items():
                role[a] = name
            for t in p.get("targets", []):
                role.update({a: "morph " + name for name, a in t.items()})
    of = {}
    for i, a in enumerate(gltf["accessors"]):
        if "sparse" in a:
            raise SystemExit("sparse accessors are not known here")
        if "bufferView" in a:
            of.setdefault(a["bufferView"], []).append(i)
    views, out = [], []
    for k, v in enumerate(gltf["bufferViews"]):
        at = v.get("byteOffset", 0)
        raw = blob[at : at + v["byteLength"]]
        if len(of.get(k, [])) != 1:
            views.append({"raw": len(raw)})
            out.append(raw)
            v.update(byteLength=len(raw))
            continue
        i = of[k][0]
        a, name = gltf["accessors"][i], role.get(i, "")
        q, grid = rows_of(gltf, blob, a), None
        a.pop("byteOffset", None)
        v.pop("byteStride", None)
        if q.dtype.kind == "f":
            if name == "WEIGHTS_0":
                n = np.round(q / np.maximum(q.sum(1, keepdims=True), 1e-9) * 255).astype(int)
                n[np.arange(len(n)), n.argmax(1)] += 255 - n.sum(1)
                q = n.astype(np.uint8)
                a.update(componentType=5121, normalized=True)
            elif name == "NORMAL":
                q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
                q = np.hstack([np.round(np.round(q * WAY) / WAY * 32767), np.zeros((len(q), 1))]).astype("<i2")
                a.update(componentType=5122, normalized=True)
                v["byteStride"] = 8
            elif name == "TEXCOORD_0" and q.min() >= 0 and q.max() <= 1:
                q = np.round(q * 65535).astype("<u2")
                a.update(componentType=5123, normalized=True)
            elif name.endswith("POSITION") or name == "morph NORMAL":
                grid = POINT if name.endswith("POSITION") else WAY
        elif name == "NORMAL" and q.dtype == np.dtype("<i2"):
            q = np.hstack([np.round(np.round(q[:, :3] / 32767.0 * WAY) / WAY * 32767), np.zeros((len(q), 1))]).astype("<i2")
            v["byteStride"] = 8
        elif name == "_HULL":
            q = np.hstack([q[:, :3], np.zeros((len(q), 1), np.int8)]).astype(np.int8)
            v["byteStride"] = 4
        made = {"n": len(q), "c": q.shape[1], "w": q.itemsize}
        if grid:
            whole = np.round(q.astype(float) * grid).astype(np.int64)
            low = whole.min(0)
            whole -= low
            if whole.max() > 65535:
                raise SystemExit(f"too large for its grid: {name}")
            made.update(w=2, grid=grid, low=low.tolist())
            back = ((whole + low) / grid).astype("<f4")
            if "min" in a:
                a.update(min=back.min(0).tolist(), max=back.max(0).tolist())
            v["byteLength"], q = back.nbytes, whole.astype("<u2")
        else:
            v["byteLength"] = q.nbytes
            if "min" in a and q.dtype.kind != "f":
                a.pop("min"), a.pop("max")
        if name == "index":  # by triangles
            q = q.reshape(-1, 3)
            made.update(n=len(q), c=3)
        made["by"], flat = steps(q)
        views.append(made)
        out.append(flat)
    at = 0
    for v in gltf["bufferViews"]:
        v["byteOffset"] = at
        at += v["byteLength"] + -v["byteLength"] % 4
    gltf["buffers"] = [{"byteLength": at}]
    gltf["extensionsUsed"] = sorted({*gltf.get("extensionsUsed", []), "KHR_mesh_quantization"})
    head = json.dumps({"gltf": gltf, "views": views}, separators=(",", ":")).encode()
    deflate = zlib.compressobj(9, zlib.DEFLATED, 15)
    body = deflate.compress(struct.pack("<I", len(head)) + head + b"".join(out)) + deflate.flush()
    outer = {"asset": gltf["asset"], "extensionsUsed": [NEED], "extensionsRequired": [NEED], "extensions": {NEED: {"size": len(body)}}}
    return container(outer, body)


if __name__ == "__main__":
    for name in sys.argv[1:]:
        path = Path(name)
        before = path.read_bytes()
        after = squeeze(with_far(before))
        path.write_bytes(after)
        print(f"{path.name}: {len(before) / 1e6:.2f} to {len(after) / 1e6:.2f} MB")
