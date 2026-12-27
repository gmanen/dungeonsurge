"""Hair of a few large locks, as it is drawn: every lock is one light shape with a picture of its own, on which its
fine lines, its darker side and its light are painted.

Places are given as (angle in degrees, height over the chin, how far off the head), the last two in units of `U`: a head is 42
of them high. They are places on the finished head, so nothing bends them afterwards (`worn` in pack.py)."""

import numpy as np

import hair
from drawn import pen, tone
from mesh import spline, unit
from planes import U

SHOWS = 0.86  # how much of a lock's picture is its outer side; the rest is its underside


def angle(x, r=17.6):
    """Where round the head a lock stands that is seen `x` units beside the middle from the front."""
    return np.sign(x) * np.degrees(np.arcsin(np.clip((abs(x) / r) ** 1.22, 0, 1)))


class Locks(hair.Hair):
    """`head`: the finished one, `Planes`."""

    def __init__(self, name, head, seed=1, base=200):
        super().__init__(name, seed)
        self.part.atlas.patches.clear()  # the locks of hair.py have shared pictures; these have their own
        self.head, self.base, self.worn = head, base, True
        self.fine = True
        self.hue = None  # a colour that locks have instead of the hair's, such as grey at the temples
        if hair.CLOSE:
            self.part.atlas.final = 1024

    def skin(self, a, h, off):
        """A place on the head and which way it faces. Beside the jaw it goes on straight and a little inwards, over the crown straight up."""
        a, h, off = np.broadcast_arrays(*(np.asarray(v, float) for v in (a, h, off)))
        a, on = np.radians(a), np.minimum(6 + 3 * np.logaddexp(0, (h - 6) / 3), 41.6)
        n = self.head.normal(a, on * U, plain=True)
        p = self.head.surface(a, on * U, plain=True) + n * (off * U)[..., None]
        low = (h - on) * U
        return p + np.stack([low * 0.16 * np.sin(a), low, low * 0.16 * np.cos(a)], -1), n

    # --- pictures

    def picture(self, w, h, tones=(), lines=(), lights=(), base=None, under=0.62):
        """`tones`, `lights`: closed shapes; `lines`: (points, width, how light). Places are (across 0 to 2, along 0 to 1)."""
        from PIL import Image, ImageDraw, ImageFilter

        p = self.part.atlas.patch(w, h).fill(self.hue or (0, base or self.base))
        at = lambda q: [(c / 2 * SHOWS, t) for c, t in q]
        p.shade(lambda u, v: 0.95 + 0.05 * np.clip(v / 0.25, 0, 1))
        if tones:
            tone(p, [at(q) for q in tones], (0.84,) * 3)
        for way, wide, light in lines:
            pen(p, [at(way)], wide, (light,) * 3)
        p.shade(lambda u, v: np.where(u > SHOWS + 0.005, under, 1.0))
        if lights:
            m = Image.new("L", (w * 2, h * 2))
            for q in lights:
                ImageDraw.Draw(m).polygon([(u * w * 2, v * h * 2) for u, v in at(q)], fill=255)
            m = np.asarray(m.resize((w, h), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.5)), np.float32) / 255
            p.shine(lambda u, v: 0.62 * m)
        return p

    def torn(self, t0, w=0.05, c0=0.45, c1=1.6, n=4):
        """The light on a lock: one arc across it, broken where the brush was lifted, in points of uneven width and length."""
        rng, out, c = self.rng, [], c0
        while c < c1 - 0.12:
            b = min(c1, c + rng.uniform(0.22, 0.62) * (c1 - c0))
            m = max(3, int(round((b - c) / (c1 - c0) * 2 * n)) + 1) | 1
            e = 0.5 * np.sort(np.r_[c, rng.uniform(c, b, m - 2), b]) + 0.5 * np.linspace(c, b, m)
            x = np.clip((e - c0) / (c1 - c0), 0, 1)
            big, odd = 0.45 + 0.75 * np.sin(np.pi * x), np.arange(m) % 2
            mid = t0 - 0.030 * np.sin(np.pi * x)
            hi = mid - w * big * (0.25 + 0.30 * odd * rng.uniform(0.3, 1.3, m))
            lo = mid + w * big * (0.18 + 0.95 * (1 - odd) * rng.uniform(0.1, 1.5, m))
            out.append([*zip(e, hi), *list(zip(e, lo))[::-1]])
            c = b + rng.uniform(0.05, 0.16) * (c1 - c0)
        return out

    def painted(self, width, lines=2, light=None, dark=1.0):
        """What is drawn on one lock. `dark`: how wide its darker side is."""
        rng = self.rng
        side = [(2, 0.12), *((2 - (2 - c) * dark, t) for c, t in ((1.80, 0.18), (1.62, 0.46), (1.42, 0.72), (1.18, 0.92), (1.04, 0.99))), (2, 0.99)]
        ways = [([(1 + v, a), (1 + v * 0.75, (a + b) / 2), (1 + v * 0.35, b)], 5.0, 0.50) for v in rng.permutation([-0.45, 0.05, 0.5])[:lines] for a, b in [(rng.uniform(0.30, 0.60), rng.uniform(0.86, 0.97))]]
        for v in np.linspace(-0.62, 0.50, 4 if width > 3.3 else 3 if width > 2.5 else 2):
            a = 0.62 + rng.uniform(-0.10, 0.07) + 0.10 * abs(v)
            ways.append(([(1 + v, a), (1 + v * 0.8, (a + 0.93) / 2), (1 + v * 0.55, rng.uniform(0.90, 0.97))], 3.2, 0.74))
        return self.picture(round(110 + 26 * width), 470, [side] if dark else (), ways, self.torn(*light) if light else ())

    # --- shapes

    def lock(self, path, width, picture, s=1, front=False, belly=0.45, root=0.7, bulge=1.1, tip=1.0, thick=0.8, rows=15, cols=7, weights="head", whorl=True):
        """One lock: it curves along `path`, tapers to a point and lies over its neighbours. `width`: half of it. `front`: the first of each place is not an angle but how far it is seen beside the middle. `whorl`: it grows from the crown; else from where `path` begins, as under a braid or a band."""
        if hair.CLOSE:
            rows, cols = rows * 2, cols + 4
        path = [((angle(a) if front else a) * s, h, o) for a, h, o in path]
        # The hair swells right from the whorl: a dome, not a lid. Its root lies under the others.
        if whorl:
            path = [(path[0][0], path[0][1], -0.6), (path[0][0] * 0.72 + path[1][0] * 0.28, 39.6, 3.6), *[(a, h, o + 0.9 * (h > 33)) for a, h, o in path[1:]]]
        fine = spline(np.array(path, float), 200)
        t = np.linspace(0, 1, rows) ** 0.92
        t[-1] = 1
        q = np.stack([fine[:, 0] * 14.5 * np.pi / 180, fine[:, 1]], 1)
        d = unit(np.gradient(q, axis=0))
        g = lambda a: np.interp(t, np.linspace(0, 1, 200), a)
        w = np.where(t < belly, root + (1 - root) * np.sin(np.clip(t / belly, 0, 1) * np.pi / 2), 1 - np.clip((t - belly) / (1 - belly), 0, 1) ** tip) * width
        w = np.maximum(w, 0.03)[:, None]

        def at(v, sink=0.0):
            v = np.asarray(v, float)[None]
            a = g(fine[:, 0])[:, None] - v * w * g(d[:, 1])[:, None] / 14.5 * 180 / np.pi
            h = g(fine[:, 1])[:, None] + v * w * g(d[:, 0])[:, None]
            off = g(fine[:, 2])[:, None] + bulge * (np.sqrt(np.clip(1 - v * v, 0, 1)) * (w / width) - 0.25 * abs(v))
            return self.skin(a, h, off - sink * np.minimum(1, w / width * 1.6) * (1 - v * v))[0]

        outer = np.linspace(-1, 1, cols)
        if s < 0:  # the picture is mirrored with its lock
            outer = -outer
        inner = outer[::-1][[0, cols // 2, -1]]
        u = np.r_[np.linspace(0, SHOWS, cols), 0.89, 0.94, 0.99]
        p = np.concatenate([at(outer), at(inner, thick)], 1)
        self._closed(p, picture, u, t, weights, np.clip(w[:, 0] / 2.2, 0.35, 1))
        return p

    def _closed(self, p, picture, u, t, weights, line):
        """A surface that goes round: its rows are closed, with one middle a row that it faces away from."""
        rows, n, _ = p.shape
        self.part.grid(p, picture, weights, away=p.mean(1), vs=t)
        chunk = self.part.chunks[-1]
        chunk[2] = (picture, np.stack([np.tile(u, rows), np.repeat(t, n)], 1))
        chunk[5] = np.repeat(line, n)
        self._light(chunk)

    def sheet(self, hem, picture, crown=41.3, near=1.0, mid=3.2, rows=15, per=5, thick=0.7, bulge=0.6, weights="head"):
        """One quiet surface from the crown to a hem of tips and notches in turn: `hem` has (angle, height, off) for each."""
        if hair.CLOSE:
            rows, per = rows * 2, per * 2
        hem = np.array(hem, float)
        k = np.arange(len(hem))
        c = np.linspace(0, len(hem) - 1, (len(hem) - 1) * per + 1)
        t = np.linspace(0, 1, rows) ** 0.9
        cc, tt = np.meshgrid(c, t)
        n = np.minimum(np.floor(cc).astype(int), len(hem) - 2)
        x = cc - n
        tip = n % 2 == 0
        e = np.where(tip, 1 - x, x)  # 1 at a tip, 0 in a notch
        high, low = np.where(tip, hem[n + 1, 1], hem[n, 1]), np.where(tip, hem[n, 1], hem[n + 1, 1])
        h = high + (low - high) * e**1.45
        a, o = np.interp(cc, k, hem[:, 0]), np.interp(cc, k, hem[:, 2])
        h = crown + (h - crown) * (tt * 0.82 + 0.18 * tt * tt)
        off = np.where(tt < 0.55, near + (mid - near) * np.sin(np.minimum(tt / 0.55, 1) * np.pi / 2), mid + (o - mid) * (np.clip(tt - 0.55, 0, 1) / 0.45) ** 1.3)
        off = off + bulge * np.abs(np.cos(np.pi * cc / 2)) * np.clip((tt - 0.45) / 0.4, 0, 1)
        p, out = self.skin(a, h, off)
        q = p - out * (thick * U * np.clip((1 - tt) * 6, 0.08, 1))[..., None]
        for surface, uv, flip in ((p, (0, 0, SHOWS, 1), 1), (q, (SHOWS + 0.02, 0, 0.99, 1), -1)):
            self.part.grid(surface, picture, weights, uv)
            chunk = self.part.chunks[-1]
            if np.sum(chunk[1] * out.reshape(-1, 3)) * flip < 0:
                chunk[1], chunk[3] = -chunk[1], chunk[3][:, ::-1]
            if flip > 0:
                self._light(chunk)
        return p
