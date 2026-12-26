"""What is left of adventurers who did not come back, and the hall of whoever saw to that. Part of `build.py`.

Quiet things, seen by people who grieve: no blood, no face, and nothing that anybody could read.
"""

import math

import bpy
import numpy as np

from build import FRAME, IRON, RIVET, blob, group, lathe, level, melted, peg, post, shield_, sword
from shapes import Piece, grid, line, linear, noise, rivet, rope, settle, smooth, smooth_normals, strap, through, unit, worn

CLOAK = "#6f8ba0"
STRAP = "#5a4030"
# The colours of the card in guild.css.
BLUE, GOLD, PAPER, INK, SKY = "#2f5690", "#d9ab45", "#f3e6cb", "#5b4a40", "#b9c6cc"


# --- somebody under a cloak -------------------------------------------------------

def drape(p, faces, sheet, tri, frames=70):
    """Lets a cloth fall over a shape and the floor, and gives back where its points came to lie."""
    scene = bpy.context.scene
    scene.gravity = (0, -9.81, 0)
    scene.frame_start, scene.frame_end = 1, frames
    made = []

    def put(points, polygons, kind):
        mesh = bpy.data.meshes.new("drape")
        mesh.from_pydata(np.asarray(points).tolist(), [], [list(map(int, f)) for f in polygons])
        o = bpy.data.objects.new("drape", mesh)
        scene.collection.objects.link(o)
        made.append((o, mesh))
        return o, o.modifiers.new("m", kind)

    for q, f in ((p, faces), ([(-3, 0, -3), (-3, 0, 3), (3, 0, 3), (3, 0, -3)], [(0, 1, 2, 3)])):
        o, _ = put(q, f, "COLLISION")
        o.collision.thickness_outer = 0.008
        o.collision.cloth_friction = 18
    o, m = put(sheet, tri, "CLOTH")
    s = m.settings
    s.quality, s.mass, s.air_damping = 8, 0.4, 2.5
    s.tension_stiffness = s.compression_stiffness = 14
    s.shear_stiffness, s.bending_stiffness = 6, 0.55
    m.collision_settings.collision_quality = 4
    m.collision_settings.distance_min = 0.006
    m.collision_settings.use_self_collision = True
    m.collision_settings.self_distance_min = 0.006
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for k in range(1, frames + 1):
        scene.frame_set(k)
    done = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.empty(len(done.vertices) * 3, dtype=np.float32)
    done.vertices.foreach_get("co", out)
    for o, mesh in made:
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(mesh)
    return out.reshape(-1, 3).astype(float)


def cloaked_friend(seed=5100):
    """On the back, head towards -z, the hands laid together. The cloak covers all of it."""
    body = [
        blob((0, 0.11, -0.79), (0.085, 0.115, 0.115)), blob((0, 0.075, -0.62), (0.07, 0.06, 0.12)),
        blob((0, 0.1, -0.38), (0.2, 0.11, 0.24)), blob((0, 0.095, -0.05), (0.165, 0.1, 0.24)),
        blob((-0.2, 0.09, -0.4), (0.065, 0.07, 0.16)), blob((0.2, 0.09, -0.4), (0.065, 0.07, 0.16)),
        blob((-0.13, 0.17, -0.2), (0.13, 0.045, 0.06)), blob((0.13, 0.17, -0.2), (0.13, 0.045, 0.06)),
        blob((0, 0.205, -0.2), (0.075, 0.045, 0.06)),
        blob((-0.095, 0.085, 0.3), (0.085, 0.085, 0.3)), blob((0.095, 0.085, 0.3), (0.085, 0.085, 0.3)),
        blob((-0.1, 0.065, 0.62), (0.055, 0.06, 0.24)), blob((0.1, 0.065, 0.62), (0.055, 0.06, 0.24)),
        blob((-0.115, 0.12, 0.83), (0.045, 0.12, 0.06)), blob((0.115, 0.12, 0.83), (0.045, 0.12, 0.06)),
    ]
    p, f = melted(body)
    p, f = through(p, f, "REMESH", mode="VOXEL", voxel_size=0.018)
    nx, ny = 62, 134
    u, v = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny))
    u, v = u.ravel(), v.ravel()
    # Cut wider at the hem, its corners round; laid down by hand, so not quite straight.
    half = 0.5 + 0.06 * v
    round_ = 1 - 0.16 * np.clip(np.abs(v) - 0.72, 0, 1) / 0.28 * np.abs(u)
    flat = np.stack([u * half * round_, np.zeros(len(u)), v * 1.2 * (1 - 0.04 * u**2)], 1)
    ripple = noise(flat * [7, 1, 3], seed) * 0.03
    start = flat + np.stack([u * 0, 0.33 + ripple, u * 0 - 0.01], 1)
    tri = np.array([(a, b, c) for a, b, c in grid(ny, nx)])
    n = smooth_normals(start, tri)
    if n[:, 1].mean() < 0:
        tri = tri[:, ::-1]
    q = drape(p, f, start, tri)
    q = smooth(q, tri, 1, 0.4) * [1, 1, 0.97]
    n = smooth_normals(q, tri)
    # Folds: their backs catch the light, and it is dark between them.
    out = np.einsum("ij,ij->i", q - smooth(q, tri, 10), n)
    c = linear(CLOAK) * (1 + noise(flat * [9, 1, 5], seed + 1)[:, None] * 0.12)
    c = c * np.clip(1 + out / 0.012, 0.5, 1.3)[:, None]
    # A border woven in, and the hem below it, dusty from the road.
    edge = np.minimum((1 - np.abs(u)) * half, (1 - np.abs(v)) * 1.2)
    c = np.where(((edge > 0.045) & (edge < 0.08))[:, None], linear("#a89f84") * (0.8 + out[:, None] * 12), c)
    c = c * (1 - 0.3 * np.exp(-edge / 0.02)[:, None])
    cloak = Piece("cloth", q, tri, c, n, rest=flat[:, [0, 2, 1]] * 1.5)
    # Its clasp lies over the breast, where it was closed for the last time.
    near = int(np.argmin(np.linalg.norm(flat - [0, 0, -0.5], axis=1)))
    at, up = q[near], n[near]
    return [cloak,
            rivet(at - up * 0.008, up, 0.032, "#b08d4a", seed + 5),
            rivet(at + up * 0.012, up, 0.013, "#8fb6c4", seed + 6)]


# --- guild cards ------------------------------------------------------------------

def sheet(x0, x1, y0, y1, color, lift, nx=5, ny=9, back=False):
    """A flat patch of colour, `lift` before the paper."""
    x, y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    p = np.stack([x.ravel(), y.ravel(), np.full(x.size, lift)], 1)
    return turned_to(p, np.array(list(grid(ny, nx))), color, -1 if back else 1)


def fan(outline, color, lift):
    """A flat outline round its middle, such as a star."""
    o = np.array(outline, dtype=float)
    p = np.concatenate([[o.mean(0)], o])
    p = np.concatenate([p, np.full((len(p), 1), lift)], 1)
    m = len(o)
    return turned_to(p, np.array([(0, i + 1, (i + 1) % m + 1) for i in range(m)]), color, 1)


def turned_to(p, tri, color, side):
    if smooth_normals(p, tri)[:, 2].mean() * side < 0:
        tri = tri[:, ::-1]
    return Piece("plain", p, tri, linear(color))


def card(seed, wear=0.4, high=0.17, hair="#6b4a33", dress="#7d6a48", scratched=False):
    """An adventurer's card, its hole at the origin, hanging down, its face to +z. `wear`: 0 new, 1 long on the cord."""
    r = np.random.default_rng(seed)
    wide = high * 0.7
    top, foot = high * 0.07, -high * 0.93
    X, L = wide / 2, high * 0.008
    at = lambda u, v: (u * wide / 2, top - v * high)
    patch = lambda u0, u1, v0, v1, color, k, nx=5, ny=5: sheet(u0 * X, u1 * X, top - v1 * high, top - v0 * high, color, L * k, nx, ny)
    round_ = lambda u, v, a, b, color, k, n=12: fan([(at(u, v)[0] + math.cos(t) * a * high, at(u, v)[1] + math.sin(t) * b * high) for t in np.arange(n) / n * 2 * math.pi], color, L * k)
    out = [sheet(-X, X, foot, top, PAPER, 0, 9, 13), sheet(-X, X, foot, top, "#223f6c", -L * 1.6, 9, 13, True)]
    # Its cut edges.
    rim = [(-X, foot), (X, foot), (X, top), (-X, top)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        s = np.linspace(0, 1, 9)[:, None]
        e = np.array(a) * (1 - s) + np.array(b) * s
        p = np.concatenate([np.c_[e, np.zeros(9)], np.c_[e, np.full(9, -L * 1.6)]])
        t = np.array([q for i in range(8) for q in ((i, i + 9, i + 1), (i + 1, i + 9, i + 10))])
        out.append(Piece("plain", p, t, linear("#c9b48c")))
    out += [patch(-1, 1, 0, 0.21, BLUE, 1, 9, 4), patch(-1, 1, 0.21, 0.245, GOLD, 1, 9, 2)]
    star = [(at(-0.62, 0.115)[0] + math.sin(k * math.pi / 5) * high * (0.075 if k % 2 == 0 else 0.032),
             at(-0.62, 0.115)[1] + math.cos(k * math.pi / 5) * high * (0.075 if k % 2 == 0 else 0.032)) for k in range(10)]
    out += [fan(star, GOLD, L * 2), patch(-0.28, 0.82, 0.075, 0.105, "#e8dcc0", 2, 5, 2), patch(-0.28, 0.5, 0.14, 0.16, "#a9bcd6", 2, 5, 2)]
    # Who it was: hair, a face without features, shoulders.
    out += [patch(-0.86, 0.02, 0.3, 0.68, SKY, 1),
            patch(-0.72, -0.12, 0.57, 0.68, dress, 2), round_(-0.42, 0.45, 0.077, 0.095, hair, 2), round_(-0.42, 0.475, 0.052, 0.068, "#dcb594", 3)]
    out += [patch(0.16, 0.86, 0.32, 0.355, INK, 1, 4, 2)]
    out += [patch(0.16, float(0.16 + r.uniform(0.35, 0.62)), v, v + 0.018, "#8d7a66", 1, 4, 2) for v in (0.42, 0.48, 0.54, 0.6)]
    out += [patch(-0.86, float(r.uniform(0.1, 0.4)), v, v + 0.018, "#8d7a66", 1, 5, 2) for v in (0.76, 0.82, 0.88)]
    out += [round_(0.62, 0.82, 0.075, 0.075, BLUE, 1, 14), round_(0.62, 0.82, 0.055, 0.055, PAPER, 2, 14), round_(0.62, 0.82, 0.03, 0.03, BLUE, 3, 8)]
    if scratched:
        # Something heavy was dragged over it: three furrows, torn pale at their sides.
        for u, d, w in ((-0.95, 0.62, 0.007), (-0.66, 0.74, 0.011), (-0.3, 0.6, 0.006)):
            s = np.linspace(0, 1, 9)
            x, y = (u + d * s + line(s * 5, seed + int(u * 90)) * 0.05) * X, top - (0.4 + 0.5 * s) * high
            w = w * high * np.sin(np.clip(s * 1.08, 0, 1) * math.pi) ** 0.5
            for grow, color, k in ((2.0, "#fffaf0", 4), (1.0, "#33261f", 5)):
                p = np.concatenate([np.stack([x - w * grow, y, s * 0 + L * k], 1), np.stack([x + w * grow, y + w, s * 0 + L * k], 1)])
                t = np.array([q for i in range(8) for q in ((i, i + 9, i + 1), (i + 1, i + 9, i + 10))])
                out.append(turned_to(p, t, color, 1))
    bow, tw = r.uniform(-1, 1) * 0.05 * (0.3 + wear), r.uniform(-1, 1) * 0.25 * wear
    corner, bent = r.choice([-1, 1]), 0.35 + 0.5 * wear

    def used(p):
        y = (p[:, 1] - foot) / high
        z = p[:, 2] + bow * high * (4 * (y - 0.5) ** 2 - 1) + tw * p[:, 0] * (y - 0.5)
        # One corner was folded once and never lay flat again.
        k = np.clip(corner * p[:, 0] / X - y * 1.6 - 0.42, 0, 1)
        return np.stack([p[:, 0], p[:, 1] + k * bent * high * 0.12, z + k * bent * high * 0.4], 1)

    for q in out:
        q.warp(used)
        dirt = np.clip(0.5 + noise(q.p * 6 / high + seed, seed), 0, 1)[:, None] * wear
        q.color = q.color * (1 - dirt * 0.45) + linear("#6b5238") * dirt * 0.2
    return out


# Hair and clothes of those whose cards hang there; the last is the newest.
WHO = [("#3a2a22", "#5a4632"), ("#8a8078", "#4a3a3a"), ("#a8743c", "#434f3e"), ("#2c2622", "#75603a"), ("#7a4326", "#3b4a50"), ("#c9a868", "#5c4a62"), ("#4a3424", "#6a5a3a"), ("#6b4632", CLOAK)]


def card_cord(seed=5200, wide=0.92, sag=0.13):
    """A cord with eight cards on it, the loops at its ends at x = ±wide/2 and y = 0.32, so that it hangs clear of y = 0."""
    r = np.random.default_rng(seed)
    y = lambda x: -sag * (1 - (2 * x / wide) ** 2)
    xs = np.linspace(-wide / 2, wide / 2, 9)
    cord = rope([(x, y(x), 0) for x in xs], 0.0085, "#8a7048", seed, steps=60, around=7)
    cord.ends = None
    out = [cord]
    for m in (-1, 1):
        ring = rope([(m * wide / 2 + math.cos(a) * 0.026, 0.022 + math.sin(a) * 0.026, 0) for a in np.linspace(0, 2 * math.pi, 9)], 0.008, "#8a7048", seed + m, steps=18, around=6)
        ring.ends = None
        out.append(ring)
    for i, (hair, dress) in enumerate(WHO):
        x = (i - 3.5) * wide * 0.108
        wear = 0.12 if i == len(WHO) - 1 else r.uniform(0.6, 1)
        z = 0.014 + (i % 2) * 0.012
        loop = rope([(x, y(x) + 0.013, 0), (x, y(x) + 0.004, z + 0.007), (x, y(x) - 0.016, z + 0.008), (x, y(x) - 0.02, z - 0.004), (x, y(x) - 0.006, -0.011), (x, y(x) + 0.013, 0)], 0.0035, STRAP, seed + 20 + i, steps=16, around=5)
        loop.ends = None
        out.append(loop)
        out += group(card(seed + 40 + i, wear, 0.18, hair, dress), (x, y(x) - 0.012, z), (r.uniform(-0.06, 0.02), r.uniform(-0.18, 0.18), r.normal() * 0.09))
    return group(out, (0, 0.32, 0))


def fallen_card(seed=5300):
    """One card on the floor, face up, as large as it must be to be found."""
    out = group(card(seed, 0.2, 0.32, *WHO[-1], scratched=True), (0, 0, 0), (-math.pi / 2, 0, 0))
    out = group(out, (0.02, 0, -0.13), (0, 0.32, 0))
    low = min(q.p[:, 1].min() for q in out)
    return group(out, (0, 0.012 - low, 0))


# --- the hall ---------------------------------------------------------------------

def stuffed(half, seed, color, matter="cloth", tris=700, corner=0.55, voxel=0.013):
    """Something soft and full, pressed square; its middle at the origin."""
    p, f = blob((0, 0, 0), (1, 1, 1), 28, 18)
    p = np.array(p)
    p = np.sign(p) * np.abs(p) ** corner * half
    load = 1 + noise(p * 6 + seed, seed)[:, None] * 0.09
    p = p * load * np.stack([1.05 - p[:, 1] / half[1] * 0.1, p[:, 1] * 0 + 1, 1.05 - p[:, 1] / half[1] * 0.12], 1)
    q = worn(p, f, seed, voxel, 2, 0, tris, color, matter=matter, hew=0.007, pale="#b9a988")
    # It creases where it is full.
    k = line(q.p[:, 1] * 26 + noise(q.p * 7, seed + 2) * 1.5, seed + 3)
    q.color = q.color * (1 - np.clip(k, 0, 1) * 0.35)[:, None]
    return q


def buckle(at, size, seed):
    x, y, z = at
    ring = rope([(x + a * size, y + b * size, z) for a, b in ((-1, -0.8), (-1, 0.8), (1, 0.8), (1, -0.8), (-1, -0.8))], size * 0.2, RIVET, seed, 0, "iron", steps=20, around=6)
    ring.ends = None
    return ring


def pack_(seed, color, roll):
    """A traveller's pack standing on its foot, its front to +z."""
    out = [stuffed((0.23, 0.29, 0.15), seed, color, tris=1100).put((0, 0.29, 0)),
           stuffed((0.15, 0.1, 0.05), seed + 1, color, tris=420).put((0, 0.18, 0.165)),
           stuffed((0.245, 0.1, 0.175), seed + 2, "#6b4c30", "leather", 800).put((0, 0.55, 0.012))]
    for i, x in enumerate((-0.11, 0.11)):
        s = strap([(x, 0.6, 0.13), (x, 0.53, 0.196), (x, 0.42, 0.19), (x, 0.3, 0.175), (x, 0.2, 0.222)], [(0, 1, 0.6), (0, 0.4, 1), (0, 0, 1), (0, 0, 1), (0, 0.2, 1)], 0.034, 0.009, STRAP, seed + 5 + i, matter="leather")
        s.ends = None
        out += [s, buckle((x, 0.4, 0.206), 0.024, seed + 8 + i)]
    n = 26
    wind = [(0.1 * (1 + 0.12 * k / n) , a) for k, a in enumerate(np.arange(n) / n * 2 * math.pi)]
    p = [(x, math.sin(a) * rad * tie, math.cos(a) * rad * tie) for x, tie in ((-0.3, 0.94), (-0.27, 1), (-0.19, 1), (-0.165, 0.82), (-0.14, 1), (0, 1.02), (0.14, 1), (0.165, 0.82), (0.19, 1), (0.27, 1), (0.3, 0.94)) for rad, a in wind]
    f = [list(range(n)), list(range(10 * n, 11 * n))[::-1]] + [[j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n] for j in range(10) for i in range(n)]
    rolled = worn(p, f, seed + 12, 0.011, 1, 0, 900, roll, matter="cloth", hew=0.004, pale="#cfc4ab")
    # The end of the roll, layer in layer.
    rad = np.hypot(rolled.p[:, 1], rolled.p[:, 2])
    end = np.abs(rolled.p[:, 0]) > 0.27
    rolled.color = rolled.color * np.where(end, 0.7 + 0.45 * np.sin(rad * 260), 1)[:, None]
    out.append(rolled.put((0, 0.735, -0.02), (0, 0, seed % 7 * 0.012)))
    for x in (-0.165, 0.165):
        tie = rope([(x, 0.735 + math.sin(a) * 0.093, -0.02 + math.cos(a) * 0.093) for a in np.linspace(0, 2 * math.pi, 13)], 0.009, STRAP, seed + 14, steps=26, around=6)
        tie.ends = None
        out.append(tie)
    return out


def helmet(seed):
    """A plain helmet with a dent, its rim at the origin."""
    out = [lathe([(0.148, 0), (0.152, 0.02), (0.14, 0.024), (0.138, 0.08), (0.118, 0.135), (0.07, 0.175), (0.0, 0.186)], 20, seed, "#77757a", rub=2, tris=520)]
    out.append(strap([(0, 0.02 + 0.17 * math.sin(a), 0.143 * math.cos(a)) for a in np.linspace(0.05, math.pi - 0.05, 9)], [(0, math.sin(a), math.cos(a)) for a in np.linspace(0.05, math.pi - 0.05, 9)], 0.03, 0.009, IRON, seed + 1))
    out[-1].ends = None
    return out


def laid(pieces, at, rot, under):
    """Puts a thing down as one: it sinks until the first of its parts lies on something."""
    pieces = group(pieces, at, rot)
    whole = Piece("plain", np.concatenate([q.p for q in pieces]), np.concatenate([q.tri + n for q, n in zip(pieces, np.cumsum([0] + [len(q.p) for q in pieces]))]), linear("#000000"))
    before = whole.p[0].copy()
    settle(whole, under) if under else whole.put((0, -whole.p[:, 1].min(), 0))
    return group(pieces, whole.p[0] - before)


def packs_heap(seed=5400):
    """Packs, shields and a helmet, thrown on one another against a wall: more than one party's."""
    out = []
    def add(pieces, at, rot=(0, 0, 0)):
        out.extend(laid(pieces, at, rot, list(out)))
    add(pack_(seed, "#6f6048", "#4f6170"), (-0.5, 0.6, -0.42), (-0.12, 0.25, 0.04))
    add(pack_(seed + 30, "#5a5a44", "#8a5a3c"), (0.16, 0.6, -0.5), (-0.1, -0.2, -0.05))
    add(pack_(seed + 60, "#74583c", "#6a7a56"), (0.68, 0.7, -0.3), (0.0, -0.5, -0.5))
    # Two on their backs before them, one across both.
    add(pack_(seed + 90, "#66604f", "#7a6a86"), (-0.32, 0.5, 0.28), (-1.35, 0.4, 0))
    add(pack_(seed + 120, "#7a6a4a", "#50685e"), (0.24, 0.5, 0.2), (-1.3, -0.45, 0.05))
    add(group(shield_(seed + 150), scale=0.95), (-0.84, 0.7, 0.14), (-0.32, -0.35, 0.2))
    add(shield_(seed + 170), (0.78, 0.8, 0.22), (-0.4, 0.45, 1.1))
    add(helmet(seed + 190), (-0.36, 0.5, 0.7), (0.25, 0.6, 0.2))
    add(helmet(seed + 195), (0.14, 1.9, -0.44), (0.12, 0.5, -0.12))
    add(sword(seed + 200, 0.84), (-0.42, 1.0, 0.74), (-math.pi / 2 + 0.06, -1.9, 0))
    # It keeps within its place: no more than 1.05 from the middle to any side.
    lo, hi = np.min([q.p.min(0) for q in out], 0), np.max([q.p.max(0) for q in out], 0)
    size = min(1, 2.1 / max(hi[0] - lo[0], hi[2] - lo[2]))
    mid = (lo + hi) / 2 * size
    return group(out, (-mid[0], 0, -mid[2]), scale=size)


def struck_floor(seed=5500):
    """Where the hammer comes down: slabs broken outwards from one place. Lower than the warnings on the floor."""
    r = np.random.default_rng(seed)
    # The nearer to where it strikes, the smaller the pieces.
    m = 58
    d = 1.12 * (np.arange(m) + 0.5) ** 0.78 / m**0.78 + r.uniform(-0.03, 0.03, m)
    a = np.arange(m) * 2.399 + r.uniform(-0.5, 0.5, m)
    seeds = np.stack([np.cos(a) * d * 1.06, np.sin(a) * d * 0.94], 1)
    # Around them stands what did not break.
    b = np.arange(22) / 22 * 2 * math.pi
    far = np.stack([np.cos(b), np.sin(b)], 1) * 1.32

    def cell(k):
        """What is nearer to this seed than to any other."""
        poly = [np.array(q) for q in ((-2.0, -2.0), (2.0, -2.0), (2.0, 2.0), (-2.0, 2.0))]
        for o in np.concatenate([np.delete(seeds, k, 0), far]):
            way, mid = o - seeds[k], (o + seeds[k]) / 2
            side, cut = [(q - mid) @ way for q in poly], []
            for u in range(len(poly)):
                v = (u + 1) % len(poly)
                if side[u] <= 0:
                    cut.append(poly[u])
                if side[u] * side[v] < 0:
                    cut.append(poly[u] + (poly[v] - poly[u]) * side[u] / (side[u] - side[v]))
            poly = cut
        keep = [q for u, q in enumerate(poly) if np.linalg.norm(q - poly[u - 1]) > 0.02]
        return keep

    out = []

    def slab(corners, high, tilt, color):
        c = np.array(corners)
        m = len(c)
        mid = c.mean(0)
        # Chipped along its sides: every side has points of its own.
        edge = []
        for k in range(m):
            a, b = c[k], c[(k + 1) % m]
            for s in (0, 0.3, 0.62):
                edge.append(a + (b - a) * s)
        e = np.array(edge)
        e = mid + (e - mid) * (1 - 0.011 / np.maximum(np.linalg.norm(e - mid, axis=1), 0.03))[:, None]
        e = e + r.normal(size=e.shape) * 0.0045
        lean = lambda q: high + ((q - mid) @ tilt)
        m = len(e)
        inner = mid + (e - mid) * (1 - 0.014 / np.maximum(np.linalg.norm(e - mid, axis=1), 0.05))[:, None]
        clip = lambda y: np.clip(y, 0.005, 0.025)
        p = np.concatenate([np.c_[e[:, 0], np.full(m, 0.001), e[:, 1]], np.c_[e[:, 0], clip(lean(e) - 0.005), e[:, 1]], np.c_[inner[:, 0], clip(lean(inner)), inner[:, 1]], [[mid[0], clip(lean(mid[None]))[0], mid[1]]]])
        t = []
        for i in range(m):
            j = (i + 1) % m
            t += [(i, m + i, j), (j, m + i, m + j), (m + i, 2 * m + i, m + j), (m + j, 2 * m + i, 2 * m + j), (2 * m + i, 3 * m, 2 * m + j)]
        t = np.array(t)
        q = Piece("stone", p, t, linear(color))
        if q.n[-1][1] < 0:
            q = Piece("stone", p, t[:, ::-1], linear(color))
        k = np.concatenate([np.full(m, 0.45), np.full(m, 1.35), np.full(m, 1.0), [1.0]])[:, None]
        q.color = q.color * k * (1 + noise(p * 9, seed)[:, None] * 0.2)
        return q

    for k in range(m):
        reach = np.linalg.norm(seeds[k])
        corners = cell(k)
        if len(corners) < 3 or reach > 0.88 or (reach > 0.7 and r.random() < 0.2):
            continue
        c = np.array(corners)
        # The dark it lies in, a little wider than itself.
        mid = c.mean(0)
        wide = mid + (c - mid) * 1.02
        out.append(Piece("plain", np.array([(mid[0], 0.003, mid[1])] + [(x, 0.003, z) for x, z in wide]), np.array([(0, (i + 1) % len(c) + 1, i + 1) for i in range(len(c))]), linear("#17110e")))
        if out[-1].n[0][1] < 0:
            out[-1].tri, out[-1].n = out[-1].tri[:, ::-1], -out[-1].n
        # Driven down in the middle, thrown up round it, nearly level at the rim.
        high = np.interp(reach, [0, 0.25, 0.5, 1.0], [0.007, 0.012, 0.019, 0.01]) + r.uniform(-0.003, 0.003)
        lean = seeds[k] / max(reach, 0.05) * np.interp(reach, [0, 0.3, 0.6, 1.0], [0.02, 0.07, 0.03, -0.02]) + r.normal(size=2) * 0.014
        out.append(slab(corners, high, lean, ["#a79d90", "#978e83", "#8b8279", "#9a8f80"][int(r.integers(4))]))
    for i in range(16):
        a, d = r.uniform(0, 2 * math.pi), r.uniform(0.02, 0.3)
        out.append(rivet((math.cos(a) * d, 0.008, math.sin(a) * d), (r.normal() * 0.3, 1, r.normal() * 0.3), r.uniform(0.008, 0.018), "#b5ab9d", seed + 60 + i))
        out[-1].matter = "stone"
    return out


def belt(at, long, seed, color=STRAP, wide=0.05):
    """A belt hung over a peg by its middle; its buckle is at the end of the longer half."""
    x, y, z = at
    out = []
    for m, k in ((-1, 1.0), (1, 0.82)):
        lean = m * 0.045
        path = [(x - m * 0.004, y + 0.026, z), (x + m * 0.024, y + 0.004, z), (x + lean, y - long * k * 0.4, z + 0.006), (x + lean * 1.2, y - long * k * 0.8, z + 0.002), (x + lean * 0.9, y - long * k, z + 0.012)]
        s = strap(path, [(0, 1, 0.5), (m, 0.4, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)], wide, 0.009, color, seed + m, matter="leather")
        s.ends = None
        out.append(s)
    out.append(buckle((x - 0.04, y - long - 0.012, z + 0.02), wide * 0.62, seed + 4))
    out += [rivet((x + 0.053, y - long * 0.82 * k, z + 0.017), (0, 0, 1), 0.007, RIVET, seed + 7 + i) for i, k in enumerate((0.62, 0.74, 0.86))]
    return out


def strap_hooks(seed=5600):
    """A frame of beams against a wall, and on its pegs what adventurers wore: belts and a satchel.

    Two pegs, 0.92 apart, are left for the cord of cards: at (-0.04, 1.235, -0.11) its middle hangs right.
    """
    z = -0.34
    out = [post((x, z), 1.72, 0.13, seed + i, FRAME[i % 3], (0, lean)) for i, (x, lean) in enumerate(((-0.78, 0.015), (0.8, -0.02)))]
    out += [level(post((0, 0), 0.56, 0.12, seed + 5 + i, FRAME[(i + 1) % 3]).put((0, -0.28, 0)), (x, 0.055, z + 0.06), "z") for i, x in enumerate((-0.78, 0.8))]
    out.append(level(post((0, 0), 1.86, 0.13, seed + 8, FRAME[1]).put((0, -0.93, 0)), (0, 1.56, z + 0.1)))
    out.append(level(post((0, 0), 1.7, 0.09, seed + 9, FRAME[2]).put((0, -0.85, 0)), (0, 0.72, z + 0.08)))
    front = z + 0.155
    xs = (-0.74, -0.5, 0.42, 0.62, 0.8)
    out += [peg((x, 1.55, front - 0.02), 0.15, seed + 20 + i) for i, x in enumerate(xs)]
    hang = front + 0.075
    out += belt((-0.74, 1.575, hang), 0.72, seed + 30, "#5a4030") + belt((0.62, 1.575, hang), 0.62, seed + 40, "#7a5230", 0.042) + belt((0.8, 1.575, hang), 0.84, seed + 50, "#3f3330", 0.058)
    # A satchel by its strap, on the peg that carries the cord's far end.
    s = strap([(0.3, 0.98, hang), (0.36, 1.3, hang - 0.03), (0.42, 1.58, hang - 0.035), (0.48, 1.3, hang - 0.03), (0.52, 0.98, hang)], [(-1, 0, 0.6), (-1, 0.3, 0.6), (0, 1, 0.6), (1, 0.3, 0.6), (1, 0, 0.6)], 0.032, 0.008, "#6b4c30", seed + 70, matter="leather")
    s.ends = None
    out += [s, stuffed((0.15, 0.115, 0.05), seed + 71, "#75603a", "leather", 520).put((0.41, 0.93, hang)), stuffed((0.158, 0.07, 0.057), seed + 72, "#5c4029", "leather", 420).put((0.41, 0.99, hang + 0.006)), buckle((0.41, 0.92, hang + 0.064), 0.02, seed + 73)]
    return out


PROPS = {
    "cloaked-friend": cloaked_friend,
    "card-cord": card_cord,
    "fallen-card": fallen_card,
    "packs-heap": packs_heap,
    "struck-floor": struck_floor,
    "strap-hooks": strap_hooks,
}
