"""Things that were once put together from plain shapes in code, made anew beside the people of today. Part of `build.py`."""

import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from build import RIVET, blob, crack, lathe, melted
from shapes import Piece, linear, noise, prism, rivet, rope, smooth, smooth_normals, through, unit, worn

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


# --- a guard of stone ---------------------------------------------------------------------

STONE = "#a89c90"
WORN_STONE = "#d8cbba"
OLD_STONE = "#857b72"


def capsule(a, b, r0, r1, around=14):
    """A rounded length from `a` to `b`, to be melted into others."""
    a, b = np.array(a, float), np.array(b, float)
    y = (b - a) / np.linalg.norm(b - a)
    x = unit(np.cross(y, [[0.31, 0.2, 0.93]]))[0]
    z = np.cross(x, y)
    rings = [(a - y * r0 * math.cos(w), r0 * math.sin(w)) for w in np.linspace(0.05, math.pi / 2, 5)]
    rings += [(b + y * r1 * math.cos(w), r1 * math.sin(w)) for w in np.linspace(math.pi / 2, 0.05, 5)]
    p = [tuple(m + (x * math.cos(t) + z * math.sin(t)) * k) for m, k in rings for t in np.arange(around) / around * 2 * math.pi]
    n = len(rings)
    f = [list(range(around))[::-1], list(range((n - 1) * around, n * around))]
    f += [[i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j] for i in range(n - 1) for j in range(around)]
    return p, f


def hewn_from(parts, seed, tris, voxel=0.011, color=STONE, rub=2, hew=0.0035):
    p, f = melted(parts)
    return worn(p, f, seed, voxel, rub, 0, tris, color, matter="stone", hew=hew, pale=WORN_STONE)


def turned(profile, seed, tris, squash=1.0, color=STONE, voxel=0.011, front=None):
    """A plate that goes round the body: `profile` is (radius, height), flatter from front to back by `squash`."""
    n = 28
    p, f = [], []
    for rad, y in profile:
        for a in np.arange(n) / n * 2 * math.pi:
            x, z = rad * math.cos(a), rad * math.sin(a) * squash
            p.append((x, y, z + (front(x, y) if front and z > 0 else 0)))
    m = len(profile)
    f = [list(range(n)), list(range((m - 1) * n, m * n))[::-1]] + [[i * n + (j + 1) % n, i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n] for i in range(m - 1) for j in range(n)]
    return worn(p, f, seed, voxel, 2, 0, tris, color, matter="stone", hew=0.003, pale=WORN_STONE)


def mantle(seed, foot, top):
    """A cloak of stone behind the figure, from shoulder to shoulder, falling in deep folds."""
    rows, cols, thick = 12, 45, 0.035
    P = []
    for v in np.linspace(0, 1, rows):
        y = top - (top - foot) * v
        out, in_ = [], []
        for u in np.linspace(-1, 1, cols):
            a = -math.pi / 2 + u * (1.9 - 0.18 * v)
            fold = math.sin(u * 13 + 0.9 * math.sin(v * 3 + seed)) * (0.006 + 0.034 * v)
            wide = 0.285 + 0.075 * v**0.8
            for far, where in ((0, out), (-thick, in_)):
                k = wide + fold + far
                where.append((math.cos(a) * k, y - 0.03 * (1 - v) * abs(u) ** 3, math.sin(a) * k * (0.62 + 0.18 * v) - 0.02))
        P.append(out + in_[::-1])
    n = cols * 2
    p = [q for ring in P for q in ring]
    f = [list(range(n))[::-1], list(range((rows - 1) * n, rows * n))] + [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(rows - 1) for j in range(n)]
    return worn(p, f, seed, 0.013, 2, 0, 1700, STONE, matter="stone", hew=0.004, pale=WORN_STONE)


def slab(half, y0, y1, seed, color, tris):
    """A squared block whose corners have suffered."""
    r = np.random.default_rng(seed)
    p, f = [], []
    pts = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        cut = r.uniform(0.015, 0.035)
        for dx, dz in (((0, 1), (1, 0)) if sx * sz > 0 else ((1, 0), (0, 1))):
            pts.append((sx * (half - dx * cut), sz * (half - dz * cut)))
    m = len(pts)
    p = [(x, y, z) for y in (y0, y1) for x, z in pts]
    f = [list(range(m)), list(range(m, 2 * m))[::-1]] + [[j, j + m, (j + 1) % m + m, (j + 1) % m] for j in range(m)]
    # One corner was knocked off, by whatever took the head.
    q = worn(p, f, seed, 0.016, 4, 0, tris, color, matter="stone", hew=0.005, pale=WORN_STONE)
    return q


def split(pieces, line, wide, seed, color="#2c2420"):
    """A crack over the uppermost of these pieces."""
    whole = np.cumsum([0] + [len(q.p) for q in pieces])
    tree = BVHTree.FromPolygons([Vector(v) for q in pieces for v in q.p], np.concatenate([q.tri + n for q, n in zip(pieces, whole)]).tolist())
    return crack(tree, line, wide, seed, color)


def helm(seed):
    """Its rim at the origin, its visor to +z: empty, with a slit for the eyes and holes to breathe through."""
    shell = [(0.001, 0.265), (0.07, 0.25), (0.115, 0.19), (0.125, 0.08), (0.118, 0.0), (0.15, -0.005), (0.158, 0.09), (0.148, 0.2), (0.1, 0.285), (0.001, 0.315)]
    n, m = 26, len(shell)
    p = [(rad * math.cos(a), y, rad * math.sin(a) * 1.1) for rad, y in shell for a in np.arange(n) / n * 2 * math.pi]
    f = [list(range(n)), list(range((m - 1) * n, m * n))[::-1]] + [[i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n] for i in range(m - 1) for j in range(n)]
    bowl = worn(p, f, seed, 0.009, 2, 0, 900, STONE, matter="stone", hew=0.003, pale=WORN_STONE)
    # The visor comes to a ridge in front.
    rows, cols, P = 7, 15, []
    for v in np.linspace(0, 1, rows):
        ring = [[], []]
        for u in np.linspace(-1, 1, cols):
            a = math.pi / 2 - u * 1.25
            beak = 0.075 * math.exp(-(u * 2.3) ** 2) * math.sin(math.pi * (0.2 + 0.65 * v))
            for k, far in enumerate((0.022, -0.012)):
                rad = 0.158 + far + beak * (k == 0)
                ring[k].append((math.cos(a) * rad, 0.035 + 0.18 * v - 0.02 * abs(u), math.sin(a) * rad * 1.1))
        P.append(ring[0] + ring[1][::-1])
    n = cols * 2
    p = [q for ring in P for q in ring]
    f = [list(range(n)), list(range((rows - 1) * n, rows * n))[::-1]] + [[(i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n, i * n + j] for i in range(rows - 1) for j in range(n)]
    visor = worn(p, f, seed + 1, 0.008, 2, 0, 520, STONE, matter="stone", hew=0.002, pale=WORN_STONE)
    out = [bowl, visor]
    tree = BVHTree.FromPolygons([Vector(v) for v in visor.p], visor.tri.tolist())

    def mark(points, half):
        """Something dark that was cut into the visor: a strip through (x, y) seen from the front."""
        p, tri = [], []
        for x, y in points:
            for s in (-1, 1):
                hit = tree.ray_cast(Vector((x, y + s * half, 1)), Vector((0, 0, -1)))[0]
                p.append((x, y + s * half, (hit.z if hit else 0.1) + 0.003))
        for i in range(len(points) - 1):
            tri += [(2 * i, 2 * i + 2, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 1)]
        out.append(Piece("plain", np.array(p), np.array(tri), linear("#1d1715"), normal=np.tile([0.0, 0, 1], (len(p), 1))))

    for s in (-1, 1):
        mark([(s * x, 0.165 + 0.1 * abs(x) * 0.4) for x in np.linspace(0.02, 0.115, 6)][::s], 0.008)
        for i in range(3):
            mark([(s * (0.045 + 0.026 * i) + d, 0.1 - 0.008 * i) for d in (-0.006, 0.006)], 0.011)
    # A hinge on either side.
    out += [rivet((s * 0.166, 0.13, 0.03), (s, 0, 0.1), 0.022, WORN_STONE, seed + 3) for s in (-1, 1)]
    for q in out[-2:]:
        q.matter = "stone"
    return out


def stone_guard(seed=7100):
    """Somebody in armour who kept watch here in stone: both hands on the pommel of a sword that stands between the feet.
    The head is gone. What lies before the base is a helmet, and it is empty."""
    r = np.random.default_rng(seed)
    base = [slab(0.475, 0.0, 0.23, seed, OLD_STONE, 620), slab(0.38, 0.225, 0.45, seed + 1, STONE, 560)]
    y = 0.445
    body = []
    for s in (-1, 1):
        # The left foot is a little in front.
        z = 0.045 if s > 0 else -0.02
        x = s * 0.115
        body.append(hewn_from([capsule((x, y + 0.04, z - 0.03), (x + s * 0.045, y + 0.025, z + 0.14), 0.056, 0.028), capsule((x, y + 0.05, z), (x + s * 0.004, y + 0.29, z + 0.012), 0.05, 0.073)], seed + 4 + s, 520))
        # Plates over the instep.
        body += [turned([(0.062, 0), (0.064, 0.012), (0.05, 0.026)], seed + 8 + s + 3 * k, 90, 0.8).put((x + s * 0.01 * (1 + k), y + 0.062 - 0.012 * k, z + 0.035 + 0.035 * k), (0.5, 0, 0)) for k in range(2)]
        body.append(hewn_from([blob((x + s * 0.004, y + 0.325, z + 0.028), (0.075, 0.062, 0.07)), blob((x + s * 0.072, y + 0.325, z + 0.01), (0.02, 0.05, 0.045))], seed + 14 + s, 260))
        body.append(hewn_from([capsule((x, y + 0.35, z + 0.01), (s * 0.1, y + 0.55, 0), 0.078, 0.1)], seed + 17 + s, 240))
    # The skirt: hoops of plate, each over the one below it.
    for k in range(3):
        rad = 0.262 - 0.028 * k
        body.append(turned([(rad - 0.03, 0), (rad + 0.012, 0.0), (rad + 0.006, 0.03), (rad - 0.028, 0.095)], seed + 20 + k, 420, 0.8).put((0, y + 0.44 + 0.062 * k, 0)))
    body.append(turned([(0.185, 0), (0.2, 0.004), (0.2, 0.042), (0.185, 0.046)], seed + 24, 300, 0.8).put((0, y + 0.62, 0)))
    ridge = lambda x, h: 0.038 * max(0, 1 - abs(x) / 0.12) * math.sin(min(1, max(0, (h - 0.02) / 0.34)) * math.pi)
    body.append(turned([(0.178, 0), (0.19, 0.04), (0.232, 0.16), (0.242, 0.25), (0.215, 0.34), (0.14, 0.41), (0.11, 0.425)], seed + 25, 1000, 0.76, front=ridge).put((0, y + 0.645, 0)))
    # A collar, and in it where the neck broke.
    neck = turned([(0.135, 0), (0.115, 0.03), (0.105, 0.07), (0.116, 0.085)], seed + 26, 300, 0.9).put((0, y + 1.055, 0))
    stump = hewn_from([capsule((0, y + 1.05, 0), (0.012, y + 1.13, -0.005), 0.085, 0.07)], seed + 27, 200, color="#cdbfae", hew=0.02)
    body += [neck, stump, mantle(seed + 30, y + 0.0, y + 1.07)]
    top = y + 0.735
    for s in (-1, 1):
        shoulder, elbow = np.array([s * 0.29, y + 0.95, 0.0]), np.array([s * 0.345, y + 0.7, 0.05])
        wrist = np.array([s * 0.075, top + 0.012 + 0.012 * s, 0.275])
        body.append(hewn_from([capsule(shoulder, elbow, 0.066, 0.055)], seed + 40 + s, 200))
        body.append(hewn_from([blob(tuple(elbow), (0.066, 0.06, 0.066)), blob(tuple(elbow + [s * 0.05, 0, -0.01]), (0.022, 0.05, 0.05))], seed + 43 + s, 240))
        body.append(hewn_from([capsule(elbow, wrist, 0.055, 0.042)], seed + 46 + s, 220))
        # The gauntlet's cuff opens towards the elbow.
        d = (wrist - elbow) / np.linalg.norm(wrist - elbow)
        body.append(hewn_from([capsule(wrist - d * 0.15, wrist - d * 0.02, 0.068, 0.044)], seed + 49 + s, 220))
        # Three plates over the shoulder; on the right one the lowest has broken off.
        for k in range(3 if s < 0 else 2):
            body.append(hewn_from([blob((s * (0.27 + 0.03 * k), y + 1.0 - 0.062 * k, 0.0), (0.118 - 0.012 * k, 0.07 - 0.006 * k, 0.135 - 0.012 * k))], seed + 52 + 3 * k + s, 340))
        # A hand, its fingers over the pommel.
        hand = [capsule(wrist, (s * 0.02, top + 0.028 + 0.012 * s, 0.3), 0.036, 0.032)]
        for k in range(4):
            x = s * (0.055 - 0.026 * k)
            hand.append(capsule((x, top + 0.036 + 0.012 * s, 0.318), (x - s * 0.004, top - 0.012 + 0.012 * s, 0.343 - 0.004 * abs(k - 1)), 0.0145, 0.0125, 8))
        body.append(hewn_from(hand, seed + 62 + s, 520, 0.007, hew=0.0015))
    # The sword is of the same stone, its edge chipped.
    n = 12
    notch = lambda: np.where(r.random(n) < 0.3, r.uniform(0.008, 0.024, n), 0)
    h = np.linspace(0.05, 0.56, n)
    left, right = 0.047 - notch(), 0.047 - notch()
    q, f = prism([(0, 0)] + [(float(a), float(v)) for a, v in zip(left, h)] + [(-float(a), float(v)) for a, v in zip(right[::-1], h[::-1])], 0.036)
    blade = worn(q, f, seed + 70, 0.008, 2, 0, 420, STONE, matter="stone", hew=0.003, pale=WORN_STONE).put((0, y - 0.004, 0.3))
    guard = hewn_from([capsule((-0.15, y + 0.548, 0.3), (0, y + 0.565, 0.3), 0.02, 0.027), capsule((0.15, y + 0.548, 0.3), (0, y + 0.565, 0.3), 0.02, 0.027)], seed + 71, 260, 0.008)
    grip = hewn_from([capsule((0, y + 0.56, 0.3), (0, top - 0.01, 0.3), 0.02, 0.022), blob((0, top + 0.008, 0.3), (0.036, 0.032, 0.036))], seed + 72, 200, 0.008)
    body += [blade, guard, grip]
    empty = [q.put(rot=(-1.18, 0, 0.12)).put((0, 0, 0), (0, 0.55, 0)) for q in helm(seed + 80)]
    low = min(q.p[:, 1].min() for q in empty)
    empty = [q.put((-0.52, -low - 0.004, 0.66)) for q in empty]
    lines = [split(base, [(-0.42, 0.43), (-0.3, 0.31), (-0.22, 0.33), (-0.12, 0.2)], 0.012, seed + 90), split(base, [(0.4, -0.05), (0.28, 0.06), (0.3, 0.17), (0.17, 0.3)], 0.009, seed + 91)]
    return base + body + empty + lines


# --- what the spiders keep ----------------------------------------------------------------

SILK, SILK_DARK = "#d6cbb8", "#a99d8a"


def wrapped(parts, seed, tris, voxel=0.017, taut=26):
    """A body under many layers: what lies between its limbs is spanned over, and it is wound all over in fine lines."""
    p, f = melted(parts)
    p, tri = through(p, f, "REMESH", mode="VOXEL", voxel_size=voxel)
    first = p.copy()
    for _ in range(3):
        # Pulled in where it stands out, never into the hollows: that is what a thread does.
        q = smooth(p, tri, taut // 3)
        n = smooth_normals(q, tri)
        in_ = np.einsum("ij,ij->i", first - q, n)
        p = q + n * np.clip(in_, 0, 0.02)[:, None]
    n = smooth_normals(p, tri)
    r = np.random.default_rng(seed)
    fine = np.zeros(len(p))
    for k in range(3):
        d = unit((np.array([0, 1.0, 0]) + r.normal(size=3) * 0.55)[None])[0]
        fine += np.sin(p @ d * r.uniform(95, 130) + noise(p * 5, seed + k) * 2.4)
    p = p + n * (fine / 3 * 0.0035)[:, None]
    low = np.clip(p[:, 1] / 0.25, 0, 1)
    c = linear(SILK_DARK) * (1 + 0.28 * fine[:, None] / 3 + noise(p * 6, seed + 9)[:, None] * 0.16) * (0.7 + 0.3 * low)[:, None]
    few, t = through(p, tri, "DECIMATE", ratio=min(1, tris / len(tri)))
    tree = KDTree(len(p))
    for i, v in enumerate(p):
        tree.insert(v, i)
    tree.balance()
    near = [tree.find(v)[1] for v in few]
    return Piece("plain", few, t, c[near], n[near])


def bands(body, spine, turns, seed, wide=(0.008, 0.019), steps=26, reach=0.7, slant=0.34):
    """Ribbons of thread wound round a body along `spine` (points), each at a slant of its own, crossing one another. They
    are taut: from what stands out they go straight to the next that does, over the hollows in between."""
    r = np.random.default_rng(seed)
    tree = BVHTree.FromPolygons([Vector(v) for v in body.p], body.tri.tolist())
    spine = np.array(spine, float)
    out = []
    for i in range(turns):
        u = (i + 0.5 + r.uniform(-0.4, 0.4)) / turns * (len(spine) - 1)
        k = int(np.clip(u, 0, len(spine) - 2))
        mid, way = spine[k] + (spine[k + 1] - spine[k]) * (u - k), spine[k + 1] - spine[k]
        ax = unit((unit(way[None])[0] + r.normal(size=3) * slant)[None])[0]
        x = unit(np.cross(ax, [[0.3, 0.1, 0.95]]))[0]
        z = np.cross(ax, x)
        half = r.uniform(*wide)
        flat_ = []
        for t in np.arange(64) / 64 * 2 * math.pi:
            d = x * math.cos(t) + z * math.sin(t)
            for s in (-1, 0, 1):
                hit = tree.ray_cast(Vector(mid + ax * s * half + d * reach), Vector(-d), reach)[0]
                if hit is not None:
                    v = np.array(hit) - mid
                    flat_.append((v @ x, v @ z))
        if len(flat_) < 12:
            continue
        # The way of a taut thread round these points.
        pts = sorted(set(flat_))
        turn_ = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        low, high = [], []
        for hull, q in ((low, pts), (high, pts[::-1])):
            for v in q:
                while len(hull) > 1 and turn_(hull[-2], hull[-1], v) <= 0:
                    hull.pop()
                hull.append(v)
        ring = np.array(low[:-1] + high[:-1] + low[:1])
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        at = np.linspace(0, long[-1], steps + 1)
        ring = np.stack([np.interp(at, long, ring[:, 0]), np.interp(at, long, ring[:, 1])], 1)
        away = unit(ring - ring[:-1].mean(0))
        P = []
        for j, (q, d) in enumerate(zip(ring, away)):
            w = half * (0.8 + 0.3 * math.sin(j / steps * 4 * math.pi + i))
            for s, lift in ((-1, 0.001), (0, 0.005), (1, 0.001)):
                e = q + d * lift
                P.append(mid + x * e[0] + z * e[1] + ax * s * w)
        P = np.array(P)
        P[:, 1] = np.maximum(P[:, 1], 0.004) if body.p[:, 1].min() > -0.05 else P[:, 1]
        T = np.array([t for j in range(steps) for o in (3 * j, 3 * j + 1) for t in ((o, o + 3, o + 4), (o, o + 4, o + 1))])
        n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        if np.einsum("ij,ij->i", n, P[T].mean(1) - mid).sum() < 0:
            T = T[:, ::-1]
        tone = np.tile([0.62, 1.05, 0.86], len(P) // 3)[:, None] * r.uniform(0.82, 1.05)
        out.append(Piece("plain", P, T, linear(SILK) * tone, smooth_normals(P, T)))
    return out


def stays(body, feet, seed):
    """Taut threads that hold it: from its side to where they are stuck, a little fan at their end."""
    r = np.random.default_rng(seed)
    tree = BVHTree.FromPolygons([Vector(v) for v in body.p], body.tri.tolist())
    out = []
    for foot in feet:
        foot = np.array(foot, float)
        hit = np.array(tree.find_nearest(Vector(foot + [0, 0.3, 0] if foot[1] < 0.1 else foot))[0])
        for k in range(2):
            end = foot + r.normal(size=3) * [0.07, 0, 0.07] * (k > 0)
            q = rope([hit, (hit + end) / 2 - [0, 0.012, 0], end], 0.0075 - 0.002 * k, SILK, seed + k, 0, "plain", 5, 4)
            q.ends = None
            out.append(q)
    return out


def boot(seed, color="#6d4a32"):
    """Its sole at y = 0, the toe to +z, the shaft up; worn at the heel."""
    foot = [capsule((0, 0.055, -0.03), (0, 0.045, 0.13), 0.052, 0.042), capsule((0, 0.06, -0.035), (0, 0.24, -0.045), 0.052, 0.062)]
    p, f = melted(foot)
    p = [(x, max(y, 0.012), z) for x, y, z in p]
    shoe = worn(p, f, seed, 0.009, 2, 0, 480, color, matter="leather", hew=0.004, pale="#b98b62")
    sole = worn(*prism([(0.05 * math.cos(a) * (1 if math.sin(a) > 0 else 0.86), 0.055 + 0.128 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 15)[:-1]], 0.026), seed + 1, 0.008, 2, 0, 160, "#3d2a20", matter="leather").put(rot=(math.pi / 2, 0, 0)).put((0, 0.012, 0))
    turn = [(math.cos(a) * 0.063, 0.215 + 0.004 * math.sin(3 * a), -0.044 + math.sin(a) * 0.063) for a in np.linspace(0, 2 * math.pi, 13)]
    cuff = rope(turn, 0.014, "#8a6242", seed + 2, 0, "leather", 18, 6)
    return [shoe, sole, cuff]


def moved(pieces, at, rot=(0, 0, 0)):
    return [q.put(at, rot) for q in pieces]


def cocoon_sitting(seed=7500, lit=False):
    """Somebody who sat down against nothing and was wound up like that: the head sunk on the chest, the knees drawn up. One
    boot came out. With `lit`, the lantern in the lap still burns."""
    up = 0.36 if not lit else 0.27
    parts = [
        blob((0, 0.17, -0.12), (0.19, 0.17, 0.17)), capsule((0, 0.2, -0.13), (0, 0.5, -0.17), 0.165, 0.175),
        capsule((-0.17, 0.55, -0.15), (0.17, 0.53, -0.15), 0.085, 0.085), blob((0.02, 0.74, -0.09), (0.115, 0.13, 0.125)),
        # What was spun over the hollows: neck, lap, and between the shins.
        capsule((0.01, 0.54, -0.12), (0.02, 0.7, -0.09), 0.2, 0.135), blob((0, 0.36, 0.02), (0.225, 0.24, 0.2)), blob((0, 0.2, 0.17), (0.17, 0.2 if not lit else 0.14, 0.16)),
    ]
    for s in (-1, 1):
        knee = (s * (0.12 if not lit else 0.2), up + 0.03 * s, 0.25)
        ankle = (s * (0.09 if not lit else 0.13), 0.07, 0.36 if s < 0 else 0.3)
        parts += [capsule((s * 0.09, 0.14, -0.05), knee, 0.095, 0.075), capsule(knee, ankle, 0.073, 0.05), capsule((s * 0.2, 0.52, -0.13), (s * 0.21, 0.3, -0.02), 0.06, 0.055)]
        parts.append(capsule((s * 0.21, 0.3, -0.02), (s * 0.05, 0.3, 0.15), 0.052, 0.045))
        if s < 0:
            parts.append(capsule(ankle, (s * 0.09, 0.055, 0.46), 0.05, 0.04))
    body = wrapped(parts, seed, 1500)
    out = [body] + bands(body, [(0, 0.1, 0.02), (0, 0.3, 0.02), (0, 0.55, -0.12), (0.02, 0.8, -0.1)], 15, seed + 1, (0.016, 0.036), slant=0.26)
    out += bands(body, [(-0.1, 0.08, 0.42), (-0.12, up, 0.2)], 3, seed + 2, (0.014, 0.022), 16, 0.14, 0.2)
    # Round the head as well, this way and that.
    out += bands(body, [(0.02, 0.66, -0.1), (0.02, 0.8, -0.1)], 4, seed + 8, (0.014, 0.026), 18, 0.4, 0.8)
    # The other foot: the boot, where the winding ends above the ankle.
    out += moved(boot(seed + 3), (0.105, 0.0, 0.335) if not lit else (0.15, 0.0, 0.335), (0, 0.35, 0))
    if lit:
        # So close to a flame anything pale turns white.
        for q in out:
            q.color = q.color * 0.36
        glow = blob((0.02, 0.36, 0.2), (0.085, 0.1, 0.075), 16, 10)
        q = Piece("glow", np.array(glow[0]), np.array([t for face in glow[1] for t in ((face[0], face[1], face[2]), (face[0], face[2], face[3]))]), linear("#ffb45a"))
        k = np.clip(1.15 - np.abs(q.p[:, 1:2] - 0.36) / 0.11, 0.3, 1)
        q.color = linear("#c8641e") + (linear("#ffcf80") - linear("#c8641e")) * k
        q.burns = True
        out.append(q)
        out += bands(q, [(0.02, 0.28, 0.2), (0.02, 0.44, 0.2)], 4, seed + 6, (0.006, 0.011), 18, 0.3)
        for t in out[-4:]:
            t.color = t.color * 0.3
    feet = [(-0.52, 0.004, 0.1), (0.5, 0.004, -0.12), (-0.38, 0.004, -0.46), (0.46, 0.004, 0.34), (0.12, 0.004, -0.55)]
    return out + stays(body, feet, seed + 4)


def cocoon_hanging(seed=7600):
    """Head down, the arms bound to the sides: broad at the shoulders, narrow at the feet, where the thread goes up. Its
    lowest point is a little over the ground: hang it higher."""
    parts = [
        blob((0.015, -0.47, 0.02), (0.1, 0.12, 0.11)), capsule((-0.14, -0.3, 0), (0.14, -0.28, 0), 0.095, 0.095), capsule((0, -0.26, 0), (0, 0.02, 0), 0.165, 0.14),
        capsule((-0.21, -0.27, 0.01), (-0.18, 0.05, 0.05), 0.058, 0.05), capsule((0.21, -0.25, 0.01), (0.17, 0.06, 0.06), 0.058, 0.05),
        capsule((-0.07, 0.02, 0), (-0.075, 0.28, 0.06), 0.095, 0.07), capsule((-0.075, 0.28, 0.06), (-0.04, 0.55, 0.0), 0.068, 0.048),
        capsule((0.01, -0.44, 0.015), (0, -0.27, 0), 0.115, 0.19), blob((0, 0.02, 0.02), (0.2, 0.26, 0.15)), capsule((0, 0.1, 0.03), (0, 0.42, 0.03), 0.14, 0.075),
        capsule((0.07, 0.02, 0), (0.09, 0.24, 0.09), 0.095, 0.072), capsule((0.09, 0.24, 0.09), (0.05, 0.47, 0.02), 0.068, 0.05),
    ]
    body = wrapped(parts, seed, 1400)
    out = [body] + bands(body, [(0.01, -0.52, 0.01), (0, -0.2, 0), (0, 0.1, 0.02), (0, 0.5, 0.02)], 15, seed + 1, (0.016, 0.036), slant=0.26)
    # The boot, sole up.
    out += moved(moved(boot(seed + 3), (0, 0, 0), (math.pi, 0, 0)), (0.055, 0.69, 0.02), (0.1, 2.7, 0))
    for k in range(4):
        a = k * 1.6
        q = rope([(-0.04 + math.cos(a) * 0.03, 0.52, math.sin(a) * 0.03), (-0.02, 0.9, 0), (0, 1.75, 0)], 0.0095, SILK, seed + 5 + k, 0, "plain", 8, 4)
        q.ends = None
        out.append(q)
    return moved(out, (0, 0.62, 0))


def cocoon_small(seed=7700):
    """A goblin's size: curled up on its side, knees to the chest, and one long ear has kept its point."""
    parts = [
        capsule((-0.18, 0.13, -0.06), (0.1, 0.14, -0.08), 0.12, 0.115), blob((0.25, 0.14, 0.02), (0.115, 0.115, 0.115)),
        capsule((-0.2, 0.12, -0.02), (0.02, 0.13, 0.17), 0.09, 0.066), capsule((0.02, 0.13, 0.17), (-0.2, 0.09, 0.2), 0.062, 0.045),
        capsule((0.12, 0.16, 0.0), (0.12, 0.12, 0.17), 0.055, 0.045),
        capsule((0.24, 0.18, -0.03), (0.25, 0.27, -0.19), 0.055, 0.018), blob((0.02, 0.13, 0.05), (0.24, 0.12, 0.15)),
    ]
    body = wrapped(parts, seed, 800, 0.013, 15)
    out = [body] + bands(body, [(-0.22, 0.12, 0.03), (0.05, 0.13, 0.02), (0.26, 0.14, 0.02)], 9, seed + 1, (0.013, 0.028), 22, slant=0.25)
    return out + stays(body, [(-0.42, 0.004, 0.16), (0.42, 0.004, 0.2), (0.08, 0.004, -0.36), (-0.3, 0.004, -0.3)], seed + 4)


PROPS = {
    "brazier": brazier,
    "stone-guard": stone_guard,
    "cocoon-sitting": cocoon_sitting,
    "cocoon-lit": lambda: cocoon_sitting(7550, True),
    "cocoon-hanging": cocoon_hanging,
    "cocoon-small": cocoon_small,
}
