"""Brother Tomas, shieldbearer of the temple: he was a soldier first, and has kept the arm for it.

A dark brown habit to the knees over a shirt of mail; a grey-green cloth wound round his neck, one end of it across his
breast and under the rope at his waist, the other in a point on his back with a pilgrim's shell. One steel plate on the
shoulder of the arm that strikes, held by a strap under the other arm; steel round both forearms. Cropped hair, a full beard.
"""

import math

import numpy as np

import hale
from body import CHIN, HEAD_Z, on_torso, trunk
from brakk import roll
from dorn import beard, skins
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from ilse import shirt
from mesh import curve, smooth, spline, unit
from odo import BELT, rope, skirt_at
from outfits import D, Suit, bare_hands, boots, legs, weave

HABIT, HABIT_DARK = "#5c473f", "#3b2d2a"
SAGE, SAGE_DARK = "#87927a", "#5f6a58"
SHELL, SHELL_DARK = "#c7a563", "#7c6034"
STRAP, TROUSERS, BOOT, CUFF = "#3d2b23", "#4b3a34", "#5a4334", "#6d5341"
WARM, INK = (0.72, 0.66, 0.70), (0.44, 0.36, 0.38)
GREEN_SHADE, GREEN_INK = (0.74, 0.74, 0.78), (0.48, 0.50, 0.50)
HEM = 0.530
LEG, UP = 1.015, 0.95 * 0.015


# --- his build: broad and solid, a square jaw -----------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.08, 1.30, y)[..., None]
    return (np.array([1.12, 1, 1.14]) + chest * np.array([1, 0, 0.3])) * (1 - k) + np.array([1.02, 1, 1.02]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        ahead = smooth(0.05, 0.075, p[..., 2]) * (y > 1.447)
        g = lambda h0, sx, sh: np.exp(-((p[..., 0] / sx) ** 2) - ((y - 1.452 - h0) / sh) ** 2)
        p[..., 0] *= 1 + 0.12 * np.exp(-(((y - 1.470) / 0.015) ** 2)) * smooth(-0.03, 0.04, p[..., 2]) * (y > 1.4465)
        p[..., 2] += ahead * (0.0030 * g(0.066, 0.011, 0.009) + 0.0012 * g(0.040, 0.014, 0.007))
        p[..., 0] *= 1 + 0.18 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.180, 0.181, 0.180, 0.168, 0.142, 0.114, 0.110, 0.07, 0.035, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.36)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- the habit ------------------------------------------------------------------------------------------------------------


def over(a, t):
    return 0.024 + 0.012 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.45) / 0.30) ** 2)) + 0.008 * np.exp(-(((t - 0.88) / 0.07) ** 2))


def skirt(a, y, out=0.0):
    """The habit below the rope, with room for his knees in front."""
    room = 0.032 * np.exp(-((np.asarray(a, float) / 62) ** 2)) * smooth(0.98, 0.74, np.asarray(y, float))
    return skirt_at(a, y, out + room)


def habit(s):
    p = s.patch(1100, 420, HABIT)
    weave(p, 7, 0.020)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.05), wedge(0.70, 0.46, 0.65, 1.0, 0.055), wedge(0.13, 0.4, 0.09, 1.0, 0.05), wedge(0.86, 0.45, 0.90, 1.0, 0.05)], WARM)
    pen(p, [[(0.31, 0.52), (0.35, 0.75), (0.365, 0.98)], [(0.70, 0.56), (0.665, 0.78), (0.65, 0.98)], [(0.5, 0.06), (0.503, 0.5), (0.5, 1.0)]], 7, INK)
    # No sleeves: the mail comes out at the shoulders.
    s.wrap(BELT - 0.02, lambda a: 1.396 - 0.030 * np.exp(-(((np.abs(a) - 90) / 28) ** 2)), over, p, rows=20, cols=61, thick=0.006, lining=s.plain(HABIT_DARK))
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 16)
    aa, tt = np.meshgrid(a, t)
    q = skirt(aa, BELT - (BELT - HEM) * tt)
    q[:, -1] = q[:, 0]
    k = s.patch(1400, 560, HABIT)
    weave(k, 5, 0.020)
    shade, ink = [], []
    from odo import FOLDS

    for i, (c, _) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 4 * (-1) ** i + 180) / 360
        for turn in (0, 1, -1):
            shade.append(wedge(u0 + turn, 0.05, u1 + turn + 0.004, 1.0, 0.050))
            ink.append([(u0 + turn, 0.05), ((u0 + u1) / 2 + turn, 0.5), (u1 + turn, 0.97)])
    tone(k, [*shade, under(0.10, 0.012, 4)], WARM)
    pen(k, ink, 9, INK)
    k.rect(0, 0.935, 1, 1, HABIT_DARK)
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
    pen(p, [[(0.34, 0.03), (0.40, 0.5), (0.46, 0.98)], [(0.78, 0.15), (0.74, 0.55), (0.66, 0.97)]], 8, GREEN_INK)
    p.rect(0, 0, 0.06, 1, SAGE_DARK).rect(0.94, 0, 1, 1, SAGE_DARK)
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
    pen(e, [[(0.46, 0.03), (0.45, 0.5), (0.38, 0.86)], [(0.72, 0.10), (0.74, 0.5), (0.80, 0.86)]], 8, GREEN_INK)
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
    s.part.sheet(q, 0.006, b, "chest", away=np.stack([y * 0, y, y * 0], 1), lining_patch=lining)
    for edge in (q[:, 0], q[:, -1]):
        s.rim(edge, 0.0042, lining, "chest", loop=False, up=(0, 0, -1))
    shell(s, *on_torso(math.pi, 1.245, 0.056))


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
    """Two plates that slide over each other, on the right shoulder only, and the strap under his left arm that holds them."""
    m = s.part.mark()
    p = hale.bevel(s.patch(600, 240, hale.STEEL))
    hale.plate(s, p, 0.116, 66, 112, 64, flare=0.13, seed=3.0, follow=55)
    p = hale.bevel(s.patch(860, 540, hale.STEEL))
    for k in (0.20, 0.76):
        hale.streak(p, k, 0.14, 0.88, 0.042)
    hale.nicks(p, [(0.40, 0.94, 0.02, -0.07), (0.66, 0.95, 0.03, -0.05)])
    points, centre = hale.plate(s, p, 0.136, -24, 70, 68, point=11, seed=5.0, off=(0.0, -0.014, 0.0))
    hale.rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    hale.only(s, m, right=True)
    p = s.plain(STRAP)
    path = spline(np.array([(-50, 1.352), (-20, 1.322), (20, 1.288), (60, 1.262), (92, 1.255)]) * [1 / 60, 8], 30) / [1 / 60, 8]
    lift = lambda a, y: float(over(a, (1.396 - y) / (1.396 - BELT + 0.02))) + 0.010 + 0.014 * smooth(-12, 6, np.array(a)) * smooth(70, 50, np.array(a))
    spots = [on_torso(a * D, y, float(lift(a, y))) for a, y in path]
    s.band([q for q, _ in spots], [f[2] for _, f in spots], 0.030, 0.006, p, trunk)
    s.strap([(-130, 1.352), (-160, 1.322), (-200, 1.288), (-240, 1.262), (-268, 1.255)], 0.030, 0.006, 0.035, p, n=22)
    at, f = on_torso(-26 * D, 1.329, 0.048)
    s.buckle(at, f, 0.017, 0.020, s.plain(hale.STEEL_WORN, "metal"), trunk, 0.0034)


def loop(s, low=0.0):
    """A leather tab over the rope at his left, out to the loop that the mace hangs in (scene/models/gear.ts)."""
    p = s.plain(STRAP)
    foot, f = on_torso(66 * D, BELT - 0.018, 0.046)
    top, _ = on_torso(66 * D, BELT + 0.004, 0.060)
    way = spline(np.array([foot, top, [0.222, 1.066 - low, 0.066], [0.240, 1.072 - low, 0.065]]), 10)
    s.part.tube(way, 0.016, p, "hips", sides=6, flat=0.28, up=(0, 0.5, 0.9))
    s.part.blob(top + f[2] * 0.006 - f[1] * 0.004, (0.0065, 0.0065, 0.004), s.plain(hale.STEEL_WORN, "metal"), "hips", axes=f, n=5)


def lower(s):
    legs(s, TROUSERS, puff=0.004, low=0.14)
    p = boots(s, BOOT, top=0.360, wide=0.010, sole="#2c1f1c", rows=18, cuff=CUFF, cuff_drop=0.055)
    pen(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)]], 6, INK)


def outfit():
    from pack import Entry

    s = Suit("outfit:tomas")
    s.low = s.drops(BELT, 0.090, (0.74, 0.19), (0.78, -0.18), HEM, 74)
    lower(s)
    bare_hands(s)
    shirt(s)
    habit(s)
    cloth(s)
    shoulder(s)
    hale.forearms(s)
    rope(s)
    loop(s)
    s.bones["belt"] = ("hips", (0.222, 0.935, 0.020))  # where the mace hangs, clear of the habit
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard -------------------------------------------------------------------------------------------------------


def hair():
    """Cropped to a finger's breadth, a full beard under it."""
    h = Hair("hair:tomas", 9, round=0.70, ring=0.200).cap(0.008, line=hairline)
    skins(h, (204, 208, 198, 190))
    how = dict(root=0.65, belly=0.40, thick=0.26, cup=0.28, fine=1.5, n=12, sides=8)
    for i, a in enumerate(np.linspace(108, 252, 9)):
        h.blade([(a, 0.128, 0.006), (a, 0.100, 0.009), (a, 0.072, 0.008), (a, 0.046 + 0.008 * (i % 2), 0.007)], 0.024, skin=3, **how)
    for i, a in enumerate(np.linspace(92, 268, 11)):
        h.blade([(a, 0.208, 0.002), (a, 0.178, 0.011), (a + 3, 0.138, 0.011), (a + 5, 0.100 + 0.010 * (i % 2), 0.009)], 0.030, skin=(0, 2, 3, 1)[i % 4], **how)
    for m in (-1, 1):
        h.blade([(m * 62, 0.176, 0.005), (m * 72, 0.140, 0.010), (m * 75, 0.100, 0.009), (m * 74, 0.058, 0.008)], 0.0180, skin=3, **how)
        h.blade([(m * 46, 0.208, 0.002), (m * 60, 0.196, 0.010), (m * 76, 0.172, 0.011), (m * 88, 0.140, 0.009)], 0.026, skin=1, **how)
    # The top: short locks in rows, all of them forward.
    for r, z in enumerate((-0.060, -0.022, 0.018, 0.054)):
        for k, x in enumerate(np.linspace(-0.056, 0.056, 5) + 0.007 * (-1) ** r):
            y = lambda zz, up: CHIN + 0.236 - 4.6 * x * x - 5.0 * (zz - 0.0) ** 2 + up
            if y(z, 0) < CHIN + 0.196:
                continue
            h.blade([[x, y(z - 0.030, 0.000), z - 0.030], [x, y(z - 0.008, 0.009), z - 0.008], [x * 1.01, y(z + 0.018, 0.010), z + 0.018], [x * 1.02, y(z + 0.040, 0.006), z + 0.040]], 0.021, raw=True, up=[x * 6, 1.0, 0.1], skin=(k + r) % 4, **how)
    for k, a in enumerate((-48, -34, -21, -8, 6, 19, 33, 47)):
        low = float(hairline(abs(a)))
        h.blade([(a, 0.226, 0.010), (a, 0.214, 0.016), (a, low + 0.006, 0.014), (a + 5 * (-1) ** k, low - 0.014 - 0.005 * (k % 3), 0.009)], 0.0165, skin=(0, 2, 1)[k % 3], **how)
    beard(h, 0.55)
    return h
