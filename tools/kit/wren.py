"""Wren, archer: small, quick and brown, and louder than you would think.

A round cape of big two-toned feathers that ends at the elbows, over a plain sand-coloured tunic with a dark sash; a thick
high tail of chestnut hair; long dark gloves. The quiver hangs from the belt at the right hip.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from corvin import feathers, narrowed
from drawn import pen, tone, under, wedge
from hair import Hair, above, scalp
from heads import head
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, boots, legs, sling, stitches, weave
from rhosyn import quiver

FAWN, FAWN_DARK = "#96785b", "#6f5743"
FEATHER = ("#6a4531", "#5c3b2b", "#4f3226")  # from the neck down, each row a step darker
TIP, UNDER, INSIDE = "#b28c62", "#4a3227", "#5a4234"
SASH, SASH_DARK, HIDE, HIDE_DARK = "#4b332b", "#35241f", "#6b4a35", "#3f2c24"
GLOVE, TROUSERS, BOOT, BOOT_DARK = "#3e322f", "#463731", "#6b5a4d", "#4b3f38"
WARM, WARM_INK = (0.76, 0.70, 0.70), (0.52, 0.42, 0.40)
DIM, INK = (0.72, 0.66, 0.70), (0.42, 0.34, 0.36)
WAIST = 1.030
LEG = 0.965
UP = 0.95 * (LEG - 1)


# --- her build: slim, a small round chin --------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    return np.array([0.955, 1, 0.96]) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "young")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.36)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- tunic --------------------------------------------------------------------------------------------------------------


def tunic(s):
    p = s.patch(900, 480, FAWN)
    weave(p, 7, 0.020)
    tone(p, [wedge(0.36, 0.98, 0.31, 0.40, 0.045), wedge(0.64, 0.98, 0.69, 0.44, 0.05), wedge(0.10, 0.9, 0.13, 0.4, 0.04), wedge(0.90, 0.9, 0.87, 0.4, 0.04)], WARM)
    relief.creased(p, [[(0.37, 0.98), (0.36, 0.78), (0.32, 0.52)], [(0.63, 0.98), (0.64, 0.80), (0.68, 0.56)]], 9, 1.1, 0.66)
    s.wrap(WAIST - 0.03, lambda a: 1.340 + 0.066 * smooth(64, 44, np.abs(a)), lambda a, t: 0.006 + 0.007 * smooth(0, 0.3, t) + 0.007 * smooth(0.55, 0.92, t), p, rows=18, cols=61)
    # Below the sash two panels, the back one over the front one, open at the sides for running.
    inside = s.plain(FAWN_DARK)
    panel(s, -101, 101, 0.355, 0.026, 11, (-0.52, 0.03, 0.55), inside)
    panel(s, 86, 274, 0.375, 0.034, 12, (-0.55, -0.02, 0.50), inside)


def panel(s, lo, hi, long, off, seed, folds, inside):
    a, t = np.linspace(lo, hi, 65), np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = long * tt * (1 - 0.10 * np.abs(k) ** 6)
    half = curve([0, 0.08, 0.16, 0.7], [0.144, 0.166, 0.170, 0.172])(d) + off + 0.120 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.094, 0.110, 0.116, 0.118])(d) + off + 0.130 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + off + 0.170 * d
    lift = 0
    for f in folds:
        lift = lift - 0.017 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.12) ** 2))
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    p = s.patch(760, 440, FAWN)
    weave(p, seed, 0.020)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [wedge(f + 0.012, 0.03, f + 0.030, 1.0, 0.075) for f in f01] + [under(0.10, 0.012, 4)], WARM)
    relief.creased(p, [[(f, 0.06), (f + 0.005, 0.5), (f + 0.018, 0.93)] for f in f01], 9, 1.1, 0.66)
    # One broad band of brown along the hem.
    if seed == 12:
        # Behind, where she sits down on anything: a patch of hide.
        relief.mended(p, [(0.60, 0.40), (0.705, 0.37), (0.715, 0.60), (0.61, 0.62)], HIDE, TIP, 0.85)
    else:
        relief.darned(p, (0.665, 0.52), (0.715, 0.74), TIP, 6, 0.013)
    relief.strapped(p, [(0.855, 0.935)], SASH, 1.0)
    stitches(p, [(0, 0.872), (0.5, 0.872), (1, 0.872)], TIP, 0.0035, 60)
    p.rect(0, 0, 0.018, 1, FAWN_DARK).rect(0.982, 0, 1, 1, FAWN_DARK)
    s.part.sheet(np.stack([x, WAIST + 0.006 - d, z], -1), 0.007, p, s.low, away=np.stack([t * 0, WAIST - d.mean(1), t * 0], 1), lining_patch=inside)


def sash(s):
    p = s.patch(800, 90, SASH)
    weave(p, 15, 0.03)
    relief.ribbed(p, 60, 0.5)
    relief.creased(p, [[(0.0, 0.30), (0.25, 0.38), (0.5, 0.28), (0.75, 0.36), (1, 0.30)], [(0.0, 0.62), (0.25, 0.68), (0.5, 0.60), (0.75, 0.70), (1, 0.62)]], 8, 1.1, 0.66)
    s.belt(WAIST + 0.006, 0.066, 0.009, 0.026, p)
    # Knotted at her left, in front; its two ends lie on the tunic.
    at, f = on_torso(38 * D, WAIST + 0.004, 0.040)
    knot = s.plain(SASH)
    s.part.blob(at, (0.021, 0.025, 0.014), knot, trunk, axes=f, square=(0.45, 0.45), n=8)
    q = s.patch(90, 260, SASH)
    weave(q, 16, 0.03)
    relief.creased(q, [[(0.35, 0.05), (0.42, 0.5), (0.36, 0.95)], [(0.68, 0.10), (0.62, 0.9)]], 7, 1.1, 0.66)
    q.rect(0, 0.93, 1, 1, SASH_DARK)
    for turn, long, wide in ((-4, 0.150, 0.017), (7, 0.115, 0.016)):
        t = np.linspace(0, 1, 7)
        rows = []
        for ti in t:
            y = WAIST - 0.012 - long * ti
            a = (38 + turn * ti) * D
            out = 0.044 + 0.115 * (WAIST - y) + 0.004 * (turn > 0)
            across = [on_torso(a + k * (wide * (0.55 + 0.45 * min(1, ti * 3))) / 0.17, y, out)[0] for k in (-1, -0.33, 0.33, 1)]
            rows.append(across)
        s.part.sheet(np.array(rows), 0.004, q, s.low, away=np.stack([t * 0, WAIST - long * t, t * 0], 1), lining_patch=knot)


# --- the cape of feathers -------------------------------------------------------------------------------------------------


def feather(s, colour, seed):
    """One feather's picture: two flat browns, the lighter one at its end, and a dark quill."""
    rng = np.random.default_rng(seed)
    p = s.patch(120, 360, colour)
    v = 0.64 + rng.uniform(-0.03, 0.03)
    p.poly([(0, v - 0.05), (0.5, v + 0.07), (1, v - 0.05), (1, 1), (0, 1)], TIP)
    tone(p, [[(0, 0), (0.48, 0), (0.52, 1), (0, 1)]], (0.82, 0.78, 0.80))
    pen(p, [[(0.5, 0.0), (0.505, 0.5), (0.51, 0.97)]], 6, INK)
    relief.plume(p, [(int(rng.choice([-1, 1])), rng.uniform(0.34, 0.44)), (int(rng.choice([-1, 1])), rng.uniform(0.52, 0.60))])
    return p


def cape(s):
    a = np.linspace(4, 356, 97)
    t = np.linspace(0, 1, 18)
    aa, tt = np.meshgrid(a, t)
    far = np.minimum(aa, 360 - aa)
    long = curve([0, 30, 60, 90, 125, 180], [0.205, 0.220, 0.245, 0.265, 0.285, 0.300])(far)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34],
        [[0.084, 0.078, 0.084], [0.118, 0.098, 0.104], [0.168, 0.126, 0.122], [0.212, 0.150, 0.138], [0.240, 0.166, 0.152], [0.257, 0.176, 0.164], [0.266, 0.182, 0.178], [0.272, 0.186, 0.190]],
    )(d)
    x, z = ring(aa * D, shape[..., 0], shape[..., 1], shape[..., 2], 2.25)
    q = np.stack([x, 1.418 - d, z - 0.012], -1)
    share = s.cloth_over(75)

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        over = smooth(0.11, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(165, 115, b) * smooth(12, 50, b)
        left = v[:, 0] > 0
        return {share: over * left, share.replace("left", "right"): over * ~left, "chest": 1 - over}

    p = s.patch(300, 200, UNDER)
    under_ = narrowed(q, 0.74, 0.085)
    s.part.sheet(under_, 0.006, p, near, away=np.stack([t * 0, under_[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(INSIDE))
    looks = [[feather(s, c, 10 * i + j) for j in range(3)] for i, c in enumerate(FEATHER)]
    dark = s.plain(UNDER)
    feathers(s, q, near, [
        (0.56, 0.155, 0.056, 19, 0.004, 0.026, looks[2]),
        (0.30, 0.150, 0.053, 18, 0.012, 0.028, looks[1]),
        (0.04, 0.145, 0.048, 16, 0.020, 0.026, looks[0]),
    ], dark)
    collar(s, dark)


def collar(s, dark):
    """Short downy feathers standing round the neck, turned out."""
    looks = [feather(s, c, 70 + i) for i, c in enumerate((FEATHER[0], "#8a6245"))]
    hold = lambda v: {"chest": 0 * v[:, 0] + 0.8, "neck": 0 * v[:, 0] + 0.2}
    rng = np.random.default_rng(5)
    for row, (n, rise, lean, size) in enumerate(((17, 0.030, 0.058, 1.30), (15, 0.046, 0.044, 1.22))):
        for i in range(n):
            b = (i + 0.5 * row) / n * 360 + rng.uniform(-3, 3)
            f = min(b % 360, 360 - b % 360)
            r = np.array([math.sin(b * D), 0, math.cos(b * D)])
            side = np.array([math.cos(b * D), 0, -math.sin(b * D)])
            foot = r * [0.081, 0, 0.074] + [0, 1.405 - 0.022 * math.exp(-((f / 40) ** 2)), -0.012]
            k = np.linspace(0, 1, 7)
            high = rise * rng.uniform(0.85, 1.15) * (1 - 0.35 * math.exp(-((f / 45) ** 2)))
            mid = foot + r * (lean * k**1.2)[:, None] + np.array([0, 1.0, 0]) * (high * np.sin(k * 2.2) / 0.81)[:, None] + side * rng.uniform(-0.007, 0.007) * k[:, None]
            w = np.interp(k, [0, 0.35, 0.65, 0.88, 1], [0.6, 1, 0.92, 0.5, 0.0]) * 0.0205 * size
            up = unit(np.cross(np.gradient(mid, axis=0), side))
            up = up * np.sign((up @ (r * 0.3 + [0, 1, 0])))[:, None]
            across = np.array([-1, 0, 1.0])
            g = mid[:, None] + side * (w[:, None] * across[None])[..., None] + up[:, None] * (0.004 * (1 - np.abs(across)))[None, :, None]
            s.part.sheet(g, 0.003, looks[(i + row) % 2], hold, away=mid - up * 0.1, lining_patch=dark)


# --- arms and legs ------------------------------------------------------------------------------------------------------------


def arms(s):
    m = s.part.mark()
    p = s.patch(480, 560, FAWN)
    weave(p, 24, 0.020)
    tone(p, [wedge(0.32, 0.30, 0.25, 0.70, 0.12), [(0.15, 0.55), (0.5, 0.61), (0.85, 0.54), (0.5, 0.68)], wedge(0.70, 0.50, 0.74, 0.85, 0.10)], WARM)
    relief.creased(p, [[(0.22, 0.56), (0.45, 0.61), (0.70, 0.57)], [(0.30, 0.48), (0.42, 0.53), (0.56, 0.53)], [(0.25, 0.70), (0.45, 0.75), (0.66, 0.71)]], 9, 1.1, 0.66)
    x = np.linspace(0.148, 0.606, 28)
    sleeve(s.part, x, np.interp(x, [0.148, 0.20, 0.25, 0.36, 0.46, 0.58, 0.606], [-0.010, -0.004, 0.013, 0.015, 0.015, 0.008, 0.006]), p, push=lambda a, xx: 0.0028 * np.sin(xx * 75 + 2 * np.cos(a)) * smooth(0.28, 0.34, xx))
    g = s.patch(300, 300, GLOVE)
    weave(g, 25, 0.03)
    hand(s.part, g)
    q = s.patch(320, 380, GLOVE)
    weave(q, 26, 0.03)
    relief.creased(q, [[(0.2, 0.55), (0.5, 0.60), (0.8, 0.54)], [(0.25, 0.72), (0.5, 0.76), (0.75, 0.71)]], 8, 1.1, 0.66)
    q.rect(0, 0, 1, 0.10, HIDE)
    stitches(q, [(0, 0.075), (0.5, 0.075), (1, 0.075)], TIP, 0.007, 22)
    # Two straps keep the glove on the arm.
    relief.strapped(q, [(0.30, 0.375), (0.62, 0.69)], HIDE_DARK)
    xs = np.array([0.424, 0.426, 0.45, 0.50, 0.55, 0.60, 0.628])
    sleeve(s.part, xs, [0.010, 0.026, 0.023, 0.018, 0.014, 0.010, 0.003], q, cap=False)
    s.part.mirror(m)


def lower(s):
    # Felt boots, soft enough to sag, tied under the knee.
    legwear.tucked(s, TROUSERS, 0.385, loose=0.4, bulge=0.6, thread="#7a6450")
    sag = legwear.heaped(0.190, 3, 0.040, 1.0)
    for right in (False, True):
        m = s.part.mark()
        legwear.footwear(s, right, BOOT, 0.385, off=0.010, sole="#2c2523", heel=0.006, garters=(0.360,), strap=HIDE_DARK, slouch=sag[right], cap=HIDE_DARK, thread="#cfbd9c", rows=24)
        legwear.only(s, m, right)


def outfit():
    from pack import Entry

    s = Suit("outfit:wren")
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.2))  # the bow on her back hangs clear of the cape
    s.low = s.drops(WAIST, 0.090, (0.76, 0.16), (0.76, -0.17), 0.64, 74)
    lower(s)
    tunic(s)
    sash(s)
    arms(s)
    quiver(s, hide=HIDE, strapping=HIDE_DARK, plumes="#cfbd9c", tip=FEATHER[0], band=FAWN)
    cape(s)
    sling(s, 0.68, HIDE, HIDE_DARK, s.plain("#8d8a86", "metal"), FAWN, foot=(0.150, 1.010), slit=False)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ------------------------------------------------------------------------------------------------------------------------


def hair():
    """Drawn up to a high tie; the tail is short, thick and never lies flat. A few strands have escaped at the brow."""
    h = Hair("hair:wren", 7, ring=0.185, cap=0.78).cap(0.005, line=hairline).drawn(184, 8, lift=26)
    tie = np.array([0.0, CHIN + 0.218, -0.092])
    how = dict(raw=True, root=0.6, belly=0.45, tip=0.45, thick=0.24, cup=0.28, fine=2.0, n=15, sides=8)
    # From all round up to the tie.
    for m in (-1, 1):
        for i, (a, w) in enumerate(((30, 0.024), (50, 0.026), (70, 0.026), (92, 0.026), (114, 0.026), (136, 0.026), (158, 0.026))):
            low = float(hairline(a))
            to = scalp(m * 180, 0.205, 0.0)
            h.blade([scalp(m * a, low + 0.002, 0.004), scalp(m * (a + (180 - a) * 0.24), low + (0.205 - low) * 0.42, 0.013), scalp(m * (a + (180 - a) * 0.60), low + (0.212 - low) * 0.80, 0.014), tie + [m * 0.008, -0.004, 0.010]], w, skin=(0, 2, 1, 3, 2, 3, 0)[i], **how)
    for i, x in enumerate(np.linspace(-0.050, 0.050, 5)):
        h.blade([above(x * 1.05, 0.066, 0.004), above(x * 1.05, 0.030, 0.013), above(x * 0.9, -0.020, 0.014), tie + [x * 0.12, 0.002, 0.012]], 0.021, skin=(1, 0, 2, 0, 1)[i], **how)
    # Narrower ones over the joins; what is drawn to the tie keeps its ends there.
    for i, (a, top) in enumerate(((40, 0.17), (-58, 0.18), (81, 0.165), (-104, 0.175), (126, 0.17), (-148, 0.18))):
        m, a = (1 if a > 0 else -1), abs(a)
        low = float(hairline(a))
        h.blade([scalp(m * a, low + 0.012, 0.012), scalp(m * (a + (180 - a) * 0.24), low + (0.205 - low) * 0.45, 0.021), scalp(m * (a + (180 - a) * 0.60), low + (0.212 - low) * 0.82, 0.021), tie + [m * 0.010, 0.000, 0.012]], 0.0100, skin=(3, 0, 1)[i % 3], **{**how, "sides": 6, "thick": 0.4})
    h.made.clear()
    # The tail: up, back and down, every lock ending elsewhere.
    spine = spline([tie, tie + [0, 0.036, -0.040], tie + [0.006, 0.020, -0.092], tie + [0.012, -0.050, -0.118], tie + [0.014, -0.130, -0.112]], 5)
    w = h.chain("tail", spine, stiff=2.2, gravity=0.45, drag=0.38, radius=0.03)
    whole, h.round = h.round, 0.25
    fine = spline(spine, 24)
    rng = np.random.default_rng(12)
    for k in range(13):
        b = k * TAU / 12
        ring_ = np.array([math.cos(b), 0.6 * math.sin(b), 0.8 * math.sin(b)]) if k < 12 else np.zeros(3)
        long = (1.0, 0.80, 0.92, 0.70)[k % 4]
        t = np.linspace(0, long, 16)
        way = np.stack([np.interp(t, np.linspace(0, 1, 24), fine[:, j]) for j in range(3)], 1)
        out = 0.007 + 0.045 * np.sin(np.clip(t * 1.5, 0, 1) * math.pi * 0.62)
        kick = np.array([rng.uniform(-0.034, 0.034), rng.uniform(-0.004, 0.030), rng.uniform(-0.040, 0.004)])
        way = way + ring_ * out[:, None] + kick * (np.linspace(0, 1, 16) ** 2.4)[:, None]
        h.blade(way, 0.026, raw=True, up=ring_ if k < 12 else [0, 1, 0], weights=w, root=0.35, belly=0.45, tip=0.0, thick=0.42, cup=0.22, skin=(0, 2, 1, 3)[k % 4], fine=1.5, n=18, sides=8, straight=(0.42, 1.0))
    h.round = whole
    cord = h.part.atlas.patch(60, 60).fill((1, 200))
    a = np.linspace(0, TAU, 13)[:-1]
    for k in (0, 1):
        c = tie + np.array([0, 0.004, -0.006]) + np.array([0, 0.009, -0.008]) * k
        h.part.tube(c + np.cos(a)[:, None] * np.array([1.0, 0, 0]) * 0.021 + np.sin(a)[:, None] * np.array([0, 0.72, 0.69]) * 0.021, 0.0058, cord, "head", loop=True, up=(0, 0.69, -0.72), sides=6)
    # The brow: parted at her left, two long strands at the temples and some short ones that will not stay up.
    how = dict(root=0.5, belly=0.42, thick=0.30, cup=0.28, fine=1.5, n=20, sides=8)
    for m, end in ((-1, 0.018), (1, 0.040)):
        h.blade([(m * 30, 0.206, 0.006), (m * 52, 0.176, 0.021), (m * 61, 0.118, 0.018), (m * 60, 0.062, 0.015), (m * 54, end, 0.022)], 0.0150, skin=1 if m > 0 else 0, **how)
        h.blade([(m * 42, 0.200, 0.006), (m * 63, 0.160, 0.016), (m * 71, 0.104, 0.014), (m * 73, end + 0.040, 0.020)], 0.0095, skin=2, **how)
    for a0, a1, end, off, wd, skin in ((14, -34, 0.112, 0.028, 0.0200, 0), (10, -18, 0.134, 0.031, 0.0165, 2), (14, 2, 0.150, 0.030, 0.0110, 1), (20, 38, 0.116, 0.027, 0.0190, 1), (18, 25, 0.140, 0.030, 0.0125, 0)):
        h.blade([(a0, 0.212, 0.006), (a0 + (a1 - a0) * 0.40, 0.206, 0.027), (a1, 0.170, 0.030), (a1 * 1.18, end, off)], wd, skin=skin, **how)
    # Narrow ones in the fringe.
    for a0, a1, end, wd in ((12, -26, 0.128, 0.0085), (16, -8, 0.146, 0.0080), (19, 31, 0.130, 0.0085)):
        h.blade([(a0, 0.212, 0.012), (a0 + (a1 - a0) * 0.40, 0.206, 0.034), (a1, 0.170, 0.036), (a1 * 1.25, end, 0.031)], wd, skin=3, **{**how, "sides": 6, "thick": 0.36})
    h.points(most=0.030).loose([
        ([(-30, 0.196, 0.034), (-50, 0.150, 0.036), (-60, 0.098, 0.032), (-62, 0.050, 0.034)], 0.8),
        ([(34, 0.196, 0.034), (56, 0.150, 0.034), (68, 0.092, 0.034), (70, 0.036, 0.036)], 0.8),
        ([(150, 0.054, 0.010), (146, 0.026, 0.020), (138, 0.000, 0.032)], 0.8),
        ([(-156, 0.052, 0.010), (-152, 0.022, 0.020), (-158, -0.004, 0.030)], 0.8),
    ], past="young")
    return h
