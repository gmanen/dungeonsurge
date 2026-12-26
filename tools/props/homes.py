"""The homes beyond the city's wall. Nobody goes in, but everybody sees them from a gate: roofs above all, so that is
where they differ: gables, dormers, chimneys, tiles. Built into `streets.glb` by `streets.py`. As in town.py, x is to the
right, +z towards the camera, the ground at y = 0.

Two of each size, so that one can stand where the other does.
"""

import math

from town import (  # noqa: E402
    FLOWERS, GREENS, PALE, PLANK, SLATE, TIMBER, barrel, box_, door, flat, flower_box, hewn, leaves, log, pick, ridge_caps, roof, sack, shell, window, woodpile,
)
from town import courses, np  # noqa: E402

CLAY = ["#b0665a", "#bd7466", "#a25b52", "#c58270"]
OCHRE = ["#a8764f", "#b5835a", "#9b6b48", "#c09068"]
MOSSY = ["#8b8a6c", "#97957a", "#7d7f62", "#8d8069"]
WINE = ["#8d5560", "#9a616b", "#804b57", "#a36d74"]
GREY = SLATE[:4]
SAGE = ("#7d9a6b", "#89a676", "#718d60"), "#5d7550"
BLUE = ("#5b86a0", "#66929f", "#527a94"), "#46687c"
ROSE = ("#a8604c", "#b36d58", "#9b5644"), "#7d4638"
SAND = ("#b79a62", "#c2a670", "#aa8d57"), "#86703f"


def dormer(x, z, y, tiles, plaster, seed, paint, lit=True, wide=0.6):
    """A window in the slope, under a small roof of its own; (z, y) is where its front stands on the tiles."""
    out = [
        flat([(x - wide, y - 0.1, z), (x + wide, y - 0.1, z), (x + wide, y + 0.95, z), (x - wide, y + 0.95, z)], plaster, "plaster", 4, 3, 0.01, seed, (0, 0, 1)),
        flat([(x - wide, y + 0.95, z), (x + wide, y + 0.95, z), (x + 0.02, y + 1.58, z), (x - 0.02, y + 1.58, z)], plaster, "plaster", 4, 3, 0.01, seed, (0, 0, 1)),
    ]
    for s in (-1, 1):
        out.append(flat([(x + s * wide, y - 0.9, z), (x + s * wide, y + 0.95, z), (x + s * wide, y + 0.95, z - 1.1), (x + s * wide, y + 0.2, z - 1.1)], plaster, "plaster", 3, 3, 0.01, seed, (s, 0, 0)))
        out.append(log((x + s * wide, y - 0.15, z + 0.03), (x + s * wide, y + 1.0, z + 0.03), 0.13, 0.13, TIMBER[1], seed + s, rough=0.012))
        out += [q.put(rot=(0, math.pi / 2, 0)).put((x, y, z - 0.52)) for q in roof(-0.92, 0.92, (s * (wide + 0.27), 0.76), (0, 1.74), tiles, seed + 3 + s, 0.0, 0.34, 0.34)]
        out.append(log((x + s * (wide + 0.28), y + 0.72, z + 0.42), (x, y + 1.72, z + 0.42), 0.14, 0.08, TIMBER[2], seed + 6 + s, rough=0.015))
    return out + [q.put((0, 0, z)) for q in window(x, y + 0.08, 0.6, 0.7, seed + 9, lit, False, *paint)]


def chimney(x, z, y0, y1, seed, wide=0.72, pots=2):
    """Courses of stone from the roof up, a slab, and pots that lean a little."""
    out = []
    for i in range(4):
        half = wide / 2
        out += [q.put((0, 0, half)).put(rot=(0, i * math.pi / 2, 0)).put((x, 0, z)) for q in courses(-half, half, y0, y1, 0.2, PALE, seed + i, 0.36, 0.26)]
    out.append(hewn(wide + 0.24, wide + 0.24, 0.16, PALE[seed % 5], seed + 5, cut=0.04).put((x, y1 + 0.07, z)))
    for k in range(pots):
        at = (k - (pots - 1) / 2) * 0.34
        out.append(hewn(0.22, 0.22, 0.42, CLAY[(k + seed) % 4], seed + 7 + k, "stone", cut=0.05, taper=0.12).put((x + at, y1 + 0.33, z), (0.03, 0.2, 0.05 * (k * 2 - 1))))
    return out


def shed(side, X, Z, seed, tiles):
    """A lean-to of boards against an end wall, wood under its roof."""
    wide, deep, high, low = 1.5, Z * 1.25, 2.75, 1.9
    x0, x1 = X + 0.1, X + wide
    out = []
    for z in (-deep / 2, deep / 2):
        out.append(log((x1 - 0.1, 0, z), (x1 - 0.1, low, z), 0.16, 0.16, TIMBER[0], seed + int(z), rough=0.02))
        out.append(log((x0, high - 0.12, z), (x1 + 0.15, low - 0.05, z), 0.14, 0.14, TIMBER[1], seed + 2 + int(z), rough=0.02))
    # The slope falls away from the house: laid as one towards +z, then turned.
    out += [q.put(rot=(0, math.pi / 2, 0)) for q in roof(-deep / 2 - 0.25, deep / 2 + 0.25, (x1 + 0.25, low), (x0 - 0.1, high + 0.08), tiles, seed + 4, 0.08, 0.38, 0.4)]
    out += woodpile(x0 + 0.1, x1 - 0.2, 1.0, deep / 2 - 0.4, seed + 5)
    if side < 0:
        out = [q.put(rot=(0, math.pi, 0)).put((0, 0, 0)) for q in out]
    return out


def porch(x, Z, seed, tiles):
    """A little roof on two posts over the door."""
    out = [q.put((x, 0, 0)) for q in roof(-1.0, 1.0, (Z + 1.25, 2.45), (Z - 0.05, 3.05), tiles, seed, 0.05, 0.34, 0.36)]
    for s in (-1, 1):
        out.append(log((x + s * 0.88, 0, Z + 1.05), (x + s * 0.86, 2.5, Z + 1.05), 0.15, 0.15, TIMBER[s], seed + 2 + s, rough=0.025))
        out.append(log((x + s * 0.88, 2.5, Z + 1.12), (x + s * 0.88, 3.0, Z), 0.12, 0.12, TIMBER[0], seed + 5 + s, rough=0.015))
    out.append(log((x - 1.0, 2.46, Z + 1.05), (x + 1.0, 2.46, Z + 1.05), 0.15, 0.13, TIMBER[2], seed + 8, rough=0.02))
    return out


def garden(x0, x1, z0, z1, seed):
    """A fence of pickets, no two alike, with cabbages behind it."""
    r = np.random.default_rng(seed)
    out = []
    for a, b in (((x0, z1), (x1, z1)), ((x0, z0), (x0, z1)), ((x1, z0), (x1, z1))):
        long = math.dist(a, b)
        for y in (0.28, 0.62):
            out.append(log((a[0], y, a[1]), (b[0], y, b[1]), 0.07, 0.05, TIMBER[1], seed + len(out), rough=0.01))
        for k in range(int(long / 0.27) + 1):
            t = min(1, k * 0.27 / long)
            out.append(hewn(0.13, 0.05, r.uniform(0.78, 0.95), pick(r, PLANK), seed + len(out), "wood", rough=0.006, cut=0.02).put((a[0] + (b[0] - a[0]) * t, 0.44, a[1] + (b[1] - a[1]) * t), (0, math.atan2(a[1] - b[1], b[0] - a[0]), r.normal() * 0.05)))
    for i, x in enumerate(np.arange(x0 + 0.4, x1 - 0.2, 0.55)):
        for j, z in enumerate(np.arange(z0 + 0.4, z1 - 0.2, 0.6)):
            out.append(leaves((x, 0.16, z), r.uniform(0.17, 0.24), 18, GREENS, seed + 60 + i * 5 + j, FLOWERS[(i + j) % 3 :: 3] if j % 2 else ()))
    return out


def home(X, Z, EAVE, RIDGE, tiles, plaster, seed, paint, floors=2, base=0.75, sag=0.3, lit=(0,), gable=None, dormers=(), at_door=0.0, chimneys=((0.5, -0.3),), side=None, roofed=False, plot=None, more=()):
    """`gable` as in `with_gable`; `dormers`: their middles; `chimneys`: where, in halves of the house; `side`: which end has a shed;
    `plot`: a garden in front, from x to x; `lit`: which windows glow, counted from the ground up."""
    out = shell(X, Z, EAVE, RIDGE, tiles, plaster, seed, base=base, over=0.5, sag=sag, gap=(at_door,), gable=gable)
    slope, storey = (RIDGE - EAVE) / Z, EAVE / floors
    for k in range(1, floors):
        out.append(log((-X - 0.1, storey * k, Z + 0.02), (X + 0.1, storey * k, Z + 0.02), 0.24, 0.24, TIMBER[k], seed + 300 + k, rough=0.03, n=6))
        for s in (-1, 1):
            out.append(log((s * (X + 0.02), storey * k, -Z), (s * (X + 0.02), storey * k, Z), 0.24, 0.2, TIMBER[k], seed + 303 + k + s, rough=0.03, n=5))
    out += door(at_door, Z, PLANK, seed + 310, 2.0, 0.95)
    if roofed:
        out += porch(at_door, Z, seed + 320, tiles)
    n = 0
    for k in range(floors):
        y = storey * k + (1.05 if k == 0 else 0.75)
        high = min(0.95, storey - 1.35) if floors > 1 else 0.95
        for x in (-X * 0.68, 0.0, X * 0.68) if X > 3 else (-X * 0.55, X * 0.55):
            if k == 0 and abs(x - at_door) < 1.35:
                continue
            out += [q.put((0, 0, Z)) for q in window(x, y, 0.68, high, seed + 330 + 13 * n, n in lit, True, *paint)]
            if k and n % 2 == 0:
                out += flower_box(x, y - 0.2, Z + 0.24, 0.9, seed + 340 + n)
            n += 1
        # The end walls have one each, and braces beside it.
        for s in (-1, 1):
            turned = lambda q, s=s: q.put((0, 0, X)).put(rot=(0, s * math.pi / 2, 0))
            out += [turned(q) for q in window(0, y, 0.62, high, seed + 400 + 7 * k + s, (k + s + seed) % 3 == 0, False, *paint)]
            for t in (-1, 1):
                a, b = (Z * 0.45, Z * 0.92) if (k + seed) % 2 else (Z * 0.92, Z * 0.45)
                out.append(turned(log((t * a, max(base, storey * k) + 0.1, -0.05), (t * b, storey * (k + 1) - 0.15, -0.05), 0.16, 0.14, TIMBER[(k + t) % 3], seed + 420 + k * 3 + t, rough=0.025, n=4)))
    for i, x in enumerate(dormers):
        z = Z * 0.6
        out += dormer(x, z + 0.1, EAVE + (Z - z) * slope - sag * 0.35, tiles, plaster, seed + 440 + 20 * i, paint, (i + seed) % 2 == 0)
    for i, (x, z) in enumerate(chimneys):
        out += chimney(X * x, Z * z, RIDGE - 1.7, RIDGE + 0.75 + 0.25 * i, seed + 480 + 10 * i, 0.72 + 0.12 * (i == 0), 1 + (seed + i) % 2)
    if side:
        out += shed(side, X, Z, seed + 500, tiles)
    if plot:
        out += garden(*plot, Z + 0.35, Z + 1.9, seed + 520)
    ivy = -1 if side == 1 else 1
    for i in range(6 + seed % 3):
        out.append(leaves((ivy * (X - 0.1 - 0.2 * (i * 7 % 3)), 0.35 + i * 0.52, Z + 0.1), 0.4, 30, GREENS, seed + 540 + i, FLOWERS[:1] if i > 4 else ()))
    return out + list(more)


HOMES = {
    "house-broad": lambda: home(3.6, 2.6, 4.9, 7.6, CLAY, "#f3e4c8", 3000, SAGE, lit=(1, 3), gable=(-1.7, 2.5, 7.0), dormers=(1.9,), at_door=0.0, roofed=True, plot=(1.3, 3.5)),
    "house-broad-b": lambda: home(3.6, 2.6, 4.9, 7.8, GREY, "#ecdcc6", 3050, ROSE, lit=(0, 4), base=2.2, dormers=(-1.9, 0.1, 2.0), at_door=-2.4, chimneys=((0.86, 0.0), (-0.6, -0.4)), side=1),
    "house-steep": lambda: home(2.8, 2.7, 5.2, 8.9, OCHRE, "#eadcc2", 3101, BLUE, lit=(0, 2), sag=0.36, gable=(0.7, 2.7, 8.0), at_door=-1.3, chimneys=((-0.6, -0.3),), side=-1),
    "house-steep-b": lambda: home(2.8, 2.7, 5.2, 8.6, WINE, "#f0e2cf", 3150, SAND, lit=(1,), dormers=(-1.2, 1.2), at_door=0.0, roofed=True, chimneys=((0.86, 0.0),), more=barrel(-2.2, 3.4, 3190) + box_(2.1, 0, 3.4, 0.75, 3191, 0.3)),
    "house-low": lambda: home(4.4, 2.7, 3.1, 6.3, MOSSY, "#efdcb8", 3202, ROSE, floors=1, lit=(1,), sag=0.42, dormers=(-2.4, 2.2), at_door=0.0, chimneys=((0.1, -0.2),), plot=(-4.2, -1.3)),
    "house-low-b": lambda: home(4.4, 2.7, 3.1, 6.1, CLAY, "#f1e0c4", 3250, BLUE, floors=1, lit=(0,), base=1.0, sag=0.36, gable=(2.2, 2.8, 5.5), dormers=(-2.0,), at_door=-0.6, chimneys=((-0.86, 0.0),), more=woodpile(-4.2, -2.9, 0.9, 3.05, 3290) + sack(3.9, 3.4, 3291)),
    "house-tall": lambda: home(2.5, 2.4, 6.6, 9.6, WINE, "#e9d8c4", 3303, SAGE, floors=3, lit=(0, 3), sag=0.26, dormers=(0.0,), at_door=0.0, chimneys=((0.7, -0.3), (-0.7, -0.3)), more=barrel(1.9, 3.0, 3390)),
    "house-tall-b": lambda: home(2.5, 2.4, 6.6, 9.4, OCHRE, "#f1e3cd", 3350, BLUE, floors=3, lit=(1, 2), base=2.1, sag=0.24, gable=(0.0, 3.0, 8.9), at_door=-1.1, chimneys=((0.8, -0.35),)),
}
