"""The robe of a master of the art, a rare find, for mage and healer alike: worn by the player's own characters.

Pale wool to the middle of the shin, and over it a robe of the player's blue that is cut like a flower: it crosses to a point at
the waist, and below the belt it hangs in long petals that part before. Wide sleeves fall open over narrow ones, and a collar of
two rows of petals lies on the shoulders. Branches are sewn on in raised thread; one petal was sewn again by another hand.
"""

import math

import numpy as np

import gown
import legwear
import pleats
import relief
import starter
from body import on_torso, ring, sleeve, trunk
from flesh import hand
from drawn import tone, under, wedge
from hunt import SAPPHIRE, SILVER, SILVER_LOW, leaf
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, stitches, weave
from starter import BELT, BLUE, BLUE_DARK, BLUE_SHADE

COOL, IVORY, IVORY_DARK, NIGHT, THREAD, OTHER, BLUE_SHADE_THREAD = "#a9b9cf", "#d8d0c2", "#8c8492", "#33456b", "#c9d3e2", "#d9b978", "#7f8aa0"
SHADE = (0.76, 0.73, 0.80)
TROUSERS, BOOT, BOOT_DARK = "#cdbfae", "#4d3a45", "#392b38"
HEM = gown.HEM


def robe_at(a, y, out=0.0):
    """Falls straight from the belt, wide enough for a step: on a man the plain robe's bell looked like a gown."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = BELT - y
    half = curve([0, 0.08, 0.16, 0.6], [0.152, 0.168, 0.172, 0.174])(d) + 0.024 + 0.068 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.104, 0.114, 0.120, 0.122])(d) + 0.026 + 0.118 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.102, 0.118, 0.126, 0.126])(d) + 0.024 + 0.120 * d
    lift = out - pleats.dips(a, d / (BELT - HEM), gown.FOLDS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def branch(p, way, places, wide=0.010, colour=THREAD, high=3.4):
    """A stem and leaves along it in raised thread, each leaf with its rib. `places`: (share of the way, side, length)."""
    from PIL import Image, ImageDraw, ImageFilter

    k = p.w / p.h
    line = spline(np.array(way, float), 40)
    step = np.gradient(line, axis=0) * [1, 1 / k]
    on = Image.new("L", (p.w, p.h), 0)
    pen = ImageDraw.Draw(on)
    ribs = []

    def draw(p):
        p.line([tuple(q) for q in line], wide, colour)
        pen.line([(x * p.w, y * p.h) for x, y in line], fill=255, width=max(2, round(wide * p.w)))
        for t, m, long in places:
            i = round(t * 39)
            run = math.degrees(math.atan2(-step[i, 1], step[i, 0]))
            one, two, rib = leaf([line[i, 0], line[i, 1] / k], run + 42 * m, long, long * 0.25)
            shape = [(x, y * k) for x, y in one + two[::-1]]
            p.poly(shape, colour)
            pen.polygon([(x * p.w, y * p.h) for x, y in shape], fill=255)
            ribs.append([(x, y * k) for x, y in rib])

    relief.sewn(p, draw, high, 0.6)
    hard = np.asarray(on.filter(ImageFilter.GaussianBlur(1.0)), np.float32) / 255
    # The shade it throws, down and to one side.
    thrown = np.roll(np.asarray(on.filter(ImageFilter.GaussianBlur(3.5)), np.float32) / 255, (5, 4), (0, 1))
    p.shade(1 - 0.55 * np.clip(thrown * 1.3 - hard, 0, 1))
    return relief.engraved(p, ribs, max(2.5 / p.w, 0.22 * wide), 1.6, 0.66)


def under_robe(s):
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 18)
    aa, tt = np.meshgrid(a, t)
    q = robe_at(aa, BELT - (BELT - HEM) * tt * pleats.hem(aa, 1.0, 0.014, gown.FOLDS), -0.004)
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 700, IVORY)
    weave(k, 5, 0.008)
    pleats.drawn(k, gown.FOLDS, SHADE, 3)
    relief.strapped(k, [(0.900, 0.975)], NIGHT, 1.4)
    deep = 0.007 + 0.005 * smooth(0, 0.12, tt) * smooth(1, 0.86, tt)
    s.part.sheet(
        q, deep[..., None], k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(IVORY_DARK), closed=True, as_one=True, ink=0.0
    )


def petal(s, mid, half, low, off, colour, seed, sewn=True, thread=THREAD, lean=0.0):
    """One long petal of the blue robe, from the belt to the height `low`, its edge bound in silver."""
    u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 15))
    wide = np.where(t < 0.45, 1.0, np.sqrt(np.clip(1 - ((t - 0.45) / 0.55).clip(0, 1) ** 1.45, 0, 1)))
    y = BELT - 0.006 - (BELT - 0.006 - low) * t
    lie = 0.007 * (1 - u**2) * smooth(0.02, 0.35, t) + 0.010 * smooth(0.62, 1, t)
    q = robe_at(mid + half * u * wide + lean * t, y, off * (0.35 + 0.65 * smooth(0, 0.16, t)) + lie)
    p = s.patch(360, 760, colour)
    weave(p, seed, 0.010)
    tone(p, [under(0.07, 0.01, 2), wedge(0.24, 0.06, 0.20, 0.70, 0.05), wedge(0.80, 0.10, 0.84, 0.62, 0.05)], BLUE_SHADE)
    relief.creased(p, [[(0.25, 0.02), (0.23, 0.3), (0.22, 0.62)], [(0.79, 0.03), (0.81, 0.26), (0.83, 0.52)]], 8, 1.0, 0.68)
    if sewn:
        branch(
            p,
            [(0.50, 0.94), (0.47, 0.80), (0.53, 0.64), (0.50, 0.46)],
            [(0.10, 1, 0.21), (0.16, -1, 0.21), (0.38, 1, 0.21), (0.46, -1, 0.21), (0.68, 1, 0.18), (0.76, -1, 0.18), (0.99, 0, 0.17)],
            0.024,
            thread,
        )
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(NIGHT))
    s.part.tube(np.concatenate([q[1:-1, 0], q[-1, 5:6], q[-2:0:-1, -1]]), 0.0054, s.plain(SILVER, "metal"), s.low, sides=4)


def stole(s):
    """The narrow panel that hangs from the belt before, over the pale robe."""
    u, t = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 17))
    low = 0.430 + 0.045 * np.abs(u)
    y = BELT + 0.004 - (BELT - low) * t
    q = robe_at((12 - 1.5 * t) * u, y, 0.012 + 0.004 * (1 - u**2))
    p = s.patch(220, 900, NIGHT)
    weave(p, 61, 0.010)
    branch(
        p,
        [(0.50, 0.93), (0.43, 0.75), (0.57, 0.52), (0.44, 0.30), (0.50, 0.14)],
        [(k, w, 0.30) for i, k in enumerate((0.05, 0.19, 0.33, 0.47, 0.61, 0.75, 0.87)) for w in ((1, -1) if i % 2 == 0 else (-1, 1))] + [(0.99, 0, 0.28)],
        0.030,
    )
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(BLUE_DARK))
    s.part.tube(np.concatenate([q[1:, 0], q[-1, 1:-1], q[:0:-1, -1]]), 0.0044, s.plain(SILVER, "metal"), s.low, sides=4)


def petals(s):
    stole(s)
    for m in (1, -1):
        petal(s, m * 76, 20, 0.500, 0.012, NIGHT, 42, sewn=False)
        petal(s, m * 151, 22, 0.375, 0.024, BLUE, 43)
        petal(s, m * 101, 25, 0.450, 0.036, BLUE, 44, thread=OTHER if m < 0 else THREAD)
        petal(s, m * 52, 25, 0.520, 0.026, BLUE, 45)


V = [(27, 1.400), (22, 1.35), (13, 1.27), (3, 1.190)]


def body(s):
    p = s.patch(1100, 400, BLUE)
    weave(p, 7, 0.010)
    hi = lambda a: 1.402 - 0.030 * np.exp(-((a / 14) ** 2))
    lo = BELT - 0.01
    at = lambda b, y: ((b + 180) / 360, (float(hi(b)) - y) / (float(hi(b)) - lo))
    ways = [[((c + 180) / 360, v) for c, v in w] for w, _, _ in gown.PULLS]
    tone(
        p,
        [wedge(0.31, 0.42, 0.34, 1.0, 0.040), wedge(0.69, 0.46, 0.66, 1.0, 0.040), wedge(0.85, 0.44, 0.88, 1.0, 0.045), wedge(0.15, 0.42, 0.11, 1.0, 0.045)],
        BLUE_SHADE,
    )
    relief.creased(p, ways, 9, 0.8, 0.66)
    p.poly([at(-b, y) for b, y in V] + [at(b, y) for b, y in V[::-1]] + [(0.58, 0), (0.42, 0)], IVORY)
    # Inside, the shirt's own crossed edge and cooler linen, laced: pale wool alone looked like a bare breast.
    inner = [(b - 9.5, y) for b, y in V[:3]] + [(0, 1.245)]
    p.poly([at(-b, y) for b, y in inner] + [at(b, y) for b, y in inner[::-1]] + [(0.56, 0), (0.44, 0)], COOL)
    edge = [[at(m * b, y) for b, y in inner] for m in (-1, 1)]
    relief.creased(p, edge, 8, 1.8, 0.55)
    for m, e in zip((-1, 1), edge):
        stitches(p, [(u + m * 0.008, v) for u, v in e], BLUE_SHADE_THREAD, 0.0022, 12)
    for y in (1.365, 1.335, 1.305):
        for m in (-1, 1):
            p.line([at(m * 5.5, y), at(-m * 5.5, y - 0.022)], 0.0034, NIGHT)
    full = lambda a, t: (
        0.019
        + 0.008 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.42) / 0.26) ** 2))
        + 0.012 * np.exp(-(((t - 0.80) / 0.13) ** 2))
        + 0.004 * smooth(0.6, 0.9, t)
    )
    s.wrap(lo, hi, lambda a, t: full(a, t) - relief.creases(a, t, gown.PULLS, 0.38), p, rows=20, cols=81, thick=0.007, lining=s.plain(BLUE_DARK))
    # Broad borders, the left one over the right.
    silver = s.plain(SILVER, "metal")
    for m, up in ((-1, 0.004), (1, 0.008)):
        line = spline(np.array(V + [(-7, 1.150)]) * [1 / 60, 8], 16) / [1 / 60, 8]
        spots = [on_torso(m * b * D, y, float(full(np.array(m * b), (float(hi(b)) - y) / (float(hi(b)) - lo))) + up) for b, y in line]
        e = s.patch(620, 90, NIGHT)
        branch(e, [(0.03, 0.5), (0.3, 0.42), (0.6, 0.58), (0.97, 0.5)], [(k, w, 0.040) for k in (0.08, 0.24, 0.40, 0.56, 0.72, 0.88) for w in (1, -1)], 0.0055)
        c, o = np.array([x[0] for x in spots]), np.array([x[1][2] for x in spots])
        s.band(c, o, 0.040, 0.005, e, trunk, whole=True)
        side = unit(np.cross(unit(np.gradient(c, axis=0)), o))
        for w in (-1, 1):
            s.part.tube(c + side * 0.0195 * w + o * 0.004, 0.0032, silver, trunk, sides=5)


def girdle(s):
    """Broad and stiff, pointed upwards before and behind, laced in thread; the belt lies on its lower end."""
    b = s.patch(1000, 190, NIGHT)
    weave(b, 13, 0.012)
    for m in (-1, 1):
        for start in (0.5, 0.5 - 0.5 * m):
            x = lambda d: start + m * d
            branch(
                b,
                [(x(0.03), 0.52), (x(0.09), 0.34), (x(0.16), 0.52), (x(0.22), 0.38)],
                [
                    (0.05, 1, 0.034),
                    (0.05, -1, 0.034),
                    (0.28, 1, 0.036),
                    (0.34, -1, 0.036),
                    (0.56, 1, 0.036),
                    (0.62, -1, 0.036),
                    (0.80, 1, 0.030),
                    (0.86, -1, 0.030),
                    (0.99, 0, 0.030),
                ],
                0.0036,
            )
    peak = lambda a: 0.030 * np.exp(-np.abs(a) / 24) + 0.022 * np.exp(-(180 - np.abs(a)) / 24)
    q = s.wrap(BELT - 0.012, lambda a: 1.104 + peak(a), lambda a, t: 0.040 + 0.004 * t, b, rows=6, cols=81, thick=0.007, lining=s.plain(BLUE_DARK))
    s.part.tube(q[0][:-1], 0.0040, s.plain(SILVER, "metal"), trunk, sides=5, loop=True)
    b = s.patch(900, 80, BOOT)
    weave(b, 3, 0.02)
    relief.tooled(b, SILVER_LOW, 0.12, 80)
    s.belt(BELT, 0.044, 0.008, 0.056, b)
    silver = s.plain(SILVER, "metal")
    at, f = on_torso(0, 1.092, 0.054)
    s.gem(at, f, 0.0165, s.plain(SAPPHIRE, "gem"), silver, trunk)
    at, f = on_torso(-6 * D, BELT, 0.066)
    s.buckle(at, f, 0.021, 0.024, silver, trunk, 0.0046)

    # The pouch hangs on a loop round the belt, low enough for the wide sleeve to pass over it.
    def hold(p):
        k = 0.14 * smooth(BELT - 0.030, BELT - 0.080, p[:, 1])
        return {"hips": 1 - k, "rightUpperLeg": k}

    s.strap([(-140, BELT + 0.026), (-140, BELT), (-140, BELT - 0.045), (-140, BELT - 0.100)], 0.026, 0.005, 0.066, s.plain(BOOT), hold, n=14)
    s.pouch(-140, BELT - 0.108, 0.060, (0.038, 0.043, 0.023), s.plain(BOOT), silver)


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin, nails=s.patch(24, 24, (2, 212)))
    lin = s.patch(320, 300, IVORY)
    weave(lin, 41, 0.008)
    relief.creased(
        lin, [[(0.1, 0.20), (0.4, 0.28), (0.7, 0.21)], [(0.4, 0.45), (0.7, 0.52), (0.95, 0.44)], [(0.15, 0.60), (0.45, 0.66), (0.7, 0.60)]], 7, 1.0, 0.70
    )
    relief.strapped(lin, [(0.80, 0.97)], NIGHT, 1.4)
    sleeve(
        s.part,
        np.array([0.40, 0.45, 0.50, 0.55, 0.585, 0.590, 0.612, 0.624, 0.627]),
        np.array([0.012, 0.014, 0.013, 0.012, 0.010, 0.013, 0.013, 0.011, 0.001]),
        lin,
        cap=False,
    )
    x = np.linspace(0.150, 0.566, 26)
    long = x[-1] - x[0]
    ripple = lambda a, xx: 0.008 * np.cos(4 * a + 0.6) * smooth(0.36, 0.54, xx)
    push = lambda a, xx: (
        ripple(a, xx)
        - relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.015) for w, deep in gown.SLEEVE], long)
    )
    off = np.interp(x, [0.150, 0.24, 0.36, 0.45, 0.566], [0.009, 0.012, 0.020, 0.042, 0.080])
    fall = lambda xx: 0.165 * smooth(0.33, 0.566, xx) ** 1.3
    p = s.patch(560, 600, BLUE)
    weave(p, 24, 0.010)
    tone(p, [wedge(0.30, 0.10, 0.31, 0.60, 0.05), wedge(0.68, 0.08, 0.70, 0.58, 0.05), [(0.20, 0.54), (0.40, 0.62), (0.58, 0.55), (0.42, 0.70)]], BLUE_SHADE)
    relief.creased(p, [w for w, _ in gown.SLEEVE], 8, 0.9, 0.66)
    p.rect(0, 0.86, 1, 1, NIGHT)
    relief.creased(p, [[(0, 0.855), (0.5, 0.855), (1, 0.855)]], 7, 1.2, 0.62)
    branch(
        p,
        [(0.02, 0.93), (0.27, 0.92), (0.52, 0.94), (0.77, 0.92), (0.98, 0.93)],
        [(k, w, 0.060) for k in (0.06, 0.19, 0.32, 0.45, 0.58, 0.71, 0.84) for w in (1, -1)],
        0.007,
    )
    q = sleeve(s.part, x, off, p, cols=31, push=push, drop=fall(x))
    s.part.tube(q[-1][:-1], 0.0042, s.plain(SILVER, "metal"), "leftLowerArm", sides=5, loop=True, up=(1, 0, 0))
    xi = np.array([0.566, 0.52, 0.46, 0.42])
    sleeve(s.part, xi, [0.080, 0.062, 0.030, 0.002], s.plain(IVORY_DARK), push=ripple, drop=fall(xi) * [1, 0.92, 0.8, 0], cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)


def shoulder_at(a, d, out=0.0):
    """On the shoulders, `d` metres down from the neck at the angle `a`."""
    form = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25],
        [
            [0.080, 0.074, 0.082],
            [0.118, 0.096, 0.104],
            [0.170, 0.124, 0.122],
            [0.206, 0.138, 0.132],
            [0.228, 0.146, 0.140],
            [0.240, 0.150, 0.146],
            [0.246, 0.152, 0.150],
        ],
    )(d)
    x, z = ring(np.asarray(a) * D, form[..., 0] + out, form[..., 1] + out, form[..., 2] + out, 2.25)
    return np.stack([x, 1.421 - d, z - 0.012], -1)


def flower(s):
    """The collar: two rows of petals from the neck over the shoulders."""
    s.under_hair(0.022)
    share = s.cloth_over(90)
    other = share.replace("left", "right")

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        arm = smooth(0.11, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(150, 112, b) * smooth(20, 50, b)
        left = v[:, 0] > 0
        return {share: arm * left, other: arm * ~left, "chest": 1 - arm}

    silver = s.plain(SILVER, "metal")
    rows = (
        (((66, 27, 0.180), (124, 27, 0.185)), 0.006, IVORY, False),
        (((38, 19, 0.135), (94, 33, 0.150), (180, 34, 0.215), (146, 20, 0.160)), 0.017, BLUE, True),
    )
    for places, off, colour, top in rows:
        for mid, half, long in places:
            for m in (1, -1) if mid < 180 else (1,):
                u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 13))
                wide = np.where(t < 0.45, 1.0, np.sqrt(np.clip(1 - ((t - 0.45) / 0.55).clip(0, 1) ** 1.5, 0, 1)))
                q = shoulder_at(m * mid + half * u * wide, long * t**0.9, off + 0.006 * (1 - u**2) * smooth(0, 0.3, t))
                p = s.patch(300, 360, colour)
                weave(p, 51 + mid % 7, 0.010)
                tone(p, [under(0.10, 0.01, 2)], BLUE_SHADE if top else SHADE)
                if top:
                    branch(
                        p,
                        [(0.5, 0.92), (0.48, 0.70), (0.5, 0.40)],
                        [(0.12, 1, 0.24), (0.12, -1, 0.24), (0.48, 1, 0.23), (0.48, -1, 0.23), (0.99, 0, 0.20)],
                        0.026,
                    )
                else:
                    relief.fluted(p, [[(0.5, 0.95), (0.5, 0.10)]], 0.030, 2.0)
                s.part.sheet(
                    q,
                    0.006,
                    p,
                    near,
                    away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0 - 0.02], 1),
                    lining_patch=s.plain(NIGHT if top else IVORY_DARK),
                )
                s.part.tube(np.concatenate([q[1:-1, 0], q[-1, 5:6], q[-2:0:-1, -1]]), 0.0036, silver, near, sides=4)


def collar(s):
    c = s.patch(460, 110, NIGHT)
    weave(c, 31, 0.010)
    branch(c, [(0.04, 0.5), (0.3, 0.42), (0.6, 0.58), (0.96, 0.5)], [(k, w, 0.050) for k in (0.06, 0.22, 0.38, 0.54, 0.70, 0.86) for w in (1, -1)], 0.007)
    q = s.collar(c, lo=1.372, hi=1.446, r0=0.090, r1=0.080, gap=17, thick=0.006, flare=0.006, lining=s.plain(IVORY))
    s.part.tube(
        np.concatenate([q[:0:-1, 0], q[0], q[1:, -1]]),
        0.0036,
        s.plain(SILVER, "metal"),
        lambda v: {"chest": 1 - 0.6 * smooth(1.40, 1.45, v[:, 1]), "neck": 0.6 * smooth(1.40, 1.45, v[:, 1])},
        sides=5,
    )
    u = s.patch(300, 60, COOL)
    s.wrap(1.345, lambda a: 1.414 - 0.046 * np.exp(-((a / 16) ** 2)), 0.007, u, rows=6, cols=49)


def lower(s):
    top = 0.300
    gown.legs(s, TROUSERS, puff=0.003)
    legwear.each(
        s,
        legwear.footwear,
        BOOT,
        top,
        off=0.010,
        sole="#241b1c",
        heel=0.024,
        cap=BOOT_DARK,
        counter=BOOT_DARK,
        laces=SILVER_LOW,
        flare=0.006,
        peak=0.016,
        thread="#a5835c",
    )


STRAP = (BOOT, BOOT_DARK, SILVER, SILVER_LOW)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    gown.hanging(s)
    body(s)
    flower(s)
    girdle(s)


def outfit(s):
    gown.hanging(s)
    lower(s)
    arms(s)
    under_robe(s)
    petals(s)
    body(s)
    flower(s)
    collar(s)
    girdle(s)
    starter.frog(s)
