"""Veska, master at arms: she draws a line on the ground with her spear, and nobody crosses it.

Bronze scales, each as large as a palm, over a dark jade shirt; a sash of the same jade, knotted on the hip. Her hair
is short, swept over to the right, and cropped close on the left.
"""

import math

import numpy as np

import hale
import legwear
import planes
import relief
from body import CHIN, on_torso, ring, sleeve, trunk
from drawn import tone
from elin import round_arm, shaded
from herohair import Wig
from mesh import METALS, TAU, curve, smooth, spline, unit
from outfits import D, Suit, bare_hands, boots, legs, weave
from ysolt import loop

NECK = True
BRONZE, BRONZE_LOW, BRONZE_PALE, BRONZE_CUT = "#7c6447", "#64503a", "#a58c66", "#33281f"
BRONZE_EDGE = "#8f7856"
IRON = "#98948a"
METALS.update((IRON, BRONZE_EDGE, "#8a7250", BRONZE, BRONZE_LOW, BRONZE_PALE))
JADE, JADE_DARK = "#54705f", "#3c5246"
HIDE, HIDE_DARK, TROUSERS, BOOT = "#523d2f", "#38291f", "#484a50", "#4a372c"
SHADE = (0.72, 0.76, 0.80)
BELT = 1.040
LEG, UP = 1.030, 0.95 * 0.030


# --- her build: broad shoulders, narrow hips ------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.030 * smooth(1.16, 1.32, y)[..., None]
    waist = 0.100 * np.exp(-(((y - 1.120) / 0.066) ** 2))[..., None] - 0.045 * np.exp(-(((y - 0.955) / 0.060) ** 2))[..., None]
    return (np.array([1.0, 1, 1.0]) + chest * np.array([1, 0, 0.2]) - waist * np.array([1, 0, 0.6])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.168, 0.150, 0.128, 0.112, 0.104, 0.066, 0.036, 0.028])
EAR = np.array([0.0790, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.seasoned, 0.0012, runs_out=36, ends=(84, 40), high=0.0190)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.seasoned, _wide, LEG, UP, hairline, breast=1.34)


# --- scales ---------------------------------------------------------------------------------------------------------------


def bronze_scales(s):
    """What scales are painted with: their own bronze, some a tone lower or paler, the edge worn. No light in it."""
    out = []
    for colour in (BRONZE, BRONZE_LOW, "#8a7250"):
        p = s.patch(64, 96, colour)
        p.rect(0, 0, 1, 0.42, BRONZE_EDGE)  # the bevel
        p.rect(0, 0, 1, 0.20, BRONZE_CUT)  # the cut edge
        p.emboss(lambda u, v: u * 0)  # so that the shader takes them for beaten metal
        out.append(p)
    return out


def vest(s):
    q = s.patch(500, 260, JADE)
    weave(q, 3, 0.02)
    s.wrap(1.10, 1.405, 0.006, q, rows=10, cols=41)
    edge = lambda a: 1.372 - 0.030 * np.exp(-((a / 34) ** 2)) - 0.030 * np.exp(-(((np.abs(a) - 90) / 32) ** 2))
    bow = lambda a, t: 0.015 + 0.016 * np.exp(-((a / 66) ** 2)) * np.exp(-(((t - 0.62) / 0.34) ** 2))
    g = s.wrap(BELT - 0.01, edge, bow, s.plain(BRONZE_CUT), rows=14, cols=49, thick=0.008, lining=s.plain(HIDE_DARK))
    relief.scales(s.part, relief.Surface(g), 18, 7, s.bronze, trunk, seed=4, loop=True, other=[(2, 10, s.iron), (3, 10, s.iron)])
    top = g[0] if g[0, :, 1].mean() > g[-1, :, 1].mean() else g[-1]
    s.rim(top + unit(top * [1, 0, 1]) * 0.006, 0.0085, s.plain(HIDE), trunk)


def collar(s):
    """The jade shirt's collar, close to the throat; outside it one of bronze that stands open in front."""
    c = s.patch(420, 130, JADE)
    weave(c, 5, 0.02)
    relief.creased(c, [[(0.1, 0.45), (0.4, 0.52), (0.6, 0.50)], [(0.5, 0.70), (0.7, 0.74), (0.95, 0.66)]], 7, 1.1, 0.66)
    s.collar(c, 1.376, 1.452, 0.084, 0.076, gap=0, thick=0.008, flare=0.004)
    p = s.patch(900, 170, BRONZE)
    relief.engraved(p, [[(0.02, 0.24), (0.98, 0.24)], [(0.02, 0.76), (0.98, 0.76)]], 0.007)
    g = s.collar(p, 1.372, 1.450, 0.108, 0.106, gap=52, thick=0.007, flare=0.020, lining=s.plain(BRONZE_CUT))
    # One edge all round, its two ends too.
    s.rim(np.vstack([g[::-1, 0], g[0, 1:-1], g[:, -1]]), 0.0042, s.plain(BRONZE_PALE, "metal"), trunk, loop=False)


# How the shirt creases round the arm: (angle, share of its length), deep, wide.
SLEEVE = [
    ([(-24, 0.08), (12, 0.24), (54, 0.34)], 0.0085, 0.016), ([(158, 0.16), (118, 0.32), (68, 0.42)], 0.0090, 0.015), ([(-148, 0.14), (-108, 0.30), (-62, 0.40)], 0.0090, 0.015),
    ([(30, 0.94), (20, 0.74), (36, 0.54)], 0.0090, 0.014), ([(104, 0.94), (114, 0.72), (102, 0.56)], 0.0095, 0.014), ([(-50, 0.94), (-62, 0.74), (-46, 0.54)], 0.0090, 0.014),
    ([(-126, 0.94), (-116, 0.74), (-132, 0.54)], 0.0090, 0.014), ([(178, 0.94), (168, 0.78), (178, 0.60)], 0.0095, 0.013),
]


def arms(s):
    m = s.part.mark()
    p = s.patch(460, 520, JADE)
    weave(p, 7, 0.02)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.055) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    x = np.linspace(0.142, 0.500, 34)
    off = np.interp(x, [0.142, 0.20, 0.27, 0.36, 0.42, 0.46, 0.50], [0.002, 0.012, 0.019, 0.023, 0.030, 0.026, 0.008])
    sleeve(s.part, x, off, p, cols=33, push=lambda a, xx: -round_arm(a / D, (xx - 0.142) / 0.358, SLEEVE, 0.358), drop=0.008 * smooth(0.3, 0.44, x))
    s.part.mirror(m)
    bare_hands(s)
    hale.forearms(s, BRONZE, BRONZE_PALE)


def shoulders(s):
    def bronze(w, h):
        p = s.patch(w, h, BRONZE)
        tall = 0.045 * w / h
        relief.engraved(p, [[(0.045, tall), (0.045, 1 - tall * 1.6), (0.955, 1 - tall * 1.6), (0.955, tall)]], 6 / w)
        # Between two cut lines, two strands that wind round each other.
        top, low = 1 - tall * 5.4, 1 - tall * 2.2
        x = np.linspace(0.05, 0.95, 320)
        relief.engraved(p, [[(0.05, top), (0.95, top)]], 6 / w)
        for m in (1, -1):
            relief.engraved(p, [list(zip(x, (top + low) / 2 + m * (low - top) * 0.27 * np.sin(x * TAU * 6)))], 10 / w, 1.5, 0.66)
        return p

    m = s.part.mark()
    p = bronze(820, 520)
    rng = np.random.default_rng(3)
    relief.dents(p, [(rng.uniform(0.1, 0.9), rng.uniform(0.08, 0.6), rng.uniform(0.020, 0.032)) for _ in range(8)], 1.3)
    points, centre = hale.plate(s, p, 0.132, -24, 82, 68, flare=0.20, point=12, seed=1.0, off=(0.0, -0.014, 0.0), edge=BRONZE_PALE)
    hale.rivets(s, points, centre, ((2, 2), (2, 22)))
    s.part.mirror(m)


# --- the sash and what hangs under it ---------------------------------------------------------------------------------------


def hang(s, lo, hi, long, off, p, folds=(), deep=0.012, thick=0.007, flare=0.135, lining=HIDE_DARK, slant=0.0, cut=0.0, cols=None, uneven=0.0, wide=0.14):
    a, t = np.linspace(lo, hi, cols or max(17, int((hi - lo) / 1.4))), np.linspace(0, 1, 15)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = long * tt * (1 + slant * k) - cut * tt**4 * (1 - np.abs(k)) + uneven * tt**2 * (0.6 * np.sin(aa * D * 2 + 1) + 0.5 * np.sin(aa * D * 5 + 2))
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.166, 0.172, 0.174])(d) + off + flare * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + off + flare * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + off + (flare + 0.03) * d
    lift = 0
    for f in folds:
        gap = np.abs(k - f - 0.04 * tt) / wide
        lift = lift - deep * smooth(0.0, 0.6, tt) * (np.exp(-(gap**2)) - 0.45 * np.exp(-(((gap - 1.9) / 0.9) ** 2)))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    g = np.stack([x, BELT + 0.004 - d, z], -1)
    s.part.sheet(g, thick, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(lining))
    return g


def skirts(s):
    for m in (1, -1):
        lo, hi = sorted((19 * m, 176 * m))
        p = s.patch(300, 200, BRONZE_CUT)
        g = hang(s, lo, hi, 0.310, 0.020, p, folds=(-0.35 * m, 0.30 * m), deep=0.008, thick=0.010, flare=0.15, cols=37)
        relief.scales(s.part, relief.Surface(g, (0, 0.9, 0)), 9, 6, s.bronze, s.low, seed=5 + m)
        # A strip of hide down the open edge behind, as thick as a finger. In front the sash lies over it, and it came through the folds.
        edge = g[:, -1 if m > 0 else 0]
        stands = 0.010 * smooth(BELT - 0.020, BELT - 0.060, edge[:, 1:2])  # under the sash it lies close
        s.part.tube(edge + unit(edge * [1, 0, 1]) * stands, 0.0085, s.plain(HIDE), s.low, sides=7)


def jade(s, w, h, seed, folds):
    p = s.patch(w, h, JADE)
    weave(p, seed, 0.02)
    ways = [[(f, 0.03), (f + 0.01, 0.5), (f + 0.02, 0.95)] for f in folds]
    tone(p, [shaded(spline(np.array(q), 12), 0.055 * 420 / w) for q in ways], SHADE)
    relief.creased(p, ways, 8, 0.9, 0.66)
    if seed == 11:
        relief.mended(p, [(0.62, 0.66), (0.80, 0.68), (0.78, 0.86), (0.60, 0.83)], JADE_DARK, BRONZE_PALE)
    p.rect(0, 0.965, 1, 1, JADE_DARK)
    return p


def sash(s):
    hang(s, -27, 25, 0.400, 0.045, jade(s, 420, 560, 11, (0.17, 0.38, 0.60, 0.83)), folds=(-0.66, -0.24, 0.20, 0.66), deep=0.018, wide=0.11, uneven=0.012, flare=0.14, lining=JADE_DARK, slant=0.06)
    b = s.patch(1100, 130, JADE)
    weave(b, 12, 0.02)
    # Wound twice round her: rolls of cloth that run slanting over each other.
    roll = lambda a, t: 3.2 * t + 0.42 * np.sin(a * D + 0.9) + 0.16 * np.sin(3 * a * D)
    a = np.linspace(-180, 180, 60)
    ways = [list(zip((a + 180) / 360, np.clip((n - 0.42 * np.sin(a * D + 0.9) - 0.16 * np.sin(3 * a * D)) / 3.2, 0.01, 0.99))) for n in (0, 1, 2, 3)]
    relief.creased(b, ways, 7, 0.9, 0.62)
    off = lambda a, t: 0.031 + 0.010 * np.sin(np.pi * np.clip(t, 0.04, 0.96)) ** 0.6 + 0.0085 * np.abs(np.sin(np.pi * roll(a, t))) ** 0.7 + 0.009 * smooth(0.55, 0.85, t)

    def near(v):  # its lowest roll goes along with the scales under it, or they come through it when she runs
        k = smooth(BELT + 0.022, BELT - 0.012, v[:, 1])
        low, high = s.low(v), trunk(v)
        return {n: k * low.get(n, 0) + (1 - k) * high.get(n, 0) for n in {**low, **high}}

    s.wrap(BELT - 0.034, BELT + 0.058, off, b, rows=19, cols=65, thick=0.008, weights=near, lining=s.plain(JADE_DARK))
    # The knot on her right hip, two ends below it.
    q = s.plain(JADE)
    hang(s, -47, -27, 0.300, 0.054, jade(s, 160, 420, 14, (0.30, 0.70)), folds=(-0.4, 0.4), deep=0.010, wide=0.20, flare=0.17, lining=JADE_DARK, slant=-0.10, cut=0.04)
    hang(s, -37, -18, 0.440, 0.062, jade(s, 160, 560, 13, (0.32, 0.72)), folds=(-0.36, 0.44), deep=0.011, wide=0.20, flare=0.15, lining=JADE_DARK, slant=0.10, cut=0.05)
    at, f = on_torso(-33 * D, BELT + 0.006, 0.069)
    s.part.blob(at, (0.027, 0.032, 0.018), q, trunk, axes=f, n=10)
    s.part.blob(at + f[0] * 0.024 - f[1] * 0.004, (0.018, 0.026, 0.014), s.plain(JADE_DARK), trunk, axes=f, n=8)


def outfit():
    from pack import Entry

    s = Suit("outfit:veska")
    s.bronze = bronze_scales(s)
    s.iron = s.patch(64, 96, IRON)  # what a smith on the road had instead
    s.iron.rect(0, 0, 1, 0.42, "#bdb8aa").rect(0, 0, 1, 0.20, BRONZE_CUT)
    s.iron.emboss(lambda u, v: u * 0)
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74, sides=(40, 108))
    legwear.tucked(s, TROUSERS, 0.400, loose=0.6, bulge=0.7)
    legwear.each(s, legwear.footwear, BOOT, 0.400, off=0.011, sole="#241b17", heel=0.024, garters=(0.350, 0.275, 0.200), strap=HIDE_DARK, clasp=s.plain(BRONZE, "metal"), cap=HIDE_DARK, counter=HIDE_DARK)
    vest(s)
    collar(s)
    arms(s)
    shoulders(s)
    skirts(s)
    sash(s)
    loop(s, (0.0, 1.223, -0.240), 0.5, 0.034, (0.0, 1.223, -0.110), HIDE, HIDE_DARK)
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.235))
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Short: from a parting high on the left it is thrown over the brow to the right, above the cheek; the left side is combed back over the ear."""
    h = Wig("veska", 9, [33.0, 31.5, 28, 24, 21, 13, 6.0, 4.4], base=206, ground=180, head=planes.seasoned())
    h.nape(((174, 3.4, 2.6), (156, 4.0, 2.6), (138, 5.6, 2.5), (120, 9.6, 2.3), (108, 19.4, 2.0)), before=14.5)
    h.fringe(192, ((21.0, 33.0, 1.3), (17.0, 31.0, 1.6), (15.4, 27.4, 1.6), (12.6, 33.0, 1.3), (8.6, 32.0, 1.4)))
    # Behind, close to the head; no two ends level.
    for a, end, off, w, light in ((-172, 11.0, 3.2, 3.7, 0), (166, 13.0, 3.4, 3.7, 1), (-148, 14.0, 3.6, 3.7, 1), (142, 12.4, 3.6, 3.7, 0), (-124, 17.6, 4.0, 3.5, 0), (118, 19.0, 3.8, 3.4, 0), (-100, 21.4, 4.2, 3.2, 1)):
        h.put([(a * 0.94, 41, 1.6), (a, 36, 3.2), (a * 1.01, (35 + end) / 2, 3.8), (a * 0.96, end, off)], w, 2, (0.42, 0.05) if light else None, belly=0.52, tip=1.3)
    # The left side, back from the parting over the top of the ear.
    for a, y, end, w, light in ((54, 29.0, 18.0, 2.5, 0), (48, 32.6, 20.4, 2.8, 1), (42, 35.8, 23.6, 2.9, 0)):
        h.put([(a, y, 0.6), (a + 18, y + 0.2, 1.9), (a + 40, (y + end) / 2 + 2.5, 2.5), (a + 58, end + 2.5, 2.7), (a + 70, end, 3.2)], w, 2, (0.44, 0.05) if light else None, 0.7, whorl=False, root=0.45, belly=0.42, tip=1.2)
    h.cap(9.5, 2.6)
    # Over the brow to the right, the longest first: past the temple and back to the ear, then to the temple, then onto the brow.
    for path, w, lines, light in (
        ([(11, 40.4, 1.6), (-3.0, 39.2, 3.8), (-13.6, 34.4, 4.6), (-19.0, 28.4, 4.8), (-21.6, 21.6, 4.6)], 3.0, 2, None),
        ([(12, 40.0, 1.6), (0.0, 38.4, 4.0), (-10.6, 33.4, 4.8), (-16.4, 27.4, 4.6), (-18.6, 20.4, 3.8)], 3.0, 2, (0.42, 0.05)),
        ([(13, 39.4, 1.6), (3.4, 37.6, 4.0), (-6.4, 32.8, 4.8), (-12.8, 27.6, 4.3), (-16.4, 22.8, 3.4)], 2.8, 1, None),
        ([(14, 38.6, 1.6), (6.6, 36.8, 3.9), (-1.6, 32.2, 4.6), (-7.6, 27.8, 3.9), (-11.4, 24.4, 3.0)], 2.5, 2, (0.46, 0.05)),
        ([(15, 37.6, 1.6), (10.4, 36.0, 3.6), (4.4, 31.8, 4.2), (-0.4, 28.2, 3.5), (-3.6, 25.8, 2.7)], 1.9, 1, None),
        ([(16, 37.0, 1.6), (14.4, 34.6, 3.4), (12.8, 30.6, 3.6), (9.8, 27.2, 2.7)], 1.3, 1, None),
    ):
        h.put(path, w, lines, light, front=True, whorl=False, tip=1.2, root=0.45)
    # One strand has gone grey.
    was, h.hue = h.hue, "#6f7786"
    h.put([(12.6, 39.8, 2.4), (1.6, 38.2, 5.0), (-8.6, 33.2, 5.7), (-14.6, 27.6, 5.4), (-17.4, 21.8, 4.6)], 0.62, 1, None, 0.4, front=True, whorl=False, root=0.4, belly=0.5)
    h.hue = was
    # A short point before each ear.
    for m, d in ((1, 0.0), (-1, 1.2)):
        h.put([(66, 29, 1.4), (76, 25, 2.6), (82, 19, 2.6), (81, 12.4 + d, 2.0)], 1.3, 1, None, 0.4, m, whorl=False, root=0.6, tip=1.3)
    return h
