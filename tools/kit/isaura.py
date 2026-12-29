"""Isaura, quartermaster of the jewelers, who sees a false stone from across the room, and a false customer too: mid thirties, a black bob cut
to a line, violet eyes that do not smile, an amethyst in each ear.

A high-necked coat dress in wine red, closed with a row of buttons and open below the knee over a pleated skirt in rose; cuffs of the
same rose, and a moonstone on a chain. Made on the usual body like all who have one of their own (`bodies.ts`).
"""

import math

import numpy as np

import heroes
import legwear
import planes
import pleats
import relief
from body import CHIN, _leg, angles, hand, leg, leg_point, leg_x, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under, wedge
from herohair import Wig
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, stitches, weave

WINE, WINE_LIGHT, WINE_DARK, WINE_SHADE = "#7c2440", "#99385a", "#521a30", (0.76, 0.70, 0.80)
ROSE, ROSE_DARK, ROSE_SHADE = "#edb9c4", "#bd7f92", (0.84, 0.74, 0.82)
GOLD, MOON, AMETHYST = "#d8b25a", "#a9bfe0", "#9a4fc0"
SHOE, SOLE = "#2a262d", "#17141a"

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.poised, 0.0010, ends=(46, 14), lean=0.10, high=0.0190)
build = heroes.fitted(planes.poised, 0.0)
bare = heroes.bare
WAIST, HEM, LOW = 1.045, 0.390, 0.315  # where the skirt begins, the end of the coat, and of the skirt under it


def surface(a, h):
    return planes.poised().surface(a, h)


# --- the coat -------------------------------------------------------------------------------------------------------------

PULLS = [([(-66, 0.36), (-48, 0.50), (-30, 0.55)], 0.005, 0.013), ([(66, 0.36), (48, 0.50), (30, 0.55)], 0.005, 0.013), ([(-70, 0.70), (-50, 0.80), (-22, 0.82)], 0.005, 0.012), ([(72, 0.72), (52, 0.81), (24, 0.83)], 0.005, 0.012),
         ([(-84, 0.86), (-62, 0.92), (-34, 0.90)], 0.004, 0.010), ([(86, 0.85), (62, 0.92), (36, 0.90)], 0.004, 0.010), ([(118, 0.60), (136, 0.76), (158, 0.80)], 0.005, 0.013), ([(-118, 0.62), (-136, 0.77), (-160, 0.81)], 0.005, 0.013)]
LAP = 7  # how far beside the middle the front closes, in degrees


def off(a, t):
    return 0.0125 + 0.003 * smooth(0.9, 1.0, t)


def bodice(s):
    p = s.patch(1200, 520, WINE)
    weave(p, 3, 0.010)
    u = lambda a: (a + 180) / 360
    tone(p, [wedge(u(w[0][0]), w[0][1], u(w[-1][0]), w[-1][1] + 0.09, 0.022) for w, _, _ in PULLS], WINE_SHADE)
    relief.creased(p, [[(u(c), v) for c, v in w] for w, _, _ in PULLS], 8, 0.5, 0.70)
    # Long seams from the shoulders to the waist, the closing edge with its stitching, and the seam behind.
    relief.creased(p, [[(u(m * 38), 0.02), (u(m * 34), 0.36), (u(m * 27), 0.70), (u(m * 25), 1.0)] for m in (-1, 1)] + [[(u(m * 146), 0.04), (u(m * 154), 0.5), (u(m * 158), 1.0)] for m in (-1, 1)] + [[(0.001, 0.0), (0.001, 1.0)]], 5, 1.0, 0.68)
    relief.creased(p, [[(u(LAP), 0.0), (u(LAP), 0.5), (u(LAP), 1.0)]], 7, 1.3, 0.56)
    stitches(p, [(u(LAP - 2.2), 0.01), (u(LAP - 2.2), 0.5), (u(LAP - 2.2), 0.99)], WINE_LIGHT, 0.0016, 46)
    top = lambda a: 1.412 + 0 * a
    s.wrap(WAIST - 0.012, top, lambda a, t: off(a, t) - relief.creases(a, t, PULLS, 0.36), p, rows=26, cols=81)
    rim = s.plain(WINE_DARK)
    for y in (1.375, 1.318, 1.261, 1.204, 1.147, 1.090):
        at, f = on_torso(0.0, y, 0.0140)
        s.knob(at, f, 0.0080, rim, trunk, 0.5)
        s.knob(at + f[2] * 0.0022, f, 0.0052, s.plain(WINE_LIGHT), trunk, 0.5)


FALLS = ((-156, 0.026, 0.05, 1, 5), (-112, 0.022, 0.0, 1, -4), (-72, 0.018, 0.12, 1, 4), (-34, 0.014, 0.25, 1, 4), (34, 0.014, 0.22, 1, -4), (74, 0.020, 0.08, 1, -4), (116, 0.022, 0.02, 1, 4), (158, 0.026, 0.05, 1, -5))


def skirt_at(a, y, out=0.0, folds=FALLS):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = np.maximum(WAIST - y, 0)
    half = curve([0, 0.08, 0.16, 0.7], [0.136, 0.158, 0.170, 0.172])(d) + 0.012 + 0.115 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.090, 0.102, 0.114, 0.120])(d) + 0.012 + 0.150 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.086, 0.110, 0.124, 0.126])(d) + 0.012 + 0.180 * d
    lift = out - (pleats.dips(a, d / (WAIST - HEM), folds) if folds else 0)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def skirt(s):
    """The coat below the waist: closed as far as the knee, from there its two edges fall apart."""
    lo, hi = LAP, 360 + LAP
    a, t = np.linspace(lo, hi, 93), np.linspace(0, 1, 23)
    aa, tt = np.meshgrid(a, t)
    y = WAIST - (WAIST - HEM) * tt * pleats.hem(aa, 1.4, 0.010, FALLS)
    part = 11 * smooth(0.42, 1.0, tt) ** 1.2
    k = np.clip(1 - (aa - lo) / 50, 0, 1), np.clip(1 - (hi - aa) / 50, 0, 1)
    q = skirt_at(aa + part * k[0] - part * k[1], y, 0.0 - 0.004 * k[1])
    p = s.patch(1500, 620, WINE)
    weave(p, 5, 0.010)
    u = lambda c: ((c - lo) % 360) / 360
    ways = [[(u(f[0] + f[4] * v), v) for v in np.linspace(max(f[2], 0.02), 0.98, 8)] for f in FALLS]
    tone(p, [[(x, v) for x, v in w] + [(x + 0.030 * (v - w[0][1] + 0.02) ** 0.8, v) for x, v in w[::-1]] for w in ways], WINE_SHADE)
    relief.creased(p, ways, 10, 0.8, 0.66)
    relief.creased(p, [[(u(c), 0.0), (u(c + g), 0.5), (u(c + 1.5 * g), 1.0)] for c, g in ((25, 3), (-25, -3), (157, 3), (-157, -3))], 5, 0.9, 0.70)
    stitches(p, [(0.008, 0.02), (0.008, 0.955), (0.5, 0.965), (0.992, 0.955), (0.992, 0.02)], WINE_LIGHT, 0.0017, 170)
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(WINE_DARK), ink=0.6)
    # A narrow belt of the same cloth covers the seam.
    b = s.patch(900, 40, WINE_DARK)
    weave(b, 8, 0.012)
    s.belt(WAIST - 0.004, 0.0150, 0.0030, 0.0165, b, whole=True)


def petticoat(s):
    """Rose, in even pleats that open towards the hem: seen between the edges of the coat and below them."""
    n = 40
    a, t = np.linspace(-180, 180, n * 3 + 1), np.linspace(0, 1, 9)
    aa, tt = np.meshgrid(a, t)
    y = 0.700 + (LOW - 0.700) * tt
    fold = 0.0060 * np.cos(aa * D * n) * smooth(0.15, 0.9, tt)
    q = skirt_at(aa, y, -0.014 + fold - 0.004 * tt)  # it goes in where the coat does, or it came through the folds
    q[:, -1] = q[:, 0]
    p = s.patch(1500, 260, ROSE)
    weave(p, 15, 0.008)
    p.shade(lambda u, v: 1 - 0.20 * smooth(0.10, -0.9, np.cos((u - 0.5) * TAU * n)) * smooth(0.0, 0.5, v))
    tone(p, [under(0.80, 0.006, 5)], ROSE_SHADE)
    stitches(p, [(0, 0.955), (0.5, 0.955), (1, 0.955)], ROSE_DARK, 0.0020, 160)
    s.part.sheet(q, 0.003, p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(ROSE_DARK), closed=True, ink=0.5)


def collar(s):
    """Standing, with rounded corners that part under the chin."""
    c = s.patch(700, 120, WINE)
    weave(c, 31, 0.010)
    stitches(c, [(0.015, 0.96), (0.015, 0.22), (0.05, 0.10), (0.5, 0.09), (0.95, 0.10), (0.985, 0.22), (0.985, 0.96)], WINE_LIGHT, 0.0030, 90)
    a, t = np.linspace(9, 351, 47), np.array([0, 0.03, 0.12, 0.4, 0.7, 1.0])
    aa, tt = np.meshgrid(a, t)
    side = np.minimum(aa, 360 - aa)
    top = 1.448 - 0.016 * np.clip(1 - (side - 9) / 9, 0, 1) ** 2.2 - 0.006 * smooth(60, 20, side)
    y = top + (1.392 - top) * tt
    r = 0.0560 + 0.0100 * tt + 0.004 * np.clip(1 - (side - 9) / 14, 0, 1) * (1 - tt)
    x, z = ring(aa * D, r, r * 0.94, r * 1.08, 2)
    near = lambda v: {"chest": 1 - 0.6 * smooth(1.40, 1.45, v[:, 1]), "neck": 0.6 * smooth(1.40, 1.45, v[:, 1])}
    s.part.sheet(np.stack([x, y, z - 0.014 - 0.02 * (y - 1.4)], -1), 0.0045, c, near, away=np.stack([t * 0, y.mean(1), t * 0 - 0.014], 1), lining_patch=s.plain(WINE_DARK))


WAY = [([(0.28, 0.08), (0.33, 0.24), (0.30, 0.40)], 0.006), ([(0.70, 0.07), (0.65, 0.22), (0.70, 0.36)], 0.006), ([(0.22, 0.42), (0.40, 0.48), (0.58, 0.43)], 0.008), ([(0.46, 0.56), (0.64, 0.52), (0.82, 0.57)], 0.008), ([(0.26, 0.66), (0.42, 0.62), (0.60, 0.68)], 0.006), ([(0.16, 0.92), (0.20, 0.80), (0.14, 0.70)], 0.005), ([(0.62, 0.95), (0.60, 0.84), (0.66, 0.74)], 0.005)]


def arms(s):
    m = s.part.mark()
    skin = s.patch(160, 160, (2, 200)).shade(lambda u, v: 1.02 - 0.08 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.565, 0.626, 5), 0.0, skin, cap=False)
    s.part.mirror(m)
    x = np.linspace(0.143, 0.588, 32)
    long = x[-1] - x[0]
    push = lambda a, xx: -relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.013) for w, deep in WAY], long)
    o = np.interp(x, [0.143, 0.19, 0.30, 0.42, 0.52, 0.588], [0.010, 0.0130, 0.0115, 0.0150, 0.0130, 0.0120])
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(420, 560, WINE)
        weave(p, 24 + right, 0.010)
        tone(p, [wedge(0.29, 0.10, 0.30, 0.46, 0.05), wedge(0.68, 0.08, 0.70, 0.42, 0.05), [(0.22, 0.44), (0.40, 0.50), (0.58, 0.45), (0.42, 0.56)], [(0.46, 0.58), (0.64, 0.54), (0.82, 0.59), (0.64, 0.64)]], WINE_SHADE)
        relief.creased(p, [w for w, _ in WAY], 7, 0.8, 0.70)
        sleeve(s.part, x, o, p, push=push, cols=29, run=0.06)
        c = s.patch(320, 130, ROSE)
        weave(c, 40 + right, 0.008)
        tone(c, [[(0, 0.78), (1, 0.72), (1, 1), (0, 1)]], ROSE_SHADE)
        stitches(c, [(0, 0.14), (0.5, 0.14), (1, 0.14)], ROSE_DARK, 0.0040, 40)
        # The slit of the cuff, where the link goes through.
        relief.creased(c, [[(0.60, 0.0), (0.60, 0.5), (0.60, 1.0)]], 7, 1.4, 0.55)
        sleeve(s.part, [0.545, 0.544, 0.550, 0.575, 0.600, 0.606, 0.604], [0.010, 0.0190, 0.0215, 0.0205, 0.0205, 0.0170, 0.0020], c, cap=False, cols=27)
        legwear.only(s, m, right)
    # Between thumb and forefinger of the right hand, the stone she is looking at.
    m = s.part.mark()
    from body import WRIST

    cut = s.patch(120, 120, AMETHYST)
    cut.shade(lambda u, v: 0.70 + 0.45 * (np.sin(u * TAU * 4) > 0.2) + 0.5 * (v < 0.3))
    at = np.array([WRIST[0] + 0.0980, WRIST[1] - 0.0440, WRIST[2] + 0.0360])
    ring8 = np.linspace(0, TAU, 9)
    rows = [at + np.stack([0 * ring8 + h, np.cos(ring8) * r, np.sin(ring8) * r], 1) for h, r in ((-0.0130, 0.0002), (-0.0010, 0.0112), (0.0030, 0.0112), (0.0085, 0.0070), (0.0086, 0.0002))]
    s.part.grid(np.array(rows), cut, "leftHand", away=at)
    legwear.only(s, m, True)
    # A small gold beetle for a link.
    m = s.part.mark()
    from body import SHOULDER, arm_radius, arm_z

    b, r = 0.10 * TAU, float(arm_radius(np.array(0.575))) + 0.0225
    out = np.array([0, math.cos(b), math.sin(b)])
    c = np.array([0.575, SHOULDER[1], float(arm_z(np.array(0.575)))]) + out * r
    ax = np.stack([np.cross(out, [1.0, 0, 0]), [1.0, 0, 0], out])
    gold = s.plain(GOLD, "metal")
    s.part.blob(c, (0.0050, 0.0072, 0.0036), gold, "leftLowerArm", axes=ax, n=6)
    s.part.blob(c + ax[1] * 0.0080, (0.0030, 0.0030, 0.0028), gold, "leftLowerArm", axes=ax, n=5)
    s.part.mirror(m)


def amulet(s):
    """A moonstone in a broad rim of gold, on a chain that lies over the collar's foot."""
    gold = s.plain(GOLD, "metal")
    at, f = on_torso(0, 1.310, 0.0200)
    side, up, out = f
    out = unit(out * [1, 0.5, 1])
    up = np.cross(out, side)
    ax = np.stack([side, up, out])
    c = at + out * 0.004
    b = np.linspace(0, TAU, 25)[:-1]
    s.part.blob(c - out * 0.002, (0.0225, 0.0205, 0.0060), gold, "chest", axes=ax, n=8)
    s.part.tube([c + side * math.sin(k) * 0.0215 + up * math.cos(k) * 0.0195 + out * 0.0022 for k in b], 0.0034, gold, "chest", sides=6, up=out, loop=True)
    stone = s.patch(120, 120, MOON)
    stone.shade(lambda u, v: 0.80 + 0.34 * v + 0.40 * np.exp(-(((u - 0.44) / 0.06) ** 2) - ((v - 0.34) / 0.10) ** 2))
    s.part.blob(c + out * 0.0025, (0.0172, 0.0154, 0.0085), stone, "chest", axes=ax, n=10)
    # The chain: links seen flat and on edge by turns.
    way = [(-5, 1.330), (-16, 1.352), (-34, 1.386), (-58, 1.405), (-90, 1.412), (-130, 1.414), (-180, 1.416), (-230, 1.414), (-270, 1.412), (-302, 1.405), (-326, 1.386), (-344, 1.352), (-355, 1.330)]
    fine = spline(np.array(way, float) * [1 / 60, 8], 400) / [1 / 60, 8]
    p = torso(fine[:, 0] * D, fine[:, 1], 0.0185 + 0.0065 * smooth(115, 70, np.abs(fine[:, 0] + 180)))
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    n = int(long[-1] / 0.0024)
    p = np.stack([np.interp(np.linspace(0, long[-1], n), long, p[:, j]) for j in range(3)], 1)
    near = lambda v: {"chest": 1 - 0.4 * smooth(1.395, 1.430, v[:, 1]), "neck": 0.4 * smooth(1.395, 1.430, v[:, 1])}
    s.part.tube(p, 0.0026 + 0.0013 * np.sign(np.sin(np.arange(n) * math.pi / 2 + 0.4)), gold, near, sides=5, up=unit(p * [1, 0, 1] + [0, 1e-4, 0]))


# --- legs and shoes ---------------------------------------------------------------------------------------------------------


def lower(s):
    y = np.linspace(0.72, 0.135, 22)
    aa, yy = np.meshgrid(angles(23), y)
    q = leg_point(aa, yy, 0.0022)
    q[:, -1] = q[:, 0]
    p = s.patch(240, 420, (2, 200)).shade(lambda u, v: 1.0 - 0.10 * smooth(0.85, 1.0, v))
    m = s.part.mark()
    s.part.grid(q, p, leg, away=np.stack([leg_x(y), y, _leg(y)[:, 3]], 1))
    heel = 0.046
    # The foot itself, and over it the shoe, cut low over the toes.
    a = angles(31)
    y = np.linspace(0.150, 0.020, 13)
    aa, yy = np.meshgrid(a, y)
    g = legwear.on_foot(aa, yy, -0.0010, heel)
    g[:, -1] = g[:, 0]
    s.part.grid(g, p, leg, (0, 0.6, 1, 1), away=np.stack([leg_x(y), y, np.where(y < 0.1, 0.03, 0.0)], 1))
    top = 0.040 + 0.034 * np.exp(-(((180 - np.abs(np.degrees(a))) / 62) ** 2)) + 0.004 * np.exp(-((np.degrees(a) / 20) ** 2))
    t = np.linspace(0, 1, 9)
    yy = top + (0.006 - top) * t[:, None]
    g = legwear.on_foot(np.broadcast_to(a, yy.shape), yy, 0.0050, heel)
    g[:, -1] = g[:, 0]
    k = s.patch(300, 160, SHOE)
    k.shade(lambda u, v: 1.0 + 0.9 * np.exp(-(((u - 0.44) / 0.05) ** 2) - (((v - 0.35) / 0.16) ** 2)))
    s.part.sheet(g, 0.0032, k, leg, away=np.stack([leg_x(yy[:, 0]), yy[:, 0], t * 0 + 0.03], 1), lining_patch=s.plain(SOLE), closed=True)
    legwear._soled(s, SOLE, 0.0035, heel)
    s.part.mirror(m)


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:isaura")
    s.low = s.drops(WAIST, 0.090, (0.505, 0.15), (0.625, -0.22), LOW, 83, shins=(69, 95), soft=0.11, sides=(40, 108), belt=0.15, falls=(38, 62, 0.085))
    lower(s)
    petticoat(s)
    skirt(s)
    bodice(s)
    arms(s)
    collar(s)
    amulet(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    h = Wig("isaura", 71, [32, 30, 27.5, 26, 24, 16, 6.0, 5.0], base=196, ground=150, head=planes.poised())
    # One heavy fall, cut to a line at the chin; on her left it lies behind the ear, on her right before it.
    h.fall((98, 116, 134, 152, 170, 188, 206, 224, 242, 260, 279), (3.2, 3.0, 3.0, 3.1, 3.2, 3.1, 3.0, 3.0, 2.9, 2.6), off=((-1, 2.6), (3, 3.9), (10, 4.2), (20, 3.5), (33, 2.8), (42, 2.6)), swell=0.45, flat=1.2, front=34.0, points=0.25)
    # Over it a few broad strands from the crown, each a little lighter or darker and with an end of its own, or it closes like a helmet.
    for a, end, w, light, tone_, turn in ((-172, 3.0, 3.0, 1, 200, 2), (-140, 2.8, 3.4, 0, 190, -3), (150, 2.9, 3.2, 1, 199, 3), (174, 2.6, 2.6, 0, 191, -2), (-116, 2.6, 3.0, 1, 200, 3), (128, 2.8, 2.8, 0, 191, -2)):
        h.base = tone_
        h.put([(a * 0.97, 41, 1.8), (a, 34, 3.6), (a + turn * 0.5, 23, 4.3), (a + turn, 11, 4.9), (a, end, 4.0)], w, 2, (0.42, 0.045) if light else None, 0.8, belly=0.70, tip=4.5, rows=18)
    h.base = 196
    # Beside the face, longer than behind, its ends turned in a little.
    h.put([(-54, 41, 1.8), (-66, 34, 4.4), (-74, 24, 5.6), (-77, 13, 5.6), (-74, 6.0, 5.0), (-68, 1.4, 3.8)], 2.8, 2, (0.40, 0.045), 0.8, belly=0.72, tip=4.5, rows=20)
    h.put([(-48, 40, 1.8), (-58, 33, 4.4), (-64, 24, 5.0), (-68, 14, 4.8), (-63, 3.0, 3.8)], 1.7, 1, None, 0.5, belly=0.66, tip=3.5)
    h.put([(-86, 41, 1.8), (-92, 33, 4.6), (-96, 22, 5.4), (-98, 12, 5.8), (-95, 5.0, 5.2), (-91, 1.8, 4.2)], 3.1, 2, None, 0.8, belly=0.72, tip=4.5, rows=20)
    # Her left: combed back over the ear, down behind it, and forward again under it.
    for path, w, lines, light in (
        ([(50, 40, 1.8), (64, 35.4, 4.2), (84, 31.6, 4.8), (102, 24.0, 5.8), (107, 13, 5.8), (103, 5.0, 5.2), (97, 1.8, 4.2)], 3.0, 2, (0.34, 0.045)),
        ([(74, 41, 1.8), (90, 36, 4.0), (108, 27, 5.6), (116, 15, 5.6), (113, 6, 5.2), (109, 2.4, 4.2)], 3.1, 1, None),
        ([(52, 31.5, 1.2), (66, 29.0, 2.8), (84, 26.0, 4.2), (98, 20.4, 5.4), (103, 13.0, 5.6)], 2.0, 1, None),
        ([(52, 28.0, 1.0), (62, 25.4, 2.2), (76, 23.2, 2.8), (88, 20.6, 3.6)], 1.3, 1, None),
    ):
        h.put(path, w, lines, light, 0.6, whorl=path[0][1] > 38, root=0.6, belly=0.66, tip=3.6 if path[0][1] > 38 else 1.7, rows=20)
    h.cap()
    # The fringe: straight, a little over the brows, open in one place over her right one.
    for path, w, lines, light in (
        ([(6, 41, 1.8), (11.0, 37.2, 4.4), (15.2, 31.6, 4.8), (17.2, 25.0, 4.2), (17.4, 19.4, 3.6)], 2.8, 2, (0.42, 0.05)),
        ([(4, 41, 1.8), (8.4, 37.0, 4.6), (12.0, 31.6, 4.8), (13.6, 26.0, 4.2), (13.9, 20.8, 3.4)], 2.9, 2, None),
        ([(2, 41, 1.8), (5.0, 37.0, 4.7), (7.6, 31.8, 4.8), (8.8, 26.4, 4.1), (9.3, 21.2, 3.3)], 2.9, 2, (0.46, 0.05)),
        ([(1, 41, 1.8), (1.6, 37.2, 4.8), (2.6, 32.0, 4.9), (3.6, 26.8, 4.2), (4.6, 21.4, 3.3)], 2.9, 2, None),
        ([(0, 41, 1.8), (-1.2, 37.4, 4.8), (-1.6, 32.0, 5.0), (-1.4, 27.2, 4.2), (-0.4, 21.6, 3.3)], 2.6, 1, (0.44, 0.05)),
        ([(-6, 41, 1.8), (-10.4, 37.2, 4.4), (-14.6, 31.6, 4.8), (-16.8, 25.0, 4.3), (-17.4, 19.2, 3.6)], 2.8, 2, (0.42, 0.05)),
        ([(-4, 41, 1.8), (-7.8, 37.0, 4.6), (-11.0, 31.8, 4.9), (-12.6, 26.2, 4.3), (-13.6, 20.8, 3.4)], 2.8, 1, None),
        ([(-2, 41, 1.8), (-4.4, 37.2, 4.7), (-6.8, 32.0, 4.8), (-8.2, 27.0, 4.2), (-9.2, 21.3, 3.3)], 2.5, 2, (0.47, 0.05)),
    ):
        h.put(path, w, lines, light, 0.7, front=True, tip=4.0, belly=0.72)
    studs(h)
    return h


def studs(h):
    """An amethyst set in gold; the other one hangs under her hair and is left out."""
    gold, stone = h.part.atlas.patch(40, 40).fill(GOLD), h.part.atlas.patch(60, 60).fill(AMETHYST)
    stone.shade(lambda u, v: 0.72 + 0.5 * v + 0.8 * np.exp(-(((u - 0.45) / 0.08) ** 2) - ((v - 0.32) / 0.12) ** 2))
    for m in (1,):
        out = unit(np.array([m * 0.86, 0, 0.5]))
        side = np.cross([0, 1.0, 0], out)
        c = np.array([m * (EAR[0] + 0.0070), EAR[1] - 0.0355, EAR[2] + 0.0100])
        ax = np.stack([side, [0, 1.0, 0], out])
        h.part.blob(c, (0.0056, 0.0078, 0.0032), gold, "head", axes=ax, n=6)
        h.part.blob(c + out * 0.0022, (0.0042, 0.0063, 0.0042), stone, "head", axes=ax, square=(0.8, 0.8), n=6)
