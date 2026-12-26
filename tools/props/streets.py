"""Builds what stands in the city's square and its streets: apps/client/public/props/streets.glb.

    blender --background --factory-startup --python tools/props/streets.py

Most are the town's own things (`town.py`), but only those the city has, and of each only what is ever seen of it
there. So whoever visits the city need not load the town. As in town.py, x is to the right, +z towards the camera,
the ground at y = 0.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seen import seen  # noqa: E402
from town import THINGS, main  # noqa: E402

FROM_TOWN = (
    "greens", "supplies", "potions", "cloth", "inn", "well", "cart", "bench", "planter", "tree",
    "house-broad", "house-steep", "house-low", "house-tall", "tower", "rampart",
)


if __name__ == "__main__":
    main({name: THINGS[name] for name in FROM_TOWN}, "streets", trim=lambda name, q: seen(name, q, apart=10))
