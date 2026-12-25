"""What the guilds' grounds have in common, from the alchemists' on: each guild's own file puts its shapes to it."""

import math

import numpy as np

from guilds import chimney
from shapes import linear, rope
from town import (
    BRASS, IRON, PALE, TIMBER, cuts, door, flat, hatch, hewn, lathe, leaves, log, pick, round_block, shell, wall_lamp, window,
)


def plinth(seed, steps=((1.75, 0, 0.32), (1.35, 0.32, 0.66))):
    """Round steps of stone for what stands in the middle of a court."""
    r = np.random.default_rng(seed)
    out = []
    for rad, y0, y1 in steps:
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, 0, 2 * math.pi, 0.62))):
            out.append(round_block(rad - 0.6, rad, a, b, y0, y1, pick(r, PALE), seed + len(out)))
        out.append(lathe([(rad - 0.5, y1 - 0.03), (0, y1 - 0.02)], PALE[1], "stone", seed, 16))
    return out


def lodging(X, Z, EAVE, RIDGE, tiles, plaster, seed, wares, wood, counter, way_in, gable, board=None, end=0):
    """A house many people live in, three floors of windows: the quartermaster's counter and a door below, and a
    closed wall for the quest board. `counter`, `way_in`, `board`: where, from the middle of the front. A house whose
    end looks at the camera has the board there (`end`: -1 left, 1 right), and windows above it."""
    out = shell(X, Z, EAVE, RIDGE, tiles, plaster, seed, base=1.0, gap=(counter, way_in), gable=gable)
    f = lambda q: q.put((0, 0, Z))
    out += hatch(counter, 2.5, Z + 0.06, seed + 1, wares)
    out += door(way_in, Z, wood, seed + 2, 2.2, 1.2) + wall_lamp(way_in + 1.05, 1.7, Z, seed + 3)
    out += [f(log((-X - 0.08, y, 0.02), (X + 0.08, y, 0.02), 0.22, 0.2, TIMBER[i], seed + 4 + i, rough=0.02, n=6)) for i, y in enumerate((3.05, 5.4))]
    n = round(2 * X / 2.1)
    for k, y in enumerate((3.55, 5.85)):
        for i, x in enumerate(np.linspace(-X + 1.15, X - 1.15, n)):
            out += [f(q) for q in window(x, y, 0.82, 1.2, seed + 10 + 11 * k + i, (i * 2 + k) % 3 != 1, k == 0 and i % 2 == 1)]
    for x in np.arange(-X + 1.1, X - 0.9, 1.9):
        if min(abs(x - counter) - 1.0, abs(x - way_in) - 0.3, 9 if board is None else abs(x - board) - 1.6) > 0.75:
            out += [f(q) for q in window(x, 1.3, 0.8, 1.1, seed + 40 + int(x * 3), True, False)]
    if end:
        for x, y, h in ((-1.95, 3.75, 1.2), (0, 3.75, 1.2), (1.95, 3.75, 1.2), (-1.0, 6.0, 1.2), (1.0, 6.0, 1.2), (0, 8.5, 1.0)):
            out += [q.put((0, 0, X + 0.06)).put(rot=(0, end * math.pi / 2, 0)) for q in window(x, y, 0.82, h, seed + 70 + int(x * 3 + y), int(x + y) % 3 != 1, False)]
    return out + chimney(-X * 0.62, -0.8, 0.85, RIDGE - 1.6, RIDGE + 1.6, seed + 50) + chimney(X * 0.35, -0.9, 0.85, RIDGE - 1.6, RIDGE + 1.7, seed + 60)


def ball_of(x, y, z, rad, color, seed, matter="plain", around=20):
    return lathe([(math.sin(k / 10 * math.pi) * rad, -math.cos(k / 10 * math.pi) * rad) for k in range(11)], color, matter, seed, around).put((x, y, z))


def ring(x, y, z, rad, thick, color, seed, rot=(0, 0, 0)):
    """A hoop, in the plane of the front."""
    return rope([(math.cos(t) * rad, math.sin(t) * rad, 0) for t in np.linspace(0, 2 * math.pi, 17)], thick, color, seed, 0, "plain", 28, 6).put((x, y, z), rot)


def ivy(x, z, high, colors, seed, flowers=()):
    return [leaves((x + 0.16 * (i % 2), 0.35 + 0.55 * i, z), 0.38, 30, colors, seed + i, flowers) for i in range(high)]


def star(x, y, z, s, colors, seed):
    """The compass rose of the adventurers."""
    out = []
    for i in range(8):
        a, l, w = i * math.pi / 4, s if i % 2 == 0 else s * 0.55, s * 0.18
        d, e = np.array([math.sin(a), math.cos(a), 0]), np.array([math.cos(a), -math.sin(a), 0])
        out.append(flat([(0, 0, 0.05), tuple(e * w + d * w + [0, 0, 0.03]), tuple(d * l + [0, 0, 0.03]), tuple(-e * w + d * w + [0, 0, 0.03])], colors[i % 2], "plain", facing=(0, 0, 1), wash=0))
    return [q.put((x, y, z)) for q in out]
