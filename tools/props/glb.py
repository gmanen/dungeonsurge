"""Writes pieces into one binary glTF: a mesh for every matter of every prop, named `prop:matter`."""

import json
import struct

import numpy as np

from shapes import UV_SCALE


def corners(piece, seed):
    """The piece as (position, normal, uv, colour) per corner; the texture lies along whichever way a face looks."""
    t = piece.tri
    if piece.uv is not None:
        uv = piece.uv[t]
    else:
        q = piece.rest[t]
        n = np.abs(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]))
        # A dent in a board's broad side is still its broad side: no seam there.
        n[:, int(np.argmin(np.ptp(piece.rest, axis=0)))] *= 2.4
        top = (n[:, 1] >= n[:, 0]) & (n[:, 1] >= n[:, 2])
        s = np.where(top | (n[:, 0] < n[:, 2]), 0, 2)
        r = np.where(top, 2, 1)
        rows = np.arange(len(t))[:, None]
        uv = np.stack([q[rows, np.arange(3)[None], s[:, None]], q[rows, np.arange(3)[None], r[:, None]]], 2)
        uv = uv * UV_SCALE[piece.matter] + np.random.default_rng(seed).random(2)
    return np.concatenate([piece.p[t], piece.n[t], uv, piece.color[t]], 2).reshape(-1, 11)


def small(normals):
    """Normals in a byte each way, with a fourth to keep to whole words."""
    return np.round(np.pad(normals, ((0, 0), (0, 1))) * 127).astype("<i1")


def write(path, props):
    blob = bytearray()
    views, accessors, meshes, nodes = [], [], [], []

    def push(data, kind, component, target, **more):
        while len(blob) % 4:
            blob.append(0)
        raw = data.tobytes()
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw), "target": target,
                      **({"byteStride": data.shape[1] * data.itemsize} if data.ndim > 1 else {})})
        accessors.append({"bufferView": len(views) - 1, "componentType": component, "count": len(data), "type": kind, **more})
        blob.extend(raw)
        return len(accessors) - 1

    total = {}
    for name, pieces in props.items():
        for matter in dict.fromkeys(p.matter for p in pieces):
            c = np.concatenate([corners(p, i) for i, p in enumerate(pieces) if p.matter == matter])
            c = np.round(c, 5)
            c, index = np.unique(c, axis=0, return_inverse=True)
            index = index.ravel()
            pos = c[:, :3].astype("<f4")
            size = "<u2" if len(c) < 65536 else "<u4"
            color = np.concatenate([np.clip(c[:, 8:], 0, 1), np.ones((len(c), 1))], 1)
            attributes = {
                "POSITION": push(pos, "VEC3", 5126, 34962, min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                "NORMAL": push(small(c[:, 3:6]), "VEC3", 5120, 34962, normalized=True),
                "TEXCOORD_0": push(c[:, 6:8].astype("<f4"), "VEC2", 5126, 34962),
                "COLOR_0": push(np.round(color * 65535).astype("<u2"), "VEC4", 5123, 34962, normalized=True),
            }
            meshes.append({"name": f"{name}:{matter}", "primitives": [{
                "attributes": attributes,
                "indices": push(index.astype(size), "SCALAR", 5123 if size == "<u2" else 5125, 34963)}]})
            nodes.append({"name": f"{name}:{matter}", "mesh": len(meshes) - 1})
            total[name] = total.get(name, 0) + len(index) // 3
    while len(blob) % 4:
        blob.append(0)
    text = json.dumps({
        "asset": {"version": "2.0", "generator": "dungeonsurge tools/props"},
        "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes, "meshes": meshes, "accessors": accessors, "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
    return total
