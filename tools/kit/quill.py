"""Quill, evoker: every spell is worth a try, and the robe shows it.

Short and round-faced, in a lilac robe a size too big: thick cream cuffs rolled up, a wide cream collar, and a hem that
burnt in a few big tears. Round brass glasses; a book as big as her back on one strap, scrolls at the hip.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from drawn import tone, under
from hair import Hair, scalp
from heads import fit, head
from mesh import TAU, curve, smooth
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


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "young")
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


FOLDS = ((-142, 0.024), (-100, 0.020), (-44, 0.024), (12, 0.018), (62, 0.024), (104, 0.020), (150, 0.022))
TEARS = ((-118, 9, 0.17), (-26, 8, 0.13), (38, 11, 0.22), (118, 9, 0.12), (172, 10, 0.19))  # where, how wide in degrees, how deep


def length(a):
    """How long the skirt is at an angle, burnt short in a few places."""
    gap = lambda c: (np.asarray(a, float) - c + 180) % 360 - 180
    out = 1 + 0.018 * np.sin(np.asarray(a) * D * 5 + 1) + 0.012 * np.sin(np.asarray(a) * D * 11)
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
    dip = 0
    for k, (c, deep) in enumerate(FOLDS):
        gap = (aa - c - 6 * tt * (-1) ** k + 180) % 360 - 180
        dip = dip + deep * (np.exp(-((gap / 8) ** 2)) - 0.35 * np.exp(-(((np.abs(gap) - 15) / 7) ** 2)))
    dip = dip * smooth(0.04, 0.85, tt)
    x, z = ring(aa * D, half - dip, front - dip, rear - dip, 2.15)
    q = np.stack([x, y, z], -1)
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 700, LILAC)
    weave(k, 5, 0.007)
    ink = []
    for i, (c, _) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 6 * (-1) ** i + 180) / 360
        ink.append([(u0, 0.05), ((u0 + u1) / 2, 0.5), (u1, 0.97)])
    tone(k, [under(0.09, 0.01, 4)], SHADE)
    relief.creased(k, ink, 9, 1.1, 0.74)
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


def glasses(s):
    m0 = s.part.mark()
    brass = s.plain(BRASS, "metal")
    eye = np.array([0.0400, CHIN + 0.0925])
    front = float(scalp(18, 0.0925, 0.0)[2])
    for m in (-1, 1):
        b = np.linspace(0, TAU, 29)[:-1]
        rim = np.stack([m * eye[0] + 0.0300 * np.cos(b), eye[1] + 0.0285 * np.sin(b), front + 0.013 - 0.22 * (0.0300 * m * np.cos(b) + 0.012)], 1)
        s.part.tube(rim, 0.0019, brass, "head", sides=6, loop=True, up=(0, 0, 1))
        side = rim[0 if m > 0 else 14] + [0, 0.008, 0]
        way = [side, *[scalp(m * a, 0.1010 + 0.0, 0.010) for a in (62, 78, 92)]]
        s.part.tube(way, 0.0017, brass, "head", sides=5)
    s.part.tube([[-0.0112, eye[1] + 0.006, front + 0.0145], [0, eye[1] + 0.0105, front + 0.018], [0.0112, eye[1] + 0.006, front + 0.0145]], 0.0019, brass, "head", sides=6)
    fit(s.part, m0, "young")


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
    glasses(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    """A bob, cut at the jaw and singed there; no two ends turn the same way."""
    h = Hair("hair:quill", 14, ring=0.192, cap=0.78).cap(0.007, line=hairline).drawn(192, 2, lift=12)
    how = dict(root=0.40, belly=0.48, thick=0.36, cup=0.28, fine=1.6, n=22, sides=8)
    # Under layer, close to the neck.
    for i, a in enumerate(np.linspace(84, 276, 9)):
        h.blade([(a, 0.130, 0.006), (a, 0.090, 0.018), (a + 1, 0.045, 0.018), (a + 5 * (-1) ** i, 0.004 + 0.012 * (i % 2), 0.024)], 0.030, skin=3, **{**how, "n": 14})
    # The bob: from the crown out over the ears, in at the jaw, and out again at the ends. Large ones, no two alike.
    ends = (0.016, 0.026, 0.004, 0.020, 0.030, 0.006, 0.022, 0.012, 0.028, 0.008, 0.022)
    for i, a in enumerate(np.linspace(68, 292, 11)):
        turn = 1 if a < 180 else -1
        flip = (0.050, 0.030, 0.056)[i % 3]
        h.blade([(180 + (a - 180) * 0.70, 0.2362, 0.004), (180 + (a - 180) * 0.92, 0.214, 0.022), (a, 0.140, 0.036 + 0.004 * (i % 2)), (a, 0.080, 0.034 + 0.004 * (i % 2)), (a + 2 * turn, 0.042, 0.028), (a + 9 * turn * (-1) ** i, ends[i], flip)], 0.037, skin=(0, 2, 1, 3)[i % 4], **how)
    # Middling ones over them, and thin ones over the joins; their ends are singed off at all heights.
    for i, (a, end, off, wd) in enumerate(((80, 0.050, 0.062, 0.017), (102, 0.022, 0.054, 0.019), (128, 0.040, 0.058, 0.016), (153, 0.016, 0.052, 0.018), (174, 0.046, 0.058, 0.016), (199, 0.024, 0.054, 0.018), (223, 0.044, 0.060, 0.016), (246, 0.018, 0.054, 0.018), (268, 0.048, 0.062, 0.017))):
        k = (-1) ** i
        h.blade([(180 + (a - 180) * 0.86, 0.226, 0.012), (a, 0.176, 0.038), (a + 2 * k, 0.104, 0.043), (a + 5 * k, 0.062, 0.040), (a + 13 * k, end, off)], wd, skin=(1, 0, 2)[i % 3], **{**how, "n": 20})
    for i, (a, end, off) in enumerate(((92, 0.012, 0.050), (150, 0.000, 0.050), (163, 0.018, 0.060), (236, 0.002, 0.050))):
        k = (-1) ** i
        h.blade([(a, 0.150, 0.036), (a - 2 * k, 0.090, 0.044), (a + 4 * k, 0.046, 0.040), (a + 14 * k, end, off)], 0.0075, skin=1, **{**how, "n": 14, "sides": 5, "thick": 0.42})
    # Parted a little to the right. The fringe swings to both sides, in locks that end over the brows and beside the glasses.
    fringe = dict(root=0.36, belly=0.46, thick=0.36, cup=0.28, fine=1.4, n=24, sides=8)
    for a_, end, wd, bend, off, skin in ((-64, 0.040, 0.0215, -5, 0.028, 2), (-50, 0.082, 0.0200, -8, 0.032, 0), (-34, 0.122, 0.0170, -8, 0.032, 1), (2, 0.132, 0.0175, 8, 0.032, 2), (20, 0.124, 0.0190, 11, 0.034, 0), (38, 0.108, 0.0200, 11, 0.033, 1), (56, 0.066, 0.0215, 7, 0.030, 2)):
        h.blade([(-14 + (a_ + 14) * 0.30, 0.219, 0.008), (-14 + (a_ + 14) * 0.76, 0.210, 0.028), (a_, 0.176, 0.036), (a_ + bend * 0.8, end + 0.020, 0.032), (a_ + bend * 1.9, end, off)], wd, skin=skin, **fringe)
    for a_, end, wd, bend, skin in ((-22, 0.128, 0.0105, -9, 3), (-8, 0.146, 0.0085, 6, 0), (11, 0.142, 0.0095, 12, 3), (30, 0.116, 0.0090, 14, 2), (-58, 0.060, 0.0085, -9, 1), (48, 0.084, 0.0085, 12, 0)):
        h.blade([(-14 + (a_ + 14) * 0.45, 0.216, 0.014), (-14 + (a_ + 14) * 0.85, 0.204, 0.035), (a_, 0.172, 0.041), (a_ + bend, end, 0.034)], wd, skin=skin, **{**fringe, "n": 18, "sides": 6})
    # From the whorl forward, to both sides of the parting.
    for i, (a, w) in enumerate(((-88, 0.026), (-58, 0.024), (-32, 0.020), (4, 0.020), (30, 0.024), (62, 0.026), (90, 0.026))):
        side = scalp(a, 0.204, 0.026)
        root = np.array([-0.010 + 0.006 * np.sign(a + 14), CHIN + 0.2400, -0.014 + 0.004 * (i % 2)])
        mid = (root + side) / 2 + [0, 0.014, 0.004]
        h.blade([root, mid, side, scalp(a + 4 * np.sign(a + 14), 0.150, 0.034)], w, raw=True, up=[0.4 * np.sin(a * D), 1.0, 0.4 * np.cos(a * D)], skin=(1, 3, 2)[i % 3], **{**how, "root": 0.55, "n": 18})
    h.front(-14, hairline)
    # What never stays down.
    for way, wd, skin in (([(-150, 0.228, 0.014), (-136, 0.226, 0.030), (-112, 0.206, 0.052), (-100, 0.190, 0.070)], 0.014, 1), ([(170, 0.230, 0.012), (150, 0.226, 0.030), (128, 0.206, 0.056)], 0.013, 0)):
        h.blade(way, wd, skin=skin, n=14, root=0.85, belly=0.2, thick=0.4, cup=0.2, sides=6)
    # Loose hairs beside the glasses and at the nape, none of them across the face.
    h.points(least=0.0155).loose([
        ([(-40, 0.196, 0.036), (-70, 0.120, 0.044), (-76, 0.064, 0.044), (-74, 0.020, 0.044)], 1.0),
        ([(-44, 0.190, 0.038), (-76, 0.104, 0.046), (-84, 0.046, 0.048), (-82, 0.006, 0.056)], 0.8),
        ([(40, 0.190, 0.040), (72, 0.110, 0.046), (78, 0.050, 0.044), (76, 0.012, 0.048)], 1.0),
        ([(172, 0.070, 0.046), (176, 0.024, 0.050), (168, -0.018, 0.064)], 0.9),
        ([(180, 0.066, 0.048), (186, 0.020, 0.050), (184, -0.026, 0.056)], 0.8),
        ([(-120, 0.060, 0.050), (-114, 0.020, 0.054), (-100, -0.012, 0.070)], 0.8),
    ], past="young")
    return h
