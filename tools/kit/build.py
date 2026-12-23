#!/usr/bin/env python3
"""Builds the game's swappable people: apps/client/public/characters/people.glb.

    python3 tools/kit/build.py [part ...]

Needs numpy and Pillow. With names (or their beginnings) it builds only those
parts and keeps the others as they were last built here, which is quicker
while working on one.
"""

import pickle
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "apps/client/public/characters/people.glb"
KEPT = Path(tempfile.gettempdir()) / "dungeonsurge-kit"


def make(name):
    import body
    import faces
    import hair
    import outfits
    from pack import Entry

    kind, _, rest = name.partition(":")
    if name == "body":
        return Entry(name, body.head_part(), ["skin"], face=True)
    if kind == "ears":
        return Entry(name, body.ears_part(rest), ["skin"], face=True)
    if kind == "face":
        look, _, shut = rest.partition(":")
        return Entry(name, faces.face_part(look, bool(shut)), ["eyes", "hair", "skin"], paint=True, face=True)
    if kind == "hair":
        h = hair.STYLES[rest]()
        return Entry(name, h.part, ["hair", "trim"], h.bones, h.springs, both=True)
    return outfits.make(name)


def names():
    import faces
    import hair
    import outfits

    return [
        "body", "ears:round", "ears:pointed",
        *(f"face:{f}{s}" for f in faces.FACES for s in ("", ":shut")),
        *(f"hair:{s}" for s in hair.STYLES),
        *outfits.NAMES,
    ]


def main(asked):
    from pack import write

    KEPT.mkdir(exist_ok=True)
    every = names()
    file = lambda n: KEPT / (n.replace(":", "_") + ".pickle")
    todo = [n for n in every if not asked or any(n.startswith(a) for a in asked) or not file(n).exists()]
    with ProcessPoolExecutor() as pool:
        for name, entry in zip(todo, pool.map(make, todo)):
            file(name).write_bytes(pickle.dumps(entry))
    write(OUT, [pickle.loads(file(n).read_bytes()) for n in every])


if __name__ == "__main__":
    sys.path.insert(0, str(HERE))
    main(sys.argv[1:])
