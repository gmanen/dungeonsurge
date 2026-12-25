"""Veska, master at arms: she draws a line on the ground with her spear, and nobody crosses it.

Bronze scales, each as large as a palm, over a dark jade shirt; a sash of the same jade, knotted on the hip. Her hair
is short, swept over to the right, and cropped close on the left.
"""

import math

import numpy as np

import hale
import relief
from body import CHIN, HEAD_Z, on_torso, ring, sleeve, trunk
from drawn import tone, wedge
from hair import Hair
from heads import head
from mesh import METALS, TAU, curve, smooth, unit
from outfits import D, Suit, bare_hands, boots, legs, weave
from ysolt import loop

NECK = True
BRONZE, BRONZE_LOW, BRONZE_PALE, BRONZE_CUT = "#7c6447", "#64503a", "#a58c66", "#33281f"
BRONZE_EDGE = "#8f7856"
IRON = "#5c6066"
METALS.update((IRON, BRONZE_EDGE, "#8a7250", BRONZE, BRONZE_LOW, BRONZE_PALE))
JADE, JADE_DARK = "#54705f", "#3c5246"
HIDE, HIDE_DARK, TROUSERS, BOOT = "#523d2f", "#38291f", "#484a50", "#4a372c"
SHADE = (0.72, 0.76, 0.80)
BELT = 1.040
LEG, UP = 1.030, 0.95 * 0.030


# --- her build: broad shoulders, narrow hips ------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.10, 1.32, y)[..., None]
    waist = 0.055 * np.exp(-(((y - 1.105) / 0.055) ** 2))[..., None] - 0.030 * np.exp(-(((y - 0.96) / 0.06) ** 2))[..., None]
    return (np.array([1.04, 1, 1.03]) + chest * np.array([1, 0, 0.2]) - waist * np.array([1, 0, 0.6])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "woman")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        p[..., 0] *= 1 + 0.07 * np.exp(-(((y - 1.468) / 0.015) ** 2)) * smooth(-0.03, 0.04, p[..., 2]) * (y > 1.4465)
        p[..., 0] *= 1 + 0.07 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 64, 76, 90, 104, 118, 150, 180], [0.158, 0.158, 0.155, 0.147, 0.136, 0.122, 0.120, 0.080, 0.050, 0.036, 0.030])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.33)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- scales ---------------------------------------------------------------------------------------------------------------


def bronze_scales(s):
    """What scales are painted with: their own bronze, some a tone lower or paler, the edge worn. No light in it."""
    out = []
    for colour in (BRONZE, BRONZE_LOW, "#8a7250"):
        p = s.patch(64, 96, colour)
        p.rect(0, 0, 1, 0.42, BRONZE_EDGE)  # the bevel
        p.rect(0, 0, 1, 0.20, BRONZE_CUT)  # the cut edge
        p.emboss(lambda u, v: u * 0)  # so that the shader takes them for beaten metal
        out.append(p)
    return out


def vest(s):
    q = s.patch(500, 260, JADE)
    weave(q, 3, 0.02)
    s.wrap(1.10, 1.405, 0.006, q, rows=10, cols=41)
    edge = lambda a: 1.372 - 0.030 * np.exp(-((a / 34) ** 2)) - 0.030 * np.exp(-(((np.abs(a) - 90) / 32) ** 2))
    bow = lambda a, t: 0.015 + 0.016 * np.exp(-((a / 66) ** 2)) * np.exp(-(((t - 0.62) / 0.34) ** 2))
    g = s.wrap(BELT - 0.01, edge, bow, s.plain(BRONZE_CUT), rows=22, cols=73, thick=0.008, lining=s.plain(HIDE_DARK))
    relief.scales(s.part, relief.Surface(g), 18, 7, s.bronze, trunk, seed=4, loop=True, other=[(2, 10, s.iron), (3, 10, s.iron), (4, 6, s.iron)])
    top = g[0] if g[0, :, 1].mean() > g[-1, :, 1].mean() else g[-1]
    s.rim(top + unit(top * [1, 0, 1]) * 0.006, 0.0085, s.plain(HIDE), trunk)


def collar(s):
    """The jade shirt's collar, close to the throat; outside it one of bronze that stands open in front."""
    c = s.patch(420, 130, JADE)
    weave(c, 5, 0.02)
    relief.creased(c, [[(0.1, 0.45), (0.4, 0.52), (0.6, 0.50)], [(0.5, 0.70), (0.7, 0.74), (0.95, 0.66)]], 7, 1.1, 0.66)
    s.collar(c, 1.376, 1.452, 0.084, 0.076, gap=0, thick=0.008, flare=0.004)
    p = s.patch(900, 170, BRONZE)
    relief.engraved(p, [[(0.02, 0.24), (0.98, 0.24)], [(0.02, 0.76), (0.98, 0.76)]], 0.007)
    g = s.collar(p, 1.372, 1.450, 0.108, 0.106, gap=52, thick=0.007, flare=0.020, lining=s.plain(BRONZE_CUT))
    s.rim(g[0], 0.0042, s.plain(BRONZE_PALE, "metal"), trunk, loop=False)


def arms(s):
    m = s.part.mark()
    p = s.patch(460, 520, JADE)
    weave(p, 7, 0.02)
    tone(p, [wedge(0.33, 0.12, 0.27, 0.60, 0.13), wedge(0.68, 0.25, 0.74, 0.72, 0.12), [(0.14, 0.62), (0.5, 0.69), (0.86, 0.61), (0.5, 0.77)]], SHADE)
    relief.creased(p, [[(0.24, 0.63), (0.46, 0.68), (0.72, 0.63)], [(0.30, 0.54), (0.46, 0.575), (0.62, 0.55)], [(0.30, 0.16), (0.27, 0.34), (0.29, 0.48)]], 8, 1.1, 0.66)
    x = np.linspace(0.142, 0.500, 24)
    off = np.interp(x, [0.142, 0.20, 0.27, 0.36, 0.42, 0.46, 0.50], [0.002, 0.010, 0.016, 0.018, 0.026, 0.024, 0.008])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.004 * np.sin(xx * 105 + 1.8 * np.cos(a)) * smooth(0.30, 0.37, xx), drop=0.008 * smooth(0.3, 0.44, x))
    s.part.mirror(m)
    bare_hands(s)
    hale.forearms(s, BRONZE, BRONZE_PALE)


def shoulders(s):
    def bronze(w, h):
        p = s.patch(w, h, BRONZE)
        tall = 0.045 * w / h
        relief.engraved(p, [[(0.045, tall), (0.045, 1 - tall * 1.6), (0.955, 1 - tall * 1.6), (0.955, tall)]], 6 / w)
        # Between two cut lines, two strands that wind round each other.
        top, low = 1 - tall * 5.4, 1 - tall * 2.2
        x = np.linspace(0.05, 0.95, 320)
        relief.engraved(p, [[(0.05, top), (0.95, top)]], 6 / w)
        for m in (1, -1):
            relief.engraved(p, [list(zip(x, (top + low) / 2 + m * (low - top) * 0.27 * np.sin(x * TAU * 6)))], 10 / w, 1.5, 0.66)
        return p

    m = s.part.mark()
    p = bronze(820, 520)
    rng = np.random.default_rng(3)
    relief.dents(p, [(rng.uniform(0.1, 0.9), rng.uniform(0.08, 0.6), rng.uniform(0.020, 0.032)) for _ in range(8)], 1.3)
    points, centre = hale.plate(s, p, 0.132, -24, 82, 68, flare=0.20, point=12, seed=1.0, off=(0.0, -0.014, 0.0), edge=BRONZE_PALE)
    hale.rivets(s, points, centre, ((2, 2), (2, 22)))
    s.part.mirror(m)


# --- the sash and what hangs under it ---------------------------------------------------------------------------------------


def hang(s, lo, hi, long, off, p, folds=(), deep=0.012, flare=0.135, lining=HIDE_DARK, slant=0.0, cut=0.0, cols=None):
    a, t = np.linspace(lo, hi, cols or max(9, int((hi - lo) / 3))), np.linspace(0, 1, 13)
    aa, tt = np.meshgrid(a, t)
    k = (aa - lo) / (hi - lo) * 2 - 1
    d = long * tt * (1 + slant * k) - cut * tt**4 * (1 - np.abs(k))
    half = curve([0, 0.08, 0.16, 0.7], [0.146, 0.166, 0.172, 0.174])(d) + off + flare * d
    ahead = curve([0, 0.08, 0.16, 0.7], [0.096, 0.112, 0.118, 0.120])(d) + off + flare * d
    rear = curve([0, 0.08, 0.16, 0.7], [0.098, 0.120, 0.126, 0.126])(d) + off + (flare + 0.03) * d
    lift = 0
    for f in folds:
        lift = lift - deep * smooth(0.02, 0.8, tt) * np.exp(-(((k - f - 0.04 * tt) / 0.14) ** 2))
    x, z = ring(aa * D, half + lift, ahead + lift, rear + lift, 2.15)
    g = np.stack([x, BELT + 0.004 - d, z], -1)
    s.part.sheet(g, 0.007, p, s.low, away=np.stack([t * 0, BELT - d.mean(1), t * 0], 1), lining_patch=s.plain(lining))
    return g


def skirts(s):
    for m in (1, -1):
        lo, hi = sorted((19 * m, 176 * m))
        p = s.patch(300, 200, BRONZE_CUT)
        g = hang(s, lo, hi, 0.310, 0.020, p, folds=(-0.35 * m, 0.30 * m), deep=0.008, flare=0.15, cols=53)
        relief.scales(s.part, relief.Surface(g, (0, 0.9, 0)), 9, 6, s.bronze, s.low, seed=5 + m)
        # A strip of hide down each open edge, as thick as a finger.
        for k in (0, -1):
            edge = g[:, k] + unit(g[:, k] * [1, 0, 1]) * 0.010
            s.part.tube(edge, 0.0085, s.plain(HIDE), s.low, sides=7)


def jade(s, w, h, seed, folds):
    p = s.patch(w, h, JADE)
    weave(p, seed, 0.02)
    tone(p, [wedge(f + 0.02, 0.0, f + 0.05, 1.0, 0.13) for f in folds], SHADE)
    relief.creased(p, [[(f, 0.03), (f + 0.01, 0.5), (f + 0.03, 0.95)] for f in folds], 8, 1.1, 0.66)
    if seed == 11:
        relief.mended(p, [(0.62, 0.66), (0.80, 0.68), (0.78, 0.86), (0.60, 0.83)], JADE_DARK, BRONZE_PALE)
    p.rect(0, 0.965, 1, 1, JADE_DARK)
    return p


def sash(s):
    hang(s, -27, 25, 0.400, 0.045, jade(s, 420, 560, 11, (0.34, 0.52, 0.70)), folds=(-0.32, 0.05, 0.40), deep=0.014, flare=0.14, lining=JADE_DARK, slant=0.06)
    b = s.patch(1100, 130, JADE)
    weave(b, 12, 0.02)
    tone(b, [[(0, 0.78), (0.5, 0.72), (1, 0.80), (1, 1), (0, 1)], [(0.30, 0.30), (0.42, 0.42), (0.60, 0.38), (0.44, 0.52)]], SHADE)
    relief.creased(b, [[(0.02, 0.35), (0.25, 0.30), (0.44, 0.55)], [(0.10, 0.70), (0.30, 0.62), (0.45, 0.60)], [(0.47, 0.50), (0.65, 0.34), (0.98, 0.40)], [(0.48, 0.62), (0.72, 0.72), (0.95, 0.66)]], 8, 1.1, 0.66)
    s.belt(BELT + 0.012, 0.092, 0.016, 0.043, b)
    # The knot on her right hip, two ends below it.
    q = s.plain(JADE)
    hang(s, -47, -27, 0.300, 0.054, jade(s, 160, 420, 14, (0.45,)), folds=(0.0,), deep=0.010, flare=0.17, lining=JADE_DARK, slant=-0.10, cut=0.04)
    hang(s, -37, -18, 0.440, 0.062, jade(s, 160, 560, 13, (0.50,)), folds=(0.1,), deep=0.010, flare=0.15, lining=JADE_DARK, slant=0.10, cut=0.05)
    at, f = on_torso(-33 * D, BELT + 0.006, 0.069)
    s.part.blob(at, (0.027, 0.032, 0.018), q, trunk, axes=f, n=10)
    s.part.blob(at + f[0] * 0.024 - f[1] * 0.004, (0.018, 0.026, 0.014), s.plain(JADE_DARK), trunk, axes=f, n=8)


def outfit():
    from pack import Entry

    s = Suit("outfit:veska")
    s.bronze = bronze_scales(s)
    s.iron = s.patch(64, 96, IRON)  # what a smith on the road had instead
    s.iron.rect(0, 0, 1, 0.42, "#777c82").rect(0, 0, 1, 0.20, BRONZE_CUT)
    s.iron.emboss(lambda u, v: u * 0)
    s.low = s.drops(BELT, 0.090, (0.74, 0.17), (0.78, -0.18), 0.66, 74)
    legs(s, TROUSERS, puff=0.014, low=0.14)
    p = boots(s, BOOT, top=0.430, wide=0.010, sole="#241b17", rows=22)
    p.rect(0, 0, 1, 0.05, HIDE_DARK)
    lace = []
    for k in range(7):
        v = 0.09 + 0.062 * k
        lace += [[(0.445, v), (0.555, v + 0.052)], [(0.555, v), (0.445, v + 0.052)]]
    for q in lace:
        p.line(q, 0.013, HIDE_DARK)
    relief.creased(p, [[(0.25, 0.56), (0.5, 0.61), (0.75, 0.55)]], 8, 1.1, 0.66)
    vest(s)
    collar(s)
    arms(s)
    shoulders(s)
    skirts(s)
    sash(s)
    loop(s, (0.0, 1.223, -0.240), 0.5, 0.034, (0.0, 1.223, -0.110), HIDE, HIDE_DARK)
    s.bones["cloaked"] = ("chest", (0, 1.25, -0.235))
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Cropped on the left and behind; from the crown it is thrown over to the right in broad, sharp blades."""
    h = Hair("hair:veska", 9, ring=0.180, cap=0.78).cap(0.005, line=hairline).drawn(186, 8, lift=26)
    how = dict(root=0.55, belly=0.40, thick=0.34, cup=0.25, fine=1.2, n=24, sides=8)
    # The mane, from a parting high on the left: the hindmost first, then forward.
    for i, (a0, a1, low, w) in enumerate(((-210, -160, 0.112, 0.034), (-232, -138, 0.104, 0.036), (100, -112, 0.098, 0.036), (74, -90, 0.100, 0.034), (52, -70, 0.090, 0.030))):
        h.blade([(a0 * 0.35 if a0 > 0 else a0, 0.222, 0.006), (a1 * 0.45 if a0 > 0 else -182, 0.232, 0.030), (a1 * 0.85 if a0 > 0 else a1 - 12, 0.202, 0.036), (a1, 0.152, 0.030), (a1 + 6, low, 0.040)], w, skin=(0, 1, 2, 0, 1)[i], **how)
    # In front: over the brow to the right, the longest past the outer corner of the eye.
    h.blade([(28, 0.206, 0.006), (4, 0.224, 0.040), (-26, 0.206, 0.046), (-52, 0.152, 0.034), (-63, 0.092, 0.030), (-64, 0.040, 0.036)], 0.028, skin=0, **{**how, "n": 28})
    h.blade([(26, 0.200, 0.006), (4, 0.212, 0.036), (-20, 0.192, 0.040), (-42, 0.142, 0.028), (-49, 0.098, 0.027)], 0.0200, skin=1, **how)
    h.blade([(24, 0.196, 0.005), (6, 0.202, 0.030), (-12, 0.180, 0.032), (-28, 0.140, 0.022)], 0.0150, skin=2, **how)
    h.blade([(26, 0.194, 0.005), (14, 0.192, 0.024), (4, 0.172, 0.026), (-5, 0.146, 0.020)], 0.0110, skin=0, **how)
    # Short hairs along the brow and the cropped temple, so that the hair does not end in a line.
    short = dict(skins=(2, 3, 1))
    h.wisps([(12, 0.030, 0.0085), (21, 0.020, 0.0075), (30, 0.030, 0.0085), (40, 0.018, 0.0070), (50, 0.034, 0.0085), (60, 0.020, 0.0070), (70, 0.028, 0.0075), (80, 0.018, 0.0065)], hairline, lean=-9, **short)
    h.wisps([(a, 0.020 + 0.016 * (i % 2), 0.0085 + 0.0015 * (i % 3)) for i, a in enumerate((104, 115, 126, 137, 149, 161, 173, -175, -163, -151, -139, -127, -116, -105))], hairline, lean=5, **short)
    # The cropped side is short hair combed back in three rows, not one dark plain.
    for i, (a, low, turn, long, w) in enumerate((
        (52, 0.172, 26, 0.040, 0.0130), (70, 0.176, 26, 0.044, 0.0140), (90, 0.180, 24, 0.046, 0.0145), (112, 0.182, 22, 0.050, 0.0145), (136, 0.182, 18, 0.052, 0.0140),
        (62, 0.146, 22, 0.030, 0.0110), (80, 0.144, 22, 0.036, 0.0125), (100, 0.142, 20, 0.044, 0.0130), (122, 0.140, 18, 0.050, 0.0130), (146, 0.136, 14, 0.050, 0.0130),
        (108, 0.106, 12, 0.036, 0.0110), (128, 0.100, 12, 0.042, 0.0115), (150, 0.096, 10, 0.040, 0.0115),
    )):
        h.blade([(a, low + 0.012, 0.004), (a + turn * 0.4, low, 0.0115), (a + turn * 0.8, low - long * 0.55, 0.0125), (a + turn, low - long, 0.0090)], w, skin=(0, 3, 1, 2, 1, 0, 2)[i % 7], root=0.35, belly=0.40, thick=0.30, cup=0.22, fine=1.5, n=10, sides=5)
        h.made.pop()
    # Tips that stand up along the parting.
    for i, (x, z, dx, dy) in enumerate(((0.040, 0.050, 0.020, 0.030), (0.044, 0.016, 0.026, 0.034), (0.040, -0.022, 0.020, 0.030), (0.030, -0.062, 0.006, 0.020))):
        h.blade([[x + 0.014, CHIN + 0.212, z], [x - 0.004, CHIN + 0.238, z - 0.002], [x - 0.050, CHIN + 0.256, z - 0.008], [x - 0.100 - dx, CHIN + 0.236 + dy, z - 0.022]], 0.026, raw=True, up=[0.5, 1.0, 0], skin=(1, 0, 2, 1)[i], **{**how, "n": 16})
    # Behind, down to the nape.
    for i, (a, end) in enumerate(((-172, 0.052), (-150, 0.060), (-192, 0.076))):
        h.blade([(a, 0.226, 0.010), (a, 0.170, 0.026), (a + 3, 0.112, 0.024), (a + 5, end, 0.020)], 0.030, skin=(2, 0, 1)[i], **{**how, "n": 18})
    # Narrower ones over the joins of the mane.
    for a, turn, low, w, skin in ((-150, 8, 0.110, 0.0120, 3), (-126, 8, 0.090, 0.0125, 1), (-101, 6, 0.106, 0.0120, 3), (-80, 5, 0.082, 0.0115, 2)):
        h.blade([(a * 0.62, 0.222, 0.036), (a * 0.86, 0.196, 0.044), (a, 0.150, 0.039), (a + turn, low, 0.050)], w, skin=skin, **{**how, "n": 18, "sides": 6})
    h.points().loose([
        ([(6, 0.214, 0.044), (-22, 0.198, 0.050), (-46, 0.150, 0.042), (-56, 0.100, 0.038)], 0.8),
        ([(-74, 0.170, 0.040), (-88, 0.124, 0.042), (-92, 0.072, 0.052)], 0.8),
        ([(-140, 0.150, 0.040), (-148, 0.106, 0.044), (-156, 0.066, 0.056)], 0.8),
    ], past="woman")
    return h
