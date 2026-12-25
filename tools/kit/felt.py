"""Hats of felt and the feathers on them, for whoever stole one."""

import math

import numpy as np

from drawn import pen, tone, wedge
from mesh import curve, unit
from outfits import weave
from solid import around, bent

SHADE, INK = (0.68, 0.60, 0.62), (0.44, 0.36, 0.40)


def felt(w, base, rx, rz, tall, brim, rise, ink, lining, seed=1, band="#3a2a22"):
    """`brim`, `rise`: by the angle (0 is ahead), how far the brim goes out and how high its edge is turned up."""
    a = around(61)
    base = np.asarray(base, float)
    rows = []
    for k in (1.0, 0.98, 0.75, 0.5, 0.25, 0.04):
        out = brim(a) * k
        rows.append(np.stack([(rx + out) * np.sin(a), rise(a) * k**1.6 + 0.004 * np.sin(a * 5 + seed) * k, (rz + out) * np.cos(a)], -1))
    for r, y in ((1.0, 0.012), (1.0, 0.040), (0.98, 0.048), (0.95, 0.5), (0.88, 0.80), (0.68, 0.97), (0.36, 1.0), (0.002, 0.95)):
        y = y if y < 0.1 else y * tall
        # Pinched in front, and sunk to one side.
        pinch = 1 - 0.20 * np.exp(-((a / 0.5) ** 2)) * (y / tall)
        rows.append(np.stack([rx * r * np.sin(a), y - 0.12 * y * np.sin(a + 0.6) * r, rz * r * pinch * np.cos(a) - 0.18 * y], -1))
    q = np.stack(rows) + base
    q[:, -1] = q[:, 0]
    p = w.patch(900, 420, ink)
    weave(p, seed, 0.02)
    v = lambda k: k / (len(rows) - 1)
    tone(p, [[(0, v(4.4)), (1, v(4.4)), (1, v(6)), (0, v(6))], [(0.05, v(8)), (0.27, v(8)), (0.24, 1), (0.05, 1)], *(wedge(u, v(5), u + 0.02, 0, 0.035) for u in (0.13, 0.38, 0.62, 0.84))], SHADE)
    p.rect(0, v(6), 1, v(7.9), band)
    pen(p, [[(0, v(0.9)), (0.3, v(1.2)), (0.6, v(0.9)), (1, v(1.1))], [(0.5, v(8.2)), (0.49, v(10)), (0.5, 0.95)], [(0.30, v(8.5)), (0.33, v(10))], [(0.70, v(8.5)), (0.66, v(10))]], 6, INK)
    middle = base + np.stack([0 * q[:, 0, 0], q[..., 1].mean(1) - base[1] - 0.03, 0 * q[:, 0, 0]], 1)
    w.part.sheet(q, 0.008, p, "head", away=middle, lining_patch=w.patch(40, 40, lining), closed=True)


def feather(w, root, way, wide, colour, seed=3):
    """Out of the hat's band, by where it goes from there."""
    root = np.asarray(root, float)
    path = np.array(bent([root, *(root + np.array(p) for p in way)], 13))
    along = unit(np.gradient(path, axis=0))
    side = unit(np.cross(along, [1.0, 0.25, 0.0]))
    t = np.linspace(0, 1, 13)
    half = wide * curve([0, 0.12, 0.5, 0.85, 1], [0.12, 0.7, 1.0, 0.75, 0.05])(t)
    half[[5, 9]] *= 0.72  # it is not a new one
    p = w.patch(120, 420, colour)
    tone(p, [[(0.5, 0), (1, 0), (1, 1), (0.5, 1)]], (0.72, 0.68, 0.72))
    pen(p, [[(0.5, 0), (0.5, 0.5), (0.5, 1)], *([(0.5, k), (0.5 + m * 0.25, k + 0.05), (0.5 + m * 0.48, k + 0.13)] for m in (-1, 1) for k in (0.25, 0.45, 0.65))], 6, INK)
    q = path[:, None] + side[:, None] * (half[:, None] * np.linspace(-1, 1, 5)[None])[..., None]
    near = w.swing("feather", "head", [path[0], path[6], path[-1]], stiff=2.2, gravity=0.1, drag=0.4, radius=0.01)
    w.part.sheet(q, 0.005, p, near, away=path + np.cross(along, side) * 9)
    w.part.tube(path[:3], 0.007, w.patch(20, 40, "#c9bfa4"), near, sides=6)
