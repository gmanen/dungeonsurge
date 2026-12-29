"""Pim, thief: she is gone before you have looked twice.

Small and light, under a dark plum hood whose one long point falls to the side, with slits cut for two long ears. The
cape ends at the waist in tatters. Olive jerkin, dark breeches that bag at the knee, striped stockings, soft shoes, and a
coil of rope at the belt.
"""

import math

import numpy as np

import legwear
import planes
import pleats
import relief
from body import CHIN, HEAD_Z, SHOULDER, arm, arm_radius, arm_z, hand, on_torso, ring, sleeve, trouser, trunk
from drawn import tone, under, wedge
from elin import round_arm, shaded
from herohair import cord
from locks import Locks
from mesh import TAU, curve, smooth, spline, unit
from orwen import torn
from outfits import D, Suit, stitches, weave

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


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])
EAR = np.array([0.0880, CHIN + 0.0865, -0.0090])
JAW = planes.under_chin(planes.sly, 0.0009, runs_out=42, ends=(84, 40), high=0.0170)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.sly, _wide, LEG, UP, hairline, breast=1.36)


# --- hood and cape ----------------------------------------------------------------------------------------------------

# Folds with a shape (relief.creases): angle and share of the way, how deep, how wide.
HOOD = [  # from the face backwards, together towards the point
    ([(62, 0.04), (50, 0.22), (30, 0.44)], 0.0100, 0.0150),
    ([(-56, 0.03), (-43, 0.24), (-24, 0.47)], 0.0125, 0.0145),
    ([(124, 0.05), (114, 0.26), (84, 0.50)], 0.0085, 0.0165),
    ([(-120, 0.06), (-112, 0.28), (-78, 0.48)], 0.0120, 0.0150),
    ([(156, 0.03), (150, 0.26), (134, 0.52)], 0.0110, 0.0150),
    ([(-150, 0.07), (-148, 0.30), (-128, 0.54)], 0.0110, 0.0150),
    ([(16, 0.09), (12, 0.22), (3, 0.40)], 0.0080, 0.0120),
]
COWL = [  # round the neck, in long slanting turns
    ([(8, 0.62), (52, 0.42), (112, 0.36)], 0.0130, 0.0120),
    ([(-14, 0.50), (-60, 0.34), (-104, 0.44)], 0.0130, 0.0120),
    ([(78, 0.70), (130, 0.56), (186, 0.62)], 0.0120, 0.0115),
    ([(-70, 0.72), (-124, 0.60), (-166, 0.46)], 0.0125, 0.0115),
    ([(128, 0.36), (164, 0.28), (208, 0.38)], 0.0110, 0.0110),
]
# (angle, how deep, from, to, lean), as in pleats.py: no two alike.
CAPE = ((-161, 0.021, 0.06, 1, 4), (-124, 0.028, 0.0, 1, -5), (-88, 0.016, 0.08, 0.74, 6), (-60, 0.025, 0.05, 1, 3), (-24, 0.016, 0.0, 0.78, -5), (18, 0.019, 0.08, 1, 5), (50, 0.019, 0.02, 1, -4), (84, 0.016, 0.1, 0.72, 4), (117, 0.026, 0.0, 1, 5), (155, 0.021, 0.12, 1, -3))


def pressed(across, down, lines, high):
    """`relief.creases` on something that goes all the way round."""
    return sum(relief.creases(across + t, down, lines, high) for t in (-360, 0, 360))


def inked(p, lines, dark=0.68):
    """The same folds, drawn where they are deepest."""
    for t in (-360, 0, 360):
        for way, _, _ in lines:
            at = [((c + t + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[1:12] * [60, 1]]
            if any(0 <= u <= 1 for u, _ in at):
                relief.creased(p, [at], 7, 0.2, dark)


MID = np.array([0.0, CHIN + 0.108, HEAD_Z - 0.012])


def dome(phi, psi):
    """The hood's surface: `phi` round the face (degrees, 0 above, 90 its left), `psi` from before to behind."""
    phi, psi = np.asarray(phi, float) * D, np.asarray(psi, float) * D
    c, s_ = np.cos(phi), np.sin(phi)
    high = np.where(c > 0, 0.163, 0.142)
    out = np.sin(psi)
    return MID + np.stack([0.122 * s_ * out, high * c * out, np.where(np.cos(psi) > 0, 0.150, 0.146) * np.cos(psi)], -1)


# The middle line of its point and how wide it is there: share of the way, place, half its width, half its height.
POINT = np.array([
    (0.28, 0.000, 0.112, -0.052, 0.116, 0.146), (0.38, 0.000, 0.122, -0.098, 0.096, 0.122), (0.47, 0.002, 0.143, -0.138, 0.076, 0.094),
    (0.56, 0.008, 0.163, -0.176, 0.059, 0.066), (0.66, 0.024, 0.160, -0.214, 0.046, 0.047), (0.76, 0.044, 0.122, -0.238, 0.035, 0.036),
    (0.86, 0.062, 0.060, -0.240, 0.024, 0.025), (0.95, 0.074, 0.000, -0.230, 0.013, 0.013), (1.00, 0.078, -0.030, -0.222, 0.001, 0.001),
])


def hood_at(phi, v):
    """Round the head like a shell, and from the back of the head on it runs out in one long point: up, over, and down on her left."""
    side = np.abs(phi)
    edge = curve([0, 14, 30, 60, 90, 120, 150, 180], [55, 57.5, 61, 67, 75, 86, 100, 112])(side)  # a little peak over the brow
    shell = dome(phi, edge + (130 - edge) * v / 0.38)
    row = curve(POINT[:, 0], POINT[:, 1:])(np.maximum(v[:, 0], 0.28))
    mid = row[:, :3] + [0, CHIN, 0]
    way = unit(np.gradient(mid + np.arange(len(mid))[:, None] * [0, 0, -1e-5], axis=0))
    turned = smooth(0.42, 0.72, v[:, :1])
    way = unit([0, 0, -1.0] * (1 - turned) + way * turned)
    u1 = unit(np.array([1.0, 0, 0]) - way[:, :1] * way)
    u2 = np.cross(way, u1) * -1
    a = phi * D
    tail = mid[:, None] + u1[:, None] * (np.sin(a) * row[:, 3:4])[..., None] + u2[:, None] * (np.cos(a) * row[:, 4:5])[..., None]
    m = smooth(0.30, 0.44, v)[..., None]
    return shell * (1 - m) + tail * m, mid, row[:, 3]


def hood(s):
    pp, vv = np.meshgrid(np.linspace(-180, 180, 77), np.linspace(0, 1, 46))
    q, mid, r = hood_at(pp, vv)
    centre = np.where(vv[:, :1] < 0.36, MID, mid)
    deep = np.minimum(pressed(pp, vv, HOOD, 0.46), 0.45 * r[:, None])
    q = q - unit(q - centre[:, None]) * deep[..., None]
    q[:, -1] = q[:, 0]
    p = s.patch(1100, 760, PLUM)
    weave(p, 51, 0.020)
    tone(p, [shaded([((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 9) * [60, 1]], 0.036) for way, _, _ in HOOD] + [under(0.060, 0.006, 5)], SHADE)
    inked(p, HOOD)
    # The slits: dark inside, sewn round with rope thread.
    for m in (-1, 1):
        u0, v0 = 0.5 + m * 86 / 360, 0.214
        w = np.linspace(0, TAU, 25)
        # Pointed at both ends, along the ear: further back it is higher.
        ring_ = lambda k, wide: [(float(u0 + m * wide * np.sin(b) * abs(np.sin(b)) ** 0.5 - m * 0.030 * k * np.cos(b)), float(v0 + 0.076 * k * np.cos(b))) for b in w]
        p.poly(ring_(1.35, 0.029), PLUM_DARK)
        p.poly(ring_(1.0, 0.015), "#1d151f")
        stitches(p, ring_(1.17, 0.023), ROPE, 0.0045, 18)
    joints = [mid[k] for k in (25, 32, 39, 45)]
    net, share = q.reshape(-1, 3), vv.ravel()
    back = lambda v: share[np.concatenate([np.linalg.norm(part[:, None] - net[None], axis=2).argmin(1) for part in np.array_split(v, max(1, len(v) // 500))])]
    swing = s.chains("point", [joints], lambda v: (v[:, 0] * 0, np.clip((back(v) - 0.57) / 0.43, 0, 1) * 3), parent="head", stiff=1.8, gravity=0.7, drag=0.42, radius=0.02)

    def hold(v):
        up, far = smooth(1.425, 1.475, v[:, 1]), smooth(0.46, 0.64, back(v))
        out = {"head": up * (1 - far), "neck": (1 - up) * (1 - far)}
        for name, w in swing(v).items():
            out[name] = out.get(name, 0) + w * far
        return out

    thick = np.minimum(0.006, 0.4 * r)[:, None, None] * np.ones_like(q[..., :1])
    s.part.sheet(q, thick, p, hold, away=centre, lining_patch=s.plain(INSIDE), closed=True)
    # Its hem is turned over and sewn: a soft thick edge round the face.
    hem = s.patch(700, 60, PLUM_DARK)
    weave(hem, 54, 0.03)
    stitches(hem, [(0, 0.5), (0.5, 0.5), (1, 0.5)], "#7a6572", 0.05, 90)
    s.part.tube(q[0, :-1] + unit(q[0, :-1] - MID) * 0.001, 0.0062, hem, hold, sides=7, loop=True)


def roll(s):
    """Where hood and cape meet: a thick loose fold round the neck, lying lower in front."""
    b = np.linspace(0, 360, 81)
    t = np.linspace(0, 1, 19)
    bb, tt = np.meshgrid(b, t)
    front = np.exp(-(((np.minimum(bb, 360 - bb)) / 55) ** 2))
    ang = (150 - 250 * tt) * D
    fat = 0.034 + 0.003 * np.cos(bb * D * 2 + 1) - pressed(bb, tt, COWL, 0.15)
    r = 0.094 + 0.010 * front + fat * np.cos(ang)
    y = 1.432 - 0.034 * front + 0.95 * fat * np.sin(ang) + 0.004 * np.sin(bb * D * 3)
    x, z = ring(bb * D, r * 1.08, r * 1.0, r * 0.98, 2.0)
    q = np.stack([x, y, z - 0.012], -1)
    q[:, -1] = q[:, 0]
    p = s.patch(900, 150, PLUM)
    weave(p, 53, 0.020)
    # Its picture starts in front.
    for whole in (0, 360):
        for way, _, _ in COWL:
            at = [((c + whole) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[1:12] * [60, 1]]
            if any(0 <= u <= 1 for u, _ in at):
                tone(p, [shaded(at, 0.030)], SHADE)
                relief.creased(p, [at], 7, 0.2, 0.68)
    s.part.grid(q, p, lambda v: {"chest": 0.75 + 0 * v[:, 0], "neck": 0.25 + 0 * v[:, 0]}, away=np.stack([t * 0, t * 0 + 1.425, t * 0 - 0.012], 1))


def cape(s):
    cols, rows = 121, 28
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
    f = 0.006 * smooth(0.05, 0.5, tt) - pleats.dips(aa, tt, CAPE, 8.0)
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.418 - d, z - 0.012], -1)
    q[:, -1] = q[:, 0]
    p = s.patch(1200, 460, PLUM)
    weave(p, 13, 0.020)
    ways = [([((c + lean * v + 180) / 360, v) for v in np.linspace(max(start, 0.03), min(stop, 1.0), 6)], deep, stop) for c, deep, start, stop, lean in CAPE]
    tone(p, [shaded(w, 0.034 if deep > 0.02 else 0.022, stop >= 1) for w, deep, stop in ways] + [under(0.07, 0.01, 4)], SHADE)
    relief.creased(p, [w for w, _, _ in ways], 8, 0.3, 0.68)
    p.rect(0, 0.955, 1, 1, PLUM_DARK)
    # Two patches, sewn on.
    for u, v, w, h, c in ((0.778, 0.66, 0.026, 0.13, "#6d5a45"), (0.11, 0.55, 0.030, 0.13, "#4c4a5c")):
        box = [(u - w, v - h), (u + w * 0.9, v - h * 0.8), (u + w, v + h), (u - w * 0.8, v + h * 0.9)]
        relief.mended(p, box, c, ROPE, 0.62)
    share = s.cloth_over(92)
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

    s.part.sheet(q, 0.006, p, s.gives_way(near, 85, round_=(78, 112)), away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(INSIDE), closed=True)


# --- jerkin, belt, rope --------------------------------------------------------------------------------------------------


JERKIN = [
    ([(64, 0.30), (46, 0.45), (15, 0.55)], 0.0100, 0.0130),
    ([(-60, 0.27), (-40, 0.46), (-14, 0.60)], 0.0105, 0.0135),
    ([(98, 0.68), (72, 0.59), (44, 0.63)], 0.0095, 0.0120),
    ([(-104, 0.64), (-76, 0.56), (-50, 0.62)], 0.0095, 0.0120),
    ([(142, 0.28), (160, 0.46), (146, 0.66)], 0.0095, 0.0130),
    ([(-134, 0.66), (-160, 0.56), (-190, 0.62)], 0.0095, 0.0125),
    ([(34, 0.77), (37, 0.90), (42, 1.03)], 0.0120, 0.0120),
    ([(-48, 0.76), (-46, 0.88), (-52, 1.03)], 0.0120, 0.0130),
    ([(128, 0.77), (132, 0.90), (127, 1.03)], 0.0120, 0.0125),
    ([(-140, 0.76), (-136, 0.90), (-143, 1.03)], 0.0120, 0.0125),
    ([(176, 0.78), (172, 0.90), (178, 1.03)], 0.0110, 0.0115),
]


def jerkin(s):
    p = s.patch(900, 480, OLIVE)
    weave(p, 7, 0.024)
    tone(p, [shaded([((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 9) * [60, 1]], 0.030) for way, _, _ in JERKIN] + [under(0.72, 0.008, 6)], WARM)
    inked(p, JERKIN, 0.70)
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
        loose = 0.007 * np.exp(-(((t - 0.655) / 0.055) ** 2))  # it falls a little over the belt
        return 0.015 + loose + low * (0.032 - 0.014 * slit) - pressed(a, t, JERKIN, 0.435)

    lo = lambda a: 0.905 + 0.030 * np.exp(-((a / 8) ** 2)) + 0.026 * np.exp(-(((np.abs(a) - 90) / 8) ** 2))
    s.wrap(lo, 1.340, off, p, rows=30, cols=97, thick=0.006, lining=s.plain(OLIVE_DARK), weights=lambda v: hip_or_trunk(v))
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


def frog(s):
    """What her dagger hangs in, at her left: a tongue of leather over the belt, and a loop round the sheath under its mouth."""
    hips = lambda v: {"hips": np.ones(len(v))}
    mouth, f = on_torso(74 * D, 0.978, 0.056)
    s.bones["belt"] = ("hips", tuple(map(float, mouth - [0.0238, 0.1120, 0.0359])))  # scene/figure.ts (hangAtHip) puts the sheath's mouth there
    s.bones["frog"] = ("hips", tuple(map(float, mouth)))  # the loop turns there with the sheath
    d = unit(np.array([0.30, -0.84, -0.42]))
    out = unit(f[2] - (f[2] @ d) * d)
    side = np.cross(d, out)
    hide = s.patch(120, 200, HIDE_DARK)
    stitches(hide, [(0.12, 0.05), (0.12, 0.95)], ROPE, 0.022, 9)
    stitches(hide, [(0.88, 0.05), (0.88, 0.95)], ROPE, 0.022, 9)
    top = [on_torso(76 * D, y, o)[0] for y, o in ((WAIST + 0.010, 0.020), (WAIST + 0.023, 0.026), (WAIST + 0.017, 0.034), (WAIST - 0.022, 0.035))]
    path = np.array([*top, mouth - out * 0.0215 + d * 0.004, mouth - out * 0.0205 + d * 0.030])
    s.band(path, np.vstack([[[0, 1.0, 0]], [unit(f[2] + [0, 1.5, 0])], np.repeat(f[2][None], 2, 0), np.repeat(out[None], 2, 0)]), 0.044, 0.004, hide, hips)
    loop = lambda v: {"frog": np.ones(len(v))}
    a = np.linspace(0, TAU, 21)
    c = mouth + d * 0.020 + side * 0.002
    ring_ = np.cos(a)[:, None] * side * 0.0385 + np.sin(a)[:, None] * out * 0.0215
    s.band(c + ring_, unit(ring_), 0.021, 0.0034, s.plain(HIDE), loop)
    for m in (-1, 1):
        s.part.blob(c + out * 0.0235 + side * 0.013 * m, (0.0038, 0.0038, 0.0026), s.plain(STEEL, "metal"), loop, axes=np.stack([side, d, out]), n=6)


# --- arms and legs ----------------------------------------------------------------------------------------------------------


SLEEVES = [  # degrees round the arm, shares of its length
    ([(-20, 0.30), (14, 0.44), (56, 0.52)], 0.0070, 0.0125),
    ([(160, 0.36), (118, 0.50), (76, 0.58)], 0.0075, 0.0125),
    ([(-150, 0.36), (-106, 0.52), (-64, 0.60)], 0.0075, 0.0125),
    ([(30, 0.99), (22, 0.84), (36, 0.70)], 0.0080, 0.0115),
    ([(-54, 0.99), (-64, 0.86), (-50, 0.74)], 0.0080, 0.0115),
    ([(110, 0.99), (118, 0.86), (108, 0.74)], 0.0080, 0.0115),
    ([(-130, 0.99), (-122, 0.84), (-134, 0.72)], 0.0080, 0.0115),
]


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
    x = np.linspace(0.148, 0.330, 20)
    for way, _, _ in SLEEVES:
        relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 11)[1:10] * [60, 1]]], 7, 0.2, 0.68)
    sleeve(s.part, x, np.interp(x, [0.148, 0.20, 0.25, 0.310, 0.330], [-0.010, -0.004, 0.014, 0.019, 0.012]), p, cols=37, push=lambda a, xx: -round_arm(np.degrees(a), (xx - 0.148) / 0.182, SLEEVES, 0.182) * smooth(0.19, 0.23, xx))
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
    # A slit on the outside, and a lace across it.
    b.rect(0.475, 0.07, 0.525, 0.93, HIDE_DARK)
    sleeve(s.part, np.array([0.466, 0.468, 0.50, 0.55, 0.598, 0.600]), [0.001, 0.010, 0.0095, 0.0090, 0.0110, 0.001], b, cap=False)
    lace = s.plain(ROPE)

    def on(a, x_, off=0.0118):
        rr = arm_radius(x_) + off
        return np.array([x_, SHOULDER[1] + rr * math.cos(a), arm_z(x_) + rr * math.sin(a)])

    for k in range(5):
        x0 = 0.482 + 0.0205 * k
        for e in (-1, 1):
            s.part.tube(np.array([on(-0.36 * e, x0, 0.0085), on(-0.26 * e, x0 + 0.002, 0.0125), on(0, x0 + 0.010, 0.0128 + 0.0014 * e), on(0.26 * e, x0 + 0.018, 0.0125), on(0.36 * e, x0 + 0.020, 0.0085)]), 0.0021, lace, arm, sides=5)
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
    frog(s)
    arms(s)
    cape(s)
    roll(s)
    hood(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair --------------------------------------------------------------------------------------------------------------------


def hair():
    """
    What looks out of the hood: a long fringe, brushed over to her left from a parting above the right eye, three strands of different width
    before each ear, and on her right the rest of it, bound loosely with a cord and drawn forward over the collar.
    """
    h = Locks("hair:pim", planes.sly(), 9, base=196)
    # Under the hood there is nothing to see: only a dark ground, for the gaps.
    aa, k = np.meshgrid(np.linspace(-180, 180, 41), np.linspace(0, 1, 6))
    low = curve([0, 40, 58, 72, 90, 110, 140, 180], [32.0, 31.0, 27.0, 19.0, 17.0, 14.0, 8.0, 6.0])(np.abs(aa))
    h.part.grid(h.skin(aa, low + (41.0 - low) * k, 0.3 + 1.0 * k)[0], h.picture(60, 60, base=150), "head", away=np.array([0, CHIN + 0.128, 0.004]))
    h._light(h.part.chunks[-1])
    loose = dict(whorl=False, root=0.60, belly=0.42, rows=18)
    # Before the ears.
    for m, ends in ((1, (0.0, 4.6, 9.0)), (-1, (3.0, 7.0, 10.5))):
        h.lock([(m * 42, 35.5, 2.0), (m * 53, 30.0, 3.8), (m * 60, 22.0, 3.7), (m * 62, 12.0, 2.8), (m * 56, ends[0], 2.2)], 2.0, h.painted(2.2, 2, None, 0.7), **loose)
        h.lock([(m * 48, 34.5, 2.2), (m * 60, 28.0, 4.2), (m * 67, 20.0, 4.0), (m * 68, 12.5, 3.2), (m * 63, ends[1], 2.8)], 1.5, h.painted(1.6, 1, None, 0.7), **loose)
        h.lock([(m * 38, 35.5, 2.6), (m * 47, 30.0, 4.4), (m * 53, 23.0, 4.2), (m * 54, 15.0, 3.4), (m * 48, ends[2], 2.8)], 0.95, h.painted(1.2, 1, None, 0.6), **loose)
    root = dict(front=True, whorl=False, root=0.55, belly=0.40, tip=0.95)
    for path, wide, lines, light in [
        ([(-6.6, 39.8, 1.2), (-6.6, 38.0, 3.3), (2.0, 35.6, 4.2), (10.2, 30.6, 4.7), (14.2, 24.8, 4.4), (16.2, 17.6, 3.7)], 2.7, 2, None),
        ([(-8.4, 39.8, 1.2), (-8.4, 38.0, 3.3), (-12.2, 34.6, 4.2), (-15.0, 29.6, 4.6), (-16.4, 24.0, 4.2), (-16.4, 18.4, 3.6)], 2.5, 2, None),
        ([(-7.0, 39.8, 1.2), (-7.0, 38.0, 3.3), (-0.6, 35.2, 4.5), (6.2, 30.6, 4.9), (10.4, 25.6, 4.5), (12.8, 20.2, 3.7)], 2.7, 2, (0.46, 0.05)),
        ([(-7.4, 39.8, 1.2), (-7.4, 38.0, 3.3), (-3.4, 34.8, 4.5), (1.6, 30.6, 4.9), (5.4, 26.2, 4.5), (8.2, 21.8, 3.7)], 2.6, 1, (0.47, 0.05)),
        ([(-7.8, 39.8, 1.2), (-7.8, 38.0, 3.3), (-6.0, 34.6, 4.5), (-2.8, 30.8, 4.8), (0.4, 26.8, 4.3), (3.0, 23.6, 3.6)], 2.3, 2, (0.47, 0.05)),
        ([(-8.2, 39.8, 1.2), (-8.2, 38.0, 3.3), (-9.6, 34.4, 4.5), (-10.4, 30.0, 4.8), (-9.6, 25.6, 4.4), (-7.4, 21.4, 3.7)], 2.3, 1, (0.46, 0.05)),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light, 0.8), **root)
    # The rest: out of the hood behind her right cheek, over the fold round the neck, and down on the breast.
    start = h.skin(-96, 17.0, 0.6)[0]
    spine = spline(np.array([start, h.skin(-82, 9.0, 1.6)[0], [-0.094, 1.455, 0.056], [-0.100, 1.416, 0.112], [-0.088, 1.366, 0.150], [-0.090, 1.306, 0.168], [-0.076, 1.236, 0.172]]), 7)
    joints = np.array([spine[i] for i in (2, 3, 4, 6)])
    w = h.chain("lock", joints, stiff=5.5, gravity=0.7, drag=0.60, radius=0.02)
    hold = w if callable(w) else w
    n = 24
    fine = spline(spine, n)
    for b, off, long, wd, kick, lines, light in ((0.0, 0.0, 0.93, 0.0150, 0.0, 1, None), (0.35, 1.0, 1.00, 0.0135, 0.006, 1, (0.42, 0.05)), (2.35, 1.0, 0.90, 0.0135, 0.012, 1, None), (-1.75, 1.0, 0.95, 0.0140, 0.012, 1, (0.38, 0.05))):
        t = np.linspace(0, long, n)
        way = np.stack([np.interp(t, np.linspace(0, 1, n), fine[:, j]) for j in range(3)], 1)
        out = unit(way * [0.3, 0, 1.0])
        # Each goes a little round the others on its way down.
        b = b + 1.1 * t[:, None]
        to = np.array([1.0, 0, 0]) * np.sin(b) + out * np.cos(b)
        swell = 0.0105 * off * np.interp(t, [0, 0.25, 0.55, 0.70, 0.78, 0.86, 1], [0.6, 1.0, 1.15, 0.80, 0.50, 0.95, 0.9]) + kick * smooth(0.80, 1.0, t / long)
        h.skins = [h.painted(2.2, lines, light, 0.8)]
        h.blade(way + to * swell[:, None], wd, raw=True, up=to if off else out, weights=hold, root=0.35, belly=0.50, tip=0.02, thick=0.62, cup=0.2, fine=2.1, n=n, straight=(0, 1), sides=9)
    at = np.array([np.interp(0.775, np.linspace(0, 1, n), fine[:, j]) for j in range(3)])
    cord(h, at + [0, 0, 0.004], unit(fine[17] - fine[20]), 0.0125, colour=ROPE, weights=hold)
    return h
