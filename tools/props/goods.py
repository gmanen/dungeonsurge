"""What is for sale on the market and stands about in the city: things that grew, were blown, bound or filled by hand.

No two are alike: whatever is asked for with another `seed` has another size, lean and shade. They are seen from a few
steps away beside people, so they are round where they are round, and hold their finer drawing in their colours.
"""

import math

import numpy as np

from shapes import Piece, linear, noise, rope, smooth_normals, unit

WOOD = ["#b07f50", "#a07046", "#bd8f60", "#94673f"]
STALK = "#7d7a45"
INK = "#6f5a48"


def pick(r, colors):
    return colors[int(r.integers(len(colors)))]


def skinned(p, rows, cols, color, matter="plain", around=True, out=None):
    """A net of points as a surface: `rows` of `cols`, closed into a ring if `around`. It faces away from `out`."""
    tri = []
    for i in range(rows - 1):
        for j in range(cols if around else cols - 1):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            tri += [(a, a + cols, b + cols), (a, b + cols, b)]
    tri = np.array(tri)
    # The ends of a round thing are points: a triangle there has no size.
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    tri = tri[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9]
    n = smooth_normals(p, tri)
    if np.einsum("ij,ij->i", n, p - (p.mean(0) if out is None else np.array(out))).sum() < 0:
        tri, n = tri[:, ::-1], -n
    return Piece(matter, p, tri, color, normal=n)


def swollen(profile, cols, color, seed, matter="plain", shape=None, uneven=0.05, tone=None):
    """Something round that grew: `profile` is (radius, height) from below, `shape(a, t)` what it is wider by at the
    angle a and the height t, and `tone(p, a, t)` how light it is there."""
    prof = np.array(profile, dtype=float)
    rows = len(prof)
    a = np.tile(np.arange(cols) / cols * 2 * math.pi, rows)
    t = np.repeat(np.linspace(0, 1, rows), cols)
    rad, y = np.repeat(prof[:, 0], cols), np.repeat(prof[:, 1], cols)
    big = prof[:, 0].max()
    k = 1 + (shape(a, t) if shape else 0)
    p = np.stack([np.cos(a) * rad * k, y, np.sin(a) * rad * k], 1)
    p *= 1 + noise(p / big * 1.3 + seed % 89, seed)[:, None] * uneven
    c = linear(color) * (1 + noise(p / big * 2.2 + 5, seed + 1)[:, None] * 0.1)
    if tone is not None:
        c = c * np.asarray(tone(p, a, t)).reshape(len(p), -1)
    return skinned(p, rows, cols, c, matter)


def curve(points, n):
    """(radius, height) along a soft line through a few points."""
    points = np.array(points, dtype=float)
    u = np.linspace(0, len(points) - 1, n)
    i = np.clip(u.astype(int), 0, len(points) - 2)
    f = (u - i)[:, None]
    g = lambda j: points[np.clip(j, 0, len(points) - 1)]
    a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
    q = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f**2 + (3 * b - a - 3 * c + d) * f**3)
    q[:, 0] = np.maximum(q[:, 0], 0)
    return q


def stalk(at, long, thick, seed, lean=0.5, color=STALK):
    r = np.random.default_rng(seed)
    a = r.uniform(0, 6.28)
    d = np.array([math.cos(a), 0, math.sin(a)]) * lean * long
    at = np.array(at, dtype=float)
    return rope([at - [0, long * 0.15, 0], at + [0, long * 0.5, 0] + d * 0.3, at + [0, long, 0] + d], thick, color, seed, 0, "plain", 4, 5)


def blade_leaf(at, long, wide, seed, color="#7da04e", way=None):
    """One leaf that lies out from `at`, folded along its middle."""
    r = np.random.default_rng(seed)
    a = r.uniform(0, 6.28) if way is None else way
    d, s = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
    p = []
    for u, w in ((0, 0.12), (0.35, 1), (0.7, 0.8), (1, 0.05)):
        mid = np.array(at) + d * long * u + np.array([0, long * (0.35 * math.sin(u * 2.4)), 0])
        p += [mid - s * wide * w / 2 + [0, wide * 0.18 * w, 0], mid, mid + s * wide * w / 2 + [0, wide * 0.18 * w, 0]]
    p = np.array(p)
    c = np.tile(linear(color), (12, 1)) * np.tile([0.92, 1.18, 1.0], 4)[:, None]
    q = skinned(p, 4, 3, c, "plain", False, np.array(at) - [0, 9, 0])
    return q


# --- what grew ----------------------------------------------------------------------------


def apple(rad, color, seed):
    r = np.random.default_rng(seed)
    wide = r.uniform(0.94, 1.08)
    prof = curve([(0, -0.7), (0.42, -0.8), (0.86, -0.42), (1.0, 0.12), (0.8, 0.64), (0.4, 0.8), (0.0, 0.52)], 9) * [rad * wide, rad]
    side = r.uniform(0, 6.28)
    gold = linear("#efc25e") / linear(color)
    def tone(p, a, t):
        k = np.clip(np.cos(a - side) * 0.7 + (t > 0.86) * 0.5 - 0.15 + noise(p / rad * 3, seed) * 0.3, 0, 1)[:, None] * 0.75
        return (1 - k) + gold * k
    out = [swollen(prof, 11, color, seed, tone=tone), stalk((0, rad * 0.55, 0), rad * 0.6, rad * 0.07, seed + 1, color="#6b4d30")]
    return out + ([blade_leaf((0, rad * 0.8, 0), rad * 1.0, rad * 0.5, seed + 2)] if r.random() < 0.3 else [])


def pear(rad, color, seed):
    prof = curve([(0, -0.85), (0.5, -0.84), (0.97, -0.38), (0.94, 0.15), (0.62, 0.7), (0.42, 1.12), (0.0, 1.32)], 10) * rad
    red = linear("#dd8a4c") / linear(color)
    r = np.random.default_rng(seed)
    side = r.uniform(0, 6.28)
    def tone(p, a, t):
        k = np.clip(np.cos(a - side) - 0.35, 0, 1)[:, None] * 0.8
        return (1 - k) + red * k
    return [swollen(prof, 11, color, seed, tone=tone, uneven=0.09), stalk((0, rad * 1.2, 0), rad * 0.55, rad * 0.07, seed + 1, 0.7, "#6b4d30")]


def onion(rad, color, seed):
    prof = curve([(0, -0.72), (0.6, -0.7), (1.0, -0.1), (0.72, 0.5), (0.2, 0.85), (0.1, 1.25)], 9) * rad
    return [swollen(prof, 14, color, seed, tone=lambda p, a, t: 1 + 0.13 * np.sin(a * 7) * np.sin(t * math.pi), uneven=0.07)]


def pumpkin(rad, color, seed):
    """Ribs, some broader than others, drawn in where the stalk sits."""
    r = np.random.default_rng(seed)
    many = int(r.integers(8, 11))
    cols = many * 4
    # Each rib has its own width.
    edge = np.concatenate([[0], np.cumsum(r.uniform(0.75, 1.25, many))])
    edge = edge / edge[-1] * 2 * math.pi
    def rib(a):
        i = np.clip(np.searchsorted(edge, a % (2 * math.pi) + 1e-9) - 1, 0, many - 1)
        return np.abs(np.sin((a % (2 * math.pi) - edge[i]) / (edge[i + 1] - edge[i]) * math.pi)) ** 0.6
    prof = curve([(0, -0.6), (0.5, -0.68), (0.92, -0.36), (1.0, 0.05), (0.84, 0.46), (0.45, 0.66), (0.12, 0.5), (0, 0.46)], 11) * [rad, rad * r.uniform(0.92, 1.12)]
    green = linear("#a9a650") / linear(color)
    def tone(p, a, t):
        k = np.clip((t - 0.8) * 3 + noise(p / rad * 2, seed) * 0.15, 0, 0.55)[:, None]
        return (0.62 + 0.45 * rib(a))[:, None] * ((1 - k) + green * k)
    body = swollen(prof, cols, color, seed, shape=lambda a, t: 0.15 * (rib(a) - 0.75) * np.clip(np.sin(t * math.pi), 0, 1) ** 0.5, tone=tone)
    way = r.uniform(0, 6.28)
    d = np.array([math.cos(way), 0, math.sin(way)]) * rad
    top = rad * 0.45
    stem = rope([(0, top, 0), (d[0] * 0.03, top + rad * 0.24, d[2] * 0.03), (d[0] * 0.2, top + rad * 0.44, d[2] * 0.2)], rad * 0.095, "#7f8a4c", seed + 1, 0.3, "plain", 6, 7)
    stem.p[:7] = [0, top, 0] + (stem.p[:7] - [0, top, 0]) * [1.9, 1, 1.9]
    return [body, stem]


def cabbage(rad, color, seed):
    """A tight head, and round it the leaves that stood open: cupped, with pale ribs and a wavy rim."""
    r = np.random.default_rng(seed)
    pale = linear("#cfe08e") / linear(color)
    def veined(a, t, spread):
        """Pale along the middle of a leaf and out along its veins."""
        k = 0.8 * np.clip(1 - np.abs(a) / 0.13, 0, 1) * (1 - t * 0.7) + 0.3 * np.clip(np.cos(np.abs(a) * 9 - t * 7), 0, 1) ** 5
        return np.clip(k, 0, 0.85)[:, None]
    head = swollen(curve([(0, -0.75), (0.62, -0.62), (0.9, -0.05), (0.74, 0.55), (0, 0.84)], 7) * rad, 12, color, seed,
                   tone=lambda p, a, t: (1 - 0.34 * (np.abs(np.sin(a * 1.0 + 0.7 * np.sin(t * 5))) < 0.2)[:, None] * (t < 0.97)[:, None]) * (1 + (pale - 1) * 0.35))
    out = [head]
    many = int(r.integers(6, 9))
    turn = r.uniform(0, 6.28)
    for i in range(many):
        # Two rounds of them: the outer ones lie further open and are darker.
        outer = i % 2
        way = turn + i / many * 2 * math.pi + r.normal() * 0.14
        rows, cols = 6, 7
        t, a = (q.ravel() for q in np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, cols), indexing="ij"))
        up = r.uniform(0.42, 0.74) - 0.22 * outer
        # Up along the head from its foot, wide in the middle; what is outside bends away from it.
        lat = -1.25 + t * (1.25 + up * 1.15) * (1 - 0.13 * a * a)
        wide = 0.98 * np.sin(np.clip(t * 0.74 + 0.16, 0, 1) * math.pi) ** 0.6 * r.uniform(0.9, 1.15)
        open_ = 0.93 + 0.08 * outer + (0.03 + 0.24 * outer) * t**3 + 0.06 * np.abs(a) ** 2
        ruffle = 0.075 * np.sin(a * 8 + r.uniform(0, 6)) * np.clip(t * 1.5 - 0.6 + np.abs(a) * 0.4, 0, 1)
        k = (open_ + ruffle) * rad
        w = way + a * wide
        p = np.stack([np.cos(lat) * np.cos(w) * k, np.sin(lat) * k * 0.9, np.cos(lat) * np.sin(w) * k], 1)
        v = veined(a * wide / 0.72, t, wide)
        c = linear(color) * (0.95 - 0.2 * outer + r.normal() * 0.05) * ((1 - v) + pale * v)
        # The rim catches the light.
        c = c * (1 + 0.16 * np.clip(t * 4 - 3, 0, 1))[:, None]
        q = skinned(p, rows, cols, c, "plain", False, (0, 0, 0))
        out.append(q)
        # Its inside, where it stands off the head.
        far = np.arange(len(q.tri))[(t[q.tri].min(1) > 0.55)]
        out.append(Piece("plain", p - q.n * rad * 0.02, q.tri[far][:, ::-1], c * 1.12, normal=-q.n))
    return out


def mushroom(rad, color, seed):
    r = np.random.default_rng(seed)
    cap = swollen(curve([(0.2, -0.05), (0.7, -0.12), (1.0, 0.0), (0.85, 0.42), (0.45, 0.68), (0, 0.74)], 8) * rad, 11, color, seed, uneven=0.1,
                  tone=lambda p, a, t: np.where(t[:, None] < 0.25, linear("#efe3c4") / linear(color) * 0.8, 1 + 0.12 * (t[:, None] - 0.5)))
    stem = rope([(0, rad * 0.05, 0), (rad * 0.05, -rad * 0.4, 0), (r.normal() * rad * 0.15, -rad * 0.85, 0)], rad * 0.3, "#efe3c8", seed, 0, "plain", 5, 7)
    end = skinned(np.concatenate([stem.p[-7:], np.tile(stem.p[-7:].mean(0), (7, 1))]), 2, 7, linear("#d9c9a6"), out=(0, 0, 0))
    return [cap, stem, end]


def yarn(rad, color, seed):
    """A ball of wool, wound every way."""
    r = np.random.default_rng(seed)
    out = [swollen(curve([(0, -0.93), (0.7, -0.65), (0.94, 0), (0.7, 0.65), (0, 0.93)], 7) * rad, 11, color, seed, uneven=0.04, tone=lambda p, a, t: 0.8 * np.ones((len(p), 1)))]
    for i in range(6):
        t = np.linspace(0, 2 * math.pi, 9)
        off = r.uniform(-0.5, 0.5)
        k = math.sqrt(1 - off * off)
        q = rope(np.stack([np.cos(t) * k, np.full(9, off), np.sin(t) * k], 1) * rad * 0.96, rad * 0.085, color, seed + i, 0, "plain", 15, 4)
        q.color = q.color * r.uniform(0.95, 1.2)
        out.append(q.put(rot=tuple(r.uniform(0, 3.1, 3))))
    return out


def loaf(rad, color, seed):
    """Baked round, cut crosswise before it went into the oven."""
    white = linear("#f0d9a4") / linear(color)
    def tone(p, a, t):
        k = (np.minimum(np.abs(p[:, 0]), np.abs(p[:, 2])) < rad * 0.13) & (t > 0.55)
        return (1 - k[:, None]) + white * k[:, None]
    return [swollen(curve([(0, -0.4), (0.8, -0.38), (1, -0.05), (0.75, 0.4), (0, 0.58)], 9) * rad, 16, color, seed, tone=tone)]


# --- a heap of them -----------------------------------------------------------------------


def lying(make, w, d, many, sizes, colors, seed, floor=0.0, tip=0.5):
    """`many` things in a box w by d, as they came to lie when they were tipped into it: large and small, on each other.

    `make(rad, color, seed)` makes one round the origin, `tip` is how far it may have rolled over.
    """
    r = np.random.default_rng(seed)
    out, there = [], []
    sizes = sorted((r.uniform(*sizes) for _ in range(many)), reverse=True)
    for i, rad in enumerate(sizes):
        best = None
        for _ in range(70):
            x, z = r.uniform(-1, 1) * max(0, w / 2 - rad * 1.02), r.uniform(-1, 1) * max(0, d / 2 - rad * 1.02)
            y = floor + rad * 0.72
            for (a, b, c, s) in there:
                near = ((x - a) ** 2 + (z - c) ** 2) / ((rad + s) * 0.95) ** 2
                if near < 1:
                    y = max(y, b + (rad + s) * 0.8 * math.sqrt(1 - near))
            if best is None or y + r.uniform(0, rad * 0.25) < best[1]:
                best = (x, y, z)
        there.append((*best, rad))
        for q in make(rad, pick(r, colors), seed + 37 * i + 1):
            out.append(q.put(rot=(r.normal() * 0 + tip * math.sin(i * 2.4 + seed), r.uniform(0, 0.001), tip * math.cos(i * 3.7 + seed))).put(best, (0, (i * 2.399 + seed) % 6.28, 0)))
    return out


# --- what was made ------------------------------------------------------------------------

GLASS = "#b9cfd0"
# round, with a long neck; tall; broad-shouldered; a drop.
BOTTLES = [
    [(0.07, 0), (0.105, 0.03), (0.12, 0.095), (0.09, 0.16), (0.04, 0.2), (0.032, 0.25), (0.033, 0.31)],
    [(0.066, 0), (0.078, 0.02), (0.08, 0.12), (0.074, 0.21), (0.036, 0.25), (0.031, 0.29), (0.033, 0.335)],
    [(0.082, 0), (0.1, 0.02), (0.102, 0.09), (0.096, 0.145), (0.044, 0.175), (0.04, 0.2), (0.043, 0.235)],
    [(0.085, 0), (0.118, 0.035), (0.108, 0.09), (0.07, 0.16), (0.042, 0.22), (0.034, 0.26), (0.036, 0.3)],
]
# What the liquids of the city look like through glass, by the bright colour that vats and signs have.
CALM = {"#e8566a": "#9d4650", "#58b7e6": "#4c7f98", "#7fd06a": "#74904f", "#c58be8": "#83699a", "#f3b84a": "#c08d42"}


def bottle(color, seed, s=1.0):
    """Glass, filled to somewhere, with one light on its shoulder, a cork and a cord."""
    r = np.random.default_rng(seed * 7 + 3)
    color = CALM.get(color, color)
    line = curve(np.array(BOTTLES[int(r.integers(len(BOTTLES)))]) * r.uniform(0.94, 1.06), 15) * s
    y0, y1 = line[0, 1], line[-1, 1]
    level = y0 + (y1 - y0) * r.uniform(0.44, 0.66)
    at = lambda y: float(np.interp(y, line[:, 1], line[:, 0]))
    low, high = line[line[:, 1] < level - 0.004 * s], line[line[:, 1] > level + 0.004 * s]
    cols = 14
    # Light gathers in what it falls through: at the foot on the side away from the sun it is lightest.
    def lit(p, a, t):
        return 0.72 + 0.62 * np.clip(-np.sin(a) * 0.5 + 0.5, 0, 1)[:, None] * np.clip(1 - t, 0, 1)[:, None] + 0.12 * np.cos(a)[:, None]
    out = [swollen(np.concatenate([[(0, y0)], low, [(at(level), level)]]), cols, color, seed, uneven=0, tone=lit)]
    pale = linear(GLASS) * 0.42 + linear(color) * 0.3
    empty = swollen(np.concatenate([[(at(level), level)], high]), cols, GLASS, seed, uneven=0)
    empty.color = np.tile(pale, (len(empty.p), 1)) * (0.9 + 0.2 * (empty.p[:, 1:2] - level) / (y1 - level))
    # The liquid's edge, a lighter ring.
    empty.color[:cols] = linear(color) * 0.7 + linear("#f6eeda") * 0.3
    out.append(empty)
    top = line[-1, 0]
    out.append(swollen([(top, y1 - 0.012 * s), (top * 1.42, y1 - 0.008 * s), (top * 1.42, y1 + 0.008 * s), (top * 0.9, y1 + 0.012 * s)], cols, GLASS, seed, uneven=0))
    lean = r.uniform(-0.12, 0.12)
    out.append(swollen([(top * 0.85, 0), (top * 1.0, 0.045 * s), (top * 0.9, 0.055 * s), (0, 0.057 * s)], 9, WOOD[seed % 4], seed, uneven=0.08).put((0, y1, 0), (lean, 0, lean)))
    # One light: a thin bow along its shoulder, on the side of the sun, that thins out at both ends.
    n = 7
    u = np.linspace(0, 1, n)
    wide = line[np.argmax(line[:, 0]), 1]
    a = 2.15 + 0.3 * u
    mid = max(wide - 0.02 * s, y0 + 0.03 * s) + 0.085 * s * u
    half = 0.0075 * s * np.sin(u * math.pi) ** 0.6 + 0.0006
    p = np.array([(math.cos(w + e * h / at(y)) * (at(y) + 0.003 * s), y, math.sin(w + e * h / at(y)) * (at(y) + 0.003 * s)) for w, y, h in zip(a, mid, half) for e in (-1, 1)])
    out.append(skinned(p, n, 2, np.tile(linear("#fff6e2"), (2 * n, 1)), "plain", False, (0, wide, 0)))
    turn = r.uniform(-0.25, 0.25)
    return [q.put(rot=(0, turn, 0)) for q in out]


def full_sack(seed, s=1.0, color="#cfb58a"):
    """Set down hard: broad at its foot, creased where it was filled, gathered under a cord, its mouth a ruff."""
    r = np.random.default_rng(seed)
    cols, folds = 28, int(r.integers(6, 9))
    prof = curve([(0.27, 0), (0.355, 0.05), (0.375, 0.18), (0.34, 0.34), (0.25, 0.47), (0.1, 0.565), (0.095, 0.595), (0.17, 0.68), (0.19, 0.72)], 17) * s
    lean, turn = r.uniform(0, 6.28), r.uniform(0, 6.28)
    def pull(a, t):
        """How strongly the cord gathers it there."""
        return np.clip((t - 0.2) / 0.5, 0, 1) ** 1.5
    def shape(a, t):
        wave = np.sin(a * folds + turn + 1.1 * np.sin(a * 2)) * 0.21 * pull(a, t)
        sag = 0.05 * np.sin(a * 3 + turn) * np.clip(1 - t * 1.6, 0, 1)
        return wave + sag
    def tone(p, a, t):
        wave = np.sin(a * folds + turn + 1.1 * np.sin(a * 2))
        crease = np.clip(noise(p / s * [5, 13, 5], seed + 3), 0, 1) * np.clip(1 - t, 0, 1)
        # Where it was sewn shut.
        crease = np.maximum(crease, (np.abs(np.sin((a - turn) / 2)) < 0.07) * 0.6 * (t < 0.8))
        return (1 + 0.3 * wave * pull(a, t) ** 0.6 - 0.55 * crease - 0.12 * np.clip(0.12 - t, 0, 1) * 8)[:, None]
    body = swollen(prof, cols, color, seed, "cloth", shape, 0.09, tone)
    drift = np.clip(body.p[:, 1] / s, 0, 1) ** 2 * 0.13 * s
    body.p[:, 0] += math.cos(lean) * drift
    body.p[:, 2] += math.sin(lean) * drift
    # The mouth's inside.
    rim = body.p[-cols:]
    mouth = skinned(np.concatenate([rim, rim.mean(0) + (rim - rim.mean(0)) * 0.35 - [0, 0.09 * s, 0]]), 2, cols, linear(color) * 0.6, "cloth", out=rim.mean(0) - [0, 9, 0])
    k = 0.58 * s
    d = np.clip(k / s, 0, 1) ** 2 * 0.13 * s
    c = np.array([math.cos(lean) * d, k, math.sin(lean) * d])
    ring = [c + [math.cos(t) * 0.108 * s, 0.012 * s * math.sin(t * 2), math.sin(t) * 0.108 * s] for t in np.linspace(0, 2 * math.pi, 11)]
    e = lean + 1.2
    f = np.array([math.cos(e), 0, math.sin(e)]) * s
    end = [c + f * 0.11, c + f * 0.19 - [0, 0.04 * s, 0], c + f * 0.22 - [0, 0.15 * s, 0]]
    return [body, mouth, rope(ring, 0.019 * s, "#8a6a44", seed, 0.15, "wood", 18, 5), rope(end, 0.014 * s, "#8a6a44", seed + 1, 0.15, "wood", 6, 5)]


def staved(prof, seed, staves=14, colors=WOOD, hoops=(), iron="#5a5560", uneven=0.012, inside=0.0):
    """A cask: staves bent along `prof` ((radius, height) from below), each of its own wood, with a joint between them, and
    `hoops` (height, breadth) round it. `inside`: how far down one looks into it."""
    r = np.random.default_rng(seed)
    prof = curve(prof, 8)
    out = []
    edge = np.concatenate([[0], np.cumsum(r.uniform(0.8, 1.2, staves))])
    edge = edge / edge[-1] * 2 * math.pi
    at = lambda y: float(np.interp(y, prof[:, 1], prof[:, 0]))
    for i in range(staves):
        up = r.uniform(-1, 1) * uneven
        rows = prof.copy()
        rows[-1, 1] += up
        u = np.array([0, 0.09, 0.36, 0.64, 0.91, 1.0])
        a = edge[i] + (edge[i + 1] - edge[i]) * u
        dip = np.array([-0.022, 0, 0.004, 0.004, 0, -0.022]) + r.normal() * 0.003
        p = np.array([(math.cos(w) * (rad + k), y, math.sin(w) * (rad + k)) for rad, y in rows for w, k in zip(a, dip)])
        n = np.array([(math.cos(w), 0, math.sin(w)) for _ in rows for w in a])
        c = linear(colors[(i * 3 + seed) % len(colors)]) * r.uniform(0.9, 1.1) * np.tile([0.45, 1.05, 1, 1, 1.05, 0.45], len(rows))[:, None]
        q = skinned(p, len(rows), 6, c, "wood", False, (0, prof[-1, 1] / 2, 0))
        q.n = n
        out.append(q)
        # Its upper end, and what one sees of its inner side.
        rad, y = rows[-1]
        deep = 0.045
        lip = [(rad, y), (rad - deep, y + 0.002)] + ([(at(prof[-1, 1] - inside) - deep, prof[-1, 1] - inside)] if inside else [])
        for (r0, y0), (r1, y1) in zip(lip, lip[1:]):
            p = np.array([(math.cos(w) * k, h, math.sin(w) * k) for k, h in ((r0, y0), (r1, y1)) for w in (a[0], a[2], a[3], a[5])])
            face = (0, y - 9, 0) if y0 < y1 else (math.cos(a[2]) * 9, y1, math.sin(a[2]) * 9)
            out.append(skinned(p, 2, 4, np.tile(linear(colors[(i * 3 + seed) % len(colors)]) * (1.12 if y0 < y1 else 0.7), (8, 1)), "wood", False, face))
    for j, (y, broad) in enumerate(hoops):
        t = np.linspace(0, 2 * math.pi, 31)[:-1]
        rows = [(at(y - broad / 2) + 0.004, y - broad / 2), (at(y - broad / 2) + 0.016, y - broad / 2 + 0.004), (at(y + broad / 2) + 0.016, y + broad / 2 - 0.004), (at(y + broad / 2) + 0.004, y + broad / 2)]
        tilt = r.normal() * 0.006
        p = np.array([(math.cos(w) * k, h + tilt * math.sin(w + j), math.sin(w) * k) for k, h in rows for w in t])
        q = skinned(p, 4, 30, linear(iron) * (1 + noise(p * 9, seed + j)[:, None] * 0.18), "iron")
        out.append(q)
    return out


def cask(seed, s=1.0, top="#7a5238"):
    """A barrel, its head of boards; or, if `top` is no wood, open and full of something of that colour."""
    r = np.random.default_rng(seed)
    wood = top in ("#7a5238",)
    prof = [(0.325, 0), (0.395, 0.26), (0.42, 0.53), (0.395, 0.8), (0.33, 1.05)]
    out = staved(prof, seed, hoops=((0.1, 0.075), (0.3, 0.06), (0.75, 0.06), (0.95, 0.075)), inside=0.11 if wood else 0.13)
    rad, y = 0.325, 0.955 if wood else 0.935
    if wood:
        edge = np.linspace(-rad, rad, 6) + np.concatenate([[0], r.uniform(-0.02, 0.02, 4), [0]])
        for i, (a, b) in enumerate(zip(edge, edge[1:])):
            x = np.linspace(a + 0.004, b - 0.004, 4)
            z = np.sqrt(np.maximum(rad**2 - x**2, 0.0004))
            p = np.array([(v, y - (0.008 if k in (0, 3) else 0), w * e) for k, (v, w) in enumerate(zip(x, z)) for e in (-1, -0.33, 0.33, 1)])
            c = linear(WOOD[(i * 3 + seed) % 4]) * 0.86 * np.repeat([0.6, 1, 1, 0.6], 4)[:, None]
            out.append(skinned(p, 4, 4, c, "wood", False, (0, y - 9, 0)))
    else:
        out.append(water(rad + 0.03, y, top, seed))
    turn = r.uniform(0, 6.28)
    return [q.put(rot=(0, turn, 0)).put(scale=s) for q in out]


def water(rad, y, color, seed, cols=36):
    """A round surface of something liquid, a pale line where it meets its wall."""
    k = np.array([0, 0.45, 0.82, 0.93, 0.965, 1.0])
    p = np.array([(math.cos(t) * rad * q, y, math.sin(t) * rad * q) for q in k for t in np.arange(cols) / cols * 2 * math.pi])
    light = np.repeat([0.9, 0.96, 1.05, 1.1, 1.75, 1.55], cols)[:, None]
    return skinned(p, len(k), cols, linear(color) * light * (1 + noise(p * 3.3 / max(rad, 0.4), seed)[:, None] * 0.14), "plain", out=(0, y - 9, 0))


def pail(seed, wet=False):
    """A bucket of staves, its handle fallen to one side."""
    out = staved([(0.145, 0), (0.17, 0.16), (0.195, 0.33)], seed, 9, hoops=((0.06, 0.035), (0.25, 0.035)), uneven=0.006, inside=0.09 if wet else 0.24)
    out.append(water(0.15 if wet else 0.12, 0.25 if wet else 0.1, "#4f8fae" if wet else "#5d4128", seed, 16))
    return out


def notice(w, h, color, seed, ink=INK):
    """A sheet that hung in the weather: a corner has curled, its edge is not quite straight. Somebody wrote on it, in
    lines nobody can read from here, and on some there is a drawing. It looks along +z, its middle at the origin."""
    r = np.random.default_rng(seed)
    corner, lift = int(r.integers(4)), r.uniform(0.05, 0.11)
    cx, cy = (1 if corner % 2 else -1), (1 if corner == 3 else -1)
    def at(x, y):
        """Where a place on the sheet is, -1 to 1 either way."""
        x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
        k = np.clip((x * cx + y * cy - 0.75) / 1.25, 0, 1)
        z = 0.012 + 0.008 * np.sin(x * 2.2 + seed) + lift * k**1.6 + 0.014 * (1 - y) / 2
        return np.stack([x * w / 2 - cx * k * k * 0.05, y * h / 2 - cy * k * k * 0.04, z], -1)
    y, x = (q.ravel() for q in np.meshgrid(np.linspace(-1, 1, 6), np.linspace(-1, 1, 6), indexing="ij"))
    rag = r.uniform(-1, 1, (36, 2)) * 0.028
    p = at(np.where(np.abs(x) == 1, x + rag[:, 0], x), np.where(np.abs(y) == 1, y + rag[:, 1], y))
    edge = np.maximum(np.abs(x), np.abs(y)) == 1
    tan = linear("#d9b987") / linear(color)
    k = np.where(edge, r.uniform(0.15, 0.6, 36), 0.0)[:, None]
    sheet = skinned(p, 6, 6, linear(color) * ((1 - k) + tan * k), "plain", False, (0, 0, -9))
    P, T = [], []

    def stroke(points, thick):
        points = np.array(points, dtype=float)
        way = unit(np.gradient(points * [w, h], axis=0))
        off = np.stack([-way[:, 1] / w, way[:, 0] / h], 1) * thick
        k = len(P)
        for a, b in zip(at(*(points + off).T), at(*(points - off).T)):
            P.extend([a + [0, 0, 0.005], b + [0, 0, 0.005]])
        for i in range(len(points) - 1):
            a = k + 2 * i
            T.extend([(a, a + 1, a + 3), (a, a + 3, a + 2)])

    top = 0.62
    # A heading, larger, in two or three words.
    x0 = -0.45
    while x0 < 0.35:
        x1 = x0 + r.uniform(0.25, 0.5)
        stroke([(v, top + 0.035 * (-1) ** i) for i, v in enumerate(np.linspace(x0, x1, 4))], 0.013)
        x0 = x1 + 0.13
    drawn = r.random() < 0.4
    if drawn:
        # A thing somebody lost, wants or has seen.
        what, big = int(r.integers(4)), r.uniform(0.85, 1.1)
        ring = lambda x, y, a, b, n=9: [(x + math.cos(v) * a, y + math.sin(v) * b) for v in np.linspace(0, 2 * math.pi, n)]
        things = [
            # A knife, a leaf, a cup, the print of a paw.
            [[(-0.42, 0.0), (0.12, 0.02), (0.44, 0.13), (0.1, 0.17), (-0.42, 0.13)], [(-0.12, -0.07), (-0.13, 0.22)]],
            [[(-0.4, -0.02), (-0.15, 0.24), (0.15, 0.27), (0.42, 0.12), (0.12, -0.05), (-0.18, -0.08), (-0.4, -0.02)], [(-0.55, -0.08), (0.0, 0.1), (0.36, 0.12)]],
            [[(-0.2, 0.3), (-0.15, 0.06), (0.0, 0.0), (0.15, 0.06), (0.2, 0.3)], ring(0, 0.3, 0.2, 0.035), [(0, 0.0), (0, -0.09)], [(-0.13, -0.1), (0.13, -0.1)]],
            [ring(0, 0.02, 0.15, 0.09)] + [ring(x, y, 0.055, 0.055, 6) for x, y in ((-0.22, 0.14), (-0.08, 0.24), (0.08, 0.24), (0.22, 0.14))],
        ][what]
        for line in things:
            stroke([(x * big, 0.08 + (y - 0.08) * big) for x, y in line], 0.008)
    for y0 in np.arange(-0.36 if drawn else 0.32, -0.62, -0.2):
        x0, end = -0.72 + r.uniform(0, 0.06), r.uniform(0.35, 0.74)
        while x0 < end:
            x1 = min(x0 + r.uniform(0.16, 0.5), end + 0.05)
            stroke([(x0, y0 + r.normal() * 0.01), ((x0 + x1) / 2, y0 + r.normal() * 0.025), (x1, y0 + r.normal() * 0.01)], 0.0062)
            x0 = x1 + 0.09
    P, T = np.array(P), np.array(T)
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    T[np.cross(b - a, c - a)[:, 2] < 0] = T[np.cross(b - a, c - a)[:, 2] < 0][:, ::-1]
    lines = Piece("plain", P, T, linear(color) * 0.25 + linear(ink) * 0.75, normal=np.tile([0.0, 0, 1], (len(P), 1)))
    nail = swollen([(0.022, 0), (0.02, 0.012), (0, 0.018)], 7, "#5a5560", seed, "iron", uneven=0).put(rot=(math.pi / 2, 0, 0)).put(tuple(at(0.0, 0.86) + [0, 0, 0.004]))
    return [sheet, lines, nail]


def seal(color, seed, s=1.0):
    """Wax, pressed flat, with two ends of ribbon under it. It looks along +z."""
    r = np.random.default_rng(seed)
    a = r.uniform(0, 6.28)
    wax = swollen([(0.05, 0), (0.054, 0.008), (0.04, 0.015), (0.034, 0.01), (0, 0.011)], 12, color, seed, shape=lambda t, _: 0.13 * np.sin(t * 3 + a) + 0.07 * np.sin(t * 5), uneven=0.05)
    out = [wax.put(rot=(math.pi / 2, 0, 0))]
    for side in (-1, 1):
        x, long = side * 0.018, r.uniform(0.09, 0.13)
        p = np.array([(x - 0.013, 0, 0.002), (x + 0.013, 0, 0.002), (x * 2 - 0.013, -long, 0.006), (x * 2 + 0.013, -long * 0.86, 0.006)])
        out.append(skinned(p, 2, 2, np.tile(linear(color) * 0.8, (4, 1)), "plain", False, (0, 0, -9)))
    return [q.put(scale=s) for q in out]
