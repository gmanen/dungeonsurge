"""Hair: locks that run over the scalp from the crown and fall free. Red is the hair's colour, green the ribbon's."""

import math

import numpy as np

from body import CHIN, HEAD_Z, angles, head_point
from mesh import Atlas, Part, curve, smooth, spline, unit

DEG = math.pi / 180

# How far down the hair grows, by the angle from the face, in degrees.
hairline = curve([0, 25, 48, 66, 80, 96, 112, 140, 180], [0.186, 0.184, 0.172, 0.14, 0.118, 0.112, 0.07, 0.035, 0.028])


def scalp(a, h, out):
    """A place over the head: angle in degrees (0 front, 90 its left), height over the chin, distance off it."""
    a, h, out = (np.asarray(v, float) for v in (a, h, out))
    p = head_point(a * DEG, np.clip(h, 0.085, 0.2365), out)
    p[..., 1] = h + CHIN + np.where(h > 0.2, out * smooth(0.2, 0.237, h), 0)
    return p


class Hair:
    def __init__(self, name, seed=1, round=0.55):
        self.name, self.round = name, round
        self.part = Part(Atlas(1024, 512))
        self.rng = np.random.default_rng(seed)
        self.skins = [self._skin(k) for k in range(4)]
        self.cap_skin = self._skin(0, plain=True)
        self.bones, self.springs = {}, []

    def _skin(self, k, plain=False):
        """Strands from root to tip: dark at the root, a band of light, a lighter tip."""
        p = self.part.atlas.patch(190, 480).fill((0, 200))
        rng = np.random.default_rng(40 + k)
        for _ in range(12):
            u = rng.uniform(0, 1)
            sway = rng.uniform(-0.05, 0.05)
            v0, v1 = sorted(rng.uniform(-0.1, 1.1, 2))
            shade = int(rng.choice([160, 172, 182, 210]))
            p.line([(u + sway * t * t, v0 + (v1 - v0) * t) for t in np.linspace(0, 1, 9)], rng.uniform(0.006, 0.022), (0, shade))
        p.soften(1.6)
        band = [0.30, 0.36, 0.27, 0.42][k]

        def light(u, v):
            base = 0.78 + 0.22 * smooth(0.0, 0.34, v) + 0.08 * smooth(0.55, 1, v)
            teeth = 0.022 * np.sin(u * 40 + k) + 0.014 * np.sin(u * 87 + 2 * k)
            # A drawn band with an edge, toothed like a comb, widest in the middle of the lock.
            half = 0.05 * np.clip(1.15 - np.abs(u % 0.5 - 0.25) * 4.2, 0, 1) + 0.006
            shine = smooth(1.25, 0.85, np.abs(v - band - teeth) / half)
            return base + (0 if plain else 0.11) * shine

        return p.shade(light)

    def cap(self, off=0.005, line=hairline, lift=0.0):
        a = angles(61)
        top = 0.2368
        t = np.linspace(0, 1, 15)[:, None]
        low = line(np.abs(a) / DEG)[None]
        h = top + (low - top) * t**0.8
        o = off * (1 - 0.75 * t**6) + lift * np.sin(np.pi * t)
        p = scalp(np.repeat(a[None] / DEG, 15, 0), h, np.repeat(o, 61, 1))
        self.part.grid(p, self.cap_skin, "head", (0, 0, 1, 0.9), away=(0, CHIN + 0.12, HEAD_Z))
        return self

    def lock(self, path, width, tip=0.06, root=0.55, thick=0.36, weights="head", skin=None, n=12, belly=0.35, uv=None, raw=False, sides=8):
        """One lock along control points (angle, height, off), or plain points when `raw`. `width` is its half width."""
        pts = np.asarray(path, float)
        if not raw:
            # Splined in angles, so that it hugs the head between its points.
            fine = spline(pts * [1 / 90, 10, 20], n * 3) / [1 / 90, 10, 20]
            p = spline(scalp(fine[:, 0], fine[:, 1], np.maximum(fine[:, 2], 0.002)), n)
        else:
            p = spline(pts, n)
        s = np.linspace(0, 1, n)
        w = np.where(s < belly, root + (1 - root) * np.sin(s / belly * np.pi / 2), 1 - (1 - tip) * np.clip((s - belly) / (1 - belly), 0, 1) ** 1.7)
        axis = np.stack([p[:, 0] * 0, np.maximum(p[:, 1] - 0.03, 0) * 0 + np.minimum(p[:, 1], CHIN + 0.13), p[:, 0] * 0 + HEAD_Z - 0.004], 1)
        out = unit(p - axis)
        k = int(self.rng.integers(4)) if skin is None else skin
        self.part.tube(p, w * width, self.skins[k], weights, uv or (0, 0.01, 1, 0.99), sides=sides, up=out, flat=thick)
        if self.round:
            # Light falls on the hair as on one big shape, not lock by lock.
            chunk = self.part.chunks[-1]
            whole = unit((chunk[0] - [0, CHIN + 0.12, HEAD_Z]) / np.array([0.1, 0.125, 0.115]) ** 2)
            chunk[1] = unit(chunk[1] * (1 - self.round) + whole * self.round)
        return p

    def chain(self, name, points, **spring):
        """Bones along points, that swing. Returns weights for what hangs on them."""
        names = [f"{self.name}:{name}{i}" for i in range(len(points))]
        for i, (n, at) in enumerate(zip(names, points)):
            self.bones[n] = ("head" if i == 0 else names[i - 1], tuple(map(float, at)))
        self.springs.append({"joints": names, **spring})
        pts = np.asarray(points, float)
        seg = np.diff(pts, axis=0)
        length = np.linalg.norm(seg, axis=1)

        def along(p):
            """How far down the chain a point is, in joints."""
            best, at = np.full(len(p), 1e9), np.zeros(len(p))
            for i, (a, d, l) in enumerate(zip(pts, seg, length)):
                t = np.clip((p - a) @ d / l**2, 0 if i else -1, 1)
                gap = np.linalg.norm(p - a - np.maximum(t, 0)[:, None] * d, axis=1)
                near = gap < best
                best, at = np.where(near, gap, best), np.where(near, i + t, at)
            return at

        def weights(p):
            u = along(p)
            out = {"head": np.clip(-u * 2, 0, 1)}
            last = len(names) - 2  # the last joint only marks the end
            u = np.clip(u - 0.5, 0, last)
            for i in range(last + 1):
                out[names[i]] = np.clip(1 - np.abs(u - i), 0, 1) * (1 - out["head"])
            return out

        return weights


def jitter(rng, *spread):
    return [rng.uniform(-s, s) for s in spread]


def tousled():
    """Short, layered, falling over the forehead, with tips that flick out."""
    h = Hair("hair:tousled", 3).cap()
    r = h.rng
    # The nape and the back, from low to high.
    for a in np.linspace(108, 252, 9):
        d, e, _ = jitter(r, 5, 0.008, 0)
        h.lock([(a * 0.9 + 18, 0.17, 0.006), (a + d, 0.10, 0.013), (a + d, 0.045, 0.012), (a + d * 1.8, 0.012 + e, 0.02)], 0.021)
    for a in np.linspace(96, 264, 9):
        d, e, _ = jitter(r, 7, 0.01, 0)
        h.lock([(a * 0.86 + 25, 0.215, 0.008), (a, 0.165, 0.019), (a + d, 0.10, 0.02), (a + d * 2, 0.056 + e, 0.036)], 0.025)
    # Over the ears.
    for m in (-1, 1):
        for a, end, w in ((66, 0.082, 0.015), (78, 0.074, 0.018), (92, 0.078, 0.019), (106, 0.062, 0.02)):
            h.lock([(m * a * 0.8, 0.212, 0.007), (m * a, 0.165, 0.016), (m * (a + 2), 0.118, 0.017), (m * (a + 5 + 3 * m), end, 0.021)], w)
    # The crown, swept to its left from a parting.
    for a in np.linspace(60, 300, 11):
        d, e, _ = jitter(r, 8, 0.012, 0)
        h.lock([(a - 12, 0.234, 0.006), (a, 0.212, 0.021), (a + d + 6, 0.17, 0.028), (a + d * 2 + 14, 0.128 + e, 0.043)], 0.027)
    # The fringe: locks from the parting, long to one side.
    part = -14
    for a, end, w, bend in ((-60, 0.098, 0.018, -5), (-45, 0.112, 0.018, -7), (-31, 0.122, 0.017, -9), (-17, 0.13, 0.014, -6), (0, 0.118, 0.018, 9), (14, 0.112, 0.019, 11), (29, 0.108, 0.019, 11), (45, 0.1, 0.019, 9), (59, 0.092, 0.018, 7)):
        top = part + (a - part) * 0.45
        h.lock([(top, 0.228, 0.008), (part + (a - part) * 0.8, 0.205, 0.024), (a, 0.166, 0.024), (a + bend, end + 0.009, 0.014)], w * 1.08, tip=0.03, belly=0.45)
    # Loose tips on top.
    top = CHIN + 0.236
    for x, z, dx, dy, dz in ((0.004, 0.02, 0.03, 0.034, 0.022), (0.02, -0.015, 0.036, 0.022, -0.02), (-0.018, -0.025, -0.03, 0.022, -0.028)):
        h.lock([(x, top - 0.004, z), (x + dx * 0.3, top + dy * 0.8, z + dz * 0.3), (x + dx, top + dy, z + dz), (x + dx * 1.7, top + dy * 0.55, z + dz * 1.5)], 0.0085, raw=True, tip=0.03, n=9)
    return h


def spiky():
    """Thick clumps that stand off the head and point back and out; a heavy fringe swept to one side."""
    h = Hair("hair:spiky", 21).cap(0.008)
    r = h.rng
    # The nape: short, turned out over the collar.
    for a in np.linspace(118, 242, 6):
        d, e, _ = jitter(r, 4, 0.006, 0)
        h.lock([(a * 0.9 + 18, 0.15, 0.01), (a, 0.09, 0.018), (a + d, 0.045, 0.02), (a + d * 2, 0.012 + e, 0.038)], 0.03, tip=0.02, belly=0.4, thick=0.42)
    # Behind the ears and round the back: broad clumps with their tips kicked out.
    for i, a in enumerate(np.linspace(116, 244, 6)):
        d, e, _ = jitter(r, 5, 0.008, 0)
        h.lock([(a * 0.86 + 25, 0.21, 0.014), (a, 0.165, 0.03), (a + d, 0.115, 0.034), (a + d * 2, 0.074 + e + 0.012 * (i % 2), 0.066)], 0.036, tip=0.02, belly=0.42, thick=0.46)
    # In front of the ears, leaving them free.
    for m in (-1, 1):
        h.lock([(m * 48, 0.214, 0.012), (m * 62, 0.17, 0.024), (m * 66, 0.12, 0.018), (m * 64, 0.062, 0.016)], 0.019, tip=0.02, belly=0.4, thick=0.42, n=14)
        h.lock([(m * 66, 0.214, 0.012), (m * 86, 0.182, 0.032), (m * 98, 0.156, 0.038), (m * 114, 0.132, 0.064)], 0.028, tip=0.02, belly=0.42, thick=0.44)
    # The crown, in two rings from one whorl: the lower lies out over the back, the upper stands up at its tips.
    for i, a in enumerate(np.linspace(72, 288, 8)):
        d, e, _ = jitter(r, 5, 0.006, 0)
        h.lock([(a - 14, 0.2362, 0.01), (a - 4, 0.216, 0.034), (a, 0.178, 0.046), (a + d, 0.146 + e + 0.014 * (i % 2), 0.088)], 0.037, tip=0.015, belly=0.45, thick=0.46, n=14)
    for i, a in enumerate(np.linspace(40, 320, 8)):
        d, e, _ = jitter(r, 6, 0.005, 0)
        h.lock([(a - 16, 0.2365, 0.008), (a - 4, 0.232, 0.03), (a, 0.212, 0.054), (a + d, 0.2 + e, 0.094 + 0.014 * (i % 2))], 0.034, tip=0.015, belly=0.45, thick=0.5, n=14)
    # One more over the parting, or the crown would have a dip in front.
    h.lock([(170, 0.234, 0.012), (60, 0.2368, 0.022), (14, 0.228, 0.032), (-16, 0.186, 0.044)], 0.025, tip=0.012, root=0.4, belly=0.38, thick=0.4, n=14)
    # The fringe, from a parting on his right: five clumps, the longest between the eyes.
    part = 26
    for a, end, w, bend, off in ((-56, 0.108, 0.021, -8, 0.018), (-36, 0.116, 0.024, -9, 0.02), (-14, 0.108, 0.025, -10, 0.022), (8, 0.124, 0.02, -7, 0.024), (40, 0.118, 0.024, 10, 0.02), (58, 0.106, 0.02, 9, 0.018)):
        start = part + (a - part) * 0.35
        h.lock([(start, 0.23, 0.012), (part + (a - part) * 0.72, 0.21, 0.036), (a, 0.168, 0.036), (a + bend, end, off)], w, tip=0.015, belly=0.42, thick=0.44, n=15)
    return h


def ponytail():
    """Drawn back and tied high; the fringe parted, long locks before the ears."""
    h = Hair("hair:ponytail", 5).cap(0.006)
    r = h.rng
    tie = np.array([0, CHIN + 0.205, -0.118])
    # Drawn back to the tie from all round.
    for a in np.concatenate([np.linspace(30, 172, 11), -np.linspace(30, 172, 11)]):
        low = float(hairline(abs(a)))
        m = 1 if a > 0 else -1
        start = scalp(a, low + 0.004, 0.004)
        mid1 = scalp(a + (180 * m - a) * 0.3, low + (0.2 - low) * 0.42, 0.0125)
        mid2 = scalp(a + (180 * m - a) * 0.68, low + (0.2 - low) * 0.8, 0.0135)
        h.lock([start, mid1, mid2, tie + [m * 0.004, 0, 0.012]], 0.0185, raw=True, tip=0.45, root=0.5, thick=0.3, skin=None)
    for a in (-22, -8, 8, 22):
        h.lock([(a, 0.187, 0.004), (a * 1.2, 0.226, 0.014), (180 - a * 1.5, 0.228, 0.014), (180 - a * 0.6, 0.207, 0.022)], 0.021, tip=0.5, root=0.6, thick=0.32)
    # The tail: a chain of bones with thick locks round it.
    spine = spline([tie, tie + [0, 0.022, -0.045], tie + [0, -0.03, -0.092], tie + [0, -0.14, -0.105], tie + [0, -0.27, -0.09], tie + [0, -0.38, -0.082]], 6)
    w = h.chain("tail", spine, stiff=1.7, gravity=0.45, drag=0.35, radius=0.03)
    for i in range(13):
        a = i / 12 * math.tau * 1.0
        ring = np.array([math.cos(a), 0.4 * math.sin(a), 0.75 * math.sin(a)]) if i else np.zeros(3)
        long = 1 - 0.28 * r.random() * (i > 0)
        pts = spline(spine, 9)
        pts = pts[: max(6, round(9 * long))]
        s = np.linspace(0, 1, len(pts))[:, None]
        spread = 0.012 + 0.03 * np.sin(np.clip(s * 1.25, 0, 1) * np.pi * 0.62)
        flick = np.array([r.uniform(-0.03, 0.03), 0, r.uniform(-0.025, 0.02)]) * s**2
        h.lock(pts + ring * spread + flick, 0.0235, raw=True, weights=w, tip=0.03, root=0.45, belly=0.45, n=16, thick=0.5)
    # The ribbon.
    ribbon = h.part.atlas.patch(120, 60).fill((1, 200)).shade(lambda u, v: 0.8 + 0.3 * np.sin(v * math.pi))
    c = tie + [0, 0.006, -0.012]
    a = np.linspace(0, math.tau, 13)[:-1]
    h.part.tube(np.stack([c[0] + 0.0225 * np.cos(a), c[1] + 0.0225 * np.sin(a) * 0.85, c[2] - 0.0225 * np.sin(a) * 0.5], 1), 0.0085, ribbon, "head", loop=True, up=(0, 0.5, 0.87))
    # The fringe, parted; the locks before the ears hang to the jaw.
    for m in (-1, 1):
        for a, end, wd in ((7, 0.127, 0.013), (17, 0.116, 0.016), (29, 0.107, 0.017), (42, 0.094, 0.017)):
            h.lock([(m * 2 + a * m * 0.3, 0.222, 0.008), (m * a * 0.72, 0.205, 0.022), (m * a, 0.168, 0.023), (m * (a + 8), end + 0.009, 0.013)], wd * 1.1, tip=0.03, belly=0.45)
        h.lock([(m * 40, 0.212, 0.009), (m * 58, 0.165, 0.018), (m * 66, 0.10, 0.014), (m * 67, 0.03, 0.012), (m * 62, -0.022, 0.012)], 0.0145, tip=0.03, n=16)
        h.lock([(m * 52, 0.206, 0.009), (m * 70, 0.155, 0.015), (m * 75, 0.09, 0.012), (m * 78, 0.045, 0.015)], 0.0125, tip=0.03)
    return h


def flowing():
    """Long and loose, down the back, with a soft fringe."""
    h = Hair("hair:flowing", 9).cap(0.007)
    r = h.rng
    # Curtains down the back and the sides, each on a chain.
    for a in np.linspace(96, 264, 9):
        low = 0.03 if 100 < a < 260 else 0.05
        end = -0.13 - 0.2 * math.sin((a - 80) / 200 * math.pi) ** 0.6
        deep = lambda y: 0.03 + 0.03 * smooth(0.02, -0.12, y)
        pts = [scalp(a, y, deep(y)) for y in np.linspace(0.10, end, 5)]
        w = h.chain(f"back{int(a)}:", pts, stiff=2.2, gravity=0.45, drag=0.35, radius=0.022)
        for j, da in enumerate((-9, 1, 10)):
            d, e, _ = jitter(r, 3, 0.03, 0)
            b = a + da
            o = 0.016 + 0.008 * (j == 1)
            h.lock(
                [(b * 0.84 + 29, 0.2355, 0.006), (b, 0.18, 0.02), (b, 0.10, o + 0.006), (b + d, low - 0.05, o + 0.022), (b + d * 1.5, (low - 0.05 + end) / 2, o + 0.038), (b - d, end - 0.03 + e, o + 0.03)],
                0.0245, tip=0.05, root=0.5, belly=0.5, n=22, weights=w, thick=0.34,
            )
    for m in (-1, 1):
        for a, end, wd in ((58, -0.05, 0.016), (71, -0.085, 0.018)):
            p = [scalp(m * a, y, 0.014 + 0.02 * smooth(0.02, -0.1, y)) for y in (0.10, 0.045, 0.0, end)]
            w = h.chain(f"side{m * a}:", p, stiff=2.4, gravity=0.45, drag=0.35, radius=0.015)
            h.lock([(m * a * 0.62, 0.216, 0.009), (m * a * 0.93, 0.17, 0.021), (m * a, 0.10, 0.017), (m * a, 0.0, 0.02), (m * (a - 4), end - 0.02, 0.03)], wd, tip=0.04, n=20, weights=w)
        for a, end, wd in ((5, 0.122, 0.0135), (16, 0.113, 0.0165), (28, 0.108, 0.0175), (41, 0.092, 0.018), (52, 0.066, 0.016)):
            h.lock([(m * 1.5 + m * a * 0.35, 0.225, 0.009), (m * a * 0.8, 0.205, 0.023), (m * a, 0.165, 0.024), (m * (a + 4), end + 0.009, 0.013)], wd * 1.08, tip=0.04, belly=0.5)
    # A band across the crown, in the accent colour.
    band = h.part.atlas.patch(160, 60).fill((1, 200)).shade(lambda u, v: 0.78 + 0.32 * np.sin(v * math.pi))
    t = np.linspace(-1, 1, 30)
    arc = [scalp(90 * np.sign(x), 0.105 + 0.1318 * math.sin((1 - abs(x)) * math.pi / 2), 0.0125 + 0.009 * abs(x)) for x in t]
    arc = np.array(arc)
    arc[:, 2] = HEAD_Z + 0.018 - 0.012 * np.abs(t)
    h.part.tube(arc, 0.0125, band, "head", up=unit(arc - [0, CHIN + 0.12, HEAD_Z + 0.01]), flat=0.3)
    return h


def bob():
    """Cut at the jaw, its ends turned in, the fringe straight."""
    h = Hair("hair:bob", 13).cap(0.007)
    r = h.rng
    for layer, (n, start, end, o) in enumerate(((13, 0.17, 0.0, 0.012), (13, 0.2355, 0.012, 0.022))):
        for a in np.linspace(62, 298, n):
            d, e, _ = jitter(r, 3, 0.006, 0)
            front = 0.018 * smooth(110, 62, a) + 0.018 * smooth(250, 298, a)
            h.lock(
                [(a * 0.88 + 21.6, start, 0.008), (a, 0.165, o + 0.004), (a, 0.095, o + 0.012), (a + d, 0.04, o + 0.018), (a + d, end - front + e, o + 0.002)],
                0.0235, tip=0.3, root=0.55, belly=0.55, n=15, thick=0.36,
            )
    for a, end, wd in ((-50, 0.1, 0.018), (-37, 0.113, 0.018), (-24, 0.119, 0.0175), (-11, 0.122, 0.017), (2, 0.123, 0.017), (15, 0.12, 0.0175), (28, 0.117, 0.0175), (40, 0.11, 0.018), (52, 0.099, 0.018)):
        h.lock([(a * 0.4, 0.23, 0.009), (a * 0.85, 0.207, 0.023), (a, 0.168, 0.025), (a + 2, end + 0.004, 0.013)], wd * 1.05, tip=0.22, belly=0.55)
    return h


STYLES = {"tousled": tousled, "spiky": spiky, "ponytail": ponytail, "flowing": flowing, "bob": bob}
