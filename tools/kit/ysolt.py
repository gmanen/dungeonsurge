"""Dame Ysolt, knight with the hammer: she has never waited for a gate to be opened.

A quilted coat in stone grey, its lozenges as large as a hand, over mail; one copper plate on the arm that swings, on a
strap over her breast that also carries the hammer behind her. Wine brown hair, heavy and wavy,
brought over her left shoulder and held on the breast by a band of copper.
"""

import math

import numpy as np

import hale
import legwear
import planes
import relief
from body import CHIN, boot_point, leg, leg_point, leg_x, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under
from herohair import Wig
from mesh import METALS, TAU, curve, smooth, spline, unit
from outfits import D, Suit, boots, gloves, legs, weave
from planes import U

STONE, STONE_DARK, SEAM = "#918b82", "#68625c", "#5f5952"
COPPER, COPPER_LOW, COPPER_PALE = "#8d5b44", "#7c4e3a", "#b08468"
METALS.update((COPPER, COPPER_LOW, COPPER_PALE))
HIDE, HIDE_DARK, TROUSERS, BOOT, CUFF = "#57402f", "#3b2a21", "#413129", "#2c2728", "#383133"
THREAD = "#8f7a5c"
HEM, MAIL = "#5a544f", "#7d8186"
METALS.add(MAIL)
SHADE, INK = (0.76, 0.73, 0.78), (0.50, 0.46, 0.50)
BELT = 1.045
LEG, UP = 1.030, 0.95 * 0.030


# How far her coat stands off her: her hair lies on it, not in it (`COLLIDERS` in pack.py).
PADDING = [
    *(("chest", (0.08 * m, 0.20, 0.035), (0.07 * m, 0.02, 0.045), 0.095) for m in (1, -1)),
    *(("chest", (0.06 * m, 0.20, -0.060), (0.055 * m, 0.0, -0.045), 0.084) for m in (1, -1)),
    *(("chest", (0.120 * m, 0.19, 0.022), (0.110 * m, 0.04, 0.022), 0.088) for m in (1, -1)),
    ("chest", (0.125, 0.195, -0.012), (-0.125, 0.195, -0.012), 0.086),
    ("leftUpperArm", (0.01, 0, 0), (0.20, 0, 0), 0.080),
    ("rightUpperArm", (-0.01, 0, 0), (-0.20, 0, 0), 0.080),
]


# --- her build: tall and strong -------------------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.10, 1.30, y)[..., None]
    return (np.array([1.07, 1, 1.08]) + chest * np.array([1, 0, 0.3])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.174, 0.166, 0.150, 0.130, 0.112, 0.104, 0.066, 0.034, 0.026])
EAR = np.array([0.0785, CHIN + 0.0880, -0.0095])
JAW = planes.under_chin(planes.stately, 0.0009, ends=(70, 20), runs_out=20, high=0.0232)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.stately, _wide, LEG, UP, hairline, breast=1.33)


# --- the coat -------------------------------------------------------------------------------------------------------------


def cloth(s, w, h, seed, across, down):
    p = s.patch(w, h, STONE)
    weave(p, seed, 0.012)
    return relief.quilted(p, across, down, 0.66)


# Where the strap lies on the coat, before and behind: the padding is pressed flat there.
STRAPS = (((-52, 1.378), (-32, 1.290), (0, 1.190), (32, 1.100), (48, 1.055)), ((-128, 1.378), (-150, 1.290), (-184, 1.190), (-222, 1.100), (-238, 1.055)))


def pressed(a, y):
    """0 under the strap and the belt, 1 away from them. `a` in degrees."""
    gap = np.full(np.broadcast(a, y).shape, 9.0)
    for way in STRAPS:
        for at, h in spline(np.array(way, float) * [1, 100], 40) / [1, 100]:
            turned = (a - at + 180) % 360 - 180
            gap = np.minimum(gap, np.hypot(turned * D * 0.15, y - h))
    return smooth(0.018, 0.050, gap) * smooth(BELT + 0.028, BELT + 0.065, y)


def shirt(s):
    """Mail to the wrist, under the coat: only the lower arms show."""
    m = s.part.mark()
    p = relief.mail(s.patch(620, 660, MAIL), 22, 28, 0.42)
    x = np.linspace(0.300, 0.500, 20)
    off = np.interp(x, [0.30, 0.36, 0.46, 0.50], [0.013, 0.014, 0.017, 0.012])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0024 * np.sin(xx * 80 + 2 * np.cos(a)) * smooth(0.28, 0.34, xx), cap=False)
    s.part.mirror(m)


def coat(s):
    p = cloth(s, 1200, 465, 7, 10, 3.875)
    hi = lambda a: 1.404 - 0.006 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    lo = BELT - 0.02

    def off(a, t):
        y = hi(a) + (lo - hi(a)) * t
        full = 0.0150 * relief.puff((a + 180) / 360, t, 10, 3.875) * pressed(a, y) * smooth(0, 0.08, t)
        # The two fronts meet in a cleft.
        full = full * (0.25 + 0.75 * smooth(0, 7, np.abs(a)))
        return 0.0175 + full + 0.013 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.38) / 0.27) ** 2)) + 0.004 * smooth(0.8, 1, t)

    s.wrap(lo, hi, off, p, rows=32, cols=81)
    relief.cushions(s.part.chunks[-1], 10, 3.875, loop=True)
    # One front lies over the other, bound with a cord, and closes with copper studs.
    y = np.linspace(1.392, BELT + 0.02, 24)
    s.part.tube([on_torso(2.2 * D, h, 0.0215 + 0.013 * np.exp(-((((1.404 - h) / 0.379 - 0.38) / 0.27) ** 2)))[0] for h in y], 0.0062, s.plain(HEM), trunk, sides=7)
    for h in (1.375, 1.318, 1.150, 1.093):
        at, f = on_torso(-3.0 * D, h, 0.0235 + 0.013 * np.exp(-((((1.404 - h) / 0.379 - 0.38) / 0.27) ** 2)))
        s.knob(at, f, 0.0095, s.plain(COPPER_PALE, "metal"), trunk)
    # The collar: stuffed in upright rolls, a cord along its top.
    c = s.patch(620, 130, STONE)
    weave(c, 8, 0.012)
    c.emboss(lambda u, v: 2.6 * np.abs(np.sin(np.pi * 16 * u)) ** 0.6 - 1.3)
    c.shade(lambda u, v: 1 - 0.34 * smooth(0.10, 0.03, np.abs(16 * u - np.round(16 * u))))
    s.collar(c, 1.378, 1.446, 0.092, 0.082, gap=20, thick=0.013, flare=0.010, lining=s.plain(STONE_DARK))
    # Sleeves to the elbow, wide; the mail comes out of them.
    m = s.part.mark()
    p = cloth(s, 520, 455, 9, 4, 3.5)
    x = np.linspace(0.148, 0.372, 29)
    base = np.interp(x, [0.148, 0.24, 0.33, 0.372], [0.015, 0.024, 0.030, 0.036])
    hang_ = lambda a, xx: 0.004 * np.cos(3 * a + 0.6) * smooth(0.26, 0.37, xx)
    full = lambda a, xx: hang_(a, xx) + 0.0150 * relief.puff((a / np.pi + 1) / 2, (xx - 0.148) / 0.224, 4, 3.5)
    sleeve(s.part, x, base, p, cols=33, push=full, drop=0.012 * smooth(0.26, 0.372, x))
    relief.cushions(s.part.chunks[-1], 4, 3.5, loop=True)
    xi = np.array([0.372, 0.350, 0.320])
    end = sleeve(s.part, xi, [0.036, 0.028, 0.008], s.plain(STONE_DARK), cols=33, push=hang_, drop=0.012 * smooth(0.26, 0.372, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.rim(end[0], 0.0075, s.plain(HEM), c[4])
    s.part.mirror(m)


def flap(s, lo, hi, seed, folds):
    a, t = np.linspace(lo, hi, 51), np.linspace(0, 1, 31)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = 0.375 * tt
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.168, 0.174, 0.176])(d) + 0.024 + 0.130 * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + 0.024 + 0.140 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + 0.024 + 0.170 * d
    lift = 0.017 * relief.puff((k + 1) / 2, tt, 5, 3) * smooth(0.04, 0.16, tt)
    for f in folds:
        lift = lift - 0.012 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.12) ** 2))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    p = cloth(s, 800, 480, seed, 5, 3)
    tone(p, [under(0.11, 0.012, 4)], SHADE)
    g = np.stack([x, BELT + 0.004 - d, z], -1)
    if seed == 11:  # torn once on a gate, and mended with what there was
        relief.mended(p, [(0.07, 0.56), (0.235, 0.53), (0.25, 0.79), (0.085, 0.82)], HIDE, THREAD)
    s.part.sheet(g, 0.017, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(STONE_DARK))
    relief.cushions(s.part.chunks[-3], 5, 3)
    # Bound in a darker cord down both edges and along the hem.
    edge = np.vstack([g[:, 0], g[-1, 1:-1], g[::-1, -1]])
    s.part.tube(edge - unit(edge * [1, 0, 1]) * 0.004, 0.0085, s.plain(HEM), s.low, sides=7)


# --- copper and leather ---------------------------------------------------------------------------------------------------


def beaten(p):
    """Copper, hammered by hand: dents, and a line cut along the edge."""
    p.poly([(0, 0), (1, 0), (1, 0.03), (0, 0.03)], COPPER_LOW)
    rng = np.random.default_rng(p.w)
    at = [(rng.uniform(0.08, 0.92), rng.uniform(0.10, 0.84), rng.uniform(0.022, 0.034)) for _ in range(13)]
    relief.dents(p, at, 1.5)
    tall = 0.045 * p.w / p.h
    p.rect(0, 1 - tall * 0.9, 1, 1, COPPER_LOW)
    line = lambda u, v: np.minimum(np.minimum(np.abs(u - 0.045), np.abs(u - 0.955)), np.abs(v - 1 + tall * 1.6) * p.h / p.w)
    p.emboss(lambda u, v: -1.6 * np.exp(-((line(u, v) / 0.007) ** 2)))
    return p.shade(lambda u, v: 1 - 0.45 * smooth(0.008, 0.003, line(u, v)))


def shoulder(s):
    m = s.part.mark()
    under = beaten(s.patch(600, 240, COPPER))
    relief.studs(under, [(u, 0.70) for u in (0.12, 0.25, 0.38, 0.62, 0.75, 0.88)], 0.013, 2.4, COPPER_PALE)
    hale.plate(s, under, 0.122, 66, 108, 64, flare=0.14, seed=3.0, follow=55, edge=COPPER_PALE)
    p = beaten(s.patch(900, 560, COPPER))
    # A ridge hammered up on each side of its crease, and one line cut along the edge.
    relief.fluted(p, [[(0.39, 0.80), (0.42, 0.28)], [(0.61, 0.80), (0.58, 0.28)]], 0.022, 3.0)
    relief.engraved(p, [[(0.075, 0.79), (0.925, 0.79)]], 6 / p.w, 1.5, 0.6)
    points, centre = hale.plate(s, p, 0.146, -26, 72, 70, point=9, seed=5.0, off=(0.0, -0.014, 0.0), edge=COPPER_PALE)
    hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    hale.only(s, m, right=True)


def strap(s):
    """Over the right shoulder, where both ends meet under the plate, across the breast to the left hip and up again behind; there a loop, and on it the hammer's head."""
    p = s.patch(700, 58, HIDE)
    relief.tooled(p.rect(0, 0, 1, 0.14, HIDE_DARK).rect(0, 0.86, 1, 1, HIDE_DARK), THREAD, 0.14, 44)
    relief.studs(p, [(u, 0.5) for u in (0.10, 0.17, 0.24, 0.66, 0.74, 0.82, 0.90)], 0.0095, 2.4, COPPER_PALE)
    s.strap([(-94, 1.394), (-74, 1.391), (-52, 1.374), (-32, 1.290), (0, 1.190), (32, 1.100), (48, 1.055)], 0.042, 0.007, 0.043, p, n=30, whole=True)
    s.strap([(-86, 1.394), (-106, 1.391), (-128, 1.374), (-150, 1.290), (-184, 1.190), (-222, 1.100), (-238, 1.055)], 0.042, 0.007, 0.031, p, n=30, whole=True)
    at, f = on_torso(-12 * D, 1.226, 0.053)
    along = unit(on_torso(-2 * D, 1.196)[0] - on_torso(-22 * D, 1.258)[0])
    s.buckle(at, (unit(np.cross(along, f[2])), along, f[2]), 0.027, 0.021, s.plain(COPPER_PALE, "metal"), trunk, 0.0042)
    loop(s, (-0.046, 1.214, -0.228), 0.6, 0.038, (-0.056, 1.214, -0.110))


def loop(s, c, tilt, r, foot, hide=HIDE, dark=HIDE_DARK):
    """A leather loop that stands off the back on a riveted patch; what hangs there goes through it (scene/figure.ts)."""
    c = np.array(c, float)
    along, across, out = np.array([-math.sin(tilt), math.cos(tilt), 0]), np.array([math.cos(tilt), math.sin(tilt), 0]), np.array([0, 0, -1.0])
    hold = lambda v: {"chest": np.ones(len(v))}
    b = np.linspace(0, TAU, 21)
    rows = np.linspace(-0.034, 0.034, 4)
    q = np.array([[c + along * d + (across * math.cos(x) + out * math.sin(x)) * r for x in b] for d in rows])
    k = s.patch(200, 90, hide)
    k.rect(0, 0, 1, 0.16, dark).rect(0, 0.84, 1, 1, dark)
    s.part.sheet(q, 0.007, k, hold, away=c + along * rows[:, None], lining_patch=s.plain(dark), closed=True)
    foot, g = on_torso(math.atan2(foot[0], foot[2]), foot[1], 0.036)
    s.part.blob(foot, (0.040, 0.046, 0.007), s.plain(hide), hold, axes=g, square=(0.35, 0.35), n=7)
    s.part.tube([foot, c - out * (r - 0.004)], 0.026, s.plain(dark), hold, sides=6, up=along, flat=0.45)
    for dx, dy in ((-0.026, 0.030), (0.026, 0.030), (-0.026, -0.030), (0.026, -0.030)):
        s.knob(foot + g[0] * dx + g[1] * dy + g[2] * 0.006, g, 0.0065, s.plain(COPPER_PALE, "metal"), hold)


def belt(s):
    b = s.patch(1200, 72, HIDE)
    relief.tooled(b.rect(0, 0, 1, 0.10, HIDE_DARK).rect(0, 0.90, 1, 1, HIDE_DARK), None, 0.12)
    # Cut into it all round: lozenges in a row, a nail in every other one.
    ends = np.linspace(0, 1, 33)
    for i, (a, c) in enumerate(zip(ends[:-1], ends[1:])):
        if 14 <= i <= 19:  # the holes and the buckle
            continue
        relief.engraved(b, [[(a, 0.5), ((a + c) / 2, 0.27), (c, 0.5), ((a + c) / 2, 0.73), (a, 0.5)]], 3.5 / b.w, 1.3, 0.62)
    relief.studs(b, [((ends[i] + ends[i + 1]) / 2, 0.5) for i in range(32) if i % 2 and not 14 <= i <= 19], 0.0065, 2.2, COPPER_PALE)
    for u in (0.55, 0.57, 0.59):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT, 0.064, 0.010, 0.042, b, whole=True)
    iron = s.plain(COPPER_PALE, "metal")
    at, f = on_torso(0, BELT, 0.054)
    s.buckle(at, f, 0.034, 0.036, iron, trunk, 0.0056)
    s.part.tube([at - f[0] * 0.034 + f[2] * 0.004, at + f[2] * 0.006, at + f[0] * 0.032 + f[2] * 0.004], 0.0040, iron, trunk, sides=6, up=f[1])
    # Its end is long: it goes over the belt and hangs down, shod with copper.
    end = s.patch(90, 330, HIDE)
    relief.engraved(end, [[(0.16, 0.0), (0.16, 0.95)], [(0.84, 0.0), (0.84, 0.95)]], 0.05, 1.3, 0.6)
    end.rect(0, 0.82, 1, 1, COPPER_PALE)
    relief.studs(end, [(0.5, v) for v in (0.18, 0.34, 0.50, 0.66)], 0.07, 2.0, HIDE_DARK)
    s.belt_end(end, s.plain(HIDE_DARK), BELT)
    # A pouch for a whetstone and a wedge, on her left.
    s.pouch(74, BELT - 0.052, 0.052, (0.040, 0.046, 0.022), s.plain(HIDE), s.plain(COPPER_PALE, "metal"), 0.06)


def feet(s):
    legwear.each(s, legwear.footwear, BOOT, 0.345, off=0.011, sole="#1d191a", heel=0.030, garters=(0.180, 0.245), strap=CUFF, clasp=s.plain(COPPER_PALE, "metal"), counter=CUFF, cuff=(CUFF, 0.060), thread="#8d7460")
    m = s.part.mark()
    a, y = np.linspace(-62, 62, 21), np.array([0.010, 0.026, 0.042, 0.056, 0.068, 0.076])
    aa, yy = np.meshgrid(a, y)
    c = s.patch(240, 120, COPPER)
    c.rect(0, 0.80, 1, 1, COPPER_PALE)
    q = legwear.on_foot(aa * D, yy, 0.0130 + 0.0035 * np.exp(-((aa / 30) ** 2)), 0.030)
    s.part.sheet(q[::-1], 0.004, c, leg, away=np.array([leg_x(np.array(0.04)), 0.02, 0.05]), lining_patch=s.plain(COPPER_LOW))
    s.part.mirror(m)


def knees(s):
    """Boiled leather over the knees, a crease down the middle, tied behind; whoever swings a hammer kneels on stone."""
    m = s.part.mark()
    a, t = np.meshgrid(np.linspace(-66, 66, 11), np.linspace(-1, 1, 9))
    y = 0.500 - 0.068 * t * (1 - 0.30 * (np.abs(a) / 66) ** 2)
    p = s.patch(300, 260, HIDE)
    relief.plated(p, 0.07, seed=5, dent=2, foot=False)
    relief.fluted(p, [[(0.5, 0.10), (0.5, 0.90)]], 0.05, 2.4)
    relief.studs(p, [(0.10, 0.5), (0.90, 0.5)], 0.032, 2.2, COPPER_PALE)
    g = leg_point(a * D, y, 0.028 + 0.014 * np.exp(-((a / 16) ** 2)) * (1 - 0.5 * t**2))
    s.part.sheet(g, 0.006, p, leg, away=np.stack([leg_x(y[:, 0]), y[:, 0], y[:, 0] * 0 - 0.02], 1), lining_patch=s.plain(HIDE_DARK))
    s.leg_belt(0.500, 0.020, 0.004, 0.0175, s.plain(HIDE_DARK))
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:ysolt")
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74)
    legwear.tucked(s, TROUSERS, 0.350, loose=0.6)
    feet(s)
    knees(s)
    shirt(s)
    coat(s)
    flap(s, 6, 177, 11, (-0.40, 0.15, 0.60))
    flap(s, 183, 354, 12, (-0.60, -0.15, 0.40))
    belt(s)
    gloves(s, HIDE, cuff=HIDE, long=0.105, wide=0.020)
    strap(s)
    shoulder(s)
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.235))  # the hammer hangs clear of the quilting
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


KNOT = (150, 6.0)  # where it all comes together, low behind her left ear
# The hairline, from the nape over the ear to the brow, and back along the parting, which is on her right.
START = [(172, 2.6), (146, 3.8), (122, 8.0), (108, 17.0), (98, 24.0), (82, 25.0), (70, 25.4), (60, 27.6), (40, 29.6), (20, 31.0), (2, 32.0), (-11, 34.2), (-17, 38.6), (-30, 41.5), (-168, 41.2), (-172, 36.0)]
RIGHT = [*((-a, y) for a, y in START[:10]), (-17, 32.0), (-15, 34.2), (-17, 38.6), (-30, 41.5), (168, 41.2), (172, 36.0)]
PAST = [(150, 3.6), (149, 5.0), (145, 8.0), (139, 12.0), (133, 16.0), (128, 18.0), (124, 20.0), (120, 23.0), (112, 28.0), (104, 31.0), (101, 32.4), (100, 33.0), (110, 34.0), (136, 33.4), (168, 30.0), (-174, 25.0)]
PAST_RIGHT = [(-178, 3.4), (-164, 4.6), (-150, 7.0), (-140, 12.0), (-134, 16.0), (-128, 18.0), (-124, 20.0), (-120, 23.0), (-112, 28.0), (-104, 31.0), (-101, 32.4), (-100, 33.0), (-110, 34.0), (-136, 33.4), (-168, 30.0), (174, 25.0)]


def hair():
    """Heavy and wavy, from a parting on her right: all of it brought round to her left, over the shoulder, and held on the breast by a band of
    copper, so that it keeps clear of the hammer."""
    h = Wig("ysolt", 9, [33.0, 31.5, 28, 23.5, 21, 14, 6.5, 4.6], base=200, ground=182, head=planes.stately())
    far = h.gathered(RIGHT, PAST_RIGHT, KNOT, (0, 0.10, 0.27, 0.36, 0.56, 0.66, 0.79, 1.0), swell=1.6, tight=0.9)
    near = h.gathered(START, PAST, KNOT, (0, 0.11, 0.29, 0.38, 0.57, 0.68, 0.84, 1.0), off=3.4, swell=1.6, tight=0.9)
    tie = h.skin(KNOT[0], KNOT[1], 4.0)[0]
    on = lambda a, y, off: on_torso(a * D, y, off)[0]
    over = np.array([0.070, CHIN + 0.010, -0.088])
    points = np.array([tie - unit(over - tie) * 0.010, tie + unit(over - tie) * 0.012, over, [0.096, CHIN - 0.008, -0.056], [0.112, CHIN - 0.018, -0.016], [0.119, CHIN - 0.042, 0.028], on(41, CHIN - 0.090, 0.064), on(33, CHIN - 0.165, 0.062), on(28, CHIN - 0.245, 0.062), on(26, CHIN - 0.330, 0.066)])
    w = h.chain("tail", points, rest=5, stiff=5.0, gravity=1.6, drag=0.7, radius=0.024)
    line = spline(points, 48)
    # The whole of it lies in long waves, not each hair for itself.
    turn = np.linspace(0, 1, 48)[:, None]
    line = line + unit(np.cross(unit(line * [1, 0, 1]), [0, 1.0, 0])) * 0.011 * np.sin(turn * 17 + 0.4) * smooth(0.40, 0.52, turn) * np.interp(turn, [0, 0.58, 0.66, 0.74, 1], [1, 1, 0.2, 1, 1.3])
    t = unit(np.gradient(line, axis=0))
    # It lies flat on what it lies on: at the nape against the neck, on the shoulder with its broad side up, then against the breast.
    up = smooth(0.03, 0.14, turn) * smooth(0.50, 0.36, turn)
    out = unit(unit(line * [1, 0, 1] - [0, 0, -0.02]) * (1 - 0.75 * up) + np.array([0.25, 1.0, 0]) * up)
    side = unit(np.cross(out, t))
    out = np.cross(t, side)
    s = np.linspace(0, 1, 48)
    HELD = 0.66  # where along it the band sits
    broad = lambda k: np.interp(k, [0, 0.06, 0.16, 0.30, 0.45, HELD - 0.03, HELD + 0.03, 0.78, 0.92, 1], [0.24, 0.30, 0.42, 0.58, 0.72, 0.46, 0.46, 1.10, 1.25, 0.90])
    # Large locks, middling ones that lie on them, loose hairs. Above the band they lie together, below it each goes its own way.
    for across, off, long, wd, skin, wave, phase in (
        (-0.017, 0.000, 0.95, 0.026, 2, 0.004, 0.0), (0.018, 0.002, 1.00, 0.026, 0, 0.004, 0.9), (0.000, -0.008, 0.88, 0.025, 3, 0.004, 0.4),
        (-0.027, 0.006, 0.84, 0.018, 1, 0.006, 0.6), (0.006, 0.010, 0.92, 0.020, 1, 0.006, 1.6), (0.031, 0.005, 0.86, 0.017, 3, 0.006, 2.2),
        (-0.040, 0.006, 0.92, 0.0080, 1, 0.009, 1.2), (0.043, 0.000, 0.94, 0.0080, 0, 0.009, 2.6),
    ):
        n = 44 if wd > 0.01 else 30
        k = np.linspace(0, long, n)
        pick = lambda q: np.stack([np.interp(k, s, q[:, j]) for j in range(3)], 1)
        o = broad(k)[:, None]
        way = pick(line) + pick(side) * (across * o + wave * np.sin(k * 15 + phase)[:, None] * (smooth(0.08, 0.3, k) * np.interp(k, [0, HELD - 0.08, HELD, HELD + 0.08, 1], [1, 1, 0, 1, 1.6]))[:, None]) + pick(out) * off * np.minimum(o, 1)
        h.skins = [h.painted(3.0, 1 if wd > 0.01 else 0, ((0.30, 0.05), None, (0.26, 0.05), None)[skin], 0.8)]
        h.blade(way, wd, raw=True, up=pick(out), weights=w, root=0.30, belly=0.42, thick=0.40, cup=0.2, fine=1.8, n=n, sides=8 if wd > 0.01 else 5)
    # Where it comes from: strands on the head, most of them from the parting, down to that one place. They lie in the very surface they part from, narrow
    # where all of it comes together, and go on in the bundle. (which side, how far along its hairline, from how far down)
    for top, place, begin, across, off, long, wd in (
        (near, 0.30, 0.03, -0.012, 0.010, 0.44, 0.0140), (near, 0.62, 0.02, -0.002, 0.013, 0.50, 0.0165), (near, 0.91, 0.02, 0.008, 0.012, 0.46, 0.0115),
        (far, 0.88, 0.02, 0.013, 0.008, 0.44, 0.0170), (far, 0.76, 0.10, 0.018, 0.005, 0.44, 0.0120), (far, 0.52, 0.02, 0.022, 0.003, 0.42, 0.0150),
    ):
        k = np.linspace(0.07, long, 9)
        pick = lambda q: np.stack([np.interp(k, s, q[:, j]) for j in range(3)], 1)
        o = broad(k)[:, None]
        rows, col = top.shape[0] - 1, round(place * (top.shape[1] - 1))
        at = np.linspace(begin, 0.90, 9)
        lies = np.stack([np.interp(at, np.linspace(0, 1, rows), top[1:, col, j]) for j in range(3)], 1)
        away = unit(lies - [0, CHIN + 0.12, 0])
        lies = lies + away * np.interp(at, [begin, begin + 0.45, 1], [-1.0, 0.45, 0.3])[:, None] * U
        rest = pick(line) + pick(side) * across * o + pick(out) * off * np.minimum(o * 1.3, 1)
        h.skins = [h.painted(2.4, 2, None, 0.75)]
        h.blade(np.vstack([lies, rest]), wd, raw=True, up=spline(np.vstack([away, pick(out)]), 40), weights=w, root=0.35, belly=0.22, tip=0.10, thick=0.42, cup=0.2, fine=2.4, n=46, sides=8)
    # What the hand missed when she gathered it: a few loose hairs at the neck, on both sides.
    for path, wd in (
        ([(-124, 15.0, 2.0), (-116, 9.0, 2.7), (-107, 3.0, 2.5), (-108, -2.5, 3.0)], 0.55),
        ([(-150, 9.0, 1.8), (-141, 5.0, 2.6), (-137, 2.0, 2.4)], 0.40),
        ([(122, 14.0, 3.0), (114, 8.0, 3.3), (106, 2.0, 3.0), (108, -2.5, 3.4)], 0.55),
    ):
        h.put(path, wd, 1, None, 0.6, whorl=False, root=0.5, belly=0.4, tip=0.9, rows=14, cols=5)
    # The band: beaten copper, as broad as two fingers.
    i = int(HELD * 47)
    c, ahead, u1, u2 = line[i] + out[i] * 0.002, t[i], side[i], out[i]
    metal, dark = h.part.atlas.patch(60, 60).fill("#7a4a33"), h.part.atlas.patch(60, 60).fill("#5e3626")
    a = np.linspace(0, TAU, 17)[:-1]
    oval = lambda r, d: c + ahead * d + np.cos(a)[:, None] * u1 * (0.0265 + r) + np.sin(a)[:, None] * u2 * (0.0205 + r)
    for d, r, wide, stuff in ((-0.0085, 0.0012, 0.0036, metal), (0.0085, 0.0012, 0.0036, metal), (-0.003, 0.0, 0.0050, dark), (0.003, 0.0, 0.0050, dark)):
        h.part.tube(oval(r, d), wide, stuff, w, loop=True, up=ahead, sides=6)
    # In front: out of the parting one great wave over her left brow and down past the cheek, a second and a third inside it.
    lie = dict(whorl=False, root=0.62, belly=0.36, tip=1.15)
    for path, wd, lines, light in (
        ([(-3.6, 40.4, 3.2), (2.6, 38.8, 4.2), (10.4, 34.0, 4.5), (15.9, 27.8, 4.8), (17.9, 20.6, 4.6), (18.3, 13.6, 4.4), (17.4, 6.4, 4.2)], 2.8, 2, (0.38, 0.05)),
        ([(-3.5, 39.8, 3.0), (0.4, 37.6, 3.9), (6.4, 32.8, 4.0), (12.2, 28.0, 4.0), (17.0, 23.6, 3.7)], 3.0, 2, (0.42, 0.045)),
        ([(-3.5, 38.8, 2.4), (-2.0, 35.4, 3.5), (2.4, 30.4, 3.5), (8.0, 26.4, 3.4), (13.4, 24.0, 3.1)], 2.3, 1, None),
        ([(-4.4, 40.4, 3.2), (-9.0, 37.4, 4.0), (-13.8, 32.0, 4.6), (-16.4, 25.8, 4.5), (-17.2, 19.2, 4.3), (-17.0, 11.6, 3.9)], 2.6, 2, (0.40, 0.05)),
        ([(-4.3, 39.4, 2.6), (-5.6, 36.2, 3.8), (-9.6, 30.8, 4.3), (-15.2, 25.6, 3.7)], 2.4, 1, None),
    ):
        h.put(path, wd, lines, light, 0.8, front=True, **lie)
    # A few that will not stay in it.
    h.put([(-3.4, 38.8, 3.0), (-2.8, 35.0, 4.2), (0.2, 29.6, 4.1), (3.4, 24.6, 3.0)], 1.05, 1, None, 0.8, front=True, **lie)
    h.put([(-4.4, 38.8, 3.0), (-6.0, 35.0, 4.2), (-8.6, 29.2, 4.2), (-9.4, 24.4, 3.0)], 0.85, 1, None, 0.8, front=True, **lie)
    for m, end in ((-1, 1.0), (1, -1.5)):
        h.put([(m * 60, 33, 1.4), (m * 73, 28, 3.4), (m * 83, 20, 4.2), (m * 84, 10, 4.4), (m * 77, end, 4.0)], 1.8, 2, (0.40, 0.045), 0.7, whorl=False, root=0.6, belly=0.45, tip=1.3, rows=18)
        h.put([(m * 62, 33, 1.8), (m * 79, 26, 3.8), (m * 90, 17, 4.6), (m * 90, 8 + end, 4.2)], 0.9, 1, None, 0.6, whorl=False, root=0.6, belly=0.45, tip=1.2, rows=16)
    return h
