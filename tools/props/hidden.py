"""What hides a way or opens one: beasts to be woken in order, walls that are none. Part of `build.py`.

The beasts are told apart by their outline alone: spread wings, a long muzzle over straight forelegs, a neck that
rises from coils, a dome. Everything that matters is a shape, not a line drawn on one.
"""

import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from build import BOARDS, FRAME, IRON, PALER, RIVET, STONES, blob, block, group, lathe, melted
from remade import OLD_STONE, STONE, WORN_STONE, beaten, capsule, coals, ember_bed
from shapes import Piece, board, linear, noise, plane, prism, rivet, rope, settle, smooth, smooth_normals, through, turn, unit, worn

# Paler than the block, and cleaner: hands have rubbed them.
BEAST = "#c8bbaa"
SHELL = "#b0a28f"
DULL = "#54483f"
BRIGHT = "#ffc45a"


def moved(part, at=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Points and faces, stretched, turned and put somewhere before they are melted."""
    p, f = part
    q = (np.array(p, float) * scale) @ turn(*rot).T + np.array(at, float)
    return [tuple(v) for v in q], f


def chain(points, thick, steps=24, around=12):
    """A soft curve through these points, as thick as `thick` says at each of them."""
    pts, r = np.array(points, float), np.array(thick, float)
    n = len(pts)
    u = np.linspace(0, n - 1, steps + 1)
    i = np.clip(u.astype(int), 0, n - 2)
    t = (u - i)[:, None]
    g = lambda j: pts[np.clip(j, 0, n - 1)]
    a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
    q = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
    k = np.interp(u, np.arange(n), r)
    return [capsule(q[j], q[j + 1], k[j], k[j + 1], around) for j in range(steps)]


def feather(a, b, wide, thick, z=0.0):
    """A long flat drop from `a` to `b`, both (x, y), broadest beyond its middle."""
    a, b = np.array(a, float), np.array(b, float)
    long = np.linalg.norm(b - a)
    spin = math.atan2(b[1] - a[1], b[0] - a[0]) - math.pi / 2
    egg = capsule((0, 0.03, 0), (0, long - wide * 0.55, 0), wide * 0.62, wide * 0.52, 14)
    return moved(moved(egg, scale=(1, 1, thick / wide)), (a[0], a[1], z), (0, 0, spin))


def carved(parts, seed, tris, cut=None, voxel=0.009, color=BEAST, soft=2, hew=0.003):
    """Melts shapes into one stone. `cut` says how far each point is taken in (below 0) or left standing."""
    p, f = melted(parts)
    p, t = through(p, f, "REMESH", mode="VOXEL", voxel_size=voxel)
    p = smooth(p, t, soft)
    if cut:
        n = smooth_normals(p, t)
        p = p + n * cut(p, n)[:, None]
    return worn(p, t, seed, voxel, 2, 0, tris * 1.9, color, matter="stone", hew=hew, pale=WORN_STONE)


def eyes(head, middle, ways, size, awake):
    """Set into the stone where the ways from the middle of the head come out."""
    tree = BVHTree.FromPolygons([Vector(v) for v in head.p], head.tri.tolist())
    out = []
    for way in ways:
        d = np.array(way, float) / np.linalg.norm(way)
        hit = tree.ray_cast(Vector(np.array(middle) + d * 0.6), Vector(-d))[0]
        at = np.array(hit)
        for far, k, color, matter in ((-1.12, 1.5, "#2a211d", "plain"), (-0.45, 1.0, BRIGHT if awake else DULL, "glow" if awake else "plain")):
            p, f = blob((0, 0, 0), (size * k, size * k * 0.86, size * k), 12, 8)
            tri = np.array([(a, b, c) for q in f for a, b, c in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))])
            q = np.array(p)
            piece = Piece(matter, q + at + d * size * far, tri, linear(color), normal=unit(q))
            piece.burns = matter == "glow"
            out.append(piece)
    return out


# --- the block --------------------------------------------------------------------

HIGH = 0.35
PRESSED = 0.08


def oblong(wide, deep, y0, y1, seed, color, tris, cut=0.022, rub=4, voxel=0.013):
    """A squared stone lying level, its corners taken off."""
    x, z = wide / 2, deep / 2
    o = [(-x + cut, -z), (x - cut, -z), (x, -z + cut), (x, z - cut), (x - cut, z), (-x + cut, z), (-x, z - cut), (-x, -z + cut)]
    p, f = prism(o, y1 - y0)
    piece = worn(p, f, seed, voxel, rub, 0, tris, color, matter="stone", hew=0.004, pale=WORN_STONE)
    return piece.put((0, (y0 + y1) / 2, 0), (math.pi / 2, 0, 0))


def plinth(seed):
    """One heavy block with a slab on it to stand on, 0.95 by 0.78. Quiet, so that one looks at the beast."""
    return [
        oblong(0.87, 0.7, 0.0, 0.27, seed, OLD_STONE, 560),
        oblong(0.95, 0.78, 0.24, HIGH, seed + 2, STONE, 900, 0.03, 5),
    ]


def socket(seed):
    """The stones let into the floor round it, between which it can sink."""
    out = []
    for i, (x, z, w, d) in enumerate(((0, 0.45, 1.16, 0.105), (0, -0.45, 1.16, 0.105), (0.535, 0, 0.105, 0.78), (-0.535, 0, 0.105, 0.78))):
        out.append(oblong(w, d, -0.03, 0.045 + 0.006 * (i % 3), seed + 10 + i, OLD_STONE, 260, 0.012, 3).put((x, 0, z), (0, 0.012 * (i - 1.5), 0)))
    return out


# --- the beasts, each standing at y = 0 ----------------------------------------------

def raven(seed, awake):
    """Wings half open, the head turned aside so that its great beak shows."""
    parts = [
        moved(blob((0, 0, 0), (0.18, 0.25, 0.175)), (0, 0.36, 0.0), (0.3, 0, 0)),
        blob((0, 0.47, 0.06), (0.165, 0.15, 0.145)),
        *chain([(0, 0.5, 0.03), (-0.005, 0.62, 0.05), (-0.015, 0.7, 0.07)], [0.155, 0.135, 0.125], 5),
    ]
    # The shaggy throat: a few long feathers one over the other.
    for x, y, long in ((-0.075, 0.62, 0.19), (0.06, 0.62, 0.2), (-0.01, 0.58, 0.24), (-0.12, 0.54, 0.18), (0.115, 0.54, 0.19)):
        parts.append(moved(feather((0, 0), (0, -long), 0.11, 0.05), (x, y, 0.155 + 0.025 * (y < 0.6)), (0.1, 0, 0)))
    for s in (-1, 1):
        # The thigh in its trousers, a short leg, four toes.
        parts.append(capsule((s * 0.09, 0.25, 0.03), (s * 0.1, 0.12, 0.06), 0.09, 0.055))
        parts.append(capsule((s * 0.1, 0.14, 0.06), (s * 0.105, 0.03, 0.06), 0.042, 0.042))
        for a in (-0.6, 0.0, 0.6, math.pi):
            long = 0.17 if a != math.pi else 0.1
            parts.append(capsule((s * 0.105, 0.036, 0.06), (s * 0.105 + math.sin(a) * long, 0.024, 0.06 + math.cos(a) * long), 0.038, 0.024, 8))
    # The tail reaches down to the block.
    for x in (-0.08, 0, 0.08):
        parts.append(moved(feather((0, 0), (x * 0.9, -0.31), 0.13, 0.05), (x * 0.5, 0.31, -0.12), (0.42, 0, 0)))
    out = [carved(parts, seed, 2100)]
    for s in (-1, 1):
        wing = chain([(0.1, 0.48, 0), (0.22, 0.66, -0.01), (0.34, 0.85, -0.02), (0.43, 0.88, -0.02)], [0.09, 0.08, 0.07, 0.05], 9)
        for i, tip in enumerate(((0.53, 0.36), (0.445, 0.25), (0.35, 0.19), (0.255, 0.2))):
            root = (0.425 - 0.085 * i, 0.85 - 0.1 * i)
            wing.append(feather(root, tip, 0.135, 0.046, -0.03 - 0.012 * (i % 2)))
        for i in range(4):
            root = (0.42 - 0.08 * i, 0.87 - 0.1 * i)
            wing.append(feather(root, (root[0] + 0.025 - 0.015 * i, root[1] - 0.27 + 0.03 * i), 0.12, 0.05, 0.012))
        wing = [moved(q, scale=(s, 1, 1)) for q in wing]
        wing = [(p, [g[::-1] for g in f] if s < 0 else f) for p, f in wing]
        out.append(carved(wing, seed + 5 + s, 1300, hew=0.002).put((0, 0, -0.04), (-0.12, -s * 0.2, 0)))
    # The head looks to one side and a little down.
    look = np.array([-0.9, -0.12, 0.42]) / np.linalg.norm([-0.9, -0.12, 0.42])
    at = np.array([-0.03, 0.775, 0.085])
    side = np.cross([0, 1, 0], look) / np.linalg.norm(np.cross([0, 1, 0], look))
    beak = [at + look * f + np.array([0, y, 0]) for f, y in ((0.05, 0.0), (0.17, 0.0), (0.285, -0.025), (0.345, -0.085))]
    lower = [at + look * f + np.array([0, y, 0]) for f, y in ((0.05, -0.055), (0.17, -0.062), (0.26, -0.08))]
    head = carved([blob(tuple(at), (0.15, 0.128, 0.15)), blob(tuple(at + look * 0.06 + [0, 0.035, 0]), (0.105, 0.075, 0.105)),
                   *chain(beak, [0.092, 0.084, 0.06, 0.02], 10), *chain(lower, [0.055, 0.042, 0.014], 6)], seed + 9, 1100, voxel=0.008, hew=0.002)
    out.append(head)
    out += eyes(head, at, [look * 0.6 + side * s * 0.8 + np.array([0, 0.36, 0]) for s in (-1, 1)], 0.03, awake)
    return out


def hound(seed, awake):
    """Sits upright and waits: straight forelegs, a deep chest, pricked ears."""
    parts = [
        *chain([(0, 0.17, -0.17), (0, 0.3, -0.12), (0, 0.45, 0.0), (0, 0.52, 0.045)], [0.17, 0.165, 0.175, 0.155], 8),
        blob((0, 0.42, 0.085), (0.145, 0.175, 0.12)),
        *chain([(0, 0.52, 0.03), (0, 0.64, 0.045), (0, 0.72, 0.07)], [0.145, 0.12, 0.11], 5),
    ]
    for s in (-1, 1):
        parts += [
            moved(blob((0, 0, 0), (0.105, 0.185, 0.175)), (s * 0.155, 0.18, -0.12), (0.5, 0, 0)),
            capsule((s * 0.185, 0.06, -0.1), (s * 0.195, 0.048, 0.075), 0.06, 0.05),
            blob((s * 0.195, 0.045, 0.1), (0.058, 0.047, 0.075)),
            *chain([(s * 0.115, 0.44, 0.05), (s * 0.11, 0.27, 0.14), (s * 0.1, 0.1, 0.16), (s * 0.1, 0.045, 0.17)], [0.095, 0.066, 0.056, 0.058], 7),
            blob((s * 0.1, 0.044, 0.225), (0.062, 0.046, 0.085)),
        ]
    parts += chain([(0, 0.08, -0.27), (0.13, 0.05, -0.3), (0.24, 0.045, -0.2), (0.27, 0.045, -0.06), (0.235, 0.05, 0.05)], [0.06, 0.055, 0.052, 0.046, 0.025], 14)

    def cut(p, n):
        # Toes, and the ribs under the skin.
        x = np.abs(p[:, 0])
        d = np.zeros(len(p))
        for mid, front in ((0.1, 0.23), (0.195, 0.1)):
            for o in (-0.02, 0.02):
                d -= 0.014 * np.exp(-(((x - mid - o) / 0.007) ** 2)) * (p[:, 1] < 0.09) * (p[:, 2] > front)
        rib = np.sin((p[:, 1] * 0.8 - p[:, 2] * 0.62) * 78)
        d += 0.007 * rib * np.clip((x - 0.12) / 0.03, 0, 1) * np.exp(-(((p[:, 1] - 0.4) / 0.09) ** 2)) * np.exp(-(((p[:, 2] + 0.03) / 0.08) ** 2))
        return d

    out = [carved(parts, seed, 2900, cut)]
    # A broad collar of the same stone, which a mason would cut from the neck.
    ring = [(math.cos(a) * 0.135, 0.6, 0.04 + math.sin(a) * 0.135) for a in np.linspace(0, 2 * math.pi, 25)]
    out.append(carved([capsule(ring[i], ring[i + 1], 0.032, 0.032, 8) for i in range(24)], seed + 1, 420, voxel=0.007))
    y, z = 0.76, 0.1
    skull = [blob((0, y, z), (0.132, 0.115, 0.14)), capsule((0, y - 0.022, z + 0.07), (0, y - 0.05, z + 0.29), 0.086, 0.06),
             capsule((0, y - 0.08, z + 0.06), (0, y - 0.105, z + 0.25), 0.06, 0.038), blob((0, y - 0.02, z + 0.34), (0.036, 0.03, 0.026))]
    for s in (-1, 1):
        skull += [blob((s * 0.066, y + 0.055, z + 0.095), (0.048, 0.028, 0.05)), blob((s * 0.09, y - 0.045, z + 0.02), (0.055, 0.065, 0.08))]
        ear = [(-0.07, -0.02), (0.07, -0.02), (0.045, 0.11), (0.008, 0.2), (-0.035, 0.11)]
        q, f = prism(ear, 0.055)
        skull.append(moved((q, f), (s * 0.09, y + 0.055, z - 0.045), (-0.15, s * 0.5, -s * 0.24)))
    mouth = lambda p, n: -0.016 * np.exp(-(((p[:, 1] - (y - 0.085 - (p[:, 2] - z) * 0.1)) / 0.009) ** 2)) * (p[:, 2] > z + 0.1)
    head = carved(skull, seed + 3, 1400, mouth, voxel=0.008, hew=0.002)
    face = [head, *eyes(head, (0, y + 0.012, z + 0.06), [(s * 0.62, 0.3, 0.72) for s in (-1, 1)], 0.026, awake)]
    # It turns its head towards whoever comes in.
    face = [q.put((0, 0, -0.05)).put((0, 0, 0.05), (0, 0.35, 0)) for q in face]
    return group(out + face, (0.03, 0, 0.0), (0, -1.05, 0))


def snake(seed, awake):
    """Two coils, and a neck that rises out of them and spreads."""
    way = [(0.12, 0.05, 0.4)]
    thick = [0.012]
    for i in range(19):
        a = 1.15 - i * 0.62
        k = i / 18
        way.append((math.cos(a) * (0.325 - 0.16 * k) * 1.12, 0.075 + 0.24 * max(0, k - 0.3) / 0.7, math.sin(a) * (0.29 - 0.14 * k)))
        thick.append(min(0.088, 0.03 + 0.022 * i))
    coils = carved(chain(way, thick, 74, 12), seed, 2700, lambda p, n: 0.0045 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 26) * np.clip(-n[:, 1] * 2 + 0.7, 0, 1))
    a = 1.15 - 18 * 0.62
    foot = np.array([math.cos(a) * 0.165 * 1.12, 0.31, math.sin(a) * 0.15])
    neck_ = [foot, (0.03, 0.4, -0.13), (0, 0.52, -0.115), (0, 0.66, -0.075), (0, 0.76, -0.04), (0, 0.8, 0.02)]
    neck = chain(neck_, [0.095, 0.1, 0.095, 0.09, 0.085, 0.08], 16)
    neck += [moved(blob((0, 0, 0), (0.27, 0.23, 0.05)), (0, 0.69, -0.085), (0.12, 0, 0)),
             moved(blob((0, 0, 0), (0.165, 0.15, 0.06)), (0, 0.52, -0.1), (0.2, 0, 0))]

    def belly(p, n):
        # The broad plates down its front, each lapping over the next.
        inside = np.clip((n[:, 2] - 0.25) / 0.3, 0, 1) * np.clip((0.088 - np.abs(p[:, 0])) / 0.014, 0, 1)
        return inside * (((p[:, 1] * 17) % 1) * 0.017 - 0.006) * (p[:, 1] < 0.77) * (p[:, 1] > 0.42)

    at = np.array([0, 0.79, 0.06])
    head = carved([moved(blob((0, 0, 0), (0.105, 0.06, 0.115)), tuple(at), (0.25, 0, 0)), capsule(at + [0, -0.012, 0.05], at + [0, -0.055, 0.175], 0.066, 0.036),
                   *[blob(tuple(at + [s * 0.06, 0.024, 0.06]), (0.034, 0.024, 0.062)) for s in (-1, 1)]], seed + 4, 900,
                  lambda p, n: -0.014 * np.exp(-(((p[:, 1] - at[1] + 0.028 + (p[:, 2] - at[2]) * 0.3) / 0.008) ** 2)) * (p[:, 2] > at[2] + 0.03), voxel=0.008, hew=0.002)
    return [coils, carved(neck, seed + 2, 1500, belly, voxel=0.008), head,
            *eyes(head, at + [0, 0.004, 0.045], [(s * 0.85, 0.3, 0.42) for s in (-1, 1)], 0.023, awake)]


def tortoise(seed, awake):
    """A high shell of stepped plates on four short legs, and an old head stretched out."""
    a, b, c, y = 0.285, 0.335, 0.385, 0.17
    # One row of plates along the back, one on either side, and small ones round the rim.
    seeds = [(0, 1.0, z) for z in (-0.95, 0.0, 0.95)] + [(s * 1.05, 0.72, z) for s in (-1, 1) for z in (-0.6, 0.6)]
    seeds = unit(np.array(seeds))
    rim = np.array([(math.cos(t), 0.13, math.sin(t)) for t in (np.arange(11) + 0.5) / 11 * 2 * math.pi])
    cells = np.concatenate([seeds, unit(rim)])

    def plates(p, n):
        d = unit((p - [0, y, 0]) / [a, c, b])
        far = np.sort(np.linalg.norm(d[:, None] - cells[None] * 1.0, axis=2), axis=1)
        gap = far[:, 1] - far[:, 0]
        # Each plate rises in two steps to a flat boss.
        step = np.clip(gap / 0.07, 0, 1) * 0.024 + np.clip((gap - 0.22) / 0.06, 0, 1) * 0.012
        return np.where(p[:, 1] > y + 0.012, step - 0.02, 0)

    dome = blob((0, y, 0), (a, c, b), 32, 24)
    dome = ([(x, max(v, y - 0.03), z) for x, v, z in dome[0]], dome[1])
    brim = [(math.cos(t) * (a + 0.018), y + 0.0, math.sin(t) * (b + 0.018)) for t in np.linspace(0, 2 * math.pi, 33)]
    shell = carved([dome, *[capsule(brim[i], brim[i + 1], 0.03, 0.03, 8) for i in range(32)]], seed, 2900, plates, voxel=0.0085, hew=0.002, soft=1, color=SHELL)
    parts = [moved(blob((0, 0, 0), (a * 0.92, 0.09, b * 0.92)), (0, y - 0.03, 0))]
    for s in (-1, 1):
        for z, out in ((0.215, 0.05), (-0.215, -0.045)):
            parts += [capsule((s * 0.19, 0.16, z), (s * 0.255, 0.05, z + out), 0.1, 0.085), blob((s * 0.265, 0.045, z + out * 1.35), (0.09, 0.046, 0.095))]
    parts += chain([(0, 0.17, 0.24), (0, 0.23, 0.36), (0, 0.32, 0.425)], [0.115, 0.1, 0.09], 6)
    parts += chain([(0, 0.14, -0.3), (0.02, 0.09, -0.4)], [0.045, 0.015], 3)
    folds = lambda p, n: 0.008 * np.sin((p[:, 1] + p[:, 2]) * 95) * (p[:, 2] > 0.33) * (p[:, 1] > 0.2) * (p[:, 1] < 0.3)
    at = np.array([0, 0.375, 0.465])
    head = carved([blob(tuple(at), (0.115, 0.098, 0.125)), capsule(at + [0, -0.006, 0.03], at + [0, -0.024, 0.085], 0.092, 0.075)],
                  seed + 3, 800, lambda p, n: -0.013 * np.exp(-(((p[:, 1] - at[1] + 0.045) / 0.008) ** 2)) * (p[:, 2] > at[2] + 0.02), voxel=0.008, hew=0.002)
    out = [shell, carved(parts, seed + 1, 1700, folds), head,
           *eyes(head, at + [0, 0.004, 0.02], [(s * 0.86, 0.32, 0.34) for s in (-1, 1)], 0.022, awake)]
    return group(out, (0.02, 0, -0.03), (0, -0.8, 0), 1.0)


def beast(shape, seed, awake):
    """On its block. Awake, its eyes are bright and the block has sunk between the stones round it."""
    stood = plinth(seed) + group(shape(seed + 20, awake), (0, HIGH - 0.006, 0))
    return group(stood, (0, -PRESSED if awake else 0, 0)) + socket(seed)


# --- a way boarded up and plastered over ------------------------------------------------

WIDE, TALL = 0.75, 2.0
# The joints somebody drew into the wet plaster, so that it would pass for the wall: height of each course, and its uprights.
COURSES = ((0.0, 0.43, (-0.28, 0.4)), (0.43, 0.86, (-0.5, 0.12)), (0.86, 1.26, (-0.2, 0.47)), (1.26, 1.68, (-0.42, 0.2)), (1.68, 2.02, (-0.1, 0.52)))


def plaster(seed, gone, tris):
    """A skin of plaster over the boards. `gone`, of points (x, y): more than 0 where it has come off."""
    nx, ny = 76, 100
    X, Y = np.linspace(-WIDE, WIDE, nx + 1), np.linspace(0.0, TALL, ny + 1)
    x, y = np.meshgrid(X, Y)
    q = np.stack([x.ravel(), y.ravel()], 1)
    rough = noise(np.c_[q * 3.1, q[:, 0] * 0], seed) * 0.6 + noise(np.c_[q * 9, q[:, 0] * 0], seed + 1) * 0.28
    # Its own edge is torn as well: nobody trimmed it.
    edge = np.minimum(WIDE - np.abs(q[:, 0]), TALL - q[:, 1])
    kept = (gone(q) + rough * 0.42 < 0) & (edge > 0.05 + 0.05 * rough)
    kept = kept.reshape(ny + 1, nx + 1)
    cell = kept[:-1, :-1] & kept[1:, :-1] & kept[:-1, 1:] & kept[1:, 1:]
    n = len(q)
    p = np.concatenate([np.c_[q, np.full(n, 0.034)], np.c_[q, np.full(n, 0.0)]])
    at = lambda i, j: i * (nx + 1) + j
    f = []
    full = lambda i, j: 0 <= i < ny and 0 <= j < nx and cell[i, j]
    for i in range(ny):
        for j in range(nx):
            if not cell[i, j]:
                continue
            a, b, c, d = at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)
            f += [(a, b, c, d), (d + n, c + n, b + n, a + n)]
            for (u, v), (k, l) in (((a, b), (i - 1, j)), ((b, c), (i, j + 1)), ((c, d), (i + 1, j)), ((d, a), (i, j - 1))):
                if not full(k, l):
                    f.append((v, u, u + n, v + n))
    used = np.unique(np.concatenate([np.array(g) for g in f]))
    to = np.zeros(2 * n, int)
    to[used] = np.arange(len(used))
    piece = worn(p[used], [tuple(int(to[k]) for k in g) for g in f], seed + 2, 0.0095, 2, 0, tris, "#a4917f", matter="stone", hew=0.004, pale=WORN_STONE)
    # Each false stone is a little different in tone, as on the wall.
    tone = np.ones(len(piece.p))
    for k, (y0, y1, ups) in enumerate(COURSES):
        inside = (piece.p[:, 1] >= y0) & (piece.p[:, 1] < y1)
        tone[inside] = 0.9 + (k * 4 % 7) * 0.035
        for m, u in enumerate(ups):
            tone[inside & (piece.p[:, 0] > u)] = 0.88 + ((k * 3 + m * 5) % 7) * 0.035
    piece.color = piece.color * tone[:, None]
    # The joints were drawn with a stick: a dark groove, never quite straight, that stops where the plaster does.
    tree = BVHTree.FromPolygons([Vector(v) for v in piece.p], piece.tri.tolist())
    ways = [[(x, y1) for x in np.linspace(-WIDE, WIDE, 60)] for _, y1, _ in COURSES[:-1]]
    ways += [[(u, y) for y in np.linspace(y0, y1, 18)] for y0, y1, ups in COURSES for u in ups]
    p, tri = [], []
    for k, way in enumerate(ways):
        way = np.array(way)
        way = way + np.stack([noise(np.c_[way * 6, way[:, 0] * 0 + k], seed + 7), noise(np.c_[way * 6, way[:, 0] * 0 + k + 9], seed + 8)], 1) * 0.009
        d = unit(np.gradient(way, axis=0))[:, ::-1] * [-1, 1]
        w = 0.0085 * (1 + 0.45 * noise(np.c_[way * 17, way[:, 0] * 0], seed + 9))
        last = None
        for q, o, h in zip(way, d, w):
            hits = [tree.ray_cast(Vector((*(q + o * h * s), 1)), Vector((0, 0, -1)))[0] for s in (-1, 1)]
            if not all(hits):
                last = None
                continue
            p += [(v.x, v.y, v.z + 0.0022) for v in hits]
            m = len(p)
            if last:
                tri += [(m - 4, m - 2, m - 1), (m - 4, m - 1, m - 3)]
            last = True
    tri = np.array(tri)
    n = np.tile([0.0, 0, 1], (len(p), 1))
    p = np.array(p)
    turned_ = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])[:, 2] < 0
    tri[turned_] = tri[turned_][:, ::-1]
    return [piece, Piece("plain", p, tri, linear("#3a2f29"), n)]


def lying(b, at, spin, seed):
    """A board or a crumb that fell flat."""
    r = np.random.default_rng(seed)
    return b.put(rot=(-math.pi / 2 + r.normal() * 0.05, 0, 0)).put(at, (0, spin, r.normal() * 0.05))


def crumbs(seed, count, far):
    """Plaster that came down, in flat bits before the foot of the wall."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(count):
        s = r.uniform(0.05, 0.13) * (1.25 - i / count)
        turns = np.arange(5) / 5 * 2 * math.pi + r.uniform(-0.4, 0.4, 5)
        q = block([(math.cos(a) * s * r.uniform(0.7, 1.2), math.sin(a) * s * r.uniform(0.6, 1)) for a in turns], 0.032, seed + i, ["#a4917f", "#b7a792", "#93826f"][i % 3], tris=90)
        lying(q, (r.uniform(-0.65, 0.65), 0.03, 0.2 + s + r.uniform(0, far)), r.uniform(0, 6), seed + i)
        q.p[:, 1] += 0.002 - q.p[:, 1].min()
        out.append(q)
    return out


HEIGHTS = (0.13, 0.4, 0.655, 0.93, 1.19, 1.45, 1.7, 1.9)


def boarded_way(seed=8500):
    """Boards nailed across a doorway and plastered to look like the wall. Some of the plaster has let go of them."""
    r = np.random.default_rng(seed)
    out = [board(0.12, 1.98, 0.05, FRAME[k], seed + k, tris=240).put((x, 0.99, 0.03)) for k, x in enumerate((-0.62, 0.62))]
    out.append(plane((1.3, 1.9, 0.01), "#17100f", (0, 0.96, 0.012)))
    for i, y in enumerate(HEIGHTS):
        w = 0.225 + r.uniform(-0.03, 0.02)
        out.append(board(w, 1.46 + r.uniform(-0.06, 0.03), 0.034, BOARDS[i % 7], seed + 10 + i, splits=2, tris=300).put(rot=(0, 0, math.pi / 2 + r.normal() * 0.022)).put((r.normal() * 0.012, y, 0.07)))
        for x in (-0.62, 0.62):
            for dy in (-0.05, 0.05):
                out.append(rivet((x + r.normal() * 0.012, y + dy, 0.091), (0, 0, 1), 0.0135, RIVET, int(r.integers(1e9))))

    def gone(q):
        a = 0.36 - np.hypot((q[:, 0] - 0.2) / 0.85, (q[:, 1] - 1.22) / 0.72)
        b = 0.3 - np.hypot((q[:, 0] + 0.56) / 0.6, (q[:, 1] - 0.16) / 0.66)
        return np.maximum(a, b)

    skin = group(plaster(seed + 40, gone, 2600), (0, 0, 0.083))
    return out + skin + crumbs(seed + 60, 9, 0.22)


def boarded_way_broken(seed=8500):
    """The same, kicked in: stumps of the boards on either side, the rest on the floor."""
    r = np.random.default_rng(seed + 1)
    out = [board(0.12, 1.98, 0.05, FRAME[k], seed + k, tris=240).put((x, 0.99, 0.03)) for k, x in enumerate((-0.62, 0.62))]
    for i, y in enumerate(HEIGHTS):
        for s in (-1, 1):
            # The higher, the more is left; the uppermost still hangs together.
            left = 0.2 + 0.17 * max(0, y - 1.2) + r.uniform(0, 0.17)
            long = left / 0.62
            w = 0.215 + r.uniform(-0.03, 0.02)
            b = board(w, long, 0.034, BOARDS[i % 7], seed + 100 + i * 2 + s, splits=2, tris=300, broken=0.36)
            # Its torn end to the middle, bent inwards by the kick.
            b.put(rot=(0, 0, s * math.pi / 2)).put((s * (0.73 - long / 2), y, 0.07), (0, 0, r.normal() * 0.03))
            bend = lambda p, s=s: np.stack([p[:, 0], p[:, 1], p[:, 2] - 0.5 * np.clip(0.5 - s * p[:, 0], 0, 1) ** 1.6], 1)
            out.append(b.warp(bend))
            for dy in (-0.05, 0.05):
                out.append(rivet((s * 0.62 + r.normal() * 0.012, y + dy, 0.091), (0, 0, 1), 0.0135, RIVET, int(r.integers(1e9))))

    def gone(q):
        return 0.86 - np.hypot(q[:, 0] / 0.66, (q[:, 1] - 0.8) / 1.18)

    out += group(plaster(seed + 40, gone, 1700), (0, 0, 0.083))
    fallen = []
    for i, (x, z, spin, long, broken) in enumerate(((-0.25, 0.42, 0.25, 0.8, 0.2), (0.3, 0.55, -0.5, 0.7, 0.3), (0.05, 0.3, 0.08, 0.9, 0.15), (-0.3, 0.72, 1.2, 0.55, 0.35), (0.25, -0.25, 0.4, 0.7, 0.3), (-0.15, -0.42, -0.35, 0.6, 0.25), (0.42, 0.36, 1.9, 0.5, 0.35))):
        b = board(0.2 + r.uniform(-0.05, 0.02), long, 0.034, BOARDS[(i * 3) % 7], seed + 200 + i, splits=2, tris=280, broken=broken)
        b.put(rot=(0, 0, math.pi / 2))
        lying(b, (x, 0.3 + 0.12 * i, z), spin, seed + 220 + i)
        if fallen:
            settle(b, fallen)
        else:
            b.p[:, 1] += 0.002 - b.p[:, 1].min()
        fallen.append(b)
    return out + fallen + crumbs(seed + 260, 12, 0.5)


# --- a piece of wall that turns ------------------------------------------------------------

def turning_wall(seed=8600):
    """Masonry on a pin, the same from both sides, its middle at the origin. One stone is smooth from hands."""
    r = np.random.default_rng(seed)
    thick = 0.35
    out = [plane((1.44, 2.04, thick - 0.07), "#231a17", (0, 1.05, 0))]
    y = 0.012
    for k, (high, cuts) in enumerate(((0.44, (-0.2,)), (0.42, (-0.42, 0.3)), (0.4, (-0.17, 0.2)), (0.42, (0.05,)), (0.4, (-0.35, 0.33)))):
        ends = [-0.75, *cuts, 0.75]
        for i in range(len(ends) - 1):
            a, b = ends[i] + 0.008, ends[i + 1] - 0.008
            lo, hi = y + 0.008, y + high - 0.008
            hand = k == 2 and i == 1
            tone = PALER[2] if hand else STONES[int(r.integers(len(STONES)))]
            j = lambda: r.uniform(-0.005, 0.005)
            q = block([(a + j(), lo + j()), (b + j(), lo + j()), (b + j(), hi + j()), (a + j(), hi + j())], thick + (0.0 if hand else r.uniform(-0.015, 0.02)), seed + 10 * k + i, tone, tris=560)
            q.put(((0, 0, 0)))
            if hand:
                # Pushed ten thousand times in the same place.
                m = np.array([(a + b) / 2, 1.1])
                d = np.exp(-(np.hypot(q.p[:, 0] - m[0], q.p[:, 1] - m[1]) / 0.11) ** 2)
                q.p[:, 2] -= np.sign(q.p[:, 2]) * 0.028 * d
                q.n = smooth_normals(q.p, q.tri)
                q.color = q.color * (1 + 0.4 * d[:, None])
            out.append(q)
        y += high
    # The pin it turns on, in an iron shoe above and below.
    for lo, hi in ((-0.02, 0.05), (2.07, 2.13)):
        out.append(lathe([(0.1, 0), (0.1, hi - lo)], 14, seed + 90 + int(lo), IRON, voxel=0.01, tris=130).put((0, lo, 0)))
    return out


# --- a bowl of fire that a chain holds ---------------------------------------------------------

def fire_bowl_chain(lit, seed=8700):
    """An iron bowl on a stone foot. From its rim a taut chain goes down through a plate in the floor."""
    out = [worn(*ring_stone([(0.27, 0), (0.285, 0.02), (0.285, 0.09), (0.21, 0.135), (0.135, 0.2), (0.115, 0.36), (0.13, 0.5), (0.2, 0.585), (0.235, 0.62), (0.235, 0.665)], 26), seed, 0.012, 3, 0, 1300, STONE, matter="stone", hew=0.004, pale=WORN_STONE)]
    bowl = lathe([(0.03, 0.592), (0.17, 0.607), (0.3, 0.672), (0.385, 0.775), (0.415, 0.868), (0.436, 0.872), (0.447, 0.888), (0.437, 0.906),
                  (0.405, 0.908), (0.388, 0.893), (0.36, 0.79), (0.28, 0.7), (0.16, 0.64), (0.03, 0.628)], 40, seed + 1, "#5f5958", voxel=0.0105, rub=2, tris=2600)
    bowl.p = beaten(bowl.p)
    red = np.clip(noise(bowl.p * [7, 5, 7], seed + 3) * 1.6 - 0.35, 0, 1)[:, None]
    bowl.color = bowl.color * (1 - red * 0.6) + linear("#8a5238") * red * 0.6
    fire = [bowl]
    if lit:
        fire.append(ember_bed(seed + 10, 0.352, 0.795))
        fire += coals(seed + 20, 0.352, 0.8)
    else:
        # Long cold: grey ash, and what did not burn.
        ash = worn(*ring_stone([(0.02, 0.74), (0.3, 0.75), (0.362, 0.8), (0.3, 0.825), (0.15, 0.85), (0.02, 0.86)], 24), seed + 5, 0.013, 3, 0, 420, "#6d6560", matter="plain", hew=0.012, pale="#8d857e")
        fire.append(ash)
        for q in coals(seed + 20, 0.352, 0.822):
            if q.burns or len(fire) > 13:
                continue
            q.matter = "plain"
            up = np.clip(q.n[:, 1:2], 0, 1)
            q.color = np.broadcast_to(linear("#2a2220"), q.p.shape) * (0.8 + 0.5 * up) + linear("#8d857e") * up**3 * 0.25
            fire.append(q)
    out += group(fire, (0, 0.045, 0), (0, 0, 0), 1.0)
    # The chain leaves the rim on the side one sees.
    a = 0.75
    n, s = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
    top, foot = n * 0.452 + [0, 0.845, 0], n * 0.6 + [0, -0.05, 0]
    out.append(rivet(n * 0.425 + [0, 0.885, 0], n, 0.042, RIVET, seed + 30))
    d = (foot - top) / np.linalg.norm(foot - top)
    out_ = np.cross(d, s)
    count, long = 8, np.linalg.norm(foot - top) / 8
    for i in range(count):
        c = top + d * long * (i + 0.5)
        w = s if i % 2 else out_
        half, wide = long / 2 + 0.017, 0.034
        ring = [c + d * half * math.cos(t) * (1.0 if abs(math.cos(t)) > 0.5 else 1.0) + w * wide * np.sign(math.sin(t)) * abs(math.sin(t)) ** 0.6 for t in np.linspace(0, 2 * math.pi, 13)]
        q = rope(ring, 0.0145, "#8b8386", seed + 40 + i, twist=0.0, matter="iron", steps=20, around=6)
        q.ends = None
        out.append(q)
    where = n * 0.595
    o = [(math.cos(t) * 0.115, math.sin(t) * 0.115) for t in np.arange(8) / 8 * 2 * math.pi + math.pi / 8]
    p, f = prism(o, 0.024)
    out.append(worn(p, f, seed + 60, 0.007, 2, 0, 240, IRON, matter="iron", hew=0.002, pale="#a8a0a4").put(rot=(-math.pi / 2, 0, 0)).put(tuple(where + [0, 0.014, 0]), (0, a, 0)))
    p, f = blob((0, 0, 0), (0.052, 0.004, 0.052), 14, 4)
    out.append(Piece("plain", np.array(p) + where + [0, 0.028, 0], np.array([v for g in f for v in ((g[0], g[1], g[2]), (g[0], g[2], g[3]))]), linear("#0f0b0b")))
    for k in range(4):
        t = k * math.pi / 2 + a
        out.append(rivet(where + [math.cos(t) * 0.088, 0.027, math.sin(t) * 0.088], (0, 1, 0), 0.013, RIVET, seed + 70 + k))
    return out


def ring_stone(profile, around):
    """Points and faces of a shape turned about y: (radius, height) from the foot up."""
    p = [(rad * math.cos(a), y, -rad * math.sin(a)) for rad, y in profile for a in np.arange(around) * 2 * math.pi / around]
    m = len(profile)
    f = [list(range(around - 1, -1, -1)), list(range((m - 1) * around, m * around))]
    f += [[k * around + i, k * around + (i + 1) % around, (k + 1) * around + (i + 1) % around, (k + 1) * around + i] for k in range(m - 1) for i in range(around)]
    return p, f


# --- the door with the four beasts -------------------------------------------------------------

def beast_door(seed=8800):
    """One slab with a round top, 1.6 wide, its face at z = 0.13. In four sunk fields the beasts stand out of it by half."""
    half, spring = 0.79, 1.45
    arc = [(half * math.cos(a), spring + half * math.sin(a)) for a in np.linspace(0, math.pi, 26)]
    sides = [(half, y) for y in np.linspace(0, spring, 12)[:-1]]
    p, f = prism(sides + arc + [(-x, y) for x, y in sides[::-1]], 0.26)
    p, t = through(p, f, "REMESH", mode="VOXEL", voxel_size=0.0125)
    p = smooth(p, t, 2)
    x, y = p[:, 0], p[:, 1]
    # How far inside a field, whose upper corners follow the arch.
    rim = np.where(y > spring, half - np.hypot(x, np.maximum(0, y - spring)), half - np.abs(x))
    inside = np.minimum.reduce([np.abs(x) - 0.05, rim - 0.1, np.where(y < 1.03, np.minimum(y - 0.13, 0.98 - y), np.minimum(y - 1.08, 9))])
    sunk = np.clip(inside / 0.02, 0, 1) * 0.055
    # A bead runs round each of them.
    sunk -= 0.014 * np.exp(-(((inside + 0.022) / 0.012) ** 2))
    p[:, 2] -= sunk * (p[:, 2] > 0.05)
    slab = worn(p, t, seed, 0.0125, 2, 0, 5200, STONE, matter="stone", hew=0.004, pale=WORN_STONE)
    out = [slab]
    for shape, at, size, spin in ((raven, (-0.375, 1.13), 0.62, 0.0), (hound, (0.37, 1.13), 0.62, -0.4), (snake, (-0.4, 0.19), 0.74, -1.15), (tortoise, (0.4, 0.26), 0.6, 0.0)):
        for q in shape(seed + 30, False):
            if q.matter != "stone":
                q.color = np.broadcast_to(linear("#3a302a"), q.p.shape).copy()
            q.put(rot=(0, spin, 0), scale=size)
            # Pressed flat against the stone, only its front half showing.
            flat = lambda p: np.stack([p[:, 0], p[:, 1], p[:, 2] * 0.36], 1)
            # What lies behind the beast's middle comes forward with it, or it would drown in the stone.
            q.warp(flat)
            q.put((at[0], at[1], 0.088 + max(0.0, -float(np.median(q.p[:, 2])))))
            q.color = q.color * 0.93
            low, few = through(q.p, q.tri, "DECIMATE", ratio=0.6)
            near = np.argmin(((low[:, None] - q.p[None]) ** 2).sum(2), axis=1) if len(q.p) < 6000 else None
            if near is not None:
                q = Piece(q.matter, low, few, q.color[near], q.n[near])
            keep = q.p[q.tri][:, :, 2].max(1) > 0.07
            q.tri = q.tri[keep]
            out.append(q)
    return out


PROPS = {
    f"beast-{shape.__name__}{'-awake' if awake else ''}": lambda shape=shape, seed=seed, awake=awake: beast(shape, seed, awake)
    for shape, seed in ((raven, 8100), (hound, 8200), (snake, 8300), (tortoise, 8400))
    for awake in (False, True)
} | {
    "boarded-way": boarded_way,
    "boarded-way-broken": boarded_way_broken,
    "turning-wall": turning_wall,
    "fire-bowl-chain": lambda: fire_bowl_chain(False),
    "fire-bowl-chain-lit": lambda: fire_bowl_chain(True),
    "beast-door": beast_door,
}
