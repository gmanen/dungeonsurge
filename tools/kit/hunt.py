"""Armour of leather for a master of the hunt, a rare find: worn by the player's own characters.

Dark red hide, shaped over a form until leaves stand out of it, and silver on every edge. The waist is laid round with three
bands whose lower ends are cut into waves; long leaves of hide lie over a coat of the player's blue that parts before and falls to
the knees. The left shoulder, which is turned to the prey, has three plates, the right one two, and one of those is newer.
"""

import math

import numpy as np

import hale
import legwear
import pleats
import relief
import starter
from body import SHOULDER, angles, arm_radius, arm_z, on_torso, ring, sleeve, trunk
from drawn import tone, under, wedge
from hide import sleeves
from mesh import METALS, curve, smooth, spline, unit
from outfits import D, stitches, weave
from starter import BELT, BLUE, BLUE_DARK, BLUE_SHADE

OX, OX_DARK, OX_LIGHT, OX_NEW, SEAM = "#874c3f", "#553236", "#a3634a", "#94694c", "#c9a27c"
SILVER, SILVER_LOW = "#c3c9d4", "#8f96a6"
TROUSERS, BOOT, BOOT_DARK = "#454354", "#4d3a45", "#392b38"
WARM = (0.68, 0.60, 0.68)
SAPPHIRE = "#3f86c8"
METALS.update((SILVER, SILVER_LOW))
HEM = 0.500  # of the two tails behind

FOLDS = ((-150, 0.030, 0.02, 1, 6), (-118, 0.020, 0.25, 1, -5), (-84, 0.026, 0.05, 1, 6), (-50, 0.018, 0.30, 1, -4), (50, 0.018, 0.30, 1, 4), (84, 0.026, 0.05, 1, -6), (118, 0.020, 0.25, 1, 5), (150, 0.030, 0.02, 1, -6), (180, 0.024, 0.10, 1, 0))


def hide(s, w, h, colour, seed):
    p = s.patch(w, h, colour)
    weave(p, seed, 0.024)
    return p


def leaf(root, way, long, wide):
    """A leaf's outline and its middle, from its root in a direction (degrees, 0 to the right, 90 up), in shares of a square patch."""
    c, n = np.array([math.cos(way * D), -math.sin(way * D)]), np.array([math.sin(way * D), math.cos(way * D)])
    t = np.linspace(0, 1, 9)
    w = wide * np.sin(math.pi * t**0.8) ** 0.9
    r = np.asarray(root, float)
    side = [r + c * long * k + n * j for k, j in zip(t, w)]
    other = [r + c * long * k - n * j for k, j in zip(t, w)]
    return side, other, [r + c * long * k for k in (0.05, 0.5, 0.92)]


def leaves(p, branches, wide=0.010, high=3.2, tall=None):
    """Branches beaten out of the hide from behind: a stem, and leaves along it on both sides, each with its rib."""
    from PIL import Image, ImageDraw, ImageFilter

    k = p.w / p.h
    on = Image.new("L", (p.w, p.h), 0)
    pen = ImageDraw.Draw(on)
    ribs, edges = [], []
    for way, places in branches:
        line = spline(np.array(way, float), 40)
        step = np.gradient(line, axis=0) * [1, 1 / k]
        for a, b in zip(line, line[1:]):
            pen.line([(a[0] * p.w, a[1] * p.h), (b[0] * p.w, b[1] * p.h)], fill=255, width=round(wide * p.w))
        for t, m, long in places:
            i = round(t * 39)
            run = math.degrees(math.atan2(-step[i, 1], step[i, 0]))
            one, two, rib = leaf([line[i, 0], line[i, 1] / k], run + 42 * m, long, long * 0.24)
            ring_ = [(x * p.w, y * k * p.h) for x, y in one + two[::-1]]
            pen.polygon(ring_, fill=255)
            ribs.append([(x, y * k) for x, y in rib])
            edges.append([(x, y * k) for x, y in one])
    hard = np.asarray(on.filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    soft = np.asarray(on.filter(ImageFilter.GaussianBlur(4.0)), np.float32) / 255
    round_ = np.asarray(on.filter(ImageFilter.GaussianBlur(9.0)), np.float32) / 255
    p.emboss(lambda u, v: high * (0.5 * soft + 0.7 * hard * round_))
    p.shade(1 + 0.34 * hard - 0.42 * np.clip(round_ * 1.5 - hard, 0, 1))
    relief.engraved(p, ribs, 0.30 * wide, 1.5, 0.62)
    return p


PULLS = [([(-104, 0.34), (-116, 0.56), (-122, 0.80)], 0.008, 0.018), ([(104, 0.34), (116, 0.56), (122, 0.80)], 0.008, 0.018), ([(166, 0.40), (170, 0.60), (166, 0.84)], 0.006, 0.016)]
top = lambda a: 1.394 - 0.040 * np.exp(-((a / 16) ** 2)) - 0.040 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))


def body(s):
    p = hide(s, 1200, 420, OX, 5)
    lo, out = 1.150, lambda a, t: 0.028 + 0.010 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.56) / 0.34) ** 2))
    tone(p, [under(0.80, 0.02, 3)], WARM)
    relief.creased(p, [[((c + 180) / 360, v) for c, v in w] for w, _, _ in PULLS], 9, 1.0, 0.66)
    for m in (-1, 1):  # a branch on each side of the breast, and one on each shoulder blade
        x = lambda d: 0.5 + m * d
        leaves(p, [([(x(0.020), 0.86), (x(0.050), 0.62), (x(0.102), 0.44), (x(0.128), 0.20)], [(0.16, -m, 0.050), (0.30, m, 0.056), (0.44, -m, 0.058), (0.58, m, 0.054), (0.72, -m, 0.050), (0.84, m, 0.044), (0.98, 0, 0.044)])], 0.0068)
        y = lambda d: (0.0 if m > 0 else 1.0) + m * d
        leaves(p, [([(y(0.030), 0.80), (y(0.052), 0.52), (y(0.096), 0.26)], [(0.2, -m, 0.046), (0.40, m, 0.050), (0.60, -m, 0.048), (0.80, m, 0.042), (0.98, 0, 0.042)])], 0.0064)
    for u in (0.253, 0.747):
        relief.creased(p, [[(u, 0.0), (u + 0.003, 0.5), (u, 1.0)]], 9, 1.4, 0.60)
        for m in (-1, 1):
            stitches(p, [(u + m * 0.009, 0.05), (u + m * 0.009, 0.95)], SEAM, 0.0024, 16)
    s.wrap(lo, top, lambda a, t: out(a, t) - relief.creases(a, t, PULLS, 0.24), p, rows=18, cols=81, thick=0.009, lining=s.plain(OX_DARK))
    silver = s.plain(SILVER, "metal")
    # The neck's edge, before: behind, the collar covers it, and it would end in the open between that and the shoulder. So it goes in at the top of each shoulder.
    a = np.linspace(-122, 122, 49)
    s.part.tube(np.array([on_torso(b * D, float(top(b)), 0.031 - 0.020 * float(smooth(112, 122, abs(b))))[0] for b in a]), 0.0042, silver, trunk, sides=6)
    # Three bands round the waist, each over the next, their lower ends cut into waves.
    # The highest rises to a point before and behind.
    peak = lambda c: 0.034 * np.exp(-np.abs(c) / 26) + 0.026 * np.exp(-(180 - np.abs(c)) / 26)
    for k, (hi, low, off, colour) in enumerate(((1.092, 1.018, 0.022, OX_DARK), (1.146, 1.062, 0.029, OX_LIGHT), (1.186, 1.112, 0.037, OX))):
        b = hide(s, 1000, 110, colour, 11 + k)
        n = 14
        wave = lambda c, k=k: 0.016 * np.abs(np.cos((c + 180 * (k % 2) / n) * D * n / 2)) ** 0.75
        if k == 2:
            b.rect(0, 0, 1, 0.13, OX_LIGHT)
        relief.creased(b, [[(0, 0.15), (0.5, 0.15), (1, 0.15)]], 6, 1.2, 0.62)
        relief.studs(b, [((i + (0.5 if k % 2 == 0 else 0.0)) / n % 1.0, 0.56) for i in range(n)], 0.0085, 2.6, SILVER)
        q = s.wrap(lambda c: low - wave(c) + 0.016, (lambda c: hi + peak(c)) if k == 2 else hi, lambda c, t: off + 0.011 * t + 0.006 * np.exp(-((c / 55) ** 2)), b, rows=5 if k == 2 else 4, cols=99, thick=0.007, lining=s.plain(OX_DARK))
        s.part.tube(q[-1][:-1], 0.0034, silver, trunk, sides=5, loop=True)
    # A stone in silver holds it at the neck.
    at, f = on_torso(0, 1.332, 0.041)
    s.gem(at, f, 0.0165, s.plain(SAPPHIRE, "gem"), silver, trunk)
    for m in (-1, 1):
        w = [on_torso(m * b * D, y, 0.0400) for b, y in ((6, 1.336), (13, 1.352), (22, 1.366))]
        s.part.tube(spline(np.array([c for c, _ in w]), 9), np.linspace(0.0062, 0.0026, 9), silver, trunk, sides=6, up=(0, 0, 1))
        s.part.tube(spline(np.array([on_torso(m * b * D, y, 0.0405)[0] for b, y in ((6, 1.326), (12, 1.322), (17, 1.330))]), 7), np.linspace(0.0050, 0.0020, 7), silver, trunk, sides=6, up=(0, 0, 1))


def coat_at(a, d, out=0.0):
    half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.164, 0.174, 0.180])(d) + 0.020 + 0.150 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.092, 0.106, 0.114, 0.116])(d) + 0.020 + 0.120 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.116, 0.124, 0.124])(d) + 0.020 + 0.210 * d
    x, z = ring(a * D, half + out, front + out, rear + out, 2.15)
    return np.stack([x, BELT - d, z], -1)


def coat(s):
    lo, hi = 20, 340
    a, t = np.linspace(lo, hi, 97), np.linspace(0, 1, 18)
    aa, tt = np.meshgrid(a, t)
    turn = np.where(aa > 180, aa - 360, aa)
    ahead = np.minimum(aa, 360 - aa)
    # Behind it falls in two tails, and before it is cut away to both sides.
    long = (BELT - HEM) * (0.78 + 0.22 * smooth(70, 146, ahead) - 0.17 * np.exp(-(((180 - ahead) / 15) ** 2))) * pleats.hem(aa, 1.0, 0.012, FOLDS)
    away = aa + np.where(aa < 180, 1, -1) * 13 * tt**1.6 * np.exp(-(((ahead - 20) / 34) ** 2))
    # The tails' ends are flatter, or their folds would lie in the floor when somebody sits on it.
    flat = 1 - 0.7 * smooth(135, 160, ahead) * smooth(0.45, 0.9, tt)
    q = coat_at(away, long * tt, -pleats.dips(turn, tt, FOLDS) * flat)
    p = s.patch(1400, 560, BLUE)
    weave(p, 7, 0.010)
    at = lambda c, v, lean: ((c + lean * v) % 360 - lo) / (hi - lo)
    ways = [[(at(c, v, lean), v) for v in np.linspace(max(0.03, start), 0.97, 7)] for c, _, start, _, lean in FOLDS]
    tone(p, [*(wedge(w[0][0], w[0][1], w[-1][0], 1.0, 0.032) for w in ways), under(0.30, 0.02, 4)], BLUE_SHADE)
    relief.creased(p, ways, 9, 1.0, 0.66)
    s.part.sheet(q, 0.007, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(BLUE_DARK), as_one=True)
    face = relief.Surface(q, np.array([0.0, 0.8, 0.0]))
    relief.braid(s.part, face, relief.hemmed(face, 0.038), relief.vine(s.patch(300, 150, OX_DARK), OX_DARK, SILVER), s.low, s.plain(SILVER, "metal"), tile=0.095, step=0.030, r=0.0036)


def hanging(s, mid, half, long, off, colour, seed, new=False):
    """One long leaf of hide that hangs from the belt over the coat, its rib and its edge raised."""
    u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 12))
    shape = np.sqrt(np.clip(1 - np.clip((t - 0.55) / 0.45, 0, 1) ** 1.7, 0.0, 1)) * (0.80 + 0.20 * np.sin(math.pi * np.clip(t / 0.9, 0, 1)))
    a = mid + half * u * shape
    q = coat_at(a, long * t, off + 0.006 * (1 - np.abs(u)) * smooth(0.02, 0.3, t) + 0.004 * smooth(0.6, 1, t))
    p = hide(s, 260, 420, colour, seed)
    tone(p, [under(0.10, 0.012, 2)], WARM)
    relief.fluted(p, [[(0.5, 0.97), (0.5, 0.08)]], 0.030, 2.6)
    ribs = [[(0.5, v), (0.5 + m * 0.20, v - 0.075), (0.5 + m * 0.36, v - 0.19)] for v in (0.40, 0.58, 0.76, 0.92) for m in (-1, 1)]
    relief.creased(p, ribs, 8, 1.4, 0.60)
    if new:
        relief.darned(p, (0.20, 0.36), (0.62, 0.54), SEAM, 6, 0.050, 0.014)
    s.part.sheet(q, 0.007, p, s.low, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(OX_DARK))
    edge = np.concatenate([q[1:-1, 0], q[-1, 5:6], q[-2:0:-1, -1]])
    s.part.tube(edge, 0.0036 if mid ** 2 < 140 ** 2 else 0.0050, s.plain(SILVER, "metal"), s.low, sides=4)


def shirt_end(s):
    """The end of the shirt, where the coat parts."""
    a, t = np.linspace(-44, 44, 23), np.linspace(0, 1, 9)
    aa, tt = np.meshgrid(a, t)
    p = s.patch(420, 260, BLUE_DARK)
    weave(p, 17, 0.012)
    ways = [([(x, v) for v in (0.05, 0.5, 0.9)]) for x in (0.22, 0.40, 0.58, 0.78)]
    relief.creased(p, ways, 9, 1.0, 0.66)
    stitches(p, [(0.01, 0.93), (0.99, 0.93)], SILVER_LOW, 0.0050, 26)
    lie = 0.006 * np.cos(aa * D * 16) * smooth(0, 0.6, tt)
    q = coat_at(aa, (0.185 - 0.03 * np.cos(aa * D * 3.4)) * tt, -0.010 + lie)
    s.part.sheet(q, 0.005, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(BLUE_DARK), as_one=True)


def skirts(s):
    shirt_end(s)
    coat(s)
    for m in (1, -1):
        for k, (mid, half, long, off, colour) in enumerate(((104, 20, 0.225, 0.014, OX_DARK), (151, 21, 0.270, 0.020, OX_LIGHT), (42, 20, 0.300, 0.026, OX), (82, 20, 0.275, 0.026, OX), (122, 19, 0.245, 0.026, OX))):
            hanging(s, m * mid, half, long, off, colour, 31 + k, new=m < 0 and k == 2)


def arms(s):
    sleeves(s)
    silver = s.plain(SILVER, "metal")
    m = s.part.mark()
    b = hide(s, 520, 360, OX, 61)
    leaves(b, [([(0.50, 0.90), (0.49, 0.50), (0.50, 0.16)], [(0.12, 1, 0.13), (0.24, -1, 0.13), (0.42, 1, 0.13), (0.54, -1, 0.13), (0.72, 1, 0.11), (0.82, -1, 0.11), (0.98, 0, 0.10)])], 0.018, 3.0)
    relief.creased(b, [[(0, v), (0.5, v), (1, v)] for v in (0.09, 0.92)], 6, 1.3, 0.60)
    lo, hi = 0.440, 0.604
    x = np.concatenate([[lo], np.linspace(lo, hi, 10), [hi]])
    # It flares over the elbow.
    r = np.interp(x, [lo, 0.462, 0.50, 0.56, hi], [0.039, 0.030, 0.025, 0.018, 0.0195])
    sleeve(s.part, x, r - np.r_[0.007, np.zeros(10), 0.006], b, cap=False)
    t = angles(21)[:-1]
    o = np.stack([t * 0, np.cos(t), np.sin(t)], 1)
    for xk, off, wide in ((lo + 0.002, 0.0385, 0.0044), (hi - 0.002, 0.0205, 0.0040)):
        c = np.array([xk, SHOULDER[1], float(arm_z(np.array(xk)))])
        s.part.tube(c + o * (float(arm_radius(np.array(xk))) + off), wide, silver, "leftLowerArm", sides=6, loop=True, up=(1, 0, 0))
    for xk, off in ((0.486, 0.0285), (0.574, 0.0210)):
        rad = float(arm_radius(np.array(xk))) + off
        c = np.array([xk, SHOULDER[1], float(arm_z(np.array(xk)))])
        s.band(c + o * rad, o, 0.014, 0.0035, s.plain(OX_DARK), "leftLowerArm", loop=True)
        d = np.array([0, math.cos(0.6), math.sin(0.6)])
        s.buckle(c + d * (rad + 0.003), (np.array([0, -math.sin(0.6), math.cos(0.6)]), np.array([1.0, 0, 0]), d), 0.0085, 0.0105, silver, "leftLowerArm", 0.0026)
    s.part.mirror(m)


def shoulder_plate(s, w, h, colour, seed, big):
    p = hide(s, w, h, colour, seed)
    if big:
        leaves(p, [([(0.5, 0.90), (0.5, 0.52), (0.5, 0.18)], [(0.10, 1, 0.13), (0.10, -1, 0.13), (0.36, 1, 0.14), (0.36, -1, 0.14), (0.62, 1, 0.12), (0.62, -1, 0.12), (0.98, 0, 0.10)])], 0.013, 3.2)
    else:
        relief.creased(p, [[(0.03, 0.70), (0.5, 0.74), (0.97, 0.70)]], 7, 1.3, 0.60)
        stitches(p, [(0.03, 0.62), (0.5, 0.66), (0.97, 0.62)], SEAM, 0.0046, 26)
    return p


def shoulders(s):
    for right in (False, True):
        m = s.part.mark()
        lames = ((0.098, 80, 142, 60, 78), (0.113, 46, 112, 66, 69)) if not right else ((0.095, 58, 110, 62, 75),)
        for k, (r, start, end, side, follow) in enumerate(lames):
            points, centre = hale.plate(s, shoulder_plate(s, 520, 230, OX_NEW if right else (OX_DARK, OX)[k], 71 + k, False), r, start, end, side, flare=0.07, seed=3.0 + k, follow=follow, edge=SILVER, point=10)
            hale.rivets(s, points, centre, ((7, 3), (7, 21)), r=0.0060, follow=follow)
        big = 0.128 if not right else 0.107
        points, centre = hale.plate(s, shoulder_plate(s, 640, 430, OX_LIGHT if not right else OX, 73 + right, True), big, -24, 76 if not right else 72, 70, flare=0.06, point=11, seed=5.0 + right, follow=60, edge=SILVER)
        hale.rivets(s, points, centre, ((2, 2), (2, 22)), r=0.0075, follow=60)
        # The edge towards the neck stands up and has silver too.
        # Its ends sink in between the leaf and the vest.
        k = np.linspace(-1, 1, len(points[0]))[:, None]
        s.rim(points[0] + unit(centre - points[0]) * 0.022 * smooth(0.55, 1.0, np.abs(k)), 0.0042, s.plain(SILVER, "metal"), s.follower(60), loop=False, up=(1, 0.4, 0))
        legwear.only(s, m, right)


def collar(s):
    c = s.patch(420, 90, BLUE)
    weave(c, 31, 0.012)
    tone(c, [[(0, 0.66), (0.5, 0.58), (1, 0.66), (1, 1), (0, 1)]], BLUE_SHADE)
    s.collar(c, lo=1.360, hi=1.438, r0=0.084, r1=0.073, gap=9, thick=0.006, lining=s.plain(BLUE_DARK))
    h = hide(s, 460, 100, OX_DARK, 33)
    relief.creased(h, [[(0.02, 0.24), (0.5, 0.24), (0.98, 0.24)]], 6, 1.2, 0.60)
    q = s.collar(h, lo=1.358, hi=1.424, r0=0.097, r1=0.092, gap=34, thick=0.006, flare=0.004, lining=s.plain(OX_DARK))
    s.part.tube(np.concatenate([q[:0:-1, 0], q[0], q[1:, -1]]), 0.0036, s.plain(SILVER, "metal"), lambda v: {"chest": 1 - 0.6 * smooth(1.40, 1.45, v[:, 1]), "neck": 0.6 * smooth(1.40, 1.45, v[:, 1])}, sides=5)
    u = s.patch(300, 60, BLUE_DARK)
    s.wrap(1.340, lambda a: 1.414 - 0.050 * np.exp(-((a / 16) ** 2)), 0.007, u, rows=6, cols=49)


def belt(s):
    b = s.patch(900, 90, OX_DARK)
    weave(b, 3, 0.02)
    relief.tooled(b, SILVER_LOW, 0.12, 80)
    s.belt(BELT, 0.056, 0.008, 0.046, b)
    silver = s.plain(SILVER, "metal")
    at, f = on_torso(-3 * D, BELT, 0.056)
    a = np.linspace(0, 2 * math.pi, 21)[:-1]
    s.part.blob(at, (0.034, 0.034, 0.0050), s.plain(OX), trunk, axes=f, n=10)
    s.part.tube([at + f[0] * math.cos(k) * 0.0345 + f[1] * math.sin(k) * 0.0345 + f[2] * 0.002 for k in a], 0.0050, silver, trunk, sides=6, up=f[2], loop=True)
    s.gem(at + f[2] * 0.005, f, 0.0145, s.plain(SAPPHIRE, "gem"), silver, trunk, tall=1.0)
    for k in range(4):
        w = (k * 90 + 45) * D
        c, d = at + f[2] * 0.006, f[0] * math.cos(w) + f[1] * math.sin(w)
        s.part.tube([c + d * 0.017, c + d * 0.031], [0.0040, 0.0022], silver, trunk, sides=5, up=f[2])
    for x in (-38, 40, 152, 208):
        q, g = on_torso(x * D, BELT, 0.0545)
        s.part.blob(q, (0.012, 0.018, 0.0050), silver, trunk, axes=g, n=8)
    s.pouch(-66, BELT - 0.050, 0.066, (0.040, 0.046, 0.024), s.plain(OX_NEW), silver, tilt=0.06)


def lower(s):
    high = 0.445
    legwear.tucked(s, TROUSERS, high, loose=0.6, bulge=0.7, thread="#6c6a80")
    legwear.each(s, legwear.footwear, BOOT, high, off=0.011, sole="#241b1c", heel=0.026, cap=BOOT_DARK, counter=BOOT_DARK, strap=OX_DARK, clasp=s.plain(SILVER, "metal"), garters=(0.330, 0.215), cuff=(OX, 0.060), flare=0.010, peak=0.030, thread="#a5835c")


STRAP = (OX_NEW, OX_DARK, SILVER, SEAM)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    body(s)
    collar(s)
    belt(s)


def outfit(s):
    s.low = s.drops(BELT, 0.090, (0.68, 0.17), (0.76, -0.145), HEM, 74, sides=(40, 108), shared=True)
    lower(s)
    arms(s)
    body(s)
    skirts(s)
    shoulders(s)
    collar(s)
    belt(s)
    starter.frog(s)
