#!/usr/bin/env python3
"""Builds the game's swappable people (apps/client/public/characters/people.glb) and the characters
drawn on their own, each a file with the same bones (`thessaly.glb`; ALONE), and monsters, a file for
each (`goblins.glb`, `goblin-chief.glb`; CREATURES).

    python3 tools/kit/build.py [part ...]
    python3 tools/kit/build.py thessaly [part ...]
    python3 tools/kit/build.py goblins [part ...]
    python3 tools/kit/build.py heroes [part ...]
    python3 tools/kit/build.py clothes [set ...]

Needs numpy and Pillow. With names (or their beginnings) it builds only those
parts and keeps the others as they were last built here, which is quicker
while working on one.
"""

import importlib
import pickle
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "apps/client/public/characters/people.glb"
ALONE = ("thessaly", "corvin", "maren", "hale", "rhosyn", "brakk", "dorn", "finch", "odo", "quill", "isolde", "elin", "orwen", "pim", "wren", "ilse", "rurik", "tomas", "aldric", "ysolt", "veska", "anselma", "shade", "mirelle", "saffi", "tamsin", "odette", "jasper", "berit", "isaura", "bram", "florian", "yvaine")
MOODY = ALONE  # whose faces show more than one mood
POINTED = ("rhosyn", "pim")  # whose ears are
CREATURES = {"goblins": "goblin", "goblin-shieldbearer": "shieldbearer", "goblin-chief": "chief", "giant-rat": "rat", "cave-spider": "spider", "skeletons": "bones"}  # files of monsters, and the module that makes each
CLOTHES = OUT.parent.parent / "clothes"  # each set of armour that anybody may wear, with the strap that goes over it
NEAR = OUT.parent.parent / "closeups"  # the heads for close-ups of those who have one
HEROES = OUT.parent.parent / "heroes"  # what a player chooses from: heads, eyes and hair, a file for each
KEPT = Path(tempfile.gettempdir()) / "dungeonsurge-kit"


def make(name):
    import body
    import faces
    import hair
    import outfits
    from pack import Entry

    if "/" in name:
        file, _, name = name.partition("/")
        return importlib.import_module(CREATURES[file]).make(name)
    close = hair.CLOSE = name.endswith(":close")  # a part of the head for close-ups
    name = name.removesuffix(":close")
    kind, _, rest = name.partition(":")
    if rest.partition(":")[0] in faces.CROWD and kind in ("body", "ears", "hair", "face"):
        import crowd

        if kind != "face":
            return {"body": crowd.skin, "ears": crowd.ears, "hair": crowd.hair}[kind](rest)
        look, _, shut = rest.partition(":")
        part = faces.face_part(look, shut == "shut", (37, 31))
        part.atlas.final = 640
        return crowd.placed(Entry(name, part, ["eyes", "hair", "skin"], body.JAW, paint=True, face=True), look)
    if kind == "body":
        who = rest.removeprefix("drawn").strip(":")
        one = importlib.import_module(who) if who else None
        return Entry(kind, body.head_part(rest.startswith("drawn"), getattr(one, "pate", None), getattr(one, "ROWS", None), getattr(one, "JAW", None)), ["skin"], body.JAW, face=True)
    if kind == "wig":
        import herohair

        h = herohair.WIGS[rest]()
        return Entry(f"hair:{rest}", h.part, ["hair", "trim"], h.bones, h.springs, both=True, worn=True)
    if kind == "hero":  # a head without a face: its skin and ears, the same for all until they are bent
        import heroes

        if rest == "ears":
            return Entry("ears:round", body.ears_part("round", True, heroes.EAR), ["skin"], face=True, worn=True)
        return Entry("body", body.head_part(True, None, heroes.ROWS, heroes.jaw(rest.removeprefix("body:"))), ["skin"], body.JAW, face=True)
    if kind == "ears":
        shape, _, drawn = rest.partition(":")
        if drawn in ALONE:  # on a head of their own
            one = importlib.import_module(drawn)
            part = body.ears_part(shape, True, one.EAR)
            if hasattr(one, "beside"):
                one.beside(part)
            return Entry(f"ears:{shape}", part, ["skin"], face=True, worn=True)
        return Entry(f"ears:{shape}", body.ears_part(shape, bool(drawn)), ["skin"], face=True)
    if kind == "side":
        look, _, mood = rest.partition(":")
        return Entry(name, faces.side_part(look, {"open": "hurt"}.get(mood, mood) or None), ["eyes", "hair", "skin"], body.JAW, paint=True, face=True)
    if kind == "talk":
        look, _, shape = rest.partition(":")
        return Entry(name, faces.talk_part(look, shape), ["eyes", "hair", "skin"], body.JAW, paint=True, face=True)
    if kind == "iris":
        return Entry(name, faces.iris_part(rest), ["eyes", "hair", "skin"], paint=True, face=True)
    if kind == "face":
        look, _, shut = rest.partition(":")
        return Entry(name, faces.face_part(look, {"shut": True, "half": "half"}.get(shut, False), (45, 33) if look in ALONE or look in faces.CHOSEN else (57, 45), shut if shut in faces.MOODS else None, close), ["eyes", "hair", "skin"], body.JAW, paint=True, face=True)
    if rest in ALONE and kind in ("hair", "outfit"):
        one = importlib.import_module(rest)
        if kind == "outfit":
            return one.outfit()
        h = one.hair()
        return Entry(name, h.part, ["hair", "trim"], h.bones, h.springs, both=True, worn=getattr(h, "worn", False))
    return outfits.make(name)


def names():
    import faces
    import outfits

    return [
        *(f"face:{f}{s}" for f in faces.FACES if f not in ALONE and f not in faces.CHOSEN for s in ("", ":shut")),
        *(f"{part}:{who}" for who in faces.CROWD for part in ("body", "ears", "hair")),
        *outfits.NAMES,
    ]


def built(every, asked):
    file = lambda n: KEPT / (n.replace(":", "_").replace("/", "_") + ".pickle")
    todo = [n for n in every if not asked or any(n.startswith(a) for a in asked) or not file(n).exists()]
    with ProcessPoolExecutor() as pool:
        for name, entry in zip(todo, pool.map(make, todo)):
            file(name).write_bytes(pickle.dumps(entry))
    return [pickle.loads(file(n).read_bytes()) for n in every]


def wardrobe(asked):
    """The sets of armour, a file each (`clothesFile` in scene/models/kit.ts): the game fetches one when somebody finds it."""
    import outfits
    from pack import COLLIDERS, write

    CLOTHES.mkdir(exist_ok=True)
    for name, parts in outfits.SETS.items():
        if not asked or name in asked:
            entries = built(parts, parts if asked else [])
            write(CLOTHES / f"{name.replace(':', '-')}.glb", entries, human=None, colliders=COLLIDERS)


def chest(entry, build):
    """The profile of a face goes on below its chin, for the beard; the skin of the breast stays where the clothes expect it."""
    import body

    p = np.array(entry.mesh[0], float)
    aim = build(p, worn=True)[:, 2]
    below = body.smooth(-0.025, -0.050, p[:, 1] - body.CHIN)
    for _ in range(20):
        p[:, 2] += 0.6 * below * (aim - build(p)[:, 2])
    entry.mesh = (p.astype(entry.mesh[0].dtype), *entry.mesh[1:])


def chosen(asked):
    """The files of what a player chooses. Any eyes go with any head: a file of eyes has only pictures that count, and a head the shape
    they are laid on (`assembled` in heroes.ts). Hair is made for the one skull that all heads share."""
    import copy

    import faces
    import herohair
    import heroes
    from pack import COLLIDERS, write

    HEROES.mkdir(exist_ok=True)
    looks = lambda who: [f"face:{who}", f"face:{who}:shut", f"face:{who}:half", *(f"face:{who}:{m}" for m in faces.MOODS if m not in faces.RARE), f"side:{who}", f"side:{who}:open"]
    first = faces.CHOSEN[0]
    every = [*(f"hero:body:{n}" for n in heroes.HEADS), "hero:ears", *(n for who in faces.CHOSEN for n in looks(who)), *(f"wig:{w}" for w in herohair.WIGS)]
    made = dict(zip(every, built(every, asked)))
    for name in heroes.HEADS:
        parts = [copy.deepcopy(made[n]) for n in (f"hero:body:{name}", "hero:ears", f"face:{first}", f"side:{first}")]
        heroes.bare(parts[0])
        for e, end in zip(parts[2:], ("face:", "side:")):
            e.name = f"{end}{name}"
            e.pictures = [i.resize((8, 8)) for i in e.pictures]  # nobody sees them
            e.gaze = None
        write(HEROES / f"head-{name}.glb", parts, heroes.builder(name), human=None, colliders=())
    for who in faces.CHOSEN:
        write(HEROES / f"eyes-{who}.glb", [made[n] for n in looks(who)], heroes.builder("candid"), human=None, colliders=())
    for wig in herohair.WIGS:
        write(HEROES / f"hair-{wig}.glb", [made[f"wig:{wig}"]], heroes.builder("candid"), human=None, colliders=COLLIDERS)


def main(asked):
    import faces
    from pack import COLLIDERS, write

    KEPT.mkdir(exist_ok=True)
    if asked and asked[0] == "heroes":
        return chosen(asked[1:])
    if asked and asked[0] == "clothes":
        return wardrobe(asked[1:])
    if asked and asked[0] in CREATURES:
        one = importlib.import_module(CREATURES[asked[0]])
        entries = built([f"{asked[0]}/{n}" for n in one.PARTS], [f"{asked[0]}/{a}" for a in asked[1:]])
        bones = one.grown(entries, one.skeleton(), one.FORM) if hasattr(one, "FORM") else one.skeleton()
        return write(OUT.with_name(f"{asked[0]}.glb"), entries, bones=bones, human=one.HUMAN, colliders=one.COLLIDERS)
    who = asked[0] if asked and asked[0] in ALONE else None
    if who:
        asked = asked[1:]
        one = importlib.import_module(who)
        every = ["body" + ":drawn" * getattr(one, "NECK", False) + f":{who}" * (hasattr(one, "pate") or hasattr(one, "ROWS")), f"ears:{'pointed' if who in POINTED else 'round'}{f':{who}' if hasattr(one, 'EAR') else ':drawn' if hasattr(one, 'head') else ''}", f"face:{who}", f"face:{who}:shut", *([f"face:{who}:half"] if faces.deep(who) else []), *(f"face:{who}:{m}" for m in faces.MOODS if who in MOODY and (faces.deep(who) or m not in faces.RARE)), f"hair:{who}", *([f"outfit:{who}"] if hasattr(one, "outfit") else [])]
        if faces.beheld(who):
            every[every.index(f"hair:{who}") : every.index(f"hair:{who}")] = [f"side:{who}", f"side:{who}:open"]
        if faces.deep(who):
            # A second file with the head for close-ups, which is fetched only where one is shown. Two moods are only in it.
            every = [n for n in every if n.rpartition(":")[2] not in faces.RARE]
            near = built([f"iris:{who}:close", f"face:{who}:close", *(f"face:{who}:{m}:close" for m in faces.MOODS), f"side:{who}:worried", *(f"talk:{who}:{t}" for t in faces.TALK), f"hair:{who}:close"], asked)
            for e in near:
                e.springs = []  # the file for play has them
            NEAR.mkdir(exist_ok=True)
            write(NEAR / f"{who}.glb", near, one.build, human=None, colliders=(), near=True)
        build, out = one.build, OUT.with_name(f"{who}.glb")
    else:
        every, build, out = names(), lambda p, worn=False: p, OUT
    entries = built(every, asked)
    if who:
        one.bare(entries[0])
        if faces.beheld(who):
            chest(entries[0], one.build)
    write(out, entries, build, colliders=[*COLLIDERS, *getattr(one, "PADDING", ())] if who else COLLIDERS)


if __name__ == "__main__":
    sys.path.insert(0, str(HERE))
    main(sys.argv[1:])
