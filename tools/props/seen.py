"""Leaves out of a building what the city never shows: its back, and what lies hidden inside.

A building of the city stands in one place (`packages/content/data/city.json`) and the camera never turns, so only
one side of it is ever seen. What the sun reaches stays too, for its shadow. A building that is turned otherwise in
the plan by more than `SLACK` has to be built again.
"""

import json
import math
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PLAN = Path(__file__).resolve().parents[2] / "packages/content/data/city.json"
SLACK = 6
# How steeply the camera looks down (ELEVATION in apps/client/src/scene/iso.ts).
CAMERA = 40


def looks(name, apart=None):
    """The ways to the camera and to the sun from a building, in its own directions.

    What stands turned in many ways is looked at every `apart` degrees between them.
    """
    plan = json.loads(PLAN.read_text(encoding="utf8"))
    turns = [b["turn"] for b in plan["buildings"] + plan["stalls"] if b["id"] == name]
    turns += [b["turn"] for b in plan["background"] + plan["props"] if b["model"] == name]
    from_ = [(0, CAMERA)] + [(light["sunFrom"], light["sunHigh"]) for light in plan["lights"].values()]
    spans = [[t - SLACK, t + SLACK] for t in sorted(set(turns))]
    if apart:
        joined = spans[:1]
        for low, high in spans[1:]:
            if low <= joined[-1][1]:
                joined[-1][1] = high
            else:
                joined.append([low, high])
        spans = [np.linspace(low, high, 1 + math.ceil((high - low) / apart)) for low, high in joined]
    out = []
    for turned in spans:
        for side, high in from_:
            for turn in turned:
                a, h = math.radians(side - turn), math.radians(high)
                out.append((math.sin(a) * math.cos(h), math.sin(h), math.cos(a) * math.cos(h)))
    return np.array(out)


def seen(name, pieces, apart=None):
    ways = looks(name, apart)
    # Not in the plan, or in many places: whole.
    if not 0 < len(ways) <= (60 if apart else 24):
        return pieces
    start = np.cumsum([0] + [len(q.p) for q in pieces])
    tree = BVHTree.FromPolygons([Vector(v) for q in pieces for v in q.p], np.concatenate([q.tri + s for q, s in zip(pieces, start)]).tolist())
    out = []
    for q in pieces:
        c = q.p[q.tri]
        n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
        keep = np.zeros(len(q.tri), bool)
        # The middle, near each corner, and near the middle of each side.
        spots = [np.array(w) @ np.eye(3) for w in ((1 / 3, 1 / 3, 1 / 3), (0.9, 0.05, 0.05), (0.05, 0.9, 0.05), (0.05, 0.05, 0.9), (0.48, 0.48, 0.04), (0.48, 0.04, 0.48), (0.04, 0.48, 0.48))]
        # Of a wide triangle, such as half a panel of plaster, only a corner may show between a window and a post.
        wide = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) > 0.25
        many = [np.array([i + 0.3, j + 0.3, 11 - i - j + 0.4]) / 12 for i in range(12) for j in range(12 - i)]
        for d in ways:
            # Leaves are seen from both sides.
            towards = n @ d
            asked = np.flatnonzero(~keep & ((towards > -0.05) | (q.matter == "leaf")))
            for t in asked:
                side = n[t] if towards[t] > 0 else -n[t] if q.matter == "leaf" else n[t]
                for w in many if wide[t] else spots:
                    if tree.ray_cast(Vector(w @ c[t] + side * 0.004 + d * 0.004), Vector(d), 60)[0] is None:
                        keep[t] = True
                        break
        if keep.any():
            q.tri = q.tri[keep]
            out.append(q)
    return out
