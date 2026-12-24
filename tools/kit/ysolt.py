"""Dame Ysolt, knight with the hammer: she has never waited for a gate to be opened.

A quilted coat in stone grey, its lozenges as large as a hand, over mail; one copper plate on the arm that swings, on a
strap over her breast that also carries the hammer behind her. Wine brown hair, loose and heavy, over her left shoulder.
"""

import math

import numpy as np

import hale
import relief
from body import CHIN, HEAD_Z, boot_point, leg, leg_point, leg_x, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under
from hair import Hair, scalp
from heads import head
from mesh import METALS, TAU, curve, smooth, spline, unit
from outfits import D, Suit, boots, gloves, legs, weave

STONE, STONE_DARK, SEAM = "#918b82", "#68625c", "#5f5952"
COPPER, COPPER_LOW, COPPER_PALE = "#8d5b44", "#7c4e3a", "#b08468"
METALS.update((COPPER, COPPER_LOW, COPPER_PALE))
HIDE, HIDE_DARK, TROUSERS, BOOT, CUFF = "#57402f", "#3b2a21", "#413129", "#2c2728", "#383133"
THREAD = "#8f7a5c"
HEM, MAIL = "#5a544f", "#7d8186"
METALS.add(MAIL)
SHADE, INK = (0.76, 0.73, 0.78), (0.50, 0.46, 0.50)
BELT = 1.045
LEG, UP = 1.030, 0.95 * 0.030


# How far her coat stands off her: her hair lies on it, not in it (`COLLIDERS` in pack.py).
NECK = True  # drawn, because the collar is open
PADDING = [
    *(("chest", (0.08 * m, 0.20, 0.035), (0.07 * m, 0.02, 0.045), 0.095) for m in (1, -1)),
    *(("chest", (0.06 * m, 0.20, -0.060), (0.055 * m, 0.0, -0.045), 0.084) for m in (1, -1)),
    *(("chest", (0.120 * m, 0.19, 0.022), (0.110 * m, 0.04, 0.022), 0.088) for m in (1, -1)),
    ("chest", (0.125, 0.195, -0.012), (-0.125, 0.195, -0.012), 0.086),
    ("leftUpperArm", (0.01, 0, 0), (0.20, 0, 0), 0.080),
    ("rightUpperArm", (-0.01, 0, 0), (-0.20, 0, 0), 0.080),
]


# --- her build: tall and strong -------------------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.10, 1.30, y)[..., None]
    return (np.array([1.07, 1, 1.08]) + chest * np.array([1, 0, 0.3])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "woman")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 + 0.05 * np.exp(-(((y - 1.468) / 0.015) ** 2)) * smooth(-0.03, 0.04, p[..., 2]) * (y > 1.4465)
        p[..., 0] *= 1 + 0.06 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.152, 0.152, 0.150, 0.142, 0.126, 0.112, 0.108, 0.06, 0.032, 0.024])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.33)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- the coat -------------------------------------------------------------------------------------------------------------


def cloth(s, w, h, seed, across, down):
    p = s.patch(w, h, STONE)
    weave(p, seed, 0.012)
    return relief.quilted(p, across, down, 0.66)


# Where the strap lies on the coat, before and behind: the padding is pressed flat there.
STRAPS = (((-52, 1.378), (-32, 1.290), (0, 1.190), (32, 1.100), (48, 1.055)), ((-128, 1.378), (-150, 1.290), (-184, 1.190), (-222, 1.100), (-238, 1.055)))


def pressed(a, y):
    """0 under the strap and the belt, 1 away from them. `a` in degrees."""
    gap = np.full(np.broadcast(a, y).shape, 9.0)
    for way in STRAPS:
        for at, h in spline(np.array(way, float) * [1, 100], 40) / [1, 100]:
            turned = (a - at + 180) % 360 - 180
            gap = np.minimum(gap, np.hypot(turned * D * 0.15, y - h))
    return smooth(0.018, 0.050, gap) * smooth(BELT + 0.028, BELT + 0.065, y)


def shirt(s):
    """Mail to the wrist, under the coat: only the lower arms show."""
    m = s.part.mark()
    p = relief.mail(s.patch(620, 660, MAIL), 22, 28, 0.42)
    x = np.linspace(0.300, 0.500, 20)
    off = np.interp(x, [0.30, 0.36, 0.46, 0.50], [0.013, 0.014, 0.017, 0.012])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0024 * np.sin(xx * 80 + 2 * np.cos(a)) * smooth(0.28, 0.34, xx), cap=False)
    s.part.mirror(m)


def coat(s):
    p = cloth(s, 1200, 465, 7, 10, 3.875)
    hi = lambda a: 1.404 - 0.024 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    lo = BELT - 0.02

    def off(a, t):
        y = hi(a) + (lo - hi(a)) * t
        full = 0.0150 * relief.puff((a + 180) / 360, t, 10, 3.875) * pressed(a, y) * smooth(0, 0.08, t)
        # The two fronts meet in a cleft.
        full = full * (0.25 + 0.75 * smooth(0, 7, np.abs(a)))
        return 0.0175 + full + 0.013 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.38) / 0.27) ** 2)) + 0.004 * smooth(0.8, 1, t)

    s.wrap(lo, hi, off, p, rows=32, cols=81)
    relief.cushions(s.part.chunks[-1], 10, 3.875, loop=True)
    # One front lies over the other, bound with a cord, and closes with copper studs.
    y = np.linspace(1.392, BELT + 0.02, 24)
    s.part.tube([on_torso(2.2 * D, h, 0.0215 + 0.013 * np.exp(-((((1.404 - h) / 0.379 - 0.38) / 0.27) ** 2)))[0] for h in y], 0.0062, s.plain(HEM), trunk, sides=7)
    for h in (1.375, 1.318, 1.150, 1.093):
        at, f = on_torso(-3.0 * D, h, 0.0235 + 0.013 * np.exp(-((((1.404 - h) / 0.379 - 0.38) / 0.27) ** 2)))
        s.knob(at, f, 0.0095, s.plain(COPPER_PALE, "metal"), trunk)
    # The collar: stuffed in upright rolls, a cord along its top.
    c = s.patch(620, 130, STONE)
    weave(c, 8, 0.012)
    c.emboss(lambda u, v: 2.6 * np.abs(np.sin(np.pi * 16 * u)) ** 0.6 - 1.3)
    c.shade(lambda u, v: 1 - 0.34 * smooth(0.10, 0.03, np.abs(16 * u - np.round(16 * u))))
    s.collar(c, 1.378, 1.446, 0.092, 0.082, gap=20, thick=0.013, flare=0.010, lining=s.plain(STONE_DARK))
    # Sleeves to the elbow, wide; the mail comes out of them.
    m = s.part.mark()
    p = cloth(s, 520, 455, 9, 4, 3.5)
    x = np.linspace(0.148, 0.372, 29)
    base = np.interp(x, [0.148, 0.24, 0.33, 0.372], [0.015, 0.024, 0.030, 0.036])
    hang_ = lambda a, xx: 0.004 * np.cos(3 * a + 0.6) * smooth(0.26, 0.37, xx)
    full = lambda a, xx: hang_(a, xx) + 0.0150 * relief.puff((a / np.pi + 1) / 2, (xx - 0.148) / 0.224, 4, 3.5)
    sleeve(s.part, x, base, p, cols=33, push=full, drop=0.012 * smooth(0.26, 0.372, x))
    relief.cushions(s.part.chunks[-1], 4, 3.5, loop=True)
    xi = np.array([0.372, 0.350, 0.320])
    end = sleeve(s.part, xi, [0.036, 0.028, 0.008], s.plain(STONE_DARK), cols=33, push=hang_, drop=0.012 * smooth(0.26, 0.372, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.rim(end[0], 0.0075, s.plain(HEM), c[4])
    s.part.mirror(m)


def flap(s, lo, hi, seed, folds):
    a, t = np.linspace(lo, hi, 51), np.linspace(0, 1, 31)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = 0.375 * tt
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.168, 0.174, 0.176])(d) + 0.024 + 0.130 * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + 0.024 + 0.140 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + 0.024 + 0.170 * d
    lift = 0.017 * relief.puff((k + 1) / 2, tt, 5, 3) * smooth(0.04, 0.16, tt)
    for f in folds:
        lift = lift - 0.012 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.12) ** 2))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    p = cloth(s, 800, 480, seed, 5, 3)
    tone(p, [under(0.11, 0.012, 4)], SHADE)
    g = np.stack([x, BELT + 0.004 - d, z], -1)
    if seed == 11:  # torn once on a gate, and mended with what there was
        relief.mended(p, [(0.07, 0.56), (0.235, 0.53), (0.25, 0.79), (0.085, 0.82)], HIDE, THREAD)
    s.part.sheet(g, 0.010, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(STONE_DARK))
    relief.cushions(s.part.chunks[-3], 5, 3)
    # Bound in a darker cord down both edges and along the hem.
    edge = np.vstack([g[:, 0], g[-1, 1:-1], g[::-1, -1]])
    s.part.tube(edge - unit(edge * [1, 0, 1]) * 0.004, 0.0085, s.plain(HEM), s.low, sides=7)


# --- copper and leather ---------------------------------------------------------------------------------------------------


def beaten(p):
    """Copper, hammered by hand: dents, and a line cut along the edge."""
    p.poly([(0, 0), (1, 0), (1, 0.03), (0, 0.03)], COPPER_LOW)
    rng = np.random.default_rng(p.w)
    at = [(rng.uniform(0.08, 0.92), rng.uniform(0.10, 0.84), rng.uniform(0.022, 0.034)) for _ in range(13)]
    relief.dents(p, at, 1.5)
    tall = 0.045 * p.w / p.h
    p.rect(0, 1 - tall * 0.9, 1, 1, COPPER_LOW)
    line = lambda u, v: np.minimum(np.minimum(np.abs(u - 0.045), np.abs(u - 0.955)), np.abs(v - 1 + tall * 1.6) * p.h / p.w)
    p.emboss(lambda u, v: -1.6 * np.exp(-((line(u, v) / 0.007) ** 2)))
    return p.shade(lambda u, v: 1 - 0.45 * smooth(0.008, 0.003, line(u, v)))


def shoulder(s):
    m = s.part.mark()
    under = beaten(s.patch(600, 240, COPPER))
    relief.studs(under, [(u, 0.70) for u in (0.12, 0.25, 0.38, 0.62, 0.75, 0.88)], 0.013, 2.4, COPPER_PALE)
    hale.plate(s, under, 0.122, 66, 108, 64, flare=0.14, seed=3.0, follow=55, edge=COPPER_PALE)
    p = beaten(s.patch(900, 560, COPPER))
    # A ridge hammered up on each side of its crease, and one line cut along the edge.
    relief.fluted(p, [[(0.39, 0.80), (0.42, 0.28)], [(0.61, 0.80), (0.58, 0.28)]], 0.022, 3.0)
    relief.engraved(p, [[(0.075, 0.79), (0.925, 0.79)]], 6 / p.w, 1.5, 0.6)
    points, centre = hale.plate(s, p, 0.146, -26, 72, 70, point=9, seed=5.0, off=(0.0, -0.014, 0.0), edge=COPPER_PALE)
    hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    hale.only(s, m, right=True)


def strap(s):
    """From under the plate over the breast to the left hip, up again behind; there a loop, and on it the hammer's head."""
    p = s.patch(700, 58, HIDE)
    relief.tooled(p.rect(0, 0, 1, 0.14, HIDE_DARK).rect(0, 0.86, 1, 1, HIDE_DARK), THREAD, 0.14, 44)
    relief.studs(p, [(u, 0.5) for u in (0.10, 0.17, 0.24, 0.66, 0.74, 0.82, 0.90)], 0.0095, 2.4, COPPER_PALE)
    s.strap([(-52, 1.378), (-32, 1.290), (0, 1.190), (32, 1.100), (48, 1.055)], 0.042, 0.007, 0.043, p, n=22, whole=True)
    s.strap([(-128, 1.378), (-150, 1.290), (-184, 1.190), (-222, 1.100), (-238, 1.055)], 0.042, 0.007, 0.031, p, n=22, whole=True)
    at, f = on_torso(-12 * D, 1.226, 0.053)
    along = unit(on_torso(-2 * D, 1.196)[0] - on_torso(-22 * D, 1.258)[0])
    s.buckle(at, (unit(np.cross(along, f[2])), along, f[2]), 0.027, 0.021, s.plain(COPPER_PALE, "metal"), trunk, 0.0042)
    loop(s, (-0.046, 1.214, -0.228), 0.6, 0.038, (-0.056, 1.214, -0.110))


def loop(s, c, tilt, r, foot, hide=HIDE, dark=HIDE_DARK):
    """A leather loop that stands off the back on a riveted patch; what hangs there goes through it (scene/figure.ts)."""
    c = np.array(c, float)
    along, across, out = np.array([-math.sin(tilt), math.cos(tilt), 0]), np.array([math.cos(tilt), math.sin(tilt), 0]), np.array([0, 0, -1.0])
    hold = lambda v: {"chest": np.ones(len(v))}
    b = np.linspace(0, TAU, 21)
    rows = np.linspace(-0.034, 0.034, 4)
    q = np.array([[c + along * d + (across * math.cos(x) + out * math.sin(x)) * r for x in b] for d in rows])
    k = s.patch(200, 90, hide)
    k.rect(0, 0, 1, 0.16, dark).rect(0, 0.84, 1, 1, dark)
    s.part.sheet(q, 0.007, k, hold, away=c + along * rows[:, None], lining_patch=s.plain(dark), closed=True)
    foot, g = on_torso(math.atan2(foot[0], foot[2]), foot[1], 0.036)
    s.part.blob(foot, (0.040, 0.046, 0.007), s.plain(hide), hold, axes=g, square=(0.35, 0.35), n=7)
    s.part.tube([foot, c - out * (r - 0.004)], 0.026, s.plain(dark), hold, sides=6, up=along, flat=0.45)
    for dx, dy in ((-0.026, 0.030), (0.026, 0.030), (-0.026, -0.030), (0.026, -0.030)):
        s.knob(foot + g[0] * dx + g[1] * dy + g[2] * 0.006, g, 0.0065, s.plain(COPPER_PALE, "metal"), hold)


def belt(s):
    b = s.patch(1200, 72, HIDE)
    relief.tooled(b.rect(0, 0, 1, 0.10, HIDE_DARK).rect(0, 0.90, 1, 1, HIDE_DARK), None, 0.12)
    # Cut into it all round: lozenges in a row, a nail in every other one.
    ends = np.linspace(0, 1, 33)
    for i, (a, c) in enumerate(zip(ends[:-1], ends[1:])):
        if 14 <= i <= 19:  # the holes and the buckle
            continue
        relief.engraved(b, [[(a, 0.5), ((a + c) / 2, 0.27), (c, 0.5), ((a + c) / 2, 0.73), (a, 0.5)]], 3.5 / b.w, 1.3, 0.62)
    relief.studs(b, [((ends[i] + ends[i + 1]) / 2, 0.5) for i in range(32) if i % 2 and not 14 <= i <= 19], 0.0065, 2.2, COPPER_PALE)
    for u in (0.55, 0.57, 0.59):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT, 0.064, 0.010, 0.042, b, whole=True)
    iron = s.plain(COPPER_PALE, "metal")
    at, f = on_torso(0, BELT, 0.054)
    s.buckle(at, f, 0.034, 0.036, iron, trunk, 0.0056)
    s.part.tube([at - f[0] * 0.034 + f[2] * 0.004, at + f[2] * 0.006, at + f[0] * 0.032 + f[2] * 0.004], 0.0040, iron, trunk, sides=6, up=f[1])
    # Its end is long: it goes over the belt and hangs down, shod with copper.
    end = s.patch(90, 330, HIDE)
    relief.engraved(end, [[(0.16, 0.0), (0.16, 0.95)], [(0.84, 0.0), (0.84, 0.95)]], 0.05, 1.3, 0.6)
    end.rect(0, 0.82, 1, 1, COPPER_PALE)
    relief.studs(end, [(0.5, v) for v in (0.18, 0.34, 0.50, 0.66)], 0.07, 2.0, HIDE_DARK)
    s.belt_end(end, s.plain(HIDE_DARK), BELT)
    # A pouch for a whetstone and a wedge, on her left.
    s.pouch(74, BELT - 0.052, 0.052, (0.040, 0.046, 0.022), s.plain(HIDE), s.plain(COPPER_PALE, "metal"), 0.06)


def feet(s):
    p = boots(s, BOOT, top=0.360, wide=0.010, sole="#1d191a", rows=18, cuff=CUFF, cuff_drop=0.060, straps=((0.215, 0.006),), clasp=s.plain(COPPER_PALE, "metal"))
    # Sewn from three pieces; the seams stand up, with a stitch line beside each.
    for m in (-1, 1):
        way = [(0.5 + m * 0.24, 0.02), (0.5 + m * 0.23, 0.5), (0.5 + m * 0.10, 0.72), (0.5, 0.74)]
        relief.engraved(p, [way], 5 / p.w, -1.6)
        relief.engraved(p, [[(u - m * 0.028, v - 0.012) for u, v in way]], 3 / p.w, 1.4, 0.55)
    pen(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)]], 6, INK)
    m = s.part.mark()
    a, y = np.linspace(-62, 62, 21), np.array([0.010, 0.026, 0.042, 0.056, 0.068, 0.076])
    aa, yy = np.meshgrid(a, y)
    c = s.patch(240, 120, COPPER)
    c.rect(0, 0.80, 1, 1, COPPER_PALE)
    q = boot_point(aa * D, yy, 0.0080 + 0.0035 * np.exp(-((aa / 30) ** 2)))
    s.part.sheet(q[::-1], 0.004, c, leg, away=np.array([leg_x(np.array(0.04)), 0.02, 0.05]), lining_patch=s.plain(COPPER_LOW))
    s.part.mirror(m)


def knees(s):
    """Boiled leather over the knees, a crease down the middle, tied behind; whoever swings a hammer kneels on stone."""
    m = s.part.mark()
    a, t = np.meshgrid(np.linspace(-66, 66, 11), np.linspace(-1, 1, 9))
    y = 0.500 - 0.068 * t * (1 - 0.30 * (np.abs(a) / 66) ** 2)
    p = s.patch(300, 260, HIDE)
    relief.plated(p, 0.07, seed=5, dent=2, foot=False)
    relief.fluted(p, [[(0.5, 0.10), (0.5, 0.90)]], 0.05, 2.4)
    relief.studs(p, [(0.10, 0.5), (0.90, 0.5)], 0.032, 2.2, COPPER_PALE)
    g = leg_point(a * D, y, 0.028 + 0.014 * np.exp(-((a / 16) ** 2)) * (1 - 0.5 * t**2))
    s.part.sheet(g, 0.006, p, leg, away=np.stack([leg_x(y[:, 0]), y[:, 0], y[:, 0] * 0 - 0.02], 1), lining_patch=s.plain(HIDE_DARK))
    s.leg_belt(0.500, 0.020, 0.004, 0.0175, s.plain(HIDE_DARK))
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:ysolt")
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74)
    legs(s, TROUSERS, puff=0.016, low=0.14)
    feet(s)
    knees(s)
    shirt(s)
    coat(s)
    flap(s, 6, 177, 11, (-0.40, 0.15, 0.60))
    flap(s, 183, 354, 12, (-0.60, -0.15, 0.40))
    belt(s)
    gloves(s, HIDE, cuff=HIDE, long=0.105, wide=0.020)
    strap(s)
    shoulder(s)
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.235))  # the hammer hangs clear of the quilting
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Heavy waves from a parting on the right: most of them down her back, a few over the left shoulder."""
    h = Hair("hair:ysolt", 9, ring=0.180, cap=0.78).cap(0.006, line=hairline).drawn(178, 2, lift=26)
    on = lambda a, y, off: on_torso(a * D, y, off)[0]
    # Five chains. Three hang down the back, under the hammer; two come forward and lie over the top of the left shoulder.
    soft = dict(gravity=0.85, drag=0.55, radius=0.024)
    chains = {}
    for name, stiff, points in (
        ("left", 1.5, [scalp(136, 0.075, 0.022), scalp(140, 0.020, 0.040), on(146, CHIN - 0.075, 0.054), on(150, CHIN - 0.165, 0.050), on(154, CHIN - 0.250, 0.052), on(156, CHIN - 0.325, 0.060)]),
        ("back", 1.4, [scalp(176, 0.070, 0.022), scalp(178, 0.015, 0.040), on(180, CHIN - 0.075, 0.056), on(181, CHIN - 0.170, 0.050), on(182, CHIN - 0.265, 0.052), on(183, CHIN - 0.350, 0.062)]),
        ("right", 1.5, [scalp(216, 0.075, 0.022), scalp(214, 0.020, 0.040), on(212, CHIN - 0.075, 0.054), on(208, CHIN - 0.160, 0.050), on(205, CHIN - 0.240, 0.052), on(203, CHIN - 0.305, 0.060)]),
        ("breast", 1.6, [scalp(92, 0.070, 0.022), [0.106, CHIN + 0.014, -0.012], [0.122, CHIN - 0.034, 0.014], on(42, CHIN - 0.090, 0.066), on(31, CHIN - 0.165, 0.062), on(26, CHIN - 0.245, 0.061), on(24, CHIN - 0.320, 0.064)]),
        ("shoulder", 1.6, [scalp(112, 0.066, 0.024), [0.118, CHIN + 0.006, -0.040], [0.142, CHIN - 0.040, -0.008], on(54, CHIN - 0.095, 0.066), on(43, CHIN - 0.165, 0.063), on(39, CHIN - 0.235, 0.063)]),
    ):
        points = np.array([np.asarray(p, float) for p in points])
        chains[name] = (points, h.chain(name, points, stiff=stiff, **soft))

    def strand(name, over, wd, skin, side=0.0, out=0.0, long=1.0, wave=0.008, phase=0.0, **how):
        """A lock from `over` the scalp along a chain, `side` and `out` of its middle."""
        points, w = chains[name]
        k = np.linspace(0.6, (len(points) - 1) * long, 9)
        way = np.stack([np.interp(k, np.arange(len(points)), points[:, j]) for j in range(3)], 1)
        off = unit(way * [1, 0, 1])
        across = np.stack([off[:, 2], off[:, 0] * 0, -off[:, 0]], 1)
        s = np.linspace(0, 1, len(way))[:, None]
        # They part towards the tips and never lie quite straight.
        way = way + across * (side * (0.45 + 0.75 * s) + wave * np.sin(s * 8.5 + phase) * s**0.5) + off * out * (0.5 + 0.5 * s)
        start = [scalp(*q) for q in over]
        up = lambda q: q - np.stack([q[:, 0] * 0, np.minimum(q[:, 1], CHIN + 0.13), q[:, 0] * 0 + HEAD_Z - 0.004], 1)
        n = how.pop("n", 38)
        path = np.vstack([start, way])
        line = spline(path, n)
        low = smooth(CHIN + 0.05, CHIN - 0.05, line[:, 1])[:, None]
        face = unit(up(line)) * (1 - low) + unit(unit(line * [1, 0, 1]) + [0, 0, 0.8 if name in ("breast", "shoulder") else 0]) * low
        h.blade(path, wd, raw=True, up=face, weights=w, skin=skin, n=n, **{**dict(root=0.35, belly=0.42, thick=0.36, cup=0.22, fine=1.7, sides=8), **how})

    # Behind: the large ones, each from the crown to its own end; then the middling ones that lie on them; then loose hairs.
    for name, a, skin, long in (("back", 176, 2, 1.0), ("left", 150, 0, 0.95), ("right", 206, 1, 0.97)):
        strand(name, [(a, 0.228, 0.010), (a, 0.170, 0.026), (a, 0.110, 0.024)], 0.046, skin, long=long, phase=a)
    for name, a, wd, skin, side, out, long, phase in (
        ("left", 128, 0.032, 3, 0.022, 0.015, 0.86, 1.0), ("back", 164, 0.030, 1, 0.024, 0.021, 0.92, 2.2), ("back", 190, 0.030, 0, -0.026, 0.024, 0.84, 0.4),
        ("right", 222, 0.032, 3, -0.022, 0.016, 0.86, 3.1), ("left", 142, 0.022, 1, -0.012, 0.027, 0.78, 4.0), ("right", 212, 0.022, 2, 0.010, 0.027, 0.80, 5.0),
        ("back", 178, 0.020, 3, 0.002, 0.031, 0.98, 1.7),
    ):
        strand(name, [(a, 0.222, 0.012), (a, 0.168, 0.031), (a, 0.108, 0.030)], wd, skin, side, out, long, 0.011, phase)
    for name, a, side, long, phase in (("left", 134, 0.050, 0.90, 0.5), ("back", 172, -0.044, 1.0, 2.5), ("right", 218, -0.046, 0.92, 1.5), ("back", 186, 0.046, 0.95, 4.0)):
        strand(name, [(a, 0.120, 0.030), (a, 0.080, 0.034)], 0.0075, 1, side, 0.014, long, 0.014, phase, sides=5, n=26)
    # The left side: from the parting down over the ear, two great locks and two on them, forward over the shoulder.
    for name, a, wd, skin, side, out, long, phase in (
        ("shoulder", 104, 0.044, 0, 0.0, 0.0, 0.97, 0.6), ("breast", 82, 0.042, 2, 0.0, 0.006, 1.0, 2.0),
        ("breast", 90, 0.024, 1, 0.020, 0.012, 0.86, 3.6), ("shoulder", 112, 0.022, 3, -0.014, 0.012, 0.80, 5.0),
    ):
        strand(name, [(-6, 0.234, 0.007), (a * 0.60, 0.220, 0.024), (a * 0.95, 0.160, 0.027), (a, 0.105, 0.026)], wd, skin, side, out, long, 0.009, phase, n=44)
    for name, a, side, long, phase in (("breast", 80, -0.026, 0.90, 1.0), ("breast", 88, 0.034, 0.96, 3.0), ("shoulder", 104, 0.030, 0.9, 5.0)):
        strand(name, [(a, 0.140, 0.034), (a, 0.095, 0.034)], 0.0065, 1, side, 0.014, long, 0.013, phase, sides=5, n=28)
    how = dict(raw=True, root=0.50, belly=0.45, thick=0.30, cup=0.25, fine=1.5, n=24, sides=8)
    # Before: one great wave over the left brow that falls past the cheek, a second one inside it that ends in a point
    # over the temple; the right side goes back behind the ear.
    flat = {**how, "raw": False, "root": 0.36, "fine": 1.2, "thick": 0.34}
    h.blade([(-16, 0.216, 0.005), (4, 0.226, 0.030), (30, 0.196, 0.038), (49, 0.142, 0.034), (56, 0.084, 0.030), (61, 0.038, 0.030), (60, 0.002, 0.026)], 0.028, **{**flat, "n": 34}, skin=0, past="woman")
    h.blade([(-15, 0.212, 0.005), (2, 0.213, 0.030), (21, 0.182, 0.037), (36, 0.138, 0.032), (40, 0.098, 0.030), (33, 0.062, 0.034)], 0.0205, **{**flat, "n": 28}, skin=2)
    h.blade([(-16, 0.208, 0.005), (-4, 0.206, 0.029), (8, 0.178, 0.035), (18, 0.140, 0.030), (15, 0.098, 0.026)], 0.0190, **flat, skin=1)
    h.blade([(-18, 0.206, 0.005), (-16, 0.203, 0.028), (-10, 0.176, 0.034), (-5, 0.142, 0.028), (-11, 0.108, 0.025)], 0.0160, **flat, skin=3)
    h.blade([(-19, 0.208, 0.005), (-26, 0.203, 0.028), (-33, 0.174, 0.034), (-34, 0.136, 0.029), (-43, 0.096, 0.028)], 0.0180, **{**flat, "n": 26}, skin=2)
    # The right side: four locks swept back over each other, dark between them; the ear shows under the lowest.
    for way, wd, skin in (
        ([(-19, 0.216, 0.005), (-38, 0.210, 0.030), (-60, 0.176, 0.033), (-84, 0.142, 0.032), (-108, 0.108, 0.032), (-128, 0.060, 0.044)], 0.0215, 1),
        ([(-19, 0.225, 0.006), (-44, 0.218, 0.032), (-72, 0.188, 0.037), (-100, 0.152, 0.036), (-126, 0.112, 0.036), (-146, 0.066, 0.050)], 0.0235, 0),
        ([(-20, 0.231, 0.007), (-52, 0.226, 0.028), (-88, 0.198, 0.037), (-118, 0.162, 0.039), (-146, 0.122, 0.038), (-166, 0.080, 0.050)], 0.0245, 3),
        ([(-24, 0.235, 0.008), (-66, 0.232, 0.027), (-108, 0.206, 0.037), (-138, 0.172, 0.040), (-168, 0.132, 0.039), (-190, 0.092, 0.050)], 0.0260, 2),
    ):
        h.blade(way, wd, **{**flat, "n": 30, "thick": 0.42}, skin=skin)
    h.front(-18, hairline)
    h.blade([(-21, 0.208, 0.005), (-38, 0.198, 0.029), (-56, 0.150, 0.028), (-67, 0.092, 0.026), (-76, 0.034, 0.030), (-80, -0.022, 0.036)], 0.0150, **{**flat, "n": 30}, skin=0, past="woman")
    # Ends that will not stay in: three at the neck, one at the crown.
    for way, wd in (
        ([(-112, 0.110, 0.012), (-118, 0.070, 0.022), (-114, 0.030, 0.030), (-98, -0.006, 0.044)], 0.0085),
        ([(-126, 0.100, 0.012), (-134, 0.054, 0.024), (-130, 0.012, 0.034), (-118, -0.026, 0.052)], 0.0095),
        ([(-150, 0.080, 0.012), (-158, 0.034, 0.026), (-150, -0.004, 0.040)], 0.0090),
    ):
        h.blade(way, wd, **flat, skin=1)
    h.blade([(118, 0.214, 0.014), (138, 0.170, 0.032), (146, 0.128, 0.050)], 0.0110, **flat, skin=2)
    # The crown.
    h.blade([(-20, 0.234, 0.006), (-70, 0.226, 0.026), (-112, 0.186, 0.027), (-146, 0.130, 0.027)], 0.036, **{**how, "raw": False}, skin=2)
    # They run on down the back over the others, each to a point of its own height.
    for x, a, end, wd, skin in ((-0.040, 204, 0.066, 0.031, 1), (0.036, 156, 0.036, 0.033, 2), (-0.002, 178, 0.004, 0.034, 0)):
        k = np.sign(a - 180)
        way = [[x - 0.010, CHIN + 0.236, 0.046], [x, CHIN + 0.2500, -0.006], [x + 0.004, CHIN + 0.2400, -0.062], scalp(a, 0.190, 0.034), scalp(a + 3 * k, 0.130, 0.040), scalp(a + 1, (0.130 + end) / 2, 0.051), scalp(a - 7 * k, end, 0.066)]
        up = np.stack([np.interp(np.linspace(0, 1, 34), np.linspace(0, 1, 7), c) for c in np.transpose([[x * 4, 1, 0.2], [x * 4, 1, 0], [x * 4, 1, -0.6]] + [[np.sin(a * D), 0.1, np.cos(a * D)]] * 4)], 1)
        h.blade(way, wd, up=up, skin=skin, **{**how, "n": 34, "fine": 1.15, "belly": 0.40})
    # Loose hairs, none of them across the face: before the ears, some at the nape and off the outline.
    h.points().loose([
        ([(-20, 0.210, 0.020), (-40, 0.182, 0.038), (-66, 0.130, 0.034), (-76, 0.080, 0.031), (-78, 0.030, 0.034)], 1.0),
        ([(-30, 0.190, 0.034), (-70, 0.120, 0.034), (-84, 0.066, 0.032), (-92, 0.016, 0.040)], 0.8),
        ([(24, 0.204, 0.038), (70, 0.120, 0.038), (78, 0.050, 0.036), (82, 0.004, 0.034)], 0.7),
        ([(-130, 0.090, 0.040), (-124, 0.050, 0.050), (-112, 0.012, 0.062)], 0.9),
        ([(-142, 0.086, 0.044), (-140, 0.040, 0.058), (-128, -0.006, 0.070)], 0.8),
        ([(-60, 0.230, 0.030), (-92, 0.212, 0.050), (-118, 0.180, 0.060), (-134, 0.146, 0.064)], 0.8),
        ([(40, 0.228, 0.030), (76, 0.204, 0.046), (92, 0.160, 0.048), (96, 0.118, 0.052)], 0.8),
        ([(150, 0.226, 0.030), (166, 0.196, 0.048), (172, 0.150, 0.052), (164, 0.110, 0.060)], 0.7),
    ], past="woman")
    return h
