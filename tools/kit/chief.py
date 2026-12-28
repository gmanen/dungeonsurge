"""The goblin chief: the goblins' body (`goblin.py`), half again as wide, and what a chief takes for himself.

A bare chest, a belt with a hero's buckle, one shoulder plate of a knight, far too big, a cape, and on his back
the broken standard of somebody who lost: it stands above every head in the fight.
"""

import math

import numpy as np

import goblin
from drawn import folds, hung, lumps, pen, raised, sewn, stitches, taper, tone, under, wedge
from goblin import BRASS, CLOTH, ELBOW, INK, LEATHER, MAIN, METALS, SEAM, SHADE, SKIN, SHOULDER, STEEL, STRAP, WRIST, Wear, band, grown, on_arm, on_leg, on_trunk, skeleton, smooth, trunk, wound
from mesh import curve, unit
from solid import around, ball, bar, bent, hollows, melt, over, ragged, skin, twins, wash

D = math.pi / 180
HUMAN, drape_on, build = goblin.HUMAN, goblin.drape_on, goblin.build
PLATE, WORN, CUT, GLEAM, WOOD = "#66727f", "#8d99a3", "#30353d", "#ffffff", "#5a4636"
GILT = "#8a6f3a"
HEALED = "#a88f6b"  # an old scar on green skin
METALS.update((PLATE, WORN, CUT, GLEAM))

# A back like a bull's, arms as thick as the scout's waist, short legs, and a head that looks small on it.
FORM = {
    "hips": (1.36, 0.96, 1.30), "chest": (1.58, 1.08, 1.52), "neck": (1.7, 0.75, 1.5), "head": ((1.10, 1.00, 1.10), (0, -0.055, 0.075)),
    "leftEar0": ((1.12, 0.60, 1.15), (0, 0.0, 0)), "leftEar1": ((1.30, 0.62, 1.05), (0.02, 0.030, 0)), "leftEar2": ((1.25, 0.70, 1.0), (0.03, 0.040, 0)),
    "leftUpperArm": (1.00, 1.72, 1.66), "leftLowerArm": (1.02, 1.74, 1.70), "leftHand": (1.36, 1.46, 1.44),
    "leftUpperLeg": (1.56, 0.92, 1.56), "leftLowerLeg": (1.46, 0.88, 1.46), "leftFoot": (1.40, 1.20, 1.30),
}
FORM["outfit:chief:plate"] = ((1.90, 1.90, 1.90), (0.010, 0.010, 0))
COLLIDERS = [(b, at, to, r * 1.45) for b, at, to, r in goblin.COLLIDERS]


# --- the bare trunk, which the others' clothes hide -------------------------------------------------

torso = melt(
    0.035,
    ball((0, 0.80, 0.012), (0.140, 0.130, 0.118)),  # the belly, hanging over the belt
    ball((0, 0.98, -0.010), (0.165, 0.170, 0.125)),
    *twins(lambda m: ball((m * 0.075, 1.075, 0.072), (0.088, 0.062, 0.050))),  # the breast
    *twins(lambda m: ball((m * 0.110, 1.120, -0.085), (0.085, 0.110, 0.070))),  # shoulder blades
    *twins(lambda m: bar((m * 0.05, 1.215, 0.0), (m * 0.17, 1.185, 0.015), 0.050, 0.052)),
    ball((0, 1.17, -0.055), (0.120, 0.075, 0.080)),  # the hump his neck comes out of
)


def chest(part):
    y = np.linspace(1.262, 0.700, 40)
    line = np.stack([y * 0, y, 0.035 * smooth(1.10, 1.26, y)], 1)
    q = skin(torso, line, around(73), up=(0, 0, 1), far=0.4)
    q[0] = q[0].mean(0)
    p = part.atlas.patch(900, 620).fill(SKIN)
    hollows(p, q, torso, SHADE, reach=0.045, at=0.74)
    # The front lies in the middle of the picture.
    tone(p, [[(0.36, 0.445), (0.43, 0.475), (0.497, 0.43), (0.503, 0.43), (0.57, 0.475), (0.64, 0.445), (0.57, 0.505), (0.50, 0.462), (0.43, 0.505)]], SHADE)
    tone(p, [wedge(0.39, 0.52, 0.405, 0.80, 0.030), wedge(0.61, 0.52, 0.595, 0.80, 0.030)], SHADE)
    pen(p, [
        [(0.50, 0.27), (0.503, 0.35), (0.50, 0.44)], [(0.36, 0.44), (0.43, 0.48), (0.495, 0.44)], [(0.505, 0.44), (0.57, 0.48), (0.64, 0.44)],
        [(0.445, 0.60), (0.50, 0.615), (0.555, 0.60)], [(0.44, 0.70), (0.50, 0.72), (0.56, 0.70)], [(0.50, 0.50), (0.502, 0.6), (0.50, 0.74)],
        [(0.33, 0.52), (0.35, 0.58), (0.345, 0.64)], [(0.67, 0.52), (0.65, 0.58), (0.655, 0.64)],
    ], 7, INK)
    # Old scars, paler than he is.
    for line_ in ([(0.545, 0.33), (0.585, 0.40), (0.60, 0.50)], [(0.405, 0.56), (0.44, 0.545), (0.475, 0.56)], [(0.40, 0.60), (0.44, 0.585), (0.47, 0.60)]):
        pen(p, [line_], 9, (1.35, 1.12, 1.10))
        raised(p, [line_], 1.6, 9)
    # The one that nearly had him: from the collar bone to the ribs, sewn up by somebody in a hurry.
    scar(p, [(0.60, 0.20), (0.565, 0.30), (0.515, 0.385), (0.47, 0.50)], 17, 40)
    lumps(p, [(0.38, 0.33, 9), (0.40, 0.355, 5), (0.645, 0.37, 7), (0.445, 0.665, 6), (0.585, 0.63, 8), (0.60, 0.655, 5), (0.30, 0.42, 8), (0.72, 0.30, 9)], 2.2)
    # The back: its spine and the muscles beside it, under the cape most of the time.
    raised(p, [[(0.03, 0.2), (0.035, 0.45), (0.03, 0.75)], [(0.97, 0.2), (0.965, 0.45), (0.97, 0.75)]], 2.0, 30, 9)

    def near(p_):
        got = on_trunk(p_)
        k = 0.45 * smooth(0.13, 0.20, np.abs(p_[:, 0])) * smooth(1.05, 1.12, p_[:, 1])
        left = p_[:, 0] > 0
        return {**{n: v * (1 - k) for n, v in got.items()}, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    part.grid(q, p, near, away=line)
    goblin.thin(part, torso, 0.03)


def scar(p, line, wide, long):
    """An old cut that healed badly: a pale raised line, dark on one side, with the holes the thread left."""
    pen(p, [[(u + 4 / p.w, v + 3 / p.h) for u, v in line]], wide, (0.62, 0.52, 0.52))
    p.poly(taper(p, line, wide * 0.8, (0.25, 0.25)), HEALED)
    raised(p, [line], 2.2, wide)
    d = np.linspace(0.12, 0.88, max(4, round(np.hypot(*((np.array(line[-1]) - line[0]) * [p.w, p.h])) / 32)))
    q = np.array(bent([(*x, 0) for x in line], 40))[:, :2]
    for t in d:
        k = int(t * 39)
        way = unit((q[min(k + 1, 39)] - q[max(k - 1, 0)]) * [p.w, p.h])
        e = np.array([-way[1], way[0]]) * long / 2 / [p.w, p.h]
        pen(p, [[tuple(q[k] - e), tuple(q[k]), tuple(q[k] + e)]], 8, (0.62, 0.52, 0.50))


def scalp(part, net):
    """No hood shades this head: its own dome, with furrows, spots of age and a cut that took some of the brow."""
    p = part.chunks[0][2][0]
    at = over(net, p.w, p.h) - goblin.HEAD
    x, y, z = np.moveaxis(at, -1, 0)
    hood = smooth(0.186, 0.190, y + 0.05 * np.abs(x) / 0.1 - 0.012 * np.cos(x * 70))
    wash(p, hood, 0.96 / np.array(SHADE))
    # Darker again only at the back, with an uneven edge.
    wash(p, smooth(0.004, -0.004, z - 0.035 + 0.02 * np.sin(x * 60) + 0.010 * np.sin(x * 140 + 1)) * smooth(0.10, 0.12, y), SHADE)
    rng = np.random.default_rng(4)
    for _ in range(11):
        cx, cz, r = rng.uniform(-0.085, 0.085), rng.uniform(-0.02, 0.10), rng.uniform(0.005, 0.014)
        turn = np.arctan2(z - cz, x - cx)
        d = np.hypot(x - cx, (z - cz) * 1.3) - r * (1 + 0.25 * np.sin(turn * 3 + cx * 90))
        wash(p, smooth(0.0008, -0.0008, d) * smooth(0.15, 0.16, y), (0.80, 0.78, 0.72))
    # Furrows over the brows.
    for h, deep in ((0.176, 0.9), (0.192, 0.75), (0.206, 0.55)):
        f = y - h - 0.010 * np.cos(x * 42) + 0.004 * np.sin(x * 95)
        k = smooth(0.0026, 0.0010, np.abs(f)) * smooth(0.085 * deep, 0.055 * deep, np.abs(x)) * smooth(0.06, 0.09, z)
        wash(p, k, INK)
        p.emboss(lambda u, v, f=f, k=k: 1.8 * np.exp(-(((f - 0.005) / 0.004) ** 2)) * smooth(0.09, 0.05, np.abs(x)) * smooth(0.05, 0.08, z))
    # The cut: over the right brow and up across the dome.
    f = x + 0.052 + 0.30 * (z - 0.10) - 0.006 * np.sin(z * 90)
    on = smooth(0.150, 0.158, y) * smooth(-0.02, 0.0, z)
    wash(p, smooth(0.0062, 0.0050, np.abs(f - 0.0025)) * on, (0.66, 0.55, 0.55))
    from rat import dyed

    dyed(p, smooth(0.0042, 0.0032, np.abs(f)) * on, HEALED)
    p.emboss(lambda u, v: 2.2 * np.exp(-((f / 0.0045) ** 2)) * on)


def muscle(p):
    """Shoulder, biceps, triceps and the veins on them (0.5 of the way round is the outside, 0.75 the front)."""
    tone(p, [[(0.30, 0.17), (0.42, 0.235), (0.50, 0.275), (0.58, 0.235), (0.70, 0.17), (0.60, 0.225), (0.505, 0.245), (0.41, 0.225)]], SHADE)
    tone(p, [wedge(0.655, 0.20, 0.635, 0.39, 0.055, 0.02), wedge(0.355, 0.21, 0.375, 0.39, 0.05, -0.02)], SHADE)
    pen(p, [[(0.31, 0.165), (0.42, 0.225), (0.50, 0.262)], [(0.69, 0.165), (0.58, 0.225), (0.505, 0.262)], [(0.64, 0.21), (0.625, 0.30), (0.645, 0.385)], [(0.37, 0.22), (0.385, 0.30), (0.365, 0.38)]], 6, INK)
    veins = [[(0.78, 0.17), (0.74, 0.24), (0.77, 0.30), (0.73, 0.40)], [(0.755, 0.27), (0.70, 0.31), (0.69, 0.36)], [(0.55, 0.45), (0.60, 0.52), (0.57, 0.60)]]
    pen(p, [[(u + 3 / p.w, v) for u, v in q] for q in veins], 5, (0.70, 0.64, 0.62))
    raised(p, veins, 1.6, 7)
    lumps(p, [(0.45, 0.14, 7), (0.47, 0.16, 4), (0.56, 0.33, 6), (0.33, 0.27, 7), (0.53, 0.47, 6)], 2.0)


def tally(p):
    """On the right arm, which no plate hides: what he counts, cut in with a knife. The last one is still open."""
    for k in range(4):
        u = 0.455 + 0.032 * k
        line = [(u, 0.300), (u + 0.004, 0.335), (u - 0.002, 0.372)]
        pen(p, [[(a + 3 / p.w, b + 2 / p.h) for a, b in line]], 9, (0.55, 0.46, 0.46))
        p.poly(taper(p, line, 8, (0.4, 0.4)), HEALED)
        raised(p, [line], 2.0, 8)
    line = [(0.435, 0.360), (0.50, 0.338), (0.575, 0.308)]
    p.poly(taper(p, line, 10, (0.3, 0.3)), "#7a3a30")
    raised(p, [line], -2.0, 8)


def body():
    import copy

    from pack import Entry
    from goblin import Atlas, Part, arms, ears, head, legs, neck, teeth

    part = Part(Atlas(2048, 1024, 24))
    scalp(part, head(part))
    neck(part, part.atlas.patch(80, 80).fill((0, 170)), 0.105, 0.082)
    chest(part)
    m = part.mark()
    arms(part)
    legs(part)
    bare = part.chunks[m][2][0]
    muscle(bare)
    n = part.mark()
    part.mirror(m)
    # The other arm has a picture of its own.
    marked = copy.copy(bare)
    marked.rgb, marked.mask = bare.rgb.copy(), bare.mask.copy()
    marked._draw()
    part.atlas.patches.append(marked)
    tally(marked)
    part.chunks[n][2] = (marked, part.chunks[n][2][1])
    ears(part)
    teeth(part)
    # Tusks, as a chief has.
    c = part.atlas.patch(24, 60).fill(goblin.TOOTH)
    c.shade(lambda u, v: 1.06 - 0.3 * (1 - v))
    for m, long in ((1, 0.062), (-1, 0.048)):
        root = goblin.cast(goblin.face, goblin.HEAD + [m * 0.052, 0.036, 0], np.array([m * 0.25, 0, 1.0]) / math.hypot(1, 0.25), 0.4)
        t = np.linspace(0, 1, 8)[:, None]
        path = root + [0, 0, -0.008] + t * [m * 0.012, 0, 0.020] + [0, long, 0] * t + [0, 0, 0.012] * np.sin(t * math.pi)
        part.tube(path, 0.0125 * np.array([1, 1.04, 1, 0.9, 0.76, 0.56, 0.32, 0.03]), c, "head", sides=8)
    e = Entry("body", part, ["skin"], kind="monster")
    e.springs = [{"joints": [f"{s}Ear{k}" for k in range(3)], "stiff": 4.2, "gravity": 0.05, "drag": 0.45, "radius": 0.02} for s in ("left", "right")]
    return e


# --- what he wears -----------------------------------------------------------------------------------


def skirt_start():
    a, t = np.meshgrid(np.linspace(-180, 180, 49) * D, np.linspace(0, 1, 11))
    y = 0.775 - t * (0.275 + 0.03 * np.cos(a * 2))
    q = trunk(a, np.maximum(y, 0.76), 0.014 + 0.055 * t)
    q[..., 1] = y
    return q


def cape_start():
    """From shoulder to shoulder round the back, down to his calves."""
    a, t = np.meshgrid(np.linspace(68, 292, 41) * D, np.linspace(0, 1, 14))
    drop = t * 0.92
    out = curve([0, 0.05, 0.14, 0.3, 1], [[0.130, 0.095], [0.205, 0.145], [0.262, 0.195], [0.285, 0.235], [0.380, 0.330]])(t)
    return np.stack([out[..., 0] * np.sin(a), 1.262 - drop - 0.02 * np.cos(a), out[..., 1] * np.cos(a) - 0.02], -1)


GARMENTS = {
    "skirt": dict(start=skirt_start, net=(8, 37), low=0.30, top=0.85, full=1.3, gather=[7, 0.03], bend=2.5, waves=4, mass=0.4, frames=60, pins=[1, 0.4], lean=0.1, seed=6),
    "cape": dict(start=cape_start, net=(12, 33), low=0.20, top=1.30, full=1.35, gather=[5, 0.03], bend=3, waves=3, mass=0.4, frames=80, pins=[1, 0.5], gap=0.010, seed=12),
}


def skirt(w):
    q = hung("chief-skirt", (24, 121))
    q[:, -1] = q[:, 0] = (q[:, 0] + q[:, -1]) / 2
    torn = ragged(121, 17, 0.095, 6)
    torn[-1] = torn[0]
    t = np.linspace(0, 1, 24)[:, None] ** 2.5
    q = q + (t * torn)[..., None] * unit(q[-1] - q[-4])[None]
    # Narrower where the cape hangs over it.
    q[..., 0::2] *= (1 - 0.30 * smooth(0.0, 0.7, t) * (1 - smooth(0.25, 0.75, np.cos(np.linspace(-math.pi, math.pi, 121)))))[..., None]
    p = w.patch(1300, 480, MAIN)
    goblin.weave(p, 5, 0.02)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.004, ink_at=0.007, pen_width=8, least=6)
    tone(p, [under(0.16, 0.02, 5)], CLOTH)
    tone(p, [[(u, 1), (u + 0.01, 0.78 - 0.1 * (k % 3)), (u + 0.018, 1)] for k, u in enumerate((0.04, 0.13, 0.22, 0.31, 0.44, 0.55, 0.63, 0.72, 0.84, 0.93))], SEAM)

    # A hem that was turned up and sewn, where it is still there, and a knee that went through.
    pen(p, [[(k, 0.80), (k + 0.05, 0.806), (k + 0.10, 0.80)] for k in (0.02, 0.15, 0.33, 0.44, 0.60, 0.74, 0.86)], 7, SEAM)
    sewn(p, [(0.565, 0.42), (0.625, 0.40), (0.632, 0.66), (0.57, 0.68)], "#6e5a41", "#b9a680", 13)
    stitches(p, [(0.425, 0.30), (0.432, 0.45), (0.42, 0.60)], 7, 22, "#b9a680", 5)

    def near(p_):
        k = smooth(0.78, 0.60, p_[:, 1]) * (0.14 + 0.40 * smooth(-0.04, 0.10, p_[:, 2]))
        s = smooth(-0.10, 0.10, p_[:, 0])
        return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}

    middle = q[..., 0].mean(1) * 0
    w.part.sheet(q, 0.012, p, near, away=np.stack([middle, q[..., 1].mean(1), middle], 1), lining_patch=w.patch(40, 40, (0, 90)), closed=True)


def stolen(p):
    """The cape was a banner: a sun on its back, as on the pennant, half its gold gone. Since then it has been mended, not washed."""
    u, v = p.grid()
    x, y = (u - 0.50) * p.w, (v - 0.47) * p.h
    r, a = np.hypot(x, y), np.arctan2(x, -y)
    ring = 15 - np.abs(r - 88)
    # Rays that taper, a long one and a short one by turns.
    turn = (a / (math.tau / 16) + 0.5) % 1 - 0.5
    long = np.where(np.floor(a / (math.tau / 16) + 0.5) % 2 == 0, 195, 158)
    ray = np.minimum(r - 112, (long - r) * 0.20 + 1.5 - np.abs(turn) * r * 0.39 * 1.0)
    heart = 40 - r
    sun = np.maximum(np.maximum(ring, ray), heart)
    worn = np.sin(x * 0.031 + 1.2) * np.sin(y * 0.040 + x * 0.012) + 0.45 * np.sin(x * 0.11 + y * 0.07) + 0.3 * np.sin(y * 0.19 - x * 0.05)
    left = np.minimum(sun, (worn + 0.55) * 14)
    wash(p, np.clip(sun / 2 + 0.5, 0, 1), (0.70, 0.66, 0.68))  # where the gold was, the cloth is darker
    from rat import dyed

    dyed(p, np.clip(left / 2 + 0.5, 0, 1), GILT)
    wash(p, np.clip((left - 0) / 2, 0, 1) * np.clip((4 - left) / 2, 0, 1), (0.72, 0.68, 0.66))
    p.emboss(lambda *_: 1.4 * np.clip(left / 5, 0, 1))
    # Mud, up to an uneven line.
    line = 0.80 + 0.035 * np.sin(u * 23) + 0.022 * np.sin(u * 61 + 1) + 0.012 * np.sin(u * 140)
    wash(p, np.clip((v - line) * p.h / 2, 0, 1), (0.74, 0.76, 0.80))
    # Three patches: a sack, a coat, a tabard. And a cut that somebody closed again.
    sewn(p, [(0.115, 0.36), (0.205, 0.33), (0.225, 0.47), (0.125, 0.50)], "#6e5a41", "#b9a680")
    sewn(p, [(0.735, 0.55), (0.83, 0.575), (0.815, 0.69), (0.72, 0.675)], "#3f4757", "#b9a680")
    sewn(p, [(0.335, 0.665), (0.40, 0.65), (0.415, 0.74), (0.34, 0.75)], (0, 118), "#b9a680", 14)
    cut = [(0.80, 0.20), (0.825, 0.29), (0.81, 0.38), (0.845, 0.46)]
    pen(p, [cut], 12, (0.30, 0.26, 0.28))
    stitches(p, cut, 9, 34, "#b9a680", 6)


def cape(w):
    rows, cols = 30, 105
    q = hung("chief-cape", (rows, cols))
    t = np.linspace(0, 1, rows)[:, None]
    torn = ragged(cols, 27, 0.16, 7)
    q = q + (t**5 * torn)[..., None] * unit(q[-1] - q[-4])[None]
    dark = (0, 152)  # a darker red than the skirt's
    p = w.patch(1200, 900, dark)
    goblin.weave(p, 9, 0.02)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.005, ink_at=0.010, pen_width=9, least=8)
    tone(p, [under(0.07, 0.01, 5)], CLOTH)
    tone(p, [[(u, 1), (u + 0.008, 0.84 - 0.06 * (k % 3)), (u + 0.016, 1)] for k, u in enumerate(np.linspace(0.05, 0.95, 13))], SEAM)
    stolen(p)
    # What is left of a golden border.
    for a, b in ((0.02, 0.17), (0.26, 0.38), (0.52, 0.71), (0.80, 0.97)):
        p.line([(a, 0.915), (b, 0.915)], 0.014, GILT)
    nears = []
    for k, u in enumerate(np.linspace(0.14, 0.86, 4)):
        c = int(u * (cols - 1))
        nears.append(w.swing(f"cape{k}", "chest", [q[r_, c] for r_ in (6, 13, 20, 29)], stiff=1.5, gravity=0.55, drag=0.45, radius=0.05))
    middle = np.linspace(0.14, 0.86, 4)
    flat = q.reshape(-1, 3)
    place = np.tile(np.linspace(0, 1, cols), rows)

    def near(p_):
        # Between which two chains a point hangs: by the nearest knot of the cloth.
        u = np.concatenate([place[((s[:, None] - flat[None]) ** 2).sum(-1).argmin(1)] for s in np.array_split(p_, 40)])
        share = np.clip(1 - np.abs(u[:, None] - middle) / (middle[1] - middle[0]), 0, 1) + 1e-9
        share[u < middle[0], 0] = share[u > middle[-1], -1] = 1
        share /= share.sum(1, keepdims=True)
        out = {}
        for k, n in enumerate(nears):
            for b, v in n(p_).items():
                out[b] = out.get(b, 0) + v * share[:, k]
        return out

    back = np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 0].mean(1) * 0 + 0.05], 1)
    w.part.sheet(q, 0.012, p, near, away=back, lining_patch=w.patch(40, 40, (0, 70)))
    # A roll of it round the neck, tied in front.
    a = np.linspace(0, math.tau, 48, endpoint=False)
    c = trunk(a, 1.215 - 0.075 * np.cos(a) * (np.cos(a) > 0) + 0.015, 0.004)
    top_ = np.stack([np.interp(a, np.linspace(68, 292, cols) * D, q[1, :, k]) for k in range(3)], 1)
    k = (smooth(60, 85, a / D) * smooth(300, 275, a / D))[:, None]
    c = c * (1 - k) + (top_ * [0.86, 1, 0.80] + [0, 0.004, 0]) * k
    r = 0.040 + 0.006 * np.sin(a * 7) + 0.010 * np.sin(a * 3 + 1)
    roll = w.patch(500, 80, dark)
    tone(roll, [wedge(u, 0.1, u + 0.05, 1, 0.03) for u in np.linspace(0.02, 0.9, 9)], CLOTH)
    pen(roll, [[(u, 0.1), (u + 0.03, 0.5), (u + 0.05, 0.95)] for u in np.linspace(0.02, 0.9, 9)], 6, SEAM)
    w.part.tube(c, r, roll, "chest", sides=9, loop=True)


def shoulder_plate(w):
    """A round plate with a crest and two smaller ones under it, made for a knight twice his size."""
    own = "outfit:chief:plate"
    w.bones[own] = ("chest", tuple(SHOULDER))
    out, up, ahead = np.array([0.66, 0.75, 0]), np.array([-0.75, 0.66, 0]), np.array([0, 0, 1.0])
    down = -up
    for k in (0, 1, 2):
        top = k == 2
        p = w.patch(1000 if top else 500, 420 if top else 150, PLATE)
        if top:
            # A bowl over the shoulder: from its crown out to its edge, all the way round. 0 degrees points down the arm.
            a, t = np.meshgrid(np.linspace(0, math.tau, 61), np.linspace(0, 1, 15))
            th = t * (88 + 10 * np.cos(a)) * D
            rr = 0.112 * (1 + 0.10 * smooth(0.82, 1, t))
            crest = 0.020 * np.exp(-((np.sin(a) * np.sin(th) / 0.10) ** 2)) * smooth(1.05, 0.7, t)
            dent = 0.020 * np.exp(-(((a - 0.85) / 0.30) ** 2) - ((t - 0.60) / 0.16) ** 2)
            rr = rr + crest - dent
            side = np.sin(th) * rr
            q = SHOULDER + [0.004, -0.022, 0] + (np.cos(th) * rr)[..., None] * out * 0.92 + (side * np.cos(a))[..., None] * down * (1.02 + 0.22 * np.clip(np.cos(a), 0, 1))[..., None] + (side * np.sin(a))[..., None] * ahead * 1.02
            p.rect(0, 0.90, 1, 1, WORN)
            p.line([(0, 0.85), (1, 0.85)], 0.006, CUT)
            for u in np.linspace(0.03, 0.97, 14):
                p.dot(u, 0.945, 0.007, CUT)
            for u0 in (0.10, 0.83):  # the hard light, on either side of the crest
                p.poly([(u0, 0.66), (u0 + 0.02, 0.44), (u0 + 0.055, 0.32), (u0 + 0.07, 0.36), (u0 + 0.045, 0.52), (u0 + 0.03, 0.70)], GLEAM)
            for line_ in ([(0.02, 0.72), (0.06, 0.50)], [(0.17, 0.80), (0.20, 0.66)], [(0.90, 0.78), (0.94, 0.58)], [(0.145, 0.50), (0.19, 0.44)]):
                p.line(line_, 0.004, WORN)
            pen(p, [[(0.10, 0.52), (0.135, 0.60), (0.17, 0.56)], [(0.115, 0.70), (0.14, 0.62), (0.15, 0.48)]], 7, SEAM)
        else:
            u, t = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(0, 1, 6))
            b = u * 86 * D
            along = (0.118, 0.078)[k] + 0.052 * t + 0.010 * (1 - np.abs(u))
            rr = (0.094, 0.100)[k] * (1 + 0.10 * t)
            q = SHOULDER + [0.012, -0.022, 0] + along[..., None] * [0.95, -0.32, 0] + (rr * np.cos(b))[..., None] * [0.32, 0.95, 0] + (rr * 1.12 * np.sin(b))[..., None] * ahead
            p.rect(0, 0.74, 1, 1, WORN)
            p.line([(0, 0.70), (1, 0.70)], 0.008, CUT)
        hold = lambda p_, m=(0.50, 0.36, 0.14)[k]: {"leftUpperArm": np.full(len(p_), m), own: np.full(len(p_), 1 - m)}
        w.part.sheet(q, 0.009, p, hold, away=SHOULDER - out * 0.05, lining_patch=w.patch(30, 30, "#2a2624"), closed=top)
        w.part.tube(q[-1, :-1] if top else q[-1], 0.0062, w.patch(30, 30, WORN), hold, sides=6, loop=top)
    # The strap that holds it, across the breast.
    t = np.linspace(0, 1, 34)
    p = w.patch(400, 44, STRAP)
    p.line([(0, 0.15), (1, 0.15)], 0.004, "#7d6a4c").line([(0, 0.85), (1, 0.85)], 0.004, "#7d6a4c")
    front = trunk(np.interp(t, [0, 0.5, 1], [0.95, -0.35, -1.45]), np.interp(t, [0, 1], [1.17, 0.90]), 0.022)
    band(w, front, 0.046, 0.009, p)
    back = trunk(np.interp(t, [0, 1], [-1.45, -3.9]), np.interp(t, [0, 1], [0.90, 1.14]), 0.030)
    band(w, back, 0.046, 0.009, p)


def belt(w):
    a = np.linspace(-math.pi, math.pi, 61)
    y = 0.765 + 0.012 * np.sin(a + 1)
    p = w.patch(900, 90, LEATHER)
    p.line([(0, 0.12), (1, 0.12)], 0.004, "#7d6a4c").line([(0, 0.88), (1, 0.88)], 0.004, "#7d6a4c")
    for u in np.linspace(0.03, 0.97, 18):
        if abs(u - 0.5) > 0.07:
            p.dot(u, 0.5, 0.008, BRASS)
    c = trunk(a, y, 0.030)
    rows = np.stack([c + [0, dy, 0] + unit(c * [1, 0, 1]) * out for dy, out in ((0.040, -0.004), (0.030, 0.004), (-0.030, 0.004), (-0.040, -0.004))])
    w.part.sheet(rows, 0.012, p, "hips", away=np.array([0, 0.765, 0]), closed=True)
    # The buckle, as large as his fist, with a cross in it.
    m = trunk(np.array(0.0), np.array(0.765), 0.050)
    brass = w.patch(40, 40, BRASS)
    r = np.linspace(0, math.tau, 5)[:-1] + math.pi / 4
    corners = m + np.stack([np.cos(r) * 0.078, np.sin(r) * 0.066, 0 * r], 1)
    ring = np.vstack([np.linspace(corners[k], corners[(k + 1) % 4], 6)[:-1] for k in range(4)])
    w.part.tube(ring, 0.0115, brass, "hips", sides=8, loop=True)
    w.part.tube([m - [0.05, 0, 0.002], m + [0.052, 0, 0.008]], 0.0085, brass, "hips", sides=7)
    w.part.blob(m, (0.024, 0.024, 0.014), brass, "hips", n=8)
    # A gauntlet off one of those who came for him.
    at = trunk(np.array(1.15), np.array(0.745), 0.048)
    near = w.swing("glove", "hips", [at, at + [0.008, -0.09, 0.008], at + [0.012, -0.20, 0.010]], stiff=0.8, gravity=0.7, drag=0.4, radius=0.03)
    steel, dark = w.patch(60, 80, PLATE), w.patch(30, 30, CUT)
    pen(steel, [[(0.0, 0.5), (0.5, 0.55), (1, 0.5)]], 6, SEAM)
    turnd = np.linspace(0, 1, 6)[:, None]
    w.part.tube(at + turnd * [0.006, -0.085, 0.006], [0.048, 0.044, 0.038, 0.033, 0.030, 0.030], steel, near, sides=11)
    w.part.blob(at + [0.010, -0.120, 0.010], (0.030, 0.040, 0.038), steel, near, square=(0.7, 0.7), n=8)
    for k in range(4):
        z = 0.027 - k * 0.018
        root = at + [0.012, -0.145, 0.010 + z]
        w.part.tube([root, root + [0.004, -0.030, 0.002], root + [-0.006, -0.058, 0.002]], [0.0105, 0.0105, 0.008], steel if k % 2 else dark, near, sides=6)


def standard(w):
    """A lance broken short, bound to his back; its pennant has kept its colour."""
    low, high = np.array([0.060, 0.66, -0.225]), np.array([-0.120, 1.86, -0.300])
    way = unit(high - low)
    wood = w.patch(60, 700, WOOD)
    pen(wood, [[(0.3, k), (0.35, k + 0.05), (0.3, k + 0.1)] for k in np.linspace(0.02, 0.85, 8)], 5, SEAM)
    w.part.tube(low + (high - low) * np.linspace(0, 1, 12)[:, None], np.linspace(0.0165, 0.0135, 12), wood, "chest", sides=8)
    # Rope where it is bound to the strap.
    for d in (0.30, 0.335, 0.37):
        c = low + way * d
        a = np.linspace(0, math.tau, 12, endpoint=False)
        side = unit(np.cross(way, [0, 0, 1.0]))
        w.part.tube(c + np.cos(a)[:, None] * side * 0.023 + np.sin(a)[:, None] * np.cross(side, way) * 0.023, 0.0085, w.patch(30, 30, goblin.ROPE), "chest", sides=6, loop=True)
    # The head of the lance, one edge broken off.
    steel = w.patch(80, 160, PLATE)
    steel.poly([(0.0, 0), (0.5, 0), (0.5, 1), (0.0, 1)], WORN)
    side = unit(np.cross(way, [0.0, 0.0, 1.0]))
    deep = np.cross(side, way)
    t = np.array([0, 0.10, 0.28, 0.55, 0.8, 1.0])
    left, right = np.array([0.012, 0.020, 0.052, 0.036, 0.020, 0.001]), np.array([0.012, 0.020, 0.048, 0.022, 0.017, 0.001])
    rows = [high - way * 0.02 + way * 0.25 * k + np.array([side * l_, deep * 0.010, -side * r_, -deep * 0.010, side * l_]) for k, l_, r_ in zip(t, left, right)]
    w.part.grid(np.array(rows), steel, "chest", away=high + way * 0.25 * t[:, None])
    w.part.tube([high - way * 0.05, high + way * 0.01], [0.020, 0.018], w.patch(20, 20, BRASS), "chest", sides=8)
    # The pennant: from the pole back and to his right, torn into two tails.
    rows, cols = 12, 34
    s, v = np.meshgrid(np.linspace(0, 1, cols), np.linspace(0, 1, rows))
    long = 0.62
    fly = unit(np.array([-0.62, -0.10, -0.55]))
    wave = 0.045 * np.sin(s * 8.5 + v * 0.8) * s**0.7
    tall = 0.235 * (1 - 0.42 * s)
    fork = np.where(np.abs(v - 0.5) < 0.5, 1 - 0.34 * (1 - np.abs(2 * v - 1)) ** 1.0, 1)
    edge = ragged(rows, 4, 0.10, 2)[:, None]
    along = s * (long * fork + edge * s)
    out = unit(np.cross(fly, way))
    q = high - way * 0.075 + along[..., None] * fly - ((v * tall) + 0.04 * s)[..., None] * way + wave[..., None] * out
    p = w.patch(700, 280, MAIN)
    folds(p, q, CLOTH, SEAM, wide=4, depth=0.006, ink_at=0.02, pen_width=6, least=6)
    tone(p, [wedge(u, 0, u + 0.02, 1, 0.05) for u in (0.16, 0.5, 0.82)], CLOTH)
    p.line([(0.03, 0.10), (0.9, 0.10)], 0.022, GILT).line([(0.03, 0.90), (0.62, 0.90)], 0.022, GILT)
    p.dot(0.27, 0.5, 0.062, GILT).dot(0.27, 0.5, 0.034, MAIN)
    near = w.swing("pennant", "chest", [q[6, c] for c in (0, 9, 18, 26, 33)], stiff=1.1, gravity=0.12, drag=0.30, radius=0.02)
    w.part.sheet(q, 0.007, p, near, away=q.mean((0, 1)) - out * 3)
    for r_ in (0, -1):
        w.part.tube([q[r_, 0] - fly * 0.012, q[r_, 0] + fly * 0.012], 0.017, w.patch(20, 20, goblin.ROPE), "chest", sides=6)


def rings(w):
    """Gold in his ears, three in one and one in the other."""
    gold = w.patch(30, 30, BRASS)
    for side, places in (("left", (0.30, 0.44, 0.58)), ("right", (0.42,))):
        path = goblin.HEAD + np.array(bent([np.array(goblin.EARS[side][0]) * [0.75, 1, 1], *goblin.EARS[side]], 60))
        for k in places:
            i = int(k * 59)
            across = unit(np.cross(unit(path[i + 1] - path[i - 1]), [0, -0.35, 1.0]))
            c = path[i] - across * np.sign(across[1]) * (0.066 * (1.02 - 0.5 * k**2) + 0.008)
            a = np.linspace(0, math.tau, 14, endpoint=False)

            big = 0.034 if side == "right" else 0.024
            w.part.tube(c + np.stack([np.sin(a) * big * 0.35, np.cos(a) * big, np.sin(a) * big], 1), 0.0075, gold, lambda p_, side=side, x=path[i : i + 1]: {n: np.repeat(v, len(p_)) for n, v in goblin.ear_weights(x, side).items()}, sides=7, loop=True)


def outfit():
    from pack import Entry

    w = Wear("outfit:chief")
    skirt(w)
    belt(w)
    cape(w)
    shoulder_plate(w)
    standard(w)
    rings(w)
    m = w.part.mark()
    wound(w, [(0.10, 0.185, 0.002), (0.10, 0.12, -0.002), (0.10, 0.070, -0.006)], [0.042, 0.038, 0.041], 3, on_leg, MAIN, 0.2)
    wound(w, [ELBOW + [0.13, 0, 0], ELBOW + [0.22, 0, 0], WRIST - [0.015, 0, 0]], [0.046, 0.041, 0.035], 4, on_arm, LEATHER, 0.6)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


PARTS = [n for n in goblin.PARTS if not n.startswith("outfit")] + ["outfit:chief", "outfit:hask"]
FORM["outfit:hask:skull"] = ((1.80, 1.80, 1.80), (0.085, -0.055, 0.045))


def make(name):
    if name == "outfit:hask":
        import hask

        return hask.outfit()
    return outfit() if name.startswith("outfit") else body() if name == "body" else goblin.make(name)
