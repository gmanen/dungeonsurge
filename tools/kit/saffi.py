"""Saffi, who takes the bets at the adventurers' guild as well as the names: brown skin, teal eyes, and dark hair in heavy waves to her
shoulder blades, its upper half drawn back to a ribbon in guild blue. She has only a head here: she wears the guild's uniform (`uniform.py`).
"""

import math

import numpy as np

import heroes
import planes
from body import CHIN, torso
from hair import eased
from herohair import Wig, cord
from mesh import TAU, smooth, spline, unit
from planes import U

D = math.pi / 180
RIBBON, RIBBON_DARK, GOLD = "#35609e", "#27477a", "#d9ab4a"

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.daring, 0.0010, ends=(70, 20), climb=0.40)
build = heroes.fitted(planes.daring, 0.0)  # onto the neck that the shared clothes are made for
bare = heroes.bare


def surface(a, h):
    return planes.daring().surface(a, h)


def on_back(a, y, off):
    """Where hair lies on her back and shoulders, clear of the braces."""
    return torso(a * D, y, 0.027 + off + 0.012 * smooth(1.10, 1.38, y) + 0.023 * smooth(20, 48, np.abs(np.asarray(a, float) - 180)) * smooth(1.24, 1.34, y))


def hair():
    h = Wig("saffi", 23, [33, 31.5, 28, 23, 17, 9, 6, 4.6], base=200, ground=176, head=planes.daring())
    at = lambda a, y, o: h.skin(a, y, o)[0]
    spring = dict(stiff=4.8, gravity=0.18, drag=0.5, radius=0.006)
    rear = {c: eased(h.chain(f"back{i}", np.stack([at(c, 9, 7.0), *(on_back(180 + (c - 180) * 0.8, y, 0.016) for y in (1.31, 1.25, 1.19))]), rest=1, **spring)) for i, c in enumerate((148, 180, 212))}

    def fall(a, end, wide, lines, light, off, phase, base, start=24, dark=0.8, deep=1.0):
        """One heavy wave from under the upper half down to her shoulder blades; its end turns out."""
        h.base = base
        head = [at(a, start, 2.2 + 0.5 * off), at(a, 18, 4.0 + 0.9 * off), at(a, 12, 5.4 + off), at(a, 6, 7.4 + off)]
        mid = 180 + (a - 180) * 0.80
        down = np.linspace(1.392, end, 6)
        low = [on_back(mid, y, 0.009 + 0.0036 * off + (0.009, 0.006, 0.003, 0.002, 0.004, 0.010)[i]) for i, y in enumerate(down)]
        way = np.stack([*head, *low])
        for _ in range(3):  # it hangs over the collar in one line and does not follow the hollow of the neck
            way[2:-1] = 0.5 * way[2:-1] + 0.25 * (way[1:-2] + way[3:])
        way = spline(way, 30)
        t = np.linspace(0, 1, 30)
        side = unit(np.cross([0, 1.0, 0], way * [1, 0, 1]))
        way = way + side * (0.0115 * deep * np.sin(13.5 * t + phase) * smooth(0.12, 0.40, t))[:, None] + unit(way * [1, 0, 1]) * (0.0050 * np.cos(13.5 * t + phase) * smooth(0.25, 0.5, t))[:, None]
        up = unit(way * [1, 0, 1] + [0, 0, 0.004])
        up[0] = unit(up[0] + [0, 1.0, 0])
        h.skins = [h.painted(wide / 0.0085, lines, light, dark)]
        near = min(rear, key=lambda c: abs(c - a))
        h.blade(way, wide, raw=True, up=up, weights=rear[near], n=40, root=0.55, belly=0.60, tip=0.03, thick=0.34, cup=0.24, fine=2.0, straight=(0, 1), sides=9)

    # Its inside, in shade, so that nobody looks through.
    b = np.linspace(108, 252, 19)
    rows = [at(b, v, o) for v, o in ((16, 3.0), (8, 5.8))] + [on_back(180 + (b - 180) * 0.80, y, 0.006) for y in np.linspace(1.388, 1.350, 4)]
    inside = np.stack(rows)
    for _ in range(2):
        inside[1:-1] = 0.5 * inside[1:-1] + 0.25 * (inside[:-2] + inside[2:])
    h.part.sheet(inside, 0.003, h.picture(60, 60, base=150), "head", away=np.stack([inside[:, 0, 0] * 0, inside[..., 1].mean(1), inside[:, 0, 0] * 0], 1))
    for a, end, ph in ((118, 1.285, 0.4), (138, 1.245, 1.9), (160, 1.225, 0.2), (182, 1.215, 2.2), (204, 1.225, 0.8), (224, 1.250, 2.6), (242, 1.290, 1.1)):
        fall(a, end, 0.034, 1, None, 0.0, ph, 174)
    for a, end, wide, light, ph in ((112, 1.300, 0.027, None, 2.8), (128, 1.262, 0.031, (0.30, 0.035), 0.9), (150, 1.222, 0.033, None, 2.5), (172, 1.205, 0.034, (0.33, 0.030), 0.3), (194, 1.215, 0.033, None, 2.0), (214, 1.236, 0.031, (0.29, 0.034), 0.0), (234, 1.268, 0.030, None, 1.6), (249, 1.305, 0.026, (0.30, 0.03), 2.9)):
        fall(a, end, wide, 2, light, 1.6 + 0.8 * math.sin(3 * a), ph, 200)

    # The upper half goes back over the ears and the crown to the ribbon.
    h.base = 200
    knot = h.skin(180, 32.5, 4.8)[0]
    for m in (-1, 1):
        for a, y, off, w, light in ((150, 20.5, 2.6, 3.2, 0), (124, 20.5, 2.8, 3.2, 1), (100, 22.5, 3.0, 3.1, 0), (78, 25.5, 3.1, 3.1, 1), (64, 30.0, 3.2, 3.0, 0)):
            u = h.rng.uniform(-0.4, 0.4)
            h.put([(a, y, 0.8), (a + (180 - a) * 0.28, y + (32.5 - y) * 0.40 + u, off + 0.7), (a + (180 - a) * 0.66, 32.5 - (32.5 - y) * 0.18, off + 1.3), (179, 32.5, off + 1.6)], w, 2, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.7, belly=0.45, tip=2.4)
    for x, w, off, light in ((0.80, 0.030, 3.0, None), (-0.80, 0.030, 3.0, (0.36, 0.045)), (0.54, 0.034, 3.6, (0.36, 0.045)), (-0.52, 0.034, 3.6, None), (0.28, 0.034, 4.1, None), (-0.24, 0.034, 4.1, (0.38, 0.045)), (0.02, 0.032, 4.4, None)):
        h.swept([(x, 32 + 12 * abs(x), 0.8), (x * 1.02, 52 + 8 * abs(x), off * 0.95), (x * 0.9, 84, off), (x * 0.55, 118, off), (x * 0.10, 146, 3.4)], w * 1.12, light, 2, n=20, root=0.7, belly=0.4, tip=0.3, thick=0.20)

    # A short full tail above the ribbon, each lock with a curl of its own.
    spine = spline([knot, knot + [0, 0.022, -0.028], knot + [0, 0.012, -0.066], knot + [0, -0.045, -0.088], knot + [0, -0.115, -0.080]], 5)
    w = h.chain("tail", spine, stiff=5.0, gravity=0.3, drag=0.5, radius=0.018)
    fine = spline(spine, 28)
    for b, off, long, wd, lines, light in ((0, 0.0, 0.92, 0.030, 2, None), (2.2, 0.016, 0.92, 0.024, 2, (0.30, 0.05)), (4.1, 0.016, 1.0, 0.024, 2, None), (0.0, 0.017, 0.80, 0.022, 1, (0.34, 0.05)), (3.14, 0.018, 0.86, 0.023, 2, (0.30, 0.05)), (1.2, 0.017, 0.74, 0.018, 1, None), (5.1, 0.017, 0.78, 0.018, 1, None)):
        s = np.linspace(0, long, 28)
        way = np.stack([np.interp(s, np.linspace(0, 1, 28), fine[:, j]) for j in range(3)], 1)
        side = np.array([1.0, 0, 0])
        back = unit(np.cross(unit(np.gradient(way, axis=0)), side))
        swell = off * np.interp(s, [0, 0.12, 0.5, 1], [0.3, 1.0, 1.4, 1.1])
        way = way + (side * math.sin(b) - back * math.cos(b)) * swell[:, None] + side * (0.010 * np.sin(9 * s + b) * smooth(0.2, 0.6, s))[:, None]
        h.skins = [h.painted(2.8, lines, light, 0.8)]
        h.blade(way, wd, raw=True, up=spline(-back + [0, 0.05, 0], 28), weights=w, root=0.62, belly=0.42, tip=0.02, thick=0.6, cup=0.2, fine=1.6, n=28, straight=(0, 1), sides=9)
    # As thick as a thumb where it leaves her head, or it would seem to hang on a thread.
    k = np.linspace(0, 0.30, 8)
    core = np.stack([np.interp(k, np.linspace(0, 1, 28), fine[:, j]) for j in range(3)], 1)
    core[0] = knot - unit(core[1] - knot) * 0.014
    h.part.tube(core, np.interp(k, [0, 0.10, 0.30], [0.022, 0.0165, 0.020]), h.picture(60, 60, base=186), w, sides=9)
    cord(h, knot + [0, 0.006, -0.006], unit(np.array([0, 0.5, -1.0])), 0.0175, 3, RIBBON)
    ribbon(h, knot)

    # In front: from a parting over her left brow one great wave across the forehead to her right and down past the cheek.
    lie = dict(whorl=False, root=0.62, belly=0.38, tip=1.15)
    for path, wd, lines, light in (
        ([(4.6, 40.0, 3.4), (-2.6, 38.4, 4.6), (-10.0, 34.0, 5.2), (-15.4, 28.0, 5.2), (-17.8, 21.0, 4.9), (-18.4, 13.4, 4.8), (-17.0, 6.4, 4.6)], 2.9, 2, (0.36, 0.05)),
        ([(4.6, 39.4, 3.0), (0.6, 37.2, 4.2), (-5.4, 33.0, 4.6), (-11.4, 28.4, 4.5), (-16.0, 23.4, 4.0)], 2.8, 2, (0.42, 0.045)),
        ([(4.8, 38.6, 2.6), (3.0, 35.4, 3.7), (-1.0, 31.6, 3.8), (-6.4, 28.2, 3.5), (-11.0, 25.6, 3.0)], 2.0, 1, None),
        ([(5.4, 40.0, 3.3), (9.6, 37.4, 4.5), (13.8, 32.6, 4.9), (16.6, 27.0, 4.6), (17.6, 21.6, 4.0)], 2.5, 2, (0.40, 0.05)),
        ([(5.4, 39.2, 2.8), (7.2, 36.0, 3.9), (10.6, 31.8, 4.1), (14.0, 28.0, 3.5)], 2.0, 1, None),
    ):
        h.put(path, wd, lines, light, 0.8, front=True, **lie)
    # A long wave before her right ear down to the collar; on her left only a thin one, so that the ear and its ring are seen.
    h.put([(-60, 34, 1.6), (-72, 29, 4.0), (-80, 22, 5.2), (-78, 15, 5.0), (-83, 8, 5.4), (-78, 1.5, 5.6), (-80, -4.5, 6.6)], 2.2, 2, (0.34, 0.045), 0.7, whorl=False, root=0.55, belly=0.45, tip=1.2, rows=22)
    h.put([(58, 33, 1.4), (66, 28, 3.4), (71, 21, 3.8), (69, 14, 3.4), (73, 7.5, 3.6)], 1.15, 1, None, 0.6, whorl=False, root=0.5, belly=0.42, tip=1.1, rows=18)
    hoops(h)
    return h


def ribbon(h, knot, colours=(RIBBON, RIBBON_DARK), big=1.0):
    """A bow, for her of guild blue, over the knot, wide enough to be seen past her head from the front."""
    out = unit(np.array([0, 0.75, -0.66]))
    side = np.array([1.0, 0, 0])
    up = unit(np.cross(out, side))
    up = up * np.sign(up[1])
    foot = knot + out * 0.021
    blue, dark = (h.part.atlas.patch(60, 60).fill(c) for c in colours)
    h.part.blob(foot + out * 0.004, (0.011, 0.013, 0.010), blue, "head", axes=np.stack([side, up, out]), square=(0.7, 0.7), n=7)
    for m in (-1, 1):
        loop = spline([foot, *(foot + big * v for v in (side * 0.034 * m + up * 0.024 + out * 0.010, side * 0.070 * m + up * 0.014 + out * 0.004, side * 0.038 * m - up * 0.012 + out * 0.006)), foot], 15)
        h.part.tube(loop, np.interp(np.linspace(0, 1, 15), [0, 0.25, 0.75, 1], [0.008, 0.019 * big, 0.019 * big, 0.008]), blue, "head", sides=7, flat=0.28, up=up)
        t = np.linspace(0, 1, 9)
        line = foot + side * (m * (0.006 + 0.052 * t))[:, None] - np.array([0, 1.0, 0]) * (0.070 * t)[:, None] + np.array([0, 0, -1.0]) * (0.020 * np.sin(2.6 * t))[:, None]
        h.part.tube(line, np.interp(t, [0, 0.2, 1], [0.006, 0.012, 0.014]), dark, "head", sides=7, flat=0.18, up=out)


def hoops(h):
    """A small ring of gold through each lobe."""
    gold = h.part.atlas.patch(40, 40).fill(GOLD)
    a = np.linspace(0, TAU, 17)[:-1]
    for m in (-1, 1):
        mid = np.array([m * (EAR[0] + 0.0030), EAR[1] - 0.0400, EAR[2] + 0.0080])
        h.part.tube(mid + np.stack([m * 0.10 * 0.0105 * np.sin(a), 0.0115 * np.cos(a), 0.0105 * np.sin(a)], 1), 0.0019, gold, "head", loop=True, up=(m, 0, 0), sides=6)
