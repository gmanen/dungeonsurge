"""Builds the tailors' ground: apps/client/public/props/tailors.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/tailors.py -- [name ...]

With names, only those are built, into `tailors-try.glb`. A piece stands with its front towards +z.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seen import seen  # noqa: E402
from campus import ball_of, basket, filled_boxes, hanging, ivy, lodging, plinth, ring, turned_away  # noqa: E402
from guilds import banner, chimney, quest_board, shed  # noqa: E402
from shapes import linear, rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, DYES, FLOWERS, GREENS, IRON, PALE, PLANK, SLATE, STEEL, TIMBER,
    bolts, cone, door, flat, flower_box, hewn, lantern, lathe, leaves, log, main, sheet, shell, vat, wall_lamp, window, with_gable,
)

PLUM = ["#95587a", "#a56788", "#864d6d", "#b27696"]
CREAM = "#f8ecd4"
WOOD = ["#5f8f9e", "#548290", "#6b9cab"]


def spool(x, y, z, s, color, seed, rot=(0, 0, 0)):
    out = [lathe([(0.42, 0), (0.42, 0.12), (0.2, 0.18), (0, 0.18)], PLANK[0], "wood", seed, 16), lathe([(0.2, 0.18), (0.36, 0.22), (0.38, 0.6), (0.36, 0.98), (0.2, 1.02)], color, "cloth", seed + 1, 16),
           lathe([(0.2, 1.02), (0.42, 1.08), (0.42, 1.2), (0, 1.21)], PLANK[2], "wood", seed + 2, 16)]
    out += [rope([(math.cos(a) * 0.385, 0.27 + 0.105 * k + 0.05 * a / 6.283, math.sin(a) * 0.385) for a in np.linspace(0, 2 * math.pi, 13)], 0.022, "#fff3dc" if k % 3 == 0 else color, seed, 0, "cloth", 18, 4) for k in range(7)]
    for q in out:
        q.p = q.p * s
    return [q.put((x, y, z), rot) for q in out]


def sign_spool(x, y, z):
    return spool(x, y - 0.3, z + 0.05, 0.5, "#f3c65b", 3)


def awning(x0, x1, y, Z, colors, seed, deep=1.25):
    """Striped cloth over a counter, scalloped, on iron stays."""
    out = []
    n = round((x1 - x0) / 0.36)
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        out += sheet(lambda u, v, a=a, b=b: (a + (b - a) * u, (y - 0.62 * v / 0.82 - 0.05 * math.sin(v * 3.8)) if v < 0.82 else y - 0.57 - (v - 0.82) * 1.25 * (0.55 + 0.45 * math.sin(u * math.pi)), Z + 0.05 + deep * min(v / 0.82, 1) + 0.03 * max(0, v - 0.82)), colors[i % 2], 3, 8)
    return out + [log((x, y - 0.9, Z), (x, y - 0.56, Z + deep), 0.05, 0.05, IRON, seed, "iron", rough=0.003) for x in (x0 + 0.05, x1 - 0.05)]


def gown(x, z, color, trim, seed):
    """On a stand before the shop: the finest piece of the week."""
    out = [log((0, 0, 0), (0, 1.0, 0), 0.07, 0.07, TIMBER[1], seed, rough=0.0), lathe([(0.3, 0), (0.26, 0.06), (0.06, 0.12)], TIMBER[0], "wood", seed, 12)]
    skirt = lathe([(0.52, 0.16), (0.46, 0.35), (0.34, 0.75), (0.19, 1.12), (0.2, 1.2), (0.27, 1.5), (0.2, 1.68), (0.08, 1.74), (0.07, 1.86), (0, 1.88)], color, "cloth", seed + 1, 26, 0, (1, 0.85))
    fold = np.arange(len(skirt.p)) % 26
    low = skirt.p[:, 1] < 1.0
    skirt.color[low] *= (1 + 0.14 * np.sin(fold[low] * 1.45))[:, None]
    out += [skirt] + [lathe([(r, y), (r + 0.015, y + 0.05), (r, y + 0.1)], trim, "cloth", seed + 2, 22, 0, (1, 0.85)) for r, y in ((0.53, 0.16), (0.205, 1.1), (0.21, 1.62))]
    return [q.put((x, 0, z)) for q in out]


def wool(x, z, seed):
    """A basket of balls of wool."""
    return basket(x, z, seed) + [ball_of(x + math.cos(i * 1.6) * 0.16 * (i > 0), 0.42 + 0.06 * (i == 0), z + math.sin(i * 1.6) * 0.16 * (i > 0), 0.15, DYES[(seed + i) % 6], seed + i, "cloth", 10) for i in range(5)]


def tailors_hall(seed=60000):
    """Tall windows, for cloth wants light: two gables side by side under plum-coloured tiles, and along the ground a
    row of striped awnings. Over the door the guild's needle and thread."""
    X, Z, EAVE, RIDGE = 6.8, 4.0, 7.8, 11.8
    DOOR = 0.0
    out = shell(X, Z, EAVE, RIDGE, PLUM, CREAM, seed, base=1.0, gap=(-3.4, DOOR, 3.4), gable=(-3.9, 4.6, 11.3))
    out = with_gable(out, 3.9, 4.6, 11.3, Z, EAVE, RIDGE, 0.3, PLUM, CREAM, seed + 300)
    f = lambda q: q.put((0, 0, Z))
    out += [q.put((0, 0.05, 0)) for q in door(DOOR, Z + 0.05, WOOD, seed + 1, 2.6, 1.7)]
    out += [f(log((-X - 0.1, y, 0.02), (X + 0.1, y, 0.02), 0.26, 0.24, TIMBER[1], seed + 2, rough=0.02, n=6)) for y in (3.6,)]
    # Shop windows below with cloth in them, high ones above.
    for s in (-1, 1):
        x = s * 3.9
        out += [f(q) for k in (-1, 0, 1) for q in window(x + k * 1.12, 1.15, 0.98, 1.75, seed + 10 + k + 4 * s, True, False)]
        out += awning(x - 1.85, x + 1.85, 3.5, Z, ("#c8475c" if s < 0 else "#3f87b5", "#fbf1dc"), seed + 20 + s)
        out += [f(q) for k in (-1, 0, 1) for q in window(x + k * 1.2, 4.35, 1.0, 2.6, seed + 24 + k + 4 * s, True, False)]
        out += [q.put((s * 1.3, 0, 0)) for q in wall_lamp(0, 2.0, Z, seed + 32 + s)]
        out += [f(q) for q in banner(s * 1.25, 7.3, 0.16, 0.6, 2.2, "#7a3f62", seed + 34 + s, sign_spool)]
        out += [q for q in flower_box(x, 4.05, Z + 0.3, 3.4, seed + 36 + 20 * s)]
    # A balcony over the door, and on it a spool as high as a man with its needle.
    out += [f(hewn(2.6, 1.2, 0.24, PALE[1], seed + 60, cut=0.06).put((0, 3.7, 0.55)))]
    out += [f(q) for q in spool(0, 3.82, 0.6, 1.5, "#e8b23e", seed + 61)]
    out += [f(log((-1.0, 3.95, 1.2), (0.95, 6.0, 1.05), 0.1, 0.06, STEEL, seed + 64, "plain", rough=0.0)), f(ring(1.0, 6.08, 1.05, 0.12, 0.04, STEEL, seed + 65))]
    out.append(f(rope([(0.6, 4.6, 1.0), (1.1, 5.2, 1.2), (1.35, 5.9, 1.1), (1.0, 6.08, 1.05), (0.5, 6.4, 1.0), (0.2, 6.2, 1.0)], 0.04, "#e8b23e", seed + 66, 0, "cloth", 20, 5)))
    # A little tower on the ridge, with the bell that ends the day.
    c = [log((sx * 0.7, RIDGE - 0.7, sz * 0.7), (sx * 0.7, RIDGE + 1.9, sz * 0.7), 0.2, 0.2, TIMBER[0], seed + 70, rough=0.015) for sx in (-1, 1) for sz in (-1, 1)]
    c += [hewn(1.8, 1.8, 0.9, CREAM, seed + 71, "plaster", cut=0.03).put((0, RIDGE - 0.1, 0)), lathe([(0.42, 0), (0.36, 0.12), (0.26, 0.5), (0.1, 0.62), (0, 0.64)], BRASS, "iron", seed, 14).put((0, RIDGE + 0.95, 0))]
    out += c + cone(1.35, RIDGE + 1.8, RIDGE + 4.0, PLUM, seed + 72)
    out += ivy(-X + 0.2, Z + 0.1, 5, GREENS, seed + 80, FLOWERS[:2])
    # Shears turn in the wind on top of it.
    top = RIDGE + 4.0
    out += [log((0, top - 0.2, 0), (0, top + 0.5, 0), 0.07, 0.07, STEEL, seed + 81, "plain", rough=0.0)]
    out += [log((-s * 0.28, top + 0.55, 0.03 * s), (s * 0.62, top + 1.35, 0.03 * s), 0.13, 0.05, STEEL, seed + 82, "plain", rough=0.0) for s in (-1, 1)] + [ring(s * 0.4, top + 0.42, 0, 0.17, 0.05, BRASS, seed + 83) for s in (-1, 1)]
    # A rail round the balcony, gowns at both ends of the shop front, rolls and wool beside the door.
    out += [f(log((x, 3.8, 1.1), (x, 4.45, 1.1), 0.08, 0.08, TIMBER[0], seed + 84, rough=0.006)) for x in np.linspace(-1.2, 1.2, 7)] + [f(log((-1.25, 4.48, 1.1), (1.25, 4.48, 1.1), 0.12, 0.12, TIMBER[1], seed + 85, rough=0.01))]
    out += gown(6.35, Z + 0.75, "#8c4a7c", "#f3c65b", seed + 240) + gown(-6.1, Z + 0.95, "#3f87b5", "#fbf1dc", seed + 250)
    for s in (-1, 1):
        out += wool(s * 1.75, Z + 0.7, seed + 100 + s)
    return out + chimney(-5.6, -1.2, 0.9, 9.8, 13.4, seed + 90)


def drying(x0, x1, z, high, colors, seed, long=2.6):
    """Posts, a beam, and lengths of cloth over it that stir a little."""
    got = []
    for x in (x0, x1):
        got += [log((x, 0, 0), (x, high + 0.35, 0), 0.17, 0.17, TIMBER[seed % 3], seed + int(x), rough=0.025, n=5), hewn(0.5, 0.5, 0.2, PALE[seed % 5], seed + 4, cut=0.05).put((x, 0.08, 0))]
    got.append(log((x0 - 0.3, high, 0.06), (x1 + 0.3, high, 0.06), 0.11, 0.11, TIMBER[2], seed + 6, rough=0.015, n=5))
    w = (x1 - x0 - 0.35) / len(colors)
    for i, c in enumerate(colors):
        a, d = x0 + 0.2 + w * i, long * (0.84 + 0.16 * math.sin(i * 2.4 + seed))
        def at(u, v, a=a, d=d, i=i):
            s = v * (d + 0.75) - 0.75
            fall = abs(s)
            return a + 0.03 + (w - 0.06) * u, high + 0.09 - fall + 0.05 * math.exp(-fall * 14), 0.06 + (0.09 if s > 0 else -0.09) * min(1, fall * 9) + 0.09 * math.sin(u * 8 + i * 2 + fall * 1.6) * min(1, fall / 0.9) + 0.05 * fall
        deep = linear(c)
        got += sheet(at, c, 7, 12, "cloth", lambda u, v, deep=deep, i=i: deep * (0.9 + 0.11 * np.sin(u * 8 + i * 2)[:, None]) * np.where(np.abs(v - 0.93) < 0.018, 1.7, 1.0)[:, None])
    return [q.put((0, 0, z)) for q in got]


def tailors_lodging(seed=61000):
    """The quartermaster sells cloth by the roll, under an awning; above, a line of washing from window to window."""
    X, Z = 7.1, 3.3
    out = lodging(X, Z, 7.9, 11.2, SLATE, CREAM, seed, bolts(DYES), WOOD, 4.2, 0.6, (4.4, 4.2, 10.5), end=1)
    out += awning(2.7, 5.7, 3.3, Z, ("#4f9d79", "#fbf1dc"), seed + 70, 1.0)
    for i, (x, y) in enumerate(((3.4, 1.23), (3.65, 1.23), (3.9, 1.23), (3.53, 1.43), (3.78, 1.43))):
        out.append(lathe([(0, 0), (0.115, 0), (0.115, 0.56), (0, 0.56)], DYES[(i * 2 + 1) % 6], "cloth", seed + 72 + i, 11).put(rot=(math.pi / 2, 0, 0)).put((x, y, Z - 0.05)))
    # The line, with the week's washing.
    pts = [(-6.4 + 1.1 * i, 5.75 - 0.35 * math.sin(i / 7 * math.pi), Z + 0.75) for i in range(8)]
    out += [log((x, 5.8, Z), (x, 5.75, Z + 0.8), 0.07, 0.07, IRON, seed + 80, "iron", rough=0.002) for x in (pts[0][0], pts[-1][0])] + [rope(pts, 0.018, "#efe2c4", seed + 81, 0, "cloth", 24, 4)]
    for i in range(6):
        x, y, z = pts[i + 1]
        w, h = 0.7 + 0.15 * (i % 2), 0.75 + 0.2 * (i * 5 % 3)
        out += sheet(lambda u, v, x=x, y=y, z=z, w=w, h=h: (x + (u - 0.5) * w, y - h * v, z + 0.06 * math.sin(u * 6 + i) * v), ["#f3ead6", DYES[1], "#dfe8ee", DYES[0], "#f3ead6", DYES[2]][i], 5, 5)
    # Lamps, wool in baskets, rolls that lean on the wall; on the end one sees flowers and the guild's colours.
    out += wall_lamp(2.35, 1.75, Z, seed + 110) + wool(1.85, Z + 0.6, seed + 111) + wool(6.35, Z + 0.6, seed + 112)
    out += [lathe([(0, 0), (0.12, 0), (0.12, 1.5 - 0.12 * i), (0, 1.5 - 0.12 * i)], DYES[(i * 2) % 6], "cloth", seed + 113 + i, 10).put(rot=(-0.22, 0, 0.05 * i)).put((-1.0 + 0.27 * i, 0, Z + 0.45)) for i in range(4)]
    out += filled_boxes(((-3.97, 3.32), (0, 3.32), (-5.95, 3.32)), Z, seed + 120)
    end = lambda q: q.put((0, 0, X + 0.06)).put(rot=(0, math.pi / 2, 0))
    out += [end(q) for q in filled_boxes(((-1.95, 3.5), (1.95, 3.5), (1.0, 5.76), (-1.0, 5.76)), 0, seed + 160)]
    out += [end(q) for i, x in enumerate((-2.9, 2.9)) for q in banner(x, 7.5, 0.12, 0.56, 2.2, "#7a3f62", seed + 200 + i, sign_spool)]
    return turned_away(out, 1, end=True) + ivy(X - 0.2, Z + 0.1, 4, GREENS, seed + 90, FLOWERS[2:])


def loom(x, z, color, seed):
    """A frame of heavy beams, the threads stretched in it, and the finished cloth rolled up in front."""
    out = [log((s * 0.8, 0, t * 0.55), (s * 0.8, 1.9 if t < 0 else 1.15, t * 0.55), 0.14, 0.14, TIMBER[(s + 1) // 2], seed + s + t, rough=0.012) for s in (-1, 1) for t in (-1, 1)]
    out += [log((-0.9, y, z_), (0.9, y, z_), 0.13, 0.13, TIMBER[2], seed + 5, rough=0.01) for y, z_ in ((1.88, -0.55), (1.1, 0.55), (0.35, -0.55))]
    out += [log((s * 0.8, 1.1, 0.55), (s * 0.8, 1.05, -0.55), 0.11, 0.11, TIMBER[1], seed + 6, rough=0.01) for s in (-1, 1)]
    out += sheet(lambda u, v: (-0.66 + 1.32 * u, 1.84 - 0.68 * v, -0.5 + 1.05 * v), "#f5ead2", 10, 6, "cloth", lambda u, v: np.where((v > 0.45)[:, None], linear(color) * np.where(np.sin(v * 40)[:, None] > 0.4, 1.35, 1.0), linear("#f5ead2") * np.where(np.sin(u * 60)[:, None] > 0, 1.0, 0.8)))
    out.append(lathe([(0, 0), (0.17, 0), (0.17, 1.3), (0, 1.3)], color, "cloth", seed + 7, 12).put(rot=(0, 0, math.pi / 2)).put((0.65, 0.88, 0.62)))
    out.append(hewn(1.3, 0.36, 0.09, PLANK[1], seed + 8, "wood", cut=0.02).put((0, 0.52, 1.15)))
    out += [log((s * 0.5, 0, 1.15), (s * 0.5, 0.5, 1.15), 0.09, 0.3, PLANK[2], seed + 9, rough=0.006) for s in (-1, 1)]
    return [q.put((x, 0.1, z)) for q in out]


def tailors_looms(seed=62000):
    """The weavers' shed: three looms by the light, wool in baskets, rolls of cloth stacked at the back."""
    X, Z, EAVE, RIDGE = 4.7, 2.2, 3.2, 5.2
    out = [hewn(2 * X + 0.4, 2 * Z + 1.2, 0.2, "#b89a72", seed, "wood", cut=0.05, n=6).put((0, 0.02, 0.2))] + shed(X, Z, EAVE, RIDGE, 0.1, 4, seed + 1, PLUM)
    for i, x in enumerate((-3.05, 0, 3.05)):
        out += loom(x, 0.7, (DYES[0], DYES[2], DYES[1])[i], seed + 50 + 20 * i)
    for k in range(3):
        for i in range(12 - k):
            out.append(lathe([(0, 0), (0.16, 0), (0.16, 0.9), (0, 0.9)], DYES[(i * 2 + k) % 6], "cloth", seed + 120 + i, 9).put(rot=(math.pi / 2, 0, 0)).put((-1.9 + 0.33 * i + 0.165 * k, 0.32 + 0.29 * k, -Z + 0.2)))
    out += [q for i, x in enumerate((-1.5, 1.5)) for q in hanging(x, EAVE - 0.05, Z, seed + 150 + 3 * i, 0.8, 0.12)]
    out += [q.put((0, 0.1, 0)) for i, x in enumerate((-1.55, 1.5, 4.3)) for q in wool(x, 1.75, seed + 160 + i)]
    # Finished cloth over the beam at the open end.
    out += [q for i in range(3) for q in sheet(lambda u, v, i=i: (X + 0.12 + 0.03 * math.sin(u * 7 + i), 2.75 - 1.5 * v - 0.12 * (i % 2) * v, -1.6 + 1.05 * i + 0.95 * u), DYES[(1, 4, 2)[i]], 8, 6)]
    return out + [log((X + 0.12, 2.75, -1.75), (X + 0.12, 2.75, 1.7), 0.09, 0.09, TIMBER[1], seed + 170, rough=0.01)]


def dye_yard(seed=63000):
    """Tubs of colour, and behind them what has just come out of them, hung up to dry."""
    out = drying(-3.6, 0.0, -0.9, 3.3, [DYES[0], DYES[1], DYES[4]], seed) + drying(0.3, 3.9, -0.7, 3.1, [DYES[2], DYES[3], DYES[5]], seed + 11)
    for i, (x, z) in enumerate(((-2.7, 0.9), (-0.9, 1.15), (0.95, 0.95), (2.8, 1.15))):
        out += vat(x, z, 0.72, 0.85, DYES[(0, 1, 2, 3)[i]], seed + 30 + 20 * i)
    # A lantern on an arm between the two frames, for whoever still has a cloth in the tub when it gets dark.
    out += [log((0.15, 3.1, -0.8), (0.15, 3.1, 0.35), 0.09, 0.09, TIMBER[1], seed + 150, rough=0.01), log((-0.1, 3.1, -0.8), (0.4, 3.1, -0.68), 0.1, 0.1, TIMBER[0], seed + 151, rough=0.01)]
    out += [log((0.15, 2.85, 0.27), (0.15, 3.08, 0.27), 0.03, 0.03, IRON, seed + 152, "iron", rough=0.0)] + lantern((0.15, 2.28, 0.27), seed + 153, 0.8)
    # Colour gets everywhere (but no red on the ground, which warns of a blow); powders in small tubs, a bucket.
    for i, (x, z, r, c) in enumerate(((-2.0, 1.75, 0.42, 1), (-0.2, 0.3, 0.36, 1), (1.9, 1.75, 0.4, 2), (3.5, 0.5, 0.34, 3), (-3.4, 0.2, 0.3, 2))):
        spill = lathe([(r, 0.02), (r * 0.6, 0.035), (0, 0.04)], DYES[c], "plain", seed + 130 + i, 17, 0.0, (1.3, 0.8))
        spill.p[:, [0, 2]] *= (1 + 0.22 * np.sin(np.arctan2(spill.p[:, 2], spill.p[:, 0]) * 3 + i))[:, None]
        out.append(spill.put((x, 0, z)))
    for i in range(4):
        x = -1.75 + 0.42 * i
        out += [lathe([(0.15, 0), (0.18, 0.2), (0.16, 0.2), (0, 0.16)], PLANK[i], "wood", seed + 140 + i, 11).put((x, 0, 2.05)), lathe([(0.15, 0.17), (0.08, 0.27), (0, 0.31)], DYES[(i + 2) % 6], "plain", seed + 145 + i, 9, 0.01).put((x, 0, 2.05))]
    out.append(log((-0.6, 0.5, 1.4), (-1.5, 1.9, 0.9), 0.07, 0.07, PLANK[2], seed + 120, rough=0.01))
    return out


def great_spool(seed=64000):
    """The thread of the first banner that was sewn here, on its spool, with the needle stuck in it."""
    out = plinth(seed) + spool(0, 0.66, 0, 2.0, "#c8475c", seed + 1)
    out += [log((-1.3, 1.1, 0.75), (1.05, 3.5, 0.6), 0.12, 0.08, STEEL, seed + 4, "plain", rough=0.0), ring(1.12, 3.6, 0.6, 0.16, 0.05, STEEL, seed + 5)]
    out.append(rope([(0.75, 1.6, 0.3), (1.35, 2.2, 0.8), (1.5, 3.1, 0.8), (1.12, 3.6, 0.6), (0.6, 3.75, 0.4), (0.9, 2.9, 0.9), (1.4, 1.2, 1.0), (1.2, 0.72, 0.9)], 0.05, "#c8475c", seed + 6, 0, "cloth", 30, 5))
    # Buttons set into the steps, one for every master.
    for i, a in enumerate(np.linspace(-0.3, math.pi + 0.3, 8)):
        b = [lathe([(0.19, 0), (0.21, 0.03), (0.16, 0.05), (0.13, 0.035), (0, 0.035)], DYES[(i * 2 + 1) % 6], "plain", seed + 20 + i, 14)] + [lathe([(0.022, 0.036), (0, 0.042)], "#6a5560", "plain", seed, 6).put((dx * 0.05, 0, dz * 0.05)) for dx in (-1, 1) for dz in (-1, 1)]
        out += [q.put((math.cos(a) * 1.55, 0.32, math.sin(a) * 1.55)) for q in b]
    return out + [leaves((math.cos(a) * 1.35, 0.42, math.sin(a) * 1.35), 0.17, 26, GREENS, seed + 10 + i, FLOWERS) for i, a in enumerate((0.7, 1.4, 2.4))]


THINGS = {
    "tailors-hall": tailors_hall,
    "tailors-lodging": tailors_lodging,
    "tailors-looms": tailors_looms,
    "tailors-board": lambda: turned_away(quest_board(63500, PLUM), 1),
    "dye-yard": dye_yard,
    "great-spool": great_spool,
}

if __name__ == "__main__":
    main(THINGS, "tailors", trim=seen)
