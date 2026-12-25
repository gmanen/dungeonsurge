"""Builds the adventurers' ground: apps/client/public/props/adventurers.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/adventurers.py -- [name ...]

With names, only those are built, into `adventurers-try.glb`. A piece stands with its front towards +z.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seen import seen  # noqa: E402
from campus import ball_of, ivy, lodging, plinth, ring, star  # noqa: E402
from guilds import banner, chimney, hung, quest_board  # noqa: E402
from shapes import linear, noise, rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, FLOWERS, GREENS, IRON, PALE, PLANK, TIMBER,
    bolts, courses, cuts, door, flat, hewn, lathe, leaves, log, main, pick, rolled, roof, round_block, sack, shell, turret, wall_lamp, window, without,
)

BLUE = ["#4f74a8", "#5b82b6", "#44679a", "#6a90c0"]
PLASTER = "#efe6d6"
WOOD = ["#46689a", "#3d5d8b", "#5276a8"]
GOLD = ("#f6cf6a", "#fbf1dc")


def sign_star(x, y, z):
    return star(x, y, z - 0.1, 0.4, GOLD, 1)


def clock(x, y, z, rad, seed, turn_=0.0):
    out = [lathe([(rad * 1.15, 0), (rad * 1.15, 0.12), (rad, 0.14)], BRASS, "plain", seed, 28), lathe([(rad, 0.08), (0, 0.09)], "#fdf5e2", "plain", seed + 1, 28)]
    out = [q.put(rot=(math.pi / 2, 0, 0)) for q in out]
    out += [log((math.sin(a) * rad * 0.76, math.cos(a) * rad * 0.76, 0.11), (math.sin(a) * rad * 0.94, math.cos(a) * rad * 0.94, 0.11), 0.06, 0.03, "#33405c", seed, "plain", rough=0.0) for a in np.arange(12) * math.pi / 6]
    out += [log((0, 0, 0.13), (math.sin(a) * rad * l, math.cos(a) * rad * l, 0.13), 0.08, 0.03, "#33405c", seed, "plain", rough=0.0) for a, l in ((1.05, 0.5), (5.2, 0.78))]
    return [q.put((0, 0, z)).put((x, y, 0), (0, turn_, 0)) for q in out]


def spire(half, y0, y1, colors, seed):
    """A pointed roof on four sides."""
    r = np.random.default_rng(seed)
    out = []
    rows_ = round(math.hypot(half, y1 - y0) / 0.38)
    lean = math.atan2(half, y1 - y0)
    for side in range(4):
        for i in range(rows_):
            k = i / rows_
            w = half * (1 - k)
            for a, b in zip(*(lambda c: (c, c[1:]))(np.linspace(-w, w, max(2, round(2 * w / 0.42) + 1)))):
                out.append(hewn((b - a) * 1.03, 0.06, 0.52, pick(r, colors), seed + len(out), "tile", n=1, rough=0.006, cut=0.012).put((0, 0.2, 0.05)).put(rot=(-lean, 0, 0)).put(((a + b) / 2, y0 + (y1 - y0) * k, w)).put(rot=(0, side * math.pi / 2, 0)))
    n = 8
    out.append(lathe([(half * 1.3 * (1 - k / n), y0 + (y1 - y0) * k / n) for k in range(n + 1)], "#3a4058", "plain", seed, 4).put(rot=(0, math.pi / 4, 0)))
    return out + [lathe([(0.14, -0.2), (0.06, 0.1), (0.05, 0.9), (0.16, 1.05), (0, 1.35)], BRASS, "plain", seed, 9).put((0, y1, 0))]


def adventurers_hall(seed=80000):
    """Where everybody begins: a broad house of pale stone under blue slates, a tower with a clock, wide steps to an open
    porch, and the star of the guild on long banners."""
    X, Z, EAVE, RIDGE = 7.8, 4.3, 7.9, 12.6
    DOOR, T = 3.0, -0.6
    out = shell(X, Z, EAVE, RIDGE, BLUE, PLASTER, seed, base=3.8, gap=(DOOR,), gable=(-4.7, 5.2, 11.9))
    f = lambda q: q.put((DOOR, 0, Z))
    # The tower stands half before the front.
    H, half, z = 15.0, 1.75, Z - 0.9
    out = without(out, lambda p: (np.abs(p[:, 0] - T) < half - 0.1) & (np.abs(p[:, 2] - z) < half - 0.1))
    t = []
    for i in range(4):
        base = 0 if i == 0 else 0.0 if i in (1, 3) else 8.0
        t += [q.put((0, 0, half)).put(rot=(0, i * math.pi / 2, 0)) for q in courses(-half, half, base, H, 0.4, PALE, seed + 10 + i, 0.9, 0.62, rough=0.02)]
    for y in (3.9, 8.2, 11.6, H):
        t += [q for i in range(4) for q in [hewn(2 * half + 0.4, 0.4, 0.28, PALE[3], seed + 20 + i, cut=0.06, rough=0.015).put((0, y, half + 0.05)).put(rot=(0, i * math.pi / 2, 0))]]
    t += [q for i in (0, 1, 3) for q in clock(0, 13.3, half + 0.02, 1.15, seed + 30, i * math.pi / 2)]
    t += [q.put((0, 0, half)) for y, h in ((1.4, 1.5), (5.0, 2.0), (9.2, 1.6)) for q in window(0, y, 0.85, h, seed + 34 + int(y), True, False)]
    t += [q.put((0, 0, half)).put(rot=(0, s * math.pi / 2, 0)) for s in (-1, 1) for q in window(0, 9.2, 0.85, 1.6, seed + 44, True, False)]
    t += spire(half + 0.45, H + 0.1, H + 4.4, BLUE, seed + 50)
    out += [q.put((T, 0, z)) for q in t]
    # The porch: a small gable of its own on four pillars, wide steps before it.
    P = 2.3
    for x in (-1.9, 1.9):
        for zz in (P, 0.35):
            out.append(f(lathe([(0.4, 0), (0.4, 0.25), (0.28, 0.4), (0.25, 3.0), (0.38, 3.15), (0.38, 3.3)], PALE[1], "stone", seed + 60, 14, 0.01).put((x, 0.3, zz))))
    porch = []
    for s in (-1, 1):
        porch += roof(-(P + 0.7) / 2, (P + 0.7) / 2, (s * 2.55, 3.55), (0, 5.3), BLUE, seed + 62 + s, 0.0, 0.36, 0.36)
    out += [f(q.put(rot=(0, math.pi / 2, 0)).put((0, 0, (P + 0.5) / 2))) for q in porch]
    out += [f(flat([(-2.0, 3.6, P + 0.1), (2.0, 3.6, P + 0.1), (0.02, 5.0, P + 0.1), (-0.02, 5.0, P + 0.1)], PLASTER, "plaster", 6, 3, 0.01, seed, (0, 0, 1)))]
    out += [f(log((-2.3, 3.62, P + 0.12), (2.3, 3.62, P + 0.12), 0.24, 0.22, TIMBER[1], seed + 65, rough=0.02, n=5))]
    out += [f(log((s * 2.55, 3.5, P + 0.45), (0, 5.3, P + 0.45), 0.18, 0.12, TIMBER[2], seed + 66 + s, rough=0.02, n=5)) for s in (-1, 1)]
    out += [f(q) for q in star(0, 4.2, P + 0.16, 0.5, GOLD, seed)]
    out += [f(hewn(5.0 + 0.6 * i, P + 1.0 + 0.45 * i, 0.16, PALE[i + 1], seed + 70 + i, cut=0.05).put((0, 0.3 - 0.13 * i, P / 2 + 0.2 + 0.1 * i))) for i in range(3)]
    out += [q.put((DOOR, 0.35, 0)) for q in door(0, Z + 0.05, WOOD, seed + 75, 2.6, 1.9)]
    # Windows, banners.
    for x, y, w, h in ((-6.0, 1.3, 0.95, 1.5), (-4.7, 1.3, 0.95, 1.5), (-3.4, 1.3, 0.95, 1.5), (6.4, 1.3, 0.9, 1.5), (-6.0, 4.6, 0.9, 1.9), (-4.7, 4.6, 0.9, 1.9), (-3.4, 4.6, 0.9, 1.9), (2.1, 5.6, 0.9, 1.4), (3.9, 5.6, 0.9, 1.4), (6.4, 4.8, 0.9, 1.6)):
        out += [q.put((x, 0, Z)) for q in window(0, y, w, h, seed + 80 + int(x * 3 + y), int(x + y) % 3 != 0, False)]
    out += [q.put((0, 0, Z)) for x in (-7.2, 5.35) for q in banner(x, 7.3, 0.2, 0.8, 3.2, "#35609e", seed + 100 + int(x), sign_star)]
    out += [leaves((x, 0.4, Z + 0.45), 0.42, 40, GREENS, seed + 110 + i, FLOWERS) for i, x in enumerate((-7.0, -5.4, -4.0, -2.9, 6.9))]
    return out + chimney(6.2, -1.2, 1.0, 10.4, 14.4, seed + 120)


def adventurers_lodging(seed=81000):
    """Rooms for those who come from far away; on the balcony they hang out what the dungeon has left of their clothes."""
    X, Z = 7.4, 3.4
    out = lodging(X, Z, 8.0, 11.6, BLUE, PLASTER, seed, bolts(["#f6ead0", "#e2cfa6", "#f0dfba"]), WOOD, -4.2, 1.0, (-4.6, 4.2, 10.8), end=-1)
    f = lambda q: q.put((0, 0, Z))
    x0, deep = -1.9, 1.25
    out += [f(hewn(0.32, 0.1, X - x0 + 0.2, PLANK[i], seed + 70 + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put(((x0 + X) / 2, 5.25, 0.16 + 0.32 * i))) for i in range(4)]
    out += [f(log((x0, y, deep), (X + 0.1, y, deep), w, w, TIMBER[1], seed + 75, rough=0.02, n=6)) for y, w in ((5.12, 0.24), (6.25, 0.14))]
    out += [f(log((x, 5.3, deep), (x, 6.25, deep), 0.08, 0.08, PLANK[i % 4], seed + 76 + i, rough=0.006)) for i, x in enumerate(np.arange(x0 + 0.3, X, 0.45))]
    out += [f(log((x, 0, deep), (x, 7.6, deep), 0.24, 0.24, TIMBER[i % 3], seed + 90 + i, rough=0.03, n=7)) for i, x in enumerate((x0, 3.4, X))]
    for i, (x, w, h, c, st) in enumerate(((-0.6, 1.0, 0.9, "#35609e", "#f6cf6a"), (2.2, 0.9, 0.7, "#efe6d2", None), (5.4, 1.1, 0.9, "#a8443f", "#f0dcae"))):
        out += [f(q) for q in hung(x, 6.3, deep + 0.05, w, h, c, seed + 95 + i, st)]
    out += sack(6.4, Z + 0.7, seed + 99, 0.9)
    for i in range(4):
        out += rolled(-5.0 + i * 0.16, 1.18, Z - 0.05, 0.55, seed + i)
    return out + ivy(-X + 0.2, Z + 0.1, 4, GREENS, seed + 98)


def map_tower(x, z, R, H, seed, scope):
    """A round house on posts, with windows all round and a dome of blue slate."""
    out = [q for q in turret(R, H, PLASTER, seed, 1.0)]
    out += [q.put((0, 0, R - 0.02)).put(rot=(0, a, 0)) for a in (-1.35, -0.8, -0.27, 0.27, 0.8, 1.35) for q in window(0, H - 2.0, 0.85, 1.35, seed + 5 + int(a * 4), True, False)]
    out += [q.put((0, 0, R - 0.02)).put(rot=(0, a, 0)) for a in (-0.9, 0.9) for q in window(0, 1.3, 0.8, 1.1, seed + 9, True, False)]
    out.append(lathe([(R - 0.05, H - 2.5), (R + 0.32, H - 2.35), (R + 0.32, H - 2.12), (R - 0.02, H - 2.05)], TIMBER[1], "wood", seed, 30))
    for a, b in zip(*(lambda c: (c, c[1:]))(cuts(np.random.default_rng(seed), 0, 2 * math.pi, 0.4))):
        out.append(round_block(R - 0.2, R + 0.3, a, b, H - 0.05, H + 0.22, PALE[len(out) % 5], seed + len(out)))
    d = R + 0.12
    dome = lathe([(math.cos(k / 10 * math.pi / 2) * d, H + 0.2 + math.sin(k / 10 * math.pi / 2) * d * 0.85) for k in range(11)], BLUE[1], "tile", seed + 40, 32)
    dome.color = dome.color * (1 + 0.1 * np.sin(np.arange(len(dome.p)) % 32 * 2.4))[:, None]
    out.append(dome)
    out += [rope([(math.sin(a) * math.cos(u) * (d + 0.02), H + 0.2 + math.sin(u) * d * 0.855, math.cos(a) * math.cos(u) * (d + 0.02)) for u in np.linspace(0, math.pi / 2, 7)], 0.05, BRASS if i % 3 == 0 else "#3d5d8b", seed, 0, "plain", 12, 5) for i, a in enumerate(np.arange(12) / 12 * 2 * math.pi)]
    top = H + 0.2 + d * 0.85
    if scope:
        out += [lathe([(0.5, 0), (0.5, 0.14), (0.2, 0.3), (0.12, 0.9), (0, 0.9)], BRASS, "plain", seed, 14).put((0, top - 0.1, 0))]
        out += [lathe([(0.17, -1.1), (0.17, 0.4), (0.22, 0.4), (0.22, 1.2), (0.29, 1.2), (0.29, 1.8), (0.2, 1.8), (0, 1.74)], BRASS, "plain", seed, 14).put(rot=(1.05, 0, 0)).put(rot=(0, -1.2, 0)).put((0, top + 0.95, 0))]
    else:
        out += [ring(0, top + 0.7, 0, 0.62, 0.05, BRASS, seed), ring(0, top + 0.7, 0, 0.62, 0.05, BRASS, seed, (0, 1.2, 0.5)), ball_of(0, top + 0.7, 0, 0.3, "#f6cf6a", seed, "plain", 14), log((0, top - 0.1, 0), (0, top + 0.1, 0), 0.12, 0.12, BRASS, seed, "plain", rough=0.0)]
    return [q.put((x, 0, z)) for q in out]


def map_table(x, z, seed):
    out = [hewn(1.9, 1.05, 0.1, PLANK[seed % 4], seed, "wood", n=3, cut=0.02).put((0, 0.86, 0), (0.12, 0, 0))] + [log((s * 0.8, 0, t * 0.36), (s * 0.8, 0.84, t * 0.36), 0.11, 0.11, TIMBER[1], seed + 2, rough=0.01) for s in (-1, 1) for t in (-1, 1)]
    out.append(flat([(-0.72, 0.86, 0.42), (0.6, 0.86, 0.42), (0.6, 1.0, -0.4), (-0.72, 1.0, -0.4)], "#f6ead0", "plain", 3, 3, 0, seed, (0, 1, 0)))
    out.append(rope([(-0.5, 0.92, 0.22), (-0.2, 0.96, -0.05), (0.1, 0.92, 0.2), (0.42, 0.98, -0.2)], 0.025, "#c8475c", seed, 0, "plain", 12, 4))
    return [q.put((x, 0, z)) for q in out + rolled(0.78, 0.98, 0, 0.8, seed + 5)]


def adventurers_maps(seed=82000):
    """The cartographers' two round houses: one looks at the sky, the other draws what the parties tell of below."""
    out = map_tower(-2.75, 0.2, 2.6, 5.2, seed, True) + map_tower(2.75, -0.2, 2.5, 4.7, seed + 100, False)
    # Between them the door, under a slope of its own.
    out += [q.put((0, 0, 0.6)) for q in courses(-0.9, 0.9, 0, 3.0, 0.4, PALE, seed + 200, 0.6, 0.4)] + door(0, 0.7, WOOD, seed + 201, 2.2, 1.15)
    out += [hewn(2.6, 1.5, 0.16, BLUE[0], seed + 205, "tile", cut=0.03).put((0, 3.15, 1.1), (0.35, 0, 0))] + star(0, 2.72, 0.95, 0.24, GOLD, seed)
    out += map_table(-3.6, 3.6, seed + 210) + map_table(3.4, 3.35, seed + 220)
    pot = lathe([(0.2, 0), (0.28, 0.45), (0.24, 0.7), (0, 0.6)], "#4f7f9d", "plain", seed + 9, 12).put((1.7, 0, 3.1))
    return out + [pot] + [q for i in range(5) for q in rolled(1.7 + math.cos(i * 1.26) * 0.08, 0.7, 3.1 + math.sin(i * 1.26) * 0.08, 0.9, seed + 10 + i, (0.2 * math.sin(i * 1.26), 0, -0.2 * math.cos(i * 1.26)), 0.055)]


def target(x, z, seed):
    out = [lathe([(0.78 - 0.15 * k, 0.16 + 0.006 * k), (0.63 - 0.15 * k, 0.163 + 0.006 * k)], ("#f6ead0", "#c8475c", "#f6ead0", "#35609e", "#f6cf6a")[k], "plain", seed, 22) for k in range(5)]
    out += [lathe([(0.7, 0), (0.85, 0.04), (0.85, 0.14), (0.78, 0.16)], "#d9b36a", "cloth", seed, 22), lathe([(0.03, 0.18), (0.03, 0.9), (0, 0.9)], PLANK[3], "wood", seed, 5).put((0.2, 0, 0.14), (0.15, 0, 0.1))]
    out = [q.put(rot=(math.pi / 2 - 0.15, 0, 0)).put((0, 1.35, 0)) for q in out]
    out += [log((s * 0.62, 0, 0.12), (s * 0.18, 2.25, -0.18), 0.11, 0.11, TIMBER[1], seed + s, rough=0.01) for s in (-1, 1)] + [log((0, 0, -0.95), (0, 2.1, -0.2), 0.11, 0.11, TIMBER[2], seed + 4, rough=0.01)]
    return [q.put((x, 0, z)) for q in out]


def dummy(x, z, seed):
    """A man of straw. He has been through a lot."""
    straw = "#dcb867"
    out = [log((0, 0, 0), (0, 1.3, 0), 0.13, 0.13, TIMBER[1], seed, rough=0.01), log((-0.75, 1.5, 0), (0.75, 1.52, 0), 0.12, 0.12, TIMBER[2], seed + 1, rough=0.01)]
    out += [lathe([(0.12, 0), (0.3, 0.12), (0.34, 0.5), (0.27, 0.85), (0.1, 0.95)], straw, "cloth", seed, 12, 0.03).put((0, 0.85, 0)), lathe([(0, 0), (0.18, 0.06), (0.2, 0.22), (0.12, 0.38), (0, 0.4)], straw, "cloth", seed + 2, 11, 0.02).put((0, 1.82, 0))]
    out += [lathe([(0.35, 0.0), (0.36, 0.09), (0.33, 0.1)], "#7a4630", "leather", seed, 12).put((0, 1.25, 0)), lathe([(0.24, 0), (0.24, 0.05), (0.17, 0.16), (0, 0.24)], "#8a93a5", "plain", seed, 12).put((0, 2.06, 0))]
    out += [lathe([(0, 0), (0.42, 0.02), (0.44, 0.06), (0.1, 0.12), (0, 0.13)], ("#35609e", "#a8443f")[seed % 2], "wood", seed, 16).put(rot=(math.pi / 2, 0, 0)).put((-0.55, 1.35, 0.1))]
    return [q.put((x, 0, z)) for q in out]


def training_yard(seed=83000):
    """Sand within a fence, targets at the far side, men of straw to hit. Open towards the hall's steps."""
    W, D = 5.0, 2.9
    ground = flat([(-W, 0.05, D), (W, 0.05, D), (W, 0.05, -D), (-W, 0.05, -D)], "#e2c48e", "plain", 24, 16, 0.0, seed, (0, 1, 0))
    ground.color = ground.color * (1 + 0.18 * noise(ground.p * 0.9, seed))[:, None]
    out = [ground]
    posts = [(-W, D), (-W + 2.7, D), (0, D), (W - 2.7, D), (W, D), (W, D - 2.2), (W, -D), (W - 2.7, -D), (0, -D), (-W + 2.7, -D), (-W, -D), (-W, 0)]
    for i, (x, z) in enumerate(posts):
        out.append(log((x, 0, z), (x, 1.15, z), 0.2, 0.2, TIMBER[i % 3], seed + i, rough=0.02, n=3))
        x1, z1 = posts[(i + 1) % len(posts)]
        if i == 5:
            continue
        out += [log((x, y, z), (x1, y, z1), 0.11, 0.1, PLANK[(i + k) % 4], seed + 20 + i, rough=0.015, n=5) for k, y in enumerate((0.55, 0.95))]
    for i, x in enumerate((-3.9, -1.3, 1.3)):
        out += target(x, -1.75, seed + 40 + 10 * i)
    for i, (x, z) in enumerate(((-3.4, 1.2), (-0.6, 0.9), (2.4, 0.9))):
        out += dummy(x, z, seed + 71 + i)
    for i in range(3):
        out += [lathe([(0.55, 0), (0.6, 0.3), (0.35, 0.8), (0, 0.95)], "#dcb867", "cloth", seed + 80 + i, 12, 0.05).put((3.6 + 0.5 * (i % 2), 0, -2.1 + 0.6 * i))]
    return out


def great_compass(seed=84000):
    """A globe in rings of brass on the guild's star: it shows where one is, and how little of the rest is known."""
    out = plinth(seed, ((2.0, 0, 0.3), (1.55, 0.3, 0.6)))
    out += [q.put(rot=(-math.pi / 2, 0, 0)).put((0, 0.62, 0)) for q in star(0, 0, 0, 1.45, ("#35609e", "#f6cf6a"), seed)]
    out.append(lathe([(0.5, 0.6), (0.2, 0.85), (0.14, 1.3), (0.34, 1.5), (0, 1.5)], BRASS, "plain", seed, 14))
    globe = ball_of(0, 0, 0, 0.95, "#5b9cc4", seed, "plain", 26)
    land = noise(globe.p * 1.8 + 3.1, seed) > 0.1
    globe.color[land] = linear("#a9b866")
    out.append(globe.put((0, 2.45, 0), (0, 0, 0.4)))
    return out + [ring(0, 2.45, 0, 1.18, 0.055, BRASS, seed, (0, a, b)) for a, b in ((0, 0), (1.2, 0.3), (math.pi / 2, 0))] + [ring(0, 2.45, 0, 1.25, 0.055, BRASS, seed, (math.pi / 2, 0, 0.4))]


THINGS = {
    "adventurers-hall": adventurers_hall,
    "adventurers-lodging": adventurers_lodging,
    "adventurers-maps": adventurers_maps,
    "adventurers-board": lambda: quest_board(83500, BLUE),
    "training-yard": training_yard,
    "great-compass": great_compass,
}

if __name__ == "__main__":
    main(THINGS, "adventurers", trim=seen)
