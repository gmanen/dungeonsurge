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
import relief
import trailing
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from drawn import tone, under, wedge
from locks import Locks
from maren import sun
from mesh import curve, smooth, spline, unit
from planes import U
from outfits import D, LEATHER_DARK, Suit, boots, guige, legs, lined, stitches, weave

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
JAW = planes.under_chin(planes.sturdy)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
# The shared head, its face and its moods on this one, for play and for close-ups alike.
surface, build, bare = planes.wearer(planes.sturdy, _wide, LEG, UP, hairline, breast=1.36)


# --- the dress ----------------------------------------------------------------------------------------------------


FOLDS = ((-150, 0.022), (-108, 0.020), (-66, 0.024), (-20, 0.012), (24, 0.012), (70, 0.024), (112, 0.020), (158, 0.022))


def skirt_at(a, t, off=0.0):
    """A place on the skirt: angle in degrees, 0 at the waist and 1 at the hem."""
    d = (WAIST - HEM) * t
    half = curve([0, 0.08, 0.16, 0.6], [0.148, 0.172, 0.176, 0.178])(d) + 0.018 + 0.150 * d + off
    front = curve([0, 0.08, 0.16, 0.6], [0.098, 0.114, 0.118, 0.118])(d) + 0.022 + 0.170 * d + off
    rear = curve([0, 0.08, 0.16, 0.6], [0.098, 0.122, 0.128, 0.128])(d) + 0.018 + 0.230 * d + off
    dip = 0
    for k, (c, deep) in enumerate(FOLDS):
        gap = (a - c - 5 * t * (-1) ** k + 180) % 360 - 180
        dip = dip + deep * (np.exp(-((gap / 8) ** 2)) - 0.35 * np.exp(-(((np.abs(gap) - 15) / 7) ** 2)))
    dip = dip * smooth(0.04, 0.85, t)
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.15)
    return np.stack([x, WAIST - d, z], -1)


def dress(s):
    p = s.patch(1000, 420, LINEN)
    weave(p, 7, 0.020)
    tone(p, [wedge(0.30, 0.98, 0.26, 0.42, 0.05), wedge(0.71, 0.98, 0.75, 0.46, 0.05), wedge(0.09, 0.98, 0.13, 0.4, 0.05), wedge(0.90, 0.95, 0.86, 0.45, 0.05), under(0.92, 0.01, 6)], SHADE)
    relief.creased(p, [[(0.30, 0.98), (0.285, 0.75), (0.26, 0.52)], [(0.71, 0.98), (0.725, 0.78), (0.75, 0.56)], [(0.10, 0.96), (0.11, 0.7), (0.13, 0.5)], [(0.895, 0.96), (0.885, 0.7), (0.86, 0.52)]], 9, 1.1, 0.66)
    s.wrap(WAIST + 0.004, 1.408, lambda a, t: 0.016 + 0.016 * np.exp(-(((t - 0.82) / 0.10) ** 2)), p, rows=18, cols=53)
    c = s.patch(300, 80, LINEN)
    c.rect(0, 0, 1, 0.24, LINEN_DARK)
    s.collar(c, 1.386, 1.424, 0.072, 0.062, gap=0, thick=0.006)

    t, a = np.linspace(0, 1, 20), np.linspace(-180, 180, 121)
    aa, tt = np.meshgrid(a, t)
    q = skirt_at(aa, tt)
    q[:, -1] = q[:, 0]
    k = s.patch(1400, 640, LINEN)
    weave(k, 5, 0.020)
    shade, ink = [], []
    for i, (c_, deep) in enumerate(FOLDS):
        u0, u1 = (c_ + 180) / 360, (c_ + 5 * (-1) ** i + 180) / 360
        shade.append(wedge(u0, 0.05, u1 + 0.004, 1.0, 2.2 * deep))
        ink.append([(u0, 0.06), ((u0 + u1) / 2, 0.5), (u1, 0.97)])
    tone(k, [*shade, under(0.09, 0.01, 4)], SHADE)
    relief.creased(k, ink, 10, 1.1, 0.66)
    k.rect(0, 0.945, 1, 1, LINEN_DARK)
    s.part.sheet(q, 0.007, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lined(s, LINEN_DARK, LINEN, (WAIST - 0.505) / (WAIST - HEM)), closed=True)


def apron(s):
    edge = "#cdb978"
    a, t = np.meshgrid(np.linspace(-50, 50, 31), np.linspace(0, 0.80, 16))
    # Its lower corners are round.
    t = t * (1 - 0.13 * np.clip((np.abs(a) / 50 - 0.6) / 0.4, 0, 1) ** 2.2)
    q = skirt_at(a, t, 0.011 + 0.004 * t)
    p = s.patch(620, 640, STRAW)
    weave(p, 15, 0.024)
    tone(p, [wedge(0.29, 0.05, 0.27, 1.0, 0.07), wedge(0.74, 0.05, 0.77, 1.0, 0.08), under(0.06, 0.01, 3)], WARM)
    relief.creased(p, [[(0.30, 0.05), (0.285, 0.5), (0.27, 0.92)], [(0.74, 0.05), (0.755, 0.5), (0.77, 0.92)]], 9, 1.1, 0.66)
    p.line([(0.035, 0.0), (0.035, 0.90), (0.10, 0.955), (0.5, 0.965), (0.90, 0.955), (0.965, 0.90), (0.965, 0.0)], 0.012, edge)
    # What does not wash out: broth, herbs, and once blood.
    for u, v, r, seed, tint in ((0.50, 0.30, 0.055, 1, (0.80, 0.74, 0.62)), (0.57, 0.37, 0.022, 2, (0.80, 0.74, 0.62)), (0.83, 0.66, 0.050, 3, (0.80, 0.86, 0.66)), (0.40, 0.76, 0.040, 4, (0.84, 0.72, 0.68)), (0.45, 0.82, 0.014, 5, (0.84, 0.72, 0.68))):
        b_ = np.linspace(0, math.tau, 25)[:-1]
        k = r * (1 + 0.16 * np.sin(b_ * 3 + seed) + 0.10 * np.sin(b_ * 5 + 2 * seed))
        blot = lambda f: [*zip(u + f * k * np.cos(b_), v + f * k * np.sin(b_) * 0.9)]
        tone(p, [blot(1.0)], tint)
        tone(p, [blot(0.80)], tuple(1 + (1 - c) * 0.35 for c in tint))  # darkest at its edge, as a stain dries
    relief.mended(p, [(0.60, 0.50), (0.715, 0.485), (0.725, 0.61), (0.61, 0.63)], "#a3967f", STRAW_DARK, 0.75)
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(STRAW_DARK))
    # One pocket, at her right, its mouth pulled down by what she keeps in it: a roll of bandage.
    aa, vv = np.meshgrid(np.linspace(-37, -13, 11), np.linspace(0, 1, 9))
    k = (aa + 25) / 12
    low = 0.195 + 0.012 * (1 - k**2) + (0.190 - 0.020 * np.clip((np.abs(k) - 0.55) / 0.45, 0, 1) ** 2) * vv
    full = np.sin(np.clip(vv * 1.1, 0, 1) * math.pi) ** 0.6 * (1 - k**4)
    q = skirt_at(aa, low, 0.0165 + 0.004 * low + 0.013 * full + 0.004 * (1 - vv) * (1 - k**2))
    pk = s.patch(260, 260, STRAW)
    weave(pk, 17, 0.024)
    tone(pk, [wedge(0.30, 0.22, 0.42, 0.95, 0.12), wedge(0.74, 0.2, 0.62, 0.8, 0.10)], WARM)
    relief.creased(pk, [[(0.30, 0.2), (0.33, 0.5), (0.42, 0.85)], [(0.74, 0.18), (0.72, 0.4), (0.63, 0.72)]], 7, 1.1, 0.66)
    pk.rect(0, 0, 1, 0.13, edge)
    stitches(pk, [(0.03, 0.165), (0.97, 0.165)], STRAW_DARK, 0.012, 18)
    stitches(pk, [(0.045, 0.16), (0.045, 0.86), (0.16, 0.95), (0.84, 0.95), (0.955, 0.86), (0.955, 0.16)], STRAW_DARK, 0.012, 44)
    s.part.sheet(q, 0.004, pk, s.low, away=np.stack([vv[:, 0] * 0, q[..., 1].mean(1), vv[:, 0] * 0], 1), lining_patch=s.plain(STRAW_DARK))
    roll = s.patch(120, 80, "#d2c7ac")
    stitches(roll, [(0.0, 0.5), (1.0, 0.5)], "#a3967f", 0.03, 8)
    c = [skirt_at(np.array(a_), np.array(0.196), 0.0270) for a_ in (-32, -26, -21)]
    s.part.tube([c[0] + [0, -0.010, 0], c[1] + [0, -0.005, 0], c[2] + [0, -0.001, 0]], 0.0145, roll, s.low, sides=9)
    # The bib, narrower at the top, and its one sun.
    rows, cols = 15, 27
    tt, uu = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, cols), indexing="ij")
    wide = 58 - 16 * smooth(0.0, 0.8, 1 - tt)
    y = 1.345 - (1.345 - WAIST) * tt + 0.012 * uu**2 * (1 - tt)
    from body import torso

    q = torso(uu * wide * D, y, 0.030 + 0.014 * np.exp(-(((tt - 0.80) / 0.13) ** 2)))
    b = s.patch(520, 520, STRAW)
    weave(b, 16, 0.024)
    tone(b, [wedge(0.20, 1.0, 0.15, 0.45, 0.10), wedge(0.80, 1.0, 0.85, 0.48, 0.10), under(0.93, 0.01, 4)], WARM)
    relief.creased(b, [[(0.20, 0.98), (0.18, 0.75), (0.15, 0.58)], [(0.80, 0.98), (0.82, 0.78), (0.85, 0.60)]], 9, 1.1, 0.66)
    b.rect(0, 0, 1, 0.045, edge)
    relief.sewn(b, lambda q: sun(q, 0.5, 0.42, 0.200, 1.34, SUN, turn=-math.pi / 2, rays=12), 1.6, 0.4)
    s.part.sheet(q, 0.006, b, trunk, away=np.stack([y[:, 0] * 0, y.mean(1), y[:, 0] * 0], 1), lining_patch=s.plain(STRAW_DARK))
    # Straps from the bib over the shoulders, crossed behind; the bands meet there in a bow.
    st = s.plain(STRAW)
    s.strap([(-34, 1.330), (-48, 1.385), (-90, 1.408), (-135, 1.375), (-170, 1.280), (-205, 1.170), (-225, 1.075)], 0.036, 0.005, 0.026, st, n=34)
    s.strap([(34, 1.330), (48, 1.385), (90, 1.408), (135, 1.375), (170, 1.280), (205, 1.170), (225, 1.075)], 0.036, 0.005, 0.030, st, n=34)
    s.belt(WAIST + 0.004, 0.044, 0.006, 0.030, st)
    at, f = on_torso(math.pi, WAIST + 0.006, 0.040)
    bow = s.patch(200, 160, STRAW)
    tone(bow, [wedge(0.2, 0.0, 0.25, 1.0, 0.2)], WARM)
    s.part.blob(at + f[2] * 0.012, (0.018, 0.021, 0.014), st, trunk, axes=f, square=(0.8, 0.8), n=7)
    for m in (-1, 1):
        loop = spline([at + f[2] * 0.010, at + f[0] * 0.045 * m + f[1] * 0.024 + f[2] * 0.026, at + f[0] * 0.086 * m + f[1] * 0.006 + f[2] * 0.024, at + f[0] * 0.048 * m - f[1] * 0.018 + f[2] * 0.020, at + f[2] * 0.012], 15)
        s.part.tube(loop, 0.0165, bow, trunk, sides=7, flat=0.32, up=f[1])
        t = np.linspace(0, 1, 11)
        line = np.stack([at[0] + m * (0.010 + 0.060 * t), at[1] - 0.012 - (0.27 + 0.05 * (m > 0)) * t, at[2] - 0.016 - 0.088 * t**0.9], 1)
        w = np.interp(t, [0, 0.15, 1], [0.012, 0.021, 0.026])
        g = np.stack([line + np.array([1, 0, 0]) * (w * u)[:, None] + np.array([0, 0, -1]) * 0.006 * (1 - u * u) for u in np.linspace(-1, 1, 5)], 1)
        near = s.chains(f"tie{max(m, 0)}", [[line[k] for k in (0, 3, 6, 10)]], lambda v, line=line: (v[:, 0] * 0, np.clip((line[0, 1] - v[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), stiff=2.4, gravity=0.6, drag=0.45, radius=0.03)
        s.part.sheet(g, 0.005, bow, near, away=(0, 0.9, 0), lining_patch=s.plain(STRAW_DARK))


def satchel(s):
    """A belt that slants over the hip, and one bag on it with what a healer needs."""
    # The apron is tied on over it: before, it lies close to the dress.
    round_ = np.linspace(-math.pi, math.pi, 49)[:-1]
    spots = [on_torso(b, WAIST - 0.034 + 0.022 * math.sin(b), 0.046 - 0.034 * float(smooth(54, 44, abs(b) / D))) for b in round_]
    s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.028, 0.006, s.plain(HIDE), trunk, loop=True)
    brass = s.plain(BRASS, "metal")
    at, f = on_torso(-64 * D, WAIST - 0.034 + 0.022 * math.sin(-64 * D), 0.057)
    s.buckle(at, f, 0.019, 0.020, brass, trunk, 0.0040)
    near = lambda v: {"hips": np.full(len(v), 0.85), "leftUpperLeg": np.full(len(v), 0.15)}
    at, f = on_torso(66 * D, WAIST - 0.080, 0.076)
    hide = s.patch(200, 200, HIDE)
    weave(hide, 41, 0.04)
    s.part.blob(at, (0.050, 0.052, 0.022), hide, near, axes=f, square=(0.35, 0.30), n=8)
    flap = s.patch(200, 160, "#57392a")
    stitches(flap, [(0.08, 0.2), (0.12, 0.8), (0.5, 0.9), (0.88, 0.8), (0.92, 0.2)], "#a87b4f", 0.012, 14)
    s.part.blob(at + f[1] * 0.022 + f[2] * 0.004, (0.053, 0.034, 0.023), flap, near, axes=f, square=(0.40, 0.35), n=8)
    s.knob(at + f[1] * 0.000 + f[2] * 0.026, f, 0.0085, brass, near)
    for m in (-1, 1):
        s.part.tube([at + f[0] * 0.030 * m + f[1] * 0.045 + f[2] * j for j in (-0.010, 0.0)] + [at + f[0] * 0.030 * m + f[1] * 0.074 - f[2] * 0.012], 0.007, s.plain(LEATHER_DARK), near, sides=5)


def arms(s):
    """Rolled up over the elbow; leather laced round strong forearms."""
    m = s.part.mark()
    skin = s.patch(260, 260, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.34, 0.626, 15), 0.002, skin, cap=False)
    p = s.patch(460, 460, LINEN)
    weave(p, 24, 0.020)
    tone(p, [wedge(0.32, 0.95, 0.24, 0.35, 0.13), wedge(0.68, 0.95, 0.75, 0.4, 0.13), [(0.2, 0.66), (0.5, 0.72), (0.8, 0.65), (0.5, 0.80)]], SHADE)
    relief.creased(p, [[(0.31, 0.95), (0.28, 0.72), (0.24, 0.50)], [(0.69, 0.95), (0.72, 0.74), (0.75, 0.52)], [(0.51, 0.97), (0.515, 0.82), (0.50, 0.70)]], 9, 1.1, 0.66)
    x = np.linspace(0.148, 0.372, 14)
    sleeve(s.part, x, np.interp(x, [0.148, 0.22, 0.30, 0.350, 0.372], [0.020, 0.026, 0.030, 0.026, 0.012]), p, push=lambda a, xx: 0.004 * np.cos(6 * a + 0.6) * smooth(0.27, 0.34, xx))
    c = s.patch(360, 120, "#a89c88")
    weave(c, 26, 0.02)
    tone(c, [[(0, 0.55), (1, 0.62), (1, 0.75), (0, 0.70)]], SHADE)
    relief.creased(c, [[(0, 0.35), (0.4, 0.42), (0.7, 0.33), (1, 0.35)], [(0, 0.68), (0.5, 0.74), (1, 0.68)]], 8, 1.1, 0.66)
    sleeve(s.part, np.array([0.358, 0.352, 0.360, 0.380, 0.398, 0.406, 0.400, 0.39]), [0.010, 0.022, 0.029, 0.031, 0.029, 0.021, 0.012, 0.002], c, push=lambda a, xx: 0.002 * np.cos(3 * a), cap=False)
    g = s.patch(300, 260, HIDE)
    weave(g, 32, 0.04)
    g.rect(0, 0, 1, 0.07, LEATHER_DARK).rect(0, 0.93, 1, 1, LEATHER_DARK)
    for k in range(5):
        v = 0.14 + 0.15 * k
        g.line([(0.42, v), (0.58, v + 0.12)], 0.022, "#b9a67f").line([(0.58, v), (0.42, v + 0.12)], 0.022, "#b9a67f")
    sleeve(s.part, np.array([0.484, 0.486, 0.52, 0.56, 0.596, 0.598]), [0.001, 0.009, 0.009, 0.0085, 0.0085, 0.001], g, cap=False)
    s.part.mirror(m)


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
    a, t = np.meshgrid(np.linspace(-180, 180, 121), np.linspace(0, 1, 31))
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
    s.low = s.drops(WAIST, 0.090, (0.505, 0.19), (0.505, -0.20), HEM, 80, shins=(60, 62), soft=0.11)
    # Grey stockings, one slipping, in wooden-soled shoes: the kitchen floor is always wet.
    legs(s, HOSE, puff=0.003, low=0.40, rows=8)
    for right in (False, True):
        m = s.part.mark()
        legwear.stocking(s, right, "#6f6a72", top=0.45, slip=legwear.heaped(0.165, 1 + 2 * right, 0.030, 1.1, 0.013)[right])
        legwear.only(s, m, right)
    legwear.each(s, legwear.footwear, BOOT, 0.150, off=0.011, sole="#a07c52", heel=0.032, strap="#6d5140", clasp=s.plain("#8d99a3", "metal"), counter="#46301f")
    dress(s)
    apron(s)
    satchel(s)
    arms(s)
    guige(s, "#6d5140", "#46301f", s.plain("#8d99a3", "metal"), "#b9a37e")
    scarf(s)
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
