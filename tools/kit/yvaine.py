"""Yvaine, quartermaster of the tailors, quiet and proud, who knows your size at a glance and tells you so: mid thirties, deep brown skin,
amber eyes, long straight hair under a printed headwrap.

A long dress of her own cut in magenta with a cream sash, a teal shawl over one shoulder, a pincushion at her wrist. Made on the usual body
like all who have one of their own (`bodies.ts`).
"""

import math

import numpy as np

import heroes
import legwear
import planes
import pleats
import relief
import scarves
import uniform
from body import CHIN, SHOULDER, angles, arm_radius, arm_z, on_torso, ring, torso, trunk
from drawn import tone, wedge
from hair import eased
from herohair import Wig
from mesh import TAU, curve, smooth, spline, unit
from outfits import D, stitches, weave
from planes import U
from saffi import on_back

ROSE, ROSE_LIGHT, ROSE_DARK, ROSE_SHADE = "#95486c", "#b06688", "#622c49", (0.76, 0.68, 0.80)
CREAM, CREAM_LOW, CREAM_SHADE = "#ece0c2", "#b8a684", (0.86, 0.82, 0.82)
TEAL, TEAL_DARK, TEAL_SHADE = "#3f8c8a", "#275e60", (0.70, 0.78, 0.80)
PLUM, SHOE, SHOE_DARK, SOLE = "#8f4a86", "#4a3029", "#35221d", "#1f1512"

ROWS = heroes.ROWS
EAR = np.array([0.0785, CHIN + 0.0875, -0.0095])
JAW = planes.under_chin(planes.serene, 0.0008, ends=(70, 20), high=0.0210, dark=0.38)
build = heroes.fitted(planes.serene, 0.0)
bare = heroes.bare
WAIST, HEM = 1.045, 0.105


def surface(a, h):
    return planes.serene().surface(a, h)


# --- the dress ------------------------------------------------------------------------------------------------------------

PULLS = [([(-68, 0.30), (-50, 0.42), (-32, 0.46)], 0.005, 0.013), ([(68, 0.30), (50, 0.42), (32, 0.46)], 0.005, 0.013), ([(-70, 0.66), (-48, 0.76), (-24, 0.78)], 0.005, 0.012), ([(72, 0.70), (50, 0.79), (26, 0.80)], 0.005, 0.012),
         ([(118, 0.60), (136, 0.76), (158, 0.80)], 0.005, 0.013), ([(-118, 0.62), (-136, 0.77), (-160, 0.81)], 0.005, 0.013)]


def neckline(a):
    return 1.394 - 0.126 * np.clip(1 - np.abs(a) / 42, 0, 1) ** 0.95


def bodice(s):
    # Her skin in the neckline.
    a, t = np.linspace(-48, 48, 25), np.linspace(0, 1, 12)
    aa, tt = np.meshgrid(a, t)
    skin = s.patch(200, 200, (2, 200)).shade(lambda u, v: 1.02 - 0.10 * smooth(0.6, 1.0, v))
    y = 1.425 - 0.165 * tt
    s.part.grid(torso(aa * D, y, 0.0018), skin, trunk, away=np.stack([t * 0, y.mean(1), t * 0], 1))
    p = s.patch(1200, 520, ROSE)
    weave(p, 3, 0.012)
    u = lambda c: (c + 180) / 360
    tone(p, [wedge(u(w[0][0]), w[0][1], u(w[-1][0]), w[-1][1] + 0.09, 0.022) for w, _, _ in PULLS], ROSE_SHADE)
    relief.creased(p, [[(u(c), v) for c, v in w] for w, _, _ in PULLS], 8, 0.5, 0.70)
    relief.creased(p, [[(u(m * 40), 0.02), (u(m * 34), 0.36), (u(m * 26), 0.70), (u(m * 24), 1.0)] for m in (-1, 1)] + [[(u(m * 146), 0.04), (u(m * 154), 0.5), (u(m * 158), 1.0)] for m in (-1, 1)], 5, 1.0, 0.68)
    relief.creased(p, [[(u(4), 0.0), (u(4), 0.5), (u(4), 1.0)]], 7, 1.3, 0.56)
    stitches(p, [(0.0, 0.030), (0.40, 0.030), (0.47, 0.034), (0.5, 0.038), (0.53, 0.034), (0.60, 0.030), (1, 0.030)], ROSE_LIGHT, 0.0018, 150)
    s.wrap(WAIST - 0.012, neckline, lambda a, t: 0.0115 + 0.002 * smooth(0.9, 1.0, t) - relief.creases(a, t, PULLS, 0.34), p, rows=26, cols=97)
    for y in (1.262, 1.212, 1.162, 1.112):
        at, f = on_torso(0.0, y, 0.0128)
        s.knob(at, f, 0.0084, s.plain(ROSE_DARK), trunk, 0.5)
        s.knob(at + f[2] * 0.0022, f, 0.0056, s.plain(ROSE_LIGHT), trunk, 0.5)


FALLS = ((-160, 0.030, 0.04, 1, 4), (-126, 0.026, 0.0, 1, -4), (-92, 0.024, 0.10, 1, 3), (-58, 0.024, 0.04, 1, 4), (-22, 0.022, 0.16, 1, 3), (16, 0.022, 0.10, 1, -3), (52, 0.025, 0.03, 1, -4), (88, 0.024, 0.12, 1, -3), (124, 0.027, 0.0, 1, 4), (158, 0.030, 0.05, 1, -4))


def skirt_at(a, y, out=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    d = np.maximum(WAIST - y, 0)
    half = curve([0, 0.08, 0.16, 0.7, 1.0], [0.136, 0.160, 0.172, 0.176, 0.176])(d) + 0.013 + 0.095 * d
    front = curve([0, 0.08, 0.16, 0.7, 1.0], [0.090, 0.104, 0.118, 0.126, 0.126])(d) + 0.013 + 0.135 * d
    rear = curve([0, 0.08, 0.16, 0.7, 1.0], [0.086, 0.112, 0.126, 0.130, 0.130])(d) + 0.013 + 0.170 * d
    lift = out - pleats.dips(a, d / (WAIST - HEM), FALLS)
    x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
    return np.stack([x, y, z], -1)


def skirt(s):
    a, t = np.linspace(-180, 180, 109), np.linspace(0, 1, 28)
    aa, tt = np.meshgrid(a, t)
    y = WAIST - (WAIST - HEM) * tt * pleats.hem(aa, 0.7, 0.008, FALLS)
    q = skirt_at(aa, y)
    q[:, -1] = q[:, 0]
    p = s.patch(1700, 900, ROSE)
    weave(p, 5, 0.012)
    pleats.drawn(p, FALLS, ROSE_SHADE, 6, 0.034)
    relief.strapped(p, [(0.955, 0.985)], ROSE_DARK, 1.0)
    stitches(p, [(0, 0.945), (0.5, 0.945), (1, 0.945)], CREAM_LOW, 0.0018, 190)
    s.part.sheet(q, 0.006, p, s.low, away=np.stack([t * 0, y.mean(1), t * 0], 1), lining_patch=s.plain(ROSE_DARK), closed=True, as_one=True, ink=0.0)


def sash(s):
    uniform.sash(s, (CREAM, CREAM_SHADE, CREAM_LOW), WAIST + 0.006)
    silk = s.patch(300, 700, CREAM)
    weave(silk, 15, 0.012)
    relief.creased(silk, [[(0.40, 0.05), (0.46, 0.5), (0.42, 0.95)], [(0.62, 0.05), (0.58, 0.4), (0.63, 0.8)]], 7, 1.0, 0.76)
    # Its ends lie on the skirt and go with it.
    for c, long, m in ((1, 0.40, -1), (7, 0.47, 1)):
        k, t = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 16))
        y = 1.030 - long * t - 0.012 * k * m * t
        half = 1.6 + 6.0 * t**0.5 * (1 - 0.32 * t)
        s.part.sheet(skirt_at(c + m * 3.0 * t + k * half, y, 0.013 + 0.010 * smooth(0, 0.2, t) + 0.004 * np.cos(4 * k + 5 * t)), 0.003, silk, s.low, away=(0, 0.9, 0), lining_patch=s.plain(CREAM_LOW))
    # The bow's one loop.
    at, f = on_torso(5 * D, 1.035, 0.032)
    side, up, out = f
    loop = spline(np.array([at, at + side * 0.030 + up * 0.012 + out * 0.012, at + side * 0.052 - up * 0.010 + out * 0.012, at + side * 0.030 - up * 0.024 + out * 0.008, at]), 14)
    s.band(loop, np.repeat(up[None], 14, 0) * 0.3 + out, 0.022, 0.003, silk, trunk, whole=True)


# --- shawl and pincushion ---------------------------------------------------------------------------------------------------


def shawl(s):
    scarves.cowl(s, [(0.086, 0.078, 0.082, 1.392, 1.346, 1.402), (0.092, 0.092, 0.088, 1.414, 1.362, 1.421), (0.106, 0.108, 0.099, 1.420, 1.363, 1.424), (0.124, 0.122, 0.104, 1.411, 1.350, 1.411), (0.130, 0.126, 0.105, 1.402, 1.336, 1.397),
                     (0.138, 0.133, 0.108, 1.403, 1.331, 1.393), (0.150, 0.138, 0.115, 1.394, 1.313, 1.378), (0.146, 0.124, 0.122, 1.376, 1.299, 1.362)], TEAL, TEAL_SHADE, TEAL_DARK, 5, 0.0024)
    # Its long end: over the left shoulder and down behind it to the knee.
    line = spline([[0.118, 1.412, -0.020], [0.128, 1.398, -0.112], [0.136, 1.290, -0.184], [0.146, 1.100, -0.202], [0.160, 0.900, -0.214], [0.174, 0.700, -0.248], [0.184, 0.520, -0.272]], 30)
    k = np.linspace(0, 1, 30)
    half = np.interp(k, [0, 0.10, 0.4, 1], [0.046, 0.066, 0.092, 0.122])
    w = np.linspace(-1, 1, 15)
    side = unit(np.array([1.0, 0, 0.42]))
    out = unit(np.array([0.36, 0.1, -1.0]))
    q = np.stack([[c + side * h * x + out * (0.013 * math.cos(x * 6.4 + 1.2 * ki + 0.6) * (0.25 + ki)) for x in w] for c, h, ki in zip(line, half, k)])
    q[-1, :, 1] += 0.030 * w + 0.010 * np.sin(5 * w)
    q[-2, :, 1] += 0.5 * (0.030 * w + 0.010 * np.sin(5 * w))
    p = s.patch(520, 1200, TEAL)
    weave(p, 41, 0.018)
    tone(p, [wedge(0.20, 0.10, 0.24, 1.0, 0.13), wedge(0.68, 0.06, 0.74, 1.0, 0.15)], TEAL_SHADE)
    relief.creased(p, [[(0.20, 0.10), (0.21, 0.5), (0.25, 0.97)], [(0.68, 0.06), (0.71, 0.5), (0.75, 0.97)], [(0.46, 0.02), (0.44, 0.18), (0.48, 0.34)]], 9, 1.1, 0.66)
    stitches(p, [(0.03, 0.02), (0.03, 0.5), (0.03, 0.975), (0.5, 0.975), (0.97, 0.975), (0.97, 0.5), (0.97, 0.02)], "#7fc0b8", 0.0040, 130)
    joints = [line[i] for i in (4, 11, 17, 23, 29)]
    ends = np.array([j[1] for j in joints])
    near = s.chains("shawl", [joints], lambda v: (v[:, 0] * 0, np.interp(-v[:, 1], -ends, np.arange(5))), parent="chest", stiff=1.9, gravity=0.5, drag=0.42, radius=0.03)
    s.part.sheet(q, 0.005, p, near, away=line - out * 0.1, lining_patch=s.plain(TEAL_DARK))


def pincushion(s):
    m = s.part.mark()
    at = 0.572
    r = float(arm_radius(np.array(at)))
    c = np.array([at, SHOULDER[1], float(arm_z(np.array(at)))])
    b = angles(21)[:-1]
    o = np.stack([b * 0, np.cos(b), np.sin(b)], 1)
    s.band(c + o * (r + 0.0025), o, 0.0110, 0.0030, s.plain(CREAM_LOW), "leftLowerArm", loop=True)
    g = 0.06 * TAU
    out = np.array([0, math.cos(g), math.sin(g)])
    ax = np.stack([np.cross(out, [1.0, 0, 0]), [1.0, 0, 0], out])
    p = s.patch(160, 160, "#c78ab4")
    weave(p, 7, 0.03)
    relief.creased(p, [[(k / 6, 0.02), (k / 6, 0.5), (k / 6, 0.98)] for k in range(7)], 8, 1.2, 0.68)
    s.part.blob(c + out * (r + 0.0125), (0.0215, 0.0215, 0.0150), p, "leftLowerArm", axes=ax, n=10)
    heads = [s.plain(k) for k in ("#efe6d0", "#d8b25a", "#5fae9f")]
    for i, (x, y) in enumerate(((0.010, 0.004), (-0.008, 0.010), (0.001, -0.011), (-0.011, -0.004), (0.008, 0.013))):
        foot = c + out * (r + 0.024) + ax[0] * x + ax[1] * y
        lean = unit(out + ax[0] * x * 26 + ax[1] * y * 26)
        s.part.tube(np.array([foot, foot + lean * 0.009]), 0.0009, s.plain("#c4c6cc", "metal"), "leftLowerArm", sides=4)
        s.part.blob(foot + lean * 0.0105, (0.0028, 0.0028, 0.0028), heads[i % 3], "leftLowerArm", n=5)
    legwear.only(s, m, False)


def outfit():
    from outfits import Suit
    from pack import Entry

    s = Suit("outfit:yvaine")
    s.low = s.drops(WAIST, 0.090, (0.505, 0.15), (0.625, -0.22), HEM, 84, shins=(70, 96), soft=0.11, sides=(40, 108), belt=0.15, falls=(38, 62, 0.085))
    legwear.each(s, legwear.footwear, SHOE, 0.200, off=0.007, sole=SOLE, heel=0.026, cap=SHOE_DARK, counter=SHOE_DARK, thread="#7a5648")
    skirt(s)
    bodice(s)
    uniform.sleeves(s, ROSE, ROSE_LIGHT, ROSE_SHADE)
    sash(s)
    pincushion(s)
    shawl(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair and headwrap --------------------------------------------------------------------------------------------------------


def hair():
    h = Wig("yvaine", 97, [33, 31, 27, 24, 20, 12, 7, 5.0], base=200, ground=160, head=planes.serene())
    at = lambda a, y, o: h.skin(a, y, o)[0]
    spring = dict(stiff=4.8, gravity=0.18, drag=0.5, radius=0.006)
    rear = {c: eased(h.chain(f"back{i}", np.stack([at(c, 9, 5.0), *(on_back(180 + (c - 180) * 0.8, y, 0.018) for y in (1.31, 1.24, 1.17))]), rest=1, **spring)) for i, c in enumerate((140, 180, 220))}

    def fall(a, end, wide, lines, light, off, base, start=24):
        """Straight from under the wrap down over the shoulders."""
        h.base = base
        head = [at(a, start, 1.6 + 0.4 * off), at(a, 17, 4.0 + 0.8 * off)]
        mid = 180 + (a - 180) * 0.84
        low = [on_back(mid, y, 0.016 + 0.0034 * off + 0.034 * float(smooth(1.25, 1.36, y)) * float(smooth(138, 172, a))) for y in np.linspace(1.388, end, 6)]
        # Its own way from there to the shoulders: along the nape it would fall inwards first.
        head += [head[-1] + (low[0] - head[-1]) * k for k in (0.36, 0.70)]
        way = np.stack([*head, *low])
        for _ in range(3):
            way[2:-1] = 0.5 * way[2:-1] + 0.25 * (way[1:-2] + way[3:])
        way = spline(way, 24)
        up = unit(way * [1, 0, 1] + [0, 0, 0.004])
        h.skins = [h.painted(wide / 0.0085, lines, light, 0.8)]
        near = min(rear, key=lambda c: abs(c - a))
        h.blade(way, wide, raw=True, up=up, weights=rear[near], n=26, root=0.7, belly=0.60, tip=0.05, thick=0.30, cup=0.24, fine=2.4, straight=(0, 1), sides=8)

    b = np.linspace(104, 256, 19)
    inside = np.stack([at(b, v, o) for v, o in ((18, 2.6),)] + [on_back(180 + (b - 180) * 0.84, y, 0.012 + 0.027 * float(smooth(1.25, 1.36, y)) * smooth(138, 172, b)) for y in np.linspace(1.388, 1.330, 4)])
    inside = np.insert(inside, 1, (inside[0] + inside[1]) / 2, axis=0)
    for _ in range(2):
        inside[1:-1] = 0.5 * inside[1:-1] + 0.25 * (inside[:-2] + inside[2:])
    h.part.sheet(inside, 0.003, h.picture(60, 60, base=150), "head", away=np.stack([inside[:, 0, 0] * 0, inside[..., 1].mean(1), inside[:, 0, 0] * 0], 1))
    for a, end in ((114, 1.225), (134, 1.195), (156, 1.180), (180, 1.172), (204, 1.180), (226, 1.195), (246, 1.225)):
        fall(a, end, 0.033, 1, None, 0.0, 178)
    for a, end, wide, light in ((107, 1.240, 0.024, None), (124, 1.204, 0.029, (0.34, 0.03)), (145, 1.186, 0.031, None), (168, 1.168, 0.032, (0.36, 0.03)), (192, 1.174, 0.032, None), (215, 1.190, 0.030, (0.33, 0.03)), (236, 1.208, 0.028, None), (253, 1.240, 0.024, (0.34, 0.03))):
        fall(a, end, wide, 2, light, 1.5 + 0.7 * math.sin(3 * a), 202)
    # At the brow it is parted over her left eye and goes back under the wrap; a thin strand before each ear.
    h.base = 200
    for path, w in (([(3, 35.0, 1.0), (-4, 33.6, 1.8), (-10.5, 30.0, 2.0), (-15.0, 25.0, 1.8), (-17.0, 19.5, 1.4)], 2.6), ([(3, 35.0, 1.0), (8.0, 33.6, 1.8), (12.6, 30.6, 2.0), (15.8, 26.2, 1.8), (17.0, 21.0, 1.4)], 2.2)):
        h.put(path, w, 2, None, 0.6, front=True, whorl=False, root=0.8, belly=0.55, tip=1.6)
    for m, end in ((-1, 2.0), (1, 5.0)):
        h.put([(74 * m, 27, 1.0), (79 * m, 20, 2.2), (81 * m, 12, 2.8), (80 * m, end, 3.4)], 1.0, 1, None, 0.4, whorl=False, root=0.7, belly=0.45, tip=1.2)
    headwrap(h)
    return h


def blots(p, seed, n, long, big):
    """A print of large curved shapes, some of them hollow, none like the next. `long`: how many times longer than high the cloth is; `big`: half of one, as a share of its height."""
    rng = np.random.default_rng(seed)
    for k in range(n):
        u, v = (k + rng.uniform(0.2, 0.8)) / n, (0.20, 0.72, 0.45)[k % 3] + rng.uniform(-0.08, 0.08)
        turn, size, bend = rng.uniform(0, TAU), big * rng.uniform(0.8, 1.2), rng.uniform(0.5, 1.3)
        t = np.linspace(-1, 1, 9)
        x, y = size * t * 1.25, bend * size * (t**2 - 0.4)
        wide = size * 0.50 * np.sqrt(1 - 0.97 * t**2) * (1 + 0.5 * t * rng.choice([-1, 1]))
        edge = [*zip(x, y + wide), *zip(x[::-1], (y - wide)[::-1])]
        c, s = math.cos(turn), math.sin(turn)
        for g in (-1, 0, 1):
            p.poly([(u + g + (a * c - b * s) / long, v + a * s + b * c) for a, b in edge], PLUM)


def headwrap(h):
    """A broad band wound round over the brow and the tops of the ears, the cloth full above it, tucked in behind."""
    a = np.linspace(-180, 180, 73)
    b = np.abs(a)
    edge = np.interp(b, [0, 30, 60, 84, 110, 140, 180], [32.6, 31.0, 26.6, 23.4, 20.6, 17.0, 14.6])
    edge = np.convolve(np.r_[edge[-9:-1], edge, edge[1:9]], np.ones(9) / 9, "same")[8:-8]
    lean = 1.6 * np.sin(a * D + 0.5)
    # Above: a full crown that sits towards the back of her head.
    k = np.linspace(0, 1, 15)[:, None]
    from herohair import CROWN

    low = edge + 5.5
    base, n = h.skin(a[None], low + (41.0 - low) * k**0.8, 4.5 + 3.4 * np.sin(np.pi * np.clip(k * 0.62 + 0.1, 0, 1)) + 0.7 * np.sin(5 * a * D + 6 * k) * k * (1 - k) * 2)
    top = CROWN + np.array([0, 0.128 + 0.034, -0.030])
    k2 = smooth(0.62, 1.0, k)[..., None]
    dome = base * (1 - k2) + (top + (base - top) * (0.16 + 0.84 * (1 - k2))) * k2
    dome[:, -1] = dome[:, 0]
    p = h.part.atlas.patch(1100, 420).fill(CREAM)
    weave(p, 3, 0.012)
    blots(p, 4, 14, 3.6, 0.15)
    ways = [[(u, 0.10), (u + 0.02, 0.45), (u + 0.05, 0.85)] for u in (0.06, 0.21, 0.36, 0.50, 0.66, 0.82)]
    tone(p, [[(0, 0), (1, 0), (1, 0.16), (0.7, 0.13), (0.4, 0.17), (0, 0.14)]] + [wedge(w[0][0], w[0][1], w[-1][0], w[-1][1], 0.030) for w in ways], CREAM_SHADE)
    relief.creased(p, ways, 8, 0.9, 0.74)
    h.part.grid(dome, p, "head", away=CROWN + np.array([0, 0.03, 0]))
    # The band: two turns, the upper one laid over the lower on a slant.
    q = h.part.atlas.patch(1300, 260).fill(CREAM)
    weave(q, 9, 0.012)
    blots(q, 11, 22, 11.0, 0.30)
    fold = [(0.0, 0.50 + 0.10 * math.sin(0.4)), (0.25, 0.36), (0.5, 0.52), (0.75, 0.66), (1.0, 0.50 + 0.10 * math.sin(0.4))]
    tone(q, [[(u, v) for u, v in fold] + [(u, v + 0.13) for u, v in fold[::-1]], [(0, 0.90), (1, 0.90), (1, 1), (0, 1)]], CREAM_SHADE)
    relief.creased(q, [fold], 12, 1.7, 0.60)
    relief.creased(q, [[(0.56, 0.20), (0.66, 0.28), (0.74, 0.44)], [(0.30, 0.62), (0.40, 0.74), (0.47, 0.78)], [(0.08, 0.74), (0.18, 0.66), (0.24, 0.60)], [(0.86, 0.30), (0.93, 0.36), (0.98, 0.34)]], 8, 0.9, 0.74)
    t = np.linspace(0, 1, 13)[:, None]
    cut = np.interp((a + 180) / 360, *zip(*fold))[None]
    puff = 4.9 + 1.5 * np.sin(np.pi * t) ** 0.6 - 1.1 * np.exp(-(((t - cut) / 0.07) ** 2)) - 3.4 * smooth(0.90, 1.0, t)
    band = h.skin(a[None], edge + (9.6 + lean) * (1 - t), puff)[0]
    band[:, -1] = band[:, 0]
    h.part.sheet(band, 0.003, q, "head", away=np.stack([t[:, 0] * 0, band[..., 1].mean(1), t[:, 0] * 0 - 0.012], 1), lining_patch=h.part.atlas.patch(20, 20).fill(CREAM_LOW), closed=True)
