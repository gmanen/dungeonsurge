"""Rhosyn, marksman: a hunter from the wet hills, who sees everything and says little.

A tall bent hat with a feather, its brim short and turned up in front so that her eyes show from above; a rust poncho
with a long point before and behind, edged with a woven band; a low tail of hair over one shoulder. The quiver hangs
from the belt at her right. `body` is what her poncho falls on in Blender (drape.py), `GARMENTS` what falls.
"""

import math

import numpy as np

import legwear
import relief
from body import CHIN, ELBOW, HEAD_Z, SHOULDER, arm_radius, arm_z, hand, on_torso, ring, shell, sleeve, torso, trunk
from boneclothes import closed, middle_of
from drawn import blur, folds, hung, pen, tone, under, wedge
from hair import Hair, scalp
from heads import fit, head
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, LEATHER_DARK, Suit, bracer, boots, ease, legs, sling, stitches, weave

RUST, RUST_DARK, MOSS, CREAM = "#7e4630", "#54302a", "#59613c", "#b9a88c"
FELT, FELT_DARK, SHIRT, HORN = "#5c4636", "#3b2c26", "#b3a68e", "#cdbb95"
HIDE, STRAP, TROUSERS, BOOT, IRON = "#6a4733", "#452f26", "#453a38", "#4a3630", "#8d99a3"
WARM, INK = (0.72, 0.66, 0.72), (0.46, 0.36, 0.38)
LINEN_SHADE, LINEN_INK = (0.78, 0.72, 0.74), (0.55, 0.45, 0.45)
SKIN = 2
LEG, UP = 1.035, 0.95 * 0.035
LIFT = {1: 0.22, -1: 0.30}  # how far out the arms are while standing (pose.ts, drape.py)


# --- her build: lean and long-legged, a narrow face ---------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.46, y)[..., None]
    return np.array([0.985, 1, 1.0]) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "woman")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


def unbuild(p):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1]
    p[..., 1] = np.where(y < 0.95 * LEG, y / LEG, y - UP)
    return p / _wide(p[..., 1])


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair, hat and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.34)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- what falls -------------------------------------------------------------------------------------------


def long_(a):
    """How far down the poncho reaches: to the elbows at the sides, a point before (a little to her left) and behind."""
    turn_ = lambda c: np.abs((a - c + math.pi) % TAU - math.pi)
    return 0.365 + 0.37 * np.clip(1 - turn_(0.16) / 1.35, 0, 1) ** 1.05 + 0.47 * np.clip(1 - turn_(math.pi - 0.10) / 1.35, 0, 1) ** 1.05


def poncho():
    a, t = np.meshgrid(np.linspace(-180, 180, 73) * D, np.linspace(0, 1, 19))
    d = long_(a) * t
    out = curve([0, 0.02, 0.05, 0.10, 0.17, 0.34, 0.8], [[0.062, 0.066], [0.092, 0.084], [0.160, 0.118], [0.245, 0.150], [0.300, 0.175], [0.355, 0.215], [0.44, 0.31]])(d)
    return np.stack([out[..., 0] * np.sin(a), 1.428 - d, out[..., 1] * np.cos(a) - 0.012], -1)


GARMENTS = {
    "poncho": dict(start=poncho, net=(15, 57), low=0.56, top=1.44, full=1.04, bend=12, waves=2, mass=0.5, frames=80, pins=[1, 0.35], arms=True, gap=0.012, seed=4),
}


def body(s):
    shell(s.part, np.linspace(0.842, 1.40, 24), 0.020, s.plain(SHIRT), weights=trunk)
    legs(s, BOOT, puff=0.01, low=0.15)
    m = s.part.mark()
    sleeve(s.part, np.linspace(0.153, 0.46, 24), 0.022, s.plain(SHIRT))
    s.part.mirror(m)


# --- paint --------------------------------------------------------------------------------------------------


def metres(q, reach=14):
    """For a closed cloth: how far each of its points is from the hem, and how far round along the hem the nearest of it lies."""
    n = q.shape[1] - 1
    hem = q[-1, :-1]
    round_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[-1], axis=0), axis=1))])
    steps = np.linspace(-reach, reach, 8 * reach + 1)
    far, along = np.full(q.shape[:2], 1e9), np.zeros(q.shape[:2])
    for k in steps:
        lo = math.floor(k)
        c = np.arange(n + 1) + lo
        t = k - lo
        at = hem[c % n] * (1 - t) + hem[(c + 1) % n] * t
        d = np.linalg.norm(q - at[None], axis=-1)
        near = d < far
        turns = np.floor(c / n) * round_[-1]
        x = turns + round_[c % n] * (1 - t) + round_[c % n + 1] * t
        far, along = np.where(near, d, far), np.where(near, x[None], along)
    return far, along, round_[-1]


def woven(p, q, wide=0.074, step=0.100):
    """The band along the hem: moss, a cream zigzag through it, dark threads at its edges."""
    from PIL import Image

    big = lambda x: np.asarray(Image.fromarray(x.astype(np.float32)).resize((p.w, p.h), Image.BICUBIC))
    off, along, whole = metres(q)
    d, along = big(off), big(along)
    n = round(whole / step)
    k = along / whole * n % 1
    zig = np.abs(2 * k - 1)  # 0 to 1 and back, once a step
    px = whole / p.w * 0.8
    inside = lambda x, half: np.clip((half - np.abs(x)) / px + 0.5, 0, 1)[..., None]
    rgb = np.asarray(p.rgb, np.float32)
    shade = rgb / np.array([int(RUST[i : i + 2], 16) for i in (1, 3, 5)], np.float32)
    colour = lambda c: np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)], np.float32) * np.clip(shade, 0.4, 1.1)
    mid = 0.012 + wide / 2
    up = 0.012 + wide
    dash = (np.abs(along / whole * n * 5 % 1 - 0.5) < 0.30)[..., None]
    lines = ((MOSS, inside(d - up - 0.024, 0.0045)), (CREAM, inside(d - up - 0.038, 0.0030) * dash))
    raised = inside(d - mid, wide / 2)[..., 0] * 0.8 + inside(d - mid - (zig - 0.5) * wide * 0.56, 0.0085)[..., 0] * 1.3 + sum(m[..., 0] for _, m in lines) * 0.9
    p.emboss(lambda u, v: raised)
    for c, m in (*lines, (MOSS, inside(d - mid, wide / 2)), (CREAM, inside(d - mid - (zig - 0.5) * wide * 0.56, 0.0085)), (RUST_DARK, inside(d - mid - wide / 2, 0.0035)), (RUST_DARK, inside(d - 0.005, 0.0065))):
        rgb = rgb * (1 - m) + colour(c) * m
    p.rgb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    p._draw()


# --- clothes ---------------------------------------------------------------------------------------------------


def shirt(s):
    p = s.patch(560, 380, RUST_DARK)
    weave(p, 3, 0.012)
    tone(p, [wedge(0.40, 0.40, 0.38, 0.95, 0.05), wedge(0.62, 0.35, 0.66, 0.95, 0.06)], WARM)
    s.wrap(0.925, 1.40, lambda a, t: 0.010 + 0.010 * smooth(0.78, 1.0, t), p, rows=18, cols=45, thick=0.004)
    b = s.patch(700, 80, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v).rect(0, 0, 1, 0.09, LEATHER_DARK).rect(0, 0.91, 1, 1, LEATHER_DARK)
    relief.tooled(b, HORN, 0.12, 80)
    s.belt(1.005, 0.050, 0.008, 0.018, b, tilt=-0.012)
    m = s.part.mark()
    skin = s.patch(200, 200, (SKIN, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(420, 460, SHIRT)
    weave(p, 24, 0.012)
    tone(p, [wedge(0.34, 0.90, 0.28, 0.45, 0.10), wedge(0.66, 0.90, 0.72, 0.50, 0.12)], LINEN_SHADE)
    relief.creased(p, [[(0.33, 0.90), (0.31, 0.72), (0.27, 0.54)], [(0.68, 0.90), (0.70, 0.76), (0.74, 0.58)], [(0.30, 0.70), (0.48, 0.74), (0.68, 0.69)]], 8, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.153, 0.34, 7), np.linspace(0.36, 0.448, 7)])
    sleeve(s.part, x, np.interp(x, [0.153, 0.30, 0.41, 0.448], [0.014, 0.017, 0.026, 0.016]), p, push=lambda a, xx: 0.003 * np.cos(7 * a + 1) * smooth(0.36, 0.43, xx), drop=0.008 * smooth(0.34, 0.44, x))
    # Rolled up twice over the elbow.
    r = s.patch(260, 100, SHIRT)
    tone(r, [[(0, 0.62), (1, 0.55), (1, 1), (0, 1)]], LINEN_SHADE)
    relief.creased(r, [[(0.0, 0.42), (0.5, 0.50), (1.0, 0.42)]], 8, 1.1, 0.66)
    sleeve(s.part, [0.428, 0.430, 0.445, 0.462, 0.474, 0.476], [0.008, 0.021, 0.025, 0.023, 0.018, 0.004], r, drop=np.full(6, 0.006), cap=False)
    s.part.mirror(m)


SHARES = (0, 35, 70, 100)
FOLD = 1.13  # at the elbow the poncho hangs down from a raised arm


def covers(p):
    """How far the poncho goes along with an arm: wholly where it lies on it, not at all before the breast and at the back."""
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] + 0.012)))
    points = np.maximum(smooth(1.20, 0.92, p[:, 1]) * smooth(78, 36, a), smooth(1.08, 0.80, p[:, 1]) * smooth(98, 165, a))
    return smooth(14, 62, a) * smooth(178, 96, a) * smooth(0.05, 0.15, np.abs(p[:, 0])) * (1 - points)


def at_rest(q):
    """The poncho fell on somebody whose arms stand out a little; its bones know them hanging straight down."""
    flat = q.reshape(-1, 3)
    out = flat.copy()
    for m in (1, -1):
        k = covers(flat) * (flat[:, 0] * m > 0) * LIFT[m] * -m
        c = np.array([SHOULDER[0] * m, SHOULDER[1]])
        d = flat[:, :2] - c
        turned = np.stack([d[:, 0] * np.cos(k) - d[:, 1] * np.sin(k), d[:, 0] * np.sin(k) + d[:, 1] * np.cos(k)], 1) + c
        on = flat[:, 0] * m > 0
        out[on, :2] = turned[on]
    return out.reshape(q.shape)


def cape(s):
    q = closed(unbuild(hung("rhosyn-poncho", (30, 121))))
    # Behind, where its two edges meet, one cloth.
    n = q.shape[1] - 1
    soft = blur(np.concatenate([q[:, :-1]] * 3, 1), 3.0, 1)[:, n : 2 * n + 1]
    k = smooth(12, 4, np.minimum(np.arange(n + 1), n - np.arange(n + 1)))[None, :, None]
    q = q * (1 - k) + soft * k
    # It fell on a dummy without a neck: from the shoulders it goes on inwards, up to the cowl.
    a = np.linspace(-180, 180, 121) * D
    neck = np.stack([0.070 * np.sin(a), 1.428 - 0.030 * np.exp(-((a / 0.8) ** 2)), 0.074 * np.cos(a) - 0.014], 1)
    first = q[3]
    q = np.concatenate([np.stack([neck + (first - neck) * t for t in (0, 0.25, 0.5, 0.75)]), q[3:]])
    soft = blur(q, 1.6, 0)
    k = smooth(9, 4, np.arange(len(q)))[:, None, None]
    q = np.concatenate([q[:1], (q * (1 - k) + soft * k)[1:]])
    k = covers(q.reshape(-1, 3))
    # Clear of the belt, before and behind.
    a, r_ = np.arctan2(q[..., 0], q[..., 2] + 0.01), np.hypot(q[..., 0], q[..., 2] + 0.01)
    body_ = torso(a, np.clip(q[..., 1], 0.86, 1.40), 0.046)
    least = np.hypot(body_[..., 0], body_[..., 2] + 0.01) * smooth(0.84, 0.92, q[..., 1]) * smooth(1.30, 1.18, q[..., 1])
    grown = blur(np.maximum(r_, least), 1.0, 0)
    grown[:4] = r_[:4]
    q = q + unit(q * [1, 0, 1] + [0, 0, 0.01]) * np.maximum(grown - r_, 0)[..., None]
    fell, q = q, at_rest(q)
    # On her left it is thrown up over the arm that holds the bow.
    k = covers(q.reshape(-1, 3)).reshape(q.shape[:2]) * smooth(0.05, 0.2, q[..., 0])
    q[..., 1] += 0.34 * k * np.maximum(1.16 - q[..., 1], 0)
    p = s.patch(1536, 700, RUST)
    weave(p, 5, 0.016)
    folds(p, fell, WARM, INK, wide=6, depth=0.005, ink_at=0.010, pen_width=7, least=7, top=0.10)
    # Behind her right shoulder it was torn on a thorn, and before on the left.
    relief.mended(p, [(0.060, 0.34), (0.098, 0.31), (0.102, 0.45), (0.064, 0.47)], "#8d6145", CREAM, 0.42)
    relief.darned(p, (0.585, 0.40), (0.600, 0.52), CREAM, 6, 0.0055, 0.0022)
    woven(p, fell)
    names = [s.cloth_over(n, FOLD) for n in SHARES[1:]]
    lie = s.hinges(1.0, 0.085, 0.12, -0.14, 54)
    # The point behind swings.
    c = q.shape[1] // 2
    back = closed(q)[:, 0]
    y = np.interp(np.linspace(0.42, 1, 4), np.linspace(0, 1, len(back)), back[:, 1])
    line = np.stack([np.interp(-y, -back[:, 1], back[:, j]) for j in range(3)], 1)
    tail = s.chains("back", [line], lambda v: (v[:, 0] * 0, np.clip((line[0, 1] - v[:, 1]) / (line[0, 1] - line[-1, 1]), 0, 1) * 3), stiff=2.4, gravity=0.5, drag=0.45, radius=0.03, parent="chest")

    def near(v):
        side = covers(v) * 100
        a = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.012)))
        left = v[:, 0] > 0
        out = {}

        def add(bone, w):
            out[bone] = out.get(bone, 0) + w

        # What is not on an arm hangs from the shoulders: the point behind swings, the one before lies on the thighs.
        free, front = np.clip(1 - side / SHARES[1], 0, 1), a <= 90
        down = smooth(1.06, 0.92, v[:, 1])
        for bone, w in tail(v).items():
            add(bone, w * free * ~front)
        add("chest", free * front * (1 - down))
        for bone, w in lie(v).items():
            add(bone, w * free * front * down)
        for i, name in enumerate(names, 1):
            w = np.interp(side, SHARES, [float(k == i) for k in range(len(SHARES))])
            hangs = smooth(FOLD + 0.05, FOLD - 0.05, v[:, 1])
            for bone, k in ((name, 1 - hangs), (name.replace("Follow", "Drop"), hangs)):
                add(bone, w * k * left)
                add("right" + bone[4:], w * k * ~left)
        total = sum(out.values())
        return {b: w / total for b, w in out.items()}

    first = len(s.part.chunks)
    s.part.sheet(q, 0.008, p, near, away=middle_of(q), lining_patch=s.plain("#6e4231"), closed=True)
    ease(s, first, 0.35)
    return q


def cowl(s):
    """The neck of the poncho: a thick roll, open in front, one end over the other."""
    p = s.patch(620, 150, RUST)
    tone(p, [[(0, 0.60), (0.3, 0.50), (0.6, 0.62), (1, 0.52), (1, 1), (0, 1)]], WARM)
    relief.creased(p, [[(0.05, 0.38), (0.35, 0.30), (0.6, 0.42)], [(0.45, 0.62), (0.7, 0.52), (0.95, 0.60)]], 8, 1.1, 0.66)
    a = np.linspace(-180, 180, 41) * D
    b = np.linspace(0, TAU, 11)
    front = np.exp(-((a / 0.75) ** 2))
    mid = np.stack([(0.088 + 0.004 * front) * np.sin(a), 1.418 - 0.056 * front - 0.004 * np.cos(2 * a), (0.082 + 0.022 * front) * np.cos(a) - 0.014], 1)
    out = unit(mid * [1, 0, 1] + [0, 0, 0.012])
    up = np.array([0, 1.0, 0])
    r = 0.025 + 0.004 * np.sin(3 * a + 1)
    q = mid[None] + out[None] * (np.cos(b)[:, None] * r)[..., None] + up * (np.sin(b)[:, None] * r * 1.35)[..., None]
    s.part.grid(q[::-1], p, "chest", away=None)
    c = s.part.chunks[-1]
    want = (c[0] - np.tile(mid, (len(b), 1)))
    if np.sum(want * c[1]) < 0:
        c[1], c[3] = -c[1], c[3][:, ::-1]
    # Two horn toggles hold its ends together, each in a loop of cord.
    horn, cord = s.plain(HORN), s.plain(STRAP)
    for deg, lift in ((24, 0.004), (37, 0.010)):
        k = int(np.argmin(np.abs(a - deg * D)))
        at = mid[k] + out[k] * (r[k] + 0.004) + up * lift
        along = unit(np.cross(up, out[k]))
        s.part.tube([at - up * 0.017, at - up * 0.006 + out[k] * 0.003, at + up * 0.006 + out[k] * 0.003, at + up * 0.017], [0.0028, 0.0058, 0.0060, 0.0030], horn, "chest", sides=7, up=out[k])
        s.part.tube([at + along * 0.017 * math.cos(b_) + up * 0.006 * math.sin(b_) - out[k] * 0.002 for b_ in np.linspace(0, TAU, 13)[:-1]], 0.0022, cord, "chest", sides=5, up=out[k], loop=True)


# --- the hat ----------------------------------------------------------------------------------------------------------


def seat(a, grow=0.0):
    """Where the hat sits: a ring round the head that rises to the front."""
    x, z = ring(a, 0.099 + grow, 0.103 + grow, 0.116 + grow, 2.1)
    return x, CHIN + 0.182 + 0.20 * z, z + HEAD_Z - 0.004


def hat(s):
    a = np.linspace(-180, 180, 61) * D
    c = np.cos(a)
    felt = s.patch(900, 260, FELT)
    weave(felt, 9, 0.02)
    tone(felt, [wedge(0.62, 0.95, 0.66, 0.05, 0.05), wedge(0.40, 0.92, 0.36, 0.2, 0.04)], WARM)
    relief.creased(felt, [[(0.18, 0.95), (0.21, 0.6), (0.19, 0.25)], [(0.47, 0.85), (0.44, 0.55), (0.46, 0.2)], [(0.80, 0.9), (0.77, 0.6), (0.79, 0.3)]], 10, 1.3, 0.7)
    relief.dents(felt, [(0.30, 0.45, 0.05), (0.68, 0.55, 0.06), (0.88, 0.35, 0.045)], 1.6)
    # The brim: short and turned up before the face, wide at the sides, long and low behind.
    wide = 0.074 + 0.030 * (1 - c) / 2 + 0.010 * np.sin(a) ** 2 - 0.028 * np.exp(-((a / 0.75) ** 2))
    rise = 0.024 * np.exp(-((a / 0.85) ** 2)) - 0.040 * smooth(0.0, 1.0, -c) + 0.006 * np.sin(3 * a + 0.8) + 0.006 * np.sin(a)
    x0, y0, z0 = seat(a, -0.004)
    x1, y1, z1 = seat(a, 0.02)
    out = unit(np.stack([x1 - x0, x0 * 0, z1 - z0], 1))
    t = np.array([0, 0.12, 0.35, 0.65, 0.9, 1.0])[:, None]
    q = np.stack([x0, y0, z0], 1)[None] + out[None] * (t * wide)[..., None] + np.array([0, 1.0, 0]) * (rise * t**1.6)[..., None]
    b = s.patch(900, 200, FELT)
    weave(b, 10, 0.02)
    b.rect(0, 0.86, 1, 1, FELT_DARK)
    stitches(b, [(0, 0.82), (0.5, 0.82), (1, 0.82)], HORN, 0.0026, 70)
    relief.creased(b, [[(0, 0.86), (0.5, 0.86), (1, 0.86)]], 7, 1.2, 0.66)
    tone(b, [[(0, 0), (1, 0), (1, 0.26), (0, 0.26)]], WARM)
    s.part.sheet(q, 0.007, b, "head", away=np.array([0, CHIN - 0.6, HEAD_Z]), lining_patch=s.plain(FELT_DARK), closed=True)
    # The crown: tall, narrower above, its top pinched and bent back. Its seam is under the feather.
    a = np.linspace(62 - 360, 62, 61) * D
    c, ahead = np.cos(a), np.exp(-(((a + math.pi) % TAU - math.pi) / 0.9) ** 2)
    t = np.array([0, 0.10, 0.28, 0.50, 0.70, 0.86, 0.95, 1.0, 1.0])
    size = np.array([1.0, 0.985, 0.93, 0.85, 0.77, 0.68, 0.56, 0.34, 0.02])
    lid = lambda q: np.concatenate([q[:-1], np.broadcast_to(q[-1].mean(0), q[-1:].shape)])  # closed on top
    high = 0.148 * np.array([0, 0.10, 0.28, 0.50, 0.72, 0.90, 0.975, 1.0, 1.0])
    g = []
    for ti, k, h in zip(t, size, high):
        x, y, z = seat(a, 0.0)
        m = np.array([0, CHIN + 0.182 + h, HEAD_Z - 0.004])
        pinch = 1 - 0.30 * smooth(0.45, 0.95, ti) * ahead * np.abs(np.sin(a))
        g.append(np.stack([m[0] + x * k * pinch + 0.016 * ti**2, y * k + (CHIN + 0.182) * (1 - k) + h + 0.014 * ti * c * smooth(0.5, 0.9, ti), m[2] + (z - m[2]) * k - 0.034 * ti**2], 1))
    s.part.grid(lid(np.stack(g))[::-1], felt, "head", (0.01, 0.01, 0.99, 0.99), away=np.array([0, CHIN + 0.24, HEAD_Z - 0.01]))
    # The band, plaited of three cords, and the feather stuck behind it.
    n = 96
    f = np.linspace(0, TAU, n + 1)[:-1]
    x, y, z = seat(f, 0.004)
    base = np.stack([x, y + 0.016, z], 1)
    o = unit(np.stack([np.sin(f), f * 0, np.cos(f)], 1))
    for k, stuff in enumerate((MOSS, MOSS, CREAM)):
        w = f * 11 + k * TAU / 3
        s.part.tube(base + np.array([0, 1.0, 0]) * (0.0085 * np.sin(w))[:, None] + o * (0.0045 * np.sin(2 * w) + 0.004)[:, None], 0.0072, s.plain(stuff), "head", sides=6, up=np.vstack([o, o[:1]]), loop=True)
    feather(s)


def feather(s):
    x, y, z = (float(v) for v in seat(np.array(62 * D), 0.010))
    root = np.array([x, y + 0.006, z])
    way = spline(root + np.array([[0, 0, 0], [0.020, 0.060, -0.055], [0.052, 0.118, -0.135], [0.098, 0.140, -0.235]]), 15)
    t = np.linspace(0, 1, 15)
    along = unit(np.gradient(way, axis=0))
    side = unit(np.cross(along, unit(np.array([1.0, 0.15, 0.25]))))
    w = np.interp(t, [0, 0.10, 0.16, 0.45, 0.8, 1], [0.003, 0.004, 0.020, 0.033, 0.026, 0.002])
    u = np.linspace(-1, 1, 7)
    q = way[:, None] + side[:, None] * (u[None] * w[:, None])[..., None] - np.array([1.0, 0, 0]) * (0.010 * (u[None] ** 2) * (w[:, None] / 0.03))[..., None]
    p = s.patch(120, 420, MOSS)
    tone(p, [[(0.5, 0), (1, 0), (1, 1), (0.5, 1)]], (0.78, 0.78, 0.80))
    p.poly([(0, 0.80), (0.5, 0.86), (1, 0.80), (1, 1), (0, 1)], CREAM)
    pen(p, [[(0.5, v + 0.05), (0.25, v + 0.02), (0.02, v - 0.03)] for v in (0.35, 0.55, 0.72)] + [[(0.5, v + 0.05), (0.75, v + 0.02), (0.98, v - 0.03)] for v in (0.30, 0.48, 0.66)], 5, (0.55, 0.50, 0.50))
    p.line([(0.5, 0), (0.5, 0.97)], 0.05, HORN)
    relief.plume(p, [(-1, 0.42), (1, 0.60)], 26)
    s.part.sheet(q, 0.003, p, "head", away=way.mean(0) - np.array([1.0, 0, 0]))


# --- what she carries ----------------------------------------------------------------------------------------------------


def quiver(s, hide=HIDE, strapping=STRAP, plumes=CREAM, tip=RUST, band=MOSS):
    """At her right hip, a little behind, hung from the belt by two straps; seven arrows."""
    at, f = on_torso(-108 * D, 0.915, 0.098)
    way = unit(np.array([-0.16, 1.0, 0.30]))
    side = unit(np.cross(way, [0, 0, 1.0]))
    top = np.cross(side, way)
    low, high = at - way * 0.255, at + way * 0.060
    near = lambda v: {"hips": np.full(len(v), 0.85), "rightUpperLeg": np.full(len(v), 0.15)}
    t = np.linspace(1, 0, 11)
    line = low + (high - low) * t[:, None]
    r = curve([0, 0.05, 0.5, 0.95, 1], [0.026, 0.034, 0.040, 0.047, 0.049])(t)
    a = np.linspace(0, TAU, 19)
    circle = top * np.cos(a)[:, None] + side * np.sin(a)[:, None]
    p = s.patch(300, 380, hide)
    weave(p, 6, 0.03)
    tone(p, [wedge(0.3, 0.1, 0.26, 0.95, 0.14), wedge(0.75, 0.2, 0.7, 0.9, 0.12)], WARM)
    relief.creased(p, [[(0.10, 0.36), (0.28, 0.41), (0.42, 0.37)], [(0.55, 0.58), (0.74, 0.63), (0.92, 0.57)], [(0.12, 0.76), (0.30, 0.72), (0.44, 0.77)]], 9, 1.3, 0.68)
    # A strip in its owner's colour under the rim, and the seam it was sewn together with.
    relief.strapped(p, [(0.145, 0.195)], band, 1.0)
    relief.darned(p, (0.50, 0.24), (0.50, 0.92), CREAM, 11, 0.030, 0.012)
    p.rect(0, 0, 1, 0.10, STRAP).rect(0, 0.93, 1, 1, strapping)
    stitches(p, [(0, 0.075), (0.5, 0.075), (1, 0.075)], CREAM, 0.008, 22)
    s.part.sheet(line[:, None] + circle[None] * r[:, None, None], 0.006, p, near, away=line, lining_patch=s.plain("#241815"), closed=True)
    s.part.blob(low, (0.026, 0.026, 0.012), s.plain(strapping), near, axes=np.array([side, top, way]), n=6)
    strap = s.plain(strapping)
    for lift, dz in ((0.030, 0.045), (-0.075, -0.050)):
        ringed = at + way * lift + circle[:-1] * 0.049
        s.band(ringed, circle[:-1], 0.016, 0.004, strap, near, loop=True)
        hook = on_torso(-108 * D - dz * 5, 1.000, 0.040)[0]
        foot = at + way * lift + unit(hook - at - way * lift) * 0.047
        s.part.tube([foot, (foot + hook) / 2 + f[2] * 0.004, hook], 0.0075, strap, near, sides=6, up=f[2], flat=0.45)
    shaft, plume = s.plain("#8d7250"), s.patch(60, 120, plumes)
    pen(plume, [[(0.1, k), (0.5, k + 0.08), (0.9, k)] for k in (0.15, 0.4, 0.65)], 5, LINEN_INK)
    plume.rect(0, 0.80, 1, 1, tip)
    rng = np.random.default_rng(3)
    for k in range(7):
        b = k * TAU / 6
        d = (side * math.cos(b) + top * math.sin(b)) * (0.025 if k < 6 else 0)
        v = unit(way + d * 1.5 + side * rng.uniform(-0.03, 0.03))
        end = high + d + v * rng.uniform(0.105, 0.150)
        s.part.tube([high + d - way * 0.05, end], 0.0042, shaft, near, sides=5)
        for turn_ in (0.4 + k, 0.4 + k + math.pi / 2):
            o = (side * math.cos(turn_) + top * math.sin(turn_)) * 0.017
            m = end - v * (np.linspace(0, 1, 4)[:, None] * 0.070 + 0.006)
            w = np.array([0.5, 1, 1, 0.2])[:, None]
            s.part.sheet(np.stack([m - o * w, m, m + o * w], 1), 0.003, plume, near, away=end + np.cross(v, o) * 9)


def outfit():
    from pack import Entry

    s = Suit("outfit:rhosyn")
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.2))  # what is on her back hangs clear of the poncho
    # Soft boots without a heel, laced all the way up.
    legwear.tucked(s, TROUSERS, 0.370, loose=0.8, thread="#8a6a4c")
    legwear.each(s, legwear.footwear, HIDE, 0.365, off=0.010, sole="#2c1f1c", heel=0.006, peak=0.020, laces="#d2b98c", garters=(0.345,), strap=BOOT, cap=BOOT)
    shirt(s)
    first = len(s.part.chunks)
    bracer(s, HIDE, s.plain(IRON, "metal"), 2, lo=0.492, hi=0.600)
    # On the bow arm only.
    del s.part.chunks[first + (len(s.part.chunks) - first) // 2 :]
    quiver(s)
    cape(s)
    sling(s, 0.68, HIDE, "#3c2a20", s.plain(IRON, "metal"), "#c9b48c")
    cowl(s)
    m = len(s.part.chunks)
    hat(s)
    fit(s.part, m, "woman")
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------------


def on_poncho(a, y, off):
    """A place `off` over the poncho as it hangs, by angle in degrees and height."""
    q = unbuild(hung("rhosyn-poncho", (30, 121)))
    c = int(round((a + 180) / 360 * 120))
    p = np.array([np.interp(-y, -q[:, c, 1], q[:, c, k]) for k in range(3)])
    return np.array([p[0], y, p[2]]) + unit(p * [1, 0, 1]) * off


def hair():
    """Tied low behind, the tail brought forward over her left shoulder; a long lock before each ear, a short fringe under the hat."""
    h = Hair("hair:rhosyn", 7, ring=0.150, cap=0.78).cap(0.005, line=hairline).drawn(188, 7, lift=20)
    tie = np.array([0.018, CHIN + 0.034, -0.104])
    # Drawn back from the temples and down from under the hat to the tie.
    for m in (-1, 1):
        for i, (a, top, w) in enumerate(((66, 0.180, 0.024), (84, 0.185, 0.028), (106, 0.190, 0.030), (130, 0.190, 0.030), (156, 0.190, 0.028))):
            h.blade([scalp(m * a, top, 0.006), scalp(m * (a + (180 - a) * 0.22), top - 0.045, 0.014), scalp(m * (a + (180 - a) * 0.58), 0.085 + 0.02 * (i % 2), 0.015), tie + [m * 0.010, 0, 0.004]], w, raw=True, root=0.6, belly=0.45, tip=0.45, thick=0.24, cup=0.28, skin=(1, 0, 2, 3, 0)[i], fine=2.0, n=15, sides=8)
        h.blade([scalp(m * 118, 0.075, 0.004), scalp(m * 145, 0.052, 0.012), tie + [m * 0.008, -0.004, 0.002]], 0.020, raw=True, root=0.4, tip=0.4, thick=0.26, skin=3, n=10, sides=8)
    for i, (a, top) in enumerate(((74, 0.170), (-95, 0.172), (118, 0.176), (-143, 0.176))):
        m, a = (1 if a > 0 else -1), abs(a)
        h.blade([scalp(m * a, top, 0.014), scalp(m * (a + (180 - a) * 0.22), top - 0.045, 0.022), scalp(m * (a + (180 - a) * 0.58), 0.090, 0.023), tie + [m * 0.012, 0.002, 0.004]], 0.0105, raw=True, root=0.5, belly=0.45, tip=0.4, thick=0.4, cup=0.25, skin=(3, 1, 0, 3)[i], fine=2.0, n=15, sides=6)
    h.made.clear()
    # The tail: over her left shoulder and down on the breast.
    spine = spline([tie, tie + [0.030, -0.020, -0.020], [0.090, CHIN + 0.012, -0.075], [0.118, CHIN - 0.012, 0.0], on_poncho(46, CHIN - 0.090, 0.026), on_poncho(32, CHIN - 0.185, 0.022), on_poncho(28, CHIN - 0.285, 0.020)], 7)
    w = h.chain("tail", spine, stiff=7.0, gravity=0.3, drag=0.6, radius=0.01)
    fine = spline(spine, 24)
    whole, h.round = h.round, 0.25
    for k, (b, off, long, wd, skin) in enumerate(((0, 0, 1.0, 0.030, 0), (0.6, 0.016, 0.93, 0.024, 1), (2.2, 0.017, 0.84, 0.023, 2), (3.8, 0.016, 0.96, 0.022, 3), (5.2, 0.017, 0.76, 0.021, 1))):
        s = np.linspace(0, long, 24)
        way = np.stack([np.interp(s, np.linspace(0, 1, 24), fine[:, j]) for j in range(3)], 1)
        t = unit(np.gradient(way, axis=0))
        o1 = unit(np.cross(t, [0.0, 1.0, 0.25]))
        o2 = np.cross(o1, t)
        swell = off * np.interp(s, [0, 0.12, 0.5, 1], [0.35, 1, 1.15, 0.5 + 0.9 * (k % 2)])
        way = way + (o1 * math.cos(b) + o2 * math.sin(b)) * swell[:, None]
        h.blade(way, wd, raw=True, up=unit(way * [1, 0, 1] - [0.05, 0, 0]) + [0, 0.2, 0], weights=w, root=0.45, belly=0.42, tip=0.02, thick=0.42, cup=0.2, skin=skin, fine=1.5, n=24, straight=(0.42, 1.0), sides=8, past="woman")
    h.round = whole
    cord = h.part.atlas.patch(60, 60).fill((1, 200))
    a = np.linspace(0, TAU, 13)[:-1]
    u1, u2 = np.array([0.75, 0, 0.62]), np.array([0.2, 0.93, -0.25])
    for k in (0, 1):
        c = tie + np.array([0.008, -0.004, -0.004]) + np.array([0.008, -0.006, -0.006]) * k
        h.part.tube(c + np.cos(a)[:, None] * u1 * 0.020 + np.sin(a)[:, None] * u2 * 0.020, 0.0055, cord, "head", loop=True, up=(0.5, -0.4, -0.7), sides=6)
    # Before the ears one long lock each, and a short fringe that comes out from under the hat.
    for m, end in ((-1, -0.035), (1, -0.005)):
        h.blade([(m * 47, 0.196, 0.006), (m * 60, 0.150, 0.017), (m * 65, 0.090, 0.016), (m * 63, 0.030, 0.013), (m * 58, end, 0.018)], 0.0165, n=26, root=0.45, belly=0.35, thick=0.32, cup=0.3, skin=1, fine=1.4, past="woman")
        h.blade([(m * 54, 0.192, 0.006), (m * 70, 0.140, 0.016), (m * 74, 0.080, 0.019), (m * 72, end + 0.075, 0.022)], 0.0095, n=18, root=0.4, thick=0.35, skin=2, fine=1.4, sides=6)
    for a_, end, wd, bend, off, skin in ((-40, 0.122, 0.018, -9, 0.015, 0), (-24, 0.134, 0.015, -8, 0.015, 2), (-9, 0.142, 0.012, -7, 0.015, 1), (6, 0.146, 0.010, 6, 0.015, 3), (20, 0.138, 0.014, 8, 0.015, 1), (38, 0.124, 0.018, 10, 0.015, 0)):
        h.blade([(a_ * 0.7, 0.206, 0.006), (a_ * 0.92, 0.186, 0.014), (a_ + bend * 0.5, end + 0.020, 0.015), (a_ + bend * 1.4, end, off)], wd, n=16, root=0.5, belly=0.4, thick=0.26, cup=0.3, skin=skin, fine=1.4)
    h.points(most=0.031).loose([
        ([(-52, 0.176, 0.020), (-64, 0.120, 0.026), (-68, 0.060, 0.026), (-62, 0.004, 0.030)], 0.8),
        ([(54, 0.176, 0.020), (68, 0.116, 0.028), (72, 0.054, 0.030), (66, 0.006, 0.034)], 0.8),
        ([(-150, 0.054, 0.010), (-146, 0.026, 0.020), (-134, -0.002, 0.034)], 0.8),
    ], past="woman")
    return h
