"""Writes pieces into one small file: a mesh for every matter of every prop, named `prop:matter`."""

import json
import struct
import zlib

import numpy as np

from shapes import UV_SCALE

# To a unit: of a position, a normal, a place on the surface, the root of a colour.
STEPS = np.array([4000] * 3 + [63] * 3 + [4096] * 2 + [255] * 3)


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


def rows(numbers):
    """Whole numbers of up to two bytes: all the low bytes, then all the high ones. Like next to like packs well."""
    assert numbers.min() >= 0 and numbers.max() < 65536
    return numbers.astype("<u2").view(np.uint8).reshape(-1, 2).T.tobytes()


def steps(numbers):
    """The steps from one number to the next, small ones either way as small numbers."""
    d = np.diff(numbers, prepend=0)
    return np.where(d < 0, -2 * d - 1, 2 * d)


def container(data):
    """The data as the one buffer of a valid, empty glTF file: hosts that only offer unknown types for download serve it."""
    text = json.dumps({"asset": {"version": "2.0", "generator": "dungeonsurge tools/props"},
                       "buffers": [{"byteLength": len(data)}]}, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    data += b"\0" * (-len(data) % 4)
    return (struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(data)) + struct.pack("<I4s", len(text), b"JSON") + text
            + struct.pack("<I4s", len(data), b"BIN\0") + data)


def pack(meshes, sizes=STEPS):
    """The file for `(name, corners, index)`: a corner is a row of position, normal, uv, colour (0 to 1).

    Everything is rounded to what the eye cannot tell (`STEPS`), and corners that are then the same become one.
    They stand in the order in which the triangles first use them. Of the index only how far it lies behind the
    next new corner is kept, of all else the step from the corner before. Deflated, it is a third of the size of
    a plain file. `apps/client/src/scene/models/worn.ts` reads it.
    """
    head, body = [], []
    for name, c, index in meshes:
        c = np.concatenate([c[:, :8], np.sqrt(np.clip(c[:, 8:11], 0, 1))], 1)
        low = np.concatenate([c[:, :3].min(0), [-1, -1, -1], c[:, 6:8].min(0), [0, 0, 0]])
        whole = np.round((c - low) * sizes).astype(np.int64)
        whole, same = np.unique(whole, axis=0, return_inverse=True)
        index = same.ravel()[index]
        _, first = np.unique(index, return_index=True)
        order = np.argsort(first)
        place = np.empty(len(order), np.int64)
        place[order] = np.arange(len(order))
        whole, index = whole[order], place[index]
        new = np.maximum.accumulate(np.concatenate([[-1], index[:-1]])) + 1
        head.append({"name": name, "corners": len(whole), "index": len(index), "low": np.round(low, 5).tolist()})
        body += [rows(new - index)] + [rows(steps(whole[:, k])) for k in range(whole.shape[1])]
    text = json.dumps({"steps": np.asarray(sizes).tolist(), "meshes": head}, separators=(",", ":")).encode()
    return container(zlib.compress(struct.pack("<I", len(text)) + text + b"".join(body), 9))


def write(path, props, sizes=STEPS):
    meshes, total = [], {}
    for name, pieces in props.items():
        for matter in dict.fromkeys(p.matter for p in pieces):
            c = np.concatenate([corners(p, i) for i, p in enumerate(pieces) if p.matter == matter])
            meshes.append((f"{name}:{matter}", c, np.arange(len(c))))
            total[name] = total.get(name, 0) + len(c) // 3
    path.write_bytes(pack(meshes, sizes))
    return total
