"""Things that were once put together from plain shapes in code, made anew beside the people of today. Part of `build.py`."""

import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from build import RIVET, crack, lathe
from shapes import Piece, linear, noise, rivet, rope, unit, worn

COAL = "#2b1c18"
ASH = "#a79c96"


# --- a bowl of coals ---------------------------------------------------------------

def knocked(p):
    """Where somebody dropped it once, 0 to 1."""
    off = np.arctan2(p[:, 2], p[:, 0]) - 1.15
    return np.exp(-(((off + math.pi) % (2 * math.pi) - math.pi) / 0.24) ** 2)


def beaten(p):
    """Raised from one sheet with a hammer, and moved about for years: hardly round, its rim up and down."""
    a, out = np.arctan2(p[:, 2], p[:, 0]), np.hypot(p[:, 0], p[:, 2])
    rim = np.clip((p[:, 1] - 0.62) / 0.28, 0, 1)
    q = p.copy()
    wide = 1 + 0.022 * np.sin(2 * a + 0.6) + 0.014 * np.sin(3 * a + 2.1) + 0.01 * np.sin(7 * a)
    knock = knocked(p) * rim**2
    wide = wide - 0.085 * knock
    q[:, 0], q[:, 2] = p[:, 0] * wide, p[:, 2] * wide
    q[:, 1] = p[:, 1] + rim**2 * (0.013 * np.sin(2 * a - 1) + 0.007 * np.sin(5 * a)) - 0.03 * knock
    # The hammer's marks lie side by side all over it.
    dents = np.abs(noise(np.stack([a * 5.2, p[:, 1] * 15, out * 15], 1), 77))
    pull = 0.008 * (dents - 0.3)
    q[:, 0] += np.cos(a) * pull
    q[:, 2] += np.sin(a) * pull
    return q


def ember_bed(seed, half, high):
    """What burns under the coals: seen only between them."""
    r = np.random.default_rng(seed)
    rings, around = 7, 26
    p = [(0.0, high + 0.035, 0.0)]
    for i in range(1, rings + 1):
        for a in np.arange(around) / around * 2 * math.pi:
            f = i / rings
            p.append((math.cos(a) * half * f, high + 0.035 * (1 - f * f) + r.normal() * 0.003, math.sin(a) * half * f))
    p = np.array(p)
    tri = [(0, 1 + (j + 1) % around, 1 + j) for j in range(around)]
    for i in range(rings - 1):
        for j in range(around):
            a, b = 1 + i * around + j, 1 + i * around + (j + 1) % around
            tri += [(a, b, b + around), (a, b + around, a + around)]
    heat = np.clip(0.95 - np.hypot(p[:, 0], p[:, 2]) / half * 1.05 + noise(p * 16, seed) * 0.55, 0, 1)[:, None]
    dull, hot = linear("#6d1604"), linear("#ff7d22")
    bed = Piece("glow", p, tri, dull + (hot - dull) * heat)
    bed.burns = True
    return bed


def lump(size, seed):
    """A piece of charcoal: broken at every angle, no two sides alike."""
    r = np.random.default_rng(seed)
    p = unit(r.normal(size=(11, 3))) * r.uniform(0.8, 1.0, (11, 1)) * np.array(size) / 2
    mesh = bmesh.new()
    for v in p:
        mesh.verts.new(v)
    bmesh.ops.convex_hull(mesh, input=mesh.verts)
    mesh.verts.index_update()
    p, f = np.array([v.co[:] for v in mesh.verts]), [[v.index for v in q.verts] for q in mesh.faces]
    mesh.free()
    return worn(p, f, seed, 0.0075, 2, 0, 170, COAL, matter="plain", hew=0.003, pale="#5c463c")


def coals(seed, half, high):
    """Charred lumps heaped close, ash on their edges; many have split, and glow in the split."""
    r = np.random.default_rng(seed)
    out, cracks = [], []
    places = [(0.0, 0.0, 0.24)] + [(0.155, i / 6 * 2 * math.pi + 0.3, 0.225) for i in range(6)]
    places += [(0.29, i / 13 * 2 * math.pi, 0.2) for i in range(13)] + [(0.09, 1.2, 0.15), (0.2, 3.1, 0.16), (0.17, 5.2, 0.14), (0.24, 0.2, 0.13)]
    for i, (far, a, s) in enumerate(places):
        s = s * r.uniform(0.8, 1.25)
        far, a = far + r.normal() * 0.012, a + r.normal() * 0.1
        q = lump((s * r.uniform(1.1, 1.6), s * r.uniform(0.6, 0.85), s), seed + i)
        q.put(rot=(r.uniform(-0.35, 0.35), r.uniform(0, 6.3), r.uniform(-0.35, 0.35)))
        q.put((math.cos(a) * far, high + s * 0.1 + (0.055 if i > 19 else 0.03 * (1 - far / half)), math.sin(a) * far))
        # None through the bowl's side.
        far_ = np.maximum(np.hypot(q.p[:, 0], q.p[:, 2]), 1e-6)
        room = np.interp(q.p[:, 1], (0.64, 0.7, 0.79, 0.893), (0.15, 0.25, 0.325, 0.355)) * (1 - 0.08 * knocked(q.p))
        q.p[:, [0, 2]] *= np.minimum(1, room / far_)[:, None]
        # The flame right above would light them white: they carry their light with them. The flame's on
        # what looks up, ash along the edges, and on their sides the red from below.
        up = np.clip(q.n[:, 1:2], 0, 1)
        low = np.clip(1 - (q.p[:, 1:2] - high) / 0.045, 0, 1) * np.clip(0.75 - q.n[:, 1:2], 0, 1)
        ash = up * np.clip(noise(q.p * 24, seed + i)[:, None] * 1.6 - 0.1, 0, 1)
        q.color = q.color * (0.2 + 0.4 * up**2) + linear(ASH) * ash * 0.06 + linear("#d8480f") * low * 0.6
        q.matter = "glow"
        out.append(q)
        if s > 0.12 and i % 3:
            # The split runs right across it, over whichever sides look up.
            tree = BVHTree.FromPolygons([Vector(v) for v in q.p], q.tri.tolist())
            c, w, long = q.p.mean(0), r.uniform(0, 6.3), s * 0.5
            d = np.array([math.cos(w), math.sin(w)])
            e = np.array([-d[1], d[0]]) * s
            way = [c[[0, 2]] + d * long * t + e * b_ for t, b_ in zip((-1, -0.45, 0, 0.5, 1), r.uniform(-0.1, 0.1, 5))]
            cracks.append(crack(tree, way[1:], 0.0052, seed + 200 + i, "#ff9130", rough=0.0014))
            cracks.append(crack(tree, way[1::-1], 0.0045, seed + 230 + i, "#e8661c", rough=0.0014))
            if i % 2:
                cracks.append(crack(tree, [way[2], way[2] + e * 0.22 + d * long * 0.2, way[2] + e * 0.42], 0.0036, seed + 260 + i, "#e8661c", rough=0.0014))
    for q in cracks:
        q.matter, q.burns = "glow", True
        q.p[:, 1] -= 0.0042
        # Where it left the lump there is nothing to draw it on.
        q.tri = q.tri[np.ptp(q.p[q.tri][:, :, 1], axis=1) < 0.03]
    return out + cracks


def brazier(seed=6100):
    """An iron bowl somebody beat out by hand and others have carried about since, on three bent legs."""
    r = np.random.default_rng(seed)
    bowl = lathe([(0.03, 0.592), (0.17, 0.607), (0.3, 0.672), (0.385, 0.775), (0.415, 0.868), (0.436, 0.872), (0.447, 0.888), (0.437, 0.906),
                  (0.405, 0.908), (0.388, 0.893), (0.36, 0.79), (0.28, 0.7), (0.16, 0.64), (0.03, 0.628)], 40, seed, "#5f5958", voxel=0.0105, rub=2, tris=3000)
    bowl.p = beaten(bowl.p)
    # Rust where water stood, a bright line where hands and the poker went over the rim.
    red = np.clip(noise(bowl.p * [7, 5, 7], seed + 3) * 1.6 - 0.35, 0, 1)[:, None]
    bowl.color = bowl.color * (1 - red * 0.6) + linear("#8a5238") * red * 0.6
    out = [bowl]
    # Soot where the fire has licked it from inside is left to the shade; the coals fill it to a hand below the rim.
    out.append(ember_bed(seed + 10, 0.352, 0.795))
    out += coals(seed + 20, 0.352, 0.8)
    for i in range(3):
        a = i / 3 * 2 * math.pi + 0.4 + r.normal() * 0.05
        at = lambda out_, up, side=0.0: (math.cos(a) * out_ - math.sin(a) * side, up, math.sin(a) * out_ + math.cos(a) * side)
        lean = r.uniform(-0.02, 0.02)
        path = [at(0.412, 0.83), at(0.375, 0.72), at(0.3, 0.6, lean), at(0.255, 0.42, lean), at(0.29, 0.2, lean * 2), at(0.375, 0.04, lean * 2), at(0.43, 0.02, lean), at(0.445, 0.055, lean)]
        leg = rope(path, 0.0245 * r.uniform(0.94, 1.08), "#7b7370", seed + 60 + i, twist=0.0, matter="iron", steps=26, around=7)
        leg.ends = None
        # Hammered shut at both ends.
        for end in (leg.p[:7], leg.p[-7:]):
            end[:] = end.mean(0) + (end - end.mean(0)) * 0.15
        out.append(leg)
        for up, far in ((0.835, 0.433), (0.745, 0.405)):
            out.append(rivet(at(far, up), at(1, -0.25), 0.024, RIVET, seed + 70 + i * 2 + int(up * 100)))
    # A hoop holds the legs together: forged shut, not quite level.
    t = np.linspace(0, 2 * math.pi, 15)
    hoop = rope([(math.cos(w) * 0.262, 0.4 + 0.012 * math.sin(w + 1), math.sin(w) * 0.262) for w in t], 0.0155, "#7b7370", seed + 90, twist=0.0, matter="iron", steps=36, around=6)
    hoop.ends = None
    out.append(hoop)
    # Two rings to carry it by, on eyes under the rim.
    for i, a in enumerate((2.55, 5.75)):
        n = np.array([math.cos(a), 0, math.sin(a)])
        s = np.array([-math.sin(a), 0, math.cos(a)])
        out.append(rivet(n * 0.428 + [0, 0.84, 0], n, 0.034, RIVET, seed + 95 + i))
        ring = [n * (0.448 + 0.012 * (1 - math.cos(w))) + s * math.sin(w) * 0.062 + np.array([0, 0.84 - 0.062 * (1 - math.cos(w)), 0]) for w in np.linspace(0, 2 * math.pi, 11)]
        q = rope(ring, 0.0125, "#8b8386", seed + 97 + i, twist=0.0, matter="iron", steps=22, around=6)
        q.ends = None
        out.append(q)
    return out


PROPS = {"brazier": brazier}
