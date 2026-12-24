"""Dame Ysolt, knight with the hammer: she has never waited for a gate to be opened.

A quilted coat in stone grey, its lozenges as large as a hand, over mail; one copper plate on the arm that swings, on a
strap over her breast that also carries the hammer behind her. Wine brown hair, loose and heavy, over her left shoulder.
"""

import math

import numpy as np

import hale
from body import CHIN, HEAD_Z, angles, boot_point, leg, leg_x, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from heads import head
from ilse import shirt
from mesh import METALS, TAU, curve, smooth, spline, unit
from outfits import D, Suit, boots, gloves, legs, stitches, weave

STONE, STONE_DARK, SEAM = "#918b82", "#68625c", "#5f5952"
COPPER, COPPER_LOW, COPPER_PALE = "#8d5b44", "#7c4e3a", "#b08468"
METALS.update((COPPER, COPPER_LOW, COPPER_PALE))
HIDE, HIDE_DARK, TROUSERS, BOOT, CUFF = "#57402f", "#3b2a21", "#413129", "#2c2728", "#383133"
SHADE, INK = (0.76, 0.73, 0.78), (0.50, 0.46, 0.50)
BELT = 1.045
LEG, UP = 1.030, 0.95 * 0.030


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


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.172, 0.171, 0.166, 0.150, 0.130, 0.112, 0.108, 0.06, 0.032, 0.024])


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


def cloth(s, w, h, seed, across, tall=1.0):
    p = s.patch(w, h, STONE)
    weave(p, seed, 0.016)
    return hale.quilt(p, across, SEAM, 5.5, tall)


def coat(s):
    p = cloth(s, 1200, 460, 7, 10)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.045), wedge(0.69, 0.46, 0.64, 1.0, 0.045), wedge(0.13, 0.4, 0.09, 1.0, 0.045), wedge(0.86, 0.45, 0.90, 1.0, 0.040)], SHADE)
    pen(p, [[(0.505, 0), (0.506, 0.5), (0.505, 1)]], 8, INK)
    p.rect(0.484, 0, 0.503, 1, STONE_DARK)
    p.rect(0, 0, 1, 0.045, STONE_DARK)
    hi = lambda a: 1.404 - 0.024 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    s.wrap(BELT - 0.02, hi, lambda a, t: 0.021 + 0.013 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.38) / 0.27) ** 2)) + 0.004 * smooth(0.8, 1, t), p, rows=20, cols=69, thick=0.008, lining=s.plain(STONE_DARK))
    c = s.patch(500, 110, STONE)
    weave(c, 8, 0.016)
    for u in np.linspace(0.05, 0.95, 13):
        c.line([(u, 0), (u, 1)], 0.007, SEAM)
    c.rect(0, 0, 1, 0.16, STONE_DARK)
    s.collar(c, 1.378, 1.446, 0.092, 0.082, gap=20, thick=0.011, flare=0.010, lining=s.plain(STONE_DARK))
    # Sleeves to the elbow, wide; the mail comes out of them.
    m = s.part.mark()
    p = cloth(s, 460, 420, 9, 4)
    tone(p, [wedge(0.34, 0.20, 0.27, 0.95, 0.14), wedge(0.70, 0.30, 0.76, 0.95, 0.13)], SHADE)
    p.rect(0, 0.92, 1, 1, STONE_DARK)
    x = np.linspace(0.148, 0.372, 13)
    off = np.interp(x, [0.148, 0.24, 0.33, 0.372], [0.018, 0.028, 0.034, 0.042])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.004 * np.cos(3 * a + 0.6) * smooth(0.26, 0.37, xx), drop=0.012 * smooth(0.26, 0.372, x))
    xi = np.array([0.372, 0.350, 0.320])
    sleeve(s.part, xi, [0.042, 0.034, 0.010], s.plain(STONE_DARK), push=lambda a, xx: 0.004 * np.cos(3 * a + 0.6) * smooth(0.26, 0.37, xx), drop=0.012 * smooth(0.26, 0.372, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)


def flap(s, lo, hi, seed, folds):
    a, t = np.linspace(lo, hi, 61), np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = 0.375 * tt
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.168, 0.174, 0.176])(d) + 0.026 + 0.130 * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + 0.026 + 0.140 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + 0.026 + 0.170 * d
    lift = 0
    for f in folds:
        lift = lift - 0.012 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.12) ** 2))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    p = cloth(s, 760, 440, seed, 5)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [wedge(f + 0.012, 0.03, f + 0.030, 1.0, 0.085) for f in f01] + [under(0.11, 0.012, 4)], SHADE)
    for box in ((0, 0, 0.034, 1), (0.966, 0, 1, 1), (0, 0.94, 1, 1)):
        p.rect(*box, STONE_DARK)
    s.part.sheet(np.stack([x, BELT + 0.004 - d, z], -1), 0.009, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(STONE_DARK))


# --- copper and leather ---------------------------------------------------------------------------------------------------


def beaten(p):
    """Copper, hammered by hand: a few flat marks, a pale edge, one hard light."""
    for u, v, r in ((0.20, 0.25, 0.040), (0.62, 0.20, 0.046), (0.45, 0.46, 0.042), (0.80, 0.52, 0.040), (0.22, 0.62, 0.044), (0.62, 0.70, 0.038)):
        a = np.linspace(0, TAU, 9)
        p.poly([(u + r * math.cos(b), v + r * p.w / p.h * 0.8 * math.sin(b)) for b in a], COPPER_LOW)
    tall = 0.045 * p.w / p.h
    p.rect(0, 1 - tall * 0.9, 1, 1, COPPER_PALE)
    p.line([(0.045, tall), (0.045, 1 - tall * 1.6), (0.955, 1 - tall * 1.6), (0.955, tall)], 5.5 / p.w, HIDE_DARK)
    return p


def shoulder(s):
    m = s.part.mark()
    hale.plate(s, beaten(s.patch(600, 240, COPPER)), 0.122, 66, 108, 64, flare=0.14, seed=3.0, follow=55, edge=COPPER_PALE)
    p = beaten(s.patch(900, 560, COPPER))
    p.poly([(0.30, 0.12), (0.36, 0.12), (0.32, 0.50), (0.25, 0.84), (0.21, 0.84), (0.26, 0.48)], COPPER_PALE)
    points, centre = hale.plate(s, p, 0.146, -26, 72, 70, point=9, seed=5.0, off=(0.0, -0.014, 0.0), edge=COPPER_PALE)
    hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    hale.only(s, m, right=True)


def strap(s):
    """From under the plate over the breast to the left hip, up again behind; there a loop, and on it the hammer's head."""
    p = s.patch(700, 60, HIDE)
    p.rect(0, 0, 1, 0.14, HIDE_DARK).rect(0, 0.86, 1, 1, HIDE_DARK)
    s.strap([(-52, 1.378), (-32, 1.290), (0, 1.190), (32, 1.100), (48, 1.055)], 0.042, 0.007, 0.043, p, n=22)
    s.strap([(-128, 1.378), (-150, 1.290), (-184, 1.190), (-222, 1.100), (-238, 1.055)], 0.042, 0.007, 0.031, p, n=22)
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
    b = s.patch(900, 90, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v).rect(0, 0, 1, 0.10, HIDE_DARK).rect(0, 0.90, 1, 1, HIDE_DARK)
    for u in (0.55, 0.57, 0.59):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT, 0.064, 0.010, 0.042, b)
    iron = s.plain(COPPER_PALE, "metal")
    at, f = on_torso(0, BELT, 0.054)
    s.buckle(at, f, 0.034, 0.036, iron, trunk, 0.0056)
    s.part.tube([at - f[0] * 0.034 + f[2] * 0.004, at + f[2] * 0.006, at + f[0] * 0.032 + f[2] * 0.004], 0.0040, iron, trunk, sides=6, up=f[1])


def feet(s):
    p = boots(s, BOOT, top=0.360, wide=0.010, sole="#1d191a", rows=18, cuff=CUFF, cuff_drop=0.060)
    pen(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)]], 6, INK)
    m = s.part.mark()
    a, y = np.linspace(-62, 62, 21), np.array([0.010, 0.026, 0.042, 0.056, 0.068, 0.076])
    aa, yy = np.meshgrid(a, y)
    c = s.patch(240, 120, COPPER)
    c.rect(0, 0.80, 1, 1, COPPER_PALE)
    q = boot_point(aa * D, yy, 0.0075)
    s.part.sheet(q[::-1], 0.004, c, leg, away=np.array([leg_x(np.array(0.04)), 0.02, 0.05]), lining_patch=s.plain(COPPER_LOW))
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:ysolt")
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74)
    legs(s, TROUSERS, puff=0.016, low=0.14)
    feet(s)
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
    """Heavy waves from a parting on the right, all of them gathered over the left shoulder and down the breast."""
    h = Hair("hair:ysolt", 9, round=0.36, ring=0.180).cap(0.006, line=hairline).planes((212, 203, 190, 177))
    how = dict(raw=True, root=0.50, belly=0.45, thick=0.30, cup=0.25, fine=1.5, n=24, sides=8)
    on = lambda a, y, off: on_torso(a * D, y, off)[0]
    spine = spline([[0.040, CHIN + 0.075, -0.104], [0.092, CHIN + 0.030, -0.078], [0.122, CHIN - 0.020, -0.016], on(52, CHIN - 0.090, 0.066), on(42, CHIN - 0.170, 0.060), on(36, CHIN - 0.255, 0.056), on(34, CHIN - 0.340, 0.060)], 8)
    w = h.chain("mane", spine, stiff=7.0, gravity=0.3, drag=0.6, radius=0.02)
    fine = spline(spine, 40)
    whole, h.round = h.round, 0.2
    t0 = unit(np.gradient(fine, axis=0))
    o1 = unit(np.cross(t0, [0.0, 1.0, 0.25]))
    o2 = np.cross(o1, t0)
    s = np.linspace(0, 1, 40)
    for i, (b, off, start, long, wd, skin) in enumerate(((0, 0, 0, 0.97, 0.042, 3), (0.3, 0.030, 0, 0.90, 0.034, 0), (1.3, 0.028, 0.02, 1.0, 0.034, 1), (2.4, 0.030, 0, 0.86, 0.033, 2), (3.4, 0.028, 0.04, 0.95, 0.032, 0), (4.6, 0.026, 0, 0.90, 0.032, 1), (5.5, 0.032, 0.03, 0.80, 0.030, 2))):
        k = np.linspace(start, long, 30)
        get = lambda g: np.stack([np.interp(k, s, g[:, j]) for j in range(3)], 1)
        swell = off * np.interp(k, [0, 0.15, 0.6, 1], [0.7, 1, 1.25, 0.75])
        wave = 0.013 * np.sin(k * 15 + 1.3 * i) * np.interp(k, [0, 0.3, 1], [0, 0.6, 1])
        way = get(fine) + get(o1) * (math.cos(b) * swell + wave)[:, None] + get(o2) * (math.sin(b) * swell)[:, None]
        h.blade(way, wd, up=unit(way * [1, 0, 1]) + [0, 0.2, 0], weights=w, skin=skin, straight=(0.05, 0.95), **{**how, "n": 30, "root": 0.6, "thick": 0.40})
    h.round = whole
    # Behind: from the crown and the right side across the nape into the mane.
    into = lambda f: np.array([np.interp(f, s, fine[:, j]) for j in range(3)])
    for i, (a, top) in enumerate(((168, 0.226), (196, 0.222), (222, 0.216), (248, 0.206), (270, 0.190))):
        a = a - 360 if a > 200 else a
        near = a if a > 0 else 360 + a
        mid = near + (150 - near) * 0.45
        h.blade([scalp(near, top, 0.006), scalp(near - 4, 0.170 - 0.006 * i, 0.021), scalp(mid, 0.112 - 0.009 * i, 0.024), scalp(152, 0.070 - 0.010 * i, 0.027), into(0.20) + [0.004, -0.006 * i, -0.012]], 0.040, skin=(2, 3, 2, 3, 2)[i], **how)
    # The left side: broad waves down over the ear.
    for i, (a1, top, w0) in enumerate(((132, 0.226, 0.040), (104, 0.222, 0.038), (80, 0.214, 0.034))):
        h.blade([scalp(-8 + 6 * i, 0.235 - 0.004 * i, 0.007), scalp(a1 * 0.62, top, 0.026), scalp(a1, 0.156, 0.024), scalp(a1 + 6, 0.092, 0.032), into(0.16 + 0.05 * i) + np.array([0.022, 0, 0.010 * i])], w0, skin=(1, 0, 2)[i], **how)
    # Before: one great wave over the left brow that falls past the cheek, a second one inside it that ends in a point
    # over the temple; the right side goes back behind the ear.
    flat = {**how, "raw": False, "root": 0.36, "fine": 1.2, "thick": 0.34}
    h.blade([(-16, 0.216, 0.005), (4, 0.226, 0.030), (30, 0.196, 0.038), (52, 0.142, 0.034), (64, 0.080, 0.032), (72, 0.024, 0.040), (62, -0.034, 0.050)], 0.028, **{**flat, "n": 34}, skin=0)
    h.blade([(-15, 0.212, 0.005), (2, 0.213, 0.030), (21, 0.182, 0.037), (36, 0.138, 0.032), (40, 0.098, 0.030), (33, 0.062, 0.034)], 0.0205, **{**flat, "n": 28}, skin=2)
    h.blade([(-16, 0.208, 0.005), (-4, 0.206, 0.029), (8, 0.178, 0.035), (18, 0.140, 0.030), (15, 0.098, 0.026)], 0.0190, **flat, skin=1)
    h.blade([(-18, 0.206, 0.005), (-16, 0.203, 0.028), (-10, 0.176, 0.034), (-5, 0.142, 0.028), (-11, 0.108, 0.025)], 0.0160, **flat, skin=3)
    h.blade([(-19, 0.208, 0.005), (-26, 0.203, 0.028), (-33, 0.174, 0.034), (-34, 0.136, 0.029), (-43, 0.096, 0.028)], 0.0180, **{**flat, "n": 26}, skin=2)
    # The right side: four locks swept back over each other, dark between them; the ear shows under the lowest.
    for way, wd, skin in (
        ([(-19, 0.216, 0.005), (-38, 0.210, 0.030), (-60, 0.176, 0.033), (-84, 0.142, 0.032), (-108, 0.108, 0.032), (-128, 0.060, 0.044)], 0.0215, 1),
        ([(-19, 0.225, 0.006), (-44, 0.218, 0.032), (-72, 0.188, 0.037), (-100, 0.152, 0.036), (-126, 0.112, 0.036), (-146, 0.066, 0.050)], 0.0235, 0),
        ([(-20, 0.231, 0.007), (-52, 0.226, 0.034), (-88, 0.198, 0.040), (-118, 0.162, 0.039), (-146, 0.122, 0.038), (-166, 0.080, 0.050)], 0.0245, 3),
        ([(-24, 0.235, 0.008), (-66, 0.232, 0.034), (-108, 0.206, 0.041), (-138, 0.172, 0.040), (-168, 0.132, 0.039), (-190, 0.092, 0.050)], 0.0260, 2),
    ):
        h.blade(way, wd, **{**flat, "n": 30, "thick": 0.42}, skin=skin)
    h.blade([(-21, 0.208, 0.005), (-36, 0.198, 0.029), (-52, 0.150, 0.028), (-58, 0.092, 0.025), (-66, 0.034, 0.030), (-56, -0.022, 0.036)], 0.0150, **{**flat, "n": 28}, skin=0)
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
    for x, wd, skin in ((-0.034, 0.028, 1), (0.030, 0.030, 2), (-0.002, 0.030, 0)):
        h.blade([[x - 0.010, CHIN + 0.234, 0.046], [x, CHIN + 0.2455, -0.006], [x + 0.006, CHIN + 0.236, -0.062], [x * 1.1 + 0.012, CHIN + 0.195, -0.110], [x + 0.022, CHIN + 0.140, -0.126]], wd, up=[x * 4, 1.0, -0.5], skin=skin, **how)
    return h
