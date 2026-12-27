"""Wren, archer: small, quick and brown, and louder than you would think.

A round cape of big two-toned feathers that ends at the elbows, over a plain sand-coloured tunic with a dark sash; a thick
high tail of chestnut hair; long dark gloves. The quiver hangs from the belt at the right hip.
"""

import math

import numpy as np

import hair as styles
import legwear
import planes
import pleats
import relief
from body import CHIN, HEAD_Z, SHOULDER, arm, arm_radius, arm_z, hand, on_torso, ring, sleeve, torso, trunk
from corvin import narrowed
from drawn import tone, under
from elin import round_arm, shaded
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
CORD = "#cf9f3a"
WARM = (0.78, 0.72, 0.72)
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

TOP = 1.406
# The folds of its upper part (relief.creases): degrees and shares of its height, how deep, how wide.
BREAST = [
    ([(62, 0.30), (50, 0.46), (30, 0.62)], 0.010, 0.013),
    ([(-60, 0.28), (-46, 0.48), (-24, 0.58)], 0.011, 0.014),
    ([(22, 0.99), (26, 0.84), (20, 0.70)], 0.011, 0.012),
    ([(-16, 0.99), (-20, 0.82), (-30, 0.68)], 0.012, 0.013),
    ([(58, 0.99), (60, 0.82), (68, 0.62)], 0.012, 0.013),
    ([(-62, 0.99), (-58, 0.84), (-64, 0.66)], 0.012, 0.014),
    ([(104, 0.99), (100, 0.80), (106, 0.60)], 0.012, 0.014),
    ([(-106, 0.99), (-110, 0.82), (-104, 0.58)], 0.012, 0.013),
    ([(150, 0.99), (146, 0.82), (152, 0.66)], 0.011, 0.013),
    ([(-152, 0.99), (-158, 0.84), (-150, 0.70)], 0.011, 0.013),
]
# Of its two skirts (pleats.py): (angle at the sash, how deep, from, to, lean).
FRONT = ((-78, 0.014, 0.0, 1, -7), (-47, 0.022, 0.06, 1, -6), (-22, 0.014, 0.0, 0.66, -4), (6, 0.019, 0.16, 1, 4), (33, 0.013, 0.0, 0.6, 5), (56, 0.021, 0.08, 1, 6), (84, 0.013, 0.0, 1, 6))
REAR = ((104, 0.014, 0.0, 1, -7), (132, 0.022, 0.08, 1, -5), (158, 0.015, 0.0, 0.6, 3), (182, 0.021, 0.14, 1, 3), (214, 0.022, 0.05, 1, 6), (240, 0.013, 0.0, 0.62, 4), (257, 0.014, 0.0, 1, 7))


def blouse(a, y):
    """How far it stands off her: loose, and it falls over the sash."""
    t = (TOP - np.asarray(y, float)) / (TOP - WAIST)
    return 0.012 + 0.007 * smooth(0.2, 0.6, t) + 0.014 * np.exp(-(((t - 0.83) / 0.10) ** 2)) * (1 + 0.22 * np.sin(3 * np.asarray(a, float) * D + 0.4))


def lies(a, y, over=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    return torso(a * D, y, blouse(a, y) + over)


def away_of(q):
    return np.stack([q[:, 0, 0] * 0, q[..., 1].mean(1), q[:, 0, 0] * 0], 1)


def tunic(s):
    p = s.patch(900, 440, FAWN)
    weave(p, 7, 0.018)
    a, t = np.meshgrid(np.linspace(-180, 180, 89), np.linspace(0, 1, 24))
    top = 1.340 + 0.066 * smooth(64, 44, np.abs(a))
    y = top + (WAIST - 0.012 - top) * t
    down = (TOP - y) / (TOP - WAIST)
    fold = sum(relief.creases(a + turn, down, BREAST, TOP - WAIST) for turn in (-360, 0, 360))
    q = lies(a, y, -fold)
    q[:, -1] = q[:, 0]
    for way, _, _ in BREAST:
        relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[1:11] * [60, 1]]], 7, 0.2, 0.70)
    s.part.grid(q, p, trunk, away=away_of(q))
    # Slit at the neck, and drawn together with a cord.
    t = np.linspace(0, 1, 9)
    s.band(lies(0 * t, 1.402 - 0.105 * t, 0.0006), [[0, 0, 1.0]] * 9, 0.020, 0.0030, s.plain(HIDE), trunk)
    s.band(lies(0 * t, 1.402 - 0.092 * t, 0.0034), [[0, 0, 1.0]] * 9, 0.0065, 0.0010, s.plain(INSIDE), trunk)
    cord_ = s.plain("#cfbd9c")
    across = lambda m, h0, h1: s.part.tube(np.array([lies(m * 2.6 * (1 - 2 * k), h0 + (h1 - h0) * k, 0.0060 + 0.0012 * m) for k in np.linspace(0, 1, 5)]), 0.0017, cord_, trunk, sides=5)
    for h in (1.385, 1.362, 1.339):
        across(1, h, h - 0.020)
        across(-1, h, h - 0.020)
    # Below the sash two skirts, the rear one over the front one, open at the sides for running.
    inside = s.plain(FAWN_DARK)
    panel(s, 0, 97, 0.300, 0.011, 11, FRONT, inside)
    panel(s, 180, 91, 0.345, 0.019, 12, REAR, inside)


def skirt_at(a, d, off, folds, long):
    a, d = np.broadcast_arrays(np.asarray(a, float), np.asarray(d, float))
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.168, 0.173, 0.175])(d) + off + 0.115 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.096, 0.111, 0.117, 0.119])(d) + off + 0.140 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.121, 0.127, 0.127])(d) + off + 0.190 * d
    t = d / long
    short = 0.0030 * np.cos(a * D * 30 + 1.4 * np.sin(3 * a * D)) * np.exp(-t / 0.10)
    dip = pleats.dips(a, t, folds, 6.5) + short
    x, z = ring(a * D, half - dip, front - dip, rear - dip, 2.15)
    return np.stack([x, WAIST + 0.004 - d, z], -1)


def panel(s, mid, half, long, off, seed, folds, inside):
    a, t = np.meshgrid(np.linspace(mid - half, mid + half, 65), np.linspace(0, 1, 16))
    k = np.abs(a - mid) / half
    # Cut like the tail of a shirt: the hem runs up in a curve at both sides.
    length = long * (1 - 0.24 * np.clip((k - 0.52) / 0.48, 0, 1) ** 1.9) * (pleats.hem(a, seed, 0.014, folds))
    q = skirt_at(a, length * t, off, folds, long)
    p = s.patch(820, 460, FAWN)
    weave(p, seed, 0.018)
    u = lambda deg: (deg - mid + half) / (2 * half)
    ways = [[(u(c + lean * v), v) for v in np.linspace(max(start, 0.02), min(stop, 1.0), 6)] for c, _, start, stop, lean in folds]
    tone(p, [shaded(w, 0.030 if deep > 0.017 else 0.018, stop >= 1) for w, (_, deep, _, stop, _) in zip(ways, folds)] + [under(0.09, 0.010, 4)], WARM)
    relief.creased(p, ways, 8, 0.3, 0.68)
    if seed == 12:
        # Behind, where she sits down on anything: a patch of hide.
        relief.mended(p, [(0.60, 0.34), (0.715, 0.32), (0.725, 0.57), (0.61, 0.59)], HIDE, TIP, 0.85)
    else:
        relief.darned(p, (0.775, 0.44), (0.815, 0.66), TIP, 6, 0.013)
    # Faced with hide along the hem.
    p.rect(0, 0.905, 1, 1, HIDE_DARK)
    relief.creased(p, [[(x, 0.903), (x + 0.125, 0.903), (x + 0.25, 0.903)] for x in (0, 0.25, 0.5, 0.75)], 4, 1.3, 0.72)
    stitches(p, [(0, 0.888), (0.5, 0.888), (1, 0.888)], TIP, 0.0034, 84)
    p.rect(0, 0, 0.016, 1, FAWN_DARK).rect(0.984, 0, 1, 1, FAWN_DARK)
    side = np.degrees(np.abs(np.arctan2(q[..., 0], q[..., 2])))
    thick = 0.006 - 0.0035 * (smooth(50, 72, side) * smooth(0.10, 0.35, t) * smooth(1.0, 0.88, t))[..., None]
    s.part.sheet(q, thick, p, s.low, away=away_of(q), lining_patch=inside, as_one=True)


def sash(s):
    """Wound round her twice, each turn over the last; knotted at her left, and its two ends swing."""
    p = s.patch(900, 110, SASH)
    weave(p, 15, 0.03)
    a, k = np.meshgrid(np.linspace(-180, 180, 73), np.linspace(0, 1, 13))
    turn = a * D
    ridge = 0.0036 * np.sin(k * 7.4 * math.pi + 1.6 * np.sin(turn + 0.5) + 0.8 * np.sin(2 * turn)) + 0.0020 * np.sin(k * 4.1 * math.pi - 1.3 * np.sin(turn - 1))
    body_ = np.sin(math.pi * np.clip(k, 0, 1)) ** 0.35
    q = torso(turn, WAIST + 0.040 - 0.070 * k + 0.003 * np.sin(2 * turn + 1), 0.019 + 0.012 * k + 0.012 * body_ + ridge * body_)
    q[:, -1] = q[:, 0]
    s.part.grid(q, p, trunk, away=away_of(q))
    relief.creased(p, [[(x, v), (x + 0.10, v + dv), (x + 0.22, v + 0.3 * dv)] for x, v, dv in ((0.03, 0.30, 0.06), (0.30, 0.34, -0.07), (0.56, 0.28, 0.07), (0.76, 0.36, -0.06), (0.12, 0.64, -0.06), (0.40, 0.66, 0.06), (0.66, 0.62, 0.05))], 7, 0.4, 0.68)
    at, f = on_torso(36 * D, WAIST + 0.004, 0.041)
    side, up, out = f
    for tilt, high, wide, deep in ((0.5, 0.027, 0.0165, 0.0150), (-0.75, 0.022, 0.0135, 0.0175)):
        b, k = np.meshgrid(np.linspace(-math.pi, math.pi, 15), np.linspace(-1, 1, 7))
        lie = math.cos(tilt) * up + math.sin(tilt) * side
        over_ = np.cross(lie, out)
        r = 0.72 + 0.28 * (1 - k**2)
        g = at + lie * (high * k)[..., None] + over_ * (wide * r * np.sin(b))[..., None] + out * (deep * r * np.cos(b))[..., None]
        s.part.grid(g, s.plain(SASH), trunk, away=at)
    w = np.linspace(-1, 1, 7)
    for i, (turn_, long, wide) in enumerate(((-3, 0.215, 0.022), (8, 0.150, 0.020))):
        t = np.linspace(0, 1, 12)
        on = np.array([skirt_at(36 + turn_ * x**0.8, 0.018 + long * x, 0.034 + 0.007 * i + 0.006 * math.sin(math.pi * x), FRONT, 0.300) for x in t])
        on[0] = at + out * 0.004 - up * 0.010
        n = unit(on * [1, 0, 1])
        cross_ = unit(np.cross([0, 1.0, 0], n))
        width = np.interp(t, [0, 0.18, 0.7, 1], [0.008, 0.7 * wide, wide, 1.08 * wide])
        g = on[:, None] + cross_[:, None] * (width[:, None] * w)[..., None] + n[:, None] * (0.0055 * np.cos(math.pi * w * 1.3 + 0.7 * i) * np.minimum(1, 2.5 * t[:, None]))[..., None]
        g = g + np.array([0, 1.0, 0]) * (0.016 * (1 - 2 * i) * w * smooth(0.8, 1.0, t)[:, None])[..., None]
        near = s.chains(f"sash{i}", [[on[x] for x in (0, 4, 8, 11)]], lambda v, line=on: (v[:, 0] * 0, np.clip((line[0, 1] - v[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), stiff=2.6, gravity=0.6, drag=0.45, radius=0.03)
        c = s.patch(90, 300, SASH)
        weave(c, 16 + i, 0.03)
        c.rect(0, 0.86, 1, 0.90, TIP).rect(0, 0.93, 1, 0.95, TIP)
        relief.creased(c, [[(0.40, 0.0), (0.34, 0.3), (0.38, 0.8)], [(0.66, 0.0), (0.70, 0.25), (0.64, 0.6)]], 6, 0.6, 0.68)
        s.part.sheet(g, 0.0035, c, near, away=np.stack([t * 0, on[:, 1], t * 0], 1), lining_patch=s.plain(SASH_DARK))


# --- the cape of feathers -------------------------------------------------------------------------------------------------


def feather(s, colour, seed, tip=TIP, end=0.74, bar="#38241b"):
    """One feather's picture: brown, a dark bar and a light tip, as round as the feather itself, and a pale quill."""
    rng = np.random.default_rng(seed)
    p = s.patch(120, 300, colour)
    x = np.linspace(0, 1, 13)
    bow = lambda v, deep: [*zip(x, v - deep * (2 * np.abs(x - 0.5)) ** 2)]
    v = end + rng.uniform(-0.03, 0.03)
    p.poly([*bow(v - 0.050, 0.20), (1, 1), (0, 1)], bar)
    p.poly([*bow(v, 0.20), (1, 1), (0, 1)], tip)
    tone(p, [[(0, 0), (0.49, 0), (0.51, 1), (0, 1)]], (0.88, 0.85, 0.86))
    p.line([(0.5, 0.0), (0.505, 0.5), (0.5, 0.95)], 0.030, "#94704f")
    for m in (-1, 1):
        for w in rng.uniform(0.40, 0.90, 2):
            p.line([(0.5 + m * 0.16, w), (0.5 + m * 0.42, w + 0.055)], 0.010, INK_LINE)
    return p


INK_LINE = "#432c20"
LONG = np.array([0, 0.14, 0.32, 0.52, 0.70, 0.83, 0.93, 1.0])
WIDE = np.array([0.60, 0.80, 0.97, 1.0, 0.93, 0.76, 0.50, 0.16])
ACROSS = np.array([-1, -0.55, 0, 0.55, 1.0])


def plumage(s, q, weights, rows, dark):
    """Feathers laid over a fallen cloth like tiles: (how far down, length, half width, how many, how far off, how much the tip lifts, pictures)."""
    r_, c_ = q.shape[:2]
    n = unit(np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0)))
    if np.sum(n * (q - q.mean((0, 1))) * [1, 0, 1]) < 0:
        n = -n
    long = np.linalg.norm(np.diff(q, axis=0), axis=2).sum(0)

    def look(net, u, v):
        u, v = np.clip(u, 0, 1) * (c_ - 1), np.clip(v, 0, 1) * (r_ - 1)
        i, j = np.minimum(v.astype(int), r_ - 2), np.minimum(u.astype(int), c_ - 2)
        a, b = (v - i)[..., None], (u - j)[..., None]
        return (net[i, j] * (1 - b) + net[i, j + 1] * b) * (1 - a) + (net[i + 1, j] * (1 - b) + net[i + 1, j + 1] * b) * a

    rng = np.random.default_rng(11)
    for k, (v0, length, half, count, off, lift, looks) in enumerate(rows):
        places = np.linspace(0.022, 0.978, count) if k % 2 == 0 else np.linspace(0.022 + 0.478 / (count - 1), 0.978 - 0.478 / (count - 1), count - 1)
        for i, u0 in enumerate(places):
            size = rng.uniform(0.93, 1.09)
            here = float(np.interp(u0 * (c_ - 1), np.arange(c_), long))
            u, v = u0 + rng.uniform(-0.007, 0.007) * LONG**1.4, v0 + rng.uniform(-0.010, 0.010) + length * size * LONG / here
            mid = look(q, u, v)
            over = np.maximum(v - 1, 0)[:, None] * here
            mid = mid + unit(look(q, u, v * 0 + 1) - look(q, u, v * 0 + 0.86)) * over
            out = unit(look(n, u, v))
            down = unit(np.gradient(mid, axis=0))
            side = unit(np.cross(down, out))
            out = np.cross(side, down)
            w = WIDE[:, None] * ACROSS[None] * half * size
            rise = off + 0.011 * (1 - ACROSS**2)[None] * smooth(1.05, 0.6, LONG)[:, None] + (lift * rng.uniform(0.7, 1.3) * LONG**2.2)[:, None] + 0.0045 * (i % 2)
            g = mid[:, None] + side[:, None] * w[..., None] + out[:, None] * rise[..., None]
            s.part.sheet(g, 0.0035, looks[int(rng.integers(len(looks)))], weights, away=mid - out * 0.2, lining_patch=dark)


def cape(s):
    c, t = np.meshgrid(np.linspace(0, 1, 97), np.linspace(0, 1, 18))
    # It meets at the neck and opens downwards.
    open_ = 3 + 25 * t**1.1
    aa = open_ + (360 - 2 * open_) * c
    far = np.minimum(aa, 360 - aa)
    long = curve([0, 30, 60, 90, 125, 180], [0.205, 0.220, 0.245, 0.265, 0.285, 0.300])(far)
    d = t * long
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
    s.part.sheet(under_, 0.006, p, near, away=np.stack([t[:, 0] * 0, under_[..., 1].mean(1), t[:, 0] * 0 - 0.02], 1), lining_patch=s.plain(INSIDE))
    looks = [[feather(s, c_, 10 * i + j) for j in range(3)] for i, c_ in enumerate(FEATHER)]
    dark = s.plain(UNDER)
    plumage(s, q, near, [
        (0.58, 0.150, 0.047, 23, 0.004, 0.026, looks[2]),
        (0.33, 0.142, 0.046, 22, 0.012, 0.028, looks[1]),
        (0.035, 0.144, 0.043, 19, 0.020, 0.026, looks[0]),
    ], dark)
    collar(s, dark)
    # What keeps it on: a toggle of horn through a loop.
    at = lies(0, 1.374, 0.040)
    s.part.tube(at + np.array([[-0.024, 0.004, 0], [-0.012, 0.0075, 0], [0, 0.008, 0], [0.012, 0.0075, 0], [0.024, 0.004, 0]]) * [1, 1, 1], np.array([0.0028, 0.0056, 0.0066, 0.0056, 0.0028]), s.plain("#d6c39c"), "chest", sides=8)
    for m in (-1, 1):
        s.part.tube(np.array([at + [0.050 * m, 0.012, -0.022], at + [0.026 * m, 0.010, -0.006], at + [0.007 * m, 0.004, 0.005], at + [0.0, 0.004, 0.0065]]), 0.0026, s.plain(HIDE), "chest", sides=5)


def collar(s, dark):
    """Down standing round the neck, turned out."""
    looks = [feather(s, c, 70 + i, "#9c7853", 0.60, bar="#6b4a35") for i, c in enumerate(("#8a6245", FEATHER[0]))]
    hold = lambda v: {"chest": 0 * v[:, 0] + 0.8, "neck": 0 * v[:, 0] + 0.2}
    rng = np.random.default_rng(5)
    for row, (n, rise, lean, half) in enumerate(((16, 0.026, 0.066, 0.029), (15, 0.044, 0.050, 0.027))):
        for i in range(n):
            b = 9 + (i + 0.5 * row) / (n - 0.5) * 342 + rng.uniform(-2, 2)
            f = min(b % 360, 360 - b % 360)
            r = np.array([math.sin(b * D), 0, math.cos(b * D)])
            side = np.array([math.cos(b * D), 0, -math.sin(b * D)])
            foot = r * [0.081, 0, 0.074] + [0, 1.405 - 0.022 * math.exp(-((f / 40) ** 2)), -0.012]
            k = LONG
            high = rise * rng.uniform(0.9, 1.1) * (1 - 0.05 * math.exp(-((f / 45) ** 2)))
            mid = foot + r * (lean * k**1.1)[:, None] + np.array([0, 1.0, 0]) * (high * np.sin(k * 2.35) / 0.71)[:, None] + side * rng.uniform(-0.006, 0.006) * k[:, None]
            up = unit(np.cross(np.gradient(mid, axis=0), side))
            up = up * np.sign((up @ (r * 0.3 + [0, 1, 0])))[:, None]
            g = mid[:, None] + side * (WIDE[:, None] * half * ACROSS[None])[..., None] + up[:, None] * (0.008 * (1 - ACROSS**2))[None, :, None]
            s.part.sheet(g, 0.003, looks[(i + row) % 2], hold, away=mid - up * 0.1, lining_patch=s.plain("#6b4a35"))


# --- arms and legs ------------------------------------------------------------------------------------------------------------

SLEEVE = [  # degrees round the arm (0 is its outer side), shares of its length
    ([(-20, 0.24), (10, 0.36), (52, 0.46)], 0.0070, 0.014),
    ([(160, 0.30), (120, 0.44), (70, 0.54)], 0.0075, 0.013),
    ([(-150, 0.30), (-105, 0.44), (-60, 0.55)], 0.0075, 0.013),
    ([(28, 0.99), (18, 0.84), (34, 0.68)], 0.0085, 0.013),
    ([(100, 0.99), (112, 0.84), (104, 0.70)], 0.0085, 0.013),
    ([(-52, 0.99), (-64, 0.85), (-50, 0.70)], 0.0085, 0.013),
    ([(-128, 0.99), (-120, 0.83), (-134, 0.68)], 0.0085, 0.013),
    ([(176, 0.99), (168, 0.87), (176, 0.74)], 0.0085, 0.012),
]


def turned(s, prof, patch, cols=33, wave=0.0025):
    """Something that goes round the forearm: `prof` is its cut, (along the arm, off it)."""
    a = np.linspace(-math.pi, math.pi, cols)
    prof = np.array(prof)
    rr = arm_radius(prof[:, 0])[:, None] + prof[:, 1:2]
    xx = prof[:, :1] + wave * np.cos(a - 0.7) + 0.4 * wave * np.cos(2 * a + 1)
    g = np.stack([xx, SHOULDER[1] + rr * np.cos(a), arm_z(prof[:, 0])[:, None] + rr * np.sin(a)], -1)
    mid = float(prof[:, 0].mean())
    s.part.grid(g, patch, arm, away=np.array([mid, SHOULDER[1], float(arm_z(mid))]))


def arms(s):
    m = s.part.mark()
    p = s.patch(520, 520, FAWN)
    weave(p, 24, 0.018)
    x = np.linspace(0.148, 0.446, 26)
    long = x[-1] - x[0]
    for way, _, _ in SLEEVE:
        relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 11)[1:10] * [60, 1]]], 7, 0.2, 0.70)
    off = np.interp(x, [0.148, 0.20, 0.25, 0.33, 0.405, 0.435, 0.446], [-0.010, -0.004, 0.012, 0.021, 0.027, 0.020, 0.006])
    sleeve(s.part, x, off, p, cols=37, push=lambda a, xx: -round_arm(np.degrees(a), (xx - x[0]) / long, SLEEVE, long) * smooth(0.20, 0.25, xx), drop=0.009 * smooth(0.29, 0.38, x) * smooth(0.446, 0.42, x))
    g = s.patch(300, 300, GLOVE)
    weave(g, 25, 0.03)
    hand(s.part, g)
    # Long gloves of soft leather: they wrinkle at the wrist, and two straps with a buckle each draw them tight.
    q = s.patch(360, 380, GLOVE)
    weave(q, 26, 0.03)
    xs = np.linspace(0.430, 0.628, 20)
    wr = [([(-60, 0.86), (0, 0.80), (60, 0.87)], 0.0042, 0.008), ([(100, 0.80), (160, 0.86), (230, 0.79)], 0.0042, 0.008), ([(-30, 0.93), (40, 0.965), (110, 0.92)], 0.0036, 0.007), ([(40, 0.52), (90, 0.46), (140, 0.54)], 0.0042, 0.009), ([(-150, 0.44), (-90, 0.52), (-40, 0.46)], 0.0042, 0.009), ([(-20, 0.24), (20, 0.29), (70, 0.23)], 0.0040, 0.009)]
    for way, _, _ in wr:
        relief.creased(q, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 9)[1:8] * [60, 1]]], 7, 0.2, 0.62)
    sleeve(s.part, xs, np.interp(xs, [0.430, 0.50, 0.56, 0.60, 0.628], [0.0150, 0.0130, 0.0105, 0.0095, 0.003]), q, cols=33, push=lambda a, xx: -round_arm(np.degrees(a), (xx - xs[0]) / 0.198, wr, 0.198), cap=False)
    cuff = s.patch(420, 120, HIDE)
    weave(cuff, 27, 0.03)
    stitches(cuff, [(0, 0.60), (0.5, 0.60), (1, 0.60)], TIP, 0.018, 40)
    turned(s, [(0.440, 0.006), (0.424, 0.018), (0.421, 0.027), (0.426, 0.0315), (0.440, 0.0300), (0.458, 0.0265), (0.464, 0.0240), (0.464, 0.0150)], cuff, wave=0.004)
    hide, brass = s.plain("#7a553c"), s.plain("#b98f45", "metal")
    for c in (0.492, 0.548):
        e = 0.0125 if c < 0.52 else 0.0105
        turned(s, [(c - 0.0072, e - 0.003), (c - 0.0068, e + 0.0040), (c - 0.005, e + 0.0052), (c + 0.005, e + 0.0052), (c + 0.0068, e + 0.0040), (c + 0.0072, e - 0.003)], hide, 25, 0.0012)
        b = 0.55
        r = float(arm_radius(c)) + e + 0.0072
        o = np.array([0, math.cos(b), math.sin(b)])
        s.buckle(np.array([c, SHOULDER[1], float(arm_z(c))]) + o * r, np.stack([[1.0, 0, 0], np.cross(o, [1.0, 0, 0]), o]), 0.0185, 0.0155, brass, arm, 0.0024)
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
    s.low = s.drops(WAIST, 0.090, (0.76, 0.16), (0.76, -0.17), 0.68, 74, sides=(40, 108))
    lower(s)
    tunic(s)
    sash(s)
    arms(s)
    quiver(s, hide=HIDE, strapping=HIDE_DARK, plumes="#cfbd9c", tip=FEATHER[0], band=FAWN, belt=(0.996, 1.070, 0.041))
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
    spine = spline(np.array([tie, tie + [0, 0.032, -0.022], tie + [0.002, 0.042, -0.054], tie + [0.006, 0.008, -0.088], tie + [0.010, -0.070, -0.094], tie + [0.013, -0.172, -0.092]]), 7)
    w = h.chain("tail", spine, stiff=3.0, gravity=0.35, drag=0.40, radius=0.03)
    n = 26
    fine = spline(spine, n)
    for b, off, long, wd, kick, lines, light in (
        (0.0, 0.0, 0.96, 0.032, 0.000, 2, None),
        (3.14, 0.55, 0.88, 0.032, 0.012, 2, (0.24, 0.05)),
        (1.9, 0.85, 1.00, 0.033, 0.030, 2, (0.30, 0.05)),
        (4.4, 0.85, 0.86, 0.033, 0.036, 2, (0.27, 0.05)),
        (0.3, 0.85, 0.74, 0.030, 0.034, 2, (0.22, 0.05)),
    ):
        t = np.linspace(0, long, n)
        way = np.stack([np.interp(t, np.linspace(0, 1, n), fine[:, j]) for j in range(3)], 1)
        back = unit(np.cross(unit(np.gradient(way, axis=0)), [1.0, 0, 0]))
        to = np.array([1.0, 0, 0]) * math.sin(b) - back * math.cos(b)
        swell = 0.0275 * off * np.interp(t, [0, 0.10, 0.24, 0.45, 1], [0.0, 0.25, 0.85, 1.30, 0.80]) + kick * smooth(0.50, 1.0, t / long) ** 1.6
        way = way + to * swell[:, None]
        h.skins = [h.painted(3.0, lines, light, 0.7)]
        h.blade(way, wd * 1.14, raw=True, up=spline(to if off else -back, n), weights=w, root=0.45, belly=0.46, tip=0.02, thick=0.55, cup=0.22, fine=2.1, n=n, straight=(0, 1), sides=9)
    cord(h, tie + unit([0, 0.7, -0.7]) * 0.002, unit(np.array([0, 0.66, -0.75])), 0.0195, colour=CORD)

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
