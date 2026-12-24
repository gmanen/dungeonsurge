"""Magister Corvin, storm wizard: proud, precise, and always in a wind that nobody else feels.

A cape of raven feathers in five rows, a collar like a fan behind his head, a slate robe with one line of
lightning above its hem, a pale sash; grey hair with a white streak, blown back. `body` is what his clothes fall
on in Blender (drape.py), `GARMENTS` what falls, `outfit` and `hair` the finished parts.
"""

import math

import numpy as np

from body import CHIN, HEAD_Z, SHOULDER, WRIST, FINGERS, PALM, arm, arm_radius, arm_z, hand, head_point, on_torso, ring, shell, sleeve, trouser, trunk
from boneclothes import closed, middle_of, swinging
from drawn import COOL, blur, folds, hung, pen, tone, under, wedge
from hair import Hair, scalp
from mesh import curve, smooth, spline, unit
from outfits import D, Suit, boots, ease, legs, weave

ROBE, ROBE_DARK, NIGHT, SASH, SILVER = "#69717d", "#454c59", "#2b3142", "#93cfc9", "#c6ced8"
FEATHER = ("#aaa9a5", "#8b8b8b", "#6f7075", "#56585f")  # four rows, each a step darker than the one above
UNDER, BOOT, COPPER = "#3b3d46", "#2e2a33", "#c9622f"
INK = (0.46, 0.44, 0.54)
LINING = "#6c7484"  # always in shade: painted dark slate it would look black
WAIST = 1.055
TALL, UP = 1.11, 0.1045
FACE = 1.447


# --- his build: long legs, a long narrow face ------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.46, y)[..., None]
    return np.array([1.03, 1, 1.0]) * (1 - k) + np.array([0.915, 1, 0.99]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        # Hollow cheeks, a long jaw, a nose with a high bridge.
        low = np.clip(1 - (y - 1.452) / 0.074, 0, 1)
        p[..., 0] *= 1 - 0.36 * low**1.2 * smooth(-0.035, 0.045, p[..., 2]) * (y > 1.4465) * (np.abs(p[..., 0]) < 0.088)
        g = lambda h0, sx, sh: np.exp(-((p[..., 0] / sx) ** 2) - ((y - 1.452 - h0) / sh) ** 2)
        ahead = smooth(0.05, 0.075, p[..., 2]) * (y > 1.447)
        p[..., 2] += ahead * (0.0040 * g(0.078, 0.007, 0.010) + 0.0020 * g(0.064, 0.007, 0.008) - 0.0030 * g(0.038, 0.020, 0.010))
    p[..., 1] = np.where(y < 0.95, y * TALL, np.where(y < FACE, y + UP, FACE + UP + (y - FACE) * 1.085))
    return p


def unbuild(p):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1]
    p[..., 1] = np.where(y < 0.95 + UP, y / TALL, np.where(y < FACE + UP, y - UP, FACE + (y - FACE - UP) / 1.085))
    return p / _wide(p[..., 1])


# How far down his hair grows: high at the temples, a point in the middle.
hairline = curve([0, 10, 26, 44, 62, 78, 96, 112, 140, 180], [0.183, 0.187, 0.198, 0.192, 0.160, 0.120, 0.112, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.37)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- what falls -------------------------------------------------------------------------------------


def skirt():
    a, t = np.meshgrid(np.linspace(-180, 180, 57), np.linspace(0, 1, 15))
    d = 0.945 * t
    half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.162, 0.170, 0.170])(d) + 0.018 + 0.09 * d
    front = curve([0, 0.08, 0.16, 0.6], [0.090, 0.100, 0.104, 0.104])(d) + 0.018 + 0.09 * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.092, 0.112, 0.120, 0.120])(d) + 0.018 + 0.10 * d
    x, z = ring(a * D, half, front, rear, 2.1)
    return np.stack([x, WAIST - d, z], -1)


def cape():
    """From collarbone to collarbone round the back, down to the calves, behind the arms."""
    a, t = np.meshgrid(np.linspace(74, 286, 41) * D, np.linspace(0, 1, 14))
    out = curve([0, 0.05, 0.14, 0.3, 1], [[0.095, 0.085], [0.185, 0.130], [0.235, 0.160], [0.265, 0.200], [0.470, 0.400]])(t)
    return np.stack([out[..., 0] * np.sin(a), 1.405 - 0.98 * t, out[..., 1] * np.cos(a) - 0.02], -1)


def shoulders():
    a, t = np.meshgrid(np.linspace(27, 333, 49) * D, np.linspace(0, 1, 12))
    out = curve([0, 0.06, 0.15, 0.3, 0.5, 1], [[0.082, 0.082], [0.115, 0.098], [0.190, 0.122], [0.245, 0.145], [0.275, 0.165], [0.325, 0.215]])(t)
    return np.stack([out[..., 0] * np.sin(a), 1.415 - 0.27 * t, out[..., 1] * np.cos(a) - 0.012], -1)


GARMENTS = {
    "skirt": dict(start=skirt, net=(14, 45), low=0.06, top=1.17, full=1.14, gather=[6, 0.030], bend=3.5, waves=3, mass=0.4, frames=70, pins=[1, 0.4], wind=[1, 0, -0.3, 350], seed=6),
    "cape": dict(start=cape, net=(12, 33), low=0.30, top=1.54, full=1.12, bend=20, waves=1, mass=0.4, frames=60, pins=[1, 0.8, 0.4], wind=[0.3, 0, -1, 1800], gap=0.012, seed=14),
    "shoulders": dict(start=shoulders, net=(10, 37), low=1.05, top=1.54, full=1.05, bend=18, waves=1, mass=0.4, frames=60, pins=[1, 0.8], arms=True, gap=0.014, seed=3),
}


def body(s):
    shell(s.part, np.linspace(0.842, 1.40, 24), 0.014, s.plain(ROBE), weights=trunk)
    legs(s, BOOT, puff=0.0, low=0.15)
    boots(s, BOOT, top=0.30)
    m = s.part.mark()
    x = np.linspace(0.153, 0.62, 24)
    sleeve(s.part, x, 0.016, s.plain(ROBE))
    s.part.mirror(m)


# --- feathers -------------------------------------------------------------------------------------------


def plume(s, colour, seed):
    """One feather's picture: a quill, one half in shade, a tip that darkens in one clean slant, two or three barbs."""
    rng = np.random.default_rng(seed)
    p = s.patch(120, 520, colour)
    p.shade(lambda u, v: 1.06 - 0.10 * v)
    tone(p, [[(0, 0), (0.48, 0), (0.52, 1), (0, 1)]], (0.80, 0.80, 0.85))
    tone(p, [[(0, 0.70), (0.5, 0.80), (1, 0.68), (1, 1), (0, 1)]], (0.74, 0.75, 0.82))
    lines = []
    for k in range(3):
        v, m = 0.34 + 0.17 * k + rng.uniform(-0.04, 0.04), 1 if (k + seed) % 2 else -1
        lines.append([(0.5 + m * 0.06, v), (0.5 + m * 0.26, v + 0.07), (0.5 + m * 0.5, v + 0.17)])
    pen(p, lines, 4, (0.62, 0.61, 0.68))
    pen(p, [[(0.5, 0.0), (0.505, 0.5), (0.52, 0.97)]], 6, INK)
    return p


def narrowed(q, low, back):
    """The cloth under the feathers: it ends above their tips and draws back from the opening, so that it never shows."""
    rows, cols = q.shape[:2]
    out = []
    for t in np.linspace(0, 1, rows):
        r = min(t * low * (rows - 1), rows - 1.001)
        i = int(r)
        row = q[i] * (1 - r + i) + q[i + 1] * (r - i)
        e = back * smooth(0.0, 0.5, t)
        out.append(np.stack([np.interp(np.linspace(e, 1 - e, cols), np.linspace(0, 1, cols), row[:, k]) for k in range(3)], -1))
    return np.stack(out)


def feathers(s, q, weights, rows, dark):
    """Rows of large feathers laid over a fallen cloth like tiles.

    `rows`: (how far down it begins, length and half width in metres, how many, how far it stands off, how much its
    tip lifts, pictures).
    """
    r_, c_ = q.shape[:2]
    soft = blur(blur(q, 4.0 if c_ > 62 else 2.0, 1), 1.0, 0)
    n = unit(np.cross(np.gradient(soft, axis=1), np.gradient(soft, axis=0)))
    if np.sum(n * (soft - soft.mean((0, 1))) * [1, 0, 1]) < 0:
        n = -n
    long = np.linalg.norm(np.diff(soft, axis=0), axis=2).sum(0).mean()

    def look(net, u, v):
        u, v = np.clip(u, 0, 1) * (c_ - 1), np.clip(v, 0, 1) * (r_ - 1)
        i, j = np.minimum(v.astype(int), r_ - 2), np.minimum(u.astype(int), c_ - 2)
        a, b = (v - i)[..., None], (u - j)[..., None]
        return (net[i, j] * (1 - b) + net[i, j + 1] * b) * (1 - a) + (net[i + 1, j] * (1 - b) + net[i + 1, j + 1] * b) * a

    # Where a feather is wide, and where its edge is torn: once on either side.
    t = np.array([0, 0.10, 0.25, 0.42, 0.58, 0.62, 0.74, 0.82, 0.86, 0.94, 1.0])
    left = np.array([0.55, 0.78, 0.94, 1.0, 0.94, 0.80, 0.68, 0.50, 0.40, 0.17, 0.0])
    right = np.array([0.55, 0.78, 0.94, 1.0, 0.95, 0.92, 0.72, 0.55, 0.42, 0.18, 0.0])
    across = np.array([-1, -0.5, 0, 0.5, 1.0])
    rng = np.random.default_rng(len(rows) * 7 + c_)
    for k, (v0, length, half, count, off, lift, looks) in enumerate(rows):
        for i, u0 in enumerate(np.linspace(0.02, 0.98, count) if k % 2 == 0 else np.linspace(0.055, 0.945, count)):
            size = rng.uniform(0.90, 1.10)
            # Beside the opening they sweep back from it, none quite like its neighbour.
            back = 0.105 * (math.exp(-((u0 / 0.10) ** 2)) - math.exp(-(((1 - u0) / 0.10) ** 2)))
            lean = (rng.uniform(-0.016, 0.016) + back) * length / 0.3
            u, v = u0 + lean * t**1.4, v0 + rng.uniform(-0.012, 0.012) + length * size * t / long
            mid = look(soft, u, v)
            over = np.maximum(v - 1, 0)[:, None] * long
            end = look(soft, u, v * 0 + 1) - look(soft, u, v * 0 + 0.86)
            mid = mid + unit(end) * over
            out = unit(look(n, u, v))
            down = unit(np.gradient(mid, axis=0))
            side = unit(np.cross(down, out))
            out = np.cross(side, down)
            flip = rng.random() < 0.5
            a, b = (right, left) if flip else (left, right)
            w = np.where(across[None] < 0, a[:, None], b[:, None]) * across[None] * half * size
            rise = off + 0.010 * (1 - np.abs(across))[None] * smooth(1.02, 0.7, t)[:, None] + (lift * rng.uniform(0.7, 1.3) * t**2)[:, None] + 0.004 * (i % 2)
            g = mid[:, None] + side[:, None] * w[..., None] + out[:, None] * rise[..., None]
            first = len(s.part.chunks)
            s.part.sheet(g, 0.004, looks[int(rng.integers(len(looks)))], weights, away=mid - out * 0.2, lining_patch=dark)
            ease(s, first, 0.5)
            for chunk in s.part.chunks[first:]:
                chunk[5] = 0.7


# --- clothes ------------------------------------------------------------------------------------------------


def robe(s):
    p = s.patch(760, 560, ROBE)
    weave(p, 3, 0.012)
    # Crossed over the chest, left over right; night blue under it.
    p.poly([(0.445, 0), (0.555, 0), (0.505, 0.20)], NIGHT)
    tone(p, [[(0.57, 0), (0.60, 0), (0.52, 0.35), (0.40, 0.86), (0.375, 0.86), (0.47, 0.38)]], COOL)
    pen(p, [[(0.56, 0.0), (0.50, 0.24), (0.42, 0.62), (0.385, 0.88)], [(0.44, 0), (0.475, 0.12), (0.503, 0.22)]], 8, INK)
    p.line([(0.572, 0.0), (0.514, 0.24), (0.436, 0.62), (0.400, 0.88)], 0.007, SILVER)
    tone(p, [wedge(0.60, 0.95, 0.63, 0.45, 0.03), wedge(0.33, 0.95, 0.31, 0.5, 0.03), wedge(0.54, 0.98, 0.55, 0.62, 0.02), wedge(0.68, 0.9, 0.72, 0.4, 0.04)], COOL)
    pen(p, [[(0.62, 0.95), (0.625, 0.7), (0.64, 0.5)], [(0.34, 0.95), (0.335, 0.75), (0.31, 0.55)], [(0.555, 0.98), (0.555, 0.8), (0.56, 0.66)]], 6, INK)
    s.wrap(1.0, 1.412, lambda a, t: 0.014 + 0.012 * np.exp(-(((t - 0.80) / 0.10) ** 2)), p, rows=16, cols=49)
    # The skirt, wide at the hem.
    q = unbuild(closed(hung("corvin-skirt", (24, 97))))
    # Two deep folds run from the sash to the hem, over his left thigh and beside the crossing.
    middle = middle_of(q)[:, None] if np.ndim(middle_of(q)) == 2 else np.stack([q[..., 0] * 0, q[..., 1], q[..., 2] * 0], -1)
    out = unit((q - middle) * [1, 0, 1])
    u_, v_ = np.meshgrid(np.linspace(0, 1, q.shape[1]), np.linspace(0, 1, len(q)))
    for u0, u1, deep in DEEP:
        d = (u_ - (u0 + (u1 - u0) * v_)) / 0.020
        q = q - out * (deep * np.exp(-d * d) * smooth(0.0, 0.35, v_))[..., None]
    p = s.patch(1500, 760, ROBE)
    weave(p, 5, 0.012)
    folds(p, q, COOL, INK, wide=6, depth=0.006, ink_at=0.010, pen_width=8, least=8, top=0.12)
    for u0, u1, _ in DEEP:
        tone(p, [[(u0, 0.03), (u0 + (u1 - u0) * 0.5 + 0.012, 0.5), (u1 + 0.030, 1), (u1 - 0.006, 1), (u0 + (u1 - u0) * 0.5 - 0.002, 0.5)]], (0.62, 0.62, 0.72))
        pen(p, [[(u0, 0.03), (u0 + (u1 - u0) * 0.5, 0.5), (u1 - 0.004, 1)]], 10, INK)
    tone(p, [under(0.07, 0.01, 4)], COOL)
    # Where it is crossed: one long edge down his right side.
    tone(p, [[(0.405, 0), (0.425, 0), (0.415, 1), (0.38, 1)]], COOL)
    pen(p, [[(0.425, 0.0), (0.42, 0.5), (0.415, 1.0)]], 9, INK)
    lightning(p, q)
    p.rect(0, 0.975, 1, 1, ROBE_DARK)

    def low(p_):
        k = smooth(0.94, 0.52, p_[:, 1]) * (0.80 + 0.10 * smooth(-0.08, 0.10, p_[:, 2]))
        side = smooth(-0.17, 0.17, p_[:, 0])
        # Behind, the hem goes with the shin, or the foot that is lifted would come through.
        shin = 0.94 * smooth(0.56, 0.36, p_[:, 1]) * smooth(0.06, -0.08, p_[:, 2])
        k = k * (1 - shin)
        shin = shin * 0.96
        return {"hips": np.maximum(1 - k - shin, 0), "leftUpperLeg": k * side, "rightUpperLeg": k * (1 - side), "leftLowerLeg": shin * side, "rightLowerLeg": shin * (1 - side)}

    first = len(s.part.chunks)
    s.part.sheet(q, 0.007, p, low, away=middle_of(q), lining_patch=s.plain(LINING), closed=True)
    ease(s, first, 0.4)


DEEP = ((0.565, 0.595, 0.026), (0.455, 0.462, 0.022), (0.80, 0.815, 0.020), (0.17, 0.16, 0.020))  # where a fold starts and ends round him, and how deep


def lightning(p, q, v=0.905):
    """A row of chevrons round the hem, all alike, all pointing one way: lightning, as a tailor would sew it."""
    row = q[int(v * (len(q) - 1))]
    round_ = np.linalg.norm(np.diff(row, axis=0), axis=1).sum()
    drop = np.linalg.norm(q[-1] - q[0], axis=-1).mean()
    n = round(round_ / 0.070)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(row, axis=0), axis=1))]) / round_
    for k in range(n):
        at = lambda x: float(np.interp((k + 0.5) / n + x / round_, along, np.linspace(0, 1, len(row))))
        h = 0.030 / drop
        p.poly([(at(0.013), v - h), (at(-0.013), v), (at(0.013), v + h), (at(0.019), v + h), (at(0.0), v), (at(0.019), v - h)], SILVER)


def sleeves(s):
    """Close to the arm, ending in a long point over the back of the hand."""
    m = s.part.mark()
    skin = s.patch(120, 120, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    p = s.patch(420, 640, ROBE)
    weave(p, 24, 0.012)
    tone(p, [wedge(0.32, 0.30, 0.25, 0.60, 0.10), [(0.15, 0.44), (0.5, 0.50), (0.85, 0.43), (0.5, 0.56)], wedge(0.70, 0.60, 0.74, 0.95, 0.10)], COOL)
    pen(p, [[(0.22, 0.45), (0.45, 0.50), (0.70, 0.46)], [(0.30, 0.39), (0.42, 0.44), (0.56, 0.44)], [(0.28, 0.56), (0.42, 0.59), (0.55, 0.57)], [(0.70, 0.6), (0.73, 0.75), (0.75, 0.92)]], 7, INK)
    a = np.linspace(-math.pi, math.pi, 25)
    over = np.clip(np.cos(a), 0, 1) ** 2.5  # over the back of the hand
    rows = []
    for t in np.linspace(0, 1, 22):
        end = WRIST[0] - 0.004 + 0.092 * over
        x = 0.153 + (end - 0.153) * t
        r = arm_radius(np.minimum(x, 0.62)) + 0.011 + 0.006 * smooth(0.25, 0.16, x) + 0.0035 * np.sin(x * 75 + np.cos(a) * 2) * smooth(0.19, 0.30, x) * smooth(0.60, 0.52, x) + 0.004 * smooth(0.52, 0.62, x)
        r = r - 0.010 * smooth(0.64, 0.71, x)
        rows.append(np.stack([x, SHOULDER[1] + r * np.cos(a), arm_z(x) + r * np.sin(a) * (1 - 0.35 * smooth(0.62, 0.71, x))], -1))
    q = np.stack(rows)
    xs = q[..., 0].mean(1)
    s.part.sheet(q, 0.005, p, arm, away=np.stack([xs, xs * 0 + SHOULDER[1], arm_z(xs)], 1), lining_patch=s.plain(NIGHT), closed=True)
    s.part.tube(q[-1][:-1] + [0, 0.001, 0], 0.0042, s.plain(SILVER), arm, sides=5, up=(1, 0, 0), loop=True)
    sleeve(s.part, np.array([0.150, 0.156]), 0.013, p, (0.3, 0.06, 0.34, 0.1))
    # Copper rings on both hands.
    for name, u in (("Index", 0.22), ("Middle", 0.24), ("Ring", 0.20)):
        z, long, y = FINGERS[name]
        c = np.array([WRIST[0] + PALM + long * u, WRIST[1] + y, WRIST[2] + z * 1.02])
        b = np.linspace(0, math.tau, 11)[:-1]
        s.part.tube(np.stack([c[0] + 0 * b, c[1] + 0.0104 * np.cos(b), c[2] + 0.0104 * np.sin(b)], 1), 0.0044, s.plain(COPPER), f"left{name}Proximal", sides=5, up=(1, 0, 0), loop=True)
    s.part.mirror(m)


def sash(s):
    p = s.patch(800, 180, SASH)
    weave(p, 5, 0.015)
    tone(p, [[(0, 0.36), (0.3, 0.46), (0.6, 0.34), (1, 0.42), (1, 0.56), (0.6, 0.46), (0.3, 0.60), (0, 0.48)], [(0, 0.80), (0.5, 0.74), (1, 0.82), (1, 1), (0, 1)]], COOL)
    pen(p, [[(0, 0.34), (0.3, 0.44), (0.6, 0.32), (1, 0.40)], [(0.05, 0.66), (0.4, 0.74), (0.75, 0.64)], [(0.3, 0.16), (0.55, 0.22), (0.8, 0.15)]], 7, (0.45, 0.52, 0.60))
    s.belt(1.060, 0.100, 0.011, 0.024, p, tilt=0.005)
    at, f = on_torso(-24 * D, 1.050, 0.040)
    s.part.blob(at, (0.024, 0.028, 0.017), s.plain(SASH), "hips", axes=f, square=(0.8, 0.8), n=7)
    for a, long, half, seed in ((-25, 0.52, 0.030, 1), (-33, 0.24, 0.022, 2)):
        e = s.patch(140, 620, SASH)
        weave(e, seed, 0.015)
        tone(e, [wedge(0.30, 0.0, 0.22, 0.95, 0.40), under(0.05)], COOL)
        pen(e, [[(0.36, 0.02), (0.45, 0.4), (0.36, 0.9)]], 7, (0.45, 0.52, 0.60))
        t = np.linspace(0, 1, 14)
        line = []
        for ti in t:
            c, g = on_torso(a * D, 1.040, 0.040)
            line.append(c + np.array([-0.05 * ti + 0.008 * math.sin(ti * 5 + seed), -long * ti, 0.02 * ti]) + g[2] * (0.012 + 0.120 * ti * long / 0.52))
        line = np.array(line)
        w = half * np.interp(t, [0, 0.1, 0.80, 1], [0.55, 0.8, 1.15, 0.03])
        g = on_torso(a * D, 1.040, 0.040)[1]
        q = np.stack([line + g[0] * (w * u)[:, None] + g[2] * (0.007 * np.sin(u * 2 + t * 5 + seed))[:, None] for u in np.linspace(-1, 1, 7)], 1)
        near = s.chains(f"sash{seed}", [[line[k] for k in (0, 4, 8, 13)]], lambda q_, line=line: (q_[:, 0] * 0, np.clip((line[0, 1] - q_[:, 1]) / np.ptp(line[:, 1]), 0, 1) * 3), ["rightUpperLeg"], stiff=2.2, gravity=0.5, drag=0.4, radius=0.02)
        s.part.sheet(q, 0.005, e, near, away=(0, 0.9, 0))


def collar(s):
    """Stiff, open in front, standing behind his head like a fan, with two points forward."""
    s.collar(s.plain(NIGHT), 1.375, 1.442, 0.070, 0.050, gap=-1, thick=0.006)
    b, k = np.meshgrid(np.linspace(33, 327, 53), np.linspace(0, 1, 9))
    near = np.minimum(b, 360 - b)
    tip = np.exp(-(((near - 48) / 20) ** 2))
    behind = smooth(110, 180, near)
    r = 0.064 + (0.082 + 0.030 * tip + 0.004 * behind) * k**0.85
    y = 1.385 + 0.020 * behind + (0.125 + 0.035 * tip + 0.045 * behind) * k - 0.010 * smooth(48, 33, near) * k
    x, z = ring(b * D, r * 1.08, r * 0.96, r * 1.02, 2.0)
    q = np.stack([x, y, z - 0.018 - 0.022 * k * behind], -1)
    p = s.patch(700, 260, ROBE)
    weave(p, 9, 0.012)
    pen(p, [[(u, 0.1), (u + (u - 0.5) * 0.03, 0.9)] for u in (0.14, 0.27, 0.40, 0.60, 0.73, 0.86)], 6, INK)
    lin = s.patch(700, 260, NIGHT)
    tone(lin, [[(0, 0), (1, 0), (1, 0.42), (0.5, 0.50), (0, 0.42)]], (0.72, 0.72, 0.78))
    for c in (p, lin):
        c.rect(0, 0.93, 1, 1, SILVER)
    hold = lambda q_: {"chest": 0 * q_[:, 0] + 0.85, "neck": 0 * q_[:, 0] + 0.15}
    s.part.sheet(q, 0.006, p, hold, away=np.stack([k[:, 0] * 0, y.mean(1), k[:, 0] * 0 - 0.018], 1), lining_patch=lin)


def mantle(s):
    grey = [[plume(s, c, 10 * i + j) for j in range(3)] for i, c in enumerate(FEATHER)]
    dark = s.patch(60, 60, UNDER)
    q = blur(unbuild(hung("corvin-cape", (22, 65))), 2.5, 1)
    p = s.patch(700, 560, UNDER)
    lin = s.patch(900, 700, NIGHT)
    folds(lin, q, COOL, INK, wide=6, depth=0.005, ink_at=0.009, pen_width=7, least=7)
    near = swinging(Swing(s), "cape", q, "chest", (4, 9, 15, 21), 5, stiff=2.0, gravity=0.7, drag=0.5, radius=0.05)
    s.part.sheet(narrowed(q, 0.80, 0.045), 0.007, p, near, away=middle_of(q, 0.05), lining_patch=lin)
    feathers(s, q, near, [
        (0.50, 0.56, 0.078, 14, 0.004, 0.050, grey[3]),
        (0.16, 0.52, 0.074, 15, 0.016, 0.075, grey[2]),
    ], dark)
    q = blur(unbuild(hung("corvin-shoulders", (14, 61))), 1.2, 1)

    def hold(p_):
        # It fell over arms that hang: it is already where they are.
        k = 0.24 * smooth(0.15, 0.25, np.abs(p_[:, 0])) * smooth(1.39, 1.26, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": 1 - k, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    s.part.sheet(narrowed(q, 0.62, 0.055), 0.007, p, hold, away=middle_of(q), lining_patch=s.plain(NIGHT))
    feathers(s, q, hold, [
        (0.40, 0.32, 0.056, 19, 0.008, 0.085, grey[1]),
        (0.00, 0.27, 0.050, 20, 0.020, 0.080, grey[0]),
    ], dark)
    # Two silver lozenges hold it to the robe, a chain between them.
    ends = []
    for m in (-1, 1):
        at, f = on_torso(m * 27 * D, 1.345, 0.052)
        half = math.sqrt(0.5)
        turned = np.stack([(f[0] + f[1]) * half, (f[1] - f[0]) * half, f[2]])
        s.part.blob(at, (0.019, 0.019, 0.007), s.plain(SILVER), "chest", axes=turned, square=(0.25, 0.25), n=6)
        ends.append(at + f[2] * 0.004)
    a = np.linspace(-1, 1, 15)
    line = np.array([on_torso(27 * x * D, 1.345 - 0.045 * (1 - x * x), 0.034 + 0.016 * abs(x) ** 3)[0] for x in a])
    line[0], line[-1] = ends
    s.part.tube(line, 0.0042, s.plain(SILVER), "chest", sides=5)


class Swing:
    """`swinging` hangs its bones on something with `swing`, as the monsters' clothes have it."""

    def __init__(self, s):
        self.s = s

    def swing(self, name, parent, points, **how):
        h = Hair.__new__(Hair)
        h.name, h.bones, h.springs = self.s.name, self.s.bones, self.s.springs
        w = h.chain(name, points, **how)
        first = f"{self.s.name}:{name}0"
        self.s.bones[first] = (parent, self.s.bones[first][1])

        def near(p):
            out = w(p)
            out[parent] = out.get(parent, 0) + out.pop("head")
            return out

        return near


def outfit():
    from pack import Entry

    s = Suit("outfit:corvin")
    # Nothing of his legs above the knee: nobody sees it under the robe, and a stride would push it through.
    m = s.part.mark()
    y = np.linspace(0.46, 0.15, 7)
    trouser(s.part, y, 0.004, s.plain(BOOT), cols=13)
    s.part.mirror(m)
    p = boots(s, BOOT, top=0.30, cols=21, rows=16)
    pen(p, [[(0.25, 0.54), (0.5, 0.60), (0.75, 0.53)], [(0.28, 0.63), (0.5, 0.68), (0.72, 0.62)]], 6, INK)
    robe(s)
    sleeves(s)
    sash(s)
    mantle(s)
    collar(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------


def hair():
    """Swept back from a high forehead over the crown, then streaming behind him to one side in a few large points."""
    h = Hair("hair:corvin", 5, round=0.62, ring=0.196).cap(0.005, line=hairline)
    h.skins = []
    GREY, PALE, WHITE = 222, 230, 255
    for k, base in enumerate((GREY, GREY, PALE, WHITE, GREY)):  # 3 is the white streak, 4 what lies deepest
        p = h.part.atlas.patch(200, 520).fill((0, base))
        p.shade(lambda u, v, k=k: (0.86 if k == 4 else 0.93) + 0.07 * smooth(0.0, 0.3, v))
        side = 0.15 + 0.03 * (k % 3)
        tone(p, [[(0, 0), (side, 0), (side * 0.7, 0.35), (side * 1.3, 0.7), (side * 1.8, 1), (0, 1)]], (0.80, 0.80, 0.86) if k == 3 else (0.78,) * 3)
        a = 0.34 + 0.05 * (k % 3)
        pen(p, [[(a, 0.08), (a + 0.04, 0.45), (a - 0.01, 0.95)], [(a + 0.22, 0.30), (a + 0.18, 0.65), (a + 0.06, 0.98)]], 5, (0.62,) * 3)

        def shine(u, v, k=k):
            out = u * 0
            for at, half, long in {0: ((0.30, 0.035, 0.12), (0.62, 0.03, 0.07)), 1: ((0.45, 0.04, 0.10),), 2: ((0.34, 0.03, 0.09), (0.70, 0.035, 0.13)), 3: (), 4: ()}[k]:
                d = (v - 0.36) / long
                out = np.maximum(out, smooth(0.004, -0.004, np.abs(u - at) - half * np.clip(1 - np.abs(d), 0, 1) ** 0.8) * (np.abs(d) < 1))
            return out

        h.skins.append(p.shine(shine))
    # Three chains stream from the back of the head: up and left, straight back, low.
    nape = np.array([0.0, CHIN + 0.10, -0.118])
    ends = {
        "high": [[0.012, 0.050, 0.0], [0.070, 0.046, -0.060], [0.150, 0.018, -0.115], [0.240, -0.002, -0.160], [0.350, 0.022, -0.200]],
        "mid": [[0.0, 0.015, -0.004], [0.055, -0.006, -0.080], [0.125, -0.040, -0.145], [0.215, -0.072, -0.195], [0.330, -0.070, -0.240]],
        "low": [[-0.008, -0.020, 0.006], [0.042, -0.042, -0.080], [0.105, -0.095, -0.150], [0.180, -0.145, -0.195], [0.270, -0.180, -0.230]],
    }
    spine = {n: nape + np.array(e) for n, e in ends.items()}
    w = {n: h.chain(n, spine[n], stiff=4.4, gravity=0.06, drag=0.45, radius=0.02) for n in spine}

    def back(a, half, chain, at, long, skin, out=0.014, tip=(0, 0, 0), **how):
        """A lock from the hairline at angle `a` over the head, then along `chain`, `at` beside it, to `long` of its way."""
        m = 1 if a >= 0 else -1
        low = float(hairline(abs(a)))
        start = scalp(a, low + 0.001, 0.003)
        peak = 0.2365 - 0.060 * (abs(a) / 76) ** 1.6  # the sides are drawn back, not up
        over = [scalp(a + (180 * m - a) * f, low + (peak - low) * k_, out * r_) for f, k_, r_ in ((0.07 + 0.09 * abs(a) / 76, 0.55, 0.85), (0.36, 1.0, 1.2))]
        line = spine[chain]
        fine = spline(line, 40)
        fan = np.linspace(0.25, long, 5)
        at = np.array(at, float)
        free = [np.array([np.interp(f * 39, np.arange(40), fine[:, k_]) for k_ in range(3)]) + at * (0.45 + 0.9 * f) + np.array(tip) * f**2 for f in fan]
        top = scalp(a * 0.22 + 180 * m * 0.78, {"high": 0.196, "mid": 0.166, "low": 0.130}[chain], out + 0.006)
        h.blade([start, *over, top, *free], half, raw=True, weights=w[chain], skin=skin, **{"root": 0.55, "belly": 0.50, "tip": 0.0, "thick": 0.26, "cup": 0.26, "n": 34, "fine": 1.7, "sides": 8, **how})

    # What lies deepest, at the sides and the nape.
    for a, chain, at, long in ((100, "low", (0.034, 0.0, 0.01), 0.80), (-100, "low", (-0.034, 0.0, 0.01), 0.72), (128, "low", (0.018, -0.02, 0.01), 0.62), (-128, "low", (-0.020, -0.02, 0.01), 0.90), (180, "low", (0, -0.012, 0.012), 0.70)):
        low = float(hairline(abs(a)))
        m = 1 if a >= 0 else -1
        fine = spline(spine[chain], 40)
        free = [np.array([np.interp(f * 39, np.arange(40), fine[:, k]) for k in range(3)]) + np.array(at) * (0.6 + 0.8 * f) for f in np.linspace(0.12, long, 4)]
        h.blade([scalp(a, low + 0.05, 0.006), scalp(a + (180 * m - a) * 0.35, low + 0.045, 0.016), *free], 0.036, raw=True, weights=w[chain], skin=4, root=0.4, belly=0.5, thick=0.3, cup=0.25, n=26, sides=8)
    # The mass of it: four broad ones that lie edge over edge as far as the points.
    for a, chain, at, long, half, skin in ((168, "low", (0.000, 0.020, 0.0), 1.0, 0.072, 0), (176, "mid", (0.004, -0.030, 0.006), 0.94, 0.074, 1), (184, "mid", (0.0, 0.030, 0.002), 0.97, 0.072, 0), (192, "high", (0.004, -0.004, 0.004), 1.0, 0.060, 2)):
        fine = spline(spine[chain], 40)
        free = [np.array([np.interp(f * 39, np.arange(40), fine[:, k]) for k in range(3)]) + np.array(at) * f for f in np.linspace(0.12, long, 5)]
        h.blade([scalp(a, 0.215, 0.004), scalp(a, 0.170, 0.014), *free], half, raw=True, weights=w[chain], up=(-0.45, 0.35, -1.0), skin=skin, root=0.45, belly=0.58, thick=0.26, cup=0.18, n=34, sides=10, fine=2.2)
    # The sides, drawn back over the ears.
    for m in (-1, 1):
        back(m * 80, 0.040, "low", (m * 0.045, 0.030, 0.0), 0.86 + 0.1 * m, 1, out=0.012)
        back(m * 66, 0.042, "mid", (m * 0.044, 0.012, 0.0), 0.80 + 0.12 * m, 0, out=0.013)
        back(m * 50, 0.041, "mid", (m * 0.030, 0.030, 0.0), 0.95 - 0.1 * m, 2, out=0.012)
        back(m * 35, 0.038, "high", (m * 0.036, 0.0, 0.0), 0.86 + 0.1 * m, 1, out=0.0125)
        back(m * 20, 0.036, "high", (m * 0.020, 0.020, 0.0), 0.92 - 0.08 * m, 0, out=0.013)
    # The white streak, over his left brow, the longest of all.
    back(8, 0.042, "high", (0.006, 0.026, -0.012), 1.0, 3, out=0.0165, tip=(0.02, 0.03, 0))
    back(16, 0.030, "mid", (0.004, 0.034, -0.030), 0.92, 3, out=0.0150)
    back(-6, 0.034, "high", (-0.010, 0.028, 0.0), 0.86, 2, out=0.014)
    back(1, 0.030, "high", (0.0, 0.010, 0.0), 0.7, 0, out=0.010)
    # Thin ones that the wind has got hold of.
    for a, chain, at, tip, long, skin in ((44, "high", (0.020, 0.040, 0), (0.04, 0.05, 0.02), 0.9, 2), (-70, "low", (0.0, -0.030, 0), (0.0, -0.05, 0.0), 0.8, 0)):
        back(a, 0.0105, chain, at, long, skin, out=0.022, tip=tip, thick=0.45, sides=6, n=26)
    # One strand has come loose before each ear.
    for m, end in ((-1, 0.020), (1, -0.010)):
        h.blade([(m * 58, 0.190, 0.006), (m * 72, 0.150, 0.020), (m * 78, 0.090, 0.020), (m * 72, end, 0.026)], 0.0075, n=20, root=0.3, belly=0.4, thick=0.4, skin=2, fine=1.4, sides=6)
    beard(h)
    return h


def beard(h):
    """Cropped close along the jaw, longer on the chin, where it comes to a point."""
    at = lambda a, y, out: head_point(a * D, y, out)
    a = np.linspace(-88, 88, 45)
    far = np.abs(a)
    top = np.interp(far, [0, 12, 26, 44, 62, 76, 88], [0.024, 0.027, 0.0255, 0.029, 0.041, 0.060, 0.092]) + 0.0012 * np.sin(a * 0.9)
    low = np.interp(far, [0, 40, 66, 78, 88], [0.0, 0.002, 0.014, 0.040, 0.086])
    aa, t = np.meshgrid(a, np.linspace(0, 1, 7))
    edge = np.minimum(t, 1 - t) * 2
    cropped = h.part.atlas.patch(260, 80).fill((0, 206))
    pen(cropped, [[(u, 0.15), (u + 0.012, 0.5), (u + 0.01, 0.9)] for u in np.linspace(0.05, 0.93, 13)], 4, (0.78,) * 3)
    h.part.grid(at(aa, top[None] * (1 - t) + low[None] * t, 0.0009 + 0.0022 * np.minimum(edge * 2, 1)), cropped, "head", away=(0, CHIN + 0.05, 0))
    h.part.chunks[-1][5] = 0.3
    whole, h.round = h.round, 0.0
    for m in (-1, 1):
        h.blade([at(m * 40, 0.022, 0.000), at(m * 32, 0.010, 0.005), [m * 0.016, CHIN - 0.010, 0.082], [m * 0.007, CHIN - 0.020, 0.079]], 0.0130, raw=True, n=14, root=0.3, belly=0.4, thick=0.4, cup=0.05, skin=2, sides=6, straight=(0.05, 0.3))
        h.blade([at(m * 17, 0.022, 0.001), at(m * 14, 0.010, 0.008), [m * 0.009, CHIN - 0.010, 0.090], [m * 0.003, CHIN - 0.027, 0.084]], 0.0140, raw=True, n=14, root=0.4, belly=0.4, thick=0.45, cup=0.05, skin=2, sides=6, straight=(0.05, 0.3))
    h.blade([at(0, 0.024, 0.001), at(0, 0.011, 0.009), [0.001, CHIN - 0.012, 0.093], [0.002, CHIN - 0.034, 0.085]], 0.0125, raw=True, n=16, root=0.35, belly=0.35, thick=0.5, cup=0.15, skin=3, sides=8, straight=(0.05, 0.3))
    h.round = whole
