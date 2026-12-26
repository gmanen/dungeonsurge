"""Builds what stands in the city's square and its streets: apps/client/public/props/streets.glb.

    blender --background --factory-startup --python tools/props/streets.py

Most are the town's own things (`town.py`), but only those the city has, and of each only what is ever seen of it
there. So whoever visits the city need not load the town. As in town.py, x is to the right, +z towards the camera,
the ground at y = 0.
"""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from campus import basket  # noqa: E402
from seen import seen  # noqa: E402
from shapes import rope  # noqa: E402
from town import PALE, THINGS, TIMBER, hewn, log, main, sheet  # noqa: E402

FROM_TOWN = (
    "greens", "supplies", "potions", "cloth", "inn", "well", "cart", "bench", "planter", "tree", "laundry",
    "house-broad", "house-steep", "house-low", "house-tall", "tower", "rampart",
)
LINEN = ["#fbf4e4", "#cfe0ea", "#f3dfae", "#a9c4a0", "#7fa6c4", "#fbf4e4"]


def washing(seed=90000):
    """A line between two posts behind a house: sheets, shirts, stockings, and the basket they came in."""
    out = []
    X, H = 2.4, 2.35
    for s in (-1, 1):
        out += [log((s * X, 0, 0), (s * (X + 0.08), H + 0.2, 0), 0.15, 0.15, TIMBER[s], seed + s, rough=0.02, n=5), log((s * X, H, -0.42), (s * X, H, 0.42), 0.1, 0.1, TIMBER[2], seed + 3 + s, rough=0.012)]
        out.append(hewn(0.46, 0.46, 0.18, PALE[s], seed + 5 + s, cut=0.05).put((s * X, 0.06, 0)))
    for k, z in enumerate((-0.32, 0.32)):
        low = lambda x: H + 0.03 - 0.2 * (1 - (x / X) ** 2)
        out.append(rope([(x, low(x), z) for x in np.linspace(-X, X, 7)], 0.018, "#e6dcc6", seed + k, 0, "wood", 18, 4))

        def hang(x, w, d, color, i, cut=lambda v: 1.0, z=z, low=low, k=k):
            stir = lambda u, v: 0.05 * math.sin(u * 6 + i) * v + 0.12 * v * v
            out.extend(sheet(lambda u, v: (x + (u - 0.5) * w * cut(v), low(x + (u - 0.5) * w) - d * v, z + stir(u, v)), color, 6, 8))

        def shirt(x, color, i):
            hang(x, 0.56, 0.78, color, i, lambda v: 0.86 + 0.16 * v)
            for s in (-1, 1):
                hang(x + s * 0.36, 0.17, 0.52, color, i + s, lambda v: 1 - 0.25 * v)

        if k == 0:
            hang(-1.35, 1.2, 1.25, LINEN[0], 1)
            hang(-0.05, 1.1, 1.05, LINEN[1], 2)
            hang(1.25, 1.2, 1.2, LINEN[2], 3)
        else:
            shirt(-1.55, LINEN[4], 4)
            shirt(-0.35, LINEN[0], 5)
            for i in range(4):
                hang(0.45 + 0.21 * i, 0.13, 0.42, LINEN[3 if i < 2 else 2], 6 + i, lambda v: 1.0 if v < 0.7 else 1.35)
            shirt(1.75, LINEN[3], 9)
    return out + basket(-1.0, 0.85, seed + 20)


if __name__ == "__main__":
    main({**{name: THINGS[name] for name in FROM_TOWN}, "washing": washing}, "streets", trim=lambda name, q: seen(name, q, apart=10))
