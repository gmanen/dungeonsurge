"""Brother Tomas, shieldbearer of the temple: he was a soldier first, and has kept the arm for it.

A dark brown habit to the knees over a shirt of mail; a grey-green cloth wound round his neck, one end of it across his
breast and under the rope at his waist, the other in a point on his back with a pilgrim's shell. One steel plate on the
shoulder of the arm that strikes, held by a strap under the other arm; steel round both forearms. Cropped hair, a full beard.
"""

import math

import numpy as np

import hale
import relief
from body import CHIN, HEAD_Z, head_point, on_torso, trunk
from brakk import roll
from dorn import beard
from drawn import tone, under, wedge
from hair import Hair
from heads import head
from ilse import shirt
from mesh import curve, smooth, spline, unit
from odo import BELT, rope, skirt_at
from outfits import D, Suit, bare_hands, boots, legs, stitches, weave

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


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "broad")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 + 0.18 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.184, 0.187, 0.186, 0.170, 0.142, 0.114, 0.110, 0.07, 0.035, 0.026])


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
    from odo import FOLDS

    for i, (c, _) in enumerate(FOLDS):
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
    # Before the arm it goes in under the cloth of the armhole, or it would lie over the sleeve.
    path = spline(np.array([(-50, 1.352), (-20, 1.322), (20, 1.288), (60, 1.262), (94, 1.255)]) * [1 / 60, 8], 34) / [1 / 60, 8]
    lift = lambda a, y: float(over(a, (1.396 - y) / (1.396 - BELT + 0.02))) + 0.010 - 0.006 * smooth(50, 68, np.array(a)) - 0.034 * smooth(72, 94, np.array(a)) + 0.014 * smooth(-12, 6, np.array(a)) * smooth(70, 50, np.array(a))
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
    relief.worn_trousers(legs(s, TROUSERS, puff=0.004, low=0.14))
    p = boots(s, BOOT, top=0.360, wide=0.010, sole="#2c1f1c", rows=18, cuff=CUFF, cuff_drop=0.055)
    relief.creased(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)]], 8, 1.1, 0.66)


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
    """Cropped to a finger's breadth, brushed up from the brow; a full beard under it, trimmed round."""
    h = Hair("hair:tomas", 9, round=0.70, ring=0.196, cap=0.78).cap(0.007, line=hairline).drawn(186, 6, lift=22).roots(hairline, 172)
    how = dict(root=0.40, belly=0.40, thick=0.28, cup=0.26, fine=1.4, n=12, sides=7)
    r = h.rng
    # Nape, back and sides: short, all of it down and forward, close to the skull.
    for i, a in enumerate(np.linspace(108, 252, 11)):
        h.blade([(a, 0.118, 0.006), (a + 1, 0.092, 0.010), (a + 3, 0.066, 0.009), (a + 5, 0.036 + 0.010 * (i % 2), 0.009)], 0.021, skin=3 if i % 3 else 2, **how)
    for i, a in enumerate(np.linspace(94, 266, 11)):
        k = 1 if a < 180 else -1
        h.blade([(a, 0.176, 0.006), (a - 2 * k, 0.146, 0.013), (a - 5 * k, 0.114, 0.013), (a - 9 * k, 0.080 + 0.012 * (i % 2), 0.012)], 0.025, skin=(0, 3, 1, 2)[i % 4], **how)
    for i, a in enumerate(np.linspace(76, 284, 11)):
        k = 1 if a < 180 else -1
        h.blade([(a + 4 * k, 0.224, 0.006), (a + 2 * k, 0.204, 0.016), (a - 2 * k, 0.172, 0.018), (a - 6 * k, 0.138 + 0.010 * (i % 2), 0.017)], 0.029, skin=(2, 0, 3, 1)[i % 4], **how)
    for m in (-1, 1):
        # Before the ears it runs down into the beard.
        h.blade([(m * 60, 0.172, 0.004), (m * 70, 0.140, 0.009), (m * 75, 0.100, 0.009), (m * 74, 0.056, 0.008)], 0.0185, skin=3, **how)
        h.blade([(m * 50, 0.196, 0.004), (m * 62, 0.204, 0.013), (m * 78, 0.192, 0.017), (m * 94, 0.166, 0.016)], 0.026, skin=1, **how)
        h.blade([(m * 58, 0.180, 0.004), (m * 70, 0.178, 0.012), (m * 84, 0.160, 0.014), (m * 97, 0.132, 0.013)], 0.021, skin=0, **how)
    # The top, from the crown forward in rows like tiles. Every lock stands up a little at its end; no two rows alike.
    whole, h.round = h.round, 0.72
    top = lambda x, z, up: CHIN + 0.2365 - 4.4 * x * x - (6.2 if z > 0 else 4.6) * z * z + up
    for r_, (z, n, w) in enumerate(((-0.066, 4, 0.026), (-0.034, 5, 0.025), (0.000, 5, 0.024), (0.030, 5, 0.022))):
        for k, x in enumerate(np.linspace(-0.050, 0.050, n) + 0.006 * (-1) ** r_):
            x += r.uniform(-0.003, 0.003)
            lift, long = r.uniform(0.012, 0.019), r.uniform(0.9, 1.15)
            z1, z2 = z + 0.020 * long, z + 0.044 * long
            side = x * 1.10 + 0.005
            h.blade([[x, top(x, z - 0.022, 0.001), z - 0.022], [x, top(x, z, 0.012), z], [x * 1.04 + 0.002, top(x, z1, 0.014), z1], [side, top(x, z2, lift), z2]], w, raw=True, up=[x * 6, 1.0, 0.1], skin=(k * 2 + r_) % 4, **how)
    # Over the brow: brushed up and to his left, of different length, their roots behind the line.
    for a, back, tall, w, lean, skin in ((-50, 0.014, 0.020, 0.0165, -6, 1), (-36, 0.009, 0.029, 0.0190, -5, 0), (-21, 0.013, 0.036, 0.0200, 4, 2), (-7, 0.006, 0.033, 0.0175, 6, 1), (8, 0.012, 0.040, 0.0210, 8, 0), (23, 0.007, 0.032, 0.0180, 8, 3), (37, 0.013, 0.027, 0.0185, 8, 1), (51, 0.009, 0.019, 0.0160, 6, 0)):
        low = float(hairline(abs(a))) + back
        h.blade([(a, low, 0.003), (a + lean * 0.3, low + 0.014, 0.014), (a + lean * 0.7, min(low + 0.030, 0.232), 0.020), (a + lean, min(low + 0.040, 0.2362), 0.010 + tall * 0.5)], w, skin=skin, **{**how, "root": 0.14, "n": 14})
    h.round = whole
    h.wisps([(-30, -0.012), (4, -0.010), (44, -0.012)], hairline, lean=5)
    beard(h, 0.50)
    # In the beard too: thin ones between the broad, and no straight edge under them.
    for b, y0, down, skin in ((-60, 0.046, 0.008, 1), (58, 0.044, 0.012, 0), (-42, 0.040, 0.018, 3), (40, 0.040, 0.014, 2), (-24, 0.030, 0.034, 0), (23, 0.030, 0.029, 3), (-8, 0.018, 0.043, 1), (9, 0.018, 0.038, 0)):
        s_, c_ = math.sin(b * D), math.cos(b * D)
        h.blade([head_point(b * D, y0, 0.010), head_point(b * D, y0 * 0.45, 0.019), [0.062 * s_, CHIN - down * 0.45, 0.014 + 0.076 * c_], [0.048 * s_, CHIN - down, 0.008 + 0.068 * c_]], 0.0085, raw=True, n=13, root=0.4, belly=0.42, thick=0.42, cup=0.1, sides=6, straight=(0.05, 0.6), fine=1.6, skin=skin)
    h.points().loose([
        ([(-30, 0.206, 0.020), (-26, 0.226, 0.030), (-20, 0.234, 0.044)], 0.8),
        ([(20, 0.208, 0.020), (26, 0.228, 0.032), (36, 0.232, 0.046)], 0.8),
        ([(122, 0.150, 0.020), (117, 0.116, 0.026), (113, 0.084, 0.030)], 0.8),
        ([(238, 0.150, 0.020), (243, 0.116, 0.026), (248, 0.084, 0.030)], 0.8),
    ])
    return h
