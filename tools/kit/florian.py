"""Florian, quartermaster of the alchemists, who has not slept since the last experiment: late twenties, ash-grey hair with tips the last one
turned green, amber eyes with shadows under them.

A long coat in violet, buttoned to the waist and open below, green at the cuffs; a green scarf wound twice, his goggles below it, dark
gloves, and something red in his pocket. Made on the usual body like all who have one of their own (`bodies.ts`).
"""

import math

import numpy as np
from PIL import Image

import heroes
import legwear
import planes
import pleats
import relief
import scarves
from body import CHIN, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under, wedge
from herohair import SHORT, Wig
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHERS, gloves, stitches, weave
from planes import U

COAT, COAT_LIGHT, COAT_DARK, COAT_SHADE = "#69526f", "#846a8b", "#46354c", (0.74, 0.72, 0.80)
MOSS, MOSS_DARK, MOSS_SHADE = "#6d8a4e", "#48603a", (0.74, 0.78, 0.74)
CUFF, CUFF_DARK = "#5c6a4c", "#414c37"
GLOVE, TROUSERS, BOOT, BOOT_DARK, SOLE = "#38333a", "#4c433c", "#50433a", "#3b312b", "#211b18"
RIM, STRAP, GLASS, HORN, RED = "#8a5a36", "#7a4a2f", "#3c4148", "#8f5a3c", "#b02a30"
ASH, GREEN = "#aaa39a", (74, 150, 62)
LEATHERS.update((GLOVE, BOOT, BOOT_DARK, RIM, STRAP))

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0885, -0.0100])
JAW = planes.under_chin(planes.sleepless, 0.0010, ends=(46, 14), lean=0.10, high=0.0190)
build = heroes.fitted(planes.sleepless, 0.55)
bare = heroes.bare
WAIST, HEM = 1.045, 0.500
LAP = 8  # how far beside the middle the front closes, in degrees


def surface(a, h):
    return planes.sleepless().surface(a, h)


# --- the coat -------------------------------------------------------------------------------------------------------------

PULLS = [([(-70, 0.34), (-50, 0.48), (-28, 0.52)], 0.006, 0.014), ([(70, 0.34), (50, 0.47), (30, 0.52)], 0.006, 0.014), ([(-74, 0.70), (-50, 0.80), (-20, 0.83)], 0.006, 0.013), ([(76, 0.74), (52, 0.84), (24, 0.86)], 0.006, 0.013),
         ([(118, 0.58), (138, 0.74), (160, 0.79)], 0.006, 0.014), ([(-118, 0.60), (-138, 0.76), (-162, 0.80)], 0.006, 0.014), ([(-40, 0.92), (-22, 0.86), (-4, 0.88)], 0.005, 0.011)]
FALLS = ((-152, 0.024, 0.06, 1, 5), (-108, 0.020, 0.02, 1, -4), (-66, 0.014, 0.20, 1, 4), (62, 0.015, 0.16, 1, -4), (110, 0.021, 0.03, 1, 4), (154, 0.024, 0.06, 1, -5))


def bodice(s):
    p = s.patch(1200, 520, COAT)
    weave(p, 3, 0.016)
    u = lambda a: (a + 180) / 360
    tone(p, [wedge(u(w[0][0]), w[0][1], u(w[-1][0]), w[-1][1] + 0.10, 0.026) for w, _, _ in PULLS], COAT_SHADE)
    relief.creased(p, [[(u(c), v) for c, v in w] for w, _, _ in PULLS], 9, 0.6, 0.68)
    relief.creased(p, [[(u(m * 140), 0.04), (u(m * 152), 0.5), (u(m * 156), 1.0)] for m in (-1, 1)] + [[(0.001, 0.0), (0.001, 1.0)]], 5, 1.0, 0.68)
    relief.creased(p, [[(u(LAP), 0.0), (u(LAP), 0.5), (u(LAP), 1.0)]], 8, 1.4, 0.54)
    stitches(p, [(u(LAP - 2.4), 0.01), (u(LAP - 2.4), 0.5), (u(LAP - 2.4), 0.99)], COAT_LIGHT, 0.0016, 46)
    s.wrap(WAIST - 0.012, 1.412, lambda a, t: 0.0165 + 0.004 * smooth(0.85, 1.0, t) - relief.creases(a, t, PULLS, 0.36), p, rows=26, cols=81)
    for y in (1.235, 1.150, 1.065):
        button(s, *on_torso(0.5 * D, y, 0.0185))


def button(s, at, f, near=trunk):
    s.knob(at, f, 0.0098, s.plain("#6d4029"), near, 0.45)
    s.knob(at + f[2] * 0.0020, f, 0.0068, s.plain(HORN), near, 0.45)


def skirt_at(a, y, out=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = np.maximum(WAIST - y, 0)
    half = curve([0, 0.08, 0.16, 0.7], [0.138, 0.162, 0.174, 0.176])(d) + 0.0165 + 0.095 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.092, 0.110, 0.124, 0.130])(d) + 0.0165 + 0.110 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.088, 0.114, 0.128, 0.130])(d) + 0.0165 + 0.150 * d
    lift = out - pleats.dips(a, d / (WAIST - HEM), FALLS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def skirt(s):
    lo, hi = LAP, 360 + LAP
    a, t = np.linspace(lo, hi, 93), np.linspace(0, 1, 21)
    aa, tt = np.meshgrid(a, t)
    y = WAIST + 0.002 - (WAIST + 0.002 - HEM) * tt * pleats.hem(aa, 2.1, 0.012, FALLS)
    part = 15 * smooth(0.26, 1.0, tt) ** 1.1
    k = np.clip(1 - (aa - lo) / 55, 0, 1), np.clip(1 - (hi - aa) / 55, 0, 1)
    q = skirt_at(aa + part * k[0] - part * k[1], y, -0.004 * k[1])
    p = s.patch(1500, 560, COAT)
    weave(p, 5, 0.016)
    u = lambda c: ((c - lo) % 360) / 360
    ways = [[(u(f[0] + f[4] * v), v) for v in np.linspace(max(f[2], 0.02), 0.98, 8)] for f in FALLS]
    tone(p, [[(x, v) for x, v in w] + [(x + 0.032 * (v - w[0][1] + 0.02) ** 0.8, v) for x, v in w[::-1]] for w in ways], COAT_SHADE)
    relief.creased(p, ways, 10, 0.8, 0.66)
    relief.creased(p, [[(0.001, 0.0), (0.5, 0.0), (0.999, 0.0)]], 8, 1.0, 0.62)
    stitches(p, [(0.008, 0.02), (0.008, 0.95), (0.5, 0.962), (0.992, 0.95), (0.992, 0.02)], COAT_LIGHT, 0.0017, 170)
    # What he works with has left its marks along the hem.
    for c, v, r in ((-24, 0.86, 0.007), (-29, 0.91, 0.004), (40, 0.80, 0.005), (47, 0.88, 0.008)):
        b = np.linspace(0, TAU, 9)[:-1]
        tone(p, [[(u(c) + r * math.cos(x) * (1 + 0.3 * math.sin(3 * x)), v + 2.6 * r * math.sin(x)) for x in b]], (0.62, 0.70, 0.52))
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(COAT_DARK), ink=0.6)
    out = lambda at: np.stack([np.cross([0, 1.0, 0], unit(at * [1, 0, 1])), [0, 1.0, 0], unit(at * [1, 0, 1])])
    at = skirt_at(0.5, 0.965, 0.004)
    button(s, at, out(at), s.low)
    # Welted pockets; out of the right one looks the neck of a red bottle.
    for m in (-1, 1):
        welt = s.patch(200, 60, COAT)
        weave(welt, 9 + m, 0.016)
        stitches(welt, [(0.04, 0.80), (0.5, 0.80), (0.96, 0.80)], COAT_LIGHT, 0.007, 20)
        b, v = np.meshgrid(m * np.linspace(20, 47, 9), np.linspace(0, 1, 4))
        s.part.sheet(skirt_at(b, 0.935 - 0.026 * v + m * (b - 33 * m) * 0.00025, 0.006 + 0.003 * (1 - v)), 0.0045, welt, s.low, away=(0, 0.92, 0), lining_patch=s.plain(COAT_DARK))
    red = s.patch(80, 160, RED)
    red.shade(lambda u, v: 0.85 + 0.9 * np.exp(-(((u - 0.45) / 0.05) ** 2)))
    foot = skirt_at(-28, 0.905, 0.004)
    line = foot + np.array([0.0, 1.0, 0.0]) * np.array([0, 0.018, 0.026, 0.034, 0.050, 0.052, 0.062, 0.064])[:, None]
    s.part.tube(line, [0.0165, 0.0165, 0.0140, 0.0085, 0.0080, 0.0108, 0.0108, 0.0040], red, s.low, sides=10)


WAY = [([(0.28, 0.08), (0.33, 0.24), (0.30, 0.40)], 0.007), ([(0.70, 0.07), (0.65, 0.22), (0.70, 0.36)], 0.007), ([(0.22, 0.42), (0.40, 0.48), (0.58, 0.43)], 0.009), ([(0.46, 0.56), (0.64, 0.52), (0.82, 0.57)], 0.009), ([(0.26, 0.66), (0.42, 0.62), (0.60, 0.68)], 0.007), ([(0.16, 0.92), (0.20, 0.80), (0.14, 0.70)], 0.006), ([(0.62, 0.95), (0.60, 0.84), (0.66, 0.74)], 0.006)]


def arms(s):
    gloves(s, GLOVE)
    x = np.linspace(0.143, 0.590, 32)
    long = x[-1] - x[0]
    push = lambda a, xx: -relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.013) for w, deep in WAY], long)
    o = np.interp(x, [0.143, 0.19, 0.30, 0.42, 0.52, 0.590], [0.012, 0.0160, 0.0145, 0.0190, 0.0175, 0.0165])
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(420, 560, COAT)
        weave(p, 24 + right, 0.016)
        tone(p, [wedge(0.29, 0.10, 0.30, 0.46, 0.05), wedge(0.68, 0.08, 0.70, 0.42, 0.05), [(0.22, 0.44), (0.40, 0.50), (0.58, 0.45), (0.42, 0.56)], [(0.46, 0.58), (0.64, 0.54), (0.82, 0.59), (0.64, 0.64)]], COAT_SHADE)
        relief.creased(p, [w for w, _ in WAY], 7, 0.8, 0.70)
        sleeve(s.part, x, o, p, push=push, cols=29, run=0.06)
        c = s.patch(320, 150, CUFF)
        weave(c, 40 + right, 0.020)
        tone(c, [[(0, 0.80), (1, 0.74), (1, 1), (0, 1)]], (0.78, 0.80, 0.78))
        stitches(c, [(0, 0.13), (0.5, 0.13), (1, 0.13)], MOSS, 0.0040, 40)
        relief.creased(c, [[(0.60, 0.0), (0.60, 0.5), (0.60, 1.0)]], 7, 1.4, 0.55)
        sleeve(s.part, [0.533, 0.532, 0.538, 0.565, 0.596, 0.603, 0.601], [0.012, 0.0235, 0.0260, 0.0250, 0.0245, 0.0210, 0.0020], c, cap=False, cols=27)
        legwear.only(s, m, right)


def scarf(s):
    scarves.cowl(s, [(0.060, 0.056, 0.064, 1.402, 1.384, 1.404), (0.066, 0.062, 0.072, 1.434, 1.408, 1.442), (0.076, 0.075, 0.084, 1.446, 1.417, 1.456), (0.090, 0.094, 0.098, 1.441, 1.408, 1.447), (0.099, 0.108, 0.106, 1.425, 1.388, 1.427), (0.094, 0.106, 0.102, 1.411, 1.372, 1.411),
                     (0.106, 0.116, 0.112, 1.413, 1.367, 1.411), (0.126, 0.130, 0.124, 1.406, 1.349, 1.398), (0.133, 0.133, 0.127, 1.392, 1.326, 1.378), (0.126, 0.120, 0.118, 1.377, 1.309, 1.364)], MOSS, MOSS_SHADE, MOSS_DARK, 7)


def goggles(s):
    """Round, in leather rims, pulled down on their strap, which goes up under the scarf."""
    rim, strap, glass = s.patch(200, 40, RIM), s.plain(STRAP), s.patch(120, 120, GLASS)
    weave(rim, 3, 0.05)
    stitches(rim, [(0, 0.5), (0.5, 0.5), (1, 0.5)], "#c08a5a", 0.03, 24)
    glass.shade(lambda u, v: 0.85 + 0.35 * v + 1.1 * (np.abs((u - 0.42) * 1.0 + (v - 0.5) * 0.35) < 0.035))
    b = np.linspace(0, TAU, 25)[:-1]
    inner = []
    for m in (-1, 1):
        at, f = on_torso(11.5 * m * D, 1.284, 0.0350)
        side, up, out = f
        out = unit(out * [1, 0.4, 1])
        up = unit(np.cross(out, side))
        side = np.cross(up, out)
        ax = np.stack([side, up, out])
        circle = lambda r, o: [at + side * math.cos(k) * r + up * math.sin(k) * r + out * o for k in b]
        s.part.tube(circle(0.0310, 0.000), 0.0078, rim, "chest", sides=8, up=out, loop=True)
        s.part.tube(circle(0.0292, 0.0070), 0.0030, s.plain("#c9a25c", "metal"), "chest", sides=6, up=out, loop=True)
        s.part.blob(at + out * 0.002, (0.0285, 0.0285, 0.0070), glass, "chest", axes=ax, n=9)
        inner.append(at - side * m * 0.0355 + out * 0.002)
        a0 = np.array([(19, 1.302), (22, 1.326), (26, 1.352), (31, 1.380)])
        q = [on_torso(c * m * D, y, 0.0235 if i else 0.0310) for i, (c, y) in enumerate(a0)]
        s.band(spline(np.array([w[0] for w in q]), 9), spline(np.array([w[1][2] for w in q]), 9), 0.0135, 0.0032, strap, trunk, whole=True)
    s.part.tube(spline(np.array([inner[0], (inner[0] + inner[1]) / 2 + [0, 0.004, 0.006], inner[1]]), 7), 0.0042, strap, "chest", sides=7)


def lower(s):
    legwear.slim(s, TROUSERS, 0.300, thread="#6b5f54")
    legwear.each(s, legwear.footwear, BOOT, 0.300, off=0.011, sole=SOLE, heel=0.024, counter=BOOT_DARK, thread="#80695a", slouch=((-80, 0.165, 70, 0.140, 0.012, 0.7), (100, 0.190, 250, 0.160, 0.012, 0.7), (-60, 0.225, 60, 0.205, 0.010, 0.7)))


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:florian")
    s.low = s.drops(WAIST, 0.085, (0.66, 0.16), (0.80, -0.17), HEM, 82, sides=(40, 108))
    lower(s)
    skirt(s)
    bodice(s)
    arms(s)
    goggles(s)
    scarf(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    h = Wig("florian", 91, SHORT, base=196, ground=166, head=planes.sleepless())
    h.hue = ASH
    h.nape()

    def put(path, w, lines=2, light=None, green=0.0, **o):
        """`green`: from how far down the lock on; 0: not at all."""
        h.put(path, w, lines, light, 0.7, **o)
        if green:
            dipped(h.part.chunks[-1][2][0], green)

    # Behind and beside, every end its own way, those at the sides standing off.
    for a, end, off, w, light, green in ((-168, 9.5, 5.4, 4.0, 0, 0), (166, 10.5, 5.6, 4.0, 1, 0), (-142, 12, 7.4, 3.6, 1, 0.66), (140, 11, 7.6, 3.6, 0, 0), (-118, 17.0, 9.6, 3.4, 0, 0.62), (118, 16.5, 9.8, 3.4, 1, 0.68), (-97, 22.5, 10.4, 3.2, 1, 0.60), (98, 22.0, 10.2, 3.2, 0, 0.70), (-76, 14.5, 5.2, 2.8, 0, 0.50), (76, 15.0, 5.0, 2.6, 0, 0)):
        put([(a * 0.92, 41, 2.2), (a * 0.98, 36, 4.8), (a * 1.02, (35 + end) / 2 - 1, 5.8), (a * 0.96, end - 0.5, off * 0.9), (a * 0.94, end - 1.4, off)], w, 2, (0.40, 0.05) if light else None, green, belly=0.5, tip=1.25)
    for a, end, off, green in ((-128, 24, 10.0, 0.55), (130, 25, 9.8, 0), (-152, 17, 8.4, 0), (154, 18, 8.8, 0.6), (108, 28, 9.8, 0), (-108, 29, 9.6, 0)):
        put([(a * 0.94, 40, 2.6), (a, 35, 5.6), (a * 1.01, (34 + end) / 2, 6.8), (a * 0.96, end - 0.6, off)], 2.6, 1, None, green, belly=0.45, tip=1.2)
    for path, w, lines, light, green in [
        ([(12, 41, 2.2), (15.5, 36.6, 4.8), (17.8, 30, 4.6), (18.2, 23.5, 4.0), (17.0, 16.4, 3.8)], 2.8, 1, None, 0),
        ([(-12, 41, 2.2), (-15.5, 36.6, 5.0), (-18.0, 30, 5.0), (-18.4, 22, 4.6), (-17.0, 13.6, 4.2)], 3.0, 1, None, 0.42),
        ([(7, 41, 2.2), (10.5, 37.6, 5.2), (13.4, 32, 4.9), (13.6, 26.6, 4.2), (11.2, 21.2, 3.5)], 3.0, 2, (0.44, 0.05), 0),
        ([(-7, 41, 2.2), (-10.2, 37.6, 5.4), (-13.6, 32, 5.2), (-15.0, 26.0, 4.5), (-13.8, 18.4, 3.8)], 3.1, 2, (0.40, 0.05), 0.46),
        ([(3, 41, 2.2), (5.6, 38, 5.5), (8.0, 32.6, 5.1), (8.2, 27.0, 4.3), (5.8, 21.6, 3.4)], 2.7, 2, None, 0),
        ([(-3, 41, 2.2), (-5.4, 38, 5.6), (-8.6, 32.6, 5.2), (-10.2, 27.0, 4.4), (-9.0, 20.6, 3.6)], 2.7, 1, (0.44, 0.05), 0.70),
        ([(0, 41, 2.2), (0.8, 38.4, 5.9), (0.2, 33.2, 5.3), (-1.6, 27.6, 4.3), (-0.8, 18.6, 3.2)], 2.3, 2, (0.44, 0.05), 0),
        ([(-1, 41, 2.2), (-2.4, 38.4, 5.7), (-4.4, 33.4, 5.1), (-5.4, 28.4, 4.2), (-4.6, 22.6, 3.3)], 2.1, 1, None, 0),
    ]:
        put(path, w, lines, light, green, front=True, tip=1.2)
    h.cap()
    for i, (x, a, dx, da, off, w) in enumerate(((0.10, 74, 0.34, -22, 7.0, 0.026), (-0.12, 80, -0.32, -26, 7.0, 0.026), (0.22, 104, 0.40, 14, 7.2, 0.028), (-0.20, 108, -0.42, 18, 7.4, 0.028), (0.02, 120, 0.10, 32, 7.4, 0.030))):
        h.swept([(x - 0.3 * dx, a - 0.3 * da, 1.0), (x + 0.2 * dx, a + 0.2 * da, 4.4), (x + 0.7 * dx, a + 0.7 * da, 5.8), (x + 1.2 * dx, a + 1.2 * da, off)], w, (0.4, 0.05) if i % 2 else None)
    h.hue = None
    return h


def dipped(p, start):
    """The lower part of a lock in green, the change over a hand's breadth."""
    rgb = np.asarray(p.rgb, np.float32)
    v = ((np.arange(p.h) + 0.5) / p.h)[:, None, None]
    light = rgb.mean(2, keepdims=True) / 163
    k = np.clip((v - start) / 0.22, 0, 1)
    k = k * k * (3 - 2 * k)
    p.rgb = Image.fromarray(np.clip(rgb * (1 - k) + light * np.array(GREEN, np.float32) * k, 0, 255).astype(np.uint8))
    p._draw()
