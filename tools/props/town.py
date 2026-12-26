"""What houses, stalls and walls are made of: the tools of all files of the city, and the things `streets.py` takes.

    blender --background --factory-startup --python tools/props/town.py -- smithy

Like build.py, but for things a hundred times as large: walls, roofs and
steps out of many simple hewn pieces, not few finely worn ones. x is to the
right, +z towards the camera, the ground at y = 0. It has no file of
its own in the game: name things after `--` to look at them, in `town-try.glb`.
"""

import math
import sys
import time
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pack  # noqa: E402
from shapes import Piece, linear, noise, rope, unit  # noqa: E402

OUT = HERE.parent.parent / "apps/client/public/props"
# A house is many times as large as a crate: coarser steps, or its numbers do not fit. And it is seen from further
# away: 2 mm, a finger's breadth on the surface and a hundredth of the paint are more than enough, and make the files
# a good deal smaller.
STEPS = np.array([500] * 3 + [63] * 3 + [64] * 2 + [100] * 3)

PALE = ["#cdbfae", "#d8ccba", "#c2b3a4", "#d3c3ab", "#b9aca2"]
# The entrance is older than the town, and of another stone.
OLD = ["#9a9cae", "#a9a8b6", "#8c90a5", "#b0acb4", "#959aa8"]
TIMBER = ["#8a5a3a", "#7b4e33", "#956543"]
PLANK = ["#b07f50", "#a07046", "#bd8f60", "#94673f"]
PLASTER = "#f1e3c6"
SLATE = ["#71839c", "#7e91aa", "#677a94", "#8a9db3", "#75869c", "#6d859e"]
# The town has two roofs: faded brick on its houses, worn copper (or slate) where a craft is at work.
RED = ["#a55c60", "#b06768", "#985256", "#ba7573"]
RUST = ["#964f54", "#a25a5d", "#8a484d", "#ab6566"]
COPPER = ["#549da6", "#64abb2", "#488996", "#72b7bc", "#5a95a2"]
# Slate again, but the brown kind.
UMBER = ["#85776a", "#928476", "#786b60", "#9c8e80", "#897a70"]
BRICK = ["#b05c44", "#9c4e3c", "#bd6b50", "#a65640"]
IRON = "#5a5560"
STEEL = "#b9bfcc"
BRASS = "#e0ab4a"
DARK = "#1a1526"


def hewn(w, d, long, color, seed, matter="stone", n=2, cut=None, rough=0.012, bow=0.0, taper=0.0, turn_=0.0):
    """A squared piece standing along y, its middle at the origin: chamfered edges, no two corners alike."""
    r = np.random.default_rng(seed)
    c = cut if cut is not None else min(w, d, long) * 0.12
    x, z = w / 2, d / 2
    ring = np.array([(x, -z + c), (x, z - c), (x - c, z), (-x + c, z), (-x, z - c), (-x, -z + c), (-x + c, -z), (x - c, -z)])
    way = np.array([(1, 0), (1, 0), (0, 1), (0, 1), (-1, 0), (-1, 0), (0, -1), (0, -1)], dtype=float)
    small = ring * [(x - c) / x, (z - c) / z]
    p, nn = [], []
    for y, pts, up in [(-long / 2, small, -1)] + [(v, ring, 0) for v in np.linspace(-long / 2 + c, long / 2 - c, n)] + [(long / 2, small, 1)]:
        t = y / long + 0.5
        k = 1 - taper * t
        a = turn_ * t
        q = pts * k
        q = np.stack([q[:, 0] * math.cos(a) - q[:, 1] * math.sin(a), q[:, 0] * math.sin(a) + q[:, 1] * math.cos(a)], 1)
        arch = bow * (1 - (2 * t - 1) ** 2)
        p.append(np.stack([q[:, 0] + arch, np.full(8, y), q[:, 1]], 1))
        nn.append(np.tile([0, up, 0], (8, 1)) if up else np.stack([way[:, 0], np.zeros(8), way[:, 1]], 1))
    m = len(p)
    p, nn = np.concatenate(p), np.concatenate(nn).astype(float)
    tri = []
    for i in range(m - 1):
        for j in range(8):
            a, b = i * 8 + j, i * 8 + (j + 1) % 8
            tri += [(a, a + 8, b + 8), (a, b + 8, b)]
    for j in range(1, 7):
        tri += [(0, j, j + 1), ((m - 1) * 8, (m - 1) * 8 + j + 1, (m - 1) * 8 + j)]
    p = p + np.stack([noise(p * 2.3 + seed % 97 + 11 * i, seed + i) for i in range(3)], 1) * rough
    tone = linear(color) * r.uniform(0.9, 1.1)
    out = Piece(matter, p, right_way(p, np.array(tri), nn), tone * (1 + noise(p * 1.6, seed + 9)[:, None] * 0.1), normal=nn)
    return out


def right_way(p, tri, n):
    """Triangles wound so that they face the way their points' normals do."""
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    wrong = np.einsum("ij,ij->i", np.cross(b - a, c - a), n[tri].sum(1)) < 0
    tri = tri.copy()
    tri[wrong] = tri[wrong][:, ::-1]
    return tri


def log(a, b, w, d, color, seed, matter="wood", **more):
    """A squared piece from point `a` to point `b`; `d` is its depth along z, or along x for one that runs in z."""
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    long = np.linalg.norm(b - a)
    y = (b - a) / long
    side = np.array([0, 0, 1.0]) if abs(y[2]) < 0.8 else np.array([1.0, 0, 0])
    z = unit((side - y * (side @ y))[None])[0]
    x = np.cross(y, z)
    m = np.stack([x, y, z], 1)
    out = hewn(w, d, long, color, seed, matter, **{"cut": min(w, d) * 0.13, **more})
    out.p = out.p @ m.T + (a + b) / 2
    out.n = out.n @ m.T
    return out


def flat(corners_, color, matter, nu=1, nv=1, bump=0.0, seed=0, facing=None, wash=0.06):
    """A four-cornered sheet in nu by nv parts."""
    a, b, c, d = (np.array(v, dtype=float) for v in corners_)
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    u, v = u.reshape(-1, 1), v.reshape(-1, 1)
    p = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
    n = unit(np.cross(b - a, d - a)[None])[0]
    if facing is not None and n @ np.array(facing) < 0:
        n = -n
    p = p + n * (noise(p * 1.7, seed) * bump)[:, None]
    tri = [t for i in range(nu) for j in range(nv) for k in [i * (nv + 1) + j] for t in ((k, k + nv + 1, k + nv + 2), (k, k + nv + 2, k + 1))]
    nn = np.tile(n, (len(p), 1))
    return Piece(matter, p, right_way(p, np.array(tri), nn), linear(color) * (1 + noise(p * 0.9, seed + 1)[:, None] * wash), normal=nn)


def boxed(size, color, at, matter="plain", rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    out = []
    for n, a, b in (((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((0, 1, 0), (1, 0, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0), (0, 1, 0))):
        for s in (-1, 1):
            half = np.array([x, y, z])
            n_, a_, b_ = (np.array(v) * half for v in (n, a, b))
            out.append(flat([n_ * s - a_ - b_, n_ * s + a_ - b_, n_ * s + a_ + b_, n_ * s - a_ + b_], color, matter, facing=np.array(n) * s).put(at, rot))
    return out


def lathe(profile, color, matter, seed=0, around=12, rough=0.0, squash=(1, 1)):
    """Turned about y: `profile` is (radius, height) from the bottom up."""
    k = around
    p, n = [], []
    prof = np.array(profile, dtype=float)
    for i, (r0, y) in enumerate(prof):
        d = prof[min(i + 1, len(prof) - 1)] - prof[max(i - 1, 0)]
        out = unit(np.array([[d[1], -d[0]]]))[0]
        for j in range(k):
            a = j / k * 2 * math.pi
            p.append((math.cos(a) * r0 * squash[0], y, math.sin(a) * r0 * squash[1]))
            n.append((math.cos(a) * out[0], out[1], math.sin(a) * out[0]))
    p, n = np.array(p), np.array(n)
    tri = [t for i in range(len(prof) - 1) for j in range(k) for a, b in [(i * k + j, i * k + (j + 1) % k)] for t in ((a, a + k, b + k), (a, b + k, b))]
    if rough:
        p = p + np.stack([noise(p * 3 + 7 * i, seed + i) for i in range(3)], 1) * rough
    return Piece(matter, p, right_way(p, np.array(tri), n), linear(color) * (1 + noise(p * 2, seed)[:, None] * 0.1), normal=n)


def round_block(r0, r1, a0, a1, y0, y1, color, seed, matter="stone", joint=0.012, rough=0.014, n=3):
    """A stone of a ring: from radius r0 to r1, from angle a0 to a1 (0 is +x, a quarter turn +z)."""
    mid = (r0 + r1) / 2
    long = (a1 - a0) * mid - joint * 2
    q = hewn(r1 - r0 - joint, y1 - y0 - joint, long, color, seed, matter, n=n, cut=min(0.035, (y1 - y0) * 0.16), rough=rough)
    a = (a0 + a1) / 2 + q.p[:, 1] / mid
    turned = lambda v, w: np.stack([v[:, 0] * np.cos(w) - v[:, 1] * np.sin(w), v[:, 2], v[:, 0] * np.sin(w) + v[:, 1] * np.cos(w)], 1)
    q.n = turned(q.n, a)
    rad = mid + q.p[:, 0]
    q.p = np.stack([rad * np.cos(a), q.p[:, 2] + (y0 + y1) / 2, rad * np.sin(a)], 1)
    q.tri = right_way(q.p, q.tri, q.n)
    return q


def pick(r, colors):
    return colors[int(r.integers(len(colors)))]


def cuts(r, a, b, about):
    """Where a stretch is cut into pieces of about this length."""
    n = max(1, round((b - a) / about))
    w = r.uniform(0.75, 1.3, n)
    return a + np.concatenate([[0], np.cumsum(w / w.sum())]) * (b - a)


def courses(x0, x1, y0, y1, thick, colors, seed, about=0.62, high=0.36, gap=0.014, slope=None, rough=0.014):
    """A wall of hewn blocks in the plane z = 0, its face towards +z. `slope(y)`: how far each end draws in."""
    r = np.random.default_rng(seed)
    out = []
    ys = cuts(r, y0, y1, high)
    for i, (a, b) in enumerate(zip(ys, ys[1:])):
        s = slope((a + b) / 2) if slope else 0
        xs = cuts(r, x0 + s, x1 - s, about)
        for j, (u, v) in enumerate(zip(xs, xs[1:])):
            q = hewn(v - u - gap, thick * r.uniform(0.94, 1.05), b - a - gap, pick(r, colors), seed * 131 + i * 17 + j, rough=rough, cut=0.03)
            out.append(q.put(((u + v) / 2, (a + b) / 2, -thick / 2 + r.uniform(-0.012, 0.016))))
    return out


def roof(x0, x1, eave, ridge, colors, seed, sag=0.16, row=0.36, wide=0.36, gone=()):
    """Slates on one slope, from the eave (z, y) up to the ridge (z, y): laid row over row, a few slipped."""
    r = np.random.default_rng(seed)
    e, t = np.array(eave, dtype=float), np.array(ridge, dtype=float)
    up = t - e
    long = np.linalg.norm(up)
    up /= long
    out_ = np.array([-up[1], up[0]]) * (1 if -up[1] * 0 + up[0] * 1 >= 0 and up[1] > 0 else 1)
    if out_[1] < 0:
        out_ = -out_
    P, N, T, C = [], [], [], []

    def quad(pts, n, c):
        k = len(P)
        P.extend(pts)
        N.extend([n] * 4)
        C.extend([c] * 4)
        T.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])

    rows = int(long / row) + 1
    at = lambda x, s, h: np.array([x, e[1] + up[1] * s + out_[1] * h, e[0] + up[0] * s + out_[0] * h])
    n = np.array([0, out_[1], out_[0]])
    down = np.array([0, -up[1], -up[0]])
    for i in range(rows):
        s0 = i * row - 0.1
        xs = cuts(r, x0 - 0.02, x1 + 0.02, wide)
        for j, (a, b) in enumerate(zip(xs, xs[1:])):
            lift, slip = r.uniform(0.0, 0.028), r.normal() * 0.018
            if r.random() < 0.03:
                slip -= 0.09
            tone = linear(pick(r, colors)) * r.uniform(0.86, 1.12)
            g = 0.012
            low, top = s0 + slip, min(s0 + row * 1.25, long + 0.04)
            lean = r.normal() * 0.012
            h0, h1 = 0.075 + lift, 0.03
            q = [at(a + g, low - lean, h0), at(b - g, low + lean, h0 + r.normal() * 0.008), at(b - g, top, h1), at(a + g, top, h1)]
            f = [at(a + g, low - lean, h0 - 0.06), at(b - g, low + lean, h0 - 0.06)]
            quad(q, n + np.array([r.normal() * 0.05, 0, 0]), tone)
            quad([f[0], f[1], q[1], q[0]], down, tone * 0.8)
            quad([f[1], at(b - g, top, h1 - 0.04), q[2], q[1]], np.array([1.0, 0, 0]), tone * 0.8)
            quad([at(a + g, top, h1 - 0.04), f[0], q[0], q[3]], np.array([-1.0, 0, 0]), tone * 0.8)
    P, N, T, C = np.array(P), unit(np.array(N)), np.array(T), np.array(C)
    out = Piece("tile", P, right_way(P, T, N), C, normal=N)
    # What the slates lie on.
    under = flat([at(x0, 0, -0.03), at(x1, 0, -0.03), at(x1, long, -0.03), at(x0, long, -0.03)], "#4b3a40", "plain", 14, 6, facing=n, wash=0)
    both = [out, under]
    for q in both:
        q.p = sagged(q.p, x0, x1, t[1], e[1], sag)
    return both


def sagged(p, x0, x1, top, low, sag):
    """Old roofs hang in the middle, the ridge most."""
    t = np.clip((p[:, 0] - x0) / (x1 - x0), 0, 1)
    k = np.clip((p[:, 1] - low) / (top - low), 0, 1)
    q = p.copy()
    q[:, 1] -= sag * np.sin(t * math.pi) * k
    return q


def without(pieces, gone):
    """What is left when all triangles go whose middle is `gone`: what no eye sees need not be there."""
    out = []
    for q in pieces:
        keep = ~gone(q.p[q.tri].mean(1))
        if not keep.any():
            continue
        if not keep.all():
            used = np.unique(q.tri[keep])
            now = np.full(len(q.p), -1)
            now[used] = np.arange(len(used))
            q.tri, q.p, q.n, q.color, q.rest, q.ends = now[q.tri[keep]], q.p[used], q.n[used], q.color[used], q.rest[used], None
            q.uv = None if q.uv is None else q.uv[used]
        out.append(q)
    return out


def with_gable(pieces, gx, wide, top, Z, EAVE, RIDGE, sag, tiles, plaster, seed, lit=True):
    """A front gable across the main roof: a wall that goes on above the eave, under a small roof of its own.
    `gx`: its middle; `top`: how high its ridge is, below the main one."""
    half, rise = wide / 2, (RIDGE - EAVE) / Z
    steep = (top - EAVE) / half
    x, y, z = 0, 1, 2
    # The main roof makes room for it, eave, rafters and all.
    inside = lambda p: (p[:, z] > 0) & (p[:, y] > EAVE - 1.1) & (np.abs(p[:, x] - gx) < np.minimum(half + 0.12, half - (p[:, y] - EAVE) / steep - 0.06))
    out = []
    for q in pieces:
        if q.matter in ("tile", "plain"):
            out += without([q], inside)
        elif not (q.matter == "wood" and q.p[:, z].max() > Z + 0.25 and np.ptp(q.p[:, x]) < 0.5 and inside(q.p).mean() > 0.4):
            out.append(q)
    back, front = max(0.0, (RIDGE - top) / rise - 0.4), Z + 0.62
    long, mid = front - back, (front + back) / 2
    small = []
    for s in (-1, 1):
        small += roof(-long / 2, long / 2, (s * (half + 0.32), EAVE - 0.32 * steep + 0.12), (0, top + 0.12), tiles, seed + s, 0.0, 0.36, 0.36)
    small += ridge_caps(-long / 2, long / 2, top + 0.12, 0, tiles[:3], seed + 3, 0.0)
    small = [q.put(rot=(0, math.pi / 2, 0)).put((gx, 0, mid)) for q in small]
    out += without(small, lambda p: p[:, y] < RIDGE - sag - 0.12 - rise * p[:, z])
    at = lambda q: q.put((gx, 0, Z - 0.05))
    n = 6
    for k in range(n):
        y0, y1 = EAVE - 0.1 + (top - EAVE + 0.1) * k / n, EAVE - 0.1 + (top - EAVE + 0.1) * (k + 1) / n
        w0, w1 = half * (1 - k / n), half * (1 - (k + 1) / n)
        out.append(at(flat([(-w0, y0, 0), (w0, y0, 0), (w1, y1, 0), (-w1, y1, 0)], plaster, "plaster", 6, 1, 0.015, seed, (0, 0, 1))))
    out.append(at(log((-half - 0.12, EAVE - 0.05, 0.04), (half + 0.12, EAVE - 0.05, 0.04), 0.24, 0.2, TIMBER[1], seed + 4, rough=0.025, n=5)))
    for s in (-1, 1):
        out.append(at(log((s * (half - 0.02), EAVE, 0.03), (0, top - 0.02, 0.03), 0.2, 0.16, TIMBER[0], seed + 6 + s, rough=0.02, n=5)))
        # The board along its edge, in front of the slates.
        out.append(log((gx + s * (half + 0.34), EAVE - 0.34 * steep, front + 0.03), (gx, top + 0.03, front + 0.03), 0.2, 0.11, TIMBER[2], seed + 9 + s, rough=0.025, n=5))
        out.append(at(log((s * (half - 0.05), EAVE - 0.55, 0.05), (s * (half + 0.12), EAVE - 0.1, 0.55), 0.13, 0.13, TIMBER[1], seed + 12 + s, rough=0.015)))
    w = min(0.72, half * 0.55)
    out += [at(q) for q in window(0, EAVE + 0.3, w, w * 1.05, seed + 14, lit, False)]
    out.append(at(log((0, EAVE + 0.3 + w * 1.05 + 0.15, 0.03), (0, top - 0.1, 0.03), 0.15, 0.14, TIMBER[2], seed + 16, rough=0.015)))
    return out


def ridge_caps(x0, x1, y, z, colors, seed, sag):
    r = np.random.default_rng(seed)
    out = []
    xs = cuts(r, x0 - 0.08, x1 + 0.08, 0.5)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        q = hewn(0.2, 0.3, b - a + 0.03, pick(r, colors), seed + i, "tile", cut=0.06, rough=0.01)
        q.put(rot=(0, 0, math.pi / 2)).put(((a + b) / 2, y + 0.05 + r.uniform(0, 0.02), z))
        out.append(q)
    for q in out:
        q.p = sagged(q.p, x0, x1, y, y - 1, sag)
    return out


def boards(x0, x1, y0, y1, colors, seed, thick=0.05, about=0.24):
    """Upright boards side by side in the plane z = 0."""
    r = np.random.default_rng(seed)
    xs = cuts(r, x0, x1, about)
    return [hewn(b - a - 0.012, thick, y1 - y0 + r.normal() * 0.02, pick(r, colors), seed * 7 + i, "wood", rough=0.008, cut=0.01).put(((a + b) / 2, (y0 + y1) / 2, r.uniform(-0.006, 0.006)))
            for i, (a, b) in enumerate(zip(xs, xs[1:]))]


def leaves(at, size, n, colors, seed, flowers=(), squash=0.8, blade=(1.0, 0.5)):
    """A bush: a few round clumps grown into each other, each of one green, with some drawn leaves on them. `blade`: how long and wide those are."""
    r = np.random.default_rng(seed)
    at, wide = np.array(at, float), np.array([1, squash, 1])
    many = 3 if size < 0.25 else 4 if size < 0.6 else 7
    turn = r.uniform(0, 6.28)
    lobes = []
    for i in range(many):
        up = 1 - 1.25 * (i + 0.5) / many
        a = turn + i * 2.4
        d = np.array([math.cos(a) * math.sqrt(1 - up * up), up, math.sin(a) * math.sqrt(1 - up * up)])
        lobes.append((at + d * size * wide * r.uniform(0.44, 0.56), size * r.uniform(0.44, 0.56), linear(pick(r, colors)) * r.uniform(0.94, 1.06)))
    tone = lambda y: 0.66 + 0.42 * np.clip((y - at[1]) / size * 0.5 + 0.5, 0, 1)
    P, N, T, C = [], [], [], []
    rows, cols = (4, 6) if size < 0.25 else (5, 7) if size < 0.6 else (6, 10)
    for i, (mid, big, green) in enumerate(lobes):
        lat, lon = np.meshgrid(np.linspace(0, math.pi, rows + 1), np.arange(cols) * 2 * math.pi / cols, indexing="ij")
        d = np.stack([np.sin(lat) * np.cos(lon), np.cos(lat), np.sin(lat) * np.sin(lon)], -1).reshape(-1, 3)
        q = mid + d * big * wide * (1 + 0.24 * noise(d * 2.6 + i * 5, seed + i)[:, None])
        # What is inside another clump is seen by nobody.
        buried = np.zeros(len(q), bool)
        for k, (m2, b2, _) in enumerate(lobes):
            if k != i:
                buried |= (((q - m2) / wide) ** 2).sum(1) < (b2 * 0.8) ** 2
        base = len(P)
        P += list(q)
        N += list(unit(d * 0.75 + unit(q - at) * 0.25))
        C += list(green * tone(q[:, 1])[:, None])
        for a in range(rows):
            for b in range(cols):
                w, x, y, z = a * cols + b, a * cols + (b + 1) % cols, (a + 1) * cols + b, (a + 1) * cols + (b + 1) % cols
                T += [tuple(base + v for v in t) for t in ((w, y, x), (x, y, z)) if not all(buried[v] for v in t)]
    # Leaves lie on the clumps like shingles and break their outline.
    long = min(0.27, size * 0.5) * blade[0]
    for i in range(max(18, int(n * 0.75))):
        mid, big, green = lobes[int(r.integers(many))]
        d = unit(r.normal(size=(1, 3)) + [[0, 0.35, 0]])[0]
        root = mid + d * big * wide * 1.02
        if any((((root - m2) / wide) ** 2).sum() < (b2 * 0.95) ** 2 for m2, b2, _ in lobes if m2 is not mid):
            continue
        bloom = bool(flowers) and r.random() < 0.14 and d[1] > 0
        # They hang outwards and down.
        along = unit((np.array([0, -1.0, 0]) + r.normal(size=3) * 0.55)[None])[0]
        along = unit((along - d * (along @ d) + d * 0.6)[None])[0]
        side = unit(np.cross(d, along)[None])[0]
        s = long * r.uniform(0.75, 1.2)
        k = len(P)
        if bloom:
            c, s = linear(pick(r, flowers)), s * 0.42
            q = root + d * s * 0.6
            e = np.cross(d, side)
            ring = [q + (side * math.cos(a) + e * math.sin(a)) * s for a in np.arange(5) * 2 * math.pi / 5]
            P += [q + d * s * 0.5, *ring]
            C += [c * 1.08] + [c * 0.94] * 5
            N += [d] * 6
            T += [(k, k + 1 + a, k + 1 + (a + 1) % 5) for a in range(5)]
            continue
        c = green * tone(root[1]) * r.choice([0.74, 0.86, 1.14, 1.26])
        w = side * s * blade[1] * 0.5
        P += [root, root + along * s * 0.35 + w * 0.92, root + along * s * 0.35 - w * 0.92, root + along * s * 0.7 + w * 0.7 - d * s * 0.05, root + along * s * 0.7 - w * 0.7 - d * s * 0.05, root + along * s - d * s * 0.16]
        N += [d] * 6
        C += [c] * 6
        T += [(k, k + 1, k + 2), (k + 1, k + 3, k + 2), (k + 2, k + 3, k + 4), (k + 3, k + 5, k + 4)]
    P, N, T, C = np.array(P), np.array(N), np.array(T), np.array(C)
    return Piece("leaf", P, right_way(P, T, N), C, normal=unit(N))


GREENS = ["#6d9a4a", "#7fae55", "#5c8745", "#8dba62"]
FLOWERS = ["#e2688a", "#f3c65b", "#f6f0e4", "#c06cc0"]


def lantern(at, seed, s=1.0):
    """Four posts of iron round a pane that glows, under a little roof."""
    x, y, z = at
    out = [lathe([(0.0, 0), (0.17 * s, 0), (0.17 * s, 0.05 * s), (0.12 * s, 0.07 * s)], IRON, "iron", seed, 8).put((x, y, z))]
    out += boxed((0.2 * s, 0.34 * s, 0.2 * s), "#ffd98a", (x, y + 0.24 * s, z), "glow")
    for a in (-1, 1):
        for b in (-1, 1):
            out.append(hewn(0.035 * s, 0.035 * s, 0.4 * s, IRON, seed + a * 2 + b, "iron", rough=0.004).put((x + a * 0.115 * s, y + 0.25 * s, z + b * 0.115 * s)))
    out.append(lathe([(0.23 * s, 0.42 * s), (0.2 * s, 0.47 * s), (0.07 * s, 0.62 * s), (0.05 * s, 0.7 * s), (0.0, 0.72 * s)], IRON, "iron", seed, 8).put((x, y, z)))
    return out


# --- the way down ---------------------------------------------------------------------

DEEP = 3.0
STAIR = 2.15


def sides(r, front, open_, shut, about):
    """Both halves of a ring round the court, left out where the stair is and in front of the gate."""
    back = front + math.pi
    return [p for lo, hi in ((front + open_, back - shut), (back + shut, front + 2 * math.pi - open_)) for c in [cuts(r, lo, hi, about)] for p in zip(c, c[1:])]


def entrance(seed=100):
    """A round court sunk into the square, older than all around it. A broad stair leads down from the
    near side, straight away from the camera, to a gate in the far wall: nothing in front of it hides either."""
    r = np.random.default_rng(seed)
    out = []
    front = math.pi / 2
    # Three rings of stone, each lower than the one round it; the stair cuts through them.
    levels = [(5.2, 0.0, -1.0), (4.25, -1.0, -2.0), (3.35, -2.0, -DEEP)]
    for i, (rad, top, low) in enumerate(levels):
        open_ = math.asin(min(1, (STAIR + 0.24) / rad))
        shut = math.asin(min(1, 1.95 / rad))
        for row, (a_, b_) in enumerate(((low, low + 0.5), (low + 0.5, top - (0.0 if i else 0.0)))):
            for a, b in sides(r, front, open_, shut, 0.95 / rad):
                out.append(round_block(rad, rad + 0.5, a, b, a_, b_, pick(r, OLD), seed * 31 + len(out)))
        # The step one could sit on, down to the next ring: broad worn slabs.
        inner = levels[i + 1][0] if i < 2 else 0
        if inner:
            open_ = math.asin(min(1, (STAIR + 0.24) / inner))
            for a, b in sides(r, front, open_, shut, 1.1 / rad):
                out.append(round_block(inner - 0.06, rad + 0.02, a, b, low - 0.2, low + r.uniform(-0.01, 0.015), pick(r, OLD), seed * 37 + len(out)))
    # The floor at the bottom.
    for i, (a, b) in enumerate(((0.0, 1.15), (1.15, 2.3), (2.3, 3.5))):
        n = [5, 10, 15][i]
        turn_ = r.uniform(0, 1)
        for k in range(n):
            q = round_block(a, b, turn_ + k / n * 2 * math.pi, turn_ + (k + 1) / n * 2 * math.pi, -DEEP - 0.2, -DEEP + r.uniform(-0.008, 0.012), pick(r, OLD), seed * 41 + len(out), n=4)
            out.append(q)
    # The stair: ten steps, hollowed in the middle by everybody who went down.
    steps, z0, z1 = 10, 5.45, -0.35
    run = (z0 - z1) / steps
    for i in range(steps):
        y = -(i + 1) * DEEP / (steps + 0) + 0.0
        xs = cuts(r, -STAIR, STAIR, 1.35)
        z = z0 - (i + 0.5) * run
        if y <= -DEEP + 0.01:
            break
        for a, b in zip(xs, xs[1:]):
            q = hewn(b - a - 0.012, run + 0.16, 0.42, pick(r, PALE), seed * 43 + len(out), n=2, cut=0.035, rough=0.012)
            q.color = np.tile(linear("#cfc9c4"), (len(q.p), 1)) * r.uniform(0.92, 1.06)
            q.put(((a + b) / 2, y - 0.21, z - 0.04))
            worn_ = np.exp(-((q.p[:, 0]) / 1.0) ** 2) * (q.p[:, 1] > y - 0.1) * 0.045
            q.p[:, 1] -= worn_
            q.color *= (1 + 0.2 * np.exp(-((q.p[:, 0]) / 1.1) ** 2))[:, None]
            # Its edge is worn bright: that is what one counts the steps by.
            q.color *= (0.62 + 0.62 * np.clip((z + run / 2 - q.p[:, 2]) / run, 0, 1) ** 1.5)[:, None]
            out.append(q)
    # Walls on either side of it, falling with the steps in three blocks.
    for s in (-1, 1):
        for i, (top, a, b) in enumerate(((0.3, 5.75, 4.0), (-0.62, 4.0, 2.1), (-1.6, 2.1, 0.3))):
            for lo, hi in ((-DEEP, top - 0.42), (top - 0.42, top)):
                if hi - lo < 0.15:
                    continue
                out.append(hewn(0.46 if hi == top else 0.4, a - b - 0.012, hi - lo - 0.01, pick(r, OLD), seed * 47 + len(out), n=2, cut=0.05).put((s * (STAIR + 0.22), (lo + hi) / 2, (a + b) / 2)))
    # The kerb round it all.
    open_ = math.asin((STAIR + 0.5) / 5.6)
    gate = 0.56
    for lo, hi in ((front + open_, front + math.pi - gate), (front + math.pi + gate, front + 2 * math.pi - open_)):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, lo, hi, 1.05 / 5.6))):
            out.append(round_block(5.14, 5.98, a, b, -0.3, 0.34 + r.uniform(-0.02, 0.03), pick(r, OLD), seed * 53 + len(out), rough=0.02))
    # The gate: two heavy piers and an arch of wedges, taller than the square is high.
    zf = -3.5
    wide, spring = 1.55, -DEEP + 2.0
    for s in (-1, 1):
        ys = cuts(r, -DEEP, 1.35, 0.52)
        for i, (a, b) in enumerate(zip(ys, ys[1:])):
            w = 1.35 - 0.05 * i + (0.1 if i % 2 else 0)
            out.append(hewn(w, 1.5, b - a - 0.012, pick(r, OLD), seed * 59 + len(out), cut=0.05, rough=0.02).put((s * (wide + 0.12 + w / 2 + (0.0 if a < spring else 0.0)), (a + b) / 2, zf - 0.62)))
        out.append(hewn(1.75, 1.75, 0.28, OLD[3], seed + s, cut=0.06, rough=0.02).put((s * (wide + 0.83), 1.48, zf - 0.6)))
        # A flat stone cap and a broken needle on the right, a whole one on the left.
        top = 1.35 if s < 0 else 0.62
        out.append(hewn(0.8, 0.8, top, OLD[1], seed + 5 + s, cut=0.07, taper=0.34, rough=0.03, n=3).put((s * (wide + 0.83), 1.6 + top / 2, zf - 0.6)))
    n = 9
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        q = round_block(wide, wide + (0.62 if i == n // 2 else 0.5), a0, a1, -0.62, 0.62, OLD[(i * 3) % 5], seed * 61 + i, rough=0.012)
        # Stood up: what was along z is now height.
        up = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
        q.p, q.n = up(q.p) + [0, spring, zf - 0.42], up(q.n)
        q.tri = right_way(q.p, q.tri, q.n)
        out.append(q)
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, -wide - 0.15, wide + 0.15, 0.95))):
        out.append(hewn(b - a - 0.012, 1.3, 0.5, pick(r, OLD), seed * 67 + len(out), cut=0.05, rough=0.02).put(((a + b) / 2, 1.2, zf - 0.6)))
    # Behind it a passage goes on, its flags cold with a light from below, until it is dark.
    end = zf - 2.7
    fade = lambda q, c: setattr(q, "color", linear(c) * np.clip((q.p[:, 2:3] - end) / (zf - end), 0, 1) ** 1.4 + linear("#0a0c1c"))
    for i in range(5):
        xs = cuts(r, -wide - 0.05, wide + 0.05, 1.05)
        z = zf - 0.32 - i * 0.75
        for a, b in zip(xs, xs[1:]):
            q = hewn(b - a - 0.014, 0.735, 0.2, OLD[0], seed * 71 + len(out), "plain", n=4, cut=0.03).put(((a + b) / 2, -DEEP - 0.1 + r.uniform(-0.006, 0.01), z))
            fade(q, "#6f9ad0")
            out.append(q)
    for s in (-1, 1):
        for i in range(4):
            for y0, y1 in ((-DEEP, -DEEP + 0.9), (-DEEP + 0.9, spring + 0.2)):
                q = hewn(0.3, 0.86, y1 - y0 - 0.014, OLD[1], seed * 73 + len(out), "plain", n=2, cut=0.04).put((s * (wide + 0.15), (y0 + y1) / 2, zf - 0.75 - i * 0.87))
                fade(q, "#5c7fb8")
                out.append(q)
    out.append(flat([(-wide - 0.3, -DEEP - 0.1, end), (wide + 0.3, -DEEP - 0.1, end), (wide + 0.3, spring + wide - 0.9, end), (-wide - 0.3, spring + wide - 0.9, end)], "#0a0c1c", "plain", facing=(0, 0, 1), wash=0))
    # The threshold, wall to wall.
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, -2.9, 2.9, 1.2))):
        out.append(hewn(b - a - 0.012, 0.75, 0.3, pick(r, OLD), seed * 79 + len(out), cut=0.03).put(((a + b) / 2, -DEEP - 0.14, zf + 0.45)))
    # Blue moss-light in the joints of the arch: the dungeon breathes here.
    for i, a in enumerate((0.55, 1.1, 2.05, 2.62)):
        out += boxed((0.09, 0.15, 0.04), "#8fd8ff", (math.cos(a) * (wide + 0.27), spring + math.sin(a) * (wide + 0.27), zf + 0.22), "glow", (0, 0, a - math.pi / 2))
    # Four pillars with lanterns; the near two stand where one starts down.
    for i, (x, z) in enumerate(((-2.85, 5.45), (2.85, 5.45), (-5.35, -1.9), (5.35, -1.9))):
        out.append(hewn(0.86, 0.86, 0.34, PALE[i], seed + 80 + i, cut=0.05).put((x, 0.36, z)))
        out.append(lathe([(0.34, 0.5), (0.34, 0.58), (0.27, 0.66), (0.25, 1.4), (0.24, 1.95), (0.31, 2.03), (0.34, 2.14), (0.34, 2.22), (0.0, 2.22)], PALE[(i + 1) % 5], "stone", seed + 90 + i, 10, 0.02).put((x, 0, z)))
        out += lantern((x, 2.22, z), seed + 95 + i, 1.25)
    # Ivy where the sun gets to it.
    for i, (a, y, s) in enumerate(((3.6, 0.32, 0.34), (3.9, 0.1, 0.42), (4.05, -0.45, 0.36), (5.75, 0.34, 0.36), (5.95, 0.0, 0.42), (5.8, -0.6, 0.3), (0.35, 0.36, 0.3))):
        out.append(leaves((math.cos(a) * 5.35, y, math.sin(a) * 5.35), s, 60, GREENS, seed + 200 + i))
    return out


def gatehouse(seed=700):
    """The same way down, but under a roof: an old shrine, its whole front one arch towards the camera, so high
    that one sees past it down the stair to the door. The oldest thing in the town."""
    r = np.random.default_rng(seed)
    out = []
    ZF, ZB, HALF, WALL = 2.2, -4.7, 2.1, 3.95
    SPRING, R = 3.3, HALF + 0.1
    EAVE, RIDGE = 4.9, 8.3
    top_z, low_z = 3.35, -2.3
    span = lambda c: list(zip(c, c[1:]))
    # Old flags all round, up to a kerb no higher than the paving; the stair cuts through.
    z = -5.75
    while z < 5.45:
        z1 = min(5.6, z + r.uniform(0.85, 1.15))
        x = math.sqrt(max(0.1, 5.6**2 - ((z + z1) / 2) ** 2))
        parts = [(-x, x)] if z >= top_z - 0.02 or z1 < ZB else [(-x, -HALF - 0.05), (HALF + 0.05, x)]
        if z < top_z < z1:
            z1 = top_z
        for a0, b0 in parts:
            for a, b in span(cuts(r, a0, b0, 1.2)):
                out.append(hewn(b - a - 0.014, z1 - z - 0.014, 0.24, pick(r, OLD), seed * 3 + len(out), cut=0.03, rough=0.012).put(((a + b) / 2, -0.09 + r.uniform(-0.008, 0.012), (z + z1) / 2)))
        z = z1
    for a, b in span(cuts(r, 0, 2 * math.pi, 1.15 / 5.8)):
        out.append(round_block(5.45, 6.0, a, b, -0.3, 0.07 + r.uniform(-0.01, 0.015), pick(r, OLD), seed * 5 + len(out)))
    # The stair, broad and hollow with use, then the floor before the door.
    steps = 10
    run = (top_z - low_z) / steps
    for i in range(steps - 1):
        y, z = -(i + 1) * DEEP / steps, top_z - (i + 0.5) * run
        for a, b in span(cuts(r, -HALF, HALF, 1.4)):
            q = hewn(b - a - 0.012, run + 0.14, 0.42, "#d2ccc6", seed * 7 + len(out), cut=0.035)
            q.color = np.tile(linear("#d2ccc6"), (len(q.p), 1)) * r.uniform(0.92, 1.06)
            q.put(((a + b) / 2, y - 0.21, z - 0.04))
            q.p[:, 1] -= np.exp(-((q.p[:, 0]) / 1.0) ** 2) * (q.p[:, 1] > y - 0.1) * 0.045
            q.color *= (1 + 0.2 * np.exp(-((q.p[:, 0]) / 1.1) ** 2))[:, None]
            q.color *= (0.6 + 0.62 * np.clip((z + run / 2 - q.p[:, 2]) / run, 0, 1) ** 1.5)[:, None]
            out.append(q)
    for z0, z1 in span(np.linspace(-4.4, low_z + 0.7, 4)):
        for a, b in span(cuts(r, -HALF, HALF, 1.1)):
            out.append(hewn(b - a - 0.012, z1 - z0 - 0.012, 0.2, pick(r, OLD), seed * 11 + len(out), cut=0.03).put(((a + b) / 2, -DEEP - 0.1, (z0 + z1) / 2)))
    # Walls beside it, from the bottom up to the roof.
    for s in (-1, 1):
        for q in courses(*((-4.5, top_z) if s > 0 else (-top_z, 4.5)), -DEEP - 0.1, 0.0, 0.5, OLD, seed + 20 + s, 1.0, 0.5):
            out.append(q.put(rot=(0, -s * math.pi / 2, 0)).put((s * HALF, 0, 0)))
        for q in courses(*((-4.5, ZF - 0.5) if s > 0 else (-ZF + 0.5, 4.5)), 0.0, EAVE, 0.4, OLD, seed + 24 + s, 1.1, 0.55):
            out.append(q.put(rot=(0, -s * math.pi / 2, 0)).put((s * HALF, 0, 0)))
        # Outside: heavy stone, leaning in a little, with two buttresses.
        for q in courses(*((-ZF, -ZB) if s > 0 else (ZB, ZF)), 0.0, EAVE + 0.1, 0.5, OLD, seed + 28 + s, 0.95, 0.55, rough=0.025):
            q.p[:, 2] += 0.22 * (1 - q.p[:, 1] / EAVE)
            out.append(q.put(rot=(0, s * math.pi / 2, 0)).put((s * WALL, 0, 0)))
        for z in (-0.4, -3.4):
            for i, (h0, h1, d) in enumerate(((0, 1.3, 0.95), (1.3, 2.5, 0.7), (2.5, 3.5, 0.45))):
                out.append(hewn(d, 0.85, h1 - h0 - 0.012, pick(r, OLD), seed * 13 + len(out), cut=0.06, rough=0.025).put((s * (WALL + 0.1 + d / 2), (h0 + h1) / 2, z)))
        # Before it stand two columns, each with a bowl of light on it.
        cx, cz = s * (HALF + 1.0), ZF + 0.62
        out.append(hewn(1.15, 1.0, 0.45, OLD[1], seed + 40 + s, cut=0.06, rough=0.02).put((cx, 0.24, cz)))
        out.append(lathe([(0.46, 0.45), (0.46, 0.56), (0.37, 0.66), (0.34, 1.9), (0.32, 3.1), (0.4, 3.22), (0.47, 3.36), (0.47, 3.5), (0, 3.5)], OLD[3], "stone", seed + 44 + s, 12, 0.025).put((cx, 0, cz)))
        out.append(hewn(1.12, 0.96, 0.3, OLD[4], seed + 48 + s, cut=0.06, rough=0.02).put((cx, 3.65, cz)))
        # In it cold shards, that glow as the door does.
        out.append(lathe([(0.18, 3.8), (0.24, 3.86), (0.42, 4.06), (0.47, 4.2), (0.4, 4.2), (0.3, 4.1), (0, 4.08)], "#8f95a6", "stone", seed + 52 + s, 12, 0.012).put((cx, 0, cz)))
        for i, (x, z, h, lean) in enumerate(((0, 0, 0.62, 0.05), (0.15, 0.08, 0.42, -0.35), (-0.14, 0.1, 0.36, 0.4), (0.02, -0.14, 0.44, 0.1))):
            out.append(lathe([(0.075, 0), (0.09, h * 0.6), (0, h)], ["#8fd8ff", "#6bbcf0", "#7cc9f6"][i % 3], "glow", 1, 5).put((cx + x, 4.05, cz + z), (0.1 * i, 0, lean)))
        # Lanterns inside, where the stair begins to be dark, and two beside the door.
        for x, y, z in ((s * (HALF - 0.32), 0.55, 0.4), (s * (HALF - 0.34), -1.35, -3.75)):
            out.append(log((s * HALF, y + 0.98, z), (x, y + 0.98, z), 0.06, 0.06, IRON, seed + 60, "iron", rough=0.003))
            out += lantern((x, y, z), seed + 62, 1.15)
    # The front: piers, an arch of long wedges, and what it carries up to the gable.
    inner = R + 0.62
    edge = lambda y: WALL if y < EAVE else WALL * max(0.0, (RIDGE - y) / (RIDGE - EAVE))
    ys = np.concatenate([cuts(r, 0, SPRING, 0.52), cuts(r, SPRING, RIDGE - 0.35, 0.46)[1:]])
    for y0, y1 in span(ys):
        y = (y0 + y1) / 2
        x0 = HALF if y1 <= SPRING + 0.01 else math.sqrt(max(0, inner**2 - (y0 - SPRING) ** 2)) - 0.06
        x1 = edge(y1)
        if x1 - x0 < 0.12:
            continue
        for s in (-1, 1):
            for a, b in span(cuts(r, x0, x1, 0.8)):
                out.append(hewn(b - a - 0.012, 0.62, y1 - y0 - 0.012, pick(r, OLD), seed * 17 + len(out), cut=0.04, rough=0.02).put((s * (a + b) / 2, y, ZF - 0.31 + r.uniform(-0.02, 0.02))))
    n = 13
    up = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    for i in range(n):
        key = i == n // 2
        q = round_block(R - 0.1, R + (0.92 if key else 0.6), math.pi * i / n, math.pi * (i + 1) / n, -0.42, 0.42 + 0.1 * key, ["#b9b8c2", "#a9a8b6", "#c4c0c6"][i % 3], seed * 19 + i)
        q.p, q.n = up(q.p) + [0, SPRING, ZF - 0.28], up(q.n)
        q.tri = right_way(q.p, q.tri, q.n)
        out.append(q)
        if i % 2 == 0 and not key:
            a = math.pi * (i + 0.5) / n
            out += boxed((0.1, 0.2, 0.05), "#8fd8ff", (math.cos(a) * (R + 0.25), SPRING + math.sin(a) * (R + 0.25), ZF + 0.15), "glow", (0, 0, a - math.pi / 2))
    # An eye of stone above it, with a cold light in it.
    q = [round_block(0.27, 0.52, 2 * math.pi * i / 8, 2 * math.pi * (i + 1) / 8, -0.12, 0.12, "#b9b8c2", seed + 90 + i) for i in range(8)]
    for w in q:
        w.p, w.n = up(w.p) + [0, 6.95, ZF + 0.12], up(w.n)
        w.tri = right_way(w.p, w.tri, w.n)
    out += q
    out.append(lathe([(0.28, 0), (0, 0.02)], "#8fd8ff", "glow", 1, 12).put(rot=(math.pi / 2, 0, 0)).put((0, 6.95, ZF + 0.06)))
    # The gable's edge: coping stones, some gone; a stump where something stood on top.
    for s in (-1, 1):
        a, b = np.array([s * (WALL + 0.42), EAVE - 0.28]), np.array([0, RIDGE + 0.18])
        c = cuts(r, 0, 1, 0.16)
        for i, (u, v) in enumerate(span(c)):
            if s > 0 and i == 2:
                continue
            p, q_ = a + (b - a) * u, a + (b - a) * (v - 0.004)
            out.append(log((*p, ZF - 0.2), (*q_, ZF - 0.2), 0.3, 0.74, pick(r, ["#b9b8c2", "#a9a8b6"]), seed * 23 + i + s, "stone", rough=0.02, cut=0.05))
    out.append(hewn(0.6, 0.7, 0.75, "#b9b8c2", seed + 95, cut=0.08, taper=0.3, rough=0.05).put((0, RIDGE + 0.5, ZF - 0.2)))
    # The roof: slabs of the same stone, green where it stays damp. Its ridge runs away from the camera.
    slabs = ["#8f8a85", "#9a958c", "#858079", "#8c8d7c", "#93947f", "#7f7b78"]
    slope = (RIDGE - EAVE) / WALL
    for s in (-1, 1):
        for q in roof(ZB - 0.35, ZF - 0.5, (s * (WALL + 0.5), EAVE - 0.5 * slope + 0.1), (0, RIDGE + 0.08), slabs, seed + 100 + s, 0.22, 0.6, 0.72):
            # Its length lies along x: turned so that it runs along z.
            q.p, q.n = (np.stack([v[:, 2], v[:, 1], v[:, 0]], 1) for v in (q.p, q.n))
            q.tri = right_way(q.p, q.tri, q.n)
            out.append(q)
    for q in ridge_caps(ZB - 0.3, ZF - 0.5, RIDGE + 0.1, 0, slabs[:3], seed + 104, 0.22):
        q.p, q.n = (np.stack([v[:, 2], v[:, 1], v[:, 0]], 1) for v in (q.p, q.n))
        q.tri = right_way(q.p, q.tri, q.n)
        out.append(q)
    out.append(flat([(-WALL, 0, ZB), (WALL, 0, ZB), (WALL, EAVE, ZB), (-WALL, EAVE, ZB)], OLD[0], "stone", 6, 4, 0, seed, (0, 0, -1)))
    out.append(flat([(-WALL, EAVE, ZB), (WALL, EAVE, ZB), (0, RIDGE, ZB), (0, RIDGE, ZB)], OLD[0], "stone", 4, 3, 0, seed, (0, 0, -1)))
    # The wall at the bottom and the door in it: two leaves of old oak and iron, one a little open.
    zd, w, h = -4.2, 1.12, 1.75
    for q in courses(-HALF, -w - 0.3, -DEEP, 0.4, 0.4, OLD, seed + 110, 0.6, 0.45) + courses(w + 0.3, HALF, -DEEP, 0.4, 0.4, OLD, seed + 111, 0.6, 0.45) + courses(-HALF, HALF, 0.35, 2.6, 0.4, OLD, seed + 112, 0.9, 0.5):
        out.append(q.put((0, 0, zd)))
    n = 9
    for i in range(n):
        q = round_block(w, w + 0.42, math.pi * i / n, math.pi * (i + 1) / n, -0.3, 0.3, ["#b9b8c2", "#c4c0c6"][i % 2], seed * 29 + i)
        q.p, q.n = up(q.p) + [0, -DEEP + h, zd + 0.02], up(q.n)
        q.tri = right_way(q.p, q.tri, q.n)
        out.append(q)
    for s in (-1, 1):
        for y0, y1 in span(np.linspace(-DEEP, -DEEP + h, 5)):
            out.append(hewn(0.42, 0.6, y1 - y0 - 0.012, ["#b9b8c2", "#c4c0c6"][int(y0 * 3) % 2], seed * 31 + len(out), cut=0.04).put((s * (w + 0.21), (y0 + y1) / 2, zd + 0.02)))
    out.append(flat([(-w, -DEEP, zd - 0.3), (w, -DEEP, zd - 0.3), (w, -DEEP + h + w, zd - 0.3), (-w, -DEEP + h + w, zd - 0.3)], "#1d2030", "plain", facing=(0, 0, 1), wash=0))
    # Shut, but not quite: a line of cold light between them, brightest in the middle.
    seam = flat([(-0.05, -DEEP, zd - 0.05), (0.05, -DEEP, zd - 0.05), (0.05, -DEEP + h + w - 0.1, zd - 0.05), (-0.05, -DEEP + h + w - 0.1, zd - 0.05)], "#8fd8ff", "glow", 1, 8, facing=(0, 0, 1), wash=0)
    seam.color *= (0.35 + 0.65 * np.sin(np.clip((seam.p[:, 1] + DEEP) / (h + w), 0, 1) * math.pi))[:, None]
    out.append(seam)
    for s in (-1, 1):
        leaf = []
        for a, b in span(np.linspace(0, w - 0.018, 5)):
            m = w - (a + b) / 2
            high = h + math.sqrt(max(0, w * w - m * m)) - 0.03
            leaf.append(hewn(b - a - 0.01, 0.1, high, ["#7a5138", "#6b452f", "#855a3f", "#744b34"][int(a * 9) % 4], seed * 37 + len(leaf), "wood", rough=0.006, cut=0.012).put(((a + b) / 2, high / 2, 0)))
        for y in (0.45, 1.25, 2.05):
            leaf.append(hewn(w * 0.86, 0.03, 0.13, IRON, seed + 3, "iron", rough=0.004, cut=0.01).put((w * 0.45, y, 0.065)))
            leaf += [lathe([(0.045, 0), (0.03, 0.035), (0, 0.045)], STEEL, "iron", 1, 6).put(rot=(math.pi / 2, 0, 0)).put((x, y, 0.075)) for x in (0.15, 0.45, 0.75)]
        a = np.linspace(0, 2 * math.pi, 13)
        leaf.append(rope([(w - 0.22 + math.cos(t) * 0.12, 1.55 + math.sin(t) * 0.12, 0.12) for t in a], 0.022, BRASS, 5, 0, "iron", 14, 5))
        turn_ = 0.0
        for q in leaf:
            if s > 0:
                q.p[:, 0], q.n[:, 0] = -q.p[:, 0], -q.n[:, 0]
                q.tri = q.tri[:, ::-1].copy()
            out.append(q.put((s * w, -DEEP + 0.02, zd + 0.02), (0, turn_, 0)))
    # Ivy holds one side of it together.
    for i, (x, y, z, k) in enumerate(((-3.7, 0.3, 2.35, 0.42), (-3.75, 0.95, 2.35, 0.38), (-3.55, 1.6, 2.35, 0.36), (-3.8, 2.3, 2.3, 0.4), (-3.6, 3.0, 2.32, 0.36), (-3.9, 3.7, 2.2, 0.42), (-3.5, 4.4, 2.3, 0.36), (-4.2, 4.6, 1.5, 0.5), (-4.2, 1.2, 1.4, 0.5), (-4.2, 0.4, 0.9, 0.5), (3.75, 0.25, 2.4, 0.36), (4.1, 0.3, 1.7, 0.42), (-2.7, 5.6, 2.3, 0.34), (3.3, 5.3, 2.25, 0.3))):
        out.append(leaves((x, y, z), k, 60, GREENS, seed + 300 + i))
    return out


# --- the smithy -----------------------------------------------------------------------


def window(x, y, w, h, seed, lit=True, shutters=True, paint=("#5b86a0", "#66929f", "#527a94"), iron="#46687c"):
    """In the plane z = 0: a lit pane behind bars, a heavy frame, a sill, shutters laid back."""
    r = np.random.default_rng(seed)
    out = [flat([(x - w / 2, y, 0.03), (x + w / 2, y, 0.03), (x + w / 2, y + h, 0.03), (x - w / 2, y + h, 0.03)], "#ffce7a" if lit else "#54617f", "glow" if lit else "plain", facing=(0, 0, 1), wash=0.1)]
    for k in range(1, 3):
        out.append(hewn(0.035, 0.04, h, TIMBER[1], seed + k, "wood", rough=0.004).put((x - w / 2 + w * k / 3, y + h / 2, 0.05)))
    out.append(log((x - w / 2, y + h / 2, 0.05), (x + w / 2, y + h / 2, 0.05), 0.035, 0.04, TIMBER[1], seed + 4, rough=0.004))
    for s in (-1, 1):
        out.append(hewn(0.12, 0.13, h + 0.2, TIMBER[0], seed + 6 + s, "wood", rough=0.012).put((x + s * (w / 2 + 0.05), y + h / 2, 0.06)))
        if shutters:
            out += [q.put((x + s * (w / 2 + 0.33), 0, 0.07), (0, s * 0.12, 0)) for q in boards(-0.2, 0.2, y - 0.03, y + h + 0.03, paint, seed + 20 + s, 0.05, 0.14)]
            for k in (0.2, 0.8):
                out.append(hewn(0.4, 0.035, 0.07, iron, seed + 30, "wood", rough=0.004).put((x + s * (w / 2 + 0.33), y + h * k, 0.115), (0, s * 0.12, 0)))
    out.append(log((x - w / 2 - 0.16, y + h + 0.08, 0.07), (x + w / 2 + 0.16, y + h + 0.08, 0.07), 0.15, 0.16, TIMBER[2], seed + 9))
    out.append(log((x - w / 2 - 0.18, y - 0.07, 0.11), (x + w / 2 + 0.18, y - 0.07, 0.11), 0.1, 0.24, TIMBER[0], seed + 10))
    return out


def flower_box(x, y, z, w, seed):
    out = [hewn(w, 0.26, 0.22, PLANK[seed % 4], seed, "wood", rough=0.01).put((x, y, z))]
    for i, u in enumerate(np.linspace(-w / 2 + 0.12, w / 2 - 0.12, max(2, int(w / 0.24)))):
        out.append(leaves((x + u, y + 0.16, z + 0.02), 0.19, 34, GREENS, seed + 40 + i, FLOWERS[i % 2 :: 2]))
    return out


def anvil(x, z, seed):
    out = [lathe([(0.0, 0), (0.36, 0), (0.33, 0.1), (0.3, 0.5), (0.0, 0.5)], PLANK[0], "wood", seed, 11, 0.03).put((x, 0, z))]
    body = [hewn(0.42, 0.3, 0.1, IRON, seed + 1, "iron", rough=0.006).put((0, 0.55, 0)), hewn(0.22, 0.18, 0.16, IRON, seed + 2, "iron", rough=0.006).put((0, 0.68, 0)),
            hewn(0.58, 0.24, 0.16, STEEL, seed + 3, "iron", rough=0.006, cut=0.02).put((0.02, 0.83, 0)),
            lathe([(0.11, 0), (0.085, 0.14), (0.0, 0.34)], STEEL, "iron", seed, 8).put(rot=(0, 0, math.pi / 2)).put((-0.26, 0.85, 0))]
    body.append(log((0.05, 0.94, 0.04), (0.42, 0.95, 0.13), 0.045, 0.045, PLANK[2], seed + 5, rough=0.003))
    body.append(hewn(0.11, 0.11, 0.2, IRON, seed + 6, "iron", rough=0.004).put((0.04, 0.95, 0.04), (math.pi / 2, 0.4, 0)))
    return out + [q.put(rot=(0, 0.35, 0)).put((x, 0, z)) for q in body]


def blade(at, long, seed, lean=(0, 0, 0)):
    """Point down at the origin."""
    p = [(0, 0), (0.045, 0.1), (0.05, long), (-0.05, long), (-0.045, 0.1)]
    out = [hewn(0.095, 0.022, long, STEEL, seed, "iron", rough=0.002, cut=0.009, taper=0).put((0, long / 2 + 0.02, 0)),
           log((-0.15, long + 0.04, 0), (0.15, long + 0.04, 0), 0.05, 0.05, BRASS, seed + 1, "iron", rough=0.002),
           hewn(0.042, 0.042, 0.2, "#6d3c36", seed + 2, "wood", rough=0.002).put((0, long + 0.16, 0)),
           lathe([(0, 0), (0.04, 0.02), (0.04, 0.06), (0, 0.08)], BRASS, "iron", seed, 7).put((0, long + 0.25, 0))]
    return [q.put(at, lean) for q in out]


def buckler(at, rad, color, seed, rot=(0, 0, 0)):
    """Its boss towards +z."""
    stood = (math.pi / 2, 0, 0)
    out = [lathe([(rad, -0.02), (rad, 0.03), (rad * 0.9, 0.055), (0.0, 0.085)], color, "wood", seed, 16).put(rot=stood),
           lathe([(rad * 1.03, -0.03), (rad * 1.06, 0.03), (rad * 0.98, 0.07), (rad * 0.88, 0.06)], STEEL, "iron", seed, 16).put(rot=stood),
           lathe([(rad * 0.34, 0.07), (rad * 0.27, 0.13), (0, 0.18)], BRASS, "iron", seed, 10).put(rot=stood)]
    return [q.put(at, rot) for q in out]


def woodpile(x0, x1, high, z, seed):
    """Split logs, their ends towards +z."""
    r = np.random.default_rng(seed)
    out = []
    rad = 0.105
    row = 0
    y = rad
    while y < high:
        x = x0 + rad + (row % 2) * rad
        while x < x1 - rad * 0.8:
            s = r.uniform(0.86, 1.08) * rad
            q = lathe([(s, 0), (s, 0.52), (0.0, 0.53)], pick(r, TIMBER), "wood", seed + len(out), 7, 0.01)
            q.color[-14:] = linear(pick(r, ["#e0b47e", "#d2a26c", "#eac291"]))
            out.append(q.put(rot=(math.pi / 2, 0, 0)).put((x, y, z + r.uniform(-0.05, 0.03)), (0, 0, 0)))
            x += rad * 2.02
        y += rad * 1.76
        row += 1
    return out


def smithy(seed=1000):
    """Open towards the square on the left, where the forge is; a room with a counter on the right.
    The camera sees under the eave as far back as the middle of the floor: all that matters stands in front."""
    r = np.random.default_rng(seed)
    out = []
    X, Z, EAVE, RIDGE, SAG = 4.5, 3.0, 3.85, 6.6, 0.3
    split = 1.35
    # A floor of stone, a step above the square.
    for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, -X - 0.1, X + 0.1, 1.15)))):
        for j, (c, d) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, -0.9, Z + 0.35, 1.0)))):
            out.append(hewn(b - a - 0.014, d - c - 0.014, 0.3, pick(r, PALE), seed * 3 + i * 9 + j, cut=0.03, rough=0.01).put(((a + b) / 2, 0.02, (c + d) / 2)))
    G = 0.17
    # The end towards the camera (-x): stone up to a man's height, plaster and timber above.
    out += [q.put(rot=(0, -math.pi / 2, 0)).put((-X, 0, 0)) for q in courses(-Z, Z - 0.35, 0, 1.75, 0.36, PALE, seed + 11)]
    side = lambda q: q.put(rot=(0, -math.pi / 2, 0)).put((-X + 0.06, 0, 0))
    out.append(side(flat([(-Z, 1.7, 0), (Z, 1.7, 0), (Z, EAVE, 0), (-Z, EAVE, 0)], PLASTER, "plaster", 12, 4, 0.03, seed, (0, 0, 1))))
    for i in range(6):
        y0, y1 = EAVE + (RIDGE - EAVE) * i / 6, EAVE + (RIDGE - EAVE) * (i + 1) / 6
        w0, w1 = Z * (1 - i / 6), Z * (1 - (i + 1) / 6)
        out.append(side(flat([(-w0, y0, 0), (w0, y0, 0), (w1, y1, 0), (-w1, y1, 0)], PLASTER, "plaster", 8, 1, 0.03, seed, (0, 0, 1))))
    beam = lambda a, b, w=0.22, k=0: side(log((*a, 0.02), (*b, 0.02), w, 0.2, TIMBER[k % 3], seed * 5 + int(a[0] * 77 + a[1] * 131 + b[0] * 17), rough=0.025, n=4))
    out += [beam((-Z - 0.05, 1.82), (Z + 0.1, 1.82), 0.26, 1), beam((-Z - 0.05, EAVE), (Z + 0.05, EAVE), 0.24, 2), beam((-Z + 0.1, 1.8), (-Z + 0.1, EAVE), k=0),
            beam((-0.9, 1.8), (-0.9, EAVE), k=1), beam((1.1, 1.8), (1.1, EAVE), k=2), beam((-2.8, 1.95), (-1.05, EAVE - 0.1), 0.18), beam((0, EAVE), (0, RIDGE - 0.15), 0.2, 1),
            beam((-1.6, EAVE + 0.1), (-0.1, 4.75), 0.17), beam((1.6, EAVE + 0.1), (0.1, 4.75), 0.17, 2)]
    out += [side(q) for q in window(0.1, 2.15, 0.72, 0.78, seed + 40, shutters=False)]
    # The other end and the back: seldom seen, plain.
    out.append(flat([(X, 0, -Z), (X, 0, Z), (X, EAVE, Z), (X, EAVE, -Z)], PLASTER, "plaster", 6, 4, 0.03, seed + 2, (1, 0, 0)))
    out.append(flat([(X, EAVE, -Z), (X, EAVE, Z), (X, RIDGE, 0), (X, RIDGE, 0)], PLASTER, "plaster", 6, 4, 0.0, seed + 2, (1, 0, 0)))
    out.append(flat([(-X, 0, -Z), (X, 0, -Z), (X, EAVE, -Z), (-X, EAVE, -Z)], PLASTER, "plaster", 6, 3, 0.0, seed + 3, (0, 0, -1)))
    # Inside: a back wall blackened by smoke.
    out.append(flat([(-X, 0, -0.9), (split, 0, -0.9), (split, EAVE, -0.9), (-X, EAVE, -0.9)], "#5c4650", "plaster", 10, 5, 0.02, seed + 4, (0, 0, 1)))
    # Posts of whole trunks, crooked, with braces up to the beam that carries the roof.
    for i, x in enumerate((-X + 0.18, -1.35, split)):
        lean = r.normal() * 0.04
        out.append(hewn(0.6, 0.6, 0.34, PALE[i], seed + 60 + i, cut=0.06, rough=0.025).put((x, 0.26, Z - 0.05)))
        out.append(log((x + lean, 0.4, Z - 0.05), (x, EAVE - 0.1, Z - 0.05), 0.34 - 0.03 * (i == 1), 0.34, TIMBER[i], seed + 64 + i, rough=0.05, n=6, cut=0.07))
        for s in (-1, 1):
            if (i == 0 and s < 0) or (i == 2 and s > 0):
                continue
            out.append(log((x + s * 0.1, 2.25, Z - 0.05), (x + s * 0.85, EAVE - 0.12, Z - 0.05), 0.19, 0.18, TIMBER[(i + 1) % 3], seed + 70 + i * 2 + s, rough=0.02, n=4, bow=-0.05 * s))
    out.append(log((-X - 0.25, EAVE - 0.24, Z - 0.04), (X + 0.25, EAVE - 0.24, Z - 0.04), 0.34, 0.32, TIMBER[1], seed + 80, rough=0.05, n=9, cut=0.05))
    # Rafters show their ends under the slates.
    for i, x in enumerate(np.linspace(-X, X, 13)):
        out.append(log((x, EAVE + 0.2, Z - 0.4), (x + r.normal() * 0.02, EAVE - 0.47, Z + 0.36), 0.13, 0.15, TIMBER[i % 3], seed + 90 + i, rough=0.01))
    slope = (RIDGE - EAVE) / Z
    over = 0.5
    out += roof(-X - 0.42, X + 0.42, (Z + over, EAVE - over * slope + 0.12), (0, RIDGE + 0.12), SLATE, seed + 5, SAG)
    out.append(flat([(-X - 0.42, EAVE - over * slope + 0.1, -Z - over), (X + 0.42, EAVE - over * slope + 0.1, -Z - over), (X + 0.42, RIDGE + 0.1, 0), (-X - 0.42, RIDGE + 0.1, 0)], SLATE[0], "tile", 12, 6, 0.03, seed + 6, (0, 1, -1)))
    out[-1].p = sagged(out[-1].p, -X - 0.42, X + 0.42, RIDGE, EAVE, SAG)
    out += ridge_caps(-X - 0.42, X + 0.42, RIDGE + 0.12, 0, SLATE[:3], seed + 7, SAG)
    for s in (-1, 1):
        for q in (-1, 1):
            out.append(log((s * (X + 0.45), EAVE - over * slope + 0.0, q * (Z + over)), (s * (X + 0.45), RIDGE + 0.02, 0), 0.2, 0.12, TIMBER[2], seed + 110 + s + q * 3, rough=0.03, n=5))
    out = with_gable(out, -0.05, 2.9, 6.15, Z, EAVE, RIDGE, SAG, SLATE, PLASTER, seed + 400)
    # The room: plaster between timbers, and a hatch with a counter towards the square.
    f = lambda q: q.put((0, 0, Z - 0.12))
    out.append(f(flat([(split, G, 0), (X, G, 0), (X, EAVE, 0), (split, EAVE, 0)], PLASTER, "plaster", 7, 7, 0.03, seed + 8, (0, 0, 1))))
    out += [f(q) for q in courses(split + 0.1, X, G, 0.95, 0.3, PALE, seed + 12, 0.5, 0.3)]
    for x, w in ((X - 0.05, 0.3), (split + 0.35, 0.2)):
        out.append(log((x, G, Z - 0.06), (x, EAVE, Z - 0.06), w, 0.26, TIMBER[1], seed + 120 + int(x * 9), rough=0.03, n=4))
    hx, hw = 3.1, 1.75
    out += hatch(hx, hw, Z, seed, helmets)
    # On the counter: horseshoes, a helmet, a dagger to look at.
    out.append(lathe([(0.17, 0), (0.17, 0.1), (0.13, 0.22), (0.0, 0.28)], STEEL, "iron", seed, 12).put((hx + 0.72, 1.115, Z + 0.17)))
    out.append(lathe([(0.185, 0.02), (0.19, 0.06), (0.17, 0.08)], BRASS, "iron", seed, 12).put((hx + 0.72, 1.115, Z + 0.17)))
    out += [q.put(rot=(0, 0, math.pi / 2)).put((hx + 0.25, 1.14, Z + 0.2), (0, 0.3, 0)) for q in blade((0, 0, 0), 0.36, seed + 140)]
    for k in range(2):
        a = np.linspace(0.6, 2 * math.pi - 0.6, 9)
        q = rope([(math.cos(t) * 0.095, 0, math.sin(t) * 0.12) for t in a], 0.018, STEEL, seed + 141 + k, 0, "iron", 12, 5)
        out.append(q.put((hx - 0.66 + k * 0.2, 1.135, Z + 0.12 + k * 0.1), (0, 1.2 + k, 0)))
    # The forge: a hearth of brick with a hood over it, the chimney going up through the roof.
    fx, fz, fw, fd = -2.95, 1.3, 2.1, 1.5
    for face in range(3):
        rot = [0, math.pi / 2, -math.pi / 2][face]
        w = fw if face == 0 else fd
        away = fd / 2 if face == 0 else fw / 2
        for q in courses(-w / 2, w / 2, G, 1.0, 0.24, BRICK, seed + 20 + face, 0.4, 0.2, 0.016, rough=0.008):
            out.append(q.put((0, 0, away)).put((fx, 0, fz), (0, rot, 0)))
    for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, -fw / 2 - 0.07, fw / 2 + 0.07, 0.75)))):
        out.append(hewn(b - a - 0.012, fd + 0.16, 0.13, PALE[i % 5], seed + 24 + i, cut=0.03).put((fx + (a + b) / 2, 1.05, fz)))
    coal = np.random.default_rng(seed + 25)
    for i in range(34):
        a, d = coal.uniform(0, 6.28), math.sqrt(coal.random()) * 0.52
        hot = d < 0.36
        s = coal.uniform(0.09, 0.17)
        out.append(hewn(s, s, s, "#ff9a3c" if hot else "#3a2c34", seed + 300 + i, "glow" if hot else "stone", cut=0.03, rough=0.03).put((fx + math.cos(a) * d * 1.25, 1.14 + (0.52 - d) * 0.24, fz + 0.1 + math.sin(a) * d * 0.85), tuple(coal.uniform(0, 3, 3))))
    for s in (-1, 1):
        out += [q.put((fx + s * (fw / 2 - 0.14), 0, fz - 0.35)) for q in courses(-0.15, 0.15, 1.1, 2.15, 0.7, BRICK, seed + 27 + s, 0.4, 0.21, rough=0.008)]
    hood = [(fw / 2 + 0.05, 2.1), (fw / 2 + 0.05, 2.32), (0.78, 3.3)]
    for (w0, y0), (w1, y1) in zip(hood, hood[1:]):
        z_ = lambda w: fz - 0.62 + w * 0.92
        out.append(flat([(fx - w0, y0, z_(w0)), (fx + w0, y0, z_(w0)), (fx + w1, y1, z_(w1)), (fx - w1, y1, z_(w1))], "#8a4c40", "plaster", 4, 3, 0.02, seed, (0, 0.1, 1)))
        out.append(flat([(fx + w0, y0, z_(w0)), (fx + w0, y0, fz - 1.3), (fx + w1, y1, fz - 1.3), (fx + w1, y1, z_(w1))], "#7a4038", "plaster", 3, 3, 0.02, seed, (1, 0, 0)))
        out.append(flat([(fx - w0, y0, z_(w0)), (fx - w0, y0, fz - 1.3), (fx - w1, y1, fz - 1.3), (fx - w1, y1, z_(w1))], "#7a4038", "plaster", 3, 3, 0.02, seed, (-1, 0, 0)))
    cx, cz, cw, top = fx - 0.05, -0.35, 1.75, 8.5
    draw = lambda y: max(0.0, (y - 4.2) * 0.052)
    for face in range(4):
        for q in courses(-cw / 2, cw / 2, 3.9, top, 0.42, PALE, seed + 30 + face, 0.62, 0.4, slope=draw, rough=0.02):
            d = np.maximum(0, (q.p[:, 1] - 4.2) * 0.052)
            q.p[:, 2] += cw / 2 - d
            out.append(q.put((cx, 0, cz), (0, face * math.pi / 2, 0)))
    w = cw - 2 * draw(top)
    for face in range(4):
        for a, b in ((-w / 2 - 0.12, 0.05), (0.05, w / 2 - 0.2)):
            out.append(hewn(b - a - 0.012, 0.36, 0.26, PALE[face], seed + 36 + face * 2 + (a > 0), cut=0.05, rough=0.02).put(((a + b) / 2, top + 0.12, w / 2 - 0.06)).put((cx, 0, cz), (0, face * math.pi / 2, 0)))
    out.append(flat([(cx - 0.6, top + 0.1, cz - 0.6), (cx + 0.6, top + 0.1, cz - 0.6), (cx + 0.6, top + 0.1, cz + 0.6), (cx - 0.6, top + 0.1, cz + 0.6)], DARK, "plain", facing=(0, 1, 0)))
    # Bellows beside it, their nose in the hearth.
    out.append(log((-1.75, 0.82, 0.75), (-0.75, 0.95, 0.5), 0.5, 0.05, PLANK[1], seed + 150, rough=0.01))
    # The anvil, where the fire lights it, and a trough to quench in.
    out += [q.put((0, G, 0)) for q in anvil(-0.3, 2.05, seed + 160)]
    for q in (hewn(1.25, 0.09, 0.5, PLANK[0], seed + 170, "wood").put((0, 0.25, 0.25)), hewn(1.25, 0.09, 0.5, PLANK[1], seed + 171, "wood").put((0, 0.25, -0.25)),
              hewn(0.09, 0.42, 0.5, PLANK[2], seed + 172, "wood").put((-0.58, 0.25, 0)), hewn(0.09, 0.42, 0.5, PLANK[3], seed + 173, "wood").put((0.58, 0.25, 0)),
              flat([(-0.55, 0.42, -0.22), (0.55, 0.42, -0.22), (0.55, 0.42, 0.22), (-0.55, 0.42, 0.22)], "#7fc4dd", "plain", facing=(0, 1, 0))):
        out.append(q.put((-1.62, G, 2.1), (0, 1.5, 0)))
    # Tools on a rail under the beam, each on its hook.
    out.append(log((-1.2, 2.72, Z + 0.17), (split - 0.15, 2.72, Z + 0.17), 0.07, 0.07, TIMBER[2], seed + 180, rough=0.006))
    for i, x in enumerate((-0.85, -0.4, 0.1, 0.6)):
        long = [0.62, 0.5, 0.7, 0.46][i]
        out.append(hewn(0.045, 0.045, long, [PLANK[2], IRON, PLANK[0], IRON][i], seed + 181 + i, ["wood", "iron"][i % 2], rough=0.004).put((x, 2.7 - long / 2, Z + 0.23)))
        if i % 2 == 0:
            out.append(hewn(0.24, 0.12, 0.12, STEEL, seed + 186 + i, "iron", rough=0.004, cut=0.02).put((x, 2.7 - long, Z + 0.23)))
        else:
            for s in (-1, 1):
                out.append(log((x, 2.72 - long, Z + 0.23), (x + s * 0.06, 2.5 - long, Z + 0.23), 0.035, 0.035, IRON, seed + 188 + s, "iron", rough=0.002))
    # What is for sale leans on a rack before the middle post.
    out.append(log((0.05, 0.75, Z + 0.05), (split - 0.1, 0.75, Z + 0.05), 0.09, 0.1, TIMBER[0], seed + 190))
    for x in (0.1, split - 0.16):
        out.append(hewn(0.09, 0.1, 0.8, TIMBER[1], seed + 191, "wood").put((x, 0.5, Z + 0.05)))
    for i, x in enumerate((0.32, 0.58, 0.84)):
        out += blade((x, G + 0.02, Z + 0.3), 0.78 + 0.05 * (i % 2), seed + 195 + i * 5, (-0.24, 0, 0.03 * (i - 1)))
    out += buckler((-1.36, 1.35, Z + 0.17), 0.36, "#a8443f", seed + 210, (0.06, 0, 0))
    out += buckler((-X - 0.03, 1.15, 1.35), 0.42, "#3f6f9c", seed + 213, (0, -math.pi / 2, 0))
    out += [q.put((-X + 0.02, 0, 0), (0, -math.pi / 2, 0)) for q in woodpile(-2.2, 0.35, 1.15, -0.02, seed + 220)]
    # The sign: an iron arm out of the corner post, an anvil cut from a board under it.
    sx, sz = X - 0.05, Z + 0.05
    out.append(log((sx, 2.95, sz), (sx, 2.95, sz + 1.05), 0.06, 0.06, IRON, seed + 230, "iron", rough=0.004))
    out.append(log((sx, 2.55, sz), (sx, 2.93, sz + 0.55), 0.045, 0.045, IRON, seed + 231, "iron", rough=0.004))
    for z in (0.35, 0.9):
        out.append(hewn(0.02, 0.02, 0.2, IRON, seed + 232, "iron", rough=0.0).put((sx, 2.84, sz + z)))
    sign = [hewn(0.07, 0.72, 0.22, STEEL, seed + 233, "iron", cut=0.02).put((sx, 2.63, sz + 0.62)), hewn(0.07, 0.3, 0.2, STEEL, seed + 234, "iron", cut=0.02).put((sx, 2.43, sz + 0.62)),
            hewn(0.07, 0.52, 0.12, STEEL, seed + 235, "iron", cut=0.02).put((sx, 2.29, sz + 0.62))]
    out += sign
    out += flower_box(2.85, 0.62, Z + 0.32, 1.2, seed + 241)
    # Ivy up the corner, and a bush at the foot of the wood.
    for i, (y, z, s) in enumerate(((0.25, 2.75, 0.4), (0.8, 2.85, 0.34), (1.4, 2.8, 0.36), (2.0, 2.9, 0.3), (2.6, 2.75, 0.34))):
        out.append(leaves((-X - 0.1, y, z), s, 60, GREENS, seed + 250 + i))
    return out


def hatch(hx, hw, Z, seed, wares, shelf=PLANK[2]):
    """Where one is served: an opening in a front wall at `Z`, dark within, and a counter that stands out.
    On a shelf at the back stands what the house has to sell: `wares(x, y, z, i)` makes one of them."""
    f = lambda q: q.put((0, 0, Z - 0.12))
    # Painted darker towards the top, and warm below, where a lamp stands on the floor of the room.
    back = flat([(hx - hw / 2, 1.1, 0.05), (hx + hw / 2, 1.1, 0.05), (hx + hw / 2, 2.35, 0.05), (hx - hw / 2, 2.35, 0.05)], "#3a2830", "plain", 6, 6, 0, seed, (0, 0, 1), 0)
    k = np.clip((back.p[:, 1:2] - 1.1) / 1.25, 0, 1)
    back.color = linear("#8a5236") * (1 - k) + linear("#2a1f2b") * k
    out = [f(back), hewn(hw, 0.2, 0.05, PLANK[1], seed + 134, "wood", rough=0.006, cut=0.01).put((hx, 1.64, Z + 0.0))]
    many = int(hw / 0.27)
    for i in range(many):
        out += wares(hx + (i - (many - 1) / 2) * 0.265, 1.665, Z + 0.02, i)
    out += [f(q) for q in (log((hx - hw / 2 - 0.05, 1.0, 0.06), (hx - hw / 2 - 0.05, 2.5, 0.06), 0.16, 0.2, TIMBER[0], seed + 130), log((hx + hw / 2 + 0.05, 1.0, 0.06), (hx + hw / 2 + 0.05, 2.5, 0.06), 0.16, 0.2, TIMBER[2], seed + 131),
                           log((hx - hw / 2 - 0.2, 2.48, 0.08), (hx + hw / 2 + 0.2, 2.48, 0.08), 0.2, 0.24, TIMBER[1], seed + 132))]
    out.append(hewn(hw + 0.5, 0.62, 0.11, shelf, seed + 133, "wood", n=2, rough=0.012, cut=0.025).put((hx, 1.06, Z + 0.17)))
    for s in (-1, 1):
        out.append(log((hx + s * 0.85, 1.02, Z + 0.36), (hx + s * 0.85, 0.5, Z - 0.05), 0.12, 0.12, TIMBER[1], seed + 136 + s))
    return out


def bolts(colors):
    """Rolls lying on a shelf, their ends to the front."""
    return lambda x, y, z, i: [lathe([(0, 0), (0.1, 0), (0.1, 0.16), (0.035, 0.165), (0, 0.15)], colors[i % len(colors)], "cloth", i, 10).put(rot=(math.pi / 2, 0, 0)).put((x, y + 0.1 + dy, z - 0.08)) for dy in ((0, 0.19) if i % 2 else (0,))]


def boxes(colors):
    """Small chests, no two as high."""
    def one(x, y, z, i):
        h = 0.14 + 0.07 * (i * 5 % 3)
        return [hewn(0.2, 0.16, h, colors[i % len(colors)], i, "wood", rough=0.006, cut=0.015).put((x, y + h / 2, z)), hewn(0.05, 0.02, 0.05, BRASS, i, "iron", rough=0).put((x, y + h * 0.6, z + 0.09))]
    return one


def helmets(x, y, z, i):
    if i % 2:
        return [lathe([(0.1, 0), (0.11, 0.08), (0.08, 0.2), (0.0, 0.25)], STEEL, "iron", i, 10).put((x, y, z)), lathe([(0.115, 0.0), (0.12, 0.03), (0.11, 0.05)], BRASS, "iron", i, 10).put((x, y, z))]
    return buckler((x, y + 0.17, z + 0.02), 0.16, ["#a8443f", "#3f6f9c", "#c08a3e"][i // 2 % 3], i, (-0.12, 0, 0))


def door(x, Z, color, seed, high=2.15, wide=1.05):
    """Boards on two iron bands, in a heavy frame, over a worn step."""
    out = [q.put((x, 0, Z + 0.03)) for q in boards(-wide / 2, wide / 2, 0.16, high, color, seed, 0.07, 0.2)]
    for y in (0.55, 1.65):
        out.append(log((x - wide / 2 + 0.03, y, Z + 0.08), (x + wide / 2 - 0.2, y, Z + 0.08), 0.09, 0.03, IRON, seed + 3, "iron", rough=0.004))
    out.append(lathe([(0.05, 0), (0.04, 0.05), (0, 0.07)], BRASS, "iron", seed, 8).put(rot=(math.pi / 2, 0, 0)).put((x + wide / 2 - 0.14, 1.1, Z + 0.07)))
    for s in (-1, 1):
        out.append(log((x + s * (wide / 2 + 0.08), 0.1, Z + 0.03), (x + s * (wide / 2 + 0.08), high + 0.1, Z + 0.03), 0.17, 0.2, TIMBER[s], seed + 5 + s, rough=0.015))
    out.append(log((x - wide / 2 - 0.24, high + 0.12, Z + 0.05), (x + wide / 2 + 0.24, high + 0.12, Z + 0.05), 0.2, 0.24, TIMBER[2], seed + 8, rough=0.015))
    out.append(hewn(wide + 0.5, 0.6, 0.18, PALE[seed % 5], seed + 9, cut=0.04).put((x, 0.07, Z + 0.3)))
    return out


def shell(X, Z, EAVE, RIDGE, tiles, plaster, seed, base=0.95, over=0.62, sag=0.3, gap=(), gable=None):
    """A closed house: stone to the hip, plaster between crooked timbers, a sagging roof with its ridge along x.
    `gap`: the timbers of the front that make room for a door or a counter, by their x.
    `gable`: one across the front, by its middle, its width and its height (see `with_gable`)."""
    r = np.random.default_rng(seed)
    out = []
    slope = (RIDGE - EAVE) / Z
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, -X - 0.2, X + 0.2, 1.1))):
        out.append(hewn(b - a - 0.014, 0.8, 0.26, pick(r, PALE), seed * 3 + len(out), cut=0.03).put(((a + b) / 2, 0.0, Z + 0.1)))
    face = {0: (X, Z), 1: (Z, X), 2: (X, Z), 3: (Z, X)}
    for i in range(4):
        half, off_ = face[i]
        turned = lambda q, i=i, o=off_: q.put((0, 0, o)).put(rot=(0, i * math.pi / 2, 0))
        out += [turned(q) for q in courses(-half, half, 0.05, base, 0.3, PALE, seed + 11 + i, 0.6, 0.32)]
        out.append(turned(flat([(-half, base, -0.12), (half, base, -0.12), (half, EAVE, -0.12), (-half, EAVE, -0.12)], plaster, "plaster", 9, 4, 0.025, seed + i, (0, 0, 1))))
        w = lambda a, b, k, t=0.2: turned(log((*a, -0.05), (*b, -0.05), t, 0.18, TIMBER[k % 3], seed * 5 + int(a[0] * 77 + a[1] * 131 + b[0] * 17) + i, rough=0.025, n=4))
        out += [w((-half - 0.05, base + 0.05), (half + 0.05, base + 0.05), 1, 0.22), w((-half - 0.05, EAVE - 0.05), (half + 0.05, EAVE - 0.05), 2, 0.24)]
        for k, x in enumerate(np.linspace(-half + 0.1, half - 0.1, 5 if i % 2 == 0 else 4)):
            if i == 0 and any(abs(x - g) < 0.75 for g in gap):
                continue
            out.append(w((x, base), (x + r.normal() * 0.03, EAVE), k))
        if i % 2:
            for k in range(6):
                y0, y1 = EAVE + (RIDGE - EAVE) * k / 6, EAVE + (RIDGE - EAVE) * (k + 1) / 6
                w0, w1 = Z * (1 - k / 6), Z * (1 - (k + 1) / 6)
                out.append(turned(flat([(-w0, y0, -0.12), (w0, y0, -0.12), (w1, y1, -0.12), (-w1, y1, -0.12)], plaster, "plaster", 6, 1, 0.02, seed, (0, 0, 1))))
            m = EAVE + (RIDGE - EAVE) * 0.45
            out += [w((0, EAVE), (0, RIDGE - 0.15), 1), w((-Z * 0.55, m), (Z * 0.55, m), 0, 0.17), w((-Z * 0.5, EAVE + 0.1), (-0.1, m - 0.05), 2, 0.16), w((Z * 0.5, EAVE + 0.1), (0.1, m - 0.05), 0, 0.16)]
    ends = X + 0.58
    for s in (-1, 1):
        out += roof(-ends, ends, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), tiles, seed + 5 + s, sag, 0.36 if s > 0 else 0.7, 0.36 if s > 0 else 0.7)
        for q in (-1, 1):
            out.append(log((q * (ends + 0.03), EAVE - over * slope, s * (Z + over)), (q * (ends + 0.03), RIDGE + 0.02, 0), 0.2, 0.12, TIMBER[2], seed + 110 + s + q * 3, rough=0.03, n=5))
    out += ridge_caps(-ends, ends, RIDGE + 0.12, 0, tiles[:3], seed + 7, sag)
    for i, x in enumerate(np.linspace(-X, X, 11)):
        out.append(log((x, EAVE + 0.2, Z - 0.4), (x + r.normal() * 0.02, EAVE - 0.42 * slope - 0.08, Z + 0.36), 0.13, 0.14, TIMBER[i % 3], seed + 90 + i, rough=0.01))
    if gable:
        out = with_gable(out, *gable, Z, EAVE, RIDGE, sag, tiles, plaster, seed + 200)
    return out


def sheet(at, color, nu, nv, matter="cloth", paint=None):
    """Something thin that hangs, seen from both sides: `at(u, v)` is where its points are."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    p = np.array([[at(a, b) for b in np.linspace(0, 1, nv + 1)] for a in np.linspace(0, 1, nu + 1)], dtype=float)
    n = unit(np.cross(np.gradient(p, axis=0).reshape(-1, 3), np.gradient(p, axis=1).reshape(-1, 3)))
    p = p.reshape(-1, 3)
    tri = np.array([t for i in range(nu) for j in range(nv) for k in [i * (nv + 1) + j] for t in ((k, k + nv + 1, k + nv + 2), (k, k + nv + 2, k + 1))])
    c = np.tile(linear(color), (len(p), 1)) if paint is None else paint(u.ravel(), v.ravel())
    return [Piece(matter, p + n * 0.006 * s, right_way(p, tri, n * s), c.copy(), normal=n * s) for s in (1, -1)]


def skin(x, y, z, wide, high, colors, seed, rot=(0, 0, 0)):
    """A hide in a frame of poles, laced to it all round. Its middle at the origin, its face towards +z."""
    r = np.random.default_rng(seed)
    out = []
    W, H = wide / 2 + 0.22, high / 2 + 0.22
    for s in (-1, 1):
        out.append(log((s * W, -H - 0.75, 0), (s * W + r.normal() * 0.03, H + 0.28, 0), 0.11, 0.11, TIMBER[s], seed + s, rough=0.02, n=4))
        out.append(log((-W - 0.22, s * H, 0.03), (W + 0.22, s * H + r.normal() * 0.03, 0.03), 0.1, 0.1, TIMBER[2], seed + 4 + s, rough=0.02, n=4))
    # Neck above, four legs, a narrower waist: nobody takes it for cloth.
    def rim(a):
        c_, s_ = math.cos(a), math.sin(a)
        legs = 0.27 * max(0, math.cos(4 * (a - math.pi / 4))) ** 3
        neck = 0.16 * max(0, math.cos(a - math.pi / 2)) ** 14
        k = 0.86 + legs + neck - 0.1 * abs(c_) ** 6 + 0.02 * math.sin(a * 9 + seed)
        return c_ * k * wide / 2, s_ * k * high / 2
    base_, dark = linear(colors[0]), linear(colors[1])
    def paint(u, v):
        blot = np.clip(noise(np.stack([np.cos(v * 2 * np.pi) * u * 1.7, np.sin(v * 2 * np.pi) * u * 1.7, u * 0 + seed], 1) * 1.3, seed) * 3, 0, 1) if len(colors) > 2 else 0 * u
        k = np.clip((u - 0.72) / 0.28, 0, 1) * 0.55
        spine = 0.35 * np.exp(-((np.cos(v * 2 * np.pi) * u) / 0.16) ** 2)
        c = base_ * (1 - k[:, None]) + dark * k[:, None]
        c = c * (1 - spine[:, None]) + dark * spine[:, None]
        return c if len(colors) < 3 else c * (1 - blot[:, None]) + linear(colors[2]) * blot[:, None]
    out += sheet(lambda u, v: (*(np.array(rim(v * 2 * math.pi)) * (0.004 + 0.996 * u)), 0.03 - 0.07 * (1 - u * u)), colors[0], 6, 44, "cloth", paint)
    # Drawn tight: it catches the light as one.
    for q in out[-2:]:
        q.n = unit(q.n * 0.25 + [0, 0, 1.0 if q.n[:, 2].mean() > 0 else -1.0])
    for i in range(16):
        a = (i + 0.5) / 16 * 2 * math.pi
        px, py = rim(a)
        k = min(W / max(abs(px), 1e-3), H / max(abs(py), 1e-3))
        out.append(rope([(px * 0.96, py * 0.96, 0.04), (px * (1 + k) / 2, py * (1 + k) / 2, 0.05), (px * k, py * k, 0.06)], 0.012, "#e3d2ac", seed + i, 0, "wood", 4, 4))
    return [q.put((x, y, z), rot) for q in out]


def vat(x, z, rad, high, liquid, seed):
    """A tub of staves with hoops, full of something one would rather not fall into."""
    n = 14
    out = []
    for i in range(n):
        a = i / n * 2 * math.pi
        out.append(hewn(2 * math.pi * rad / n - 0.01, 0.08, high + 0.03 * (i % 3), PLANK[i % 4], seed + i, "wood", rough=0.008, cut=0.012).put((0, high / 2, rad)).put(rot=(0, a, 0)))
    for y in (high * 0.22, high * 0.75):
        out.append(rope([(math.cos(t) * (rad + 0.05), y, math.sin(t) * (rad + 0.05)) for t in np.linspace(0, 2 * math.pi, 15)], 0.032, IRON, seed, 0, "iron", 28, 5))
    out.append(lathe([(rad - 0.02, 0), (0, 0.001)], liquid, "plain", seed, 16).put((0, high - 0.16, 0)))
    return [q.put((x, 0, z)) for q in out]


def leatherworker(seed=8000):
    """Low and broad under slates, half its work out of doors: hides laced into frames, tubs, belts on a rail."""
    X, Z, EAVE, RIDGE = 4.0, 2.7, 3.55, 5.9
    out = shell(X, Z, EAVE, RIDGE, UMBER, "#e8d3b0", seed, gap=(-2.0, 0.0, 1.95), gable=(-0.35, 2.3, 5.45))
    out += hatch(1.9, 1.75, Z + 0.06, seed + 1, bolts(["#c98d55", "#8f5236", "#e0c08c", "#6a3b28"]))
    out += door(-0.35, Z, ["#8a5a45", "#7c4f3c", "#96654d"], seed + 2)
    out += [q.put((0, 0, Z)) for q in window(-2.6, 1.55, 0.8, 0.95, seed + 3)]
    # Antlers over the door.
    for s in (-1, 1):
        out.append(rope([(-0.35 + s * 0.05, 2.62, Z + 0.14), (-0.35 + s * 0.3, 2.78, Z + 0.24), (-0.35 + s * 0.48, 3.05, Z + 0.26), (-0.35 + s * 0.44, 3.32, Z + 0.24)], 0.04, "#efe2c4", seed, 0, "plain", 10, 6))
        for x, y, u, v in ((0.32, 2.8, 0.2, 3.05), (0.46, 3.0, 0.68, 3.16)):
            out.append(rope([(-0.35 + s * x, y, Z + 0.24), (-0.35 + s * u, v, Z + 0.27)], 0.028, "#efe2c4", seed + 1, 0, "plain", 4, 5))
    # On the counter: boots, a satchel, a roll of leather.
    for k, x in enumerate((1.25, 1.52)):
        out.append(lathe([(0.1, 0), (0.09, 0.16), (0.11, 0.42), (0.09, 0.42), (0, 0.4)], "#7a4630", "leather", seed + k, 9).put((x, 1.115, Z + 0.18)))
        out.append(hewn(0.17, 0.3, 0.11, "#6a3b28", seed + k, "leather", cut=0.035).put((x, 1.17, Z + 0.3)))
    out.append(hewn(0.46, 0.2, 0.34, "#a8663a", seed + 12, "leather", cut=0.05).put((2.05, 1.29, Z + 0.2), (-0.12, 0.15, 0)))
    out.append(hewn(0.48, 0.05, 0.2, "#8a4f2c", seed + 13, "leather", cut=0.02).put((2.05, 1.37, Z + 0.31), (-0.12, 0.15, 0)))
    out += boxed((0.07, 0.07, 0.03), BRASS, (2.06, 1.29, Z + 0.35), "iron")
    for k, c in enumerate(("#c98d55", "#8f5236")):
        out.append(lathe([(0, 0), (0.1, 0), (0.1, 0.62), (0, 0.62)], c, "leather", seed + 14 + k, 10).put(rot=(math.pi / 2, 0, 0)).put((2.52 + k * 0.17, 1.215 + 0.14 * k, Z - 0.1)))
    # The yard. Frames stand where the camera looks at their faces; tubs behind the passers-by's way.
    for x, z, w, h, c, turn_ in ((-3.6, Z + 1.2, 2.0, 2.2, ("#dcae7e", "#93603e"), 0.3), (-5.6, Z - 0.6, 1.9, 2.1, ("#f3e6cd", "#bd9f7c", "#80513a"), 0.42), (5.35, 1.9, 2.0, 2.2, ("#b97544", "#74432b"), 0.35), (5.8, -0.6, 1.9, 2.1, ("#f0d9b4", "#ad8259"), 0.45)):
        out += skin(x, h / 2 + 0.92, z, w, h, c, seed + int(x * 10), (-0.2, turn_, 0))
        for s in (-1, 1):
            foot = np.array([s * (w / 2 + 0.2), 0, -0.95])
            top = np.array([s * (w / 2 + 0.2), h + 0.9, -0.12 - (h / 2) * 0.2])
            m = np.array([[math.cos(turn_), 0, math.sin(turn_)], [0, 1, 0], [-math.sin(turn_), 0, math.cos(turn_)]])
            out.append(log(m @ foot + [x, 0, z], m @ top + [x, 0, z], 0.09, 0.09, TIMBER[1], seed + 30 + s, rough=0.015))
    out += vat(3.55, Z + 1.55, 0.72, 0.85, "#8c3f2a", seed + 40) + vat(5.0, Z + 1.25, 0.6, 0.75, "#c08a3e", seed + 60)
    out.append(log((3.2, 0.5, Z + 1.75), (4.05, 1.75, Z + 1.1), 0.07, 0.07, PLANK[2], seed + 80, rough=0.01))
    # A hide drips over the rim of the tub.
    out += sheet(lambda u, v: (3.0 + u * 0.75, 0.9 - max(0, abs(v - 0.3) - 0.12) * 0.75 + 0.02 * math.sin(u * 7), Z + 1.55 + 0.62 + (v - 0.3) * 0.35), "#c9905e", 6, 8)
    # Belts and straps on a rail under the eave.
    out.append(log((0.5, 2.98, Z + 0.3), (3.5, 2.98, Z + 0.3), 0.06, 0.06, TIMBER[0], seed + 90, rough=0.006))
    for x in (0.55, 3.45):
        out.append(log((x, 2.98, Z - 0.1), (x, 2.98, Z + 0.32), 0.06, 0.06, IRON, seed + 91, "iron", rough=0.003))
    for i, x in enumerate((0.75, 0.92, 1.12, 2.95, 3.12, 3.3)):
        d = 0.42 + 0.16 * (i * 5 % 3)
        out.append(hewn(0.075, 0.025, d, ["#8a4a2c", "#c07f48", "#5f3526"][i % 3], seed + 92 + i, "leather", rough=0.004, cut=0.006).put((x, 2.96 - d / 2, Z + 0.34)))
        out += boxed((0.1, 0.07, 0.03), BRASS, (x, 2.96 - d, Z + 0.35), "iron")
    out.append(leaves((-4.0, 0.25, Z + 0.35), 0.36, 60, GREENS, seed + 99))
    return out


DYES = ["#c8475c", "#e8b23e", "#3f87b5", "#7a5bab", "#4f9d79", "#e07a4a"]


def tailor(seed=9000):
    """Tall and neat, copper above cream. Whole lengths of dyed cloth hang before it to dry, from poles higher than the eave."""
    X, Z, EAVE, RIDGE = 4.0, 2.8, 4.5, 7.5
    out = shell(X, Z, EAVE, RIDGE, COPPER, "#f6ead2", seed, gap=(-2.0, 0.0, 1.95), gable=(-1.75, 3.1, 7.0))
    out += hatch(1.75, 1.75, Z + 0.06, seed + 1, bolts(DYES))
    out += door(-0.55, Z, ["#5f8f9e", "#548290", "#6b9cab"], seed + 2)
    out += [q.put((0, 0, Z)) for q in window(-2.6, 1.5, 0.95, 1.15, seed + 3, shutters=False)]
    for i, x in enumerate((-2.6, 0.0, 2.6)):
        out += [q.put((x, 0, Z)) for q in window(0, 3.05, 0.6, 0.7, seed + 4 + i, i != 1, False)]
    # A striped awning over the counter, scalloped, on two iron stays.
    n = 8
    for i in range(n):
        x0, x1 = 0.45 + 2.6 * i / n, 0.45 + 2.6 * (i + 1) / n
        c = "#c8475c" if i % 2 else "#fbf1dc"
        out += sheet(lambda u, v, x0=x0, x1=x1: (x0 + (x1 - x0) * u, (2.92 - 0.62 * v / 0.82 - 0.05 * math.sin(v * 3.8)) if v < 0.82 else 2.35 - (v - 0.82) * 1.25 * (0.55 + 0.45 * math.sin(u * math.pi)), Z + 0.05 + 1.1 * min(v / 0.82, 1) + 0.03 * max(0, v - 0.82)), c, 4, 10)
    for x in (0.5, 3.0):
        out.append(log((x, 2.05, Z), (x, 2.36, Z + 1.1), 0.045, 0.045, IRON, seed + 12, "iron", rough=0.003))
    # Bolts of cloth on the counter, one unrolled over its edge.
    for i, (x, y) in enumerate(((1.0, 1.23), (1.25, 1.23), (1.5, 1.23), (1.12, 1.43), (1.37, 1.43))):
        out.append(lathe([(0, 0), (0.115, 0), (0.115, 0.56), (0, 0.56)], DYES[(i * 2 + 1) % 6], "cloth", seed + 20 + i, 11).put(rot=(math.pi / 2, 0, 0)).put((x, y, Z - 0.08)))
    out += sheet(lambda u, v: (2.0 + u * 0.55, 1.13 - max(0, v - 0.5) * 1.1, Z - 0.05 + min(v, 0.5) * 1.12 + 0.015 * math.sin(u * 9)), DYES[2], 6, 8)
    # Two racks for drying: posts, a beam, and lengths of cloth over it that stir a little.
    def rack(x0, x1, z, high, colors, k, long=2.5, turn_=0.0):
        got = []
        for x in (x0, x1):
            got.append(log((x, 0, 0), (x, high + 0.35, 0), 0.15, 0.15, TIMBER[k % 3], seed + 40 + k + int(x), rough=0.025, n=5))
            got.append(hewn(0.5, 0.5, 0.2, PALE[k % 5], seed + 44 + k, cut=0.05).put((x, 0.08, 0)))
            got.append(lathe([(0.0, 0), (0.1, 0.02), (0.11, 0.1), (0, 0.2)], BRASS, "iron", seed, 8).put((x, high + 0.35, 0)))
        got.append(log((x0 - 0.3, high, 0.06), (x1 + 0.3, high, 0.06), 0.1, 0.1, TIMBER[2], seed + 46 + k, rough=0.015, n=5))
        w = (x1 - x0 - 0.35) / len(colors)
        for i, c in enumerate(colors):
            a = x0 + 0.2 + w * i
            d = long * (0.84 + 0.16 * math.sin(i * 2.4 + k))
            def at(u, v, a=a, d=d, i=i):
                s = v * (d + 0.75) - 0.75
                fall = abs(s)
                wave = 0.09 * math.sin(u * 8 + i * 2 + fall * 1.6) * min(1, fall / 0.9)
                return a + 0.03 + (w - 0.06) * u, high + 0.09 - fall + 0.05 * math.exp(-fall * 14), 0.06 + (0.09 if s > 0 else -0.09) * min(1, fall * 9) + wave + 0.05 * fall
            deep = linear(c)
            got += sheet(at, c, 9, 14, "cloth", lambda u, v, deep=deep: deep * (0.9 + 0.22 * np.sin(u * 8 + i * 2)[:, None] * 0.5) * np.where(np.abs(v - 0.93) < 0.018, 1.7, 1.0)[:, None])
        return [q.put((0, 0, z), (0, turn_, 0)) for q in got]
    out += rack(-4.7, -1.45, Z + 1.35, 3.35, DYES[:4], 0)
    out += [q.put((5.3, 0, 0.4), (0, 0.62, 0)) for q in rack(-1.7, 1.7, 0, 3.7, [DYES[4], DYES[1], DYES[5], DYES[3]], 3, 2.8)]
    # A dummy in a half-made gown beside the door, and a basket of thread.
    out.append(lathe([(0.24, 0.12), (0.05, 0.2), (0.045, 0.75)], TIMBER[1], "wood", seed, 9).put((0.62 - 0.35, 0, Z + 0.95)))
    out.append(lathe([(0.36, 0.5), (0.3, 0.8), (0.155, 1.12), (0.2, 1.36), (0.185, 1.5), (0.06, 1.56), (0.05, 1.62), (0, 1.64)], "#f3e7d0", "cloth", seed + 60, 14, 0.02, (1, 0.8)).put((0.27, 0, Z + 0.95)))
    out.append(lathe([(0.4, 0.46), (0.33, 0.8), (0.18, 1.08), (0.18, 1.14), (0.17, 1.15)], DYES[4], "cloth", seed + 61, 14, 0.012, (1, 0.86)).put((0.27, 0, Z + 0.95)))
    out.append(lathe([(0.2, 0.0), (0.27, 0.3), (0.24, 0.3), (0, 0.24)], PLANK[2], "wood", seed + 62, 12, 0.01).put((3.55, 0.1, Z + 0.55)))
    for i in range(6):
        a = i * 1.05
        out.append(lathe([(0, -0.075), (0.06, -0.045), (0.075, 0), (0.06, 0.045), (0, 0.075)], DYES[i], "cloth", seed + i, 8).put((3.55 + math.cos(a) * 0.12, 0.42, Z + 0.55 + math.sin(a) * 0.12)))
    out += flower_box(-2.6, 1.25, Z + 0.22, 1.1, seed + 70)
    out.append(leaves((3.95, 0.3, Z + 0.45), 0.34, 60, GREENS, seed + 71, FLOWERS[:2]))
    return out


def cone(rad, y0, y1, colors, seed, bend=0.0, row=0.34):
    """A pointed roof of slates laid in rings. `bend` lets its tip wander to the right."""
    r = np.random.default_rng(seed)
    high = y1 - y0
    lean, long = math.atan2(rad, high), math.hypot(rad, high)
    out = [lathe([(rad - 0.05, y0 - 0.02)] + [((rad - 0.06) * (1 - k / 8), y0 + high * k / 8) for k in range(1, 9)], "#4b3a40", "plain", seed, 24)]
    for i in range(int(long / row)):
        k = i * row / long
        at = rad * (1 - k)
        n = max(5, int(2 * math.pi * at / 0.38))
        for j in range(n):
            wide = 2 * math.pi * at / n
            q = hewn(wide * 1.02, 0.05, row * 1.35, pick(r, colors), seed + i * 40 + j, "tile", n=1, rough=0.006, cut=0.012)
            out.append(q.put((0, row * 0.5, 0.04)).put(rot=(-lean, 0, 0)).put((0, y0 + high * k + r.normal() * 0.012, at)).put(rot=(0, (j + 0.5 * (i % 2)) / n * 2 * math.pi, 0)))
    out.append(lathe([(0.13, high - 0.3), (0.05, high + 0.1), (0.04, high + 0.55), (0.11, high + 0.65), (0, high + 0.8)], BRASS, "iron", seed, 9).put((0, y0, 0)))
    for q in out:
        q.p[:, 0] += bend * np.clip((q.p[:, 1] - y0) / high, 0, 2) ** 2
    return out


def turret(rad, high, plaster, seed, base=0.95):
    """A round tower: stone to the hip, plaster between posts."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(3):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, i * 0.17, i * 0.17 + 2 * math.pi, 0.55 / rad))):
            out.append(round_block(rad - 0.25, rad + 0.05, a, b, base * i / 3, base * (i + 1) / 3, pick(r, PALE), seed + len(out)))
    n = 10
    out.append(lathe([(rad - 0.08, base + (high - base) * k / n) for k in range(n + 1)], plaster, "plaster", seed, 32))
    for y in (base + 0.05, (base + high) / 2 + 0.2, high - 0.08):
        out.append(rope([(math.cos(t) * (rad - 0.03), y, math.sin(t) * (rad - 0.03)) for t in np.linspace(0, 2 * math.pi, 17)], 0.1, TIMBER[int(y) % 3], seed, 0.01, "wood", 32, 6))
    for i in range(8):
        a = (i + 0.5) / 8 * 2 * math.pi
        x, z = math.sin(a) * (rad - 0.05), math.cos(a) * (rad - 0.05)
        out.append(log((x, base, z), (x, high, z), 0.17, 0.17, TIMBER[i % 3], seed + 20 + i, rough=0.02, n=4))
    return out


def sign(x, y, Z, color, icon, seed):
    """A board on an iron arm, its face to the square; `icon` is laid on it."""
    out = [log((x, y + 0.62, Z), (x, y + 0.62, Z + 0.95), 0.06, 0.06, IRON, seed, "iron", rough=0.003), log((x, y + 0.2, Z), (x, y + 0.6, Z + 0.6), 0.045, 0.045, IRON, seed + 1, "iron", rough=0.003)]
    out.append(hewn(1.06, 0.08, 0.96, TIMBER[1], seed + 2, "wood", cut=0.1, rough=0.01).put((x, y, Z + 0.84)))
    out.append(hewn(0.92, 0.06, 0.82, color, seed + 3, "wood", cut=0.1, rough=0.006).put((x, y, Z + 0.88)))
    for s in (-1, 1):
        out.append(log((x + s * 0.36, y + 0.45, Z + 0.84), (x + s * 0.06, y + 0.63, Z + 0.84), 0.035, 0.035, IRON, seed + 4, "iron", rough=0.002))
    return out + [q.put((x, y, Z + 0.93)) for q in icon]


def wall_lamp(x, y, Z, seed):
    return [log((x, y + 0.72, Z - 0.05), (x, y + 0.72, Z + 0.34), 0.05, 0.05, IRON, seed, "iron", rough=0.002)] + lantern((x, y, Z + 0.3), seed, 0.95)


def tankard(x, y, z, seed, s=1.0):
    return [lathe([(0, 0), (0.1 * s, 0), (0.085 * s, 0.2 * s), (0.07 * s, 0.2 * s), (0, 0.17 * s)], PLANK[seed % 4], "wood", seed, 9).put((x, y, z)),
            lathe([(0.085 * s, 0.19 * s), (0.08 * s, 0.24 * s), (0, 0.26 * s)], "#fdf5e2", "plain", seed, 8).put((x, y, z)),
            rope([(x + 0.09 * s, y + 0.16 * s, z), (x + 0.17 * s, y + 0.13 * s, z), (x + 0.16 * s, y + 0.06 * s, z), (x + 0.09 * s, y + 0.04 * s, z)], 0.016 * s, IRON, seed, 0, "iron", 8, 5)]


def inn(seed=13000):
    """The largest house: two floors under red tiles, every window lit, tables outside."""
    X, Z, EAVE, RIDGE = 5.0, 3.0, 5.3, 8.6
    out = shell(X, Z, EAVE, RIDGE, RED, "#f8e6c4", seed, gap=(-2.5, 0.0, 2.5))
    f = lambda q: q.put((0, 0, Z))
    out.append(f(log((-X - 0.1, 2.98, 0.02), (X + 0.1, 2.98, 0.02), 0.26, 0.24, TIMBER[1], seed + 1, rough=0.02, n=6)))
    out += door(0, Z, ["#7a8f4e", "#6d8245", "#879c5b"], seed + 2, 2.3, 1.35)
    out += hatch(2.75, 1.9, Z + 0.06, seed + 3, lambda x, y, z, i: tankard(x, y, z, seed + i, 1.0))
    out += [f(q) for q in window(-2.7, 1.45, 1.5, 1.1, seed + 4, True, False)]
    for i, x in enumerate((-3.7, -1.3, 1.3, 3.7)):
        out += [f(q) for q in window(x, 3.55, 0.85, 1.0, seed + 5 + i)]
        out += flower_box(x, 3.35, Z + 0.22, 1.05, seed + 10 + i)
    out += wall_lamp(-1.15, 1.75, Z, seed + 14) + wall_lamp(1.15, 1.75, Z, seed + 15)
    out += sign(-4.55, 2.35, Z, "#3f6b52", [q.put((0, -0.3, 0.02)) for q in tankard(-0.05, 0, 0, seed + 16, 2.3)], seed + 17)
    # Two dormers.
    slope = (RIDGE - EAVE) / Z
    for x in (-2.2, 2.2):
        z0, y0 = 1.75, EAVE + (Z - 1.75) * slope
        out.append(flat([(x - 0.62, y0 - 0.1, z0 + 0.12), (x + 0.62, y0 - 0.1, z0 + 0.12), (x + 0.62, y0 + 0.95, z0 + 0.12), (x - 0.62, y0 + 0.95, z0 + 0.12)], "#f8e6c4", "plaster", 5, 4, 0.01, seed, (0, 0, 1)))
        out.append(flat([(x - 0.62, y0 + 0.95, z0 + 0.12), (x + 0.62, y0 + 0.95, z0 + 0.12), (x + 0.02, y0 + 1.6, z0 + 0.12), (x - 0.02, y0 + 1.6, z0 + 0.12)], "#f8e6c4", "plaster", 5, 4, 0.01, seed, (0, 0, 1)))
        for s in (-1, 1):
            out.append(flat([(x + s * 0.62, y0 - 0.9, z0 + 0.12), (x + s * 0.62, y0 + 0.95, z0 + 0.12), (x + s * 0.62, y0 + 0.95, z0 - 1.0), (x + s * 0.62, y0 + 0.2, z0 - 1.0)], "#f8e6c4", "plaster", 4, 4, 0.01, seed, (s, 0, 0)))
            out.append(log((x + s * 0.6, y0 - 0.15, z0 + 0.15), (x + s * 0.6, y0 + 1.0, z0 + 0.15), 0.13, 0.13, TIMBER[1], seed + 20, rough=0.01))
            # Its own little roof, ridge towards the camera.
            out += [q.put(rot=(0, math.pi / 2, 0)).put((x, y0, z0 - 0.45)) for q in roof(-0.95, 0.95, (s * 0.88, 0.76), (0, 1.75), RED, seed + 21 + s, 0.0, 0.3, 0.32)]
        out += [q.put((0, 0, z0 + 0.12)) for q in window(x, y0 + 0.08, 0.62, 0.72, seed + 24, True, False)]
    # A chimney broad enough for a kitchen.
    out += [q.put((3.6, 0, -0.9)) for q in courses(-0.55, 0.55, RIDGE - 1.6, RIDGE + 1.0, 0.9, PALE, seed + 30, 0.5, 0.3)]
    out.append(hewn(1.35, 1.15, 0.2, PALE[1], seed + 31, cut=0.05).put((3.6, RIDGE + 1.08, -0.9)))
    # Tables, benches, what was drunk.
    for k, (x, z, a) in enumerate(((-3.1, Z + 2.3, 0.12), (3.3, Z + 2.6, -0.2))):
        t = [hewn(0.3, 0.09, 2.0, PLANK[i], seed + 40 + i, "wood", n=4, rough=0.01, cut=0.02).put(rot=(0, 0, math.pi / 2)).put((0, 0.85, (i - 1) * 0.31)) for i in range(3)]
        for x_ in (-0.7, 0.7):
            t += [log((x_, 0, -0.4), (x_, 0.82, 0.3), 0.11, 0.11, TIMBER[0], seed + 44), log((x_, 0, 0.4), (x_, 0.82, -0.3), 0.11, 0.11, TIMBER[2], seed + 45)]
            for s in (-1, 1):
                t.append(log((x_, 0, s * 0.95), (x_, 0.46, s * 0.95), 0.12, 0.2, TIMBER[1], seed + 46))
        for s in (-1, 1):
            t.append(hewn(0.32, 0.08, 1.9, PLANK[(k + s) % 4], seed + 48 + s, "wood", n=4, rough=0.01, cut=0.02).put(rot=(0, 0, math.pi / 2)).put((0, 0.5, s * 0.95)))
        t += tankard(-0.5, 0.9, 0.15, seed + 50) + tankard(0.35, 0.9, -0.2, seed + 51) + [lathe([(0, 0), (0.14, 0.01), (0.24, 0.06), (0, 0.03)], PLANK[2], "wood", seed, 11).put((0.0, 0.9, 0.1)), ball(0.0, 0.99, 0.1, 0.1, "#d99a54", seed + 52)]
        out += [q.put((x, 0, z), (0, a, 0)) for q in t]
    out += barrel(4.75, Z + 0.85, seed + 60) + barrel(-5.45, Z - 0.2, seed + 61) + barrel(-5.4, Z + 0.7, seed + 62, 0.85)
    for i in range(7):
        out.append(leaves((X - 0.15 - 0.16 * (i % 3), 0.4 + i * 0.62, Z + 0.1), 0.42, 40, GREENS, seed + 70 + i, FLOWERS[:1] if i > 3 else ()))
    return out


def rolled(x, y, z, long, seed, rot=(math.pi / 2, 0, 0), rad=0.06):
    return [lathe([(0, 0), (rad, 0), (rad, long), (0, long)], ["#f6ead0", "#efdfbd"][seed % 2], "cloth", seed, 9).put(rot=rot).put((x, y, z)),
            lathe([(rad + 0.008, long * 0.45), (rad + 0.008, long * 0.55)], DYES[seed % 6], "cloth", seed, 9).put(rot=rot).put((x, y, z))]


def map_house(seed=14000):
    """Copper and blue; beside it a round tower with a dome of green copper, and a telescope that looks out of it."""
    X, Z, EAVE, RIDGE = 2.9, 2.7, 3.9, 6.9
    out = shell(X, Z, EAVE, RIDGE, COPPER, "#eee7da", seed, gap=(-1.4, 0.0, 1.45), gable=(0.75, 2.3, 6.2))
    out += door(-1.15, Z, ["#46689a", "#3d5d8b", "#5276a8"], seed + 2)
    out += hatch(1.35, 1.75, Z + 0.06, seed + 1, bolts(["#f6ead0", "#e2cfa6", "#f0dfba"]))
    out += wall_lamp(-0.2, 1.9, Z, seed + 3)
    # Rolled maps in a pot and on the counter, one lying open, a globe.
    for i in range(4):
        out += rolled(0.75 + i * 0.14, 1.18 + 0.02 * (i % 2), Z - 0.1, 0.52, seed + i)
    out.append(flat([(1.35, 1.13, Z + 0.42), (2.05, 1.13, Z + 0.42), (2.05, 1.13, Z - 0.05), (1.35, 1.13, Z - 0.05)], "#f6ead0", "plain", 3, 3, 0, seed, (0, 1, 0)))
    out.append(rope([(1.45, 1.145, Z + 0.3), (1.6, 1.145, Z + 0.12), (1.78, 1.145, Z + 0.26), (1.95, 1.145, Z + 0.04)], 0.012, "#c8475c", seed, 0, "plain", 10, 4))
    out.append(lathe([(0.17, 0), (0.24, 0.4), (0.2, 0.62), (0.17, 0.62), (0, 0.5)], "#4f7f9d", "plain", seed + 9, 12).put((0.25, 0, Z + 0.62)))
    for i in range(5):
        a = i * 1.26
        out += rolled(0.25 + math.cos(a) * 0.07, 0.35, Z + 0.62 + math.sin(a) * 0.07, 0.75 + 0.08 * (i % 3), seed + 10 + i, (0.2 * math.sin(a), 0, -0.2 * math.cos(a)), 0.05)
    # The great globe before the door, in a ring of brass.
    gx, gz = 3.35, Z + 1.15
    out += [q.put((gx, 0, gz)) for q in [hewn(0.9, 0.9, 0.3, PALE[1], seed + 20, cut=0.05).put((0, 0.15, 0)), lathe([(0.3, 0.3), (0.1, 0.42), (0.08, 0.62), (0.16, 0.72)], BRASS, "iron", seed, 12)]]
    ball_ = lathe([(math.sin(k / 10 * math.pi) * 0.62, -math.cos(k / 10 * math.pi) * 0.62) for k in range(11)], "#5b9cc4", "plain", seed, 24)
    land = noise(ball_.p * 2.6 + 3.1, seed) > 0.12
    ball_.color[land] = linear("#a9b866")
    out.append(ball_.put(rot=(0, 0, 0.4)).put((gx, 1.4, gz)))
    out.append(rope([(gx + math.cos(t) * 0.74, 1.4 + math.sin(t) * 0.74, gz) for t in np.linspace(0, 2 * math.pi, 17)], 0.04, BRASS, seed, 0, "iron", 28, 6))
    # The tower.
    tx, tz, R, H = -4.15, -0.3, 1.95, 7.2
    t = turret(R, H, "#eee7da", seed + 30)
    for a, y in ((0.15, 1.7), (-0.75, 3.3), (0.35, 5.0), (1.2, 3.2)):
        t += [q.put((0, 0, R - 0.02)).put(rot=(0, a, 0)) for q in window(0, y, 0.6, 1.0, seed + 31, True, False)]
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(np.random.default_rng(seed), 0, 2 * math.pi, 0.4))):
        t.append(round_block(R - 0.2, R + 0.28, a, b, H - 0.05, H + 0.22, PALE[len(t) % 5], seed + len(t)))
    dome = R + 0.1
    t.append(lathe([(math.cos(k / 10 * math.pi / 2) * dome, H + 0.2 + math.sin(k / 10 * math.pi / 2) * dome * 0.95) for k in range(11)], "#6fb09c", "iron", seed + 40, 32))
    for i in range(12):
        a = i / 12 * 2 * math.pi
        t.append(rope([(math.sin(a) * math.cos(u) * (dome + 0.02), H + 0.2 + math.sin(u) * dome * 0.955, math.cos(a) * math.cos(u) * (dome + 0.02)) for u in np.linspace(0, math.pi / 2, 7)], 0.045, "#4f8d7c", seed, 0, "iron", 12, 5))
    t.append(lathe([(0.2, 0), (0.12, 0.12), (0.05, 0.5), (0, 0.52)], BRASS, "iron", seed, 9).put((0, H + 0.2 + dome * 0.94, 0)))
    # The slit, and brass in it.
    slit = []
    for s in (-1, 1):
        slit.append(rope([(s * 0.36, H + 0.2 + math.sin(u) * (dome + 0.06) * 0.95, math.cos(u) * (dome + 0.06)) for u in np.linspace(0.12, 1.25, 7)], 0.07, BRASS, seed, 0, "iron", 14, 6))
    u = np.linspace(0.12, 1.25, 9)
    for a, b in zip(u, u[1:]):
        p = lambda s, v: (s * 0.35, H + 0.2 + math.sin(v) * (dome + 0.05) * 0.95, math.cos(v) * (dome + 0.05))
        slit.append(flat([p(-1, a), p(1, a), p(1, b), p(-1, b)], "#2c3350", "plain", 2, 1, 0, seed, (0, 0.6, 1)))
    slit.append(lathe([(0.17, 0.6), (0.17, 2.3), (0.21, 2.3), (0.21, 2.75), (0.26, 2.75), (0.26, 3.05), (0.2, 3.05), (0, 2.98)], BRASS, "iron", seed, 14).put(rot=(0.95, 0, 0)).put((0, H + 0.35, 0)))
    slit.append(lathe([(0.19, 3.04), (0, 3.045)], "#bfe6f5", "glow", seed, 12).put(rot=(0.95, 0, 0)).put((0, H + 0.35, 0)))
    t += [q.put(rot=(0, 0.35, 0)) for q in slit]
    out += [q.put((tx, 0, tz)) for q in t]
    # A compass rose for a sign.
    star = [lathe([(0.3, 0), (0.3, 0.02), (0.24, 0.02)], BRASS, "iron", seed, 18).put(rot=(math.pi / 2, 0, 0))]
    for i in range(8):
        a, l, w = i * math.pi / 4, 0.36 if i % 2 == 0 else 0.2, 0.07
        d, e = np.array([math.sin(a), math.cos(a), 0]), np.array([math.cos(a), -math.sin(a), 0])
        star.append(flat([(0, 0, 0.05), tuple(e * w + d * w + [0, 0, 0.03]), tuple(d * l + [0, 0, 0.03]), tuple(-e * w + d * w + [0, 0, 0.03])], "#fbf1dc" if i else "#e8566a", "plain", facing=(0, 0, 1), wash=0))
    out += sign(2.6, 2.85, Z, "#2f4f8a", star, seed + 60)
    out.append(leaves((-2.0, 0.3, Z + 0.4), 0.36, 60, GREENS, seed + 61, FLOWERS[1:3]))
    return out


def alchemist(seed=15000):
    """A crooked round tower under a violet hat, a low room beside it, a still of copper that steams."""
    X, Z, EAVE, RIDGE = 2.7, 2.5, 3.5, 5.7
    violet = ["#7b66a0", "#8973ad", "#6d5a92", "#9782b6"]
    out = [q.put((1.2, 0, 0)) for q in shell(X, Z, EAVE, RIDGE, violet, "#e9e2d0", seed, gap=(-1.35, 0.0, 1.35))]
    out += hatch(2.05, 1.75, Z + 0.06, seed + 1, lambda x, y, z, i: flask(x, y, z, BREWS[(i * 2 + 1) % 5], seed + i, 0.8 + 0.3 * (i % 2)))
    out += door(0.0, Z, ["#5b8a6a", "#4f7c5d", "#689778"], seed + 2)
    for i in range(5):
        out += flask(1.35 + i * 0.29, 1.115, Z + 0.22 - 0.12 * (i % 2), BREWS[i], seed + i, 1.0 + 0.45 * (i % 2))
    out += [leaves((x, 2.62, Z + 0.5), 0.17, 26, [["#b58ad0", "#9f74c0"], GREENS, ["#e6c75a", "#d4b24a"]][i % 3], seed + 5 + i) for i, x in enumerate((1.3, 1.62, 1.94, 2.26, 2.58))]
    out.append(log((1.05, 2.8, Z + 0.45), (2.85, 2.8, Z + 0.45), 0.045, 0.045, TIMBER[1], seed + 9, rough=0.004))
    for x in (1.1, 2.8):
        out.append(log((x, 2.8, Z - 0.05), (x, 2.8, Z + 0.47), 0.045, 0.045, IRON, seed + 9, "iron", rough=0.002))
    # The tower and its hat.
    R, H = 2.15, 6.1
    t = turret(R, H, "#e9e2d0", seed + 20)
    for a, y, w, c in ((-0.1, 1.55, 0.85, 1), (0.5, 3.75, 0.7, 0), (-0.75, 3.95, 0.7, 1), (1.3, 4.2, 0.6, 1)):
        t += [q.put((0, 0, R - 0.02)).put(rot=(0, a, 0)) for q in window(0, y, w, 1.05, seed + 21, True, False)]
    t += cone(R + 0.62, H - 0.25, H + 5.2, violet, seed + 30, 0.75)
    # A pipe that has been mended often.
    pipe = [(1.2, H + 0.9, 0.9), (1.75, H + 1.15, 1.1), (1.95, H + 1.6, 1.15), (1.85, H + 2.2, 1.15), (2.0, H + 2.9, 1.15)]
    t.append(rope(pipe, 0.17, "#b8734a", seed, 0.012, "iron", 18, 10))
    t.append(lathe([(0.2, 0), (0.22, 0.05), (0.2, 0.1)], BRASS, "iron", seed, 10).put(pipe[2]))
    t.append(lathe([(0.34, 0.3), (0.1, 0.52), (0, 0.54)], "#a5633f", "iron", seed, 10).put(pipe[-1]))
    for a in (0.3, 2.4, 4.4):
        t.append(log((pipe[-1][0] + math.cos(a) * 0.16, pipe[-1][1] - 0.05, pipe[-1][2] + math.sin(a) * 0.16), (pipe[-1][0] + math.cos(a) * 0.26, pipe[-1][1] + 0.34, pipe[-1][2] + math.sin(a) * 0.26), 0.03, 0.03, IRON, seed, "iron", rough=0))
    out += [q.put((-2.65, 0, 0.1)) for q in t]
    # The still, on its little fire.
    c, s_ = "#cf7f4f", (4.55, Z + 0.9)
    st = [round_block(0.42, 0.72, i / 7 * 6.283, (i + 1) / 7 * 6.283, 0, 0.42, BRICK[i % 4], seed + i) for i in range(7)]
    st.append(lathe([(0.4, 0.2), (0, 0.24)], "#ff9a3c", "glow", seed, 12))
    st.append(lathe([(0.42, 0.42), (0.62, 0.62), (0.66, 0.9), (0.5, 1.2), (0.24, 1.36), (0.22, 1.5), (0.34, 1.66), (0.26, 1.85), (0, 1.92)], c, "iron", seed + 40, 18, 0.012))
    st += [lathe([(0.67, 0.86), (0.69, 0.9), (0.67, 0.94)], BRASS, "iron", seed, 18), lathe([(0.24, 1.4), (0.27, 1.44), (0.24, 1.48)], BRASS, "iron", seed, 14)]
    st.append(rope([(0.15, 1.8, 0.05), (0.6, 2.0, 0.2), (1.0, 1.7, 0.4), (1.1, 1.05, 0.5), (1.1, 0.72, 0.5)], 0.06, c, seed, 0.004, "iron", 20, 8))
    st += [q.put((1.1, 0, 0.5)) for q in barrel(0, 0, seed + 41, 0.55, "#6fd06a")] + flask(1.1, 0.56, 0.5, BREWS[2], seed + 42, 1.0)
    out += [q.put((s_[0], 0, s_[1])) for q in st]
    flaskic = [q.put((0, -0.3, 0.03)) for q in flask(0, 0, 0, BREWS[2], seed + 43, 1.75)]
    out += sign(0.95, 2.95, Z + 0.02, "#4b3d73", flaskic, seed + 50)
    for i, x in enumerate((-4.2, -3.5, -1.3)):
        out.append(leaves((x, 0.28, Z + 0.15 - 0.6 * (i == 0)), 0.36, 60, [GREENS, ["#8a78b8", "#6d9a4a"], GREENS][i], seed + 60 + i, FLOWERS[3:]))
    return out


GEMS = ["#e8485f", "#4fb4ee", "#5ed08c", "#f6c648", "#b97cf0"]


def gem(x, y, z, color, s, seed, tip=0.0):
    return lathe([(0, -0.9 * s), (0.62 * s, 0), (0.4 * s, 0.32 * s), (0, 0.33 * s)], color, "glow", seed, 6).put(rot=(0, seed % 3, tip)).put((x, y, z))


def jeweler(seed=16000):
    """Small and rich: pale cut stone, a steep teal roof edged with brass, and a bay of glass full of stones that glitter."""
    X, Z, EAVE, RIDGE = 3.3, 2.5, 3.9, 7.4
    out = shell(X, Z, EAVE, RIDGE, COPPER, "#f4eee4", seed, base=1.25, gap=(-1.65, 0.0, 1.65), gable=(1.1, 2.6, 6.7))
    out += door(-0.25, Z, ["#8c4257", "#7e394c", "#9a4d63"], seed + 1)
    out += hatch(1.95, 1.7, Z + 0.06, seed + 2, boxes(["#7e394c", "#3f5f7a", "#a07046"]))
    # On velvet: rings, stones, a crown.
    out.append(hewn(1.5, 0.42, 0.05, "#6a2f55", seed + 3, "cloth", cut=0.02).put((1.95, 1.14, Z + 0.2)))
    for i in range(6):
        out.append(gem(1.3 + i * 0.15, 1.27, Z + 0.3 - 0.13 * (i % 2), GEMS[i % 5], 0.1, seed + i))
    out.append(lathe([(0.15, 0), (0.16, 0.12), (0.14, 0.12), (0.13, 0)], BRASS, "iron", seed, 14).put((2.45, 1.17, Z + 0.18)))
    for i in range(6):
        a = i / 6 * 6.283
        out.append(lathe([(0.035, 0), (0, 0.13)], BRASS, "iron", seed, 5).put((2.45 + math.cos(a) * 0.145, 1.28, Z + 0.18 + math.sin(a) * 0.145)))
    # The bay: five panes round a shelf, under a hat of its own.
    b = []
    c = [math.pi / 6 * k for k in range(7)]
    pts = [(-math.cos(a) * 0.95, math.sin(a) * 0.85) for a in c]
    b.append(lathe([(0, 0.2), (0.55, 0.3), (1.02, 0.95), (1.05, 1.08), (0, 1.09)], PALE[1], "stone", seed + 10, 24, 0, (1, 0.9)))
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        m = np.array([(x0 + x1) / 2, 0, (z0 + z1) / 2])
        b.append(flat([(x0 * 0.82, 1.1, z0 * 0.72), (x1 * 0.82, 1.1, z1 * 0.72), (x1 * 0.82, 2.35, z1 * 0.72), (x0 * 0.82, 2.35, z0 * 0.72)], "#ffe1a0", "glow", facing=m))
        for y in (1.14, 1.75, 2.36):
            b.append(log((x0, y, z0), (x1, y, z1), 0.07, 0.07, BRASS, seed + 11, "iron", rough=0.002))
    for x, z in pts:
        b.append(log((x, 1.08, z), (x, 2.4, z), 0.08, 0.08, BRASS, seed + 12, "iron", rough=0.002))
    for i in range(5):
        a = math.pi * (i + 0.9) / 5.8
        b += [gem(-math.cos(a) * 0.86, 1.4, math.sin(a) * 0.77, GEMS[i], 0.17, seed + i), gem(-math.cos(a) * 0.86, 2.0, math.sin(a) * 0.77, GEMS[(i + 2) % 5], 0.13, seed + i + 1)]
    b += cone(1.15, 2.42, 3.3, COPPER, seed + 13, 0, 0.26)
    out += [q.put((-2.15, 0, Z)) for q in b]
    out += wall_lamp(0.62, 1.95, Z, seed + 14)
    # Brass along the ridge, and the great stone in a claw above the gable.
    for s in (-1, 1):
        out.append(lathe([(0.12, 0), (0.06, 0.2), (0.05, 0.6), (0.12, 0.7), (0, 0.85)], BRASS, "iron", seed, 9).put((s * (X + 0.35), RIDGE + 0.15, 0)))
    y = RIDGE - 0.05
    top = [lathe([(0.3, 0), (0.18, 0.18), (0.14, 0.5), (0.3, 0.62)], BRASS, "iron", seed, 12).put((0, 0.25, 0)), gem(0, 1.5, 0, "#3f8fb8", 0.72, seed + 15)]
    for i in range(4):
        a = i * math.pi / 2 + 0.6
        top.append(rope([(math.cos(a) * 0.2, 0.83, math.sin(a) * 0.2), (math.cos(a) * 0.5, 1.15, math.sin(a) * 0.5), (math.cos(a) * 0.46, 1.6, math.sin(a) * 0.46)], 0.06, BRASS, seed, 0, "iron", 10, 6))
    out += [q.put((0, y, 0), scale=0.5) for q in top]
    ring = [rope([(math.cos(t) * 0.22, -0.1 + math.sin(t) * 0.22, 0.03) for t in np.linspace(0, 2 * math.pi, 13)], 0.035, BRASS, seed, 0, "iron", 24, 6), gem(0, 0.22, 0.08, GEMS[0], 0.15, seed)]
    out += sign(3.05, 2.95, Z, "#f1e6d2", ring, seed + 20)
    out += planter_at(3.55, Z + 0.75, seed + 30)
    return out


def planter_at(x, z, seed):
    """A clipped bush in a pot."""
    return [lathe([(0.2, 0), (0.3, 0.45), (0.34, 0.5), (0.28, 0.5), (0, 0.42)], "#c98a63", "plain", seed, 13, 0.006).put((x, 0, z)), leaves((x, 0.75, z), 0.4, 110, GREENS, seed + 1, (), 1.0), leaves((x, 1.3, z), 0.27, 70, GREENS, seed + 2, (), 1.0)]


# --- the town behind the square ---------------------------------------------------------



def house(X, Z, EAVE, RIDGE, tiles, plaster, seed, floors=1, lit=(0,)):
    """Nobody goes in and nobody comes near: walls, a few timbers, windows, a roof of broad slates. Seen from all sides."""
    out = []
    r = np.random.default_rng(seed)
    slope = (RIDGE - EAVE) / Z
    over = 0.4
    for s in (-1, 1):
        out.append(flat([(-X, 0, s * Z), (X, 0, s * Z), (X, EAVE, s * Z), (-X, EAVE, s * Z)], plaster, "plaster", 12, 10, 0, seed, (0, 0, s), 0.1))
        out.append(flat([(s * X, 0, -Z), (s * X, 0, Z), (s * X, EAVE, Z), (s * X, EAVE, -Z)], plaster, "plaster", 9, 10, 0, seed, (s, 0, 0), 0.1))
        out.append(flat([(s * X, EAVE, -Z), (s * X, EAVE, Z), (s * X, RIDGE, 0), (s * X, RIDGE, 0)], plaster, "plaster", 2, 2, 0, seed, (s, 0, 0), 0.1))
        out += boxed((2 * X + 0.16, 0.8, 0.12), PALE[s], (0, 0.4, s * Z), "stone")
        out += boxed((0.12, 0.8, 2 * Z + 0.16), PALE[s], (s * X, 0.4, 0), "stone")
        for y in [EAVE - 0.1] + [EAVE * k / floors for k in range(1, floors)]:
            out += boxed((2 * X + 0.2, 0.22, 0.14), pick(r, TIMBER), (0, y, s * Z), "wood")
            out += boxed((0.14, 0.22, 2 * Z + 0.2), pick(r, TIMBER), (s * X, y, 0), "wood")
        for x in (-X, X, -X * 0.36, X * 0.36):
            out += boxed((0.2, EAVE, 0.16), pick(r, TIMBER), (x, EAVE / 2, s * Z), "wood")
        out.append(log((s * (X + 0.02), EAVE, -Z * 0.5), (s * (X + 0.02), EAVE + Z * 0.5 * slope, 0), 0.14, 0.12, TIMBER[0], seed))
        out += boxed((0.14, RIDGE - EAVE, 0.18), TIMBER[1], (s * X, (RIDGE + EAVE) / 2, 0), "wood")
        # The end walls: posts, braces and a window or two of their own.
        for z in (-Z * 0.33, Z * 0.33):
            out += boxed((0.14, EAVE, 0.18), pick(r, TIMBER), (s * X, EAVE / 2, z), "wood")
        for k in range(floors):
            y0, y1 = EAVE * k / floors + 0.1, EAVE * (k + 1) / floors - 0.1
            for q in (-1, 1):
                a, b = (Z * 0.36, Z * 0.94) if (k + seed) % 2 else (Z * 0.94, Z * 0.36)
                out.append(log((s * (X + 0.02), y0, q * a), (s * (X + 0.02), y1, q * b), 0.15, 0.12, pick(r, TIMBER), seed + k + q, rough=0.015))
            y = (y0 + y1) / 2 + 0.1
            glows = (k + seed) % 3 == 0
            out += boxed((0.1, 1.0, 0.76), TIMBER[1], (s * (X + 0.03), y, 0), "wood")
            out += boxed((0.1, 0.8, 0.56), "#ffce7a" if glows else "#5a6788", (s * (X + 0.05), y, 0), "glow" if glows else "plain")
            out += boxed((0.12, 0.8, 0.05), TIMBER[1], (s * (X + 0.06), y, 0), "wood")
            if k > 0 or floors == 1:
                out += boxed((0.3, 0.22, 0.9), PLANK[seed % 4], (s * (X + 0.17), y - 0.6, 0), "wood")
                out += [leaves((s * (X + 0.2), y - 0.42, z), 0.2, 16, GREENS, seed + k, FLOWERS[k % 3 :: 2]) for z in (-0.25, 0.22)]
        for i in range(4 + seed % 3):
            out.append(leaves((s * (X + 0.05), 0.3 + i * 0.55, -Z * 0.8 + 0.18 * (i * 7 % 3)), 0.42, 26, GREENS, seed + i))
        out += roof(-X - over, X + over, (s * (Z + over), EAVE - over * slope), (0, RIDGE + 0.08), tiles, seed + s, 0.12, 0.62, 0.62)
        for q in (-1, 1):
            out.append(log((q * (X + over + 0.02), EAVE - over * slope - 0.05, s * (Z + over)), (q * (X + over + 0.02), RIDGE, 0), 0.18, 0.1, TIMBER[2], seed + s + q))
        n = 0
        for k in range(floors):
            y = EAVE * (k + 0.42) / floors + 0.1
            for x in (-X * 0.68, 0, X * 0.68):
                glows = n in lit
                n += 1
                if k == 0 and x == 0:
                    out += boxed((1.0, 2.1, 0.1), PLANK[seed % 4], (0, 1.05, s * (Z + 0.04)), "wood")
                    continue
                out += boxed((0.72, 0.92, 0.1), TIMBER[1], (x, y + 0.4, s * (Z + 0.02)), "wood")
                out += boxed((0.52, 0.72, 0.1), "#ffce7a" if glows else "#5a6788", (x, y + 0.4, s * (Z + 0.04)), "glow" if glows else "plain")
                for q in (-1, 1):
                    out += boxed((0.3, 0.86, 0.07), ["#5b86a0", "#7d9a6b", "#a8604c"][seed % 3], (x + q * 0.52, y + 0.4, s * (Z + 0.05)), "wood")
    out += ridge_caps(-X - over, X + over, RIDGE + 0.1, 0, tiles[:3], seed, 0.12)
    out += boxed((0.8, 2.6, 0.8), ["#b08476", "#a37a6c", "#b98f80", "#a88172"][seed % 4], (X * 0.5, RIDGE - 0.1, -Z * 0.3), "stone") + boxed((1.0, 0.2, 1.0), PALE[0], (X * 0.5, RIDGE + 1.2, -Z * 0.3), "stone")
    return out


def merlon(at, wide, high, deep, seed, turned=0.0):
    """One tooth of a battlement: two stones and a slab that sheds the rain."""
    r = np.random.default_rng(seed)
    cut_ = wide * r.uniform(0.4, 0.6)
    out = [
        hewn(cut_ - 0.02, deep, high, pick(r, PALE), seed, cut=0.05, rough=0.015).put(((cut_ - wide) / 2, high / 2, 0)),
        hewn(wide - cut_ - 0.02, deep, high * r.uniform(0.94, 1.0), pick(r, PALE), seed + 1, cut=0.05, rough=0.015).put((cut_ / 2, high / 2, 0)),
        hewn(wide + 0.16, deep + 0.18, 0.17, PALE[3], seed + 2, cut=0.05, rough=0.012).put((0, high + 0.08, 0), (r.normal() * 0.015, 0, r.normal() * 0.02)),
    ]
    return [q.put(at, (0, turned, 0)) for q in out]


def tower(seed=5000):
    """Of the town's wall: round, of hewn blocks, its battlements on brackets, a roof of slates over them."""
    r = np.random.default_rng(seed)
    turn = 2 * math.pi
    out = [lathe([(2.45, 0), (2.25, 1), (2.15, 8.6), (2.6, 9.1), (2.6, 10.2), (0, 10.2)], "#8d7f7a", "stone", seed, 20)]
    ys = cuts(r, 0, 8.5, 0.86)
    for i, (y0, y1) in enumerate(zip(ys, ys[1:])):
        rad = 2.62 - 0.2 * min(1, y0) - 0.012 * y0
        off = r.uniform(0, turn)
        ring = cuts(r, 0, turn, 1.35 / rad)
        for a, b in zip(ring, ring[1:]):
            out.append(round_block(rad - 0.4, rad + r.uniform(-0.02, 0.03), a + off, b + off, y0, y1, pick(r, PALE), seed + len(out), rough=0.02, n=2))
    # Brackets carry what stands out over them.
    for i in range(16):
        a = (i + 0.5) / 16 * turn
        out.append(hewn(0.34, 0.62, 0.62, PALE[i % 5], seed + 400 + i, cut=0.08, rough=0.012).put((math.sin(a) * 2.5, 8.75, math.cos(a) * 2.5), (0, a, 0)))
    for y0, y1, rad in ((9.05, 9.35, 2.98), (9.35, 10.2, 2.88)):
        ring = cuts(r, 0, turn, 0.45)
        out += [round_block(rad - 0.45, rad, a, b, y0, y1, PALE[3] if y0 < 9.2 else pick(r, PALE), seed + 500 + int(a * 40) + int(y0 * 7), rough=0.015, n=2) for a, b in zip(ring, ring[1:])]
    for i in range(9):
        a = (i + 0.5) / 9 * turn
        out += merlon((math.sin(a) * 2.62, 10.2, math.cos(a) * 2.62), 1.0, 0.62, 0.42, seed + 600 + 5 * i, a)
    # Slits, some of them lit, each in a frame of its own stones.
    for i in range(6):
        a = i / 6 * turn + 0.3
        at_ = lambda q: q.put((0, 0, 2.5)).put(rot=(0, a, 0))
        out += [at_(q) for q in boxed((0.4, 1.2, 0.1), "#ffce7a" if i % 3 == 0 else "#3a3548", (0, 6.2, 0.06), "glow" if i % 3 == 0 else "plain")]
        out += [at_(hewn(0.24, 0.28, 1.35, PALE[3], seed + 700 + i * 4 + s, cut=0.05).put((s * 0.34, 6.2, 0.02))) for s in (-1, 1)]
        out += [at_(hewn(1.05, 0.36, 0.26, PALE[3], seed + 740 + i * 4 + int(y), cut=0.05).put((0, y, 0.03))) for y in (5.44, 6.98)]
    # Posts carry the roof; under it lies the dark.
    out.append(lathe([(2.0, 10.2), (2.0, 11.7)], "#3a3040", "plain", seed, 16))
    out += cone(3.35, 11.35, 16.6, SLATE, seed + 800, 0.12, row=0.52)
    # Ivy climbs it on one side.
    for i, (a, y, s) in enumerate(((0.75, 0.5, 0.55), (0.62, 1.3, 0.5), (0.8, 2.1, 0.45), (0.68, 2.9, 0.36), (0.78, 3.6, 0.26))):
        out.append(leaves((math.sin(a) * 2.6, y, math.cos(a) * 2.6), s, int(60 * s), GREENS, seed + 900 + i))
    return out


def rampart(seed=5200):
    """A stretch of the town's wall, 8 long."""
    out = courses(-4, 4, 0, 5.85, 0.6, PALE, seed, 1.5, 0.85, slope=None, rough=0.03)
    out += [q.put((0, 0, 1.0)) for q in boxed((8, 6.0, 1.0), PALE[1], (0, 3.0, -2.0), "stone")]
    return out + wall_top(-4, 4, 6.0, seed + 100)


def wall_top(x0, x1, y, seed, teeth=2.0):
    """What a wall of the town ends in: a band that stands out, the walk behind it, and battlements."""
    r = np.random.default_rng(seed)
    out = []
    for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, x0, x1, 1.3)))):
        out.append(hewn(b - a - 0.015, 0.86, 0.3, PALE[3 if i % 3 else 2], seed + i, cut=0.06, rough=0.015).put(((a + b) / 2, y, -0.2)))
    for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, x0, x1, 1.0)))):
        out.append(hewn(b - a - 0.02, 1.25, 0.2, pick(r, PALE), seed + 30 + i, cut=0.04, rough=0.012).put(((a + b) / 2, y - 0.02, -1.2)))
    many = max(1, round((x1 - x0) / teeth))
    for i in range(many):
        out += merlon((x0 + (i + 0.5) * (x1 - x0) / many, y + 0.13, -0.08), 1.12, 0.62, 0.5, seed + 60 + 5 * i)
    return out


# --- the market and the square ------------------------------------------------------------


def ball(x, y, z, rad, color, seed, matter="plain", squash=0.9):
    return lathe([(0, -rad * squash), (rad * 0.7, -rad * 0.68 * squash), (rad, 0), (rad * 0.72, rad * 0.66 * squash), (0, rad * 0.86 * squash)], color, matter, seed, 8, rad * 0.05).put((x, y, z))


def tray(x, y, z, w, d, seed, tilt=0.32):
    """A shallow box of thin boards, tipped towards who buys."""
    out = [hewn(w, d, 0.04, PLANK[seed % 4], seed, "wood", rough=0.004, cut=0.008)]
    for s in (-1, 1):
        out.append(hewn(w, 0.035, 0.17, PLANK[(seed + 1) % 4], seed + s, "wood", rough=0.004, cut=0.008).put((0, 0.07, s * d / 2)))
        out.append(hewn(0.035, d, 0.17, PLANK[(seed + 2) % 4], seed + s, "wood", rough=0.004, cut=0.008).put((s * w / 2, 0.07, 0)))
    return [q.put(rot=(tilt, 0, 0)).put((x, y, z)) for q in out]


def filled(x, y, z, w, d, rad, colors, seed, tilt=0.32):
    r = np.random.default_rng(seed)
    got = tray(0, 0, 0, w, d, seed, 0)
    nx, nz = max(1, int(w / rad / 2)), max(1, int(d / rad / 2))
    for i in range(nx):
        for j in range(nz):
            got.append(ball((i + 0.5) / nx * (w - 0.06) - w / 2 + 0.03, 0.06 + rad * 0.8 + r.uniform(0, 0.03), (j + 0.5) / nz * (d - 0.06) - d / 2 + 0.03, rad * r.uniform(0.9, 1.08), pick(r, colors), seed + i * 9 + j))
    return [q.put(rot=(tilt, 0, 0)).put((x, y, z)) for q in got]


def barrel(x, z, seed, s=1.0, top="#7a5238"):
    n, out = 12, []
    for i in range(n):
        a = i / n * 2 * math.pi
        q = hewn(0.215 * s, 0.06, 1.05 * s, PLANK[(i * 3 + seed) % 4], seed + i, "wood", n=5, rough=0.006, cut=0.01)
        q.p[:, 2] += 0.33 * s + 0.09 * s * (1 - (q.p[:, 1] / (0.525 * s)) ** 2)
        out.append(q.put((0, 0.53 * s, 0)).put(rot=(0, a, 0)))
    for y, rad in ((0.14, 0.385), (0.34, 0.43), (0.72, 0.43), (0.92, 0.385)):
        out.append(rope([(math.cos(t) * rad * s, y * s, math.sin(t) * rad * s) for t in np.linspace(0, 2 * math.pi, 13)], 0.024, IRON, seed, 0, "iron", 24, 5))
    out.append(lathe([(0.34 * s, 0), (0, 0.004)], top, "wood", seed, 12).put((0, 0.98 * s, 0)))
    return [q.put((x, 0, z)) for q in out]


def box_(x, y, z, s, seed, turn_=0.0):
    """A crate: boards in a frame, a cross on its front."""
    h, out = s / 2, []
    # Sides of boards, each with points enough that the shade in the corners stays there.
    w = s * 0.225
    for k in range(4):
        up = s * 0.05 + w * (k + 0.5)
        for i in range(4):
            out.append(flat([(-h * 0.9, up - w * 0.46, h * 0.9), (h * 0.9, up - w * 0.46, h * 0.9), (h * 0.9, up + w * 0.46, h * 0.9), (-h * 0.9, up + w * 0.46, h * 0.9)], PLANK[(k + i + seed) % 4], "wood", 6, 2, 0, seed + k, (0, 0, 1)).put(rot=(0, i * math.pi / 2, 0)))
        back = up - h
        out.append(flat([(-h * 0.9, s * 0.95, back - w * 0.46), (h * 0.9, s * 0.95, back - w * 0.46), (h * 0.9, s * 0.95, back + w * 0.46), (-h * 0.9, s * 0.95, back + w * 0.46)], PLANK[(k + seed) % 4], "wood", 6, 2, 0, seed + k, (0, 1, 0)))
    for a in (-1, 1):
        for b in (-1, 1):
            out.append(log((a * h * 0.92, 0, b * h * 0.92), (a * h * 0.92, s, b * h * 0.92), s * 0.14, s * 0.14, PLANK[(a + b) % 4], seed + a, rough=0.008))
            for up in (0.07, 0.93):
                out.append(log((-h, up * s, a * h * 0.93), (h, up * s, a * h * 0.93), s * 0.13, s * 0.13, PLANK[(a + 2) % 4], seed + b, rough=0.008))
                out.append(log((a * h * 0.93, up * s, -h), (a * h * 0.93, up * s, h), s * 0.13, s * 0.13, PLANK[(b + 2) % 4], seed + b, rough=0.008))
        out.append(log((-h * 0.8, 0.12 * s, a * h * 0.94), (h * 0.8, 0.88 * s, a * h * 0.94), s * 0.1, s * 0.06, PLANK[2], seed + 5, rough=0.006))
        out.append(log((a * h * 0.94, 0.12 * s, -h * 0.8), (a * h * 0.94, 0.88 * s, h * 0.8), s * 0.1, s * 0.06, PLANK[2], seed + 6, rough=0.006))
    return [q.put((x, y, z), (0, turn_, 0)) for q in out]


def sack(x, z, seed, s=1.0, color="#cfb58a"):
    out = [lathe([(0.0, 0), (0.3 * s, 0.02), (0.36 * s, 0.2 * s), (0.31 * s, 0.46 * s), (0.12 * s, 0.6 * s), (0.17 * s, 0.7 * s), (0, 0.66 * s)], color, "cloth", seed, 11, 0.045 * s, (1, 0.85)),
           rope([(math.cos(t) * 0.13 * s, 0.6 * s, math.sin(t) * 0.11 * s) for t in np.linspace(0, 2 * math.pi, 9)], 0.02 * s, "#8a6a44", seed, 0, "wood", 12, 5)]
    return [q.put((x, 0, z), (0, seed % 6, 0)) for q in out]


def stall(colors, goods, seed, W=1.75, D=1.05):
    """Four posts, a striped cloth hung over them, a table. `goods(y)` puts what is sold on the table at that height."""
    r = np.random.default_rng(seed)
    out = []
    for s in (-1, 1):
        out.append(log((s * W, 0, D), (s * W + r.normal() * 0.03, 2.45, D), 0.12, 0.12, TIMBER[s], seed + s, rough=0.015, n=4))
        out.append(log((s * W, 0, -D), (s * W + r.normal() * 0.03, 3.15, -D), 0.12, 0.12, TIMBER[s], seed + 3 + s, rough=0.015, n=4))
        out.append(log((s * W, 2.42, D + 0.1), (s * W, 3.12, -D - 0.1), 0.09, 0.1, TIMBER[2], seed + 6 + s, rough=0.01))
        out.append(log((s * W, 1.85, D), (s * (W - 0.5), 2.4, D), 0.08, 0.08, TIMBER[1], seed + 8 + s, rough=0.01))
    for z, y in ((D, 2.42), (-D, 3.12)):
        out.append(log((-W - 0.15, y, z), (W + 0.15, y, z), 0.1, 0.1, TIMBER[0], seed + 12, rough=0.012, n=4))
    n, half = 10, W + 0.3
    for i in range(n):
        x0, x1 = -half + 2 * half * i / n, -half + 2 * half * (i + 1) / n
        def at(u, v, x0=x0, x1=x1):
            x = x0 + (x1 - x0) * u
            if v < 0.85:
                k = v / 0.85
                return x, 3.4 - 0.8 * k - 0.07 * math.sin(k * math.pi) * (0.6 + 0.4 * abs(math.sin(x * 1.8))), -D - 0.25 + (2 * D + 0.6) * k
            return x, 2.6 - (v - 0.85) * 2.2 * (0.5 + 0.5 * math.sin(u * math.pi)), D + 0.35 + 0.05 * (v - 0.85)
        out += sheet(at, colors[i % len(colors)], 4, 12)
    # The table, boarded in front.
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, D - 0.95, D + 0.12, 0.34))):
        out.append(hewn(2 * W - 0.16, b - a - 0.012, 0.07, pick(r, PLANK), seed + 20 + int(a * 50), "wood", rough=0.008, cut=0.015).put((0, 0.93, (a + b) / 2)))
    out += [q.put((0, 0, D - 0.02)) for q in boards(-W + 0.12, W - 0.12, 0.05, 0.88, PLANK, seed + 30, 0.045, 0.3)]
    # For the evening: one on a post, one over the table.
    out += lantern((W - 0.02, 1.62, D + 0.24), seed + 60, 0.9) + lantern((-0.15, 1.72, D - 0.35), seed + 61, 0.8)
    out.append(hewn(0.02, 0.02, 0.55, IRON, seed, "iron", rough=0).put((-0.15, 2.5, D - 0.35)))
    return out + goods(0.97, D)


APPLE, CABBAGE, PUMPKIN = ["#d84a3a", "#e2653f", "#c93d3c"], ["#8fbf5a", "#a4cc6c", "#7daf4e"], ["#ee9440", "#e38233"]


def greens(seed=11000):
    def goods(y, D):
        out = filled(-1.25, y + 0.16, D - 0.35, 0.72, 0.78, 0.105, APPLE, seed) + filled(-0.45, y + 0.16, D - 0.35, 0.72, 0.78, 0.15, CABBAGE, seed + 1)
        out += filled(0.35, y + 0.16, D - 0.35, 0.72, 0.78, 0.09, ["#f0c14c", "#f4d06a"], seed + 2) + filled(1.17, y + 0.16, D - 0.35, 0.76, 0.78, 0.18, PUMPKIN, seed + 3)
        out += box_(-1.2, 0, D + 0.65, 0.62, seed + 5, 0.2) + filled(-0.35, 0.3, D + 0.6, 0.75, 0.55, 0.13, CABBAGE, seed + 6, 0.45)
        for i, (x, z, s) in enumerate(((0.75, 0.6, 0.3), (1.3, 0.72, 0.24), (1.02, 1.0, 0.2))):
            out.append(ball(x, s * 0.8, D + z, s, PUMPKIN[i % 2], seed + 8 + i))
            out.append(hewn(0.05, 0.05, 0.12, "#6d8a4a", seed, "wood", rough=0.003).put((x, s * 1.55, D + z), (0.3, 0, 0.2)))
        # Strings of onions and herbs hang in front.
        for i, x in enumerate((-1.45, 1.42)):
            out += [ball(x + 0.05 * (k % 2), 2.12 - 0.13 * k, D + 0.16, 0.075, ["#e9c98c", "#c9728a"][i], seed + 20 + k) for k in range(5)]
        return out + [leaves((x, 2.2, D + 0.12), 0.14, 26, GREENS, seed + 30 + i) for i, x in enumerate((-0.7, -0.4, 0.75))]
    return stall(["#4f9d6b", "#fbf1dc"], goods, seed)


def supplies(seed=11200):
    def goods(y, D):
        out = []
        for k in range(3):
            out += [rope([(-1.3 + math.cos(t) * (0.24 - 0.02 * k), y + 0.05 + k * 0.07, D - 0.35 + math.sin(t) * (0.24 - 0.02 * k)) for t in np.linspace(0, 2 * math.pi, 13)], 0.045, "#d4b47c", seed + k, 0.004, "wood", 24, 6)]
        out += lantern((-0.62, y, D - 0.5), seed + 4, 0.9) + lantern((-0.3, y, D - 0.2), seed + 5, 0.75)
        for i in range(7):
            x = 0.2 + (i % 4) * 0.1 + (0.05 if i > 3 else 0)
            out.append(log((x, y + 0.05 + 0.09 * (i > 3), D - 0.7), (x, y + 0.05 + 0.09 * (i > 3), D + 0.0), 0.06, 0.06, PLANK[i % 4], seed + 10 + i, rough=0.004))
            out.append(lathe([(0, 0), (0.055, 0.01), (0.06, 0.16), (0, 0.18)], "#4a3a34", "cloth", seed, 7).put(rot=(math.pi / 2, 0, 0)).put((x, y + 0.05 + 0.09 * (i > 3), D - 0.02)))
        out += box_(1.15, y, D - 0.4, 0.5, seed + 20, 0.25)
        out += barrel(-1.35, D + 0.75, seed + 30, 0.85) + sack(1.1, D + 0.7, seed + 41) + sack(0.45, D + 0.62, seed + 42, 0.85, "#d9c199")
        # Pots and a bedroll hang under the cloth.
        for i, x in enumerate((-1.1, -0.65)):
            out.append(lathe([(0, 0), (0.13, 0.02), (0.17, 0.14), (0.16, 0.26), (0.14, 0.26), (0, 0.2)], ["#b8683c", IRON][i], "iron", seed + 50, 11).put((x, 1.85, D + 0.12)))
            out.append(hewn(0.018, 0.018, 0.3, IRON, seed, "iron", rough=0).put((x, 2.25, D + 0.12)))
        out.append(lathe([(0, 0), (0.15, 0), (0.15, 0.75), (0, 0.75)], "#7d8fb0", "cloth", seed + 52, 11).put(rot=(0, 0, math.pi / 2)).put((1.35, 2.12, D + 0.14)))
        return out + [hewn(0.05, 0.33, 0.33, "#8a4f2c", seed + 53, "leather", cut=0.05).put((x, 2.12, D + 0.14)) for x in (0.78, 1.17)]
    return stall(["#c98a3c", "#fbf1dc"], goods, seed)


def flask(x, y, z, color, seed, s=1.0):
    return [lathe([(0, 0), (0.09 * s, 0.01), (0.115 * s, 0.09 * s), (0.09 * s, 0.17 * s), (0.035 * s, 0.22 * s), (0.035 * s, 0.31 * s), (0.05 * s, 0.32 * s)], color, "glow", seed, 9).put((x, y, z)),
            lathe([(0.034 * s, 0.3 * s), (0.04 * s, 0.38 * s), (0, 0.385 * s)], PLANK[0], "wood", seed, 7).put((x, y, z))]


BREWS = ["#e8566a", "#58b7e6", "#7fd06a", "#c58be8", "#f3b84a"]


def potions(seed=11400):
    def goods(y, D):
        out = []
        for k, (h, z) in enumerate(((0.0, D - 0.12), (0.2, D - 0.42), (0.4, D - 0.72))):
            if h:
                out.append(hewn(2.5, 0.28, h, PLANK[k], seed + k, "wood", rough=0.006, cut=0.02).put((-0.15, y + h / 2, z)))
            for i in range(7 - k % 2):
                out += flask(-1.3 + i * 0.36 + 0.18 * (k % 2), y + h, z, BREWS[(i + k * 2) % 5], seed + i, 0.9 + 0.35 * ((i * 3 + k) % 3 == 0))
        out.append(lathe([(0, 0), (0.16, 0.02), (0.22, 0.12), (0.19, 0.13), (0, 0.08)], "#d8d2c8", "stone", seed, 12).put((1.35, y, D - 0.3)))
        out.append(log((1.35, y + 0.08, D - 0.3), (1.5, y + 0.36, D - 0.36), 0.05, 0.05, "#c9c2b8", seed + 9, "stone", rough=0.003))
        out += [leaves((x, 2.16, D + 0.12), 0.17, 30, [["#b58ad0", "#9f74c0"], GREENS, ["#e6c75a", "#d4b24a"]][i % 3], seed + 20 + i) for i, x in enumerate((-1.3, -0.95, -0.6, 0.7, 1.05, 1.4))]
        out += barrel(1.25, D + 0.65, seed + 30, 0.75, "#58806a") + filled(-1.0, 0.3, D + 0.55, 0.8, 0.5, 0.07, ["#d86a5a", "#e9d9b8"], seed + 40, 0.45)
        return out
    return stall(["#7a6bb8", "#fbf1dc"], goods, seed)


def cloth(seed=11600):
    def goods(y, D):
        out = []
        for i in range(11):
            row, k = divmod(i, 6) if i < 6 else (1, i - 6)
            out.append(lathe([(0, 0), (0.125, 0), (0.125, 0.75), (0, 0.75)], DYES[(i * 5 + row) % 6], "cloth", seed + i, 11).put(rot=(math.pi / 2, 0, 0)).put((-1.3 + k * 0.265 + 0.13 * row, y + 0.125 + 0.21 * row, D - 0.8)))
        out += sheet(lambda u, v: (0.5 + 0.62 * u, y + 0.03 - max(0, v - 0.45) * 1.15, D - 0.62 + min(v, 0.45) * 1.75 + 0.02 * math.sin(u * 9)), "#7a5bab", 6, 9)
        out += sheet(lambda u, v: (1.1 + 0.5 * u, y + 0.05 - max(0, v - 0.45) * 0.9, D - 0.62 + min(v, 0.45) * 1.8 + 0.02 * math.sin(u * 8 + 1)), "#e8b23e", 6, 9)
        for i, x in enumerate((-1.35, -0.95, 1.3)):
            out += sheet(lambda u, v, x=x, i=i: (x - 0.17 + 0.34 * u, 2.4 - 0.72 * v, D + 0.12 + 0.035 * math.sin(u * 7 + i + v * 2)), DYES[(i * 2) % 6], 6, 7)
        out += filled(-1.0, 0.3, D + 0.55, 0.8, 0.5, 0.085, DYES, seed + 40, 0.45) + box_(1.1, 0, D + 0.62, 0.6, seed + 50, -0.2)
        return out
    return stall(["#3f87b5", "#fbf1dc"], goods, seed)


def bank(seed=11800):
    """Trade goods are weighed and paid for here: a heavier table, a chest, scales, and a guild's colours."""
    def goods(y, D):
        gold = ["#f0c24e", "#e6b23c", "#f7d36c"]
        out = [lathe([(0.17, 0), (0.17, 0.04), (0.03, 0.07), (0.025, 0.62), (0.05, 0.66), (0, 0.7)], BRASS, "iron", seed, 11).put((-0.55, y, D - 0.4)), log((-0.92, y + 0.6, D - 0.4), (-0.18, y + 0.54, D - 0.4), 0.035, 0.035, BRASS, seed + 1, "iron", rough=0.001)]
        for s, h in ((-1, 0.6), (1, 0.54)):
            x = -0.55 + s * 0.36
            out.append(lathe([(0, 0), (0.12, 0.025), (0.14, 0.05), (0, 0.03)], BRASS, "iron", seed, 11).put((x, y + h - 0.36, D - 0.4)))
            out += [log((x + q * 0.12, y + h - 0.32, D - 0.4), (x, y + h, D - 0.4), 0.01, 0.01, BRASS, seed + 2, "iron", rough=0) for q in (-1, 1)]
        for i in range(9):
            out.append(lathe([(0.065, 0), (0.065, 0.035 + 0.035 * (i * 7 % 4)), (0, 0.036 + 0.035 * (i * 7 % 4))], gold[i % 3], "iron", seed + i, 9).put((0.05 + (i % 3) * 0.16, y, D - 0.15 - (i // 3) * 0.16)))
        # A ledger, open, and a pen.
        for s in (-1, 1):
            out.append(hewn(0.3, 0.42, 0.045, "#f6ecd4", seed + 20 + s, "plain", rough=0.003, cut=0.01).put((-1.3 + s * 0.155, y + 0.04, D - 0.25), (0, 0, s * 0.08)))
        out.append(log((-1.12, y + 0.08, D - 0.3), (-0.96, y + 0.36, D - 0.42), 0.02, 0.05, "#f8f4ea", seed + 22, "plain", rough=0.001))
        # The chest, open.
        c = [hewn(0.8, 0.52, 0.4, "#8a4a3a", seed + 30, "wood", cut=0.02).put((0, 0.2, 0)), log((-0.4, 0.62, -0.3), (0.4, 0.62, -0.3), 0.12, 0.46, "#8a4a3a", seed + 31, cut=0.02)]
        for x in (-0.3, 0, 0.3):
            c += boxed((0.07, 0.42, 0.55), BRASS, (x, 0.2, 0), "iron")
        rr = np.random.default_rng(seed)
        c += [lathe([(0.06, 0), (0.06, 0.02), (0, 0.021)], pick(rr, gold), "iron", seed, 8).put((rr.uniform(-0.32, 0.32), 0.4 + rr.uniform(0, 0.05), rr.uniform(-0.2, 0.2)), (rr.uniform(-0.4, 0.4), 0, rr.uniform(-0.4, 0.4))) for _ in range(26)]
        out += [q.put((1.1, y, D - 0.42), (0, -0.2, 0)) for q in c]
        # Ingots, hides and bones: what comes up out of the dungeon.
        for i, (x, h) in enumerate(((-1.35, 0), (-1.05, 0), (-1.2, 0.17))):
            out.append(hewn(0.26, 0.55, 0.16, [STEEL, "#c98052", BRASS][i], seed + 40 + i, "iron", cut=0.035, rough=0.004).put((x, 0.08 + h, D + 0.62)))
        out += box_(1.15, 0, D + 0.65, 0.65, seed + 50, 0.15) + sack(0.4, D + 0.6, seed + 51, 0.9)
        # The guild's mark over the front: a coin on blue.
        out += sheet(lambda u, v: (-0.36 + 0.72 * u, 2.42 - (0.72 + 0.2 * (1 - abs(2 * u - 1))) * v, D + 0.44 + 0.02 * math.sin(u * 6)), "#2f4f8a", 8, 6)
        out.append(lathe([(0.19, 0), (0.19, 0.03), (0.13, 0.035), (0.13, 0.02), (0, 0.025)], BRASS, "iron", seed, 16).put(rot=(math.pi / 2, 0, 0)).put((0, 2.06, D + 0.48)))
        return out
    return stall(["#2f4f8a", "#e8c566"], goods, seed)


def well(seed=12000):
    r = np.random.default_rng(seed)
    out = []
    for row in range(3):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, row * 0.2, row * 0.2 + 2 * math.pi, 0.5))):
            out.append(round_block(0.82, 1.16, a, b, 0.3 * row, 0.3 * (row + 1), pick(r, PALE), seed + len(out)))
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, 0, 2 * math.pi, 0.75))):
        out.append(round_block(0.76, 1.26, a, b, 0.9, 1.05, pick(r, PALE), seed + len(out)))
    out.append(lathe([(0.85, 0.45), (0, 0.451)], "#4f8fae", "plain", seed, 16))
    for s in (-1, 1):
        out.append(log((s * 1.02, 1.0, 0), (s * 1.02, 2.75, 0), 0.17, 0.17, TIMBER[s], seed + s, rough=0.02, n=4))
        out.append(log((s * 1.02, 2.2, 0), (s * 1.02, 2.65, 0.5), 0.1, 0.1, TIMBER[1], seed + 3 + s))
    out.append(lathe([(0, 0), (0.1, 0), (0.1, 1.9), (0, 1.9)], TIMBER[0], "wood", seed, 9).put(rot=(0, 0, math.pi / 2)).put((0.95, 2.05, 0)))
    out += [rope([(math.cos(t) * 0.12 + 0, 2.05 + math.sin(t) * 0.12, 0) for t in np.linspace(0, 6.28, 9)], 0.03, "#d4b47c", seed + k, 0, "wood", 12, 5).put(rot=(0, math.pi / 2, 0)).put((-0.15 + k * 0.06, 0, 0)) for k in range(5)]
    out.append(rope([(0.02, 2.0, 0.12), (0.02, 1.7, 0.13), (0.02, 1.42, 0.12)], 0.022, "#d4b47c", seed, 0, "wood", 6, 5))
    out.append(lathe([(0.15, 0), (0.2, 0.32), (0.17, 0.32), (0, 0.25)], PLANK[1], "wood", seed, 10).put((0.02, 1.08, 0.12)))
    out.append(log((1.1, 2.05, 0), (1.32, 2.05, 0), 0.05, 0.05, IRON, seed, "iron", rough=0))
    out.append(log((1.3, 2.07, 0), (1.3, 1.75, 0.1), 0.05, 0.05, IRON, seed, "iron", rough=0))
    for s in (-1, 1):
        out += roof(-1.45, 1.45, (s * 0.95, 2.55), (0, 3.35), RED, seed + 20 + s, 0.05, 0.3, 0.3)
    out += ridge_caps(-1.4, 1.4, 3.35, 0, RED[:3], seed + 23, 0.05)
    out.append(lathe([(0.15, 0), (0.2, 0.32), (0.17, 0.32), (0, 0.25)], PLANK[2], "wood", seed + 1, 10).put((1.45, 0, 0.75)))
    return out


def cart(seed=12100):
    """Two wheels, two shafts on the ground, hay and a barrel on it."""
    out = [q.put(rot=(-math.pi / 2, 0, 0)).put((0, 0.95, 0)) for q in boards(-0.75, 0.75, -1.2, 1.2, PLANK, seed, 0.07, 0.3)]
    for s in (-1, 1):
        for k in range(2):
            out.append(log((s * 0.8, 1.14 + 0.22 * k, -1.2), (s * 0.8, 1.14 + 0.22 * k, 1.2), 0.05, 0.18, PLANK[k + 1], seed + s + k, rough=0.01))
        for z in (-1.1, 0, 1.1):
            out.append(log((s * 0.74, 0.9, z), (s * 0.74, 1.5, z), 0.08, 0.08, TIMBER[1], seed + 5, rough=0.008))
        out.append(log((s * 0.6, 0.86, 1.1), (s * 0.52, 0.12, 3.0), 0.1, 0.1, TIMBER[0], seed + 7 + s, rough=0.02, n=4))
        wheel = []
        for i in range(10):
            q = round_block(0.62, 0.76, i / 10 * 6.2832, (i + 1) / 10 * 6.2832, -0.06, 0.06, TIMBER[i % 3], seed + i, "wood", 0.004, 0.004)
            wheel.append(q)
        wheel += [log((0, 0, 0), (math.cos(i * 0.7854) * 0.66, 0, math.sin(i * 0.7854) * 0.66), 0.07, 0.07, PLANK[i % 4], seed + i, rough=0.004) for i in range(8)]
        wheel.append(lathe([(0, -0.13), (0.13, -0.13), (0.13, 0.13), (0.06, 0.17), (0, 0.17)], TIMBER[1], "wood", seed, 10))
        out += [q.put(rot=(0, 0, -s * math.pi / 2)).put((s * 0.98, 0.76, 0)) for q in wheel]
    out.append(log((-1.0, 0.76, 0), (1.0, 0.76, 0), 0.1, 0.1, TIMBER[2], seed + 9))
    hay = leaves((0, 1.25, -0.35), 0.72, 260, ["#e6c869", "#d8b554", "#f0d98a"], seed + 20, (), 0.7, (1.7, 0.22))
    out.append(hay)
    return out + [q.put((0.0, 1.0, 0.72)) for q in barrel(0.25, 0, seed + 30, 0.72)] + [q.put((0, 1.0, 0)) for q in sack(-0.4, 0.75, seed + 31, 0.85)]


def stack(seed=12200):
    """What has just been delivered."""
    return box_(0, 0, 0, 0.95, seed, 0.12) + box_(1.02, 0, 0.12, 0.8, seed + 1, -0.2) + box_(0.4, 0.95, 0.0, 0.7, seed + 2, 0.4) + barrel(-0.98, 0.15, seed + 3) + barrel(-0.55, 0.95, seed + 4, 0.85) + sack(0.45, 0.95, seed + 5) + sack(1.15, 0.9, seed + 6, 0.85, "#d9c199")


def bench(seed=12300):
    out = [log((-1.1, 0.52, z), (1.1, 0.52, z), 0.2, 0.08, PLANK[k], seed + k, rough=0.012, n=4, turn_=0).put((0, 0, 0)) for k, z in enumerate((-0.12, 0.12))]
    out = [hewn(0.22, 0.09, 2.2, PLANK[k], seed + k, "wood", rough=0.01, n=4, cut=0.02).put(rot=(0, 0, math.pi / 2)).put(rot=(math.pi / 2, 0, 0)).put((0, 0.52, z)) for k, z in enumerate((-0.12, 0.12))]
    for x in (-0.8, 0.8):
        out.append(hewn(0.22, 0.42, 0.48, PALE[int(x > 0)], seed + 5, cut=0.04, rough=0.015).put((x, 0.24, 0)))
    return out


def planter(seed=12400):
    out = [hewn(1.7, 0.75, 0.55, PALE[1], seed, cut=0.06, rough=0.02, n=3).put((0, 0.28, 0)), hewn(1.84, 0.88, 0.12, PALE[3], seed + 1, cut=0.03).put((0, 0.58, 0))]
    return out + [leaves((x, 0.78, z), 0.36, 90, GREENS, seed + i, FLOWERS[i % 2 :: 2]) for i, (x, z) in enumerate(((-0.55, 0.05), (0.02, -0.05), (0.56, 0.06)))]


def crown(lobes, colors, seed, blades=330, long=0.56, hang=-0.6, fine=(6, 11)):
    """What a tree carries: a few masses of leaves that take light and shade as one, its outline broken by drawn leaves.
    `lobes`: (x, y, z, size) each. `hang`: whether the leaves point down or, above 0, up. `fine`: rows and columns of a lobe."""
    r = np.random.default_rng(seed)
    at = np.array([q[:3] for q in lobes], float)
    size = np.array([q[3] for q in lobes])
    mid = (at * size[:, None]).sum(0) / size.sum()
    low, high = (at[:, 1] - size * 0.8).min(), (at[:, 1] + size * 0.8).max()
    wide = np.array([1, 0.82, 1])
    dark, light = linear(colors[0]), linear(colors[-1])
    tone = lambda p: np.clip((p[:, 1] - low) / (high - low), 0, 1)[:, None]
    # Of its own mass a little, of the whole crown the most: that keeps the shade in one piece.
    turned = lambda p, own: unit(0.62 * unit((p - mid) * [1, 1.15, 1]) + 0.38 * own + [0, 0.1, 0])
    P, N, T, C = [], [], [], []
    rows, cols = fine
    for i, (m, big) in enumerate(zip(at, size)):
        lat, lon = np.meshgrid(np.linspace(0, math.pi, rows + 1), np.arange(cols) * 2 * math.pi / cols, indexing="ij")
        d = np.stack([np.sin(lat) * np.cos(lon), np.cos(lat), np.sin(lat) * np.sin(lon)], -1).reshape(-1, 3)
        q = m + d * big * wide * (1 + 0.3 * noise(d * 2.9 + i * 5, seed + i)[:, None])
        buried = np.zeros(len(q), bool)
        for k in range(len(at)):
            if k != i:
                buried |= (((q - at[k]) / wide) ** 2).sum(1) < (size[k] * 0.82) ** 2
        base, t = len(P), tone(q)
        P += list(q)
        N += list(turned(q, d))
        C += list((dark * (1 - t) + light * t) * r.uniform(0.95, 1.05))
        for a in range(rows):
            for b in range(cols):
                w, x, y, z = a * cols + b, a * cols + (b + 1) % cols, (a + 1) * cols + b, (a + 1) * cols + (b + 1) % cols
                T += [tuple(base + v for v in t_) for t_ in ((w, y, x), (x, y, z)) if not all(buried[v] for v in t_)]
    # Leaves in small sprays, three to a twig; most along the seams of the masses and their lower edge.
    done = 0
    while done < blades:
        i = int(r.choice(len(at), p=size**2 / (size**2).sum()))
        d = unit(r.normal(size=(1, 3)) + [[0, 0.1, 0]])[0]
        # The camera never goes round: none on the back.
        if d @ [0, 0.64, 0.77] < -0.3:
            continue
        root = at[i] + d * size[i] * wide * r.uniform(0.92, 1.06)
        if any((((root - at[k]) / wide) ** 2).sum() < (size[k] * 0.94) ** 2 for k in range(len(at)) if k != i):
            continue
        done += 1
        along = unit((np.array([0, hang, 0]) + r.normal(size=3) * 0.5)[None])[0]
        along = unit((along - d * (along @ d) + d * 0.6)[None])[0]
        side = unit(np.cross(d, along)[None])[0]
        n = turned(root[None], d[None])[0]
        t = float(tone(root[None])[0, 0])
        c = (dark * (1 - t) + light * t) * r.choice([0.74, 0.88, 1.1, 1.26])
        for turn_ in (-0.75, 0.0, 0.75):
            ahead = along * math.cos(turn_) + side * math.sin(turn_)
            w = np.cross(d, ahead) * long * 0.2
            l = long * r.uniform(0.7, 1.05) * (0.85 if turn_ else 1.0)
            k = len(P)
            P += [root, root + ahead * l * 0.5 + w, root + ahead * l * 0.5 - w, root + ahead * l - d * l * 0.2]
            N += [n] * 4
            C += [c * 0.95, c, c, c * 1.06]
            T += [(k, k + 1, k + 2), (k + 1, k + 3, k + 2)]
    P, N, T, C = np.array(P), np.array(N), np.array(T), np.array(C)
    return Piece("leaf", P, right_way(P, T, N), C, normal=unit(N))


def tree(seed=12500):
    """Alone in a ring of stone one can sit on."""
    r = np.random.default_rng(seed)
    out = []
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, 0, 2 * math.pi, 0.55))):
        out.append(round_block(1.25, 1.65, a, b, 0, 0.5, pick(r, PALE), seed + len(out), rough=0.02))
    out.append(lathe([(1.28, 0.36), (0, 0.42)], "#7a5a44", "plain", seed, 16))
    out += [leaves((math.cos(a) * 0.9, 0.45, math.sin(a) * 0.9), 0.28, 34, GREENS, seed + i, FLOWERS[1:3]) for i, a in enumerate(np.arange(0, 6.2, 0.78))]
    # Roots that grip the earth, a trunk with a bend, branches that go up into the crown.
    bark = "#7d5c46"
    out.append(rope([(0, 0.25, 0), (0.12, 1.1, 0.04), (-0.06, 2.1, 0.02), (0.1, 3.3, 0.05)], 0.25, bark, seed, 0.04, "wood", 16, 9))
    for i, a in enumerate((0.3, 1.7, 2.9, 4.2, 5.4)):
        out.append(rope([(math.cos(a) * 0.05, 0.95, math.sin(a) * 0.05), (math.cos(a) * 0.27, 0.6, math.sin(a) * 0.27), (math.cos(a) * 0.62, 0.36, math.sin(a) * 0.62)], 0.13, bark, seed + i, 0.02, "wood", 6, 6))
    for a, y, far in ((0.4, 1.9, 1.35), (2.7, 2.2, 1.3), (4.4, 1.8, 1.0), (1.5, 2.3, 0.9)):
        out.append(rope([(0, y, 0), (math.cos(a) * far * 0.5, y + 0.55, math.sin(a) * far * 0.5), (math.cos(a) * far, y + 1.4, math.sin(a) * far)], 0.12, bark, seed, 0.02, "wood", 8, 7))
    lobes = [(0.1, 4.75, -0.1, 1.45), (1.35, 4.0, 0.25, 1.1), (-1.4, 4.15, 0.1, 1.15), (0.15, 3.75, 1.05, 1.0), (-0.2, 4.1, -1.2, 1.0), (0.75, 5.5, 0.1, 0.85)]
    out.append(crown(lobes, ["#4f7d3c", "#86b254"], seed + 20))
    return out


def laundry(seed=12600):
    """A line between two houses."""
    out = []
    line = lambda t: (-3 + 6 * t, 4.6 - 1.5 * t * (1 - t), 0.0)
    out.append(rope([line(t) for t in np.linspace(0, 1, 7)], 0.022, "#e6dcc6", seed, 0, "wood", 20, 4))
    r = np.random.default_rng(seed)
    t = 0.12
    for i in range(6):
        w, d = r.uniform(0.09, 0.13), r.uniform(0.7, 1.25)
        x0, y0, _ = line(t)
        x1, y1, _ = line(t + w)
        c = ["#fbf4e4", DYES[2], "#fbf4e4", DYES[0], "#f3dfae", "#cfe0ea"][i]
        out += sheet(lambda u, v: (x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - d * v, 0.05 * math.sin(u * 7 + i) * v + 0.12 * v * v), c, 6, 6)
        t += w + 0.02
    return out


THINGS = {
    "greens": greens,
    "supplies": supplies,
    "potions": potions,
    "cloth": cloth,
    "bank": bank,
    "well": well,
    "cart": cart,
    "stack": stack,
    "bench": bench,
    "planter": planter,
    "tree": tree,
    "laundry": laundry,
    "entrance": entrance,
    "gatehouse": gatehouse,
    "smithy": smithy,
    "leatherworker": leatherworker,
    "tailor": tailor,
    "inn": inn,
    "map-house": map_house,
    "alchemist": alchemist,
    "jeweler": jeweler,
    "house-broad": lambda: house(3.6, 2.6, 4.9, 7.4, RED, "#f3e4c8", 3000, 2, (1, 5)),
    "house-steep": lambda: house(2.8, 2.7, 5.4, 8.4, RUST, "#e9d9c4", 3101, 2, (2, 3)),
    "house-low": lambda: house(4.4, 2.7, 3.3, 5.9, RED, "#efdcb8", 3202, 1, (2,)),
    "house-tall": lambda: house(2.5, 2.4, 6.6, 9.2, RUST, "#e6d3c2", 3303, 3, (0, 4, 8)),
    "tower": tower,
    "rampart": rampart,
}


def air(pieces, reach=1.3, rays=40):
    """Where little of the sky is seen it is darker, and of a cooler colour."""
    start = np.cumsum([0] + [len(q.p) for q in pieces])
    p = np.concatenate([q.p for q in pieces])
    tri = np.concatenate([q.tri + s for q, s in zip(pieces, start)])
    tree = BVHTree.FromPolygons([Vector(v) for v in p], tri.tolist())
    i = np.arange(rays) + 0.5
    a, rad = i * math.pi * (3 - math.sqrt(5)), np.sqrt(i / rays)
    dome = np.stack([rad * np.cos(a), rad * np.sin(a), np.sqrt(1 - rad**2)], 1)
    for q in pieces:
        if q.matter in ("glow",):
            continue
        t = unit(np.cross(q.n, np.where(np.abs(q.n[:, :1]) > 0.7, [[0.0, 1, 0]], [[1.0, 0, 0]])))
        b = np.cross(q.n, t)
        lit = np.empty(len(q.p))
        for j in range(len(q.p)):
            o = Vector(q.p[j] + q.n[j] * 0.012)
            lost = 0.0
            for d in dome @ np.stack([t[j], b[j], q.n[j]]):
                far = tree.ray_cast(o, Vector(d), reach)[3]
                if far is not None:
                    lost += 1 - far / reach * 0.75
            lit[j] = 1 - lost / rays
        k = np.clip(lit, 0.12, 1)[:, None]
        q.color = q.color * k ** np.array([[0.8, 0.8, 0.66]])
    return pieces


def main(things, file, steps=STEPS, trim=None):
    asked = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    done = {}
    for name in asked or things:
        began = time.time()
        done[name] = air(things[name]())
        if trim:
            done[name] = trim(name, done[name])
        print(f"{name}: {time.time() - began:.1f} s", flush=True)
    path = OUT / (f"{file}-try.glb" if asked else f"{file}.glb")
    for name, triangles in pack.write(path, done, steps).items():
        print(f"{name}: {triangles} triangles")
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__" and "--" in sys.argv:
    main(THINGS, "town")
