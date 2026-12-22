#!/usr/bin/env python3
"""Makes a VRoid Studio export small enough for the game.

    python3 tools/pack-character.py Isolde.vrm apps/client/public/characters/isolde.glb '#2c3350'

The colour, if given, paints leggings on the legs, up to the waist: the game's
camera sees characters fall and sit. Needs Pillow. Keeps the mesh, the bones, the swinging hair and cloth, and the
few face shapes the game plays. Leaves out what the game's own shading does
not use (normal maps, the thumbnail, VRoid's materials) and saves the
textures as WebP, at most 1024 pixels wide.
"""

import io
import json
import struct
import sys

from PIL import Image, ImageColor, ImageDraw, ImageFilter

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


def pack(source, target, legs=None):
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
        for primitive in mesh["primitives"]:
            attributes = primitive["attributes"]
            attributes.pop("TANGENT", None)
            for name in attributes:
                attributes[name] = accessor(attributes[name])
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
        if legs and "Body" in material["name"]:
            image = leggings(untouched, old, number, image, ImageColor.getrgb(legs))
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
    pack(*sys.argv[1:4])
