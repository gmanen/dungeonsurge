"""Mother Anselma, healer: she has closed more wounds than most knights have made.

A robe of stone grey to the ankles with wide sleeves, a band of old rose down its front; over it a cape in the same rose, long
behind, that a silver brooch really closes. A plain silver circlet, grey hair in a bun. Her orb rests in a ring at the belt.
"""

import math

import numpy as np

import relief
from body import CHIN, HEAD_Z, hand, on_torso, ring, sleeve, trunk
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from heads import fit, head
from mesh import METALS, TAU, curve, smooth, spline, unit
from odo import BELT, FOLDS, HEM, skirt_at
from outfits import D, Suit, boots, legs, weave
from tomas import loop

IVORY, IVORY_DARK = "#a09b96", "#736e6b"
ROSE, ROSE_DARK = "#78585a", "#543b3f"
GOLD, GOLD_DARK = "#97804f", "#5f4b30"
THREAD, GROUND = "#b0925a", "#5e4238"  # the border: raised thread on its own dark ground
SILVER, SILVER_LOW, STONE = "#a3a9ae", "#6f767d", "#c3ccd4"
METALS.update((SILVER, SILVER_LOW, THREAD))
HIDE, BOOT = "#4a372c", "#54412f"
SHADE, INK = (0.79, 0.74, 0.76), (0.56, 0.48, 0.48)
ROSE_SHADE, ROSE_INK = (0.70, 0.66, 0.74), (0.44, 0.38, 0.44)
LEG, UP = 0.985, -0.95 * 0.015


# --- her build: small, a little round ---------------------------------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    girth = np.exp(-(((y - 1.10) / 0.12) ** 2))[..., None]
    return (np.array([1.02, 1, 1.06]) + girth * np.array([0.05, 0, 0.05])) * (1 - k) + np.array([1.01, 1, 1.01]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "old")
    y = p[..., 1].copy()
    p *= _wide(y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.168, 0.167, 0.161, 0.148, 0.130, 0.112, 0.108, 0.064, 0.034, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.33)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- the robe -------------------------------------------------------------------------------------------------------------


def over(a, t):
    return 0.022 + 0.016 * np.exp(-((a / 70) ** 2)) * np.exp(-(((t - 0.62) / 0.30) ** 2)) 


def border(s, q, away, near, wide, sides="lbr"):
    """A woven border along a garment's edges: a raised vine between two cords."""
    face = relief.Surface(q, away)
    p = relief.vine(s.patch(300, 110, GROUND), GROUND, THREAD)
    relief.braid(s.part, face, relief.hemmed(face, wide, sides=sides), p, near, s.plain(GOLD))


def robe(s):
    p = s.patch(1100, 420, IVORY)
    weave(p, 7, 0.006)
    tone(p, [wedge(0.31, 0.42, 0.36, 1.0, 0.05), wedge(0.70, 0.46, 0.65, 1.0, 0.055), wedge(0.13, 0.4, 0.09, 1.0, 0.05), wedge(0.86, 0.45, 0.90, 1.0, 0.05)], SHADE)
    pen(p, [[(0.31, 0.52), (0.35, 0.75), (0.365, 0.98)], [(0.70, 0.56), (0.665, 0.78), (0.65, 0.98)]], 7, INK)
    s.wrap(BELT - 0.02, lambda a: 1.402 - 0.030 * np.exp(-(((np.abs(a) - 90) / 36) ** 2)), over, p, rows=20, cols=57)
    c = s.patch(400, 110, IVORY)
    weave(c, 9, 0.014)
    s.collar(c, 1.392, 1.446, 0.078, 0.076, gap=0, thick=0.007, flare=0.004)
    a, t = np.linspace(-180, 180, 97), np.linspace(0, 1, 22)
    aa, tt = np.meshgrid(a, t)
    q = skirt_at(aa, BELT - (BELT - HEM) * tt)
    q[:, -1] = q[:, 0]
    k = s.patch(1500, 760, IVORY)
    weave(k, 5, 0.006)
    shade, ink = [], []
    for i, (c, _) in enumerate(FOLDS):
        u0, u1 = (c + 180) / 360, (c + 6 * (-1) ** i + 180) / 360
        for turn in (0, 1, -1):
            shade.append(wedge(u0 + turn, 0.05, u1 + turn + 0.004, 1.0, 0.052))
            ink.append([(u0 + turn, 0.05), ((u0 + u1) / 2 + turn, 0.5), (u1 + turn, 0.97)])
    tone(k, [*shade, under(0.07, 0.01, 4)], SHADE)
    pen(k, ink, 9, INK)
    k.rect(0, 0.950, 1, 1, IVORY_DARK)
    k.emboss(lambda u, v: 1.6 * smooth(0.946, 0.950, v) - 1.5 * np.exp(-(((v - 0.962) / 0.0035) ** 2)) * smooth(-0.2, 0.3, np.cos(u * TAU * 150)))
    s.part.sheet(q, 0.008, k, s.low, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=s.plain(IVORY_DARK), closed=True)


def band(s):
    """Old rose down the middle, from under the cape and under the belt, to a point with a short fringe."""
    end = 0.400
    ys = np.concatenate([np.linspace(1.392, BELT + 0.012, 10), np.linspace(BELT - 0.006, end, 18)])
    w = np.linspace(-1, 1, 13)
    rows = []
    for y in ys:
        point = 0.085 * (1 - np.abs(w)) * smooth(0.62, end, y)
        yy = y - point
        a = w * 17 * (1 + 0.05 * max(0.0, BELT - y))
        if y > BELT:
            t = (1.410 - yy) / (1.410 - BELT + 0.02)
            rows.append(np.array([on_torso(b * D, v, float(over(b, k)) + 0.009 - 0.004 * float(smooth(1.08, BELT, v)))[0] for b, v, k in zip(a, yy, t)]))
        else:
            rows.append(skirt_at(a, yy, 0.013))
    q = np.stack(rows)
    # Two soft folds under the belt.
    n = relief.Surface(q, (0, 0.9, -0.1)).n
    low = smooth(BELT - 0.03, BELT - 0.25, ys)[:, None]
    q = q - n * (low * 0.012 * (np.exp(-(((w - 0.30) / 0.16) ** 2)) + np.exp(-(((w + 0.36) / 0.16) ** 2))))[..., None]
    p = s.patch(300, 1100, ROSE)
    weave(p, 41, 0.007)
    tone(p, [[(0, 0.355), (1, 0.355), (1, 0.385), (0, 0.385)]], ROSE_SHADE)
    pen(p, [[(0.40, 0.03), (0.42, 0.2), (0.45, 0.34)], [(0.655, 0.44), (0.65, 0.7), (0.645, 0.92)], [(0.32, 0.44), (0.32, 0.66), (0.315, 0.86)]], 6, ROSE_INK)
    near = lambda v: (lambda k, a_, b_: {n: a_.get(n, 0) * (1 - k) + b_.get(n, 0) * k for n in set(a_) | set(b_)})(smooth(BELT + 0.01, BELT - 0.01, v[:, 1]), trunk(v), s.low(v))
    s.part.sheet(q, 0.006, p, near, away=np.stack([ys * 0, q[..., 1].mean(1), ys * 0], 1), lining_patch=s.plain(ROSE_DARK))
    border(s, q, (0, 0.9, -0.1), near, 0.019)
    # Its fringe: every thread hangs by itself.
    face = relief.Surface(q, (0, 0.9, -0.1))
    gold = s.plain(GOLD)
    for i, u in enumerate(np.linspace(0.025, 0.975, 23)):
        at, out = face.at(u, 1.0), face.normal(u, 1.0)
        long = 0.030 + 0.004 * math.sin(i * 2.4)
        s.part.tube([at + out * 0.002 + [0, 0.002, 0], at + out * 0.004 - [0, long * 0.5, 0], at + out * 0.003 - [0.0015 * math.sin(i * 1.7), long, 0]], [0.0034, 0.0044, 0.0026], gold, near, sides=5)


def arms(s):
    m = s.part.mark()
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.1 * v)
    hand(s.part, skin)
    sleeve(s.part, np.linspace(0.40, 0.626, 10), 0.0, skin, cap=False)
    p = s.patch(520, 560, IVORY)
    weave(p, 24, 0.014)
    tone(p, [wedge(0.32, 0.30, 0.24, 1.0, 0.14), wedge(0.66, 0.34, 0.74, 1.0, 0.16), [(0.15, 0.44), (0.5, 0.50), (0.85, 0.43), (0.5, 0.56)]], SHADE)
    pen(p, [[(0.32, 0.32), (0.28, 0.62), (0.24, 0.92)], [(0.66, 0.36), (0.70, 0.64), (0.74, 0.92)], [(0.24, 0.45), (0.46, 0.50), (0.70, 0.46)]], 7, INK)
    p.rect(0, 0.93, 1, 1, IVORY_DARK)
    x = np.concatenate([np.linspace(0.148, 0.34, 9), np.linspace(0.36, 0.560, 11)])
    off = np.interp(x, [0.148, 0.24, 0.36, 0.45, 0.560], [0.004, 0.008, 0.022, 0.044, 0.072])
    push = lambda a, xx: 0.007 * np.cos(4 * a + 0.6) * smooth(0.36, 0.54, xx)
    sleeve(s.part, x, off, p, push=push, drop=0.052 * smooth(0.36, 0.560, x))
    # Its mouth, dark inside.
    xi = np.array([0.560, 0.535, 0.49])
    sleeve(s.part, xi, [0.072, 0.060, 0.0], s.plain(IVORY_DARK), push=lambda a, xx: 0.007 * np.cos(4 * a + 0.6), drop=0.052 * smooth(0.36, 0.560, xi), cap=False)
    c = s.part.chunks[-1]
    c[1], c[3] = -c[1], c[3][:, ::-1]
    s.part.mirror(m)


# --- the cape -------------------------------------------------------------------------------------------------------------


def cape(s):
    u, t = np.linspace(0, 1, 121), np.linspace(0, 1, 18) ** 0.92
    uu, tt = np.meshgrid(u, t)
    lo = 2.5 + 23 * tt**1.25
    aa = lo + uu * (360 - 2 * lo)
    far = np.minimum(aa, 360 - aa)
    long = curve([0, 25, 50, 90, 130, 180], [0.215, 0.240, 0.272, 0.310, 0.440, 0.560])(far)
    d = tt * long
    shape = curve(
        [0, 0.015, 0.035, 0.065, 0.11, 0.17, 0.25, 0.34, 0.45, 0.57],
        [[0.092, 0.088, 0.090], [0.124, 0.104, 0.108], [0.174, 0.132, 0.126], [0.220, 0.156, 0.143], [0.246, 0.171, 0.156], [0.261, 0.178, 0.167], [0.274, 0.184, 0.178], [0.283, 0.188, 0.188], [0.292, 0.195, 0.205], [0.300, 0.200, 0.228]],
    )(d)
    f = 0.0145 * smooth(0.10, 0.95, tt) * (np.cos(aa * D * 8 + 0.8 * tt) + 0.30 * np.cos(aa * D * 13 + 1))
    x, z = ring(aa * D, shape[..., 0] + f, shape[..., 1] + f, shape[..., 2] + f, 2.25)
    q = np.stack([x, 1.418 - d, z - 0.010], -1)
    p = s.patch(1500, 700, ROSE)
    weave(p, 13, 0.007)
    valleys = [((180 * (2 * k + 1) - 0.4 / D) / 8 % 360 - 20) / 320 for k in range(8)]
    valleys = [v for v in valleys if 0.05 < v < 0.95]
    tone(p, [under(0.09, 0.01, 4)], ROSE_SHADE)
    pen(p, [[(v, 0.24), (v + 0.001, 0.55), (v - 0.004, 0.80)] for v in valleys], 7, ROSE_INK)
    share = s.cloth_over(85)

    def near(v):
        b = np.abs(np.degrees(np.arctan2(v[:, 0], v[:, 2] + 0.010)))
        w = smooth(0.10, 0.20, np.abs(v[:, 0])) * smooth(1.40, 1.30, v[:, 1]) * smooth(155, 112, b) * smooth(20, 52, b)
        left = v[:, 0] > 0
        low = 0.5 * smooth(1.15, 0.95, v[:, 1]) * (1 - w)  # the long back part goes half with the hips
        return {share: w * left, share.replace("left", "right"): w * ~left, "chest": 1 - w - low, "hips": low}

    s.part.sheet(q, 0.007, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0 - 0.02], 1), lining_patch=s.plain(ROSE_DARK))
    border(s, q, (0, 1.2, -0.02), near, 0.026)
    # Its collar stands, and falls outwards.
    a = np.linspace(9, 351, 61)
    k = np.linspace(0, 1, 7)
    ab, kk = np.meshgrid(a, k)
    side = np.minimum(ab, 360 - ab)
    r = np.interp(kk, [0, 0.45, 1], [0.090, 0.096, 0.116])
    y = 1.404 + np.interp(kk, [0, 0.6, 1], [0, 0.040, 0.047]) * (0.55 + 0.45 * smooth(5, 60, side))
    x, z = ring(ab * D, r * 1.02, r * 0.98, r, 2)
    g = s.patch(900, 120, ROSE)
    weave(g, 14, 0.007)
    hold = lambda v: {"chest": 0 * v[:, 0] + 0.85, "neck": 0 * v[:, 0] + 0.15}
    c = np.stack([x, y, z - 0.010], -1)
    s.part.sheet(c, 0.007, g, hold, away=np.stack([k * 0, y.mean(1), k * 0 - 0.010], 1), lining_patch=s.plain(ROSE_DARK))
    s.rim(c[-1], 0.0038, s.plain(GOLD), hold, loop=False)
    # The brooch: a bar through both edges, an oval stone in silver on it.
    at = np.array([0, 1.392, float(q[2, 0, 2]) + 0.010])
    f = np.stack([[1.0, 0, 0], unit(np.array([0, 0.93, 0.36]) * [1, 1, -1]), unit(np.array([0, 0.36, 0.93]))])
    silver = s.plain(SILVER, "metal")
    s.part.tube([at - f[0] * 0.042, at + f[2] * 0.004, at + f[0] * 0.042], 0.0062, silver, "chest", sides=6, up=f[1])
    for m in (-1, 1):
        s.part.blob(at + f[0] * 0.042 * m, (0.010, 0.010, 0.009), silver, "chest", axes=f, n=6)
    s.part.blob(at + f[2] * 0.006, (0.023, 0.029, 0.010), s.plain(SILVER_LOW, "metal"), "chest", axes=f, n=9)
    s.part.blob(at + f[2] * 0.011, (0.017, 0.022, 0.011), s.plain(STONE), "chest", axes=f, n=9)


# --- the belt, and the ring for the orb --------------------------------------------------------------------------------------


ORB = -40


def belt(s):
    b = s.patch(900, 90, ROSE)
    weave(b, 15, 0.007)
    b.rect(0, 0, 1, 0.13, ROSE_DARK).rect(0, 0.87, 1, 1, ROSE_DARK)
    pen(b, [[(0.10, 0.45), (0.25, 0.55), (0.42, 0.50)], [(0.56, 0.52), (0.75, 0.42), (0.92, 0.52)]], 5, ROSE_INK)
    a = np.linspace(0, TAU, 65)[:-1]
    spots = [on_torso(q, BELT, 0.034 + 0.018 * math.exp(-((((q + math.pi) % TAU - math.pi) / 1.2) ** 2))) for q in a]
    s.band([q for q, _ in spots], [f[2] for _, f in spots], 0.062, 0.010, b, trunk, loop=True)
    # A tab of leather, a silver ring, and three claws under it that carry the orb.
    silver, hide = s.plain(SILVER, "metal"), s.plain(HIDE)
    top, f = on_torso(ORB * D, BELT + 0.002, 0.060)
    out = unit(f[2] * [1, 0, 1])
    side = np.cross([0, 1.0, 0], out)
    mid = top + out * 0.040 - np.array([0, 0.088, 0])
    s.part.tube(spline(np.array([top + [0, 0.026, 0], top + out * 0.012 + [0, 0.004, 0], top + out * 0.030 - [0, 0.032, 0], mid + [0, 0.056, 0] - out * 0.004]), 9), 0.014, hide, "hips", sides=6, flat=0.32, up=out)
    s.part.blob(top + out * 0.014 + [0, 0.004, 0], (0.0075, 0.0075, 0.005), silver, "hips", axes=np.stack([side, [0, 1.0, 0], out]), n=6)
    c = np.linspace(0, TAU, 25)[:-1]
    s.part.tube(mid + np.cos(c)[:, None] * side * 0.046 + np.sin(c)[:, None] * out * 0.046, 0.0048, silver, "hips", loop=True, up=(0, 1, 0), sides=6)
    for k in (0.5, 0.5 + TAU / 3, 0.5 + 2 * TAU / 3):
        way = side * math.cos(k) + out * math.sin(k)
        e = np.linspace(0, 1.25, 7)
        s.part.tube(mid + way * (0.046 * np.cos(e))[:, None] - np.array([0, 1.0, 0]) * (0.047 * np.sin(e))[:, None], np.linspace(0.0050, 0.0030, 7), silver, "hips", sides=5)
    e = np.linspace(0, math.pi, 11)
    s.part.tube(mid + side * (0.046 * np.cos(e))[:, None] + np.array([0, 1.0, 0]) * (0.054 * np.sin(e))[:, None], 0.0042, silver, "hips", sides=5)
    s.bones["orb"] = ("hips", tuple(float(v) for v in mid))


def circlet(s):
    m = s.part.mark()
    a = np.linspace(0, 360, 61)[:-1]
    y = 0.186 - 0.006 * (1 - np.cos(a * D)) / 2
    off = curve([0, 25, 45, 70, 110, 180], [0.021, 0.024, 0.027, 0.029, 0.027, 0.026])(np.minimum(a, 360 - a))
    p = s.patch(900, 40, SILVER)
    relief.engraved(p, [[(0, 0.30), (1, 0.30)], [(0, 0.70), (1, 0.70)]], 3 / 900)
    way = np.array([scalp(d if d <= 180 else d - 360, h, o) for d, h, o in zip(a, y, off)])
    c = np.array([0, CHIN + 0.12, HEAD_Z])
    s.band(way, unit((way - c) * [1, 0.25, 1]), 0.017, 0.005, p, "head", loop=True)
    fit(s.part, m, "old")


def outfit():
    from pack import Entry

    s = Suit("outfit:anselma")
    s.low = s.drops(BELT, 0.090, (0.505, 0.20), (0.505, -0.22), HEM, 84, shins=(70, 86))
    legs(s, IVORY_DARK, puff=0.0, low=0.14)
    p = boots(s, BOOT, top=0.330, wide=0.008, sole="#2a1f1a", rows=16)
    pen(p, [[(0.25, 0.50), (0.5, 0.56), (0.75, 0.49)], [(0.28, 0.62), (0.5, 0.67), (0.72, 0.61)]], 6, ROSE_INK)
    robe(s)
    band(s)
    arms(s)
    cape(s)
    belt(s)
    loop(s, 0.075)
    circlet(s)
    s.bones["belt"] = ("hips", (0.222, 0.860, 0.020))  # where the mace hangs, clear of the robe
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Combed back from a parting in the middle into a full bun behind; two thin strands got away."""
    h = Hair("hair:anselma", 9, round=0.34, ring=0.172).cap(0.006, line=hairline).planes((212, 204, 194, 182))
    tie = np.array([0.0, CHIN + 0.108, -0.128])
    how = dict(raw=True, root=0.55, belly=0.45, tip=0.45, thick=0.24, cup=0.28, fine=2.0, n=18, sides=8)
    for m in (-1, 1):
        for i, (a, top, w) in enumerate(((3, 0.226, 0.028), (4, 0.206, 0.026), (24, 0.180, 0.026), (50, 0.152, 0.024))):
            h.blade([scalp(m * a, top, 0.004), scalp(m * (a + 34), top * 0.965, 0.022), scalp(m * (a + (180 - a) * 0.50), 0.168 - 0.022 * i, 0.021), scalp(m * (a + (180 - a) * 0.80), 0.140 - 0.014 * i, 0.018), tie + [m * 0.012, 0.004 - 0.004 * i, 0.012]], w, skin=(0, 1, 2, 0)[i], **how)
        for i, (a, top) in enumerate(((108, 0.215), (136, 0.215), (164, 0.215))):
            h.blade([scalp(m * a * 0.8, 0.236, 0.006), scalp(m * a, top, 0.018), scalp(m * (a + (180 - a) * 0.5), 0.160, 0.018), tie + [m * 0.008, 0.010, 0.010]], 0.030, skin=(2, 1, 0)[i], **how)
        for a, low in ((112, 0.072), (146, 0.040)):
            h.blade([scalp(m * a, low, 0.004), scalp(m * (a + 18), low + 0.022, 0.014), tie + [m * 0.010, -0.012, 0.010]], 0.024, **{**how, "n": 12}, skin=3)
        # Over the brow, from the parting to the temple and behind the ear: one broad lock, a narrower one on it.
        over = dict(root=0.34, belly=0.46, tip=0.06, thick=0.34, cup=0.28, fine=1.5, n=28, sides=8)
        h.blade([(m * 1.5, 0.205, 0.004), (m * 17, 0.182, 0.017), (m * 42, 0.150, 0.021), (m * 68, 0.118, 0.020), (m * 92, 0.090, 0.024), (m * 118, 0.074, 0.020)], 0.0220, skin=(1, 0)[m > 0], **over)
        h.blade([(m * 1.5, 0.211, 0.004), (m * 20, 0.194, 0.020), (m * 48, 0.166, 0.026), (m * 76, 0.136, 0.026), (m * 104, 0.108, 0.027), (m * 130, 0.092, 0.022)], 0.0165, skin=(2, 1)[m > 0], **over)
        # What got away: two thin strands before each ear.
        end = 0.012 if m < 0 else 0.028
        h.blade([(m * 44, 0.160, 0.012), (m * 63, 0.126, 0.027), (m * 69, 0.076, 0.027), (m * 64, end, 0.031)], 0.0100, n=22, root=0.35, belly=0.42, thick=0.40, cup=0.25, skin=1, fine=1.4, sides=6)
        h.blade([(m * 52, 0.150, 0.012), (m * 70, 0.112, 0.025), (m * 75, 0.072, 0.025), (m * 74, end + 0.030, 0.030)], 0.0065, n=18, root=0.35, belly=0.42, thick=0.40, cup=0.2, skin=2, fine=1.4, sides=5)
    # Short hairs the comb missed, at the nape.
    for way, wd in (([(-128, 0.060, 0.010), (-122, 0.034, 0.020), (-108, 0.012, 0.032)], 0.0065), ([(140, 0.052, 0.010), (134, 0.024, 0.020), (120, 0.004, 0.034)], 0.0070), ([(158, 0.050, 0.010), (156, 0.020, 0.020), (166, -0.004, 0.030)], 0.0060)):
        h.blade(way, wd, root=0.4, belly=0.4, thick=0.4, cup=0.15, n=12, sides=5, skin=1, fine=1.3)
    # The bun.
    whole, h.round = h.round, 0.25
    up = unit(np.array([0, 0.22, -0.97]))
    mid = tie + up * 0.034
    side = np.array([1.0, 0, 0])
    back = np.cross(side, up)
    h.part.blob(mid, (0.058, 0.046, 0.058), h.skins[3], "head", axes=np.stack([side, up, back]), n=10)
    for k in range(6):
        t = np.linspace(0, 1, 9)
        b = k * TAU / 6 + 2.6 * t
        high = np.interp(t, [0, 0.5, 1], [-0.88, 0.10, 0.985])
        r = np.sqrt(1 - high**2)
        c = mid + (side[None] * np.cos(b)[:, None] + back[None] * np.sin(b)[:, None]) * (r * 0.061)[:, None] + up[None] * (high * 0.050)[:, None]
        h.blade(c, 0.0250, raw=True, up=spline(c - mid, 20), n=20, root=0.45, belly=0.45, tip=0.25, thick=0.42, cup=0.25, skin=k % 3, straight=(0.1, 0.75), sides=8, fine=1.8)
    h.round = whole
    return h
