"""Shares the shaped props out among files, so that a dungeon fetches only what stands in it.

`apps/client/src/scene/models/wornFiles.json` says which prop is in which file; the game reads the same list. After a
change to it: `python tools/props/split.py` moves the props without building them anew.
"""

import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "apps/client/public/props"
LIST = ROOT / "apps/client/src/scene/models/wornFiles.json"


def container(data):
    """The data as the one buffer of a valid, empty glTF file: hosts that only offer unknown types for download serve it."""
    text = json.dumps({"asset": {"version": "2.0", "generator": "dungeonsurge tools/props"},
                       "buffers": [{"byteLength": len(data)}]}, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    data += b"\0" * (-len(data) % 4)
    return (struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(data)) + struct.pack("<I4s", len(text), b"JSON") + text
            + struct.pack("<I4s", len(data), b"BIN\0") + data)


def unpacked(path):
    """The steps, and each mesh as its head and its bytes."""
    data = path.read_bytes()
    text = struct.unpack("<I", data[12:16])[0]
    length = json.loads(data[20 : 20 + text])["buffers"][0]["byteLength"]
    data = zlib.decompress(data[28 + text : 28 + text + length])
    at = 4 + struct.unpack("<I", data[:4])[0]
    head = json.loads(data[4:at])
    meshes = []
    for mesh in head["meshes"]:
        size = 2 * mesh["index"] + 22 * mesh["corners"]
        meshes.append((mesh, data[at : at + size]))
        at += size
    return head["steps"], meshes


def share(paths):
    """Writes the files of the list from the props in these. Gives the size of each."""
    files = json.loads(LIST.read_text("utf-8"))
    listed = [name for names in files.values() for name in names]
    assert len(listed) == len(set(listed)), "a prop is in two files"
    steps, props = None, {}
    for path in paths:
        steps, meshes = unpacked(path)
        for mesh in meshes:
            props.setdefault(mesh[0]["name"].split(":")[0], []).append(mesh)
    if set(listed) != set(props):
        raise SystemExit(f"{LIST.name} and the props differ: {sorted(set(listed) ^ set(props))}")
    sizes = {}
    for file, names in files.items():
        own = [mesh for name in names for mesh in props[name]]
        text = json.dumps({"steps": steps, "meshes": [head for head, _ in own]}, separators=(",", ":")).encode()
        body = b"".join(body for _, body in own)
        data = container(zlib.compress(struct.pack("<I", len(text)) + text + body, 9))
        (OUT / f"{file}.glb").write_bytes(data)
        sizes[file] = len(data)
    return sizes


if __name__ == "__main__":
    for name, size in share(sorted(OUT.glob("worn*.glb"))).items():
        print(f"{name}: {size / 1e6:.2f} MB")
