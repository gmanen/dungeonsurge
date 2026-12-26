"""The giant rat: low and long, a mane of bristles down its back, bare pink where a rat is bare.

Made in the game's own units. Its bones have the names the game's movements turn (`poseRat` in
`scene/pose.ts`); it is no person, and its file says nothing of hands or faces.
"""

import math
import re

import numpy as np

from drawn import pen, tone
from goblin import claw, thin
from mesh import Atlas, Part, curve, ink, smooth, unit
from solid import around, ball, bar, bent, cast, hollows, melt, over, skin, twins, wash

FUR, BARE, MANE = (1, 207), (0, 200), (2, 200)
DYES = ["skin", "main", "trim"]
CLAW, TOOTH, GUM = "#2f2826", "#c9b25c", "#5a2226"
SHADE, INK = (0.62, 0.58, 0.60), (0.40, 0.36, 0.38)

BODY = np.array([0, 0.40, -0.05])
RUMP = np.array([0, 0.42, -0.14])  # its back bends here: running, struck, and lying dead
HEAD = np.array([0, 0.45, 0.38])
JAW = np.array([0, 0.405, 0.50])
FRONT = [np.array(p) for p in ((0.160, 0.36, 0.21), (0.185, 0.21, 0.145), (0.190, 0.065, 0.205))]
BACK = [np.array(p) for p in ((0.165, 0.36, -0.30), (0.215, 0.215, -0.185), (0.205, 0.105, -0.375))]
TAIL = bent([(0, 0.42, -0.50), (0, 0.36, -0.64), (0, 0.22, -0.80), (0.02, 0.10, -0.98), (0.08, 0.055, -1.17), (0.18, 0.075, -1.33), (0.27, 0.16, -1.42)], 60)
JOINTS = (6, 25, 42)

PARTS = ["body", "face:eyes", "face:eyes:shut", "outfit:plain", "outfit:mossback", "outfit:jarred"]
HUMAN, COLLIDERS = None, []


def skeleton():
    b = {"body": (None, tuple(BODY)), "rump": ("body", tuple(RUMP)), "head": ("body", tuple(HEAD)), "jaw": ("head", tuple(JAW))}
    for k, i in enumerate(JOINTS):
        b[f"tail{k + 1}"] = (f"tail{k}" if k else "rump", tuple(TAIL[i]))
    for side, m in (("R", -1), ("L", 1)):
        for end, line in (("F", FRONT), ("B", BACK)):
            up = "body" if end == "F" else "rump"
            for name, at in zip(("leg", "shin", "paw"), line):
                b[f"{name}{end}{side}"] = (up, (at[0] * m, at[1], at[2]))
                up = f"{name}{end}{side}"
    return b


trunk = melt(
    0.07,
    ball((0, 0.415, -0.31), (0.190, 0.205, 0.225)),  # the rump, its heaviest end
    ball((0, 0.400, -0.05), (0.180, 0.180, 0.260)),
    ball((0, 0.505, -0.08), (0.130, 0.150, 0.290)),  # the hump
    ball((0, 0.420, 0.18), (0.155, 0.175, 0.170)),
    bar((0, 0.450, 0.22), (0, 0.455, 0.44), 0.140, 0.105),
    *twins(lambda m: ball((m * 0.105, 0.470, 0.165), (0.066, 0.125, 0.085))),  # shoulder blades
    *twins(lambda m: ball((m * 0.110, 0.425, -0.300), (0.092, 0.140, 0.125))),  # haunches
)
skull = melt(
    0.035,
    ball((0, 0.475, 0.455), (0.112, 0.108, 0.140)),
    *twins(lambda m: ball((m * 0.062, 0.432, 0.500), (0.058, 0.056, 0.080))),
    bar((0, 0.446, 0.550), (0, 0.402, 0.735), 0.072, 0.043),
    *twins(lambda m: ball((m * 0.026, 0.388, 0.735), (0.034, 0.029, 0.045))),  # where the whiskers grow
    ball((0, 0.412, 0.788), (0.027, 0.023, 0.022)),
    *twins(lambda m: bar((m * 0.040, 0.520, 0.570), (m * 0.088, 0.512, 0.500), 0.017, 0.022)),  # the brow
)
chin = melt(0.02, bar((0, 0.385, 0.490), (0, 0.345, 0.690), 0.046, 0.024), ball((0, 0.340, 0.700), (0.025, 0.018, 0.030)))


def dyed(p, m, colour):
    """Another colour where `m` says so, pixel by pixel."""
    from PIL import Image

    c, on = ink(colour), Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8))
    p.rgb.paste(c.rgb, (0, 0, p.w, p.h), on)
    p.mask.paste(c.mask, (0, 0, p.w, p.h), on.point(lambda x: 255 if x > 127 else 0))
    p._draw()
    return p


def fringe(p, x, wide=0.0045):
    """A drawn line where fur ends (`x` is 0 there): two dyes never touch."""
    return wash(p, np.clip((wide - np.abs(x)) / 0.0015, 0, 1), (0.30, 0.26, 0.28))


def edge(x, wide=0.0015):
    return np.clip(x / wide + 0.5, 0, 1)


def teeth_of(t, n):
    """Along an edge of fur: points, 0 to 1, uneven."""
    k = t * n
    size = 0.55 + 0.45 * np.sin(np.floor(k) * 2.4) ** 2
    f = k % 1
    return (1 - np.abs(f - 0.7) / np.where(f < 0.7, 0.7, 0.3)) * size


def strokes(p, seed, n, v0=0.1, v1=0.9, u0=0.0, u1=1.0, long=0.045, width=5, tint=INK):
    """Hairs, two or three together, lying back."""
    rng = np.random.default_rng(seed)
    lines = []
    for _ in range(n):
        u, v = rng.uniform(u0, u1), rng.uniform(v0, v1)
        lean = rng.uniform(-0.25, 0.25)
        for k in range(rng.integers(2, 4)):
            a, b = u + k * 0.011, v + k * 0.010 * rng.choice([-1, 1])
            d = long * rng.uniform(0.6, 1)
            lines.append([(a, b), (a + lean * d * 0.5, b + d * 0.5), (a + lean * d + 0.002, b + d)])
    return pen(p, lines, width, tint)


BACK_FUR = (0.78, 0.74, 0.75)


def saddle(p, over_, soft):
    """The darker fur of its back, wherever `over_` is above 0."""
    return wash(p, edge(over_, 0.002), BACK_FUR)


def clumps(p, seed, v0, v1, sides, rows, size=1.0):
    """The coat as a brush would put it down: rows of locks lying back, each ending in two or three points, dark under its
    tip and with one pale hair. Uneven, and with gaps, or they are scales."""
    rng = np.random.default_rng(seed)
    for r, v in enumerate(np.linspace(v0, v1, rows)):
        for u0, u1 in sides:
            n = max(1, round((u1 - u0) / (0.075 * size)))
            for k in range(n):
                if rng.random() < 0.38:
                    continue
                u = u0 + (k + 0.5 * (r % 2) + rng.uniform(0.1, 0.6)) * (u1 - u0) / n
                w, d = 0.052 * size * rng.uniform(0.7, 1.25), 0.046 * size * rng.uniform(0.7, 1.4)
                lean = rng.uniform(-0.3, 0.3) * w
                b = v + rng.uniform(-0.012, 0.012)
                # The shadow under a lock: its lower edge in points, its upper one a flat curve.
                points = [(u, b), (u + w * 0.22 + lean * 0.5, b + d), (u + w * 0.36, b + d * 0.35), (u + w * 0.62 + lean, b + d * 1.15), (u + w * 0.74, b + d * 0.30), (u + w + lean * 0.4, b + d * 0.62), (u + w, b - d * 0.05), (u + w * 0.55, b + d * 0.16)]
                tone(p, [points], (0.76, 0.71, 0.73))
                if rng.random() < 0.55:
                    pen(p, [[(u + w * 0.3, b - d * 0.75), (u + w * 0.38 + lean * 0.4, b - d * 0.3), (u + w * 0.46 + lean * 0.7, b + d * 0.02)]], 5, (1.13, 1.11, 1.07))
    return p


def tuft(part, patch, root, way, out, long, wide, near, curl=0.25, flat=0.42, sides=6):
    """A lock of coarse fur that ends in a point; it takes the light as the body under it does."""
    root, way, out = (np.asarray(x, float) for x in (root, way, out))
    t = np.linspace(0, 1, 6)[:, None]
    path = root - out * wide * 0.5 + unit(way) * long * t - out * long * curl * (t**2 - 0.4 * t)
    part.tube(path, wide * np.array([0.8, 1, 0.92, 0.70, 0.40, 0.02]), patch, near, sides=sides, up=tuple(out), flat=flat)
    c = part.chunks[-1]
    c[1] = unit(c[1] * 0.45 + out * 0.75)
    c[5] = np.asarray(c[5]) * 0.45


def slope(solid, q):
    e = 1e-3
    return unit(np.stack([solid(q + d) - solid(q - d) for d in np.eye(3) * e], -1))


def on_trunk(p):
    k, r = smooth(0.34, 0.46, p[:, 2]), smooth(0.0, -0.26, p[:, 2])
    return {"rump": r, "body": 1 - k - r, "head": k}


def body_net(part):
    z = np.concatenate([np.linspace(0.47, -0.42, 40), [-0.46, -0.49, -0.505, -0.515]])
    line = np.stack([z * 0, np.interp(z, [-0.5, -0.1, 0.25, 0.47], [0.42, 0.42, 0.43, 0.455]), z], 1)
    q = skin(trunk, line, around(49), far=0.45)
    q[-1] = q[-1].mean(0)
    p = part.atlas.patch(1000, 900).fill(FUR)
    at = over(q, p.w, p.h)
    u, v = p.grid()
    # Darker along its back, down to a line that ends in points: a coat of two colours, before any light falls on it.
    down = np.interp(at[..., 2], [-0.5, -0.30, -0.05, 0.18, 0.45], [0.44, 0.520, 0.490, 0.540, 0.55])
    saddle(p, at[..., 1] - down + 0.050 * teeth_of(v, 15), 0.0)
    clumps(p, 21, 0.10, 0.92, ((0.16, 0.40), (0.60, 0.84)), 10, 1.5)
    # Under it the fur is thin and lets the skin through.
    belly = 0.285 + 0.030 * teeth_of(v, 26) - at[..., 1]
    wash(p, edge(0.335 + 0.045 * teeth_of(v + 0.013, 19) - at[..., 1]), SHADE)
    belly = np.minimum(np.minimum(belly, 0.33 - at[..., 2]), at[..., 2] + 0.40)
    dyed(p, edge(belly), (0, 150))
    fringe(p, belly)
    part.grid(q, p, on_trunk, away=line)
    return p


def mane(part):
    """Bristles from between the ears to the rump, highest over the shoulders."""
    dark, light = (part.atlas.patch(60, 140).fill(c) for c in (MANE, FUR))
    for p in (dark, light):
        tone(p, [[(0, 0), (1, 0), (1, 0.18), (0.5, 0.30), (0, 0.18)]], SHADE)
        pen(p, [[(0.3, 0.2), (0.4, 0.5), (0.48, 0.8)], [(0.7, 0.15), (0.64, 0.45), (0.55, 0.7)]], 5, INK)
    rng = np.random.default_rng(3)
    whole = melt(0.05, trunk, skull)
    for r, z in enumerate(np.linspace(0.47, -0.50, 21)):
        spread = np.interp(z, [-0.5, -0.2, 0.15, 0.36, 0.47], [10, 17, 36, 50, 26])
        n = 3 if z < -0.12 else 5
        for a in np.linspace(-spread, spread, n) + (r % 2 - 0.5) * spread / n * 1.4 + rng.uniform(-4, 4, n):
            mid = 1 - abs(a) / (spread * 1.35)
            up = np.array([math.sin(math.radians(a)), math.cos(math.radians(a)), 0])
            q = cast(whole, np.array([0, 0.43, z]), up, 0.45)
            o = slope(whole, q[None])[0]
            long = np.interp(z, [-0.5, -0.25, 0.10, 0.34, 0.47], [0.110, 0.150, 0.225, 0.200, 0.090]) * (0.45 + 0.55 * mid) * rng.uniform(0.72, 1.15)
            back = unit(np.array([0.5 * up[0] + rng.uniform(-0.2, 0.2), 0, -1.0]) * [1, 1, 1] - o * (o @ np.array([0.5 * up[0], 0, -1.0])))
            rise = np.interp(z, [-0.5, 0.0, 0.47], [0.55, 1.0, 0.8]) * (0.30 + 0.70 * mid)
            tuft(part, dark if mid > 0.45 else light, q, back + o * rise, o, long, 0.026 + 0.085 * long, on_trunk, -0.10)


def edges(part):
    """Tufts along the edges where fur ends: the cheeks, the chest and the rump."""
    light = part.atlas.patch(60, 140).fill(FUR)
    tone(light, [[(0, 0), (1, 0), (1, 0.18), (0.5, 0.30), (0, 0.18)]], SHADE)
    pen(light, [[(0.3, 0.2), (0.4, 0.5), (0.48, 0.8)], [(0.7, 0.15), (0.64, 0.45), (0.55, 0.7)]], 5, INK)
    for m in (-1, 1):
        for k, a in enumerate(np.linspace(68, 158, 7)):
            up = np.array([m * math.sin(math.radians(a)), math.cos(math.radians(a)), 0])
            q = cast(skull, np.array([0, 0.45, 0.455 + 0.02 * (k % 2)]), up, 0.3)
            o = slope(skull, q[None])[0]
            tuft(part, light, q, np.array([0, -0.10, -1]) + o * 0.42, o, 0.085 + 0.02 * (k % 2), 0.024, "head", 0.1)
        for z, y, long in ((0.30, 0.31, 0.07), (0.24, 0.29, 0.08), (0.08, 0.27, 0.06), (0.00, 0.26, 0.055), (-0.09, 0.255, 0.06)):
            q = cast(trunk, np.array([0, 0.40, z]), unit(np.array([m * 0.12, y - 0.40, 0])), 0.4)
            o = slope(trunk, q[None])[0]
            tuft(part, light, q, np.array([m * 0.25, -0.35, -1]) + o * 0.35, o, long, 0.022, on_trunk, 0.1)
    flanks(part, light)


def flanks(part, light):
    """Locks where the coat turns from dark to pale: over the shoulder blade, along the ribs, round the haunch."""
    dark = part.atlas.patch(60, 140).fill(FUR)
    wash(dark, np.ones((dark.h, dark.w)), BACK_FUR)
    tone(dark, [[(0, 0), (1, 0), (1, 0.18), (0.5, 0.30), (0, 0.18)]], SHADE)
    pen(dark, [[(0.3, 0.2), (0.4, 0.5), (0.48, 0.8)], [(0.7, 0.15), (0.64, 0.45), (0.55, 0.7)]], 5, INK)
    rng = np.random.default_rng(12)
    for m in (-1, 1):
        for r, (a0, n) in enumerate(((58, 15), (78, 13), (97, 9))):
            for z in np.linspace(0.33, -0.44, n) + rng.uniform(-0.018, 0.018, n):
                a = a0 + rng.uniform(-7, 7)
                up = np.array([m * math.sin(math.radians(a)), math.cos(math.radians(a)), 0])
                q = cast(trunk, np.array([0, 0.43, z]), up, 0.45)
                o = slope(trunk, q[None])[0]
                way = np.array([0, -0.42, -1.0])
                tuft(part, dark if r == 0 or (r == 1 and rng.random() < 0.5) else light, q, way - o * (way @ o) + o * 0.20, o, rng.uniform(0.075, 0.125), 0.030, on_trunk, 0.06, 0.36, 4)


def head(part):
    z = np.concatenate([[0.30, 0.33], np.linspace(0.36, 0.77, 34), [0.785, 0.797, 0.806, 0.810]])
    line = np.stack([z * 0, np.interp(z, [0.3, 0.46, 0.55, 0.735, 0.81], [0.47, 0.470, 0.446, 0.404, 0.412]), z], 1)
    q = skin(skull, line, around(45), far=0.3)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    # The roof of the mouth is flat.
    roof = np.interp(q[..., 2], [0.46, 0.52, 0.70, 0.78], [0.33, 0.385, 0.366, 0.385])
    q[..., 1] = np.maximum(q[..., 1], roof)
    p = part.atlas.patch(700, 760).fill(FUR)
    at = over(q, p.w, p.h)
    side = np.abs(at[..., 0])
    ang = np.arctan2(side, at[..., 1] - 0.42)
    hollows(p, q, skull, SHADE, reach=0.020, at=0.56)
    snout = at[..., 2] - (0.690 - 0.115 * smooth(0.9, 2.0, ang) - 0.028 * teeth_of(ang / math.pi, 13))
    dyed(p, edge(snout), BARE)
    fringe(p, snout, 0.003)
    wash(p, edge(at[..., 2] - 0.772 - 0.1 * (0.40 - at[..., 1])), (0.80, 0.62, 0.64))
    mouth = edge(np.interp(at[..., 2], [0.46, 0.52, 0.70, 0.78], [0.33, 0.385, 0.366, 0.385]) + 0.0025 - at[..., 1], 0.001) * edge(at[..., 2] - 0.50) * edge(0.765 - at[..., 2])
    dyed(p, mouth, GUM)
    # Lines are drawn where they belong on the head, then found on the picture.
    spots = []
    for m in (-1, 1):
        spots += [
            [(m * 0.075, 0.545, 0.560), (m * 0.088, 0.538, 0.530), (m * 0.098, 0.520, 0.500)],
            [(m * 0.05, 0.478, 0.625), (m * 0.045, 0.462, 0.660), (m * 0.036, 0.450, 0.690)],
            [(m * 0.06, 0.462, 0.620), (m * 0.055, 0.444, 0.660), (m * 0.046, 0.432, 0.690)],
            [(m * 0.06, 0.392, 0.600), (m * 0.055, 0.388, 0.660), (m * 0.045, 0.388, 0.715)],
            [(m * 0.010, 0.410, 0.800), (m * 0.021, 0.414, 0.796), (m * 0.022, 0.404, 0.792)],
        ]
    spots.append([(0, 0.400, 0.806), (0, 0.388, 0.795), (0, 0.374, 0.782)])
    pen(p, [[place(q, s) for s in line_] for line_ in spots], 8, INK)
    saddle(p, at[..., 1] - np.interp(at[..., 2], [0.40, 0.56, 0.70], [0.505, 0.502, 0.452]) + 0.020 * teeth_of(p.grid()[1], 11), 0.0)
    clumps(p, 41, 0.14, 0.50, ((0.18, 0.42), (0.58, 0.82)), 5, 0.9)
    part.grid(q, p, "head", away=line)
    thin(part, skull)

    z = np.concatenate([np.linspace(0.46, 0.715, 18), [0.724, 0.730]])
    line = np.stack([z * 0, np.interp(z, [0.46, 0.70, 0.73], [0.385, 0.342, 0.342]), z], 1)
    q = skin(chin, line, around(25), far=0.2)
    q[-1] = q[-1].mean(0)
    top = np.interp(z, [0.46, 0.60, 0.73], [0.395, 0.372, 0.354])[:, None]
    q[..., 1] = np.minimum(q[..., 1], top)
    p = part.atlas.patch(300, 320).fill(BARE)
    at = over(q, p.w, p.h)
    dyed(p, edge(0.56 + 0.03 * teeth_of(p.grid()[0], 11) - at[..., 2]), FUR)
    wash(p, edge(0.350 - at[..., 1] - 0.0 * at[..., 2]), SHADE)
    dyed(p, edge(at[..., 1] - np.interp(at[..., 2], [0.46, 0.60, 0.73], [0.395, 0.372, 0.354]) + 0.002, 0.001), GUM)
    part.grid(q, p, "jaw", away=line)
    # The tongue, and the teeth it is feared for.
    t = part.atlas.patch(60, 80).fill("#a05358")
    part.tube([(0, 0.372, 0.52), (0, 0.376, 0.58), (0, 0.366, 0.64), (0, 0.357, 0.685)], [0.018, 0.022, 0.020, 0.008], t, "jaw", sides=9, up=(0, 1, 0), flat=0.45)
    c = part.atlas.patch(40, 90).fill(TOOTH)
    c.shade(lambda u, v: 1.12 - 0.42 * (v < 0.22) - 0.10 * (u > 0.6))
    for m in (-1, 1):
        s = np.linspace(0, 1, 6)[:, None]
        r = 0.0125 * np.array([0.95, 1, 1, 0.92, 0.72, 0.18])
        part.tube(np.array([m * 0.0125, 0.392, 0.752]) + np.array([m * 0.002, -0.074, 0.004]) * s + [0, 0, -0.020] * s**2, r, c, "head", sides=8, flat=0.75)
        part.tube(np.array([m * 0.0105, 0.340, 0.704]) + np.array([0, 0.052, 0.016]) * s + [0, 0, -0.010] * s**2, r * 0.82, c, "jaw", sides=8, flat=0.75)
        for z_, y in ((0.60, 0.384), (0.635, 0.380), (0.67, 0.376)):
            part.tube([(m * 0.036, y, z_), (m * 0.036, y - 0.012, z_), (m * 0.035, y - 0.022, z_)], [0.008, 0.007, 0.001], c, "head", sides=6)
    hair = part.atlas.patch(20, 20).fill("#1f1a1a")
    for m in (-1, 1):
        for k, (y, w) in enumerate(((0.36, 0.10), (0.10, 0.02), (-0.16, -0.08))):
            s = np.linspace(0, 1, 7)[:, None]
            a = np.array([m * 0.052, 0.398 - k * 0.008, 0.735 - k * 0.012])
            part.tube(a + np.array([m * 0.17, y * 0.17, -0.03 - k * 0.02]) * s + np.array([0, -0.045, -0.02]) * s**2, 0.0026 * (1 - 0.7 * s[:, 0]), hair, "head", sides=4)
            part.chunks[-1][5] = 0.0


def place(net, at):
    """Where on a net's picture a point of the scene is nearest."""
    rows, cols, _ = net.shape
    i = np.linalg.norm(net - np.array(at), axis=-1).argmin()
    r, c = divmod(int(i), cols)
    best, where = 9, (c / (cols - 1), r / (rows - 1))
    for fr in np.linspace(-1, 1, 9):
        for fc in np.linspace(-1, 1, 9):
            rr, cc = np.clip(r + fr, 0, rows - 1.001), np.clip(c + fc, 0, cols - 1.001)
            r0, c0 = int(rr), int(cc)
            a, b = rr - r0, cc - c0
            x = (net[r0, c0] * (1 - b) + net[r0, c0 + 1] * b) * (1 - a) + (net[r0 + 1, c0] * (1 - b) + net[r0 + 1, c0 + 1] * b) * a
            d = np.linalg.norm(x - at)
            if d < best:
                best, where = d, (cc / (cols - 1), rr / (rows - 1))
    return where


def ears(part):
    """Round dishes; one of them has lost a fight."""
    inside, outside = part.atlas.patch(260, 200).fill(BARE), part.atlas.patch(160, 80).fill((0, 165))
    # In shadow at the root, which lies low.
    tone(inside, [[(u, 0.0) for u in (0, 1)] + [(u, 0.30 + 0.62 * abs(2 * u - 1) ** 3) for u in np.linspace(1, 0, 40)]], (0.62, 0.48, 0.52))
    pen(inside, [[(u, 0.4), (u + 0.01, 0.62), (u - 0.005, 0.86)] for u in (0.16, 0.25, 0.34)], 4, INK)
    a = np.linspace(-math.pi, math.pi, 33)
    for m in (-1, 1):
        face = unit(np.array([m * 0.62, 0.10, 0.80]))
        up = unit(np.array([m * 0.42, 1.0, -0.18]) - face * (np.array([m * 0.42, 1.0, -0.18]) @ face))
        right = np.cross(up, face)
        big = 0.098 * (1 + 0.10 * np.cos(a))
        if m > 0:
            big = big * (1 - 0.42 * np.clip(1 - np.abs(a - 0.55) / 0.20, 0, 1) - 0.20 * np.clip(1 - np.abs(a + 0.7) / 0.13, 0, 1))
        at = np.array([m * 0.108, 0.590, 0.425])
        rim = right * np.sin(a)[:, None] + up * np.cos(a)[:, None] * 1.08
        dish = lambda deep: np.stack([at + rim * (big * r)[:, None] - face * deep * (1 - r**2) for r in np.linspace(0, 1, 7)])
        part.grid(dish(0.030), inside, "head", away=at - face)
        part.chunks[-1][5] = 0.0
        part.grid(dish(0.052), outside, "head", away=at + face)


def limb(points, radii, more=()):
    return melt(0.03, *(bar(a, b, r, s) for a, b, r, s in zip(points[:-1], points[1:], radii[:-1], radii[1:])), *more)


def leg(part, end):
    line = FRONT if end == "F" else BACK
    a, b, c = line
    if end == "F":
        solid = limb(
            [a, b, c],
            [0.074, 0.040, 0.024],
            [
                ball(a + [0.008, -0.020, 0.012], (0.062, 0.098, 0.074)),
                ball(a * 0.45 + b * 0.55 + [0.008, 0.010, -0.030], (0.036, 0.070, 0.036)),  # behind the upper arm
                ball(b + [0.004, 0.006, -0.036], (0.022, 0.024, 0.026)),  # the elbow stands out behind
                ball(b * 0.72 + c * 0.28 + [0.006, 0, 0.012], (0.036, 0.055, 0.036)),
            ],
        )
    else:
        solid = limb(
            [a, b, c],
            [0.090, 0.050, 0.021],
            [
                ball(a + [0.026, -0.010, -0.018], (0.074, 0.132, 0.118)),  # the ham
                ball(a * 0.5 + b * 0.5 + [0.022, 0.000, 0.045], (0.056, 0.085, 0.058)),  # before it the thigh
                ball(b + [0.006, 0.004, 0.030], (0.030, 0.034, 0.028)),  # the knee
                ball(b * 0.62 + c * 0.38 + [0.004, 0.006, 0.004], (0.036, 0.040, 0.066)),  # the calf
                ball(c + [0, 0.012, -0.018], (0.018, 0.024, 0.020)),  # the heel
            ],
        )

    def near(p):
        k0 = smooth(a[1] + 0.02, a[1] - 0.10, p[:, 1])
        k1 = smooth(b[1] + 0.045, b[1] - 0.030, p[:, 1])
        k2 = smooth(c[1] + 0.022, c[1] - 0.010, p[:, 1])
        return {"body" if end == "F" else "rump": 1 - k0, f"leg{end}L": k0 * (1 - k1), f"shin{end}L": k1 * (1 - k2), f"paw{end}L": k2}

    path = bent([a + [0, 0.12, 0.0], a, a * 0.45 + b * 0.55, b, b * 0.5 + c * 0.5, c, c + [0, -0.03, 0.012]], 30)
    # Cut level all the way down: across its bends, rows would run into each other.
    s = around(25)
    y = np.linspace(a[1] + 0.13, c[1] - 0.02, 34)
    middle = np.stack([np.interp(y, path[::-1, 1], path[::-1, k]) for k in range(3)], 1)
    path = np.stack([middle[:, 0], y, middle[:, 2]], 1)
    q = cast(solid, path[:, None], np.broadcast_to(np.stack([-np.sin(s), s * 0, np.cos(s)], -1), (len(y), 25, 3)), 0.32)
    p = part.atlas.patch(420, 520).fill(FUR)
    at, (u, _) = over(q, p.w, p.h), p.grid()
    hollows(p, q, solid, SHADE, reach=0.03, at=0.46)
    # The fur ends in points above the bare shank.
    bare = (0.115 if end == "F" else 0.150) - 0.032 * teeth_of(u, 9)
    dyed(p, edge(bare - at[..., 1]), BARE)
    fringe(p, bare - at[..., 1], 0.004)
    clumps(p, 31 + (end == "B"), 0.22, 0.62, ((0.02, 0.98),), 5, 2.1)
    part.grid(q, p, near, away=path)
    # Longer fur hangs from its hind edge and over the bare shank.
    lock, under = (part.atlas.patch(60, 140).fill(FUR) for _ in range(2))
    for patch in (lock, under):
        tone(patch, [[(0, 0), (1, 0), (1, 0.18), (0.5, 0.30), (0, 0.18)]], SHADE)
        pen(patch, [[(0.3, 0.2), (0.4, 0.5), (0.48, 0.8)], [(0.7, 0.15), (0.64, 0.45), (0.55, 0.7)]], 5, INK)
    wash(under, np.ones((under.h, under.w)), BACK_FUR)
    rng = np.random.default_rng(7 + (end == "B"))
    hem = 0.140 if end == "F" else 0.175
    rows = [(hem + 0.012, g, 0.052) for g in np.linspace(-2.9, 2.6, 8)] + [(y_, g, 0.075) for y_ in np.linspace(hem + 0.06, a[1] + 0.02, 5) for g in (2.45, 2.95, -2.75)]
    for y_, g, long in rows:
        g, y_ = g + rng.uniform(-0.2, 0.2), y_ + rng.uniform(-0.012, 0.012)
        start = np.array([np.interp(y_, y[::-1], middle[::-1, 0]), y_, np.interp(y_, y[::-1], middle[::-1, 2])])
        s_ = cast(solid, start, np.array([math.sin(g), 0, math.cos(g)]), 0.32)
        o = slope(solid, s_[None])[0]
        way = np.array([0, -1.0, -0.55])
        tuft(part, under if rng.random() < 0.4 else lock, s_, way - o * (way @ o) + o * 0.30, o, long * rng.uniform(0.75, 1.25), 0.026, near, 0.05, sides=4)

    toe = np.array([c[0], 0, c[2]]) + (np.array([0.004, 0, 0.055]) if end == "F" else np.array([0.004, 0, 0.115]))
    foot = melt(
        0.02,
        bar(c + [0, 0.02, 0], c + [0, -0.030, 0.006], 0.018, 0.028),
        bar(np.array([c[0], 0.036, c[2] + 0.004]), toe + [0, 0.030, 0], 0.027, 0.031),
        *(ball(toe + [k * 0.024, 0.026, 0.006 - abs(k) * 0.006], (0.018, 0.020, 0.022)) for k in (-1.4, -0.5, 0.5, 1.4)),
    )
    path = bent([c + [0, 0.025, 0], c + [0, -0.015, 0.002], np.array([c[0], 0.034, c[2] + 0.028]), toe + [0, 0.028, -0.01], toe + [0, 0.025, 0.026]], 18)
    q = skin(foot, path, around(21), up=(0, 0.3, 1), far=0.15)
    q[-1] = q[-1].mean(0)
    q[..., 1] = np.maximum(q[..., 1], 0.001)
    p = part.atlas.patch(260, 220).fill(BARE)
    hollows(p, q, foot, SHADE, reach=0.016, at=0.6)
    pen(p, [[(0.5 + k * 0.07, 0.45), (0.5 + k * 0.10, 0.62), (0.5 + k * 0.12, 0.8)] for k in (-1, 0, 1)], 4, INK)
    paw = f"paw{end}L"
    part.grid(q, p, near, away=path)
    thin(part, foot)
    f, n = part.atlas.patch(60, 100).fill(BARE), part.atlas.patch(24, 60).fill(CLAW)
    pen(f, [[(0.25, v), (0.5, v + 0.02), (0.75, v)] for v in (0.40, 0.48)], 4, INK)
    for k in (-1.4, -0.5, 0.5, 1.4):
        fan = k * 0.26
        way = np.array([math.sin(fan), 0, math.cos(fan)])
        root = toe + [k * 0.024, 0.026, 0.002 - abs(k) * 0.006]
        long = 0.062 - abs(k) * 0.006
        tt = np.linspace(0, 1, 7)
        line_ = np.stack([root + way * long * t + [0, 0.012 * math.sin(t * math.pi) - 0.010 * t, 0] for t in tt])
        part.tube(line_, 0.0155 * np.array([1, 0.95, 0.95, 1.05, 1.0, 0.85, 0.6]), f, paw, sides=8, up=(0, 1, 0))
        claw(part, n, line_[-2] + [0, 0.004, 0], way, (0, 1, 0), 0.046, 0.0095, paw)


def tail(part):
    t = np.linspace(0, 1, 60)
    r = curve([0, 0.05, 0.12, 0.45, 0.85, 1], [0.085, 0.066, 0.047, 0.034, 0.018, 0.005])(t)
    p = part.atlas.patch(150, 1100).fill(BARE)
    # Rings all the way, and what fights have left.
    for k in range(46):
        v = 0.10 + k * 0.0192
        tone(p, [[(0, v), (1, v), (1, v + 0.0035), (0, v + 0.0035)]], (0.80, 0.72, 0.74))
    tone(p, [[(0.62, 0), (0.98, 0), (0.98, 1), (0.62, 1)]], (0.80, 0.70, 0.73))
    for u, v in ((0.2, 0.24), (0.35, 0.41), (0.12, 0.55), (0.30, 0.68)):
        p.poly([(u, v), (u + 0.13, v - 0.008), (u + 0.17, v + 0.012), (u + 0.10, v + 0.020), (u + 0.03, v + 0.016)], (0, 236))
        pen(p, [[(u - 0.03, v + 0.004), (u + 0.08, v + 0.008), (u + 0.2, v)]], 5, INK)
    u, v = p.grid()
    furry = 0.105 + 0.035 * teeth_of(u, 6) - v
    dyed(p, edge(furry, 0.002), FUR)
    fringe(p, furry, 0.004)
    fur = part.atlas.patch(60, 60).fill(FUR)

    def near(q):
        i = np.linalg.norm(q[:, None] - TAIL[None], axis=-1).argmin(1).astype(float)
        k = [smooth(j - 5, j + 5, i) for j in JOINTS]
        return {"rump": 1 - k[0], "tail1": k[0] * (1 - k[1]), "tail2": k[1] * (1 - k[2]), "tail3": k[2]}

    part.tube(TAIL, r, p, near, sides=12, up=(0, 1, 0.01))
    for a in np.linspace(0, math.tau, 11, endpoint=False):
        o = np.array([math.cos(a), math.sin(a), 0])
        tuft(part, fur, TAIL[3] + o * 0.052, np.array([0, -0.45, -1]) + o * 0.12, o, 0.10, 0.024, near, 0.05)


def eyes(shut=False):
    part = Part(Atlas(512, 256))
    p = part.atlas.patch(240, 240)
    if shut:
        p.fill((1, 150))
        pen(p, [[(0.30, 0.50), (0.5, 0.58), (0.70, 0.50)]], 14, INK)
    else:
        p.fill("#6e1f1d")
        p.dot(0.5, 0.5, 0.105, "#9c2f26", 2)
        p.dot(0.5, 0.5, 0.052, "#1c0c0c", 2)
        p.dot(0.465, 0.42, 0.024, "#f3d9c4", 2)
        tone(p, [[(0, 0), (1, 0), (1, 0.33), (0.5, 0.39), (0, 0.33)]], (0.35, 0.3, 0.3))
    for m in (-1, 1):
        q = cast(skull, np.array([0, 0.470, 0.545]), unit(np.array([m * 0.80, 0.36, 0.42])), 0.3)
        out = unit(np.array([m * 0.80, 0.34, 0.50]))
        right = unit(np.cross([0, 1, 0], out))
        part.blob(q - out * 0.010, (0.031, 0.028, 0.026), p, "head", axes=[right, np.cross(out, right), out], n=12)
    return part


def body():
    part = Part(Atlas(2048, 1024, 24))
    body_net(part)
    head(part)
    ears(part)
    m = part.mark()
    for end in "FB":
        leg(part, end)
    for chunk in list(part.chunks[m:]):
        flat, n, st, faces, w, line = chunk
        k = np.array([-1, 1, 1])
        part.chunks.append([flat * k, n * k, st, faces[:, ::-1], other(w), line])
    tail(part)
    edges(part)
    return part


def other(w):
    """The weights of the right side's twin."""
    name = lambda n: re.sub(r"L(\d?)$", r"R\1", n)
    if isinstance(w, str):
        return name(w)
    return lambda p: {name(n): k for n, k in w(p * np.array([-1, 1, 1])).items()}


def make(name):
    from pack import Entry

    if name == "body":
        return Entry(name, body(), DYES, kind="monster")
    if name.startswith("outfit"):
        import vermin

        return {"plain": vermin.plain, "mossback": vermin.mossback, "jarred": vermin.jarred}[name.partition(":")[2]]()
    return Entry(name, eyes(name.endswith(":shut")), DYES, face=True)
