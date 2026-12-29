"""Mother Anselma, healer: she has closed more wounds than most knights have made.

A robe of stone grey to the ankles with wide sleeves, a band of old rose down its front; over it a cape in the same rose, long
behind, that a silver brooch really closes. A plain silver circlet, grey hair in a bun. Her orb rests in a ring at the belt.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from dorn import unseen
from drawn import tone, under, wedge
from herohair import Wig
from mesh import METALS, TAU, curve, smooth, spline, unit
from odo import BELT, HEM
from odo import skirt_at as _skirt_at
from outfits import D, Suit, boots, legs, weave
from tomas import loop

IVORY, IVORY_DARK = "#a09b96", "#736e6b"
ROSE, ROSE_DARK = "#78585a", "#543b3f"
GOLD, GOLD_DARK = "#97804f", "#5f4b30"
WOOL, WOOL_DARK = "#8f6e69", "#765652"  # the fringe of the cape
THREAD, GROUND = "#b0925a", "#5e4238"  # the border: raised thread on its own dark ground
SILVER, SILVER_LOW, STONE = "#a3a9ae", "#6f767d", "#c3ccd4"
METALS.update((SILVER, SILVER_LOW, THREAD))
HIDE, BOOT = "#4a372c", "#54412f"
SHADE = (0.79, 0.74, 0.76)
ROSE_SHADE = (0.70, 0.66, 0.74)
LEG, UP = 0.985, -0.95 * 0.015


# --- her build: small, a little round ---------------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.12) ** 2))[..., None]
    return (np.array([1.02, 1, 1.06]) + girth * np.array([0.05, 0, 0.05])) * (1 - k) + np.array([1.01, 1, 1.01]) * k


U = planes.U
hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.158, 0.138, 0.114, 0.108, 0.064, 0.034, 0.026])
EAR = np.array([0.0785, CHIN + 0.0860, -0.0090])
JAW = planes.under_chin(planes.tender, 0.0010, runs_out=40, ends=(84, 40))
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.tender, _wide, LEG, UP, hairline, breast=1.33)


# --- the robe -------------------------------------------------------------------------------------------------------------


FOLDS = ((-164, 0.038, 0.02, 1, -8), (-128, 0.042, 0.05, 1, 7), (-92, 0.022, 0.0, 0.58, 5), (-66, 0.036, 0.03, 1, -9), (-30, 0.018, 0.42, 1, 5), (46, 0.027, 0.03, 1, 7), (74, 0.024, 0.0, 0.66, -6), (100, 0.044, 0.04, 1, 7), (140, 0.032, 0.28, 1, -7))


def skirt_at(a, y, out=0.0):
    return _skirt_at(a, y, out, FOLDS)


def over(a, t):
    return 0.022 + 0.016 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.62) / 0.30) ** 2)) 


def border(s, q, away, near, wide, sides="lbr"):
    """A border sewn along a garment's edges: a strip between two cords, and on it, as thick as thread really lies, a stem that winds and
    a leaf in each of its bends."""
    face = relief.Surface(q, away)
    ground = s.patch(120, 60, GROUND)
    weave(ground, 8, 0.02)
    lines = relief.hemmed(face, wide, sides=sides)
    relief.braid(s.part, face, lines, ground, near, s.plain(GOLD))
    outer, inner = (np.asarray(x, float) for x in lines)
    way = np.stack([face.at(*(outer * (1 - k) + inner * k).T) for k in (0.0, 0.5, 1.0)])
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(way[1], axis=0), axis=1))]
    count = max(2, round(long[-1] / 0.036))
    to = lambda x, k: np.stack([np.interp(x, long, (outer * (1 - k) + inner * k)[:, i]) for i in (0, 1)], -1)
    x = np.linspace(0.004, long[-1] - 0.004, count * 3 + 1)
    turn = x / long[-1] * count * np.pi
    uv = np.stack([to(a, 0.5 + 0.20 * math.sin(b)) for a, b in zip(x, turn)])
    up = np.stack([face.normal(*c) for c in uv])
    thread = s.plain(THREAD)
    s.part.tube(np.stack([face.at(*c) for c in uv]) + up * 0.0040, 0.0016, thread, near, sides=3, up=up)
    for i in range(count):
        a, m = (i + 0.5) / count * long[-1], (-1) ** i
        c = to(a, 0.5 - 0.16 * m)
        n = face.normal(*c)
        ahead = unit(face.at(*to(min(a + 0.008, long[-1]), 0.5)) - face.at(*to(max(a - 0.008, 0), 0.5)))
        side = np.cross(n, ahead)
        for lean in (-1, 1):
            d = unit(ahead * lean * 0.85 - side * 0.5 * m * float(np.sign((face.at(*to(a, 0.0)) - face.at(*to(a, 1.0))) @ side) or 1))
            s.part.blob(face.at(*c) + n * 0.0040 + d * 0.0052, (0.0066 * wide / 0.026, 0.0027, 0.0022), thread, near, axes=np.stack([d, np.cross(n, d), n]), n=4)


def fringe(s, q, away, near, long, step, patch):
    """Along the hem, thread beside thread, of slightly different length; every third is darker, or they read as one strip."""
    face = relief.Surface(q, away)
    u = np.linspace(0, 1, 400)
    way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.stack([face.at(k, 1.0) for k in u]), axis=0), axis=1))]
    for i, x in enumerate(np.arange(step / 2, way[-1], step)):
        k = float(np.interp(x, way, u))
        at, out = face.at(k, 1.0), face.normal(k, 1.0)
        end = long * (1 + 0.13 * math.sin(i * 2.4) + 0.07 * math.sin(i * 5.1))
        s.part.tube([at + out * 0.002 + [0, 0.003, 0], at + out * 0.004 - [0, end * 0.45, 0], at + out * 0.002 - [0.003 * math.sin(i * 1.7), end, 0]], [step * 0.40, step * 0.46, step * 0.30], patch[i % 3 == 2], near, sides=4)


def inner(a, t):
    """The robe's upper part, drawn in where only the cape is seen: leaning on her hand she pulls the cape close to it."""
    d = np.abs(np.degrees(a))
    return over(a, t) - 0.012 * np.exp(-(((d - 52) / 20) ** 2)) * smooth(0.02, 0.2, t) * smooth(1.0, 0.8, t)


def robe(s):
    p = s.patch(1100, 420, IVORY)
    weave(p, 7, 0.006)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.05), wedge(0.70, 0.46, 0.65, 1.0, 0.055), wedge(0.13, 0.4, 0.09, 1.0, 0.05), wedge(0.86, 0.45, 0.90, 1.0, 0.05)], SHADE)
    relief.creased(p, [[(0.31, 0.52), (0.35, 0.75), (0.365, 0.98)], [(0.70, 0.56), (0.665, 0.78), (0.65, 0.98)]], 9, 1.1, 0.66)
    s.wrap(BELT - 0.02, lambda a: 1.402 - 0.030 * np.exp(-(((np.abs(a) - 90) / 36) ** 2)), inner, p, rows=20, cols=57)
    c = s.patch(400, 110, IVORY)
    weave(c, 9, 0.014)
    s.collar(c, 1.392, 1.446, 0.078, 0.076, gap=0, thick=0.007, flare=0.004)
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 22)
    aa, tt = np.meshgrid(a, t)
    y = BELT - (BELT - HEM) * tt * pleats.hem(aa, 2.2, 0.020, FOLDS)
    # Behind the rose band it steps back, or its folds come through where the bend of a knee pulls both.
    q = skirt_at(aa, y, -0.018 * smooth(17, 11, np.abs(aa)) * smooth(0.40, 0.50, y) * smooth(BELT, BELT - 0.06, y))
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 760, IVORY)
    weave(k, 5, 0.006)
    tone(k, [under(0.07, 0.01, 4)], SHADE)
    pleats.drawn(k, FOLDS, SHADE, 5)
    # Knelt through beside many beds, and mended with a piece of the cape.
    relief.mended(k, [(0.545, 0.60), (0.592, 0.585), (0.598, 0.70), (0.55, 0.715)], ROSE, IVORY_DARK, 0.34)
    k.rect(0, 0.950, 1, 1, IVORY_DARK)
    k.emboss(lambda u, v: 1.6 * smooth(0.946, 0.950, v) - 1.5 * np.exp(-(((v - 0.962) / 0.0035) ** 2)) * smooth(-0.2, 0.3, np.cos(u * TAU * 150)))
    # The lining lies deep behind the cloth, except at both edges: in the short list for playing distance (far.mjs) the folds are plainer,
    # and its dark hull came through them.
    deep = 0.008 + 0.018 * smooth(0, 0.12, tt) * smooth(1, 0.86, tt)
    s.part.sheet(q, deep[..., None], k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(IVORY_DARK), closed=True)


def band(s):
    """Old rose down the middle, from under the cape and under the belt, to a point with a short fringe."""
    end = 0.400
    ys = np.concatenate([np.linspace(1.392, BELT + 0.012, 10), np.linspace(BELT - 0.006, end, 18)])
    w = np.linspace(-1, 1, 13)
    rows = []
    for y in ys:
        point = 0.085 * (1 - np.abs(w)) * smooth(0.62, end, y)
        yy = y - point
        a = w * 17 * (1 + 0.05 * max(0.0, BELT - y))
        if y > BELT:
            t = (1.410 - yy) / (1.410 - BELT + 0.02)
            rows.append(np.array([on_torso(b * D, v, float(over(b, k)) + 0.009 - 0.004 * float(smooth(1.08, BELT, v)))[0] for b, v, k in zip(a, yy, t)]))
        else:
            rows.append(skirt_at(a, yy, 0.018))
    q = np.stack(rows)
    # Two soft folds under the belt.
    n = relief.Surface(q, (0, 0.9, -0.1)).n
    low = smooth(BELT - 0.03, BELT - 0.25, ys)[:, None]
    q = q - n * (low * 0.008 * (np.exp(-(((w - 0.30) / 0.16) ** 2)) + np.exp(-(((w + 0.36) / 0.16) ** 2))))[..., None]
    p = s.patch(300, 1100, ROSE)
    weave(p, 41, 0.007)
    tone(p, [[(0, 0.355), (1, 0.355), (1, 0.385), (0, 0.385)]], ROSE_SHADE)
    relief.creased(p, [[(0.40, 0.03), (0.42, 0.2), (0.45, 0.34)], [(0.655, 0.44), (0.65, 0.7), (0.645, 0.92)], [(0.32, 0.44), (0.32, 0.66), (0.315, 0.86)]], 8, 1.1, 0.66)
    near = lambda v: (lambda k, a_, b_: {n: a_.get(n, 0) * (1 - k) + b_.get(n, 0) * k for n in set(a_) | set(b_)})(smooth(BELT + 0.01, BELT - 0.01, v[:, 1]), trunk(v), s.low(v))
    s.part.sheet(q, 0.006, p, near, away=np.stack([ys * 0, q[..., 1].mean(1), ys * 0], 1), lining_patch=s.plain(ROSE_DARK))
    border(s, q, (0, 0.9, -0.1), near, 0.019)
    # Its fringe: every thread hangs by itself.
    face = relief.Surface(q, (0, 0.9, -0.1))
    gold = s.plain(GOLD)
    for i, u in enumerate(np.linspace(0.025, 0.975, 23)):
        at, out = face.at(u, 1.0), face.normal(u, 1.0)
        long = 0.030 + 0.004 * math.sin(i * 2.4)
        s.part.tube([at + out * 0.002 + [0, 0.002, 0], at + out * 0.004 - [0, long * 0.5, 0], at + out * 0.003 - [0.0015 * math.sin(i * 1.7), long, 0]], [0.0034, 0.0044, 0.0026], gold, near, sides=5)


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(520, 560, IVORY)
    weave(p, 24, 0.014)
    tone(p, [wedge(0.32, 0.30, 0.24, 1.0, 0.14), wedge(0.66, 0.34, 0.74, 1.0, 0.16), [(0.15, 0.44), (0.5, 0.50), (0.85, 0.43), (0.5, 0.56)]], SHADE)
    relief.creased(p, [[(0.32, 0.32), (0.28, 0.62), (0.24, 0.92)], [(0.66, 0.36), (0.70, 0.64), (0.74, 0.92)], [(0.24, 0.45), (0.46, 0.50), (0.70, 0.46)]], 9, 1.1, 0.66)
    p.rect(0, 0.93, 1, 1, IVORY_DARK)
    x = np.concatenate([np.linspace(0.148, 0.34, 9), np.linspace(0.36, 0.560, 11)])
    off = np.interp(x, [0.148, 0.24, 0.36, 0.45, 0.560], [0.004, 0.008, 0.022, 0.040, 0.057])
    push = lambda a, xx: 0.007 * np.cos(4 * a + 0.6) * smooth(0.36, 0.54, xx)
    sleeve(s.part, x, off, p, push=push, drop=0.036 * smooth(0.36, 0.560, x))
    # Under the cape nobody sees it, and its elbow came through when she leans on her hand.
    unseen(s.part.chunks[-1], lambda q: q[:, 0] < 0.33)
    # Its mouth, dark inside.
    xi = np.array([0.560, 0.535, 0.49])
    sleeve(s.part, xi, [0.057, 0.048, 0.0], s.plain(IVORY_DARK), push=lambda a, xx: 0.007 * np.cos(4 * a + 0.6), drop=0.036 * smooth(0.36, 0.560, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)


# --- the cape -------------------------------------------------------------------------------------------------------------


def cape(s):
    u, t = np.linspace(0, 1, 97), np.linspace(0, 1, 16) ** 0.92
    uu, tt = np.meshgrid(u, t)
    lo = 2.5 + 23 * tt**1.25
    aa = lo + uu * (360 - 2 * lo)
    far = np.minimum(aa, 360 - aa)
    long = curve([0, 25, 50, 90, 130, 180], [0.215, 0.240, 0.272, 0.310, 0.440, 0.560])(far)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34, 0.45, 0.57],
        [[0.092, 0.088, 0.090], [0.124, 0.104, 0.108], [0.174, 0.132, 0.126], [0.220, 0.156, 0.143], [0.246, 0.171, 0.156], [0.261, 0.178, 0.167], [0.274, 0.184, 0.178], [0.283, 0.188, 0.188], [0.292, 0.195, 0.205], [0.300, 0.200, 0.228]],
    )(d)
    f = 0.0145 * smooth(0.10, 0.95, tt) * (np.cos(aa * D * 8 + 0.8 * tt) + 0.30 * np.cos(aa * D * 13 + 1))
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.418 - d, z - 0.010], -1)
    p = s.patch(1500, 700, ROSE)
    weave(p, 13, 0.007)
    valleys = [((180 * (2 * k + 1) - 0.4 / D) / 8 % 360 - 20) / 320 for k in range(8)]
    valleys = [v for v in valleys if 0.05 < v < 0.95]
    tone(p, [under(0.09, 0.01, 4)], ROSE_SHADE)
    relief.creased(p, [[(v, 0.24), (v + 0.001, 0.55), (v - 0.004, 0.80)] for v in valleys], 9, 1.1, 0.66)
    share = s.cloth_over(85)

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.010)))
        # In front it follows her right arm later: she sits leaning back on that hand. On the left the mace needs the room.
        w = smooth(0.10, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(155, 112, b) * np.where(v[:, 0] > 0, smooth(20, 52, b), smooth(30, 78, b))
        left = v[:, 0] > 0
        low = 0.5 * smooth(1.15, 0.95, v[:, 1]) * (1 - w)  # the long back part goes half with the hips
        return {share: w * left, share.replace("left", "right"): w * ~left, "chest": 1 - w - low, "hips": low}

    near = s.gives_way(near)
    s.part.sheet(q, 0.007, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(ROSE_DARK))
    border(s, q, (0, 1.2, -0.02), near, 0.026)
    fringe(s, q, (0, 1.2, -0.02), near, 0.046, 0.0105, [s.plain(WOOL), s.plain(WOOL_DARK)])
    # Its collar stands, and falls outwards.
    a = np.linspace(9, 351, 61)
    k = np.linspace(0, 1, 7)
    ab, kk = np.meshgrid(a, k)
    side = np.minimum(ab, 360 - ab)
    r = np.interp(kk, [0, 0.45, 1], [0.090, 0.096, 0.116])
    y = 1.404 + np.interp(kk, [0, 0.6, 1], [0, 0.040, 0.047]) * (0.55 + 0.45 * smooth(5, 60, side))
    x, z = ring(ab * D, r * 1.02, r * 0.98, r, 2)
    g = s.patch(900, 120, ROSE)
    weave(g, 14, 0.007)
    hold = lambda v: {"chest": 0 * v[:, 0] + 0.85, "neck": 0 * v[:, 0] + 0.15}
    c = np.stack([x, y, z - 0.010], -1)
    s.part.sheet(c, 0.007, g, hold, away=np.stack([k * 0, y.mean(1), k * 0 - 0.010], 1), lining_patch=s.plain(ROSE_DARK))
    s.rim(c[-1], 0.0038, s.plain(GOLD), hold, loop=False)
    # The brooch: a bar through both edges, an oval stone in silver on it.
    at = np.array([0, 1.392, float(q[2, 0, 2]) + 0.010])
    f = np.stack([[1.0, 0, 0], unit(np.array([0, 0.93, 0.36]) * [1, 1, -1]), unit(np.array([0, 0.36, 0.93]))])
    silver = s.plain(SILVER, "metal")
    s.part.tube([at - f[0] * 0.042, at + f[2] * 0.004, at + f[0] * 0.042], 0.0062, silver, "chest", sides=6, up=f[1])
    for m in (-1, 1):
        s.part.blob(at + f[0] * 0.042 * m, (0.010, 0.010, 0.009), silver, "chest", axes=f, n=6)
    s.part.blob(at + f[2] * 0.006, (0.023, 0.029, 0.010), s.plain(SILVER_LOW, "metal"), "chest", axes=f, n=9)
    s.part.blob(at + f[2] * 0.011, (0.017, 0.022, 0.011), s.plain(STONE), "chest", axes=f, n=9)


# --- the belt, and the ring for the orb --------------------------------------------------------------------------------------


ORB = -40


def belt(s):
    b = s.patch(900, 90, ROSE)
    weave(b, 15, 0.007)
    b.rect(0, 0, 1, 0.13, ROSE_DARK).rect(0, 0.87, 1, 1, ROSE_DARK)
    relief.creased(b, [[(0.10, 0.45), (0.25, 0.55), (0.42, 0.50)], [(0.56, 0.52), (0.75, 0.42), (0.92, 0.52)]], 7, 1.1, 0.66)
    a = np.linspace(0, TAU, 65)[:-1]
    spots = [on_torso(q, BELT, 0.034 + 0.018 * math.exp(-((((q + math.pi) % TAU - math.pi) / 1.2) ** 2))) for q in a]
    s.band([q for q, _ in spots], [f[2] for _, f in spots], 0.062, 0.010, b, trunk, loop=True)
    # A tab of leather, a silver ring, and three claws under it that carry the orb.
    silver, hide = s.plain(SILVER, "metal"), s.plain(HIDE)
    s.orb_ring(ORB, BELT + 0.002, silver, hide)
    # The band of the belt is tied, not buckled: its end comes out from under it.
    end = s.patch(110, 380, ROSE)
    weave(end, 16, 0.012)
    relief.creased(end, [[(0.35, 0.05), (0.42, 0.40), (0.38, 0.85)], [(0.68, 0.12), (0.62, 0.45), (0.66, 0.75)]], 7, 1.0)
    end.rect(0, 0.93, 1, 1, ROSE_DARK)
    s.belt_end(end, s.plain(ROSE_DARK), BELT, a=(25, 36), up=0.026, long=0.235, off=0.050)


def circlet(s):
    a = np.linspace(0, 360, 61)[:-1]
    y = 0.190 - 0.010 * (1 - np.cos(a * D)) / 2
    off = curve([0, 25, 45, 70, 110, 180], [0.0255, 0.0275, 0.0295, 0.0275, 0.0205, 0.0165])(np.minimum(a, 360 - a))
    p = s.patch(900, 40, SILVER)
    relief.engraved(p, [[(0, 0.30), (1, 0.30)], [(0, 0.70), (1, 0.70)]], 3 / 900)
    skull = planes.tender()
    way = skull.surface(a * D, y, plain=True) + skull.normal(a * D, y, plain=True) * off[:, None]
    c = np.array([0, CHIN + 0.12, HEAD_Z])
    s.band(way, unit((way - c) * [1, 0.25, 1]), 0.017, 0.005, p, "head", loop=True)


def outfit():
    from pack import Entry

    s = Suit("outfit:anselma")
    s.low = s.drops(BELT, 0.090, (0.505, 0.15), (0.625, -0.22), HEM, 84, shins=(70, 96), soft=0.11, sides=(40, 108), belt=0.15, falls=(38, 62, 0.085))
    legs(s, IVORY_DARK, puff=0.0, low=0.14)
    legwear.each(s, legwear.footwear, BOOT, 0.190, off=0.008, sole="#2a1f1a", heel=0.014, strap="#4a3a2a", clasp=s.plain("#b9b2a4", "metal"), cap="#4d3b2a")
    robe(s)
    band(s)
    arms(s)
    cape(s)
    belt(s)
    loop(s, 0.075)
    circlet(s)
    s.bones["belt"] = ("hips", (0.222, 0.860, 0.020))  # where the mace hangs, clear of the robe
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


KNOT = (180, 20.0)  # the bun: angle and height over the chin
# The hairline, from the nape over the ear to the brow, and back along the parting.
START = [(172, 2.6), (146, 3.8), (122, 8.0), (108, 17.0), (98, 23.0), (82, 24.5), (70, 25.6), (60, 28.4), (40, 30.8), (20, 32.0), (9, 32.8), (1.5, 34.6), (-2, 38.6), (-20, 41.5), (-168, 41.2), (-172, 36.0)]
PAST = [(177, 9.0), (164, 9.8), (152, 12.0), (144, 17.0), (138, 21.0), (133, 24.0), (128, 26.5), (124, 28.6), (120, 31.0), (118, 33.0), (120, 34.4), (126, 35.4), (142, 35.2), (156, 33.6), (172, 31.0), (183, 27.0)]


def hair():
    """Grey, combed back from a parting in the middle into a full bun behind; a few thin strands got away."""
    h = Wig("anselma", 9, [33.0, 31.5, 28, 23.5, 20, 13, 6.5, 4.6], base=214, ground=196, head=planes.tender())
    h.gathered(START, PAST, KNOT, (0, 0.15, 0.31, 0.47, 0.63, 0.81, 1.0))
    h.gathered([(-a, y) for a, y in START], [(-a, y) for a, y in PAST], KNOT, (0, 0.17, 0.34, 0.49, 0.65, 0.82, 1.0), off=3.1)
    # From the parting over the brow to the temple and back over the ear: one broad soft wave on each side, a finer one on it.
    wave = dict(whorl=False, root=0.42, belly=0.48, tip=0.6)
    for m, d in ((1, 0.0), (-1, 1.0)):
        h.put([(m * 0.6, 39.4, 2.3), (m * 9, 36.4, 3.5), (m * 26, 31.4, 4.3), (m * 50, 26.2, 4.5), (m * 74, 21.0, 4.7), (m * 98, 16.6, 4.4), (m * 126, 15.6, 3.8)], 3.0, 2, (0.40, 0.045) if m > 0 else None, 0.8, **wave)
        h.put([(m * 0.6, 40.2, 2.5), (m * 14, 37.6, 4.0), (m * 38, 32.8, 4.9), (m * 66, 27.4, 5.0), (m * 96, 22.6, 4.8), (m * 130, 20.0, 4.0)], 2.2, 1, (0.46, 0.045) if m < 0 else None, 0.8, **wave)
        # What got away, before each ear and over the brow.
        h.put([(m * 58, 29, 1.6), (m * 72, 24, 3.6), (m * 82, 17, 4.0), (m * 82, 9, 3.8), (m * 77, 1.8 + 2.4 * d, 3.6)], 1.25, 1, None, 0.6, whorl=False, root=0.5, belly=0.42, tip=1.2, rows=18)
        h.put([(m * 62, 28, 1.6), (m * 78, 22, 3.6), (m * 88, 14, 4.0), (m * 87, 6.4 + 2 * d, 3.6)], 0.65, 0, None, 0.6, whorl=False, root=0.5, belly=0.42, tip=1.2, rows=16)
    h.put([(3.0, 36.2, 2.6), (6.0, 34.0, 3.6), (11.0, 29.6, 3.4), (13.4, 24.8, 2.2)], 0.75, 0, None, 0.6, front=True, whorl=False, root=0.4, tip=1.2)
    for way, w in (([(150, 6.0, 1.0), (146, 2.6, 2.4), (136, -0.6, 3.4)], 0.7), ([(-158, 6.0, 1.0), (-154, 2.0, 2.4), (-160, -1.6, 3.2)], 0.65)):
        h.put(way, w, 0, None, 0.6, whorl=False, root=0.4, belly=0.4, tip=1.2)
    # The bun: six thick strands wound round each other.
    up = unit(np.array([0, 0.20, -0.98]))
    mid = h.skin(180, KNOT[1], 2.2)[0] + up * 0.030
    side = np.array([1.0, 0, 0])
    back = np.cross(side, up)
    h.part.blob(mid, (0.055, 0.044, 0.055), h.picture(60, 60, base=184), "head", axes=np.stack([side, up, back]), n=10)
    for k in range(6):
        t = np.linspace(0, 1, 9)
        b = k * TAU / 6 + 2.6 * t
        high = np.interp(t, [0, 0.5, 1], [-0.88, 0.10, 0.985])
        r = np.sqrt(1 - high**2)
        c = mid + (side[None] * np.cos(b)[:, None] + back[None] * np.sin(b)[:, None]) * (r * 0.058)[:, None] + up[None] * (high * 0.048)[:, None]
        h.base = (214, 204, 220)[k % 3]
        h.skins = [h.painted(3.6, 2, (0.42, 0.06) if k in (1, 4) else None, 0.8)]
        h.blade(c, 0.0250, raw=True, up=spline(c - mid, 20), n=20, root=0.45, belly=0.45, tip=0.25, thick=0.42, cup=0.25, straight=(0.1, 0.75), sides=8, fine=1.8)
    return h
