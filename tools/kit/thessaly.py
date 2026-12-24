"""Thessaly, evoker: a scholar who enjoys dangerous spells. The first character drawn on their own.

Split travelling coat, long on her left and short on her right, ochre inside; a teal mantle on the
left shoulder only; a hood let down; one long glove, one wrapped forearm. `body` is what her clothes
fall on in Blender (drape.py), `GARMENTS` what falls, `outfit` and `hair` the finished parts.
"""

import math

import numpy as np

from body import CHIN, HEAD_Z, SHOULDER, WRIST, angles, arm, arm_radius, arm_z, boot_point, hand, leg, leg_x, on_leg, on_torso, ring, shell, sleeve, trunk
from drawn import COOL, WARM, blur, folds, hung, pen, taper, tone, under, wedge
from hair import Hair, hairline, scalp
from mesh import curve, smooth, spline, unit
from outfits import D, DARK, GOLD, LEATHER_DARK, Suit, boots, ease, hip_weights, legs, weave

HAIR = (0, 200)
PLUM, PLUM_DARK, TEAL, SASH, OCHRE = "#4a3b3f", "#2c2329", "#5a6264", "#74303a", "#a37e3c"
BONE, CHARCOAL, BOOT, BELT, GLOVE = "#efe7da", "#47433f", "#4d392d", "#6d4c38", "#332f36"
INK = (0.5, 0.42, 0.46)  # pen lines on dark cloth: this much of its colour
WAIST = 1.055


# --- her build: narrower than the shared body, longer in the leg --------------------------------


def _narrow(y):
    k = np.clip((y - 1.40) / 0.06, 0, 1)[..., None]
    return np.array([0.90, 1, 0.94]) * (1 - k) + k


def build(p, worn=False):
    """`worn`: clothes; they keep clear of what is done to the face."""
    p = np.asarray(p, float) * 1.0
    y = p[..., 1].copy()
    p *= _narrow(y)
    # From below the cheeks the face runs down to a small soft chin; ears and neck stay.
    low = np.clip(1 - (y - 1.452) / 0.074, 0, 1)
    jaw = 0.56 * low**1.3 * smooth(-0.035, 0.045, p[..., 2]) * (y > 1.4465) * (np.abs(p[..., 0]) < 0.088) * (not worn)
    p[..., 0] *= 1 - jaw
    # A softer profile: less of a point to the nose, the mouth further back, a round chin.
    g = lambda h0, sx, sh: np.exp(-((p[..., 0] / sx) ** 2) - ((y - 1.452 - h0) / sh) ** 2)
    ahead = smooth(0.05, 0.075, p[..., 2]) * (y > 1.447)
    p[..., 2] -= ahead * (0.0048 * g(0.0655, 0.007, 0.008) + 0.0034 * g(0.038, 0.020, 0.010) + 0.0022 * g(0.012, 0.016, 0.012))
    # The chin sits a little further back than the lips.
    p[..., 2] -= 0.007 * np.clip(1 - (y - 1.452) / 0.034, 0, 1) * smooth(0.02, 0.07, p[..., 2]) * (y > 1.4465) * (not worn)
    p[..., 1] = np.where(y < 0.95, y * 1.08, y + 0.076)
    return p


def unbuild(p):
    """Back to the shared body (cloth is draped on her own)."""
    p = np.asarray(p, float) * 1.0
    p[..., 1] = np.where(p[..., 1] < 1.026, p[..., 1] / 1.08, p[..., 1] - 0.076)
    return p / _narrow(p[..., 1])


# --- what falls -------------------------------------------------------------------------------------


def panel(a0, a1, long, off, flare, rows=13, cols=45, top=WAIST):
    """Cloth from the waist down between two angles; `long(a)` in metres."""
    a, t = np.meshgrid(np.linspace(a0, a1, cols), np.linspace(0, 1, rows))
    d = long(a) * (1 + 0.035 * np.sin(a * 0.083 + 1) + 0.02 * np.sin(a * 0.21)) * t
    half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.162, 0.170, 0.170])(d) + off + flare * d
    front = curve([0, 0.08, 0.16, 0.6], [0.090, 0.100, 0.104, 0.104])(d) + off + flare * d * 0.8
    rear = curve([0, 0.08, 0.16, 0.6], [0.092, 0.112, 0.120, 0.120])(d) + off + flare * d
    x, z = ring(a * D, half, front, rear, 2.15)
    return np.stack([x, top - d, z], -1)


def coat_right():
    return panel(-183, -17, lambda a: 0.50 + 0.10 * smooth(-60, -180, a), 0.020, 0.10)


def coat_left():
    return panel(20, 184, lambda a: 0.80 + 0.03 * np.sin(a * D) - 0.05 * smooth(90, 190, a), 0.026, 0.10)


def mantle():
    """Over the left shoulder only, from the clasp in front to past the spine; longest over the arm, pointed behind."""
    a, t = np.meshgrid(np.linspace(-14, 206, 45), np.linspace(0, 1, 15))
    point = lambda m, w: np.exp(-(((a - m) / w) ** 2))
    d = t * (0.20 + 0.13 * point(78, 45) + 0.13 * point(158, 26) - 0.05 * point(-8, 16) + 0.014 * np.sin(a * 0.14))
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.36],
        [[0.082, 0.07, 0.084], [0.112, 0.084, 0.1], [0.172, 0.106, 0.122], [0.226, 0.128, 0.142], [0.262, 0.146, 0.158], [0.283, 0.158, 0.172], [0.318, 0.182, 0.196], [0.35, 0.2, 0.216]],
    )(d)
    x, z = ring(a * D, shape[..., 0], shape[..., 1], shape[..., 2], 2.2)
    return np.stack([x, 1.418 - d, z - 0.012], -1)


GARMENTS = {
    "coat-right": dict(start=coat_right, net=(12, 33), low=0.30, top=1.15, full=1.8, gather=[4, 0.035], bend=2.5, waves=3, mass=0.35, frames=70, pins=[1, 0.4], wind=[1, 0.05, -0.35, 700], lean=0.13, seed=3),
    "coat-left": dict(start=coat_left, net=(17, 41), low=0.10, top=1.15, full=2.1, gather=[5, 0.045], bend=2.5, waves=3, mass=0.35, frames=70, pins=[1, 0.4], wind=[1, 0.15, -0.45, 2400], lean=0.13, seed=8),
    "mantle": dict(start=mantle, net=(12, 37), low=1.05, top=1.52, full=1.35, gather=[4, 0.02], bend=4, waves=3, mass=0.35, frames=80, pins=[1, 0.7], sides={"first": 5, "last": 4}, arms=True, gap=0.012, seed=4),
}


def body(s):
    shell(s.part, np.linspace(0.842, 1.41, 24), 0.016, s.plain(PLUM), weights=trunk)
    legs(s, CHARCOAL, puff=0.012, low=0.36)
    boots(s, BOOT, top=0.42, wide=0.014)
    x = np.linspace(0.153, 0.606, 24)
    m = s.part.mark()
    sleeve(s.part, x, 0.016 + 0.03 * smooth(0.36, 0.56, x), s.plain(PLUM))
    s.part.mirror(m)


# --- paint ---------------------------------------------------------------------------------------------


def ring_at(p, u, v, r, tall, gap, colour=OCHRE, width=0.0075):
    """Her motif: a broken circle with a dot in its gap. `tall`: how much higher than wide it is painted, to hang round."""
    b = np.linspace(gap + 0.5, gap + math.tau - 0.5, 30)
    p.line([(u + r * math.cos(x), v + r * tall * math.sin(x)) for x in b], width, colour)
    x, y = u + r * math.cos(gap), v + r * tall * math.sin(gap)
    p.line([(x - width * 0.2, y), (x + width * 0.2, y)], width * 1.7, colour)


def hem_rings(p, q, v, size, n, edge, seed):
    """Whole rings of `size` metres along a hem, only where the cloth hangs flat. `edge`: (first, last) share that is free."""
    row = q[int(round(v * (len(q) - 1)))]
    step = np.linalg.norm(np.diff(row, axis=0), axis=1)
    along = np.concatenate([[0], np.cumsum(step)])
    drop = np.linalg.norm(q[-1] - q[0], axis=-1).mean()
    u = np.linspace(0, 1, len(row))
    at = lambda s: np.stack([np.interp(s, along, row[:, k]) for k in range(3)], -1)
    spots = np.linspace(along[-1] * edge[0] + size, along[-1] * edge[1] - size, 90)
    # How far the cloth bows away from straight across one ring.
    bow = [np.linalg.norm(at(c) - (at(c - size) + at(c + size)) / 2) for c in spots]
    rng, kept = np.random.default_rng(seed), []
    for k in np.argsort(bow):
        if len(kept) < n and all(abs(spots[k] - c) > size * 3.4 for c in kept):
            kept.append(spots[k])
    # One thread runs along the hem; the rings sit on it.
    r = size / along[-1]
    mid = sorted(float(np.interp(c, along, u)) for c in kept)
    ends = [edge[0], *mid, edge[1]]
    for a, b in zip(ends[:-1], ends[1:]):
        a, b = a + (r if a in mid else 0), b - (r if b in mid else 0)
        if b > a:
            p.line([(a, v), (b, v)], 0.0055 / along[-1], OCHRE)
    for c in kept:
        ring_at(p, float(np.interp(c, along, u)), v, r, 0.8 * along[-1] / drop, rng.uniform(0, math.tau), width=0.0085 / along[-1])


def sign(p, u, v, r, tall):
    """Her sign: a broken ring in a broken ring, with short rays round it."""
    ring_at(p, u, v, r, tall, -0.9, width=r * 0.15)
    ring_at(p, u, v, r * 0.6, tall, 2.2, width=r * 0.11)
    for b in np.linspace(0, math.tau, 13)[:-1]:
        if abs(math.remainder(b + 0.9, math.tau)) > 0.6:
            near, far = r * 1.18, r * (1.46 if round(b / 0.5236) % 2 else 1.30)
            p.line([(u + k * math.cos(b), v + k * tall * math.sin(b)) for k in (near, far)], r * 0.10, OCHRE)


def bare(entry):
    """Leaves out the skin that hair and clothes always cover: the scalp behind the hairline and the chest."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.022) | (p[:, 1] < 1.40)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


def only(s, mark, right=False):
    """Of what was modelled on the left arm or leg since `mark`: keep it there, or move it to the right."""
    if right:
        n = len(s.part.chunks) - mark
        s.part.mirror(mark)
        del s.part.chunks[mark : mark + n]


# --- clothes ------------------------------------------------------------------------------------------------


def shirt(s):
    p = s.patch(520, 420, BONE)
    weave(p, 3, 0.012)
    tone(p, [wedge(0.44, 0.40, 0.40, 1.0, 0.05, 0.02), wedge(0.57, 0.30, 0.60, 0.98, 0.045, -0.02), under(0.10, 0.01, 2)], COOL)
    pen(p, [[(0.46, 0.34), (0.50, 0.40), (0.56, 0.41)], [(0.43, 0.66), (0.48, 0.74), (0.47, 0.92)], [(0.58, 0.55), (0.55, 0.7), (0.56, 0.9)]], 5, (0.6, 0.52, 0.58))
    s.wrap(0.99, 1.41, 0.006, p, rows=14, cols=33, span=(-95, 95))
    # A high collar of cloth wound round the neck.
    c = s.patch(360, 130, BONE).shade(lambda u, v: 1.02 - 0.1 * v)
    tone(c, [[(0.1, 0.55), (0.5, 0.72), (0.9, 0.5), (0.9, 0.6), (0.5, 0.86), (0.1, 0.66)]], COOL)
    pen(c, [[(0.05, 0.36), (0.45, 0.5), (0.95, 0.3)], [(0.1, 0.62), (0.5, 0.8), (0.9, 0.58)]], 4, (0.6, 0.52, 0.58))
    s.collar(c, 1.385, 1.462, 0.066, 0.054, gap=1, thick=0.005)


def falling(s, name, start, patch, lining, weights, soft=0.45, thick=0.006):
    q = unbuild(hung(f"thessaly-{name}", start().shape[:2]))
    first = len(s.part.chunks)
    s.part.sheet(q, thick, patch, weights, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 0].mean(1) * 0], 1), lining_patch=lining)
    ease(s, first, soft)
    return q


def swing(s, name, q, k):
    """Bones down the cloth at `k` places along the waist; each point goes with its nearest."""
    rows, cols = q.shape[:2]
    lines = [[q[int(r * (rows - 1)), int(round(c * (cols - 1)))] for r in (0.10, 0.36, 0.62, 0.84, 1.0)] for c in np.linspace(0, 1, k)]
    u, t = np.meshgrid(np.linspace(0, k - 1, cols), np.linspace(0, 4.4, rows))
    flat, where = q.reshape(-1, 3), np.stack([u, t], -1).reshape(-1, 2)

    def spread(w):
        near = np.concatenate([((flat[None] - c[:, None]) ** 2).sum(-1).argmin(1) for c in np.array_split(w, max(1, len(w) // 400))])
        return where[near, 0], where[near, 1]

    # In front the cloth goes with the thigh under it, or a step would push through.
    hold = []
    for line in lines:
        a = math.degrees(math.atan2(line[0][0], line[0][2]))
        hold.append("hips" if abs(a) > 80 or abs(a) < 8 else ("left" if a > 0 else "right") + "UpperLeg")
    return s.chains(name, lines, spread, hold, stiff=3.4, gravity=0.35, drag=0.5, radius=0.03)


def coat(s):
    inside = s.plain(OCHRE)
    # The upper part, open over the shirt.
    p = s.patch(700, 420, PLUM)
    weave(p, 21, 0.02)
    tone(p, [wedge(0.24, 0.5, 0.21, 1.0, 0.05), wedge(0.77, 0.45, 0.80, 1.0, 0.05), wedge(0.5, 0.35, 0.5, 1.0, 0.05, 0.02)])
    pen(p, [[(0.23, 0.55), (0.21, 0.8), (0.215, 1)], [(0.5, 0.05), (0.503, 0.5), (0.5, 1)]], 5, INK)
    p.rect(0, 0, 0.012, 1, PLUM_DARK).rect(0.988, 0, 1, 1, PLUM_DARK)
    s.wrap(1.0, 1.40, lambda a, t: 0.016 + 0.004 * smooth(0.6, 1, t), p, rows=11, cols=37, span=(30, 330), thick=0.006, lining=inside)
    # Below the waist two halves, that part behind.
    for name, start, seed, k, n in (("coat-right", coat_right, 5, 5, 0), ("coat-left", coat_left, 6, 6, 0)):
        q = hung(f"thessaly-{name}", start().shape[:2])
        left = name == "coat-left"
        p = s.patch(1000, 900 if left else 640, PLUM)
        weave(p, seed, 0.018)
        folds(p, q, WARM, INK, wide=6, depth=0.007, ink_at=0.011, pen_width=7, least=6, top=0.2)
        tone(p, [under(0.10, 0.012, 2)])
        if left:  # two large folds down the back
            tone(p, [wedge(0.70, 0.12, 0.62, 0.86, 0.085, 0.02), wedge(0.87, 0.10, 0.84, 0.84, 0.06, -0.015)])
            pen(p, [[(0.70, 0.12), (0.655, 0.5), (0.60, 0.88)], [(0.87, 0.10), (0.845, 0.45), (0.815, 0.86)]], 7, INK)
        # The split behind: its edges fall open and show the lining.
        e = 1 if left else 0
        turned = lambda v: e + (1 - 2 * e) * (0.055 if left else 0.08) * smooth(0.18, 1.0, v)
        v_ = np.linspace(0.18, 1, 12)
        p.poly([(e, 0.18), *((turned(v), v) for v in v_), (e, 1)], OCHRE)
        p.line([(turned(v), v) for v in v_], 0.006, PLUM_DARK)
        # Only the hem has a band, of large broken rings; the other edges are plain.
        hem_rings(p, q, 0.90 if left else 0.87, 0.043, 5 if left else 3, (0.03, 0.93) if left else (0.10, 0.97), seed)
        lin = s.patch(500, 420, OCHRE)
        tone(lin, [under(0.30, 0.03, 3), wedge(0.3, 0.2, 0.26, 1, 0.09), wedge(0.68, 0.25, 0.72, 1, 0.1)], (0.78, 0.6, 0.5))
        pen(lin, [[(0.3, 0.3), (0.28, 0.7), (0.25, 1)], [(0.7, 0.35), (0.72, 0.7), (0.73, 1)]], 5, (0.62, 0.42, 0.36))
        falling(s, name, start, p, lin, swing(s, name.replace("coat", "long"), unbuild(q), k))
    sleeves(s)


def sleeves(s):
    """Wide from the elbow on and slit there, so that the lining shows; the left one has a band of rings."""
    x = np.concatenate([np.linspace(0.153, 0.362, 7), np.linspace(0.385, 0.555, 8)])
    for right in (False, True):
        m = s.part.mark()
        p = s.patch(420, 520, PLUM)
        weave(p, 24 + right, 0.02)
        tone(p, [wedge(0.32, 0.34, 0.25, 0.62, 0.10), wedge(0.62, 0.42, 0.70, 0.98, 0.11, 0.03), wedge(0.15, 0.6, 0.10, 1, 0.06), [(0.2, 0.40), (0.5, 0.47), (0.8, 0.41), (0.5, 0.52)]])
        pen(p, [[(0.25, 0.42), (0.45, 0.48), (0.66, 0.44)], [(0.66, 0.5), (0.70, 0.7), (0.74, 0.95)], [(0.3, 0.36), (0.36, 0.42), (0.5, 0.43)], [(0.2, 0.66), (0.16, 0.8), (0.14, 0.95)]], 6, INK)
        if not right:
            for k, u in enumerate((0.2, 0.5, 0.8)):
                ring_at(p, u, 0.84, 0.062, p.w / p.h * 1.3, 1.1 + 2.3 * k, width=0.018)
        wide = smooth(0.36, 0.555, x)
        gap = 62 * wide**1.5  # degrees: the slit, in front of the forearm
        t = np.linspace(0, 1, 21)
        rows = []
        for xi, w, g in zip(x, wide, gap):
            a = (62 + g / 2 + (360 - g) * t) * D
            r = arm_radius(xi) + 0.014 + 0.046 * w + 0.0025 * np.sin(xi * 90 + np.cos(a) * 2) * smooth(0.187, 0.327, xi)
            sag = 0.026 * w * np.clip(-np.sin(a), 0, 1)  # it hangs below the bent forearm
            rows.append(np.stack([xi + 0.03 * w * np.clip(-np.sin(a), 0, 1) + 0.010 * w * np.sin(3 * a + 1 + 2 * right), SHOULDER[1] + r * np.cos(a), arm_z(xi) + (r + sag) * np.sin(a)], -1))
        q = np.stack(rows)
        s.part.sheet(q, 0.006, p, arm, away=np.stack([x, x * 0 + SHOULDER[1], arm_z(x)], 1), lining_patch=s.plain(OCHRE))
        # The shoulder is closed by the sleeve's own round cap.
        sleeve(s.part, np.array([0.150, 0.156]), 0.0125, p, (0.3, 0.06, 0.34, 0.1))
        only(s, m, right)


def forearms(s):
    # Her right: a long glove. Her left: strips of cloth, the hand bare.
    glove = s.patch(260, 300, GLOVE).shade(lambda u, v: 1.06 - 0.12 * v)
    tone(glove, [[(0.1, 0.55), (0.5, 0.66), (0.9, 0.52), (0.9, 0.60), (0.5, 0.78), (0.1, 0.64)]])
    pen(glove, [[(0.2, 0.7), (0.5, 0.76), (0.8, 0.68)], [(0.25, 0.82), (0.55, 0.87), (0.85, 0.8)]], 4, INK)
    m = s.part.mark()
    hand(s.part, glove, 0.0025)
    x = np.array([0.43, 0.434, 0.46, 0.52, 0.58, 0.625])
    sleeve(s.part, x, [0.004, 0.010, 0.009, 0.006, 0.005, 0.004], glove, cap=False)
    only(s, m, True)
    skin = s.patch(120, 120, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.42, 0.63, 6), 0.0005, skin, cap=False)
    wound = s.patch(260, 260, BONE)
    for k in range(6):
        v = 0.06 + 0.16 * k
        tone(wound, [[(0, v), (1, v + 0.10), (1, v + 0.14), (0, v + 0.035)]], COOL)
        pen(wound, [[(0, v), (0.5, v + 0.045), (1, v + 0.10)]], 4, (0.55, 0.47, 0.52))
    x = np.linspace(0.455, 0.632, 13)
    sleeve(s.part, x, 0.0045 + 0.0022 * (np.arange(13) % 2), wound, cap=False)


def hood(s):
    """The hood let down: it stands round the neck, folds over outwards, and its bag lies on the back."""
    b = np.linspace(15, 345, 45)
    k = np.linspace(0, 1, 13)
    bb, kk = np.meshgrid(b, k)
    back = smooth(95, 180, np.minimum(bb, 360 - bb))
    front = smooth(75, 15, np.minimum(bb, 360 - bb))
    at = lambda *v: curve([0, 0.16, 0.30, 0.42, 0.56, 0.74, 1], np.array(v)[:, None])(kk)[..., 0]
    r = at(0.070, 0.078, 0.098, 0.114, 0.134, 0.152, 0.150) + back * at(0, 0.004, 0.014, 0.022, 0.034, 0.040, 0.020) - front * at(0, 0, 0.006, 0.012, 0.018, 0.022, 0.020)
    y = at(1.384, 1.430, 1.464, 1.468, 1.446, 1.408, 1.376) + back * at(0, 0.004, 0.006, 0.002, -0.020, -0.066, -0.150 * 1.0) - front * at(0.012, 0.030, 0.050, 0.055, 0.050, 0.040, 0.030)
    # No side like the other: it slipped a little to her right.
    y = y + 0.006 * np.sin(bb * D + 0.4) * kk + 0.004 * np.sin(3 * bb * D) * kk
    r = r * (1 + 0.035 * np.sin(4 * bb * D + 1.0) * kk + 0.03 * np.sin(7 * bb * D) * kk * back)
    x, z = ring(bb * D, r * 1.14, r * 0.96, r * 0.98, 2.0)
    q = np.stack([x, y, z - 0.018], -1)
    p = s.patch(800, 340, TEAL)
    weave(p, 9, 0.02)
    p.rect(0, 0, 1, 0.42, OCHRE)
    tone(p, [[(0, 0), (1, 0), (1, 0.20), (0.5, 0.26), (0, 0.20)]], (0.72, 0.52, 0.46))
    tone(p, [wedge(0.42, 0.5, 0.36, 1.0, 0.05), wedge(0.60, 0.48, 0.66, 1.0, 0.055), wedge(0.2, 0.55, 0.23, 1.0, 0.04), wedge(0.83, 0.5, 0.80, 1.0, 0.04)], COOL)
    pen(p, [[(0.43, 0.5), (0.39, 0.75), (0.36, 0.98)], [(0.60, 0.5), (0.64, 0.75), (0.67, 0.98)], [(0.0, 0.425), (0.5, 0.425), (1, 0.425)]], 5, INK)
    sign(p, 0.515, 0.745, 0.043, 2.3)  # between the shoulders
    first = len(s.part.chunks)
    s.part.sheet(q, 0.006, p, "chest", away=np.stack([k * 0, np.interp(k, [0, 0.42, 1], [1.40, 1.42, 1.36]), k * 0 - 0.02], 1), lining_patch=s.plain(TEAL))
    ease(s, first, 0.3)


def cape(s):
    q = hung("thessaly-mantle", mantle().shape[:2])
    p = s.patch(1000, 420, TEAL)
    weave(p, 11, 0.02)
    folds(p, q, COOL, INK, wide=6, depth=0.004, ink_at=0.007, pen_width=6, least=6, top=0.3)
    # Folds fall from the clasp over the chest.
    tone(p, [[(0.03, 0.10), (0.20, 0.45), (0.27, 0.98), (0.21, 0.98), (0.15, 0.5)], [(0.05, 0.06), (0.32, 0.36), (0.45, 0.96), (0.40, 0.96), (0.28, 0.42)]], COOL)
    pen(p, [[(0.03, 0.10), (0.15, 0.5), (0.21, 0.97)], [(0.05, 0.06), (0.28, 0.42), (0.40, 0.95)]], 6, INK)

    def w(v):
        side = smooth(0.14, 0.24, v[:, 0]) * smooth(1.38, 1.25, v[:, 1]) * 0.4
        return {"chest": 1 - side, "leftUpperArm": side}

    falling(s, "mantle", mantle, p, s.plain(PLUM_DARK), "chest", 0.4)
    # The clasp: a plate with her broken circle, where mantle and hood meet.
    at, f = on_torso(-3 * D, 1.366, 0.060)
    brass = s.plain(GOLD, "metal")
    s.part.blob(at, (0.026, 0.017, 0.007), brass, "chest", axes=f, square=(0.5, 0.5), n=8)
    s.part.tube([at + f[2] * 0.007 + f[0] * 0.0095 * math.cos(b) + f[1] * 0.0095 * math.sin(b) for b in np.linspace(2.7, 7.7, 12)], 0.0022, s.plain(LEATHER_DARK), "chest", sides=5, up=f[2])
    s.part.blob(at + f[2] * 0.007 + f[0] * 0.0095 * math.cos(2.06) + f[1] * 0.0095 * math.sin(2.06), (0.0026, 0.0026, 0.0026), s.plain(LEATHER_DARK), "chest", axes=f, n=5)


def waist(s):
    # The sash, wound twice, and its two ends.
    p = s.patch(700, 130, SASH)
    weave(p, 5, 0.02)
    tone(p, [[(0, 0.42), (0.3, 0.5), (0.6, 0.40), (1, 0.48), (1, 0.62), (0.6, 0.52), (0.3, 0.64), (0, 0.55)]], COOL)
    pen(p, [[(0, 0.4), (0.3, 0.48), (0.6, 0.38), (1, 0.45)], [(0.1, 0.72), (0.4, 0.8), (0.7, 0.7)]], 5, INK)
    s.belt(1.070, 0.072, 0.010, 0.026, p, tilt=0.004)
    for a, long, turn_, seed in ((-9, 0.36, 0.05, 1), (-20, 0.27, -0.09, 2)):
        e = s.patch(130, 520, SASH)
        weave(e, seed, 0.02)
        tone(e, [wedge(0.35, 0.0, 0.25, 0.95, 0.35), under(0.06)], COOL)
        pen(e, [[(0.36, 0.02), (0.42, 0.4), (0.3, 0.9)]], 5, INK)
        t = np.linspace(0, 1, 12)
        rows = []
        for ti in t:
            c, g = on_torso(a * D, 1.045, 0.040)
            c = c + np.array([turn_ * ti + 0.012 * math.sin(ti * 5 + seed), -long * ti, 0]) + g[2] * (0.010 + 0.050 * ti)
            w = 0.017 + 0.020 * ti**0.7
            rows.append([c + g[0] * w * u + g[2] * 0.006 * math.sin(u * 2.2 + ti * 4 + seed) + np.array([0, -0.022 * ti * u * (1 if seed == 1 else -1), 0]) for u in np.linspace(-1, 1, 7)])
        s.part.sheet(np.array(rows), 0.004, e, lambda q: {"hips": 1 - 0.6 * np.clip((1.03 - q[:, 1]) / 0.35, 0, 1), "rightUpperLeg": 0.6 * np.clip((1.03 - q[:, 1]) / 0.35, 0, 1)}, away=(0, 0.9, 0))
    # A wide belt that sags to her right, with a round plate.
    b = s.patch(700, 80, BELT)
    b.shade(lambda u, v: 1.08 - 0.2 * v).rect(0, 0, 1, 0.09, LEATHER_DARK).rect(0, 0.91, 1, 1, LEATHER_DARK)
    s.belt(1.012, 0.044, 0.008, 0.046, b, tilt=0.022, weights="hips")
    at, f = on_torso(10 * D, 1.030, 0.060)
    brass = s.plain(GOLD, "metal")
    s.part.blob(at, (0.037, 0.037, 0.008), brass, "hips", axes=f, n=9)
    s.part.tube([at + f[2] * 0.007 + f[0] * 0.024 * math.cos(b_) + f[1] * 0.024 * math.sin(b_) for b_ in np.linspace(4.6, 9.8, 18)], 0.0032, s.plain(LEATHER_DARK), "hips", sides=5, up=f[2])
    for b_, r_ in [(4.05, 0.024), *((x, 0.0315) for x in np.linspace(0, math.tau, 13)[:-1]), (0, 0)]:
        big = 0.0036 if r_ == 0.024 else 0.0016 if r_ else 0.007
        s.part.blob(at + f[2] * 0.0072 + f[0] * r_ * math.cos(b_) + f[1] * r_ * math.sin(b_), (big, big, 0.002), s.plain(LEATHER_DARK), "hips", axes=f, n=4)
    # A half-belt gathers the coat behind, over the split.
    h = s.patch(300, 60, BELT).shade(lambda u, v: 1.08 - 0.2 * v)
    h.rect(0, 0, 1, 0.12, LEATHER_DARK).rect(0, 0.88, 1, 1, LEATHER_DARK)
    spots = [on_torso(a * D, 0.957 + 0.006 * math.cos(a * D), 0.068) for a in np.linspace(128, 232, 21)]
    s.band([q[0] for q in spots], [q[1][2] for q in spots], 0.030, 0.007, h, "hips")
    at, f = on_torso(188 * D, 0.951, 0.074)
    s.buckle(at, f, 0.019, 0.021, brass, "hips", 0.0036)
    for a in (130, 230):
        q, g = on_torso(a * D, 0.953, 0.073)
        s.knob(q, g, 0.010, brass, "hips")
    # On her right the book in its strap, on her left two pouches.
    at, f = on_torso(-72 * D, 0.945, 0.085)
    f = np.stack([f[0] * 0.97 + np.array([0, 0.24, 0]), [0, 1, 0], f[2]])
    f[0] = unit(f[0]); f[1] = unit(np.cross(f[2], f[0])); f[2] = np.cross(f[0], f[1])
    cover, pages = s.plain("#6e2f2c"), s.plain(BONE)
    box = lambda c, size, stuff: s.part.blob(c, size, stuff, "hips", axes=f, square=(0.12, 0.12), n=5)
    box(at, (0.050, 0.068, 0.017), pages)
    for z in (-0.019, 0.019):
        box(at + f[2] * z, (0.056, 0.073, 0.0045), cover)
    box(at - f[0] * 0.054, (0.0045, 0.073, 0.021), cover)
    strap = s.plain(LEATHER_DARK)
    for x in (-0.022, 0.026):
        box(at + f[0] * x, (0.007, 0.078, 0.026), strap)
    for x in (-0.047, 0.047):
        for y in (-0.064, 0.064):
            box(at + f[0] * x + f[1] * y + f[2] * 0.020, (0.0115, 0.0115, 0.0055), brass)
    s.pouch(66, 0.955, 0.052, (0.040, 0.046, 0.024), s.plain(BELT), brass, 0.06)
    s.pouch(100, 0.965, 0.052, (0.031, 0.036, 0.022), s.plain("#74492e"), brass, -0.05)


def lower(s):
    p = legs(s, CHARCOAL, puff=0.012, low=0.36, cols=19, rows=9)
    tone(p, [wedge(0.55, 0.35, 0.62, 0.95, 0.12), wedge(0.3, 0.55, 0.25, 0.9, 0.08)])
    pen(p, [[(0.40, 0.60), (0.5, 0.66), (0.62, 0.62)], [(0.36, 0.72), (0.5, 0.79), (0.66, 0.74)]], 6, INK)
    p = boots(s, BOOT, top=0.415, wide=0.014, cuff="#604838", cuff_drop=0.075, sole="#2c1f1c", straps=((0.285, 0.010), (0.150, 0.0)), clasp=s.plain(GOLD, "metal"), cols=21, rows=18)
    tone(p, [[(0.05, 0.44), (0.4, 0.50), (0.8, 0.43), (0.8, 0.47), (0.4, 0.56), (0.05, 0.50)]])
    tone(p, [[(0.1, 0.52), (0.5, 0.60), (0.9, 0.5), (0.9, 0.58), (0.5, 0.70), (0.1, 0.60)], wedge(0.7, 0.12, 0.64, 0.5, 0.1)])
    pen(p, [[(0.25, 0.54), (0.5, 0.60), (0.75, 0.53)], [(0.28, 0.63), (0.5, 0.68), (0.72, 0.62)]], 6, INK)


def outfit():
    from pack import Entry

    s = Suit("outfit:thessaly")
    lower(s)
    shirt(s)
    coat(s)
    forearms(s)
    waist(s)
    cape(s)
    hood(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair ---------------------------------------------------------------------------------------------------------


def hair():
    """
    Drawn back to one high ponytail, a little off the middle, that falls in a long bow to her left. Few large locks,
    each thin at both ends, one lying over the next.
    """
    h = Hair("hair:thessaly", 5, round=0.72, ring=0.168).cap(0.006)
    h.skins = []
    for k in range(6):
        tail = k > 3
        p = h.part.atlas.patch(200, 520).fill(HAIR)
        p.shade(lambda u, v, tail=tail: 0.88 + 0.14 * smooth(0.0, 0.4, v) + (0.10 * smooth(0.55, 1.0, v) if tail else 0))
        # One dark side that narrows and widens like a brush stroke, and lines that run with the lock into its tip.
        side = 0.13 + 0.025 * (k % 4)
        tone(p, [[(0, 0), (side, 0), (side * 0.7, 0.35), (side * 1.25, 0.7), (side * 1.7, 1), (0, 1)]], (0.74,) * 3)
        a = 0.30 + 0.05 * (k % 3)
        pen(p, [[(a, 0.10), (a + 0.03, 0.45), (a - 0.01, 0.92)], [(a + 0.12, 0.44), (a + 0.09, 0.75), (a + 0.02, 0.98)]], 5, (0.64,) * 3)

        def shine(u, v, k=k):
            # Slivers of light, pointed at both ends, that follow the lock; together they make a broken ring.
            out = u * 0
            drops = {0: ((0.15, 0.030, 0.07), (0.215, 0.036, 0.16), (0.285, 0.040, 0.10), (0.35, 0.034, 0.19)), 1: ((0.17, 0.036, 0.10), (0.24, 0.040, 0.18), (0.31, 0.034, 0.08)), 2: ((0.20, 0.036, 0.15), (0.27, 0.040, 0.09), (0.335, 0.034, 0.17)), 3: (),
                     4: ((0.27, 0.05, 0.22), (0.37, 0.03, 0.12)), 5: ((0.22, 0.035, 0.15),)}[k]
            for at, half, long in drops:
                mid = 0.36 if k < 4 else 0.30
                d = (v - mid) / np.where(v < mid, long * 0.35, long)
                wide = half * np.clip(1 - np.abs(d), 0, 1) ** 0.8
                out = np.maximum(out, smooth(0.004, -0.004, np.abs(u - at) - wide) * (np.abs(d) < 1))
            return out

        h.skins.append(p.shine(shine))
    tie = np.array([0.016, CHIN + 0.226, -0.094])
    # Drawn back to the tie: each lock comes to a point at the hairline and lies over the one below.
    for m in (-1, 1):
        for i, (a, w) in enumerate(((172, 0.026), (146, 0.031), (118, 0.033), (90, 0.033), (64, 0.031), (42, 0.026))):
            low = float(hairline(a))
            lift = 0.0015 * (i % 2)
            q = [scalp(m * a, low + 0.001, 0.003), scalp(m * (a + (180 - a) * 0.20), low + (0.215 - low) * 0.42, 0.0125 + lift), scalp(m * (a + (180 - a) * 0.52), low + (0.215 - low) * 0.80, 0.0150 + lift), tie + [m * 0.004, -0.002, 0.010]]
            h.blade(q, w, raw=True, root=0.25, belly=0.5, tip=0.35, thick=0.22, cup=0.30, skin=(3, 1, 3, 2, 3, 0)[i], fine=2.2, n=16, sides=8)
    for i, a in enumerate((-32, 32, -11, 11)):
        h.blade([(a, 0.187, 0.004), (a * 1.2, 0.228, 0.014), (180 - a * 1.5, 0.232, 0.014 + 0.001 * i), (180 - a * 0.6, 0.216, 0.018)], 0.028, root=0.3, belly=0.5, tip=0.4, thick=0.22, cup=0.25, skin=3, n=16, sides=8)
    # The tail: up out of the ring in a round bow, over, and down to her left, its end turned out.
    spine = spline(tie + np.array([[0, 0, 0], [0.018, 0.046, -0.018], [0.066, 0.074, -0.046], [0.126, 0.040, -0.074], [0.166, -0.060, -0.094], [0.180, -0.190, -0.104], [0.208, -0.315, -0.110], [0.292, -0.412, -0.120], [0.412, -0.440, -0.130]]), 9)
    w = h.chain("tail", spine, stiff=4.2, gravity=0.12, drag=0.42, radius=0.03)
    fine = spline(spine, 60)
    ft = unit(np.gradient(fine, axis=0))
    flat = unit(np.cross(ft, [0.25, 0, 1.0]))  # away from the inside of the bow
    across = np.cross(flat, ft)
    body = np.interp(np.linspace(0, 1, 60), [0, 0.08, 0.25, 0.5, 0.75, 1], [0.022, 0.031, 0.044, 0.047, 0.040, 0.026])
    whole, h.round = h.round, 0.0

    def fall(angle, start, end, wide, off=0.62, turn=0.0, flick=(0, 0, 0), skin=4, **how):
        """A lock of the tail, `angle` round it (0 on its outside), from `start` to `end` of the way down."""
        u = np.linspace(start, end, 10)
        b = np.radians(angle + turn * (u - start) / (end - start))
        pick = lambda q: np.stack([np.interp(u * 59, np.arange(60), q[:, k]) for k in range(3)], -1)
        round_ = pick(flat) * np.cos(b)[:, None] + pick(across) * np.sin(b)[:, None]
        r = np.interp(u * 59, np.arange(60), body)
        s = (u - start) / (end - start)
        at = pick(fine) + round_ * (r * off)[:, None] + np.array(flick) * (s**2.2)[:, None]
        n = how.pop("n", 26)
        h.blade(at, wide, raw=True, weights=w, up=spline(round_, n), n=n, skin=skin, straight=how.pop("straight", (0, 1)), **{"root": 0.28, "belly": 0.36, "thick": 0.5, "cup": 0.45, **how})

    # The heart of it, then five large locks round it that part on the way down, no two ending together.
    fall(0, 0.0, 0.92, 0.040, off=0.0, skin=5, thick=0.8, cup=0.0, root=0.5, n=32)
    fall(180, 0.0, 0.66, 0.040, turn=30, flick=(-0.085, -0.055, 0.0), skin=5, root=0.45, n=32)
    fall(-95, 0.0, 0.80, 0.042, turn=40, flick=(-0.060, -0.075, -0.045), root=0.45, n=30)
    fall(95, 0.0, 0.88, 0.042, turn=-40, flick=(-0.075, -0.090, 0.045), root=0.45, n=30)
    fall(-20, 0.0, 1.0, 0.042, turn=-15, flick=(0.02, 0.03, 0.0), root=0.45, n=44)
    fall(35, 0.02, 0.72, 0.032, off=0.8, turn=25, flick=(0.110, 0.045, 0.02), root=0.4)
    # Three thin ones that stray.
    fall(-60, 0.1, 0.62, 0.010, off=1.0, turn=-30, flick=(0.085, 0.0, -0.03), skin=5, n=18, sides=6)
    fall(150, 0.2, 0.80, 0.010, off=1.0, turn=20, flick=(-0.13, -0.06, 0.02), skin=5, n=18, sides=6)
    fall(70, 0.4, 0.98, 0.009, off=0.9, turn=0, flick=(-0.02, -0.11, 0.05), skin=5, n=16, sides=6)
    h.round = whole
    # One lock comes forward over her left shoulder.
    fore = spline(tie + np.array([[0, 0, 0], [0.036, 0.036, -0.004], [0.090, -0.010, 0.012], [0.122, -0.120, 0.045], [0.132, -0.210, 0.110], [0.128, -0.300, 0.215], [0.108, -0.400, 0.262], [0.122, -0.490, 0.266]]), 6)
    h.blade(fore, 0.021, raw=True, weights=h.chain("fore", fore, stiff=7.0, gravity=0.1, drag=0.55, radius=0.02), root=0.3, belly=0.45, n=30, thick=0.45, skin=1, straight=(0, 1))
    # The brass ring.
    ringed = h.part.atlas.patch(120, 60).fill(GOLD)
    up = unit(np.array([0.1, 0.75, -0.55]))
    side = unit(np.cross(up, [0, 0, 1.0]))
    fore = np.cross(side, up)
    a = np.linspace(0, math.tau, 17)[:-1]
    h.part.tube(np.stack([tie + up * 0.010 + side * 0.0245 * math.cos(b) + fore * 0.0245 * math.sin(b) for b in a]), 0.0110, ringed, "head", loop=True, up=up, flat=0.6)
    # The fringe, from a parting on her left: large locks that lie over each other and end in a point, each with a
    # slighter one beside it.
    for a, end, wd, bend, off, skin in ((-60, 0.052, 0.027, -8, 0.018, 1), (-37, 0.100, 0.029, -13, 0.021, 0), (-12, 0.124, 0.026, -11, 0.024, 2), (11, 0.118, 0.024, -8, 0.026, 1), (30, 0.112, 0.024, 11, 0.022, 2), (50, 0.066, 0.034, 10, 0.018, 0)):
        h.blade([(a * 0.3 + 8, 0.2335, 0.006), (a * 0.74 + 4, 0.212, 0.027), (a, 0.166, 0.032), (a + bend * 0.8, end + 0.024, 0.5 * (0.031 + off)), (a + bend * 2, end, off)], wd, n=24, root=0.25, belly=0.48, thick=0.24, cup=0.34, skin=skin, fine=1.35)
    for a, end, wd, bend, off in ((-50, 0.082, 0.010, -4, 0.024), (-24, 0.112, 0.010, 7, 0.029), (1, 0.104, 0.009, 7, 0.029), (22, 0.128, 0.010, 9, 0.029), (40, 0.090, 0.010, 14, 0.026)):
        h.blade([(a * 0.35 + 8, 0.232, 0.008), (a * 0.8, 0.208, 0.030), (a, 0.164, 0.035), (a + bend, end, off)], wd, n=14, root=0.25, belly=0.45, thick=0.4, skin=3, fine=1.3, sides=6)
    # A long lock before each ear that bends in at the jaw, a shorter one behind it; soft points at the nape.
    for m, end in ((-1, -0.006), (1, 0.014)):
        h.blade([(m * 40, 0.226, 0.007), (m * 62, 0.18, 0.027), (m * 71, 0.115, 0.029), (m * 70, 0.055, 0.026), (m * 66, end + 0.010, 0.024)], 0.0205, n=28, root=0.25, belly=0.42, thick=0.3, cup=0.3, skin=1, fine=1.4)
        h.blade([(m * 52, 0.215, 0.007), (m * 74, 0.17, 0.023), (m * 84, 0.105, 0.026), (m * 90, 0.050, 0.036)], 0.013, n=20, root=0.25, thick=0.3, skin=3, fine=1.4)
        for a, e, b in ((140, 0.012, 6), (156, -0.010, 10), (172, 0.000, -8)):
            h.blade([(m * a, 0.085, 0.004), (m * a, 0.045, 0.010), (m * (a + b), e, 0.020)], 0.013, n=10, root=0.3, thick=0.35, skin=3, sides=8)
    # Loose hair breaks the outline: at the crown, over the ears, under the tie.
    for q, wd in (
        ([(34, 0.222, 0.006), (54, 0.228, 0.017), (76, 0.206, 0.030), (92, 0.170, 0.046)], 0.0085),
        ([(-40, 0.220, 0.006), (-62, 0.224, 0.016), (-86, 0.196, 0.030), (-98, 0.152, 0.046)], 0.0095),
        ([(-72, 0.200, 0.008), (-90, 0.165, 0.021), (-101, 0.112, 0.036), (-104, 0.062, 0.056)], 0.0100),
        ([(150, 0.110, 0.006), (156, 0.070, 0.018), (150, 0.030, 0.030), (138, -0.012, 0.050)], 0.0090),
        ([(-160, 0.100, 0.006), (-158, 0.060, 0.018), (-150, 0.024, 0.030), (-136, -0.008, 0.048)], 0.0085),
    ):
        h.blade(q, wd, n=14, root=0.25, thick=0.4, skin=3, fine=1.3, sides=6)
    return h
