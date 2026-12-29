"""Hale, shieldbearer: a gate-warden, and his armour has been mended for twenty years.

Steel over a quilted coat: three great plates on the sword arm, the uppermost engraved, a small cap on the shield arm;
quilted skirt panels edged in brick red, one level belt. Everything that buckles holds something: the straps over the
shoulders carry the breastplate, those round the forearms the bracers. The sheath hangs from the belt (scene/models/gear.ts).
"""

import math

import numpy as np

import planes
import relief
from body import CHIN, KNEE, SHOULDER, angles, arm_radius, arm_z, boot_point, leg, leg_x, on_torso, ring, sleeve, torso, trunk
from drawn import pen, tone, under, wedge
from herohair import Wig
from mesh import METALS, TAU, curve, smooth, unit, unseen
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


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.180, 0.182, 0.176, 0.160, 0.140, 0.116, 0.108, 0.072, 0.044, 0.036])
EAR = np.array([0.0805, CHIN + 0.0890, -0.0100])
JAW = planes.under_chin(planes.flinty, 0.0010, ends=(46, 14), runs_out=42, high=0.0190)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.flinty, _wide, LEG, UP, hairline, breast=1.34)


def build(p, worn=False):
    """A neck like a post."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.25 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.13 * k)
    return q


def only(s, mark, right=False):
    """Of what was modelled on the left arm since `mark`: keep it there, or move it to the right."""
    if right:
        n = len(s.part.chunks) - mark
        s.part.mirror(mark)
        del s.part.chunks[mark : mark + n]


# --- paint ------------------------------------------------------------------------------------------------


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


# --- the shoulders ------------------------------------------------------------------------------------------


def plate(s, p, r, start, end, side=68, flare=0.10, thick=0.007, point=9, seed=0, off=(0.0, -0.012, 0.0), follow=35, edge=STEEL_WORN, grid=(25, 11)):
    """One rigid plate on the shoulder, over the arm from `start` to `end` degrees: 0 is straight up, 90 straight out.

    Two nearly flat sides meet in a crease along the arm, so that the shade breaks along a line. Beyond 90 degrees
    it goes on straight down the arm. The lower edge comes to a point. `follow`: how much of the arm's turn, in
    hundredths, it goes along with. The lower a plate, the more, so that they slide under each other.
    """
    u, t = np.meshgrid(np.linspace(-1, 1, grid[0]), np.linspace(0, 1, grid[1]))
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


def beaten(p, seed, dents=5, line=0.045):
    """Steel that a smith has beaten flat again after every winter: shallow dents, a line cut inside the edge, a few bright scratches."""
    relief.plated(p, line, seed=seed, dent=dents)
    rng = np.random.default_rng(seed)
    cuts = []
    for _ in range(3):
        u, v, w = rng.uniform(0.15, 0.80), rng.uniform(0.20, 0.72), rng.uniform(-0.9, 0.9)
        n = rng.uniform(0.03, 0.06)
        cuts.append([(u, v), (u + n * math.cos(w), v + n * math.sin(w) * p.w / p.h)])
    return relief.engraved(p, cuts, 3 / p.w, 1.4, 0.60)


def warden(p, u, v, r):
    """The sign of the wardens, cut into the steel: a gate's arch with two bars and a sill."""
    tall = r * p.w / p.h * 1.25
    foot = v + tall * 0.95
    arch = lambda k: [(u + r * k, foot), *((u + r * k * math.cos(t), v - tall * k * math.sin(t)) for t in np.linspace(0, math.pi, 25)), (u - r * k, foot)]
    p.poly(arch(0.87), STEEL_LOW)
    relief.engraved(p, [arch(1.0), arch(0.74), [(u - r * 1.35, foot), (u + r * 1.35, foot)]], 11 / p.w, 2.2, 0.42)
    return relief.engraved(p, [[(u + r * x, foot), (u + r * x, v - tall * 0.62)] for x in (-0.28, 0.28)], 9 / p.w, 2.0, 0.46)


def shoulders(s):
    # The sword arm: three plates that lie over each other, the uppermost the largest and the only one engraved.
    m = s.part.mark()
    for r, start, end, side, seed, follow in ((0.112, 106, 146, 60, 2.0, 70), (0.130, 66, 108, 66, 4.0, 50)):
        p = beaten(s.patch(700, 260, STEEL), int(seed), 4)
        relief.studs(p, [(0.10, 0.66), (0.90, 0.66)], 0.012, 2.4, STEEL_WORN)
        plate(s, p, r, start, end, side, flare=0.15, seed=seed, follow=follow)
    p = beaten(s.patch(840, 520, STEEL), 9, 6, 0.040)
    # Along its edge a second ridge, broken where something once bit into it.
    low = lambda u: 0.66 + 0.10 * (1 - np.abs(u - 0.5) * 2)
    p.emboss(lambda u, v: 1.6 * smooth(-0.006, 0.006, v - low(u)) - 0.8)
    relief.engraved(p, [[(0.05, 0.665), (0.5, 0.76), (0.735, 0.71)], [(0.775, 0.70), (0.95, 0.665)], [(0.735, 0.63), (0.755, 0.72), (0.785, 0.80)]], 5 / p.w, 1.2, 0.58)
    warden(p, 0.71, 0.42, 0.108)  # on the side that looks forward
    points, centre = plate(s, p, 0.150, -30, 70, 70, point=12, seed=1.0, off=(0.0, -0.016, 0.0))
    rivets(s, points, centre, ((2, 2), (2, 22), (8, 2), (8, 22)))
    only(s, m, right=True)
    # The shield arm: a cap and one plate under it; the shield does the rest.
    plate(s, beaten(s.patch(600, 220, STEEL), 3, 4), 0.106, 64, 104, 62, flare=0.13, seed=3.0, follow=55)
    p = beaten(s.patch(760, 460, STEEL), 5, 6)
    relief.fluted(p, [[(0.5, 0.86), (0.5, 0.12)]], 0.020, 2.2)
    points, centre = plate(s, p, 0.122, -20, 68, 64, point=9, seed=5.0)
    rivets(s, points, centre, ((2, 2), (2, 22)))


# --- the body ----------------------------------------------------------------------------------------------------


def stuffed(s, w, h, across, down, stuff=LINEN, seam=0.60, seed=0):
    p = s.patch(w, h, stuff)
    weave(p, 11 + seed, 0.012)
    return relief.quilted(p, across, down, seam)


def coat(s):
    """Quilted linen under the steel, each cushion stuffed: seen at the neck, on the arms and below the belt."""
    lo = 1.245
    # On the shoulders it goes in under the collar, and clear of the skin.
    over = lambda a: np.exp(-(((np.abs(a) - 90) / 42) ** 2))
    hi = lambda a: 1.402 + 0.024 * over(a)
    p = stuffed(s, 1000, 190, 14, 2.5)
    full = lambda a, t: 0.0100 + 0.0100 * relief.puff((a + 180) / 360, t, 14, 2.5) * smooth(0, 0.12, t) + 0.012 * over(a) * smooth(0.45, 0.10, t)
    s.wrap(lo, hi, full, p, rows=16, cols=85)
    relief.cushions(s.part.chunks[-1], 14, 2.5, loop=True)
    s.wrap(0.98, 1.085, 0.008, s.plain(LINEN_LOW), rows=3, cols=33)
    c = s.patch(620, 130, LINEN)
    weave(c, 3, 0.014)
    c.emboss(lambda u, v: 2.2 * np.abs(np.sin(np.pi * 18 * u)) ** 0.6 - 1.1)
    c.shade(lambda u, v: 1 - 0.32 * smooth(0.10, 0.03, np.abs(18 * u - np.round(18 * u))))
    s.collar(c, 1.372, 1.448, 0.090, 0.082, gap=18, thick=0.012, flare=0.012, lining=s.plain(LINEN_LOW))
    m = s.part.mark()
    x = np.linspace(0.150, 0.490, 29)
    p = stuffed(s, 620, 520, 8, 7, seed=1)
    base = np.interp(x, [0.150, 0.28, 0.38, 0.435, 0.462, 0.490], [0.013, 0.017, 0.020, 0.020, 0.011, 0.009])
    full = lambda a, xx: 0.0100 * relief.puff((a / np.pi + 1) / 2, (xx - 0.150) / 0.340, 8, 7) * smooth(0.452, 0.425, xx)
    sleeve(s.part, x, base, p, cols=33, push=full, drop=0.010 * smooth(0.36, 0.44, x) * smooth(0.462, 0.440, x))
    relief.cushions(s.part.chunks[-1], 8, 7, loop=True)
    unseen(s.part.chunks[-1], lambda q: q[:, 0] > 0.464)
    s.part.mirror(m)


def breastplate(s):
    """A breast and a belly, two plates that slide over each other, a back plate, and the two straps that hold them over the shoulders."""
    p = s.patch(1360, 560, STEEL)
    hi = lambda a: 1.368 - 0.052 * np.exp(-((a / 30) ** 2)) - 0.050 * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.012 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))
    foot = 1.055
    # Where the breast ends: it hangs lowest beside the middle and comes to a small point there; behind, it runs out under the arms.
    ends = lambda a: 1.176 - 0.016 * np.exp(-(((np.abs(a) - 26) / 20) ** 2)) + 0.016 * np.exp(-((a / 7) ** 2)) + 0.030 * smooth(55, 92, np.abs(a))
    share = lambda a: (hi(a) - ends(a)) / (hi(a) - foot)
    edge = lambda u: share((u - 0.5) * 360)
    front = lambda u: smooth(0.236, 0.244, u) * smooth(0.764, 0.756, u)
    line = [(u, float(edge(np.array(u)))) for u in np.linspace(0.262, 0.738, 81)]
    relief.engraved(p, [[(u, v - 0.034) for u, v in line]], 5 / p.w, 1.3, 0.60)
    p.shade(lambda u, v: 1 - 0.40 * front(u) * smooth(0.0, 0.006, v - edge(u)) * smooth(0.034, 0.010, v - edge(u)))
    # The belly is made of two laps, or he could not bend.
    p.emboss(lambda u, v: (1.5 * smooth(-0.004, 0.004, v - edge(u) - 0.21) - 0.75) * front(u))
    relief.engraved(p, [[(u, v + 0.21) for u, v in line if v < 0.72]], 5 / p.w, 1.1, 0.60)
    relief.engraved(p, [[(0, 0.075), (1, 0.075)], [(0, 0.925), (1, 0.925)]], 6 / p.w, 1.2, 0.60)
    for u in (0.252, 0.748):  # where the front meets the back, under the arms
        relief.engraved(p, [[(u, 0.06), (u, 0.95)]], 7 / p.w, 1.6, 0.5)
        relief.studs(p, [(u + (0.013 if u < 0.5 else -0.013), v) for v in (0.34, 0.58, 0.82)], 0.0046, 2.4, STEEL_WORN)
    # The back plate is two halves, riveted.
    relief.engraved(p, [[(0.002, 0.05), (0.002, 0.95)], [(0.998, 0.05), (0.998, 0.95)]], 6 / p.w, 1.4, 0.5)
    relief.studs(p, [(u, v) for u in (0.014, 0.986) for v in (0.42, 0.62, 0.82)], 0.0042, 2.2, STEEL_WORN)
    for x in (lambda u: u, lambda u: 1 - u):
        relief.engraved(p, [[(x(0.200), 0.28), (x(0.130), 0.50), (x(0.034), 0.56)]], 6 / p.w, 1.4, 0.58)
    # Somebody's spear went in at his right breast: another man's iron over the hole, a rivet at each corner. Beside it what glanced off.
    piece = np.array([(0.392, 0.225), (0.438, 0.205), (0.446, 0.375), (0.402, 0.400)])
    p.poly([tuple(q) for q in piece], STEEL_LOW)
    relief.engraved(p, [[tuple(q) for q in (*piece, piece[0])]], 5 / p.w, 1.8, 0.46)
    relief.studs(p, [tuple(q + (piece.mean(0) - q) * 0.27) for q in piece], 0.0040, 2.4, STEEL_WORN)
    relief.engraved(p, [[(0.470, 0.33), (0.505, 0.41)], [(0.482, 0.32), (0.502, 0.36)], [(0.585, 0.72), (0.622, 0.68)], [(0.395, 0.79), (0.418, 0.86)], [(0.600, 0.24), (0.612, 0.33)]], 3 / p.w, 1.5, 0.56)
    rng = np.random.default_rng(12)
    marks = [(0.5 + m * x + rng.normal(0, 0.024), y + rng.normal(0, 0.040), rng.uniform(0.012, 0.020)) for m, x, y, n in ((-1, 0.15, 0.50, 5), (1, 0.16, 0.48, 6), (1, 0.06, 0.84, 4), (-1, 0.10, 0.82, 4)) for _ in range(n)]
    relief.dents(p, marks, 0.75)

    def bulge(a, t):
        breast = np.exp(-((a / 62) ** 2)) * np.exp(-(((t - 0.46) / 0.24) ** 2))
        over = smooth(0.012, -0.012, t - share(a)) * smooth(100, 88, np.abs(a))
        return 0.022 + 0.018 * breast + 0.0085 * over * smooth(0.10, 0.40, t) + 0.004 * np.exp(-((a / 6.0) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) + 0.006 * smooth(0.10, 0.0, t) + 0.003 * smooth(0.94, 1.0, t)

    s.wrap(foot, hi, bulge, p, rows=38, cols=81, thick=0.007, lining=s.plain(INSIDE))
    unseen(s.part.chunks[-2], lambda q: q[:, 1] < 1.285)
    worn = s.plain(STEEL_WORN, "metal")
    # Its upper edge is rolled over a wire.
    ang = np.linspace(-180, 180, 73)[:-1]
    s.part.tube([on_torso(a * D, float(hi(np.array(a))) + 0.001, 0.0265)[0] for a in ang], 0.0050, worn, trunk, sides=6, loop=True)
    # A hook on the back plate, for the shield's wide loop when it is carried there; four rivets hold its foot.
    at, f = on_torso(math.pi, 1.285, 0.030)
    hook = [at - f[1] * 0.035, at + f[2] * 0.004, at + f[2] * 0.026 + f[1] * 0.004, at + f[2] * 0.032 + f[1] * 0.026]
    s.part.tube(hook, 0.0065, s.plain(CUT, "metal"), trunk, sides=6, up=f[0])
    s.part.blob(at - f[1] * 0.020, (0.028, 0.034, 0.005), worn, trunk, axes=f, square=(0.4, 0.4), n=6)
    for x in (-1, 1):
        for y in (-1, 1):
            s.part.blob(at - f[1] * 0.020 + f[0] * 0.019 * x + f[1] * 0.024 * y + f[2] * 0.004, (0.0050, 0.0050, 0.0034), s.plain(STEEL_LOW, "metal"), trunk, axes=f, n=5)
    strap = s.patch(420, 60, STRAP)
    relief.tooled(strap, THREAD, 0.14, 26)
    for m in (1, -1):
        s.strap([(33 * m, 1.330), (44 * m, 1.372), (90 * m, 1.402), (136 * m, 1.372), (147 * m, 1.330)], 0.032, 0.006, 0.041, strap, n=16, whole=True)
        at, f = on_torso(35 * m * D, 1.341, 0.048)
        s.buckle(at, f, 0.018, 0.015, worn, trunk, 0.0032)
        at, f = on_torso(147 * m * D, 1.336, 0.048)
        s.knob(at, f, 0.0068, worn, trunk)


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


def flap(s, lo, hi, long, off, stuff, border, seed, across, down, folds=(), tear=None, patch=None, stands=0.005):
    """One quarter of the skirt, stuffed and quilted, a border sewn round it. `tear`: where its hem is torn and how deep, as places from -1 to 1
    and metres. `patch`: where it is mended, in (u, v)."""
    red = stuff == BRICK
    wide, height = 0.030 / ((hi - lo) * D * 0.185), 0.034 / long

    def at(k, t, over=0.0):
        d = long * t
        for x, deep, half in tear or ():
            d = d - deep * t**6 * np.clip(1 - np.abs(k - x) / half, 0, 1)
        half = curve([0, 0.08, 0.16, 0.6], [0.140, 0.164, 0.176, 0.182])(d) + off + 0.155 * d
        front = curve([0, 0.08, 0.16, 0.6], [0.092, 0.106, 0.114, 0.116])(d) + off + 0.155 * d
        rear = curve([0, 0.08, 0.16, 0.6], [0.094, 0.116, 0.124, 0.124])(d) + off + 0.155 * d
        inner = smooth(1.0, 1 - 2.6 * wide, np.abs(k)) * smooth(1.0, 1 - 2.2 * height, t)
        lift = over + 0.0080 * relief.puff((k + 1) / 2, t, across, down) * smooth(0.06, 0.20, t) * inner + stands * smooth(0.0, 0.7, t) * np.abs(k) ** 3
        for f in folds:
            lift = lift - 0.014 * smooth(0.05, 0.8, t) * np.exp(-(((k - f - 0.06 * t) / 0.13) ** 2))
        a = lo + (hi - lo) * (k + 1) / 2
        x, z = ring(a * D, half + lift, front + lift, rear + lift, 2.15)
        return np.stack([x, BELT - d, z], -1)

    near, dark = coat_weights(s), s.plain(LINEN_LOW)
    k, t = np.meshgrid(np.linspace(-1, 1, across * 4 + 1), np.linspace(0, 1, down * 4 + 1))
    g = at(k, t)
    p = stuffed(s, 98 * across, round(98 * across * long / ((hi - lo) * D * 0.21)), across, down, stuff, 0.62, seed)
    tone(p, [under(0.10, 0.010, 3)], RED_SHADE if red else LINEN_SHADE)
    if patch:
        relief.mended(p, patch, HIDE, LINEN)
    s.part.sheet(g, 0.006, p, near, away=np.stack([t[:, 0] * 0, g[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=dark)
    relief.cushions(s.part.chunks[-3], across, down)
    unseen(s.part.chunks[-2], lambda q: q[:, 1] > BELT - 0.6 * long)
    # The border: two strips down the sides and one along the hem, over the ends of the seams.
    c = s.patch(440, 60, border)
    weave(c, seed, 0.014)
    relief.tooled(c, BRICK_THREAD if border == BRICK else BRICK, 0.14, 26)
    n = down * 4 + 1
    for m in (-1, 1):
        k, t = np.meshgrid(np.linspace(1, 0, n), [0.0, 0.5, 1.0])
        q = at(m * (1 - 2 * wide * t), k, 0.0035 * (0.4 + 0.6 * np.sin(np.pi * t)))
        s.part.sheet(q, 0.004, c, near, away=(0, BELT - long / 2, 0), lining_patch=dark)
        del s.part.chunks[-2]  # it lies on the cushions
    k, t = np.meshgrid(np.linspace(-1, 1, across * 6 + 1), [0.0, 0.5, 1.0])
    q = at(k, 1.004 - height * 1.15 * t, 0.0055 * (0.4 + 0.6 * np.sin(np.pi * t)))
    s.part.sheet(q, 0.004, c, near, away=(0, BELT - long / 2, 0), lining_patch=dark)
    del s.part.chunks[-2]  # it lies on the cushions


def skirts(s):
    # Underneath, plain linen all round, a hand's breadth longer.
    k = s.patch(640, 240, LINEN_LOW)
    weave(k, 53, 0.02)
    ways = [[(c, 0.99), (c - 0.004, 0.80), (c + 0.006, 0.60)] for c in np.linspace(0.035, 0.965, 19)]
    tone(k, [wedge(c[0][0], 0.10, c[0][0] + 0.01, 1.0, 0.024) for c in ways], LINEN_SHADE)
    relief.creased(k, ways, 8, 1.0, 0.68)
    k.rect(0, 0.95, 1, 1, THREAD)
    panel(s, -180, 180, 0.405, -0.007, k, s.plain(LINEN_LOW), thick=0.005, folds=(-0.80, -0.45, 0.45, 0.80))
    # Over it seven flaps: two sand ones on each side and a red one behind, then the red one in front, uppermost.
    flap(s, 131, 229, 0.372, 0.005, BRICK, BRICK_DARK, 1, 6, 6, folds=(), tear=((0.52, 0.022, 0.10),), stands=0)
    for m in (1, -1):
        lo, hi = sorted((74 * m, 139 * m))
        flap(s, lo, hi, 0.362, 0.012, LINEN, BRICK, 2, 4, 6, tear=((-0.45, 0.018, 0.12),) if m > 0 else ())
        lo, hi = sorted((17 * m, 82 * m))
        flap(s, lo, hi, 0.368, 0.015, LINEN, BRICK, 3 + (m > 0), 4, 6, folds=(0.1 * m,), tear=((-0.30, 0.026, 0.13),) if m < 0 else (), patch=[(0.55, 0.50), (0.78, 0.47), (0.80, 0.68), (0.57, 0.71)] if m < 0 else None)
    flap(s, -25, 25, 0.392, 0.020, BRICK, BRICK_DARK, 6, 3, 6, folds=(-0.42, 0.46), tear=((0.38, 0.030, 0.16), (-0.62, 0.014, 0.12)))


def frog(s):
    """What his sword hangs in, at his left: a broad tongue of leather that goes over the belt, and a long riveted holder round the scabbard."""
    hips = lambda v: {"hips": np.ones(len(v))}
    mouth, f = on_torso(72 * D, BELT + 0.066, 0.092)
    s.bones["belt"] = ("hips", tuple(map(float, mouth - [0.0238, 0.1120, 0.0359])))  # scene/figure.ts (hangAtHip) puts the scabbard's mouth there
    s.bones["frog"] = ("hips", tuple(map(float, mouth)))  # the holder turns there with the scabbard
    d = unit(np.array([0.30, -0.84, -0.42]))
    out = unit(f[2] - (f[2] @ d) * d)
    side = np.cross(d, out)
    hide = s.patch(150, 220, HIDE)
    relief.tooled(hide, THREAD, 0.13)
    top = [on_torso(73 * D, BELT + y, o)[0] for y, o in ((-0.034, 0.036), (0.022, 0.034), (0.038, 0.048), (0.028, 0.062), (0.006, 0.066), (-0.026, 0.064))]
    s.band(np.array(top), np.vstack([[f[2]], [unit(f[2] + [0, 0.6, 0])], [[0, 1.0, 0]], [unit(f[2] + [0, 0.8, 0])], np.repeat(f[2][None], 2, 0)]), 0.062, 0.005, hide, hips, whole=True)
    loop = lambda v: {"frog": np.ones(len(v))}
    a, down = np.linspace(0, TAU, 29), np.array([0.026, 0.060, 0.105, 0.150])
    q = np.array([mouth + d * x + np.cos(a)[:, None] * side * (0.0535 - 0.03 * x) + np.sin(a)[:, None] * out * 0.0255 for x in down])
    p = s.patch(520, 200, HIDE)
    weave(p, 21, 0.02)
    relief.creased(p, [[(0.16, 0.40), (0.24, 0.46), (0.33, 0.42)], [(0.20, 0.66), (0.28, 0.62), (0.36, 0.68)]], 7, 1.0, 0.7)
    relief.engraved(p, [[(0, 0.10), (1, 0.10)], [(0, 0.90), (1, 0.90)]], 5 / p.w, 1.4, 0.55)
    s.part.sheet(q, 0.0045, p, loop, away=mouth + d * down[:, None], lining_patch=s.plain(STRAP), closed=True)
    iron = s.plain(STEEL_WORN, "metal")
    for x in (0.046, 0.128):
        for m in (-1, 1):
            for front in (-1, 1):
                s.part.blob(mouth + d * x + out * 0.0225 * front + side * 0.026 * m, (0.0062, 0.0062, 0.0046), iron, loop, axes=np.stack([side, d, out]), n=6)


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


def shins(s, steel=STEEL, face=None, cups=True):
    """Plates from the ankle to the knee, and a cup over the knee that comes to a crease. `face`: what else to put on their patches than paint. `cups`: with those over the knees."""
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
    if not cups:
        return s.part.mirror(m)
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


def bracer(p):
    """A bracer that has stopped more than one blade."""
    beaten(p, 21, 5, 0.035)
    relief.engraved(p, [[(0, v), (1, v)] for v in (0.13, 0.90)], 4 / p.w, 1.4, 0.6)
    return relief.engraved(p, [[(0.40, 0.42), (0.52, 0.50)], [(0.43, 0.40), (0.50, 0.445)], [(0.66, 0.60), (0.73, 0.72)]], 3.5 / p.w, 1.7, 0.5)


def greave(p):
    """The shin, or the cup over the knee where the patch is broader than it is high."""
    if p.h < p.w:
        beaten(p, 31, 3, 0.05)
        return relief.fluted(p, [[(0.5 + 0.03 * k, 0.86), (0.5 + 0.13 * k, 0.22 + 0.04 * abs(k))] for k in (-2, -1, 1, 2)], 0.022, 1.8)
    beaten(p, 33, 6, 0.040)
    relief.engraved(p, [[(0, 0.10), (1, 0.10)]], 5 / p.w, 1.4, 0.6)
    # One edge was cut open once, and closed with a strip of iron.
    q = np.array([(0.655, 0.40), (0.735, 0.38), (0.750, 0.60), (0.670, 0.62)])
    p.poly([tuple(c) for c in q], STEEL_LOW)
    relief.engraved(p, [[tuple(c) for c in (*q, q[0])]], 4 / p.w, 1.6, 0.5)
    relief.studs(p, [((q[0] + q[1]) / 2 + (0.003, 0.035), 0)[0], (q[2] + q[3]) / 2 - (0.003, 0.035)], 0.0130, 2.4, STEEL_WORN)
    return relief.engraved(p, [[(0.40, 0.62), (0.35, 0.74)], [(0.36, 0.61), (0.33, 0.68)]], 3.5 / p.w, 1.6, 0.52)


def wrists(s):
    """The ends of his sleeves, out of the bracers and over the wrists: a bent hand would show its open end there."""
    m = s.part.mark()
    p = s.patch(420, 90, LINEN)
    weave(p, 41, 0.014)
    relief.engraved(p, [[(u, 0.10), (u, 0.90)] for u in np.linspace(0.04, 0.96, 12)], 5 / p.w, 1.6, 0.66)
    sleeve(s.part, np.array([0.572, 0.594, 0.610, 0.626, 0.638, 0.641]), np.array([0.009, 0.0125, 0.0140, 0.0125, 0.0080, 0.0010]), p, cap=False)
    s.part.mirror(m)


def outfit():
    from pack import Entry

    s = Suit("outfit:hale")
    legs(s, TROUSERS, puff=0.012, low=0.14)
    b = boots(s, HIDE, top=0.24, wide=0.004, sole="#2c1f1c", rows=16)
    relief.engraved(b, [[(0.36, 0.80), (0.5, 0.75), (0.64, 0.80)], [(0.44, 0.40), (0.44, 0.73)], [(0.56, 0.40), (0.56, 0.73)]], 5 / b.w, -1.8)
    relief.creased(b, [[(0.40, 0.70), (0.5, 0.67), (0.60, 0.70)], [(0.41, 0.62), (0.5, 0.60), (0.59, 0.63)]], 7, 1.0, 0.7)
    coat(s)
    skirts(s)
    breastplate(s)
    belt(s, lambda p: relief.creased(relief.tooled(p, THREAD, 0.13, 90), [[(0.612, 0.25), (0.618, 0.5), (0.612, 0.78)], [(0.44, 0.22), (0.434, 0.5), (0.441, 0.8)]], 6, 1.0, 0.7))
    frog(s)
    forearms(s, face=bracer)
    bare_hands(s)
    wrists(s)
    m = s.part.mark()
    shins(s, face=greave)
    for lining in [c for c in s.part.chunks[m:] if len(c[3]) == 784][1::2]:
        unseen(lining, lambda q: (q[:, 1] < 0.43) & (q[:, 1] > 0.15))
    shoulders(s)
    for c in s.part.chunks:  # without the points of what was left out
        kept, corners = np.unique(c[3], return_inverse=True)
        c[5] = c[5][kept] if np.ndim(c[5]) else c[5]
        c[0], c[1], c[2], c[3] = c[0][kept], c[1][kept], (c[2][0], c[2][1][kept]), corners.reshape(-1, 3)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Grey and short, cut by the wearer: a few broad ragged locks that start close to the skin and stand up each its own way, and one that has
    fallen over the brow."""
    h = Wig("hale", 9, [32.0, 31.4, 28.2, 21.5, 18.0, 12.0, 7.6, 6.4], base=184, ground=160, head=planes.flinty())
    h.nape(((174, 6.0, 2.6), (157, 7.0, 2.6), (140, 8.2, 2.5), (123, 11.4, 2.3), (109, 19.0, 2.2)), before=18.0)
    h.fringe(172, ((1.4, 31.2, 2.3), (-3.4, 30.2, 2.3), (6.0, 32.0, 2.2), (-8.0, 31.6, 2.2), (10.4, 30.8, 2.2), (-12.0, 29.2, 2.1), (13.6, 28.6, 2.1), (-14.8, 25.4, 1.8), (15.4, 25.0, 1.8)))
    # Behind, cropped: a layer that lies on the neck, over it two rows of ragged ends that stand off, none as long as the next.
    h.base = 170
    for a, end, w in ((180, 8.4, 3.1), (160, 7.0, 3.0), (-158, 9.6, 3.0), (139, 10.6, 2.9), (-140, 8.2, 2.9), (119, 15.0, 2.5), (-120, 13.6, 2.5)):
        h.put([(a, 26, 0.0), (a, 18, 0.7), (a, end + 4, 1.0), (a * 0.97, end, 2.4)], w, 1, None, belly=0.52, whorl=False, root=0.8, tip=1.2)
    for a, end, w, off, to, light, base in ((-172, 15.4, 2.9, 4.6, 5, 1, 187), (164, 18.2, 3.0, 5.0, -5, 0, 179), (-148, 18.8, 2.9, 5.0, 6, 0, 181), (141, 14.8, 2.8, 4.8, -6, 1, 189), (-126, 16.4, 2.7, 4.8, 7, 0, 183), (120, 19.6, 2.6, 4.8, -8, 0, 180)):
        h.base = base
        h.put([(a, 33, 0.6), (a, 28, 1.9), (a + to * 0.3, end + 5, 1.8), (a + to, end, off - 0.8)], w, 1, (0.40, 0.08) if light else None, belly=0.42, whorl=False, root=0.6, tip=1.1)
    for a, end, w, off, to, light, base in ((176, 23.4, 3.2, 6.0, -6, 0, 184), (-160, 25.0, 3.1, 6.2, 7, 1, 194), (152, 25.8, 3.1, 6.2, -7, 1, 193), (-134, 23.0, 3.0, 6.0, 8, 0, 182), (128, 24.0, 3.0, 6.0, -8, 0, 185), (-110, 25.4, 2.7, 5.6, 8, 1, 191), (106, 26.0, 2.7, 5.6, -7, 0, 181)):
        h.base = base
        h.put([(a, 40, 1.0), (a, 36, 2.0), (a + to * 0.3, end + 5, 2.7), (a + to, end, off - 0.8)], w, 2, (0.44, 0.08) if light else None, belly=0.42, whorl=False, root=0.6, tip=1.1)
    # A short point before the ear, one over its top, and three that are pushed back over them.
    for m in (-1, 1):
        h.base = 172
        h.put([(68, 30, 1.0), (74, 25, 1.7), (77, 20.4, 1.5), (77.5, 16.4 + 0.8 * m, 1.0)], 2.1, 1, None, 0.5, m, whorl=False, root=0.9, belly=0.45)
        h.put([(74, 27, 1.0), (86, 24.4, 1.9), (98, 20.8, 2.0), (109, 16.0 - m, 3.0)], 2.4, 1, None, 0.5, m, whorl=False, root=0.8, belly=0.45)
        for a, y, end, w, o, light, base in ((60, 27.6, 22.0, 2.4, 1.0, 0, 179), (60, 31.0, 24.6, 2.8, 1.6, 1, 191), (56, 34.4, 29.6, 2.9, 2.4, 0, 183)):
            h.base = base
            h.put([(a, y, 0.8), (a + 13, y + 0.8, o + 0.9), (a + 28, (y + end) / 2 + 0.8, o + 1.8), (a + 41 + 5 * m, end, o + 5.0)], w, 1, (0.42, 0.06) if light else None, 0.7, m, whorl=False, root=0.5, belly=0.40, tip=1.1)
    h.base = 179
    h.cap(9.8, 0.9)
    # What stands up: from the brow to the whorl in four ragged rows, every lock leaning its own way, and each thinner than it is long.
    for x, at, dx, long, tall, w, light, base in (
        (0.50, 92, 0.34, 40, 6.4, 0.034, None, 181), (-0.46, 90, -0.30, 42, 6.8, 0.034, (0.40, 0.08), 191), (0.02, 98, 0.16, 44, 6.6, 0.036, None, 184), (0.26, 84, -0.10, 42, 7.8, 0.034, (0.44, 0.08), 193), (-0.20, 82, 0.12, 40, 7.6, 0.034, None, 181),
        (0.70, 64, 0.26, 32, 6.0, 0.032, (0.44, 0.08), 189), (-0.70, 62, -0.24, 32, 6.0, 0.032, None, 181), (0.42, 62, 0.20, 34, 8.4, 0.034, None, 183), (-0.42, 60, -0.26, 34, 8.2, 0.034, (0.44, 0.08), 192), (0.10, 62, -0.22, 34, 9.4, 0.034, None, 186), (-0.14, 58, 0.18, 34, 9.0, 0.032, None, 180),
        (0.80, 40, 0.20, 24, 4.4, 0.030, None, 180), (-0.82, 38, -0.16, 22, 4.0, 0.030, (0.44, 0.08), 188), (0.58, 37, 0.24, 27, 6.8, 0.034, (0.46, 0.08), 192), (-0.60, 36, -0.20, 26, 6.2, 0.034, None, 182), (0.32, 36, 0.02, 32, 9.0, 0.036, None, 184), (-0.34, 35, -0.18, 28, 7.6, 0.036, (0.46, 0.08), 191), (0.00, 35, -0.20, 28, 8.6, 0.036, None, 185), (0.17, 34, 0.18, 24, 7.6, 0.030, (0.46, 0.08), 193),
    ):
        h.base = base
        up = at - 9
        h.swept([(x * 0.98, up, 0.2), (x + 0.10 * dx, up + 0.28 * long, tall * 0.46), (x + 0.45 * dx, up + 0.62 * long, tall * 0.86), (x + dx, up + long, tall * 1.30)], w, light, 1, n=14, root=0.55, belly=0.36, tip=0.03, thick=0.42)
    # The one that has fallen.
    h.base = 189
    h.put([(4.6, 36.0, 2.0), (7.6, 34.6, 5.0), (7.2, 30.2, 5.0), (4.0, 25.6, 3.8), (0.2, 22.0, 3.0)], 1.8, 2, (0.40, 0.05), 0.8, front=True, whorl=False, root=0.45, belly=0.42, tip=1.1)
    h.base = 181
    h.put([(6.6, 35.4, 1.6), (9.4, 33.6, 4.0), (10.2, 30.6, 3.8), (9.6, 27.6, 2.6)], 1.2, 1, None, 0.8, front=True, whorl=False, root=0.45, belly=0.42, tip=1.1)
    return h
