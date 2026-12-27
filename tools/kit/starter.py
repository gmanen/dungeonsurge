"""What somebody wears who has just come to the city to become an adventurer, before any armour: worn by the player's own characters.

A smock of undyed wool that crosses over the breast and is tied at the side. It has been let down once with a strip of blue cloth, for
its owner has grown; the same blue is on its collar and on one elbow. Wide trousers in laced boots that have come a long way.
"""

import math

import numpy as np

import legwear
import pleats
import relief
from body import hand, on_torso, ring, sleeve, trunk
from drawn import tone, under, wedge
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, stitches, weave

WOOL, WOOL_SHADE, BLUE, BLUE_DARK, THREAD = "#cfc3a8", (0.78, 0.74, 0.77), "#5d7d95", "#3f566b", "#7d7059"
BLUE_SHADE = (0.74, 0.74, 0.82)
TROUSERS, KNEE, BOOT, BOOT_DARK, HIDE, HORN = "#5c5660", "#77695c", "#6e4e38", "#52392b", "#80593b", "#d6c69f"
BELT = 1.022
END = 0.285  # how far the smock hangs below the belt

# Where the smock is pulled: from under the arms to the knot at the left side, and down into the belt.
PULLS = [
    ([(-62, 0.30), (-30, 0.62), (14, 0.94)], 0.012, 0.016), ([(-40, 0.60), (-18, 0.82), (6, 1.03)], 0.010, 0.013),
    ([(70, 0.34), (62, 0.62), (52, 1.0)], 0.013, 0.016), ([(34, 0.62), (38, 0.82), (36, 1.03)], 0.010, 0.012),
    ([(-80, 0.42), (-70, 0.72), (-62, 1.03)], 0.012, 0.015), ([(92, 0.50), (96, 0.76), (88, 1.03)], 0.011, 0.014),
    ([(118, 0.34), (134, 0.64), (142, 1.03)], 0.013, 0.017), ([(-114, 0.30), (-132, 0.62), (-138, 1.03)], 0.013, 0.017),
    ([(164, 0.52), (168, 0.78), (160, 1.03)], 0.011, 0.014), ([(-168, 0.62), (-162, 0.82), (-170, 1.03)], 0.010, 0.013),
]
FALLS = ((18, 0.026, 0.02, 1, 6), (52, 0.020, 0.25, 1, -5), (-20, 0.018, 0.30, 1, 5), (-54, 0.027, 0.04, 1, -6), (118, 0.026, 0.03, 1, 6), (150, 0.019, 0.30, 1, 5), (180, 0.024, 0.05, 1, -4), (214, 0.019, 0.28, 1, -5), (244, 0.026, 0.03, 1, 6))
# The edge of the upper half, from the neck over the breast to the side: (angle, height).
EDGE = [(-20, 1.392), (-7, 1.345), (12, 1.262), (34, 1.160), (50, 1.045)]


def smock(s):
    p = s.patch(1100, 460, WOOL)
    weave(p, 7, 0.008)
    lo, hi = BELT - 0.02, lambda a: 1.400 - 0.052 * np.exp(-((a / 13) ** 2)) - 0.020 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    at = lambda a, y: ((a + 180) / 360, (float(hi(a)) - y) / (float(hi(a)) - lo))
    tone(p, [wedge(0.31, 0.40, 0.34, 1.0, 0.045), wedge(0.69, 0.44, 0.66, 1.0, 0.045), wedge(0.84, 0.42, 0.88, 1.0, 0.045), wedge(0.15, 0.40, 0.11, 1.0, 0.045), under(0.05, 0.01, 2)], WOOL_SHADE)
    relief.creased(p, [[((c + 180) / 360, v) for c, v in w] for w, _, _ in PULLS], 9, 0.8, 0.70)
    for u in (0.252, 0.748):
        relief.creased(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 8, 1.0, 0.70)
        stitches(p, [(u + 0.008, 0.05), (u + 0.012, 0.5), (u + 0.008, 0.97)], THREAD, 0.0026, 16)
    way = [at(a, y) for a, y in spline(np.array(EDGE) * [1 / 60, 8], 14) / [1 / 60, 8]]
    relief.creased(p, [[(u + 0.020, v + 0.012) for u, v in way]], 10, 1.2, 0.62)
    full = lambda a, t: 0.019 + 0.004 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.42) / 0.25) ** 2)) + 0.015 * np.exp(-(((t - 0.80) / 0.11) ** 2)) - 0.010 * smooth(0.90, 1.0, t)
    s.wrap(lo, hi, lambda a, t: full(a, t) - relief.creases(a, t, PULLS, 0.38), p, rows=28, cols=97, thick=0.007, lining=s.plain(WOOL))
    # The edge that lies on top, turned in and sewn: a band of the blue.
    e = s.patch(700, 60, BLUE)
    weave(e, 9, 0.02)
    e.shade(lambda u, v: 1.05 - 0.16 * v)
    stitches(e, [(0.01, 0.80), (0.5, 0.80), (0.99, 0.80)], HORN, 0.0030, 46)
    line = spline(np.array(EDGE) * [1 / 60, 8], 26) / [1 / 60, 8]
    spots = []
    for a, y in line:
        t = (float(hi(a)) - y) / (float(hi(a)) - lo)
        spots.append(on_torso(a * D, y, float(full(np.array(a), t)) + 0.0055))
    s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.026, 0.004, e, trunk, whole=True)
    # Its ties, at the side above the belt.
    c = s.plain(BLUE_DARK)
    k, f = on_torso(47 * D, 1.088, 0.038)
    s.part.blob(k, (0.012, 0.011, 0.009), c, trunk, axes=f, n=7)
    for m, long, wide in ((-1, 0.030, 0.018), (1, 0.034, 0.016)):
        loop = [k, k + f[0] * long * m + f[1] * wide * 0.6 + f[2] * 0.007, k + f[0] * long * 1.15 * m - f[1] * 0.006 + f[2] * 0.004, k]
        s.part.tube(spline(np.array(loop), 11), 0.0038, c, trunk, sides=6)
        tail = [k, k + f[0] * 0.010 * m - f[1] * 0.030 + f[2] * 0.008, k + f[0] * (0.016 * m + 0.004) - f[1] * (0.055 + 0.014 * m) + f[2] * 0.010]
        s.part.tube(spline(np.array(tail), 8), 0.0036, c, trunk, sides=6)


def skirts(s):
    """Below the belt it is open at both sides. The strip that was added has another weave, and its seam shows."""
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    for k, (lo, hi, long, off) in enumerate(((-86, 87, END, 0.022), (93, 267, END + 0.022, 0.018))):
        a, t = np.linspace(lo, hi, 57), np.linspace(0, 1, 17)
        aa, tt = np.meshgrid(a, t)
        u = (aa - lo) / (hi - lo) * 2 - 1
        d = long * tt * (1 - 0.07 * u**4 + 0.03 * u * (-1) ** k) * pleats.hem(aa, 1.1 + 2 * k, 0.022, FALLS)
        fold = pleats.dips(aa, tt, FALLS, 6.8)
        deep = lambda r: curve([0, 0.08, 0.16, 0.6], r)(d) + off + 0.13 * d
        lift = 0.010 * smooth(0.1, 1, tt) * np.abs(u) ** 5 - 0.72 * fold + 0.005 * smooth(0.05, 0.4, tt)
        x, z = ring(aa * D, deep([0.140, 0.164, 0.176, 0.182]) + lift, deep([0.092, 0.106, 0.114, 0.116]) + lift, deep([0.094, 0.116, 0.124, 0.124]) + lift, 2.15)
        q = np.stack([x, BELT - d, z], -1)
        f = s.patch(900, 460, WOOL)
        weave(f, 11 + k, 0.008)
        f.rect(0, 0.70, 1, 1, BLUE)
        mine = [w for w in FALLS if lo < w[0] < hi]
        at = lambda c, lean, v: (c + lean * v - lo) / (hi - lo)
        tone(f, [*(wedge(at(c, lean, 0), max(0.02, start), at(c, lean, 1) + 0.02, 1.0, 0.075) for c, _, start, _, lean in mine), under(0.12, 0.012, 2)], WOOL_SHADE)
        relief.creased(f, [[(at(c, lean, v), v) for v in np.linspace(max(start, 0.03), 0.96, 4)] for c, _, start, _, lean in mine], 10, 1.0, 0.68)
        relief.creased(f, [[(g, 0.02), (g + 0.004, 0.08), (g + 0.001, 0.13 + 0.05 * (i % 2))] for i, g in enumerate((0.10, 0.22, 0.31, 0.45, 0.58, 0.72, 0.86))], 8, 0.9, 0.74)
        relief.creased(f, [[(0, 0.70), (0.5, 0.698), (1, 0.70)], [(0, 0.955), (0.5, 0.957), (1, 0.955)]], 8, 1.2, 0.64)
        stitches(f, [(0.01, 0.728), (0.5, 0.728), (0.99, 0.728)], HORN, 0.0034, 40)
        for m in (0.016, 0.984):
            relief.creased(f, [[(m, 0.0), (m, 0.5), (m, 0.95)]], 6, 1.0, 0.70)
        if k == 0:
            relief.darned(f, (0.77, 0.30), (0.80, 0.50), BLUE_DARK, 6, 0.012, 0.0040)
        s.part.sheet(q, 0.007, f, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(BLUE_DARK))


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.47, 0.626, 9), 0.0, skin, cap=False)
    s.part.mirror(m)
    way = [([(0.28, 0.10), (0.33, 0.34), (0.30, 0.60)], 0.012), ([(0.70, 0.08), (0.65, 0.30), (0.71, 0.54)], 0.012), ([(0.18, 0.58), (0.40, 0.67), (0.58, 0.60)], 0.013), ([(0.50, 0.76), (0.68, 0.70), (0.86, 0.77)], 0.012), ([(0.36, 0.99), (0.40, 0.88), (0.33, 0.78)], 0.011), ([(0.12, 0.99), (0.15, 0.84), (0.10, 0.70)], 0.012), ([(0.90, 0.99), (0.86, 0.84), (0.91, 0.72)], 0.012), ([(0.62, 0.99), (0.60, 0.90), (0.65, 0.82)], 0.010)]
    x = np.concatenate([np.linspace(0.150, 0.31, 11), np.linspace(0.322, 0.512, 16)])
    long = x[-1] - x[0]
    push = lambda a, xx: -relief.creases((a / TAU + 0.5) * 100, (xx - x[0]) / long, [([(c * 100, d) for c, d in w], deep, 0.015) for w, deep in way], long)
    off = np.interp(x, [0.150, 0.26, 0.375, 0.46, 0.500, 0.512], [0.017, 0.026, 0.034, 0.040, 0.030, 0.016])
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(620, 600, WOOL)
        weave(p, 24 + right, 0.007)
        tone(p, [wedge(0.30, 0.10, 0.31, 0.66, 0.05), wedge(0.68, 0.08, 0.70, 0.62, 0.05), [(0.20, 0.60), (0.40, 0.68), (0.58, 0.61), (0.42, 0.76)]], WOOL_SHADE)
        relief.creased(p, [w for w, _ in way], 8, 0.8, 0.70)
        if not right:
            relief.mended(p, [(0.36, 0.52), (0.60, 0.50), (0.62, 0.70), (0.38, 0.72)], BLUE, HORN, 0.9)
        sleeve(s.part, x, off, p, push=push, drop=0.024 * smooth(0.20, 0.45, x) * smooth(0.515, 0.48, x), cols=37)
        r = s.patch(300, 110, BLUE if right else WOOL)
        weave(r, 40 + right, 0.02)
        tone(r, [[(0, 0.62), (1, 0.55), (1, 1), (0, 1)]], BLUE_SHADE if right else WOOL_SHADE)
        relief.creased(r, [[(0.0, 0.45), (0.5, 0.52), (1.0, 0.45)]], 8, 1.0, 0.68)
        # Turned up twice, to have the hands free.
        sleeve(s.part, [0.494, 0.496, 0.512, 0.530, 0.540, 0.542], [0.006, 0.022, 0.026, 0.023, 0.017, 0.003], r, drop=np.full(6, 0.005), cap=False)
        legwear.only(s, m, right)


def collar(s):
    # What is worn under it shows only where the neck begins.
    under_ = s.patch(300, 60, BLUE_DARK)
    s.wrap(1.350, lambda a: 1.414 - 0.090 * np.exp(-((a / 20) ** 2)), 0.007, under_, rows=6, cols=49)
    c = s.patch(420, 90, BLUE)
    weave(c, 31, 0.02)
    tone(c, [[(0, 0.66), (0.5, 0.58), (1, 0.66), (1, 1), (0, 1)]], BLUE_SHADE)
    stitches(c, [(0.02, 0.16), (0.5, 0.16), (0.98, 0.16)], HORN, 0.0042, 30)
    s.collar(c, lo=1.374, hi=1.424, r0=0.083, r1=0.073, gap=13, thick=0.005, lining=s.plain(BLUE_DARK))


def belt(s):
    """A plain strap that was made for somebody wider: its end is pushed under and hangs."""
    b = s.patch(900, 80, HIDE)
    weave(b, 3, 0.04)
    relief.tooled(b, None, 0.14, 70)
    s.belt(BELT, 0.040, 0.007, 0.033, b)
    horn = s.plain(HORN)
    at, f = on_torso(-6 * D, BELT, 0.043)
    s.buckle(at, f, 0.021, 0.025, horn, trunk, 0.0046)
    s.low = "hips"
    end = s.patch(90, 420, HIDE)
    for v in (0.34, 0.48, 0.62):
        end.dot(0.5, v, 0.05, "#2a1a14")
    relief.creased(end, [[(0.12, 0.02), (0.12, 0.5), (0.12, 0.92)], [(0.88, 0.02), (0.88, 0.5), (0.88, 0.92)]], 6, 1.0, 0.72)
    s.belt_end(end, s.plain(BOOT_DARK), BELT, a=(7, 14), up=0.024, long=0.115, off=0.060, sway=20)
    s.pouch(-66, BELT - 0.046, 0.042, (0.038, 0.042, 0.022), s.plain(HIDE), horn, tilt=0.06)


def frog(s):
    """What a weapon hangs in, at the left: a tongue of leather over the belt, and a loop round the sheath under its mouth."""
    hips = lambda v: {"hips": np.ones(len(v))}
    mouth, f = on_torso(76 * D, BELT - 0.050, 0.072)
    s.bones["belt"] = ("hips", tuple(map(float, mouth - [0.0238, 0.1120, 0.0359])))  # scene/figure.ts (hangAtHip) puts the sheath's mouth there
    s.bones["frog"] = ("hips", tuple(map(float, mouth)))  # the loop turns there with the sheath
    d = unit(np.array([0.30, -0.84, -0.42]))
    out = unit(f[2] - (f[2] @ d) * d)
    side = np.cross(d, out)
    hide = s.patch(120, 200, BOOT_DARK)
    for u in (0.12, 0.88):
        stitches(hide, [(u, 0.05), (u, 0.95)], HORN, 0.022, 9)
    top = [on_torso(77 * D, BELT + y, o)[0] for y, o in ((0.012, 0.034), (0.029, 0.045), (0.024, 0.056), (-0.016, 0.058))]
    path = np.array([*top, mouth - out * 0.0245 + d * 0.004, mouth - out * 0.0235 + d * 0.030])
    s.band(path, np.vstack([[[0, 1.0, 0]], [unit(f[2] + [0, 1.5, 0])], np.repeat(f[2][None], 2, 0), np.repeat(out[None], 2, 0)]), 0.044, 0.004, hide, hips)
    a = np.linspace(0, TAU, 21)
    c = mouth + d * 0.020
    ring_ = np.cos(a)[:, None] * side * 0.0430 + np.sin(a)[:, None] * out * 0.0245
    s.band(c + ring_, unit(ring_), 0.024, 0.0038, s.plain(HIDE), lambda v: {"frog": np.ones(len(v))})


def lower(s):
    top = 0.265
    legwear.tucked(s, TROUSERS, top, thread="#7b7480", patches=[(1, [(0.40, 0.555), (0.605, 0.535), (0.625, 0.665), (0.42, 0.690)], KNEE)])
    legwear.each(s, legwear.footwear, BOOT, top, off=0.010, sole="#2c1f1c", heel=0.020, cap=BOOT_DARK, counter=BOOT_DARK, laces=HORN, flare=0.006, peak=0.012, thread="#a5835c")


STRAP = (HIDE, BOOT_DARK, "#8d99a3", HORN)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    smock(s)
    collar(s)
    belt(s)


def outfit(s):
    lower(s)
    arms(s)
    smock(s)
    skirts(s)
    collar(s)
    belt(s)
    frog(s)
