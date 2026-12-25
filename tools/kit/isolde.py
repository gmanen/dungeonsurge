"""Isolde, frost mage: calm, and a little cold.

Tall and slender, in an ice blue coat to the calves that stands open over midnight navy; a white fox lies round her
shoulders, held by a silver chain with one clear crystal. Long gloves, white boots, and very long straight pale hair.
"""

import math

import numpy as np

import relief
from body import CHIN, HEAD_Z, boot_point, hand, leg, leg_x, on_torso, ring, sleeve, trunk
from dorn import skins
from drawn import tone, under, wedge
from heads import head
from hair import Hair, scalp
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, Suit, boots, legs, stitches, weave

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
    return np.array([0.930, 1, 0.945]) * (1 - k) + np.array([0.990, 1, 1]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "woman")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 - 0.06 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.170, 0.170, 0.165, 0.150, 0.133, 0.116, 0.108, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    h = p[:, 1] - CHIN
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.425)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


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
    legs(s, NAVY, puff=0.004, low=0.16)
    boots(s, SNOW, top=0.470, wide=0.002, sole="#4a5260", rows=20, cuff=SNOW_DARK, cuff_drop=0.030)
    # A strap over each ankle, buckled outside.
    m = s.part.mark()
    b = np.linspace(-math.pi, math.pi, 33)
    y = 0.165 + 0.016 * np.cos(b)
    q = np.array([boot_point(a, h, 0.0085) for a, h in zip(b, y)])
    s.band(q, np.stack([q[:, 0] - leg_x(y), y * 0, q[:, 2]], 1), 0.013, 0.004, s.plain(NAVY), leg)
    s.part.mirror(m)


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


def past_jaw(h, points, width, **how):
    """A lock that hangs past the cheek and the jaw in one line. Its points are put where they have to be before her
    head is given its shape, so that the narrow jaw does not pull a kink into it."""
    h.blade(head(np.array(points), "woman"), width, raw=True, **how)
    chunk = h.part.chunks[-1]
    aim = chunk[0]
    p = aim * 1.0
    for _ in range(60):
        p = p + 0.6 * (aim - head(p, "woman"))
    assert np.abs(head(p, "woman") - aim).max() < 0.002
    chunk[0] = p


def hair():
    """Parted in the middle of nowhere special and simply left to grow: straight, heavy, to the small of her back."""
    h = Hair("hair:isolde", 9, ring=0.186, cap=0.78).cap(0.007, line=hairline).drawn(186, 4, lift=16)
    how = dict(root=0.45, belly=0.40, thick=0.26, cup=0.26, fine=2.2, sides=8)
    # Three chains behind, so that it follows her in one sheet, not strand by strand.
    fall = lambda x: np.array([[x * 0.55, CHIN + 0.080, -0.128], [x * 0.85, 1.440, -0.172], [x, 1.330, -0.196], [x * 1.05, 1.200, -0.196], [x * 1.08, 1.080, -0.198], [x * 1.05, 0.965, -0.206]])
    chains = {k: h.chain(k, fall(x), stiff=5.0, gravity=0.35, drag=0.5, radius=0.03) for k, x in (("right", -0.075), ("mid", 0.0), ("left", 0.075))}

    def weights(v):
        k = np.clip(v[:, 0] / 0.075, -1, 1)
        share = {"right": np.clip(-k, 0, 1), "mid": 1 - np.abs(k), "left": np.clip(k, 0, 1)}
        out = {}
        for name, w in chains.items():
            for bone, x in w(v).items():
                out[bone] = out.get(bone, 0) + x * share[name]
        # Four bones a point at most: the strongest.
        names = list(out)
        m = np.stack([out[n] for n in names])
        keep = m >= np.sort(m, 0)[-4]
        m = m * keep
        m /= np.maximum(m.sum(0), 1e-9)
        return {n: m[i] for i, n in enumerate(names)}

    def long_(a, end, w, skin, off=0.0, n=34):
        """From the crown down the back; `a` is where on the head it lies, `end` how low it reaches."""
        side = 180 - a if a > 0 else -180 - a  # how far from the middle of the back, in degrees
        x = np.sin(side * D) * 0.125
        x = np.sign(x) * min(abs(x), 0.112)
        z = -0.150 - 0.036 * math.cos(side * D) - off
        pts = [scalp(a * 0.80 if abs(a) < 150 else a, 0.2362, 0.004), scalp(a, 0.205, 0.018), scalp(a, 0.140, 0.023), scalp(a, 0.070, 0.030)]
        for y, k in ((1.440, 0.93), (1.340, 1.0), (1.200, 1.04), (1.080, 1.02), (end, 0.94)):
            if y > end + 0.02 or y == end:
                pts.append(np.array([x * k, y, z - 0.026 * smooth(1.47, 1.38, y)]))
        h.blade(pts, w, raw=True, weights=weights, skin=skin, n=n, **how)

    for i, (a, end) in enumerate(((180, 0.930), (158, 0.965), (-158, 0.950), (138, 0.990), (-138, 1.000), (120, 1.050), (-120, 1.040))):
        long_(a, end, 0.047, (0, 1, 2)[i % 3])
    for i, (a, end) in enumerate(((169, 1.010), (-169, 0.985), (148, 1.040), (-148, 1.020), (129, 1.09), (-129, 1.08))):
        long_(a, end, 0.030, (2, 0, 1)[i % 3], off=0.010, n=30)
    # Narrow ones that lie on the sheet, each with an end of its own.
    for i, (a, end) in enumerate(((172, 0.915), (-160, 0.940), (146, 0.985), (-134, 1.010))):
        long_(a, end, 0.0200, (1, 3, 0)[i % 3], off=0.017, n=26)
    # The sides, tucked behind the ears and carried back.
    for m in (-1, 1):
        for a0, a1, end, w, skin in ((62, 122, 1.200, 0.040, 2), (84, 116, 1.260, 0.040, 1), (36, 104, 1.330, 0.036, 1), (56, 110, 1.250, 0.034, 0)):
            pts = [scalp(m * a0 * 0.4, 0.2355, 0.004), scalp(m * a0, 0.205, 0.022), scalp(m * (a0 + a1) / 2, 0.160, 0.027), scalp(m * a1, 0.105, 0.030), scalp(m * (a1 + 14), 0.050, 0.034), np.array([m * 0.108, 1.440, -0.128]), np.array([m * 0.116, 1.370, -0.156]), np.array([m * 0.114, end, -0.170])]
            h.blade(pts, w, raw=True, weights=weights, skin=skin, n=30, **how)
    # Two long locks before the ears, down over the fur; the one on her right is the longer.
    for m, end, w in ((-1, 1.130, 0.021), (1, 1.215, 0.019)):
        way = np.array([[m * 0.094, CHIN + 0.050, 0.048], [m * 0.099, 1.440, 0.068], [m * 0.104, 1.360, 0.092], [m * 0.106, 1.270, 0.108], [m * 0.102, end, 0.106]])
        near = h.chain("fore" + ("L" if m > 0 else "R"), way, stiff=3.0, gravity=1.1, drag=0.6, radius=0.02)
        past_jaw(h, [scalp(m * 30, 0.226, 0.006), scalp(m * 56, 0.180, 0.026), scalp(m * 66, 0.120, 0.028), *way], w, weights=near, skin=1 if m > 0 else 0, n=34, **{**how, "thick": 0.36})
        past_jaw(h, [scalp(m * 40, 0.220, 0.006), scalp(m * 64, 0.170, 0.024), scalp(m * 72, 0.110, 0.030), *(way[:-1] + [m * 0.014, 0, -0.004]), way[-1] + [m * 0.020, 0.050, -0.006]], w * 0.6, weights=near, skin=2, n=30, **{**how, "thick": 0.36})
    # Parted a little to her left; it falls to both sides of the brow like a curtain.
    for a_, end, wd, bend, off, skin in ((-56, 0.090, 0.025, -8, 0.022, 1), (-36, 0.118, 0.026, -14, 0.025, 0), (-13, 0.142, 0.022, -14, 0.027, 2), (30, 0.132, 0.023, 14, 0.026, 1), (50, 0.098, 0.026, 10, 0.022, 0)):
        h.blade([(8 + (a_ - 8) * 0.35, 0.222, 0.008), (8 + (a_ - 8) * 0.80, 0.208, 0.026), (a_, 0.176, 0.030), (a_ + bend * 0.8, end + 0.018, 0.027), (a_ + bend * 1.9, end, off)], wd, n=24, root=0.38, belly=0.46, thick=0.24, cup=0.32, skin=skin, fine=1.6)
    # Over the parting: short ones that rise from it and turn to both sides past the edge of the scalp, which would show as a band.
    for a_, long, wd, bend, skin in ((-9, 0.026, 0.0135, -10, 2), (-1, 0.017, 0.0120, -7, 0), (6, 0.024, 0.0100, -3, 3), (12, 0.018, 0.0115, 6, 1), (20, 0.027, 0.0135, 9, 2)):
        low = float(hairline(abs(a_)))
        h.blade([(8 + (a_ - 8) * 0.25, 0.226, 0.007), (8 + (a_ - 8) * 0.65, 0.212, 0.018), (a_, low + 0.010, 0.020), (a_ + bend, low - long, 0.011)], wd, n=16, root=0.60, belly=0.50, thick=0.30, cup=0.22, skin=skin, fine=1.3, sides=6)
    # Narrow ones between them.
    for a_, end, wd, bend, skin in ((-46, 0.104, 0.0100, -12, 3), (-24, 0.136, 0.0095, -14, 3), (40, 0.120, 0.0100, 13, 3)):
        h.blade([(8 + (a_ - 8) * 0.40, 0.221, 0.013), (8 + (a_ - 8) * 0.82, 0.207, 0.033), (a_, 0.175, 0.037), (a_ + bend * 0.8, end + 0.018, 0.033), (a_ + bend * 1.8, end, 0.028)], wd, n=20, root=0.35, belly=0.46, thick=0.32, cup=0.25, skin=skin, fine=1.5, sides=6)
    h.points(most=0.028).loose([
        ([(-30, 0.200, 0.038), (-62, 0.150, 0.042), (-78, 0.090, 0.040), (-80, 0.030, 0.040)], 0.9),
        ([(40, 0.200, 0.038), (68, 0.146, 0.042), (80, 0.086, 0.040), (84, 0.022, 0.042)], 0.9),
    ], past="woman")
    return h
