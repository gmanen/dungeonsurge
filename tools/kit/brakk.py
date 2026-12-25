"""Brakk, warrior: the one who goes in first, and is still there when the others arrive.

A warm black jerkin, a crimson scarf wound twice round the neck whose two ragged tails trail behind him, a bear's fur
on the sword shoulder only, held by one strap that runs to the belt; hair that will not lie down.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, SHOULDER, boot_point, hand, leg, leg_x, on_torso, ring, sleeve, trunk
from drawn import blur, tone, under, wedge
from heads import head
from hair import Hair
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHER_DARK, Suit, boots, bracer, legs, stitches, weave

JERKIN, JERKIN_DARK, EDGE, PATCH = "#443a3a", "#2f2729", "#8a6844", "#5a4a42"
CRIMSON, CRIMSON_DARK, LINEN = "#96303a", "#5f2030", "#bcae93"
FUR = ("#6b4e3c", "#58402f", "#463227")  # three tones, the darkest lies lowest
HIDE, STRAP, TROUSERS, BOOT, IRON, HORN = "#6a4733", "#543726", "#47434a", "#5a3f30", "#8d99a3", "#cdbb95"
COOL = (0.70, 0.66, 0.74)
RED_SHADE, RED_INK = (0.70, 0.58, 0.68), (0.48, 0.34, 0.40)
LINEN_SHADE = (0.78, 0.72, 0.74)
BELT = 1.025
LEG, UP = 1.030, 0.95 * 0.030


# --- his build: broad in the shoulders, narrow in the hips, a straight jaw ------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.05, 1.30, y)[..., None]
    return (np.array([1.06, 1, 1.07]) + chest * np.array([1, 0, 0.4])) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "lean")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 + 0.12 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.172, 0.172, 0.168, 0.156, 0.138, 0.118, 0.112, 0.07, 0.035, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.34)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


def only(s, mark):
    """What was modelled on the left since `mark` goes to the right."""
    n = len(s.part.chunks) - mark
    s.part.mirror(mark)
    del s.part.chunks[mark : mark + n]


# --- jerkin, shirt, belt ------------------------------------------------------------------------------------


def shirt(s, high=1.41):
    """Linen, its sleeves rolled up to the elbow."""
    q = s.patch(300, 200, LINEN)
    weave(q, 3, 0.02)
    tone(q, [[(0.40, 0), (0.60, 0), (0.60, 0.22), (0.40, 0.22)]], LINEN_SHADE)
    s.wrap(1.10, high, 0.006, q, rows=10, cols=37, span=(-70, 70))
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.38, 0.626, 11), 0.0, skin, cap=False)
    p = s.patch(420, 460, LINEN)
    weave(p, 24, 0.012)
    tone(p, [wedge(0.34, 0.95, 0.28, 0.45, 0.11), wedge(0.66, 0.95, 0.72, 0.50, 0.13)], LINEN_SHADE)
    relief.creased(p, [[(0.33, 0.95), (0.31, 0.74), (0.27, 0.54)], [(0.68, 0.95), (0.70, 0.78), (0.74, 0.58)], [(0.30, 0.66), (0.48, 0.71), (0.68, 0.65)], [(0.36, 0.80), (0.50, 0.84), (0.64, 0.79)]], 8, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.150, 0.32, 7), np.linspace(0.34, 0.425, 7)])
    off = np.interp(x, [0.150, 0.26, 0.375, 0.425], [0.018, 0.026, 0.034, 0.018])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.004 * np.cos(6 * a + 1) * smooth(0.32, 0.40, xx), drop=0.012 * smooth(0.30, 0.42, x))
    r = s.patch(260, 100, LINEN)
    tone(r, [[(0, 0.62), (1, 0.55), (1, 1), (0, 1)]], LINEN_SHADE)
    relief.creased(r, [[(0.0, 0.42), (0.5, 0.50), (1.0, 0.42)]], 8, 1.1, 0.66)
    sleeve(s.part, [0.404, 0.406, 0.421, 0.438, 0.450, 0.452], [0.008, 0.023, 0.028, 0.026, 0.020, 0.004], r, drop=np.full(6, 0.007), cap=False)
    s.part.mirror(m)


def jerkin(s):
    """No sleeves, cut open at the neck and laced; below the belt four flaps edged in tan, split before, behind and at the sides."""
    p = s.patch(1100, 460, JERKIN)
    weave(p, 7, 0.02)
    tone(p, [wedge(0.36, 0.98, 0.30, 0.42, 0.045), wedge(0.63, 0.98, 0.69, 0.46, 0.05), wedge(0.09, 0.98, 0.13, 0.4, 0.05), wedge(0.90, 0.95, 0.86, 0.45, 0.04)], COOL)
    relief.creased(p, [[(0.365, 0.98), (0.35, 0.75), (0.31, 0.52)], [(0.63, 0.98), (0.645, 0.78), (0.685, 0.56)], [(0.5, 0.40), (0.503, 0.7), (0.5, 1.0)]], 9, 1.1, 0.66)
    for u in (0.255, 0.745):
        relief.creased(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 9, 1.1, 0.66)
        stitches(p, [(u + 0.008, 0.05), (u + 0.012, 0.5), (u + 0.008, 0.97)], EDGE, 0.0028, 16)
    # One patch, sewn over a cut.
    relief.mended(p, [(0.585, 0.60), (0.632, 0.57), (0.640, 0.74), (0.592, 0.76)], PATCH, EDGE, 0.42)
    hi = lambda a: 1.392 - 0.120 * np.exp(-((a / 15) ** 2)) - 0.040 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    p.rect(0, 0, 1, 0.045, EDGE)
    relief.creased(p, [[(0.0, 0.052), (0.5, 0.052), (1, 0.052)]], 7, 1.1, 0.66)
    s.wrap(BELT - 0.02, hi, lambda a, t: 0.022 + 0.010 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.35) / 0.25) ** 2)) + 0.004 * smooth(0.8, 1, t), p, rows=20, cols=69, thick=0.008, lining=s.plain(JERKIN_DARK))
    cord = s.plain(EDGE)
    for y in (1.296, 1.314):
        w = 7.5 + (y - 1.29) * 160
        a, b = (on_torso(m * w * D, y, 0.036)[0] for m in (-1, 1))
        s.part.tube([a, (a + b) / 2 - [0, 0.010, -0.003], b], 0.0034, cord, "chest", sides=5)
    near = s.low = s.hinges(BELT, 0.085, 0.10, -0.10, 54)
    for k, (lo, hi_, long, off) in enumerate(((6, 88, 0.285, 0.022), (-88, -2, 0.300, 0.026), (92, 176, 0.300, 0.020), (184, 268, 0.300, 0.020))):
        a, t = np.linspace(lo, hi_, 15), np.linspace(0, 1, 11)
        aa, tt = np.meshgrid(a, t)
        u = (aa - lo) / (hi_ - lo) * 2 - 1
        d = long * tt * (1 - 0.05 * u * u + 0.03 * u * (-1) ** k)
        half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.164, 0.176, 0.182])(d) + off + 0.17 * d
        front = curve([0, 0.08, 0.16, 0.6], [0.092, 0.106, 0.114, 0.116])(d) + off + 0.17 * d
        rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.116, 0.124, 0.124])(d) + off + 0.17 * d
        lift = 0.016 * smooth(0.1, 1, tt) * np.abs(u) ** 3 - 0.012 * smooth(0.1, 0.9, tt) * np.exp(-(((u - 0.25 + 0.5 * (k % 2)) / 0.16) ** 2))
        x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
        q = np.stack([x, BELT - d, z], -1)
        f = s.patch(420, 380, JERKIN)
        weave(f, 11 + k, 0.02)
        c = 0.62 - 0.25 * (k % 2)
        tone(f, [wedge(c, 0.02, c + 0.04, 1.0, 0.18), under(0.16, 0.012, 2)], COOL)
        relief.creased(f, [[(c, 0.05), (c - 0.01, 0.5), (c - 0.03, 0.95)]], 10, 1.1, 0.66)
        for box in ((0, 0, 0.055, 1), (0.945, 0, 1, 1), (0, 0.925, 1, 1)):
            f.rect(*box, EDGE)
        relief.creased(f, [[(0.062, 0), (0.062, 0.5), (0.062, 0.92)], [(0.938, 0), (0.938, 0.5), (0.938, 0.92)], [(0.06, 0.918), (0.5, 0.918), (0.94, 0.918)]], 7, 1.1, 0.66)
        s.part.sheet(q, 0.008, f, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(JERKIN_DARK))


def belt(s):
    b = s.patch(900, 80, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v)
    relief.tooled(b, EDGE, 0.13, 70)
    for u in (0.545, 0.565, 0.585):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT, 0.056, 0.010, 0.032, b)
    iron = s.plain(IRON, "metal")
    at, f = on_torso(0, BELT, 0.044)
    s.buckle(at, f, 0.029, 0.033, iron, trunk, 0.0050)
    s.part.tube([at - f[0] * 0.029 + f[2] * 0.004, at + f[2] * 0.006, at + f[0] * 0.028 + f[2] * 0.004], 0.0036, iron, trunk, sides=6, up=f[1])
    way = [on_torso(-27 * D, BELT + y, 0.044)[0] for y in (0.034, 0.0, -0.034)]
    s.part.tube(way, 0.0095, s.plain(STRAP), trunk, sides=6, up=on_torso(-27 * D, BELT)[1][2], flat=0.45)
    end = s.patch(90, 420, HIDE)
    for v in (0.30, 0.45, 0.60):
        end.dot(0.5, v, 0.05, "#1d1412")
    end.rect(0, 0.90, 1, 1, IRON)
    relief.creased(end, [[(0.12, 0.02), (0.12, 0.5), (0.12, 0.88)], [(0.88, 0.02), (0.88, 0.5), (0.88, 0.88)]], 7, 1.1, 0.7)
    s.belt_end(end, s.plain(LEATHER_DARK), BELT, long=0.135, off=0.070, sway=18)
    s.pouch(-62, BELT - 0.050, 0.040, (0.040, 0.046, 0.024), s.plain(HIDE), s.plain(HORN), tilt=0.05)


def lower(s):
    # Wide trousers, stuffed into his boots and hanging over their tops.
    top = 0.355
    bag = lambda y: 0.010 + 0.012 * smooth(0.86, 0.66, y) + 0.020 * np.exp(-(((y - top - 0.055) / 0.050) ** 2)) - 0.030 * smooth(top + 0.012, top - 0.020, y)
    legwear.seat(s, TROUSERS)
    legwear.each(s, legwear.trousers, TROUSERS, top - 0.025, bag, legwear.heaped(top), gather=9, thread="#6d6670", patches=[(1, [(0.415, 0.60), (0.60, 0.575), (0.625, 0.70), (0.43, 0.725)], "#5b4a42")])
    legwear.each(s, legwear.footwear, BOOT, top, off=0.010, sole="#2c1f1c", heel=0.028, cap="#4a3328", counter="#4a3328", cuff=(HIDE, 0.050), thread="#a5835c")
    # Straps wound up the shin, from the instep to under the cuff.
    m = s.part.mark()
    strap = s.plain(LEATHER_DARK)
    for way in (1, -1):
        b = np.linspace(0, TAU * 1.5, 46) * way + math.pi
        y = np.linspace(0.150, 0.300, 46)
        q = np.array([boot_point(a, h, 0.0175 + 0.004 * smooth(0.2, 0.3, h)) for a, h in zip(b, y)])
        out = np.stack([q[:, 0] - leg_x(y), y * 0, q[:, 2]], 1)
        s.band(q, out, 0.015, 0.0035, strap, leg)
    s.part.mirror(m)
    m = len(s.part.chunks)
    bracer(s, HIDE, s.plain(IRON, "metal"), 3, lo=0.478, hi=0.604)


# --- the scarf -----------------------------------------------------------------------------------------------------


def roll(s, r0, high, dip, thick, seed, tilt, colours=(CRIMSON, RED_SHADE, RED_INK)):
    """One turn of the scarf round the neck: a fat uneven roll that sinks in front."""
    p = s.patch(700, 170, colours[0])
    weave(p, int(seed), 0.015)
    tone(p, [[(0, 0.62), (0.2, 0.54), (0.45, 0.64), (0.7, 0.52), (1, 0.60), (1, 1), (0, 1)]], colours[1])
    relief.creased(p, [[(0.03, 0.40), (0.25, 0.30), (0.45, 0.44)], [(0.40, 0.62), (0.60, 0.46), (0.85, 0.56)], [(0.62, 0.28), (0.78, 0.36), (0.97, 0.30)]], 10, 1.1, 0.66)
    a, b = np.linspace(-180, 180, 49) * D, np.linspace(0, TAU, 13)
    front = np.exp(-((a / 0.95) ** 2))
    mid = np.stack([(r0 + 0.004 * front) * np.sin(a), high - dip * front + tilt * np.sin(a), (r0 * 0.96 + 0.026 * front) * np.cos(a) - 0.014], 1)
    out, up = unit(mid * [1, 0, 1] + [0, 0, 0.012]), np.array([0, 1.0, 0])
    r = thick * (1 + 0.13 * np.sin(3 * a + seed) + 0.10 * front)
    crease = 1 - 0.10 * np.cos(4 * b[:, None] + 1.5 * a + seed)
    q = mid[None] + out[None] * (np.cos(b)[:, None] * r * crease)[..., None] + up * (np.sin(b)[:, None] * r * 1.25 * crease)[..., None]
    q[:, -1] = q[:, 0]
    hold = lambda v: {"chest": 1 - 0.35 * smooth(1.40, 1.46, v[:, 1]), "neck": 0.35 * smooth(1.40, 1.46, v[:, 1])}
    s.part.grid(q[::-1], p, hold, away=None)
    c = s.part.chunks[-1]
    if np.sum((c[0] - np.tile(mid, (len(b), 1))) * c[1]) < 0:
        c[1], c[3] = -c[1], c[3][:, ::-1]


def scarf(s):
    roll(s, 0.106, 1.396, 0.050, 0.033, 1.0, 0.006)
    roll(s, 0.090, 1.430, 0.030, 0.028, 4.0, -0.008)
    # Knotted behind his left shoulder; two tails.
    knot = np.array([0.052, 1.372, -0.148])
    p = s.plain(CRIMSON)
    s.part.blob(knot, (0.034, 0.030, 0.024), p, "chest", axes=np.array([unit([1, -0.3, 0]), unit([0.3, 1, 0]), [0, 0, 1.0]]), square=(0.75, 0.75), n=8)
    lining = s.plain(CRIMSON_DARK)
    for k, (side, long, half, sway, back) in enumerate(((0.085, 0.86, 0.062, 0.018, 0.100), (-0.150, 0.70, 0.056, -0.014, 0.130))):
        e = s.patch(220, 900, CRIMSON)
        weave(e, 20 + k, 0.015)
        tone(e, [wedge(0.30, 0.0, 0.18, 1.0, 0.42), wedge(0.78, 0.15, 0.86, 1.0, 0.16), under(0.05)], RED_SHADE)
        relief.creased(e, [[(0.36, 0.02), (0.44, 0.4), (0.34, 0.95)], [(0.70, 0.10), (0.66, 0.5), (0.76, 0.90)], [(0.52, 0.45), (0.55, 0.7), (0.50, 0.96)]], 10, 1.1, 0.66)
        # Two dark stripes across, near the end, as it was woven.
        e.rect(0, 0.845, 1, 0.862, CRIMSON_DARK).rect(0, 0.882, 1, 0.899, CRIMSON_DARK)
        t = np.linspace(0, 1, 23)
        # Down to the belt they lie on his back, for the shield is carried over them; from there they fly.
        y = knot[1] - long * t
        z = np.interp(y, [0.45, 0.72, 0.88, 1.00, 1.10, 1.20, 1.30, 1.36, 1.38], [-0.262, -0.250, -0.208, -0.172, -0.166, -0.172, -0.176, -0.170, -0.160])
        line = np.stack([knot[0] + side * t**0.9 + sway * np.sin(t * 6), y, blur(z, 1.5, 0) + 0.014 * k - back * 0.4 * smooth(0.5, 1, t) - 0.010 * np.sin(t * 7 + k) * smooth(0.4, 0.8, t)], 1)
        u = np.linspace(-1, 1, 13)
        w = half * np.interp(t, [0, 0.06, 0.25, 0.8, 1], [0.32, 0.45, 0.80, 1.05, 1.12])
        across = unit(np.array([1.0, 0, -0.35 if k else 0.30]))
        out = unit(np.cross(across, [0, 1.0, 0]))
        q = line[:, None] + across * (u[None] * w[:, None])[..., None] + out * (np.cos(u[None] * 5.0 + t[:, None] * 2.5 + k) * (0.007 * smooth(0, 0.3, t) + 0.007 * smooth(0.4, 0.8, t))[:, None])[..., None]
        # Torn into fringes.
        rag = np.array([0.06, -0.010, 0.05, -0.02, 0.045, 0.0, 0.065, -0.015, 0.04, 0.005, 0.055, -0.02, 0.05])
        q[-3:] += np.array([0, 1.0, 0]) * (rag[None] * np.array([0.12, 0.5, 1.0])[:, None])[..., None]
        free = int(np.argmax(y < 1.03))
        joints = [line[i] for i in np.linspace(free, 22, 4).astype(int)]
        near = s.chains(f"tail{k}", [joints], lambda v, top=joints[0][1], end=line[-1, 1]: (v[:, 0] * 0, np.clip((top - v[:, 1]) / (top - end), 0, 1) * 3), stiff=1.9, gravity=0.45, drag=0.42, radius=0.03, parent="chest")
        s.part.sheet(q, 0.006, e, near, away=(0, 1.0, 0.3), lining_patch=lining)


# --- the bear ----------------------------------------------------------------------------------------------------------


def fur(s):
    """A piece of a bear's back over the sword shoulder: a dome under coarse locks in rows, each row over the next."""
    m = s.part.mark()
    centre = np.array([SHOULDER[0] - 0.006, SHOULDER[1] - 0.004, SHOULDER[2] - 0.004])
    pole = unit([0.30, 0.95, 0.0])
    ahead = np.array([0, 0, 1.0])
    side = np.cross(pole, ahead) * -1  # outwards
    radii = np.array([0.112, 0.082, 0.122])  # out, up, forward
    share = s.cloth_over(50)

    def hold(v):
        k = smooth(0.105, 0.185, v[:, 0]) * smooth(1.42, 1.33, v[:, 1])
        return {"chest": 1 - k, share: k}

    def at(th, ph, grow=0.0):
        d = pole * np.cos(th)[..., None] + (side * np.cos(ph)[..., None] + ahead * np.sin(ph)[..., None]) * np.sin(th)[..., None]
        q = centre + d * (radii + grow)
        out = unit(d / radii)
        return q, out

    # Longest over the arm, shorter towards the neck.
    reach = lambda ph: 74 + 40 * np.clip(np.cos(ph), 0, 1) + 14 * np.abs(np.sin(ph))
    ph, t = np.meshgrid(np.linspace(0, TAU, 41), np.linspace(0, 1, 9))
    q, _ = at(np.maximum(t * reach(ph) * D, 0.01), ph)
    s.part.sheet(q, 0.008, s.plain(FUR[2]), hold, away=centre, lining_patch=s.plain(LEATHER_DARK), closed=True)
    looks = []
    for i, c in enumerate(FUR):
        p = s.patch(90, 260, c)
        tone(p, [[(0, 0.35), (0.30, 0.35), (0.50, 1), (0, 1)]], (0.80, 0.75, 0.80))
        looks.append(p)
    rng = np.random.default_rng(11)
    h = Hair.__new__(Hair)  # its locks are made as hair is
    h.part, h.ring, h.round, h.skins = s.part, -9.0, 0.0, looks
    rows = 6
    for r in range(rows):
        count = int(9 + 5.0 * r)
        for k in range(count):
            phi = (k + 0.5 * (r % 2) + rng.uniform(-0.18, 0.18)) / count * TAU
            whole = float(reach(np.array(phi)))
            th0 = whole * (0.02 + 0.155 * r) + rng.uniform(-3, 3)
            long = rng.uniform(30, 50) * (0.85 + 0.05 * r)
            sweep = rng.uniform(-0.12, 0.22)
            step = np.linspace(0, 1, 5)
            th = (th0 + long * step) * D
            q, out = at(th, phi + sweep * step**1.5, 0.004)
            q = q + out * (0.003 + 0.030 * rng.uniform(0.5, 1.2) * step**2)[:, None]
            wide = rng.uniform(0.011, 0.018) * (0.9 + 0.05 * r)
            first = len(s.part.chunks)
            h.blade(q, wide, raw=True, up=spline(out, 9), weights=hold, root=0.55, belly=0.35, tip=0.02, thick=0.42, cup=0.25, skin=(0 if r > 3 else 1) if (k + r) % 3 else 2 - (r > 2), n=9, sides=5, fine=1.3, straight=(0.0, 1.0))
            c = s.part.chunks[first]
            c[1] = unit(c[1] * 0.22 + np.repeat(np.vstack([out[:1], spline(out, 9), out[-1:]]), 6, 0) * 0.9)
            c[5] = np.asarray(c[5]) * (0.45 if r == rows - 1 else 0.18)  # one mass: hardly a line inside it
    only(s, m)


def strap(s):
    """From under the fur before the right shoulder across the breast to the belt at his left, and up behind again."""
    p = s.plain(STRAP)
    s.strap([(-52, 1.345), (-30, 1.270), (2, 1.170), (34, 1.075), (48, 1.030)], 0.030, 0.006, 0.034, p, n=20)
    s.strap([(-128, 1.345), (-152, 1.270), (-184, 1.170), (-222, 1.075), (-236, 1.030)], 0.030, 0.006, 0.027, p, n=20)
    way = spline(np.array([(-52, 1.345), (-30, 1.270), (2, 1.170), (34, 1.075), (48, 1.030)]) * [1 / 60, 8], 41) / [1 / 60, 8]
    lo, (at, f), hi = on_torso(way[13][0] * D, way[13][1])[0], on_torso(way[11][0] * D, way[11][1], 0.037), on_torso(way[9][0] * D, way[9][1])[0]
    along = unit(lo - hi)
    s.buckle(at, (unit(np.cross(along, f[2])), along, f[2]), 0.021, 0.018, s.plain(IRON, "metal"), trunk, 0.0036)


def outfit():
    from pack import Entry

    s = Suit("outfit:brakk")
    lower(s)
    shirt(s)
    jerkin(s)
    belt(s)
    strap(s)
    scarf(s)
    fur(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair --------------------------------------------------------------------------------------------------------------------


def hair():
    """Short at the sides; on top broad pointed locks from a whorl behind, swept forward and over to his right, the ends up."""
    h = Hair("hair:brakk", 9, ring=0.192, cap=0.78).cap(0.007, line=hairline).drawn(182, 9, lift=30)
    how = dict(root=0.55, belly=0.42, thick=0.34, cup=0.28, fine=1.5, n=16, sides=8)
    # Nape and sides, cropped.
    for i, a in enumerate(np.linspace(112, 248, 9)):
        h.blade([(a, 0.125, 0.005), (a, 0.098, 0.012), (a - 4, 0.066, 0.011), (a - 8, 0.036 + 0.010 * (i % 2), 0.016)], 0.023, skin=3, **how)
    for i, a in enumerate(np.linspace(100, 260, 8)):
        h.blade([(a * 0.9 + 18, 0.205, 0.006), (a, 0.170, 0.017), (a - 4, 0.132, 0.019), (a - 12, 0.092 + 0.014 * (i % 2), 0.030)], 0.034, skin=(0, 2, 3, 1)[i % 4], **how)
    for m in (-1, 1):
        h.blade([(m * 52, 0.192, 0.006), (m * 66, 0.160, 0.014), (m * 72, 0.120, 0.012), (m * 71, 0.080, 0.010)], 0.0160, skin=3, **how)
        h.blade([(m * 56, 0.214, 0.006), (m * 76, 0.190, 0.020), (m * 92, 0.158, 0.022), (m * 110, 0.126, 0.034)], 0.030, skin=1, **how)
    # The crown: from the whorl round to the sides, the ends lifted.
    for a, end, off, w, skin in ((-158, 0.158, 0.044, 0.035, 2), (-126, 0.170, 0.050, 0.035, 0), (-94, 0.168, 0.052, 0.034, 1), (-66, 0.180, 0.050, 0.033, 0), (64, 0.176, 0.040, 0.033, 1), (92, 0.170, 0.046, 0.034, 2), (124, 0.164, 0.046, 0.035, 0), (156, 0.172, 0.048, 0.035, 1), (188, 0.160, 0.046, 0.035, 2)):
        h.blade([(a + 16, 0.2366, 0.002), (a + 5, 0.228, 0.018), (a, 0.202, 0.031), (a - 8, end, off)], w, skin=skin, **{**how, "root": 0.4})
    # The top: rows of locks that run forward and over to his right, the hindmost first.
    for x, z, dx, dz, rise, w, skin in ((0.040, -0.060, -0.050, 0.050, 0.030, 0.034, 2), (-0.020, -0.070, -0.060, 0.030, 0.034, 0.034, 0), (0.052, -0.020, -0.050, 0.060, 0.036, 0.034, 1), (0.000, -0.030, -0.070, 0.050, 0.042, 0.034, 2), (0.046, 0.016, -0.060, 0.062, 0.038, 0.032, 0), (0.006, 0.010, -0.078, 0.046, 0.046, 0.032, 1)):
        a0 = np.array([x, CHIN + 0.222 - 1.6 * (x * x + z * z), z])
        d = np.array([dx, 0, dz])
        h.blade([a0, a0 + d * 0.35 + [0, 0.020, 0], a0 + d * 0.75 + [0, 0.018 + rise * 0.4, 0], a0 + d * 1.25 + [0, rise * 0.9, 0]], w, raw=True, up=[0.1, 1.0, 0], skin=skin, **{**how, "belly": 0.45})
    # The fringe: parted over the left brow, it goes up from the hairline and falls to his right; two points on the brow.
    for a, bend, low, off, w, skin in ((46, 24, 0.118, 0.028, 0.0215, 2), (32, 18, 0.140, 0.030, 0.0195, 0), (18, -13, 0.126, 0.032, 0.0215, 1), (2, -18, 0.110, 0.032, 0.0205, 0), (-16, -18, 0.124, 0.034, 0.0215, 2), (-34, -18, 0.102, 0.033, 0.0215, 1)):
        h.blade([(a * 0.8 + 6, 0.226, 0.012), (a + bend * 0.12, 0.214, 0.032), (a + bend * 0.5, 0.184, 0.034), (a + bend, low, off)], w, skin=skin, **{**how, "n": 20, "belly": 0.42})
    # Between them narrower ones, that break the row of points.
    for a, bend, low, off, w, skin in ((39, 20, 0.142, 0.034, 0.0095, 1), (9, -16, 0.138, 0.038, 0.0100, 3), (-26, -18, 0.120, 0.039, 0.0100, 3)):
        h.blade([(a * 0.8 + 6, 0.224, 0.016), (a + bend * 0.12, 0.212, 0.037), (a + bend * 0.5, 0.182, 0.040), (a + bend, low, off)], w, skin=skin, **{**how, "n": 18, "sides": 6})
    for i, (a, end) in enumerate(((104, 0.104), (132, 0.090), (161, 0.100), (190, 0.088), (218, 0.102), (246, 0.092))):
        k = (-1) ** i
        h.blade([(a, 0.200, 0.022), (a - 3, 0.164, 0.030), (a - 6 - 2 * k, 0.126, 0.033), (a - 14 - 5 * k, end, 0.046)], 0.0130, skin=(1, 0, 2)[i % 3], **{**how, "sides": 6})
    h.points().loose([
        ([(30, 0.206, 0.038), (14, 0.184, 0.041), (0, 0.150, 0.038), (-6, 0.120, 0.034)], 0.8),
        ([(120, 0.176, 0.044), (112, 0.140, 0.050), (102, 0.112, 0.056)], 0.8),
        ([(204, 0.100, 0.026), (200, 0.062, 0.030), (190, 0.026, 0.036)], 0.8),
        ([(150, 0.096, 0.026), (146, 0.058, 0.030), (136, 0.022, 0.038)], 0.8),
    ])
    return h
