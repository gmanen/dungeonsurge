"""Builds the alchemists' ground: apps/client/public/props/alchemists.glb.

Run it with Blender, like `town.py`, whose tools it uses:

    blender --background --factory-startup --python tools/props/alchemists.py -- [name ...]

With names, only those are built, into `alchemists-try.glb`. A piece stands with its front towards +z.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seen import seen  # noqa: E402
from campus import ball_of, basket, filled_boxes, hanging, ivy, lodging, open_door, plinth, ring  # noqa: E402
from city import bent_arch  # noqa: E402
from guilds import banner, chimney, quest_board, shed  # noqa: E402
from shapes import rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, BREWS, BRICK, FLOWERS, GREENS, IRON, PALE, PLANK, SLATE, TIMBER,
    barrel, box_, cone, cuts, flask, flat, hewn, lathe, leaves, log, main, pick, round_block, sack, shell, wall_lamp, window, woodpile,
)

VIOLET = ["#7b66a0", "#8973ad", "#6d5a92", "#9782b6"]
PLASTER = "#e9e2d0"
WOOD = ["#5b8a6a", "#4f7c5d", "#689778"]
COPPER_POT = "#cf7f4f"
HERBS = [GREENS, ["#b58ad0", "#9f74c0", "#7fae55"], ["#e6c75a", "#d4b24a", "#8dba62"], ["#7fb8a0", "#6aa58c"]]


def shelf_of_flasks(x, y, z, i):
    return flask(x, y, z, BREWS[(i * 2 + 1) % 5], i, 0.8 + 0.35 * (i % 2))


def sign_flask(x, y, z):
    return [q.put((x, y - 0.22, z)) for q in flask(0, 0, 0, BREWS[2], 5, 1.7)]


def alchemists_hall(seed=50000):
    """Under violet slates, with a crooked round tower whose hat has gone askew. Over the door hangs a great flask of
    glass in a hoop of brass, and what is brewed in the tower runs down to it."""
    X, Z, EAVE, RIDGE = 7.0, 4.1, 7.6, 12.2
    DOOR = 1.4
    out = shell(X, Z, EAVE, RIDGE, VIOLET, PLASTER, seed, base=3.6, gap=(DOOR,), gable=(DOOR, 5.0, 11.4))
    f = lambda q: q.put((DOOR, 0, Z))
    # The door in a deep round arch, open.
    out += [q.put((DOOR, 0.05, 0)) for q in open_door(0, Z + 0.05, WOOD, seed + 1, 2.5, 1.6)]
    out += [f(q.put((0, 0, 0.45))) for q in bent_arch(1.25, 1.1, 2.0, 11, 0.5, 0.95, seed + 2)]
    for s in (-1, 1):
        out.append(f(hewn(0.62, 0.95, 2.0, PALE[1], seed + 14 + s, cut=0.06, rough=0.02).put((s * 1.42, 1.0, 0.45))))
        out += [q.put((DOOR + s * 2.1, 0, 0)) for q in wall_lamp(0, 2.0, Z, seed + 16 + s)]
        out += [f(q) for q in banner(s * 2.7, 7.0, 0.16, 0.64, 2.2, "#4b3d73", seed + 18 + s, sign_flask)]
    # The great flask before the gable.
    out += [f(ring(0, 5.55, 0.75, 1.12, 0.09, BRASS, seed + 20)), f(ball_of(0, 5.5, 0.75, 0.86, "#7fd06a", seed + 21, "glow")), f(lathe([(0.3, 0), (0.24, 0.55), (0.34, 0.62), (0, 0.62)], "#cfe9d8", "plain", seed, 14).put((0, 6.2, 0.75)))]
    out += [f(hewn(2.9, 1.3, 0.26, PALE[3], seed + 22, cut=0.06).put((0, 4.05, 0.6))), f(lathe([(0.9, 0), (0.5, 0.35), (0.7, 0.5), (0, 0.5)], BRASS, "plain", seed, 18).put((0, 4.17, 0.75)))]
    for x in (-1.75, 1.75):
        out += [f(q) for q in window(x, 4.6, 0.85, 2.0, seed + 24 + int(x), True, False)]
    for x in (4.9, 6.1):
        out += [q.put((x, 0, Z)) for q in window(0, 4.6, 0.75, 1.5, seed + 30 + int(x), x < 5, False)]
    for x in (4.7,):
        out += [q.put((x, 0, Z)) for q in window(0, 1.3, 1.2, 1.5, seed + 34, True, False)]
    # The tower: stone below, plaster and posts above, leaning a little more with every floor.
    T, rad, high = (-X + 1.7, Z - 1.3), 2.6, 11.0
    r = np.random.default_rng(seed + 40)
    t = []
    ys = cuts(r, 0, 5.4, 0.6)
    for i, (y0, y1) in enumerate(zip(ys, ys[1:])):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, i * 0.2 - 1.6, i * 0.2 - 1.6 + 2 * math.pi, 0.5))):
            t.append(round_block(rad - 0.45, rad, a, b, y0, y1, pick(r, PALE), seed + 100 + len(t)))
    t.append(lathe([(rad + 0.1, 5.35), (rad + 0.32, 5.5), (rad + 0.32, 5.75), (rad + 0.12, 5.9), (rad + 0.1, high)], PLASTER, "plaster", seed, 32))
    for y in (5.65, 8.3, high - 0.1):
        t.append(rope([(math.cos(a) * (rad + 0.16), y, math.sin(a) * (rad + 0.16)) for a in np.linspace(0, 2 * math.pi, 17)], 0.13, TIMBER[int(y) % 3], seed, 0.01, "wood", 32, 6))
    for i in range(10):
        a = (i + 0.5) / 10 * 2 * math.pi
        t.append(log((math.sin(a) * (rad + 0.1), 5.7, math.cos(a) * (rad + 0.1)), (math.sin(a) * (rad + 0.1), high, math.cos(a) * (rad + 0.1)), 0.19, 0.19, TIMBER[i % 3], seed + 50 + i, rough=0.02, n=4))
    for a, y in ((-0.32, 1.5), (0.32, 3.4), (-0.32, 6.3), (0.32, 6.3), (0.0, 8.8), (-0.95, 8.8), (0.95, 6.3)):
        t += [q.put((0, 0, rad + (0.1 if y > 5 else -0.03))).put(rot=(0, a, 0)) for q in window(0, y, 0.62, 1.25, seed + 60 + int(y * 3), True, False)]
    t += cone(rad + 0.85, high - 0.3, high + 6.2, VIOLET, seed + 70, 1.3)
    for q in t:
        q.p[:, 0] -= 0.35 * np.clip((q.p[:, 1] - 5) / 6, 0, 1.2) ** 2
    out += [q.put((T[0], 0, T[1])) for q in t]
    # Pipes from the tower to the flask, mended often.
    pipe = [(T[0] + rad - 0.1, 7.6, T[1] + 0.9), (-1.6, 7.2, Z + 0.5), (-0.4, 7.35, Z + 0.7), (DOOR, 7.55, Z + 0.75), (DOOR, 6.7, Z + 0.75)]
    out.append(rope(pipe, 0.13, COPPER_POT, seed, 0.01, "iron", 26, 8))
    out += [lathe([(0.15, 0), (0.18, 0.05), (0.15, 0.1)], BRASS, "iron", seed, 10).put(rot=(0, 0, math.pi / 2)).put(pipe[k]) for k in (1, 2)]
    out += ivy(X - 0.3, Z + 0.1, 6, GREENS, seed + 80, FLOWERS[2:])
    # A dial on the pipe says how much the flask can still take.
    out += [q.put((-0.95, 7.3, Z + 0.78)) for q in (lathe([(0.34, 0), (0.34, 0.1), (0.27, 0.12)], BRASS, "plain", seed + 81, 20).put(rot=(math.pi / 2, 0, 0)), lathe([(0.28, 0.1), (0, 0.105)], "#fdf5e2", "plain", seed + 82, 20).put(rot=(math.pi / 2, 0, 0)), log((0, 0, 0.13), (0.17, 0.13, 0.13), 0.05, 0.02, "#b8433f", seed, "plain", rough=0.0))]
    out += filled_boxes(((4.9, 4.36), (6.1, 4.36)), Z, seed + 200, 0.9) + filled_boxes(((4.7, 1.06),), Z, seed + 220, 1.3)
    # A beam at the tower's top lifts what is too heavy for the stairs.
    bx, bz = T[0] + 0.55, T[1] + rad
    out += [log((bx, 10.3, bz - 0.4), (bx, 10.3, bz + 1.5), 0.2, 0.22, TIMBER[1], seed + 83, rough=0.02), log((bx, 9.5, bz), (bx, 10.2, bz + 0.9), 0.13, 0.13, TIMBER[2], seed + 84, rough=0.01), log((bx, 10.2, bz + 1.3), (bx, 7.95, bz + 1.3), 0.05, 0.05, "#c9a86e", seed + 85, "cloth", rough=0.0)]
    out += [q.put((bx, 0, bz + 1.3)) for q in box_(0, 7.2, 0, 0.75, seed + 86, 0.4)]
    out += [lathe([(0.2, 0), (0.2, 0.1)], BRASS, "plain", seed, 12).put(rot=(0, 0, math.pi / 2)).put((bx + 0.05, 10.2, bz + 1.3))]
    # What came with the last cart, set down beside the arch.
    out += barrel(-1.75, Z + 0.75, seed + 230, 0.9, BREWS[4]) + box_(-1.0, 0, Z + 1.45, 0.62, seed + 240, 0.2)
    out += [q for i in range(4) for q in flask(-1.15 + 0.3 * (i % 2), 0.6, Z + 1.3 + 0.28 * (i // 2), BREWS[i], seed + i, 1.1)]
    return out + chimney(4.6, -1.0, 1.0, 10.2, 14.0, seed + 90)


def alchemists_lodging(seed=51000):
    """Herbs hang to dry under its eaves and grow in every window."""
    X, Z = 7.1, 3.3
    out = lodging(X, Z, 7.9, 11.3, SLATE, PLASTER, seed, shelf_of_flasks, WOOD, -1.0, -3.6, (4.4, 4.2, 10.6), board=4.4)
    for i in range(5):
        out += flask(-1.9 + i * 0.42, 1.115, Z + 0.24, BREWS[i], seed + i, 1.1 + 0.4 * (i % 2))
    out.append(log((-2.6, 2.95, Z + 0.55), (0.6, 2.95, Z + 0.55), 0.06, 0.06, TIMBER[1], seed + 70, rough=0.005))
    out += [log((x, 2.95, Z), (x, 2.95, Z + 0.6), 0.06, 0.06, IRON, seed + 71, "iron", rough=0.002) for x in (-2.5, 0.5)]
    out += [leaves((x, 2.7, Z + 0.55), 0.2, 26, HERBS[i % 4], seed + 72 + i, FLOWERS[2:] if i % 2 else ()) for i, x in enumerate((-2.3, -1.9, -0.1, 0.3))]
    # Two round corners of glass with hats of their own.
    for k, x in enumerate((-6.2,)):
        t = [q for a in (-0.85, 0, 0.85) for q in [w.put((0, 0, 1.0)).put(rot=(0, a, 0)) for w in window(0, 3.6, 0.75, 1.4, seed + 80 + int(a * 3), True, False)]]
        t += [lathe([(0.2, 2.6), (1.0, 3.1), (1.08, 3.4), (1.0, 3.5), (1.0, 5.4)], PLASTER, "plaster", seed + 84, 20)] + cone(1.45, 5.2, 7.6, VIOLET, seed + 85, 0.3)
        out += [q.put((x, 0, Z + 0.1)) for q in t]
    # Something grows on every other sill, and beside the counter stand baskets of what was picked today.
    out += filled_boxes(((-3.97, 3.32), (0, 3.32), (-1.98, 5.62), (1.98, 5.62), (5.95, 5.62)), Z, seed + 200)
    for i, (x, z) in enumerate(((0.95, 0.75), (1.75, 0.6), (-5.0, 0.7))):
        out += basket(x, Z + z, seed + 250 + i) + [leaves((x, 0.42, Z + z), 0.27, 26, HERBS[(i + 1) % 4], seed + 255 + i, FLOWERS[i:i + 2])]
    out += [q for x in (-2.75, 1.0) for q in wall_lamp(x, 1.75, Z, seed + 260 + int(x))]
    return out + ivy(X - 0.2, Z + 0.1, 4, GREENS, seed + 90)


def still(x, z, s, brew, seed):
    """A pot of copper over a fire in bricks, and the pipe through which it drips into a barrel."""
    st = [round_block(0.42, 0.74, i / 7 * 6.283, (i + 1) / 7 * 6.283, 0, 0.42, BRICK[i % 4], seed + i) for i in range(7)]
    st.append(lathe([(0.4, 0.2), (0, 0.24)], "#ff9a3c", "glow", seed, 12))
    st.append(lathe([(0.42, 0.42), (0.62, 0.62), (0.66, 0.9), (0.5, 1.2), (0.24, 1.36), (0.22, 1.5), (0.34, 1.66), (0.26, 1.85), (0, 1.92)], COPPER_POT, "iron", seed + 40, 18, 0.012))
    st += [lathe([(0.67, 0.86), (0.69, 0.9), (0.67, 0.94)], BRASS, "iron", seed, 18)]
    st.append(rope([(0.15, 1.8, 0.05), (0.6, 2.0, 0.2), (1.0, 1.7, 0.4), (1.1, 1.05, 0.5), (1.1, 0.72, 0.5)], 0.06, COPPER_POT, seed, 0.004, "iron", 20, 8))
    st += [q.put((1.1, 0, 0.5)) for q in barrel(0, 0, seed + 41, 0.6, brew)]
    for q in st:
        q.p = q.p * s
    return [q.put((x, 0, z)) for q in st]


def alchemists_stills(seed=52000):
    """Where it is brewed: open to all sides, for good reasons. Three stills, a long table, shelves along the back."""
    X, Z, EAVE, RIDGE = 5.7, 2.3, 3.2, 5.3
    out = [hewn(2 * X + 0.4, 2 * Z + 1.4, 0.2, "#a9a3b4", seed, cut=0.05, n=6).put((0, 0.02, 0.3))] + shed(X, Z, EAVE, RIDGE, 0.1, 4, seed + 1, VIOLET)
    for i, x in enumerate((-4.4, -1.9, 0.6)):
        out += still(x, 0.9, 1.0, (BREWS[2], BREWS[0], BREWS[1])[i], seed + 50 + 60 * i)
    out += [hewn(2.3, 0.9, 0.1, PLANK[1], seed + 300, "wood", n=3, cut=0.02).put((4.1, 0.9, 1.2))]
    out += [log((4.1 + s * 1.0, 0, 1.2 + t * 0.32), (4.1 + s * 1.0, 0.86, 1.2 + t * 0.32), 0.12, 0.12, TIMBER[1], seed + 301, rough=0.01) for s in (-1, 1) for t in (-1, 1)]
    for i in range(7):
        out += flask(3.15 + 0.31 * i, 0.95, 1.2 + 0.22 * (i % 3 - 1), BREWS[(i * 3) % 5], seed + i, 1.2 + 0.4 * (i % 2))
    for k in range(6):
        out.append(hewn(1.7, 0.4, 0.08, PLANK[k % 4], seed + 310 + k, "wood", cut=0.015).put((-4.4 + 1.75 * k, 1.5, -Z + 0.35)))
        for i in range(4):
            out += flask(-5.0 + 1.75 * k + 0.4 * i, 1.54, -Z + 0.35, BREWS[(k + 2 * i) % 5], k + i, 1.3)
    # Lanterns under the eave, wood for the fires, a book of recipes, a mortar, sacks of salt.
    out += [q for i, x in enumerate((-3.2, 0, 2.7)) for q in hanging(x, EAVE - 0.05, Z, seed + 330 + 3 * i, 0.8, 0.12)]
    out += [q.put((0, 0.1, 0)) for q in woodpile(-3.6, -2.7, 0.7, 1.75, seed + 340) + woodpile(-0.9, -0.1, 0.55, 1.75, seed + 350)]
    book = [hewn(0.62, 0.42, 0.05, "#6b3f63", seed + 360, "leather", cut=0.01)] + [flat([(0, 0.05, 0.19), (s * 0.28, 0.06, 0.19), (s * 0.28, 0.06, -0.19), (0, 0.05, -0.19)], "#fbf1dc", "plain", 2, 2, 0, seed, (0, 1, 0)) for s in (-1, 1)]
    out += [q.put((3.55, 0.98, 1.42), (0.1, -0.15, 0)) for q in book]
    out += [lathe([(0.12, 0), (0.16, 0.1), (0.2, 0.24), (0.15, 0.24), (0, 0.12)], "#d8d2c4", "stone", seed + 362, 12).put((4.75, 0.95, 1.42)), log((4.75, 1.08, 1.42), (4.93, 1.38, 1.36), 0.06, 0.06, PLANK[2], seed + 363, rough=0.0)]
    out += [q.put((0, 0.1, 0)) for q in sack(5.15, 0.2, seed + 364, 0.9, "#d9cbb0") + sack(4.6, 0.0, seed + 365, 0.8)]
    return out


def herb_beds(seed=53000):
    """Raised beds, each of another herb, as wide as an arm can reach."""
    out = []
    for i, x in enumerate((-2.9, 0, 2.9)):
        out += [hewn(2.3, 0.14, 0.42, PLANK[i % 4], seed + i, "wood", n=3, cut=0.03).put((x, 0.2, s * 0.75)) for s in (-1, 1)]
        out += [hewn(0.14, 1.5, 0.42, PLANK[(i + 1) % 4], seed + 5 + i, "wood", cut=0.03).put((x + s * 1.12, 0.2, 0)) for s in (-1, 1)]
        out.append(hewn(2.15, 1.4, 0.1, "#5a4038", seed + 10 + i, cut=0.02, rough=0.04).put((x, 0.3, 0)))
        out += [leaves((x - 0.72 + 0.48 * (k % 4), 0.45, -0.35 + 0.7 * (k // 4)), 0.3, 26, HERBS[(i + 1) % 4], seed + 20 + 10 * i + k, FLOWERS[i:i + 2]) for k in range(8)]
        # A slip of wood says what grows here, and canes hold what climbs.
        out += [log((x + 0.85, 0.3, 0.62), (x + 0.85, 0.85, 0.62), 0.05, 0.04, PLANK[2], seed + 60 + i, rough=0.0), hewn(0.36, 0.04, 0.22, "#f3ead6", seed + 61 + i, "plain", cut=0.01).put((x + 0.85, 0.86, 0.64), (-0.15, 0, 0))]
        if i != 1:
            out += [log((x - 0.8 + 0.53 * k, 0.3, -0.62), (x - 0.8 + 0.53 * k, 1.7, -0.62), 0.05, 0.05, PLANK[k % 4], seed + 70 + k, rough=0.01) for k in range(4)] + [log((x - 0.95, y, -0.6), (x + 0.95, y, -0.6), 0.045, 0.045, PLANK[1], seed + 75, rough=0.01) for y in (1.0, 1.5)]
            out += [leaves((x - 0.7 + 0.35 * k, 1.0 + 0.3 * (k % 3), -0.55), 0.24, 24, GREENS, seed + 80 + k, FLOWERS[:1] if i else FLOWERS[2:]) for k in range(5)]
    # The can, left on the edge.
    can = [lathe([(0.16, 0), (0.16, 0.3), (0.1, 0.34), (0.1, 0.3)], "#8fa3ad", "plain", seed + 90, 12), log((0.13, 0.08, 0), (0.46, 0.36, 0), 0.06, 0.06, "#8fa3ad", seed + 91, "plain", rough=0.0), ring(-0.12, 0.27, 0, 0.15, 0.022, "#6f838e", seed + 92)]
    return out + [q.put((0.3, 0.41, 0.75)) for q in can]


def great_cauldron(seed=54000):
    """The first cauldron of the guild. Nobody has dared to empty it."""
    out = plinth(seed)
    out.append(lathe([(0.5, 0.95), (0.95, 1.15), (1.15, 1.6), (1.05, 2.05), (0.95, 2.2), (1.12, 2.32), (1.12, 2.4), (0.92, 2.36), (0.9, 2.2)], "#5d5a6c", "iron", seed + 1, 26, 0.01))
    out.append(lathe([(0.93, 2.2), (0.5, 2.23), (0, 2.22)], "#7fd06a", "glow", seed + 2, 22))
    out += [ball_of(math.cos(a) * d, 2.24, math.sin(a) * d, w, "#c8f5a8", seed + 3, "glow", 10) for a, d, w in ((0.3, 0.5, 0.15), (2.0, 0.35, 0.2), (3.6, 0.6, 0.12), (5.0, 0.3, 0.1))]
    out += [log((math.cos(a) * 0.75, 0.66, math.sin(a) * 0.75), (math.cos(a) * 0.62, 1.2, math.sin(a) * 0.62), 0.2, 0.2, "#4d4a5c", seed + 4, "iron", rough=0.01) for a in (0.5, 2.6, 4.7)]
    # Embers that never went out, a ladle nobody has touched since, flasks left for luck.
    out.append(lathe([(0.72, 0.67), (0.45, 0.8), (0, 0.84)], "#ff8a36", "glow", seed + 6, 14, 0.03))
    out += [log((math.cos(a) * 0.95, 0.72, math.sin(a) * 0.95), (math.cos(a) * 0.3, 0.86, math.sin(a) * 0.3), 0.15, 0.15, "#4a3630", seed + 7 + i, rough=0.02) for i, a in enumerate((0.0, 1.1, 1.9, 3.3, 5.4))]
    out += [log((0.3, 2.25, 0.2), (1.35, 3.0, 0.55), 0.08, 0.08, PLANK[1], seed + 13, rough=0.006)]
    out += [q for i, (x, z) in enumerate(((-0.5, 1.45), (-0.2, 1.55), (0.85, 1.32))) for q in flask(x, 0.32, z, BREWS[(i * 2) % 5], i, 1.2)]
    out += [ring(s * 1.22, 1.75, 0, 0.24, 0.05, BRASS, seed + 5, (0, math.pi / 2, 0)) for s in (-1, 1)]
    return out


THINGS = {
    "alchemists-hall": alchemists_hall,
    "alchemists-lodging": alchemists_lodging,
    "alchemists-stills": alchemists_stills,
    "alchemists-board": lambda: quest_board(53500, VIOLET),
    "herb-beds": herb_beds,
    "great-cauldron": great_cauldron,
}

if __name__ == "__main__":
    main(THINGS, "alchemists", trim=seen)
