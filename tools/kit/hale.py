"""Hale, shieldbearer: a gate-warden whose armour has been mended for twenty years.

So far a test of metal: one finished shoulder plate over a quilted coat. The rest is a stand-in.
"""

import math

import numpy as np

from mesh import METALS, TAU, smooth, unit
from outfits import D, LEATHER_DARK, SHOULDER, Suit, boots, legs, seam, sleeves, weave

STEEL, STEEL_LOW, STEEL_WORN, CUT = "#66727f", "#525c68", "#8d99a3", "#30353d"
METALS.update((STEEL, STEEL_LOW, STEEL_WORN, CUT))
LINEN, HIDE = "#8e8069", "#4e382c"
DENTS = ((2.45, 0.70, 0.30, 0.011), (0.35, 1.15, 0.22, 0.008), (4.3, 1.28, 0.20, 0.007))  # round, down, size, depth


def build(p, worn=False):
    return np.asarray(p, float)


def bare(entry):
    pass


def shoulder_plate(s, r=0.112, deg=80, thick=0.0075):
    """One rigid plate: an uneven outline, a rolled edge, and dents in its shape as well as its paint."""
    k = unit(np.array([0.70, 0.70, 0.0]))
    i = unit(np.cross((0, 0, 1), k))
    j = np.cross(k, i)
    b, c = np.meshgrid(np.linspace(0, TAU, 49), np.linspace(0.002, 1, 15))
    # Four-cornered with the corners worn round, longest down the arm, cut short at the neck; the edge wavers.
    corner = (np.abs(np.cos(b)) ** 5 + np.abs(np.sin(b)) ** 5) ** (-1 / 5)
    end = deg * D * (0.93 - 0.24 * np.cos(b) - 0.05 * np.sin(b) ** 2) * corner
    end = end * (1 + 0.022 * np.sin(5 * b + 1) + 0.016 * np.sin(8 * b))
    down = c * end
    # A crease down the arm: one side takes the light, the other the shade.
    out = 1 + 0.11 * np.exp(-np.abs(np.sin(b) * np.sin(down)) / 0.16) * smooth(0.0, 0.5, down) * smooth(0.5, -0.5, np.cos(b))
    out = out + 0.09 * smooth(0.84, 1.0, c)  # the edge flares
    for at, low, size, deep in DENTS:
        away = np.hypot(np.arctan2(np.sin(b - at), np.cos(b - at)) * np.sin(down), down - low)
        out = out - deep / r * smooth(size, size * 0.35, away)
    q = (k * np.cos(down)[..., None] + i * (np.sin(down) * np.cos(b))[..., None] + j * (np.sin(down) * np.sin(b))[..., None]) * out[..., None] * [r, r, r * 1.1]
    q = q + [0.004, -0.006, 0]

    p = s.patch(1400, 560, STEEL)
    rng = np.random.default_rng(5)
    # Cut into it: a border, and over the arm the gate that Hale keeps. Dark cut, bright lower lip.
    for dv, colour in ((0.012, STEEL_WORN), (0.0, CUT)):
        for v in (0.665, 0.86):
            p.line([(u, v + dv) for u in np.linspace(0, 1, 60)], 0.005, colour)
        n = 14
        for m in range(n):
            u = (m + 0.5) / n
            p.line([(u + 0.026 * t, 0.835 + dv - 0.125 * math.sqrt(max(0, 1 - t * t))) for t in np.linspace(-1, 1, 13)], 0.0055, colour)
            p.line([(u, 0.835 + dv), (u, 0.765 + dv)], 0.0045, colour)
        for u in (0.0, 0.5, 1.0):
            gate(p, u, 0.36 + dv, colour)
    # The edge is bare and bright where the shield rubs; a few scratches, all one way.
    p.rect(0, 0.905, 1, 1, STEEL_WORN).rect(0, 0.893, 1, 0.91, CUT)
    for u in (0.03, 0.1, 0.31, 0.36, 0.44, 0.58, 0.66, 0.83, 0.9):
        p.line([(u, 0.93), (u + rng.uniform(0.012, 0.03), 0.935)], 0.007, STEEL_LOW)
    for u, v, w in ((0.27, 0.36, 0.05), (0.295, 0.37, 0.03), (0.72, 0.5, 0.045), (0.12, 0.55, 0.03)):
        p.line([(u, v), (u + w, v + 1.5 * w)], 0.0034, STEEL_WORN)
    m = s.part.mark()
    centre = s.hang(np.array([[0.004, -0.006, 0.0]]))[0]
    # The two sides by hand and not with `sheet`: that would close the seam with a wall, which draws a dark line.
    top = s.hang(q)
    under = centre + (top - centre) * (1 - thick / r)
    s.part.grid(top, p, "leftUpperArm", away=centre)
    s.part.grid(under, s.plain(LEATHER_DARK), "leftUpperArm", away=centre, flip=True)
    s.part.grid(np.stack([top[-1], under[-1]]), s.plain(STEEL_WORN, "metal"), "leftUpperArm", away=centre)
    s.rim(s.hang(q[-1]), 0.0058, s.plain(STEEL_WORN, "metal"), "leftUpperArm", up=(1, 0.4, 0))
    # Rivets that hold the strap below, one of them a newer replacement.
    for n_, a in enumerate((0.55, 1.35, 1.95, 4.4, 5.0, 5.75)):
        g = int(round(a / TAU * 48))
        at = s.hang(q[11, g][None])[0]
        up = unit(at - centre)
        side = unit(np.cross(up, [0, 0, 1.0]))
        s.knob(at + up * 0.001, np.stack([side, np.cross(up, side), up]), 0.0075 if n_ != 2 else 0.0095, s.plain(STEEL_WORN if n_ == 2 else STEEL_LOW, "metal"), "leftUpperArm")
    return m


def gate(p, u, v, colour, r=0.085):
    """The sign of the wardens: a gate's arch with three bars and a keystone."""
    tall = 2.6
    foot = v + r * 2.6
    arch = [(u + r * math.cos(t), v - r * tall * math.sin(t)) for t in np.linspace(0, math.pi, 21)]
    p.line([(u + r, foot), *arch, (u - r, foot)], 0.009, colour)
    p.line([(u - r * 1.3, foot), (u + r * 1.3, foot)], 0.009, colour)
    for x in (-0.45, 0, 0.45):
        p.line([(u + r * x, foot), (u + r * x, v - r * tall * math.sqrt(1 - x * x) * 0.8)], 0.0065, colour)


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
    shoulder_plate(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    import hair as styles

    h = styles.spiky()
    h.name = "hair:hale"
    return h
