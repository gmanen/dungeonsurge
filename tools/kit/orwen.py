"""Orwen, fire mage: his own fire has had a bite of everything he wears, and it does not trouble him.

Lean, broad in the shoulders, in a long charcoal coat with a high collar. Its orange lining shows at the collar and
where the coat stands open; the hem and both sleeves are burnt off, linen is wound round his forearms. Dark brown vest,
ash grey shirt, red brown hair that stands up like a flame, a beard kept short.
"""

import math

import numpy as np

import legwear
import planes
import relief
from beards import Beard
from body import CHIN, angles, hand, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under, wedge
from elin import round_arm, shaded
from herohair import Wig
from mesh import curve, smooth, spline
from outfits import D, Suit, boots, legs, sling, stitches, weave

COAT, COAT_DARK, EMBER = "#53515a", "#3b3941", "#b85c28"
VEST, VEST_DARK, SHIRT, BRASS = "#59392b", "#3d2820", "#a2978a", "#b58843"
LINEN, BELT, TROUSERS, BOOT, CUFF = "#c2b69e", "#2e2625", "#37353c", "#46332a", "#65483a"
SINGED, BURNT = "#3a2f2f", "#1f1a1d"
SHADE, INK = (0.70, 0.68, 0.78), (0.42, 0.40, 0.48)
WARM, WARM_INK = (0.72, 0.66, 0.68), (0.46, 0.36, 0.36)
WAIST = 1.030
LEG = 1.035
UP = 0.95 * (LEG - 1)


# --- his build: lean, square shoulders, a long angular jaw --------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.065 * smooth(1.10, 1.32, y)[..., None]
    return (np.array([1.0, 1, 1.0]) + chest * np.array([1, 0, 0.5])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.154, 0.134, 0.114, 0.104, 0.066, 0.036, 0.028])
EAR = np.array([0.0785, CHIN + 0.0880, -0.0090])
JAW = planes.under_chin(planes.gaunt, 0.0011)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.gaunt, _wide, LEG, UP, hairline, breast=1.34)


# --- shirt, vest, belt ----------------------------------------------------------------------------------------------


def shirt(s):
    p = s.patch(400, 200, SHIRT)
    weave(p, 3, 0.014)
    tone(p, [[(0.40, 0), (0.60, 0), (0.62, 0.30), (0.38, 0.30)]], WARM)
    # Open at the neck, two buttons down.
    s.wrap(1.15, lambda a: 1.412 - 0.064 * np.clip(1 - np.abs(a) / 19, 0, 1), 0.007, p, rows=12, cols=61, span=(-90, 90))
    q = s.patch(300, 100, SHIRT)
    weave(q, 4, 0.014)
    relief.creased(q, [[(0.0, 0.86), (0.5, 0.80), (1.0, 0.86)]], 7, 1.1, 0.66)
    s.collar(q, 1.392, 1.440, 0.068, 0.062, gap=24, thick=0.005, flare=0.006, point=0.006)


def vest(s):
    p = s.patch(900, 480, VEST)
    weave(p, 7, 0.022)
    tone(p, [wedge(0.36, 0.98, 0.31, 0.42, 0.045), wedge(0.64, 0.98, 0.69, 0.46, 0.05)], WARM)
    relief.creased(p, [[(0.37, 0.96), (0.36, 0.75), (0.32, 0.52)], [(0.63, 0.96), (0.64, 0.78), (0.68, 0.55)], [(0.512, 0.0), (0.513, 0.5), (0.512, 1.0)]], 9, 1.1, 0.66)
    # Two darts, sewn, and the holes that sparks have left, his own work.
    for u, v0 in ((0.400, 0.34), (0.602, 0.34)):
        relief.creased(p, [[(u, v0), (u + 0.003, 0.65), (u, 0.99)]], 8, 1.1, 0.66)
        stitches(p, [(u + 0.010, v0 + 0.03), (u + 0.013, 0.65), (u + 0.010, 0.98)], "#a3714c", 0.0032, 20)
    for u, v, r in ((0.448, 0.60, 0.0062), (0.462, 0.655, 0.0036), (0.436, 0.70, 0.0044), (0.571, 0.45, 0.0040)):
        p.dot(u, v, r * 1.7, SINGED).dot(u, v, r, BURNT)
    p.rect(0, 0, 1, 0.035, VEST_DARK)
    hi = lambda a: 1.394 - 0.138 * np.clip(1 - np.abs(a) / 30, 0, 1)
    # It ends in two points below the belt.
    lo = lambda a: 0.962 - 0.036 * np.exp(-(((np.abs(a) - 17) / 12) ** 2)) + 0.022 * np.exp(-((a / 7) ** 2))
    s.wrap(lo, hi, lambda a, t: 0.016 + 0.004 * smooth(0.75, 1, t), p, rows=20, cols=81, thick=0.006, lining=s.plain(VEST_DARK), span=(-120, 120))
    brass = s.plain(BRASS, "metal")
    for y in (1.105, 1.155, 1.205, 1.250):
        at, f = on_torso(2.5 * D, y, 0.017)
        s.knob(at, f, 0.0078, brass, trunk, deep=0.5)
    b = s.patch(700, 60, BELT)
    relief.tooled(b, "#6a5148", 0.14, 70)
    s.belt(WAIST - 0.004, 0.042, 0.007, 0.024, b)
    at, f = on_torso(0, WAIST - 0.004, 0.032)
    s.buckle(at, f, 0.024, 0.026, s.plain("#a3a5ab", "metal"), trunk, 0.0042)
    # Tinder and flint.
    s.pouch(-37, WAIST - 0.040, 0.043, (0.034, 0.038, 0.019), s.plain(CUFF), brass)


# --- the coat ---------------------------------------------------------------------------------------------------------


def burnt(p, v0, seed, n):
    """Tongues of brown and black from the lower edge upwards, up to about `v0`."""
    for colour, reach, k in ((SINGED, 1.0, 0), (BURNT, 0.62, 1)):
        rng = np.random.default_rng(seed + k)
        u = np.linspace(-0.02, 1.02, n)
        high = (1 - v0) * reach * np.where(np.arange(n) % 2, 1.0, 0.45) * rng.uniform(0.7, 1.2, n)
        p.poly([(-0.02, 1.01), *[(float(a), 1 - float(b)) for a, b in zip(u, high)], (1.02, 1.01)], colour)


def torn(u, seed, n, deep):
    """How much is burnt off along an edge, 0 to `deep`: notches of all sizes, steep on one side."""
    rng = np.random.default_rng(seed)
    at = (np.arange(n) + rng.uniform(0.2, 0.8, n)) / n
    out = 0 * u
    for a, w, d in zip(at, rng.uniform(0.5, 1.1, n) / n, rng.uniform(0.25, 1, n)):
        g = (u - a) / w
        out = np.maximum(out, deep * d * np.clip(1 - np.where(g > 0, g * 1.9, -g), 0, 1))
    return out


def coat(s):
    inside = s.plain(EMBER)
    p = s.patch(900, 460, COAT)
    weave(p, 21, 0.018)
    tone(p, [wedge(0.20, 0.45, 0.16, 1.0, 0.05), wedge(0.80, 0.45, 0.84, 1.0, 0.05), wedge(0.5, 0.35, 0.5, 1.0, 0.05, 0.02)], SHADE)
    relief.creased(p, [[(0.19, 0.55), (0.17, 0.8), (0.175, 1)], [(0.81, 0.55), (0.83, 0.8), (0.825, 1)], [(0.5, 0.03), (0.502, 0.5), (0.5, 1)], [(0.30, 0.02), (0.36, 0.30), (0.40, 1)], [(0.70, 0.02), (0.64, 0.30), (0.60, 1)]], 8, 1.1, 0.66)
    # The seams of the back are sewn with the lining's thread; one shoulder is patched with what was left of a boot.
    for way in ([(0.312, 0.06), (0.370, 0.32), (0.410, 0.98)], [(0.712, 0.06), (0.652, 0.32), (0.612, 0.98)]):
        stitches(p, way, EMBER, 0.0032, 26)
    relief.mended(p, [(0.252, 0.13), (0.345, 0.10), (0.332, 0.33), (0.265, 0.34)], CUFF, EMBER, 0.6)
    p.rect(0, 0, 0.018, 1, COAT_DARK).rect(0.982, 0, 1, 1, COAT_DARK)
    s.wrap(WAIST - 0.03, 1.412, lambda a, t: 0.026 + 0.006 * smooth(0.6, 1, t) + 0.009 * smooth(0.22, 0.08, t), p, rows=18, cols=49, span=(34, 326), thick=0.007, lining=inside)
    # The front edges are turned back from the collar to the belt, orange outwards.
    for m in (-1, 1):
        t = np.linspace(0, 1, 12)
        y = 1.392 - 0.325 * t
        wide = 24 * smooth(0, 0.22, t) * smooth(1.0, 0.35, t) + 3
        k = np.linspace(0, 1, 6)
        rows = np.stack([[on_torso(m * (35 + w * ki) * D, yi - 0.012 * ki, 0.038 + 0.005 * math.sin(ki * math.pi) - 0.003 * ki)[0] for ki in k] for yi, w in zip(y, wide)])
        q = s.patch(200, 420, EMBER)
        weave(q, 23, 0.018)
        tone(q, [wedge(0.95, 0.10, 0.30, 0.75, 0.16)], WARM)
        q.rect(0.92, 0, 1, 1, COAT_DARK)
        s.part.sheet(rows, 0.005, q, trunk, away=np.stack([t * 0, y, t * 0], 1), lining_patch=s.plain(COAT_DARK))
    # Two fronts and a back, open from the hips down at both sides.
    tail(s, 26, 128, 0.625, 5, (-0.35, 0.35), inside)
    tail(s, -128, -26, 0.615, 6, (-0.40, 0.30), inside)
    tail(s, 118, 242, 0.655, 7, (-0.55, 0.0, 0.55), inside)


def tail(s, lo, hi, long, seed, folds, inside):
    a = np.linspace(lo, hi, 61)
    t = np.linspace(0, 1, 18)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    back = lo > 90
    off = 0.034 if back else 0.041
    d = long * tt - torn((k + 1) / 2, seed, 7, 0.085) * smooth(0.55, 1, tt)
    half = curve([0, 0.08, 0.16, 0.7], [0.144, 0.166, 0.170, 0.172])(d) + off + 0.135 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.094, 0.110, 0.116, 0.118])(d) + off + 0.150 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + off + 0.270 * d
    lift = 0
    for f in folds:
        gap = np.abs(k - f - 0.05 * tt) / 0.12
        lift = lift - 0.026 * smooth(0.0, 0.8, tt) * (np.exp(-(gap**2)) - 0.45 * np.exp(-(((gap - 1.9) / 0.9) ** 2)))
    # The free edges stand away, so that the lining is seen.
    lift = lift + 0.030 * tt**1.5 * np.abs(k) ** 4
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    q = np.stack([x, WAIST + 0.006 - d, z], -1)
    p = s.patch(620, 860, COAT)
    weave(p, seed, 0.018)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [shaded(spline(np.array([(f, 0.03), (f + 0.005, 0.5), (f + 0.02, 0.95)]), 12), 0.050) for f in f01] + [under(0.07, 0.010, 3)], SHADE)
    relief.creased(p, [[(f, 0.04), (f + 0.005, 0.5), (f + 0.02, 0.90)] for f in f01], 10, 1.1, 0.66)
    for u in (0.055, 0.945):
        relief.creased(p, [[(u, 0.0), (u, 0.5), (u, 0.92)]], 7, 1.1, 0.70)
        stitches(p, [(u - 0.022 * (1 if u < 0.5 else -1), 0.02), (u - 0.022 * (1 if u < 0.5 else -1), 0.5), (u - 0.022 * (1 if u < 0.5 else -1), 0.90)], EMBER, 0.0045, 44)
    if lo == 26:
        relief.mended(p, [(0.30, 0.30), (0.46, 0.285), (0.475, 0.43), (0.31, 0.44)], COAT_DARK, EMBER, 0.75)
    if back:
        relief.darned(p, (0.62, 0.42), (0.655, 0.56), EMBER, 8, 0.018, 0.0045)
    burnt(p, 0.86, seed, 23)
    lin = s.patch(300, 420, EMBER)
    weave(lin, seed + 1, 0.018)
    tone(lin, [wedge(0.35, 0.1, 0.30, 1, 0.12), wedge(0.72, 0.2, 0.75, 1, 0.12)], WARM)
    # Beside a raised knee a sliver of it turns outward (`lined` in outfits.py): there it is dark.
    for side in (-90, 90, 270):
        if lo - 20 < side < hi + 20:
            u = (side - lo) / (hi - lo)
            lin.rect(max(u - 0.17, 0), 0.30, min(u + 0.17, 1), 0.72, COAT)
    burnt(lin, 0.92, seed + 3, 17)
    s.part.sheet(q, 0.008, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lin)


def collar(s):
    """High and stiff, open before, its points standing out: orange inside."""
    b, k = np.meshgrid(np.linspace(36, 324, 49), np.linspace(0, 1, 8))
    near = np.minimum(b, 360 - b)
    tip = np.exp(-(((near - 44) / 20) ** 2))
    r = 0.072 + (0.044 + 0.034 * tip) * k**0.9
    y = 1.384 + 0.020 * smooth(100, 180, near) + (0.092 + 0.022 * tip) * k - 0.012 * smooth(48, 36, near) * k
    x, z = ring(b * D, r * 1.08, r * 0.98, r * 1.04, 2.0)
    p = s.patch(700, 220, COAT)
    weave(p, 9, 0.018)
    relief.creased(p, [[(u, 0.15), (u + (u - 0.5) * 0.03, 0.85)] for u in (0.16, 0.34, 0.66, 0.84)], 8, 1.1, 0.66)
    lin = s.patch(700, 220, EMBER)
    weave(lin, 10, 0.018)
    tone(lin, [[(0, 0), (1, 0), (1, 0.42), (0.5, 0.52), (0, 0.42)]], WARM)
    p.rect(0, 0.93, 1, 1, COAT_DARK)
    lin.rect(0, 0.94, 1, 1, COAT_DARK)
    hold = lambda q: {"chest": 0 * q[:, 0] + 0.85, "neck": 0 * q[:, 0] + 0.15}
    s.part.sheet(np.stack([x, y, z - 0.014 - 0.010 * k * smooth(110, 180, near)], -1), 0.006, p, hold, away=np.stack([k[:, 0] * 0, y.mean(1), k[:, 0] * 0 - 0.014], 1), lining_patch=lin)


# How the sleeve creases: (angle, share of its length), deep, wide.
SLEEVE = [
    ([(-22, 0.10), (12, 0.30), (54, 0.44)], 0.0090, 0.017), ([(160, 0.18), (120, 0.38), (70, 0.50)], 0.0095, 0.016), ([(-150, 0.16), (-108, 0.36), (-62, 0.48)], 0.0095, 0.016),
    ([(26, 0.90), (16, 0.74), (34, 0.60)], 0.0085, 0.014), ([(102, 0.90), (112, 0.74), (100, 0.62)], 0.0090, 0.014), ([(-54, 0.90), (-66, 0.74), (-50, 0.60)], 0.0085, 0.014), ([(-128, 0.90), (-118, 0.76), (-134, 0.62)], 0.0090, 0.014),
]


def arms(s):
    """The sleeves are burnt off below the elbow; strips of linen are wound round what is under them."""
    m = s.part.mark()
    skin = s.patch(260, 260, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 12), 0.001, skin, cap=False)
    g = s.patch(360, 360, LINEN)
    weave(g, 32, 0.03)
    for k in range(6):
        v = 0.02 + 0.165 * k
        tone(g, [[(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.12), (1, v + 0.17), (0.5, v + 0.075), (0, v + 0.15)]], (0.78, 0.72, 0.72))
        pen(g, [[(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.12)]], 6, (0.50, 0.42, 0.42))
    x = np.array([0.470, 0.472, 0.49, 0.51, 0.53, 0.55, 0.57, 0.59, 0.602, 0.604])
    sleeve(s.part, x, [0.001, 0.006, 0.0085, 0.0065, 0.0085, 0.0065, 0.0085, 0.0065, 0.007, 0.001], g, cap=False)
    # A loose end.
    p = s.patch(480, 520, COAT)
    weave(p, 24, 0.018)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.055) for w in ways], SHADE)
    relief.creased(p, ways, 9, 0.8, 0.66)
    burnt(p, 0.84, 11, 15)
    x = np.concatenate([np.linspace(0.148, 0.32, 15), np.linspace(0.335, 0.438, 11)])
    first = len(s.part.chunks)
    cols = 41
    q = sleeve(s.part, x, np.interp(x, [0.148, 0.24, 0.33, 0.40, 0.438], [0.020, 0.022, 0.020, 0.025, 0.029]), p, cols=cols, push=lambda a, xx: -round_arm(a / D, (xx - 0.148) / 0.290, SLEEVE, 0.290))
    # The end is notched: the last rows are drawn back, then closed towards the arm, orange inside.
    a = angles(cols)
    u = (a + math.pi) / (2 * math.pi)
    off = torn(u, 31, 6, 0.055)
    ch = s.part.chunks[first]
    pts = np.asarray(ch[0]).reshape(-1, cols, 3)
    pts[..., 0] -= off[None] * smooth(0.36, 0.438, pts[..., 0])
    ch[0] = pts.reshape(np.asarray(ch[0]).shape)
    end = pts[-1]
    mid = np.stack([end[:, 0], end[:, 0] * 0 + end[:, 1].mean(), end[:, 0] * 0 + end[:, 2].mean()], -1)
    rows = np.stack([end, mid + (end - mid) * 0.90 - [0.001, 0, 0], mid + (end - mid) * 0.84 - [0.03, 0, 0], mid + (end - mid) * 0.60 - [0.06, 0, 0]])
    lin = s.patch(200, 80, EMBER)
    lin.rect(0, 0, 1, 0.35, BURNT)
    from body import arm

    s.part.grid(rows, lin, arm, away=rows.mean(1))
    c = s.part.chunks[-1]
    c[1] = -np.asarray(c[1])
    c[3] = np.asarray(c[3])[:, ::-1]
    s.part.mirror(m)


def lower(s):
    # They fall over his boots; the hems have been in the fire too.
    legwear.falling(s, TROUSERS, 0.105, thread="#5d5a66")
    legwear.each(s, legwear.footwear, BOOT, 0.150, off=0.004, sole="#271c19", heel=0.024, cap=CUFF, counter="#33221b", rows=14)


def outfit():
    from pack import Entry

    s = Suit("outfit:orwen")
    s.low = s.drops(WAIST, 0.090, (0.66, 0.16), (0.66, -0.18), 0.40, 60, shins=(0, 45))
    lower(s)
    shirt(s)
    vest(s)
    coat(s)
    sling(s, 0.72, CUFF, VEST_DARK, s.plain(BRASS, "metal"), EMBER, bend=0.0, rim=1.412, way=[(0.030, 1.436), (0.041, 1.300), (0.055, 1.165), (0.076, 1.060), (0.095, 0.964)])
    collar(s)
    arms(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard ------------------------------------------------------------------------------------------------------


def hair():
    """It stands up like his fire: long strands go up from the brow and back over the head, and every one comes free at its end and
    flickers upwards, no two of a height. Short at the sides, the ears free."""
    h = Wig("orwen", 9, [32.5, 31.0, 28.5, 25.5, 21, 12, 6.5, 5.0], base=204, ground=178, head=planes.gaunt())
    h.nape(((174, 3.8, 2.4), (156, 4.4, 2.4), (138, 6.0, 2.3), (120, 10.0, 2.2), (108, 19.6, 2.0)), before=17.0)
    # A soft point in the middle, higher beside it, round at the temples.
    h.fringe(190, ((0.6, 28.0, 2.7), (-3.0, 29.3, 2.4), (4.3, 29.8, 2.6), (-6.6, 30.4, 2.5), (8.0, 30.3, 2.6), (-10.0, 29.6, 2.5), (11.2, 28.8, 2.5), (-12.9, 27.0, 2.4), (13.7, 25.8, 2.3), (-14.8, 23.8, 2.0), (15.1, 22.8, 1.9)))
    # Behind, close to the head, the ends broken off.
    for a, end, off, w, light in ((-172, 11.4, 3.2, 3.6, 0), (166, 13.4, 3.6, 3.6, 1), (-148, 14.6, 3.6, 3.5, 1), (142, 12.8, 3.4, 3.5, 0), (-124, 18.2, 3.8, 3.3, 0), (118, 19.4, 3.8, 3.3, 0)):
        h.put([(a * 0.94, 40, 1.6), (a, 35.4, 3.0), (a * 1.01, (35 + end) / 2, 3.4), (a * 0.96, end, off)], w, 2, (0.42, 0.05) if light else None, belly=0.52, tip=1.3)
    # The sides go back over the ear and rise at the end.
    for m in (-1, 1):
        for a, y, up, long, w, light in ((70, 21.6, 1.6, 40, 2.3, 0), (62, 25.0, 3.0, 56, 2.9, 1), (54, 28.6, 4.4, 70, 3.1, 0)):
            h.put([(a, y, 0.7), (a + long * 0.33, y + up * 0.35, 2.4), (a + long * 0.70, y + up * 0.8, 3.6), (a + long, y + up * 1.6 + (0.6 if m > 0 else 0), 6.8)], w, 2, (0.44, 0.05) if light else None, 0.6, m, whorl=False, root=0.55, belly=0.42, tip=0.9)
        h.put([(78, 26, 1.2), (86, 21, 2.0), (90, 15.0, 1.5)], 1.3, 1, None, 0.4, m, whorl=False, root=0.6, tip=1.2)
    # The fire, from behind forwards: (beside at the root, where it starts, how long it is, how far aside it leans, how high its end stands, breadth).
    for x, up0, long, lean, high, wide, light in (
        (-0.30, 112, 54, -0.14, 8.6, 0.038, 0), (0.04, 116, 56, 0.05, 9.6, 0.040, 1), (0.34, 111, 52, 0.14, 8.2, 0.038, 0),
        (-0.47, 86, 56, -0.14, 9.0, 0.036, 0), (-0.17, 90, 58, -0.08, 11.0, 0.039, 1), (0.18, 88, 58, 0.09, 10.4, 0.039, 0), (0.48, 86, 54, 0.14, 8.6, 0.036, 1),
        (-0.36, 62, 58, -0.14, 9.4, 0.035, 1), (-0.05, 66, 56, 0.05, 11.4, 0.038, 0), (0.30, 63, 58, 0.12, 10.2, 0.036, 0),
        (-0.55, 40, 56, -0.12, 7.0, 0.031, 0), (0.55, 40, 58, 0.12, 7.6, 0.031, 0),
        (-0.40, 34, 53, -0.17, 9.8, 0.031, 1), (0.41, 34, 60, 0.15, 7.6, 0.031, 0),
        (-0.24, 31, 60, -0.13, 9.0, 0.031, 0), (0.25, 31, 54, 0.17, 11.2, 0.031, 1),
        (-0.08, 30, 54, -0.10, 12.6, 0.032, 1), (0.09, 30, 60, 0.13, 9.6, 0.029, 0),
    ):
        k = np.array([0, 0.14, 0.36, 0.62, 0.84, 1.0])
        off = np.array([0.3, 2.6, 4.3, 4.9, 5.0 + 0.40 * (high - 5), high])
        h.swept(list(zip(x + lean * k**1.6, up0 + long * k, off)), wide, (0.40, 0.05) if light else None, root=0.42, belly=0.36, thick=0.46, n=20, tip=0.02)
    # Two that have come loose over the brow, off the middle.
    h.put([(-3.4, 33.0, 1.7), (-5.0, 31.8, 2.7), (-6.9, 28.0, 2.5), (-6.4, 23.4, 1.5)], 1.15, 1, None, front=True, whorl=False, tip=1.4, root=0.45)
    h.put([(-5.4, 32.6, 1.6), (-7.8, 31.0, 2.3), (-9.7, 28.2, 2.2), (-10.0, 25.0, 1.5)], 0.8, 1, None, front=True, whorl=False, tip=1.4, root=0.45)
    beard(h)
    return h


def beard(h):
    """Kept short: a close edge along the jaw that grows into a small pointed beard on the chin."""
    b = Beard(h, _wide, narrow=0.34, deep=6.0)
    hem = [(-97, 18.6, 0.0), (-80, 9.6, 0), (-62, 3.4, 0.2), (-46, 0.8, 0), (-32, -0.6, 0.3), (-19, -0.8, 0), (-7, -4.4, 0.4), (4, -2.6, 0), (15, -3.4, 0.3), (30, 0.2, 0), (46, 0.6, 0.2), (68, 5.0, 0), (97, 18.6, 0.0)]
    top = [(0, 4.4), (9, 4.3), (18, 3.7), (30, 3.0), (44, 3.4), (58, 5.4), (70, 9.2), (80, 14.0), (98, 23.0)]
    b.row(top, hem, [(0, 0.05), (0.2, 0.5), (0.5, 1.0), (0.8, 1.4), (1, 1.2)], base=188, light=0.44, seed=3, per=5, rows=12)
    b.locks([([(0.4, 5.3, 0.2), (0.2, 4.0, 1.2), (-0.4, 1.6, 1.9), (-1.0, -1.0, 2.2)], 1.0, 1, None, 1)])
