"""Builds what only the city of guilds has: apps/client/public/props/city.glb.

    blender --background --factory-startup --python tools/props/city.py

The cliff with the way into the dungeon, what the guilds are walled in with,
and the roofs far off. Everything else of the city is town.py's. As there, x is
to the right, +z towards the camera, the ground at y = 0, and names after `--`
build only those, into `city-try.glb`.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import Piece, linear, noise, rope, unit  # noqa: E402
from seen import seen  # noqa: E402
from homes import CLAY, GREY, MOSSY, OCHRE, WINE  # noqa: E402
from town import GREENS, IRON, PALE, STEPS, TIMBER, boxed, courses, crown, cuts, flat, hewn, lathe, leaves, log, main, pick, rampart, ridge_caps, right_way, roof, wall_top  # noqa: E402

# Bluer than it should look: the gold of the sun takes that out of it, and what is left is a pale grey.
ROCK = ["#c3c7ee", "#cfd2f5", "#b7bbe6", "#d8d9f6", "#c4c6ea"]
CRAG = ["#a29b9f", "#aea6a5", "#99949c", "#b3a9a4", "#9f999f"]
TEMPLE = ["#e2e6ff", "#ecefff", "#d6dbfa", "#e6e8fd"]
GRASS = ["#5f9344", "#6a9e4b", "#57873e"]
BRONZE = ["#4f9a90", "#5aa598", "#478f87"]
RAISED = "#a9dcc4"
CUT = "#6c6f9c"


# --- the cliff ----------------------------------------------------------------------------


def crag(at, wide, deep, tall, seed, green=True, lean=0.0, sides=7, ledge=None, far=False):
    """A block of the mountain: few broad planes, a worn edge between them that catches the light, and a step or two
    where it broke back. Grass grows on top and on some steps. `ledge`: how many steps. `far`: so high up that only its large shapes count."""
    r = np.random.default_rng(seed)
    a = (np.arange(sides) + r.uniform(-0.28, 0.28, sides)) / sides * 2 * math.pi
    shape = np.stack([np.cos(a) * wide / 2, np.sin(a) * deep / 2], 1) * r.uniform(0.92, 1.12, (sides, 1))
    big = min(wide, deep)
    steps = ledge if ledge is not None else 0 if tall < 4 else 1 if tall < 10 else 2
    # How high each step is, and how far the rock stands back above it.
    highs = [tall * (k + 1 + r.uniform(-0.18, 0.18)) / (steps + 1.0) for k in range(steps)] + [tall]
    tone = linear(pick(r, CRAG)) * r.uniform(0.94, 1.06)
    P, T, N, C, out = [], [], [], [], []

    def ring(ks, ys, off=0.0):
        """Every corner twice, a little apart: the edge between them is worn off, here more and there hardly. `off`: how
        far a corner strays, so that no edge runs straight up."""
        q = shape * ks[:, None] + shift + r.normal(size=(sides, 2)) * off * min(big, 7)
        wears = min(0.3, big * 0.055) * r.choice([0.25, 0.5, 0.9, 1.5], sides)
        pts = []
        for j in range(sides):
            worn = wears[j]
            for other in (q[j - 1], q[(j + 1) % sides]):
                d = other - q[j]
                pts.append(q[j] + d / max(np.hypot(*d), 1e-6) * worn)
        pts, ys = np.array(pts), np.repeat(ys, 2)
        return np.stack([pts[:, 0] + lean * ys, ys, pts[:, 1]], 1)

    def face(points, color, up=False):
        p = np.array(points)
        n = np.zeros(3)
        for i in range(1, len(p) - 1):
            n += np.cross(p[i] - p[0], p[i + 1] - p[0])
        n = unit(n[None])[0]
        mid = p.mean(0)
        n = n if n @ (np.array([0, 1.0, 0]) if up else np.array([mid[0] - lean * mid[1], 0, mid[2]])) > 0 else -n
        k = len(P)
        P.extend(p)
        N.extend([n] * len(p))
        # Darker towards its foot, as if painted with one long stroke.
        C.extend([color * (0.8 + 0.24 * min(1.0, max(0.0, q[1] / tall)) ** 0.7) for q in p])
        T.extend([(k, k + i, k + i + 1) for i in range(1, len(p) - 1)])

    shift = np.zeros(2)
    ks, y0 = np.ones(sides), np.zeros(sides)
    lo = ring(ks, y0)
    # A step does not run round it evenly: it slopes, and in places there is none.
    slope = lambda: big * 0.11 * np.cos(a - r.uniform(0, 6.28)) + r.uniform(-0.04, 0.04, sides) * big
    for step, high in enumerate(highs):
        last = step == len(highs) - 1
        ys = high + slope() * (0.45 if last else 1.0)
        # On the way up the planes bend, some out and some in: the higher, the more often.
        rise = float(np.mean(ys - y0))
        bends = 1 if far or rise < 2.5 else 2 if rise < 6 else 3
        levels = [lo]
        for b_ in range(bends):
            t_ = (b_ + 1 + r.uniform(-0.3, 0.3, sides)) / (bends + 1)
            levels.append(ring(ks * r.uniform(0.87, 1.04, sides), y0 + (ys - y0) * t_, 0.0 if far else 0.022))
        ks = ks * r.uniform(0.86, 0.98, sides)
        hi = ring(ks, ys)
        mid_ = levels[-1]
        tones = np.repeat(r.uniform(0.84, 1.08, sides), 2)
        for low, up_ in zip(levels, levels[1:] + [hi]):
            # A plane that broke is not of one tone.
            broke = r.uniform(0.93, 1.07, (sides * 2, 2))
            for j in range(sides * 2):
                b = (j + 1) % (sides * 2)
                # Between a corner's two points lies the worn edge.
                if j % 2 == 0:
                    face([low[j], low[b], up_[b], up_[j]], tone * 1.13 * broke[j, 0])
                elif r.random() < 0.5:
                    face([low[j], low[b], up_[b]], tone * tones[j] * broke[j, 0])
                    face([low[j], up_[b], up_[j]], tone * tones[j] * broke[j, 1])
                else:
                    face([low[j], low[b], up_[j]], tone * tones[j] * broke[j, 0])
                    face([low[b], up_[b], up_[j]], tone * tones[j] * broke[j, 1])
        # Cracks run down the broad planes: thin, dark, never straight.
        for j in range(1, sides * 2, 2):
            b = (j + 1) % (sides * 2)
            corners = [np.array(v[k_]) for v in (hi, mid_) for k_ in (j, b)]
            if np.hypot(*(corners[1] - corners[0])[[0, 2]]) < 1.4 or r.random() < 0.3 or far:
                continue
            at_ = lambda u, v: (corners[0] * (1 - u) + corners[1] * u) * (1 - v) + (corners[2] * (1 - u) + corners[3] * u) * v
            u, width = r.uniform(0.25, 0.75), r.uniform(0.05, 0.09) / np.hypot(*(corners[1] - corners[0])[[0, 2]])
            line_ = [(u + r.uniform(-0.05, 0.05) * m, m / 3 * r.uniform(0.75, 1.0)) for m in range(4)]
            for m, ((u0, v0), (u1, v1)) in enumerate(zip(line_, line_[1:])):
                w0, w1 = width * (3 - m) / 3, width * (2 - m) / 3
                out_ = unit(np.cross(corners[1] - corners[0], corners[2] - corners[0])[None])[0]
                out_ = out_ * np.sign(out_ @ (corners[0] - lo.mean(0)) or 1) * 0.16
                points = [at_(u0 - w0, v0), at_(u0 + w0, v0), at_(u1 + w1, v1), at_(u1 - w1, v1)]
                face([q + out_ for q in (points if w1 > 0 else points[:3])], tone * 0.5)
        # A rim that catches the light, then the step itself.
        lip = min(0.22, big * 0.045)
        mid = hi.mean(0)
        inner = hi + (mid - hi) * (lip / (big * 0.5)) * [1, 0, 1] + [0, lip * 0.8, 0]
        for j in range(sides * 2):
            b = (j + 1) % (sides * 2)
            face([hi[j], hi[b], inner[b], inner[j]], tone * 1.22, up=True)
        middle = inner.mean(0)
        for j in range(sides * 2):
            face([middle, inner[j], inner[(j + 1) % (sides * 2)]], tone * 1.06, up=True)
        if last:
            if green:
                out.append(inner)
            break
        if big > 3 and r.random() < 0.4:
            out.append(inner)
        back = r.uniform(0.0, 0.3, sides) * (r.random(sides) < 0.7)
        ks = ks * (0.97 - back)
        y0 = ys
        shift = shift + np.array([r.uniform(-0.05, 0.05) * wide, -r.uniform(0.0, 0.07) * deep])
        lo = ring(ks, ys - 0.02)
    P, T, N, C = np.array(P), np.array(T), np.array(N), np.array(C)
    pieces = [Piece("crag", P, right_way(P, T, N), C, normal=N)]
    for i, rim in enumerate(out):
        pieces += turf(rim, seed + 1 + i, not far)
    for q in pieces:
        q.put(at)
    return pieces


def turf(edge, seed, blades=True):
    """Grass on a ledge: a thick cushion that rolls over the edge, and long blades that hang from it."""
    r = np.random.default_rng(seed)
    n = len(edge) * 2
    k = np.arange(n) / 2
    i = k.astype(int) % len(edge)
    rim = edge[i] + (edge[(i + 1) % len(edge)] - edge[i]) * (k % 1)[:, None]
    mid = edge.mean(0)
    out = rim - mid
    size = np.hypot(out[:, 0], out[:, 2]).mean()
    way = out / np.maximum(np.hypot(out[:, 0], out[:, 2]), 1e-3)[:, None] * [1, 0, 1]
    s = min(1.0, size * 0.4)
    puff = (0.75 + 0.5 * r.random(n))[:, None] * s
    hang = r.uniform(0.25, 0.7, n)[:, None] * s
    rows = [
        mid + out * 0.55 + [0, 0.3 * s, 0],
        rim - way * 0.15 * s + puff * [0, 0.26, 0],
        rim + way * 0.16 * puff + puff * [0, 0.06, 0],
        rim + way * 0.2 * puff - hang * [0, 1, 0],
        rim - way * 0.05 - hang * [0, 1.1, 0],
    ]
    p = np.concatenate([[mid + [0, 0.34 * s, 0]], *rows])
    up = np.array([0, 1.0, 0])
    nn = np.concatenate([[up], np.tile(up, (n, 1)), unit(way * 0.25 + up), unit(way + up * 0.9), unit(way + up * 0.15), unit(way - up * 0.5)])
    tri = [(0, 1 + (j + 1) % n, 1 + j) for j in range(n)]
    for a in range(4):
        for j in range(n):
            w, x = 1 + a * n + j, 1 + a * n + (j + 1) % n
            tri += [(w, x, x + n), (w, x + n, w + n)]
    green = linear(pick(r, GRASS))
    color = green * (1 + 0.14 * noise(p * 0.8, seed)[:, None])
    color[1 + 2 * n : 1 + 3 * n] *= 1.08
    color[1 + 3 * n :] *= 0.72
    pieces = [Piece("plain", p, right_way(p, np.array(tri), nn), color, normal=nn)]
    # Blades, only where one sees them: at the front and the sides.
    P, T, N, C = [], [], [], []
    for j in range(n if blades else 0):
        if way[j, 2] < -0.35:
            continue
        a, b = rim[j], rim[(j + 1) % n]
        for _ in range(max(1, int(np.hypot(*(b - a)[[0, 2]]) / 0.42))):
            w = way[j]
            side = np.array([w[2], 0, -w[0]])
            root = a + (b - a) * r.random() + w * 0.16 * s + [0, r.uniform(-0.25, 0.12) * s, 0]
            long, broad = r.uniform(0.45, 1.05) * s * (1.5 if r.random() < 0.18 else 1), r.uniform(0.12, 0.2) * (0.5 + 0.5 * s)
            sway = side * r.normal() * 0.18 * long
            c = green * r.choice([0.72, 0.9, 1.1, 1.3])
            m = len(P)
            P += [root - side * broad, root + side * broad, root + w * 0.14 * s + sway * 0.4 - [0, long * 0.5, 0] + side * broad * 0.8, root + w * 0.14 * s + sway * 0.4 - [0, long * 0.5, 0] - side * broad * 0.8, root + w * 0.06 * s + sway - [0, long, 0]]
            N += [unit((w + up * 0.8)[None])[0]] * 2 + [unit((w + up * 0.4)[None])[0]] * 3
            C += [c * 1.05] * 2 + [c * 0.95] * 2 + [c * 0.8]
            T += [(m, m + 1, m + 2), (m, m + 2, m + 3), (m + 3, m + 2, m + 4)]
    if P:
        P, N = np.array(P), np.array(N)
        pieces.append(Piece("leaf", P, right_way(P, np.array(T), N), np.array(C), normal=N))
    return pieces


def bush(at, size, seed):
    """Seen from afar only: three masses, a large one and what grew beside it."""
    r = np.random.default_rng(seed)
    x, y, z = at
    s = 1 if r.random() < 0.5 else -1
    lobes = [(x, y + 0.1 * size, z, 0.78 * size), (x + 0.72 * s * size, y - 0.14 * size, z + 0.12 * size, 0.52 * size), (x - 0.62 * s * size, y - 0.2 * size, z + 0.2 * size, 0.42 * size)]
    return crown(lobes, [["#4f7d3c", "#86b254"], ["#557f3a", "#93b552"], ["#4a7844", "#7dab58"]][seed % 3], seed, 44, 0.42 * size, fine=(5, 8))


def poplar(at, high, seed):
    """Slender, its leaves reaching up."""
    r = np.random.default_rng(seed)
    x, y, z = at
    lobes = [(x + r.normal() * 0.05, y + high * t, z + r.normal() * 0.05, w * high * 0.14) for t, w in ((0.24, 0.72), (0.38, 0.98), (0.53, 1.0), (0.68, 0.86), (0.82, 0.62), (0.94, 0.36))]
    return [log((x, y - 0.3, z), (x, y + high * 0.3, z), 0.3, 0.3, "#8a6248", seed), crown(lobes, ["#456f3c", "#7ba650"], seed, 130, 0.07 * high, hang=1.1, fine=(5, 8))]


def face_of(x0, x1, seed, leave=None):
    """The mountain from x0 to x1, its foot at z = 0: tier behind tier. `leave(x, tier)`: no rock there."""
    r = np.random.default_rng(seed)
    out = []
    # What is seen between the blocks.
    for z, high in ((-6.0, 9), (-11.5, 20), (-18, 32)):
        if leave is None or z < -5:
            out.append(flat([(x0, 0, z), (x1, 0, z), (x1, high, z - 1.5), (x0, high, z - 1.5)], "#9a9194", "crag", 6, 5, 0.4, seed, (0, 0, 1)))
    for tier, (back, about, low, high) in enumerate(((-2.2, 6.6, 4, 13), (-6.5, 8.0, 13, 22), (-12.5, 9.5, 23, 31), (-19, 11.0, 32, 38))):
        # Large ones beside small ones: of one size they would stand like columns.
        xs = np.array(cuts(r, x0, x1, about))
        xs = xs + np.concatenate([[0], r.uniform(-0.32, 0.32, len(xs) - 2) * about, [0]])
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            x, w = (a + b) / 2, (b - a)
            if leave and leave(x, w, tier):
                continue
            tall = r.uniform(low, high)
            z = back + r.uniform(-0.8, 0.8)
            deep = 6.5 + tier
            out += crag((x, -0.3, z - deep / 2 + 2.4), w * 1.7 + 1.0, deep, tall, seed + tier * 50 + i, green=r.random() < 0.6, lean=r.uniform(-0.04, 0.04), sides=int(r.integers(5, 8)) + (3 if w > 6.5 else 0), far=tier > 2)
            for k in range(int(r.integers(0, 3)) if tier < 3 else 0):
                s = r.uniform(0.9, 1.7)
                out.append(bush((x + r.uniform(-0.3, 0.3) * w, tall + s * 0.35, z - r.uniform(0.0, 2.4)), s, seed + 900 + tier * 40 + i * 3 + k))
    return out


def rubble(x0, x1, many, seed):
    r = np.random.default_rng(seed)
    out = []
    for i in range(many):
        s = r.uniform(0.6, 1.9)
        out += crag((r.uniform(x0, x1), -0.15, r.uniform(0.2, 1.3)), s * 1.3, s, s * r.uniform(0.6, 1.0), seed + i, green=i % 3 == 0 and s > 1.2, sides=6)
    return out


def cliff(seed):
    """A stretch of it, 28 long."""
    out = face_of(-14, 14, seed) + rubble(-13, 13, 6, seed + 700)
    for i, x in enumerate((-9.5, 6.0)):
        out += poplar((x + seed % 3, 0, 1.2), 6.4 - i, seed + 800 + 10 * i)
    return out


# --- the entrance ---------------------------------------------------------------------------


def ring_of(rad, at, wide, color, seed, a0, a1, n=20):
    """Part of a raised circle on a door that looks along +z."""
    t = np.linspace(a0, a1, n)
    return rope([(at[0] + math.cos(a) * rad, at[1] + math.sin(a) * rad, at[2]) for a in t], wide, color, seed, 0, "iron", n, 5)


def leaf(s, w, h, seed):
    """One half of the door, on the side `s`: bronze, with half of a great round sign that nobody can read. Its foot is at z = 0."""
    r = np.random.default_rng(seed)
    gap = 0.16
    x = lambda a: s * (gap + a)
    broad = w - gap
    out = [hewn(broad, 0.36, h, BRONZE[0], seed, "iron", cut=0.05, rough=0.01, n=3).put((x(broad / 2), h / 2, 0))]
    z = 0.2
    # A frame, and rivets in it.
    for a, b, c, d in ((0.17, 0.17, 0.17, h - 0.17), (broad - 0.17, 0.17, broad - 0.17, h - 0.17), (0, 0.2, broad, 0.2), (0, h - 0.2, broad, h - 0.2)):
        out.append(log((x(a), b, z), (x(c), d, z), 0.3, 0.12, BRONZE[1], seed + int(a * 9), "iron", rough=0.006))
    for y in np.linspace(0.8, h - 0.8, 7):
        out.append(lathe([(0.1, 0), (0.07, 0.07), (0, 0.1)], RAISED, "iron", 1, 6).put(rot=(math.pi / 2, 0, 0)).put((x(broad - 0.17), y, z + 0.06)))
    mid = h * 0.45
    a0, a1 = (-math.pi / 2, math.pi / 2) if s > 0 else (math.pi / 2, math.pi * 1.5)
    rings = [0.75, 1.4, 2.05, 2.65]
    for i, rad in enumerate(rings):
        cut = math.asin(min(1, gap / rad))
        out.append(ring_of(rad, (0, mid, z), 0.075, RAISED, seed + i, a0 + cut, a1 - cut))
    for i, (lo, hi) in enumerate(zip(rings, rings[1:])):
        n = (5, 8, 10)[i]
        for k in range(n):
            a = a0 + (a1 - a0) * (k + 0.5) / n
            m, g = (lo + hi) / 2, (hi - lo) * 0.3
            u, v = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
            c = np.array([0, mid, z + 0.01]) + u * m
            # Two or three strokes, never the same ones.
            for _ in range(int(r.integers(2, 4))):
                p, q = r.uniform(-1, 1, 2) * g, r.uniform(-1, 1, 2) * g
                if np.hypot(*(p - q)) < g * 0.7:
                    q = -p
                if np.hypot(*(p - q)) > 0.1:
                    out.append(log(c + u * p[0] + v * p[1], c + u * q[0] + v * q[1], 0.07, 0.07, RAISED, seed + 40 + k, "iron", rough=0, n=2))
    for y in (0.95, h - 0.95):
        out.append(log((x(0.35), y, z), (x(broad - 0.4), y, z), 0.1, 0.08, RAISED, seed + 90, "iron", rough=0.004))
    return out


def column(x, z, high, rad, seed, y=0.0):
    prof = [(rad * 1.32, 0.32), (rad * 1.36, 0.5), (rad * 1.2, 0.66), (rad * 1.04, 0.74), (rad, 1.0), (rad * 0.99, high * 0.4), (rad * 0.86, high - 0.95), (rad * 0.98, high - 0.85), (rad * 0.9, high - 0.75), (rad * 1.28, high - 0.42)]
    around = 24
    q = lathe(prof, TEMPLE[1], "stone", seed, around, 0.012)
    flute = (np.arange(len(q.p)) % around) % 2 == 1
    shaft = (q.p[:, 1] > 0.9) & (q.p[:, 1] < high - 0.9)
    q.p[flute & shaft] *= [0.93, 1, 0.93]
    q.color[flute & shaft] *= 0.86
    out = [q, hewn(rad * 2.8, rad * 2.8, 0.34, TEMPLE[2], seed + 1, cut=0.05, rough=0.02).put((0, 0.16, 0)),
           hewn(rad * 2.75, rad * 2.75, 0.44, TEMPLE[0], seed + 2, cut=0.06, rough=0.015).put((0, high - 0.21, 0))]
    for s in (-1, 1):
        # The scrolls of its head.
        out.append(lathe([(0, -0.02), (rad * 0.36, 0), (rad * 0.36, rad * 2.3), (0, rad * 2.32)], TEMPLE[1], "stone", seed, 10).put(rot=(math.pi / 2, 0, 0)).put((s * rad * 1.12, high - 0.6, -rad * 1.15)))
    return [p.put((x, y, z)) for p in out]


def arch(x, y, z, wide, high, seed, dark="#2a2436", deep=0.5):
    """A round-headed opening in a wall that looks along +z: dark in its depth, stones round it."""
    rad = wide / 2
    foot = high - rad
    t = np.linspace(0, math.pi, 11)
    rim = [(-rad, 0)] + [(-math.cos(a) * rad, foot + math.sin(a) * rad) for a in t] + [(rad, 0)]
    p = np.array([(u, v, 0.02) for u, v in rim] + [(0, foot * 0.6, 0.02)])
    n = len(rim)
    nn = np.tile([0, 0, 1.0], (len(p), 1))
    out = [Piece("plain", p, right_way(p, np.array([(i, (i + 1) % n, n) for i in range(n)]), nn), linear(dark), normal=nn)]
    r = np.random.default_rng(seed)
    for a, b in zip(t, t[1:]):
        m = (a + b) / 2
        out.append(hewn(rad * math.pi / 10 * 1.2, deep, 0.42, pick(r, TEMPLE), seed + int(m * 50), cut=0.04, rough=0.012).put(rot=(0, 0, m - math.pi / 2)).put((math.cos(m) * (rad + 0.2), foot + math.sin(m) * (rad + 0.2), 0.14)))
    for s in (-1, 1):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, 0, foot, 0.8))):
            out.append(hewn(0.44, deep, b - a - 0.02, pick(r, TEMPLE), seed + int(a * 9) + s, cut=0.04, rough=0.012).put((s * (rad + 0.2), (a + b) / 2, 0.14)))
        out.append(hewn(0.7, deep + 0.15, 0.24, TEMPLE[1], seed + 5, cut=0.04).put((s * (rad + 0.2), foot, 0.16)))
    return [q.put((x, y, z)) for q in out]


def statue(x, y, z, high, seed):
    """Somebody in a long robe, worn by the weather until no face was left."""
    k = high / 2.4
    out = [lathe([(0.5, 0), (0.46, 0.15), (0.36, 0.7), (0.32, 1.15), (0.42, 1.55), (0.47, 1.72), (0.36, 1.86), (0.19, 1.95), (0.2, 2.08), (0.2, 2.2), (0.13, 2.34), (0, 2.44)], TEMPLE[2], "stone", seed, 14, 0.03, (1, 0.7))]
    # The folds of the robe.
    fold = (np.arange(len(out[0].p)) % 14) % 2 == 1
    fold &= out[0].p[:, 1] < 1.5
    out[0].p[fold] *= [0.86, 1, 0.86]
    out[0].color[fold] *= 0.75
    out += [log((s * 0.36, 1.62, 0.02), (-s * 0.06, 1.2, 0.32), 0.17, 0.17, TEMPLE[2], seed + s, "stone", rough=0.01) for s in (-1, 1)]
    out.append(hewn(1.0, 0.8, 0.2, TEMPLE[0], seed + 3, cut=0.03).put((0, -0.1, 0)))
    return [q.put((x, y, z), scale=k) for q in out]


def beam(x0, x1, y0, y1, z0, z1, seed, colors=TEMPLE, about=2.6, rough=0.02, cut=0.07):
    """A course of long stones that lies over the columns."""
    r = np.random.default_rng(seed)
    c = cuts(r, x0, x1, about)
    return [hewn(b - a - 0.015, z1 - z0, y1 - y0, pick(r, colors), seed + i, cut=cut, rough=rough, n=2).put(((a + b) / 2, (y0 + y1) / 2 + r.uniform(-0.01, 0.01), (z0 + z1) / 2)) for i, (a, b) in enumerate(zip(c, c[1:]))]


# Signs of curves, hooks and dots: like no letters anybody knows, and nothing in the game says what they mean.
# An arc is its middle, its width and from where to where it goes, in degrees; a dot only its middle.
SIGNS = [
    [(0, -0.25, 0.85, 15, 195), (0.62, -0.03, 0.24, -190, 20), (0, -0.2), (-0.1, -0.85)],
    [(0, 0, 0.3, 20, 300), (0.12, 0.02, 0.62, -70, 170), (0.1, -0.05, 0.95, 165, 285), (0.85, 0.8)],
    [(-0.48, 0, 0.48, 0, 180), (0.48, 0, 0.48, 180, 360), (-0.48, -0.42), (0.48, 0.42), (0, 0.95)],
    [(0.1, 0.1, 0.85, -60, 150), (0.1, 0.1, 0.48, -80, 170), (0.1, 0.1), (-0.72, -0.66)],
    [(0, 0, 0.26, 0, 360), (0.55, 0.42, 0.36, 60, 250), (-0.62, 0.3, 0.36, 190, 370), (0.02, -0.68, 0.36, -60, 130)],
    [(-0.25, 0, 0.9, -75, 75), (-0.75, 0, 0.95, -52, 52), (0.2, -0.85, 0.3, 180, 350), (-0.62, 0.05)],
]


def marks(x0, x1, y, z, high, seed):
    """A band of signs cut into the stone, dark in their depth."""
    r = np.random.default_rng(seed)
    out = []
    n = int((x1 - x0) / (high * 1.35))
    g, w = high * 0.4, high * 0.05
    last = -1
    for i in range(n):
        x = x0 + (i + 0.5) * (x1 - x0) / n
        # Never the same twice in a row.
        last = (last + 1 + int(r.integers(len(SIGNS) - 1))) % len(SIGNS)
        for part in SIGNS[last]:
            if len(part) == 2:
                a = np.linspace(0, 2 * math.pi, 9)[:-1]
                ring = [(x + part[0] * g + math.cos(t) * w * 1.7, y + part[1] * g + math.sin(t) * w * 1.7, z) for t in a]
                out += [flat([ring[0], ring[k], ring[k + 1], ring[k + 1]], CUT, "plain", facing=(0, 0, 1), wash=0) for k in range(1, 7)]
                continue
            cx, cy, rad, a0, a1 = part
            steps = max(4, int(abs(a1 - a0) / 26))
            a = np.radians(np.linspace(a0, a1, steps + 1))
            # Broad in the middle and thin at the ends, as a chisel leaves it.
            t = w * (0.45 + 0.75 * np.sin(np.linspace(0, math.pi, steps + 1))) if abs(a1 - a0) < 360 else np.full(steps + 1, w)
            at = lambda k, s: (x + (cx * g) + math.cos(a[k]) * (rad * g + s * t[k]), y + (cy * g) + math.sin(a[k]) * (rad * g + s * t[k]), z)
            out += [flat([at(k, -1), at(k, 1), at(k + 1, 1), at(k + 1, -1)], CUT, "plain", facing=(0, 0, 1), wash=0) for k in range(steps)]
    return out


def cliff_gate(seed=100):
    """The front of an old temple, hewn out of the mountain, 28 wide with the rock on either side.
    The door is at z = 0 and as level with the square as the floor before it."""
    r = np.random.default_rng(seed)
    out = []
    W, H, w, h = 12.0, 11.6, 3.2, 8.6
    # What is behind the door: nothing one could see.
    out.append(flat([(-w - 0.2, 0, -0.5), (w + 0.2, 0, -0.5), (w + 0.2, h, -0.5), (-w - 0.2, h, -0.5)], "#0c0a14", "plain", facing=(0, 0, 1), wash=0))
    out.append(flat([(-0.4, 0.015, -0.6), (0.4, 0.015, -0.6), (0.4, 0.015, 0.05), (-0.4, 0.015, 0.05)], "#0c0a14", "plain", facing=(0, 1, 0), wash=0))
    for s in (-1, 1):
        out += leaf(s, w, h, seed + 5 + s)
        for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(np.linspace(0, h, 6)))):
            out.append(hewn(0.66, 1.0, b - a - 0.02, TEMPLE[i % 4], seed + 12 + i + s, cut=0.06, rough=0.02).put((s * (w + 0.33), (a + b) / 2, 0.1)))
        # The wall behind the columns, with a figure in a niche.
        for q in courses(w + 0.66, W, 0, H, 0.6, TEMPLE, seed + 20 + s, 1.6, 0.95, rough=0.02):
            q.p[:, 0] *= s
            q.n[:, 0] *= s
            q.tri = right_way(q.p, q.tri, q.n)
            out.append(q)
        out += arch(s * 6.1, 1.6, 0.05, 1.5, 3.9, seed + 30 + s, "#5b5268", 0.3) + statue(s * 6.1, 1.9, 0.45, 2.9, seed + 32 + s)
        # The columns: the two at the door stand forward and are thicker.
        out += column(s * 4.35, 3.5, H, 0.88, seed + 40 + s)
        # A bowl of fire on it, over everybody's head.
        x, y, z = s * 4.35, 3.7, 5.05
        out.append(lathe([(0, -0.22), (0.16, -0.2), (0.44, 0.02), (0.56, 0.3), (0.48, 0.3), (0.3, 0.16), (0, 0.12)], BRONZE[1], "iron", seed + 48 + s, 14, 0.02).put((x, y, z)))
        out.append(lathe([(0.42, 0.26), (0.24, 0.42), (0.1, 0.62), (0, 0.72)], "#ffa040", "glow", seed + 49 + s, 9, 0.06).put((x, y, z)))
        out += [log((x + t * 0.3, y - 0.95, z - 0.62), (x + t * 0.22, y + 0.05, z), 0.1, 0.1, BRONZE[0], seed + 50 + s + t, "iron", rough=0.006) for t in (-1, 1)]
        out += column(s * 7.7, 2.9, H, 0.72, seed + 44 + s) + column(s * 11.0, 2.9, H, 0.72, seed + 46 + s)
        # What lies on the outer ones, and its flat roof.
        a, b = sorted((s * 5.6, s * W))
        out += beam(a, b, H, H + 0.95, 1.9, 3.8, seed + 50 + s) + beam(a, b, H + 0.95, H + 1.75, 1.95, 3.7, seed + 52 + s)
        out += marks(a + 0.2, b - 0.2, H + 1.32, 3.75, 0.72, seed + 54 + s)
        a, b = sorted((s * 5.6, s * (W + 0.35)))
        out += beam(a, b, H + 1.75, H + 2.15, 1.6, 4.0, seed + 56 + s, about=1.5)
        for i in range(3):
            out += beam(a, b, H + 1.6, H + 2.12, -3.0 + i * 1.6, -1.42 + i * 1.6, seed + 60 + 3 * i + s, about=2.2)
        # The end wall of the porch goes into the rock.
        out.append(hewn(0.8, 3.0, H, TEMPLE[2], seed + 70 + s, cut=0.08, rough=0.03, n=5).put((s * (W + 0.1), H / 2, 0.6)))
    # Over the door: signs again, and the upper house.
    out += beam(-5.6, 5.6, H, H + 1.0, 2.5, 4.5, seed + 80, about=3.6) + beam(-5.6, 5.6, H + 1.0, H + 2.4, 2.5, 4.42, seed + 82, about=3.2)
    out += marks(-5.3, 5.3, H + 1.62, 4.47, 1.15, seed + 84)
    out += beam(-5.9, 5.9, H + 2.4, H + 2.85, 3.3, 4.85, seed + 86, about=2.0) + beam(-5.9, 5.9, H + 2.4, H + 2.82, 2.0, 3.28, seed + 87, about=1.5)
    out += beam(-5.6, 5.6, H + 1.9, H + 2.3, -2.4, 0.2, seed + 88) + beam(-5.6, 5.6, H + 1.9, H + 2.35, 0.2, 2.6, seed + 89)
    y0, y1, front = H + 2.7, H + 7.6, 2.4
    out += [q.put((0, 0, front)) for q in courses(-5.0, 5.0, y0, y1, 0.8, TEMPLE, seed + 90, 1.9, 1.0, rough=0.02)]
    for s in (-1, 1):
        out += [q.put(rot=(0, s * math.pi / 2, 0)).put((s * 5.0, 0, 0)) for q in courses(-front, 2.6, y0, y1, 0.6, TEMPLE, seed + 92 + s, 1.9, 1.0, rough=0.02)]
        out.append(hewn(0.95, 0.5, y1 - y0, TEMPLE[1], seed + 94 + s, cut=0.06, rough=0.02, n=4).put((s * 4.5, (y0 + y1) / 2, front + 0.15)))
        out += arch(s * 2.95, y0 + 0.9, front + 0.02, 1.05, 2.9, seed + 96 + s, "#5b5268", 0.25) + statue(s * 2.95, y0 + 1.05, front + 0.3, 2.2, seed + 98 + s)
    out += arch(0, y0 + 0.2, front + 0.02, 2.3, 4.2, seed + 100, "#120f1c", 0.6)
    out += beam(-5.5, 5.5, y1, y1 + 0.5, 1.4, front + 0.75, seed + 102, about=2.4)
    rise = 2.5
    out.append(flat([(-5.0, y1 + 0.45, front + 0.1), (5.0, y1 + 0.45, front + 0.1), (0.01, y1 + 0.45 + rise, front + 0.1), (-0.01, y1 + 0.45 + rise, front + 0.1)], TEMPLE[2], "stone", 8, 4, 0.03, seed, (0, 0, 1)))
    out.append(ring_of(0.62, (0, y1 + 1.35, front + 0.16), 0.09, TEMPLE[1], seed, 0, 2 * math.pi, 16))
    for q in out[-1:]:
        q.matter = "stone"
    for s in (-1, 1):
        out.append(log((s * 5.75, y1 + 0.42, front + 0.35), (0, y1 + 0.75 + rise, front + 0.35), 0.5, 0.85, TEMPLE[0], seed + 104 + s, "stone", rough=0.02, n=6))
        # Its roof, in slabs.
        for i in range(4):
            a, b = i / 4, (i + 1) / 4
            for k, (z0, z1) in enumerate(((front - 1.5, front + 0.1), (front - 3.4, front - 1.55), (front - 5.6, front - 3.45))):
                at = lambda t, z: (s * 5.75 * (1 - t), y1 + 0.55 + (rise + 0.2) * t + 0.02 * ((i + k) % 2), z)
                out.append(flat([at(a, z0), at(b - 0.01, z0), at(b - 0.01, z1), at(a, z1)], TEMPLE[(i + k) % 4], "stone", facing=(0, 1, 0), seed=seed + i))
    # Three arches higher up. Nobody knows what they led to.
    for i, x in enumerate((-4.6, 0, 4.6)):
        out += arch(x, 21.6 + (1.0 if i == 1 else 0), -5.0, 2.6, 4.9 if i == 1 else 4.3, seed + 110 + i, "#6d6478", 1.0)
    out.append(flat([(-9, 9, -12.5), (9, 9, -12.5), (9, 34, -13.5), (-9, 34, -13.5)], CRAG[1], "crag", 8, 8, 0.0, seed, (0, 0, 1)))
    # The mountain it was cut into: close on either side, further back above.
    out += face_of(-14, 14, seed + 200, lambda x, w_, tier: tier == 0 or (tier == 1 and abs(x) < 11) or (tier == 2 and abs(x) < 8))
    # Above the gable.
    out += crag((-3.6, 11, -8.6), 7.5, 6.5, 13, seed + 320) + crag((3.4, 11, -9.4), 8.0, 6.5, 17, seed + 321)
    for s in (-1, 1):
        out += crag((s * 15.2, -0.3, 1.2), 5.6, 7.5, 11.5, seed + 300 + s) + crag((s * 14.0, -0.3, -3.8), 6.5, 7.5, 19.5, seed + 302 + s) + crag((s * 9.8, 8, -8.4), 6.5, 6.5, 17, seed + 304 + s)
        out += crag((s * 12.9, -0.2, 4.6), 2.4, 2.2, 2.0, seed + 306 + s) + crag((s * 14.6, -0.2, 5.6), 3.0, 2.6, 3.4, seed + 308 + s)
        out += [bush((s * 15.0, 11.9, 1.4), 1.5, seed + 310), bush((s * 13.6, 19.8, -2.6), 1.7, seed + 312 + s), bush((s * 11.6, H + 2.6, -1.2), 1.0, seed + 314 + s), bush((s * 13.2, 1.0, 6.0), 0.9, seed + 316 + s)]
        out += poplar((s * 16.6, 0, 6.4), 7.2, seed + 320 + s)
    # Grass and ivy have begun on the roofs.
    for i in range(7):
        x = r.uniform(5.9, W - 0.4) * r.choice([-1, 1])
        out.append(leaves((x, H + 2.25, r.uniform(-1.2, 3.9)), 0.4, 24, GREENS, seed + 330 + i, squash=0.5))
    return out


# --- round the guilds, and far off -------------------------------------------------------------


def guild_wall(half=3, seed=2000):
    """Round a guild's court, low enough to look over from up here. `half`: of its length."""
    out = courses(-half, half, 0, 1.75, 0.55, PALE, seed, 1.15, 0.6, rough=0.02)
    out = [q.put((0, 0, 0.27)) for q in out]
    out.append(flat([(-half, 0, -0.27), (half, 0, -0.27), (half, 1.75, -0.27), (-half, 1.75, -0.27)], PALE[2], "stone", 4, 2, 0.02, seed, (0, 0, -1)))
    out += beam(-half, half, 1.75, 1.98, -0.42, 0.42, seed + 9, PALE, 1.4, cut=0.05)
    return out


def guild_post(seed=2100):
    """Where two walls meet."""
    return [hewn(1.0, 1.0, 2.3, PALE[1], seed, cut=0.08, rough=0.02, n=4).put((0, 1.15, 0)),
            hewn(1.3, 1.3, 0.3, PALE[3], seed + 1, cut=0.07).put((0, 2.42, 0)),
            hewn(0.9, 0.9, 0.5, PALE[0], seed + 2, cut=0.1, taper=0.75).put((0, 2.8, 0))]


def bent_arch(wide, high, foot, n, thick, deep, seed):
    """Stones bent along an arch over the origin, so that they meet, and a larger one at the top."""
    out = []
    fine = np.linspace(0, math.pi, 400)
    way = np.concatenate([[0], np.cumsum(np.hypot(np.diff(np.cos(fine) * wide), np.diff(np.sin(fine) * high)))])
    each = way[-1] / n
    for i in range(n):
        key = i == n // 2
        q = hewn(each - 0.03, thick * (1.19 if key else 1), deep * (1.35 if key else 1), PALE[3 if key else (i * 2) % 5], seed + i, cut=0.05, rough=0.014)
        a = np.interp((i + 0.5) * each + q.p[:, 0], way, fine)
        ahead = np.stack([-np.sin(a) * wide, np.cos(a) * high], 1)
        ahead /= np.linalg.norm(ahead, axis=1)[:, None]
        out_ = np.stack([ahead[:, 1], -ahead[:, 0]], 1)
        up = q.p[:, 1:2] + (0.08 if key else 0)
        at = np.stack([np.cos(a) * wide, foot + np.sin(a) * high], 1) + out_ * up
        q.p = np.concatenate([at, q.p[:, 2:]], 1)
        q.n = np.concatenate([ahead * q.n[:, :1] + out_ * q.n[:, 1:2], q.n[:, 2:]], 1)
        q.tri = right_way(q.p, q.tri, q.n)
        out.append(q)
    return out


def pier(x, half, deep, high, seed):
    """Blocks on each other, in turn a little wider and narrower, none quite straight."""
    r = np.random.default_rng(seed)
    out = []
    for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, 0, high, 0.72)))):
        k = 0.06 if i == 0 else -0.05 * (i % 2)
        out.append(hewn(2 * half + 2 * k, 2 * deep + 2 * k, b - a - 0.02, PALE[(i * 2 + seed) % 5], seed + 10 * i, cut=0.07, rough=0.02).put((x + r.normal() * 0.015, (a + b) / 2, 0), (0, r.normal() * 0.02, 0)))
    return out


def ivy(x, y, z, high, seed):
    """It climbs a wall from below, thinner and thinner."""
    r = np.random.default_rng(seed)
    n = max(2, round(high / 0.6))
    return [leaves((x + r.normal() * 0.22 + 0.12 * i * (-1) ** seed, y + high * (i + 0.3) / n, z), 0.46 - 0.24 * i / n, 26, GREENS, seed + i) for i in range(n)]


def guild_gate(seed=2200):
    """The way in: an arch 4.4 wide between two piers."""
    out = []
    for s in (-1, 1):
        out += pier(s * 2.75, 0.55, 0.55, 3.3, seed + 40 + s)
        out.append(hewn(1.35, 1.35, 0.32, PALE[3], seed + 4 + s, cut=0.07).put((s * 2.75, 3.42, 0)))
    return out + bent_arch(2.55, 1.6, 3.62, 11, 0.86, 0.68, seed + 10)


def fire_bowl(seed):
    """What burns on a gate: an iron bowl beaten out by hand on three short legs, coals heaped in it. The flame is the game's."""
    r = np.random.default_rng(seed)
    bowl = lathe([(0, 0.2), (0.2, 0.22), (0.4, 0.36), (0.53, 0.6), (0.6, 0.62), (0.61, 0.7), (0.55, 0.72), (0.5, 0.68), (0.4, 0.5), (0, 0.44)], "#625b60", "iron", seed, 22, 0.012)
    a = np.arctan2(bowl.p[:, 2], bowl.p[:, 0])
    bowl.p[:, [0, 2]] *= (1 + 0.03 * np.sin(2 * a + seed) + 0.018 * np.sin(5 * a))[:, None]
    bowl.p[:, 1] += np.clip((bowl.p[:, 1] - 0.4) / 0.3, 0, 1) * (0.02 * np.sin(2 * a + 1) + 0.012 * np.sin(5 * a + seed))
    out = [bowl]
    # Hottest in the middle, dull red where the iron takes the heat.
    bed = lathe([(0.5, 0.58), (0.36, 0.61), (0.2, 0.63), (0, 0.64)], "#ffffff", "glow", seed + 1, 18, 0.01)
    heat = np.clip(1.05 - np.hypot(bed.p[:, 0], bed.p[:, 2]) / 0.5 + 0.4 * noise(bed.p * 6, seed), 0, 1)[:, None]
    bed.color = linear("#8a2408") * (1 - heat) + linear("#ff9a34") * heat
    out.append(bed)
    for i in range(11):
        far, a = (0.21, i * 1.57) if i < 4 else (0.4, i * 0.898)
        s = r.uniform(0.11, 0.17)
        out.append(hewn(s, s * 0.8, s * 1.5, ["#3a2823", "#2e201d", "#4a3731"][i % 3], seed + 2 + i, "plain", cut=0.035, rough=0.02).put(rot=(r.uniform(1.1, 1.9), r.uniform(0, 6.3), 0)).put((math.cos(a) * far, 0.665, math.sin(a) * far)))
    for i in range(3):
        a = i * 2.094 + 0.5
        at = lambda far, y, a=a: (math.cos(a) * far, y, math.sin(a) * far)
        out += [log(at(0.56, 0.62), at(0.36, 0.2), 0.08, 0.06, IRON, seed + 20 + i, "iron", rough=0.004), log(at(0.36, 0.24), at(0.5, 0), 0.08, 0.06, IRON, seed + 24 + i, "iron", rough=0.004)]
    return out


def city_gate(seed=2600):
    """Through the city's wall to the streets outside: as wide as a stretch of the wall, its piers no higher than two
    people, so that they do not hide the way."""
    out = []
    for s in (-1, 1):
        out += pier(s * 3.4, 0.65, 1.3, 3.5, seed + 40 + s)
        out.append(hewn(1.6, 2.9, 0.36, PALE[3], seed + 4 + s, cut=0.08).put((s * 3.4, 3.65, 0)))
        out += [q.put((s * 3.4, 3.82, 0.75)) for q in fire_bowl(seed + 60 + 30 * s)]
    return out + bent_arch(3.3, 2.3, 3.85, 15, 0.95, 1.5, seed + 10)


def rampart_shade():
    """A stretch the sun only grazes: its front counts as turned away, or light and shade would lie on it in blotches."""
    out = rampart_near()
    for q in out:
        front = q.n[:, 2] > 0.5
        q.n[front] = unit(q.n[front] * [0.25, 0.25, 1] + [0.45, 0, 0])
    return out


def rampart_near(seed=2650):
    """The wall on the camera's side of the city: half as high, or it would hide the guilds' courts behind it."""
    out = courses(-4, 4, 0, 3.55, 0.6, PALE, seed, 1.5, 0.85, rough=0.03)
    out += [q.put((0, 0, 1.0)) for q in boxed((8, 3.6, 1.0), PALE[1], (0, 1.8, -2.0), "stone")]
    return out + wall_top(-4, 4, 3.7, seed + 20) + ivy(-2.2, 0, 0.05, 2.6, seed + 200) + ivy(2.9, 0, 0.05, 1.1, seed + 211)


def rampart_low(seed=2700, side=-1, tops=(3.6, 4.4, 5.3, 6.2)):
    """The wall's last stretch before that gate steps down towards it, on the left (`side` -1)
    or on the right: at its full height it would hide the way."""
    out = []
    for i, top in enumerate(tops):
        a = -side * (2 * i - 3) - 1
        out += courses(a, a + 2, 0, top - 0.05, 0.6, PALE, seed + i, 1.5, 0.85, rough=0.03)
        out += [q.put((a + 1, 0, 1.0)) for q in boxed((2, top, 1.0), PALE[1], (0, top / 2, -2.0), "stone")]
        out += wall_top(a, a + 2, top + 0.1, seed + 20 + 90 * i)
    return out


def toll_bar(seed=2800):
    """Where the city ends and its suburbs begin: a painted bar beside the gate, open. It turns on an iron pin between two
    posts let into a stone; the weight at its short end keeps it up, and whoever shuts it pulls it down by its rope.
    Its foot at the origin; down, it would lie towards -x."""
    out = [hewn(0.95, 0.95, 0.34, PALE[2], seed, cut=0.07, rough=0.02).put((0, 0.15, 0))]
    out += [log((0, 0.2, s * 0.25), (0, 1.95, s * 0.25), 0.24, 0.17, TIMBER[s], seed + 2 + s, rough=0.012, n=4) for s in (-1, 1)]
    out += [log((0, 0.86, s * 0.34), (0, 0.98, s * 0.34), 0.28, 0.04, IRON, seed + 5 + s, "iron", rough=0.003) for s in (-1, 1)]
    lean = math.radians(79)
    along = lambda t, z=0.0: (-math.cos(lean) * t, 1.62 + math.sin(lean) * t, z)
    # Thinner towards its end, in the city's two colours.
    for i in range(7):
        w = 0.21 - 0.012 * i
        out.append(log(along(-0.95 if i == 0 else 0.7 * i - 0.1), along(0.7 * i + 0.6), w, w, ["#a83f38", "#d9a63e"][i % 2], seed + 8 + i, rough=0.005))
    out += [log(along(4.8), along(4.88), 0.2, 0.2, IRON, seed + 16, "iron", rough=0.003)]
    out.append(log((0, 1.62, -0.4), (0, 1.62, 0.4), 0.1, 0.1, IRON, seed + 17, "iron", rough=0.003))
    # The weight, in two bands of iron.
    out.append(log(along(-1.12), along(-0.62), 0.46, 0.3, PALE[4], seed + 18, "stone", cut=0.06, rough=0.012))
    out += [log(along(t - 0.035), along(t + 0.035), 0.49, 0.33, IRON, seed + 20 + i, "iron", rough=0.003) for i, t in enumerate((-1.0, -0.74))]
    # The rope hangs from the bar's end to a hook on the post, and what is left of it hangs there in a coil.
    x, y, _ = along(4.7)
    out.append(rope([(x, y, 0.1), (x + 0.12, y - 1.6, 0.36), (-0.32, 2.5, 0.44), (-0.1, 1.32, 0.4)], 0.028, "#cdb48a", seed + 24, 0, "wood", 16, 5))
    out.append(log((-0.02, 1.3, 0.32), (-0.02, 1.36, 0.47), 0.05, 0.05, IRON, seed + 25, "iron", rough=0.002))
    out += [rope([(0.02 + 0.15 * math.sin(u) * k, 1.1 - 0.24 * math.cos(u) * k, 0.4 + 0.02 * i) for u in np.linspace(math.pi, 3 * math.pi, 9)], 0.028, "#cdb48a", seed + 26 + i, 0, "wood", 14, 5) for i, k in enumerate((1, 0.86))]
    return out


def far_house(w, d, e, t, seed):
    """One of them: a finished house from further off. Broader slates, a few timbers, windows on the side one sees."""
    r = np.random.default_rng(seed)
    tiles = [CLAY, OCHRE, GREY, MOSSY, WINE, CLAY][int(r.integers(6))]
    plaster = ["#f1e3c6", "#ead9bf", "#efdcb8"][int(r.integers(3))]
    X, Z, over = w / 2, d / 2, 0.4
    slope = (t - e) / Z
    out = [flat([(-X, 0, Z), (X, 0, Z), (X, e, Z), (-X, e, Z)], plaster, "plaster", 4, 3, 0, seed, (0, 0, 1), 0.1)]
    out += boxed((w + 0.14, 0.7, 0.12), pick(r, PALE), (0, 0.35, Z), "stone")
    for y in (e - 0.12, e * 0.5):
        out += boxed((w + 0.14, 0.2, 0.12), pick(r, TIMBER), (0, y, Z), "wood")
    for x in (-X, -X * 0.34, X * 0.34, X):
        out += boxed((0.19, e, 0.14), pick(r, TIMBER), (x, e / 2, Z), "wood")
    for x in (-X * 0.67, 0, X * 0.67):
        glows = r.random() < 0.3
        out += boxed((0.72, 0.9, 0.1), TIMBER[1], (x, e * 0.76, Z + 0.02), "wood")
        out += boxed((0.5, 0.68, 0.1), "#ffce7a" if glows else "#5a6788", (x, e * 0.76, Z + 0.04), "glow" if glows else "plain")
    for s in (-1, 1):
        out.append(flat([(s * X, 0, -Z), (s * X, 0, Z), (s * X, e, Z), (s * X, e, -Z)], plaster, "plaster", 2, 3, 0, seed, (s, 0, 0), 0.1))
        out.append(flat([(s * X, e, -Z), (s * X, e, Z), (s * X, t, 0.01), (s * X, t, -0.01)], plaster, "plaster", facing=(s, 0, 0)))
        out += boxed((0.12, 0.2, d), TIMBER[0], (s * X, e - 0.1, 0), "wood") + boxed((0.12, t, 0.18), TIMBER[1], (s * X, t / 2, 0), "wood")
        out += roof(-X - over, X + over, (s * (Z + over), e - over * slope), (0, t + 0.06), tiles, seed + s, 0.14, 0.6, 0.62)
        for q in (-1, 1):
            out.append(log((q * (X + over), e - over * slope - 0.05, s * (Z + over)), (q * (X + over), t, 0), 0.17, 0.1, TIMBER[2], seed + s + q))
    out += ridge_caps(-X - over, X + over, t + 0.08, 0, tiles[:3], seed, 0.14)
    x, z = X * r.choice([-0.5, 0.5]), -0.45
    return out + boxed((0.75, 2.1, 0.75), pick(r, ["#b08476", "#a37a6c", "#a88172"]), (x, t, z), "stone") + boxed((0.95, 0.2, 0.95), PALE[0], (x, t + 1.1, z), "stone")


def far_roofs(seed):
    """Streets where nobody of the party ever goes, 24 by 18."""
    r = np.random.default_rng(seed)
    out = []
    for z in (-6.3, 0, 6.3):
        x = -12 + r.uniform(0, 1.5)
        while x < 9:
            w, d, e = r.uniform(4.6, 7.2), r.uniform(4.2, 5.2), r.uniform(3.4, 5.0)
            one = far_house(w, d, e, e + r.uniform(2.1, 2.9), seed + 10 * len(out))
            at, turned = (x + w / 2, 0, z + r.uniform(-0.5, 0.5)), (0, r.uniform(-0.12, 0.12), 0)
            out += [k.put(at, turned) for k in one]
            x += w + r.uniform(0.9, 2.2)
            if r.random() < 0.4:
                out.append(leaves((x - 0.8, 1.3, z + 1.6), 1.3, 40, GREENS, seed + len(out)))
    return out


THINGS = {
    "cliff": cliff_gate,
    "cliff-a": lambda: cliff(301),
    "cliff-b": lambda: cliff(409),
    "guild-wall": guild_wall,
    "guild-wall-short": lambda: guild_wall(1.5, 2050),
    "guild-post": guild_post,
    "guild-gate": guild_gate,
    "city-gate": city_gate,
    "rampart-shade": rampart_shade,
    "rampart-near": rampart_near,
    "rampart-low": rampart_low,
    "rampart-low-right": lambda: rampart_low(side=1),
    "toll-bar": toll_bar,
    "far-roofs-a": lambda: far_roofs(2300),
    "far-roofs-b": lambda: far_roofs(2400),
}

if __name__ == "__main__":
    # The mountain is higher than a house: steps twice as coarse, or its numbers do not fit.
    main(THINGS, "city", STEPS * ([0.5] * 3 + [1] * 8), lambda name, q: seen(name, q, 12 if name.startswith("far") else None))
