"""The cave spider: a small shield of a body, a heavy abdomen with a pale false face on it, eight long hard legs.

Its bones are those the game's movements turn (`poseSpider` in `scene/pose.ts`), and stand as those do at
rest: the upper legs straight out, the lower ones straight down.
"""

import math

import numpy as np

from drawn import pen, tone
from mesh import Atlas, Part, curve, smooth, unit
from rat import clumps, dyed, edge, fringe, other, slope, tuft
from solid import around, ball, bar, bent, cast, hollows, melt, over, skin, twins, wash

HIDE, JAWS, HAIR = (1, 200), (0, 200), (2, 200)
DYES = ["skin", "main", "trim"]
FANG, MARK = "#b7a27a", "#9a8ca6"
SHADE, INK = (0.60, 0.56, 0.64), (0.36, 0.32, 0.40)

Y = 0.42
UPPER, LOWER = 0.42, 0.74  # as in `pose.ts`
PARTS = ["body", "face:lidless", "face:lidless:shut", "outfit:plain", "outfit:brood", "outfit:thorned"]
HUMAN, COLLIDERS = None, []
BITE = np.array([0.048, 0.420, 0.270])


def skeleton():
    b = {"body": (None, (0, Y, 0)), "head": ("body", (0, Y, 0.2)), "abdomen": ("body", (0, Y + 0.05, -0.18))}
    for side, m in (("L", 1), ("R", -1)):
        b[f"fang{side}"] = ("head", (BITE[0] * m, BITE[1], BITE[2]))
        for i in range(4):
            z = 0.13 - i * 0.09
            b[f"hip{side}{i}"] = ("body", (m * 0.14, Y, z))
            b[f"knee{side}{i}"] = (f"hip{side}{i}", (m * (0.14 + UPPER), Y, z))
    return b


shield = melt(
    0.045,
    ball((0, 0.425, -0.02), (0.158, 0.088, 0.165)),
    ball((0, 0.455, 0.05), (0.100, 0.085, 0.130)),
    ball((0, 0.450, 0.185), (0.098, 0.078, 0.095)),  # the head runs into it
    *twins(lambda m: bar((m * 0.030, 0.505, 0.225), (m * 0.085, 0.492, 0.190), 0.018, 0.022)),  # brows over the eyes
    ball((0, 0.440, -0.20), (0.035, 0.035, 0.050)),  # a waist as thin as a wrist
)
sack = melt(
    0.06,
    ball((0, 0.530, -0.520), (0.262, 0.232, 0.290)),
    ball((0, 0.560, -0.420), (0.215, 0.205, 0.215)),
    ball((0, 0.470, -0.790), (0.075, 0.070, 0.090)),  # where the silk comes from
)


def carapace(part):
    z = np.concatenate([[0.282, 0.279, 0.272, 0.26], np.linspace(0.245, -0.22, 34)])
    line = np.stack([z * 0, z * 0 + 0.445, z], 1)
    q = skin(shield, line, around(45), far=0.3)
    q[0] = q[0].mean(0)
    p = part.atlas.patch(700, 620).fill(HIDE)
    at = over(q, p.w, p.h)
    hollows(p, q, shield, SHADE, reach=0.025, at=0.52)
    # Grooves from the middle to each leg, and a paler rim.
    rim = np.abs(at[..., 0]) / np.maximum(np.interp(at[..., 2], [-0.18, -0.02, 0.12, 0.27], [0.06, 0.152, 0.125, 0.09]), 1e-3)
    wash(p, edge(rim - 0.86, 0.03) * edge(at[..., 1] - 0.40, 0.005), (1.09, 1.08, 1.09))
    ang, r = np.arctan2(at[..., 0], at[..., 2] + 0.01), np.hypot(at[..., 0], at[..., 2] + 0.01)
    for a in (0.62, 1.15, 1.75, 2.35):
        for m in (-1, 1):
            w = 0.0045 * smooth(0.015, 0.05, r) * smooth(0.145, 0.09, r)
            wash(p, np.clip((w - r * np.abs(ang - m * a)) / 0.001, 0, 1) * (at[..., 1] > 0.43), INK)
    wash(p, edge(0.026 - r, 0.002) * (at[..., 1] > 0.43), INK)
    near = lambda x: {"head": smooth(0.12, 0.20, x[:, 2]), "body": 1 - smooth(0.12, 0.20, x[:, 2])}
    part.grid(q, p, near, away=line)
    hair = part.atlas.patch(40, 90).fill(HAIR)
    rng = np.random.default_rng(8)
    for k in range(16):
        x, zz = rng.uniform(-0.08, 0.08), rng.uniform(0.02, 0.24)
        o0 = unit(np.array([x * 5, 1, 0.2]))
        s = cast(shield, np.array([x * 0.4, 0.44, zz]), o0, 0.3)
        o = slope(shield, s[None])[0]
        tuft(part, hair, s, o + [0, 0, -0.5], o, rng.uniform(0.045, 0.075), 0.007, near, 0.1, 0.9)


def field(x, z):
    """Above 0 inside the dark leaf on its back, whose edge runs in scallops (in metres)."""
    wide = np.interp(z, [-0.87, -0.76, -0.62, -0.42, -0.25], [0.02, 0.105, 0.172, 0.178, 0.105])
    return wide + 0.026 * np.abs(np.sin((z + 0.25) * math.pi / 0.092)) - np.abs(x)


def folds(q):
    """A skin that is too big for what is in it: creases down the flanks, dents over the back where its muscles hold."""
    x, y, z = np.moveaxis(q, -1, 0)
    ax = np.abs(x)
    flank = smooth(0.10, 0.20, ax) * smooth(0.36, 0.42, y) * smooth(-0.25, -0.34, z) * smooth(-0.85, -0.76, z)
    crease = np.abs(np.sin((z + 0.25 - 0.35 * (0.6 - y)) * math.pi / 0.092)) ** 0.6 - 0.75
    dents = sum(np.exp(-((ax - dx) ** 2 + (z - dz) ** 2) / 0.016**2) for dx, dz in ((0.112, -0.355), (0.125, -0.60), (0.085, -0.69)))
    keel = np.exp(-((x / 0.012) ** 2)) * smooth(-0.62, -0.66, z) * smooth(-0.84, -0.78, z)
    return 0.017 * crease * flank - (0.012 * dents + 0.008 * keel) * (y > 0.52)


def abdomen(part):
    z = np.concatenate([[-0.195, -0.20, -0.212], np.linspace(-0.23, -0.83, 58), [-0.85, -0.868, -0.878]])
    line = np.stack([z * 0, np.interp(z, [-0.88, -0.8, -0.6, -0.2], [0.47, 0.475, 0.53, 0.55]), z], 1)
    q = skin(sack, line, around(57), far=0.45)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    p = part.atlas.patch(1000, 760).fill(HIDE)
    at = over(q, p.w, p.h)
    q = q + slope(sack, q.reshape(-1, 3)).reshape(q.shape) * folds(q)[..., None]
    x, y, zz = np.moveaxis(at, -1, 0)
    ax = np.abs(x)
    # Darker below, with an edge that wanders; a few darker chevrons over the back.
    wash(p, edge(0.475 + 0.018 * np.sin(zz * 34) + 0.01 * np.sin(zz * 71) - y, 0.003), SHADE)
    top = y > 0.50
    # A dark leaf over the back, pale along its edge; the creases beside it are drawn as well as shaped.
    leaf = field(x, zz)
    wash(p, edge(leaf, 0.002) * top, (0.80, 0.77, 0.83))
    wash(p, edge(-leaf, 0.002) * edge(y - 0.47, 0.01) * edge(-0.24 - zz, 0.01), (1.04, 1.02, 1.04))
    rim = 0.0062 * (0.55 + 0.45 * np.sin(zz * 61)) + 0.002 - np.abs(leaf + 0.006)
    dyed(p, edge(np.where(top, rim, -1), 0.0018), (2, 185))
    fringe(p, np.where(top, leaf - 0.004, 1), 0.003)
    crease = np.abs(np.sin((zz + 0.25 - 0.35 * (0.6 - y)) * math.pi / 0.092))
    wash(p, edge(0.13 * smooth(0.0, 0.05, -leaf) - crease, 0.05) * edge(y - 0.44, 0.02) * edge(-0.27 - zz, 0.02), SHADE)
    clumps(p, 5, 0.16, 0.86, ((0.13, 0.33), (0.67, 0.87)), 7, 1.7)
    for k, z0 in enumerate((-0.655, -0.715, -0.770)):
        d = zz - (z0 + 0.55 * ax)
        wash(p, edge(0.011 - np.abs(d) - 0.05 * ax, 0.002) * edge((0.15, 0.12, 0.085)[k] - ax, 0.004) * top, INK)
    # The mark: two slanted hollow eyes and a jaw, seen from above when it runs at you.
    skullish = 1 - np.sqrt((x / 0.118) ** 2 + ((zz + 0.490) / 0.100) ** 2)
    jaw = 1 - np.sqrt((x / 0.072) ** 2 + ((zz + 0.395) / 0.062) ** 2)
    wobble = 0.05 * np.sin(np.arctan2(x, zz + 0.47) * 7 + 0.6)
    shape = np.maximum(skullish, jaw) + wobble
    eye = 1 - np.sqrt(((ax - 0.050 + 0.25 * (zz + 0.478)) / 0.030) ** 2 + ((zz + 0.478) / 0.034) ** 2)
    nose = 1 - np.sqrt((x / 0.012) ** 2 + ((zz + 0.425) / 0.020) ** 2)
    slits = np.minimum(0.005 - np.abs(((x + 0.013) % 0.026) - 0.013), zz + 0.392)
    m = np.minimum(np.minimum(shape * 0.08, -eye * 0.03), np.minimum(-nose * 0.015, -slits)) * 1.0
    m = np.where(top, m, -1)
    dyed(p, edge(m, 0.0018), MARK)
    wash(p, edge(m, 0.0018) * edge(-0.505 - zz, 0.004), (0.84, 0.80, 0.86))
    near = lambda s: {"abdomen": smooth(-0.16, -0.21, s[:, 2]), "body": 1 - smooth(-0.16, -0.21, s[:, 2])}
    part.grid(q, p, near, away=line)
    hair = part.atlas.patch(40, 90).fill((2, 150))
    rng = np.random.default_rng(2)
    n = 0
    while n < 38:
        way = unit(rng.normal(size=3) * [1, 0.7, 1] + [0, 0.45, -0.15])
        s = cast(sack, np.array([0, 0.53, -0.52]), way, 0.5)
        if way[1] < 0.02 or (abs(s[0]) < 0.14 and -0.62 < s[2] < -0.32 and s[1] > 0.6):
            continue
        o = slope(sack, s[None])[0]
        tuft(part, hair, s, o + [0, 0.15, -0.55], o, rng.uniform(0.07, 0.15), 0.0075, "abdomen", 0.12, 0.9)
        n += 1
    for m_ in (-1, 1):
        part.tube([(m_ * 0.022, 0.46, -0.86), (m_ * 0.030, 0.452, -0.90), (m_ * 0.026, 0.450, -0.925)], [0.020, 0.015, 0.004], part.atlas.patch(30, 30).fill((1, 150)), "abdomen", sides=8)


def coat(part):
    """Locks of stiff hair along the edge of the leaf and down the flanks, and a brush of them at the end."""
    dark, light = (part.atlas.patch(50, 120).fill(HIDE) for _ in range(2))
    tone(dark, [[(0, 0), (1, 0), (1, 1), (0, 1)]], (0.80, 0.77, 0.83))
    for p in (dark, light):
        p.poly([(0, 0.50), (0.3, 0.60), (0.5, 0.48), (0.75, 0.60), (1, 0.50), (1, 1), (0, 1)], (2, 195))
    for p in (dark, light):
        tone(p, [[(0, 0), (1, 0), (1, 0.2), (0.5, 0.32), (0, 0.2)]], SHADE)
        pen(p, [[(0.35, 0.2), (0.45, 0.8)], [(0.68, 0.2), (0.58, 0.7)]], 5, INK)
    rng = np.random.default_rng(6)

    def lock(up, z, patch, long, rise):
        s = cast(sack, np.array([0, 0.53, z]), up, 0.5)
        o = slope(sack, s[None])[0]
        way = np.array([0.25 * np.sign(s[0]), -0.2, -1.0])
        tuft(part, patch, s, unit(way - o * (way @ o)) + o * rise, o, long, 0.020, "abdomen", 0.08, 0.4, 5)

    turned = lambda a, m, back=0.0: unit(np.array([m * math.sin(math.radians(a)), math.cos(math.radians(a)), -back]))
    for m in (-1, 1):
        for r, (a, n, long) in enumerate(((44, 9, 0.085), (66, 8, 0.10), (88, 7, 0.095))):
            for z in np.linspace(-0.30, -0.74, n) + rng.uniform(-0.016, 0.016, n):
                lock(turned(a + rng.uniform(-6, 6), m), z, dark if r == 0 else light, long * rng.uniform(0.8, 1.25), 0.30)
        for a in (12, 40, 68, 96):
            lock(turned(a + rng.uniform(-8, 8), m, 0.9), -0.62, light, rng.uniform(0.09, 0.12), 0.45)


def leg(part, i):
    """Hard, with a bulge before each joint: it bends at the knee, the rest is its shape."""
    z = 0.13 - i * 0.09
    big = (1.18, 1.0, 1.0, 1.10)[i]
    hip, knee = np.array([0.14, Y, z]), np.array([0.14 + UPPER, Y, z])
    # Upper leg.
    t = np.linspace(0, 1, 16)
    r = big * curve([0, 0.10, 0.2, 0.55, 0.86, 1], [0.030, 0.040, 0.031, 0.043, 0.034, 0.036])(t)
    path = hip + (knee - hip) * t[:, None] + np.stack([t * 0, 0.014 * np.sin(t * math.pi), t * 0], 1)
    p = part.atlas.patch(130, 300).fill(HIDE)
    tone(p, [[(0.55, 0), (0.95, 0), (0.95, 1), (0.55, 1)]], SHADE)
    tone(p, [[(0, 0.16), (1, 0.16), (1, 0.215), (0, 0.215)], [(0, 0.90), (1, 0.90), (1, 1), (0, 1)]], INK)
    p.poly([(0, 0.70), (0.25, 0.67), (0.5, 0.71), (0.75, 0.67), (1, 0.70), (1, 0.83), (0.75, 0.86), (0.5, 0.82), (0.25, 0.86), (0, 0.83)], HAIR)
    up = f"hipL{i}"
    part.tube(path, r, p, lambda s: {"body": smooth(0.155, 0.12, s[:, 0]), up: 1 - smooth(0.155, 0.12, s[:, 0])}, sides=10, up=(0, 0, 1))
    # The knee, and the lower leg: a shin, a second joint, and a claw it stands on.
    down = f"kneeL{i}"
    part.blob(knee, np.array([0.041, 0.041, 0.040]) * big, part.atlas.patch(60, 60).fill((1, 170)), down, n=8)
    t = np.linspace(0, 1, 30)
    r = big * curve([0, 0.06, 0.25, 0.44, 0.49, 0.53, 0.75, 0.93, 1], [0.030, 0.034, 0.031, 0.024, 0.031, 0.022, 0.0175, 0.011, 0.001])(t)
    bow = 0.030 * np.sin(np.clip(t / 0.49, 0, 1) * math.pi) - 0.022 * np.sin(np.clip((t - 0.49) / 0.51, 0, 1) * math.pi)
    path = knee + np.stack([bow, -LOWER * t, t * 0], 1)
    p = part.atlas.patch(110, 520).fill(HIDE)
    tone(p, [[(0.30, 0), (0.72, 0), (0.72, 1), (0.30, 1)]], SHADE)
    tone(p, [[(0, 0.462), (1, 0.462), (1, 0.478), (0, 0.478)], [(0, 0.525), (1, 0.525), (1, 0.545), (0, 0.545)], [(0, 0.90), (1, 0.90), (1, 1), (0, 1)]], INK)
    for v in (0.22, 0.66):
        p.poly([(0, v), (0.25, v - 0.015), (0.5, v + 0.01), (0.75, v - 0.015), (1, v), (1, v + 0.09), (0.75, v + 0.105), (0.5, v + 0.08), (0.25, v + 0.105), (0, v + 0.09)], HAIR)
    part.tube(path, r, p, down, sides=9, up=(0, 0, 1))
    hair = part.atlas.patch(30, 60).fill(HAIR)
    rng = np.random.default_rng(20 + i)
    for k in range(9):
        a = rng.uniform(-0.9, 0.9)
        o = np.array([math.cos(a), 0, math.sin(a)])
        j = int(np.interp(k, [0, 8], [2, 23]))
        tuft(part, hair, path[j] + o * r[j] * 0.8, o + [0, -0.9, 0], o, rng.uniform(0.045, 0.075), 0.0062, down, 0.05, 0.9)
    for k in range(5):
        a = rng.uniform(-0.8, 0.8)
        o = np.array([0, math.cos(a), math.sin(a)])
        s = hip + (knee - hip) * (0.3 + 0.14 * k)
        tuft(part, hair, s + o * 0.038 * big, o + [0.9, 0, 0], o, rng.uniform(0.045, 0.07), 0.0062, up, 0.05, 0.9)


def bite(part):
    """The jaws: two thick red stumps, each with a fang that folds out."""
    root, low = BITE, BITE + [0.006, -0.105, 0.050]
    solid = melt(0.02, bar(root, low, 0.040, 0.030), ball(root * 0.6 + low * 0.4 + [0, 0, 0.014], (0.044, 0.050, 0.044)))
    line = bent([root + [0, 0.030, -0.012], root, low, low + [0, -0.022, 0.006]], 18)
    q = skin(solid, line, around(21), up=(0, 0, 1), far=0.12)
    q[-1] = q[-1].mean(0)
    p = part.atlas.patch(240, 260).fill(JAWS)
    hollows(p, q, solid, SHADE, reach=0.02, at=0.6)
    pen(p, [[(0.42, 0.3), (0.45, 0.5), (0.43, 0.72)], [(0.6, 0.35), (0.58, 0.55), (0.6, 0.75)]], 6, INK)
    tone(p, [[(0, 0.80), (0.25, 0.77), (0.5, 0.81), (0.75, 0.77), (1, 0.80), (1, 1), (0, 1)]], INK)
    part.grid(q, p, "fangL", away=line)
    f = part.atlas.patch(40, 120).fill(FANG)
    f.shade(lambda u, v: 1.08 - 0.5 * (v < 0.24) - 0.16 * (u > 0.6))
    s = np.linspace(0, 1, 9)[:, None]
    part.tube(low + [0.004, -0.006, 0.006] + np.array([0.004, -0.135, 0.030]) * s + np.array([-0.030, 0, -0.055]) * s**2, 0.0155 * np.array([1, 1.08, 1.05, 0.98, 0.86, 0.7, 0.5, 0.28, 0.03]), f, "fangL", sides=8)
    # Feelers beside them.
    p = part.atlas.patch(90, 260).fill(HIDE)
    tone(p, [[(0, 0.42), (1, 0.42), (1, 0.47), (0, 0.47)], [(0.55, 0), (0.95, 0), (0.95, 1), (0.55, 1)]], SHADE)
    path = bent([(0.080, 0.415, 0.215), (0.125, 0.435, 0.300), (0.140, 0.385, 0.365), (0.128, 0.300, 0.385)], 18)
    part.tube(path, curve([0, 0.4, 0.5, 0.85, 1], [0.022, 0.018, 0.022, 0.021, 0.004])(np.linspace(0, 1, 18)), p, "head", sides=9)
    hair = part.atlas.patch(30, 60).fill(HAIR)
    for k, j in enumerate((9, 11, 13, 14, 15)):
        o = unit(np.array([0.8, 0.1 * (k % 3) - 0.1, 0.6 - 0.3 * (k % 2)]))
        tuft(part, hair, path[j] + o * 0.016, o + [0, -0.9, 0.2], o, 0.045, 0.0055, "head", 0.05, 0.9)


EYES = (  # across, up, along; how big
    (0.034, 0.480, 0.0300), (0.074, 0.490, 0.0210), (0.020, 0.516, 0.0150), (0.058, 0.524, 0.0165),
)


def eyes(shut=False):
    part = Part(Atlas(512, 256))
    p = part.atlas.patch(200, 200).fill("#241f2b" if shut else "#6f5f9a")
    if not shut:
        p.dot(0.5, 0.5, 0.20, "#a795d4", 2)
        p.dot(0.5, 0.52, 0.10, "#d9cdf4", 2)
    for m in (-1, 1):
        for x, y, r in EYES:
            start = np.array([m * x * 0.55, y - 0.03, 0.16])
            s = cast(shield, start, unit(np.array([m * x * 0.9, y - 0.44, 0.10])), 0.3)
            o = slope(shield, s[None])[0]
            right = unit(np.cross([0, 1, 0], o))
            part.blob(s + o * r * 0.15, (r, r, r * 0.8), p, "head", axes=[right, np.cross(o, right), o], n=9)
    return part


def body():
    part = Part(Atlas(2048, 1024, 24))
    carapace(part)
    abdomen(part)
    m = part.mark()
    bite(part)
    for i in range(4):
        leg(part, i)
    k = np.array([-1, 1, 1])
    for flat, n, st, faces, w, line in list(part.chunks[m:]):
        part.chunks.append([flat * k, n * k, st, faces[:, ::-1], other(w), line])
    return part


def make(name):
    from pack import Entry

    if name == "body":
        return Entry(name, body(), DYES, kind="monster")
    if name.startswith("outfit"):
        import vermin

        return {"plain": vermin.unburdened, "brood": vermin.brood, "thorned": vermin.thorned}[name.partition(":")[2]]()
    return Entry(name, eyes(name.endswith(":shut")), DYES, face=True)
