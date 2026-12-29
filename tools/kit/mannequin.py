"""TRIAL: the bare base body, as a plain mannequin in a vest and shorts, for looking at the settings of `bodies.ts` in the client.

    python3 tools/kit/build.py clothes mannequin

One skin from the neck to the fingers and toes (`skin.py` makes it). The vest and the shorts are the same skin again, a little
further out; at their edges they dip below it, so nothing can poke through, whatever the body and the pose.
"""

from pathlib import Path

import numpy as np

from mesh import smooth, weld_normals

VEST, EDGE = "#8f97a3", "#6d7480"
SKIN = np.load(Path(__file__).with_name("skin.npz"))
BONES = [str(b) for b in SKIN["names"]]
P, FACES, PULLS, NAIL = SKIN["points"].astype(float), SKIN["faces"].astype(int), SKIN["weights"] / 255, SKIN["nail"]
MIDDLE = P[:, 0] == 0


N = len(P)
TWIN = np.where(MIDDLE, np.arange(N), np.arange(N) + N)
BOTH = np.concatenate([FACES, TWIN[FACES][:, ::-1]])
# Points in the middle are there once, and go with both sides alike.
SHARES = {b: np.concatenate([k, k]) for b, k in zip(BONES, PULLS.T) if not b.startswith("left")}
for b, k in zip(BONES, PULLS.T):
    if b.startswith("left"):
        SHARES[b] = np.concatenate([k, k * 0])
        SHARES["right" + b[4:]] = np.concatenate([k * MIDDLE, k])


def layer(part, patch, u, out=0.0, shows=None, line=1.0, points=P, v=0.5):
    """The skin, `out` metres further out; `u`: where on the patch each point is; `shows`: which triangles of the left half."""
    whole = lambda k: np.tile(np.broadcast_to(k, (N,)), 2)
    p = np.concatenate([points, points * [-1, 1, 1]])
    normals = weld_normals(p, BOTH)
    p = p + normals * whole(out)[:, None]
    p[whole(MIDDLE), 0] = 0
    faces = BOTH if shows is None else BOTH[np.tile(shows, 2)]
    used = np.unique(faces)
    st = np.stack([np.clip(whole(u), 0.02, 0.98), whole(v)], 1)[used]
    pulls = {b: k[used] for b, k in SHARES.items()}
    part.chunks.append([p[used], normals[used], (patch, st), np.searchsorted(used, faces), lambda _: pulls, whole(line)[used]])


def snapped(p, inside):
    """Moves the points nearest to the edge of a piece of clothing onto it, so that it runs along the net without teeth."""
    e = np.unique(np.sort(np.concatenate([FACES[:, [0, 1]], FACES[:, [1, 2]], FACES[:, [2, 0]]]), 1), axis=0)
    p = p.copy()
    for _ in range(3):
        d = inside(p)
        a, b = e[(d[e[:, 0]] > 0) != (d[e[:, 1]] > 0)].T
        t = d[a] / (d[a] - d[b])
        who, to, far = np.where(t < 0.5, a, b), p[a] + (p[b] - p[a]) * t[:, None], np.minimum(t, 1 - t)
        far = np.where(MIDDLE[who] & (np.abs(to[:, 0]) > 1e-9), 9, far)
        order = np.argsort(-far)
        order = order[far[order] < 1]
        p[who[order]] = to[order]
    return p


def vest(p):
    """How far each point is inside the edge of the vest: the neck, the armholes, the hem."""
    x, y, z = p.T
    top = np.sqrt(x**2 + (y - 1.445) ** 2 + (z - 0.022) ** 2) - 0.098
    hole = (np.hypot((x - 0.185) / 0.062, (y - 1.325) / 0.088) - 1) * 0.07
    return np.minimum(np.minimum(np.where(y > 1.43, -1, top), np.where(x > 0.185, -1, hole)), y - 0.955)


def shorts(p):
    return np.minimum(p[:, 1] - 0.72, 1.0 - p[:, 1])


def outfit(s):
    p = snapped(snapped(P, vest), shorts)
    x, y, z = p.T
    v, h = vest(p), shorts(p)
    covered = np.maximum(v, np.where(y < 0.99, h, -1))
    # Thin lines where things are small: fingers and toes.
    line = np.where((x > 0.70) | ((y < 0.05) & (z > 0.09)), 0.45, 1.0)
    # The shadow of the head on the neck is soft, or the neck would look cut off where it begins.
    skin = s.patch(200, 120, (2, 200)).shade(lambda u, v: (1.0 + 0.10 * smooth(0.45, 0.6, u)) * (1 - 0.13 * smooth(0.1, 0.9, v)))
    dark = 0.04 + 0.92 * smooth(1.425, 1.475, y - 0.02 * smooth(0.02, -0.05, z))
    layer(s.part, skin, NAIL * 0.9 + 0.05, shows=(covered[FACES] < 0.02).any(1), line=line, points=p, v=dark)
    for d, colour, thick in ((h, EDGE, 0.0045), (v, VEST, 0.0065)):
        patch = s.patch(400, 24, colour)
        patch.rect(0, 0, 0.16, 1, EDGE)
        layer(
            s.part,
            patch,
            d / 0.05,
            thick * smooth(-0.001, 0.010, d) + 0.0006,
            (d[FACES] > -1e-6).all(1),
            line=np.where((x < 0.05) & (y < 0.92), 0.0, 1.0),
            points=p,
        )
