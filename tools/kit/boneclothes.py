"""What the skeleton archer and the bone priest wear, on the bones of `bones.py`.

Cloth hangs from almost nothing here: it fell on a trunk a little narrower than a living person's (`drape.py`).
"""

import math

import numpy as np

import bones
from bones import BONE, CLOTH, D, ELBOW, HEAD, INK, LEATHER, LINEN, MAIN, OWN, RUST, SEAM, SHOULDER, STRAP, THREAD, TRIM, VOID, WRIST, Wear, belt, jaw, on_arm, on_leg, rags, skeleton, trunk, wound
from drawn import folds, hung, muddy, pen, quad, raised, seam, sewn, stitches, tone, under, wedge
from mesh import curve, smooth, unit
from outfits import weave
from solid import around, bent, ragged

HUMAN = bones.HUMAN
build = lambda p, worn=False: p
body = bones.body
_h = lambda *p: HEAD + np.array(p)


def drape_on(s):
    part = s.part
    p = part.atlas.patch(40, 40)
    y = np.linspace(0.84, 1.50, 26)
    part.grid(trunk(around(37)[None], y[:, None], 0.010), p, bones.on_spine, away=np.stack([y * 0, y, y * 0], 1))
    m = part.mark()
    t = np.linspace(0, 1, 26)[:, None]
    part.tube(SHOULDER + [-0.06, 0, 0] + t * [0.62, 0, 0], 0.078, p, on_arm, sides=14)
    part.tube([0.105, 0.92, 0] + t * [0, -0.86, 0], 0.062, p, on_leg, sides=14, up=(0, 0, 1))
    part.mirror(m)


def cloak_start():
    """From collarbone to collarbone round the back, down to the calves."""
    a, t = np.meshgrid(np.linspace(52, 308, 41) * D, np.linspace(0, 1, 14))
    out = curve([0, 0.05, 0.14, 0.3, 1], [[0.110, 0.090], [0.195, 0.140], [0.250, 0.175], [0.262, 0.200], [0.330, 0.290]])(t)
    return np.stack([out[..., 0] * np.sin(a), 1.500 - 1.16 * t - 0.02 * np.cos(a), out[..., 1] * np.cos(a) - 0.02], -1)


def robe_start():
    a, t = np.meshgrid(np.linspace(-180, 180, 53) * D, np.linspace(0, 1, 15))
    y = 1.020 - t * 0.955
    q = trunk(a, np.maximum(y, 1.0), 0.012 + 0.085 * t)
    q[..., 1] = y
    return q


def mantle_start():
    a, t = np.meshgrid(np.linspace(-180, 180, 49) * D, np.linspace(0, 1, 11))
    out = curve([0, 0.2, 0.45, 1], [[0.088, 0.085], [0.170, 0.130], [0.262, 0.165], [0.300, 0.205]])(t)
    return np.stack([out[..., 0] * np.sin(a), 1.520 - 0.40 * t, out[..., 1] * np.cos(a) - 0.01], -1)


GARMENTS = {
    "cloak": dict(start=cloak_start, net=(12, 33), low=0.20, top=1.53, full=1.35, gather=[5, 0.03], bend=3, waves=3, mass=0.4, frames=80, pins=[1, 0.5], gap=0.010, seed=12),
    "robe": dict(start=robe_start, net=(13, 41), low=0.05, top=1.04, full=1.45, gather=[8, 0.03], bend=3, waves=4, mass=0.4, frames=70, pins=[1, 0.4], lean=0.06, seed=4),
    "mantle": dict(start=mantle_start, net=(9, 37), low=1.02, top=1.54, full=1.25, gather=[5, 0.02], bend=3, waves=3, mass=0.4, frames=70, pins=[1, 0.6], arms=True, gap=0.012, seed=9),
}


def swinging(w, name, q, parent, rows, count, lo=0.14, hi=0.86, **how):
    """Chains of bones down a hanging cloth, side by side; each point goes with the two it hangs between."""
    cols = q.shape[1]
    middle = np.linspace(lo, hi, count)
    nears = [w.swing(f"{name}{k}", parent, [q[r, int(u * (cols - 1))] for r in rows], **how) for k, u in enumerate(middle)]
    flat, place = q.reshape(-1, 3), np.tile(np.linspace(0, 1, cols), len(q))

    def near(p):
        u = np.concatenate([place[((s[:, None] - flat[None]) ** 2).sum(-1).argmin(1)] for s in np.array_split(p, 40)])
        share = np.clip(1 - np.abs(u[:, None] - middle) / (middle[1] - middle[0]), 0, 1) + 1e-9
        share[u < middle[0], 0] = share[u > middle[-1], -1] = 1
        share /= share.sum(1, keepdims=True)
        out = {}
        for k, n in enumerate(nears):
            for b, v in n(p).items():
                out[b] = out.get(b, 0) + v * share[:, k]
        return out

    return near


def closed(q):
    q[:, -1] = q[:, 0] = (q[:, 0] + q[:, -1]) / 2
    return q


def torn_hem(q, seed, deep, n, power, ring=False):
    t = np.linspace(0, 1, len(q))[:, None] ** power
    torn = ragged(q.shape[1], seed, deep, n)
    if ring:
        torn[-1] = torn[0]
    return q + (t * torn)[..., None] * unit(q[-1] - q[-4])[None]


def cloth(w, q, size, ink, seed, slits=0, top=0.07):
    p = w.patch(*size, ink)
    weave(p, seed, 0.008)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.0045, ink_at=0.008, pen_width=8, least=7)
    tone(p, [under(top, 0.01, 5)], CLOTH)
    tone(p, [[(u, 1), (u + 0.007, 0.86 - 0.05 * (k % 3)), (u + 0.014, 1)] for k, u in enumerate(np.linspace(0.05, 0.94, slits))] if slits else [], SEAM)
    return p


def middle_of(q, back=0.0):
    z = q[..., 0].mean(1) * 0
    return np.stack([z, q[..., 1].mean(1), z + back], 1)


# --- the archer ------------------------------------------------------------------------------------------


def cloak(w):
    q = torn_hem(hung("boneclothes-cloak", (32, 105)), 27, 0.22, 7, 5)
    p = cloth(w, q, (1200, 960), MAIN, 9, 13)
    muddy(p, 0.82, 5)
    for u in (0.27, 0.73):
        seam(p, [(u, 0.03), (u + 0.005, 0.5), (u, 0.97)], THREAD)
    sewn(p, quad(0.44, 0.52, 0.10, 0.13, 0.1), "#4b4438", THREAD, 16)
    sewn(p, quad(0.86, 0.40, 0.07, 0.11, -0.12), "#54483a", THREAD, 16)
    stitches(p, [(0.57, 0.24), (0.585, 0.34), (0.57, 0.46)], 8, 32, THREAD, 6)
    for u, v, r in ((0.30, 0.70, 0.016), (0.62, 0.80, 0.022), (0.80, 0.62, 0.012)):  # moth holes
        p.dot(u, v, r, (0, 66), squash=1.5)
    near = swinging(w, "cloak", q, "chest", (7, 14, 22, 31), 4, stiff=1.7, gravity=0.8, drag=0.5, radius=0.05)
    w.part.sheet(q, 0.011, p, near, away=middle_of(q, 0.05), lining_patch=w.patch(40, 40, (0, 84)))
    # A roll of it round the neck; what holds it is a bone.
    a = np.linspace(0, math.tau, 48, endpoint=False)
    c = trunk(a, 1.474 - 0.040 * np.cos(a) * (np.cos(a) > 0), 0.0) * [0.92, 1, 1.02]
    r = 0.034 + 0.006 * np.sin(a * 7) + 0.008 * np.sin(a * 3 + 1)
    roll = w.patch(500, 80, MAIN)
    tone(roll, [wedge(u, 0.1, u + 0.05, 1, 0.03) for u in np.linspace(0.02, 0.9, 9)], CLOTH)
    pen(roll, [[(u, 0.1), (u + 0.02, 0.5), (u + 0.05, 0.95)] for u in np.linspace(0.03, 0.9, 9)], 6, SEAM)
    hold = lambda p_: {"chest": 0 * p_[:, 0] + 0.8, "neck": 0 * p_[:, 0] + 0.2}
    m = len(w.part.chunks)
    w.part.tube(c, r, roll, hold, sides=10, up=(0, 1, 0), loop=True)
    pin = w.patch(40, 80, OWN)
    at = trunk(np.array(0.12), np.array(1.436), 0.036)
    w.part.tube(at + np.linspace(-1, 1, 9)[:, None] * [0.060, 0.030, 0.002], 0.0115 * np.array([1.4, 1.5, 0.9, 0.75, 0.7, 0.75, 0.9, 1.5, 1.4]), pin, hold, sides=8)


def hood(w):
    """Deep, thrown over a skull: its edge is torn, its tip hangs behind."""
    b, k = np.linspace(0, math.tau, 73), np.linspace(0, 1, 27)
    # half width, top, bottom, and how far ahead its top and bottom are
    form = curve([0, 0.05, 0.22, 0.45, 0.64, 0.80, 0.92, 1], [
        [0.112, 0.296, -0.040, 0.158, 0.075], [0.124, 0.312, -0.052, 0.136, 0.060], [0.134, 0.320, -0.070, 0.050, 0.010], [0.130, 0.294, -0.062, -0.060, -0.050],
        [0.106, 0.236, -0.030, -0.142, -0.100], [0.070, 0.160, 0.004, -0.205, -0.150], [0.042, 0.080, -0.010, -0.244, -0.205], [0.012, -0.020, -0.044, -0.254, -0.240]])(k)
    wide, top, low, za, zb = (form[:, i : i + 1] for i in range(5))
    c, kk = np.cos(b)[None], k[:, None]
    # It comes to a ridge over the crown.
    x = wide * np.sign(np.sin(b)) * np.abs(np.sin(b)) ** (0.95 + 0.35 * smooth(0, 1, c))
    y = (top + low) / 2 + (top - low) / 2 * c
    z = (za + zb) / 2 + (za - zb) / 2 * c - 0.030 * np.sin(b)[None] ** 2 * smooth(0.25, 0, k)[:, None]
    sag = 0.010 * np.sin(kk * 17 + 2.2 * np.cos(b) + 0.5) * smooth(0.1, 0.4, kk) * smooth(1, 0.8, kk) + 0.006 * np.sin(5 * b + 7 * kk) * smooth(0.0, 0.3, kk) * smooth(1, 0.7, kk)
    q = np.stack([x * (1 + sag * 5) - 0.03 * smooth(0.6, 1, kk) ** 2, y + sag * 1.4, z + 0 * x], -1) + HEAD
    torn = ragged(73, 11, 0.046, 5) * (0.35 + 0.65 * np.clip(np.cos(b), 0, 1))
    q[0, :, 2] += torn * 0.8
    q[0, :, 1] -= torn * 0.5 * np.cos(b)
    q[:, -1] = q[:, 0]
    p = w.patch(900, 700, MAIN)
    weave(p, 4, 0.010)
    folds(p, q[:, :-1], CLOTH, SEAM, wide=4, depth=0.0022, ink_at=0.0035, pen_width=7, least=4)
    tone(p, [wedge(0.10, 0.95, 0.16, 0.30, 0.05, 0.02), wedge(0.88, 0.95, 0.82, 0.25, 0.055, -0.02), [(0.30, 0.0), (0.72, 0.0), (0.70, 0.45), (0.60, 0.80), (0.42, 0.80), (0.32, 0.5)]], CLOTH)
    pen(p, [[(0.10, 0.95), (0.14, 0.6), (0.17, 0.32)], [(0.88, 0.95), (0.85, 0.6), (0.81, 0.28)], [(0.02, 0.22), (0.05, 0.5), (0.03, 0.8)], [(0.21, 0.10), (0.24, 0.35), (0.22, 0.6)], [(0.79, 0.12), (0.76, 0.4), (0.79, 0.6)]], 7, SEAM)
    # A tear with the crown of the skull in it, and stitches that gave up.
    p.poly([(0.925, 0.24), (0.965, 0.20), (0.975, 0.38), (0.945, 0.46), (0.920, 0.36)], (0, 58))
    for v in (0.27, 0.34, 0.41):
        p.line([(0.915, v), (0.94, v + 0.01), (0.975, v - 0.01)], 0.006, "#8a7a58")
    tip = w.swing("tip", "head", [_h(0, 0.15, -0.19), _h(-0.02, 0.05, -0.236), _h(-0.03, -0.035, -0.252)], stiff=1.6, gravity=0.5, drag=0.5, radius=0.02)

    def near(p_):
        k_ = smooth(HEAD[2] - 0.14, HEAD[2] - 0.205, p_[:, 2])
        out = {n: v * k_ for n, v in tip(p_).items()}
        out["head"] = out.get("head", 0) + 1 - k_
        return out

    away = np.stack([k * 0, HEAD[1] + form[:, 1] / 2 + form[:, 2] / 2, HEAD[2] + form[:, 3] / 2 + form[:, 4] / 2], 1)
    w.part.sheet(q, 0.010, p, near, away=away, lining_patch=w.patch(60, 60, (0, 66)), closed=True)


def quiver(w, off=0.0):
    """On its back, slanting, with four arrows: they stand over its shoulder. `off`: how much there is under it."""
    low, high = np.array([0.070, 1.030, -0.215 - off]), np.array([-0.120, 1.420, -0.225 - off])
    way = unit(high - low)
    side = unit(np.cross(way, [0, 0, 1.0]))
    top = np.cross(side, way)
    t = np.linspace(1, 0, 14)
    line = low + (high - low) * t[:, None]
    r = curve([0, 0.04, 0.5, 0.94, 1], [0.030, 0.044, 0.049, 0.055, 0.060])(t)
    a = around(25)
    circle = top * np.cos(a)[:, None] + side * np.sin(a)[:, None]
    p = w.patch(300, 380, LEATHER)
    tone(p, [wedge(0.3, 0.1, 0.26, 0.95, 0.14), wedge(0.75, 0.2, 0.7, 0.9, 0.12)], CLOTH)
    for v in (0.06, 0.62, 0.70):
        p.line([(0, v), (1, v)], 0.03, STRAP)
    for v in np.linspace(0.14, 0.58, 9):
        p.line([(0.5, v), (0.53, v + 0.02), (0.56, v)], 0.02, "#8a7a58")
    w.part.sheet(line[:, None] + circle[None] * r[:, None, None], 0.009, p, "chest", away=line, lining_patch=w.patch(30, 30, "#1c1512"), closed=True)
    cap = w.patch(30, 30, STRAP)
    w.part.blob(low, (0.042, 0.042, 0.020), cap, "chest", axes=np.array([side, top, way]), n=6)
    shaft, plume = w.patch(20, 60, "#7a6242"), w.patch(60, 120, "#8b8b7c")
    pen(plume, [[(0.1, k), (0.5, k + 0.08), (0.9, k)] for k in (0.1, 0.3, 0.5, 0.7)], 5, SEAM)
    for k, (dx, dz, long, lean) in enumerate(((0.024, 0.020, 0.22, 0.05), (-0.026, 0.012, 0.27, -0.08), (0.0, -0.028, 0.19, 0.02), (0.004, 0.022, 0.245, -0.02))):
        d = unit(way + side * lean)
        foot = high + side * dx + top * dz - way * 0.10
        end = high + side * dx + top * dz + d * long
        w.part.tube(np.array([foot, (foot + end) / 2, end]), 0.0062, shaft, "chest", sides=6)
        for turn_ in (0.4 + k, 0.4 + k + math.pi / 2):
            out = (side * math.cos(turn_) + top * math.sin(turn_)) * 0.027
            s = np.linspace(0, 1, 6)[:, None]
            mid = end - d * (0.115 * s + 0.008)
            wide = curve([0, 0.2, 0.8, 1], [0.55, 1, 0.95, 0.2])(s[:, 0])[:, None]
            w.part.sheet(np.stack([mid - out * wide, mid, mid + out * wide], 1), 0.004, plume, "chest", away=end - d * 0.05 + np.cross(d, out) * 9)
    # The strap over its chest.
    s = np.linspace(0, 1, 36)
    strap = w.patch(60, 200, STRAP)
    for lo, hi in ((math.pi + 0.75, math.pi * 2 + 0.75),):
        line = trunk(lo + (hi - lo) * s, 1.445 - 0.30 * s + 0.03 * np.sin(s * math.pi), 0.012 + off)
        out = unit(line * [1, 0, 1])
        up = unit(np.cross(unit(np.gradient(line, axis=0)), out))
        w.part.sheet(np.stack([line - up * 0.018, line + up * 0.018]), 0.008, strap, "chest", away=np.array([0, 1.30, 0]))


def archer():
    from pack import Entry

    w = Wear("outfit:archer")
    hood(w)
    cloak(w)
    quiver(w)
    rags(w, TRIM, [(0, 50, 0.24), (50, 52, 0.32), (100, 50, 0.27), (150, 50, 0.33), (202, 50, 0.29), (254, 50, 0.34), (306, 50, 0.22)], seed=8, flare=0.045)
    belt(w)
    m = w.part.mark()
    wound(w, [ELBOW + [0.09, 0, 0], ELBOW + [0.18, 0, 0], WRIST - [0.012, 0, 0]], [0.046, 0.043, 0.040], 5, on_arm, LEATHER, 0.6)
    wound(w, [(0.107, 0.215, 0.002), (0.107, 0.16, -0.002), (0.105, 0.105, -0.008)], [0.045, 0.041, 0.040], 4, on_leg, LINEN, 0.2)
    m2 = w.part.mark()
    wound(w, [(0.107, 0.33, 0.0), (0.107, 0.22, -0.002), (0.105, 0.105, -0.008)], [0.046, 0.043, 0.040], 6, on_leg, LINEN, 0.7)
    w.part.mirror(m2)
    del w.part.chunks[m2]
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


# --- the priest --------------------------------------------------------------------------------------------


def headdress(w):
    """Half again as tall as its head, split from front to back into two horns of stiff cloth."""
    b, k = np.linspace(-math.pi, math.pi, 81), np.linspace(0, 1, 26)
    form = curve([0, 0.08, 0.35, 0.7, 1], [[0.113, 0.140], [0.121, 0.146], [0.128, 0.130], [0.122, 0.088], [0.094, 0.044]])(k)
    s, c = np.sin(b)[None], np.cos(b)[None]
    # Its upper edge: high at the sides, cut down before and behind; one horn has lost its tip.
    high = 0.215 + 0.265 * np.abs(np.sin(b)) ** 1.5
    high = high - 0.085 * (np.sin(b) < 0) * np.abs(np.sin(b)) ** 3 + ragged(81, 5, 0.022, 4) * 0.8
    high[-1] = high[0]
    kk = k[:, None]
    y = 0.165 - 0.050 * smooth(0.2, -1, c) * (1 - kk) + high[None] * kk
    x = form[:, :1] * s * (1 + 0.16 * kk**2)
    z = form[:, 1:] * c - 0.022 - 0.115 * kk**1.6
    q = np.stack([x, y, z], -1) + HEAD
    q[:, -1] = q[:, 0]
    p = w.patch(1100, 620, MAIN)
    weave(p, 14, 0.008)
    # v runs up it: folds from the band, the green border at both edges, and a sign on its front.
    tone(p, [wedge(u, 0.15, u + d, 0.95, 0.030) for u, d in ((0.08, 0.02), (0.20, 0.01), (0.33, 0.02), (0.60, -0.01), (0.72, -0.02), (0.86, -0.01))], CLOTH)
    tone(p, [[(0.02, 0.15), (0.24, 0.15), (0.22, 1), (0.02, 1)]], CLOTH)
    pen(p, [[(u, 0.17), (u + 0.01, 0.5), (u + 0.004, 0.85)] for u in (0.13, 0.27, 0.39, 0.61, 0.73, 0.87)], 8, SEAM)
    p.rect(0, 0, 1, 0.155, TRIM)
    p.line([(0, 0.155), (1, 0.155)], 0.005, (1, 90))
    p.line([(0, 0.965), (1, 0.965)], 0.032, TRIM)
    for u in np.arange(0.02, 1, 0.055):
        p.poly([(u, 0.075), (u + 0.014, 0.035), (u + 0.028, 0.075), (u + 0.014, 0.115)], (1, 120))
    for d in (-1, 1):
        p.line([(0.5 + d * 0.035, 0.17), (0.5 + d * 0.035, 0.93)], 0.018, TRIM)
    away = np.stack([k * 0, HEAD[1] + 0.16 + 0.2 * k, HEAD[2] - 0.022 - 0.115 * k**1.6], 1)
    w.part.sheet(q, 0.009, p, "head", away=away, lining_patch=w.patch(40, 40, (0, 70)), closed=True)
    # A cap inside: the game looks down into the split, and would see bare skull there.
    el, an = np.meshgrid(np.linspace(22, 90, 9) * D, around(33), indexing="ij")
    dome = _h(0, 0.158, -0.022) + np.stack([0.103 * np.cos(el) * np.sin(an), 0.112 * np.sin(el), 0.134 * np.cos(el) * np.cos(an)], -1)
    w.part.grid(dome, w.patch(40, 40, (0, 74)), "head", away=_h(0, 0.12, 0))
    veil(w)


def veil(w):
    """The cloth that hangs from it round the skull, open in front."""
    a, t = np.meshgrid(np.linspace(46, 314, 61) * D, np.linspace(0, 1, 16))
    f = curve([0, 0.4, 0.8, 1], [[0.114, 0.140], [0.128, 0.146], [0.118, 0.128], [0.140, 0.142]])(t)
    ripple = 1 + 0.045 * np.sin(a * 9 + 0.6) * t
    q = np.stack([f[..., 0] * np.sin(a) * ripple, 0.190 - 0.050 * smooth(0.2, -1, np.cos(a)) - 0.300 * t, f[..., 1] * np.cos(a) * ripple - 0.022], -1) + HEAD
    p = cloth(w, q, (800, 380), MAIN, 15, 0, 0.10)
    p.line([(0.012, 0), (0.012, 1)], 0.03, TRIM).line([(0.988, 0), (0.988, 1)], 0.03, TRIM)
    near = lambda p_: {"head": smooth(1.46, 1.60, p_[:, 1]) + 1e-6, "neck": 1 - smooth(1.46, 1.60, p_[:, 1])}
    w.part.sheet(q, 0.009, p, near, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0 + HEAD[2]], 1), lining_patch=w.patch(40, 40, (0, 60)))


def robe(w, room=0.0):
    """`room`: how far it stands off the spine, where no mantle hides the thorns."""
    # Over the ribs, loose, gathered by the sash.
    aa, yy = np.meshgrid(around(89), np.linspace(1.475, 0.985, 26))
    bag = 0.022 * np.exp(-(((yy - 1.075) / 0.04) ** 2))
    crease = 0.008 * np.sin(yy * 34 + 2.4 * np.sin(aa * 2 + 0.6)) * smooth(1.04, 1.12, yy) + 0.008 * np.cos(aa * 12) * np.exp(-(((yy - 1.02) / 0.05) ** 2))
    q = closed(trunk(aa, yy, 0.016 + bag + crease + room * np.clip(0.2 - np.cos(aa), 0, 1)))
    near = lambda p_: {**{n: v for n, v in bones.on_spine(np.minimum(p_, [9, 1.47, 9])).items()}}
    p = cloth(w, q, (1000, 460), MAIN, 21)
    for u in (0.27, 0.73):
        seam(p, [(u, 0.05), (u, 0.5), (u, 0.95)], (1, 120))
    w.part.grid(q, p, near, away=middle_of(q))
    # Below it, to the floor.
    q = torn_hem(closed(hung("boneclothes-robe", (32, 129))), 17, 0.085, 9, 6, ring=True)
    hem = q
    p = cloth(w, q, (1500, 860), MAIN, 22, 15, 0.05)
    # Panels sewn together, two lines of green round the hem with teeth between them, and the dirt of every crypt he has read in.
    for u in (0.10, 0.27, 0.73, 0.90):
        seam(p, [(u, 0.03), (u + 0.003, 0.4), (u, 0.76)], (1, 120))
    p.line([(0, 0.86), (1, 0.86)], 0.010, TRIM)
    p.line([(0, 0.775), (1, 0.775)], 0.004, TRIM)
    teeth = np.linspace(0, 1, 61)[:-1]
    for u in teeth:
        p.poly([(u + 0.002, 0.846), (u + 0.0085, 0.795), (u + 0.015, 0.846)], (1, 150))
    p.emboss(lambda u, v: 1.6 * (np.abs(v - 0.86) < 0.009) + 1.2 * (np.abs(v - 0.775) < 0.004))
    sewn(p, quad(0.17, 0.60, 0.065, 0.12, 0.06), (0, 120), (1, 120), 15)
    muddy(p, 0.90, 2, (0.66, 0.68, 0.74))

    def low(p_):
        k = smooth(0.94, 0.52, p_[:, 1]) * (0.20 + 0.72 * smooth(-0.08, 0.10, p_[:, 2]))
        s = smooth(-0.10, 0.10, p_[:, 0])
        return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}

    rows, cols = (np.unique(np.linspace(0, n - 1, (n - 1) // w.plain + 1).round().astype(int)) for n in q.shape[:2])
    q = q[rows][:, cols]
    w.part.sheet(q, 0.011, p, low, away=middle_of(q), lining_patch=w.patch(40, 40, (0, 64)), closed=True)
    # The sash, and the long green stole down its front.
    ys = 1.010 + 0.040 * np.array([0.9, 0.6, 0, -0.6, -0.9])
    q = np.stack([trunk(around(57), y, 0.030 + e) for y, e in zip(ys, (0, 0.010, 0.013, 0.010, 0))])
    p = w.patch(700, 80, TRIM)
    pen(p, [[(0, v), (0.25, v + 0.06), (0.5, v - 0.02), (0.75, v + 0.05), (1, v)] for v in (0.3, 0.55, 0.75)], 6, SEAM)
    w.part.sheet(q, 0.009, p, "hips", away=np.stack([ys * 0, ys, ys * 0], 1), closed=True)
    # It lies on the robe and goes where that goes, or the one would come through the other.
    under_ = hem[:29]
    wide = np.linspace(-1, 1, 9)[None] * (0.068 - 0.006 * np.linspace(0, 1, 29)[:, None])
    q = np.stack([np.stack([np.interp(wide[k], row[40:89, 0], row[40:89, i]) for i in range(3)], -1) for k, row in enumerate(under_)])
    q[..., 2] = np.maximum(q[..., 2], (np.roll(q[..., 2], 1, 1) + np.roll(q[..., 2], -1, 1)) / 2) + 0.016 + 0.020 * smooth(0.12, 0, np.linspace(0, 1, 29))[:, None]
    q[-1, :, 1] += ragged(9, 4, 0.05, 2)
    p = w.patch(220, 860, TRIM)
    weave(p, 23, 0.02)
    p.line([(0.09, 0), (0.09, 1)], 0.05, (1, 110)).line([(0.91, 0), (0.91, 1)], 0.05, (1, 110))
    tone(p, [wedge(0.35, 0.05, 0.3, 1, 0.14), wedge(0.72, 0.2, 0.76, 1, 0.12)], CLOTH)
    # A skull with a flame over it, three times.
    for v in (0.26, 0.52, 0.78):
        p.dot(0.5, v, 0.15, (1, 100), squash=0.9).rect(0.42, v, 0.58, v + 0.045, (1, 100))
        for d in (-1, 1):
            p.dot(0.5 + d * 0.065, v, 0.042, TRIM)
        p.poly([(0.40, v - 0.045), (0.46, v - 0.085), (0.50, v - 0.125), (0.55, v - 0.080), (0.60, v - 0.045), (0.5, v - 0.055)], (1, 100))
    w.part.sheet(q, 0.009, p, low, away=middle_of(q, -0.2) * [0, 1, 0], lining_patch=w.patch(30, 30, (1, 80)))


def sleeves(w):
    """Wide as sacks at the wrist: what hangs down there is behind the arm in the way it is modelled."""
    m = w.part.mark()
    t = np.linspace(0, 1, 26)
    x = 0.135 + t * 0.595
    a = around(41)
    f = curve([0, 0.12, 0.35, 0.62, 0.85, 1], [[0.066, 0.064, 0.064], [0.078, 0.074, 0.074], [0.068, 0.064, 0.070], [0.072, 0.066, 0.110], [0.080, 0.070, 0.190], [0.086, 0.072, 0.250]])(t)
    c, s = np.cos(a)[None], np.sin(a)[None]
    back = np.where(s < 0, f[:, 2:], f[:, 1:2])
    wave = 1 + 0.05 * np.sin(t[:, None] * 30 + 2 * np.sin(a)) * smooth(0.1, 0.25, t[:, None])
    q = np.stack([x[:, None] + 0.030 * np.clip(-s, 0, 1) * smooth(0.7, 1, t[:, None]), SHOULDER[1] + f[:, :1] * c * wave, SHOULDER[2] + back * s * wave], -1)
    q[-1, :, 0] += ragged(41, 6, 0.035, 4) * np.clip(-s[0], 0.2, 1)
    q[:, -1] = q[:, 0]
    p = w.patch(800, 560, MAIN)
    weave(p, 25, 0.008)
    folds(p, q, CLOTH, SEAM, wide=4, depth=0.0024, ink_at=0.0045, pen_width=7, least=4)
    tone(p, [[(0.0, 0.0), (0.24, 0.0), (0.24, 0.9), (0.0, 0.9)], wedge(0.55, 0.9, 0.6, 0.35, 0.06), wedge(0.85, 0.9, 0.82, 0.45, 0.05)], CLOTH)
    p.rect(0, 0.885, 1, 0.965, TRIM)
    p.line([(0, 0.885), (1, 0.885)], 0.007, (1, 90))
    near = lambda p_: {**on_arm(p_), "leftHand": 0 * p_[:, 0], "leftLowerArm": smooth(ELBOW[0] - 0.05, ELBOW[0] + 0.05, p_[:, 0]), "leftUpperArm": smooth(0.15, 0.24, p_[:, 0]) * (1 - smooth(ELBOW[0] - 0.05, ELBOW[0] + 0.05, p_[:, 0])), "chest": 1 - smooth(0.15, 0.24, p_[:, 0])}
    line = np.stack([x, x * 0 + SHOULDER[1], x * 0 + SHOULDER[2]], 1)
    w.part.sheet(q, 0.010, p, near, away=line, lining_patch=w.patch(40, 40, (0, 58)), closed=True)
    w.part.mirror(m)


def sign(p, colour):
    """The skull with a flame over it, as on the stole, large on his back; the thread has come loose in places."""
    for turn_ in (0.0, 1.0):  # the middle of the back is where the picture ends and begins
        at = lambda x, y: (turn_ + x / p.w, 0.41 + y / p.h)
        shape = [(-34, -6), (-30, -32), (-14, -46), (14, -46), (30, -32), (34, -6), (24, 14), (17, 18), (17, 36), (-17, 36), (-17, 18), (-24, 14)]
        p.poly([at(*c) for c in shape], colour)
        for m in (-1, 1):
            p.poly([at(m * x, y) for x, y in ((6, -8), (22, -16), (25, 0), (12, 6))], MAIN)
        p.poly([at(0, 6), at(5, 16), at(-5, 16)], MAIN)
        for x in (-9, 0, 9):
            p.line([at(x, 24), at(x, 38)], 0.0035, MAIN)
        p.poly([at(*c) for c in ((-30, -56), (-20, -84), (-10, -72), (0, -112), (12, -76), (22, -90), (30, -56), (0, -62))], colour)
        for m in (-1, 1):  # rays to both sides
            for k, long in enumerate((62, 48, 36)):
                y = -26 + k * 24
                p.poly([at(m * 46, y - 4), at(m * (46 + long), y + 1), at(m * 46, y + 6)], colour)
    raised(p, [[(0.02, 0.35), (0.02, 0.42), (0.02, 0.48)], [(0.98, 0.35), (0.98, 0.42), (0.98, 0.48)]], 1.2, 40, 8)


def mantle(w, ink=MAIN, line=TRIM):
    q = torn_hem(closed(hung("boneclothes-mantle", (22, 97))), 3, 0.060, 6, 3, ring=True)
    p = cloth(w, q, (1200, 420), ink, 27, 7, 0.12)
    p.line([(0, 0.80), (1, 0.80)], 0.014, line)
    p.line([(0, 0.70), (1, 0.70)], 0.004, line)
    p.emboss(lambda u, v: 1.8 * (np.abs(v - 0.80) < 0.020) + 1.2 * (np.abs(v - 0.70) < 0.008))
    if ink == MAIN:
        sign(p, line)

    def near(p_):
        # It fell over arms that hang: it is already where they are.
        k = 0.16 * smooth(0.18, 0.28, np.abs(p_[:, 0])) * smooth(1.51, 1.36, p_[:, 1])
        up = 0.6 * smooth(1.45, 1.52, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": (1 - k) * (1 - up), "neck": (1 - k) * up, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    w.part.sheet(q, 0.011, p, near, away=middle_of(q), lining_patch=w.patch(40, 40, (0, 70)), closed=True)
    # Fingers on a string: whose, nobody asks.
    a = np.linspace(-1.05, 1.05, 30)
    columns = np.linspace(-math.pi, math.pi, q.shape[1])

    def front(a_, dip):
        """On the mantle, `dip` down it."""
        a_, dip = np.atleast_1d(a_), np.atleast_1d(dip)
        c, y = np.interp(a_, columns, np.arange(len(columns))), 1.490 - dip
        at = np.array([[np.interp(-y_, -q[:, int(round(c_)), 1], q[:, int(round(c_)), k_]) for k_ in range(3)] for c_, y_ in zip(c, y)])
        return at + unit(at * [1, 0, 1]) * 0.016

    string = np.array(bent(front(a, 0.150 * np.cos(a * 1.4) ** 2)[::3], 30))
    hold = "chest"
    w.part.tube(string, 0.0055, w.patch(16, 60, STRAP), hold, sides=5)
    bone = w.patch(40, 80, OWN)
    tone(bone, [[(0.52, 0), (0.93, 0), (0.93, 1), (0.52, 1)]], bones.SHADE)
    for u, long in ((-0.72, 0.050), (-0.44, 0.062), (-0.15, 0.075), (0.15, 0.082), (0.44, 0.060), (0.72, 0.052)):
        top = front(u, 0.150 * np.cos(u * 1.4) ** 2)[0]
        w.part.tube(top + [0, 0.006, 0.006] - np.linspace(0, 1, 8)[:, None] * [0, long, -0.022], 0.0115 * np.array([1, 1.15, 0.8, 0.68, 0.68, 0.8, 1.15, 0.9]), bone, hold, sides=7)


def priest():
    from pack import Entry

    w = Wear("outfit:priest")
    jaw(w.part, OWN, 0.002)
    headdress(w)
    robe(w)
    sleeves(w)
    mantle(w)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")
