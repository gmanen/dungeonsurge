"""Mirelle, who receives whoever comes to the adventurers' guild: a guild blue bodice over a cream blouse, gold on its edges, the
guild's star at the breast, and long fair hair that falls open over her shoulders and back.

She is seen across a counter from the eyes of whoever stands before it: head, breast, arms and hands count, the skirt hardly.
"""

import math

import numpy as np

import legwear
import planes
import relief
from body import CHIN, hand, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under, wedge
from hair import eased
from locks import SHOWS, Locks
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, lined, stitches, weave
from planes import U

BLUE, BLUE_DARK, BLUE_PALE, CREAM, GOLD, HOSE, SHOE = "#35609e", "#27477a", "#4f74a8", "#f3ead6", "#d3a344", "#5a5560", "#4a3530"
SHADE = (0.80, 0.77, 0.84)
WAIST, HEM = 1.050, 0.300
LEG, UP = 0.985, 0.95 * (0.985 - 1)


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    waist = np.exp(-(((y - 1.085) / 0.085) ** 2))[..., None]
    return (np.array([0.985, 1, 0.99]) - waist * np.array([0.125, 0, 0.060])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])
EAR = np.array([0.0810, CHIN + 0.0840, -0.0060])
JAW = planes.under_chin(planes.gracious)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.gracious, _wide, LEG, UP, hairline, breast=1.385)


def build(p, worn=False):
    """Slight shoulders: they and the arms sit closer to her neck."""
    q = _build(p, worn)
    x, y = np.abs(q[..., 0]), q[..., 1] - UP
    q[..., 0] -= np.sign(q[..., 0]) * 0.014 * smooth(0.090, 0.150, x) * smooth(1.20, 1.31, y)
    return q


# --- her figure ---------------------------------------------------------------------------------------------------


def bust(a, y):
    """How far the breast stands out, `a` in degrees."""
    down = np.where(y > 1.262, (y - 1.262) / 0.066, (1.262 - y) / 0.046)
    return 0.056 * np.exp(-(down**2)) * (np.exp(-(((a - 29) / 23) ** 2)) + np.exp(-(((a + 29) / 23) ** 2)))


def skin_at(a, y, off=0.0):
    return torso(np.asarray(a) * D, y, 0.004 + bust(np.asarray(a, float), np.asarray(y, float)) + off)


neckline = lambda a: np.interp(np.abs(a), [0, 14, 30, 48, 66, 90, 180], [1.270, 1.286, 1.306, 1.338, 1.376, 1.402, 1.408])
edge = lambda a: np.interp(np.abs(a), [0, 12, 30, 48, 62, 80, 110, 180], [1.230, 1.244, 1.266, 1.300, 1.348, 1.386, 1.396, 1.396])


def skin(s):
    """What the neckline leaves open: the collarbones and the upper breast."""
    a, y = np.meshgrid(np.linspace(-80, 80, 41), np.linspace(1.425, 1.245, 22))
    p = s.patch(420, 380, (2, 200))
    # One line between, and two short lines for the collarbones.
    relief.creased(p, [[(0.5, 0.67), (0.501, 0.80), (0.5, 1.0)]], 5, 0.7, 0.78)
    relief.creased(p, [[(0.40, 0.17), (0.32, 0.145), (0.24, 0.11)], [(0.60, 0.17), (0.68, 0.145), (0.76, 0.11)]], 5, 0.4, 0.84)
    first = len(s.part.chunks)
    s.part.grid(skin_at(a, y), p, trunk, away=np.stack([y[:, 0] * 0, y[:, 0], y[:, 0] * 0], 1))
    s.part.chunks[first][5] = 0.0


# --- clothes ------------------------------------------------------------------------------------------------------


def around(top, low, rows, cols, off):
    """Cloth all round her between two edges that change with the angle."""
    a, t = np.meshgrid(np.linspace(-180, 180, cols), np.linspace(0, 1, rows))
    y = top(a) + (low(a) - top(a)) * t
    q = torso(a * D, y, off(a, y, t))
    q[:, -1] = q[:, 0]
    return q, a, t, y


def blouse(s):
    q, a, t, y = around(neckline, lambda a: a * 0 + 1.18, 16, 121, lambda a, y, t: 0.0135 + bust(a, y) + 0.0024 * np.cos(a * 0.42) * smooth(0.55, 0.0, t))
    p = s.patch(760, 360, CREAM)
    weave(p, 3, 0.010)
    # Gathered into the neckline: real folds, and in every other one a fine warm line.
    for m in (-1, 1):
        for u in (0.0238, 0.0714, 0.1190, 0.1667):
            p.line([(0.5 + m * u, 0.05), (0.5 + m * (u + 0.003), 0.20)], 0.0011, "#d8c7ab")
    s.part.sheet(q, 0.004, p, trunk, away=np.stack([y.mean(1) * 0, y.mean(1), y.mean(1) * 0], 1), lining_patch=s.plain("#cfc3ae"), closed=True)
    # A narrow frill stands along the neckline, gathered on a drawn thread.
    b, k = np.meshgrid(np.linspace(-104, 104, 131), np.linspace(-0.4, 1, 6))
    wave = 0.0036 * np.cos(b * 0.42)
    at = neckline(b) + 0.017 * k
    g = torso(b * D, at, 0.016 + bust(b, neckline(b)) * (1 - 0.10 * np.maximum(k, 0)) + (0.004 + wave) * smooth(-0.1, 1, k))
    f = s.patch(900, 70, CREAM)
    f.rect(0, 0.62, 1, 0.68, "#e2d6bf")
    s.part.sheet(g, 0.0022, f, trunk, away=np.stack([k[:, 0] * 0, at.mean(1), k[:, 0] * 0], 1), lining_patch=s.plain("#cfc3ae"))


def bodice(s):
    low = lambda a: np.interp(np.abs(a), [0, 16, 60, 120, 180], [0.990, 1.022, 1.034, 1.030, 1.016])
    # Under the breast the cloth goes down straighter than she does.
    q, a, t, y = around(edge, low, 24, 73, lambda a, y, t: 0.021 - 0.005 * np.exp(-(((y - 1.090) / 0.045) ** 2)) + bust(a, np.maximum(y, 1.232)) * smooth(1.10, 1.235, y) + (0.018 + 0.012 * np.exp(-((a / 40) ** 2))) * smooth(1.075, 1.040, y))
    p = s.patch(1100, 560, BLUE)
    weave(p, 9, 0.016)
    u = lambda deg: (deg + 180) / 360
    # Taken in below the breast: a seam on each side, and the folds that pull from it.
    tone(p, [wedge(u(m * 34), 0.40, u(m * 24), 0.92, 0.030) for m in (-1, 1)] + [wedge(u(m * 62), 0.42, u(m * 66), 0.95, 0.034) for m in (-1, 1)], SHADE)
    seams = [[(u(m * 40), 0.0), (u(m * 31), 0.24), (u(m * 25), 0.50), (u(m * 21), 1.0)] for m in (-1, 1)]
    relief.creased(p, seams, 6, 1.1, 0.70)
    relief.creased(p, [[(u(m * c), v0), (u(m * (c + d)), v1)] for m in (-1, 1) for c, d, v0, v1 in ((37, 14, 0.36, 0.46), (31, 16, 0.46, 0.56), (52, 22, 0.55, 0.60))], 8, 1.0, 0.72)
    for m in (-1, 1):
        relief.seam(p, [(u(m * 62), 0.05), (u(m * 60), 0.45), (u(m * 63), 0.95)], BLUE_DARK, BLUE_PALE, m * 0.006)
    # A paler panel in front, its gold edges, and gold along the top and the foot.
    p.poly([(u(-9), 0.0), (u(9), 0.0), (u(6.5), 0.6), (u(5), 1.0), (u(-5), 1.0), (u(-6.5), 0.6)], BLUE_PALE)
    for m in (-1, 1):
        p.line([(u(m * 9.3), 0.0), (u(m * 6.8), 0.6), (u(m * 5.3), 1.0)], 0.0052, GOLD)
    p.rect(0, 0, 1, 0.040, GOLD).rect(0, 0.044, 1, 0.052, BLUE_DARK).rect(0, 0.962, 1, 1, GOLD)
    s.part.sheet(q, 0.006, p, trunk, away=np.stack([y.mean(1) * 0, y.mean(1), y.mean(1) * 0], 1), lining_patch=s.plain(BLUE_DARK), closed=True)
    brass = s.plain(GOLD, "metal")
    for yy in (1.190, 1.150, 1.110, 1.070):
        at, f = on_torso(0, yy, 0.028 + float(bust(0.0, max(yy, 1.232)) * smooth(1.10, 1.235, yy)))
        s.knob(at, f, 0.0072, brass, trunk)
    star(s, 1.222)


def star(s, y):
    """The guild's sign, a compass rose of eight points, as the clasp of her bodice."""
    at, f = on_torso(0, y, 0.030 + float(bust(0.0, y)))
    brass = s.plain(GOLD, "metal")
    n = 16
    b = np.arange(n + 1) * math.tau / n
    far = np.where(np.arange(n + 1) % 4 == 0, 0.030, np.where(np.arange(n + 1) % 2 == 0, 0.0195, 0.0085))
    ringed = lambda k, z: at + (np.sin(b) * far * k)[:, None] * f[0] + (np.cos(b) * far * k)[:, None] * f[1] + f[2] * z
    s.part.grid(np.stack([ringed(1.0, -0.004), ringed(1.0, 0.001), ringed(0.45, 0.0065), ringed(0.0, 0.0085)]), brass, trunk, away=at - f[2] * 0.02)
    s.part.blob(at + f[2] * 0.008, (0.0062, 0.0062, 0.0040), s.plain("#7fc3ee"), trunk, axes=f, n=6)


def sleeves(s):
    """Full to the forearm, gathered into a blue cuff with a gold edge."""
    m = s.part.mark()
    hand(s.part, s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.08 * v))
    x = np.concatenate([np.linspace(0.143, 0.30, 8), np.linspace(0.33, 0.560, 11)])
    p = s.patch(460, 560, CREAM)
    weave(p, 24, 0.010)
    relief.creased(p, [[(0.30, 0.02), (0.31, 0.16), (0.28, 0.32)], [(0.70, 0.02), (0.69, 0.18), (0.73, 0.33)], [(0.50, 0.03), (0.51, 0.13), (0.49, 0.24)], [(0.26, 0.52), (0.46, 0.57), (0.68, 0.53)], [(0.34, 0.96), (0.32, 0.80), (0.27, 0.66)], [(0.66, 0.96), (0.68, 0.82), (0.74, 0.68)], [(0.50, 0.98), (0.51, 0.86), (0.49, 0.76)]], 7, 1.0, 0.80)
    off = np.interp(x, [0.143, 0.19, 0.26, 0.38, 0.48, 0.535, 0.560], [0.004, 0.008, 0.011, 0.012, 0.027, 0.024, 0.008])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0062 * np.cos(7 * a + 1 + 4 * xx) * (smooth(0.40, 0.53, xx) + smooth(0.27, 0.16, xx)), drop=0.010 * smooth(0.38, 0.50, x) * smooth(0.562, 0.53, x))
    c = s.patch(300, 120, BLUE)
    weave(c, 26, 0.014)
    c.rect(0, 0, 1, 0.13, GOLD).rect(0, 0.87, 1, 1, GOLD)
    sleeve(s.part, np.array([0.548, 0.550, 0.556, 0.585, 0.606, 0.610, 0.609]), [0.002, 0.011, 0.0135, 0.0120, 0.0120, 0.0095, 0.002], c, cap=False)
    s.part.mirror(m)


def choker(s):
    c = s.plain(BLUE)
    s.collar(c, 1.4335, 1.4440, 0.0525, 0.0515, gap=0, thick=0.0022)
    at, f = on_torso(0, 1.431, 0.006)
    s.knob(at, f, 0.0052, s.plain(GOLD, "metal"), trunk)


FOLDS = ((-158, 0.020), (-122, 0.022), (-88, 0.020), (-52, 0.022), (-18, 0.016), (20, 0.018), (56, 0.022), (92, 0.020), (128, 0.022), (164, 0.018))


def skirt_at(a, t, off=0.0):
    d = (WAIST - HEM) * t
    half = curve([0, 0.08, 0.16, 0.6], [0.132, 0.166, 0.176, 0.178])(d) + 0.018 + 0.150 * d + off
    front = curve([0, 0.08, 0.16, 0.6], [0.092, 0.110, 0.116, 0.118])(d) + 0.004 + 0.016 * smooth(0.02, 0.10, d) + 0.170 * d + off
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.120, 0.128, 0.128])(d) + 0.018 + 0.230 * d + off
    dip = 0
    for k, (c, deep) in enumerate(FOLDS):
        gap = (a - c - 5 * t * (-1) ** k + 180) % 360 - 180
        dip = dip + deep * (np.exp(-((gap / 8) ** 2)) - 0.35 * np.exp(-(((np.abs(gap) - 15) / 7) ** 2)))
    dip = dip * smooth(0.04, 0.85, t)
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.15)
    return np.stack([x, WAIST - d, z], -1)


def skirt(s):
    a, t = np.meshgrid(np.linspace(-180, 180, 121), np.linspace(0, 1, 20))
    q = skirt_at(a, t)
    q[:, -1] = q[:, 0]
    k = s.patch(1300, 600, BLUE_DARK)
    weave(k, 5, 0.016)
    shade, ink = [], []
    for i, (c, deep) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 5 * (-1) ** i + 180) / 360
        shade.append(wedge(u0, 0.05, u1 + 0.004, 1.0, 2.2 * deep))
        ink.append([(u0, 0.06), ((u0 + u1) / 2, 0.5), (u1, 0.97)])
    tone(k, [*shade, under(0.07, 0.01, 4)], SHADE)
    relief.creased(k, ink, 9, 1.1, 0.66)
    k.rect(0, 0.925, 1, 0.940, GOLD).rect(0, 0.965, 1, 0.980, GOLD)
    s.part.sheet(q, 0.007, k, s.low, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=lined(s, "#1f355c", BLUE_DARK, (WAIST - 0.505) / (WAIST - HEM)), closed=True)


def outfit():
    from pack import Entry

    s = Suit("outfit:mirelle")
    s.low = s.drops(WAIST, 0.090, (0.505, 0.165), (0.625, -0.21), HEM, 80, shins=(60, 92), soft=0.11, sides=(40, 108), belt=0.135)
    for right in (False, True):
        m = s.part.mark()
        legwear.stocking(s, right, HOSE, top=0.45)
        legwear.only(s, m, right)
    legwear.each(s, legwear.footwear, SHOE, 0.110, off=0.009, heel=0.034)
    skin(s)
    blouse(s)
    skirt(s)
    bodice(s)
    sleeves(s)
    choker(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------


def on_back(a, y, off):
    """Where hair lies on her shoulders and back."""
    # Clear of the shoulders, or it would go through them when she turns her head.
    return torso(a * D, y, 0.030 + off + 0.020 * smooth(1.10, 1.38, y))


def hair():
    """Long and fair: from a side parting it runs over the head in broad soft locks and down her back to the waist; one fall comes
    forward over each shoulder. Two strands from the temples are drawn back and tied with a guild blue ribbon."""
    h = Locks("hair:mirelle", planes.gracious(), 17, base=199)
    at = lambda a, y, o: h.skin(a, y, o)[0]
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 11))
    rim = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33, 31, 27, 22, 15, 7, 4.6, 3.4])
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + rim * k, 1.5 - 1.1 * (k > 0.99))[0], h.picture(60, 60, base=180), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    spring = dict(stiff=4.6, gravity=0.18, drag=0.5, radius=0.02)
    rear = {c: eased(h.chain(f"back{i}", np.stack([at(c, 9, 7.0), *(on_back(c, y, 0.012) for y in (1.31, 1.22, 1.14, 1.06))]), rest=1, **spring)) for i, c in enumerate((142, 180, 218))}

    def fall(a, end, wide, lines, light, off, sway, base, start=41, dark=0.8, near=None):
        """One lock from the crown to the small of her back."""
        h.base = base
        head = [at(a * 0.94 if a < 180 else 360 - (360 - a) * 0.94, start, 1.6 + 0.3 * off), at(a, 34, 2.5 + 0.7 * off), at(a, 25, 3.7 + 0.8 * off), at(a, 15, 5.0 + off), at(a, 7, 9.0 + off)]
        mid = 180 + (a - 180) * 0.86
        down = np.linspace(1.385, end, 6)
        low = [on_back(mid + sway * math.sin(1.5 * i + 0.8), y, 0.010 + 0.0035 * off + (0.009, 0.006, 0.002, 0, 0, 0)[i]) for i, y in enumerate(down)]
        # It hangs from the shoulder in one line and does not follow every hollow of the back.
        way = np.stack([*head, *low])
        for _ in range(3):
            way[4:-1] = 0.5 * way[4:-1] + 0.25 * (way[3:-2] + way[5:])
        up = unit(way * [1, 0, 1] + [0, 0, 0.004])
        up[0] = unit(up[0] + [0, 1.6, 0])
        h.skins = [h.painted(wide / 0.0085, lines, light, dark)]
        near = near or min(rear, key=lambda c: abs(c - a))
        h.blade(way, wide, raw=True, up=spline(up, 40), weights=rear[near], n=44, root=0.62, belly=0.62, tip=0.03, thick=0.30, cup=0.22, fine=2.0, straight=(0, 1), sides=9)

    # The inside of it, in shade: one quiet surface over the nape, so that nobody looks through.
    b = np.linspace(128, 232, 17)
    rows = [at(b, v, o) for v, o in ((14, 3.0), (8, 5.5))] + [on_back(180 + (b - 180) * 0.97, y, 0.004) for y in np.linspace(1.395, 1.378, 3)]
    inside = np.stack(rows)
    h.part.sheet(inside, 0.003, h.picture(60, 60, base=150), "head", away=np.stack([inside[:, 0, 0] * 0, inside[..., 1].mean(1), inside[:, 0, 0] * 0], 1))
    # Underneath, darker, then the broad ones that lie on it.
    for a, end, sway in ((124, 1.13, 3), (138, 1.08, -4), (160, 1.06, 4), (182, 1.05, -4), (204, 1.07, -4), (226, 1.09, 4), (238, 1.13, 2)):
        # The middle ones swing with those that cover them, or they come through.
        fall(a, end, 0.042, 1, None, -0.6, sway, 184, near=180 if 150 < a < 210 else None)
    for a, end, wide, light, sway in ((124, 1.11, 0.044, (0.17, 0.03), 4), (150, 1.055, 0.044, (0.20, 0.028), -5), (174, 1.030, 0.046, None, 4), (196, 1.045, 0.046, (0.20, 0.028), 4), (218, 1.075, 0.044, None, -4), (240, 1.110, 0.044, (0.21, 0.028), 3)):
        fall(a, end, wide, 2, light, 1.3 + 0.9 * (sway > 0), sway, 199)

    # Forward over each shoulder and down beside the breast; on her left it is longer.
    h.base = 199
    lies = lambda a, y, o: skin_at(a, y, 0.020 + o)
    for m, d in ((1, 0.0), (-1, 0.055)):
        side = lambda v: np.asarray(v) * [m, 1, 1]
        spine = [at(105 * m, 16, 6.2), side([0.106, 1.452, -0.004]), side(lies(58, 1.350, 0.018)), side(lies(47, 1.27 + 0.3 * d, 0.014)), side(lies(42, 1.150 + d, 0.030))]
        w = h.chain(f"fore{(m + 1) // 2}", spine, rest=1, stiff=6.0, gravity=0.25, drag=0.55, radius=0.012)
        for j, (da, off, wide, end, light) in enumerate(((2, 0.000, 0.036, 1.120, None), (12, 0.008, 0.031, 1.160, (0.24, 0.032)), (-7, 0.010, 0.029, 1.145, (0.25, 0.03)))):
            wob = 0.006 * (-1) ** j
            way = np.stack([at((84 + 0.7 * da) * m, 40.6, 1.6), at((98 + da) * m, 33, 2.7), at((108 + da) * m, 24, 4.0 + 80 * off), at((111 + da) * m, 14, 6.2 + 80 * off), at((103 + da) * m, 5, 10.6 + 80 * off),
                            side([0.111 + off, 1.416 + off, 0.004 + 0.0014 * -da]), side(lies(60 + da, 1.352, 0.020 + off)), side(lies(49 + da + 90 * wob, 1.290, 0.017 + off)), side(lies(45 + da - 90 * wob, 1.225, 0.014 + off)), side(lies(43 + da * 0.6, end + d, 0.022 + off))])
            up = unit(way * [1, 0, 1] + [0, 0, 0.02])
            up[0] = unit(up[0] + [0, 1.4, 0])
            up[5] = unit(up[5] + [0, 0.7, 0])
            h.skins = [h.painted(3.4, 1, light, 0.8)]
            h.blade(way, wide, raw=True, up=spline(up, 36), weights=w, n=44, root=0.60, belly=0.64, tip=0.03, thick=0.36, cup=0.2, fine=2.0, straight=(0, 1), sides=9)

    # Drawn back from the temples, twisted a little, to the ribbon.
    for m in (-1, 1):
        for i, (dy, o, wide) in enumerate(((0.0, 5.6, 1.9), (2.6, 6.0, 1.7))):
            h.lock([(48, 38 + 0.4 * dy, 2.0), (64, 34.5 + dy, 3.7), (88, 31.0 + dy, o - 0.6), (116, 28.0 + dy * 0.8, o + 0.6), (146, 25.4 + dy * 0.5, o + 0.6), (176, 24.0 + dy * 0.2, o)], wide, h.painted(wide, 2, (0.42, 0.045) if i else None, 0.7), m, belly=0.45, root=0.55, tip=2.4, whorl=False)
    ribbon(h)

    # The crown: the roots of all of them close over one small swell.
    top = float(h.skin(0, 41.6, 0)[0][1])
    a, e = np.meshgrid(np.linspace(0, TAU, 25), np.linspace(1.57, -0.55, 8))
    crown = h.picture(240, 100, lines=[([(c, 0.12), (c + 0.02, 0.45), (c + 0.05, 0.85)], 2, 0.75) for c in (0.15, 0.62, 1.10, 1.55)])
    wide = 10.5 * U * np.cos(e)
    h.part.grid(np.stack([wide * np.sin(a), top + 0.001 + 3.6 * U * np.sin(e), wide * np.cos(a) - 0.004], -1), crown, "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
    h._light(h.part.chunks[-1])
    h.part.chunks[-1][5] = 0.0  # no line round it: the locks rise out of it

    # The fringe: from a parting over her left eye, long to her right, soft ends beside the eyes.
    for path, wide, lines, light in [
        ([(5, 41, 1.7), (-1.5, 37.4, 3.6), (-8.4, 32.4, 4.6), (-13.4, 26.6, 4.6), (-16.4, 20.4, 4.3), (-17.4, 14.6, 3.8)], 3.0, 2, (0.40, 0.05)),
        ([(5, 41, 1.7), (0.8, 37.0, 3.7), (-5.0, 32.0, 4.7), (-10.0, 27.2, 4.4), (-13.8, 22.2, 3.7)], 2.7, 2, (0.44, 0.05)),
        ([(6, 41, 1.7), (3.0, 36.6, 3.7), (-1.0, 31.8, 4.6), (-5.4, 27.6, 4.2), (-9.4, 24.2, 3.3)], 2.3, 1, None),
        ([(6, 41, 1.6), (5.0, 36.4, 3.5), (2.6, 31.4, 4.2), (-0.8, 27.8, 3.8), (-4.0, 25.6, 3.0)], 1.5, 1, None),
        ([(8, 41, 1.7), (11.6, 36.8, 3.8), (14.4, 31.0, 4.7), (16.6, 25.0, 4.6), (17.4, 18.4, 4.0), (17.0, 13.0, 3.4)], 2.9, 2, (0.40, 0.05)),
        ([(7, 41, 1.7), (9.2, 36.4, 3.7), (11.8, 31.0, 4.5), (14.0, 26.4, 4.1), (15.4, 22.4, 3.4)], 2.0, 1, None),
        ([(7, 41, 1.6), (7.0, 36.2, 3.4), (8.0, 31.2, 4.0), (10.4, 27.6, 3.3)], 1.2, 1, None),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light), front=True)
    # At each temple one that covers the edge of the forehead, and before the ear a longer one that frames the cheek.
    for m in (-1, 1):
        d = 0.0 if m < 0 else 1.8
        h.lock([(42, 38, 1.8), (50, 33.5, 4.4), (59, 28, 5.2), (66, 22, 5.0), (70, 16.4 + d, 4.2), (66, 12.4 + d, 3.2)], 1.9, h.painted(1.9, 1), m, belly=0.45, cols=5, whorl=False)
        h.lock([(64, 38, 1.8), (71, 32, 4.2), (76, 25, 4.8), (79, 16, 5.0), (78, 7, 5.0), (73, 0.5 + d, 4.8), (67, -4.5 + d, 5.8)], 1.8, h.painted(1.8, 2, (0.34, 0.045), 0.6), m, belly=0.42, rows=20, whorl=False)
    return h


def ribbon(h):
    """A bow of guild blue at the back of her head, over the two strands."""
    foot, out = (v for v in h.skin(180, 24.0, 7.6))
    blue, dark = (h.part.atlas.patch(60, 60).fill(c) for c in (BLUE, BLUE_DARK))
    side, up = np.array([1.0, 0, 0]), unit(np.cross(out, [1.0, 0, 0]))
    up = up * np.sign(up[1])
    h.part.blob(foot + out * 0.006, (0.011, 0.012, 0.009), blue, "head", axes=np.stack([side, up, out]), square=(0.7, 0.7), n=7)
    for m in (-1, 1):
        loop = spline([foot + out * 0.004, foot + side * 0.030 * m + up * 0.020 + out * 0.014, foot + side * 0.060 * m + up * 0.008 + out * 0.008, foot + side * 0.032 * m - up * 0.012 + out * 0.012, foot + out * 0.006], 15)
        h.part.tube(loop, np.interp(np.linspace(0, 1, 15), [0, 0.25, 0.75, 1], [0.008, 0.0165, 0.0165, 0.008]), blue, "head", sides=7, flat=0.28, up=up)
        t = np.linspace(0, 1, 9)
        line = foot + out * 0.006 + side * (m * (0.006 + 0.030 * t))[:, None] - np.array([0, 1.0, 0]) * (0.135 * t)[:, None] + out * (0.010 * np.sin(2.6 * t))[:, None]
        h.part.tube(line, np.interp(t, [0, 0.2, 1], [0.006, 0.012, 0.015]), blue if m > 0 else dark, "head", sides=7, flat=0.18, up=side)
