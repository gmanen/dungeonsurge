"""Surfaces, skin weights and the picture they are painted on.

Everything is in metres, y up, facing +z, arms straight out (a VRM's rest
pose). Shapes are made for the left side (+x) and mirrored.
"""

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

TAU = math.tau


def unseen(chunk, gone):
    """Leaves out what always lies under something else."""
    chunk[3] = chunk[3][~gone(chunk[0])[chunk[3]].all(1)]


def smooth(a, b, x):
    """0 up to a, 1 from b on, and an even curve between."""
    t = np.clip((np.asarray(x, float) - a) / ((b - a) or 1e-9), 0, 1)
    return t * t * (3 - 2 * t)


def curve(xs, ys):
    """A smooth curve through points, that never overshoots them (Fritsch-Carlson)."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if ys.ndim == 1:
        ys = ys[:, None]
        flat = True
    else:
        flat = False
    h = np.diff(xs)[:, None]
    d = np.diff(ys, axis=0) / h
    m = np.zeros_like(ys)
    m[0], m[-1] = d[0], d[-1]
    if len(xs) > 2:
        same = d[:-1] * d[1:] > 0
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        with np.errstate(divide="ignore", invalid="ignore"):
            mean = (w1 + w2) / (w1 / d[:-1] + w2 / d[1:])
        m[1:-1] = np.where(same, mean, 0)

    def at(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x, side="right") - 1, 0, len(xs) - 2)
        t = ((x - xs[i]) / (xs[i + 1] - xs[i]))[..., None]
        k = h[i]
        out = (
            (2 * t**3 - 3 * t**2 + 1) * ys[i]
            + (t**3 - 2 * t**2 + t) * k * m[i]
            + (-2 * t**3 + 3 * t**2) * ys[i + 1]
            + (t**3 - t**2) * k * m[i + 1]
        )
        return out[..., 0] if flat else out

    return at


def spline(points, n):
    """n points evenly spread on a Catmull-Rom curve through these."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, 16, endpoint=False)[:, None]
        a, b, c, d = p[i - 1 : i + 3]
        out.append(
            0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
        )
    out = np.vstack([*out, p[-2:-1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    at = np.linspace(0, s[-1], n)
    return np.stack([np.interp(at, s, out[:, k]) for k in range(out.shape[1])], axis=1)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def turn(axis, angle):
    """A rotation matrix."""
    x, y, z = unit(axis)
    c, s = math.cos(angle), math.sin(angle)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) * c + s * k + (1 - c) * np.outer([x, y, z], [x, y, z])


# --- the picture -----------------------------------------------------------------


class Ink:
    """A colour of its own ("#rrggbb"), or a dye the game fills in: 0, 1 or 2 with a shade,
    or 3 (trousers) or 4 (boots), which the mask says with two of its colours at once (see `kit.ts`).

    A dye's shade 200 is the dye itself; darker is shadow, lighter goes to white.
    How see-through the mask is says what stuff it is: not at all cloth, half
    the colours in `LEATHERS`, wholly those in `METALS`.
    """

    def __init__(self, what, shade=200):
        if isinstance(what, str):
            self.rgb = tuple(int(what[i : i + 2], 16) for i in (1, 3, 5))
            self.mask = (0, 0, 0, 0 if what in METALS else 128 if what in LEATHERS else 255)
        else:
            self.rgb = (shade,) * 3
            on = {3: (0, 1), 4: (1, 2)}.get(what, (what,))
            self.mask = (*(255 if k in on else 0 for k in range(3)), 255)


# Paints that the game's shader treats as metal and as leather.
METALS, LEATHERS = set(), set()


def ink(x):
    if isinstance(x, Ink):
        return x
    return Ink(*x) if isinstance(x, tuple) else Ink(x)


HIGHEST = 3.0  # millimetres; `RELIEF` in scene/models/kit.ts is twice this


class Patch:
    """The piece of the picture one surface is painted on. (0, 0) is its top left, (1, 1) its bottom right."""

    def __init__(self, w, h):
        self.x = self.y = 0
        self.w, self.h = w, h
        self.rgb = Image.new("RGB", (w, h), (200, 200, 200))
        self.mask = Image.new("RGBA", (w, h), (0, 0, 0, 255))
        self.alpha = None
        self.high = None
        self._draw()

    def emboss(self, height):
        """What stands out of the surface or is cut into it, in millimetres, by a function of (u, v). The light falls on it in the game."""
        self.high = (0 if self.high is None else self.high) + np.asarray(height(*self.grid()), np.float32)
        return self

    def _draw(self):
        self.pens = (ImageDraw.Draw(self.rgb), ImageDraw.Draw(self.mask))

    def _px(self, points):
        return [(u * self.w, v * self.h) for u, v in points]

    def fill(self, colour):
        c = ink(colour)
        self.rgb.paste(c.rgb, (0, 0, self.w, self.h))
        self.mask.paste(c.mask, (0, 0, self.w, self.h))
        return self

    def rect(self, u0, v0, u1, v1, colour):
        c = ink(colour)
        box = (u0 * self.w, v0 * self.h, u1 * self.w - 1, v1 * self.h - 1)
        if box[2] < box[0] or box[3] < box[1]:
            return self
        self.pens[0].rectangle(box, fill=c.rgb)
        self.pens[1].rectangle(box, fill=c.mask)
        return self

    def poly(self, points, colour):
        c = ink(colour)
        self.pens[0].polygon(self._px(points), fill=c.rgb)
        self.pens[1].polygon(self._px(points), fill=c.mask)
        return self

    def line(self, points, width, colour):
        """`width` in shares of the patch's width."""
        c = ink(colour)
        w = max(1, round(width * self.w))
        p = self._px(points)
        for pen, fill in zip(self.pens, (c.rgb, c.mask)):
            pen.line(p, fill=fill, width=w, joint="curve")
        return self

    def dot(self, u, v, r, colour, squash=1.0):
        """A round spot; `r` in shares of the width."""
        c = ink(colour)
        x, y, r = u * self.w, v * self.h, r * self.w
        box = (x - r, y - r * squash, x + r, y + r * squash)
        self.pens[0].ellipse(box, fill=c.rgb)
        self.pens[1].ellipse(box, fill=c.mask)
        return self

    def grid(self):
        v, u = np.mgrid[0 : self.h, 0 : self.w].astype(np.float32)
        return (u + 0.5) / self.w, (v + 0.5) / self.h

    def shade(self, amount):
        """Multiplies the light by an array, or by a function of (u, v)."""
        k = amount(*self.grid()) if callable(amount) else amount
        rgb = np.asarray(self.rgb, np.float32) * np.asarray(k, np.float32)[..., None]
        self.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
        self._draw()
        return self

    def shine(self, amount):
        """Where the hair shines, 0 to 1, by a function of (u, v): it goes into the mask's see-through part."""
        self.mask.putalpha(Image.fromarray((255 - 165 * np.clip(amount(*self.grid()), 0, 1)).astype(np.uint8)))
        self._draw()
        return self

    def soften(self, pixels):
        self.rgb = self.rgb.filter(ImageFilter.GaussianBlur(pixels))
        self._draw()
        return self

    def creases(self, lines, dark=0.72, blur=5):
        """Folds: soft dark strokes, [(points, width in pixels), ...]."""
        light = Image.new("L", (self.w, self.h), 0)
        pen = ImageDraw.Draw(light)
        for points, width in lines:
            p = spline(points, 14)
            for i in range(13):
                w = max(1, width * math.sin(math.pi * (i + 0.7) / 14.4))
                pen.line(self._px([p[i], p[i + 1]]), fill=255, width=round(w))
        k = np.asarray(light.filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255
        return self.shade(1 - (1 - dark) * k)


class Atlas:
    """One picture for one part, and the masks that say which dye goes where."""

    def __init__(self, size=2048, final=1024, gap=8):
        self.size, self.final, self.gap = size, final, gap  # `gap`: pixels between two patches
        self.patches = []

    def patch(self, w, h):
        self.patches.append(Patch(w, h))
        return self.patches[-1]

    def pack(self):
        """Finds every patch its place: tallest first, in rows, on a picture as large as it takes."""
        gap = self.gap
        while True:
            x = y = row = 0
            for p in sorted(self.patches, key=lambda p: (-p.h, -p.w)):
                if x + p.w + gap > self.size:
                    x, y, row = 0, y + row, 0
                p.x, p.y = x + gap // 2, y + gap // 2
                x += p.w + gap
                row = max(row, p.h + gap)
            if y + row <= self.size:
                return
            self.size += 128

    def pictures(self):
        # Round see-through paint the ground is clear too, or its edge would show as a line.
        ground = 0 if any(p.alpha is not None for p in self.patches) else 255
        rgb = Image.new("RGBA", (self.size, self.size), (128, 128, 128, ground))
        mask = Image.new("RGBA", (self.size, self.size), (0, 0, 0, 255))
        for p in self.patches:
            colour = p.rgb.convert("RGBA")
            if p.alpha is not None:
                colour.putalpha(p.alpha)
            # Paint runs over the edge, so that no seam shows the ground colour.
            for to, what in ((rgb, colour), (mask, p.mask)):
                e = self.gap // 2
                big = what.resize((p.w + 2 * e, p.h + 2 * e), Image.Resampling.NEAREST)
                to.paste(big, (p.x - e, p.y - e))
                to.paste(what, (p.x, p.y))
        size = (self.final, self.final)
        # The relief, where there is any: a grey that is as high as the surface, up to `HIGHEST` over and under it.
        relief = None
        if any(p.high is not None for p in self.patches):
            relief = Image.new("L", (self.size, self.size), 128)
            for p in self.patches:
                if p.high is not None:
                    relief.paste(Image.fromarray(np.clip(128 + p.high / HIGHEST * 127, 0, 255).astype(np.uint8)), (p.x, p.y))
            relief = relief.resize((self.final * 4 // 5,) * 2, Image.Resampling.LANCZOS)
        self.relief = relief
        return rgb.resize(size, Image.Resampling.LANCZOS), mask.resize(size, Image.Resampling.BOX)


# --- the surfaces -------------------------------------------------------------------


class Part:
    """A mesh under construction, with its picture. `where` decides the bones."""

    def __init__(self, atlas=None):
        self.atlas = atlas or Atlas()
        self.chunks = []

    def grid(self, points, patch, weights, uv=(0, 0, 1, 1), closed=False, away=None, flip=False, normals=None, vs=None):
        """A surface from rows of points. u runs along a row, v from row to row.

        `closed`: each row's last point is its first again. `away`: a point (or
        one a row) that the surface faces away from. `vs`: the rows' own v.
        """
        p = np.asarray(points, float)
        rows, cols, _ = p.shape
        u = np.linspace(uv[0], uv[2], cols)
        v = np.linspace(uv[1], uv[3], rows) if vs is None else np.asarray(vs)
        uu, vv = np.meshgrid(u, v)
        i = np.arange(rows * cols).reshape(rows, cols)
        a, b, c, d = i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]
        faces = np.concatenate([np.stack([a, d, c], -1).reshape(-1, 3), np.stack([a, c, b], -1).reshape(-1, 3)])
        flat = p.reshape(-1, 3)
        area = np.linalg.norm(
            np.cross(flat[faces[:, 1]] - flat[faces[:, 0]], flat[faces[:, 2]] - flat[faces[:, 0]]), axis=1
        )
        faces = faces[area > 1e-10]
        n = weld_normals(flat, faces)
        if away is not None:
            ref = np.asarray(away, float)
            if ref.ndim == 2:
                ref = np.repeat(ref[:, None], cols, 1).reshape(-1, 3)
            if np.sum(np.einsum("ij,ij->i", n, flat - ref)) < 0:
                flip = not flip
        if flip:
            faces, n = faces[:, ::-1], -n
        if normals is not None:
            n = unit(normals(flat, n))
        # Where on the patch; `finish` finds the patch its place.
        st = (patch, np.stack([uu, vv], -1).reshape(-1, 2))
        # The last: how thick its outline is, 0 to 1, for all or for each point.
        self.chunks.append([flat, n, st, faces, weights, 1.0])
        return self

    def sheet(self, outer, thick, patch, weights, uv=(0, 0, 1, 1), lining=(0, 0, 1, 1), lining_patch=None, away=None, edge=None, closed=False, as_one=False, ink=None):
        """Cloth with two sides and a rim: `outer` is a grid of points, open all round, or only above and below (`closed`).
        `as_one`: every place inside goes with the bones of the place outside it. Where cloth is pulled far apart, as between the knee
        and the floor, its lining comes through otherwise. `ink`: how strong the outline of the inside is; 0 for a robe, or it shows as a dark slit
        where a fold turns over a raised knee."""
        p = np.asarray(outer, float)
        rows, cols, _ = p.shape
        i = np.arange(rows * cols).reshape(rows, cols)
        a, b, c, d = i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]
        faces = np.concatenate([np.stack([a, d, c], -1).reshape(-1, 3), np.stack([a, c, b], -1).reshape(-1, 3)])
        n = weld_normals(p.reshape(-1, 3), faces).reshape(p.shape)
        ref = np.asarray(away, float)
        if ref.ndim == 2:
            ref = ref[:, None]
        if np.sum((p - ref) * n) < 0:
            n = -n
        inner = p - n * thick
        self.grid(p, patch, weights, uv, away=away)
        side = self.chunks[-1]
        # The inside faces the other way.
        lp = lining_patch or patch
        self.grid(inner, lp, (lambda v: weights(v + (p - inner).reshape(-1, 3))) if as_one else weights, lining)
        if np.sum(self.chunks[-1][1] * side[1]) > 0:
            self.chunks[-1][1] *= -1
            self.chunks[-1][3] = self.chunks[-1][3][:, ::-1]
        if ink is not None:
            self.chunks[-1][5] = ink
        rim_o = np.concatenate([p[0, :-1], p[:-1, -1], p[-1, :0:-1], p[:0:-1, 0], p[:1, 0]])
        rim_i = np.concatenate([inner[0, :-1], inner[:-1, -1], inner[-1, :0:-1], inner[:0:-1, 0], inner[:1, 0]])
        centre = p.reshape(-1, 3).mean(0)
        e = edge or (0.001, 0.001, 0.02, 0.02)
        if closed:
            for r in (0, -1):
                back = np.concatenate([p[r] * 0, p[r] - inner[r]])
                self.grid(np.stack([p[r], inner[r]]), patch, (lambda v, back=back: weights(v + back)) if as_one else weights, e, away=p[len(p) // 2].mean(0))
            return self
        self.grid(np.stack([rim_o, rim_i]), patch, weights, e, away=centre)
        return self

    def tube(self, path, radii, patch, weights, uv=(0, 0, 1, 1), sides=8, up=(0, 0, 1), flat=1.0, caps=True, loop=False):
        """A round bar along a path; `flat` squashes it across `up`."""
        p = np.asarray(path, float)
        r = np.broadcast_to(np.asarray(radii, float), (len(p),))
        if loop:
            p = np.vstack([p, p[:1]])
            r = np.append(r, r[0])
            t = unit(np.roll(p[:-1], -1, 0) - np.roll(p[:-1], 1, 0))
            t = np.vstack([t, t[:1]])
        else:
            t = unit(np.gradient(p, axis=0))
        side = unit(np.cross(t, np.broadcast_to(up, p.shape)))
        top = np.cross(side, t)
        a = np.linspace(0, TAU, sides + 1)
        ring = side[:, None] * np.cos(a)[None, :, None] + top[:, None] * (np.sin(a) * flat)[None, :, None]
        g = p[:, None] + ring * r[:, None, None]
        centres = p
        if caps and not loop:
            ends = [np.repeat(p[k][None, None], sides + 1, 1) for k in (0, -1)]
            g = np.concatenate([ends[0], g, ends[1]])
            centres = np.vstack([p[:1] + t[:1] * 1e-4, p, p[-1:] - t[-1:] * 1e-4])
        self.grid(g, patch, weights, uv, away=centres)
        # Thin things and tips get a thin line.
        thin = np.clip(np.concatenate([r[:1], r, r[-1:]]) if caps and not loop else r, 0, None) / 0.012
        self.chunks[-1][5] = np.repeat(np.clip(thin, 0.35, 1), sides + 1)
        return self

    def blob(self, centre, size, patch, weights, uv=(0, 0, 1, 1), square=(1.0, 1.0), axes=None, n=10, half=False):
        """A ball, squashed and squared (1 round, 0.2 a box). `axes`: its x, y and z as rows."""
        rows, cols = n, n * 2
        a = np.linspace(-math.pi / 2, math.pi / 2, rows + 1)[:, None]
        b = np.linspace(-math.pi / 2 if half else -math.pi, math.pi / 2 if half else math.pi, cols + 1)[None]
        f = lambda w, m: np.sign(w) * np.abs(w) ** m
        e1, e2 = square
        x = f(np.cos(a), e1) * f(np.sin(b), e2)
        y = f(np.sin(a), e1) * np.ones_like(b)
        z = f(np.cos(a), e1) * f(np.cos(b), e2)
        local = np.stack([x * size[0], -y * size[1], z * size[2]], -1)
        frame = np.eye(3) if axes is None else np.asarray(axes, float)
        self.grid(local @ frame + np.asarray(centre), patch, weights, uv, away=np.asarray(centre))
        self.chunks[-1][5] = float(np.clip(np.median(size) / 0.016, 0.35, 1))
        return self

    def mirror(self, start):
        """The right-hand twin of every surface since `start` (a length of `chunks`)."""
        for flat, n, st, faces, weights, line in list(self.chunks[start:]):
            m = np.array([-1, 1, 1])
            self.chunks.append([flat * m, n * m, st, faces[:, ::-1], mirrored(weights), line])
        return self

    def mark(self):
        return len(self.chunks)

    def finish(self):
        """Everything as arrays: points, normals, the outline's directions, uv, joints, weights, corners."""
        points = np.vstack([c[0] for c in self.chunks])
        normals = np.vstack([c[1] for c in self.chunks])
        self.atlas.pack()
        uv = np.vstack([(st * [p.w, p.h] + [p.x, p.y]) / self.atlas.size for p, st in (c[2] for c in self.chunks)])
        faces, base = [], 0
        names, joints, weights = [], [], []
        for flat, _, _, f, w, _ in self.chunks:
            faces.append(f + base)
            base += len(flat)
            j, k = resolve(w, flat, names)
            joints.append(j)
            weights.append(k)
        faces = np.vstack(faces)
        line = np.concatenate([np.broadcast_to(c[5], (len(c[0]),)) for c in self.chunks])
        return points, normals, weld_normals(points, faces) * line[:, None], uv, np.vstack(joints), np.vstack(weights), faces, names


def weld_normals(p, faces):
    """Smooth normals, shared by points at the same place."""
    key = np.round(p * 2e4).astype(np.int64)
    _, same = np.unique(key, axis=0, return_inverse=True)
    same = same.reshape(-1)
    a, b, c = p[faces[:, 0]], p[faces[:, 1]], p[faces[:, 2]]
    fn = np.cross(b - a, c - a)
    total = np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(total, same[faces[:, k]], fn)
    return unit(total[same])


# --- weights ----------------------------------------------------------------------------
# A weighting is a bone's name, or a function of points that gives {bone: share}.


def mirrored(w):
    def name(n):
        if n.startswith("left"):
            return "right" + n[4:]
        return n.replace(":L", ":R")

    if isinstance(w, str):
        return name(w)
    return lambda p: {name(n): k for n, k in w(p * np.array([-1, 1, 1])).items()}


def resolve(w, p, names):
    pulls = {w: np.ones(len(p))} if isinstance(w, str) else w(p)
    bones = list(pulls)
    for b in bones:
        if b not in names:
            names.append(b)
    m = np.stack([np.broadcast_to(np.asarray(pulls[b], float), (len(p),)) for b in bones], 1)
    if m.shape[1] < 4:
        m = np.hstack([m, np.zeros((len(p), 4 - m.shape[1]))])
        bones = bones + [bones[0]] * (4 - len(bones))
    order = np.argsort(-m, axis=1)[:, :4]
    k = np.take_along_axis(m, order, 1)
    k /= np.maximum(k.sum(1, keepdims=True), 1e-9)
    ids = np.array([names.index(b) for b in bones])[order]
    return ids, k


def blend(a, b, axis, lo, hi):
    """Bone a below `lo` on the axis, bone b above `hi`."""

    def w(p):
        t = smooth(lo, hi, p[:, axis])
        return {a: 1 - t, b: t}

    return w
