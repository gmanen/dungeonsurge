"""Skeletons: one set of bones for all of them, and what the warrior wears (the others: `boneclothes.py`).

A person's size, arms out to the sides, back and legs straight: the stoop comes from the pose
(`poseStooped`). Fewer and thicker bones than a real one has, with gaps wide enough to see through at the
game's distance. The lower jaw belongs to the clothes: the archer has lost it.
"""

import math

import numpy as np

from drawn import folds, muddy, pen, quad, seam, sewn, stitches, tone, under, wedge
from goblin import INK, SHADE, Wear, claw, wound
from mesh import Atlas, Part, curve, smooth, unit
from outfits import LEATHERS, METALS, weave
from solid import around, ball, bar, bent, cast, cut, hollows, melt, over, ragged, skin, twins, wash

D = math.pi / 180
HIPS, CHEST = (0, 0.93, 0), (0, 1.09, 0)
HEAD = np.array([0, 1.555, 0.065])
SHOULDER, ELBOW, WRIST = np.array([0.205, 1.430, -0.005]), np.array([0.500, 1.430, -0.005]), np.array([0.785, 1.430, -0.005])
HIP, KNEE, ANKLE = np.array([0.105, 0.905, 0]), np.array([0.105, 0.490, 0]), np.array([0.105, 0.080, -0.012])
FINGERS = {"Index": (0.032, 0.120, -0.10), "Middle": (0.0, 0.134, 0.0), "Ring": (-0.032, 0.114, 0.12)}
PALM = 0.092
BONE, MAIN, TRIM, OWN = (0, 200), (0, 200), (1, 200), (2, 200)  # OWN: bone among the clothes
IRON, SOOT, RUST, BRIGHT, LEATHER, STRAP, LINEN = "#565a5e", "#303236", "#5e3d2b", "#8d9296", "#4a3729", "#352720", "#7d745c"
METALS.update((IRON, SOOT, BRIGHT, "#41454a"))
LEATHERS.update((LEATHER, STRAP))
CLOTH, SEAM, VOID = (0.68, 0.60, 0.62), (0.42, 0.35, 0.38), (0.15, 0.13, 0.15)
PALE = (1.10, 1.09, 1.06)


def skeleton():
    b = {
        "hips": (None, HIPS), "spine": ("hips", (0, 1.01, 0)), "chest": ("spine", CHEST),
        "neck": ("chest", (0, 1.44, -0.02)), "head": ("neck", tuple(HEAD)),
    }
    for side, m in (("left", 1), ("right", -1)):
        at = lambda p: (p[0] * m, p[1], p[2])
        b[side + "UpperArm"] = ("chest", at(SHOULDER))
        b[side + "LowerArm"] = (side + "UpperArm", at(ELBOW))
        b[side + "Hand"] = (side + "LowerArm", at(WRIST))
        for finger in FINGERS:
            q = finger_line(finger)
            for k, joint in enumerate(("Proximal", "Intermediate", "Distal")):
                b[f"{side}{finger}{joint}"] = (side + "Hand" if k == 0 else f"{side}{finger}{('Proximal', 'Intermediate')[k - 1]}", at(q[k]))
        b[side + "UpperLeg"] = ("hips", at(HIP))
        b[side + "LowerLeg"] = (side + "UpperLeg", at(KNEE))
        b[side + "Foot"] = (side + "LowerLeg", at(ANKLE))
    return b


def finger_line(finger):
    z, long, fan = FINGERS[finger]
    way = np.array([math.cos(fan), 0, -math.sin(fan)])
    return [WRIST + [PALM, 0.004, z] + way * long * t for t in (0, 0.42, 0.74, 1)]


HUMAN = ["hips", "spine", "chest", "neck", "head"] + [
    s + b for s in ("left", "right") for b in ("UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", *(f + j for f in FINGERS for j in ("Proximal", "Intermediate", "Distal")))
]
COLLIDERS = [
    ("head", (0, 0.13, -0.02), None, 0.125),
    ("chest", (0, 0.08, -0.01), (0, 0.27, -0.02), 0.150),
    ("hips", (0.05, 0, 0), (-0.05, 0, 0), 0.115),
    *((s + "UpperLeg", (0, -0.03, 0), (0, -0.38, 0), 0.055) for s in ("left", "right")),
]


def on_spine(p):
    y = p[:, 1]
    low, high = smooth(0.99, 1.11, y), smooth(1.47, 1.56, y)
    return {"hips": 1 - low, "chest": low * (1 - high), "head": high}


def on_arm(p):
    x = np.abs(p[:, 0])
    top, low, end = smooth(0.165, 0.205, x), smooth(ELBOW[0] - 0.02, ELBOW[0] + 0.02, x), smooth(WRIST[0] - 0.02, WRIST[0] + 0.012, x)
    return {"chest": 1 - top, "leftUpperArm": top * (1 - low), "leftLowerArm": low * (1 - end), "leftHand": end}


def on_leg(p):
    low, end = smooth(KNEE[1] + 0.03, KNEE[1] - 0.03, p[:, 1]), smooth(ANKLE[1] + 0.045, ANKLE[1] + 0.005, p[:, 1])
    return {"leftUpperLeg": 1 - low, "leftLowerLeg": low * (1 - end), "leftFoot": end}


# --- the skull ----------------------------------------------------------------------------------------

_h = lambda *p: HEAD + np.array(p)
SOCKET = np.array([0.0415, 0.112, 0.120])
whole = melt(
    0.022,
    ball(_h(0, 0.158, -0.022), (0.097, 0.103, 0.128)),
    ball(_h(0, 0.150, 0.055), (0.078, 0.066, 0.058)),  # the forehead
    ball(_h(0, 0.076, 0.070), (0.056, 0.048, 0.062)),  # the upper jaw
    bar(_h(-0.026, 0.052, 0.112), _h(0.026, 0.052, 0.112), 0.024),
    *twins(lambda m: bar(_h(m * 0.052, 0.086, 0.106), _h(m * 0.088, 0.096, 0.030), 0.020, 0.014)),  # cheekbones
    *twins(lambda m: bar(_h(m * 0.014, 0.140, 0.122), _h(m * 0.076, 0.156, 0.092), 0.016, 0.014)),  # a brow that frowns
)
skull = cut(
    0.007, whole,
    *twins(lambda m: ball(_h(m * SOCKET[0], SOCKET[1], SOCKET[2]), (0.0295, 0.0280, 0.052))),
    *twins(lambda m: ball(_h(m * 0.108, 0.120, 0.045), (0.022, 0.034, 0.036))),  # the temples
    ball(_h(0, 0.083, 0.142), (0.0125, 0.022, 0.034)),
)


def head(part):
    rows = np.concatenate([np.linspace(90, 40, 10)[:-1], np.linspace(40, -45, 46), np.linspace(-45, -88, 8)[1:]]) * D
    s = np.linspace(-1, 1, 81)
    a = np.sign(s) * (np.abs(s) * 72 + 108 * np.abs(s) ** 4) * D
    way = np.stack([np.cos(rows)[:, None] * np.sin(a), np.sin(rows)[:, None] * np.ones_like(a), np.cos(rows)[:, None] * np.cos(a)], -1)
    q = cast(skull, _h(0, 0.105, 0.025), way, 0.4)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    p = part.atlas.patch(900, 700).fill(BONE)
    hollows(p, q, skull, SHADE, reach=0.020, at=0.56)
    at = over(q, p.w, p.h) - HEAD
    x, y, z = np.moveaxis(at, -1, 0)
    ax = np.abs(x)
    edge = lambda d, w=0.0012: np.clip(d / w + 0.5, 0, 1)
    front = z > 0.02
    # The holes, darker than any shadow; their rims catch the light.
    eye = np.hypot((ax - SOCKET[0]) / 0.0295, (y - SOCKET[1] + 0.10 * (ax - SOCKET[0])) / 0.0275)
    nose = np.maximum(np.abs(x) - 0.0125 * np.clip((0.106 - y) / 0.030, 0, 1), np.abs(y - 0.083) - 0.021)
    wash(p, edge((1.22 - eye) * 0.028) * edge((eye - 1.0) * 0.028) * edge(0.0035 + whole(at + HEAD)) * edge(y - SOCKET[1] - 0.004) * front, PALE)
    deep = -whole(at + HEAD)  # how far in under the brow it is
    wash(p, np.maximum(edge((1.0 - eye) * 0.028), edge(deep - 0.0035) * (eye < 1.7)) * front, VOID)
    wash(p, edge(-nose) * front, VOID)
    # Teeth: a dark line between each two, the gum's edge above; two are gone.
    row = edge(0.056 - y) * edge(y - 0.030) * edge(z - 0.045)
    u = np.arctan2(x, z - 0.045) * 0.062
    gap = np.abs((u / 0.0135 + 0.5) % 1 - 0.5) * 0.0135
    tooth = np.floor(u / 0.0135 + 0.5)
    wash(p, row * edge(0.0015 - gap), INK)
    wash(p, row * ((tooth == 2) | (tooth == -3)) * edge(0.053 - y), VOID)
    wash(p, edge(z - 0.045) * edge(0.0016 - np.abs(y - 0.057 - 0.0022 * np.cos(u * math.tau / 0.0135))), SHADE)
    wash(p, edge(0.030 - y), SHADE)
    part.grid(q, p, "head", away=_h(0, 0.105, 0.025))
    p_ = part.chunks[-1]
    p_[5] = smooth(0.35, 0.8, skull(p_[0] + p_[1] * 0.012) / 0.012)
    # The light falls on it as on a skull without holes.
    e = np.eye(3) * 1e-3
    n = unit(np.stack([whole(p_[0] + d) - whole(p_[0] - d) for d in e], -1))
    p_[1] = unit(p_[1] * 0.35 + n * 0.65)
    # A crack from the brow over the crown.
    pen(p, [[(0.565, 0.30), (0.585, 0.22), (0.572, 0.15), (0.60, 0.08)], [(0.583, 0.21), (0.612, 0.19), (0.625, 0.16)], [(0.36, 0.20), (0.33, 0.16), (0.335, 0.11)]], 9, INK)


def jaw(part, ink=OWN, drop=0.0):
    """The lower jaw, hanging a little open; `ink`: which dye is bone where it is worn."""
    turn = lambda q: _h(q[0], 0.066 + (q[1] - 0.066) - drop * smooth(-0.02, 0.10, q[2]), q[2] - drop * 0.25)
    half = [(0.071, 0.080, 0.004), (0.069, 0.034, 0.014), (0.055, 0.010, 0.052), (0.030, 0.001, 0.100), (0.0, -0.001, 0.114)]
    line = np.array(bent([turn(np.array(k)) for k in [*half, *[(-x, y, z) for x, y, z in half[-2::-1]]]], 47))
    t = np.abs(np.linspace(-1, 1, 47))
    tall = curve([0, 0.3, 0.62, 0.8, 1], [0.029, 0.023, 0.024, 0.027, 0.015])(t)
    a = np.linspace(0, math.tau, 13)
    along = unit(np.gradient(line, axis=0))
    out = unit(np.cross(along, [0, 1.0, 0]))
    out *= np.sign(np.sum(out * (line - _h(0, 0, 0.02)), 1, keepdims=True))
    up = np.array([0, 1.0, 0])
    q = line[:, None] + out[:, None] * (np.sin(a) * 0.0125)[None, :, None] + up * (np.cos(a)[None] * tall[:, None])[..., None]
    p = part.atlas.patch(200, 620).fill(ink)
    # u goes round it from its upper edge; the outside is one half of that.
    side = 0.25 if np.sum((q[23, 3] - line[23]) * out[23]) > 0 else 0.75
    mirror = (lambda u: u) if side < 0.5 else (lambda u: 1 - u)
    tone(p, [[(mirror(0.34), 0), (mirror(0.5), 0), (mirror(0.5), 1), (mirror(0.34), 1)], [(mirror(0.5), 0), (mirror(1), 0), (mirror(1), 1), (mirror(0.5), 1)]], SHADE)
    marks = np.linspace(0.27, 0.73, 13)
    pen(p, [[(mirror(0.0), v), (mirror(0.09), v), (mirror(0.17), v)] for v in marks], 7, INK)
    pen(p, [[(mirror(0.185), v0), (mirror(0.17), (v0 + v1) / 2), (mirror(0.185), v1)] for v0, v1 in zip(marks, marks[1:])], 5, SHADE)
    tone(p, [[(mirror(0), marks[4]), (mirror(0.17), marks[4]), (mirror(0.17), marks[5]), (mirror(0), marks[5])]], VOID)
    part.grid(q, p, "head", away=line)


def eyes(shut=False):
    """Two small cold lights, deep in: they go out with it."""
    part = Part(Atlas(256, 128))
    p = part.atlas.patch(100, 100).fill("#15151a" if shut else "#3fae9c")
    if not shut:
        p.dot(0.5, 0.5, 0.24, "#a8f7e4", 1)
    for m in (-1, 1):
        c = _h(m * (SOCKET[0] - 0.002), SOCKET[1] - 0.001, 0.086)
        part.blob(c, (0.0140, 0.0088, 0.008), p, "head", axes=np.array([[1, 0.30 * m, 0], [-0.30 * m, 1, 0], [0, 0, 1]]), n=8)
        part.chunks[-1][5] = 0.0
    return part


# --- the rest of it ------------------------------------------------------------------------------------


def shaded(p):
    """Flat shade along one side of a round bone: u runs round it."""
    return tone(p, [[(0.52, 0), (0.93, 0), (0.93, 1), (0.52, 1)]], SHADE)


def vertebrae(part):
    line = np.array(bent([(0, 0.98, -0.045), (0, 1.10, -0.050), (0, 1.25, -0.088), (0, 1.40, -0.080), (0, 1.50, -0.020), (0, 1.60, 0.030)], 200))
    body = part.atlas.patch(90, 70).fill(BONE)
    tone(body, [[(0, 0.62), (1, 0.62), (1, 1), (0, 1)]], SHADE)
    thorn = shaded(part.atlas.patch(40, 60).fill(BONE))
    at, k = 4, 0
    while at < 196:
        t = at / 199
        r = float(np.interp(t, [0, 0.3, 0.75, 1], [0.044, 0.038, 0.031, 0.027]))
        way = unit(line[min(at + 3, 199)] - line[max(at - 3, 0)])
        back = unit(np.cross([1.0, 0, 0], way))
        back *= -np.sign(back[2])
        c = line[at]
        hold = on_spine(c[None])
        near = {n: float(v[0]) for n, v in hold.items() if v[0] > 0.01}
        w = lambda p_, near=near: {n: np.full(len(p_), v) for n, v in near.items()}
        part.blob(c, (r, 0.0185, r * 0.92), body, w, square=(0.6, 1), axes=[[1, 0, 0], way, unit(np.cross([1, 0, 0], way))], n=6)
        # Spines down the back: they stand out of its outline when it stoops.
        long = float(np.interp(t, [0, 0.35, 0.7, 1], [0.022, 0.040, 0.060, 0.030]))
        part.tube([c + back * r * 0.6, c + back * (r + long * 0.6) - way * 0.012, c + back * (r + long) - way * 0.034], [0.016, 0.013, 0.005], thorn, w, sides=6, up=(1, 0, 0))
        at += int(round(0.0485 / np.linalg.norm(line[1] - line[0])))
        k += 1


RIBS = (  # where it leaves the back, half width, how far it drops, how far round it comes (180 the back, 0 the front)
    (1.450, 0.108, 0.030, 14), (1.392, 0.148, 0.055, 13), (1.326, 0.170, 0.080, 14), (1.256, 0.176, 0.100, 22), (1.186, 0.160, 0.095, 58),
)


def rib(y, wide, drop, end, n=30):
    a = np.linspace(172, end, n) * D
    s = np.linspace(0, 1, n)
    deep = np.where(np.cos(a) < 0, 0.092, 0.118)
    rise = 0.018 * smooth(0.75, 1.0, s) if end < 30 else 0
    return np.stack([wide * np.sin(a) ** 0.85, y - drop * smooth(0.0, 0.85, s) + rise, deep * np.cos(a) - 0.004], 1)


def cage(part):
    long = part.atlas.patch(70, 420).fill(BONE)
    shaded(long)
    tone(long, [[(0, 0.90), (1, 0.93), (1, 1), (0, 1)]], (0.80, 0.76, 0.72))
    pen(long, [[(0.2, 0.44), (0.5, 0.46), (0.8, 0.435)]], 6, INK)
    r = lambda n: 0.0205 * curve([0, 0.15, 0.5, 0.85, 1], [0.75, 0.95, 1.08, 1.0, 0.7])(np.linspace(0, 1, n))
    m = part.mark()
    for k, spec in enumerate(RIBS):
        if k == 3:
            continue  # broken on its right
        part.tube(rib(*spec), r(30), long, "chest", sides=8, up=(0, 1, 0), flat=0.8)
    part.mirror(m)
    part.tube(rib(*RIBS[3]), r(30), long, "chest", sides=8, up=(0, 1, 0), flat=0.8)
    stump = rib(*RIBS[3])[:17] * [-1, 1, 1]
    radii = r(30)[:17].copy()
    radii[-3:] *= [0.95, 0.75, 0.15]
    part.tube(stump, radii, long, "chest", sides=8, up=(0, 1, 0), flat=0.8)
    # The breastbone, the collarbones, the shoulder blades.
    plate = melt(0.02, bar((0, 1.425, 0.102), (0, 1.405, 0.108), 0.032, 0.030), bar((0, 1.40, 0.108), (0, 1.262, 0.124), 0.024, 0.021), bar((0, 1.26, 0.124), (0, 1.225, 0.122), 0.015, 0.009))
    line = np.array(bent([(0, 1.452, 0.098), (0, 1.36, 0.112), (0, 1.216, 0.121)], 18))
    q = skin(plate, line, around(17), up=(0, 0, 1), far=0.1)
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    q[..., 2] = line[:, None, 2] + (q[..., 2] - line[:, None, 2]) * 0.62
    p = part.atlas.patch(140, 260).fill(BONE)
    tone(p, [[(0, 0), (0.22, 0), (0.24, 1), (0, 1)], [(0.66, 0), (1, 0), (1, 1), (0.68, 1)]], SHADE)
    pen(p, [[(0.36, v), (0.5, v + 0.012), (0.64, v)] for v in (0.27, 0.46, 0.64)], 6, INK)
    part.grid(q, p, "chest", away=line)
    m = part.mark()
    near = lambda p_: {"chest": 1 - 0.5 * smooth(0.12, 0.2, p_[:, 0]), "leftUpperArm": 0.5 * smooth(0.12, 0.2, p_[:, 0])}
    c = shaded(part.atlas.patch(70, 220).fill(BONE))
    part.tube(bent([(0.022, 1.440, 0.106), (0.085, 1.466, 0.092), (0.150, 1.472, 0.045), (0.200, 1.468, 0.004)], 14), 0.0165 * curve([0, 0.2, 0.6, 1], [1.35, 0.95, 0.9, 1.35])(np.linspace(0, 1, 14)), c, near, sides=9)
    blade = part.atlas.patch(130, 160).fill(BONE)
    tone(blade, [[(0.1, 0.45), (0.45, 0.35), (0.9, 0.55), (0.9, 1), (0.1, 1)]], SHADE)
    pen(blade, [[(0.1, 0.33), (0.5, 0.26), (0.9, 0.30)]], 7, INK)
    lean = np.array([unit([0.92, 0.05, 0.38]), unit([-0.12, 1, 0.16]), unit([-0.38, -0.12, 0.92])])
    part.blob((0.118, 1.362, -0.112), (0.062, 0.088, 0.015), blade, near, axes=lean, square=(0.9, 1.1), n=8)
    part.mirror(m)


def pelvis(part):
    solid = melt(
        0.022,
        *twins(lambda m: ball((m * 0.082, 0.968, -0.018), (0.062, 0.060, 0.050))),
        *twins(lambda m: bar((m * 0.105, 0.905, 0.0), (m * 0.030, 0.872, 0.040), 0.038, 0.021)),
        bar((-0.03, 0.872, 0.040), (0.03, 0.872, 0.040), 0.021),
        bar((0, 0.985, -0.050), (0, 0.880, -0.050), 0.034, 0.018),
    )
    y = np.linspace(1.035, 0.842, 24)
    line = np.stack([y * 0, y, y * 0 - 0.012], 1)
    q = skin(solid, line, around(49), up=(0, 0, 1), far=0.25)
    q[0], q[-1] = q[0] * 0.3 + q[0].mean(0) * 0.7, q[-1].mean(0)
    p = part.atlas.patch(420, 240).fill(BONE)
    hollows(p, q, solid, SHADE, reach=0.04, at=0.66)
    wash(p, np.clip((0.030 - np.hypot((np.abs(over(q, p.w, p.h)[..., 0]) - 0.056) * 0.9, over(q, p.w, p.h)[..., 1] - 0.905)) / 0.001, 0, 1), VOID)
    part.grid(q, p, "hips", away=line)


limb_arm = melt(
    0.022,
    ball(SHOULDER + [0.004, 0, 0], (0.046, 0.045, 0.045)),
    bar(SHOULDER, ELBOW, 0.0255, 0.0235),
    ball(ELBOW - [0.012, 0, 0], (0.030, 0.030, 0.042)),
)


def arms(part):
    x = np.concatenate([np.linspace(0.150, 0.262, 10), np.linspace(0.285, 0.44, 7), np.linspace(0.455, 0.527, 8)])
    line = np.stack([x, x * 0 + SHOULDER[1], x * 0 + SHOULDER[2]], 1)
    q = skin(limb_arm, line, around(17))
    q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
    p = part.atlas.patch(150, 380).fill(BONE)
    tone(p, [[(0.0, 0), (0.24, 0), (0.24, 1), (0.0, 1)], [(0.90, 0), (1, 0), (1, 1), (0.90, 1)]], SHADE)
    hollows(p, q, limb_arm, SHADE, reach=0.03, at=0.72)
    pen(p, [[(0.45, 0.42), (0.52, 0.47), (0.49, 0.55), (0.56, 0.60)], [(0.3, 0.86), (0.5, 0.88), (0.7, 0.86)]], 6, INK)
    part.grid(q, p, lambda p_: {"chest": 0 * p_[:, 0], "leftUpperArm": 0 * p_[:, 0] + 1}, away=line)
    # Two bones side by side below the elbow, and light between them.
    c = shaded(part.atlas.patch(80, 320).fill(BONE))
    pen(c, [[(0.3, 0.3), (0.45, 0.36), (0.35, 0.42)]], 6, INK)
    t = np.linspace(0, 1, 18)
    for z0, bow, r0, r1 in ((0.020, 0.014, 0.019, 0.022), (-0.024, -0.010, 0.026, 0.015)):
        path = ELBOW + (WRIST - ELBOW) * (0.02 + 0.97 * t[:, None])
        path[:, 2] += z0 * (1 - 0.15 * t) + bow * np.sin(t * math.pi)
        rr = curve([0, 0.12, 0.5, 0.88, 1], [r0 * 1.15, r0 * 0.88, 0.0150, r1 * 0.86, r1 * 1.12])(t)
        if z0 < 0:
            path[0, 0] -= 0.026  # the point of the elbow
        part.tube(path, rr, c, "leftLowerArm", sides=9, up=(0, 1, 0))
    hand(part)


def hand(part, ink=BONE):
    b = shaded(part.atlas.patch(60, 200).fill(ink))
    knob = part.atlas.patch(60, 60).fill(ink)
    tone(knob, [under(0.0), [(0, 0.6), (1, 0.6), (1, 1), (0, 1)]], SHADE)
    part.blob(WRIST + [0.016, 0, 0.002], (0.027, 0.020, 0.040), knob, "leftHand", n=7)
    c = part.atlas.patch(24, 60).fill("#4a4034")
    for finger in FINGERS:
        a, m1, m2, e = finger_line(finger)
        # In the palm, then three joints: thick at the ends, thin between.
        t = np.linspace(0, 1, 9)
        path = WRIST + [0.020, 0, FINGERS[finger][0] * 0.72] + (a - WRIST - [0.020, 0, FINGERS[finger][0] * 0.72]) * t[:, None]
        path[:, 1] += 0.008 * np.sin(t * math.pi)
        part.tube(path, 0.0128 * np.array([1.0, 0.9, 0.75, 0.68, 0.68, 0.75, 1.0, 1.28, 1.2]), b, "leftHand", sides=8, up=(0, 1, 0))
        for (p0, p1), j, r in (((a, m1), "Proximal", 0.0148), ((m1, m2), "Intermediate", 0.0136), ((m2, e), "Distal", 0.0122)):
            path = p0 + (p1 - p0) * np.linspace(0, 1, 8)[:, None]
            part.tube(path, r * np.array([1.05, 1.0, 0.74, 0.62, 0.62, 0.74, 0.98, 1.0]), b, f"left{finger}{j}", sides=8, up=(0, 1, 0))
        claw(part, c, e - (e - m2) * 0.25, e - m2, (0, 1, 0), 0.036, 0.0092, f"left{finger}Distal")
    path = WRIST + np.array(bent([(0.022, -0.006, 0.040), (0.062, -0.016, 0.070), (0.098, -0.032, 0.082), (0.126, -0.052, 0.078)], 13))
    part.tube(path, 0.0142 * np.array([1, 0.85, 0.7, 0.75, 1.1, 1.05, 0.75, 0.66, 0.75, 1.0, 0.95, 0.7, 0.4]), b, "leftHand", sides=8, up=(0, 1, 0))


thigh = melt(
    0.026,
    bar(HIP + [0.020, -0.01, 0], KNEE + [0, 0.02, 0], 0.030, 0.027),
    ball(HIP + [0.026, -0.018, 0], (0.044, 0.046, 0.042)),
    ball(KNEE + [0, 0.030, 0.0], (0.048, 0.034, 0.042)),
)
shin = melt(
    0.024,
    bar(KNEE + [-0.006, -0.02, 0.006], ANKLE + [-0.004, 0.02, 0.004], 0.027, 0.0205),
    ball(KNEE + [0, -0.034, 0.0], (0.047, 0.030, 0.040)),
    ball(ANKLE + [0, 0.016, 0], (0.032, 0.026, 0.030)),
)


def legs(part):
    for solid, ys, bone in ((thigh, (0.935, 0.480), "leftUpperLeg"), (shin, (0.488, 0.062), "leftLowerLeg")):
        k = np.concatenate([np.linspace(0, 0.24, 9), np.linspace(0.32, 0.72, 7), np.linspace(0.80, 1, 7)])
        y = ys[0] + (ys[1] - ys[0]) * k
        line = np.stack([y * 0 + HIP[0], y, y * 0], 1)
        q = skin(solid, line, around(19), up=(0, 0, 1), far=0.2)
        q[0], q[-1] = q[0].mean(0), q[-1].mean(0)
        p = part.atlas.patch(170, 420).fill(BONE)
        tone(p, [[(0.0, 0), (0.22, 0), (0.25, 1), (0.0, 1)], [(0.86, 0), (1, 0), (1, 1), (0.86, 1)]], SHADE)
        hollows(p, q, solid, SHADE, reach=0.03, at=0.70)
        pen(p, [[(0.46, 0.36), (0.55, 0.42), (0.50, 0.50), (0.57, 0.56)], [(0.40, 0.68), (0.44, 0.74), (0.42, 0.79)]], 6, INK)
        part.grid(q, p, bone, away=line)
    c = shaded(part.atlas.patch(60, 300).fill(BONE))
    t = np.linspace(0, 1, 14)
    path = np.stack([HIP[0] + 0.036 - 0.004 * t, 0.448 - 0.368 * t, -0.022 - 0.004 * t], 1)
    part.tube(path, 0.0105 * curve([0, 0.12, 0.5, 0.88, 1], [1.7, 1.1, 0.9, 1.1, 1.9])(t), c, "leftLowerLeg", sides=8)
    cap = part.atlas.patch(80, 80).fill(BONE)
    tone(cap, [[(0, 0.62), (0.5, 0.70), (1, 0.62), (1, 1), (0, 1)]], SHADE)
    half = lambda p_: {"leftUpperLeg": 0 * p_[:, 0] + 0.5, "leftLowerLeg": 0 * p_[:, 0] + 0.5}
    part.blob(KNEE + [0, 0.004, 0.042], (0.029, 0.034, 0.019), cap, half, n=8)
    foot(part)


def foot(part):
    b = shaded(part.atlas.patch(60, 200).fill(BONE))
    heel = part.atlas.patch(80, 80).fill(BONE)
    tone(heel, [[(0, 0.6), (1, 0.6), (1, 1), (0, 1)]], SHADE)
    x = ANKLE[0]
    part.blob((x, 0.036, -0.042), (0.029, 0.034, 0.040), heel, "leftFoot", n=8)
    part.blob((x, 0.066, 0.016), (0.034, 0.027, 0.042), heel, "leftFoot", n=8)
    c = part.atlas.patch(24, 60).fill("#4a4034")
    for m, long in ((-1, 0.088), (0, 0.100), (1, 0.084)):
        fan = m * 0.24 + 0.05
        way = np.array([math.sin(fan), 0, math.cos(fan)])
        root = np.array([x + m * 0.022, 0.058, 0.030])
        mid = np.array([x + m * 0.034, 0.026, 0.118])
        t = np.linspace(0, 1, 9)[:, None]
        part.tube(root + (mid - root) * t, 0.0150 * np.array([1.15, 1.0, 0.85, 0.74, 0.70, 0.78, 1.0, 1.25, 1.1]), b, "leftFoot", sides=8, up=(0, 1, 0))
        path = np.stack([mid + way * long * k * 0.75 + [0, 0.014 * math.sin(k * math.pi) - 0.010 * k, 0] for k in np.linspace(0, 1, 10)])
        part.tube(path, 0.0148 * np.array([1.1, 0.9, 0.7, 0.75, 1.08, 1.05, 0.72, 0.7, 0.9, 0.6]), b, "leftFoot", sides=8, up=(0, 1, 0))
        claw(part, c, path[-2], way, (0, 1, 0), 0.034, 0.0095, "leftFoot")


def body():
    from pack import Entry

    part = Part(Atlas(1536, 1024, 24))
    head(part)
    vertebrae(part)
    cage(part)
    pelvis(part)
    m = part.mark()
    arms(part)
    legs(part)
    part.mirror(m)
    return Entry("body", part, ["skin"], kind="monster")


# --- what clothes hang on -----------------------------------------------------------------------------

_trunk = curve([0.80, 0.90, 0.98, 1.06, 1.16, 1.28, 1.38, 1.46, 1.52], [[0.150, 0.095, 0.100], [0.150, 0.095, 0.100], [0.146, 0.078, 0.092], [0.140, 0.095, 0.100], [0.176, 0.124, 0.118], [0.196, 0.142, 0.134], [0.190, 0.136, 0.136], [0.150, 0.110, 0.110], [0.080, 0.080, 0.070]])


def trunk(a, y, off=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    half, front, back = np.moveaxis(_trunk(y), -1, 0)
    s, c = np.sin(a), np.cos(a)
    return np.stack([(half + off) * s, y, (np.where(c > 0, front, back) + off) * c], -1)


def on_hem(p):
    """Cloth from the belt down: its front goes with the thighs, or a step would push through."""
    k = smooth(0.90, 0.62, p[:, 1]) * (0.28 + 0.50 * smooth(-0.06, 0.09, p[:, 2]))
    s = smooth(-0.09, 0.09, p[:, 0])
    return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}


THREAD = "#9a8a68"


def rags(w, ink, strips, y=0.985, seed=1, flare=0.075):
    """Strips of what was a tunic: `(angle, width in degrees, length)` each; the legs show between them."""
    rng = np.random.default_rng(seed)
    dark = w.patch(40, 40, (ink[0], 90))
    for k, (at, wide, long) in enumerate(strips):
        n, m = 15, 13
        t, u = np.linspace(0, 1, n)[:, None], np.linspace(-1, 1, m)[None]
        lean = rng.uniform(-9, 9)
        narrow = 1 - 0.30 * t**1.5
        a = (at + u * wide / 2 * narrow + lean * t) * D
        off = 0.014 + flare * t**0.8 + 0.012 * np.sin(u * 4.2 + k * 1.7 + t * 1.5) * t + 0.004 * (k % 3)
        q = trunk(a, y - 0 * t, off)
        q[..., 1] = y - long * t - (t**3) * (ragged(m, seed + k, 0.10, 3)[None] + 0.02 * np.sin(u * 5))
        p = w.patch(200, 340, ink)
        weave(p, seed + k, 0.010)
        tone(p, [wedge(0.28, 0.05, 0.22, 1, 0.16), wedge(0.74, 0.25, 0.80, 1, 0.13), under(0.10, 0.02, 1)], CLOTH)
        pen(p, [[(0.27, 0.08), (0.24, 0.5), (0.20, 0.92)], [(0.74, 0.28), (0.79, 0.6), (0.80, 0.95)]], 6, SEAM)
        # It was woven with a stripe, hemmed once, and has rotted from below since.
        for v in (0.30, 0.345):
            tone(p, [[(0, v), (0.5, v + 0.012), (1, v), (1, v + 0.020), (0.5, v + 0.032), (0, v + 0.020)]], (0.78, 0.74, 0.76))
        seam(p, [(0.07, 0.06), (0.075, 0.5), (0.07, 0.97)], THREAD, 9, 26, 5)
        if k % 3 == 0:
            sewn(p, quad(0.56, 0.62, 0.34, 0.17, 0.12), "#54483a", THREAD, 13)
        if k % 3 == 2:
            stitches(p, [(0.50, 0.42), (0.55, 0.52), (0.50, 0.63)], 5, 26, THREAD, 5)
        muddy(p, 0.80, seed + k, (0.70, 0.70, 0.74))
        rows_ = [(0.86 + 0.012 * j, u0) for j, u0 in enumerate((0.16, 0.34, 0.47, 0.63, 0.81))]
        pen(p, [[(u0, v), (u0 + 0.015, v + 0.06), (u0 + 0.005, 1)] for v, u0 in rows_], 5, (0.45, 0.42, 0.44))
        if k % 3 == 1:  # a hole
            p.poly([(0.46, 0.60), (0.56, 0.57), (0.60, 0.70), (0.50, 0.74)], (ink[0], 60))
        w.part.sheet(q, 0.008, p, on_hem, away=np.stack([t[:, 0] * 0, q[:, 0, 1], t[:, 0] * 0], 1), lining_patch=dark)


def belt(w, y=0.985, tall=0.046, off=0.022, buckle=True):
    a = around(57)
    ys = y + tall * np.array([0.5, 0.42, -0.42, -0.5])
    q = np.stack([trunk(a, v, off + e) + np.stack([0 * a, 0.012 * np.sin(a + 0.6), 0 * a], -1) for v, e in zip(ys, (0, 0.006, 0.006, 0))])
    p = w.patch(700, 60, LEATHER)
    p.line([(0, 0.14), (1, 0.14)], 0.004, "#7d6a4c").line([(0, 0.86), (1, 0.86)], 0.004, "#7d6a4c")
    w.part.sheet(q, 0.008, p, "hips", away=np.stack([ys * 0, ys, ys * 0], 1), closed=True)
    if buckle:
        c = trunk(np.array(0.12), np.array(y), off + 0.012)
        ring = np.vstack([np.linspace(c + p0, c + p1, 6)[:-1] for p0, p1 in zip(*(np.array([(-0.036, -0.032, 0), (0.036, -0.032, 0), (0.036, 0.032, 0), (-0.036, 0.032, 0)]), np.array([(0.036, -0.032, 0), (0.036, 0.032, 0), (-0.036, 0.032, 0), (-0.036, -0.032, 0)])))])
        w.part.tube(ring, 0.0085, w.patch(30, 30, RUST), "hips", sides=6, loop=True)


def rusty(p, seed, starts, long=0.3, wide=0.02, down=1, edge=0.06):
    """Rust runs down from rivets and edges in uneven streaks, never in round spots.

    `starts`: the (u, v) it runs from; `down`: which way v goes there; `edge`: how far it has eaten in from the lower rim.
    """
    rng = np.random.default_rng(seed)
    if edge:
        u = np.linspace(0, 1, 60)
        deep = edge * (0.35 + 0.65 * np.abs(np.sin(u * 17 + seed) * np.sin(u * 7.3 + seed * 2))) + rng.uniform(0, edge * 0.35, 60)
        rim = 1.0 if down > 0 else 0.0
        p.poly([(0, rim), *zip(u, rim - down * deep), (1, rim)], RUST)
    for u0, v0 in starts:
        n = 9
        t = np.linspace(0, 1, n)
        reach, half = long * rng.uniform(0.45, 1.0), wide * rng.uniform(0.6, 1.1)
        lean = np.cumsum(rng.uniform(-0.12, 0.12, n)) * wide
        body = np.interp(t, [0, 0.12, 0.45, 0.8, 1], [0.7, 1.0, 0.55, 0.30, 0.02])
        left, right = half * body * rng.uniform(0.6, 1.15, n), half * body * rng.uniform(0.6, 1.15, n)
        v = v0 + down * reach * t
        p.poly([*zip(u0 + lean - left, v), *zip((u0 + lean + right)[::-1], v[::-1])], RUST)
        m = 6  # the darker run in it, to one side
        p.poly([*zip((u0 + lean - left * 0.35)[:m], v[:m]), *zip((u0 + lean + right * np.linspace(0.3, 0, n))[:m][::-1], v[:m][::-1])], "#432a20")
    return p


# --- the warrior ---------------------------------------------------------------------------------------


def helmet(w):
    """An old tall helmet: a point, four ribs, a bar before the nose. A blow has split it, and one cheek plate is left."""
    base = _h(0, 0.134, -0.016)
    a = around(65)
    # A share of its width, and the height.
    f = curve([0, 0.05, 0.10, 0.16, 0.5, 0.8, 0.94, 1], [[1.09, 0.000], [1.12, 0.006], [1.12, 0.032], [1.05, 0.038], [0.94, 0.110], [0.56, 0.180], [0.17, 0.224], [0.002, 0.250]])(np.linspace(0, 1, 26))
    r, y = f[:, :1], f[:, 1:]
    low = np.clip(1 - y / 0.10, 0, 1)
    hit = np.exp(-(((a - 0.62) / 0.13) ** 2))
    rib = np.maximum(np.exp(-((np.sin(a) / 0.09) ** 2)), np.exp(-((np.cos(a) / 0.09) ** 2))) * smooth(0.035, 0.05, y) * smooth(0.235, 0.20, y)
    q = np.stack([(0.114 * r + 0.007 * rib) * np.sin(a), y + 0.034 * hit * low**2 + 0 * a, (0.147 * r + 0.007 * rib) * np.cos(a)], -1) + base
    q[..., 2] -= 0.10 * np.clip(y, 0, 1) ** 1.5 * 2.2  # its point leans back
    q[:, -1] = q[:, 0]
    p = w.patch(1000, 460, IRON)
    ribs = [(u + d, v) for u, v in ((0.0, 0.62), (0.25, 0.70), (0.5, 0.58), (0.75, 0.74), (1.0, 0.62)) for d in (-0.022, 0.020)]
    rusty(p, 5, [*ribs, (0.14, 0.45), (0.34, 0.52), (0.41, 0.40), (0.64, 0.50), (0.69, 0.42), (0.86, 0.48), (0.93, 0.38), (0.60, 0.72)], 0.40, 0.017, -1, 0)
    tone(p, [[(0, 0.20), *((u, 0.265 + 0.012 * math.sin(u * 40)) for u in np.linspace(0, 1, 40)), (1, 0.20)]], (0.60, 0.58, 0.62))
    tone(p, [[(0.02, 0.2), (0.24, 0.2), (0.24, 1), (0.02, 1)], [(0.77, 0.2), (0.86, 0.2), (0.80, 0.9), (0.77, 0.9)]], (0.72, 0.70, 0.74))
    p.rect(0, 0, 1, 0.185, "#41454a")
    rusty(p, 6, [(u, 0.125) for u in np.arange(0.03, 1, 0.085)], 0.13, 0.012, -1, 0.05)
    p.line([(0, 0.03), (1, 0.03)], 0.006, BRIGHT)
    for u in (0, 0.25, 0.5, 0.75, 1):
        pen(p, [[(u - 0.016, 0.2), (u - 0.014, 0.5), (u - 0.010, 0.85)], [(u + 0.016, 0.2), (u + 0.014, 0.5), (u + 0.010, 0.85)]], 6, (0.5, 0.48, 0.52))
    for u in np.arange(0.03, 1, 0.085):
        p.dot(u, 0.11, 0.0075, BRIGHT, squash=2.0)
    # The crack: black, with a bright lip.
    path = [(0.600, 0.0), (0.586, 0.20), (0.616, 0.34), (0.592, 0.47), (0.626, 0.60), (0.606, 0.74)]
    p.poly([*path, *[(u + d, v) for (u, v), d in zip(path[::-1], (0.001, 0.012, 0.012, 0.020, 0.022, 0.034))]], "#17151a")
    p.line([(u - 0.004, v) for u, v in path], 0.005, BRIGHT)
    pen(p, [[(0.616, 0.34), (0.648, 0.38), (0.664, 0.45)], [(0.594, 0.47), (0.570, 0.52), (0.562, 0.60)]], 8, VOID)
    middle = base + np.stack([y[:, 0] * 0, y[:, 0] * 0.8, y[:, 0] * 0], 1)
    w.part.sheet(q, 0.008, p, "head", away=middle, lining_patch=w.patch(40, 40, SOOT), closed=True)
    # The bar before the nose.
    t, u = np.linspace(0, 1, 8)[:, None], np.linspace(-1, 1, 7)[None]
    wide = curve([0, 0.5, 0.9, 1], [0.020, 0.0125, 0.0155, 0.008])(t[:, 0])[:, None]
    q = _h(0, 0, 0) + np.stack([u * wide, 0.166 - 0.088 * t + 0 * u, 0.151 + 0.010 * t - 0.007 * u**2], -1)
    p = rusty(w.patch(80, 200, IRON), 11, [(0.25, 0.05), (0.8, 0.30)], 0.5, 0.16)
    p.line([(0.5, 0), (0.5, 1)], 0.10, BRIGHT)
    w.part.sheet(q, 0.009, p, "head", away=_h(0, 0.12, 0.02), lining_patch=w.patch(30, 30, SOOT))
    # The cheek plate on its left.
    t, u = np.linspace(0, 1, 9)[:, None], np.linspace(-1, 1, 9)[None]
    wide = curve([0, 0.5, 0.85, 1], [0.046, 0.046, 0.032, 0.012])(t[:, 0])[:, None]
    z = 0.004 + u * wide + 0.034 * t
    q = _h(0, 0, 0) + np.stack([0.124 - 0.014 * t - 4.5 * (z - 0.01) ** 2, 0.140 - 0.140 * t + 0 * u, z], -1)
    p = rusty(w.patch(160, 260, IRON), 9, [(0.25, 0.04), (0.50, 0.10), (0.78, 0.04), (0.60, 0.45)], 0.55, 0.09)
    p.line([(0.06, 0), (0.06, 0.95), (0.94, 0.95), (0.94, 0)], 0.05, BRIGHT)
    tone(p, [[(0, 0), (0.42, 0), (0.30, 1), (0, 1)]], (0.70, 0.68, 0.72))
    w.part.sheet(q, 0.008, p, "head", away=_h(0, 0.08, 0.02), lining_patch=w.patch(30, 30, SOOT))
    for m in (1, -1):
        w.part.blob(_h(m * 0.128, 0.140, 0.004), (0.010, 0.014, 0.014), w.patch(20, 20, BRIGHT), "head", n=6)


def shoulder_plate(w):
    """On its sword arm: three plates over each other, the lowest torn."""
    strap = w.patch(60, 200, STRAP)
    hold = lambda p_: {"rightUpperArm": 0 * p_[:, 0] + 0.72, "chest": 0 * p_[:, 0] + 0.28}
    for k, (x0, x1, r) in enumerate(((0.265, 0.375, 0.074), (0.205, 0.310, 0.088), (0.105, 0.258, 0.100))):
        s = np.linspace(-1.75, 1.75, 25)[None]
        t = np.linspace(0, 1, 9)[:, None]
        dome_ = curve([0, 0.4, 0.8, 1], [0.70 if k == 2 else 0.94, 1.0, 1.04, 1.09])(t[:, 0])[:, None]
        x = x0 + (x1 - x0) * t - 0.030 * np.abs(s / 1.75) ** 2 * t
        if k == 0:
            x = x + t**2 * ragged(25, 3, 0.050, 5)[None]
        q = np.stack([-x, SHOULDER[1] + r * dome_ * np.cos(s) + 0 * t, SHOULDER[2] + 1.10 * r * dome_ * np.sin(s)], -1)
        p = rusty(w.patch(420, 170, IRON), 20 + k, [(0.12, 0.30), (0.25, 0.14), (0.37, 0.16), (0.50, 0.34), (0.66, 0.14), (0.78, 0.16), (0.88, 0.30)], 0.62, 0.022, 1, 0.16)
        p.line([(0, 0.93), (1, 0.93)], 0.016, BRIGHT)
        tone(p, [[(0, 0), (1, 0), (1, 0.16), (0, 0.16)], [(0, 0), (0.24, 0), (0.26, 1), (0, 1)]], (0.64, 0.62, 0.66))
        if k == 2:
            p.poly([(0.52, 0.30), (0.60, 0.26), (0.59, 0.62), (0.54, 0.66)], BRIGHT)
            pen(p, [[(0.40, 0.95), (0.43, 0.7), (0.39, 0.5), (0.42, 0.3)]], 8, VOID)
        for u in (0.12, 0.5, 0.88):
            p.dot(u, 0.78, 0.014, BRIGHT, squash=2.4)
        w.part.sheet(q, 0.008, p, hold, away=np.array([-0.2, SHOULDER[1] - 0.02, SHOULDER[2]]), lining_patch=w.patch(30, 30, SOOT))
    # The strap that holds it, under the other arm.
    t = np.linspace(0, 1, 36)
    for lo, hi, z in ((-0.95, 1.65, 1), (-2.2, -4.55, -1)):
        line = trunk(lo + (hi - lo) * t, 1.43 - 0.20 * t, 0.012 + 0.010 * np.sin(t * math.pi))
        along = unit(np.gradient(line, axis=0))
        out = unit(line * [1, 0, 1])
        side = unit(np.cross(along, out))
        w.part.sheet(np.stack([line - side * 0.017, line + side * 0.017]), 0.008, strap, "chest", away=np.array([0, 1.32, 0]))


def warrior():
    from pack import Entry

    w = Wear("outfit:warrior")
    jaw(w.part, OWN, 0.004)
    helmet(w)
    shoulder_plate(w)
    rags(w, MAIN, [(-8, 40, 0.40), (36, 46, 0.30), (78, 44, 0.36), (124, 46, 0.42), (168, 46, 0.47), (212, 46, 0.40), (254, 44, 0.33), (300, 48, 0.38), (336, 36, 0.27)], seed=3)
    belt(w)
    m = w.part.mark()
    wound(w, [(0.107, 0.235, 0.002), (0.107, 0.16, -0.002), (0.105, 0.105, -0.008)], [0.046, 0.041, 0.040], 4, on_leg, LINEN, 0.2)
    w.part.mirror(m)
    m = w.part.mark()
    wound(w, [ELBOW + [0.13, 0, 0], ELBOW + [0.20, 0, 0], WRIST - [0.012, 0, 0]], [0.044, 0.042, 0.040], 4, on_arm, LEATHER, 0.6)
    n = len(w.part.chunks) - m
    w.part.mirror(m)
    del w.part.chunks[m : m + n]
    return Entry(w.name, w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


PARTS = ["body", "face:lidless", "face:lidless:shut", "outfit:warrior", "outfit:archer", "outfit:priest", "outfit:footman", "outfit:straggler", "outfit:hunter", "outfit:pincushion", "outfit:rayed", "outfit:hatted"]


def make(name):
    from pack import Entry

    if name == "body":
        return body()
    if name.startswith("face"):
        return Entry(name, eyes(name.endswith(":shut")), ["skin"], kind="glow")
    import boneclothes
    import bonekin

    return {"warrior": warrior, "footman": bonekin.footman, "straggler": bonekin.straggler, "hunter": bonekin.hunter, "pincushion": bonekin.pincushion, "rayed": bonekin.rayed, "hatted": bonekin.hatted, "archer": boneclothes.archer, "priest": boneclothes.priest}[name.partition(":")[2]]()
