"""Ilse, spearwoman: tall and straight, and she lets nobody come nearer than her spear is long.

A shirt of mail under a slate-coloured tunic, split before and behind, with a white heron as large as her back; a steel
collar that closes in front with a hook, long leather gauntlets, steel cups strapped over the knees. Ash-blond hair, tied
low and brought forward over her right shoulder, so that it leaves the heron free.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, KNEE, hand, on_torso, ring, sleeve, trunk
from drawn import tone, under
from elin import shaded
from herohair import Wig
from mesh import METALS, TAU, curve, smooth, spline, unit
from outfits import D, Suit, sling, weave

SLATE, SLATE_DARK, PIPING = "#475b5f", "#303f45", "#a9a48f"
STEEL, STEEL_LOW, STEEL_WORN, CUT = "#7d8893", "#5f6973", "#a0abb3", "#30353d"
METALS.update((STEEL, STEEL_LOW, STEEL_WORN, CUT))
MAIL = "#7a8088"
METALS.add(MAIL)
FEATHERS, FEATHERS_LOW, BEAK = "#e4e0d2", "#a9adb0", "#c08a3c"
HIDE, HIDE_DARK, GLOVE, TROUSERS, BOOT = "#64452f", "#38281f", "#46332b", "#5b4a3d", "#3d3029"
COOL = (0.70, 0.70, 0.78)
WAIST = 1.030
# How far the mail and the tunic stand off her: her tail lies on them, not in them (`COLLIDERS` in pack.py).
PADDING = [
    *(("chest", (0.08 * m, 0.20, 0.035), (0.07 * m, 0.02, 0.045), 0.083) for m in (1, -1)),
    *(("chest", (0.120 * m, 0.19, 0.022), (0.110 * m, 0.04, 0.022), 0.078) for m in (1, -1)),
    ("chest", (0.125, 0.195, -0.012), (-0.125, 0.195, -0.012), 0.078),
    ("rightUpperArm", (-0.01, 0, 0), (-0.20, 0, 0), 0.066),
]
LEG = 1.035
UP = 0.95 * (LEG - 1)


# --- her build: tall, straight shoulders, a long face ---------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.03 * smooth(1.10, 1.32, y)[..., None]
    waist = 0.075 * np.exp(-(((y - 1.090) / 0.075) ** 2))[..., None]
    hips = 0.020 * np.exp(-(((y - 0.93) / 0.075) ** 2))[..., None]
    return (np.array([0.985, 1, 0.985]) + chest * np.array([1, 0, 0]) + (hips - waist) * np.array([1, 0, 0.8])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.176, 0.174, 0.166, 0.150, 0.130, 0.112, 0.104, 0.066, 0.034, 0.026])
EAR = np.array([0.0785, CHIN + 0.0880, -0.0095])
JAW = planes.under_chin(planes.noble, 0.0012, runs_out=42, ends=(84, 40), high=0.0190)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.noble, _wide, LEG, UP, hairline, breast=1.36)


# --- mail -----------------------------------------------------------------------------------------------------------------


def shirt(s):
    s.wrap(1.16, 1.405, 0.007, relief.mail(s.patch(1200, 330, MAIL), 56, 32, 0.42), rows=14, cols=49)
    m = s.part.mark()
    p = relief.mail(s.patch(560, 960, MAIL), 21, 48, 0.42)
    x = np.linspace(0.150, 0.500, 24)
    sleeve(s.part, x, np.interp(x, [0.150, 0.20, 0.25, 0.36, 0.46, 0.50], [-0.002, 0.006, 0.013, 0.014, 0.017, 0.010]), p, run=0.16, push=lambda a, xx: 0.0030 * np.sin(xx * 80 + 2 * np.cos(a)) * smooth(0.28, 0.34, xx))
    s.part.mirror(m)


# --- the heron ------------------------------------------------------------------------------------------------------------


def heron(p, u, v, tall):
    """Standing on one leg, its wings half open. (u, v): the middle of its breast; `tall` in shares of the patch's height."""
    k = tall * p.h
    at = lambda q: [(u + x * k / p.w, v + y * k / p.h) for x, y in q]
    draw = lambda q, colour, n=60: p.poly(at(spline(np.array([*q, q[0]], float), n)), colour)
    line = lambda q, w, colour: p.line(at(spline(np.array(q, float), 24)), w * k / p.w, colour)
    # The legs, one drawn up.
    line([(0.015, 0.16), (0.02, 0.30), (0.012, 0.47)], 0.020, BEAK)
    line([(0.012, 0.47), (0.055, 0.485)], 0.018, BEAK)
    line([(0.012, 0.47), (-0.03, 0.483)], 0.016, BEAK)
    line([(-0.03, 0.15), (-0.075, 0.25), (-0.035, 0.30), (0.0, 0.335)], 0.018, BEAK)
    # The far wing, raised behind the neck; then body and tail; then the near wing.
    draw([(0.00, -0.02), (-0.05, -0.16), (-0.16, -0.30), (-0.30, -0.40), (-0.27, -0.29), (-0.33, -0.27), (-0.27, -0.18), (-0.31, -0.13), (-0.20, -0.06), (-0.10, 0.04)], FEATHERS_LOW)
    draw([(0.07, -0.08), (0.10, 0.02), (0.05, 0.13), (-0.06, 0.17), (-0.20, 0.20), (-0.29, 0.19), (-0.20, 0.10), (-0.10, -0.02), (0.0, -0.08)], FEATHERS)
    # The neck: an S, thicker below.
    neck = spline(np.array([(0.03, 0.0), (0.095, -0.08), (0.075, -0.17), (0.02, -0.25), (0.035, -0.34), (0.09, -0.385)], float), 40)
    w = np.interp(np.linspace(0, 1, 40), [0, 0.35, 0.7, 1], [0.060, 0.036, 0.023, 0.026])
    d = unit(np.gradient(neck, axis=0))
    n = np.stack([-d[:, 1], d[:, 0]], 1) * w[:, None]
    p.poly(at(np.vstack([neck + n, (neck - n)[::-1]])), FEATHERS)
    draw([(0.055, -0.40), (0.10, -0.425), (0.145, -0.405), (0.15, -0.375), (0.10, -0.355), (0.06, -0.365)], FEATHERS, 40)
    p.poly(at([(0.135, -0.412), (0.33, -0.372), (0.135, -0.368)]), BEAK)
    line([(0.11, -0.405), (0.04, -0.420), (-0.03, -0.395), (-0.08, -0.345)], 0.017, SLATE_DARK)  # the plume behind its eye
    p.dot(*at([(0.122, -0.398)])[0], 0.0085 * k / p.w, SLATE_DARK)
    draw([(0.04, -0.03), (-0.05, -0.10), (-0.17, -0.12), (-0.30, -0.08), (-0.40, 0.00), (-0.31, 0.01), (-0.35, 0.07), (-0.25, 0.065), (-0.26, 0.125), (-0.15, 0.10), (-0.04, 0.09), (0.03, 0.05)], FEATHERS)
    for q in ([(-0.02, -0.04), (-0.16, -0.05), (-0.30, 0.005)], [(-0.02, 0.0), (-0.14, 0.005), (-0.25, 0.062)], [(-0.01, 0.035), (-0.09, 0.05), (-0.16, 0.095)], [(0.045, -0.03), (0.02, 0.06), (-0.05, 0.095), (-0.15, 0.105)], [(-0.06, -0.12), (-0.15, -0.21), (-0.265, -0.29)]):
        line(q, 0.0095, SLATE_DARK)
    return p


# --- the tunic ------------------------------------------------------------------------------------------------------------


LONG = 1.378 - WAIST + 0.02  # of the tunic above the belt
# What the belt draws in above it: (points, deep, wide). None runs into the heron; there the cloth lies flat.
PULLS = [
    ([(20, 0.66), (27, 0.82), (24, 1.02)], 0.0095, 0.013), ([(52, 0.54), (47, 0.78), (52, 1.02)], 0.0125, 0.016), ([(80, 0.46), (86, 0.74), (82, 1.02)], 0.0130, 0.017),
    ([(112, 0.58), (107, 0.80), (112, 1.02)], 0.0115, 0.015), ([(143, 0.84), (146, 0.93), (143, 1.02)], 0.0080, 0.012),
    ([(340, 0.72), (334, 0.86), (337, 1.02)], 0.0090, 0.013), ([(309, 0.52), (315, 0.76), (309, 1.02)], 0.0125, 0.016), ([(282, 0.44), (276, 0.72), (280, 1.02)], 0.0130, 0.017),
    ([(250, 0.60), (254, 0.82), (249, 1.02)], 0.0110, 0.015), ([(214, 0.85), (211, 0.93), (215, 1.02)], 0.0080, 0.012),
]
# And the folds it falls in below: (angle, deep, from, to, lean), shallow at the sides, where it goes over a knee when she sits.
FOLDS = [(24, 0.013, 0.02, 1, 3), (50, 0.011, 0.25, 1, 4), (78, 0.013, 0.0, 1, 2), (108, 0.012, 0.2, 1, -2), (136, 0.016, 0.0, 1, -3), (160, 0.012, 0.3, 1, -2),
         (203, 0.013, 0.2, 1, 3), (228, 0.016, 0.0, 1, 2), (256, 0.012, 0.25, 1, 3), (284, 0.013, 0.0, 1, -2), (312, 0.011, 0.2, 1, -4), (337, 0.013, 0.05, 1, -3)]


def tunic(s):
    """Closed in front from the breast to the belt; the heron has the whole of her back."""
    p = s.patch(1900, 800, SLATE)
    weave(p, 7, 0.006)
    ways = [[(a / 360, v) for a, v in way] for way, _, _ in PULLS]
    tone(p, [shaded(spline(np.array(w), 12), 0.026) for w in ways], COOL)
    relief.creased(p, ways, 11, 0.8, 0.66)
    relief.sewn(p, lambda q: heron(q, 0.524, 0.46, 0.74))
    relief.creased(p, [[(0.004, 0), (0.004, 0.5), (0.004, 1)], [(0.996, 0), (0.996, 0.5), (0.996, 1)]], 11, 1.1, 0.66)
    far = lambda a: np.minimum(np.abs(a), 360 - np.abs(a))
    hi = lambda a: 1.378 - 0.062 * np.exp(-((far(a) / 40) ** 2)) - 0.004 * np.exp(-(((far(a) - 90) / 24) ** 2)) - 0.004 * np.exp(-(((180 - far(a)) / 40) ** 2))
    # It blouses a little over the belt.
    out = lambda a, t: 0.017 + 0.013 * np.exp(-(((t - 0.80) / 0.16) ** 2)) - relief.creases(a, t, PULLS, LONG)
    g = s.wrap(WAIST - 0.02, hi, out, p, rows=26, cols=121, span=(0, 360), thick=0.005, lining=s.plain(SLATE_DARK))
    s.rim(g[0] + [0, 0.001, 0], 0.0042, s.plain(PIPING), trunk)
    # Three flat clasps of iron hold it shut.
    iron = s.plain(STEEL_LOW, "metal")
    for y in (1.272, 1.196, 1.120):
        at, f = on_torso(0, y, 0.025)
        for m in (-1, 1):
            s.part.blob(at + f[0] * 0.013 * m, (0.012, 0.0075, 0.004), iron, trunk, axes=f, square=(0.6, 0.6), n=6)


def flap(s, lo, hi, seed):
    a, t = np.linspace(lo, hi, 65), np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    folds = [((f - lo) / (hi - lo), f, *rest) for f, *rest in FOLDS if lo < f < hi]
    d = 0.385 * tt * pleats.hem(aa, seed, 0.012, FOLDS)
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.168, 0.172, 0.174])(d) + 0.026 + 0.115 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + 0.026 + 0.130 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + 0.026 + 0.160 * d
    lift = -pleats.dips(aa, tt, FOLDS, 6.5)
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    p = s.patch(700, 440, SLATE)
    weave(p, seed, 0.006)
    ways = [[(f + lean / (hi - lo) * v, v) for v in (max(start, 0.05), (start + 1) / 2, 0.94)] for f, _, _, start, _, lean in folds]
    tone(p, [under(0.11, 0.012, 4)] + [shaded(spline(np.array(w), 12), 0.040) for w in ways], COOL)
    relief.creased(p, ways, 9, 0.9, 0.66)
    if lo < 90 < hi:  # a spear went through here once
        relief.mended(p, [(0.30, 0.42), (0.415, 0.40), (0.43, 0.60), (0.31, 0.62)], SLATE_DARK, PIPING)
    g = np.stack([x, WAIST + 0.006 - d, z], -1)
    # Its edge: a band of the darker cloth, sewn on, corded in the pale of the piping.
    face = relief.Surface(g, (0, 0.8, 0))
    relief.braid(s.part, face, relief.hemmed(face, 0.019), relief.seam_band(s.patch(240, 90, SLATE_DARK), SLATE_DARK, PIPING), s.low, s.plain(PIPING))
    s.part.sheet(g, 0.007, p, s.low, away=np.stack([t * 0, WAIST - d.mean(1), t * 0], 1), lining_patch=s.plain(SLATE_DARK))


def belt(s):
    b = s.patch(900, 80, HIDE)
    relief.tooled(b, "#a08054", stitches=70)
    s.belt(WAIST + 0.004, 0.050, 0.009, 0.035, b)
    end = s.patch(80, 300, HIDE)
    relief.creased(end, [[(0.15, 0.24), (0.5, 0.27), (0.85, 0.23)]], 8)
    relief.engraved(end, [[(0.16, 0.0), (0.16, 0.95)], [(0.84, 0.0), (0.84, 0.95)]], 0.05, 1.3, 0.6)
    relief.studs(end, [(0.5, v) for v in (0.42, 0.54, 0.66)], 0.06, -1.8, HIDE_DARK)
    end.rect(0, 0.86, 1, 1, STEEL_WORN)
    s.belt_end(end, s.plain(HIDE_DARK), WAIST + 0.004, a=(-22, -15), up=0.022, long=0.160, off=0.052, sway=-20)
    iron = s.plain(STEEL_WORN, "metal")
    at, f = on_torso(0, WAIST + 0.004, 0.046)
    s.buckle(at, f, 0.026, 0.027, iron, trunk, 0.0042)
    way = [on_torso(-24 * D, WAIST + 0.004 + y, 0.046)[0] for y in (0.030, 0.0, -0.030)]
    s.part.tube(way, 0.0085, s.plain(HIDE_DARK), trunk, sides=6, up=on_torso(-24 * D, WAIST)[1][2], flat=0.45)


# --- steel ----------------------------------------------------------------------------------------------------------------


def collar(s):
    """Two halves of steel, hinged behind, hooked in front: a band round the neck and a rim that lies on the mail."""
    worn, dark = s.plain(STEEL_WORN, "metal"), s.plain(CUT)
    p = s.patch(1000, 150, STEEL)
    relief.engraved(p, [[(0, 0.30), (1, 0.30)], [(0, 0.74), (1, 0.74)]], 7 / 1000)
    hold = lambda q: {"chest": 0 * q[:, 0] + 0.75, "neck": 0 * q[:, 0] + 0.25}
    g = s.collar(p, lo=1.386, hi=1.440, r0=0.088, r1=0.078, gap=0, thick=0.006, flare=0.004, point=-0.010, lining=dark, weights=hold)
    s.rim(g[0], 0.0042, worn, hold)
    # The rim below it, wider and flatter.
    a = np.linspace(0, 360, 49)
    t = np.linspace(0, 1, 6)
    aa, tt = np.meshgrid(a, t)
    far = np.minimum(aa, 360 - aa)
    out = tt * (0.022 + 0.012 * np.exp(-((far / 40) ** 2)))
    x, z = ring(aa * D, 0.087 + out * 1.25, 0.086 + out, 0.096 + out, 2)
    y = 1.399 - out * (0.20 + 1.0 * np.exp(-((far / 46) ** 2)) + 0.15 * np.exp(-(((180 - far) / 40) ** 2)))
    q = s.patch(1000, 130, STEEL)
    q.rect(0, 0, 1, 0.16, CUT)
    relief.engraved(q, [[(0, 0.76), (1, 0.76)]], 7 / 1000)
    s.part.sheet(np.stack([x, y, z - 0.014], -1), 0.005, q, "chest", away=np.stack([t * 0, y.mean(1) - 0.05, t * 0 - 0.014], 1), lining_patch=dark)
    # Where the halves meet: a dark joint, and a hook over a stud.
    up = np.array([0, 1.0, 0])
    face = np.array([[1.0, 0, 0], up, [0, 0, 1.0]])
    at = np.array([0, 1.408, g[3, 0, 2] + 0.004])
    s.part.tube([at + up * 0.026 - [0, 0, 0.002], at - up * 0.020 + [0, 0, 0.004]], 0.0022, dark, hold, sides=5)
    s.part.tube([at + [-0.026, 0.002, -0.001], at + [-0.010, 0.004, 0.005], at + [0.012, 0.004, 0.005], at + [0.017, -0.004, 0.005]], 0.0042, worn, hold, sides=6)
    s.knob(at + [0.013, 0.001, 0.003], face, 0.0075, s.plain(STEEL_LOW, "metal"), hold)
    s.knob(at + [-0.026, 0.002, -0.002], face, 0.0070, s.plain(STEEL_LOW, "metal"), hold)


def knees(s):
    """A steel cup over each knee, and the strap behind it that holds it."""
    m = s.part.mark()
    k = s.patch(420, 380, STEEL)
    relief.plated(k, 0.09, seed=3, dent=4)
    c = np.array([KNEE[0], KNEE[1] + 0.012, KNEE[2]])
    u, v = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(1, -1, 13))
    y = v * np.where(v > 0, 0.043, 0.056) - 0.024 * (1 - np.abs(u)) * (v < 0) * -v + 0.014 * (1 - np.abs(u)) * (v > 0) * v
    phi = u * 72 * D * (1 - 0.32 * np.abs(v) ** 2)
    r = 0.076 * (0.45 + 0.55 * math.cos(0.45) / np.cos(np.abs(phi) - 0.45)) * (1 - 0.18 * np.abs(v) ** 2.6)
    q = c + np.stack([r * np.sin(phi) * 0.98, y, r * np.cos(phi) * 1.03], -1)
    half = lambda w: {"leftUpperLeg": np.full(len(w), 0.5), "leftLowerLeg": np.full(len(w), 0.5)}
    s.part.sheet(q, 0.006, k, half, away=c, lining_patch=s.plain(CUT))
    s.rim(np.concatenate([q[0], q[1:, -1], q[-1, -2::-1], q[-2::-1, 0]]), 0.0036, s.plain(STEEL_WORN, "metal"), half, up=(0, 0, 1))
    b = np.linspace(62, 298, 17) * D
    way = c + np.stack([0.071 * np.sin(b), b * 0, 0.071 * np.cos(b)], 1)
    s.band(way, unit(way - c), 0.020, 0.004, s.plain(HIDE_DARK), half)
    s.part.mirror(m)


# --- arms and legs --------------------------------------------------------------------------------------------------------


def gauntlets(s):
    m = s.part.mark()
    g = s.patch(300, 300, GLOVE)
    weave(g, 25, 0.03)
    hand(s.part, g)
    q = s.patch(360, 380, GLOVE)
    weave(q, 26, 0.012)
    relief.creased(q, [[(0.15, 0.62), (0.45, 0.67), (0.75, 0.61)], [(0.30, 0.72), (0.55, 0.75), (0.80, 0.71)], [(0.22, 0.82), (0.5, 0.86), (0.75, 0.81)], [(0.62, 0.16), (0.60, 0.28), (0.64, 0.38)]], 7)
    xs = np.array([0.436, 0.438, 0.47, 0.51, 0.56, 0.60, 0.628])
    rows = sleeve(s.part, xs, [0.010, 0.036, 0.029, 0.021, 0.013, 0.009, 0.003], q, cap=False)
    # The cuff is bound, and a strap with a buckle draws it in at the wrist.
    s.rim(rows[1], 0.0052, s.plain(HIDE), "leftLowerArm", up=(1, 0, 0))
    ring_ = (rows[3] + rows[4])[:-1] / 2
    mid = ring_.mean(0)
    s.band(ring_ + unit(ring_ - mid) * 0.002, unit(ring_ - mid), 0.017, 0.004, s.plain(HIDE_DARK), "leftLowerArm", loop=True)
    k = int(np.argmax(ring_[:, 1] + 0.6 * ring_[:, 2]))
    out = unit(ring_[k] - mid)
    s.buckle(ring_[k] + out * 0.006, (np.cross(out, [1.0, 0, 0]), np.array([1.0, 0, 0]), out), 0.010, 0.012, s.plain(STEEL_WORN, "metal"), "leftLowerArm", 0.0024)
    s.part.mirror(m)


def lower(s):
    legwear.slim(s, TROUSERS, 0.400)
    legwear.each(s, legwear.footwear, BOOT, 0.385, off=0.007, sole="#241c1a", heel=0.028, peak=0.035, garters=(0.350, 0.165), strap=HIDE, clasp=s.plain(STEEL_WORN, "metal"), counter="#2c211d")
    knees(s)


GRIP = (0.123, 1.165)


def outfit():
    from pack import Entry

    s = Suit("outfit:ilse")
    s.low = s.drops(WAIST, 0.090, (0.74, 0.16), (0.78, -0.17), 0.64, 74, sides=(40, 108))
    lower(s)
    shirt(s)
    tunic(s)
    flap(s, 5, 177, 11)
    flap(s, 183, 355, 12)
    belt(s)
    gauntlets(s)
    collar(s)
    # For the spear: a strap from under the collar to her left side and down round the belt, so that nothing crosses the heron.
    sling(s, 0.72, HIDE, HIDE_DARK, s.plain(STEEL_WORN, "metal"), PIPING, grip=GRIP, foot=(0.104, 0.985), slit=False, bend=0.0, belt=0.995,
          way=[(0.080, 1.388), (0.108, 1.335), (0.129, 1.250), GRIP, (0.112, 1.075), (0.108, 1.004)])
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


KNOT = (210, 6.6)  # where it is tied: angle and height over the chin
# The hairline, from the nape over the ear to the brow, and back along the parting.
START = [(172, 2.6), (146, 3.8), (122, 8.0), (108, 17.0), (98, 24.0), (82, 25.0), (70, 25.4), (60, 27.6), (40, 29.6), (20, 31.0), (9, 32.0), (1.5, 34.2), (-2, 38.6), (-20, 41.5), (-168, 41.2), (-172, 36.0)]
PAST = [(178, 3.4), (164, 4.6), (150, 7.0), (140, 12.0), (134, 16.0), (128, 18.0), (124, 20.0), (120, 23.0), (112, 28.0), (104, 31.0), (101, 32.4), (100, 33.0), (110, 34.0), (136, 33.4), (168, 30.0), (186, 25.0)]
PAST_RIGHT = [(-150, 3.6), (-149, 5.0), (-145, 8.0), (-139, 12.0), (-133, 16.0), (-128, 18.0), *((-a, y) for a, y in PAST[6:15]), (174, 25.0)]


def hair():
    """Parted in the middle, combed close to the head and tied low; the long tail lies over her right shoulder."""
    h = Wig("ilse", 7, [33.0, 31.5, 28, 23.5, 21, 14, 6.5, 4.6], base=200, ground=182, head=planes.noble())
    h.gathered(START, PAST, KNOT, (0, 0.14, 0.30, 0.46, 0.62, 0.80, 1.0))
    h.gathered([(-a, y) for a, y in START], PAST_RIGHT, KNOT, (0, 0.17, 0.33, 0.48, 0.65, 0.82, 1.0), off=3.3)
    tie = h.skin(KNOT[0], KNOT[1], 4.4)[0]
    # The tail: from the tie over the edge of the steel collar and her right shoulder, on which it lies, and down the breast.
    on = lambda a, y, off: on_torso(a * D, y, off)[0]
    over = np.array([-0.054, CHIN + 0.014, -0.104])
    points = np.array([tie - unit(over - tie) * 0.010, tie + unit(over - tie) * 0.012, [-0.054, CHIN + 0.014, -0.104], [-0.092, CHIN - 0.020, -0.078], [-0.124, CHIN - 0.038, -0.028], [-0.133, CHIN - 0.058, 0.020], on(-45, CHIN - 0.090, 0.056), on(-34, CHIN - 0.165, 0.053), on(-29, CHIN - 0.245, 0.052), on(-27, CHIN - 0.325, 0.056)])
    w = h.chain("tail", points, rest=5, stiff=5.0, gravity=1.6, drag=0.7, radius=0.022)
    line = spline(points, 40)
    t = unit(np.gradient(line, axis=0))
    out = unit(line * [1, 0, 1] - [0, 0, -0.02])
    side = unit(np.cross(out, t))
    out = np.cross(t, side)
    s = np.linspace(0, 1, 40)
    # Large locks, middling ones that lie on them, loose hairs: they part towards the tips, and no two end alike.
    for across, off, long, wd, skin, wave, phase in (
        (-0.013, 0.000, 0.97, 0.030, 2, 0.0015, 0.0), (0.014, 0.002, 1.00, 0.030, 0, 0.0015, 2.0), (0.000, -0.012, 0.88, 0.028, 3, 0.003, 1.0),
        (-0.022, 0.008, 0.80, 0.018, 1, 0.002, 3.0), (0.004, 0.013, 0.90, 0.019, 1, 0.002, 4.0), (0.024, 0.008, 0.76, 0.017, 3, 0.002, 5.0), (-0.008, 0.015, 0.70, 0.013, 0, 0.002, 0.7),
        (-0.032, 0.008, 0.92, 0.0065, 1, 0.004, 1.5), (0.034, 0.002, 0.95, 0.0065, 0, 0.004, 3.3), (0.012, 0.018, 0.99, 0.0060, 1, 0.004, 5.2),
    ):
        n = 34 if wd > 0.01 else 24
        k = np.linspace(0, long, n)
        pick = lambda q: np.stack([np.interp(k, s, q[:, j]) for j in range(3)], 1)
        open_ = np.interp(k, [0, 0.05, 0.12, 0.30, 0.7, 1], [0.20, 0.34, 0.60, 0.85, 1.05, 1.35])[:, None]
        way = pick(line) + pick(side) * (across * open_ + wave * np.sin(k * 9 + phase)[:, None] * smooth(0.1, 0.5, k)[:, None]) + pick(out) * off * np.minimum(open_, 1)
        h.skins = [h.painted(3.0 if wd > 0.02 else 1.8, 2 if wd > 0.01 else 0, ((0.30, 0.05), None, (0.26, 0.05), None)[skin], 0.8)]
        h.blade(way, wd, raw=True, up=pick(out), weights=w, root=0.42, belly=0.40, thick=0.38, cup=0.2, fine=1.6, n=n, sides=8 if wd > 0.01 else 5)
    cord = h.part.atlas.patch(60, 60).fill("#5d4c2c")  # not the trim, which changes with her work
    a = np.linspace(0, TAU, 13)[:-1]
    ahead = unit(over - tie)
    u1 = unit(np.cross(ahead, [0, 0, 1.0]))
    u2 = np.cross(ahead, u1)
    # Under the cord the hair is bound tight: nobody looks into a ring.
    h.part.blob(tie + ahead * 0.006, (0.0205, 0.0205, 0.0125), cord, "head", axes=np.stack([u1, u2, ahead]), n=9)
    for k in (0, 1, 2):
        c = tie + ahead * (-0.002 + 0.0085 * k)
        h.part.tube(c + np.cos(a)[:, None] * u1 * 0.021 + np.sin(a)[:, None] * u2 * 0.021, 0.0050, cord, "head", loop=True, up=ahead, sides=6)
    # In front it is parted. On both sides out of the parting: a broad lock past the temple, down beside the cheek, with a finer one on it, and a
    # short one over the brow; no two end at one height.
    side = dict(whorl=False, root=0.55, belly=0.50, tip=1.4)
    for m, d in ((1, 0.0), (-1, 1.5)):
        for path, w, lines, light in (
            ([(0.4, 40.0, 2.2), (6.4, 37.2, 3.3), (13.2, 32.0, 3.9), (16.4, 25.4, 4.0), (17.4, 18.0, 3.7)], 2.5, 2, (0.42, 0.05)),
            ([(0.2, 39.6, 2.2), (4.0, 37.0, 3.2), (9.2, 32.8, 3.7), (13.4, 28.0, 3.9), (15.4, 23.0, 3.2)], 1.8, 1, None),
            ([(0.1, 39.2, 2.2), (1.7, 36.8, 3.0), (5.0, 32.6, 3.4), (9.4, 27.8, 3.3), (12.2, 23.8, 2.6)], 1.3, 1, None),
        ):
            h.put([(m * x, y - (0.8 * d if n == 4 else 0), o) for n, (x, y, o) in enumerate(path)], w, lines, light, 0.8, front=True, **side)
        # A few strands have fallen into the brow, on her left further than on her right.
        h.put([(m * 0.6, 39.0, 2.6), (m * 1.6, 36.4, 3.6), (m * (4.2 + d), 31.6, 3.9), (m * (5.4 + 1.8 * d), 23.2 + 1.6 * d, 2.8)], 1.25 - 0.2 * d, 1, None, 0.8, front=True, **side)
        h.put([(m * 0.9, 39.2, 2.5), (m * 3.0, 36.6, 3.5), (m * 7.4, 31.4, 3.9), (m * 10.0, 21.8 + d, 2.8)], 1.45, 1, (0.45, 0.05) if m > 0 else None, 0.8, front=True, **side)
        h.put([(m * 60, 33, 1.4), (m * 73, 28, 3.2), (m * 82, 20, 3.9), (m * 82, 10, 3.9), (m * 76, 0.4 + d, 3.8)], 1.7, 2, (0.40, 0.045), 0.7, whorl=False, root=0.6, belly=0.45, tip=1.3, rows=18)
        h.put([(m * 62, 33, 1.8), (m * 78, 26, 3.6), (m * 88, 17, 4.2), (m * 87, 7.6 + d, 3.8)], 0.8, 1, None, 0.6, whorl=False, root=0.6, belly=0.45, tip=1.2, rows=16)
    return h
