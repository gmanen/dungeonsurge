"""Hask, who kills adventurers and wears their guild cards: his own things on the chief's body (`chief.py`).

Soot and bone. Nothing on him flies or shines: a black pelt over a back like a hill, the skull of a beast for a
shoulder plate, a smith's apron with its hem burnt off, and round his belt the cord with the cards. The last one
on it is still clean.
"""

import math

import numpy as np

import chief
import goblin
from drawn import blur, folds, hung, pen, raised, stitches, tone, under, wedge
from goblin import CLOTH, ELBOW, MAIN, ROPE, SEAM, SHOULDER, STEEL, STRAP, TRIM, WRIST, Wear, on_arm, on_leg, rope, smooth, trunk, wound
from mesh import curve, unit
from outfits import LEATHERS, METALS
from rat import tuft
from solid import around, ball, bar, bent, cast, cut, hollows, melt, over, ragged, skin, twins, wash

D = math.pi / 180
HIDE, CHARRED, IRON, RUST = "#584236", "#241d1b", "#4c5056", "#6e4b37"
LEATHERS.update((HIDE, CHARRED))
METALS.update((IRON,))
BONE, OLD = TRIM, (1, 168)
SKULL = "outfit:hask:skull"


def on_body(a, y, off):
    """A place on the chief's own trunk: `a` 0 in front, his left at 90 degrees."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    start = np.stack([y * 0, y, 0.035 * smooth(1.10, 1.26, y)], -1)
    way = np.stack([np.sin(a), a * 0, np.cos(a)], -1)
    return cast(chief.torso, start, way, 0.4) + way * np.asarray(off)[..., None]


def with_arms(p):
    """The trunk, and where the shoulders begin more and more of the arms."""
    k = smooth(0.115, 0.235, np.abs(p[:, 0])) * smooth(1.00, 1.10, p[:, 1])
    low = smooth(0.80, 0.92, p[:, 1])
    left = p[:, 0] > 0
    return {"hips": (1 - low) * (1 - k), "chest": low * (1 - k), "leftUpperArm": k * left, "rightUpperArm": k * ~left}


# --- the pelt -----------------------------------------------------------------------------------------


def coats(w):
    """The fur's colours: one hue, three depths, each lock lit on one side."""
    out = []
    for c in (MAIN, (0, 140), (0, 228)):
        p = w.patch(70, 200, c)
        tone(p, [[(0.0, 0), (0.42, 0), (0.55, 1), (0.0, 1)]], (0.68, 0.64, 0.68))
        out.append(p)
    return out


def pelt(w):
    """A black hide over both shoulders and down the back, its locks in rows, each over the next."""
    looks, base = coats(w), w.patch(40, 40, (0, 96))
    rng = np.random.default_rng(7)
    # What the locks grow on.
    a, y = np.meshgrid(np.linspace(62, 298, 33) * D, np.linspace(1.235, 0.80, 12))
    y = np.maximum(y, 0.80 + 0.20 * smooth(75, 118, np.abs(180 - a / D)))
    w.part.sheet(on_body(a, y, 0.018), 0.010, base, with_arms, away=np.stack([y[:, 0] * 0, np.linspace(1.235, 0.80, 12), y[:, 0] * 0], 1))
    x = np.linspace(0.10, 0.31, 9)
    line = np.stack([x, x * 0 + 1.19, x * 0 + 0.03], 1)
    for m in (1, -1):
        q = skin(goblin.limb_arm, line, np.linspace(-115, 100, 15) * D)
        q = q + unit(q - line[:, None]) * 0.010
        w.part.sheet(q * [m, 1, 1], 0.008, base, with_arms, away=line * [m, 1, 1])

    def lock(root, way, out, long, wide, dark):
        way = unit(way + rng.normal(0, 0.10, 3))
        tuft(w.part, looks[dark], root + out * 0.012, way + out * 0.22, out, long * rng.uniform(0.80, 1.25), wide * rng.uniform(0.85, 1.15), with_arms, 0.18, 0.40, 4)

    pick = lambda r, k: 1 if (r + 2 * k) % 5 == 0 else 2 if (3 * r + k) % 7 == 0 else 0
    # Down the back, longest in the middle.
    for r, y_ in enumerate((0.835, 0.90, 0.965, 1.03, 1.095, 1.155, 1.205)):
        half = np.interp(y_, [0.83, 0.95, 1.05, 1.2], [38, 66, 92, 100])
        n = int(np.interp(y_, [0.83, 1.2], [8, 13]))
        for k in range(n):
            b = 180 + ((k + 0.5 * (r % 2) + 0.25) / n * 2 - 1) * half + rng.uniform(-3, 3)
            root = on_body(np.array(b * D), np.array(y_ + rng.uniform(-0.012, 0.012)), np.array(0.014))
            out = unit(np.array([math.sin(b * D), 0.10, math.cos(b * D)]))
            lock(root, np.array([math.sin(b * D) * 0.25, -1, 0]), out, 0.150, 0.034, pick(r, k))
    # Over the shoulders and out along the arms.
    for m in (1, -1):
        for r, x_ in enumerate((0.295, 0.245, 0.195, 0.145, 0.10)):
            n = 9 if r < 3 else 7
            for k in range(n):
                b = np.interp(k + 0.5 * (r % 2), [0, n], [-112, 104]) + rng.uniform(-5, 5)
                mid = np.array([[x_, 1.19, 0.03], [x_ + 0.01, 1.19, 0.03]])
                root = skin(goblin.limb_arm, mid, np.array([b * D, b * D + 0.1]))[0, 0]
                out = unit(root - mid[0])
                lock(root * [m, 1, 1], np.array([m, -0.10, 0]), out * [m, 1, 1], 0.115, 0.032, pick(r, k + (m > 0)))
    # Over the hump, which is what one sees of him from above.
    hump = np.array([0, 1.07, -0.035])

    def on_hump(b, up):
        way = np.stack([np.sin(b) * np.cos(up), np.sin(up) + 0 * b, np.cos(b) * np.cos(up)], -1)
        return cast(chief.torso, hump, way, 0.4), way

    b, up = np.meshgrid(np.linspace(62, 298, 25) * D, np.linspace(8, 88, 8) * D)
    q, way = on_hump(b, up)
    w.part.sheet(q + way * 0.012, 0.008, base, with_arms, away=hump)
    for r, up_ in enumerate((14, 30, 46, 62, 76)):
        n = (15, 13, 11, 8, 5)[r]
        for k in range(n):
            b = np.interp(k + 0.5 * (r % 2), [0, n - 0.5], [66, 294]) * D
            root, out = on_hump(np.array(b), np.array(up_ * D))
            lock(root, np.array([math.sin(b), -0.15 - 0.4 * (r == 0), math.cos(b) - 0.5]), out, 0.125, 0.038, pick(r, k))
    # A thick collar of it round the neck, open in front.
    for k in range(17):
        b = np.interp(k, [0, 16], [42, 318])
        root = on_body(np.array(b * D), np.array(1.225), np.array(0.0))
        out = unit(np.array([math.sin(b * D), 0.8, math.cos(b * D)]))
        lock(root, np.array([math.sin(b * D), -0.35, math.cos(b * D)]), out, 0.120, 0.038, pick(1, k))


def bristles(w):
    """A crest of coarse black hair from the brow to the nape, where it runs into the pelt."""
    looks = coats(w)
    rng = np.random.default_rng(3)
    for r in range(11):
        b = np.interp(r, [0, 10], [32, 168]) * D  # 0 straight ahead, 90 up
        for m in ((0,) if r in (0, 10) else (-1, 1) if r % 2 else (-1.6, 0, 1.6)):
            way = unit(np.array([m * 0.16, math.sin(b), math.cos(b)]))
            root = cast(goblin.face, goblin.HEAD + [0, 0.088, 0.02], way, 0.4)
            back = unit(np.array([m * 0.10, math.cos(b) * 0.9 + 0.35, -math.sin(b) - 0.25]))
            long = np.interp(r, [0, 3, 7, 10], [0.055, 0.105, 0.125, 0.100]) * rng.uniform(0.85, 1.2)
            tuft(w.part, looks[(r + int(m * 5)) % 5 == 0 and 2 or (r % 3 == 0) * 1], root, way * 0.75 + back, way, long, 0.021, "head", 0.30, 0.55, 5)


# --- the skull -----------------------------------------------------------------------------------------

beast = cut(
    0.010,
    melt(
        0.026,
        ball((0, 0.024, -0.048), (0.074, 0.062, 0.084)),  # the brainpan
        bar((0, 0.016, 0.030), (0, -0.006, 0.128), 0.044, 0.031),  # the muzzle
        ball((0, 0.062, -0.060), (0.012, 0.022, 0.062)),  # a ridge down the middle
        *twins(lambda m: ball((m * 0.046, 0.046, 0.022), (0.028, 0.017, 0.024))),  # the brows
        *twins(lambda m: ball((m * 0.030, -0.016, 0.110), (0.018, 0.026, 0.024))),  # where the fangs sit
    ),
    *twins(lambda m: ball((m * 0.050, 0.020, 0.054), (0.027, 0.025, 0.030))),  # the eyes
    *twins(lambda m: ball((m * 0.086, 0.004, -0.020), (0.022, 0.034, 0.036))),  # the temples
    ball((0, 0.008, 0.156), (0.019, 0.020, 0.026)),  # the nose
)


def skull(w):
    """A beast's head bone over the left shoulder, its muzzle ahead and outwards."""
    w.bones[SKULL] = ("chest", tuple(SHOULDER))
    ahead = unit(np.array([0.70, -0.02, 0.62]))
    side = unit(np.cross([0, 1.0, 0], ahead))
    up = np.cross(ahead, side)
    axes = np.stack([side, up, ahead])
    place = lambda q: SHOULDER + [0.052, -0.004, 0.004] + np.asarray(q) @ axes
    hold = lambda p_: {"leftUpperArm": np.full(len(p_), 0.26), SKULL: np.full(len(p_), 0.74)}
    z = np.concatenate([[-0.128, -0.124], np.linspace(-0.116, 0.120, 36), np.linspace(0.125, 0.152, 8)])
    line = np.stack([z * 0, np.interp(z, [-0.13, 0.0, 0.16], [0.022, 0.012, -0.006]), z], 1)
    q = skin(beast, line, around(57), far=0.2)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    p = w.patch(900, 760, BONE)
    hollows(p, q, beast, (0.62, 0.56, 0.56), reach=0.022, at=0.60)
    at = over(q, p.w, p.h)
    deep = np.zeros((p.h, p.w))
    for m in (1, -1):
        deep = np.maximum(deep, smooth(0.004, -0.0015, ball((m * 0.050, 0.020, 0.055), (0.027, 0.0245, 0.030))(at)))
    deep = np.maximum(deep, smooth(0.0045, 0.002, ball((0, 0.008, 0.156), (0.019, 0.020, 0.026))(at)))
    wash(p, deep, (0.17, 0.14, 0.15))
    # Soot in what lies low, and smoke over the crown.
    wash(p, smooth(0.004, -0.004, at[..., 1] + 0.016 + 0.006 * np.sin(at[..., 2] * 90)), (0.72, 0.66, 0.64))
    wash(p, smooth(-0.070, -0.074, at[..., 2] + 0.010 * np.sin(at[..., 0] * 90) + 0.006 * np.sin(at[..., 0] * 210 + 1)), (0.70, 0.64, 0.63))
    # The seams of the bone, and the blow that did not get through it. The top is at the edges of the picture's middle.
    pen(p, [[(0.50, 0.12), (0.507, 0.30), (0.495, 0.46), (0.50, 0.60)], [(0.50, 0.42), (0.44, 0.45), (0.40, 0.43)], [(0.50, 0.42), (0.56, 0.45), (0.60, 0.43)]], 6, (0.55, 0.48, 0.48))
    blow = [(0.555, 0.20), (0.535, 0.31), (0.470, 0.44)]
    pen(p, [blow], 26, (0.40, 0.34, 0.35))
    raised(p, [blow], -4.0, 26)
    pen(p, [[(0.470, 0.44), (0.455, 0.50), (0.462, 0.56)], [(0.53, 0.33), (0.575, 0.37), (0.60, 0.36)], [(0.50, 0.40), (0.47, 0.37), (0.44, 0.375)]], 7, (0.42, 0.36, 0.37))
    w.part.grid(place(q), p, hold, away=place(line))
    plain, dark = w.patch(60, 160, BONE), w.patch(40, 80, OLD)
    plain.shade(lambda u, v: 1 - 0.22 * smooth(0.45, 0.6, u))
    for m in (1, -1):
        # The arch of the cheek stands off, so that one sees through behind it.
        arch = place(bent([(m * 0.066, -0.004, -0.066), (m * 0.090, -0.014, -0.030), (m * 0.090, -0.020, 0.012), (m * 0.060, -0.020, 0.052), (m * 0.034, -0.014, 0.078)], 13))
        w.part.tube(arch, 0.0105 * curve([0, 0.3, 0.7, 1], [0.8, 1.0, 1.25, 1.1])(np.linspace(0, 1, 13)), plain, hold, sides=7, flat=0.7)
        # Fangs, one of them broken off, and the teeth behind them.
        long = 0.072 if m > 0 else 0.026
        t = np.linspace(0, 1, 7)[:, None]
        fang = [m * 0.030, -0.024, 0.116] + t * [m * 0.004, -long, 0.010] + np.sin(t * math.pi) * [0, 0, 0.007]
        w.part.tube(place(fang), 0.0125 * (np.array([1, 1.02, 0.94, 0.80, 0.60, 0.34, 0.03]) if m > 0 else np.array([1, 1.02, 0.98, 0.95, 0.9, 0.84, 0.7])), plain, hold, sides=8)
        for k in range(4):
            root = np.array([m * (0.036 + 0.003 * k), -0.018, 0.086 - 0.021 * k])
            w.part.tube(place([root, root + [0, -0.016, 0], root + [0, -0.028 + 0.004 * (k % 2), 0]]), [0.0095, 0.0085, 0.003], dark, hold, sides=6)
    # What holds it: a strap over the crown and down through both cheeks. Its inner end is riveted to the apron's
    # strap on the breast, the outer one goes round under the arm.
    b = np.linspace(-122, 122, 23) * D
    ring = np.stack([np.sin(b), np.cos(b), b * 0 - 0.10], 1)
    mid = np.array([0, 0.012, -0.018])
    over_ = cast(beast, mid, unit(ring), 0.2) + unit(ring) * 0.0035
    on = {SKULL: 0.74, "leftUpperArm": 0.26}
    inner, outer = place(over_[0]), place(over_[-1])
    breast = on_body(np.array(23 * D), np.array(1.112), np.array(0.044))
    down = bent([inner, inner * 0.55 + breast * 0.45 + [0.006, -0.010, 0.030], breast], 9)[1:]
    a = np.linspace(20, 262, 13) * D
    arm = np.stack([a * 0 + 0.318, 1.19 + np.cos(a) * 0.066, 0.03 + np.sin(a) * 0.066], 1)
    round_ = bent([outer, outer * 0.4 + arm[4] * 0.6 + [0.004, 0, 0.012], *arm[5:]], 14)[1:]
    path = np.vstack([down[::-1], place(over_), round_])
    share = [{SKULL: 0.74 * (1 - t), "leftUpperArm": 0.26 * (1 - t), "chest": t} for t in np.linspace(1, 0.12, len(down))]
    share += [on] * len(over_) + [{SKULL: 0.74 * (1 - t), "leftUpperArm": 0.26 + 0.74 * t} for t in np.clip(np.linspace(0.15, 1.5, len(round_)), 0, 1)]
    out = np.vstack([np.repeat([unit(breast * [1, 0, 1])], len(down), 0), unit(ring) @ axes, unit(round_ - np.stack([round_[:, 0], round_[:, 0] * 0 + 1.19, round_[:, 0] * 0 + 0.03], 1))])
    out = unit(blur(out, 1.2, 0))

    def held(p_):
        k = ((p_[:, None] - path[None]) ** 2).sum(-1).argmin(1)
        return {n: np.array([share[i].get(n, 0.0) for i in k]) for n in (SKULL, "leftUpperArm", "chest")}

    along = unit(np.gradient(path, axis=0))
    side_ = unit(np.cross(along, out))
    s = w.patch(50, 700, STRAP)
    s.line([(0.14, 0), (0.14, 1)], 0.05, "#7d6a4c").line([(0.86, 0), (0.86, 1)], 0.05, "#7d6a4c")
    rows = np.stack([path + side_ * x + out * o for x, o in ((-0.0125, 0), (-0.0095, 0.003), (0.0095, 0.003), (0.0125, 0))], 1)
    w.part.sheet(rows, 0.005, s, held, away=path - out * 0.05)
    w.part.blob(breast + out[0] * 0.006, (0.011, 0.011, 0.008), w.patch(24, 24, IRON), "chest", n=6)
    # The belt over the breast: from under it to the other hip, and up behind.
    t = np.linspace(0, 1, 34)
    s = w.patch(400, 44, STRAP)
    s.line([(0, 0.15), (1, 0.15)], 0.004, "#7d6a4c").line([(0, 0.85), (1, 0.85)], 0.004, "#7d6a4c")
    goblin.band(w, on_body(np.interp(t, [0, 0.5, 1], [0.95, -0.35, -1.95]), np.interp(t, [0, 1], [1.17, 0.90]), t * 0 + 0.030), 0.050, 0.009, s)


# --- the apron ----------------------------------------------------------------------------------------


def apron(w):
    """A smith's, of one thick hide. The fire has had its hem, and sparks went through it higher up."""
    rows, cols = 34, 41
    y = np.linspace(1.115, 0.315, rows)
    half = curve([0.31, 0.55, 0.765, 0.90, 1.0, 1.06, 1.12], [56, 58, 58, 52, 40, 31, 26])(y) * D
    s = np.linspace(-1, 1, cols)
    a = half[:, None] * s
    drop = np.clip((0.775 - y) / 0.46, 0, 1)[:, None]
    q = on_body(a, np.maximum(y, 0.775)[:, None], 0.017 + 0.100 * drop + 0.012 * drop * np.cos(s * 9 + 0.6))
    q[..., 1] = y[:, None] + 0.012 * s**2 * (1 - drop)
    q = blur(q, 1.6, 1)
    burnt = ragged(cols, 21, 0.11, 6)
    q[..., 1] += drop**4 * (0.055 - burnt)
    p = w.patch(820, 1100, HIDE)
    u, v = p.grid()
    # Black from below, in tongues; and a hem of ash.
    tongues = 0.74 + 0.050 * np.sin(u * 17 + 0.6) + 0.035 * np.sin(u * 39 + 2) + 0.016 * np.sin(u * 88)
    wash(p, smooth(-0.006, 0.006, v - tongues), (0.52, 0.47, 0.50))
    wash(p, smooth(0.135, 0.147, v - tongues), (0.52, 0.52, 0.60))
    tone(p, [[(0, 0.43), (1, 0.43), (1, 0.475), (0.7, 0.487), (0.4, 0.478), (0, 0.49)]], (0.70, 0.62, 0.62))  # under the belt
    # Folds from the belt down, and across the belly.
    tone(p, [wedge(0.24, 0.47, 0.20, 0.90, 0.055, 0.015), wedge(0.62, 0.47, 0.66, 0.93, 0.070, -0.02)], (0.74, 0.68, 0.68))
    pen(p, [[(0.24, 0.47), (0.235, 0.62), (0.20, 0.84)], [(0.62, 0.47), (0.645, 0.66), (0.655, 0.90)], [(0.42, 0.50), (0.43, 0.60), (0.42, 0.70)], [(0.80, 0.49), (0.815, 0.58), (0.81, 0.66)], [(0.20, 0.385), (0.42, 0.405), (0.60, 0.39)], [(0.88, 0.30), (0.74, 0.33), (0.62, 0.325)]], 9, SEAM)
    # Its turned edge, sewn with gut.
    for m in (0.045, 0.955):
        pen(p, [[(m, 0.02), (m, 0.35), (m, 0.70)]], 6, SEAM)
        stitches(p, [(m, 0.03), (m, 0.35), (m, 0.68)], 26, 18, "#b9a680", 5, 0.1)
    stitches(p, [(0.06, 0.028), (0.5, 0.034), (0.94, 0.028)], 13, 18, "#b9a680", 5, 0.1)
    # Three long cuts of a sword that did not get through, and the holes of sparks.
    for cut_ in ([(0.30, 0.16), (0.44, 0.215), (0.60, 0.30)], [(0.38, 0.13), (0.47, 0.165), (0.56, 0.215)], [(0.66, 0.60), (0.73, 0.65), (0.78, 0.72)]):
        pen(p, [cut_], 13, (0.42, 0.35, 0.35))
        pen(p, [[(x + 0.006, y_ + 0.010) for x, y_ in cut_]], 6, (1.42, 1.38, 1.32))
        raised(p, [cut_], -3.0, 13)
    for x, y_, r in ((0.34, 0.60, 0.012), (0.37, 0.625, 0.007), (0.52, 0.55, 0.010), (0.16, 0.56, 0.008), (0.86, 0.80, 0.014), (0.47, 0.76, 0.016), (0.50, 0.785, 0.008), (0.72, 0.42, 0.007)):
        p.dot(x, y_, r * 1.5, "#4a3226").dot(x, y_, r, CHARRED)

    def near(p_):
        k = smooth(0.78, 0.58, p_[:, 1]) * (0.12 + 0.30 * smooth(-0.04, 0.10, p_[:, 2]))
        side = smooth(-0.10, 0.10, p_[:, 0])
        low = smooth(0.80, 0.92, p_[:, 1])
        return {"hips": (1 - low) * (1 - k), "chest": low, "leftUpperLeg": k * side, "rightUpperLeg": k * (1 - side)}

    w.part.sheet(q, 0.013, p, near, away=np.stack([y * 0, y, y * 0], 1), lining_patch=w.patch(40, 40, "#3a2a22"))
    # What it hangs by: two strips over the shoulders into the pelt.
    strip = w.patch(200, 40, STRAP)
    for m in (1, -1):
        t = np.linspace(0, 1, 9)
        goblin.band(w, on_body(m * np.interp(t, [0, 1], [21, 44]) * D, np.interp(t, [0, 1], [1.095, 1.215]), t * 0 + 0.026), 0.034, 0.008, strip)
        w.part.blob(on_body(np.array(m * 21 * D), np.array(1.098), np.array(0.034)), (0.013, 0.013, 0.009), w.patch(24, 24, IRON), "chest", n=6)


def on_thighs(p):
    k = smooth(0.78, 0.60, p[:, 1]) * (0.14 + 0.40 * smooth(-0.04, 0.10, p[:, 2]))
    s = smooth(-0.10, 0.10, p[:, 0])
    return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}


def behind(w):
    """What is left of a cloth under the apron: the chief's, but only at the sides and the back."""
    q = hung("chief-skirt", (18, 105))
    q[:, -1] = q[:, 0] = (q[:, 0] + q[:, -1]) / 2
    t = np.linspace(0, 1, 18)[:, None]
    torn = ragged(105, 17, 0.12, 6)
    torn[-1] = torn[0]
    q = q + (t**2.5 * torn)[..., None] * unit(q[-1] - q[-4])[None]
    ahead = smooth(-0.1, 0.5, np.cos(np.linspace(-math.pi, math.pi, 105)))
    q[..., 2] = np.where(q[..., 2] > 0, q[..., 2] * (1 - 0.35 * ahead * smooth(0, 0.4, t)), q[..., 2])
    q[..., 0::2] *= (1 - 0.13 * smooth(0, 0.5, t))[..., None]  # close to him, under the cards
    p = w.patch(1100, 420, MAIN)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.004, ink_at=0.007, pen_width=8, least=6)
    tone(p, [under(0.30, 0.02, 5)], CLOTH)
    tone(p, [[(u, 1), (u + 0.01, 0.74 - 0.1 * (k % 3)), (u + 0.018, 1)] for k, u in enumerate((0.04, 0.13, 0.22, 0.31, 0.70, 0.77, 0.86, 0.94))], SEAM)
    middle = q[..., 0].mean(1) * 0
    w.part.sheet(q, 0.012, p, on_thighs, away=np.stack([middle, q[..., 1].mean(1), middle], 1), lining_patch=w.patch(40, 40, (0, 90)), closed=True)


def belt(w):
    a = np.linspace(-math.pi, math.pi, 61)
    y = 0.775 + 0.008 * np.sin(a + 2)
    p = w.patch(900, 120, STRAP)
    p.line([(0, 0.10), (1, 0.10)], 0.004, "#7d6a4c").line([(0, 0.90), (1, 0.90)], 0.004, "#7d6a4c")
    pen(p, [[(u, 0.2), (u + 0.006, 0.5), (u - 0.002, 0.8)] for u in (0.11, 0.24, 0.41, 0.60, 0.77, 0.88)], 6, SEAM)
    c = trunk(a, y, 0.046)
    rows = np.stack([c + [0, dy, 0] + unit(c * [1, 0, 1]) * out for dy, out in ((0.052, -0.004), (0.040, 0.004), (-0.040, 0.004), (-0.052, -0.004))])
    w.part.sheet(rows, 0.012, p, "hips", away=np.array([0, 0.775, 0]), closed=True)
    # An iron ring off some door, and the tongue of the belt through it.
    iron = w.patch(40, 40, IRON)
    m = trunk(np.array(0.0), np.array(0.775), 0.064)
    r = np.linspace(0, math.tau, 25)[:-1]
    w.part.tube(m + np.stack([np.cos(r) * 0.050, np.sin(r) * 0.066, 0 * r], 1), 0.0115, iron, "hips", sides=8, loop=True)
    w.part.tube([m - [0.060, 0, 0.004], m + [0.058, 0, 0.008]], 0.0095, iron, "hips", sides=7)


# --- what he is known for --------------------------------------------------------------------------------

# How worn each card is, and whose it was: hair, clothes. The clean one hung round Jorun's neck this morning.
CARDS = [(0.9, "#3a2a22", "#5a4632"), (0.7, "#8a8078", "#4a3a3a"), (1.0, "#a8743c", "#434f3e"), (0.8, "#2c2622", "#75603a"), (0.65, "#7a4326", "#3b4a50"),
         (0.0, "#6b4632", "#6f8ba0"), (0.85, "#c9a868", "#5c4a62"), (1.0, "#4a3424", "#6a5a3a"), (0.75, "#8c4a2c", "#4d5a44")]


def face_of(p, wear, hair, dress, seed):
    """An adventurer's card: the guild's blue with its star, a small portrait, a few lines nobody can read, the seal."""
    rng = np.random.default_rng(seed)
    k = p.w / p.h
    p.fill("#efe3c6").rect(0, 0, 1, 0.23, "#2c5288").rect(0, 0.23, 1, 0.265, "#c79a3e")
    star = lambda u, v, r, colour: p.poly([(u + math.sin(i * math.pi / 5) * (r if i % 2 == 0 else r * 0.42), v - math.cos(i * math.pi / 5) * (r if i % 2 == 0 else r * 0.42) * k) for i in range(10)], colour)
    star(0.22, 0.12, 0.13, "#e0b552")
    p.rect(0.42, 0.075, 0.90, 0.105, "#e8dcc0").rect(0.42, 0.145, 0.74, 0.165, "#a9bcd6")
    p.rect(0.08, 0.32, 0.54, 0.70, "#9db6c4").rect(0.15, 0.60, 0.47, 0.70, dress)
    p.dot(0.31, 0.475, 0.135, hair, 1.2 * k).dot(0.31, 0.500, 0.090, "#dcb594", 1.25 * k)
    p.rect(0.62, 0.33, 0.92, 0.365, "#3a2c26")
    for v in (0.43, 0.49, 0.55, 0.61):
        p.rect(0.62, v, 0.62 + rng.uniform(0.14, 0.30), v + 0.018, "#8d7a66")
    for v in (0.77, 0.83, 0.89):
        p.rect(0.08, v, rng.uniform(0.40, 0.60), v + 0.018, "#8d7a66")
    p.dot(0.78, 0.83, 0.12, "#2c5288").dot(0.78, 0.83, 0.075, "#efe3c6").dot(0.78, 0.83, 0.040, "#2c5288")
    if not wear:
        # What was dragged over it when it was taken.
        for line in ([(0.10, 0.62), (0.45, 0.52), (0.86, 0.40)], [(0.22, 0.74), (0.55, 0.65), (0.80, 0.56)]):
            pen(p, [line], 7, (0.35, 0.28, 0.27))
        return p
    u, v = p.grid()
    p.shade(1 - 0.24 * wear + 0 * u)
    blot = np.sin(u * rng.uniform(5, 9) + rng.uniform(0, 6)) + np.sin(v * rng.uniform(6, 10) + rng.uniform(0, 6)) + 0.5 * np.sin(u * 17 + v * 13)
    wash(p, smooth(0.95, 1.05, blot), (0.70, 0.60, 0.50))
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v) / k) + 0.018 * np.sin(u * 31 + v * 23 + seed)
    wash(p, smooth(0.075, 0.065, edge) * wear, (0.55, 0.45, 0.40))
    return p


def cards(w):
    """The cord with the cards, in loose bows all the way round over the belt."""
    n = len(CARDS)
    turn = [-160, -121, -84, -50, -20, 24, 58, 96, 136]
    a = np.linspace(-math.pi, math.pi, 91)[:-1]
    knots = np.array(sorted(turn)) * D
    mids = np.append((knots[1:] + knots[:-1]) / 2, (knots[-1] + knots[0] + math.tau) / 2)
    held = np.min([np.abs((a - m + math.pi) % math.tau - math.pi) for m in mids], axis=0)
    y = 0.752 - 0.040 * smooth(0, 0.34, held)
    rope(w, trunk(a, np.maximum(y, 0.76), 0.068) * [1, 0, 1] + np.stack([0 * a, y, 0 * a], 1), 0.0105, "hips", loop=True, colour="#8a7048")
    knot = w.patch(30, 30, "#5a4430")
    back = w.patch(60, 90, "#223f6c")
    back.line([(0.12, 0.08), (0.88, 0.08), (0.88, 0.92), (0.12, 0.92), (0.12, 0.08)], 0.05, "#8c7440")
    rng = np.random.default_rng(5)
    for k, (deg, (wear, hair, dress)) in enumerate(zip(turn, CARDS)):
        b = deg * D
        ahead = max(0.0, math.cos(b)) ** 0.7  # the apron stands off there
        top = trunk(np.array(b), np.array(0.76), 0.094 + 0.016 * ahead) * [1, 0, 1] + [0, 0.712, 0]
        along = trunk(np.array(b + 0.05), np.array(0.76), 0.08) - trunk(np.array(b - 0.05), np.array(0.76), 0.08)
        along = unit(along * [1, 0, 1])
        out = np.array([-along[2], 0, along[0]])
        out *= np.sign(out @ (top * [1, 0, 1]))
        big = 1.12 if not wear else rng.uniform(0.92, 1.04)
        wide, tall, tilt = 0.094 * big, 0.182 * big, rng.uniform(-0.10, 0.10) if wear else 0.05
        s, t = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 8))
        # One corner was folded once and never lay flat again.
        corner = rng.choice([-1, 1])
        fold = np.clip(corner * s + t * 1.6 - 1.55, 0, 1) * wear
        bow = 0.010 * np.sin(t * math.pi) * (1 if k % 2 else -0.6) + fold * 0.030 + 0.008 * wear * s * (t - 0.5)
        q = top + ((s * wide / 2 + tilt * t * tall)[..., None] * along) - (t * tall - fold * 0.012)[..., None] * np.array([0, 1.0, 0]) + (bow + 0.012 * (k % 2) + (0.020 + 0.085 * ahead) * t)[..., None] * out
        near = w.swing(f"card{k}", "hips", [top + [0, 0.012, 0], top - [0, tall, 0] + out * (0.020 + 0.085 * ahead)], stiff=0.9, gravity=0.7, drag=0.35, radius=0.02)
        w.part.sheet(q, 0.005, face_of(w.patch(150, 214, "#efe3c6"), wear, hair, dress, 40 + k), near, away=top - out * 0.4 - [0, tall / 2, 0], lining_patch=back)
        r = np.linspace(0, math.tau, 9)[:-1]
        w.part.tube(top + [0, 0.018, 0] + np.cos(r)[:, None] * out * 0.016 + np.sin(r)[:, None] * [0, 0.030, 0], 0.0048, knot, "hips", sides=5, loop=True)


# --- arms, legs, ears -----------------------------------------------------------------------------------


def splints(w):
    """Long bones laid along the right forearm and tied: what he stops a blade with."""
    p = w.patch(60, 260, BONE)
    p.shade(lambda u, v: 1 - 0.26 * smooth(0.42, 0.56, u))
    tone(p, [[(0, 0), (1, 0), (1, 0.10), (0, 0.13)], [(0, 1), (1, 1), (1, 0.90), (0, 0.87)]], (0.80, 0.74, 0.72))
    m = w.part.mark()
    x = np.linspace(0.02, 0.98, 11)
    r = 0.0155 * np.array([0.55, 1.35, 1.30, 0.86, 0.74, 0.70, 0.72, 0.82, 1.20, 1.40, 0.6])
    for k, b in enumerate((-78, -38, 4, 44, 84)):
        d = np.array([0, math.cos(b * D), math.sin(b * D)])
        a0, a1 = 0.050 + 0.020 * (k % 2), 0.318 - 0.022 * ((k * 2) % 3)
        path = np.stack([ELBOW[0] + a0 + (a1 - a0) * x, x * 0 + ELBOW[1], x * 0 + ELBOW[2]], 1) + d * (0.050 - 0.012 * x)[:, None]
        w.part.tube(path, r, p, on_arm, sides=8)
    ring = np.linspace(0, math.tau, 20, endpoint=False)
    for at, rad in ((0.150, 0.064), (0.236, 0.058)):
        rope(w, np.stack([ring * 0 + ELBOW[0] + at + 0.004 * np.sin(ring), ELBOW[1] + np.cos(ring) * rad, ELBOW[2] + np.sin(ring) * rad], 1), 0.0070, on_arm, loop=True)
    n = w.part.mark()
    w.part.mirror(m)
    del w.part.chunks[m:n]


def ear_bones(w):
    """Splinters of bone through the ears, two and one."""
    p = w.patch(30, 60, BONE)
    for side, places in (("left", (0.44,)), ("right", (0.30, 0.46))):
        path = goblin.HEAD + np.array(bent([np.array(goblin.EARS[side][0]) * [0.75, 1, 1], *goblin.EARS[side]], 60))
        for k in places:
            i = int(k * 59)
            t = np.linspace(-1, 1, 7)
            pin = path[i] + t[:, None] * [0.006, 0.020, 0.066] + [0, -0.012, 0]
            w.part.tube(pin, 0.0088 * np.array([0.9, 1.25, 1.0, 0.95, 0.85, 0.6, 0.04]), p, lambda p_, side=side, x=path[i : i + 1]: {n: np.repeat(v, len(p_)) for n, v in goblin.ear_weights(x, side).items()}, sides=7)


def outfit():
    from pack import Entry

    w = Wear("outfit:hask")
    behind(w)
    apron(w)
    belt(w)
    cards(w)
    pelt(w)
    bristles(w)
    skull(w)
    splints(w)
    ear_bones(w)
    # Rags black with soot, on the left forearm and both legs.
    wound(w, [ELBOW + [0.10, 0, 0], ELBOW + [0.22, 0, 0], WRIST - [0.005, 0, 0]], [0.047, 0.041, 0.035], 6, on_arm, MAIN, 0.3)
    m = w.part.mark()
    wound(w, [(0.10, 0.250, 0.002), (0.10, 0.15, -0.004), (0.10, 0.070, -0.006)], [0.044, 0.042, 0.041], 5, on_leg, MAIN, 0.2)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")
