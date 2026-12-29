"""Jasper, quartermaster of the adventurers' guild, who used to lead parties down: about fifty, grey-blond hair combed back and tied low,
a short grey beard, green eyes and an old cut beside one of them.

He wears the guild's blue as a waistcoat over a shirt with rolled sleeves, its gold as a kerchief, and still the satchel and the high
boots of the road. Made on the usual body like all who have one of their own (`bodies.ts`): no waist or chest of his own in the cloth.
"""

import math

import numpy as np

import heroes
import legwear
import planes
import relief
import uniform
from beards import Beard
from body import CHIN, on_torso, torso, trunk
from drawn import tone, wedge
from herohair import Wig, cord
from mesh import TAU, smooth, spline, unit
from outfits import D, LEATHERS, stitches, weave
from planes import U

BLUE, BLUE_DARK, BLUE_SHADE = "#35609e", "#27477a", (0.76, 0.75, 0.84)
GOLD, GOLD_LINE, KERCHIEF, KERCHIEF_DARK, GOLD_SHADE = "#d3a344", "#d9b45c", "#d6ab45", "#9a7430", (0.80, 0.70, 0.66)
GREY, GREY_THREAD = "#77757a", "#97949a"
BOOT, BOOT_CUFF, BOOT_DARK, SOLE, THREAD = "#6b4631", "#84593d", "#4e3325", "#2a1d18", "#b98f62"
SATCHEL, SATCHEL_DARK, STRAP = "#7c4f33", "#5b3826", "#664029"
STAFF, STAFF_DARK = "#6d4a34", "#52372a"
LEATHERS.update((BOOT, BOOT_CUFF, BOOT_DARK, SATCHEL, SATCHEL_DARK, STRAP))
BLOND, FADED = "#cdbf9c", "#bdb4a4"  # what is left of it, on top and in front; all else is silver, the dye of his hair

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0890, -0.0100])
JAW = planes.under_chin(planes.hardy, 0.0010, ends=(46, 14))
build = heroes.fitted(planes.hardy, 0.95)
bare = heroes.bare


def surface(a, h):
    return planes.hardy().surface(a, h)


# --- waistcoat ------------------------------------------------------------------------------------------------------------


def lies(y):
    """How far the shirt lies off him at a height, and with it whatever is worn over it."""
    top = float(uniform.TOP(0.0))
    return uniform.shirt_off(0.0, np.clip((top - np.asarray(y, float)) / (top - uniform.LOW), 0, 1))


def neck(a):
    """The upper edge: a long opening in front, round the arms, high behind."""
    b = np.abs(np.asarray(a, float))
    return 1.404 - 0.050 * np.exp(-(((b - 92) / 25) ** 2)) - 0.186 * np.clip(1 - b / 41, 0, 1) ** 1.05


def hem(a):
    """The lower one: two points in front, from there up to the hips and level behind."""
    b = np.abs(np.asarray(a, float))
    return 0.992 - 0.040 * np.exp(-(((b - 13) / 11) ** 2)) + 0.006 * np.exp(-((b / 4) ** 2))


def over(a, y):
    """How far out the waistcoat lies."""
    y = np.asarray(y, float)
    low = smooth(1.075, 1.02, y)
    return np.maximum(lies(y), 0.0195 * low + 0.012 * (1 - low)) + 0.0065 + 0.0025 * np.exp(-(((np.abs(np.asarray(a, float)) - 92) / 34) ** 2)) + 0.005 * smooth(1.03, 0.96, y)


TUGS = [([(-46, 0.52), (-30, 0.66), (-8, 0.72)], 0.0045, 0.012), ([(48, 0.50), (30, 0.63), (8, 0.69)], 0.0045, 0.012), ([(-80, 0.44), (-66, 0.62), (-50, 0.72)], 0.007, 0.013), ([(82, 0.46), (68, 0.62), (54, 0.70)], 0.007, 0.013),
        ([(-84, 0.72), (-60, 0.80), (-36, 0.78)], 0.005, 0.012), ([(86, 0.70), (62, 0.79), (38, 0.77)], 0.005, 0.012), ([(118, 0.40), (132, 0.60), (150, 0.70)], 0.007, 0.014), ([(-116, 0.42), (-132, 0.62), (-150, 0.71)], 0.007, 0.014)]


def waistcoat(s):
    p = s.patch(1300, 560, BLUE)
    weave(p, 5, 0.012)
    u = lambda a: (a + 180) / 360
    tone(p, [*(wedge(u(w[0][0]), w[0][1], u(w[-1][0]), w[-1][1] + 0.10, 0.028) for w, _, _ in TUGS)], BLUE_SHADE)
    relief.creased(p, [[(u(c), v) for c, v in w] for w, _, _ in TUGS], 8, 0.5, 0.70)
    # Darts, side seams, the back seam, two small pockets with a welt.
    relief.creased(p, [[(u(m * 34), 0.42), (u(m * 33), 0.7), (u(m * 30), 1.0)] for m in (-1, 1)] + [[(u(m * 90), 0.0), (u(m * 90), 0.5), (u(m * 90), 1.0)] for m in (-1, 1)] + [[(u(m * 150), 0.05), (u(m * 158), 0.5), (u(m * 160), 1.0)] for m in (-1, 1)], 5, 1.0, 0.68)
    relief.creased(p, [[(u(3.5), 0.0), (u(3.5), 0.5), (u(3.5), 1.0)]], 6, 1.2, 0.62)
    for m in (-1, 1):
        relief.creased(p, [[(u(m * 24), 0.735), (u(m * 36), 0.720), (u(m * 49), 0.725)], [(u(m * 24), 0.775), (u(m * 36), 0.760), (u(m * 49), 0.765)]], 6, 1.1, 0.62)
    # A gold line round each arm.
    for m in (-1, 1):
        p.line(spline(np.array([(u(m * b), t) for b, t in ((57, 0.0), (62, 0.18), (71, 0.31), (90, 0.36), (109, 0.31), (118, 0.18), (123, 0.0))]), 30), 0.0052, GOLD_LINE)
    c, rows = 85, 22
    a, t = np.linspace(-180, 180, c), np.linspace(0, 1, rows)
    a = np.sort(np.concatenate([a[np.abs(a) > 2], [-1.5, 0.0, 1.5]]))
    aa, tt = np.meshgrid(a, t)
    y = neck(aa) + (hem(aa) - neck(aa)) * tt
    q = torso(aa * D, y, over(aa, y) - relief.creases(aa, tt, TUGS, 0.28))
    q[:, -1] = q[:, 0]
    s.part.sheet(q, 0.0045, p, trunk, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(BLUE_DARK), closed=True)
    # A gold cord along every edge.
    cord_ = s.plain(GOLD_LINE)
    b = np.unique(np.concatenate([np.linspace(-180, 180, 97), np.linspace(-42, 42, 31)]))[:-1]
    for edge, up in ((neck, -0.0035), (hem, 0.0035)):
        line = torso(b * D, edge(b) + up, over(b, edge(b)) + 0.0035)
        s.part.tube(line, 0.0036, cord_, trunk, sides=6, loop=True)
    horn = s.plain(BOOT_DARK)
    for h in (1.188, 1.140, 1.092, 1.044):
        at, f = on_torso(-1.5 * D, h, float(over(0.0, h)) + 0.0035)
        s.knob(at, f, 0.0078, horn, trunk, 0.5)


def unseen(chunk):
    """Leaves out what of the shirt lies under the waistcoat: folded cloth under folded cloth comes through it."""
    p, f = chunk[0], chunk[3]
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2])))
    hidden = (p[:, 1] < neck(a) - 0.075) | ((a > 50) & (p[:, 1] < 1.300))
    chunk[3] = f[~hidden[f].all(1)]


def pin(s):
    """The guild's star, as small as he could get it."""
    y = 1.290
    at, f = on_torso(38 * D, y, float(over(0.0, y)) + 0.0045)
    side, up, out = f
    k = np.arange(17)
    far = np.where(k % 4 == 0, 0.0230, np.where(k % 2 == 0, 0.0125, 0.0080))
    b = k * TAU / 16
    ringed = lambda wide, z: at + (np.sin(b) * far * wide)[:, None] * side + (np.cos(b) * far * wide)[:, None] * up + out * z
    s.part.grid(np.stack([ringed(1.0, -0.002), ringed(1.0, 0.0022), ringed(0.86, 0.0036), ringed(0.0, 0.0085)]), s.plain(GOLD, "metal"), "chest", away=at - out * 0.02)


# --- staff ------------------------------------------------------------------------------------------------------------------


def staff(s):
    """Taller than his shoulder, cut from a crooked branch, its head carved to a point: in his right hand, upright while he stands."""
    from body import WRIST

    m = s.part.mark()
    at = np.array([WRIST[0] + 0.075, WRIST[1] - 0.020, WRIST[2]])
    wood = s.patch(120, 900, STAFF)
    weave(wood, 61, 0.03)
    relief.creased(wood, [[(u, v), (u + 0.10, v + 0.12), (u + 0.04, v + 0.26)] for u, v in ((0.2, 0.05), (0.6, 0.16), (0.3, 0.33), (0.7, 0.50), (0.15, 0.66))], 5, 0.9, 0.62)
    z = np.linspace(-1.200, 0.170, 20)
    bend = smooth(0.06, 0.25, np.abs(z))  # straight where he holds it
    way = np.stack([at[0] + 0.010 * np.sin(9 * z + 0.6) * bend, at[1] + 0.008 * np.sin(13 * z + 2.0) * bend, at[2] + z], 1)
    s.part.tube(way, 0.0130 + 0.0035 * smooth(-1.2, 0.1, z) + 0.0016 * np.sin(31 * z) * bend, wood, "leftHand", sides=7, up=(0, 1, 0))
    top = way[-1]
    turned = [(-0.004, 0.0165), (0.004, 0.0270), (0.014, 0.0270), (0.020, 0.0200), (0.028, 0.0205), (0.034, 0.0300), (0.046, 0.0310), (0.054, 0.0220), (0.062, 0.0230), (0.078, 0.0300), (0.098, 0.0245), (0.124, 0.0090), (0.132, 0.0005)]
    s.part.tube([top + [0, 0, d] for d, _ in turned], [r for _, r in turned], s.plain(STAFF_DARK), "leftHand", sides=10, up=(0, 1, 0))
    ferrule = way[0]
    s.part.tube([ferrule + [0, 0, d] for d in (-0.012, -0.010, 0.050, 0.052)], [0.0005, 0.0125, 0.0160, 0.0125], s.plain(STAFF_DARK), "leftHand", sides=8, up=(0, 1, 0))
    legwear.only(s, m, True)


# --- at the neck ------------------------------------------------------------------------------------------------------------


def kerchief(s):
    """Folded once to a triangle, its point in front, its ends knotted behind under the collar."""
    a, t = np.linspace(-180, 180, 65), np.linspace(0, 1, 14)
    aa, tt = np.meshgrid(a, t)
    b = np.abs(aa)
    high = 1.424 - 0.028 * np.exp(-((b / 34) ** 2))
    low = 1.392 - 0.105 * np.clip(1 - b / 62, 0, 1) ** 1.15
    y = high + (low - high) * tt
    front = np.exp(-((b / 52) ** 2))
    # It hangs in bows from the shoulders: two deep ones, the lower one uneven.
    bow = np.cos(TAU * (2.35 * tt + 0.10 * np.sin(aa * D * 2 + 0.7) - 0.04))
    off = 0.0185 + 0.0060 * bow * (0.35 + 0.65 * front) * smooth(1.0, 0.86, tt) - 0.004 * smooth(0.10, 0.0, tt) + 0.004 * front
    q = torso(aa * D, y, off)
    q[:, -1] = q[:, 0]
    p = s.patch(900, 240, KERCHIEF)
    weave(p, 11, 0.012)
    u = lambda c: (c + 180) / 360
    for v in (0.255, 0.68):
        tone(p, [[(u(-62), v - 0.04), (u(-20), v - 0.05), (u(14), v - 0.02), (u(60), v - 0.05), (u(40), v + 0.05), (u(4), v + 0.11), (u(-34), v + 0.06)]], GOLD_SHADE)
        relief.creased(p, [[(u(-64), v - 0.03), (u(-8), v + 0.02), (u(58), v - 0.03)]], 8, 1.0, 0.68)
    relief.creased(p, [[(u(-40), 0.42), (u(-24), 0.50), (u(-6), 0.52)], [(u(38), 0.86), (u(22), 0.90), (u(8), 0.93)]], 6, 0.9, 0.72)
    near = lambda v: {"chest": 1 - 0.5 * smooth(1.395, 1.430, v[:, 1]), "neck": 0.5 * smooth(1.395, 1.430, v[:, 1])}
    s.part.sheet(q, 0.0035, p, near, away=np.stack([t * 0, y.mean(1), t * 0 - 0.010], 1), lining_patch=s.plain(KERCHIEF_DARK), closed=True)


def collar(s, colour=uniform.COLLAR, dark=uniform.CREAM_LOW, off=0.0, point=0.092):
    """Of a shirt, open, with long points; `off`: how much further out it lies, over whatever is worn; `point`: how far they reach down."""
    a = np.linspace(20, 340, 75)
    side = np.minimum(a, 360 - a)
    top = 1.436 - 0.020 * np.exp(-(((side - 20) / 24) ** 2))
    edge = 1.398 - 0.010 * smooth(60, 120, side) - point * np.clip(1 - np.abs(side - 34) / 24, 0, 1) ** 1.25
    fold = [(-0.034, 0.0150), (-0.014, 0.0160), (-0.002, 0.0190), (0.0015, 0.0220), (-0.002, 0.0250)]
    q = [torso(a * D, top + y, off) for y, off in fold]
    q += [torso(a * D, top - 0.002 + (edge - top + 0.002) * t, 0.0250 + (0.0185 + off) * t + 0.0015 * t * np.cos(3 * a * D)) for t in (0.3, 0.6, 0.85, 1.0)]
    q = np.array(q)
    c = s.patch(900, 220, colour)
    weave(c, 31, 0.012)
    c.shade(lambda u, v: 1.03 - 0.10 * smooth(0.5, 0.3, v))
    relief.creased(c, [[(0.0, 0.92), (0.5, 0.92), (1.0, 0.92)]], 6, 0.8, 0.80)
    near = lambda v: {"chest": 1 - 0.55 * smooth(1.395, 1.435, v[:, 1]), "neck": 0.55 * smooth(1.395, 1.435, v[:, 1])}
    s.part.sheet(q, 0.0032, c, near, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 0].mean(1) * 0 - 0.012], 1), lining_patch=s.plain(dark))


# --- the satchel ------------------------------------------------------------------------------------------------------------

HANGS = 98  # where round his hips, in degrees


def satchel(s):
    hide = s.patch(1200, 70, STRAP)
    weave(hide, 7, 0.03)
    relief.tooled(hide, THREAD, 0.13, 90)
    # From the bag over his breast and his right shoulder, and down the back to it again.
    way = [(90, 0.972), (74, 1.020), (42, 1.115), (6, 1.225), (-28, 1.318), (-58, 1.372), (-90, 1.396), (-122, 1.374), (-152, 1.300), (-184, 1.196), (-218, 1.090), (-242, 1.012), (-255, 0.972)]
    fine = spline(np.array(way, float) * [1 / 60, 8], 110) / [1 / 60, 8]
    pts, outs = [], []
    for a, y in fine:
        at, f = on_torso(a * D, y, float(over(a, y)) + 0.0085 - 0.0045 * float(smooth(1.33, 1.37, y)))
        pts.append(at)
        outs.append(f[2])
    s.band(pts, outs, 0.030, 0.0040, hide, trunk, whole=True)
    brass = s.plain(GOLD, "metal")
    i = 31
    along = unit(pts[i + 1] - pts[i - 1])
    out = unit(outs[i])
    side = unit(np.cross(along, out))
    s.buckle(pts[i] + out * 0.004, np.stack([side, along, out]), 0.0215, 0.0190, brass, trunk, 0.0034)
    # The bag: a body of stiff hide, a flap that comes down over half of it, a strap with a buckle.
    low = lambda p: {"hips": np.full(len(p), 0.88), "leftUpperLeg": np.full(len(p), 0.12)}
    at, f = on_torso(HANGS * D, 0.900, 0.024)
    side, _, out = f
    out = unit(out * [1, 0, 1])
    up = np.array([0, 1.0, 0])
    side = np.cross(up, out)
    ax = np.stack([side, up, out])
    c = at + out * 0.026
    w, h, d = 0.088, 0.068, 0.027
    body = s.patch(300, 260, SATCHEL)
    weave(body, 9, 0.04)
    body.shade(lambda u, v: 1.05 - 0.22 * v)
    s.part.blob(c, (w, h, d), body, low, axes=ax, square=(0.22, 0.30), n=12)
    k, v = np.meshgrid(np.linspace(-1, 1, 19), np.linspace(0, 1, 13))
    drop = np.interp(v, [0, 0.12, 0.26, 0.40, 1], [0, 0, 0.004, 0.020, 0.094 ]) + 0.014 * np.sqrt(np.clip(1 - k**2, 0, 1)) * smooth(0.45, 1, v)
    deep = np.interp(v, [0, 0.12, 0.26, 0.40, 1], [-d - 0.003, -0.4 * d, 0.55 * d, d + 0.0035, d + 0.0060])
    wide = w * 1.025 - 0.022 * smooth(0.80, 1.0, np.abs(k)) * smooth(0.75, 1.0, v) * np.sign(1)
    g = c + side * (k * wide)[..., None] + up * (h + 0.0045 - drop)[..., None] + out * (deep - 0.0045 * smooth(0.75, 1, np.abs(k)))[..., None]
    flap = s.patch(420, 360, SATCHEL)
    weave(flap, 13, 0.04)
    relief.creased(flap, [[(0.10, 0.44), (0.30, 0.47), (0.52, 0.45)], [(0.60, 0.50), (0.76, 0.48), (0.92, 0.52)]], 6, 0.8, 0.78)
    stitches(flap, [(0.045, 0.30), (0.045, 0.84), (0.16, 0.925), (0.5, 0.945), (0.84, 0.925), (0.955, 0.84), (0.955, 0.30)], THREAD, 0.0075, 46)
    s.part.sheet(g, 0.0045, flap, low, away=c, lining_patch=s.plain(SATCHEL_DARK))
    tongue = np.array([c + up * (h - z) + out * (d + o) for z, o in ((0.018, 0.0095), (0.050, 0.0115), (0.082, 0.0125), (0.104, 0.0110), (0.122, 0.0055))])
    s.band(spline(tongue, 12), np.repeat(out[None], 12, 0), 0.024, 0.0034, s.plain(STRAP), low, whole=True)
    s.buckle(c - up * 0.016 + out * (d + 0.0150), ax, 0.0165, 0.0135, brass, low, 0.0027)
    # The strap is sewn into its two upper corners.
    for m, end in ((-1, pts[0]), (1, pts[-1])):
        corner = c + side * (m * -0.0) + up * (h - 0.012) + side * np.sign((end - c) @ side) * (w - 0.010)
        way = spline(np.array([end + up * 0.006, (end + corner) / 2 + out * 0.004, corner + out * 0.004, corner - up * 0.024 + out * 0.004]), 9)
        s.band(way, np.repeat(unit(out + side * np.sign((end - c) @ side) * 0.7)[None], 9, 0), 0.026, 0.0040, s.plain(STRAP), low, whole=True)


# --- below ----------------------------------------------------------------------------------------------------------------


def lower(s):
    legwear.tucked(s, GREY, 0.425, loose=0.45, gather=9, bulge=0.8, thread=GREY_THREAD, seen=True)
    legwear.each(s, legwear.footwear, BOOT, 0.425, off=0.011, sole=SOLE, heel=0.026, cap=BOOT_DARK, counter=BOOT_DARK, cuff=(BOOT_CUFF, 0.066), flare=0.008, peak=0.004, thread=THREAD, slouch=((-70, 0.215, 60, 0.190, 0.010, 0.7), (110, 0.245, 250, 0.215, 0.010, 0.7)))


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:jasper")
    lower(s)
    m = s.part.mark()
    uniform.shirt(s)
    unseen(s.part.chunks[m])
    s.part.chunks[m + 1 :] = [c for c in s.part.chunks[m + 1 :] if c[0][:, 1].min() > float(neck(0.0)) - 0.010]  # the buttons under it
    uniform.sleeves(s)
    waistcoat(s)
    pin(s)
    kerchief(s)
    satchel(s)
    staff(s)
    collar(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard ---------------------------------------------------------------------------------------------------------


def hair():
    h = Wig("jasper", 50, [33.0, 31.6, 27.4, 22.0, 18.5, 11, 7, 5.4], base=196, ground=178, head=planes.hardy())
    knot = h.skin(180, 19.5, 4.2)[0]
    for m in (-1, 1):
        for a, y, off, w, light, low in ((112, 31.5, 2.8, 3.6, 0, 0), (138, 30.0, 2.8, 3.6, 0, 0), (124, 27.0, 2.9, 3.8, 0, 0), (112, 15.0, 1.6, 4.2, 0, 1), (122, 8.5, 1.4, 3.8, 0, 1), (152, 7.0, 1.4, 3.2, 0, 1), (126, 12.0, 1.7, 3.2, 1, 1), (103, 21.5, 2.1, 3.0, 0, 1), (76, 24.0, 2.4, 2.8, 1, 1), (68, 29.0, 2.6, 3.0, 0, 0)):
            u = h.rng.uniform(-0.5, 0.5)
            h.base = 188 if low else 200
            h.put([(a, y, 0.5), (a + (180 - a) * 0.3, y + (19.5 - y) * 0.36 + u, off + 0.6), (a + (180 - a) * 0.7, 19.5 - (19.5 - y) * 0.22, off + 1.3), (179, 19.5, off + 1.6)], w, 2, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.7, belly=0.45, tip=2.4)
        h.put([(66, 29, 1.0), (72, 24, 1.7), (76, 17, 1.6), (77, 10.5, 1.2)], 2.2, 1, None, 0.4, m, whorl=False, root=0.85, belly=0.5)
    for x, w, off, light, hue in ((0.88, 0.028, 2.2, None, None), (-0.88, 0.028, 2.2, None, None), (0.67, 0.032, 2.9, (0.36, 0.05), FADED), (-0.66, 0.032, 2.9, None, None), (0.42, 0.034, 3.5, None, None), (-0.42, 0.034, 3.5, (0.34, 0.05), FADED), (0.16, 0.034, 4.0, (0.38, 0.05), FADED), (-0.13, 0.034, 3.9, None, None)):
        h.base, h.hue = 196, hue
        h.swept([(x * 0.72, 19 + 24 * abs(x), -0.9), (x * 0.90, 30 + 17 * abs(x), off * 0.55), (x * 1.02, 44 + 8 * abs(x), off * 0.95), (x * 0.96, 80, off), (x * 0.80, 122, off), (x * 0.46, 158, off * 0.9), (x * 0.08, 184, 2.8)], w, light, 2, n=26, root=0.30, belly=0.26, tip=0.3, thick=0.28)
    h.base, h.hue = 198, BLOND
    # Two long strands that always fall out in front, one before each cheek; on his left it hangs beside the cut.
    for m, end, w in ((-1, 6.0, 2.2), (1, 9.5, 2.0)):
        h.put([(4.0 * m, 34.6, 1.6), (8.4 * m, 34.4, 3.6), (13.2 * m, 30.6, 3.4), (16.0 * m, 24.0, 2.9), (17.0 * m, 15.5, 2.7), (16.6 * m, end, 2.9)], w, 2, (0.36, 0.05), 0.7, front=True, whorl=False, root=0.45, belly=0.36, tip=1.2, rows=20)
    h.put([(-3.6, 34.4, 1.4), (-7.0, 33.4, 2.8), (-10.8, 29.4, 2.6), (-13.0, 24.6, 2.1)], 1.1, 1, None, 0.6, front=True, whorl=False, root=0.45, belly=0.36)
    h.hue = None
    tail(h, knot)
    beard(h)
    return h


def tail(h, knot):
    """Short, to between the shoulder blades, a few locks that part at their ends."""
    spine = spline([knot, knot + [0, -0.012, -0.032], knot + [0, -0.060, -0.050], knot + [0, -0.120, -0.050], knot + [0, -0.180, -0.044]], 5)
    w = h.chain("tail", spine, stiff=5.0, gravity=0.3, drag=0.5, radius=0.02)
    fine = spline(spine, 24)
    for b, off, long, wd, lines, light, bend, grey in ((0, 0.0, 0.94, 0.026, 2, None, 0.0, 1), (2.2, 0.011, 0.92, 0.021, 2, (0.30, 0.06), 0.022, 0), (4.1, 0.011, 1.0, 0.021, 2, None, -0.020, 1), (0.0, 0.013, 0.80, 0.020, 1, (0.34, 0.06), 0.010, 0), (3.14, 0.013, 0.72, 0.018, 1, None, -0.012, 0)):
        s = np.linspace(0, long, 24)
        way = np.stack([np.interp(s, np.linspace(0, 1, 24), fine[:, j]) for j in range(3)], 1)
        side = np.array([1.0, 0, 0])
        back = unit(np.cross(unit(np.gradient(way, axis=0)), side))
        swell = off * np.interp(s, [0, 0.12, 0.5, 1], [0.3, 0.9, 1.2, 1.0])
        way = way + (side * math.sin(b) - back * math.cos(b)) * swell[:, None] + side * (bend * s**2)[:, None]
        h.hue = None if grey else FADED
        h.skins = [h.painted(2.8, lines, light, 0.8)]
        h.blade(way, wd, raw=True, up=spline(-back + [0, 0.05, 0], 24), weights=w, root=0.55, belly=0.40, tip=0.02, thick=0.6, cup=0.2, fine=1.5, n=24, straight=(0, 1), sides=9)
    h.hue = None
    cord(h, knot + [0, -0.001, -0.003], unit(np.array([0, -0.30, -1.0])), 0.0165, 3, STRAP)


def beard(h):
    """Short and kept, close at the cheeks, to a blunt point below the chin."""
    b = Beard(h, lambda y: np.ones((len(y), 1)), narrow=0.40, deep=7.0)
    hem_ = [(-97, 13.0, 0.0), (-84, 7.4, 0), (-70, 3.6, 0), (-56, 2.6, 0), (-42, 1.0, 0), (-28, -0.2, 0), (-11, -2.8, 0.1), (0, -2.5, 0), (11, -3.3, 0.1), (27, -0.4, 0), (42, 0.8, 0), (56, 2.4, 0), (70, 3.4, 0), (84, 7.6, 0), (97, 13.0, 0.0)]
    top = [(0, 5.0), (9, 5.0), (18, 5.2), (30, 6.8), (42, 7.6), (56, 8.6), (70, 11.4), (80, 17.0), (98, 23.0)]
    b.row(top, hem_, [(0, 0.05), (0.16, 0.40), (0.45, 0.55), (0.8, 0.55), (1, 0.30)], base=192, light=0.46, seed=5, per=5, rows=13, thick=0.6, ridge=0.45)
    b.locks([  # one below the lip, two beside it, and the moustache
        ([(0.2, 5.2, 0.2), (0.0, 3.8, 0.7), (0.4, 1.6, 0.9), (0.8, -1.0, 1.0)], 1.5, 1, (0.40, 0.06), 1),
        ([(16, 5.2, 0.3), (16, 3.2, 0.8), (13, 0.8, 0.9), (8, -1.4, 0.9)], 1.6, 1, None, 1),
        ([(16, 5.2, 0.3), (16, 3.2, 0.8), (14, 1.0, 0.9), (9, -1.2, 0.9)], 1.6, 1, None, -1),
        ([(-3.5, 10.1, 0.2), (7, 10.3, 0.55), (18, 9.4, 0.5), (29, 7.7, 0.35), (37, 6.2, 0.30)], 1.10, 1, (0.40, 0.06), 1),
        ([(-3.5, 10.1, 0.2), (7, 10.3, 0.55), (18, 9.3, 0.5), (29, 7.5, 0.35), (37, 5.9, 0.30)], 1.10, 1, None, -1),
    ], base=199)
