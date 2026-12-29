"""Bram, quartermaster of the leatherworkers, cheerful and proud of his seams: about thirty, brown skin, dark hair tied low with a thong, a
beard kept short, and a smile for whoever comes in.

A cream shirt with its sleeves up, a bib apron he cut himself, leather round his forearms, two rolls of hide at his belt, green trousers.
Made on the usual body like all who have one of their own (`bodies.ts`).
"""

import math

import numpy as np

import heroes
import jasper
import legwear
import planes
import pleats
import relief
import uniform
from beards import Beard
from body import CHIN, SHOULDER, arm_radius, arm_z, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under
from herohair import Wig, cord
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHERS, METALS, stitches, weave
from planes import U

HIDE, HIDE_DARK, HIDE_SHADE, THREAD = "#7a5540", "#543a2e", (0.80, 0.74, 0.76), "#c09a70"
STRAP, STRAP_DARK, BRACER = "#543a2e", "#3d2a22", "#50362b"
RAW, RAW_DARK = "#cfa566", "#a27a45"
GREEN, GREEN_THREAD, BOOT, BOOT_CUFF, BOOT_DARK, SOLE = "#3f5a43", "#6a836b", "#6e5040", "#835f4b", "#513a2e", "#2b1f19"
IRON = "#777a80"
LEATHERS.update((HIDE, HIDE_DARK, STRAP, STRAP_DARK, BRACER, RAW, RAW_DARK, BOOT, BOOT_CUFF, BOOT_DARK))

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0885, -0.0100])
JAW = planes.under_chin(planes.openly, 0.0010, ends=(46, 14))
build = heroes.fitted(planes.openly, 1.25)
bare = heroes.bare
BELT, HEM = 1.035, 0.640


def surface(a, h):
    return planes.openly().surface(a, h)


# --- the apron ------------------------------------------------------------------------------------------------------------

BIB = 1.285  # its upper edge


def bib_half(y):
    """How far round it reaches at a height, in degrees: narrow over the breast, from there in a bow to under the arms."""
    return 40 + 56 * smooth(1.215, 1.075, y) ** 0.8


def bib_off(a, y):
    return jasper.lies(y) + 0.0070 + 0.0030 * smooth(1.10, 1.05, y)


TUGS = [([(-0.7, 0.62), (-0.4, 0.72), (0.0, 0.76)], 0.004, 0.012), ([(0.8, 0.66), (0.5, 0.80), (0.1, 0.86)], 0.004, 0.012)]


def bib(s):
    p = s.patch(620, 520, HIDE)
    weave(p, 5, 0.035)
    p.shade(lambda u, v: 1.03 - 0.08 * v)
    tone(p, [[(0.10, 0.66), (0.34, 0.74), (0.58, 0.78), (0.30, 0.82)], [(0.92, 0.72), (0.70, 0.84), (0.46, 0.90), (0.72, 0.94)]], HIDE_SHADE)
    relief.creased(p, [[(0.08, 0.66), (0.32, 0.75), (0.58, 0.79)], [(0.94, 0.70), (0.72, 0.84), (0.48, 0.90)], [(0.36, 0.30), (0.44, 0.38), (0.50, 0.40)], [(0.02, 0.86), (0.18, 0.92), (0.34, 0.93)]], 8, 0.8, 0.70)
    stitches(p, [(0.030, 0.97), (0.030, 0.5), (0.030, 0.10), (0.06, 0.055), (0.5, 0.050), (0.94, 0.055), (0.970, 0.10), (0.970, 0.5), (0.970, 0.97)], THREAD, 0.0055, 92)
    x, t = np.linspace(-1, 1, 33), np.linspace(0, 1, 17)
    xx, tt = np.meshgrid(x, t)
    y = BIB - 0.006 * (1 - xx**2) + (BELT - 0.012 - BIB) * tt
    a = xx * bib_half(y)
    s.part.sheet(torso(a * D, y, bib_off(a, y)), 0.0060, p, trunk, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(HIDE_DARK))


def braces(s):
    """Broad straps from the corners of the bib over the shoulders, crossed behind, down to the belt."""
    hide = s.patch(1000, 80, STRAP)
    weave(hide, 17, 0.03)
    relief.tooled(hide, THREAD, 0.12, 70)
    iron = s.plain(IRON, "metal")
    for m in (1, -1):
        way = [(33, 1.248), (35, 1.290), (42, 1.340), (58, 1.380), (88, 1.398), (118, 1.383), (142, 1.335), (160, 1.262), (178, 1.190), (194, 1.120), (204, 1.045)]
        fine = spline(np.array(way, float) * [1 / 60, 8], 70) / [1 / 60, 8]
        pts, outs = [], []
        for a, y in fine:
            crossing = 0.0055 * np.exp(-(((a - 180) / 14) ** 2)) if m > 0 else 0.0
            front = 0.0085 * float(smooth(1.300, 1.285, y)) * (a < 60)
            low = 0.004 * float(smooth(1.13, 1.09, y)) * (a > 60)
            at, f = on_torso(a * m * D, y, float(jasper.lies(y)) + 0.0065 + crossing + front + low)
            pts.append(at)
            outs.append(f[2])
        s.band(pts, outs, 0.0370, 0.0045, hide, trunk, whole=True)
        at, f = on_torso(33.6 * m * D, 1.264, float(jasper.lies(1.264)) + 0.0195)
        s.part.blob(at, (0.0112, 0.0112, 0.0040), iron, trunk, axes=f, n=7)
        s.part.blob(at + f[2] * 0.0020, (0.0070, 0.0070, 0.0036), iron, trunk, axes=f, n=6)


FALLS = ((-62, 0.012, 0.10, 1, 5), (-24, 0.010, 0.35, 1, 4), (30, 0.011, 0.30, 1, -5), (66, 0.012, 0.06, 1, -5), (-96, 0.010, 0.05, 1, 4), (98, 0.010, 0.05, 1, -4))


def apron_at(a, y, out=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = np.maximum(BELT - y, 0)
    half = curve([0, 0.08, 0.16, 0.6], [0.152, 0.172, 0.180, 0.180])(d) + 0.025 + 0.080 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.106, 0.122, 0.134, 0.136])(d) + 0.025 + 0.120 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.122, 0.132, 0.132])(d) + 0.025 + 0.100 * d
    lift = out - pleats.dips(a, d / (BELT - HEM), FALLS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def apron(s):
    wide = 124
    a, t = np.linspace(-wide, wide, 57), np.linspace(0, 1, 14)
    aa, tt = np.meshgrid(a, t)
    edge = wide - np.abs(aa)
    y = BELT + 0.006 - (BELT + 0.006 - HEM) * tt * (1 - 0.12 * np.clip(1 - edge / 18, 0, 1) ** 2.2)
    p = s.patch(1200, 520, HIDE)
    weave(p, 9, 0.035)
    p.shade(lambda x, v: 1.04 - 0.12 * v)
    u = lambda c: (c + wide) / (2 * wide)
    ways = [[(u(f[0] + f[4] * v), v) for v in np.linspace(max(f[2], 0.02), 0.98, 8)] for f in FALLS]
    tone(p, [under(0.13, 0.012, 4)] + [[(x, v) for x, v in w] + [(x + 0.036 * (v - w[0][1]) ** 0.8, v) for x, v in w[::-1]] for w in ways], HIDE_SHADE)
    relief.creased(p, ways, 10, 0.8, 0.68)
    relief.creased(p, [[(u(c), 0.06), (u(c + k), 0.14), (u(c + 2 * k), 0.24)] for c, k in ((-40, 3), (-10, -2), (14, 2), (46, -3), (84, -3), (-84, 3))], 8, 0.8, 0.72)
    stitches(p, [(0.014, 0.03), (0.014, 0.84), (0.035, 0.935), (0.08, 0.955), (0.5, 0.955), (0.92, 0.955), (0.965, 0.935), (0.986, 0.84), (0.986, 0.03)], THREAD, 0.0035, 130)
    for c, v, k in ((-50, 0.70, 5), (8, 0.86, -4), (52, 0.60, 3)):  # where the knife slipped
        relief.creased(p, [[(u(c), v), (u(c + k), v + 0.05), (u(c + 2 * k), v + 0.07)]], 4, -0.9, 1.16)
    s.part.sheet(apron_at(aa, y), 0.0070, p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(HIDE_DARK))
    # The big pocket, its foot cut to a blunt point, with a double seam; the head of an awl looks out.
    k, v = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(0, 1, 9))
    aa = -4 + 37 * k
    yy = 0.915 + (0.752 - 0.915) * v + 0.052 * np.abs(k) ** 1.3 * v - 0.006 * (1 - k**2) * (1 - v)
    q = s.patch(560, 330, HIDE)
    weave(q, 13, 0.035)
    q.shade(lambda x, w: 1.05 - 0.10 * w)
    tone(q, [under(0.10, 0.01, 2)], HIDE_SHADE)
    relief.creased(q, [[(0.10, 0.16), (0.26, 0.24), (0.42, 0.24)], [(0.92, 0.14), (0.78, 0.26), (0.64, 0.29)]], 7, 0.8, 0.74)
    for g in (0.030, 0.062):
        stitches(q, [(g, 0.04), (g, 0.80 - g), (0.10 + g, 0.88 - g), (0.5, 0.985 - 1.2 * g), (0.90 - g, 0.88 - g), (1 - g, 0.80 - g), (1 - g, 0.04)], THREAD, 0.0050, 74)
    stitches(q, [(0.03, 0.055), (0.5, 0.055), (0.97, 0.055)], THREAD, 0.0050, 36)
    s.part.sheet(apron_at(aa, yy, 0.0080 + 0.0035 * smooth(0.25, 0, v)), 0.0060, q, s.low, away=(0, 0.85, 0), lining_patch=s.plain(HIDE_DARK))
    iron = s.plain(IRON, "metal")
    for c in (-39, 31):
        at = apron_at(c, 0.905, 0.0175)
        out = unit(at * [1, 0, 1])
        s.knob(at, np.stack([np.cross([0, 1.0, 0], out), [0, 1.0, 0], out]), 0.0055, iron, s.low, 0.6)
    foot, head = apron_at(-24, 0.890, 0.006), apron_at(-26, 0.958, 0.0085)
    s.part.tube(spline(np.array([foot, (foot + head) / 2, head]), 7), [0.0055, 0.0065, 0.0070, 0.0085, 0.0105, 0.0100, 0.0050], s.plain("#8a4a2c"), s.low, sides=8)


def belt(s):
    hide = s.patch(1200, 90, STRAP)
    weave(hide, 21, 0.03)
    relief.tooled(hide, THREAD, 0.12, 110)
    s.belt(BELT, 0.048, 0.0055, 0.0285, hide, whole=True)
    # It is closed with a loop and a rivet on his left.
    at, f = on_torso(27 * D, BELT, 0.0345)
    s.band([at + f[1] * k + f[2] * o for k, o in ((-0.028, -0.006), (-0.025, 0.0005), (0.025, 0.0005), (0.028, -0.006))], np.repeat(f[2][None], 4, 0), 0.0200, 0.0035, s.plain(STRAP_DARK), trunk, whole=True)
    at, f = on_torso(17 * D, BELT, 0.0345)
    s.knob(at, f, 0.0070, s.plain(IRON, "metal"), trunk, 0.5)


def rolls(s):
    """Two rolls of raw hide in a sling behind his left hip: one across, one on end."""
    near = lambda p: {"hips": np.full(len(p), 0.90), "leftUpperLeg": np.full(len(p), 0.10)}
    hide = s.patch(200, 420, RAW)
    weave(hide, 27, 0.05)
    relief.creased(hide, [[(0.30, 0.0), (0.31, 0.5), (0.30, 1.0)]], 9, 1.2, 0.60)
    end = s.patch(140, 140, RAW_DARK)

    def coil(u, v):
        r, b = v, u * TAU
        return 0.72 + 0.42 * (np.sin((r * 3.4 + b / TAU) * TAU) > -0.35)

    end.shade(coil)
    strap = s.plain(STRAP_DARK)
    for c, way, r, half in ((np.array([0.205, 0.905, -0.085]), unit(np.array([0.34, 0.16, -0.93])), 0.034, 0.092), (np.array([0.212, 0.800, -0.020]), unit(np.array([0.10, 1.0, -0.22])), 0.027, 0.120)):
        line = c + way * np.linspace(-half, half, 9)[:, None]
        s.part.tube(line, r, hide, near, sides=14, caps=False)
        side = unit(np.cross(way, [1.0, 0.2, 0]))
        top = np.cross(side, way)
        b = np.linspace(0, TAU, 17)
        for m in (-1, 1):
            tip = c + way * (m * half)
            disc = np.stack([tip + way * m * (0.002 * (1 - k)) + (np.cos(b)[:, None] * side + np.sin(b)[:, None] * top) * r * k for k in (0.0, 0.35, 0.7, 1.0)])
            s.part.grid(disc, end, near, away=c)
        b = b[:-1]
        for k in (-0.45, 0.45):
            o = np.cos(b)[:, None] * side + np.sin(b)[:, None] * top
            s.band(c + way * half * k + o * (r + 0.0005), o, 0.0130, 0.0035, strap, near, loop=True)
    # The slings go up under the belt.
    for foot, up in ((np.array([0.193, 0.930, -0.045]), 74), (np.array([0.196, 0.905, -0.125]), 122), (np.array([0.216, 0.862, -0.005]), 84)):
        head, f = on_torso(up * D, BELT - 0.004, 0.026)
        line = spline(np.array([head, (head + foot) / 2 + f[2] * 0.012, foot + f[2] * 0.018]), 7)
        s.band(line, np.repeat(f[2][None], 7, 0), 0.0130, 0.0035, strap, near, whole=True)


def bracers(s):
    """Of thick hide, laced at the outside with three studs."""
    iron = s.plain(IRON, "metal")
    m = s.part.mark()
    p = s.patch(320, 260, BRACER)
    weave(p, 38, 0.05)
    p.shade(lambda u, v: 1.07 - 0.16 * v + 0.16 * np.exp(-(((u - 0.44) / 0.05) ** 2)))
    relief.creased(p, [[(0.62, 0.0), (0.625, 0.5), (0.62, 1.0)]], 9, 1.5, 0.52)
    for v in (0.07, 0.93):
        stitches(p, [(0, v), (0.5, v), (1, v)], THREAD, 0.0042, 40)
    stitches(p, [(0.585, 0.05), (0.59, 0.5), (0.585, 0.95)], THREAD, 0.0050, 18)
    # The shirt is gathered into them: what lies close under it from afar comes through, so there is nothing.
    x = np.array([0.494, 0.489, 0.491, 0.503, 0.53, 0.56, 0.588, 0.593, 0.592])
    o = np.array([0.006, 0.0185, 0.0210, 0.0180, 0.0135, 0.0115, 0.0125, 0.0105, 0.001])
    sleeve(s.part, x, o, p, cap=False, cols=27)
    for k in (0.512, 0.541, 0.570):
        b = 0.165 * TAU
        r = float(arm_radius(np.array(k))) + 0.0150
        out = np.array([0, math.cos(b), math.sin(b)])
        c = np.array([k, SHOULDER[1], float(arm_z(np.array(k)))]) + out * r
        s.part.blob(c, (0.0052, 0.0052, 0.0030), iron, "leftLowerArm", axes=np.stack([np.cross(out, [1.0, 0, 0]), [1.0, 0, 0], out]), n=6)
    s.part.mirror(m)


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:bram")
    s.low = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    legwear.tucked(s, GREEN, 0.330, loose=0.52, gather=9, bulge=1.1, thread=GREEN_THREAD, seen=True)
    legwear.each(s, legwear.footwear, BOOT, 0.330, off=0.011, sole=SOLE, heel=0.026, cap=BOOT_DARK, counter=BOOT_DARK, cuff=(BOOT_CUFF, 0.050), flare=0.010, thread=THREAD, slouch=((-70, 0.205, 60, 0.180, 0.010, 0.7), (110, 0.225, 250, 0.195, 0.010, 0.7)))
    m = s.part.mark()
    uniform.shirt(s)
    unseen(s.part.chunks[m])
    s.part.chunks[m + 1 :] = [c for c in s.part.chunks[m + 1 :] if c[0][:, 1].min() > BIB - 0.010]  # the buttons under it
    uniform.sleeves(s, cuffs=False)
    bracers(s)
    bib(s)
    apron(s)
    belt(s)
    rolls(s)
    braces(s)
    jasper.collar(s, off=-0.004, point=0.078)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


def unseen(chunk):
    """Leaves out the shirt where the bib covers it."""
    p, f = chunk[0], chunk[3]
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2])))
    hidden = (p[:, 1] < BIB - 0.030) & (a < bib_half(p[:, 1]) - 12)
    chunk[3] = f[~hidden[f].all(1)]


# --- hair and beard ---------------------------------------------------------------------------------------------------------


def hair():
    h = Wig("bram", 81, [31.8, 31.6, 27.0, 22.0, 18.5, 11, 7, 5.4], base=198, ground=150, head=planes.openly())
    knot = h.skin(180, 15.5, 3.8)[0]
    for m in (-1, 1):
        for a, y, off, w, light, low in ((112, 31.5, 2.4, 3.6, 0, 0), (138, 30.0, 2.4, 3.6, 0, 0), (124, 26.0, 2.6, 3.8, 0, 0), (112, 15.0, 1.6, 4.2, 0, 1), (122, 8.5, 1.4, 3.8, 0, 1), (152, 6.4, 1.4, 3.2, 0, 1), (126, 12.0, 1.7, 3.2, 1, 1), (103, 21.5, 2.0, 3.0, 0, 1), (76, 24.0, 2.1, 2.8, 1, 0), (68, 28.6, 2.3, 3.0, 0, 0)):
            u = h.rng.uniform(-0.5, 0.5)
            h.base = 182 if low else 200
            h.put([(a, y, 0.5), (a + (180 - a) * 0.3, y + (15.5 - y) * 0.34 + u, off + 0.5), (a + (180 - a) * 0.7, 15.5 - (15.5 - y) * 0.22, off + 1.1), (179, 15.5, off + 1.3)], w, 2, (0.45, 0.045) if light else None, 0.6, m, whorl=False, root=0.7, belly=0.45, tip=2.4)
        h.put([(66, 29, 0.8), (72, 24, 1.4), (76, 17, 1.2), (77, 11.0, 0.8)], 2.2, 1, None, 0.4, m, whorl=False, root=0.85, belly=0.5)
    # Combed back from a point over the brow.
    for x, w, off, light, base in ((0.88, 0.028, 2.0, None, 190), (-0.88, 0.028, 2.0, None, 190), (0.67, 0.032, 2.5, (0.20, 0.06), 206), (-0.66, 0.032, 2.5, None, 188), (0.43, 0.034, 2.9, None, 186), (-0.43, 0.034, 2.9, (0.18, 0.06), 206), (0.17, 0.034, 3.2, (0.22, 0.06), 207), (-0.14, 0.034, 3.1, None, 190)):
        h.base = base
        h.swept([(x * 0.72, 18 + 24 * abs(x), -0.9), (x * 0.90, 29 + 17 * abs(x), off * 0.55), (x * 1.02, 48 + 8 * abs(x), off * 0.95), (x * 0.96, 82, off), (x * 0.80, 124, off), (x * 0.46, 164, off * 0.9), (x * 0.08, 189, 2.4)], w, light, 2, n=26, root=0.30, belly=0.26, tip=0.3, thick=0.26)
    h.base = 198
    tail(h, knot)
    beard(h)
    return h


def tail(h, knot):
    """Short and thick, its ends turned out to both sides."""
    spine = spline([knot, knot + [0, -0.010, -0.030], knot + [0, -0.050, -0.048], knot + [0, -0.095, -0.050], knot + [0, -0.135, -0.046]], 5)
    w = h.chain("tail", spine, stiff=5.0, gravity=0.3, drag=0.5, radius=0.02)
    fine = spline(spine, 24)
    side = np.array([1.0, 0, 0])
    s0 = np.linspace(0, 1, 24)
    for b, off, long, wd, lines, light, bend in ((0, 0.0, 0.95, 0.028, 2, None, 0.0), (1.9, 0.013, 0.90, 0.023, 2, (0.30, 0.06), 0.030), (4.4, 0.013, 1.0, 0.023, 2, None, -0.032), (0.0, 0.014, 0.82, 0.021, 1, (0.34, 0.06), 0.012), (3.14, 0.014, 0.76, 0.020, 1, None, -0.010)):
        s = np.linspace(0, long, 24)
        way = np.stack([np.interp(s, s0, fine[:, j]) for j in range(3)], 1)
        back = unit(np.cross(unit(np.gradient(way, axis=0)), side))
        way = way + (side * math.sin(b) - back * math.cos(b)) * (off * np.interp(s, [0, 0.12, 0.5, 1], [0.3, 0.9, 1.3, 1.1]))[:, None] + side * (bend * s**2.4)[:, None]
        h.skins = [h.painted(2.8, lines, light, 0.8)]
        h.blade(way, wd, raw=True, up=spline(-back + [0, 0.05, 0], 24), weights=w, root=0.55, belly=0.42, tip=0.02, thick=0.6, cup=0.2, fine=1.5, n=24, straight=(0, 1), sides=9)
    t = unit(np.array([0, -0.30, -1.0]))
    cord(h, knot + [0, -0.001, -0.003], t, 0.0170, 3, STRAP_DARK)
    # The thong's two ends.
    paint = h.part.atlas.patch(40, 40).fill(STRAP_DARK)
    for m, long in ((1, 0.034), (1, 0.024), (-1, 0.028)):
        a = knot + t * 0.006 + side * m * 0.016
        h.part.tube(spline(np.array([a, a + side * m * long * 0.5 + [0, 0.006, -0.004], a + side * m * long + [0, -0.010 if long > 0.026 else 0.010, -0.010]]), 7), [0.0030, 0.0040, 0.0044, 0.0044, 0.0044, 0.0042, 0.0020], paint, "head", sides=5, flat=0.5)


def beard(h):
    """Close-cut, along the jaw and round the mouth, a little longer on the chin."""
    b = Beard(h, lambda y: np.ones((len(y), 1)), narrow=0.40, deep=7.0)
    hem = [(-97, 13.0, 0.0), (-84, 7.6, 0), (-70, 4.2, 0), (-56, 2.8, 0), (-42, 1.6, 0), (-28, 0.4, 0), (-12, -1.2, 0), (0, -0.9, 0), (12, -1.4, 0), (27, 0.3, 0), (42, 1.5, 0), (56, 2.7, 0), (70, 4.0, 0), (84, 7.7, 0), (97, 13.0, 0.0)]
    top = [(0, 4.0), (9, 4.0), (18, 4.2), (30, 5.8), (42, 7.4), (56, 8.6), (70, 11.6), (80, 17.0), (98, 23.0)]
    b.row(top, hem, [(0, 0.10), (0.12, 0.58), (0.45, 0.80), (0.8, 0.62), (1, 0.28)], base=190, light=0.46, seed=5, per=5, rows=11, thick=0.6, ridge=0.30)
    b.locks([
        ([(0.0, 5.2, 0.15), (0.0, 4.2, 0.8), (0.1, 2.6, 1.25), (0.3, 0.4, 1.2), (0.4, -1.4, 0.8)], 2.1, 1, None, 1),
        ([(-2.5, 10.3, 0.2), (7, 10.6, 0.42), (18, 10.2, 0.40), (28, 8.9, 0.32), (35, 6.8, 0.30), (38, 5.2, 0.2)], 0.80, 1, (0.40, 0.06), 1),
        ([(-2.5, 10.3, 0.2), (7, 10.6, 0.42), (18, 10.2, 0.40), (28, 8.9, 0.32), (35, 6.8, 0.30), (38, 5.2, 0.2)], 0.80, 1, None, -1),
    ], base=196)
