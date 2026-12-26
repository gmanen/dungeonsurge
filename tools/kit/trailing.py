"""What trails behind somebody who moves and settles when they stop: loose hair, and the hem of a robe. Both are strings of
bones, and how much a point goes with each string follows from its place alone, so parts that lie on one another stay so."""

import re

import numpy as np

from body import CHIN
from planes import U


def loose(h, at, down=((23, 6), (14, 7), (6, 7.5), (-2, 7.5)), free=(40, 75), stiff=3.6, gravity=0.10, drag=0.36, radius=0.015):
    """
    Hair (`Locks`) that swings as one soft mass. `at`: the angles of its strings round the head, 0 ahead. `down`: the joints of
    each, as (height over the chin, how far off the head) in units of `U`; the hair moves from about the first of them on.
    `free`: ahead of the first angle it hardly moves, since it hangs before the face, and from the second on it is free.
    Returns the weights for all locks.
    """
    n, joints = len(at), len(down)
    rows = [[tuple(map(float, h.skin(a, y, o)[0])) for y, o in down] for a in at]
    names = [[f"{h.name}:loose{k}-{i}" for i in range(joints)] for k in range(n)]
    for own, row in zip(names, rows):
        for i, p in enumerate(row):
            h.bones[own[i]] = ("head" if i == 0 else own[i - 1], p)
        h.springs.append({"joints": own, "stiff": stiff, "gravity": gravity, "drag": drag, "radius": radius})
    order = sorted(range(n), key=lambda k: at[k] % 360)  # round the back, from left to right
    turns = [0, *(at[k] % 360 for k in order), 360]
    high, long = down[0][0] + 1, (down[0][0] - down[-1][0]) * 0.36

    def weights(p):
        a = np.degrees(np.arctan2(p[:, 0], p[:, 2]))
        c = np.interp(np.where(a < 0, a + 360, a), turns, [0, *range(n), n - 1])
        j = np.clip((high - (p[:, 1] - CHIN) / U) / long, 0, joints - 1.4)
        hold = 1 - np.clip(j * 1.1, 0, 1) * np.interp(np.abs(a), free, [0, 1])
        j = np.clip(j - 0.7, 0, joints - 2.4)
        out = {"head": hold}
        for turn, k in enumerate(order):
            for i in range(joints - 1):
                out[names[k][i]] = np.clip(1 - np.abs(c - turn), 0, 1) * np.clip(1 - np.abs(j - i), 0, 1) * (1 - hold)
        return out

    return weights


def hem(s, low, stiff=2.2, drag=0.16, radius=0.02):
    """
    Lets the lower part of long cloth swing on top of going with the legs. `low`: what `s.drops(...)` returned; use what this
    returns in its place. The game loosens or tightens these strings by a person's `gait.trail` (scene/stances.ts), which
    finds them by "sway-" in their names.
    """
    own = {}
    for drop in [b for b in s.bones if "Drop" in b]:
        end = re.sub(r"Drop\d+", "Hem", drop)
        names = [f"{s.name}:sway-{end}-{i}" for i in (0, 1)]
        s.bones[names[0]] = (drop, s.bones[drop][1])
        s.bones[names[1]] = (names[0], s.bones[end][1])
        s.springs.append({"joints": names, "stiff": stiff, "gravity": 0.0, "drag": drag, "radius": radius})
        own[drop] = names[0]
    return lambda v: {own.get(b, b): w for b, w in low(v).items()}
