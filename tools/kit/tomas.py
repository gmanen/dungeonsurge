"""Brother Tomas, shieldbearer of the temple: he was a soldier first, and has kept the arm for it.

A dark brown habit to the knees over a shirt of mail; a grey-green cloth wound round his neck, one end of it across his
breast and under the rope at his waist, the other in a point on his back with a pilgrim's shell. One steel plate on the
shoulder of the arm that strikes, held by a strap under the other arm; steel round both forearms. Cropped hair, a full beard.
"""

import math

import numpy as np

import hale
import legwear
import planes
import relief
from beards import Beard
from body import CHIN, on_torso, sleeve, trunk
from brakk import roll
from drawn import tone, under, wedge
from herohair import Wig
from ilse import shirt
from mesh import curve, smooth, spline, unit
from odo import BELT, rope, skirt_at
from outfits import D, Suit, bare_hands, boots, guige, legs, stitches, weave

HABIT, HABIT_DARK = "#5c473f", "#3b2d2a"
SAGE, SAGE_DARK = "#87927a", "#5f6a58"
SHELL, SHELL_DARK = "#c7a563", "#7c6034"
STRAP, TROUSERS, BOOT, CUFF = "#3d2b23", "#4b3a34", "#5a4334", "#6d5341"
WARM, INK = (0.72, 0.66, 0.70), (0.44, 0.36, 0.38)
GREEN_SHADE, GREEN_INK = (0.74, 0.74, 0.78), (0.48, 0.50, 0.50)
THREAD, PATCH = "#a58a68", "#6e6a4c"
HEM = 0.530
LEG, UP = 1.015, 0.95 * 0.015


# --- his build: broad and solid, a square jaw -----------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.08, 1.30, y)[..., None]
    return (np.array([1.12, 1, 1.14]) + chest * np.array([1, 0, 0.3])) * (1 - k) + np.array([1.02, 1, 1.02]) * k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.182, 0.185, 0.184, 0.166, 0.142, 0.116, 0.110, 0.078, 0.056, 0.050])
EAR = np.array([0.0815, CHIN + 0.0890, -0.0100])
JAW = planes.under_chin(planes.staunch, 0.0010)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.staunch, _wide, LEG, UP, hairline, breast=1.27)


def build(p, worn=False):
    """The neck of a man who carried a shield for twenty years."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.16 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.08 * k)
    return q


# --- the habit ------------------------------------------------------------------------------------------------------------


def over(a, t):
    return 0.024 + 0.012 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.45) / 0.30) ** 2)) + 0.008 * np.exp(-(((t - 0.88) / 0.07) ** 2))


# His own, like the ones Odo's robe once had: with a shallower fold at -84 the cloth opens at his right when he sits.
FOLDS = ((-158, 0.040, 0.02, 1, 9), (-118, 0.022, 0.0, 0.62, -5), (-84, 0.044, 0.04, 1, 8), (-40, 0.018, 0.38, 1, -6), (-6, 0.026, 0.02, 1, 7), (44, 0.020, 0.0, 0.55, 6), (66, 0.034, 0.05, 1, -9), (112, 0.030, 0.30, 1, 7), (146, 0.040, 0.02, 1, -6))


def skirt(a, y, out=0.0):
    """The habit below the rope, with room for his knees in front."""
    room = 0.032 * np.exp(-((np.asarray(a, float) / 62) ** 2)) * smooth(0.98, 0.74, np.asarray(y, float))
    return skirt_at(a, y, out + room, FOLDS)


def habit(s):
    p = s.patch(1100, 420, HABIT)
    weave(p, 7, 0.020)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.05), wedge(0.70, 0.46, 0.65, 1.0, 0.055), wedge(0.13, 0.4, 0.09, 1.0, 0.05), wedge(0.86, 0.45, 0.90, 1.0, 0.05)], WARM)
    relief.creased(p, [[(0.31, 0.52), (0.35, 0.75), (0.365, 0.98)], [(0.70, 0.56), (0.665, 0.78), (0.65, 0.98)], [(0.5, 0.02), (0.503, 0.5), (0.5, 1.0)], [(0.24, 0.86), (0.33, 0.91), (0.41, 0.88)], [(0.75, 0.84), (0.67, 0.90), (0.60, 0.87)]], 10, 1.1, 0.66)
    stitches(p, [(0.508, 0.04), (0.511, 0.5), (0.508, 0.99)], THREAD, 0.0030, 30)
    # Where the strap of the plate rubs, somebody has set in another cloth.
    relief.mended(p, [(0.585, 0.30), (0.648, 0.27), (0.655, 0.47), (0.592, 0.50)], PATCH, THREAD, 0.55)
    # No sleeves: the mail comes out at the shoulders.
    s.wrap(BELT - 0.02, lambda a: 1.396 - 0.030 * np.exp(-(((np.abs(a) - 90) / 28) ** 2)), over, p, rows=20, cols=61, thick=0.006, lining=s.plain(HABIT_DARK))
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 16)
    aa, tt = np.meshgrid(a, t)
    q = skirt(aa, BELT - (BELT - HEM) * tt)
    q[:, -1] = q[:, 0]
    k = s.patch(1400, 560, HABIT)
    weave(k, 5, 0.020)
    shade, ink = [], []
    for i, (c, *_) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 4 * (-1) ** i + 180) / 360
        for turn in (0, 1, -1):
            shade.append(wedge(u0 + turn, 0.05, u1 + turn + 0.004, 1.0, 0.050))
            ink.append([(u0 + turn, 0.05), ((u0 + u1) / 2 + turn, 0.5), (u1 + turn, 0.97)])
    tone(k, [*shade, under(0.10, 0.012, 4)], WARM)
    relief.creased(k, ink, 11, 1.1, 0.66)
    k.rect(0, 0.925, 1, 1, HABIT_DARK)
    relief.strapped(k, [(0.925, 1.0)], HABIT_DARK, 0.7)
    stitches(k, [(0.0, 0.908), (0.5, 0.908), (1.0, 0.908)], THREAD, 0.0024, 110)
    # He kneels on the left knee; and a sword once got through at the side.
    relief.mended(k, [(0.548, 0.50), (0.602, 0.48), (0.606, 0.70), (0.552, 0.72)], PATCH, THREAD, 0.6)
    relief.darned(k, (0.735, 0.30), (0.752, 0.50), THREAD, 8, 0.009, 0.0024)
    s.part.sheet(q, 0.008, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(HABIT_DARK), closed=True)


# --- the green cloth ------------------------------------------------------------------------------------------------------


def cloth(s):
    green = (SAGE, GREEN_SHADE, GREEN_INK)
    roll(s, 0.104, 1.396, 0.046, 0.032, 2.0, -0.006, green)
    roll(s, 0.090, 1.430, 0.026, 0.026, 5.0, 0.007, green)
    lining = s.plain(SAGE_DARK)
    # From the left shoulder across the breast to the rope at his right.
    way = spline(np.array([(40, 1.392), (24, 1.310), (2, 1.200), (-20, 1.105), (-31, BELT + 0.004)]) * [1 / 60, 8], 18) / [1 / 60, 8]
    flat = way * [D * 0.17, 1]
    along = unit(np.gradient(flat, axis=0))
    side = np.stack([along[:, 1], -along[:, 0]], 1)
    w = np.linspace(-1, 1, 9)
    half = np.interp(np.linspace(0, 1, 18), [0, 0.3, 0.8, 1], [0.048, 0.054, 0.046, 0.034])
    rows = []
    for (a, y), n, h in zip(way, side, half):
        row = []
        for k in w:
            b, yy = a + n[0] * k * h / (0.17 * D), y + n[1] * k * h
            t = np.clip((1.396 - yy) / (1.396 - BELT + 0.02), 0, 1)
            row.append(on_torso(b * D, yy, float(over(b, t)) + 0.010 + 0.004 * math.cos(k * 4.5 + 0.6))[0])
        rows.append(row)
    p = s.patch(260, 700, SAGE)
    weave(p, 31, 0.018)
    tone(p, [wedge(0.30, 0.0, 0.40, 1.0, 0.20), wedge(0.78, 0.15, 0.68, 1.0, 0.16)], GREEN_SHADE)
    relief.creased(p, [[(0.34, 0.03), (0.40, 0.5), (0.46, 0.98)], [(0.78, 0.15), (0.74, 0.55), (0.66, 0.97)], [(0.20, 0.40), (0.24, 0.70), (0.30, 0.95)]], 10, 1.1, 0.66)
    p.rect(0, 0, 0.06, 1, SAGE_DARK).rect(0.94, 0, 1, 1, SAGE_DARK)
    for u in (0.085, 0.915):
        stitches(p, [(u, 0.01), (u, 0.5), (u, 0.99)], SAGE_DARK, 0.013, 40)
    q = np.array(rows)
    s.part.sheet(q, 0.006, p, trunk, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 2].mean(1) * 0], 1), lining_patch=lining)
    # Below the rope it hangs down on the habit, with a fringe.
    y = np.linspace(BELT - 0.004, 0.640, 14)
    t = np.linspace(0, 1, 14)
    q = np.stack([skirt(-31 + w * (11 + 3.0 * ti), yy, 0.013 + 0.003 * np.cos(w * 4.5 + 0.6)) for yy, ti in zip(y, t)])
    q[-1] += np.array([0, 1.0, 0]) * (np.array([0, 0.020, 0.002, 0.022, 0, 0.020, 0.004, 0.022, 0]))[:, None]
    e = s.patch(260, 620, SAGE)
    weave(e, 32, 0.018)
    tone(e, [wedge(0.46, 0.0, 0.40, 1.0, 0.24), under(0.07)], GREEN_SHADE)
    relief.creased(e, [[(0.46, 0.03), (0.45, 0.5), (0.38, 0.86)], [(0.72, 0.10), (0.74, 0.5), (0.80, 0.86)]], 10, 1.1, 0.66)
    relief.darned(e, (0.24, 0.52), (0.30, 0.68), HABIT, 6, 0.05, 0.012)
    e.rect(0, 0, 0.06, 1, SAGE_DARK).rect(0.94, 0, 1, 1, SAGE_DARK).rect(0, 0.865, 1, 0.885, SAGE_DARK)
    for u in np.linspace(0.08, 0.92, 9):
        e.line([(u, 0.89), (u, 1)], 0.018, SAGE_DARK)
    s.part.sheet(q, 0.006, e, s.low, away=np.stack([y * 0, y, y * 0], 1), lining_patch=lining)
    # Behind: a point, and on it the shell.
    y = np.linspace(1.400, 1.150, 15)
    t = np.linspace(0, 1, 15)
    wide = 58 * (1 - t**1.15) + 1.2
    q = np.stack([[on_torso((180 + k * wi) * D, yy + 0.0 * k, 0.046 + 0.004 * math.cos(k * 5))[0] for k in np.linspace(-1, 1, 21)] for yy, wi in zip(y, wide)])
    b = s.patch(520, 460, SAGE)
    weave(b, 33, 0.018)
    tone(b, [under(0.16, 0.02, 1), [(0, 0), (0.22, 0), (0.42, 1), (0, 1)]], GREEN_SHADE)
    relief.creased(b, [[(0.20, 0.10), (0.36, 0.42), (0.47, 0.80)], [(0.80, 0.10), (0.65, 0.40), (0.54, 0.78)], [(0.42, 0.04), (0.45, 0.16), (0.44, 0.30)]], 10, 1.1, 0.66)
    for u in (0.045, 0.955):
        stitches(b, [(u, 0.02), (u, 0.5), (u, 0.95)], SAGE_DARK, 0.0065, 34)
    s.part.sheet(q, 0.006, b, "chest", away=np.stack([y * 0, y, y * 0], 1), lining_patch=lining)
    for edge in (q[:, 0], q[:, -1]):
        s.rim(edge, 0.0042, lining, "chest", loop=False, up=(0, 0, -1))
    shell(s, *on_torso(math.pi + 0.10, 1.226, 0.056))


def shell(s, at, f):
    """A scallop, as pilgrims wear it: a fan of ribs over a small foot."""
    p = s.patch(200, 160, SHELL)
    for k in np.linspace(0.08, 0.92, 7):
        p.line([(k, 0), (k, 1)], 0.022, SHELL_DARK)
    a, r = np.linspace(-72, 72, 29) * D, np.linspace(0.10, 1, 7)
    aa, rr = np.meshgrid(a, r)
    edge = 1 + 0.045 * np.cos(aa / D / 144 * 7 * 2 * math.pi) * (rr > 0.9)
    x, y = 0.040 * rr * np.sin(aa) * edge, 0.044 * rr * np.cos(aa) * edge - 0.018
    z = 0.012 * np.sqrt(np.clip(1 - (rr * 0.92) ** 2, 0, 1)) + 0.002
    q = at + f[0] * x[..., None] + f[1] * y[..., None] + f[2] * z[..., None]
    s.part.sheet(q, 0.003, p, "chest", away=at - f[2] * 0.05, lining_patch=s.plain(SHELL_DARK))
    s.part.blob(at - f[1] * 0.018 + f[2] * 0.006, (0.015, 0.008, 0.006), s.plain(SHELL_DARK), "chest", axes=f, square=(0.5, 0.5), n=6)


# --- steel ----------------------------------------------------------------------------------------------------------------


def shoulder(s):
    """Two plates that slide over each other, on the right shoulder only, buckled to the strap that carries his shield."""
    m = s.part.mark()
    p = hale.bevel(s.patch(600, 240, hale.STEEL))
    relief.dents(p, [(0.22, 0.52, 0.055), (0.63, 0.44, 0.04), (0.80, 0.62, 0.05)], 0.7)
    p.rect(0, 0.80, 1, 0.90, SHELL_DARK).rect(0, 0.80, 1, 0.875, SHELL)
    hale.plate(s, p, 0.116, 66, 112, 64, flare=0.13, seed=3.0, follow=55, edge=SHELL_DARK)
    p = hale.bevel(s.patch(860, 540, hale.STEEL))
    for k in (0.20, 0.76):
        hale.streak(p, k, 0.14, 0.88, 0.042)
    # A border of brass, the marks of twenty years, and the one blow that nearly went through.
    p.rect(0, 0.885, 1, 0.945, SHELL_DARK).rect(0, 0.885, 1, 0.932, SHELL)
    relief.dents(p, [(0.33, 0.42, 0.050), (0.58, 0.60, 0.060), (0.86, 0.46, 0.045), (0.12, 0.66, 0.045), (0.47, 0.24, 0.035)], 0.8)
    relief.engraved(p, [[(0.42, 0.50), (0.50, 0.62), (0.60, 0.80)]], 9 / p.w, 2.2, 0.45)
    p.line([(0.432, 0.495), (0.512, 0.612), (0.612, 0.79)], 4 / p.w, hale.STEEL_WORN)
    hale.nicks(p, [(0.24, 0.94, 0.02, -0.07), (0.76, 0.95, 0.03, -0.05)])
    points, centre = hale.plate(s, p, 0.136, -24, 70, 68, point=11, seed=5.0, off=(0.0, -0.014, 0.0), edge=SHELL_DARK)
    hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    hale.only(s, m, right=True)


def cuffs(s):
    """Quilted linen under the steel, turned out at the wrist, so that no bracer stands open round a bare arm."""
    m = s.part.mark()
    p = s.patch(420, 90, "#a5997f")
    weave(p, 41, 0.03)
    relief.engraved(p, [[(u, 0.10), (u, 0.90)] for u in np.linspace(0.04, 0.96, 12)], 5 / p.w, 1.6, 0.66)
    sleeve(s.part, np.array([0.570, 0.592, 0.606, 0.618, 0.627, 0.630]), np.array([0.010, 0.0125, 0.0135, 0.0115, 0.0070, 0.0010]), p, cap=False)
    s.part.mirror(m)


def loop(s, low=0.0):
    """A leather tab over the rope at his left, out to the loop that the mace hangs in (scene/models/gear.ts)."""
    p = s.plain(STRAP)
    foot, f = on_torso(66 * D, BELT - 0.018, 0.046)
    top, _ = on_torso(66 * D, BELT + 0.004, 0.060)
    way = spline(np.array([foot, top, [0.222, 1.066 - low, 0.066], [0.240, 1.072 - low, 0.065]]), 10)
    s.part.tube(way, 0.016, p, "hips", sides=6, flat=0.28, up=(0, 0.5, 0.9))
    s.part.blob(top + f[2] * 0.006 - f[1] * 0.004, (0.0065, 0.0065, 0.004), s.plain(hale.STEEL_WORN, "metal"), "hips", axes=f, n=5)


def lower(s):
    # Dressed below as the soldier he was: shins bound for the march, nailed boots.
    legwear.tied(s, TROUSERS, 0.420, thread="#6d5a4c")
    legwear.each(s, legwear.wound, "#7f7a63", top=0.425, low=0.150, turns=6, off=0.004, knot=STRAP)
    legwear.each(s, legwear.footwear, BOOT, 0.180, off=0.015, sole="#2c1f1c", heel=0.026, cap=CUFF, counter=CUFF, laces="#c2ae88", peak=0.012)


def outfit():
    from pack import Entry

    s = Suit("outfit:tomas")
    s.low = s.drops(BELT, 0.090, (0.74, 0.19), (0.78, -0.18), HEM, 74)
    lower(s)
    bare_hands(s)
    shirt(s)
    habit(s)
    cloth(s)
    guige(s, "#573d2c", STRAP, s.plain(hale.STEEL_WORN, "metal"), THREAD, buckle=0.30)
    shoulder(s)
    hale.forearms(s)
    cuffs(s)
    rope(s)
    loop(s)
    s.bones["belt"] = ("hips", (0.222, 0.935, 0.020))  # where the mace hangs, clear of the habit
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard -------------------------------------------------------------------------------------------------------


def hair():
    """Cropped to a finger's breadth and brushed up from the brow; the beard under it is trimmed round."""
    h = Wig("tomas", 9, [32.2, 31.6, 28.6, 21.5, 17.4, 12.6, 9.8, 9.0], base=196, ground=170, head=planes.staunch())
    h.nape(((174, 8.8, 2.5), (158, 9.4, 2.5), (141, 10.4, 2.5), (124, 12.8, 2.3), (109, 19.0, 2.2)), before=11.0)
    h.fringe(182, ((1.0, 30.6, 2.6), (-3.8, 31.4, 2.5), (5.8, 31.6, 2.5), (-8.2, 31.8, 2.4), (10.0, 31.6, 2.4), (-12.0, 29.6, 2.3), (13.2, 29.2, 2.3), (-14.8, 25.4, 2.0), (15.4, 25.0, 2.0)))
    # Behind, two layers: a short one on the neck, over it a longer one whose ends stand off, none as long as the next.
    h.base = 188
    for a, end, w in ((180, 13.2, 3.0), (158, 11.4, 2.9), (-159, 14.0, 2.9), (138, 14.6, 2.8), (-139, 12.4, 2.8), (119, 17.6, 2.4), (-120, 16.4, 2.4)):
        h.put([(a, 27, 0.0), (a, 20, 0.7), (a, end + 4, 1.1), (a * 0.98, end, 2.2)], w, 1, None, belly=0.55, whorl=False, root=0.8, tip=1.2)
    for a, end, w, off, light, base in ((-176, 20.6, 3.3, 3.4, 1, 206), (158, 24.6, 3.2, 3.8, 0, 196), (-154, 24.8, 3.2, 3.7, 0, 199), (134, 20.4, 3.1, 3.4, 1, 208), (-131, 21.8, 3.1, 3.6, 0, 203), (117, 24.6, 2.8, 3.4, 0, 197), (-114, 23.8, 2.8, 3.2, 1, 207)):
        h.base = base
        h.put([(a, 38, 0.8), (a, 33, 1.5), (a, (33 + end) / 2, 1.8), (a * 0.99, end + 3.0, 1.9), (a * 0.96, end, off)], w, 1, (0.48, 0.09) if light else None, belly=0.46, tip=1.3)
    # Before the ear it runs down into the beard.
    h.base = 188
    for m in (-1, 1):
        h.put([(68, 29, 1.2), (76, 24, 1.9), (81, 17, 1.9), (81, 9.5, 1.5)], 2.8, 1, None, 0.5, m, whorl=False, root=0.9, belly=0.5)
        for a, y, end, w, o, light, base in ((62, 26.2, 20.0, 2.5, 1.0, 0, 192), (62, 30.0, 22.6, 2.9, 1.4, 1, 208), (58, 33.6, 26.0, 3.0, 1.8, 0, 198)):
            h.base = base
            h.put([(a, y, 0.8), (a + 13, y + 0.4, o + 0.6), (a + 32, (y + end) / 2, o + 1.0), (a + 47 + 3 * m, end, o + 2.6)], w, 2, (0.42, 0.05) if light else None, 0.7, m, whorl=False, root=0.5, belly=0.42, tip=1.2)
    h.base = 200
    h.cap(9.8, 0.9)
    # The top: short locks in two rows, brushed up from the brow and back, their ends free.
    for x, dx, w, rise, long, light, base in (
        (0.66, 0.10, 0.040, 2.2, 96, None, 196),
        (-0.68, -0.06, 0.040, 2.2, 90, (0.40, 0.07), 207),
        (0.24, 0.12, 0.044, 2.4, 108, (0.38, 0.07), 208),
        (-0.24, 0.04, 0.044, 2.4, 100, None, 197),
    ):
        h.base = base
        h.swept([(x, 50 + 8 * abs(x), 0.6), (x + 0.3 * dx, 62, rise), (x + 0.6 * dx, 0.5 * long + 32, rise * 0.95), (x + dx, long + 14, rise * 1.7)], w, light, 2, n=18, root=0.50, belly=0.42, tip=0.06, thick=0.36)
    for x, dx, w, tall, long, light, base in (
        (0.78, 0.08, 0.032, 2.4, 57, None, 194),
        (-0.80, -0.04, 0.032, 2.2, 55, None, 193),
        (0.52, 0.12, 0.036, 3.6, 62, (0.46, 0.08), 206),
        (-0.58, -0.02, 0.034, 3.0, 57, None, 199),
        (0.26, 0.16, 0.036, 4.6, 66, None, 199),
        (-0.34, 0.06, 0.037, 4.0, 60, (0.46, 0.08), 205),
        (0.08, 0.15, 0.031, 5.0, 60, None, 202),
        (-0.12, 0.10, 0.034, 4.8, 68, None, 197),
    ):
        h.base = base
        h.swept([(x * 0.95, 23 + 13 * abs(x), 0.2), (x, 30 + 12 * abs(x), tall * 0.44), (x + 0.4 * dx, 42 + 7 * abs(x), tall * 0.84), (x + dx, long, tall * 1.28)], w, light, 1, n=16, root=0.42, belly=0.40, tip=0.05, thick=0.38)
    beard(h)
    return h


def beard(h):
    """Full and trimmed round, close to the jaw at the sides, one calm curve below; the moustache lies over the lip and runs into it."""
    b = Beard(h, _wide, narrow=0.20, deep=8.0)
    hem = [(-97, 11.0, 0.0), (-83, 4.2, 0), (-68, -0.2, 0.3), (-54, -0.6, 0), (-39, -3.8, 0.4), (-25, -3.2, 0), (-9, -6.4, 0.3), (4, -5.0, 0), (17, -5.9, 0.3), (30, -2.8, 0), (44, -3.0, 0.4), (58, -0.2, 0), (71, 0.8, 0.3), (84, 4.8, 0), (97, 11.0, 0.0)]
    top = [(0, 5.4), (9, 5.3), (18, 5.4), (30, 7.0), (42, 8.8), (56, 10.4), (70, 13.4), (80, 18.0), (98, 23.0)]
    b.row(top, hem, [(0, 0.05), (0.16, 0.9), (0.45, 1.9), (0.8, 2.1), (1, 1.3)], base=192, light=0.46, seed=6, per=5, rows=13)
    b.locks([
        ([(0.4, 5.6, 0.2), (0.2, 4.0, 1.7), (0.8, 1.2, 2.6), (1.6, -2.4, 2.9)], 1.9, 1, (0.40, 0.06), 1),
        ([(17, 5.6, 0.4), (17, 3.4, 1.8), (14, 0.4, 2.5), (11, -3.2, 2.6)], 1.9, 1, None, 1),
        ([(17, 5.6, 0.4), (17, 3.4, 1.8), (15, 0.6, 2.5), (13, -2.6, 2.6)], 1.9, 1, None, -1),
        # The moustache: two broad halves that go down past the corners of the mouth and lose themselves in the beard.
        ([(-4.5, 10.3, 0.2), (7, 10.6, 0.8), (19, 9.4, 0.8), (29, 7.2, 1.2), (35, 4.2, 2.0)], 1.35, 1, (0.40, 0.06), 1),
        ([(-4.5, 10.3, 0.2), (7, 10.6, 0.8), (19, 9.3, 0.8), (29, 6.9, 1.2), (36, 3.6, 2.0)], 1.35, 1, None, -1),
    ], base=199)
