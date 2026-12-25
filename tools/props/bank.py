"""Builds the city's bank: apps/client/public/props/bank.glb.

    blender --background --factory-startup --python tools/props/bank.py

It belongs to the city and to no guild, so it has nothing of their halls: no timber, no plaster, no gable, no colours
hung out. A block of cut stone like a strongbox, the same to the left and to the right, with bars before its windows
and a low roof of lead behind a balustrade. As in town.py, x is to the right, +z towards the camera, the ground at
y = 0.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from campus import ball_of, ring, striped  # noqa: E402
from city import bent_arch  # noqa: E402
from seen import seen  # noqa: E402
from town import (  # noqa: E402
    BRASS, FLOWERS, GREENS, IRON,
    boxed, courses, flat, hewn, lathe, leaves, log, main, wall_lamp,
)

# Bluer than it should look, as the temple is: the gold of the sun takes that out of it.
WALL = ["#f3f3ff", "#eaebfb", "#fafaff", "#e4e5f8", "#eff0fe"]
FOOT = ["#b4b8d6", "#bfc3de", "#abafce", "#c6c9e2"]
LEAD = ["#76848f", "#6d7b87", "#7f8d97"]
NAVY = "#2f4f8a"
GOLD = ["#d9981f", "#c98a1a", "#ffcf4a"]


def bars(x0, x1, y0, y1, z, n, seed):
    out = [log((x, y0, z), (x, y1, z), 0.05, 0.05, IRON, seed + i, "iron", rough=0.002) for i, x in enumerate(np.linspace(x0, x1, n + 2)[1:-1])]
    return out + [log((x0, y, z), (x1, y, z), 0.05, 0.07, IRON, seed + 9, "iron", rough=0.002) for y in np.linspace(y0, y1, 4)[1:-1]]


def arched(x, y, w, h, seed, lit=True):
    """A window with a round head, stones round it and bars before it. On a wall in the plane z = 0."""
    color, matter = ("#ffd98a", "glow") if lit else ("#3a4258", "plain")
    foot = h - w / 2
    out = [flat([(-w / 2, 0, 0.03), (w / 2, 0, 0.03), (w / 2, foot, 0.03), (-w / 2, foot, 0.03)], color, matter, facing=(0, 0, 1), wash=0.0),
           lathe([(w / 2, 0), (0, 0.001)], color, matter, seed, 20).put(rot=(math.pi / 2, 0, 0)).put((0, foot, 0.025))]
    out += [q.put((0, 0, 0.06)) for q in bent_arch(w / 2, w / 2, foot, 7, 0.26, 0.24, seed)]
    out += [hewn(0.24, 0.24, foot, WALL[1 + (s > 0)], seed + 8 + s, cut=0.03).put((s * (w / 2 + 0.12), foot / 2, 0.06)) for s in (-1, 1)]
    out.append(hewn(w + 0.75, 0.42, 0.2, FOOT[1], seed + 10, cut=0.05).put((0, -0.1, 0.12)))
    return [q.put((x, y, 0)) for q in out + bars(-w / 2, w / 2, 0, h, 0.1, 3, seed + 11)]


def scales(y, s, seed):
    """Of brass, taller than a man: what is weighed here may be seen from across the square."""
    out = [log((0, 0, 0), (0, 1.5, 0), 0.1, 0.1, BRASS, seed, "plain", rough=0.0), lathe([(0.36, 0), (0.3, 0.1), (0.08, 0.2)], BRASS, "plain", seed, 16), ball_of(0, 1.58, 0, 0.13, BRASS, seed)]
    out.append(log((-0.95, 1.36, 0), (0.95, 1.36, 0), 0.08, 0.1, BRASS, seed + 1, "plain", rough=0.0))
    for k in (-1, 1):
        out += [log((k * 0.9, 1.34, 0), (k * 0.9 + q * 0.3, 0.6, 0), 0.025, 0.025, BRASS, seed + 2, "plain", rough=0.0) for q in (-1, 1)]
        out.append(lathe([(0, 0.42), (0.24, 0.47), (0.36, 0.6), (0.3, 0.6), (0, 0.52)], GOLD[0], "plain", seed, 18).put((k * 0.9, 0, 0)))
    for q in out:
        q.p = q.p * s
    return [q.put((0, y, 0)) for q in out]


def coin(x, y, z, rad, seed):
    """With a sun on it, for no king is known whose head it could be."""
    out = [lathe([(rad, 0), (rad, 0.12), (rad * 0.84, 0.14), (rad * 0.82, 0.08), (0, 0.09)], GOLD[0], "plain", seed, 28), lathe([(rad * 0.3, 0.09), (rad * 0.24, 0.16), (0, 0.18)], GOLD[2], "plain", seed, 16)]
    out += [log((math.cos(a) * rad * 0.42, 0.1, math.sin(a) * rad * 0.42), (math.cos(a) * rad * 0.7, 0.1, math.sin(a) * rad * 0.7), 0.09 * rad, 0.09, GOLD[2], seed + i, "plain", rough=0.0) for i, a in enumerate(np.arange(8) * math.pi / 4)]
    return [q.put(rot=(math.pi / 2, 0, 0)).put((x, y, z)) for q in out]


def city_bank(seed=80000):
    X, Z, FLOOR, TOP = 4.7, 3.5, 3.7, 7.3
    out = []
    for i, (half, off) in enumerate(((X, Z), (Z, X), (X, Z), (Z, X))):
        turned = lambda q, i=i, o=off: q.put((0, 0, o)).put(rot=(0, i * math.pi / 2, 0))
        # Below large stones with deep joints, above smooth ones.
        out += [turned(q.put((0, 0, 0.08))) for q in courses(-half, half, 0, 1.15, 0.4, FOOT, seed + 10 * i, 1.25, 0.56, 0.03)]
        out += [turned(q) for q in courses(-half, half, 1.15, TOP, 0.3, WALL, seed + 10 * i + 1, 1.15, 0.52)]
        for y, d, h in ((1.2, 0.34, 0.2), (FLOOR, 0.3, 0.26), (TOP, 0.6, 0.24), (TOP + 0.24, 0.9, 0.22)):
            out.append(turned(hewn(2 * half + d, d, h, WALL[2] if y > 1.3 else FOOT[3], seed + 40 + i, cut=0.05, rough=0.01, n=6).put((0, y, 0.06))))
        out += [turned(hewn(0.2, 0.3, 0.2, WALL[3], seed + 50 + k, cut=0.03).put((x, TOP - 0.2, 0.14))) for k, x in enumerate(np.linspace(-half + 0.25, half - 0.25, 2 * round(half) + 2))]
        # The corners.
        for s in (-1, 1):
            for k in range(12):
                out.append(turned(hewn(0.95 if k % 2 else 0.62, 0.2, 0.46, FOOT[k % 4], seed + 60 + k, cut=0.05).put((s * (half - (0.4 if k % 2 else 0.23)), 1.55 + 0.49 * k, 0.03))) if abs(1.55 + 0.49 * k - FLOOR) > 0.3 and k < 11 else None)
        # The balustrade, with a ball on every corner.
        n = round(half * 2 / 0.5)
        out += [turned(lathe([(0.1, 0), (0.06, 0.1), (0.12, 0.32), (0.06, 0.52), (0.1, 0.6)], WALL[k % 5], "stone", seed + k, 9).put((x, TOP + 0.35, 0.12))) for k, x in enumerate(np.linspace(-half + 0.35, half - 0.35, n))]
        out.append(turned(hewn(2 * half + 0.3, 0.3, 0.17, WALL[0], seed + 80 + i, cut=0.04, n=6).put((0, TOP + 1.02, 0.12))))
        out += [turned(hewn(0.56, 0.56, 1.0, FOOT[1], seed + 84 + i, cut=0.06).put((-half, TOP + 0.75, 0))), turned(ball_of(-half, TOP + 1.5, 0, 0.27, WALL[2], seed + 86, "stone", 14))]
    out = [q for q in out if q is not None]
    # The roof: four slopes of lead, a seam every step, and on the flat of it the scales.
    e, t, a, b = TOP + 0.4, TOP + 2.1, X - 0.35, Z - 0.35
    u, v = 1.5, 0.7
    low, high = [(-a, e, b), (a, e, b), (a, e, -b), (-a, e, -b)], [(-u, t, v), (u, t, v), (u, t, -v), (-u, t, -v)]
    for i in range(4):
        j = (i + 1) % 4
        way = [(0, 0.6, 1), (1, 0.6, 0), (0, 0.6, -1), (-1, 0.6, 0)][i]
        n = 7 if i % 2 == 0 else 5
        P = lambda k, y, i=i, j=j: tuple(np.array((low, high)[y][i]) * (1 - k) + np.array((low, high)[y][j]) * k)
        out += [flat([P(k / n, 0), P((k + 1) / n, 0), P((k + 1) / n, 1), P(k / n, 1)], LEAD[(k * 2 + i) % 3], "plain", 3, 4, 0.01, seed + k, way) for k in range(n)]
        out += [log(P(k / n, 0), P(k / n, 1), 0.09, 0.09, LEAD[2], seed + 90 + k, "plain", rough=0.004) for k in range(n + 1)]
    out.append(hewn(2 * u + 0.3, 2 * v + 0.3, 0.2, FOOT[1], seed + 99, cut=0.05).put((0, t, 0)))
    out += scales(t + 0.1, 1.6, seed + 100)
    f = lambda q: q.put((0, 0, Z))
    # The way in: three steps, a deep arch, two leaves with studs, a coin over it.
    out += [f(hewn(3.9 - 0.5 * i, 1.9 - 0.45 * i, 0.17, FOOT[i], seed + 110 + i, cut=0.05, n=4).put((0, 0.07 + 0.15 * i, 0.7 - 0.12 * i))) for i in range(3)]
    out += [f(q.put((0, 0, 0.25))) for q in bent_arch(1.12, 1.12, 2.05, 11, 0.48, 0.75, seed + 114)]
    out += [f(hewn(0.55, 0.75, 0.62, FOOT[(k + s) % 4], seed + 120 + k, cut=0.05).put((s * 1.4, 0.68 + 0.63 * k, 0.25))) for s in (-1, 1) for k in range(3)]
    out += [f(lathe([(1.12, 0), (0, 0.001)], "#7a5230", "wood", seed, 28).put(rot=(math.pi / 2, 0, 0)).put((0, 2.05, 0.05)))]
    for s in (-1, 1):
        out.append(f(hewn(1.08, 0.12, 1.68, "#7a5230", seed + 130 + s, "wood", cut=0.02).put((s * 0.55, 1.22, 0.05))))
        out += [f(hewn(1.0, 0.05, 0.13, BRASS, seed + 133, "plain", cut=0.02, rough=0.002).put((s * 0.55, y, 0.13))) for y in (0.6, 1.25, 1.9)]
        out += [f(ball_of(s * (0.2 + 0.24 * k), y, 0.16, 0.05, GOLD[2], seed, "plain", 8)) for k in range(4) for y in (0.6, 1.25, 1.9)]
        out.append(f(ring(s * 0.2, 1.55, 0.2, 0.13, 0.03, BRASS, seed + 136)))
        out += wall_lamp(s * 2.15, 1.95, Z + 0.05, seed + 138 + s)
    out += [f(q) for q in coin(0, 5.55, 0.12, 0.88, seed + 140)]
    out.append(f(ring(0, 5.55, 0.16, 1.02, 0.1, WALL[2], seed + 141)))
    # Windows, each like the one on the other side.
    for s in (-1, 1):
        for k, x in enumerate((1.95, 3.55)):
            out += [f(q) for q in arched(s * x, 4.35, 0.86, 1.95, seed + 150 + 20 * k + s, k == 0 or s < 0)]
    out += [f(q) for q in arched(-3.45, 1.75, 1.0, 1.5, seed + 200, True)]
    for i, off in ((1, X), (3, X)):
        for k, x in enumerate((-1.75, 0, 1.75)):
            out += [q.put((0, 0, off)).put(rot=(0, i * math.pi / 2, 0)) for y, h in ((1.75, 1.5), (4.35, 1.95)) for q in arched(x, y, 0.86, h, seed + 210 + 30 * k + int(y), (k + i + int(y)) % 3 > 0)]
    # A counter behind bars for whoever is in a hurry: scales, coins in rows, a ledger.
    c = 3.4
    out += [f(flat([(c - 0.85, 1.35, 0.03), (c + 0.85, 1.35, 0.03), (c + 0.85, 2.75, 0.03), (c - 0.85, 2.75, 0.03)], "#ffd98a", "glow", facing=(0, 0, 1), wash=0.0))]
    out += [f(hewn(w, 0.24, h, FOOT[k % 3], seed + 220 + k, cut=0.04).put((x, y, 0.08))) for k, (x, y, w, h) in enumerate(((c - 0.95, 2.05, 0.24, 1.5), (c + 0.95, 2.05, 0.24, 1.5), (c, 2.86, 2.2, 0.26)))]
    out += [f(q) for q in bars(c - 0.83, c + 0.83, 1.75, 2.75, 0.1, 6, seed + 224)] + [f(hewn(2.3, 0.75, 0.16, "#7a5230", seed + 230, "wood", cut=0.03).put((c, 1.27, 0.36)))]
    for i in range(12):
        out.append(f(lathe([(0.065, 0), (0.065, 0.05 + 0.05 * (i * 7 % 4)), (0, 0.052 + 0.05 * (i * 7 % 4))], GOLD[i % 3], "plain", seed, 9).put((c - 0.75 + 0.16 * (i % 6), 1.35, 0.42 + 0.17 * (i // 6)))))
    out += [f(hewn(0.3, 0.42, 0.05, "#f6ecd4", seed + 232 + s, "plain", cut=0.01).put((c + 0.6 + s * 0.15, 1.39, 0.45), (0, 0, s * 0.08))) for s in (-1, 1)]
    out += striped(c - 1.2, c + 1.2, 3.35, 2.95, Z + 0.1, Z + 1.05, (NAVY, "#f3e3b8"), seed + 235)
    # Clipped trees in tubs of stone on either side of the steps.
    for s in (-1, 1):
        out += [lathe([(0.3, 0), (0.42, 0.1), (0.48, 0.55), (0.52, 0.62), (0.4, 0.62), (0, 0.55)], FOOT[2], "stone", seed + 240, 14).put((s * 2.45, 0, Z + 1.0)), log((s * 2.45, 0.5, Z + 1.0), (s * 2.45, 1.2, Z + 1.0), 0.1, 0.1, "#8a6248", seed + 241)]
        out += [leaves((s * 2.45, 1.45, Z + 1.0), 0.52, 80, GREENS, seed + 242 + s), leaves((s * 2.45, 2.1, Z + 1.0), 0.34, 50, GREENS, seed + 245 + s, FLOWERS[2:3])]
    return out


if __name__ == "__main__":
    main({"city-bank": city_bank}, "bank", trim=seen)
