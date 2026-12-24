"""Base heads: one shape is bent into the heads of a lean man, a broad man, a grown woman and so on, with the hair and the painted face."""

import numpy as np

from body import CHIN, HEAD_Z
from mesh import smooth

# `size`: of the whole head. `eyes`: how far the eyes go up, which makes the face below them longer. `cheek`, `jaw`, `chin`:
# how wide the face is there. `nose`: how far its bridge and tip come forward, in metres; `brow` and `point` the same for
# the ridge over the eyes and the chin. `neck`: how wide it is.
HEADS = {
    "young": dict(size=0.98, eyes=-0.002, cheek=0.96, jaw=0.94, chin=0.90, nose=0.0, brow=0.0, point=0.0, neck=0.97),
    "woman": dict(size=0.955, eyes=0.0065, cheek=0.955, jaw=1.00, chin=0.96, nose=0.0018, brow=0.0006, point=0.0012, neck=1.0),
    "lean": dict(size=0.93, eyes=0.0185, cheek=0.885, jaw=0.985, chin=1.16, nose=0.0048, brow=0.0024, point=0.0030, neck=1.12),
    "broad": dict(size=0.965, eyes=0.0100, cheek=1.0, jaw=1.12, chin=1.24, nose=0.0040, brow=0.0032, point=0.0034, neck=1.18),
    "old": dict(size=0.945, eyes=0.0110, cheek=0.94, jaw=0.97, chin=1.02, nose=0.0050, brow=0.0020, point=0.0020, neck=0.98),
}


def head(p, kind):
    """Bends points of the head, its hair and its face, before the body is made larger or taller."""
    f = HEADS[kind]
    p = np.asarray(p, float) * 1.0
    h = p[..., 1] - CHIN
    on = smooth(-0.045, 0.0, h)
    ahead = smooth(0.045, 0.075, p[..., 2])  # the face, not the hair behind
    # Long hair that hangs below the chin stays where it is; so does the neck, but for its width.
    bump = lambda at, wide: np.exp(-(((h - at) / wide) ** 2))
    side = 1 + (f["cheek"] - 1) * bump(0.075, 0.045) + (f["jaw"] - 1) * bump(0.030, 0.022) + (f["chin"] - 1) * bump(0.004, 0.014)
    side = 1 + (side - 1) * smooth(-0.02, 0.05, p[..., 2])
    x = p[..., 0]
    z = p[..., 2] + ahead * (
        f["nose"] * (np.exp(-((x / 0.0075) ** 2)) * (bump(0.068, 0.010) + 0.75 * bump(0.086, 0.013)))
        + f["brow"] * np.exp(-((x / 0.045) ** 2)) * bump(0.116, 0.010)
        + f["point"] * np.exp(-((x / 0.020) ** 2)) * bump(0.010, 0.012)
    )
    size = 1 + (f["size"] - 1) * on
    neck = 1 + (f["neck"] - 1) * smooth(-0.060, -0.035, h) * (1 - smooth(-0.012, 0.010, h)) * smooth(0.062, 0.052, np.hypot(x, p[..., 2] + 0.02))
    rise = f["eyes"] * np.interp(h, [0, 0.0945, 0.125, 0.237], [0, 1, 1, 0])
    p[..., 0] = x * side * size * neck
    p[..., 2] = HEAD_Z + (z - HEAD_Z) * size * neck
    p[..., 1] = CHIN + np.where(h > 0, (h + rise) * f["size"], h)
    return p
