"""More goblins, so that a band is no row of twins: two scouts besides the one in `goblin.py`, and two that carry shields
besides the one in `shieldbearer.py`. The body, the face and the bones are theirs.

The lookout has a hero's hat, the poacher a topknot over a collar of fur. The cooper climbed into a barrel and put a
funnel on; the sleeper wears a quilt and the pillow that belongs to it.
"""

import math

import numpy as np

import goblin
import shieldbearer
from drawn import pen, tone, wedge
from felt import feather, felt
from goblin import CLOTH, ELBOW, HEAD, LEATHER, LINEN, MAIN, ROPE, SEAM, TRIM, WRIST, Wear, baldric, girdle, jerkin, loot, on_arm, on_leg, quiver, rope, skirt, sleeves, smooth, trunk, wound
from mesh import curve, unit
from outfits import weave
from shieldbearer import BRIGHT, IRON, RUST, SOOT, mail
from solid import around, bent

_h = lambda *p: HEAD + np.array(p, float)


def small(name):
    """Its picture is smaller than the first one's: nobody sees one of a band from near, and a band has to be fetched."""
    w = Wear(name)
    w.part.atlas.final = 640
    w.plain = 2
    return w


def entry(w):
    from pack import Entry

    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


def wraps(w, colour, seed):
    m = w.part.mark()
    wound(w, [(0.10, 0.175, 0.002), (0.10, 0.12, -0.002), (0.10, 0.070, -0.006)], [0.040, 0.036, 0.040], 3, on_leg, colour, seed)
    wound(w, [ELBOW + [0.12, 0, 0], ELBOW + [0.22, 0, 0], WRIST - [0.01, 0, 0]], [0.044, 0.038, 0.034], 4, on_arm, colour, seed + 0.4)
    w.part.mirror(m)


def round_neck(a, wide=0.0, y=1.245):
    """A ring where the shoulders meet the neck."""
    c = np.cos(a)
    return np.stack([(0.118 + wide) * np.sin(a), y - 0.030 * c, np.where(c > 0, 0.092 + wide * 0.8, 0.118 + wide) * c + 0.045], -1)


def at_neck(p):
    up = 0.5 * smooth(1.19, 1.28, p[:, 1])
    return {"chest": 1 - up, "neck": up}


# --- the scouts -------------------------------------------------------------------------------------------


def neckerchief(w):
    a = np.linspace(0, math.tau, 40, endpoint=False)
    p = w.patch(400, 80, TRIM)
    tone(p, [wedge(u, 0.1, u + 0.05, 1, 0.03) for u in np.linspace(0.02, 0.9, 8)], CLOTH)
    w.part.tube(round_neck(a), 0.040 + 0.006 * np.sin(a * 5), p, at_neck, sides=9, up=(0, 1, 0), loop=True)
    for k, (x, long) in enumerate(((0.05, 0.34), (-0.05, 0.25))):
        top = round_neck(np.array(math.pi - x)) + [0, 0, -0.020]
        path = np.array(bent([top, top + [x * 0.5, -long * 0.45, -0.050], top + [x, -long, -0.055]], 9))
        half = np.linspace(0.034, 0.060, 9)[:, None, None] * np.linspace(-1, 1, 5)[None, :, None] * np.array([1.0, 0, 0])
        near = w.swing(f"kerchief{k}", "chest", [path[0], path[4], path[8]], stiff=0.9, gravity=0.6, drag=0.4, radius=0.03)
        w.part.sheet(path[:, None] + half, 0.009, p, near, away=path + [0, 0, 0.3])


def lookout():
    w = small("outfit:lookout")
    jerkin(w)
    skirt(w)
    sleeves(w)
    neckerchief(w)
    # Its sides are turned up: the ears have to go somewhere.
    side = lambda a: np.abs(np.sin(a)) ** 1.5
    felt(w, _h(0, 0.186, -0.020), 0.122, 0.146, 0.150, lambda a: 0.150 - 0.035 * side(a), lambda a: 0.115 * side(a) - 0.022 * (1 - side(a)), TRIM, (1, 90), seed=5, band=LEATHER)
    feather(w, _h(-0.130, 0.225, -0.020), [(-0.035, 0.13, -0.07), (-0.030, 0.23, -0.20), (0.01, 0.23, -0.36)], 0.046, "#b8ae92")
    girdle(w)
    baldric(w)
    quiver(w)
    wraps(w, LEATHER, 0.3)
    return entry(w)


def fur(w):
    """A collar of something that was not asked: tufts in three rows over a thick roll."""
    a = np.linspace(0, math.tau, 40, endpoint=False)
    p = w.patch(300, 80, TRIM)
    tone(p, [[(0, 0.5), (1, 0.5), (1, 1), (0, 1)]], CLOTH)
    w.part.tube(round_neck(a, 0.015), 0.058, p, at_neck, sides=8, up=(0, 1, 0), loop=True)
    light, dark = w.patch(60, 160, TRIM), w.patch(60, 160, (1, 150))
    for tuft in (light, dark):
        tone(tuft, [[(0.5, 0), (1, 0), (1, 1), (0.5, 1)]], CLOTH)
    rng = np.random.default_rng(12)

    def near(p_):
        k = 0.4 * smooth(0.17, 0.27, np.abs(p_[:, 0])) * smooth(1.27, 1.12, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": 1 - k, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    for row, (n, wide, y, long, drop) in enumerate(((22, 0.085, 1.215, 0.125, 1.5), (20, 0.055, 1.250, 0.115, 0.9), (17, 0.015, 1.280, 0.090, 0.35))):
        for k in range(n):
            b = (k + 0.5 * (row % 2) + rng.uniform(-0.2, 0.2)) / n * math.tau
            root = round_neck(np.array(b), wide, y)
            out = unit(np.array([math.sin(b), 0, math.cos(b)]) * [1.1, 1, 0.9])
            way = unit(out + [rng.uniform(-0.2, 0.2), -drop, rng.uniform(-0.2, 0.2)])
            size = long * rng.uniform(0.8, 1.2)
            path = np.array([root - out * 0.02, root + way * size * 0.45 + out * 0.018, root + way * size * 0.8 + out * 0.012, root + way * size])
            w.part.tube(path, np.array([0.030, 0.029, 0.017, 0.002]), dark if (k + row) % 3 == 0 else light, near, sides=6, flat=0.55)


def topknot(w):
    """All the hair it has, tied up with rope: a goblin's idea of being taller."""
    hair = w.patch(160, 420, "#3b2f2a")
    pen(hair, [[(u, 0), (u + 0.05, 0.5), (u, 1)] for u in (0.15, 0.4, 0.65, 0.9)], 8, (0.55, 0.5, 0.52))
    tone(hair, [[(0.5, 0), (1, 0), (1, 1), (0.5, 1)]], (0.72, 0.68, 0.72))
    foot = _h(0, 0.248, -0.055)
    w.part.blob(foot + [0, -0.004, 0], (0.062, 0.034, 0.070), hair, "head", n=9)
    a = np.linspace(0, math.tau, 16, endpoint=False)
    for k in range(3):
        rope(w, foot + np.stack([0.030 * np.cos(a), 0 * a + 0.038 + k * 0.019, 0.030 * np.sin(a)], 1), 0.0105, "head", loop=True)
    top = foot + [0, 0.085, 0]
    near = w.swing("topknot", "head", [foot + [0, 0.03, 0], top + [0, 0.10, -0.06], top + [0, 0.10, -0.20]], stiff=1.8, gravity=0.25, drag=0.4, radius=0.02)
    for x, up, back, r in ((0, 0.19, 0.17, 0.036), (0.075, 0.13, 0.13, 0.028), (-0.075, 0.14, 0.12, 0.028), (0.035, 0.05, 0.22, 0.026), (-0.04, 0.17, 0.02, 0.024)):
        path = np.array(bent([foot + [0, 0.020, 0], top, top + [x * 0.6, up * 0.8, -back * 0.35], top + [x, up * 0.75, -back], top + [x * 1.3, up * 0.35, -back * 1.35]], 12))
        w.part.tube(path, r * curve([0, 0.25, 0.6, 1], [0.75, 0.8, 1.0, 0.06])(np.linspace(0, 1, 12)), hair, near, sides=7)


def poacher():
    w = small("outfit:poacher")
    jerkin(w)
    skirt(w)
    fur(w)
    topknot(w)
    girdle(w)
    quiver(w)
    loot(w)
    wraps(w, LINEN, 0.6)
    return entry(w)


# --- behind a shield ------------------------------------------------------------------------------------------


def hoop(w, form, at, colour, weights):
    """A flat band of iron round the staves, `at` of the way down."""
    a = around(49)
    rows = []
    for d, more in ((-0.034, 0.001), (-0.030, 0.007), (0.030, 0.007), (0.034, 0.001)):
        x, z = form(np.array([at + d]))[0]
        rows.append(np.stack([(x + more) * np.sin(a), 0 * a + BARREL[0] + (BARREL[1] - BARREL[0]) * (at + d), (z + more) * np.cos(a) + 0.010], -1))
    q = np.stack(rows)
    w.part.grid(q, colour, weights, away=np.stack([0 * q[:, 0, 0], q[:, 0, 1], 0 * q[:, 0, 0] + 0.010], 1))


BARREL = (1.090, 0.585)  # from where to where it goes


def barrel(w):
    """Its bottom knocked out, hung from the shoulders with rope."""
    a = around(81)
    t = np.linspace(0, 1, 9)[:, None]
    form = lambda t_: curve([0, 0.45, 1], [[0.216, 0.208], [0.246, 0.238], [0.214, 0.206]])(t_)
    f = form(t[:, 0])
    stave = 16 * a / math.tau
    groove = 0.007 * np.exp(-(((stave - np.round(stave)) / 0.05) ** 2))
    rough = np.interp((np.floor(stave) % 16), np.arange(16), 0.022 * np.sin(np.arange(16) * 2.4))
    rough = rough - 0.085 * (np.floor(stave) % 16 == 2) - 0.050 * (np.floor(stave) % 16 == 13)
    high, low = BARREL[0] + rough, BARREL[1] + 0.4 * rough[::-1]
    y = high + (low - high) * t
    q = np.stack([(f[:, :1] - groove) * np.sin(a), y, (f[:, 1:] - groove) * np.cos(a) + 0.010], -1)
    q[:, -1] = q[:, 0]
    p = w.patch(1200, 520, MAIN)
    weave(p, 31, 0.015)
    for k in range(16):
        u = (k + 0.5) / 16
        if k % 3 == 1:
            tone(p, [[(u - 0.031, 0), (u + 0.031, 0), (u + 0.031, 1), (u - 0.031, 1)]], (0.80, 0.74, 0.72))
        pen(p, [[(k / 16, 0), (k / 16 + 0.001, 0.5), (k / 16, 1)]], 9, SEAM)
        pen(p, [[(u - 0.010, 0.1 + 0.03 * (k % 4)), (u - 0.006, 0.4), (u - 0.012, 0.7)], [(u + 0.012, 0.35), (u + 0.009, 0.6), (u + 0.014, 0.93)]], 4, (0.62, 0.54, 0.54))
    p.dot(0.55, 0.52, 0.018, (0, 60))  # where the tap was
    middle = np.stack([0 * t[:, 0], y.mean(1), 0 * t[:, 0] + 0.010], 1)
    w.part.sheet(q, 0.016, p, "chest", away=middle, lining_patch=w.patch(40, 40, (0, 70)), closed=True)
    iron = w.patch(40, 200, IRON)
    for v in (0.26, 0.52, 0.86):
        hoop(w, form, v, iron, "chest")
    for m in (1, -1):
        front, rear = np.array([0.105 * m, 1.000, 0.214]), np.array([0.105 * m, 1.000, -0.194])
        path = np.array(bent([front, front + [0, 0.13, -0.025], [0.125 * m, 1.262, 0.050], rear + [0, 0.15, 0.0], rear], 22))
        rope(w, path, 0.0145, "chest")
        for end in (front, rear):
            w.part.blob(end, (0.028, 0.026, 0.022), w.patch(30, 30, ROPE), "chest", n=6)


def funnel(w):
    a = around(41)
    f = curve([0, 0.05, 0.10, 0.52, 0.58, 1], [[0.186, 0], [0.190, 0.008], [0.182, 0.018], [0.050, 0.165], [0.041, 0.180], [0.030, 0.315]])(np.linspace(0, 1, 22))
    r, y = f[:, :1], f[:, 1:]
    r = r - 0.022 * np.exp(-(((a - 0.7) / 0.35) ** 2) - (((y - 0.08) / 0.03) ** 2))
    q = np.stack([r * np.sin(a) + 0.10 * y, y + 0 * a, 1.08 * r * np.cos(a) - 0.22 * y], -1)
    # Its spout was bent by a door.
    q[..., 2] -= 2.6 * np.clip(y - 0.20, 0, 1) ** 2
    q = q + _h(0, 0.176, -0.012)
    q[:, -1] = q[:, 0]
    p = w.patch(700, 420, IRON)
    tone(p, [[(0.04, 0), (0.28, 0), (0.28, 1), (0.04, 1)], [(0, 0.52), (1, 0.52), (1, 0.57), (0, 0.57)]], (0.66, 0.64, 0.68))
    for u, v in ((0.12, 0.12), (0.36, 0.10), (0.61, 0.14), (0.83, 0.11), (0.45, 0.55), (0.75, 0.56)):
        p.poly([(u - 0.012, v), (u + 0.012, v), (u + 0.006, v + 0.16), (u - 0.003, v + 0.24)], RUST)
    p.line([(0, 0.05), (1, 0.05)], 0.02, BRIGHT).line([(0.52, 0.12), (0.52, 1)], 0.012, BRIGHT)
    middle = np.stack([q[..., 0].mean(1), q[..., 1].mean(1) - 0.02, q[..., 2].mean(1)], 1)
    w.part.sheet(q, 0.007, p, "head", away=middle, lining_patch=w.patch(40, 40, SOOT), closed=True)
    chin = [(0.150, 0.180, 0.0), (0.122, 0.090, 0.012), (0.080, -0.010, 0.050), (0, -0.040, 0.085)]
    rope(w, bent([_h(*c) for c in [*chin, *((-x, y_, z) for x, y_, z in chin[-2::-1])]], 26), 0.010, "head")


def cooper():
    w = small("outfit:cooper")
    jerkin(w)
    sleeves(w)
    barrel(w)
    funnel(w)
    wraps(w, LINEN, 0.2)
    return entry(w)


def patches(p, across, down, seed=0):
    """A quilt: squares of whatever there was, each sewn down to a cushion."""
    n, m = max(4, across // 7), max(3, down // 8)
    rng = np.random.default_rng(seed)
    for i in range(n):
        for j in range(m):
            box = [(i / n, j / m), ((i + 1) / n, j / m), ((i + 1) / n, (j + 1) / m), (i / n, (j + 1) / m)]
            kind = rng.integers(0, 6)
            if kind < 2:
                p.poly(box, TRIM)
            elif kind == 2:
                p.poly(box, "#7d745c")
            tone(p, [[(i / n, (j + 0.72) / m), ((i + 1) / n, (j + 0.72) / m), *box[2:]]], (0.80, 0.73, 0.74))
    weave(p, seed + 40, 0.02)
    pen(p, [[(i / n, 0), (i / n + 0.002, 0.5), (i / n, 1)] for i in range(n + 1)] + [[(0, j / m), (0.5, j / m + 0.004), (1, j / m)] for j in range(m + 1)], 7, SEAM)
    return p


def pillow(w):
    centre = _h(0, 0.258, -0.030)
    s, t = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(-1, 1, 21))
    sag = 1 - 0.13 * (1 - s**2) * t**4 - 0.13 * (1 - t**2) * s**4  # its corners stand out
    p = w.patch(420, 420, TRIM)
    weave(p, 51, 0.02)
    for k in (0.2, 0.5, 0.8):
        p.line([(k, 0), (k, 1)], 0.05, LINEN)
    pen(p, [[(0.5, 0.5), (0.3, 0.35), (0.12, 0.3)], [(0.5, 0.5), (0.7, 0.7), (0.9, 0.72)], [(0.48, 0.5), (0.4, 0.75), (0.42, 0.92)], [(0.52, 0.5), (0.62, 0.3), (0.6, 0.1)]], 8, SEAM)
    for m in (1, -1):
        puff = 0.074 * np.clip((1 - np.abs(s) ** 3) * (1 - np.abs(t) ** 3), 0, 1) ** 0.55
        puff = puff * (1 - 0.45 * np.exp(-((s / 0.13) ** 2)) * (m > 0))  # the rope presses it down
        q = centre + np.stack([0.215 * s * sag, m * puff + 0.020 * (s * t), 0.205 * t * sag], -1)
        w.part.grid(q, p, "head", away=centre)
    lump = w.patch(30, 60, ROPE)
    for x in (1, -1):
        for z in (1, -1):
            c = centre + [0.215 * x, 0.020 * x * z, 0.205 * z]
            d = unit(np.array([x, -0.5, z], float))
            w.part.tube(np.array([c - d * 0.02, c + d * 0.02, c + d * 0.055]), np.array([0.010, 0.022, 0.016]), lump, "head", sides=6)
    side = [(0.0, 0.312, -0.030), (0.110, 0.322, -0.024), (0.212, 0.262, -0.016), (0.140, 0.120, 0.008), (0.085, -0.010, 0.050), (0, -0.042, 0.085)]
    ring = [*side, *((-x, y, z) for x, y, z in side[-2:0:-1]), side[0]]
    rope(w, bent([_h(*c) for c in ring], 46), 0.011, "head")


def sleeper():
    w = small("outfit:sleeper")
    mail(w, patches)
    girdle(w)
    pillow(w)
    m = w.part.mark()
    wound(w, [(0.10, 0.215, 0.002), (0.10, 0.14, -0.002), (0.10, 0.070, -0.006)], [0.046, 0.040, 0.042], 4, on_leg, LINEN, 0.7)
    wound(w, [ELBOW + [0.08, 0, 0], ELBOW + [0.20, 0, 0], WRIST - [0.01, 0, 0]], [0.050, 0.045, 0.036], 5, on_arm, LINEN, 0.1)
    w.part.mirror(m)
    return entry(w)
