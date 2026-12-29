"""Cloth wound round a neck in two loose turns: one surface with a fold in it, that lies on the shoulders and hangs deeper in front."""

import numpy as np

import relief
from body import ring
from drawn import tone
from mesh import smooth, spline
from outfits import D, weave


def cowl(s, rows, colour, shade, dark, seed=3, wave=0.0030, n=26):
    """`rows`: its section from the inside at the neck over the top and down to where it ends below:
    (half width, front, rear, height at the side, in front, behind)."""
    k = spline(np.array(rows, float), n)
    a = np.linspace(-180, 180, 73)
    c = np.cos(a * D)[None]
    t = np.linspace(0, 1, n)[:, None]
    x, z = ring((a * D)[None], k[:, :1], k[:, 1:2], k[:, 2:3], 2.1)
    y = k[:, 3:4] + (k[:, 4:5] - k[:, 3:4]) * np.clip(c, 0, 1) ** 1.5 + (k[:, 5:6] - k[:, 3:4]) * np.clip(-c, 0, 1) ** 1.5
    y = y + wave * np.sin(3 * a * D + 5 * t) * smooth(0, 0.3, t)
    bulge = 1 + 0.030 * np.sin(5 * a * D + 9 * t + seed) * smooth(0.1, 0.4, t)
    q = np.stack([x * bulge, y, z * bulge - 0.014], -1)
    q[:, -1] = q[:, 0]
    p = s.patch(1000, 420, colour)
    weave(p, seed, 0.018)
    u = lambda v: (v + 180) / 360
    # In shade under the upper turn and along the lower edge; folds that run from the shoulders to the deepest place.
    tone(p, [[(0, 0.50), (0.25, 0.49), (0.5, 0.51), (0.75, 0.49), (1, 0.50), (1, 0.60), (0.75, 0.62), (0.5, 0.66), (0.25, 0.60), (0, 0.60)], [(0, 0.90), (0.3, 0.92), (0.7, 0.89), (1, 0.90), (1, 1), (0, 1)],
             [(u(-70), 0.70), (u(-30), 0.80), (u(4), 0.84), (u(-34), 0.88)], [(u(74), 0.28), (u(36), 0.38), (u(8), 0.42), (u(44), 0.46)]], shade)
    relief.creased(p, [[(0, 0.52), (0.25, 0.51), (0.5, 0.53), (0.75, 0.51), (1, 0.52)]], 12, 1.6, 0.58)
    relief.creased(p, [[(u(-72), 0.70), (u(-34), 0.80), (u(2), 0.84)], [(u(68), 0.72), (u(40), 0.78), (u(16), 0.79)], [(u(76), 0.28), (u(38), 0.38), (u(10), 0.42)], [(u(-80), 0.32), (u(-50), 0.38), (u(-24), 0.39)], [(u(120), 0.70), (u(150), 0.77), (u(176), 0.78)], [(u(-112), 0.34), (u(-140), 0.40), (u(-168), 0.41)]], 8, 1.0, 0.70)
    near = lambda v: {"chest": 1 - 0.5 * smooth(1.395, 1.440, v[:, 1]), "neck": 0.5 * smooth(1.395, 1.440, v[:, 1])}
    s.part.sheet(q, 0.0030, p, near, away=(0, 1.36, -0.014), lining_patch=s.plain(dark), closed=True)
