#!/usr/bin/env python3
"""Makes a VRoid Studio export small enough for the game.

    python3 tools/pack-character.py Isolde.vrm

Writes apps/client/public/characters/isolde.glb, and dresses the character as
characters.json, beside this file, says for "isolde":

- "legs" paints leggings of that colour on the skin below the waist: the
  game's camera sees characters fall and sit.
- "dye" recolours clothes, in order. "cloth" is the material's name
  in the export, "only" the part to dye ("all", "black", "grey", "red" or "leather", which
  leave gold and silver trimmings alone), "box" a part of the picture to keep to.
- "hair" is the hair's colour; its shine becomes a thin broken band.
- "folds" draws hard folds on a cloth, each [u0, v0, u1, v1, thickness].
- "hide" leaves out the skin drawn from that part of the skin's picture, where
  a coat is too tight to cover it.

Needs Pillow and numpy. Keeps the mesh, the bones, the swinging hair and
cloth, and the few face shapes the game plays. Leaves out what the game's own
shading does not use (normal maps, the thumbnail, VRoid's materials) and saves
the textures as WebP, at most 1024 pixels wide.
"""

import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
LARGEST = 1024
KEPT_FACES = ("blink", "happy", "angry", "surprised", "aa")
COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
SIZES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}


def read(path):
    data = open(path, "rb").read()
    length = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20 : 20 + length]), data[20 + length + 8 :]


def numbers(gltf, binary, index, code):
    """An accessor's values, one tuple an item."""
    a = gltf["accessors"][index]
    view = gltf["bufferViews"][a["bufferView"]]
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    item = struct.Struct("<" + code * COMPONENTS[a["type"]])
    stride = view.get("byteStride", item.size)
    return [item.unpack_from(binary, start + i * stride) for i in range(a["count"])]


def leggings(gltf, binary, material, image, colour):
    """Paints the skin below the waist, keeping its shading."""
    nodes = {n: b["node"] for n, b in gltf["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"].items()}
    parent = {c: i for i, n in enumerate(gltf["nodes"]) for c in n.get("children", [])}
    waist, node = 0.0, nodes["spine"]
    while node is not None:
        waist += gltf["nodes"][node].get("translation", [0, 0, 0])[1]
        node = parent.get(node)
    mask = Image.new("L", image.size)
    draw = ImageDraw.Draw(mask)
    for mesh in gltf["meshes"]:
        for primitive in mesh["primitives"]:
            if primitive["material"] != material:
                continue
            at = numbers(gltf, binary, primitive["attributes"]["POSITION"], "f")
            uv = numbers(gltf, binary, primitive["attributes"]["TEXCOORD_0"], "f")
            code = {5123: "H", 5125: "I"}[gltf["accessors"][primitive["indices"]]["componentType"]]
            corners = [i[0] for i in numbers(gltf, binary, primitive["indices"], code)]
            for t in range(0, len(corners), 3):
                three = corners[t : t + 3]
                # The hands of the model's outstretched arms are far above.
                if max(at[i][1] for i in three) < waist:
                    draw.polygon(
                        [(uv[i][0] * image.width, uv[i][1] * image.height) for i in three], fill=255
                    )
    mask = mask.filter(ImageFilter.MaxFilter(5))
    red, green, blue, alpha = image.convert("RGBA").split()
    cloth = [green.point(lambda v, c=c: int(c * (0.35 + 0.65 * v / 255))) for c in colour]
    skin = [Image.composite(c, s, mask) for c, s in zip(cloth, (red, green, blue))]
    return Image.merge("RGBA", (*skin, alpha))


def ramp(values, start, end):
    """0 up to start, 1 from end on, and a straight line between."""
    return np.clip((values - start) / (end - start), 0, 1)


def dye(image, only, colour, box=(0, 0, 1, 1)):
    """Gives part of a cloth another colour, keeping its folds and trimmings."""
    pixels = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    left, top, right, bottom = (
        round(edge * size) for edge, size in zip(box, (image.width, image.height) * 2)
    )
    area = pixels[top:bottom, left:right]
    rgb = area[..., :3]
    light, dark = rgb.max(axis=2), rgb.min(axis=2)
    chroma = light - dark
    plain = 1 - ramp(chroma, 0.07, 0.13)
    red = (rgb[..., 0] - np.maximum(rgb[..., 1], rgb[..., 2])) / np.maximum(chroma, 1e-3)
    part = {
        "all": np.ones_like(light),
        "black": plain * (1 - ramp(light, 0.3, 0.4)),
        "grey": plain * ramp(light, 0.3, 0.4) * (1 - ramp(light, 0.66, 0.74)),
        "red": ramp(red, 0.5, 0.7) * ramp(chroma, 0.03, 0.07),
        "leather": 1 - ramp(chroma, 0.16, 0.24),
    }[only]
    dyed = (part > 0.5) & (area[..., 3] > 0.5)
    usual = max(float(np.median(light[dyed])), 0.02)
    shade = np.clip(0.55 + 0.45 * light / usual, 0, 1.35)[..., None]
    cloth = np.clip(np.array(ImageColor.getrgb(colour), dtype=np.float32) / 255 * shade, 0, 1)
    out = pixels.copy()
    out[top:bottom, left:right, :3] = rgb + (cloth - rgb) * part[..., None]
    return Image.fromarray((out * 255).round().astype(np.uint8), "RGBA")


def folded(image, places):
    """Hard folds in flat shade, each thick at (u0, v0) and running out to a point at (u1, v1)."""
    shade = Image.new("L", (image.width * 2, image.height * 2))
    t = np.linspace(0, 1, 12)
    for u0, v0, u1, v1, thick in places:
        u, v = u0 + (u1 - u0) * t, v0 + (v1 - v0) * t + 0.35 * thick * np.sin(t * np.pi)
        low = v + thick * (1 - t) ** 0.7
        edge = [*zip(u, v), *zip(u[::-1], low[::-1])]
        ImageDraw.Draw(shade).polygon([(x * shade.width, y * shade.height) for x, y in edge], fill=255)
    shade = np.asarray(shade.resize(image.size, Image.Resampling.LANCZOS), dtype=np.float32) / 255
    pixels = np.asarray(image.convert("RGBA"), dtype=np.float32).copy()
    pixels[..., :3] *= 1 - shade[..., None] * np.array([0.38, 0.45, 0.4], dtype=np.float32)
    return Image.fromarray(pixels.round().astype(np.uint8), "RGBA")


def hair_colour(image, colour):
    """Hair in another colour, its strands kept and VRoid's broad band of light left out."""
    pixels = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    light, there = pixels[..., :3].max(axis=2), pixels[..., 3] > 0.5
    down = np.array([np.median(row[t]) if t.any() else 0 for row, t in zip(light, there)])
    strands = np.clip(1 + 1.6 * (light / np.maximum(down[:, None], 0.02) - 1), 0.6, 1.3)
    v = np.linspace(0, 1, len(light))[:, None]
    shade = strands * (0.72 + 0.26 * ramp(v, 0, 0.35) + 0.1 * ramp(v, 0.5, 1))
    out = pixels.copy()
    rgb = np.array(ImageColor.getrgb(colour), dtype=np.float32) / 255
    out[..., :3] = np.clip(rgb * shade[..., None], 0, 1)
    return Image.fromarray((out * 255).round().astype(np.uint8), "RGBA")


def hair_ring(image, at=0.3):
    """A thin broken band where the hair shines, toothed like a comb. It goes into the
    picture's alpha, as in the kit's hair (tools/kit/hair.py), whose shading it then takes."""
    pixels = np.asarray(image.convert("RGBA")).copy()
    v, u = np.mgrid[0:1:1j * image.height, 0:1:1j * image.width]
    teeth = 0.022 * np.sin(u * 38) + 0.014 * np.sin(u * 83 + 2)
    half = 0.026 + 0.016 * np.sin(u * 25)
    broken = ramp(np.sin(u * 44 + 1), -0.75, -0.45)
    band = ramp(1.15 - np.abs(v - at - teeth) / half, 0, 0.25) * broken
    pixels[..., 3] = 255 - 63 * band
    return Image.fromarray(pixels, "RGBA")


def uncovered(gltf, binary, primitive, box):
    """The primitive's corners, without the triangles drawn from the box."""
    left, top, right, bottom = box
    uv = numbers(gltf, binary, primitive["attributes"]["TEXCOORD_0"], "f")
    code = {5123: "H", 5125: "I"}[gltf["accessors"][primitive["indices"]]["componentType"]]
    corners = [i[0] for i in numbers(gltf, binary, primitive["indices"], code)]
    inside = [left < u < right and top < v < bottom for u, v in uv]
    kept = []
    for t in range(0, len(corners), 3):
        three = corners[t : t + 3]
        if not all(inside[i] for i in three):
            kept += three
    return struct.pack(f"<{len(kept)}I", *kept), len(kept)


def pack(source, target, look):
    gltf, old = read(source)
    untouched = json.loads(json.dumps(gltf))
    views, accessors = gltf["bufferViews"], gltf["accessors"]
    new = bytearray()
    new_views, new_accessors, moved = [], [], {}

    def add_view(chunk, **more):
        while len(new) % 4:
            new.append(0)
        new_views.append({"buffer": 0, "byteOffset": len(new), "byteLength": len(chunk), **more})
        new.extend(chunk)
        return len(new_views) - 1

    def view_bytes(index):
        view = views[index]
        start = view.get("byteOffset", 0)
        return old[start : start + view["byteLength"]]

    def accessor(index):
        """Copies an accessor's data, tightly packed."""
        if index in moved:
            return moved[index]
        a = dict(accessors[index])
        if "bufferView" in a:
            view = views[a["bufferView"]]
            item = COMPONENTS[a["type"]] * SIZES[a["componentType"]]
            stride = view.get("byteStride", item)
            raw = view_bytes(a.pop("bufferView"))[a.pop("byteOffset", 0) :]
            count = a["count"]
            chunk = (
                raw[: item * count]
                if stride == item
                else b"".join(raw[i * stride : i * stride + item] for i in range(count))
            )
            a["bufferView"] = add_view(chunk)
        if "sparse" in a:
            sparse = json.loads(json.dumps(a["sparse"]))
            for part in ("indices", "values"):
                view = sparse[part]
                raw = view_bytes(view["bufferView"])[view.pop("byteOffset", 0) :]
                size = SIZES[view.get("componentType", 5126)]
                if part == "values":
                    size = SIZES[a["componentType"]] * COMPONENTS[a["type"]]
                view["bufferView"] = add_view(raw[: size * sparse["count"]])
            a["sparse"] = sparse
        new_accessors.append(a)
        moved[index] = len(new_accessors) - 1
        return moved[index]

    # Faces: only the shapes the kept expressions move.
    presets = gltf["extensions"]["VRMC_vrm"]["expressions"]["preset"]
    kept = {name: presets[name] for name in KEPT_FACES if name in presets}
    gltf["extensions"]["VRMC_vrm"]["expressions"] = {"preset": kept}
    shapes = {}
    for face in kept.values():
        face.pop("materialColorBinds", None)
        face.pop("textureTransformBinds", None)
        for bind in face.get("morphTargetBinds", []):
            used = shapes.setdefault(gltf["nodes"][bind["node"]]["mesh"], [])
            if bind["index"] not in used:
                used.append(bind["index"])
            bind["index"] = used.index(bind["index"])

    for number, mesh in enumerate(gltf["meshes"]):
        used = shapes.get(number, [])
        names = mesh.get("extras", {}).get("targetNames")
        mesh.pop("weights", None)
        mesh.pop("extras", None)
        if names and used:
            mesh["extras"] = {"targetNames": [names[i] for i in used]}
        for place, primitive in enumerate(mesh["primitives"]):
            attributes = primitive["attributes"]
            attributes.pop("TANGENT", None)
            for name in attributes:
                attributes[name] = accessor(attributes[name])
            skin = "Body" in gltf["materials"][primitive["material"]]["name"]
            if skin and "hide" in look:
                was = untouched["meshes"][number]["primitives"][place]
                chunk, count = uncovered(untouched, old, was, look["hide"])
                new_accessors.append(
                    {"bufferView": add_view(chunk), "componentType": 5125, "type": "SCALAR", "count": count}
                )
                primitive["indices"] = len(new_accessors) - 1
            else:
                primitive["indices"] = accessor(primitive["indices"])
            targets = primitive.pop("targets", None)
            if targets and used:
                primitive["targets"] = [
                    {"POSITION": accessor(targets[i]["POSITION"])} for i in used
                ]
    for skin in gltf["skins"]:
        skin["inverseBindMatrices"] = accessor(skin["inverseBindMatrices"])

    # Materials: a colour, a picture and how it is cut out.
    images, textures = [], []
    for number, material in enumerate(gltf["materials"]):
        surface = material["pbrMetallicRoughness"]
        for unused in ("normalTexture", "emissiveTexture", "emissiveFactor", "extensions"):
            material.pop(unused, None)
        picture = surface.get("baseColorTexture")
        if not picture:
            continue
        texture = dict(gltf["textures"][picture["index"]])
        view = gltf["images"][texture["source"]]
        image = Image.open(io.BytesIO(view_bytes(view["bufferView"])))
        if "legs" in look and "Body" in material["name"]:
            image = leggings(untouched, old, number, image, ImageColor.getrgb(look["legs"]))
        for job in look.get("dye", []):
            # VRoid ends every material's name with " (Instance)".
            if material["name"].split(" ")[0] == job["cloth"]:
                image = dye(image, job["only"], job["colour"], job.get("box", (0, 0, 1, 1)))
        if material["name"].split(" ")[0] == look.get("folds", {}).get("cloth"):
            image = folded(image, look["folds"]["at"])
        if "hair" in look and "HAIR" in material["name"]:
            image = hair_colour(image, look["hair"])
            if "HairBack" not in material["name"]:
                image = hair_ring(image)
                material["name"] = f"hair:{material['name']}"
        image.thumbnail((LARGEST, LARGEST), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        image.save(out, "WEBP", quality=88, alpha_quality=95, method=6)
        images.append({"mimeType": "image/webp", "bufferView": add_view(out.getvalue())})
        textures.append({**texture, "source": len(images) - 1})
        surface["baseColorTexture"] = {"index": len(textures) - 1}
    gltf["images"], gltf["textures"] = images, textures

    # The game's own character: the export's defaults forbid what its owner does with it.
    meta = gltf["extensions"]["VRMC_vrm"]["meta"]
    meta.pop("thumbnailImage", None)
    meta.update(commercialUsage="corporation", modification="allowModification")
    meta["creditNotation"] = "unnecessary"

    gltf["extensionsUsed"] = ["VRMC_vrm", "VRMC_springBone"]
    gltf.pop("extensionsRequired", None)
    while len(new) % 4:
        new.append(0)
    gltf["bufferViews"], gltf["accessors"] = new_views, new_accessors
    gltf["buffers"] = [{"byteLength": len(new)}]
    head = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    head += b" " * (-len(head) % 4)
    total = 12 + 8 + len(head) + 8 + len(new)
    with open(target, "wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, total))
        out.write(struct.pack("<I4s", len(head), b"JSON") + head)
        out.write(struct.pack("<I4s", len(new), b"BIN\0") + bytes(new))
    print(f"{target}: {total / 1e6:.1f} MB")


if __name__ == "__main__":
    name = Path(sys.argv[1]).stem.lower()
    looks = json.loads((ROOT / "tools/characters.json").read_text())
    pack(sys.argv[1], ROOT / f"apps/client/public/characters/{name}.glb", looks[name])
