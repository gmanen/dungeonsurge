"""Quill, evoker: every spell is worth a try, and the robe shows it.

Short and round-faced, in a lilac robe a size too big: thick cream cuffs rolled up, a wide cream collar, and a hem that
burnt in a few big tears. Round brass glasses; a book as big as her back on one strap, scrolls at the hip.
"""

import math
import re

import numpy as np

import legwear
import pleats
import relief
from body import torso, CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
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


EAR = np.array([0.0835, CHIN + 0.0830, -0.0110])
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
TEARS = ((-118, 9, 0.17), (-26, 8, 0.13), (38, 11, 0.22), (118, 9, 0.12), (172, 7, 0.17), (150, 5, 0.08))  # where, how wide in degrees, how deep


def length(a):
    """How long the skirt is at an angle, burnt short in a few places."""
    gap = lambda c: (np.asarray(a, float) - c + 180) % 360 - 180
    out = pleats.hem(a, 0.4, 0.030, FOLDS)
    for c, wide, deep in TEARS:
        g = gap(c) / wide
        # One side of a tear is steep, the other runs out.
        out = out - deep * np.clip(1 - np.where(g > 0, g, -g * 0.55), 0, 1) ** 1.2
    # Between the tears it is frayed: small nicks, no two alike.
    x = np.asarray(a, float) % 360 / 4.8
    nick = np.random.default_rng(12).uniform(0, 1, 76) ** 2.5
    i = x.astype(int)
    nicks = nick[i % 75] * (1 - x + i) + nick[(i + 1) % 75] * (x - i)
    burnt = sum(np.exp(-((gap(c) / (wide * 1.5)) ** 2)) for c, wide, _ in TEARS)
    return out - (0.030 + 0.050 * burnt) * nicks


def creases(across, down, lines, high):
    """
    Folds with a shape of their own: how far cloth goes in at `across` (degrees) and `down` (a share of `high` metres).
    A line is (points, deep, wide): the valley runs along the points and runs out at both ends, its two sides come up a little.
    """
    out = np.zeros(np.broadcast(across, down).shape)
    k = 0.150 * D  # metres in a degree of the breast
    for points, deep, wide in lines:
        way = spline([(a * k, v * high) for a, v in points], 24)
        gap = np.hypot(across[..., None] * k - way[:, 0], down[..., None] * high - way[:, 1])
        i = gap.argmin(-1)
        d, run = np.take_along_axis(gap, i[..., None], -1)[..., 0] / wide, np.sin(math.pi * np.clip(i / 23, 0.0, 1.0)) ** 0.7
        out = out + deep * run * (np.exp(-(d**2)) - 0.45 * np.exp(-(((d - 1.9) / 0.9) ** 2)))
    return out


# The robe is far too big: it hangs from the shoulders, is drawn in by the sash, and falls over it.
TOP = 1.408
BREAST = (
    ([(-30, 0.98), (-24, 0.72), (-10, 0.44)], 0.012, 0.013),
    ([(-64, 0.99), (-60, 0.74), (-46, 0.50)], 0.013, 0.014),
    ([(6, 0.99), (10, 0.80), (22, 0.58)], 0.011, 0.012),
    ([(40, 0.99), (42, 0.74), (54, 0.44)], 0.013, 0.013),
    ([(76, 0.99), (72, 0.78), (76, 0.56)], 0.012, 0.014),
    ([(108, 0.98), (112, 0.70), (104, 0.40)], 0.013, 0.014),
    ([(-104, 0.98), (-110, 0.72), (-100, 0.46)], 0.013, 0.014),
    ([(146, 0.99), (150, 0.76), (140, 0.52)], 0.012, 0.014),
    ([(-142, 0.99), (-150, 0.72), (-142, 0.42)], 0.013, 0.014),
    ([(178, 0.99), (174, 0.80), (176, 0.62)], 0.011, 0.012),
    ([(84, 0.20), (62, 0.34), (36, 0.44)], 0.010, 0.013),
    ([(-84, 0.20), (-64, 0.36), (-44, 0.42)], 0.010, 0.013),
)


def edge(t):
    """Where the front edge of each half lies, in degrees past the middle: they cross, and leave a V open under the collar."""
    return np.interp(t, [0, 0.12, 0.35, 0.62, 1], [34, 30, 10, -16, -44])


WAIST = BELT + 0.030  # where the sash draws it in


def lies(a, t, over=0.0):
    """The breast of the robe without its folds, at `a` degrees and the share `t` of its height; `over`: how far above it."""
    a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
    fall = 0.034 * np.exp(-(((t - 0.80) / 0.14) ** 2)) + 0.012 * smooth(0.25, 0.7, t)
    fall = fall * (1 + 0.22 * np.sin(3 * a * D + 0.7)) * (1 - 0.30 * np.exp(-((a / 45) ** 2)))  # less in front, where the hands meet
    y = TOP - (TOP - WAIST) * t - 0.020 * np.exp(-(((t - 0.88) / 0.10) ** 2)) * (1 + 0.6 * np.sin(2 * a * D + 1.2))
    neck = smooth(0.24, 0.02, t)  # it stays under the collar there
    return torso(a * D, y - 0.012 * neck, 0.0185 - 0.013 * neck + fall + over)


def breast(s):
    # The shirt under it.
    v = s.patch(260, 260, CREAM)
    weave(v, 3, 0.02)
    tone(v, [under(0.34, 0.03, 3)], WOOL_SHADE)
    s.wrap(1.200, 1.418, lambda a, t: 0.013 + 0 * t, v, rows=6, cols=19, span=(-44, 44))
    high = TOP - WAIST
    t = np.concatenate([np.linspace(0, 0.55, 12), np.linspace(0.59, 1, 13)])
    for m in (-1, 1):  # her left half lies over the right one
        p = s.patch(760, 460, LILAC)
        weave(p, 7 + m, 0.007)
        k = np.linspace(0, 1, 47)
        kk, tt = np.meshgrid(k, t)
        aa = edge(tt) + (184 - edge(tt)) * kk
        fold = creases(aa * m, tt, BREAST, high)
        q = lies(aa * m, tt, (0.0055 if m > 0 else 0.0) * smooth(1, 0.6, kk) - fold)
        for points, deep, wide in BREAST:
            uv = []
            for a, v_ in spline(points, 9):
                uv.append(((a * m - edge(v_)) / (184 - edge(v_)), v_))
            if min(u for u, _ in uv) > 0.02 and max(u for u, _ in uv) < 0.99:
                relief.creased(p, [uv], 8, 0.7, 0.70)
        s.part.grid(q, p, trunk, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1))
        # A band along the edge, folded over and sewn down.
        rows = [i for i, v_ in enumerate(t) if v_ < 0.93]
        out = np.stack([np.sin(aa[rows, 0] * m * D), 0 * t[rows], np.cos(aa[rows, 0] * m * D)], 1)
        side = q[rows, 1] - q[rows, 0]
        way = q[rows, 0] + side / np.linalg.norm(side, axis=1)[:, None] * 0.012 + out * 0.0042
        b = s.patch(420, 60, LILAC_DARK)
        weave(b, 12, 0.01)
        for j in range(26):
            b.line([((j + 0.2) / 26, 0.80), ((j + 0.75) / 26, 0.80)], 0.0045, LILAC)
        s.band(way, out, 0.032, 0.0055, b, trunk, whole=True)


def robe(s):
    breast(s)
    a, t = np.linspace(-180, 180, 133), np.linspace(0, 1, 18)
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
    # It closes in front: the edge of the upper half, with its hem stitched.
    front = [(0.462 + 0.012 * math.sin(2.2 * v), v) for v in np.linspace(0.02, 1, 12)]
    k.line(front, 0.0032, "#4b3d4c")
    for j in range(40):
        v0, v1 = 0.03 + j * 0.0235, 0.03 + j * 0.0235 + 0.013
        if v1 < 0.93:
            k.line([(0.475 + 0.012 * math.sin(2.2 * v), v) for v in (v0, v1)], 0.0018, LILAC_DARK)
    seams(k)
    scorched(k)
    patches(s, q)
    s.part.sheet(q, 0.007, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lined(s, LILAC_DARK, LILAC, (BELT - 0.505) / (BELT - HEM)), closed=True)


def seams(k):
    """Where its pieces are sewn together: one down each side, one down the back, and a tuck that went round when it was let down."""
    sag = lambda u: 0.665 + 0.012 * np.sin(u * 23) + 0.008 * np.sin(u * 51 + 1)
    down = [[(c + 0.004 * math.sin(3 * v + c * 9), v) for v in np.linspace(0.0, 1.0, 14)] for c in (0.235, 0.772, 0.988)]
    round_ = [(float(u), float(sag(u))) for u in np.linspace(0, 1, 70)]
    for way in down:
        k.line(way, 0.0022, "#5b4a5e")
        for (u, v), (u1, v1) in zip(way, way[1:]):
            for a in (0.1, 0.6):
                k.line([(u + 0.0075 + (u1 - u) * b, v + (v1 - v) * b) for b in (a, a + 0.25)], 0.0014, LILAC_DARK)
    k.line(round_, 0.0045, "#6c5a69")
    k.line([(u, v + 0.006) for u, v in round_], 0.0022, "#5b4a5e")
    for i in range(110):
        u = (i + 0.2) / 110
        k.line([(u, float(sag(u)) - 0.016), (u + 0.0045, float(sag(u + 0.0045)) - 0.016)], 0.0022, LILAC_DARK)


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
    for (u, v), wide, high, lean, colour, seed in (((0.650, 0.42), 0.034, 0.040, 0.16, CREAM, 2), ((0.166, 0.50), 0.034, 0.036, -0.16, SASH, 3), ((0.360, 0.34), 0.028, 0.030, -0.10, PATCH, 4)):
        p = s.patch(150, 150, colour)
        weave(p, seed, 0.02)
        p.emboss(lambda a, b: 0.45 * np.sin(a * 150 * 0.9) * np.sin(b * 150 * 0.9) + 1.0 * smooth(0.05, 0.12, np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))) - 0.5)
        x, y = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(1, -1, 7))
        x, y = x + 0.05 * np.sin(3 * y + seed), y + 0.05 * np.sin(3 * x + 2 * seed)
        # Its true shape on cloth that leans: what one step along each side of the grid is across and up.
        du, dv = ((face.at(u + a, v + b) - face.at(u - a, v - b)) / 0.06 for a, b in ((0.03, 0), (0, 0.03)))
        side = du * [1, 0, 1] / np.linalg.norm(du * [1, 0, 1])
        back = np.linalg.inv(np.array([[du @ side, dv @ side], [du[1], dv[1] * np.linalg.norm(dv) / abs(dv[1])]]))

        def at(x, y, off):
            e, f = (x * math.cos(lean) - y * math.sin(lean)) * wide, (x * math.sin(lean) + y * math.cos(lean)) * high
            i, j = u + 0 * e, v + 0 * e
            for _ in range(5):  # steps towards the right place, as the cloth is not flat
                now = face.at(i, j) - face.at(np.array(u), np.array(v))
                de, df = e - now @ side, f - now[..., 1] * np.linalg.norm(dv) / abs(dv[1])
                i, j = i + 0.8 * (back[0, 0] * de + back[0, 1] * df), j + 0.8 * (back[1, 0] * de + back[1, 1] * df)
            return face.at(i, j) + face.normal(i, j) * off

        s.part.sheet(at(x, y, 0.0042), 0.003, p, s.low, away=(0, 0.7, 0))
        thread = s.plain(THREAD)
        for a, b, c, d in [(k, 1, 0, 1) for k in (-0.7, 0, 0.7)] + [(k, -1, 0, -1) for k in (-0.6, 0.1, 0.75)] + [(1, k, 1, 0) for k in (-0.6, 0.2, 0.8)] + [(-1, k, -1, 0) for k in (-0.75, 0, 0.7)]:
            w = np.linspace(-1, 1, 4)
            way = [at(np.array(a + c * t * 0.17), np.array(b + d * t * 0.17), 0.0040 + 0.0032 * (1 - t * t) + 0.0012) for t in w]
            s.part.tube(np.array(way), [0.0010, 0.0018, 0.0018, 0.0010], thread, s.low, sides=5)


def girdle(s):
    """A long cloth, wound twice and knotted at the left, over it a narrow belt that carries the tools."""
    p = s.patch(900, 200, SASH)
    weave(p, 11, 0.012)
    b, t = np.linspace(-180, 180, 73), np.linspace(0, 1, 13)
    bb, tt = np.meshgrid(b, t)
    # Its folds run round, slip up and down, and gather towards the knot.
    wander = 0.10 * np.sin(bb * D + 0.6) + 0.05 * np.sin(3 * bb * D)
    folds = [(0.24, 0.8), (0.50, -0.9), (0.76, 0.6)]
    ridge = sum(0.0065 * np.exp(-(((tt - c - g * wander) / 0.075) ** 2)) for c, g in folds)
    y = BELT + 0.034 - 0.086 * tt + 0.006 * np.sin(2 * bb * D + 1) * (tt - 0.5)
    s.part.grid(torso(bb * D, y, 0.036 + 0.010 * np.sin(math.pi * tt) ** 0.6 - ridge), p, trunk, away=np.stack([t * 0, y.mean(1), t * 0], 1))
    relief.creased(p, [[((x + 180) / 360, c + g * (0.10 * math.sin(x * D + 0.6) + 0.05 * math.sin(3 * x * D))) for x in np.linspace(x0, x0 + 150, 9)] for (c, g), x0 in zip(folds * 2, (-176, -150, -170, 10, 24, 0))], 7, 0.6, 0.66)
    knot(s, p)
    s.belt(BELT - 0.030, 0.020, 0.006, 0.0465, s.plain(HIDE), tilt=0.008)
    at, f = on_torso(10 * D, BELT - 0.025, 0.072)
    s.buckle(at, f, 0.018, 0.020, s.plain(BRASS, "metal"), trunk, 0.0040)
    ring_on_belt(s)
    # Two scrolls in a loop at the right hip.
    paper = s.plain(PAGE)
    near = lambda v: {"hips": np.full(len(v), 0.85), "rightUpperLeg": np.full(len(v), 0.15)}
    for a, lean, long in ((-66, 0.10, 0.092), (-80, -0.06, 0.080)):
        at, f = on_torso(a * D, BELT - 0.050, 0.070)
        way = np.stack([at + f[1] * (0.055 - 2 * long * v) + f[0] * lean * (0.055 - 2 * long * v) for v in (0, 0.33, 0.66, 1)])
        s.part.tube(way, 0.0175, paper, near, sides=9)
        for v in (0, -1):
            s.part.blob(way[v], (0.0185, 0.007, 0.0185), s.plain(HIDE), near, axes=f, n=6)
    for a in (-67, -79):  # two thongs carry their holder
        t0, g = on_torso(a * D, BELT - 0.030, 0.0535)
        s.part.blob(t0, (0.007, 0.017, 0.004), s.plain(HIDE), near, axes=g, square=(0.4, 0.4), n=6)
        s.part.tube(np.array([t0 - g[1] * 0.004, t0 - g[1] * 0.018 + g[2] * 0.016, t0 - g[1] * 0.032 + g[2] * 0.030]), 0.0048, s.plain(HIDE), near, sides=5)
    at, f = on_torso(-73 * D, BELT - 0.062, 0.070)
    s.part.blob(at, (0.046, 0.011, 0.024), s.plain(LEATHER_DARK), near, axes=f, square=(0.4, 0.7), n=7)


def ring_on_belt(s):
    """An astrolabe's ring: a leather loop goes round the belt, a thong hangs from it, and the brass hangs in the thong's eye.
    It goes with the cloth that lies over the thigh, so it never sinks into it. An orb that is not in the hand rests in its claws."""
    brass, hide = s.plain(BRASS, "metal"), s.plain(HIDE)
    top, f = on_torso(-38 * D, BELT - 0.030, 0.050)
    out = np.array([f[2][0], 0, f[2][2]]) / math.hypot(f[2][0], f[2][2])
    side, up = np.cross([0, 1.0, 0], out), np.array([0, 1.0, 0])
    near = "rightFrontFollow80"
    # The loop: over the belt, and closed under it with a stud.
    s.part.blob(top + out * 0.006, (0.0155, 0.019, 0.0075), hide, "hips", axes=np.stack([side, up, out]), square=(0.4, 0.4), n=7)
    s.part.blob(top + out * 0.014 - up * 0.004, (0.006, 0.006, 0.004), brass, "hips", axes=np.stack([side, up, out]), n=6)
    eye = top + out * 0.020 - up * 0.050
    hold = lambda p: {"hips": smooth(eye[1] + 0.004, top[1] - 0.012, p[:, 1]), near: 1 - smooth(eye[1] + 0.004, top[1] - 0.012, p[:, 1])}
    s.part.tube(spline(np.array([top + out * 0.004 - up * 0.008, top + out * 0.012 - up * 0.028, eye - up * 0.004]), 7), 0.0085, hide, hold, sides=6, flat=0.45, up=out)
    mid = eye + out * 0.026 - up * 0.050
    r = 0.040
    c = np.linspace(0, TAU, 25)[:-1]
    # One ring upright, one level, a needle through both.
    s.part.tube(mid + np.cos(c)[:, None] * side * r + np.sin(c)[:, None] * up * r * 1.12, 0.0040, brass, near, loop=True, up=out, sides=6)
    s.part.tube(mid + np.cos(c)[:, None] * side * r * 0.96 + np.sin(c)[:, None] * (out * 0.93 + up * 0.36) * r * 0.90, 0.0040, brass, near, loop=True, up=up, sides=6)
    s.part.tube(np.array([eye - up * 0.006 + out * 0.004, eye - up * 0.002 + out * 0.012, mid + up * r * 1.12]), 0.0046, brass, near, sides=6)
    s.part.blob(mid - up * r * 1.16, (0.0065, 0.011, 0.0065), brass, near, axes=np.stack([side, up, out]), n=6)
    s.bones["orb"] = (near, tuple(float(v) for v in mid))


def knot(s, p):
    """The sash's knot before the left hip, and its two ends, which hang down over the robe."""
    at, f = on_torso(26 * D, BELT + 0.004, 0.056)
    near = "hips"
    s.part.blob(at, (0.026, 0.030, 0.019), p, near, axes=f, square=(0.8, 0.8), n=9)
    for m in (-1, 1):
        s.part.blob(at + f[0] * 0.026 * m, (0.020, 0.036, 0.013), p, near, axes=f, square=(0.9, 0.9), n=7)
    for a, lean, long, wide, seed in ((22, -7, 0.400, 0.072, 1), (31, 6, 0.290, 0.062, 2)):
        c = s.patch(150, 460, SASH)
        weave(c, 13 + seed, 0.015)
        relief.creased(c, [[(0.32, 0.02), (0.30, 0.4), (0.36, 0.86)], [(0.64, 0.02), (0.68, 0.3), (0.63, 0.62)]], 8, 0.9, 0.68)
        for v in (0.945, 0.965):
            c.line([(0, v), (1, v)], 0.018, HIDE)
        u, v = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 20))
        high = BELT - 0.006 - long * v + 0.012 * u * v * seed
        w = wide * (0.30 + 0.70 * smooth(0, 0.35, v))
        d = BELT - high
        base = on_torso(a * D, BELT, 0.052)[0]
        x = base[0] + (0.012 * lean / 7 + 0.030 * lean / 7 * v) + u * w / 2
        # It lies on the skirt, which comes forward the lower it gets.
        z = base[2] + 0.012 + 0.150 * d - 0.35 * (x - base[0]) * np.sign(1) + 0.006 * np.cos(u * 4.2 + 2 * v + seed) * smooth(0, 0.2, v) + 0.003 * seed
        q = np.stack([x, high, z], -1)
        # It hangs on the cloth that follows the thigh, and swings on that.
        tops = [tuple(map(float, q[i, 5])) for i in (0, 6, 13, 19)]
        near = s.chains(f"sash{seed}", [tops], lambda p, long=long: (p[:, 0] * 0, np.clip((BELT - 0.006 - p[:, 1]) / long, 0, 1) * 3), parent="leftFrontFollow80", stiff=2.4, gravity=0.35, drag=0.40, radius=0.02)
        s.part.sheet(q, 0.004, c, near, away=(0, 0.8, -0.3))


def collar(s):
    """A knitted tube, much too long for the neck, so that it slumps in two thick rolls; in front it hangs lowest."""
    ribs = 44
    n = ribs * 4
    b, k = np.linspace(0, 360, n + 1), np.linspace(0, 1, 20)
    bb, kk = np.meshgrid(b, k)
    front = np.clip(np.cos(bb * D), 0, 1) ** 1.6
    back = np.clip(-np.cos(bb * D), 0, 1) ** 1.6
    knots = [0, 0.14, 0.24, 0.36, 0.48, 0.56, 0.68, 0.80, 0.92, 1]
    at = lambda *v: curve(knots, np.array(v)[:, None])(kk)[..., 0]
    #        inside      lip           upper roll   crease  lower roll           under
    r = at(0.066, 0.070, 0.083, 0.104, 0.118, 0.116, 0.140, 0.154, 0.148, 0.120)
    y = at(1.372, 1.416, 1.440, 1.440, 1.414, 1.396, 1.396, 1.370, 1.342, 1.338)
    side = np.abs(np.sin(bb * D)) ** 3
    r = r + side * at(0, 0, 0, 0, 0.006, 0.018, 0.012, 0.014, 0.014, 0.010) + at(0, 0, 0, 0, 0.002, 0.007, 0.002, 0, 0, 0)
    r = r + front * at(0.002, 0.006, 0.012, 0.018, 0.022, 0.012, 0.016, 0.020, 0.016, 0.0)
    y = y - front * at(0.030, 0.040, 0.044, 0.046, 0.050, 0.058, 0.060, 0.066, 0.070, 0.060) - back * at(0, 0, 0.004, 0.008, 0.010, 0.010, 0.014, 0.020, 0.022, 0.016) + side * at(0, 0, 0, 0, 0.006, 0.016, 0.012, 0.012, 0.012, 0.012) + at(0, 0, 0, 0, 0.003, 0.008, 0.004, 0, 0, 0)
    y = y - side * at(0.004, 0.012, 0.014, 0.013, 0.010, 0.006, 0.002, 0, 0, 0) - back * at(0, 0.010, 0.012, 0.010, 0.006, 0, 0, 0, 0, 0)
    r = r - side * at(0, 0.002, 0.005, 0.007, 0.005, 0, 0, 0, 0, 0)
    # No two sides alike: the rolls slip past each other, one swells where the other thins.
    slip = np.sin(bb * D * 1.0 + 0.9) + 0.6 * np.sin(2 * bb * D - 0.5)
    roll = np.sin(math.pi * np.clip((kk - 0.2) / 0.36, 0, 1)) - np.sin(math.pi * np.clip((kk - 0.56) / 0.40, 0, 1))
    r, y = r + 0.0055 * slip * roll, y + 0.0050 * slip * np.sin(math.pi * kk)
    # The ribs are real: round cords with deep lines between, that lean a little as the tube twists.
    phase = bb / 360 * ribs + 0.9 * kk
    rib = np.abs(np.cos(math.pi * phase)) ** 0.8
    swell = np.stack([np.gradient(y, axis=0), -np.gradient(r, axis=0)], -1)
    swell = swell / np.linalg.norm(swell, axis=-1, keepdims=True)
    bump = 0.0068 * (rib - 0.5) * smooth(0, 0.12, kk)
    r, y = r - swell[..., 0] * bump, y - swell[..., 1] * bump
    x, z = ring(bb * D, r * (1.06 + 0.10 * kk), r * 0.95, r * 0.97, 2.0)
    q = np.stack([x, y, z - 0.012], -1)
    p = s.patch(1500, 420, CREAM)
    weave(p, 9, 0.006)
    # Stitches down each cord, and the dark between two.
    u, v = np.meshgrid((np.arange(p.w) + 0.5) / p.w, (np.arange(p.h) + 0.5) / p.h)
    turn = u * ribs + 0.9 * v
    gap = np.abs(turn - 0.5 - np.round(turn - 0.5))
    p.shade(1 - 0.34 * smooth(0.13, 0.06, gap))
    lean = np.abs(turn - np.round(turn))
    p.shade(1 - 0.13 * smooth(0.72, 0.92, np.cos(2 * np.pi * (v * 26 - 0.9 * lean))) * smooth(0.10, 0.18, gap))
    for colour, e in (("#8f6f52", 1.25), (SINGED, 0.85), (BURNT, 0.45)):  # one spark fell on it, at the left
        p.poly([(0.112 + 0.0125 * e * math.cos(c) * (1 + 0.3 * math.sin(3 * c)), 0.70 + 0.050 * e * math.sin(c) * (1 + 0.25 * math.cos(4 * c))) for c in np.linspace(0, TAU, 24)], colour)
    s.part.grid(q, p, "chest")
    c = s.part.chunks[-1]
    # Out of the tube is away from the middle of its own section, not from the neck.
    if np.sum(c[1] * np.stack([-swell[..., 0] * np.sin(bb * D), -swell[..., 1], -swell[..., 0] * np.cos(bb * D)], -1).reshape(-1, 3)) < 0:
        c[1], c[3] = -c[1], c[3][:, ::-1]


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin, grow=-0.0018)
    sleeve(s.part, np.linspace(0.47, 0.626, 9), 0.0, skin, cap=False)
    p = s.patch(620, 640, LILAC)
    weave(p, 24, 0.007)
    x = np.concatenate([np.linspace(0.148, 0.34, 13), np.linspace(0.355, 0.515, 14)])
    # It hangs heavy under the arm, and creases where the elbow bends and where the cuff holds it.
    fall = lambda x: 0.012 * smooth(0.17, 0.30, x) + 0.040 * smooth(0.30, 0.47, x)
    way = [([(0.26, 0.20), (0.33, 0.34), (0.30, 0.50)], 0.013), ([(0.72, 0.16), (0.66, 0.34), (0.70, 0.52)], 0.013), ([(0.22, 0.56), (0.42, 0.62), (0.60, 0.56)], 0.014), ([(0.40, 0.98), (0.44, 0.80), (0.36, 0.66)], 0.013), ([(0.62, 0.98), (0.60, 0.82), (0.72, 0.68)], 0.013), ([(0.16, 0.97), (0.18, 0.82), (0.12, 0.70)], 0.012), ([(0.85, 0.97), (0.82, 0.80), (0.88, 0.66)], 0.012)]

    def push(a, xx):
        u, v = a / TAU + 0.5, (xx - x[0]) / (x[-1] - x[0])
        return -creases(u * 100, v, [([(c * 100, d) for c, d in points], deep, 0.016) for points, deep in way], 0.367) - 0.004 * np.exp(-(((xx - 0.206) / 0.007) ** 2))

    relief.creased(p, [points for points, _ in way], 8, 0.8, 0.70)
    seam = (0.206 - 0.148) / 0.367
    p.line([(0, seam), (1, seam)], 0.006, LILAC_DARK)  # set in low on the arm: it was cut for someone broader
    for j in range(34):
        p.line([((j + 0.2) / 34, seam + 0.022), ((j + 0.75) / 34, seam + 0.022)], 0.0035, LILAC_DARK)
    sleeve(s.part, x, np.interp(x, [0.148, 0.20, 0.215, 0.30, 0.40, 0.47, 0.515], [0.019, 0.024, 0.028, 0.034, 0.044, 0.052, 0.038]), p, push=push, drop=fall(x), cols=41)
    # Turned back twice: a thick knitted cuff, open so wide that the wrist looks thin in it.
    c = s.patch(840, 200, CREAM)
    weave(c, 26, 0.006)
    turn = lambda u: np.abs(u * 26 - np.round(u * 26))
    c.shade(lambda u, v: 1 - 0.32 * smooth(0.40, 0.46, turn(u)))
    c.shade(lambda u, v: 1 - 0.12 * smooth(0.72, 0.92, np.cos(2 * np.pi * (v * 14 - 0.9 * turn(u)))) * smooth(0.40, 0.34, turn(u)))
    xc = np.array([0.492, 0.486, 0.492, 0.510, 0.535, 0.560, 0.570, 0.572, 0.566, 0.552])
    grow = np.array([0.034, 0.042, 0.049, 0.0520, 0.052, 0.050, 0.046, 0.040, 0.034, 0.032])
    sleeve(s.part, xc, grow, c, push=lambda a, xx: 0.0045 * (np.abs(np.cos(13 * a)) ** 0.8 - 0.5) + 0.004 * np.cos(2 * a + 0.5), drop=0.032 + 0 * xc, cap=False, cols=105)
    # It turns back on itself, so its picture runs along the cloth and not along the arm.
    way = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xc), np.diff(grow)))])
    s.part.chunks[-1][2][1][:, 1] = np.repeat(0.02 + 0.96 * way / way[-1], 105)
    # Its dark inside, deep enough for the arm to come out of a hole and not out of a plate.
    deep = np.array([0.556, 0.53, 0.505, 0.500])
    sleeve(s.part, deep, [0.0335, 0.033, 0.026, 0.0], s.plain("#3b3039"), drop=[0.032, 0.031, 0.028, 0.012], cap=False, cols=25)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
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
    # The strap lies on the robe, wherever that bulges, and holds it down a little.
    way = spline([(150, 0.20), (128, 0.07), (90, 0.02), (52, 0.09), (32, 0.28), (4, 0.52), (-34, 0.71), (-72, 0.80), (-112, 0.78), (-150, 0.68)], 48)
    line = lies(way[:, 0], way[:, 1], 0.0075)
    out = np.stack([np.sin(way[:, 0] * D), 0.45 * smooth(0.3, 0.02, way[:, 1]), np.cos(way[:, 0] * D)], 1)
    belt = s.patch(700, 60, HIDE)
    relief.tooled(belt, "#a8794f", stitches=70)
    s.band(line, out, 0.030, 0.0055, belt, trunk, whole=True)
    at, g = on_torso(17 * D, float(lies(17, 0.41)[1]), 0.0)
    at = lies(17, 0.41, 0.0145)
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
        way = [(out, cy + 1.2 * U, deep(out)), *[(p[0] + 0.004, cy + 1.6 * U, p[2]) for p in (surface(a * D, 0.098) for a in (66, 76, 85))]]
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


def swinging_hem(s, low):
    """The robe's lower part goes with the legs, and on top of that swings a little: it trails, and settles after a stop."""
    own = {}
    for drop in [b for b in s.bones if "Drop" in b]:
        hem = re.sub(r"Drop\d+", "Hem", drop)
        names = [f"{s.name}:sway-{hem}-{i}" for i in (0, 1)]
        s.bones[names[0]] = (drop, s.bones[drop][1])
        s.bones[names[1]] = (names[0], s.bones[hem][1])
        s.springs.append({"joints": names, "stiff": 2.2, "gravity": 0.0, "drag": 0.16, "radius": 0.02})
        own[drop] = names[0]
    return lambda v: {own.get(b, b): w for b, w in low(v).items()}


def outfit():
    from pack import Entry

    s = Suit("outfit:quill")
    s.low = swinging_hem(s, s.drops(BELT, 0.090, (0.560, 0.19), (0.560, -0.19), HEM, 80, shins=(75, 50), soft=0.09))
    lower(s)
    robe(s)
    girdle(s)
    arms(s)
    collar(s)
    book(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def swing(h):
    """
    What is loose below the ears swings as one soft mass on four strings, two on each side. How much a point goes with
    each follows from its place alone, so locks that lie on one another stay so.
    """
    at = (-150, -84, 84, 150)
    rows = [[tuple(map(float, h.skin(a, y, o)[0])) for y, o in ((23, 6), (14, 7), (6, 7.5), (-2, 7.5))] for a in at]
    names = [[f"{h.name}:loose{k}-{i}" for i in range(4)] for k in range(4)]
    for own, row in zip(names, rows):
        for i, p in enumerate(row):
            h.bones[own[i]] = ("head" if i == 0 else own[i - 1], p)
        h.springs.append({"joints": own, "stiff": 3.6, "gravity": 0.10, "drag": 0.36, "radius": 0.015})

    def weights(p):
        a = np.degrees(np.arctan2(p[:, 0], p[:, 2]))
        c = np.interp(np.where(a < 0, a + 360, a), [0, 84, 150, 210, 276, 360], [2, 2, 3, 4, 5, 5])  # round the back, from left to right
        # The front hangs before the face: there it moves less.
        free = np.interp(np.abs(a), [40, 75], [0, 1])
        j = np.clip((24 - (p[:, 1] - CHIN) / U) / 9, 0, 2.6)
        hold = 1 - np.clip(j * 1.1, 0, 1) * free
        j = np.clip(j - 0.7, 0, 1.6)
        out = {"head": hold}
        for turn, own in enumerate((names[2], names[3], names[0], names[1]), 2):
            for i in range(3):
                out[own[i]] = np.clip(1 - np.abs(c - turn), 0, 1) * np.clip(1 - np.abs(j - i), 0, 1) * (1 - hold)
        return out

    return weights


def hair():
    """
    A bob that is short, thick and unruly: from the whorl few large locks run over the head, a pair before the ears and the rest
    swept back behind them. Their ends turn out at the jaw, no two alike, and one curl never stays down.
    """
    h = Locks("hair:quill", young(), 11)
    loose = swing(h)
    # Behind the ears: the inside in shade, close to the neck, and over it a quiet dome.
    def hem(a0, a1, n, tip, notch, off, seed):
        rng = np.random.default_rng(seed)
        return [(a + rng.uniform(-3, 5), tip + rng.uniform(-1.6, 1.8), off + 1.2) if i % 2 == 0 else (a, notch + rng.uniform(-1.4, 1.4), off) for i, a in enumerate(np.linspace(a0, a1, 2 * n + 1))]

    plain = h.picture(120, 200, base=125)
    h.sheet(hem(107, 253, 6, 2.2, 6.0, 2.6, 3), plain, crown=40, near=0.6, mid=3.0, rows=9, per=4, weights=loose)
    ways = [([(c, h.rng.uniform(0.32, 0.55)), (c, 0.75), (c, 1.0)], 3.2, 0.50) for c in np.arange(1, 10, 2) * 0.2] + [([(c + 0.05, 0.62), (c + 0.03, 0.80), (c + 0.02, 0.95)], 2.4, 0.74) for c in np.arange(0, 10, 2) * 0.2]
    dome = h.picture(700, 470, lines=ways, lights=[q for c in (0.40, 1.0, 1.6) for q in h.torn(0.34, 0.05, c - 0.14, c + 0.16, 3)])
    h.sheet(hem(122, 238, 5, 4.6, 8.6, 6.6, 5), dome, crown=41.4, near=3.4, mid=6.0, rows=14, per=5, weights=loose)
    # The scalp at the crown, under all roots.
    under = h.picture(60, 60, base=175)
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 9))
    edge = 32 - 11 * smooth(52, 86, np.abs(aa)) - 7 * smooth(108, 128, np.abs(aa))  # open over the face and the ears
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + edge * k, 1.4 - 0.9 * (k > 0.99))[0], under, "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    # Pairs. On her left (u 1) they end a little higher or lower than on her right.
    pairs = [
        # Over the dome, their ends turned outwards at different heights.
        (lambda u: [(172 + 5 * u, 41, 1.5), (166 + 7 * u, 35, 4.8 + 0.5 * u), (162 + 9 * u, 27, 6.8 + 0.6 * u), (160 + 9 * u, 18, 7.6 + 0.6 * u), (159 + 8 * u, 9, 8.2 + 0.5 * u), (165 + 9 * u, 3.2 - 1.2 * u, 11.8)], 4.7, 2, (0.33, 0.05), dict(dark=0.0)),
        (lambda u: [(150, 41, 1.5), (145, 35, 4.6), (142, 27, 6.6), (141, 18, 7.6), (140, 11, 8.8), (131 - 4 * u, 5.6 + u, 15.0)], 4.4, 2, None, {}),
        # Swept back over the ear, and out at the jaw.
        (lambda u: [(100, 41, 1.6), (102, 35, 4.6), (108, 27, 6.0), (121, 18.6, 6.4), (126, 10.4, 7.8), (115, 6.0 - 1.2 * u, 14.6)], 4.3, 2, None, {}),
        (lambda u: [(112, 40, 1.6), (119, 33, 4.8), (128, 25, 6.8), (131, 17, 8.0), (126, 11.2 - u, 10.6), (112, 9.6 - 1.4 * u, 17.0)], 2.9, 1, None, {}),
        # The one that never lies down: it leaves the others above the ear and runs out behind.
        (lambda u: [(96, 40, 2.0), (106, 34, 4.9), (113, 28, 6.9), (120, 23.4, 8.6), (126, 20.4 - 0.6 * u, 11.8), (128, 19.6 - 0.8 * u, 17.0)], 2.7, 1, None, dict(belly=0.42)),
        # From the parting down before the ear and in at the jaw, with a thin one on its front edge.
        (lambda u: [(62, 41, 1.6), (69, 35, 4.6), (75, 27, 6.0), (79, 18, 6.4), (79, 9, 6.0), (70, 0.9 + 1.2 * u, 5.0)], 3.0, 2, (0.33, 0.05), dict(belly=0.55, dark=0.6)),
        # Behind it a narrow one, just before the ear: it ends higher and turns back.
        (lambda u: [(74, 41, 1.4), (80, 35, 4.0), (85, 27, 5.2), (87, 19, 5.4), (85, 12.5, 5.2), (89, 7.6 - u, 6.2)], 1.5, 1, None, dict(belly=0.42, dark=0.8)),
        (lambda u: [(56, 41, 1.6), (60, 35, 4.9), (68, 27, 6.5), (74, 18, 6.9), (74, 10.5, 6.2), (63, 6.4 + 1.2 * u, 5.0)], 1.6, 1, None, dict(belly=0.5, cols=5)),
    ]
    for path, wide, lines, light, how in pairs:
        picture = h.painted(wide, lines, light, how.pop("dark", 1.0))
        for s in (-1, 1):
            h.lock(path(s > 0), wide, picture, s, weights=loose, **how)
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
    wide = (6.3 + 0.7 * np.cos(a)) * U * np.cos(e)
    h.part.grid(np.stack([wide * np.sin(a), top + 0.002 + 3.0 * U * np.sin(e), wide * np.cos(a) - 0.002], -1), crown, "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
    h._light(h.part.chunks[-1])
    h.part.chunks[-1][5] = 0.0  # no line round it: the locks rise out of it
    curl = np.array([(0, 0.0, 0), (-2.6, 3.8, 0.4), (-2.5, 7.2, 0.9), (0.7, 9.0, 1.2), (3.3, 7.4, 1.4), (2.9, 4.9, 1.6)]) * U + [0, top + 0.012, 0]
    h.skins = [h.picture(60, 200, lines=[([(1, 0.2), (1.1, 0.5), (1, 0.9)], 3, 0.6)])]
    h.blade(curl, 1.15 * U, raw=True, up=(0, 0.1, 1.0), n=22, root=0.55, belly=0.45, thick=0.7, cup=0, sides=7, straight=(0, 1), weights=h.chain("curl", curl[[0, 1, 2, 4]], stiff=3.4, gravity=0.0, drag=0.22, radius=0.005))
    return h
