"""Clothes of the people who live in the town: a shirt with its sleeves rolled up and trousers, the same under a long apron,
a bodice and a long skirt, the skirt under an apron, and a tunic. Made to be cheap: many of them stand about at once, so nothing here
swings, and each is one mesh of about a third of the triangles of a companion's clothes.

The main colour dyes the shirt or the skirt, the trim colour the neckerchief, blouse and apron.
"""

import math

import numpy as np

import outfits
import relief
from body import arm_radius, hand, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under, wedge
from mesh import curve, smooth, spline
from outfits import D, IRON, LEATHER, MAIN, SOLE, TRIM, WOOL, BOOT, BOOT_CUFF, bare_hands, boots, drawn_folds, legs, lined, stitches, weave

SHADE = (0.84, 0.84, 0.84)  # dyes are laid on grey: a tint here would shift them
WAIST, TAIL, HEM, APRON = 1.040, 0.800, 0.270, 0.430
FOLDS = ((-150, 0.022), (-104, 0.019), (-62, 0.022), (-21, 0.012), (27, 0.011), (68, 0.023), (110, 0.019), (156, 0.023))


def cloth(s, w, h, dyed, seed):
    p = s.patch(w, h, dyed)
    weave(p, seed, 0.018)
    return p


def fold(p, lines, wide=0.05, ink=8):
    """Folds that run out: a flat shade beside each and the pressed line itself."""
    tone(p, [wedge(*q[0], *q[-1], wide) for q in lines], SHADE)
    relief.creased(p, lines, ink, 1.1, 0.66)
    return p


def skirt_at(a, t, off=0.0, flare=1.0, folds=1.0, long=WAIST - HEM):
    """A place on what hangs from the waist: angle in degrees, 0 at the waist and 1 at `long` below it."""
    d = long * t
    half = curve([0, 0.08, 0.16, 0.6], [0.146, 0.170, 0.176, 0.178])(d) + 0.018 + 0.150 * flare * d + off
    front = curve([0, 0.08, 0.16, 0.6], [0.097, 0.113, 0.118, 0.118])(d) + 0.020 + 0.170 * flare * d + off
    rear = curve([0, 0.08, 0.16, 0.6], [0.098, 0.122, 0.128, 0.128])(d) + 0.018 + 0.200 * flare * d + off
    dip = 0
    for k, (c, deep) in enumerate(FOLDS):
        gap = (a - c - 5 * d / 0.77 * (-1) ** k + 180) % 360 - 180
        dip = dip + deep * folds * (np.exp(-((gap / 8) ** 2)) - 0.35 * np.exp(-(((np.abs(gap) - 15) / 7) ** 2)))
    dip = dip * smooth(0.03, 0.62, d) + 0.014 * smooth(0.060, 0.015, d) * smooth(75, 40, np.abs(a))  # drawn in under the belt
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.15)
    return np.stack([x, WAIST - d, z], -1)


def inside(q):
    return np.stack([q[:, 0, 0] * 0, q[..., 1].mean(1), q[:, 0, 0] * 0], 1)


# --- a shirt and trousers -------------------------------------------------------------------------------------------


def shirt(s):
    p = cloth(s, 700, 330, (MAIN, 196), 7)
    fold(p, [[(0.26, 0.48), (0.29, 0.72), (0.31, 1.0)], [(0.76, 0.54), (0.725, 0.75), (0.70, 1.0)], [(0.14, 0.45), (0.115, 0.7), (0.10, 1.0)], [(0.85, 0.5), (0.88, 0.68), (0.895, 1.0)]])
    # Slit at the throat and laced; a seam across the shoulders behind.
    p.line([(0.5, 0.0), (0.5, 0.36)], 0.016, (MAIN, 92))
    for v in (0.10, 0.185, 0.27):
        p.line([(0.487, v), (0.514, v + 0.055)], 0.0055, (TRIM, 225)).line([(0.514, v), (0.487, v + 0.055)], 0.0055, (TRIM, 225))
    stitches(p, [(0.478, 0.02), (0.478, 0.37), (0.5, 0.41), (0.522, 0.37), (0.522, 0.02)], (MAIN, 236), 0.0034, 26)
    for u in (0, 0.80):
        stitches(p, [(u, 0.26), (u + 0.1, 0.24), (u + 0.2, 0.22)], (MAIN, 236), 0.0034, 16)
    s.wrap(WAIST - 0.03, lambda a: 1.405 - 0.045 * np.exp(-((a / 11) ** 2)), lambda a, t: 0.013 + 0.013 * np.exp(-(((t - 0.86) / 0.10) ** 2)), p, rows=14, cols=45)


def tail(s, weights):
    """What hangs out of the belt."""
    a, t = np.meshgrid(np.linspace(-180, 180, 61), np.linspace(0, 1, 7))
    long = (WAIST - TAIL) * (1 - 0.13 * np.exp(-(((np.abs(a) - 90) / 20) ** 2)))  # cut away at the sides
    q = skirt_at(a, t, -0.002, 0.75, 0.9, long)
    q[:, -1] = q[:, 0]
    p = cloth(s, 1000, 260, (MAIN, 194), 9)
    fold(p, [[((c + 180) / 360, 0.02), ((c + 180) / 360 + 0.002, 0.95)] for c, _ in FOLDS], 0.030)
    tone(p, [under(0.12, 0.02, 5)], SHADE)
    stitches(p, [(0, 0.90), (0.5, 0.90), (1, 0.90)], (MAIN, 236), 0.0026, 84)
    relief.mended(p, [(0.655, 0.36), (0.715, 0.33), (0.722, 0.66), (0.662, 0.70)], (TRIM, 150), (MAIN, 236), 0.6)
    s.part.sheet(q, 0.005, p, weights, away=inside(q), lining_patch=s.plain((MAIN, 104)), closed=True)


def rolled(s):
    """Sleeves rolled up over the elbow, bare forearms."""
    m = s.part.mark()
    skin = s.patch(220, 220, (2, 200)).shade(lambda u, v: 1.0 + 0 * v)
    hand(s.part, skin)
    x = np.concatenate([np.linspace(0.34, 0.56, 7), [0.585, 0.605, 0.620]])
    r = arm_radius(x)  # runs out to the wrist of the hand
    sleeve(s.part, x, 0.002 + (0.0215 - 0.002 - r) * smooth(0.545, 0.618, x), skin, cap=False)
    p = cloth(s, 380, 380, (MAIN, 194), 24)
    fold(p, [[(0.24, 0.45), (0.28, 0.72), (0.31, 1.0)], [(0.75, 0.48), (0.72, 0.74), (0.69, 1.0)]], 0.13)
    x = np.linspace(0.148, 0.372, 11)
    sleeve(s.part, x, np.interp(x, [0.148, 0.22, 0.30, 0.350, 0.372], [0.017, 0.022, 0.026, 0.024, 0.012]), p, push=lambda a, xx: 0.004 * np.cos(6 * a + 0.6) * smooth(0.27, 0.34, xx))
    c = cloth(s, 300, 110, (MAIN, 212), 26)
    relief.creased(c, [[(0, 0.35), (0.4, 0.42), (0.7, 0.33), (1, 0.35)], [(0, 0.68), (0.5, 0.74), (1, 0.68)]], 8, 1.1, 0.66)
    sleeve(s.part, np.array([0.356, 0.352, 0.370, 0.396, 0.406, 0.39]), [0.010, 0.022, 0.030, 0.029, 0.020, 0.002], c, push=lambda a, xx: 0.002 * np.cos(3 * a), cap=False)
    s.part.mirror(m)


def kerchief(s):
    """Tied round the neck, its knot a little to one side."""
    p = cloth(s, 420, 90, (TRIM, 176), 31)
    relief.creased(p, [[(0.05, 0.3), (0.3, 0.55), (0.55, 0.4)], [(0.45, 0.65), (0.7, 0.35), (0.96, 0.6)]], 8, 1.1, 0.66)
    b = np.linspace(-180, 180, 25)[:-1]
    c = np.cos(b * D)
    ring_ = np.stack([np.sin(b * D) * 0.080, 1.398 - 0.020 * c, 0.076 * c - 0.012], 1)
    s.part.tube(ring_, 0.0195 + 0.003 * np.cos(b * D * 3), p, "chest", sides=8, up=(0, 1, 0), loop=True, flat=1.15)
    at = np.array([0.018, 1.374, 0.074])
    knot = s.plain((TRIM, 176))
    s.part.blob(at, (0.015, 0.014, 0.012), knot, "chest", n=6)
    for m, long in ((-1, 0.070), (1, 0.088)):
        t = np.linspace(0, 1, 6)
        line = np.stack([at[0] + m * (0.006 + 0.030 * t), at[1] - 0.004 - long * t, on_depth(at[1] - long * t) + 0.018], 1)
        w = np.interp(t, [0, 0.3, 0.8, 1], [0.007, 0.015, 0.017, 0.004])
        g = np.stack([line + np.array([1, 0, 0]) * (w * u)[:, None] for u in np.linspace(-1, 1, 4)], 1)
        s.part.sheet(g, 0.004, knot, "chest", away=(0, 1.3, -0.1), lining_patch=knot)


def on_depth(y):
    """How far forward the breast is at a height."""
    return np.array([on_torso(0.0, float(v), 0.0)[0][2] for v in np.atleast_1d(y)])


def belt(s):
    p = s.patch(700, 60, LEATHER)
    relief.tooled(p, "#b9966a", stitches=70)
    s.belt(WAIST - 0.012, 0.036, 0.006, 0.037, p, whole=True)
    at, f = on_torso(4 * D, WAIST - 0.012, 0.045)
    s.buckle(at, f, 0.017, 0.021, s.plain(IRON, "metal"), trunk)


def below(s):
    """Trousers and boots."""
    trousers = legs(s, WOOL, puff=0.010, low=0.16, cols=21, rows=10)
    drawn_folds(s, trousers, boots(s, BOOT, top=0.27, cuff=BOOT_CUFF, cuff_drop=0.040, sole=SOLE, drawn=True, cols=21, rows=16), 0.27)


# --- a bodice and a long skirt ----------------------------------------------------------------------------------------


def blouse(s):
    p = cloth(s, 620, 220, (TRIM, 200), 41)
    fold(p, [[(0.36, 0.55), (0.38, 0.28), (0.415, 0.0)], [(0.64, 0.48), (0.62, 0.25), (0.585, 0.0)], [(0.10, 0.6), (0.09, 0.0)], [(0.90, 0.6), (0.91, 0.0)]], 0.016, 6)
    s.wrap(1.20, lambda a: 1.405 - 0.035 * np.exp(-((a / 14) ** 2)), 0.012, p, rows=8, cols=45)
    c = cloth(s, 300, 60, (TRIM, 208), 42)
    s.collar(c, 1.386, 1.418, 0.074, 0.068, gap=13, thick=0.005)
    m = s.part.mark()
    q = cloth(s, 380, 460, (TRIM, 200), 43)
    fold(q, [[(0.24, 0.55), (0.27, 0.78), (0.30, 1.0)], [(0.70, 0.62), (0.65, 0.8), (0.62, 1.0)], [(0.44, 0.24), (0.46, 0.13), (0.45, 0.0)]], 0.07)
    x = np.concatenate([np.linspace(0.150, 0.355, 9), np.linspace(0.375, 0.566, 10)])
    sleeve(s.part, x, 0.012 + 0.020 * smooth(0.16, 0.25, x) * smooth(0.36, 0.30, x) + 0.022 * smooth(0.40, 0.53, x) * smooth(0.568, 0.545, x), q, push=lambda a, xx: 0.0035 * np.cos(5 * a + 0.4) * smooth(0.42, 0.52, xx))
    cuff = cloth(s, 260, 90, (MAIN, 176), 44)
    stitches(cuff, [(0.02, 0.8), (0.98, 0.8)], (TRIM, 225), 0.007, 26)
    sleeve(s.part, np.array([0.556, 0.558, 0.578, 0.600, 0.602]), [0.004, 0.013, 0.012, 0.012, 0.002], cuff, cap=False)
    s.part.mirror(m)


def bodice(s):
    """Laced in front over the blouse, cut lower there."""
    top = lambda a: 1.262 + 0.055 * smooth(25, 75, np.abs(a)) + 0.030 * smooth(110, 160, np.abs(a))
    p = cloth(s, 760, 300, (MAIN, 170), 51)
    for u in (0.36, 0.64, 0.17, 0.83):  # the pieces it is sewn from
        relief.creased(p, [[(u, 0.02), (u + (0.5 - u) * 0.07, 0.5), (u + (0.5 - u) * 0.02, 0.98)]], 6, 1.1, 0.70)
        stitches(p, [(u + 0.008, 0.03), (u + 0.008 + (0.5 - u) * 0.07, 0.5), (u + 0.008, 0.97)], (MAIN, 222), 0.0030, 24)
    p.rect(0.482, 0, 0.518, 1, (TRIM, 176))
    for k in range(6):
        v = 0.06 + 0.15 * k
        p.line([(0.474, v), (0.526, v + 0.10)], 0.0060, "#6a4a34").line([(0.526, v), (0.474, v + 0.10)], 0.0060, "#6a4a34")
    p.rect(0, 0, 0.480, 0.040, (MAIN, 126)).rect(0.520, 0, 1, 0.040, (MAIN, 126))
    s.wrap(WAIST - 0.012, top, lambda a, t: 0.019 + 0.004 * t, p, rows=12, cols=49, thick=0.006, lining=s.plain((MAIN, 100)))


def skirt(s):
    a, t = np.meshgrid(np.linspace(-180, 180, 85), np.linspace(0, 1, 14))
    q = skirt_at(a, t)
    q[:, -1] = q[:, 0]
    p = cloth(s, 1200, 600, (MAIN, 196), 5)
    fold(p, [[((c + 180) / 360, 0.05), ((c + 2.5 * (-1) ** i + 180) / 360, 0.5), ((c + 5 * (-1) ** i + 180) / 360, 0.99)] for i, (c, _) in enumerate(FOLDS)], 0.042, 10)
    tone(p, [under(0.06, 0.01, 5)], SHADE)
    p.rect(0, 0.885, 1, 0.925, (TRIM, 186)).rect(0, 0.965, 1, 1, (MAIN, 128))
    stitches(p, [(0, 0.862), (0.5, 0.862), (1, 0.862)], (TRIM, 214), 0.0024, 96)
    # Deep behind the cloth except at both edges: on a small screen the dark hull of the lining came through the folds.
    deep = 0.006 + 0.018 * smooth(0, 0.12, t) * smooth(1, 0.86, t)
    s.part.sheet(q, deep[..., None], p, s.low, away=inside(q), lining_patch=lined(s, (MAIN, 108), (MAIN, 196), (WAIST - 0.505) / (WAIST - HEM)), closed=True)


def waistband(s):
    p = cloth(s, 600, 60, (TRIM, 150), 61)
    relief.creased(p, [[(0, 0.35), (0.3, 0.5), (0.6, 0.35), (1, 0.4)], [(0, 0.7), (0.4, 0.62), (1, 0.7)]], 7, 1.1, 0.66)
    s.belt(WAIST, 0.040, 0.007, 0.036, p, whole=True)


# --- an apron over either -----------------------------------------------------------------------------------------------


def apron(s, work):
    """`work`: with a bib and straps, for a workshop; else from the waist only."""
    a, t = np.meshgrid(np.linspace(-56, 56, 25), np.linspace(0, 1, 12))
    t = t * (1 - 0.13 * np.clip((np.abs(a) / 56 - 0.6) / 0.4, 0, 1) ** 2.2)
    out = lambda d: 0.012 + 0.006 * d
    at = lambda a, t, off=0.0: skirt_at(a, t, out(t) + off, 0.75 if work else 1.0, 0.9 if work else 1.0, WAIST - APRON)
    q = at(a, t)
    dyed = (TRIM, 192)
    p = cloth(s, 560, 560, dyed, 15)
    fold(p, [[(0.31, 0.04), (0.295, 0.5), (0.28, 1.0)], [(0.73, 0.04), (0.745, 0.5), (0.765, 1.0)]], 0.075, 9)
    hem = [(0.035, 0.0), (0.035, 0.90), (0.10, 0.955), (0.5, 0.965), (0.90, 0.955), (0.965, 0.90), (0.965, 0.0)]
    stitches(p, hem, (TRIM, 120), 0.0050, 76)
    for u, v, r, k in ((0.57, 0.42, 0.050, 1), (0.63, 0.49, 0.018, 2), (0.42, 0.74, 0.036, 3)):  # what does not wash out
        b = np.linspace(0, math.tau, 25)[:-1]
        w = r * (1 + 0.16 * np.sin(b * 3 + k) + 0.10 * np.sin(b * 5 + 2 * k))
        tone(p, [[*zip(u + w * np.cos(b), v + 0.9 * w * np.sin(b))]], (0.86, 0.86, 0.86))
    s.part.sheet(q, 0.006, p, s.low, away=inside(q), lining_patch=s.plain((TRIM, 120)))
    # A pocket at the right hand.
    aa, vv = np.meshgrid(np.linspace(-41, -15, 9), np.linspace(0, 1, 7))
    k = (aa + 28) / 13
    full = np.sin(np.clip(vv * 1.1, 0, 1) * math.pi) ** 0.6 * (1 - k**4)
    q = at(aa, 0.23 + 0.012 * (1 - k**2) + (0.24 - 0.025 * np.clip((np.abs(k) - 0.55) / 0.45, 0, 1) ** 2) * vv, 0.006 + 0.012 * full + 0.004 * (1 - vv) * (1 - k**2))
    c = cloth(s, 220, 220, dyed, 17)
    relief.creased(c, [[(0.30, 0.2), (0.33, 0.5), (0.42, 0.85)], [(0.74, 0.18), (0.72, 0.4), (0.63, 0.72)]], 7, 1.1, 0.66)
    c.rect(0, 0, 1, 0.13, (TRIM, 150))
    stitches(c, [(0.05, 0.16), (0.05, 0.86), (0.16, 0.95), (0.84, 0.95), (0.95, 0.86), (0.95, 0.16)], (TRIM, 120), 0.013, 40)
    s.part.sheet(q, 0.004, c, s.low, away=inside(q), lining_patch=s.plain((TRIM, 120)))
    strip = cloth(s, 500, 50, dyed, 19)
    relief.tooled(strip, stitches=60)
    if work:
        tt, uu = np.meshgrid(np.linspace(0, 1, 9), np.linspace(-1, 1, 21), indexing="ij")
        wide = 56 - 18 * smooth(0.0, 0.8, 1 - tt)
        y = 1.330 - (1.330 - WAIST) * tt + 0.012 * uu**2 * (1 - tt)
        q = torso(uu * wide * D, y, 0.026 + 0.014 * np.exp(-(((tt - 0.80) / 0.13) ** 2)))
        b = cloth(s, 460, 380, dyed, 16)
        fold(b, [[(0.15, 0.5), (0.18, 0.75), (0.20, 1.0)], [(0.85, 0.55), (0.82, 0.78), (0.80, 1.0)]], 0.09, 9)
        stitches(b, [(0.045, 0.98), (0.045, 0.07), (0.955, 0.07), (0.955, 0.98)], (TRIM, 120), 0.0058, 70)
        s.part.sheet(q, 0.006, b, trunk, away=np.stack([y[:, 0] * 0, y.mean(1), y[:, 0] * 0], 1), lining_patch=s.plain((TRIM, 120)))
        # Its straps cross on the back and go down to the band.
        for m, off in ((-1, 0.024), (1, 0.028)):
            s.strap([(m * v, y) for v, y in ((32, 1.318), (48, 1.380), (90, 1.402), (135, 1.370), (170, 1.280), (205, 1.170), (222, 1.055))], 0.032, 0.005, off, strip, n=26, whole=True)
    s.belt(WAIST, 0.040, 0.006, 0.038, strip, whole=True)
    # Tied behind.
    at_, f = on_torso(math.pi, WAIST, 0.044)
    tie = s.plain(dyed)
    s.part.blob(at_ + f[2] * 0.008, (0.017, 0.019, 0.013), tie, trunk, axes=f, square=(0.8, 0.8), n=6)
    for m in (-1, 1):
        loop = spline([at_ + f[2] * 0.008, at_ + f[0] * 0.042 * m + f[1] * 0.022 + f[2] * 0.022, at_ + f[0] * 0.078 * m + f[1] * 0.004 + f[2] * 0.020, at_ + f[0] * 0.044 * m - f[1] * 0.018 + f[2] * 0.016, at_ + f[2] * 0.010], 11)
        s.part.tube(loop, 0.014, tie, trunk, sides=6, flat=0.32, up=f[1])
        t = np.linspace(0, 1, 6)
        d = 0.010 + (0.20 + 0.05 * (m > 0)) * t
        line = np.array([skirt_at(180 - m * (2 + 9 * v), h / (WAIST - HEM), 0.020) for v, h in zip(t, d)])
        w = np.interp(t, [0, 0.15, 1], [0.010, 0.018, 0.022])
        s.part.sheet(np.stack([line + np.array([1, 0, 0]) * (w * u)[:, None] for u in np.linspace(-1, 1, 4)], 1), 0.004, tie, s.low, away=(0, 0.9, 0), lining_patch=tie)


# --- the four outfits ------------------------------------------------------------------------------------------------


def hanging(s):
    """The joints of what hangs from the waist: the same in the first four, for they share one file."""
    return s.drops(WAIST, 0.090, (0.505, 0.20), (0.505, -0.21), HEM, 80, shins=(60, 62), soft=0.11, sides=(40, 108), shared=True)


def dressed_shirt(s):
    below(s)
    shirt(s)
    tail(s, hanging(s))
    belt(s)
    rolled(s)
    kerchief(s)


def dressed_apron(s):
    s.low = hanging(s)
    below(s)
    shirt(s)
    tail(s, s.low)
    apron(s, True)
    rolled(s)
    kerchief(s)


def dressed_skirt(s, over=False):
    s.low = hanging(s)
    legs(s, WOOL, puff=0.003, low=0.10, cols=17, rows=7)
    boots(s, BOOT, top=0.20, laces=True, sole=SOLE, cols=21, rows=14)
    blouse(s)
    bodice(s)
    skirt(s)
    if over:
        apron(s, False)
    else:
        waistband(s)
    bare_hands(s)


# --- a tunic -------------------------------------------------------------------------------------------------------


def tunic(s):
    """Of those who keep a guild's desk or read in the sun, in the colours of their guild: one piece, a rope of a sash, a plain hood."""
    outfits.shirt(s, outfits.LINEN, 0.004, lo=1.2)
    p = s.patch(620, 330, (MAIN, 196))
    weave(p, 12)
    p.creases([([(0.38, 0.35), (0.44, 0.6), (0.42, 1)], 16), ([(0.62, 0.35), (0.56, 0.6), (0.58, 1)], 16), ([(0.14, 0.5), (0.18, 0.8), (0.13, 1)], 18), ([(0.86, 0.5), (0.82, 0.8), (0.87, 1)], 18)], 0.76, 3.5)
    for m in (-1, 1):
        p.line([(0.5 + m * 0.012, 0), (0.5 + m * 0.012, 0.36), (0.5, 0.42)], 0.007, (TRIM, 180))
    s.wrap(1.0, lambda a: 1.395 - 0.05 * np.exp(-((a / 12) ** 2)), 0.012, p, rows=18, cols=49)
    outfits.sleeves(s, (MAIN, 190), off=0.014, to=0.572, puff=0.01, end=0.008, trim=(TRIM, 170), band=0.06)
    k = s.patch(860, 300, (MAIN, 194))
    weave(k, 13)
    outfits.pleats_paint(k, 9)
    k.rect(0, 0.9, 1, 0.95, (TRIM, 176)).rect(0, 0.95, 1, 1, (MAIN, 112))
    s.skirt("skirt", 1.03, 0.40, k, s.plain((MAIN, 110)), flare=0.16, deep=0.011, cut=lambda a: 1 - 0.0 * a)
    sash = s.patch(500, 60, (TRIM, 184))
    sash.creases([([(0, 0.3), (0.5, 0.42), (1, 0.3)], 8), ([(0, 0.7), (0.5, 0.6), (1, 0.7)], 8)], 0.65, 3)
    s.belt(1.035, 0.052, 0.008, 0.016, sash, tilt=0.004)
    outfits.tail_of_sash(s, sash, 34, 0.24)
    hoodc = s.patch(300, 160, (MAIN, 180))
    outfits.folds_round(hoodc, 5, 8, 0.7, slant=0.2)
    s.hood(hoodc, s.plain((MAIN, 100)), 0.9)
    trousers = legs(s, WOOL, puff=0.01)
    b = boots(s, BOOT, top=0.27, cuff=BOOT_CUFF, cuff_drop=0.045, straps=((0.15, 0),), clasp=s.plain(IRON, "metal"), sole=SOLE, drawn=True)
    drawn_folds(s, trousers, b, 0.27)
    bare_hands(s)


OUTFITS = {
    "town:shirt": dressed_shirt,
    "town:apron": dressed_apron,
    "town:skirt": dressed_skirt,
    "town:housework": lambda s: dressed_skirt(s, True),
    "town:tunic": tunic,
}
