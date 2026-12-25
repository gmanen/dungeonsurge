"""What the guilds' grounds have in common, from the alchemists' on: each guild's own file puts its shapes to it."""

import math

import numpy as np

from guilds import chimney
from shapes import linear, rope
from town import (
    BRASS, IRON, PALE, PLANK, TIMBER,
    boards, cuts, door, flat, flower_box, hatch, hewn, lantern, lathe, leaves, log, pick, round_block, sheet, shell, wall_lamp, window,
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


def hanging(x, y, z, seed, s=0.95, chain=0.3):
    """A lantern on a chain, its hook at height `y`."""
    return [log((x, y, z), (x, y - chain, z), 0.04, 0.04, IRON, seed, "iron", rough=0.0)] + lantern((x, y - chain - 0.7 * s, z), seed + 1, s)


def open_door(x, Z, color, seed, high=2.6, wide=1.9):
    """Both leaves stand open: whoever wants to join comes in. Behind them it is warm and light."""
    back = flat([(x - wide / 2, 0.16, Z + 0.02), (x + wide / 2, 0.16, Z + 0.02), (x + wide / 2, high, Z + 0.02), (x - wide / 2, high, Z + 0.02)], "#ffce7a", "glow", 48, 40, 0, seed, (0, 0, 1), 0)
    k = np.clip((back.p[:, 1:2] - 0.16) / (high - 0.16), 0, 1)
    back.color = linear("#ffd48a") * (1 - k) + linear("#c47a3c") * k
    # A floor of boards, and a counter at the far wall with somebody's lamp on it.
    u, y = np.abs(back.p[:, 0] - x), back.p[:, 1] - 0.16
    back.color[y < 0.42] = linear("#b8743e")
    back.color[(y < 0.42) & ((back.p[:, 0] - x) / (0.55 + y) * 3 % 1 < 0.12)] = linear("#8a5230")
    back.color[(y > 0.36) & (y < 0.86) & (u < 0.52)] = linear("#7a4428")
    back.color[(y > 0.8) & (y < 0.88) & (u < 0.58)] = linear("#c98a4e")
    back.color[(np.abs(back.p[:, 0] - x - 0.3) < 0.07) & (y > 0.88) & (y < 1.08)] = linear("#fff3c8")
    out = [back]
    for s in (-1, 1):
        leaf = boards(0, wide / 2, 0.16, high, color, seed + 2 + s, 0.07, 0.2)
        leaf += [log((0.03, y, 0.05), (wide / 2 - 0.1, y, 0.05), 0.09, 0.03, IRON, seed + 5, "iron", rough=0.004) for y in (0.55, 1.95)]
        # Turned out on its hinges, a little less than all the way.
        out += [q.put(rot=(0, -1.15 if s > 0 else math.pi + 1.15, 0)).put((x + s * wide / 2, 0, Z + 0.08)) for q in leaf]
        out.append(log((x + s * (wide / 2 + 0.1), 0.1, Z + 0.03), (x + s * (wide / 2 + 0.1), high + 0.1, Z + 0.03), 0.17, 0.2, TIMBER[s], seed + 8 + s, rough=0.015))
    out.append(log((x - wide / 2 - 0.24, high + 0.12, Z + 0.05), (x + wide / 2 + 0.24, high + 0.12, Z + 0.05), 0.2, 0.24, TIMBER[2], seed + 11, rough=0.015))
    return out


def striped(x0, x1, y0, y1, z0, z1, colors, seed):
    """Cloth stretched from high behind (`y1`, `z0`) to low in front (`y0`, `z1`), its hem scalloped."""
    out = []
    n = round((x1 - x0) / 0.4)
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        out += sheet(lambda u, v, a=a, b=b: (a + (b - a) * u, y1 + (y0 - y1) * min(v / 0.85, 1) - 0.07 * math.sin(min(v / 0.85, 1) * math.pi) - max(0, v - 0.85) * 1.7 * (0.55 + 0.45 * math.sin(u * math.pi)), z0 + (z1 - z0) * min(v / 0.85, 1) + 0.02), colors[i % 2], 3, 8)
    return out


def pack(x, z, seed, color="#8a5a38", y=0.0):
    """What one takes below: a pack with a bed roll on top."""
    out = [lathe([(0.2, 0), (0.29, 0.1), (0.27, 0.45), (0.17, 0.58), (0, 0.6)], color, "leather", seed, 11, 0.02, (1.1, 0.75)),
           hewn(0.4, 0.1, 0.22, "#6d4329", seed + 1, "leather", cut=0.03).put((0, 0.2, 0.22)), hewn(0.07, 0.03, 0.09, BRASS, seed, "plain").put((0, 0.24, 0.28)),
           lathe([(0, 0), (0.13, 0), (0.13, 0.7), (0, 0.7)], ("#4f6f8f", "#8f9a5a", "#a8443f")[seed % 3], "cloth", seed, 10).put(rot=(0, 0, math.pi / 2)).put((0.35, 0.68, 0))]
    out += [lathe([(0.14, 0.12 + 0.36 * k), (0.14, 0.18 + 0.36 * k)], "#6d4329", "leather", seed, 10).put(rot=(0, 0, math.pi / 2)).put((0.35, 0.68, 0)) for k in (0, 1)]
    return [q.put((x, y, z), (0, 0.3 * (seed % 3 - 1), 0)) for q in out]


def coil(x, y, z, seed):
    return [rope([(math.cos(a) * 0.27, 0.045 + 0.08 * k, math.sin(a) * 0.27) for a in np.linspace(0, 2 * math.pi, 13)], 0.045, "#c9a86e", seed + k, 0.2, "cloth", 22, 6).put((x, y, z)) for k in range(3)]


def turned_away(pieces, to, end=False):
    """The sun only grazes a front that is turned this far: light and shade would lie on it in small spots. It counts as
    turned away; `to` (-1 left, 1 right) is the side away from the sun. `end`: the right end of the
    house instead of its front."""
    for q in pieces:
        front = (q.n[:, 0 if end else 2] > 0.5) & (np.abs(q.n[:, 1]) < 0.4)
        n = q.n[front] * ([1, 0.25, 0.25] if end else [0.25, 0.25, 1]) + ([0, 0, -0.6 * to] if end else [0.6 * to, 0, 0])
        q.n[front] = n / np.linalg.norm(n, axis=1)[:, None]
    return pieces


def basket(x, z, seed, rad=0.34, high=0.42):
    """Woven, open above."""
    out = [lathe([(rad * 0.8, 0), (rad, high * 0.5), (rad * 1.05, high), (rad * 0.92, high), (rad * 0.85, high * 0.7), (0, high * 0.7)], "#b98a52", "wood", seed, 14, 0.012)]
    out += [rope([(math.cos(t) * r, y, math.sin(t) * r) for t in np.linspace(0, 2 * math.pi, 13)], 0.028, "#9a6d3c", seed, 0.2, "wood", 22, 5) for r, y in ((rad * 1.03, high), (rad * 1.0, high * 0.45))]
    return [q.put((x, 0, z)) for q in out]


def filled_boxes(places, Z, seed, w=0.95):
    return [q for i, (x, y) in enumerate(places) for q in flower_box(x, y, Z + 0.24, w, seed + 9 * i)]


def star(x, y, z, s, colors, seed):
    """The compass rose of the adventurers."""
    out = []
    for i in range(8):
        a, l, w = i * math.pi / 4, s if i % 2 == 0 else s * 0.55, s * 0.18
        d, e = np.array([math.sin(a), math.cos(a), 0]), np.array([math.cos(a), -math.sin(a), 0])
        out.append(flat([(0, 0, 0.05), tuple(e * w + d * w + [0, 0, 0.03]), tuple(d * l + [0, 0, 0.03]), tuple(-e * w + d * w + [0, 0, 0.03])], colors[i % 2], "plain", facing=(0, 0, 1), wash=0))
    return [q.put((x, y, z)) for q in out]
