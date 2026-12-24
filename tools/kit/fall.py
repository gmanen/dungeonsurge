"""Run by drape.py inside Blender: one garment falls on its dummy. blender -b --python fall.py -- <folder>"""

import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

folder = Path(sys.argv[sys.argv.index("--") + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
UP = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)  # y up to z up
got = np.load(folder / "in.npz")
q, skin, how = got["q"], got["body"], json.loads(str(got["how"]))


def thing(name, p, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata((p.reshape(-1, 3) @ UP.T).tolist(), [], faces.tolist())
    m.update()
    o = bpy.data.objects.new(name, m)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return o


r, c, _ = skin.shape
i = np.arange(r * c).reshape(r, c)
j = np.roll(i, -1, 1)
body = thing("body", skin, np.concatenate([np.stack([i[:-1], i[1:], j[1:]], -1).reshape(-1, 3), np.stack([i[:-1], j[1:], j[:-1]], -1).reshape(-1, 3)]))
body.modifiers.new("hit", "COLLISION")
body.collision.thickness_outer, body.collision.thickness_inner, body.collision.cloth_friction = 0.006, 0.02, 2

rows, cols, _ = q.shape
rng = np.random.default_rng(how.get("seed", 5))
t, u = np.linspace(0, 1, rows)[:, None], np.linspace(0, 1, cols)[None]
uneven = sum(np.sin(u * math.tau * (k + 0.5) * how.get("waves", 5) / 3 + rng.uniform(0, 6)) for k in range(1, 4)) / 3
k = 1 + (how["full"] - 1 + 0.10 * uneven) * t**0.8
# It starts spread out like an opened umbrella, as long down its slope as it hangs, and drops into folds.
wide = q.copy()
if "gather" in how:  # how many folds it is laid in, and how deep
    count, deep = how["gather"]
    k = k + deep * t**0.7 * np.cos((u + 0.025 * np.sin(u * 9 + rng.uniform(0, 6))) * math.tau * count) / 0.25
wide[..., 0] *= k
wide[..., 2] *= k
out, down = np.hypot(wide[..., 0] - q[..., 0], wide[..., 2] - q[..., 2]), q[0, :, 1] - q[..., 1]
wide[..., 1] = q[0, :, 1] - np.sqrt(np.maximum(down**2 - out**2, (0.3 * down) ** 2))
wide += rng.normal(0, 0.0015, q.shape) * t[..., None]
i = np.arange(rows * cols).reshape(rows, cols)
o = thing("cloth", wide, np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4))
pin = o.vertex_groups.new(name="pin")
for row, hold in enumerate(how.get("pins", [1])):
    pin.add(i[row].tolist(), hold, "REPLACE")
for side, held in how.get("sides", {}).items():  # edges sewn down for so many rows
    pin.add(i[:held, 0 if side == "first" else -1].tolist(), 0.9, "REPLACE")
fall = o.modifiers.new("fall", "CLOTH")
s, hit = fall.settings, fall.collision_settings
s.quality, s.mass, s.air_damping = 7, how.get("mass", 0.35), 2
s.tension_stiffness = s.compression_stiffness = 25
s.shear_stiffness, s.bending_stiffness = 8, how.get("bend", 4)
s.vertex_group_mass = "pin"
hit.collision_quality, hit.distance_min, hit.use_self_collision = 4, 0.005, False
frames = how.get("frames", 80)
fall.point_cache.frame_start, fall.point_cache.frame_end, scene.frame_end = 1, frames, frames
if "wind" in how:
    x, y, z, strength = how["wind"]
    bpy.ops.object.effector_add(type="WIND", location=(0, 0, 1))
    wind = bpy.context.object
    wind.rotation_euler = Vector((x, -z, y)).to_track_quat("Z", "Y").to_euler()
    wind.field.strength, wind.field.noise = strength, 1.5
lean = how.get("lean", 0)  # she stands with one hip out: down is not straight down the body
scene.gravity = (9.81 * math.sin(lean), 0, -9.81 * math.cos(lean))
for frame in range(1, frames + 1):
    scene.frame_set(frame)
e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
v = np.empty(rows * cols * 3, np.float32)
e.data.vertices.foreach_get("co", v)
np.savez(folder / "out.npz", q=v.reshape(rows, cols, 3).astype(float) @ UP)
