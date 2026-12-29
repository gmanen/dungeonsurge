"""Shade, assassin: most people who have met her did not notice.

A tunic of charcoal wool, wrapped over itself and belted, over plain hose; dark bands wound round the forearms. The one
pale thing is a scarf of ash grey with a violet edge, its single tail down the back. The eyes are the only red.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
import hale
from body import CHIN, hand, on_torso, ring, sleeve, trunk
from brakk import roll
from elin import round_arm, shaded
from drawn import pen, tone, under, wedge
from herohair import Wig
from mesh import TAU, curve, smooth, spline, unit
from planes import U
from outfits import D, Suit, boots, legs, stitches, weave
from veska import BELT, hang

FELT = "#6c6a70"
WOOL, WOOL_DARK, SHIRT = "#5a5a62", "#3b3b43", "#2f2e36"
ASH, ASH_DARK, VIOLET = "#b0aa9f", "#7c7770", "#5f4c70"
WRAP_PALE = "#5b5960"
HIDE, HIDE_DARK, HOSE, BOOT, CUFF, WRAP = "#43352f", "#2b2220", "#37363e", "#29262a", "#353136", "#2d2b31"
SHADE, INK = (0.70, 0.70, 0.80), (0.42, 0.42, 0.50)
ASH_SHADE, ASH_INK = (0.74, 0.72, 0.80), (0.50, 0.48, 0.55)
LEG, UP = 1.035, 0.95 * 0.035


# --- the build: slight and quick --------------------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.03 * smooth(1.10, 1.32, y)[..., None]
    waist = 0.075 * np.exp(-(((y - 1.115) / 0.075) ** 2))[..., None]
    hips = 0.025 * np.exp(-(((y - 0.93) / 0.075) ** 2))[..., None]
    return (np.array([0.955, 1, 0.965]) + chest * np.array([0.6, 0, 0.4]) + (hips - waist) * np.array([1, 0, 0.8])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.152, 0.128, 0.108, 0.100, 0.060, 0.032, 0.024])
EAR = np.array([0.0800, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.still, 0.0011, runs_out=42, ends=(84, 40))
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.still, _wide, LEG, UP, hairline, breast=1.36)


# --- the tunic --------------------------------------------------------------------------------------------------------------


def over(a, t):
    return 0.017 + 0.011 * np.exp(-((a / 66) ** 2)) * np.exp(-(((t - 0.50) / 0.30) ** 2))


LONG = 1.402 - BELT + 0.02  # of the tunic above the belt
STRAP = [(-22, 1.318), (6, 1.290), (40, 1.262), (90, 1.236), (140, 1.262), (176, 1.300), (196, 1.322)]
# Where the strap of the mantle draws the wool in, and the folds it falls in above the belt: (points, deep, wide).
PRESSED = [([(b, (1.402 - y) / LONG) for b, y in STRAP[1:-1]], 0.0060, 0.015)]
PULLS = PRESSED + [
    ([(62, 0.62), (68, 0.80), (64, 1.02)], 0.012, 0.015), ([(94, 0.58), (90, 0.78), (95, 1.02)], 0.012, 0.015),
    ([(128, 0.56), (134, 0.78), (130, 1.02)], 0.013, 0.016), ([(170, 0.60), (164, 0.80), (168, 1.02)], 0.011, 0.015),
    ([(-150, 0.52), (-156, 0.76), (-152, 1.02)], 0.012, 0.016), ([(-116, 0.54), (-112, 0.76), (-117, 1.02)], 0.012, 0.015),
    ([(-90, 0.48), (-95, 0.70), (-92, 1.02)], 0.011, 0.015),
]
# On the half that lies over it they run to where it is tied, at her left hip.
DRAWN = [
    ([(-52, 0.52), (-36, 0.76), (-24, 1.02)], 0.0095, 0.015), ([(-24, 0.62), (-6, 0.80), (6, 1.02)], 0.0095, 0.014),
    ([(-74, 0.44), (-62, 0.72), (-55, 1.02)], 0.0095, 0.015), ([(16, 0.70), (26, 0.86), (32, 1.02)], 0.0080, 0.012),
]


def tunic(s):
    q = s.patch(420, 160, SHIRT)
    weave(q, 3, 0.02)
    s.wrap(1.22, 1.405, 0.006, q, rows=8, cols=41)
    p = s.patch(1100, 420, WOOL)
    weave(p, 7, 0.020)
    ways = [[((c + 180) / 360, v) for c, v in way] for way, _, _ in PULLS[1:]]
    tone(p, [shaded(spline(np.array(w), 12), 0.030) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    # Seams under the arms and down the back; a shoulder that rubbed through under a strap and was closed with black.
    for u in (0.25, 0.75, 0.02):
        relief.creased(p, [[(u, 0.04), (u + 0.003, 0.5), (u, 1.0)]], 8, 1.1, 0.68)
        stitches(p, [(u + 0.009, 0.06), (u + 0.012, 0.5), (u + 0.009, 0.98)], "#82828c", 0.0024, 26)
    relief.mended(p, [(0.845, 0.16), (0.915, 0.13), (0.925, 0.33), (0.852, 0.35)], WOOL_DARK, "#8c8c96", 0.5)
    # Open at the throat in a narrow V; the scarf fills it.
    hi = lambda a: 1.402 - 0.060 * np.exp(-((a / 17) ** 2)) - 0.012 * np.exp(-(((np.abs(a) - 90) / 34) ** 2))
    s.wrap(BELT - 0.02, hi, lambda a, t: over(a, t) - relief.creases(a, t, PULLS, LONG), p, rows=24, cols=77, thick=0.007, lining=s.plain(WOOL_DARK))
    # The right half lies over the left: from the throat down to the left hip, its edge bound in the darker cloth.
    t = np.linspace(0, 1, 28)
    ys = 1.392 + (BELT - 0.012 - 1.392) * t
    edge = curve([0, 0.25, 0.6, 1], [-6, 14, 36, 54])(t)
    back = curve([0, 0.2, 0.5, 1], [-40, -62, -78, -84])(t)
    w = np.linspace(0, 1, 37)
    a = back[:, None] + (edge - back)[:, None] * w
    lift = 0.0005 + 0.012 * smooth(0.0, 0.25, w)[None]
    # Deeper than what lies under it, a fold would come out on the other side.
    sink = relief.creases(a, t[:, None], DRAWN + PRESSED, LONG) * smooth(0.0, 0.22, w)[None]
    off = over(a, 1 - t[:, None] * 0.98) + lift - sink
    r = s.patch(620, 520, WOOL)
    weave(r, 8, 0.020)
    u_at = lambda c, v: (c - np.interp(v, t, back)) / (np.interp(v, t, edge) - np.interp(v, t, back))
    ways = [[(float(u_at(c, v)), v) for c, v in way] for way, _, _ in DRAWN]
    tone(r, [shaded(spline(np.array(k), 12), 0.060) for k in ways], SHADE)
    relief.creased(r, ways, 9, 0.8, 0.66)
    # The binding is quilted leather, worn grey where a hand goes in under it.
    r.rect(0.915, 0, 1, 1, WOOL_DARK)
    relief.creased(r, [[(0.913, 0.0), (0.913, 0.5), (0.913, 1.0)]], 9, 1.4, 0.62)
    stitches(r, [(0.957, 0.02), (0.957, 0.5), (0.957, 0.98)], "#82828c", 0.0060, 34)
    q = np.array([[on_torso(x * D, y, float(o))[0] for x, o in zip(ra, ro)] for ra, ro, y in zip(a, off, ys)])
    s.part.sheet(q, 0.006, r, trunk, away=np.stack([ys * 0, ys, ys * 0], 1), lining_patch=s.plain(WOOL_DARK))
    # Three flat pockets sewn on the breast, each with its flap, for what is not to be heard.
    for k in range(3):
        a0, y0 = -12 + 13.0 * k, 1.222 - 0.009 * k
        for lid in (False, True):
            uu, vv = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 6))
            half, long, up = (5.4, 0.024, 0.005) if lid else (4.7, 0.068, 0.0)
            aa, yy = a0 + 1.2 * vv * (not lid) + half * uu * (1 - 0.05 * vv), y0 + up - long * vv * (1 - 0.10 * np.abs(uu) ** 3) - 0.0018 * uu
            swell = np.sqrt(np.clip(1 - uu**4, 0, 1)) * np.sin(np.pi * np.clip(vv * 0.8 + 0.2, 0, 1)) ** 0.5
            tt = (1.392 - yy) / (1.392 - BELT + 0.012)
            o = over(aa, 1 - tt * 0.98) + 0.0125 + (0.0095 if lid else 0.0015) + (0.003 if lid else 0.0085) * swell
            g = np.array([[on_torso(x * D, y, float(z))[0] for x, y, z in zip(*l)] for l in zip(aa, yy, o)])
            c = s.patch(110, 60 if lid else 150, HIDE if lid else WOOL_DARK)
            rim = [(0.07, 0.0), (0.08, 0.5), (0.10, 0.93), (0.9, 0.93), (0.92, 0.5), (0.93, 0.0)] if not lid else [(0.06, 0.0), (0.07, 0.80), (0.5, 0.86), (0.93, 0.80), (0.94, 0.0)]
            stitches(c, rim, "#82828c" if not lid else "#8a6f58", 0.016, 26)
            s.part.sheet(g, 0.003, c, trunk, away=np.stack([yy[:, 0] * 0, yy[:, 0], yy[:, 0] * 0], 1), lining_patch=s.plain(WOOL_DARK))
        at, fr = on_torso((a0) * D, y0 - 0.0115, float(over(a0, 0.5)) + 0.027)
        s.part.blob(at, (0.0042, 0.0042, 0.0030), s.plain(hale.STEEL_LOW, "metal"), trunk, axes=fr, n=6)


def skirt(s):
    def part(w, seed, folds, box):
        p = s.patch(w, 330, WOOL)
        weave(p, seed, 0.020)
        tone(p, [*[wedge(f + 0.01, 0.03, f + 0.03, 1.0, 0.14) for f in folds], under(0.14, 0.012, 4)], SHADE)
        tone(p, [wedge(f + 0.005, 0.10, f + 0.02, 1.0, 0.055) for f in folds], SHADE)
        # Gathered under the belt.
        relief.creased(p, [[(f + o, 0.10), (f + o * 1.1, 0.2), (f + o * 1.25, 0.30 + 0.9 * abs(o))] for f in folds for o in (-0.11, -0.05, 0.07, 0.13)], 7, 1.0, 0.72)
        relief.creased(p, [[(f, 0.08), (f + 0.01, 0.5), (f + 0.02, 0.92)] for f in folds], 9, 1.1, 0.66)
        relief.strapped(p, [(0.885, 1.0)], WOOL_DARK, 1.0)
        for b in box:
            p.rect(*b, WOOL_DARK)
        stitches(p, [(0.0, 0.925), (0.5, 0.925), (1.0, 0.925)], "#82828c", 1.9 / w, w // 15)
        if seed == 13:
            relief.darned(p, (0.66, 0.34), (0.70, 0.60), "#8c8c96", 7, 0.018, 0.0050)
        return p

    # Behind one piece, in front two that overlap like the breast; open at both sides.
    hang(s, 97, 263, 0.235, 0.022, part(760, 11, (0.25, 0.52, 0.78), ((0, 0, 0.03, 1), (0.97, 0, 1, 1))), folds=(-0.5, 0.04, 0.56), deep=0.022, uneven=0.012, cols=69, flare=0.17, lining=WOOL_DARK)
    hang(s, 8, 84, 0.225, 0.021, part(380, 12, (0.62,), ((0.94, 0, 1, 1),)), folds=(0.25,), deep=0.020, uneven=0.010, cols=33, flare=0.17, lining=WOOL_DARK)
    hang(s, -84, 50, 0.240, 0.031, part(640, 13, (0.24, 0.55), ((0, 0, 0.04, 1), (0.95, 0, 1, 1))), folds=(-0.5, 0.12), deep=0.024, uneven=0.012, cols=57, flare=0.17, lining=WOOL_DARK, slant=0.06)


def belt(s):
    b = s.patch(900, 80, HIDE)
    relief.tooled(b, "#7a6455", 0.14, 80)
    s.belt(BELT, 0.052, 0.010, 0.037, b)
    iron = s.plain(hale.STEEL_LOW, "metal")
    at, f = on_torso(-10 * D, BELT, 0.049)
    s.buckle(at, f, 0.026, 0.030, iron, trunk, 0.0044)
    way = [on_torso(-34 * D, BELT + y, 0.049)[0] for y in (0.031, 0.0, -0.031)]
    s.part.tube(way, 0.0085, s.plain(HIDE_DARK), trunk, sides=6, up=on_torso(-34 * D, BELT)[1][2], flat=0.45)


def frog(s):
    """What her dagger hangs in, at her left: a tongue of leather over the belt, and a loop round the sheath under its mouth."""
    hips = lambda v: {"hips": np.ones(len(v))}
    mouth, f = on_torso(76 * D, BELT - 0.050, 0.066)
    s.bones["belt"] = ("hips", tuple(map(float, mouth - [0.0238, 0.1120, 0.0359])))  # scene/figure.ts (hangAtHip) puts the sheath's mouth there
    s.bones["frog"] = ("hips", tuple(map(float, mouth)))  # the loop turns there with the sheath
    d = unit(np.array([0.30, -0.84, -0.42]))
    out = unit(f[2] - (f[2] @ d) * d)
    side = np.cross(d, out)
    hide = s.patch(120, 200, HIDE_DARK)
    for u in (0.12, 0.88):
        stitches(hide, [(u, 0.05), (u, 0.95)], "#7a6455", 0.022, 9)
    top = [on_torso(77 * D, BELT + y, o)[0] for y, o in ((0.012, 0.030), (0.031, 0.040), (0.026, 0.051), (-0.016, 0.053))]
    path = np.array([*top, mouth - out * 0.0215 + d * 0.004, mouth - out * 0.0205 + d * 0.030])
    s.band(path, np.vstack([[[0, 1.0, 0]], [unit(f[2] + [0, 1.5, 0])], np.repeat(f[2][None], 2, 0), np.repeat(out[None], 2, 0)]), 0.044, 0.004, hide, hips)
    loop = lambda v: {"frog": np.ones(len(v))}
    a = np.linspace(0, TAU, 21)
    c = mouth + d * 0.020 + side * 0.002
    ring_ = np.cos(a)[:, None] * side * 0.0385 + np.sin(a)[:, None] * out * 0.0215
    s.band(c + ring_, unit(ring_), 0.021, 0.0034, s.plain(HIDE), loop)
    for m in (-1, 1):
        s.part.blob(c + out * 0.0235 + side * 0.013 * m, (0.0038, 0.0038, 0.0026), s.plain(hale.STEEL_LOW, "metal"), loop, axes=np.stack([side, d, out]), n=6)


SLEEVE = [
    ([(-20, 0.10), (10, 0.28), (50, 0.40)], 0.0080, 0.015), ([(160, 0.20), (120, 0.38), (70, 0.48)], 0.0085, 0.014),
    ([(-150, 0.16), (-105, 0.34), (-60, 0.46)], 0.0085, 0.014), ([(-40, 0.62), (0, 0.72), (44, 0.66)], 0.0085, 0.013),
    ([(150, 0.68), (100, 0.76), (58, 0.70)], 0.0085, 0.013), ([(-140, 0.66), (-95, 0.76), (-54, 0.72)], 0.0085, 0.013),
]
TURN = 0.135  # how much of the forearm one turn of the band goes on


def wound(a, v):
    """How far one turn lies over the one before: each begins under its neighbour and ends in an edge of its own."""
    k = (v - 0.10 + 0.07 * (1 - np.abs(a) / math.pi)) / TURN
    k = k - np.floor(k)
    return 0.0042 * smooth(0.0, 0.80, k) * (1 - smooth(0.90, 1.0, k))


def arms(s):
    m = s.part.mark()
    g = s.patch(300, 300, WRAP)
    weave(g, 25, 0.02)
    hand(s.part, g)
    # Bands wound round the forearm, each over the one before.
    b = s.patch(360, 420, WRAP)
    weave(b, 26, 0.025)
    for k in range(-1, 8):
        v = TURN * k
        b.line([(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.10)], 0.009, "#17161a")
        b.line([(0, v + 0.086), (0.5, v + 0.016), (1, v + 0.086)], 0.008, "#4a4750")
    x = np.linspace(0.425, 0.626, 46)
    sleeve(s.part, x, 0.0045, b, cap=False, push=lambda a, xx: wound((a + math.pi) % TAU - math.pi, (xx - 0.425) / 0.201))
    # A pale band at the wrist holds them, so that one dark hand on the other still reads as two.
    e = s.patch(300, 60, WRAP_PALE)
    weave(e, 28, 0.02)
    e.line([(0, 0.5), (1, 0.5)], 0.06, "#45434b")
    sleeve(s.part, np.linspace(0.600, 0.634, 6), 0.0088, e, cap=False)
    p = s.patch(460, 460, WOOL)
    weave(p, 27, 0.02)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.055) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    x = np.linspace(0.142, 0.442, 32)
    off = np.interp(x, [0.142, 0.20, 0.27, 0.36, 0.410, 0.442], [-0.002, 0.008, 0.015, 0.021, 0.028, 0.009])
    gather = lambda a, xx: 0.004 * np.cos(9 * a + 0.7) * smooth(0.37, 0.41, xx) * smooth(0.445, 0.425, xx)
    sleeve(s.part, x, off, p, cols=33, push=lambda a, xx: gather(a, xx) - round_arm(a / D, (xx - 0.142) / 0.300, SLEEVE, 0.300), drop=0.008 * smooth(0.3, 0.42, x))
    s.part.mirror(m)


# --- the scarf --------------------------------------------------------------------------------------------------------------


def scarf(s):
    ash = (ASH, ASH_SHADE, ASH_INK)
    roll(s, 0.100, 1.398, 0.044, 0.032, 2.0, -0.010, ash)
    roll(s, 0.088, 1.434, 0.024, 0.027, 5.0, 0.006, ash)
    # The tail: out from under the roll behind the left shoulder, down the back.
    line = spline([[0.070, 1.412, -0.098], [0.080, 1.360, -0.152], [0.086, 1.240, -0.176], [0.092, 1.080, -0.186], [0.102, 0.915, -0.216], [0.114, 0.755, -0.242]], 26)
    k = np.linspace(0, 1, 26)
    half = np.interp(k, [0, 0.12, 0.5, 1], [0.024, 0.042, 0.054, 0.066])
    w = np.linspace(-1, 1, 13)
    torn = np.array([0.0, 0.028, 0.006, 0.040, 0.014, 0.0, 0.034, 0.010, -0.006, 0.030, 0.002, 0.024, 0.0])
    side, out = unit(np.array([1.0, 0.05, 0.12])), np.array([0, 0.1, -1.0])
    q = np.stack([[c + side * h * x + out * (0.007 * math.cos(x * 4.2 + 2.0 * ki) * (0.4 + ki)) for x in w] for c, h, ki in zip(line, half, k)])
    q[-1, :, 1] += torn
    q[-2, :, 1] += torn * 0.35
    p = s.patch(260, 900, ASH)
    weave(p, 41, 0.02)
    tone(p, [wedge(0.30, 0.02, 0.40, 1.0, 0.20), wedge(0.76, 0.20, 0.66, 1.0, 0.14), under(0.07, 0.01, 2)], ASH_SHADE)
    relief.creased(p, [[(0.33, 0.05), (0.38, 0.5), (0.44, 0.95)], [(0.76, 0.22), (0.72, 0.6), (0.66, 0.92)]], 9, 1.1, 0.66)
    p.rect(0, 0, 0.075, 1, VIOLET).rect(0.925, 0, 1, 1, VIOLET)
    relief.creased(p, [[(0.085, 0.0), (0.085, 0.5), (0.085, 1.0)], [(0.915, 0.0), (0.915, 0.5), (0.915, 1.0)]], 7, 1.2, 0.70)
    # A blade went through it, and not through her.
    relief.darned(p, (0.36, 0.555), (0.62, 0.600), VIOLET, 9, 0.030, 0.010)
    joints = [line[i] for i in (4, 10, 15, 20, 25)]
    ends = np.array([j[1] for j in joints])
    near = s.chains("scarf", [joints], lambda v: (v[:, 0] * 0, np.interp(-v[:, 1], -ends, np.arange(5))), parent="chest", stiff=1.5, gravity=0.5, drag=0.38, radius=0.03)
    s.part.sheet(q, 0.005, p, near, away=line - out * 0.1, lining_patch=s.plain(ASH_DARK))


# --- the mantle -------------------------------------------------------------------------------------------------------------


# (angle, how deep, from where, to where, how far it wanders); both layers lie in the same folds, or one would come through the other.
FALLS = [(-30, 0.013, 0.30, 1.0, -5), (-56, 0.017, 0.22, 1.0, -4), (-82, 0.015, 0.34, 1.0, 1), (-108, 0.012, 0.22, 1.0, 4), (-134, 0.010, 0.30, 1.0, 5), (-157, 0.012, 0.34, 1.0, 4)]


def mantle(s):
    """Over the right shoulder only, and the arm that draws the blade: two layers of felt, the upper short and cut in a slant, closed
    at the breast with a strap. The other shoulder stays free for the scarf."""
    share = s.cloth_over(75).replace("left", "right")

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        arm = smooth(0.11, 0.20, -v[:, 0]) * smooth(1.40, 1.30, v[:, 1]) * smooth(150, 112, b) * smooth(20, 50, b)
        return {share: arm, "chest": 1 - arm}

    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34, 0.45],
        [[0.080, 0.074, 0.082], [0.118, 0.096, 0.104], [0.172, 0.130, 0.122], [0.214, 0.150, 0.136], [0.238, 0.160, 0.146], [0.250, 0.162, 0.154], [0.258, 0.162, 0.162], [0.262, 0.162, 0.168], [0.270, 0.162, 0.176]],
    )
    # From the breast bone round the right arm to the spine: angles run from -8 to -172.
    for lo, hi, reach, off, dyed, seed in (
        (-14, -170, [0.225, 0.300, 0.365, 0.330, 0.235], 0.0, WOOL_DARK, 51),
        (-6, -176, [0.115, 0.170, 0.225, 0.250, 0.190], 0.0125, FELT, 52),
    ):
        cols, rows = 69, 21
        a = np.linspace(lo, hi, cols)
        t = np.linspace(0, 1, rows) ** 0.92
        aa, tt = np.meshgrid(a, t)
        k = np.linspace(0, 1, cols)
        d = tt * curve([0, 0.25, 0.5, 0.75, 1], reach)(k)
        form = shape(d)
        # Room for her elbow, behind and at the side.
        f = off + 0.010 * smooth(0.12, 0.26, d) * np.exp(-(((aa + 116) / 34) ** 2)) - pleats.dips(aa, d / 0.25, FALLS, 7.0)
        x, z = ring(aa * D, form[..., 0] + f, form[..., 1] + f, form[..., 2] + f, 2.25)
        q = np.stack([x, 1.421 + off * 0.3 - d * pleats.hem(aa, seed, 0.03), z - 0.012], -1)
        p = s.patch(820, 420, dyed)
        weave(p, seed, 0.022)
        ways = []
        for c, deep, start, _, lean in FALLS:
            u = (c - lo) / (hi - lo)
            v = np.linspace(start * 0.25 / float(np.interp(u, k, d[-1])) + 0.12, 0.97, 8)
            ways.append([(float((c + lean * x * float(np.interp(u, k, d[-1])) / 0.25 - lo) / (hi - lo)), float(x)) for x in v if v[0] < 0.9])
        ways = [w for w in ways if w]
        tone(p, [*[shaded(w, 0.034, True) for w in ways], under(0.06, 0.01, 3)], SHADE)
        relief.creased(p, ways, 9, 0.6, 0.66)
        if dyed == FELT:
            # Its edge is bound in leather, sewn on; and there is the shoulder seam.
            relief.strapped(p, [(0.925, 1.0)], HIDE, 0.9)
            p.rect(0, 0, 0.022, 1, HIDE).rect(0.978, 0, 1, 1, HIDE)
            stitches(p, [(0.03, 0.905), (0.5, 0.905), (0.97, 0.905)], "#8c8c96", 0.0032, 62)
            relief.creased(p, [[(0.47, 0.05), (0.475, 0.5), (0.47, 0.92)]], 9, 1.2, 0.64)
            stitches(p, [(0.482, 0.08), (0.487, 0.5), (0.482, 0.90)], "#8c8c96", 0.0032, 22)
        else:
            relief.strapped(p, [(0.955, 1.0)], WOOL_DARK, 0.8)
            stitches(p, [(0.02, 0.935), (0.5, 0.935), (0.98, 0.935)], "#6f6f7a", 0.0030, 66)
            relief.darned(p, (0.60, 0.72), (0.635, 0.88), "#8c8c96", 6, 0.012, 0.0036)
        s.part.sheet(q, 0.006, p, s.gives_way(near), away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(WOOL_DARK))
    # What keeps it on: a strap from its front edge under the left arm to its edge behind.
    way = spline(np.array(STRAP) * [1 / 60, 8], 44) / [1 / 60, 8]
    # Under the arm it lies closer, or it would come through the sleeve.
    spots = [on_torso(b * D, y, 0.0325 - 0.0115 * float(np.exp(-(((b - 106) / 13) ** 4)))) for b, y in way]
    s.band([c for c, _ in spots], [g[2] for _, g in spots], 0.026, 0.005, s.plain(HIDE), "chest")
    at, f = on_torso(2 * D, 1.293, 0.038)
    tilt = 0.24
    f = np.array([f[0] * math.cos(tilt) - f[1] * math.sin(tilt), f[0] * math.sin(tilt) + f[1] * math.cos(tilt), f[2]])
    s.buckle(at, f, 0.017, 0.019, s.plain(hale.STEEL_LOW, "metal"), "chest", 0.0034)


def outfit():
    from pack import Entry

    s = Suit("outfit:shade")
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74)
    # Trousers that end in strips of cloth wound round the shin, and soft low shoes: nobody hears them.
    legwear.tied(s, HOSE, 0.435, thread="#5a5862")
    legwear.each(s, legwear.wound, WRAP_PALE, top=0.440, low=0.142, turns=7, off=0.008, knot=HIDE_DARK)
    legwear.each(s, legwear.footwear, BOOT, 0.150, off=0.014, sole="#171517", heel=0.008, cap="#232025", cuff=(HIDE, 0.022), thread="#5a5862")
    tunic(s)
    skirt(s)
    belt(s)
    frog(s)
    arms(s)
    mantle(s)
    scarf(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


PARTING = [(5.0, 8.0), (4.4, 4.0), (3.4, -0.5), (2.6, -5.0), (2.0, -9.5)]  # from the brow back over the crown


def over_scarf(h, path, turn, low, wide):
    """A lock that begins on the head and ends in a point outside the scarf: its last places are (from the middle, height), in metres.
    Under the jaw the head faces the floor, and no `off` leads outwards there."""
    head = h.skin(*np.array(path, float).T)[0]
    out = np.array([math.sin(turn * D), 0, math.cos(turn * D)])
    p = np.vstack([head, [out * r + [0, y, 0] for r, y in low]])
    h.skins = [h.painted(wide / U / 2, 1, None, 0.75)]
    h.blade(p, wide, raw=True, up=spline(unit(p * [1, 0, 1]), 40), n=24, fine=1.4, root=0.45, belly=0.45, tip=0.0, thick=0.35, cup=0.25, sides=8)


def hair():
    """
    Straight and heavy, cut off level at the jaw, a little shorter at the nape; from a parting on her left the front falls over the right
    brow in one broad sheet, whose edge she looks past.
    """
    h = Wig("shade", 9, [32, 30, 27, 22, 14, 7.5, 6.0, 5.2], base=208, ground=178, head=planes.still())
    # The layer below: close to the neck and in shade, long enough to go into the scarf.
    h.base = 184
    for a, end in ((180, -1.4), (158, -1.8), (-158, -1.6), (137, -2.0), (-137, -2.0), (117, -2.4), (-117, -2.4)):
        h.put([(a, 17, -0.8), (a, 12, 0.4), (a, 6, 2.2), (a, end, 3.6)], 4.2, 2, None, 0.6, belly=0.80, tip=1.6, rows=12, whorl=False, root=0.9)
    h.base = 208
    # Over it one heavy surface from the crown to the hem, cut on a slant: down to the jaw before, shorter behind, and shorter on her
    # left than on her right. Every sheet of it runs out in a point of its own height.
    h.fall((80, 100, 117, 138, 155, 176, 196, 213, 235, 256, 280), (0.6, 2.4, 6.2, 5.2, 8.8, 6.4, 8.4, 4.4, 4.0, -0.4), points=5.0, off=((0, 3.4), (10, 3.8), (22, 4.2), (33, 3.2), (42, 3.0)), flat=1.7, lights=((0.10, 0.34), (0.62, 0.98), (1.40, 1.74)), parting=PARTING)
    # Two locks part from it behind. The longer one lies on the scarf.
    h.put([(139, 38, 2.4), (139, 31, 3.8), (138, 21, 4.3), (136, 12, 4.8), (131, 5.4, 6.6)], 1.8, 1, None, 0.8, whorl=False, root=0.4, belly=0.45, tip=0.6)
    over_scarf(h, [(-150, 38, 2.4), (-150, 31, 3.6), (-150, 21, 4.4)], -150, [(0.122, 1.505), (0.129, 1.464), (0.141, 1.428)], 0.022)
    # Before the ears, longest of all: two of different breadth, out from under the front. On her right they fall over the scarf's edge.
    side = dict(whorl=False, root=0.75, rows=20)
    h.put([(62, 36.5, 1.4), (75, 30, 3.2), (82, 20.0, 3.7), (82, 9.0, 3.3), (77, -1.2, 2.9)], 2.4, 1, None, 0.7, belly=0.60, tip=1.6, **side)
    over_scarf(h, [(-62, 36.5, 1.4), (-75, 30, 3.2), (-82, 20.0, 3.7)], -77, [(0.104, 1.505), (0.113, 1.462), (0.127, 1.418)], 0.028)
    for m, d in ((1, 1.2), (-1, -1.6)):
        h.put([(m * 50, 36.0, 1.8), (m * 62, 28.0, 3.4), (m * 71, 19.0, 3.2), (m * 73, 10.0, 2.7), (m * 69, 3.4 + d, 2.4)], 0.9, 1, None, 0.6, belly=0.55, tip=1.2, **side)
    # The front, from the parting: over to her right brow, and a short part to the left.
    root = dict(front=True, whorl=False, root=0.62, belly=0.45, tip=1.3)
    for path, wide, lines, light in [
        ([(5.6, 40.2, 1.6), (5.6, 38.6, 3.6), (10.4, 34.6, 4.2), (13.4, 29.6, 4.2), (14.8, 24.4, 3.8), (15.6, 18.6, 3.2)], 3.0, 2, None),
        ([(5.2, 40.2, 1.6), (5.0, 38.6, 3.6), (7.4, 34.6, 4.0), (10.2, 30.0, 4.1), (11.8, 26.4, 3.4)], 1.8, 1, None),
        ([(4.9, 40.2, 1.6), (4.8, 38.6, 3.4), (4.6, 35.4, 4.0), (5.6, 31.6, 3.8), (7.4, 28.2, 3.0)], 2.0, 1, None),
        ([(4.0, 40.4, 1.6), (3.4, 39.0, 3.6), (-6.6, 36.8, 4.2), (-12.8, 31.4, 4.3), (-15.2, 25.4, 4.0), (-16.6, 17.4, 3.2)], 3.3, 2, None),
        ([(4.4, 40.4, 1.6), (4.0, 39.0, 3.7), (-3.0, 36.0, 4.4), (-8.6, 30.8, 4.5), (-12.2, 24.6, 4.1), (-13.9, 18.4, 3.3)], 3.0, 2, (0.44, 0.05)),
        ([(4.8, 40.4, 1.6), (4.4, 39.0, 3.7), (-0.6, 35.2, 4.3), (-5.2, 30.0, 4.4), (-8.6, 24.6, 4.0), (-10.4, 19.8, 3.2)], 2.7, 1, (0.45, 0.05)),
        ([(5.0, 40.2, 1.6), (4.6, 38.6, 3.5), (1.6, 34.4, 4.0), (-1.8, 29.6, 4.1), (-4.4, 25.4, 3.6), (-6.2, 21.8, 2.9)], 2.0, 2, None),
    ]:
        h.put(path, wide, lines, light, 0.8, **root)
    return h
