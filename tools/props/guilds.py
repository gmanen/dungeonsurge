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
    shell, wall_lamp, window, with_gable, woodpile,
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
    """Heavy stone under dark slates: a deep porch with a round arch, banners, and the great chimney of the foundry."""
    r = np.random.default_rng(seed)
    X, Z, EAVE, RIDGE, SAG = 6.4, 3.5, 5.3, 9.3, 0.24
    out = []
    for i, (half, off) in enumerate(((X, Z), (Z, X), (X, Z), (Z, X))):
        turned = lambda q, i=i, o=off: q.put((0, 0, o)).put(rot=(0, i * math.pi / 2, 0))
        if i == 2:
            out.append(turned(flat([(-half, 0, 0), (half, 0, 0), (half, EAVE, 0), (-half, EAVE, 0)], PALE[0], "stone", 8, 4, 0.03, seed, (0, 0, 1))))
            continue
        out += [turned(q) for q in courses(-half, half, 0, EAVE, 0.4, PALE, seed + 10 + i, 1.25, 0.7, rough=0.022)]
        if i % 2:
            for k in range(6):
                y0, y1 = EAVE + (RIDGE - EAVE) * k / 6, EAVE + (RIDGE - EAVE) * (k + 1) / 6
                w0, w1 = Z * (1 - k / 6), Z * (1 - (k + 1) / 6)
                out.append(turned(flat([(-w0, y0, -0.06), (w0, y0, -0.06), (w1, y1, -0.06), (-w1, y1, -0.06)], PALE[1], "stone", 6, 1, 0.02, seed, (0, 0, 1))))
            out += [turned(q) for q in window(0, 2.3, 1.0, 1.4, seed + 20 + i, True, False)]
    over, ends = 0.65, X + 0.6
    slope = (RIDGE - EAVE) / Z
    for s in (-1, 1):
        out += roof(-ends, ends, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), SLATE, seed + 5 + s, SAG, 0.45 if s > 0 else 0.9, 0.45 if s > 0 else 0.9)
        for q in (-1, 1):
            out.append(log((q * (ends + 0.03), EAVE - over * slope, s * (Z + over)), (q * (ends + 0.03), RIDGE + 0.02, 0), 0.24, 0.14, TIMBER[2], seed + 30 + s + q * 3, rough=0.03, n=5))
    out += ridge_caps(-ends, ends, RIDGE + 0.12, 0, SLATE[:3], seed + 7, SAG)
    out = with_gable(out, 0, 4.6, 8.5, Z, EAVE, RIDGE, SAG, SLATE, "#d9cdbd", seed + 200)
    f = lambda q: q.put((0, 0, Z))
    # The porch: a block of stone before the door, open in a round arch.
    P, rad, foot = 1.5, 1.35, 2.2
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
    out += door(0, Z + 0.08, ["#7a4a38", "#6d4132", "#875542"], seed + 70, 2.7, 1.9)
    for q in courses(-1.5, 1.5, 0, 0.16, 2.0, PALE, seed + 72, 1.0, 0.16):
        out.append(f(q.put((0, -0.02, P + 0.45))))
    # Over the arch the guild's own sign.
    out += [f(q) for q in (hewn(1.1, 0.16, 0.5, STEEL, seed + 75, "iron", cut=0.05).put((0, 5.35, 0.1)), hewn(0.24, 0.12, 1.3, PLANK[2], seed + 76, "wood", cut=0.03).put((0, 4.75, 0.06)))][:0]
    for s in (-1, 1):
        out += [f(q) for q in window(s * 4.6, 1.3, 0.95, 1.5, seed + 80 + s, True, False)]
        out += [f(q) for q in banner(s * 3.35, 5.0, 0.35, 0.95, 2.7, SMITHS, seed + 84 + s)]
    out += chimney(-4.6, -0.9, 2.3, 5.0, 12.4, seed + 90)
    out += [leaves((X - 0.2 - 0.2 * (i % 2), 0.35 + i * 0.6, Z + 0.12), 0.42, 34, GREENS, seed + 95 + i) for i in range(6)]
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


def smiths_forges(seed=31000):
    """A long roof of slate on heavy posts, open to the court: three fires in a row, an anvil before each."""
    X, Z, EAVE, RIDGE, SAG = 7.0, 2.6, 3.7, 5.9, 0.28
    out = []
    out += [q.put((0, 0, -Z + 0.2)) for q in courses(-X, X, 0, 1.6, 0.4, PALE, seed, 1.2, 0.6, rough=0.02)]
    out.append(flat([(-X, 0, -Z), (X, 0, -Z), (X, EAVE, -Z), (-X, EAVE, -Z)], "#6a525a", "plaster", 12, 4, 0.02, seed, (0, 0, 1)))
    out.append(flat([(-X, 0, -Z - 0.05), (X, 0, -Z - 0.05), (X, EAVE, -Z - 0.05), (-X, EAVE, -Z - 0.05)], "#e3d3ba", "plaster", 12, 4, 0.0, seed, (0, 0, -1)))
    for i, x in enumerate(np.linspace(-X + 0.2, X - 0.2, 4)):
        out.append(hewn(0.8, 0.8, 0.5, PALE[i], seed + 10 + i, cut=0.08, rough=0.025).put((x, 0.25, Z - 0.1)))
        out.append(log((x, 0.45, Z - 0.1), (x, EAVE - 0.1, Z - 0.1), 0.4, 0.4, TIMBER[i % 3], seed + 14 + i, rough=0.05, n=6, cut=0.08))
        out.append(log((x, 0, -Z + 0.3), (x, EAVE, -Z + 0.3), 0.3, 0.3, TIMBER[(i + 1) % 3], seed + 18 + i, rough=0.03, n=3))
        for s in (-1, 1):
            if abs(x + s) < X:
                out.append(log((x + s * 0.12, 2.3, Z - 0.1), (x + s * 0.95, EAVE - 0.1, Z - 0.1), 0.2, 0.2, TIMBER[1], seed + 22 + i + s, rough=0.02))
    out.append(log((-X - 0.3, EAVE - 0.2, Z - 0.08), (X + 0.3, EAVE - 0.2, Z - 0.08), 0.36, 0.34, TIMBER[1], seed + 30, rough=0.05, n=11, cut=0.05))
    slope, over = (RIDGE - EAVE) / Z, 0.4
    for s in (-1, 1):
        out += roof(-X - 0.5, X + 0.5, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), SLATE, seed + 5 + s, SAG, 0.42 if s > 0 else 0.9, 0.42 if s > 0 else 0.9)
        for q in (-1, 1):
            out.append(log((q * (X + 0.52), EAVE - over * slope, s * (Z + over)), (q * (X + 0.52), RIDGE + 0.02, 0), 0.2, 0.12, TIMBER[2], seed + 34 + s + q * 3, rough=0.03, n=5))
    out += ridge_caps(-X - 0.5, X + 0.5, RIDGE + 0.12, 0, SLATE[:3], seed + 7, SAG)
    for i, x in enumerate((-4.6, 0, 4.6)):
        # Near the front, or the roof would hide them.
        out += hearth(x, 1.2, seed + 100 * (i + 1)) + anvil(x + 0.5, Z + 1.3, seed + 60 + i)
        out += chimney(x, -0.7, 1.05, 4.6, 7.3, seed + 70 + 5 * i)
        out += barrel(x - 1.6, Z + 0.55, seed + 64 + i, 0.8, "#7fc4dd")
    for i, x in enumerate((1.9, 2.25, 2.6)):
        out += blade((x, 0.05, Z + 0.35), 0.95, seed + 80 + i * 5, (-0.22, 0, 0.04 * (i - 1)))
    out += buckler((-X + 0.2, 1.6, Z + 0.15), 0.42, SMITHS, seed + 95) + buckler((X - 0.2, 1.6, Z + 0.15), 0.42, "#3f6f9c", seed + 98)
    return out


def smiths_lodging(seed=32000):
    """Where the smiths sleep, with a balcony along the front; under it the quartermaster hands out what was ordered."""
    X, Z, EAVE, RIDGE = 5.2, 3.0, 5.7, 8.9
    out = shell(X, Z, EAVE, RIDGE, RUST, "#f3e2c4", seed, gap=(-2.6, 2.6), gable=(-2.7, 2.7, 8.2))
    f = lambda q: q.put((0, 0, Z))
    y, deep = 3.0, 1.25
    out += [f(hewn(0.3, 0.1, 2 * X + 0.3, PLANK[i], seed + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put((0, y, 0.16 + i * 0.31))) for i in range(4)]
    out.append(f(log((-X - 0.2, y - 0.14, deep), (X + 0.2, y - 0.14, deep), 0.24, 0.22, TIMBER[1], seed + 5, rough=0.02, n=6)))
    for i, x in enumerate((-X, -X / 3, X / 3, X)):
        out.append(f(log((x, 0, deep), (x, y + 1.05, deep), 0.24, 0.24, TIMBER[i % 3], seed + 6 + i, rough=0.03, n=5)))
    out.append(f(log((-X, y + 0.98, deep), (X, y + 0.98, deep), 0.13, 0.16, TIMBER[2], seed + 12, rough=0.015, n=6)))
    out += [f(log((x, y + 0.05, deep), (x, y + 0.95, deep), 0.08, 0.08, PLANK[i % 4], seed + 14 + i, rough=0.006, n=2)) for i, x in enumerate(np.arange(-X + 0.35, X, 0.42))]
    out += door(-2.6, Z, ["#8a4a40", "#7c4138", "#96544a"], seed + 50, 2.2, 1.15)
    out += hatch(2.4, 2.6, Z + 0.06, seed + 52, helmets)
    for i, x in enumerate((-3.9, 0, 1.5, 3.9)):
        out += [f(q) for q in window(x, 3.75, 0.8, 1.0, seed + 54 + i, i % 3 != 1, False)]
    out += wall_lamp(-1.5, 1.7, Z, seed + 60)
    # What came in today.
    for i, (x, z, s) in enumerate(((-4.5, 1.95, 0.75), (-5.35, 2.2, 0.65), (-4.7, 2.85, 0.6))):
        out += box_(x, 0, Z + z, s, seed + 62 + i, 0.3 * i)
    out += [q for i, (x, z) in enumerate(((0.2, 1.9), (-0.55, 2.2))) for q in sack(x, Z + z, seed + 70 + i)]
    out += woodpile(-1.2, 0.4, 0.8, Z + 0.25, seed + 74)
    return out


def quest_board(seed=33000):
    """A board under a little roof, as wide as four people, full of notes. What they say is up to whoever hung them there."""
    r = np.random.default_rng(seed)
    out = []
    for s in (-1, 1):
        out.append(hewn(0.55, 0.55, 0.35, PALE[2], seed + s, cut=0.06).put((s * 1.9, 0.17, 0)))
        out.append(log((s * 1.9, 0.3, 0), (s * 1.9, 3.1, 0), 0.24, 0.24, TIMBER[0], seed + 3 + s, rough=0.03, n=5))
        out.append(log((s * 1.9, 0.3, -0.75), (s * 1.9, 1.7, -0.1), 0.16, 0.16, TIMBER[1], seed + 5 + s, rough=0.02))
        out += roof(-2.35, 2.35, (s * 0.72, 3.0), (0, 3.55), RUST, seed + 8 + s, 0.05, 0.36, 0.4)
    out += [hewn(0.4, 0.1, 3.7, PLANK[i % 4], seed + 10 + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put((0, 0.85 + i * 0.4, 0)) for i in range(5)]
    x = -1.6
    for col in range(7):
        for y in (0.95, 1.5, 2.05):
            if r.random() < 0.16:
                continue
            w, h, a = r.uniform(0.3, 0.42), r.uniform(0.34, 0.46), r.uniform(-0.12, 0.12)
            q = flat([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0.03), (-w / 2, h / 2, 0.02)], pick(r, NOTE), "plain", 2, 2, facing=(0, 0, 1), wash=0.03)
            out.append(q.put((x + r.uniform(-0.04, 0.04), y + r.uniform(-0.05, 0.05), 0.09), (0, 0, a)))
            if r.random() < 0.45:
                out.append(lathe([(0.05, 0), (0, 0.04)], SMITHS, "plain", 1, 6).put(rot=(math.pi / 2, 0, 0)).put((x, y - h * 0.28, 0.1)))
        x += 0.53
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
    "smiths-forges": smiths_forges,
    "smiths-lodging": smiths_lodging,
    "quest-board": quest_board,
    "great-anvil": great_anvil,
    "ore": ore,
}

if __name__ == "__main__":
    main(THINGS, "guilds")
