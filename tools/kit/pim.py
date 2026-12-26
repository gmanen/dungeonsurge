"""Pim, thief: she is gone before you have looked twice.

Small and light, under a dark plum hood whose one long point falls to the side, with slits cut for two long ears. The
cape ends at the waist in tatters. Olive jerkin, dark breeches that bag at the knee, striped stockings, soft shoes, and a
coil of rope at the belt.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, HEAD_Z, angles, hand, on_torso, ring, sleeve, trouser, trunk
from drawn import pen, tone, under, wedge
from hair import Hair
from heads import head
from mesh import TAU, curve, smooth, spline, unit
from orwen import torn
from outfits import D, Suit, boots, hip_weights, legs, stitches, weave

PLUM, PLUM_DARK, INSIDE = "#564552", "#3d313c", "#322935"
OLIVE, OLIVE_DARK, SLEEVE = "#66643f", "#45432c", "#4a464c"
BREECHES, STOCKING, STRIPE, SHOE = "#45403f", "#8b8781", "#46444a", "#2f2927"
GLOVE, HIDE, HIDE_DARK, ROPE, STEEL = "#37333a", "#664532", "#3f2b22", "#a08a62", "#a3a5ab"
SHADE, INK = (0.68, 0.64, 0.76), (0.42, 0.36, 0.48)
WARM, WARM_INK = (0.74, 0.70, 0.68), (0.46, 0.42, 0.36)
WAIST = 1.030
LEG = 0.930
UP = 0.95 * (LEG - 1)


# --- the build: small and light, a pointed chin, long ears ----------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    return np.array([0.945, 1, 0.95]) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "young")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        # The ears are longer than other people's, and stand further out.
        far = np.maximum(np.abs(p[..., 0]) - 0.084, 0) * (y > 1.50) * (y < 1.62)
        p[..., 0] += np.sign(p[..., 0]) * far * 0.90
        y = y + far * 0.10 + (y - 1.545) * 0.35 * smooth(0, 0.02, far)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    a = np.degrees(np.abs(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    h = p[:, 1] - CHIN
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.37) | ((a > 125) & (h > 0.02))
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- hood and cape ----------------------------------------------------------------------------------------------------

MID = np.array([0.0, CHIN + 0.108, HEAD_Z - 0.012])


def dome(phi, psi):
    """The hood's surface: `phi` round the face (degrees, 0 above, 90 its left), `psi` from before to behind."""
    phi, psi = np.asarray(phi, float) * D, np.asarray(psi, float) * D
    c, s_ = np.cos(phi), np.sin(phi)
    high = np.where(c > 0, 0.163, 0.142)
    out = np.sin(psi)
    return MID + np.stack([0.122 * s_ * out, high * c * out, np.where(np.cos(psi) > 0, 0.150, 0.146) * np.cos(psi)], -1)


def hood(s):
    phi = np.linspace(-180, 180, 73)
    t = np.linspace(0, 1, 20)
    pp, tt = np.meshgrid(phi, t)
    side = np.abs(pp)
    # Its edge: over the brow, back past the cheeks, behind the neck below.
    edge = curve([0, 30, 60, 90, 120, 150, 180], [61, 62, 67, 75, 86, 100, 112])(side)
    psi = edge + (179.5 - edge) * tt
    q = dome(pp, psi)
    # Folds run from the sides of the face backwards to the point.
    dip = 0.0045 * np.cos(pp * D * 7 + 2.2 * tt) * smooth(0.05, 0.35, tt) * smooth(1.0, 0.75, tt)
    q = MID + (q - MID) * (1 + dip / 0.13)[..., None]
    p = s.patch(1100, 520, PLUM)
    weave(p, 51, 0.020)
    tone(p, [wedge(u, 0.06, 0.5 + (u - 0.5) * 0.92, 0.98, 0.038) for u in (0.12, 0.27, 0.40, 0.62, 0.75, 0.89)] + [under(0.13, 0.008, 5)], SHADE)
    relief.creased(p, [[(u, 0.14), (0.5 + (u - 0.5) * 0.97, 0.5), (0.5 + (u - 0.5) * 0.92, 0.95)] for u in (0.12, 0.27, 0.40, 0.62, 0.75, 0.89)], 8, 1.1, 0.66)
    p.rect(0, 0, 1, 0.075, PLUM_DARK)
    # The slits: dark inside, sewn round with rope thread.
    for m in (-1, 1):
        u0, v0 = 0.5 + m * 86 / 360, 0.300
        w = np.linspace(0, TAU, 25)
        # Pointed at both ends, along the ear: further back it is higher.
        ring_ = lambda k, wide: [(float(u0 + m * wide * np.sin(b) * abs(np.sin(b)) ** 0.5 - m * 0.030 * k * np.cos(b)), float(v0 + 0.105 * k * np.cos(b))) for b in w]
        p.poly(ring_(1.35, 0.029), PLUM_DARK)
        p.poly(ring_(1.0, 0.015), "#1d151f")
        stitches(p, ring_(1.17, 0.023), ROPE, 0.0045, 18)
    hold = lambda v: {"head": smooth(1.425, 1.475, v[:, 1]), "neck": 1 - smooth(1.425, 1.475, v[:, 1])}
    lin = s.patch(300, 200, INSIDE)
    s.part.sheet(q, 0.006, p, hold, away=MID, lining_patch=lin, closed=True)
    # The point: out of the crown behind, over and down on the left.
    line = spline([[0.000, CHIN + 0.176, -0.020], [0.002, CHIN + 0.232, -0.078], [0.008, CHIN + 0.262, -0.136], [0.026, CHIN + 0.254, -0.188], [0.052, CHIN + 0.205, -0.218], [0.074, CHIN + 0.125, -0.216], [0.082, CHIN + 0.060, -0.206]], 21)
    k = np.linspace(0, 1, 21)
    r = np.interp(k, [0, 0.20, 0.42, 0.65, 0.87, 0.97, 1], [0.080, 0.074, 0.051, 0.033, 0.019, 0.010, 0.001])
    tip = s.patch(200, 420, PLUM)
    weave(tip, 52, 0.020)
    tone(tip, [[(0.0, 0.0), (0.30, 0.0), (0.24, 0.5), (0.30, 1), (0, 1)], wedge(0.75, 0.15, 0.62, 0.42, 0.10), wedge(0.55, 0.55, 0.70, 0.40, 0.08)], SHADE)
    relief.creased(tip, [[(0.78, 0.18), (0.70, 0.30), (0.58, 0.40)], [(0.52, 0.56), (0.62, 0.48), (0.72, 0.42)]], 8, 1.1, 0.66)
    joints = [line[i] for i in (7, 11, 15, 20)]

    def along(v):
        gap = np.linalg.norm(v[:, None] - line[None], axis=2)
        i = gap.argmin(1)
        return v[:, 0] * 0, np.clip((i - 7) / 13, 0, 1) * 3

    near = s.chains("point", [joints], along, parent="head", stiff=1.8, gravity=0.7, drag=0.42, radius=0.02)
    s.part.tube(line, r, tip, near, sides=12, up=(0, 1, 0))


def roll(s):
    """Where hood and cape meet: a thick loose fold round the neck, lying lower in front."""
    b = np.linspace(0, 360, 61)
    t = np.linspace(0, 1, 13)
    bb, tt = np.meshgrid(b, t)
    front = np.exp(-(((np.minimum(bb, 360 - bb)) / 55) ** 2))
    ang = (150 - 250 * tt) * D
    fat = 0.030 + 0.004 * np.cos(bb * D * 5 + 1)
    r = 0.094 + 0.010 * front + fat * np.cos(ang)
    y = 1.432 - 0.034 * front + 0.95 * fat * np.sin(ang) + 0.004 * np.sin(bb * D * 3)
    x, z = ring(bb * D, r * 1.08, r * 1.0, r * 0.98, 2.0)
    q = np.stack([x, y, z - 0.012], -1)
    q[:, -1] = q[:, 0]
    p = s.patch(900, 150, PLUM)
    weave(p, 53, 0.020)
    tone(p, [[(0, 0.72), (0.5, 0.60), (1, 0.72), (1, 1), (0, 1)], wedge(0.10, 0.1, 0.16, 0.95, 0.03), wedge(0.88, 0.1, 0.83, 0.95, 0.03)], SHADE)
    relief.creased(p, [[(0.02, 0.55), (0.10, 0.38), (0.22, 0.30)], [(0.98, 0.50), (0.90, 0.35), (0.80, 0.30)], [(0.35, 0.45), (0.5, 0.38), (0.63, 0.48)]], 8, 1.1, 0.66)
    s.part.grid(q, p, lambda v: {"chest": 0.75 + 0 * v[:, 0], "neck": 0.25 + 0 * v[:, 0]}, away=np.stack([t * 0, t * 0 + 1.425, t * 0 - 0.012], 1))


def cape(s):
    cols, rows = 121, 20
    a = np.linspace(-180, 180, cols)
    t = np.linspace(0, 1, rows) ** 0.92
    aa, tt = np.meshgrid(a, t)
    far = np.abs(aa)
    long = curve([0, 30, 60, 90, 125, 155, 180], [0.200, 0.205, 0.250, 0.300, 0.380, 0.415, 0.425])(far)
    long = long - torn((aa + 180) / 360, 4, 19, 0.075) * smooth(0.5, 1, tt)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34, 0.45],
        [[0.080, 0.074, 0.082], [0.118, 0.096, 0.104], [0.172, 0.130, 0.124], [0.216, 0.153, 0.140], [0.241, 0.167, 0.153], [0.254, 0.168, 0.166], [0.262, 0.172, 0.184], [0.264, 0.172, 0.202], [0.274, 0.172, 0.226]],
    )(d)
    f = 0.013 * smooth(0.10, 0.9, tt) * (np.cos(aa * D * 9 + 0.8 * tt) + 0.35 * np.cos(aa * D * 15 + 1))
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.418 - d, z - 0.012], -1)
    q[:, -1] = q[:, 0]
    p = s.patch(1200, 460, PLUM)
    weave(p, 13, 0.020)
    valleys = [(((180 * (2 * k + 1) - 0.4 / D) / 9) + 180) % 360 / 360 for k in range(9)]
    tone(p, [*[wedge(u, 0.14, u - 0.003, 1.0, 0.032) for u in valleys], under(0.06, 0.01, 4)], SHADE)
    relief.creased(p, [[(u, 0.24), (u + 0.001, 0.6), (u - 0.004, 0.94)] for u in valleys], 9, 1.1, 0.66)
    p.rect(0, 0.955, 1, 1, PLUM_DARK)
    # Two patches, sewn on.
    for u, v, w, h, c in ((0.615, 0.62, 0.034, 0.12, "#6d5a45"), (0.11, 0.55, 0.030, 0.13, "#4c4a5c")):
        box = [(u - w, v - h), (u + w * 0.9, v - h * 0.8), (u + w, v + h), (u - w * 0.8, v + h * 0.9)]
        relief.mended(p, box, c, ROPE, 0.62)
    share = s.cloth_over(75)
    ks = [int(np.argmin(np.abs(a % 360 - w))) for w in (135, 180, 225)]
    at_y = lambda col, y: np.array([np.interp(-y, -q[:, col, 1], q[:, col, j]) for j in range(3)])
    chains = [[at_y(c, y) for y in np.linspace(1.24, q[-1, c, 1] + 0.01, 4)] for c in ks]
    hold = s.chains("cape", chains, lambda v: spread(v), parent="chest", stiff=2.0, gravity=0.45, drag=0.36, radius=0.03)

    def spread(v):
        b = np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)) % 360
        return np.interp(b, (135, 180, 225), (0, 1, 2)), np.clip((1.25 - v[:, 1]) / 0.24, 0, 1) * 3

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        over = smooth(0.11, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(145, 108, b) * smooth(20, 50, b)
        behind = smooth(105, 138, b)
        left = v[:, 0] > 0
        out = {share: over * left, share.replace("left", "right"): over * ~left}
        for name, w in hold(v).items():
            out[name] = out.get(name, 0) + w * behind * (1 - over)
        out["chest"] = out.get("chest", 0) + (1 - behind) * (1 - over)
        return out

    s.part.sheet(q, 0.006, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(INSIDE), closed=True)


# --- jerkin, belt, rope --------------------------------------------------------------------------------------------------


def jerkin(s):
    p = s.patch(900, 480, OLIVE)
    weave(p, 7, 0.024)
    tone(p, [wedge(0.36, 0.70, 0.31, 0.25, 0.045), wedge(0.64, 0.70, 0.69, 0.28, 0.05), wedge(0.10, 0.7, 0.13, 0.3, 0.04), wedge(0.90, 0.7, 0.87, 0.3, 0.04), under(0.72, 0.008, 6)], WARM)
    relief.creased(p, [[(0.37, 0.70), (0.36, 0.52), (0.32, 0.32)], [(0.63, 0.70), (0.64, 0.55), (0.68, 0.36)]], 9, 1.1, 0.66)
    p.rect(0.488, 0, 0.512, 1, OLIVE_DARK)
    relief.creased(p, [[(0.486, 0), (0.486, 0.5), (0.486, 1)], [(0.514, 0), (0.514, 0.5), (0.514, 1)]], 8, 1.1, 0.66)
    for m in (-1, 1):
        stitches(p, [(0.5 + m * 0.026, 0.02), (0.5 + m * 0.026, 0.98)], "#93905e", 0.0026, 34)
    relief.strapped(p, [(0.955, 0.999)], OLIVE_DARK, 0.8)
    for u in (0.262, 0.738):
        relief.creased(p, [[(u, 0.0), (u + 0.003, 0.5), (u, 0.95)]], 9, 1.1, 0.66)
        stitches(p, [(u + 0.008, 0.05), (u + 0.011, 0.5), (u + 0.008, 0.93)], "#93905e", 0.0024, 26)
    relief.mended(p, [(0.560, 0.70), (0.618, 0.68), (0.625, 0.86), (0.565, 0.88)], "#5d5a48", ROPE, 0.55)
    # To the hips, open before and at both sides below the belt.
    def off(a, t):
        low = smooth(0.70, 1.0, t)
        slit = np.exp(-((a / 9) ** 2)) + np.exp(-(((np.abs(a) - 90) / 9) ** 2))
        return 0.014 + low * (0.030 + 0.006 * np.cos(a * D * 8) - 0.014 * slit)

    lo = lambda a: 0.905 + 0.030 * np.exp(-((a / 8) ** 2)) + 0.026 * np.exp(-(((np.abs(a) - 90) / 8) ** 2))
    s.wrap(lo, 1.340, off, p, rows=26, cols=97, thick=0.006, lining=s.plain(OLIVE_DARK), weights=lambda v: hip_or_trunk(v))
    cord = s.plain(ROPE)
    for y in (1.095, 1.130, 1.165):
        for m in (-1, 1):
            a, b = on_torso(m * 6.5 * D, y - 0.012, 0.022)[0], on_torso(-m * 6.5 * D, y + 0.012, 0.022)[0]
            s.part.tube([a, (a + b) / 2 + [0, 0, 0.003 + 0.002 * m], b], 0.0030, cord, trunk, sides=5)


def hip_or_trunk(v):
    """Below the belt the jerkin goes a little with the thighs."""
    out = trunk(v)
    low = smooth(1.0, 0.90, v[:, 1]) * 0.55
    left = smooth(-0.05, 0.05, v[:, 0])
    out = {k: w * (1 - low) for k, w in out.items()}
    out["leftUpperLeg"], out["rightUpperLeg"] = low * left, low * (1 - left)
    return out


def girdle(s):
    b = s.patch(700, 60, HIDE)
    b.rect(0, 0, 1, 0.12, HIDE_DARK).rect(0, 0.88, 1, 1, HIDE_DARK)
    relief.tooled(b, ROPE, 0.12, 80)
    s.belt(WAIST - 0.004, 0.044, 0.007, 0.022, b)
    steel = s.plain(STEEL, "metal")
    at, f = on_torso(0, WAIST - 0.004, 0.030)
    s.buckle(at, f, 0.022, 0.025, steel, trunk, 0.0038)
    s.pouch(-36, WAIST - 0.044, 0.026, (0.033, 0.038, 0.020), s.plain(HIDE), steel)
    # The coil of rope, held to the belt by a loop of leather.
    near = lambda v: {"hips": np.full(len(v), 0.75), "rightUpperLeg": np.full(len(v), 0.25)}
    hemp = s.patch(500, 60, ROPE)
    for k in range(26):
        u = k / 26
        hemp.line([(u, 1.0), (u + 0.030, 0.0)], 0.0050, "#6c5a3c")
    twist = lambda u, v: 1.6 * np.abs(np.sin(np.pi * (u * 26 + v * 0.78)))
    hemp.emboss(twist)
    at, f = on_torso(-84 * D, WAIST - 0.094, 0.052)
    for i, (r, dx, dy, dz) in enumerate(((0.056, 0.0, 0.0, 0.0), (0.054, 0.006, -0.004, 0.012), (0.051, -0.005, -0.008, 0.007), (0.058, 0.002, -0.006, -0.006))):
        w = np.linspace(0, TAU, 25)[:-1]
        s.part.tube(at + f[0] * (dx + r * 0.82 * np.cos(w))[:, None] + f[1] * (dy + r * np.sin(w))[:, None] + f[2] * (dz + 0.004 * np.sin(2 * w + i))[:, None], 0.0075, hemp, near, sides=6, loop=True)
    top = at + f[1] * 0.052
    s.part.blob(top + f[2] * 0.004, (0.013, 0.024, 0.017), s.plain(HIDE_DARK), near, axes=f, square=(0.4, 0.4), n=6)


# --- arms and legs ----------------------------------------------------------------------------------------------------------


def arms(s):
    m = s.part.mark()
    g = s.patch(300, 300, GLOVE)
    weave(g, 25, 0.02)
    hand(s.part, g)
    skin = s.patch(260, 260, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    sleeve(s.part, np.linspace(0.30, 0.50, 10), 0.001, skin, cap=False)
    # Short dark sleeves, turned up.
    p = s.patch(420, 360, SLEEVE)
    weave(p, 24, 0.018)
    tone(p, [wedge(0.32, 0.95, 0.26, 0.4, 0.12), wedge(0.70, 0.95, 0.75, 0.45, 0.12)], SHADE)
    relief.creased(p, [[(0.31, 0.95), (0.28, 0.72), (0.25, 0.50)], [(0.69, 0.95), (0.72, 0.74), (0.75, 0.55)]], 8, 1.1, 0.66)
    x = np.linspace(0.148, 0.330, 12)
    sleeve(s.part, x, np.interp(x, [0.148, 0.20, 0.25, 0.310, 0.330], [-0.010, -0.004, 0.014, 0.019, 0.012]), p, push=lambda a, xx: 0.003 * np.cos(6 * a) * smooth(0.25, 0.31, xx))
    c = s.patch(300, 80, SLEEVE)
    relief.creased(c, [[(0, 0.5), (0.5, 0.56), (1, 0.5)]], 8, 1.1, 0.66)
    sleeve(s.part, np.array([0.316, 0.310, 0.318, 0.334, 0.346, 0.346, 0.338]), [0.008, 0.017, 0.022, 0.023, 0.018, 0.010, 0.002], c, cap=False)
    # Leather round the forearms, laced on the outside, over the gloves.
    b = s.patch(320, 300, HIDE)
    weave(b, 32, 0.04)
    relief.creased(b, [[(0.14, 0.30), (0.24, 0.36), (0.36, 0.31)], [(0.66, 0.60), (0.78, 0.66), (0.90, 0.61)]], 8, 1.2, 0.7)
    b.rect(0, 0, 1, 0.07, HIDE_DARK).rect(0, 0.93, 1, 1, HIDE_DARK)
    for v in (0.105, 0.895):
        stitches(b, [(0, v), (0.2, v), (0.38, v)], ROPE, 0.007, 9)
        stitches(b, [(0.62, v), (0.8, v), (1, v)], ROPE, 0.007, 9)
    for k in range(5):
        v = 0.14 + 0.15 * k
        b.line([(0.42, v), (0.58, v + 0.12)], 0.020, ROPE).line([(0.58, v), (0.42, v + 0.12)], 0.020, ROPE)
    sleeve(s.part, np.array([0.466, 0.468, 0.50, 0.55, 0.598, 0.600]), [0.001, 0.010, 0.0095, 0.0090, 0.0110, 0.001], b, cap=False)
    sleeve(s.part, np.array([0.585, 0.605, 0.626]), [0.003, 0.003, 0.002], g, cap=False)
    s.part.mirror(m)


def lower(s):
    legwear.tied(s, BREECHES, 0.395)
    m = s.part.mark()
    # The breeches are gathered below the knee.
    c = s.patch(340, 80, BREECHES)
    c.rect(0, 0.25, 1, 1, HIDE_DARK)
    trouser(s.part, [0.392, 0.386, 0.372, 0.352, 0.346], [0.010, 0.014, 0.012, 0.010, 0.001], c)
    k = s.patch(340, 620, STOCKING)
    weave(k, 9, 0.02)
    for i in range(6):
        v = 0.05 + 0.165 * i
        k.rect(0, v, 1, v + 0.082, STRIPE)
    relief.ribbed(k, 26, 0.9)
    tone(k, [[(0.0, 0), (0.16, 0), (0.10, 1), (0, 1)], wedge(0.62, 0.95, 0.70, 0.55, 0.10)], SHADE)
    trouser(s.part, np.linspace(0.375, 0.075, 16), 0.0035, k, push=lambda a, y: 0.0016 * np.sin(y * 150 + a) * smooth(0.16, 0.10, y))
    s.part.mirror(m)
    legwear.each(s, legwear.footwear, SHOE, 0.135, off=0.007, sole="#1f1a19", heel=0.008, cuff=("#4a3a33", 0.026), counter="#2a2320", rows=14)


def outfit():
    from pack import Entry

    s = Suit("outfit:pim")
    lower(s)
    jerkin(s)
    girdle(s)
    arms(s)
    cape(s)
    roll(s)
    hood(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair --------------------------------------------------------------------------------------------------------------------


def hair():
    """Only what looks out of the hood: a ragged fringe, and a lock before each ear."""
    h = Hair("hair:pim", 9, ring=0.190, cap=0.78).cap(0.005, line=hairline).drawn(182, 8, lift=26)
    how = dict(root=0.55, belly=0.42, thick=0.28, cup=0.28, fine=1.5, n=18, sides=8)
    for m in (-1, 1):
        h.blade([(m * 34, 0.222, 0.004), (m * 53, 0.176, 0.010), (m * 62, 0.110, 0.012), (m * 60, 0.050, 0.014), (m * 54, 0.018 + 0.010 * (m > 0), 0.020)], 0.0230, skin=1 if m > 0 else 0, **how)
        h.blade([(m * 44, 0.212, 0.002), (m * 62, 0.166, 0.006), (m * 70, 0.112, 0.009), (m * 72, 0.066, 0.012)], 0.0170, skin=3, **how)
        h.blade([(m * 34, 0.220, 0.008), (m * 48, 0.176, 0.024), (m * 53, 0.120, 0.021), (m * 48, 0.074, 0.022)], 0.0130, skin=2, **how)
    # Parted over the right eye; every lock ends higher or lower than the next.
    for a0, a1, end, off, w, skin in ((-20, -44, 0.098, 0.024, 0.0230, 0), (-12, -27, 0.124, 0.028, 0.0215, 2), (-4, -8, 0.108, 0.030, 0.0225, 1), (4, 12, 0.128, 0.031, 0.0215, 0), (12, 28, 0.112, 0.029, 0.0220, 2), (20, 43, 0.096, 0.025, 0.0230, 1)):
        h.blade([(a0 * 0.8, 0.226, 0.010), (a0 + (a1 - a0) * 0.35, 0.200, 0.026), (a1, 0.156, 0.030), (a1 + (a1 - a0) * 0.18, end, off)], w, skin=skin, **how)
    h.blade([(0, 0.215, 0.022), (-6, 0.186, 0.037), (-17, 0.146, 0.036), (-16, 0.104, 0.030)], 0.0085, skin=1, **{**how, "thick": 0.4, "sides": 6})
    # Narrow ones in the fringe.
    for a0, a1, end, w in ((-15, -35, 0.114, 0.0090), (9, 20, 0.116, 0.0090), (17, 36, 0.106, 0.0085)):
        h.blade([(a0 * 0.8, 0.226, 0.016), (a0 + (a1 - a0) * 0.35, 0.200, 0.033), (a1, 0.156, 0.036), (a1 + (a1 - a0) * 0.22, end, 0.031)], w, skin=3, **{**how, "thick": 0.38, "sides": 6})
    h.points(most=0.030).loose([
        ([(-24, 0.206, 0.036), (-38, 0.168, 0.040), (-50, 0.122, 0.034), (-54, 0.074, 0.032)], 0.8),
        ([(28, 0.206, 0.036), (42, 0.166, 0.038), (54, 0.114, 0.032), (56, 0.062, 0.030)], 0.8),
    ], past="young")
    return h
