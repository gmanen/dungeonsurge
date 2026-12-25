"""Builds the leatherworkers' ground: apps/client/public/props/leatherworkers.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/leatherworkers.py -- [name ...]

With names, only those are built, into `leatherworkers-try.glb`. A piece stands with its front towards +z.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seen import seen  # noqa: E402
from campus import ball_of, basket, coil, filled_boxes, hanging, ivy, lodging, open_door, pack, plinth, turned_away  # noqa: E402
from guilds import banner, chimney, hung, quest_board, shed  # noqa: E402
from shapes import rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, FLOWERS, GREENS, IRON, PALE, PLANK, RUST, STEEL, TIMBER, UMBER,
    barrel, bolts, hewn, lathe, leaves, log, main, sheet, shell, skin, vat, wall_lamp, window, with_gable, woodpile,
)

BARK = ["#8d6a4e", "#9b775a", "#7e5d44", "#a98566"]
PLASTER = "#e8d3b0"
WOOD = ["#8a5a45", "#7c4f3c", "#96654d"]
HIDES = [("#dcae7e", "#93603e"), ("#f3e6cd", "#bd9f7c", "#80513a"), ("#b97544", "#74432b"), ("#f0d9b4", "#ad8259"), ("#a8663a", "#5f3526")]
HORN = "#efe2c4"


def antlers(x, y, z, s, seed):
    """From a beast nobody has seen alive."""
    out = []
    for m in (-1, 1):
        beam = [(0.05, 0, 0), (0.45, 0.2, 0.12), (0.85, 0.62, 0.16), (0.95, 1.15, 0.12), (0.8, 1.6, 0.05)]
        out.append(rope([(m * a * s, b * s, c * s) for a, b, c in beam], 0.075 * s, HORN, seed, 0, "plain", 18, 7))
        for a, b, c, d in ((0.4, 0.17, 0.3, 0.72), (0.72, 0.45, 1.25, 0.72), (0.92, 0.85, 1.45, 1.2), (0.93, 1.25, 1.3, 1.75)):
            out.append(rope([(m * a * s, b * s, 0.12 * s), (m * (a * 0.4 + c * 0.6) * s, (b * 0.55 + d * 0.45) * s, 0.2 * s), (m * c * s, d * s, 0.18 * s)], 0.05 * s, HORN, seed + 1, 0, "plain", 7, 6))
    out.append(lathe([(0.3 * s, 0), (0.24 * s, 0.14 * s), (0, 0.17 * s)], TIMBER[1], "wood", seed, 12).put(rot=(math.pi / 2, 0, 0)))
    return [q.put((x, y, z)) for q in out]


def sign_boot(x, y, z):
    return [q.put((x - 0.05, y - 0.3, z + 0.05)) for q in (lathe([(0.1, 0), (0.09, 0.2), (0.13, 0.55), (0.11, 0.56), (0, 0.52)], "#e0a45c", "leather", 1, 10), hewn(0.36, 0.17, 0.13, "#e0a45c", 2, "leather", cut=0.04).put((0.12, 0.06, 0)))]


def leather_hall(seed=70000):
    """A long house such as hunters build: a huge roof that comes far down, a wide gable whose timbers cross over its
    ridge, and over the door the largest antlers anybody ever brought home."""
    X, Z, EAVE, RIDGE = 7.1, 4.2, 6.2, 12.2
    DOOR = -0.8
    out = shell(X, Z, EAVE, RIDGE, BARK, PLASTER, seed, base=2.4, sag=0.4, gap=(DOOR,), gable=(DOOR, 6.4, 11.8))
    for i, x in enumerate((-5.4, 4.6)):
        out = with_gable(out, x, 2.1, 9.0, Z, EAVE, RIDGE, 0.4, BARK, PLASTER, seed + 300 + 40 * i)
    f = lambda q: q.put((DOOR, 0, Z))
    # The timbers of the gable go on beyond its ridge and end in beasts' heads.
    for s in (-1, 1):
        out.append(f(log((-s * 0.5, 11.3, 0.72), (s * 1.25, 13.2, 0.72), 0.26, 0.2, TIMBER[1], seed + 10 + s, rough=0.02, n=5)))
        out.append(f(hewn(0.62, 0.22, 0.34, TIMBER[0], seed + 12 + s, "wood", cut=0.08).put((s * 1.42, 13.25, 0.72), (0, 0, s * 0.25))))
    # A porch of whole trunks, with a roof of hides.
    for x in (-2.3, 2.3):
        out += [f(log((x, 0, 1.9), (x, 3.7, 1.9), 0.42, 0.42, TIMBER[2], seed + 20 + int(x), rough=0.05, n=6, cut=0.1)), f(hewn(0.8, 0.8, 0.35, PALE[1], seed + 22 + int(x), cut=0.08).put((x, 0.15, 1.9)))]
    out.append(f(log((-2.8, 3.75, 1.9), (2.8, 3.75, 1.9), 0.36, 0.36, TIMBER[1], seed + 24, rough=0.04, n=7)))
    out += [f(log((x, 4.6, -0.1), (x, 3.75, 2.1), 0.2, 0.2, TIMBER[0], seed + 25 + int(x), rough=0.02)) for x in (-2.3, -0.8, 0.8, 2.3)]
    for i in range(4):
        x0 = -2.75 + 1.38 * i
        out += [f(q) for q in sheet(lambda u, v, x0=x0, i=i: (x0 + 1.45 * u, 4.78 - 0.95 * v - (0.16 * math.sin(u * 9 + i) + 0.2) * max(0, v - 0.85) * 4, 0.0 + 2.35 * min(v, 0.92) + 0.03 * i), HIDES[i][0], 8, 10, "cloth")]
    out += [q.put((DOOR, 0.05, 0)) for q in open_door(0, Z + 0.05, WOOD, seed + 30, 2.7, 1.9)]
    # A hide to wipe one's boots on, lanterns between the trunks.
    out += [f(q) for q in sheet(lambda u, v: ((u - 0.5) * (1.5 + 0.35 * math.sin(v * 9)), 0.07, 0.7 + 1.5 * v), "#c79b66", 10, 10)]
    out += [q for x in (-1.5, 1.5) for q in hanging(DOOR + x, 3.6, Z + 1.9, seed + 31 + int(x), 0.95, 0.15)]
    out += [f(q) for q in antlers(0, 5.5, 0.35, 1.25, seed + 32)]
    out += [f(q) for x in (-1.9, 1.9) for q in window(x, 5.2, 0.9, 1.7, seed + 36 + int(x), True, False)]
    out += [f(q) for q in window(0, 8.0, 1.1, 1.2, seed + 40, True, False)]
    for s in (-1, 1):
        out += [q.put((DOOR + s * 1.4, 0, 0)) for q in wall_lamp(0, 2.0, Z, seed + 42 + s)]
        out += [f(q) for q in banner(s * 2.85, 7.0, 0.2, 0.6, 2.0, "#6a4a2c", seed + 44 + s, sign_boot)]
    out += [q.put((x, 0, Z)) for x in (-5.4, 4.0, 5.8) for q in window(0, 2.7, 0.9, 1.5, seed + 50 + int(x), x < 5, False)]
    # Hides on the wall, as others hang up pictures.
    out += skin(-5.4, 1.4, Z + 0.35, 1.5, 1.3, HIDES[1], seed + 60, (-0.08, 0, 0))
    # Along the wall: wood for the winter, spears in a stand, a pack, a rope.
    out += woodpile(3.5, 6.3, 1.35, Z + 0.55, seed + 200)
    out += [log((x, 0.05, Z + 0.62), (x + 0.12, 2.6 - 0.15 * (i % 2), Z + 0.2), 0.055, 0.055, PLANK[i % 4], seed + 230 + i, rough=0.004) for i, x in enumerate((1.95, 2.2, 2.45, 2.7))]
    out += [lathe([(0.075, 0), (0.05, 0.12), (0, 0.36)], STEEL, "plain", seed + 235 + i, 6).put((x + 0.12, 2.56 - 0.15 * (i % 2), Z + 0.19)) for i, x in enumerate((1.95, 2.2, 2.45, 2.7))]
    out += [log((1.8, y, Z + 0.42), (2.95, y, Z + 0.42), 0.09, 0.09, TIMBER[1], seed + 240, rough=0.01) for y in (0.5, 1.55)]
    out += coil(-3.9, 0, Z + 0.7, seed + 245)
    # The end one sees over the quest board: windows, flowers, and the guild's colours.
    end = lambda q: q.put((0, 0, X + 0.06)).put(rot=(0, -math.pi / 2, 0))
    for i, (x, y, h) in enumerate(((-2.6, 3.9, 1.4), (0, 3.9, 1.4), (2.6, 3.9, 1.4), (-1.0, 7.0, 1.3), (1.0, 7.0, 1.3))):
        out += [end(q) for q in window(x, y, 0.9, h, seed + 250 + i, i != 1, False)]
    out += [end(q) for q in filled_boxes(((-2.6, 3.65), (2.6, 3.65), (-1.0, 6.75), (1.0, 6.75)), 0, seed + 260)]
    out += [end(q) for q in antlers(0, 9.3, 0.2, 0.6, seed + 300)]
    return turned_away(out, 1) + chimney(2.9, -1.2, 1.2, 9.6, 14.0, seed + 70)


def leather_lodging(seed=71000):
    """A gallery on the first floor, with blankets and hides over its rail; the quartermaster below it."""
    X, Z = 7.1, 3.3
    out = lodging(X, Z, 7.8, 11.2, RUST, PLASTER, seed, bolts(["#c98d55", "#8f5236", "#e0c08c", "#6a3b28"]), WOOD, 1.0, 3.8, (-4.4, 4.2, 10.5))
    f = lambda q: q.put((0, 0, Z))
    x0, deep = -1.9, 1.2
    out += [f(hewn(0.31, 0.1, X - x0 + 0.2, PLANK[i], seed + 70 + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put(((x0 + X) / 2, 5.15, 0.16 + 0.31 * i))) for i in range(4)]
    out += [f(log((x0, y, deep), (X + 0.1, y, deep), w, w, TIMBER[1], seed + 75, rough=0.02, n=6)) for y, w in ((5.02, 0.24), (6.15, 0.14))]
    out += [f(log((x, 5.2, deep), (x, 6.15, deep), 0.08, 0.08, PLANK[i % 4], seed + 76 + i, rough=0.006)) for i, x in enumerate(np.arange(x0 + 0.3, X, 0.45))]
    out += [f(log((x, 0, deep), (x, 7.4, deep), 0.24, 0.24, TIMBER[i % 3], seed + 90 + i, rough=0.03, n=7)) for i, x in enumerate((x0, 2.6, X))]
    for i, (x, w, h, c, st) in enumerate(((-0.8, 1.1, 0.9, "#a8443f", "#f0dcae"), (1.4, 1.0, 0.8, "#dcae7e", None), (4.0, 1.2, 0.9, "#5f7f5a", "#e9e2cf"), (5.8, 1.0, 0.75, "#b97544", None))):
        out += [f(q) for q in hung(x, 6.2, deep + 0.05, w, h, c, seed + 95 + i, st)]
    # Boots and a satchel on the counter.
    for k, x in enumerate((0.3, 0.58)):
        out += [lathe([(0.1, 0), (0.09, 0.16), (0.11, 0.42), (0.09, 0.42), (0, 0.4)], "#7a4630", "leather", seed + k, 9).put((x, 1.115, Z + 0.18)), hewn(0.17, 0.3, 0.11, "#6a3b28", seed + k, "leather", cut=0.035).put((x, 1.17, Z + 0.3))]
    out += [hewn(0.5, 0.22, 0.36, "#a8663a", seed + 12, "leather", cut=0.05).put((1.5, 1.3, Z + 0.2)), hewn(0.52, 0.05, 0.2, "#8a4f2c", seed + 13, "leather", cut=0.02).put((1.5, 1.38, Z + 0.33))]
    # It stands in the shade of the hall: lanterns under the gallery, and what is sold set out below them.
    out += [q for i, x in enumerate((-0.6, 2.6, 5.3)) for q in hanging(x, 4.95, Z + deep, seed + 110 + 3 * i, 1.0, 0.8)]
    out += wall_lamp(-0.75, 1.75, Z, seed + 120)
    out += pack(-1.4, Z + 0.6, seed + 121, "#a8663a") + pack(2.9, Z + 0.55, seed + 122, "#6a3b28") + basket(5.0, Z + 0.6, seed + 123)
    out += [lathe([(0, 0), (0.09, 0), (0.09, 0.62), (0, 0.62)], ("#c98d55", "#8f5236", "#e0c08c", "#b97544")[i], "leather", seed + 124 + i, 9).put(rot=(0.2 * (i - 1.5) / 2, 0, 0.15 * (i - 1.5))).put((5.0 + 0.1 * (i - 1.5), 0.25, Z + 0.6)) for i in range(4)]
    # A saddle on its trestle.
    out += [log((6.2, 0.95, Z + 0.35), (6.2, 0.95, Z + 1.05), 0.2, 0.2, TIMBER[1], seed + 130, rough=0.01)] + [log((6.2 + s * 0.35, 0, Z + z), (6.2, 0.9, Z + z), 0.09, 0.09, TIMBER[2], seed + 131, rough=0.01) for s in (-1, 1) for z in (0.4, 1.0)]
    out += sheet(lambda u, v: (6.2 + math.sin((u - 0.5) * 3) * 0.36, 0.72 + math.cos((u - 0.5) * 3) * 0.36 + 0.16 * (2 * v - 1) ** 2, Z + 0.3 + 0.8 * v), "#a5562f", 8, 6)
    out += filled_boxes(((-5.95, 3.32), (-3.97, 5.62)), Z, seed + 140)
    return turned_away(out + ivy(-X + 0.2, Z + 0.1, 5, GREENS, seed + 99, FLOWERS[:2]), 1)


def leather_tannery(seed=72000):
    """The tannery: a long roof over tubs of bark and water, benches to scrape on, saddles and belts on their rails."""
    X, Z, EAVE, RIDGE = 5.6, 2.3, 3.2, 5.3
    out = [hewn(2 * X + 0.4, 2 * Z + 1.4, 0.2, "#a08a78", seed, cut=0.05, n=6).put((0, 0.02, 0.3))] + shed(X, Z, EAVE, RIDGE, 0.16, 4, seed + 1, UMBER)
    for i, x in enumerate((-4.5, -2.8, -1.1)):
        out += vat(x, 1.0, 0.76, 0.85, ("#8c3f2a", "#c08a3e", "#6a4a34")[i], seed + 50 + 20 * i)
        out += sheet(lambda u, v, x=x: (x - 0.4 + u * 0.8, 1.0 - max(0, abs(v - 0.3) - 0.12) * 0.8, 1.0 + 0.7 + (v - 0.3) * 0.35), HIDES[i][0], 6, 8)
    # A beam to scrape hides on, and a bench with a saddle.
    out += [lathe([(0, 0), (0.28, 0), (0.28, 1.9), (0, 1.9)], PLANK[1], "wood", seed + 120, 12).put(rot=(math.pi / 2 - 0.45, 0, 0)).put((0.9, 0.55, 0.2))]
    out += sheet(lambda u, v: (0.9 + math.sin((u - 0.5) * 3.4) * 0.34, 0.62 + 0.83 * v + math.cos((u - 0.5) * 3.4) * 0.32 - 0.25, 1.95 - 1.65 * v), HIDES[3][0], 8, 6)
    out += [hewn(2.2, 0.85, 0.1, PLANK[2], seed + 130, "wood", n=3, cut=0.02).put((3.6, 0.9, 1.1))] + [log((3.6 + s * 0.95, 0, 1.1 + t * 0.3), (3.6 + s * 0.95, 0.86, 1.1 + t * 0.3), 0.12, 0.12, TIMBER[1], seed + 131, rough=0.01) for s in (-1, 1) for t in (-1, 1)]
    out += sheet(lambda u, v: (3.1 + math.sin((u - 0.5) * 3) * 0.36, 1.05 + math.cos((u - 0.5) * 3) * 0.36 + 0.16 * (2 * v - 1) ** 2, 0.8 + 0.8 * v), "#8f4a2a", 8, 6)
    out += [lathe([(0, 0), (0.12, 0), (0.12, 0.7), (0, 0.7)], c, "leather", seed + 140 + i, 10).put(rot=(math.pi / 2, 0, 0)).put((3.95 + 0.26 * i, 1.08, 0.75)) for i, c in enumerate(("#c98d55", "#8f5236", "#e0c08c"))]
    out += [hewn(0.09, 0.03, 0.7 + 0.2 * (i % 3), ("#8a4a2c", "#c07f48", "#5f3526")[i % 3], seed + 150 + i, "leather", rough=0.004, cut=0.006).put((2.4 + 0.24 * i, 2.45, Z - 0.02)) for i in range(11)]
    out += [q for i, x in enumerate((-3.7, 0, 3.7)) for q in hanging(x, EAVE - 0.05, Z, seed + 170 + 3 * i, 0.85, 0.12)]
    # Bark to tan with, and hides over the beam at the end that faces the court's gate.
    out += [q.put((0, 0.1, 0)) for q in basket(-5.3, 1.95, seed + 180, 0.38, 0.5)] + [hewn(0.3, 0.05, 0.16, ("#7a4a30", "#94603e", "#5f3a28")[i % 3], seed + 181 + i, "wood", cut=0.01).put((-5.3 + 0.16 * math.cos(i * 1.7), 0.56 + 0.02 * i, 1.95 + 0.16 * math.sin(i * 1.7)), (0.3, i, 0.2)) for i in range(6)]
    out += [q for i in range(3) for q in sheet(lambda u, v, i=i: (-X - 0.14, 2.7 - 1.35 * v - 0.12 * math.sin(u * 3.1) * v, -1.7 + 1.1 * i + (1.0 - 0.12 * v) * (u - 0.5) + 0.45), HIDES[(1, 0, 4)[i]][0], 8, 8)]
    return out + [log((-X - 0.14, 2.72, -1.9), (-X - 0.14, 2.72, 1.6), 0.1, 0.1, TIMBER[1], seed + 190, rough=0.01)] + barrel(5.0, 2.0, seed + 160)


def hide_frames(seed=73000):
    """Hides stretched in the sun, in frames that lean on their struts."""
    out = []
    for i, (x, z, w, h, turn_) in enumerate(((-2.9, 0.0, 2.0, 2.2, 0.12), (0.0, 0.25, 1.9, 2.1, -0.06), (2.9, -0.05, 2.0, 2.2, 0.1))):
        out += skin(x, h / 2 + 0.92, z, w, h, HIDES[i], seed + 10 * i, (-0.2, turn_, 0))
        out += [log((x + s * (w / 2 + 0.2), 0, z - 0.95), (x + s * (w / 2 + 0.2), h + 0.9, z - 0.12 - h * 0.1), 0.09, 0.09, TIMBER[1], seed + 5 + s, rough=0.015) for s in (-1, 1)]
    return out


def great_hide(seed=74000):
    """The hide of the first great beast of the dungeon that somebody brought up, in a frame of whole trunks."""
    out = plinth(seed, ((1.9, 0, 0.32), (1.5, 0.32, 0.66)))
    out += skin(0, 2.75, 0, 2.7, 2.7, ("#9a7fc0", "#54406f", "#c4aed6"), seed + 1, (-0.06, 0, 0))
    out += [log((s * 1.75, 0.5, -0.05), (s * 1.62, 4.75, -0.2), 0.26, 0.26, TIMBER[1], seed + 5 + s, rough=0.04, n=6) for s in (-1, 1)]
    out.append(log((-2.1, 4.55, -0.15), (2.1, 4.55, -0.15), 0.26, 0.26, TIMBER[0], seed + 7, rough=0.04, n=6))
    # Its claws on the step, spears that brought it down, flowers for those who did not come back.
    out += [lathe([(0.1, 0), (0.07, 0.2), (0, 0.42)], HORN, "plain", seed + 10 + i, 8).put(rot=(0.5, 0, 0.25 * (i - 2))).put((-0.7 + 0.35 * i, 0.66, 1.05)) for i in range(5)]
    out += [log((s * 1.7, 0.35, 0.75), (s * 1.25, 3.5, 0.1), 0.06, 0.06, PLANK[1], seed + 16, rough=0.006) for s in (-1, 1)] + [lathe([(0.09, 0), (0.06, 0.14), (0, 0.42)], STEEL, "plain", seed + 17, 6).put((s * 1.25, 3.46, 0.1)) for s in (-1, 1)]
    out += [leaves((x, 0.42, z), 0.18, 24, GREENS, seed + 20 + i, FLOWERS) for i, (x, z) in enumerate(((-1.35, 1.0), (1.2, 1.2), (0.2, 1.68)))]
    return out + antlers(0, 4.6, 0.05, 0.75, seed + 8)


THINGS = {
    "leather-hall": leather_hall,
    "leather-lodging": leather_lodging,
    "leather-tannery": leather_tannery,
    "leather-board": lambda: quest_board(73500, BARK),
    "hide-frames": hide_frames,
    "great-hide": great_hide,
}

if __name__ == "__main__":
    main(THINGS, "leatherworkers", trim=seen)
