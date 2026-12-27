"""Dorn, shieldbearer: he stands in front, and stays there.

As broad as a door: a heavy felt coat of deep blue with a quilted yoke, one pale band above its hem, closed at his
right with horn toggles; fat knitted cuffs, a girdle as wide as a hand, iron on his toes, a full beard.
"""

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import legwear
import planes
import relief
from body import CHIN, HEAD_Z, boot_point, head_point, on_torso, ring, sleeve, trunk, leg
from drawn import pen, tone, under, wedge
from beards import Beard
from herohair import Wig
from mesh import curve, smooth, spline
from outfits import D, Suit, boots, gloves, guige, legs, stitches, weave

FELT, FELT_DARK, THREAD, BAND = "#3c4a6e", "#28314f", "#28314f", "#c2b292"
KNIT, KNIT_DARK, HIDE, EDGE = "#7f838c", "#565a66", "#6b4834", "#432e25"
GLOVE, TROUSERS, BOOT, IRON, HORN = "#54402f", "#453c39", "#57402f", "#8d99a3", "#cdbb95"
SHADE = (0.68, 0.66, 0.80)
KNIT_SHADE = (0.76, 0.74, 0.82)
BELT = 1.030
LEG, UP = 0.945, -0.95 * 0.055


# --- his build: short, a barrel of a chest, a belly, a neck like a post -------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.04 * smooth(1.08, 1.30, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.105) ** 2))[..., None]
    return (np.array([1.20, 1, 1.27]) + girth * np.array([0.17, 0, 0.12]) + chest * np.array([1, 0, 0.2])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.178, 0.176, 0.160, 0.138, 0.118, 0.112, 0.07, 0.035, 0.026])
EAR = np.array([0.0860, CHIN + 0.0880, -0.0100])
JAW = planes.under_chin(planes.stout)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.stout, _wide, LEG, UP, hairline)


def build(p, worn=False):
    """A neck like a post: as wide as his jaw, and it runs out into the shoulders."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.30 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.18 * k)
    return q


# --- the coat ------------------------------------------------------------------------------------------------


def quilt(p, across, down, box=(0, 0, 1, 1), width=3.0):
    """Two sets of slanting seams, sewn over padding."""
    u0, v0, u1, v1 = box
    k = down / across
    lines = []
    for i in range(-down, across + down + 1):
        for lean in (1, -1):
            a, b = i / across, (i + lean * down) / across
            lines.append(((a, 0.0), (b, 1.0)))
    for (a, va), (b, vb) in lines:
        pts = [(a + (b - a) * t, va + (vb - va) * t) for t in np.linspace(0, 1, 24)]
        pts = [(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v) for u, v in pts if -1e-6 <= u <= 1 + 1e-6]
        if len(pts) > 1:
            p.line(pts, width / p.w, THREAD)
    return p


def sleeve_quilt(p):
    """The same quilting round the top of a sleeve only."""
    q = Image.new("L", (p.w, p.h), 0)
    pen_ = ImageDraw.Draw(q)
    for i in range(-5, 20):
        for lean in (1, -1):
            pen_.line([(i / 14 * p.w, 0.05 * p.h), ((i + lean * 5) / 14 * p.w, 0.27 * p.h)], fill=255, width=3)
    k = np.asarray(q.filter(ImageFilter.GaussianBlur(1.4)), np.float32) / 255
    p.emboss(lambda u, v: -1.8 * k)
    p.shade(1 - 0.40 * np.clip(k * 1.2, 0, 1))


FRONT = -19  # where the coat closes, towards his right


def bulge(a, t):
    """Padded, and a belly under it."""
    return 0.026 + 0.022 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.72) / 0.34) ** 2)) + 0.006 * smooth(0.5, 1, t)


def coat(s):
    p = s.patch(1100, 460, FELT)
    weave(p, 7, 0.022)
    tone(p, [wedge(0.37, 0.98, 0.31, 0.44, 0.05), wedge(0.66, 0.98, 0.72, 0.48, 0.055), wedge(0.09, 0.98, 0.13, 0.45, 0.05), wedge(0.90, 0.98, 0.86, 0.5, 0.045), [(0, 0.36), (1, 0.36), (1, 0.42), (0, 0.42)]], SHADE)
    relief.creased(p, [[(0.375, 0.98), (0.36, 0.78), (0.315, 0.55)], [(0.66, 0.98), (0.675, 0.8), (0.715, 0.6)], [(0.5 + 0.02, 0.98), (0.53, 0.86), (0.56, 0.76)]], 9, 1.1, 0.66)
    u = 0.5 + FRONT / 360
    p.rect(u, 0.3, 1, 0.3, FELT)
    relief.creased(p, [[(u, 0.0), (u + 0.002, 0.5), (u, 1.0)]], 12, 1.1, 0.66)
    stitches(p, [(u + 0.016, 0.38), (u + 0.018, 0.7), (u + 0.016, 0.99)], THREAD, 0.0030, 14)
    hi = lambda a: 1.402 - 0.012 * np.exp(-((a / 30) ** 2))
    s.wrap(BELT - 0.02, hi, bulge, p, rows=20, cols=61)
    # The yoke lies over it, padded and quilted, as low as the breast.
    y = s.patch(1200, 200, FELT)
    weave(y, 9, 0.02)
    tone(y, [[(0, 0.72), (0.25, 0.80), (0.5, 0.70), (0.75, 0.80), (1, 0.72), (1, 1), (0, 1)]], SHADE)
    relief.quilted(y, 44, 5, 0.52)
    y.rect(0, 0.90, 1, 1, FELT_DARK)
    low = lambda a: 1.272 + 0.026 * smooth(60, 100, np.abs(a)) - 0.016 * smooth(120, 180, np.abs(a))
    s.wrap(low, lambda a: 1.408 - 0.010 * np.exp(-((a / 30) ** 2)), lambda a, t: bulge(a, t * 0.36) + 0.010 + 0.004 * np.sin(np.pi * t), y, rows=9, cols=61, span=(FRONT, FRONT + 360), thick=0.008, lining=s.plain(FELT_DARK), uv=(0, 0, 1, 1))
    # Toggles of horn, each in a loop of cord.
    horn, cord = s.plain(HORN), s.plain(BAND)
    for yy, off in ((1.345, 0.038), (1.245, 0.038), (1.150, 0.045)):
        at, f = on_torso(FRONT * D, yy, off)
        s.part.tube([at + f[0] * 0.040, at + f[0] * 0.016 + f[1] * 0.007 + f[2] * 0.004, at - f[0] * 0.012 + f[1] * 0.004 + f[2] * 0.005, at - f[0] * 0.014 - f[1] * 0.004 + f[2] * 0.005, at + f[0] * 0.016 - f[1] * 0.007 + f[2] * 0.004, at + f[0] * 0.040], 0.0036, cord, trunk, sides=5)
        s.part.tube([at + f[1] * 0.022 + f[2] * 0.007 - f[0] * 0.012, at + f[2] * 0.012 - f[0] * 0.010, at - f[1] * 0.022 + f[2] * 0.007 - f[0] * 0.006], np.array([0.0045, 0.0085, 0.0045]), horn, trunk, sides=7)


def coat_weights(s):
    return s.drops(BELT, 0.085, (0.68, 0.17), (0.83, -0.16), BELT - 0.46, 54)


def flap(s, lo, hi, long, off, seed, folds=()):
    """The coat below the girdle: it stands away from the thighs and goes with them."""
    a = np.linspace(lo, hi, max(9, int((hi - lo) / 6)))
    t = np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    u = (aa - lo) / (hi - lo) * 2 - 1
    d = long * tt
    half = curve([0, 0.08, 0.16, 0.6], [0.147, 0.166, 0.166, 0.161])(d) + off + 0.07 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.104, 0.118, 0.124, 0.124])(d) + off + 0.15 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.096, 0.118, 0.126, 0.126])(d) + off + 0.15 * d
    lift = 0
    for f in folds:
        lift = lift - 0.022 * smooth(0.05, 0.9, tt) * np.exp(-(((u - f - 0.05 * tt) / 0.10) ** 2))
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.2)
    q = np.stack([x, BELT - d, z], -1)
    w = int(1500 * (hi - lo) / 360)
    p = s.patch(w, 400, FELT)
    weave(p, seed, 0.022)
    p.rect(0, 0.775, 1, 0.905, BAND)
    p.emboss(lambda u, v: 1.7 * smooth(0.770, 0.780, v) * smooth(0.910, 0.900, v))
    if lo > -100:  # where the hammer hangs against the coat it wore through
        relief.mended(p, [(0.60, 0.36), (0.695, 0.34), (0.70, 0.60), (0.61, 0.61)], FELT_DARK, BAND, 0.85)
    f01 = [(f + 1) / 2 for f in folds]
    k = 360 / (hi - lo)
    tone(p, [wedge(f + 0.006 * k, 0.03, f + 0.012 * k, 1.0, 0.030 * k) for f in f01] + [under(0.13, 0.012, 3)], SHADE)
    relief.creased(p, [[(f, 0.04), (f + 0.002 * k, 0.5), (f, 0.97)] for f in f01], 10, 1.1, 0.66)
    relief.creased(p, [[(0, 0.775), (0.5, 0.775), (1, 0.775)], [(0, 0.905), (0.5, 0.905), (1, 0.905)]], 7, 1.1, 0.66)
    edge = 0.010 * k
    relief.creased(p, [[(edge, 0.03), (edge, 0.5), (edge, 0.99)], [(1 - edge, 0.03), (1 - edge, 0.5), (1 - edge, 0.99)]], 7, 1.1, 0.66)
    s.part.sheet(q, 0.010, p, coat_weights(s), away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(FELT_DARK))


def skirts(s):
    # Split before, where it closes, and behind, for a man who has to stride.
    flap(s, -178, FRONT + 5, 0.455, 0.024, 21, (-0.50, 0.28))
    flap(s, FRONT - 3, 182, 0.463, 0.032, 22, (-0.58, 0.02, 0.52))


def ribs(p, n, k=1.0):
    """Knitted in ribs."""
    relief.ribbed(p, n, down=9)
    return p


def arms(s):
    m = s.part.mark()
    p = s.patch(460, 520, FELT)
    weave(p, 24, 0.018)
    sleeve_quilt(p)
    p.rect(0, 0.262, 1, 0.292, FELT_DARK)
    tone(p, [wedge(0.32, 0.99, 0.26, 0.62, 0.12), wedge(0.68, 0.99, 0.74, 0.66, 0.13), [(0, 0.292), (1, 0.292), (1, 0.33), (0, 0.33)]], SHADE)
    relief.creased(p, [[(0.30, 0.99), (0.28, 0.82), (0.24, 0.66)], [(0.70, 0.98), (0.72, 0.84), (0.77, 0.70)], [(0.28, 0.58), (0.48, 0.63), (0.70, 0.57)], [(0.34, 0.68), (0.50, 0.72), (0.66, 0.67)]], 9, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.146, 0.345, 9), np.linspace(0.365, 0.555, 9)])
    off = np.interp(x, [0.146, 0.19, 0.24, 0.30, 0.45, 0.52, 0.555], [0.018, 0.027, 0.032, 0.034, 0.038, 0.034, 0.024])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0045 * np.cos(5 * a + 1) * smooth(0.34, 0.46, xx), drop=0.010 * smooth(0.30, 0.45, x))
    k = ribs(s.patch(620, 150, KNIT), 22)
    tone(k, [[(0, 0.68), (1, 0.62), (1, 1), (0, 1)]], KNIT_SHADE)
    c = np.array([0.528, 0.531, 0.545, 0.575, 0.602, 0.616, 0.619])
    sleeve(s.part, c, [0.016, 0.034, 0.042, 0.043, 0.040, 0.030, 0.006], k, drop=np.full(7, 0.007), cap=False)
    s.part.mirror(m)
    gloves(s, GLOVE)


def collar(s):
    """Stands up to the beard, open before, quilted outside."""
    p = s.patch(900, 150, FELT)
    weave(p, 31, 0.02)
    relief.quilted(p, 34, 5, 0.52)
    p.rect(0, 0, 1, 0.10, FELT_DARK)
    tone(p, [[(0, 0.74), (0.5, 0.66), (1, 0.74), (1, 1), (0, 1)]], SHADE)
    s.collar(p, lo=1.372, hi=1.462, r0=0.098, r1=0.092, gap=24, thick=0.010, flare=0.020, point=-0.020, lining=s.plain(FELT_DARK))
    # What he wears under it closes the neck.
    k = ribs(s.patch(500, 100, KNIT_DARK), 26)
    s.collar(k, lo=1.36, hi=1.418, r0=0.076, r1=0.060, gap=0, thick=0.008, lining=s.plain(KNIT_DARK))


# --- girdle, legs --------------------------------------------------------------------------------------------


def girdle(s):
    b = s.patch(1100, 130, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v)
    relief.tooled(b, HORN, 0.09, 90)
    relief.creased(b, [[(0.30, 0.30), (0.32, 0.55), (0.31, 0.78)], [(0.70, 0.26), (0.68, 0.5), (0.69, 0.74)]], 8, 1.2, 0.7)
    s.belt(BELT + 0.004, 0.098, 0.012, 0.050, b)
    iron = s.plain(IRON, "metal")
    # Its end lies over it before his belly, a second layer. Two straps are sewn under that end; they run through two
    # buckles, which tabs hold on the girdle itself, and on through a keeper.
    mid = BELT + 0.004
    end = s.patch(300, 130, HIDE)
    end.shade(lambda u, v: 1.14 - 0.2 * v)
    end.rect(0.955, 0, 1, 1, EDGE)
    stitches(end, [(0.93, 0.06), (0.93, 0.94)], HORN, 0.010, 9)
    stitches(end, [(0.02, 0.09), (0.93, 0.09)], HORN, 0.010, 20)
    stitches(end, [(0.02, 0.91), (0.93, 0.91)], HORN, 0.010, 20)
    s.strap([(-46, mid), (-28, mid), (-10, mid)], 0.096, 0.007, 0.0605, end, n=13, whole=True)
    dark = s.plain(EDGE)
    for i, dy in enumerate((0.024, -0.024)):
        y = mid + dy
        for a_ in np.linspace(12, 24, 2):  # the tab, folded round the buckle's bar and riveted
            at, f = on_torso(a_ * D, y, 0.066)
            if a_ > 12:
                s.knob(at, f, 0.0050, iron, trunk)
        s.strap([(8, y), (17, y), (27, y)], 0.024, 0.004, 0.0615, s.plain(HIDE), n=7)
        tip = (40, 45)[i]
        ways = [(-13, 0.0600), (-8, 0.0660), (2, 0.0665), (9, 0.0715), (16, 0.0715), (28, 0.0680), (tip, 0.0660)]
        fine = spline(np.array(ways) * [1 / 60, 10], 20) / [1 / 60, 10]
        spots = [on_torso(a_ * D, y - 0.004 * smooth(26, 46, a_), off) for a_, off in fine]
        s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.019, 0.004, dark, trunk)
        at, f = on_torso(9 * D, y, 0.0680)
        s.buckle(at, f, 0.0135, 0.0150, iron, trunk, 0.0032)
        s.part.tube([at - f[0] * 0.013 + f[2] * 0.006, at + f[2] * 0.0095, at + f[0] * 0.014 + f[2] * 0.0065], 0.0020, iron, trunk, sides=5)
        for a_ in (18, 23):  # holes it does not use
            q, f = on_torso(a_ * D, y, 0.0745)
            s.part.blob(q, (0.0022, 0.0022, 0.0010), s.plain("#1c1412"), trunk, axes=f, n=5)
        at, f = on_torso(32 * D, y, 0.0660)
        s.band([at - f[1] * 0.0135 - f[2] * 0.004, at - f[1] * 0.012 + f[2] * 0.0065, at + f[1] * 0.012 + f[2] * 0.0065, at + f[1] * 0.0135 - f[2] * 0.004], [-f[1] + f[2], f[2], f[2], f[1] + f[2]], 0.009, 0.0025, s.plain(HIDE), trunk)
    # A pouch of stones, and his hammer in a loop, at his right.
    s.pouch(-52, BELT - 0.075, 0.052, (0.046, 0.050, 0.028), s.plain(HIDE), s.plain(HORN), tilt=0.05)
    at, f = on_torso(-88 * D, BELT - 0.040, 0.062)
    near = lambda v: {"hips": np.full(len(v), 0.7), "rightUpperLeg": np.full(len(v), 0.3)}
    top = at + f[1] * 0.030 + f[2] * 0.008
    s.part.tube([top, at - f[1] * 0.10 + f[2] * 0.016, at - f[1] * 0.215 + f[2] * 0.034], 0.0095, s.plain("#7a5a3c"), near, sides=7)
    head = top + f[1] * 0.012
    s.part.blob(head, (0.044, 0.019, 0.019), iron, near, axes=np.array([f[0], f[1], f[2]]), square=(0.35, 0.35), n=6)
    s.part.tube([at + f[0] * 0.022 + f[2] * -0.004, at + f[0] * 0.016 + f[2] * 0.020, at - f[0] * 0.016 + f[2] * 0.020, at - f[0] * 0.022 + f[2] * -0.004], 0.006, s.plain(EDGE), near, sides=6, flat=0.5)


def lower(s):
    legwear.tucked(s, TROUSERS, 0.300, loose=0.1, depth=0.007)
    legwear.each(s, legwear.footwear, BOOT, 0.300, off=0.014, sole="#2c1f1c", heel=0.024, flare=0.006, garters=(0.180,), strap=HIDE, clasp=s.plain(IRON, "metal"), counter="#46301f", cuff=(HIDE, 0.050))
    m = s.part.mark()
    iron = s.patch(260, 120, IRON)
    relief.dents(iron, [(0.30, 0.40, 0.05), (0.62, 0.62, 0.06), (0.80, 0.30, 0.04)], 1.2)
    tone(iron, [[(0, 0.6), (0.5, 0.72), (1, 0.6), (1, 1), (0, 1)]], (0.70, 0.70, 0.80))
    a = np.linspace(-62, 62, 17) * D
    y = np.array([0.078, 0.070, 0.056, 0.040, 0.024, 0.012])
    aa, yy = np.meshgrid(a, y)
    # Its upper edge falls towards the sides.
    yy = yy * (1 - 0.30 * (np.abs(aa) / (62 * D)) ** 2)
    q = legwear.on_foot(aa, yy, 0.0185, 0.024)
    s.part.sheet(q, 0.004, iron, leg, away=np.stack([y * 0 + 0.09, y, y * 0 + 0.02], 1))
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:dorn")
    lower(s)
    coat(s)
    skirts(s)
    arms(s)
    guige(s, HIDE, EDGE, s.plain(IRON, "metal"), BAND)
    collar(s)
    girdle(s)
    s.bones["belt"] = ("hips", (0.226, 0.935, 0.020))  # where a sword hangs, clear of his girth
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard ------------------------------------------------------------------------------------------


def hair():
    """Cropped close at the sides, longer on top and combed back with wet hands; one lock never stays. The beard is the larger half of it."""
    h = Wig("dorn", 9, [32.6, 31.0, 27, 21, 19, 11, 6.5, 5.0], base=196, ground=166, head=planes.stout())
    h.nape(((174, 6.4, 2.7), (156, 7.0, 2.7), (138, 8.4, 2.7), (120, 11.4, 2.5), (108, 20.0, 2.2)), before=11.0)
    h.fringe(180)
    for m in (-1, 1):
        for a, y, w, o, light in ((58, 29.5, 2.9, 2.0, 0), (62, 33.4, 3.3, 2.6, 1), (86, 26.6, 3.0, 2.2, 0)):
            h.put([(a - 6, y - 0.5, 0.8), (a + 14, y + 1.0, o + 0.6), (a + 40, y - 1.4, o + 1.2), (a + 64, y - 5.0, o + 1.6)], w, 2, (0.46, 0.05) if light else None, 0.7, m, whorl=False, root=0.55, belly=0.4, tip=1.2)
    for a, end, off, w, light in ((180, 14.5, 2.3, 4.6, 1), (150, 16.0, 2.5, 4.6, 0), (-150, 15.4, 2.5, 4.6, 0), (122, 19.5, 2.8, 4.4, 1), (-122, 20.5, 2.8, 4.4, 1)):
        h.put([(a, 41, 1.8), (a, 35, 3.4), (a, (34 + end) / 2, 3.4), (a * 0.98, end, off)], w, 2, (0.40, 0.05) if light else None, belly=0.55, tip=1.3)
    h.cap(9.0, 2.4)
    for x, dx, w, rise, long, light in ((0.74, 0.12, 0.034, 4.2, 104, None), (-0.74, -0.12, 0.034, 4.2, 100, None), (0.46, 0.12, 0.038, 6.2, 116, (0.40, 0.05)), (-0.48, -0.12, 0.038, 5.8, 112, None), (0.16, 0.10, 0.038, 7.8, 124, None), (-0.18, -0.08, 0.038, 8.0, 120, (0.42, 0.05))):
        h.swept([(x, 25 + 11 * abs(x), 0.5), (x + 0.05 * dx, 41 + 8 * abs(x), rise * 0.74), (x + 0.3 * dx, 66, rise * 0.88), (x + 0.7 * dx, 0.55 * long + 32, rise * 0.84), (x + dx, long + 14, rise * 0.80)], w, light, 2, n=20, root=0.55, belly=0.42)
    h.put([(5.0, 35.6, 3.0), (8.0, 34.2, 4.6), (10.4, 30.0, 4.2), (10.2, 25.0, 2.9)], 1.5, 1, None, front=True, whorl=False, root=0.4, belly=0.4)
    beard(h)
    return h


def beard(h):
    """Full and square, as wide as his jaw, down to the collar of the coat."""
    b = Beard(h, _wide, narrow=0.10)
    side = [(0, -10.6, 0.2), (8.5, -7.0, 0), (17, -10.0, 0.3), (26, -5.6, 0), (35, -7.4, 0.5), (44, -4.0, 0), (54, -5.0, 0.9), (63, -1.4, 0), (72, -1.0, 0.6), (81, 4.4, 0), (90, 9.0, 0.1)]
    hem = [(-a, y + 0.7 * (k % 4 == 2) - 0.6 * (k % 4 == 0), o) for k, (a, y, o) in list(enumerate(side))[:0:-1]] + side
    top = [(0, 6.0), (9, 6.0), (18, 7.0), (30, 9.4), (44, 9.8), (58, 10.6), (70, 13.6), (80, 18.6), (92, 21.0)]
    b.row(top, hem, [(0, 0.1), (0.14, 1.0), (0.4, 2.4), (0.7, 2.8), (1, 1.6)], base=182, light=None, seed=3)
    # The shorter row over it, a lock over each notch.
    over = [(0, -5.0, 0.3), (10, -1.6, 0), (20, -3.6, 0.6), (31, 0.6, 0), (42, 0.4, 0.9), (54, 2.6, 0), (66, 3.4, 0.6), (77, 9.0, 0), (87, 13.0, 0.0)]
    hem = [(-a + 1.5, y - 0.6 * (k % 4 == 0), o) for k, (a, y, o) in list(enumerate(over))[:0:-1]] + over
    b.row([(a, y - 0.15) for a, y in top], hem, [(0, 0.2), (0.2, 1.7), (0.5, 3.3), (0.8, 3.7), (1, 3.3)], base=200, light=0.46, seed=5)
    # Two halves from under the nose, out and down over the corners of the mouth, and a tuft under the lip.
    b.locks([
        ([(0.5, 6.1, 0.2), (0.2, 4.6, 1.9), (-0.6, 2.4, 3.2), (-1.4, -0.4, 4.0)], 1.25, 1, None, 1),
        ([(-2, 10.3, 0.4), (9, 10.2, 1.1), (20, 8.4, 1.3), (29, 5.0, 2.4), (33, 1.6, 3.7)], 1.75, 2, (0.40, 0.05), 1),
        ([(-2, 10.3, 0.4), (9, 10.2, 1.1), (20, 8.2, 1.3), (29, 4.6, 2.4), (34, 0.9, 3.7)], 1.75, 2, (0.40, 0.05), -1),
    ])
