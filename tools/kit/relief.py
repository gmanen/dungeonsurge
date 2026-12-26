"""Detail with real shape: scales, padding and cords laid over a surface that a garment's grid of points gives."""

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from mesh import smooth, spline, unit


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


def scales(part, surface, across, down, patches, weights, seed=0, loop=False, lift=0.009, dome=0.0035, thick=0.0028, keep=None, other=()):
    """Rows of separate scales over a surface, each row's tips over the next one's roots.

    No two lie quite alike, some are chipped, and each is one flat plane with a bevel round it, so that it takes the
    light as a whole. `patches`: for a plain one, and others for some. `keep(u, v)`: leaves out scales that nobody sees.
    `other`: (row, place, patch) of scales that were lost and replaced with what there was.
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
            if not loop and min(mid, 1 - mid) < w * 0.25:  # half a scale, at an edge: too narrow to tell which way it looks
                face = n[0]
            patch = patches[0] if rng.random() < 0.70 else patches[int(rng.integers(1, len(patches)))]
            for row, place, stuff in other:
                patch = stuff if (row, place) == (j, i) else patch
            # All of it goes with the bones of its middle: bent, it would take the light in a smear.
            whole = rings[2].mean(0)
            part.grid(rings, patch, lambda q, c=whole: {k: np.full(len(q), w[0]) for k, w in weights(c[None]).items()}, away=rings[0].mean(0) - n[0] * 0.03)
            c = part.chunks[-1]
            m = rings.shape[1]
            rim = unit(rings[1] - rings[1].mean(0))
            # Hardly bowed: enough for a hard glint to cross some of them, as on polished bronze.
            c[1] = np.concatenate([rim, unit(face * 0.75 + rim * 0.66), unit(face + rim * 0.20), np.tile(face, (m, 1))])
            c[5] = 0.55


# --- borders ----------------------------------------------------------------------------------------------------------------


def hemmed(surface, wide, inset=0.002, sides="lbr", n=14):
    """Where a border runs along a garment's edges, `wide` metres broad: its outer and its inner line in (u, v), mitred at the corners."""
    e = 1e-3
    size = lambda u, v, du, dv: np.linalg.norm(surface.at(np.clip(u + du, 0, 1), np.clip(v + dv, 0, 1)) - surface.at(np.clip(u - du, 0, 1), np.clip(v - dv, 0, 1)), axis=-1) / (np.clip(u + du, 0, 1) - np.clip(u - du, 0, 1) + np.clip(v + dv, 0, 1) - np.clip(v - dv, 0, 1))
    side, foot = np.linspace(0, 1, n), np.linspace(0, 1, 3 * n)

    def at(gap):
        du = lambda u, v: gap / size(u, v, e, 0)
        dv = lambda u, v: gap / size(u, v, 0, e)
        out = []
        for m, edge in (("l", 0.0), ("r", 1.0)):
            u = np.full(n, edge)
            v = side * (1 - (dv(u[-1:], np.ones(1))[0] if "b" in sides else 0))
            out.append(np.stack([edge + (1 - 2 * edge) * du(u, side), v], 1) if m in sides else np.empty((0, 2)))
        left, right = out
        if "b" not in sides:
            return left if len(left) else right
        a = left[-1, 0] if len(left) else 0.0
        b = right[-1, 0] if len(right) else 1.0
        low = np.stack([a + (b - a) * foot, 1 - dv(foot, np.ones(3 * n))], 1)
        return np.vstack([left[:-1], low, right[:-1][::-1]])

    return at(inset), at(inset + wide)


def braid(part, surface, lines, patch, weights, cord, tile=0.05, lift=0.003, r=0.0026, step=0.012):
    """A border sewn on: a strip as thick as it is, between two cords. `patch` shows `tile` metres of its pattern and repeats."""
    outer, inner = (np.asarray(x, float) for x in lines)
    mid = surface.at(*((outer + inner) / 2).T)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))])
    count = max(1, round(along[-1] / tile))
    ends = np.linspace(0, along[-1], count + 1)
    # A corner needs a row of points of its own.
    d = unit(np.diff((outer + inner) / 2 / np.ptp(outer, axis=0).clip(1e-6), axis=0))
    corners = along[1:-1][np.einsum("ij,ij->i", d[:-1], d[1:]) < 0.8]
    pick = lambda line, s: np.stack([np.interp(s, along, line[:, k]) for k in (0, 1)], -1)
    edges = ([], [])
    for a, b in zip(ends, ends[1:]):
        s = np.unique(np.concatenate([np.linspace(a, b, max(2, math.ceil((b - a) / step) + 1)), corners[(corners > a + 1e-4) & (corners < b - 1e-4)]]))
        rows = [pick(outer, s), pick(outer, s) * 0.5 + pick(inner, s) * 0.5, pick(inner, s)]
        n = np.stack([surface.normal(*q.T) for q in rows])
        g = np.stack([surface.at(*q.T) for q in rows]) + n * lift
        part.grid(g, patch, weights, away=g.reshape(-1, 3).mean(0) - n.reshape(-1, 3).mean(0))
        c = part.chunks[-1]
        c[1] = n.reshape(-1, 3)
        c[2] = (patch, np.stack([np.tile((s - a) / (b - a), 3), np.repeat([0, 0.5, 1.0], len(s))], 1))
        c[5] = 0.3
        for line, way in zip(edges, (rows[0], rows[2])):
            line.append((way if not line else way[1:]))
    for line in edges:
        q = np.vstack(line).T
        n = surface.normal(*q)
        part.tube(surface.at(*q) + n * lift * 0.6, r, cord, weights, sides=5, up=n)


def vine(p, ground, thread):
    """A stem that winds along a border, a leaf in each bend: raised thread on its own dark ground."""
    def high(u, v):
        y = (v - 0.5) * p.h / p.w
        stem = np.exp(-(((y - 0.050 * np.sin(2 * np.pi * u)) / 0.021) ** 2))
        out = stem
        for c, m in ((0.27, -1), (0.77, 1)):
            for lean in (-1, 1):
                x, z = u - c - lean * 0.092, (y - m * 0.052) * 1.0
                a = x * 0.80 + z * 0.60 * lean * m
                b = -x * 0.60 * lean * m + z * 0.80
                out = np.maximum(out, smooth(1.15, 0.75, (a / 0.105) ** 2 + (b / 0.044) ** 2) - 0.5 * np.exp(-((b / 0.008) ** 2)))
        return out

    k = high(*p.grid())
    p.fill(ground)
    from PIL import Image

    from mesh import ink

    m = Image.fromarray((np.clip((k - 0.25) / 0.2, 0, 1) * 255).astype(np.uint8))
    c = ink(thread)
    p.rgb.paste(c.rgb, (0, 0), m)
    p.mask.paste(c.mask, (0, 0), m)
    p._draw()
    return p.emboss(lambda u, v: 2.6 * np.clip(k, 0, 1) - 1.3)


def lozenges_row(p, ground, thread):
    """Diamonds in a row along a border, a stud between every two: raised thread on its own dark ground."""
    from mesh import ink

    def high(u, v):
        x, y = np.abs(u * 2 - np.round(u * 2 - 0.5) - 0.5) / 2 * p.w / p.h, np.abs(v - 0.5)
        d = x / 1.15 + y / 0.40 * 0.78
        out = smooth(0.86, 0.74, d) - 0.9 * smooth(0.46, 0.34, d) + 0.9 * smooth(0.22, 0.12, d)
        w = np.abs(u * 2 - np.round(u * 2)) / 2 * p.w / p.h
        return np.maximum(out, smooth(1.2, 0.8, np.hypot(w, y) / 0.10))

    k = high(*p.grid())
    p.fill(ground)
    m = Image.fromarray((np.clip((k - 0.25) / 0.2, 0, 1) * 255).astype(np.uint8))
    c = ink(thread)
    p.rgb.paste(c.rgb, (0, 0), m)
    p.mask.paste(c.mask, (0, 0), m)
    p._draw()
    return p.emboss(lambda u, v: 2.6 * np.clip(k, 0, 1) - 1.3)


def seam_band(p, cloth, thread, stitches=8):
    """A plain band sewn on with one row of stitches, for `braid`."""
    p.fill(cloth)
    on = lambda u, v: np.exp(-(((v - 0.5) / 0.085) ** 2)) * smooth(-0.25, 0.25, np.cos(u * 2 * np.pi * stitches))
    p.shade(lambda u, v: 1 - 0.30 * smooth(0.25, 0.10, np.abs(v - 0.5)))
    dots = [((k + 0.0) / stitches, 0.5) for k in range(stitches + 1)]
    for u, v in dots:
        p.line([(u - 0.24 / stitches, v), (u + 0.24 / stitches, v)], 0.13 * p.h / p.w, thread)
    return p.emboss(lambda u, v: 1.4 * on(u, v) - 1.0 * smooth(0.22, 0.08, np.abs(v - 0.5)))


# --- cloth, leather and plate ---------------------------------------------------------------------------------------------------


def sewn(p, draw, high=1.5, thread=0.35):
    """What `draw(p)` paints is embroidery: it stands off the cloth, and its threads lie side by side."""
    from PIL import ImageChops

    was, dyed = p.rgb.copy(), p.mask.copy()
    draw(p)
    new = np.asarray(ImageChops.difference(was, p.rgb).convert("L"), np.float32) + np.asarray(ImageChops.difference(dyed.convert("RGB"), p.mask.convert("RGB")).convert("L"), np.float32)
    k = Image.fromarray(((new > 6) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))
    soft = np.asarray(k.filter(ImageFilter.GaussianBlur(2.0)), np.float32) / 255
    # Lines drawn in it are the gaps between its feathers and leaves.
    grey = np.asarray(p.rgb.convert("L"), np.float32)
    deep = np.clip((np.asarray(p.rgb.convert("L").filter(ImageFilter.GaussianBlur(9)), np.float32) - grey) / 40, 0, 1) * soft
    return p.emboss(lambda u, v: high * (soft - 0.8 * deep) + thread * soft * np.sin((u * p.w + v * p.h) * 2 * np.pi / 9))


def creases(across, down, lines, high):
    """
    Folds with a shape of their own: how far cloth goes in at `across` (degrees) and `down` (a share of `high` metres).
    A line is (points, deep, wide): the valley runs along the points and runs out at both ends, its two sides come up a little.
    Draw the same lines with `creased`, and the ink lies in the fold.
    """
    out = np.zeros(np.broadcast(across, down).shape)
    k = 0.150 * math.pi / 180  # metres in a degree of the breast
    for points, deep, wide in lines:
        way = spline([(a * k, v * high) for a, v in points], 24)
        gap = np.hypot(across[..., None] * k - way[:, 0], down[..., None] * high - way[:, 1])
        i = gap.argmin(-1)
        d, run = np.take_along_axis(gap, i[..., None], -1)[..., 0] / wide, np.sin(math.pi * np.clip(i / 23, 0.0, 1.0)) ** 0.7
        out = out + deep * run * (np.exp(-(d**2)) - 0.45 * np.exp(-(((d - 1.9) / 0.9) ** 2)))
    return out


def sewn(p, way, line, thread, beside, width=0.0022):
    """A seam along `way`, with a row of short stitches `beside` it."""
    p.line(way, width, line)
    for (u, v), (u1, v1) in zip(way, way[1:]):
        for a in (0.1, 0.6):
            p.line([(u + beside + (u1 - u) * b, v + (v1 - v) * b) for b in (a, a + 0.25)], width * 7 / 11, thread)


def creased(p, lines, width=6, deep=1.2, dark=0.70):
    """Folds pressed into leather or thick cloth: strokes that taper, `width` pixels at their widest, each with a soft lip."""
    from drawn import taper

    cut_ = Image.new("L", (p.w, p.h), 0)
    pen = ImageDraw.Draw(cut_)
    for q in lines:
        pen.polygon([(u * p.w, v * p.h) for u, v in taper(p, q, width)], fill=255)
    sharp = np.asarray(cut_.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255
    soft = np.asarray(cut_.filter(ImageFilter.GaussianBlur(width * 0.55)), np.float32) / 255
    wide = np.asarray(cut_.filter(ImageFilter.GaussianBlur(width * 1.6)), np.float32) / 255
    p.emboss(lambda u, v: deep * (1.3 * wide - 2.2 * soft))
    return p.shade(1 - (1 - dark) * sharp)


def tooled(p, thread=None, edge=0.16, stitches=60):
    """A belt or strap: its edges turned in, a groove beside each, and a row of stitches."""
    line = lambda v: np.minimum(np.abs(v - edge), np.abs(v - 1 + edge))
    row = lambda v: np.minimum(np.abs(v - edge * 1.9), np.abs(v - 1 + edge * 1.9))
    if thread:
        for v in (edge * 1.9, 1 - edge * 1.9):
            for k in range(stitches):
                p.line([((k + 0.22) / stitches, v), ((k + 0.78) / stitches, v)], max(2.0, 0.045 * p.h) / p.w, thread)
    p.emboss(lambda u, v: 0.9 * smooth(edge, edge * 0.7, np.minimum(v, 1 - v)) - 1.4 * np.exp(-((line(v) / 0.035) ** 2)) + (0.9 * np.exp(-((row(v) / 0.04) ** 2)) * smooth(-0.3, 0.2, np.cos((u * stitches - 0.5) * 2 * np.pi)) if thread else 0))
    return p.shade(lambda u, v: 1 - 0.32 * smooth(0.045, 0.02, line(v)))


def ribbed(p, count, deep=1.8, down=0):
    """Knitted ribs that run from one long edge to the other, `down` stitches along each."""
    def high(u, v):
        x = u * count
        rib = np.abs(np.sin(np.pi * x)) ** 0.7
        purl = 0.75 + 0.25 * np.cos(2 * np.pi * (v * down + 0.35 * np.abs(2 * (x - np.floor(x)) - 1))) if down else 1
        return deep * (rib * purl - 0.6)

    p.emboss(high)
    return p.shade(lambda u, v: 1 - 0.26 * smooth(0.16, 0.05, np.abs(u * count - np.round(u * count))))


def plated(p, edge=0.05, seed=0, dent=5, foot=True):
    """Polished plate: a line cut inside its edge, the edge itself beaten up a little, a few shallow dents. No light is painted."""
    tall = edge * p.w / p.h
    rng = np.random.default_rng(seed + p.w)
    if dent:
        dents(p, [(rng.uniform(0.12, 0.88), rng.uniform(0.15, 0.78), rng.uniform(0.014, 0.026)) for _ in range(dent)], 0.9)

    def gap(u, v):
        side = np.minimum(u, 1 - u) / edge
        return np.minimum(side, (1 - v) / tall if foot else np.minimum(v, 1 - v) / tall)

    p.emboss(lambda u, v: 0.9 * smooth(1.0, 0.85, gap(u, v)) - 1.5 * np.exp(-(((gap(u, v) - 1.12) / 0.10) ** 2)))
    return p.shade(lambda u, v: 1 - 0.42 * smooth(0.13, 0.05, np.abs(gap(u, v) - 1.12)))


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


def fluted(p, lines, wide=0.012, high=2.0):
    """Ridges hammered up from behind, as on fine armour: each stands highest in its middle and runs out at both ends."""
    def raised(u, v):
        out = u * 0
        for q in lines:
            q = np.asarray(q, float)
            t = np.linspace(0, 1, 60)
            x, y = (np.interp(t, np.linspace(0, 1, len(q)), q[:, k]) for k in (0, 1))
            for a, b, s in zip(x, y, t):
                d = np.hypot(u - a, (v - b) * p.h / p.w) / (wide * (0.35 + 0.65 * np.sin(np.pi * s) ** 0.6))
                out = np.maximum(out, high * np.sin(np.pi * np.clip(s, 0.03, 0.97)) ** 0.5 * np.clip(1 - d, 0, 1))
        return out

    p.emboss(raised)
    return p


def studs(p, at, r, high=2.4, colour=None):
    """Heads of nails: (u, v) each, `r` in shares of the width, a dark ring round every one."""
    k = p.h / p.w
    if colour:
        for x, y in at:
            p.dot(x, y, r, colour)
    gap = lambda u, v: np.min([np.hypot(u - x, (v - y) * k) for x, y in at], axis=0) / r
    p.emboss(lambda u, v: high * np.sqrt(np.clip(1 - gap(u, v) ** 2, 0, 1)))
    return p.shade(lambda u, v: 1 - 0.45 * np.exp(-(((gap(u, v) - 1.18) / 0.2) ** 2)))


def mended(p, corners, stuff, thread, size=1.0):
    """A patch sewn over a worn place: `corners` in (u, v); it lies on the cloth, and its stitches pull its edge down.
    `size`: smaller on a patch that covers a wide garment."""
    from PIL import ImageDraw as Draw

    k = p.h / p.w
    q = np.array(corners, float)
    on = Image.new("L", (p.w, p.h), 0)
    Draw.Draw(on).polygon([(u * p.w, v * p.h) for u, v in q], fill=255)
    inside = np.asarray(on.filter(ImageFilter.GaussianBlur(2.0)), np.float32) / 255
    p.poly([tuple(c) for c in q], stuff)
    p.emboss(lambda u, v: 2.6 * inside)
    p.shade(lambda u, v: 1 - 0.40 * np.clip(1 - np.abs(inside - 0.4) / 0.4, 0, 1))
    mid = q.mean(0)
    for a, b in zip(q, np.roll(q, -1, 0)):
        side = (b - a) * [1, k]
        n = max(2, round(float(np.hypot(*side)) / (0.028 * size)))
        for i in range(n):
            c = a + (b - a) * (i + 0.5) / n
            inn = unit((mid - c) * [1, k]) / [1, k]
            p.line([tuple(c - inn * 0.007 * size), tuple(c + inn * 0.013 * size)], 0.0055 * size, thread)
    return p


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
    inked = np.asarray(cut.filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255  # no steps along its edges
    soft = np.asarray(cut.filter(ImageFilter.GaussianBlur(max(1.0, width * p.w * 0.35))), np.float32) / 255
    p.emboss(lambda u, v: -deep * soft)
    return p.shade(1 - (1 - dark) * inked) if deep > 0 else p


def plume(p, splits=(), barbs=22, slant=0.16, ink=0.62):
    """A feather: a round quill down the middle, barbs that lean from it towards the tip, and `splits` where they parted: (side, v)."""
    far = lambda u: np.abs(u - 0.5) * 2
    p.emboss(lambda u, v: 1.5 * np.sqrt(np.clip(1 - (far(u) / 0.10) ** 2, 0, 1)) + 1.0 * smooth(0.05, 0.4, far(u)) * smooth(1.05, 0.6, far(u)) + 0.16 * np.sin((v - slant * far(u)) * barbs * 2 * np.pi) * smooth(0.10, 0.25, far(u)))
    if splits:
        creased(p, [[(0.5 + m * 0.08, v), (0.5 + m * 0.28, v + slant * 0.45), (0.5 + m * 0.52, v + slant)] for m, v in splits], 7, 1.4, ink)
    return p


def strapped(p, bands, colour, deep=1.6):
    """Straps drawn tight round something soft: (from, to) down the picture each."""
    for a, b in bands:
        p.rect(0, a, 1, b, colour)
    edge = lambda v: np.min([np.minimum(np.abs(v - a), np.abs(v - b)) for a, b in bands], axis=0)
    on = lambda v: np.max([smooth(a - 0.004, a + 0.006, v) * smooth(b + 0.004, b - 0.006, v) for a, b in bands], axis=0)
    p.emboss(lambda u, v: deep * on(v))
    return p.shade(lambda u, v: 1 - 0.30 * smooth(0.014, 0.004, edge(v)) * (1 - on(v)))


def darned(p, a, b, thread, n=7, wide=0.012, width=0.0035):
    """A tear from `a` to `b`, drawn together again with stitches across it."""
    a, b, k = np.array(a, float), np.array(b, float), p.h / p.w
    creased(p, [[tuple(a), tuple((a + b) / 2 + [0.002, 0]), tuple(b)]], 7, 1.5, 0.55)
    way = unit((b - a) * [1, k])
    side = np.array([-way[1], way[0] / k]) * wide
    for i in range(n):
        c = a + (b - a) * (i + 0.5) / n
        s = side * (1 + 0.25 * math.sin(i * 2.3))
        p.line([tuple(c - s), tuple(c + s + (b - a) * 0.02)], width, thread)
    return p


def worn_trousers(p, thread=None):
    """What wearing does to a pair of trousers: folds from the crotch, over the knee and behind it; a seam down the outside."""
    creased(p, [[(0.36, 0.10), (0.47, 0.17), (0.62, 0.20)], [(0.34, 0.20), (0.44, 0.25), (0.55, 0.26)], [(0.36, 0.50), (0.49, 0.545), (0.63, 0.50)], [(0.40, 0.60), (0.50, 0.63), (0.61, 0.60)], [(0.86, 0.47), (0.97, 0.51), (1.0, 0.51)], [(0.0, 0.51), (0.05, 0.505), (0.13, 0.47)], [(0.33, 0.78), (0.47, 0.82), (0.60, 0.79)]], 8, 1.2, 0.72)
    creased(p, [[(0.75, 0.0), (0.752, 0.5), (0.75, 1.0)]], 6, 1.1, 0.72)
    if thread:
        for k in range(44):
            p.line([(0.768, (k + 0.2) / 44), (0.768, (k + 0.72) / 44)], 0.007, thread)
    return p
