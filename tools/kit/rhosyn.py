"""Rhosyn, marksman: a hunter from the wet hills, who sees everything and says little.

A tall bent hat with a feather, its brim short and turned up in front so that her eyes show from above; a rust poncho
with a long point before and behind, edged with a woven band; a low tail of hair over one shoulder. The quiver hangs
from the belt at her right. `poncho` is its cloth, made as it lies over hanging arms, with its folds.
"""

import math

import numpy as np

import legwear
import planes
import relief
from body import CHIN, HEAD_Z, hand, on_torso, sleeve, torso, trunk
from boneclothes import closed, middle_of
from drawn import blur, pen, tone, under, wedge
from locks import Locks
from mesh import TAU, curve, smooth, spline, unit
from planes import U
from outfits import D, LEATHER_DARK, Suit, bracer, ease, sling, stitches, weave

RUST, RUST_DARK, MOSS, CREAM, OCHRE = "#7e4630", "#5f352b", "#59613c", "#b9a88c", "#a2773f"
FELT, FELT_DARK, SHIRT, HORN = "#5c4636", "#46342b", "#b3a68e", "#cdbb95"
HIDE, STRAP, TROUSERS, BOOT, IRON = "#6a4733", "#452f26", "#453a38", "#4a3630", "#8d99a3"
WARM, INK = (0.72, 0.66, 0.72), (0.46, 0.36, 0.38)
LINEN_SHADE, LINEN_INK = (0.78, 0.72, 0.74), (0.55, 0.45, 0.45)
SKIN = 2
LEG, UP = 1.035, 0.95 * 0.035


# --- her build: lean and long-legged, a narrow face ---------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.46, y)[..., None]
    return np.array([0.985, 1, 1.0]) * (1 - k) + k


def unbuild(p):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1]
    p[..., 1] = np.where(y < 0.95 * LEG, y / LEG, y - UP)
    return p / _wide(p[..., 1])


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


EAR = np.array([0.0905, CHIN + 0.0880, -0.0100])
JAW = planes.under_chin(planes.keen, runs_out=42, ends=(84, 40), high=0.0190)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, build, bare = planes.wearer(planes.keen, _wide, LEG, UP, hairline, breast=1.425)


# --- what falls -------------------------------------------------------------------------------------------


def long_(a):
    """How far down the poncho reaches: to the elbows at the sides, a point before (a little to her left) and behind."""
    turn_ = lambda c: np.hypot((a - c + math.pi) % TAU - math.pi, 0.16) - 0.10  # a round point
    return 0.410 + 0.32 * np.clip(1 - turn_(0.16) / 1.35, 0, 1) ** 1.05 + 0.42 * np.clip(1 - turn_(math.pi - 0.10) / 1.35, 0, 1) ** 1.05


# Her poncho, made as it lies over arms that hang straight down. How far down the cloth, then how far out and how high,
# over the shoulders, before and behind.
OVER_ARM = [(0, 0.064, 1.430), (0.04, 0.104, 1.424), (0.09, 0.154, 1.408), (0.13, 0.194, 1.380), (0.17, 0.216, 1.342), (0.25, 0.228, 1.264), (0.36, 0.238, 1.155), (0.80, 0.262, 0.715)]
BEFORE = [(0, 0.066, 1.426), (0.04, 0.098, 1.402), (0.09, 0.124, 1.360), (0.15, 0.140, 1.302), (0.25, 0.142, 1.202), (0.40, 0.136, 1.052), (0.90, 0.146, 0.552)]
BEHIND = [(0, 0.070, 1.430), (0.04, 0.100, 1.404), (0.09, 0.128, 1.362), (0.16, 0.144, 1.294), (0.30, 0.146, 1.154), (0.45, 0.150, 1.004), (0.95, 0.176, 0.505)]
# Its large folds: (round her in degrees, how far down), how deep, how wide. From the shoulders they fall to the points
# before and behind, over the arms they gather at the elbows. No two are alike, and few of them reach the collar.
FALLS = [
    ([(-15, 0.13), (-10, 0.50), (-3, 1.25)], 0.024, 0.024),
    ([(7, 0.06), (9, 0.48), (17, 1.25)], 0.028, 0.026),
    ([(-27, 0.12), (-30, 0.45), (-24, 1.25)], 0.026, 0.027),
    ([(41, 0.13), (40, 0.45), (46, 1.25)], 0.024, 0.028),
    ([(-52, 0.22), (-50, 0.55), (-57, 1.25)], 0.022, 0.026),
    ([(66, 0.34), (70, 0.66), (68, 1.25)], 0.022, 0.027),
    ([(-78, 0.40), (-76, 0.70), (-82, 1.25)], 0.021, 0.026),
    ([(93, 0.42), (97, 0.74), (95, 1.25)], 0.020, 0.025),
    ([(-104, 0.38), (-108, 0.70), (-104, 1.25)], 0.022, 0.027),
    ([(119, 0.24), (122, 0.60), (118, 1.25)], 0.023, 0.028),
    ([(-131, 0.18), (-133, 0.55), (-128, 1.25)], 0.024, 0.028),
    ([(146, 0.14), (150, 0.50), (146, 1.25)], 0.024, 0.028),
    ([(-158, 0.22), (-160, 0.58), (-163, 1.25)], 0.024, 0.027),
    ([(171, 0.36), (174, 0.68), (172, 1.25)], 0.020, 0.024),
]


def poncho(rows=32, cols=145):
    """The cloth with its folds, and without."""
    a, t = np.meshgrid(np.linspace(-math.pi, math.pi, cols), np.linspace(0, 1, rows) ** 0.92)
    d = (long_(a) + 0.040) * t
    side, front, back = (curve([k[0] for k in w], [k[1:] for k in w])(d) for w in (OVER_ARM, BEFORE, BEHIND))
    ahead = np.where((np.cos(a) > 0)[..., None], front, back)
    k = np.abs(np.cos(a)) ** 1.6
    q = np.stack([side[..., 0] * np.sin(a), side[..., 1] * (1 - k) + ahead[..., 1] * k, ahead[..., 0] * np.cos(a) - 0.012], -1)
    # Round her the cloth is measured, not the angle: over the arms the folds lie as far apart as before and behind.
    out = unit(q * [1, 0, 1] + [0, 0, 0.012])
    deep = relief.creases(np.degrees(a), t, FALLS, 0.62)
    # A fold is as much a ridge as a valley.
    folded = q - out * (1.5 * deep - 0.006 * smooth(0.1, 0.5, t))[..., None]
    # Where the cloth goes in, its hem comes up: that is what one sees of a fold from the front.
    folded[..., 1] += 1.5 * deep * t**3
    folded[:, -1], q[:, -1] = folded[:, 0], q[:, 0]
    return folded, q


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
    off, _, whole = metres(q, 30)
    # Straight down from its own place on the hem: the nearest one jumps where the hem turns, and the zigzag tears there.
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[-1], axis=0), axis=1))])
    along = np.broadcast_to(run, off.shape)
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
    lines = ((MOSS, inside(d - up - 0.024, 0.0045)), (CREAM, inside(d - up - 0.038, 0.0030) * dash), (RUST_DARK, inside(d - up - 0.085, 0.0130)), (RUST_DARK, inside(d - up - 0.112, 0.0035)), (OCHRE, inside(d - up - 0.085, 0.0022)), (MOSS, inside(d - up - 0.200, 0.0090)), (CREAM, inside(d - up - 0.200, 0.0028) * dash), (RUST_DARK, inside(d - up - 0.222, 0.0035)))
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
    s.wrap(0.925, 1.40, lambda a, t: 0.010 + 0.010 * smooth(0.78, 1.0, t) - 0.024 * smooth(0.52, 0.30, t) - 0.012 * smooth(0.5, 0.9, np.cos(a)) * smooth(0.55, 0.40, t), p, rows=18, cols=45, thick=0.004)
    b = s.patch(700, 80, HIDE)
    b.shade(lambda u, v: 1.08 - 0.2 * v).rect(0, 0, 1, 0.09, LEATHER_DARK).rect(0, 0.91, 1, 1, LEATHER_DARK)
    relief.tooled(b, HORN, 0.12, 80)
    # Before her the belt goes under the shirt: there the poncho hides it, and it would come through when she bends.
    ends = [on_torso(c, 1.005 - 0.012 * math.sin(c), 0.018 - 0.055 * float(smooth(74, 54, min(c, TAU - c) / D))) for c in np.linspace(52, 308, 36) * D]
    s.band([q for q, _ in ends], [f[2] for _, f in ends], 0.050, 0.008, b, trunk)
    m = s.part.mark()
    skin = s.patch(200, 200, (SKIN, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(420, 460, SHIRT)
    weave(p, 24, 0.012)
    tone(p, [wedge(0.34, 0.90, 0.28, 0.45, 0.10), wedge(0.66, 0.90, 0.72, 0.50, 0.12)], LINEN_SHADE)
    relief.creased(p, [[(0.33, 0.90), (0.31, 0.72), (0.27, 0.54)], [(0.68, 0.90), (0.70, 0.76), (0.74, 0.58)], [(0.30, 0.70), (0.48, 0.74), (0.68, 0.69)]], 8, 1.1, 0.66)
    x = np.concatenate([np.linspace(0.153, 0.34, 7), np.linspace(0.36, 0.448, 7)])
    sleeve(s.part, x, np.interp(x, [0.153, 0.30, 0.41, 0.448], [-0.004, 0.002, 0.026, 0.016]), p, push=lambda a, xx: 0.003 * np.cos(7 * a + 1) * smooth(0.36, 0.43, xx), drop=0.008 * smooth(0.34, 0.44, x))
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
    return smooth(28, 74, a) * smooth(178, 100, a) * smooth(0.085, 0.165, np.abs(p[:, 0])) * (1 - points)


def WAY(s):
    """How the poncho behind her arms gives way, and what lies on it with it."""
    return lambda hold: s.gives_way(hold, 95, bow=(0.06, 0.14), takes=0.6, hem=(0.78, 1.08, 0.3))


def cape(s):
    q, fell = poncho()
    # Clear of the belt, before and behind.
    a, r_ = np.arctan2(q[..., 0], q[..., 2] + 0.01), np.hypot(q[..., 0], q[..., 2] + 0.01)
    body_ = torso(a, np.clip(q[..., 1], 0.86, 1.40), 0.016 + (0.024 + 0.014 * smooth(0.6, 0.9, np.cos(a))) * smooth(1.12, 1.06, q[..., 1]))
    least = np.hypot(body_[..., 0], body_[..., 2] + 0.01) * smooth(0.84, 0.92, q[..., 1]) * smooth(1.30, 1.18, q[..., 1])
    grown = blur(np.maximum(r_, least), 1.0, 0)
    grown[:4] = r_[:4]
    q = q + unit(q * [1, 0, 1] + [0, 0, 0.01]) * np.maximum(grown - r_, 0)[..., None]
    # On her left it is thrown up over the arm that holds the bow.
    k = covers(q.reshape(-1, 3)).reshape(q.shape[:2]) * smooth(0.05, 0.2, q[..., 0])
    q[..., 1] += 0.34 * k * np.maximum(1.16 - q[..., 1], 0)
    p = s.patch(1536, 700, RUST)
    weave(p, 5, 0.016)
    # The ink lies in the folds, along the deeper part of each.
    relief.creased(p, [[((c + 180) / 360, v) for c, v in spline(np.array(way) * [1 / 60, 1], 13)[2:11] * [60, 1]] for way, _, _ in FALLS], 9, 0.0, 0.68)
    # Behind her right shoulder it was torn on a thorn, and before on the left.
    relief.mended(p, [(0.060, 0.19), (0.104, 0.17), (0.108, 0.31), (0.064, 0.33)], "#8d6145", CREAM, 0.42)
    relief.darned(p, (0.585, 0.40), (0.600, 0.52), CREAM, 6, 0.0055, 0.0022)
    woven(p, fell)
    names = [s.cloth_over(n, FOLD) for n in SHARES[1:]]
    lie = s.drops(1.0, 0.085, (0.875, 0.13), (0.875, -0.14), 0.70, 54)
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
        down = smooth(1.15, 0.97, v[:, 1])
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
    s.part.sheet(q, 0.008, p, WAY(s)(near), away=middle_of(q), lining_patch=s.plain("#6e4231"), closed=True)
    # Light has to see the folds, so their directions are hardly evened out.
    ease(s, first, 0.06)
    return q


def cowl(s):
    """The neck of the poncho: a thick roll, open in front, one end over the other."""
    p = s.patch(620, 150, RUST)
    tone(p, [[(0, 0.60), (0.3, 0.50), (0.6, 0.62), (1, 0.52), (1, 1), (0, 1)]], WARM)
    relief.creased(p, [[(0.05, 0.38), (0.35, 0.30), (0.6, 0.42)], [(0.45, 0.62), (0.7, 0.52), (0.95, 0.60)]], 8, 1.1, 0.66)
    # Knitted on: ribs that run round it lengthwise, the upper edge bound with moss.
    p.emboss(lambda u, v: 1.1 * np.abs(np.sin(u * 62 * math.pi)) - 0.6)
    p.shade(lambda u, v: 1 - 0.16 * smooth(0.42, 0.0, np.abs(np.sin(u * 62 * math.pi))))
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
    """Where the hat sits: a ring round the hair that rises to the front."""
    a = np.asarray(a, float)
    h = 32.6 + 4.6 * np.cos(a)
    q = planes.keen().surface(a, h * U, plain=True)
    out = 5.2 * U + grow
    return q[..., 0] + out * np.sin(a), q[..., 1], q[..., 2] + out * np.cos(a)


def hat(s):
    a = np.linspace(-180, 180, 61) * D
    c = np.cos(a)
    felt = s.patch(900, 260, FELT)
    weave(felt, 9, 0.02)
    tone(felt, [wedge(0.62, 0.95, 0.66, 0.05, 0.05), wedge(0.40, 0.92, 0.36, 0.2, 0.04)], WARM)
    relief.creased(felt, [[(0.18, 0.95), (0.21, 0.6), (0.19, 0.25)], [(0.47, 0.85), (0.44, 0.55), (0.46, 0.2)], [(0.80, 0.9), (0.77, 0.6), (0.79, 0.3)]], 10, 1.3, 0.7)
    relief.dents(felt, [(0.30, 0.45, 0.05), (0.68, 0.55, 0.06), (0.88, 0.35, 0.045)], 1.6)
    # The brim: short and turned up before the face, wide at the sides, long and low behind.
    wide = 0.074 + 0.030 * (1 - c) / 2 + 0.010 * np.sin(a) ** 2 - 0.034 * np.exp(-((a / 0.80) ** 2))
    rise = 0.050 * np.exp(-((a / 0.95) ** 2)) - 0.040 * smooth(0.0, 1.0, -c) + 0.006 * np.sin(3 * a + 0.8) + 0.006 * np.sin(a)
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
        m = np.array([0, CHIN + 32.6 * U + h, planes.EAR])
        pinch = 1 - 0.30 * smooth(0.45, 0.95, ti) * ahead * np.abs(np.sin(a))
        g.append(np.stack([m[0] + x * k * pinch + 0.016 * ti**2, y * k + (CHIN + 32.6 * U) * (1 - k) + h + 0.014 * ti * c * smooth(0.5, 0.9, ti), m[2] + (z - m[2]) * k - 0.034 * ti**2], 1))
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


def quiver(s, hide=HIDE, strapping=STRAP, plumes=CREAM, tip=RUST, band=MOSS, belt=(0.975, 1.015, 0.030), out=0.098, stand=(0.105, 0.150)):
    """At her right hip, a little behind, hung from the belt by two straps; seven arrows, which `stand` that far out of it."""
    at, f = on_torso(-108 * D, 0.915, out)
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
        # Each strap goes up over the belt (`belt`: its lower edge, its upper one, how far it stands off) and in behind it.
        turn = -108 * D - dz * 5
        low_, high_, off = belt
        over = [on_torso(turn, y, o)[0] for y, o in ((low_ - 0.004, off + 0.004), ((low_ + high_) / 2, off + 0.007), (high_ - 0.002, off + 0.006), (high_ + 0.005, off - 0.002), (high_ - 0.004, off - 0.010))]
        foot = at + way * lift + unit(over[0] - at - way * lift) * 0.048
        path = np.array([foot, *over])
        s.band(path, np.vstack([np.repeat(f[2][None], 4, 0), [unit(f[2] + [0, 1.5, 0])], [[0, 1.0, 0]]]), 0.017, 0.004, strap, near)
    shaft, plume = s.plain("#8d7250"), s.patch(60, 120, plumes)
    pen(plume, [[(0.1, k), (0.5, k + 0.08), (0.9, k)] for k in (0.15, 0.4, 0.65)], 5, LINEN_INK)
    plume.rect(0, 0.80, 1, 1, tip)
    rng = np.random.default_rng(3)
    for k in range(7):
        b = k * TAU / 6
        d = (side * math.cos(b) + top * math.sin(b)) * (0.025 if k < 6 else 0)
        v = unit(way + d * 1.5 + side * rng.uniform(-0.03, 0.03))
        end = high + d + v * rng.uniform(*stand)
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
    quiver(s, out=0.076)
    cape(s)
    sling(s, 0.68, HIDE, "#3c2a20", s.plain(IRON, "metal"), "#c9b48c", gives=35, sewn=True)
    cowl(s)
    hat(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------------


def on_poncho(a, y, off):
    """A place `off` over the poncho as it hangs, by angle in degrees and height."""
    q = poncho()[1]
    c = int(round((a + 180) / 360 * (q.shape[1] - 1)))
    p = np.array([np.interp(-y, -q[:, c, 1], q[:, c, k]) for k in range(3)])
    return np.array([p[0], y, p[2]]) + unit(p * [1, 0, 1]) * off


def hair():
    """
    What the hat leaves to be seen: a fringe parted on her right and swept across the brow, a pair of long locks before each ear, broad
    ones drawn back behind the ears to a cord at the nape, and from there a heavy tail over her left shoulder.
    """
    h = Locks("hair:rhosyn", planes.keen(), 7, base=196)
    tie = h.skin(172, 5.6, 3.6)[0]
    # The scalp under all of it, down to the nape.
    ground = h.picture(60, 60, base=150)
    aa, k = np.meshgrid(np.linspace(-180, 180, 49), np.linspace(0, 1, 11))
    edge = np.interp(np.abs(aa), [0, 50, 70, 86, 100, 118, 140, 180], [33, 31, 27, 23, 15, 7, 4.6, 3.4])
    h.part.grid(h.skin(aa, 41.6 * (1 - k) + edge * k, 1.5 - 1.1 * (k > 0.99))[0], ground, "head", away=(0, CHIN + 0.12, 0.0))
    h._light(h.part.chunks[-1])
    # Drawn back to the cord. Broad and quiet; each lies on the one below it.
    for a, h0, h1, wide, lines, off in ((104, 17, 8.0, 3.4, 1, 1.4), (168, 24, 12.5, 4.6, 2, 3.0), (142, 25, 12.0, 4.4, 2, 3.6), (118, 25, 12.0, 4.2, 2, 4.0), (97, 25.5, 14.5, 3.8, 2, 4.2)):
        for m in (-1, 1):
            u = h.rng.uniform(-0.6, 0.6)
            h.lock([(a * 0.9, 41, 1.5), (a * 0.96, 34, off + 0.4), (a, h0 + u, off + 1.2), (a + (176 - a) * 0.45, h1 + 3 + u, off + 1.3), (a + (177 - a) * 0.80, 8.4, off + 0.8), (178, 4.6, off + 0.4)], wide, h.painted(wide, lines, (0.42, 0.045) if a in (118, 142) else None, 0.0 if a == 104 else 0.7), m, belly=0.55, root=0.75, tip=2.2)
    # Two thin ones that got away, over the ear and at the nape.
    h.lock([(120, 40, 2), (124, 33, 4.8), (132, 24, 6.4), (146, 16, 7.0), (150, 9, 6.6), (143, 3.2, 8.4)], 1.5, h.painted(1.5, 1), -1, belly=0.5)
    # Before the ears: a long one that ends under the jaw, and a shorter one on its front edge. On her left both are longer.
    for m in (-1, 1):
        d = 0.0 if m < 0 else -2.6
        h.lock([(74, 41, 1.6), (79, 34, 4.4), (82, 27, 5.2), (84, 18, 5.2), (84, 8, 5.0), (77, 0, 4.4), (68, -6.2 + d, 5.2)], 2.5, h.painted(2.5, 2, (0.46, 0.045), 0.6), m, belly=0.42, rows=18)
        h.lock([(64, 41, 1.6), (68, 34, 4.8), (73, 27, 5.7), (78, 19, 5.9), (79, 11, 5.4), (71, 4.6 + d * 0.6, 4.2)], 1.5, h.painted(1.5, 1), m, belly=0.45, cols=5)
    # The fringe: from a parting over her right eye three broad locks sweep to her left, two to her right, none as long as the next.
    for path, wide, lines, light, how in [
        ([(-6, 41, 1.7), (-11.5, 36, 3.9), (-14.0, 30.5, 4.9), (-15.6, 25, 4.8), (-16.6, 20.0, 4.3)], 2.6, 1, None, {}),
        ([(-5, 41, 1.7), (-8.4, 36, 3.8), (-10.6, 30.5, 4.7), (-13.0, 25.6, 4.5), (-15.4, 21.9, 4.0)], 2.9, 2, (0.52, 0.05), {}),
        ([(6, 41, 1.7), (9.0, 36, 3.9), (12.0, 30.5, 4.9), (14.6, 24.4, 4.8), (16.2, 18.4, 4.2)], 3.4, 2, None, {}),
        ([(-1, 41, 1.8), (0.4, 36, 3.7), (3.6, 30.5, 4.6), (8.2, 25.4, 4.6), (13.2, 21.6, 4.1)], 3.6, 2, (0.52, 0.05), {}),
        ([(-4, 41, 1.8), (-5.2, 36, 3.8), (-3.6, 30.5, 4.7), (0.2, 25.8, 4.3), (5.6, 22.6, 3.6)], 3.2, 2, None, dict(belly=0.42)),
        ([(-5, 41, 1.7), (-7.0, 36, 3.9), (-7.6, 31.0, 4.7), (-7.0, 27.0, 4.2), (-4.8, 23.6, 3.4)], 1.7, 1, None, {}),
    ]:
        h.lock(path, wide, h.painted(wide, lines, light), front=True, **how)
    # The tail: over her left shoulder and down on the breast.
    spine = spline([tie, tie + [0.030, -0.022, -0.022], [0.090, CHIN + 0.008, -0.075], [0.118, CHIN - 0.012, 0.0], on_poncho(46, CHIN - 0.090, 0.030), on_poncho(32, CHIN - 0.185, 0.026), on_poncho(28, CHIN - 0.300, 0.020)], 7)
    w = h.chain("tail", spine, stiff=7.0, gravity=0.3, drag=0.6, radius=0.01)
    fine = spline(spine, 24)
    for b, off, long, wd, lines, light in ((0, 0.0, 1.0, 0.027, 2, None), (2.4, 0.016, 0.84, 0.020, 1, None), (3.5, 0.017, 0.95, 0.021, 2, (0.34, 0.05)), (0.3, 0.017, 0.91, 0.022, 2, (0.30, 0.05)), (1.3, 0.018, 0.77, 0.018, 1, None), (5.3, 0.018, 0.70, 0.019, 1, (0.34, 0.05)), (4.4, 0.020, 0.88, 0.016, 1, None)):
        s = np.linspace(0, long, 24)
        way = np.stack([np.interp(s, np.linspace(0, 1, 24), fine[:, j]) for j in range(3)], 1)
        t = unit(np.gradient(way, axis=0))
        o1 = unit(np.cross(t, [0.0, 1.0, 0.25]))
        o2 = np.cross(o1, t)
        swell = off * np.interp(s, [0, 0.12, 0.5, 1], [0.30, 0.95, 1.25, 0.6 + 1.0 * (lines % 2)])
        way = way + (o1 * math.cos(b) + o2 * math.sin(b)) * swell[:, None]
        h.skins = [h.painted(2.8, lines, light, 0.8)]
        h.blade(way, wd, raw=True, up=unit(way * [1, 0, 1] - [0.05, 0, 0]) + [0, 0.2, 0], weights=w, root=0.55, belly=0.40, tip=0.02, thick=0.62, cup=0.2, fine=1.6, n=24, straight=(0, 1), sides=9)
    cord = h.part.atlas.patch(60, 60).fill("#cf9f3a")  # not the trim, which changes with her work
    a = np.linspace(0, TAU, 13)[:-1]
    t = unit(spine[1] - spine[0])
    u1 = unit(np.cross(t, [0, 1.0, 0]))
    u2 = np.cross(u1, t)
    for k in range(3):
        c = tie + t * (0.006 + 0.010 * k)
        h.part.tube(c + np.cos(a)[:, None] * u1 * 0.021 + np.sin(a)[:, None] * u2 * 0.021, 0.0055, cord, "head", loop=True, up=t, sides=6)
    return h
