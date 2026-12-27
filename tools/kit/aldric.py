"""Ser Aldric, knight of the shield wall: armour that is polished every morning, by himself.

Full plate in a light steel, both shoulders alike, round and large with an edge of gold; from under the belt an ivory
tabard hangs before and behind, on it a golden oak leaf. Golden hair in waves to the ears, clean shaven.
"""

import math

import numpy as np

import hale
import planes
import relief
from body import CHIN, SHOULDER, angles, arm_radius, arm_z, boot_point, hand, leg, leg_x, on_torso, sleeve, trunk
from drawn import pen, tone, under, wedge
from hale import BELT, INSIDE, STEEL_WORN, panel
from herohair import Wig
from ilse import MAIL, collar, shirt
from planes import U
from mesh import METALS, curve, smooth, spline, unit
from outfits import D, TAU, Suit, boots, guige, legs, weave

STEEL, STEEL_LOW, GOLD, GOLD_LOW = "#7f8b98", "#626d79", "#b98f42", "#80602f"
THREAD, GROUND = "#c79b4a", "#7a5a2c"
METALS.update((STEEL, STEEL_LOW, GOLD, THREAD))
IVORY, IVORY_LOW = "#c9bda2", "#a3977f"
HANGER = "#5a3d2c"
HIDE, STRAP, TROUSERS, GLOVE, UNDER = "#322b2d", "#3d2b23", "#38363b", "#41332d", "#3a3538"
SHADE, INK = (0.78, 0.73, 0.76), (0.56, 0.48, 0.48)
LEG, UP = 1.050, 0.95 * 0.050


# --- his build: tall, wide in the shoulders, a strong jaw ---------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.08, 1.30, y)[..., None]
    return (np.array([1.10, 1, 1.12]) + chest * np.array([1, 0, 0.4])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.178, 0.178, 0.172, 0.156, 0.137, 0.116, 0.108, 0.068, 0.036, 0.027])
EAR = np.array([0.0800, CHIN + 0.0890, -0.0100])
JAW = planes.under_chin(planes.upright, 0.0010, ends=(46, 14), lean=0.20, high=0.0130)
ROWS = [0, 0.0007, 0.0018, 0.0034, 0.0056, 0.0084, 0.0116, 0.0145]  # of the chin
surface, _build, bare = planes.wearer(planes.upright, _wide, LEG, UP, hairline, breast=1.34)


def build(p, worn=False):
    """The neck of a man who wears a helmet all day."""
    q = _build(p, worn)
    if not worn:
        y = q[..., 1] - UP
        k = smooth(1.33, 1.38, y) * smooth(1.470, 1.445, y)
        q[..., 0] *= 1 + 0.13 * k
        q[..., 2] = -0.018 + (q[..., 2] + 0.018) * (1 + 0.07 * k)
    return q


# --- plate ----------------------------------------------------------------------------------------------------------------


def oak_leaf(at, way, long):
    """The outline of an oak leaf, in metres: from its stalk at `at` along `way`, three round lobes on each side."""
    t = np.linspace(0, 1, 34)
    wide = long * 0.30 * np.sin(math.pi * t**0.8) ** 0.7 * (0.80 + 0.26 * np.sin(t * math.tau * 3.0 - 1.2))
    d = np.array([math.cos(way), math.sin(way)])
    n = np.array([-d[1], d[0]])
    mid = np.asarray(at) + d * (t * long)[:, None]
    return np.concatenate([mid + n * wide[:, None], (mid - n * wide[:, None])[::-1]]), [mid[2], mid[-4]]


def twig(p, at, m=1):
    """His sign, laid into the steel in gold: a twig of oak that climbs from the middle of the breast to the shoulder. `at`: (x, y) in metres to (u, v)."""
    stem = spline(np.array([(0.006, 0.002), (0.034, 0.024), (0.072, 0.034), (0.116, 0.056)]) * [m, 1], 24)
    leaves = [(3, 1.70, 0.044), (7, -0.55, 0.036), (11, 1.35, 0.050), (15, -0.50, 0.036), (19, 1.35, 0.040), (23, 0.45, 0.050)]
    shapes = [oak_leaf(stem[i], a if m > 0 else math.pi - a, long) for i, a, long in leaves]

    def draw(q):
        side = unit(np.gradient(stem, axis=0))[:, ::-1] * [-1, 1] * np.linspace(0.0040, 0.0022, len(stem))[:, None]
        q.poly([tuple(at(*c)) for c in np.concatenate([stem + side, (stem - side)[::-1]])], GOLD)
        for edge, _ in shapes:
            q.poly([tuple(at(*c)) for c in edge], GOLD)

    relief.sewn(p, draw, 2.2, 0.0)
    ribs = [[tuple(at(*c)) for c in mid] for _, mid in shapes]
    relief.engraved(p, ribs, 3 / p.w, 1.4, 0.55)
    return relief.engraved(p, [[tuple(at(*c)) for c in (*edge, edge[0])] for edge, _ in shapes], 2.5 / p.w, 1.0, 0.60)


def breastplate(s):
    p = s.patch(1840, 700, STEEL)
    # The plate of the belly comes up to a point over the breast, and lies on it.
    edge = lambda u: 0.44 + 0.30 * np.abs(np.sin(np.clip((u - 0.5) / 0.23, -1, 1) * math.pi / 2)) ** 1.3
    front = lambda u: smooth(0.236, 0.244, u) * smooth(0.764, 0.756, u)
    line = [(u, float(edge(np.array(u)))) for u in np.linspace(0.272, 0.728, 61)]
    p.emboss(lambda u, v: 1.8 * smooth(-0.004, 0.004, (v - edge(u))) * smooth(0.27, 0.275, u) * smooth(0.73, 0.725, u) - 0.9)
    relief.engraved(p, [line, [(u, v + 0.030) for u, v in line if v < 0.88]], 6 / p.w, 1.1, 0.60)

    # A second lap follows the point of the first, further down, and a groove goes round each arm hole.
    lap = [(u, v + 0.17) for u, v in line if v < 0.74]
    p.emboss(lambda u, v: 1.5 * smooth(-0.004, 0.004, v - edge(u) - 0.17) * smooth(0.27, 0.275, u) * smooth(0.73, 0.725, u) - 0.75)
    relief.engraved(p, [lap], 6 / p.w, 1.1, 0.60)
    for m in (-1, 1):
        way = spline(np.array([(0.5 + m * 0.150, 0.075), (0.5 + m * 0.158, 0.20), (0.5 + m * 0.185, 0.34), (0.5 + m * 0.222, 0.43)]), 30)
        relief.engraved(p, [[tuple(q) for q in way]], 7 / p.w, 1.3, 0.62)
    p.rect(0, 0, 1, 0.060, GOLD)
    relief.engraved(p, [[(u - 0.0068, 0.033), (u, 0.013), (u + 0.0068, 0.033), (u, 0.053), (u - 0.0068, 0.033)] for u in np.linspace(0.012, 0.988, 42)], 5 / p.w, 1.2, 0.58)
    # On the side that the strap of his shield leaves free.
    twig(p, lambda x, y: (0.5 + x / 1.02, 0.395 - y / 0.315), -1)
    relief.engraved(p, [[(0, 0.074), (1, 0.074)], [(0, 0.925), (1, 0.925)]], 6 / p.w)
    for u in (0.252, 0.748):  # where the front meets the back, under the arms
        relief.engraved(p, [[(u, 0.06), (u, 0.95)]], 7 / p.w, 1.6, 0.5)
        for v in (0.40, 0.62, 0.82):
            x = u + (0.012 if u < 0.5 else -0.012)
            p.emboss(lambda a, b, x=x, v=v: 2.4 * smooth(1.2, 0.5, np.hypot(a - x, (b - v) * p.h / p.w) / 0.0045))
    # The back: two shoulder blades of steel, a groove between them.
    for m in (0, 1):
        x = lambda u: u if m == 0 else 1 - u
        relief.engraved(p, [[(x(0.006), 0.10), (x(0.020), 0.40), (x(0.010), 0.90)], [(x(0.200), 0.30), (x(0.120), 0.56), (x(0.026), 0.62)]], 6 / p.w, 1.6, 0.55)
    # Below the blades three laps slide over each other, so that he can bend.
    for v in (0.68, 0.785, 0.89):
        p.emboss(lambda a, b, v=v: (1.5 * smooth(-0.004, 0.004, b - v) - 0.75) * smooth(0.235, 0.228, np.minimum(a, 1 - a)))
        relief.engraved(p, [[(0, v), (0.232, v)], [(0.768, v), (1, v)]], 6 / p.w, 1.1, 0.60)
    # Where a lance went through once: a piece of darker steel over the hole, a rivet at each corner.
    piece = np.array([(0.318, 0.655), (0.366, 0.640), (0.374, 0.775), (0.326, 0.800)])
    p.poly([tuple(q) for q in piece], STEEL_LOW)
    relief.engraved(p, [[tuple(q) for q in (*piece, piece[0])]], 5 / p.w, 1.6, 0.50)
    relief.studs(p, [tuple(q + (piece.mean(0) - q) * 0.26) for q in piece], 0.0040, 2.2, STEEL_WORN)
    # Grooves fan out over the belly from the waist, longest in the middle.
    fan = [[(0.5 + 0.030 * k, 0.905), (0.5 + 0.044 * k, 0.79), (0.5 + 0.062 * k, 0.715 - 0.022 * abs(k) + 0.012 * k * k)] for k in (-3, -2, -1, 1, 2, 3)]
    relief.engraved(p, fan, 7 / p.w, 1.6, 0.60)
    # Beaten out by hand: marks at the flanks, none where the light lies on the breast, and scratches on the side he turns to a blow.
    rng = np.random.default_rng(12)
    marks = [(0.5 + m * x + rng.normal(0, 0.022), y + rng.normal(0, 0.035), rng.uniform(0.012, 0.020)) for m, x, y, n in ((-1, 0.16, 0.60, 7), (1, 0.17, 0.62, 8)) for _ in range(n)]
    relief.dents(p, marks, 0.7)
    relief.engraved(p, [[(0.548, 0.36), (0.592, 0.42)], [(0.560, 0.35), (0.588, 0.385)], [(0.575, 0.41), (0.606, 0.46)]], 2.5 / p.w, 1.3, 0.62)
    relief.dents(p, [(0.33, 0.62, 0.011), (0.62, 0.80, 0.010), (0.09, 0.34, 0.012), (0.90, 0.72, 0.012)], 0.9)
    hi = lambda a: 1.374 - 0.034 * np.exp(-((a / 30) ** 2)) - 0.050 * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.010 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))

    def bulge(a, t):
        breast = np.exp(-((a / 60) ** 2)) * np.exp(-(((t - 0.50) / 0.30) ** 2))
        return 0.022 + 0.021 * breast + 0.007 * np.exp(-((a / 7.0) ** 2)) * np.sin(np.clip(t, 0, 1) * math.pi) + 0.005 * smooth(0.10, 0.0, t)

    m = s.part.mark()
    s.wrap(1.050, hi, bulge, p, rows=22, cols=81, thick=0.007, lining=s.plain(INSIDE))
    polished(s.part.chunks[m], 22, 81)
    strap, iron = s.plain(STRAP), s.plain(STEEL_WORN, "metal")
    for m in (1, -1):
        s.strap([(29 * m, 1.322), (35 * m, 1.350), (46 * m, 1.376), (90 * m, 1.402), (134 * m, 1.376), (145 * m, 1.350), (151 * m, 1.322)], 0.030, 0.006, 0.040, strap, n=16)
        at, f = on_torso(35 * m * D, 1.349, 0.046)
        s.buckle(at, f, 0.017, 0.014, iron, trunk, 0.0030)
        for a in (30, 150):  # each end is riveted to the plate
            at, f = on_torso(a * m * D, 1.329, 0.047)
            s.knob(at, f, 0.0062, iron, trunk)


def shoulders(s):
    m = s.part.mark()
    for r, start, end, side, seed, follow in ((0.110, 100, 136, 60, 2.0, 70), (0.126, 64, 104, 66, 4.0, 50)):
        p = relief.plated(s.patch(700, 260, STEEL), 0.045, seed=int(seed), dent=3)
        hale.plate(s, p, r, start, end, side, flare=0.15, seed=seed, follow=follow, point=4)
    p = s.patch(1000, 620, STEEL)
    # Two ridges follow its edge; along the edge itself a band of gold, a row of diamonds cut into it.
    low = lambda u: 0.60 + 0.14 * (1 - np.abs(u - 0.5) * 2)
    p.emboss(lambda u, v: 1.6 * smooth(-0.005, 0.005, v - low(u)) - 0.8 + 1.4 * np.exp(-(((v - low(u) + 0.16) / 0.014) ** 2)) * smooth(0.10, 0.2, u) * smooth(0.90, 0.8, u))
    relief.engraved(p, [[(0.0, 0.592), (0.5, 0.732), (1, 0.592)]], 6 / p.w)
    relief.dents(p, [(0.27, 0.22, 0.022), (0.66, 0.36, 0.018), (0.80, 0.18, 0.020), (0.40, 0.80, 0.018)], 0.9)
    p.rect(0, 0.89, 1, 1, GOLD).rect(0, 0, 0.045, 1, GOLD).rect(0.955, 0, 1, 1, GOLD)
    relief.engraved(p, [[(0.052, 0.05), (0.052, 0.875), (0.948, 0.875), (0.948, 0.05)]], 6 / p.w)
    relief.fluted(p, [[(0.5 + 0.075 * k, 0.60 - 0.02 * abs(k)), (0.5 + 0.035 * k, 0.12)] for k in (-3, -2, -1, 1, 2, 3)], 0.0095, 2.0)
    for u in np.linspace(0.08, 0.92, 19):
        relief.engraved(p, [[(u - 0.014, 0.945), (u, 0.915), (u + 0.014, 0.945), (u, 0.975), (u - 0.014, 0.945)]], 4 / p.w, 1.2, 0.6)
    points, centre = hale.plate(s, p, 0.146, -30, 72, 72, point=5, flare=0.13, seed=1.0, off=(0.0, -0.016, 0.0))
    hale.rivets(s, points, centre, ((8, 3), (8, 21), (2, 3), (2, 21)))
    s.part.mirror(m)


def arms(s):
    """Steel round the upper arm, a cup with a wing over the elbow, gauntlets with a plate over the hand."""
    m = s.part.mark()
    p = relief.plated(s.patch(420, 260, STEEL), 0.03, seed=7, dent=3)
    relief.engraved(p, [[(0, v), (1, v)] for v in (0.20, 0.26, 0.80)], 4 / p.w, 1.4, 0.6)
    relief.studs(p, [((i + 0.5) / 14, 0.89) for i in range(14)], 0.010, 2.2, STEEL_WORN)
    x = np.linspace(0.225, 0.345, 7)
    sleeve(s.part, np.concatenate([[0.226], x, [0.344]]), np.concatenate([[0.012], np.full(7, 0.024), [0.012]]), p, cap=False)
    # The elbow looks back when the arm hangs: its cup sits there.
    at = np.array([0.398, SHOULDER[1], float(arm_z(np.array(0.398)))])
    r = float(arm_radius(np.array(0.398))) + 0.020
    q = s.patch(300, 300, STEEL)
    relief.plated(q, 0.08, seed=8, dent=2, foot=False)
    relief.fluted(q, [[(0.5 + 0.10 * k, 0.16), (0.5 + 0.03 * k, 0.84)] for k in (-2, -1, 1, 2)], 0.022, 1.8)
    b, k = np.meshgrid(np.linspace(-100, 100, 21), np.linspace(-1, 1, 11))
    half = 0.046 * (1 - 0.35 * (np.abs(b) / 100) ** 2)
    rr = r * (1 - 0.22 * k**2) + 0.014 * np.exp(-((b / 26) ** 2)) * (1 - k**2)
    around = (b + 180 - 35) * D  # behind and outside
    g = at + np.stack([k * half, rr * np.cos(around + math.pi / 2), rr * np.sin(around + math.pi / 2)], -1)
    bend = lambda v: {"leftUpperArm": np.full(len(v), 0.5), "leftLowerArm": np.full(len(v), 0.5)}
    s.part.sheet(g, 0.006, q, bend, away=at, lining_patch=s.plain(INSIDE))
    b = (np.linspace(92, 268, 13) + 180 - 35) * D  # a strap in the bend of the arm holds it
    out = np.stack([b * 0, np.cos(b + math.pi / 2), np.sin(b + math.pi / 2)], 1)
    s.band(at + out * (r + 0.001), out, 0.017, 0.004, s.plain(STRAP), bend)
    leather = s.patch(180, 180, GLOVE).shade(lambda u, v: 1.05 - 0.2 * np.abs(u - 0.5))
    hand(s.part, leather, 0.0022)
    steel = s.plain(STEEL, "metal")
    z = float(arm_z(np.array(0.62)))
    for c, a, wide in ((0.640, 0.024, 0.036), (0.668, 0.022, 0.038), (0.694, 0.017, 0.038)):
        s.part.blob(np.array([c, SHOULDER[1] + 0.014, z]), (a, 0.011, wide), steel, "leftHand", square=(0.5, 0.6), n=7)
    s.part.mirror(m)


# --- the tabard -----------------------------------------------------------------------------------------------------------


def leaf(p, u, v, tall, colour, dark):
    """An oak leaf, its stalk down: two pairs of large round lobes and one at the top."""
    k = p.h / p.w
    at = lambda x, y: (u + x * tall * k, v - y * tall)
    round_ = np.linspace(0, math.tau, 25)
    for x, y, a, b, turn in ((0, 0.34, 0.15, 0.19, 0), (0.20, 0.10, 0.20, 0.135, 0.45), (-0.20, 0.10, 0.20, 0.135, -0.45), (0.15, -0.18, 0.17, 0.115, 0.40), (-0.15, -0.18, 0.17, 0.115, -0.40), (0, -0.02, 0.12, 0.40, 0)):
        c, w = math.cos(turn), math.sin(turn)
        p.poly([at(x + a * math.cos(t) * c - b * math.sin(t) * w, y + a * math.cos(t) * w + b * math.sin(t) * c) for t in round_], colour)
    p.line([at(0.03, -0.60), at(0, -0.40), at(0, 0.34)], 0.026, dark)
    for y in (-0.26, -0.02):
        for m in (-1, 1):
            p.line([at(0, y), at(m * 0.24, y + 0.15)], 0.018, dark)


def tabard(s, lo, hi, long, off, seed, folds):
    """Ivory wool, the leaf sewn on in gold thread, a border of diamonds round it."""
    p = s.patch(560, 690, IVORY)
    weave(p, seed, 0.006)
    tone(p, [under(0.10, 0.01, 2)], SHADE)
    pen(p, [[(0.22, 0.05), (0.21, 0.45), (0.17, 0.84)], [(0.81, 0.05), (0.82, 0.5), (0.86, 0.84)]], 6, INK)
    relief.sewn(p, lambda q: leaf(q, 0.5, 0.42, 0.68, THREAD, GOLD_LOW), 1.6)
    q = panel(s, lo, hi, long, off, p, s.plain(IVORY_LOW), folds=folds, thick=0.006, rows=13)
    face = relief.Surface(q, (0, 0.85, 0))
    relief.braid(s.part, face, relief.hemmed(face, 0.024), relief.lozenges_row(s.patch(300, 110, GROUND), GROUND, THREAD), hale.coat_weights(s), s.plain(GOLD_LOW), tile=0.052, step=0.018)


def skirts(s):
    # The skirt of his mail comes out below the steel.
    k = relief.mail(s.patch(800, 250, MAIL), 54, 22, 0.42)
    panel(s, -180, 180, 0.330, 0.006, k, s.plain("#2a262a"), thick=0.005, folds=(-0.80, -0.42, 0.42, 0.80))
    # Steel over the hips, two plates at each side that slide over each other.
    for m in (1, -1):
        for lo, hi, long, off, seed in ((88, 146, 0.235, 0.018, 1), (34, 96, 0.250, 0.024, 2)):
            a, b = sorted((lo * m, hi * m))
            p = relief.plated(s.patch(360, 330, STEEL), 0.045, seed=seed, dent=3)
            p.emboss(lambda u, v: 1.6 * smooth(0.545, 0.555, v) - 0.8)
            relief.engraved(p, [[(0.045, 0.545), (0.955, 0.545)]], 5 / p.w)
            relief.engraved(p, [[(0.5 + x * 0.94, 0.62), (0.5 + x, 0.87)] for x in (-0.22, -0.18, 0.18, 0.22)], 5 / p.w, 1.5, 0.60)
            relief.studs(p, [(u, 0.50) for u in (0.12, 0.31, 0.5, 0.69, 0.88)], 0.016, 2.2, STEEL_WORN)
            panel(s, a, b, long, off, p, s.plain(INSIDE))
    tabard(s, 146, 214, 0.385, 0.026, 61, (-0.62, 0.66))
    tabard(s, -32, 32, 0.400, 0.031, 62, (-0.60, 0.64))


def ridged(p):
    """A ridge down the middle of a plate, a groove on each side of it."""
    p.emboss(lambda u, v: 2.2 * np.clip(1 - np.abs(u - 0.5) / 0.030, 0, 1) - 0.6)
    relief.engraved(p, [[(0.5 + m * 0.10, 0.86), (0.5 + m * 0.125, 0.55), (0.5 + m * 0.20, 0.27)] for m in (-1, 1)], 5 / p.w, 1.5, 0.60)
    relief.engraved(p, [[(0.5 - x, y - 0.10), (0.5, y), (0.5 + x, y - 0.10)] for x, y in ((0.30, 0.20), (0.33, 0.165))], 5 / p.w, 1.4, 0.6)
    return relief.engraved(p, [[(0.5 + m * 0.040, 0.22), (0.5 + m * 0.040, 0.90)] for m in (-1, 1)], 6 / p.w, 1.3, 0.62)


def greave(p):
    """Below the knee: a border of gold with diamonds, and the marks of what hit it."""
    ridged(p)
    p.rect(0, 0.012, 1, 0.078, GOLD)
    relief.engraved(p, [[(0, 0.090), (1, 0.090)]], 6 / p.w)
    relief.engraved(p, [[(u - 0.018, 0.046), (u, 0.022), (u + 0.018, 0.046), (u, 0.070), (u - 0.018, 0.046)] for u in np.linspace(0.08, 0.92, 15)], 4 / p.w, 1.2, 0.58)
    relief.dents(p, [(0.62, 0.44, 0.045), (0.34, 0.66, 0.040), (0.70, 0.78, 0.035)], 1.4)
    return relief.engraved(p, [[(0.60, 0.50), (0.71, 0.57)], [(0.63, 0.49), (0.70, 0.53)], [(0.29, 0.72), (0.36, 0.69)]], 3 / p.w, 1.4, 0.58)


def cupped(p):
    """The cup of the knee: ridges spread from its point like the ribs of a shell."""
    relief.fluted(p, [[(0.5 + 0.030 * k, 0.86), (0.5 + 0.105 * k, 0.16 + 0.030 * abs(k))] for k in (-3, -2, -1, 0, 1, 2, 3)], 0.026, 2.4)
    p.rect(0, 0.90, 1, 1, GOLD)
    return relief.engraved(p, [[(0, 0.885), (1, 0.885)]], 6 / p.w)


def polished(chunk, rows, cols):
    """Polished steel gathers the lamp in one narrow band across the chest, not in a round spot: its normals turn faster from top to foot than the
    plate does, and slower from side to side. Only in front; the light itself still comes from the lamps."""
    n = chunk[1].reshape(rows, cols, 3)
    a, t = np.meshgrid(np.linspace(-180, 180, cols), np.linspace(0, 1, rows))
    on = smooth(66, 48, np.abs(a)) * smooth(0.60, 0.46, t)
    turn = 26 * D * np.tanh((0.25 + 0.0010 * np.abs(a) - t) / 0.10) * on
    round_, up = np.arctan2(n[..., 0], n[..., 2]), np.arcsin(np.clip(n[..., 1], -1, 1))
    round_, up = round_ * (1 - 0.45 * on), up * (1 - 0.6 * on) + turn
    chunk[1] = np.stack([np.sin(round_) * np.cos(up), np.sin(up), np.cos(round_) * np.cos(up)], -1).reshape(-1, 3)


def tooling(b):
    """His belt: its edges turned in, a stem with leaves cut into it, and nails of brass."""
    relief.tooled(b, None, 0.12)
    for lo, hi in ((0.02, 0.46), (0.615, 0.98)):
        x = np.linspace(lo, hi, 160)
        relief.engraved(b, [[(u, 0.5 + 0.13 * math.sin(u * 150)) for u in x]], 4 / b.w, 1.3, 0.6)
        n = round((hi - lo) / 0.0419)
        relief.studs(b, [(lo + (hi - lo) * (i + 0.5) / n, 0.5) for i in range(n)], 0.0060, 2.2, GOLD)
    return b


def frog(s):
    """What his sword hangs in, at his left: a broad tongue of leather over the belt, and a loop round the scabbard close under the guard."""
    hips = lambda v: {"hips": np.ones(len(v))}
    mouth, f = on_torso(72 * D, BELT + 0.060, 0.092)
    s.bones["belt"] = ("hips", tuple(map(float, mouth - [0.0238, 0.1120, 0.0359])))  # scene/figure.ts (hangAtHip) puts the scabbard's mouth there
    s.bones["frog"] = ("hips", tuple(map(float, mouth)))  # the loop turns there with the scabbard
    d = unit(np.array([0.30, -0.84, -0.42]))
    out = unit(f[2] - (f[2] @ d) * d)
    side = np.cross(d, out)
    hide = s.patch(150, 220, HANGER)
    relief.tooled(hide, "#a58a68", 0.14)
    top = [on_torso(73 * D, BELT + y, o)[0] for y, o in ((-0.026, 0.034), (0.022, 0.034), (0.038, 0.048), (0.028, 0.062), (0.006, 0.066), (-0.026, 0.064))]
    s.band(np.array(top), np.vstack([[f[2]], [unit(f[2] + [0, 0.6, 0])], [[0, 1.0, 0]], [unit(f[2] + [0, 0.8, 0])], np.repeat(f[2][None], 2, 0)]), 0.062, 0.005, hide, hips, whole=True)
    loop = lambda v: {"frog": np.ones(len(v))}
    a = np.linspace(0, math.tau, 25)
    iron = s.plain(STEEL_WORN, "metal")
    for down in (0.036, 0.074):
        c = mouth + d * down
        ring_ = np.cos(a)[:, None] * side * 0.0500 + np.sin(a)[:, None] * out * 0.0235
        s.band(c + ring_, unit(ring_), 0.020, 0.0040, s.plain(HANGER), loop)
        for m in (-1, 1):
            s.part.blob(c + out * 0.0265 + side * 0.020 * m, (0.0048, 0.0048, 0.0030), iron, loop, axes=np.stack([side, d, out]), n=6)
    # The tongue holds on to both bands.
    s.band(np.array([mouth - out * 0.026 + d * x for x in (0.010, 0.050, 0.092)]), np.repeat(out[None], 3, 0), 0.046, 0.004, s.plain(HANGER), loop)


def outfit():
    from pack import Entry

    s = Suit("outfit:aldric")
    legs(s, TROUSERS, puff=0.008, low=0.14)
    b = boots(s, HIDE, top=0.24, wide=0.004, sole="#1f1a1b", rows=16)
    # Over the instep they are laced; a cap sewn over the toes, with two rows of stitches.
    relief.engraved(b, [[(0.36, 0.80), (0.5, 0.75), (0.64, 0.80)], [(0.44, 0.40), (0.44, 0.73)], [(0.56, 0.40), (0.56, 0.73)]], 5 / b.w, -1.8)
    relief.engraved(b, [[(0.35, 0.825), (0.5, 0.775), (0.65, 0.825)]], 3 / b.w, 1.4, 0.55)
    for v in np.linspace(0.46, 0.70, 5):
        relief.engraved(b, [[(0.445, v), (0.555, v + 0.022)]], 7 / b.w, -2.0)
    # Two plates over the foot, the front one under the edge of the other.
    m = s.part.mark()
    for lo, hi, off, seed in ((0.012, 0.056, 0.0080, 1), (0.050, 0.092, 0.0115, 2)):
        a, y = np.meshgrid(np.linspace(-58, 58, 10), np.linspace(lo, hi, 4))
        c = relief.plated(s.patch(220, 110, STEEL), 0.05, seed=seed, dent=2, foot=False)
        relief.studs(c, [(0.12, 0.5), (0.88, 0.5)], 0.030, 2.2, STEEL_WORN)
        relief.fluted(c, [[(0.5, 0.1), (0.5, 0.9)]], 0.05, 2.4)
        q = boot_point(a * D, y, off + 0.0035 * np.exp(-((a / 30) ** 2)))
        s.part.sheet(q[::-1], 0.004, c, leg, away=np.array([leg_x(np.array(0.04)), 0.02, 0.03]), lining_patch=s.plain(INSIDE))
    s.part.mirror(m)
    shirt(s)
    skirts(s)
    breastplate(s)
    hale.belt(s, tooling)
    frog(s)
    arms(s)
    steel = lambda p: relief.plated(p, 0.035, seed=p.h, dent=3)
    hale.forearms(s, STEEL, face=steel)
    hale.shins(s, STEEL, face=lambda p: (cupped if p.h < p.w else greave)(steel(p)))
    guige(s, "#5a3d2c", "#38251b", s.plain(STEEL_WORN, "metal"), "#a58a68")
    shoulders(s)
    collar(s)
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Golden, parted on his left and combed, no lock out of its place: broad waves over the brow to both sides, over the tops of the ears, to the collar."""
    h = Wig("aldric", 9, [33.5, 32, 28.5, 23, 19, 11, 5.0, 3.0], base=200, ground=172, head=planes.upright())
    h.nape(((174, 0.6, 2.8), (156, 1.2, 2.8), (138, 2.4, 2.7), (120, 8.0, 2.5), (108, 19.0, 2.2)), before=13.0)
    h.fringe(192, ((9.0, 35.0, 1.8), (4.6, 32.0, 2.0), (11.6, 33.2, 1.6), (13.6, 30.6, 1.6), (0.4, 33.0, 2.2), (-4.4, 31.4, 2.2), (-9.0, 32.0, 2.2), (-13.0, 29.4, 2.0), (15.0, 27.6, 1.8)))
    # Behind, cut in steps: a layer close to the neck, over it a longer one whose ends turn up above the collar.
    was, h.base = h.base, 186
    for a, end, w in ((180, -1.0, 3.2), (161, 0.8, 3.0), (-162, 0.0, 3.0), (142, -0.4, 3.0), (-143, 1.8, 3.0), (123, 4.4, 2.8), (-124, 3.0, 2.8)):
        h.put([(a, 26, 0.2), (a, 15, 0.8), (a * 0.99, end + 5, 0.9), (a * 0.965, end, 2.4)], w, 1, None, belly=0.5, whorl=False, root=0.8, tip=1.1)
    h.base = was
    for a, end, w, light in ((-173, 9.4, 4.1, 0), (161, 12.6, 4.0, 1), (-147, 13.4, 4.0, 1), (137, 9.8, 4.0, 0), (-122, 11.2, 3.4, 0), (114, 15.0, 3.3, 1)):
        h.put([(a * 0.95, 41, 0.6), (a * 0.98, 34, 1.3), (a, 24, 1.9), (a * 0.99, end + 5, 2.0), (a * 0.95, end, 4.9)], w, 2, (0.38, 0.05) if light else None, belly=0.44, tip=1.2)
    for a, end, w, to in ((172, 17.4, 2.0, -7), (-156, 19.6, 2.0, 6)):
        h.put([(a, 33, 0.9), (a, 28, 2.1), (a + to * 0.4, end + 5, 2.7), (a + to, end, 5.0)], w, 1, None, whorl=False, root=0.4, belly=0.42, tip=1.2)
    # The sides, in one wave over the top of the ear.
    for a, end, w, light in ((-92, 17.0, 3.2, 1), (90, 18.0, 3.2, 0)):
        m = 1 if a > 0 else -1
        h.put([(a * 0.86, 41, 1.0), (a * 0.94, 35.5, 3.0), (a, 28, 3.6), (a + 6 * m, 22, 3.0), (a + 14 * m, end, 4.4)], w, 2, (0.44, 0.05) if light else None, 0.7, belly=0.48, tip=1.2)
    h.cap(9.0, 1.8)
    # Over the crown to the back, where the locks of the brow begin, or there would be a step behind them.
    for way, wide, light in (
        ([(-0.36, 44, 1.2), (-0.46, 62, 2.5), (-0.56, 90, 2.4), (-0.58, 130, 1.4)], 0.062, 0),
        ([(0.44, 46, 1.2), (0.52, 64, 2.4), (0.58, 92, 2.4), (0.57, 130, 1.4)], 0.060, 1),
        ([(-0.04, 44, 1.6), (-0.12, 62, 2.6), (-0.22, 92, 2.5), (-0.30, 138, 1.4)], 0.066, 1),
        ([(0.22, 46, 1.6), (0.24, 64, 2.5), (0.24, 94, 2.3), (0.18, 142, 1.3)], 0.056, 0),
    ):
        h.swept(way, wide, (0.46, 0.05) if light else None, n=20, root=0.7, belly=0.45, tip=0.10, thick=0.34)
    for path, w, lines, light in (
        # To his right: the longest one first, each shorter one lies on it.
        ([(5, 41, 1.8), (-3.0, 38.4, 4.2), (-11.4, 33.6, 4.4), (-16.4, 26.6, 3.5), (-18.2, 18.6, 3.1), (-18.0, 13.0, 3.5)], 2.9, 2, (0.40, 0.05)),
        ([(6, 41, 1.8), (0.4, 38.2, 4.6), (-7.0, 34.4, 5.0), (-12.8, 28.6, 4.3), (-14.8, 22.0, 3.5)], 2.9, 2, None),
        ([(7, 41, 1.8), (4.0, 38.0, 4.8), (-1.6, 34.8, 5.6), (-7.4, 30.0, 4.8), (-9.6, 24.6, 3.4)], 2.6, 2, (0.46, 0.05)),
        ([(8, 41, 1.8), (6.4, 37.6, 4.4), (3.6, 34.2, 4.9), (0.4, 30.4, 4.2), (-0.8, 26.8, 3.0)], 1.6, 1, None),
        # To his left.
        ([(8, 41, 1.8), (13.0, 37.4, 3.8), (16.6, 31.6, 3.8), (18.0, 24.6, 3.4), (18.0, 16.4, 3.6)], 2.7, 2, (0.42, 0.05)),
        ([(9, 41, 1.8), (11.0, 37.2, 4.0), (13.8, 32.6, 4.2), (15.2, 27.4, 3.6), (14.6, 23.0, 3.0)], 2.1, 1, None),
    ):
        h.put(path, w, lines, light, front=True, tip=1.2)
    return h
