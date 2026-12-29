"""What people wear on their legs and feet, in a few cuts that several share: trousers with folds that are really there, strips of
cloth wound round the shin, slipped stockings; and shoes and boots with a sole, a heel and a toe of their own.

Both legs are made by themselves, for no two trouser legs fall alike: `each` calls a maker with the side.
"""

import math

import numpy as np

import relief
from body import _leg, angles, boot_point, leg, leg_point, leg_x, on_leg, shell
from hale import only
from mesh import TAU, smooth, spline, unit
from outfits import D, hip_weights, stitches, weave


def each(s, make, *args, **kw):
    for right in (False, True):
        m = s.part.mark()
        make(s, right, *args, **kw)
        only(s, m, right)


# --- folds -----------------------------------------------------------------------------------------------------------
#
# A fold is a ridge from one place on the leg to another, (angle, height) in degrees and metres: 0 in front, 90 outside.


def ridges(folds, a, y):
    """How far the cloth stands out there, in shares of a fold's height, and how deep it lies just below one."""
    high, low = np.zeros(a.shape), np.zeros(a.shape)
    for a0, y0, a1, y1, wide, much in folds:
        t = np.linspace(0, 1, 9)
        line = np.stack([a0 + (a1 - a0) * t, y0 + (y1 - y0) * t - 0.25 * abs(y1 - y0) * np.sin(t * math.pi) - 0.004 * np.sin(t * math.pi)], 1)
        best, where, above = np.full(a.shape, 9.0), np.zeros(a.shape), np.zeros(a.shape)
        for i in range(8):
            (ca, cy), (ea, ey) = line[i], line[i + 1]
            da, dy = ((a - ca + 180) % 360 - 180) * D * 0.075, y - cy
            la, ly = (ea - ca) * D * 0.075, ey - cy
            k = np.clip((da * la + dy * ly) / (la * la + ly * ly), 0, 1)
            d = np.hypot(da - k * la, dy - k * ly)
            near = d < best
            best, where, above = np.where(near, d, best), np.where(near, t[i] + k / 8, where), np.where(near, dy - k * ly, above)
        ends = np.sin(np.clip(where, 0.06, 0.94) * math.pi) ** 0.6
        high = high + much * ends * np.exp(-((best / wide) ** 2))
        low = low + much * ends * np.exp(-(((above + 1.25 * wide) / (0.55 * wide)) ** 2)) * (best < 2.2 * wide)
    return high, np.clip(low, 0, 1.2)


# Where cloth folds on a leg that carries somebody about: from the crotch, over and behind the knee.
WORN = (
    [(-75, 0.88, 35, 0.745, 0.021, 0.8), (-90, 0.76, 0, 0.670, 0.018, 0.55), (-85, 0.625, 60, 0.560, 0.020, 0.9), (85, 0.560, -45, 0.500, 0.018, 1.0), (120, 0.560, 245, 0.505, 0.019, 1.1), (235, 0.625, 115, 0.580, 0.018, 0.7)],
    [(-70, 0.85, 50, 0.71, 0.021, 0.9), (-95, 0.735, 5, 0.640, 0.018, 0.55), (80, 0.640, -65, 0.570, 0.020, 1.0), (-80, 0.555, 50, 0.500, 0.018, 0.9), (245, 0.570, 120, 0.515, 0.019, 1.1), (118, 0.620, 230, 0.590, 0.018, 0.6)],
)


def heaped(top, n=2, step=0.036, much=1.0, wide=0.017):
    """Folds that lie over each other above a boot or a band at the height `top`."""
    out = ([], [])
    for side in (0, 1):
        for k in range(n):
            y = top + 0.018 + step * k
            for j, c in enumerate((20, 140, 260)):
                c = c + 47 * k + 65 * side
                lean = (0.012, -0.016, 0.009)[(j + k + side) % 3]
                out[side].append((c - 62, y + lean, c + 62, y - lean, wide, much * (1 - 0.18 * k)))
    return out


def trousers(s, right, colour, low, off, folds, seed=4, depth=0.0130, gather=0.0, thread=None, cols=31, rows=32, patches=()):
    """`off(y)`: how loose they are at a height. `gather`: how many pleats run up from the lower end."""
    lines = [*WORN[right], *(folds[right] if folds else ())]
    y = np.linspace(0.945, low, rows)
    aa, yy = np.meshgrid(angles(cols), y)
    high, _ = ridges(lines, np.degrees(aa), yy)
    pleat = np.cos(aa * gather) * smooth(low + 0.10, low + 0.015, yy) * 0.0035 if gather else 0
    q = leg_point(aa, yy, np.asarray(off(yy)) + depth * high + pleat)
    q[:, -1] = q[:, 0]
    p = s.patch(400, 700, colour)
    weave(p, seed + right, 0.020)
    u, v = p.grid()
    a, h = (u - 0.5) * 360, 0.945 + (low - 0.945) * v
    hi, lo = ridges(lines, a, h)
    p.shade(1 + 0.05 * np.clip(hi, 0, 1) - 0.34 * smooth(0.25, 0.75, lo))
    p.shade(1 - 0.18 * smooth(0.16, 0.0, np.abs(u - 0.25)) * smooth(0.55, 0.2, v))  # between the legs
    if gather:
        p.shade(1 - 0.22 * smooth(-0.2, -0.95, np.cos(a * D * gather)) * smooth(low + 0.085, low + 0.01, h))
    relief.creased(p, [[(0.75, 0.0), (0.752, 0.5), (0.75, 1.0)]], 6, 1.1, 0.72)
    if thread:
        stitches(p, [(0.768, 0.01), (0.77, 0.5), (0.768, 0.99)], thread, 0.0055, 54)
    for at, corners, stuff in patches:
        if at == right:
            relief.mended(p, corners, stuff, thread or "#8a7a64", 1.0)
    s.part.grid(q, p, leg, away=np.stack([leg_x(y), y, _leg(y)[:, 3]], 1))


def tucked(s, colour, top, loose=1.0, gather=9, bulge=1.0, seen=False, **kw):
    """Wide ones, stuffed into boots of the height `top` and hanging over them. `seen`: no coat hides their upper part."""
    off = lambda y: 0.004 + loose * (0.006 + 0.012 * smooth(0.86, 0.66, y)) + bulge * 0.020 * np.exp(-(((y - top - 0.055) / 0.050) ** 2)) - (0.012 + 0.018 * loose) * smooth(top + 0.012, top - 0.020, y)
    (cut if seen else seat)(s, colour)
    each(s, trousers, colour, top - 0.025, off, heaped(top), gather=gather, **kw)


def slim(s, colour, top, **kw):
    """Close ones, for high boots."""
    seat(s, colour)
    each(s, trousers, colour, top - 0.030, lambda y: 0.0055 - 0.009 * smooth(top + 0.02, top - 0.01, y), None, depth=0.0085, **kw)


def tied(s, colour, at, **kw):
    """Gathered into a band below the knee, at the height `at`."""
    off = lambda y: 0.007 + 0.010 * smooth(0.80, 0.60, y) + 0.016 * np.exp(-(((y - at - 0.045) / 0.040) ** 2)) - 0.020 * smooth(at + 0.010, at - 0.025, y)
    seat(s, colour)
    each(s, trousers, colour, at - 0.020, off, heaped(at, 2), gather=8, **kw)


def falling(s, colour, low=0.095, **kw):
    """Straight ones that fall over the shoe and break there."""
    off = lambda y: 0.007 + 0.013 * smooth(0.75, 0.30, y) + 0.006 * smooth(0.20, low, y)
    seat(s, colour)
    each(s, trousers, colour, low, off, heaped(low + 0.012, 3, 0.034), **kw)


def seat(s, colour, seed=5):
    p = s.patch(300, 120, colour)
    weave(p, seed)
    p.shade(lambda u, v: 1 - 0.10 * smooth(0.30, 0.85, v))
    shell(s.part, np.linspace(1.03, 0.842, 9), 0.004, p, weights=hip_weights)


def cut(s, colour, waist=1.050, off=0.0115, thread=None, seed=5):
    """`seat` for trousers that are seen up to their waistband: with a fly, side seams and darts, running into both legs without an edge."""
    b = s.patch(900, 300, colour)
    weave(b, seed, 0.02)
    u = lambda a: (a + 180) / 360
    relief.creased(b, [[(0, 0.16), (0.5, 0.16), (1, 0.16)], [(0.5, 0.17), (0.501, 0.6), (0.5, 1.0)], [(u(12), 0.18), (u(11.5), 0.50), (u(1), 0.72)], [(u(90), 0.17), (u(90), 1.0)], [(u(-90), 0.17), (u(-90), 1.0)], [(u(150), 0.17), (u(149), 0.44)], [(u(-150), 0.17), (u(-149), 0.44)]], 5, 1.0, 0.72)
    relief.creased(b, [[(u(m * 6), 0.86), (u(m * 22), 0.70), (u(m * 44), 0.62)] for m in (-1, 1)], 7, 0.9, 0.74)
    s.wrap(0.815, waist, lambda a, t: off - 0.009 * smooth(0.55, 0.86, t) - 0.055 * smooth(0.84, 1.0, t), b, rows=18, cols=49, weights=hip_weights)


def wound(s, right, colour, top=0.44, low=0.115, turns=8, off=0.007, seed=11, knot="#2c2624"):
    """A strip of cloth wound up the shin, each turn over the last, its end tucked under a cord below the knee."""
    per, cols = 4, 29
    pitch = (top - low) / turns
    a = angles(cols)
    k = np.arange(turns * per + 1)
    way = -1 if right else 1
    q, vs = [], []
    for i in k:
        for edge in ((0, 1) if i % per == 0 and 0 < i < turns * per else (0,)):
            s_ = (i % per) / per if not (i % per == 0 and edge == 0 and i) else 1.0
            y = np.clip(top - pitch * (i / per + way * a / TAU), low, top)
            q.append(boot_point(a, y, off + 0.0065 * s_))
            vs.append(i / (turns * per) + 1e-4 * edge)
    q = np.array(q)
    p = s.patch(420, 520, colour)
    weave(p, seed + right, 0.03)
    u, v = p.grid()
    x = v * turns
    t = x - np.floor(x)
    # The free edge of each turn stands off, with its shade on the next; a few creases run along.
    p.shade((1 - 0.42 * smooth(0.14, 0.0, t)) * (1 + 0.05 * smooth(0.7, 0.98, t)))
    relief.creased(p, [[(0.1 + 0.27 * (i % 3), (i + 0.42 + 0.2 * (i % 2)) / turns), (0.3 + 0.27 * (i % 3), (i + 0.55) / turns), (0.44 + 0.27 * (i % 3), (i + 0.40) / turns)] for i in range(turns)], 6, 1.0, 0.74)
    s.part.grid(q, p, leg, vs=np.array(vs), away=np.stack([leg_x(q[:, 0, 1]), q[:, 0, 1], np.zeros(len(q))], 1))
    cord = s.plain(knot)
    for h in (top - 0.006, top - 0.018):
        s.leg_belt(h, 0.009, 0.006, off + 0.006, cord, tilt=0.004)
    at, f = on_leg(62 * D, top - 0.012, off + 0.014)
    s.part.blob(at, (0.010, 0.009, 0.007), cord, leg, axes=f, n=5)
    for m, long in ((-1, 0.050), (1, 0.068)):
        line = np.array([at, at + f[0] * 0.010 * m - f[1] * long * 0.5 + f[2] * 0.004, at + f[0] * 0.013 * m - f[1] * long])
        s.part.tube(spline(line, 5), 0.0036, cord, leg, sides=5)


def stocking(s, right, colour, top=0.50, low=0.11, off=0.004, slip=(), seed=21, ribs=30):
    """Knitted, ribbed; `slip`: folds where it has slid down."""
    y = np.linspace(top, low, 24)
    aa, yy = np.meshgrid(angles(25), y)
    high, _ = ridges(slip, np.degrees(aa), yy)
    q = boot_point(aa, yy, off + 0.011 * high)
    q[:, -1] = q[:, 0]
    p = s.patch(360, 480, colour)
    relief.ribbed(p, ribs, 1.6 if ribs == 30 else 0.3, 44 if ribs == 30 else 0)
    u, v = p.grid()
    hi, lo = ridges(slip, (u - 0.5) * 360, top + (low - top) * v)
    p.shade(1 + 0.05 * np.clip(hi, 0, 1) - 0.36 * smooth(0.25, 0.75, lo))
    s.part.grid(q, p, leg, away=np.stack([leg_x(y), y, 0 * y], 1))


# --- shoes and boots ----------------------------------------------------------------------------------------------------


def lifted(z, heel):
    """How high the sole's underside is over the floor, along the foot: the toe springs a little, the waist lies as high as the heel."""
    return heel * smooth(0.045, -0.005, z) + 0.007 * smooth(0.115, 0.165, z)


def footwear(s, right, colour, top, off=0.006, sole="#2a1d18", heel=0.020, cap=None, counter=None, strap=None, clasp=None, cuff=None, laces=None, peak=0.0, flare=0.0, garters=(), slouch=(), thread="#9a7a58", seed=8, cols=27, rows=20):
    """One boot. `top`: its height, `peak`: how much higher it is in front; `heel`: how high it stands behind. `cap`, `counter`: the
    colours of a second leather over the toes and round the heel; `strap`: one over the instep; `slouch`: folds round the ankle;
    `flare`: how far its top stands off the leg; `garters`: heights of straps round the shin, buckled outside, in `strap`'s colour;
    `cuff`: (colour, how deep) of a turned-down top; `laces`: their colour."""
    a = angles(cols)
    front = np.exp(-((a / 0.95) ** 2))
    low = np.array([0.006, 0.014, 0.026, 0.040, 0.052, 0.064, 0.078, 0.094, 0.112])
    k = np.linspace(0, 1, max(3, rows - len(low)))
    y = np.concatenate([np.repeat(low[:, None], cols, 1), 0.130 + (top + peak * front - 0.130) * k[:, None]])[::-1]
    aa = np.broadcast_to(a, y.shape)
    ankle = -0.0035 * np.exp(-(((y - 0.135) / 0.030) ** 2))  # it is narrowest there
    calf = 0.007 * np.exp(-(((y - 0.30) / 0.075) ** 2)) * smooth(-0.2, -1.0, np.cos(aa))
    calf = calf + flare * smooth(top - 0.16, top, y)
    folds = [*slouch, (-70, 0.150, 60, 0.128, 0.0085, 0.8), (75, 0.182, -40, 0.160, 0.0085, 0.6), (150, 0.165, 235, 0.140, 0.0085, 0.6)]
    high, _ = ridges(folds, np.degrees(aa), y)
    surface = lambda aa, y, out=0.0: _raised(boot_point(aa, y, out), heel)
    q = surface(aa, y, off + ankle + calf + 0.0065 * high)
    q[:, -1] = q[:, 0]
    p = s.patch(420, 520, colour)
    weave(p, seed + right, 0.05)
    u, v = p.grid()
    # The picture's height follows the rows, as the surface does.
    h = np.interp(v[:, 0], np.linspace(0, 1, len(y)), y[:, cols // 2 if peak == 0 else 0])[:, None] * np.ones_like(v)
    hi, lo = ridges(folds, (u - 0.5) * 360, h)
    p.shade((1.05 - 0.16 * smooth(0.10, 0.02, h)) * (1 + 0.06 * np.clip(hi, 0, 1) - 0.36 * smooth(0.25, 0.75, lo)))
    row = lambda y_: float(np.interp(-y_, -h[:, 0], v[:, 0]))
    relief.creased(p, [[(0.25, 0.02), (0.26, row(0.2)), (0.22, row(0.075))], [(0.75, 0.02), (0.74, row(0.2)), (0.78, row(0.075))]], 7, 1.2, 0.62)
    stitches(p, [(0.765, 0.03), (0.755, row(0.2)), (0.795, row(0.08))], thread, 0.0052, 32)
    if laces:
        for i, h_ in enumerate(np.linspace(0.095, top + peak - 0.022, 6 if top > 0.2 else 4)):
            v0 = row(h_)
            p.line([(0.448, v0), (0.552, v0 - 0.045)], 0.011, laces).line([(0.552, v0), (0.448, v0 - 0.045)], 0.011, laces)
        relief.creased(p, [[(0.43, 0.02), (0.432, row(0.09))], [(0.57, 0.02), (0.568, row(0.09))]], 6, 1.2, 0.62)
    away = np.stack([leg_x(y[:, 0]), y[:, 0], np.where(y[:, 0] < 0.1, 0.03, 0.0)], 1)
    s.part.grid(q, p, leg, away=away)
    if not cuff:  # its rim, and the dark inside
        rim = surface(a, y[0], off + 0.001)
        s.part.tube(rim[:-1], 0.0042, s.plain(colour), leg, sides=6, loop=True)
    over = lambda angles_, heights, colour_, out, n: _overlay(s, surface, angles_, heights, colour_, out, thread, n + seed)
    if cap:
        over((-46, 46), (0.060, 0.010), cap, off + 0.0010, 1)
    if counter:
        over((122, 238), (0.098, 0.010), counter, off + 0.0010, 2)
    _soled(s, sole, off, heel)
    for h_ in garters:
        t = np.linspace(-math.pi, math.pi, 33)
        hs = h_ + 0.006 * np.cos(t + 0.6)
        extra = np.interp(h_, y[::-1, 0], (ankle + calf)[::-1, 0])
        line = surface(t, hs, off + 0.004 + max(0.0, float(extra)))
        out = np.stack([line[:, 0] - leg_x(h_), 0 * t, line[:, 2]], 1)
        s.band(line, out, 0.016, 0.004, s.plain(strap), leg)
        if clasp is not None:
            i = 24
            o = unit(out[i])
            side = unit(np.cross([0, 1.0, 0], o))
            s.buckle(line[i] + o * 0.004, np.stack([side, np.cross(o, side), o]), 0.009, 0.010, clasp, leg, 0.0023)
    if strap and not garters:
        t = np.linspace(-118, 118, 27) * D
        hs = 0.088 + 0.018 * (1 - np.cos(t)) * 0.5
        line = surface(t, hs + 0.004, off + 0.005)
        out = np.stack([line[:, 0] - leg_x(0.1), 0 * hs + 0.35, line[:, 2] - 0.01], 1)
        s.band(line, out, 0.017, 0.004, s.plain(strap), leg)
        if clasp is not None:
            i = 19
            o = unit(out[i])
            side = unit(np.cross([0, 1.0, 0], o))
            s.buckle(line[i] + o * 0.004, np.stack([side, np.cross(o, side), o]), 0.009, 0.010, clasp, leg, 0.0023)
    if cuff:
        colour_, drop = cuff
        t = np.array([0.0, 0.10, 0.22, 0.5, 0.78, 1.0])
        out = np.array([0.001, 0.010, 0.013, 0.015, 0.0165, 0.017])
        wave = 0.0035 * np.cos(3 * a + 1.0 + 2 * right) + 0.0025 * np.cos(5 * a)
        yy = top + peak * front + 0.006 * np.array([0, 1, 1, 0, 0, 0])[:, None] - (drop + 1.6 * wave) * np.array([0, 0, 0.12, 0.45, 0.75, 1.0])[:, None]
        g = surface(np.broadcast_to(a, yy.shape), yy, off + calf[0] + out[:, None] + wave * t[:, None])
        g[:, -1] = g[:, 0]
        c = s.patch(420, 120, colour_)
        weave(c, seed + 5, 0.05)
        relief.creased(c, [[(0.12, 0.3), (0.16, 0.6), (0.14, 0.9)], [(0.42, 0.25), (0.40, 0.6), (0.43, 0.85)], [(0.70, 0.3), (0.73, 0.55), (0.71, 0.9)]], 8, 1.1, 0.68)
        stitches(c, [(0, 0.86), (0.5, 0.86), (1, 0.86)], thread, 0.0050, 44)
        s.part.sheet(g, 0.004, c, leg, away=np.stack([leg_x(yy[:, 0]), yy[:, 0], 0 * t], 1), lining_patch=s.plain(sole), closed=True)
    return p


def on_foot(a, y, off, heel):
    """A place on a shoe that `footwear` made with that heel, for what is put over it."""
    return _raised(boot_point(a, y, off), heel)


def _raised(q, heel):
    """The upper ends on its sole, which is not flat on the floor all along."""
    floor = lifted(q[..., 2], heel) + 0.007
    q = q.copy()
    q[..., 1] = np.where(q[..., 1] < 0.13, floor + q[..., 1] * (1 - floor / 0.13), q[..., 1])
    return q


def _overlay(s, surface, span, heights, colour, off, thread, seed):
    a = np.linspace(*span, 15) * D
    t = np.linspace(0, 1, 7)
    y = heights[0] + (heights[1] - heights[0]) * t[:, None] * np.ones(15)
    # It ends in an arch: lower at its sides.
    y = np.minimum(y, heights[0] - 0.018 * np.abs(np.linspace(-1, 1, 15)) ** 3)
    g = surface(np.broadcast_to(a, y.shape), y, off)
    p = s.patch(240, 130, colour)
    weave(p, seed, 0.05)
    stitches(p, [(0.03, 0.85), (0.04, 0.24), (0.14, 0.13), (0.5, 0.10), (0.86, 0.13), (0.96, 0.24), (0.97, 0.85)], thread, 0.011, 34)
    s.part.sheet(g, 0.0030, p, leg, away=(leg_x(0.05), 0.02, 0.03), lining_patch=s.plain(colour))


def _soled(s, colour, off, heel):
    """A sole that stands out all round, and a heel under it, a layer of leather after the other."""
    a = angles(33)
    # Its outline is where the foot is widest.
    outline = boot_point(a, np.full(33, 0.026), off + 0.0055)
    x0 = leg_x(0.03)
    z = outline[:, 2]
    floor = lifted(z, heel)
    ring_ = lambda y, k=1.0: np.stack([x0 + (outline[:, 0] - x0) * k, y, 0.03 + (z - 0.03) * k], -1)
    rows = [ring_(floor + 0.021, 0.93), ring_(floor + 0.0145), ring_(floor + 0.0105, 1.012), ring_(floor + 0.002, 1.012), ring_(floor, 0.985)]
    under = ring_(floor, 0.05)
    g = np.array([*rows, under])
    g[:, -1] = g[:, 0]
    p = s.plain(colour)
    s.part.grid(g, p, "leftFoot", away=(x0, 0.006 + heel * 0.4, 0.03))
    if heel < 0.004:
        return
    # The heel ends in front in a straight edge.
    back = outline.copy()
    b = np.minimum(back[:, 2], -0.004)
    block = lambda y, k: np.stack([x0 + (back[:, 0] - x0) * k * np.where(back[:, 2] > -0.004, 0.97, 1.0), np.full(33, y), b * k + 0.0], -1)
    # Points before the edge gather along it.
    e = [block(heel + 0.003, 0.995), block(heel * 0.55, 0.965), block(heel * 0.5, 0.955), block(0.0, 0.95), np.repeat(np.array([[x0, 0.0, -0.035]]), 33, 0)]
    g = np.array(e)
    g[:, -1] = g[:, 0]
    h = s.patch(160, 60, colour)
    h.shade(lambda u, v: 1.12 - 0.30 * smooth(0.36, 0.30, np.abs(v - 0.37)) * (np.abs(v - 0.37) < 0.05) - 0.2 * v)
    s.part.grid(g, h, "leftFoot", away=(x0, heel * 0.5, -0.035))
