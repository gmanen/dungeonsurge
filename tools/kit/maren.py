"""Maren, chaplain: mends people, collects keepsakes, always has cold hands.

A thick knitted shawl with a fringe, crossed over the chest and knotted behind, a cream skirt like a bell with suns on its
hem, an apron, a belt of keepsakes, grey mittens; a parting, a braid over her head like a crown and a low twisted bun. `shawl` is made by hand, as it lies
over hanging arms; the skirt falls in Blender (drape.py): `drape_on` is what it falls on, `GARMENTS` how.
"""

import math

import numpy as np

import legwear
import planes
import relief
from body import CHIN, FINGERS, HEAD_Z, PALM, SHOULDER, WRIST, arm, arm_radius, arm_z, hand, on_torso, ring, shell, sleeve, trouser, trunk
from boneclothes import closed, middle_of
from drawn import blur, folds, hung, pen, tone, under, wedge
from locks import Locks
from mesh import TAU, curve, smooth, spline, unit
from planes import U
from outfits import D, GOLD, LEATHER_DARK, Suit, boots, ease, guige, legs, stitches, weave

CREAM, MADDER, SUN, SHAWL, SHAWL_DARK = "#c4b398", "#772e2c", "#c8944a", "#9c6a34", "#744d26"
APRON, BELT, WOOL, STOCKING, BOOT, SILVER = "#7b5238", "#5a3a2a", "#8d9098", "#6d6660", "#5d4030", "#c6ced8"
WARM, INK = (0.84, 0.74, 0.70), (0.50, 0.38, 0.36)  # shade and pen lines on her warm cloth
LINEN_SHADE, LINEN_INK = (0.80, 0.74, 0.76), (0.58, 0.47, 0.46)
WAIST = 1.055
PLEATS = [(0.045, 0.015), (0.205, 0.016), (0.262, 0.013), (0.372, 0.014), (0.590, 0.014), (0.735, 0.015), (0.785, 0.013), (0.900, 0.014), (0.955, 0.015)]
DEEP = [(0.118, 0.026, 0.060), (0.318, 0.022, 0.050), (0.648, 0.030, 0.066), (0.838, 0.020, 0.044)]  # where round her, how wide, how deep
LEG, DOWN = 0.955, 0.04275


# --- her build: short and sturdy, a round face ------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.46, y)[..., None]
    return np.array([1.035, 1, 1.08]) * (1 - k) + k


def unbuild(p):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1]
    p[..., 1] = np.where(y < 0.95 * LEG, y / LEG, y + DOWN)
    return p / _wide(p[..., 1])


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


EAR = np.array([0.0835, CHIN + 0.0835, -0.0060])
JAW = planes.under_chin(planes.homely, runs_out=42, ends=(84, 40))
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.homely, _wide, LEG, -DOWN, hairline, breast=1.36)


def build(p, worn=False):
    """On a short woman the head is a little smaller too, from the neck up."""
    p, foot = _build(p, worn), np.array([0, CHIN - DOWN, -0.018])
    k = 0.045 * smooth(-0.030, 0.015, p[..., 1] - foot[1])[..., None]
    return p + (foot - p) * k


# --- what falls -------------------------------------------------------------------------------------


def bell(out, rows=16, cols=57):
    """From the waist to over the ankles, as wide as petticoats hold it."""
    a, t = np.meshgrid(np.linspace(-180, 180, cols), np.linspace(0, 1, rows))
    d = 0.80 * t
    wide = curve([0, 0.05, 0.20, 0.45, 0.80], [0.0, 0.028, 0.095, 0.160, 0.215])(d) + out
    x, z = ring(a * D, 0.142 + wide, 0.094 + wide, 0.098 + wide, 2.05)
    return np.stack([x, WAIST - d, z], -1)


def skirt():
    q = bell(0.030)
    r = 1 + 0.03 * smooth(0, 1, np.linspace(0, 1, len(q)))[:, None]
    return np.stack([q[..., 0] * r, q[..., 1], q[..., 2] * r], -1)


# Her shawl, made as it lies over arms that hang straight down. How far down the wool, then how far out and how high, over the
# shoulders, before and behind.
OVER_ARM = [(0, 0.070, 1.432), (0.04, 0.112, 1.428), (0.09, 0.168, 1.420), (0.13, 0.214, 1.394), (0.17, 0.243, 1.354), (0.25, 0.264, 1.274), (0.36, 0.280, 1.164), (0.80, 0.330, 0.725)]
BEFORE = [(0, 0.066, 1.430), (0.04, 0.100, 1.406), (0.09, 0.128, 1.364), (0.15, 0.150, 1.306), (0.25, 0.160, 1.206), (0.40, 0.172, 1.058), (0.90, 0.21, 0.56)]
BEHIND = [(0, 0.076, 1.434), (0.04, 0.106, 1.408), (0.09, 0.134, 1.366), (0.16, 0.152, 1.298), (0.30, 0.164, 1.158), (0.45, 0.180, 1.010), (0.95, 0.23, 0.51)]
# Its large folds: (round her in degrees, how far down), how deep, how wide. They run from the shoulders to the knot behind.
FALLS = [
    ([(34, 0.10), (44, 0.50), (56, 1.25)], 0.022, 0.026),
    ([(-36, 0.14), (-47, 0.55), (-54, 1.25)], 0.024, 0.027),
    ([(66, 0.30), (72, 0.66), (84, 1.25)], 0.022, 0.028),
    ([(-70, 0.24), (-78, 0.62), (-82, 1.25)], 0.023, 0.026),
    ([(98, 0.36), (104, 0.70), (108, 1.25)], 0.021, 0.027),
    ([(-101, 0.32), (-108, 0.66), (-112, 1.25)], 0.023, 0.028),
    ([(122, 0.16), (134, 0.55), (139, 1.25)], 0.025, 0.028),
    ([(-124, 0.22), (-137, 0.60), (-141, 1.25)], 0.022, 0.027),
    ([(148, 0.12), (160, 0.50), (166, 1.25)], 0.025, 0.028),
    ([(-150, 0.10), (-163, 0.48), (-170, 1.25)], 0.024, 0.026),
]


def shawl(rows=26, cols=145):
    """Round both shoulders to the elbows, open at the breast, a point behind."""
    a, t = np.meshgrid(np.linspace(-math.pi, math.pi, cols), np.linspace(0, 1, rows) ** 0.92)
    first = 0.150 * np.exp(-((np.abs(a) / 0.52) ** 2.4))
    behind = np.hypot((np.abs(a) - math.pi), 0.16) - 0.10
    last = 0.315 + 0.170 * np.clip(1 - behind / 1.2, 0, 1) - 0.035 * np.exp(-((a / 0.6) ** 2)) + 0.018 * np.exp(-(((a - 1.5) / 0.5) ** 2))
    d = first + (last - first) * t
    side, front, back = (curve([k[0] for k in w], [k[1:] for k in w])(d) for w in (OVER_ARM, BEFORE, BEHIND))
    ahead = np.where((np.cos(a) > 0)[..., None], front, back)
    k = np.abs(np.cos(a)) ** 1.6
    q = np.stack([side[..., 0] * np.sin(a), side[..., 1] * (1 - k) + ahead[..., 1] * k, ahead[..., 0] * np.cos(a) - 0.012], -1)
    out = unit(q * [1, 0, 1] + [0, 0, 0.012])
    deep = relief.creases(np.degrees(a), t, FALLS, 0.42)
    folded = q - out * (1.5 * deep - 0.006 * smooth(0.1, 0.5, t))[..., None]
    folded[..., 1] += 1.2 * deep * t**3
    folded[:, -1] = folded[:, 0]
    return folded


GARMENTS = {
    "skirt": dict(start=skirt, net=(13, 49), low=0.22, top=1.10, full=1.03, gather=[9, 0.016], bend=6, waves=3, mass=0.5, frames=70, pins=[1, 0.4], wind=[1, 0, -0.4, 500], seed=5),
}


def body(s):
    shell(s.part, np.linspace(0.842, 1.40, 24), 0.018, s.plain(CREAM), weights=trunk)
    legs(s, BOOT, puff=0.0, low=0.15)
    m = s.part.mark()
    sleeve(s.part, np.linspace(0.153, 0.60, 24), 0.024, s.plain(CREAM))
    s.part.mirror(m)


def drape_on(s):
    body(s)
    q = bell(0.012)
    s.part.grid(q, s.plain(CREAM), "hips", away=middle_of(q))


def rounded(q, k):
    """Closed cloth, evened out all round, its columns the same distance apart along the hem."""
    ringed = q[:, :-1]
    n = ringed.shape[1]
    q = blur(np.concatenate([ringed] * 3, 1), k, 1)[:, n : 2 * n + 1]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[-1], axis=0), axis=1))])
    at = np.linspace(0, s[-1], n + 1)
    return np.stack([np.stack([np.interp(at, s, row[:, c]) for c in range(3)], -1) for row in q])


# --- paint ---------------------------------------------------------------------------------------------


def sun(p, u, v, r, tall, colour=SUN, turn=0.0, rays=10):
    """A disc and long pointed rays that do not touch it. `r` across, in shares of the width; `tall` makes it round."""
    at = lambda b, k: (u + r * k * math.cos(b), v + r * k * tall * math.sin(b))
    p.poly([at(b, 0.46) for b in np.linspace(0, math.tau, 28)], colour)
    for k in range(rays):
        b, w = turn + k * math.tau / rays, 0.15 if k % 2 else 0.19
        p.poly([at(b - w, 0.60), at(b, 0.84 if k % 2 else 1.0), at(b + w, 0.60)], colour)


def knit(p, across, down):
    """Fine ribs: at arm's length wool, not a pattern."""
    p.emboss(lambda u, v: 0.55 * np.abs(np.sin(u * across * math.pi)) ** 0.7 + 0.30 * np.abs(np.sin((v * down + 0.25 * np.sin(u * across * math.tau)) * math.pi)))
    return p


def border(p, v, wide, thread=MADDER, light=CREAM):
    """Two woven lines and a row of small stitches between them, along the edge at `v`."""
    p.rect(0, v, 1, v + 0.22 * wide, thread).rect(0, v + 0.78 * wide, 1, v + wide, thread)
    stitches(p, [(0, v + 0.5 * wide), (0.5, v + 0.5 * wide), (1, v + 0.5 * wide)], light, 0.12 * wide, 110)


# --- clothes ------------------------------------------------------------------------------------------------


def dress(s):
    p = s.patch(620, 460, CREAM)
    weave(p, 3, 0.010)
    tone(p, [wedge(0.60, 0.95, 0.64, 0.45, 0.04), wedge(0.36, 0.95, 0.33, 0.5, 0.04), wedge(0.49, 0.98, 0.50, 0.62, 0.03)], LINEN_SHADE)
    relief.creased(p, [[(0.62, 0.95), (0.63, 0.7), (0.65, 0.5)], [(0.37, 0.95), (0.36, 0.75), (0.33, 0.55)], [(0.50, 0.98), (0.505, 0.8), (0.50, 0.66)]], 8, 1.1, 0.66)
    s.wrap(1.0, 1.412, lambda a, t: 0.018 + 0.016 * np.exp(-(((t - 0.80) / 0.11) ** 2)), p, rows=16, cols=45)
    # Laced at the breast, as far as the shawl lets one see, and gathered under it.
    relief.creased(p, [[(0.5, 0.30), (0.501, 0.65), (0.5, 1.0)], *[[(u, 0.98), (u + (0.5 - u) * 0.04, 0.86)] for u in (0.42, 0.45, 0.475, 0.53, 0.555, 0.585)]], 7, 1.1, 0.68)
    for v in (0.42, 0.52, 0.62, 0.72):
        p.line([(0.488, v), (0.512, v + 0.05)], 0.0050, WOOL).line([(0.512, v), (0.488, v + 0.05)], 0.0050, WOOL)
    c = s.patch(300, 110, CREAM).shade(lambda u, v: 1.02 - 0.12 * v)
    relief.creased(c, [[(0.05, 0.5), (0.5, 0.62), (0.95, 0.5)]], 6, 1.1, 0.66)
    s.collar(c, 1.385, 1.442, 0.069, 0.056, gap=1, thick=0.005)

    q = rounded(unbuild(closed(hung("maren-skirt", (24, 97)))), 1.2)
    # Pleats: shallow at the belt, deep at the hem, no two the same width.
    t, u = np.linspace(0, 1, len(q))[:, None], np.linspace(0, 1, q.shape[1])[None]
    dip = sum(np.exp(-(((u - c + 0.006 * np.sin(5 * t + 9 * c)) / w) ** 2)) for c, w in PLEATS) * smooth(0.05, 0.75, t)
    q = q - unit((q - middle_of(q).reshape(-1, 1, 3)) * [1, 0, 1]) * (0.036 * dip)[..., None]
    out = unit((q - middle_of(q).reshape(-1, 1, 3)) * [1, 0, 1])
    for c, w, d in DEEP:
        x = (u - c - 0.012 * np.sin(3 * t + 20 * c)) / w
        q = q - out * (d * (np.exp(-(x**2)) - 0.42 * np.exp(-(((np.abs(x) - 1.7) / 0.8) ** 2))) * smooth(0.02, 0.9, t))[..., None]
    # Where a fold goes in, the hem comes up; it hangs lower on her left.
    q[..., 1] += 0.022 * dip * t**2
    q[..., 1] -= t**2 * (0.050 * np.exp(-(((u - 0.72) / 0.13) ** 2)) - 0.022 * np.exp(-(((u - 0.27) / 0.12) ** 2)))
    # Room behind for a heel that comes up.
    q[..., 2] -= 0.050 * smooth(0.62, 0.30, q[..., 1]) * smooth(-0.02, -0.25, q[..., 2])
    p = s.patch(1240, 600, CREAM)
    weave(p, 5, 0.010)
    tone(p, [wedge(c + 0.004, 0.99, c + 0.002, 0.10 + 0.9 * w, 1.5 * w) for c, w in PLEATS], LINEN_SHADE)
    relief.creased(p, [[(c - 0.4 * w, 0.99), (c - 0.2 * w, 0.6), (c, 0.16 + 2 * w)] for c, w in PLEATS], 8, 1.1, 0.66)
    tone(p, [[(c + 0.3 * w, 0.06), (c + 1.25 * w, 0.99), (c - 0.55 * w, 0.99), (c - 0.1 * w, 0.55)] for c, w, _ in DEEP], (0.66, 0.60, 0.64))
    pen(p, [[(c - 0.55 * w, 0.99), (c - 0.12 * w, 0.55), (c + 0.3 * w, 0.06)] for c, w, _ in DEEP], 9, (0.42, 0.33, 0.34))
    folds(p, q, LINEN_SHADE, LINEN_INK, wide=6, depth=0.005, ink_at=0.009, pen_width=8, least=8, top=0.0)
    tone(p, [under(0.06, 0.01, 5)], LINEN_SHADE)
    # The hem: a band of madder, its edge like flames, and suns that sit on it, evenly round.
    row = q[int(0.86 * (len(q) - 1))]
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(row, axis=0), axis=1))])
    round_, drop = along[-1], np.linalg.norm(q[-1] - q[0], axis=-1).mean()
    n = round(round_ / 0.165)
    shade = np.asarray(p.rgb, float) / np.array([int(CREAM[k : k + 2], 16) for k in (1, 3, 5)])
    edge = [(u, 0.800 + 0.012 * math.sin(u * math.tau * n + math.pi / 2)) for u in np.linspace(0, 1, 40 * n)]
    p.poly([*edge, (1, 1), (0, 1)], MADDER)
    for k in range(n):
        u = float(np.interp((k + 0.5) / n * round_, along, np.linspace(0, 1, len(row))))
        sun(p, u, 0.885, 0.055 / round_, p.w / p.h * round_ / drop * (p.h / p.w), turn=0.15 * k)
    p.rect(0, 0.975, 1, 1, "#5c2220")
    # A square of the band's stuff, where a coal once fell in her lap.
    relief.mended(p, [(0.640, 0.44), (0.676, 0.425), (0.682, 0.545), (0.644, 0.56)], MADDER, SUN, 0.42)
    relief.darned(p, (0.300, 0.50), (0.309, 0.60), WOOL, 6, 0.0060, 0.0022)
    stitches(p, [(0.0, 0.775), (0.5, 0.775), (1.0, 0.775)], MADDER, 0.0022, 120)
    # The folds run on over the band.
    v = np.linspace(0, 1, p.h)[:, None, None]
    p.shade(np.where(v > 0.785, np.clip(shade, 0.55, 1.05), 1).mean(-1) if shade.ndim == 3 else 1)
    first = len(s.part.chunks)
    s.part.sheet(q, 0.007, p, s.low, away=middle_of(q), lining_patch=s.plain("#b5a488"), closed=True)
    ease(s, first, 0.12)
    return q


def apron(s, q):
    """Leather, over the front of the skirt, its lower corners round."""
    rows, cols = q.shape[:2]
    u = np.linspace(0.405, 0.585, 19)
    x = np.linspace(-1, 1, 19)
    long = 0.49 - 0.11 * np.clip((np.abs(x) - 0.55) / 0.45, 0, 1) ** 2.2
    soft = blur(q, 2.5, 1)
    n = unit((soft - middle_of(q).reshape(-1, 1, 3) if np.ndim(middle_of(q)) == 2 else soft * [1, 0, 1]) * [1, 0, 1])
    g = np.zeros((14, 19, 3))
    for j in range(19):
        for i, t in enumerate(np.linspace(0, 1, 14)):
            r, c = t * long[j] * (rows - 1), u[j] * (cols - 1)
            i0, j0 = min(int(r), rows - 2), min(int(c), cols - 2)
            a, b = r - i0, c - j0
            mix = lambda m: (m[i0, j0] * (1 - b) + m[i0, j0 + 1] * b) * (1 - a) + (m[i0 + 1, j0] * (1 - b) + m[i0 + 1, j0 + 1] * b) * a
            g[i, j] = np.maximum(0, 0) + mix(soft) + mix(n) * (0.014 + 0.004 * t)
    p = s.patch(360, 420, APRON)
    weave(p, 7, 0.02)
    tone(p, [wedge(0.62, 0.05, 0.70, 1.0, 0.16), under(0.07, 0.01, 2)], WARM)
    relief.creased(p, [[(0.60, 0.06), (0.63, 0.5), (0.64, 0.95)], [(0.28, 0.1), (0.25, 0.35), (0.24, 0.55)]], 8, 1.1, 0.66)
    hem = [(0.06, 0.02), (0.06, 0.92), (0.5, 0.945), (0.94, 0.92), (0.94, 0.02)]
    relief.creased(p, [[(0.035, 0.0), (0.035, 0.5), (0.04, 0.93)], [(0.965, 0.0), (0.965, 0.5), (0.96, 0.93)], [(0.04, 0.955), (0.5, 0.972), (0.96, 0.955)]], 8, 1.3, 0.66)
    stitches(p, [(0.075, 0.02), (0.075, 0.5), (0.09, 0.91), (0.5, 0.935), (0.91, 0.91), (0.925, 0.5), (0.925, 0.02)], "#c0935f", 0.012, 62)
    # A deep pocket, and the stain of what she pounds in the mortar.
    relief.mended(p, [(0.27, 0.36), (0.71, 0.345), (0.69, 0.66), (0.60, 0.70), (0.36, 0.70), (0.28, 0.665)], "#734729", "#c0935f", 1.0)
    p.rect(0.265, 0.345, 0.715, 0.385, BELT)
    relief.creased(p, [[(0.27, 0.395), (0.5, 0.40), (0.71, 0.39)]], 8, 1.2, 0.62)
    tone(p, [[(0.70, 0.76), (0.78, 0.74), (0.83, 0.79), (0.80, 0.85), (0.72, 0.84), (0.68, 0.80)], [(0.63, 0.83), (0.66, 0.82), (0.67, 0.85), (0.64, 0.86)]], (0.70, 0.80, 0.62))
    s.part.sheet(g, 0.006, p, s.low, away=(0, 0.8, -0.2), lining_patch=s.plain(BELT))
    # Herbs she picked on the way look out of it.
    leaf = s.patch(60, 60, "#6f7f4a")
    top, down, out = g[5, 7] * 0.5 + g[5, 8] * 0.5, unit(g[8, 8] - g[4, 8]), unit(g[5, 8] * [1, 0, 1])
    across = unit(np.cross(out, down))
    for x, lean, long, n in ((-0.016, -0.35, 0.060, 3), (0.002, 0.10, 0.078, 4), (0.018, 0.45, 0.052, 3)):
        way = unit(across * lean - down + out * 0.22)
        foot = top + across * x + down * 0.018 + out * 0.004
        s.part.tube([foot, foot + way * long * 0.6, foot + way * long], [0.0022, 0.0018, 0.001], leaf, s.low, sides=5)
        for i in range(n):
            at = foot + way * long * (0.42 + 0.58 * i / (n - 1))
            m = -1 if i % 2 else 1
            u = unit(way * 0.8 + across * m * 0.8)
            s.part.blob(at + u * 0.011, (0.0050, 0.0125, 0.0022), leaf, s.low, axes=np.stack([unit(np.cross(u, out)), u, out]), n=5)


def sleeves(s):
    """Full, gathered at the wrist into mittens without fingers."""
    m = s.part.mark()
    skin = s.patch(120, 120, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    x = np.concatenate([np.linspace(0.153, 0.42, 8), np.linspace(0.45, 0.602, 9)])
    p = s.patch(420, 560, CREAM)
    weave(p, 24, 0.010)
    relief.creased(p, [[(0.33, 0.96), (0.31, 0.78), (0.27, 0.60)], [(0.68, 0.96), (0.70, 0.8), (0.74, 0.62)], [(0.51, 0.98), (0.515, 0.86), (0.50, 0.74)], [(0.25, 0.44), (0.45, 0.49), (0.66, 0.45)]], 8, 1.1, 0.66)
    off = np.interp(x, [0.153, 0.30, 0.42, 0.52, 0.575, 0.602], [0.006, 0.008, 0.020, 0.036, 0.028, 0.008])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0062 * np.cos(7 * a + 1 + 5 * xx) * smooth(0.40, 0.56, xx), drop=0.012 * smooth(0.40, 0.54, x) * smooth(0.605, 0.57, x))
    wool = s.patch(260, 260, WOOL)
    relief.ribbed(wool, 18, 1.5, 12)
    tone(wool, [[(0, 0.34), (1, 0.34), (1, 0.40), (0, 0.40)]], (0.72, 0.72, 0.78))
    cuff = np.array([0.585, 0.588, 0.612, 0.632])
    sleeve(s.part, cuff, [0.004, 0.013, 0.012, 0.008], wool, (0, 0, 1, 0.38), cap=False)
    # Over the hand as far as the knuckles, and over the root of the thumb.
    t = np.array([-0.006, 0.0, 0.02, 0.045, 0.066, 0.080, 0.081])
    wide = np.array([0.026, 0.0265, 0.034, 0.0415, 0.0430, 0.0420, 0.036])
    high = np.array([0.0225, 0.0215, 0.0205, 0.0198, 0.0182, 0.0165, 0.010])
    a = np.linspace(-math.pi, math.pi, 17)
    f = lambda w: np.sign(w) * np.abs(w) ** 0.8
    g = np.stack([np.stack([a * 0 + WRIST[0] + ti, WRIST[1] + h * f(np.cos(a)), WRIST[2] + w * f(np.sin(a))], -1) for ti, w, h in zip(t, wide, high)])
    s.part.grid(g, wool, "leftHand", (0, 0.42, 1, 1), away=np.stack([WRIST[0] + t, t * 0 + WRIST[1], t * 0 + WRIST[2]], 1))
    x0, y0, z0 = WRIST
    thumb = spline([[x0 + 0.010, y0 - 0.004, z0 + 0.018], [x0 + 0.040, y0 - 0.012, z0 + 0.044], [x0 + 0.060, y0 - 0.021, z0 + 0.0495]], 6)
    s.part.tube(thumb, [0.015, 0.018, 0.0175, 0.0165, 0.0155, 0.0150], wool, "leftHand", (0, 0.42, 1, 1), sides=8, up=(0, 1, 0))
    s.part.mirror(m)


def WAY(s):
    """How the shawl behind her arms gives way, and what lies on it with it: softly, or the strap would break where it begins."""
    return lambda hold: s.gives_way(hold, 80, wide=(0.0, 0.17), high=(1.42, 1.13), round_=(80, 125))


def wrapped(s):
    """The shawl: what lies over the shoulders, and its two broad ends, crossed over the breast and knotted behind."""
    q = shawl()
    p = s.patch(1200, 340, SHAWL)
    knit(p, 130, 36)
    relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[2:11] * [60, 1]] for way, _, _ in FALLS], 9, 0.0, 0.66)
    border(p, 0.80, 0.115)
    relief.darned(p, (0.215, 0.50), (0.232, 0.64), WOOL, 6, 0.0050, 0.0020)
    share = s.cloth_over(80)

    def hold(p_):
        k = 0.75 * smooth(0.13, 0.22, np.abs(p_[:, 0])) * smooth(1.39, 1.24, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": 1 - k, share: k * left, share.replace("left", "right"): k * ~left}

    first = len(s.part.chunks)
    hold = WAY(s)(hold)
    s.part.sheet(q, 0.010, p, hold, away=middle_of(q), lining_patch=s.plain(SHAWL_DARK), closed=True)
    ease(s, first, 0.06)
    # A fringe all round its hem: knots of wool, no two as long.
    hem = q[-1]
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(hem, axis=0), axis=1))])
    n, rng, wool = int(run[-1] / 0.021), np.random.default_rng(4), s.plain(SHAWL)
    for k in range(n):
        x = (k + 0.5) / n * run[-1]
        at = np.array([np.interp(x, run, hem[:, j]) for j in range(3)])
        o = unit(at * [1, 0, 1])
        long, lean = rng.uniform(0.042, 0.062), np.cross([0, 1.0, 0], o) * rng.uniform(-0.010, 0.010)
        s.part.tube([at + [0, 0.004, 0], at - [0, 0.22 * long, 0] + o * 0.002, at - [0, 0.80 * long, 0] + lean * 0.7, at - [0, long, 0] + lean], [0.0040, 0.0060, 0.0062, 0.0030], wool, hold, sides=4, up=o)

    def scarf(m, lift, half):
        """From behind the neck over one shoulder, across the breast, under the other arm to the back."""
        way = [(180, 1.420, 0.050), (128, 1.430, 0.044), (78, 1.424, 0.050), (44, 1.380, 0.052), (14, 1.302, 0.050), (-22, 1.222, 0.046), (-60, 1.160, 0.048), (-100, 1.130, 0.064), (-135, 1.115, 0.084), (-176, 1.120, 0.100)]
        fine = spline(np.array(way) * [1 / 60, 8, 20], 48) / [1 / 60, 8, 20]
        # In front it lies on the shawl, not under it.
        at = [on_torso(m * a * D, y, off + lift + 0.026 * float(smooth(150, 70, abs(a)))) for a, y, off in fine]
        path, out = np.array([x[0] for x in at]), np.array([x[1][2] for x in at])
        out = unit(blur(out, 2.0, 0))
        s_ = np.linspace(0, 1, 48)
        w = half * np.interp(s_, [0, 0.15, 0.40, 0.55, 0.8, 1], [0.80, 0.90, 1.0, 0.92, 0.66, 0.46])
        c = s.patch(150, 800, SHAWL)
        knit(c, 16, 96)
        relief.creased(c, [[(u + 0.05 * math.sin(5 * v + k), v) for v in np.linspace(v0, v1, 7)] for k, (u, v0, v1) in enumerate(((0.30, 0.10, 0.58), (0.56, 0.22, 0.86), (0.78, 0.05, 0.44), (0.40, 0.62, 0.97)))], 8, 0.0, 0.64)
        c.rect(0.045, 0, 0.085, 1, MADDER)
        t = unit(np.gradient(path, axis=0))
        side = unit(np.cross(t, out))
        b = np.linspace(0, math.tau, 21)
        sec = lambda v, e: np.sign(v) * np.abs(v) ** e
        x, y = sec(np.cos(b), 0.7), sec(np.sin(b), 0.8)
        # Gathered lengthwise: three rolls that wander as it goes round her.
        roll = 0.26 + 0.24 * np.abs(np.sin((x[None] * 1.5 + 0.35 * np.sin(5 * s_)[:, None] + 0.2 * m) * math.pi)) ** 0.8
        g = path[:, None] + side[:, None] * (x[None] * w[:, None])[..., None] + out[:, None] * (y[None] * roll * w[:, None])[..., None]
        u = np.where(b <= math.pi, (1 - np.cos(b)) / 2, (1 + np.cos(b - math.pi)) / 2)
        s.part.grid(g, c, WAY(s)(trunk), away=path)
        chunk = s.part.chunks[-1]
        chunk[2] = (c, np.stack([np.tile(u, 48), chunk[2][1][:, 1]], 1))
        ease(s, len(s.part.chunks) - 1, 0.05)

    scarf(-1, 0.000, 0.046)
    scarf(1, 0.018, 0.050)
    # The knot, and two ends with fringes that swing.
    at, f = on_torso(math.pi, 1.120, 0.112)
    c = s.patch(160, 160, SHAWL)
    knit(c, 14, 14)
    relief.creased(c, [[(0.2, 0.2), (0.5, 0.45), (0.85, 0.55)], [(0.15, 0.6), (0.5, 0.68), (0.8, 0.85)]], 7, 1.2, 0.62)
    s.part.blob(at + f[2] * 0.012, (0.042, 0.040, 0.030), c, trunk, axes=f, square=(0.8, 0.8), n=8)
    for m, long, lean in ((-1, 0.30, 0.055), (1, 0.37, 0.070)):
        e = s.patch(170, 620, SHAWL)
        knit(e, 18, 70)
        relief.creased(e, [[(0.35, 0.02), (0.30, 0.3), (0.36, 0.7)], [(0.66, 0.05), (0.70, 0.35), (0.62, 0.66)]], 8, 1.2, 0.64)
        border(e, 0.70, 0.085)
        e.rect(0, 0.80, 1, 1, SHAWL_DARK)
        for k in range(7):
            u = (k + 0.5) / 7
            e.poly([(u - 0.055, 0.80), (u + 0.055, 0.80), (u + 0.045, 1), (u - 0.045, 1)], SHAWL)
        t = np.linspace(0, 1, 13)
        line = np.stack([at[0] + m * (0.012 + lean * t), at[1] - 0.012 - long * t, at[2] - 0.014 - 0.100 * t], 1)
        w = np.interp(t, [0, 0.12, 0.8, 1], [0.018, 0.034, 0.046, 0.056])
        g = np.stack([line + np.array([1, 0, 0]) * (w * u)[:, None] + np.array([0, 0, -1]) * (0.012 * np.cos(u * 2.2 * math.pi) * smooth(1.0, 0.1, t) + 0.008 * (1 - u * u))[..., None] for u in np.linspace(-1, 1, 9)], 1)
        # The fringe ends unevenly.
        g[-1, :, 1] += np.array([0, 0.012, 0.018, 0.004, 0.022, 0.010, 0.0, 0.016, 0.006])
        name = f"end{0 if m < 0 else 1}"
        near = s.chains(name, [[line[k] for k in (0, 4, 8, 12)]], lambda q_, line=line: (q_[:, 0] * 0, np.clip((line[0, 1] - q_[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), ["hips"], stiff=2.6, gravity=0.6, drag=0.45, radius=0.03)
        s.part.sheet(g, 0.008, e, near, away=(0, 0.9, 0), lining_patch=s.plain(SHAWL_DARK))


def pressed(s, wool, strap, deep=0.011, near=0.026):
    """The strap of her shield presses into the wool under it, which swells on either side."""
    line = np.concatenate([c[0] for c in s.part.chunks[strap:]])[::3]
    lift = lambda g: 0.006 * np.exp(-(((g - 2.1 * near) / near) ** 2)) - deep * np.exp(-((g / near) ** 2))
    for c in s.part.chunks[wool]:
        i = np.array([((line - v) ** 2).sum(1).argmin() for v in c[0]])
        way = c[0] - line[i]
        gap = np.linalg.norm(way, axis=1)
        out = unit(c[0] * [1, 0, 1] + [0, 0, 0.012])
        steep = (lift(gap + 1e-3) - lift(np.maximum(gap - 1e-3, 0))) / 2e-3
        c[1] = unit(c[1] - way / np.maximum(gap, 0.006)[:, None] * (steep * np.sign((c[1] * out).sum(1)))[:, None])
        c[0] = c[0] + out * lift(gap)[:, None]


def keepsakes(s, q):
    """A belt, and what hangs from it: a prayer book, a bell, a shell, a stone with a hole."""
    b = s.patch(700, 80, BELT)
    relief.tooled(b, "#a87b4f", 0.14, 70)
    s.belt(1.045, 0.050, 0.010, 0.038, b, tilt=0.010)
    brass = s.plain(GOLD, "metal")
    at, f = on_torso(6 * D, 1.046, 0.050)
    s.buckle(at, f, 0.021, 0.022, brass, trunk, 0.0038)
    cord = s.plain(LEATHER_DARK)
    rows, cols = q.shape[:2]

    soft = blur(q, 1.5, 1)
    n = unit(np.cross(np.gradient(soft, axis=0), np.gradient(soft, axis=1)))
    n = n * np.sign((n * (soft - middle_of(q).reshape(-1, 1, 3)) * [1, 0, 1]).sum(-1, keepdims=True))

    def hang(a, long, off):
        """A cord from the belt that lies on the skirt, and what it carries `off` the cloth."""
        c = int(round((a + 180) / 360 * (cols - 1)))
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, c], axis=0), axis=1))])
        on = lambda x, away: np.array([np.interp(x, length, (q[:, c] + n[:, c] * away)[:, k]) for k in range(3)])
        end = on(long, off)
        s.part.tube([on(0.012, 0.006), on(long * 0.5, 0.006), on(long * 0.8, 0.5 * (0.006 + off)), end], 0.0030, cord, s.low, sides=5)
        up = unit(on(long, off) - on(long + 0.08, off))
        side = unit(np.cross(up, n[int(np.searchsorted(length, long)), c]))
        return end, np.stack([side, up, np.cross(side, up)])

    for a, long in ((37, 0.130),):
        at, f = hang(a, long, 0.024)
        prof = [(0.004, 0.006), (0.011, 0.001), (0.014, -0.012), (0.017, -0.024), (0.024, -0.034), (0.0235, -0.037), (0.012, -0.037)]
        c = np.linspace(0, math.tau, 13)
        g = np.stack([at + f[1] * y + (np.cos(c)[:, None] * f[0] + np.sin(c)[:, None] * f[2]) * r for r, y in prof])
        s.part.grid(g, brass, s.low, away=at - f[1] * 0.015)
        s.part.blob(at - f[1] * 0.041, (0.006, 0.006, 0.006), s.plain(BELT), s.low, n=5)
    # The shell, ribbed like a fan.
    at, f = hang(52, 0.120, 0.012)
    p = s.patch(120, 100, "#e9c7b4")
    pen(p, [[(0.5, 0.0), ((u + 0.5) / 2, 0.5), (u, 1.0)] for u in np.linspace(0.05, 0.95, 7)], 5, (0.72, 0.52, 0.50))
    fan = np.linspace(-1.05, 1.05, 11)
    g = np.stack([at - f[1] * (r * np.cos(fan))[:, None] + f[0] * (r * np.sin(fan))[:, None] + f[2] * (0.010 * math.sin(k * 2.6) * np.ones(11))[:, None] for k, r in zip(np.linspace(0, 1, 5), (0.003, 0.014, 0.025, 0.034, 0.040))])
    s.part.sheet(g, 0.004, p, s.low, away=at - f[2] * 0.1)
    at, f = hang(-50, 0.150, 0.010)
    c = np.linspace(0, math.tau, 13)[:-1]
    s.part.tube([at - f[1] * 0.013 + f[0] * 0.013 * math.cos(b_) + f[1] * 0.014 * math.sin(b_) for b_ in c], 0.0062, s.plain("#7fa79a"), s.low, sides=6, up=f[2], loop=True)
    # The prayer book hangs by a strap at her right.
    at, f = hang(-70, 0.115, 0.024)
    box = lambda c_, size, stuff: s.part.blob(c_, size, stuff, s.low, axes=f, square=(0.12, 0.12), n=5)
    mid = at - f[1] * 0.036
    box(mid, (0.036, 0.046, 0.013), s.plain("#efe7da"))
    for z in (-0.015, 0.015):
        box(mid + f[2] * z, (0.040, 0.050, 0.0042), s.plain(MADDER))
    box(mid - f[0] * 0.038, (0.0042, 0.050, 0.017), s.plain(MADDER))
    box(mid + f[0] * 0.012, (0.006, 0.053, 0.020), cord)
    s.part.blob(mid + f[2] * 0.021 - f[0] * 0.012, (0.011, 0.011, 0.003), brass, s.low, axes=f, n=6)


def amulet(s):
    at, f = on_torso(0, 1.346, 0.040)
    a = np.linspace(-1, 1, 13)
    line = np.array([on_torso(40 * x * D, 1.348 + 0.066 * abs(x) ** 1.25, 0.024 + 0.012 * (1 - x * x))[0] for x in a])
    silver = s.plain(SILVER)
    s.part.tube(line, 0.0028, silver, "chest", sides=5)
    s.part.blob(at - f[1] * 0.006, (0.013, 0.015, 0.005), silver, "chest", axes=f, n=6)


def outfit():
    from pack import Entry

    s = Suit("outfit:maren")
    s.low = s.drops(1.01, 0.090, (0.505, 0.24), (0.625, -0.24), 0.243, 60, shins=(40, 94), soft=0.11, sides=(38, 108), belt=0.185)
    # Stockings to under the knee: nobody sees more of her legs.
    m = s.part.mark()
    trouser(s.part, np.linspace(0.50, 0.12, 8), 0.004, s.plain(STOCKING), cols=13)
    s.part.mirror(m)
    legwear.each(s, legwear.footwear, BOOT, 0.215, off=0.009, heel=0.024, cap="#4c3527", laces="#d8c4a0", cuff=("#a88f76", 0.034), rows=17)
    q = dress(s)
    apron(s, q)
    sleeves(s)
    keepsakes(s, q)
    amulet(s)
    cloth_from = len(s.part.chunks)
    wrapped(s)
    wool = slice(cloth_from, len(s.part.chunks))
    strap = len(s.part.chunks)
    guige(s, BELT, BOOT, s.plain("#8d99a3", "metal"), "#b9925c")
    pressed(s, wool, strap)
    s.rides(strap, WAY(s))
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.27))  # a shield hangs clear of the knot
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------


def over(h):
    """
    Places on the head by the way there from its middle: how far beside the middle line and how far round, both in degrees (0 is
    straight ahead, 90 the crown, 180 the back). Hair combed back runs along these lines.
    """
    aa, hh = np.meshgrid(np.radians(np.linspace(-180, 180, 241)), np.linspace(6, 41.6, 160))
    skin, _ = h.skin(np.degrees(aa), hh, 0)
    skin = skin.reshape(-1, 3)
    mid = np.array([0, CHIN + 0.125, HEAD_Z - 0.004])
    way = unit(skin - mid)
    far = np.linalg.norm(skin - mid, axis=1)

    def at(beside, round_, off):
        beside, round_, off = np.broadcast_arrays(*(np.asarray(v, float) for v in (beside, round_, off)))
        b, r = np.radians(beside), np.radians(round_)
        d = np.stack([np.sin(b), np.cos(b) * np.sin(r), np.cos(b) * np.cos(r)], -1)
        near = np.exp(((d.reshape(-1, 3) @ way.T) - 1) * 900)
        long = (near @ far / near.sum(1)).reshape(d.shape[:-1])
        return mid + d * (long + off * U)[..., None], d

    return at


def braid(h, at):
    """
    Three strands that cross, from behind one ear over the head to behind the other, thinner towards both ends: it lies on the
    hair like a crown and leaves the back of the head open.
    """
    n, turns = 96, 6.5
    s = np.linspace(-1, 1, n)
    base, out = at(94 * s, 70 + 30 * np.abs(s) ** 2.2, 3.2)
    along = unit(np.gradient(base, axis=0))
    out = unit(out - along * np.sum(out * along, 1)[:, None])
    across = np.cross(out, along)
    thick = np.interp(np.abs(s), [0, 0.55, 0.90, 1], [1, 0.95, 0.58, 0.24])
    for k in range(3):
        # Slower in the middle than at the ends, where the strands are thinner.
        f = turns * TAU * (s / 2 + 0.035 * np.sin(math.pi * s)) + k * TAU / 3
        path = base + (across * (0.0150 * np.sin(f))[:, None] + out * (0.0078 * np.sin(2 * f))[:, None]) * thick[:, None]
        strand = h.picture(120, 470, [[(2, 0), (1.70, 0), (1.62, 0.5), (1.70, 1), (2, 1)]])
        h.part.tube(path, 0.0128 * thick, strand, "head", (0.02, 0, 0.78, 1), sides=9, up=out, flat=0.72)
        h.part.chunks[-1][5] = 1.0


def bun(h, at):
    """Low on the back of the head: a rope of two strands, coiled, its end tucked in and two that came loose."""
    foot, up = (v[0] for v in at([0], [146], 2.0))
    side = np.array([1.0, 0, 0])
    back = np.cross(side, up)
    h.part.blob(foot + up * 0.012, (0.043, 0.026, 0.043), h.picture(60, 60, base=172), "head", axes=np.stack([side, up, back]), n=10)
    n = 84
    t = np.linspace(0, 1, n)
    b = 0.6 + 2.15 * TAU * t
    r, high = np.interp(t, [0, 0.45, 0.8, 1], [0.0400, 0.0370, 0.0170, 0.0040]), np.interp(t, [0, 0.45, 0.8, 1], [0.008, 0.017, 0.033, 0.034])
    way = side * np.cos(b)[:, None] + back * np.sin(b)[:, None]
    core = foot + way * r[:, None] + up * high[:, None]
    out = unit(way * 0.6 + up * 0.8)
    along = unit(np.gradient(core, axis=0))
    out = unit(out - along * np.sum(out * along, 1)[:, None])
    across = np.cross(out, along)
    fat = np.interp(t, [0, 0.08, 0.7, 1], [0.6, 1, 0.9, 0.55])
    for k in range(2):
        f = 6.5 * TAU * t + k * math.pi
        path = core + (across * np.cos(f)[:, None] + out * np.sin(f)[:, None]) * (0.0082 * fat)[:, None]
        strand = h.picture(120, 470, [[(2, 0), (1.66, 0), (1.60, 0.5), (1.66, 1), (2, 1)]])
        h.part.tube(path, 0.0118 * fat, strand, "head", (0.02, 0, 0.78, 1), sides=8, up=out, flat=0.85)
    for turn, long, wide in ((0.5, 0.050, 0.0085), (2.5, 0.040, 0.0065), (-1.9, 0.046, 0.0055)):
        d = side * math.cos(turn) + back * math.sin(turn)
        w = np.array([foot + d * 0.030 + up * 0.016, foot + d * 0.048 + up * 0.024, foot + d * (0.050 + 0.5 * long) + up * 0.022 - [0, 0.004, 0], foot + d * (0.046 + long) + up * 0.006 - [0, 0.016, 0]])
        h.skins = [h.painted(1.4, 1)]
        h.blade(w, wide, raw=True, up=spline(np.repeat([up], 4, 0) + d * 0.3, 12), n=12, root=0.8, belly=0.35, tip=0.04, thick=0.40, cup=0.2, straight=(0, 1), sides=6)


def hair():
    """A parting over her left eye, long smooth hair drawn back into a low twisted bun, a braid laid over it like a crown, a fringe that swings out to both sides, a soft lock before each ear."""
    h = Locks("hair:maren", planes.homely(), 11, base=198)
    at = over(h)
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 11))
    edge = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33, 31, 27, 23, 16, 8, 5.0, 4.0])
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + edge * k, 1.2 - 0.8 * (k > 0.99))[0], h.picture(60, 60, base=162), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    # Drawn back, one shade darker than the braid. From the parting to both sides and on to the bun: broad, long, smooth.
    h.base = 172
    part = 9.0
    for m, ways in ((1, ((3.2, 1.0, 7), (19, 9, 8), (35, 17, 8.5), (51, 25, 8.5), (67, 32, 8.5))), (-1, ((3.2, 1.0, 7.5), (21, 8, 8.5), (38, 16, 8.5), (55, 24, 8.5), (72, 31, 8.5)))):
        for i, (beside, last, wide) in enumerate(ways):
            a = part + m * beside
            line = np.array([(part + m * (1.5 + 0.75 * beside), 52, 1.0), (a, 70, 1.9), (a + m * 2, 92, 2.4), (a * 0.80 + m * 2, 116, 2.5), (m * last * 0.9, 136, 2.2), (m * last * 0.45, 146, 1.8)])
            fine = spline(line * [1, 1, 10], 22) / [1, 1, 10]
            c, out = at(*fine.T)
            h.skins = [h.painted(wide / 2, 2, (0.40, 0.035) if i in (1, 2) else None, 0.35)]
            h.blade(c, wide * 0.0030, raw=True, up=out, n=22, root=0.62, belly=0.40, tip=0.55, thick=0.30, cup=0.10, straight=(0, 1), sides=8)
    # From the temples over the ears, and up from the nape.
    for i, (path, wide) in enumerate((
        ([(172, 31, 1.4), (150, 30.0, 1.9), (124, 29.0, 2.1), (98, 28.6, 2.0), (76, 30.0, 1.6), (58, 33.0, 0.8)], 3.2),
        ([(172, 29, 1.4), (150, 26.4, 1.9), (126, 24.0, 2.2), (104, 22.6, 2.2), (86, 22.8, 1.4), (74, 24.6, 0.5)], 3.0),
        ([(174, 28, 1.4), (156, 23.6, 1.9), (136, 19.0, 2.2), (117, 15.4, 2.0), (102, 13.6, 0.6)], 3.0),
        ([(176, 27, 1.4), (163, 20.6, 1.9), (147, 13.4, 2.1), (131, 8.4, 1.4), (121, 6.2, 0.3)], 3.0),
        ([(178, 27, 1.4), (172, 18.6, 1.9), (162, 10.6, 1.9), (150, 5.6, 0.9), (145, 3.8, 0.2)], 2.8),
        ([(180, 27, 1.4), (178, 17.6, 1.8), (175, 9.0, 1.7), (171, 4.2, 0.7), (170, 3.0, 0.2)], 2.3),
    )):
        for m in (-1, 1):
            h.lock(path, wide, h.painted(wide, 2, (0.48, 0.04) if i in (1, 3) else None, 0.4), m, belly=0.45, root=0.6, tip=2.4, whorl=False)
    h.base = 200
    braid(h, at)
    h.base = 194
    bun(h, at)
    h.base = 198
    # Combed to the side between the fringe and the braid.
    for path, wide in (([(5.6, 40.8, 0.8), (-2.0, 39.6, 1.9), (-9.0, 36.4, 2.4), (-13.0, 31.6, 2.3), (-14.4, 26.4, 1.8)], 2.7), ([(5.4, 40.0, 0.8), (-3.4, 37.2, 1.9), (-9.6, 33.4, 2.4), (-13.0, 28.6, 2.2)], 2.4), ([(6.8, 40.6, 0.8), (11.0, 38.0, 2.0), (14.0, 33.6, 2.4), (15.0, 28.4, 1.9)], 2.2)):
        h.lock(path, wide, h.painted(wide, 1), front=True, whorl=False, bulge=0.8, belly=0.5)
    # The fringe: from a parting over her left eye it lies along the forehead, clumps of every width, each with its own point.
    # It stays above the eyes, or they would be hidden from the camera of a fight.
    for path, wide, lines, light, how in [
        ([(4.6, 36.0, 1.4), (0.4, 34.8, 2.9), (-6.8, 32.2, 3.7), (-12.6, 28.0, 3.9), (-16.4, 22.2, 3.9), (-17.5, 16.6, 3.5)], 2.8, 2, (0.40, 0.05), {}),
        ([(5.0, 36.0, 1.5), (2.0, 34.4, 3.0), (-4.2, 31.8, 3.8), (-9.8, 28.0, 3.8), (-14.0, 23.4, 3.2)], 2.5, 2, (0.44, 0.05), {}),
        ([(5.4, 36.0, 1.5), (3.4, 34.0, 3.0), (-1.0, 31.4, 3.8), (-5.8, 28.4, 3.6), (-9.4, 25.8, 2.9)], 1.9, 1, None, {}),
        ([(5.8, 36.0, 1.5), (4.8, 33.8, 2.8), (2.2, 31.2, 3.4), (-1.2, 28.6, 3.2), (-4.4, 27.0, 2.6)], 1.3, 1, None, {}),
        ([(6.0, 36.0, 1.4), (6.2, 33.4, 2.6), (5.0, 30.4, 3.1), (2.8, 28.2, 2.6)], 0.7, 0, None, {}),
        ([(8.0, 36.0, 1.4), (10.6, 34.4, 2.9), (13.8, 31.2, 3.7), (16.2, 25.8, 3.7), (17.4, 20.0, 3.4), (17.2, 14.8, 2.8)], 2.8, 2, (0.42, 0.05), {}),
        ([(7.4, 36.0, 1.5), (9.0, 34.0, 3.0), (11.6, 30.8, 3.7), (14.0, 26.6, 3.6), (15.4, 22.6, 3.0)], 2.0, 1, None, {}),
        ([(6.8, 36.0, 1.5), (7.4, 33.6, 2.8), (9.2, 30.8, 3.4), (11.6, 28.2, 2.8)], 1.2, 1, None, {}),
    ]:
        # It comes from the parting, under the braid.
        (x0, _, _), rest = path[0], [(x, y - 1.9 * min(1, i / 2), off) for i, (x, y, off) in enumerate(path[1:], 1)]
        side = np.sign(rest[-1][0] - 6.1)
        path = [(6.1 + 0.4 * (x0 - 6.1), 40.6, 1.0), (6.1 + 0.8 * (x0 - 6.1) + 0.5 * side, 37.9, 2.5), *rest]
        h.lock(path, wide, h.painted(wide, lines, light), front=True, whorl=False, bulge=0.8, belly=0.55, **how)
    # Before each ear one soft lock that swings out and in again under the jaw, a shorter one on its front edge, a thin one behind.
    # On her left all end higher.
    for m in (-1, 1):
        d = 0.0 if m < 0 else 2.4
        h.lock([(64, 36, 1.4), (69, 32, 3.8), (75, 26, 4.6), (80, 18, 4.6), (80, 10, 5.4), (70, 3.6 + d, 5.2), (58, -0.6 + d, 3.6)], 2.0, h.painted(2.0, 2, (0.34, 0.045), 0.6), m, belly=0.40, rows=20, whorl=False)
        h.lock([(59, 35, 1.6), (63, 31, 4.2), (68, 25, 5.2), (72, 18.6, 5.2), (69, 13.0 + d, 4.6), (61, 9.6 + d, 3.6)], 1.2, h.painted(1.2, 1), m, belly=0.42, cols=5, whorl=False)
        h.lock([(82, 33, 1.6), (87, 27, 3.6), (93, 19, 4.6), (99, 11, 5.4), (97, 5.0 + d, 7.4), (88, 1.4 + d, 8.6)], 1.0, h.painted(1.0, 1), m, belly=0.42, cols=5, whorl=False)
        h.lock([(160, 9, 0.8), (158, 4.5, 2.4), (148, -0.5, 5.4)], 1.0, h.painted(1.0, 1), m, belly=0.4, cols=5, rows=8, whorl=False)
        # At the temple, between the fringe and that one: it covers the edge of the forehead from the side and ends beside the eye.
        h.lock([(42, 38, 1.6), (50, 33.5, 3.8), (59, 28, 4.5), (66, 22, 4.4), (70, 16.4 + d, 3.6), (67, 12.8 + d, 2.6)], 1.9, h.painted(1.9, 1), m, belly=0.45, cols=5, whorl=False)
        # A loose hair at the temple.
        h.lock([(52, 34, 2.4), (56, 30, 5.0), (63, 24.6, 5.8), (65, 19.0 + d, 5.2)], 0.42, h.painted(1.0, 0), m, belly=0.5, cols=5, rows=10, whorl=False)
    return h
