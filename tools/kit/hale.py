"""Hale, shieldbearer: a gate-warden, and his armour has been mended for twenty years.

Steel over a quilted coat: three great plates on the sword arm, the uppermost engraved, a small cap on the shield arm;
quilted skirt panels edged in brick red, one level belt. Everything that buckles holds something: the straps over the
shoulders carry the breastplate, those round the forearms the bracers. The sheath hangs from the belt (scene/models/gear.ts).
"""

import math

import numpy as np

from body import CHIN, HEAD_Z, KNEE, SHOULDER, angles, arm_radius, arm_z, boot_point, leg, leg_x, on_torso, ring, sleeve, torso, trunk
from drawn import pen, tone, under, wedge
from hair import Hair, scalp
from mesh import METALS, TAU, curve, smooth, unit
from outfits import D, LEATHER_DARK, Suit, bare_hands, boots, legs, stitches, weave

STEEL, STEEL_LOW, STEEL_WORN, CUT = "#6b7785", "#525c68", "#8d99a3", "#30353d"
METALS.update((STEEL, STEEL_LOW, STEEL_WORN, CUT))
GLEAM = "#ffffff"  # the shader draws metal this pale as the one hard light
METALS.add(GLEAM)
LINEN, LINEN_LOW, THREAD = "#a3957b", "#8a7c66", "#6e614f"
BRICK, BRICK_DARK, BRICK_THREAD = "#8f4238", "#6b302b", "#5f2a26"
HIDE, STRAP, TROUSERS, INSIDE = "#5d3f2e", "#4a3125", "#33323a", "#3f454e"
LINEN_SHADE, LINEN_INK = (0.76, 0.70, 0.72), (0.50, 0.41, 0.41)
RED_SHADE, RED_INK = (0.76, 0.66, 0.70), (0.52, 0.38, 0.40)
BELT = 1.030
LEG, UP = 1.045, 0.95 * 0.045


# --- the build: broad and heavy, a square jaw --------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.08, 1.30, y)[..., None]
    return (np.array([1.15, 1, 1.18]) + chest * np.array([1, 0, 0])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        # A long, square jaw, flat cheeks, a straight nose; a neck like a post.
        low = np.clip(1 - (y - 1.452) / 0.070, 0, 1)
        ahead = smooth(0.05, 0.075, p[..., 2]) * (y > 1.447)
        g = lambda h0, sx, sh: np.exp(-((p[..., 0] / sx) ** 2) - ((y - 1.452 - h0) / sh) ** 2)
        p[..., 0] *= 1 + (0.17 * np.exp(-(((y - 1.470) / 0.014) ** 2)) - 0.10 * low * smooth(0.10, 0.02, np.abs(y - 1.50))) * smooth(-0.03, 0.04, p[..., 2]) * (y > 1.4465)
        p[..., 2] += ahead * (0.0034 * g(0.078, 0.007, 0.010) + 0.0014 * g(0.014, 0.024, 0.014) - 0.0030 * g(0.038, 0.020, 0.010))
        neck = smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
        p[..., 0] *= 1 + 0.16 * neck
        y = y - 0.0060 * smooth(1.515, 1.456, y) * smooth(1.440, 1.450, y) * smooth(-0.02, 0.05, p[..., 2])
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.190, 0.190, 0.186, 0.170, 0.145, 0.120, 0.112, 0.07, 0.035, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.36)
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


def only(s, mark, right=False):
    """Of what was modelled on the left arm since `mark`: keep it there, or move it to the right."""
    if right:
        n = len(s.part.chunks) - mark
        s.part.mirror(mark)
        del s.part.chunks[mark : mark + n]


# --- paint ------------------------------------------------------------------------------------------------


def quilt(p, across, colour=THREAD, width=2.6, tall=1.0):
    """Stitched in lozenges, `across` of them side by side; `tall`: how high one is, in widths."""
    step = 1 / across
    down = p.h / p.w / (step * tall)
    for k in range(-math.ceil(down), across + 1):
        for m in (0, 1):
            a, b = k * step, (k + down) * step
            p.line([(a if not m else 1 - a, 0), (b if not m else 1 - b, 1)], width / p.w, colour)
    return p


def bevel(p, wide=0.045, low=STEEL_LOW):
    """A bare worn edge, a cut line inside it, and the lower part in the deeper tone."""
    tall = wide * p.w / p.h
    p.rect(0, 1 - tall * 0.8, 1, 1, STEEL_WORN)
    p.line([(wide, tall), (wide, 1 - tall * 1.5), (1 - wide, 1 - tall * 1.5), (1 - wide, tall)], 5.5 / p.w, CUT)
    return p


def streak(p, u, v0, v1, w, lean=0.10):
    """The one hard light: it runs from edge to crease, slanted, its width uneven."""
    p.poly([(u, v0), (u + w, v0), (u + w * 0.75 - lean * 0.45, (v0 + v1) / 2), (u - lean + w * 0.55, v1), (u - lean, v1), (u - lean * 0.6 - w * 0.1, v0 * 0.4 + v1 * 0.6)], GLEAM)
    return p


def nicks(p, at):
    """Old dents along the edges: a dark cut with a bright lip."""
    for u, v, du, dv in at:
        p.line([(u, v + 0.012), (u + du, v + dv + 0.012)], 4.5 / p.w, STEEL_WORN)
        p.line([(u, v), (u + du, v + dv)], 4.5 / p.w, CUT)
    return p


def gate(p, u, v, r=0.085):
    """The sign of the wardens: a gate's arch with two bars. A dark cut, and a bright lip under it."""
    tall = r * p.w / p.h * 1.25
    for dv, colour in ((0.014, STEEL_WORN), (0.0, CUT)):
        foot = v + tall * 0.95 + dv
        arch = [(u + r * math.cos(t), v + dv - tall * math.sin(t)) for t in np.linspace(0, math.pi, 21)]
        p.line([(u + r, foot), *arch, (u - r, foot)], 0.016, colour)
        p.line([(u - r * 1.35, foot), (u + r * 1.35, foot)], 0.016, colour)
        for x in (-0.36, 0.36):
            p.line([(u + r * x, foot), (u + r * x, v + dv - tall * 0.9)], 0.012, colour)


# --- the shoulders ------------------------------------------------------------------------------------------


def plate(s, p, r, start, end, side=68, flare=0.10, thick=0.007, point=9, seed=0, off=(0.0, -0.012, 0.0), follow=35, edge=STEEL_WORN):
    """One rigid plate on the shoulder, over the arm from `start` to `end` degrees: 0 is straight up, 90 straight out.

    Two nearly flat sides meet in a crease along the arm, so that the shade breaks along a line. Beyond 90 degrees
    it goes on straight down the arm. The lower edge comes to a point. `follow`: how much of the arm's turn, in
    hundredths, it goes along with. The lower a plate, the more, so that they slide under each other.
    """
    u, t = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 11))
    phi = side * D * u * (1 - 0.13 * np.abs(2 * t - 1) ** 5)
    low = end + point * (1 - np.abs(u)) + 1.6 * np.sin(5 * u + seed) + 1.0 * np.sin(11 * u + 2 * seed)
    a = (start + (low - start) * t) * D
    roof = math.cos(0.5) / np.cos(np.abs(phi) - 0.5)
    q = r * (0.35 + 0.65 * roof) * (1 + flare * smooth(0.6, 1.0, t))
    over = np.maximum(a - math.pi / 2, 0)
    a = np.minimum(a, math.pi / 2)
    x, y, z = q * np.sin(a) * np.cos(phi), q * np.cos(a) * np.cos(phi) - r * over, q * np.sin(phi)
    points = s.hang(np.stack([x, y, z], -1) + np.asarray(off))
    bone = s.follower(follow)
    centre = s.hang(np.array([[-0.02, -0.03 - r * max(0.0, math.radians((start + end) / 2 - 90)), 0.0]]))[0]
    s.part.sheet(points, thick, p, bone, away=centre, lining_patch=s.plain(LEATHER_DARK))
    s.rim(points[-1], 0.0048, s.plain(edge, "metal"), bone, loop=False, up=(1, 0.4, 0))
    return points, centre


def rivets(s, points, centre, at, r=0.0085, follow=35):
    for row, col in at:
        q = points[row, col]
        up = unit(q - centre)
        side = unit(np.cross(up, [0, 0, 1.0]))
        s.knob(q + up * 0.001, np.stack([side, np.cross(up, side), up]), r, s.plain(STEEL_WORN, "metal"), s.follower(follow))


def shoulders(s):
    # The sword arm: three plates that lie over each other, the uppermost the largest and the only one engraved.
    m = s.part.mark()
    for r, start, end, side, seed, follow in ((0.112, 106, 146, 60, 2.0, 70), (0.130, 66, 108, 66, 4.0, 50)):
        p = bevel(s.patch(700, 260, STEEL))
        nicks(p, [(0.30, 0.90, 0.02, -0.10), (0.72, 0.92, -0.03, -0.12)])
        plate(s, p, r, start, end, side, flare=0.15, seed=seed, follow=follow)
    p = bevel(s.patch(1000, 620, STEEL))
    gate(p, 0.5, 0.62, 0.105)
    for k in (0.17, 0.80):
        streak(p, k, 0.12, 0.90, 0.045)
    nicks(p, [(0.33, 0.955, 0.015, -0.05), (0.62, 0.95, 0.03, -0.045)])
    points, centre = plate(s, p, 0.150, -30, 70, 70, point=12, seed=1.0, off=(0.0, -0.016, 0.0))
    rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    only(s, m, right=True)
    # The shield arm: a cap and one plate under it; the shield does the rest.
    p = bevel(s.patch(600, 220, STEEL))
    plate(s, p, 0.106, 64, 104, 62, flare=0.13, seed=3.0, follow=55)
    p = bevel(s.patch(760, 460, STEEL))
    for k in (0.20, 0.76):
        streak(p, k, 0.14, 0.88, 0.040)
    nicks(p, [(0.40, 0.94, 0.02, -0.07)])
    points, centre = plate(s, p, 0.122, -20, 68, 64, point=9, seed=5.0)
    rivets(s, points, centre, ((2, 2), (2, 22)))


# --- the body ----------------------------------------------------------------------------------------------------


def coat(s):
    """Quilted linen under the steel: seen at the neck, on the arms and below the belt."""
    q = s.patch(560, 330, LINEN)
    s.wrap(0.98, 1.40, 0.010, quilt(q, 20), rows=14, cols=45)
    c = s.patch(420, 120, LINEN)
    weave(c, 3, 0.02)
    pen(c, [[(0.03, 0.55), (0.3, 0.62), (0.5, 0.60)], [(0.97, 0.45), (0.75, 0.56), (0.5, 0.60)]], 5, LINEN_INK)
    c.rect(0, 0, 1, 0.10, LINEN_LOW)
    s.collar(c, 1.372, 1.452, 0.086, 0.079, gap=16, thick=0.012, flare=0.012)
    p = s.patch(460, 620, LINEN)
    quilt(p, 8)
    tone(p, [wedge(0.34, 0.95, 0.28, 0.55, 0.12), wedge(0.66, 0.96, 0.72, 0.60, 0.13), wedge(0.50, 0.70, 0.46, 0.42, 0.08)], LINEN_SHADE)
    pen(p, [[(0.33, 0.96), (0.31, 0.80), (0.27, 0.66)], [(0.68, 0.96), (0.70, 0.84), (0.74, 0.70)], [(0.30, 0.52), (0.48, 0.565), (0.68, 0.51)], [(0.36, 0.60), (0.52, 0.635), (0.66, 0.60)]], 7, LINEN_INK)
    m = s.part.mark()
    x = np.concatenate([np.linspace(0.150, 0.36, 8), np.linspace(0.385, 0.500, 9)])
    off = np.interp(x, [0.150, 0.28, 0.40, 0.455, 0.500], [0.018, 0.022, 0.024, 0.032, 0.010])
    sleeve(s.part, x, off, p, push=lambda a, xx: 0.0045 * np.sin(xx * 130 + 1.6 * np.cos(a)) * smooth(0.36, 0.42, xx), drop=0.010 * smooth(0.36, 0.46, x))
    s.part.mirror(m)


def breastplate(s):
    """Breast and belly in one, a back plate, and the two straps that hold them together over the shoulders."""
    p = s.patch(1100, 460, STEEL)
    # The lower edge of the breast: a line that sinks from the arms to the middle, the belly under it in shade.
    edge = [(u, 0.60 + 0.085 * math.cos((u - 0.5) * TAU * 1.9) * math.exp(-(((u - 0.5) / 0.2) ** 2)) - 0.02) for u in np.linspace(0.27, 0.73, 41)]
    p.poly([*edge, (0.73, 1), (0.27, 1)], STEEL_LOW)
    p.poly([(0.345, 0.73), (0.655, 0.73), (0.635, 0.93), (0.365, 0.93)], STEEL)
    p.line(edge, 0.0058, CUT)
    p.line([(u, v - 0.016) for u, v in edge], 0.0045, STEEL_WORN)
    streak(p, 0.405, 0.30, 0.56, 0.018, 0.022)
    streak(p, 0.585, 0.26, 0.50, 0.012, 0.018)
    p.rect(0, 0, 1, 0.040, STEEL_WORN).rect(0, 0.94, 1, 1, STEEL_WORN)
    p.line([(0, 0.075), (1, 0.075)], 0.0045, CUT)
    p.line([(0, 0.915), (1, 0.915)], 0.0045, CUT)
    # Where the front meets the back, under the arms.
    for u in (0.252, 0.748):
        p.line([(u, 0.05), (u, 0.95)], 0.0055, CUT)
        for v in (0.40, 0.62, 0.82):
            p.dot(u + (0.012 if u < 0.5 else -0.012), v, 0.0045, STEEL_WORN)
    p.rect(0, 0, 0.005, 1, CUT).rect(0.995, 0, 1, 1, CUT)  # the back plate is two halves, riveted
    nicks(p, [(0.44, 0.40, 0.010, 0.05), (0.575, 0.66, 0.016, -0.02), (0.37, 0.86, 0.012, -0.04), (0.62, 0.20, 0.006, 0.05)])
    hi = lambda a: 1.368 - 0.052 * np.exp(-((a / 30) ** 2)) - 0.050 * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.012 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))

    def bulge(a, t):
        breast = np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.62) / 0.26) ** 2))
        return 0.024 + 0.024 * breast + 0.005 * np.exp(-((a / 6.0) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) + 0.006 * smooth(0.10, 0.0, t)

    s.wrap(1.055, hi, bulge, p, rows=24, cols=81, thick=0.007, lining=s.plain(INSIDE))
    # A hook on the back plate, for the shield's wide loop when it is carried there.
    at, f = on_torso(math.pi, 1.285, 0.030)
    hook = [at - f[1] * 0.035, at + f[2] * 0.004, at + f[2] * 0.026 + f[1] * 0.004, at + f[2] * 0.032 + f[1] * 0.026]
    s.part.tube(hook, 0.0065, s.plain(CUT, "metal"), trunk, sides=6, up=f[0])
    s.part.blob(at - f[1] * 0.020, (0.024, 0.030, 0.005), s.plain(STEEL_WORN, "metal"), trunk, axes=f, square=(0.4, 0.4), n=6)
    strap, iron = s.plain(STRAP), s.plain(STEEL_WORN, "metal")
    for m in (1, -1):
        s.strap([(33 * m, 1.338), (44 * m, 1.372), (90 * m, 1.402), (136 * m, 1.372), (147 * m, 1.338)], 0.030, 0.006, 0.040, strap, n=16)
        at, f = on_torso(35 * m * D, 1.341, 0.047)
        s.buckle(at, f, 0.017, 0.014, iron, trunk, 0.0030)


def coat_weights(s):
    return s.drops(BELT, 0.085, (0.68, 0.17), (0.83, -0.16), BELT - 0.39, 54)


def panel(s, lo, hi, long, off, p, lining, bow=0.0, top=BELT, thick=0.007, rows=11, flare=0.155, folds=()):
    """A stiff quilted flap from under the belt, between two angles; it lies on the thighs and goes with them."""
    a = np.linspace(lo, hi, max(9, int((hi - lo) / 6)))
    t = np.linspace(0, 1, rows)
    aa, tt = np.meshgrid(a, t)
    u = (aa - lo) / (hi - lo) * 2 - 1
    d = long * tt * (1 - 0.03 * u * u) + 0.004 * np.sin(4 * u + lo) * tt
    half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.164, 0.176, 0.182])(d) + off + flare * d
    front = curve([0, 0.08, 0.16, 0.6], [0.092, 0.106, 0.114, 0.116])(d) + off + flare * d
    rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.116, 0.124, 0.124])(d) + off + flare * d
    lift = 0.012 * smooth(0.0, 0.7, tt) * (np.abs(u) ** 3) * (hi - lo < 359) + bow * smooth(0, 1, tt) * np.cos(u * math.pi / 2)
    # Folds sink in, each between two soft edges, deeper towards the hem.
    for f in folds:
        lift = lift - 0.016 * smooth(0.05, 0.8, tt) * np.exp(-(((u - f - 0.06 * tt) / 0.13) ** 2))
    x, z = ring(aa * D, half + lift, front + lift, rear + lift, 2.15)
    q = np.stack([x, top - d, z], -1)

    near = coat_weights(s)
    s.part.sheet(q, thick, p, near, away=np.stack([t * 0, q[..., 1].mean(1), t * 0], 1), lining_patch=lining)
    return q


def edged(s, w, h, inner, thread, across, border=BRICK, seed=0, wide=0.075):
    """A quilted panel with a border sewn on, worn at its lower corners."""
    p = s.patch(w, h, inner)
    quilt(p, across, thread)
    red = inner == BRICK
    fold = [wedge(0.40 + 0.2 * (seed % 2), 0.02, 0.32 + 0.3 * (seed % 2), 1.0, 0.16)]
    tall = wide * w / h
    for box in ((0, 0, wide, 1), (1 - wide, 0, 1, 1), (0, 1 - tall * 1.25, 1, 1)):
        p.rect(*box, border)
    line = [(wide, 0), (wide, 1 - tall * 1.25), (1 - wide, 1 - tall * 1.25), (1 - wide, 0)]
    p.line(line, 3.5 / w, BRICK_THREAD)
    p.rect(0, 0.985, 1, 1, BRICK_DARK)
    tone(p, [*fold, under(0.10, 0.01, 2)], RED_SHADE if red else LINEN_SHADE)
    x = 0.42 + 0.2 * (seed % 2)
    pen(p, [[(x, 0.04), (x - 0.03, 0.45), (x - 0.06 + 0.1 * (seed % 2), 0.92)]], 6, RED_INK if red else LINEN_INK)
    return p


def skirts(s):
    red, plain = s.plain(BRICK_DARK), s.plain(LINEN_LOW)
    # Underneath, plain linen all round, a hand's breadth longer.
    k = s.patch(900, 330, LINEN_LOW)
    weave(k, 53, 0.02)
    tone(k, [wedge(c, 0.10, c + 0.01, 1.0, 0.035) for c in np.linspace(0.04, 0.96, 13)], LINEN_SHADE)
    k.rect(0, 0.95, 1, 1, THREAD)
    panel(s, -180, 180, 0.405, 0.006, k, plain, thick=0.005)
    # Over it five flaps: two broad ones at the sides and one behind, then two in front, the middle one uppermost.
    panel(s, 128, 232, 0.375, 0.018, edged(s, 420, 420, BRICK, BRICK_THREAD, 7, BRICK_DARK, seed=1), red)
    for m in (1, -1):
        lo, hi = sorted((74 * m, 140 * m))
        panel(s, lo, hi, 0.365, 0.019, edged(s, 360, 420, LINEN, THREAD, 6, seed=2), red)
        lo, hi = sorted((17 * m, 82 * m))
        panel(s, lo, hi, 0.370, 0.024, edged(s, 380, 430, LINEN, THREAD, 6, seed=3 + (m > 0)), red)
    panel(s, -25, 25, 0.395, 0.030, edged(s, 300, 430, BRICK, BRICK_THREAD, 5, BRICK_DARK, seed=6), red, folds=(-0.42, 0.46))


def belt(s, face=None):
    """One, level, closed by one buckle; its end goes through a loop and stops there."""
    b = s.patch(1200, 66, HIDE) if face else s.patch(900, 80, HIDE)
    if face:
        face(b)
    b.shade(lambda u, v: 1.08 - 0.2 * v).rect(0, 0, 1, 0.09, LEATHER_DARK).rect(0, 0.91, 1, 1, LEATHER_DARK)
    for u in (0.545, 0.565, 0.585):
        b.dot(u, 0.5, 0.0045, "#1d1412")
    s.belt(BELT, 0.056, 0.010, 0.042, b, whole=bool(face))
    iron = s.plain(STEEL_WORN, "metal")
    at, f = on_torso(0, BELT, 0.054)
    s.buckle(at, f, 0.031, 0.034, iron, trunk, 0.0050)
    s.part.tube([at - f[0] * 0.031 + f[2] * 0.004, at + f[2] * 0.006, at + f[0] * 0.030 + f[2] * 0.004], 0.0036, iron, trunk, sides=6, up=f[1])
    way = [on_torso(-27 * D, BELT + y, 0.054)[0] for y in (0.034, 0.0, -0.034)]
    s.part.tube(way, 0.0095, s.plain(STRAP), trunk, sides=6, up=on_torso(-27 * D, BELT)[1][2], flat=0.45)


def forearms(s, steel=STEEL, edge=STEEL_WORN, face=None):
    """Steel from the wrist to under the elbow, wider above; two straps go round each."""
    p = s.patch(420, 330, steel)
    if face:
        face(p)
    else:
        bevel(p, 0.03)
        for u in (0.30, 0.62) if steel == STEEL else ():
            streak(p, u, 0.12, 0.88, 0.035, 0.03)
        nicks(p, [(0.45, 0.40, 0.04, -0.06), (0.70, 0.70, 0.02, 0.08)])
    m = s.part.mark()
    x = np.linspace(0.445, 0.600, 9)
    off = 0.017 + 0.016 * smooth(0.52, 0.445, x)
    g = sleeve(s.part, np.concatenate([[0.446], x, [0.600]]), np.concatenate([[0.012], off, [0.006]]), p, cap=False)
    worn = s.plain(edge, "metal")
    for row in (1, -2):
        s.rim(g[row], 0.0038, worn, "leftLowerArm", up=(1, 0, 0))
    strap = s.plain(STRAP)
    for xk in (0.488, 0.568):
        r = float(arm_radius(np.array(xk))) + float(np.interp(xk, x, off)) + 0.004
        c = np.array([xk, SHOULDER[1], float(arm_z(np.array(xk)))])
        b = angles(21)[:-1]
        o = np.stack([b * 0, np.cos(b), np.sin(b)], 1)
        s.band(c + o * r, o, 0.014, 0.004, strap, "leftLowerArm", loop=True)
        way = np.array([0, math.cos(0.6), math.sin(0.6)])
        s.buckle(c + way * (r + 0.004), (np.array([0, -math.sin(0.6), math.cos(0.6)]), np.array([1.0, 0, 0]), way), 0.008, 0.0095, worn, "leftLowerArm", 0.0022)
    s.part.mirror(m)


def shins(s, steel=STEEL, face=None):
    """Plates from the ankle to the knee, and a cup over the knee that comes to a crease. `face`: what else to put on their patches than paint."""
    m = s.part.mark()
    p = s.patch(420, 520, steel)
    if face:
        face(p)
    else:
        bevel(p, 0.035)
        p.poly([(0.5, 0.05), (0.96, 0.05), (0.96, 0.94), (0.5, 0.94)], STEEL_LOW)
        streak(p, 0.36, 0.10, 0.80, 0.045, 0.03)
        nicks(p, [(0.62, 0.35, 0.03, 0.05), (0.42, 0.72, -0.03, 0.05), (0.56, 0.86, 0.04, -0.02)])
    a, y = np.linspace(-124, 124, 29), np.linspace(0.462, 0.125, 15)
    aa, yy = np.meshgrid(a, y)
    o = 0.019 + (0.013 * np.exp(-np.abs(aa) / 9) if face else 0.010 * np.exp(-np.abs(aa) / 16)) + 0.007 * smooth(0.19, 0.125, yy) + 0.006 * smooth(0.40, 0.462, yy)
    q = boot_point(aa * D, yy + 0.012 * np.exp(-((aa / 40) ** 2)) * smooth(0.40, 0.46, yy), o)
    s.part.sheet(q, 0.006, p, leg, away=np.stack([leg_x(y), y, y * 0], 1), lining_patch=s.plain(INSIDE))
    worn = s.plain(STEEL_WORN, "metal")
    for row in (0, -1):
        s.rim(q[row], 0.0066 if face else 0.0038, worn, leg, loop=False)
    strap = s.plain(STRAP)
    for h in (0.21, 0.37):  # behind, where the plates end
        b = np.linspace(112, 248, 13) * D
        w = boot_point(b, np.full(13, h), 0.012)
        out = unit((w - [leg_x(h), h, 0]) * [1, 0, 1])
        s.band(w + out * 0.004, out, 0.018, 0.004, strap, leg)
    k = s.patch(420, 380, steel)
    if face:
        face(k)
    else:
        bevel(k, 0.05)
        k.poly([(0.5, 0.10), (0.94, 0.10), (0.94, 0.84), (0.5, 0.88)], STEEL_LOW)
        streak(k, 0.36, 0.16, 0.62, 0.05, 0.05)
    c = np.array([KNEE[0], KNEE[1] + 0.012, KNEE[2]])
    u, v = np.meshgrid(np.linspace(-1, 1, 21), np.linspace(1, -1, 13))
    v2 = v * 0.064 - 0.024 * (1 - np.abs(u)) * (v < 0) * -v + 0.016 * (1 - np.abs(u)) * (v > 0) * v
    phi = u * 74 * D * (1 - 0.30 * np.abs(v) ** 2)
    r = 0.081 * (0.45 + 0.55 * math.cos(0.45) / np.cos(np.abs(phi) - 0.45)) * (1 - 0.20 * np.abs(v) ** 2.6) + 0.006 * smooth(0.7, 1.0, np.abs(v))
    q = c + np.stack([r * np.sin(phi) * 0.98, v2, r * np.cos(phi) * 1.08], -1)
    half = lambda w: {"leftUpperLeg": np.full(len(w), 0.5), "leftLowerLeg": np.full(len(w), 0.5)}
    s.part.sheet(q, 0.006, k, half, away=c, lining_patch=s.plain(INSIDE))
    s.rim(np.concatenate([q[0], q[1:, -1], q[-1, -2::-1], q[-2::-1, 0]]), 0.0036, worn, half, up=(0, 0, 1))
    b = np.linspace(66, 294, 15) * D
    way = c + np.stack([0.074 * np.sin(b), b * 0, 0.074 * np.cos(b)], 1)
    s.band(way, unit(way - c), 0.018, 0.004, strap, half)
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:hale")
    legs(s, TROUSERS, puff=0.012, low=0.14)
    boots(s, HIDE, top=0.24, wide=0.004, sole="#2c1f1c", rows=16)
    coat(s)
    skirts(s)
    breastplate(s)
    belt(s)
    forearms(s)
    bare_hands(s)
    shins(s)
    shoulders(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair --------------------------------------------------------------------------------------------------------------


def hair():
    """Short, cut by the wearer: a few broad spikes that stand up and away from one whorl, one lock over the brow."""
    h = Hair("hair:hale", 9, round=0.55, ring=0.200).cap(0.007, line=hairline)
    h.skins = []
    for k, base in enumerate((214, 224, 206, 196)):
        p = h.part.atlas.patch(200, 420).fill((0, base))
        p.shade(lambda u, v: 0.88 + 0.12 * smooth(0.0, 0.35, v))
        side = 0.18 + 0.03 * (k % 3)
        tone(p, [[(0, 0), (side, 0), (side * 0.7, 0.35), (side * 1.3, 0.7), (side * 1.7, 1), (0, 1)]], (0.74,) * 3)
        a = 0.36 + 0.05 * (k % 3)
        pen(p, [[(a, 0.08), (a + 0.04, 0.45), (a - 0.01, 0.95)], [(a + 0.22, 0.30), (a + 0.18, 0.65), (a + 0.06, 0.98)]], 5, (0.60,) * 3)

        def shine(u, v, k=k):
            out = u * 0
            for at, half, long in {0: ((0.40, 0.045, 0.11),), 1: ((0.52, 0.05, 0.13),), 2: ((0.34, 0.03, 0.09),), 3: ()}[k]:
                d = (v - 0.36) / long
                out = np.maximum(out, smooth(0.004, -0.004, np.abs(u - at) - half * np.clip(1 - np.abs(d), 0, 1) ** 0.8) * (np.abs(d) < 1))
            return out

        h.skins.append(p.shine(shine))
    how = dict(root=0.55, belly=0.42, thick=0.34, cup=0.28, fine=1.5, n=16, sides=8)
    # Nape and sides: cropped, their tips turned out a little.
    for i, a in enumerate(np.linspace(112, 248, 9)):
        h.blade([(a, 0.125, 0.005), (a, 0.098, 0.013), (a + 4, 0.066, 0.012), (a + 8, 0.040 + 0.009 * (i % 2), 0.020)], 0.023, skin=3, **how)
    for i, a in enumerate(np.linspace(102, 258, 8)):
        h.blade([(a * 0.9 + 18, 0.205, 0.006), (a, 0.170, 0.018), (a + 4, 0.132, 0.021), (a + 10, 0.094 + 0.014 * (i % 2), 0.036)], 0.034, skin=(0, 2, 3, 1)[i % 4], **how)
    for m in (-1, 1):
        h.blade([(m * 52, 0.192, 0.006), (m * 66, 0.160, 0.014), (m * 72, 0.120, 0.012), (m * 71, 0.086, 0.011)], 0.0150, skin=3, **how)
        h.blade([(m * 56, 0.214, 0.006), (m * 76, 0.190, 0.020), (m * 92, 0.158, 0.024), (m * 112, 0.128, 0.044)], 0.030, skin=1, **how)
    # The crown: one mass of broad spikes from the whorl, that lie on the head and lift at their ends.
    for a, end, off, w, skin in ((-158, 0.156, 0.050, 0.035, 2), (-126, 0.172, 0.054, 0.035, 0), (-94, 0.166, 0.052, 0.034, 1), (-64, 0.186, 0.050, 0.033, 0), (62, 0.180, 0.052, 0.033, 1), (92, 0.170, 0.054, 0.034, 2), (124, 0.164, 0.050, 0.035, 0), (156, 0.174, 0.054, 0.035, 1), (188, 0.160, 0.050, 0.035, 2)):
        h.blade([(a - 16, 0.2366, 0.002), (a - 5, 0.228, 0.017), (a, 0.202, 0.031), (a + 6, end, off)], w, skin=skin, **{**how, "root": 0.4})
    # Over the brow it stands up: from the hairline forward and up, then back, each to its own side.
    for a, lean, high, w, skin in ((-46, -0.034, 0.024, 0.027, 0), (-25, -0.020, 0.036, 0.027, 1), (-4, -0.010, 0.040, 0.026, 2), (17, 0.008, 0.044, 0.027, 1), (37, 0.026, 0.032, 0.027, 0), (54, 0.040, 0.018, 0.026, 2)):
        foot = scalp(a, float(hairline(abs(a))) + 0.004, 0.002)
        d = np.array([math.sin(a * D), 0, math.cos(a * D)])
        peak = np.array([foot[0] * 0.80, CHIN + 0.236, HEAD_Z + 0.046 * d[2]])
        way = [foot, foot * 0.5 + peak * 0.5 + d * 0.022, peak + d * 0.014 + [lean * 0.45, 0.008 + high * 0.55, 0], peak + d * 0.006 + [lean * 1.35, 0.010 + high * 1.25, -0.010]]
        h.blade(way, w, raw=True, up=d * 1.0 + [0, 0.35, 0], skin=skin, **{**how, "root": 0.5, "belly": 0.45})
    # Behind those, a second row fills the top.
    for a, long, rise, w, skin in ((-60, 0.060, 0.022, 0.031, 2), (-18, 0.052, 0.030, 0.031, 0), (22, 0.054, 0.032, 0.031, 1), (66, 0.062, 0.022, 0.031, 0), (180, 0.058, 0.016, 0.034, 1)):
        d = np.array([math.sin(a * D), 0, math.cos(a * D)])
        top = np.array([0.0, CHIN + 0.229, -0.014])
        h.blade([top - d * 0.030, top + d * 0.004 + [0, 0.013, 0], top + d * long * 0.6 + [0, 0.012 + rise * 0.35, 0], top + d * long + [0, rise, 0]], w, raw=True, up=[0, 1.0, 0], skin=skin, **{**how, "belly": 0.45})
    # One lock has fallen over the brow.
    h.blade([(14, 0.222, 0.016), (10, 0.206, 0.030), (3, 0.176, 0.030), (-4, 0.146, 0.026), (-8, 0.122, 0.025)], 0.0160, skin=1, **{**how, "n": 20, "belly": 0.45})
    return h
