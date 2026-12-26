"""What tells one rat of a pack from the next, and one spider: what grows on them, and what they are stuck in.

The body stays the one in `rat.py` or `spider.py`, in other colours; seen from above, its back is what one sees.
"""

import math

import numpy as np

import rat
import spider
from drawn import pen, tone, wedge
from goblin import Wear
from mesh import curve, smooth, unit
from rat import on_trunk, slope, tuft
from solid import around, ball, cast, melt, skin

SHADE, INK = (0.66, 0.60, 0.62), (0.42, 0.36, 0.40)


def small(name):
    w = Wear(name)
    w.part.atlas.final = 512
    return w


def entry(w):
    from pack import Entry

    return Entry(w.name, w.part, ["skin", "main", "trim"], w.bones, w.springs, both=True, kind="monster")


def on_back(solid, z, a, y=0.43):
    """A place on a back, `a` degrees from the middle, and which way is out there."""
    up = np.array([math.sin(math.radians(a)), math.cos(math.radians(a)), 0])
    s = cast(solid, np.array([0, y, z]), up, 0.5)
    return s, slope(solid, s[None])[0]


# --- rats --------------------------------------------------------------------------------------------------


def plain():
    """The bristles of the first one."""
    w = small("outfit:plain")
    rat.mane(w.part)
    return entry(w)


def cap(w, at, out, r, tall, tops, under, stem, near, seed):
    """A mushroom: its cap pale and spotted, wide for its stem."""
    out = unit(np.asarray(out, float))
    side = unit(np.cross(out, [0.3, 0.2, 1.0]))
    ahead = np.cross(side, out)
    top = at + out * tall
    w.part.tube(np.array([at - out * 0.02, at + out * tall * 0.5 + side * 0.006, top]), r * np.array([0.36, 0.26, 0.30]), stem, near, sides=8)
    a = around(23)
    f = np.array([[0.25, -0.10], [0.85, -0.20], [1.10, -0.20], [1.14, -0.10], [0.98, 0.10], [0.66, 0.26], [0.30, 0.34], [0.002, 0.35]])
    wave = 1 + 0.06 * np.sin(a * 3 + seed) + 0.03 * np.sin(a * 5)
    wave[-1] = wave[0]
    q = top + (r * f[:, :1] * wave)[..., None] * (side * np.cos(a)[:, None] + ahead * np.sin(a)[:, None])[None] + (r * f[:, 1:])[..., None] * out
    w.part.grid(q[1:], tops, near, away=top - out * r * 0.2)
    w.part.grid(q[:3], under, near, away=top + out * r)


def mossback():
    w = small("outfit:mossback")
    whole = melt(0.05, rat.trunk, rat.skull)
    moss, deep = (w.patch(60, 120, c) for c in ((2, 200), (2, 140)))
    for p in (moss, deep):
        tone(p, [[(0, 0), (1, 0), (1, 0.18), (0.5, 0.30), (0, 0.18)]], SHADE)
    rng = np.random.default_rng(5)
    for r, z in enumerate(np.linspace(0.36, -0.48, 15)):
        for k, a in enumerate(np.linspace(-66, 66, 7) + (r % 2) * 10):
            s, o = on_back(whole, z, a + rng.uniform(-5, 5))
            way = np.array([0.5 * o[0], -0.1, -1.0])
            tuft(w.part, deep if (r + k) % 3 == 0 else moss, s, way - o * (way @ o) + o * 0.30, o, rng.uniform(0.07, 0.11), 0.040, on_trunk, 0.05, 0.40)
    tops = w.patch(300, 160, "#7d5238")
    for k, (u, v) in enumerate(((0.1, 0.55), (0.27, 0.75), (0.45, 0.5), (0.6, 0.72), (0.78, 0.52), (0.92, 0.76))):
        tops.dot(u, v, 0.030, "#d8caa6")
    tops.rect(0, 0, 1, 0.30, "#cbb98f")
    tone(tops, [wedge(0.5, 0.3, 0.55, 1, 0.12)], SHADE)
    under = w.patch(200, 60, "#b3a180")
    pen(under, [[(u, 0), (u, 1)] for u in np.linspace(0.03, 0.97, 18)], 4, INK)
    stem = w.patch(40, 60, "#94866c")
    for k, (z, a, r, tall) in enumerate(((0.17, 8, 0.112, 0.105), (0.02, -30, 0.090, 0.085), (0.03, 34, 0.072, 0.075), (-0.13, 6, 0.098, 0.075), (-0.27, -34, 0.066, 0.065), (-0.29, 27, 0.080, 0.070), (0.27, -30, 0.054, 0.065), (-0.42, -3, 0.052, 0.055))):
        s, o = on_back(whole, z, a)
        cap(w, s, o + [0, 0.45, -0.10], r, tall, tops, under, stem, on_trunk, k * 1.7)
    return entry(w)


def jarred():
    """It went for what was in the jar. The jar is gone since, except for its neck."""
    w = small("outfit:jarred")
    n = 57
    a = around(n)
    v = np.linspace(0, 1, 11)
    f = curve([0, 0.08, 0.16, 0.42, 0.60, 0.80, 1], [[0.166, 0.375], [0.182, 0.372], [0.176, 0.350], [0.158, 0.310], [0.186, 0.262], [0.258, 0.215], [0.300, 0.130]])(v)
    # It broke in straight lines, into a few large points.
    broken = np.interp(a, np.linspace(-math.pi, math.pi, 12), [0.02, 0.10, -0.02, 0.06, -0.05, 0.07, 0.11, -0.04, 0.03, -0.06, 0.09, 0.02])
    low = np.clip(-np.cos(a), 0, 1)  # under its breast there is less of it left: the legs have to go somewhere
    end = f[:, 1:] + smooth(0.55, 1, v)[:, None] * (0.030 + broken + 0.05 * low)
    r = f[:, :1]
    q = np.stack([r * np.sin(a), 0.452 + r * (1.02 - 0.12 * low) * np.cos(a), end], -1)
    p = w.patch(900, 420, "#4a626b")
    p.rect(0, 0, 1, 0.20, "#b9ab8c")
    p.rect(0, 0.46, 1, 0.53, "#b9ab8c")
    for u in np.arange(0.02, 1, 0.075):
        p.poly([(u, 0.70), (u + 0.030, 0.58), (u + 0.060, 0.70), (u + 0.030, 0.82)], "#b9ab8c")
    tone(p, [[(0.0, 0.0), (0.24, 0), (0.22, 1), (0, 1)], [(0.76, 0), (1, 0), (1, 1), (0.78, 1)]], SHADE)
    pen(p, [[(0.40, 1), (0.42, 0.8), (0.39, 0.64), (0.43, 0.48)], [(0.66, 1), (0.64, 0.86), (0.67, 0.74)]], 7, INK)
    # Glaze: a hard light along it.
    for u, wide in ((0.40, 0.020), (0.445, 0.007)):
        p.poly([(u, 0.03), (u + wide, 0.03), (u + wide * 1.3, 0.94), (u, 0.90)], "#d3dcd8")
    middle = np.stack([v * 0, v * 0 + 0.452, f[:, 1]], 1)
    w.part.sheet(q, 0.024, p, "body", away=middle, lining_patch=w.patch(40, 40, "#8a7a60"), closed=True)
    # Hardly any hair is left on it, and every bone of its back shows.
    whole = melt(0.05, rat.trunk, rat.skull)
    knob, hair = w.patch(40, 40, (1, 178)), w.patch(40, 90, (2, 200))
    for k, z in enumerate(np.linspace(0.05, -0.47, 9)):
        s, o = on_back(whole, z, 0)
        w.part.blob(s - o * 0.004, (0.026, 0.024, 0.024), knob, on_trunk, n=7)
        for m in (-1, 1):
            if k % 2 == 0:
                s, o = on_back(whole, z, m * 24)
                tuft(w.part, hair, s, o * 0.9 + [0, 0, -1], o, 0.13, 0.012, on_trunk, -0.1, 0.9)
    return entry(w)


# --- spiders ------------------------------------------------------------------------------------------------


def unburdened():
    """The hair on the back of the first one: on the others something else sits there."""
    w = small("outfit:plain")
    spider.coat(w.part)
    return entry(w)


def brood():
    """Carries its eggs, wound in silk, on its back."""
    w = small("outfit:brood")
    silk = w.patch(420, 260, "#b7b09f")
    pen(silk, [[(u, 0.05), (u + 0.10, 0.4), (u + 0.04, 0.95)] for u in np.linspace(0, 0.9, 9)] + [[(0, v), (0.3, v + 0.09), (0.6, v - 0.03), (1, v + 0.06)] for v in (0.3, 0.5, 0.68)], 4, (0.72, 0.68, 0.70))
    egg = w.patch(80, 80, "#cfc7b0")
    tone(egg, [[(0, 0.62), (1, 0.62), (1, 1), (0, 1)]], (0.72, 0.66, 0.68))
    rng = np.random.default_rng(4)
    at = np.array([0, 0.745, -0.545])
    bundle = melt(0.05, ball(at, (0.185, 0.130, 0.205)), ball(at + [0.05, 0.05, 0.05], (0.120, 0.105, 0.120)), ball(at + [-0.05, 0.03, -0.08], (0.125, 0.105, 0.110)))
    z = np.linspace(0.225, -0.225, 20)
    line = np.stack([z * 0, z * 0 + at[1], z + at[2]], 1)
    q = skin(bundle, line, around(29), far=0.4)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    w.part.grid(q, silk, "abdomen", away=line)
    for k in range(17):
        way = unit(np.array([rng.uniform(-1, 1), rng.uniform(0.15, 1), rng.uniform(-1, 1)]))
        s = cast(bundle, at, way, 0.4)
        r = rng.uniform(0.036, 0.052)
        w.part.blob(s + way * r * 0.15, (r, r, r), egg, "abdomen", n=7)
    # Threads round the whole of its body hold it.
    thread = w.patch(30, 120, "#c8c1af")
    a = np.linspace(0, math.tau, 34, endpoint=False)
    whole = melt(0.03, spider.sack, bundle)
    for z0, lean in ((-0.43, 0.10), (-0.52, -0.12), (-0.62, 0.05), (-0.67, -0.08)):
        way = np.stack([np.sin(a), np.cos(a), lean * np.cos(a)], 1)
        s = cast(whole, np.broadcast_to([0, 0.58, z0], way.shape), unit(way), 0.5)
        w.part.tube(s + unit(way) * 0.003, 0.0085, thread, "abdomen", sides=5, up=(0, 0, 1), loop=True)
    return entry(w)


def thorned():
    """A second shell over the first: bands, and thorns along its edge."""
    w = small("outfit:thorned")
    z = np.linspace(-0.265, -0.800, 30)
    line = np.stack([z * 0, np.interp(z, [-0.88, -0.8, -0.6, -0.2], [0.47, 0.475, 0.53, 0.55]), z], 1)
    a = around(41, -1.75, 1.75)
    q = skin(spider.sack, line, a, far=0.45)
    t = np.linspace(0, 1, 30)
    ridge = 0.016 + 0.010 * np.abs(np.sin(t * math.pi * 4))[:, None] + 0.012 * np.exp(-((a / 0.10) ** 2))[None]
    q = q + slope(spider.sack, q.reshape(-1, 3)).reshape(q.shape) * ridge[..., None]
    p = w.patch(620, 520, (1, 200))
    for k in range(4):
        v = (k + 0.5) / 4
        edge_ = [(u, v - 0.060 + 0.030 * abs(2 * u - 1) + 0.012 * math.sin(u * 40)) for u in np.linspace(0, 1, 40)]
        p.poly(edge_ + [(u, y + 0.115) for u, y in edge_[::-1]], (2, 210))
    pen(p, [[(0, k / 4), (0.25, k / 4 + 0.008), (0.5, k / 4), (0.75, k / 4 + 0.008), (1, k / 4)] for k in range(1, 4)] + [[(0.5, 0.02), (0.497, 0.5), (0.5, 0.98)]], 9, INK)
    tone(p, [[(0, 0), (0.13, 0), (0.13, 1), (0, 1)], [(0.87, 0), (1, 0), (1, 1), (0.87, 1)]], SHADE)
    w.part.sheet(q, 0.012, p, "abdomen", away=line, lining_patch=w.patch(40, 40, (1, 120)))
    horn = w.patch(60, 160, (1, 150))
    tone(horn, [[(0.5, 0), (0.95, 0), (0.95, 1), (0.5, 1)]], SHADE)
    tip = [(0, 0.55), (0.25, 0.60), (0.5, 0.54), (0.75, 0.60), (1, 0.55), (1, 1), (0, 1)]
    horn.poly(tip, (2, 225))
    s_ = np.linspace(0, 1, 7)[:, None]
    for row, long in ((3, 0.13), (10, 0.18), (17, 0.20), (24, 0.17)):
        for col in (4, 36):
            root = q[row, col]
            o = unit(root - line[row])
            path = root - o * 0.015 + (o + [0, 0.45, -0.15]) * long * s_ + np.array([0, 0.25, -0.35]) * long * s_**2
            w.part.tube(path, np.array([0.034, 0.031, 0.026, 0.020, 0.014, 0.008, 0.001]), horn, "abdomen", sides=8)
    for row, long in ((6, 0.09), (14, 0.12), (22, 0.12)):
        root = q[row, 20]
        path = root - [0, 0.015, 0] + np.array([0, 0.9, -0.35]) * long * s_ + np.array([0, 0, -0.45]) * long * s_**2
        w.part.tube(path, 0.85 * np.array([0.034, 0.031, 0.026, 0.020, 0.014, 0.008, 0.001]), horn, "abdomen", sides=8)
    return entry(w)
