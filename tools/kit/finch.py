"""Finch, marksman: the best bow you will ever meet, and the first to say so.

Slim and quick: a moss green half cape thrown over the left shoulder, lined in mustard, its collar turned up; a laced
vest of tan leather over a loose shirt, a mustard sash whose ends fly behind him; sun-blond hair swept to one side.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, hand, on_torso, ring, sleeve, trunk
from elin import round_arm, shaded
from drawn import tone, under, wedge
from brakk import only
from herohair import CROWN, REACH, Wig
from mesh import TAU, curve, smooth, spline, unit
from planes import U
from outfits import D, Suit, legs, sling, stitches, weave
from rhosyn import quiver

GREEN, GREEN_DARK, MUSTARD, MUSTARD_DARK = "#4c5a3c", "#333f2e", "#b58a3c", "#80602e"
VEST, VEST_DARK, CORD, SHIRT = "#8a6544", "#5a4030", "#4a3026", "#cbbfa4"
HIDE, STRAP, TROUSERS, BOOT, CUFF, BRASS = "#6a4733", "#452f26", "#4a4140", "#74553a", "#8a6846", "#c99f45"
SHADE, INK = (0.70, 0.74, 0.76), (0.42, 0.48, 0.48)
GOLD_SHADE, GOLD_INK = (0.78, 0.66, 0.62), (0.55, 0.42, 0.38)
WARM, VEST_INK = (0.74, 0.66, 0.68), (0.46, 0.36, 0.36)
LINEN_SHADE, LINEN_INK = (0.78, 0.72, 0.74), (0.55, 0.45, 0.45)
WAIST = 1.030
LEG, UP = 1.040, 0.95 * 0.040


# --- his build: slim, square in the shoulders, a light jaw --------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.10, 1.32, y)[..., None]
    return (np.array([0.985, 1, 0.99]) + chest * np.array([1, 0, 0.5])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.156, 0.138, 0.118, 0.112, 0.07, 0.035, 0.026])
EAR = np.array([0.0800, CHIN + 0.0890, -0.0100])
JAW = planes.under_chin(planes.dashing, runs_out=42, ends=(84, 40))
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.dashing, _wide, LEG, UP, hairline, breast=1.29)


def build(p, worn=False):
    """A young man's neck: slim, a little wider than hers would be."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.08 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.05 * k)
    return q


# --- shirt, vest, sash ---------------------------------------------------------------------------------------


# The folds of the wide sleeve, gathered into its cuff: (degrees round the arm, share of its length), how deep, how wide.
SLEEVE = [
    ([(-30, 0.10), (4, 0.22), (48, 0.32)], 0.008, 0.013), ([(150, 0.16), (112, 0.30), (64, 0.40)], 0.009, 0.013), ([(-150, 0.20), (-108, 0.34), (-62, 0.44)], 0.009, 0.013),
    *(([(c, 0.99), (c - 8 * (-1) ** k, 0.84), (c + 6 * (-1) ** k, long)], deep, 0.011) for k, (c, long, deep) in enumerate(((-170, 0.62, 0.013), (-134, 0.72, 0.010), (-98, 0.58, 0.013), (-62, 0.70, 0.010), (-26, 0.60, 0.013), (12, 0.72, 0.010), (48, 0.58, 0.013), (84, 0.70, 0.010), (120, 0.60, 0.013), (154, 0.72, 0.010)))),
]


def shirt(s):
    p = s.patch(560, 200, SHIRT)
    weave(p, 3, 0.012)
    neck = lambda a: 1.408 - 0.098 * np.exp(-((a / 11) ** 2))
    s.wrap(1.20, neck, lambda a, t: 0.008 + 0.004 * smooth(0.3, 0, t), p, rows=9, cols=61, thick=0.004)
    # Its collar, two soft points turned out.
    c = s.patch(260, 90, SHIRT)
    tone(c, [[(0, 0.62), (1, 0.62), (1, 1), (0, 1)]], LINEN_SHADE)
    for m in (1, -1):
        a = np.linspace(9, 100, 12) * m
        pts = [on_torso(b * D, float(neck(np.array(b))) - 0.002, 0.012) for b in a]
        s.fold_back([q[0] for q in pts], [q[1][2] * [1, 0.4, 1] + [0, 0.45, 0] for q in pts], np.linspace(0.040, 0.024, 12) * m, 0.004, c, "chest")
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.53, 0.626, 6), 0.0, skin, cap=False)
    p = s.patch(520, 560, SHIRT)
    weave(p, 24, 0.012)
    ways = [[(c / 360 + 0.5, v) for c, v in way] for way, _, _ in SLEEVE]
    tone(p, [shaded(spline(np.array(w), 12), 0.055) for w in ways] + [under(0.06, 0.01, 2)], LINEN_SHADE)
    relief.creased(p, ways, 8, 0.7, 0.70)
    x = np.concatenate([np.linspace(0.150, 0.33, 8), np.linspace(0.35, 0.585, 12)])
    k = s.patch(200, 60, SHIRT)
    tone(k, [[(0, 0.6), (1, 0.55), (1, 1), (0, 1)]], LINEN_SHADE)
    sleeve(s.part, [0.578, 0.580, 0.604, 0.606], [0.004, 0.011, 0.010, 0.002], k, cap=False)
    s.part.mirror(m)
    m = s.part.mark()
    wide = np.linspace(0.150, 0.585, 38)
    full = np.interp(wide, [0.150, 0.20, 0.26, 0.375, 0.47, 0.545, 0.572, 0.585], [0.013, 0.022, 0.027, 0.032, 0.044, 0.048, 0.030, 0.008])
    sleeve(s.part, wide, full, p, cols=41, push=lambda a, xx: -round_arm(a / D, (xx - 0.150) / 0.435, SLEEVE, 0.435), drop=0.020 * smooth(0.34, 0.50, wide) * smooth(0.590, 0.555, wide))
    only(s, m)
    # The left one is narrow under the cape, and bound by the guard on his bow arm.
    sleeve(s.part, x, np.interp(x, [0.150, 0.26, 0.33, 0.42, 0.455, 0.475, 0.55, 0.585], [0.002, 0.004, 0.010, 0.026, 0.024, 0.010, 0.010, 0.008]), p, push=lambda a, xx: 0.003 * np.cos(6 * a + 1) * smooth(0.36, 0.42, xx) * smooth(0.46, 0.44, xx))
    g = s.patch(300, 200, HIDE)
    weave(g, 38, 0.04)
    g.rect(0, 0, 1, 0.08, STRAP).rect(0, 0.92, 1, 1, STRAP)
    relief.creased(g, [[(0.24, 0.30), (0.40, 0.42), (0.62, 0.38)], [(0.38, 0.62), (0.55, 0.70), (0.76, 0.62)]], 9, 1.2, 0.7)
    relief.strapped(g, [(0.24, 0.33), (0.66, 0.75)], STRAP)
    stitches(g, [(0, 0.14), (0.5, 0.14), (1, 0.14)], CUFF, 0.007, 30)
    sleeve(s.part, [0.458, 0.460, 0.50, 0.55, 0.578, 0.580], [0.008, 0.024, 0.020, 0.017, 0.017, 0.006], g, cap=False)


# Leather that a slim man has laced tight: short pulls from the lacing, longer ones from under the arms into the sash.
PULLS = [
    ([(74, 0.36), (68, 0.60), (56, 0.95)], 0.010, 0.017), ([(-76, 0.36), (-68, 0.60), (-58, 0.95)], 0.010, 0.017),
    ([(106, 0.40), (118, 0.62), (114, 0.96)], 0.010, 0.017), ([(-108, 0.40), (-120, 0.62), (-116, 0.96)], 0.010, 0.017),
    ([(152, 0.55), (160, 0.72), (152, 0.96)], 0.009, 0.015), ([(-154, 0.52), (-162, 0.70), (-156, 0.96)], 0.009, 0.015),
]


def vest(s):
    p = s.patch(1100, 460, VEST)
    weave(p, 7, 0.025)
    ways = [[((c + 180) / 360, v) for c, v in way] for way, _, _ in PULLS]
    tone(p, [shaded(spline(np.array(w), 12), 0.030) for w in ways], WARM)
    relief.creased(p, ways, 8, 0.7, 0.68)
    for u in (0.262, 0.738):
        relief.creased(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 9, 1.1, 0.66)
        stitches(p, [(u + 0.008, 0.05), (u + 0.012, 0.5), (u + 0.008, 0.97)], MUSTARD, 0.0026, 18)
    hi = lambda a: 1.392 - 0.140 * np.exp(-((a / 15) ** 2)) - 0.036 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    p.rect(0, 0, 1, 0.040, VEST_DARK)
    # It stands open a finger's breadth, and is laced across.
    p.rect(0.488, 0, 0.512, 1, VEST_DARK)
    relief.creased(p, [[(0.486, 0.0), (0.486, 0.5), (0.486, 1.0)], [(0.514, 0.0), (0.514, 0.5), (0.514, 1.0)]], 8, 1.1, 0.66)
    # A worn place under the arm where the quiver rubs.
    relief.mended(p, [(0.300, 0.34), (0.352, 0.31), (0.358, 0.50), (0.304, 0.52)], VEST_DARK, MUSTARD, 0.55)
    s.wrap(WAIST - 0.06, hi, lambda a, t: 0.021 + 0.006 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.3) / 0.25) ** 2)) - relief.creases(a, t, PULLS, 0.42), p, rows=28, cols=97, thick=0.007, lining=s.plain(VEST_DARK))
    cord = s.plain(CORD)
    for y in (1.110, 1.150, 1.190, 1.230):
        for m in (-1, 1):
            a, b = on_torso(m * 6.5 * D, y - 0.013, 0.030)[0], on_torso(-m * 6.5 * D, y + 0.013, 0.030)[0]
            s.part.tube([a, (a + b) / 2 + [0, 0, 0.003 + 0.002 * m], b], 0.0032, cord, trunk, sides=5)


def sash(s):
    p = s.patch(900, 170, MUSTARD)
    weave(p, 5, 0.015)
    # Wound three times: each turn a roll of its own, and none of them level.
    slant = lambda a: 0.050 * np.sin((a - 40) * D) + 0.022 * np.sin(2 * a * D + 1)
    u = np.linspace(0, 1, 25)
    turns = [[(x, k / 3 + float(slant(x * 360 - 180))) for x in u] for k in (1, 2)]
    tone(p, [[*w, *[(x, v - 0.11) for x, v in w[::-1]]] for w in turns] + [[(0, 0.91), (1, 0.91), (1, 1), (0, 1)]], GOLD_SHADE)
    relief.creased(p, turns, 9, 0.5, 0.62)

    def rolls(a, t):
        k = 3 * (t - slant(a) * np.sin(np.pi * t) ** 0.5)
        return 0.012 * np.abs(np.sin(np.pi * k)) ** 0.55

    s.wrap(WAIST - 0.054, WAIST + 0.046, lambda a, t: 0.026 + rolls(a, t), p, rows=25, cols=61, weights="hips", thick=0.006, lining=s.plain(MUSTARD_DARK))
    at, f = on_torso(62 * D, WAIST - 0.008, 0.042)
    s.part.blob(at, (0.026, 0.030, 0.018), s.plain(MUSTARD), "hips", axes=f, square=(0.8, 0.8), n=8)
    for a, long, half, seed in ((60, 0.44, 0.044, 1), (74, 0.31, 0.034, 2)):
        e = s.patch(170, 620, MUSTARD)
        weave(e, seed, 0.015)
        tone(e, [wedge(0.30, 0.0, 0.22, 0.95, 0.40), under(0.05)], GOLD_SHADE)
        relief.creased(e, [[(0.36, 0.02), (0.45, 0.4), (0.36, 0.9)], [(0.66, 0.05), (0.62, 0.5), (0.70, 0.92)]], 9, 1.1, 0.66)
        e.rect(0, 0.93, 1, 0.95, MUSTARD_DARK)
        t = np.linspace(0, 1, 15)
        c, g = on_torso(a * D, WAIST - 0.010, 0.042)
        line = np.array([c + [0.02 * ti + 0.006 * math.sin(ti * 5 + seed), -long * ti, -0.02 * ti] + g[2] * (0.010 + 0.085 * smooth(0, 0.6, np.array(ti))) for ti in t])
        w = half * np.interp(t, [0, 0.1, 0.80, 1], [0.45, 0.70, 1.10, 1.15])
        q = np.stack([line + g[0] * (w * u)[:, None] + g[2] * (0.009 * np.sin(u * 4 + t * 4 + seed))[:, None] for u in np.linspace(-1, 1, 9)], 1)
        q[-1] += np.array([0, 1.0, 0]) * (np.linspace(0.05, -0.012, 9) if seed == 1 else np.linspace(-0.01, 0.04, 9))[:, None]
        near = s.chains(f"sash{seed}", [[line[k] for k in (0, 4, 8, 14)]], lambda q_, line=line: (q_[:, 0] * 0, np.clip((line[0, 1] - q_[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), ["hips"], stiff=2.0, gravity=0.5, drag=0.4, radius=0.02)
        s.part.sheet(q, 0.005, e, near, away=(0, 0.9, 0), lining_patch=s.plain(MUSTARD_DARK))


# --- the half cape -----------------------------------------------------------------------------------------------


FROM, TO = 14, 238  # from his breastbone over the left shoulder to the right shoulder blade


# How it falls: angle, how deep, from where to where, how it leans.
CAPE = ((30, 0.020, 0.10, 1, 6), (54, 0.026, 0.16, 1, -5), (82, 0.022, 0.30, 1, 6), (108, 0.030, 0.12, 1, 5), (134, 0.017, 0.22, 1, -6), (158, 0.021, 0.08, 1, 5), (184, 0.017, 0.26, 1, -5), (206, 0.024, 0.10, 1, 6), (226, 0.018, 0.05, 0.7, 4))


def WAY(s):
    """How the half cape behind his arms gives way, and what lies on it with it."""
    return lambda hold: s.gives_way(hold, 90, bow=(0.06, 0.14))


def cape(s):
    cols, rows = 75, 27
    a = np.linspace(FROM, TO, cols)
    t = np.linspace(0, 1, rows) ** 0.92
    aa, tt = np.meshgrid(a, t)
    # Short before, to the elbow at the side, to the thigh behind, where it ends in a slant.
    long = curve([14, 40, 80, 120, 165, 205, 238], [0.16, 0.25, 0.34, 0.47, 0.60, 0.56, 0.36])(aa)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34, 0.45, 0.62],
        [[0.080, 0.070, 0.082], [0.118, 0.092, 0.102], [0.172, 0.118, 0.118], [0.216, 0.140, 0.132], [0.248, 0.170, 0.150], [0.268, 0.182, 0.168], [0.276, 0.184, 0.186], [0.264, 0.156, 0.194], [0.276, 0.160, 0.222], [0.290, 0.164, 0.262]],
    )(d)
    f = -pleats.dips(aa, tt, CAPE, 7.5)
    # Room for his elbow, behind and at the side: he stands with that hand on his hip.
    f = f + 0.032 * np.exp(-(((aa - 126) / 26) ** 2)) * smooth(0.12, 0.24, d) * smooth(0.46, 0.34, d)
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.420 - d * pleats.hem(aa, 2.0, 0.018, CAPE), z - 0.012], -1)
    p = s.patch(1000, 620, GREEN)
    weave(p, 13, 0.02)
    ways = [[((c + lean * v - FROM) / (TO - FROM), v) for v in np.linspace(max(start, 0.08), min(stop, 0.98), 8)] for c, _, start, stop, lean in CAPE]
    tone(p, [shaded(w, 1.6 * deep, stop >= 1) for w, (_, deep, _, stop, _) in zip(ways, CAPE)] + [under(0.045, 0.01, 3)], SHADE)
    relief.creased(p, ways, 9, 0.7, 0.66)
    # An arrow went through it once: he says it was three.
    relief.darned(p, (0.655, 0.52), (0.70, 0.67), MUSTARD, 7, 0.011, 0.0030)
    relief.strapped(p, [(0.955, 0.985)], MUSTARD, 1.0)
    relief.creased(p, [[(0, 0.95), (0.5, 0.95), (1, 0.95)]], 7, 1.1, 0.66)
    p.rect(0, 0, 0.010, 1, MUSTARD).rect(0.990, 0, 1, 1, MUSTARD)
    lining = s.patch(500, 300, MUSTARD)
    weave(lining, 15, 0.02)
    lining.shade(lambda u_, v: 0.80 + 0.12 * v)
    share = s.cloth_over(92)
    # Behind it swings on three chains.
    ks = [int(np.argmin(np.abs(a - w))) for w in (128, 172, 222)]
    at_y = lambda col, y: np.array([np.interp(-y, -q[:, col, 1], q[:, col, j]) for j in range(3)])
    chains = [[at_y(c, y) for y in np.linspace(1.17, q[-1, c, 1] + 0.01, 4)] for c in ks]
    hold = s.chains("cape", chains, lambda v: spread(v), parent="chest", stiff=1.7, gravity=0.45, drag=0.36, radius=0.03)

    def spread(v):
        b = np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)) % 360
        c = np.interp(b, (128, 172, 222), (0, 1, 2))
        end = np.interp(b, a, q[-1, :, 1])
        return c, np.clip((1.20 - v[:, 1]) / np.maximum(1.20 - end, 0.05), 0, 1) * 3

    def near(v):
        b = np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)) % 360
        over = smooth(0.11, 0.20, v[:, 0]) * smooth(1.40, 1.30, v[:, 1]) * smooth(138, 100, b) * smooth(48, 84, b)
        behind = smooth(100, 135, b)
        out = {share: over}
        for name, w in hold(v).items():
            out[name] = out.get(name, 0) + w * behind * (1 - over)
        out["chest"] = out.get("chest", 0) + (1 - behind) * (1 - over)
        return out

    s.part.sheet(q, 0.007, p, WAY(s)(near), away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=lining)
    # The collar: turned up behind, its points before the jaw.
    c = s.patch(900, 150, GREEN)
    weave(c, 31, 0.02)
    tone(c, [[(0, 0.70), (0.5, 0.60), (1, 0.70), (1, 1), (0, 1)]], SHADE)
    c.rect(0, 0, 1, 0.07, MUSTARD)
    s.collar(c, lo=1.388, hi=1.462, r0=0.086, r1=0.104, gap=27, thick=0.007, flare=0.0, point=0.016, lining=s.plain(MUSTARD))
    # A brass clasp on each side of the opening, with a chain between them.
    brass = s.plain(BRASS, "metal")
    spots = []
    for w, out in ((20, 0.058), (-22, 0.040)):
        at, f = on_torso(w * D, 1.372, out)
        s.part.blob(at, (0.017, 0.017, 0.008), brass, "chest", axes=f, n=8)
        s.part.blob(at + f[2] * 0.006, (0.008, 0.008, 0.005), brass, "chest", axes=f, n=6)
        spots.append(at + f[2] * 0.004)
    m = (spots[0] + spots[1]) / 2 + [0, -0.020, 0.006]
    s.part.tube(spline([spots[0], m, spots[1]], 11), 0.0032, brass, "chest", sides=5)
    # What keeps it on: a strap from the right clasp under the right arm to the shoulder blade.
    first = len(s.part.chunks)
    s.strap([(-22, 1.372), (-55, 1.300), (-90, 1.245), (-122, 1.285), (-140, 1.340)], 0.020, 0.004, 0.026, s.plain(STRAP), weights="chest", n=22)
    # The quiver's one strap, from his right hip over the breast to the left shoulder and down the back again.
    s.strap([(44, 1.375), (28, 1.300), (4, 1.205), (-32, 1.110), (-66, 1.055), (-92, 1.030)], 0.026, 0.005, 0.021, s.plain(HIDE), n=26)
    s.strap([(136, 1.360), (160, 1.290), (196, 1.190), (232, 1.095), (256, 1.040)], 0.026, 0.005, 0.026, s.plain(HIDE), n=20)
    s.rides(first, WAY(s))


# --- legs, small things ------------------------------------------------------------------------------------------


def lower(s):
    # Boots of somebody larger: wide tops turned over, and they sag.
    legwear.slim(s, TROUSERS, 0.420, thread=CUFF)
    sag = legwear.heaped(0.175, 3, 0.042, 1.3)
    for right in (False, True):
        m = s.part.mark()
        legwear.footwear(s, right, BOOT, 0.415, off=0.009, sole="#2c1f1c", heel=0.026, flare=0.024, cuff=(CUFF, 0.080), slouch=sag[right], counter="#6d4a2c", rows=24)
        legwear.only(s, m, right)


def earring(s):
    b = np.linspace(0, TAU, 13)[:-1]
    at = EAR + [0.0065, -0.031, 0.004]
    s.part.tube(at + np.stack([b * 0, np.cos(b) * 0.0105, np.sin(b) * 0.0105], 1), 0.0024, s.plain(BRASS, "metal"), "head", loop=True, up=(1, 0, 0), sides=5)


def outfit():
    from pack import Entry

    s = Suit("outfit:finch")
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.215))  # the bow hangs clear of the half cape
    lower(s)
    shirt(s)
    vest(s)
    sash(s)
    cape(s)
    quiver(s, HIDE, STRAP, "#c9a45a", GREEN_DARK, band=MUSTARD, belt=(WAIST - 0.050, WAIST + 0.042, 0.038), stand=(0.076, 0.108))  # short ones, clear of the wide sleeve
    sling(s, 0.48, STRAP, HIDE, s.plain(BRASS, "metal"), MUSTARD, gives=35, sewn=True)
    earring(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ----------------------------------------------------------------------------------------------------------


def hair():
    """Parted high on his left; from there it goes up in one wave and falls over to his right. Down to the collar behind, the ends turned out."""
    h = Wig("finch", 9, [33.5, 32, 28, 22, 19, 11, 5.0, 3.0], base=200, ground=164, head=planes.dashing())
    h.nape(((174, 1.0, 2.8), (156, 1.4, 2.8), (138, 2.6, 2.7), (120, 8.0, 2.5), (108, 19.0, 2.2)), before=13.0)
    # The hairline climbs into the parting; beside it a few roots of uneven length.
    h.fringe(192, ((21.5, 33.6, 1.3), (17.0, 32.0, 1.5), (13.4, 30.2, 1.7), (15.4, 26.6, 1.6), (9.6, 34.2, 1.2), (6.0, 31.6, 1.4), (2.6, 33.6, 1.3), (-1.4, 31.0, 1.5), (-5.0, 32.8, 1.3), (-8.6, 29.6, 1.7), (-12.0, 30.8, 1.4), (-14.0, 27.0, 1.6)))
    # Behind in two storeys: the lower one straight down into the collar, the upper one short and turned out, like a jay's tail.
    was, h.base = h.base, 184
    for a, end, w in ((180, -1.4, 3.6), (160, -0.6, 3.6), (-160, -1.0, 3.6), (138, 0.6, 3.4), (-138, 0.2, 3.4), (118, 5.0, 3.0), (-118, 4.4, 3.0)):
        h.put([(a, 26, 1.0), (a, 15, 1.7), (a * 0.99, end + 5, 1.7), (a * 0.97, end, 2.6)], w, 1, None, belly=0.5, whorl=False, root=0.8, tip=1.2)
    h.base = was
    for a, end, w, light in ((176, 9.0, 3.3, 1), (150, 14.5, 3.4, 0), (-158, 13.0, 3.4, 0), (126, 12.0, 3.4, 1), (-130, 9.5, 3.4, 1)):
        h.put([(a, 41, 0.8), (a, 34, 2.0), (a, 24, 2.7), (a * 0.985, end + 5, 2.6), (a * 0.955, end, 5.6)], w, 2, (0.36, 0.05) if light else None, belly=0.42, tip=1.2)
    # Three shorter ones over them, each broken off where it liked.
    for a, end, w, to in ((166, 20.5, 2.3, -9), (-172, 17.0, 2.0, 8), (-144, 21.5, 2.4, 9)):
        h.put([(a, 39, 1.6), (a, 32, 3.0), (a + to * 0.4, end + 5, 3.8), (a + to, end, 6.4)], w, 1, None, whorl=False, root=0.4, belly=0.42, tip=1.2)
    # A third storey at the crown, where the game looks down on him: short ones that part from each other and end at heights of their own.
    for a, end, w, to, light in ((-176, 25.0, 2.6, 12, 1), (156, 27.5, 2.4, -10, 0), (-150, 28.5, 2.3, 10, 0), (134, 24.0, 2.2, -9, 0), (-126, 25.5, 2.3, -10, 1)):
        h.put([(a, 41, 2.2), (a, 37, 4.4), (a + to * 0.4, end + 4.5, 5.0), (a + to, end, 7.4)], w, 1, (0.45, 0.05) if light else None, whorl=False, root=0.5, belly=0.45, tip=1.25)
    # His left side, combed back from the parting over the top of the ear.
    for a, y, end, w, light in ((52, 29.5, 15.0, 2.7, 0), (46, 33.0, 18.5, 3.0, 1), (40, 36.0, 22.0, 3.0, 0)):
        h.put([(a, y, 0.6), (a + 20, y + 0.2, 2.2), (a + 44, (y + end) / 2 + 2.5, 2.8), (a + 62, end + 3, 3.0), (a + 74, end, 5.4)], w, 2, (0.44, 0.05) if light else None, 0.7, whorl=False, root=0.45, belly=0.42, tip=1.2)
    # Behind that ear, between what is combed back and what falls down: a bare smooth patch without them.
    for a, y, end, w in ((98, 36.0, 12.5, 2.2), (108, 38.0, 17.5, 2.3)):
        h.put([(a, y, 1.4), (a + 5, y - 6, 3.2), (a + 12, (y + end) / 2, 4.0), (a + 17, end + 4, 4.0), (a + 21, end, 5.6)], w, 1, None, whorl=False, root=0.5, belly=0.45, tip=1.2)
    # Where the wave leaves the parting, close to the head: from above one looked into a hollow there.
    h.put([(48, 34.0, 1.0), (62, 37.0, 3.4), (84, 38.4, 4.6), (108, 37.4, 4.6), (130, 32.0, 3.8)], 3.0, 1, None, whorl=False, root=0.6, belly=0.5)
    h.cap(9.0, 3.4)
    # The wave, from behind forward: over the crown to his right and down, no two ending at one height.
    for (x0, up0), (x1, up1), end, rise, w, light in (
        ((0.42, 106), (-0.10, 110), (-108, 15.0, 3.6), 4.2, 3.6, None),
        ((0.44, 88), (-0.10, 90), (-88, 19.0, 4.2), 6.2, 3.6, (0.52, 0.05)),
        ((0.44, 72), (-0.10, 72), (-72, 14.0, 4.4), 8.2, 3.4, None),
        ((0.42, 58), (-0.12, 58), (-60, 19.5, 5.0), 9.4, 3.4, (0.50, 0.05)),
    ):
        wave(h, x0, up0, x1, up1, end, rise, w, light)
    # Close to the skin along the hairline, over to his right.
    h.put([(27, 34.6, 0.5), (16, 35.6, 2.2), (3, 34.8, 3.0), (-9, 31.6, 2.9), (-18, 25.8, 1.9)], 2.2, 2, None, front=True, whorl=False, root=0.6, belly=0.45)
    # From the hairline: up, forward and over, the broad one down to the temple, the next ones on the forehead, each its own length.
    h.put([(27, 32.0, 0.4), (21, 36.4, 4.6), (6, 38.6, 7.6), (-15, 36.4, 8.2), (-34, 30.6, 7.0), (-47, 25.6, 5.8), (-55, 21.0, 5.6)], 3.3, 2, (0.46, 0.05), front=True, whorl=False, root=0.45, belly=0.42)
    h.put([(22, 31.8, 0.4), (15, 35.4, 5.0), (1, 36.6, 8.8), (-14, 33.2, 8.4), (-23, 28.4, 5.8), (-27, 24.0, 3.6)], 3.1, 2, (0.40, 0.05), front=True, whorl=False, root=0.5, belly=0.45)
    h.put([(20, 31.6, 0.4), (14, 34.4, 4.4), (3, 34.0, 7.0), (-8, 28.6, 5.8), (-13, 22.4, 3.4)], 2.3, 1, None, front=True, whorl=False, root=0.5, belly=0.45)
    h.put([(20, 32.6, 2.4), (14, 33.6, 5.4), (6, 30.6, 5.6), (2, 26.0, 3.6)], 1.2, 1, None, front=True, whorl=False, root=0.35, belly=0.42)
    # One that has gone the other way.
    h.put([(24, 32.0, 0.4), (30, 34.8, 2.6), (42, 32.8, 3.0), (53, 26.6, 2.9), (57, 20.4, 2.4)], 2.3, 1, None, front=True, whorl=False, root=0.4, belly=0.42)
    return h


def wave(h, x0, up0, x1, up1, end, rise, w, light):
    """One lock from the parting over the crown and down his right side."""
    top = h.over([x0, (x0 + x1) / 2, x1], [up0, (up0 + up1) / 2, up1], [0.6, rise * 0.75, rise])
    a, y, off = end
    low, _ = h.skin(np.array([a * 0.90, a * 0.96, a, a * 1.06]), np.array([31.0, (31 + y) / 2, y + 2.5, y]), np.array([rise * 0.9, off * 1.05, off, off + 3.0]))
    p = np.vstack([top, low])
    out = unit((p - CROWN) / REACH**2)
    h.skins = [h.painted(w, 2, light, 0.75)]
    h.blade(p, w * U * 2, raw=True, up=spline(out, 40), fine=1.6, n=22, sides=8, root=0.5, belly=0.5, tip=0.05, thick=0.36, cup=0.25)
