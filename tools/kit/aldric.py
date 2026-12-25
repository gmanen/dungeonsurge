"""Ser Aldric, knight of the shield wall: armour that is polished every morning, by himself.

Full plate in a light steel, both shoulders alike, round and large with an edge of gold; from under the belt an ivory
tabard hangs before and behind, on it a golden oak leaf. Golden hair in waves to the ears, clean shaven.
"""

import math

import numpy as np

import hale
import relief
from body import CHIN, HEAD_Z, SHOULDER, angles, arm_radius, arm_z, boot_point, hand, leg, leg_x, on_torso, sleeve, trunk
from drawn import pen, tone, under, wedge
from hale import BELT, INSIDE, STEEL_WORN, panel
from hair import Hair, scalp
from heads import head
from ilse import collar, shirt
from mesh import METALS, curve, smooth, spline, unit
from outfits import D, Suit, boots, guige, legs, weave

STEEL, STEEL_LOW, GOLD, GOLD_LOW = "#7f8b98", "#626d79", "#b98f42", "#80602f"
THREAD, GROUND = "#c79b4a", "#7a5a2c"
METALS.update((STEEL, STEEL_LOW, GOLD, THREAD))
IVORY, IVORY_LOW = "#c9bda2", "#a3977f"
HIDE, STRAP, TROUSERS, GLOVE, UNDER = "#322b2d", "#3d2b23", "#38363b", "#41332d", "#3a3538"
SHADE, INK = (0.78, 0.73, 0.76), (0.56, 0.48, 0.48)
LEG, UP = 1.050, 0.95 * 0.050


# --- his build: tall, wide in the shoulders, a strong jaw ---------------------------------------------------------------


def _wide(y):
    k = smooth(1.40, 1.455, y)[..., None]
    chest = 0.05 * smooth(1.08, 1.30, y)[..., None]
    return (np.array([1.10, 1, 1.12]) + chest * np.array([1, 0, 0.4])) * (1 - k) + np.array([1.0, 1, 1.0]) * k


def build(p, worn=False):
    p = np.asarray(p, float) * 1.0
    if not worn:
        p = head(p, "lean")
    y = p[..., 1].copy()
    p *= _wide(y)
    if not worn:
        ahead = smooth(0.05, 0.075, p[..., 2]) * (y > 1.447)
        g = lambda h0, sx, sh: np.exp(-((p[..., 0] / sx) ** 2) - ((y - 1.452 - h0) / sh) ** 2)
        p[..., 0] *= 1 + 0.12 * np.exp(-(((y - 1.468) / 0.014) ** 2)) * smooth(-0.03, 0.04, p[..., 2]) * (y > 1.4465)
        p[..., 2] += ahead * (0.0032 * g(0.076, 0.007, 0.010) + 0.0014 * g(0.012, 0.022, 0.012))
        p[..., 0] *= 1 + 0.12 * smooth(1.36, 1.40, y) * smooth(1.462, 1.448, y)
    p[..., 1] = np.where(y < 0.95, y * LEG, y + UP)
    return p


hairline = curve([0, 14, 32, 52, 68, 82, 98, 114, 140, 180], [0.170, 0.170, 0.167, 0.155, 0.137, 0.117, 0.112, 0.07, 0.035, 0.026])


def bare(entry):
    """Leaves out the skin that hair and clothes always cover."""
    p, *_, faces, _ = entry.mesh
    h = p[:, 1] - CHIN
    a = np.abs(np.degrees(np.arctan2(p[:, 0], p[:, 2] - HEAD_Z)))
    hidden = (h > hairline(a) + 0.020) | (p[:, 1] < 1.38) | ((p[:, 1] < 1.445) & (np.abs(p[:, 0]) > 0.052))
    mesh = list(entry.mesh)
    mesh[-2] = faces[~hidden[faces].all(1)]
    entry.mesh = tuple(mesh)


# --- plate ----------------------------------------------------------------------------------------------------------------


def breastplate(s):
    p = s.patch(1400, 585, STEEL)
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
    p.rect(0, 0, 1, 0.050, GOLD)
    relief.engraved(p, [[(0, 0.066), (1, 0.066)], [(0, 0.925), (1, 0.925)]], 6 / p.w)
    for u in (0.252, 0.748):  # where the front meets the back, under the arms
        relief.engraved(p, [[(u, 0.06), (u, 0.95)]], 7 / p.w, 1.6, 0.5)
        for v in (0.40, 0.62, 0.82):
            x = u + (0.012 if u < 0.5 else -0.012)
            p.emboss(lambda a, b, x=x, v=v: 2.4 * smooth(1.2, 0.5, np.hypot(a - x, (b - v) * p.h / p.w) / 0.0045))
    # The back: two shoulder blades of steel, a groove between them.
    for m in (0, 1):
        x = lambda u: u if m == 0 else 1 - u
        relief.engraved(p, [[(x(0.006), 0.10), (x(0.020), 0.40), (x(0.010), 0.90)], [(x(0.200), 0.30), (x(0.120), 0.56), (x(0.026), 0.62)]], 6 / p.w, 1.6, 0.55)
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
        s.strap([(33 * m, 1.346), (44 * m, 1.374), (90 * m, 1.402), (136 * m, 1.374), (147 * m, 1.346)], 0.030, 0.006, 0.040, strap, n=16)
        at, f = on_torso(35 * m * D, 1.349, 0.046)
        s.buckle(at, f, 0.017, 0.014, iron, trunk, 0.0030)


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
    k = s.patch(900, 330, UNDER)
    weave(k, 53, 0.02)
    tone(k, [wedge(c, 0.10, c + 0.01, 1.0, 0.035) for c in np.linspace(0.04, 0.96, 13)], SHADE)
    panel(s, -180, 180, 0.330, 0.006, k, s.plain("#2a262a"), thick=0.005)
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
    arms(s)
    steel = lambda p: relief.plated(p, 0.035, seed=p.h, dent=3)
    hale.forearms(s, STEEL, face=steel)
    hale.shins(s, STEEL, face=lambda p: ridged(steel(p)))
    guige(s, "#5a3d2c", "#38251b", s.plain(STEEL_WORN, "metal"), "#a58a68")
    shoulders(s)
    collar(s)
    s.bones["belt"] = ("hips", (0.228, 0.935, 0.020))  # where the sword hangs, clear of the steel at his hip
    return Entry(s.name, s.part, ["main", "trim", "skin"], s.bones, s.springs)


# --- hair -----------------------------------------------------------------------------------------------------------------


def hair():
    """Parted at his left and brushed over: a few large locks, each with its own point, that lift off the head at the ends."""
    h = Hair("hair:aldric", 9, ring=0.192, cap=0.78).cap(0.007, line=hairline).drawn(182, 8, lift=26)
    how = dict(root=0.42, belly=0.42, thick=0.34, cup=0.26, fine=1.2, n=18, sides=8)
    part = 20
    # The nape: short points that turn up at the collar.
    for i, a in enumerate((112, 138, 163, 188, 213, 238)):
        k = (-1) ** i
        h.blade([(a, 0.140, 0.006), (a + 2 * k, 0.096, 0.017), (a + 5 * k, 0.056, 0.017), (a + 12 * k, 0.022 + 0.010 * (i % 2), 0.036)], 0.027, skin=(3, 2)[i % 2], **how)
    # Behind: large locks out of the crown, one over the other, that end at different heights.
    for i, (a, turn, end, w) in enumerate(((104, 14, 0.094, 0.034), (132, -12, 0.070, 0.036), (160, 14, 0.084, 0.036), (190, -14, 0.066, 0.037), (218, 13, 0.082, 0.036), (250, -12, 0.092, 0.034))):
        h.blade([(a, 0.228, 0.006), (a - turn * 0.4, 0.192, 0.024), (a - turn * 0.2, 0.140, 0.026), (a + turn, end, 0.042)], w, skin=(2, 3, 0, 2, 3, 2)[i], **how)
    # From the parting over to the right: three broad ones, the last lifts over the ear.
    for i, (a1, high, low, w, skin) in enumerate(((-118, 0.200, 0.118, 0.035, 2), (-92, 0.196, 0.092, 0.034, 0), (-68, 0.194, 0.098, 0.030, 3))):
        h.blade([(part + 6, 0.236, 0.008), (part - 34 - 6 * i, 0.232, 0.028), (a1 + 20, high, 0.031), (a1, (high + low) / 2, 0.024), (a1 - 14, low, 0.044)], w, skin=skin, **{**how, "n": 28})
    # And to the left.
    for i, (a1, high, low, w, skin) in enumerate(((104, 0.196, 0.104, 0.032, 1), (80, 0.190, 0.090, 0.029, 2), (60, 0.190, 0.112, 0.023, 0))):
        h.blade([(part + 12, 0.236, 0.008), (part + 26, 0.228, 0.022), (a1 - 12, high, 0.026), (a1, (high + low) / 2, 0.020), (a1 + 12, low, 0.040)], w, skin=skin, **{**how, "n": 26})
    # Over the brow: one great lock that rises from the parting and comes down past the temple, one that lies on it and
    # ends over the right eye, one short one that falls the other way.
    h.blade([(part + 2, 0.224, 0.006), (4, 0.227, 0.030), (-20, 0.200, 0.040), (-42, 0.158, 0.036), (-50, 0.098, 0.036)], 0.031, skin=1, **{**how, "n": 30})
    h.blade([(part + 1, 0.216, 0.006), (12, 0.216, 0.032), (-6, 0.190, 0.042), (-21, 0.150, 0.034), (-17, 0.104, 0.028)], 0.0225, skin=0, **{**how, "n": 28})
    h.blade([(part + 4, 0.214, 0.006), (28, 0.210, 0.031), (38, 0.174, 0.034), (43, 0.136, 0.028), (38, 0.098, 0.030)], 0.0215, skin=2, **{**how, "n": 26})
    h.blade([(part, 0.210, 0.006), (18, 0.204, 0.033), (6, 0.174, 0.036), (10, 0.126, 0.026)], 0.0130, skin=3, **how)
    # The crown, where all of them begin; the middle one ends in a tuft that stands off.
    for x, w, skin, off in ((-0.032, 0.027, 2, 0.0), (0.032, 0.027, 1, 0.0), (0.002, 0.028, 0, 0.012)):
        h.blade([[x * 0.6 + 0.014, CHIN + 0.236, 0.046], [x + 0.004, CHIN + 0.2475, -0.006], [x, CHIN + 0.238, -0.062], [x * 1.3, CHIN + 0.208, -0.108], [x * 1.6, CHIN + 0.158, -0.126 - off]], w, raw=True, up=[x * 4, 1.0, -0.5], skin=skin, **how)
    # Behind the fringe the hair rises in short locks from its line, or the scalp would show there as a band.
    for i, a in enumerate((-30, -17, -5, 7, 18, 28, 38, 48, 57)):
        low, m = float(hairline(abs(a))), 1 if a > 20 else -1
        h.blade([(a, low - 0.004 - 0.003 * (i % 2), 0.002), (a + m * 4, low + 0.016, 0.012), (a + m * 10, low + 0.036, 0.015), (a + m * 16, low + 0.052, 0.006)], 0.0150, skin=2 + i % 2, straight=(0.5, 1.0), **{**how, "root": 0.12, "belly": 0.45, "tip": 0.4, "n": 12, "sides": 6})
        h.made.pop()
    h.wisps([(-50, 0.026), (-34, 0.020), (30, 0.020), (50, 0.026)], hairline, lean=6)
    # Before the ears.
    for m in (-1, 1):
        h.blade([(m * 60, 0.172, 0.005), (m * 71, 0.132, 0.018), (m * 74, 0.092, 0.014), (m * 68, 0.052, 0.016)], 0.0135, skin=3, **how)
    # Narrower ones that lie over the joins behind.
    for i, (a, turn, end) in enumerate(((118, 12, 0.084), (147, -10, 0.062), (176, 12, 0.078), (204, -12, 0.058), (234, 11, 0.080))):
        h.blade([(a, 0.204, 0.028), (a - turn * 0.4, 0.166, 0.034), (a - turn * 0.1, 0.122, 0.035), (a + turn, end, 0.050)], 0.0130, skin=(1, 3, 0)[i % 3], **{**how, "sides": 6})
    h.points().loose([
        ([(16, 0.214, 0.036), (0, 0.202, 0.046), (-14, 0.166, 0.046), (-10, 0.122, 0.038)], 0.8),
        ([(122, 0.140, 0.036), (130, 0.096, 0.044), (142, 0.058, 0.058)], 0.8),
        ([(-118, 0.140, 0.036), (-128, 0.092, 0.046), (-140, 0.052, 0.058)], 0.8),
        ([(176, 0.070, 0.024), (180, 0.034, 0.034), (170, 0.004, 0.050)], 0.8),
    ])
    return h
