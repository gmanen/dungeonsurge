"""
Puts a newly painted smile into the file of somebody who stays as she was approved:

    python3 tools/kit/newmouth.py approved.glb built.glb out.glb face:thessaly:pleased

Both files are plain ones (unsqueezed). Thessaly and Hale were built before the heads of today; built again, their chin and
cheeks would change too. So only the paint round the mouth is taken over, to the same place on the older face.
"""

import io
import json
import struct
import sys

import numpy as np
from PIL import Image

from squeeze import container, squeeze

PER = 20000  # points of the table to a metre
ACROSS, UP = 0.026, 0.013  # how far to each side of the mouth it is laid over
INSIDE = (110, 42, 51)  # the dark of an open mouth
SOFT = 0.004


def load(path):
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20 : 20 + n]), bytearray(data[28 + n :])


def numbers(gltf, body, i):
    a = gltf["accessors"][i]
    view = gltf["bufferViews"][a["bufferView"]]
    kind = np.dtype({5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]])
    wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
    row = view.get("byteStride") or kind.itemsize * wide
    raw = np.frombuffer(bytes(body), "u1", row * a["count"], view.get("byteOffset", 0) + a.get("byteOffset", 0))
    v = np.frombuffer(raw.reshape(a["count"], row)[:, : kind.itemsize * wide].tobytes(), kind).reshape(-1, wide)
    return v / np.iinfo(kind).max if a.get("normalized") else v


class Face:
    def __init__(self, path, name):
        self.gltf, self.body = load(path)
        mesh = next(m for m in self.gltf["meshes"] if m["name"] == name)["primitives"][0]
        at = lambda i: numbers(self.gltf, self.body, i)
        self.at = at(mesh["attributes"]["POSITION"])[:, :2]
        self.uv = at(mesh["attributes"]["TEXCOORD_0"])
        self.corners = at(mesh["indices"]).reshape(-1, 3).astype(int)
        material = self.gltf["materials"][mesh["material"]]
        self.views = [self.gltf["images"][self.gltf["textures"][t["index"]]["source"]]["bufferView"] for t in (material["pbrMetallicRoughness"]["baseColorTexture"], material["emissiveTexture"])]

    def picture(self, view):
        v = self.gltf["bufferViews"][view]
        return Image.open(io.BytesIO(bytes(self.body[v["byteOffset"] : v["byteOffset"] + v["byteLength"]])))

    def replace(self, view, data):
        """Puts other bytes into a view and moves what comes after."""
        v = self.gltf["bufferViews"][view]
        old = v["byteLength"] + -v["byteLength"] % 4
        after = v["byteOffset"] + old
        self.body[v["byteOffset"] : after] = data + b"\0" * (-len(data) % 4)
        for other in self.gltf["bufferViews"]:
            if other["byteOffset"] >= after:
                other["byteOffset"] += len(data) + -len(data) % 4 - old
        v["byteLength"] = len(data)
        self.gltf["buffers"][0]["byteLength"] = len(self.body)


def table(corners, place, value, size):
    """What `value` is at every point of a sheet of `size`, for triangles that lie on it at `place`."""
    out = np.full((size[1], size[0], 2), np.nan)
    for tri in corners:
        p, v = place[tri], value[tri]
        lo, hi = np.maximum(np.floor(p.min(0)).astype(int), 0), np.minimum(np.ceil(p.max(0)).astype(int) + 1, size)
        if (hi <= lo).any():
            continue
        yy, xx = np.mgrid[lo[1] : hi[1], lo[0] : hi[0]]
        (ax, ay), (bx, by), (cx, cy) = p
        whole = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(whole) < 1e-9:
            continue
        s = ((xx - ax) * (cy - ay) - (cx - ax) * (yy - ay)) / whole
        t = ((bx - ax) * (yy - ay) - (xx - ax) * (by - ay)) / whole
        inside = (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1 + 1e-6)
        out[yy[inside], xx[inside]] = v[0] + s[inside, None] * (v[1] - v[0]) + t[inside, None] * (v[2] - v[0])
    return out


def sampled(sheet, x, y):
    x0, y0 = np.clip(np.floor(x).astype(int), 0, sheet.shape[1] - 2), np.clip(np.floor(y).astype(int), 0, sheet.shape[0] - 2)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    return (sheet[y0, x0] * (1 - fx) + sheet[y0, x0 + 1] * fx) * (1 - fy) + (sheet[y0 + 1, x0] * (1 - fx) + sheet[y0 + 1, x0 + 1] * fx) * fy


def main(approved, built, out, name):
    old, new = Face(approved, name), Face(built, name)
    # Where the mouth is: the middle of its dark.
    seen = new.picture(new.views[0]).convert("RGB")
    dark = np.abs(np.asarray(seen, int) - INSIDE).max(-1) < 16
    x, y = np.nanmean(table(new.corners, new.uv * seen.size - 0.5, new.at, seen.size)[dark], 0)
    left, right, low, high = -ACROSS, ACROSS, y - UP, y + UP
    print(f"the mouth is {y:.4f} m up")
    size = (round((right - left) * PER), round((high - low) * PER))
    where = table(new.corners, (new.at - [left, low]) * PER, new.uv, size)
    for a, b in zip(old.views, new.views):
        paint, fresh = old.picture(a), new.picture(b).convert(old.picture(a).mode)
        at = table(old.corners, old.uv * paint.size - 0.5, old.at, paint.size)
        x, y = at[..., 0], at[..., 1]
        much = np.clip(np.minimum.reduce([x - left, right - x, y - low, high - y]) / SOFT, 0, 1)
        rows, cols = np.nonzero(np.nan_to_num(much) > 0)
        uv = sampled(where, (x[rows, cols] - left) * PER, (y[rows, cols] - low) * PER)
        k = np.where(np.isfinite(uv).all(-1), much[rows, cols], 0)[:, None]
        uv = np.nan_to_num(uv) * fresh.size - 0.5
        pixels = np.asarray(paint, float).copy()
        pixels[rows, cols] += k * (sampled(np.asarray(fresh, float), uv[:, 0], uv[:, 1]) - pixels[rows, cols])
        data = io.BytesIO()
        Image.fromarray(np.clip(pixels + 0.5, 0, 255).astype("u1")).save(data, "WEBP", quality=90, method=6, alpha_quality=100)
        old.replace(a, data.getvalue())
    with open(out, "wb") as f:
        f.write(squeeze(container(old.gltf, bytes(old.body))))


if __name__ == "__main__":
    main(*sys.argv[1:])
