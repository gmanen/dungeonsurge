"""Dorn, shieldbearer: he stands in front, and stays there.

As broad as a door: a heavy felt coat of deep blue with a quilted yoke, one pale band above its hem, closed at his
right with horn toggles; fat knitted cuffs, a girdle as wide as a hand, iron on his toes, a full beard.
"""

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, on_torso, ring, sleeve, trunk, leg
from elin import round_arm, shaded
from drawn import tone, under, wedge
from beards import Beard
from herohair import Wig
from mesh import curve, smooth, spline, unit
from outfits import D, Suit, gloves, guige, legs, stitches, weave

FELT, FELT_DARK, THREAD, BAND = "#3c4a6e", "#28314f", "#28314f", "#c2b292"
KNIT, KNIT_DARK, HIDE, EDGE = "#7f838c", "#565a66", "#6b4834", "#432e25"
GLOVE, TROUSERS, BOOT, IRON, HORN = "#54402f", "#453c39", "#57402f", "#8d99a3", "#cdbb95"
SHADE = (0.68, 0.66, 0.80)
KNIT_SHADE = (0.76, 0.74, 0.82)
BELT = 1.030
LEG, UP = 0.945, -0.95 * 0.055


# --- his build: short, a barrel of a chest, a belly, a neck like a post -------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.04 * smooth(1.08, 1.30, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.105) ** 2))[..., None]
    return (np.array([1.20, 1, 1.27]) + girth * np.array([0.17, 0, 0.12]) + chest * np.array([1, 0, 0.2])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.178, 0.176, 0.160, 0.138, 0.118, 0.112, 0.07, 0.035, 0.026])
EAR = np.array([0.0860, CHIN + 0.0880, -0.0100])
JAW = planes.under_chin(planes.stout)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.stout, _wide, LEG, UP, hairline)


def build(p, worn=False):
    """A neck like a post: as wide as his jaw, and it runs out into the shoulders."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.30 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.18 * k)
    return q


# --- the coat ------------------------------------------------------------------------------------------------


FRONT = -19  # where the coat closes, towards his right
QUILT = (17, 2.0)  # lozenges as large as a hand, round the yoke and down it


def bulge(a, t):
    """Padded, and a belly under it."""
    return 0.026 + 0.022 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.72) / 0.34) ** 2)) + 0.006 * smooth(0.5, 1, t)


# Where the coat is pulled: over the belly to the girdle, and in from under the arms. (angle, share of its length), how deep, how wide.
PULLS = [
    ([(58, 0.44), (47, 0.72), (40, 1.03)], 0.012, 0.015), ([(-62, 0.46), (-52, 0.72), (-47, 1.03)], 0.012, 0.015),
    ([(20, 0.66), (15, 0.84), (19, 1.04)], 0.009, 0.012), ([(-30, 0.74), (-34, 0.90), (-30, 1.04)], 0.008, 0.012),
    ([(92, 0.40), (76, 0.50), (56, 0.55)], 0.009, 0.013), ([(-92, 0.40), (-78, 0.52), (-62, 0.58)], 0.009, 0.013),
    ([(84, 0.68), (92, 0.86), (86, 1.04)], 0.011, 0.014), ([(-84, 0.66), (-93, 0.86), (-87, 1.04)], 0.011, 0.014),
    ([(116, 0.44), (134, 0.74), (138, 1.03)], 0.013, 0.016), ([(-114, 0.44), (-130, 0.74), (-140, 1.03)], 0.013, 0.016),
    ([(166, 0.60), (170, 0.82), (164, 1.04)], 0.010, 0.013), ([(-166, 0.66), (-160, 0.86), (-166, 1.04)], 0.010, 0.013),
]


def padded(s, w, h, seed, across, down):
    p = s.patch(w, h, FELT)
    weave(p, seed, 0.018)
    return relief.quilted(p, across, down, 0.62)


def unseen(chunk, gone):
    """Leaves out what always lies under something else."""
    chunk[3] = chunk[3][~gone(chunk[0])[chunk[3]].all(1)]


def coat(s):
    p = s.patch(1100, 460, FELT)
    weave(p, 7, 0.022)
    tone(p, [wedge(0.37, 0.98, 0.31, 0.44, 0.05), wedge(0.66, 0.98, 0.72, 0.48, 0.055), wedge(0.09, 0.98, 0.13, 0.45, 0.05), wedge(0.90, 0.98, 0.86, 0.5, 0.045), under(0.40, 0.006, 5)], SHADE)
    relief.creased(p, [[((c + 180) / 360, v) for c, v in way] for way, _, _ in PULLS], 9, 0.8, 0.66)
    u = 0.5 + FRONT / 360
    relief.creased(p, [[(u, 0.0), (u + 0.002, 0.5), (u, 1.0)]], 12, 1.1, 0.66)
    stitches(p, [(u + 0.016, 0.38), (u + 0.018, 0.7), (u + 0.016, 0.99)], BAND, 0.0024, 14)
    hi = lambda a: 1.402 - 0.012 * np.exp(-((a / 30) ** 2))
    s.wrap(BELT - 0.02, hi, lambda a, t: bulge(a, t) - relief.creases(a, t, PULLS, 0.39), p, rows=28, cols=97)
    unseen(s.part.chunks[-1], lambda q: q[:, 1] > 1.315)
    # The yoke lies over it, stuffed and quilted, as low as the breast; its edge is bound.
    y = padded(s, 1500, 210, 9, *QUILT)
    low = lambda a: 1.268 + 0.022 * smooth(60, 100, np.abs(a)) - 0.012 * smooth(120, 180, np.abs(a))
    top = lambda a: 1.408 - 0.010 * np.exp(-((a / 30) ** 2))
    way = lambda a: (a + 180) % 360 - 180

    def thick(a, t):
        full = relief.puff((a - FRONT) / 360, t, *QUILT) * smooth(0, 0.10, t)
        return bulge(way(a), t * 0.36) + 0.009 + 0.015 * full

    g = s.wrap(lambda a: low(way(a)), lambda a: top(way(a)), thick, y, rows=21, cols=137, span=(FRONT, FRONT + 360), thick=0.008, lining=s.plain(FELT_DARK), uv=(0, 0, 1, 1))
    relief.cushions(s.part.chunks[-3], *QUILT)
    unseen(s.part.chunks[-2], lambda q: q[:, 1] > 1.315)
    edge = np.vstack([g[:, 0], g[-1, 1:-1], g[::-1, -1]])
    s.part.tube(edge - unit(edge * [1, 0, 1]) * 0.004, 0.0075, s.plain(FELT_DARK), trunk, sides=7)
    # Toggles of horn, each in a loop of cord.
    horn, cord = s.plain(HORN), s.plain(BAND)
    for yy, off in ((1.345, 0.046), (1.235, 0.040), (1.150, 0.047)):
        at, f = on_torso(FRONT * D, yy, off)
        s.part.tube([at + f[0] * 0.040, at + f[0] * 0.016 + f[1] * 0.007 + f[2] * 0.004, at - f[0] * 0.012 + f[1] * 0.004 + f[2] * 0.005, at - f[0] * 0.014 - f[1] * 0.004 + f[2] * 0.005, at + f[0] * 0.016 - f[1] * 0.007 + f[2] * 0.004, at + f[0] * 0.040], 0.0036, cord, trunk, sides=5)
        s.part.tube([at + f[1] * 0.024 + f[2] * 0.007 - f[0] * 0.012, at + f[1] * 0.010 + f[2] * 0.012 - f[0] * 0.011, at + f[2] * 0.0125 - f[0] * 0.010, at - f[1] * 0.012 + f[2] * 0.011 - f[0] * 0.008, at - f[1] * 0.024 + f[2] * 0.007 - f[0] * 0.006], np.array([0.0040, 0.0078, 0.0088, 0.0076, 0.0040]), horn, trunk, sides=9)


# How the coat falls below the girdle: angle, how deep, from where to where, how it leans.
FALLS = ((-150, 0.034, 0.02, 1, 7), (-116, 0.016, 0.0, 0.62, -5), (-88, 0.012, 0.04, 1, 7), (-48, 0.022, 0.30, 1, -5), (24, 0.026, 0.05, 1, 6), (56, 0.034, 0.02, 1, -7), (98, 0.014, 0.28, 1, 6), (134, 0.036, 0.03, 1, -6), (164, 0.018, 0.0, 0.55, 5))


def flap(s, lo, hi, long, off, seed):
    """The coat below the girdle: it stands away from the thighs and goes with them."""
    a, t = np.linspace(lo, hi, int((hi - lo) / 3.4)), np.linspace(0, 1, 17)
    aa, tt = np.meshgrid(a, t)
    d = long * tt * pleats.hem(aa, 1.0 + seed, 0.012, FALLS)
    half = curve([0, 0.08, 0.16, 0.6], [0.147, 0.166, 0.166, 0.161])(d) + off + 0.072 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.104, 0.118, 0.124, 0.124])(d) + off + 0.15 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.096, 0.118, 0.126, 0.126])(d) + off + 0.15 * d
    lift = -pleats.dips(aa, tt, FALLS, 7.0)
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.2)
    q = np.stack([x, BELT - d, z], -1)
    share = (hi - lo) / 360
    p = s.patch(int(1500 * share), 400, FELT)
    weave(p, seed, 0.022)
    p.rect(0, 0.775, 1, 0.905, BAND)
    p.emboss(lambda u, v: 1.7 * smooth(0.770, 0.780, v) * smooth(0.910, 0.900, v))
    if lo > -100:  # where the hammer hangs against the coat it wore through
        relief.mended(p, [(0.60, 0.36), (0.695, 0.34), (0.70, 0.60), (0.61, 0.61)], FELT_DARK, BAND, 0.85)
    ways = [[((c + lean * v - lo) / (hi - lo), v) for v in np.linspace(max(start, 0.02), min(stop, 0.98), 8)] for c, _, start, stop, lean in FALLS if lo + 4 < c < hi - 4]
    deep = [w for w in FALLS if lo + 4 < w[0] < hi - 4]
    tone(p, [shaded(w, 1.5 * f[1] / share, f[3] >= 1) for w, f in zip(ways, deep)] + [under(0.13, 0.012, 3)], SHADE)
    relief.creased(p, ways, 10, 0.8, 0.66)
    relief.creased(p, [[(0, 0.775), (0.5, 0.775), (1, 0.775)], [(0, 0.905), (0.5, 0.905), (1, 0.905)]], 7, 1.1, 0.66)
    edge = 0.010 / share
    relief.creased(p, [[(edge, 0.03), (edge, 0.5), (edge, 0.99)], [(1 - edge, 0.03), (1 - edge, 0.5), (1 - edge, 0.99)]], 7, 1.1, 0.66)
    s.part.sheet(q, 0.010, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(FELT_DARK))


def skirts(s):
    # Split before, where it closes, and behind, for a man who has to stride.
    flap(s, -178, FRONT + 5, 0.455, 0.024, 21)
    flap(s, FRONT - 3, 182, 0.463, 0.032, 22)


# The sleeve's folds: (degrees round the arm, share of its length), how deep, how wide.
SLEEVE = [
    ([(-24, 0.24), (8, 0.36), (50, 0.46)], 0.009, 0.015), ([(158, 0.30), (118, 0.44), (68, 0.52)], 0.010, 0.015), ([(-150, 0.28), (-104, 0.42), (-58, 0.52)], 0.009, 0.015),
    ([(26, 0.99), (16, 0.80), (32, 0.60)], 0.011, 0.014), ([(98, 0.99), (110, 0.82), (102, 0.64)], 0.011, 0.014), ([(-50, 0.99), (-62, 0.82), (-48, 0.62)], 0.011, 0.014), ([(-126, 0.99), (-118, 0.80), (-132, 0.60)], 0.011, 0.014), ([(174, 0.99), (166, 0.86), (174, 0.70)], 0.010, 0.013),
]


def arms(s):
    m = s.part.mark()
    p = s.patch(560, 520, FELT)
    weave(p, 24, 0.018)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.055) for w in ways] + [under(0.27, 0.01, 2)], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    x = np.linspace(0.150, 0.555, 34)
    off = np.interp(x, [0.150, 0.19, 0.24, 0.30, 0.45, 0.52, 0.555], [0.012, 0.022, 0.032, 0.038, 0.044, 0.038, 0.024])
    sleeve(s.part, x, off, p, cols=45, push=lambda a, xx: -round_arm(a / D, (xx - 0.150) / 0.405, SLEEVE, 0.405), drop=0.014 * smooth(0.30, 0.47, x), cap=False)
    unseen(s.part.chunks[-1], lambda q: q[:, 0] < 0.225)
    # Over the shoulder the quilting of the yoke goes on, down to a bound edge.
    q = padded(s, 620, 250, 25, 7, 2)
    x = np.linspace(0.146, 0.262, 17)
    base = np.interp(x, [0.146, 0.19, 0.262], [0.020, 0.030, 0.032])
    full = lambda a, xx: 0.011 * relief.puff((a / np.pi + 1) / 2, (xx - 0.146) / 0.116, 7, 2)
    g = sleeve(s.part, x, base, q, cols=57, push=full, drop=0.004 * smooth(0.18, 0.262, x))
    relief.cushions(s.part.chunks[-1], 7, 2, loop=True)
    s.rim(g[-1], 0.0045, s.plain(FELT_DARK), s.part.chunks[-1][4])
    # The cuffs are knitted, as fat as a loaf.
    n = 15
    k = s.patch(620, 150, KNIT)
    k.shade(lambda u, v: 1 - 0.34 * smooth(0.16, 0.05, np.abs(u * n - np.round(u * n))))
    c = np.array([0.528, 0.531, 0.540, 0.558, 0.573, 0.580, 0.590, 0.606, 0.617, 0.620])
    rib = lambda a, xx: 0.0052 * (np.abs(np.sin(a * n / 2)) ** 0.7 - 0.5) * smooth(0.529, 0.540, xx) * smooth(0.620, 0.612, xx)
    sleeve(s.part, c, [0.016, 0.034, 0.043, 0.046, 0.044, 0.040, 0.043, 0.041, 0.031, 0.006], k, cols=46, push=rib, drop=np.full(10, 0.007), cap=False)
    s.part.mirror(m)
    gloves(s, GLOVE)


def collar(s):
    """Stands up to the beard, open before, stuffed in upright rolls."""
    p = s.patch(900, 150, FELT)
    weave(p, 31, 0.02)
    p.emboss(lambda u, v: (3.0 * np.abs(np.sin(np.pi * 15 * u)) ** 0.6 - 1.5) * smooth(0, 0.10, v))
    p.shade(lambda u, v: 1 - 0.36 * smooth(0.09, 0.03, np.abs(15 * u - np.round(15 * u))))
    q = s.collar(p, lo=1.372, hi=1.458, r0=0.098, r1=0.092, gap=24, thick=0.013, flare=0.020, point=-0.020, lining=s.plain(FELT_DARK))
    s.part.tube(q[0], 0.0085, s.plain(FELT_DARK), "neck", sides=7)
    # What he wears under it closes the neck.
    k = s.patch(500, 100, KNIT_DARK)
    relief.ribbed(k, 26, down=9)
    s.collar(k, lo=1.36, hi=1.418, r0=0.076, r1=0.060, gap=0, thick=0.008, lining=s.plain(KNIT_DARK))


# --- girdle, legs --------------------------------------------------------------------------------------------


def girdle(s):
    b = s.patch(1100, 130, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v)
    relief.tooled(b, HORN, 0.09, 90)
    relief.creased(b, [[(0.30, 0.30), (0.32, 0.55), (0.31, 0.78)], [(0.70, 0.26), (0.68, 0.5), (0.69, 0.74)]], 8, 1.2, 0.7)
    s.belt(BELT + 0.004, 0.098, 0.012, 0.050, b)
    iron = s.plain(IRON, "metal")
    # Its end lies over it before his belly, a second layer. Two straps are sewn under that end; they run through two
    # buckles, which tabs hold on the girdle itself, and on through a keeper.
    mid = BELT + 0.004
    end = s.patch(300, 130, HIDE)
    end.shade(lambda u, v: 1.14 - 0.2 * v)
    end.rect(0.955, 0, 1, 1, EDGE)
    stitches(end, [(0.93, 0.06), (0.93, 0.94)], HORN, 0.010, 9)
    stitches(end, [(0.02, 0.09), (0.93, 0.09)], HORN, 0.010, 20)
    stitches(end, [(0.02, 0.91), (0.93, 0.91)], HORN, 0.010, 20)
    s.strap([(-46, mid), (-28, mid), (-10, mid)], 0.096, 0.007, 0.0605, end, n=13, whole=True)
    dark = s.plain(EDGE)
    for i, dy in enumerate((0.024, -0.024)):
        y = mid + dy
        for a_ in np.linspace(12, 24, 2):  # the tab, folded round the buckle's bar and riveted
            at, f = on_torso(a_ * D, y, 0.066)
            if a_ > 12:
                s.knob(at, f, 0.0050, iron, trunk)
        s.strap([(8, y), (17, y), (27, y)], 0.024, 0.004, 0.0615, s.plain(HIDE), n=7)
        tip = (40, 45)[i]
        ways = [(-13, 0.0600), (-8, 0.0660), (2, 0.0665), (9, 0.0715), (16, 0.0715), (28, 0.0680), (tip, 0.0660)]
        fine = spline(np.array(ways) * [1 / 60, 10], 20) / [1 / 60, 10]
        spots = [on_torso(a_ * D, y - 0.004 * smooth(26, 46, a_), off) for a_, off in fine]
        s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.019, 0.004, dark, trunk)
        at, f = on_torso(9 * D, y, 0.0680)
        s.buckle(at, f, 0.0135, 0.0150, iron, trunk, 0.0032)
        s.part.tube([at - f[0] * 0.013 + f[2] * 0.006, at + f[2] * 0.0095, at + f[0] * 0.014 + f[2] * 0.0065], 0.0020, iron, trunk, sides=5)
        for a_ in (18, 23):  # holes it does not use
            q, f = on_torso(a_ * D, y, 0.0745)
            s.part.blob(q, (0.0022, 0.0022, 0.0010), s.plain("#1c1412"), trunk, axes=f, n=5)
        at, f = on_torso(32 * D, y, 0.0660)
        s.band([at - f[1] * 0.0135 - f[2] * 0.004, at - f[1] * 0.012 + f[2] * 0.0065, at + f[1] * 0.012 + f[2] * 0.0065, at + f[1] * 0.0135 - f[2] * 0.004], [-f[1] + f[2], f[2], f[2], f[1] + f[2]], 0.009, 0.0025, s.plain(HIDE), trunk)
    # A pouch of stones, and his hammer in a loop, at his right.
    s.pouch(-52, BELT - 0.075, 0.052, (0.046, 0.050, 0.028), s.plain(HIDE), s.plain(HORN), tilt=0.05)
    at, f = on_torso(-88 * D, BELT - 0.040, 0.062)
    near = lambda v: {"hips": np.full(len(v), 0.7), "rightUpperLeg": np.full(len(v), 0.3)}
    top = at + f[1] * 0.030 + f[2] * 0.008
    s.part.tube([top, at - f[1] * 0.10 + f[2] * 0.016, at - f[1] * 0.215 + f[2] * 0.034], 0.0095, s.plain("#7a5a3c"), near, sides=7)
    head = top + f[1] * 0.012
    s.part.blob(head, (0.044, 0.019, 0.019), iron, near, axes=np.array([f[0], f[1], f[2]]), square=(0.35, 0.35), n=6)
    s.part.tube([at + f[0] * 0.022 + f[2] * -0.004, at + f[0] * 0.016 + f[2] * 0.020, at - f[0] * 0.016 + f[2] * 0.020, at - f[0] * 0.022 + f[2] * -0.004], 0.006, s.plain(EDGE), near, sides=6, flat=0.5)


def lower(s):
    legwear.tucked(s, TROUSERS, 0.300, loose=0.1, depth=0.007)
    legwear.each(s, legwear.footwear, BOOT, 0.300, off=0.014, sole="#2c1f1c", heel=0.024, flare=0.006, garters=(0.180,), strap=HIDE, clasp=s.plain(IRON, "metal"), counter="#46301f", cuff=(HIDE, 0.050))
    m = s.part.mark()
    iron = s.patch(260, 120, IRON)
    relief.dents(iron, [(0.30, 0.40, 0.05), (0.62, 0.62, 0.06), (0.80, 0.30, 0.04)], 1.2)
    tone(iron, [[(0, 0.6), (0.5, 0.72), (1, 0.6), (1, 1), (0, 1)]], (0.70, 0.70, 0.80))
    a = np.linspace(-62, 62, 17) * D
    y = np.array([0.078, 0.070, 0.056, 0.040, 0.024, 0.012])
    aa, yy = np.meshgrid(a, y)
    # Its upper edge falls towards the sides.
    yy = yy * (1 - 0.30 * (np.abs(aa) / (62 * D)) ** 2)
    q = legwear.on_foot(aa, yy, 0.0185, 0.024)
    s.part.sheet(q, 0.004, iron, leg, away=np.stack([y * 0 + 0.09, y, y * 0 + 0.02], 1))
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:dorn")
    s.low = s.drops(BELT, 0.085, (0.68, 0.17), (0.83, -0.16), BELT - 0.46, 54, sides=(40, 108))
    lower(s)
    coat(s)
    skirts(s)
    arms(s)
    guige(s, HIDE, EDGE, s.plain(IRON, "metal"), BAND)
    collar(s)
    girdle(s)
    s.bones["belt"] = ("hips", (0.226, 0.935, 0.020))  # where a sword hangs, clear of his girth
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard ------------------------------------------------------------------------------------------


def hair():
    """Cropped, and combed back close to the skull; it has gone thin at the temples, and grey. The beard is the larger half of it."""
    h = Wig("dorn", 9, [33.6, 32.8, 29.5, 22, 19, 11, 6.5, 5.0], base=196, ground=166, head=planes.stout())
    h.nape(((174, 6.4, 2.7), (156, 7.0, 2.7), (138, 8.4, 2.7), (120, 11.4, 2.5), (108, 20.0, 2.2)), before=11.0)
    h.fringe(180, ((0.8, 31.0, 1.9), (-3.0, 31.8, 1.7), (4.2, 31.6, 1.7), (-6.4, 33.0, 1.7), (7.6, 33.4, 1.7), (-9.4, 34.2, 1.6), (10.4, 34.4, 1.6), (-12.4, 32.6, 1.6), (13.0, 32.2, 1.6), (-14.8, 28.4, 1.7), (15.2, 28.0, 1.7)))
    for m in (-1, 1):
        for a, y, w, o, light in ((60, 28.8, 2.9, 1.1, 0), (64, 32.6, 3.2, 1.4, 1), (88, 26.4, 3.0, 1.2, 0)):
            h.put([(a - 6, y - 0.5, 0.8), (a + 14, y + 0.6, o + 0.4), (a + 40, y - 1.8, o + 0.6), (a + 64, y - 5.4, o + 0.8)], w, 2, (0.46, 0.05) if light else None, 0.7, m, whorl=False, root=0.55, belly=0.4, tip=1.2)
        # Before the ear it runs down into the beard.
        h.put([(78, 28, 1.4), (81, 23, 2.0), (83, 17, 1.8), (82, 10.5, 1.5)], 2.6, 1, None, 0.5, m, whorl=False, root=0.9, belly=0.4)
        # Grey: the edge of the temple, and three strands combed back from there.
        h.hue = "#90806c"
        h.put([(61, 30, 1.6), (67, 25.5, 2.3), (71.5, 18.5, 2.0), (73, 11.0, 1.6)], 1.5, 1, None, 0.6, m, whorl=False, root=0.6, belly=0.4)
        for a, y, w in ((62, 28.4, 1.1), (65, 25.8, 1.25), (70, 23.2, 1.0)):
            h.put([(a, y, 1.6), (a + 15, y + 1.4, 2.2), (a + 36, y - 0.6, 2.3), (a + 54, y - 4.2, 2.0)], w, 1, None, 0.5, m, whorl=False, root=0.3, belly=0.35)
        h.hue = None
    for a, end, off, w, light in ((180, 13.5, 1.7, 4.8, 1), (150, 15.0, 1.8, 4.8, 0), (-150, 14.4, 1.8, 4.8, 0), (122, 19.5, 1.9, 4.6, 1), (-122, 20.5, 1.9, 4.6, 1)):
        h.put([(a, 41, 0.8), (a, 35, 1.9), (a, (34 + end) / 2, 2.0), (a * 0.98, end, off)], w, 2, (0.40, 0.05) if light else None, belly=0.55, tip=1.3, thick=0.6)
    h.cap(10.0, 0.9)
    for x, dx, w, rise, long, light in ((0.74, 0.10, 0.036, 2.8, 104, None), (-0.74, -0.10, 0.036, 2.8, 100, None), (0.46, 0.10, 0.040, 2.7, 116, (0.40, 0.05)), (-0.48, -0.10, 0.040, 2.7, 112, None), (0.16, 0.08, 0.040, 2.4, 124, None), (-0.18, -0.06, 0.040, 2.5, 120, (0.42, 0.05))):
        h.swept([(x, 27 + 12 * abs(x), 0.4), (x + 0.05 * dx, 42 + 8 * abs(x), rise * 0.80), (x + 0.3 * dx, 66, rise * 0.95), (x + 0.7 * dx, 0.55 * long + 32, rise * 0.85), (x + dx, long + 14, rise * 0.70)], w, light, 2, n=20, root=0.55, belly=0.42, thick=0.34)
    h.put([(5.0, 36.0, 2.0), (7.6, 34.6, 3.4), (9.6, 30.8, 3.2), (9.2, 26.6, 2.3)], 1.4, 1, None, front=True, whorl=False, root=0.4, belly=0.4)
    beard(h)
    return h


def beard(h):
    """Full and square, broader than his jaw, down to the collar of the coat; no two locks end at one height."""
    b = Beard(h, _wide, narrow=0.06)
    hem = [(-97, 9.6, 0.1), (-84, 4.6, 0), (-72, -0.4, 0.6), (-60, -1.4, 0), (-47, -6.2, 0.9), (-34, -4.2, 0), (-20, -9.0, 0.5), (-8, -6.2, 0), (6, -11.4, 0.4), (21, -5.4, 0), (34, -8.0, 0.8), (47, -2.4, 0), (60, -3.6, 0.8), (74, 1.6, 0), (97, 9.6, 0.1)]
    top = [(0, 6.0), (9, 6.0), (18, 7.0), (30, 9.4), (44, 10.0), (58, 10.8), (70, 13.6), (80, 18.6), (98, 21.0)]
    b.row(top, hem, [(0, 0.1), (0.14, 1.0), (0.4, 2.4), (0.7, 2.8), (1, 1.6)], base=182, light=None, seed=3, per=5, rows=14)
    # The shorter row over it, a lock over each notch.
    hem = [(-94, 13.0, 0), (-80, 8.4, 0), (-65, 3.2, 0.7), (-52, 2.6, 0), (-37, -2.0, 0.9), (-23, -0.6, 0), (-8, -4.4, 0.5), (6, -1.4, 0), (20, -5.8, 0.6), (34, 0.4, 0), (47, -0.6, 0.9), (62, 5.0, 0), (72, 5.4, 0.5), (84, 11.0, 0), (94, 13.0, 0)]
    b.row([(a, y - 0.15) for a, y in top], hem, [(0, 0.2), (0.2, 1.7), (0.5, 3.3), (0.8, 3.7), (1, 3.3)], base=200, light=0.46, seed=5)
    # Two halves from under the nose, out and down over the corners of the mouth, and a tuft under the lip.
    b.locks([
        ([(0.5, 6.1, 0.2), (0.2, 4.6, 1.9), (-0.6, 2.4, 3.2), (-1.4, -0.4, 4.0)], 1.25, 1, None, 1),
        ([(-2, 10.3, 0.4), (10, 10.3, 1.1), (23, 8.4, 1.5), (33, 5.0, 2.8), (38, 1.4, 4.2)], 1.95, 2, (0.40, 0.05), 1),
        ([(-2, 10.3, 0.4), (10, 10.3, 1.1), (23, 8.2, 1.5), (33, 4.4, 2.8), (39, 0.2, 4.2)], 1.95, 2, (0.40, 0.05), -1),
    ])
