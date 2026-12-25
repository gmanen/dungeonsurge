"""Skirts that fall from a belt: a few deep folds of their own length and lean, small gathers under the belt, a hem that is not level.

A fold is `(c, deep, start, stop, lean)`: its angle at the belt in degrees, how far the cloth goes in, from where to where it
runs (shares of the skirt's length; a stop of 1 or more reaches the hem) and by how many degrees it wanders on the way.
"""

import math

import numpy as np

import relief
from drawn import tone
from outfits import smooth

D = math.pi / 180


def _run(t, start, stop):
    """How deep a fold is along its way."""
    out = smooth(start, start + 0.55, t)
    return out if stop >= 1 else out * (1 - smooth(stop - 0.35, stop, t))


def dips(a, t, folds, wide=7.5):
    """How far the cloth lies in at the angle `a` (degrees) and the share `t` of its length. Beside a fold it comes out a little."""
    out = 0
    for c, deep, start, stop, lean in folds:
        gap = (a - c - lean * t + 180) % 360 - 180
        w = wide * (0.8 + 0.5 * t)
        out = out + deep * _run(t, start, stop) * (np.exp(-((gap / w) ** 2)) - 0.40 * np.exp(-(((np.abs(gap) - 1.9 * w) / (0.9 * w)) ** 2)))
    return out


def hem(a, seed, much=0.02, folds=()):
    """The length at an angle, as a share: longer here, shorter there, and pulled up a little where a fold goes in."""
    a = np.asarray(a, float)
    out = 1 + much * (0.6 * np.sin(a * D + seed) + 0.5 * np.sin(2 * a * D + 2.3 * seed) + 0.3 * np.sin(5 * a * D + 1.7 * seed))
    for c, deep, _, stop, lean in folds:
        if stop >= 1:
            out = out - deep * 0.45 * np.exp(-((((a - c - lean + 180) % 360 - 180) / 9) ** 2))
    return out


def drawn(p, folds, tint, seed, wide=0.036, ink=10, gathers=15):
    """Their shade, in two steps, their crease, and the short gathers under the belt."""
    soft, core, lines = [], [], []
    for c, deep, start, stop, lean in folds:
        end = min(stop, 1.0)
        s = np.linspace(0, 1, 16)
        v = start + (end - start) * s
        u = (c + lean * v + 180) / 360
        full = wide * deep / 0.03
        w = full * (s**0.85 if stop >= 1 else np.sin(math.pi * s**0.8) * 0.8)
        for turn in (-1, 0, 1):
            x = u + turn
            soft.append([*zip(x - w * 0.30, v), *zip((x + w * 0.95)[::-1], v[::-1])])
            core.append([*zip(x - w * 0.12, v), *zip((x + w * 0.38)[::-1], v[::-1])])
            lines.append([(float(np.interp(k, s, x)), float(np.interp(k, s, v))) for k in (0.0, 0.5, 0.97 if stop >= 1 else 0.85)])
    tone(p, soft, tint)
    tone(p, core, tuple(0.35 + 0.65 * k for k in tint))
    relief.creased(p, lines, ink, 1.1, 0.70)
    rng = np.random.default_rng(seed)
    short = []
    for k in range(gathers):
        u, long = (k + rng.uniform(0.15, 0.85)) / gathers, rng.uniform(0.06, 0.17)
        short.append([(u, 0.015), (u + 0.002, long * 0.5), (u + rng.uniform(-0.004, 0.006), long)])
    relief.creased(p, short, ink * 0.8, 1.0, 0.74)
