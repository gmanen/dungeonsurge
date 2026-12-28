"""Hair: locks that run over the scalp from the crown and fall free. Red is the hair's colour, green the ribbon's."""

import math

import numpy as np

from body import CHIN, HEAD_Z, angles, head_point
from heads import head, unbent
from mesh import Atlas, Part, curve, smooth, spline, unit

DEG = math.pi / 180
CLOSE = False  # whether the hair of a head for close-ups is being made: more points, more lines, loose hairs
BAND = 0.36  # where down a lock's picture its shine is painted

# How far down the hair grows, by the angle from the face, in degrees.
hairline = curve([0, 25, 48, 66, 80, 96, 112, 140, 180], [0.186, 0.184, 0.172, 0.14, 0.118, 0.112, 0.07, 0.035, 0.028])


def scalp(a, h, out):
    """A place over the head: angle in degrees (0 front, 90 its left), height over the chin, distance off it."""
    a, h, out = (np.asarray(v, float) for v in (a, h, out))
    p = head_point(a * DEG, np.clip(h, 0.085, 0.2365), out)
    p[..., 1] = h + CHIN + np.where(h > 0.2, out * smooth(0.2, 0.237, h), 0)
    return p


class Hair:
    fine, made = False, ()  # also for fur, which makes its locks without the rest (`fur` in brakk.py)

    def __init__(self, name, seed=1, round=0.55, ring=0.2, cap=0.62):
        # `ring`: how high over the chin the shine runs round the head. `cap`: how light the scalp under the locks is.
        self.name, self.round, self.ring = name, round, ring
        self.part = Part(Atlas(1024, 512))
        self.rng = np.random.default_rng(seed)
        self.skins = [self._skin(k) for k in range(4)]
        self.cap_skin = self._skin(0, plain=cap)
        self.bones, self.springs = {}, []
        self.fine, self.made = False, []  # `drawn`: for near; the locks made so far, for `points`

    def _skin(self, k, plain=None):
        """Strands from root to tip: dark at the root, a lighter tip, and a band that the shader lets shine."""
        p = self.part.atlas.patch(190, 480).fill((0, 200))
        rng = np.random.default_rng(40 + k)
        for shade, wide, count in ((190, 0.12, 4), (206, 0.09, 3), (150, 0.008, 3)):
            for _ in range(count):
                u, sway = rng.uniform(0, 1), rng.uniform(-0.07, 0.07)
                v0 = rng.uniform(-0.1, 0.5)
                v1 = v0 + rng.uniform(0.4, 0.9)
                p.line([(u + sway * t * t, v0 + (v1 - v0) * t) for t in np.linspace(0, 1, 9)], wide * rng.uniform(0.6, 1.2), (0, shade))
        p.soften(1.0)
        p.shade(lambda u, v: (plain or 0.76) + (0 if plain else 1) * (0.24 * smooth(0.0, 0.4, v) + 0.1 * smooth(0.5, 1, v)))
        if plain:
            return p

        def ring(u, v):
            # A drawn band with an edge, toothed like a comb.
            teeth = 0.03 * np.sin(u * 38 + k) + 0.022 * np.sin(u * 83 + 2 * k)
            half = 0.045 + 0.02 * np.sin(u * 25 + 3 * k)
            return smooth(1.15, 0.9, np.abs(v - BAND - teeth) / half)

        return p.shine(ring)

    def planes(self, bases):
        """Quiet pictures for large locks: a shade of its own for each, one dark side, one line into the tip, a clean glint on two."""
        from drawn import pen, tone

        self.skins = []
        for k, base in enumerate(bases):
            p = self.part.atlas.patch(220, 480).fill((0, base))
            p.shade(lambda u, v: 0.84 + 0.16 * smooth(0.0, 0.35, v))
            e = 0.20 + 0.04 * (k % 3)
            tone(p, [[(0, 0), (e * 0.8, 0), (e * 0.6, 0.3), (e * 1.2, 0.62), (e * 2.0, 1), (0, 1)]], (0.70,) * 3)
            a = 0.50 + 0.06 * (k % 3)
            pen(p, [[(a + 0.04, 0.42), (a + 0.05, 0.70), (a - 0.02, 0.99)]], 5, (0.58,) * 3)

            def shine(u, v, k=k):
                if k > 1:
                    return u * 0
                x = np.clip((u - 0.36) / 0.44, 0, 1)
                bow = np.sin(np.pi * x)
                foot = BAND + 0.02 * bow
                for at, long in (((0.48, 0.10), (0.64, 0.16)), ((0.44, 0.15), (0.60, 0.08)))[k]:
                    foot = np.maximum(foot, BAND + long * np.clip(1 - np.abs(u - at) / 0.09, 0, 1) ** 1.6)
                return 0.7 * smooth(0.004, -0.004, BAND - 0.025 * bow - v) * smooth(0.004, -0.004, v - foot) * ((u > 0.36) & (u < 0.80))

            self.skins.append(p.shine(shine))
        return self

    def drawn(self, base=205, step=3, lift=0):
        """
        Pictures for hair that may be seen from near. Light and shade belong to the whole head (`_light`), so the four differ by
        a breath only, and by one step where `lift` makes the first two lighter (over 200 a dye turns pale). A few dark lines gather at the root and in
        the tip and leave the middle calm; each has its piece of the one band of light that runs round the head. Nearly all of a picture is the outer side of its lock.
        """
        from drawn import pen, tone

        self.fine, self.round = True, 1.0
        if CLOSE:
            self.part.atlas.final = 1024
        for chunk in self.part.chunks:
            self._light(chunk)
        self.skins = []
        for k in range(4):
            rng = np.random.default_rng(70 + k)
            p = self.part.atlas.patch(248, 620).fill((0, base - step * k + (lift if k < 2 else 0)))
            p.shade(lambda u, v: 0.86 + 0.14 * smooth(0.0, 0.22, v))
            tone(p, [[(0, 0), (0.05, 0), (0.05, 0.5), (0.10, 0.8), (0.20, 1), (0, 1)]], (0.80,) * 3)
            into = lambda u, v: 0.42 + (u - 0.42) * (1 - 0.35 * v)
            lines = []
            for j, u in enumerate((0.16, 0.32, 0.50, 0.64)[: 4 if CLOSE else 1 + k % 2]):
                u += rng.uniform(-0.03, 0.03)
                if (j + k) % 2:  # from the root
                    v0, v1 = 0.0, rng.uniform(0.20, 0.36)
                else:  # into the tip
                    v0, v1 = rng.uniform(0.52, 0.66), 1.0
                lines.append(([(u, v0), (into(u, (v0 + v1) / 2) + rng.uniform(-0.01, 0.01), (v0 + v1) / 2), (into(u, v1), v1)], rng.uniform(4.0, 6.5)))
            if CLOSE and k in (0, 2):  # one that runs nearly all the way
                lines.append(([(0.24 + 0.3 * (k > 0), 0.10), (0.27 + 0.27 * (k > 0), 0.5), (0.34 + 0.12 * (k > 0), 0.96)], 3.5))
            for way, wide in lines:
                pen(p, [way], wide if CLOSE else wide * 1.5, (0.66,) * 3)

            def shine(u, v, k=k):
                out, long = u * 0, (1.35, 0.85, 0.5, 1.1)[k]  # no two alike, or the band is a row of beads
                for lo, hi in (((0.06, 0.50), (0.60, 0.68)), ((0.12, 0.76),), ((0.38, 0.52),), ((0.08, 0.18), (0.32, 0.58)))[k]:
                    x = np.clip((u - lo) / (hi - lo), 0, 1)
                    bow = np.maximum(np.sin(np.pi * x), 0) ** 0.6
                    comb = np.abs(np.sin((u * 19 + k + 0.5 * np.sin(u * 23 + k)) * np.pi / 2)) ** 0.8 * (0.65 + 0.35 * np.sin(u * 31 + 2 * k))  # drawn out below into teeth, along the hair
                    y = v - BAND
                    out = np.maximum(out, smooth(-0.003, 0.003, y + 0.022 * bow) * smooth(1, 0.8, y / np.maximum((0.012 + 0.040 * comb) * bow * long, 1e-4)) * ((u > lo) & (u < hi)))
                return 0.55 * out

            self.skins.append(p.shine(shine))
        return self

    def _light(self, chunk):
        """Light falls on drawn hair as on one large shape: an egg, and under it, where hair hangs, a round pillar."""
        p = chunk[0]
        low = np.minimum(p[:, 1] - CHIN - 0.10, 0.14)
        egg = np.stack([p[:, 0] / 0.1**2, np.maximum(low, 0) / 0.135**2, (p[:, 2] - HEAD_Z + 0.004) / 0.115**2], 1)
        # A little of each lock is left, so that the edge of the shade goes from lock to lock instead of straight across.
        chunk[1] = unit(unit(egg) + chunk[1] * 0.55)

    def points(self, least=0.013, most=0.060, seed=4, long=0.0):
        """Locks end in two or three uneven points: smaller ones that leave each lock near its end. `long`: fewer, that leave earlier."""
        rng = np.random.default_rng(seed)
        for p, side, top, w, thick, cup, weights, skin, past in list(self.made):
            wide = w.max()
            if not least <= wide <= most:
                continue
            t = np.linspace(0, 1, len(p))
            first = 1 if rng.random() < 0.5 else -1
            for way in (first, -first)[: 2 if CLOSE and wide > 0.018 and not long else 1]:
                a, b = rng.uniform(0.36, 0.48) - long, rng.uniform(0.80, 0.97)
                s = np.linspace(a, b, 11 if CLOSE else 8)
                pick = lambda x: np.stack([np.interp(s, t, x[:, i]) for i in range(3)], 1)
                x = np.linspace(0, 1, len(s))
                out = np.interp(s, t, w) * 0.50 + wide * rng.uniform(0.22, 0.52) * x**2
                q = pick(p) + pick(side) * (way * out)[:, None] + pick(top) * (0.05 * wide)
                self.blade(q, wide * (rng.uniform(0.34, 0.46) + long), raw=True, up=pick(top), weights=weights, skin=skin, n=len(s), root=0.25, belly=0.35, fine=1.5, thick=thick, cup=cup, sides=6 if CLOSE else 5, straight=(np.interp(a, [0, 1], [0.5, 0.8]), 0.99), past=past)
                self.made.pop()
        return self

    def front(self, part_at, line, lo=-66, hi=66, step=7, seed=6):
        """Short hair along the forehead, under the fringe: it grows from further back and leaves the parting to both sides, so that no bare cap shows."""
        rng = np.random.default_rng(seed)
        for i, a in enumerate(np.arange(lo, hi + 1, step)):
            way = 1 if a > part_at else -1
            low = float(line(abs(a)))
            end = low - (0.024 if i % 2 else 0.013) - rng.uniform(0, 0.010)  # still broad where the cap ends
            begin = part_at + (a - part_at) * 0.55
            self.blade([(begin, 0.226, 0.004), (part_at + (a - part_at) * 0.85, 0.206, 0.013), (a, low + 0.006, 0.016), (a + way * rng.uniform(4, 10), end, 0.010)], rng.uniform(0.0125, 0.0165), root=0.6, belly=0.6, fine=1.3, thick=0.3, cup=0.2, n=12, sides=5, skin=3 if i % 2 else 1)
            self.made.pop()
        return self

    def roots(self, line, base, reach=0.034, half=72, seed=8):
        """The bare hairline of hair that is combed back: one clean edge, and behind it the scalp with the hair's first lines. Locks start in it, not at the edge."""
        from drawn import pen

        rng = np.random.default_rng(seed)
        p = self.part.atlas.patch(700, 130).fill((0, base))
        p.shade(lambda u, v: 0.80 + 0.12 * smooth(0.0, 0.7, v))
        lines, u = [], 0.02
        while u < 0.98:
            lean = 0.030 * np.sign(u - 0.5)
            lines.append([(u, rng.uniform(0.80, 0.97)), (u + lean * 0.4, 0.5), (u + lean, 0.0)])
            u += rng.uniform(0.018, 0.060)
        pen(p, lines, 5, (0.70,) * 3)
        a = np.linspace(-half, half, 73)
        t = np.linspace(0, 1, 6)[:, None]
        low = line(np.abs(a))[None]
        out = 0.0004 + 0.0052 * np.sqrt(1 - t)
        self.part.grid(scalp(np.repeat(a[None], 6, 0), low + reach * (1 - t), np.repeat(out, 73, 1)), p, "head", away=(0, CHIN + 0.12, HEAD_Z))
        self.part.chunks[-1][5] = 0.45
        if self.fine:
            self._light(self.part.chunks[-1])
        return self

    def loose(self, ways, width=0.0014, **how):
        """Single hairs, objects of their own, 2 to 4 mm wide: [(path, width), ...]. Only hair seen from near has them."""
        if CLOSE:
            for way, k in ways:
                self.blade(way, width * k, **{**dict(root=0.5, belly=0.3, fine=2.2, thick=0.7, cup=0.0, n=20, sides=4, skin=2), **how})
                self.made.pop()
                self.part.chunks[-1][5] = 0.0  # no outline: on a face it would be a scratch
        return self

    def cap(self, off=0.005, line=hairline, lift=0.0):
        a = angles(61)
        top = 0.2368
        t = np.linspace(0, 1, 15)[:, None]
        low = line(np.abs(a) / DEG)[None]
        h = top + (low - top) * t**0.8
        o = off * (1 - 0.75 * t**6) + lift * np.sin(np.pi * t)
        p = scalp(np.repeat(a[None] / DEG, 15, 0), h, np.repeat(o, 61, 1))
        # The uppermost ring closes to a point, or the scalp would show at the crown.
        crown = p[0].mean(0) + [0, 0.0008, 0]
        p = np.concatenate([np.broadcast_to(crown, p[:1].shape), p])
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
        # The picture is slid along the lock until its shine lies at the height of the ring.
        chunk = self.part.chunks[-1]
        high = p[:, 1] - CHIN
        down = np.flatnonzero((high[:-1] >= self.ring) & (high[1:] < self.ring))
        if len(down):
            cross = s[down[-1]]
            knots = ([0, np.clip(cross, 0.04, 0.9), 1], [0, BAND, 1])
        else:
            knots = ([0, 1], [0.5, 1]) if high[0] < self.ring else ([0, 1], [0, 0.26])
        chunk[2] = (chunk[2][0], np.stack([chunk[2][1][:, 0], np.interp(chunk[2][1][:, 1], *knots)], 1))
        if self.round:
            # Light falls on the hair as on one big shape, not lock by lock.
            whole = unit((chunk[0] - [0, CHIN + 0.12, HEAD_Z]) / np.array([0.1, 0.125, 0.115]) ** 2)
            chunk[1] = unit(chunk[1] * (1 - self.round) + whole * self.round)
        return p

    def blade(self, path, width, root=0.12, belly=0.4, tip=0.0, thick=0.3, cup=0.35, up=None, weights="head", skin=0, n=22, raw=False, straight=None, sides=10, fine=1.5, past=None):
        """
        One long tapering lock: rounded on its outer side, with two keen edges, and hollow like a leaf, so that a
        broad one lies round the head. `cup`: how hollow. `straight`: where along its picture it starts and ends;
        without, its shine lies at the height of the ring. `up`: which way its outer side looks. `past`: the kind of head (heads.py)
        whose jaw it hangs past in one smooth line, whatever that head does to its surroundings.
        """
        if self.fine and not CLOSE:
            n = max(6, round(n * 0.80))  # from the game's camera a bend needs no more
        if np.ndim(up) == 2 and len(up) != n:
            up = np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(up)), c) for c in np.transpose(up)], 1)
        pts = np.asarray(path, float)
        if raw:
            p = spline(pts, n)
        else:
            fine_pts = spline(pts * [1 / 90, 10, 20], n * 3) / [1 / 90, 10, 20]
            p = spline(scalp(fine_pts[:, 0], fine_pts[:, 1], np.maximum(fine_pts[:, 2], 0.002)), n)
        if past and not raw:
            # Its line as that head would bend it, drawn smooth again through a few of its points.
            p = spline(head(p, past)[np.round(np.linspace(0, n - 1, 7)).astype(int)], n)
        s = np.linspace(0, 1, n)
        w = np.where(s < belly, root + (1 - root) * np.sin(np.minimum(s / belly, 1) * np.pi / 2) ** 0.8, tip + (1 - tip) * (1 - np.clip((s - belly) / (1 - belly), 0, 1) ** fine))
        w = np.maximum(w, 0.004) * width
        t = unit(np.gradient(p, axis=0))
        if up is None:
            axis = np.stack([p[:, 0] * 0, np.minimum(p[:, 1], CHIN + 0.13), p[:, 0] * 0 + HEAD_Z - 0.004], 1)
            up = p - axis
        side = unit(np.cross(t, np.broadcast_to(up, p.shape)))
        top = np.cross(side, t)
        a = np.linspace(0, math.tau, sides + 1)
        x = np.cos(a)
        y = np.where(np.sin(a) >= -1e-9, thick, -0.45 * thick) * (1 - x**2) - cup * x**2
        g = p[:, None] + (side[:, None] * x[None, :, None] + top[:, None] * y[None, :, None]) * w[:, None, None]
        middle = p + top * (-0.1 * w)[:, None]
        g = np.concatenate([np.repeat(p[:1, None], sides + 1, 1), g, np.repeat(p[-1:, None], sides + 1, 1)])
        middle = np.vstack([p[:1] + t[:1] * 1e-4, middle, p[-1:] - t[-1:] * 1e-4])
        self.part.grid(g, self.skins[skin], weights, (0, 0.01, 1, 0.99), away=middle)
        chunk = self.part.chunks[-1]
        if self.fine:
            self.made.append((p, side, top, w, thick, cup, weights, skin, past))
            u = chunk[2][1][:, 0]
            chunk[2][1][:, 0] = np.where(u <= 0.5, u * 1.6, 0.8 + (u - 0.5) * 0.4)
        chunk[5] = np.repeat(np.clip(np.concatenate([w[:1], w, w[-1:]]) / 0.012, 0.3, 1), sides + 1)
        if straight is None:
            high = p[:, 1] - CHIN
            ring = self.ring + (0.009 * math.sin(len(self.part.chunks) * 2.4) if self.fine else 0)  # a little higher on one lock than on the next
            down = np.flatnonzero((high[:-1] >= ring) & (high[1:] < ring))
            if len(down):
                knots = ([0, np.clip(s[down[-1]], 0.04, 0.9), 1], [0, BAND, 1])
            else:
                knots = ([0, 1], [0.5, 1]) if high[0] < ring else ([0, 1], [0, 0.26])
        else:
            knots = ([0, 1], list(straight))
        chunk[2] = (chunk[2][0], np.stack([chunk[2][1][:, 0], np.interp(chunk[2][1][:, 1], *knots)], 1))
        if self.fine:
            self._light(chunk)
        elif self.round:
            whole = unit((chunk[0] - [0, CHIN + 0.12, HEAD_Z]) / np.array([0.1, 0.125, 0.115]) ** 2)
            chunk[1] = unit(chunk[1] * (1 - self.round) + whole * self.round)
        if past:
            chunk[0] = unbent(chunk[0], past)
        return p

    def clump(self, path, width, strands=3, fan=1.0, **how):
        """A lock of several strands that start together, lie side by side and end apart, none as long as the next."""
        path = np.asarray(path, float)
        t = np.linspace(0, 1, len(path))
        how = {"thick": 0.3, "tip": 0.015, "belly": 0.4, "n": 11, "sides": 6, **how}
        for j in range(strands):
            k = (j - (strands - 1) / 2) / max(1, strands - 1) * 2  # -1 to 1 across
            q = path.copy()
            q[:, 0] += k * width / 0.1 / DEG * 0.62 * fan * (0.25 + 0.75 * np.sin(np.minimum(t * 1.5, 1.2))) + self.rng.uniform(-3, 3) * t**2
            short = abs(k) * self.rng.uniform(0.1, 0.26)
            q[-1] = q[-1] + (q[-2] - q[-1]) * short
            q[:, 2] += (0.004 * (1 - abs(k)) + self.rng.uniform(-0.002, 0.003)) * np.minimum(1, t * 3)
            self.lock(q, width * (0.7 if k else 0.85), **how)

    def wisps(self, at, line, lean=0, width=0.0055, skins=(0, 1, 2)):
        """Short thin hairs that grow over the edge of the cap: (angle, how long, and how wide if it is a lock of its own), each leaning `lean` degrees."""
        for i, (a, long, *wide) in enumerate(at):
            low = float(line(abs(a)))
            if not wide:
                a, long = a + self.rng.uniform(-2.5, 2.5), long * self.rng.uniform(0.45, 1.35)
            wd = wide[0] if wide else width * self.rng.uniform(0.7, 1.6)
            self.blade([(a - lean * 0.6, low + 0.022, 0.003), (a, low + 0.004, 0.009), (a + lean, low - long, 0.006)], wd, root=0.4, thick=0.3, cup=0.1, n=9, sides=5, skin=skins[i % 3])

    def chain(self, name, points, rest=0, over=None, **spring):
        """Bones along points, that swing. Returns weights for what hangs on them.

        `rest`: the point that lies on a shoulder. It goes with the chest, and only what hangs below it swings;
        what lies before it follows the head. `over`: the bone it lies on in place of the chest.
        `stiff` may differ from joint to joint: each bends on from the one above, so equal ones lie flat in the wind at once."""
        names = [f"{self.name}:{name}{i}" for i in range(len(points))]
        for i, (n, at) in enumerate(zip(names, points)):
            self.bones[n] = ("head" if i == 0 else (over or "chest") if i == rest else names[i - 1], tuple(map(float, at)))
        self.springs.append({"joints": names[rest:], **spring})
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


def eased(weights):
    """The same, but what follows the head goes over into what lies on the back little by little, from the nape to below the shoulder:
    where the head tilts, hair would be pushed into a fold if that happened in one short place."""

    def way(p):
        out, k = weights(p), smooth(1.24, 1.50, p[:, 1])
        first, second, *rest = [n for n in out if n != "head"]
        held = sum(out[n] for n in rest)
        return {"head": k * (1 - held), second: (1 - k) * (1 - held), **{n: out[n] for n in rest}}

    return way


def above(x, z, off):
    """A place on top of the head, `off` over the scalp."""
    aa, hh = np.meshgrid(np.linspace(-180, 180, 181), np.linspace(0.17, 0.2365, 60))
    skull = scalp(aa, hh, np.zeros_like(aa)).reshape(-1, 3)
    k = np.argmin((skull[:, 0] - x) ** 2 + (skull[:, 2] - z) ** 2)
    return np.array([x, skull[k, 1] + off, z])


def jitter(rng, *spread):
    return [rng.uniform(-s, s) for s in spread]
