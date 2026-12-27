"""Beards and locks of those who still wear the shared head: many single blades. New ones are made in `beards.py`."""

import math

import numpy as np

from body import CHIN, head_point
from drawn import pen, tone
from mesh import smooth
from outfits import D


def skins(h, bases):
    h.skins = []
    for k, base in enumerate(bases):
        p = h.part.atlas.patch(200, 420).fill((0, base))
        p.shade(lambda u, v: 0.88 + 0.12 * smooth(0.0, 0.35, v))
        edge = 0.18 + 0.03 * (k % 3)
        tone(p, [[(0, 0), (edge, 0), (edge * 0.7, 0.35), (edge * 1.3, 0.7), (edge * 1.7, 1), (0, 1)]], (0.74,) * 3)
        a = 0.36 + 0.05 * (k % 3)
        pen(p, [[(a, 0.08), (a + 0.04, 0.45), (a - 0.01, 0.95)], [(a + 0.22, 0.30), (a + 0.18, 0.65), (a + 0.06, 0.98)]], 5, (0.60,) * 3)

        def shine(u, v, k=k):
            out = u * 0
            for at, half, long in {0: ((0.40, 0.035, 0.08),), 1: ((0.52, 0.040, 0.10),)}.get(k, ()):
                d = (v - 0.36) / long
                out = np.maximum(out, smooth(0.004, -0.004, np.abs(u - at) - half * np.clip(1 - np.abs(d), 0, 1) ** 0.8) * (np.abs(d) < 1))
            return out

        h.skins.append(p.shine(shine))


def beard(h, long=1.0):
    """Full and square, as wide as the jaw: broad locks in two rows over a solid ground, and a moustache over them."""
    at = lambda a, y, out: head_point(np.asarray(a, float) * D, y, out)
    a = np.linspace(-92, 92, 47)
    far = np.abs(a)
    top = np.interp(far, [0, 10, 22, 36, 54, 72, 92], [0.0275, 0.030, 0.044, 0.046, 0.050, 0.070, 0.105])
    low = np.interp(far, [0, 40, 66, 80, 92], [0.0, 0.001, 0.006, 0.030, 0.080])
    aa, t = np.meshgrid(a, np.linspace(0, 1, 7))
    edge = np.minimum(t, 1 - t) * 2
    ground = h.part.atlas.patch(260, 80).fill((0, 176))
    h.part.grid(at(aa, top[None] * (1 - t) + low[None] * t, 0.0012 + 0.0040 * np.minimum(edge * 2, 1)), ground, "head", away=(0, CHIN + 0.05, 0))
    h.part.chunks[-1][5] = 0.3
    whole, h.round = h.round, 0.0
    how = dict(raw=True, n=13, root=0.45, belly=0.36, thick=0.42, cup=0.12, sides=7, straight=(0.48, 1.0), fine=1.25)
    # Under the jaw it goes on towards the throat, along the jaw's own edge, so that from below no skin shows between the locks.
    edge = at(a, low, 0.0030)
    k = np.linspace(0, 1, 4)[:, None, None]
    throat = np.stack([edge[:, 0] * 0.62, edge[:, 1] + 0.004 - 0.010 * np.cos(a * D) * long, edge[:, 2] * 0.62], 1)
    h.part.grid(edge[None] * (1 - k) + throat[None] * k, ground, "head", away=(0, CHIN + 0.04, 0.0))
    h.part.chunks[-1][5] = 0.0
    # Two rows of locks that taper, the upper over the joins of the lower, all of them towards the point under the chin.
    for row, spots in enumerate(((78, 63, 49, 36, 23), (86, 71, 56, 42, 29))):
        for i, far_ in enumerate(spots):
            for m in (-1, 1):
                b = m * (far_ + (1.5 if m > 0 else -1.0))  # no two sides alike
                s_, c_ = math.sin(b * D), math.cos(b * D)
                y0 = float(np.interp(far_, far[23:], top[23:])) * (1.0 if row else 0.62) - 0.003
                down = (0.010 + 0.036 * c_ * long * (1 - 0.55 * float(smooth(26, 52, far_)))) * (0.80 if row else 1.0) + 0.005 * ((i + (m > 0)) % 2)
                off = 0.004 * row
                h.blade([at(b, y0, 0.002), at(b * 1.01, y0 * 0.55, 0.009 + off), at(b * 0.98, 0.004, 0.009 + off), [(0.048 + off) * s_, CHIN - down, 0.006 + (0.066 + off) * c_]], 0.0150 if row else 0.0165, skin=(i + (m > 0)) % 2 + (0 if row else 2), **how)
    # Those under the chin fall straight down before the throat.
    for m, skin in ((-1, 0), (1, 0)):
        h.blade([at(m * 15, 0.030, 0.003), at(m * 14, 0.012, 0.011), [m * 0.017, CHIN - 0.014, 0.086], [m * 0.011, CHIN - 0.014 - 0.033 * long, 0.072]], 0.0175, skin=skin, **how)
    h.blade([at(0, 0.0265, 0.002), at(0, 0.012, 0.012), [0.000, CHIN - 0.016, 0.091], [-0.002, CHIN - 0.016 - 0.040 * long, 0.075]], 0.0165, skin=1, **how)
    # The moustache: two halves from under the nose, out and down over the corners of the mouth.
    for m in (-1, 1):
        h.blade([at(m * -1, 0.0520, 0.001), at(m * 10, 0.0485, 0.0065), at(m * 20, 0.0395, 0.0070), at(m * 30, 0.0200, 0.0120)], 0.0100, skin=2, raw=True, n=14, root=0.55, belly=0.40, thick=0.42, cup=0.0, sides=7, straight=(0.48, 1.0), fine=1.6)
    h.round = whole
