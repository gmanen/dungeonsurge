"""Odo, chaplain: he has time for everybody.

Tall and round, in a dark teal robe to the shins; a bone white hood lies on his shoulders, and from it a stole hangs
before and behind, a copper sun at each end. A rope for a belt, with a bell and a small book; bald, his beard gone grey.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from beards import Beard
from body import CHIN, angles, hand, on_torso, ring, sleeve, trunk
from elin import round_arm, shaded
from drawn import tone, under, wedge
from herohair import Wig
from maren import sun
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHER_DARK, Suit, boots, guige, stitches, weave
from body import boot_point, leg, leg_x

TEAL, TEAL_DARK, BONE, BONE_DARK = "#33524f", "#223a3a", "#b8ac94", "#8f836d"
COPPER, COPPER_DARK, ROPE, HIDE, WRAP, SOLE = "#a85f38", "#7a4128", "#a08a62", "#6a4733", "#a89878", "#3a2820"
SHADE, INK = (0.68, 0.74, 0.80), (0.42, 0.50, 0.54)
BONE_SHADE, BONE_INK = (0.78, 0.72, 0.74), (0.55, 0.46, 0.46)
BELT = 1.040
LEG, UP = 1.0, 0.0


# --- his build: tall and round ---------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.12) ** 2))[..., None]
    return (np.array([1.15, 1, 1.18]) + girth * np.array([0.13, 0, 0.13])) * (1 - k) + k


def hairline(a):
    """He has none: all of the skull shows."""
    return np.full_like(np.asarray(a, float), 1.0)


EAR = np.array([0.0850, CHIN + 0.0870, -0.0100])
JAW = planes.under_chin(planes.benign)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.benign, _wide, LEG, UP, hairline)


def build(p, worn=False):
    """The neck of a heavy man, and a skull that is lower than one with hair on it: bare, all of its height shows."""
    q = _build(p, worn)
    p = np.asarray(p, float)
    high = CHIN + UP + 0.118
    q[..., 1] = np.where(q[..., 1] > high, high + (q[..., 1] - high) * 0.86, q[..., 1])
    if not worn:
        # Closed at the very top, where hair would cover the hole.
        top = p[..., 1] > CHIN + 0.2365
        q[..., 0] = np.where(top, q[..., 0] * 0.05, q[..., 0])
        q[..., 2] = np.where(top, 0.0044 + (q[..., 2] - 0.0044) * 0.05, q[..., 2])
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.22 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.14 * k)
    return q


# --- robe --------------------------------------------------------------------------------------------------------


HEM = 0.250
FOLDS = ((-158, 0.040, 0.02, 1, 9), (-118, 0.022, 0.0, 0.62, -5), (-84, 0.014, 0.04, 1, 8), (-40, 0.018, 0.38, 1, -6), (-6, 0.026, 0.02, 1, 7), (44, 0.020, 0.0, 0.55, 6), (66, 0.034, 0.05, 1, -9), (112, 0.030, 0.30, 1, 7), (146, 0.040, 0.02, 1, -6))


def skirt_at(a, y, out=0.0, folds=FOLDS):
    """The robe below the rope, at the angle `a` (degrees) and the height `y`."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = BELT - y
    t = d / (BELT - HEM)
    half = curve([0, 0.08, 0.16, 0.6], [0.147, 0.168, 0.170, 0.172])(d) + 0.026 + 0.085 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.106, 0.122, 0.128, 0.128])(d) + 0.026 + 0.130 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.096, 0.120, 0.126, 0.126])(d) + 0.026 + 0.190 * d
    lift = out - pleats.dips(a, t, folds)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


# Where the robe is gathered under the rope, at the sides and behind. (angle, share of its length), how deep, how wide.
PULLS = [
    ([(66, 0.46), (56, 0.72), (52, 1.02)], 0.013, 0.016), ([(-66, 0.42), (-58, 0.72), (-52, 1.02)], 0.013, 0.016),
    ([(92, 0.54), (88, 0.76), (92, 1.02)], 0.012, 0.015), ([(-94, 0.50), (-88, 0.76), (-93, 1.02)], 0.012, 0.015),
    ([(122, 0.44), (128, 0.74), (124, 1.02)], 0.013, 0.016), ([(-120, 0.46), (-128, 0.74), (-125, 1.02)], 0.013, 0.016),
    ([(178, 0.56), (174, 0.78), (178, 1.02)], 0.011, 0.014),
]


def robe(s):
    p = s.patch(1100, 420, TEAL)
    weave(p, 7, 0.018)
    ways = [[((c + 180) / 360, v) for c, v in way] for way, _, _ in PULLS]
    tone(p, [shaded(spline(np.array(w), 12), 0.030) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    s.wrap(BELT - 0.02, 1.410, lambda a, t: 0.024 + 0.020 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.68) / 0.30) ** 2)) + 0.010 * np.exp(-(((t - 0.86) / 0.07) ** 2)) - relief.creases(a, t, PULLS, 0.39), p, rows=28, cols=89)
    # The seams on both shoulders' line, sewn with rope yarn, and a pocket he keeps candle ends in.
    for u in (0.27, 0.73):
        relief.creased(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 8, 1.1, 0.66)
        stitches(p, [(u + 0.010, 0.04), (u + 0.014, 0.5), (u + 0.010, 0.97)], ROPE, 0.0030, 26)
    a, t = np.linspace(-180, 180, 121), np.linspace(0, 1, 24)
    aa, tt = np.meshgrid(a, t)
    q = skirt_at(aa, BELT - (BELT - HEM) * tt * pleats.hem(aa, 1.0, 0.022, FOLDS))
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 760, TEAL)
    weave(k, 5, 0.018)
    tone(k, [under(0.07, 0.01, 4)], SHADE)
    pleats.drawn(k, FOLDS, SHADE, 3)
    relief.strapped(k, [(0.905, 1.0)], TEAL_DARK, 1.0)
    stitches(k, [(0.0, 0.925), (0.5, 0.925), (1.0, 0.925)], ROPE, 0.0022, 110)
    # Where he kneels, the cloth went through: one knee is mended, the other only darned.
    relief.mended(k, [(0.552, 0.40), (0.594, 0.385), (0.600, 0.535), (0.556, 0.55)], "#3f6460", ROPE, 0.42)
    relief.darned(k, (0.452, 0.42), (0.462, 0.53), ROPE, 7, 0.0065, 0.0022)
    s.part.sheet(q, 0.008, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(TEAL_DARK), closed=True)


def stole(s):
    """Two bands before and two behind, down from under the hood and under the rope; each ends in a rising sun."""
    y0, end = 1.400, 0.430
    ys = np.concatenate([np.linspace(y0, BELT + 0.012, 12), np.linspace(BELT - 0.006, end, 17)])
    for a0, turn, bottom in ((27, 1, end), (-27, -1, end + 0.030), (158, 1, end - 0.015), (-158, -1, end + 0.015)):
        w = np.linspace(-1, 1, 9)
        half = 13.5
        rows = []
        for y in ys:
            yy = y if y > BELT else BELT + (y - BELT) * (BELT - bottom) / (BELT - end)
            wide = half * (1 + 0.10 * (BELT - yy)) if y <= BELT else half * (0.92 + 0.08 * (y0 - y) / (y0 - BELT))
            a = a0 + w * wide
            if y > BELT:
                t = (1.410 - yy) / (1.410 - BELT + 0.02)
                off = 0.032 + 0.020 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.68) / 0.30) ** 2)) + 0.012 * np.exp(-(((t - 0.86) / 0.09) ** 2)) - 0.004 * smooth(1.070, BELT, yy)
                rows.append(np.array([on_torso(b * D, yy, float(o))[0] for b, o in zip(a, np.broadcast_to(off, a.shape))]))
            else:
                rows.append(skirt_at(a, yy, 0.013))
        q = np.stack(rows)
        p = s.patch(230, 900, BONE)
        weave(p, 40 + a0, 0.016) if a0 > 0 else weave(p, 40 - a0 * 2, 0.016)
        tone(p, [wedge(0.32, 0.02, 0.26, 0.40, 0.20), wedge(0.62, 0.42, 0.70, 1.0, 0.26), [(0, 0.385), (1, 0.385), (1, 0.42), (0, 0.42)]], BONE_SHADE)
        relief.creased(p, [[(0.36, 0.03), (0.33, 0.2), (0.28, 0.36)], [(0.63, 0.43), (0.67, 0.7), (0.70, 0.86)]], 9, 1.1, 0.66)
        # A border turned in and sewn down with copper thread.
        for u in (0.085, 0.915):
            relief.creased(p, [[(u, 0), (u, 0.5), (u, 1)]], 7, 1.2, 0.74)
        for u in (0.045, 0.955):
            stitches(p, [(u, 0.01), (u, 0.5), (u, 0.955)], COPPER, 0.020, 56)
        # The sun: metres across and down the band, so that it is round.
        across = np.linalg.norm(q[-4, 1:] - q[-4, :-1], axis=1).sum()
        down = np.linalg.norm(q[1:, 4] - q[:-1, 4], axis=1).sum()
        relief.sewn(p, lambda p: sun(p, 0.5, 0.880, 0.45, across / down, COPPER, turn=0.1, rays=12), 1.8, 0.45)
        relief.strapped(p, [(0.960, 0.978)], COPPER, 1.2)
        if a0 == -27:
            # Years of leaning over candles.
            relief.studs(p, [(0.56, 0.300), (0.63, 0.318), (0.59, 0.332), (0.34, 0.560), (0.40, 0.571)], 0.034, 1.4, "#e9dfc6")
        near = lambda v: (lambda k, a_, b_: {n: a_.get(n, 0) * (1 - k) + b_.get(n, 0) * k for n in set(a_) | set(b_)})(smooth(BELT + 0.01, BELT - 0.01, v[:, 1]), trunk(v), s.low(v))
        s.part.sheet(q, 0.006, p, near, away=np.stack([ys * 0, q[..., 1].mean(1), ys * 0], 1), lining_patch=s.plain(BONE_DARK))


def rope(s):
    p = s.patch(200, 60, ROPE)
    relief.creased(p, [[(k, 0), (k + 0.04, 0.5), (k + 0.08, 1)] for k in np.linspace(0, 0.9, 12)], 6, 1.1, 0.66)
    a = np.linspace(0, TAU, 97)[:-1]
    off = lambda b: 0.040 + 0.020 * np.exp(-((((b + math.pi) % TAU - math.pi) / 1.2) ** 2))
    for k in (0, math.pi):
        way = [on_torso(b, BELT + 0.002 + 0.0105 * math.sin(20 * b + k) - 0.006 * math.cos(b), off(b) + 0.0075 * math.cos(20 * b + k))[0] for b in a]
        s.part.tube(way, 0.0115, p, trunk, sides=6, loop=True, up=(0, 1, 0))
    # The knot, a little to his right, and its two ends.
    at, f = on_torso(-13 * D, BELT, 0.072)
    s.part.blob(at, (0.026, 0.020, 0.018), p, trunk, axes=f, square=(0.8, 0.8), n=7)
    for side, long in ((-0.022, 0.20), (0.010, 0.27)):
        t = np.linspace(0, 1, 7)
        way = np.stack([at + f[0] * (side * (0.3 + ti)) - f[1] * long * ti + f[2] * (0.006 + 0.030 * ti) for ti in t])
        near = s.chains(f"rope{side > 0:d}", [way[[0, 3, 6]]], lambda v, way=way: (v[:, 0] * 0, np.clip((way[0, 1] - v[:, 1]) / long, 0, 1) * 2), ["hips"], stiff=2.0, gravity=0.5, drag=0.4, radius=0.02)
        s.part.tube(way, 0.0090, p, near, sides=6)
        s.part.blob(way[-1], (0.014, 0.020, 0.014), p, near, n=6)


def keepsakes(s):
    """A copper bell before, a small book at his right side."""
    copper = s.plain(COPPER, "metal")
    at, f = on_torso(6 * D, BELT - 0.050, 0.078)
    near = lambda v: {"hips": np.ones(len(v))}
    t = np.linspace(0, 1, 7)
    r = curve([0, 0.15, 0.6, 0.85, 1], [0.004, 0.016, 0.021, 0.026, 0.034])(t)
    b = angles(17)
    q = np.stack([[at + f[0] * ri * math.sin(x) - f[1] * 0.056 * ti + f[2] * ri * math.cos(x) for x in b] for ti, ri in zip(t, r)])
    s.part.sheet(q, 0.004, copper, near, away=np.stack([at - f[1] * 0.056 * ti for ti in t]), lining_patch=s.plain(COPPER_DARK), closed=True)
    s.part.blob(at - f[1] * 0.060, (0.009, 0.010, 0.009), s.plain(COPPER_DARK), near, n=5)
    s.part.tube([at + f[1] * 0.040, at + f[1] * 0.018 + f[2] * 0.004, at], 0.0040, s.plain(HIDE), near, sides=5)
    at, f = on_torso(-72 * D, BELT - 0.105, 0.070)
    near = lambda v: {"hips": np.full(len(v), 0.8), "rightUpperLeg": np.full(len(v), 0.2)}
    s.part.blob(at, (0.046, 0.060, 0.018), s.plain(BONE), near, axes=f, square=(0.15, 0.15), n=6)
    for m in (-1, 1):
        s.part.blob(at + f[2] * 0.0175 * m, (0.051, 0.066, 0.0055), s.plain(HIDE), near, axes=f, square=(0.15, 0.15), n=6)
    s.part.blob(at + f[2] * 0.024, (0.014, 0.014, 0.003), copper, near, axes=f, n=6)
    for m in (-1, 1):
        s.part.tube([at + f[0] * 0.026 * m + f[1] * 0.056, at + f[0] * 0.022 * m + f[1] * 0.085, at + f[0] * 0.020 * m + f[1] * 0.108 - f[2] * 0.012], 0.0055, s.plain(LEATHER_DARK), near, sides=5, flat=0.5, up=f[2])


# Folds of the wide sleeve: across the bend of the elbow, and long ones that fall into its mouth. (degrees round the arm, share of its length)
SLEEVE = [
    ([(-24, 0.08), (8, 0.22), (52, 0.34)], 0.009, 0.015), ([(156, 0.16), (116, 0.32), (68, 0.42)], 0.010, 0.015), ([(-150, 0.14), (-104, 0.32), (-58, 0.42)], 0.010, 0.015),
    ([(150, 0.44), (108, 0.52), (62, 0.54)], 0.009, 0.013), ([(-146, 0.44), (-106, 0.54), (-60, 0.56)], 0.009, 0.013),
    ([(24, 0.52), (30, 0.72), (22, 0.90)], 0.010, 0.014), ([(-34, 0.56), (-40, 0.74), (-32, 0.90)], 0.010, 0.014), ([(92, 0.58), (98, 0.75), (90, 0.90)], 0.010, 0.014), ([(-98, 0.60), (-94, 0.76), (-100, 0.90)], 0.010, 0.014), ([(172, 0.56), (166, 0.74), (174, 0.90)], 0.010, 0.014),
]


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(520, 560, TEAL)
    weave(p, 24, 0.016)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.060) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    relief.strapped(p, [(0.905, 1.0)], TEAL_DARK, 1.0)
    stitches(p, [(0.0, 0.925), (0.5, 0.925), (1.0, 0.925)], ROPE, 0.0065, 34)
    x = np.linspace(0.148, 0.572, 32)
    off = np.interp(x, [0.148, 0.24, 0.36, 0.45, 0.572], [0.020, 0.028, 0.032, 0.044, 0.066])
    fall = 0.046 * smooth(0.36, 0.572, x)
    push = lambda a, xx: 0.007 * np.cos(4 * a + 0.6) * smooth(0.36, 0.54, xx) - round_arm(a / D, (xx - 0.148) / 0.424, SLEEVE, 0.424)
    sleeve(s.part, x, off, p, cols=37, push=push, drop=fall)
    # Its mouth, dark inside.
    xi = np.array([0.572, 0.545, 0.50])
    sleeve(s.part, xi, [0.066, 0.056, 0.0], s.plain(TEAL_DARK), push=lambda a, xx: 0.007 * np.cos(4 * a + 0.6), drop=0.046 * smooth(0.36, 0.572, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    # Beads of copper round the wrist.
    from body import SHOULDER, arm_radius, arm_z
    for xk in (0.594,):
        r = float(arm_radius(np.array(xk))) + 0.004
        for b in np.linspace(0, TAU, 13)[:-1]:
            s.part.blob([xk, SHOULDER[1] + r * math.cos(b), float(arm_z(np.array(xk))) + r * math.sin(b)], (0.0085, 0.0085, 0.0085), s.plain(COPPER), "leftLowerArm", n=5)
    s.part.mirror(m)


# How the hood lies: before, it hangs from both shoulders in bows, one below the other; behind, its folds run down into the point.
ROLL = [
    ([(-64, 0.44), (-34, 0.56), (-4, 0.63), (22, 0.60), (40, 0.52)], 0.012, 0.012), ([(66, 0.48), (42, 0.66), (12, 0.77), (-14, 0.78)], 0.011, 0.012), ([(-74, 0.58), (-52, 0.74), (-30, 0.84)], 0.009, 0.011),
    ([(88, 0.40), (92, 0.62), (86, 0.92)], 0.010, 0.013), ([(-92, 0.42), (-96, 0.64), (-90, 0.90)], 0.010, 0.013),
    ([(112, 0.42), (132, 0.62), (152, 0.90)], 0.012, 0.013), ([(-110, 0.44), (-134, 0.66), (-158, 0.90)], 0.012, 0.013),
    ([(146, 0.40), (158, 0.58), (168, 0.80)], 0.011, 0.012), ([(-140, 0.40), (-160, 0.56), (-172, 0.72)], 0.011, 0.012),
]


def hood(s):
    """Let down: a thick roll round the neck, and its bag in a point between the shoulders."""
    b = np.linspace(0, 360, 89)
    k = np.linspace(0, 1, 25)
    bb, kk = np.meshgrid(b, k)
    near = np.minimum(bb, 360 - bb)
    back = smooth(95, 180, near)
    front = smooth(60, 0, near)
    at = lambda *v: curve([0, 0.16, 0.30, 0.42, 0.56, 0.74, 1], np.array(v)[:, None])(kk)[..., 0]
    r = at(0.072, 0.078, 0.096, 0.116, 0.142, 0.166, 0.170) + back * at(0, 0.002, 0.010, 0.020, 0.030, 0.034, 0.012) + front * at(0, 0.004, 0.012, 0.018, 0.022, 0.026, 0.026)
    y = at(1.372, 1.420, 1.446, 1.450, 1.432, 1.402, 1.366) + back * at(0, 0.006, 0.010, 0.006, -0.020, -0.080, -0.190) - front * at(0.014, 0.034, 0.052, 0.058, 0.066, 0.080, 0.092)
    y = y + 0.006 * np.sin(bb * D + 0.4) * kk + 0.004 * np.sin(3 * bb * D) * kk
    r = r * (1 + 0.030 * np.sin(4 * bb * D + 1.0) * kk + 0.025 * np.sin(7 * bb * D) * kk * back)
    x, z = ring(bb * D, r * (1.12 + 0.20 * kk**2), r * 0.92, r * 0.98, 2.0)
    q = np.stack([x, y, z - 0.016], -1)
    # The folds go in square to the cloth, whether it lies on the shoulders or hangs.
    n = unit(np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0)))
    n = n * np.sign(np.sum(n * (q - [0, 1.30, -0.016]), -1, keepdims=True))
    q = q - n * sum(relief.creases(bb + turn, kk, ROLL, 0.20) for turn in (-360, 0))[..., None]
    q[:, -1] = q[:, 0]
    p = s.patch(900, 360, BONE)
    weave(p, 9, 0.018)
    tone(p, [[(0, 0), (1, 0), (1, 0.24), (0.5, 0.30), (0, 0.24)]], (0.66, 0.60, 0.64))
    ways = [[(c / 360 + turn, v) for c, v in way] for way, _, _ in ROLL for turn in (0, 1)]
    tone(p, [shaded(spline(np.array(w), 16), 0.034) for w in ways], BONE_SHADE)
    relief.creased(p, ways, 8, 0.8, 0.68)
    # Its hem, turned in and sewn; before, where he pulls it up, a tear somebody drew together.
    relief.creased(p, [[(0, 0.935), (0.5, 0.935), (1, 0.935)]], 7, 1.2, 0.70)
    stitches(p, [(0.0, 0.900), (0.5, 0.900), (1.0, 0.900)], COPPER, 0.0040, 70)
    relief.darned(p, (0.955, 0.74), (0.975, 0.89), TEAL, 6, 0.012, 0.0035)
    s.part.sheet(q, 0.009, p, "chest", away=np.stack([k * 0, np.interp(k, [0, 0.42, 1], [1.39, 1.40, 1.33]), k * 0 - 0.02], 1), lining_patch=s.plain(BONE_DARK), closed=True)


def feet(s):
    """Bound in linen up the shin, in sandals."""
    p = boots(s, WRAP, top=0.18, wide=0.0, sole=SOLE, rows=14)
    relief.creased(p, [[(0, v), (0.5, v + 0.07 * (-1) ** i), (1, v)] for i, v in enumerate(np.linspace(0.12, 0.80, 6))], 7, 1.1, 0.66)
    legwear.each(s, legwear.wound, WRAP, top=0.42, low=0.128, turns=7, off=0.002, knot=HIDE)
    m = s.part.mark()
    hide = s.plain(HIDE)
    for lo, hi, a0 in ((0.030, 0.052, 1.0), (0.044, 0.092, 1.5)):
        # Two straps over the foot.
        b = np.linspace(-a0, a0, 13)
        q = np.array([boot_point(a, lo + (hi - lo) * math.cos(a / a0 * math.pi / 2), 0.013) for a in b])
        out = q - np.array([leg_x(np.array(0.05)), 0.02, 0.03])
        s.band(q, out, 0.018, 0.004, hide, leg)
    b = np.linspace(0, TAU, 25)[:-1]
    q = np.array([boot_point(a, 0.125 + 0.010 * math.cos(a), 0.010) for a in b])
    s.band(q, (q - q.mean(0)) * [1, 0, 1], 0.016, 0.004, hide, leg, loop=True)
    s.part.mirror(m)


def pate(p, at):
    """His bare head as an animator paints it: a light on the crown, the nape under the skull in the shade. `at`: where an angle and a height are."""
    way = lambda pts: list(zip(*at(*np.array(pts, float).T)))
    # The shade under the skull has no edge: it deepens down into the neck, as far as the neck itself is in the shade.
    high = np.linspace(0, 0.237, 200)
    rows = np.asarray(at(0.0, high)[1])
    order = np.argsort(rows)
    p.shade(lambda u, v: 1 - 0.24 * smooth(0.100, 0.045, np.interp(v, rows[order], high[order])) * smooth(100, 125, np.abs(u - 0.5) * 360))
    k = np.linspace(0, TAU, 40)
    blob = lambda a, h, w, high, lean=0.0: way(np.stack([a + w * np.cos(k) + lean * np.sin(k), h + high * np.sin(k)], 1))
    tone(p, [blob(26, 0.2050, 30, 0.0110, 8)], (1.05, 1.04, 1.03))
    tone(p, [blob(30, 0.2080, 13, 0.0042, 3), blob(50, 0.2010, 3.5, 0.0026)], (1.07, 1.06, 1.05))


def outfit():
    from pack import Entry

    s = Suit("outfit:odo")
    s.low = s.drops(BELT, 0.090, (0.505, 0.15), (0.625, -0.22), HEM, 84, shins=(70, 96), soft=0.11, sides=(40, 108), belt=0.15, falls=(38, 62, 0.085))
    feet(s)
    robe(s)
    stole(s)
    arms(s)
    guige(s, "#6b4a33", "#44301f", s.plain("#8d99a3", "metal"), ROPE)
    hood(s)
    rope(s)
    keepsakes(s)
    s.bones["belt"] = ("hips", (0.232, 0.935, 0.020))  # where a mace hangs, clear of his girth
    s.bones["flatback"] = ("chest", (0, 1.25, -0.220))  # a shield lies on the hood
    # A staff, and which way it points: over the hood, not through it.
    s.bones["bow"], s.bones["bowfoot"] = ("chest", (0.045, 1.200, -0.243)), ("chest", (0.155, 1.020, -0.243))
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    """None on his head; a grey beard, kept short: it follows the jaw and ends a finger below the chin."""
    h = Wig("odo", 9, None, base=196, ground=166, head=planes.benign())
    b = Beard(h, _wide, narrow=0.26, deep=6.0)
    top = [(0, 5.7), (9, 5.8), (18, 7.2), (28, 9.2), (44, 9.4), (58, 10.2), (70, 13.2), (80, 18.4), (98, 21.0)]
    hem = [(-97, 8.4, 0), (-84, 3.8, 0), (-71, 2.2, 0.4), (-58, 1.6, 0), (-45, -1.6, 0.6), (-31, -0.6, 0), (-17, -3.8, 0.4), (-5, -2.4, 0), (8, -5.2, 0.3), (22, -1.8, 0), (35, -2.8, 0.5), (48, 0.4, 0), (61, 0.4, 0.5), (75, 2.6, 0), (97, 8.4, 0)]
    b.row(top, hem, [(0, 0.1), (0.14, 0.8), (0.4, 1.3), (0.7, 1.5), (1, 0.9)], base=190, light=None, seed=3, per=5, rows=14)
    hem = [(-94, 14.0, 0), (-80, 10.0, 0), (-65, 6.0, 0.4), (-52, 5.4, 0), (-38, 1.6, 0.6), (-24, 2.4, 0), (-9, -0.8, 0.4), (5, 1.4, 0), (19, -1.6, 0.4), (33, 3.0, 0), (46, 2.4, 0.6), (61, 7.2, 0), (72, 7.6, 0.4), (84, 12.4, 0), (94, 14.0, 0)]
    b.row([(a, y - 0.15) for a, y in top], hem, [(0, 0.2), (0.2, 1.1), (0.5, 1.9), (0.8, 2.2), (1, 1.9)], base=212, light=0.46, seed=5)
    b.locks([
        ([(0.5, 5.9, 0.2), (0.2, 4.8, 1.5), (-0.4, 3.2, 2.4), (-0.8, 1.2, 2.9)], 1.05, 1, None, 1),
        ([(-2, 10.0, 0.4), (10, 9.7, 0.7), (24, 8.6, 0.6), (37, 6.0, 1.4), (44, 3.0, 2.8)], 1.5, 2, (0.40, 0.05), 1),
        ([(-2, 10.0, 0.4), (10, 9.7, 0.7), (24, 8.4, 0.6), (37, 5.6, 1.4), (45, 2.2, 2.8)], 1.5, 2, (0.40, 0.05), -1),
    ])
    return h
