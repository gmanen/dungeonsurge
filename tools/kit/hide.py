"""The first armour of leather, plain: worn by the player's own characters.

Thick waxed hide in few large pieces over a blue shirt: a breast piece that closes with three buckles at the side, a darker yoke
over it, caps on the shoulders, and four plates that hang from the belt over a short skirt of wool. It has had an owner before:
the cap on the left shoulder is a newer one, one of the hanging plates is cracked and laced together again.
"""

import math

import numpy as np

import hale
import legwear
import pleats
import relief
import starter
from body import on_torso, ring, sleeve, trunk
from flesh import hand
from drawn import tone, under, wedge
from mesh import TAU, curve, smooth, spline
from outfits import D, stitches, weave
from starter import BELT, BLUE, BLUE_DARK, BLUE_SHADE, HORN

HIDE, HIDE_DARK, HIDE_NEW, EDGE, CORD = "#965f45", "#5f3b30", "#9a6a48", "#a98560", "#cdb68c"
WARM = (0.70, 0.62, 0.66)
IRON, TROUSERS, BOOT, BOOT_DARK = "#9396a0", "#4c4650", "#5f4033", "#443028"

PULLS = [
    ([(-60, 0.42), (-34, 0.66), (4, 0.92)], 0.007, 0.018),
    ([(-70, 0.62), (-46, 0.80), (-16, 1.0)], 0.007, 0.015),
    ([(74, 0.50), (66, 0.74), (58, 1.0)], 0.008, 0.016),
    ([(110, 0.40), (128, 0.66), (140, 1.0)], 0.009, 0.018),
    ([(-112, 0.40), (-130, 0.66), (-140, 1.0)], 0.009, 0.018),
    ([(176, 0.56), (170, 0.78), (178, 1.0)], 0.008, 0.016),
]
FALLS = (
    (0, 0.022, 0.04, 1, 4),
    (40, 0.018, 0.2, 1, 5),
    (-40, 0.018, 0.2, 1, -5),
    (120, 0.022, 0.04, 1, 5),
    (156, 0.018, 0.2, 1, 5),
    (196, 0.020, 0.06, 1, -4),
    (240, 0.020, 0.1, 1, -5),
)
# Where the breast piece ends, over the one behind it: (angle, height).
CLOSE = [(28, 1.335), (34, 1.29), (43, 1.18), (47, 1.03)]


def hide(s, w, h, colour, seed):
    p = s.patch(w, h, colour)
    weave(p, seed, 0.03)
    return p


def body(s):
    p = hide(s, 1100, 460, HIDE, 5)
    lo, hi = BELT - 0.02, lambda a: 1.392 - 0.040 * np.exp(-((a / 16) ** 2)) - 0.038 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    at = lambda a, y: ((a + 180) / 360, (float(hi(a)) - y) / (float(hi(a)) - lo))
    tone(
        p,
        [wedge(0.32, 0.46, 0.35, 1.0, 0.05), wedge(0.70, 0.50, 0.67, 1.0, 0.05), wedge(0.85, 0.44, 0.89, 1.0, 0.05), wedge(0.14, 0.44, 0.10, 1.0, 0.05)],
        WARM,
    )
    relief.creased(p, [[((c + 180) / 360, v) for c, v in w] for w, _, _ in PULLS], 9, 1.0, 0.66)
    for u in (0.250, 0.750):
        relief.creased(p, [[(u, 0.0), (u + 0.003, 0.5), (u, 1.0)]], 9, 1.4, 0.60)
        for m in (-1, 1):
            stitches(p, [(u + m * 0.009, 0.05), (u + m * 0.009 + 0.003, 0.5), (u + m * 0.009, 0.97)], CORD, 0.0026, 18)
    relief.dents(p, [(0.40, 0.52, 0.016), (0.60, 0.66, 0.020), (0.45, 0.76, 0.014)], 0.7)
    relief.engraved(p, [[(0.415, 0.60), (0.445, 0.70)], [(0.424, 0.59), (0.450, 0.67)]], 4 / p.w, 1.5, 0.55)
    full = lambda a, t: 0.026 + 0.008 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.42) / 0.28) ** 2)) - 0.007 * np.exp(-(((t - 0.88) / 0.16) ** 2))
    s.wrap(lo, hi, lambda a, t: full(a, t) - relief.creases(a, t, PULLS, 0.38), p, rows=26, cols=97, thick=0.009, lining=s.plain(HIDE_DARK))
    # The breast piece's edge, thick and rubbed pale, and what holds it.
    out = lambda a, y, more: on_torso(a * D, y, float(full(np.array(a), (float(hi(a)) - y) / (float(hi(a)) - lo))) + more)
    e = s.patch(500, 60, HIDE_DARK)
    e.rect(0, 0, 1, 0.24, EDGE)
    stitches(e, [(0.01, 0.62), (0.5, 0.62), (0.99, 0.62)], CORD, 0.0036, 32)
    line = spline(np.array(CLOSE) * [1 / 60, 8], 22) / [1 / 60, 8]
    spots = [out(a, y, 0.0055) for a, y in line]
    s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.028, 0.005, e, trunk, whole=True)
    iron = s.plain(IRON, "metal")
    for a, y, colour in ((36, 1.262, HIDE_DARK), (41, 1.186, HIDE_DARK), (44, 1.110, EDGE)):
        b = s.patch(260, 60, colour)
        relief.tooled(b, None, 0.16, 20)
        way = [out(a + d, y - 0.0003 * d, 0.0125 - 0.006 * (abs(d + 2) / 22) ** 4) for d in np.linspace(-24, 20, 11)]
        s.band([q[0] for q in way], [q[1][2] for q in way], 0.024, 0.004, b, trunk, whole=True)
        q, f = out(a - 6, y + 0.0018, 0.0165)
        s.buckle(q, f, 0.0125, 0.0165, iron, trunk, 0.0034)
        for d in (-22, 18):
            q, f = out(a + d, y - 0.0003 * d, 0.012)
            s.knob(q, f, 0.0052, iron, trunk)
    # The yoke: a second hide over breast and shoulders, its edge cut in one long curve to a point.
    y_ = hide(s, 900, 300, HIDE_DARK, 9)
    foot = lambda a: 1.290 - 0.040 * np.exp(-(np.abs(a) / 26)) - 0.026 * np.exp(-((180 - np.abs(a)) / 30)) + 0.030 * np.exp(-(((np.abs(a) - 90) / 34) ** 2))
    y_.rect(0, 0.925, 1, 1, EDGE)
    relief.creased(y_, [[(0, 0.915), (0.5, 0.915), (1, 0.915)]], 7, 1.2, 0.60)
    stitches(y_, [(0.005, 0.83), (0.5, 0.83), (0.995, 0.83)], CORD, 0.0030, 64)
    s.wrap(
        foot,
        lambda a: hi(a) + 0.003,
        lambda a, t: 0.038 + 0.007 * np.exp(-((a / 62) ** 2)) * smooth(0, 1, t),
        y_,
        rows=9,
        cols=97,
        thick=0.007,
        lining=s.plain(HIDE_DARK),
    )


def panel(s, near, lo, hi_, long, off, p, k, folds=(), lining=HIDE_DARK, round_=0.0, thick=0.008, flare=0.13):
    a, t = np.linspace(lo, hi_, 33), np.linspace(0, 1, 15)
    aa, tt = np.meshgrid(a, t)
    u = (aa - lo) / (hi_ - lo) * 2 - 1
    d = long * tt * (1 - round_ * u**4)
    fold = 0
    if folds:
        d = d * pleats.hem(aa, 1.4 + k, 0.02, folds)
        fold = 0.7 * pleats.dips(aa, tt, folds, 6.8)
    deep = lambda r: curve([0, 0.08, 0.16, 0.6], r)(d) + off + flare * d + 0.008 * smooth(0.1, 1, tt) * np.abs(u) ** 3 * (-1 if not folds else 1) - fold
    x, z = ring(aa * D, deep([0.140, 0.164, 0.176, 0.182]), deep([0.092, 0.106, 0.114, 0.116]), deep([0.094, 0.116, 0.124, 0.124]), 2.15)
    q = np.stack([x, BELT - d, z], -1)
    s.part.sheet(q, thick, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(lining))


def wool(s):
    """A short skirt of blue wool."""
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    for k, (lo, hi_) in enumerate(((-87, 87), (93, 267))):
        f = s.patch(900, 420, BLUE)
        weave(f, 11 + k, 0.010)
        mine = [w for w in FALLS if lo < w[0] < hi_]
        at = lambda c, lean, v: (c + lean * v - lo) / (hi_ - lo)
        tone(f, [*(wedge(at(c, lean, 0), max(0.02, start), at(c, lean, 1) + 0.02, 1.0, 0.075) for c, _, start, _, lean in mine)], BLUE_SHADE)
        relief.creased(f, [[(at(c, lean, v), v) for v in np.linspace(max(start, 0.03), 0.96, 4)] for c, _, start, _, lean in mine], 10, 1.0, 0.66)
        f.rect(0, 0.90, 1, 1, BLUE_DARK)
        stitches(f, [(0.01, 0.945), (0.5, 0.945), (0.99, 0.945)], HORN, 0.0032, 40)
        panel(s, near, lo, hi_, 0.292, 0.020, f, k, mine, BLUE_DARK, thick=0.006)


def skirts(s):
    wool(s)
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    for k, (lo, hi_, long) in enumerate(((8, 80, 0.205), (-80, -8, 0.215), (100, 174, 0.205), (186, 260, 0.205))):
        f = hide(s, 440, 330, HIDE, 21 + k)
        tone(f, [under(0.10, 0.012, 2)], WARM)
        f.rect(0, 0.93, 1, 1, EDGE).rect(0, 0, 0.026, 1, EDGE).rect(0.974, 0, 1, 1, EDGE)
        relief.creased(
            f,
            [[(0.034, 0), (0.034, 0.5), (0.034, 0.92)], [(0.966, 0), (0.966, 0.5), (0.966, 0.92)], [(0.03, 0.922), (0.5, 0.922), (0.97, 0.922)]],
            6,
            1.2,
            0.60,
        )
        # A plate riveted on for the thigh.
        f.rect(0.17, 0.30, 0.83, 0.78, HIDE_DARK)
        relief.creased(
            f,
            [
                [(0.17, 0.30), (0.17, 0.54), (0.17, 0.78)],
                [(0.83, 0.30), (0.83, 0.54), (0.83, 0.78)],
                [(0.17, 0.78), (0.5, 0.782), (0.83, 0.78)],
                [(0.17, 0.30), (0.5, 0.298), (0.83, 0.30)],
            ],
            7,
            1.4,
            0.58,
        )
        relief.studs(f, [(x, v) for x in (0.23, 0.77) for v in (0.38, 0.70)], 0.020, 2.4, IRON)
        if k == 1:
            relief.darned(f, (0.46, 0.44), (0.56, 0.90), CORD, 5, 0.030, 0.009)
        panel(s, near, lo, hi_, long, 0.037, f, k, round_=0.10)


def sleeves(s):
    """Blue wool to the bracers, and the hands."""
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin, nails=s.patch(24, 24, (2, 212)))
    way = [
        ([(0.28, 0.10), (0.33, 0.34), (0.30, 0.60)], 0.010),
        ([(0.70, 0.08), (0.65, 0.30), (0.71, 0.54)], 0.010),
        ([(0.18, 0.58), (0.40, 0.67), (0.58, 0.60)], 0.011),
        ([(0.50, 0.76), (0.68, 0.70), (0.86, 0.77)], 0.010),
        ([(0.36, 0.99), (0.40, 0.88), (0.33, 0.78)], 0.009),
        ([(0.12, 0.99), (0.15, 0.84), (0.10, 0.70)], 0.010),
    ]
    x = np.linspace(0.150, 0.482, 25)
    long = x[-1] - x[0]
    push = lambda a, xx: -relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.015) for w, deep in way], long)
    p = s.patch(560, 560, BLUE)
    weave(p, 24, 0.010)
    tone(p, [wedge(0.30, 0.10, 0.31, 0.66, 0.05), wedge(0.68, 0.08, 0.70, 0.62, 0.05), [(0.20, 0.60), (0.40, 0.68), (0.58, 0.61), (0.42, 0.76)]], BLUE_SHADE)
    relief.creased(p, [w for w, _ in way], 8, 0.9, 0.66)
    sleeve(
        s.part,
        x,
        np.interp(x, [0.150, 0.26, 0.375, 0.45, 0.482], [0.014, 0.021, 0.027, 0.029, 0.014]),
        p,
        push=push,
        drop=0.014 * smooth(0.20, 0.45, x) * smooth(0.49, 0.46, x),
        cols=33,
    )
    # A soft cuff under the bracer, turned out at the wrist.
    c = s.patch(300, 80, BLUE_DARK)
    sleeve(s.part, np.array([0.572, 0.596, 0.610, 0.622, 0.630]), np.array([0.010, 0.0125, 0.0130, 0.0095, 0.0010]), c, cap=False)
    s.part.mirror(m)


def arms(s):
    sleeves(s)
    iron = s.plain(IRON, "metal")
    m = s.part.mark()
    b = hide(s, 420, 320, HIDE, 61)
    b.rect(0, 0, 1, 0.10, EDGE).rect(0, 0.90, 1, 1, EDGE)
    relief.creased(b, [[(0, 0.108), (0.5, 0.108), (1, 0.108)], [(0, 0.892), (0.5, 0.892), (1, 0.892)]], 6, 1.3, 0.60)
    relief.engraved(b, [[(0.30, 0.14), (0.40, 0.36), (0.40, 0.64), (0.30, 0.86)], [(0.70, 0.14), (0.60, 0.36), (0.60, 0.64), (0.70, 0.86)]], 7 / b.w, 1.6, 0.58)
    lo, hi_ = 0.462, 0.604
    x = np.concatenate([[lo], np.linspace(lo, hi_, 8), [hi_]])
    sleeve(s.part, x, np.interp(x, [lo, 0.49, 0.56, hi_], [0.028, 0.024, 0.017, 0.018]) - np.r_[0.007, np.zeros(8), 0.006], b, cap=False)
    from body import SHOULDER, angles, arm_radius, arm_z

    for xk, off in ((0.496, 0.0275), (0.570, 0.0205)):
        r = float(arm_radius(np.array(xk))) + off
        t = angles(21)[:-1]
        c = np.array([xk, SHOULDER[1], float(arm_z(np.array(xk)))])
        o = np.stack([t * 0, np.cos(t), np.sin(t)], 1)
        s.band(c + o * r, o, 0.015, 0.0035, s.plain(HIDE_DARK), "leftLowerArm", loop=True)
        q = c + np.array([0, math.cos(0.6), math.sin(0.6)]) * (r + 0.003)
        f = (np.array([0, -math.sin(0.6), math.cos(0.6)]), np.array([1.0, 0, 0]), np.array([0, math.cos(0.6), math.sin(0.6)]))
        s.buckle(q, f, 0.0085, 0.0105, iron, "leftLowerArm", 0.0026)
    s.part.mirror(m)


def cap(p):
    tall = 0.05 * p.w / p.h
    p.rect(0, 1 - tall, 1, 1, EDGE)
    relief.creased(p, [[(0.0, 1 - tall * 1.15), (0.5, 1 - tall * 1.15), (1, 1 - tall * 1.15)]], 7, 1.3, 0.60)
    stitches(p, [(0.03, 1 - tall * 1.9), (0.5, 1 - tall * 1.9), (0.97, 1 - tall * 1.9)], CORD, 0.0050, 24)
    return p


def shoulders(s):
    for right, colour in ((True, HIDE), (False, HIDE_NEW)):
        m = s.part.mark()
        hale.plate(s, cap(hide(s, 520, 220, HIDE_DARK, 71)), 0.095, 60, 112, 64, flare=0.07, seed=3.0, follow=75, edge=EDGE)
        p = cap(hide(s, 640, 420, colour, 73 + right))
        if right:
            relief.engraved(p, [[(0.30, 0.42), (0.42, 0.60)], [(0.33, 0.40), (0.46, 0.55)]], 6 / p.w, 1.8, 0.52)
        points, centre = hale.plate(s, p, 0.106, -20, 74, 66, flare=0.05, point=8, seed=5.0 + right, follow=60, edge=EDGE)
        hale.rivets(s, points, centre, ((2, 2), (2, 22)), r=0.0070, follow=60)
        legwear.only(s, m, right)


def collar(s):
    c = s.patch(420, 90, BLUE)
    weave(c, 31, 0.02)
    tone(c, [[(0, 0.66), (0.5, 0.58), (1, 0.66), (1, 1), (0, 1)]], BLUE_SHADE)
    stitches(c, [(0.02, 0.16), (0.5, 0.16), (0.98, 0.16)], HORN, 0.0042, 30)
    s.collar(c, lo=1.360, hi=1.430, r0=0.084, r1=0.073, gap=9, thick=0.006, lining=s.plain(BLUE_DARK))
    q = s.patch(300, 60, BLUE_DARK)
    s.wrap(1.340, lambda a: 1.414 - 0.050 * np.exp(-((a / 16) ** 2)), 0.007, q, rows=6, cols=49)


def belt(s):
    b = s.patch(900, 80, HIDE_DARK)
    weave(b, 3, 0.03)
    relief.tooled(b, CORD, 0.12, 80)
    s.belt(BELT, 0.052, 0.008, 0.042, b)
    iron = s.plain(IRON, "metal")
    at, f = on_torso(-4 * D, BELT, 0.053)
    s.buckle(at, f, 0.027, 0.031, iron, trunk, 0.0052)
    s.low = "hips"
    s.pouch(-62, BELT - 0.050, 0.056, (0.040, 0.044, 0.024), s.plain(HIDE_NEW), iron, tilt=0.06)
    s.pouch(-104, BELT - 0.046, 0.050, (0.028, 0.036, 0.020), s.plain(HIDE), iron, tilt=-0.05)


def lower(s):
    top = 0.350
    legwear.tucked(s, TROUSERS, top, thread="#6c6470")
    legwear.each(
        s,
        legwear.footwear,
        BOOT,
        top,
        off=0.010,
        sole="#2c1f1c",
        heel=0.022,
        cap=BOOT_DARK,
        counter=BOOT_DARK,
        strap=HIDE_DARK,
        clasp=s.plain(IRON, "metal"),
        garters=(0.258,),
        cuff=(HIDE_NEW, 0.050),
        flare=0.008,
        peak=0.012,
        thread="#a5835c",
    )


STRAP = (HIDE_NEW, HIDE_DARK, IRON, CORD)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    body(s)
    collar(s)
    belt(s)


def outfit(s):
    lower(s)
    arms(s)
    body(s)
    skirts(s)
    shoulders(s)
    collar(s)
    belt(s)
    starter.frog(s)
