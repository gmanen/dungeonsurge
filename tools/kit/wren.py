"""Wren, archer: small, quick and brown, and louder than you would think.

A round cape of big two-toned feathers that ends at the elbows, over a plain sand-coloured tunic with a dark sash; a thick
high tail of chestnut hair; long dark gloves. The quiver hangs from the belt at the right hip.
"""

import math

import numpy as np

import hair as styles
import legwear
import planes
import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from corvin import feathers, narrowed
from drawn import pen, tone, under, wedge
from herohair import cord
from locks import SHOWS, Locks
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, sling, stitches, weave
from planes import U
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


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])
EAR = np.array([0.0835, CHIN + 0.0860, -0.0060])
JAW = planes.under_chin(planes.pert, 0.0010)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.pert, _wide, LEG, UP, hairline, breast=1.36)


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

MID = np.array([0.0, CHIN + 0.128, 0.004])  # of the skull, seen from here every hair lies on a sphere
PARTS = (0, 0.050, 0.118, 0.170, 0.245, 0.300, 0.372, 0.425, 0.500, 0.562, 0.622, 0.700, 0.752, 0.828, 0.880, 0.948, 1)  # one strand to the next, round the head


def gathered(h, rim, tie, r, deep, rows, per):
    """
    Hair drawn up from the whole hairline to a cord, as one surface with a strand beside the other: from the side of the head it runs on the
    shortest way round the skull to `tie`. `rim(a)`: where it starts, `r`: how wide it is in the cord, `deep`: how far it stands off the head.
    """
    cuts = np.array(PARTS)
    c = np.concatenate([np.linspace(a, b, per, endpoint=False) for a, b in zip(cuts[:-1], cuts[1:])] + [[1.0]])
    n = np.minimum(np.searchsorted(cuts, c, side="right") - 1, len(cuts) - 2)
    x = (c - cuts[n]) / (cuts[n + 1] - cuts[n])
    ridge = np.sin(np.pi * x) ** 0.55
    a = -180 + 360 * c
    # The head as distances from its middle, by the direction.
    aa, hh = np.meshgrid(np.linspace(-180, 180, 181), np.linspace(0, 42, 90))
    skull = (h.skin(aa, hh, 0.0)[0] - MID).reshape(-1, 3)
    far = np.linalg.norm(skull, axis=1)
    to = skull / far[:, None]

    def out(d):
        near = d @ to.T
        i = np.argpartition(-near, 8, axis=1)[:, :8]
        w = 1 / (1.0002 - np.take_along_axis(near, i, 1)) ** 2
        return (far[i] * w).sum(1) / w.sum(1)

    first = unit(h.skin(a, rim(np.abs(a)) - 0.5 * (1 - ridge), 0.0)[0] - MID)
    last = unit(tie - MID)
    turn = np.arccos(np.clip(first @ last, -1, 1))
    u1, u2 = np.array([1.0, 0, 0]), unit(np.cross(last, [1.0, 0, 0]))
    q = []
    for k in np.linspace(0, 1, rows) ** 0.92:
        d = unit((np.sin((1 - k) * turn)[:, None] * first + np.sin(k * turn)[:, None] * last) / np.sin(turn)[:, None])
        off = deep * (0.10 + 0.90 * math.sin(min(1, k / 0.42) * math.pi / 2)) * U + 0.0062 * (ridge - 0.5) * float(smooth(0, 0.18, k) * smooth(1.06, 0.70, k))
        p = MID + d * (out(d) + off)[:, None]
        # Into the cord, each from its own side.
        way = first - (first @ last)[:, None] * last
        ring_ = unit((way @ u1)[:, None] * u1 + (way @ u2)[:, None] * u2)
        hold = tie + ring_ * r * (1 + 0.10 * (ridge - 0.5))[:, None]
        m = float(smooth(0.66, 1.0, k))
        q.append(p * (1 - m) + hold * m)
    q = np.array(q)
    q[:, -1] = q[:, 0]
    return q, cuts


def hair():
    """
    Drawn up all round to a cord high at the back, in a hurry: the tail stands up like the one of the bird she is called after, falls over and
    ends in points that turn out. What was too short for the cord has come down again: a ragged fringe, a long strand before each ear.
    """
    h = Locks("hair:wren", planes.pert(), 13, base=198)
    close = 2 if styles.CLOSE else 1
    tie = h.skin(180, 36.0, 5.6)[0]
    rim = curve([0, 40, 58, 72, 84, 96, 108, 122, 140, 160, 180], [31.6, 31.0, 28.6, 24.6, 21.8, 20.4, 16.5, 10.0, 6.4, 5.2, 5.0])
    q, cuts = gathered(h, rim, tie, 0.0165, 3.5, 13 * close, (6, 9)[close - 1])
    rng = np.random.default_rng(3)
    ways = [([(2 * c, 0.03), (2 * c, 0.45), (2 * c, 0.97)], 4.5, 0.58) for c in cuts[1:-1] if abs(c - 0.5) > 0.01]
    for a, b in zip(cuts[:-1], cuts[1:]):
        for w in (0.36, 0.68)[: 1 + (b - a > 0.065)]:
            x = 2 * (a + (b - a) * (w + rng.uniform(-0.08, 0.08)))
            low = rng.random() < 0.5
            ways.append(([(x, 0.02 if low else rng.uniform(0.50, 0.62)), (x, 0.20 if low else 0.78), (x, rng.uniform(0.34, 0.46) if low else 0.98)], 2.8, 0.76))
    lights = [z for a, b in ((0.24, 0.62), (0.70, 0.98), (1.04, 1.36), (1.44, 1.80)) for z in h.torn(0.42 + rng.uniform(-0.015, 0.015), 0.060, a, b, 4)]
    first = len(h.part.chunks)
    h.part.grid(q, h.picture(1100, 380, lines=ways, lights=lights), "head", (0, 0, SHOWS, 1), away=MID)
    h._light(h.part.chunks[first])
    # The scalp just inside its edge, or one would look under it.
    aa, k = np.meshgrid(np.linspace(-180, 180, 61), np.linspace(0, 1, 4))
    h.part.grid(h.skin(aa, (rim(np.abs(aa)) - 0.4) * (1 - k) + (rim(np.abs(aa)) + 5) * k, 0.25 + 1.2 * k)[0], h.picture(60, 60, base=170), "head", away=MID)
    h._light(h.part.chunks[-1])

    # The tail: up and back, then over; short, thick, and no two points of it end together.
    spine = spline(np.array([tie, tie + [0, 0.036, -0.026], tie + [0.002, 0.056, -0.068], tie + [0.006, 0.026, -0.116], tie + [0.010, -0.050, -0.142], tie + [0.012, -0.136, -0.146]]), 7)
    w = h.chain("tail", spine, stiff=3.0, gravity=0.35, drag=0.40, radius=0.03)
    n = 26
    fine = spline(spine, n)
    for b, off, long, wd, kick, lines, light in (
        (0.0, 0.0, 0.98, 0.030, 0.000, 2, None),
        (3.14, 0.8, 0.88, 0.026, 0.014, 2, (0.24, 0.05)),
        (2.1, 0.95, 0.96, 0.027, 0.052, 2, (0.30, 0.05)),
        (4.2, 0.95, 0.90, 0.027, 0.056, 2, (0.27, 0.05)),
        (1.1, 0.95, 0.80, 0.024, 0.060, 2, (0.30, 0.05)),
        (5.2, 0.95, 0.84, 0.024, 0.054, 1, (0.28, 0.05)),
        (0.1, 0.9, 0.74, 0.024, 0.026, 2, (0.22, 0.05)),
        (2.7, 1.25, 0.68, 0.013, 0.036, 1, None),
        (4.8, 1.30, 0.66, 0.012, 0.048, 1, None),
    ):
        t = np.linspace(0, long, n)
        way = np.stack([np.interp(t, np.linspace(0, 1, n), fine[:, j]) for j in range(3)], 1)
        back = unit(np.cross(unit(np.gradient(way, axis=0)), [1.0, 0, 0]))
        to = np.array([1.0, 0, 0]) * math.sin(b) - back * math.cos(b)
        swell = 0.0275 * off * np.interp(t, [0, 0.10, 0.40, 1], [0.35, 0.90, 1.35, 1.0]) + kick * smooth(0.55, 1.0, t / long) ** 1.6
        way = way + to * swell[:, None]
        h.skins = [h.painted(3.0, lines, light, 0.7)]
        h.blade(way, wd * 1.14, raw=True, up=spline(to if off else -back, n), weights=w, root=0.45, belly=0.42, tip=0.0, thick=0.55, cup=0.22, fine=1.5, n=n, straight=(0, 1), sides=9)
    cord(h, tie + unit([0, 0.7, -0.7]) * 0.002, unit(np.array([0, 0.66, -0.75])), 0.0195)

    # The fringe: chopped short, brushed to her right, one tuft going the other way.
    root = dict(front=True, whorl=False, root=0.55, belly=0.40, tip=0.95)
    for path, wide, lines, light in [
        ([(3.0, 39.8, 1.2), (3.0, 38.0, 3.3), (-5.0, 35.4, 4.2), (-11.6, 30.4, 4.7), (-15.2, 25.0, 4.4), (-17.0, 19.0, 3.8)], 2.7, 2, None),
        ([(4.0, 39.8, 1.2), (4.0, 38.0, 3.3), (9.6, 35.0, 4.0), (13.8, 30.4, 4.6), (16.2, 25.4, 4.3), (17.2, 20.6, 3.6)], 2.4, 1, None),
        ([(4.4, 39.8, 1.2), (4.4, 38.0, 3.3), (-0.6, 35.2, 4.5), (-6.4, 30.6, 4.9), (-10.6, 26.2, 4.5), (-13.4, 22.2, 3.7)], 2.7, 2, (0.44, 0.05)),
        ([(4.8, 39.8, 1.2), (4.8, 38.0, 3.3), (2.6, 34.8, 4.5), (-1.4, 30.6, 4.9), (-4.8, 26.8, 4.4), (-7.6, 23.6, 3.6)], 2.6, 1, (0.46, 0.05)),
        ([(5.2, 39.8, 1.2), (5.2, 38.0, 3.3), (5.0, 34.6, 4.4), (3.0, 30.8, 4.7), (0.4, 27.4, 4.2), (-1.6, 25.0, 3.4)], 2.1, 1, None),
        ([(5.4, 39.8, 1.2), (5.4, 38.0, 3.3), (7.8, 34.4, 4.5), (9.8, 30.2, 4.8), (10.6, 26.4, 4.3), (9.8, 23.2, 3.5)], 2.2, 2, (0.46, 0.05)),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), **root)
    # Before the ears; on her left it is longer and bends out at its end.
    loose = dict(whorl=False, root=0.55, belly=0.42, rows=18)
    h.lock([(-44, 35.5, 2.0), (-54, 30.0, 4.0), (-61, 23.0, 3.8), (-63.5, 14.0, 2.9), (-60, 6.0, 2.4), (-54, 0.8, 2.6)], 2.3, h.painted(2.3, 2, (0.34, 0.045), 0.7), **loose)
    h.lock([(46, 35.5, 2.0), (56, 29.6, 4.0), (63, 22.0, 3.8), (66, 12.0, 3.0), (63, 3.0, 3.0), (64, -3.4, 5.0)], 2.3, h.painted(2.3, 2, (0.33, 0.045), 0.7), **loose)
    h.lock([(58, 32.0, 2.4), (67, 26.0, 4.2), (72, 19.0, 4.2), (72, 13.0, 4.0)], 1.0, h.painted(1.2, 1, None, 0.6), **loose)
    # At the nape a few that were too short.
    for a, y, wide in ((-158, 0.6, 1.1), (146, -0.4, 1.2), (170, 1.4, 0.9)):
        h.lock([(a * 0.98, 7.6, 0.6), (a, 5.0, 1.8), (a * 1.01, y, 2.8)], wide, h.painted(1.2, 0, None, 0.6), whorl=False, root=0.6, rows=9)
    return h
