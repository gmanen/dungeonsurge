"""The first armour of metal, plain: worn by the player's own characters, for mail and for plate.

A shirt of dark mail over blue wool, and over it what somebody could afford of plate: one for the breast, held by straps that
cross behind, a cap on each shoulder, cups on the knees and a pair of bracers. The two caps come from two smiths.
"""

import math

import numpy as np

import hale
import hide
import legwear
import pleats
import relief
import starter
from body import KNEE, on_torso, sleeve, trunk
from drawn import tone, wedge
from hide import CORD, HIDE, HIDE_DARK, HIDE_NEW, panel
from mesh import METALS, TAU, curve, smooth, spline, unit, unseen
from outfits import D, stitches
from starter import BELT, BLUE_DARK

IRON, IRON_LOW, IRON_WORN, OTHER, RINGS, BRASS = "#8d969d", "#676f77", "#b0b8be", "#988f83", "#78808a", "#b99550"
METALS.update((IRON, IRON_LOW, IRON_WORN, OTHER, RINGS))
TROUSERS, BOOT, BOOT_DARK = "#4c4650", "#54402f", "#3b2b22"
SHADE = (0.70, 0.70, 0.78)
FALLS = tuple((c, deep * 0.8, start, share, lean) for c, deep, start, share, lean in hide.FALLS)
PULLS = [
    ([(-62, 0.60), (-36, 0.78), (0, 0.95)], 0.007, 0.020), ([(66, 0.62), (56, 0.80), (48, 1.0)], 0.007, 0.018),
    ([(112, 0.40), (130, 0.66), (140, 1.0)], 0.008, 0.020), ([(-112, 0.40), (-132, 0.66), (-142, 1.0)], 0.008, 0.020), ([(176, 0.56), (170, 0.78), (178, 1.0)], 0.008, 0.018),
]


def shirt(s):
    """Rings from the neck to the thigh, with a slit before and behind, and half the arm."""
    lo, hi = BELT - 0.02, lambda a: 1.400 - 0.034 * np.exp(-((a / 15) ** 2))
    p = relief.mail(s.patch(1100, 380, RINGS), 50, 20, 0.46)
    tone(p, [wedge(0.32, 0.62, 0.36, 1.0, 0.05), wedge(0.69, 0.62, 0.66, 1.0, 0.05), wedge(0.85, 0.40, 0.89, 1.0, 0.05), wedge(0.14, 0.40, 0.10, 1.0, 0.05)], SHADE)
    s.wrap(lo, hi, lambda a, t: 0.022 + 0.006 * np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.42) / 0.28) ** 2)) + 0.007 * np.exp(-(((t - 0.84) / 0.10) ** 2)) - relief.creases(a, t, PULLS, 0.38), p, rows=22, cols=81, thick=0.006, lining=s.plain(BLUE_DARK))
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    for k, (a, b) in enumerate(((4, 176), (184, 356))):
        f = relief.mail(s.patch(900, 330, RINGS), 34, 14, 0.46)
        mine = [w for w in ((c % 360, *rest) for c, *rest in FALLS) if a + 6 < w[0] < b - 6]
        at = lambda c, lean, v: (c + lean * v - a) / (b - a)
        tone(f, [wedge(at(c, lean, 0), max(0.02, start), at(c, lean, 1) + 0.02, 0.92, 0.07) for c, _, start, _, lean in mine], SHADE)
        # The last rows are of brass, as every smith closes his work.
        f.rect(0, 0.885, 1, 0.955, BRASS)
        panel(s, near, a, b, 0.205, 0.034, f, k + 3, mine, BLUE_DARK, thick=0.006)
    m = s.part.mark()
    x = np.linspace(0.150, 0.372, 17)
    q = relief.mail(s.patch(520, 330, RINGS), 20, 13, 0.46)
    tone(q, [wedge(0.30, 0.10, 0.31, 0.88, 0.05), wedge(0.68, 0.08, 0.70, 0.88, 0.05)], SHADE)
    q.rect(0, 0.90, 1, 0.97, BRASS)
    push = lambda a, xx: 0.004 * np.cos(3 * a + 0.8) * smooth(0.22, 0.36, xx)
    off = np.interp(x, [0.150, 0.26, 0.372], [0.018, 0.029, 0.041])
    fall = lambda xx: 0.016 * smooth(0.22, 0.372, xx)
    sleeve(s.part, x, off, q, cols=31, push=push, drop=fall(x))
    xi = np.array([0.372, 0.350, 0.310])
    sleeve(s.part, xi, [0.041, 0.034, 0.016], s.plain(BLUE_DARK), push=push, drop=fall(xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)


def breast(s):
    """One plate, its edge beaten over, that has been hit; and the harness that carries it."""
    p = hale.beaten(s.patch(860, 560, IRON), 7, 0, 0.030)
    relief.fluted(p, [[(0.5, 0.94), (0.5, 0.10)]], 0.014, 2.2)
    for m in (-1, 1):
        relief.engraved(p, [[(0.5 + m * 0.045, 0.94), (0.5 + m * 0.16, 0.52), (0.5 + m * 0.36, 0.24)]], 6 / p.w, 1.4, 0.58)
    relief.dents(p, [(0.36, 0.56, 0.030), (0.64, 0.40, 0.024), (0.60, 0.74, 0.022)], 0.75)
    relief.engraved(p, [[(0.30, 0.44), (0.41, 0.62)], [(0.335, 0.44), (0.40, 0.55)], [(0.68, 0.66), (0.73, 0.60)]], 4 / p.w, 1.7, 0.50)
    # Below, where it went through, a strip riveted over the hole.
    q = np.array([(0.655, 0.735), (0.755, 0.690), (0.770, 0.775), (0.672, 0.825)])
    p.poly([tuple(c) for c in q], OTHER)
    relief.engraved(p, [[tuple(c) for c in (*q, q[0])]], 5 / p.w, 1.7, 0.48)
    relief.studs(p, [tuple(c + (q.mean(0) - c) * 0.30) for c in q], 0.0070, 2.4, IRON_WORN)
    hi = lambda a: 1.352 - 0.030 * np.exp(-((a / 24) ** 2)) - 0.082 * smooth(38, 66, np.abs(a))
    lo = lambda a: 1.128 - 0.022 * np.exp(-((a / 9) ** 2)) + 0.030 * smooth(20, 66, np.abs(a))
    out = lambda a, t: 0.036 + 0.016 * np.exp(-((a / 50) ** 2)) * np.exp(-(((t - 0.52) / 0.30) ** 2)) + 0.005 * np.exp(-((a / 6) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) + 0.004 * smooth(0.92, 1.0, t)
    g = s.wrap(lo, hi, out, p, rows=24, cols=41, thick=0.007, span=(-66, 66), lining=s.plain(IRON_LOW))
    worn = s.plain(IRON_WORN, "metal")
    s.rim(np.concatenate([g[0], g[1:, -1], g[-1, -2::-1], g[-2:0:-1, 0]]), 0.0046, worn, trunk, up=(0, 0, 1))
    strap = s.patch(420, 60, HIDE_NEW)
    relief.tooled(strap, CORD, 0.14, 26)
    # Over each shoulder, across the back, and round under the other arm.
    for m, more in ((1, 0.0), (-1, 0.0055)):
        way = [(35, 1.325, 0.049), (43, 1.382, 0.038), (90, 1.408, 0.030), (138, 1.372, 0.030), (166, 1.300, 0.032), (180, 1.262, 0.034), (200, 1.215, 0.032), (232, 1.180, 0.030), (270, 1.172, 0.032), (291, 1.182, 0.040), (301, 1.190, 0.046)]
        w = np.array(way)
        line = spline(w * [1 / 60, 8, 20], 46) / [1 / 60, 8, 20]
        spots = [on_torso(m * a * D, y, o + more * math.exp(-(((a - 180) / 16) ** 2))) for a, y, o in line]
        s.band([c for c, _ in spots], [k[2] for _, k in spots], 0.028, 0.0045, strap, trunk, whole=True)
        at, k = on_torso(m * 35.8 * D, 1.336, 0.0545)
        s.buckle(at, k, 0.0150, 0.0165, worn, trunk, 0.0032)
        at, k = on_torso(m * -61 * D, 1.189, 0.0500)
        s.knob(at, k, 0.0070, worn, trunk)


def caps(s):
    for right, steel, r in ((True, IRON, 0.121), (False, OTHER, 0.116)):
        m = s.part.mark()
        p = hale.beaten(s.patch(560, 220, steel), 13 + right, 2)
        hale.plate(s, p, r - 0.012, 62, 104, 62, flare=0.08, seed=3.0, follow=75, edge=IRON_WORN)
        p = hale.beaten(s.patch(660, 420, steel), 17 + right, 4)
        if right:
            relief.engraved(p, [[(0.28, 0.40), (0.43, 0.60)], [(0.33, 0.40), (0.45, 0.54)]], 6 / p.w, 1.8, 0.50)
        else:
            relief.fluted(p, [[(0.5 + 0.10 * k, 0.84), (0.5 + 0.05 * k, 0.16)] for k in (-1, 0, 1)], 0.018, 2.0)
        points, centre = hale.plate(s, p, r, -14, 70, 64, flare=0.06, point=8, seed=5.0 + right, follow=60, edge=IRON_WORN)
        hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 3), (8, 21)), r=0.0070, follow=60)
        legwear.only(s, m, right)


def bracer(p):
    hale.beaten(p, 23, 3, 0.035)
    relief.engraved(p, [[(0, v), (1, v)] for v in (0.13, 0.90)], 4 / p.w, 1.4, 0.6)
    return relief.engraved(p, [[(0.44, 0.38), (0.54, 0.50)], [(0.62, 0.62), (0.69, 0.72)]], 3.5 / p.w, 1.7, 0.5)


def knees(s):
    """A cup on each knee with a crease down its middle, over the trousers, on a strap that is buckled behind."""
    m = s.part.mark()
    k = hale.beaten(s.patch(420, 380, IRON), 31, 2, 0.05)
    relief.fluted(k, [[(0.5, 0.88), (0.5, 0.12)]], 0.022, 2.0)
    c = np.array([KNEE[0], KNEE[1] + 0.012, KNEE[2]])
    u, v = np.meshgrid(np.linspace(-1, 1, 19), np.linspace(1, -1, 12))
    v2 = v * 0.054 - 0.022 * (1 - np.abs(u)) * (v < 0) * -v + 0.012 * (1 - np.abs(u)) * (v > 0) * v
    phi = u * 74 * D * (1 - 0.30 * np.abs(v) ** 2)
    r = 0.083 * (0.45 + 0.55 * math.cos(0.45) / np.cos(np.abs(phi) - 0.45)) * (1 - 0.16 * np.abs(v) ** 2.6) + 0.006 * smooth(0.7, 1.0, np.abs(v))
    q = c + np.stack([r * np.sin(phi) * 0.98, v2, r * np.cos(phi) * 1.06], -1)
    half = lambda w: {"leftUpperLeg": np.full(len(w), 0.5), "leftLowerLeg": np.full(len(w), 0.5)}
    s.part.sheet(q, 0.006, k, half, away=c, lining_patch=s.plain(IRON_LOW))
    s.rim(np.concatenate([q[0], q[1:, -1], q[-1, -2::-1], q[-2::-1, 0]]), 0.0038, s.plain(IRON_WORN, "metal"), half, up=(0, 0, 1))
    b = np.linspace(62, 298, 17) * D
    way = c + np.stack([0.079 * np.sin(b), b * 0, 0.079 * np.cos(b)], 1)
    s.band(way, unit(way - c), 0.022, 0.0045, s.plain(HIDE_DARK), half)
    s.part.mirror(m)


def lower(s):
    top = 0.350
    legwear.tucked(s, TROUSERS, top, loose=0.6, thread="#6c6470")
    legwear.each(s, legwear.footwear, BOOT, top, off=0.010, sole="#2c1f1c", heel=0.022, cap=BOOT_DARK, counter=BOOT_DARK, strap=HIDE_DARK, clasp=s.plain(IRON_WORN, "metal"), garters=(0.150, 0.262), flare=0.010, peak=0.014, thread="#8f7355")


def belt(s):
    b = s.patch(900, 80, HIDE_DARK)
    relief.tooled(b, CORD, 0.12, 80)
    s.belt(BELT, 0.046, 0.008, 0.040, b)
    iron = s.plain(IRON_WORN, "metal")
    at, f = on_torso(5 * D, BELT, 0.051)
    s.buckle(at, f, 0.024, 0.027, iron, trunk, 0.0050)
    s.low = "hips"
    s.pouch(-68, BELT - 0.048, 0.054, (0.038, 0.042, 0.023), s.plain(HIDE), iron, tilt=0.06)


STRAP = (HIDE, HIDE_DARK, IRON_WORN, CORD)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    shirt(s)
    breast(s)
    hide.collar(s)
    belt(s)


def outfit(s):
    lower(s)
    knees(s)
    # Of what lies under the mail only the ends are kept, and of the mail nothing that the plate covers.
    m = len(s.part.chunks)
    hide.sleeves(s)
    for c in s.part.chunks[m:]:
        unseen(c, lambda q: np.abs(q[:, 0]) < 0.330)
    m = len(s.part.chunks)
    hide.wool(s)
    for c in s.part.chunks[m:]:
        unseen(c, lambda q: (q[:, 1] > BELT - 0.135) & (np.abs(q[:, 0]) > 0.035))
    m = len(s.part.chunks)
    shirt(s)
    for c in s.part.chunks[m : m + 2]:
        unseen(c, lambda q: (q[:, 2] > 0) & (np.abs(np.degrees(np.arctan2(q[:, 0], q[:, 2]))) < 44) & (q[:, 1] > 1.165) & (q[:, 1] < 1.300))
    breast(s)
    caps(s)
    hale.forearms(s, IRON, IRON_WORN, face=bracer)
    hide.collar(s)
    belt(s)
    starter.frog(s)
    for c in s.part.chunks:  # without the points of what was left out
        kept, corners = np.unique(c[3], return_inverse=True)
        c[5] = c[5][kept] if np.ndim(c[5]) else c[5]
        c[0], c[1], c[2], c[3] = c[0][kept], c[1][kept], (c[2][0], c[2][1][kept]), corners.reshape(-1, 3)
