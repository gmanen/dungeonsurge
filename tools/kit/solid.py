"""Living shapes for bodies that are not people: a few round solids melted into each other, and nets cast over them.

A solid is a function from points to how far outside it they are. `skin` wraps a net round one, row by row
along a line inside it, so that muzzles, calves and knuckles grow out of one surface and can still be painted.
"""

import math

import numpy as np

from mesh import spline, unit


def ball(at, size, turn=None):
    """An egg: `size` its half axes; `turn`: its own axes as rows."""
    at, size = np.asarray(at, float), np.broadcast_to(np.asarray(size, float), 3)

    def f(p):
        q = p - at
        if turn is not None:
            q = q @ np.asarray(turn).T
        a = np.linalg.norm(q / size, axis=-1)
        b = np.linalg.norm(q / size**2, axis=-1)
        return a * (a - 1) / np.maximum(b, 1e-9)

    return f


def bar(a, b, ra, rb=None):
    """A rounded bar between two places, thicker at one end."""
    a, b, rb = np.asarray(a, float), np.asarray(b, float), ra if rb is None else rb

    def f(p):
        d = b - a
        t = np.clip((p - a) @ d / (d @ d), 0, 1)
        return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)

    return f


def melt(k, *solids):
    """All of them as one; they run into each other over `k` metres."""

    def f(p):
        d = solids[0](p)
        for s in solids[1:]:
            e = s(p)
            h = np.clip(0.5 + 0.5 * (d - e) / k, 0, 1)
            d = d * (1 - h) + e * h - k * h * (1 - h)
        return d

    return f


def cut(k, solid, *holes):
    """Hollows pressed into a solid, their edges as soft as `k`."""

    def f(p):
        d = solid(p)
        for s in holes:
            e = -s(p)
            h = np.clip(0.5 - 0.5 * (d - e) / k, 0, 1)
            d = d * (1 - h) + e * h + k * h * (1 - h)
        return d

    return f


def twins(make):
    """The same thing on both sides: `make(m)` with m 1 (left) and -1."""
    return make(1), make(-1)


def cast(solid, start, way, far):
    """Where rays that come from `far` out along `way` back to `start` meet the solid."""
    t = np.full(way.shape[:-1], float(far))
    for _ in range(70):
        t = np.maximum(t - 0.7 * solid(start + way * t[..., None]), 0.0005)
    return start + way * t[..., None]


def skin(solid, line, around, up=(0, 1, 0), far=0.5):
    """A net round a limb: a row of points at each place of `line`, at the angles `around` it (0 towards `up`)."""
    line = np.asarray(line, float)
    t = unit(np.gradient(line, axis=0))
    side = unit(np.cross(t, np.broadcast_to(up, line.shape)))
    top = np.cross(side, t)
    way = top[:, None] * np.cos(around)[None, :, None] + side[:, None] * np.sin(around)[None, :, None]
    return cast(solid, line[:, None], way, far)


def over(net, w, h):
    """The place on the net under every pixel of a picture of it."""
    rows, cols, _ = net.shape
    r, c = (np.arange(h) + 0.5) / h * (rows - 1), (np.arange(w) + 0.5) / w * (cols - 1)
    r0, c0 = np.minimum(r.astype(int), rows - 2), np.minimum(c.astype(int), cols - 2)
    fr, fc = (r - r0)[:, None, None], (c - c0)[None, :, None]
    at = lambda i, j: net[np.ix_(r0 + i, c0 + j)]
    return (at(0, 0) * (1 - fc) + at(0, 1) * fc) * (1 - fr) + (at(1, 0) * (1 - fc) + at(1, 1) * fc) * fr


def hollows(p, net, solid, tint, reach=0.03, at=0.62, soft=0.06):
    """Flat shade with an edge where the solid closes in on itself: under a brow, behind a jaw."""
    q = over(net, p.w, p.h)
    e = 1e-3
    n = unit(np.stack([solid(q + d) - solid(q - d) for d in np.eye(3) * e], -1))
    open_ = solid(q + n * reach) / reach
    m = np.clip((at - open_) / soft + 0.5, 0, 1)
    return wash(p, m, tint)


def wash(p, m, tint):
    """Lays a tint over a picture, as strongly as `m` says pixel by pixel."""
    from PIL import Image

    rgb = np.asarray(p.rgb, np.float32) * (1 - m[..., None] + m[..., None] * np.array(tint, np.float32))
    p.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    p._draw()
    return p


def ragged(n, seed, deep, every=4):
    """How much longer a torn hem hangs at each of `n` places: uneven teeth, `every` places one."""
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for k in range(0, n, every):
        size = rng.uniform(0.25, 1)
        for j in range(every):
            if k + j < n:
                out[k + j] = size * (1 - abs(j - every / 2 + rng.uniform(-0.6, 0.6)) / (every / 2))
    return np.maximum(out, -0.3) * deep


def bent(points, n):
    return spline(np.asarray(points, float), n)


def around(n, lo=-math.pi, hi=math.pi):
    return np.linspace(lo, hi, n)
