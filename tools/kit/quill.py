"""Quill, evoker: every spell is worth a try, and the robe shows it.

Short and round-faced, in a lilac robe a size too big: thick cream cuffs rolled up, a wide cream collar, and a hem that
burnt in a few big tears. Round brass glasses; a book as big as her back on one strap, scrolls at the hip.
"""

import math

import numpy as np

import legwear
import pleats
import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from drawn import tone, under
from locks import SHOWS, Locks
from mesh import TAU, curve, smooth, spline
from planes import U, young
from outfits import D, LEATHER_DARK, Suit, boots, legs, lined, weave

LILAC, LILAC_DARK, CREAM, CREAM_DARK = "#84727f", "#544753", "#c4b698", "#94866c"
PATCH, THREAD = "#5f6b72", "#d8cba8"
BURNT, SINGED, SASH, HIDE, BRASS, PAGE = "#2c211e", "#4d3630", "#574a34", "#6a4733", "#b98f45", "#cbbfa4"
LEGGING, BOOT, COVER, STOCKING = "#46434a", "#65452f", "#5c3428", "#a89a86"
SHADE = (0.72, 0.70, 0.80)
WOOL_SHADE, WOOL_INK = (0.78, 0.72, 0.74), (0.55, 0.45, 0.45)
BELT, HEM = 1.035, 0.385
LEG = 0.900
UP = 0.95 * (LEG - 1)


# --- the build: short, soft, a round face -------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    girth = np.exp(-(((y - 1.08) / 0.13) ** 2))[..., None]
    return (np.array([1.0, 1, 1.02]) + girth * np.array([0.07, 0, 0.06])) * (1 - k) + k


def surface(a, h):
    """Quill's skin at angle `a` and height `h` over the chin."""
    return young().surface(a, h)


EAR = np.array([0.0790, CHIN + 0.0885, -0.020])
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = young().bend(p)
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.172, 0.172, 0.168, 0.154, 0.136, 0.116, 0.110, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    h = p[:, 1] - CHIN
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.34)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- robe --------------------------------------------------------------------------------------------------------


FOLDS = ((-150, 0.036, 0.02, 1, 7), (-96, 0.040, 0.04, 1, -8), (-70, 0.020, 0.0, 0.55, 5), (-34, 0.038, 0.03, 1, 6), (2, 0.034, 0.02, 1, -4), (24, 0.020, 0.0, 0.6, 5), (72, 0.042, 0.04, 1, 8), (98, 0.024, 0.36, 1, -5), (142, 0.036, 0.02, 1, 6))
TEARS = ((-118, 9, 0.17), (-26, 8, 0.13), (38, 11, 0.22), (118, 9, 0.12), (172, 10, 0.19))  # where, how wide in degrees, how deep


def length(a):
    """How long the skirt is at an angle, burnt short in a few places."""
    gap = lambda c: (np.asarray(a, float) - c + 180) % 360 - 180
    out = pleats.hem(a, 0.4, 0.030, FOLDS)
    for c, wide, deep in TEARS:
        g = gap(c) / wide
        # One side of a tear is steep, the other runs out.
        out = out - deep * np.clip(1 - np.where(g > 0, g, -g * 0.55), 0, 1) ** 1.2
    return out


def robe(s):
    p = s.patch(1100, 420, LILAC)
    weave(p, 7, 0.007)
    relief.creased(p, [[(0.365, 0.98), (0.35, 0.75), (0.31, 0.52)], [(0.65, 0.98), (0.665, 0.78), (0.70, 0.56)], [(0.50, 0.98), (0.505, 0.8), (0.51, 0.62)], [(0.10, 0.96), (0.11, 0.7), (0.13, 0.5)], [(0.895, 0.96), (0.885, 0.7), (0.86, 0.52)]], 9, 1.1, 0.66)
    # It is too big, and falls a little over the sash.
    s.wrap(BELT + 0.012, 1.410, lambda a, t: 0.018 + 0.026 * np.exp(-(((t - 0.80) / 0.12) ** 2)) + 0.008 * np.sin(a * D * 7) * smooth(0.35, 0.85, t), p, rows=20, cols=57)

    a, t = np.linspace(-180, 180, 181), np.linspace(0, 1, 22)
    aa, tt = np.meshgrid(a, t)
    y = BELT - (BELT - HEM) * tt * length(aa)
    d = BELT - y
    half = curve([0, 0.08, 0.16, 0.6], [0.147, 0.168, 0.170, 0.172])(d) + 0.022 + 0.130 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.100, 0.114, 0.118, 0.118])(d) + 0.030 + 0.170 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.096, 0.120, 0.126, 0.126])(d) + 0.022 + 0.210 * d
    dip = pleats.dips(aa, tt, FOLDS)
    x, z = ring(aa * D, half - dip, front - dip, rear - dip, 2.15)
    q = np.stack([x, y, z], -1)
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 700, LILAC)
    weave(k, 5, 0.007)
    tone(k, [under(0.09, 0.01, 4)], SHADE)
    pleats.drawn(k, FOLDS, SHADE, 7)
    # Scorched above every tear: brown at its edge, brown-black inside, in tongues.
    for colour, reach, seed in ((SINGED, 1.0, 3), (BURNT, 0.70, 4)):
        rng = np.random.default_rng(seed)
        for c, wide, deep in TEARS:
            for turn in (-360, 0, 360):
                w = np.linspace(-1, 1, 13)
                high = reach * (0.05 + deep * 1.1) * (1 - np.abs(w) ** 1.6) * np.where(np.arange(13) % 2, 1.0, 0.62) * rng.uniform(0.85, 1.1, 13)
                u = (c + turn + 4 + w * wide * (2.3 if colour == SINGED else 1.9) + 180) / 360
                if u.max() > 0 and u.min() < 1:
                    k.poly([(float(u[0]), 1.01), *[(float(ui), 1 - float(h)) for ui, h in zip(u, high)], (float(u[-1]), 1.01)], colour)
    k.rect(0, 0.985, 1, 1, SINGED)
    scorched(k)
    patches(s, q)
    s.part.sheet(q, 0.007, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lined(s, LILAC_DARK, LILAC, (BELT - 0.505) / (BELT - HEM)), closed=True)


def scorched(k):
    """Charred cloth cracks: a fine net sunk into all that is burnt."""
    from PIL import Image, ImageFilter

    grey = np.asarray(k.rgb.convert("L").filter(ImageFilter.GaussianBlur(2)), np.float32)
    burnt = smooth(66, 48, grey)
    rng = np.random.default_rng(8)
    net = np.asarray(Image.fromarray(rng.normal(0, 1, (k.h // 11, k.w // 11)).astype(np.float32), "F").resize((k.w, k.h), Image.Resampling.BICUBIC))
    k.emboss(lambda u, v: burnt * (0.9 - 2.4 * np.exp(-((net / 0.16) ** 2))) - 0.4 * burnt)


def patches(s, q):
    """Where a spell went wrong before: pieces of other cloth, sewn on with large stitches."""
    face = relief.Surface(q, (0, 0.7, 0))
    for (u, v), wide, high, lean, colour, seed in (((0.580, 0.56), 0.034, 0.040, 0.16, CREAM, 2), ((0.150, 0.52), 0.038, 0.034, -0.20, SASH, 3), ((0.360, 0.34), 0.028, 0.030, -0.10, PATCH, 4)):
        p = s.patch(150, 150, colour)
        weave(p, seed, 0.02)
        p.emboss(lambda a, b: 0.45 * np.sin(a * 150 * 0.9) * np.sin(b * 150 * 0.9) + 1.0 * smooth(0.05, 0.12, np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))) - 0.5)
        x, y = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(1, -1, 7))
        x, y = x + 0.05 * np.sin(3 * y + seed), y + 0.05 * np.sin(3 * x + 2 * seed)
        du, dv = (np.linalg.norm(face.at(u + a, v + b) - face.at(u - a, v - b)) / 0.02 for a, b in ((0.01, 0), (0, 0.01)))
        at = lambda x, y, off: face.at(u + (x * math.cos(lean) - y * math.sin(lean)) * wide / du, v - (x * math.sin(lean) + y * math.cos(lean)) * high / dv) + face.normal(u + x * wide / du, v - y * high / dv) * off
        s.part.sheet(at(x, y, 0.0042), 0.003, p, s.low, away=(0, 0.7, 0))
        thread = s.plain(THREAD)
        for a, b, c, d in [(k, 1, 0, 1) for k in (-0.7, 0, 0.7)] + [(k, -1, 0, -1) for k in (-0.6, 0.1, 0.75)] + [(1, k, 1, 0) for k in (-0.6, 0.2, 0.8)] + [(-1, k, -1, 0) for k in (-0.75, 0, 0.7)]:
            w = np.linspace(-1, 1, 4)
            way = [at(np.array(a + c * t * 0.17), np.array(b + d * t * 0.17), 0.0040 + 0.0032 * (1 - t * t) + 0.0012) for t in w]
            s.part.tube(np.array(way), [0.0010, 0.0018, 0.0018, 0.0010], thread, s.low, sides=5)


def girdle(s):
    p = s.patch(700, 110, SASH)
    weave(p, 11, 0.012)
    relief.creased(p, [[(0.02 + 0.2 * k, 0.30 + 0.05 * (k % 2)), (0.11 + 0.2 * k, 0.40), (0.20 + 0.2 * k, 0.33)] for k in range(5)] + [[(0.08 + 0.2 * k, 0.66), (0.17 + 0.2 * k, 0.60 + 0.06 * (k % 2)), (0.25 + 0.2 * k, 0.70)] for k in range(4)], 9)
    s.belt(BELT + 0.006, 0.066, 0.008, 0.034, p)
    s.belt(BELT - 0.026, 0.024, 0.006, 0.062, s.plain(HIDE), tilt=0.004)
    at, f = on_torso(10 * D, BELT - 0.025, 0.072)
    s.buckle(at, f, 0.018, 0.020, s.plain(BRASS, "metal"), trunk, 0.0040)
    s.orb_ring(-36, BELT - 0.018, s.plain(BRASS, "metal"), s.plain(HIDE))
    # Two scrolls in a loop at the right hip.
    paper = s.plain(PAGE)
    near = lambda v: {"hips": np.full(len(v), 0.85), "rightUpperLeg": np.full(len(v), 0.15)}
    for a, lean, long in ((-66, 0.10, 0.092), (-80, -0.06, 0.080)):
        at, f = on_torso(a * D, BELT - 0.050, 0.070)
        way = np.stack([at + f[1] * (0.055 - 2 * long * v) + f[0] * lean * (0.055 - 2 * long * v) for v in (0, 0.33, 0.66, 1)])
        s.part.tube(way, 0.0175, paper, near, sides=9)
        for v in (0, -1):
            s.part.blob(way[v], (0.0185, 0.007, 0.0185), s.plain(HIDE), near, axes=f, n=6)
    at, f = on_torso(-73 * D, BELT - 0.062, 0.070)
    s.part.blob(at, (0.046, 0.011, 0.024), s.plain(LEATHER_DARK), near, axes=f, square=(0.4, 0.7), n=7)


def collar(s):
    """Thick cream wool: it stands round the neck, falls open over the shoulders, and meets in a point on the breast."""
    b = np.linspace(4, 356, 53)
    k = np.linspace(0, 1, 11)
    bb, kk = np.meshgrid(b, k)
    near = np.minimum(bb, 360 - bb)
    front = smooth(75, 4, near)
    back = smooth(110, 180, near)
    at = lambda *v: curve([0, 0.18, 0.34, 0.50, 0.72, 1], np.array(v)[:, None])(kk)[..., 0]
    r = at(0.070, 0.074, 0.088, 0.104, 0.130, 0.152) + front * at(0.004, 0.010, 0.014, 0.018, 0.022, 0.018) + back * at(0, 0, 0.002, 0.006, 0.010, 0.012)
    y = at(1.376, 1.424, 1.446, 1.444, 1.416, 1.380) - front**1.5 * at(0.060, 0.092, 0.104, 0.106, 0.104, 0.100) - back * at(0, 0, 0, 0.004, 0.014, 0.030)
    y = y + 0.034 * smooth(20, 4, near) * kk**2  # its two ends are cut to points
    x, z = ring(bb * D, r * (1.10 + 0.12 * kk**2), r * 0.94, r * 0.98, 2.0)
    q = np.stack([x, y, z - 0.014], -1)
    p = s.patch(900, 300, CREAM)
    weave(p, 9, 0.008)
    relief.ribbed(p, 46, 0.9, down=11)
    # One burn, over the left shoulder's edge.
    for colour, e in ((SINGED, 1.0), (BURNT, 0.6)):
        p.poly([(0.150 + 0.030 * e * math.cos(b) * (1 + 0.3 * math.sin(3 * b)), 0.98 + 0.20 * e * math.sin(b) * (1 + 0.25 * math.cos(4 * b))) for b in np.linspace(0, TAU, 24)], colour)
    s.part.sheet(q, 0.011, p, "chest", away=np.stack([k * 0, np.interp(k, [0, 0.4, 1], [1.39, 1.40, 1.34]), k * 0 - 0.02], 1), lining_patch=s.plain(CREAM_DARK))
    edge = np.vstack([q[4:, 0], q[-1, 1:-1], q[:3:-1, -1]])
    s.part.tube(edge - [0, 0.004, 0], 0.0078, s.plain(CREAM), "chest", sides=7)
    # The shirt that shows between.
    v = s.patch(200, 120, PAGE)
    tone(v, [under(0.3, 0.02, 3)], WOOL_SHADE)
    s.wrap(1.318, 1.418, lambda a, t: 0.021, v, rows=5, cols=19, span=(-36, 36))


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.47, 0.626, 9), 0.0, skin, cap=False)
    p = s.patch(520, 560, LILAC)
    weave(p, 24, 0.007)
    relief.creased(p, [[(0.32, 0.32), (0.28, 0.62), (0.24, 0.92)], [(0.66, 0.36), (0.70, 0.64), (0.74, 0.92)], [(0.24, 0.57), (0.46, 0.62), (0.70, 0.58)]], 9, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.148, 0.34, 9), np.linspace(0.36, 0.515, 9)])
    fall = lambda x: 0.026 * smooth(0.36, 0.55, x)
    push = lambda a, xx: 0.0085 * np.cos(4 * a + 0.6) * smooth(0.36, 0.46, xx) * smooth(0.515, 0.49, xx)
    sleeve(s.part, x, np.interp(x, [0.148, 0.24, 0.36, 0.45, 0.515], [0.018, 0.026, 0.032, 0.046, 0.034]), p, push=push, drop=fall(x))
    # Rolled up: a thick cream cuff, its lower edge turned in.
    c = s.patch(420, 160, CREAM)
    weave(c, 26, 0.008)
    relief.ribbed(c, 26, 1.0, down=6)
    xc = np.array([0.494, 0.490, 0.500, 0.530, 0.562, 0.572, 0.566, 0.545])
    sleeve(s.part, xc, [0.028, 0.044, 0.052, 0.054, 0.053, 0.046, 0.036, 0.004], c, push=lambda a, xx: 0.004 * np.cos(3 * a), drop=fall(xc), cap=False)
    s.part.mirror(m)


def book(s):
    """As big as the back that carries it, on one strap from the left shoulder to the right hip."""
    lean = 0.20
    at, f = on_torso(180 * D, 1.215, 0.030)
    side = f[0] * math.cos(lean) + f[1] * math.sin(lean)
    up = np.cross(f[2], side)
    up = up if up[1] > 0 else -up
    f = np.stack([side, up, f[2]])
    c = at + f[2] * 0.036
    s.part.blob(c, (0.086, 0.114, 0.024), s.plain(PAGE), "chest", axes=f, square=(0.12, 0.12), n=7)
    cover = s.patch(240, 320, COVER)
    weave(cover, 31, 0.03)
    box = lambda e: [(e, e * 0.75), (1 - e, e * 0.75), (1 - e, 1 - e * 0.75), (e, 1 - e * 0.75), (e, e * 0.75)]
    ring_ = lambda r, n=33, k=0, deep=0: [(0.5 + r * (1 + deep * math.cos(k * b)) * math.cos(b), 0.5 + 0.75 * r * (1 + deep * math.cos(k * b)) * math.sin(b)) for b in np.linspace(0, TAU, n)]
    relief.engraved(cover, [box(0.13), box(0.17), ring_(0.24), ring_(0.21), ring_(0.15, 73, 8, 0.22)], 4 / cover.w, 1.7, 0.60)
    for m in (-1, 1):
        s.part.blob(c + f[2] * 0.026 * m, (0.096, 0.124, 0.0065), cover, "chest", axes=f, square=(0.12, 0.12), n=7)
    s.part.blob(c - f[0] * 0.090, (0.010, 0.124, 0.031), cover, "chest", axes=f, square=(0.4, 0.12), n=7)
    brass = s.plain(BRASS, "metal")
    for i in (-1, 1):
        for j in (-1, 1):
            s.part.blob(c + f[2] * 0.031 + f[0] * 0.080 * i + f[1] * 0.108 * j, (0.018, 0.018, 0.004), brass, "chest", axes=f, square=(0.3, 0.3), n=5)
    s.part.blob(c + f[2] * 0.032, (0.026, 0.026, 0.004), brass, "chest", axes=f, n=8)
    # Two bands hold it shut, and the carrying strap goes through them.
    hide = s.plain(HIDE)
    for h in (-0.055, 0.055):
        way = [c + f[1] * h + f[0] * i + f[2] * j for i, j in ((-0.104, -0.030), (-0.104, 0.033), (0.0, 0.0365), (0.100, 0.033), (0.100, -0.030))]
        way = np.array([np.array(a) * (1 - v) + np.array(b) * v for a, b in zip(way, way[1:]) for v in (0, 0.5)] + [way[-1]])
        s.part.tube(way, 0.0085, hide, "chest", sides=6, flat=0.45, up=np.array([f[0] * i + f[2] * j for i, j in ((-1, 0), (-1, 0), (-0.7, 0.7), (0, 1), (0, 1), (0, 1), (0.7, 0.7), (1, 0), (1, 0))]))
    s.strap([(150, 1.330), (128, 1.385), (90, 1.408), (48, 1.375), (30, 1.300), (4, 1.205), (-32, 1.125), (-70, 1.090), (-110, 1.095), (-150, 1.130)], 0.027, 0.005, 0.040, hide, weights="chest", n=44)
    at, g = on_torso(16 * D, 1.252, 0.0465)
    s.buckle(at, g, 0.018, 0.018, brass, "chest", 0.0036)


def beside(part):
    """Thin round rims that stand before the lashes, and two sides that run back to the ears. They belong to the head, not to the clothes: so the
    hair throws its shadow on them, and the eyes do not show through them as through hair."""
    brass = part.atlas.patch(64, 16).fill(BRASS).shade(lambda u, v: np.select([np.abs(u - 0.30) < 0.10, u < 0.55], [1.30, 1.0], 0.62))
    r, cx, cy = 5.55 * U, 7.6 * U, CHIN + 15.8 * U
    front = float(surface(0.15, 0.095)[2]) + 0.0125
    deep = lambda x: front - 0.17 * U * np.maximum(np.abs(x) / U - 2, 0) ** 1.25
    for m in (-1, 1):
        b = np.linspace(0, TAU, 29)[:-1]
        x = m * cx + r * np.cos(b)
        rim = np.stack([x, cy + r * np.sin(b), deep(x)], 1)
        part.tube(rim, 0.0016, brass, "head", sides=6, loop=True, up=(0, 0, 1))
        out = cx + r
        way = [(out, cy + 1.2 * U, deep(out)), *[(p[0] + 0.004, cy + 1.6 * U, p[2]) for p in (surface(a * D, 0.098) for a in (68, 82, 96))]]
        part.tube([(m * a, b, c) for a, b, c in way], 0.0015, brass, "head", sides=5)
    part.tube(spline([[-(cx - r), cy + 1.4 * U, deep(cx - r)], [-0.006, cy + 2.35 * U, front + 0.0035], [0.006, cy + 2.35 * U, front + 0.0035], [cx - r, cy + 1.4 * U, deep(cx - r)]], 9), 0.0016, brass, "head", sides=6)


def lower(s):
    legs(s, LEGGING, puff=0.003, low=0.40, rows=8)
    # Knitted stockings; the left one has slid down, as always.
    for right, top, slip in ((False, 0.400, legwear.heaped(0.205, 4, 0.028, 1.2, 0.013)[0]), (True, 0.470, legwear.heaped(0.200, 1, wide=0.013)[1])):
        m = s.part.mark()
        legwear.stocking(s, right, STOCKING, top=top, slip=slip)
        legwear.only(s, m, right)
    legwear.each(s, legwear.footwear, BOOT, 0.185, off=0.011, sole="#2c1f1c", heel=0.030, cap="#4c3223", counter="#4c3223", laces="#d8c9a4", peak=0.022, thread="#b08a5c")


def outfit():
    from pack import Entry

    s = Suit("outfit:quill")
    s.low = s.drops(BELT, 0.090, (0.505, 0.18), (0.505, -0.18), HEM, 80, shins=(80, 88))
    lower(s)
    robe(s)
    girdle(s)
    arms(s)
    collar(s)
    book(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    """
    A bob that is short, thick and unruly: from the whorl few large locks run over the head, a pair before the ears and the rest
    swept back behind them. Their ends turn out at the jaw, no two alike, and one curl never stays down.
    """
    h = Locks("hair:quill", young(), 11)
    # Behind the ears: the inside in shade, close to the neck, and over it a quiet dome.
    def hem(a0, a1, n, tip, notch, off, seed):
        rng = np.random.default_rng(seed)
        return [(a + rng.uniform(-3, 5), tip + rng.uniform(-1.6, 1.8), off + 1.2) if i % 2 == 0 else (a, notch + rng.uniform(-1.4, 1.4), off) for i, a in enumerate(np.linspace(a0, a1, 2 * n + 1))]

    plain = h.picture(120, 200, base=125)
    h.sheet(hem(107, 253, 6, 2.2, 6.0, 2.6, 3), plain, crown=40, near=0.6, mid=3.0, rows=9, per=4)
    ways = [([(c, h.rng.uniform(0.32, 0.55)), (c, 0.75), (c, 1.0)], 3.2, 0.50) for c in np.arange(1, 10, 2) * 0.2] + [([(c + 0.05, 0.62), (c + 0.03, 0.80), (c + 0.02, 0.95)], 2.4, 0.74) for c in np.arange(0, 10, 2) * 0.2]
    dome = h.picture(700, 470, lines=ways, lights=[q for c in (0.40, 1.0, 1.6) for q in h.torn(0.34, 0.05, c - 0.14, c + 0.16, 3)])
    h.sheet(hem(122, 238, 5, 4.6, 8.6, 6.6, 5), dome, crown=41.4, near=3.4, mid=6.0, rows=14, per=5)
    # The scalp at the crown, under all roots.
    under = h.picture(60, 60, base=175)
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 9))
    edge = 32 - 18 * smooth(52, 86, np.abs(aa))  # open over the face
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + edge * k, 1.4 - 0.9 * (k > 0.99))[0], under, "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    # Pairs. On her left (u 1) they end a little higher or lower than on her right.
    pairs = [
        # Over the dome, their ends turned outwards at different heights.
        (lambda u: [(172, 41, 1.5), (166, 35, 4.8), (162, 27, 6.8), (160, 18, 7.6), (159, 9, 8.2), (165 + 4 * u, 3.2 - 1.2 * u, 11.8)], 4.5, 2, (0.33, 0.05), {}),
        (lambda u: [(150, 41, 1.5), (145, 35, 4.6), (142, 27, 6.6), (141, 18, 7.6), (140, 10, 8.6), (134 - 4 * u, 4.0 + u, 13.0)], 4.4, 2, None, {}),
        # Swept back over the ear, and out at the jaw.
        (lambda u: [(100, 41, 1.6), (102, 35, 4.6), (108, 27, 6.0), (121, 18.6, 6.4), (128, 10, 7.2), (120, 5.2 - 1.2 * u, 12.6)], 4.1, 2, None, {}),
        (lambda u: [(112, 40, 1.6), (119, 33, 4.8), (128, 25, 6.8), (131, 17, 8.0), (128, 10.6 - u, 10.2), (116, 8.6 - 1.4 * u, 15.4)], 2.6, 1, None, {}),
        # The one that never lies down: it leaves the others above the ear and runs out behind.
        (lambda u: [(96, 40, 2.0), (106, 34, 4.9), (113, 28, 6.9), (120, 23.4, 8.6), (126, 20.4 - 0.6 * u, 11.8), (128, 19.6 - 0.8 * u, 17.0)], 2.7, 1, None, dict(belly=0.42)),
        # From the parting down before the ear and in at the jaw, with a thin one on its front edge.
        (lambda u: [(62, 41, 1.6), (70, 35, 4.6), (78, 27, 6.0), (84, 18, 6.4), (84, 9, 6.0), (72, 0.9 + 1.2 * u, 5.0)], 3.3, 2, (0.33, 0.05), dict(belly=0.55)),
        (lambda u: [(56, 41, 1.6), (60, 35, 4.9), (68, 27, 6.5), (74, 18, 6.9), (74, 10.5, 6.2), (63, 6.4 + 1.2 * u, 5.0)], 1.6, 1, None, dict(belly=0.5, cols=5)),
    ]
    for path, wide, lines, light, how in pairs:
        picture = h.painted(wide, lines, light)
        for s in (-1, 1):
            h.lock(path(s > 0), wide, picture, s, **how)
    # The fringe leaves a gap on each side of one broad lock that swings across the brow.
    for path, wide, lines, light, how in [
        ([(-4, 41, 1.7), (-9.0, 36.5, 3.9), (-12.4, 30.5, 5.0), (-15.2, 24, 5.0), (-16.5, 18.0, 4.4), (-15.9, 13.4, 3.8)], 4.0, 2, (0.36, 0.05), {}),
        ([(-3, 41, 1.6), (-7.6, 36, 3.4), (-10.0, 30.5, 4.0), (-11.4, 25.5, 3.9), (-13.0, 21.2, 3.7)], 2.2, 1, None, {}),
        ([(3, 41, 1.7), (8.0, 36.5, 3.9), (11.4, 30.5, 5.0), (14.5, 24, 5.0), (16.2, 17.4, 4.4), (15.8, 12.2, 3.8)], 4.0, 2, (0.36, 0.05), {}),
        ([(2, 41, 1.6), (5.4, 36, 3.4), (7.4, 30.5, 4.2), (9.4, 25.6, 4.0), (12.4, 21.0, 3.7)], 2.7, 1, None, {}),
        ([(-2, 41, 1.6), (-5.0, 36, 3.2), (-5.4, 30.5, 3.8), (-4.6, 25.6, 3.5), (-2.4, 21.4, 3.0)], 2.5, 1, None, {}),
        ([(0, 41, 1.8), (-1.6, 36, 3.7), (-1.5, 30.5, 4.4), (0.4, 25.2, 4.0), (3.8, 20.6, 3.4)], 4.0, 2, (0.38, 0.055, 0.35, 1.6, 5), dict(belly=0.40)),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light), front=True, **how)
    # The whorl: the roots of all of them close over one small swell.
    top = float(surface(0.0, 0.2365)[1]) + 0.004
    a, e = np.meshgrid(np.linspace(0, TAU, 19), np.linspace(1.57, -0.7, 7))
    crown = h.picture(200, 90, lines=[([(c, 0.10), (c + 0.03, 0.4), (c + 0.09, 0.75)], 3, 0.5) for c in (0.2, 0.47, 0.8, 1.15, 1.5, 1.8)])
    h.part.grid(np.stack([7.6 * U * np.cos(e) * np.sin(a), top + 3.6 * U * np.sin(e), 7.6 * U * np.cos(e) * np.cos(a) - 0.004], -1), crown, "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
    h._light(h.part.chunks[-1])
    curl = np.array([(0, 0.6, 0), (-2.6, 3.8, 0.4), (-2.5, 7.2, 0.9), (0.7, 9.0, 1.2), (3.3, 7.4, 1.4), (2.9, 4.9, 1.6)]) * U + [0, top + 0.012, 0]
    h.skins = [h.picture(60, 200, lines=[([(1, 0.2), (1.1, 0.5), (1, 0.9)], 3, 0.6)])]
    h.blade(curl, 1.15 * U, raw=True, up=(0, 0.1, 1.0), n=22, root=0.55, belly=0.45, thick=0.7, cup=0, sides=7, straight=(0, 1))
    return h
