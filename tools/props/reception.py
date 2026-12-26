"""Builds the desk where adventurers sign up: apps/client/public/props/reception.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/reception.py -- [name ...]

It is seen from one place, by somebody who stands before the counter: only what shows from there is built.
The counter stands at the origin along x, the one who serves behind it (-z), the visitor before it.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import linear, rope  # noqa: E402  isort: skip
from adventurers import GOLD  # noqa: E402
from campus import ball_of, hanging, star  # noqa: E402
from town import (  # noqa: E402
    BRASS, FLOWERS, GREENS, IRON, PLANK, TIMBER,
    boards, flat, hewn, lathe, leaves, log, main, pick, sheet,
)

# Finer than the city's: here one stands before things.
STEPS = np.array([1500] * 3 + [63] * 3 + [512] * 2 + [200] * 3)
WALL = -3.5
LINEN = "#f3e6cc"
PAPER = ["#f8edd6", "#f3e4c4", "#fbf3e2", "#efdcb6"]
SPINES = ["#7a3f38", "#35609e", "#6d5a34", "#4c6b4a", "#8a5a38", "#5a4664", "#a8743c"]


def book(x, y, z, wide, high, deep, color, seed, tip=0.0):
    """A ledger standing on a shelf, its spine to the front, with two bands on it."""
    out = [hewn(wide, deep, high, color, seed, "leather", cut=0.012, rough=0.003).put((0, high / 2, 0))]
    out += [hewn(wide + 0.008, 0.02, 0.022, BRASS if seed % 3 else LINEN, seed + k, "plain", cut=0.004, rough=0).put((0, high * f, deep / 2)) for k, f in enumerate((0.2, 0.8))]
    return [q.put(rot=(0, 0, tip)).put((x, y, z)) for q in out]


def lying(x, y, z, w, d, h, color, seed, turn_=0.0):
    """A closed book on its side: covers and the pages between them."""
    out = [hewn(w, d, 0.016, color, seed + k, "leather", cut=0.006, rough=0.002).put((0, v, 0)) for k, v in enumerate((0.008, h - 0.008))]
    out += [hewn(w - 0.03, d - 0.03, h - 0.03, PAPER[1], seed, "plain", cut=0.005, rough=0.002).put((0.006, h / 2, 0)), hewn(0.02, d, h, color, seed + 3, "leather", cut=0.006, rough=0.002).put((-w / 2, h / 2, 0))]
    return [q.put((x, y, z), (0, turn_, 0)) for q in out]


def roll(x, y, z, long, rad, seed, rot=(math.pi / 2, 0, 0)):
    """A sheet rolled up and tied; its end shows how it is wound."""
    c = PAPER[seed % 4]
    out = [lathe([(0, 0), (rad * 0.35, 0.003), (rad * 0.4, 0.012), (rad * 0.72, 0.0), (rad, 0.004), (rad, long)], c, "plain", seed, 12)]
    out.append(lathe([(rad + 0.004, long * 0.24), (rad + 0.004, long * 0.32)], SPINES[seed % 3], "cloth", seed, 12))
    return [q.put(rot=(math.pi, 0, 0)).put((0, long, 0)).put(rot=rot).put((x, y, z)) for q in out]


def pigeonholes(x0, x1, y0, y1, cols, rows, seed):
    """Where the papers of everybody are kept: square holes full of rolls and ledgers."""
    r = np.random.default_rng(seed)
    D, z = 0.5, WALL + 0.32
    out = [flat([(x0, y0, WALL + 0.09), (x1, y0, WALL + 0.09), (x1, y1, WALL + 0.09), (x0, y1, WALL + 0.09)], "#5d3b28", "wood", 12, 10, facing=(0, 0, 1))]
    xs, ys = np.linspace(x0, x1, cols + 1), np.linspace(y0, y1, rows + 1)
    out += [hewn(0.055, D, y1 - y0 + 0.06, TIMBER[i % 3], seed + i, "wood", n=9, cut=0.012, rough=0.006).put((x, (y0 + y1) / 2, z)) for i, x in enumerate(xs)]
    out += [log((x0 - 0.02, y, z), (x1 + 0.02, y, z), 0.05, D + 0.02, TIMBER[(i + 1) % 3], seed + 30 + i, rough=0.006, n=11, cut=0.012) for i, y in enumerate(ys)]
    out += [log((x0 - 0.1, y1 + 0.08, z + 0.03), (x1 + 0.1, y1 + 0.08, z + 0.03), 0.12, D + 0.14, TIMBER[2], seed + 40, rough=0.01, n=9)]
    w, h = xs[1] - xs[0], ys[1] - ys[0]
    for i in range(cols):
        for j in range(rows):
            x, y, s = xs[i] + w / 2, ys[j] + 0.027, seed + 100 + 17 * i + 5 * j
            kind = (i * 3 + j * 5 + int(r.integers(2))) % 5
            if kind < 2:
                a = x - w / 2 + 0.06
                while a < x + w / 2 - 0.09:
                    b = r.uniform(0.045, 0.085)
                    out += book(a + b / 2, y, z + r.uniform(-0.02, 0.05), b, h * r.uniform(0.62, 0.82), 0.34, pick(r, SPINES), int(r.integers(9999)))
                    a += b + 0.006
                    if r.random() < 0.16:
                        break
            elif kind < 4:
                rad = r.uniform(0.045, 0.06)
                for row, n in enumerate((3, 2, 1)[: 2 + int(r.integers(2))]):
                    for k in range(n):
                        out += roll(x + (k - (n - 1) / 2) * rad * 2.04, y + rad + row * rad * 1.76, z - 0.2, 0.42 + r.uniform(0, 0.05), rad, int(r.integers(9999)))
            else:
                for k in range(4 + int(r.integers(4))):
                    out.append(hewn(w * r.uniform(0.62, 0.78), 0.34, 0.016, pick(r, PAPER), int(r.integers(9999)), "plain", cut=0.003, rough=0.004).put((x + r.uniform(-0.012, 0.012), y + 0.01 + 0.019 * k, z + r.uniform(-0.01, 0.04)), (0, r.uniform(-0.08, 0.08), 0)))
    return out


def tall_window(x, y, w, h, seed):
    """Small panes in lead, and an afternoon behind them."""
    z = WALL + 0.04
    pane = flat([(x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y + h, z), (x - w / 2, y + h, z)], "#ffffff", "glow", 28, 40, 0, seed, (0, 0, 1), 0)
    t, u = (pane.p[:, 1] - y) / h, (pane.p[:, 0] - x) / w
    sky = linear("#fff0c8") * (1 - t[:, None]) + linear("#cfe6f2") * t[:, None]
    # The roofs across the yard, pale in the light, and the crown of a tree.
    roofs = t < 0.24 + 0.1 * np.abs((u * 3.1 + 0.4) % 1 - 0.5) * 2
    sky[roofs] = linear("#a9bfd2")
    sky[t < 0.13] = linear("#f0dcb4")
    tree = (u - 0.3) ** 2 * 3.2 + (t - 0.2) ** 2 * 2.6 < 0.075 + 0.012 * np.sin(np.arctan2(t - 0.2, u - 0.3) * 9)
    sky[tree] = linear("#b7cf8e")
    pane.color = sky
    out = [pane]
    for i, a in enumerate(np.linspace(-w / 2, w / 2, 5)[1:-1]):
        out.append(hewn(0.022, 0.03, h, IRON, seed + i, "iron", rough=0.002).put((x + a, y + h / 2, z + 0.02)))
    out += [log((x - w / 2, y + h * k / 6, z + 0.02), (x + w / 2, y + h * k / 6, z + 0.02), 0.022, 0.03, IRON, seed + 5 + k, "iron", rough=0.002) for k in range(1, 6)]
    out += [hewn(0.13, 0.2, h + 0.24, TIMBER[0], seed + 12 + s, "wood", rough=0.012, n=5).put((x + s * (w / 2 + 0.06), y + h / 2, z + 0.06)) for s in (-1, 1)]
    out += [log((x - w / 2 - 0.16, y + h + 0.08, z + 0.07), (x + w / 2 + 0.16, y + h + 0.08, z + 0.07), 0.16, 0.2, TIMBER[2], seed + 15, n=5), log((x - w / 2 - 0.22, y - 0.06, z + 0.18), (x + w / 2 + 0.22, y - 0.06, z + 0.18), 0.09, 0.46, PLANK[1], seed + 16, n=5, rough=0.008)]
    # Curtains, drawn back and tied.
    for s in (-1, 1):
        def hang(a, v, s=s):
            tie = math.exp(-(((v - 0.62) / 0.2) ** 2))
            wide = 0.46 * (1 - 0.55 * tie)
            return (x + s * (w / 2 + 0.16 - wide * a + 0.02), y + h + 0.14 - (h + 0.05) * v, z + 0.2 + 0.035 * math.sin(a * 17 + s) * (0.5 + v))
        out += sheet(hang, "#4f74a8", 14, 16, "cloth", lambda u, v: np.where((v > 0.93)[:, None], linear("#e6bf5a"), linear("#4a72ad")) * (1 + 0.16 * np.sin(u * 17))[:, None])
        out += [rope([(x + s * (w / 2 + 0.2), y + h * 0.42, z + 0.13), (x + s * (w / 2 + 0.02), y + h * 0.4, z + 0.27), (x + s * (w / 2 - 0.05), y + h * 0.42, z + 0.16)], 0.02, "#e6bf5a", seed + 20, 0.2, "cloth", 12, 6)]
    out += [log((x - w / 2 - 0.42, y + h + 0.17, z + 0.2), (x + w / 2 + 0.42, y + h + 0.17, z + 0.2), 0.045, 0.045, TIMBER[1], seed + 22, rough=0.002, n=5)]
    out += [ball_of(x + s * (w / 2 + 0.44), y + h + 0.17, z + 0.2, 0.05, BRASS, seed) for s in (-1, 1)]
    return out


def pot(x, y, z, seed, s=1.0, flowers=()):
    return [lathe([(0.07 * s, 0), (0.1 * s, 0.13 * s), (0.115 * s, 0.14 * s), (0.115 * s, 0.17 * s), (0.09 * s, 0.17 * s), (0, 0.14 * s)], "#c07a55", "plain", seed, 16).put((x, y, z)), leaves((x, y + 0.26 * s, z), 0.17 * s, 46, GREENS, seed + 1, flowers)]


def room(seed=91000):
    """Behind the counter: plaster between timbers, a window to the yard, the guild's banner, and everybody's papers."""
    X, TOP = 5.6, 4.35
    r = np.random.default_rng(seed)
    out = [flat([(-X, 1.12, WALL), (X, 1.12, WALL), (X, TOP, WALL), (-X, TOP, WALL)], "#efdfc2", "plaster", 56, 18, 0.012, seed, (0, 0, 1))]
    out += [q.put((0, 0, WALL + 0.04)) for q in boards(-X, X, 0.05, 1.1, ["#7d5236", "#89593a", "#744b32"], seed + 1, 0.05, 0.3)]
    out += [log((-X, 1.14, WALL + 0.09), (X, 1.14, WALL + 0.09), 0.1, 0.17, TIMBER[2], seed + 2, rough=0.008, n=18)]
    out += [hewn(0.26, 0.26, TOP, TIMBER[i % 3], seed + 3 + i, "wood", n=9, rough=0.02, cut=0.035).put((x, TOP / 2, WALL + 0.1)) for i, x in enumerate((-4.7, -1.42, 1.42, 4.7))]
    out += [log((-X, 3.72, WALL + 0.12), (X, 3.72, WALL + 0.12), 0.24, 0.26, TIMBER[1], seed + 8, rough=0.02, n=16)]
    # Braces from the posts up to the beam, and beams that come towards whoever looks.
    out += [log((x + s * 0.06, 3.06, WALL + 0.12), (x + s * 0.62, 3.64, WALL + 0.12), 0.15, 0.17, TIMBER[2], seed + 9 + i, rough=0.012) for i, (x, s) in enumerate(((-1.42, -1), (1.42, 1), (-4.7, 1), (4.7, -1)))]
    out += [log((x, 3.98, WALL), (x, 3.98, 1.2), 0.24, 0.26, TIMBER[i % 3], seed + 14 + i, rough=0.02, n=8) for i, x in enumerate((-4.7, -1.42, 1.42, 4.7))]
    out += [flat([(-X, 4.14, WALL), (X, 4.14, WALL), (X, 4.14, 1.2), (-X, 4.14, 1.2)], "#8d6343", "wood", 30, 12, 0, seed, (0, -1, 0))]
    out += [flat([(-X, 0, WALL), (X, 0, WALL), (X, 0, 0), (-X, 0, 0)], "#9a6e4a", "wood", 20, 6, 0, seed, (0, 1, 0))]
    # The banner hangs from the beam, and she stands before it.
    top, long, wide = 3.5, 2.35, 1.72
    def cloth(u, v):
        x = (u - 0.5) * wide
        return (x, top - long * v - (0.22 * (1 - abs(u - 0.5) * 2) * v**6), WALL + 0.34 + 0.05 * math.sin(u * 11 + v * 2) * (0.25 + v))
    def paint(u, v):
        c = np.tile(linear("#35609e"), (len(u), 1))
        c[(np.abs(u - 0.5) > 0.435) & (np.abs(u - 0.5) < 0.465)] = linear("#e6bf5a")
        c[v > 0.955] = linear("#e6bf5a")
        return c * (1 + 0.14 * np.sin(u * 11 + v * 2 + 0.8))[:, None]
    out += sheet(cloth, "#35609e", 40, 44, "cloth", paint)
    out += [log((-wide / 2 - 0.16, top + 0.02, WALL + 0.34), (wide / 2 + 0.16, top + 0.02, WALL + 0.34), 0.065, 0.065, TIMBER[0], seed + 20, rough=0.004, n=5)]
    out += [ball_of(s * (wide / 2 + 0.19), top + 0.02, WALL + 0.34, 0.06, BRASS, seed) for s in (-1, 1)]
    out += [rope([(s * wide * 0.4, top + 0.04, WALL + 0.34), (s * wide * 0.4, 3.62, WALL + 0.26)], 0.018, "#c9a86e", seed, 0.2, "cloth", 6, 6) for s in (-1, 1)]
    out += star(0, 2.72, WALL + 0.43, 0.56, GOLD, seed)
    # To the left the window, with plants on its sill and what new members carry off below it.
    out += tall_window(-3.05, 1.62, 1.5, 1.78, seed + 200)
    out += pot(-3.55, 1.605, WALL + 0.28, seed + 230, 1.25, FLOWERS[2:]) + pot(-2.62, 1.605, WALL + 0.26, seed + 240, 1.0) + lying(-3.1, 1.605, WALL + 0.28, 0.3, 0.2, 0.06, SPINES[0], seed, 0.3)
    # To the right the papers of everybody who ever signed up.
    out += pigeonholes(1.72, 4.42, 1.24, 3.18, 7, 5, seed + 300)
    out += lying(2.3, 3.32, WALL + 0.35, 0.42, 0.3, 0.09, SPINES[1], seed + 3, 0.2) + lying(2.28, 3.41, WALL + 0.35, 0.36, 0.28, 0.07, SPINES[4], seed + 4, -0.1)
    out += [q for k, a in enumerate((3.2, 3.31, 3.42)) for q in roll(a, 3.375, WALL + 0.12, 0.5, 0.052, seed + k)] + pot(4.05, 3.32, WALL + 0.36, seed + 250, 0.95)
    # A warm light on either side of her.
    out += hanging(-1.42, 3.88, -1.75, seed + 400, 0.85, 0.42) + hanging(1.42, 3.88, -1.75, seed + 410, 0.85, 0.42)
    return out


def counter(seed=92000):
    """Broad boards, worn by elbows, and what is needed to make an adventurer of somebody."""
    Y, X = 1.05, 3.9
    out = []
    for i, (z0, z1) in enumerate(((-0.42, -0.13), (-0.13, 0.16), (0.16, 0.47))):
        q = hewn(z1 - z0 - 0.006, 0.09, 2 * X, PLANK[(i * 2 + 1) % 4], seed + i, "wood", n=60, cut=0.012, rough=0.006).put(rot=(math.pi / 2, 0, 0)).put(rot=(0, math.pi / 2, 0)).put((0, Y - 0.045, (z0 + z1) / 2))
        out.append(q)
    out += [log((-X, Y - 0.14, 0.42), (X, Y - 0.14, 0.42), 0.1, 0.07, TIMBER[1], seed + 5, rough=0.004, n=20)]
    out += [q.put((0, 0, 0.36)) for q in boards(-X, X, 0, Y - 0.16, ["#7d5236", "#89593a", "#744b32"], seed + 6, 0.05, 0.4)]
    # The runner in the guild's blue lies across the middle and hangs down before it.
    def runner(u, v):
        x = (u - 0.5) * 1.5
        return (x, Y + 0.008, -0.36 + v / 0.62 * 0.84) if v < 0.62 else (x, Y + 0.004 - (v - 0.62) * 1.4, 0.485 + 0.012 * math.sin(u * 16))
    def dyed(u, v):
        c = np.tile(linear("#3f6cab"), (len(u), 1))
        c[(np.abs(u - 0.5) > 0.44) & (np.abs(u - 0.5) < 0.47)] = linear("#e6bf5a")
        return c
    out += sheet(runner, "#3f6cab", 48, 40, "cloth", dyed)
    # The register lies open on the left, turned towards her.
    x, z = -1.36, 0.02
    reg = [hewn(0.98, 0.62, 0.03, "#7a4630", seed + 10, "leather", cut=0.01, rough=0.002).put((0, 0.015, 0))]
    for s in (-1, 1):
        reg.append(hewn(0.44, 0.56, 0.05, PAPER[1], seed + 11, "plain", cut=0.01, rough=0.002).put((s * 0.225, 0.05, 0)))
        page = flat([(0, 0.078, 0.28), (s * 0.45, 0.078, 0.28), (s * 0.45, 0.078, -0.28), (0, 0.078, -0.28)], PAPER[2], "plain", 10, 2, 0, seed, (0, 1, 0), 0.02)
        page.p[:, 1] += 0.032 * np.sin(np.minimum(1, np.abs(page.p[:, 0]) / 0.3) * math.pi)
        reg.append(page)
        for i, a in enumerate(np.linspace(-0.2, 0.22, 9)):
            if s > 0 and i > 5:
                break
            b = 0.36 - 0.06 * ((i * 7) % 4) / 2
            reg.append(log((s * 0.08, 0.108 if True else 0, a), (s * b, 0.098, a), 0.011, 0.006, "#5a4a52", seed, "plain", rough=0.0))
    reg += [flat([(0.018, 0.083, -0.27), (0.045, 0.083, -0.27), (0.045, 0.1, 0.33), (0.018, 0.1, 0.33)], "#a8443f", "cloth", facing=(0, 1, 0))]
    out += [q.put((x, Y, z), (0, 0.16, 0)) for q in reg]
    # Ink and quill.
    out += [lathe([(0.07, 0), (0.078, 0.05), (0.04, 0.09), (0.036, 0.115), (0.046, 0.12), (0.03, 0.12), (0, 0.1)], "#2f4468", "plain", seed + 20, 18).put((-0.66, Y, -0.16))]
    def feather(u, v):
        w = 0.052 * math.sin(math.pi * min(1, 0.1 + v * 0.9)) ** 0.7 * (0 if v < 0.18 else 1)
        return (-0.66 + 0.2 * v + 0.05 * v * v + (u - 0.5) * 2 * w * 0.8, Y + 0.1 + 0.46 * v, -0.16 - 0.05 * v + (u - 0.5) * w)
    out += sheet(feather, "#fdf6e6", 4, 14, "plain", lambda u, v: np.where((np.abs(u - 0.5) < 0.13)[:, None], linear("#d8c39a"), linear("#fdf6e6")))
    out += [rope([(-0.66, Y + 0.08, -0.16), (-0.56, Y + 0.33, -0.185), (-0.42, Y + 0.55, -0.21)], 0.006, "#d8c39a", seed, 0, "plain", 10, 5)]
    # A bell to call her by.
    out += [lathe([(0.1, 0), (0.105, 0.02), (0.03, 0.025)], TIMBER[0], "wood", seed, 20).put((0.93, Y, 0.26)), lathe([(0.085, 0.022), (0.08, 0.05), (0.055, 0.085), (0.018, 0.1), (0.012, 0.115), (0.02, 0.125), (0, 0.135)], "#e8b64e", "plain", seed + 1, 22).put((0.93, Y, 0.26))]
    # Forms still to be filled, a stamp on its pad, and the stars new members get to wear.
    r = np.random.default_rng(seed)
    out += [hewn(0.44, 0.58, 0.012, PAPER[k % 4], seed + 30 + k, "plain", cut=0.003, rough=0.003).put((1.42 + r.uniform(-0.015, 0.015), Y + 0.006 + 0.012 * k, -0.02 + r.uniform(-0.015, 0.015)), (0, r.uniform(-0.07, 0.07) - 0.1, 0)) for k in range(7)]
    out += [log((1.27 + 0.02 * (i % 2), Y + 0.09, -0.2 + 0.075 * i), (1.57 - 0.05 * (i % 3), Y + 0.09, -0.225 + 0.075 * i), 0.01, 0.005, "#7a6a66", seed, "plain", rough=0) for i in range(6)]
    out += [hewn(0.2, 0.15, 0.03, TIMBER[0], seed + 40, "wood", cut=0.008, rough=0.002).put((1.86, Y + 0.015, 0.16)), hewn(0.16, 0.11, 0.012, "#2f4468", seed + 41, "cloth", cut=0.003, rough=0.001).put((1.86, Y + 0.034, 0.16))]
    out += [lathe([(0.055, 0), (0.055, 0.035), (0.022, 0.06), (0.028, 0.12), (0.034, 0.16), (0, 0.185)], "#a8443f", "plain", seed + 42, 16).put((1.86, Y + 0.04, 0.16))]
    out += [hewn(0.52, 0.36, 0.03, PLANK[3], seed + 45, "wood", cut=0.008, rough=0.002).put((2.4, Y + 0.015, 0.0))]
    out += [hewn(w, d, 0.06, PLANK[0], seed + 46, "wood", cut=0.006, rough=0.002).put((2.4 + a, Y + 0.05, b)) for w, d, a, b in ((0.52, 0.02, 0, 0.17), (0.52, 0.02, 0, -0.17), (0.02, 0.36, 0.25, 0), (0.02, 0.36, -0.25, 0))]
    out += [q.put(rot=(-math.pi / 2, 0, 0)).put((2.24 + 0.16 * (i % 3), Y + 0.034, -0.08 + 0.16 * (i // 3)), (0, i * 0.7, 0)) for i in range(6) for q in star(0, 0, 0, 0.075, GOLD, seed)]
    # Ledgers piled up at the left end, with a pot of flowers on them.
    y = Y
    for k, (w, d, h) in enumerate(((0.5, 0.36, 0.1), (0.46, 0.34, 0.08), (0.42, 0.32, 0.09))):
        out += lying(-2.35 + 0.02 * k, y, -0.05, w, d, h, SPINES[(k * 2 + 1) % 7], seed + 60 + 5 * k, 0.16 * (1 - k))
        y += h
    return out + pot(-2.35, y, -0.05, seed + 80, 1.15, FLOWERS[:3])


def form(seed=93000):
    """The papers she puts before whoever wants to join."""
    out = [hewn(0.5, 0.66, 0.006, c, seed + k, "plain", cut=0.002, rough=0.002).put((a, 0.004 + 0.007 * k, b), (0, t, 0)) for k, (c, a, b, t) in enumerate(((PAPER[3], 0.03, -0.02, -0.12), (PAPER[1], -0.02, 0.01, 0.07), (PAPER[2], 0, 0, 0.0)))]
    line = lambda x0, x1, z, w=0.009, c="#6a5a58": log((x0, 0.0225, z), (x1, 0.0225, z), w, 0.004, c, seed, "plain", rough=0)
    out += [line(-0.12, 0.12, -0.26, 0.022, "#35609e")] + [line(-0.2, 0.2 - 0.05 * (i % 3), -0.18 + 0.055 * i) for i in range(4)]
    out += [line(-0.2, -0.06, z) for z in (0.09, 0.15, 0.21)] + [line(a, b, c, 0.007) for a, b, c in ((0.0, 0.2, 0.06), (0.0, 0.2, 0.26))] + [log((x, 0.0225, 0.06), (x, 0.0225, 0.26), 0.007, 0.004, "#6a5a58", seed, "plain", rough=0) for x in (0.0, 0.2)]
    return out


THINGS = {"reception": room, "reception-counter": counter, "reception-form": form}

if __name__ == "__main__":
    main(THINGS, "reception", STEPS)
