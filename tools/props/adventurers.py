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
from campus import ball_of, coil, hanging, ivy, lodging, open_door, pack, plinth, ring, star, striped  # noqa: E402
from guilds import banner, chimney, hung, quest_board  # noqa: E402
from shapes import linear, noise, rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, FLOWERS, GREENS, IRON, PALE, PLANK, TIMBER,
    barrel, bolts, box_, courses, cuts, door, flat, flower_box, hewn, lantern, lathe, leaves, log, main, pick, rolled, roof, round_block, sack, sheet, shell, turret, wall_lamp, window, without,
)

BLUE = ["#4f74a8", "#5b82b6", "#44679a", "#6a90c0"]
PLASTER = "#efe6d6"
WOOD = ["#46689a", "#3d5d8b", "#5276a8"]
GOLD = ("#f6cf6a", "#fbf1dc")


def sign_star(x, y, z):
    return star(x, y, z - 0.1, 0.4, GOLD, 1)


def register(seed):
    """The table everybody comes to first: the great book of names, ink and quill, a stamp, and the stars that new
    members get to wear. An awning in the guild's colours over it."""
    W, D = 1.55, 0.42
    out = [hewn(2 * W, 2 * D, 0.1, PLANK[1], seed, "wood", n=3, cut=0.02).put((0, 0.9, 0))]
    out += [log((s * (W - 0.15), 0, t * 0.3), (s * (W - 0.15), 0.86, t * 0.3), 0.12, 0.12, TIMBER[1], seed + 1, rough=0.01) for s in (-1, 1) for t in (-1, 1)]
    out += sheet(lambda u, v: ((u - 0.5) * 1.5, 0.97 if v < 0.55 else 0.97 - (v - 0.55) * 1.35, -D + v / 0.55 * (2 * D + 0.03) if v < 0.55 else D + 0.04 + 0.03 * math.sin(u * 14)), "#35609e", 14, 10, "cloth")
    out += star(0, 0.64, D + 0.1, 0.19, GOLD, seed)
    # The book lies open, tipped towards who signs.
    book = [hewn(0.98, 0.66, 0.05, "#7a4630", seed + 3, "leather", cut=0.01)]
    for s in (-1, 1):
        page = flat([(0, 0.05, 0.3), (s * 0.45, 0.05, 0.3), (s * 0.45, 0.05, -0.3), (0, 0.05, -0.3)], "#fbf1dc", "plain", 6, 2, 0, seed, (0, 1, 0))
        page.p[:, 1] += 0.05 * np.sin(np.abs(page.p[:, 0]) / 0.45 * math.pi)
        book += [page] + [log((s * 0.09, 0.115, z), (s * (0.36 - 0.05 * (i % 3)), 0.115, z), 0.02, 0.012, "#6a5a58", seed, "plain", rough=0.0) for i, z in enumerate(np.linspace(-0.22, 0.2 if s < 0 else 0.02, 6 if s < 0 else 4))]
    out += [q.put((-0.12, 1.02, 0.02), (0.14, 0.12, 0)) for q in book]
    out += [lathe([(0.1, 0), (0.11, 0.08), (0.05, 0.13), (0.05, 0.16), (0, 0.15)], "#33405c", "plain", seed, 10).put((0.62, 0.97, -0.06)), log((0.62, 1.1, -0.06), (0.78, 1.52, -0.12), 0.06, 0.015, "#fdf5e2", seed, "plain", rough=0.0)]
    out += [lathe([(0.09, 0), (0.09, 0.05), (0.03, 0.09), (0.05, 0.2), (0, 0.23)], "#a8443f", "plain", seed, 9).put((0.92, 0.95, 0.12))]
    tray = [hewn(0.62, 0.5, 0.06, PLANK[3], seed + 5, "wood", cut=0.02).put((-1.12, 0.98, 0.05))]
    tray += [q.put(rot=(-math.pi / 2, 0, 0)).put((-1.3 + 0.18 * (i % 3), 1.03, -0.05 + 0.2 * (i // 3))) for i in range(6) for q in star(0, 0, 0, 0.1, GOLD, seed)]
    out += tray + lantern((1.3, 0.95, -0.1), seed + 7, 0.8)
    for s in (-1, 1):
        out.append(log((s * 1.85, 0, 0.75), (s * 1.85, 2.4, 0.75), 0.13, 0.13, TIMBER[1], seed + 8 + s, rough=0.015, n=4))
    out.append(log((-1.98, 2.4, 0.75), (1.98, 2.4, 0.75), 0.11, 0.11, TIMBER[2], seed + 10, rough=0.012, n=5))
    out += striped(-1.95, 1.95, 2.47, 2.95, -1.12, 0.85, ("#3f6cab", "#f3ead6"), seed + 11)
    out.append(log((-1.98, 2.92, -1.12), (1.98, 2.92, -1.12), 0.1, 0.1, TIMBER[0], seed + 12, rough=0.012))
    return out


def torches(x, z, seed):
    """New torches in a tub: nobody goes below without one."""
    out = [lathe([(0.24, 0), (0.29, 0.5), (0.25, 0.5), (0.22, 0.4), (0, 0.4)], PLANK[seed % 4], "wood", seed, 11), lathe([(0.285, 0.3), (0.29, 0.36)], IRON, "iron", seed, 11)]
    for i in range(6):
        a = i * 1.05
        foot, tip = (math.cos(a) * 0.08, 0.35, math.sin(a) * 0.08), (math.cos(a) * 0.26, 1.2 + 0.07 * (i % 3), math.sin(a) * 0.26)
        out += [log(foot, tip, 0.05, 0.05, PLANK[i % 4], seed + i, rough=0.004), lathe([(0, 0), (0.075, 0.04), (0.085, 0.16), (0, 0.24)], "#d8c49a", "cloth", seed + i, 7).put((tip[0], tip[1] - 0.05, tip[2]))]
    return [q.put((x, 0, z)) for q in out]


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
    t += [q.put((0, 0, half)) for y, h in ((1.4, 1.5), (5.0, 2.0)) for q in window(0, y, 0.85, h, seed + 34 + int(y), True, False)]
    t += [q.put((0, 0, half)).put(rot=(0, s * math.pi / 2, 0)) for s in (-1, 1) for q in window(0, 9.2, 0.85, 1.6, seed + 44, True, False)]
    # Larger stones at its corners, one long, one short.
    for k, y in enumerate(np.arange(0.35, H - 0.3, 0.72)):
        for s in (-1, 1):
            t += [hewn(0.72 if k % 2 else 0.46, 0.46 if k % 2 else 0.72, 0.62, pick(np.random.default_rng(seed + k * 2 + s), PALE[1:]), seed + 300 + k * 2 + s, cut=0.05, rough=0.018).put((s * (half - (0.3 if k % 2 else 0.17)), y, half - (0.17 if k % 2 else 0.3)))]
    # Under the clock hangs the bell that calls when a party comes back.
    niche = flat([(-0.62, 9.3, 0.02), (0.62, 9.3, 0.02), (0.62, 11.3, 0.02), (-0.62, 11.3, 0.02)], "#3b3140", "plain", facing=(0, 0, 1))
    t += [q.put((0, 0, half)) for q in [niche, hewn(1.7, 0.4, 0.26, PALE[2], seed + 45, cut=0.05).put((0, 9.2, 0.1))] + [hewn(0.26, 0.24, 2.0, PALE[1], seed + 46 + s, cut=0.04).put((s * 0.74, 10.3, 0.05)) for s in (-1, 1)]]
    t += [lathe([(0.46, 0), (0.4, 0.1), (0.3, 0.42), (0.2, 0.6), (0, 0.66)], "#d59a3c", "plain", seed + 47, 16).put((0, 11.0 - 0.1, half + 0.5)), ball_of(0, 10.86, half + 0.5, 0.1, IRON, seed, "iron", 8)]
    t += [log((0, 11.75, half - 0.1), (0, 11.75, half + 0.8), 0.16, 0.16, TIMBER[1], seed + 48, rough=0.01), log((0, 11.1, half), (0, 11.7, half + 0.62), 0.1, 0.1, TIMBER[2], seed + 49, rough=0.008), log((0, 11.5, half + 0.5), (0, 11.72, half + 0.5), 0.05, 0.05, IRON, seed, "iron", rough=0.0)]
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
    out += [q.put((DOOR, 0.35, 0)) for q in open_door(0, Z + 0.05, WOOD, seed + 75)]
    # A blue runner over the steps, two lanterns under the beam.
    out += [f(q.put((0, 0.02, 0))) for q in sheet(lambda u, v: ((u - 0.5) * 1.3, 0.39 if v < 0.72 else 0.39 - 0.13 * min(2, math.floor((v - 0.72) / 0.1)), 0.35 + v / 0.72 * (P + 0.42) if v < 0.72 else P + 0.77 + (v - 0.72) * 1.7), "#3f6cab", 24, 30, "cloth", lambda u, v: np.where((np.abs(u - 0.5) > 0.38)[:, None], linear("#f0cf7a"), linear("#3a65a4")))]
    out += [q for s in (-1, 1) for q in hanging(DOOR + s * 1.35, 3.5, Z + P + 0.12, seed + 78 + s, 0.95, 0.12)]
    # Windows, banners.
    for x, y, w, h in ((-6.0, 1.3, 0.95, 1.5), (-4.7, 1.3, 0.95, 1.5), (-3.4, 1.3, 0.95, 1.5), (6.4, 1.3, 0.9, 1.5), (-6.0, 4.6, 0.9, 1.9), (-4.7, 4.6, 0.9, 1.9), (-3.4, 4.6, 0.9, 1.9), (2.1, 5.6, 0.9, 1.4), (4.45, 5.6, 0.8, 1.4), (6.4, 4.8, 0.9, 1.6)):
        out += [q.put((x, 0, Z)) for q in window(0, y, w, h, seed + 80 + int(x * 3 + y), int(x + y) % 3 != 0, False)]
    out += [q.put((0, 0, Z)) for x in (-7.2, 5.4) for q in banner(x, 7.3, 0.2, 0.74, 3.2, "#35609e", seed + 100 + int(x), sign_star)]
    out += [leaves((x, 0.4, Z + 0.45), 0.42, 40, GREENS, seed + 110 + i, FLOWERS) for i, x in enumerate((-7.3, 6.9))]
    out += [q for i, x in enumerate((-6.0, -3.4)) for q in flower_box(x, 4.36, Z + 0.24, 1.0, seed + 130 + 9 * i)] + flower_box(6.4, 4.56, Z + 0.24, 1.0, seed + 150) + flower_box(6.4, 1.06, Z + 0.24, 1.0, seed + 160)
    out += [q.put((-4.9, 0, Z + 1.5)) for q in register(seed + 170)]
    out += ivy(-X + 0.05, Z + 0.1, 6, GREENS, seed + 190, FLOWERS[:2]) + ivy(X - 0.1, Z + 0.1, 5, GREENS, seed + 200)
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
    # Its front lies in shade: lamps beside the counter and along the gallery.
    out += [q for x in (-5.85, -2.6) for q in wall_lamp(x, 1.75, Z, seed + 110 + int(x))]
    out += [q for i, x in enumerate((-0.4, 2.3, 5.4)) for q in hanging(x, 5.0, Z + deep, seed + 114 + 2 * i, 1.0, 0.85)]
    # A cloth over the counter, and before the wall what a party takes along.
    out += [f(q) for q in striped(-5.65, -2.75, 2.75, 3.3, 0.03, 1.15, ("#3f6cab", "#f3ead6"), seed + 120)] + [f(log((x, 2.05, 0), (x, 2.72, 1.12), 0.05, 0.05, IRON, seed + 121, "iron", rough=0.003)) for x in (-5.6, -2.8)]
    out += box_(-6.75, 0, Z + 0.55, 0.7, seed + 130) + pack(-6.75, Z + 0.55, seed + 131, y=0.7) + torches(-6.0, Z + 0.7, seed + 132)
    out += coil(-2.3, 0, Z + 0.6, seed + 134) + pack(-0.7, Z + 0.6, seed + 135, "#6f7a45") + barrel(3.0, Z + 0.6, seed + 136, 0.8) + pack(4.3, Z + 0.5, seed + 137, "#7a4a30")
    # On the end one sees: flowers under every other window, and the pack that says who sells here.
    end = lambda q: q.put((0, 0, X + 0.06)).put(rot=(0, -math.pi / 2, 0))
    out += [end(q) for i, (x, y) in enumerate(((-1.95, 3.5), (1.95, 3.5), (1.0, 5.76), (-1.0, 5.76))) for q in flower_box(x, y, 0.24, 0.95, seed + 140 + 9 * i)]
    out += [end(q) for i, x in enumerate((-2.95, 2.95)) for q in banner(x, 7.6, 0.12, 0.6, 2.3, "#35609e", seed + 180 + i, lambda x, y, z: star(x, y, z - 0.1, 0.28, GOLD, 1))]
    out += [end(q) for q in ivy(-Z + 0.15, 0.1, 5, GREENS, seed + 186, FLOWERS[:2])]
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
    out.append(lathe([(math.cos(k / 10 * math.pi / 2) * (d - 0.05), H + 0.2 + math.sin(k / 10 * math.pi / 2) * (d * 0.85 - 0.04)) for k in range(11)], "#3a4a68", "plain", seed + 40, 32))
    # Row over row of slates, smaller towards the top.
    r = np.random.default_rng(seed + 41)
    for k in range(8):
        u0 = k / 8 * 1.42
        rad = math.cos(u0) * d
        n = max(8, round(2 * math.pi * rad / 0.52))
        for i in range(n):
            a = (i + 0.5 * (k % 2)) / n * 2 * math.pi
            q = hewn(2 * math.pi * rad / n * 1.02, 0.05, 0.56, pick(r, BLUE), seed + 400 + 40 * k + i, "tile", n=1, rough=0.006, cut=0.012, taper=0.12)
            out.append(q.put((0, 0.2, 0.03)).put(rot=(-(u0 + 0.13), 0, 0)).put((0, H + 0.2 + math.sin(u0) * d * 0.85, rad)).put(rot=(0, a, 0)))
    out += [rope([(math.sin(a) * math.cos(u) * (d + 0.07), H + 0.2 + math.sin(u) * (d * 0.855 + 0.06), math.cos(a) * math.cos(u) * (d + 0.07)) for u in np.linspace(0, math.pi / 2, 7)], 0.055, BRASS, seed, 0, "plain", 12, 5) for a in np.arange(8) / 8 * 2 * math.pi]
    top = H + 0.2 + d * 0.85
    if scope:
        out += [lathe([(0.5, 0), (0.5, 0.14), (0.2, 0.3), (0.12, 0.9), (0, 0.9)], BRASS, "plain", seed, 14).put((0, top - 0.1, 0))]
        out += [lathe([(0.17, -1.1), (0.17, 0.4), (0.22, 0.4), (0.22, 1.2), (0.29, 1.2), (0.29, 1.8), (0.2, 1.8), (0, 1.74)], BRASS, "plain", seed, 14).put(rot=(1.05, 0, 0)).put(rot=(0, -1.2, 0)).put((0, top + 0.95, 0))]
    else:
        out += [ring(0, top + 0.7, 0, 0.62, 0.05, BRASS, seed), ring(0, top + 0.7, 0, 0.62, 0.05, BRASS, seed, (0, 1.2, 0.5)), ball_of(0, top + 0.7, 0, 0.3, "#f6cf6a", seed, "plain", 14), log((0, top - 0.1, 0), (0, top + 0.1, 0), 0.12, 0.12, BRASS, seed, "plain", rough=0.0)]
    return [q.put((x, 0, z)) for q in out]


def mural(R, y0, y1, half, paint, seed):
    """Painted on canvas and stretched round the wall: `paint(u, v)` gives the colours, u to the right, v up."""
    nu, nv = 110, 48
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    q = flat([(-1, 0, 0), (1, 0, 0), (1, 1, 0), (-1, 1, 0)], "#ffffff", "plain", nu, nv, 0, seed, (0, 0, 1), 0)
    u, v = q.p[:, 0] / 2 + 0.5, q.p[:, 1].copy()
    a = (u - 0.5) * 2 * half
    q.p = np.stack([np.sin(a) * R, y0 + (y1 - y0) * v, np.cos(a) * R], 1)
    q.n = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    q.color = paint(u, v)
    rods = [rope([(math.sin(a) * (R + 0.03), y, math.cos(a) * (R + 0.03)) for a in np.linspace(-half - 0.03, half + 0.03, 7)], 0.055, TIMBER[0], seed, 0, "wood", 12, 6) for y in (y0, y1)]
    return [q] + rods


def painted_map(u, v):
    """An island as it might be: coasts, hills, and in red the way somebody went."""
    p = np.stack([u * 5.2 + 1.7, v * 2.3, 0 * u], 1)
    h = noise(p, 5) * 0.55 + noise(p * 2.3, 9) * 0.25 + 0.55 - 2.6 * ((u - 0.5) ** 2 + (v - 0.5) ** 2 * 0.8)
    c = np.tile(linear("#5f9fb4"), (len(u), 1))
    c[h > 0.1] = linear("#3f6f86")
    c[h > 0.15] = linear("#ecc987")
    c[h > 0.34] = linear("#93ad55")
    c[h > 0.62] = linear("#a8743f")
    way = 0.32 + 0.36 * u + 0.09 * np.sin(u * 11)
    c[(np.abs(v - way) < 0.022) & (u > 0.2) & (u < 0.8) & ((u * 14) % 1 < 0.66)] = linear("#c8475c")
    c[(np.abs(np.abs(u - 0.8) * 2.4 - np.abs(v - 0.32 - 0.36 * 0.8 - 0.09 * math.sin(8.8))) < 0.025) & (np.abs(u - 0.8) < 0.04)] = linear("#a8334a")
    c[(np.minimum(u, 1 - u) < 0.02) | (np.minimum(v, 1 - v) < 0.045)] = linear("#7a4a2c")
    return c


def painted_sky(u, v):
    """The stars over the city, joined into figures."""
    c = linear("#2d4577") * (1 - v)[:, None] + linear("#22315c") * v[:, None]
    spots = np.array([(0.08, 0.3), (0.16, 0.62), (0.25, 0.78), (0.33, 0.55), (0.29, 0.25), (0.45, 0.35), (0.53, 0.68), (0.62, 0.8), (0.6, 0.22), (0.7, 0.45), (0.8, 0.3), (0.89, 0.6), (0.93, 0.82)])
    for i, (a, b) in enumerate(spots):
        if i % 4 != 3 and i + 1 < len(spots):
            d = spots[i + 1] - spots[i]
            t = np.clip(((u - a) * d[0] + (v - b) * d[1]) / (d @ d), 0, 1)
            if np.linalg.norm(d) < 0.55:
                c[np.hypot((u - a - t * d[0]) * 2.4, v - b - t * d[1]) < 0.016] = linear("#8fa8d8")
    for i, (a, b) in enumerate(spots):
        c[np.sqrt(np.abs(u - a) * 2.4) + np.sqrt(np.abs(v - b)) < (0.42 if i % 3 == 0 else 0.33)] = linear("#ffe6a0")
    c[(np.minimum(u, 1 - u) < 0.02) | (np.minimum(v, 1 - v) < 0.045)] = linear("#f0cf7a")
    return c


def spyglass(x, z, seed):
    """On three legs, looking up."""
    out = [log((math.sin(a) * 0.5, 0, math.cos(a) * 0.5), (math.sin(a) * 0.05, 1.3, math.cos(a) * 0.05), 0.07, 0.07, PLANK[i], seed + i, rough=0.006) for i, a in enumerate((0.3, 2.4, 4.5))]
    out += [ball_of(0, 1.34, 0, 0.11, BRASS, seed, "plain", 10)]
    out += [lathe([(0.08, -0.6), (0.08, 0), (0.105, 0), (0.105, 0.45), (0.14, 0.45), (0.14, 0.85), (0.11, 0.85), (0, 0.82)], BRASS, "plain", seed, 12).put(rot=(0.95, -0.7, 0)).put((0, 1.45, 0)), lathe([(0.112, 0.05), (0.112, 0.38)], "#33405c", "leather", seed, 12).put(rot=(0.95, -0.7, 0)).put((0, 1.45, 0))]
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
    # What the two houses are for, painted on them; a lamp over the door, flowers, a glass to look through.
    out += [q.put((-2.75, 0, 0.2)) for q in mural(2.68, 1.2, 2.62, 0.62, painted_map, seed)] + [q.put((2.75, 0, -0.2)) for q in mural(2.58, 1.2, 2.14, 0.62, painted_sky, seed + 1)]
    out += hanging(0, 3.12, 1.72, seed + 230, 0.85, 0.06) + spyglass(-5.0, 2.75, seed + 232)
    out += [leaves((x, 0.3, z), 0.34, 30, GREENS, seed + 235 + i, FLOWERS) for i, (x, z) in enumerate(((-0.95, 2.35), (1.0, 2.25), (4.75, 1.65)))]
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
    ground = flat([(-W, 0.05, D), (W, 0.05, D), (W, 0.05, -D), (-W, 0.05, -D)], "#e2c48e", "plain", 72, 42, 0.0, seed, (0, 1, 0))
    # Trodden darker before every target and man of straw.
    trod = sum(np.exp(-((ground.p[:, 0] - x) ** 2 + (ground.p[:, 2] - z) ** 2) / 0.7) for x, z in ((-3.4, 1.9), (-0.6, 1.7), (2.4, 1.7), (-3.9, -0.6), (-1.3, -0.6), (1.3, -0.6)))
    # A path worn from the way in to the targets and along them; where men of straw were dragged and people slid; heaps their feet threw up.
    x, z = ground.p[:, 0], ground.p[:, 2]
    near = lambda a, b, wide: np.exp(-((np.hypot(x - a[0] - (b[0] - a[0]) * (t := np.clip(((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1)), z - a[1] - (b[1] - a[1]) * t) + 0.08 * noise(ground.p * 2.2, seed + 1)) / wide) ** 2)
    path = np.clip(sum(near(a, b, 0.42) for a, b in (((5, -0.9), (1.4, -0.3)), ((1.4, -0.3), (-4.1, -0.4)), ((-0.6, 1.9), (-1.3, -0.4)), ((2.6, 1.9), (1.4, -0.3)))), 0, 1)
    drag = np.clip(sum(near(a, b, 0.1) for a, b in (((-3.3, 1.5), (-2.2, 2.4)), ((-3.05, 1.35), (-1.95, 2.25)), ((-0.4, 1.2), (0.9, 2.3)), ((2.7, 1.2), (4.2, 1.0)), ((2.65, 1.45), (4.1, 1.3)), ((3.2, -0.7), (2.1, 0.5)))), 0, 1)
    thrown = np.clip(sum(near(a, b, 0.16) for a, b in (((-4.1, 1.75), (-3.9, 2.3)), ((-1.35, 1.5), (-1.2, 2.2)), ((1.75, 1.45), (1.8, 2.1)))), 0, 1)
    ground.color = ground.color * (1 + 0.18 * noise(ground.p * 0.9, seed) + 0.08 * noise(ground.p * 4.5, seed + 2) - 0.2 * np.clip(trod, 0, 1) - 0.2 * path - 0.34 * drag + 0.2 * thrown)[:, None]
    ground.p[:, 1] += 0.05 * thrown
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
    # Who practises after dark has two lanterns, on arms that bring them before the targets.
    for i, px in enumerate((-W + 2.7, 0)):
        out += [log((px, 0.9, -D), (px, 2.75, -D), 0.17, 0.17, TIMBER[i], seed + 120 + i, rough=0.012, n=3), log((px, 2.62, -D - 0.12), (px, 2.62, -D + 1.55), 0.1, 0.1, TIMBER[2], seed + 122 + i, rough=0.01), log((px, 1.95, -D + 0.05), (px, 2.58, -D + 0.75), 0.08, 0.08, TIMBER[1], seed + 124 + i, rough=0.008)]
        out += [log((px, 2.42, -D + 1.45), (px, 2.6, -D + 1.45), 0.03, 0.03, IRON, seed + 126, "iron", rough=0.0)] + lantern((px, 1.85, -D + 1.45), seed + 128 + i, 0.8)
    # Shafts in the targets, more of them in a tub, wooden swords in a stand, small flags on the posts.
    for i, (x, y) in enumerate(((-4.1, 1.55), (-3.75, 1.2), (-1.5, 1.7), (-1.15, 1.32), (-1.32, 1.05), (1.45, 1.4))):
        out += [log((x, y, -1.6), (x + 0.05, y + 0.12, -0.95), 0.035, 0.035, PLANK[2], seed + 90 + i, rough=0.0), hewn(0.13, 0.02, 0.16, ("#c8475c", "#fdf5e2")[i % 2], seed, "plain").put(rot=(math.pi / 2 - 0.18, 0, 0.4)).put((x + 0.045, y + 0.11, -1.02))]
    out += [lathe([(0.22, 0), (0.26, 0.5), (0.22, 0.5), (0.2, 0.35), (0, 0.35)], PLANK[1], "wood", seed + 97, 11).put((0.4, 0, -0.35))]
    for i in range(6):
        a = i * 1.05
        out += [log((0.4 + math.cos(a) * 0.08, 0.3, -0.35 + math.sin(a) * 0.08), (0.4 + math.cos(a) * 0.19, 1.0, -0.35 + math.sin(a) * 0.19), 0.03, 0.03, PLANK[2], seed + i, rough=0.0), hewn(0.12, 0.02, 0.16, ("#fdf5e2", "#c8475c")[i % 2], seed, "plain").put((0.4 + math.cos(a) * 0.185, 0.96, -0.35 + math.sin(a) * 0.185), (0, a, 0))]
    out += [log((-4.78, y, -1.1), (-4.78, y, 0.75), 0.1, 0.1, TIMBER[2], seed + 98, rough=0.01) for y in (0.35, 1.0)]
    for i, z in enumerate((-0.9, -0.45, 0.0, 0.45)):
        out += [log((-4.4, 0.08, z), (-4.74, 1.45, z), 0.09, 0.05, PLANK[i % 4], seed + 100 + i, rough=0.004), log((-4.66, 1.1, z - 0.17), (-4.66, 1.1, z + 0.17), 0.07, 0.07, TIMBER[1], seed + 104, rough=0.004)]
    for i, (x, z) in enumerate(((-W, D), (W, D - 2.2), (W, -D), (-W, -D))):
        out.append(log((x, 1.1, z), (x, 2.5, z), 0.08, 0.08, TIMBER[1], seed + 110 + i, rough=0.008))
        out += sheet(lambda u, v, x=x, z=z, i=i: (x + 0.04 + u * 0.85, 2.42 - 0.28 * u + (v - 0.5) * -0.62 * (1 - u) - 0.03, z + 0.07 * math.sin(u * 6 + i)), ("#3f6cab", "#f0c860")[i % 2], 8, 3, "cloth")
    for i in range(3):
        out += [lathe([(0.55, 0), (0.6, 0.3), (0.35, 0.8), (0, 0.95)], "#dcb867", "cloth", seed + 80 + i, 12, 0.05).put((3.6 + 0.5 * (i % 2), 0, -2.1 + 0.6 * i))]
    return out


def great_compass(seed=84000):
    """A globe in rings of brass on the guild's star: it shows where one is, and how little of the rest is known."""
    out = plinth(seed, ((2.0, 0, 0.3), (1.55, 0.3, 0.6)))
    out += [q.put(rot=(-math.pi / 2, 0, 0)).put((0, 0.62, 0)) for q in star(0, 0, 0, 1.45, ("#35609e", "#f6cf6a"), seed)]
    out.append(lathe([(0.5, 0.6), (0.2, 0.85), (0.14, 1.3), (0.34, 1.5), (0, 1.5)], BRASS, "plain", seed, 14))
    globe = lathe([(math.sin(k / 40 * math.pi) * 0.95, -math.cos(k / 40 * math.pi) * 0.95) for k in range(41)], "#5b9cc4", "plain", seed, 72)
    land = noise(globe.p * 1.5 + 3.1, seed) + 0.35 * noise(globe.p * 4 + 1.7, seed + 1)
    globe.color[land > 0.02] = linear("#e6cf92")
    globe.color[land > 0.1] = linear("#a3b45c")
    globe.color[land > 0.5] = linear("#b98a52")
    # Lines round it, and a small flag wherever a party has been.
    marks = [ring(0, 0, 0, 0.955, 0.012, "#e8dcb4", seed, (0, a, 0)) for a in np.arange(3) * math.pi / 3] + [ring(0, 0, 0, 0.955, 0.012, "#e8dcb4", seed, (math.pi / 2, 0, 0))]
    for i, (a, b) in enumerate(((0.2, 0.5), (0.75, 0.15), (-0.5, 0.7), (-0.15, -0.05))):
        d = np.array([math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b)])
        marks += [log(tuple(d * 0.94), tuple(d * 1.12), 0.02, 0.02, IRON, seed, "plain", rough=0.0), flat([tuple(d * 1.12), tuple(d * 1.12 + [0.15, 0.04, 0.02]), tuple(d * 1.12 + [0.0, 0.1, 0.0]), tuple(d * 1.12 + [0, 0.1, 0])], "#d8475c", "plain", facing=(0, 0, 1))]
    out += [q.put((0, 2.45, 0), (0, 0, 0.4)) for q in [globe] + marks]
    # Who sets out leaves something on the steps.
    out += [leaves((x, 0.42, z), 0.17, 24, GREENS, seed + 20 + i, FLOWERS) for i, (x, z) in enumerate(((-1.45, 1.0), (1.35, 1.12), (1.62, 0.72)))]
    out += [lathe([(0.06, 0), (0.06, h), (0, h)], "#fdf1d6", "plain", seed + i, 8).put((x, 0.3, 1.72)) for i, (x, h) in enumerate(((-0.35, 0.22), (-0.15, 0.32), (0.08, 0.16)))]
    out += [ball_of(x, 0.3 + h + 0.07, 1.72, 0.05, "#ffcf70", seed, "glow", 7) for x, h in ((-0.35, 0.22), (-0.15, 0.32), (0.08, 0.16))]
    return out + [ring(0, 2.45, 0, 1.18, 0.055, BRASS, seed, (0, a, b)) for a, b in ((0, 0), (1.2, 0.3), (math.pi / 2, 0))] + [ring(0, 2.45, 0, 1.25, 0.055, BRASS, seed, (math.pi / 2, 0, 0.4))]


def expedition(seed=85000):
    """What a party that is about to leave has round it: a map held down by stones, packs, rope, a crate of provisions."""
    r = np.random.default_rng(seed)
    curl = lambda u, v: 0.05 + 0.1 * max(0, abs(u - 0.5) * 2 - 0.8) * 4 + 0.012 * math.sin(v * 9 + u * 5)
    out = sheet(lambda u, v: ((u - 0.5) * 1.7, curl(u, v), (v - 0.5) * 1.15), "#f0ddb0", 18, 10, "cloth")
    for p in out:
        x, z = p.p[:, 0], p.p[:, 2]
        land = noise(np.stack([x * 2.1, x * 0, z * 2.1], 1) + 2.3, seed)
        p.color[land > 0.02] = linear("#c9c98a")
        p.color[land > 0.3] = linear("#a08a5c")
    # Drawn on it: rooms and the ways between them, a cross where they mean to go, a rose.
    line = lambda a, b, c="#6b3f2a", w=0.035: log((a[0], 0.09, a[1]), (b[0], 0.09, b[1]), w, 0.02, c, seed, "plain", rough=0.0)
    for x, z, w, d in ((-0.55, 0.22, 0.17, 0.12), (-0.2, -0.12, 0.13, 0.15), (0.17, 0.2, 0.18, 0.1), (0.5, -0.12, 0.13, 0.13)):
        q = [(x - w, z - d), (x + w, z - d), (x + w, z + d), (x - w, z + d)]
        out += [line(a, b) for a, b in zip(q, q[1:] + q[:1])]
    out += [line(a, b, "#8a5a38", 0.025) for a, b in (((-0.4, 0.14), (-0.3, -0.02)), ((-0.08, 0.02), (0.02, 0.14)), ((0.33, 0.12), (0.42, 0.02)))]
    out += [line((0.5 - s * 0.07, -0.19), (0.5 + s * 0.07, -0.05), "#b03a30", 0.045) for s in (-1, 1)]
    out += [flat([(-0.62 + math.cos(k * math.pi / 2 + e) * f, 0.1, -0.3 + math.sin(k * math.pi / 2 + e) * f) for e, f in ((0, 0.15), (0.6, 0.05), (math.pi, 0.02), (-0.6, 0.05))], "#35609e" if k % 2 else "#6b3f2a", "plain", facing=(0, 1, 0)) for k in range(4)]
    out += [hewn(0.2, 0.16, 0.12, PALE[i], seed + 10 + i, cut=0.05, rough=0.02).put((x, 0.1, z), (0, i, 0)) for i, (x, z) in enumerate(((-0.72, -0.45), (0.7, 0.44), (0.74, -0.42)))]
    out += pack(-1.25, -0.75, seed + 20) + pack(1.3, -0.7, seed + 22, "#6f7a45") + box_(1.0, 0, -1.6, 0.62, seed + 30, 0.2)
    out += coil(-0.85, 0, -1.45, seed + 40)
    return out


THINGS = {
    "expedition": expedition,
    "adventurers-hall": adventurers_hall,
    "adventurers-lodging": adventurers_lodging,
    "adventurers-maps": adventurers_maps,
    "adventurers-board": lambda: quest_board(83500, BLUE),
    "training-yard": training_yard,
    "great-compass": great_compass,
}

if __name__ == "__main__":
    main(THINGS, "adventurers", trim=seen)
