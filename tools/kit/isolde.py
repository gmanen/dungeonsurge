"""Isolde, frost mage: calm, and a little cold.

Tall and slender, in an ice blue coat to the calves that stands open over midnight navy; a white fox lies round her
shoulders, held by a silver chain with one clear crystal. Long gloves, white boots, and very long straight pale hair.
"""

import math

import numpy as np

import legwear
import planes
import relief
from body import CHIN, HEAD_Z, boot_point, hand, leg, leg_x, on_torso, ring, sleeve, trunk
from dorn import skins
from drawn import tone, under, wedge
import hair as styles
from locks import SHOWS, Locks
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, stitches, weave
from planes import U

ICE, ICE_DARK, LINING = "#6d889c", "#48607a", "#55648a"
NAVY, SILVER = "#2f3856", "#a9b2ba"
FUR = ("#c4cace", "#b6bec4", "#9ca6ae")
CRYSTAL, SNOW, SNOW_DARK = "#a6d6e8", "#8c98a4", "#667280"
SHADE = (0.74, 0.78, 0.86)
DEEP = (0.66, 0.66, 0.74)
WAIST = 1.035
LEG = 1.050
UP = 0.95 * (LEG - 1)


# --- her build: tall, slender, a long oval face -------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    return np.array([0.930, 1, 0.945]) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.176, 0.170, 0.154, 0.135, 0.116, 0.108, 0.07, 0.035, 0.028])
EAR = np.array([0.0800, CHIN + 0.0850, -0.0070])
JAW = planes.under_chin(planes.refined, 0.0009)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.refined, _wide, LEG, UP, hairline, breast=1.385)


# --- under the coat ---------------------------------------------------------------------------------------------


def tunic(s):
    p = s.patch(800, 460, NAVY)
    weave(p, 7, 0.022)
    tone(p, [wedge(0.42, 0.95, 0.40, 0.45, 0.05), wedge(0.58, 0.95, 0.60, 0.45, 0.05), wedge(0.5, 0.78, 0.5, 0.50, 0.03)], DEEP)
    relief.creased(p, [[(0.42, 0.95), (0.415, 0.75), (0.40, 0.55)], [(0.58, 0.95), (0.585, 0.75), (0.60, 0.55)], [(0.5, 0.02), (0.502, 0.4), (0.5, 0.74)]], 8, 1.1, 0.66)
    p.line([(0.5 + 0.012, 0.0), (0.514, 0.4), (0.512, 0.76)], 0.005, SILVER)
    relief.engraved(p, [[(0.488, 0.0), (0.489, 0.4), (0.488, 0.76)], [(0.536, 0.0), (0.537, 0.4), (0.536, 0.76)]], 0.004, 1.2, 0.75)
    s.wrap(0.915, 1.412, lambda a, t: 0.008 + 0.010 * smooth(0.80, 1, t), p, rows=20, cols=49)
    c = s.patch(300, 90, NAVY)
    c.rect(0, 0, 1, 0.10, SILVER)
    s.collar(c, 1.370, 1.448, 0.060, 0.058, gap=0, thick=0.005)
    s.belt(WAIST, 0.030, 0.006, 0.014, s.plain(SILVER, "metal"))
    at, f = on_torso(0, WAIST, 0.026)
    s.buckle(at, f, 0.018, 0.019, s.plain(SNOW, "metal"), trunk, 0.0036)


# --- the coat -----------------------------------------------------------------------------------------------------


def coat(s):
    inside = s.plain(LINING)
    p = s.patch(900, 460, ICE)
    weave(p, 21, 0.016)
    tone(p, [wedge(0.24, 0.45, 0.20, 1.0, 0.05), wedge(0.76, 0.45, 0.80, 1.0, 0.05), wedge(0.5, 0.35, 0.5, 1.0, 0.05, 0.02)], SHADE)
    relief.creased(p, [[(0.23, 0.55), (0.21, 0.8), (0.215, 1)], [(0.77, 0.55), (0.79, 0.8), (0.785, 1)], [(0.5, 0.05), (0.503, 0.5), (0.5, 1)]], 8, 1.1, 0.66)
    p.rect(0, 0, 0.022, 1, ICE_DARK).rect(0.978, 0, 1, 1, ICE_DARK)
    # The seam down the middle of the back, sewn on both sides.
    for m in (-1, 1):
        stitches(p, [(0.5 + 0.007 * m, 0.03), (0.5 + 0.007 * m, 0.98)], SNOW_DARK, 0.0045, 40)
    s.wrap(WAIST - 0.03, 1.402, lambda a, t: 0.022 + 0.006 * smooth(0.6, 1, t), p, rows=13, cols=45, span=(30, 330), thick=0.007, lining=inside)
    for lo, hi, seed, folds in ((-181, -32, 5, (-0.55, 0.0, 0.50)), (32, 181, 6, (-0.45, 0.08, 0.58))):
        tail(s, lo, hi, 0.700, seed, folds, inside)
    # A half belt holds its width together behind; two buttons, near its ends.
    h = s.patch(420, 90, ICE_DARK)
    weave(h, 22, 0.016)
    stitches(h, [(0.02, 0.14), (0.98, 0.14)], SNOW, 0.008, 34)
    stitches(h, [(0.02, 0.86), (0.98, 0.86)], SNOW, 0.008, 34)
    y = WAIST + 0.030
    s.strap([(118, y + 0.004), (150, y), (180, y - 0.002), (210, y), (242, y + 0.004)], 0.040, 0.006, 0.0345, h, n=27, whole=True)
    for a_ in (124, 236):
        at, f = on_torso(a_ * D, y + 0.003, 0.0405)
        s.knob(at, f, 0.0115, s.plain(SILVER, "metal"), trunk, deep=0.5)


def tail(s, lo, hi, long, seed, folds, inside):
    """Half of the coat below the waist; it ends in a point behind, and stands open before."""
    a = np.linspace(lo, hi, 27)
    t = np.linspace(0, 1, 17)
    aa, tt = np.meshgrid(a, t)
    u = (np.abs(aa) - 32) / 149  # 0 before, 1 behind
    d = long * tt * (0.93 + 0.05 * u + 0.10 * np.exp(-(((u - 0.80) / 0.16) ** 2)))
    half = curve([0, 0.08, 0.16, 0.7], [0.142, 0.164, 0.168, 0.170])(d) + 0.026 + 0.120 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.092, 0.108, 0.114, 0.116])(d) + 0.026 + 0.130 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.096, 0.118, 0.124, 0.124])(d) + 0.026 + 0.250 * d
    lift = 0
    k = (aa - lo) / (hi - lo) * 2 - 1
    for f in folds:
        lift = lift - 0.026 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.05 * tt) / 0.11) ** 2))
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    # Behind, a vent: closed a hand's breadth down, then the halves part, one lying a little over the other.
    vent = smooth(0.30, 1.0, tt) * np.exp(-(((1 - u) / 0.16) ** 2))
    x = x + np.sign(aa) * 0.034 * vent * (1 if lo > 0 else 0.55)
    z = z - 0.012 * vent * (lo > 0)
    # Its hem is worn uneven.
    d = d - 0.008 * tt**6 * (np.sin(aa * 0.31 + seed) + 0.6 * np.sin(aa * 0.83 + 2 * seed))
    # The front edges swing outwards.
    x = x + np.sign(aa) * 0.055 * tt**1.4 * np.exp(-((u / 0.22) ** 2))
    q = np.stack([x, WAIST + 0.004 - d, z], -1)
    p = s.patch(760, 900, ICE)
    weave(p, seed, 0.016)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [wedge(f + 0.015, 0.03, f + 0.035, 1.0, 0.085) for f in f01] + [under(0.07, 0.010, 3)], SHADE)
    relief.creased(p, [[(f, 0.04), (f + 0.005, 0.5), (f + 0.02, 0.97)] for f in f01], 10, 1.1, 0.66)
    e = 1 if lo < 0 else 0
    p.poly([(e, 0), (abs(e - 0.035), 0), (abs(e - 0.05), 1), (e, 1)], ICE_DARK)
    p.rect(0, 0.965, 1, 1, ICE_DARK)
    p.emboss(lambda u, v: 1.5 * smooth(0.960, 0.968, v))
    b = 1 - e  # the edge behind
    p.poly([(b, 0.33), (abs(b - 0.030), 0.33), (abs(b - 0.036), 1), (b, 1)], ICE_DARK)
    p.rect(min(b, abs(b - 0.05)), 0.315, max(b, abs(b - 0.05)), 0.332, SNOW)  # sewn fast where the vent begins
    # Rubbed pale along the hem, and frayed through in places.
    rng = np.random.default_rng(seed)
    for c in rng.uniform(0.06, 0.94, 9):
        w = rng.uniform(0.012, 0.038)
        p.poly([(c - w, 1), (c - w * 0.7, 0.984), (c - w * 0.1, 0.972 + 0.010 * rng.random()), (c + w * 0.6, 0.982), (c + w, 1)], ICE)
        for j in range(3):
            at = c + rng.uniform(-w, w) * 0.7
            p.line([(at, 1), (at + rng.uniform(-0.006, 0.006), 0.972)], 0.0025, SNOW)
    if lo > 0:  # torn once, on ice, and drawn together with silver thread
        relief.mended(p, [(0.50, 0.70), (0.565, 0.69), (0.575, 0.80), (0.51, 0.81)], ICE_DARK, SNOW, 0.6)
    for v, w in ((0.935, 0.0045),):
        relief.sewn(p, lambda q, v=v, w=w: [q.line([((i + 0.15) / 46, v), ((i + 0.85) / 46, v - 0.012)], w, SNOW) for i in range(46)], 1.6, 0.0)
    s.part.sheet(q, 0.008, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=inside)


def arms(s):
    """Coat sleeves to below the elbow, turned back; navy gloves come out of them."""
    m = s.part.mark()
    navy = s.patch(300, 300, NAVY)
    weave(navy, 25, 0.02)
    hand(s.part, navy)
    sleeve(s.part, np.linspace(0.42, 0.626, 13), 0.004, navy, push=lambda a, x: 0.0018 * np.sin(x * 120 + np.cos(a)) * smooth(0.60, 0.56, x), cap=False)
    p = s.patch(480, 520, ICE)
    weave(p, 24, 0.016)
    tone(p, [wedge(0.32, 0.30, 0.25, 0.70, 0.12), [(0.15, 0.62), (0.5, 0.68), (0.85, 0.61), (0.5, 0.75)], wedge(0.70, 0.55, 0.74, 0.95, 0.10)], SHADE)
    relief.creased(p, [[(0.22, 0.63), (0.45, 0.68), (0.70, 0.64)], [(0.30, 0.55), (0.42, 0.60), (0.56, 0.60)], [(0.70, 0.6), (0.73, 0.75), (0.75, 0.92)]], 9, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.148, 0.33, 9), np.linspace(0.35, 0.475, 9)])
    sleeve(s.part, x, np.interp(x, [0.148, 0.24, 0.35, 0.42, 0.475], [0.018, 0.020, 0.018, 0.024, 0.028]), p, push=lambda a, xx: 0.0035 * np.sin(xx * 70 + 2 * np.cos(a)) * smooth(0.26, 0.34, xx) * smooth(0.46, 0.42, xx))
    c = s.patch(420, 130, SNOW)
    weave(c, 26, 0.016)
    tone(c, [wedge(0.3, 0.0, 0.34, 1.0, 0.12), wedge(0.72, 0.0, 0.68, 1.0, 0.12)], SHADE)
    sleeve(s.part, np.array([0.446, 0.443, 0.452, 0.480, 0.496, 0.500, 0.490]), [0.020, 0.030, 0.034, 0.038, 0.041, 0.034, 0.002], c, cap=False)
    s.part.mirror(m)


def fox(s):
    """The fur: a thick roll that lies on both shoulders, open before, under rows of soft pointed locks."""
    open_ = 26
    b = np.linspace(open_, 360 - open_, 45)

    def middle(b):
        b = np.asarray(b, float)
        near = np.minimum(b, 360 - b)
        r = 0.116 + 0.006 * np.sin(near * D)
        x, z = ring(b * D, r * 1.20, r * 0.92, r * 0.90, 2.0)
        y = 1.384 - 0.050 * smooth(85, 20, near) - 0.006 * smooth(110, 180, near)
        return np.stack([x, y, z - 0.012], -1)

    path = middle(b)
    fat = 0.047 * smooth(open_ - 14, open_ + 14, np.minimum(b, 360 - b)) + 0.004
    fat = fat * (1 - 0.48 * smooth(105, 142, np.minimum(b, 360 - b)))  # flat behind: her hair falls over it
    s.part.tube(path, fat, s.plain(FUR[2]), "chest", sides=10, up=(0, 1, 0))
    looks = []
    for c in FUR:
        p = s.patch(90, 260, c)
        tone(p, [[(0, 0.35), (0.30, 0.35), (0.50, 1), (0, 1)]], (0.82, 0.84, 0.90))
        looks.append(p)
    rng = np.random.default_rng(12)
    h = styles.Hair.__new__(styles.Hair)
    h.part, h.ring, h.round, h.skins = s.part, -9.0, 0.0, looks
    # Round the roll from inside over the top to the outer edge below: `c` is the angle about its middle.
    for row, (c, long) in enumerate(((150, 60), (112, 62), (72, 66), (34, 66), (-4, 60))):
        n = 34
        for k in range(n):
            at = open_ + 3 + (k + 0.5 * (row % 2) + rng.uniform(-0.2, 0.2)) / n * (354 - 2 * open_)
            at = float(np.clip(at, open_ + 2, 358 - open_))
            steps = np.linspace(0, 1, 5)
            along = at + rng.uniform(-5, 5) * steps + (6 if at < 180 else -6) * -steps
            mid = middle(along)
            out = unit((mid - [0, 0, -0.012]) * [1, 0, 1])
            size = float(np.interp(at, b, fat))
            ang = (c + rng.uniform(-8, 8) - long * rng.uniform(0.85, 1.2) * steps) * D
            away = out * np.cos(ang)[:, None] + np.array([0, 1.0, 0]) * np.sin(ang)[:, None]
            q = mid + away * (size + 0.003 + 0.020 * rng.uniform(0.5, 1.3) * steps**2)[:, None]
            first = len(s.part.chunks)
            h.blade(q, rng.uniform(0.013, 0.019) * (0.55 + 0.45 * size / 0.051), raw=True, up=spline(away, 9), weights="chest", root=0.55, belly=0.35, tip=0.02, thick=0.42, cup=0.25, skin=(k + row) % 3 if row < 4 else 1, n=9, sides=5, fine=1.3, straight=(0.0, 1.0))
            ch = s.part.chunks[first]
            ch[1] = unit(ch[1] * 0.20 + np.repeat(np.vstack([away[:1], spline(away, 9), away[-1:]]), 6, 0) * 0.9)
            ch[5] = np.asarray(ch[5]) * (0.45 if row == 4 else 0.15)
    # A silver chain holds its two ends together, and carries a crystal.
    silver = s.plain(SILVER, "metal")
    ends = [middle(v) + [0, 0.004, 0.052] for v in (360 - open_ - 6, open_ + 6)]
    for e in ends:
        s.part.blob(e, (0.015, 0.015, 0.009), silver, "chest", n=8)
    mid = (ends[0] + ends[1]) / 2 + [0, -0.045, 0.014]
    s.part.tube(spline([ends[0], (ends[0] + mid) / 2 + [0, -0.008, 0.006], mid, (ends[1] + mid) / 2 + [0, -0.008, 0.006], ends[1]], 13), 0.0040, silver, "chest", sides=6)
    c = mid + [0, -0.028, 0.004]
    s.part.blob(mid + [0, -0.002, 0], (0.010, 0.008, 0.008), silver, "chest", n=6)
    face = s.patch(100, 100, CRYSTAL)
    face.poly([(0, 0), (0.42, 0), (0.30, 1), (0, 1)], "#6fa9c6").poly([(0.62, 0.1), (0.78, 0.1), (0.70, 0.8)], "#dff2f8")
    v = np.array([[0, 0.027, 0], [0, 0.010, 0], [0, -0.010, 0], [0, -0.036, 0]])
    b6 = np.linspace(0, TAU, 7)
    q = np.stack([c + vi + ri * np.stack([np.sin(b6), b6 * 0, np.cos(b6) * 0.8], -1) for vi, ri in zip(v, (0.0005, 0.016, 0.014, 0.0005))])
    s.part.grid(q, face, "chest", away=c)


def lower(s):
    legwear.slim(s, NAVY, 0.430)
    legwear.each(s, legwear.footwear, SNOW, 0.415, off=0.006, sole="#4a5260", heel=0.034, peak=0.030, garters=(0.170,), strap=NAVY, clasp=s.plain("#c3ccd8", "metal"), cap=SNOW_DARK, counter=SNOW_DARK, cuff=(SNOW_DARK, 0.030), thread="#7d8799")


def outfit():
    from pack import Entry

    s = Suit("outfit:isolde")
    s.low = s.drops(WAIST, 0.085, (0.70, 0.15), (0.70, -0.16), 0.335, 60, shins=(0, 45))
    lower(s)
    tunic(s)
    coat(s)
    arms(s)
    fox(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# How she wears it, from the crown down: height, how far it goes round to each side of the middle of her back in degrees, and off the head.
DOME = curve([14, 19, 23, 27, 31, 34.6, 37.6, 39.8, 41.2, 41.9], [[76, 4.6], [92, 4.6], [108, 4.5], [122, 4.4], [128, 4.2], [138, 3.9], [180, 3.4], [180, 2.7], [180, 1.9], [180, 1.2]])
# From there it hangs free: height, half its breadth, how far behind her its middle lies, how far behind her its sides.
LONG = curve([0.90, 1.05, 1.20, 1.32, 1.40, 1.46, 1.51, 1.56], [[0.088, 0.186, 0.150], [0.098, 0.190, 0.150], [0.107, 0.193, 0.146], [0.111, 0.191, 0.138], [0.111, 0.182, 0.118], [0.107, 0.165, 0.082], [0.103, 0.149, 0.040], [0.101, 0.137, 0.008]])
STRANDS = (0, 0.13, 0.31, 0.45, 0.63, 0.77, 0.90, 1)  # where one broad strand ends and the next begins, across her back


def mane(h, turn, off, end, notch, rows, per, more=0):
    """
    All her hair behind as one surface: a smooth dome from the crown, then one long line down. Towards the ends it parts into a few broad strands.
    `turn`: how far those are shifted, `off`: how far out it lies, `end(c)`: how low it reaches at `c`, -1 her right and 1 her left,
    `notch`: how high the strands part, `more`: by how many degrees it goes further forward beside the neck.
    """
    cuts = np.clip(np.array(STRANDS) + turn * np.sin(np.pi * np.array(STRANDS)), 0, 1) * 2 - 1
    c = np.concatenate([np.linspace(a, b, per, endpoint=False) for a, b in zip(cuts[:-1], cuts[1:])] + [[1.0]])
    k = np.minimum(np.searchsorted(cuts, c, side="right") - 1, len(cuts) - 2)
    x = (c - cuts[k]) / (cuts[k + 1] - cuts[k])  # across its own strand
    ridge = np.sin(np.pi * x) ** 0.6
    out = []
    hang = lambda y, b, lift: np.stack(np.broadcast_arrays((LONG(y)[0] + lift) * np.sin(b), y, -(LONG(y)[2] + (LONG(y)[1] - LONG(y)[2]) * np.cos(b)) - lift * np.cos(b)), -1)
    top = h.skin(0, 41.9, 1.2)[0]
    out.append(np.repeat(np.array([[0, top[1] + 0.0004, h.skin(np.array([0, 180]), 41.9, 1.2)[0][:, 2].mean()]]), len(c), 0))
    for y in (41.9, 41.3, 40.3, 38.9, 37.0, 34.8, 32.2, 29.4, 26.6, 23.8, 21.0, 18.2, 15.4):
        b, o = DOME(y)
        b = min(180, b + more * float(smooth(30, 20, y)))
        on = h.skin(180 - c * b, y, o + off / U)[0]
        # From the back of the head on it goes over into the fall, without following the skull in to the neck.
        free = float(smooth(24, 13, y))
        out.append(on * (1 - free) + hang(CHIN + y * U, c * min(b, 91.0) * D, off) * free)
    first = out[-1][:, 1].mean()
    low = end(c) + notch * (1 - np.sin(np.pi * x) ** 0.75) * (0.75 + 0.5 * np.sin(k * 2.4) ** 2)
    for t in np.linspace(0, 1, rows + 1)[1:]:
        y = first + (low - first) * t
        half, deep, side = np.moveaxis(LONG(y), -1, 0)
        b = c * (76 + 4 * smooth(0, 0.35, t) + more * smooth(0.25, 0, t)) * D
        lift = off + 0.0060 * smooth(0.12, 0.75, t) * (ridge - 0.45) - 0.010 * smooth(0.90, 1.0, t)
        out.append(np.stack([(half + lift) * np.sin(b), y, -(side + (deep - side) * np.cos(b)) - lift * np.cos(b)], -1))
    q = np.stack(out)
    # Where the dome goes over into the fall, nothing may bend.
    for _ in range(4):
        q[9:20] = 0.5 * q[9:20] + 0.25 * (q[8:19] + q[10:21])
    return q, cuts


def hair():
    """
    Never cut, only combed: straight, heavy and smooth, to the small of her back. Parted a little to her left, it opens over the high brow
    like a curtain; before each ear hangs a straight lock, cut level at the chin.
    """
    h = Locks("hair:isolde", planes.refined(), 9, base=199)
    at = lambda a, y, o: h.skin(a, y, o)[0]
    close = 2 if styles.CLOSE else 1
    # The scalp under all roots.
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 9))
    rim = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33.6, 31.6, 27, 22, 15, 7, 4.6, 3.4])
    h.part.grid(h.skin(aa, 41.4 * (1 - k) + rim * k, 1.3 - 0.9 * (k > 0.99))[0], h.picture(60, 60, base=182), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])

    # Three chains behind, side by side, and every place shares their weights across: it follows her as one sheet, not lock by lock.
    chains = [h.chain(f"back{i}", np.array([[x, y, z] for y, z in ((1.515, -0.125), (1.430, -0.160), (1.310, -0.182), (1.190, -0.186), (1.070, -0.184), (0.950, -0.180))]), stiff=5.0, gravity=0.35, drag=0.5, radius=0.03) for i, x in enumerate((-0.072, 0.0, 0.072))]

    def sheet(v):
        c = np.clip(v[:, 0] / 0.080, -1, 1)
        out = {}
        for w, share in zip(chains, (np.clip(-c, 0, 1), 1 - np.abs(c), np.clip(c, 0, 1))):
            for bone, x in w(v).items():
                out[bone] = out.get(bone, 0) + x * share
        # Four bones a place at most: the strongest.
        names, m = list(out), np.stack(list(out.values()))
        m = m * (m >= np.sort(m, 0)[-4])
        m /= np.maximum(m.sum(0), 1e-9)
        return {n: m[i] for i, n in enumerate(names)}

    # Behind, in two layers: the lower one is darker, longer, and shows between the strands of the upper one.
    for turn, off, end, notch, base, lit in ((0.055, -0.006, lambda c: 0.955 + 0.105 * np.abs(c) ** 2.2, 0.070, 160, False), (0.0, 0.0, lambda c: 0.980 + 0.105 * np.abs(c) ** 2.2, 0.120, 199, True)):
        q, cuts = mane(h, turn, off, end, notch, 18 * close, (7, 10)[close - 1], 0 if lit else 11)
        h.base = base
        mid = q[:, q.shape[1] // 2]
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))])
        vs = long / long[-1]
        rng = np.random.default_rng(5)
        # Between two strands a line that gets stronger towards the ends; on each strand one or two fine ones.
        ways = [([(1 + c, a), (1 + c, 0.75), (1 + c, 0.99)], 4.5, 0.62) for c in cuts[1:-1] for a in [rng.uniform(0.36, 0.52)]]
        for a, b in zip(cuts[:-1], cuts[1:]):
            for w in (0.40, 0.64)[: 1 + (b - a > 0.3)]:
                x0 = 1 + a + (b - a) * (w + rng.uniform(-0.06, 0.06))
                ways.append(([(x0, rng.uniform(0.50, 0.70)), (x0, 0.85), (1 + a + (b - a) * (0.5 + (w - 0.5) * 0.4), rng.uniform(0.93, 0.98))], 2.6, 0.80))
        # A few that run down all the way, over the dome too.
        ways += [([(c, 0.10 + 0.05 * (i % 2)), (c, 0.30), (c, 0.62)], 2.4, 0.80) for i, c in enumerate((0.40, 0.66, 0.88, 1.21, 1.45, 1.67))]
        lights = [z for a, b in ((0.30, 0.62), (0.70, 1.16), (1.24, 1.72)) for z in h.torn(0.150 + rng.uniform(-0.004, 0.004), 0.020, a, b, 5)] if lit else ()
        p = h.picture(900, 900, lines=ways, lights=lights)
        inside = h.picture(60, 60, base=146)
        # Its own v for each row: the dome has many short ones.
        first = len(h.part.chunks)
        h.part.sheet(q, 0.004, p, sheet, (0, 0, SHOWS, 1), lining_patch=inside, away=np.stack([mid[:, 0] * 0, np.minimum(q[..., 1].mean(1), CHIN + 0.14), mid[:, 0] * 0], 1), as_one=True)
        chunk = h.part.chunks[first]
        chunk[2][1][:, 1] = np.repeat(vs, q.shape[1])
        h._light(chunk)

    # Before each ear a lock of four strands, no two as broad; they bend a little towards the chin and are cut level, though not to a hair.
    h.base = 199
    for m, end in ((-1, 1.412), (1, 1.428)):
        side = lambda v, m=m: np.asarray(v, float) * [m, 1, 1]
        w = h.chain(f"fore{(m + 1) // 2}", [side([0.100, 1.555, 0.040]), side([0.098, 1.485, 0.046]), side([0.090, end, 0.052])], stiff=5.0, gravity=0.3, drag=0.5, radius=0.012)
        for a, out, back, wide, up_, tip, light in (
            (11, 0.0000, -0.020, 0.0150, 0.004, 0.42, None),
            (4, 0.0020, -0.007, 0.0135, -0.004, 0.50, (0.40, 0.04)),
            (-3, 0.0035, 0.007, 0.0115, 0.002, 0.45, (0.42, 0.04)),
            (-8, 0.0030, 0.016, 0.0060, 0.013, 0.12, None),
        ):
            low = [side([0.1000 + out, 1.515, 0.040 + back]), side([0.0995 + out, 1.480, 0.043 + back]), side([0.0960 + out, 1.448, 0.048 + 0.90 * back]), side([0.0880 + out, end + up_, 0.054 + 0.72 * back])]
            way = np.stack([at((46 + a) * m, 39.6, 2.6), at((60 + a) * m, 34.6, 4.0), at((68 + a) * m, 28, 4.6), at((73 + a) * m, 21, 4.8), *low])
            up = unit(way * [1, 0, 1] + [0, 0, 0.02])
            up[0] = unit(up[0] + [0, 1.4, 0])
            h.skins = [h.painted(max(1.2, wide / 0.0075), 1, light, 0.6)]
            h.blade(way, wide, raw=True, up=spline(up, 26), weights=w, n=26, root=0.50, belly=0.55, tip=tip, thick=0.42, cup=0.16, fine=2.6, straight=(0, 1), sides=8)

    # The curtain: broad and calm, two to each side, a narrow one inside them; the high brow stays free between. Each comes out of the parting.
    root = dict(front=True, whorl=False, root=0.62, belly=0.42, bulge=0.7)
    for path, wide, lines, light in [
        ([(3.4, 39.8, 1.9), (-1.6, 37.6, 3.4), (-8.6, 33.4, 4.3), (-14.0, 27.6, 4.6), (-17.0, 20.6, 4.5), (-17.9, 13.4, 4.1)], 3.0, 2, (0.40, 0.045)),
        ([(3.6, 39.2, 2.0), (-0.4, 36.6, 3.6), (-5.6, 32.4, 4.6), (-10.6, 27.4, 4.7), (-14.2, 21.8, 4.1)], 2.6, 1, (0.43, 0.045)),
        ([(3.8, 38.4, 2.1), (1.2, 35.6, 3.8), (-2.4, 32.0, 4.6), (-6.4, 28.6, 4.3), (-10.0, 25.4, 3.5)], 1.8, 1, None),
        ([(4.4, 39.8, 1.9), (9.0, 37.4, 3.4), (13.8, 32.6, 4.4), (16.8, 26.4, 4.6), (17.9, 19.6, 4.4), (17.9, 13.8, 4.0)], 2.9, 2, (0.40, 0.045)),
        ([(4.4, 39.2, 2.0), (7.4, 36.4, 3.6), (11.0, 31.8, 4.6), (14.0, 26.8, 4.4), (15.8, 22.0, 3.8)], 2.4, 1, (0.43, 0.045)),
        ([(4.4, 38.4, 2.1), (6.4, 35.2, 3.8), (9.2, 30.8, 4.3), (11.8, 27.0, 4.1), (13.4, 23.8, 3.5)], 2.2, 1, None),
        ([(4.2, 37.6, 2.2), (5.0, 34.6, 3.7), (6.6, 31.2, 4.1), (8.6, 27.8, 3.4)], 1.4, 1, None),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), **root)
    # One fine strand has come loose from it and falls beside the nose.
    h.lock([(3.6, 38.0, 2.8), (2.6, 35.0, 4.1), (0.8, 30.6, 4.9), (-0.8, 25.8, 4.4), (-1.6, 21.6, 3.4)], 0.75, h.painted(1.2, 0, None, 0.6), front=True, belly=0.5, whorl=False)
    return h
