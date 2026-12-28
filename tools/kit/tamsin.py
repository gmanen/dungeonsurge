"""Tamsin, who writes slower than she talks at the adventurers' guild: freckles, olive eyes, and copper hair in one braid that starts at
her left temple, lies round the back of her head and comes forward over her right shoulder. Behind that ear sits a quill, and she looks
for it all day. She has only a head here: she wears the guild's uniform (`uniform.py`)."""

import math

import numpy as np

import heroes
import planes
from body import CHIN, on_torso
from herohair import Wig, cord
from mesh import TAU, smooth, spline, unit
from planes import U

D = math.pi / 180
BLUE, BLUE_DARK, SHAFT = "#9cc6ec", "#2f5c9c", "#efe6cf"

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.merry, 0.0010, ends=(46, 14))
build = heroes.fitted(planes.merry, 0.0)  # onto the neck that the shared clothes are made for
bare = heroes.bare

# Where the braid lies on her head: how far round from the front, over her left, and how high over the chin.
ROUND = np.array([66, 82, 100, 122, 150, 180, 208, 228])
HIGH = np.array([30.5, 27.5, 24.6, 20.6, 16.0, 12.0, 8.0, 4.0])


def surface(a, h):
    return planes.merry().surface(a, h)


def hair():
    h = Wig("tamsin", 31, [33, 31.5, 28, 23, 19.5, 11, 7, 5.4], base=200, ground=182, head=planes.merry())
    line = lambda a: float(np.interp(a, ROUND, HIGH))
    # From the crown down to the braid, all the way round.
    for a, w, off, light in ((78, 3.2, 3.4, 0), (96, 3.4, 3.2, 1), (116, 3.6, 3.4, 0), (137, 3.6, 3.2, 1), (159, 3.6, 3.4, 0), (181, 3.6, 3.2, 1), (203, 3.6, 3.4, 0), (222, 3.4, 3.2, 1)):
        end, u = line(a), h.rng.uniform(-1.0, 1.0)
        h.put([(a, 41, 1.6), (a - 2, 36, off), (a + u, (36 + end) / 2 + 1, off + 0.9), (a + 7, end + 2, off + 0.3), (a + 11, end - 1.0, 1.6)], w, 2, (0.40, 0.045) if light else None, 0.7, belly=0.55, tip=2.2)
    # On her right it runs from the parting back over the ear.
    for y, top, w, off, light in ((27.0, 33.5, 3.0, 3.2, 1), (21.6, 30.0, 2.0, 2.6, 0)):
        h.put([(-56, top, 1.0), (-72, top - 2.0, off), (-95, y + 2.6 * (y < 22), off + 0.5), (-116, y - 3.5, off + 0.9), (-130, y - 11.5, off + 0.4), (-137, y - 16.5, 1.8)], w, 2, (0.42, 0.045) if light else None, 0.7, whorl=False, root=0.6, belly=0.5, tip=2.0)
    h.put([(-70, 40.5, 1.8), (-84, 36, 3.6), (-102, 28, 4.4), (-120, 18, 4.4), (-134, 8, 3.2)], 3.6, 2, (0.36, 0.045), 0.7, belly=0.55, tip=2.0)
    h.put([(-108, 41, 1.6), (-110, 36, 3.5), (-114, 28, 4.3), (-125, 17, 4.0), (-137, 6, 1.8)], 4.0, 1, None, 0.7, belly=0.55, tip=2.0)
    # Under the ends of the fringe, so that nobody looks in between.
    for m, low in ((1, 27.0), (-1, 25.0)):
        for a, o in ((46, 2.6), (60, 3.0)):
            h.put([(m * a * 0.8, 40.8, 1.6), (m * a, 37.0, 3.4), (m * (a + 5), 32.0, o + 1.2), (m * (a + 15), low, o + 0.6), (m * (a + 22), low - 3, 1.8)], 3.4, 1, None, 0.7, belly=0.5, tip=2.0)
    # The nape, drawn up into it.
    for a, w in ((112, 2.8), (130, 3.2), (150, 3.4), (171, 3.4), (192, 3.0), (208, 2.4)):
        low = float(np.interp(abs(a - 360) if a > 180 else a, [100, 136, 180], [12.0, 7.0, 5.2]))
        h.put([(a, low, 0.5), (a + 5, (low + line(a + 8)) / 2, 1.8), (a + 11, line(a + 11) + 0.5, 2.6)], w, 1, None, 0.6, whorl=False, root=0.75, belly=0.4, tip=2.4, rows=9)
    plait(h)

    # In front: a full fringe swept from her right to her left, open over the right brow.
    lie = dict(whorl=False, root=0.62, belly=0.40, tip=1.15)
    h.cap(9.0, 3.2)
    for path, wd, lines, light in (
        ([(-5.0, 40.2, 3.2), (1.0, 38.0, 4.5), (8.0, 33.4, 5.1), (13.6, 28.0, 5.0), (16.6, 22.4, 4.4)], 3.0, 2, (0.38, 0.05)),
        ([(-5.0, 39.8, 3.0), (-1.6, 37.0, 4.4), (4.0, 32.4, 4.8), (9.2, 27.8, 4.4), (12.4, 24.0, 3.6)], 3.0, 2, (0.42, 0.045)),
        ([(-5.0, 39.4, 2.9), (-3.4, 36.0, 4.2), (0.0, 31.6, 4.5), (3.8, 27.4, 4.0), (6.4, 24.2, 3.2)], 2.7, 2, (0.40, 0.045)),
        ([(-5.2, 39.2, 2.8), (-5.0, 35.8, 4.1), (-3.8, 31.4, 4.3), (-1.4, 27.2, 3.6), (0.6, 25.2, 3.0)], 2.2, 1, None),
        ([(-6.0, 40.0, 3.2), (-10.0, 37.2, 4.4), (-13.8, 32.4, 4.8), (-16.4, 26.6, 4.6), (-17.2, 21.0, 4.0)], 2.7, 2, (0.40, 0.05)),
        ([(-5.8, 39.4, 2.9), (-7.6, 36.0, 4.0), (-10.4, 31.6, 4.2), (-13.4, 27.6, 3.6)], 2.1, 1, None),
    ):
        h.put(path, wd, lines, light, 0.8, front=True, **lie)
    # Before each ear a strand that bends in under the cheek, on her left a finer one with it.
    for m, end in ((1, 4.5), (-1, 4.0)):
        h.put([(m * 58, 34, 1.4), (m * 69, 29.5, 3.7), (m * 76, 22, 4.4), (m * 76, 13, 4.3), (m * 70, end, 4.6)], 2.0, 2, (0.36, 0.045), 0.7, whorl=False, root=0.55, belly=0.45, tip=1.15, rows=20)
    h.put([(64, 32, 1.6), (77, 26, 3.8), (84, 18, 4.4), (81, 9, 4.6)], 1.0, 1, None, 0.6, whorl=False, root=0.5, belly=0.42, tip=1.1, rows=16)
    quill(h)
    return h


def plait(h):
    """Three strands that cross. As far as behind her right ear it lies on the head, from there it hangs and swings."""
    lies = np.stack([h.skin(a, y, 4.6)[0] for a, y in zip(np.interp(np.linspace(0, 7, 22), range(8), ROUND), np.interp(np.linspace(0, 7, 22), range(8), HIGH))])
    on = lambda a, y, off: on_torso(a * D, y, off)[0]
    foot = lies[-1]
    hangs = np.array([foot, [-0.084, CHIN - 0.012, -0.056], [-0.096, CHIN - 0.030, -0.014], [-0.098, CHIN - 0.058, 0.036], on(-38, CHIN - 0.110, 0.036), on(-34, CHIN - 0.175, 0.034), on(-30, CHIN - 0.245, 0.032), on(-28, CHIN - 0.300, 0.034)])
    w = h.chain("braid", hangs, rest=4, stiff=5.0, gravity=1.2, drag=0.7, radius=0.016)
    n = 128
    base = spline(np.vstack([lies[::3], hangs]), n)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(base, axis=0), axis=1))])
    even = np.linspace(0, length[-1], n)
    base = np.stack([np.interp(even, length, base[:, j]) for j in range(3)], 1)
    s = even / length[-1]
    along = unit(np.gradient(base, axis=0))
    out = unit(base - np.where(base[:, 1:2] > CHIN, [0, CHIN + 0.10, -0.015], np.stack([base[:, 0] * 0, base[:, 1], base[:, 0] * 0 - 0.015], 1)))
    # On the shoulder its broad side lies up, on the breast it looks ahead.
    y = base[:, 1:2]
    free = (np.arange(n)[:, None] > 0.4 * n) * 1.0
    ahead = free * smooth(CHIN - 0.030, CHIN - 0.085, y)
    top = free * smooth(CHIN + 0.015, CHIN - 0.015, y) * (1 - ahead)
    out = unit(out * (1 - 0.85 * top - 0.90 * ahead) + top * np.array([-0.35, 0.9, 0.2]) + ahead * np.array([-0.30, 0.15, 0.95]))
    for _ in range(12):
        out[1:-1] = unit(out[:-2] + 2 * out[1:-1] + out[2:])
    out = unit(out - along * np.sum(out * along, 1)[:, None])
    across = np.cross(out, along)
    held = 0.90  # where along it the tie sits
    thick = np.interp(s, [0, 0.06, 0.25, 0.60, 0.84, held, 0.94, 1], [0.25, 0.62, 0.92, 1.0, 0.84, 0.52, 0.80, 0.10])
    turn = np.concatenate([[0], np.cumsum(np.diff(even) / np.maximum(0.5 * (thick[1:] + thick[:-1]), 0.55))]) * TAU / 0.098
    # Which way each side of a strand looks: dark where it goes under the next one, or they melt into one rope from afar.
    edge = lambda u: 0.62 + 0.40 * smooth(0.10, 0.75, np.abs(np.sin(u * TAU)))
    strand = h.part.atlas.patch(120, 470).fill((0, 200)).shade(lambda u, v: edge(u) * (1 - 0.07 * (np.sin(u * TAU * 7 + 2 * np.sin(v * 40)) > 0.6)))
    for k in range(3):
        f = turn + k * TAU / 3
        way = base + (across * (0.0162 * np.sin(f))[:, None] + out * (0.0094 * np.sin(2 * f))[:, None]) * thick[:, None]
        h.part.tube(way, 0.0122 * thick, strand, w, (0, 0, 1, 1), sides=8, up=out, flat=0.72)
        h.part.chunks[-1][5] = 1.0
    i = int(held * (n - 1))
    cord(h, base[i] - along[i] * 0.008, along[i], 0.0125, 3, BLUE_DARK, w)


def quill(h):
    """A blue quill behind her right ear, its vane split once by all the times she has pushed it back there."""
    # The nib is out of sight behind the top of the ear, which holds the shaft against the hair; the vane stands up and a little out.
    nib, rest = h.skin(-102, 16.6, 0.4)[0], h.skin(-103, 21.0, 4.4)[0]
    way = unit(np.array([-0.50, 0.78, -0.40]))
    t = np.linspace(0, 1, 20)
    line = spline(np.stack([nib, rest, rest + way * 0.060, rest + way * 0.150 + [-0.008, -0.004, -0.010]]), 20)
    out = unit(np.array([-0.92, 0.0, 0.40]))
    shaft = h.part.atlas.patch(30, 60).fill(SHAFT)
    h.part.tube(line, np.interp(t, [0, 1], [0.0027, 0.0010]), shaft, "head", sides=6)
    vane = h.part.atlas.patch(60, 200).fill(BLUE)
    vane.shade(lambda u, v: 1 - 0.22 * (np.sin((v * 26 + 5 * np.abs((u * 2) % 1 - 0.5)) * TAU) > 0.72))
    side = unit(np.cross(way, out))
    k = np.linspace(0.27, 1, 26)
    core = np.stack([np.interp(k, t, line[:, j]) for j in range(3)], 1)
    q = (k - 0.27) / 0.73
    wide = np.interp(q, [0, 0.12, 0.45, 0.8, 0.95, 1], [0.002, 0.0105, 0.0165, 0.0135, 0.006, 0.0008]) * (1 - 0.35 * np.exp(-(((q - 0.62) / 0.03) ** 2)))
    h.part.tube(core + side * 0.002, wide, vane, "head", sides=8, flat=0.13, up=out)
