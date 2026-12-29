"""TRIAL: the bare base body, as a plain mannequin in a vest and shorts, for looking at the settings of `bodies.ts` in the client.

    python3 tools/kit/build.py clothes mannequin
"""

import numpy as np

from body import ANKLE, angles, hand, leg, leg_point, ring, sleeve, trouser, trunk
from mesh import smooth
from outfits import hip_weights, stitches, weave
from body import shell

VEST, EDGE = "#8f97a3", "#6d7480"


def bare_foot(a, y):
    """A foot without a shoe: a narrow heel, an instep that slopes down to the toes, the big one on the inside."""
    at = lambda *v: np.interp(y, [0.0, 0.007, 0.02, 0.034, 0.05, 0.07, 0.09, 0.12], v)
    half = at(0.034, 0.038, 0.039, 0.036, 0.032, 0.029, 0.027, 0.027)
    front = at(0.146, 0.153, 0.152, 0.126, 0.096, 0.066, 0.048, 0.038)
    back = at(0.036, 0.042, 0.045, 0.044, 0.040, 0.036, 0.034, 0.034)
    x, z = ring(a, half, front, back, 2.3)
    inner = -x / half
    toes = smooth(0.09, 0.13, z)
    z = z + toes * (0.010 * inner - 0.006 * (1 - np.abs(np.sin(2.5 * np.pi * (inner + 1) / 2 * 1.0))) * smooth(0.034, 0.015, y))
    # Wide at the ball, narrow at the heel and in the arch.
    x = x * (0.80 + 0.32 * smooth(-0.01, 0.09, z) - 0.12 * smooth(0.10, 0.15, z))
    low = np.stack([x + ANKLE[0], y, z - 0.02], -1)
    t = smooth(0.085, 0.125, y)[..., None]
    return low * (1 - t) + leg_point(a, y, 0.0) * t


def outfit(s):
    skin = lambda w, h: s.patch(w, h, (2, 200)).shade(lambda u, v: 1.02 - 0.05 * v)
    # --- skin: arms, hands, legs, feet ---
    m = s.part.mark()
    hand(s.part, skin(120, 120))
    sleeve(s.part, np.linspace(0.150, 0.626, 30), 0.0, skin(300, 400), cols=33)
    trouser(s.part, np.linspace(0.92, 0.13, 46), 0.0, skin(300, 480), cols=33)
    y = np.array([0.16, 0.145, 0.13, 0.115, 0.10, 0.085, 0.07, 0.057, 0.045, 0.034, 0.024, 0.015, 0.007, 0.0])
    aa, yy = np.meshgrid(angles(61), y)
    foot = bare_foot(aa, yy)
    foot = np.concatenate([foot, np.repeat(foot[-1].mean(0)[None, None], 61, 1)])
    s.part.grid(foot, skin(200, 120), leg, away=(ANKLE[0], 0.05, 0.02))
    s.part.mirror(m)
    shell(s.part, np.linspace(1.425, 1.28, 14), -0.0015, skin(300, 120), cols=49)
    # --- a vest and shorts ---
    v = s.patch(700, 460, VEST)
    weave(v, 3, 0.01)
    v.rect(0, 0.0, 1, 0.022, EDGE)
    low = np.linspace(0, 1, 34)
    a = angles(65)
    aa, tt = np.meshgrid(a, low)
    # Cut out round the neck.
    top = 1.392 - 0.052 * np.exp(-((aa / 0.55) ** 2)) - 0.012 * np.exp(-(((np.abs(aa) - np.pi) / 0.6) ** 2))
    from body import torso

    p = torso(aa, top + (0.965 - top) * tt, 0.0045 + 0.002 * smooth(0.9, 1.0, tt))
    s.part.sheet(p, 0.003, v, trunk, away=np.stack([low * 0, p[..., 1].mean(1), low * 0], 1), lining_patch=s.plain(EDGE))
    c = s.patch(400, 240, EDGE)
    weave(c, 5, 0.01)
    shell(s.part, np.linspace(1.0, 0.842, 12), 0.0035, c, weights=hip_weights, cols=49)
    m = s.part.mark()
    d = s.patch(300, 240, EDGE)
    weave(d, 6, 0.01)
    # Under the seat of the shorts as far as that goes, or the two would show through each other.
    y = np.linspace(0.93, 0.72, 22)
    trouser(s.part, y, np.interp(y, [0.72, 0.80, 0.845, 0.93], [0.006, 0.0045, 0.002, 0.0008]), d, cols=33)
    trouser(s.part, [0.72, 0.721, 0.74], [0.006, 0.001, -0.002], s.plain(EDGE), cols=33)
    s.part.mirror(m)
