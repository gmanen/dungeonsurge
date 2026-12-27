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
import goods as sold  # noqa: E402
from seen import seen  # noqa: E402
from shapes import linear, noise, rope, unit  # noqa: E402
from town import (  # noqa: E402
    BRASS, BRICK, DARK, FLOWERS, GREENS, IRON, PALE, PLANK, RUST, SLATE, STEEL, TIMBER,
    anvil, barrel, blade, boards, box_, buckler, courses, cuts, door, flat, flower_box, hatch, helmets, hewn, lantern, lathe, leaves, log, main, pick, ridge_caps, roof, sack, sagged,
    sheet, shell, sign, wall_lamp, window, with_gable, without,
)

COAL = ["#3b3540", "#46404c", "#322c38"]
ORE = ["#8d6f64", "#7c6a72", "#9a7a66"]
NOTE = ["#f4ead2", "#efe0bf", "#f8f1df"]
SMITHS = "#a8443f"


# Metal and coal by heat, from the rim to the core.
HEAT = [(0.0, "#5c1f22"), (0.16, "#a8321c"), (0.36, "#ee6a22"), (0.62, "#ffb040"), (0.85, "#ffeeb0")]
CRUST = "#4a2428"
# Ground and polished, unlike plate.
BLADE = "#929cb0"


def heated(k):
    """Colours for heats between 0 and 1."""
    at = [h for h, _ in HEAT]
    c = np.array([linear(v) for _, v in HEAT])
    return np.stack([np.interp(np.clip(k, 0, 1), at, c[:, i]) for i in range(3)], 1)


def molten(corners_, seed, facing=(0, 1, 0), crust=0.5, cell=0.06):
    """A sheet of molten metal: palest in the middle, red at the rim, with dark crust adrift on it."""
    a, b, _, d = (np.array(v, dtype=float) for v in corners_)
    wide, long = np.linalg.norm(b - a), np.linalg.norm(d - a)
    nu, nv = max(6, round(wide / cell)), max(6, round(long / cell))
    q = flat(corners_, "#ffffff", "glow", nu, nv, facing=facing)
    u, v = (g.reshape(-1) for g in np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij"))
    rim = np.minimum(np.minimum(u, 1 - u) * wide, np.minimum(v, 1 - v) * long) / (min(wide, long) / 2)
    k = 0.12 + 0.95 * rim + 0.3 * noise(q.p * 3.1, seed)
    q.color = heated(k)
    q.color[noise(q.p * 5.3, seed + 1) > crust] = linear(CRUST)
    return q


def forged(pieces, plate="#596175"):
    """What the guild made itself: clean dark steel, light along its edges, without the rust in the picture of `iron`."""
    for q in pieces:
        if q.matter != "iron":
            continue
        q.matter = "plain"
        c = q.color.mean(0)
        if c[0] > 1.5 * c[2]:
            continue
        dark = c.mean() < 0.25
        t, rest = q.tri, q.rest
        n = unit(np.cross(rest[t][:, 1] - rest[t][:, 0], rest[t][:, 2] - rest[t][:, 0]))
        if len(np.unique(np.round(np.hypot(rest[:, 0], rest[:, 2]), 4))) < 10:
            edge = (np.abs(n[:, 1]) > 0.35) & (np.abs(n[:, 1]) < 0.94)
        else:
            edge = np.abs(n).max(1) < 0.9
        color = np.where(edge[:, None], linear("#8a92a4" if dark else "#d3dae4"), linear("#3f4554" if dark else plate))
        q.p, q.n, q.rest = q.p[t].reshape(-1, 3), q.n[t].reshape(-1, 3), rest[t].reshape(-1, 3)
        q.color, q.tri = np.repeat(color, 3, axis=0), np.arange(3 * len(t)).reshape(-1, 3)
    return pieces


def horseshoe(x, y, z, seed, tilt=0.0):
    """On its nail, open below."""
    bow = [(0.115 * math.sin(a), -0.1 + 0.125 * math.cos(a), 0) for a in np.linspace(-2.55, 2.55, 11)]
    shoe = rope(bow, 0.03, "#8a92a3", seed, 0, "plain", 12, 5).put(rot=(0, 0, tilt)).put((x, y, z))
    return [shoe, log((x, y, z - 0.05), (x, y + 0.02, z + 0.07), 0.035, 0.035, IRON, seed, "iron", rough=0.0)]


def on_hook(x, y, z, rad, seed):
    """An iron hook out of a post, and the loop of leather a shield of radius `rad`, its middle at `y`, hangs by."""
    top = y + rad + 0.16
    return [log((x, top, z - 0.2), (x, top + 0.02, z + 0.14), 0.05, 0.05, IRON, seed, "iron", rough=0.0), log((x, top, z + 0.12), (x, top + 0.1, z + 0.14), 0.045, 0.045, IRON, seed + 1, "iron", rough=0.0),
            rope([(x - 0.13, y + rad - 0.06, z + 0.05), (x - 0.04, top + 0.02, z + 0.06), (x + 0.04, top + 0.02, z + 0.06), (x + 0.13, y + rad - 0.06, z + 0.05)], 0.024, "#7a4a3a", seed, 0, "plain", 10, 5)]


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


def banner(x, top, z, wide, long, color, seed, sign=None):
    """Cloth on a pole across its top, with two points below and the guild's sign on it: `sign(x, y, z)`, or a hammer in gold."""
    out = [log((x - wide / 2 - 0.18, top, z), (x + wide / 2 + 0.18, top, z), 0.09, 0.09, TIMBER[1], seed, rough=0.006)]
    q = flat([(x - wide / 2, top - long, z), (x + wide / 2, top - long, z), (x + wide / 2, top, z), (x - wide / 2, top, z)], color, "cloth", 6, 10, facing=(0, 0, 1), wash=0.08)
    t = (top - q.p[:, 1]) / long
    u = (q.p[:, 0] - x) / wide
    q.p[:, 1] -= np.where(t > 0.95, np.abs(u) * 0.9, 0)
    q.p[:, 2] += 0.09 * np.sin(u * 7 + t * 3) * t + 0.03
    q.color *= (1 + 0.12 * np.sin(u * 7 + t * 3))[:, None]
    out.append(q)
    y = top - long * 0.42
    if sign:
        return out + sign(x, y, z + 0.17)
    out.append(hewn(wide * 0.52, 0.05, wide * 0.24, BRASS, seed + 2, "iron", cut=0.02, rough=0.004).put((x, y + wide * 0.2, z + 0.16)))
    out.append(hewn(wide * 0.12, 0.05, wide * 0.62, BRASS, seed + 3, "iron", cut=0.01, rough=0.004).put((x, y - wide * 0.12, z + 0.16)))
    return out


def crest(x, y, z, s, seed):
    """The guild's sign on a round board: an anvil in brass, two hammers crossed behind it."""
    out = [lathe([(0, 0), (0.7, 0), (0.74, 0.05), (0.66, 0.1), (0, 0.1)], SMITHS, "wood", seed, 22, 0.01).put(rot=(math.pi / 2, 0, 0)),
           lathe([(0.66, 0.08), (0.76, 0.08), (0.76, 0.16), (0.66, 0.16)], BRASS, "iron", seed, 22).put(rot=(math.pi / 2, 0, 0))]
    for t in (-1, 1):
        ham = [hewn(0.08, 0.06, 1.1, PLANK[2], seed + 1 + t, "wood", cut=0.01, rough=0.004), hewn(0.36, 0.08, 0.2, STEEL, seed + 3 + t, "iron", cut=0.03, rough=0.004).put((0, 0.48, 0))]
        out += [q.put((0, 0, 0.14 + 0.03 * t), (0, 0, t * 0.75)) for q in ham]
    for w, h, y0 in ((0.78, 0.2, 0.06), (0.26, 0.2, -0.12), (0.56, 0.14, -0.28)):
        out.append(hewn(w, 0.1, h, BRASS, seed + 6, "iron", cut=0.03, rough=0.004).put((0.02, y0, 0.24)))
    out.append(lathe([(0.1, 0), (0.07, 0.12), (0, 0.26)], BRASS, "iron", seed, 8).put(rot=(0, 0, math.pi / 2)).put((-0.36, 0.08, 0.24)))
    return [scaled(q, s).put((x, y, z)) for q in out]


def scaled(q, s):
    q.p = q.p * s
    return q


def flags(x0, x1, z0, z1, seed):
    """A floor of worn slabs, its rim uneven."""
    r = np.random.default_rng(seed)
    # Dark earth in the joints, not grass.
    out = [flat([(x0 + 0.45, 0.03, z0 + 0.1), (x1 - 0.45, 0.03, z0 + 0.1), (x1 - 0.45, 0.03, z1 - 0.1), (x0 + 0.45, 0.03, z1 - 0.1)], "#6d6070", "plain", 6, 4, facing=(0, 1, 0))]
    for i, z in enumerate(np.arange(z0, z1, 0.8)):
        for a, b in zip(*(lambda c: (c, c[1:]))(cuts(r, x0 + r.uniform(-0.35, 0.35), x1 + r.uniform(-0.35, 0.35), 1.1))):
            out.append(hewn(b - a - 0.05, 0.75, 0.16, pick(r, ["#9d93a3", "#a89da8", "#8f8798"]), seed + len(out), cut=0.05, rough=0.02).put(((a + b) / 2, -0.02 + r.uniform(0, 0.02), z + 0.4)))
    return out


def bellows(x, y, z, seed, rot=(0, 0, 0), s=1.0):
    """Two boards with leather in folds between them, a nose of iron, a pole to pump with."""
    out = []
    for k, y0 in enumerate((0.0, 0.34)):
        out.append(hewn(0.62, 0.07, 1.0, PLANK[k + 1], seed + k, "wood", cut=0.02, rough=0.008, taper=0.45).put(rot=(-math.pi / 2, 0, 0)).put((0, y0, 0), (0.0 if k == 0 else -0.16, 0, 0)))
    for k in range(3):
        out.append(hewn(0.5 - 0.03 * (k % 2), 0.1, 0.84, ["#7a4a3a", "#8a5644"][k % 2], seed + 4 + k, "leather", cut=0.03, rough=0.008, taper=0.4).put(rot=(-math.pi / 2, 0, 0)).put((0, 0.08 + 0.09 * k, 0.02)))
    out.append(lathe([(0.08, 0), (0.05, 0.42), (0.0, 0.42)], IRON, "iron", seed, 8).put(rot=(-math.pi / 2, 0, 0)).put((0, 0.12, -0.46)))
    out.append(log((0, 0.4, 0.45), (0, 0.62, 1.0), 0.06, 0.06, TIMBER[1], seed + 8, rough=0.006))
    return [scaled(q, s).put(rot=rot).put((x, y, z)) for q in out]


def tools(x0, x1, y, z, seed):
    """Hammers and tongs on a rail, no two as long."""
    out = [log((x0, y, z), (x1, y, z), 0.07, 0.07, TIMBER[2], seed, rough=0.006)]
    for i, x in enumerate(np.linspace(x0 + 0.2, x1 - 0.2, max(3, int((x1 - x0) / 0.36)))):
        long = (0.62, 0.5, 0.7, 0.44, 0.56)[(i + seed) % 5]
        out.append(hewn(0.045, 0.045, long, PLANK[i % 4] if i % 2 == 0 else IRON, seed + i, "wood" if i % 2 == 0 else "iron", rough=0.004).put((x, y - 0.02 - long / 2, z + 0.06)))
        if i % 2 == 0:
            out.append(hewn(0.24, 0.12, 0.12, STEEL, seed + 6 + i, "iron", rough=0.004, cut=0.02).put((x, y - long, z + 0.06)))
        else:
            out += [log((x, y - long, z + 0.06), (x + s * 0.06, y - long - 0.22, z + 0.06), 0.035, 0.035, IRON, seed + 8 + s, "iron", rough=0.002) for s in (-1, 1)]
    return out


def hung(x, top, z, wide, long, color, seed, stripe=None):
    """Linen over a rail or a line: sheets and shirts in the wind."""
    def paint(u, v):
        c = np.tile(linear(color), (len(u), 1))
        if stripe is not None:
            c[np.abs(v - 0.82) < 0.07] = linear(stripe)
            c[np.abs(v - 0.62) < 0.03] = linear(stripe)
        return c * (1 + 0.1 * np.sin(u * 9 + seed))[:, None]
    return sheet(lambda u, v: (x + (u - 0.5) * wide * (1 - 0.05 * v), top - long * v + 0.03 * math.sin(u * 5 + seed), z + 0.07 + 0.07 * math.sin(u * 7 + v * 3 + seed) * v), color, 8, 10, "cloth", paint)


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
        for i in range(13):
            out.append(f(hewn(0.13, 0.13, 0.13, ["#ffeeb0", "#ffb040", "#ee6a22", "#a8321c", "#3a2c34"][min(4, i // 3)], seed + 9 * i, "glow" if i < 12 else "stone", cut=0.03).put((s * 3.2 + math.cos(2.4 * i) * 0.055 * i ** 0.6, 1.95 - 0.018 * i, P + 0.4 + math.sin(2.4 * i) * 0.055 * i ** 0.6), (i, 2 * i, 0))))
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
    out += [f(q) for q in crest(0, 10.45, 0.12, 0.95, seed + 140)]
    for s in (-1, 1):
        out += [q.put((DOOR + s * 1.72, 0, P)) for q in wall_lamp(0, 2.3, Z, seed + 150 + s)]
        # What the guild is proud of leans on the porch.
        out += [f(q) for q in forged(buckler((s * 2.1, 0.95, P + 0.42), 0.46, SMITHS if s < 0 else "#3f6f9c", seed + 154 + s, (-0.2, 0, 0)))]
    # Iron ties hold the old walls together.
    for i, x in enumerate((DOOR - 3.2, DOOR + 3.05, -0.9)):
        out += [log((x - 0.22, 4.28 - t * 0.22, Z + 0.1), (x + 0.22, 4.28 + t * 0.22, Z + 0.1), 0.09, 0.07, IRON, seed + 160 + i + t, "iron", rough=0.004) for t in (-1, 1)]
    # A vane on the ridge: a hammer that turns with the wind.
    out.append(log((1.2, RIDGE - 0.1, 0), (1.2, RIDGE + 1.7, 0), 0.07, 0.07, IRON, seed + 170, "iron", rough=0.002))
    out.append(log((0.45, RIDGE + 1.25, 0), (1.9, RIDGE + 1.25, 0), 0.06, 0.06, BRASS, seed + 171, "iron", rough=0.002))
    out.append(hewn(0.3, 0.1, 0.62, BRASS, seed + 172, "iron", cut=0.03, rough=0.003).put((0.42, RIDGE + 1.25, 0)))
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
    # The hatch what is heavy goes in by.
    out += [f(q) for q in boards(-0.62, 0.62, 3.62, 5.35, ["#6b4436", "#7a5040", "#5f3c31"], seed + 52, 0.08, 0.24)]
    out += [f(log((s * 0.72, 3.5, 0.06), (s * 0.72, 5.45, 0.06), 0.18, 0.2, TIMBER[1 + s], seed + 53 + s, rough=0.012)) for s in (-1, 1)]
    out += [f(log((-0.9, y, 0.08), (0.9, y, 0.08), 0.2, 0.24, TIMBER[1], seed + 56, rough=0.012)) for y in (3.52, 5.46)]
    out += [f(log((s * 0.6, y, 0.1), (s * 0.1, y, 0.1), 0.08, 0.03, IRON, seed + 57, "iron", rough=0.003)) for s in (-1, 1) for y in (4.0, 5.0)]
    out.append(f(log((0, 3.65, 0.08), (0, 5.33, 0.08), 0.03, 0.02, DARK, seed + 58, "plain", rough=0.0)))
    for i, x in enumerate((-2.05, 2.05)):
        out += [f(q) for q in window(x, 1.2, 0.95, 1.2, seed + 54 + i, True, False)]
        out += [f(q) for q in window(x * 0.9, 3.9, 0.85, 1.25, seed + 58 + i, i == 0)]
        out += [f(q) for q in window(x * 0.42, 6.75, 0.7, 0.95, seed + 62 + i, i == 1, False)]
    out += wall_lamp(-1.15, 2.0, X, seed + 66)
    # What is made here, over the door: a hammer in brass on a board.
    out += [f(hewn(1.7, 0.1, 0.52, TIMBER[1], seed + 80, "wood", cut=0.06, rough=0.012).put((0, 3.0, 0.2), (0.12, 0, 0))), f(hewn(1.54, 0.06, 0.38, SMITHS, seed + 81, "wood", cut=0.05, rough=0.006).put((0, 3.0, 0.25), (0.12, 0, 0)))]
    out += [f(hewn(0.85, 0.05, 0.08, BRASS, seed + 82, "plain", cut=0.015, rough=0.002).put((0.08, 3.0, 0.31), (0.12, 0, 0))), f(hewn(0.17, 0.07, 0.31, BRASS, seed + 83, "plain", cut=0.03, rough=0.002).put((-0.38, 3.0, 0.32), (0.12, 0, 0)))]
    # A hoist under the gable brings what is heavy up to the loft.
    out.append(f(log((0, 9.0, -0.3), (0, 9.05, 1.35), 0.2, 0.2, TIMBER[0], seed + 84, rough=0.02)))
    out.append(f(lathe([(0.16, -0.05), (0.12, 0), (0.16, 0.05)], IRON, "iron", seed, 12).put(rot=(0, 0, math.pi / 2)).put((0, 8.78, 1.2))))
    out.append(f(rope([(0.14, 8.8, 1.2), (0.15, 7.2, 1.22), (0.1, 6.2, 1.2)], 0.03, "#d4b47c", seed, 0.2, "wood", 14, 5)))
    out += [q.put((0.1, 5.4, 1.2 + X)) for q in sack(0, 0, seed + 86, 0.95)]
    out += barrel(-2.75, X + 0.55, seed + 88, 0.95) + barrel(2.5, X + 0.5, seed + 90, 0.8)
    out += box_(2.95, 0, X + 1.15, 0.62, seed + 92, 0.3)
    out += [leaves((-3.2 + 0.12 * (i % 2), 0.4 + i * 0.6, X + 0.1), 0.4 - 0.02 * i, 34, GREENS, seed + 95 + i) for i in range(5)]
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
    # Red heat between the coals, palest in the middle; some have burnt out.
    out.append(molten([(x - 0.72, 0.83, z - 0.46), (x + 0.72, 0.83, z - 0.46), (x + 0.72, 0.83, z + 0.46), (x - 0.72, 0.83, z + 0.46)], seed + 39, crust=0.45, cell=0.09))
    for i in range(34):
        a, k = r.uniform(0, 6.28), math.sqrt(r.random())
        s = r.uniform(0.12, 0.2)
        heat = 1.05 - k * 1.1 + r.uniform(-0.12, 0.12)
        hot = heat > 0.12 and r.random() > 0.28
        coal = hewn(s, s, s, "#3a2c34", seed + 40 + i, "glow" if hot else "stone", cut=0.03)
        if hot:
            coal.color[:] = heated(np.array([heat]))
        out.append(coal.put((x + math.cos(a) * k * 0.62, 0.86 + (1 - k) * 0.14, z + math.sin(a) * k * 0.38), tuple(r.uniform(0, 3, 3))))
    return out


def shed(X, Z, EAVE, RIDGE, SAG, posts, seed, tiles=SLATE):
    """A roof on heavy posts, open on every side."""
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
        out += roof(-X - 0.5, X + 0.5, (s * (Z + over), EAVE - over * slope + 0.12), (0, RIDGE + 0.12), tiles, seed + 5 + s, SAG, 0.42 if s > 0 else 0.9, 0.42 if s > 0 else 0.9)
        for q in (-1, 1):
            out.append(log((q * (X + 0.52), EAVE - over * slope, s * (Z + over)), (q * (X + 0.52), RIDGE + 0.02, 0), 0.2, 0.12, TIMBER[2], seed + 34 + s + q * 3, rough=0.03, n=5))
    return out + ridge_caps(-X - 0.5, X + 0.5, RIDGE + 0.12, 0, tiles[:3], seed + 7, SAG)


def smiths_forges(seed=31000):
    """Three fires in a row under one long roof, an anvil before each. It stands between the camera and the court,
    so it is low, and open on every side."""
    X, Z = 7.0, 2.4
    out = shed(X, Z, 3.5, 5.1, 0.24, 4, seed)
    for i, x in enumerate((-4.6, 0, 4.6)):
        # Near the front, or the roof would hide them.
        out += hearth(x, 1.1, seed + 100 * (i + 1)) + forged(anvil(x + 0.5, Z + 1.3, seed + 60 + i))
        out += chimney(x, -0.6, 1.0, 4.0, 6.3, seed + 70 + 5 * i)
        out += barrel(x - 1.6, Z + 0.55, seed + 64 + i, 0.8, "#7fc4dd")
        out += bellows(x + 1.5, 0.62, 1.35, seed + 110 + 9 * i, (0, 1.75, 0), 0.95)
        out.append(hewn(0.34, 0.3, 0.6, TIMBER[i % 3], seed + 118 + i, "wood", cut=0.04).put((x + 1.6, 0.3, 1.4)))
        # The work in hand still glows.
        out.append(log((x + 0.35, 0.99, Z + 1.36), (x + 0.95, 0.99, Z + 1.18), 0.07, 0.05, "#ffb04e", seed + 130 + i, "glow", rough=0.004))
        out += [q for k in range(3) for q in horseshoe(x - 0.55 + 0.42 * k + 0.05 * (k % 2), 0.68 - 0.05 * (k % 2), 1.8, seed + 134 + k, 0.12 * (k - 1))]
    # Tools within reach of the fire, not over it, on a rail that stands clear of the roof's edge.
    for i, a in enumerate((-6.5, 2.72)):
        out += tools(a, a + 0.95, 2.0, Z - 0.25, seed + 140 + 20 * i)
        out += [log((x, 0, Z - 0.25), (x, 2.14, Z - 0.25), 0.1, 0.1, TIMBER[i], seed + 150 + i, rough=0.01) for x in (a, a + 0.95)]
    # A bench with what is finished.
    out += [log((-3.0, 0.82, Z - 0.35 + 0.28 * k), (-1.7, 0.82, Z - 0.35 + 0.28 * k), 0.26, 0.08, PLANK[k], seed + 200 + k, rough=0.008) for k in range(2)]
    out += [log((x, 0, Z - 0.2), (x, 0.8, Z - 0.2), 0.12, 0.3, TIMBER[1], seed + 204, rough=0.01) for x in (-2.85, -1.85)]
    out += forged(helmets(-2.65, 0.88, Z - 0.2, 0) + helmets(-2.1, 0.88, Z - 0.2, 1))
    out += flags(-X - 0.2, X + 0.2, -Z - 0.2, Z + 2.2, seed + 210)
    # Finished blades lean on a rail with a peg between each two; shields hang from the end posts.
    out.append(log((1.68, 0.92, Z + 0.17), (2.82, 0.92, Z + 0.17), 0.09, 0.09, PLANK[0], seed + 78, rough=0.006))
    out += [log((x, 0.93, Z + 0.17), (x, 0.97, Z + 0.4), 0.045, 0.045, PLANK[2], seed + 79, rough=0.002) for x in (1.73, 2.07, 2.43, 2.77)]
    for i, x in enumerate((1.9, 2.25, 2.6)):
        out += forged(blade((x, 0.05, Z + 0.45), 0.95, seed + 80 + i * 5, (-0.2, 0, 0.03 * (i - 1))), BLADE)
    for s, c in ((-1, SMITHS), (1, "#3f6f9c")):
        out += forged(buckler((s * (X - 0.2), 1.6, Z + 0.17), 0.42, c, seed + 95 + s)) + on_hook(s * (X - 0.2), 1.6, Z + 0.17, 0.42, seed + 98 + s)
    return out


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
    out.append(molten([(F[0] - 0.5, top - 0.2, F[1] - 0.5), (F[0] + 0.5, top - 0.2, F[1] - 0.5), (F[0] + 0.5, top - 0.2, F[1] + 0.5), (F[0] - 0.5, top - 0.2, F[1] + 0.5)], seed + 30, crust=0.35))
    out.append(molten([(F[0] - 0.58, 0.2, 1.46), (F[0] + 0.58, 0.2, 1.46), (F[0] + 0.5, 1.5, 1.4), (F[0] - 0.5, 1.5, 1.4)], seed + 31, (0, 0, 1), 0.42))
    for y in (1.8, 3.4):
        rad = 1.8 - 1.0 * (y / top) ** 1.4
        out.append(lathe([(rad, y), (rad + 0.05, y + 0.02), (rad + 0.05, y + 0.16), (rad, y + 0.18)], IRON, "iron", seed, 18).put((F[0], 0, F[1])))
    # What runs out of it: a channel, and moulds in a bed of sand.
    out += [hewn(0.3, 2.0, 0.22, PALE[k + 1], seed + 500 + k, cut=0.05).put((F[0] + (k - 0.5) * 0.8, 0.1, 2.6)) for k in (0, 1)]
    out.append(molten([(F[0] - 0.24, 0.12, 1.6), (F[0] + 0.24, 0.12, 1.6), (F[0] + 0.24, 0.12, 3.5), (F[0] - 0.24, 0.12, 3.5)], seed + 32, crust=0.45, cell=0.05))
    for i, x in enumerate((0.5, 1.7, 2.9)):
        out.append(hewn(0.95, 1.5, 0.5, PALE[i], seed + 510 + i, cut=0.06, rough=0.02).put((x, 0.25, 1.1)))
        bed = [(x - 0.3, 0.52, 0.55), (x + 0.3, 0.52, 0.55), (x + 0.3, 0.52, 1.65), (x - 0.3, 0.52, 1.65)]
        out.append(molten(bed, seed + 33, crust=0.4) if i == 0 else flat(bed, "#6f7687", "plain", facing=(0, 1, 0)))
    # A ladder up to the throat, where the ore goes in, and the bellows that keep it hot.
    for s in (-1, 1):
        out.append(log((F[0] - 1.35 + s * 0.24, 0, 2.05), (F[0] - 0.75 + s * 0.2, 4.7, 0.52), 0.08, 0.08, TIMBER[1], seed + 530 + s, rough=0.012))
    out += [log((F[0] - 1.6 + 0.6 * k / 9, 0.35 + 0.48 * k, 1.96 - 0.152 * k), (F[0] - 1.08 + 0.6 * k / 9, 0.35 + 0.48 * k, 1.96 - 0.152 * k), 0.06, 0.06, PLANK[k % 4], seed + 534 + k, rough=0.004) for k in range(9)]
    out += bellows(-0.35, 0.5, 0.5, seed + 550, (0, math.pi / 2, 0), 1.35)
    out.append(hewn(0.5, 0.5, 0.5, TIMBER[0], seed + 556, "wood", cut=0.05).put((-0.2, 0.25, 0.5)))
    # The ladle on its chain, and bars that have cooled.
    out.append(rope([(1.7, 2.95, 1.7), (1.7, 2.2, 1.72), (1.7, 1.75, 1.7)], 0.035, IRON, seed, 0, "iron", 10, 5))
    out.append(lathe([(0, 1.12), (0.24, 1.15), (0.3, 1.6), (0.25, 1.6), (0, 1.5)], IRON, "iron", seed, 12).put((1.7, 0, 1.7)))
    out.append(lathe([(0.24, 1.52), (0, 1.54)], "#ffdf96", "glow", seed, 10).put((1.7, 0, 1.7)))
    for row in range(3):
        for i in range(5 - row):
            out += forged([hewn(0.2, 0.17, 1.1, [STEEL, IRON][(i + row) % 3 == 2], seed + 560 + row * 5 + i, "iron", cut=0.03, rough=0.006).put(rot=(math.pi / 2, 0, 0)).put((2.55 + i * 0.23 + row * 0.11, 0.18 + row * 0.18, 2.75))])
    out += flags(-0.7, 4.5, -2.2, 2.4, seed + 580)
    return out + barrel(4.35, 2.6, seed + 520, 0.8, "#7fc4dd")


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
    out.append(f(flat([(S0, 0, deep), (S1, 0, deep), (S1, 2.9, deep), (S0, 2.9, deep)], "#c2a382", "plaster", 6, 4, 0.02, seed + 51, (0, 0, 1))))
    out += [q.put((x, 0, 0)) for x, t in ((S0, -1), (S1, 1)) for q in [flat([(0, 0, Z), (0, 0, Z + deep), (0, 2.9, Z + deep), (0, 2.9, Z)], "#b59674", "plaster", 3, 4, 0.0, seed, (t, 0, 0))]]
    out += hatch((S0 + S1) / 2, 2.7, Z + deep + 0.06, seed + 52, lambda *at: forged(helmets(*at)))
    out += [f(q) for x in (-1.45, 7.5) for q in window(x, 1.1, 0.8, 1.15, seed + 54 + int(x), True, False)]
    out += wall_lamp(1.45, 1.7, Z, seed + 60)
    for k, (y, h) in enumerate(((3.75, 1.2), (6.35, 1.2))):
        for i, x in enumerate((-1.75, 0, 1.75)):
            out += [g(q) for q in window(x, y, 0.8, h, seed + 700 + 7 * k + i, (i + k) % 2 == 0, x == 0)]
    out += [g(q) for q in window(0, 9.3, 0.7, 0.95, seed + 720, True, False)]
    out += [g(log((-HALF - 0.05, y, 0.0), (HALF + 0.05, y, 0.0), 0.24, 0.22, TIMBER[1], seed + 724 + i, rough=0.025, n=5)) for i, y in enumerate((3.2, 5.85))]
    for x, z, y1 in ((-1.4, -0.6, 14.2), (3.4, -0.9, 13.8), (7.4, -0.6, 13.9)):
        out += chimney(x, z, 0.9, 11.0, y1, seed + 740 + int(x))
    # They live here: linen in the sun, blankets over the rails, flowers, a lamp for whoever comes home late.
    for i, (x, y, w, h, c, st) in enumerate(((-0.75, 6.72, 1.0, 0.85, "#a8443f", "#f0dcae"), (2.2, 6.72, 0.9, 0.7, "#5b86a0", "#e9e2cf"), (7.6, 4.02, 1.05, 0.8, "#7d9a5c", "#f0dcae"), (1.0, 4.02, 0.85, 0.65, "#c98a4a", None))):
        out += [f(q) for q in hung(x, y, deep + 0.05, w, h, c, seed + 800 + i, st)]
    for i, (x, y) in enumerate(((5.0, 6.5), (4.2, 3.8), (2.3, 3.8))):
        out += [f(q) for q in flower_box(x, y, deep + 0.2, 1.1, seed + 820 + 7 * i)]
    out.append(f(rope([(posts[2], 7.75, deep), ((posts[2] + posts[3]) / 2, 7.62, deep), (posts[3], 7.75, deep)], 0.02, "#e8dcc0", seed, 0, "wood", 12, 4)))
    for i, (x, w, c) in enumerate(((posts[2] + 0.55, 0.55, "#f4ecd8"), (posts[2] + 1.2, 0.5, "#d9c7e0"))):
        out += [f(q) for q in hung(x, 7.66, deep - 0.05, w, 0.62, c, seed + 840 + i)]
    for x, y in ((posts[1], 2.05), (posts[3], 4.75)):
        out += [q.put((x, 0, deep + 0.05)) for q in wall_lamp(0, y, Z, seed + 850 + int(y))]
    out += [q.put((posts[3] + 0.75, 0, deep)) for q in sign(0, 1.95, Z + 0.02, "#4f6f8f", [hewn(0.42, 0.05, 0.36, PLANK[2], seed + 860, "wood", cut=0.03, rough=0.004), hewn(0.46, 0.06, 0.07, IRON, seed + 861, "iron", rough=0.002), hewn(0.1, 0.07, 0.12, BRASS, seed + 862, "iron", rough=0.002).put((0, -0.02, 0.01))], seed + 863)]
    out += [g(q) for s in (-1, 1) for q in flower_box(s * 1.75, 3.62, 0.2, 0.95, seed + 870 + s)]
    out += [leaves((X + 0.05 - 0.15 * (i % 2), 0.4 + i * 0.62, Z + 0.16), 0.42 - 0.02 * i, 34, GREENS, seed + 880 + i, FLOWERS[:1] if i % 2 else ()) for i in range(8)]
    # What came in today.
    for i, (x, z, s) in enumerate(((7.9, 0.75, 0.75), (7.05, 0.85, 0.65))):
        out += box_(x, 0, Z + z, s, seed + 62 + i, 0.3 * i)
    out += [q for i, (x, z) in enumerate(((1.95, 0.95), (1.3, 0.75))) for q in sack(x, Z + z, seed + 70 + i)]
    return out


def quest_board(seed=33000, tiles=RUST):
    """A board on a wall, under a little roof of its own, as wide as four people and full of notes. What they say is up
    to whoever hung them there. The wall behind it belongs to the building it hangs on, at z = 0."""
    r = np.random.default_rng(seed)
    W = 2.05
    out = [hewn(0.4, 0.1, 2 * W, PLANK[i % 4], seed + 10 + i, "wood", n=5, cut=0.02, rough=0.012).put(rot=(0, 0, math.pi / 2)).put((0, 0.85 + i * 0.4, 0.12)) for i in range(5)]
    for s in (-1, 1):
        out.append(log((s * W, 0.45, 0.14), (s * W, 3.1, 0.14), 0.2, 0.2, TIMBER[0], seed + 3 + s, rough=0.025, n=4))
        out.append(log((s * W, 2.55, 0.2), (s * W, 2.98, 0.5), 0.13, 0.13, TIMBER[1], seed + 5 + s, rough=0.015))
    out.append(log((-W - 0.1, 0.6, 0.15), (W + 0.1, 0.6, 0.15), 0.16, 0.2, TIMBER[2], seed + 7, rough=0.02, n=5))
    for s in (-1, 1):
        out += lantern((s * (W + 0.26), 1.75, 0.42), seed + 30 + s, 0.8)
        out.append(log((s * (W + 0.26), 2.42, 0.1), (s * (W + 0.26), 2.42, 0.46), 0.05, 0.05, IRON, seed + 32 + s, "iron", rough=0.002))
    out += roof(-W - 0.35, W + 0.35, (0.62, 3.02), (0.0, 3.4), tiles, seed + 8, 0.03, 0.36, 0.4)
    x = -1.68
    for col in range(8):
        for y in (0.98, 1.5, 2.02):
            if r.random() < 0.16:
                continue
            w, h, a = r.uniform(0.3, 0.42), r.uniform(0.34, 0.46), r.uniform(-0.12, 0.12)
            put = lambda q, at, turn: q.put(rot=(0, 0, turn)).put(at)
            at = (x + r.uniform(-0.04, 0.04), y + r.uniform(-0.05, 0.05), 0.205)
            out += [put(q, at, a) for q in sold.notice(w, h, pick(r, NOTE), seed + 60 + col * 3 + int(y * 2))]
            if r.random() < 0.45:
                out += [put(q, (x + r.uniform(-0.05, 0.08), y - h * 0.3, 0.235), a * 2) for q in sold.seal(SMITHS, seed + 90 + col)]
        x += 0.48
    return out


def great_anvil(seed=34000):
    """The first anvil of the guild, on two steps: nobody works on it any more."""
    out = [hewn(3.0, 2.6, 0.34, PALE[1], seed, cut=0.08, rough=0.025, n=2).put((0, 0.17, 0)), hewn(2.2, 1.8, 0.36, PALE[3], seed + 1, cut=0.08, rough=0.025).put((0, 0.5, 0))]
    body = [hewn(1.25, 0.95, 0.3, "#6a6672", seed + 2, "iron", rough=0.02).put((0, 0.83, 0)), hewn(0.7, 0.6, 0.5, "#6a6672", seed + 3, "iron", rough=0.02, taper=-0.15).put((0, 1.2, 0)),
            hewn(1.75, 0.8, 0.45, STEEL, seed + 4, "iron", rough=0.015, cut=0.05).put((0.1, 1.65, 0)),
            lathe([(0.34, 0), (0.27, 0.45), (0.0, 1.05)], STEEL, "iron", seed, 10).put(rot=(0, 0, math.pi / 2)).put((-0.75, 1.7, 0))]
    out += forged([q.put(rot=(0, 0.3, 0)) for q in body])
    out.append(log((0.3, 1.95, 0.05), (1.25, 1.99, 0.6), 0.13, 0.13, PLANK[2], seed + 6, rough=0.008))
    out += forged([hewn(0.34, 0.34, 0.62, IRON, seed + 7, "iron", rough=0.01).put((0.25, 2.05, 0.03), (math.pi / 2, 0.55, 0))])
    # Whoever sets out leaves something here: flowers, candles, a horseshoe.
    for i, (x, z, w) in enumerate(((-0.95, 0.95, 0.2), (-0.65, 1.12, 0.16), (0.75, 1.1, 0.2), (1.25, 0.6, 0.17), (-1.3, 0.3, 0.15))):
        out.append(leaves((x, 0.44, z), w, 26, GREENS, seed + 20 + i, FLOWERS))
    for i, (x, z, h) in enumerate(((-0.2, 1.1, 0.24), (0.05, 1.16, 0.16), (0.28, 1.08, 0.3))):
        out.append(lathe([(0.07, 0), (0.065, h), (0, h)], "#f6ecd2", "plain", seed + i, 8).put((x, 0.34, z)))
        out.append(lathe([(0.035, h), (0.03, h + 0.08), (0, h + 0.17)], "#ffc05a", "glow", seed + i, 6).put((x, 0.34, z)))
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
            out += forged([hewn(0.2, 0.17, 1.8, [STEEL, IRON][(i + row) % 3 == 1], seed + 150 + row * 5 + i, "iron", cut=0.03, rough=0.006).put(rot=(math.pi / 2, 0, 0)).put((2.25 + i * 0.23 + row * 0.11, 0.1 + row * 0.18, 0))])
    return out


def lamp_post(seed=36000):
    """Along the way through the court: a lamp on a post of iron with a foot of stone."""
    out = [hewn(0.5, 0.5, 0.42, PALE[1], seed, cut=0.08, rough=0.015).put((0, 0.2, 0)), lathe([(0.1, 0.4), (0.06, 0.7), (0.05, 2.7), (0.08, 2.75), (0, 2.8)], IRON, "iron", seed, 9)]
    out += [log((-0.02, 2.6, 0), (0.52, 2.78, 0), 0.05, 0.05, IRON, seed + 1, "iron", rough=0.002), log((0, 2.25, 0), (0.36, 2.7, 0), 0.04, 0.04, IRON, seed + 2, "iron", rough=0.002)]
    return out + lantern((0.5, 1.95, 0), seed + 3, 1.25)


def arms_rack(seed=36200):
    """What the guild has made and sells: blades, axes and shields on a stand."""
    out = [log((-1.5, y, 0), (1.5, y, 0), 0.1, 0.12, TIMBER[k], seed + k, rough=0.012, n=4) for k, y in enumerate((0.35, 1.15))]
    for s in (-1, 1):
        out += [log((s * 1.4, 0, 0.32), (s * 1.4, 1.5, -0.05), 0.12, 0.12, TIMBER[1], seed + 3 + s, rough=0.012), log((s * 1.4, 0, -0.5), (s * 1.4, 1.4, -0.05), 0.1, 0.1, TIMBER[2], seed + 6 + s, rough=0.012)]
    for i, x in enumerate((-1.1, -0.78, -0.46)):
        out += forged(blade((x, 0.06, 0.34), 0.95 + 0.07 * (i % 2), seed + 10 + 5 * i, (-0.2, 0, 0.04 * (i - 1))), BLADE)
    for i, x in enumerate((-0.05, 0.3)):
        out += [log((x, 0.05, 0.36), (x + 0.03, 1.75, 0.06), 0.06, 0.06, PLANK[i], seed + 30 + i, rough=0.006), hewn(0.42, 0.06, 0.34, STEEL, seed + 33 + i, "iron", cut=0.08, rough=0.004, taper=0.3).put((x + 0.17, 1.55, 0.1), (0, 0, math.pi / 2))]
    return forged(out + buckler((0.98, 0.72, 0.36), 0.46, SMITHS, seed + 40, (-0.2, 0, 0)) + buckler((0.72, 0.45, 0.55), 0.38, "#3f6f9c", seed + 44, (-0.3, 0.2, 0)))


def grindstone(seed=36400):
    """A wheel of stone in a frame, a trough under it, a stool."""
    out = [lathe([(0, -0.1), (0.56, -0.11), (0.58, 0), (0.56, 0.11), (0, 0.1)], PALE[2], "stone", seed, 20, 0.012).put(rot=(0, 0, math.pi / 2)).put((0, 0.95, 0))]
    out += [log((s * 0.24, 0.95, 0), (s * 0.3, 0, z), 0.1, 0.1, TIMBER[(s + 1) // 2], seed + 2 + s, rough=0.01) for s in (-1, 1) for z in (-0.55, 0.55)]
    out += [log((s * 0.27, 0.5, -0.35), (s * 0.27, 0.5, 0.35), 0.08, 0.1, TIMBER[2], seed + 6 + s) for s in (-1, 1)]
    out += [log((-0.45, 0.95, 0), (0.55, 0.95, 0), 0.06, 0.06, IRON, seed + 8, "iron", rough=0.001), log((0.53, 0.95, 0), (0.53, 0.65, 0.12), 0.05, 0.05, IRON, seed + 9, "iron", rough=0.001)]
    out.append(hewn(0.36, 0.95, 0.2, PLANK[1], seed + 10, "wood", cut=0.03).put((0, 0.3, 0)))
    out += [lathe([(0, 0.5), (0.24, 0.5), (0.24, 0.42), (0, 0.42)], PLANK[2], "wood", seed, 10).put((0.1, 0, 1.15))] + [log((0.1 + math.cos(a) * 0.17, 0, 1.15 + math.sin(a) * 0.17), (0.1 + math.cos(a) * 0.1, 0.44, 1.15 + math.sin(a) * 0.1), 0.05, 0.05, TIMBER[1], seed + 12, rough=0.004) for a in (0.3, 2.4, 4.5)]
    return out


def ore_cart(seed=36600):
    """A barrow full of ore, set down on its way to the furnace."""
    r = np.random.default_rng(seed)
    out = [hewn(0.95, 1.3, 0.09, PLANK[0], seed, "wood", cut=0.02).put((0, 0.55, 0))]
    out += [hewn(0.08, 1.3, 0.42, PLANK[1 + (s > 0)], seed + 2 + s, "wood", cut=0.02).put((s * 0.5, 0.75, 0), (0, 0, -s * 0.16)) for s in (-1, 1)]
    out += [hewn(1.0, 0.08, 0.42, PLANK[3], seed + 5 + s, "wood", cut=0.02).put((0, 0.75, s * 0.65)) for s in (-1, 1)]
    out += [log((s * 0.42, 0.5, -0.9), (s * 0.5, 0.62, 1.55), 0.08, 0.08, TIMBER[1], seed + 8 + s, rough=0.01) for s in (-1, 1)] + [log((s * 0.45, 0, 0.6), (s * 0.45, 0.55, 0.55), 0.09, 0.09, TIMBER[0], seed + 11 + s, rough=0.01) for s in (-1, 1)]
    out.append(lathe([(0, -0.07), (0.36, -0.07), (0.38, 0), (0.36, 0.07), (0, 0.07)], TIMBER[2], "wood", seed, 14).put(rot=(0, 0, math.pi / 2)).put((0, 0.37, -0.85)))
    for i in range(20):
        a, d, s = r.uniform(0, 6.28), math.sqrt(r.random()), r.uniform(0.2, 0.34)
        out.append(hewn(s, s, s, pick(r, ORE), seed + 20 + i, cut=0.06, rough=0.03, n=1).put((math.cos(a) * d * 0.36, 0.86 + (1 - d) * 0.3, math.sin(a) * d * 0.5), tuple(r.uniform(0, 3, 3))))
    return out


def bushes(seed):
    """At the foot of a wall: three clumps of different size, one in flower."""
    r = np.random.default_rng(seed)
    return [leaves((x, h * 0.55, r.uniform(-0.15, 0.15)), h, n, GREENS, seed + i, FLOWERS[i % 2 :: 2] if i == 1 else ()) for i, (x, h, n) in enumerate(((-0.75, 0.55, 60), (0.15, 0.42, 60), (0.85, 0.62, 70)))]


THINGS = {
    "smiths-hall": smiths_hall,
    "smiths-wing": smiths_wing,
    "smiths-forges": smiths_forges,
    "smiths-foundry": smiths_foundry,
    "smiths-lodging": smiths_lodging,
    "quest-board": quest_board,
    "great-anvil": great_anvil,
    "ore": ore,
    "lamp-post": lamp_post,
    "arms-rack": arms_rack,
    "grindstone": grindstone,
    "ore-cart": ore_cart,
    "bushes-a": lambda: bushes(36800),
    "bushes-b": lambda: bushes(36900),
}

if __name__ == "__main__":
    main(THINGS, "guilds", trim=seen)
