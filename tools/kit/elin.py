"""Sister Elin, healer: sleeves rolled up, a sun on her apron, and a mace for whoever comes too close.

Broad and strong, in a plain linen dress to the calves; over it a straw-yellow apron with one sun on its bib, crossed on
her back and tied in a bow. A headscarf knotted at the nape, a blond bob under it, laced leather on the forearms.
"""

import math
from functools import lru_cache

import numpy as np
from PIL import Image

import legwear
import planes
import pleats
import relief
import trailing
from body import CHIN, HEAD_Z, SHOULDER, arm, arm_radius, arm_z, hand, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under, wedge
from locks import Locks
from maren import pressed, sun
from mesh import curve, smooth, spline, unit
from planes import U
from outfits import D, LEATHER_DARK, Suit, guige, legs, lined, stitches, weave

LINEN, LINEN_DARK, STRAW, STRAW_DARK, SUN = "#938773", "#6d6252", "#ad9650", "#7d6a38", "#eadcae"
SCARF, HIDE, BOOT, HOSE, BRASS = "#a3967f", "#664532", "#4e382b", "#57504a", "#b98f45"
SHADE = (0.76, 0.72, 0.76)
WARM = (0.78, 0.74, 0.72)
WAIST, HEM = 1.045, 0.345
LEG = 0.965
UP = 0.95 * (LEG - 1)


# --- her build: broad shoulders, strong arms, a wide jaw --------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.16) ** 2))[..., None]
    return (np.array([1.045, 1, 1.05]) + girth * np.array([0.03, 0, 0.04])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.172, 0.172, 0.166, 0.152, 0.134, 0.116, 0.108, 0.07, 0.035, 0.028])


EAR = np.array([0.0835, CHIN + 0.0845, -0.0080])
JAW = planes.under_chin(planes.sturdy, runs_out=42, ends=(84, 40))
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
# The shared head, its face and its moods on this one, for play and for close-ups alike.
surface, build, bare = planes.wearer(planes.sturdy, _wide, LEG, UP, hairline, breast=1.36)


# --- the dress ----------------------------------------------------------------------------------------------------


# The falls of her skirt (pleats.py): (angle at the belt, how deep, from, to, lean).
# Shallow at the sides, where the cloth is pulled apart when she sits: a deep one there turns its inside out.
FOLDS = (
    (-160, 0.026, 0.02, 1, -7), (-126, 0.026, 0.10, 1, 5), (-88, 0.013, 0.0, 1, -6), (-58, 0.016, 0.04, 0.72, 6), (-27, 0.014, 0.30, 1, -4),
    (14, 0.017, 0.10, 1, 5), (49, 0.015, 0.02, 0.66, -5), (76, 0.013, 0.0, 1, 7), (117, 0.025, 0.12, 1, -5), (143, 0.027, 0.03, 1, 6),
)
# Folds of the bodice: where they run (degrees, share of its height), how deep, how wide (relief.creases).
BREAST = [
    ([(66, 0.26), (55, 0.44), (40, 0.62)], 0.010, 0.013),
    ([(-64, 0.24), (-56, 0.46), (-44, 0.68)], 0.011, 0.014),
    ([(78, 0.99), (72, 0.80), (74, 0.56)], 0.012, 0.013),
    ([(-88, 0.99), (-82, 0.82), (-84, 0.60)], 0.012, 0.014),
    ([(102, 0.30), (118, 0.44), (142, 0.56)], 0.012, 0.014),
    ([(-104, 0.28), (-122, 0.42), (-140, 0.50)], 0.011, 0.013),
    ([(112, 0.99), (117, 0.80), (112, 0.62)], 0.012, 0.014),
    ([(-122, 0.99), (-118, 0.78), (-124, 0.62)], 0.012, 0.013),
    ([(158, 0.99), (164, 0.84), (161, 0.70)], 0.010, 0.012),
    ([(-166, 0.99), (-160, 0.86), (-163, 0.72)], 0.010, 0.012),
]
TOP = 1.408


def skirt_at(a, t, off=0.0):
    """A place on the skirt: angle in degrees, 0 at the waist and 1 at the hem."""
    a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
    d = (WAIST - HEM) * t * pleats.hem(a, 4, 0.016, FOLDS)
    half = curve([0, 0.08, 0.16, 0.6], [0.148, 0.172, 0.176, 0.178])(d) + 0.018 + 0.150 * d + off
    front = curve([0, 0.08, 0.16, 0.6], [0.098, 0.114, 0.118, 0.118])(d) + 0.022 + 0.170 * d + off
    rear = curve([0, 0.08, 0.16, 0.6], [0.098, 0.122, 0.128, 0.128])(d) + 0.018 + 0.230 * d + off
    # Gathered into the band: short dips, no two as long.
    short = 0.0032 * np.cos(a * D * 34 + 1.4 * np.sin(3 * a * D)) * np.exp(-t / (0.055 + 0.030 * np.sin(5 * a * D + 1)))
    dip = pleats.dips(a, t, FOLDS) + short + 0.011 * smooth(0.055, 0.02, t)  # drawn in under the band
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.15)
    return np.stack([x, WAIST - d, z], -1)


def blouse(a, y):
    """How far the bodice stands off her: it falls a little over the band."""
    t = (TOP - np.asarray(y, float)) / (TOP - WAIST)
    return 0.016 + 0.019 * np.exp(-(((t - 0.84) / 0.10) ** 2)) * (1 + 0.20 * np.sin(3 * np.asarray(a, float) * D + 0.7))


def lies(a, y, over=0.0):
    """A place on the bodice, without its folds, and `over` it."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    return torso(a * D, y, blouse(a, y) + over)


def away_of(q):
    return np.stack([q[:, 0, 0] * 0, q[..., 1].mean(1), q[:, 0, 0] * 0], 1)


def dress(s):
    high = TOP - WAIST
    p = s.patch(1000, 420, LINEN)
    weave(p, 7, 0.016)
    a, t = np.meshgrid(np.linspace(-180, 180, 97), np.linspace(0, 1, 26))
    fold = relief.creases(a, t, BREAST, high) + relief.creases(a + 360, t, BREAST, high) * (a < -150) + relief.creases(a - 360, t, BREAST, high) * (a > 150)
    # It lies flat under the bib.
    q = lies(a, TOP - high * t, -fold * (1 - 0.9 * smooth(68, 56, np.abs(a)) * smooth(0.10, 0.24, t)))
    q[:, -1] = q[:, 0]
    for way, _, _ in BREAST:
        relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[1:11] * [60, 1]]], 7, 0.2, 0.70)
    # Sewn from pieces: a seam on each side, and a yoke over the shoulders behind.
    for c in (-90, 90):
        relief.seam(p, [((c + 180) / 360, v) for v in np.linspace(0.22, 1, 9)], LINEN_DARK, "#a99d88", 0.006)
    for u0, u1 in ((0.0, 0.17), (0.83, 1.0)):
        p.line([(u0, 0.235), ((u0 + u1) / 2, 0.225), (u1, 0.20)], 0.0024, LINEN_DARK)
        stitches(p, [(u0, 0.255), ((u0 + u1) / 2, 0.245), (u1, 0.22)], "#a99d88", 0.0020, 20)
    s.part.grid(q, p, trunk, away=away_of(q))
    c = s.patch(300, 80, LINEN)
    c.rect(0, 0, 1, 0.24, LINEN_DARK)
    stitches(c, [(0, 0.40), (0.5, 0.40), (1, 0.40)], LINEN_DARK, 0.007, 60)
    s.collar(c, 1.386, 1.424, 0.072, 0.062, gap=0, thick=0.006)

    a, t = np.meshgrid(np.linspace(-180, 180, 121), np.linspace(0, 1, 19))
    q = skirt_at(a, t)
    q[:, -1] = q[:, 0]
    k = s.patch(1400, 640, LINEN)
    weave(k, 5, 0.014)
    tone(k, [under(0.09, 0.01, 4)], SHADE)
    pleats.drawn(k, FOLDS, SHADE, 5)
    # Let down as she grew: two tucks run round above the hem, and the hem itself is faced with darker stuff.
    k.rect(0, 0.945, 1, 1, LINEN_DARK)
    for v in (0.845, 0.875):
        relief.creased(k, [[(x, v), (x + 0.125, v + 0.002), (x + 0.25, v)] for x in (0, 0.25, 0.5, 0.75)], 4, 1.2, 0.74)
    stitches(k, [(0, 0.932), (0.5, 0.932), (1, 0.932)], "#857a68", 0.0018, 210)
    # Thin at the sides: beside a raised knee the cloth crumples, and a lining further off would fold through itself.
    side = np.abs((a + 180) % 360 - 180)
    thick = 0.007 - 0.0055 * (smooth(34, 58, side) * smooth(128, 100, side) * smooth(0.10, 0.35, t) * smooth(1.0, 0.86, t))[..., None]
    s.part.sheet(q, thick, k, s.low, away=away_of(q), lining_patch=lined(s, LINEN_DARK, LINEN, (WAIST - 0.505) / (WAIST - HEM)), closed=True, as_one=True)


# --- the apron ----------------------------------------------------------------------------------------------------


GATHERS = ((-40, 0.008, 0.0, 0.5, -3), (-30, 0.011, 0.0, 1, -7), (-13, 0.009, 0.02, 0.62, -2), (4, 0.008, 0.0, 0.40, 3), (19, 0.012, 0.0, 1, 5), (38, 0.009, 0.0, 0.6, 4))
PALE = "#cdb978"
SIDE = 52  # degrees from the middle to its edge


def apron_at(a, t, off=0.0):
    """A place on the apron's skirt. Its edges hang free and stand off a little towards the hem."""
    a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
    edge = smooth(0.72, 1.0, np.abs(a) / SIDE)
    dip = pleats.dips(a, t, GATHERS, 4.6)
    return skirt_at(a, t, 0.0105 + 0.012 * t - dip + edge * (0.010 * smooth(0.2, 0.8, t) - 0.004 * smooth(0.25, 0, t)) + off)


def shaded(way, wide, open_=False):
    """The shade on one side of a fold: it swells and runs out again; `open_`: it goes on to the hem."""
    way = np.asarray(way)
    k = np.linspace(0, 1, len(way))
    w = wide * (k**0.8 if open_ else np.sin(math.pi * k**0.8))
    return [*zip(way[:, 0] - 0.12 * w, way[:, 1]), *zip((way[:, 0] + w)[::-1], way[::-1, 1])]


def apron(s):
    a, k = np.meshgrid(np.linspace(-SIDE, SIDE, 53), np.linspace(0, 1, 21))
    # Its lower corners are round.
    long = 0.80 - 0.105 * np.clip((np.abs(a) / SIDE - 0.6) / 0.4, 0, 1) ** 2.2
    q = apron_at(a, k * long)
    p = s.patch(820, 760, STRAW)
    weave(p, 15, 0.018)
    u = lambda deg: (deg + SIDE) / (2 * SIDE)
    ways = [[(u(c + lean * v * 0.8), v) for v in np.linspace(max(start, 0.01), min(stop, 1.0), 6)] for c, _, start, stop, lean in GATHERS]
    tone(p, [shaded(w, 0.034 if deep > 0.0095 else 0.022, stop >= 1) for w, (_, deep, _, stop, _) in zip(ways, GATHERS)] + [under(0.06, 0.01, 3)], WARM)
    relief.creased(p, ways, 9, 0.3, 0.68)
    # The hem all round, folded over and sewn down.
    hem = lambda d: [(d, 0.0), (d, 0.5), (d, 0.965 - d), (0.5, 0.990 - d), (1 - d, 0.965 - d), (1 - d, 0.5), (1 - d, 0.0)]
    relief.creased(p, [hem(0.040)], 6, 1.4, 0.72)
    stitches(p, hem(0.028), PALE, 0.0050, 90)
    # What does not wash out: broth, herbs, and once blood.
    for x, v, r, seed, tint in ((0.50, 0.30, 0.050, 1, (0.86, 0.81, 0.70)), (0.57, 0.37, 0.020, 2, (0.86, 0.81, 0.70)), (0.83, 0.66, 0.046, 3, (0.84, 0.89, 0.74)), (0.40, 0.76, 0.036, 4, (0.88, 0.78, 0.74))):
        b_ = np.linspace(0, math.tau, 33)[:-1]
        k_ = r * (1 + 0.12 * np.sin(b_ * 3 + seed) + 0.07 * np.sin(b_ * 5 + 2 * seed))
        blot = lambda f: [*zip(x + f * k_ * np.cos(b_), v + f * k_ * np.sin(b_) * 0.9)]
        tone(p, [blot(1.0)], tint)
        tone(p, [blot(0.84)], tuple(1 + (1 - c) * 0.45 for c in tint))  # darkest at its edge, as a stain dries
    relief.mended(p, [(0.62, 0.50), (0.735, 0.485), (0.745, 0.61), (0.63, 0.63)], SCARF, STRAW_DARK, 0.75)
    s.part.sheet(q, 0.005, p, s.low, away=away_of(q), lining_patch=s.plain(STRAW_DARK))
    pocket(s)
    bib(s)
    # The band that gathers it goes all round her, and over the ends of the straps.
    band = s.patch(700, 60, STRAW)
    weave(band, 18, 0.018)
    for e in (0.12, 0.88):
        stitches(band, [(0, e), (0.5, e), (1, e)], PALE, 0.0030, 110)
    round_ = np.linspace(-180, 180, 65)[:-1]
    line = torso(round_ * D, WAIST + 0.006 + 0.003 * np.sin(2 * round_ * D + 1), 0.0345 + 0.006 * smooth(40, 75, np.abs(round_)))
    s.band(line, line * [1, 0, 1], 0.044, 0.006, band, trunk, loop=True, whole=True)


def pocket(s):
    """One pocket, at her right, its mouth pulled down by what she keeps in it: a roll of bandage."""
    aa, vv = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(0, 1, 11))
    mid, half = -26, 12
    low = 0.200 + 0.016 * (1 - aa**2) * (1 - vv) + (0.185 - 0.022 * np.clip((np.abs(aa) - 0.55) / 0.45, 0, 1) ** 2) * vv
    # Sewn down on three sides, full in the middle, open at its mouth.
    side = np.clip((1 - np.abs(aa)) / 0.45, 0, 1) ** 0.7
    full = side * np.clip((1 - vv) / 0.35, 0, 1) ** 0.6
    sag = 0.0045 * np.exp(-(((aa + 0.35 - 0.5 * vv) / 0.13) ** 2)) + 0.0045 * np.exp(-(((aa - 0.45 + 0.4 * vv) / 0.12) ** 2))
    q = apron_at(mid + half * aa, low, 0.0062 + 0.026 * full - sag * full)
    p = s.patch(300, 300, STRAW)
    weave(p, 17, 0.018)
    folds = [[(0.325, 0.16), (0.40, 0.5), (0.50, 0.86)], [(0.725, 0.15), (0.66, 0.45), (0.58, 0.72)]]
    tone(p, [wedge(0.335, 0.2, 0.52, 0.9, 0.08), wedge(0.735, 0.18, 0.60, 0.8, 0.08)], WARM)
    relief.creased(p, folds, 7, 0.7, 0.68)
    p.rect(0, 0, 1, 0.13, PALE)
    stitches(p, [(0.03, 0.165), (0.97, 0.165)], STRAW_DARK, 0.010, 18)
    stitches(p, [(0.045, 0.18), (0.045, 0.84), (0.16, 0.945), (0.84, 0.945), (0.955, 0.84), (0.955, 0.18)], STRAW_DARK, 0.010, 40)
    s.part.sheet(q, 0.004, p, s.low, away=away_of(q), lining_patch=s.plain(STRAW_DARK))
    # The roll stands in it, a little askew; its end shows how it is wound.
    roll, end = s.patch(160, 90, "#d8cdb2"), s.patch(90, 90, "#d8cdb2")
    weave(roll, 19, 0.03)
    relief.creased(roll, [[(0.04, 0.3), (0.5, 0.32), (0.97, 0.3)]], 5, 1.0, 0.72)
    turns = np.linspace(0, 3.2 * math.tau, 60)
    end.line([(0.5 + 0.44 * (1 - x / turns[-1]) * math.cos(x), 0.5 + 0.44 * (1 - x / turns[-1]) * math.sin(x)) for x in turns], 0.035, "#9d9076")
    foot, out = apron_at(mid - 1.5, 0.255, 0.0175), unit(apron_at(mid - 1.5, 0.255, 0.03) - apron_at(mid - 1.5, 0.255, 0.0175))
    up = unit(apron_at(mid - 1.5, 0.16, 0.0175) - foot)
    side = unit(np.cross(up, out))
    up = unit(up + 0.20 * side)
    c = np.linspace(0, math.tau, 15)
    ringed = lambda r, h: foot + up * h + (np.cos(c)[:, None] * side + np.sin(c)[:, None] * out) * r
    s.part.grid(np.stack([ringed(0.0122, h) for h in (0.0, 0.025, 0.054)]), roll, s.low, away=foot)
    g = np.stack([ringed(r, h) for r, h in ((0.0122, 0.054), (0.0104, 0.0568), (0.0055, 0.0562), (0.0005, 0.0552))])
    s.part.grid(g, end, s.low, away=foot)
    # The disc of the picture, not a strip of it.
    st = s.part.chunks[-1][2][1]
    r = np.repeat([0.47, 0.385, 0.20, 0.0], len(c))
    st[:] = np.stack([0.5 + r * np.tile(np.cos(c), 4), 0.5 + r * np.tile(np.sin(c), 4)], 1)


BIB = 1.345


def bib_at(x, v, over=0.0):
    """A place on the bib: from her right edge (-1) to her left one (1), 0 at its top and 1 at the band."""
    x, v = np.broadcast_arrays(np.asarray(x, float), np.asarray(v, float))
    wide = 58 - 17 * smooth(0.0, 0.8, 1 - v)
    y = BIB - (BIB - WAIST) * v - 0.013 * (1 - x**2) * (1 - v) ** 3
    return lies(x * wide, y, 0.0095 + over)


def bib(s):
    """Narrower at the top, where it hangs from two buttons; on it her one sun."""
    v, x = np.meshgrid(np.linspace(0, 1, 21), np.linspace(-1, 1, 35), indexing="ij")
    # It is pulled from the buttons, sags between them, and is gathered into the band.
    pulls = [([(-34, 0.06), (-25, 0.20), (-14, 0.32)], 0.0060, 0.012), ([(34, 0.06), (26, 0.18), (17, 0.27)], 0.0055, 0.011), ([(-30, 0.99), (-28, 0.84), (-33, 0.66)], 0.0085, 0.012), ([(29, 0.99), (32, 0.82), (28, 0.68)], 0.0085, 0.012), ([(-9, 0.99), (-7, 0.90), (-9, 0.80)], 0.0060, 0.010), ([(10, 0.99), (12, 0.88), (10, 0.78)], 0.0060, 0.010)]
    wide = 58 - 17 * smooth(0.0, 0.8, 1 - v)
    q = bib_at(x, v, -relief.creases(x * wide, v, pulls, BIB - WAIST))
    p = s.patch(760, 760, STRAW)
    weave(p, 16, 0.018)
    ways = [[(0.5 + 0.5 * c / (58 - 17 * float(smooth(0.0, 0.8, 1 - k))), k) for c, k in way] for way, _, _ in pulls]
    tone(p, [wedge(w[0][0], w[0][1], w[-1][0], w[-1][1], 0.05) for w in ways[2:]] + [under(0.95, 0.008, 4)], WARM)
    relief.creased(p, ways, 8, 0.0, 0.70)
    p.rect(0, 0, 1, 0.045, PALE)
    stitches(p, [(0.0, 0.066), (0.5, 0.066), (1.0, 0.066)], STRAW_DARK, 0.0050, 44)
    for m in (0.030, 0.970):
        stitches(p, [(m, 0.08), (m, 0.5), (m, 0.95)], PALE, 0.0050, 40)
    relief.sewn(p, lambda q: sun(q, 0.5, 0.53, 0.185, 1.30, SUN, turn=-math.pi / 2, rays=12), 1.6, 0.12)
    s.part.sheet(q, 0.005, p, trunk, away=away_of(q), lining_patch=s.plain(STRAW_DARK))
    st = s.patch(620, 60, STRAW)
    weave(st, 19, 0.018)
    for e in (0.13, 0.87):
        stitches(st, [(0, e), (0.5, e), (1, e)], PALE, 0.0032, 90)
    bone = s.plain("#d9c9a2")
    for m, over in ((-1, 0.0050), (1, 0.0105)):  # over her shoulders and crossed behind; the left one lies on the right one
        way = np.array([(33, 1.312), (37, 1.350), (52, 1.388), (90, 1.408), (133, 1.378), (168, 1.285), (200, 1.180), (219, 1.105), (229, 1.046)])
        fine = spline(way * [1 / 60, 8], 46) / [1 / 60, 8]
        lift = over * smooth(1.34, 1.32, fine[:, 1]) * (fine[:, 0] > 120) + 0.0030 + 0.010 * smooth(1.335, 1.345, fine[:, 1]) * (fine[:, 0] < 60) * smooth(1.385, 1.36, fine[:, 1]) + 0.0125 * (fine[:, 0] < 60) * smooth(1.345, 1.335, fine[:, 1])
        lift = np.minimum(lift, np.where(fine[:, 1] < 1.10, 0.004, 1)) + 0.0060 * smooth(1.375, 1.395, fine[:, 1])
        line = np.array([lies(m * a_, y_, o) for (a_, y_), o in zip(fine, lift)])
        for _ in range(5):  # drawn tight, it makes no corners
            line[1:-1] = 0.25 * line[:-2] + 0.5 * line[1:-1] + 0.25 * line[2:]
        outs = np.array([lies(m * a_, y_, 0.02) - lies(m * a_, y_, 0.0) for a_, y_ in fine])
        s.band(line, outs, 0.036, 0.0048, st, trunk, whole=True)
        at, f = on_torso(m * 33.6 * D, 1.324, 0)
        at = lies(m * 33.6, 1.324, 0.0215)
        s.part.blob(at, (0.0105, 0.0105, 0.0042), bone, trunk, axes=f, n=8)
        for j in (-1, 1):
            s.part.blob(at + f[0] * 0.003 * j + f[2] * 0.0036, (0.0014, 0.0014, 0.0012), s.plain(LEATHER_DARK), trunk, axes=f, n=4)


def bow(s):
    """The ends of the band, tied behind: two loops that sink a little, a flat knot, and two tails."""
    p = s.patch(300, 160, STRAW)
    weave(p, 20, 0.018)
    for e in (0.07, 0.93):
        stitches(p, [(0, e), (0.5, e), (1, e)], PALE, 0.0060, 34)
    tone(p, [wedge(0.0, 0.36, 0.34, 0.30, 0.10), wedge(1.0, 0.62, 0.70, 0.66, 0.10)], WARM)
    relief.creased(p, [[(0.0, 0.42), (0.16, 0.36), (0.34, 0.30)], [(0.0, 0.58), (0.14, 0.64), (0.28, 0.70)], [(1.0, 0.42), (0.84, 0.36), (0.70, 0.32)], [(1.0, 0.58), (0.86, 0.64), (0.68, 0.70)]], 7, 1.0, 0.68)
    at, f = on_torso(math.pi, WAIST + 0.004, 0.0480)
    side, up, out = f
    w = np.linspace(-1, 1, 7)
    for m, long, sink in ((-1, 0.090, 0.010), (1, 0.080, 0.017)):
        t = np.linspace(0, 1, 21)
        far = np.sin(math.pi * t) ** 0.72
        depth = 0.0165 - 0.0195 * smooth(0.30, 0.70, t) + 0.016 * np.sin(math.pi * t) ** 1.5
        mid = at + side * (m * long * far)[:, None] + out * depth[:, None] - up * (sink * far**1.8 - 0.006 * np.sin(math.pi * far))[:, None]
        half = np.interp(far, [0, 0.25, 0.6, 0.85, 1], [0.0065, 0.0150, 0.0250, 0.0245, 0.0190])
        pleat = 0.0032 * np.cos(2.0 * math.pi * w)[None] * (1 - np.sin(math.pi * t) ** 2)[:, None]
        g = mid[:, None] + up * (half[:, None] * w)[..., None] + out * pleat[..., None]
        s.part.sheet(g, 0.0035, p, trunk, away=at + side * m * long * 0.5 + out * 0.004 - up * sink * 0.5, lining_patch=s.plain(STRAW_DARK))
    b, k = np.meshgrid(np.linspace(-math.pi, math.pi, 17), np.linspace(-1, 1, 7))
    r = 0.0155 + 0.0035 * (1 - k**2) + 0.0012 * np.cos(5 * b)
    g = at + out * 0.0135 + side * (r * np.sin(b))[..., None] + out * (0.72 * r * np.cos(b))[..., None] + up * (0.0185 * k)[..., None]
    s.part.grid(g, s.plain(STRAW), trunk, away=at + out * 0.0135)
    for m, long, wide in ((-1, 0.300, 0.0235), (1, 0.245, 0.0225)):
        t = np.linspace(0, 1, 13)
        on = np.array([skirt_at(180 - m * (2 + 9 * k_**0.8), 0.02 + long * k_ / (WAIST - HEM), 0.013 + 0.017 * float(smooth(0.42, 0.24, k_))) for k_ in t])  # over the belt, then down on the skirt
        on[0] = at + out * 0.010 - up * 0.006
        width = np.interp(t, [0, 0.16, 0.6, 1], [0.0075, 0.7 * wide, wide, 1.06 * wide])
        n = unit(on * [1, 0, 1])
        across = unit(np.cross([0, 1.0, 0], n))
        slant = 0.020 * w * m * smooth(0.8, 1.0, t)[:, None]
        g = on[:, None] + across[:, None] * (width[:, None] * w)[..., None] + n[:, None] * (0.0060 * np.cos(math.pi * w * 1.25 + 0.5 * m) * np.minimum(1, 2.5 * t[:, None]))[..., None] - np.array([0, 1.0, 0]) * slant[..., None]
        near = s.chains(f"tie{max(m, 0)}", [[on[k_] for k_ in (0, 4, 8, 12)]], lambda v, line=on: (v[:, 0] * 0, np.clip((line[0, 1] - v[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), stiff=2.4, gravity=0.6, drag=0.45, radius=0.03)
        tail = s.patch(80, 320, STRAW)
        weave(tail, 21 + m, 0.018)
        for e in (0.09, 0.91):
            stitches(tail, [(e, 0), (e, 0.5), (e, 0.93)], PALE, 0.016, 34)
        tail.rect(0, 0.945, 1, 1, PALE)
        relief.creased(tail, [[(0.42, 0.0), (0.36, 0.2), (0.34, 0.5)], [(0.62, 0.0), (0.68, 0.16), (0.66, 0.34)]], 6, 1.0, 0.70)
        s.part.sheet(g, 0.0035, tail, near, away=(0, 0.9, 0), lining_patch=s.plain(STRAW_DARK))


# --- what she carries -----------------------------------------------------------------------------------------------


def slant(a):
    """How far under the waist her belt lies, as a share of the skirt: lower at her left, where the bag pulls."""
    return (0.052 + 0.022 * np.sin(np.asarray(a, float) * D)) / (WAIST - HEM)


def satchel(s):
    """A belt that slants over the hip, tight over apron and skirt, and one bag on it with what a healer needs."""
    a = np.linspace(-180, 180, 73)[:-1]
    # Drawn tight it lies on what stands out, and spans the dips.
    out = lambda a_, off=0.0: apron_at(a_, slant(a_), 0.0058 + off) if abs(a_) < SIDE else skirt_at(a_, slant(a_), 0.0040 + 0.0118 * float(smooth(SIDE + 16, SIDE, abs(a_))) + off)
    line = np.array([out(b) for b in a])
    r, y = np.linalg.norm(line * [1, 0, 1], axis=1), line[:, 1]
    blur3 = lambda x: 0.25 * np.roll(x, 1) + 0.5 * x + 0.25 * np.roll(x, -1)
    want = r.copy()
    for _ in range(30):
        want = np.maximum(blur3(want), r)
    for _ in range(6):
        y = blur3(y)
    line = np.stack([line[:, 0] * want / r, WAIST - slant(a) * (WAIST - HEM), line[:, 2] * want / r], 1)
    hide = s.patch(1100, 60, HIDE)
    relief.tooled(hide, "#a87b4f", 0.15, 90)
    s.band(line, line * [1, 0, 1], 0.029, 0.0055, hide, s.low, loop=True, whole=True)
    # It goes with the skirt when she sits down; what hangs on it stays stiff.
    stiff = lambda p_: lambda v: {n: np.full(len(v), float(w[0])) for n, w in s.low(np.asarray(p_, float)[None]).items()}
    brass, dark = s.plain(BRASS, "metal"), s.plain(LEATHER_DARK)

    def spot(deg):
        i = int(np.argmin(np.abs(a - deg)))
        o = unit(line[i] * [1, 0, 1])
        way = unit(line[(i + 1) % 72] - line[i - 1])
        return line[i], np.stack([way, np.cross(o, way), o])

    at, f = spot(-60)
    s.buckle(at + f[2] * 0.0085, f, 0.018, 0.0185, brass, stiff(at), 0.0036)
    for deg in (-72, 32, 100, -130):
        at, f = spot(deg)
        h = 0.0165
        s.band([at + f[1] * x + f[2] * z for x, z in ((-h, 0.0), (-h * 0.9, 0.0068), (0, 0.0074), (h * 0.9, 0.0068), (h, 0.0))], [f[2]] * 5, 0.011, 0.0028, dark, stiff(at))
    top, f = spot(66)
    near = stiff(top)
    side, up, o = f
    # It leans on the skirt, which gets wider below.
    o = unit(o + np.array([0, 0.16, 0]))
    up = unit(up - o * (up @ o))
    side = np.cross(up, o)
    fr = np.stack([side, up, o])
    mid = top - up * 0.066 + o * 0.031
    leather = s.patch(260, 200, HIDE)
    weave(leather, 41, 0.035)
    relief.creased(leather, [[(0.10, 0.55), (0.30, 0.62), (0.45, 0.56)], [(0.62, 0.70), (0.78, 0.64), (0.95, 0.70)]], 7, 1.1, 0.70)
    # Full below, narrower at its mouth.
    b, k = np.meshgrid(np.linspace(-math.pi, math.pi, 33), np.array([-1.0, -0.98, -0.88, -0.6, -0.2, 0.3, 0.8, 1.0]))
    sq = lambda x, e: np.sign(x) * np.abs(x) ** e
    grow = np.interp(k, [-1, -0.98, -0.88, -0.6, -0.2, 0.3, 1], [0.0, 0.80, 0.94, 1.02, 1.03, 0.97, 0.88])
    g = mid + side * (0.052 * grow * sq(np.sin(b), 0.45))[..., None] + o * (0.0235 * grow * sq(np.cos(b), 0.55))[..., None] + up * (0.050 * k + 0.003 * np.cos(2 * b) * (k < -0.5))[..., None]
    s.part.grid(g, leather, near, away=mid)
    # The flap comes from behind over the top and down in front, its corners round.
    x, v = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(0, 1, 15))
    path = curve([0, 0.12, 0.26, 0.40, 0.55, 0.78, 1.0], [[-0.022, 0.030], [-0.020, 0.050], [-0.004, 0.0575], [0.016, 0.054], [0.0262, 0.036], [0.0282, 0.008], [0.0285, -0.016]])(v * (1 - 0.13 * np.clip((np.abs(x) - 0.5) / 0.5, 0, 1) ** 2.2))
    round_ = 0.0045 * np.abs(x) ** 5
    g = mid + side * (0.0545 * x)[..., None] + o * (path[..., 0] - round_ * (path[..., 0] > 0.01))[..., None] + up * (path[..., 1] - 1.4 * round_)[..., None]
    flap = s.patch(300, 300, "#57392a")
    weave(flap, 42, 0.035)
    edge = [(0.055, 0.05), (0.055, 0.78), (0.20, 0.925), (0.5, 0.945), (0.80, 0.925), (0.945, 0.78), (0.945, 0.05)]
    relief.creased(flap, [edge], 6, 1.2, 0.70)
    stitches(flap, [(0.5 + (x_ - 0.5) * 0.90, v_ * 0.975) for x_, v_ in edge], "#b98a5a", 0.0085, 44)
    # A sprig pressed into the leather.
    relief.creased(flap, [[(0.30, 0.86), (0.27, 0.70), (0.30, 0.56)], *[[(0.29, y_), (0.29 + m_ * 0.06, y_ - 0.030), (0.29 + m_ * 0.085, y_ - 0.065)] for y_, m_ in ((0.82, 1), (0.77, -1), (0.72, 1), (0.67, -1), (0.63, 1))]], 8, 1.5, 0.66)
    s.part.sheet(g, 0.0035, flap, near, away=mid, lining_patch=dark)
    # A strap closes it, and two loops hold the bag to the belt.
    line_ = [mid + o * z + up * y_ + side * 0.012 for y_, z in ((0.022, 0.0345), (0.004, 0.0350), (-0.018, 0.0350), (-0.034, 0.0290), (-0.044, 0.0240))]
    s.band(spline(np.array(line_), 11), [o] * 11, 0.017, 0.0034, s.plain("#7d5638"), near)
    s.buckle(line_[2] + o * 0.0040, fr, 0.0125, 0.0105, brass, near, 0.0025)
    for m in (-1, 1):
        c = mid + side * 0.030 * m
        belt_at = up * 0.066
        loop = [c + up * 0.030 - o * 0.0250, c + belt_at - up * 0.018 - o * 0.018, c + belt_at + up * 0.012 - o * 0.0155, c + belt_at + up * 0.0185 - o * 0.0235, c + belt_at + up * 0.012 - o * 0.034]
        loop = [c + up * 0.046 - o * 0.010, c + up * 0.054 - o * 0.0175, c + up * 0.068 - o * 0.0205, c + up * 0.0825 - o * 0.0235, c + up * 0.086 - o * 0.031]
        s.band(spline(np.array(loop), 11), [o] * 8 + [unit(o + up)] * 3, 0.015, 0.0034, s.plain("#7d5638"), near)


# --- arms ---------------------------------------------------------------------------------------------------------


def round_arm(a, x, lines, long):
    """`relief.creases` for a sleeve: angles in degrees round the arm, lengths as shares of `long` metres."""
    k = 0.066 / 0.150
    return sum(relief.creases((a + t) * k, x, [([(c * k, v) for c, v in way], deep, wide) for way, deep, wide in lines], long) for t in (-360, 0, 360))


SLEEVE = [
    ([(-20, 0.10), (10, 0.26), (52, 0.38)], 0.0080, 0.015),
    ([(160, 0.20), (120, 0.36), (70, 0.46)], 0.0085, 0.014),
    ([(-150, 0.16), (-105, 0.34), (-60, 0.44)], 0.0085, 0.014),
    ([(28, 0.98), (18, 0.78), (34, 0.56)], 0.0085, 0.013),
    ([(100, 0.98), (112, 0.78), (104, 0.62)], 0.0085, 0.013),
    ([(-52, 0.98), (-64, 0.80), (-50, 0.60)], 0.0085, 0.013),
    ([(-128, 0.98), (-120, 0.78), (-134, 0.58)], 0.0085, 0.013),
    ([(176, 0.98), (168, 0.84), (176, 0.68)], 0.009, 0.012),
]


def arms(s):
    """Rolled up over the elbow; leather laced round strong forearms."""
    m = s.part.mark()
    skin = s.patch(260, 260, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.34, 0.626, 15), 0.002, skin, cap=False)
    p = s.patch(560, 520, LINEN)
    weave(p, 24, 0.016)
    x = np.linspace(0.148, 0.374, 24)
    long = x[-1] - x[0]
    off = np.interp(x, [0.148, 0.18, 0.23, 0.30, 0.350, 0.374], [0.009, 0.019, 0.028, 0.034, 0.034, 0.016])
    # The cap over the shoulder takes the first part of the picture (body.sleeve: run).
    for way, _, _ in SLEEVE:
        relief.creased(p, [[((c + 180) / 360, 0.12 + 0.88 * v) for c, v in spline(np.array(way) * [1 / 60, 1], 11)[1:10] * [60, 1]]], 7, 0.2, 0.70)
    # Set in at the shoulder: a seam, and small gathers from it.
    relief.creased(p, [[(u, 0.13), (u + 0.004, 0.17), (u - 0.002, 0.20 + 0.03 * math.sin(40 * u))] for u in np.linspace(0.30, 0.70, 6)], 5, 0.5, 0.84)
    sleeve(s.part, x, off, p, cols=41, push=lambda a, xx: -round_arm(np.degrees(a), (xx - x[0]) / long, SLEEVE, long), drop=0.010 * smooth(0.24, 0.33, x) * smooth(0.376, 0.35, x), run=0.12)
    # The roll: three turns of cloth, each a little further out, none quite level.
    c = s.patch(520, 170, "#a89c88")
    weave(c, 26, 0.02)
    relief.creased(c, [[(x0, v0), (x0 + 0.12, v0 + dv), (x0 + 0.25, v0 + 0.4 * dv)] for x0, v0, dv in ((0.02, 0.36, 0.05), (0.30, 0.42, -0.05), (0.62, 0.35, 0.06), (0.12, 0.66, 0.04), (0.45, 0.62, 0.05), (0.72, 0.68, -0.05))], 8, 1.1, 0.68)
    prof = np.array([(0.362, 0.012), (0.354, 0.024), (0.354, 0.036), (0.361, 0.0415), (0.369, 0.0405), (0.3725, 0.0355), (0.376, 0.0385), (0.384, 0.0400), (0.3905, 0.0365), (0.3935, 0.0315), (0.398, 0.0335), (0.4045, 0.0315), (0.408, 0.0245), (0.405, 0.014), (0.396, 0.003)])
    a = np.linspace(-math.pi, math.pi, 41)
    lean = 0.0055 * np.cos(a - 0.7) + 0.0030 * np.cos(2 * a + 1)
    rr = arm_radius(prof[:, 0])[:, None] + prof[:, 1:2] * (1 + 0.10 * np.cos(3 * a + 0.8) + 0.07 * np.cos(5 * a + prof[:, :1] * 60))
    xx = prof[:, :1] + lean
    g = np.stack([xx, SHOULDER[1] + rr * np.cos(a) - 0.004 * (np.cos(a) < 0) * -np.cos(a), arm_z(prof[:, 0])[:, None] + rr * np.sin(a)], -1)
    s.part.grid(g, c, arm, away=np.array([0.382, SHOULDER[1], float(arm_z(0.382))]))
    bracers(s)
    s.part.mirror(m)


def bracers(s):
    """Two halves of leather over a linen lining, drawn together on the outside by a cord that really goes from hole to hole."""
    def at(a, x, off):
        a, x = np.broadcast_arrays(np.asarray(a, float), np.asarray(x, float))
        r = arm_radius(x) + off
        return np.stack([x, SHOULDER[1] + r * np.cos(a), arm_z(x) + r * np.sin(a)], -1)

    lining = s.patch(120, 120, "#b5a88e")
    weave(lining, 33, 0.03)
    sleeve(s.part, np.array([0.476, 0.478, 0.54, 0.603, 0.605]), [0.001, 0.0062, 0.0062, 0.0062, 0.001], lining, cap=False)
    # Open at the outer side of the arm (a = 0), wider towards the elbow.
    p = s.patch(420, 300, HIDE)
    weave(p, 32, 0.035)
    rim = [(0.028, 0.05), (0.028, 0.95), (0.972, 0.95), (0.972, 0.05), (0.028, 0.05)]
    relief.creased(p, [rim], 5, 1.3, 0.68)
    stitches(p, [(0.045, 0.085), (0.045, 0.915), (0.955, 0.915), (0.955, 0.085), (0.045, 0.085)], "#a87b4f", 0.0060, 80)
    relief.creased(p, [[(0.36, 0.30), (0.45, 0.34), (0.56, 0.31)], [(0.42, 0.62), (0.55, 0.66), (0.66, 0.61)]], 7, 1.1, 0.70)
    k, v = np.meshgrid(np.linspace(0, 1, 27), np.linspace(0, 1, 7))
    gap = 0.30 - 0.12 * v
    x = 0.484 + 0.113 * v
    g = at(gap + (math.tau - 2 * gap) * k, x, 0.0085 + 0.0016 * np.cos(2 * math.pi * v) ** 2 * 0)
    s.part.sheet(g, 0.0042, p, arm, away=np.stack([x[:, 0], x[:, 0] * 0 + SHOULDER[1], arm_z(x[:, 0])], 1), lining_patch=s.plain(LEATHER_DARK))
    cord = s.plain("#c8b68e")
    n = 5
    hole = lambda i, m: (m * (0.30 - 0.12 * i / (n - 1) + 0.17), 0.484 + 0.113 * (0.09 + 0.82 * i / (n - 1)))
    for i in range(n):
        for m in (-1, 1):
            a_, x_ = hole(i, m)
            s.part.blob(at(a_, x_, 0.0128), (0.0028, 0.0022, 0.0028), s.plain(LEATHER_DARK), arm, n=4)
            if i < n - 1:
                b_, y_ = hole(i + 1, -m)
                t = np.linspace(0, 1, 6)
                s.part.tube(at(a_ + (b_ - a_) * t, x_ + (y_ - x_) * t, 0.0130 + (0.0035 if m > 0 else 0.0010) * np.sin(math.pi * t)), 0.0019, cord, arm, sides=5)
    # Tied off at the wrist, two short ends.
    for m, long in ((-1, 0.020), (1, 0.026)):
        a_, x_ = hole(n - 1, m)
        t = np.linspace(0, 1, 5)
        s.part.tube(at(a_ * (1 - t) + m * 0.02 + m * 0.30 * t**2, x_ - long * 0.35 * np.sin(math.pi * t) + 0.002 * t, 0.0135 + 0.004 * np.sin(math.pi * t)), 0.0018, cord, arm, sides=5)


@lru_cache
def _skull():
    return Locks("hair:elin", planes.sturdy())


def over(a, h, off):
    """A place on her finished head: the angle, the height over the chin and how far off, the last two in units of `U`; and which way it faces."""
    return _skull().skin(a, h, off)


# How high the scarf's edge lies round the head: before the crown, over the ears, down to the knot at the nape.
EDGE = curve([0, 30, 60, 90, 110, 140, 165, 180], [33.6, 32.2, 27.6, 20.8, 16.0, 10.8, 8.4, 8.0])


def snug(a, t):
    """How far off the head the scarf lies, `t` 0 at the crown and 1 at its edge: over the hair, which it presses down at the edge."""
    b = np.abs(a)
    full = 3.5 + 0.7 * smooth(60, 120, b) + 1.5 * smooth(110, 165, b) * np.sin(np.pi * np.clip(t, 0, 1) ** 1.6)
    return full - 0.5 * smooth(0.80, 1.0, t)


def scarf(s):
    """A square of linen folded to a triangle, drawn tight over the hair and knotted at the nape; its point hangs out under the knot."""
    a, t = np.meshgrid(np.linspace(-180, 180, 97), np.linspace(0, 1, 26))
    b = np.abs(a)
    h = 41.7 + (EDGE(b) - 41.7) * t**1.35
    # It is gathered at the knot: folds run out from there over the back of the head, no two alike, and die away before the brow.
    turn = np.degrees(np.arctan2(h - 9.0, (180 - b) * 0.27))
    far = np.hypot(h - 9.0, (180 - b) * 0.27)
    folds = 0
    for m, set_ in ((1, ((9, 1.2, 4.0), (24, 1.5, 5.5), (41, 1.4, 5.0), (60, 1.5, 7.0), (82, 1.2, 5.0))), (-1, ((13, 1.7, 4.5), (31, 1.3, 5.0), (50, 1.5, 6.5), (71, 1.3, 6.0)))):
        for c, deep, wide in set_:
            gap = (turn - c) / wide
            folds = folds + (a * m >= 0) * deep * (np.exp(-(gap**2)) - 0.45 * np.exp(-(((np.abs(gap) - 1.7) / 0.8) ** 2)))
    folds = folds * smooth(3, 10, far) * smooth(36, 13, far) * smooth(12, 30, 180 - b + 14 * smooth(9, 14, h))
    q, _ = over(a, h, snug(a, t) - folds)
    q[0], q[:, -1] = q[0].mean(0), q[:, 0]
    p = s.patch(1000, 420, SCARF)
    weave(p, 51, 0.022)
    p.shade(np.asarray(Image.fromarray((1 - 0.22 * np.clip(folds, 0, 1)).astype(np.float32)).resize((p.w, p.h), Image.Resampling.BICUBIC)))
    s.part.sheet(q, 0.004, p, "head", away=(0, CHIN + 0.12, HEAD_Z), lining_patch=s.plain(LINEN_DARK), closed=True)
    # Its edge is folded over twice, with a straw yellow ribbon sewn along it.
    a, v = np.meshgrid(np.linspace(-168, 168, 73), np.linspace(-1, 1, 7))
    q, _ = over(a, EDGE(np.abs(a)) + 1.0 - 1.35 * v, snug(a, 0.97) + 0.25 + 0.75 * np.sqrt(np.clip(1 - v**2, 0, 1)))
    r = s.patch(1000, 60, SCARF)
    weave(r, 52, 0.022)
    r.rect(0, 0.34, 1, 0.70, STRAW)
    stitches(r, [(0, 0.29), (0.5, 0.29), (1, 0.29)], LINEN_DARK, 0.003, 60)
    relief.creased(r, [[(0, 0.34), (0.5, 0.34), (1, 0.34)], [(0, 0.70), (0.5, 0.70), (1, 0.70)]], 3, 0.9, 0.72)
    s.part.sheet(q, 0.004, r, "head", away=(0, CHIN + 0.12, HEAD_Z), lining_patch=s.plain(LINEN_DARK))
    # The point, the knot and two short ends.
    down = lambda x, y, z: np.array([x, CHIN + y * U, z])
    back = float(over(180, 8.0, 5.2)[0][2])
    st = s.patch(120, 200, SCARF)
    tone(st, [wedge(0.32, 0.0, 0.40, 0.9, 0.12), wedge(0.72, 0.0, 0.62, 0.8, 0.10)], SHADE)
    relief.creased(st, [[(0.32, 0.02), (0.35, 0.4), (0.42, 0.8)], [(0.72, 0.02), (0.68, 0.35), (0.60, 0.7)]], 6, 1.0, 0.68)
    t = np.linspace(0, 1, 9)
    line = np.stack([down(0.004 * u, 10.5 - 17.5 * u, back - 0.006 - 0.020 * math.sin(2.2 * u)) for u in t])
    u = np.linspace(-1, 1, 7)
    w = np.interp(t, [0, 0.2, 0.75, 1], [0.030, 0.046, 0.024, 0.002])
    near = s.chains("point", [line[[0, 3, 5, 8]]], lambda v: (v[:, 0] * 0, np.clip((line[0, 1] - v[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), parent="head", stiff=2.4, gravity=0.5, drag=0.45, radius=0.015)
    g = line[:, None] + np.stack([w[:, None] * u, 0 * w[:, None] * u, 0.30 * w[:, None] * u**2 - 0.003 * np.cos(5 * u) * t[:, None]], -1)
    s.part.sheet(g, 0.004, st, near, away=(0, CHIN, 0.05), lining_patch=s.plain(LINEN_DARK))
    knot = down(0, 8.4, back - 0.010)
    s.part.blob(knot, (0.017, 0.0145, 0.012), s.plain(SCARF), "head", square=(0.8, 0.8), n=8)
    for m, long, wide in ((-1, 0.078, 0.017), (1, 0.060, 0.019)):
        t = np.linspace(0, 1, 8)
        line_ = np.stack([knot[0] + m * (0.008 + 0.052 * t**0.8), knot[1] - 0.002 - long * t**1.25, knot[2] - 0.006 - 0.016 * np.sin(t * 2.4)], 1)
        w = np.interp(t, [0, 0.3, 0.85, 1], [0.006, 0.8 * wide, wide, 0.55 * wide])
        flat = unit(np.cross(np.gradient(line_, axis=0), [0, 0, -1.0]))
        g = line_[:, None] + flat[:, None] * (w[:, None] * u)[..., None] - np.array([0, 0, 1.0]) * (0.0045 * (1 - u**2) * np.minimum(1, 3 * t[:, None]))[..., None]
        near = s.chains(f"scarf{max(m, 0)}", [line_[[0, 3, 7]]], lambda v, line=line_: (v[:, 0] * 0, np.clip((v[:, 0] - line[0, 0]) / (line[-1, 0] - line[0, 0]), 0, 1) * 2), parent="head", stiff=2.6, gravity=0.4, drag=0.45, radius=0.015)
        s.part.sheet(g, 0.004, st, near, away=(0, CHIN, 0.05), lining_patch=s.plain(LINEN_DARK))


def outfit():
    from pack import Entry

    s = Suit("outfit:elin")
    s.low = s.drops(WAIST, 0.090, (0.505, 0.155), (0.625, -0.20), HEM, 80, shins=(60, 92), soft=0.11, sides=(40, 108), belt=0.125, falls=(38, 62, 0.085))
    # Grey stockings, one slipping, in wooden-soled shoes: the kitchen floor is always wet.
    legs(s, HOSE, puff=0.003, low=0.40, rows=8)
    for right in (False, True):
        m = s.part.mark()
        legwear.stocking(s, right, "#6f6a72", top=0.45, ribs=20, slip=legwear.heaped(0.165, 1 + 2 * right, 0.030, 1.1, 0.013)[right])
        legwear.only(s, m, right)
    legwear.each(s, legwear.footwear, BOOT, 0.150, off=0.011, sole="#a07c52", heel=0.032, strap="#6d5140", clasp=s.plain("#8d99a3", "metal"), counter="#46301f")
    cloth = len(s.part.chunks)
    dress(s)
    apron(s)
    bow(s)
    satchel(s)
    strap = len(s.part.chunks)
    guige(s, "#6d5140", "#46301f", s.plain("#8d99a3", "metal"), "#b9a37e")
    pressed(s, slice(cloth, strap), strap, 0.0060, 0.022)
    arms(s)
    scarf(s)
    s.bones["flatback"] = ("chest", (0, 1.25, -0.155))  # her shield lies close to her back
    s.bones["belt"] = ("hips", (0.205, 0.860, -0.125))  # the mace hangs behind her arm, its loop on the belt
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    """
    Thick straight hair, cut off at the jaw with the kitchen shears: a few broad locks with blunt ends come out from under the scarf. On her
    left she keeps it behind the ear, on her right it falls before it; the fringe is swept to her right and has never stayed under anything.
    """
    h = Locks("hair:elin", planes.sturdy(), 21, base=200)
    loose = trailing.loose(h, (-150, -84, 84, 150), down=((15, 6), (9, 6.5), (3, 6.5), (-3, 6.5)))
    # The scalp under all roots; what lies above it is under the scarf.
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 6))
    rim = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33, 31, 27, 22, 15, 8, 5, 4])
    h.part.grid(h.skin(aa, 39 * (1 - k) + rim * k, 1.5 - 1.1 * (k > 0.99))[0], h.picture(60, 60, base=170), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    # Behind: its inside in shade, and over it one quiet surface cut straight.
    rng = np.random.default_rng(6)
    hem = lambda a0, a1, n, tip, notch, off: [(a + rng.uniform(-3, 3), (tip if i % 2 == 0 else notch) + rng.uniform(-0.7, 0.7), off) for i, a in enumerate(np.linspace(a0, a1, 2 * n + 1))]
    h.sheet(hem(104, 256, 5, 3.0, 3.8, 3.0), h.picture(120, 160, base=128), crown=18, near=0.4, mid=1.6, rows=7, per=4, weights=loose)
    ways = [([(c, 0.52), (c + 0.02, 0.75), (c, 0.97)], 3.0, 0.52) for c in (0.30, 0.71, 1.12, 1.48, 1.80)] + [([(c, 0.60), (c + 0.01, 0.8), (c + 0.02, 0.94)], 2.2, 0.76) for c in (0.14, 0.52, 0.92, 1.30, 1.66)]
    broad = h.picture(620, 300, lines=ways, lights=[q for c in (0.45, 1.05, 1.6) for q in h.torn(0.62, 0.045, c - 0.15, c + 0.16, 3)])
    h.sheet(hem(112, 248, 5, 0.6, 2.2, 5.6), broad, crown=18, near=0.8, mid=3.0, rows=11, per=5, weights=loose)
    # Round the sides, each from under the scarf, which holds it flat. Blunt: they keep their width almost to the end.
    held = lambda a, *way: [(a, float(EDGE(abs(a) if abs(a) < 180 else 360 - a)) + 5, 0.4), (way[0][0] * 0.4 + a * 0.6, float(EDGE(abs(a) if abs(a) < 180 else 360 - a)) + 0.6, 0.7), *way]
    cut = dict(whorl=False, tip=3.4, belly=0.40, root=0.80)
    for path, wide, lines, light, how in [
        # Down behind, over the join.
        (held(149, (150, 7.5, 3.6), (149, 4.6, 5.6), (146, 0.2, 6.4)), 3.6, 2, None, cut),
        (held(207, (207, 7.5, 3.6), (209, 4.6, 5.6), (212, 0.6, 6.4)), 3.8, 2, (0.62, 0.045), cut),
        # Her left: back behind the ear.
        (held(74, (86, 21.5, 2.6), (103, 16.0, 4.6), (117, 9.4, 6.4), (121, 4, 6.6), (116, -0.6, 5.8)), 3.3, 2, (0.46, 0.045), cut),
        (held(104, (113, 14.5, 2.8), (126, 9.5, 5.2), (133, 4.6, 6.6), (131, 0.2, 6.3)), 3.4, 2, None, cut),
        # Her right: before the ear, over it, and behind.
        (held(-112, (-114, 13.0, 3.4), (-117, 8, 6.0), (-120, 3.4, 6.7), (-117, -0.4, 6.2)), 3.8, 2, None, cut),
        (held(-92, (-93, 18.0, 3.4), (-96, 12, 6.2), (-96, 5.4, 6.9), (-90, -0.8, 6.0)), 3.7, 2, (0.44, 0.045), cut),
        (held(-72, (-74, 23.0, 3.0), (-77, 16.0, 5.0), (-77, 8, 5.6), (-70, 0.4, 4.8)), 3.0, 2, (0.42, 0.045), {**cut, "tip": 2.6}),
        # One strand on her left that came loose.
        (held(60, (64, 24.5, 2.9), (69, 17.5, 4.2), (70, 11, 4.4), (65, 5.4, 4.0)), 1.25, 1, None, dict(whorl=False, belly=0.45, root=0.7)),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), weights=loose, **how)
    # The fringe.
    for path, wide, lines, light in [
        ([(5, 38, 0.4), (8.0, 34, 0.9), (10.2, 30, 3.0), (12.0, 26, 3.5), (14.0, 22.4, 3.2)], 2.0, 1, None),
        ([(7, 38, 0.5), (11.0, 33.4, 1.0), (13.6, 29, 3.2), (15.0, 23.5, 3.7), (15.2, 17.4, 3.2)], 2.5, 2, (0.46, 0.05)),
        ([(-3, 38, 0.5), (-7.4, 34, 0.9), (-11.4, 29.6, 3.2), (-14.6, 24.6, 3.6), (-16.2, 18.6, 3.3)], 2.8, 2, (0.46, 0.05)),
        ([(7, 38, 0.5), (7.4, 34, 0.9), (6.8, 30, 3.2), (4.8, 26.6, 3.4), (1.2, 23.6, 3.0)], 2.8, 2, (0.48, 0.05)),
        ([(4, 38, 0.6), (3.0, 34, 1.0), (0.2, 30, 3.2), (-4.0, 26.4, 3.3), (-8.2, 23.4, 3.0)], 3.1, 2, (0.48, 0.055)),
        ([(0, 38, 0.6), (-2.6, 34, 1.0), (-6.6, 30, 3.4), (-11.0, 26.0, 3.6), (-14.2, 22.2, 3.2)], 2.8, 2, None),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.9), front=True, whorl=False, root=0.85, belly=0.40, tip=1.25)
    return h
