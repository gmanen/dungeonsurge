"""TRIAL: the bare base body, as a plain mannequin in a vest and shorts, for looking at the settings of `bodies.ts` in the client.

    python3 tools/kit/build.py clothes mannequin
"""

import numpy as np

from body import ANKLE, angles, boot_point, hand, leg, sleeve, trouser, trunk
from mesh import smooth
from outfits import hip_weights, stitches, weave
from body import shell

VEST, EDGE = "#8f97a3", "#6d7480"


def outfit(s):
    skin = lambda w, h: s.patch(w, h, (2, 200)).shade(lambda u, v: 1.02 - 0.05 * v)
    # --- skin: arms, hands, legs, feet ---
    m = s.part.mark()
    hand(s.part, skin(120, 120))
    sleeve(s.part, np.linspace(0.150, 0.626, 30), 0.0, skin(300, 400), cols=33)
    trouser(s.part, np.linspace(0.92, 0.13, 46), 0.0, skin(300, 480), cols=33)
    y = np.array([0.15, 0.125, 0.10, 0.08, 0.065, 0.05, 0.035, 0.02, 0.008, 0.0])
    aa, yy = np.meshgrid(angles(29), y)
    foot = boot_point(aa, yy, np.full_like(aa, -0.003))
    foot = np.concatenate([foot, np.repeat(foot[-1].mean(0)[None, None], 29, 1)])
    s.part.grid(foot, skin(200, 120), leg, away=(ANKLE[0], 0.05, 0.02))
    s.part.mirror(m)
    shell(s.part, np.linspace(1.425, 1.28, 14), 0.0005, skin(300, 120), cols=49)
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
    trouser(s.part, np.linspace(0.93, 0.72, 14), np.linspace(0.0035, 0.006, 14), d, cols=33)
    trouser(s.part, [0.72, 0.721, 0.74], [0.006, 0.001, -0.002], s.plain(EDGE), cols=33)
    s.part.mirror(m)
