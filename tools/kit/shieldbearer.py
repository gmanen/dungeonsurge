"""The goblin shieldbearer: the goblins' body (`goblin.py`), squat and broad, behind whatever stops a blow.

An iron cooking pot upside down on its head, somebody's mail to its knees, tied with rope. Its shield, a cellar
door, and its club, a table's leg, are held things and made in the game (`models/gear.ts`).
"""

import math

import numpy as np

import goblin
from drawn import folds, hung, muddy, pen, quad, sewn, stitches, tone, under, wedge
from goblin import CLOTH, ELBOW, HEAD, LEATHER, LINEN, MAIN, METALS, SEAM, STEEL, THREAD, WRIST, Wear, girdle, grown, on_arm, on_leg, on_trunk, skeleton, smooth, trunk, wound
from mesh import curve, unit
from solid import around, ragged

D = math.pi / 180
HUMAN, body, drape_on, build = goblin.HUMAN, goblin.body, goblin.drape_on, goblin.build
IRON, SOOT, RUST, BRIGHT = "#54585c", "#34363a", "#6e4b37", "#8b9094"
METALS.update((IRON, SOOT, RUST, BRIGHT))

# Broad and low: short bowed legs, a barrel of a chest, thick arms, the ears flat under the pot's rim.
FORM = {
    "hips": (1.34, 0.92, 1.30), "chest": (1.38, 0.94, 1.30), "neck": (1.4, 0.7, 1.3), "head": ((1.14, 1.06, 1.10), (0, -0.015, 0.02)),
    "leftEar0": ((0.86, 0.42, 1.0), (0, -0.050, 0)), "leftEar1": ((0.86, 0.55, 1.0), (0, 0.040, 0)), "leftEar2": ((0.80, 0.55, 1.0), (0.02, 0.060, 0)),
    "leftUpperArm": (0.88, 1.36, 1.36), "leftLowerArm": (0.90, 1.44, 1.44), "leftHand": (1.16, 1.24, 1.24),
    "leftUpperLeg": (1.42, 0.80, 1.42), "leftLowerLeg": (1.36, 0.78, 1.36), "leftFoot": (1.26, 1.10, 1.18),
}
COLLIDERS = [(b, at, to, r * 1.3) for b, at, to, r in goblin.COLLIDERS]


def mail_start():
    a, t = np.meshgrid(np.linspace(7, 353, 49) * D, np.linspace(0, 1, 11))
    y = 0.815 - t * 0.40
    q = trunk(a, np.maximum(y, 0.76), 0.014 + 0.085 * t)
    q[..., 1] = y
    return q


GARMENTS = {"mail": dict(start=mail_start, net=(8, 37), low=0.25, top=0.90, full=1.25, gather=[5, 0.02], bend=3.5, waves=2, mass=0.8, frames=60, pins=[1, 0.4], lean=0.1, seed=4)}


def links(p, across, down, seed=0):
    """Rings in rows, each hanging in two above: clear in a few patches, only hinted at elsewhere."""
    from PIL import Image

    u, v = p.grid()
    y = v * down
    row = np.floor(y)
    x = u * across + 0.5 * (row % 2)
    dx, dy = x - np.floor(x) - 0.5, y - row - 0.35
    r = np.hypot(dx, dy * 0.9)
    ring = np.clip(1 - np.abs(r - 0.40) / 0.13, 0, 1) * (dy > -0.12)
    rng = np.random.default_rng(seed)
    spots = np.zeros_like(u)
    for _ in range(9):
        a, b, w = rng.uniform(0, 1), rng.uniform(0.1, 0.95), rng.uniform(0.06, 0.13)
        spots = np.maximum(spots, np.exp(-((((u - a + 0.5) % 1 - 0.5) / w) ** 2) - ((v - b) / (w * 2)) ** 2))
    much = 0.52 + 0.48 * smooth(0.25, 0.5, spots)
    # Every link stands out a little: the light runs over them as the mail turns.
    p.emboss(lambda *_: 1.5 * ring - 0.8)
    return p.shade(0.82 + much * (0.42 * ring - 0.20 * (r < 0.24)))


def gone(p, places):
    """Holes where links have burst: dark, their edge in single links, and what it wears under it."""
    u, v = p.grid()
    from solid import wash

    for a, b, wide, high in places:
        turn = np.arctan2((v - b) / high, (u - a) / wide)
        d = np.hypot((u - a) / wide, (v - b) / high) * (1 + 0.13 * np.sin(turn * 5 + a * 40) + 0.07 * np.sin(turn * 11))
        wash(p, np.clip((1 - d) * 14, 0, 1), (0.36, 0.32, 0.34))
        p.emboss(lambda *_, d=d: -2.0 * np.clip((1 - d) * 8, 0, 1))
        for k in range(9):
            t = k / 9 * math.tau
            x, y = a + wide * 1.04 * math.cos(t), b + high * 1.04 * math.sin(t)
            p.dot(x, y, 0.0062, (0, 225)).dot(x, y, 0.0032, (0, 90))


def leathers(p, hem):
    """What holds the mail together by now: strips of hide along its edges, laced on."""
    strip = [(k / 40, (hem - 0.005 * math.sin(k * 1.3))) for k in range(41)]
    p.poly([*strip, (1, 1), (0, 1)], LEATHER)
    tone(p, [[(u, v) for u, v in strip] + [(u, v + 0.018) for u, v in strip[::-1]]], (0.70, 0.64, 0.64))
    p.emboss(lambda u, v: 2.4 * smooth(hem - 0.004, hem + 0.012, v))
    stitches(p, [(0.01, hem), (0.33, hem - 0.004), (0.66, hem + 0.003), (0.99, hem)], 46, 26, THREAD, 5)


def mail(w, cover=links):
    y = np.linspace(1.235, 0.800, 26 // w.plain)
    aa, yy = np.meshgrid(around(96 // w.plain + 1), y)
    pull = np.exp(-(((yy - 0.815) / 0.05) ** 2))
    q = trunk(aa, yy, 0.024 + 0.024 * np.exp(-(((yy - 0.880) / 0.05) ** 2)) + 0.008 * pull * np.cos(aa * 9) + 0.004 * np.sin(yy * 30 + 2 * np.sin(aa * 2)))
    q[:, -1] = q[:, 0]
    p = w.patch(1200, 560, MAIN)
    cover(p, 74, 34, 1)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.0046 if cover is links else 0.0026, ink_at=0.006, pen_width=6, least=5)
    if cover is links:
        gone(p, [(0.115, 0.62, 0.034, 0.10), (0.80, 0.40, 0.022, 0.07)])
        # A yoke of hide where the weight hangs.
        yoke = [(k / 40, 0.20 + 0.055 * abs(math.cos(k / 40 * math.tau)) + 0.008 * math.sin(k * 1.7)) for k in range(41)]
        p.poly([(0, 0), *yoke, (1, 0)], LEATHER)
        tone(p, [[(u, v) for u, v in yoke] + [(u, v - 0.022) for u, v in yoke[::-1]]], (0.72, 0.66, 0.66))
        p.emboss(lambda u, v: 2.4 * smooth(0.004, -0.012, v - np.interp(u, *zip(*yoke))))
        for lo, hi in ((0, 14), (13, 27), (26, 40)):
            stitches(p, yoke[lo : hi + 1 : 2] if (hi - lo) % 2 == 0 else yoke[lo:hi + 1], 14, 28, THREAD, 5)
    tone(p, [wedge(u, 1, u + d, 0.76, 0.024) for u, d in ((0.06, 0.01), (0.2, -0.01), (0.33, 0.012), (0.46, 0.01), (0.6, -0.014), (0.74, 0.01), (0.88, -0.01))], CLOTH)
    # A split over the breast, held with rope.
    pen(p, [[(0.5, 0.12), (0.506, 0.3), (0.5, 0.48)]], 14, SEAM)
    for k in range(3):
        v = 0.20 + k * 0.09
        p.line([(0.484, v), (0.520, v + 0.05)], 0.007, goblin.ROPE)
        p.line([(0.520, v), (0.484, v + 0.05)], 0.007, goblin.ROPE)
    dark = w.patch(40, 40, (0, 80))
    w.part.sheet(q, 0.012, p, on_trunk, away=np.stack([y * 0, y, y * 0], 1), lining_patch=dark, closed=True)
    rows, cols = 24 // w.plain, 120 // w.plain + 1
    q = hung("shieldbearer-mail", (rows, cols))
    t = np.linspace(0, 1, rows)[:, None] ** 3
    q = q + (t * ragged(cols, 8, 0.050, 8 // w.plain))[..., None] * unit(q[-1] - q[-4])[None]
    p = w.patch(1300, 640, MAIN)
    cover(p, 84, 42, 2)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.0070 if cover is links else 0.0045, ink_at=0.009, pen_width=7, least=7)
    if cover is links:
        gone(p, [(0.38, 0.46, 0.030, 0.11), (0.70, 0.66, 0.020, 0.075), (0.09, 0.56, 0.016, 0.06)])
        sewn(p, quad(0.57, 0.42, 0.075, 0.23, 0.06), LEATHER, THREAD, 16)
        leathers(p, 0.90)
    tone(p, [under(0.10, 0.02, 5)], CLOTH)
    # Links of brass above it, half of them gone.
    for u0, u1 in ((0.03, 0.22), (0.30, 0.41), (0.55, 0.83)) if cover is links else ():
        p.line([(u0, 0.875), (u1, 0.875)], 0.009, (1, 190))
    muddy(p, 0.86, 1)

    def near(p_):
        k = smooth(0.80, 0.56, p_[:, 1]) * (0.30 + 0.45 * smooth(-0.06, 0.10, p_[:, 2]))
        s = smooth(-0.10, 0.10, p_[:, 0])
        return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}

    middle = q[..., 0].mean(1) * 0
    w.part.sheet(q, 0.013, p, near, away=np.stack([middle, q[..., 1].mean(1), middle], 1), lining_patch=dark)
    # Wide sleeves to the elbow.
    m = w.part.mark()
    x = np.linspace(0.135, 0.455, 15)
    a = around(49)
    line = np.stack([x, x * 0 + 1.19, x * 0 + 0.03], 1)
    t = np.linspace(0, 1, 15)[:, None]
    r = 0.074 + 0.018 * smooth(0, 0.7, t) + 0.004 * np.sin(x[:, None] * 50 + 2 * np.cos(a)) * smooth(0.1, 0.4, t)
    q = line[:, None] + np.stack([0 * a, np.cos(a), np.sin(a)], -1)[None] * r[..., None]
    q[..., 0] += t**3 * ragged(49, 13, 0.035, 6)
    q[:, -1] = q[:, 0]
    p = w.patch(520, 380, MAIN)
    cover(p, 32, 24, 3)
    tone(p, [wedge(0.3, 0.3, 0.24, 1, 0.12), wedge(0.72, 0.25, 0.78, 1, 0.12)], CLOTH)
    if cover is links:
        leathers(p, 0.88)
    w.part.sheet(q, 0.012, p, on_arm, away=line, lining_patch=dark, closed=True)
    w.part.mirror(m)


def pot(w):
    """Upside down and pulled down to the brow; its three feet stand up like a crown's points."""
    base = HEAD + [0, 0.170, -0.012]
    tilt = 7 * D
    up = np.array([0.06, math.cos(tilt), -math.sin(tilt)])
    up = unit(up)
    ahead = unit(np.array([0, 0, 1.0]) - up * up[2])
    side = np.cross(up, ahead)
    lay = lambda x, y, z: base + np.asarray(x)[..., None] * side + np.asarray(y)[..., None] * up + np.asarray(z)[..., None] * ahead
    a = around(65)
    knots = [0, 0.06, 0.12, 0.2, 0.45, 0.7, 0.86, 0.95, 1]
    form = curve(knots, [[0.176, 0.0], [0.180, 0.010], [0.166, 0.020], [0.152, 0.032], [0.164, 0.090], [0.150, 0.150], [0.110, 0.186], [0.060, 0.200], [0.002, 0.204]])(np.linspace(0, 1, 30))
    r, y = form[:, :1], form[:, 1:]
    # Two blows it has stopped.
    dent = lambda at, high, wide, deep: deep * np.exp(-((np.angle(np.exp(1j * (a - at))) / wide) ** 2) - ((y - high) / 0.035) ** 2)
    r = r - dent(0.75, 0.115, 0.34, 0.026) - dent(-2.2, 0.08, 0.3, 0.020)
    q = lay(r * np.sin(a), y + 0 * a, 1.10 * r * np.cos(a))
    q[:, -1] = q[:, 0]
    p = w.patch(1000, 460, IRON)
    rng = np.random.default_rng(3)
    for _ in range(26):  # rust where the water stood
        u, v = rng.uniform(0, 1), rng.choice([rng.uniform(0.02, 0.24), rng.uniform(0.6, 0.95)])
        p.dot(u, v, rng.uniform(0.006, 0.020), RUST, squash=rng.uniform(0.4, 0.8))
    tone(p, [[(0, 0.20), *((u, 0.31 + 0.02 * math.sin(u * 40)) for u in np.linspace(0, 1, 40)), (1, 0.20)]], (0.62, 0.60, 0.64))
    tone(p, [wedge(u, 1, u + 0.02, 0.5, 0.05) for u in (0.08, 0.3, 0.86)], (0.74, 0.72, 0.76))
    p.poly([(0.565, 0.42), (0.590, 0.40), (0.600, 0.66), (0.585, 0.74), (0.572, 0.62)], BRIGHT)
    p.poly([(0.408, 0.44), (0.420, 0.43), (0.424, 0.60), (0.414, 0.64)], BRIGHT)
    for at, high in ((0.62, 0.60), (0.15, 0.45)):  # the dents
        pen(p, [[(at - 0.05, high - 0.10), (at, high - 0.02), (at + 0.01, high + 0.12)], [(at + 0.06, high - 0.08), (at + 0.03, high + 0.03), (at + 0.03, high + 0.10)]], 7, (0.45, 0.42, 0.46))
    p.line([(0, 0.055), (1, 0.055)], 0.007, BRIGHT)
    middle = lay(form[:, 0] * 0, form[:, 1] - 0.02, form[:, 0] * 0)
    w.part.grid(q, p, "head", away=middle)
    inner = q[:14] + (middle[:14, None] - q[:14]) * 0.10
    w.part.grid(inner[:, ::-1], w.patch(40, 40, SOOT), "head", away=None)
    if np.sum(w.part.chunks[-1][1] * (inner[:, ::-1] - middle[:14, None]).reshape(-1, 3)) > 0:
        w.part.chunks[-1][1] *= -1
        w.part.chunks[-1][3] = w.part.chunks[-1][3][:, ::-1]
    iron, bright = w.patch(40, 40, SOOT), w.patch(40, 40, IRON)
    for k in range(3):
        b = k * math.tau / 3 + 0.5
        foot = lay(*(np.array(v) for v in ([0.088 * math.sin(b), 0.104 * math.sin(b), 0.116 * math.sin(b)], [0.165, 0.222, 0.262], [0.095 * math.cos(b), 0.112 * math.cos(b), 0.124 * math.cos(b)])))
        w.part.tube(foot, [0.026, 0.019, 0.022], bright, "head", sides=9)
    # Its lugs, and the handle that fell back over its neck.
    for m in (1, -1):
        b = m * 1.9
        c = lay(np.array(0.166 * math.sin(b)), np.array(0.070), np.array(0.18 * math.cos(b)))
        out = unit(side * math.sin(b) + ahead * math.cos(b))
        t = np.linspace(0, math.pi, 9)
        w.part.tube(c + np.cos(t)[:, None] * up * 0.030 + np.sin(t)[:, None] * out * 0.036, 0.010, iron, "head", sides=7)
    t = np.linspace(-1, 1, 25)
    b = 1.9 * np.where(t < 0, -1, 1) + (np.sign(t) - t) * (math.pi - 1.9)
    bow = lay(0.196 * np.sin(b), 0.070 - 0.135 * (1 - t**2), 0.215 * np.cos(b))
    w.part.tube(bow, 0.0085, iron, "head", sides=7)


def ladle(w):
    steel = w.patch(40, 80, STEEL)
    at = trunk(np.array(-1.05), np.array(0.80), 0.055)
    near = w.swing("ladle", "hips", [at, at + [-0.012, -0.12, 0.010], at + [-0.018, -0.25, 0.014]], stiff=0.7, gravity=0.7, drag=0.35, radius=0.02)
    w.part.tube(np.array([[0.012, 0.012, 0], [0, 0.02, 0.012], [-0.004, -0.02, 0.014], [-0.012, -0.12, 0.014], [-0.016, -0.20, 0.016]]) + at, [0.007, 0.009, 0.009, 0.008, 0.010], steel, near, sides=6)
    w.part.blob(at + [-0.020, -0.235, 0.026], (0.046, 0.034, 0.042), steel, near, n=9)


def outfit():
    from pack import Entry

    w = Wear("outfit:shieldbearer")
    mail(w)
    girdle(w)
    pot(w)
    ladle(w)
    m = w.part.mark()
    wound(w, [(0.10, 0.215, 0.002), (0.10, 0.14, -0.002), (0.10, 0.070, -0.006)], [0.046, 0.040, 0.042], 4, on_leg, LINEN, 0.2)
    wound(w, [ELBOW + [0.08, 0, 0], ELBOW + [0.20, 0, 0], WRIST - [0.01, 0, 0]], [0.050, 0.045, 0.036], 5, on_arm, LEATHER, 0.6)
    w.part.mirror(m)
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


PARTS = [n for n in goblin.PARTS if not n.startswith("outfit")] + ["outfit:shieldbearer", "outfit:cooper", "outfit:sleeper"]


def make(name):
    if not name.startswith("outfit"):
        return goblin.make(name)
    import goblinkin

    return {"shieldbearer": outfit, "cooper": goblinkin.cooper, "sleeper": goblinkin.sleeper}[name.partition(":")[2]]()
