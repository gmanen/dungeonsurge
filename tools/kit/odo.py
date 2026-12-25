"""Odo, chaplain: he has time for everybody.

Tall and round, in a dark teal robe to the shins; a bone white hood lies on his shoulders, and from it a stole hangs
before and behind, a copper sun at each end. A rope for a belt, with a bell and a small book; bald, his beard gone grey.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, angles, hand, head_point, on_torso, ring, sleeve, trunk
from dorn import beard
from drawn import pen, tone, under, wedge
from hair import Hair
from maren import sun
from heads import head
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
    return (np.array([1.15, 1, 1.18]) + girth * np.array([0.13, 0, 0.13])) * (1 - k) + np.array([1.02, 1, 1.02]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "old")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


def bare(entry):
    """Leaves out the skin that clothes always cover."""
    p, *_, faces, _ = entry.mesh
    hidden = p[:, 1] < 1.33
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- robe --------------------------------------------------------------------------------------------------------


HEM = 0.250
FOLDS = ((-150, 0.028), (-112, 0.022), (-62, 0.026), (-8, 0.020), (48, 0.026), (88, 0.022), (128, 0.028), (176, 0.022))


def skirt_at(a, y, out=0.0):
    """The robe below the rope, at the angle `a` (degrees) and the height `y`."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = BELT - y
    t = d / (BELT - HEM)
    half = curve([0, 0.08, 0.16, 0.6], [0.147, 0.168, 0.170, 0.172])(d) + 0.026 + 0.085 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.106, 0.122, 0.128, 0.128])(d) + 0.026 + 0.130 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.096, 0.120, 0.126, 0.126])(d) + 0.026 + 0.190 * d
    dip = 0
    for k, (c, deep) in enumerate(FOLDS):
        gap = (a - c - 6 * t * (-1) ** k + 180) % 360 - 180
        dip = dip + deep * (np.exp(-((gap / 7) ** 2)) - 0.35 * np.exp(-(((np.abs(gap) - 13) / 6) ** 2)))
    lift = out - dip * smooth(0.04, 0.85, t)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def robe(s):
    p = s.patch(1100, 420, TEAL)
    weave(p, 7, 0.018)
    tone(p, [wedge(0.36, 0.98, 0.31, 0.42, 0.05), wedge(0.65, 0.98, 0.70, 0.46, 0.055), wedge(0.09, 0.98, 0.13, 0.4, 0.05), wedge(0.90, 0.95, 0.86, 0.45, 0.05), wedge(0.5, 0.98, 0.51, 0.6, 0.03)], SHADE)
    relief.creased(p, [[(0.365, 0.98), (0.35, 0.75), (0.31, 0.52)], [(0.65, 0.98), (0.665, 0.78), (0.70, 0.56)], [(0.5, 0.06), (0.503, 0.5), (0.5, 1.0)]], 9, 1.1, 0.66)
    s.wrap(BELT - 0.02, 1.410, lambda a, t: 0.022 + 0.020 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.68) / 0.30) ** 2)) + 0.010 * np.exp(-(((t - 0.86) / 0.07) ** 2)), p, rows=20, cols=57)
    # The seams on both shoulders' line, sewn with rope yarn, and a pocket he keeps candle ends in.
    for u in (0.27, 0.73):
        relief.creased(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 8, 1.1, 0.66)
        stitches(p, [(u + 0.010, 0.04), (u + 0.014, 0.5), (u + 0.010, 0.97)], ROPE, 0.0030, 26)
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 22)
    aa, tt = np.meshgrid(a, t)
    q = skirt_at(aa, BELT - (BELT - HEM) * tt)
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 760, TEAL)
    weave(k, 5, 0.018)
    shade, ink = [], []
    for i, (c, deep) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 6 * (-1) ** i + 180) / 360
        for turn in (0, 1, -1):
            shade.append(wedge(u0 + turn, 0.05, u1 + turn + 0.004, 1.0, 0.052))
            ink.append([(u0 + turn, 0.05), ((u0 + u1) / 2 + turn, 0.5), (u1 + turn, 0.97)])
    tone(k, [*shade, under(0.07, 0.01, 4)], SHADE)
    relief.creased(k, ink, 11, 1.1, 0.66)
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
                off = 0.032 + 0.020 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.68) / 0.30) ** 2)) - 0.010 * smooth(1.085, BELT, yy)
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


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(520, 560, TEAL)
    weave(p, 24, 0.016)
    tone(p, [wedge(0.32, 0.30, 0.24, 1.0, 0.14), wedge(0.66, 0.34, 0.74, 1.0, 0.16), [(0.15, 0.44), (0.5, 0.50), (0.85, 0.43), (0.5, 0.56)]], SHADE)
    relief.creased(p, [[(0.32, 0.32), (0.28, 0.62), (0.24, 0.92)], [(0.66, 0.36), (0.70, 0.64), (0.74, 0.92)], [(0.24, 0.45), (0.46, 0.50), (0.70, 0.46)]], 9, 1.1, 0.66)
    relief.strapped(p, [(0.905, 1.0)], TEAL_DARK, 1.0)
    stitches(p, [(0.0, 0.925), (0.5, 0.925), (1.0, 0.925)], ROPE, 0.0065, 34)
    x = np.concatenate([np.linspace(0.148, 0.34, 9), np.linspace(0.36, 0.572, 11)])
    off = np.interp(x, [0.148, 0.24, 0.36, 0.45, 0.572], [0.020, 0.028, 0.032, 0.044, 0.066])
    fall = 0.046 * smooth(0.36, 0.572, x)
    push = lambda a, xx: 0.007 * np.cos(4 * a + 0.6) * smooth(0.36, 0.54, xx)
    sleeve(s.part, x, off, p, push=push, drop=fall)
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


def hood(s):
    """Let down: a thick roll round the neck, and its bag in a point between the shoulders."""
    b = np.linspace(0, 360, 53)
    k = np.linspace(0, 1, 13)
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
    q[:, -1] = q[:, 0]
    p = s.patch(900, 360, BONE)
    weave(p, 9, 0.018)
    tone(p, [[(0, 0), (1, 0), (1, 0.24), (0.5, 0.30), (0, 0.24)]], (0.66, 0.60, 0.64))
    tone(p, [wedge(0.42, 0.45, 0.36, 1.0, 0.05), wedge(0.58, 0.45, 0.64, 1.0, 0.055), wedge(0.2, 0.5, 0.23, 1.0, 0.05), wedge(0.80, 0.5, 0.77, 1.0, 0.05), [(0, 0.66), (0.10, 0.52), (0.11, 0.58), (0, 0.80)], [(1, 0.66), (0.90, 0.52), (0.89, 0.58), (1, 0.80)]], BONE_SHADE)
    relief.creased(p, [[(0.43, 0.45), (0.39, 0.75), (0.36, 0.98)], [(0.58, 0.45), (0.62, 0.75), (0.65, 0.98)], [(0.20, 0.5), (0.22, 0.75), (0.24, 0.97)], [(0.80, 0.5), (0.78, 0.75), (0.76, 0.97)], [(0.0, 0.66), (0.05, 0.61), (0.11, 0.50)], [(1.0, 0.66), (0.95, 0.61), (0.89, 0.50)]], 8, 1.1, 0.66)
    # Its hem, turned in and sewn; before, where he pulls it up, a tear somebody drew together.
    relief.creased(p, [[(0, 0.935), (0.5, 0.935), (1, 0.935)]], 7, 1.2, 0.70)
    stitches(p, [(0.0, 0.900), (0.5, 0.900), (1.0, 0.900)], COPPER, 0.0040, 70)
    relief.darned(p, (0.955, 0.74), (0.975, 0.89), TEAL, 6, 0.012, 0.0035)
    s.part.sheet(q, 0.009, p, "chest", away=np.stack([k * 0, np.interp(k, [0, 0.42, 1], [1.39, 1.40, 1.33]), k * 0 - 0.02], 1), lining_patch=s.plain(BONE_DARK), closed=True)


def feet(s):
    """Bound in linen up the shin, in sandals."""
    p = boots(s, WRAP, top=0.18, wide=0.0, sole=SOLE, rows=14)
    relief.creased(p, [[(0, v), (0.5, v + 0.07 * (-1) ** i), (1, v)] for i, v in enumerate(np.linspace(0.12, 0.80, 6))], 7, 1.1, 0.66)
    legwear.each(s, legwear.wound, WRAP, top=0.42, low=0.128, turns=7, off=0.004, knot=HIDE)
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
    """His bare head as an animator paints it: light on the crown, shade at the back, two creases over the brow. `at`: where an angle and a height are."""
    way = lambda pts: list(zip(*at(*np.array(pts, float).T)))
    low = [(180, 0.150), (156, 0.158), (134, 0.146), (118, 0.128), (108, 0.090), (108, 0.02), (180, 0.02)]
    tone(p, [way(low), way([(-a, h) for a, h in low])], (0.86, 0.82, 0.84))
    k = np.linspace(0, TAU, 40)
    blob = lambda a, h, w, high, lean=0.0: way(np.stack([a + w * np.cos(k) + lean * np.sin(k), h + high * np.sin(k)], 1))
    tone(p, [blob(26, 0.2130, 40, 0.0135, 8)], (1.05, 1.04, 1.03))
    tone(p, [blob(30, 0.2170, 17, 0.0050, 3), blob(56, 0.2100, 4, 0.0030)], (1.07, 1.06, 1.05))
    pen(p, [way(q) for q in ([(-24, 0.1530), (-9, 0.1555), (5, 0.1545), (17, 0.1520)], [(-15, 0.1435), (-3, 0.1450), (8, 0.1440)])], 4, (0.62, 0.55, 0.57))


def outfit():
    from pack import Entry

    s = Suit("outfit:odo")
    s.low = s.drops(BELT, 0.090, (0.505, 0.20), (0.505, -0.22), HEM, 84, shins=(70, 86))
    feet(s)
    robe(s)
    stole(s)
    arms(s)
    guige(s, "#6b4a33", "#44301f", s.plain("#8d99a3", "metal"), ROPE)
    hood(s)
    rope(s)
    keepsakes(s)
    s.bones["belt"] = ("hips", (0.232, 0.935, 0.020))  # where a mace hangs, clear of his girth
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def hair():
    """None on his head; a close grey beard."""
    h = Hair("hair:odo", 9, ring=0.200, cap=0.78).drawn(190, 8, lift=26)
    beard(h, 0.35)
    # Over the moustache too, combed out from under the nose.
    for m in (-1, 1):
        for b0, y0, b1, y1, w, skin in ((2, 0.0515, 21, 0.0360, 0.0034, 0), (4, 0.0475, 17, 0.0400, 0.0028, 1), (9, 0.0500, 27, 0.0270, 0.0036, 1 if m > 0 else 0)):
            h.blade([head_point(m * b0 * D, y0, 0.0060), head_point(m * (b0 * 0.6 + b1 * 0.4) * D, y0 * 0.55 + y1 * 0.45 + 0.0015, 0.0105), head_point(m * b1 * D, y1, 0.0100), head_point(m * (b1 + 4) * D, y1 - 0.011, 0.0125)], w, raw=True, n=12, root=0.35, belly=0.4, thick=0.4, cup=0.05, sides=6, skin=skin, fine=1.4)
    # Thin ones between the broad, so that the beard is hair and not felt.
    for b, y0, down, skin in ((-60, 0.046, 0.004, 1), (60, 0.046, 0.007, 0), (-41, 0.040, 0.010, 3), (41, 0.040, 0.013, 2), (-23, 0.030, 0.020, 0), (23, 0.030, 0.023, 1), (-8, 0.018, 0.026, 1), (8, 0.018, 0.024, 0)):
        s_, c_ = math.sin(b * D), math.cos(b * D)
        h.blade([head_point(b * D, y0, 0.010), head_point(b * D, y0 * 0.45, 0.018), [0.060 * s_, CHIN - down * 0.45, 0.014 + 0.076 * c_], [0.050 * s_, CHIN - down, 0.008 + 0.070 * c_]], 0.0080, raw=True, n=13, root=0.4, belly=0.42, thick=0.42, cup=0.1, sides=6, skin=skin, fine=1.4)
    return h
