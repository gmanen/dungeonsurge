"""Bare hands and forearms for clothes, cut from the one skin of a whole body (`skin.py`), so that both have the same."""

from pathlib import Path

import numpy as np

from body import WRIST
from mesh import smooth, weld_normals

SKIN = np.load(Path(__file__).with_name("skin.npz"))
BONES = [str(b) for b in SKIN["names"]]
P, FACES, PULLS, NAIL = SKIN["points"].astype(float), SKIN["faces"].astype(int), SKIN["weights"] / 255, SKIN["nail"]
NORMALS = weld_normals(P, FACES)


def hand(part, patch, grow=0.0, start=0.588, nails=None):
    """The left hand and the arm from `start` on. `grow`: metres further out, for a glove, or for each of the points `P`. `nails`: a patch for them."""
    small = smooth(WRIST[0] + 0.07, WRIST[0] + 0.10, P[:, 0])
    p = P + NORMALS * (grow * (1 - 0.35 * small))[:, None]
    here = (P[FACES, 0] > start).any(1) & (P[FACES, 0] > start - 0.03).all(1) & (P[FACES, 1] > 1.2).all(1)
    nail = (NAIL[FACES] > 0.4).all(1) & (nails is not None)
    for which, on in ((here & ~nail, patch), (here & nail, nails)):
        if not which.any():
            continue
        used = np.unique(FACES[which])
        q = p[used]
        st = np.stack([0.5 + (q[:, 2] - WRIST[2]) / 0.13, (q[:, 0] - start) / (0.80 - start)], 1)
        pulls = {b: k for b, k in zip(BONES, PULLS[used].T) if k.any()}
        part.chunks.append(
            [q, NORMALS[used], (on, np.clip(st, 0.02, 0.98)), np.searchsorted(used, FACES[which]), lambda _, pulls=pulls: pulls, 1 - 0.55 * small[used]]
        )
