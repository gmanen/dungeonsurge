"""A beard as it is drawn: one body of hair on the jaw, cut into a few broad locks at its hem, a shorter row of locks over it, and a
moustache of two. Heights are in units of `planes.U` over the chin, angles in degrees from the front, both on the finished head."""

import numpy as np

import hair
from body import CHIN
from locks import SHOWS
from mesh import curve, smooth, spline, unit
from planes import U


class Beard:
    """`h`: the `Locks` it is made of. `narrow`: how much its sides come in below the jaw. `wide`: the build of the body, which widens
    whatever hangs below the chin, and is taken out here."""

    def __init__(self, h, wide, narrow=0.30, deep=9.0):
        self.h, self.wide, self.narrow, self.deep = h, wide, narrow, deep

    def at(self, a, high, off):
        p, n = self.h.skin(a, high, off)
        k = smooth(5, -self.deep, np.asarray(high, float))
        p[..., 0] *= 1 - self.narrow * k
        # Below the chin it falls straight down before the throat, not on along the slope of the jaw.
        p[..., 2] -= 1.2 * U * k * np.cos(np.radians(a))
        return p, n

    def finish(self, chunk):
        chunk[0] = chunk[0] / self.wide(chunk[0][:, 1])

    def row(self, top, hem, swell, base=196, light=0.42, per=6, rows=15, thick=1.0, ridge=0.9, seed=1):
        """A sheet from the line `top` (angle, height) down to `hem`, tips and notches in turn: (angle, height, off). `swell`: how far it
        stands off the jaw on its way, by the share of it."""
        h = self.h
        if hair.CLOSE:
            rows, per = rows + 3, per + 1
        hem, n = np.array(hem, float), len(hem) - 1
        rng = np.random.default_rng(seed)
        c, t = np.linspace(0, n, n * per + 1), np.linspace(0, 1, rows) ** 0.9
        cc, tt = np.meshgrid(c, t)
        i = np.minimum(np.floor(cc).astype(int), n - 1)
        x, tip = cc - i, i % 2 == 0
        e = np.where(tip, 1 - x, x)  # 1 at a tip, 0 in a notch
        high, low = np.where(tip, hem[i + 1, 1], hem[i, 1]), np.where(tip, hem[i, 1], hem[i + 1, 1])
        end = high + (low - high) * e**1.5
        # The locks run together upwards a little, so that they fan out from the cheek.
        a_end, o = np.interp(cc, np.arange(n + 1), hem[:, 0]), np.interp(cc, np.arange(n + 1), hem[:, 2])
        a_top = np.interp(cc, [0, n], [hem[0, 0], hem[-1, 0]]) * 0.35 + a_end * 0.65
        a = a_top + (a_end - a_top) * tt
        start = curve(*zip(*top))(np.abs(a_top).ravel()).reshape(a.shape)
        y = start + (end - start) * tt
        off = curve(*zip(*swell))(tt.ravel()).reshape(a.shape) * (1 + 0.35 * np.exp(-(((np.abs(a) - 58) / 16) ** 2))) * (1 - 0.9 * smooth(70, 97, np.abs(a))) + o * smooth(0.5, 1, tt)
        off = off + ridge * (np.abs(np.cos(np.pi * cc / 2)) - 0.5) * smooth(0.10, 0.45, tt) * (1 - 0.6 * smooth(0.85, 1, tt)) * smooth(92, 72, np.abs(a))
        p, out = self.at(a, y, off)
        back = p - out * (thick * U * np.clip(np.minimum(tt * 5, (1 - tt) * 6), 0.08, 1) * (1 - 0.8 * smooth(66, 88, np.abs(a))))[..., None]
        # Each lock: darker on one side, the notch beside it drawn, one or two hairs, a light on every other.
        u = lambda k: k / n * 2
        tones, lines, lights = [], [], []
        for k in range(1, n, 2):
            tones.append([(u(k), 0.30), (u(k + 0.10), 0.45), (u(k + 0.42), 0.80), (u(k + 0.55), 1.0), (u(k), 1.0)])
            lines.append(([(u(k + 0.03), 0.20), (u(k), 0.55), (u(k), 0.99)], 5.0, 0.52))
        for k in range(0, n + 1, 2):
            for v in rng.permutation([-0.45, 0.10, 0.50])[:2]:
                b = rng.uniform(0.30, 0.55)
                lines.append(([(u(k + v), b), (u(k + v * 0.75), (b + 0.92) / 2), (u(k + v * 0.35), rng.uniform(0.84, 0.95))], 2.8, 0.74))
            if light and 0 < k < n and (k // 2) % 2:
                m = light + rng.uniform(-0.03, 0.03)
                lights.append([(u(k - 0.55), m + 0.02), (u(k - 0.2), m - 0.035), (u(k + 0.25), m - 0.03), (u(k + 0.5), m + 0.01), (u(k + 0.22), m + 0.05), (u(k + 0.05), m + 0.015), (u(k - 0.2), m + 0.06)])
        lines = [([(np.clip(x_, 0, 2), y_) for x_, y_ in w], *more) for w, *more in lines]
        paint = h.picture(120 * n, 420, [[(np.clip(x_, 0, 2), y_) for x_, y_ in q] for q in tones], lines, lights, base=base)
        for surface, uv, flip in ((p, (0, 0, SHOWS, 1), 1), (back, (SHOWS + 0.02, 0, 0.99, 1), -1)):
            h.part.grid(surface, paint, "head", uv)
            chunk = h.part.chunks[-1]
            if np.sum(chunk[1] * out.reshape(-1, 3)) * flip < 0:
                chunk[1], chunk[3] = -chunk[1], chunk[3][:, ::-1]
            chunk[5] = np.broadcast_to(smooth(0, 0.30, tt), tt.shape).ravel() * (0.9 if flip > 0 else 0)  # no ink where it begins on the skin
            self.finish(chunk)
        return p

    def locks(self, ways, base=200, root=0.45):
        """Single locks over it, the moustache too: (path of (angle, height, off), half width, lines, light) on his left, mirrored if last is -1."""
        h, was = self.h, self.h.base
        h.base = base
        for way, w, lines, light, side in ways:
            fine = spline(np.array(way, float), 24)
            p, n = self.at(fine[:, 0] * side, fine[:, 1], fine[:, 2])
            h.skins = [h.painted(w, lines, light, 0.7)]
            first = len(h.part.chunks)
            h.blade(p, w * U, raw=True, up=n, root=root, belly=0.42, tip=0.02, thick=0.55, cup=0.15, fine=1.5, n=16, sides=9, straight=(0, 1))
            for c in h.part.chunks[first:]:
                self.finish(c)
        h.base = was
