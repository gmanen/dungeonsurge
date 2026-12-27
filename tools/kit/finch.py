"""Finch, marksman: the best bow you will ever meet, and the first to say so.

Slim and quick: a moss green half cape thrown over the left shoulder, lined in mustard, its collar turned up; a laced
vest of tan leather over a loose shirt, a mustard sash whose ends fly behind him; sun-blond hair swept to one side.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, SHOULDER, angles, hand, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under, wedge
from brakk import only
from hair import Hair, scalp
from heads import fit, head
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHER_DARK, Suit, boots, legs, sling, stitches, weave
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


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "lean")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 + 0.05 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.29)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- shirt, vest, sash ---------------------------------------------------------------------------------------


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
    p = s.patch(460, 520, SHIRT)
    weave(p, 24, 0.012)
    tone(p, [wedge(0.32, 0.99, 0.26, 0.58, 0.12), wedge(0.66, 0.99, 0.73, 0.55, 0.14), [(0.44, 0.99), (0.52, 0.80), (0.56, 0.99)]], LINEN_SHADE)
    relief.creased(p, [[(0.30, 0.99), (0.28, 0.80), (0.23, 0.62)], [(0.68, 0.98), (0.71, 0.80), (0.77, 0.62)], [(0.48, 0.99), (0.50, 0.90), (0.54, 0.80)], [(0.30, 0.50), (0.48, 0.55), (0.68, 0.49)]], 8, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.150, 0.33, 8), np.linspace(0.35, 0.585, 12)])
    k = s.patch(200, 60, SHIRT)
    tone(k, [[(0, 0.6), (1, 0.55), (1, 1), (0, 1)]], LINEN_SHADE)
    sleeve(s.part, [0.578, 0.580, 0.604, 0.606], [0.004, 0.011, 0.010, 0.002], k, cap=False)
    s.part.mirror(m)
    fall = lambda x: 0.016 * smooth(0.36, 0.50, x) * smooth(0.59, 0.55, x)
    ripple = lambda much: lambda a, xx: much * np.cos(6 * a + 1) * smooth(0.40, 0.52, xx)
    m = s.part.mark()
    sleeve(s.part, x, np.interp(x, [0.150, 0.26, 0.375, 0.47, 0.545, 0.575, 0.585], [0.015, 0.021, 0.026, 0.036, 0.040, 0.022, 0.008]), p, push=ripple(0.005), drop=fall(x))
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


def vest(s):
    p = s.patch(1100, 460, VEST)
    weave(p, 7, 0.025)
    tone(p, [wedge(0.37, 0.98, 0.32, 0.42, 0.045), wedge(0.63, 0.98, 0.68, 0.46, 0.05), wedge(0.10, 0.98, 0.14, 0.4, 0.05), wedge(0.89, 0.95, 0.85, 0.45, 0.04)], WARM)
    relief.creased(p, [[(0.38, 0.98), (0.37, 0.75), (0.33, 0.50)], [(0.62, 0.98), (0.63, 0.78), (0.67, 0.55)]], 9, 1.1, 0.66)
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
    s.wrap(WAIST - 0.06, hi, lambda a, t: 0.018 + 0.006 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.3) / 0.25) ** 2)), p, rows=20, cols=69, thick=0.007, lining=s.plain(VEST_DARK))
    cord = s.plain(CORD)
    for y in (1.110, 1.150, 1.190, 1.230):
        for m in (-1, 1):
            a, b = on_torso(m * 6.5 * D, y - 0.013, 0.030)[0], on_torso(-m * 6.5 * D, y + 0.013, 0.030)[0]
            s.part.tube([a, (a + b) / 2 + [0, 0, 0.003 + 0.002 * m], b], 0.0032, cord, trunk, sides=5)


def sash(s):
    p = s.patch(900, 170, MUSTARD)
    weave(p, 5, 0.015)
    tone(p, [[(0, 0.36), (0.3, 0.46), (0.6, 0.34), (1, 0.42), (1, 0.56), (0.6, 0.46), (0.3, 0.60), (0, 0.48)], [(0, 0.82), (0.5, 0.76), (1, 0.84), (1, 1), (0, 1)]], GOLD_SHADE)
    relief.creased(p, [[(0, 0.34), (0.3, 0.44), (0.6, 0.32), (1, 0.40)], [(0.05, 0.66), (0.4, 0.74), (0.75, 0.64)], [(0.3, 0.16), (0.55, 0.22), (0.8, 0.15)]], 9, 1.1, 0.66)
    s.belt(WAIST - 0.004, 0.092, 0.012, 0.026, p, tilt=-0.008)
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


def cape(s):
    cols, rows = 53, 23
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
    sink = 0.016 * smooth(0.10, 0.9, tt)
    f = sink * (np.cos((aa - 14) * D * 7.0 + 0.8 * tt) + 0.35 * np.cos((aa - 14) * D * 13 + 1))
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.420 - d, z - 0.012], -1)
    p = s.patch(1000, 620, GREEN)
    weave(p, 13, 0.02)
    # The folds are where the cloth goes in.
    u = np.linspace(0, 1, cols)
    ink, shade = [], []
    valley = np.cos((a - 14) * D * 7.0 + 0.8)
    for k in range(1, cols - 1):
        if valley[k] < valley[k - 1] and valley[k] <= valley[k + 1]:
            c = u[k]
            shade.append(wedge(c, 0.14, c - 0.004, 1.0, 0.058))
            ink.append([(c - 0.004, 0.22), (c - 0.002, 0.6), (c - 0.010, 0.97)])
    tone(p, [*shade, under(0.045, 0.01, 3)], SHADE)
    relief.creased(p, ink, 10, 1.1, 0.66)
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
        over = smooth(0.11, 0.20, v[:, 0]) * smooth(1.40, 1.30, v[:, 1]) * smooth(178, 132, b) * smooth(48, 84, b)
        behind = smooth(100, 135, b)
        out = {share: over}
        for name, w in hold(v).items():
            out[name] = out.get(name, 0) + w * behind * (1 - over)
        out["chest"] = out.get("chest", 0) + (1 - behind) * (1 - over)
        return out

    s.part.sheet(q, 0.007, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=lining)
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
    s.strap([(-22, 1.372), (-55, 1.300), (-90, 1.245), (-122, 1.285), (-140, 1.340)], 0.020, 0.004, 0.026, s.plain(STRAP), weights="chest", n=22)
    # The quiver's one strap, from his right hip over the breast to the left shoulder and down the back again.
    s.strap([(44, 1.375), (28, 1.300), (4, 1.205), (-32, 1.110), (-66, 1.055), (-92, 1.030)], 0.026, 0.005, 0.021, s.plain(HIDE), n=26)
    s.strap([(136, 1.360), (160, 1.290), (196, 1.190), (232, 1.095), (256, 1.040)], 0.026, 0.005, 0.026, s.plain(HIDE), n=20)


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
    at = np.array([0.0900, CHIN + 0.050, -0.006])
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
    quiver(s, HIDE, STRAP, "#c9a45a", GREEN_DARK, band=MUSTARD, belt=(WAIST - 0.050, WAIST + 0.042, 0.038))
    sling(s, 0.48, STRAP, HIDE, s.plain(BRASS, "metal"), MUSTARD)
    m = len(s.part.chunks)
    earring(s)
    fit(s.part, m, "lean")
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ----------------------------------------------------------------------------------------------------------


def hair():
    """Parted high on his left; from there it rises in one wave and falls over to his right, the ends turned up."""
    h = Hair("hair:finch", 9, ring=0.200, cap=0.78).cap(0.007, line=hairline).drawn(182, 8, lift=26).roots(hairline, 196)
    how = dict(root=0.55, belly=0.42, thick=0.32, cup=0.28, fine=1.5, n=16, sides=8)
    # Nape and sides: over the tops of the ears, the tips turned out.
    for i, a in enumerate(np.linspace(114, 246, 6)):
        h.blade([(a, 0.125, 0.005), (a, 0.092, 0.013), (a + 4, 0.052, 0.013), (a + 11, 0.006 + 0.016 * (i % 2), 0.026)], 0.036, skin=3, **how)
    for i, a in enumerate(np.linspace(100, 260, 6)):
        h.blade([(a * 0.9 + 18, 0.205, 0.006), (a, 0.170, 0.019), (a + 4, 0.126, 0.022), (a + 13, 0.066 + 0.020 * (i % 2), 0.036)], 0.045, skin=(0, 2, 3, 1)[i % 4], **how)
    for m in (-1, 1):
        h.blade([(m * 52, 0.194, 0.006), (m * 64, 0.156, 0.014), (m * 70, 0.112, 0.012), (m * 68, 0.066, 0.012)], 0.0150, skin=3, **how)
    # His left side, combed back from the parting.
    for a, end, w, skin in ((44, 0.150, 0.030, 1), (40, 0.178, 0.032, 0), (36, 0.206, 0.032, 2)):
        h.blade([(a, 0.198 + (44 - a) * 0.001, 0.005), (a + 24, end + 0.026, 0.020), (a + 52, end + 0.006, 0.024), (a + 84, end - 0.022, 0.036)], w, skin=skin, **how)
    # The crown.
    for a, end, off, w, skin in ((-158, 0.150, 0.044, 0.036, 2), (-126, 0.156, 0.046, 0.036, 0), (-96, 0.150, 0.046, 0.036, 1), (124, 0.158, 0.044, 0.036, 0), (156, 0.160, 0.046, 0.036, 1), (188, 0.150, 0.044, 0.036, 2)):
        h.blade([(a - 18, 0.2366, 0.003), (a - 6, 0.228, 0.020), (a, 0.200, 0.032), (a + 8, end, off)], w, skin=skin, **{**how, "root": 0.4})
    # The wave, from behind forward: each lock starts at the parting, goes up and over, and comes down on his right.
    part = lambda z: np.array([0.040, CHIN + 0.2245 - 1.1 * z * z, z])
    for z0, high, ends, w, skin in (
        (-0.050, 0.262, (-0.098, 0.150, -0.050), 0.034, 2),
        (-0.018, 0.270, (-0.112, 0.146, -0.012), 0.034, 0),
        (0.014, 0.276, (-0.120, 0.138, 0.030), 0.034, 1),
        (0.040, 0.276, (-0.112, 0.128, 0.066), 0.033, 0),
        (0.060, 0.270, (-0.088, 0.122, 0.096), 0.031, 1),
    ):
        x1, y1, z1 = ends
        foot = part(z0)
        h.blade([foot, [0.022, CHIN + high, z0 + 0.012], [-0.040, CHIN + high - 0.012, z0 + 0.026], [x1 * 0.92, CHIN + (high + y1) / 2 + 0.012, (z0 + z1) / 2 + 0.018], [x1, CHIN + y1, z1], [x1 - 0.020, CHIN + y1 - 0.010, z1 + 0.006]], w, raw=True, up=np.array([[0.4, 1.0, 0.1], [0.1, 1.0, 0.25], [-0.4, 1.0, 0.3], [-1.0, 0.45, 0.4], [-1.0, 0.1, 0.5], [-0.8, 0.5, 0.5]])[np.round(np.linspace(0, 5, 20)).astype(int)], skin=skin, **{**how, "n": 20, "belly": 0.45, "root": 0.5})
    # Before the brow: two that rise from the hairline, and one loose strand.
    h.blade([(22, 0.194, 0.004), (14, 0.216, 0.030), (-8, 0.216, 0.044), (-34, 0.176, 0.038), (-50, 0.128, 0.030), (-58, 0.112, 0.040)], 0.027, skin=0, **{**how, "n": 22, "belly": 0.45})
    h.blade([(4, 0.192, 0.004), (-6, 0.208, 0.026), (-28, 0.196, 0.034), (-48, 0.150, 0.026), (-60, 0.098, 0.030)], 0.022, skin=2, **{**how, "n": 20})
    h.blade([(16, 0.212, 0.026), (4, 0.200, 0.040), (-12, 0.160, 0.034), (-22, 0.122, 0.028), (-20, 0.104, 0.030)], 0.0080, skin=1, **{**how, "n": 18, "thick": 0.4, "sides": 6})
    # Along the brow a few locks of different length rise from behind the line.
    for i, (a, deep, far) in enumerate(((-30, 0.012, 1.0), (-14, 0.004, 1.3), (3, 0.013, 0.9), (17, 0.005, 1.2), (30, 0.004, 1.35), (41, 0.014, 0.9), (52, 0.006, 1.15))):
        low, m = float(hairline(abs(a))) + deep, 1 if a > 22 else -1
        h.blade([(a, low, 0.001), (a + m * 5 * far, low + 0.012 * far, 0.011), (a + m * 13 * far, low + 0.028 * far, 0.014), (a + m * 22 * far, low + 0.044 * far, 0.004)], 0.0140 * far, skin=(2, 0, 3, 1)[i % 4], **{**how, "root": 0.12, "belly": 0.45, "tip": 0.4, "n": 12, "sides": 6})
        h.made.pop()
    # Narrower ones over the joins behind and at the sides.
    for i, (a, turn, end) in enumerate(((116, 11, 0.076), (178, 10, 0.060), (238, 10, 0.080))):
        h.blade([(a - turn * 0.6, 0.200, 0.030), (a - turn * 0.3, 0.164, 0.036), (a, 0.122, 0.036), (a + turn, end, 0.052)], 0.0130, skin=(1, 3, 0)[i % 3], **{**how, "sides": 6})
    h.points(least=0.028, long=0.12).loose([
        ([(10, 0.218, 0.036), (-10, 0.206, 0.050), (-34, 0.160, 0.046), (-44, 0.116, 0.040)], 0.8),
        ([(120, 0.140, 0.036), (130, 0.096, 0.044), (142, 0.056, 0.058)], 0.8),
        ([(-124, 0.140, 0.036), (-132, 0.092, 0.046), (-142, 0.050, 0.058)], 0.8),
        ([(182, 0.070, 0.024), (184, 0.034, 0.034), (174, 0.004, 0.050)], 0.8),
    ], past="lean")
    return h
