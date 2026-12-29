"""Builds the props shaped in Blender: apps/client/public/props/worn.glb.

    blender --background --factory-startup --python tools/props/build.py

Blender 5.3 was used. Everything follows from the seeds: the same script gives
the same props. With names after `--` only those are built, into `worn-try.glb`
next to it, for a quick look.
"""

import math
import sys
import time
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pack  # noqa: E402
from shapes import Piece, board, book, line, noise, plane, prism, rivet, rope, seen, settle, shade, strap, linear, through, turn, unheld, unit, worn  # noqa: E402

OUT = HERE.parent.parent / "apps/client/public/props"

BOARDS = ["#8f6a4a", "#a88058", "#785636", "#93826f", "#684a32", "#b09a7e", "#7f6a58"]
FRAME = ["#7d583a", "#86623f", "#6d4c33"]
IRON = "#6a6463"
RIVET = "#96908d"
# Of thin bars, which show little but their edges.
BARE = "#a59c9a"
ROPE = "#a08558"
DARK = "#140e10"
COVERS = ["#6e3230", "#3b4a50", "#434f3e", "#75603a", "#4a3a3a", "#80503a", "#5a4632", "#3a3436"]


def group(pieces, at=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    return [p.put(at, rot, scale) for p in pieces]


def widths(r, total, n, gap):
    """Boards sawn from different trees: their widths, and where their middles are."""
    w = r.uniform(0.65, 1.45, n)
    w = w / w.sum() * (total - gap * (n - 1))
    x = np.cumsum(np.concatenate([[0], w[:-1] + gap])) + w / 2 - total / 2
    return w, x


def crate(s, seed, open_=False, lying=False, hole=None):
    """A crate `s` across on the floor. `lying`: its boards run level. `hole`: the side with a broken board, 4 its top."""
    r = np.random.default_rng(seed)
    out = []
    h = s / 2
    frame = s * 0.135
    sides = [0, 1, 2, 3] + ([] if open_ else [4])
    for side in sides:
        rot = [(0, side * math.pi / 2, 0), (-math.pi / 2, 0, 0)][side == 4]
        put = lambda piece, x, y, z, spin=0.0: out.append(piece.put((x, y, z), (0, 0, spin)).put((0, h, 0), rot))
        n = int(r.integers(3, 6)) if s > 0.6 else int(r.integers(3, 5))
        w, x = widths(r, s - 0.02, n, 0.009)
        level = lying and side != 4
        for i in range(n):
            snapped = r.uniform(0.3, 0.42) if hole == side and i == n // 2 else 0.0
            b = board(w[i], s - 0.03 + r.uniform(-0.012, 0.012), 0.032, r.choice(BOARDS), seed * 97 + side * 13 + i,
                      splits=2, broken=snapped, tris=240 if s > 0.6 else 180)
            a = r.normal() * 0.012 + (math.pi / 2 if level else 0)
            at = (0, x[i]) if level else (x[i], 0)
            put(b, at[0], at[1], h - 0.018 + r.uniform(-0.008, 0.006), a)
        # The frame nailed over them: heavier wood, cut by eye.
        for end in (-1, 1):
            long = s + r.uniform(0.0, 0.05)
            fw = frame * r.uniform(0.85, 1.2)
            put(board(fw, long, 0.042, r.choice(FRAME), seed * 89 + side * 7 + end, splits=2, tris=220, ragged=0.022),
                r.uniform(-0.01, 0.01), end * (h - frame / 2 + r.uniform(-0.006, 0.006)), h + 0.016,
                math.pi / 2 + r.normal() * 0.014)
            if side != 4:
                put(board(frame * r.uniform(0.85, 1.1), s - frame * 1.7, 0.038, r.choice(FRAME), seed * 83 + side * 5 + end,
                          splits=1, tris=180),
                    end * (h - frame / 2 + r.uniform(-0.006, 0.004)), 0, h + 0.012, r.normal() * 0.014)
            for i in range(n):
                for _ in range(1 if w[i] < 0.15 else 2):
                    if r.random() < 0.12:
                        continue
                    nx = x[i] + r.uniform(-0.3, 0.3) * w[i] if not level else r.uniform(-0.42, 0.42) * s
                    q = np.array([nx, end * (h - frame / 2 + r.uniform(-0.018, 0.018)), h + 0.036])
                    m = turn(*rot)
                    out.append(rivet(m @ q + [0, h, 0], m @ [0, 0, 1], r.uniform(0.0085, 0.0125), RIVET, int(r.integers(1e9))))
        if side in (0, 2) and s > 0.5:
            way = r.choice([-1, 1])
            put(board(frame * 0.92, (s - frame * 2) * 1.3, 0.03, r.choice(BOARDS), seed * 79 + side, splits=1, tris=260),
                0, 0, h + 0.008, way * (math.pi / 4 + r.normal() * 0.03))
    # Iron bent round some of the corners; others lost theirs.
    for x in (-1, 1):
        for z in (-1, 1):
            for y in (0, 1):
                if r.random() < 0.3:
                    continue
                lift = r.uniform(-0.01, 0.01)
                at = (frame * 0.5 + lift) if y == 0 else s - frame * 0.5 + lift
                o = h + 0.038
                a, b = s * r.uniform(0.13, 0.22), s * r.uniform(0.13, 0.22)
                path = [(x * (o - a), at, z * o), (x * (o - 0.012), at, z * o), (x * o, at, z * (o - 0.012)), (x * o, at, z * (o - b))]
                k = 0.7071
                out.append(strap(path, [(0, 0, z), (x * 0.3, 0, z), (x, 0, z * 0.3), (x, 0, 0)], 0.052, 0.0055, IRON,
                                 int(r.integers(1e9)), dent=0.004))
                for q, n_ in (((x * (o - a * 0.75), at, z * (o + 0.004)), (0, 0, z)), ((x * (o + 0.004), at, z * (o - b * 0.75)), (x, 0, 0))):
                    if r.random() < 0.85:
                        out.append(rivet(q, n_, 0.0125, RIVET, int(r.integers(1e9))))
    if s > 0.6:
        for x in (-1, 1):
            o = h + 0.028
            sag = r.uniform(0.09, 0.15)
            y0, y1 = h + 0.08 + r.uniform(-0.02, 0.02), h + 0.08 + r.uniform(-0.02, 0.02)
            out.append(rope([(x * (o - 0.02), y0, -0.12), (x * (o + 0.02), y0 - 0.012, -0.118), (x * (o + 0.03), y0 - sag * 0.7, -0.07),
                             (x * (o + 0.035), y0 - sag, r.uniform(-0.03, 0.03)), (x * (o + 0.03), y1 - sag * 0.65, 0.075),
                             (x * (o + 0.02), y1 - 0.012, 0.125), (x * (o - 0.02), y1, 0.127)], 0.0145, ROPE, seed + x))
            for z, y in ((-0.12, y0), (0.126, y1)):
                knot = rivet((x * (o + 0.004), y, z), (x, 0, 0), 0.03, ROPE, seed + 50 + int(z * 90))
                knot.matter = "cloth"
                out.append(knot)
    deep = s * (0.55 if open_ or hole == 4 else 0.9)
    out.append(plane((s * 0.9, deep, s * 0.9), DARK, (0, deep / 2 + 0.03, 0)))
    # Years under other crates: nothing about it is square any more.
    lean, twist, belly = r.uniform(-0.035, 0.035, 2), r.uniform(-0.05, 0.05), r.uniform(0.008, 0.02)

    def tired(p):
        t = p[:, 1] / s
        a = twist * (t - 0.5)
        x, z = p[:, 0], p[:, 2]
        k = 1 + belly * np.sin(np.clip(t, 0, 1) * math.pi) - 0.015 * t
        q = np.stack([(x * np.cos(a) + z * np.sin(a)) * k + lean[0] * p[:, 1], p[:, 1],
                      (z * np.cos(a) - x * np.sin(a)) * k + lean[1] * p[:, 1]], 1)
        q[:, 1] += noise(p * 1.7 + 3, seed) * 0.02 * t
        return q

    return [p.warp(tired) for p in out]


def loose(wide, long, thick, seed, at, rot, broken=0.0, color=None):
    r = np.random.default_rng(seed)
    return board(wide, long, thick, color or r.choice(BOARDS), seed, splits=2, broken=broken, tris=280, bow=0.02).put(at, rot)


def crate_0():
    return group(crate(0.72, 3, hole=4), (-0.14, 0, -0.05), (0, 0.15, 0)) \
        + group(crate(0.46, 11, lying=True), (0.48, 0, 0.32), (0, 0.7, 0))


def crate_1():
    return group(crate(0.72, 5), (-0.14, 0, -0.05), (0, 0.15, 0)) \
        + group(crate(0.5, 17, lying=True), (-0.1, 0.765, -0.05), (0.012, 0.55, -0.01))


def crate_2():
    """Opened: its lid lies in boards beside it."""
    return group(crate(0.72, 23, open_=True), (0, 0, -0.05), (0, 0.15, 0)) + [
        loose(0.17, 0.72, 0.03, 60, (0.55, 0.33, -0.28), (0, math.pi / 2 + 0.1, 0.24)),
        loose(0.13, 0.7, 0.03, 61, (0.57, 0.32, -0.08), (0, math.pi / 2 - 0.05, 0.27)),
        loose(0.19, 0.66, 0.03, 62, (0.56, 0.27, 0.13), (0, math.pi / 2 + 0.02, 0.22), broken=0.2),
        loose(0.15, 0.7, 0.03, 63, (0.2, 0.025, 0.55), (math.pi / 2, 0.02, 1.25)),
    ]


def crate_3():
    """Stove in: a corner still stands among its boards."""
    turned = (0, 0.2, 0)
    out = []
    for i in range(4):
        out.append(loose(0.17, 0.7, 0.035, 70 + i, (-0.27 + i * 0.18, 0.05, 0), (math.pi / 2, 0, 0)))
    for i, gone in enumerate((0.1, 0.35, 0.22, 0.6)):
        out.append(loose(0.165, 0.62, 0.035, 80 + i, (-0.26 + i * 0.175, 0.36, -0.33), (0.03 * i - 0.04, 0, 0.02 - i * 0.02), broken=gone))
    for i, gone in enumerate((0.2, 0.5, 0.7)):
        out.append(loose(0.165, 0.6, 0.035, 90 + i, (-0.35, 0.35, -0.23 + i * 0.18), (0, math.pi / 2, 0.05 * i), broken=gone))
    out.append(loose(0.1, 0.72, 0.042, 95, (0, 0.13, -0.36), (0, 0, math.pi / 2), color=FRAME[0]))
    out.append(loose(0.1, 0.62, 0.042, 96, (-0.38, 0.13, 0.02), (math.pi / 2, 0, math.pi / 2), color=FRAME[1]))
    out.append(loose(0.1, 0.66, 0.042, 97, (-0.33, 0.35, -0.36), (0, 0, 0.01), color=FRAME[2], broken=0.05))
    out = group(out, rot=turned)
    r = np.random.default_rng(9)
    for i in range(7):
        out.append(loose(r.uniform(0.09, 0.17), r.uniform(0.4, 0.66), 0.032, 100 + i,
                         (0.08 + r.uniform(-0.1, 0.42), 0.3 + i * 0.028, r.uniform(-0.15, 0.5)),
                         (math.pi / 2 + r.uniform(-0.22, 0.12), r.uniform(-0.12, 0.12), r.uniform(0, 3)),
                         broken=r.choice([0.0, 0.25, 0.4])))
        settle(out[-1], out[:-1])
    for i in range(12):
        out.append(rivet((r.uniform(-0.3, 0.6), 0.012, r.uniform(0.2, 0.7)), (r.normal() * 0.4, 1, r.normal() * 0.4), 0.012, RIVET, i))
    return out


def chest(open_, fine, seed):
    """A chest 0.88 wide: heavy boards, a barrelled lid, straps beaten to its shape."""
    r = np.random.default_rng(seed)
    woods = ["#6f2f2a", "#7c3a32", "#63302c"] if fine else ["#8a6242", "#7a5638", "#94704e", "#815c44"]
    metal, bright = ("#c08a34", "#e6b850") if fine else (IRON, RIVET)
    wide, high, deep = 0.88, 0.39, 0.54
    body, lid = [], []
    # Front and back, two or three boards of differing height; the ends the same.
    for z in (-1, 1):
        n = 3 if z > 0 else 2
        w, y = widths(r, high - 0.04, n, 0.006)
        for i in range(n):
            body.append(board(w[i], wide - 0.01 + r.uniform(-0.008, 0.008), 0.042, r.choice(woods), seed * 31 + i + z * 5, tris=420, splits=2, bow=0.007)
                        .put(rot=(0, 0, math.pi / 2 + r.normal() * 0.006)).put((0, y[i] + high / 2 + 0.02, z * (deep / 2 - 0.02 + r.uniform(-0.003, 0.004))), (0, 0 if z > 0 else math.pi, 0)))
    for x in (-1, 1):
        w, y = widths(r, high - 0.04, 2, 0.006)
        for i in range(2):
            body.append(board(w[i], deep - 0.05, 0.04, r.choice(woods), seed * 37 + i + x * 9, tris=260, splits=1, bow=0.006)
                        .put(rot=(0, 0, math.pi / 2)).put((x * (wide / 2 - 0.024), y[i] + high / 2 + 0.02, 0), (0, x * math.pi / 2, 0)))
    rad = deep / 2
    rise = 0.8
    n = 6
    cuts = np.concatenate([[0], np.cumsum(r.uniform(0.75, 1.3, n))])
    cuts = cuts / cuts[-1] * math.pi
    arc = lambda a, o=0.0: np.array([0, math.sin(a) * (rad * rise + o), math.cos(a) * (rad + o)])
    out_ = lambda a: np.array([0, math.sin(a) / rise, math.cos(a)]) / math.hypot(math.sin(a) / rise, math.cos(a))
    for i in range(n):
        a = (cuts[i] + cuts[i + 1]) / 2
        w = np.linalg.norm(arc(cuts[i + 1]) - arc(cuts[i])) * 0.985
        d = out_(a)
        lid.append(board(w, wide + r.uniform(-0.012, 0.014), 0.036, r.choice(woods), seed * 41 + i, tris=420, splits=2, bow=0.006)
                   .put(rot=(0, 0, math.pi / 2)).put(arc(a) * [1, 0.99, 0.98] + d * r.uniform(-0.004, 0.003), (-math.atan2(d[1], d[2]), 0, 0)))
    # Round ends to the lid, of boards cut to the arc.
    for x in (-1, 1):
        p = [(math.cos(a) * rad * 0.93, math.sin(a) * rad * rise * 0.93) for a in np.linspace(0, math.pi, 14)]
        from shapes import prism, worn
        q, f = prism(p, 0.04)
        piece = worn(q, f, seed * 43 + x, 0.006, 5, 0.002, 200, r.choice(woods))
        piece.rest = piece.p[:, [1, 0, 2]]
        lid.append(piece.put((x * (wide / 2 - 0.03), 0, 0), (0, math.pi / 2, 0)))
    lid.append(plane((wide - 0.1, 0.004, deep - 0.09), DARK, (0, 0.012, 0)))
    for x in (-0.3, 0.3):
        x += r.uniform(-0.012, 0.012)
        t = np.linspace(0.03, math.pi - 0.03, 22)
        sway = r.uniform(-0.01, 0.01)
        lid.append(strap([arc(a, 0.02) + [x + sway * math.sin(a), 0, 0] for a in t], [out_(a) for a in t], 0.074, 0.009, metal, seed + int(x * 90), dent=0.005))
        for a in np.linspace(0.18, math.pi - 0.18, 7):
            if r.random() < 0.9:
                a += r.normal() * 0.03
                lid.append(rivet(arc(a, 0.029) + [x + r.uniform(-0.013, 0.013), 0, 0], out_(a), r.uniform(0.012, 0.0155), bright, int(r.integers(1e9))))
        body.append(strap([(x, high + 0.012, deep / 2 + 0.002), (x + sway, high / 2, deep / 2 + 0.006), (x, 0.02, deep / 2 + 0.002)], [(0, 0, 1)] * 3, 0.074, 0.009, metal, seed + 7 + int(x * 90), dent=0.005))
        for y in (0.075, 0.2, 0.335):
            body.append(rivet((x + r.uniform(-0.014, 0.014), y + r.uniform(-0.012, 0.012), deep / 2 + 0.014), (0, 0, 1), 0.0145, bright, int(r.integers(1e9))))
    # Corners: iron beaten round the edge from top to bottom.
    for x in (-1, 1):
        for z in (-1, 1):
            ox, oz = wide / 2 + 0.002, deep / 2 + 0.004
            for y in (0.055, high - 0.035):
                a, b = r.uniform(0.09, 0.14), r.uniform(0.08, 0.13)
                y += r.uniform(-0.006, 0.006)
                body.append(strap([(x * (ox - a), y, z * oz), (x * (ox - 0.014), y, z * oz), (x * ox, y, z * (oz - 0.014)), (x * ox, y, z * (oz - b))],
                                  [(0, 0, z), (x * 0.3, 0, z), (x, 0, z * 0.3), (x, 0, 0)], 0.07, 0.008, metal, int(r.integers(1e9)), dent=0.005))
                for q, n_ in (((x * (ox - a * 0.72), y, z * (oz + 0.008)), (0, 0, z)), ((x * (ox + 0.008), y, z * (oz - b * 0.72)), (x, 0, 0))):
                    body.append(rivet(q, n_, 0.0125, bright, int(r.integers(1e9))))
            body.append(strap([(x * (ox - 0.012), 0.02, z * (oz - 0.012)), (x * (ox - 0.012), high, z * (oz - 0.012))], [(x, 0, z)] * 2, 0.05, 0.011, metal, int(r.integers(1e9)), dent=0.004))
        # A ring hanging from a staple.
        cy, cz, k = 0.2, r.uniform(-0.015, 0.015), np.linspace(0, 2 * math.pi, 15)
        from shapes import Piece  # noqa: F401
        ringed = rope([(x * (wide / 2 + 0.018 + 0.012 * (1 - math.cos(a)) / 2), cy + math.cos(a) * 0.056 + 0.0, cz + math.sin(a) * 0.05) for a in k], 0.0095, metal, seed + x)
        ringed.matter = "iron"
        body.append(ringed)
        body.append(strap([(x * (wide / 2 - 0.006), cy + 0.035, cz), (x * (wide / 2 + 0.02), cy + 0.05, cz), (x * (wide / 2 + 0.02), cy + 0.066, cz), (x * (wide / 2 - 0.006), cy + 0.085, cz)],
                          [(x, -0.6, 0), (x, -0.3, 0), (x, 0.3, 0), (x, 0.6, 0)], 0.03, 0.006, metal, seed + 60 + x))
    # The foot it stands on, worn on the floor.
    for z in (-1, 1):
        body.append(board(0.05, wide + 0.02, 0.05, FRAME[2], seed * 47 + z, tris=200).put(rot=(0, 0, math.pi / 2)).put((0, 0.022, z * (deep / 2 - 0.004))))
    body.append(plane((wide - 0.07, 0.07 if open_ else high - 0.03, deep - 0.07), DARK, (0, 0.075 if open_ else high / 2 + 0.03, 0)))
    if not open_:
        # A lock plate cut like a shield, hanging a little askew, with its hasp.
        from shapes import prism, worn
        shield = [(-0.066, 0.075), (-0.03, 0.082), (0, 0.075), (0.032, 0.084), (0.068, 0.074), (0.071, 0.0), (0.055, -0.05), (0.02, -0.078), (0, -0.092), (-0.022, -0.076), (-0.056, -0.048), (-0.07, 0.0)]
        q, f = prism(shield, 0.018)
        plate = worn(q, f, seed + 3, 0.004, 3, 0, 260, "#a87a34", matter="iron", hew=0.0035, pale="#f0cc78")
        body.append(plate.put((0.004, 0.305, deep / 2 + 0.018), (0, 0, 0.05)))
        for x, y in ((-0.05, 0.36), (0.055, 0.362), (0.004, 0.232)):
            body.append(rivet((x, y, deep / 2 + 0.028), (0, 0, 1), 0.0085, "#d8ac58", int(r.integers(1e9))))
        body.append(strap([(0.004, 0.475, deep / 2 + 0.004), (0.004, 0.44, deep / 2 + 0.028), (0.004, 0.345, deep / 2 + 0.034)], [(0, 0.4, 1), (0, 0.2, 1), (0, 0, 1)], 0.044, 0.01, "#8a642c", seed + 5, dent=0.004))
        body.append(plane((0.013, 0.036, 0.01), "#0c080a", (0.006, 0.287, deep / 2 + 0.0265), (0, 0, 0.05)))
        body.append(plane((0.022, 0.02, 0.01), "#0c080a", (0.005, 0.305, deep / 2 + 0.0265), (0, 0, 0.75)))
    # The body swells a little, the lid sits crooked on it.
    swell = lambda p: np.stack([p[:, 0] * (1 + 0.028 * np.clip(p[:, 1] / high, 0, 1)),
                                p[:, 1] - 0.012 * np.cos(p[:, 0] / wide * math.pi) * (p[:, 1] > 0.1),
                                p[:, 2] * (1 + 0.03 * np.cos(p[:, 0] / wide * math.pi))], 1)
    crown = lambda p: np.stack([p[:, 0] * 1.03, p[:, 1] * (1 + 0.07 * np.cos(p[:, 0] / wide * math.pi)),
                                p[:, 2] * (1 + 0.035 * np.cos(p[:, 0] / wide * math.pi))], 1)
    body = [p.warp(swell) for p in body]
    lid = [p.warp(crown) for p in lid]
    if open_:
        lid = group(group(lid, (0, 0, rad)), (0, high + 0.02, -rad), (-1.82, 0.0, 0.0))
    else:
        lid = group(lid, (0.004, high + 0.022, 0.003), (0, 0.012, 0.009))
    return body + lid


def books(names=6):
    return {f"book-{i}": lambda i=i: book([0.05, 0.062, 0.042, 0.072, 0.05, 0.058][i], [0.25, 0.27, 0.22, 0.29, 0.24, 0.26][i],
                                          [0.17, 0.185, 0.16, 0.2, 0.175, 0.18][i], COVERS[i], 500 + i, splay=0.03) for i in range(names)}


def bookcase(seed, kept=1.0):
    """Shelves sagging under what is left of a library."""
    r = np.random.default_rng(seed)
    out = []
    dark = ["#5d402b", "#674831", "#523826"]
    wood = ["#7d583a", "#86623f", "#74523a"]
    # The back, of upright boards with daylight between some.
    w, x = widths(r, 1.3, 7, 0.006)
    for i in range(7):
        out.append(board(w[i], 1.84 + r.uniform(-0.03, 0.03), 0.028, r.choice(dark), seed * 7 + i, tris=260).put((x[i], 0.95, -0.2), (0, 0, r.normal() * 0.004)))
    for s in (-1, 1):
        out.append(board(0.45, 1.97, 0.075, r.choice(wood), seed * 11 + s, tris=700, splits=2, bow=0.012, taper=0.04)
                   .put(rot=(0, s * math.pi / 2, 0)).put((s * 0.66, 0.985, 0), (0, 0, s * r.uniform(-0.006, 0.01))))
    colors = COVERS + ["#6a4a3a", "#2f4038", "#7a4a2c"]
    count = 0

    def one(thick, high, deep):
        nonlocal count
        count += 1
        if r.random() > kept:
            return []
        return book(thick, high, deep, colors[int(r.integers(len(colors)))], seed * 1000 + count, gilt=r.random() < 0.6, fine=False)

    for shelf in range(5):
        y = 0.1 + shelf * 0.44
        sag = [0.004, 0.02, 0.028, 0.018, 0.008][shelf] * r.uniform(0.8, 1.3)
        tilt = r.normal() * 0.006
        top = lambda q: y + 0.03 - sag * (1 - (q / 0.62) ** 2) + tilt * q
        plank = board(0.43, 1.27, 0.058, r.choice(wood), seed * 13 + shelf, tris=620, splits=2, bow=0.004, taper=0.02)
        plank.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0))
        out.append(plank.warp(lambda p, s=sag, t=tilt: p + np.stack([p[:, 0] * 0, -s * (1 - np.clip(p[:, 0] / 0.62, -1, 1) ** 2) + t * p[:, 0], p[:, 0] * 0], 1)).put((0, y, 0.0)))
        if shelf == 4:
            break
        x = -0.6
        while x < 0.52:
            roll = r.random()
            if roll < 0.13:
                x += r.uniform(0.06, 0.16)
                continue
            if roll < 0.3 and x < 0.3:
                # A few laid flat on each other, not one square with the next.
                at = top(x + 0.13)
                for _ in range(int(r.integers(2, 5))):
                    thick, high, deep = r.uniform(0.035, 0.065), r.uniform(0.2, 0.26), r.uniform(0.15, 0.19)
                    flat = group(one(thick, high, deep), (0, -high / 2, 0))
                    group(flat, rot=(0, 0, math.pi / 2))
                    out += group(flat, (x + 0.13, at + thick / 2 + 0.006, 0.08 + r.uniform(-0.02, 0.02)), (0, r.normal() * 0.14, 0))
                    at += thick + 0.012
                x += 0.27
                continue
            # A row standing, its last one leaning on the others.
            for _ in range(int(r.integers(3, 7))):
                thick, high, deep = r.uniform(0.032, 0.075), r.uniform(0.21, 0.335), r.uniform(0.15, 0.21)
                if x + thick > 0.6:
                    break
                out += group(one(thick, high, deep), (x + thick / 2 + 0.005, top(x), 0.1 - deep / 2 + 0.06 + r.uniform(-0.035, 0.03)), (0, r.normal() * 0.03, r.normal() * 0.012))
                x += thick + 0.0125
            if r.random() < 0.75 and x < 0.42:
                thick, high = r.uniform(0.035, 0.06), r.uniform(0.21, 0.29)
                a = r.uniform(0.16, 0.34)
                foot = x + high * math.sin(a) + 0.008
                out += group(group(one(thick, high, 0.17), (thick / 2, 0, 0)), (foot, top(foot), 0.07), (0, r.normal() * 0.05, a))
                x = foot + thick + 0.025
    out.append(board(0.5, 1.47, 0.085, r.choice(dark), seed * 17, tris=700, splits=2, bow=0.012, taper=0.03, ragged=0.02)
               .put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((0.005, 1.995, 0.005), (0, 0.006, -0.009)))
    for x in (-0.66, 0.66):
        for z in (-0.12, 0.13):
            out.append(rivet((x + r.normal() * 0.008, 2.04, z), (0, 1, 0), 0.014, RIVET, int(r.integers(1e9))))
        for shelf in range(5):
            out.append(rivet((x + r.normal() * 0.008, 0.1 + shelf * 0.44 + r.normal() * 0.006, 0.226), (0, 0, 1), 0.011, RIVET, int(r.integers(1e9))))
    lean = r.uniform(0.006, 0.014)
    return [p.warp(lambda q: q + np.stack([q[:, 1] * lean, q[:, 0] * 0, q[:, 0] * 0], 1)) for p in out]


STONES = ["#a4917f", "#97867a", "#b09a84", "#8f7f74", "#a08c7c"]
# Where the stones shade one another.
PALER = ["#cbb9a6", "#bdaca0", "#d6c2ac", "#b3a398"]


def block(outline, deep, seed, color, tris=520, pale="#cdb89e"):
    """A stone cut to an outline: its rims worn round, a corner or two knocked off."""
    r = np.random.default_rng(seed)
    p = np.array(outline, dtype=float)
    mid = p.mean(0)
    pts = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        cut = r.uniform(0.03, 0.09) if r.random() < 0.45 else 0.012
        for q in (a, c):
            d = q - b
            pts.append(b + d / np.linalg.norm(d) * min(cut * r.uniform(0.6, 1.4), np.linalg.norm(d) * 0.3))
        # A long side bows.
        d = c - b
        if np.linalg.norm(d) > 0.25:
            pts.append((b + c) / 2 + (mid - (b + c) / 2) * r.uniform(-0.02, 0.07))
    q, f = prism(pts, deep)
    return worn(q, f, seed, 0.016, 5, 0, tris, color, matter="stone", hew=0.005, pale=pale)


def lathe(profile, around, seed, color, voxel=0.006, rub=3, tris=300, matter="iron"):
    """Turned about y: `profile` gives radius and height from the foot up."""
    p = [(rad * math.cos(a), y, -rad * math.sin(a)) for rad, y in profile for a in np.arange(around) * 2 * math.pi / around]
    f = [list(range(around - 1, -1, -1)), list(range((len(profile) - 1) * around, len(profile) * around))]
    for k in range(len(profile) - 1):
        for i in range(around):
            j = (i + 1) % around
            f.append([k * around + i, k * around + j, (k + 1) * around + j, (k + 1) * around + i])
    return worn(p, f, seed, voxel, rub, 0, tris, color, matter=matter, hew=0.003, pale="#a8a0a4")


def lantern(seed):
    """Stands on its foot at the origin, 0.4 high with its ring; the light goes between its posts."""
    r = np.random.default_rng(seed)
    out = [
        lathe([(0.088, 0), (0.095, 0.012), (0.09, 0.03), (0.066, 0.04)], 10, seed, IRON, tris=260),
        lathe([(0.098, 0.222), (0.1, 0.234), (0.062, 0.272), (0.03, 0.296), (0.03, 0.312), (0.014, 0.318)], 10, seed + 1, IRON, tris=340),
    ]
    for i in range(5):
        a = i / 5 * 2 * math.pi + 0.3
        x, z = math.cos(a) * 0.076, math.sin(a) * 0.076
        out.append(strap([(x, 0.03, z), (x * 1.05, 0.13, z * 1.05), (x, 0.232, z)], [(x, 0, z)] * 3, 0.014, 0.008, IRON, seed + 9 + i, dent=0.002))
    ring = rope([(math.cos(a) * 0.034, 0.348 + math.sin(a) * 0.036, 0) for a in np.linspace(0, 2 * math.pi, 13)], 0.007, IRON, seed)
    ring.matter = "iron"
    out.append(ring)
    lean = r.normal() * 0.03
    return [p.warp(lambda q: q + np.stack([q[:, 1] * lean, q[:, 0] * 0, q[:, 0] * 0], 1)) for p in out]


def bracket():
    """An arm of iron from a wall at z = 0, a lantern hanging from its end."""
    out = [
        strap([(0, 0.2, 0.012), (0.004, 0, 0.018), (0, -0.2, 0.012)], [(0, 0, 1)] * 3, 0.085, 0.016, IRON, 801, dent=0.005),
        strap([(0, 0.13, 0.02), (0, 0.15, 0.2), (0, 0.135, 0.34), (0, 0.165, 0.38)], [(0, 1, 0)] * 4, 0.032, 0.02, IRON, 802, dent=0.004),
        strap([(0, -0.13, 0.02), (0, -0.05, 0.12), (0, 0.09, 0.2), (0, 0.13, 0.26)], [(0, 1, -0.8)] * 4, 0.026, 0.014, IRON, 803, dent=0.004),
    ]
    out[1].ends = None  # Its tip turns up: a hook.
    for y in (0.17, -0.165):
        out.append(rivet((0.008, y, 0.026), (0, 0, 1), 0.018, RIVET, 804 + int(y * 100)))
    return out + group(lantern(810), (0, -0.245, 0.345), (0.05, 0.4, 0))


def archway(seed=900):
    """A door of heavy boards in an arch of worked stone; its back at z = 0."""
    r = np.random.default_rng(seed)
    out = []
    half, spring, thick = 0.58, 1.6, 0.3
    color = lambda: STONES[int(r.integers(len(STONES)))]
    for side in (-1, 1):
        y, i = 0.0, 0
        while y < spring - 0.02:
            high = r.uniform(0.26, 0.42)
            if spring - y - high < 0.2:
                high = spring - y
            wide = thick + (0.12 if i % 2 == 0 else -0.02) + r.uniform(-0.02, 0.03)
            foot = 0.05 if i == 0 else 0
            x0, x1 = half - foot, half + wide
            shape = [(x0, y + 0.005), (x1, y + 0.005), (x1, y + high - 0.008), (x0 + r.uniform(-0.01, 0.01), y + high - 0.008)]
            out.append(block(shape, 0.42 + foot + r.uniform(-0.03, 0.03), seed + i * 7 + (side + 1) * 50, color())
                       .put((0, 0, 0.2 + foot / 2), (0, 0, 0)))
            if side < 0:
                out[-1].p[:, 0] *= -1
                out[-1].n[:, 0] *= -1
                out[-1].rest[:, 0] *= -1
                out[-1].tri = out[-1].tri[:, ::-1]
            y += high
            i += 1
    # The arch, of wedges; the middle one hangs lower and stands out.
    n = 7
    cuts = np.linspace(0, math.pi, n + 1) + np.concatenate([[0], r.uniform(-0.05, 0.05, n - 1), [0]])
    for i in range(n):
        a, b = cuts[i] + 0.012, cuts[i + 1] - 0.012
        key = i == n // 2
        r0 = half - (0.045 if key else r.uniform(-0.005, 0.015))
        r1 = half + (0.4 if key else thick + r.uniform(-0.02, 0.07))
        at = lambda ang, rad: (math.cos(ang) * rad, spring + math.sin(ang) * rad)
        out.append(block([at(a, r0), at(a, r1), at((a + b) / 2, r1 + 0.02), at(b, r1), at(b, r0), at((a + b) / 2, r0)],
                         0.4 + (0.08 if key else 0) + r.uniform(-0.03, 0.03), seed + 200 + i, color()).put((0, 0, 0.21 + (0.03 if key else 0))))
    # A worn step.
    out.append(block([(-0.66, 0), (0.66, 0), (0.64, 0.085), (0.1, 0.066), (-0.3, 0.07), (-0.65, 0.09)], 0.5, seed + 300, color(), tris=600).put((0.01, 0, 0.36)))
    # The door: boards of unequal width, cut to the arch.
    w, x = widths(r, half * 2 - 0.02, 6, 0.007)
    for i in range(6):
        l, h = x[i] - w[i] / 2, x[i] + w[i] / 2
        top = [(q, spring + math.sqrt(max(0.0, (half + 0.01) ** 2 - q * q)) + r.uniform(-0.006, 0.004)) for q in np.linspace(h, l, 5)]
        ragged = [(q, 0.09 + r.uniform(0, 0.03)) for q in np.linspace(l, h, 5)]
        q, f = prism(ragged + top, 0.06)
        piece = worn(q, f, seed + 400 + i, 0.009, 5, 0.002, 420, ["#6d4730", "#7a5138", "#60402c", "#74503a"][int(r.integers(4))])
        out.append(piece.put((0, 0, 0.13 + r.uniform(-0.006, 0.006))))
    out.append(plane((half * 2, spring + 0.3, 0.02), DARK, (0, spring / 2 + 0.1, 0.08)))
    for y in (0.42, 1.2):
        out.append(strap([(-half + 0.02, y, 0.168), (-0.1, y + 0.012, 0.174), (0.34, y - 0.004, 0.17), (0.43, y, 0.166)], [(0, 0, 1)] * 4,
                         0.085, 0.014, IRON, seed + 500 + int(y * 10), dent=0.006))
        for q in np.linspace(-half + 0.08, 0.36, 6):
            if r.random() < 0.9:
                out.append(rivet((q + r.uniform(-0.01, 0.01), y + r.uniform(-0.01, 0.014), 0.186), (0, 0, 1), 0.0175, RIVET, int(r.integers(1e9))))
    ring = rope([(0.36 + math.sin(a) * 0.062, 0.78 + math.cos(a) * 0.068, 0.17 + 0.014 * (1 - math.cos(a)) / 2) for a in np.linspace(0, 2 * math.pi, 15)], 0.0115, "#8a642c", seed)
    ring.matter = "iron"
    out += [ring, rivet((0.36, 0.85, 0.164), (0, 0, 1), 0.032, "#8a642c", 5)]
    lean = 0.008
    return [p.warp(lambda q: q + np.stack([q[:, 1] * lean, q[:, 0] * 0, noise(q * 1.3, seed) * 0.008], 1)) for p in out]


def pier(seed=950):
    """A square pillar thick enough to hold a vault, with ledges, of a few big stones."""
    r = np.random.default_rng(seed)
    out = []
    y = 0.0
    # How high each course is, and how wide.
    for i, (high, wide) in enumerate([(0.26, 1.04), (0.17, 0.88), (0.5, 0.7), (0.42, 0.69), (0.12, 0.84), (0.46, 0.66), (0.38, 0.65), (0.13, 0.82), (0.2, 1.0)]):
        h = wide / 2
        shape = [(-h, 0.004), (h, 0.004), (h + r.uniform(-0.012, 0.012), high - 0.006), (-h + r.uniform(-0.012, 0.012), high - 0.006)]
        out.append(block(shape, wide + r.uniform(-0.02, 0.02), seed + i * 3, STONES[int(r.integers(len(STONES)))], tris=900)
                   .put((0, 0, 0), (0, int(r.integers(4)) * math.pi / 2 + r.normal() * 0.012, 0)).put((r.normal() * 0.006, y, r.normal() * 0.006)))
        y += high
    # What has come off it lies at its foot.
    for i in range(5):
        a, s = r.uniform(0, 2 * math.pi), r.uniform(0.05, 0.13)
        shape = [(math.cos(q) * s * r.uniform(0.7, 1.1), math.sin(q) * s * r.uniform(0.7, 1.1)) for q in np.arange(5) * 2 * math.pi / 5]
        out.append(block(shape, s * 1.1, seed + 60 + i, STONES[int(r.integers(len(STONES)))], tris=70)
                   .put(rot=(r.uniform(-0.4, 0.4), a, r.uniform(-0.4, 0.4))).put((math.cos(a) * 0.72, s * 0.6, math.sin(a) * 0.72)))
    return out


def broken_stair(seed=2300):
    """What is left of a stair: three whole steps, a fourth that has snapped, and what came down behind.

    Low: the party starts all round it, and it must not hide anybody's legs.
    """
    r = np.random.default_rng(seed)
    # Treads that feet have polished, over darker masonry: the steps are what one sees. Daylight falls on them.
    treads, walls = ["#968778", "#8d7f72", "#9b8b7a"], ["#5d534c", "#564d47", "#645951"]
    lay = (-math.pi / 2, 0, 0)
    out = []
    rise, going, half = 0.2, 0.44, 0.62
    foot = 0.98

    def slab(x0, x1, z0, z1, y, high, salt, color, tris, cut=0.0, pale="#a39482"):
        """A flat stone from `y` up; `cut`: how much of its far end has gone, unevenly."""
        shape = [(x1, -z1), (x1, -z0), (x0 + cut * 0.4, -z0), (x0 + cut, -(z0 + z1) / 2 - 0.1), (x0 + cut * 0.55, -(z0 + z1) / 2), (x0, -z1)] if cut \
            else [(x1, -z1), (x1, -z0), (x0, -z0), (x0, -z1)]
        return block(shape, high, seed + salt, color, tris=tris, pale=pale).put((0, y + high / 2, 0), lay)

    for i in range(4):
        front = foot - i * going
        back = front - going - 0.06
        top = (i + 1) * rise
        gone = 0.24 if i == 3 else 0.0
        # The tread, one stone from side to side, its front edge out over what carries it.
        out.append(slab(back + gone * 0.3, front + 0.045, -half, half - gone, top - 0.085, 0.085, i * 7, treads[i % 3], 420, gone))
        # Two stones carry it, down to the floor.
        seam = r.uniform(-0.18, 0.18)
        for k, (z0, z1) in enumerate([(-half + 0.045, seam), (seam + 0.012, half - 0.045 - gone)]):
            out.append(slab(back + 0.02, front, z0, z1, 0.003, top - 0.092, 100 + i * 9 + k, walls[int(r.integers(3))], 220))
    # What came down lies at the broken end: a piece of the next tread leaning on it, and rubble.
    piece = [(-0.27, -0.2), (0.24, -0.25), (0.3, 0.17), (-0.05, 0.27), (-0.25, 0.13)]
    out.append(block(piece, 0.09, seed + 400, treads[1], tris=300, pale="#a39482").put(rot=lay).put((-0.86, 0.2, 0.36), (0.1, 0.5, 0.75)))
    for i in range(13):
        s = r.uniform(0.05, 0.13)
        x, z = r.uniform(-1.0, -0.6), r.uniform(-0.62, 0.72)
        if i > 9:
            x, z = r.uniform(-0.5, 0.9), half + r.uniform(0.08, 0.2)
        shape = [(math.cos(q) * s * r.uniform(0.7, 1.1), math.sin(q) * s * r.uniform(0.7, 1.1)) for q in np.arange(5) * 2 * math.pi / 5]
        out.append(block(shape, s * 1.1, seed + 420 + i, walls[int(r.integers(3))], tris=70, pale="#8d8071")
                   .put(rot=(r.uniform(-0.5, 0.5), r.uniform(0, 6), r.uniform(-0.5, 0.5))).put((x, s * 0.55, z)))
    return out


def buttress(seed=980):
    """Stones that hold a wall up, each further back than the one below; the wall's face is at z = 0."""
    r = np.random.default_rng(seed)
    out = []
    y = 0.0
    for i, (high, deep) in enumerate([(0.36, 0.62), (0.42, 0.54), (0.36, 0.52), (0.44, 0.4), (0.38, 0.38), (0.32, 0.26)]):
        h = (0.62 if i == 0 else 0.52 if i % 2 else 0.56) / 2
        # Seen from the side: its top slopes where the next stone stands back.
        slope = 0.1 if i in (2, 4, 5) else 0.0
        front = deep + r.uniform(-0.015, 0.015)
        shape = [(-0.06, 0.004), (front, 0.004), (front - 0.01, high - 0.008 - slope), (front - slope * 1.1, high - 0.008), (-0.06, high - 0.008)]
        out.append(block(shape, h * 2 + r.uniform(-0.03, 0.03), seed + i * 3, STONES[int(r.integers(len(STONES)))], tris=700)
                   .put(rot=(0, -math.pi / 2, 0)).put((r.normal() * 0.008, y, 0), (0, r.normal() * 0.01, 0)))
        y += high
    return out


def pilaster(high, seed=3300):
    """A flat pillar let into a wall, its face at z = 0: foot, shaft of big stones, and a head that carries the coping."""
    r = np.random.default_rng(seed)
    out = []
    foot = [(0.24, 0.74, 0.34), (0.12, 0.62, 0.26)]
    head = [(0.1, 0.6, 0.25), (0.2, 0.72, 0.33)]
    left = high - sum(c[0] for c in foot + head)
    n = round(left / 0.46)
    cuts = r.uniform(0.85, 1.15, n)
    shaft = [(left * c / cuts.sum(), 0.5 + r.uniform(-0.015, 0.02), 0.2 + r.uniform(-0.01, 0.012)) for c in cuts]
    y = 0.0
    for i, (tall, wide, deep) in enumerate(foot + shaft + head):
        h = wide / 2
        shape = [(-h, 0.003), (h, 0.003), (h + r.uniform(-0.01, 0.01), tall + 0.004), (-h + r.uniform(-0.01, 0.01), tall + 0.004)]
        out.append(block(shape, deep + 0.08, seed + i * 3, STONES[int(r.integers(len(STONES)))], tris=330)
                   .put((r.normal() * 0.005, y, (deep - 0.08) / 2)))
        y += tall
    return out


def blind_arch(seed=3400):
    """An arch of worked stone on a wall that was never opened, the wall's face at z = 0."""
    r = np.random.default_rng(seed)
    out = []
    half, spring = 0.75, 1.5
    color = lambda: STONES[int(r.integers(len(STONES)))]
    for side in (-1, 1):
        y, i = 0.0, 0
        cuts = r.uniform(0.85, 1.15, 4)
        for c in cuts:
            tall = spring * c / cuts.sum()
            wide = 0.27 + (0.05 if i == 0 else 0) + r.uniform(-0.015, 0.02)
            x0, x1 = sorted((side * half, side * (half + wide)))
            shape = [(x0, y + 0.003), (x1, y + 0.003), (x1, y + tall + 0.004), (x0, y + tall + 0.004)]
            out.append(block(shape, 0.22 + r.uniform(-0.015, 0.02), seed + i * 5 + side, color(), tris=240).put((0, 0, 0.06)))
            y += tall
            i += 1
    n = 9
    cuts = np.linspace(0, math.pi, n + 1) + np.concatenate([[0], r.uniform(-0.03, 0.03, n - 1), [0]])
    for i in range(n):
        a, b = cuts[i] - 0.002, cuts[i + 1] + 0.002
        key = i == n // 2
        r1 = half + (0.4 if key else 0.27 + r.uniform(-0.015, 0.03))
        at = lambda ang, rad: (math.cos(ang) * rad, spring + math.sin(ang) * rad)
        out.append(block([at(a, half), at(a, r1), at((a + b) / 2, r1 + 0.012), at(b, r1), at(b, half), at((a + b) / 2, half)],
                         0.22 + (0.07 if key else 0) + r.uniform(-0.015, 0.02), seed + 40 + i, color(), tris=220).put((0, 0, 0.06)))
    return out


def great_arch(blocked, seed=3700):
    """The heaviest thing on a wall, its face at z = 0: two thick piers, and an arch between them set back twice.

    What it led to is walled up, or, `blocked`, shut with a door that somebody nailed boards across.
    """
    r = np.random.default_rng(seed + (50 if blocked else 0))
    out = []
    salt = iter(range(seed + (400 if blocked else 0), seed + 9999, 5))
    color = lambda: STONES[int(r.integers(len(STONES)))]
    half, spring, top = 0.92, 1.4, 2.86

    def stone(x0, x1, y0, y1, deep, tris=300):
        """From the wall out to `deep`; a little of it lies in the wall."""
        lean = lambda: r.uniform(-0.01, 0.01)
        shape = [(x0, y0 + 0.003), (x1, y0 + 0.003), (x1 + lean(), y1 - 0.004), (x0 + lean(), y1 - 0.004)]
        out.append(block(shape, deep + 0.05, next(salt), color(), tris=tris).put((0, 0, (deep - 0.05) / 2)))

    for side in (-1, 1):
        across = lambda a, b: sorted((side * a, side * b))
        # The pier: a foot, two big stones or three, a ledge that the arch stands on, then a thinner one up to the top.
        stone(*across(half - 0.07, half + 0.86), 0, 0.28, 0.62, 420)
        cut = 0.28 + (spring - 0.46) * r.uniform(0.42, 0.6)
        stone(*across(half, half + 0.76), 0.28, cut, 0.5 + r.uniform(-0.015, 0.02), 420)
        stone(*across(half + 0.01, half + 0.75), cut, spring - 0.18, 0.49 + r.uniform(-0.015, 0.02), 420)
        stone(*across(half - 0.09, half + 0.85), spring - 0.18, spring, 0.6, 360)
        cut = spring + (top - 0.26 - spring) * r.uniform(0.4, 0.6)
        stone(*across(half + 0.4, half + 0.78), spring, cut, 0.36)
        stone(*across(half + 0.41, half + 0.77), cut, top - 0.26, 0.35)
        # The second order, further back.
        cut = spring * r.uniform(0.45, 0.6)
        stone(*across(half - 0.24, half + 0.02), 0, cut, 0.24, 220)
        stone(*across(half - 0.23, half + 0.02), cut, spring, 0.24, 220)

    def ring(near, far, deep, n, key, tris):
        cuts = np.linspace(0, math.pi, n + 1) + np.concatenate([[0], r.uniform(-0.035, 0.035, n - 1), [0]])
        at = lambda ang, rad: (math.cos(ang) * rad, spring + math.sin(ang) * rad)
        for i in range(n):
            a, b = cuts[i] - 0.002, cuts[i + 1] + 0.002
            mid = i == n // 2
            reach = far + (key if mid else r.uniform(-0.03, 0.02))
            out.append(block([at(a, near), at(a, reach), at((a + b) / 2, reach + 0.014), at(b, reach), at(b, near), at((a + b) / 2, near)],
                             deep + (0.08 if mid and key else 0) + 0.05, next(salt), color(), tris=tris).put((0, 0, (deep - 0.05) / 2)))

    ring(half - 0.24, half + 0.02, 0.24, 11, 0, 170)
    ring(half, half + 0.36, 0.42, 9, 0.06, 300)
    # What lies across it all.
    for x0, x1 in [(-1.86, -0.66), (-0.65, 0.58), (0.59, 1.86)]:
        stone(x0, x1, top - 0.26, top, 0.5, 420)
    if not blocked:
        return out
    # Two steps up to it, and the door.
    inner = half - 0.25
    stone(-half + 0.02, half - 0.02, 0, 0.15, 0.68, 380)
    stone(-half + 0.1, half - 0.1, 0.15, 0.3, 0.44, 320)
    for i in range(5):
        x = (i + 0.5) / 5 * 2 - 1
        long = spring - 0.3 + math.sqrt(max(0, 1 - x * x)) * inner + 0.04
        out.append(board(inner * 2 / 5 - 0.012, long, 0.05, FRAME[i % 3], seed + 700 + i, tris=200).put((x * inner, 0.3 + long / 2, 0.06)))
    for i, (x, y, long, tilt) in enumerate([(0.02, 1.0, 1.5, 0.2), (-0.03, 1.5, 1.42, -0.14), (0.05, 0.62, 1.34, -0.33)]):
        plank = board(0.17, long, 0.05, ["#93704c", "#7d5f43", "#8a6a4a"][i], seed + 720 + i, tris=260, splits=2, broken=0.06 if i == 2 else 0)
        out.append(plank.put(rot=(0, 0, math.pi / 2 + tilt)).put((x, y, 0.2 + i * 0.035)))
    return out


def crypt_stair(seed=3900):
    """Two broad steps up to a platform, and at its back an arch three times as high as a man.

    The rock beside and behind it holds its ends. Its origin is on the floor, the first step at z = 1.24.
    """
    r = np.random.default_rng(seed)
    out = []
    salt = iter(range(seed, seed + 9999, 5))
    color = lambda: STONES[int(r.integers(len(STONES)))]
    wide, floor, face = 2.6, 0.66, -0.4
    half, spring, top = 1.45, 2.4, 4.86

    def stone(x0, x1, y0, y1, near, far, tris=260):
        lean = lambda: r.uniform(-0.012, 0.012)
        shape = [(x0 + 0.004, y0), (x1 - 0.004, y0), (x1 - 0.004 + lean(), y1 + lean()), (x0 + 0.004 + lean(), y1 + lean())]
        out.append(block(shape, near - far, next(salt), color(), tris=tris).put((0, 0, (near + far) / 2)))

    def row(x0, x1, n, y0, y1, near, far, tris=260):
        cuts = np.linspace(x0, x1, n + 1) + np.concatenate([[0], r.uniform(-0.2, 0.2, n - 1), [0]])
        for a, b in zip(cuts, cuts[1:]):
            stone(a, b, y0, y1 + r.uniform(-0.012, 0.012), near + r.uniform(-0.03, 0.03), far, tris)

    # The steps, each wider than a man is long, and what one stands on above them.
    row(-wide, wide, 4, 0, 0.2, 1.24, 0.6, 420)
    row(-wide, wide, 3, 0, 0.41, 0.76, 0.2, 420)
    row(-wide, wide, 4, 0, floor, 0.28, -0.35, 400)
    row(-wide, wide, 3, 0, floor, -0.34, -1.05, 300)
    row(-wide, wide, 4, 0, floor, -1.04, -1.8, 240)

    for side in (-1, 1):
        across = lambda a, b: sorted((side * a, side * b))
        back = face - 0.55
        # The pier: a foot, three great stones, and the ledge that the arch stands on.
        stone(*across(half - 0.1, half + 1.0), floor - 0.02, floor + 0.34, face + 0.42, back, 460)
        cuts = np.linspace(floor + 0.34, spring - 0.24, 4) + np.array([0, r.uniform(-0.1, 0.1), r.uniform(-0.1, 0.1), 0])
        for a, b in zip(cuts, cuts[1:]):
            stone(*across(half, half + 0.88 + r.uniform(-0.03, 0.03)), a, b, face + 0.28 + r.uniform(-0.02, 0.02), back, 420)
        stone(*across(half - 0.12, half + 1.0), spring - 0.24, spring, face + 0.42, back, 420)
        # The second order, further back.
        cuts = np.linspace(floor, spring, 5) + np.concatenate([[0], r.uniform(-0.08, 0.08, 3), [0]])
        for a, b in zip(cuts, cuts[1:]):
            stone(*across(half - 0.3, half + 0.02), a, b, face, back - 0.25, 220)
        # The wall that it is let into.
        y = floor
        while y < top - 0.3:
            high = min(r.uniform(0.42, 0.6), top - 0.26 - y)
            if top - 0.26 - y - high < 0.25:
                high = top - 0.26 - y
            within = half + 0.84 if y < spring - 0.1 else math.sqrt(max(0, (half + 0.42) ** 2 - (y + high * 0.35 - spring) ** 2))
            if within < wide + 0.1:
                spans = [(max(within, 0.02), wide + 0.15)] if wide - within < 1.1 else [(max(within, 0.02), (within + wide) / 2 + r.uniform(-0.2, 0.2)), (0, wide + 0.15)]
                if len(spans) == 2:
                    spans[1] = (spans[0][1], wide + 0.15)
                for a, b in spans:
                    stone(*across(a, b), y, y + high, face + r.uniform(0.0, 0.05), back, 240)
            y += high

    def ring(near, far, front, back, n, key, tris):
        cuts = np.linspace(0, math.pi, n + 1) + np.concatenate([[0], r.uniform(-0.03, 0.03, n - 1), [0]])
        at = lambda ang, rad: (math.cos(ang) * rad, spring + math.sin(ang) * rad)
        for i in range(n):
            a, b = cuts[i] - 0.002, cuts[i + 1] + 0.002
            mid = i == n // 2
            reach = far + (key if mid else r.uniform(-0.04, 0.03))
            close = front + (0.1 if mid and key else r.uniform(-0.02, 0.02))
            out.append(block([at(a, near), at(a, reach), at((a + b) / 2, reach + 0.02), at(b, reach), at(b, near), at((a + b) / 2, near)],
                             close - back, next(salt), color(), tris=tris).put((0, 0, (close + back) / 2)))

    ring(half - 0.3, half + 0.02, face, face - 0.8, 13, 0, 200)
    # Behind the corners between the arch and the straight courses, or light comes through there.
    ring(half + 0.25, half + 0.95, face - 0.12, face - 0.5, 9, 0, 160)
    ring(half, half + 0.5, face + 0.24, face - 0.55, 11, 0.12, 340)
    # What lies across it all; one end came down long ago.
    for x0, x1 in [(-wide - 0.1, -1.45), (-1.44, 0.2), (0.21, 1.6)]:
        stone(x0, x1, top - 0.28, top, face + 0.4, face - 0.55, 460)
    stone(-0.9, 0.55, top - 0.02, top + 0.36, face + 0.22, face - 0.5, 420)
    return out


def log(a, b, thick, seed, color="#5d4433", point=0.0, tris=230):
    """A trunk with its bark off, from `a` to `b`; the last `point` of it cut to a stake."""
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    long = float(np.linalg.norm(b - a))
    r = np.random.default_rng(seed)
    y = np.linspace(0, long - point, 9)
    wide = thick * (1 + line(y * 2.3 + 5, seed) * 0.16) * np.linspace(1.06, 0.92, 9)
    profile = [(w, v) for w, v in zip(wide, y)] + ([(0.012, long)] if point else [])
    q = lathe(profile, 14, seed, color, voxel=0.014, rub=2, tris=tris, matter="wood")
    # Out of the upright, onto its line.
    way = (b - a) / long
    side = unit(np.cross([[0.21, 0.13, 0.97]], [way]))[0]
    m = np.stack([side, way, np.cross(side, way)], 1)
    q.p, q.n = q.p @ m.T + a, q.n @ m.T
    return q


def lashing(at, along, thick, seed, turns=4):
    """Rope wound round a trunk that runs `along`."""
    along = np.array(along, dtype=float) / np.linalg.norm(along)
    u = unit(np.cross([along], [[0.3, 0.2, 0.93]]))[0]
    v = np.cross(along, u)
    q = np.linspace(0, turns * 2 * math.pi, turns * 8 + 1)
    path = np.array(at) + np.outer(np.cos(q) * thick, u) + np.outer(np.sin(q) * thick, v) + np.outer((q / q[-1] - 0.5) * turns * 0.045, along)
    out = rope(path, 0.022, "#8a7048", seed, steps=turns * 9, around=5)
    out.ends = None
    return out


def crack(tree, line_, wide, seed, color="#17100d", rough=0.007):
    """A dark line drawn on a shape as seen from above: (x, z) points, drawn out to nothing at its end."""
    r = np.random.default_rng(seed)
    pts = []
    for (ax, az), (bx, bz) in zip(line_, line_[1:]):
        for t in np.linspace(0, 1, 5)[:-1]:
            pts.append((ax + (bx - ax) * t + r.normal() * rough, az + (bz - az) * t + r.normal() * rough))
    pts.append(line_[-1])
    pts = np.array(pts)
    way = unit(np.gradient(pts, axis=0))
    size = wide * np.linspace(1, 0.15, len(pts)) * r.uniform(0.7, 1.3, len(pts))
    p, tri = [], []
    for (x, z), (dx, dz), w in zip(pts, way, size):
        for s_ in (-1, 1):
            at = tree.ray_cast(Vector((x - dz * w * s_, 2, z + dx * w * s_)), Vector((0, -1, 0)))[0]
            p.append((at.x, at.y + 0.006, at.z) if at else (x, p[-1][1] if p else 0, z))
    for i in range(len(pts) - 1):
        a = 2 * i
        tri += [(a, a + 1, a + 2), (a + 1, a + 3, a + 2)]
    p, tri = np.array(p), np.array(tri)
    if np.cross(p[tri[0][1]] - p[tri[0][0]], p[tri[0][2]] - p[tri[0][0]])[1] < 0:
        tri = tri[:, ::-1]
    return Piece("plain", p, tri, linear(color))


def beast_skull(seed=4300):
    """The skull of something nobody down here has met alive; its nose towards +z, its middle at the origin."""
    # A broad flat brow, then a wedge down to the nose; it is seen from above, as it hangs.
    p, f = melted([
        blob((0, 0.08, -0.2), (0.4, 0.24, 0.3), 28, 14),
        blob((0, 0.12, 0.08), (0.43, 0.2, 0.36), 28, 14),
        blob((0, 0.08, 0.4), (0.31, 0.2, 0.38), 26, 14),
        blob((0, 0.05, 0.7), (0.23, 0.19, 0.34), 24, 14),
        blob((0, 0.03, 0.94), (0.21, 0.16, 0.24), 24, 14),
    ] + [blob((s * x, y, z), size, 20, 12) for s in (-1, 1) for x, y, z, size in (
        (0.36, 0.2, 0.06, (0.15, 0.12, 0.2)),
        (0.36, 0.0, 0.36, (0.11, 0.11, 0.3)),
        (0.13, -0.1, 0.7, (0.09, 0.1, 0.36)),
        (0.42, 0.14, -0.22, (0.16, 0.14, 0.15)),
    )])
    out = worn(p, f, seed, 0.015, 3, 0, 3400, "#b3a284", matter="plain", hew=0.007, pale="#dccba6")
    dark = np.zeros(len(out.p))
    # Eyes that look up and aside, and the long hole of the nose with a bridge in its middle.
    for x, y, z, wide, long, deep in [(-0.27, 0.23, 0.27, 0.15, 1.3, 0.17), (0.27, 0.23, 0.27, 0.15, 1.3, 0.17),
                                      (-0.075, 0.2, 0.86, 0.06, 2.4, 0.13), (0.08, 0.2, 0.85, 0.06, 2.3, 0.13)]:
        k = np.clip(1.35 - np.linalg.norm((out.p - [x, y, z]) * [1, 0.7, 1 / long], axis=1) / wide, 0, 1)
        k = np.clip(k * 1.6, 0, 1)
        k = k * k * (3 - 2 * k)
        out.p[:, 1] -= k * deep
        dark = np.maximum(dark, np.clip(k * 2.6, 0, 1))
    out.color = out.color * (1 - 0.93 * dark[:, None])
    # Old bone is stained in patches, and dark where one bone meets the next.
    out.color = out.color * (1 + 0.3 * np.minimum(0, noise(out.p * 5, seed + 3)))[:, None]
    # Years of soot from the fire under its nose.
    soot = np.clip((out.p[:, 2] - 0.56 + noise(out.p * 7, seed + 4) * 0.2) / 0.4, 0, 1)
    out.color = out.color * (1 - 0.86 * soot[:, None])
    tree = BVHTree.FromPolygons([Vector(v) for v in out.p], out.tri.tolist())
    parts = [out]
    # The seams between its bones, then what the blow that killed it left.
    for i, (wide, way) in enumerate((
        (0.011, [(0.0, -0.34), (0.02, -0.2), (-0.015, -0.02), (0.012, 0.16), (0.0, 0.34), (0.01, 0.56), (0.0, 0.7)]),
        (0.009, [(0.0, 0.0), (-0.12, 0.03), (-0.2, -0.03), (-0.31, 0.0)]),
        (0.009, [(0.0, 0.0), (0.11, -0.03), (0.21, 0.02), (0.32, -0.02)]),
        (0.008, [(0.0, 0.5), (-0.09, 0.54), (-0.17, 0.5)]),
        (0.008, [(0.0, 0.5), (0.08, 0.55), (0.17, 0.51)]),
        (0.021, [(0.3, -0.2), (0.21, -0.12), (0.23, -0.02), (0.13, 0.07), (0.15, 0.17), (0.07, 0.27)]),
        (0.012, [(0.22, -0.05), (0.12, -0.13), (0.09, -0.24)]),
        (0.012, [(0.14, 0.1), (0.05, 0.08), (-0.03, 0.13)]),
        (0.015, [(-0.15, 0.42), (-0.1, 0.52), (-0.13, 0.62), (-0.08, 0.7)]),
        (0.012, [(-0.33, -0.12), (-0.24, -0.16), (-0.2, -0.26)]),
    )):
        parts.append(crack(tree, way, wide, seed + 60 + i))
    # The long holes of the nose.
    for s in (-1, 1):
        q, g = blob((s * 0.078, 0.115, 0.87), (0.036, 0.07, 0.125), 12, 8)
        parts.append(worn(q, g, seed + 8 + s, 0.012, 2, 0, 60, "#0d0a09", matter="plain", hew=0.001, pale="#0d0a09"))
    # What lies in the sockets stays black, whichever way the light falls.
    for s in (-1, 1):
        q, g = blob((s * 0.275, 0.135, 0.27), (0.105, 0.075, 0.145), 14, 8)
        parts.append(worn(q, g, seed + 5 + s, 0.012, 2, 0, 90, "#0d0a09", matter="plain", hew=0.001, pale="#0d0a09"))
    for s in (-1, 1):
        t = np.linspace(0, 1, 44)
        # Out to the side, then up and forward.
        x = s * (0.46 + 0.92 * np.sin(t * 1.75))
        y = 0.26 - 0.16 * np.sin(t * math.pi) + 0.9 * t**2.1
        z = -0.16 + 0.34 * t**2
        size = 0.155 * (1 - t) ** 0.72 + 0.022
        q, g = melted([blob((x[i], y[i], z[i]), (size[i],) * 3, 14, 8) for i in range(44)])
        horn = worn(q, g, seed + 10 + s, 0.017, 3, 0, 460, "#4f443b", matter="plain", hew=0.006, pale="#a08c6c")
        # Rings of growth, and paler towards the point.
        far = np.clip((np.abs(horn.p[:, 0]) - 0.46) / 0.95, 0, 1)
        horn.color = horn.color * (1 + 0.25 * np.sin(far * 70))[:, None] * (0.8 + 0.7 * far[:, None])
        if s > 0:
            # Its tip broke off long ago, against somebody's shield.
            cut = np.array([0.55, 0.8, 0.25]) / np.linalg.norm([0.55, 0.8, 0.25])
            over = np.maximum(0, horn.p @ cut - 1.17 - noise(horn.p * 26, seed + 12) * 0.03)
            horn.p = horn.p - over[:, None] * cut
            horn.color = np.where(over[:, None] > 0, linear("#cdb893"), horn.color)
        parts.append(horn)
    # Its upper teeth, all round the jaw and splayed, or nobody would see them from above; two are gone.
    for i, a in enumerate(np.linspace(-1, 1, 13)):
        if i in (3, 8):
            continue
        s, far = np.sign(a), abs(a)
        # Round the front, then back along the sides.
        x = math.sin(min(1, far * 1.8) * math.pi / 2) * (0.19 + 0.05 * max(0, far - 0.55))
        z = 1.12 - 0.62 * max(0, far - 0.4) - 0.06 * min(1, far * 1.8) ** 2
        long = 0.21 if i in (4, 7) or 0.25 < far < 0.4 else 0.125 + 0.02 * math.sin(i * 2.3)
        q, g = blob((0, long * 0.3, 0), (0.037, long * 0.75, 0.037), 10, 10)
        q = [(u * (1.25 - 0.75 * np.clip(v / long, 0, 1)), v, w * (1.25 - 0.75 * np.clip(v / long, 0, 1))) for u, v, w in q]
        side = s * (0.25 + 0.75 * min(1, far * 1.3))
        tooth = worn(q, g, seed + 30 + i, 0.01, 2, 0, 70, "#c9b88f", matter="plain", hew=0.002, pale="#e8dab4")
        # From pointing up to pointing out of the jaw and down.
        tooth.put(rot=(math.pi / 2 + 0.55, 0, 0)).put(rot=(0, side * math.pi / 2, 0))
        parts.append(tooth.put((s * x, -0.015, z - 0.03)))
    return parts


def cart_wheel(seed, half=0.62, gone=()):
    """A wheel that a cart will not miss any more, facing +z."""
    r = np.random.default_rng(seed)
    out = [lathe([(0.075, 0), (0.1, 0.02), (0.11, 0.09), (0.1, 0.16), (0.07, 0.18)], 14, seed, FRAME[0], tris=260, matter="wood").put((0, -0.09, 0)).put(rot=(math.pi / 2, 0, 0))]
    n = 6
    for i in range(n):
        if i in gone:
            continue
        q = np.linspace(i, i + 0.985, 7) / n * 2 * math.pi
        shape = [(math.cos(a) * half, math.sin(a) * half) for a in q] + [(math.cos(a) * (half - 0.1), math.sin(a) * (half - 0.1)) for a in q[::-1]]
        out.append(worn(*prism(shape, 0.075), seed + 1 + i, 0.01, 3, 0.003, 260, r.choice(FRAME)))
    for i in range(12):
        if i // 2 in gone and i % 2:
            continue
        a = (i + 0.5) / 12 * 2 * math.pi
        long = half - 0.14 if i // 2 not in gone else half * 0.5
        s_ = board(0.05, long, 0.045, r.choice(BOARDS), seed + 20 + i, tris=130, broken=0.0 if i // 2 not in gone else 0.2)
        out.append(s_.put((0, 0.07 + long / 2, 0)).put(rot=(0, 0, a - math.pi / 2)))
    return out


def fire_bowl(seed=4500, half=0.52):
    """A great iron bowl on a drum of a pillar that was not theirs; its foot at the origin."""
    out = [lathe([(0.36, 0), (0.37, 0.05), (0.33, 0.1), (0.33, 0.56), (0.38, 0.62), (0.38, 0.72)], 18, seed, STONES[1], voxel=0.014, tris=700, matter="stone")]
    out.append(lathe([(0.1, 0), (0.28, 0.03), (0.44, 0.13), (half, 0.29), (half + 0.05, 0.3), (half + 0.05, 0.345), (half - 0.02, 0.345), (0.4, 0.17), (0.1, 0.1)], 22, seed + 1, IRON, voxel=0.013, tris=900).put((0, 0.71, 0)))
    for i in range(7):
        a = i * 2.4
        q = board(0.1, 0.5, 0.09, "#33261f", seed + 5 + i, tris=200, broken=0.12, rub=3)
        out.append(q.put(rot=(1.3, 0, 0)).put((0, 0.885 + 0.012 * i, 0.06)).put(rot=(0, a, 0)))
    return out


def coarse(pieces, share):
    """The same things with a `share` of their triangles: for what is one of many, and never near."""
    out = []
    for q in pieces:
        if len(q.tri) * share > 12:
            low, few = through(q.p, q.tri, "DECIMATE", ratio=share)
            tree = KDTree(len(q.p))
            for i, v in enumerate(q.p):
                tree.insert(v, i)
            tree.balance()
            near = [tree.find(v)[1] for v in low]
            kept = Piece(q.matter, low, few, q.color[near], q.n[near], q.rest[near], None if q.uv is None else q.uv[near])
            if q.ends is not None:
                kept.ends = [[int(np.argmin(np.linalg.norm(low - q.p[list(end)].mean(0), axis=1)))] for end in q.ends]
            q = kept
        out.append(q)
    return out


def den_totem(seed=4000):
    """What goblins are proud of: a beast's skull on trunks lashed together, over a heap of other people's broken things.

    The rock beside it holds nothing. Its origin is on the floor; the room lies towards +z.
    """
    r = np.random.default_rng(seed)
    out = []
    back = -0.55
    # Two trunks, two across, two that brace them.
    for s in (-1, 1):
        out.append(log((s * 1.62, 0, back), (s * 1.36, 4.1, back), 0.135, seed + 1 + s, point=0.45))
        out.append(log((s * 1.05, 0, back - 0.75), (s * 1.38, 2.5, back - 0.13), 0.085, seed + 5 + s, "#6a4d39"))
    out.append(log((-2.05, 3.22, back + 0.2), (2.0, 3.32, back + 0.2), 0.1, seed + 10, "#6a4d39", point=0.3))
    out.append(log((1.95, 1.7, back + 0.2), (-1.95, 1.6, back + 0.2), 0.09, seed + 11, point=0.3))
    for s in (-1, 1):
        for y in (3.27, 1.65):
            out.append(lashing((s * 1.42 if y > 2 else s * 1.51, y, back + 0.12), (0.5 * s, 1, 0), 0.19, seed + 20 + s * int(y)))
    # The skull hangs from the upper one by its horns, its face to the room.
    out += group(beast_skull(), (0, 2.98, back + 0.5), (0.86, 0, 0.05), 1.3)
    for s in (-1, 1):
        out.append(lashing((s * 0.66, 3.27, back + 0.3), (1, 0.03, 0), 0.2, seed + 30 + s, 3))
    # Shields of those who came for it, nailed to the trunks.
    out += group(coarse(shield_(seed + 40), 0.45), (-1.52, 2.32, back + 0.135), (0, 0, 0.5), 1.0)
    out += group(coarse(shield_(seed + 41), 0.45), (1.5, 2.36, back + 0.135), (0, 0, -0.3), 0.92)
    # The heap that all of it stands in.
    out += group(fire_bowl(), (0, 0, 0.62))
    heap = group(crate(0.74, seed + 50), (-1.12, 0.03, 0.14), (0.05, 0.42, 0.04))
    heap += group(crate(0.5, seed + 51, lying=True), (-1.2, 0.74, 0.08), (0.1, -0.5, -0.12))
    heap += group(group(barrel(seed + 53), rot=(0, 0, math.pi / 2 - 0.06)), (1.72, 0.3, 0.3), (0, 0.45, 0))
    heap += group(barrel(seed + 54, 0.7), (1.75, 0, -0.35), (0, 0, -0.03))
    heap += group(cart_wheel(seed + 55, 0.66, gone=(1,)), (-1.72, 0.62, 0.66), (-0.36, -0.2, 0.3))
    heap += group(shield_(seed + 42), (0.98, 0.29, 0.8), (-0.5, 0.2, 0.9), 0.95)
    # It has lain by a fire for years.
    for q in heap:
        q.color = q.color * [0.62, 0.55, 0.5]
    # Its nails are too small to be seen.
    out += coarse([q for q in heap if q.matter != "iron" or np.ptp(q.p, 0).max() > 0.05], 0.4)
    # Stakes, to be on the safe side.
    for i, (x, z, lean) in enumerate(((-2.15, 0.85, -0.3), (-1.62, 0.88, -0.16), (2.2, 0.7, 0.34), (1.95, 0.86, 0.2))):
        out.append(log((x, 0, z - 0.25), (x + lean, 1.25 + r.uniform(-0.15, 0.2), z + 0.3), 0.062, seed + 70 + i, point=0.3, tris=110))
    # Stones and boards that fill what is left between them.
    for i in range(18):
        x = (i / 17 - 0.5) * 4.3
        size = r.uniform(0.15, 0.27)
        out.append(boulder((size * 1.3, size * 0.8, size), seed + 90 + i, STONES[int(r.integers(len(STONES)))], 80).put((x, size * 0.3, 0.8 + r.uniform(-0.12, 0.14) - 0.05 * abs(x)), (r.uniform(-0.3, 0.3), r.uniform(0, 6), 0)))
    return out


def fallen_bookcase():
    """A bookcase that fell back on a crate and lost most of its books; its foot is towards +z."""
    a = 0.85
    case = bookcase(63, kept=0.3)
    # Tipped back about the foot of its back, and a little askew.
    group(group(case, (0, 0, 0.22)), rot=(-a, 0, 0))
    group(group(case, (0, 0.02, 0.62)), rot=(0, 0.1, 0.03))
    under = crate(0.66, 41, lying=True)
    group(under, (0.1, 0, -0.5), (0, -0.25, 0))
    snapped = [level(board(0.2, 0.8, 0.045, FRAME[0], 1501, tris=420, splits=2, broken=0.12), (-0.72, 0.03, 0.42), "z").put(rot=(0, 0.2, 0))]
    return case + under + snapped


def blob(at, size, around=20, up=12):
    """An egg: points and faces, to be melted into others by `worn`."""
    p, f = [], []
    for j in range(up + 1):
        b = j / up * math.pi
        for i in range(around):
            a = i / around * 2 * math.pi
            p.append((at[0] + math.cos(a) * math.sin(b) * size[0], at[1] - math.cos(b) * size[1], at[2] - math.sin(a) * math.sin(b) * size[2]))
    for j in range(up):
        for i in range(around):
            k = (i + 1) % around
            f.append([j * around + i, j * around + k, (j + 1) * around + k, (j + 1) * around + i])
    return p, f


def melted(parts):
    p, f = [], []
    for q, g in parts:
        f += [[i + len(p) for i in face] for face in g]
        p += q
    return p, f


def skull(seed=1200):
    """Without its jaw, resting on its teeth; it looks along +z, its foot at the origin."""
    p, f = melted([
        blob((0, 0.125, -0.03), (0.104, 0.098, 0.135)),
        blob((0, 0.128, 0.03), (0.09, 0.076, 0.092)),
        blob((0, 0.066, 0.075), (0.056, 0.056, 0.05)),
        blob((0, 0.026, 0.078), (0.045, 0.036, 0.045)),
        blob((-0.066, 0.075, 0.055), (0.026, 0.02, 0.045)),
        blob((0.066, 0.075, 0.055), (0.026, 0.02, 0.045)),
    ])
    out = worn(p, f, seed, 0.006, 4, 0, 1500, "#a89a7e", matter="plain", hew=0.002, pale="#cdbf9f")
    dark = np.zeros(len(out.p))
    # Sockets, the hole of the nose, the temples.
    for (x, y, z), wide, deep, how in [((-0.04, 0.105, 0.115), 0.034, 0.05, 1), ((0.04, 0.103, 0.115), 0.035, 0.05, 1), ((0, 0.066, 0.128), 0.016, 0.03, 1),
                                       ((-0.1, 0.11, 0.045), 0.035, 0.0, 0.25), ((0.1, 0.11, 0.045), 0.035, 0.0, 0.25)]:
        k = np.clip(1.25 - np.linalg.norm((out.p - [x, y, z]) * [1, 1.08, 0.6], axis=1) / wide, 0, 1)
        k = k * k * (3 - 2 * k)
        out.p[:, 2] -= k * deep
        dark = np.maximum(dark, np.clip(k * 1.7, 0, 1) * how)
    # Teeth: dark between them, one or two gone.
    front = (out.p[:, 1] < 0.03) & (out.p[:, 2] > 0.07)
    tooth = np.abs(np.sin(out.p[:, 0] * 175)) ** 6
    dark = np.maximum(dark, front * tooth * 0.75)
    dark = np.maximum(dark, front * (np.abs(out.p[:, 0] - 0.021) < 0.007) * 0.9)
    # A crack over the crown.
    along = out.p[:, 0] - 0.03 - noise(out.p * 26, seed + 9) * 0.012
    dark = np.maximum(dark, (np.abs(along) < 0.0035) * (out.p[:, 1] > 0.17) * 0.6)
    out.color = out.color * (1 - 0.93 * dark[:, None])
    return [out]


def barrel(seed, high=0.9):
    """Staves of unequal width, hoops beaten round them, a sunken lid."""
    r = np.random.default_rng(seed)
    out = []
    belly = lambda t: 0.265 + 0.098 * np.sin(math.pi * np.clip(t, 0, 1)) ** 0.85
    w = r.uniform(0.7, 1.35, 13)
    w = w / w.sum() * 2 * math.pi
    a = np.cumsum(w) - w / 2
    for i in range(13):
        q = board(w[i] * 0.33, high + r.uniform(-0.02, 0.02), 0.042, r.choice(BOARDS), seed * 31 + i, tris=420, splits=1, bow=0.0, taper=0.02, ragged=0.012)
        out_ = r.uniform(-0.007, 0.007)

        def round_(p, i=i, out_=out_):
            t = p[:, 1] / high + 0.5
            ang = a[i] + p[:, 0] / 0.33 * 0.985
            rad = belly(t) + p[:, 2] + out_
            return np.stack([np.sin(ang) * rad, p[:, 1] + high / 2, np.cos(ang) * rad], 1)

        out.append(q.warp(round_))
    for t, wide in ((0.09, 0.056), (0.28, 0.046), (0.72, 0.046), (0.91, 0.056)):
        t += r.uniform(-0.012, 0.012)
        slope, spin = r.uniform(-0.012, 0.012), r.uniform(0, 6)
        ang = np.linspace(0, 2 * math.pi * 1.03, 40) + spin
        rad = float(belly(np.array(t))) + 0.027
        out.append(strap([(math.sin(q) * rad, t * high + slope * math.sin(q), math.cos(q) * rad) for q in ang],
                         [(math.sin(q), 0, math.cos(q)) for q in ang], wide, 0.009, IRON, seed * 7 + int(t * 100), dent=0.004))
        for d in (0.05, 0.16):
            q = ang[-1] - d
            out.append(rivet((math.sin(q) * (rad + 0.012), t * high, math.cos(q) * (rad + 0.012)), (math.sin(q), 0, math.cos(q)), 0.0135, RIVET, int(r.integers(1e9))))
    # The lid, let in below the rim.
    w, x = widths(r, 0.5, 4, 0.005)
    for i in range(4):
        half = 0.262
        l, h = x[i] - w[i] / 2, x[i] + w[i] / 2
        up = [(q, math.sqrt(max(0.0004, half**2 - q * q))) for q in np.linspace(h, l, 6)]
        q, f = prism([(u, -v) for u, v in up[::-1]] + up, 0.03)
        piece = worn(q, f, seed * 17 + i, 0.008, 4, 0.002, 260, r.choice(BOARDS))
        out.append(piece.put(rot=(-math.pi / 2, 0, 0)).put((0, high - 0.06 + r.uniform(-0.004, 0.004), 0)))
    out.append(rivet((0.09, high - 0.042, 0.05), (0, 1, 0), 0.028, "#6d4c33", seed))
    out[-1].matter = "wood"
    out.append(plane((0.36, high * 0.8, 0.36), DARK, (0, high * 0.45, 0)))
    lean = r.uniform(-0.02, 0.02, 2)
    return [p.warp(lambda q: q + np.stack([q[:, 1] * lean[0], q[:, 0] * 0, q[:, 1] * lean[1]], 1)) for p in out]


def post(at, high, wide, seed, color, lean=(0, 0)):
    return board(wide, high, wide * 0.92, color, seed, tris=320, splits=1, bow=0.004, taper=0.05, ragged=0.006).put((at[0], high / 2, at[1]), (lean[0], 0, lean[1]))


def level(piece, at, along="x"):
    """A board laid on its flat, or standing on its edge along x or z."""
    piece.put(rot=(0, 0, math.pi / 2))
    if along == "z":
        piece.put(rot=(0, math.pi / 2, 0))
    return piece.put(at)


def table(seed=1300):
    """Heavy boards on square legs, worn hollow where people sat; its top at 0.718."""
    r = np.random.default_rng(seed)
    out = []
    w, z = widths(r, 0.76, 4, 0.006)
    for i in range(4):
        q = board(w[i], 1.36 + r.uniform(-0.04, 0.04), 0.055, r.choice(BOARDS[:3] + BOARDS[4:5]), seed + i, tris=700, splits=2, bow=0.004, taper=0.03, ragged=0.016)
        out.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((r.uniform(-0.01, 0.01), 0.69 + r.uniform(-0.004, 0.004), z[i])))
    for i, x in enumerate((-0.54, 0.54)):
        for j, d in enumerate((-0.27, 0.27)):
            out.append(post((x, d), 0.665, 0.098, seed + 20 + i * 2 + j, r.choice(FRAME), (-0.05 * np.sign(d), 0.035 * np.sign(x))))
        out.append(level(board(0.085, 0.6, 0.04, r.choice(FRAME), seed + 30 + i, tris=240, splits=1), (x, 0.6, 0), "z"))
        out.append(level(board(0.075, 0.56, 0.045, r.choice(FRAME), seed + 40 + i, tris=240, splits=1), (x * 1.02, 0.17, 0), "z"))
        for q in z:
            out.append(rivet((x + r.normal() * 0.01, 0.722, q + r.normal() * 0.01), (0, 1, 0), 0.013, RIVET, int(r.integers(1e9))))
    out.append(level(board(0.085, 1.16, 0.045, r.choice(FRAME), seed + 50, tris=320, splits=2), (0, 0.18, 0)))
    for d in (-0.28, 0.28):
        out.append(level(board(0.1, 1.06, 0.035, r.choice(FRAME), seed + 52 + int(d * 10), tris=320, splits=1), (0, 0.6, d)))
    return out


def stool(seed=1350):
    r = np.random.default_rng(seed)
    n = 14
    rim = [(math.cos(a) * 0.185 * r.uniform(0.96, 1.03), math.sin(a) * 0.185 * r.uniform(0.96, 1.03)) for a in np.arange(n) * 2 * math.pi / n]
    q, f = prism(rim, 0.055)
    seat = worn(q, f, seed, 0.008, 5, 0.003, 700, BOARDS[1]).put(rot=(-math.pi / 2, 0, 0))
    seat = seat.warp(lambda p: p - np.stack([p[:, 0] * 0, np.clip(1 - np.hypot(p[:, 0], p[:, 2]) / 0.17, 0, 1) * (p[:, 1] > 0) * 0.012, p[:, 0] * 0], 1))
    out = [seat.put((0, 0.42, 0), (0.02, 0, -0.015))]
    for i in range(3):
        a = i / 3 * 2 * math.pi + 0.3
        out.append(post((math.cos(a) * 0.15, math.sin(a) * 0.15), 0.41, 0.05, seed + 5 + i, r.choice(FRAME), (math.sin(a) * -0.17, math.cos(a) * 0.17)))
    return out


def urn(seed, color, band):
    """Thrown by hand, not quite round, glazed once along its shoulder."""
    r = np.random.default_rng(seed)
    p = [(0.115, 0), (0.13, 0.015), (0.125, 0.035), (0.185, 0.12), (0.245, 0.23), (0.262, 0.34), (0.225, 0.45), (0.14, 0.53), (0.112, 0.575), (0.118, 0.61), (0.165, 0.645),
         (0.16, 0.662), (0.125, 0.655), (0.095, 0.6), (0.09, 0.54)]
    body = lathe(p, 22, seed, color, voxel=0.011, rub=3, tris=1500, matter="plain")
    y = body.p[:, 1] + noise(body.p * 6, seed) * 0.006
    rad = np.hypot(body.p[:, 0], body.p[:, 2])
    from shapes import linear
    painted = ((y > 0.36) & (y < 0.425)) | ((y > 0.445) & (y < 0.455))
    keep = np.clip(0.8 + noise(body.p * 14, seed + 1), 0, 1) * painted
    body.color = body.color * (1 - keep[:, None]) + linear(band) * keep[:, None]
    body.color *= np.where((rad < 0.122) & (y > 0.53) & (body.n[:, 1] * 0 + 1 > 0) & (rad < 0.1), 0.12, 1)[:, None]
    # Rings the fingers left.
    body.color *= (1 + 0.07 * np.sin(y * 170))[:, None]
    out = [body]
    for s in (-1, 1):
        h = rope([(s * 0.12, 0.6, 0), (s * 0.2, 0.615, 0), (s * 0.255, 0.55, 0), (s * 0.235, 0.45, 0), (s * 0.215, 0.42, 0)], 0.018, color, seed + s)
        h.matter = "plain"
        out.append(h)
    lean = r.uniform(-0.03, 0.03, 2)
    return [q.warp(lambda v: v + np.stack([v[:, 1] * lean[0] + v[:, 0] * 0.03, v[:, 0] * 0, v[:, 1] * lean[1]], 1)) for q in out]


def niche(seed=1400):
    """An arched hollow in a wall, framed in worked stone; the wall's face is at z = 0."""
    r = np.random.default_rng(seed)
    out = []
    half, foot, spring = 0.3, 0.92, 1.52
    color = lambda: STONES[int(r.integers(len(STONES)))]
    for side in (-1, 1):
        y = foot
        for i in range(2):
            high = (spring - foot) / 2
            x0, x1 = side * half, side * (half + r.uniform(0.17, 0.25))
            shape = [(min(x0, x1), y + 0.004), (max(x0, x1), y + 0.004), (max(x0, x1), y + high - 0.006), (min(x0, x1), y + high - 0.006)]
            out.append(block(shape, 0.24 + r.uniform(-0.02, 0.02), seed + i * 5 + side, color(), tris=420).put((0, 0, 0.09)))
            y += high
    cuts = np.linspace(0, math.pi, 6) + np.concatenate([[0], r.uniform(-0.05, 0.05, 4), [0]])
    for i in range(5):
        a, b = cuts[i] + 0.015, cuts[i + 1] - 0.015
        r1 = half + (0.27 if i == 2 else r.uniform(0.18, 0.23))
        at = lambda ang, rad: (math.cos(ang) * rad, spring + math.sin(ang) * rad)
        out.append(block([at(a, half), at(a, r1), at((a + b) / 2, r1 + 0.015), at(b, r1), at(b, half), at((a + b) / 2, half)],
                         0.25 + (0.05 if i == 2 else 0), seed + 40 + i, color(), tris=420).put((0, 0, 0.095)))
    out.append(block([(-0.47, foot - 0.13), (0.46, foot - 0.13), (0.48, foot), (-0.48, foot - 0.006)], 0.36, seed + 60, color(), tris=600).put((0, 0, 0.13)))
    # The hollow: darker the deeper, like a painted backdrop.
    top = [(math.cos(a) * (half + 0.02), spring + math.sin(a) * (half + 0.02)) for a in np.linspace(0, math.pi, 12)]
    q, f = prism([(-half - 0.02, foot - 0.02), (half + 0.02, foot - 0.02)] + top, 0.02)
    back = worn(q, f, seed + 70, 0.02, 1, 0, 200, "#3a322d", matter="stone", hew=0.002, pale="#3a322d")
    out.append(back.put((0, 0, 0.008)))
    back.color = back.color * np.clip(1.15 - (back.p[:, 1:2] - foot) * 0.9, 0.25, 1)
    return out


def burst_barrel(seed=1500):
    """Its hoops rusted through: the staves lie outwards round the bottom."""
    r = np.random.default_rng(seed)
    out = []
    w, x = widths(r, 0.5, 4, 0.006)
    for i in range(4):
        half = 0.25
        up = [(q, math.sqrt(max(0.0004, half**2 - q * q))) for q in np.linspace(x[i] + w[i] / 2, x[i] - w[i] / 2, 6)]
        q, f = prism([(u, -v) for u, v in up[::-1]] + up, 0.03)
        out.append(worn(q, f, seed + i, 0.008, 4, 0.002, 240, r.choice(FRAME)).put(rot=(-math.pi / 2, 0, 0)).put((0, 0.03, 0)))
    for i in range(12):
        long = 0.88 * (1 if r.random() < 0.7 else r.uniform(0.45, 0.8))
        stands = i in (2, 3, 8)
        q = board(r.uniform(0.1, 0.17), long, 0.026, r.choice(BOARDS), seed + 20 + i, tris=300, splits=2, broken=0.12 if long < 0.8 else 0, bow=0.0, taper=0.03)
        # Still bent the way the cooper bent it.
        q = q.warp(lambda p, l=long: p + np.stack([p[:, 0] * 0, p[:, 0] * 0, -0.1 * (p[:, 1] / l * 2) ** 2 + 0.05], 1))
        tip = r.uniform(0.12, 0.4) if stands else r.uniform(1.36, 1.5)
        a = i / 12 * 2 * math.pi + r.uniform(-0.16, 0.16)
        q.put((0, long / 2, 0)).put((0, 0, 0.0), (tip, r.uniform(-0.2, 0.2), r.normal() * 0.05)).put((0, 0.035, 0.2)).put(rot=(0, a, 0))
        q.p[:, 1] = np.maximum(q.p[:, 1], 0.004)
        out.append(q)
    for k, (cx, cz, y, tilt) in enumerate([(0.1, 0.08, 0.17, 0.24), (-0.34, 0.42, 0.05, 0.05)]):
        ang = np.linspace(0, 2 * math.pi * (0.94 if k else 1.03), 36) + k
        out.append(strap([(math.sin(q) * 0.33 + cx, y + tilt * math.sin(q + 0.6) * 0.4 + 0.015, math.cos(q) * 0.31 + cz) for q in ang],
                         [(math.sin(q), 0, math.cos(q)) for q in ang], 0.046, 0.008, IRON, seed + 60 + k, dent=0.006))
        out[-1].ends = None  # Sprung open.
    return out


def sarcophagus(seed, broken):
    """A chest of stone on a step, its lid pushed aside or in two."""
    r = np.random.default_rng(seed)
    color = lambda: STONES[int(r.integers(len(STONES)))]
    k = [0]

    def slab(w, h, d, at, rot=(0, 0, 0), tris=520):
        k[0] += 1
        shape = [(-w / 2, 0), (w / 2, 0), (w / 2 - r.uniform(0, 0.012), h), (-w / 2 + r.uniform(0, 0.012), h)]
        return out.append(block(shape, d, seed * 3 + k[0], color(), tris=tris).put(rot=rot).put(at))

    out = []
    slab(0.8, 0.13, 1.0, (-0.42, 0, 0), (0, 0.01, 0))
    slab(0.84, 0.125, 0.98, (0.41, 0, 0.01), (0, -0.015, 0))
    for z in (-0.36, 0.36):
        slab(1.36, 0.56, 0.11, (0, 0.125, z), tris=800)
        slab(1.44, 0.09, 0.17, (0, 0.12, z), tris=600)
    for x in (-0.62, 0.62):
        slab(0.74, 0.55, 0.12, (x, 0.125, 0), (0, math.pi / 2, 0))
    # Panels cut into its front, with an arch each; a sword in the middle one.
    for i in (-1, 0, 1):
        for s_ in (-1, 1):
            slab(0.045, 0.36, 0.05, (i * 0.42 + s_ * 0.155, 0.22, 0.425), tris=160)
        slab(0.36, 0.05, 0.055, (i * 0.42, 0.575, 0.425), tris=200)
    slab(0.035, 0.24, 0.035, (0, 0.25, 0.42), tris=120)
    slab(0.13, 0.03, 0.035, (0, 0.44, 0.42), tris=120)
    out.append(plane((1.16, 0.02, 0.62), DARK, (0, 0.46, 0)))

    def lid(l, h, cross):
        """From x = l to x = h, its underside at y = 0."""
        w = h - l
        n = 6
        side = lambda x: 0.45 + 0.012 * math.sin(x * 9)
        roof = [(-0.46, 0), (0.46, 0), (0.45, 0.075), (0.3, 0.115), (0.06, 0.15), (-0.06, 0.148), (-0.3, 0.118), (-0.452, 0.07)]
        k[0] += 1
        body = block(roof, w, seed * 3 + k[0], color(), tris=1100).put(rot=(0, math.pi / 2, 0)).put(((l + h) / 2, 0, 0))
        parts = [body]
        return parts

    if broken:
        def jag(p, side):
            edge = noise(np.stack([p[:, 2] * 6, p[:, 1] * 8, p[:, 2] * 0], 1), seed) * 0.07
            near = np.clip(1 - np.abs(p[:, 0] - side) / 0.25, 0, 1)
            return p + np.stack([edge * near, p[:, 0] * 0, p[:, 0] * 0], 1)
        a = [q.warp(lambda p: jag(p, 0.0)) for q in lid(0.0, 0.76, False)]
        b = [q.warp(lambda p: jag(p, 0.0)) for q in lid(-0.74, 0.0, False)]
        out += group(a, (0.03, 0.69, -0.02), (0.0, 0.06, 0.02))
        out += group(group(b, (0.37, 0, 0)), (-0.42, 0.42, 0.62), (0.98, 0.16, 0.06))
    else:
        out += group(lid(-0.76, 0.76, True), (0.06, 0.695, -0.12), (-0.02, 0.24, 0.0))
    return out


SWORD = "#b3a69c"


def sword(seed, long=0.86, wide=0.07):
    """Point down at the origin, notched and rusted; its hilt is up."""
    r = np.random.default_rng(seed)
    n = 14
    y = np.linspace(0.1, long, n)
    notch = lambda: np.where(r.random(n) < 0.22, r.uniform(0.006, 0.016, n), 0)
    a, b = wide / 2 - notch(), wide / 2 - notch()
    p, f = prism([(0, 0)] + [(float(q), float(v)) for q, v in zip(a, y)] + [(-float(q), float(v)) for q, v in zip(b[::-1], y[::-1])], 0.02)
    blade = worn(p, f, seed, 0.0055, 2, 0, 420, SWORD, matter="iron", hew=0.0015, pale="#a39a92")
    # Rust, in blotches.
    k = np.clip(noise(blade.p * [18, 7, 18], seed) * 1.6, 0, 0.85)[:, None]
    from shapes import linear
    blade.color = blade.color * (1 - k) + linear("#7a4a34") * k
    hilt = [blade,
            strap([(-0.125, long - 0.012, 0), (-0.05, long + 0.004, 0), (0.05, long, 0), (0.12, long - 0.02, 0)], [(0, 1, 0)] * 4, 0.036, 0.026, IRON, seed + 1),
            rope([(0, long + 0.02, 0), (0.002, long + 0.09, 0), (0, long + 0.18, 0)], 0.018, "#5a4030", seed + 2),
            rivet((0, long + 0.185, 0), (0, 1, 0), 0.03, RIVET, seed + 3)]
    hilt[1].ends = None
    return hilt


def shield_(seed):
    """Boards in an iron rim, its boss towards +z, its middle at the origin."""
    r = np.random.default_rng(seed + 49)
    parts = []
    w, x = widths(r, 0.62, 5, 0.005)
    for i in range(5):
        half = 0.31
        up = [(q, math.sqrt(max(0.0004, half**2 - q * q))) for q in np.linspace(x[i] + w[i] / 2, x[i] - w[i] / 2, 6)]
        q, f = prism([(u, -v) for u, v in up[::-1]] + up, 0.026)
        parts.append(worn(q, f, seed + 50 + i, 0.008, 4, 0.003, 260, r.choice(BOARDS)))
    ang = np.linspace(0, 2 * math.pi * 1.02, 34)
    parts.append(strap([(math.sin(q) * 0.318, math.cos(q) * 0.318, 0) for q in ang], [(math.sin(q), math.cos(q), 0) for q in ang], 0.05, 0.009, IRON, seed + 60, dent=0.006))
    parts.append(lathe([(0.1, 0), (0.095, 0.015), (0.07, 0.03), (0.055, 0.055), (0.0, 0.07)], 16, seed + 61, IRON, tris=300).put(rot=(math.pi / 2, 0, 0)).put((0, 0, 0.012)))
    for q in np.arange(8) * math.pi / 4:
        parts.append(rivet((math.sin(q) * 0.285, math.cos(q) * 0.285, 0.016), (0, 0, 1), 0.012, RIVET, int(r.integers(1e9))))
    parts = [q.warp(lambda p: p + np.stack([p[:, 0] * 0, p[:, 0] * 0, 0.05 * (1 - (p[:, 0] ** 2 + p[:, 1] ** 2) / 0.1)], 1)) for q in parts]
    return parts


def peg(at, long, seed, up=0.12):
    """A wooden peg out of a board or a wall, towards +z and a little up."""
    return lathe([(0.017, 0), (0.016, long * 0.8), (0.02, long * 0.9), (0.013, long)], 9, seed, "#6d4c33", tris=90, matter="wood").put(at, (math.pi / 2 - up, 0, 0))


def trophy(seed=1690):
    """Two swords crossed behind a shield, on a wall at z = 0."""
    # A board nailed to the wall carries them all, and a peg through the crossing holds the shield.
    out = [board(0.2, 0.5, 0.04, FRAME[0], seed + 30, tris=240, splits=1).put((0, 0, 0.018), (0, 0, 0.3)), peg((0, 0.02, 0.03), 0.11, seed + 31)]
    for s_ in (-1, 1):
        out += group(group(sword(seed + s_ * 5, 0.95), (0, -0.55, 0)), (0, 0, 0.052 + s_ * 0.01), (0, 0, s_ * 0.8))
    return out + group(shield_(seed + 10), (0.01, 0, 0.09), (0, 0, 0.35), 0.92)


def cage(open_, seed=2700):
    """A cage that hung from a chain and came down with it: bars bent by hand, a door on two hinges, a hasp."""
    r = np.random.default_rng(seed)
    wide, bars, first, last = 0.5, 12, 3, 6
    ang = lambda i: i / bars * 2 * math.pi - math.radians(47)
    at = lambda a, y, rad=wide: np.array([math.cos(a) * rad, y, math.sin(a) * rad])
    flat = lambda a: (math.cos(a), 0, math.sin(a))
    # Plain iron needs few sides: there are some fifty of these.
    rod = lambda points, thick, salt, color="#d6cccb", steps=12: rope(points, thick, color, seed + salt, twist=0.0, matter="iron", steps=steps, around=5)

    def hoop(a, b, y, high, salt, rad=wide + 0.02):
        t = np.linspace(a, b, max(6, int(abs(b - a) * 6)))
        return strap([at(q, y + math.sin(q * 2 + salt) * 0.006, rad) for q in t], [flat(q) for q in t], high, 0.012, BARE, seed + salt, dent=0.005)

    out = []
    # A floor of boards cut round, on the lowest hoop.
    w, x = widths(r, wide * 2 - 0.02, 6, 0.008)
    for i in range(6):
        half = wide - 0.01
        up = [(q, math.sqrt(max(0.0004, half**2 - q * q))) for q in np.linspace(x[i] + w[i] / 2, x[i] - w[i] / 2, 6)]
        q, f = prism([(u, -v) for u, v in up[::-1]] + up, 0.04)
        out.append(worn(q, f, seed + i, 0.011, 4, 0.002, 200, r.choice(BOARDS)).put(rot=(-math.pi / 2, 0, 0)).put((0, 0.05, 0)))
    a, b = ang(first), ang(last)
    out += [hoop(0, 2 * math.pi * 1.01, 0.05, 0.085, 10), hoop(0, 2 * math.pi * 1.01, 1.36, 0.05, 11), hoop(b, a + 2 * math.pi, 0.74, 0.045, 12)]
    # Each bar runs from the floor over the shoulder to the crown. Over the door they start at the hoop.
    for i in range(bars):
        t = ang(i) + r.normal() * 0.012
        door = first < i < last
        bow = r.uniform(-0.012, 0.02)
        points = [at(t, 0.04), at(t + bow, 0.7, wide + bow * 0.4), at(t, 1.36), at(t, 1.62, 0.36), at(t, 1.78, 0.14), at(t, 1.8, 0.05)]
        out.append(rod([points[2] - [0, 0.03, 0]] + points[3:] if door else points, 0.019, 20 + i, "#c98d6e" if i % 5 == 1 else "#d6cccb"))
        for y in (0.05, 1.36) + (() if door or i in (first, last) else (0.74,)):
            if not (door and y < 1):
                out.append(rivet(at(t, y, wide + 0.034), flat(t), 0.015, RIVET, int(r.integers(1e9))))
    # The crown, a ring in it, and the chain: over the shoulder, down the back, its end on the floor.
    out.append(lathe([(0.02, 0), (0.085, 0.01), (0.08, 0.04), (0.03, 0.06), (0.025, 0.075)], 12, seed + 40, BARE, tris=200).put((0, 1.775, 0)))
    out.append(rod([(math.sin(q) * 0.062, 1.9 - math.cos(q) * 0.062, 0) for q in np.linspace(0, 2 * math.pi, 13)], 0.014, 41))
    back = math.radians(-128)
    path = np.array([(0, 1.965, 0), at(back, 1.9, 0.12), at(back, 1.72, 0.36), at(back, 1.42, 0.56), at(back, 0.9, 0.57), at(back, 0.4, 0.58), at(back, 0.09, 0.62), at(back + 0.15, 0.028, 0.76), at(back + 0.42, 0.028, 0.86), at(back + 0.62, 0.028, 0.8)])
    gone = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    n = int(gone[-1] / 0.088)
    mid = np.stack([np.interp(np.linspace(0, gone[-1], n + 1), gone, path[:, k]) for k in range(3)], 1)
    for i in range(n):
        p, q = mid[i], mid[i + 1]
        d = (q - p) / np.linalg.norm(q - p)
        u = np.cross(d, flat(back) if abs(d[1]) > 0.5 else (0, 1, 0))
        u /= np.linalg.norm(u)
        side = u if i % 2 else np.cross(d, u) * 0.8 + u * 0.6
        out.append(rod([(p + q) / 2 + d * math.cos(t) * 0.06 + side * math.sin(t) * 0.031 for t in np.linspace(0, 2 * math.pi, 9)], 0.0105, 50 + i, "#8a7a72", 9))
    # The door: a frame of its own, hung on the first post, closed or left as somebody burst out of it.
    gap = 0.075
    leaf = [hoop(a + gap, b - gap, y, 0.045, 80 + int(y * 10), wide + 0.004) for y in (0.17, 0.74, 1.24)]
    for i, t in enumerate(np.linspace(a + gap + 0.01, b - gap - 0.01, 4)):
        # The one that was kicked.
        bent = 0.07 if open_ and i == 2 else 0.0
        leaf.append(rod([at(t, 0.15), at(t, 0.48, wide + bent * 0.6), at(t, 0.74), at(t, 1.0, wide - 0.004), at(t, 1.26)], 0.016, 90 + i))
        for y in (0.17, 0.74, 1.24):
            leaf.append(rivet(at(t, y, wide + 0.018), flat(t), 0.012, RIVET, int(r.integers(1e9))))
    post_ = at(a, 0)
    for y in (0.17, 1.24):
        leaf.append(rod([post_ + (math.cos(t) * 0.027, y, math.sin(t) * 0.027) for t in np.linspace(0, 2 * math.pi, 9)], 0.011, 100 + int(y * 10)))
        leaf.append(strap([at(a, y, wide + 0.03), at(a + gap, y, wide + 0.02), at(a + gap + 0.2, y, wide + 0.018)], [flat(a), flat(a + gap), flat(a + 0.3)], 0.036, 0.011, BARE, seed + 110 + int(y * 10)))
    hasp = strap([at(b - gap - 0.12, 0.72, wide + 0.02), at(b - gap, 0.72, wide + 0.026), at(b + 0.02, 0.72, wide + 0.04)], [flat(b - 0.2), flat(b - gap), flat(b)], 0.05, 0.012, "#8a642c", seed + 120)
    leaf.append(hasp)
    if open_:
        hasp.ends = None  # Torn off its staple.
        leaf = [q.put(-post_).put(post_, (0, -1.15, 0)) for q in leaf]
    else:
        # A lock through the staple.
        out.append(rod([at(b, 0.72, wide + 0.02 + 0.045 * math.sin(t)) + [0, math.cos(t) * 0.03, 0] for t in np.linspace(0, math.pi, 7)], 0.009, 121))
        lock, f = prism([(-0.045, -0.06), (0.045, -0.055), (0.05, 0.02), (0.0, 0.045), (-0.05, 0.022)], 0.034)
        out.append(worn(lock, f, seed + 122, 0.006, 3, 0, 160, "#8a642c", matter="iron", hew=0.002, pale="#c8a86a").put(at(b, 0.655, wide + 0.06), (0, math.pi / 2 - b, 0.05)))
    # It came down on one side.
    return group(out + leaf, rot=(0.0, 0, 0.012))


def weapon_rack(seed, shield):
    """Two uprights and two rails, and what nobody wanted to take."""
    r = np.random.default_rng(seed)
    out = []
    for i, x in enumerate((-0.62, 0.62)):
        out.append(post((x, -0.3), 1.36 + r.uniform(-0.04, 0.04), 0.095, seed + i, r.choice(FRAME), (0, 0.01 * (i * 2 - 1))))
        out.append(level(board(0.12, 0.62, 0.075, r.choice(FRAME), seed + 5 + i, tris=320, splits=2), (x, 0.045, -0.1), "z"))
        out.append(board(0.06, 0.4, 0.045, r.choice(FRAME), seed + 8 + i, tris=200, splits=1).put((x, 0.2, -0.14), (-0.75, 0, 0)))
    for i, y in enumerate((0.42, 1.1)):
        rail = board(0.1, 1.46, 0.07, r.choice(BOARDS), seed + 12 + i, tris=520, splits=2, bow=0.012)
        out.append(level(rail, (0, y, -0.225)).warp(lambda p: p - np.stack([p[:, 0] * 0, 0.02 * (1 - (p[:, 0] / 0.7) ** 2), p[:, 0] * 0], 1)))
        for x in (-0.62, 0.62):
            out.append(rivet((x + r.normal() * 0.01, y + 0.01, -0.186), (0, 0, 1), 0.016, RIVET, int(r.integers(1e9))))
    # Pegs in pairs: a sword hangs between two of them by its guard. One pair is empty.
    for i, x in enumerate((-0.44, -0.18, 0.08)):
        for s_ in (-1, 1):
            out.append(peg((x + s_ * 0.062, 1.085, -0.21), 0.13, seed + 20 + i * 2 + s_))
        if i < 2:
            long = 0.84 - i * 0.07
            out += group(group(sword(seed + 30 + i, long), (0, -long, 0)), (x, 1.132, -0.12), (0.02, 0.06 - i * 0.1, 0.02 - i * 0.05))
    # A spear, its shaft not straight.
    shaft = rope([(0.24, 0.02, 0.06), (0.29, 0.6, -0.05), (0.32, 1.15, -0.16), (0.37, 1.72, -0.25)], 0.021, "#8d6a48", seed + 40)
    shaft.matter = "wood"
    out.append(shaft)
    q, f = prism([(0, 0), (0.05, 0.075), (0.028, 0.16), (0, 0.28), (-0.03, 0.15), (-0.048, 0.07)], 0.022)
    out.append(worn(q, f, seed + 41, 0.006, 2, 0, 260, SWORD, matter="iron", hew=0.0015, pale="#a39a92").put((0.372, 1.7, -0.25), (-0.16, 0.3, -0.07)))
    if shield:
        out += group(shield_(seed), (0.4, 0.31, 0.18), (-0.38, -0.12, 0.3))
    else:
        out += group(group(sword(seed + 45, 0.78), rot=(-math.pi / 2, 0, 0)), (-0.1, 0.028, 0.5), (0, 1.15, 0))
    return out


def well(seed=1700):
    """A ring of stones round black water, a windlass and a bucket."""
    r = np.random.default_rng(seed)
    out = []
    y = 0.0
    for row in range(3):
        high = (0.22, 0.2, 0.17)[row]
        w = r.uniform(0.75, 1.3, 11 - row)
        w = w / w.sum() * 2 * math.pi
        a = np.cumsum(w) + row
        for i in range(len(w)):
            if row == 2 and i in (3, 4):
                continue
            wide = w[i] * 0.62 - 0.012
            shape = [(-wide / 2, 0.004), (wide / 2, 0.004), (wide / 2, high - 0.006), (-wide / 2, high - 0.004)]
            out.append(block(shape, 0.22 + r.uniform(-0.02, 0.03), seed + row * 20 + i, STONES[int(r.integers(len(STONES)))], tris=360)
                       .put((0, y, 0.585 + r.uniform(-0.012, 0.012))).put(rot=(0, a[i] - w[i] / 2, 0)))
        y += high
    out.append(plane((0.9, 0.02, 0.9), "#0d1216", (0, 0.24, 0)))
    for s_ in (-1, 1):
        out.append(post((s_ * 0.74, 0), 1.66, 0.11, seed + 80 + s_, FRAME[0], (0, s_ * -0.03)))
        out.append(board(0.07, 0.56, 0.05, FRAME[1], seed + 85 + s_, tris=240, splits=1).put((s_ * 0.74, 0.28, 0.17), (-0.55, 0, 0)))
    beam = lathe([(0.058, 0), (0.062, 0.3), (0.056, 0.8), (0.06, 1.3), (0.055, 1.62)], 12, seed + 90, FRAME[1], tris=600, matter="wood")
    out.append(beam.put((0, -0.81, 0)).put((0, 1.5, 0), (0, 0, math.pi / 2 + 0.015)))
    # The rope: many turns round the beam, then down to the bucket.
    turns = [(-0.14 + t * 0.028, 1.5 + math.cos(t * 2 * math.pi) * 0.076, math.sin(t * 2 * math.pi) * 0.076) for t in np.arange(0, 9, 1 / 8)]
    for i in range(0, len(turns) - 1, 24):
        out.append(rope(turns[i:i + 25], 0.0145, ROPE, seed + 95 + i))
    out.append(rope([(0.11, 1.5, 0.076), (0.112, 1.3, 0.08), (0.1, 1.1, 0.075), (0.1, 0.94, 0.075)], 0.0145, ROPE, seed + 99))
    bucket = []
    for i in range(9):
        a = i / 9 * 2 * math.pi
        bucket.append(board(0.098, 0.27 + r.uniform(-0.008, 0.008), 0.022, r.choice(BOARDS), seed + 110 + i, tris=150, splits=1, bow=0, taper=0.02)
                      .put((0, 0.135, 0.128), (0, 0, 0)).warp(lambda p: p * np.stack([0.86 + p[:, 1] * 0.55] * 1 + [p[:, 1] * 0 + 1] + [0.86 + p[:, 1] * 0.55], 1)).put(rot=(0, a, 0)))
    for t in (0.06, 0.21):
        rad = 0.142 * (0.86 + t * 0.55) + 0.002
        ang = np.linspace(0, 2 * math.pi * 1.03, 24)
        bucket.append(strap([(math.sin(q) * rad, t, math.cos(q) * rad) for q in ang], [(math.sin(q), 0, math.cos(q)) for q in ang], 0.026, 0.006, IRON, seed + 130 + int(t * 100)))
    bucket.append(plane((0.17, 0.02, 0.17), DARK, (0, 0.06, 0)))
    bucket.append(rope([(-0.145, 0.25, 0), (-0.12, 0.36, 0), (0, 0.44, 0), (0.12, 0.36, 0), (0.145, 0.25, 0)], 0.009, IRON, seed + 140))
    bucket[-1].matter = "iron"
    out += group(bucket, (0.1, 0.52, 0.075), (0.09, 0.4, 0.05))
    return out


def pallet(seed=1900):
    """Boards on two battens, and straw slept flat."""
    r = np.random.default_rng(seed)
    out = []
    w, z = widths(r, 0.86, 5, 0.018)
    for i in range(5):
        q = board(w[i], 1.44 + r.uniform(-0.06, 0.05), 0.04, r.choice(FRAME + BOARDS), seed + i, tris=420, splits=2, ragged=0.02)
        out.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((r.uniform(-0.03, 0.03), 0.095, z[i]), (0, r.normal() * 0.012, 0)))
    for x in (-0.52, 0.5):
        out.append(level(board(0.1, 0.86, 0.07, r.choice(FRAME), seed + 10 + int(x * 10), tris=240, splits=1), (x, 0.036, 0), "z"))
    p, f = melted([blob((x, 0.13, z_), (a, h, b)) for x, z_, a, h, b in (
        (-0.4, 0.02, 0.3, 0.085, 0.33), (0.0, -0.03, 0.34, 0.07, 0.34), (0.36, 0.03, 0.32, 0.08, 0.32), (-0.52, 0.0, 0.16, 0.13, 0.26))])
    p = np.array(p)
    p = p + np.stack([noise(p * [9, 9, 9], seed + s_) * 0.028 for s_ in (20, 21, 22)], 1)
    out.append(worn(p, f, seed + 30, 0.014, 2, 0.012, 1800, "#735c38", matter="plain", hew=0.008, pale="#a08a52"))
    return out


def lectern(seed=1800):
    r = np.random.default_rng(seed)
    out = [block([(-0.32, 0), (0.32, 0), (0.3, 0.11), (-0.31, 0.12)], 0.54, seed, STONES[1], tris=600)]
    out.append(post((0, 0), 1.0, 0.16, seed + 1, FRAME[0]))
    for a in range(3):
        q = board(0.1, 0.34, 0.06, FRAME[1], seed + 3 + a, tris=240, splits=1).put((0, 0.12, 0.13), (-0.45, 0, 0))
        out.append(q.put(rot=(0, (a - 1) * math.pi / 2, 0)).put((0, 0.12, 0)))
    w, z = widths(r, 0.54, 3, 0.005)
    top = []
    for i in range(3):
        q = board(w[i], 0.78 + r.uniform(-0.02, 0.02), 0.04, r.choice(BOARDS), seed + 10 + i, tris=420, splits=2, bow=0.004, taper=0.02)
        top.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((0, 0, z[i])))
    top.append(level(board(0.075, 0.78, 0.035, FRAME[0], seed + 15, tris=320, splits=1), (0, 0.035, 0.275)))
    for x in (-0.24, 0.24):
        top.append(level(board(0.07, 0.48, 0.035, FRAME[1], seed + 17 + int(x * 10), tris=200, splits=1), (x, -0.045, 0), "z"))
    out += group(top, (0, 1.05, 0), (0.45, 0, 0))
    return out


def beams(seed):
    """What came down with the ceiling: snapped timbers across one another."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(4):
        long = r.uniform(0.9, 1.5) if i < 3 else 0.6
        q = board(r.uniform(0.13, 0.18), long, r.uniform(0.1, 0.13), r.choice(FRAME), seed + i, tris=700, splits=2, broken=r.uniform(0.08, 0.16), bow=0.01, rub=4)
        level(q, (0, 0, 0), "z")
        a, up = r.uniform(-0.45, 0.45) + (i % 2) * 1.2, (0.09, 0.22, 0.3, 0.07)[i]
        out.append(q.put((r.uniform(-0.18, 0.18), up, r.uniform(-0.18, 0.18)), ((0.03, 0.2, -0.26, 0)[i], a, r.uniform(-0.25, 0.25))))
        out[-1].p[:, 1] = np.maximum(out[-1].p[:, 1], 0.005)
    return out


def hearth(seed=2400):
    """Stones somebody gathered in a ring, and what is left of the logs."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(9):
        a = i / 9 * 2 * math.pi + r.uniform(-0.1, 0.1)
        s_ = r.uniform(0.085, 0.13)
        shape = [(math.cos(q) * s_ * r.uniform(0.85, 1.15), math.sin(q) * s_ * r.uniform(0.6, 0.85)) for q in np.arange(6) * math.pi / 3]
        out.append(block(shape, s_ * 1.5, seed + i, STONES[int(r.integers(len(STONES)))], tris=150)
                   .put(rot=(r.uniform(-0.15, 0.15), -a + r.uniform(-0.4, 0.4), 0)).put((math.cos(a) * 0.43, 0.065, math.sin(a) * 0.43)))
        out[-1].p[:, 1] = np.maximum(out[-1].p[:, 1], 0.003)
    for i in range(5):
        a = i / 5 * 2 * math.pi + r.uniform(-0.25, 0.25)
        log = board(r.uniform(0.07, 0.1), r.uniform(0.36, 0.5), 0.08, "#3d2f28", seed + 20 + i, tris=220, splits=1, broken=0.12, rub=3)
        out.append(log.put(rot=(1.15, 0, 0)).put((0, 0.13, 0.17)).put(rot=(0, a, 0)))
        out[-1].p[:, 1] = np.maximum(out[-1].p[:, 1], 0.004)
    return out


def chief_seat(seed=2500):
    """A chief's seat: a crate on a step of old boards, a tall back of whatever was at hand, a shield over it."""
    r = np.random.default_rng(seed)
    out = []
    for i, x in enumerate((-0.6, 0.0, 0.6)):
        out.append(level(board(0.17, 1.2, 0.15, r.choice(FRAME), seed + i, tris=320, splits=2), (x, 0.085, 0.05), "z"))
    w, z = widths(r, 1.3, 5, 0.012)
    for i in range(5):
        q = board(w[i], 1.7 + r.uniform(-0.12, 0.1), 0.05, r.choice(BOARDS), seed + 5 + i, tris=620, splits=2, bow=0.008, ragged=0.03)
        out.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((r.uniform(-0.05, 0.05), 0.2 + r.uniform(-0.005, 0.008), 0.05 + z[i]), (0, r.normal() * 0.02, 0)))
    out += group(crate(0.56, seed + 20, lying=True), (0, 0.22, 0.02), (0, 0.03, 0))
    # The back: a fan of boards, none as tall as the next.
    for i, (x, high) in enumerate(((-0.36, 1.18), (-0.19, 1.62), (0.0, 1.95), (0.2, 1.74), (0.37, 1.3))):
        q = board(0.19 + r.uniform(-0.025, 0.03), high, 0.05, r.choice(BOARDS + FRAME), seed + 30 + i, tris=560, splits=2, ragged=0.05, bow=0.015)
        out.append(q.put((0, high / 2, 0)).put((x * 0.85, 0.2, -0.38 + r.uniform(-0.012, 0.012)), (-0.1, 0, -x * 0.42)))
    for i, y in enumerate((0.95, 1.42)):
        out.append(level(board(0.11, 0.94 + i * 0.06, 0.05, r.choice(FRAME), seed + 40 + i, tris=360, splits=2), (0, y, -0.4 - i * 0.05)).put(rot=(0, 0, 0.03 - i * 0.07)))
        for x in (-0.32, -0.04, 0.3):
            out.append(rivet((x, y + 0.01, -0.372 - i * 0.05), (0, 0, 1), 0.018, RIVET, int(r.integers(1e9))))
    for s_ in (-1, 1):
        out.append(post((s_ * 0.46, 0.24), 0.92, 0.085, seed + 50 + s_, r.choice(FRAME), (0, s_ * -0.03)))
        out.append(level(board(0.06, 0.72, 0.13, r.choice(BOARDS), seed + 55 + s_, tris=360, splits=2), (s_ * 0.47, 0.94, -0.04), "z"))
    # Blades fanned out behind a shield.
    for i, a in enumerate((-0.62, 0.55)):
        out += group(group(sword(seed + 60 + i, 0.9), (0, -0.2, 0)), (0, 1.62, -0.43), (0, 0, a + math.pi))
    out += group(shield_(seed + 70), (0.01, 1.66, -0.44), (-0.12, 0.05, 0.4), 0.78)
    return out


def cook_pot(seed=2450):
    """Three crooked sticks tied at the top, and a black pot on a chain between them."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(3):
        a = i / 3 * 2 * math.pi + 0.5
        q = board(0.045, 1.34, 0.042, r.choice(FRAME), seed + i, tris=240, splits=1, bow=0.035, taper=0.2)
        out.append(q.put((0, 0.67, 0)).put((0, 0, 0), (-0.42, 0, 0)).put((0, 0, 0.52)).put(rot=(0, a, 0)))
        out[-1].p[:, 1] = np.maximum(out[-1].p[:, 1], 0.003)
    out.append(rope([(math.sin(t) * 0.045, 1.14 + t * 0.005, math.cos(t) * 0.045) for t in np.linspace(0, 6 * math.pi, 16)], 0.011, ROPE, seed + 10))
    pot = [lathe([(0.03, 0.0), (0.12, 0.015), (0.175, 0.08), (0.18, 0.14), (0.15, 0.2), (0.165, 0.225), (0.145, 0.225), (0.13, 0.2), (0.13, 0.17)], 18, seed + 11, "#3f3b3d", tris=700)]
    pot.append(rope([(-0.16, 0.2, 0), (-0.12, 0.33, 0), (0, 0.4, 0), (0.12, 0.33, 0), (0.16, 0.2, 0)], 0.008, IRON, seed + 12))
    pot.append(rope([(0, 0.39, 0), (0.006, 0.55, 0), (0, 0.72, 0)], 0.008, IRON, seed + 13))
    for q in pot[1:]:
        q.matter = "iron"
    return out + group(pot, (0, 0.42, 0), (0.04, 0.4, 0.03))


def round_(half, seed, around=14, flat=0.02):
    """The outline of a drum of stone, chipped here and there."""
    r = np.random.default_rng(seed)
    return [(math.cos(a) * half * (1 - max(0, r.normal()) * flat), math.sin(a) * half * (1 - max(0, r.normal()) * flat)) for a in np.arange(around) * 2 * math.pi / around]


def fallen_pillar(seed):
    """Drums of a column that came apart as it fell, and its carved top; it lies along x."""
    r = np.random.default_rng(seed)
    out = []
    at = -0.86
    for i, long in enumerate((0.46, 0.4, 0.44)):
        drum = [block(round_(0.27, seed + i, flat=0.035), long, seed + 5 + i, STONES[int(r.integers(len(STONES)))], tris=900)]
        # A raised band at each end, where one drum sat on the next.
        for s_ in (-1, 1):
            drum += group([block(round_(0.292, seed + 20 + i * 2 + s_), 0.05, seed + 30 + i * 2 + s_, STONES[i % len(STONES)], tris=420)], (0, 0, s_ * (long / 2 - 0.03)))
        roll, slip = r.uniform(0, 6), (0.0, 0.03, -0.05)[i]
        group(drum, rot=(0, 0, roll))
        out += group(group(drum, rot=(0, math.pi / 2, 0)), (at + long / 2, 0.285, slip), (0, (0.05, -0.07, 0.16)[i], 0))
        at += long + (0.03, 0.075, 0)[i]
    # The top: a ring, a swelling, and a square slab with a stepped edge.
    top = [block(round_(0.3, seed + 50), 0.06, seed + 51, STONES[0], tris=420)]
    top += group([block(round_(0.35, seed + 52), 0.1, seed + 53, STONES[1 % len(STONES)], tris=500)], (0, 0, 0.09))
    for half, deep, z in ((0.36, 0.06, 0.175), (0.41, 0.12, 0.27)):
        top += group([block([(-half, -half), (half, -half), (half, half * 0.62), (half * 0.7, half), (-half, half)], deep, seed + 54 + int(z * 100), STONES[2 % len(STONES)], tris=600)], (0, 0, z))
    out += group(group(top, rot=(0, math.pi / 2, 0)), (0.68, 0.4, 0.1), (0.06, -0.28, -0.12))
    for q in out:
        q.p[:, 1] = np.maximum(q.p[:, 1], 0.004)
    return out


def tumbled(seed):
    """Three big stones that came down together, one on the others."""
    r = np.random.default_rng(seed)
    out = []
    for i, (x, y, z, wide, high, deep) in enumerate([(-0.3, 0.17, -0.08, 0.5, 0.34, 0.42), (0.27, 0.14, 0.1, 0.42, 0.28, 0.4), (0.0, 0.39, -0.06, 0.4, 0.24, 0.34)]):
        a, b = wide / 2, high / 2
        # A cut block with a corner or two gone.
        shape = [(-a, -b), (a * r.uniform(0.8, 1), -b), (a, b * r.uniform(-0.1, 0.4)), (a * r.uniform(0.3, 0.6), b), (-a * r.uniform(0.7, 1), b * r.uniform(0.8, 1))]
        out.append(block(shape, deep, seed + i * 3, STONES[int(r.integers(len(STONES)))], tris=700)
                   .put(rot=((0, 0.06, 0.2)[i], r.uniform(-0.6, 0.6), (0.05, -0.1, 0.24)[i])).put((x, y, z)))
        out[-1].p[:, 1] = np.maximum(out[-1].p[:, 1], 0.004)
    return out


def boulder(size, seed, color, tris, whole=False):
    """A broken stone: a box with its corners knocked off at every angle, some faces still flat from
    the mason. A `whole` one fell in one piece: only a corner is gone."""
    r = np.random.default_rng(seed)
    a, b, c = np.array(size) / 2
    p, q = [], r.uniform(0.93 if whole else 0.8, 1.0, (8, 3))
    q[int(r.integers(8))] *= r.uniform(0.6, 0.8) if whole else r.uniform(0.45, 0.75)
    for k in range(8):
        sx, sy, sz = (1, -1)[k & 1], (1, -1)[k >> 1 & 1], (1, -1)[k >> 2 & 1]
        p.append((sx * a * q[k, 0], sy * b * q[k, 1], sz * c * q[k, 2]))
    f = [(0, 2, 6, 4), (1, 5, 7, 3), (0, 4, 5, 1), (2, 3, 7, 6), (0, 1, 3, 2), (4, 6, 7, 5)]
    return worn(p, f, seed, 0.02, 3, 0, tris, color, matter="stone", hew=0.0035, pale="#cdb89e")


def near_to(q, other, far=0.008):
    tree = BVHTree.FromPolygons([Vector(v) for v in other.p], other.tri.tolist())
    return any(tree.find_nearest(Vector(v), far)[0] is not None for v in q.p)


def collapse(seed, top, blocks, mids, smalls, timbers=0, slope=False, reach=1.06):
    """What came down with a piece of roof and blocks the way, built from big to small: some whole
    blocks out of the wall, broken stones between them, few small ones. A `slope` runs down
    towards +z, from its full height at -z; the others are highest in the middle."""
    r = np.random.default_rng(seed)

    def high(x, z):
        if slope:
            t = np.clip((z + 0.75) / 1.75, 0, 1)
            # Its back falls too: now and then nothing stands behind it.
            back = 1 - 0.75 * np.clip((-z - 0.45) / 0.6, 0, 1) ** 1.5
            return top * (1 - t) ** 0.85 * back * (1 - np.clip(np.abs(x) / (reach * 1.12), 0, 1) ** 3)
        return top * (1 - np.clip(np.hypot(x, z) / reach, 0, 1) ** 1.6)

    def out_of(x, z):
        """The way that is straight out of the slope here."""
        e = 0.12
        n = np.array([high(x - e, z) - high(x + e, z), 2 * e, high(x, z - e) - high(x, z + e)])
        return n / np.linalg.norm(n)

    # Earth and grit, seen in the gaps.
    cone = lathe([(reach * 0.93, 0.0), (reach * 0.92, 0.06), (reach * 0.6, 0.5), (reach * 0.3, 0.8), (0.04, 1.0)], 16, seed, "#5a4e46",
                 voxel=0.04, tris=360, matter="stone")

    def fill(p):
        d = np.hypot(p[:, 0], p[:, 2])
        own = np.interp(d, [0, reach * 0.3, reach * 0.6, reach * 0.92], [1, 0.8, 0.5, 0.06])
        lumps = 1 + 0.1 * noise(p * 5, seed + 1)
        y = p[:, 1] / np.maximum(own, 0.06) * np.maximum(high(p[:, 0], p[:, 2]) * 0.9 - 0.07, 0.02) * lumps
        return np.stack([p[:, 0], np.maximum(y, 0), p[:, 2]], 1)

    def inside(q):
        """Not past its hex, where a wall may stand."""
        far = np.hypot(q.p[:, 0], q.p[:, 2]).max()
        if far > 1.085:
            m = q.p.mean(0)
            q.put((-m[0] / math.hypot(m[0], m[2]) * (far - 1.085), 0, -m[2] / math.hypot(m[0], m[2]) * (far - 1.085)))
        return q

    out = [cone.warp(fill)]
    laid = []

    def lay(size, x, z, salt, tris, whole, sunk, tilt):
        q = boulder(size, seed + salt, PALER[int(r.integers(len(PALER)))], tris, whole)
        q.put(rot=(0, r.uniform(0, 6.3), 0))
        # It slid down flat on the others: its upper face looks out of the slope, and is lit.
        n = out_of(x, z) * tilt + np.array([0, 1 - tilt, 0]) + r.normal(0, 0.1, 3)
        n /= np.linalg.norm(n)
        q.put(rot=(math.atan2(n[2], n[1]), 0, 0)).put(rot=(0, 0, -math.asin(np.clip(n[0], -1, 1))))
        q.put((x, float(high(x, z)) + size[1] * (0.5 - sunk), z))
        q.put((0, max(0.0, -0.02 - q.p[:, 1].min()), 0))
        # Down until it rests on something.
        inside(q)
        while q.p[:, 1].min() > 0 and not any(near_to(q, o) for o in out):
            q.put((0, -0.03, 0))
        out.append(q)
        laid.append((x, float(high(x, z)), z, size[0]))

    turned = r.uniform(0, 6.3)
    for i in range(blocks):
        if slope:
            # One at the foot, one half way up, one near the top.
            x, z = ((0.36, 0.62), (-0.42, 0.12), (0.3, -0.42))[i % 3]
            x = x * (1, -1)[seed % 2] + r.uniform(-0.08, 0.08)
        else:
            a, d = turned + i / blocks * 2 * math.pi, (0.5, 0.62, 0.3)[i % 3] * reach
            x, z = math.cos(a) * d, math.sin(a) * d
        long = r.uniform(1.05, 1.25) * (1, 0.9, 0.76)[i % 3]
        lay((long, long * r.uniform(0.4, 0.48), long * r.uniform(0.6, 0.72)), x, z, 10 + i, 360, True, 0.3, 0.32)
    for count, least, most, tris, apart, salt in ((mids, 0.36, 0.54, 200, 0.86, 100), (smalls, 0.16, 0.24, 80, 0.8, 400)):
        done = 0
        for k in range(count * 60):
            if done == count:
                break
            a, d = r.uniform(0, 6.3), reach * 0.95 * math.sqrt(r.random())
            x, z, s_ = math.cos(a) * d, math.sin(a) * d, r.uniform(least, most)
            y = float(high(x, z))
            if any(math.dist((x, y, z), o[:3]) < (s_ + o[3]) / 2 * apart for o in laid):
                continue
            lay((s_, s_ * r.uniform(0.55, 0.8), s_ * r.uniform(0.7, 0.95)), x, z, salt + k, tris, False, 0.4, 0.42)
            done += 1
    for i in range(timbers):
        a = (0.9, 2.6)[i] + r.uniform(-0.2, 0.2) if slope else turned + 0.9 + i * 2.4
        q = board(r.uniform(0.17, 0.21), r.uniform(1.25, 1.5), 0.16, r.choice(FRAME), seed + 900 + i, tris=260, splits=2, broken=r.uniform(0.1, 0.18), bow=0.01, rub=4)
        lean, d = r.uniform(0.75, 0.95), reach * 0.36
        x, z = math.cos(a) * d, math.sin(a) * d
        q.put(rot=(math.sin(a) * lean, 0, -math.cos(a) * lean))
        out.append(q.put((x, float(high(x, z)) + 0.16, z)))
    for q in out:
        inside(q)
        # Dust lies on what looks up.
        q.color *= (0.76 + 0.44 * np.clip(q.n[:, 1], 0, 1))[:, None]
    return out


def bench(seed=2900):
    """A split log flattened on top, on two pairs of legs; one end is worn lower."""
    r = np.random.default_rng(seed)
    out = []
    for i, z in enumerate((-0.09, 0.09)):
        q = board(0.17, 1.4 + r.uniform(-0.04, 0.04), 0.065, r.choice(BOARDS[:3]), seed + i, tris=700, splits=2, bow=0.006, ragged=0.02)
        out.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((r.uniform(-0.015, 0.015), 0.43, z)))
    for i, x in enumerate((-0.52, 0.52)):
        out.append(level(board(0.075, 0.32, 0.05, r.choice(FRAME), seed + 5 + i, tris=240, splits=1), (x, 0.365, 0), "z"))
        for d in (-1, 1):
            out.append(post((x, d * 0.12), 0.39, 0.075, seed + 10 + i * 2 + d, r.choice(FRAME), (-0.16 * d, (0.06, -0.06)[i])))
        for z in (-0.09, 0.09):
            out.append(rivet((x + r.normal() * 0.01, 0.464, z), (0, 1, 0), 0.013, RIVET, int(r.integers(1e9))))
    out.append(level(board(0.07, 1.0, 0.045, r.choice(FRAME), seed + 20, tris=320, splits=2), (0, 0.18, 0)))
    for i, x in enumerate((-0.5, 0.5)):
        out.append(level(board(0.06, 0.3, 0.04, r.choice(FRAME), seed + 25 + i, tris=200, splits=1), (x, 0.18, 0), "z"))
    return out


def chair(seed=2800):
    """A plain chair somebody made with an axe: its back is towards -z, one slat is cracked."""
    r = np.random.default_rng(seed)
    out = []
    for s_ in (-1, 1):
        out.append(post((s_ * 0.19, 0.17), 0.45, 0.06, seed + s_, FRAME[0], (-0.03, s_ * 0.03)))
        out.append(post((s_ * 0.19, -0.2), 1.02, 0.062, seed + 4 + s_, r.choice(FRAME), (-0.09, s_ * 0.015)))
        out.append(level(board(0.05, 0.36, 0.035, r.choice(FRAME), seed + 8 + s_, tris=200, splits=1), (s_ * 0.195, 0.2, -0.0), "z"))
        out.append(level(board(0.065, 0.36, 0.035, r.choice(FRAME), seed + 11 + s_, tris=200, splits=1), (s_ * 0.19, 0.4, -0.01), "z"))
    out.append(level(board(0.05, 0.38, 0.035, FRAME[1], seed + 14, tris=200, splits=1), (0, 0.27, 0.17)))
    w, z = widths(r, 0.43, 3, 0.005)
    for i in range(3):
        q = board(w[i], 0.48 + r.uniform(-0.015, 0.015), 0.035, r.choice(BOARDS), seed + 20 + i, tris=420, splits=2, bow=0.004, taper=0.03)
        out.append(q.put(rot=(0, 0, math.pi / 2)).put(rot=(-math.pi / 2, 0, 0)).put((0, 0.45, z[i])))
    for i, y in enumerate((0.68, 0.9)):
        q = board(0.1 + i * 0.025, 0.46, 0.028, r.choice(BOARDS), seed + 30 + i, tris=360, splits=2, bow=0.008, ragged=0.016)
        back = -0.2 - (y - 0.51) * 0.09
        out.append(level(q, (0, y, back + 0.032)).put(rot=(0, 0, 0.0)))
        for s_ in (-1, 1):
            out.append(rivet((s_ * 0.19, y, back + 0.048), (0, 0, 1), 0.012, RIVET, int(r.integers(1e9))))
    return out


def fallen_chair():
    """The same, on its side."""
    out = group(chair(2850), rot=(0, 0, math.pi / 2 - 0.06))
    low = min(q.p[:, 1].min() for q in out)
    mid = np.concatenate([q.p for q in out]).mean(0)
    return group(out, (-mid[0], -low, 0))


def inlay(seed, gone):
    """A round pattern of cut stones let into a floor, worn by feet; `gone`: the share that is missing."""
    r = np.random.default_rng(seed)
    out = []

    def piece(points, color, tris):
        q = block(points, 0.05, seed + len(out) * 7, color, tris=tris)
        q.put(rot=(-math.pi / 2, 0, 0))
        # Trodden flat, and never as high as the fight's drawings on the floor lie.
        under = q.p[:, 1].max() - q.p[:, 1]
        q.p[:, 1] = r.uniform(0.011, 0.0145) - np.minimum(under, 0.016) * 0.3 - np.maximum(under - 0.016, 0)
        out.append(q)

    spot = lambda rad, a: (rad * math.cos(a), rad * math.sin(a))
    piece([spot(0.25, a) for a in np.arange(8) / 8 * 2 * math.pi], "#b7a48f", 130)
    for count, inner, outer, tones, tris in ((8, 0.28, 0.62, ("#7d6455", "#8a6e5c", "#745c50"), 120), (15, 0.655, 0.94, ("#b3a18d", "#a89684", "#bfac96"), 100)):
        for i in range(count):
            if r.random() < gone:
                continue
            a0, a1 = (i + 0.035) / count * 2 * math.pi, (i + 0.965) / count * 2 * math.pi
            mid = (a0 + a1) / 2
            piece([spot(inner, a0), spot(outer, a0), spot(outer * 1.01, mid), spot(outer, a1), spot(inner, a1)], tones[int(r.integers(3))], tris)
    return out


def shards(seed, count):
    """Broken slabs that lie along the foot of a wall (its face at z = 0), the large ones nearest to it."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(count):
        size = 0.24 * 0.8 ** i + r.uniform(0.02, 0.05)
        n = int(r.integers(4, 7))
        turns = np.sort(r.uniform(-0.3, 0.3, n) + np.arange(n) / n * 2 * math.pi)
        points = [(math.cos(a) * size * r.uniform(0.75, 1.15), math.sin(a) * size * r.uniform(0.55, 0.95)) for a in turns]
        q = block(points, 0.06, seed + 11 * i, STONES[int(r.integers(len(STONES)))], tris=150 if size > 0.15 else 70)
        q.put(rot=(-math.pi / 2, 0, 0)).put(rot=(0, r.uniform(0, 6), 0))
        if i == 0:
            # One leans on the wall.
            q.put(rot=(-0.95, 0, r.normal() * 0.1)).put((r.uniform(-0.25, 0.25), size * 0.75, 0.15))
        else:
            q.put(rot=(r.normal() * 0.1, 0, r.normal() * 0.1)).put((r.uniform(-0.46, 0.46), 0.035, 0.12 + size * 0.7 + r.uniform(0, 0.08 + 0.03 * i)))
        # It lies on the floor.
        q.p[:, 1] += 0.002 - q.p[:, 1].min()
        out.append(q)
    return out


def splinters(seed=2300):
    """Boards broken up small, none of them straight any more."""
    r = np.random.default_rng(seed)
    out = []
    for i in range(5):
        long = r.uniform(0.32, 0.66)
        q = board(r.uniform(0.06, 0.1), long, 0.026, r.choice(BOARDS), seed + i, tris=280, splits=1, broken=r.uniform(0.05, 0.1), bow=0.012, taper=0.12)
        bend = r.choice((-1, 1)) * r.uniform(0.006, 0.02)
        q = q.warp(lambda p, l=long, k=bend: p + np.stack([k * (p[:, 1] / l * 2) ** 2, p[:, 0] * 0, 0.02 * (p[:, 1] / l * 2) ** 2], 1))
        level(q, (0, 0, 0), "z")
        q.put((r.uniform(-0.36, 0.36), 0.02 + i * 0.008, r.uniform(-0.32, 0.32)), (0, r.uniform(0, 6), r.normal() * 0.05))
        q.p[:, 1] = np.maximum(q.p[:, 1], 0.003)
        out.append(q)
    return out


PROPS = {
    "crate-0": crate_0,
    "crate-1": crate_1,
    "crate-2": crate_2,
    "crate-3": crate_3,
    "chest": lambda: chest(False, False, 71),
    "chest-open": lambda: chest(True, False, 71),
    "treasure-open": lambda: chest(True, True, 77),
    "bookcase-0": lambda: bookcase(41),
    "bookcase-1": lambda: bookcase(58),
    "lantern": lambda: lantern(800),
    "lantern-arm": bracket,
    "archway": archway,
    "pier": pier,
    "buttress": buttress,
    "pilaster": lambda: pilaster(2.86),
    "pilaster-high": lambda: pilaster(3.76, 3320),
    "pilaster-tall": lambda: pilaster(4.66, 3350),
    "blind-arch": blind_arch,
    "great-arch": lambda: great_arch(False),
    "great-door": lambda: great_arch(True),
    "crypt-stair": crypt_stair,
    "den-totem": den_totem,
    "stair": broken_stair,
    "bookcase-fallen": fallen_bookcase,
    "skull": skull,
    "barrel-0": lambda: barrel(1250),
    "barrel-1": lambda: barrel(1263),
    "table": table,
    "stool": stool,
    "urn-0": lambda: urn(1380, "#8c6048", "#5b4338"),
    "urn-1": lambda: urn(1391, "#77706a", "#8a7a5c"),
    "niche": niche,
    "barrel-burst": burst_barrel,
    "sarcophagus-0": lambda: sarcophagus(1610, False),
    "sarcophagus-1": lambda: sarcophagus(1627, True),
    "weapon-rack-0": lambda: weapon_rack(1650, False),
    "weapon-rack-1": lambda: weapon_rack(1660, True),
    "trophy": trophy,
    "cage-0": lambda: cage(False),
    "cage-1": lambda: cage(True),
    "well": well,
    "lectern": lectern,
    "pillar-fallen-0": lambda: group(fallen_pillar(2000), scale=0.95),
    "pillar-fallen-1": lambda: group(fallen_pillar(2100), scale=0.95),
    "tumbled-0": lambda: tumbled(2200),
    "tumbled-1": lambda: tumbled(2250),
    "splinters": splinters,
    "shards-0": lambda: shards(3800, 7),
    "shards-1": lambda: shards(3840, 9),
    "inlay-0": lambda: inlay(3500, 0.08),
    "inlay-1": lambda: inlay(3560, 0.3),
    "heap-0": lambda: collapse(2910, 0.55, 1, 5, 5, reach=0.95),
    "heap-1": lambda: collapse(2933, 0.66, 1, 6, 6, 1, reach=0.95),
    "cave-in-0": lambda: collapse(3000, 2.2, 3, 6, 5, 1),
    "cave-in-1": lambda: collapse(3044, 2.4, 3, 6, 5),
    "cave-in-2": lambda: collapse(3090, 2.1, 3, 7, 4, 1),
    "cave-in-slope-0": lambda: collapse(3200, 1.7, 3, 5, 6, slope=True),
    "cave-in-slope-1": lambda: collapse(3233, 1.55, 2, 6, 6, 1, slope=True),
    "cave-in-slope-2": lambda: collapse(3270, 1.8, 3, 5, 7, 1, slope=True),
    "cave-in-join": lambda: collapse(3150, 1.75, 1, 4, 2, reach=0.9),
    "bench": bench,
    "chair": chair,
    "chair-fallen": fallen_chair,
    "chief-seat": chief_seat,
    "hearth": hearth,
    "cook-pot": cook_pot,
    "pallet": pallet,
    "beams-0": lambda: beams(1850),
    "beams-1": lambda: beams(1861),
    **books(),
}


def main():
    asked = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    done, faults = {}, 0
    # They are made of parts from here, so they come last.
    import cellars
    import fallen
    import remade
    import hidden

    props = {**PROPS, **fallen.PROPS, **cellars.PROPS, **remade.PROPS, **hidden.PROPS}
    for name in asked or props:
        began = time.time()
        pieces = props[name]()
        said = unheld(pieces, floor=not name.startswith(("lantern-", "niche", "trophy")))
        for s in said:
            print(f"{name}: {s}")
        faults += len(said)
        done[name] = shade(pieces, floor=not name.startswith(("book-", "lantern-", "niche", "trophy")))
        if name.startswith(("cave-in", "heap", "crypt-stair", "den-totem")):
            done[name] = seen(done[name])
        print(f"{name}: {time.time() - began:.1f} s", flush=True)
    if faults and not asked:
        sys.exit(f"{faults} loose parts: nothing written. An end meant to be free has `ends = None`.")
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / ("worn-try.glb" if asked else "worn-all.glb")
    for name, triangles in pack.write(path, done).items():
        print(f"{name}: {triangles} triangles")
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")
    if not asked:
        import split

        for name, size in split.share([path]).items():
            print(f"{name}.glb: {size / 1e6:.2f} MB")
        path.unlink()


if __name__ == "__main__":
    main()
