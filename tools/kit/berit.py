"""Berit, quartermaster of the blacksmiths, who forged half of the stock herself: about thirty, dark skin, brown eyes, black braids drawn up
high under a red ribbon, the rest long down her back, and rings of pale gold in her ears.

Red shirt without sleeves, for the heat, leather braces, and the heavy apron she works in, slit where the leg has to come out. Made on the
usual body like all who have one of their own (`bodies.ts`): no waist or bust of her own in the cloth.
"""

import math

import numpy as np

import hair as drawn_hair
import heroes
import jasper
import legwear
import planes
import pleats
import relief
import uniform
from body import CHIN, arm_radius, hand, on_torso, ring, sleeve, torso, trunk
from drawn import tone, under
from herohair import CROWN, REACH, Wig, cord
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHERS, stitches, weave
from planes import U
from saffi import on_back, ribbon

RED, RED_LIGHT, RED_DARK, RED_SHADE = "#a8322f", "#b43a35", "#7c2426", (0.76, 0.70, 0.78)
HIDE, HIDE_DARK, HIDE_SHADE, STRAP, THREAD = "#64463a", "#46312a", (0.78, 0.72, 0.74), "#47322b", "#a58261"
TROUSERS, TROUSERS_THREAD, BOOT, BOOT_DARK, SOLE = "#4a4850", "#6a6770", "#38343a", "#29262b", "#1e1b1d"
BRASS, HOOP = "#c9a04c", "#dcc489"
LEATHERS.update((HIDE, HIDE_DARK, STRAP, BOOT, BOOT_DARK))

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0870, -0.0090])
JAW = planes.under_chin(planes.steady, 0.0008, ends=(70, 20), high=0.0210, dark=0.38)
build = heroes.fitted(planes.steady, 0.0)
bare = heroes.bare
BELT, HEM = 1.040, 0.470
SLIT = 44  # where the apron opens, on her left, in degrees


def surface(a, h):
    return planes.steady().surface(a, h)


# --- shirt, arms, braces --------------------------------------------------------------------------------------------------


def shirt(s):
    uniform.shirt(s, RED, RED_DARK, RED_SHADE, "#d9b98f")
    jasper.collar(s, RED_LIGHT, RED_DARK, off=-0.004, point=0.066)
    # A pocket on each side, with a flap and a button; the braces run beside them.
    horn = s.plain("#d9b98f")
    for m in (-1, 1):
        p = s.patch(150, 170, RED)
        weave(p, 60 + m, 0.010)
        tone(p, [[(0.0, 0.33), (0.25, 0.36), (0.5, 0.41), (0.75, 0.36), (1.0, 0.33), (1.0, 0.45), (0.5, 0.53), (0.0, 0.45)]], RED_SHADE)
        relief.creased(p, [[(0.03, 0.33), (0.25, 0.36), (0.5, 0.41), (0.75, 0.36), (0.97, 0.33)]], 7, 1.2, 0.60)
        stitches(p, [(0.07, 0.40), (0.07, 0.93), (0.5, 0.95), (0.93, 0.93), (0.93, 0.40)], RED_DARK, 0.012, 26)
        aa, yy = np.meshgrid(m * np.linspace(12, 31, 7), np.linspace(1.300, 1.222, 7))
        t = np.clip((float(uniform.TOP(0.0)) - yy) / (float(uniform.TOP(0.0)) - uniform.LOW), 0, 1)
        q = torso(aa * D, yy, uniform.shirt_off(0.0, t) + 0.0035)
        s.part.sheet(q, 0.0030, p, trunk, away=(0, 1.26, 0), lining_patch=s.plain(RED_DARK))
        at, f = on_torso(m * 21.5 * D, 1.272, 0.0185)
        s.knob(at, f, 0.0052, horn, trunk, 0.5)


def arms(s):
    """Bare, and strong; the shirt ends in a narrow hem over the shoulder."""
    m = s.part.mark()
    skin = s.patch(260, 420, (2, 200)).shade(lambda u, v: 1.02 - 0.08 * v)
    # Where the muscle of the shoulder ends, and the inside of the elbow.
    relief.creased(skin, [[(0.36, 0.17), (0.46, 0.25), (0.53, 0.33)], [(0.66, 0.16), (0.58, 0.25), (0.53, 0.32)]], 6, 0.7, 0.88)
    hand(s.part, skin)
    x = np.concatenate([np.linspace(0.143, 0.30, 10), np.linspace(0.322, 0.626, 13)])
    full = 0.0045 * np.exp(-(((x - 0.215) / 0.040) ** 2)) + 0.0030 * np.exp(-(((x - 0.300) / 0.040) ** 2)) + 0.0040 * np.exp(-(((x - 0.450) / 0.045) ** 2))
    sleeve(s.part, x, full, skin, cols=23)
    s.part.mirror(m)
    for right in (False, True):
        m = s.part.mark()
        c = s.patch(320, 90, RED)
        weave(c, 40 + right, 0.010)
        stitches(c, [(0, 0.80), (0.5, 0.80), (1, 0.80)], RED_DARK, 0.0050, 34)
        relief.creased(c, [[(0, 0.72), (0.5, 0.72), (1, 0.72)]], 5, 0.8, 0.72)
        sleeve(s.part, [0.134, 0.144, 0.152, 0.158, 0.161, 0.160], [0.007, 0.0100, 0.0110, 0.0105, 0.0085, 0.0010], c, cols=29, run=0.35)
        legwear.only(s, m, right)


def braces(s):
    """From the belt over both shoulders, and crossed behind; a buckle on each, high up."""
    hide = s.patch(1000, 70, STRAP)
    weave(hide, 17, 0.03)
    relief.tooled(hide, THREAD, 0.13, 70)
    brass = s.plain(BRASS, "metal")
    for m in (1, -1):
        way = [(31, 1.052), (32, 1.120), (35, 1.200), (39, 1.270), (46, 1.335), (60, 1.378), (88, 1.397), (118, 1.382), (142, 1.335), (160, 1.262), (178, 1.190), (194, 1.120), (203, 1.052)]
        fine = spline(np.array(way, float) * [1 / 60, 8], 80) / [1 / 60, 8]
        pts, outs = [], []
        for a, y in fine:
            t = np.clip((float(uniform.TOP(a if a <= 180 else a - 360)) - y) / (float(uniform.TOP(0.0)) - uniform.LOW), 0, 1)
            crossing = 0.0050 * np.exp(-(((a - 180) / 14) ** 2)) if m > 0 else 0.0
            at, f = on_torso(a * m * D, y, float(uniform.shirt_off(0.0, t)) + 0.0065 + 0.0040 * float(smooth(1.16, 1.12, y)) + crossing)
            pts.append(at)
            outs.append(f[2])
        s.band(pts, outs, 0.0310, 0.0040, hide, trunk, whole=True)
        i = 21
        along = unit(pts[i + 1] - pts[i - 1])
        out = unit(outs[i])
        side = unit(np.cross(along, out))
        s.buckle(pts[i] + out * 0.004, np.stack([side, along, out]), 0.0205, 0.0150, brass, trunk, 0.0030)
        # Below it the end of the strap, with its holes, as far as a rivet.
        k = slice(i - 7, i - 1)
        s.band([p + unit(o) * 0.0042 for p, o in zip(pts[k], outs[k])], outs[k], 0.0230, 0.0030, s.plain(STRAP), trunk, whole=True)
        s.knob(pts[i - 5] + unit(outs[i - 5]) * 0.0075, np.stack([side, along, unit(outs[i - 5])]), 0.0050, brass, trunk, 0.5)


# --- the apron --------------------------------------------------------------------------------------------------------------

FALLS = ((-164, 0.020, 0.05, 1, 5), (-120, 0.016, 0.0, 0.7, -4), (-84, 0.020, 0.10, 1, 5), (-40, 0.016, 0.25, 1, 5), (4, 0.014, 0.30, 1, -5), (92, 0.018, 0.08, 1, -5), (128, 0.022, 0.02, 1, 5))


def apron_at(a, y, out=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = BELT - y
    half = curve([0, 0.08, 0.16, 0.6], [0.142, 0.166, 0.170, 0.170])(d) + 0.020 + 0.105 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.096, 0.112, 0.120, 0.122])(d) + 0.020 + 0.135 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.118, 0.126, 0.126])(d) + 0.020 + 0.150 * d
    lift = out - pleats.dips(a, d / (BELT - HEM), FALLS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def apron(s):
    """One heavy hide round the hips, its ends beside each other on her left: there the leg comes out."""
    lo, hi = SLIT - 354, SLIT + 1
    a, t = np.linspace(lo, hi, 85), np.linspace(0, 1, 20)
    aa, tt = np.meshgrid(a, t)
    # The two corners at the slit are cut round, and fall back a little.
    edge = np.minimum(aa - lo, hi - aa)
    long = 1 - 0.10 * np.clip(1 - edge / 16, 0, 1) ** 2.2
    y = BELT + 0.006 - (BELT + 0.006 - HEM) * tt * long
    open_ = 14 * tt**1.4
    aa = aa + open_ * np.clip(1 - (aa - lo) / 60, 0, 1) - open_ * 0.6 * np.clip(1 - (hi - aa) / 60, 0, 1)
    q = apron_at(aa, y)
    p = s.patch(1500, 640, HIDE)
    weave(p, 5, 0.035)
    u = lambda c: (c - lo) / (hi - lo)
    p.shade(lambda x, v: 1.04 - 0.12 * v)
    inside = [f for f in FALLS]
    ways = [[(u(f[0] + f[4] * v), v) for v in np.linspace(max(f[2], 0.02), min(f[3], 0.98), 8)] for f in inside]
    tone(p, [under(0.10, 0.012, 4)] + [[(x, v) for x, v in w] + [(x + 0.030 * (v - w[0][1]) ** 0.8, v) for x, v in w[::-1]] for w in ways], HIDE_SHADE)
    relief.creased(p, ways, 10, 0.8, 0.66)
    # Short creases where it is pulled in by the belt.
    relief.creased(p, [[(u(c), 0.05), (u(c + k), 0.12), (u(c + 2 * k), 0.22)] for c, k in ((-22, 3), (18, -3), (-60, 3), (-104, -3), (-142, 3), (110, 3), (-190, -3), (-216, 3), (-280, -3))], 8, 0.8, 0.70)
    stitches(p, [(0.012, 0.03), (0.012, 0.86), (0.030, 0.945), (0.07, 0.965), (0.5, 0.965), (0.93, 0.965), (0.970, 0.945), (0.988, 0.86), (0.988, 0.03)], THREAD, 0.0024, 150)
    # What the forge has done to it: burns with a pale rim, a few long scratches.
    for c, v, r in ((-18, 0.60, 0.0075), (-11, 0.66, 0.0045), (12, 0.44, 0.0055), (-46, 0.80, 0.0065), (24, 0.78, 0.0048), (-74, 0.52, 0.0050), (16, 0.86, 0.0035)):
        p.dot(u(c), v, r * 1.35, "#94663f")
        p.dot(u(c), v, r, HIDE_DARK)
    relief.creased(p, [[(u(-34), 0.38), (u(-26), 0.47), (u(-20), 0.50)], [(u(2), 0.70), (u(10), 0.74), (u(20), 0.73)], [(u(-30), 0.86), (u(-22), 0.88), (u(-12), 0.86)]], 4, -0.8, 1.16)
    thick = 0.007 * np.ones_like(tt)
    s.part.sheet(q, thick[..., None], p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(HIDE_DARK))
    pocket(s)


def pocket(s):
    """On her right hip, its flap held down by a stud; rivets where it is pulled."""
    a, y = np.linspace(-66, -34, 11), np.linspace(0.965, 0.850, 9)
    aa, yy = np.meshgrid(a, y)
    round_ = 0.020 * np.abs(np.linspace(-1, 1, 11)) ** 4 * np.linspace(0, 1, 9)[:, None] ** 3
    p = s.patch(280, 260, HIDE)
    weave(p, 9, 0.035)
    tone(p, [under(0.42, 0.02, 1)], HIDE_SHADE)
    stitches(p, [(0.05, 0.05), (0.05, 0.85), (0.16, 0.95), (0.84, 0.95), (0.95, 0.85), (0.95, 0.05)], THREAD, 0.0090, 40)
    s.part.sheet(apron_at(aa, yy + round_, 0.0075), 0.0055, p, s.low, away=(0, 0.9, 0), lining_patch=s.plain(HIDE_DARK))
    v = np.linspace(0, 1, 7)
    aa, vv = np.meshgrid(np.linspace(-68, -32, 11), v)
    drop = 0.034 + 0.022 * (1 - np.abs(np.linspace(-1, 1, 11)) ** 1.6)
    f = s.patch(280, 140, STRAP)
    weave(f, 11, 0.03)
    stitches(f, [(0.04, 0.10), (0.05, 0.58), (0.5, 0.86), (0.95, 0.58), (0.96, 0.10)], THREAD, 0.0100, 30)
    s.part.sheet(apron_at(aa, 0.974 - drop * vv, 0.0125 + 0.003 * np.sin(np.pi * vv)), 0.0045, f, s.low, away=(0, 0.95, 0), lining_patch=s.plain(HIDE_DARK))
    brass = s.plain(BRASS, "metal")
    for b, h, r in ((-50, 0.928, 0.0068), (-64, 0.866, 0.0036), (-36, 0.866, 0.0036)):
        at = apron_at(b, h, 0.0165 if r > 0.005 else 0.0125)
        out = unit(at * [1, 0, 1])
        s.knob(at, np.stack([np.cross([0, 1.0, 0], out), [0, 1.0, 0], out]), r, brass, s.low, 0.6)


def turn_(f, by=0.32):
    """The frame of something on the belt, its lower side tipped out: below the belt the apron stands further from her."""
    side, up, out = f
    up = unit(up - out * by)
    return np.stack([side, up, np.cross(side, up)])


def belt(s):
    hide = s.patch(1200, 90, STRAP)
    weave(hide, 21, 0.03)
    relief.tooled(hide, THREAD, 0.12, 110)
    s.belt(BELT, 0.052, 0.0055, 0.0275, hide, whole=True)
    brass = s.plain(BRASS, "metal")
    at, f = on_torso(-12 * D, BELT - 0.001, 0.0385)
    f = turn_(f)
    s.buckle(at, f, 0.0300, 0.0300, brass, trunk, 0.0042)
    # Its end goes through a loop on her left.
    spots = [on_torso(b * D, BELT, 0.0335 + 0.001 * (b < 26)) for b in np.linspace(-8, 34, 14)]
    s.band([c[0] for c in spots], [c[1][2] for c in spots], 0.044, 0.0042, hide, trunk, uv=(0.4, 0, 0.52, 1), whole=True)
    for b in (3, 9, 15):
        at, f = on_torso(b * D, BELT, 0.0385)
        s.knob(at, f, 0.0030, s.plain("#2a1d18"), trunk, 0.3)
    at, f = on_torso(23 * D, BELT, 0.0385)
    s.band([at + f[1] * k + f[2] * o for k, o in ((-0.030, -0.006), (-0.027, 0.0005), (0.027, 0.0005), (0.030, -0.006))], np.repeat(f[2][None], 4, 0), 0.0170, 0.0035, s.plain(HIDE), trunk, whole=True)


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:berit")
    s.low = s.drops(BELT, 0.085, (0.66, 0.16), (0.80, -0.17), HEM, 82, sides=(40, 108))
    legwear.tucked(s, TROUSERS, 0.375, loose=0.55, gather=9, bulge=1.0, thread=TROUSERS_THREAD)
    legwear.each(s, legwear.footwear, BOOT, 0.375, off=0.010, sole=SOLE, heel=0.026, cap=BOOT_DARK, counter=BOOT_DARK, flare=0.008, peak=0.010, thread="#5d575e", slouch=((-70, 0.215, 60, 0.185, 0.010, 0.7), (110, 0.245, 250, 0.210, 0.010, 0.7)))
    shirt(s)
    arms(s)
    apron(s)
    belt(s)
    braces(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------------------

LINK = 0.0170  # how long one crossing of a braid is
LINKS = 46  # how many the picture shows


def woven(h):
    """The picture of a braid: strands that come from both sides by turns, each with its shade where it goes under the next."""

    def light(u, v):
        x = (u * 2) % 1 * 2 - 1  # across each of its two faces
        k = v * LINKS + 0.42 * np.abs(x) + 0.5 * (x > 0)
        d = np.abs((k % 1) - 0.5) * 2  # 1 where two strands meet
        return (1.06 - 0.10 * np.abs(x)) * (1 - 0.50 * smooth(0.66, 0.92, d)) * (1 - 0.35 * np.exp(-((x / 0.10) ** 2)))

    return h.part.atlas.patch(80, 1000).fill((0, 200)).shade(light)


def braid(h, paint, path, r, weights="head", up=None, taper=0.75, lit=False):
    """One braid along `path`: its two sides swell by turns, as the strands cross. `r`: half its width."""
    close = drawn_hair.CLOSE
    rough = spline(np.asarray(path, float), 60)
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(rough, axis=0), axis=1))]
    n = max(6, int(long[-1] / LINK * (3.6 if close else 2.0)))
    s = np.linspace(0, long[-1], n)
    p = np.stack([np.interp(s, long, rough[:, j]) for j in range(3)], 1)
    out = unit(p - CROWN) if up is None else np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(up)), np.asarray(up)[:, j]) for j in range(3)], 1)
    along = unit(np.gradient(p, axis=0))
    side = unit(np.cross(along, out))
    out = np.cross(side, along)
    k = s / long[-1]
    wide = r * np.interp(k, [0, 0.06, 0.6, 0.97, 1], [0.55, 1.0, 0.5 + 0.5 * taper, taper, 0.15 * taper])
    a = np.linspace(0, TAU, 8 if close else 7)
    beat = TAU * s / LINK
    c, w = np.cos(a), np.sin(a)
    swell = 1 + 0.17 * np.abs(c) ** 0.7 * np.sign(c) * np.sin(beat)[:, None]
    g = p[:, None] + side[:, None] * (c * swell * wide[:, None])[..., None] + out[:, None] * (w * 0.70 * wide[:, None])[..., None]
    h.part.grid(np.swapaxes(g, 0, 0), paint, weights, away=p, vs=s / LINK / LINKS)
    h.part.chunks[-1][5] = 0.8
    if lit:
        h._light(h.part.chunks[-1])
    return p, along


def drawn_up(h, start, knot, off):
    """The way of a braid from a place on the hairline to the knot, the shortest over the skull."""
    d0, d1 = unit((start - CROWN) / REACH), unit((knot - CROWN) / REACH)
    w = math.acos(float(np.clip(d0 @ d1, -1, 1)))
    t = np.linspace(0, 1, 9)[:, None]
    d = unit((np.sin((1 - t) * w) * d0 + np.sin(t * w) * d1) / math.sin(w))
    on = CROWN + d * REACH + unit(d / REACH) * (off * U * np.sin(np.pi * np.clip(t * 1.6, 0, 0.5)))
    on = on + (start - on[0]) * (1 - t) ** 1.5 + (knot - on[-1]) * t**2.5
    # Beside and behind, the skull is no egg: there it lies on her head as it is, or the braid sinks in.
    a, y = np.degrees(np.arctan2(on[:, 0], on[:, 2])), (on[:, 1] - CHIN) / U
    q = h.skin(a, np.minimum(y, 41), off * np.sin(np.pi * np.clip(t[:, 0] * 1.6, 0, 0.5)) + 0.4)[0]
    k = smooth(38, 34, y)[:, None] * (1 - t) ** 0.3
    return on * (1 - k) + q * k


def hair():
    h = Wig("berit", 61, [33, 31.6, 27.6, 22.6, 17.5, 9.5, 6.4, 5.0], base=196, ground=120, head=planes.steady())
    paint = woven(h)
    knot = h.over(0.0, 124, 3.4)
    r = 0.0094
    front = [(x, y) for x, y in ((1.7, 33.0), (5.0, 32.8), (8.4, 32.0), (11.6, 30.0))]
    round_ = [(62, 27.6), (74, 24.6), (90, 20.6), (106, 13.4), (122, 8.4), (139, 6.4), (156, 5.6), (172, 5.2)]
    from locks import angle

    for m in (-1, 1):
        for x, y in front:
            braid(h, paint, drawn_up(h, h.skin(m * angle(x), y, 0.5)[0], knot + [m * x * 0.0011, 0, 0.004], 1.9), r, lit=True)
        for a, y in round_:
            braid(h, paint, drawn_up(h, h.skin(m * a, y, 0.5)[0], knot + np.array([m * 0.014 * math.sin(a * D), -0.006, -0.006]), 1.9), r, lit=True)

    # From the ribbon they rise once and fall down her back, one beside the other.
    low = on_back(180, 1.10, 0.052)
    spine = spline(np.array([knot, knot + [0, 0.034, -0.030], knot + [0, 0.018, -0.070], [0, 1.545, knot[2] - 0.088], on_back(180, 1.36, 0.066), on_back(180, 1.23, 0.058), low]), 6)
    w = h.chain("tail", spine, stiff=5.0, gravity=0.4, drag=0.5, radius=0.03)
    core = spline(np.array([knot, knot + [0, 0.034, -0.030], knot + [0, 0.018, -0.070], [0, 1.545, knot[2] - 0.088], on_back(180, 1.36, 0.066), on_back(180, 1.23, 0.058), low]), 40)
    k = np.linspace(0, 1, 40)
    side = np.array([1.0, 0, 0])
    back = unit(np.cross(unit(np.gradient(core, axis=0)), side))
    back = back * np.sign(np.sum(back * unit(core - [0, 1.3, 0.05]), 1))[:, None]
    rng = np.random.default_rng(8)
    for row, n, deep in ((0, 4, -0.012), (1, 6, 0.004), (2, 4, 0.018)):
        for i in range(n):
            x = (i - (n - 1) / 2) / ((n - 1) / 2)
            fan = np.interp(k, [0, 0.10, 0.30, 0.6, 1], [0.012, 0.024, 0.040, 0.056, 0.062]) * (1 - 0.12 * row)
            wave = 0.005 * np.sin(5.0 * k + rng.uniform(0, TAU)) * smooth(0.2, 0.5, k)
            thick = np.interp(k, [0, 0.12, 0.4, 1], [0.5, 1.2, 1.0, 0.8])
            way = core + side * (x * fan + wave)[:, None] + back * ((deep - 0.016 * x * x) * thick)[:, None]
            end = int(40 * (rng.uniform(0.80, 0.90) if row == 2 else rng.uniform(0.88, 1.0)))
            braid(h, paint, way[:end], 0.0098, w, back[:end] + side * (0.5 * x), taper=0.70)
    # Its core, or one would look through between them where they leave the ribbon.
    h.part.tube(core[:15], np.interp(k[:15], [0, 0.08, 0.35], [0.020, 0.026, 0.016]), h.picture(60, 60, base=110), w, sides=8)
    cord(h, knot + [0, 0.010, -0.009], unit(np.array([0, 0.75, -0.66])), 0.0270, 3, RED_LIGHT)
    ribbon(h, knot + [0, -0.004, -0.010], (RED_LIGHT, RED_DARK), 0.72)

    # Two that are too short for the ribbon hang before her ears.
    for m, end, a in ((-1, -5.0, 0.0), (1, 1.0, 2.0)):
        path = [h.skin(m * v, y, o)[0] for v, y, o in ((56, 30.0, 1.0), (63, 28.0, 3.0), (69, 22.0, 3.6), (70 + a, 14.0, 3.2), (68 + a, 6.0, 3.6), (64 + a, end, 4.6))]
        braid(h, paint, path, 0.0070, "head", taper=0.65)
    hoops(h)
    return h


def hoops(h):
    gold = h.part.atlas.patch(40, 40).fill(HOOP)
    a = np.linspace(0, TAU, 21)[:-1]
    for m in (-1, 1):
        r = 0.0205
        mid = np.array([m * (EAR[0] + 0.0045), EAR[1] - 0.0290 - r, EAR[2] + 0.0080])
        h.part.tube(mid + np.stack([m * 0.62 * r * np.sin(a), r * 1.08 * np.cos(a), r * np.sin(a)], 1), 0.0033, gold, "head", loop=True, up=(m, 0, 0), sides=6)
