"""Shade, assassin: most people who have met them did not notice.

A tunic of charcoal wool, wrapped over itself and belted, over plain hose; dark bands wound round the forearms. The one
pale thing is a scarf of ash grey with a violet edge, its single tail down the back. The eyes are the only red.
"""

import math

import numpy as np

import legwear
import relief
import hale
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from brakk import roll
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from heads import head
from mesh import curve, smooth, spline, unit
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
    return (np.array([0.97, 1, 0.97]) + chest * np.array([1, 0, 0.4])) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "lean")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.168, 0.152, 0.132, 0.112, 0.106, 0.060, 0.032, 0.024])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.36)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- the tunic --------------------------------------------------------------------------------------------------------------


def over(a, t):
    return 0.017 + 0.011 * np.exp(-((a / 66) ** 2)) * np.exp(-(((t - 0.50) / 0.30) ** 2))


def tunic(s):
    q = s.patch(420, 160, SHIRT)
    weave(q, 3, 0.02)
    s.wrap(1.22, 1.405, 0.006, q, rows=8, cols=41)
    p = s.patch(1100, 420, WOOL)
    weave(p, 7, 0.020)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.045), wedge(0.70, 0.46, 0.65, 1.0, 0.050), wedge(0.13, 0.4, 0.09, 1.0, 0.045), wedge(0.86, 0.45, 0.90, 1.0, 0.045)], SHADE)
    relief.creased(p, [[(0.13, 0.48), (0.10, 0.75), (0.09, 0.98)], [(0.86, 0.50), (0.89, 0.76), (0.90, 0.98)], [(0.70, 0.56), (0.67, 0.78), (0.65, 0.98)]], 9, 1.1, 0.66)
    # Seams under the arms and down the back; a shoulder that rubbed through under a strap and was closed with black.
    for u in (0.25, 0.75, 0.02):
        relief.creased(p, [[(u, 0.04), (u + 0.003, 0.5), (u, 1.0)]], 8, 1.1, 0.68)
        stitches(p, [(u + 0.009, 0.06), (u + 0.012, 0.5), (u + 0.009, 0.98)], "#82828c", 0.0024, 26)
    relief.mended(p, [(0.845, 0.16), (0.915, 0.13), (0.925, 0.33), (0.852, 0.35)], WOOL_DARK, "#8c8c96", 0.5)
    # Open at the throat in a narrow V; the scarf fills it.
    hi = lambda a: 1.402 - 0.060 * np.exp(-((a / 17) ** 2)) - 0.012 * np.exp(-(((np.abs(a) - 90) / 34) ** 2))
    s.wrap(BELT - 0.02, hi, over, p, rows=20, cols=69, thick=0.007, lining=s.plain(WOOL_DARK))
    # The right half lies over the left: from the throat down to the left hip, its edge bound in the darker cloth.
    ys = np.linspace(1.392, BELT - 0.012, 20)
    t = np.linspace(0, 1, 20)
    edge = curve([0, 0.25, 0.6, 1], [-6, 14, 36, 54])(t)
    back = curve([0, 0.2, 0.5, 1], [-40, -62, -78, -84])(t)
    rows = []
    for y, e, b, k in zip(ys, edge, back, t):
        w = np.linspace(0, 1, 25)
        a = b + (e - b) * w
        lift = 0.0005 + 0.010 * smooth(0.0, 0.25, w)
        rows.append(np.array([on_torso(x * D, y, float(over(x, 1 - k * 0.98) + o))[0] for x, o in zip(a, lift)]))
    r = s.patch(620, 520, WOOL)
    weave(r, 8, 0.020)
    tone(r, [wedge(0.86, 0.35, 0.70, 1.0, 0.09), wedge(0.40, 0.45, 0.32, 1.0, 0.07)], SHADE)
    relief.creased(r, [[(0.52, 0.40), (0.42, 0.70), (0.35, 0.97)]], 9, 1.1, 0.66)
    # The binding is quilted leather, worn grey where a hand goes in under it.
    r.rect(0.915, 0, 1, 1, WOOL_DARK)
    relief.creased(r, [[(0.913, 0.0), (0.913, 0.5), (0.913, 1.0)]], 9, 1.4, 0.62)
    stitches(r, [(0.957, 0.02), (0.957, 0.5), (0.957, 0.98)], "#82828c", 0.0060, 34)
    # Three flat pockets in the breast, for what is not to be heard.
    for k in range(3):
        u, v = 0.50 + 0.105 * k, 0.40 + 0.030 * k
        r.poly([(u, v), (u + 0.082, v + 0.012), (u + 0.078, v + 0.20), (u + 0.004, v + 0.19)], WOOL_DARK)
        relief.creased(r, [[(u, v), (u + 0.002, v + 0.10), (u + 0.004, v + 0.19)], [(u + 0.082, v + 0.012), (u + 0.080, v + 0.10), (u + 0.078, v + 0.20)], [(u + 0.004, v + 0.19), (u + 0.04, v + 0.197), (u + 0.078, v + 0.20)]], 7, 1.6, 0.60)
        r.poly([(u - 0.004, v - 0.006), (u + 0.086, v + 0.006), (u + 0.085, v + 0.050), (u - 0.003, v + 0.038)], HIDE)
    q = np.array(rows)
    s.part.sheet(q, 0.006, r, trunk, away=np.stack([ys * 0, ys, ys * 0], 1), lining_patch=s.plain(WOOL_DARK))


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


def arms(s):
    m = s.part.mark()
    g = s.patch(300, 300, WRAP)
    weave(g, 25, 0.02)
    hand(s.part, g)
    # Bands wound round the forearm, each over the one before.
    b = s.patch(360, 420, WRAP)
    weave(b, 26, 0.025)
    for k in range(-1, 8):
        v = 0.135 * k
        b.line([(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.10)], 0.012, "#17161a")
        b.line([(0, v + 0.118), (0.5, v + 0.048), (1, v + 0.118)], 0.010, "#45424b")
    x = np.linspace(0.425, 0.626, 22)
    sleeve(s.part, x, 0.006 + 0.0018 * np.sin(x * 230), b, cap=False)
    p = s.patch(460, 460, WOOL)
    weave(p, 27, 0.02)
    tone(p, [wedge(0.33, 0.12, 0.27, 0.62, 0.13), wedge(0.68, 0.25, 0.74, 0.78, 0.12), [(0.14, 0.72), (0.5, 0.79), (0.86, 0.71), (0.5, 0.87)]], SHADE)
    relief.creased(p, [[(0.24, 0.73), (0.46, 0.78), (0.72, 0.73)], [(0.30, 0.60), (0.46, 0.64), (0.62, 0.61)], [(0.30, 0.16), (0.27, 0.36), (0.29, 0.52)]], 8, 1.1, 0.66)
    x = np.linspace(0.142, 0.442, 22)
    off = np.interp(x, [0.142, 0.20, 0.27, 0.36, 0.410, 0.442], [-0.002, 0.007, 0.014, 0.018, 0.026, 0.010])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.004 * np.sin(xx * 110 + 1.8 * np.cos(a)) * smooth(0.28, 0.35, xx), drop=0.008 * smooth(0.3, 0.42, x))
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
    # A blade went through it, and not through them.
    relief.darned(p, (0.36, 0.555), (0.62, 0.600), VIOLET, 9, 0.030, 0.010)
    joints = [line[i] for i in (4, 10, 15, 20, 25)]
    ends = np.array([j[1] for j in joints])
    near = s.chains("scarf", [joints], lambda v: (v[:, 0] * 0, np.interp(-v[:, 1], -ends, np.arange(5))), parent="chest", stiff=1.5, gravity=0.5, drag=0.38, radius=0.03)
    s.part.sheet(q, 0.005, p, near, away=line - out * 0.1, lining_patch=s.plain(ASH_DARK))


# --- the mantle -------------------------------------------------------------------------------------------------------------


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
    for lo, hi, reach, off, dyed, seed, folds in (
        (-14, -170, [0.225, 0.300, 0.365, 0.330, 0.235], 0.0, WOOL_DARK, 51, 6.0),
        (-6, -176, [0.115, 0.170, 0.225, 0.250, 0.190], 0.0125, FELT, 52, 5.0),
    ):
        cols, rows = 45, 15
        a = np.linspace(lo, hi, cols)
        t = np.linspace(0, 1, rows) ** 0.92
        aa, tt = np.meshgrid(a, t)
        k = np.linspace(0, 1, cols)
        d = tt * curve([0, 0.25, 0.5, 0.75, 1], reach)(k)
        form = shape(d)
        f = off + 0.010 * smooth(0.25, 1.0, tt) * (np.cos(aa * D * folds + seed) + 0.35 * np.cos(aa * D * 13 + 1))
        x, z = ring(aa * D, form[..., 0] + f, form[..., 1] + f, form[..., 2] + f, 2.25)
        q = np.stack([x, 1.421 + off * 0.3 - d, z - 0.012], -1)
        p = s.patch(820, 420, dyed)
        weave(p, seed, 0.022)
        # Folds lie where the cloth goes in.
        deep = np.cos(a * D * folds + seed)
        low = [k[i] for i in range(1, cols - 1) if deep[i] < deep[i - 1] and deep[i] <= deep[i + 1]]
        tone(p, [*[wedge(u, 0.20, u - 0.004, 1.0, 0.050) for u in low], under(0.06, 0.01, 3)], SHADE)
        relief.creased(p, [[(u, 0.30), (u + 0.002, 0.62), (u - 0.006, 0.94)] for u in low], 9, 1.1, 0.66)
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
        s.part.sheet(q, 0.006, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(WOOL_DARK))
    # What keeps it on: a strap from its front edge under the left arm to its edge behind.
    way = spline(np.array([(-22, 1.318), (6, 1.290), (40, 1.262), (90, 1.236), (140, 1.262), (176, 1.300), (196, 1.322)]) * [1 / 60, 8], 44) / [1 / 60, 8]
    # Under the arm it sinks into the cloth, or it would lie over the sleeve.
    spots = [on_torso(b * D, y, 0.036 - 0.034 * float(np.exp(-(((b - 94) / 17) ** 4)))) for b, y in way]
    s.band([c for c, _ in spots], [g[2] for _, g in spots], 0.026, 0.005, s.plain(HIDE), "chest")
    at, f = on_torso(2 * D, 1.293, 0.041)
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
    arms(s)
    mantle(s)
    scarf(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Straight, cut off at the jaw; from a parting on the left the front falls low over the right brow."""
    h = Hair("hair:shade", 9, ring=0.178, cap=0.78).cap(0.006, line=hairline).drawn(194, 6, lift=17)
    how = dict(root=0.55, belly=0.60, tip=0.30, thick=0.24, cup=0.28, fine=2.6, n=24, sides=8)
    # Under layer, then upper layer, all round to the nape.
    for i, a in enumerate(np.linspace(84, 276, 11)):
        b = a if a <= 180 else a - 360
        end = 0.022 + 0.007 * (i % 2) + 0.016 * math.exp(-(((a - 180) / 50) ** 2))
        h.blade([(b, 0.170, 0.008), (b, 0.120, 0.020), (b, 0.066, 0.024), (b, end, 0.026)], 0.030, skin=3 if i % 2 else 2, **how)
    for i, a in enumerate(np.linspace(72, 288, 12)):
        b = a if a <= 180 else a - 360
        end = 0.034 + 0.008 * ((i + 1) % 2) + 0.016 * math.exp(-(((a - 180) / 50) ** 2))
        h.blade([(b, 0.232, 0.008), (b, 0.206, 0.026), (b, 0.150, 0.032), (b, 0.086, 0.032), (b, end, 0.030)], 0.034, skin=(0, 1, 2, 1)[i % 4], **how)
    # Before the ears.
    for m, end in ((-1, 0.000), (1, 0.012)):
        h.blade([(m * 44, 0.214, 0.008), (m * 56, 0.190, 0.028), (m * 63, 0.130, 0.030), (m * 63, 0.070, 0.028), (m * 59, end, 0.026)], 0.0230, skin=1, **{**how, "tip": 0.10}, past="lean")
        h.blade([(m * 52, 0.216, 0.008), (m * 70, 0.186, 0.026), (m * 77, 0.120, 0.031), (m * 76, 0.064, 0.031), (m * 74, end + 0.012, 0.030)], 0.0250, skin=0, **how, past="lean")
    # Narrow ones over the joins, all round.
    for i, (a, end) in enumerate(((88, 0.030), (112, 0.046), (138, 0.038), (164, 0.054), (190, 0.044), (216, 0.056), (242, 0.036), (268, 0.044))):
        b = a if a <= 180 else a - 360
        h.blade([(b, 0.216, 0.030), (b, 0.160, 0.040), (b, 0.094, 0.040), (b, end, 0.034)], 0.0125, skin=(1, 0, 3)[i % 3], **{**how, "sides": 6, "n": 18})
    # Behind the front the hair rises from its line, or the scalp would show there as a band.
    for i, a in enumerate((-40, -28, -16, -4, 8, 20, 32, 44)):
        low, m = float(hairline(abs(a))), 1 if a > 18 else -1
        h.blade([(a, low - 0.004 - 0.003 * (i % 2), 0.002), (a + m * 4, low + 0.014, 0.010), (a + m * 9, low + 0.032, 0.013), (a + m * 14, low + 0.046, 0.004)], 0.0150, skin=(2, 3)[i % 2], **{**how, "root": 0.12, "belly": 0.45, "tip": 0.4, "n": 12, "sides": 6})
        h.made.pop()
    # The front: over the right brow, its tip beside the eye; the eye stays free.
    sweep = {**how, "tip": 0.0, "belly": 0.45, "fine": 1.4, "n": 28}
    h.blade([(18, 0.214, 0.006), (-2, 0.216, 0.034), (-24, 0.192, 0.038), (-43, 0.142, 0.030), (-51, 0.088, 0.027), (-49, 0.040, 0.028)], 0.0270, skin=0, **sweep, past="lean")
    h.blade([(18, 0.208, 0.006), (0, 0.206, 0.031), (-17, 0.178, 0.034), (-30, 0.132, 0.025), (-35, 0.094, 0.024)], 0.0190, skin=1, **sweep)
    h.blade([(18, 0.204, 0.005), (6, 0.196, 0.026), (-6, 0.168, 0.028), (-15, 0.132, 0.021)], 0.0135, skin=2, **sweep)
    h.blade([(20, 0.214, 0.006), (34, 0.208, 0.028), (47, 0.170, 0.030), (54, 0.116, 0.024), (54, 0.066, 0.025)], 0.0210, skin=0, **sweep)
    h.blade([(20, 0.206, 0.005), (28, 0.192, 0.024), (36, 0.158, 0.025), (41, 0.122, 0.020)], 0.0120, skin=1, **sweep)
    # The crown.
    for x, wd, skin in ((-0.040, 0.030, 1), (0.044, 0.030, 2), (0.004, 0.034, 0)):
        h.blade([[x + 0.010, CHIN + 0.232, 0.050], [x, CHIN + 0.2455, 0.000], [x, CHIN + 0.236, -0.058], [x * 1.1, CHIN + 0.196, -0.108], [x * 1.1, CHIN + 0.150, -0.124]], wd, raw=True, up=[x * 4, 1.0, -0.5], skin=skin, **how)
    h.points().loose([
        ([(14, 0.206, 0.036), (-12, 0.190, 0.044), (-38, 0.142, 0.038), (-46, 0.092, 0.034)], 0.8),
        ([(56, 0.190, 0.032), (66, 0.120, 0.038), (66, 0.050, 0.036), (58, 0.004, 0.032)], 0.8),
        ([(-150, 0.150, 0.040), (-152, 0.080, 0.042), (-146, 0.024, 0.044)], 0.8),
        ([(140, 0.150, 0.040), (142, 0.080, 0.042), (150, 0.020, 0.044)], 0.8),
    ], past="lean")
    return h
