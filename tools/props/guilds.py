"""Builds what stands in the guilds' grounds: apps/client/public/props/guilds.glb.

    blender --background --factory-startup --python tools/props/guilds.py

A guild has a hall, a lodging house over its quartermaster's store, workshops
and a board for its quests. Only the blacksmiths have theirs so far, and it is
a rough version. As in town.py, x is to the right,
+z towards the camera, and names after `--` go into `guilds-try.glb`.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shapes import linear, noise, rope  # noqa: E402
from town import (  # noqa: E402
    BRASS, BRICK, DARK, GREENS, IRON, PALE, PLANK, RUST, SLATE, STEEL, TIMBER,
    anvil, barrel, blade, box_, buckler, courses, cuts, door, flat, hatch, helmets, hewn, lathe, leaves, log, main, pick, ridge_caps, roof, sack, sagged,
    shell, wall_lamp, window, with_gable, without,
)

COAL = ["#3b3540", "#46404c", "#322c38"]
ORE = ["#8d6f64", "#7c6a72", "#9a7a66"]
NOTE = ["#f4ead2", "#efe0bf", "#f8f1df"]
SMITHS = "#a8443f"


def chimney(x, z, wide, y0, y1, seed):
    """Of large stones, a little narrower above, black inside."""
    out = []
    draw = lambda y: max(0.0, (y - y0) * 0.04)
    for face in range(4):
        for q in courses(-wide / 2, wide / 2, y0, y1, 0.4, PALE, seed + face, 0.9, 0.55, slope=draw, rough=0.025):
            q.p[:, 2] += wide / 2 - np.maximum(0, (q.p[:, 1] - y0) * 0.04)
            out.append(q.put((x, 0, z), (0, face * math.pi / 2, 0)))
    w = wide - 2 * draw(y1) + 0.3
    out += [hewn(w, 0.34, 0.3, PALE[i], seed + 9 + i, cut=0.06, rough=0.02).put((0, y1 + 0.12, w / 2 - 0.17)).put((x, 0, z), (0, i * math.pi / 2, 0)) for i in range(4)]
    out.append(flat([(x - w / 2 + 0.2, y1 + 0.05, z - w / 2 + 0.2), (x + w / 2 - 0.2, y1 + 0.05, z - w / 2 + 0.2), (x + w / 2 - 0.2, y1 + 0.05, z + w / 2 - 0.2), (x - w / 2 + 0.2, y1 + 0.05, z + w / 2 - 0.2)], DARK, "plain", facing=(0, 1, 0)))
    return out


def banner(x, top, z, wide, long, color, seed):
    """Cloth on a pole across its top, with two points below and a hammer in gold."""
    out = [log((x - wide / 2 - 0.18, top, z), (x + wide / 2 + 0.18, top, z), 0.09, 0.09, TIMBER[1], seed, rough=0.006)]
    q = flat([(x - wide / 2, top - long, z), (x + wide / 2, top - long, z), (x + wide / 2, top, z), (x - wide / 2, top, z)], color, "cloth", 6, 10, facing=(0, 0, 1), wash=0.08)
    t = (top - q.p[:, 1]) / long
    u = (q.p[:, 0] - x) / wide
    q.p[:, 1] -= np.where(t > 0.95, np.abs(u) * 0.9, 0)
    q.p[:, 2] += 0.09 * np.sin(u * 7 + t * 3) * t + 0.03
    q.color *= (1 + 0.12 * np.sin(u * 7 + t * 3))[:, None]
    out.append(q)
    y = top - long * 0.42
    out.append(hewn(wide * 0.52, 0.05, wide * 0.24, BRASS, seed + 2, "iron", cut=0.02, rough=0.004).put((x, y + wide * 0.2, z + 0.16)))
    out.append(hewn(wide * 0.12, 0.05, wide * 0.62, BRASS, seed + 3, "iron", cut=0.01, rough=0.004).put((x, y - wide * 0.12, z + 0.16)))
    return out


def smiths_hall(seed=30000):
    """Heavy stone under dark slates, three floors of it: a deep porch with a round arch, banners, and the great
    chimney of the foundry. On the left its wing stands before it (`smiths_wing`), so the porch is right of the middle."""
    r = np.random.default_rng(seed)
    X, Z, EAVE, RIDGE, SAG = 8.0, 4.4, 8.0, 13.0, 0.28
    DOOR = 3.3
    out = []
    for i, (half, off) in enumerate(((X, Z), (Z, X), (X, Z), (Z, X))):
        turned = lambda q, i=i, o=off: q.put((0, 0, o)).put(rot=(0, i * math.pi / 2, 0))
        if i == 2:
            out.append(turned(flat([(-half, 0, 0), (half, 0, 0), (half, EAVE, 0), (-half, EAVE, 0)], PALE[0], "stone", 8, 6, 0.03, seed, (0, 0, 1))))
            continue
        out += [turned(q) for q in courses(-half, half, 0, EAVE, 0.4, PALE, seed + 10 + i, 1.35, 0.76, rough=0.022)]
        if i % 2:
            for k in range(6):
                y0, y1 = EAVE + (RIDGE - EAVE) * k / 6, EAVE + (RIDGE - EAVE) * (k + 1) / 6
                w0, w1 = Z * (1 - k / 6), Z * (1 - (k + 1) / 6)
                out.append(turned(flat([(-w0, y0, -0.06), (w0, y0, -0.06), (w1, y1, -0.06), (-w1, y1, -0.06)], PALE[1], "stone", 6, 1, 0.02, seed, (0, 0, 1))))
            out += [turned(q) for k, y in enumerate((1.6, 5.0)) for x in (-2, 2) for q in window(x, y, 0.95, 1.4, seed + 20 + i + 7 * k + x, k == 0, False)]
    over, ends = 0.65, X + 0.6
    slope = (RIDGE - EAVE) / Z
    for s in (-1, 1):
        out += roof(-ends, ends, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), SLATE, seed + 5 + s, SAG, 0.45 if s > 0 else 0.9, 0.45 if s > 0 else 0.9)
        for q in (-1, 1):
            out.append(log((q * (ends + 0.03), EAVE - over * slope, s * (Z + over)), (q * (ends + 0.03), RIDGE + 0.02, 0), 0.24, 0.14, TIMBER[2], seed + 30 + s + q * 3, rough=0.03, n=5))
    out += ridge_caps(-ends, ends, RIDGE + 0.12, 0, SLATE[:3], seed + 7, SAG)
    out = with_gable(out, DOOR, 5.4, 12.2, Z, EAVE, RIDGE, SAG, SLATE, "#d9cdbd", seed + 200)
    f = lambda q: q.put((DOOR, 0, Z))
    # A course of long stones under each floor's windows.
    for y in (4.75,):
        out += [hewn(b - a - 0.02, 0.24, 0.26, PALE[i % 5], seed + 220 + i, cut=0.05, rough=0.015).put(((a + b) / 2, y, Z + 0.06)) for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, -X, X, 1.5))))]
    # The porch: a block of stone before the door, open in a round arch.
    P, rad, foot = 1.6, 1.35, 2.2
    for s in (-1, 1):
        a, b = sorted((s * rad, s * 2.55))
        out += [f(q.put((0, 0, P))) for q in courses(a, b, 0, 4.3, 0.55, PALE, seed + 40 + s, 0.75, 0.62, rough=0.02)]
        out += [f(q.put(rot=(0, s * math.pi / 2, 0)).put((s * 2.55, 0, 0))) for q in courses(-P + 0.05, 0, 0, 4.3, 0.5, PALE, seed + 43 + s, 0.9, 0.62, rough=0.02)]
        out.append(f(hewn(0.75, 0.75, 0.4, PALE[3], seed + 46 + s, cut=0.06).put((s * 2.35, 0.2, P + 0.05))))
        # Fire in iron baskets on either side.
        out.append(f(lathe([(0.1, 0), (0.07, 1.3), (0.3, 1.45), (0.34, 1.75), (0.28, 1.75)], IRON, "iron", seed, 9).put((s * 3.2, 0, P + 0.4))))
        out.append(f(lathe([(0.26, 1.7), (0.16, 1.9), (0, 2.0)], "#ffa040", "glow", seed, 8, 0.05).put((s * 3.2, 0, P + 0.4))))
    n = 9
    for i in range(n):
        a = math.pi * (i + 0.5) / n
        out.append(f(hewn(0.55, 0.62, 0.55, PALE[(i * 2) % 5], seed + 50 + i, cut=0.05, rough=0.015).put(rot=(0, 0, a - math.pi / 2)).put((math.cos(a) * (rad + 0.24), foot + math.sin(a) * (rad + 0.24), P - 0.24))))
    out += [f(q.put((0, 0, P - 0.02))) for q in courses(-2.5, 2.5, foot + rad + 0.5, 4.3, 0.4, PALE, seed + 60, 1.1, 0.4, rough=0.02)]
    out += [f(hewn(b - a - 0.02, P + 0.45, 0.3, PALE[i % 5], seed + 62 + i, cut=0.06, rough=0.02).put(((a + b) / 2, 4.42, P / 2 + 0.05))) for i, (a, b) in enumerate(zip(*(lambda c: (c, c[1:]))(cuts(r, -2.8, 2.8, 1.3))))]
    out.append(f(flat([(-2.3, 0, 0.03), (2.3, 0, 0.03), (2.3, 4.2, 0.03), (-2.3, 4.2, 0.03)], "#54424e", "plaster", 5, 5, facing=(0, 0, 1))))
    out += [q.put((DOOR, 0, 0)) for q in door(0, Z + 0.08, ["#7a4a38", "#6d4132", "#875542"], seed + 70, 2.7, 1.9)]
    for q in courses(-1.5, 1.5, 0, 0.16, 2.0, PALE, seed + 72, 1.0, 0.16):
        out.append(f(q.put((0, -0.02, P + 0.45))))
    # Three tall windows over the porch light the great room; smaller ones on each floor beside it.
    for k, x in enumerate((-1.45, 0, 1.45)):
        out += [f(q) for q in window(x, 5.15, 0.95, 2.1, seed + 80 + k, True, False)]
    for x in (-3.95, 3.75):
        out += [f(q) for q in window(x, 1.5, 0.95, 1.5, seed + 84 + int(x), True, False)]
        out += [f(q) for q in window(x, 5.3, 0.95, 1.5, seed + 94 + int(x), x > 0, False)]
    for x in (-6.4, -8.6):
        out += [f(q) for q in window(x, 5.9, 0.85, 1.2, seed + 104 + int(x), False, False)]
    for s in (-1, 1):
        out += [f(q) for q in banner(s * 2.62, 7.7, 0.35, 0.95, 3.0, SMITHS, seed + 114 + s)]
    out += chimney(-3.4, -1.0, 2.5, 8.6, 16.4, seed + 120) + chimney(6.7, -0.6, 1.1, 11.0, 14.6, seed + 130)
    out += [leaves((X - 0.2 - 0.2 * (i % 2), 0.35 + i * 0.6, Z + 0.12), 0.42, 34, GREENS, seed + 95 + i) for i in range(6)]
    return out


def smiths_wing(seed=30500):
    """The hall's wing, its gable to the court: the masters' workrooms, and above them where apprentices sleep.
    It stands before the hall's left end, so its own back is never seen."""
    X, Z, EAVE, RIDGE = 4.4, 3.3, 6.4, 10.2
    out = [q.put(rot=(0, -math.pi / 2, 0)) for q in shell(X, Z, EAVE, RIDGE, SLATE, "#e6d8c2", seed, base=3.0)]
    out = without(out, lambda p: (p[:, 2] < -X + 0.3) & (p[:, 1] < EAVE - 0.6))
    f = lambda q: q.put((0, 0, X))
    out += door(0, X, ["#7a4a38", "#6d4132", "#875542"], seed + 50, 2.4, 1.5)
    out += [f(q) for q in window(0, 3.9, 0.85, 1.25, seed + 52, True, False)]
    for i, x in enumerate((-2.05, 2.05)):
        out += [f(q) for q in window(x, 1.2, 0.95, 1.2, seed + 54 + i, True, False)]
        out += [f(q) for q in window(x * 0.9, 3.9, 0.85, 1.25, seed + 58 + i, i == 0)]
        out += [f(q) for q in window(x * 0.42, 6.75, 0.7, 0.95, seed + 62 + i, i == 1, False)]
    out += wall_lamp(-1.15, 2.0, X, seed + 66)
    out += chimney(-1.7, -1.5, 1.0, 7.6, 12.0, seed + 70)
    return out


def hearth(x, z, seed):
    """An open fire at the height of one's hands, in a box of brick, with a hood of iron over it."""
    r = np.random.default_rng(seed)
    out = []
    w, d = 1.9, 1.3
    for rot, half, off in ((0, w / 2, d / 2), (math.pi / 2, d / 2, w / 2), (-math.pi / 2, d / 2, w / 2)):
        out += [q.put((0, 0, off)).put((x, 0, z), (0, rot, 0)) for q in courses(-half, half, 0, 0.85, 0.24, BRICK, seed + int(rot * 9) + 20, 0.5, 0.28, rough=0.01)]
    out.append(flat([(x - w / 2, 0.78, z - d / 2), (x + w / 2, 0.78, z - d / 2), (x + w / 2, 0.78, z + d / 2), (x - w / 2, 0.78, z + d / 2)], "#3a2c34", "stone", 4, 3, facing=(0, 1, 0)))
    for i in range(20):
        a, k = r.uniform(0, 6.28), math.sqrt(r.random())
        s = r.uniform(0.13, 0.22)
        hot = k < 0.75
        out.append(hewn(s, s, s, "#ff9a3c" if hot else "#3a2c34", seed + 40 + i, "glow" if hot else "stone", cut=0.03).put((x + math.cos(a) * k * 0.62, 0.86 + (1 - k) * 0.14, z + math.sin(a) * k * 0.38), tuple(r.uniform(0, 3, 3))))
    return out


def shed(X, Z, EAVE, RIDGE, SAG, posts, seed):
    """A roof of slate on heavy posts, open on every side."""
    out = []
    for i, x in enumerate(np.linspace(-X + 0.2, X - 0.2, posts)):
        for z in (Z - 0.1, -Z + 0.1):
            out.append(hewn(0.75, 0.75, 0.5, PALE[i % 5], seed + 10 + i + int(z), cut=0.08, rough=0.025).put((x, 0.25, z)))
            out.append(log((x, 0.45, z), (x, EAVE - 0.1, z), 0.38, 0.38, TIMBER[i % 3], seed + 14 + i + int(z), rough=0.05, n=6, cut=0.08))
        out.append(log((x, EAVE - 0.05, -Z), (x, EAVE - 0.05, Z), 0.26, 0.28, TIMBER[(i + 1) % 3], seed + 18 + i, rough=0.03, n=3))
        for s in (-1, 1):
            if abs(x + s) < X:
                out.append(log((x + s * 0.12, 2.1, Z - 0.1), (x + s * 0.9, EAVE - 0.1, Z - 0.1), 0.2, 0.2, TIMBER[1], seed + 22 + i + s, rough=0.02))
    for s in (-1, 1):
        out.append(log((-X - 0.3, EAVE - 0.2, s * (Z - 0.08)), (X + 0.3, EAVE - 0.2, s * (Z - 0.08)), 0.36, 0.34, TIMBER[1], seed + 30 + s, rough=0.05, n=11, cut=0.05))
    slope, over = (RIDGE - EAVE) / Z, 0.4
    for s in (-1, 1):
        out += roof(-X - 0.5, X + 0.5, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), SLATE, seed + 5 + s, SAG, 0.42 if s > 0 else 0.9, 0.42 if s > 0 else 0.9)
        for q in (-1, 1):
            out.append(log((q * (X + 0.52), EAVE - over * slope, s * (Z + over)), (q * (X + 0.52), RIDGE + 0.02, 0), 0.2, 0.12, TIMBER[2], seed + 34 + s + q * 3, rough=0.03, n=5))
    return out + ridge_caps(-X - 0.5, X + 0.5, RIDGE + 0.12, 0, SLATE[:3], seed + 7, SAG)


def smiths_forges(seed=31000):
    """Three fires in a row under one long roof, an anvil before each. It stands between the camera and the court,
    so it is low, and open on every side."""
    X, Z = 7.0, 2.4
    out = shed(X, Z, 3.5, 5.1, 0.24, 4, seed)
    for i, x in enumerate((-4.6, 0, 4.6)):
        # Near the front, or the roof would hide them.
        out += hearth(x, 1.1, seed + 100 * (i + 1)) + anvil(x + 0.5, Z + 1.3, seed + 60 + i)
        out += chimney(x, -0.6, 1.0, 4.0, 6.3, seed + 70 + 5 * i)
        out += barrel(x - 1.6, Z + 0.55, seed + 64 + i, 0.8, "#7fc4dd")
    for i, x in enumerate((1.9, 2.25, 2.6)):
        out += blade((x, 0.05, Z + 0.35), 0.95, seed + 80 + i * 5, (-0.22, 0, 0.04 * (i - 1)))
    return out + buckler((-X + 0.2, 1.6, Z + 0.15), 0.42, SMITHS, seed + 95) + buckler((X - 0.2, 1.6, Z + 0.15), 0.42, "#3f6f9c", seed + 98)


def smiths_foundry(seed=31500):
    """Where ore is melted: a round furnace of brick, its mouth to the front, beside a small open roof with the moulds."""
    out = [q.put((1.7, 0, 0)) for q in shed(2.6, 2.2, 3.2, 4.7, 0.12, 2, seed)]
    F = (-2.7, 0.0)
    # The furnace narrows to a throat: rings of brick, a mouth that glows.
    rows, top = 13, 5.4
    for i in range(rows):
        y0, y1 = top * i / rows, top * (i + 1) / rows
        rad = 1.75 - 1.0 * (i / rows) ** 1.4
        n = max(7, int(rad * 8))
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * (i % 2)) / n
            if y1 < 1.7 and abs((a - math.pi / 2 + math.pi) % (2 * math.pi) - math.pi) < 0.42:
                continue
            q = hewn(2 * math.pi * rad / n - 0.03, 0.4, y1 - y0 - 0.025, BRICK[(i * 5 + k * 3) % len(BRICK)], seed + 40 + i * 30 + k, cut=0.035, rough=0.012)
            out.append(q.put((0, (y0 + y1) / 2, rad - 0.2)).put((F[0], 0, F[1]), (0, math.pi / 2 - a, 0)))
    out.append(lathe([(1.4, 0), (1.1, 2.4), (0.5, top - 0.3), (0, top - 0.3)], "#2f2530", "stone", seed, 14).put((F[0], 0, F[1])))
    out.append(lathe([(0.5, top - 0.25), (0, top - 0.1)], "#ff9a3c", "glow", seed, 10).put((F[0], 0, F[1])))
    out.append(flat([(F[0] - 0.58, 0.2, 1.46), (F[0] + 0.58, 0.2, 1.46), (F[0] + 0.5, 1.5, 1.4), (F[0] - 0.5, 1.5, 1.4)], "#ffab4a", "glow", facing=(0, 0, 1)))
    for y in (1.8, 3.4):
        rad = 1.8 - 1.0 * (y / top) ** 1.4
        out.append(lathe([(rad, y), (rad + 0.05, y + 0.02), (rad + 0.05, y + 0.16), (rad, y + 0.18)], IRON, "iron", seed, 18).put((F[0], 0, F[1])))
    # What runs out of it: a channel, and moulds in a bed of sand.
    out += [hewn(0.3, 2.0, 0.22, PALE[k + 1], seed + 500 + k, cut=0.05).put((F[0] + (k - 0.5) * 0.8, 0.1, 2.6)) for k in (0, 1)]
    out.append(flat([(F[0] - 0.24, 0.12, 1.6), (F[0] + 0.24, 0.12, 1.6), (F[0] + 0.24, 0.12, 3.5), (F[0] - 0.24, 0.12, 3.5)], "#ffb04e", "glow", facing=(0, 1, 0)))
    for i, x in enumerate((0.5, 1.7, 2.9)):
        out.append(hewn(0.95, 1.5, 0.5, PALE[i], seed + 510 + i, cut=0.06, rough=0.02).put((x, 0.25, 1.1)))
        out.append(flat([(x - 0.3, 0.52, 0.55), (x + 0.3, 0.52, 0.55), (x + 0.3, 0.52, 1.65), (x - 0.3, 0.52, 1.65)], "#ff9a3c" if i == 0 else "#7d7988", "glow" if i == 0 else "iron", facing=(0, 1, 0)))
    return out + barrel(3.9, 2.9, seed + 520, 0.8, "#7fc4dd")


def smiths_lodging(seed=32000):
    """Where the smiths sleep: three floors, two galleries along the front with a door for every room, and a wing with
    its gable to the court. Below the galleries the quartermaster hands out what was ordered; the wing's wall is
    for the quest board (`quest_board`)."""
    X, Z, EAVE, RIDGE = 8.7, 3.4, 8.5, 12.4
    WING, HALF, OUT = -5.5, 3.0, 2.3
    main_ = shell(X, Z, EAVE, RIDGE, RUST, "#f3e2c4", seed, gap=(0.2, 4.35))
    for i, x in enumerate((1.1, 5.7)):
        main_ = with_gable(main_, x, 2.5, 11.0, Z, EAVE, RIDGE, 0.3, RUST, "#f3e2c4", seed + 300 + 40 * i, i == 0)
    # The wing: its ridge runs to the front.
    long, front = (Z + OUT + 1.0) / 2, Z + OUT
    top, tip = EAVE + 0.3, 12.0
    wing = [q.put(rot=(0, -math.pi / 2, 0)).put((WING, 0, front - long)) for q in shell(long, HALF, top, tip, RUST, "#f0dcb8", seed + 600, base=0.95)]
    under = lambda p: (p[:, 2] < Z - 0.25) & (p[:, 1] < EAVE + (RIDGE - EAVE) * (1 - np.maximum(p[:, 2], 0) / Z) - 0.35)
    out = without(main_, lambda p: (np.abs(p[:, 0] - WING) < HALF - 0.2) & (p[:, 2] > 1) & (p[:, 1] < top)) + without(wing, under)
    f = lambda q: q.put((0, 0, Z))
    g = lambda q: q.put((WING, 0, front))
    x0, deep = WING + HALF + 0.15, 1.3
    mid, wide = (x0 + X) / 2, X - x0
    posts = np.linspace(x0 + 0.1, X, 5)
    for k, y in enumerate((3.0, 5.7)):
        out += [f(hewn(0.31, 0.1, wide + 0.3, PLANK[i], seed + i + 5 * k, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put((mid, y, 0.16 + i * 0.32))) for i in range(4)]
        out.append(f(log((x0, y - 0.14, deep), (X + 0.2, y - 0.14, deep), 0.24, 0.22, TIMBER[1], seed + 25 + k, rough=0.02, n=6)))
        out.append(f(log((x0, y + 0.98, deep), (X, y + 0.98, deep), 0.13, 0.16, TIMBER[2], seed + 32 + k, rough=0.015, n=6)))
        out += [f(log((x, y + 0.05, deep), (x, y + 0.95, deep), 0.08, 0.08, PLANK[i % 4], seed + 34 + i, rough=0.006, n=2)) for i, x in enumerate(np.arange(x0 + 0.45, X, 0.42))]
        # A door and a window for each room.
        for i, x in enumerate(np.linspace(x0 + 1.0, X - 2.2, 4)):
            out += [q.put((0, y + 0.05, 0)) for q in door(x, Z - 0.05, ["#8a4a40", "#7c4138", "#96544a"], seed + 400 + 9 * i + k, 1.85, 0.85)]
            out += [f(q) for q in window(x + 1.15, y + 0.95, 0.62, 0.95, seed + 440 + 9 * i + k, (i + k) % 3 != 1, False)]
    for i, x in enumerate(posts):
        out.append(f(log((x, 0, deep), (x, EAVE - 0.5, deep), 0.24, 0.24, TIMBER[i % 3], seed + 6 + i, rough=0.03, n=7)))
    out += door(0.2, Z, ["#8a4a40", "#7c4138", "#96544a"], seed + 50, 2.2, 1.25)
    # The store is built out to the edge of the gallery, or nobody would see its counter.
    S0, S1 = 2.45, 6.25
    out.append(f(flat([(S0, 0, deep), (S1, 0, deep), (S1, 2.9, deep), (S0, 2.9, deep)], "#f3e2c4", "plaster", 6, 4, 0.02, seed + 51, (0, 0, 1))))
    out += [q.put((x, 0, 0)) for x, t in ((S0, -1), (S1, 1)) for q in [flat([(0, 0, Z), (0, 0, Z + deep), (0, 2.9, Z + deep), (0, 2.9, Z)], "#e6d3b4", "plaster", 3, 4, 0.0, seed, (t, 0, 0))]]
    out += hatch((S0 + S1) / 2, 2.7, Z + deep + 0.06, seed + 52, helmets)
    out += [f(q) for x in (-1.45, 7.5) for q in window(x, 1.1, 0.8, 1.15, seed + 54 + int(x), True, False)]
    out += wall_lamp(1.45, 1.7, Z, seed + 60)
    for k, (y, h) in enumerate(((3.75, 1.2), (6.35, 1.2))):
        for i, x in enumerate((-1.75, 0, 1.75)):
            out += [g(q) for q in window(x, y, 0.8, h, seed + 700 + 7 * k + i, (i + k) % 2 == 0, x == 0)]
    out += [g(q) for q in window(0, 9.3, 0.7, 0.95, seed + 720, True, False)]
    out += [g(log((-HALF - 0.05, y, 0.0), (HALF + 0.05, y, 0.0), 0.24, 0.22, TIMBER[1], seed + 724 + i, rough=0.025, n=5)) for i, y in enumerate((3.2, 5.85))]
    for x, z, y1 in ((-1.4, -0.6, 14.2), (3.4, -0.9, 13.8), (7.4, -0.6, 13.9)):
        out += chimney(x, z, 0.9, 11.0, y1, seed + 740 + int(x))
    # What came in today.
    for i, (x, z, s) in enumerate(((7.9, 0.75, 0.75), (7.05, 0.85, 0.65))):
        out += box_(x, 0, Z + z, s, seed + 62 + i, 0.3 * i)
    out += [q for i, (x, z) in enumerate(((1.95, 0.95), (1.3, 0.75))) for q in sack(x, Z + z, seed + 70 + i)]
    return out


def quest_board(seed=33000):
    """A board on a wall, under a little roof of its own, as wide as four people and full of notes. What they say is up
    to whoever hung them there. The wall behind it belongs to the building it hangs on, at z = 0."""
    r = np.random.default_rng(seed)
    W = 2.05
    out = [hewn(0.4, 0.1, 2 * W, PLANK[i % 4], seed + 10 + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put((0, 0.85 + i * 0.4, 0.12)) for i in range(5)]
    for s in (-1, 1):
        out.append(log((s * W, 0.45, 0.14), (s * W, 3.1, 0.14), 0.2, 0.2, TIMBER[0], seed + 3 + s, rough=0.025, n=4))
        out.append(log((s * W, 2.55, 0.2), (s * W, 2.98, 0.5), 0.13, 0.13, TIMBER[1], seed + 5 + s, rough=0.015))
    out.append(log((-W - 0.1, 0.6, 0.15), (W + 0.1, 0.6, 0.15), 0.16, 0.2, TIMBER[2], seed + 7, rough=0.02, n=5))
    out += roof(-W - 0.35, W + 0.35, (0.62, 3.02), (0.0, 3.4), RUST, seed + 8, 0.03, 0.36, 0.4)
    x = -1.68
    for col in range(8):
        for y in (0.98, 1.5, 2.02):
            if r.random() < 0.16:
                continue
            w, h, a = r.uniform(0.3, 0.42), r.uniform(0.34, 0.46), r.uniform(-0.12, 0.12)
            q = flat([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0.03), (-w / 2, h / 2, 0.02)], pick(r, NOTE), "plain", 2, 2, facing=(0, 0, 1), wash=0.03)
            out.append(q.put((x + r.uniform(-0.04, 0.04), y + r.uniform(-0.05, 0.05), 0.21), (0, 0, a)))
            if r.random() < 0.45:
                out.append(lathe([(0.05, 0), (0, 0.04)], SMITHS, "plain", 1, 6).put(rot=(math.pi / 2, 0, 0)).put((x, y - h * 0.28, 0.23)))
        x += 0.48
    return out


def great_anvil(seed=34000):
    """The first anvil of the guild, on two steps: nobody works on it any more."""
    out = [hewn(3.0, 2.6, 0.34, PALE[1], seed, cut=0.08, rough=0.025, n=2).put((0, 0.17, 0)), hewn(2.2, 1.8, 0.36, PALE[3], seed + 1, cut=0.08, rough=0.025).put((0, 0.5, 0))]
    body = [hewn(1.25, 0.95, 0.3, "#6a6672", seed + 2, "iron", rough=0.02).put((0, 0.83, 0)), hewn(0.7, 0.6, 0.5, "#6a6672", seed + 3, "iron", rough=0.02, taper=-0.15).put((0, 1.2, 0)),
            hewn(1.75, 0.8, 0.45, STEEL, seed + 4, "iron", rough=0.015, cut=0.05).put((0.1, 1.65, 0)),
            lathe([(0.34, 0), (0.27, 0.45), (0.0, 1.05)], STEEL, "iron", seed, 10).put(rot=(0, 0, math.pi / 2)).put((-0.75, 1.7, 0))]
    out += [q.put(rot=(0, 0.3, 0)) for q in body]
    out.append(log((0.3, 1.95, 0.05), (1.25, 1.99, 0.6), 0.13, 0.13, PLANK[2], seed + 6, rough=0.008))
    out.append(hewn(0.34, 0.34, 0.62, IRON, seed + 7, "iron", rough=0.01).put((0.25, 2.05, 0.03), (math.pi / 2, 0.55, 0)))
    return out


def ore(seed=35000):
    """Coal and ore in open bins, iron in bars beside them."""
    r = np.random.default_rng(seed)
    out = []
    for k, (x, colors) in enumerate(((-1.35, COAL), (0.75, ORE))):
        for z in (-0.75, 0.75):
            out += [hewn(0.3, 0.09, 1.9, PLANK[(i + k) % 4], seed + 10 * k + i, "wood", cut=0.02, n=3).put(rot=(0, 0, math.pi / 2)).put((x, 0.17 + i * 0.31, z)) for i in range(2 if z > 0 else 3)]
        for s in (-1, 1):
            out += [log((x + s * 0.95, 0.17 + i * 0.31, -0.75), (x + s * 0.95, 0.17 + i * 0.31, 0.75), 0.09, 0.3, PLANK[i], seed + 20 + i, rough=0.01) for i in range(2)]
            out += [log((x + s * 0.95, 0, z), (x + s * 0.95, 1.0, z), 0.14, 0.14, TIMBER[1], seed + 25) for z in (-0.75, 0.75)]
        for i in range(34):
            a, d = r.uniform(0, 6.28), math.sqrt(r.random())
            s = r.uniform(0.24, 0.42)
            out.append(hewn(s, s, s, pick(r, colors), seed + 30 + i + 50 * k, cut=0.07, rough=0.04, n=1 + 1).put((x + math.cos(a) * d * 0.75, 0.5 + (1 - d) * 0.6, math.sin(a) * d * 0.55), tuple(r.uniform(0, 3, 3))))
    for row in range(3):
        for i in range(4 - row):
            out.append(hewn(0.2, 0.17, 1.8, ["#8a8694", "#7d7988"][i % 2], seed + 150 + row * 5 + i, "iron", cut=0.03, rough=0.006).put(rot=(math.pi / 2, 0, 0)).put((2.25 + i * 0.23 + row * 0.11, 0.1 + row * 0.18, 0)))
    return out


THINGS = {
    "smiths-hall": smiths_hall,
    "smiths-wing": smiths_wing,
    "smiths-forges": smiths_forges,
    "smiths-foundry": smiths_foundry,
    "smiths-lodging": smiths_lodging,
    "quest-board": quest_board,
    "great-anvil": great_anvil,
    "ore": ore,
}

if __name__ == "__main__":
    main(THINGS, "guilds")
