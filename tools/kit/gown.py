"""The first robe, plain, for mage and healer alike: worn by the player's own characters.

Undyed wool to the middle of the shin, laid over in front with a blue edge from the neck to the hem, sleeves that widen over a
linen shirt, and a short cape in the player's blue that comes to a point behind. One sleeve has ink on it, a spark went through the hem.
"""

import math

import numpy as np

import legwear
import pleats
import relief
import starter
from body import on_torso, ring, sleeve
from flesh import hand
from drawn import tone, under, wedge
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, legs, stitches, weave
from starter import BELT, BLUE, BLUE_DARK, BLUE_SHADE, HIDE, HORN, WOOL, WOOL_SHADE

GREY, GREY_DARK, LINEN, HEATHER = "#b5a896", "#6f6257", "#ddd2b8", "#8f7d97"
SHADE = (0.76, 0.72, 0.76)
TROUSERS, BOOT, BOOT_DARK, INK, BRASS = "#544c50", "#6a4b38", "#4a3329", "#2b2840", "#b99550"
HEM = 0.300

FOLDS = (
    (-160, 0.034, 0.02, 1, 8),
    (-122, 0.022, 0.0, 0.62, -5),
    (-90, 0.024, 0.04, 1, 8),
    (-50, 0.020, 0.30, 1, -6),
    (-16, 0.022, 0.02, 1, -5),
    (44, 0.022, 0.05, 1, 7),
    (78, 0.020, 0.0, 0.6, -6),
    (108, 0.028, 0.10, 1, 7),
    (146, 0.034, 0.02, 1, -6),
)
PULLS = [
    ([(-60, 0.36), (-34, 0.64), (6, 0.96)], 0.011, 0.016),
    ([(-40, 0.62), (-18, 0.82), (8, 1.03)], 0.009, 0.013),
    ([(72, 0.40), (60, 0.70), (50, 1.02)], 0.012, 0.016),
    ([(94, 0.52), (90, 0.76), (92, 1.02)], 0.011, 0.015),
    ([(-94, 0.50), (-88, 0.76), (-92, 1.02)], 0.011, 0.015),
    ([(122, 0.42), (130, 0.72), (126, 1.02)], 0.012, 0.016),
    ([(-120, 0.44), (-130, 0.72), (-126, 1.02)], 0.012, 0.016),
    ([(176, 0.56), (172, 0.78), (178, 1.02)], 0.010, 0.014),
]
# Where the upper half ends, from the neck to the belt: (angle, height). Below, it goes on to the hem.
EDGE = [(-16, 1.395), (-4, 1.33), (10, 1.22), (18, 1.12), (20, 1.022)]


def skirt_at(a, y, out=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = BELT - y
    half = curve([0, 0.08, 0.16, 0.6], [0.142, 0.166, 0.172, 0.174])(d) + 0.022 + 0.100 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.096, 0.112, 0.120, 0.122])(d) + 0.022 + 0.135 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.118, 0.126, 0.126])(d) + 0.022 + 0.180 * d
    lift = out - pleats.dips(a, d / (BELT - HEM), FOLDS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def edging(s, w=900):
    e = s.patch(w, 60, BLUE)
    weave(e, 9, 0.010)
    e.shade(lambda u, v: 1.04 - 0.14 * v)
    for v in (0.18, 0.82):
        stitches(e, [(0.005, v), (0.5, v), (0.995, v)], HORN, 0.0030, w // 20)
    return e


def gown(s):
    p = s.patch(1100, 430, GREY)
    weave(p, 7, 0.012)
    hi = lambda a: 1.402 - 0.030 * np.exp(-((a / 14) ** 2))
    lo = BELT - 0.02
    ways = [[((c + 180) / 360, v) for c, v in w] for w, _, _ in PULLS]
    tone(
        p,
        [wedge(0.31, 0.42, 0.34, 1.0, 0.045), wedge(0.69, 0.46, 0.66, 1.0, 0.045), wedge(0.85, 0.44, 0.88, 1.0, 0.045), wedge(0.15, 0.42, 0.11, 1.0, 0.045)],
        SHADE,
    )
    relief.creased(p, ways, 9, 0.8, 0.66)
    full = lambda a, t: (
        0.019
        + 0.008 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.42) / 0.26) ** 2))
        + 0.009 * np.exp(-(((t - 0.82) / 0.09) ** 2))
        - 0.006 * smooth(0.90, 1.0, t)
    )
    s.wrap(lo, hi, lambda a, t: full(a, t) - relief.creases(a, t, PULLS, 0.38), p, rows=26, cols=89, thick=0.007, lining=s.plain(GREY_DARK))
    a, t = np.linspace(-180, 180, 109), np.linspace(0, 1, 22)
    aa, tt = np.meshgrid(a, t)
    q = skirt_at(aa, BELT - (BELT - HEM) * tt * pleats.hem(aa, 1.0, 0.020, FOLDS))
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 700, GREY)
    weave(k, 5, 0.012)
    tone(k, [under(0.07, 0.01, 4)], SHADE)
    pleats.drawn(k, FOLDS, SHADE, 3)
    relief.strapped(k, [(0.915, 1.0)], BLUE, 1.0)
    stitches(k, [(0.0, 0.935), (0.5, 0.935), (1.0, 0.935)], HORN, 0.0022, 100)
    # A spark went through it: the hole is patched with what somebody had left of a better robe.
    relief.mended(k, [(0.408, 0.66), (0.446, 0.645), (0.450, 0.775), (0.412, 0.785)], HEATHER, LINEN, 0.45)
    # Close behind the cloth and without ink: the dark hull of the lining came through the folds, and deep behind them through the lap.
    deep = 0.007 + 0.005 * smooth(0, 0.12, tt) * smooth(1, 0.86, tt)
    s.part.sheet(
        q, deep[..., None], k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(GREY_DARK), closed=True, as_one=True, ink=0.0
    )
    # The pale edge of the upper half, above the belt and below it.
    line = spline(np.array(EDGE) * [1 / 60, 8], 20) / [1 / 60, 8]
    spots = [on_torso(b * D, y, float(full(np.array(b), (float(hi(b)) - y) / (float(hi(b)) - lo))) + 0.005) for b, y in line]
    from body import trunk

    e = edging(s)
    s.band([c[0] for c in spots], [c[1][2] for c in spots], 0.030, 0.004, e, trunk, whole=True)
    y = np.linspace(BELT - 0.004, HEM + 0.004, 24)
    at = 20 + 5 * np.linspace(0, 1, 24)
    way = np.array([skirt_at(b, h, 0.0045) for b, h in zip(at, y)])
    side = np.array([skirt_at(b + 3, h, 0.0045) - skirt_at(b - 3, h, 0.0045) for b, h in zip(at, y)])
    s.band(way, unit(np.cross(side, np.gradient(way, axis=0)) * -1), 0.034, 0.004, e, s.low, whole=True)


SLEEVE = [
    ([(0.28, 0.10), (0.33, 0.34), (0.30, 0.60)], 0.010),
    ([(0.70, 0.08), (0.65, 0.30), (0.71, 0.54)], 0.010),
    ([(0.18, 0.52), (0.40, 0.61), (0.58, 0.54)], 0.012),
    ([(0.50, 0.72), (0.68, 0.66), (0.86, 0.73)], 0.010),
    ([(0.14, 0.96), (0.17, 0.80), (0.12, 0.64)], 0.010),
]


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin, nails=s.patch(24, 24, (2, 212)))
    lin = s.patch(320, 240, LINEN)
    weave(lin, 41, 0.008)
    relief.creased(lin, [[(0.1, 0.35), (0.4, 0.45), (0.7, 0.36)], [(0.4, 0.68), (0.7, 0.74), (0.95, 0.66)]], 7, 1.0, 0.70)
    sleeve(
        s.part,
        np.array([0.42, 0.48, 0.54, 0.585, 0.598, 0.600, 0.614, 0.624, 0.627]),
        np.array([0.012, 0.013, 0.012, 0.012, 0.006, 0.010, 0.011, 0.008, 0.001]),
        lin,
        cap=False,
    )
    s.part.mirror(m)
    x = np.linspace(0.150, 0.548, 28)
    long = x[-1] - x[0]
    push = lambda a, xx: (
        0.006 * np.cos(4 * a + 0.6) * smooth(0.38, 0.54, xx)
        - relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.015) for w, deep in SLEEVE], long)
    )
    off = np.interp(x, [0.150, 0.24, 0.36, 0.45, 0.548], [0.009, 0.013, 0.022, 0.034, 0.052])
    fall = lambda xx: 0.036 * smooth(0.36, 0.548, xx)
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(560, 560, GREY)
        weave(p, 24 + right, 0.012)
        tone(p, [wedge(0.30, 0.10, 0.31, 0.60, 0.05), wedge(0.68, 0.08, 0.70, 0.58, 0.05), [(0.20, 0.54), (0.40, 0.62), (0.58, 0.55), (0.42, 0.70)]], SHADE)
        relief.creased(p, [w for w, _ in SLEEVE], 8, 0.9, 0.66)
        p.rect(0, 0.885, 1, 1, BLUE)
        relief.creased(p, [[(0, 0.88), (0.5, 0.88), (1, 0.88)]], 7, 1.2, 0.62)
        stitches(p, [(0.0, 0.915), (0.5, 0.915), (1.0, 0.915)], HORN, 0.0060, 30)
        if right:  # ink, on the hand that writes
            for u, v, r in ((0.55, 0.945, 0.020), (0.585, 0.905, 0.012), (0.52, 0.86, 0.009), (0.61, 0.955, 0.008)):
                p.dot(u, v, r, INK)
        sleeve(s.part, x, off, p, cols=33, push=push, drop=fall(x))
        xi = np.array([0.548, 0.520, 0.47])
        sleeve(s.part, xi, [0.052, 0.042, 0.004], s.plain(GREY_DARK), push=lambda a, xx: 0.006 * np.cos(4 * a + 0.6), drop=fall(xi), cap=False)
        c = s.part.chunks[-1]
        c[1], c[3] = -c[1], c[3][:, ::-1]
        legwear.only(s, m, right)


FALLS = [
    (m * c, deep, start, 1.0, lean * m)
    for m in (1, -1)
    for c, deep, start, lean in ((34, 0.012, 0.30, 5), (62, 0.015, 0.22, 4), (90, 0.013, 0.36, -2), (118, 0.013, 0.22, -4), (148, 0.012, 0.30, -5))
]


def cape(s):
    """Short, over both shoulders, open before, to a point behind; it lies over the arms and goes with them."""
    share = s.cloth_over(90)
    other = share.replace("left", "right")

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        arm = smooth(0.11, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(150, 112, b) * smooth(20, 50, b)
        left = v[:, 0] > 0
        return {share: arm * left, other: arm * ~left, "chest": 1 - arm}

    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34],
        [
            [0.080, 0.074, 0.082],
            [0.118, 0.096, 0.104],
            [0.170, 0.124, 0.122],
            [0.210, 0.142, 0.136],
            [0.234, 0.152, 0.146],
            [0.248, 0.156, 0.154],
            [0.258, 0.158, 0.164],
            [0.264, 0.160, 0.174],
        ],
    )
    lo, hi = 9, 351
    cols, rows = 97, 18
    a, t = np.linspace(lo, hi, cols), np.linspace(0, 1, rows) ** 0.92
    aa, tt = np.meshgrid(a, t)
    turn = np.where(aa > 180, aa - 360, aa)
    k = np.linspace(0, 1, cols)
    reach = curve([0, 0.10, 0.27, 0.42, 0.5, 0.58, 0.73, 0.90, 1], [0.150, 0.190, 0.232, 0.262, 0.315, 0.262, 0.232, 0.190, 0.150])(k)
    d = tt * reach
    form = shape(d)
    f = (
        0.004
        + 0.009 * smooth(0.02, 0.08, d)
        + smooth(0.10, 0.22, d) * (0.011 * np.exp(-(((np.abs(turn) - 116) / 34) ** 2)) + 0.018 * np.exp(-(((np.abs(turn) - 46) / 30) ** 2)))
        - pleats.dips(turn, d / 0.25, FALLS, 7.0)
    )
    # It opens before as it falls.
    x, z = ring((aa + (180 - aa) / 171 * 16 * tt * np.exp(-(((np.abs(turn) - 9) / 30) ** 2))) * D, form[..., 0] + f, form[..., 1] + f, form[..., 2] + f, 2.25)
    q = np.stack([x, 1.421 - d, z - 0.012], -1)
    p = s.patch(1300, 430, BLUE)
    weave(p, 51, 0.012)
    ways = []
    for c, deep, start, _, lean in FALLS:
        u = (c % 360 - lo) / (hi - lo)
        r = float(np.interp(u, k, reach))
        v = np.linspace(start * 0.25 / r + 0.12, 0.86, 8)
        ways.append([(float(((c + lean * y * r / 0.25) % 360 - lo) / (hi - lo)), float(y)) for y in v])
    tone(p, [*(wedge(w[0][0], w[0][1], w[-1][0], 0.88, 0.030) for w in ways), under(0.07, 0.01, 3)], BLUE_SHADE)
    relief.creased(p, ways, 8, 0.8, 0.66)
    relief.strapped(p, [(0.89, 1.0)], LINEN, 1.0)
    p.rect(0, 0, 0.018, 1, LINEN).rect(0.982, 0, 1, 1, LINEN)
    stitches(p, [(0.02, 0.945), (0.5, 0.945), (0.98, 0.945)], BLUE_DARK, 0.0030, 90)
    relief.darned(p, (0.300, 0.62), (0.318, 0.80), HORN, 6, 0.008, 0.0024)
    s.part.sheet(q, 0.006, p, s.gives_way(near), away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(BLUE_DARK))
    # Two horn buttons and the cord between them hold it.
    ends = [q[4, 1], q[4, -2]]
    f_ = np.eye(3)
    horn, cord = s.plain(BRASS, "metal"), s.plain(BLUE_DARK)
    for e in ends:
        s.knob(e + [0, 0, 0.005], f_, 0.0115, horn, "chest", deep=0.5)
    a_, b_ = (e + np.array([0, 0, 0.009]) for e in ends)
    for sag in (0.008, 0.020):
        s.part.tube(spline(np.array([a_, (a_ + b_) / 2 - [0, sag, -0.004], b_]), 9), 0.0034, cord, "chest", sides=5)


def collar(s):
    c = s.patch(420, 100, LINEN)
    weave(c, 31, 0.008)
    tone(c, [[(0, 0.62), (0.5, 0.56), (1, 0.62), (1, 1), (0, 1)]], WOOL_SHADE)
    stitches(c, [(0.02, 0.16), (0.5, 0.16), (0.98, 0.16)], GREY_DARK, 0.0042, 30)
    s.collar(c, lo=1.372, hi=1.440, r0=0.082, r1=0.071, gap=11, thick=0.006, lining=s.plain(LINEN))
    u = s.patch(300, 60, LINEN)
    s.wrap(1.345, lambda a: 1.414 - 0.046 * np.exp(-((a / 16) ** 2)), 0.007, u, rows=6, cols=49)


def belt(s):
    from body import trunk

    b = s.patch(900, 80, HIDE)
    weave(b, 3, 0.03)
    relief.tooled(b, HORN, 0.12, 80)
    s.belt(BELT, 0.044, 0.007, 0.034, b)
    brass = s.plain(BRASS, "metal")
    at, f = on_torso(-10 * D, BELT, 0.044)
    s.buckle(at, f, 0.022, 0.025, brass, trunk, 0.0046)
    s.pouch(-96, BELT - 0.050, 0.052, (0.042, 0.048, 0.026), s.plain(HIDE), brass, tilt=0.06)
    s.low = "hips"
    # A roll of notes in a loop, behind the pouch.
    at, f = on_torso(-130 * D, BELT - 0.030, 0.056)
    way = unit(f[1] * 0.95 + f[0] * 0.30)
    s.part.tube([at - way * 0.080, at + way * 0.075], 0.0165, s.plain(LINEN), "hips", sides=10)
    for h in (-0.030, 0.034):
        s.part.tube([at + way * (h - 0.006), at + way * (h + 0.006)], 0.0185, s.plain(BLUE_DARK if h < 0 else HIDE), "hips", sides=10)
    # The loop it is pushed through: from behind the belt over its upper edge, down round the roll and back.
    ring_ = np.linspace(-0.5, 1.5, 15) * math.pi
    c = at + way * 0.012
    side = unit(np.cross(way, f[2]))
    loop = [c + 0.0205 * (f[2] * math.sin(x) + side * math.cos(x)) for x in ring_]
    s.band(loop, [unit(q - c) for q in loop], 0.026, 0.0035, s.plain(BOOT_DARK), "hips")
    tab = [on_torso(-130 * D, BELT + y, o)[0] for y, o in ((0.010, 0.036), (0.027, 0.046), (0.020, 0.055), (-0.010, 0.056))] + [c + f[2] * 0.0225]
    s.band(tab, [[0, 1.0, 0], unit(f[2] + [0, 1.5, 0]), f[2], f[2], f[2]], 0.026, 0.0035, s.plain(BOOT_DARK), "hips")


def lower(s):
    top = 0.285
    legs(s, TROUSERS, puff=0.003)
    legwear.each(
        s,
        legwear.footwear,
        BOOT,
        top,
        off=0.010,
        sole="#2c1f1c",
        heel=0.020,
        cap=BOOT_DARK,
        counter=BOOT_DARK,
        laces=HORN,
        flare=0.006,
        peak=0.012,
        thread="#a5835c",
    )


STRAP = (HIDE, BOOT_DARK, "#8d99a3", HORN)  # hide, keepers, metal, thread


def hanging(s):
    s.low = s.drops(
        BELT, 0.090, (0.505, 0.15), (0.625, -0.22), HEM, 84, shins=(70, 96), soft=0.11, sides=(40, 108), belt=0.15, shared=True, falls=(38, 62, 0.085)
    )


def under_strap(s):
    """What the strap of a shield lies on."""
    hanging(s)
    gown(s)
    cape(s)
    belt(s)


def outfit(s):
    hanging(s)
    lower(s)
    arms(s)
    gown(s)
    cape(s)
    s.under_hair(0.022)
    collar(s)
    belt(s)
    starter.frog(s)
