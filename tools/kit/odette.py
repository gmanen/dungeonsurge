"""Odette, whose forms are always in order at the adventurers' guild: grey eyes, and blue-black hair as straight as a ruler. A fringe cut
level over the brows, a long lock before each ear, all the rest in one low tail down her back, held by a clasp of gold. She has only
a head here: she wears the guild's uniform (`uniform.py`)."""

import math

import numpy as np

import heroes
import planes
from body import CHIN, torso
from hair import eased
from herohair import Wig
from locks import angle as h_angle
from mesh import TAU, smooth, spline, unit

D = math.pi / 180
GOLD, GOLD_DARK = "#d9ab4a", "#a87a2c"

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.exact, 0.0011, ends=(70, 20), climb=0.40)
build = heroes.fitted(planes.exact, 0.0)  # onto the neck that the shared clothes are made for
bare = heroes.bare
KNOT = (170, 6.5)  # where the tail is held: a little to her left


def surface(a, h):
    return planes.exact().surface(a, h)


def hair():
    h = Wig("odette", 47, [33, 31.5, 28, 23, 19.5, 11, 7, 5.4], base=200, ground=184, head=planes.exact())
    a0, y0 = KNOT
    # From the crown straight down and together at the clasp.
    for a, w, off, light in ((-84, 3.6, 3.0, 0), (-108, 3.8, 3.4, 1), (-132, 3.8, 3.2, 0), (-156, 3.8, 3.5, 1), (180, 3.8, 3.2, 0), (156, 3.8, 3.5, 1), (132, 3.8, 3.2, 0), (108, 3.8, 3.4, 1), (84, 3.6, 3.0, 0)):
        b = a % 360
        to = lambda k: b + (a0 - b) * k
        h.put([(b, 41, 1.6), (b, 35, off), (to(0.06), 28, off + 1.0), (to(0.30), 19, off + 0.9), (to(0.72), 10.5, off + 0.8), (to(0.99), y0, off + 0.6)], w, 1, (0.36, 0.050) if light else None, 0.6, belly=0.55, tip=2.4, rows=18)
    # Over the ears, from the temples back to it.
    for m in (-1, 1):
        for y, top, w, off in ((23.5, 29.0, 2.6, 2.7), (27.0, 33.0, 2.8, 3.2)):
            goal = a0 if m > 0 else a0 - 360
            to = lambda k, a: a + (goal - a) * k
            h.put([(m * 56, top, 1.0), (m * 74, y + 2.5, off), (m * 96, y - 0.5, off + 0.6), (to(0.38, m * 104), y - 7.0, off + 0.8), (to(0.75, m * 104), 9.5, off + 1.0), (goal, y0 + 0.3, off + 0.8)], w, 1, None, 0.6, whorl=False, root=0.6, belly=0.5, tip=2.2, rows=17)
    # The nape, combed up to it.
    for a, w in ((138, 3.0), (222, 3.0), (160, 2.8), (200, 2.8)):
        low = float(np.interp(min(a, 360 - a), [100, 136, 180], [12.0, 7.0, 4.6]))
        h.put([(a, low, 0.5), ((a + a0) / 2, (low + y0) / 2 + 0.6, 2.0), (a0, y0, 3.0)], w, 0, None, 0.6, whorl=False, root=0.75, belly=0.4, tip=2.4, rows=8)
    # The hairline itself, from behind each ear.
    for m, goal in ((1, a0), (-1, a0 - 360)):
        d = 0.7 if m < 0 else 0.0  # it is further to the clasp on her right, and hangs lower
        h.put([(m * 101, 20.5, 1.2), (m * 107, 15.0 - d, 3.4), (m * 117, 11.0 - 1.5 * d, 4.0), (goal * 0.55 + m * 118 * 0.45, 8.0 - d, 3.8), (goal, y0, 3.4)], 2.2, 1, None, 0.6, whorl=False, root=0.6, belly=0.45, tip=2.2, rows=15)
        h.put([(m * 100, 23.0, 1.6), (m * 110, 17.5, 3.0), (m * 124, 13.0, 3.5), (goal * 0.6 + m * 124 * 0.4, 9.6, 3.5), (goal, y0 + 0.4, 3.2)], 2.6, 1, None, 0.6, whorl=False, root=0.7, belly=0.45, tip=2.2, rows=15)
    tail(h)
    # Under the root of the lock before the ear, so that nobody looks in between.
    for m in (-1, 1):
        for a, o in ((44, 2.8), (60, 3.2)):
            h.put([(m * a * 0.8, 40.8, 1.6), (m * a, 37.0, 3.4), (m * (a + 4), 31.0, o + 0.9), (m * (a + 12), 26.0, o + 0.4), (m * (a + 20), 23.5, 1.6)], 3.4, 1, None, 0.6, belly=0.5, tip=2.0)

    # The fringe: broad pieces, each cut off straight; no two of them quite at one height.
    h.cap(10.0, 3.4)
    x = np.linspace(-15.4, 15.4, 15)
    h.sheet(np.stack([[h_angle(v) for v in x], 20.2 + 0.35 * (np.arange(15) % 2), 3.2 - 0.02 * np.abs(x)], 1), h.picture(300, 300), near=1.0, mid=3.9, per=3, bulge=0.2)
    cut = dict(front=True, belly=0.55, tip=9.0, bulge=0.8)
    for x, low, w, off, light in ((-13.6, 19.6, 2.5, 4.0, 0), (13.6, 19.8, 2.5, 4.0, 0), (-9.6, 20.4, 2.6, 4.4, 1), (9.7, 20.2, 2.6, 4.4, 1), (-5.0, 20.0, 2.7, 4.7, 0), (4.9, 20.6, 2.7, 4.7, 0), (-0.1, 20.2, 2.8, 4.9, 1)):
        h.put([(x * 0.10, 41, 1.8), (x * 0.62, 37.4, 4.4), (x * 0.94, 32.0, off), (x * 1.02, 26.0, off - 0.3), (x, low, off - 1.0)], w, 1, (0.44, 0.045) if light else None, 0.5, **cut)
    # A lock before each ear, down to the collar, and cut there as straight.
    for m, end in ((-1, -5.6), (1, -5.0)):
        h.put([(m * 58, 37, 1.6), (m * 68, 32, 4.0), (m * 74, 24, 4.6), (m * 75, 14, 4.6), (m * 73, 4, 5.4), (m * 72, end, 6.2)], 2.3, 2, (0.30, 0.045), 0.6, whorl=False, root=0.6, belly=0.45, tip=10.0, rows=22, bulge=0.9)
        h.put([(m * 66, 33, 1.6), (m * 80, 28, 3.6), (m * 85, 20, 4.2), (m * 84, 10, 4.6), (m * 81, end + 3.2, 5.4)], 1.3, 1, None, 0.6, whorl=False, root=0.6, belly=0.45, tip=9.0, rows=18)
    return h


def tail(h):
    """One straight fall from the clasp to the small of her back."""
    knot = h.skin(*KNOT, 4.6)[0]
    on = lambda y, off: torso(174 * D, y, 0.034 + off + 0.012 * smooth(1.10, 1.38, y))
    points = np.stack([knot, knot + [0.001, -0.032, -0.024], knot + [0.002, -0.070, -0.040], on(1.355, 0.018), on(1.285, 0.013), on(1.21, 0.012), on(1.12, 0.014), on(1.02, 0.018)])
    w = eased(h.chain("tail", points, rest=1, stiff=9.0, gravity=0.7, drag=0.55, radius=0.014))
    start = knot + unit(knot - points[1]) * 0.016
    n = 34
    line = spline(np.vstack([start, points]), n)
    for _ in range(14):  # from the clasp to the back in one long curve, without a shoulder
        line[4:-1] = 0.5 * line[4:-1] + 0.25 * (line[3:-2] + line[5:])
    t = np.linspace(0, 1, n)
    side = np.array([1.0, 0, 0])
    back = unit(np.cross(side, unit(np.gradient(line, axis=0))))
    back = back * np.sign(-back[:, 2:3])
    broad = np.interp(t, [0, 0.08, 0.20, 0.36, 0.55, 0.78, 1], [0.36, 0.38, 0.50, 0.74, 0.96, 1.0, 0.70])
    for across, off, long, wd, light in ((-0.020, 0.0, 0.97, 0.024, None), (0.020, 0.0, 0.95, 0.024, None), (0.0, 0.002, 1.0, 0.028, None), (-0.027, 0.006, 0.90, 0.017, (0.32, 0.035)), (0.012, 0.010, 0.96, 0.021, (0.34, 0.035)), (0.031, 0.005, 0.87, 0.016, None), (-0.009, 0.011, 0.92, 0.018, None)):
        k = np.linspace(0, long, n)
        pick = lambda q: np.stack([np.interp(k, t, q[:, j]) for j in range(3)], 1)
        o = np.interp(k, t, broad)[:, None]
        way = pick(line) + side * across * o + pick(back) * off * np.minimum(o * 1.4, 1)
        h.skins = [h.painted(3.0, 2, light, 0.6)]
        h.blade(way, wd, raw=True, up=pick(back), weights=w, root=0.34, belly=0.58, tip=0.05, thick=0.50, cup=0.22, fine=4.5, n=n, straight=(0, 1), sides=8)
    # The clasp: a broad ring with a rim at each end.
    i = 2
    ahead = unit(line[i + 1] - line[i - 1])
    u1 = side
    u2 = unit(np.cross(ahead, u1))
    at = knot + ahead * 0.010
    a = np.linspace(0, TAU, 19)[:-1]
    oval = lambda d, r: at + ahead * d + np.cos(a)[:, None] * u1 * (0.0195 + r) + np.sin(a)[:, None] * u2 * (0.0160 + r)
    gold, dark = (h.part.atlas.patch(60, 40).fill(c) for c in (GOLD, GOLD_DARK))
    for d, r, thick, stuff in ((-0.009, 0.0016, 0.0030, gold), (0.009, 0.0016, 0.0030, gold), (-0.003, 0, 0.0046, gold), (0.003, 0, 0.0046, dark)):
        h.part.tube(oval(d, r), thick, stuff, "head", loop=True, up=ahead, sides=6)
