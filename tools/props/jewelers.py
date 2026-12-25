"""Builds the jewelers' ground: apps/client/public/props/jewelers.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/jewelers.py -- [name ...]

With names, only those are built, into `jewelers-try.glb`. A piece stands with its front towards +z.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from city import bent_arch  # noqa: E402
from guilds import banner, chimney, quest_board  # noqa: E402
from seen import seen  # noqa: E402
from shapes import linear, rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, COPPER, DARK, GEMS, GREENS, IRON, PALE, PLANK, SLATE, TIMBER,
    box_, boxes, cone, courses, cuts, door, flat, flower_box, gem, hatch, hewn, lantern, lathe, leaves, log, main, pick, round_block, shell, wall_lamp, window, without,
)

PLASTER = "#efe4e6"
WINE = ["#7e394c", "#8c4257", "#6f3143"]
GLASS = ["#7fb2c2", "#8cbfca", "#74a6ba"]
STONES = ["#b79be0", "#9c82d2", "#c9b4ec", "#8f74c4"]


def dome(rad, y0, high, seed):
    """Of copper gone green, with ribs of brass, and a small glass house on top with a stone in it."""
    prof = [(rad * math.cos(a), y0 + high * math.sin(a)) for a in np.linspace(0, 1.42, 11)]
    q = lathe(prof, COPPER[1], "plain", seed, 32)
    # Sheet by sheet, no two alike.
    part = (np.arange(len(q.p)) % 32) // 4
    q.color = np.array([linear(COPPER[k % 5]) for k in part])
    out = [lathe([(rad + 0.05, y0 - 0.3), (rad + 0.32, y0 - 0.16), (rad + 0.32, y0 + 0.04), (rad, y0 + 0.1)], PALE[1], "stone", seed, 32), q]
    for i in range(8):
        a = i * math.pi / 4
        out.append(rope([(math.cos(a) * r * 1.01, y, math.sin(a) * r * 1.01) for r, y in prof], 0.075, BRASS, seed, 0, "plain", 14, 5))
    r, y = prof[-1]
    out += [lathe([(r + 0.12, y - 0.1), (r + 0.16, y + 0.12), (0, y + 0.14)], BRASS, "plain", seed, 12), gem(0, y + 0.75, 0, GEMS[1], 0.42, seed)]
    out += [log((math.cos(a) * 0.42, y + 0.1, math.sin(a) * 0.42), (math.cos(a) * 0.42, y + 1.3, math.sin(a) * 0.42), 0.07, 0.07, BRASS, seed, "plain", rough=0.0) for a in np.arange(6) * math.pi / 3]
    return out + [q.put((0, y + 1.3, 0)) for q in cone(0.62, 0, 0.7, COPPER, seed + 3, 0, 0.3)]


def pillar(x, z, high, rad, seed):
    return [lathe([(rad * 1.45, 0), (rad * 1.45, 0.22), (rad * 1.15, 0.34), (rad, 0.5), (rad * 0.88, high - 0.4), (rad * 1.1, high - 0.3), (rad * 1.4, high - 0.18), (rad * 1.4, high)], PALE[seed % 3], "stone", seed, 14, 0.01).put((x, 0, z))]


def rose(rad, seed):
    """A round window of coloured glass, in the plane z = 0."""
    out = []
    for ring, (r0, r1, n) in enumerate(((0.04, 0.3, 6), (0.36, 0.96, 12))):
        for i in range(n):
            a, b = (i + 0.06) / n * 2 * math.pi, (i + 0.94) / n * 2 * math.pi
            c = [(math.cos(t) * r * rad, math.sin(t) * r * rad, 0.05) for t, r in ((a, r0), (a, r1), (b, r1), (b, r0))]
            out.append(flat(c, "#ffdf9a" if ring == 0 else GEMS[i % 5], "glow", 1, 2, facing=(0, 0, 1)))
    out.append(flat([(-rad, -rad, 0.02), (rad, -rad, 0.02), (rad, rad, 0.02), (-rad, rad, 0.02)], DARK, "plain", facing=(0, 0, 1)).put(scale=0.72))
    n = 16
    out += [round_block(rad * 0.97, rad * 1.3, i / n * 2 * math.pi, (i + 1) / n * 2 * math.pi, -0.2, 0.2, PALE[(i * 2) % 5], seed + i).put(rot=(math.pi / 2, 0, 0)) for i in range(n)]
    return out


def set_stone(x, y, z, s, color):
    """A cut stone in gold: a table in the middle, slanting sides that each take the light in their own way."""
    out = [lathe([(s * 1.24, 0), (s * 1.24, 0.05), (s * 1.02, 0.09)], BRASS, "plain", 0, 8).put(rot=(math.pi / 2, 0, 0))]
    base = linear(color)
    ring = lambda k, h: [(math.cos((i + 0.5) * math.pi / 4) * s * k, math.sin((i + 0.5) * math.pi / 4) * s * k, h) for i in range(8)]
    a, b = ring(1.08, 0.05), ring(0.6, 0.05 + s * 0.4)
    for i in range(8):
        j = (i + 1) % 8
        q = flat([a[i], a[j], b[j], b[i]], color, "plain", facing=(0, 0, 1), wash=0.0)
        q.color[:] = np.clip(base * (0.4, 0.5, 0.65, 0.95, 1.15, 0.9, 0.6, 0.45)[(i + 1) % 8], 0, 1)
        out.append(q)
    for i in range(0, 8, 2):
        q = flat([b[i], b[(i + 1) % 8], b[(i + 2) % 8], (0, 0, 0.05 + s * 0.4)], color, "plain", facing=(0, 0, 1), wash=0.0)
        q.color[:] = np.clip(base * (0.75, 0.9, 1.3, 0.85)[i // 2] + 0.02, 0, 1)
        out.append(q)
    return [q.put((x, y, z)) for q in out]


def jewelers_hall(seed=40000):
    """Pale stone under green copper: pillars before the door, a round window of coloured glass over it, and at the
    end a round tower with a dome, where what is precious lies."""
    X, Z, EAVE, RIDGE = 6.6, 4.0, 7.4, 11.8
    DOOR = -1.2
    out = shell(X, Z, EAVE, RIDGE, COPPER, PLASTER, seed, base=3.7, gap=(DOOR,), gable=(DOOR, 5.0, 11.2))
    f = lambda q: q.put((DOOR, 0, Z))
    # The eave ends where the tower stands, or its tiles would come out of the stones.
    T, rad, high = (X - 0.2, Z - 1.6), 2.35, 9.0
    out = [q for o in out for q in ([o] if o.matter == "plaster" else without([o], lambda p: (np.hypot(p[:, 0] - T[0], p[:, 2] - T[1]) < rad + 0.12) & (p[:, 2] > T[1] - 1) & (p[:, 1] > EAVE - 1.6) & (p[:, 1] < high - 0.4)))]
    out = [q for o in out for q in (without([o], lambda p: (p[:, 0] > T[0] - rad - 1.5) & (p[:, 0] < T[0]) & (p[:, 2] > Z + 0.1) & (p[:, 1] < 6.75)) if o.matter == "tile" else [o])]
    out += [f(q.put((0, 9.0, 0.02))) for q in rose(0.85, seed + 10)]
    # The porch: four pillars, and a balcony on them.
    P = 1.7
    for x in (-2.2, -1.25, 1.25, 2.2):
        out += [f(q) for q in pillar(x, P, 3.5, 0.23, seed + 20 + int(x * 3))]
    out += [f(hewn(5.3, P + 0.5, 0.36, PALE[1], seed + 30, cut=0.08, rough=0.015).put((0, 3.68, P / 2 + 0.05)))]
    out += [f(hewn(0.14, 0.14, 0.7, PALE[i % 3], seed + 31 + i, cut=0.03).put((x, 4.2, P + 0.12))) for i, x in enumerate(np.linspace(-2.45, 2.45, 12))]
    out.append(f(hewn(5.2, 0.26, 0.16, PALE[3], seed + 45, cut=0.04).put((0, 4.62, P + 0.12))))
    out += [f(hewn(5.6 - 0.5 * i, P + 0.9 - 0.35 * i, 0.16, PALE[i + 1], seed + 46 + i, cut=0.05).put((0, 0.06 + 0.13 * i, P / 2 + 0.3))) for i in range(2)]
    out += [q.put((DOOR, 0.2, 0)) for q in door(0, Z + 0.05, WINE, seed + 50, 2.6, 1.7)]
    for s in (-1, 1):
        out += [q.put((DOOR + s * 1.25, 0.2, 0)) for q in wall_lamp(0, 2.0, Z, seed + 52 + s)]
    # Above the balcony three tall windows, beside it pairs.
    for k, x in enumerate((-1.5, 0, 1.5)):
        out += [f(q) for q in window(x, 4.7, 0.85, 2.0, seed + 60 + k, True, False)]
    for x in (-4.4, 3.35):
        out += [f(q) for q in window(x, 1.2, 0.95, 1.6, seed + 70 + int(x), True, False)]
        out += [f(q) for q in window(x, 4.7, 0.95, 1.6, seed + 80 + int(x), x < 0, False)]
    # The tower.
    r = np.random.default_rng(seed + 90)
    ys = cuts(r, 0, high, 0.62)
    for i, (y0, y1) in enumerate(zip(ys, ys[1:])):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, i * 0.2 - 1.6, i * 0.2 - 1.6 + 2 * math.pi, 0.5))):
            if math.sin((a + b) / 2) > -0.55:
                out.append(round_block(rad - 0.45, rad, a, b, y0, y1, pick(r, PALE), seed + 100 + len(out)).put((T[0], 0, T[1])))
    for y in (3.75, 8.7):
        out.append(lathe([(rad, y), (rad + 0.16, y + 0.05), (rad + 0.16, y + 0.24), (rad, y + 0.3)], PALE[3], "stone", seed, 30).put((T[0], 0, T[1])))
    # Narrow windows behind bars: nobody climbs in.
    for a in (-0.42, 0.42):
        for y in (4.9, 7.0):
            out += [q.put((0, 0, rad)).put((T[0], 0, T[1]), (0, a, 0)) for q in window(0, y, 0.42, 1.15, seed + 300 + int(y * 3 + a), y > 6, False)]
    vault = [lathe([(0.98, 0), (1.0, 0.12), (0.86, 0.2), (0, 0.22)], "#5b6474", "plain", seed, 24), lathe([(1.0, 0), (1.18, 0.02), (1.18, 0.2), (0.98, 0.24)], PALE[0], "stone", seed, 24)]
    vault += [lathe([(0.09, 0.2), (0.07, 0.3), (0, 0.32)], BRASS, "plain", seed, 8).put((math.cos(a) * 0.72, 0, math.sin(a) * 0.72)) for a in np.arange(8) * math.pi / 4]
    vault += [log((-0.4, 0.32, 0), (0.4, 0.32, 0), 0.09, 0.09, BRASS, seed, "plain", rough=0.0).put(rot=(0, k * math.pi / 3, 0)) for k in range(3)]
    out += [q.put(rot=(math.pi / 2, 0, 0)).put((T[0], 1.35, T[1] + rad - 0.08)) for q in vault]
    out += [q.put((T[0], 0, T[1])) for q in dome(rad + 0.1, high, 2.5, seed + 400)]
    # The guild's colours on either side of the tall windows, a stone in gold on them; its largest cut stone over the door.
    for s in (-1, 1):
        out += [f(q) for q in banner(s * 2.62, 7.0, 0.14, 0.62, 2.2, WINE[0], seed + 430 + s, lambda x, y, z: set_stone(x, y, z - 0.09, 0.19, GEMS[1]))]
    out += [f(q) for q in set_stone(0, 3.28, P + 0.42, 0.34, GEMS[0])]
    # Gutters of copper along the eave, urns with green on the balcony, a gilded ridge.
    out += [f(lathe([(0.08, 0), (0.2, 0.12), (0.17, 0.32), (0.2, 0.36), (0, 0.34)], PALE[1], "stone", seed, 10).put((s * 2.25, 3.86, P - 0.3))) for s in (-1, 1)]
    out += [f(leaves((s * 2.25, 4.36, P - 0.3), 0.24, 30, GREENS, seed + 440 + s, ("#c06cc0", "#f6f0e4"))) for s in (-1, 1)]
    out += [lathe([(0.12, 0), (0.05, 0.12), (0.05, 0.4), (0.14, 0.55), (0, 0.85)], BRASS, "plain", seed, 9).put((x, RIDGE + 0.05 - 0.3 * (1 - (x / X) ** 2), 0)) for x in (-X - 0.3, -2.6, 0.2, 3.0)]
    out += [q for x in (-5.6, 2.15) for q in flower_box(x, 1.0, Z + 0.28, 1.1, seed + 450 + int(x))]
    # Ivy climbs where the lodgings begin.
    out += [leaves((-X + 0.25 + 0.16 * (i % 2), 0.35 + 0.55 * i, Z + 0.1), 0.38, 30, GREENS, seed + 460 + i) for i in range(5)]
    return out + chimney(-4.6, -1.2, 0.95, 9.6, 13.2, seed + 420)


def jewelers_lodging(seed=41000):
    """Two floors of rooms over an arcade, with bays of glass. In the arcade the quartermaster has a counter; the closed
    wall beside it is for the board (`jewelers-board`)."""
    X, Z, EAVE, RIDGE = 7.0, 3.3, 7.6, 11.0
    SHUT = 2.1
    out = shell(X, Z, EAVE, RIDGE, SLATE, PLASTER, seed, base=2.95, gap=(-0.0,), gable=(4.55, 4.4, 10.4))
    # Where the arcade is, the front stands farther back.
    out = without(out, lambda p: (p[:, 2] > Z - 0.75) & (p[:, 1] < 2.95) & (p[:, 0] < SHUT))
    f = lambda q: q.put((0, 0, Z))
    deep = -1.6
    out.append(f(flat([(-X, 0, deep), (SHUT, 0, deep), (SHUT, 3, deep), (-X, 3, deep)], "#a58a8c", "plaster", 8, 3, 0.02, seed + 2, (0, 0, 1))))
    out.append(f(flat([(-X, 0.03, deep), (SHUT, 0.03, deep), (SHUT, 0.03, 0.1), (-X, 0.03, 0.1)], "#8f8490", "stone", 8, 2, 0.0, seed + 3, (0, 1, 0))))
    wide = (SHUT + X) / 3
    for i in range(3):
        x = -X + wide * (i + 0.5)
        out += [f(q.put((x, 0, -0.1))) for q in bent_arch(wide / 2 - 0.1, 0.75, 2.05, 9, 0.42, 0.5, seed + 10 + 10 * i)]
    for i in range(4):
        out += [f(q) for q in pillar(-X + wide * i + (0.2 if i == 0 else -0.1 if i == 3 else 0), -0.1, 2.1, 0.24, seed + 40 + i)]
    out.append(f(log((-X - 0.1, 3.02, 0), (X + 0.1, 3.02, 0), 0.32, 0.5, PALE[1], seed + 46, "stone", rough=0.02, n=8)))
    out += [q.put((0, 0, deep)) for q in door(-X + wide / 2, Z + 0.02, WINE, seed + 50, 2.1, 1.1)]
    out += hatch(-X + wide * 1.5 + 0.0, 1.9, Z - 0.45, seed + 52, boxes(WINE))
    out += [f(q.put((0, 0, deep))) for q in window(-X + wide * 2.5, 1.0, 0.9, 1.2, seed + 54, True, False)]
    # Bays of glass on the first floor, plain windows elsewhere.
    for k, x in enumerate((-5.1, -1.2)):
        bay = [q for s, w in ((0, 1.3), (-1, 0.62), (1, 0.62)) for q in [q.put(rot=(0, s * 0.95, 0)).put((s * 0.86, 0, 0.72 - abs(s) * 0.26)) for q in window(0, 3.75, w * 0.86, 1.35, seed + 60 + 9 * k + s, True, False)]]
        bay += [lathe([(0.35, 2.95), (1.0, 3.4), (1.08, 3.62), (0, 3.64)], TIMBER[1], "wood", seed + 80, 16, 0, (1.12, 0.78))]
        bay += [q.put((0, 0, 0.05)) for q in cone(1.3, 5.25, 6.05, COPPER, seed + 82 + k, 0, 0.27)]
        out += [f(q.put((x, 0, 0))) for q in bay]
    for i, x in enumerate((-3.15, 0.75)):
        out += [f(q) for q in window(x, 3.85, 0.75, 1.15, seed + 100 + i, i == 0)]
    for i, x in enumerate((-5.9, -4.1, -2.2, -0.3, 1.5)):
        out += [f(q) for q in window(x, 6.0, 0.68, 1.0, seed + 110 + i, i in (1, 4), False)]
    for i, x in enumerate((3.55, 5.55)):
        out += [f(q) for y in (3.85, 6.0) for q in window(x, y, 0.8, 1.1, seed + 120 + i + int(y), (i + int(y)) % 2 == 1, False)]
    # A lamp in every arch, flowers under the plain windows, and a case with fine work beside the counter.
    for i in range(3):
        x = -X + wide * (i + 0.5)
        out += [log((x, 2.95, Z - 0.1), (x, 2.62, Z - 0.1), 0.04, 0.04, IRON, seed + 160 + i, "iron", rough=0.0)] + lantern((x, 2.05, Z - 0.1), seed + 163 + i, 0.8)
    out += [q for i, x in enumerate((-3.15, 0.75)) for q in flower_box(x, 3.62, Z + 0.24, 0.95, seed + 170 + 9 * i)]
    out += [q for i, (x, y) in enumerate(((3.55, 3.62), (5.55, 5.77))) for q in flower_box(x, y, Z + 0.24, 0.95, seed + 190 + 9 * i)]
    out += [q.put((-X + wide * 2.5, 0, Z - 0.3)) for q in show_case(seed + 210)]
    out += [f(q) for q in banner(2.62, 7.0, 0.14, 0.56, 2.0, WINE[0], seed + 220, lambda x, y, z: set_stone(x, y, z - 0.09, 0.18, GEMS[3]))]
    out += [leaves((X - 0.1 - 0.15 * (i % 2), 0.35 + 0.55 * i, Z + 0.1), 0.36, 28, GREENS, seed + 230 + i) for i in range(4)]
    return out + chimney(-4.2, -0.9, 0.85, 9.3, 12.4, seed + 140) + chimney(1.6, -0.8, 0.85, 9.5, 12.6, seed + 150)


def necklace(x, y, z, rad, color, seed):
    """On a bust of dark cloth, so that one sees it from afar."""
    out = [lathe([(0.13, 0), (0.15, 0.1), (0.07, 0.24), (0.05, 0.34), (0, 0.35)], "#4a3a58", "cloth", seed, 10, 0, (1.15, 0.8))]
    ring = [(math.cos(a) * rad, 0.13 + 0.07 * math.sin(a) - 0.05, 0.13 + 0.02 * math.sin(a)) for a in np.linspace(math.pi, 2 * math.pi, 7)]
    out += [rope(ring, 0.02, BRASS, seed, 0, "plain", 10, 4), gem(0, -0.01, 0.18, color, 0.09, seed)]
    return [q.put((x, y, z)) for q in out]


def show_case(seed):
    """A table under glass, with rings and chains on wine-coloured cloth and three necklaces standing at the back."""
    out = [hewn(1.7, 0.75, 0.8, PLANK[0], seed, "wood", n=2, cut=0.03).put((0, 0.4, 0)), hewn(1.8, 0.85, 0.08, PLANK[2], seed + 1, "wood", cut=0.02).put((0, 0.84, 0))]
    out.append(hewn(1.6, 0.66, 0.04, WINE[2], seed + 2, "cloth", cut=0.01).put((0, 0.9, 0)))
    out += [q for i in range(3) for q in necklace(-0.52 + 0.52 * i, 0.92, -0.14, 0.12, GEMS[(i * 2) % 5], seed + 3 + i)]
    out += [gem(-0.6 + 0.24 * i, 0.98, 0.2, GEMS[i % 5], 0.09, seed + 8 + i) for i in range(6)]
    out += [log((s * 0.84, 0.88, t * 0.36), (s * 0.84, 1.4, t * 0.36), 0.05, 0.05, BRASS, seed, "plain", rough=0.0) for s in (-1, 1) for t in (-1, 1)]
    out += [log((-0.86, 1.4, t * 0.36), (0.86, 1.4, t * 0.36), 0.05, 0.05, BRASS, seed, "plain", rough=0.0) for t in (-1, 1)]
    return out


def bench_at(x, z, seed):
    """Where one of them works: a table with a lamp, a wheel to cut on, a lens on an arm, stones on a cloth."""
    out = [hewn(1.7, 0.85, 0.1, PLANK[seed % 4], seed, "wood", n=2, cut=0.02).put((0, 0.86, 0))]
    out += [log((s * 0.72, 0, t * 0.3), (s * 0.72, 0.84, t * 0.3), 0.1, 0.1, TIMBER[(s + 1) // 2], seed + 2, rough=0.008) for s in (-1, 1) for t in (-1, 1)]
    out.append(hewn(0.62, 0.5, 0.03, "#5f3560", seed + 3, "cloth", cut=0.01).put((0.38, 0.93, 0.08)))
    out += [gem(0.2 + 0.18 * i, 1.01, 0.1 + 0.13 * (i % 2 * 2 - 1), GEMS[(i + seed) % 5], 0.1, seed + i) for i in range(3)]
    out += [lathe([(0, 0.92), (0.26, 0.92), (0.26, 0.99), (0, 1.0)], "#7c8495", "plain", seed, 16).put((-0.48, 0, 0.06)), lathe([(0.03, 1.0), (0.02, 1.35), (0, 1.36)], BRASS, "plain", seed, 6).put((-0.48, 0, 0.06))]
    out += [log((0.72, 0.9, -0.28), (0.72, 1.55, -0.28), 0.04, 0.04, BRASS, seed + 5, "plain", rough=0.0), log((0.72, 1.53, -0.28), (0.4, 1.4, 0.06), 0.035, 0.035, BRASS, seed + 6, "plain", rough=0.0), lathe([(0, 0), (0.15, 0.01), (0.15, 0.05), (0, 0.06)], GLASS[1], "plain", seed, 12).put((0.38, 1.36, 0.08))]
    out += [lathe([(0, 0.45), (0.22, 0.45), (0.22, 0.52), (0, 0.54)], WINE[0], "cloth", seed, 10).put((0.05, 0, 0.85)), lathe([(0.12, 0), (0.05, 0.1), (0.05, 0.46), (0, 0.46)], TIMBER[1], "wood", seed, 8).put((0.05, 0, 0.85))]
    return [q.put((x, 0, z)) for q in out]


def panes(x0, x1, eave, ridge, seed):
    """One slope of a roof of glass, in bars of brass; the sky lies on it in slanting stripes."""
    r = np.random.default_rng(seed)
    out = []
    n = round((x1 - x0) / 0.95)
    (z0, y0), (z1, y1) = eave, ridge
    up = 1 if z0 > 0 else -1
    at = lambda x, t, h=0.0: (x, y0 + (y1 - y0) * t + h, z0 + (z1 - z0) * t)
    for i in range(n):
        for k in range(3):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            q = flat([at(a, k / 3), at(b, k / 3), at(b, (k + 1) / 3), at(a, (k + 1) / 3)], pick(r, GLASS), "plain", 6, 6, facing=(0, 1, up), wash=0.0)
            v = (q.p[:, 0] * 0.8 + q.p[:, 1] * 1.5 + 0.6 * k) % 3.1
            q.color[v < 0.45] = linear("#cfe6e8")
            out.append(q)
    out += [log(at(x, -0.03, 0.03), at(x, 1.0, 0.03), 0.09, 0.09, "#6f8f86", seed + 50, "plain", rough=0.0) for x in np.linspace(x0, x1, n + 1)]
    out += [log(at(x0 - 0.05, t, 0.04), at(x1 + 0.05, t, 0.04), 0.1, 0.09, "#6f8f86", seed + 51, "plain", rough=0.0) for t in (0, 1 / 3, 2 / 3)]
    return out


def jewelers_workshop(seed=42000):
    """Where stones are cut: long and low, under a roof of glass, for they need the daylight. Open to the front."""
    X, Z, EAVE, RIDGE = 5.6, 2.3, 2.9, 4.5
    out = [hewn(2 * X + 0.6, 2 * Z + 1.6, 0.2, "#b3a7ac", seed, cut=0.05, n=6).put((0, 0.02, 0.4))]
    # Pale stone to the hip behind and at the sides, glass above it.
    for rot, half, off in ((math.pi, X, Z), (math.pi / 2, Z, X), (-math.pi / 2, Z, X)):
        turned = lambda q: q.put((0, 0, off)).put(rot=(0, rot, 0))
        out += [turned(q) for q in courses(-half, half, 0, 1.0, 0.34, PALE, seed + 5 + int(rot * 3), 0.7, 0.34)]
        n = max(2, round(2 * half / 1.1))
        if rot != math.pi:
            out.append(turned(flat([(-half, 1, -0.17), (half, 1, -0.17), (half, EAVE, -0.17), (-half, EAVE, -0.17)], GLASS[0], "plain", n, 3, facing=(0, 0, 1))))
            out.append(turned(flat([(-half, EAVE, -0.17), (half, EAVE, -0.17), (0.02, RIDGE, -0.17), (-0.02, RIDGE, -0.17)], GLASS[1], "plain", 4, 3, facing=(0, 0, 1))))
        out += [turned(log((x, 1, -0.12), (x, EAVE, -0.12), 0.1, 0.1, "#6f8f86", seed + 8, "plain", rough=0.0)) for x in np.linspace(-half, half, n + 1)]
        out += [turned(log((-half, y, -0.12), (half, y, -0.12), 0.1, 0.1, "#6f8f86", seed + 9, "plain", rough=0.0)) for y in (1.05, 2.0)]
    for i, x in enumerate(np.linspace(-X, X, 5)):
        out += pillar(x, Z, EAVE, 0.15, seed + 20 + i)
    for s in (-1, 1):
        out.append(log((-X - 0.25, EAVE, s * Z), (X + 0.25, EAVE, s * Z), 0.24, 0.26, PALE[1], seed + 30 + s, "stone", rough=0.01, n=6))
        out += panes(-X - 0.2, X + 0.2, (s * (Z + 0.3), EAVE + 0.02), (0, RIDGE), seed + 40 + s)
    out.append(log((-X - 0.3, RIDGE + 0.05, 0), (X + 0.3, RIDGE + 0.05, 0), 0.2, 0.18, COPPER[0], seed + 60, "plain", rough=0.01, n=6))
    out += [lathe([(0.12, 0), (0.05, 0.15), (0.05, 0.5), (0.13, 0.6), (0, 0.8)], BRASS, "plain", seed, 9).put((s * (X + 0.2), RIDGE + 0.1, 0)) for s in (-1, 1)]
    for i, x in enumerate((-4.2, -1.4, 1.4, 4.2)):
        out += bench_at(x, 1.35, seed + 100 + 12 * i)
    # A cabinet with many small drawers along the back.
    for i in range(6):
        out += [hewn(1.0, 0.5, 1.7, PLANK[i % 4], seed + 160 + i, "wood", cut=0.03).put((-3.2 + i * 1.05, 0.95, -Z + 0.55))]
    # Lamps between the benches, the day's finished pieces on a shelf at the end, a crate of raw stones.
    for i, x in enumerate((-2.8, 0, 2.8)):
        out += [log((x, EAVE - 0.05, Z), (x, EAVE - 0.35, Z), 0.04, 0.04, IRON, seed + 170 + i, "iron", rough=0.0)] + lantern((x, EAVE - 0.88, Z), seed + 173 + i, 0.75)
    out += box_(X - 0.5, 0, Z + 0.55, 0.62, seed + 180)
    out += [gem(X - 0.68 + 0.17 * (i % 3), 0.7 + 0.04 * (i // 3), Z + 0.42 + 0.12 * (i // 2), STONES[i % 4], 0.14, seed + 182 + i) for i in range(6)]
    # Over the way in to it hangs what is made here: a ring with its stone.
    out += [log((-X + 0.6, EAVE - 0.05, Z + 0.35), (-X + 0.6, EAVE - 0.3, Z + 0.35), 0.03, 0.03, IRON, seed + 190, "iron", rough=0.0)]
    out.append(rope([(-X + 0.6 + math.cos(a) * 0.3, EAVE - 0.72 + math.sin(a) * 0.3, Z + 0.35) for a in np.linspace(0, 2 * math.pi, 13)], 0.055, BRASS, seed + 191, 0, "plain", 26, 6))
    out += set_stone(-X + 0.6, EAVE - 0.36, Z + 0.38, 0.17, GEMS[3])
    return out


def jewelers_sluice(seed=43000):
    """A trough on trestles where gravel is washed for stones, a heap of it, and what was found."""
    r = np.random.default_rng(seed)
    out = []
    at = lambda x, y, z: (x, y + 1.0 - 0.13 * x, z)
    for z, h in ((-0.42, 0.2), (0.42, 0.2)):
        out.append(log(at(-2.3, h, z), at(2.3, h, z), 0.09, 0.42, PLANK[1 if z > 0 else 0], seed + int(z * 5), rough=0.012, n=4).put())
    out.append(log(at(-2.3, 0, 0), at(2.3, 0, 0), 0.08, 0.8, PLANK[2], seed + 3, rough=0.01, n=4))
    out.append(flat([at(-2.25, 0.16, -0.38), at(2.25, 0.16, -0.38), at(2.25, 0.16, 0.38), at(-2.25, 0.16, 0.38)], "#7fc4dd", "plain", 10, 2, facing=(0, 1, 0)))
    for x in (-1.8, 0, 1.8):
        for s in (-1, 1):
            out.append(log((x, 0, s * 0.65), at(x, 0, s * 0.3), 0.11, 0.11, TIMBER[1], seed + 6, rough=0.01))
    for i in range(46):
        a, d = r.uniform(0, 6.28), math.sqrt(r.random())
        s = r.uniform(0.16, 0.3)
        out.append(hewn(s, s, s, pick(r, ["#b3a596", "#a39488", "#c3b5a4"]), seed + 20 + i, cut=0.05, rough=0.02, n=1).put((-3.5 + math.cos(a) * d * 1.0, 0.1 + (1 - d) * 0.75, math.sin(a) * d * 0.9), tuple(r.uniform(0, 3, 3))))
    out += box_(3.2, 0, 0.1, 0.7, seed + 80)
    # A pump by the heap brings the water: a post with a long handle, and a spout over the trough.
    out += [hewn(0.34, 0.34, 1.9, PLANK[1], seed + 90, "wood", cut=0.05, rough=0.015).put((-2.45, 0.95, -0.75)), hewn(0.44, 0.44, 0.1, TIMBER[1], seed + 91, "wood", cut=0.03).put((-2.45, 1.94, -0.75))]
    out += [log((-2.45, 1.62, -0.7), (-2.2, 1.54, -0.02), 0.13, 0.13, IRON, seed + 92, "iron", rough=0.004), log((-2.75, 1.25, -0.72), (-2.15, 2.12, -0.72), 0.07, 0.07, IRON, seed + 93, "iron", rough=0.004)]
    out += [log((-2.2, 1.5, 0.0), (-2.17, 1.3, 0.04), 0.09, 0.09, "#cfeef6", seed + 94, "plain", rough=0.0)]
    out.append(hewn(0.9, 0.8, 0.12, PALE[2], seed + 95, cut=0.05).put((-2.45, 0.04, -0.75)))
    return out + [gem(3.0 + 0.13 * i, 0.77, 0.05 + 0.1 * (i % 2), GEMS[i % 5], 0.11, seed + i) for i in range(4)]


def great_stone(seed=44000):
    """The largest find of the guild, left as it came out of the ground: crystals in their rock, on a round step."""
    r = np.random.default_rng(seed)
    out = []
    for rad, y0, y1 in ((1.75, 0, 0.32), (1.35, 0.32, 0.66)):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, 0, 2 * math.pi, 0.62))):
            out.append(round_block(rad - 0.6, rad, a, b, y0, y1, pick(r, PALE), seed + len(out)))
        out.append(lathe([(rad - 0.5, y1 - 0.03), (0, y1 - 0.02)], PALE[1], "stone", seed, 16))
    for i in range(11):
        a = i / 11 * 6.283
        s = r.uniform(0.5, 0.75)
        out.append(hewn(s, s, s, ["#8b8296", "#7d7488", "#9a90a3"][i % 3], seed + 40 + i, cut=0.1, rough=0.05, n=2).put((math.cos(a) * 0.72, 0.85, math.sin(a) * 0.62), tuple(r.uniform(0, 3, 3))))
    for i, (x, z, h, w, lx, lz) in enumerate(((0, 0, 2.5, 0.52, 0.06, 0.02), (-0.45, 0.2, 1.7, 0.4, -0.3, 0.16), (0.48, 0.12, 1.85, 0.42, 0.3, 0.1), (0.1, 0.5, 1.2, 0.34, 0.08, 0.42), (-0.2, -0.4, 1.6, 0.36, -0.12, -0.3), (0.75, 0.42, 0.9, 0.26, 0.55, 0.35), (-0.78, 0.4, 0.95, 0.28, -0.6, 0.3))):
        q = lathe([(w * 0.86, 0), (w, h * 0.55), (w * 0.94, h * 0.78), (0, h)], STONES[i % 4], "plain", seed + 60 + i, 6)
        # Each side of a crystal has a tone of its own.
        t = q.tri
        n = np.cross(q.p[t][:, 1] - q.p[t][:, 0], q.p[t][:, 2] - q.p[t][:, 0])
        t, n = t[np.linalg.norm(n, axis=1) > 1e-9], n[np.linalg.norm(n, axis=1) > 1e-9]
        n /= np.linalg.norm(n, axis=1)[:, None]
        k = 0.86 + 0.3 * np.clip(n[:, 1] * 1.4 + 0.5 * n[:, 0], -0.5, 1)
        q.p, q.rest, q.n, q.tri = q.p[t].reshape(-1, 3), q.rest[t].reshape(-1, 3), np.repeat(n, 3, 0), np.arange(3 * len(t)).reshape(-1, 3)
        q.color = np.repeat(linear(STONES[i % 4])[None] * k[:, None], 3, 0)
        out.append(q.put((x, 0.8, z), (lz, 0, -lx)))
    return out


THINGS = {
    "jewelers-hall": jewelers_hall,
    "jewelers-lodging": jewelers_lodging,
    "jewelers-workshop": jewelers_workshop,
    "jewelers-board": lambda: quest_board(43500, COPPER),
    "jewelers-sluice": jewelers_sluice,
    "great-stone": great_stone,
}

if __name__ == "__main__":
    main(THINGS, "jewelers", trim=seen)
