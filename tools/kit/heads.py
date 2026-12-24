"""Base heads: one shape is bent into the heads of a lean man, a broad man, a grown woman and so on, with the hair and the painted face."""

from functools import lru_cache

import numpy as np

from body import CHIN, HEAD_Z, front_of_face
from mesh import curve, smooth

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
# millimetres. Under a short nose the upper lip comes a little forward again, the line turns in where the mouth is drawn (at 37.6,
# faces.py), comes out for a soft lower lip, never as far as the upper one, and slants back to a small clear chin. Where a mood
# opens the mouth, the line breaks (`OPENS` there).
HIGH = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 35.6, 37.6, 39.6, 42, 45, 48, 52, 56, 60, 67, 72, 78, 84, 90, 96, 102, 108, 114, 120, 130]
LINES = {
    "soft": [78.4, 80.6, 82.5, 84.0, 85.0, 85.7, 86.3, 86.9, 88.4, 89.7, 90.6, 90.3, 89.3, 88.2, 90.1, 92.6, 94.7, 95.7, 95.1, 95.1, 96.0, 100.0, 95.8, 91.4, 89.6, 88.9, 89.2, 89.9, 91.0, 92.0, 92.6, 93.2],
    "aged": [79.0, 81.2, 83.0, 84.6, 85.6, 86.4, 87.0, 87.6, 89.2, 90.4, 91.2, 90.9, 89.7, 89.0, 90.9, 93.5, 95.5, 96.4, 95.8, 95.9, 96.8, 100.8, 96.6, 91.8, 89.8, 89.0, 89.2, 89.9, 91.0, 92.0, 92.6, 93.2],
    "firm": [80.6, 82.3, 84.0, 85.4, 86.4, 87.1, 87.7, 88.3, 89.8, 91.0, 91.6, 91.3, 90.1, 89.8, 91.6, 93.9, 95.7, 96.5, 95.9, 96.1, 97.6, 102.8, 100.8, 97.4, 94.6, 92.2, 91.4, 92.0, 93.4, 94.4, 94.4, 93.6],
}

# Where the edge that shows from the front ends and the underside begins to climb, from the middle outwards, and how steeply.
UNDER, CLIMB = [0.0770, 0.0750, 0.0650, 0.0580, 0.0540], 0.28
EDGE = np.arange(0, 0.049, 0.004)  # from the middle outwards
# What each kind's chin still lacks to be round, in millimetres down: the same bow for all, that runs out into the jaw.
ROUND = {
    "woman": [0.3, 1.5, 2.2, 0.8, 1.6, 1.0, 0.4],
    "young": [0.2, 1.2, 1.8, -0.9, 1.0, 0.5, 0.4],
    "broad": [0.2, 0.5, 1.8, -0.1, 0.9, -1.0, 1.3],
    "old": [0.7, 0.7, 1.3, -1.6, 2.5, 0.4, 1.0],
    "lean": [1.1, 0.8, 1.0, 0.5, 1.0, 0.9, 1.2],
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
    # Under the nose at every millimetre, so that nothing is left there of what the first head had.
    h = np.union1d(np.arange(0, 67), HIGH) / 1000
    return h, curve(HIGH, LINES[line])(h * 1000) / 1000 - front_of_face(h * 0, h)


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
    wide = np.interp(h, [0, 0.022, 0.032, 0.050, 0.058, 0.084, 0.100], [0.020, 0.018, 0.0145, 0.0140, 0.0085, 0.0085, 0.030])
    z = p[..., 2] + ahead * np.interp(h, *_bend(f["line"]), right=0) * np.exp(-((x / wide) ** 2))
    # The corners of the mouth lie further back, or from the side the mouth would be no more than a dot.
    z = z - ahead * 0.0068 * smooth(0.002, 0.014, np.abs(x)) * smooth(0.046, 0.016, np.abs(x)) * np.exp(-(((h - 0.035) / 0.011) ** 2))
    # The chin is small: it ends a third nearer to the mouth.
    ahead = smooth(-0.02, 0.05, p[..., 2])
    # Not the hair beside it: only what lies on the face.
    ahead = ahead * smooth(0.085, 0.068, np.abs(p[..., 0])) * smooth(0.022, 0.010, p[..., 2] - front_of_face(h * 0, np.maximum(h, 0)))
    h = h + ahead * np.interp(h, [-0.040, -0.012, 0.0, 0.012, 0.038], [0, 0.0100, 0.0145, 0.0115, 0])
    # And it is a point: the jaw rises on both sides of it.
    h = h + ahead * 0.0035 * smooth(0.010, 0.050, np.abs(p[..., 0])) * bump(0.010, 0.020)
    # From the side the jaw climbs from the chin to the ear, instead of running level.
    back = np.clip((0.060 - z) / 0.066, 0, 1.15)
    back = back**2 / (back + 0.22) * 1.2  # it leaves the chin in a curve: a small round chin, not a point
    on_skin = smooth(0.090, 0.080, np.abs(p[..., 0])) * smooth(-0.045, -0.020, p[..., 2])
    h = h + on_skin * 0.030 * back * np.interp(h, [-0.050, -0.012, 0.0, 0.020, 0.075], [0, 0.55, 1, 0.8, 0])
    # The underside climbs right behind the edge that shows from the front, or the jaw would look heavy.
    behind = np.maximum(np.interp(np.abs(x), [0, 0.010, 0.020, 0.030, 0.040], UNDER) - z, 0)
    h = h + on_skin * CLIMB * behind**2 / (behind + 0.002) * smooth(0.050, 0.022, behind) * smooth(0.045, 0.030, np.abs(x)) * smooth(0.034, 0.022, h)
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
