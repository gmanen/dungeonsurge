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
from hair import Hair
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
JAW = planes.under_chin(planes.refined)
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
        x, z = ring(b * D, r * 1.20, r * 0.92, r * 1.02, 2.0)
        y = 1.384 - 0.050 * smooth(85, 20, near) - 0.006 * smooth(110, 180, near)
        return np.stack([x, y, z - 0.012], -1)

    path = middle(b)
    fat = 0.047 * smooth(open_ - 14, open_ + 14, np.minimum(b, 360 - b)) + 0.004
    s.part.tube(path, fat, s.plain(FUR[2]), "chest", sides=10, up=(0, 1, 0))
    looks = []
    for c in FUR:
        p = s.patch(90, 260, c)
        tone(p, [[(0, 0.35), (0.30, 0.35), (0.50, 1), (0, 1)]], (0.82, 0.84, 0.90))
        looks.append(p)
    rng = np.random.default_rng(12)
    h = Hair.__new__(Hair)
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


def falls(b, y, off=0.0):
    """Where her hair hangs behind, over the fur and then straight down: `b` degrees from the middle of her back."""
    b = np.asarray(b, float) * D
    y = np.asarray(y, float)
    over = 0.040 * np.exp(-(((y - 1.385) / 0.085) ** 2))  # it lies on the fur, and sinks in again under it
    return np.stack(np.broadcast_arrays(0.121 * np.sin(b), y, -(0.100 + over + off) - 0.082 * np.cos(b)), -1)


def hair():
    """
    Never cut, only combed: straight, heavy and smooth, to the small of her back. Parted a little to her left, it opens over the high brow
    like a curtain; before each ear hangs one straight lock, cut level at the chin.
    """
    h = Locks("hair:isolde", planes.refined(), 9, base=199)
    at = lambda a, y, o: h.skin(a, y, o)[0]
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 11))
    rim = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33.6, 31.6, 27, 22, 15, 7, 4.6, 3.4])
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + rim * k, 1.5 - 1.1 * (k > 0.99))[0], h.picture(60, 60, base=182), "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])

    # Three chains behind, side by side, and every place shares their weights across: it follows her as one sheet, not lock by lock.
    chains = [h.chain(f"back{i}", np.stack([at(180 + 0.6 * b, 9, 6.5), *(falls(b, y, 0.012) for y in (1.400, 1.290, 1.170, 1.050, 0.950))]), stiff=5.0, gravity=0.35, drag=0.5, radius=0.03) for i, b in enumerate((-42, 0, 42))]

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

    def fall(a, end, wide, lines, light, off, base, tip=0.03, dark=0.7, head=None, b=None):
        """One lock from the crown down her back; or from elsewhere on her head, `head`, to `b` degrees from the middle of her back."""
        h.base = base
        if head is None:
            b = (180 - a) * 0.80
            head = [at(180 - b * 1.2, 41, 1.6 + 0.3 * off), at(a, 34, 2.4 + 0.6 * off), at(a, 25, 3.3 + 0.7 * off), at(a, 15, 5.0 + 0.8 * off)]
        way = np.stack([*head, *(falls(b, y, 0.010 + 0.0036 * off) for y in np.linspace(1.425, end, 7))])
        way = spline(way, 24)
        for _ in range(6):
            way[9:-1] = 0.5 * way[9:-1] + 0.25 * (way[8:-2] + way[10:])
        up = unit(way * [1, 0, 1] + [0, 0, 0.004])
        up[0] = unit(up[0] + [0, 1.6, 0])
        h.skins = [h.painted(wide / 0.0085, lines, light, dark)]
        h.blade(way, wide, raw=True, up=spline(up, 40), weights=sheet, n=44, root=0.62, belly=0.50, tip=tip, thick=0.24, cup=0.20, fine=4.0, straight=(0, 1), sides=9)

    # Its inside, in shade, so that nobody looks through between the locks.
    b = np.linspace(-62, 62, 15)
    inside = np.stack([at(180 - b, v, o) for v, o in ((14, 2.0), (8, 3.4))] + [falls(b * 0.95, y, -0.010) for y in np.linspace(1.400, 1.060, 9)])
    h.part.sheet(inside, 0.003, h.picture(60, 60, base=150), sheet, away=np.stack([inside[:, 0, 0] * 0, inside[..., 1].mean(1), inside[:, 0, 0] * 0], 1))
    for a, end in ((112, 1.130), (130, 1.060), (150, 1.010), (170, 0.985), (190, 0.980), (210, 1.005), (230, 1.050), (248, 1.120)):
        fall(a, end, 0.036, 1, None, 0.0, 174)
    for a, end, wide, light, lines in ((116, 1.100, 0.040, (0.17, 0.026), 2), (139, 1.030, 0.042, (0.165, 0.028), 1), (162, 0.975, 0.043, (0.165, 0.028), 2), (184, 0.955, 0.043, (0.165, 0.028), 1), (206, 0.985, 0.042, (0.165, 0.028), 2), (227, 1.045, 0.041, (0.17, 0.026), 1), (246, 1.110, 0.038, None, 2)):
        fall(a, end, wide, lines, light, 1.2 + 0.5 * (lines - 1), 199)
    # From the temples back over the top of the ears, which stay free under them.
    for m in (-1, 1):
        for q, b, end, wide, light, lines, off in (
            (((74, 40.6, 1.6), (86, 34.5, 4.2), (98, 27.5, 5.0), (110, 20.0, 5.0), (122, 13.5, 5.6)), 58, 1.140, 0.034, (0.17, 0.028), 2, 2.4),
            (((48, 40.4, 1.6), (66, 35.0, 4.0), (82, 29.0, 5.2), (98, 22.6, 5.4), (113, 15.5, 6.0)), 65, 1.200, 0.026, (0.19, 0.028), 1, 3.4),
        ):
            fall(None, end, wide, lines, light, off, 199, head=[at(a * m, y, o) for a, y, o in q], b=-b * m)

    # Before each ear one that is cut level at the chin: the one straight line in her hair. On her right it is a little longer.
    h.base = 199
    for m, end in ((-1, 1.416), (1, 1.432)):
        side = lambda v, m=m: np.asarray(v, float) * [m, 1, 1]
        w = h.chain(f"fore{(m + 1) // 2}", [side([0.101, 1.555, 0.040]), side([0.100, 1.485, 0.043]), side([0.097, end, 0.046])], stiff=5.0, gravity=0.3, drag=0.5, radius=0.012)
        for da, out, back, wide, up_, light in ((9, 0.000, -0.012, 0.0165, 0.010, None), (0, 0.004, 0.0, 0.0205, 0.0, (0.40, 0.045))):
            way = np.stack([at((44 + da) * m, 40, 1.6), at((60 + da) * m, 34, 3.6), at((69 + da) * m, 26, 4.6), at((74 + da) * m, 18, 4.9), side([0.099 + out, 1.500, 0.042 + back]), side([0.099 + out, 1.460, 0.044 + back]), side([0.097 + out, end + up_, 0.046 + back])])
            up = unit(way * [1, 0, 1] + [0, 0, 0.02])
            up[0] = unit(up[0] + [0, 1.4, 0])
            h.skins = [h.painted(2.8, 1, light, 0.7)]
            h.blade(way, wide, raw=True, up=spline(up, 28), weights=w, n=28, root=0.55, belly=0.50, tip=0.86, thick=0.34, cup=0.2, fine=3.0, straight=(0, 1), sides=9)

    # The crown: the roots of all of them close over one small swell.
    top = float(h.skin(0, 41.6, 0)[0][1])
    a, e = np.meshgrid(np.linspace(0, TAU, 25), np.linspace(1.57, -0.55, 8))
    crown = h.picture(240, 100, lines=[([(c, 0.12), (c + 0.02, 0.45), (c + 0.05, 0.85)], 2, 0.75) for c in (0.15, 0.62, 1.10, 1.55)])
    wide = 10.5 * U * np.cos(e)
    h.part.grid(np.stack([wide * np.sin(a), top + 0.001 + 3.6 * U * np.sin(e), wide * np.cos(a) - 0.004], -1), crown, "head", (0, 0, SHOWS, 1), away=(0, CHIN + 0.12, 0))
    h._light(h.part.chunks[-1])
    h.part.chunks[-1][5] = 0.0  # no line round it: the locks rise out of it

    # The curtain: broad and calm, two to each side, a narrow one inside them; the high brow stays free between.
    for path, wide, lines, light in [
        ([(3, 41, 1.7), (-3.4, 37.6, 3.6), (-10.0, 32.6, 4.8), (-14.8, 26.4, 5.0), (-17.2, 19.4, 4.7), (-17.9, 11.6, 4.1)], 3.1, 2, (0.40, 0.045)),
        ([(3, 41, 1.7), (-1.2, 37.2, 3.7), (-6.4, 32.4, 4.7), (-11.0, 27.4, 4.6), (-14.4, 21.8, 4.0)], 2.6, 1, (0.43, 0.045)),
        ([(4, 41, 1.7), (0.8, 36.8, 3.6), (-2.6, 32.6, 4.4), (-6.4, 28.8, 4.2), (-10.0, 25.6, 3.4)], 1.7, 1, None),
        ([(6, 41, 1.7), (10.2, 37.2, 3.7), (14.2, 31.8, 4.8), (17.0, 25.4, 4.8), (17.9, 18.4, 4.4), (17.8, 12.6, 3.8)], 3.0, 2, (0.40, 0.045)),
        ([(5, 41, 1.7), (7.8, 36.8, 3.7), (11.2, 31.8, 4.6), (14.0, 26.8, 4.3), (15.8, 22.2, 3.6)], 2.2, 1, (0.43, 0.045)),
        ([(5, 41, 1.7), (6.6, 36.2, 3.6), (9.4, 31.0, 4.2), (11.8, 27.0, 4.1), (13.4, 23.6, 3.5)], 2.4, 1, (0.45, 0.04)),
        ([(5, 41, 1.6), (5.4, 36.0, 3.4), (6.6, 31.4, 4.0), (8.6, 27.6, 3.4)], 1.4, 1, None),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), front=True)
    # One fine strand has come loose from it and falls beside the nose.
    h.lock([(4, 41, 1.6), (3.0, 36.4, 3.9), (1.0, 31.4, 4.9), (-0.8, 26.0, 4.4), (-1.6, 21.6, 3.4)], 0.75, h.painted(1.2, 0, None, 0.6), front=True, belly=0.5)
    # At each temple one that covers the edge of the forehead.
    for m in (-1, 1):
        h.lock([(44, 38, 1.8), (54, 33.5, 4.4), (64, 28, 5.2), (70, 22, 4.8), (72, 17.0, 4.0)], 2.0, h.painted(2.0, 1), m, belly=0.45, cols=5, whorl=False)
    return h
