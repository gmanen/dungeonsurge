"""Writes the kit as one VRM 1.0 file: one skeleton, and one skinned mesh a part.

The game reads only the parts it shows (`scene/models/kit.ts`). A part's
material says in its `extras` which colours of the character fill the red,
green and blue of its mask, which sits in the emissive picture's place.
"""

import io
import json

import numpy as np
from PIL import Image

from body import KNEE, skeleton
from squeeze import container, squeeze, with_far

HUMAN = [
    "hips", "spine", "chest", "neck", "head",
    *(s + b for s in ("left", "right") for b in ("Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", "Toes")),
    *(s + f + j for s in ("left", "right") for f in ("Index", "Middle", "Ring", "Little") for j in ("Proximal", "Intermediate", "Distal")),
]

# What swinging cloth and hair stay out of: (bone, from, to, radius), offsets from the bone.
COLLIDERS = [
    ("head", (0, 0.11, -0.005), None, 0.098),
    ("chest", (0, 0.12, -0.012), (0, 0.23, -0.02), 0.095),
    ("chest", (0.125, 0.195, -0.012), (-0.125, 0.195, -0.012), 0.078),
    ("hips", (0.05, -0.02, -0.005), (-0.05, -0.02, -0.005), 0.11),
    ("leftUpperLeg", (0, -0.05, 0), (0.006, KNEE[1] - 0.915, 0.008), 0.078),
    ("rightUpperLeg", (0, -0.05, 0), (-0.006, KNEE[1] - 0.915, 0.008), 0.078),
    ("leftLowerLeg", (0, 0, 0), (0.004, -0.36, -0.02), 0.062),
    ("rightLowerLeg", (0, 0, 0), (-0.004, -0.36, -0.02), 0.062),
]


class Entry:
    """A finished part: its mesh, dyes, own bones and swinging chains."""

    def __init__(self, name, part, dyes, bones=None, springs=None, paint=False, both=False, face=False, metal=False, kind=None, worn=False, sheer=False):
        self.name, self.dyes = name, dyes
        # Worked out here, so that parts can be made side by side.
        self.mesh, self.pictures = part.finish(), part.atlas.pictures()
        self.relief = part.atlas.relief
        self.gaze = getattr(part, "gaze", None)  # for eyes that move: where the iris shows, and where it is (faces.py)
        self.opens = getattr(part, "opens", 0)  # how far a face opens its mouth (faces.py)
        self.bones, self.springs = bones or {}, springs or []
        self.paint, self.both, self.face, self.metal = paint, both, face, metal
        self.worn = worn or name.startswith("outfit")  # made for the finished head already: only the body's build moves it
        self.sheer = sheer  # its trousers are fine black knitting (`sheerOf` in kit.ts)
        self.kind = kind  # which shader it takes (cel.ts), where its name does not say


def write(path, entries, build=lambda p, worn=False: p, bones=None, human=HUMAN, colliders=COLLIDERS, near=False):
    """`build`: moves every point from the shared body to this file's own proportions. `bones`, `human` and
    `colliders`: of a body that is no person's; `human` None: it has no such bones at all.
    `near`: a head for close-ups, whose faces are kept as fine as they are painted."""
    out = bytearray()
    known = {}
    views, accessors, nodes, meshes, skins, materials, textures, images = ([] for _ in range(8))

    def view(chunk, target=None):
        while len(out) % 4:
            out.append(0)
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(chunk), **({"target": target} if target else {})})
        out.extend(chunk)
        return len(views) - 1

    def accessor(array, kind, code, normalized=False, target=34962, bounds=False):
        # Somebody's faces are one mesh with other paint: it is stored once.
        key = (array.tobytes(), kind, code, normalized, target)
        if key not in known:
            known[key] = store(array, kind, code, normalized, target, bounds)
        return known[key]

    def store(array, kind, code, normalized, target, bounds):
        a = {"bufferView": view(array.tobytes(), target), "componentType": code, "count": len(array), "type": kind}
        if normalized:
            a["normalized"] = True
        if bounds:
            a["min"], a["max"] = array.min(0).tolist(), array.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    def picture(image, quality, share=1.0, clear=95):
        """`quality` 0: exactly as it is. `clear`: how exactly it keeps what is see-through."""
        f = io.BytesIO()
        if share < 1:
            image = image.resize([round(n * share) for n in image.size], Image.Resampling.BOX)
        image.save(f, "WEBP", **({"quality": quality, "alpha_quality": clear, "method": 5} if quality else {"lossless": True, "quality": 100, "method": 6}))
        images.append({"mimeType": "image/webp", "bufferView": view(f.getvalue())})
        textures.append({"source": len(images) - 1})
        return len(textures) - 1

    # Bones, the shared ones first.
    bones = dict(bones or skeleton())
    for e in entries:
        bones.update(e.bones)
    bones = {n: (up, build(np.array(at, float))) for n, (up, at) in bones.items()}
    index = {}
    for name, (parent, at) in bones.items():
        base = np.array(bones[parent][1]) if parent else np.zeros(3)
        index[name] = len(nodes)
        nodes.append({"name": name, "translation": [round(float(v), 5) for v in np.array(at) - base]})
        if parent:
            nodes[index[parent]].setdefault("children", []).append(index[name])
    roots = [index[next(n for n, (up, _) in bones.items() if not up)]]

    signed = lambda n: np.hstack([np.round(n * 127), np.zeros((len(n), 1))]).astype(np.int8)
    # Light on a smooth face shows steps in 8 bits: the normals it falls on get 16.
    fine = lambda n: np.hstack([np.round(n * 32767), np.zeros((len(n), 1))]).astype("<i2")
    for e in entries:
        p, n, hull, uv, joints, weights, faces, names = e.mesh
        p = build(p, worn=e.worn)
        k = np.round(weights * 255).astype(int)
        k[:, 0] += 255 - k.sum(1)
        attributes = {
            "POSITION": accessor(p.astype("<f4"), "VEC3", 5126, bounds=True),
            "NORMAL": accessor(fine(n), "VEC3", 5122, True),
            "TEXCOORD_0": accessor(np.round(np.clip(uv, 0, 1) * 65535).astype("<u2"), "VEC2", 5123, True),
            "JOINTS_0": accessor(joints.astype(np.uint8), "VEC4", 5121),
            "WEIGHTS_0": accessor(k.astype(np.uint8), "VEC4", 5121, True),
        }
        views[accessors[attributes["NORMAL"]]["bufferView"]]["byteStride"] = 8
        if not e.paint:
            attributes["_HULL"] = accessor(signed(hull), "VEC3", 5120, True)
            views[accessors[attributes["_HULL"]]["bufferView"]]["byteStride"] = 4
        colour, mask = e.pictures
        # A drawn face: which dye goes where is known well enough at half its size, and half shut eyes are seen for a blink.
        drawn = e.paint and e.name.startswith("face:")
        fleeting = drawn and e.name.endswith(":half")
        quality = 90 if not drawn else 80 if near else 84
        material = {
            "name": e.name,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": picture(colour if e.paint else colour.convert("RGB"), quality, 0.6 if fleeting else 1, 78 if drawn else 95)},
                "metallicFactor": 0,
            },
            "emissiveTexture": {"index": picture(mask, 74, 0.5 if drawn else 1)},
            "extras": {"dyes": e.dyes, **({"face": True} if e.face else {}), **({"sheer": True} if e.sheer else {}), **({"kind": e.kind} if e.kind else {})},
        }
        if e.gaze:
            lids, eyes = e.gaze
            material["occlusionTexture"] = {"index": picture(lids, 0)}
            material["extras"]["eyes"] = eyes
        if e.opens:
            material["extras"]["opens"] = e.opens
        if e.relief:
            material["normalTexture"] = {"index": picture(e.relief.convert("RGB"), 92)}
        if e.paint:
            material["alphaMode"] = "BLEND"
        if e.both:
            material["doubleSided"] = True
        materials.append(material)
        big = len(p) > 65535
        corners = faces.reshape(-1).astype("<u4" if big else "<u2")
        meshes.append(
            {"name": e.name, "primitives": [{"attributes": attributes, "indices": accessor(corners, "SCALAR", 5125 if big else 5123, target=34963), "material": len(materials) - 1}]}
        )
        inverse = np.tile(np.eye(4, dtype="<f4"), (len(names), 1, 1))
        for i, name in enumerate(names):
            inverse[i, 3, :3] = -np.array(bones[name][1])
        skins.append({"joints": [index[b] for b in names], "inverseBindMatrices": accessor(inverse.reshape(-1, 16), "MAT4", 5126, target=None)})
        nodes.append({"name": e.name, "mesh": len(meshes) - 1, "skin": len(skins) - 1})
        roots.append(len(nodes) - 1)
        print(f"  {e.name}: {len(p)} points, {len(faces)} triangles")

    shapes = []
    for bone, a, b, r in colliders:
        shape = {"capsule": {"offset": a, "tail": b, "radius": r}} if b else {"sphere": {"offset": a, "radius": r}}
        shapes.append({"node": index[bone], "shape": shape})
    springs = []
    for e in entries:
        for s in e.springs:
            stiff = s.get("stiff", 1.0)
            stiff = stiff if isinstance(stiff, (list, tuple)) else [stiff] * len(s["joints"])
            springs.append(
                {
                    "name": e.name,
                    "colliderGroups": [0],
                    "joints": [
                        {"node": index[j], "hitRadius": s.get("radius", 0.02), "stiffness": stiff[i], "gravityPower": s.get("gravity", 0.3), "gravityDir": [0, -1, 0], "dragForce": s.get("drag", 0.5)}
                        for i, j in enumerate(s["joints"])
                    ],
                }
            )
    gltf = {
        "asset": {"version": "2.0", "generator": "Dungeon Surge tools/kit"},
        "extensionsUsed": ["VRMC_vrm", "VRMC_springBone", "KHR_mesh_quantization", "EXT_texture_webp"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": nodes, "meshes": meshes, "skins": skins, "materials": materials,
        "textures": textures, "images": images, "accessors": accessors, "bufferViews": views,
        "extensions": {
            "VRMC_vrm": {
                "specVersion": "1.0",
                "meta": {"name": "Dungeon Surge people", "authors": ["Dungeon Surge"], "licenseUrl": "https://vrm.dev/licenses/1.0/"},
                "humanoid": {"humanBones": {b: {"node": index[b]} for b in human or ()}},
            },
            "VRMC_springBone": {"specVersion": "1.0", "colliders": shapes, "colliderGroups": [{"name": "body", "colliders": list(range(len(shapes)))}], "springs": springs},
        },
    }
    if human is None:
        del gltf["extensions"]["VRMC_vrm"]
        gltf["extensionsUsed"].remove("VRMC_vrm")
    while len(out) % 4:
        out.append(0)
    gltf["buffers"] = [{"byteLength": len(out)}]
    gltf["extensionsUsed"].remove("EXT_texture_webp")
    data = squeeze(with_far(container(gltf, bytes(out))))
    with open(path, "wb") as f:
        f.write(data)
    print(f"{path}: {len(data) / 1e6:.2f} MB")
