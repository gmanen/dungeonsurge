"""Rurik, greatsword: he has never owned a shield, and is proud of it.

A long waistcoat of brown leather over a shirt open at the neck, a grey wolf's fur all round his shoulders, closed in front
with two horn buttons and a cord; leather wound round the wrists, fur at the top of the boots. A broad strap runs under the
fur from the right shoulder to the left hip and holds the sword on his back. Black hair combed back, a short beard, a grin.
"""

import math

import numpy as np

import brakk
import legwear
import planes
import relief
from beards import Beard
from body import CHIN, boot_point, head_point, leg, leg_x, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under
from hair import Hair
from herohair import Wig
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHER_DARK, Suit, boots, legs, stitches, weave

COAT, COAT_DARK, THREAD = "#745542", "#4b372c", "#a5845c"
FUR = ("#8b8580", "#7a7470", "#645f5e", "#a59e96")  # four greys, the darkest lies lowest, the palest only at some tips
CUFF = ("#6d5f55", "#5a4d45")
HIDE, HIDE_DARK, TROUSERS, BOOT = "#4d352a", "#35251f", "#4a484f", "#4f3e35"
IRON, HORN = "#8d99a3", "#cdbb95"
WARM, INK = (0.74, 0.66, 0.68), (0.46, 0.36, 0.36)
BELT = 1.028
LEG, UP = 1.040, 0.95 * 0.040
NECK = True  # drawn, because the shirt is open


# --- his build: long arms and legs, wide shoulders ------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.06 * smooth(1.05, 1.30, y)[..., None]
    return (np.array([1.05, 1, 1.05]) + chest * np.array([1, 0, 0.4])) * (1 - k) + k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.178, 0.184, 0.180, 0.160, 0.140, 0.118, 0.110, 0.068, 0.036, 0.027])
EAR = np.array([0.0800, CHIN + 0.0885, -0.0100])
JAW = planes.under_chin(planes.bold, 0.0010)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.bold, _wide, LEG, UP, hairline, breast=1.27)


def build(p, worn=False):
    """The neck of a man who swings five feet of steel."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.16 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.08 * k)
    return q


# --- shirt and waistcoat --------------------------------------------------------------------------------------------------


def stitched(p, points, n):
    """Waxed thread that lies on the leather, and the row it is pulled into."""
    relief.engraved(p, [[tuple(q) for q in spline(np.array(points, float), 40)]], 9 / p.w, 0.7, 0.92)
    way = spline(np.array(points, float) * [p.w, p.h], n * 12) / [p.w, p.h]
    for k in range(n):
        relief.engraved(p, [[tuple(q) for q in way[k * 12 + 2 : k * 12 + 10]]], 4.5 / p.w, -2.0)
    stitches(p, points, THREAD, 4.5 / p.w, n)


def coat(s):
    p = s.patch(1100, 460, COAT)
    weave(p, 7, 0.009)
    relief.creased(p, [[(0.31, 0.52), (0.35, 0.75), (0.365, 0.98)], [(0.685, 0.56), (0.645, 0.78), (0.63, 0.98)], [(0.40, 0.90), (0.44, 0.93), (0.48, 0.90)], [(0.56, 0.84), (0.60, 0.88), (0.65, 0.86)], [(0.15, 0.90), (0.20, 0.93), (0.25, 0.90)], [(0.78, 0.88), (0.83, 0.92), (0.88, 0.89)], [(0.27, 0.22), (0.30, 0.32), (0.36, 0.38)], [(0.73, 0.22), (0.70, 0.32), (0.64, 0.38)]], 9)
    for u0, u1 in ((0.165, 0.255), (0.745, 0.835)):
        p.rect(u0, 0, u1, 1, COAT_DARK)
        relief.engraved(p, [[(u0 if u0 < 0.5 else u1, 0.0), (u0 if u0 < 0.5 else u1, 1.0)]], 6 / p.w, 1.5, 0.6)
    # The seams at the sides and the front edge: turned in and sewn down.
    for u in (0.255, 0.745):
        relief.engraved(p, [[(u, 0.0), (u + 0.004, 0.5), (u, 1.0)]], 6 / p.w, 1.5, 0.6)
        stitched(p, [(u + 0.011, 0.02), (u + 0.015, 0.5), (u + 0.011, 0.99)], 24)
    relief.engraved(p, [[(0.503, 0.34), (0.505, 0.7), (0.503, 1.0)]], 9 / p.w, 1.8, 0.5)
    stitched(p, [(0.516, 0.36), (0.518, 0.7), (0.516, 0.99)], 18)
    p.rect(0, 0, 1, 0.045, COAT_DARK)
    # Open in a long point to under the breast.
    hi = lambda a: 1.396 - 0.150 * np.exp(-((np.abs(a) / 15) ** 1.6)) - 0.034 * np.exp(-(((np.abs(a) - 90) / 30) ** 2))
    s.wrap(BELT - 0.02, hi, lambda a, t: 0.020 + 0.010 * np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.35) / 0.25) ** 2)) + 0.004 * smooth(0.8, 1, t), p, rows=20, cols=69, thick=0.008, lining=s.plain(COAT_DARK))
    horn = s.plain(HORN)
    for y in (1.135, 1.082):
        at, f = on_torso(-1.5 * D, y, 0.036)
        s.knob(at, f, 0.0115, horn, trunk)
        # A loop of cord from the other edge holds it.
        side, up, out = f
        way = [at + side * x + up * z + out * o for x, z, o in ((0.034, 0.004, -0.002), (0.012, 0.0085, 0.002), (-0.010, 0.0075, 0.003), (-0.0135, 0.0, 0.003), (-0.010, -0.0075, 0.003), (0.012, -0.0085, 0.002), (0.034, -0.004, -0.002))]
        s.part.tube(spline(np.array(way), 17), 0.0027, s.plain(HIDE_DARK), trunk, sides=5, up=out)


def flap(s, lo, hi, seed, folds, front):
    """Half of its skirt; the corner in front (`front`: 1 at `hi`, -1 at `lo`) hangs down in a point."""
    a, t = np.linspace(lo, hi, 61), np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = tt * (0.330 + 0.085 * smooth(0.35, 1.0, k * front))
    half = curve([0, 0.08, 0.16, 0.7], [0.142, 0.166, 0.174, 0.178])(d) + 0.024 + 0.130 * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.094, 0.110, 0.116, 0.118])(d) + 0.024 + 0.140 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.096, 0.118, 0.126, 0.126])(d) + 0.024 + 0.170 * d
    lift = 0
    for f in folds:
        lift = lift - 0.013 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.12) ** 2))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    p = s.patch(700, 420, COAT)
    weave(p, seed, 0.009)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [under(0.13, 0.012, 4)], WARM)
    relief.creased(p, [[(f, 0.06), (f + 0.005, 0.5), (f + 0.018, 0.96)] for f in f01] + [[(f + 0.06, 0.20), (f + 0.10, 0.24), (f + 0.15, 0.22)] for f in f01[:2]], 9)
    stitched(p, [(0.040, 0), (0.040, 0.45), (0.040, 0.90)], 22)
    stitched(p, [(0.960, 0), (0.960, 0.45), (0.960, 0.90)], 22)
    stitched(p, [(0.045, 0.925), (0.5, 0.925), (0.955, 0.925)], 40)
    if front < 0:  # where a claw went through, a piece of older leather
        relief.mended(p, [(0.22, 0.40), (0.35, 0.36), (0.38, 0.62), (0.25, 0.68)], HIDE, THREAD)
    g = np.stack([x, BELT + 0.004 - d, z], -1)
    s.part.sheet(g, 0.008, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(COAT_DARK))
    # Its cut edge is bound all round.
    edge = np.vstack([g[:, 0], g[-1, 1:-1], g[::-1, -1]])
    s.part.tube(edge - unit(edge * [1, 0, 1]) * 0.003, 0.0070, s.plain(COAT_DARK), s.low, sides=6)


def collar(s):
    """The shirt's collar: two points laid open on the breast."""
    p = s.patch(300, 120, brakk.LINEN)
    tone(p, [[(0, 0.66), (1, 0.58), (1, 1), (0, 1)]], brakk.LINEN_SHADE)
    a, t = np.linspace(22, 338, 41), np.linspace(0, 1, 7)
    aa, tt = np.meshgrid(a, t)
    far = np.minimum(aa, 360 - aa)
    near = np.exp(-(((far - 22) / 20) ** 2))
    out = np.sin(tt * math.pi * 0.8) * 0.014 + tt * (0.012 + 0.018 * near)
    x, z = ring(aa * D, 0.070 + out, 0.069 + out, 0.077 + out, 2)
    y = 1.432 - 0.040 * near + 0.010 * np.sin(tt * math.pi) - tt * (0.040 + 0.036 * near)
    s.part.sheet(np.stack([x, y, z - 0.012], -1), 0.005, p, "chest", away=np.stack([t * 0, y.mean(1), t * 0 - 0.012], 1), lining_patch=s.plain(brakk.LINEN))


def belt(s):
    b = s.patch(900, 100, HIDE)
    relief.tooled(b, THREAD, stitches=64)
    for u in (0.545, 0.565, 0.585):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT + 0.002, 0.070, 0.010, 0.032, b)
    iron = s.plain(IRON, "metal")
    at, f = on_torso(0, BELT + 0.002, 0.044)
    s.buckle(at, f, 0.033, 0.040, iron, trunk, 0.0055)
    end = s.patch(110, 330, HIDE)
    relief.tooled(end, None, 0.14)
    relief.creased(end, [[(0.1, 0.22), (0.5, 0.26), (0.9, 0.21)], [(0.1, 0.55), (0.5, 0.58), (0.9, 0.54)]], 8)
    end.rect(0, 0.95, 1, 1, HIDE_DARK)
    s.belt_end(end, s.plain(HIDE_DARK), BELT + 0.002, a=(14, 23), up=0.034, long=0.150, off=0.062)
    way = [on_torso(-27 * D, BELT + 0.002 + y, 0.044)[0] for y in (0.041, 0.0, -0.041)]
    s.part.tube(way, 0.0095, s.plain(HIDE_DARK), trunk, sides=6, up=on_torso(-27 * D, BELT)[1][2], flat=0.45)


# --- what holds the sword -------------------------------------------------------------------------------------------------


def strap(s):
    """From the right shoulder over the breast to the left hip and up again behind; on the back a sleeve for the blade."""
    p = s.patch(700, 60, HIDE)
    relief.tooled(p, THREAD, stitches=54)
    s.strap([(-48, 1.372), (-30, 1.290), (0, 1.185), (32, 1.090), (46, 1.045)], 0.042, 0.007, 0.036, p, n=22)
    s.strap([(-132, 1.372), (-152, 1.290), (-184, 1.185), (-222, 1.090), (-236, 1.045)], 0.042, 0.007, 0.029, p, n=22)
    # At the hip it runs over the belt, so that both halves are one.
    s.strap([(38, 1.070), (52, 1.050), (84, 1.036), (112, 1.046), (126, 1.066)], 0.042, 0.007, 0.050, p, n=16)
    # The sleeve: where the blade hangs when the sword is on his back (scene/figure.ts), and the leather that joins them.
    along, across, out = np.array([0.565, -0.825, 0]), np.array([0.825, 0.565, 0]), np.array([0, 0, -1.0])
    c = np.array([0.112, 1.040, -0.258])
    b = np.linspace(0, TAU, 25)
    e = lambda v: np.sign(v) * np.abs(v) ** 0.5
    hold = lambda v: {"chest": np.ones(len(v))}
    k = s.patch(300, 160, HIDE)
    k.rect(0, 0, 1, 0.13, HIDE_DARK).rect(0, 0.87, 1, 1, HIDE_DARK)
    rows = np.linspace(-0.045, 0.045, 5)
    q = np.array([[c + along * d + across * e(math.cos(x)) * 0.086 + out * e(math.sin(x)) * 0.024 for x in b] for d in rows])
    s.part.sheet(q, 0.006, k, hold, away=c + along * rows[:, None], lining_patch=s.plain(HIDE_DARK), closed=True)
    # They go with the belt where they are sewn to it, and with the sword where they carry it.
    far = lambda v: smooth(-0.150, -0.225, v[:, 2])
    tie = lambda v: {n: w * (1 - far(v)) + (n == "chest") * far(v) for n, w in {"chest": 0 * v[:, 0], **trunk(v)}.items()}
    for d in (-0.024, 0.024):
        foot, g = on_torso(math.atan2(0.100, -0.110), c[1] - along[1] * -d + 0.012, 0.018)
        s.part.tube([foot, c + along * d - out * 0.024 - across * 0.030], 0.013, s.plain(HIDE_DARK), tie, sides=6, up=along, flat=0.4)
    at, f = on_torso(-12 * D, 1.226, 0.046)
    along = unit(on_torso(-2 * D, 1.190)[0] - on_torso(-22 * D, 1.262)[0])
    s.buckle(at, (unit(np.cross(along, f[2])), along, f[2]), 0.027, 0.021, s.plain(IRON, "metal"), trunk, 0.0042)


# --- the wolf -------------------------------------------------------------------------------------------------------------


def fluff(s, colours):
    looks = []
    for c in colours:
        p = s.patch(100, 260, c)
        tone(p, [[(0, 0.35), (0.22, 0.45), (0.50, 1), (0, 1)]], (0.84, 0.82, 0.86))
        for u, v0, v1 in ((0.62, 0.10, 0.62), (0.40, 0.30, 0.86), (0.76, 0.42, 0.90)):
            pen(p, [[(u, v0), (u + 0.03, (v0 + v1) / 2), (0.5 + (u - 0.5) * 0.5, v1)]], 3.2, (0.80, 0.78, 0.82))
        looks.append(p)
    h = Hair.__new__(Hair)  # its tufts are made as hair is
    h.part, h.ring, h.round, h.skins = s.part, -9.0, 0.0, looks
    return h


def tuft(h, way, out, wide, skin, hold, quiet, n=8):
    """One pointed tuft that takes the light as the fur under it does."""
    first = len(h.part.chunks)
    h.blade(way, wide, raw=True, up=spline(out, n), weights=hold, root=0.95, belly=0.20, tip=0.02, thick=0.30, cup=0.10, skin=skin, n=n, sides=5, fine=1.2, straight=(0.0, 1.0))
    c = h.part.chunks[first]
    c[1] = unit(c[1] * 0.25 + np.repeat(np.vstack([out[:1], spline(out, n), out[-1:]]), 6, 0) * 0.9)
    c[5] = np.asarray(c[5]) * quiet


def mantle(s):
    """One piece all round the neck and over both shoulders, open a hand's breadth in front."""
    a, t = np.linspace(13, 347, 81), np.linspace(0, 1, 15)
    aa, tt = np.meshgrid(a, t)
    far = np.minimum(aa, 360 - aa)
    long = curve([13, 30, 60, 90, 125, 180], [0.150, 0.165, 0.180, 0.180, 0.190, 0.215])(far)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25],
        [[0.092, 0.086, 0.094], [0.124, 0.108, 0.116], [0.172, 0.138, 0.136], [0.216, 0.158, 0.150], [0.246, 0.168, 0.158], [0.262, 0.172, 0.164], [0.268, 0.174, 0.168]],
    )(d)
    x, z = ring(aa * D, shape[..., 0], shape[..., 1], shape[..., 2], 2.25)
    q = np.stack([x, 1.426 - 0.016 * np.exp(-((far / 45) ** 2)) - d, z - 0.012], -1)
    share = s.cloth_over(75)

    def hold(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        over = smooth(0.11, 0.20, np.abs(v[:, 0])) * smooth(1.42, 1.32, v[:, 1]) * smooth(165, 115, b) * smooth(12, 50, b)
        left = v[:, 0] > 0
        return {share: over * left, share.replace("left", "right"): over * ~left, "chest": 1 - over}

    skin = q[:11, 1:-1]  # ends short of the hair on all sides
    s.part.sheet(skin, 0.010, s.plain(FUR[2]), hold, away=np.stack([t[:11] * 0, skin[..., 1].mean(1), t[:11] * 0 - 0.02], 1), lining_patch=s.plain(LEATHER_DARK))
    n = unit(np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0)))
    if np.sum(n * (q - q.mean((0, 1))) * [1, 0, 1]) < 0:
        n = -n

    def at(u, v, net):
        i, j = min(max(v, 0) * 14, 13.999), min(max(u, 0), 1) * 79.999
        i0, j0 = int(i), int(j)
        i, j = i - i0, j - j0
        return (net[i0, j0] * (1 - j) + net[i0, j0 + 1] * j) * (1 - i) + (net[i0 + 1, j0] * (1 - j) + net[i0 + 1, j0 + 1] * j) * i

    h = fluff(s, FUR)
    rng = np.random.default_rng(11)
    wide_ = float(np.linalg.norm(np.diff(q[10], axis=0), axis=1).sum())
    for r, (v0, count, size, wide) in enumerate(((0.60, 25, 0.128, 0.0290), (0.36, 22, 0.128, 0.0310), (0.12, 19, 0.124, 0.0310), (-0.06, 16, 0.104, 0.0280))):
        for k in range(count):
            u = 0.012 + 0.976 * (k + 0.5 * (r % 2)) / (count - 1 + 0.5 * (r % 2)) + rng.uniform(-0.008, 0.008)
            step = np.linspace(0, 1, 6)
            # In clumps of three that lean towards each other; all of them run from the breast back over the shoulders.
            lean = (1 - k % 3) * 0.016 / wide_ + rng.uniform(-0.008, 0.008) / wide_ + 0.055 * (1 - 2 * u) / wide_ + 0.016 * (np.exp(-((u / 0.08) ** 2)) - np.exp(-(((1 - u) / 0.08) ** 2)))
            bend = rng.uniform(-0.016, 0.016) / wide_
            reach = size * (1.18 if k % 3 == 1 else rng.uniform(0.78, 1.0))
            v = v0 + rng.uniform(-0.05, 0.05) + reach * step / float(np.interp(u, np.linspace(0, 1, 81), long[0]))
            way, out = [], []
            for si, vi in zip(step, v):
                c, o = at(u + lean * si + bend * math.sin(si * math.pi), min(vi, 1), q), unit(at(u, min(vi, 1), n))
                over = max(vi - 1, 0) * 0.185
                c = c + unit(at(u, 1, q) - at(u, 0.88, q)) * over
                way.append(c + o * (0.002 + 0.012 * math.sin(min(si * 1.6, 1) * math.pi / 2) + 0.012 * si**3))
                out.append(o)
            close = 0.55 + 0.45 * float(smooth(0.02, 0.14, min(u, 1 - u)))  # narrower beside the throat
            tuft(h, np.array(way), np.array(out), wide * close * rng.uniform(0.85, 1.15), 2 if r == 0 and k % 3 else (1 if r < 2 or k % 4 == 0 else 0), hold, 0.55 if r == 0 else 0.12)
    # Finer hairs over them, some with a pale tip, and along both front edges, which would show how thin the skin is.
    for k in range(40):
        front = k < 24
        u = (0.004 + 0.012 * rng.random() if k % 2 else 0.996 - 0.012 * rng.random()) if front else rng.uniform(0.03, 0.97)
        v0 = (k // 2) / 12 * 0.86 if front else rng.uniform(-0.05, 0.72)
        size = rng.uniform(0.050, 0.078)
        step = np.linspace(0, 1, 5)
        v = v0 + size * step / float(np.interp(u, np.linspace(0, 1, 81), long[0]))
        lean = ((0.030 if k % 2 else -0.030) if front else 0.040 * (1 - 2 * u) + rng.uniform(-0.010, 0.010)) / wide_
        way, out = [], []
        for si, vi in zip(step, v):
            c, o = at(u + lean * si, min(vi, 1), q), unit(at(u, min(vi, 1), n))
            c = c + unit(at(u, 1, q) - at(u, 0.88, q)) * max(vi - 1, 0) * 0.185
            way.append(c + o * ((0.004 if front else 0.013) + 0.010 * math.sin(min(si * 1.6, 1) * math.pi / 2) + 0.004 * si**2))
            out.append(o)
        tuft(h, np.array(way), np.array(out), rng.uniform(0.0095, 0.0135) * (1.3 if front else 1), 3 if k % 3 == 0 else (0 if k % 3 == 1 else 1), hold, 0.10, 6)
    # Closed in front: a horn button on each side, and a cord round both.
    horn, cord = s.plain(HORN), s.plain(HIDE_DARK)
    ends = []
    for j in (2, -3):
        c, o = q[5, j], n[5, j]
        side = unit(np.cross([0, 1.0, 0], o))
        s.part.blob(c + o * 0.030, (0.018, 0.018, 0.009), horn, "chest", axes=np.array([side, np.cross(o, side), o]), n=8)
        ends.append(c + o * 0.020 + side * 0.0)
        up = np.cross(o, side)
        s.part.tube(np.array([c + o * 0.020 + (side * math.cos(x) + up * math.sin(x)) * 0.0125 for x in np.linspace(0, TAU, 13)]), 0.0044, cord, "chest", sides=6, up=o)
        s.part.tube(np.array([c + o * 0.002, c + o * 0.028]), 0.0085, horn, "chest", sides=8)
    a_, b_ = ends
    # It hangs in a bow, the lower strand a little more than the upper one.
    for dy, sag in ((0.006, 0.016), (-0.006, 0.026)):
        way = [a_ + (b_ - a_) * t + np.array([0, dy, 0.004]) + np.array([0, -sag, 0.013]) * 4 * t * (1 - t) for t in np.linspace(0, 1, 11)]
        s.part.tube(way, 0.0042, cord, "chest", sides=6)


# --- arms and legs --------------------------------------------------------------------------------------------------------


def wraps(s):
    """Leather wound crosswise round both wrists, the same on every side."""
    m = s.part.mark()
    p = s.patch(400, 300, HIDE)
    # Two straps wound against each other: where they cross, one lies on top.
    def wound(u, v):
        out = u * 0 - 1.6
        for way, up in ((1, 1.6), (-1, 0.6)):
            d = np.abs(((u - way * 0.75 * v) * 3 + 0.5) % 1 - 0.5) / 3
            out = np.maximum(out, up * smooth(0.050, 0.042, d) - 2.4 * smooth(0.050, 0.056, d) + 0.5 * np.exp(-(((d - 0.040) / 0.006) ** 2)))
        return out

    p.emboss(wound)
    p.shade(lambda u, v: 1 + 0.32 * smooth(-0.4, 0.3, wound(u, v)) - 0.18 * smooth(-0.6, -1.4, wound(u, v)))
    p.rect(0, 0, 1, 0.10, HIDE_DARK).rect(0, 0.90, 1, 1, HIDE_DARK)
    x = np.array([0.486, 0.488, 0.510, 0.550, 0.590, 0.606, 0.608])
    g = sleeve(s.part, x, [0.002, 0.014, 0.016, 0.014, 0.012, 0.011, 0.001], p, cap=False)
    for row in (2, -2):
        s.rim(g[row], 0.0042, s.plain(HIDE_DARK), "leftLowerArm", up=(1, 0, 0))
    s.part.mirror(m)


def lower(s):
    legwear.tucked(s, TROUSERS, 0.372, thread="#6d6a74", bulge=1.2)
    legwear.each(s, legwear.footwear, BOOT, 0.350, off=0.010, sole="#2c1f1c", heel=0.020, garters=(0.170, 0.235), strap=HIDE_DARK, cap=HIDE_DARK, counter=HIDE_DARK)
    # Fur turned out over their tops.
    m = s.part.mark()
    b, y = np.linspace(-180, 180, 25) * D, np.array([0.372, 0.376, 0.360, 0.330, 0.300])
    bb, yy = np.meshgrid(b, y)
    q = boot_point(bb, yy, np.array([0.010, 0.026, 0.034, 0.034, 0.026])[:, None])
    s.part.sheet(q, 0.004, s.plain(CUFF[1]), leg, away=np.stack([leg_x(y), y, y * 0], 1), closed=True)
    h = fluff(s, CUFF)
    rng = np.random.default_rng(4)
    for r, (top, count, size) in enumerate(((0.338, 13, 0.066), (0.374, 12, 0.060))):
        for k in range(count):
            angle = (k + 0.5 * r + rng.uniform(-0.1, 0.1)) / count * TAU
            step = np.linspace(0, 1, 5)
            high = top - size * rng.uniform(0.85, 1.15) * step
            way = np.array([boot_point(angle, yi, 0.036 + 0.004 * r + 0.012 * si**2) for yi, si in zip(high, step)]).reshape(5, 3)
            out = unit((way - np.stack([leg_x(high), high, high * 0], 1)) * [1, 0, 1])
            tuft(h, way, out, 0.0215, (1 - r) if k % 3 else r, leg, 0.5, 6)
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:rurik")
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.2))  # the sword hangs clear of the fur
    s.low = s.drops(BELT, 0.090, (0.74, 0.16), (0.78, -0.17), 0.62, 74)
    lower(s)
    brakk.shirt(s, lambda a: 1.410 - 0.105 * np.exp(-((np.abs(a) / 12) ** 1.6)))
    coat(s)
    flap(s, 4, 178, 11, (-0.35, 0.20, 0.62), -1)
    flap(s, 182, 356, 12, (-0.62, -0.20, 0.35), 1)
    belt(s)
    strap(s)
    collar(s)
    mantle(s)
    wraps(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard -------------------------------------------------------------------------------------------------------


def hair():
    """Black and thick, combed back from the brow with both hands, down to the fur; some strands have come forward again."""
    h = Wig("rurik", 9, [32.0, 30.4, 26.0, 20, 15, 9, 5.0, 3.0], base=206, ground=180, head=planes.bold())
    h.nape(((174, 0.4, 2.8), (156, 0.8, 2.8), (138, 2.0, 2.7), (120, 6.0, 2.6), (107, 16.0, 2.4)), before=9.0)
    h.fringe(194, ((0.2, 28.8, 3.0), (-4.6, 30.0, 2.8), (5.4, 30.6, 2.8), (-8.8, 30.4, 2.6), (9.6, 30.4, 2.6), (-12.0, 27.6, 2.5), (12.6, 27.2, 2.5), (-14.4, 24.0, 2.3), (14.9, 23.6, 2.3), (-15.9, 21.0, 1.8), (16.3, 20.6, 1.8)))
    # Behind, two layers: the longer one lies on the neck and turns out over the fur, the upper one is cut in steps and stands off it.
    h.base = 194
    for a, end, w in ((180, -10.0, 4.2), (157, -13.0, 4.0), (-160, -8.0, 4.0), (136, -8.6, 3.7), (-138, -12.0, 3.8), (118, -0.5, 2.7), (-119, -2.5, 2.7)):
        h.put([(a, 26, 0.0), (a, 15, 0.8), (a, 5, 2.2), (a * 0.98, (end + 5) / 2 + 1.0, 4.0), (a * 0.94, end + 1.5, 7.4)], w, 1, None, belly=0.62, whorl=False, root=0.9, tip=1.2)
    for a, end, w, off, light, base in ((-176, 9.6, 4.0, 5.4, 0, 202), (156, 14.6, 4.0, 6.2, 1, 212), (-150, 15.6, 3.9, 6.4, 1, 214), (131, 9.0, 3.8, 5.6, 0, 201), (-126, 11.0, 3.6, 5.6, 0, 203)):
        h.base = base
        h.put([(a * 0.97, 38, 0.8), (a, 32, 1.3), (a, 24, 1.6), (a * 0.99, end + 5, 2.0), (a * 0.93, end, off)], w, 2, (0.46, 0.07) if light else None, belly=0.44, tip=1.3)
    # A few that lift.
    h.base = 213
    for a, y, end, w, to in ((170, 33, 20.0, 1.9, -9), (-158, 35, 23.0, 1.8, 8), (-134, 31, 17.0, 1.6, 9), (146, 30, 15.0, 1.5, -8)):
        h.put([(a, y, 1.0), (a, y - 5, 2.6), (a + to * 0.4, end + 4, 3.4), (a + to, end, 7.0)], w, 1, (0.40, 0.07), whorl=False, root=0.4, belly=0.42, tip=1.3)
    # Before the ear it runs down into the beard.
    h.base = 194
    for m in (-1, 1):
        h.put([(66, 30, 1.2), (74, 25, 1.9), (80, 18, 1.9), (80, 9.0, 1.5)], 3.0, 1, None, 0.5, m, whorl=False, root=0.9, belly=0.5)
    # The sides, from the temple back over the top of the ear, each its own length.
    for m, low in ((-1, 0.0), (1, 2.0)):
        for a, y, w, o, end, light, base in ((60, 25.6, 2.6, 1.4, 2.0, 0, 198), (61, 29.4, 3.0, 2.0, 6.6, 1, 214), (56, 33.4, 3.4, 2.6, 12.0, 0, 203)):
            h.base = base
            h.put([(a, y, 0.8), (a + 14, y + 0.6, o + 0.8), (a + 34, y - 3.4, o + 1.8), (a + 54, (y + end + low) / 2 - 0.6, o + 1.4), (a + 60, end + low, o + 4.2)], w, 2, (0.40, 0.05) if light else None, 0.7, m, whorl=False, root=0.55, belly=0.42, tip=1.2)
    h.base = 206
    h.cap(9.5, 1.2)
    # The top: broad locks that rise from the brow and lie back over the crown, no two alike.
    for x, dx, w, rise, long, light, base in (
        (0.70, 0.06, 0.042, 2.8, 118, None, 200),
        (-0.72, -0.04, 0.042, 2.8, 112, (0.34, 0.07), 211),
        (0.43, 0.10, 0.048, 3.6, 134, (0.32, 0.07), 213),
        (-0.47, -0.08, 0.044, 3.4, 126, None, 201),
        (0.13, 0.12, 0.044, 3.5, 144, None, 202),
        (-0.18, -0.12, 0.052, 4.1, 138, (0.30, 0.07), 213),
    ):
        h.base = base
        h.swept([(x * 0.94, 25 + 17 * abs(x), 0.3), (x, 34 + 14 * abs(x), rise * 0.8), (x + 0.3 * dx, 58, rise * 1.05), (x + 0.7 * dx, 0.55 * long + 32, rise * 0.75), (x + dx, long + 10, rise * 0.45)], w, light, 2, n=22, root=0.40, belly=0.40, tip=0.06, thick=0.36)
    # What would not stay: two strands over his right brow, a short one over the left.
    h.base = 214
    for path, w, lines, light in (
        ([(1.4, 39.0, 3.0), (-3.6, 38.2, 6.0), (-9.6, 33.6, 6.0), (-13.6, 26.8, 4.6), (-13.8, 18.4, 3.0)], 3.0, 2, (0.44, 0.05)),
        ([(2.0, 39.0, 3.0), (-0.4, 37.8, 6.0), (-4.8, 33.2, 5.6), (-7.6, 28.0, 4.0), (-7.2, 22.6, 2.6)], 2.2, 1, None),
        ([(4.4, 39.0, 3.0), (9.0, 37.8, 5.4), (14.0, 32.8, 4.9), (16.2, 26.6, 3.8), (15.4, 20.8, 2.9)], 2.4, 1, (0.44, 0.05)),
    ):
        h.put(path, w, lines, light, front=True, whorl=False, root=0.40, belly=0.42, tip=1.2)
    beard(h)
    return h


def beard(h):
    """Short and thick along the jaw, square on the chin; the moustache stands free of it, its ends turned up."""
    b = Beard(h, _wide, narrow=0.30, deep=6.0)
    hem = [(-97, 14.0, 0.0), (-82, 5.4, 0), (-64, 0.4, 0.2), (-51, 1.2, 0), (-36, -0.8, 0.2), (-24, -0.2, 0), (-11, -2.4, 0.2), (-2, -1.8, 0), (9, -2.9, 0.2), (19, -1.0, 0), (31, -1.4, 0.2), (49, 1.4, 0), (63, 0.0, 0.2), (82, 5.0, 0), (97, 14.0, 0.0)]
    top = [(0, 4.8), (9, 4.7), (18, 4.2), (30, 4.4), (42, 5.8), (56, 8.0), (70, 11.6), (80, 16.4), (98, 23.0)]
    b.row(top, hem, [(0, 0.05), (0.2, 0.5), (0.5, 1.0), (0.8, 1.4), (1, 1.1)], base=196, light=0.44, seed=4, per=5, rows=12)
    # On the chin it gathers to one blunt end, a little to his left.
    b.locks([
        ([(-17, 3.4, 0.3), (-15, 1.0, 1.1), (-12, -1.4, 1.3), (-8, -3.7, 0.9)], 2.1, 1, None, 1),
        ([(18, 3.4, 0.3), (17, 1.0, 1.1), (14, -1.6, 1.3), (12, -4.4, 0.9)], 2.1, 1, None, 1),
        ([(0.3, 5.5, 0.4), (0.6, 3.6, 1.3), (1.6, 0.0, 1.8), (2.6, -4.9, 1.3)], 2.3, 2, (0.40, 0.06), 1),
    ], base=198)
    # The moustache grows from under the nose and lies on the cheek; only its ends turn up.
    b.locks([
        ([(-0.6, 10.9, 0.1), (6, 10.6, 0.45), (15, 9.7, 0.50), (24, 8.5, 0.40), (30, 8.3, 0.45), (34, 9.3, 0.7)], 1.05, 1, None, 1),
        ([(-0.6, 10.9, 0.1), (6, 10.6, 0.45), (15, 9.7, 0.50), (24, 8.4, 0.40), (31, 8.0, 0.45), (35, 8.8, 0.7)], 1.05, 1, None, -1),
        ([(3, 10.2, 0.1), (11, 9.4, 0.60), (19, 8.2, 0.55), (26, 6.9, 0.40)], 0.75, 0, None, 1),
        ([(3, 10.2, 0.1), (11, 9.4, 0.60), (18, 8.3, 0.55), (24, 7.2, 0.40)], 0.70, 0, None, -1),
        ([(9, 10.7, 0.4), (18, 10.1, 0.6), (27, 9.6, 0.8)], 0.32, 0, None, 1),
    ], base=200)
