"""Base heads: one shape is bent into the heads of a lean man, a broad man, a grown woman and so on, with the hair and the painted face."""

from functools import lru_cache

import numpy as np

from body import CHIN, HEAD_Z, front_of_face
from mesh import smooth

# `size`: of the whole head. `eyes`: how far the eyes go up, which makes the face below them longer. `cheek`, `jaw`, `chin`:
# how wide the face is there. `line`: which profile. `neck`: how wide it is. `slim`: how much slimmer
# the face is than the first one was (SLIM).
HEADS = {
    "young": dict(size=0.98, eyes=0.0085, cheek=0.96, jaw=0.92, chin=0.70, line="soft", neck=0.97, slim=0.92),
    "woman": dict(size=0.955, eyes=0.0085, cheek=0.93, jaw=0.85, chin=0.74, line="soft", neck=1.0, slim=1.16),
    "lean": dict(size=0.93, eyes=0.0170, cheek=0.885, jaw=0.985, chin=0.90, line="firm", neck=1.12, slim=1.00),
    "broad": dict(size=0.965, eyes=0.0130, cheek=0.99, jaw=1.12, chin=0.88, line="firm", neck=1.18, slim=0.85),
    "old": dict(size=0.945, eyes=0.0090, cheek=0.94, jaw=0.99, chin=0.86, line="aged", neck=0.98, slim=0.95),
}
# The middle of the face from the chin up, as one drawn line: how far forward it lies, by the height over the chin, in
# millimetres. A short nose, lips that hardly stand out, and from them one shallow curve back to the throat: the chin lies behind the lips.
HIGH = [0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84, 90, 96, 102, 108, 114, 120, 130]
LINES = {
    "soft": [58, 69, 75.0, 77.2, 78.2, 79.6, 82.6, 83.6, 83.2, 85.4, 92.4, 101.6, 98.0, 93.6, 90.9, 89.5, 89.2, 89.9, 91.0, 92.0, 92.6, 93.2],
    "aged": [54, 65, 71.4, 73.8, 75.4, 77.8, 81.6, 83.2, 83.0, 85.4, 92.6, 102.0, 98.4, 93.8, 91.0, 89.5, 89.2, 89.9, 91.0, 92.0, 92.6, 93.2],
    "firm": [64, 75, 81.6, 84.4, 85.2, 85.8, 86.9, 87.3, 87.0, 88.0, 93.4, 101.4, 99.8, 97.0, 94.4, 92.2, 91.4, 92.0, 93.4, 94.4, 94.4, 93.6],
}

# The lips, over that line: how far forward, by the height, both in millimetres. The upper one stands out most, the lower
# one a little less, with a crease where they meet and a dip above and below. Only the profile shows it: nothing moves sideways.
LIPS = [14, 17, 20, 23, 25.5, 28, 30.5, 33, 35.6, 37.6, 39.6, 41.8, 44.4, 47.5, 52]
FULL = {
    "soft": [0, -0.8, -1.4, 0.4, 3.2, 5.4, 6.1, 5.0, 1.6, 2.5, 3.1, 2.3, 0.4, -0.5, 0],
    "aged": [0, -0.6, -1.2, 0.3, 2.8, 4.9, 5.6, 4.3, 1.1, 1.8, 2.2, 1.5, 0.2, -0.3, 0],
    "firm": [0, -0.8, -1.4, 0.0, 1.9, 3.3, 3.8, 3.0, 0.9, 1.7, 2.2, 1.6, 0.2, -0.3, 0],
}

EDGE = np.arange(0, 0.049, 0.004)  # from the middle outwards
# What each kind's chin still lacks to be round, in millimetres down: the same bow for all, that runs out into the jaw.
ROUND = {
    "woman": [0.3, 0.0, -0.1, -0.1, 0.8, 0.9, 0.3],
    "young": [0.2, -0.3, -0.7, -0.8, 0.0, 0.4, 0.3],
    "broad": [0.2, 0.4, -0.2, -0.4, -0.7, -0.4, 0.0],
    "old": [0.7, 0.0, -0.8, -0.8, -0.4, 0.4, 0.3],
    "lean": [1.1, 0.4, -0.7, -0.6, -0.7, 0.5, 0.4],
}

# From the front the face is hardly wider than the eyes, and runs from under them in one clean line down to the chin. By
# the height over the tip of the chin: how wide half of it was, and how much of that goes, in millimetres. The eyes, the nose and
# the mouth keep their size, and what lies outside the face, the ears and the hair, moves in with it.
TIP = 0.014
UP = np.array([-60, -14, 0, 5, 10, 20, 30, 40, 50, 60, 70, 90, 110, 130, 160, 200]) / 1000
WIDE = np.array([60, 30, 12, 18, 25, 36, 47, 57, 65, 71, 75, 79, 80, 80, 78, 70]) / 1000
SLIM = np.array([0, 0, 1.8, 2.2, 2.2, 1.6, 2.6, 3.9, 5.2, 7.8, 9.6, 10.2, 8.4, 6.2, 3.2, 0]) / 1000


@lru_cache
def _bend(line):
    """How far the middle of the face moves for a profile."""
    h = np.array(HIGH) / 1000
    return h, np.array(LINES[line]) / 1000 - front_of_face(h * 0, h)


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
    # The nose is narrow; the lips, the chin and the brow move with the cheeks beside them.
    wide = np.interp(h, [0, 0.050, 0.058, 0.084, 0.100], [0.020, 0.020, 0.0085, 0.0085, 0.030])
    z = p[..., 2] + ahead * np.interp(h, *_bend(f["line"]), right=0) * np.exp(-((x / wide) ** 2))
    z = z + ahead * np.interp(h * 1000, LIPS, FULL[f["line"]], left=0, right=0) / 1000 * np.exp(-((np.abs(x) / 0.0125) ** 2.4))
    # The corners of the mouth lie further back, or from the side the mouth would be no more than a dot.
    z = z - ahead * 0.0022 * smooth(0.004, 0.015, np.abs(x)) * smooth(0.040, 0.020, np.abs(x)) * np.exp(-(((h - 0.035) / 0.011) ** 2))
    # The chin is small: it ends a third nearer to the mouth.
    ahead = smooth(-0.02, 0.05, p[..., 2])
    # Not the hair beside it: only what lies on the face.
    ahead = ahead * smooth(0.085, 0.068, np.abs(p[..., 0])) * smooth(0.022, 0.010, p[..., 2] - front_of_face(h * 0, np.maximum(h, 0)))
    h = h + ahead * np.interp(h, [-0.040, -0.012, 0.0, 0.012, 0.038], [0, 0.0100, 0.0145, 0.0115, 0])
    # And it is a point: the jaw rises on both sides of it.
    h = h + ahead * 0.0035 * smooth(0.010, 0.050, np.abs(p[..., 0])) * bump(0.010, 0.020)
    # From the side the jaw climbs from the chin to the ear, instead of running level.
    back = np.clip((0.060 - p[..., 2]) / 0.066, 0, 1.15)
    back = back**2 / (back + 0.22) * 1.2  # it leaves the chin in a curve: a small round chin, not a point
    on_skin = smooth(0.090, 0.080, np.abs(p[..., 0])) * smooth(-0.045, -0.020, p[..., 2])
    h = h + on_skin * 0.030 * back * np.interp(h, [-0.050, -0.012, 0.0, 0.020, 0.075], [0, 0.55, 1, 0.8, 0])
    # The tip is round, as wide as the middle of the mouth, and the edge bends evenly from there to the ear: only what lies
    # near the edge comes down for it, the mouth stays.
    out = np.abs(x * side)
    edge = np.interp(out, EDGE, [15, 16, 18.5, 21.5, 25, 28, 30.5, 33, 35.5, 38, 41, 44, 47]) / 1000
    tip = np.interp(out, EDGE, [0, 1.0, 2.9, 4.5, 5.3, 5.3, 4.8, 4.1, 3.4, 2.5, 1.6, 0.7, 0]) / 1000
    tip = tip + np.interp(out, EDGE[:8], [*ROUND[kind], 0]) / 1000
    h = h - tip * smooth(-0.015, 0.010, p[..., 2]) * smooth(0.024, 0.004, h - edge) * smooth(-0.020, 0.004, h)
    size = 1 + (f["size"] - 1) * on
    neck = 1 + (f["neck"] - 1) * smooth(-0.060, -0.035, h) * (1 - smooth(-0.012, 0.010, h)) * smooth(0.062, 0.052, np.hypot(x, p[..., 2] + 0.02))
    rise = f["eyes"] * np.interp(h, [0, 0.0945, 0.125, 0.237], [0, 1, 1, 0])
    over = h - TIP
    out = np.abs(x * side)
    share = out / (np.interp(over, UP, WIDE) * f["cheek"])
    begins = np.interp(over, [0.030, 0.070], [0.60, 0.74])  # beside the eyes and beside the chin
    slim = f["slim"] * np.interp(over, UP, SLIM)
    slim = slim * smooth(0, 1, (share - begins) / (1 - begins))
    p[..., 0] = np.sign(x) * (out - slim) * size * neck
    p[..., 2] = HEAD_Z + (z - HEAD_Z) * size * neck
    p[..., 1] = CHIN + np.where(h > 0, (h + rise) * f["size"], h)
    return p


def unbent(aim, kind):
    """Where points have to be for `head` to put them at `aim`: for what hangs past the narrow jaw in one line."""
    p = aim * 1.0
    for _ in range(80):
        p = p + 0.6 * (aim - head(p, kind))
    return p


def fit(part, start, kind):
    """What is worn on the head goes with its shape: every surface of `part` since `start` (a length of `chunks`)."""
    for chunk in part.chunks[start:]:
        chunk[0] = head(chunk[0], kind)
