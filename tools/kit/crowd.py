"""Heads of the people one passes in the street: six ages and builds that every town outfit fits, each a head, its ears, a face and
hair of one name. They are seen small and by the dozen, so they are lighter than the cast: half the net, short strands left out, and an
outline that tells age and sex from above. Skin, hair and eyes are dyes, for one head serves many people.

Three have the shape of a head the player may choose (`heroes.py`), three their own; none has that of a companion.
"""

from functools import lru_cache

import numpy as np

import body
import heroes
import planes
from beards import Beard
from body import CHIN
from herohair import SHORT, Wig, cord, parted
from locks import SHOWS
from mesh import TAU, spline, unit
from planes import U


@lru_cache
def granny():
    """Past seventy: a round skull, cheeks that have sunk and lie soft along the jaw, a small chin, a nose that has gone on growing."""
    jaw = (1.6, 2.9, 3.9, 5.5, 6.9, 8.5, 10.0, 10.8, 11.2, 11.9, 12.8)
    front = [(0, 10.5), (0.4, 11.9), (1.0, 12.7), (2.0, 13.1), (3.6, 13.2), (6, 13.7), (9, 14.4), (12, 14.4), (15, 13.6)]
    nose = [(10.0, 0), (10.9, 0.7), (11.8, 1.9), (12.6, 2.75), (13.4, 2.8), (14.6, 2.3), (16.2, 1.6), (18.2, 1.0), (20.2, 0.4), (22.4, 0)]
    return heroes.head(jaw, front, 13.8, mouth=7.2, nose=13.0, round=1.90, rise=0.8, cheek=(5.0, 11.0), nosed=nose, breadth=1.5)


@lru_cache
def heavy():
    """A man of fifty who eats well: the jaw as wide as the skull, a second round under a broad chin, a short thick nose."""
    jaw = (4.0, 5.6, 6.8, 8.5, 10.1, 11.9, 13.4, 14.0, 14.3, 14.4, 14.3)
    front = [(0, 10.2), (0.4, 11.7), (1.0, 12.6), (2.0, 13.2), (3.6, 13.4), (6, 14.1), (9, 14.8), (12, 14.8), (15, 14.0)]
    nose = [(10.8, 0), (11.6, 0.8), (12.3, 2.1), (13.0, 2.9), (13.8, 3.0), (14.8, 2.5), (16.4, 1.7), (18.2, 1.1), (20, 0.5), (22, 0)]
    return heroes.head(jaw, front, 14.4, mouth=7.5, nose=13.4, round=2.05, rise=0.4, cheek=(5.0, 11.0), nosed=nose, breadth=1.65)


@lru_cache
def matron():
    """A woman of forty-five: full cheeks over a round, settled jaw, a straight nose."""
    jaw = (2.0, 3.5, 4.6, 6.3, 7.9, 9.8, 11.8, 12.8, 13.3, 13.6, 13.7)
    front = [(0, 10.7), (0.4, 12.1), (1.0, 12.8), (2.0, 13.3), (3.6, 13.6), (6, 14.2), (9, 14.7), (12, 14.6), (15, 13.6)]
    nose = [(9.8, 0), (11.0, 0.45), (11.9, 1.35), (12.6, 2.35), (13.2, 2.65), (14.1, 2.30), (15.4, 1.70), (17.2, 1.10), (19.4, 0.5), (22, 0)]
    return heroes.head(jaw, front, 13.7, mouth=7.2, nose=13.0, round=1.92, rise=0.8, nosed=nose)


# The head, how much of a grown man's neck it has, and how high over the chin its hair begins: ahead, at the temples.
PEOPLE = {
    "elder": (heroes.severe, 0.75, 0.196),
    "granny": (granny, 0.10, 0.172),
    "heavy": (heavy, 1.60, 0.180),
    "matron": (matron, 0.35, 0.200),
    "lad": (heroes.boyish, 0.35, 0.172),
    "lass": (heroes.tender, 0.0, 0.172),
}
NET = 41  # points round a head: the cast has 65


class Plain(Wig):
    """Hair in fewer, broader pieces."""

    def put(self, path, w, lines=1, light=None, dark=0.8, s=1, **o):
        return super().put(path, w, lines, light, dark, s, **{"rows": 9, "cols": 5, **o})

    def swept(self, way, wide, light=None, lines=1, dark=0.8, n=12, **o):
        return super().swept(way, wide, light, lines, dark, n, **{"sides": 6, **o})


def moustache(b, high=10.3, out=30, end=4.0, w=1.9):
    b.locks([([(-2 * m, high, 0.4), (out * 0.33, high, 1.1), (out * 0.72, high - 2.0, 1.5), (out, end + (0.6 if m > 0 else 0), 2.6)], w, 1, (0.40, 0.05), m) for m in (1, -1)])


def white_beard():
    """Thin on top and combed straight back, full at the sides; the beard is the larger half of it, down on the chest."""
    h = Plain("elder", 51, [36.5, 34.5, 29.0, 21, 19, 11, 6.5, 5.0], base=206, ground=182, head=heroes.severe())
    for m in (-1, 1):
        for a, y, w, o in ((62, 30.5, 2.8, 1.6), (72, 27.0, 2.8, 2.4)):
            h.put([(a - 4, y, 0.6), (a + 18, y + 0.4, o + 0.8), (a + 44, y - 2.6, o + 1.4), (a + 68, y - 8.0, o + 1.6)], w, 1, None, 0.7, m, whorl=False, root=0.6, tip=1.2)
        h.put([(70, 29, 1.4), (78, 23, 2.4), (82, 17, 2.1), (82, 10.5, 1.6)], 2.6, 1, None, 0.5, m, whorl=False, root=0.9)
    for a, end, w, light in ((180, 5.5, 5.2, 1), (146, 6.5, 5.0, 0), (-146, 5.8, 5.0, 0), (114, 13.0, 4.6, 1), (-114, 13.8, 4.6, 1)):
        h.put([(a, 41, 0.9), (a, 33, 2.4), (a, (32 + end) / 2, 3.0), (a * 0.98, end, 2.6)], w, 1, (0.40, 0.05) if light else None, tip=1.6, belly=0.6)
    h.cap(9.0, 0.9)
    for x, dx, w, rise, light in ((0.66, 0.08, 0.042, 2.4, None), (-0.66, -0.08, 0.042, 2.4, None), (0.34, 0.06, 0.044, 2.5, (0.40, 0.05)), (-0.36, -0.06, 0.044, 2.4, None), (0.0, 0.02, 0.044, 2.6, (0.42, 0.05))):
        h.swept([(x, 37 + 14 * abs(x), 0.3), (x, 54 + 8 * abs(x), rise * 0.8), (x + 0.4 * dx, 84, rise), (x + dx, 132, rise * 0.8)], w, light, root=0.6, belly=0.42, thick=0.34)
    h.fringe(200, ((0.4, 34.6, 2.0), (-4.2, 36.2, 2.0), (4.8, 35.6, 2.0), (-8.6, 35.8, 2.0), (9.2, 36.4, 1.9), (-12.0, 32.6, 1.9), (12.4, 33.2, 1.9)))
    b = Beard(h, lambda y: 1.0, narrow=0.12)
    hem = [(-97, 10.5, 0.1), (-78, 3.0, 0), (-60, -0.6, 0.6), (-42, -4.4, 0), (-22, -10.5, 0.6), (-7, -8.0, 0), (8, -13.6, 0.5), (26, -6.0, 0), (44, -7.4, 0.8), (60, 0.0, 0), (76, 1.0, 0.6), (86, 6.0, 0), (97, 10.5, 0.1)]
    top = [(0, 6.0), (9, 6.0), (18, 7.0), (30, 8.8), (44, 9.4), (58, 10.6), (70, 13.6), (80, 18.6), (98, 21.0)]
    b.row(top, hem, [(0, 0.1), (0.14, 1.2), (0.4, 2.6), (0.7, 2.9), (1, 1.6)], base=204, light=0.46, seed=3, per=3, rows=10)
    moustache(b, end=3.0, out=34)
    return h


def knot(h, at, r, turns=1.6):
    """Hair wound into a ball: its strands run round it like the lines on a snail."""
    phi, k = np.meshgrid(np.linspace(0, TAU, 19), np.linspace(0, 1, 9))
    e = 1.0 + 0.055 * np.cos(4 * phi + turns * TAU * k) * np.sin(np.pi * k)
    up, side = unit(np.array([0, 0.55, -1.0])), np.array([1.0, 0, 0])
    fore = np.cross(side, up)
    ring, high = np.sin(np.pi * k) * e, -np.cos(np.pi * k) * 0.86
    p = at + r * ((ring * np.cos(phi))[..., None] * side + (ring * np.sin(phi))[..., None] * fore + high[..., None] * up)
    lines = [([(2 * ((c - turns * t) % 1), t) for t in np.linspace(a, a + 0.12, 4)], 5, 0.55) for c in np.arange(0, 1, 0.25) for a in np.arange(0.08, 0.86, 0.13) if ((c - turns * a) % 1) > turns * 0.13]
    h.part.grid(p, h.picture(300, 220, (), lines), "head", (0, 0, SHOWS, 1), away=at)
    h._light(h.part.chunks[-1])


def bun():
    """All of it drawn up from the face and the neck to a knot high at the back; one strand at the temple got away."""
    h = Plain("granny", 52, [33, 31.5, 28, 23, 19.5, 11, 7, 5.4], base=206, ground=188, head=granny())
    to = 36
    for m in (-1, 1):
        for a, y, off, w, light in ((166, 6.0, 1.4, 4.4, 1), (132, 10.0, 1.6, 4.4, 0), (100, 21.5, 2.0, 3.8, 1), (74, 25.5, 2.4, 3.6, 0)):
            h.put([(a, y, 0.5), (a + (180 - a) * 0.25, y + (to - y) * 0.45, off + 0.6), (a + (180 - a) * 0.62, to - (to - y) * 0.18, off + 1.2), (179, to, off + 1.4)], w, 1, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.75, tip=2.4)
    for x, w, off, light in ((0.74, 0.040, 2.6, None), (-0.74, 0.040, 2.6, None), (0.38, 0.044, 3.2, (0.36, 0.045)), (-0.38, 0.044, 3.2, None), (0.0, 0.042, 3.5, (0.36, 0.045))):
        h.swept([(x, 30 + 12 * abs(x), 0.5), (x * 1.02, 50 + 8 * abs(x), off * 0.9), (x * 0.9, 82, off), (x * 0.5, 114, off), (x * 0.10, 136, 2.6)], w, light, root=0.75, tip=0.3, thick=0.36)
    h.put([(62, 31, 1.2), (69, 25, 2.6), (72, 18, 2.2), (70, 11.5, 1.8)], 1.1, 0, None, 0.5, 1, whorl=False, root=0.5)
    c = h.over(0, 122, 6.2)
    knot(h, c, 0.050)
    return h


def side_parted():
    """Short, parted at the side and laid flat, grey or not; broad whiskers before the ears and a moustache."""
    h = Plain("heavy", 53, [33.0, 32.0, 28, 21, 19, 10, 6.0, 4.6], base=200, ground=184, head=heavy())
    h.fringe(188, ((-13.4, 31.4, 1.9), (-10.0, 32.6, 2.2), (-5.6, 33.0, 2.3), (-0.8, 33.2, 2.3), (4.0, 33.4, 2.2), (8.6, 33.0, 2.2), (12.6, 32.0, 2.0), (15.0, 28.4, 1.8), (-15.2, 28.4, 1.8)))
    h.nape(((172, 5.4, 4.0), (144, 7.0, 4.0), (116, 12.6, 3.6)))
    for m in (-1, 1):
        h.put([(68, 30, 0.9), (76, 23, 1.3), (79, 16, 1.3), (77, 9.4, 0.9)], 2.5, 1, None, 0.4, m, whorl=False, root=0.9, belly=0.6, tip=2.4, bulge=0.6)
        h.put([(62, 30.5, 0.5), (82, 30.5, 1.3), (108, 28.0, 1.7), (134, 22.0, 1.6)], 3.6, 1, None, 0.7, m, whorl=False, root=0.6, tip=1.4)
    for a, end in ((180, 13), (142, 15), (-142, 14.4)):
        h.put([(a, 41, 1.4), (a, 35, 2.6), (a, (34 + end) / 2, 2.8), (a * 0.98, end, 2.2)], 5.2, 1, (0.40, 0.05) if a > 0 else None, tip=1.6, belly=0.6)
    h.cap(9.5, 1.5)
    # From the parting on his left over to the right, and a short part down the left.
    for x0, x1, a0, a1, w, light in ((0.34, -0.84, 47, 62, 0.040, None), (0.36, -0.76, 60, 84, 0.042, (0.42, 0.05)), (0.36, -0.66, 86, 112, 0.042, None)):
        h.swept([(x0, a0, 0.8), (x0 * 0.4 + x1 * 0.2, a0 + 2, 2.7), (x1 * 0.6, (a0 + a1) / 2, 2.7), (x1, a1, 1.4)], w, light, 2, root=0.6, belly=0.5, thick=0.34)
    for a0, w in ((52, 0.030), (78, 0.034), (104, 0.034)):
        h.swept([(0.32, a0, 0.8), (0.52, a0 + 3, 2.0), (0.74, a0 + 8, 1.8), (0.90, a0 + 14, 1.1)], w, None, root=0.6, belly=0.5, thick=0.34)
    moustache(Beard(h, lambda y: 1.0), high=10.4, out=25, end=6.6, w=1.8)
    return h


def shoulder_long():
    """Parted in the middle and tucked back over the ears, down to the shoulder, where the ends turn out a little."""
    h = Plain("matron", 54, [38.5, 33.5, 27, 22, 14, 7.5, 6.0, 5.2], base=202, ground=190, head=matron())
    h.fall((76, 110, 144, 180, 216, 250, 284), (-3.4, -5.0, -5.8, -5.4, -5.2, -3.0), front=40.0, off=((-6, 5.0), (0, 3.5), (8, 3.3), (20, 4.0), (33, 3.4), (42, 3.0)), lights=((0.30, 0.62), (1.10, 1.56)))
    for m, d in ((1, 0.0), (-1, 0.9)):
        h.put([(m * 58, 37, 1.6), (m * 72, 30, 3.8), (m * 81, 20, 4.4), (m * 80, 9, 3.8), (m * 76, -3.4 + d, 4.6)], 2.8, 1, (0.42, 0.05), 0.7, whorl=False, root=0.75, tip=1.8, rows=12)
        for path, w, light in (
            ([(0.5, 41.5, 2.6), (5.6, 38.2, 4.0), (12.8, 31.6, 4.2), (16.2, 25.0, 4.0), (17.0, 17.6, 3.6)], 3.2, (0.42, 0.05)),
            ([(0.1, 41.2, 2.8), (2.4, 38.6, 3.9), (7.4, 34.0, 3.9), (11.6, 29.6, 3.6), (14.8, 24.2, 3.0)], 2.8, None),
            ([(-0.3, 40.6, 2.8), (0.5, 38.4, 3.7), (3.4, 34.8, 3.5), (7.0, 31.4, 3.1), (10.8, 27.6, 2.2)], 1.9, None),
        ):
            h.put([(m * x, y, o) for x, y, o in path], w, 1, light, 0.8, front=True, whorl=False, root=0.6, tip=1.4)
    return h


def ruffled():
    """Short and thick, every end its own way."""
    h = Plain("lad", 55, SHORT, base=200, ground=170, head=heroes.boyish())
    h.nape(((170, 4.0, 3.8), (142, 6.2, 3.8), (114, 14.0, 3.4)))
    for a, end, off, w, light in ((180, 11, 5.0, 5.2, 1), (140, 12.5, 5.4, 5.0, 0), (-140, 13.5, 5.4, 5.0, 1), (100, 18.0, 5.8, 4.4, 1), (-100, 17.4, 5.8, 4.4, 0), (74, 15.5, 4.8, 2.8, 0), (-74, 16.5, 4.8, 2.8, 0)):
        h.put([(a * 0.94, 41, 2.0), (a, 35, 4.6), (a * 1.02, (34 + end) / 2, 5.2), (a * 0.94, end, off)], w, 1, (0.42, 0.05) if light else None, tip=1.25, belly=0.5)
    for path, w, light in (
        ([(11, 41, 2.0), (15.0, 36.0, 4.6), (17.4, 29, 4.4), (16.4, 20.0, 3.4)], 3.0, None),
        ([(-11, 41, 2.0), (-15.0, 36.0, 4.6), (-17.6, 29, 4.4), (-17.2, 20.6, 3.4)], 3.0, None),
        ([(6, 41, 2.0), (10.4, 37.0, 5.0), (13.0, 31.0, 4.6), (10.4, 23.6, 3.4)], 3.5, (0.46, 0.05)),
        ([(-6, 41, 2.0), (-9.6, 37.0, 5.0), (-13.4, 31.0, 4.6), (-12.8, 23.0, 3.4)], 3.3, (0.46, 0.05)),
        ([(1.5, 41, 2.0), (4.0, 37.8, 5.3), (5.6, 31.6, 4.8), (3.0, 24.6, 3.4)], 3.2, None),
        ([(-2, 41, 2.0), (-2.8, 37.8, 5.3), (-6.0, 31.6, 4.8), (-6.4, 24.0, 3.4)], 3.0, (0.47, 0.05)),
    ):
        h.put(path, w, 1, light, front=True, tip=1.2)
    h.cap()
    for i, (x, a, dx, da) in enumerate(((0.12, 78, 0.34, -22), (-0.16, 92, -0.40, -4), (0.18, 110, 0.36, 20), (-0.04, 124, -0.10, 32))):
        h.swept([(x - 0.3 * dx, a - 0.3 * da, 1.0), (x + 0.2 * dx, a + 0.2 * da, 4.2), (x + 0.7 * dx, a + 0.7 * da, 5.4), (x + 1.2 * dx, a + 1.2 * da, 6.8)], 0.030, (0.4, 0.05) if i % 2 else None)
    return h


def horse_tail():
    """Tied at the back of the head, a tail down to between the shoulders; a fringe to one side and a strand before each ear."""
    h = Plain("lass", 56, [33, 31.5, 28, 23, 19.5, 11, 7, 5.4], base=202, ground=182, head=heroes.tender())
    to = 30
    for m in (-1, 1):
        for a, y, off, w, light in ((166, 6.0, 1.4, 4.2, 1), (134, 10.0, 1.6, 4.2, 0), (102, 21.0, 2.0, 3.8, 1), (74, 26.0, 2.4, 3.8, 0)):
            h.put([(a, y, 0.5), (a + (180 - a) * 0.25, y + (to - y) * 0.45, off + 0.6), (a + (180 - a) * 0.62, to - (to - y) * 0.18, off + 1.2), (179, to, off + 1.4)], w, 1, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.75, tip=2.4)
    for x, w, off, light in ((0.74, 0.040, 2.8, None), (-0.74, 0.040, 2.8, None), (0.38, 0.044, 3.5, (0.36, 0.045)), (-0.38, 0.044, 3.5, None), (0.0, 0.042, 3.8, (0.36, 0.045))):
        h.swept([(x, 30 + 12 * abs(x), 0.5), (x * 1.02, 50 + 8 * abs(x), off * 0.9), (x * 0.9, 84, off), (x * 0.55, 124, off), (x * 0.10, 152, 3.0)], w, light, root=0.75, tip=0.3, thick=0.36)
    parted(h)
    for m, d in ((-1, 0.0), (1, 1.4)):
        h.put([(60, 34, 1.4), (69, 30, 3.6), (76, 21, 3.9), (76, 9, 3.5), (71, -0.6 + d, 3.4)], 1.9, 1, None, 0.6, m, whorl=False, rows=11)
    # The tail turns with the head: nothing of hers swings.
    root = h.skin(180, to, 4.4)[0]
    way = root + np.array([[0, 0, 0], [0, 0.012, -0.036], [0, -0.040, -0.066], [0, -0.120, -0.066], [0, -0.215, -0.046]])
    for x, w, light in ((-0.016, 0.038, None), (0.016, 0.038, None), (0.0, 0.040, (0.34, 0.05))):
        p = way + np.array([[0, 0, 0], *([x * k, 0, 0.004 * abs(x) / 0.016 * k] for k in (0.6, 1.0, 1.0, 0.2))])
        p[-1, 1] += 0.7 * abs(x) + x * 0.6
        h.skins = [h.painted(3.0, 2, light, 0.8)]
        p = spline(p, 14)
        back = unit(np.cross(unit(np.gradient(p, axis=0)), [1.0, 0, 0]))
        h.blade(p, w, raw=True, up=-back * np.sign((back * [0, -0.2, 1.0]).sum(1, keepdims=True)), root=0.5, belly=0.45, tip=0.03, thick=0.75, cup=0.2, n=14, straight=(0, 1), sides=7)
    cord(h, root + [0, 0.003, -0.006], unit(np.array([0, 0.2, -1.0])), 0.019)
    return h


HAIR = {"elder": white_beard, "granny": bun, "heavy": side_parted, "matron": shoulder_long, "lad": ruffled, "lass": horse_tail}


def placed(entry, name):
    """Moves a finished part of the shared head onto this one."""
    head, thick, _ = PEOPLE[name]
    entry.mesh = (heroes.fitted(head, thick)(entry.mesh[0]).astype(entry.mesh[0].dtype), *entry.mesh[1:])
    return entry


def skin(name):
    """Head and neck: down to the collar as every head in this file has it."""
    from pack import Entry

    head, _, line = PEOPLE[name]
    part = body.head_part(True, None, heroes.ROWS[::2] + [heroes.ROWS[-1]], planes.under_chin(head, runs_out=42), NET)
    part.atlas.final = 256
    e = Entry(f"body:{name}", part, ["skin"], body.JAW, face=True)
    p, *_, faces, _ = e.mesh
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2])))
    hidden = p[:, 1] - CHIN > heroes.hairline(a) + 0.020 + max(line - 0.172, 0) * (a < 60)
    e.mesh = (*e.mesh[:-2], faces[~hidden[faces].all(1)], e.mesh[-1])
    return placed(e, name)


def ears(name):
    from pack import Entry

    part = body.ears_part("round", True, heroes.EAR)
    part.atlas.final = 128
    return placed(Entry(f"ears:{name}", part, ["skin"], face=True), name)


def hair(name):
    from pack import Entry

    h = HAIR[name]()
    h.part.atlas.final = 512
    return Entry(f"hair:{name}", h.part, ["hair", "trim"], h.bones, h.springs, both=True, worn=True)
