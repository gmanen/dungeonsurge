"""Orwen, fire mage: his own fire has had a bite of everything he wears, and it does not trouble him.

Lean, broad in the shoulders, in a long charcoal coat with a high collar. Its orange lining shows at the collar and
where the coat stands open; the hem and both sleeves are burnt off, linen is wound round his forearms. Dark brown vest,
ash grey shirt, red brown hair that stands up like a flame, a beard kept short.
"""

import math

import numpy as np

import relief
from body import CHIN, HEAD_Z, angles, hand, head_point, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from heads import head
from mesh import curve, smooth, spline
from outfits import D, Suit, boots, legs, sling, stitches, weave

COAT, COAT_DARK, EMBER = "#53515a", "#3b3941", "#b85c28"
VEST, VEST_DARK, SHIRT, BRASS = "#59392b", "#3d2820", "#a2978a", "#b58843"
LINEN, BELT, TROUSERS, BOOT, CUFF = "#c2b69e", "#2e2625", "#37353c", "#46332a", "#65483a"
SINGED, BURNT = "#3a2f2f", "#1f1a1d"
SHADE, INK = (0.70, 0.68, 0.78), (0.42, 0.40, 0.48)
WARM, WARM_INK = (0.72, 0.66, 0.68), (0.46, 0.36, 0.36)
WAIST = 1.030
LEG = 1.035
UP = 0.95 * (LEG - 1)


# --- his build: lean, square shoulders, a long angular jaw --------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.065 * smooth(1.10, 1.32, y)[..., None]
    return (np.array([1.0, 1, 1.0]) + chest * np.array([1, 0, 0.5])) * (1 - k) + k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "lean")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.174, 0.174, 0.169, 0.155, 0.136, 0.117, 0.109, 0.07, 0.035, 0.028])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.34)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- shirt, vest, belt ----------------------------------------------------------------------------------------------


def shirt(s):
    p = s.patch(400, 200, SHIRT)
    weave(p, 3, 0.014)
    tone(p, [[(0.40, 0), (0.60, 0), (0.62, 0.30), (0.38, 0.30)]], WARM)
    # Open at the neck, two buttons down.
    s.wrap(1.15, lambda a: 1.412 - 0.064 * np.clip(1 - np.abs(a) / 19, 0, 1), 0.007, p, rows=12, cols=61, span=(-90, 90))
    q = s.patch(300, 100, SHIRT)
    weave(q, 4, 0.014)
    relief.creased(q, [[(0.0, 0.86), (0.5, 0.80), (1.0, 0.86)]], 7, 1.1, 0.66)
    s.collar(q, 1.392, 1.440, 0.068, 0.062, gap=24, thick=0.005, flare=0.006, point=0.006)


def vest(s):
    p = s.patch(900, 480, VEST)
    weave(p, 7, 0.022)
    tone(p, [wedge(0.36, 0.98, 0.31, 0.42, 0.045), wedge(0.64, 0.98, 0.69, 0.46, 0.05)], WARM)
    relief.creased(p, [[(0.37, 0.96), (0.36, 0.75), (0.32, 0.52)], [(0.63, 0.96), (0.64, 0.78), (0.68, 0.55)], [(0.512, 0.0), (0.513, 0.5), (0.512, 1.0)]], 9, 1.1, 0.66)
    # Two darts, sewn, and the holes that sparks have left, his own work.
    for u, v0 in ((0.400, 0.34), (0.602, 0.34)):
        relief.creased(p, [[(u, v0), (u + 0.003, 0.65), (u, 0.99)]], 8, 1.1, 0.66)
        stitches(p, [(u + 0.010, v0 + 0.03), (u + 0.013, 0.65), (u + 0.010, 0.98)], "#a3714c", 0.0032, 20)
    for u, v, r in ((0.448, 0.60, 0.0062), (0.462, 0.655, 0.0036), (0.436, 0.70, 0.0044), (0.571, 0.45, 0.0040)):
        p.dot(u, v, r * 1.7, SINGED).dot(u, v, r, BURNT)
    p.rect(0, 0, 1, 0.035, VEST_DARK)
    hi = lambda a: 1.394 - 0.138 * np.clip(1 - np.abs(a) / 30, 0, 1)
    # It ends in two points below the belt.
    lo = lambda a: 0.962 - 0.036 * np.exp(-(((np.abs(a) - 17) / 12) ** 2)) + 0.022 * np.exp(-((a / 7) ** 2))
    s.wrap(lo, hi, lambda a, t: 0.016 + 0.004 * smooth(0.75, 1, t), p, rows=20, cols=81, thick=0.006, lining=s.plain(VEST_DARK), span=(-120, 120))
    brass = s.plain(BRASS, "metal")
    for y in (1.105, 1.155, 1.205, 1.250):
        at, f = on_torso(2.5 * D, y, 0.017)
        s.knob(at, f, 0.0078, brass, trunk, deep=0.5)
    b = s.patch(700, 60, BELT)
    relief.tooled(b, "#6a5148", 0.14, 70)
    s.belt(WAIST - 0.004, 0.042, 0.007, 0.024, b)
    at, f = on_torso(0, WAIST - 0.004, 0.032)
    s.buckle(at, f, 0.024, 0.026, s.plain("#a3a5ab", "metal"), trunk, 0.0042)
    # Tinder and flint.
    s.pouch(-37, WAIST - 0.040, 0.026, (0.034, 0.038, 0.019), s.plain(CUFF), brass)


# --- the coat ---------------------------------------------------------------------------------------------------------


def burnt(p, v0, seed, n):
    """Tongues of brown and black from the lower edge upwards, up to about `v0`."""
    for colour, reach, k in ((SINGED, 1.0, 0), (BURNT, 0.62, 1)):
        rng = np.random.default_rng(seed + k)
        u = np.linspace(-0.02, 1.02, n)
        high = (1 - v0) * reach * np.where(np.arange(n) % 2, 1.0, 0.45) * rng.uniform(0.7, 1.2, n)
        p.poly([(-0.02, 1.01), *[(float(a), 1 - float(b)) for a, b in zip(u, high)], (1.02, 1.01)], colour)


def torn(u, seed, n, deep):
    """How much is burnt off along an edge, 0 to `deep`: notches of all sizes, steep on one side."""
    rng = np.random.default_rng(seed)
    at = (np.arange(n) + rng.uniform(0.2, 0.8, n)) / n
    out = 0 * u
    for a, w, d in zip(at, rng.uniform(0.5, 1.1, n) / n, rng.uniform(0.25, 1, n)):
        g = (u - a) / w
        out = np.maximum(out, deep * d * np.clip(1 - np.where(g > 0, g * 1.9, -g), 0, 1))
    return out


def coat(s):
    inside = s.plain(EMBER)
    p = s.patch(900, 460, COAT)
    weave(p, 21, 0.018)
    tone(p, [wedge(0.20, 0.45, 0.16, 1.0, 0.05), wedge(0.80, 0.45, 0.84, 1.0, 0.05), wedge(0.5, 0.35, 0.5, 1.0, 0.05, 0.02)], SHADE)
    relief.creased(p, [[(0.19, 0.55), (0.17, 0.8), (0.175, 1)], [(0.81, 0.55), (0.83, 0.8), (0.825, 1)], [(0.5, 0.03), (0.502, 0.5), (0.5, 1)], [(0.30, 0.02), (0.36, 0.30), (0.40, 1)], [(0.70, 0.02), (0.64, 0.30), (0.60, 1)]], 8, 1.1, 0.66)
    # The seams of the back are sewn with the lining's thread; one shoulder is patched with what was left of a boot.
    for way in ([(0.312, 0.06), (0.370, 0.32), (0.410, 0.98)], [(0.712, 0.06), (0.652, 0.32), (0.612, 0.98)]):
        stitches(p, way, EMBER, 0.0032, 26)
    relief.mended(p, [(0.252, 0.13), (0.345, 0.10), (0.332, 0.33), (0.265, 0.34)], CUFF, EMBER, 0.6)
    p.rect(0, 0, 0.018, 1, COAT_DARK).rect(0.982, 0, 1, 1, COAT_DARK)
    s.wrap(WAIST - 0.03, 1.402, lambda a, t: 0.026 + 0.006 * smooth(0.6, 1, t), p, rows=14, cols=49, span=(34, 326), thick=0.007, lining=inside)
    # The front edges are turned back from the collar to the belt, orange outwards.
    for m in (-1, 1):
        t = np.linspace(0, 1, 12)
        y = 1.392 - 0.325 * t
        wide = 24 * smooth(0, 0.22, t) * smooth(1.0, 0.35, t) + 3
        k = np.linspace(0, 1, 6)
        rows = np.stack([[on_torso(m * (35 + w * ki) * D, yi - 0.012 * ki, 0.038 + 0.005 * math.sin(ki * math.pi) - 0.003 * ki)[0] for ki in k] for yi, w in zip(y, wide)])
        q = s.patch(200, 420, EMBER)
        weave(q, 23, 0.018)
        tone(q, [wedge(0.95, 0.10, 0.30, 0.75, 0.16)], WARM)
        q.rect(0.92, 0, 1, 1, COAT_DARK)
        s.part.sheet(rows, 0.005, q, trunk, away=np.stack([t * 0, y, t * 0], 1), lining_patch=s.plain(COAT_DARK))
    # Two fronts and a back, open from the hips down at both sides.
    tail(s, 26, 128, 0.625, 5, (-0.35, 0.35), inside)
    tail(s, -128, -26, 0.615, 6, (-0.40, 0.30), inside)
    tail(s, 118, 242, 0.655, 7, (-0.55, 0.0, 0.55), inside)


def tail(s, lo, hi, long, seed, folds, inside):
    a = np.linspace(lo, hi, 61)
    t = np.linspace(0, 1, 18)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    back = lo > 90
    off = 0.024 if back else 0.031
    d = long * tt - torn((k + 1) / 2, seed, 7, 0.085) * smooth(0.55, 1, tt)
    half = curve([0, 0.08, 0.16, 0.7], [0.144, 0.166, 0.170, 0.172])(d) + off + 0.135 * d
    front = curve([0, 0.08, 0.16, 0.7], [0.094, 0.110, 0.116, 0.118])(d) + off + 0.150 * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + off + 0.270 * d
    lift = 0
    for f in folds:
        lift = lift - 0.026 * smooth(0.05, 0.9, tt) * np.exp(-(((k - f - 0.05 * tt) / 0.13) ** 2))
    # The free edges stand away, so that the lining is seen.
    lift = lift + 0.030 * tt**1.5 * np.abs(k) ** 4
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    q = np.stack([x, WAIST + 0.006 - d, z], -1)
    p = s.patch(620, 860, COAT)
    weave(p, seed, 0.018)
    f01 = [(f + 1) / 2 for f in folds]
    tone(p, [wedge(f + 0.015, 0.03, f + 0.035, 1.0, 0.085) for f in f01] + [under(0.07, 0.010, 3)], SHADE)
    relief.creased(p, [[(f, 0.04), (f + 0.005, 0.5), (f + 0.02, 0.90)] for f in f01], 10, 1.1, 0.66)
    for u in (0.055, 0.945):
        relief.creased(p, [[(u, 0.0), (u, 0.5), (u, 0.92)]], 7, 1.1, 0.70)
        stitches(p, [(u - 0.022 * (1 if u < 0.5 else -1), 0.02), (u - 0.022 * (1 if u < 0.5 else -1), 0.5), (u - 0.022 * (1 if u < 0.5 else -1), 0.90)], EMBER, 0.0045, 44)
    if lo == 26:
        relief.mended(p, [(0.30, 0.30), (0.46, 0.285), (0.475, 0.43), (0.31, 0.44)], COAT_DARK, EMBER, 0.75)
    if back:
        relief.darned(p, (0.62, 0.42), (0.655, 0.56), EMBER, 8, 0.018, 0.0045)
    burnt(p, 0.86, seed, 23)
    lin = s.patch(300, 420, EMBER)
    weave(lin, seed + 1, 0.018)
    tone(lin, [wedge(0.35, 0.1, 0.30, 1, 0.12), wedge(0.72, 0.2, 0.75, 1, 0.12)], WARM)
    # Beside a raised knee a sliver of it turns outward (`lined` in outfits.py): there it is dark.
    for side in (-90, 90, 270):
        if lo - 20 < side < hi + 20:
            u = (side - lo) / (hi - lo)
            lin.rect(max(u - 0.17, 0), 0.30, min(u + 0.17, 1), 0.72, COAT)
    burnt(lin, 0.92, seed + 3, 17)
    s.part.sheet(q, 0.008, p, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lin)


def collar(s):
    """High and stiff, open before, its points standing out: orange inside."""
    b, k = np.meshgrid(np.linspace(36, 324, 49), np.linspace(0, 1, 8))
    near = np.minimum(b, 360 - b)
    tip = np.exp(-(((near - 44) / 20) ** 2))
    r = 0.072 + (0.044 + 0.034 * tip) * k**0.9
    y = 1.384 + 0.020 * smooth(100, 180, near) + (0.092 + 0.022 * tip) * k - 0.012 * smooth(48, 36, near) * k
    x, z = ring(b * D, r * 1.08, r * 0.98, r * 1.04, 2.0)
    p = s.patch(700, 220, COAT)
    weave(p, 9, 0.018)
    relief.creased(p, [[(u, 0.15), (u + (u - 0.5) * 0.03, 0.85)] for u in (0.16, 0.34, 0.66, 0.84)], 8, 1.1, 0.66)
    lin = s.patch(700, 220, EMBER)
    weave(lin, 10, 0.018)
    tone(lin, [[(0, 0), (1, 0), (1, 0.42), (0.5, 0.52), (0, 0.42)]], WARM)
    p.rect(0, 0.93, 1, 1, COAT_DARK)
    lin.rect(0, 0.94, 1, 1, COAT_DARK)
    hold = lambda q: {"chest": 0 * q[:, 0] + 0.85, "neck": 0 * q[:, 0] + 0.15}
    s.part.sheet(np.stack([x, y, z - 0.014 - 0.010 * k * smooth(110, 180, near)], -1), 0.006, p, hold, away=np.stack([k[:, 0] * 0, y.mean(1), k[:, 0] * 0 - 0.014], 1), lining_patch=lin)


def arms(s):
    """The sleeves are burnt off below the elbow; strips of linen are wound round what is under them."""
    m = s.part.mark()
    skin = s.patch(260, 260, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 12), 0.001, skin, cap=False)
    g = s.patch(360, 360, LINEN)
    weave(g, 32, 0.03)
    for k in range(6):
        v = 0.02 + 0.165 * k
        tone(g, [[(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.12), (1, v + 0.17), (0.5, v + 0.075), (0, v + 0.15)]], (0.78, 0.72, 0.72))
        pen(g, [[(0, v + 0.10), (0.5, v + 0.03), (1, v + 0.12)]], 6, (0.50, 0.42, 0.42))
    x = np.array([0.470, 0.472, 0.49, 0.51, 0.53, 0.55, 0.57, 0.59, 0.602, 0.604])
    sleeve(s.part, x, [0.001, 0.006, 0.0085, 0.0065, 0.0085, 0.0065, 0.0085, 0.0065, 0.007, 0.001], g, cap=False)
    # A loose end.
    p = s.patch(480, 520, COAT)
    weave(p, 24, 0.018)
    tone(p, [wedge(0.32, 0.30, 0.25, 0.70, 0.12), [(0.15, 0.62), (0.5, 0.68), (0.85, 0.61), (0.5, 0.75)], wedge(0.70, 0.55, 0.74, 0.95, 0.10)], SHADE)
    relief.creased(p, [[(0.22, 0.63), (0.45, 0.68), (0.70, 0.64)], [(0.30, 0.55), (0.42, 0.60), (0.56, 0.60)], [(0.70, 0.6), (0.73, 0.75), (0.75, 0.90)]], 9, 1.1, 0.66)
    burnt(p, 0.84, 11, 15)
    x = np.concatenate([np.linspace(0.148, 0.32, 9), np.linspace(0.335, 0.438, 9)])
    first = len(s.part.chunks)
    cols = 41
    q = sleeve(s.part, x, np.interp(x, [0.148, 0.24, 0.33, 0.40, 0.438], [0.020, 0.022, 0.020, 0.025, 0.029]), p, cols=cols, push=lambda a, xx: 0.0035 * np.sin(xx * 70 + 2 * np.cos(a)) * smooth(0.26, 0.32, xx) * smooth(0.43, 0.39, xx))
    # The end is notched: the last rows are drawn back, then closed towards the arm, orange inside.
    a = angles(cols)
    u = (a + math.pi) / (2 * math.pi)
    off = torn(u, 31, 6, 0.055)
    ch = s.part.chunks[first]
    pts = np.asarray(ch[0]).reshape(-1, cols, 3)
    pts[..., 0] -= off[None] * smooth(0.36, 0.438, pts[..., 0])
    ch[0] = pts.reshape(np.asarray(ch[0]).shape)
    end = pts[-1]
    mid = np.stack([end[:, 0], end[:, 0] * 0 + end[:, 1].mean(), end[:, 0] * 0 + end[:, 2].mean()], -1)
    rows = np.stack([end, mid + (end - mid) * 0.90 - [0.001, 0, 0], mid + (end - mid) * 0.84 - [0.03, 0, 0], mid + (end - mid) * 0.60 - [0.06, 0, 0]])
    lin = s.patch(200, 80, EMBER)
    lin.rect(0, 0, 1, 0.35, BURNT)
    from body import arm

    s.part.grid(rows, lin, arm, away=rows.mean(1))
    c = s.part.chunks[-1]
    c[1] = -np.asarray(c[1])
    c[3] = np.asarray(c[3])[:, ::-1]
    s.part.mirror(m)


def lower(s):
    relief.worn_trousers(legs(s, TROUSERS, puff=0.004, low=0.16))
    p = boots(s, BOOT, top=0.440, wide=0.004, sole="#271c19", rows=20, cuff=CUFF, cuff_drop=0.055)
    relief.creased(p, [[(0.25, 0.48), (0.5, 0.54), (0.75, 0.47)], [(0.28, 0.60), (0.5, 0.65), (0.72, 0.59)]], 9, 1.2, 0.66)


def outfit():
    from pack import Entry

    s = Suit("outfit:orwen")
    s.low = s.drops(WAIST, 0.090, (0.66, 0.16), (0.66, -0.18), 0.40, 60, shins=(0, 45))
    lower(s)
    shirt(s)
    vest(s)
    coat(s)
    sling(s, 0.72, CUFF, VEST_DARK, s.plain(BRASS, "metal"), EMBER, top=1.402, bend=0.0)
    collar(s)
    arms(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and beard ------------------------------------------------------------------------------------------------------


def hair():
    """Cropped at the sides; on top it goes up and back from the brow in pointed tongues, the foremost the highest."""
    h = Hair("hair:orwen", 9, ring=0.205, cap=0.78).cap(0.007, line=hairline).drawn(184, 8, lift=26).roots(hairline, 196)
    how = dict(root=0.55, belly=0.42, thick=0.34, cup=0.28, fine=1.5, n=16, sides=8)
    for i, a in enumerate(np.linspace(112, 248, 9)):
        h.blade([(a, 0.125, 0.005), (a, 0.098, 0.011), (a - 4, 0.066, 0.010), (a - 8, 0.034 + 0.010 * (i % 2), 0.014)], 0.023, skin=3, **how)
    for i, a in enumerate(np.linspace(96, 264, 8)):
        h.blade([(a * 0.9 + 18, 0.205, 0.006), (a, 0.170, 0.015), (a + (4 if a < 180 else -4), 0.132, 0.016), (a + (14 if a < 180 else -14), 0.094 + 0.014 * (i % 2), 0.024)], 0.034, skin=(3, 2, 3, 0)[i % 4], **how)
    for m in (-1, 1):
        h.blade([(m * 54, 0.196, 0.005), (m * 66, 0.160, 0.011), (m * 72, 0.112, 0.010), (m * 72, 0.062, 0.007)], 0.0165, skin=3, **how)
        for a0, a1, end, w, skin in ((50, 96, 0.196, 0.030, 2), (58, 112, 0.168, 0.030, 1), (66, 122, 0.140, 0.026, 3)):
            h.blade([(m * a0, end + 0.012, 0.006), (m * (a0 * 0.6 + a1 * 0.4), end + 0.012, 0.019), (m * a1, end, 0.026), (m * (a1 + 20), end + 0.006, 0.046)], w, skin=skin, **how)
    # The back of the crown, its ends lifted.
    for a, end, off, w, skin in ((-150, 0.168, 0.050, 0.036, 2), (-116, 0.180, 0.052, 0.035, 0), (116, 0.176, 0.050, 0.035, 1), (150, 0.170, 0.050, 0.036, 0), (180, 0.160, 0.052, 0.036, 2)):
        h.blade([(a, 0.2366, 0.002), (a, 0.228, 0.020), (a, 0.204, 0.032), (a + 5, end, off)], w, skin=skin, **{**how, "root": 0.4})
    # The top, row after row from behind: every tongue leans back at the root and flicks forward or aside at its end.
    for x, z, dx, dz, rise, w, skin in (
        (-0.046, -0.050, -0.030, -0.050, 0.030, 0.032, 2),
        (0.046, -0.050, 0.026, -0.052, 0.028, 0.032, 0),
        (0.000, -0.044, 0.006, -0.060, 0.038, 0.034, 1),
        (-0.058, -0.004, -0.040, -0.036, 0.040, 0.031, 0),
        (0.058, -0.004, 0.036, -0.038, 0.036, 0.031, 2),
        (-0.022, 0.000, -0.014, -0.046, 0.054, 0.034, 2),
        (0.026, 0.002, 0.020, -0.046, 0.050, 0.034, 0),
        (-0.050, 0.040, -0.034, -0.026, 0.050, 0.030, 1),
        (0.052, 0.036, 0.030, -0.030, 0.044, 0.029, 1),
        (0.004, 0.036, -0.018, -0.036, 0.066, 0.034, 0),
    ):
        a0 = np.array([x, CHIN + 0.224 - 1.7 * (x * x + z * z), z])
        d = np.array([dx, 0, dz])
        h.blade([a0, a0 + d * 0.30 + [0, rise * 0.55, 0.004], a0 + d * 0.80 + [0, rise * 0.95, 0], a0 + d * 1.45 + [0, rise * 1.25, 0]], w, raw=True, up=[dx * 4, 0.6, 1.0], skin=skin, **{**how, "belly": 0.40, "root": 0.6})
    # From the brow up: tongues of unequal height that rise off the hairline, lean apart and flick at the end.
    for a, lean, high, w, skin, back in ((-57, -20, 0.236, 0.0170, 1, 0.010), (-43, -16, 0.262, 0.0205, 2, 0.004), (-31, -12, 0.250, 0.0165, 3, 0.017), (-19, -4, 0.284, 0.0215, 0, 0.007), (-6, 6, 0.264, 0.0165, 1, 0.020), (5, 16, 0.300, 0.0225, 2, 0.003), (18, 14, 0.268, 0.0165, 0, 0.018), (29, 24, 0.288, 0.0205, 1, 0.009), (42, 20, 0.256, 0.0170, 3, 0.019), (54, 22, 0.244, 0.0175, 2, 0.006)):
        low = float(hairline(abs(a)))
        h.blade([(a, low + back, 0.001), (a, low + back + 0.016, 0.022), (a + lean * 0.4, 0.5 * low + 0.5 * high, 0.036), (a + lean, high - 0.004, 0.034), (a + lean * 1.7, high + 0.016, 0.020)], w, skin=skin, **{**how, "n": 20, "root": 0.10, "belly": 0.36})
    # Three that have escaped, and fall over the brow.
    for pts, w, skin in (([(-14, 0.196, 0.020), (-22, 0.204, 0.044), (-36, 0.172, 0.042), (-42, 0.132, 0.032)], 0.0150, 1), ([(-26, 0.190, 0.018), (-36, 0.190, 0.040), (-50, 0.156, 0.038), (-54, 0.122, 0.028)], 0.0130, 0), ([(20, 0.196, 0.020), (28, 0.200, 0.040), (39, 0.176, 0.038), (43, 0.146, 0.030)], 0.0110, 2)):
        h.blade(pts, w, skin=skin, **{**how, "thick": 0.4, "sides": 6})
    beard(h)
    h.points().loose([
        ([(6, 0.196, 0.034), (12, 0.222, 0.050), (24, 0.206, 0.056), (30, 0.170, 0.046)], 0.8),
        ([(-100, 0.190, 0.030), (-112, 0.180, 0.048), (-126, 0.150, 0.062)], 0.8),
        ([(104, 0.186, 0.030), (116, 0.176, 0.048), (130, 0.148, 0.062)], 0.8),
        ([(176, 0.090, 0.018), (178, 0.056, 0.028), (168, 0.026, 0.044)], 0.8),
    ], past="lean")
    return h


def beard(h):
    """Kept short: a thin edge along the jaw that grows into a small beard on the chin."""
    at = lambda a, y, out: head_point(np.asarray(a, float) * D, y, out)
    a = np.linspace(-88, 88, 47)
    far = np.abs(a)
    top = np.interp(far, [0, 9, 17, 28, 44, 62, 78, 88], [0.0235, 0.0245, 0.0275, 0.0275, 0.0245, 0.032, 0.053, 0.082])
    low = np.interp(far, [0, 44, 66, 80, 88], [-0.004, -0.003, 0.003, 0.021, 0.050])
    aa, t = np.meshgrid(a, np.linspace(0, 1, 7))
    p = h.part.atlas.patch(420, 90).fill((0, 184))
    tone(p, [[(0, 0.6), (0.5, 0.5), (1, 0.6), (1, 1), (0, 1)]], (0.80,) * 3)
    pen(p, [[(u, 0.25), (u + (0.5 - u) * 0.06, 0.95)] for u in np.linspace(0.06, 0.94, 15)], 4, (0.62,) * 3)
    edge = np.minimum(t, 1 - t) * 2
    h.part.grid(at(aa, top[None] * (1 - t) + low[None] * t, 0.0008 + 0.0034 * np.minimum(edge * 2, 1)), p, "head", away=(0, CHIN + 0.05, 0))
    h.part.chunks[-1][5] = 0.3
    whole, h.round = h.round, 0.0
    how = dict(raw=True, n=13, belly=0.36, thick=0.42, cup=0.12, sides=7, straight=(0.48, 1.0), fine=1.35)
    # Behind, two that hold it together; before them pointed ones, no two of a length.
    for b, long, w, skin, off in ((-12, 0.012, 0.0125, 3, 0.0), (12, 0.010, 0.0125, 2, 0.0), (-23, 0.004, 0.0085, 1, 0.002), (23, 0.006, 0.0085, 0, 0.002), (-10, 0.015, 0.0090, 0, 0.004), (11, 0.018, 0.0085, 1, 0.004), (0, 0.024, 0.0090, 2, 0.005)):
        s_, c_ = math.sin(b * D), math.cos(b * D)
        h.blade([at(b, 0.021, 0.001), at(b, 0.009, 0.007 + off), [0.056 * s_, CHIN - 0.004, 0.010 + off + 0.084 * c_], [0.034 * s_ + 0.002, CHIN - 0.004 - long, 0.006 + 0.084 * c_]], w, skin=skin, root=0.45, **how)
    # From the jaw down into it, along the edge: what leads the thin line over into the point.
    for m in (-1, 1):
        for b0, y0, b1, y1, w, skin in ((58, 0.020, 20, -0.007, 0.0055, 1), (42, 0.013, 14, -0.013, 0.0060, 2 if m > 0 else 0)):
            h.blade([at(m * b0, y0, 0.001), at(m * (0.6 * b0 + 0.4 * b1), 0.4 * y0, 0.004), at(m * (0.25 * b0 + 0.75 * b1), 0.0, 0.007), [m * 0.062 * math.sin(b1 * D), CHIN + y1 * 0.9, 0.012 + 0.084 * math.cos(b1 * D)]], w, skin=skin, root=0.10, **how)
    h.round = whole
