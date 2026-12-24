#!/usr/bin/env python3
"""Packs the surfaces `apps/client/look/bake.mjs` made (look/baked/*.png) into public/surfaces/*.avif.

    python3 tools/surfaces.py [kind ...]        (needs Pillow 11.3 or later)

A relief is four grey pictures in one: it is packed without colour. Stone, wood and iron look the same at the
lower quality. The fine grain of stone and cloth does not: noise is what packing takes away first.
"""

import sys
from pathlib import Path

from PIL import Image

CLIENT = Path(__file__).resolve().parent.parent / "apps/client"
QUALITY, FINE = 60, {"grain": 78, "cloth": 78}

asked = sys.argv[1:]
for picture in sorted((CLIENT / "look/baked").glob("*.png")):
    kind, part = picture.stem.rsplit("-", 1)
    if asked and kind not in asked:
        continue
    to = CLIENT / f"public/surfaces/{picture.stem}.avif"
    Image.open(picture).convert("L" if part == "relief" else "RGB").save(
        to, quality=FINE.get(kind, QUALITY), speed=2
    )
    print(f"{to.name}: {to.stat().st_size // 1000} kB")
