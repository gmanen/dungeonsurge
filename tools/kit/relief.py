"""Detail with real shape: scales, padding and cords laid over a surface that a garment's grid of points gives."""

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from mesh import smooth, unit


class Surface:
    """A garment's points as a surface: `at(u, v)`, u along a row and v from row to row, both 0 to 1."""

    def __init__(self, grid, away=None):
        self.g = np.asarray(grid, float)
        du, dv = np.gradient(self.g, axis=1), np.gradient(self.g, axis=0)
        n = unit(np.cross(du, dv))
        middle = self.g.reshape(-1, 3).mean(0) if away is None else np.asarray(away, float)
        out = (self.g - middle) * [1, 0, 1]
        self.n = n if np.sum(n * out) > 0 else -n

    def _pick(self, what, u, v):
        rows, cols, _ = self.g.shape
        x, y = np.clip(u, 0, 1) * (cols - 1), np.clip(v, 0, 1) * (rows - 1)
        i, j = np.minimum(x.astype(int), cols - 2), np.minimum(y.astype(int), rows - 2)
        a, b = (x - i)[..., None], (y - j)[..., None]
        return (what[j, i] * (1 - a) + what[j, i + 1] * a) * (1 - b) + (what[j + 1, i] * (1 - a) + what[j + 1, i + 1] * a) * b

    def at(self, u, v):
        return self._pick(self.g, u, v)

    def normal(self, u, v):
        return unit(self._pick(self.n, u, v))


# A scale's outline from its upper left corner down round its tip, in shares of its half width and its length.
SCALE = np.array([(-0.86, 0.0), (-1.0, 0.36), (-0.97, 0.62), (-0.72, 0.85), (-0.34, 0.965), (0.0, 1.0), (0.34, 0.965), (0.72, 0.85), (0.97, 0.62), (1.0, 0.36), (0.86, 0.0)])


def scales(part, surface, across, down, patches, weights, seed=0, loop=False, lift=0.009, dome=0.0035, thick=0.0028, keep=None):
    """Rows of separate scales over a surface, each row's tips over the next one's roots.

    No two lie quite alike, some are chipped, and each is one flat plane with a bevel round it, so that it takes the
    light as a whole. `patches`: for a plain one, and others for some. `keep(u, v)`: leaves out scales that nobody sees.
    """
    rng = np.random.default_rng(seed)
    w, tall = 1 / across, 1 / down
    for j in range(down - 1, -1, -1):
        for i in range(across if loop or j % 2 == 0 else across + 1):
            mid = (i + (0.5 if j % 2 == 0 else 0.0)) * w
            v0 = (j - 0.12) * tall
            if keep and not keep(mid, v0 + 0.5 * tall):
                continue
            line = SCALE * [1.03 * rng.uniform(0.95, 1.04), 1]
            if rng.random() < 0.09:  # a chip out of its edge
                line[rng.integers(2, 9)] *= [0.80, 0.90]
            turn = rng.normal(0, 0.05)
            long = 1.50 * tall * rng.uniform(0.95, 1.05)
            tip = rng.uniform(0.85, 1.2)
            lean = rng.normal(0, 0.0016)
            rings, planes = [], []
            for k, out in ((1.0, -thick), (1.0, 0.0), (0.84, thick * 0.55), (0.0, thick * 0.55 + dome)):
                x, y = (line[:, 0] * k), 0.5 + (line[:, 1] - 0.5) * k
                u, v = mid + (x + turn * (y - 0.3)) * w * 0.5, v0 + y * long
                u = u % 1.0 if loop else np.clip(u, 0, 1)
                n = surface.normal(np.full(len(x), mid % 1.0), np.full(len(x), min(1, v0 + 0.5 * long)))
                up = 0.0025 + lift * tip * y + lean * x + out
                past = np.maximum(v - 1, 0)  # beyond the hem it hangs on straight
                p = surface.at(u, v) + n * up[:, None]
                p[:, 1] -= past * np.linalg.norm(surface.g[-1, 0] - surface.g[0, 0])
                rings.append(np.vstack([p, p[:1]]))
            rings = np.array(rings)
            q = rings[2]
            face = unit(np.cross(q[5] - q[0], q[9] - q[1]))
            face = face if face @ n[0] > 0 else -face
            patch = patches[0] if rng.random() < 0.70 else patches[int(rng.integers(1, len(patches)))]
            # All of it goes with the bones of its middle: bent, it would take the light in a smear.
            whole = rings[2].mean(0)
            part.grid(rings, patch, lambda q, c=whole: {k: np.full(len(q), w[0]) for k, w in weights(c[None]).items()}, away=rings[0].mean(0) - n[0] * 0.03)
            c = part.chunks[-1]
            m = rings.shape[1]
            rim = unit(rings[1] - rings[1].mean(0))
            # Hardly bowed: enough for a hard glint to cross some of them, as on polished bronze.
            c[1] = np.concatenate([rim, unit(face * 0.75 + rim * 0.66), unit(face + rim * 0.20), np.tile(face, (m, 1))])
            c[5] = 0.55


# --- padding ----------------------------------------------------------------------------------------------------------------


def lozenges(u, v, across, down):
    """Where a point lies in a quilt: its two seams are where either number is whole."""
    return u * across - v * down, u * across + v * down


def puff(u, v, across, down):
    """How full the padding is, 0 on the seams to 1 in the middle."""
    a, b = lozenges(u, v, across, down)
    return np.abs(np.sin(np.pi * a) * np.sin(np.pi * b)) ** 0.85


def quilted(p, across, down, seam):
    """The seams of a quilt on its picture: sunk, with each stitch standing out."""
    def high(u, v):
        a, b = lozenges(u, v, across, down)
        off = lambda x: np.abs(x - np.round(x))
        da, db = off(a), off(b)
        d, along = np.minimum(da, db), np.where(da < db, b, a)
        groove = -1.5 * np.exp(-((d / 0.045) ** 2))
        stitch = 1.5 * np.exp(-((d / 0.024) ** 2)) * smooth(-0.1, 0.5, np.cos(along * 2 * np.pi * 7))
        return groove + stitch

    p.emboss(high)

    def dark(u, v):
        a, b = lozenges(u, v, across, down)
        d = np.minimum(np.abs(a - np.round(a)), np.abs(b - np.round(b)))
        return 1 - (1 - seam) * smooth(0.022, 0.006, d)

    return p.shade(dark)


def cushions(chunk, across, down, loop=False, full=0.62):
    """Gives a quilted grid cushions that take the light one by one: a clean light side and a clean dark one each.

    The points on a seam are doubled, one for the cushion on either side, and each looks away from its own cushion's
    middle. Shared ones would look straight out, and the shade would break into scraps along every seam. `loop`: the
    grid goes all the way round.
    """
    folded_along_seams(chunk, across, down)
    p, n, st, f = chunk[0], chunk[1], chunk[2][1], chunk[3]
    # The surface under the padding: the normals evened out over more than one cushion.
    size = np.sqrt(np.median(np.ptp(p[f], axis=1).max(1)) ** 2) * 6
    base = np.array([(n * np.exp(-(((p - q) ** 2).sum(1)) / (2 * (size * 0.6) ** 2))[:, None] * (n @ m > -0.2)[:, None]).sum(0) for q, m in zip(p, n)])
    base = unit(base)
    a, b = (np.floor(x + 1e-6).astype(int) for x in lozenges(*st[f].mean(1).T, across, down))
    one, two = a + b, a - b
    if loop:
        one = one % (2 * across)
    _, which = np.unique(np.stack([one, two], 1), axis=0, return_inverse=True)
    which = which.reshape(-1)
    corners = f.reshape(-1) * (which.max() + 1) + np.repeat(which, 3)
    keys, index = np.unique(corners, return_inverse=True)
    old, own = keys // (which.max() + 1), keys % (which.max() + 1)
    middle = np.stack([np.bincount(own, p[old, j]) / np.bincount(own) for j in range(3)], 1)
    way = p[old] - middle[own]
    way = way - base[old] * (way * base[old]).sum(1)[:, None]
    far = np.maximum.reduceat(np.linalg.norm(way, axis=1)[np.argsort(own, kind="stable")], np.searchsorted(np.sort(own), np.arange(own.max() + 1)))
    chunk[0], chunk[1] = p[old], unit(base[old] + full * way / np.maximum(np.median(far), 1e-6))
    chunk[2] = (chunk[2][0], st[old], *chunk[2][2:])
    chunk[3] = index.reshape(-1, 3)


def folded_along_seams(chunk, across, down):
    """Turns the triangles of a quilted grid so that their edges run along the seams, both ways."""
    st, f = chunk[2][1], chunk[3].copy()
    half = len(f) // 2
    if len(f) != 2 * half:
        return
    # As the grid made them, or turned over: the same corners the other way round.
    for order in ([0, 1, 2], [2, 1, 0], [0, 2, 1]):
        a, d, c = f[:half, order].T
        a2, c2, b = f[half:, order].T
        if np.all(a == a2) and np.all(c == c2):
            break
    else:
        return
    turned = order != [0, 1, 2]
    m = (st[a] + st[c]) / 2
    x, y = lozenges(m[:, 0], m[:, 1], across, down)
    near = lambda q: np.abs(q - np.round(q))
    sa, sc = lozenges(*st[a].T, across, down), lozenges(*st[c].T, across, down)
    # The edge from a to c runs along the first kind of seam when that number stays the same.
    first = np.abs(sa[0] - sc[0]) < np.abs(sa[1] - sc[1])
    other = np.where(first, near(y) < near(x), near(x) < near(y))
    one, two = np.stack([a, d, c], 1), np.stack([a, c, b], 1)
    one[other], two[other] = np.stack([a, d, b], 1)[other], np.stack([d, c, b], 1)[other]
    f = np.concatenate([one, two])
    chunk[3] = f[:, ::-1] if turned else f


def mail(p, across, down, dark):
    """Rings, each hooked into those of the next row. `dark`: the gaps between them."""
    def ring(u, v, row, shift):
        x, y = u * across + shift, v * down
        j = np.floor(y + row)
        x = x + 0.5 * (j % 2)
        fx, fy = x - np.floor(x) - 0.5, y + row - j - 0.5
        r = np.hypot(fx, fy * 0.80)
        return np.exp(-(((r - 0.40) / 0.105) ** 2)) * (0.75 + 0.25 * np.sin(2 * np.pi * fy + 0.6))

    def high(u, v):
        return np.maximum(ring(u, v, 0, 0), ring(u, v, 0.5, 0.25)) * 2.0 - 1.0

    p.emboss(high)
    return p.shade(lambda u, v: dark + (1 - dark) * smooth(-0.75, 0.0, high(u, v)))


def dents(p, at, deep=1.6):
    """Marks of the hammer: (u, v, radius in shares of the width)."""
    def high(u, v):
        out = u * 0
        for x, y, r in at:
            d = np.hypot(u - x, (v - y) * p.h / p.w) / r
            out = np.minimum(out, -deep * (1 - np.clip(d, 0, 1) ** 2))
        return out

    return p.emboss(high)


def engraved(p, lines, width, deep=1.4, dark=0.62):
    """Lines cut into a surface (raised, where `deep` is negative): lists of points, `width` in shares of the patch's width."""
    cut = Image.new("L", (p.w, p.h), 0)
    pen = ImageDraw.Draw(cut)
    for points in lines:
        pen.line([(u * p.w, v * p.h) for u, v in points], fill=255, width=max(2, round(width * p.w)), joint="curve")
    sharp = np.asarray(cut, np.float32) / 255
    soft = np.asarray(cut.filter(ImageFilter.GaussianBlur(max(1.0, width * p.w * 0.35))), np.float32) / 255
    p.emboss(lambda u, v: -deep * soft)
    return p.shade(1 - (1 - dark) * sharp) if deep > 0 else p
