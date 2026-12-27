"""What tells the rooms of the Market cellars apart: what was stolen, a table set by thieves and what hangs over it, the grain, the rats' cages, a wall knocked through. Part of `build.py`.

Each is known by its outline and one bright spot, for on a phone it is as high as a thumbnail.
"""

import math

import numpy as np

from build import ROPE, blob, block, coarse, crate, group, melted, peg, table
from fallen import laid
from shapes import Piece, grid, linear, noise, prism, rope, smooth_normals, strap, worn

GOLD, GOLD_PALE = "#c4933a", "#f4dc92"


def turned(profile, around, seed, color, matter="plain", tris=300, pale="#d8c4a0", voxel=0.006, hew=0.002):
    """Turned about y, in any matter and with the colour its edges are rubbed to."""
    p = [(rad * math.cos(a), y, -rad * math.sin(a)) for rad, y in profile for a in np.arange(around) * 2 * math.pi / around]
    f = [list(range(around - 1, -1, -1)), list(range((len(profile) - 1) * around, len(profile) * around))]
    f += [[k * around + i, k * around + (i + 1) % around, (k + 1) * around + (i + 1) % around, (k + 1) * around + i] for k in range(len(profile) - 1) for i in range(around)]
    return worn(p, f, seed, voxel, 2, 0, tris, color, matter=matter, hew=hew, pale=pale)


def block_(wide, high, deep, seed, color, matter="wood", tris=260, voxel=0.011, pale="#d9b48a", rub=3):
    """A squared piece on its foot."""
    x, z = wide / 2, deep / 2
    p, f = prism([(-x, 0), (x, 0), (x, high), (-x, high)], deep)
    return worn(p, f, seed, voxel, rub, 0.002, tris, color, matter=matter, pale=pale)


def sheet_(nu, nv, at, color, matter="cloth", up=(0, 1, 0)):
    """A sheet: `at(u, v)` places and `color(u, v)` paints, both for arrays from 0 to 1."""
    u, v = (q.ravel() for q in np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing="ij"))
    p, tri = at(u, v), grid(nu, nv)
    if np.dot(smooth_normals(p, tri).mean(0), up) < 0:
        tri = tri[:, ::-1]
    return Piece(matter, p, tri, color(u, v), rest=np.stack([u, v, u * 0], 1))


def over(under, color, inside, soft):
    """Lays a colour where `inside` is above 0; `soft`: how wide its edge is, or every triangle would show."""
    k = np.clip(inside / soft + 0.5, 0, 1)[:, None]
    return under * (1 - k) + linear(color) * k


# --- carpets --------------------------------------------------------------------

def woven(field, border, figure):
    """The pattern of a carpet: borders at its edges, lozenges down its middle. `a` across, `l` along, in units."""
    def paint(a, l, wide):
        edge = wide / 2 - np.abs(a)
        lozenge = np.abs(a) / (wide * 0.27) + np.abs((l / 0.3) % 1 - 0.5) * 2
        c = over(linear(field), figure, 0.95 - lozenge, 0.3)
        c = over(c, border, 0.45 - lozenge, 0.3)
        for color, share in ((border, 0.17), (field, 0.11), ("#d8c8a0", 0.035)):
            c = over(c, color, wide * share - edge, 0.02)
        return c * (0.92 + noise(np.stack([a * 40, l * 40, a * 0], 1), 7)[:, None] * 0.14)

    return paint


def roll(rad, wide, paint, seed, turns=4):
    """A carpet rolled up, lying along z at the origin: its layers show at both ends."""
    out = []
    m, n = 22, 21
    a = np.linspace(0, 2 * math.pi, n)

    def at(u, v):
        w = u * 2 * math.pi
        # Heavy: flat below, and the last layer ends in a step.
        r = rad * (1 + 0.1 * u) * (1 + 0.025 * np.sin(3 * w + v * 7))
        return np.stack([np.cos(w) * r * 1.05, np.maximum(np.sin(w) * r, -rad * 0.88), (v - 0.5) * wide], 1)

    skin = sheet_(n, m, at, lambda u, v: paint((v - 0.5) * wide, u * 2 * math.pi * rad, wide))
    out.append(outward(skin))
    for end in (-1, 1):
        # Nobody sees the far end.
        k = turns * 4 + 1 if end > 0 else 2
        r_, w_ = (q.ravel() for q in np.meshgrid(np.linspace(0.02, 1, k), a, indexing="ij"))
        layer = (r_ * turns - w_ / (2 * math.pi)) % 1
        edge = rad * (1 + 0.1 * w_ / (2 * math.pi))
        gap = np.exp(-((np.minimum(layer, 1 - layer) / 0.2) ** 2))
        p = np.stack([np.cos(w_) * edge * r_ * 1.05, np.maximum(np.sin(w_) * edge * r_, -rad * 0.88), end * (wide / 2 - gap * 0.022)], 1)
        tri = grid(k, n)
        if smooth_normals(p, tri)[:, 2].mean() * end < 0:
            tri = tri[:, ::-1]
        out.append(Piece("cloth", p, tri, linear("#dccba4") * (1 - gap * 0.86)[:, None]))
    return out


def outward(q):
    """Faces of what lies round the z axis look away from it."""
    if (smooth_normals(q.p, q.tri)[:, :2] * q.p[:, :2]).sum() < 0:
        q.tri = q.tri[:, ::-1]
    q.n = smooth_normals(q.p, q.tri)
    return q


def tied(rad, z, seed):
    q = rope([(math.cos(a) * rad * 1.13, max(math.sin(a) * rad * 1.09, -rad * 0.86), z) for a in np.linspace(0, 2 * math.pi, 15)], 0.013, ROPE, seed, steps=26, around=6)
    q.ends = None
    return q


def unrolled(rad, wide, long, paint, seed):
    """A carpet somebody had a look at: rolled out a little way over the floor, towards +z."""
    out = group(roll(rad, wide, paint, seed), rot=(0, math.pi / 2, 0), at=(0, rad * 0.88, 0))

    def at(u, v):
        x, z = (u - 0.5) * wide, v * long
        wave = np.maximum(0, np.sin(v * 9 + u * 1.5)) * 0.018 + np.maximum(0, noise(np.stack([u * 5, v * 5, u * 0], 1), seed)) * 0.02
        return np.stack([x + np.sin(v * 3) * 0.02, 0.012 + wave + np.exp(-v * 12) * 0.03, z], 1)

    out.append(sheet_(27, 21, at, lambda u, v: paint((u - 0.5) * wide, v * long + 0.1, wide)))
    return out


# --- a goose in a cage -------------------------------------------------------------

def goose(seed):
    """White, cross, and awake. It sits at the origin and looks to +x; its neck is out of the cage."""
    neck = [(0.13, 0.13, 0), (0.19, 0.2, 0.01), (0.215, 0.29, 0.02), (0.205, 0.38, 0.03), (0.205, 0.46, 0.04), (0.225, 0.51, 0.045)]
    parts = [blob((0, 0.14, 0), (0.21, 0.135, 0.145)), blob((-0.19, 0.2, 0), (0.1, 0.045, 0.07))]
    for a, b in zip(neck, neck[1:]):
        parts += [blob(np.array(a) * (1 - t) + np.array(b) * t, (0.05, 0.05, 0.048), 12, 8) for t in (0, 0.34, 0.67)]
    parts.append(blob((0.24, 0.525, 0.05), (0.068, 0.052, 0.05), 14, 10))
    p, f = melted(parts)
    body = worn(p, f, seed, 0.012, 2, 0, 1100, "#efebe0", matter="plain", hew=0.003, pale="#fffdf6")
    # Wings laid back: their feathers end one below the other.
    q = body.p
    wing = np.clip((np.abs(q[:, 2]) - 0.06) / 0.05, 0, 1) * (q[:, 1] < 0.27) * (q[:, 0] < 0.12)
    body.color = body.color * (1 - wing * (0.12 + 0.16 * (np.sin((q[:, 0] * 0.9 + q[:, 1]) * 62) > 0.45)))[:, None]
    p, f = melted([blob((0.325, 0.515, 0.055), (0.062, 0.022, 0.03), 10, 8), blob((0.32, 0.492, 0.055), (0.048, 0.012, 0.022), 10, 8)])
    beak = worn(p, f, seed + 1, 0.007, 1, 0, 160, "#e8842a", matter="plain", hew=0, pale="#f6b060")
    eyes = []
    for s in (-1, 1):
        p, f = blob((0.265, 0.54, 0.05 + s * 0.042), (0.013, 0.014, 0.009), 8, 6)
        eyes.append(worn(p, f, seed + 2, 0.004, 1, 0, 60, "#1a1414", matter="plain", hew=0, pale="#1a1414"))
    return [body, beak, *eyes]


def bird_cage(seed):
    """Round, its bars run together at the top, with a ring to carry it by."""
    wide, bars, shoulder, top = 0.3, 14, 0.36, 0.56
    at = lambda a, y, r=wide: (math.cos(a) * r, y, math.sin(a) * r)
    out = [turned([(wide + 0.02, 0), (wide + 0.03, 0.02), (wide + 0.02, 0.045)], 24, seed, "#7c5a3c", "wood", 260, voxel=0.011)]
    for i in range(bars):
        a = i / bars * 2 * math.pi + 0.1
        # Two of them were bent apart by a neck.
        bent = 0.1 * (1 if i == 0 else -1 if i == bars - 1 else 0)
        out.append(rope([at(a, 0.03), at(a + bent, 0.2), at(a + bent * 0.4, shoulder), at(a, 0.47, wide * 0.72), at(a, top, 0.03)], 0.0095, "#d8c08a", seed + i, twist=0, matter="iron", steps=11, around=5))
    for y, r in ((0.045, wide + 0.004), (shoulder, wide + 0.006)):
        q = strap([at(a, y, r) for a in np.linspace(0, 2 * math.pi, 27)], [at(a, 0, 1) for a in np.linspace(0, 2 * math.pi, 27)], 0.026, 0.008, "#c8aa6c", seed + 30, dent=0.002)
        q.ends = None
        out.append(q)
    out.append(turned([(0.045, 0), (0.05, 0.015), (0.02, 0.04)], 10, seed + 40, GOLD, "iron", 90, GOLD_PALE).put((0, top - 0.01, 0)))
    ring = rope([(math.sin(t) * 0.05, top + 0.075 - math.cos(t) * 0.05, 0) for t in np.linspace(0, 2 * math.pi, 11)], 0.01, "#d8c08a", seed + 41, twist=0, matter="iron", steps=14, around=5)
    ring.ends = None
    return out + [ring] + group(goose(seed + 50), (0.055, 0.04, 0))


# --- the rest of somebody's parlour --------------------------------------------------

def clock(seed):
    """A long-case clock, 1.42 high, on its foot at the origin, its face to +z."""
    dark, light = "#6b4128", "#8a5836"
    out = [block_(0.44, 0.3, 0.28, seed, dark, tris=420), block_(0.48, 0.05, 0.31, seed + 1, light),
           block_(0.31, 0.62, 0.21, seed + 2, dark, tris=420).put((0, 0.29, 0)), block_(0.4, 0.045, 0.27, seed + 3, light).put((0, 0.285, 0)),
           block_(0.4, 0.04, 0.27, seed + 4, light).put((0, 0.89, 0))]
    # The hood, round at its top.
    n = 11
    arch = [(-0.21, 0), (0.21, 0)] + [(math.cos(a) * 0.21, 0.32 + math.sin(a) * 0.13) for a in np.linspace(0, math.pi, n)]
    p, f = prism(arch, 0.25)
    out.append(worn(p, f, seed + 5, 0.011, 3, 0.002, 520, light).put((0, 0.92, 0)))
    for x in (-0.1, 0, 0.1):
        out.append(turned([(0.02, 0), (0.03, 0.02), (0.022, 0.05), (0.006, 0.07)], 9, seed + 6, GOLD, "iron", 70, GOLD_PALE).put((x * 1.9, 1.36 - abs(x) * 0.95 if x else 1.36, 0.02)))
    # Its face: pale, for it is what one sees of it.
    dial = lambda r, z, color, matter="plain", tris=150, pale="#fff8e4": turned([(r, 0), (r, 0.014)], 28, seed + 7, color, matter, tris, pale).put((0, 0, 0), (math.pi / 2, 0, 0)).put((0, 1.17, z))
    out += [dial(0.168, 0.118, GOLD, "iron", 200, GOLD_PALE), dial(0.145, 0.124, "#f3e8c8")]
    for i in range(12):
        a, long = i * math.pi / 6, 0.034 if i % 3 == 0 else 0.018
        out.append(mark((math.sin(a) * 0.118, 1.17 + math.cos(a) * 0.118, 0.1395), -a, 0.012, long, "#2a1e1c"))
    out += [mark((0.028, 1.2, 0.141), -0.75, 0.016, 0.085, "#1c1414"), mark((-0.02, 1.215, 0.142), 0.4, 0.012, 0.11, "#1c1414")]
    # A glazed door, and what swings behind it.
    out.append(mark((0, 0.6, 0.107), 0, 0.19, 0.46, "#241a1c"))
    for x in (-0.1, 0.1):
        out.append(mark((x, 0.6, 0.11), 0, 0.02, 0.5, "#b98a4a"))
    for y in (0.36, 0.84):
        out.append(mark((0, y, 0.11), 0, 0.2, 0.02, "#b98a4a"))
    out.append(mark((0.012, 0.68, 0.111), 0.05, 0.012, 0.28, GOLD))
    bob = turned([(0.056, 0), (0.05, 0.012), (0.02, 0.016)], 16, seed + 8, "#e6b850", "iron", 90, GOLD_PALE)
    out.append(bob.put((0, 0, 0), (math.pi / 2, 0, 0)).put((0.02, 0.51, 0.1)))
    return out


def mark(at, spin, wide, high, color):
    """A flat strip of colour towards +z."""
    x, y = wide / 2, high / 2
    p = np.array([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], dtype=float)
    return Piece("plain", p, [(0, 1, 2), (0, 2, 3)], linear(color)).put((0, 0, 0), (0, 0, spin)).put(at)


def painting(wide, high, seed):
    """A harbour of hills in a gilt frame, its lower edge at the origin, its face to +z."""
    out = []
    rim = 0.085

    def view(u, v):
        x, y = u * 3, v
        sky = linear("#f0d8a0") + (linear("#5f9fc0") - linear("#f0d8a0")) * np.clip((v - 0.35) / 0.6, 0, 1)[:, None]
        c = over(sky, "#fff0b8", 0.09 - np.hypot((u - 0.7) * wide / high, v - 0.72), 0.025)
        c = over(c, "#5c8078", 0.42 + 0.1 * np.sin(x * 2.1 + 0.6) + 0.03 * np.sin(x * 6) - y, 0.03)
        c = over(c, "#4d6a34", 0.22 + 0.1 * np.sin(x * 1.4 + 2.6) - y, 0.03)
        c = over(c, "#e8dcc0", np.minimum(0.055 - np.abs(u - 0.3), 0.11 - np.abs(v - 0.31)), 0.02)
        return over(c, "#8a4a34", np.minimum(0.08 - (v - 0.42) * 0.65 - np.abs(u - 0.3), v - 0.41), 0.02)

    x0, y0 = wide / 2 - rim * 0.7, rim * 0.7
    out.append(sheet_(49, 37, lambda u, v: np.stack([(u * 2 - 1) * x0, y0 + v * (high - 2 * y0), u * 0 + 0.012], 1), view, "plain", (0, 0, 1)))
    out.append(block_(wide - 0.04, high - 0.04, 0.022, seed, "#6d4c33", tris=60).put((0, 0.02, -0.006)))
    for i, (at, long, spin) in enumerate((((0, rim / 2, 0), wide, 0), ((0, high - rim / 2, 0), wide, math.pi), ((-wide / 2 + rim / 2, high / 2, 0), high, -math.pi / 2), ((wide / 2 - rim / 2, high / 2, 0), high, math.pi / 2))):
        h = long / 2
        p, f = prism([(-h, -rim / 2), (h, -rim / 2), (h - rim, rim / 2), (-h + rim, rim / 2)], 0.055)
        q = worn(p, f, seed + 1 + i, 0.009, 2, 0, 260, GOLD, matter="iron", hew=0.004, pale=GOLD_PALE)
        # Carved leaves, by light and shade.
        q.color = q.color * (1 + 0.35 * np.sin(q.p[:, :1] * 95) * (np.abs(q.p[:, 1:2]) < rim * 0.3))
        out.append(q.put((0, 0, 0), (0, 0, spin)).put(at))
    return out


def candlestick(seed, arms):
    """Gilt, for a hall: its foot at the origin."""
    out = [turned([(0.11, 0), (0.115, 0.02), (0.06, 0.05), (0.024, 0.09), (0.02, 0.17), (0.04, 0.2), (0.02, 0.23), (0.018, 0.36), (0.034, 0.39), (0.018, 0.42), (0.03, 0.47), (0.052, 0.485), (0.05, 0.5)], 14, seed, GOLD, "iron", 520, GOLD_PALE)]
    tops = [(0, 0.5)]
    for s in (-1, 1) if arms else ():
        out.append(rope([(s * 0.01, 0.38, 0), (s * 0.08, 0.33, 0), (s * 0.15, 0.35, 0), (s * 0.17, 0.43, 0)], 0.014, GOLD, seed + 2 + s, twist=0.05, matter="iron", steps=14, around=6))
        out.append(turned([(0.02, 0), (0.05, 0.02), (0.048, 0.035)], 12, seed + 5 + s, GOLD, "iron", 110, GOLD_PALE).put((s * 0.17, 0.42, 0)))
        tops.append((s * 0.17, 0.455))
    for i, (x, y) in enumerate(tops):
        out.append(turned([(0.024, 0), (0.024, 0.1 - i * 0.02), (0.016, 0.12 - i * 0.02)], 9, seed + 9 + i, "#efe3c4", "plain", 70, "#fff8e4").put((x, y - 0.008, 0)))
    return out


def stolen_goods(seed=5700):
    """Half the market's missing goods against a wall: a clock, a painting, carpets, candlesticks, and a goose that minds."""
    out = []
    add = lambda pieces, at, rot=(0, 0, 0): out.extend(laid(pieces, at, rot, list(out)))
    blue, green, plum = woven("#2f4f80", "#c99a48", "#d8c090"), woven("#2f6a5c", "#d8b468", "#8a4a3a"), woven("#6a3a62", "#d0a050", "#c8b890")
    add(painting(0.98, 0.8, seed), (-0.52, 0.3, -0.46), (-0.2, 0.1, 0.03))
    add(clock(seed + 20), (0.7, 0.1, -0.5), (-0.03, -0.14, -0.035))
    box = coarse(crate(0.42, seed + 40, lying=True), 0.55)
    add(box, (0.06, 0.1, -0.12), (0, 0.12, 0))
    # Carpets on their sides, their ends to whoever comes in.
    for i, (rad, paint, x, y, z, spin) in enumerate(((0.125, green, 0.44, 0.4, 0.0, -0.07), (0.13, blue, 0.72, 0.4, 0.02, 0.05), (0.12, plum, 0.575, 0.8, 0.0, -0.02))):
        add(roll(rad, 0.86, paint, seed + 60 + i) + [tied(rad, -0.2, seed + 70 + i), tied(rad, 0.2, seed + 75 + i)], (x, y, z), (0, spin, 0))
    add(bird_cage(seed + 80), (0.05, 1.2, -0.12), (0, -0.55, 0))
    add(unrolled(0.095, 0.62, 0.42, blue, seed + 140), (-0.5, 0.2, 0.18), (0, 0.16, 0))
    add(candlestick(seed + 160, True), (-0.86, 0.4, -0.12), (0, 0.25, 0))
    add(candlestick(seed + 180, False), (-0.12, 0.3, 0.42), (math.pi / 2 - 0.12, 0.0, 1.9))
    return out


# --- a table set by thieves -----------------------------------------------------------

def bowl(seed, color, soup):
    out = [turned([(0.05, 0), (0.06, 0.012), (0.105, 0.05), (0.125, 0.09), (0.115, 0.094), (0.1, 0.07)], 18, seed, color, "wood" if seed % 2 else "plain", 260, "#d8bc90")]
    out.append(turned([(0.104, 0), (0.1, 0.008)], 16, seed + 1, soup, "plain", 60, soup, hew=0.003).put((0, 0.07, 0)))
    return out


def loaf(seed):
    """Round and high, cut across, and one slice lying before it."""
    crust = lambda q: np.abs(q[:, 0]) * 0
    p, f = blob((0, 0.075, 0), (0.19, 0.095, 0.115), 24, 14)
    p = [(min(x, 0.09), max(y, 0.0), z) for x, y, z in p]
    out = worn(p, f, seed, 0.009, 1, 0, 620, "#b06a2c", matter="plain", hew=0.004, pale="#e0a860")
    q = out.p
    # Scored before it was baked; pale where it was cut.
    cut = (np.abs(((q[:, 0] + q[:, 2] * 0.35) * 13) % 1 - 0.5) < 0.13) & (q[:, 1] > 0.11)
    out.color = np.where(cut[:, None], linear("#f0d49c"), out.color)
    out.color = np.where((q[:, 0] > 0.083)[:, None], linear("#f4e2b8"), out.color)
    p, f = blob((0, 0, 0), (0.105, 0.012, 0.09), 18, 6)
    slice_ = worn(p, f, seed + 1, 0.007, 1, 0, 150, "#f0dcae", matter="plain", hew=0.002, pale="#c88c48")
    return [out, slice_.put((0.2, 0.013, 0.03), (0, 0.4, 0.05))]


def jug(seed):
    out = [turned([(0.075, 0), (0.085, 0.015), (0.118, 0.1), (0.108, 0.18), (0.062, 0.25), (0.06, 0.29), (0.078, 0.32), (0.066, 0.322), (0.05, 0.28)], 20, seed, "#4a7a8c", "plain", 560, "#a8d0d4")]
    q = out[0]
    band = (q.p[:, 1] > 0.14) & (q.p[:, 1] < 0.17)
    q.color = np.where(band[:, None], linear("#e8dcb8"), q.color)
    out.append(rope([(0.06, 0.27, 0), (0.13, 0.285, 0), (0.165, 0.22, 0), (0.15, 0.14, 0), (0.108, 0.1, 0)], 0.016, "#4a7a8c", seed + 2, twist=0, matter="plain", steps=16, around=7))
    return out


def cheese(seed):
    """A round with a quarter gone."""
    a = np.linspace(0.75, 0.75 + 1.5 * math.pi, 20)
    p, f = prism([(0, 0)] + [(math.cos(t) * 0.13, math.sin(t) * 0.13) for t in a], 0.09)
    q = worn(p, f, seed, 0.008, 2, 0, 300, "#eebf4a", matter="plain", hew=0.002, pale="#fbe494")
    far = np.hypot(q.p[:, 0], q.p[:, 1])
    q.color = np.where((far > 0.12)[:, None], linear("#a8502c"), q.color)
    return [q.put((0, 0.045, 0), (-math.pi / 2, 0, 0))]


def stuck_knife(seed, long=0.2):
    """Its point is in the wood at the origin; it stands."""
    x = 0.021
    p, f = prism([(0, -0.03), (x, 0.05), (x, long), (-x * 0.7, long), (-x * 0.7, 0.03)], 0.007)
    blade = worn(p, f, seed, 0.0042, 1, 0, 90, "#c8d0d6", matter="iron", hew=0, pale="#ffffff")
    guard = block_(0.075, 0.018, 0.026, seed + 1, "#8a7450", "iron", 40, 0.006).put((0, long, 0))
    grip = turned([(0.017, 0), (0.021, 0.05), (0.018, 0.1), (0.024, 0.115)], 9, seed + 2, "#5a3626", "wood", 90, "#a87a50").put((0, long + 0.016, 0))
    return [blade, guard, grip]


def set_table(seed=5800):
    """The table of whoever took it all: bread, bowls, a jug, and knives left standing in the wood."""
    out = table()
    top = 0.718
    on = lambda pieces, x, z, spin=0.0, tilt=(0, 0), up=0.0: out.extend(group(pieces, (x, top + up, z), (tilt[0], spin, tilt[1])))
    on(loaf(seed), -0.12, -0.13, 0.3)
    on(jug(seed + 10), 0.36, -0.2, 0.5)
    on(cheese(seed + 20), -0.5, -0.2, 0.9)
    on(bowl(seed + 31, "#8a5c38", "#b8622a"), -0.44, 0.19)
    on(bowl(seed + 40, "#c8b48c", "#8a9a44"), 0.05, 0.22)
    on(bowl(seed + 51, "#7a5236", "#b8622a"), 0.5, 0.16, 1.0)
    # A spoon left in one of them.
    out.append(peg((0, 0, 0), 0.2, seed + 55).put((0, 0, 0), (-0.75, 0, 0)).put((0.07, top + 0.05, 0.2), (0, 0.7, 0)))
    on(stuck_knife(seed + 60), -0.2, 0.23, 0.4, (0.14, 0.2))
    on(stuck_knife(seed + 70, 0.17), 0.26, 0.05, 1.4, (-0.12, -0.26))
    on(stuck_knife(seed + 80, 0.23), -0.29, 0.05, -0.3, (0.05, -0.1))
    return out


# --- grain ------------------------------------------------------------------------

def grain_sack(seed, color, long=0.66, high=0.25, deep=0.4):
    """A full sack lying along x, its middle at the origin, its tied neck to +x."""
    n, m = 34, 25
    p, f = [], []
    for j in range(m):
        t = j / (m - 1)
        x = (t - 0.5) * long
        # Square at its foot, drawn together at its neck, a ruff behind the cord.
        foot = min(1, (t / 0.13) ** 0.45) if t < 0.13 else 1
        neck = 1 if t < 0.72 else 1 - 0.8 * ((t - 0.72) / 0.18) ** 1.4 if t < 0.9 else 0.2 + 0.28 * ((t - 0.9) / 0.1) ** 0.7
        k = max(0.05, foot * neck)
        for i in range(n):
            a = i / n * 2 * math.pi
            c, s = math.cos(a), math.sin(a)
            fold = 1 + 0.2 * (1 - k) * math.sin(a * 7 + 1) * (t > 0.6)
            p.append((x, math.copysign(abs(s) ** 0.75, s) * high / 2 * k * fold, math.copysign(abs(c) ** 0.7, c) * deep / 2 * k * fold))
    f = [list(range(n)), list(range((m - 1) * n, m * n))[::-1]] + [[j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n] for j in range(m - 1) for i in range(n)]
    q = np.array(p)
    q = q * (1 + noise(q * 4 + seed, seed)[:, None] * 0.1)
    # The grain has settled to one side.
    q[:, 1] -= 0.05 * high * np.cos(q[:, 0] / long * 5)
    out = worn(q, f, seed, 0.013, 4, 0, 1500, color, matter="cloth", hew=0.003, pale="#f0d8b4")
    crease = noise(out.p * [9, 22, 14], seed + 3)
    out.color = out.color * (1 - np.clip(crease, 0, 1) * 0.4)[:, None]
    cord = rope([(long * 0.4, math.sin(a) * high * 0.125, math.cos(a) * deep * 0.125) for a in np.linspace(0, 2 * math.pi, 11)], 0.014, "#6a4c2e", seed + 5, steps=20, around=6)
    cord.ends = None
    return [out, cord]


def spilled(seed, high, wide, deep):
    """A heap of grain at the origin, run out over the floor: a cone with a soft foot."""
    n, k = 40, 15
    r_, w_ = (q.ravel() for q in np.meshgrid(np.linspace(0, 1, k), np.linspace(0, 2 * math.pi, n), indexing="ij"))
    lobe = 1 + 0.12 * np.sin(w_ * 3 + 1) + 0.07 * np.sin(w_ * 5)
    x, z = np.cos(w_) * r_ * wide * lobe, np.sin(w_) * r_ * deep * lobe
    y = high * np.clip(1 - r_, 0, 1) ** 1.25 + 0.004
    p = np.stack([x, y, z], 1)
    fine = noise(p * 70, seed)
    p[:, 1] += np.clip(fine, 0, 1) * 0.014 * (1 - r_ * 0.5) * (r_ < 0.97)
    tri = grid(k, n)
    if smooth_normals(p, tri)[:, 1].mean() < 0:
        tri = tri[:, ::-1]
    c = linear("#e2ab3e") * (1 + noise(p * 110, seed + 1)[:, None] * 0.5)
    return Piece("plain", p, tri, c)


def grains(seed, count, at, spread):
    """Single grains round the heap, big enough to be seen."""
    r = np.random.default_rng(seed)
    p, tri = [], []
    for i in range(count):
        a, far = r.uniform(0, 2 * math.pi), r.uniform(0.75, 1.35)
        c = np.array([at[0] + math.cos(a) * spread[0] * far, 0.009, at[2] + math.sin(a) * spread[1] * far])
        w = r.uniform(0, math.pi)
        along, side = np.array([math.cos(w), 0, math.sin(w)]) * 0.022, np.array([-math.sin(w), 0, math.cos(w)]) * 0.01
        o = len(p)
        p += [c - along, c + side, c + along, c - side, c + [0, 0.012, 0]]
        tri += [(o, o + 1, o + 4), (o + 1, o + 2, o + 4), (o + 2, o + 3, o + 4), (o + 3, o, o + 4)]
    q = Piece("plain", p, tri, linear("#e8b84c"))
    if smooth_normals(q.p, q.tri)[:, 1].mean() < 0:
        q.tri = q.tri[:, ::-1]
        q.n = smooth_normals(q.p, q.tri)
    return q


def grain_sacks(seed=5900):
    """A wall of sacks, one slit open: the grain has run down over the others to the floor."""
    out = []
    add = lambda pieces, at, rot=(0, 0, 0): out.extend(laid(pieces, at, rot, list(out)))
    # Warm, for by torchlight a grey beige turns to moss.
    a, b, c, d = "#c99a6c", "#b58660", "#dcb48a", "#a67a58"
    # The bottom row, crosswise and close; the next ones in the gaps.
    add(grain_sack(seed, a, 0.8, 0.31, 0.5), (-0.56, 0.4, -0.34), (0, math.pi - 0.06, 0))
    add(grain_sack(seed + 10, b, 0.8, 0.31, 0.5), (0.1, 0.4, -0.38), (0, 0.08, 0))
    add(grain_sack(seed + 20, c, 0.8, 0.31, 0.5), (0.62, 0.4, -0.3), (0, -0.05, 0))
    add(grain_sack(seed + 30, d, 0.78, 0.29, 0.48), (-0.32, 0.9, -0.36), (0, 0.1, 0.03))
    add(grain_sack(seed + 40, a, 0.78, 0.3, 0.48), (0.36, 0.9, -0.36), (0, math.pi + 0.05, -0.02))
    add(grain_sack(seed + 50, c, 0.74, 0.28, 0.46), (0.0, 1.4, -0.38), (0, 0.16, 0.05))
    # Before them one that stands, one that lies, and on that the one that was slit.
    add(grain_sack(seed + 60, c, 0.72, 0.4, 0.4), (-0.7, 0.6, 0.2), (0, 0.4, math.pi / 2 - 0.1))
    add(grain_sack(seed + 65, b, 0.76, 0.3, 0.44), (0.4, 0.5, 0.12), (0, math.pi + 0.12, 0))
    slit = grain_sack(seed + 70, "#d8ae82", 0.74, 0.36, 0.46)
    add(slit, (0.4, 0.9, 0.1), (0.08, -0.1, -0.03))
    q = out[-2]
    lo, hi = q.p.min(0), q.p.max(0)
    x, y = (lo[0] + hi[0]) / 2 - 0.04, (lo[1] + hi[1]) / 2
    front = q.p[(np.abs(q.p[:, 0] - x) < 0.05) & (np.abs(q.p[:, 1] - y) < 0.05)][:, 2].max()
    # The slit gapes: dark at its rim, bright with grain within.
    lips = [(u * 0.15, math.sin((u + 1) / 2 * math.pi) * 0.05) for u in np.linspace(-1, 1, 13)]
    for size, color, off in ((1.25, "#4a3826", 0.004), (1.0, "#e6b044", 0.012)):
        ring = [(p[0] * size, p[1] * size) for p in lips] + [(p[0] * size, -p[1] * size) for p in lips[-2:0:-1]]
        pts = np.array([(0, 0)] + ring)
        # It lies on the sack's round side.
        zz = np.array([near_front(q, x + u, y + v, front) for u, v in pts])
        p = np.stack([x + pts[:, 0], y + pts[:, 1], zz + off], 1)
        m = len(ring)
        tri = np.array([(0, i + 1, (i + 1) % m + 1) for i in range(m)])
        if smooth_normals(p, tri)[:, 2].mean() < 0:
            tri = tri[:, ::-1]
        out.append(Piece("plain", p, tri, linear(color)))
    # What runs out of it, down to its heap.
    heap = np.array([x, 0, front + 0.2])
    s = 14
    u_, v_ = (w.ravel() for w in np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, s), indexing="ij"))
    # Broad where it wells out, thin where it falls, broad again on its heap.
    half = (0.034 + 0.06 * (1 - v_) ** 3 + 0.07 * v_**5) * (1 + 0.12 * np.sin(v_ * 11))
    p = np.stack([x + (u_ * 2 - 1) * half, y - 0.01 - v_**1.4 * (y - 0.13), front + 0.01 + np.sqrt(v_) * 0.15 + 0.035 * np.sin(u_ * math.pi)], 1)
    tri = grid(9, s)
    if smooth_normals(p, tri)[:, 2].mean() < 0:
        tri = tri[:, ::-1]
    streaks = 1 + 0.3 * np.sin(u_ * 40) * (0.5 + noise(p * 60, 3))
    out.append(Piece("plain", p, tri, linear("#f6c65c") * streaks[:, None]))
    out.append(spilled(seed + 90, 0.27, 0.56, 0.4).put(heap - [0, 0, 0.04]))
    out.append(grains(seed + 91, 46, heap, (0.5, 0.36)))
    return out


def near_front(q, x, y, other):
    """How far to the front a sack reaches at a height."""
    d = np.hypot(q.p[:, 0] - x, q.p[:, 1] - y)
    close = (d < 0.05) & (q.n[:, 2] > 0.1)
    return q.p[close][:, 2].max() if close.any() else other


# --- what the kitchen hangs up -------------------------------------------------------

def ham(seed, s=1.0):
    """Hung by its shank: the origin is where the cord holds it, the rest is below."""
    parts = [blob((0, -0.36 * s, 0), (0.15 * s, 0.19 * s, 0.115 * s), 18, 12), blob((0.02 * s, -0.24 * s, 0), (0.1 * s, 0.17 * s, 0.085 * s), 14, 10), blob((0, -0.1 * s, 0), (0.042 * s, 0.13 * s, 0.042 * s), 10, 8)]
    p, f = melted(parts)
    q = worn(p, f, seed, 0.012, 2, 0, 700, "#a8583a", matter="plain", hew=0.004, pale="#e0a07a")
    # Rind on its back, a broad cut face with its fat round it.
    y, x, z = q.p[:, 1] / s, q.p[:, 0] / s, q.p[:, 2] / s
    c = over(q.color, "#f0d2a8", 0.02 - np.abs(y + 0.2 + x * 0.3), 0.02)
    cut = np.hypot(x, (y + 0.37) * 0.85)
    c = np.where((z > 0.05)[:, None], over(over(c, "#f2dcb8", 0.115 - cut, 0.02), "#c86a54", 0.085 - cut, 0.02), c)
    q.color = c
    bone = turned([(0.02 * s, 0), (0.026 * s, 0.03 * s), (0.02 * s, 0.05 * s)], 8, seed + 1, "#eadfc4", tris=50).put((0, -0.02 * s, 0))
    return [q, bone]


def sausages(a, b, count, sag, seed):
    """A string of them from one hook to another."""
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    t = np.linspace(0, 1, count * 4 + 1)
    p = a + (b - a) * t[:, None] + np.stack([t * 0, -sag * 4 * t * (1 - t), t * 0], 1)
    out = []
    for i in range(count):
        own = p[i * 4:i * 4 + 5]
        q = rope(own, 0.043, "#b4603a" if i % 2 else "#9c4c30", seed + i, twist=0, matter="plain", steps=9, around=8)
        # Fat in the middle, tied off at both ends.
        k = np.clip(((q.p - own[0]) @ (own[-1] - own[0])) / ((own[-1] - own[0]) @ (own[-1] - own[0])), 0, 1)
        line_ = np.stack([np.interp(k, np.linspace(0, 1, 5), own[:, j]) for j in range(3)], 1)
        q.p = line_ + (q.p - line_) * (0.25 + 0.85 * np.sin(np.pi * np.clip(k, 0.0, 1)) ** 0.45)[:, None]
        q.n = smooth_normals(q.p, q.tri)
        out.append(q)
    return out


def garlic(seed):
    """A braid of white heads, its top at the origin."""
    out = [rope([(0, 0, 0), (0.01, -0.3, 0), (0, -0.58, 0)], 0.022, "#c8b078", seed, steps=16, around=6)]
    for i in range(9):
        a, y = i * 2.3, -0.12 - i * 0.052
        s = 0.052 + (i % 3) * 0.005
        out.append(turned([(0.012, 0), (s, s * 0.6), (s * 0.95, s * 1.1), (s * 0.35, s * 1.75), (0.008, s * 2.3)], 9, seed + i, "#efe6d6", tris=70, pale="#fffaf0", hew=0.003).put((math.cos(a) * 0.043, y - s, abs(math.sin(a)) * 0.05 + 0.012), (0.2, a, 0.25 * math.cos(a))))
    return out


def copper_pot(seed, s=1.0):
    """Hung by its handle, open side to the wall: the origin is the ring in its handle."""
    pan = turned([(0.1, 0), (0.15, 0.015), (0.17, 0.05), (0.172, 0.14), (0.185, 0.15), (0.16, 0.146), (0.15, 0.05)], 20, seed, "#b87848", "iron", 260, "#f8d0a0").put((0, 0, 0), (-math.pi / 2, 0, 0)).put((0, -0.42 * s, 0.09))
    # Soot, but for the ring one scours.
    far = np.hypot(pan.p[:, 0], pan.p[:, 1] + 0.42 * s)
    pan.color = pan.color * (1 - 0.6 * np.clip((0.11 - far) / 0.03, 0, 1))[:, None]
    grip = strap([(0, -0.01, 0.0), (0, -0.13, 0.0), (0, -0.27, 0.0)], [(0, 0, 1)] * 3, 0.034, 0.014, "#8a7a72", seed + 1)
    return [pan.put((0, 0, 0)), grip]


def hanging_stores(seed=6000):
    """A rack against the wall, everything of the thieves' that must not lie where the rats are."""
    dark, light = "#7a5236", "#94683f"
    out = []
    high = 1.74
    for s in (-1, 1):
        x = s * 0.68
        out.append(block_(0.11, high + 0.12, 0.11, seed + s, dark, tris=260).put((x, 0.03, -0.42)))
        out.append(block_(0.13, 0.09, 0.62, seed + 3 + s, light, tris=160).put((x, 0, -0.36)))
        # A brace from the post to the beam.
        out.append(block_(0.07, 0.42, 0.06, seed + 6 + s, light, tris=110).put((0, 0, 0), (0, 0, s * math.pi / 4)).put((s * 0.68, high - 0.33, -0.42)))
    out.append(block_(1.66, 0.12, 0.12, seed + 10, light, tris=380).put((0, high - 0.05, -0.38)))
    out.append(block_(1.4, 0.075, 0.1, seed + 11, dark, tris=200).put((0, 0.42, -0.42)))
    front = -0.29
    hook = lambda x, y=high: rope([(x, y + 0.08, -0.36), (x, y + 0.085, front + 0.01), (x, y + 0.03, front + 0.03), (x, y - 0.03, front + 0.02), (x, y - 0.045, front - 0.01)], 0.011, "#a59c9a", seed + 20 + int(x * 100), twist=0, matter="iron", steps=9, around=5)

    def hang(x, long, pieces, spin=0.0, tilt=0.0):
        out.append(hook(x))
        out.append(rope([(x, high - 0.03, front), (x, high - 0.04 - long, front)], 0.01, ROPE, seed + 40 + int(x * 100), steps=5, around=5))
        out.extend(group(pieces, (x, high - 0.03 - long, front), (0, spin, tilt)))

    hang(-0.5, 0.1, ham(seed + 100, 1.25), 0.1, 0.05)
    hang(-0.23, 0.05, garlic(seed + 120))
    hang(0.54, 0.05, ham(seed + 110, 0.9), -0.2, -0.05)
    hang(0.29, 0.06, copper_pot(seed + 130), -0.08)
    # The sausages go from hook to hook before everything else.
    out.append(hook(-0.1))
    out.append(hook(0.08))
    out.extend(sausages((-0.1, high - 0.04, front + 0.03), (0.08, high - 0.04, front + 0.03), 7, 0.72, seed + 150))
    # What stands below: a crock with a cloth on it, and a barrel's worth of cabbages.
    crock = turned([(0.12, 0), (0.16, 0.02), (0.19, 0.16), (0.15, 0.3), (0.17, 0.34), (0.13, 0.35)], 18, seed + 160, "#a8794c", tris=280, pale="#e8c89c")
    crock.color = over(crock.color, "#e8dcc0", 0.03 - np.abs(crock.p[:, 1] - 0.2), 0.02)
    out.append(crock.put((-0.38, 0, -0.2)))
    for i, (x, y, z, rad) in enumerate(((0.12, 0, -0.18, 0.15), (0.42, 0, -0.2, 0.16), (0.27, 0.215, -0.2, 0.14))):
        p, f = blob((0, rad * 0.92, 0), (rad, rad * 0.92, rad), 16, 11)
        q = worn(p, f, seed + 170 + i, 0.014, 1, 0, 260, "#7f9c50", matter="plain", hew=0.012, pale="#d0dc9c")
        leaf = np.sin(np.arctan2(q.p[:, 0], q.p[:, 2]) * 3 + q.p[:, 1] * 9 + i)
        q.color = over(q.color, "#c4d490", 0.12 - np.abs(leaf), 0.2)
        out.append(q.put((x, y, z)))
    return out


# --- the rat keeper's ---------------------------------------------------------------

def rat(seed, coat="#7d706c"):
    """Sitting up, its nose to +z, on its hind feet at the origin."""
    p, f = melted([blob((0, 0.1, -0.05), (0.085, 0.1, 0.115), 16, 11), blob((0, 0.155, 0.055), (0.06, 0.066, 0.075), 14, 10), blob((0, 0.15, 0.125), (0.03, 0.03, 0.05), 10, 8)])
    body = worn(p, f, seed, 0.012, 1, 0, 420, coat, matter="plain", hew=0.006, pale="#c0b0a8")
    body.color = over(body.color, "#e8a898", body.p[:, 2] - 0.158, 0.014)
    out = [body]
    for s in (-1, 1):
        p, f = blob((s * 0.05, 0.22, 0.035), (0.034, 0.038, 0.012), 10, 7)
        out.append(worn(p, f, seed + 1, 0.007, 1, 0, 60, "#dc9c90", matter="plain", hew=0, pale="#f0bcb0"))
        p, f = blob((s * 0.036, 0.178, 0.105), (0.012, 0.013, 0.011), 8, 6)
        out.append(worn(p, f, seed + 2, 0.004, 1, 0, 40, "#120c0c", matter="plain", hew=0, pale="#120c0c"))
    out.append(rope([(0, 0.05, -0.14), (0.06, 0.02, -0.2), (0.16, 0.014, -0.17), (0.21, 0.014, -0.06), (0.19, 0.014, 0.03)], 0.012, "#d89888", seed + 3, twist=0, matter="plain", steps=13, around=5))
    return out


def wicker(seed, wide=0.44, high=0.4, deep=0.4, open_=False):
    """A cage of withes with a door to +z, its foot at the origin. The withes go through one another."""
    r = np.random.default_rng(seed)
    # Pale, for withes are thin and their shadows many.
    pale, dark = "#f4d294", "#d4a868"
    x, z = wide / 2, deep / 2
    out = [block_(wide + 0.03, 0.035, deep + 0.03, seed, "#a87a4c", tris=80)]
    # Round at its corners.
    round_ = lambda a: np.array([math.copysign(abs(math.cos(a)) ** 0.5, math.cos(a)) * x, 0, math.copysign(abs(math.sin(a)) ** 0.5, math.sin(a)) * z])
    door = lambda a: math.sin(a) > 0 and abs(round_(a)[0]) < x * 0.62
    n = 18
    for i in range(n):
        a = (i + 0.5) / n * 2 * math.pi
        foot = round_(a)
        if door(a):
            continue
        out.append(rope([foot + [0, 0.02, 0], foot * 1.03 + [r.normal() * 0.006, high * 0.55, 0], foot + [0, high, 0]], 0.0115, pale if i % 3 else dark, seed + i, twist=0, matter="wood", steps=4, around=5))
    # Bands woven round: pale, for they are what one sees.
    for y, thick in ((0.07, 0.022), (high * 0.5, 0.017), (high - 0.01, 0.026)):
        a = np.linspace(0, 2 * math.pi, 41)
        if y == high * 0.5:
            a = np.linspace(math.radians(127), math.radians(413), 33)
        # Two over one another, in and out by turns.
        for up in (-1, 1):
            q = rope([round_(t) * (1.02 + 0.03 * up * (-1) ** k) + [0, y + up * thick * 0.55, 0] for k, t in enumerate(a)], thick * 0.72, pale if up > 0 else "#e0b878", seed + 30 + up, twist=0, matter="wood", steps=len(a), around=5)
            q.ends = None
            out.append(q)
    # The lid, a mat of them, and a loop to carry it by.
    for i, k in enumerate(np.linspace(-0.8, 0.8, 7)):
        w = x * (1 - abs(k) ** 4 * 0.3)
        out.append(rope([(-w, high, k * z), (0, high + 0.035 * (1 - k * k), k * z), (w, high, k * z)], 0.014, pale if i % 2 else dark, seed + 40 + i, twist=0, matter="wood", steps=5, around=5))
    for i, k in enumerate(np.linspace(-0.7, 0.7, 5)):
        w = z * (1 - abs(k) ** 4 * 0.3)
        out.append(rope([(k * x, high, -w), (k * x, high + 0.035 * (1 - k * k) + 0.008, 0), (k * x, high, w)], 0.014, dark if i % 2 else pale, seed + 50 + i, twist=0, matter="wood", steps=5, around=5))
    # The door: a frame, four withes, tied at its left with cord.
    dx, lo, hi = x * 0.66, 0.05, high - 0.04
    leaf = [rope([(-dx, lo, 0), (-dx, hi, 0), (dx, hi, 0), (dx, lo, 0), (-dx, lo, 0)], 0.017, pale, seed + 60, twist=0, matter="wood", steps=17, around=5)]
    leaf[0].ends = None
    for i, k in enumerate((-0.45, 0, 0.45)):
        leaf.append(rope([(k * dx, lo, 0), (k * dx, hi, 0)], 0.011, dark, seed + 61 + i, twist=0, matter="wood", steps=3, around=5))
    leaf.append(rope([(-dx, high * 0.5, 0), (dx, high * 0.5, 0)], 0.011, dark, seed + 65, twist=0, matter="wood", steps=3, around=5))
    out += [q.put((dx, 0, 0)).put((-dx, 0, z * 1.03), (0, -1.9 if open_ else 0, 0)) for q in leaf]
    return out


def rat_cages(seed=6200):
    """Small cages of wicker, one of them open and nobody in it; a bowl of scraps for whoever comes back."""
    out = []
    add = lambda pieces, at, rot=(0, 0, 0): out.extend(laid(pieces, at, rot, list(out)))
    out.extend(group(wicker(seed, 0.5, 0.42, 0.42) + group(rat(seed + 200), (0.02, 0.035, 0.02), (0, 0.25, 0), 1.25), (-0.3, 0, -0.3), (0, 0.1, 0)))
    out.extend(group(wicker(seed + 300, 0.5, 0.42, 0.42, open_=True), (0.31, 0, -0.26), (0, -0.14, 0)))
    add(wicker(seed + 600, 0.48, 0.38, 0.4) + group(rat(seed + 800, "#a89a90"), (0, 0.035, 0.02), (0, -0.3, 0), 1.2), (-0.12, 0.8, -0.3), (0, -0.12, 0))
    # A rat that knows where it is well off.
    out.extend(group(rat(seed + 850, "#5e5350"), (0.02, 0, 0.36), (0, -1.2, 0), 1.25))
    out.extend(group(bowl(seed + 901, "#8a5c38", "#a8803c"), (-0.32, 0, 0.32), scale=1.35))
    for i, (x, z, c, a) in enumerate(((-0.35, 0.3, "#e8dcb4", 0.4), (-0.27, 0.35, "#d08a3c", 1.9), (-0.3, 0.26, "#8fa050", 2.8))):
        out.append(block_(0.1, 0.045, 0.05, seed + 910 + i, c, "plain", 40, 0.009, "#f8ecc8").put((x, 0.1, z), (0.25, a, 0.2)))
    return out


# --- a doorway that was walled up --------------------------------------------------------

def brick(seed, long=0.29):
    r = np.random.default_rng(seed)
    x, y = long / 2, 0.058
    j = lambda: r.uniform(-0.009, 0.009)
    p, f = prism([(-x + j(), -y + j()), (x + j(), -y + j()), (x + j(), y + j()), (-x + j(), y + j())], 0.17)
    return worn(p, f, seed, 0.016, 3, 0, 64, ("#a07250", "#8c654a", "#b08460", "#806048")[int(r.integers(4))], matter="stone", hew=0.004, pale="#dcb48c")


def broken_wall(seed=6400):
    """A doorway bricked up long ago and knocked through since, from the other side: the bricks lie on this one."""
    r = np.random.default_rng(seed)
    out = []
    back, half, spring = -0.5, 0.56, 1.36
    stones = ("#a39686", "#8f8375", "#b1a392")
    # The old doorway: jambs of big stones, and a round head of seven.
    for s in (-1, 1):
        y = 0
        for i, high in enumerate((0.5, 0.42, 0.44)):
            wide = 0.3 if i % 2 else 0.36
            q = block([(0, 0.004), (wide, 0.004), (wide, high - 0.006), (0, high - 0.006)], 0.42, seed + 20 + i + s * 5, stones[(i + s) % 3], tris=230)
            if s < 0:
                q = q.put((-wide, 0, 0))
            out.append(q.put((s * half, y, back)))
            y += high
    n = 7
    for i in range(n):
        a, b = (math.pi * (i + e) / n for e in (0.012, 0.988))
        rad = half + (0.38 if i == 3 else 0.31)
        shape = [(math.cos(a) * half, math.sin(a) * half), (math.cos(a) * rad, math.sin(a) * rad), (math.cos(b) * rad, math.sin(b) * rad), (math.cos(b) * half, math.sin(b) * half)]
        out.append(block(shape, 0.46 if i == 3 else 0.42, seed + 40 + i, stones[i % 3], tris=230).put((0, spring, back)))
    # Well before the wall of the recess, whose stones stand out.
    out.append(Piece("plain", *flat_arch(half + 0.05, spring, back - 0.11), linear("#080607")))
    # What still stands of the bricks. The hole is as somebody came through it: wide at the shoulders.
    row = 0
    while row * 0.128 < spring + half:
        y = 0.064 + row * 0.128
        reach = half if y < spring else math.sqrt(max(0, half**2 - (y - spring) ** 2))
        x = -half - (0.15 if row % 2 else 0)
        while x < half:
            mid = x + 0.15
            hole = math.hypot((mid + 0.03) / 0.37, (y - 0.92) / 0.8) + noise(np.array([[mid * 6, y * 6, 1.0]]), seed)[0] * 0.2 < 1
            lo, hi = max(x, -reach - 0.03), min(x + 0.3, reach + 0.03)
            if hi - lo > 0.09 and not hole:
                out.append(brick(seed + 100 + row * 9 + int((x + 1) * 7), hi - lo - 0.012).put(((lo + hi) / 2, y, back + r.uniform(-0.015, 0.03)), (r.normal() * 0.02, r.normal() * 0.04, 0)))
            x += 0.3
        row += 1
    # And the rest: thrown this way, thick before the hole, thin farther off.
    heap = []
    for i in range(24):
        far = r.uniform(0, 1) ** 1.3
        at = (r.normal() * (0.24 + far * 0.2), 0.9, -0.28 + far * 0.98)
        q = brick(seed + 400 + i, 0.29 if i % 4 else 0.17)
        heap.extend(laid([q], (float(np.clip(at[0], -0.75, 0.75)), at[1], at[2]), (r.choice([0, math.pi / 2]) + r.normal() * 0.15, r.uniform(0, 3.1), r.normal() * 0.12), list(heap)))
    # Mortar gone to dust under them.
    dust = spilled(seed + 500, 0.13, 0.52, 0.4).put((0, 0, -0.2))
    dust.color = linear("#8c7c6c") * (0.85 + 0.4 * noise(dust.p * 40, 9)[:, None])
    dust.matter = "stone"
    return out + heap + [dust]


def flat_arch(half, spring, z):
    """The dark behind a round-headed opening."""
    a = np.linspace(0, math.pi, 13)
    p = [(0, spring, z), (half, 0, z)] + [(math.cos(t) * half, spring + math.sin(t) * half, z) for t in a] + [(-half, 0, z)]
    n = len(p)
    return np.array(p, dtype=float), [(0, i, i % (n - 1) + 1) for i in range(1, n)]


PROPS = {
    "stolen-goods": stolen_goods,
    "set-table": set_table,
    "grain-sacks": grain_sacks,
    "hanging-stores": hanging_stores,
    "rat-cages": rat_cages,
    "broken-wall": broken_wall,
}
