"""Isolde, frost mage: calm, and a little cold.

Tall and slender, in an ice blue coat to the calves that stands open over midnight navy; a white fox lies round her
shoulders, held by a silver chain with one clear crystal. Long gloves, white boots, and very long straight pale hair.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, HEAD_Z, SHOULDER, arm, arm_radius, arm_z, hand, on_torso, ring, sleeve, torso, trunk
from shaggy import skins
from drawn import tone, under
from elin import round_arm, shaded
import hair as styles
from locks import SHOWS, Locks
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, stitches, weave
from planes import U

ICE, ICE_DARK, LINING = "#6d889c", "#48607a", "#55648a"
NAVY, SILVER = "#2f3856", "#a9b2ba"
FUR = ("#c0c7cc", "#b9c0c6", "#a8b1b8")
RIME = "#a9c4d2"
CRYSTAL, SNOW, SNOW_DARK = "#a6d6e8", "#8c98a4", "#667280"
SHADE = (0.74, 0.78, 0.86)
DEEP = (0.66, 0.66, 0.74)
WAIST = 1.035
LEG = 1.050
UP = 0.95 * (LEG - 1)


# --- her build: tall, slender, a long oval face -------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    return np.array([0.930, 1, 0.945]) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.154, 0.135, 0.116, 0.108, 0.07, 0.035, 0.028])
EAR = np.array([0.0800, CHIN + 0.0850, -0.0070])
JAW = planes.under_chin(planes.refined, 0.0009, runs_out=42, ends=(84, 40), high=0.0190)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.refined, _wide, LEG, UP, hairline, breast=1.385)


# --- under the coat ---------------------------------------------------------------------------------------------


# Its folds over the breast, where the coat stands open: (degrees, share of the height).
DRAPE = [
    ([(44, 0.20), (33, 0.36), (20, 0.50)], 0.0065, 0.013),
    ([(-46, 0.24), (-34, 0.42), (-18, 0.55)], 0.0070, 0.013),
    ([(30, 1.00), (24, 0.86), (27, 0.68)], 0.0070, 0.012),
    ([(-27, 1.00), (-21, 0.84), (-25, 0.66)], 0.0070, 0.012),
    ([(46, 0.98), (41, 0.80), (47, 0.62)], 0.0065, 0.012),
    ([(-9, 1.00), (-7, 0.90), (-11, 0.78)], 0.0050, 0.010),
]
# And of the long front below her belt (pleats.dips).
PANEL = ((-44, 0.010, 0.0, 1, -4), (-25, 0.013, 0.0, 1, -5), (-9, 0.008, 0.05, 1, -2), (14, 0.011, 0.0, 1, 3), (32, 0.013, 0.03, 1, 5), (52, 0.010, 0.0, 1, 4))


def tunic(s):
    """Midnight navy, closed to the chin, with one silver line down the front that goes on below the belt to the point of its hem."""
    lo, hi = 0.985, 1.412
    a, t = np.meshgrid(np.linspace(-180, 180, 73), np.linspace(0, 1, 24))
    p = s.patch(900, 460, NAVY)
    weave(p, 7, 0.022)
    for way, _, _ in DRAPE:
        relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 11)[1:10] * [60, 1]]], 6, 0.2, 0.62)
    p.line([(0.5, 0.0), (0.5005, 0.5), (0.5, 1.0)], 0.0062, SILVER)
    relief.engraved(p, [[(0.4915, 0.0), (0.492, 0.5), (0.4915, 1.0)], [(0.5085, 0.0), (0.509, 0.5), (0.5085, 1.0)]], 0.0035, 1.2, 0.70)
    # It falls a little over the belt.
    off = 0.007 + 0.006 * smooth(0.10, 0.0, t) + 0.012 * np.exp(-(((t - 0.74) / 0.08) ** 2)) * smooth(46, 30, np.abs(a))
    q = torso(a * D, hi + (lo - hi) * t, off - relief.creases(a, t, DRAPE, hi - lo))
    q[:, -1] = q[:, 0]
    s.part.grid(q, p, trunk, away=np.stack([q[:, 0, 0] * 0, q[..., 1].mean(1), q[:, 0, 0] * 0], 1))
    c = s.patch(300, 90, NAVY)
    c.rect(0, 0, 1, 0.12, SILVER)
    s.collar(c, 1.360, 1.448, 0.064, 0.058, gap=0, thick=0.005)

    # The front below the belt, to a point over the middle of the thighs.
    a, t = np.meshgrid(np.linspace(-66, 66, 45), np.linspace(0, 1, 15))
    long = 0.345 - 0.115 * (np.abs(a) / 66) ** 1.15
    d = long * t
    half = curve([0, 0.08, 0.16, 0.4], [0.140, 0.160, 0.166, 0.168])(d) + 0.010 + 0.080 * d
    front = curve([0, 0.08, 0.16, 0.4], [0.090, 0.106, 0.112, 0.114])(d) + 0.010 + 0.110 * d
    dip = pleats.dips(a, t, PANEL, 4.2)
    x, z = ring(a * D, half - dip, front - dip, front - dip, 2.2)
    q = np.stack([x, WAIST - 0.006 - d, z], -1)
    k = s.patch(620, 460, NAVY)
    weave(k, 8, 0.022)
    tone(k, [under(0.13, 0.015, 3)], DEEP)
    for c_, _, start, _, lean in PANEL:
        relief.creased(k, [[((c_ + lean * v + 66) / 132, v) for v in (start + 0.10, 0.5, 0.86)]], 6, 0.2, 0.62)
    k.line([(0.5, 0), (0.5, 0.955)], 0.014, SILVER)
    relief.engraved(k, [[(0.478, 0), (0.478, 0.94)], [(0.522, 0), (0.522, 0.94)]], 0.007, 1.2, 0.70)
    k.line([(0, 0.955), (0.25, 0.955), (0.5, 0.955), (0.75, 0.955), (1, 0.955)], 0.0065, SILVER)


    def sags(v):
        """Between the knees it hangs from her hips: pulled from thigh to thigh, it would stand over her lap like a tent."""
        out, mid = s.low(v), 0.72 * np.exp(-((v[:, 0] / 0.055) ** 2))
        out = {n: w * (1 - mid) for n, w in out.items()}
        out["hips"] = out.get("hips", 0) + mid
        return out

    s.part.sheet(q, 0.004, k, sags, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain("#232a42"), as_one=True)

    hide = s.patch(900, 60, "#7f8894")
    relief.tooled(hide, SNOW, 0.16, 80)
    s.belt(WAIST, 0.030, 0.0065, 0.0190, hide, whole=True)
    at, f = on_torso(0, WAIST, 0.0275)
    s.buckle(at, f, 0.0165, 0.017, s.plain(SILVER, "metal"), trunk, 0.0034)


# --- the coat -----------------------------------------------------------------------------------------------------


TOP, HEM, OPEN = 1.402, 0.345, 27  # how high and low it reaches, and how far it stands open to each side of the front (degrees)
# Folds of its upper half (relief.creases) and of its skirt (pleats.dips): shallow at the sides, where it is pulled over a knee when she sits.
FIT = [
    ([(48, 0.98), (55, 0.78), (62, 0.52)], 0.0095, 0.014),
    ([(-50, 0.98), (-56, 0.80), (-66, 0.56)], 0.0095, 0.014),
    ([(104, 0.24), (118, 0.40), (140, 0.52)], 0.0100, 0.014),
    ([(-102, 0.22), (-120, 0.36), (-144, 0.46)], 0.0100, 0.014),
    ([(96, 0.99), (99, 0.80), (94, 0.60)], 0.0095, 0.013),
    ([(-94, 0.99), (-98, 0.82), (-95, 0.62)], 0.0095, 0.013),
]
SWING = ((-154, 0.028, 0.02, 1, -4), (-124, 0.024, 0.08, 1, 3), (-88, 0.012, 0.0, 1, -5), (-56, 0.020, 0.03, 1, 4), (54, 0.019, 0.05, 1, -5), (86, 0.012, 0.0, 1, 5), (120, 0.026, 0.04, 1, -4), (152, 0.026, 0.10, 1, 4))


def coat_at(a, t, off=0.0):
    """A place on the coat: angle in degrees, 0 at the shoulders and 1 at the hem. One cloth, without a seam at the waist."""
    a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
    far = np.abs(a)
    down = smooth((TOP - WAIST) / (TOP - HEM), 1.0, t)
    y = TOP - (TOP - HEM) * t * (1 + down * (pleats.hem(a, 3, 0.012, SWING) - 1 + 0.030 * smooth(150, 178, far)))
    over = torso(a * D, np.maximum(y, 0.99), 0.023 + 0.006 * smooth(0.30, 0.36, t) + off - relief.creases(a, t * (TOP - HEM) / (TOP - WAIST), FIT, TOP - WAIST))
    d = np.clip(WAIST + 0.02 - y, 0, 1)
    half = curve([0, 0.08, 0.16, 0.7], [0.137, 0.162, 0.170, 0.172])(d) + 0.026 + 0.130 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.090, 0.108, 0.116, 0.118])(d) + 0.028 + 0.150 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.090, 0.118, 0.126, 0.126])(d) + 0.026 + 0.250 * d
    run = np.clip((WAIST - y) / (WAIST - HEM), 0, 1.1)
    dip = pleats.dips(a, run, SWING) - off
    # Behind, a pleat that opens towards the hem, so that she can walk.
    dip = dip + 0.045 * smooth(0.30, 0.95, run) * np.exp(-(((far - 180) / 5.5) ** 2)) - 0.010 * smooth(0.30, 0.95, run) * np.exp(-(((far - 168) / 6) ** 2))
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.2)
    # The front edges swing outwards.
    x = x + np.sign(a) * 0.060 * run**1.4 * np.exp(-(((far - OPEN) / 26) ** 2))
    low = np.stack([x, y, z], -1)
    k = smooth(WAIST + 0.045, WAIST - 0.045, y)[..., None]
    return over * (1 - k) + low * k


def frost(p, v0, seed):
    """Frost that creeps up from a hem at `v0`: one rime along it, and out of that straight needles, a few of them long."""
    rng = np.random.default_rng(seed)
    u, rim, n = 0.0, [(0, v0 + 0.004)], 0
    while u < 1:
        wide = rng.uniform(0.0055, 0.0095)
        high = 0.010 + 0.012 * rng.random()
        if n % 3 == 1:
            high = rng.uniform(0.030, 0.052)
        if n % 11 == 6:
            high = rng.uniform(0.062, 0.085)
        tip = (u + wide * rng.uniform(0.35, 0.65), v0 - high)
        rim += [(u, v0 - 0.006), tip]
        u, n = u + wide, n + 1
    p.poly([*rim, (1, v0 - 0.006), (1, v0 + 0.004)], RIME)


def coat(s):
    """One cloth from the shoulders to the calves; frost creeps up from its hem and never melts."""
    a = np.concatenate([np.linspace(OPEN, 360 - OPEN, 89)])
    # Rows closer together where it bends in at the waist.
    t = np.concatenate([np.linspace(0, 0.30, 13), np.linspace(0.325, 0.42, 5), np.linspace(0.46, 1, 13)])
    aa, tt = np.meshgrid((a + 180) % 360 - 180, t)
    q = coat_at(aa, tt)
    p = s.patch(1500, 1050, ICE)
    weave(p, 21, 0.012)
    u_ = lambda deg: ((deg % 360) - OPEN) / (360 - 2 * OPEN)
    waist = (TOP - WAIST) / (TOP - HEM)
    for way, _, _ in FIT:
        relief.creased(p, [[(u_(c), v * waist) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[1:11] * [60, 1]]], 7, 0.2, 0.68)
    for c, _, start, _, lean in SWING:
        way = [(u_(c + lean * v), waist + (1 - waist) * v) for v in np.linspace(start + 0.07, 0.93, 7)]
        tone(p, [shaded(way, 0.014, True)], SHADE)
        relief.creased(p, [way], 9, 0.2, 0.62)
    # Sewn from pieces: down the middle of the back, and at each side.
    relief.seam(p, [(0.5, v) for v in np.linspace(0.02, 0.60, 9)], ICE_DARK, SNOW_DARK, 0.005)
    for c in (92, -92):
        relief.seam(p, [(u_(c), v) for v in np.linspace(0.10, 0.93, 12)], ICE_DARK, SNOW_DARK, 0.005)
    # The pleat behind is darker inside, and sewn fast where it begins.
    p.poly([(0.5, 0.60), (0.490, 1), (0.510, 1)], ICE_DARK)
    p.rect(0.489, 0.594, 0.511, 0.603, SNOW)
    # Torn once, on ice, and drawn together with silver thread.
    relief.mended(p, [(0.700, 0.80), (0.735, 0.795), (0.740, 0.850), (0.706, 0.856)], ICE_DARK, SNOW, 0.5)
    frost(p, 0.950, 4)
    p.rect(0, 0.950, 1, 1, ICE_DARK)
    p.line([(0, 0.9575), (0.5, 0.9575), (1, 0.9575)], 0.0022, SNOW)
    # Bound edges in front, with a silver thread beside them.
    p.rect(0, 0, 0.020, 1, ICE_DARK).rect(0.980, 0, 1, 1, ICE_DARK)
    p.emboss(lambda u, v: 1.4 * np.maximum(smooth(0.021, 0.018, np.minimum(u, 1 - u)), smooth(0.946, 0.952, v)))
    for x in (0.0265, 0.9735):
        stitches(p, [(x, 0.02), (x, 0.94)], SNOW, 0.0016, 120)

    def weights(v):
        k = smooth(WAIST + 0.020, WAIST - 0.030, v[:, 1])
        out = {n: w * (1 - k) for n, w in trunk(v).items()}
        for n, w in s.low(v).items():
            out[n] = out.get(n, 0) + w * k
        return out

    # Thin at the sides: beside a raised knee the cloth crumples, and a lining further off would fold through itself.
    side, run = np.abs(aa), np.clip((tt - waist) / (1 - waist), 0, 1)
    thick = 0.0075 - 0.0058 * (smooth(34, 58, side) * smooth(128, 100, side) * smooth(0.10, 0.35, run) * smooth(1.0, 0.86, run))[..., None]
    first = len(s.part.chunks)
    s.part.sheet(q, thick, p, weights, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(LINING), as_one=True)
    for ch in s.part.chunks[first : first + 1]:
        ch[2][1][:, 1] = np.repeat(t, len(a))
    # A half belt holds its width together behind; two buttons, near its ends.
    h = s.patch(420, 90, ICE_DARK)
    weave(h, 22, 0.016)
    stitches(h, [(0.02, 0.14), (0.98, 0.14)], SNOW, 0.008, 34)
    stitches(h, [(0.02, 0.86), (0.98, 0.86)], SNOW, 0.008, 34)
    y = WAIST + 0.034
    s.strap([(118, y + 0.004), (150, y), (180, y - 0.002), (210, y), (242, y + 0.004)], 0.034, 0.0050, 0.0290, h, n=27, whole=True)
    for a_ in (124, 236):
        at, f = on_torso(a_ * D, y + 0.003, 0.0340)
        s.knob(at, f, 0.0115, s.plain(SILVER, "metal"), trunk, deep=0.5)


def straps(s):
    """From the belt a strap goes round each hip over the coat to a button of the half belt: on her left the wand hangs from it, on her right the orb."""
    hide, metal, dark = s.patch(500, 60, "#566a80"), s.plain(SILVER, "metal"), s.plain("#40536a")
    relief.tooled(hide, SNOW, 0.16, 46)
    for m in (-1, 1):
        a = np.linspace(22, 121, 22)
        y = np.interp(a, [22, 45, 80, 121], [WAIST, WAIST - 0.002, WAIST - 0.003, WAIST + 0.036])
        y = np.convolve(np.pad(y, 2, "edge"), np.ones(5) / 5, "valid")
        q = coat_at(a * m, (TOP - y) / (TOP - HEM), 0.0035 + 0.004 * smooth(95, 118, a))
        # At its front end it goes down over the edge of the coat to the belt.
        q[0] = on_torso(22 * m * D, WAIST, 0.0235)[0]
        q = spline(q, 26)
        out = unit(q * [1, 0, 1] + [0, 0, 0.01])
        s.band(q, out, 0.021, 0.0045, hide, trunk, whole=True)
    # The loop that carries the wand's sheath.
    top = coat_at(97.0, (TOP - WAIST + 0.002) / (TOP - HEM), 0.0115)
    o = unit(top * [1, 0, 1])
    s.band(spline(np.array([top + [0, 0.014, 0] - o * 0.004, top + [0, 0.004, 0] + o * 0.0015, top - [0, 0.018, 0] + o * 0.003, top - [0, 0.050, 0] + o * 0.010]), 9), [o] * 9, 0.018, 0.0036, dark, "hips")
    s.knob(top - [0, 0.012, 0] + o * 0.0062, np.stack([np.cross([0, 1.0, 0], o), [0, 1.0, 0], o]), 0.0060, metal, "hips", deep=0.5)
    s.bones["belt"] = ("hips", tuple(map(float, top + o * 0.016 - [0, 0.172, 0.022])))
    s.orb_ring(-84, WAIST - 0.006, metal, dark, off=0.074, closed=True)


# --- the arms -----------------------------------------------------------------------------------------------------


# The folds of a sleeve on the arm: they gather inside the elbow and run down from the shoulder (degrees round it, share of its length).
SLEEVE = [
    ([(-24, 0.08), (8, 0.22), (48, 0.32)], 0.0080, 0.015),
    ([(158, 0.16), (118, 0.30), (66, 0.40)], 0.0085, 0.014),
    ([(-152, 0.12), (-108, 0.28), (-62, 0.38)], 0.0085, 0.014),
    ([(118, 0.62), (86, 0.70), (40, 0.68)], 0.0090, 0.012),
    ([(70, 0.86), (104, 0.78), (150, 0.80)], 0.0090, 0.012),
    ([(-60, 0.60), (-96, 0.68), (-140, 0.64)], 0.0085, 0.012),
    ([(12, 0.98), (4, 0.84), (16, 0.72)], 0.0080, 0.012),
    ([(-84, 0.98), (-92, 0.86), (-80, 0.76)], 0.0080, 0.012),
    ([(168, 0.98), (174, 0.90), (166, 0.80)], 0.0080, 0.012),
]


def arms(s):
    """Coat sleeves to below the elbow, turned back; navy gloves come out of them."""
    m = s.part.mark()
    navy = s.patch(300, 300, NAVY)
    weave(navy, 25, 0.02)
    hand(s.part, navy)
    g = s.patch(300, 260, NAVY)
    weave(g, 26, 0.02)
    relief.creased(g, [[(0.30, 0.62), (0.44, 0.68), (0.60, 0.64)], [(0.55, 0.80), (0.70, 0.76), (0.84, 0.81)], [(0.10, 0.74), (0.22, 0.79), (0.36, 0.76)]], 8, 1.1, 0.62)
    # One silver line down the back of each, to a ring of it at the wrist.
    g.line([(0.5, 0), (0.5, 0.90)], 0.016, SILVER).rect(0, 0.90, 1, 0.935, SILVER)
    relief.engraved(g, [[(0.476, 0), (0.476, 0.90)], [(0.524, 0), (0.524, 0.90)]], 0.007, 1.2, 0.70)
    sleeve(s.part, np.linspace(0.42, 0.626, 15), 0.004, g, push=lambda a, x: 0.0020 * np.sin(x * 130 + 1.6 * np.cos(a + 0.6)) * smooth(0.605, 0.575, x), cap=False)
    p = s.patch(600, 560, ICE)
    weave(p, 24, 0.014)
    x = np.linspace(0.148, 0.468, 28)
    long = x[-1] - x[0]
    for way, _, _ in SLEEVE:
        relief.creased(p, [[((c + 180) / 360, 0.12 + 0.88 * v) for c, v in spline(np.array(way) * [1 / 60, 1], 11)[1:10] * [60, 1]]], 7, 0.2, 0.68)
    relief.creased(p, [[(u, 0.13), (u + 0.004, 0.17), (u - 0.002, 0.20 + 0.02 * math.sin(40 * u))] for u in np.linspace(0.32, 0.68, 5)], 5, 0.5, 0.82)
    off = np.interp(x, [0.148, 0.19, 0.26, 0.36, 0.42, 0.468], [0.015, 0.021, 0.023, 0.022, 0.026, 0.028])
    sleeve(s.part, x, off, p, cols=41, push=lambda a, xx: -round_arm(np.degrees(a), (xx - x[0]) / long, SLEEVE, long), drop=0.006 * smooth(0.36, 0.46, x), run=0.12)
    # Turned back once: the pale lining outside, its edge bound, and not quite level.
    c = s.patch(520, 170, SNOW)
    weave(c, 26, 0.016)
    c.rect(0, 0.60, 1, 0.68, ICE_DARK)
    relief.creased(c, [[(x0, 0.36), (x0 + 0.05, 0.40), (x0 + 0.11, 0.38)] for x0 in (0.10, 0.42, 0.74)], 6, 1.0, 0.80)
    stitches(c, [(0, 0.56), (0.5, 0.56), (1, 0.56)], SNOW_DARK, 0.004, 60)
    prof = np.array([(0.462, 0.018), (0.446, 0.026), (0.441, 0.034), (0.447, 0.0385), (0.462, 0.0395), (0.480, 0.0405), (0.494, 0.0415), (0.501, 0.0395), (0.502, 0.033), (0.494, 0.022), (0.482, 0.006)])
    a = np.linspace(-math.pi, math.pi, 41)
    lean = 0.0050 * np.cos(a - 0.5) + 0.0025 * np.cos(2 * a + 1)
    rr = arm_radius(prof[:, 0])[:, None] + prof[:, 1:2] * (1 + 0.05 * np.cos(3 * a + 0.8) + 0.035 * np.cos(5 * a + prof[:, :1] * 50))
    q = np.stack([prof[:, :1] + lean, SHOULDER[1] + rr * np.cos(a) - 0.006 * (np.cos(a) < 0) * -np.cos(a), arm_z(prof[:, 0])[:, None] + rr * np.sin(a)], -1)
    s.part.grid(q, c, arm, away=np.array([0.474, SHOULDER[1], float(arm_z(0.474))]))
    s.part.mirror(m)


# --- the fur ------------------------------------------------------------------------------------------------------


def fox(s):
    """The fur: a thick roll that lies on both shoulders, open before, under rows of soft pointed locks."""
    open_ = 26
    b = np.linspace(open_, 360 - open_, 45)

    def middle(b):
        b = np.asarray(b, float)
        near = np.minimum(b, 360 - b)
        r = 0.116 + 0.006 * np.sin(near * D)
        x, z = ring(b * D, r * 1.20, r * 0.92, r * 0.90, 2.0)
        y = 1.384 - 0.050 * smooth(85, 20, near) - 0.006 * smooth(110, 180, near)
        return np.stack([x, y, z - 0.012], -1)

    path = middle(b)
    fat = 0.047 * smooth(open_ - 14, open_ + 14, np.minimum(b, 360 - b)) + 0.004
    fat = fat * (1 - 0.48 * smooth(105, 142, np.minimum(b, 360 - b)))  # flat behind: her hair falls over it
    s.part.tube(path, fat, s.plain(FUR[2]), "chest", sides=10, up=(0, 1, 0))
    looks = []
    for c in FUR:
        p = s.patch(90, 260, c)
        tone(p, [[(0, 0.55), (0.22, 0.55), (0.50, 1), (0, 1)]], (0.90, 0.92, 0.95))
        looks.append(p)
    rng = np.random.default_rng(12)
    h = styles.Hair.__new__(styles.Hair)
    h.part, h.ring, h.round, h.skins = s.part, -9.0, 0.0, looks
    # Round the roll from inside over the top to the outer edge below: `c` is the angle about its middle.
    for row, (c, long) in enumerate(((150, 60), (112, 62), (72, 66), (34, 66), (-4, 60))):
        n = 34
        for k in range(n):
            at = open_ + 3 + (k + 0.5 * (row % 2) + rng.uniform(-0.2, 0.2)) / n * (354 - 2 * open_)
            at = float(np.clip(at, open_ + 2, 358 - open_))
            steps = np.linspace(0, 1, 5)
            along = at + rng.uniform(-5, 5) * steps + (6 if at < 180 else -6) * -steps
            mid = middle(along)
            out = unit((mid - [0, 0, -0.012]) * [1, 0, 1])
            size = float(np.interp(at, b, fat))
            ang = (c + rng.uniform(-8, 8) - long * rng.uniform(0.85, 1.2) * steps) * D
            away = out * np.cos(ang)[:, None] + np.array([0, 1.0, 0]) * np.sin(ang)[:, None]
            q = mid + away * (size + 0.003 + 0.020 * rng.uniform(0.5, 1.3) * steps**2)[:, None]
            first = len(s.part.chunks)
            h.blade(q, rng.uniform(0.013, 0.019) * (0.55 + 0.45 * size / 0.051), raw=True, up=spline(away, 8), weights="chest", root=0.55, belly=0.35, tip=0.02, thick=0.42, cup=0.25, skin=(k + row) % 3 if row < 4 else 1, n=8, sides=4, fine=1.3, straight=(0.0, 1.0))
            ch = s.part.chunks[first]
            ch[1] = unit(ch[1] * 0.20 + np.repeat(np.vstack([away[:1], spline(away, 8), away[-1:]]), 5, 0) * 0.9)
            ch[5] = np.asarray(ch[5]) * (0.45 if row == 4 else 0.15)
    brush(s, h, middle(open_ + 9), rng)
    # A silver chain holds its two ends together, and carries a crystal.
    silver = s.plain(SILVER, "metal")
    ends = [middle(v) + [0, 0.004, 0.052] for v in (360 - open_ - 6, open_ + 6)]
    for e in ends:
        s.part.blob(e, (0.015, 0.015, 0.009), silver, "chest", n=8)
    mid = (ends[0] + ends[1]) / 2 + [0, -0.045, 0.014]
    s.part.tube(spline([ends[0], (ends[0] + mid) / 2 + [0, -0.008, 0.006], mid, (ends[1] + mid) / 2 + [0, -0.008, 0.006], ends[1]], 13), 0.0040, silver, "chest", sides=6)
    c = mid + [0, -0.028, 0.004]
    s.part.blob(mid + [0, -0.002, 0], (0.010, 0.008, 0.008), silver, "chest", n=6)
    face = s.patch(100, 100, CRYSTAL)
    face.poly([(0, 0), (0.42, 0), (0.30, 1), (0, 1)], "#6fa9c6").poly([(0.62, 0.1), (0.78, 0.1), (0.70, 0.8)], "#dff2f8")
    v = np.array([[0, 0.027, 0], [0, 0.010, 0], [0, -0.010, 0], [0, -0.036, 0]])
    b6 = np.linspace(0, TAU, 7)
    q = np.stack([c + vi + ri * np.stack([np.sin(b6), b6 * 0, np.cos(b6) * 0.8], -1) for vi, ri in zip(v, (0.0005, 0.016, 0.014, 0.0005))])
    s.part.grid(q, face, "chest", away=c)


def brush(s, h, top, rng):
    """The fox's tail: it hangs from the end of the fur on her left breast, full below the middle and pale at its tip."""
    way = spline(np.array([top + [0.004, -0.012, 0.010], top + [0.016, -0.075, 0.030], top + [0.022, -0.140, 0.034], top + [0.021, -0.205, 0.028], top + [0.014, -0.255, 0.024]]), 13)
    h.name, h.bones, h.springs = s.name, s.bones, s.springs
    joints = way[[0, 4, 8, 12]]
    w = h.chain("tail", joints, stiff=3.2, gravity=0.25, drag=0.42, radius=0.03)
    s.bones[f"{s.name}:tail0"] = ("chest", tuple(map(float, joints[0])))
    k = np.linspace(0, 1, 13)
    fat = np.interp(k, [0, 0.15, 0.45, 0.70, 0.90, 1], [0.020, 0.024, 0.031, 0.030, 0.017, 0.004])
    s.part.tube(way, fat, s.plain(FUR[2]), w, sides=10, up=(0, 0, 1))
    pale = s.patch(90, 260, "#cfd6da")
    h.skins = [*h.skins, pale]
    for row, at in enumerate(np.linspace(0.0, 0.86, 9)):
        n = 9
        for i in range(n):
            ang = (i + 0.5 * (row % 2) + rng.uniform(-0.15, 0.15)) / n * TAU
            away = np.array([math.sin(ang), 0, math.cos(ang)])
            steps = np.linspace(0, 1, 5)
            on = np.clip(at + rng.uniform(0.19, 0.27) * steps, 0, 1.02)
            mid = np.stack([np.interp(on, k, way[:, j]) for j in range(3)], 1)
            size = np.interp(on, k, fat)
            q = mid + away * (size + 0.002 + 0.007 * rng.uniform(0.4, 1.3) * steps**2)[:, None] - [0, 0.010, 0] * steps[:, None] ** 2
            first = len(s.part.chunks)
            h.blade(q, rng.uniform(0.013, 0.017) * (0.6 + 0.4 * size[0] / 0.031), raw=True, up=np.repeat(away[None], 7, 0), weights=w, root=0.55, belly=0.35, tip=0.02, thick=0.42, cup=0.25, skin=3 if at > 0.62 else (i + row) % 2, n=7, sides=4, fine=1.3, straight=(0.0, 1.0))
            ch = s.part.chunks[first]
            ch[1] = unit(ch[1] * 0.20 + away * 0.9)
            ch[5] = np.asarray(ch[5]) * (0.45 if at > 0.8 else 0.15)


def lower(s):
    legwear.slim(s, NAVY, 0.430)
    legwear.each(s, legwear.footwear, SNOW, 0.415, off=0.006, sole="#4a5260", heel=0.034, peak=0.030, garters=(0.170,), strap=NAVY, clasp=s.plain("#c3ccd8", "metal"), cap=SNOW_DARK, counter=SNOW_DARK, cuff=(SNOW_DARK, 0.030), thread="#7d8799")


def outfit():
    from pack import Entry

    s = Suit("outfit:isolde")
    s.low = s.drops(WAIST, 0.085, (0.70, 0.15), (0.70, -0.16), 0.335, 60, shins=(0, 45), sides=(40, 108))
    lower(s)
    tunic(s)
    coat(s)
    straps(s)
    arms(s)
    fox(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# How she wears it, from the crown down: height, how far it goes round to each side of the middle of her back in degrees, and off the head.
DOME = curve([14, 19, 23, 27, 31, 34.6, 37.6, 39.8, 41.2, 41.9], [[76, 4.6], [92, 4.6], [108, 4.5], [122, 4.4], [128, 4.2], [138, 3.9], [180, 3.4], [180, 2.7], [180, 1.9], [180, 1.2]])
# From there it hangs free: height, half its breadth, how far behind her its middle lies, how far behind her its sides.
LONG = curve([0.90, 1.05, 1.20, 1.32, 1.40, 1.46, 1.51, 1.56], [[0.088, 0.186, 0.150], [0.098, 0.190, 0.150], [0.107, 0.193, 0.146], [0.111, 0.191, 0.138], [0.111, 0.182, 0.118], [0.107, 0.165, 0.082], [0.103, 0.149, 0.040], [0.101, 0.137, 0.008]])
STRANDS = (0, 0.13, 0.31, 0.45, 0.63, 0.77, 0.90, 1)  # where one broad strand ends and the next begins, across her back


def mane(h, turn, off, end, notch, rows, per, more=0):
    """
    All her hair behind as one surface: a smooth dome from the crown, then one long line down. Towards the ends it parts into a few broad strands.
    `turn`: how far those are shifted, `off`: how far out it lies, `end(c)`: how low it reaches at `c`, -1 her right and 1 her left,
    `notch`: how high the strands part, `more`: by how many degrees it goes further forward beside the neck.
    """
    cuts = np.clip(np.array(STRANDS) + turn * np.sin(np.pi * np.array(STRANDS)), 0, 1) * 2 - 1
    c = np.concatenate([np.linspace(a, b, per, endpoint=False) for a, b in zip(cuts[:-1], cuts[1:])] + [[1.0]])
    k = np.minimum(np.searchsorted(cuts, c, side="right") - 1, len(cuts) - 2)
    x = (c - cuts[k]) / (cuts[k + 1] - cuts[k])  # across its own strand
    ridge = np.sin(np.pi * x) ** 0.6
    out = []
    hang = lambda y, b, lift: np.stack(np.broadcast_arrays((LONG(y)[0] + lift) * np.sin(b), y, -(LONG(y)[2] + (LONG(y)[1] - LONG(y)[2]) * np.cos(b)) - lift * np.cos(b)), -1)
    top = h.skin(0, 41.9, 1.2)[0]
    out.append(np.repeat(np.array([[0, top[1] + 0.0004, h.skin(np.array([0, 180]), 41.9, 1.2)[0][:, 2].mean()]]), len(c), 0))
    for y in (41.9, 41.3, 40.3, 38.9, 37.0, 34.8, 32.2, 29.4, 26.6, 23.8, 21.0, 18.2, 15.4):
        b, o = DOME(y)
        b = min(180, b + more * float(smooth(30, 20, y)))
        on = h.skin(180 - c * b, y, o + off / U)[0]
        # From the back of the head on it goes over into the fall, without following the skull in to the neck.
        free = float(smooth(24, 13, y))
        out.append(on * (1 - free) + hang(CHIN + y * U, c * min(b, 91.0) * D, off) * free)
    first = out[-1][:, 1].mean()
    low = end(c) + notch * (1 - np.sin(np.pi * x) ** 0.75) * (0.75 + 0.5 * np.sin(k * 2.4) ** 2)
    for t in np.linspace(0, 1, rows + 1)[1:]:
        y = first + (low - first) * t
        half, deep, side = np.moveaxis(LONG(y), -1, 0)
        b = c * (76 + 4 * smooth(0, 0.35, t) + more * smooth(0.25, 0, t)) * D
        lift = off + 0.0060 * smooth(0.12, 0.75, t) * (ridge - 0.45) - 0.010 * smooth(0.90, 1.0, t)
        out.append(np.stack([(half + lift) * np.sin(b), y, -(side + (deep - side) * np.cos(b)) - lift * np.cos(b)], -1))
    q = np.stack(out)
    # Where the dome goes over into the fall, nothing may bend.
    for _ in range(4):
        q[9:20] = 0.5 * q[9:20] + 0.25 * (q[8:19] + q[10:21])
    return q, cuts


def hair():
    """
    Never cut, only combed: straight, heavy and smooth, to the small of her back. Parted a little to her left, it opens over the high brow
    like a curtain; before each ear hangs a straight lock, cut level at the chin.
    """
    h = Locks("hair:isolde", planes.refined(), 9, base=199)
    at = lambda a, y, o: h.skin(a, y, o)[0]
    close = 2 if styles.CLOSE else 1
    # The scalp under all roots.
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 9))
    rim = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33.6, 31.6, 27, 24, 20, 17, 11, 6])
    h.part.grid(h.skin(aa, 41.4 * (1 - k) + rim * k, 1.3 - 0.9 * (k > 0.99))[0], h.picture(60, 60, base=182), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])

    # Three chains behind, side by side, and every place shares their weights across: it follows her as one sheet, not lock by lock.
    chains = [h.chain(f"back{i}", np.array([[x, y, z] for y, z in ((1.515, -0.125), (1.430, -0.160), (1.310, -0.182), (1.190, -0.186), (1.070, -0.184), (0.950, -0.180))]), stiff=5.0, gravity=0.35, drag=0.5, radius=0.055) for i, x in enumerate((-0.072, 0.0, 0.072))]

    def sheet(v):
        c = np.clip(v[:, 0] / 0.080, -1, 1)
        out = {}
        for w, share in zip(chains, (np.clip(-c, 0, 1), 1 - np.abs(c), np.clip(c, 0, 1))):
            for bone, x in w(v).items():
                out[bone] = out.get(bone, 0) + x * share
        # Four bones a place at most: the strongest.
        names, m = list(out), np.stack(list(out.values()))
        m = m * (m >= np.sort(m, 0)[-4])
        m /= np.maximum(m.sum(0), 1e-9)
        return {n: m[i] for i, n in enumerate(names)}

    # Behind, in two layers: the lower one is darker, longer, and shows between the strands of the upper one.
    for turn, off, end, notch, base, lit in ((0.055, -0.006, lambda c: 0.955 + 0.105 * np.abs(c) ** 2.2, 0.070, 160, False), (0.0, 0.0, lambda c: 0.980 + 0.105 * np.abs(c) ** 2.2, 0.120, 199, True)):
        q, cuts = mane(h, turn, off, end, notch, 18 * close, (7, 10)[close - 1], 4 if lit else 26)
        h.base = base
        mid = q[:, q.shape[1] // 2]
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))])
        vs = long / long[-1]
        rng = np.random.default_rng(5)
        # Between two strands a line that gets stronger towards the ends; on each strand one or two fine ones.
        ways = [([(1 + c, a), (1 + c, 0.75), (1 + c, 0.99)], 4.5, 0.62) for c in cuts[1:-1] for a in [rng.uniform(0.36, 0.52)]]
        for a, b in zip(cuts[:-1], cuts[1:]):
            for w in (0.40, 0.64)[: 1 + (b - a > 0.3)]:
                x0 = 1 + a + (b - a) * (w + rng.uniform(-0.06, 0.06))
                ways.append(([(x0, rng.uniform(0.50, 0.70)), (x0, 0.85), (1 + a + (b - a) * (0.5 + (w - 0.5) * 0.4), rng.uniform(0.93, 0.98))], 2.6, 0.80))
        # A few that run down all the way, over the dome too.
        ways += [([(c, 0.10 + 0.05 * (i % 2)), (c, 0.30), (c, 0.62)], 2.4, 0.80) for i, c in enumerate((0.40, 0.66, 0.88, 1.21, 1.45, 1.67))]
        lights = [z for a, b in ((0.30, 0.62), (0.70, 1.16), (1.24, 1.72)) for z in h.torn(0.150 + rng.uniform(-0.004, 0.004), 0.020, a, b, 5)] if lit else ()
        p = h.picture(900, 900, lines=ways, lights=lights)
        inside = h.picture(60, 60, base=146)
        # Its own v for each row: the dome has many short ones.
        first = len(h.part.chunks)
        h.part.sheet(q, 0.004, p, sheet, (0, 0, SHOWS, 1), lining_patch=inside, away=np.stack([mid[:, 0] * 0, np.minimum(q[..., 1].mean(1), CHIN + 0.14), mid[:, 0] * 0], 1), as_one=True)
        chunk = h.part.chunks[first]
        chunk[2][1][:, 1] = np.repeat(vs, q.shape[1])
        h._light(chunk)

    # Before each ear a lock of four strands, no two as broad; they bend a little towards the chin and are cut level, though not to a hair.
    h.base = 199
    for m, end in ((-1, 1.412), (1, 1.428)):
        side = lambda v, m=m: np.asarray(v, float) * [m, 1, 1]
        w = h.chain(f"fore{(m + 1) // 2}", [side([0.100, 1.555, 0.040]), side([0.098, 1.485, 0.046]), side([0.090, end, 0.052])], stiff=5.0, gravity=0.3, drag=0.5, radius=0.012)
        for a, out, back, wide, up_, tip, light in (
            (11, 0.0000, -0.020, 0.0150, 0.004, 0.42, None),
            (4, 0.0020, -0.007, 0.0135, -0.004, 0.50, (0.40, 0.04)),
            (-3, 0.0035, 0.007, 0.0115, 0.002, 0.45, (0.42, 0.04)),
            (-8, 0.0030, 0.016, 0.0060, 0.013, 0.12, None),
        ):
            low = [side([0.1000 + out, 1.515, 0.040 + back]), side([0.0995 + out, 1.480, 0.043 + back]), side([0.0960 + out, 1.448, 0.048 + 0.90 * back]), side([0.0880 + out, end + up_, 0.054 + 0.72 * back])]
            way = np.stack([at((46 + a) * m, 39.6, 2.6), at((60 + a) * m, 34.6, 4.0), at((68 + a) * m, 28, 4.6), at((73 + a) * m, 21, 4.8), *low])
            up = unit(way * [1, 0, 1] + [0, 0, 0.02])
            up[0] = unit(up[0] + [0, 1.4, 0])
            h.skins = [h.painted(max(1.2, wide / 0.0075), 1, light, 0.6)]
            h.blade(way, wide, raw=True, up=spline(up, 26), weights=w, n=26, root=0.50, belly=0.55, tip=tip, thick=0.42, cup=0.16, fine=2.6, straight=(0, 1), sides=8)

    # The curtain: broad and calm, two to each side, a narrow one inside them; the high brow stays free between. Each comes out of the parting.
    root = dict(front=True, whorl=False, root=0.62, belly=0.42, bulge=0.7)
    for path, wide, lines, light in [
        ([(3.4, 39.8, 1.9), (-1.6, 37.6, 3.4), (-8.6, 33.4, 4.3), (-14.0, 27.6, 4.6), (-17.0, 20.6, 4.5), (-17.9, 13.4, 4.1)], 3.0, 2, (0.40, 0.045)),
        ([(3.6, 39.2, 2.0), (-0.4, 36.6, 3.6), (-5.6, 32.4, 4.6), (-10.6, 27.4, 4.7), (-14.2, 21.8, 4.1)], 2.6, 1, (0.43, 0.045)),
        ([(3.8, 38.4, 2.1), (1.2, 35.6, 3.8), (-2.4, 32.0, 4.6), (-6.4, 28.6, 4.3), (-10.0, 25.4, 3.5)], 1.8, 1, None),
        ([(4.4, 39.8, 1.9), (9.0, 37.4, 3.4), (13.8, 32.6, 4.4), (16.8, 26.4, 4.6), (17.9, 19.6, 4.4), (17.9, 13.8, 4.0)], 2.9, 2, (0.40, 0.045)),
        ([(4.4, 39.2, 2.0), (7.4, 36.4, 3.6), (11.0, 31.8, 4.6), (14.0, 26.8, 4.4), (15.8, 22.0, 3.8)], 2.4, 1, (0.43, 0.045)),
        ([(4.4, 38.4, 2.1), (6.4, 35.2, 3.8), (9.2, 30.8, 4.3), (11.8, 27.0, 4.1), (13.4, 23.8, 3.5)], 2.2, 1, None),
        ([(4.2, 37.6, 2.2), (5.0, 34.6, 3.7), (6.6, 31.2, 4.1), (8.6, 27.8, 3.4)], 1.4, 1, None),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), **root)
    # One fine strand has come loose from it and falls beside the nose.
    h.lock([(3.6, 38.0, 2.8), (2.6, 35.0, 4.1), (0.8, 30.6, 4.9), (-0.8, 25.8, 4.4), (-1.6, 21.6, 3.4)], 0.75, h.painted(1.2, 0, None, 0.6), front=True, belly=0.5, whorl=False)
    return h
