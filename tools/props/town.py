"""Builds what stands in the town: apps/client/public/props/town.glb.

    blender --background --factory-startup --python tools/props/town.py

Like build.py, but for things a hundred times as large: walls, roofs and
steps out of many simple hewn pieces, not few finely worn ones. x is to the
right, +z towards the camera, the ground at y = 0. With names after `--` only
those are built, into `town-try.glb`.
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
# A house is many times as large as a crate: coarser steps, or its numbers do not fit.
STEPS = np.array([1000] * 3 + [63] * 3 + [512] * 2 + [255] * 3)

PALE = ["#cdbfae", "#d8ccba", "#c2b3a4", "#d3c3ab", "#b9aca2"]
# The entrance is older than the town, and of another stone.
OLD = ["#9a9cae", "#a9a8b6", "#8c90a5", "#b0acb4", "#959aa8"]
TIMBER = ["#8a5a3a", "#7b4e33", "#956543"]
PLANK = ["#b07f50", "#a07046", "#bd8f60", "#94673f"]
PLASTER = "#f1e3c6"
SLATE = ["#71839c", "#7e91aa", "#677a94", "#8a9db3", "#75869c", "#6d859e"]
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


def leaves(at, size, n, colors, seed, flowers=(), squash=0.8):
    """A bush: flat leaves on a lumpy ball, all of them turned a little outwards."""
    r = np.random.default_rng(seed)
    P, N, T, C = [], [], [], []
    for i in range(n):
        d = unit(r.normal(size=(1, 3)))[0]
        d[1] = abs(d[1]) if r.random() < 0.75 else d[1] * 0.5
        q = np.array(at) + d * size * [1, squash, 1] * r.uniform(0.62, 1.0)
        a = unit(np.cross(d, r.normal(size=3))[None])[0]
        b = np.cross(d, a)
        s = size * r.uniform(0.2, 0.34)
        bloom = flowers and r.random() < 0.22 and d[1] > 0
        if bloom:
            s *= 0.5
            q = q + d * size * 0.16
        c = linear(pick(r, flowers if bloom else colors)) * r.uniform(0.85, 1.12) * (0.72 + 0.34 * np.clip(d[1], 0, 1) if not bloom else 1)
        k = len(P)
        tip = d * s * 0.3
        P += [q - a * s, q - b * s * 0.62 + tip, q + a * s * 1.1, q + b * s * 0.62 + tip]
        N += [d] * 4
        C += [c] * 4
        T += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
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
    slabs = ["#7d8494", "#8a8f9c", "#737c8c", "#7f8f80", "#8b9883", "#6f7a84"]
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
    out.append(flat([(-w, -DEEP, zd - 0.42), (w, -DEEP, zd - 0.42), (w, -DEEP + h + w, zd - 0.42), (-w, -DEEP + h + w, zd - 0.42)], "#6fc4ff", "glow", facing=(0, 0, 1), wash=0))
    for s in (-1, 1):
        leaf = []
        for a, b in span(np.linspace(0, w - 0.02, 5)):
            m = w - (a + b) / 2
            high = h + math.sqrt(max(0, w * w - m * m)) - 0.03
            leaf.append(hewn(b - a - 0.01, 0.1, high, ["#7a5138", "#6b452f", "#855a3f", "#744b34"][int(a * 9) % 4], seed * 37 + len(leaf), "wood", rough=0.006, cut=0.012).put(((a + b) / 2, high / 2, 0)))
        for y in (0.45, 1.25, 2.05):
            leaf.append(hewn(w * 0.86, 0.03, 0.13, IRON, seed + 3, "iron", rough=0.004, cut=0.01).put((w * 0.45, y, 0.065)))
            leaf += [lathe([(0.045, 0), (0.03, 0.035), (0, 0.045)], STEEL, "iron", 1, 6).put(rot=(math.pi / 2, 0, 0)).put((x, y, 0.075)) for x in (0.15, 0.45, 0.75)]
        a = np.linspace(0, 2 * math.pi, 13)
        leaf.append(rope([(w - 0.22 + math.cos(t) * 0.12, 1.55 + math.sin(t) * 0.12, 0.12) for t in a], 0.022, BRASS, 5, 0, "iron", 14, 5))
        turn_ = 0.0 if s < 0 else 0.42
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


def window(x, y, w, h, seed, lit=True, shutters=True):
    """In the plane z = 0: a lit pane behind bars, a heavy frame, a sill, shutters laid back."""
    r = np.random.default_rng(seed)
    out = [flat([(x - w / 2, y, 0.03), (x + w / 2, y, 0.03), (x + w / 2, y + h, 0.03), (x - w / 2, y + h, 0.03)], "#ffce7a" if lit else "#54617f", "glow" if lit else "plain", facing=(0, 0, 1), wash=0.1)]
    for k in range(1, 3):
        out.append(hewn(0.035, 0.04, h, TIMBER[1], seed + k, "wood", rough=0.004).put((x - w / 2 + w * k / 3, y + h / 2, 0.05)))
    out.append(log((x - w / 2, y + h / 2, 0.05), (x + w / 2, y + h / 2, 0.05), 0.035, 0.04, TIMBER[1], seed + 4, rough=0.004))
    for s in (-1, 1):
        out.append(hewn(0.12, 0.13, h + 0.2, TIMBER[0], seed + 6 + s, "wood", rough=0.012).put((x + s * (w / 2 + 0.05), y + h / 2, 0.06)))
        if shutters:
            out += [q.put((x + s * (w / 2 + 0.33), 0, 0.07), (0, s * 0.12, 0)) for q in boards(-0.2, 0.2, y - 0.03, y + h + 0.03, ["#5b86a0", "#66929f", "#527a94"], seed + 20 + s, 0.05, 0.14)]
            for k in (0.2, 0.8):
                out.append(hewn(0.4, 0.035, 0.07, "#46687c", seed + 30, "wood", rough=0.004).put((x + s * (w / 2 + 0.33), y + h * k, 0.115), (0, s * 0.12, 0)))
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
    X, Z, EAVE, RIDGE, SAG = 4.5, 3.0, 3.85, 6.6, 0.2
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
    # The room: plaster between timbers, and a hatch with a counter towards the square.
    f = lambda q: q.put((0, 0, Z - 0.12))
    out.append(f(flat([(split, G, 0), (X, G, 0), (X, EAVE, 0), (split, EAVE, 0)], PLASTER, "plaster", 7, 7, 0.03, seed + 8, (0, 0, 1))))
    out += [f(q) for q in courses(split + 0.1, X, G, 0.95, 0.3, PALE, seed + 12, 0.5, 0.3)]
    for x, w in ((X - 0.05, 0.3), (split + 0.35, 0.2)):
        out.append(log((x, G, Z - 0.06), (x, EAVE, Z - 0.06), w, 0.26, TIMBER[1], seed + 120 + int(x * 9), rough=0.03, n=4))
    hx, hw = 3.1, 1.75
    out.append(f(flat([(hx - hw / 2, 1.1, 0.05), (hx + hw / 2, 1.1, 0.05), (hx + hw / 2, 2.35, 0.05), (hx - hw / 2, 2.35, 0.05)], "#4c3038", "plain", 4, 3, 0, seed, (0, 0, 1))))
    out.append(f(flat([(hx - 0.55, 1.35, 0.06), (hx + 0.35, 1.35, 0.06), (hx + 0.35, 2.05, 0.06), (hx - 0.55, 2.05, 0.06)], "#d98a45", "glow", facing=(0, 0, 1))))
    out += [f(q) for q in (log((hx - hw / 2 - 0.05, 1.0, 0.06), (hx - hw / 2 - 0.05, 2.5, 0.06), 0.16, 0.2, TIMBER[0], seed + 130), log((hx + hw / 2 + 0.05, 1.0, 0.06), (hx + hw / 2 + 0.05, 2.5, 0.06), 0.16, 0.2, TIMBER[2], seed + 131),
                           log((hx - hw / 2 - 0.2, 2.48, 0.08), (hx + hw / 2 + 0.2, 2.48, 0.08), 0.2, 0.24, TIMBER[1], seed + 132))]
    out.append(hewn(hw + 0.5, 0.62, 0.11, PLANK[2], seed + 133, "wood", n=2, rough=0.012, cut=0.025).put((hx, 1.06, Z + 0.17)))
    for s in (-1, 1):
        out.append(log((hx + s * 0.85, 1.02, Z + 0.36), (hx + s * 0.85, 0.5, Z - 0.05), 0.12, 0.12, TIMBER[1], seed + 136 + s))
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


# --- the town behind the square ---------------------------------------------------------

RED = ["#b57563", "#c0826e", "#a86a5a", "#c88f79"]
OCHRE = ["#b69a76", "#c2a783", "#a88c69", "#ccb28e"]
MOSS = ["#7f9486", "#8ba092", "#74887b", "#97ab9b"]


def house(X, Z, EAVE, RIDGE, tiles, plaster, seed, floors=1, lit=(0,)):
    """Nobody goes in and nobody comes near: walls, a few timbers, windows, a roof of broad slates. Seen from all sides."""
    out = []
    r = np.random.default_rng(seed)
    slope = (RIDGE - EAVE) / Z
    over = 0.4
    for s in (-1, 1):
        out.append(flat([(-X, 0, s * Z), (X, 0, s * Z), (X, EAVE, s * Z), (-X, EAVE, s * Z)], plaster, "plaster", 5, 4, 0, seed, (0, 0, s), 0.1))
        out.append(flat([(s * X, 0, -Z), (s * X, 0, Z), (s * X, EAVE, Z), (s * X, EAVE, -Z)], plaster, "plaster", 4, 4, 0, seed, (s, 0, 0), 0.1))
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


def tower(seed=5000):
    """Of the town's wall: round, with a pointed roof."""
    r = np.random.default_rng(seed)
    out = [lathe([(2.6, 0), (2.4, 1), (2.3, 8.4), (2.75, 9.0), (2.75, 10.4), (2.4, 10.4)], PALE[0], "stone", seed, 20)]
    for i in range(10):
        a = i / 10 * 2 * math.pi
        out += boxed((0.9, 0.8, 0.45), PALE[i % 5], (math.sin(a) * 2.6, 10.7, math.cos(a) * 2.6), "stone", (0, a, 0))
    for i in range(6):
        a = i / 6 * 2 * math.pi + 0.3
        out += boxed((0.4, 1.2, 0.1), "#ffce7a" if i % 3 == 0 else "#3f4a68", (math.sin(a) * 2.36, 6.2, math.cos(a) * 2.36), "glow" if i % 3 == 0 else "plain", (0, a, 0))
    n = 9
    for i in range(n):
        lo, hi = 1 - i / n, 1 - (i + 1) / n
        q = lathe([(3.0 * lo + 0.12, 11 + i * 0.58), (3.0 * hi + 0.05, 11 + (i + 1) * 0.58 + 0.04)], SLATE[i % 6], "tile", seed + i, 20)
        out.append(q)
    out.append(lathe([(0.1, 16.1), (0.06, 17.2), (0.0, 17.3)], BRASS, "iron", seed, 6))
    return out


def rampart(seed=5200):
    """A stretch of the town's wall, 8 long."""
    out = courses(-4, 4, 0, 6.2, 0.6, PALE, seed, 1.5, 0.85, slope=None, rough=0.03)
    out += [q.put((0, 0, 1.0)) for q in boxed((8, 6.2, 1.0), PALE[1], (0, 3.1, -2.0), "stone")]
    out += boxed((8, 0.3, 2.2), PALE[3], (0, 6.3, -0.8), "stone")
    for x in np.arange(-3.5, 4, 1.0)[::1]:
        if round(x * 2) % 4 == 1:
            continue
        out.append(hewn(0.62, 0.45, 0.9, PALE[int(abs(x)) % 5], seed + int(x * 9), cut=0.05).put((x, 6.8, 0.0)))
    return out


THINGS = {
    "entrance": entrance,
    "gatehouse": gatehouse,
    "smithy": smithy,
    "house-red": lambda: house(3.6, 2.6, 4.9, 7.4, RED, "#f3e4c8", 3000, 2, (1, 5)),
    "house-slate": lambda: house(2.8, 2.7, 5.4, 8.4, SLATE, "#e9d9c4", 3101, 2, (2, 3)),
    "house-ochre": lambda: house(4.4, 2.7, 3.3, 5.9, OCHRE, "#efdcb8", 3202, 1, (2,)),
    "house-moss": lambda: house(2.5, 2.4, 6.6, 9.2, MOSS, "#e6d3c2", 3303, 3, (0, 4, 8)),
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


def main():
    asked = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    done = {}
    for name in asked or THINGS:
        began = time.time()
        done[name] = air(THINGS[name]())
        print(f"{name}: {time.time() - began:.1f} s", flush=True)
    path = OUT / ("town-try.glb" if asked else "town.glb")
    for name, triangles in pack.write(path, done, STEPS).items():
        print(f"{name}: {triangles} triangles")
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")


main()
