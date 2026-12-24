"""Hale, shieldbearer: a gate-warden whose armour has been mended for twenty years.

So far a test of metal: the finished shoulder plates over a quilted coat. The rest is a stand-in.
"""

import math

import numpy as np

from mesh import METALS, TAU, smooth, unit
from outfits import D, LEATHER_DARK, SHOULDER, Suit, boots, legs, seam, sleeves, weave

STEEL, STEEL_LOW, STEEL_WORN, CUT = "#66727f", "#525c68", "#8d99a3", "#30353d"
METALS.update((STEEL, STEEL_LOW, STEEL_WORN, CUT))
LINEN, HIDE = "#8e8069", "#4e382c"
GLEAM = "#ffffff"  # the shader draws metal this pale as the one hard light
METALS.add(GLEAM)


def build(p, worn=False):
    return np.asarray(p, float)


def bare(entry):
    pass


def plate(s, p, r, start, end, side=68, flare=0.10, thick=0.007, point=9, seed=0, off=(0.0, -0.012, 0.0)):
    """One rigid plate on the shoulder, over the arm from `start` to `end` degrees: 0 is straight up, 90 straight out.

    Two nearly flat sides meet in a crease along the arm, so that the shade breaks along a line. Beyond 90 degrees
    it goes on straight down the arm. The lower edge comes to a point.
    """
    u, t = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 11))
    phi = side * D * u * (1 - 0.13 * np.abs(2 * t - 1) ** 5)
    low = end + point * (1 - np.abs(u)) + 1.6 * np.sin(5 * u + seed) + 1.0 * np.sin(11 * u + 2 * seed)
    a = (start + (low - start) * t) * D
    roof = math.cos(0.5) / np.cos(np.abs(phi) - 0.5)
    q = r * (0.35 + 0.65 * roof) * (1 + flare * smooth(0.6, 1.0, t))
    over = np.maximum(a - math.pi / 2, 0)
    a = np.minimum(a, math.pi / 2)
    x, y, z = q * np.sin(a) * np.cos(phi), q * np.cos(a) * np.cos(phi) - r * over, q * np.sin(phi)
    points = s.hang(np.stack([x, y, z], -1) + np.asarray(off))
    centre = s.hang(np.array([[-0.02, -0.03 - r * max(0.0, math.radians((start + end) / 2 - 90)), 0.0]]))[0]
    s.part.sheet(points, thick, p, "leftUpperArm", away=centre, lining_patch=s.plain(LEATHER_DARK))
    s.rim(points[-1], 0.0048, s.plain(STEEL_WORN, "metal"), "leftUpperArm", loop=False, up=(1, 0.4, 0))
    return points, centre


def shoulder_plates(s):
    """Three plates that lie over each other, the uppermost the largest and the only one engraved."""
    for r, start, end, side, seed in ((0.112, 112, 150, 60, 2.0), (0.122, 74, 112, 66, 4.0)):
        p = s.patch(800, 300, STEEL)
        border(p)
        plate(s, p, r, start, end, side, flare=0.17, seed=seed)
    p = s.patch(1000, 620, STEEL)
    border(p)
    gate(p, 0.5, 0.60)
    # The streak: once on either side of the crease, of which one shows; slanted, with sharp ends.
    for m in (0, 1):
        p.poly([(abs(m - x), y) for x, y in ((0.10, 0.70), (0.17, 0.52), (0.345, 0.20), (0.40, 0.14), (0.33, 0.34), (0.19, 0.60))], GLEAM)
    points, centre = plate(s, p, 0.134, -22, 74, 70, point=12, seed=1.0)
    for row, col in ((2, 2), (2, 22), (8, 2), (8, 22)):
        at = points[row, col]
        up = unit(at - centre)
        side = unit(np.cross(up, [0, 0, 1.0]))
        s.knob(at + up * 0.001, np.stack([side, np.cross(up, side), up]), 0.0085, s.plain(STEEL_WORN, "metal"), "leftUpperArm")


def border(p):
    """A bare edge and one cut line inside it."""
    wide = 0.045
    tall = wide * p.w / p.h
    p.rect(0, 1 - tall * 0.8, 1, 1, STEEL_WORN)
    line = [(wide, tall), (wide, 1 - tall), (1 - wide, 1 - tall), (1 - wide, tall)]
    p.line(line, 0.007, CUT)


def gate(p, u, v, r=0.085):
    """The sign of the wardens: a gate's arch with two bars. A dark cut, and a bright lip under it."""
    tall = r * p.w / p.h * 1.25
    for dv, colour in ((0.014, STEEL_WORN), (0.0, CUT)):
        foot = v + tall * 0.95 + dv
        arch = [(u + r * math.cos(t), v + dv - tall * math.sin(t)) for t in np.linspace(0, math.pi, 21)]
        p.line([(u + r, foot), *arch, (u - r, foot)], 0.016, colour)
        p.line([(u - r * 1.35, foot), (u + r * 1.35, foot)], 0.016, colour)
        for x in (-0.36, 0.36):
            p.line([(u + r * x, foot), (u + r * x, v + dv - tall * 0.9)], 0.012, colour)


def outfit():
    from pack import Entry

    s = Suit("outfit:hale")
    legs(s, "#4a4340", puff=0.01, low=0.3)
    boots(s, HIDE, top=0.36, wide=0.012, cuff="#604838", sole="#2c1f1c")
    q = s.patch(560, 330, LINEN)
    weave(q, 51)
    for u in np.linspace(0, 1, 21):
        seam(q, [(u, 0), (u, 1)], 0.6, 0.006)
    s.wrap(0.98, 1.4, 0.012, q, rows=16, cols=49)
    sleeves(s, LINEN, off=0.016, to=0.587, puff=0.010, seed=52)
    s.collar(s.patch(300, 70, LINEN), 1.38, 1.440, 0.074, 0.066, gap=2, thick=0.01)
    k = s.patch(860, 240, LINEN)
    weave(k, 53)
    for u in np.linspace(0, 1, 27):
        seam(k, [(u, 0), (u, 1)], 0.6, 0.005)
    s.skirt("skirt", 1.02, 0.30, k, s.plain(HIDE), off=0.02, flare=0.17, pleats=9, deep=0.006, rows=11, swing=False)
    s.belt(1.02, 0.05, 0.009, 0.026, s.plain(HIDE), tilt=0.012)
    shoulder_plates(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    import hair as styles

    h = styles.spiky()
    h.name = "hair:hale"
    return h
