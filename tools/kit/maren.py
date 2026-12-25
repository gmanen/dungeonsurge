"""Maren, chaplain: mends people, collects keepsakes, always has cold hands.

A thick knitted shawl crossed over the chest and knotted behind, a cream skirt like a bell with suns on its hem, an
apron, a belt of keepsakes, grey mittens; a braid round her head and a high bun. `drape_on` is what her clothes fall
on in Blender (drape.py), `GARMENTS` what falls, `outfit` and `hair` the finished parts.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, FINGERS, HEAD_Z, PALM, SHOULDER, WRIST, arm, arm_radius, arm_z, hand, on_torso, ring, shell, sleeve, trouser, trunk
from boneclothes import closed, middle_of
from drawn import blur, folds, hung, pen, tone, under, wedge
from hair import Hair, scalp
from heads import head
from mesh import curve, smooth, spline, unit
from outfits import D, GOLD, LEATHER_DARK, Suit, boots, ease, guige, legs, stitches, weave

CREAM, MADDER, SUN, SHAWL, SHAWL_DARK = "#c4b398", "#772e2c", "#c8944a", "#9c6a34", "#744d26"
APRON, BELT, WOOL, STOCKING, BOOT, SILVER = "#7b5238", "#5a3a2a", "#8d9098", "#6d6660", "#5d4030", "#c6ced8"
WARM, INK = (0.84, 0.74, 0.70), (0.50, 0.38, 0.36)  # shade and pen lines on her warm cloth
LINEN_SHADE, LINEN_INK = (0.80, 0.74, 0.76), (0.58, 0.47, 0.46)
WAIST = 1.055
PLEATS = [(0.045, 0.012), (0.205, 0.012), (0.375, 0.012), (0.735, 0.011), (0.945, 0.013)]
DEEP = [(0.118, 0.026, 0.060), (0.318, 0.022, 0.050), (0.648, 0.030, 0.066), (0.838, 0.020, 0.044)]  # where round her, how wide, how deep
LEG, DOWN = 0.955, 0.04275


# --- her build: short and sturdy, a round face ------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.46, y)[..., None]
    return np.array([1.035, 1, 1.08]) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "old")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y - DOWN)
    return p


def unbuild(p):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1]
    p[..., 1] = np.where(y < 0.95 * LEG, y / LEG, y + DOWN)
    return p / _wide(p[..., 1])


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.38)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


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


def shawl():
    """Round both shoulders to the elbows, a point behind."""
    a, t = np.meshgrid(np.linspace(-180, 180, 61) * D, np.linspace(0, 1, 13))
    out = curve([0, 0.06, 0.15, 0.3, 0.5, 1], [[0.082, 0.085], [0.125, 0.105], [0.200, 0.132], [0.255, 0.155], [0.290, 0.178], [0.345, 0.235]])(t)
    long = 0.300 - 0.03 * np.exp(-(((np.abs(a) - math.pi) / 0.5) ** 2)) - 0.150 * np.exp(-((a / 0.62) ** 4))
    return np.stack([out[..., 0] * np.sin(a), 1.425 - long * t, out[..., 1] * np.cos(a) - 0.012], -1)


GARMENTS = {
    "skirt": dict(start=skirt, net=(13, 49), low=0.22, top=1.10, full=1.03, gather=[9, 0.016], bend=6, waves=3, mass=0.5, frames=70, pins=[1, 0.4], wind=[1, 0, -0.4, 500], seed=5),
    "shawl": dict(start=shawl, net=(9, 41), low=0.98, top=1.44, full=1.06, bend=22, waves=1, mass=0.5, frames=60, pins=[1, 0.8], arms=True, gap=0.016, seed=2),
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


def fading(p, paint, share):
    """Paints with `paint`, as strongly as `share(u, v)` says."""
    from PIL import Image

    before = np.asarray(p.rgb, np.float32)
    paint(p)
    k = share(*p.grid())[..., None]
    p.rgb = Image.fromarray(np.clip(before * (1 - k) + np.asarray(p.rgb, np.float32) * k, 0, 255).astype(np.uint8))
    p._draw()


def knit(p, n, down, first=0.0, tint=(0.80, 0.68, 0.58)):
    """Broad cables: `n` columns of plaited stitches side by side, `down` of them one below the other; v runs along them."""
    shapes, lines = [], []
    for k in range(n):
        u0, u1 = k / n, (k + 1) / n
        m = (u0 + u1) / 2
        for j in range(-1, down + 1):
            a, b = (j + first) / down, (j + 1 + first) / down
            lines.append([(u0 + 0.004, a), (u0 + (m - u0) * 0.6, a + (b - a) * 0.45), (m, b)])
            lines.append([(u1 - 0.004, a), (u1 - (u1 - m) * 0.6, a + (b - a) * 0.45), (m, b)])
            shapes.append([(u1, a), (m, b), (m, b + (b - a) * 0.30), (u1, a + (b - a) * 0.30)])
        lines.append([(u0, 0), (u0, 0.5), (u0, 1)])
    tone(p, shapes, tint)
    pen(p, lines, 6, (0.68, 0.50, 0.40))
    return p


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
    q = q - unit((q - middle_of(q).reshape(-1, 1, 3)) * [1, 0, 1]) * (0.024 * dip)[..., None]
    out = unit((q - middle_of(q).reshape(-1, 1, 3)) * [1, 0, 1])
    for c, w, d in DEEP:
        x = (u - c - 0.012 * np.sin(3 * t + 20 * c)) / w
        q = q - out * (d * (np.exp(-(x**2)) - 0.42 * np.exp(-(((np.abs(x) - 1.7) / 0.8) ** 2))) * smooth(0.02, 0.9, t))[..., None]
    # The hem hangs lower on her left.
    q[..., 1] -= t**2 * (0.050 * np.exp(-(((u - 0.72) / 0.13) ** 2)) - 0.022 * np.exp(-(((u - 0.27) / 0.12) ** 2)))
    # Room behind for a heel that comes up.
    q[..., 2] -= 0.050 * smooth(0.62, 0.30, q[..., 1]) * smooth(-0.02, -0.25, q[..., 2])
    p = s.patch(1500, 700, CREAM)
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
    ease(s, first, 0.45)
    return q, p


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
    tone(p, [wedge(0.34, 0.95, 0.28, 0.50, 0.10), wedge(0.66, 0.96, 0.72, 0.55, 0.12), wedge(0.50, 0.98, 0.50, 0.70, 0.07)], LINEN_SHADE)
    relief.creased(p, [[(0.33, 0.96), (0.31, 0.78), (0.27, 0.60)], [(0.68, 0.96), (0.70, 0.8), (0.74, 0.62)], [(0.51, 0.98), (0.515, 0.86), (0.50, 0.74)], [(0.25, 0.44), (0.45, 0.49), (0.66, 0.45)]], 8, 1.1, 0.66)
    off = np.interp(x, [0.153, 0.30, 0.42, 0.52, 0.575, 0.602], [0.020, 0.020, 0.024, 0.036, 0.028, 0.008])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0035 * np.cos(9 * a + 1) * smooth(0.46, 0.58, xx), drop=0.012 * smooth(0.40, 0.54, x) * smooth(0.605, 0.57, x))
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


def wrapped(s):
    """The shawl: what lies over the shoulders, and its two broad ends, crossed over the chest and knotted behind."""
    q = rounded(unbuild(closed(hung("maren-shawl", (15, 97)))), 1.4)
    n = unit((q - np.stack([q[..., 0] * 0, q[..., 1] * 0 + q[:, :, 1].mean(1)[:, None] - 0.05, q[..., 2] * 0], -1)))
    # Each cable is a ridge, over the lower edge only: all over, the knitting reads as bark.
    plain = q * 1.0
    cables = 16
    ridge = np.abs(np.sin(np.linspace(0, 1, 97) * math.pi * cables))[None, :, None] ** 0.6 * smooth(0.45, 0.70, np.linspace(0, 1, 15))[:, None, None]
    q = q + n * (0.012 * ridge)
    p = s.patch(1500, 340, SHAWL)
    folds(p, plain, (0.80, 0.70, 0.64), (0.58, 0.44, 0.38), wide=5, depth=0.003, ink_at=0.007, pen_width=7, least=5)
    fading(p, lambda p: knit(p, cables, 5), lambda u, v: smooth(0.50, 0.66, v))
    p.rect(0, 0.94, 1, 1, SHAWL_DARK)

    share = s.cloth_over(80)

    def hold(p_):
        k = 0.75 * smooth(0.13, 0.22, np.abs(p_[:, 0])) * smooth(1.39, 1.24, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": 1 - k, share: k * left, share.replace("left", "right"): k * ~left}

    first = len(s.part.chunks)
    s.part.sheet(q, 0.010, p, hold, away=middle_of(q), lining_patch=s.plain(SHAWL_DARK), closed=True)
    ease(s, first, 0.35)

    def scarf(m, lift, half):
        """From behind the neck over one shoulder, across the chest, under the other arm to the back."""
        way = [(180, 1.420, 0.050), (128, 1.428, 0.052), (78, 1.418, 0.062), (40, 1.372, 0.062), (12, 1.308, 0.056), (-22, 1.235, 0.050), (-60, 1.170, 0.052), (-100, 1.140, 0.070), (-135, 1.120, 0.090), (-176, 1.120, 0.104)]
        fine = spline(np.array(way) * [1 / 60, 8, 20], 40) / [1 / 60, 8, 20]
        # In front it lies on the shawl, not under it.
        at = [on_torso(m * a * D, y, off + lift + 0.034 * float(smooth(150, 70, abs(a)))) for a, y, off in fine]
        path, out = np.array([x[0] for x in at]), np.array([x[1][2] for x in at])
        out = unit(blur(out, 2.0, 0))
        s_ = np.linspace(0, 1, 40)
        w = half * np.interp(s_, [0, 0.15, 0.45, 0.8, 1], [0.86, 0.95, 1.0, 0.72, 0.52])
        c = s.patch(150, 1100, SHAWL)
        fading(c, lambda c: knit(c, 2, 15), lambda u, v: smooth(0.26, 0.40, v))
        tone(c, [[(0, 0), (0.13, 0), (0.13, 1), (0, 1)]], (0.80, 0.68, 0.58))
        t = unit(np.gradient(path, axis=0))
        side = unit(np.cross(t, out))
        b = np.linspace(0, math.tau, 17)
        sec = lambda v, e: np.sign(v) * np.abs(v) ** e
        x, y = sec(np.cos(b), 0.7), sec(np.sin(b), 0.8)
        y = y * (0.36 + 0.10 * np.abs(np.sin(x * math.pi)))  # two cables, side by side
        g = path[:, None] + side[:, None] * (x[None] * w[:, None])[..., None] + out[:, None] * (y[None] * w[:, None])[..., None]
        # Its outer face carries the picture, its back the same again.
        u = np.where(b <= math.pi, (1 - np.cos(b)) / 2, (1 + np.cos(b - math.pi)) / 2)
        s.part.grid(g, c, trunk, away=path)
        chunk = s.part.chunks[-1]
        chunk[2] = (c, np.stack([np.tile(u, 40), chunk[2][1][:, 1]], 1))
        ease(s, len(s.part.chunks) - 1, 0.2)

    scarf(-1, 0.000, 0.050)
    scarf(1, 0.020, 0.054)
    # The knot, and two ends with fringes that swing.
    at, f = on_torso(math.pi, 1.120, 0.112)
    c = s.patch(160, 160, SHAWL)
    knit(c, 1, 3)
    s.part.blob(at + f[2] * 0.012, (0.042, 0.040, 0.030), c, trunk, axes=f, square=(0.8, 0.8), n=8)
    for m, long, lean in ((-1, 0.30, 0.055), (1, 0.37, 0.070)):
        e = s.patch(170, 620, SHAWL)
        knit(e, 1, 7, tint=(0.82, 0.70, 0.60))
        e.rect(0, 0.80, 1, 1, SHAWL_DARK)
        for k in range(7):
            u = (k + 0.5) / 7
            e.poly([(u - 0.055, 0.80), (u + 0.055, 0.80), (u + 0.045, 1), (u - 0.045, 1)], SHAWL)
        t = np.linspace(0, 1, 13)
        line = np.stack([at[0] + m * (0.012 + lean * t), at[1] - 0.012 - long * t, at[2] - 0.014 - 0.100 * t], 1)
        w = np.interp(t, [0, 0.12, 0.8, 1], [0.018, 0.034, 0.046, 0.056])
        g = np.stack([line + np.array([1, 0, 0]) * (w * u)[:, None] + np.array([0, 0, -1]) * (0.010 * (1 - u * u))[..., None] for u in np.linspace(-1, 1, 7)], 1)
        # The fringe ends unevenly.
        g[-1, :, 1] += np.array([0, 0.018, 0.004, 0.022, 0.0, 0.016, 0.006])
        name = f"end{0 if m < 0 else 1}"
        near = s.chains(name, [[line[k] for k in (0, 4, 8, 12)]], lambda q_, line=line: (q_[:, 0] * 0, np.clip((line[0, 1] - q_[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), ["hips"], stiff=2.6, gravity=0.6, drag=0.45, radius=0.03)
        s.part.sheet(g, 0.008, e, near, away=(0, 0.9, 0), lining_patch=s.plain(SHAWL_DARK))


def keepsakes(s, q, cloth):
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

    def hang(a, long, off, shade):
        """A cord from the belt that lies on the skirt, and what it carries `off` the cloth, with a shadow (half as wide, as long as `shade`)."""
        c = int(round((a + 180) / 360 * (cols - 1)))
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, c], axis=0), axis=1))])
        on = lambda x, away: np.array([np.interp(x, length, (q[:, c] + n[:, c] * away)[:, k]) for k in range(3)])
        end = on(long, off)
        s.part.tube([on(0.012, 0.006), on(long * 0.5, 0.006), on(long * 0.8, 0.5 * (0.006 + off)), end], 0.0030, cord, s.low, sides=5)
        up = unit(on(long, off) - on(long + 0.08, off))
        side = unit(np.cross(up, n[int(np.searchsorted(length, long)), c]))
        w, down = shade
        round_ = np.linalg.norm(np.diff(q[int(np.searchsorted(length, long)) + 1], axis=0), axis=1).sum()
        u, v = c / (cols - 1), lambda x: float(np.interp(x, length, np.linspace(0, 1, rows)))
        tone(cloth, [[(u - w * 0.6 / round_, v(long)), (u + w * 1.7 / round_, v(long + 0.012)), (u + w * 1.7 / round_, v(long + down + 0.022)), (u - w * 0.4 / round_, v(long + down + 0.022))]], (0.70, 0.62, 0.62))
        return end, np.stack([side, up, np.cross(side, up)])

    for a, long in ((37, 0.130),):
        at, f = hang(a, long, 0.024, (0.020, 0.040))
        prof = [(0.004, 0.006), (0.011, 0.001), (0.014, -0.012), (0.017, -0.024), (0.024, -0.034), (0.0235, -0.037), (0.012, -0.037)]
        c = np.linspace(0, math.tau, 13)
        g = np.stack([at + f[1] * y + (np.cos(c)[:, None] * f[0] + np.sin(c)[:, None] * f[2]) * r for r, y in prof])
        s.part.grid(g, brass, s.low, away=at - f[1] * 0.015)
        s.part.blob(at - f[1] * 0.041, (0.006, 0.006, 0.006), s.plain(BELT), s.low, n=5)
    # The shell, ribbed like a fan.
    at, f = hang(52, 0.120, 0.012, (0.028, 0.036))
    p = s.patch(120, 100, "#e9c7b4")
    pen(p, [[(0.5, 0.0), ((u + 0.5) / 2, 0.5), (u, 1.0)] for u in np.linspace(0.05, 0.95, 7)], 5, (0.72, 0.52, 0.50))
    fan = np.linspace(-1.05, 1.05, 11)
    g = np.stack([at - f[1] * (r * np.cos(fan))[:, None] + f[0] * (r * np.sin(fan))[:, None] + f[2] * (0.010 * math.sin(k * 2.6) * np.ones(11))[:, None] for k, r in zip(np.linspace(0, 1, 5), (0.003, 0.014, 0.025, 0.034, 0.040))])
    s.part.sheet(g, 0.004, p, s.low, away=at - f[2] * 0.1)
    at, f = hang(-50, 0.150, 0.010, (0.018, 0.028))
    c = np.linspace(0, math.tau, 13)[:-1]
    s.part.tube([at - f[1] * 0.013 + f[0] * 0.013 * math.cos(b_) + f[1] * 0.014 * math.sin(b_) for b_ in c], 0.0062, s.plain("#7fa79a"), s.low, sides=6, up=f[2], loop=True)
    # The prayer book hangs by a strap at her right.
    at, f = hang(-70, 0.115, 0.024, (0.040, 0.085))
    box = lambda c_, size, stuff: s.part.blob(c_, size, stuff, s.low, axes=f, square=(0.12, 0.12), n=5)
    mid = at - f[1] * 0.036
    box(mid, (0.036, 0.046, 0.013), s.plain("#efe7da"))
    for z in (-0.015, 0.015):
        box(mid + f[2] * z, (0.040, 0.050, 0.0042), s.plain(MADDER))
    box(mid - f[0] * 0.038, (0.0042, 0.050, 0.017), s.plain(MADDER))
    box(mid + f[0] * 0.012, (0.006, 0.053, 0.020), cord)
    s.part.blob(mid + f[2] * 0.021 - f[0] * 0.012, (0.011, 0.011, 0.003), brass, s.low, axes=f, n=6)


def amulet(s):
    at, f = on_torso(0, 1.350, 0.062)
    a = np.linspace(-1, 1, 13)
    line = np.array([on_torso(38 * x * D, 1.352 + 0.062 * x * x, 0.030 + 0.030 * (1 - x * x))[0] for x in a])
    silver = s.plain(SILVER)
    s.part.tube(line, 0.0028, silver, "chest", sides=5)
    s.part.blob(at - f[1] * 0.006, (0.013, 0.015, 0.005), silver, "chest", axes=f, n=6)


def outfit():
    from pack import Entry

    s = Suit("outfit:maren")
    s.low = s.drops(1.01, 0.090, (0.505, 0.24), (0.505, -0.24), 0.243, 60, shins=(40, 80), soft=0.11)
    # Stockings to under the knee: nobody sees more of her legs.
    m = s.part.mark()
    trouser(s.part, np.linspace(0.50, 0.12, 8), 0.004, s.plain(STOCKING), cols=13)
    s.part.mirror(m)
    legwear.each(s, legwear.footwear, BOOT, 0.215, off=0.009, heel=0.024, cap="#4c3527", laces="#d8c4a0", cuff=("#a88f76", 0.034), rows=17)
    q, cloth = dress(s)
    apron(s, q)
    sleeves(s)
    keepsakes(s, q, cloth)
    wrapped(s)
    guige(s, BELT, BOOT, s.plain("#8d99a3", "metal"), "#b9925c")
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.27))  # a shield hangs clear of the knot
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------


def hair():
    """Drawn up from all round into a high bun, a braid like a crown before it, a parted fringe, loose locks at the ears."""
    h = Hair("hair:maren", 11, ring=0.176, cap=0.78).cap(0.005, line=hairline).drawn(188, 7, lift=22)
    # Up from the nape, the sides and the brow, to where the bun sits.
    tie = np.array([0, CHIN + 0.236, -0.060])
    for m in (-1, 1):
        for i, (a, w) in enumerate(((172, 0.027), (148, 0.032), (122, 0.034), (97, 0.033), (76, 0.031), (56, 0.027))):
            lo = float(hairline(a))
            lift = 0.0015 * (i % 2)
            q = [scalp(m * a, lo + 0.001, 0.003), scalp(m * (a + (180 - a) * 0.10), lo + (0.225 - lo) * 0.45, 0.0125 + lift), scalp(m * (a + (180 - a) * 0.30), lo + (0.225 - lo) * 0.85, 0.0150 + lift), tie + [m * 0.010, 0, 0.004]]
            h.blade(q, w, raw=True, root=0.35, belly=0.5, tip=0.45, thick=0.22, cup=0.28, skin=(3, 1, 3, 2, 0, 1)[i], fine=2.2, n=16, sides=8)
    whole, h.round = h.round, 0.25
    # The bun: a ball, and locks that wind round it from its foot to its crown.
    up = unit(np.array([0, 0.80, -0.60]))
    mid = tie + up * 0.036
    side = np.array([1.0, 0, 0])
    back = np.cross(side, up)
    axes = np.stack([side, up, back])
    h.part.blob(mid, (0.054, 0.046, 0.054), h.skins[3], "head", axes=axes, n=10)
    for k in range(6):
        t = np.linspace(0, 1, 9)
        b = k * math.tau / 6 + 2.6 * t
        high = np.interp(t, [0, 0.5, 1], [-0.88, 0.10, 0.985])
        r = np.sqrt(1 - high**2)
        c = mid + (side[None] * np.cos(b)[:, None] + back[None] * np.sin(b)[:, None]) * (r * 0.057)[:, None] + up[None] * (high * 0.050)[:, None]
        h.blade(c, 0.0235, raw=True, up=spline(c - mid, 20), n=20, root=0.45, belly=0.45, tip=0.25, thick=0.42, cup=0.25, skin=k % 3, straight=(0.1, 0.75), sides=8, fine=1.8)
    # The crown: three strands, plaited, on a ring that leans back over the head.
    n = 144
    a = np.linspace(0, math.tau, n + 1)[:-1]
    deg = np.degrees(np.where(a > math.pi, a - math.tau, a))
    high = 0.2135 - 0.050 * (1 - np.cos(a)) / 2
    base = np.array([scalp(d, y, 0.016) for d, y in zip(deg, high)])
    out = unit(base - np.array([0, CHIN + 0.115, HEAD_Z]))
    along = unit(np.roll(base, -1, 0) - np.roll(base, 1, 0))
    across = np.cross(out, along)
    turns = 9
    for k in range(3):
        f = a * turns + k * math.tau / 3
        path = base + across * (0.0165 * np.sin(f))[:, None] + out * (0.0085 * np.sin(2 * f) + 0.007)[:, None]
        h.part.tube(path, 0.0140 + 0.0022 * np.cos(2 * f), h.skins[(2, 0, 1)[k]], "head", (0, 0, 1, 1), sides=7, up=np.vstack([out, out[:1]]), loop=True, flat=0.9)
        chunk = h.part.chunks[-1]
        chunk[2] = (chunk[2][0], np.stack([0.30 + 0.62 * chunk[2][1][:, 0], (chunk[2][1][:, 1] * turns) % 1.0 * 0.6 + 0.1], 1))
        chunk[5] = 0.8
    h.round = whole
    # The fringe, parted a little on her left; it swings out over the brow to either side.
    for a_, end, wd, bend, off, skin in ((-54, 0.075, 0.024, -9, 0.017, 1), (-35, 0.112, 0.026, -11, 0.020, 0), (-13, 0.134, 0.022, -12, 0.022, 2), (24, 0.130, 0.023, 12, 0.022, 1), (43, 0.100, 0.027, 11, 0.019, 0)):
        h.blade([(8 + (a_ - 8) * 0.35, 0.214, 0.008), (8 + (a_ - 8) * 0.80, 0.203, 0.024), (a_, 0.170, 0.028), (a_ + bend * 0.8, end + 0.020, 0.5 * (0.028 + off)), (a_ + bend * 1.9, end, off)], wd, n=24, root=0.35, belly=0.48, thick=0.24, cup=0.32, skin=skin, fine=1.4)
    for a_, end, wd, bend, off in ((-24, 0.122, 0.009, 6, 0.027), (14, 0.140, 0.008, -6, 0.027), (34, 0.106, 0.009, 12, 0.025)):
        h.blade([(8 + (a_ - 8) * 0.4, 0.212, 0.009), (a_ * 0.85, 0.200, 0.027), (a_, 0.166, 0.031), (a_ + bend, end, off)], wd, n=14, root=0.25, belly=0.45, thick=0.4, skin=3, fine=1.3, sides=6)
    # Under the fringe the hair is combed up from its line, or the scalp would show there as a band.
    for i, a_ in enumerate((-48, -36, -24, -12, 0, 12, 24, 36, 48)):
        low, m = float(hairline(abs(a_))), 1 if a_ > 8 else -1
        h.blade([(a_, low - 0.004 - 0.003 * (i % 2), 0.002), (a_ + m * 3, low + 0.014, 0.010), (a_ + m * 7, low + 0.032, 0.012), (a_ + m * 12, low + 0.046, 0.004)], 0.0150, skin=(3, 1, 2)[i % 3], root=0.12, belly=0.45, tip=0.4, thick=0.3, cup=0.28, n=12, sides=6)
        h.made.pop()
    # A soft lock before each ear, and a few that got away.
    for m, end in ((-1, 0.012), (1, -0.004)):
        h.blade([(m * 52, 0.196, 0.008), (m * 68, 0.160, 0.023), (m * 74, 0.100, 0.025), (m * 73, 0.045, 0.024), (m * 80, end, 0.034)], 0.0155, n=26, root=0.25, belly=0.42, thick=0.32, cup=0.3, skin=1, fine=1.4, past="old")
        h.blade([(m * 60, 0.190, 0.008), (m * 78, 0.140, 0.022), (m * 84, 0.080, 0.030), (m * 92, 0.040, 0.046)], 0.0085, n=16, root=0.25, thick=0.35, skin=2, fine=1.4, sides=6)
        h.blade([(m * 160, 0.060, 0.004), (m * 158, 0.030, 0.012), (m * 150, -0.004, 0.030)], 0.010, n=10, root=0.3, thick=0.35, skin=3, sides=6)
    h.points(least=0.020, most=0.03, long=0.10).loose([
        ([(-50, 0.166, 0.020), (-68, 0.120, 0.032), (-76, 0.064, 0.034), (-70, 0.016, 0.040)], 0.8),
        ([(52, 0.166, 0.020), (70, 0.116, 0.032), (78, 0.058, 0.034), (72, 0.010, 0.042)], 0.8),
        ([(-20, 0.190, 0.034), (-28, 0.156, 0.038), (-42, 0.122, 0.032)], 0.8),
        ([(170, 0.050, 0.012), (166, 0.018, 0.024), (154, -0.008, 0.036)], 0.8),
    ], past="old")
    return h
