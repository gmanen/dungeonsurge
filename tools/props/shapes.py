"""Worn pieces for props: boards, straps, rivets, ropes and books.

Everything is in the game's own directions: y is up, a front looks to +z, a
unit is a hex's side. A `Piece` is a mesh with its light, texture coordinates
and colours. Boards are made finely first (Blender's voxel remesh), worn down,
and then brought back to few triangles which keep the fine one's normals.
"""

import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

UV_SCALE = {"stone": 0.42, "wood": 0.8, "iron": 0.9, "cloth": 1.5, "plain": 1.0, "leather": 4.4, "plaster": 0.5, "tile": 0.6, "crag": 0.16, "leaf": 1.0, "glow": 1.0}


def linear(color):
    c = np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def noise(p, seed=0):
    """Smooth noise in space, -1 to 1, for an array of points."""
    p = np.asarray(p, dtype=float)
    cell = np.floor(p).astype(np.int64)
    f = p - cell
    f = f * f * (3 - 2 * f)
    total = np.zeros(len(p))
    for i in range(8):
        step = np.array([i & 1, (i >> 1) & 1, i >> 2])
        c = cell + step
        h = (c[:, 0] * 374761393 + c[:, 1] * 668265263 + c[:, 2] * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        h = (h ^ (h >> 16)) & 0xFFFFFFFF
        total += h / 2**32 * np.prod(np.where(step, f, 1 - f), axis=1)
    return total * 2 - 1


def line(t, seed):
    """Noise along one number."""
    t = np.atleast_1d(np.asarray(t, dtype=float))
    return noise(np.stack([t, t * 0 + 0.5, t * 0 + 0.5], 1), seed)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def turn(rx=0.0, ry=0.0, rz=0.0):
    """Turned about x, then y, then z as three.js's XYZ angles do."""
    cx, sx, cy, sy, cz, sz = (f(a) for a in (rx, ry, rz) for f in (math.cos, math.sin))
    x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return x @ y @ z


class Piece:
    """Triangles of one matter; `rest` is where a point was before bending, for the texture."""

    def __init__(self, matter, p, tri, color, normal=None, rest=None, uv=None, along=1):
        self.matter = matter
        self.p = np.asarray(p, dtype=float)
        self.tri = np.asarray(tri, dtype=np.int64)
        self.color = np.broadcast_to(np.asarray(color, dtype=float), self.p.shape).copy()
        self.n = smooth_normals(self.p, self.tri) if normal is None else normal
        self.rest = self.p.copy() if rest is None else rest
        self.uv = uv
        # The points at either end of what is long and thin: something has to hold them.
        self.ends = None
        # It burns: what stands close takes nothing from its light.
        self.burns = False

    def put(self, at=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        m = turn(*rot)
        self.p = (self.p * scale) @ m.T + np.array(at, dtype=float)
        self.n = self.n @ m.T
        return self

    def warp(self, f):
        """Bends it with `f` from points to points; normals follow."""
        e = 1e-3
        q = f(self.p)
        a = unit(np.cross(self.n, np.where(np.abs(self.n[:, :1]) > 0.7, [[0, 1, 0]], [[1, 0, 0]])))
        b = np.cross(self.n, a)
        self.n = unit(np.cross(f(self.p + a * e) - q, f(self.p + b * e) - q))
        self.p = q
        return self


def smooth_normals(p, tri):
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    face = np.cross(b - a, c - a)
    n = np.zeros_like(p)
    for k in range(3):
        for i in range(3):
            n[:, i] += np.bincount(tri[:, k], face[:, i], len(p))
    return unit(n)


def smooth(p, tri, times, strength=0.5):
    """Every point moves towards the middle of its neighbours."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    a, b = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])
    count = np.maximum(np.bincount(a, minlength=len(p)), 1)[:, None]
    for _ in range(times):
        mean = np.stack([np.bincount(a, p[b, i], len(p)) for i in range(3)], 1) / count
        p = p + (mean - p) * strength
    return p


def through(p, faces, kind, **settings):
    """A mesh put through one of Blender's modifiers."""
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata(np.asarray(p).tolist(), [], [list(map(int, f)) for f in faces])
    o = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new("m", kind)
    for k, v in settings.items():
        setattr(m, k, v)
    done = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    done.calc_loop_triangles()
    q = np.empty(len(done.vertices) * 3, dtype=np.float32)
    done.vertices.foreach_get("co", q)
    t = np.empty(len(done.loop_triangles) * 3, dtype=np.int32)
    done.loop_triangles.foreach_get("vertices", t)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(mesh)
    return q.reshape(-1, 3).astype(float), t.reshape(-1, 3).astype(np.int64)


# What a piece keeps of the triangles it asks for. Seen from the game's camera, more does not show.
LEAN = 0.55


def worn(p, faces, seed, voxel, rub, grain, tris, color, matter="wood", hew=0.0025, pale="#d9b48a"):
    """Makes a rough shape fine, wears it down and gives it back with few triangles."""
    p, tri = through(p, faces, "REMESH", mode="VOXEL", voxel_size=voxel)
    sharp = smooth(p, tri, 1)
    round_ = smooth(p, tri, rub)
    # Some stretches of an edge were rubbed for years, others hardly at all.
    k = np.clip(0.62 + noise(p * [9, 6, 9], seed) * 0.75, 0.12, 1)[:, None]
    p = sharp * (1 - k) + round_ * k
    n = smooth_normals(p, tri)
    dent = noise(p * [17, 7, 17], seed + 1) * hew
    # Weather opens the soft wood between the grain's lines.
    lines = noise(p * [75, 2.6, 75], seed + 2)
    dent -= np.clip(lines - 0.1, 0, 1) * grain
    # Knocks, with a hollow each.
    knock = noise(p * [21, 15, 21], seed + 3)
    dent -= np.clip(knock - 0.55, 0, 1) * hew * 5
    p = p + n * dent[:, None]
    n = smooth_normals(p, tri)
    # How far a point stands out of its surroundings: edges turn pale, hollows dark.
    out = np.einsum("ij,ij->i", p - smooth(p, tri, 14), n)
    edge = np.clip(out / (voxel * 0.42), 0, 1)
    deep = np.clip(-out / (voxel * 0.28), 0, 1)
    c = linear(color) * (1 + noise(p * [5, 1.7, 5], seed + 4)[:, None] * 0.2)
    c = c * (1 - 0.6 * deep[:, None])
    rubbed = (edge * np.clip(0.55 + noise(p * 13, seed + 5) * 0.8, 0, 1))[:, None]
    c = c * (1 - rubbed * 0.5) + linear(pale) * rubbed * 0.5
    low, few = through(p, tri, "DECIMATE", ratio=min(1, max(24, tris * LEAN) / len(tri)))
    tree = KDTree(len(p))
    for i, v in enumerate(p):
        tree.insert(v, i)
    tree.balance()
    near = [tree.find(v)[1] for v in low]
    return Piece(matter, low, few, c[near], n[near])


def prism(outline, thick):
    """A flat outline (x, y), as thick along z."""
    m = len(outline)
    front = [(x, y, thick / 2) for x, y in outline]
    back = [(x, y, -thick / 2) for x, y in outline]
    faces = [list(range(m)), list(range(2 * m - 1, m - 1, -1))]
    faces += [[i, m + i, m + (i + 1) % m, (i + 1) % m] for i in range(m)]
    return front + back, faces


def board(wide, long, thick, color, seed, ragged=0.012, splits=1, broken=0.0, tris=300, bow=0.012,
          rub=5, voxel=None, taper=0.1):
    """A board standing along y: sawn by hand, warped, split at its ends.

    `broken`: how much of its length has snapped off at the top, 0 to 1.
    """
    r = np.random.default_rng(seed)
    n = 26
    y = np.linspace(-long / 2, long / 2, 22)
    lean = r.uniform(-taper, taper) * wide
    side = lambda s, k: s * wide / 2 + s * lean * y / long + line(y * 5 + 7, seed + k) * wide * 0.06 \
        + line(y * 19, seed + k + 5) * wide * 0.02

    x = np.linspace(-0.5, 0.5, n)

    def end(k, snapped):
        cut = r.uniform(-1, 1) * ragged * 1.4 * x * 2
        cut = cut + np.abs(line(x * 9 + 3, seed + k)) * ragged
        # Corners get knocked off first.
        for s in (-1, 1):
            if r.random() < 0.45:
                cut += np.clip((x * s - r.uniform(0.2, 0.4)) * 1, 0, 1) * wide * r.uniform(0.2, 0.7)
        for _ in range(splits):
            if r.random() < 0.6:
                at = r.uniform(-0.33, 0.33)
                deep = r.uniform(0.06, 0.24) * min(long, 0.8)
                cut += deep * np.clip(1 - np.abs(x - at) * wide / 0.0085, 0, 1)
        if snapped:
            # Wood tears along its grain: long splinters.
            tooth = np.abs(line(x * 13, seed + 31)) * 0.55 + r.random(n) * 0.45
            cut += long * snapped * (0.45 + tooth) + x * r.uniform(-1, 1) * wide
        return cut

    top, foot = end(11, broken), end(12, 0)
    left, right = side(-1, 21), side(1, 22)
    to = lambda i, yy: np.interp(yy, y, left) * (0.5 - x[i]) + np.interp(yy, y, right) * (0.5 + x[i])
    hi = [(to(i, long / 2 - top[i]), long / 2 - top[i]) for i in range(n)]
    lo = [(to(i, -long / 2 + foot[i]), -long / 2 + foot[i]) for i in range(n)]
    mid = lambda edge, a, b: [(edge[j], y[j]) for j in range(1, 21) if a + 0.012 < y[j] < b - 0.012]
    outline = lo + mid(right, lo[-1][1], hi[-1][1]) + hi[::-1] + mid(left, lo[0][1], hi[0][1])[::-1]
    p, faces = prism(outline, thick * r.uniform(0.88, 1.12))
    piece = worn(p, faces, seed, voxel or max(0.0045, thick / 6.5), rub, thick * 0.055, tris, color)
    piece.rest = piece.p.copy()
    # Cut ends are dark: dirt goes into them.
    near = np.abs(np.abs(piece.p[:, 1]) - long / 2)
    piece.color *= (1 - 0.35 * np.exp(-near / 0.018))[:, None]
    b1, b2, cup, tw = r.uniform(-1, 1) * bow, r.uniform(-1, 1) * bow, r.uniform(-1, 1), r.uniform(-1, 1)

    def bent(q):
        t = q[:, 1] / long * 2
        a = tw * 0.035 * t
        x, z = q[:, 0], q[:, 2] + cup * (q[:, 0] / wide * 2) ** 2 * thick * 0.16
        return np.stack([
            x * np.cos(a) - z * np.sin(a) + b1 * (t * t - 0.4) * 0.7,
            q[:, 1],
            x * np.sin(a) + z * np.cos(a) + b2 * (t * t - 0.4),
        ], 1)

    return piece.warp(bent)


def grid(nu, nv, closed=False):
    """Triangles of a sheet of nu by nv points, row after row."""
    out = []
    for i in range(nu if closed else nu - 1):
        for j in range(nv - 1):
            a, b = i * nv + j, ((i + 1) % nu) * nv + j
            out += [(a, b, b + 1), (a, b + 1, a + 1)]
    return np.array(out)


def strap(path, normals, wide, thick, color, seed, matter="iron", dent=0.003, ends=0.35):
    """A band beaten out by hand along a path; `normals` point away from what it is nailed to."""
    r = np.random.default_rng(seed)
    path, normals = np.array(path, dtype=float), unit(np.array(normals, dtype=float))
    gone = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    m = max(4, int(gone[-1] / 0.028) + 1)
    s = np.linspace(0, gone[-1], m)
    c = np.stack([np.interp(s, gone, path[:, i]) for i in range(3)], 1)
    n = unit(np.stack([np.interp(s, gone, normals[:, i]) for i in range(3)], 1))
    t = unit(np.gradient(c, axis=0))
    side = unit(np.cross(t, n))
    # Beaten wider here, narrower there; its ends rounded.
    half = wide / 2 * (1 + line(s * 14, seed) * 0.13)
    tip = np.minimum(s, gone[-1] - s)
    half = half * (1 - ends * np.exp(-tip / 0.012))
    drift = line(s * 6, seed + 3) * wide * 0.07
    lift = np.exp(-tip / 0.02) * r.uniform(0, 1) * 0.008
    # Round the section: across the top, rolled over at its edges.
    ring = [(-1, 0), (-0.93, 0.8), (-0.45, 1), (0.45, 1), (0.93, 0.8), (1, 0)]
    p = []
    for u, h in ring:
        bump = noise(c * 34 + side * u * wide * 17 + 5, seed + 1) * dent if h == 1 else 0
        p.append(c + side * (u * half + drift)[:, None] + n * (thick * h - 0.002 + lift + bump)[:, None])
    p = np.stack(p, 1).reshape(-1, 3)
    k = len(ring)
    tri = [(a, b, c_) for a, b, c_ in grid(m, k)]
    for e, flip in ((0, 1), (m - 1, -1)):
        for j in range(1, k - 1):
            tri.append((e * k, e * k + j, e * k + j + 1)[::flip])
    tri = np.array(tri)
    v = p[tri[0]]
    if np.dot(np.cross(v[1] - v[0], v[2] - v[0]), side[0] * -1 + n[0]) < 0:
        tri = tri[:, ::-1]
    h = np.tile([0.0, 1, 0, 0, 1, 0], m)
    base = linear(color) * (0.85 + noise(p * 16, seed + 2)[:, None] * 0.35)
    col = base * (1 + h[:, None] * 0.7)
    uv = np.stack([np.tile([q[0] for q in ring], m) * wide / 2, np.repeat(s, k)], 1) * UV_SCALE["iron"]
    out = Piece(matter, p, tri, col, uv=uv + r.random(2))
    out.ends = (range(k), range(len(p) - k, len(p)))
    return out


def rivet(at, normal, size, color, seed):
    """A nail's head: flat, struck off its middle, never quite round."""
    r = np.random.default_rng(seed)
    normal = np.array(normal, dtype=float) / np.linalg.norm(normal)
    a = np.cross(normal, [0, 1, 0] if abs(normal[1]) < 0.8 else [1, 0, 0])
    a /= np.linalg.norm(a)
    b = np.cross(normal, a)
    normal = normal + (a * r.normal() + b * r.normal()) * 0.16
    k = 6
    p = []
    off = r.normal(size=2) * 0.16
    for rad, h in ((1.0, -0.1), (0.8, 0.5)):
        for i in range(k):
            w = i / k * 2 * math.pi
            q = size * rad * (1 + r.normal() * 0.09)
            s = (1 - rad) * size
            p.append(a * (math.cos(w) * q + off[0] * s) + b * (math.sin(w) * q + off[1] * s) + normal * h * size)
    p.append(normal * size * 0.76)
    tri = []
    for i in range(k):
        j = (i + 1) % k
        tri += [(i, j, k + j), (i, k + j, k + i), (k + i, k + j, 2 * k)]
    p = np.array(p)
    shade = np.array([0.55] * k + [1.25] * k + [1.45])[:, None]
    return Piece("iron", p + np.array(at), tri, linear(color) * shade * r.uniform(0.75, 1.2))


def rope(points, thick, color, seed, twist=0.2, matter="cloth", steps=34, around=9):
    """Three strands wound round each other along a soft curve; a smith's rod with little or no `twist`."""
    pts = np.array(points, dtype=float)
    u = np.linspace(0, len(pts) - 1, steps)
    i = np.clip(u.astype(int), 0, len(pts) - 2)
    f = (u - i)[:, None]
    g = lambda j: pts[np.clip(j, 0, len(pts) - 1)]
    a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
    q = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f**2 + (3 * b - a - 3 * c + d) * f**3)
    t = unit(np.gradient(q, axis=0))
    n = unit(np.cross(t, [[0.3, 1, 0.2]]))
    o = np.cross(t, n)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    k = around
    w = np.arange(k) / k * 2 * math.pi
    wound = np.cos(3 * w[None] - (s / thick * 1.25)[:, None])
    r = thick * (1 + wound * twist) * (1 + line(s * 30, seed)[:, None] * 0.12)
    p = q[:, None] + n[:, None] * (np.cos(w)[None] * r)[..., None] + o[:, None] * (np.sin(w)[None] * r)[..., None]
    tri = np.array([
        t_ for x in range(len(q) - 1) for y in range(k)
        for t_ in ((x * k + y, x * k + (y + 1) % k, (x + 1) * k + (y + 1) % k),
                   (x * k + y, (x + 1) * k + (y + 1) % k, (x + 1) * k + y))
    ])
    shade = 0.75 + 2 * twist * wound
    if matter == "iron":
        # Hands and sleeves keep the sides of a bar bright: it is seen where its own colour is not.
        shade = shade + np.cos(w - 0.6)[None] ** 4 * (0.9 + line(s * 9, seed + 1)[:, None] * 0.5)
    shade = shade.reshape(-1, 1)
    out = Piece(matter, p.reshape(-1, 3), tri, linear(color) * shade)
    out.ends = (range(k), range(len(q) * k - k, len(q) * k))
    return out


def book(wide, high, deep, color, seed, gilt=True, splay=0.0, fine=True):
    """A book standing on its foot at the origin, its spine to +z, `wide` thick at the spine.

    Not `fine`: fewer triangles, for one of many on a shelf.
    """
    r = np.random.default_rng(seed)
    out = []
    board_, rim = 0.0055, 0.007
    # The cover seen from above: round the spine from one free edge to the other.
    back = -deep / 2
    front = deep / 2 - wide * 0.18
    flat = np.linspace(0, 1, 6) if fine else np.array([0, 0.9, 1])
    t = np.concatenate([flat, 1 + np.linspace(0.12, 0.88, 7 if fine else 3), 3 - flat[::-1]])
    bulge = r.uniform(0.35, 0.6)
    fan = np.array([r.uniform(0.0, 0.1), r.uniform(0.0, 0.1)]) * deep + splay * deep
    path = []
    for v in t:
        if v <= 1 or v >= 2:
            k, s = (v, -1) if v <= 1 else (3 - v, 1)
            z = back + (front - back) * k
            x = s * (wide / 2 + (1 - k) ** 1.6 * fan[0 if s < 0 else 1])
            # The groove where a cover folds.
            x -= s * 0.0045 * math.exp(-(((k - 0.93) / 0.06) ** 2))
            path.append((x, z))
        else:
            a = (v - 1) * math.pi
            path.append((-math.cos(a) * wide / 2 * 1.04, front + math.sin(a) * wide * bulge))
    path = np.array(path)
    tangent = unit(np.gradient(path, axis=0))
    away = np.stack([-tangent[:, 1], tangent[:, 0]], 1)
    away *= np.sign(np.sum(away * (path - [0, 0]), 1))[:, None]
    nb = int(r.integers(2, 5))
    bands = np.linspace(0.16, 0.84, nb) + r.normal(size=nb) * 0.012
    # Rows close together where a band stands out, so that it does stand out.
    v = np.sort(np.concatenate([[0, 0.035, 0.965, 1], np.linspace(0.12, 0.88, 5) if nb < 3 else [0.5],
                                *[[q - 0.028, q - 0.012, q + 0.012, q + 0.028] for q in bands]]))
    if not fine:
        # One band is enough at that size; plain leather above and below it.
        bands = bands[[int(r.integers(nb))]]
        v = np.concatenate([[0, 0.04], bands[0] + np.array([-0.03, -0.012, 0.012, 0.03]), [0.96, 1]])
    mu, mv = len(path), len(v)
    spine = np.clip(1 - np.abs(t - 1.5) / 0.62, 0, 1) ** 0.3 * (np.abs(t - 1.5) < 0.62)
    free = np.where(t < 1.5, t, 3 - t).clip(0, 1)
    tilt = r.normal() * 0.035
    sheets = []
    ridge = np.max([np.exp(-((v - q) / 0.017) ** 4) for q in bands], axis=0)
    # Corners knocked round, each differently; the head of the spine pulled loose.
    knock = {(s, e): r.uniform(0.004, 0.022) for s in (0, 1) for e in (0, 1)}
    for layer in (1, 0):
        p = np.zeros((mu, mv, 3))
        for i in range(mu):
            s = 0 if t[i] < 1.5 else 1
            h = v * high
            off = layer * board_ + spine[i] * ridge * 0.0045 * layer
            q = path[i] + away[i] * 0
            p[i, :, 0] = q[0] + away[i, 0] * off
            p[i, :, 2] = q[1] + away[i, 1] * off
            for e in (0, 1):
                to_end = h if e == 0 else high - h
                cut = knock[s, e] * np.exp(-((free[i] * deep) + to_end) / 0.02)
                h = h + (cut if e == 0 else -cut)
                p[i, :, 2] += cut * (1 - spine[i]) * 0.8
                p[i, :, 0] += (s * 2 - 1) * cut * r.uniform(-0.4, 0.8)
            h = h - spine[i] * np.where(v > 0.99, r.uniform(0, 0.012), 0)
            p[i, :, 1] = h + tilt * (path[i, 1]) * v
        q = p.reshape(-1, 3)
        q = q + noise(q * [30, 22, 30], seed + 1)[:, None] * np.array([[0.0022, 0.0012, 0.0016]])
        sheets.append(q)
    p = np.concatenate(sheets)
    m = mu * mv
    outer = grid(mu, mv)
    # The inside of a cover does not show on a shelf.
    tri = [outer, outer[:, ::-1] + m] if fine else [outer]
    rim_ = [i * mv for i in range(mu)] + [(mu - 1) * mv + j for j in range(1, mv)] \
        + [i * mv + mv - 1 for i in range(mu - 2, -1, -1)] + [j for j in range(mv - 2, 0, -1)]
    side = []
    for a, b in zip(rim_, rim_[1:] + rim_[:1]):
        side += [(a, a + m, b + m), (a, b + m, b)]
    tri.append(np.array(side))
    tri = np.concatenate(tri)
    if np.dot(np.cross(p[outer[0][1]] - p[outer[0][0]], p[outer[0][2]] - p[outer[0][0]]), [-1, 0, 0]) < 0:
        tri = tri[:, ::-1]
    # Leather rubbed pale at edges and bands, dark in the folds, gold left on some bands.
    base = linear(color)
    V, S = np.tile(v, mu), np.repeat(spine, mv)
    F = np.repeat(free, mv)
    edge = np.maximum.reduce([np.exp(-V * high / 0.006), np.exp(-(1 - V) * high / 0.006), np.exp(-F * deep / 0.006)])
    blot = noise(p[:m] * 26, seed + 2)
    rub = np.clip(edge * (0.7 + blot) + S * np.tile(ridge, mu) * 0.3, 0, 1)[:, None]
    c = base * (1 + blot * 0.32)[:, None]
    c = c * (1 - rub * 0.6) + (base * 1.5 + linear("#a07a52") * 0.8) * rub * 0.6
    c *= (1 - 0.45 * np.exp(-(((F - 0.93) / 0.07) ** 2)) * (S < 0.1))[:, None]
    if gilt:
        gold = (S > 0.2) * np.tile(ridge > 0.6, mu) * np.clip(0.75 + noise(p[:m] * 60, seed + 3), 0, 1)
        c = c * (1 - gold[:, None] * 0.8) + linear("#c8963c") * gold[:, None] * 0.8
    c = np.concatenate([c, c * 0.45])
    uv = np.stack([np.repeat(np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]), mv),
                   V * high], 1) * UV_SCALE["leather"]
    out.append(Piece("leather", p, tri, c, uv=np.concatenate([uv, uv]) + r.random(2)))

    # The pages: gatherings of uneven height, hollow along the fore-edge.
    leaves = max(5, int(wide / (0.0055 if fine else 0.0085)))
    x = np.linspace(-1, 1, leaves + 1)
    pp, tt, cc = [], [], []
    # On a shelf only their heads show, in the shade of the covers.
    paper = linear("#c9b48a" if fine else "#6a5540")
    for i in range(leaves):
        xm = (x[i] + x[i + 1]) / 2
        z0 = back + rim + (1 - xm * xm) * wide * 0.16 + r.uniform(0, 0.004)
        z1 = front + wide * bulge * 0.5
        y0, y1 = rim * 0.6, high - rim - r.uniform(0, 0.005)
        fan_ = lambda q: q * (wide / 2 - 0.001)
        open_ = np.interp(xm, [-1, 0, 1], [-fan[0], 0, fan[1]]) * 0.75
        o = len(pp)
        for z, more in ((z0, 1), ((z0 + z1) / 2, 0.33), (z1, 0)):
            for q in (x[i], x[i + 1]):
                for y in (y0, y1):
                    pp.append((fan_(q) + open_ * more, y + (0.0025 * r.normal() if y == y1 else 0) + tilt * z * y / high, z))
        for s in range(2):
            a = o + s * 4
            tt += [(a + 1, a + 5, a + 7), (a + 1, a + 7, a + 3)]
            if i == 0:
                tt += [(a, a + 4, a + 5), (a, a + 5, a + 1)]
            if i == leaves - 1:
                tt += [(a + 2, a + 7, a + 6), (a + 2, a + 3, a + 7)]
        tt += [(o, o + 1, o + 3), (o, o + 3, o + 2)]
        cc += [paper * r.uniform(0.55, 1.12)] * 12
    pp, tt, cc = np.array(pp), np.array(tt), np.array(cc)
    # Flat faces: every triangle has corners of its own.
    out.append(Piece("plain", pp[tt].reshape(-1, 3), np.arange(len(tt) * 3).reshape(-1, 3), cc[tt].reshape(-1, 3)))
    return out


def plane(size, color, at, rot=(0, 0, 0)):
    """A plain box, for the dark seen between boards."""
    x, y, z = (s / 2 for s in size)
    p = np.array([(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)])
    q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    tri = np.array([t for a, b, c, d in q for t in ((a, b, c), (a, c, d))])
    return Piece("plain", p[tri].reshape(-1, 3), np.arange(36).reshape(-1, 3), linear(color)).put(at, rot)


def settle(piece, under):
    """Lets it sink until it lies on the floor or on one of the pieces `under` it."""
    tree = BVHTree.FromPolygons([Vector(v) for q in under for v in q.p],
                                np.concatenate([q.tri + n for q, n in zip(under, np.cumsum([0] + [len(q.p) for q in under]))]).tolist())
    fall = piece.p[:, 1].min() - 0.003
    for v in piece.p:
        far = tree.ray_cast(Vector(v), Vector((0, -1, 0)), 5)[3]
        fall = min(fall, far if far is not None else fall)
    return piece.put((0, -fall, 0))


def unheld(pieces, near=0.014, floor=True):
    """What holds nothing or hangs on nothing: parts that touch no other, and ends of straps and ropes in the air."""
    trees = [BVHTree.FromPolygons([Vector(v) for v in q.p], q.tri.tolist()) for q in pieces]
    low = np.array([q.p.min(0) for q in pieces])
    high = np.array([q.p.max(0) for q in pieces])
    close = lambda points, tree, far: any(tree.find_nearest(Vector(v), far)[0] is not None for v in points)
    n = len(pieces)
    group = list(range(n))

    def root(i):
        while group[i] != i:
            i = group[i]
        return i

    for i in range(n):
        for j in range(i):
            if root(i) == root(j) or np.any(low[i] > high[j] + near) or np.any(low[j] > high[i] + near):
                continue
            if close(pieces[i].p, trees[j], near) or close(pieces[j].p, trees[i], near):
                group[root(i)] = root(j)
    held = {root(i) for i in range(n) if floor and low[i][1] < 0.03}
    sizes = {k: sum(len(pieces[i].p) for i in range(n) if root(i) == k) for k in {root(i) for i in range(n)}}
    held.add(max(sizes, key=sizes.get))
    said = []
    where = lambda v: "(" + ", ".join(f"{x:.2f}" for x in v) + ")"
    for i, q in enumerate(pieces):
        if root(i) not in held:
            said.append(f"part {i} ({q.matter}) at {where(q.p.mean(0))} touches nothing")
        for end, other in ((0, 1), (1, 0)) if q.ends else ():
            at, far = q.p[list(q.ends[end])].mean(0), q.p[list(q.ends[other])].mean(0)
            if (floor and at[1] < 0.04) or np.linalg.norm(at - far) < 0.05:
                continue
            if not any(close([at], trees[j], 0.035) for j in range(n) if j != i):
                said.append(f"part {i} ({q.matter}) ends in the air at {where(at)}")
    return said


def shade(pieces, reach=0.3, rays=40, floor=True):
    """What stands close takes light away: every point is darker the less it sees around it."""
    p = np.concatenate([q.p for q in pieces])
    start = np.cumsum([0] + [len(q.p) for q in pieces])
    tri = np.concatenate([q.tri + s for q, s in zip(pieces, start)])
    if floor:
        n = len(p)
        p = np.concatenate([p, [(-5, 0, -5), (-5, 0, 5), (5, 0, 5), (5, 0, -5)]])
        tri = np.concatenate([tri, [(n, n + 1, n + 2), (n, n + 2, n + 3)]])
    tree = BVHTree.FromPolygons([Vector(v) for v in p], tri.tolist())
    i = np.arange(rays) + 0.5
    a = i * math.pi * (3 - math.sqrt(5))
    rad = np.sqrt(i / rays)
    dome = np.stack([rad * np.cos(a), rad * np.sin(a), np.sqrt(1 - rad**2)], 1)
    for q in pieces:
        if q.burns:
            continue
        t = unit(np.cross(q.n, np.where(np.abs(q.n[:, :1]) > 0.7, [[0.0, 1, 0]], [[1.0, 0, 0]])))
        b = np.cross(q.n, t)
        lit = np.empty(len(q.p))
        for j in range(len(q.p)):
            o = Vector(q.p[j] + q.n[j] * 0.004)
            dirs = dome @ np.stack([t[j], b[j], q.n[j]])
            lost = 0.0
            for d in dirs:
                far = tree.ray_cast(o, Vector(d), reach)[3]
                if far is not None:
                    lost += 1 - (far / reach) ** 0.7 * 0.8
            lit[j] = 1 - lost / rays
        # Dirt collects where little light gets, and brown.
        k = np.clip(lit, 0.05, 1)[:, None]
        q.color = q.color * k ** np.array([[0.95, 1.12, 1.25]])
    return pieces


def seen(pieces, reach=4.0):
    """Leaves out every face that nobody can see, from the side or from above: a heap is mostly those."""
    start = np.cumsum([0] + [len(q.p) for q in pieces])
    tree = BVHTree.FromPolygons([Vector(v) for q in pieces for v in q.p],
                                np.concatenate([q.tri + s for q, s in zip(pieces, start)]).tolist())
    ways = np.array([(math.cos(a) * math.cos(up), math.sin(up), math.sin(a) * math.cos(up))
                     for up in np.radians((8, 30, 52, 74)) for a in np.arange(14) / 14 * 2 * math.pi + up])
    share = np.array([(1, 1, 1), (8, 1, 1), (1, 8, 1), (1, 1, 8)], dtype=float)
    share /= share.sum(1, keepdims=True)
    for q in pieces:
        p = q.p[q.tri]
        n = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        keep = np.zeros(len(p), dtype=bool)
        for i in range(len(p)):
            if p[i, :, 1].max() < 0.006:
                continue
            open_ = ways[ways @ n[i] > 0.02]
            keep[i] = any(tree.ray_cast(Vector(o + n[i] * 0.002), Vector(d), reach)[0] is None
                          for o in share @ p[i] for d in open_)
        q.tri = q.tri[keep]
    return [q for q in pieces if len(q.tri)]
