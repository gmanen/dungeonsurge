"""What the adventurers' guild gives those who serve at its desks: a cream shirt with full sleeves, a blue bow, braces that cross
on the back, a gold sash round high blue shorts, black tights and brown boots. Worn by several, each with a body of their own
(`bodies.ts` in the client): so it is made on the usual body, and has no bust, waist or hips of its own.

It is seen across a counter most of the time: collar, bow, braces and cuffs count, the boots hardly.
"""

import math

import numpy as np

import legwear
import relief
from flesh import hand
from body import _leg, angles, leg, leg_point, leg_x, on_leg, on_torso, sleeve, torso, trunk
from drawn import tone, under, wedge
from mesh import TAU, smooth, spline, unit
from outfits import D, hip_weights, stitches, weave

CREAM, COLLAR, CREAM_LOW, CREAM_SHADE = "#f3ead6", "#fbf5e6", "#cfc3ae", (0.83, 0.79, 0.84)
BLUE, BLUE_DARK, BLUE_PALE, BLUE_SHADE = "#35609e", "#27477a", "#5279ad", (0.76, 0.75, 0.84)
GOLD, GOLD_CLOTH, GOLD_LOW = "#d3a344", "#d9b45c", (0.80, 0.70, 0.66)
TIGHTS, BOOT, BOOT_DARK, SOLE, THREAD = "#2b2a31", "#7a5238", "#573a2b", "#2c1f1c", "#b98f62"
WAIST, SASH, HEM = 1.084, 1.026, 0.700  # the top of the shorts, the middle of the sash, the end of the shorts

SHIRT = 0.012  # how far the shirt lies off the body

# Where the shirt is pulled: from the arms and the braces down into the waistband.
PULLS = [
    ([(-64, 0.34), (-56, 0.62), (-50, 0.98)], 0.006, 0.013),
    ([(64, 0.30), (58, 0.60), (52, 0.98)], 0.006, 0.013),
    ([(-24, 0.68), (-21, 0.84), (-22, 1.0)], 0.0045, 0.010),
    ([(20, 0.72), (24, 0.86), (23, 1.0)], 0.0045, 0.010),
    ([(-84, 0.55), (-78, 0.78), (-76, 1.0)], 0.009, 0.012),
    ([(88, 0.50), (80, 0.76), (78, 1.0)], 0.009, 0.012),
    ([(112, 0.40), (128, 0.68), (134, 1.0)], 0.009, 0.014),
    ([(-114, 0.36), (-130, 0.66), (-136, 1.0)], 0.009, 0.014),
    ([(166, 0.70), (164, 0.86), (168, 1.0)], 0.007, 0.010),
    ([(-160, 0.64), (-164, 0.84), (-160, 1.0)], 0.007, 0.010),
]
TOP = lambda a: 1.408 - 0.020 * np.exp(-((a / 24) ** 2)) - 0.012 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
LOW = 1.050


def shirt_off(a, t):
    """It is full over the waistband, into which it is tucked."""
    return SHIRT + 0.012 * np.exp(-(((t - 0.80) / 0.075) ** 2)) - 0.007 * smooth(0.84, 0.90, t)


def shirt(s):
    p = s.patch(1200, 520, CREAM)
    weave(p, 3, 0.004)
    u = lambda a: (a + 180) / 360
    tone(
        p,
        [
            *(wedge(u(w[0][0]), w[0][1] + 0.06, u(w[-1][0]), 1.0, 0.026) for w, _, _ in PULLS),
            [
                (0, 0),
                (0, 0.055),
                (u(-60), 0.070),
                (u(-31), 0.215),
                (u(-20), 0.250),
                (u(-6), 0.10),
                (u(6), 0.10),
                (u(20), 0.250),
                (u(31), 0.215),
                (u(60), 0.070),
                (1, 0.055),
                (1, 0),
            ],
        ],
        CREAM_SHADE,
    )
    relief.creased(p, [[(u(c), v) for c, v in w] for w, _, _ in PULLS], 9, 0.3, 0.76)  # any deeper, and the edge of a shadow that crosses one falls into scraps
    # The strip with the buttonholes, and a seam over each shoulder blade.
    relief.creased(p, [[(u(m * 5.5), 0.0), (u(m * 5.5), 0.5), (u(m * 5.5), 1.0)] for m in (-1, 1)], 5, 1.0, 0.74)
    stitches(p, [(u(4.2), 0.02), (u(4.2), 0.5), (u(4.2), 0.98)], CREAM_LOW, 0.0016, 34)
    relief.creased(p, [[(0.02, 0.25), (0.10, 0.235), (0.20, 0.20)], [(0.98, 0.25), (0.90, 0.235), (0.80, 0.20)]], 5, 0.9, 0.78)
    s.wrap(LOW, TOP, lambda a, t: shirt_off(a, t) - relief.creases(a, t, PULLS, 0.35), p, rows=30, cols=97)
    horn = s.plain("#d8c69c")
    for y in (1.318, 1.262, 1.206, 1.150, 1.112):
        t = (float(TOP(0.0)) - y) / (float(TOP(0.0)) - LOW)
        at, f = on_torso(0, y, float(shirt_off(0.0, t)) + 0.0015)
        s.knob(at, f, 0.0060, horn, trunk, 0.5)


def collar(s):
    """Turned down, with two points in front."""
    a = np.linspace(5, 355, 71)
    side = np.minimum(a, 360 - a)
    top = 1.428 - 0.022 * np.exp(-((side / 26) ** 2))
    edge = 1.401 - 0.010 * smooth(60, 120, side) - 0.060 * np.exp(-(((side - 21) / 14) ** 2))
    fold = [(-0.030, 0.0080), (-0.012, 0.0085), (-0.002, 0.0095), (0.0015, 0.0120), (-0.002, 0.0150)]
    q = [torso(a * D, top + y, off) for y, off in fold]
    q += [torso(a * D, top - 0.002 + (edge - top + 0.002) * t, 0.0150 + 0.0100 * t + 0.0015 * t * np.cos(3 * a * D)) for t in (0.3, 0.6, 0.85, 1.0)]
    q = np.array(q)
    c = s.patch(900, 200, COLLAR)
    weave(c, 31, 0.012)
    c.shade(lambda u, v: 1.03 - 0.10 * smooth(0.5, 0.3, v))
    relief.creased(c, [[(0.0, 0.90), (0.5, 0.90), (1.0, 0.90)]], 6, 0.8, 0.80)
    near = lambda v: {"chest": 1 - 0.55 * smooth(1.395, 1.435, v[:, 1]), "neck": 0.55 * smooth(1.395, 1.435, v[:, 1])}
    s.part.sheet(
        q, 0.0032, c, near, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 0].mean(1) * 0 - 0.012], 1), lining_patch=s.plain(CREAM_LOW)
    )


def sleeves(s):
    """Full, gathered over the elbow into a cuff; the forearms are bare, for there is ink about."""
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.08 * v)
    hand(s.part, skin, start=0.455, nails=s.patch(24, 24, (2, 212)))
    s.part.mirror(m)
    way = [
        ([(0.28, 0.06), (0.32, 0.26), (0.29, 0.46)], 0.009),
        ([(0.70, 0.05), (0.66, 0.24), (0.71, 0.42)], 0.009),
        ([(0.20, 0.56), (0.40, 0.63), (0.58, 0.57)], 0.010),
        ([(0.52, 0.74), (0.68, 0.69), (0.84, 0.75)], 0.009),
        ([(0.36, 1.0), (0.39, 0.88), (0.33, 0.76)], 0.010),
        ([(0.12, 1.0), (0.15, 0.86), (0.10, 0.72)], 0.010),
        ([(0.90, 1.0), (0.86, 0.86), (0.91, 0.74)], 0.010),
        ([(0.62, 1.0), (0.60, 0.90), (0.66, 0.80)], 0.009),
    ]
    x = np.concatenate([np.linspace(0.143, 0.30, 10), np.linspace(0.316, 0.500, 16)])
    long = x[-1] - x[0]
    push = lambda a, xx: (
        -relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.014) for w, deep in way], long)
        + 0.0022 * np.cos(11 * a) * smooth(0.455, 0.495, xx)
    )
    off = np.interp(x, [0.143, 0.19, 0.27, 0.37, 0.44, 0.482, 0.500], [0.010, 0.016, 0.020, 0.026, 0.031, 0.025, 0.011])
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(560, 560, CREAM)
        weave(p, 24 + right, 0.009)
        tone(
            p,
            [
                wedge(0.29, 0.08, 0.30, 0.56, 0.05),
                wedge(0.68, 0.06, 0.70, 0.52, 0.05),
                [(0.20, 0.58), (0.40, 0.65), (0.58, 0.59), (0.42, 0.72)],
                *(wedge(c, 0.80, c, 1.0, 0.03) for c in (0.13, 0.37, 0.61, 0.89)),
            ],
            CREAM_SHADE,
        )
        relief.creased(p, [w for w, _ in way], 7, 0.8, 0.76)
        sleeve(s.part, x, off, p, push=push, drop=0.017 * smooth(0.22, 0.44, x) * smooth(0.503, 0.475, x), cols=37)
        c = s.patch(320, 120, CREAM)
        weave(c, 40 + right, 0.010)
        tone(c, [[(0, 0.70), (1, 0.64), (1, 1), (0, 1)]], CREAM_SHADE)
        stitches(c, [(0, 0.20), (0.5, 0.20), (1, 0.20)], CREAM_LOW, 0.0040, 34)
        sleeve(s.part, [0.488, 0.490, 0.498, 0.524, 0.532, 0.534], [0.004, 0.0145, 0.0170, 0.0155, 0.0120, 0.0015], c, cap=False)
        legwear.only(s, m, right)


# --- shorts, sash, tights ----------------------------------------------------------------------------------------


def shorts(s):
    b = s.patch(1000, 300, BLUE)
    weave(b, 5, 0.012)
    u = lambda a: (a + 180) / 360
    # Fly, side seams and the darts behind; the strip at the top is the waistband.
    relief.creased(
        b,
        [
            [(0, 0.165), (0.5, 0.165), (1, 0.165)],
            [(0.5, 0.17), (0.501, 0.6), (0.5, 1.0)],
            [(u(13), 0.18), (u(12.5), 0.52), (u(1), 0.74)],
            [(u(90), 0.17), (u(90), 1.0)],
            [(u(-90), 0.17), (u(-90), 1.0)],
            [(u(150), 0.17), (u(149), 0.44)],
            [(u(-150), 0.17), (u(-149), 0.44)],
        ],
        5,
        1.0,
        0.70,
    )
    stitches(b, [(0.01, 0.030), (0.5, 0.030), (0.99, 0.030)], BLUE_PALE, 0.0020, 90)
    tone(b, [[(0, 0.80), (1, 0.80), (1, 1), (0, 1)]], (0.90, 0.89, 0.93))
    s.wrap(
        0.815,
        WAIST,
        lambda a, t: 0.0175 - 0.0035 * smooth(0.0, 0.25, t) - 0.011 * smooth(0.58, 0.86, t) - 0.055 * smooth(0.84, 1.0, t),
        b,
        rows=20,
        cols=61,
        weights=hip_weights,
    )
    edge = np.array([on_torso(a, WAIST, 0.0165)[0] for a in angles(49)[:-1]])
    s.part.tube(edge, 0.0030, s.plain(BLUE), trunk, sides=6, loop=True)

    lines = ((-72, 0.885, 24, 0.780, 0.018, 0.8), (-95, 0.835, -10, 0.745, 0.016, 0.6), (120, 0.850, 235, 0.800, 0.017, 0.8))
    y = np.linspace(0.945, HEM, 24)
    aa, yy = np.meshgrid(angles(45), y)
    out = lambda h: 0.0035 + 0.0085 * smooth(0.945, 0.875, h) + 0.0115 * smooth(0.88, HEM, h)
    m = s.part.mark()
    high, _ = legwear.ridges(lines, np.degrees(aa), yy)
    crease = lambda a: 0.0048 * np.exp(-((np.degrees(a) / 9) ** 2)) + 0.0040 * np.exp(-(((180 - np.abs(np.degrees(a))) / 10) ** 2))
    q = leg_point(aa, yy, out(yy) + 0.0075 * high * smooth(HEM + 0.01, HEM + 0.05, yy) + crease(aa) * smooth(0.88, 0.78, yy))
    q[:, -1] = q[:, 0]
    p = s.patch(560, 460, BLUE)
    weave(p, 8, 0.012)
    g, v = p.grid()
    _, lo = legwear.ridges(lines, (g - 0.5) * 360, 0.945 + (HEM - 0.945) * v)
    p.shade(1 - 0.26 * smooth(0.25, 0.75, lo) - 0.16 * smooth(0.16, 0.0, np.abs(g - 0.25)) * smooth(0.9, 0.3, v))
    tone(p, [[(0.512, 0.34), (0.575, 0.66), (0.60, 1.0), (0.510, 1.0)]], (0.90, 0.89, 0.94))
    relief.creased(p, [[(0.5, 0.30), (0.5, 0.6), (0.5, 0.97)]], 5, -0.6, 0.84)
    relief.creased(p, [[(0.75, 0.0), (0.752, 0.5), (0.75, 1.0)], [(0.625, 0.03), (0.70, 0.20), (0.745, 0.32)]], 6, 1.1, 0.68)
    stitches(p, [(0.618, 0.045), (0.69, 0.215), (0.738, 0.335)], BLUE_PALE, 0.0040, 14)
    centre = np.stack([leg_x(y), y, _leg(y)[:, 3]], 1)
    s.part.sheet(q, 0.0035, p, leg, away=centre, lining_patch=s.plain(BLUE_DARK), closed=True)
    # Turned up once, with a line of gold.
    h = np.array([HEM + 0.040, HEM + 0.041, HEM + 0.036, HEM + 0.016, HEM - 0.003, HEM - 0.006])
    k = np.array([-0.001, 0.0040, 0.0062, 0.0070, 0.0066, 0.0020])
    ab, hh = np.meshgrid(angles(45), h)
    r = leg_point(ab, hh, out(hh) + k[:, None] + crease(ab))
    r[:, -1] = r[:, 0]
    c = s.patch(560, 90, BLUE)
    weave(c, 12, 0.012)
    c.rect(0, 0.46, 1, 0.64, GOLD_CLOTH)
    relief.creased(c, [[(0, 0.44), (0.5, 0.44), (1, 0.44)], [(0, 0.66), (0.5, 0.66), (1, 0.66)]], 4, 0.8, 0.72)
    s.part.sheet(r, 0.0030, c, leg, away=np.stack([leg_x(h), h, _leg(h)[:, 3]], 1), lining_patch=s.plain(BLUE_DARK), closed=True)
    at, f = on_leg(62 * D, 0.872, float(out(0.872)) + 0.002)
    s.knob(at, f, 0.0080, s.plain(GOLD, "metal"), leg)
    s.part.mirror(m)


def sheer(p):
    """Fine black knitting that her own skin shows through: the lighter the paint, the more of it (`sheerOf` in scene/models/kit.ts).
    Thinnest where it is stretched, over the shin, the knee and the calf; towards the sides one looks through more of it."""
    p.fill((3, 200))  # the dye of the trousers, which is the skin under black for whoever wears something sheer
    p.shade(lambda u, v: thin(u, v))


def thin(u, v):
    """How much one sees through the tights, 0 to 1."""
    front = np.exp(-(((u - 0.53) / 0.110) ** 2))
    calf = np.exp(-((np.minimum(u, 1 - u) / 0.120) ** 2))
    return 0.10 + 0.33 * np.clip(0.95 * front + 0.62 * calf + 0.25 * np.exp(-(((v - 0.49) / 0.050) ** 2)) * front, 0, 1)


def tights(s):
    y = np.linspace(0.90, 0.10, 44)
    aa, yy = np.meshgrid(angles(29), y)
    q = leg_point(aa, yy, 0.0022)
    q[:, -1] = q[:, 0]
    p = s.patch(320, 640, TIGHTS)
    sheer(p)
    relief.creased(p, [[(0.40, 0.505), (0.50, 0.520), (0.60, 0.507)]], 6, 0.5, 0.92)
    m = s.part.mark()
    s.part.grid(q, p, leg, away=np.stack([leg_x(y), y, _leg(y)[:, 3]], 1))
    s.part.mirror(m)


def sash(s):
    """A length of gold cloth, wound twice, its end tucked under."""
    a = angles(73)
    silk = s.patch(1000, 110, GOLD_CLOTH)
    weave(silk, 14, 0.012)
    tone(
        silk,
        [[(0, 0.42), (0.3, 0.50), (0.62, 0.40), (1, 0.42), (1, 0.52), (0.62, 0.50), (0.3, 0.60), (0, 0.52)], [(0, 0.88), (1, 0.88), (1, 1), (0, 1)]],
        GOLD_LOW,
    )
    relief.creased(
        silk,
        [[(0, 0.46), (0.3, 0.54), (0.62, 0.44), (1, 0.46)], [(0.05, 0.22), (0.28, 0.26), (0.48, 0.18)], [(0.55, 0.74), (0.76, 0.70), (0.96, 0.78)]],
        6,
        1.0,
        0.72,
    )
    t = np.linspace(0, 1, 9)
    line = 0.25 + 0.25 * t
    y = SASH + 0.0025 * np.sin(a + 0.8) + 0.0215 * (1 - 2 * t[:, None])
    fold = 0.0035 * np.cos(2 * TAU * t[:, None] + 0.7 * np.sin(2 * a)) + 0.0022 * np.cos(9 * a + 5 * t[:, None])
    q = torso(np.broadcast_to(a, y.shape), y, 0.0245 + fold * np.sin(np.pi * t[:, None]) - 0.0075 * (np.abs(1 - 2 * t[:, None]) ** 6))
    q[:, -1] = q[:, 0]
    s.part.sheet(q, 0.004, silk, trunk, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain("#a8803f"), closed=True)


# --- braces, bow and star ------------------------------------------------------------------------------------------


def braces(s):
    """From two gold clasps at the waistband over the shoulders; behind they cross, the left one on top."""
    web = s.patch(900, 60, BLUE)
    weave(web, 17, 0.014)
    relief.tooled(web, None, 0.13, 60)
    brass = s.plain(GOLD, "metal")
    for m in (1, -1):
        way = [
            (33, 1.072),
            (33, 1.130),
            (34, 1.200),
            (37, 1.270),
            (44, 1.335),
            (58, 1.378),
            (88, 1.397),
            (118, 1.382),
            (142, 1.335),
            (160, 1.262),
            (178, 1.190),
            (194, 1.120),
            (203, 1.072),
        ]
        fine = spline(np.array(way, float) * [1 / 60, 8], 90) / [1 / 60, 8]
        pts, outs = [], []
        for a, y in fine:
            t = np.clip((float(TOP(a if a <= 180 else a - 360)) - y) / (float(TOP(0.0)) - LOW), 0, 1)
            over = 0.0045 * np.exp(-(((a - 180) / 14) ** 2)) if m > 0 else 0.0
            rise = 0.0140 * smooth(1.118, 1.092, y)  # out over the waistband
            at, f = on_torso(a * m * D, y, float(shirt_off(0.0, t)) + 0.0060 + over + rise)
            pts.append(at)
            outs.append(f[2])
        s.band(pts, outs, 0.0255, 0.0030, web, trunk, whole=True)
        # The slide in front, and a clasp at each end.
        for a, y, w, h in ((33.2, 1.118, 0.0155, 0.0085), (33, 1.068, 0.0135, 0.0120), (203, 1.068, 0.0135, 0.0120)):
            low = y < 1.09
            at, f = on_torso(a * m * D, y, 0.0265 if low else 0.0275)
            if low:
                s.part.blob(at + f[2] * 0.002, (w, h, 0.0042), brass, trunk, axes=f, square=(0.35, 0.35), n=6)
            else:
                s.buckle(at, f, w, h, brass, trunk, 0.0022)


def bow(s):
    at, f = on_torso(0, 1.372, 0.0275)
    side, up, out = f
    out = unit(out * [1, 0.4, 1])
    up = np.cross(out, side)
    near = "chest"
    c = s.patch(260, 160, BLUE)
    weave(c, 21, 0.014)
    tone(c, [wedge(0.10, 0.5, 0.95, 0.72, 0.18)], BLUE_SHADE)
    relief.creased(c, [[(0.02, 0.45), (0.25, 0.40), (0.52, 0.30)], [(0.02, 0.55), (0.28, 0.60), (0.58, 0.66)]], 7, 1.2, 0.66)
    for m in (-1, 1):
        # A loop: a flat ring of cloth, wide outside and gathered at the knot.
        t = np.linspace(0, 1, 21)
        go = np.sin(np.pi * t)  # out and back
        rows = []
        for k in np.linspace(-1, 1, 9):
            wide = 0.0065 + 0.0185 * go**0.8
            x = 0.058 * go * (1 - 0.06 * k**2)
            z = 0.0105 * np.sin(TAU * t) * (0.5 + 0.5 * go) + 0.0045 * go
            rows.append(at + side * (m * x)[:, None] + up * (k * wide + 0.010 * go)[:, None] + out * (z + 0.0020 * np.cos(3 * k) * go)[:, None])
        s.part.sheet(np.array(rows), 0.0024, c, near, away=at + side * m * 0.030 + up * 0.010 + out * 0.0045, lining_patch=s.plain(BLUE_DARK))
        # An end, cut slantwise.
        long = 0.092 if m > 0 else 0.078
        v = np.linspace(0, 1, 10)
        w = np.linspace(-1, 1, 7)
        ww, vv = np.meshgrid(w, v)
        wide = 0.0065 + 0.0125 * vv
        x = m * (0.004 + 0.030 * vv) + ww * wide
        h = at[1] - 0.004 - long * vv - 0.007 * ww * m * smooth(0.7, 1, vv)
        base = torso(np.arctan2(x, 0.09), h, 0.0225)
        g = np.stack([at[0] + x, h, base[..., 2] + 0.003 * np.cos(2.4 * ww) * smooth(0, 0.4, vv) + 0.004 * (m > 0) + 0.003], -1)
        e = s.patch(110, 220, BLUE)
        weave(e, 23, 0.014)
        tone(e, [under(0.22, 0.02, 1), wedge(0.5, 0.2, 0.46, 1.0, 0.16)], BLUE_SHADE)
        e.rect(0, 0.93, 1, 0.965, GOLD_CLOTH)
        s.part.sheet(g, 0.0022, e, near, away=g.mean(1) - out * 0.05, lining_patch=s.plain(BLUE_DARK))
    s.part.blob(at + out * 0.010 + up * 0.002, (0.0115, 0.0135, 0.0085), s.plain(BLUE), near, axes=np.stack([side, up, out]), square=(0.7, 0.7), n=8)


def star(s):
    """The guild's sign, as on its banner, on the brace over the heart."""
    at, f = on_torso(36.0 * D, 1.280, 0.0225)
    side, up, out = f
    k = np.arange(17)
    far = np.where(k % 4 == 0, 0.0300, np.where(k % 2 == 0, 0.0195, 0.0112))
    b = k * TAU / 16
    ringed = lambda wide, z: at + (np.sin(b) * far * wide)[:, None] * side + (np.cos(b) * far * wide)[:, None] * up + out * z
    # One place decides for all of it, or it would bend.
    s.part.grid(
        np.stack([ringed(1.0, -0.002), ringed(1.0, 0.0025), ringed(0.88, 0.0040), ringed(0.0, 0.0095)]), s.plain(GOLD, "metal"), "chest", away=at - out * 0.02
    )


def outfit(s):
    s.sheer = True
    tights(s)
    legwear.each(
        s,
        legwear.footwear,
        BOOT,
        0.190,
        off=0.009,
        sole=SOLE,
        heel=0.026,
        cap=None,
        counter=BOOT_DARK,
        flare=0.010,
        peak=0.006,
        thread=THREAD,
        slouch=((-60, 0.176, 70, 0.160, 0.009, 0.7),),
    )
    shorts(s)
    shirt(s)
    sleeves(s)
    collar(s)
    sash(s)
    braces(s)
    bow(s)
    star(s)
