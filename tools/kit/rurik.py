"""Rurik, greatsword: he has never owned a shield, and is proud of it.

A long waistcoat of brown leather over a shirt open at the neck, a grey wolf's fur all round his shoulders, closed in front
with two horn buttons and a cord; leather wound round the wrists, fur at the top of the boots. A broad strap runs under the
fur from the right shoulder to the left hip and holds the sword on his back. Black hair combed back, a short beard, a grin.
"""

import math

import numpy as np

import brakk
import relief
from body import CHIN, HEAD_Z, boot_point, head_point, leg, leg_x, on_torso, ring, sleeve, trunk
from drawn import tone, under
from hair import Hair, scalp
from heads import head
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


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "broad")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.178, 0.188, 0.188, 0.168, 0.144, 0.122, 0.114, 0.07, 0.035, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.27)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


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
    for d in (-0.024, 0.024):
        foot, g = on_torso(math.atan2(0.100, -0.110), c[1] - along[1] * -d + 0.012, 0.028)
        s.part.tube([foot, c + along * d - out * 0.024 - across * 0.030], 0.013, s.plain(HIDE_DARK), hold, sides=6, up=along, flat=0.4)
    at, f = on_torso(-12 * D, 1.226, 0.046)
    along = unit(on_torso(-2 * D, 1.190)[0] - on_torso(-22 * D, 1.262)[0])
    s.buckle(at, (unit(np.cross(along, f[2])), along, f[2]), 0.027, 0.021, s.plain(IRON, "metal"), trunk, 0.0042)


# --- the wolf -------------------------------------------------------------------------------------------------------------


def fluff(s, colours):
    looks = []
    for c in colours:
        p = s.patch(100, 260, c)
        tone(p, [[(0, 0.35), (0.22, 0.45), (0.50, 1), (0, 1)]], (0.84, 0.82, 0.86))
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
    for r, (v0, count, size, wide) in enumerate(((0.62, 30, 0.112, 0.0200), (0.40, 28, 0.112, 0.0200), (0.18, 26, 0.108, 0.0195), (-0.04, 22, 0.098, 0.0185))):
        for k in range(count):
            u = 0.012 + 0.976 * (k + 0.5 * (r % 2)) / (count - 1 + 0.5 * (r % 2)) + rng.uniform(-0.008, 0.008)
            step = np.linspace(0, 1, 6)
            # In clumps of three that lean towards each other, and each tuft bends.
            lean = (1 - k % 3) * 0.020 / wide_ + rng.uniform(-0.018, 0.018) / wide_ + 0.016 * (np.exp(-((u / 0.08) ** 2)) - np.exp(-(((1 - u) / 0.08) ** 2)))
            bend = rng.uniform(-0.016, 0.016) / wide_
            reach = size * (1.18 if k % 3 == 1 else rng.uniform(0.78, 1.0))
            v = v0 + rng.uniform(-0.05, 0.05) + reach * step / float(np.interp(u, np.linspace(0, 1, 81), long[0]))
            way, out = [], []
            for si, vi in zip(step, v):
                c, o = at(u + lean * si + bend * math.sin(si * math.pi), min(vi, 1), q), unit(at(u, min(vi, 1), n))
                over = max(vi - 1, 0) * 0.185
                c = c + unit(at(u, 1, q) - at(u, 0.88, q)) * over
                way.append(c + o * (0.002 + 0.012 * math.sin(min(si * 1.6, 1) * math.pi / 2) + 0.016 * si**3))
                out.append(o)
            tuft(h, np.array(way), np.array(out), wide * rng.uniform(0.85, 1.15), 2 if r == 0 and k % 3 else (1 if r < 2 or k % 4 == 0 else 0), hold, 0.55 if r == 0 else 0.12)
    # Finer hairs over them, some with a pale tip, and along both front edges, which would show how thin the skin is.
    for k in range(64):
        front = k < 24
        u = (0.004 + 0.012 * rng.random() if k % 2 else 0.996 - 0.012 * rng.random()) if front else rng.uniform(0.03, 0.97)
        v0 = (k // 2) / 12 * 0.86 if front else rng.uniform(-0.05, 0.72)
        size = rng.uniform(0.050, 0.078)
        step = np.linspace(0, 1, 5)
        v = v0 + size * step / float(np.interp(u, np.linspace(0, 1, 81), long[0]))
        lean = ((0.030 if k % 2 else -0.030) if front else rng.uniform(-0.034, 0.034)) / wide_
        way, out = [], []
        for si, vi in zip(step, v):
            c, o = at(u + lean * si, min(vi, 1), q), unit(at(u, min(vi, 1), n))
            c = c + unit(at(u, 1, q) - at(u, 0.88, q)) * max(vi - 1, 0) * 0.185
            way.append(c + o * ((0.004 if front else 0.013) + 0.010 * math.sin(min(si * 1.6, 1) * math.pi / 2) + 0.018 * si**2))
            out.append(o)
        tuft(h, np.array(way), np.array(out), rng.uniform(0.0065, 0.0105) * (1.3 if front else 1), 3 if k % 3 == 0 else (0 if k % 3 == 1 else 1), hold, 0.10, 6)
    # Closed in front: a horn button on each side, and a cord round both.
    horn, cord = s.plain(HORN), s.plain(HIDE_DARK)
    ends = []
    for j in (2, -3):
        c, o = q[5, j], n[5, j]
        side = unit(np.cross([0, 1.0, 0], o))
        s.part.blob(c + o * 0.030, (0.018, 0.018, 0.009), horn, "chest", axes=np.array([side, np.cross(o, side), o]), n=8)
        ends.append(c + o * 0.034)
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
    legs(s, TROUSERS, puff=0.018, low=0.14)
    p = boots(s, BOOT, top=0.350, wide=0.008, sole="#2c1f1c", rows=18)
    relief.creased(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)], [(0.30, 0.38), (0.48, 0.42), (0.64, 0.38)]], 8)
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
    """Combed back from the brow with both hands; the ends turn up at the nape, and two strands fall forward again."""
    h = Hair("hair:rurik", 9, ring=0.196, cap=0.78).cap(0.007, line=hairline).drawn(198, 5, lift=19)
    how = dict(root=0.42, belly=0.42, thick=0.36, cup=0.26, fine=1.35, n=18, sides=8)
    # Nape: ends that turn out.
    for i, a in enumerate(np.linspace(114, 246, 9)):
        h.blade([(a, 0.150, 0.006), (a, 0.104, 0.016), (a, 0.058, 0.014), (a - 3, 0.020 - 0.012 * (i % 2), 0.034 + 0.008 * (i % 2))], 0.026, skin=(3, 0, 2)[i % 3], **how)
    # The sides, back over the ears.
    for m in (-1, 1):
        h.blade([(m * 62, 0.150, 0.004), (m * 78, 0.146, 0.013), (m * 102, 0.122, 0.018), (m * 128, 0.084, 0.024)], 0.020, skin=3, **how)
        h.blade([(m * 52, 0.174, 0.004), (m * 74, 0.180, 0.018), (m * 104, 0.156, 0.023), (m * 136, 0.108, 0.032)], 0.030, skin=0, **how)
        h.blade([(m * 40, 0.192, 0.004), (m * 64, 0.212, 0.023), (m * 102, 0.196, 0.028), (m * 142, 0.140, 0.036)], 0.034, skin=1, **how)
        h.blade([(m * 62, 0.176, 0.005), (m * 72, 0.140, 0.010), (m * 75, 0.100, 0.009), (m * 74, 0.058, 0.008)], 0.0175, skin=3, **how)
    # Their shade follows the head, so that each stays one calm piece.
    whole, h.round = h.round, 0.72
    # The top: five broad locks from the brow up and back. Each lies on its outer neighbour like a tile, so that none cuts into another.
    for x, w, rise, skin in ((-0.056, 0.036, 0.018, 0), (0.057, 0.036, 0.016, 2), (-0.031, 0.036, 0.029, 3), (0.034, 0.036, 0.027, 1), (0.001, 0.036, 0.040, 2)):
        a = math.degrees(math.asin(np.clip(x / 0.082, -1, 1)))
        foot = scalp(a, float(hairline(abs(a))) + 0.001, 0.003)
        h.blade([foot, [x * 1.02, CHIN + 0.214 + rise * 0.50, foot[2] + 0.002], [x * 1.05, CHIN + 0.232 + rise * 0.66, 0.036], [x * 1.05, CHIN + 0.230 + rise * 0.35, -0.040], [x * 1.15, CHIN + 0.196 + rise * 0.3, -0.112]], w, raw=True, up=[x * 6, 1.0, 0.2], skin=skin, **{**how, "belly": 0.45, "n": 24})
    for a, end, off, w, skin in ((-166, 0.106, 0.036, 0.038, 3), (-138, 0.120, 0.034, 0.034, 0), (138, 0.116, 0.034, 0.034, 3), (166, 0.100, 0.032, 0.038, 2)):
        h.blade([(a * 0.95, 0.222, 0.010), (a * 0.98, 0.206, 0.022), (a, 0.170, 0.028), (a, end, off)], w, skin=skin, **how)
    h.round = whole
    # Thinner ones that lie on them, and ends that stand off behind the ears.
    for m in (-1, 1):
        for way, wd, skin in (
            ([(m * 44, 0.184, 0.008), (m * 70, 0.198, 0.029), (m * 104, 0.180, 0.034), (m * 138, 0.128, 0.044)], 0.0130, 0),
            ([(m * 54, 0.166, 0.006), (m * 78, 0.166, 0.022), (m * 108, 0.140, 0.030), (m * 134, 0.092, 0.042)], 0.0110, 2),
            ([(m * 118, 0.098, 0.012), (m * 128, 0.060, 0.026), (m * 122, 0.022, 0.036), (m * 108, -0.004, 0.050)], 0.0100, 1),
        ):
            h.blade(way, wd, skin=skin, **{**how, "n": 16, "sides": 6})
    h.wisps([(-54, 0.024), (-40, 0.020), (-28, 0.022), (30, 0.022), (44, 0.020), (56, 0.026)], hairline, lean=7)
    # Strands that would not stay.
    h.blade([(8, 0.190, 0.004), (0, 0.206, 0.030), (-16, 0.182, 0.035), (-25, 0.136, 0.023)], 0.0165, skin=1, **how)
    h.blade([(6, 0.194, 0.004), (-10, 0.208, 0.028), (-33, 0.172, 0.033), (-43, 0.118, 0.020)], 0.0165, skin=0, **how)
    h.blade([(14, 0.190, 0.004), (26, 0.206, 0.029), (43, 0.172, 0.032), (50, 0.124, 0.020)], 0.0165, skin=2, **how)
    h.blade([(10, 0.190, 0.004), (13, 0.202, 0.029), (18, 0.180, 0.033), (17, 0.150, 0.024)], 0.0090, skin=0, **how)
    # Narrower ones behind, between the ends that turn out.
    for i, (a, end) in enumerate(((122, 0.024), (152, 0.004), (176, 0.020), (204, 0.002), (236, 0.022))):
        k = (-1) ** i
        h.blade([(a, 0.166, 0.026), (a + k, 0.110, 0.034), (a + 2 * k, 0.060, 0.032), (a + 8 * k, end, 0.050)], 0.0120, skin=(1, 3, 0)[i % 3], **{**how, "n": 16, "sides": 6})
    h.points().loose([
        ([(10, 0.200, 0.036), (-6, 0.200, 0.044), (-22, 0.168, 0.042), (-30, 0.128, 0.032)], 0.8),
        ([(118, 0.110, 0.034), (124, 0.062, 0.044), (116, 0.014, 0.056)], 0.8),
        ([(-122, 0.110, 0.034), (-130, 0.060, 0.046), (-122, 0.010, 0.058)], 0.8),
        ([(186, 0.090, 0.034), (182, 0.044, 0.044), (190, 0.000, 0.060)], 0.8),
    ])
    beard(h)
    return h


def beard(h):
    """A week old at the cheeks, a little longer on the chin; the mouth stays free."""
    at = lambda a, y, out: head_point(np.asarray(a, float) * D, y, out)
    a = np.linspace(-90, 90, 47)
    far = np.abs(a)
    top = np.interp(far, [0, 8, 16, 24, 36, 54, 72, 90], [0.0230, 0.0250, 0.0330, 0.0400, 0.0400, 0.0480, 0.0720, 0.1080])
    low = np.interp(far, [0, 40, 58, 72, 82, 90], [-0.004, -0.010, -0.016, -0.016, 0.004, 0.050])
    aa, t = np.meshgrid(a, np.linspace(0, 1, 7))
    edge = np.minimum(t, 1 - t) * 2
    ground = h.part.atlas.patch(260, 80).fill((0, 180))
    h.part.grid(at(aa, top[None] * (1 - t) + low[None] * t, 0.0010 + 0.0036 * np.minimum(edge * 2, 1)), ground, "head", away=(0, CHIN + 0.05, 0))
    h.part.chunks[-1][5] = 0.5
    # And on under the jaw, towards the throat: from below no skin shows behind it.
    edge = at(a, low, 0.0030)
    k = np.linspace(0, 1, 4)[:, None, None]
    under = edge * (1 - k) + (edge * [0.55, 1, 0.70] + [0, 0.002, 0]) * k
    h.part.grid(under, ground, "head", away=(0, CHIN + 0.05, 0))
    h.part.chunks[-1][5] = 0.5
    whole, h.round = h.round, 0.0
    how = dict(raw=True, n=12, root=0.6, belly=0.42, thick=0.34, cup=0.12, sides=7, straight=(0.5, 1.0), fine=1.8)
    # Along the jaw short locks that point to the chin, on the chin a tuft of three.
    for i, b in enumerate((-84, 84, -70, 70, -50, 50, -32, 32)):
        s_, c_ = math.sin(b * D), math.cos(b * D)
        h.blade([at(b * 1.06, 0.034 + 0.026 * (abs(b) > 80), 0.002), at(b, 0.012 + 0.014 * (abs(b) > 80), 0.0075), [0.060 * s_, CHIN - 0.004 - 0.010 * c_, 0.012 + 0.078 * c_]], 0.0150, skin=(0, 2, 1)[i // 2 % 3], **how)
    for x, long, skin in ((-0.012, 0.014, 1), (0.013, 0.013, 0), (0.0, 0.022, 2)):
        h.blade([at(x * 900, 0.0225, 0.002), at(x * 800, 0.006, 0.0070), [x * 0.7, CHIN - long, 0.077]], 0.0125, skin=skin, **how)
    # Short thin ones over the joins: from the cheeks and under the lip.
    for b, y0, long in ((-78, 0.060, 0.030), (78, 0.058, 0.030), (-60, 0.044, 0.026), (60, 0.045, 0.026), (-41, 0.036, 0.026), (41, 0.036, 0.026), (-23, 0.028, 0.024), (23, 0.028, 0.024)):
        h.blade([at(b, y0, 0.004), at(b * 0.98, y0 - long * 0.5, 0.0115), at(b * 0.90, max(y0 - long, 0.001), 0.0135)], 0.0062, skin=1 + (abs(b) // 10) % 2, **{**how, "sides": 5, "n": 9})
    # The moustache: three locks a side, combed outwards from under the nose, one over the other; the ends rise a little
    # with the corners of the mouth.
    how = dict(raw=True, n=12, root=0.45, belly=0.38, thick=0.34, cup=0.05, sides=6, straight=(0.5, 1.0), fine=1.5)
    for m in (-1, 1):
        h.blade([at(m * 6, 0.0462, 0.0010), at(m * 15, 0.0448, 0.0032), at(m * 24, 0.0432, 0.0040), at(m * 33, 0.0452, 0.0052)], 0.0034, skin=3, **how)
        h.blade([at(m * 0.5, 0.0482, 0.0008), at(m * 8, 0.0484, 0.0030), at(m * 18, 0.0462, 0.0046), at(m * 27, 0.0450, 0.0052), at(m * 31, 0.0474, 0.0066)], 0.0032, skin=0 if m > 0 else 2, **how)
        h.blade([at(m * 1.5, 0.0504, 0.0010), at(m * 9, 0.0500, 0.0030), at(m * 17, 0.0482, 0.0042), at(m * 24, 0.0476, 0.0048)], 0.0024, skin=1, **how)
    h.round = whole
