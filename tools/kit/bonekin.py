"""Two more skeleton warriors, archers and priests, so that a pack is no row of twins: other outlines on the bones of `bones.py`.

The first has a pointed helmet, bare ribs and one shoulder plate. The footman is broad: a wide brim and a
breastplate. The straggler is slight: a bare skull bound over one eye, and half a cape. Of the archers, the
first has a hood and a cloak to its calves, the hunter a beaked cap with a feather, and the pincushion the
arrows of those who shot better. The first priest has a hat split into two horns, the rayed one a crown
of ribs on its bare skull, and the hatted one a tall drum on its head and a collar like a plate.
"""

import math

import numpy as np

from boneclothes import closed, cloth, mantle, middle_of, quiver, robe, sleeves, swinging, torn_hem, veil
from bones import CLOTH, D, ELBOW, HEAD, IRON, LEATHER, LINEN, MAIN, OWN, RUST, SEAM, SOOT, STRAP, THREAD, TRIM, VOID, WRIST, BRIGHT, Wear, _h, belt, jaw, on_arm, on_leg, rags, rusty, trunk, whole, wound
from drawn import hung, muddy, pen, quad, seam, sewn, stitches, tone, wedge
from mesh import curve, smooth, unit
from outfits import weave
from felt import felt, feather
from solid import around, bent, cast, ragged


def strap(w, line, wide, weights, colour=STRAP, inside=(0, 1.3, 0)):
    """A strip of leather along a line, its broad side away from `inside`."""
    line = np.asarray(line, float)
    along = unit(np.gradient(line, axis=0))
    out = line - np.asarray(inside, float)
    side = unit(np.cross(along, out))
    p = w.patch(50, 260, colour)
    p.line([(0.14, 0), (0.14, 1)], 0.05, "#7d6a4c").line([(0.86, 0), (0.86, 1)], 0.05, "#7d6a4c")
    w.part.sheet(np.stack([line - side * wide / 2, line + side * wide / 2], 1), 0.007, p, weights, away=line - unit(out) * 0.1)


def small(w):
    """Its picture is smaller than the first warrior's: nobody sees one of a pack from near, and a pack has to be fetched."""
    w.part.atlas.final = 768
    return w


def rivet(w, at, weights, r=0.011):
    w.part.blob(at, (r, r, r * 0.8), w.patch(20, 20, BRIGHT), weights, n=6)


# --- the footman -------------------------------------------------------------------------------------------


def kettle(w):
    """A round hat of iron with a brim as wide as the shoulders are not: from above it is a plate. A piece of the brim is gone."""
    base = _h(0, 0.128, -0.012)
    a = around(49)
    f = curve([0, 0.04, 0.09, 0.30, 0.36, 0.42, 0.62, 0.82, 1], [[1.86, -0.030], [1.92, -0.026], [1.90, -0.016], [1.12, 0.028], [1.07, 0.040], [1.05, 0.062], [0.93, 0.118], [0.58, 0.160], [0.002, 0.176]])(np.linspace(0, 1, 25))
    r, y = f[:, :1], f[:, 1:]
    out = np.clip((r - 1.1) / 0.8, 0, 1)
    bite = np.exp(-(((a + 0.95) / 0.20) ** 2)) * (1 + 0.25 * np.sin(a * 41))
    r = r - 0.36 * out * bite
    # The brim waves, and one side was trodden on.
    y = y + out * (0.012 * np.sin(a * 2 + 0.7) - 0.026 * np.exp(-(((a - 1.5) / 0.55) ** 2)))
    q = np.stack([0.112 * r * np.sin(a), y + 0 * a, (0.144 - 0.022 * out) * r * np.cos(a)], -1) + base
    q[:, -1] = q[:, 0]
    p = w.patch(1000, 420, IRON)
    rusty(p, 31, [(u, 0.33) for u in (0.04, 0.17, 0.29, 0.44, 0.58, 0.66, 0.81, 0.93)], 0.26, 0.018, -1, 0.05)
    rusty(p, 32, [(0.12, 0.44), (0.40, 0.44), (0.73, 0.44), (0.88, 0.44)], 0.30, 0.016, 1, 0)
    tone(p, [[(0, 0.27), (1, 0.27), (1, 0.37), (0, 0.37)], [(0.02, 0.37), (0.22, 0.37), (0.22, 1), (0.02, 1)]], (0.62, 0.60, 0.64))
    p.line([(0, 0.035), (1, 0.035)], 0.022, BRIGHT)
    p.line([(0, 0.40), (1, 0.40)], 0.010, BRIGHT)
    for u in np.arange(0.04, 1, 0.1):
        p.dot(u, 0.385, 0.008, BRIGHT, squash=2.2)
    pen(p, [[(0.62, 0.95), (0.60, 0.8), (0.63, 0.68), (0.61, 0.56)]], 8, VOID)
    middle = base + np.stack([y[:, 0] * 0, np.linspace(-0.05, 0.10, 25), y[:, 0] * 0], 1)
    w.part.sheet(q, 0.008, p, "head", away=middle, lining_patch=w.patch(40, 40, SOOT), closed=True)
    # What holds it on: a strap from side to side under the jaw.
    half = [(0.117, 0.165, 0.004), (0.104, 0.100, 0.012), (0.088, 0.030, 0.026), (0.058, -0.022, 0.050)]
    line = bent([_h(*k) for k in [*half, (0, -0.040, 0.062), *[(-x, y_, z) for x, y_, z in half[::-1]]]], 31)
    strap(w, line, 0.024, "head", inside=_h(0, 0.09, 0.03))


def breastplate(w):
    """Front and back, buckled together at the shoulders and under the arms. Something went in at the front."""
    for back in (False, True):
        u, t = np.linspace(-1, 1, 33)[None], np.linspace(0, 1, 17)[:, None]
        a = u * 74 * D
        neck = 0.062 * np.exp(-((u / 0.42) ** 2)) * (0.5 if back else 1)
        arm = 0.125 * np.abs(u) ** 3.5
        top, low = 1.462 - neck - arm, 1.035 - 0.022 * np.cos(a)
        y = top + (low - top) * t
        ridge = 0.020 * np.exp(-((u / 0.13) ** 2)) * smooth(0.02, 0.3, t) * (not back)
        dent = 0.030 * np.exp(-(((u - 0.42) / 0.16) ** 2) - ((t - 0.62) / 0.13) ** 2) * (not back)
        flare = 0.020 * smooth(0.86, 1.0, t)
        # Behind, it stands off far enough for the spine to have room under it.
        spine = 0.040 * np.exp(-((u / 0.34) ** 2)) * back
        q = trunk(a + math.pi * back, y, 0.026 + ridge - dent + flare + spine)
        p = w.patch(640, 520, IRON)
        rusty(p, 41 + back, [(0.16, 0.16), (0.34, 0.10), (0.58, 0.10), (0.72, 0.60), (0.86, 0.20)], 0.42, 0.022, 1, 0.07)
        tone(p, [[(0, 0), (0.30, 0), (0.36, 0.5), (0.30, 1), (0, 1)]] if not back else [[(0.62, 0), (1, 0), (1, 1), (0.66, 1)]], (0.64, 0.62, 0.66))
        p.line([(0, 0.025), (1, 0.025)], 0.020, BRIGHT).line([(0, 0.93), (1, 0.93)], 0.012, BRIGHT)
        p.line([(0.015, 0), (0.015, 1)], 0.012, BRIGHT).line([(0.985, 0), (0.985, 1)], 0.012, BRIGHT)
        if not back:
            p.line([(0.5, 0.12), (0.5, 0.92)], 0.012, BRIGHT)
            # The hole, its bright lips, and what ran from it.
            p.poly([(0.36, 0.40), (0.395, 0.34), (0.415, 0.41), (0.40, 0.52), (0.375, 0.50)], SOOT)
            p.line([(0.355, 0.41), (0.395, 0.33), (0.422, 0.41)], 0.010, BRIGHT)
            pen(p, [[(0.40, 0.52), (0.42, 0.60), (0.40, 0.68)], [(0.36, 0.40), (0.32, 0.37), (0.29, 0.38)]], 7, VOID)
        w.part.sheet(q, 0.009, p, "chest", away=np.stack([y[:, 0] * 0, y.mean(1), y[:, 0] * 0], 1), lining_patch=w.patch(40, 40, SOOT))
    for m in (1, -1):
        front, rear = trunk(np.array(m * 0.66), np.array(1.405), 0.036), trunk(np.array(math.pi - m * 0.66), np.array(1.405), 0.036)
        x = 0.128 * m
        line = bent([front, front + [0, 0.035, -0.006], [x, 1.476, 0.045], [x, 1.484, 0.0], [x, 1.476, -0.050], rear + [0, 0.035, 0.006], rear], 21)
        strap(w, line, 0.040, "chest", LEATHER, inside=(x, 1.36, 0))
        for at in (front, rear):
            rivet(w, at + unit(at * [1, 0, 1]) * 0.008, "chest", 0.013)
        for y in (1.110, 1.225):
            side = trunk(np.linspace(62, 118, 13) * D * m, np.full(13, y), 0.036)
            strap(w, side, 0.030, "chest", LEATHER, inside=(0, y, 0))
            rivet(w, side[1] * [1.02, 1, 1.02], "chest")


def footman():
    from pack import Entry

    w = small(Wear("outfit:footman"))
    jaw(w.part, OWN, 0.012)
    kettle(w)
    breastplate(w)
    # What is left of a coat: whole behind and at the sides, open in front.
    rags(w, MAIN, [(-38, 40, 0.30), (2, 34, 0.20), (44, 50, 0.44), (92, 52, 0.50), (140, 52, 0.46), (188, 52, 0.52), (236, 52, 0.47), (284, 50, 0.38)], seed=17, flare=0.095)
    belt(w)
    m = w.part.mark()
    wound(w, [(0.107, 0.30, 0.0), (0.107, 0.20, -0.002), (0.105, 0.105, -0.008)], [0.048, 0.044, 0.041], 5, on_leg, LEATHER, 0.35)
    wound(w, [ELBOW + [0.13, 0, 0], ELBOW + [0.20, 0, 0], WRIST - [0.012, 0, 0]], [0.046, 0.044, 0.042], 4, on_arm, LINEN, 0.1)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


# --- the straggler -------------------------------------------------------------------------------------------


def bandage(w):
    """A strip of linen round the bare skull, down over its left eye, knotted behind."""
    a = np.linspace(-math.pi, math.pi, 73)
    mid = 0.158 - 0.052 * np.exp(-(((a - 0.42) / 0.62) ** 2)) + 0.010 * np.cos(a + 2.4)
    rows = []
    for k, dy in enumerate((0.027, 0.020, 0.007, -0.007, -0.020, -0.027)):
        y = mid + dy + 0.003 * np.sin(a * 5 + k)
        net = [cast(whole, _h(0, float(yy), -0.010), np.array([[[math.sin(b), 0, math.cos(b)]]]), 0.25)[0, 0] for b, yy in zip(a, y)]
        rows.append(np.array(net))
    q = np.stack(rows)
    out = unit((q - _h(0, 0, -0.010)) * [1, 0, 1])
    q = q + out * np.array([0.003, 0.009, 0.011, 0.011, 0.009, 0.003])[:, None, None]
    # It spans the eye it covers, and the temples.
    for _ in range(6):
        ring = (np.roll(q[:, :-1], 1, 1) + np.roll(q[:, :-1], -1, 1)) / 2
        far = np.hypot(q[:, :-1, 0], q[:, :-1, 2] - HEAD[2]) < np.hypot(ring[..., 0], ring[..., 2] - HEAD[2])
        q[:, :-1] = np.where(far[..., None], ring, q[:, :-1])
    q[:, -1] = q[:, 0]
    p = w.patch(700, 90, LINEN)
    weave(p, 44, 0.015)
    pen(p, [[(0, v), (0.25, v + 0.12), (0.5, v - 0.05), (0.75, v + 0.1), (1, v)] for v in (0.30, 0.62)], 6, SEAM)
    tone(p, [[(0, 0.72), (1, 0.72), (1, 1), (0, 1)]], CLOTH)
    p.dot(0.565, 0.55, 0.035, "#4d3a2c", squash=0.6)
    w.part.sheet(q, 0.006, p, "head", away=np.stack([q[:, 0, 0] * 0, q.mean(1)[:, 1], q[:, 0, 0] * 0 + HEAD[2]], 1), lining_patch=w.patch(20, 20, LINEN), closed=True)
    knot = q[2, 0] + [0, 0, -0.012]
    w.part.blob(knot, (0.022, 0.018, 0.014), p, "head", n=7)
    ends = w.patch(60, 260, LINEN)
    weave(ends, 45, 0.02)
    tone(ends, [wedge(0.3, 0.1, 0.4, 1, 0.3)], CLOTH)
    for k, (dx, long) in enumerate(((0.030, 0.200), (-0.034, 0.145))):
        path = np.array(bent([knot, knot + [dx * 0.6, -long * 0.35, -0.035], knot + [dx * 1.5, -long, -0.040]], 9))
        near = w.swing(f"bandage{k}", "head", [path[0], path[4], path[-1]], stiff=0.7, gravity=0.5, drag=0.4, radius=0.02)
        wide = np.linspace(0.013, 0.021, 9)[:, None] * [1, 0, 0]
        w.part.sheet(np.stack([path - wide, path + wide], 1), 0.005, ends, near, away=path + [0, 0, 0.1])


def half_cape(w):
    """What is left of a cloak: over the shield arm's shoulder and half the back, to the hip. A bone holds it on the breast."""
    full = hung("boneclothes-cloak", (32, 105))
    q = full[:18, 40::2] if full[0, -1, 0] > 0 else full[:18, :65:2]
    q = torn_hem(q, 61, 0.24, 6, 4)
    p = cloth(w, q, (760, 520), MAIN, 62, 8)
    muddy(p, 0.82, 7)
    seam(p, [(0.50, 0.04), (0.505, 0.5), (0.50, 0.96)], THREAD)
    sewn(p, quad(0.24, 0.36, 0.15, 0.20, 0.1), "#54483a", THREAD, 15)
    stitches(p, [(0.72, 0.18), (0.75, 0.32), (0.72, 0.46)], 6, 30, THREAD, 6)
    for u, v, r in ((0.30, 0.62, 0.024), (0.68, 0.52, 0.016)):
        p.dot(u, v, r, (0, 66), squash=1.5)
    near = swinging(w, "halfcape", q, "chest", (4, 8, 12, 17), 3, stiff=1.6, gravity=0.8, drag=0.5, radius=0.05)
    w.part.sheet(q, 0.011, p, near, away=middle_of(q, 0.05), lining_patch=w.patch(40, 40, (0, 84)))
    a = np.linspace(0, math.tau, 48, endpoint=False)
    c = trunk(a, 1.470 - 0.050 * np.cos(a) * (np.cos(a) > 0), 0.0) * [0.92, 1, 1.02]
    roll = w.patch(500, 80, MAIN)
    tone(roll, [wedge(u, 0.1, u + 0.05, 1, 0.03) for u in np.linspace(0.02, 0.9, 9)], CLOTH)
    hold = lambda p_: {"chest": 0 * p_[:, 0] + 0.8, "neck": 0 * p_[:, 0] + 0.2}
    w.part.tube(c, 0.028 + 0.006 * np.sin(a * 6 + 1), roll, hold, sides=9, up=(0, 1, 0), loop=True)
    at = trunk(np.array(-0.15), np.array(1.424), 0.032)
    pin = w.patch(40, 80, OWN)
    w.part.tube(at + np.linspace(-1, 1, 9)[:, None] * [0.062, -0.026, 0.002], 0.0115 * np.array([1.4, 1.5, 0.9, 0.75, 0.7, 0.75, 0.9, 1.5, 1.4]), pin, hold, sides=8)


def straggler():
    from pack import Entry

    w = small(Wear("outfit:straggler"))
    jaw(w.part, OWN, 0.020)
    bandage(w)
    half_cape(w)
    rags(w, TRIM, [(-30, 40, 0.24), (16, 46, 0.34), (66, 44, 0.22), (112, 48, 0.30), (166, 50, 0.26), (220, 48, 0.33), (272, 48, 0.25)], seed=29, flare=0.05)
    belt(w, buckle=False)
    m = w.part.mark()
    wound(w, [(0.107, 0.33, 0.0), (0.107, 0.22, -0.002), (0.105, 0.105, -0.008)], [0.046, 0.043, 0.040], 6, on_leg, LINEN, 0.7)
    n = w.part.mark()
    wound(w, [ELBOW + [0.07, 0, 0], ELBOW + [0.18, 0, 0], WRIST - [0.012, 0, 0]], [0.047, 0.044, 0.040], 6, on_arm, LINEN, 0.6)
    count = len(w.part.chunks) - n
    w.part.mirror(n)
    del w.part.chunks[n : n + count]
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


# --- the hunter ------------------------------------------------------------------------------------------------


def shoulder_cape(w):
    q = torn_hem(closed(hung("boneclothes-mantle", (22, 97))[:, ::2]), 71, 0.07, 5, 3, ring=True)
    p = cloth(w, q, (900, 340), MAIN, 72, 6, 0.12)
    seam(p, [(0.0, 0.74), (0.25, 0.75), (0.5, 0.73), (0.75, 0.75), (1, 0.74)], THREAD)
    sewn(p, quad(0.13, 0.45, 0.10, 0.28, -0.08), "#4b4438", THREAD, 15)
    stitches(p, [(0.90, 0.25), (0.91, 0.42), (0.90, 0.58)], 6, 26, THREAD, 6)

    def near(p_):
        k = 0.16 * smooth(0.18, 0.28, np.abs(p_[:, 0])) * smooth(1.51, 1.36, p_[:, 1])
        up = 0.6 * smooth(1.45, 1.52, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": (1 - k) * (1 - up), "neck": (1 - k) * up, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    w.part.sheet(q, 0.011, p, near, away=middle_of(q), lining_patch=w.patch(40, 40, (0, 70)), closed=True)


def hunter():
    from pack import Entry

    w = small(Wear("outfit:hunter"))
    # A beak before, turned up behind.
    ahead = lambda a: smooth(-0.1, 1.0, np.cos(a))
    felt(w, _h(0, 0.140, -0.016), 0.116, 0.146, 0.135, lambda a: 0.045 + 0.150 * ahead(a) ** 2, lambda a: 0.075 * (1 - ahead(a)) - 0.02 * ahead(a), TRIM, SOOT, seed=81)
    feather(w, _h(0.120, 0.165, 0.030), [(0.030, 0.10, -0.06), (0.045, 0.20, -0.18), (0.030, 0.23, -0.34)], 0.036, "#a8a08a")
    shoulder_cape(w)
    quiver(w, 0.045)
    rags(w, TRIM, [(-20, 50, 0.26), (36, 50, 0.38), (92, 52, 0.30), (150, 50, 0.36), (206, 50, 0.30), (262, 52, 0.40), (310, 46, 0.24)], seed=83, flare=0.06)
    belt(w)
    m = w.part.mark()
    wound(w, [(0.107, 0.36, 0.0), (0.107, 0.22, -0.002), (0.105, 0.105, -0.008)], [0.048, 0.044, 0.041], 6, on_leg, LEATHER, 0.7)
    wound(w, [ELBOW + [0.09, 0, 0], ELBOW + [0.18, 0, 0], WRIST - [0.012, 0, 0]], [0.046, 0.043, 0.040], 5, on_arm, LEATHER, 0.6)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


# --- the pincushion ----------------------------------------------------------------------------------------------


def stuck(w, at, way, long, weights, shaft, plume):
    """An arrow that hit: its feathers out here, its point somewhere inside."""
    at, d = np.asarray(at, float), unit(np.asarray(way, float))
    end = at + d * long
    w.part.tube(np.array([at - d * 0.05, end]), 0.0075, shaft, weights, sides=6)
    for turn_ in (0.4, 0.4 + math.pi / 2):
        side = unit(np.cross(d, [math.sin(turn_), 0.3, math.cos(turn_)]))
        s = np.linspace(0, 1, 6)[:, None]
        mid = end - d * (0.125 * s + 0.004)
        wide = 0.032 * curve([0, 0.2, 0.8, 1], [0.55, 1, 0.95, 0.2])(s[:, 0])[:, None]
        w.part.sheet(np.stack([mid - side * wide, mid, mid + side * wide], 1), 0.005, plume, weights, away=end + np.cross(d, side) * 9)


def scarf(w):
    """Wound twice round the neck, its ends as long as a leg."""
    a = np.linspace(0, math.tau, 40, endpoint=False)
    for y, r, wide in ((1.468, 0.040, 1.0), (1.505, 0.034, 0.86)):
        c = trunk(a, y - 0.045 * np.cos(a) * (np.cos(a) > 0), 0.012) * [wide, 1, wide]
        p = w.patch(400, 80, MAIN)
        tone(p, [wedge(u, 0.1, u + 0.05, 1, 0.03) for u in np.linspace(0.02, 0.9, 8)], CLOTH)
        w.part.tube(c, r + 0.006 * np.sin(a * 5 + y * 90), p, lambda p_: {"chest": 0 * p_[:, 0] + 0.6, "neck": 0 * p_[:, 0] + 0.4}, sides=9, up=(0, 1, 0), loop=True)
    for k, (x, long, out) in enumerate(((-0.075, 0.86, 0.09), (0.070, 0.62, 0.14))):
        top = trunk(np.array(math.pi - x * 4), np.array(1.470), 0.020)
        path = np.array(bent([top, top + [x * 0.3, -long * 0.3, -0.055 - out * 0.4], top + [x * 0.8, -long * 0.65, -0.05 - out * 0.8], top + [x * 1.1, -long, -0.05 - out]], 15))
        half = np.linspace(0.042, 0.062, 15)[:, None, None] * np.linspace(-1, 1, 7)[None, :, None] * np.array([1.0, 0, 0])
        q = path[:, None] + half
        q[..., 2] += 0.012 * np.sin(np.linspace(0, 9, 15))[:, None] * np.linspace(-1, 1, 7)[None]
        q[-1, :, 1] += ragged(7, 90 + k, 0.07, 2)
        p = w.patch(150, 620, MAIN)
        weave(p, 91 + k, 0.01)
        tone(p, [wedge(0.3, 0.05, 0.25, 1, 0.14), wedge(0.75, 0.2, 0.8, 1, 0.12)], CLOTH)
        for v in (0.86, 0.91):
            p.line([(0, v), (1, v)], 0.025, (0, 120))
        near = w.swing(f"scarf{k}", "chest", [path[j] for j in (0, 4, 8, 11, 14)], stiff=0.9, gravity=0.6, drag=0.4, radius=0.03)
        w.part.sheet(q, 0.009, p, near, away=path + [0, 0, 0.3], lining_patch=w.patch(30, 30, (0, 100)))


def pincushion():
    from pack import Entry

    w = small(Wear("outfit:pincushion"))
    jaw(w.part, OWN, 0.016)
    scarf(w)
    shaft, plume = w.patch(20, 60, "#7a6242"), w.patch(60, 120, "#a39a84")
    pen(plume, [[(0.1, k), (0.5, k + 0.08), (0.9, k)] for k in (0.1, 0.3, 0.5, 0.7)], 5, SEAM)
    for at, way, long in (((0.045, 0.245, -0.03), (0.30, 1.0, -0.25), 0.27), ((-0.085, 0.205, -0.05), (-0.75, 0.75, -0.35), 0.24), ((-0.010, 0.215, -0.125), (-0.05, 0.62, -0.90), 0.26)):
        stuck(w, _h(*at), way, long, "head", shaft, plume)
    quiver(w)
    rags(w, TRIM, [(24, 44, 0.34), (70, 50, 0.52), (120, 50, 0.60), (170, 50, 0.56), (220, 50, 0.62), (270, 50, 0.50), (326, 40, 0.26)], seed=97, flare=0.11)
    belt(w)
    m = w.part.mark()
    wound(w, [(0.107, 0.215, 0.002), (0.107, 0.16, -0.002), (0.105, 0.105, -0.008)], [0.045, 0.041, 0.040], 4, on_leg, LINEN, 0.2)
    wound(w, [ELBOW + [0.12, 0, 0], ELBOW + [0.18, 0, 0], WRIST - [0.012, 0, 0]], [0.046, 0.043, 0.040], 4, on_arm, LINEN, 0.6)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


# --- the priests ---------------------------------------------------------------------------------------------------


def crown(w):
    """Ribs that stand in a ring on its brow and lean outwards, highest behind, with cloth between them. One is broken off."""
    n = 14
    ray = np.linspace(-math.pi, math.pi, n + 1)
    longs = 0.275 - 0.085 * np.cos(ray) + np.array([0, 0.02, -0.01, 0.01, -0.02, 0, 0.01, 0, -0.01, 0.015, -0.13, 0.01, -0.01, 0.02, 0])

    def place(b, k, long):
        """Up a rib at the angle `b` (0 is ahead): `k` of its length."""
        out = 1 + 0.62 * k**0.8 - 0.16 * k**3
        y = 0.142 - 0.030 * (1 - np.cos(b)) * 0.5 + long * k
        return _h(0, 0, 0) + np.stack([0.114 * out * np.sin(b), y, 0.143 * out * np.cos(b) - 0.022 - 0.30 * long * k], -1)

    b = np.linspace(-math.pi, math.pi, n * 6 + 1)
    long = np.interp(b, ray, longs)
    sag = np.abs(np.sin((b + math.pi) / (ray[1] - ray[0]) * math.pi))
    k = np.linspace(0, 1, 11)[:, None]
    q = place(b[None], k * (0.80 - 0.17 * sag), np.maximum(long, 0.20))
    q[:, -1] = q[:, 0]
    p = w.patch(1000, 340, TRIM)
    weave(p, 61, 0.01)
    p.line([(0, 0.94), (1, 0.94)], 0.012, OWN).line([(0, 0.55), (1, 0.55)], 0.007, OWN)
    tone(p, [wedge((c + 0.5) / n, 0.2, (c + 0.5) / n, 1, 0.022) for c in range(n)] + [[(0, 0), (1, 0), (1, 0.24), (0, 0.24)]], CLOTH)
    middle = np.stack([0 * k[:, 0], q[..., 1].mean(1) - 0.03, 0 * k[:, 0] + HEAD[2] - 0.022 - 0.08 * k[:, 0]], 1)
    w.part.sheet(q, 0.009, p, "head", away=middle, lining_patch=w.patch(40, 40, (1, 120)), closed=True)
    bone = w.patch(60, 260, OWN)
    tone(bone, [[(0.52, 0), (0.93, 0), (0.93, 1), (0.52, 1)]], (0.66, 0.60, 0.60))
    for b_, long_ in zip(ray[:-1], longs):
        t = np.linspace(0, 1, 9)
        path = place(np.full(9, b_), t, long_) + np.array([math.sin(b_), 0, math.cos(b_)]) * 0.007
        w.part.tube(path, np.array([0.015, 0.014, 0.0125, 0.012, 0.012, 0.012, 0.013, 0.014, 0.004]), bone, "head", sides=7)
    # The band they stand in.
    c = np.linspace(0, math.tau, 40, endpoint=False)
    band = w.patch(400, 50, "#8a7444")
    pen(band, [[(u, 0.1), (u + 0.01, 0.9)] for u in np.arange(0.02, 1, 0.06)], 5, SEAM)
    w.part.tube(_h(0, 0.146, -0.022) + np.stack([0.119 * np.sin(c), -0.030 * (1 - np.cos(c)) * 0.5, 0.149 * np.cos(c)], 1), 0.020, band, "head", sides=8, up=(0, 1, 0), loop=True)


def rayed():
    from pack import Entry

    w = small(Wear("outfit:rayed"))
    w.plain, w.part.atlas.final = 2, 640
    jaw(w.part, OWN, 0.002)
    crown(w)
    robe(w)
    sleeves(w)
    mantle(w, TRIM, OWN)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


def drum(w):
    """A stiff hat like a drum, wider above than below, one side of it dented."""
    a = around(57)
    f = curve([0, 0.05, 0.12, 0.80, 0.86, 0.93, 0.97, 1], [[0.118, 0], [0.124, 0.02], [0.119, 0.05], [0.150, 0.300], [0.158, 0.315], [0.160, 0.335], [0.120, 0.352], [0.002, 0.358]])(np.linspace(0, 1, 24))
    r, y = f[:, :1], f[:, 1:]
    dent = 0.030 * np.exp(-(((a - 1.9) / 0.4) ** 2) - (((y - 0.20) / 0.06) ** 2))
    q = np.stack([(r - dent) * np.sin(a) + 0.03 * y, 0.150 + y - 0.030 * (1 - np.cos(a)) * 0.5 * (1 - y / 0.36), (r - dent) * 1.16 * np.cos(a) - 0.022 - 0.30 * y], -1) + HEAD
    q[:, -1] = q[:, 0]
    p = w.patch(900, 520, MAIN)
    weave(p, 62, 0.01)
    v = lambda k: k / 23
    p.rect(0, 0, 1, v(3.2), TRIM)
    p.rect(0, v(18.2), 1, v(21.5), TRIM)
    for u in np.arange(0.0, 1, 0.125):
        p.poly([(u + 0.035, v(5)), (u + 0.090, v(5)), (u + 0.0625, v(16.5))], TRIM)
    tone(p, [[(0.02, 0), (0.24, 0), (0.24, 1), (0.02, 1)], wedge(0.62, 0.1, 0.64, 0.8, 0.03), wedge(0.86, 0.1, 0.84, 0.8, 0.03)], CLOTH)
    pen(p, [[(0, v(3.2)), (0.5, v(3.3)), (1, v(3.2))], [(0, v(18.1)), (0.5, v(18.2)), (1, v(18.1))]], 7, SEAM)
    middle = np.stack([y[:, 0] * 0, HEAD[1] + 0.13 + 0.9 * y[:, 0], HEAD[2] - 0.022 - 0.30 * y[:, 0]], 1)
    w.part.sheet(q, 0.009, p, "head", away=middle, lining_patch=w.patch(40, 40, (0, 70)), closed=True)


def plate(w):
    """A round collar of gilt leather that covers both shoulders."""
    a = around(65)
    t = np.linspace(0, 1, 9)
    out = curve([0, 0.2, 0.5, 1], [[0.092, 0.092, 0.0], [0.150, 0.130, 0.010], [0.232, 0.190, 0.045], [0.318, 0.262, 0.125]])(t)
    scallop = 1 + 0.035 * np.abs(np.sin(a * 6)) * t[:, None] ** 3
    q = np.stack([out[:, :1] * np.sin(a) * scallop, 1.522 - out[:, 2:] - 0.030 * np.clip(np.cos(a), 0, 1) * t[:, None], out[:, 1:2] * np.cos(a) * scallop - 0.012], -1)
    q[:, -1] = q[:, 0]
    p = w.patch(1000, 260, TRIM)
    p.rect(0, 0.86, 1, 1, MAIN)
    p.rect(0, 0.40, 1, 0.47, MAIN)
    for k in range(12):
        u = (k + 0.5) / 12
        p.dot(u, 0.66, 0.017, MAIN)
        p.dot(u, 0.66, 0.010, OWN)
    pen(p, [[(k / 12, 0.48), (k / 12 + 0.002, 0.85)] for k in range(13)], 7, SEAM)
    tone(p, [[(0, 0), (1, 0), (1, 0.14), (0, 0.14)], [(0.02, 0.1), (0.10, 0.1), (0.14, 1), (0.02, 1)], [(0.70, 0.1), (0.76, 0.1), (0.80, 1), (0.70, 1)]], CLOTH)

    def near(p_):
        k = 0.22 * smooth(0.18, 0.30, np.abs(p_[:, 0]))
        left = p_[:, 0] > 0
        return {"chest": 1 - k, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    w.part.sheet(q, 0.013, p, near, away=(0, 1.25, 0), lining_patch=w.patch(40, 40, (0, 80)), closed=True)


def hatted():
    from pack import Entry

    w = small(Wear("outfit:hatted"))
    w.plain, w.part.atlas.final = 2, 640
    jaw(w.part, OWN, 0.002)
    drum(w)
    veil(w)
    robe(w, 0.030)
    sleeves(w)
    plate(w)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")
