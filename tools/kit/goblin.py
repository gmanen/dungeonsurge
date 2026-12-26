"""Goblins: one body and face for all of them, and what the scout wears (the others: `shieldbearer.py`, `chief.py`).

Made in the game's own units (a person is 1.95 tall), arms out to the sides, back and legs straight:
the stoop comes from the pose (`poseStooped`). Long arms to the knees, big hands and feet with claws, a
long narrow head carried ahead of the shoulders. What they wear is stolen and does not fit.
"""

import math

import numpy as np

from drawn import blur, folds, muddy, pen, quad, seam, sewn, stitches, tone, under, wedge
from mesh import Atlas, Part, curve, smooth, spline, turn, unit
from outfits import LEATHERS, METALS, weave
from solid import around, ball, bar, bent, cast, cut, hollows, melt, over, ragged, skin, twins, wash

D = math.pi / 180
HIPS, CHEST = (0, 0.74, 0), (0, 0.87, 0)
HEAD = np.array([0, 1.27, 0.13])
SHOULDER, ELBOW, WRIST = np.array([0.19, 1.19, 0.03]), np.array([0.53, 1.19, 0.03]), np.array([0.86, 1.19, 0.03])
HIP, KNEE, ANKLE = np.array([0.10, 0.71, 0]), np.array([0.10, 0.36, 0]), np.array([0.10, 0.055, -0.01])
FINGERS = {"Index": (0.036, 0.125, -0.10), "Middle": (0.0, 0.140, 0.0), "Ring": (-0.036, 0.118, 0.12)}
PALM = 0.095
SKIN, MAIN, TRIM, HIDE = (0, 200), (0, 200), (1, 200), (2, 200)
CLAW, TOOTH, ROPE, LEATHER, STRAP, STEEL, BRASS, LINEN = "#3a2f28", "#cdbf92", "#a08c66", "#4d3a2c", "#3a2a22", "#8b8f94", "#a8853f", "#8f8468"
LEATHERS.update((LEATHER, STRAP))
METALS.update((STEEL, BRASS))
SHADE, INK = (0.60, 0.56, 0.54), (0.36, 0.32, 0.32)
CLOTH, SEAM = (0.70, 0.62, 0.62), (0.46, 0.38, 0.40)


def skeleton():
    b = {
        "hips": (None, HIPS), "spine": ("hips", (0, 0.80, 0)), "chest": ("spine", CHEST),
        "neck": ("chest", (0, 1.18, 0.07)), "head": ("neck", tuple(HEAD)),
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
        for k in range(3):
            root, low = EARS[side][0], EARS[side][k]
            b[f"{side}Ear{k}"] = ("head" if k == 0 else f"{side}Ear{k - 1}", tuple(HEAD + np.array(low)))
    return b


def grown(entries, bones, form):
    """The same goblin with other proportions. `form`: how much each bone's flesh is stretched along x, y and z, and
    what else moves its joint (`(sx, sy, sz)` or `((sx, sy, sz), (dx, dy, dz))`); what is not named grows as its parent
    does. Everything on the bones follows, clothes too, and the feet stay on the ground."""
    every = dict(bones)
    for e in entries:
        every.update(e.bones)
    size, at = {}, {}
    for name, (up, joint) in every.items():
        how = form.get(name, form.get(name.replace("right", "left")))
        how, move = how if how and isinstance(how[0], tuple) else (how, (0, 0, 0))
        side = np.array([-1 if name.startswith("right") else 1, 1, 1])
        size[name] = np.array(how, float) if how else size[up] if up else np.ones(3)
        joint = np.array(joint, float)
        at[name] = (at[up] + size[up] * (joint - every[up][1]) if up else joint) + side * move
    ground = at["leftFoot"][1] - size["leftFoot"][1] * every["leftFoot"][1][1]
    at = {n: p - [0, ground, 0] for n, p in at.items()}
    for e in entries:
        p, n, hull, uv, joints, weights, faces, names = e.mesh
        old, new, much = (np.array(x) for x in ([every[b][1] for b in names], [at[b] for b in names], [size[b] for b in names]))
        q = np.einsum("ij,ijk->ik", weights, (p[:, None] - old[joints]) * much[joints] + new[joints])
        lean = 1 / np.einsum("ij,ijk->ik", weights, much[joints])
        line = np.linalg.norm(hull, axis=1, keepdims=True)
        e.mesh = (q, unit(n * lean), unit(hull * lean) * line, uv, joints, weights, faces, names)
        e.bones = {b: (up, tuple(at[b])) for b, (up, _) in e.bones.items()}
    return {b: (up, tuple(at[b])) for b, (up, _) in bones.items()}


def finger_line(finger):
    z, long, fan = FINGERS[finger]
    way = np.array([math.cos(fan), 0, -math.sin(fan)])
    return [WRIST + [PALM, 0.004, z] + way * long * t for t in (0, 0.42, 0.74, 1)]


# From the head: out through the hood, then drooping from the middle, the right one lower.
EARS = {
    "left": [(0.095, 0.165, -0.035), (0.235, 0.205, -0.055), (0.365, 0.110, -0.065), (0.415, -0.045, -0.055)],
    "right": [(-0.095, 0.160, -0.035), (-0.230, 0.175, -0.055), (-0.340, 0.045, -0.060), (-0.375, -0.125, -0.045)],
}
HUMAN = [n for n in ("hips", "spine", "chest", "neck", "head")] + [
    s + b for s in ("left", "right") for b in ("UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", *(f + j for f in FINGERS for j in ("Proximal", "Intermediate", "Distal")))
]
COLLIDERS = [
    ("head", (0, 0.13, 0.0), None, 0.15),
    ("chest", (0, 0.10, -0.02), (0, 0.24, -0.02), 0.17),
    ("hips", (0.05, 0, 0), (-0.05, 0, 0), 0.15),
    *((s + "UpperLeg", (0, -0.03, 0), (0, -0.33, 0), 0.075) for s in ("left", "right")),
]


# --- the living body -----------------------------------------------------------------------------

_h = lambda *p: HEAD + np.array(p)
skull = melt(
    0.03,
    ball(_h(0, 0.150, -0.015), (0.108, 0.112, 0.135)),  # the brainpan, low and long
    ball(_h(0, 0.078, 0.075), (0.088, 0.066, 0.088)),  # the muzzle, wide and short
    ball(_h(0, 0.034, 0.085), (0.080, 0.036, 0.080)),  # the jaw
    ball(_h(0, 0.010, 0.128), (0.034, 0.026, 0.030)),  # a chin that juts
    *twins(lambda m: ball(_h(m * 0.076, 0.094, 0.082), (0.036, 0.030, 0.036))),  # cheekbones
)
face = melt(
    0.014,
    cut(0.016, skull, *twins(lambda m: ball(_h(m * 0.053, 0.128, 0.142), (0.040, 0.021, 0.036)))),
    *twins(lambda m: bar(_h(m * 0.014, 0.142, 0.138), _h(m * 0.098, 0.182, 0.078), 0.021, 0.015)),  # the brow
    bar(_h(0, 0.142, 0.130), _h(0, 0.094, 0.186), 0.019, 0.022),  # the nose, broken flat
    bar(_h(0, 0.094, 0.186), _h(0.002, 0.074, 0.192), 0.022, 0.017),
    *twins(lambda m: ball(_h(m * 0.025, 0.084, 0.168), (0.018, 0.015, 0.022))),
    ball(_h(0, 0.036, 0.150), (0.052, 0.012, 0.024)),  # the lower lip
)


def head(part):
    rows = np.concatenate([np.linspace(90, 45, 9)[:-1], np.linspace(45, -50, 48), np.linspace(-50, -88, 8)[1:]]) * D
    s = np.linspace(-1, 1, 89)
    a = np.sign(s) * (np.abs(s) * 75 + 105 * np.abs(s) ** 4) * D  # closer together in front
    way = np.stack([np.cos(rows)[:, None] * np.sin(a), np.sin(rows)[:, None] * np.ones_like(a), np.cos(rows)[:, None] * np.cos(a)], -1)
    q = cast(face, _h(0, 0.088, 0.045), way, 0.4)
    p = part.atlas.patch(900, 700).fill(SKIN)
    hollows(p, q, face, SHADE, reach=0.022, at=0.58)
    at = over(q, p.w, p.h) - HEAD
    nose = smooth(0.160, 0.166, at[..., 2] - 0.25 * np.abs(at[..., 0])) * smooth(0.066, 0.070, at[..., 1])
    wash(p, nose, (1.05, 1.05, 1.05))
    wash(p, smooth(0.186, 0.190, at[..., 1] + 0.05 * np.abs(at[..., 0]) / 0.1 - 0.012 * np.cos(at[..., 0] * 70)), SHADE)  # the hood's shadow
    part.grid(q, p, "head", away=_h(0, 0.088, 0.045))
    thin(part, face)
    calm(part, 0.5)
    return q


def calm(part, much):
    """The light falls on the last net as on a simpler head: brow and sockets would break it into splinters."""
    c = part.chunks[-1]
    e = 1e-3
    n = unit(np.stack([skull(c[0] + d) - skull(c[0] - d) for d in np.eye(3) * e], -1))
    c[1] = unit(c[1] * (1 - much) + n * much)


def thin(part, solid, reach=0.012):
    """No outline in the last net's hollows: there it would come out through the other side."""
    c = part.chunks[-1]
    c[5] = smooth(0.55, 0.9, solid(c[0] + c[1] * reach) / reach)


def neck(part, p, low=0.085, high=0.060):
    line = bent([(0, 1.05, -0.02), (0, 1.17, 0.045), (0, 1.27, 0.10), (0, 1.33, 0.13)], 9)
    near = lambda q: {"chest": 1 - smooth(1.14, 1.24, q[:, 1]), "head": smooth(1.14, 1.24, q[:, 1])}
    part.tube(line, np.linspace(low, high, 9), p, near, sides=16)


limb_arm = melt(
    0.03,
    ball(SHOULDER + [0.005, 0, 0], (0.062, 0.058, 0.060)),
    bar(SHOULDER, ELBOW, 0.044, 0.032),
    ball(SHOULDER + [0.13, -0.004, 0.012], (0.085, 0.041, 0.046)),
    ball(ELBOW + [0.0, 0.002, -0.022], (0.030, 0.028, 0.026)),  # the point of the elbow
    ball(ELBOW + [0.10, 0.004, 0.002], (0.105, 0.043, 0.047)),
    bar(ELBOW, WRIST, 0.031, 0.026),
    ball(WRIST + [-0.004, 0.012, -0.016], (0.018, 0.018, 0.016)),
)
paw = melt(
    0.018,
    bar(WRIST - [0.05, 0, 0], WRIST, 0.026, 0.028),
    ball(WRIST + [0.055, 0.002, 0.0], (0.062, 0.026, 0.052)),
    *(ball(WRIST + [PALM - 0.006, 0.008, z * 1.05], (0.021, 0.021, 0.019)) for z, *_ in FINGERS.values()),  # knuckles
    bar(WRIST + [0.012, -0.006, 0.026], WRIST + [0.058, -0.016, 0.056], 0.022, 0.019),  # the ball of the thumb
)


def on_arm(p):
    low = smooth(ELBOW[0] - 0.045, ELBOW[0] + 0.045, p[:, 0])
    end = smooth(WRIST[0] - 0.025, WRIST[0] + 0.02, p[:, 0])
    top = smooth(SHOULDER[0] - 0.07, SHOULDER[0] + 0.03, p[:, 0])
    return {"chest": 1 - top, "leftUpperArm": top * (1 - low), "leftLowerArm": low * (1 - end), "leftHand": end}


def claw(part, p, root, way, up, long, r, bone):
    way, up = unit(np.asarray(way, float)), np.asarray(up, float)
    t = np.linspace(0, 1, 6)[:, None]
    part.tube(np.asarray(root) + way * long * t - up * long * 0.42 * t**2, r * np.array([0.9, 1, 0.86, 0.62, 0.34, 0.03]), p, bone, sides=7)


def arms(part):
    p = part.atlas.patch(420, 560).fill(SKIN)
    x = np.concatenate([np.linspace(0.10, 0.45, 16), np.linspace(0.47, 0.88, 22)])
    line = np.stack([x, x * 0 + 1.19, x * 0 + 0.03], 1)
    q = skin(limb_arm, line, around(25))
    hollows(p, q, limb_arm, SHADE, reach=0.03, at=0.66)
    # Sinews along the forearm, creases at the elbow.
    pen(p, [[(0.30, 0.60), (0.34, 0.72), (0.40, 0.90)], [(0.66, 0.62), (0.63, 0.74), (0.60, 0.86)], [(0.12, 0.52), (0.18, 0.545), (0.25, 0.54)], [(0.10, 0.56), (0.17, 0.575), (0.22, 0.57)], [(0.52, 0.18), (0.55, 0.28), (0.53, 0.40)]], 5, INK)
    tone(p, [wedge(0.82, 0.10, 0.80, 0.42, 0.10), wedge(0.86, 0.60, 0.80, 0.86, 0.10)], SHADE)
    part.grid(q, p, on_arm, away=line)
    hand(part)


def hand(part):
    p = part.atlas.patch(300, 260).fill(SKIN)
    x = np.linspace(-0.03, 0.112, 14)
    line = WRIST + np.stack([x, x * 0, x * 0], 1)
    q = skin(paw, line, around(25), far=0.2)
    q[-1] = q[-1].mean(0)
    hollows(p, q, paw, SHADE, reach=0.016, at=0.6)
    pen(p, [[(0.5 + k * 0.10, 0.45), (0.5 + k * 0.12, 0.62), (0.5 + k * 0.14, 0.8)] for k in (-1, 0, 1)], 5, SHADE)
    part.grid(q, p, on_arm, away=line)
    thin(part, paw)
    f = part.atlas.patch(110, 260).fill(SKIN)
    tone(f, [[(0, v), (1, v), (1, v + 0.035), (0.5, v + 0.05), (0, v + 0.035)] for v in (0.36, 0.68)], SHADE)
    pen(f, [[(0.3, v), (0.5, v + 0.012), (0.7, v)] for v in (0.37, 0.40, 0.69, 0.72)], 5, INK)
    c = part.atlas.patch(24, 60).fill(CLAW)
    for finger, (_, long, _) in FINGERS.items():
        a, b, d, e = finger_line(finger)
        t = np.linspace(0, 1, 15)
        path = np.stack([np.interp(t, [0, 0.42, 0.74, 1], [w[k] for w in (a, b, d, e)]) for k in range(3)], 1)
        path[:, 1] += 0.004 * np.sin(t * math.pi)
        r = 0.0165 * curve([0, 0.2, 0.42, 0.58, 0.74, 0.88, 1], [1, 0.86, 1.06, 0.80, 0.94, 0.78, 0.62])(t)
        names = [f"left{finger}{j}" for j in ("Proximal", "Intermediate", "Distal")]
        x0, x1, x2 = a[0], b[0], d[0]

        def near(p_, names=names, x1=x1, x2=x2):
            k1, k2 = smooth(x1 - 0.012, x1 + 0.012, p_[:, 0]), smooth(x2 - 0.012, x2 + 0.012, p_[:, 0])
            return {names[0]: 1 - k1, names[1]: k1 * (1 - k2), names[2]: k2}

        part.tube(path, r, f, near, sides=10, up=(0, 1, 0))
        claw(part, c, e - (e - d) * 0.35 + [0, 0.004, 0], e - d, (0, 1, 0), 0.052, 0.0105, names[2])
    # The thumb, bent across what it holds.
    path = WRIST + np.array(bent([(0.045, -0.012, 0.05), (0.075, -0.020, 0.078), (0.105, -0.034, 0.088), (0.128, -0.050, 0.084)], 10))
    part.tube(path, 0.0175 * np.array([1, 0.95, 0.9, 1, 1.02, 0.9, 0.85, 0.85, 0.78, 0.6]), f, "leftHand", sides=10, up=(0, 1, 0))
    claw(part, c, path[-2], path[-1] - path[-3], (0, 1, 0), 0.042, 0.0105, "leftHand")


limb_leg = melt(
    0.03,
    bar(HIP + [0, 0.03, 0], KNEE, 0.074, 0.044),
    ball(HIP + [0.012, -0.10, 0.018], (0.066, 0.130, 0.066)),
    ball(KNEE + [0, 0.004, 0.026], (0.040, 0.044, 0.034)),
    bar(KNEE, ANKLE + [0, 0.02, 0], 0.040, 0.027),
    ball(KNEE + [0.004, -0.095, -0.026], (0.042, 0.092, 0.042)),
)
sole = melt(
    0.022,
    bar(ANKLE + [0, 0.05, 0], ANKLE + [0, -0.004, 0.0], 0.030, 0.034),
    ball((0.10, 0.030, -0.030), (0.034, 0.030, 0.036)),  # the heel
    bar((0.10, 0.050, 0.015), (0.105, 0.032, 0.095), 0.036, 0.034),
    *(ball((0.105 + m * 0.032, 0.030, 0.108), (0.024, 0.025, 0.026)) for m in (-1, 0, 1)),
)


def on_leg(p):
    low = smooth(KNEE[1] + 0.05, KNEE[1] - 0.05, p[:, 1])
    end = smooth(ANKLE[1] + 0.055, ANKLE[1] + 0.005, p[:, 1])
    return {"leftUpperLeg": 1 - low, "leftLowerLeg": low * (1 - end), "leftFoot": end}


def legs(part):
    p = part.atlas.patch(420, 460).fill(SKIN)
    y = np.linspace(0.76, 0.07, 34)
    line = np.stack([y * 0 + 0.10, y, y * 0], 1)
    q = skin(limb_leg, line, around(25), up=(0, 0, 1))
    hollows(p, q, limb_leg, SHADE, reach=0.035, at=0.68)
    pen(p, [[(0.42, 0.52), (0.5, 0.505), (0.58, 0.52)], [(0.43, 0.625), (0.5, 0.645), (0.57, 0.625)], [(0.5, 0.70), (0.51, 0.78), (0.50, 0.88)], [(0.84, 0.64), (0.80, 0.72), (0.76, 0.84)], [(0.36, 0.25), (0.38, 0.36), (0.42, 0.46)]], 5, INK)
    part.grid(q, p, on_leg, away=line)
    p = part.atlas.patch(360, 260).fill(SKIN)
    line = np.array(bent([(0.10, 0.12, -0.012), (0.10, 0.075, -0.008), (0.10, 0.045, 0.02), (0.103, 0.034, 0.07), (0.105, 0.028, 0.125), (0.105, 0.027, 0.140)], 20))
    q = skin(sole, line, around(25), up=(0, 0.3, 1), far=0.2)
    q[-1] = q[-1].mean(0)
    q[..., 1] = np.maximum(q[..., 1], 0.001)
    hollows(p, q, sole, SHADE, reach=0.02, at=0.6)
    part.grid(q, p, on_leg, away=line)
    thin(part, sole)
    f = part.atlas.patch(110, 200).fill(SKIN)
    tone(f, [[(0, 0.45), (1, 0.45), (1, 0.5), (0.5, 0.52), (0, 0.5)]], SHADE)
    pen(f, [[(0.3, 0.46), (0.5, 0.475), (0.7, 0.46)], [(0.3, 0.52), (0.5, 0.535), (0.7, 0.52)]], 5, INK)
    c = part.atlas.patch(24, 60).fill(CLAW)
    for m, long in ((-1, 0.078), (0, 0.095), (1, 0.082)):
        fan = m * 0.36 + 0.05
        way = np.array([math.sin(fan), 0, math.cos(fan)])
        root = np.array([0.105 + m * 0.030, 0.034, 0.100])
        path = np.stack([root + way * long * t + [0, 0.020 * math.sin(t * math.pi * 0.9) - 0.016 * t, 0] for t in np.linspace(0, 1, 9)])
        part.tube(path, 0.0205 * np.array([1, 0.95, 0.92, 1.0, 1.04, 0.95, 0.88, 0.80, 0.62]), f, "leftFoot", sides=10, up=(0, 1, 0))
        claw(part, c, path[-2] + [0, 0.004, 0], way, (0, 1, 0), 0.050, 0.0115, "leftFoot")


def ears(part):
    """Leaves of skin, as wide at the root as a palm, thick enough to have a front and a back."""
    for side, m in (("left", 1), ("right", -1)):
        path = HEAD + np.array(bent([np.array(EARS[side][0]) * [0.75, 1, 1], *EARS[side]], 26))
        t = np.linspace(0, 1, 26)
        wide = 0.066 * curve([0, 0.12, 0.35, 0.6, 0.82, 1], [0.72, 1.0, 1.02, 0.74, 0.40, 0.03])(t)
        along = unit(np.gradient(path, axis=0))
        # Its opening faces forward and down; across it the leaf stands up.
        across = unit(np.cross(along, np.broadcast_to([0, -0.35, 1.0], path.shape)))
        across *= np.sign(across[:, 1:2] + 1e-9)
        out = unit(np.cross(across, along)) * m
        s = np.linspace(-1, 1, 15)
        # Notches torn out of the edges.
        bite = np.ones((26, 15))
        for t0, w, deep, edge in ((0.40, 0.045, 0.55, 1), (0.66, 0.04, 0.42, -1)) if m > 0 else ((0.55, 0.035, 0.34, -1),):
            hit = np.clip(1 - np.abs(t - t0) / w, 0, 1)[:, None]
            bite -= hit * deep * np.clip(s * edge, 0, 1)
        lay = lambda bow, back: path[:, None] + across[:, None] * (s * wide[:, None] * bite)[..., None] + out[:, None] * ((bow * (1 - s**2) + back) * wide[:, None])[..., None]
        front, rear = lay(-0.30, 0.0), lay(-0.62, 0.0)
        near = lambda p_: ear_weights(p_, side)
        p = part.atlas.patch(170, 420).fill(SKIN)
        inner = [(0.5 + 0.30 * k * (1 - v) ** 0.6, v) for k, v in [(-1, x) for x in np.linspace(0.02, 0.86, 12)] + [(1, x) for x in np.linspace(0.86, 0.02, 12)]]
        tone(p, [inner], (0.92, 0.66, 0.62))
        tone(p, [[(0.5 + 0.5 * k * abs(k), 0) for k in (-0.4, 0.4)] + [(0.56, 0.4), (0.50, 0.72), (0.44, 0.4)]], (0.62, 0.56, 0.6))
        pen(p, [[(0.5, 0.25), (0.40, 0.42), (0.36, 0.55)], [(0.52, 0.35), (0.62, 0.5), (0.63, 0.62)], [(0.5, 0.05), (0.49, 0.45), (0.5, 0.85)]], 4, INK)
        part.grid(front, p, near, away=path + out * -0.2)
        b = part.atlas.patch(120, 300).fill(SKIN)
        pen(b, [[(0.5, 0.05), (0.52, 0.45), (0.5, 0.9)], [(0.5, 0.3), (0.35, 0.45), (0.3, 0.55)], [(0.5, 0.4), (0.68, 0.52), (0.7, 0.62)]], 4, SHADE)
        part.grid(rear, b, near, away=path + out * 0.2)


def ear_weights(p, side):
    x = np.abs(p[:, 0])
    at = [abs(HEAD[0] + e[0]) for e in EARS[side]]
    k1, k2 = smooth(at[1] - 0.05, at[1] + 0.05, x), smooth(at[2] - 0.05, at[2] + 0.04, x)
    return {"head": 1 - smooth(at[0], at[0] + 0.05, x), f"{side}Ear0": smooth(at[0], at[0] + 0.05, x) * (1 - k1), f"{side}Ear1": k1 * (1 - k2), f"{side}Ear2": k2}


def body():
    from pack import Entry

    part = Part(Atlas(2048, 1024, 24))
    head(part)
    plain = part.atlas.patch(80, 80).fill((0, 150))
    neck(part, plain)
    m = part.mark()
    arms(part)
    legs(part)
    part.mirror(m)
    ears(part)
    teeth(part)
    e = Entry("body", part, ["skin"], kind="monster")
    e.springs = [{"joints": [f"{s}Ear{k}" for k in range(3)], "stiff": 3.2, "gravity": 0.1, "drag": 0.45, "radius": 0.02} for s in ("left", "right")]
    return e


def teeth(part):
    """Three that stand out over the lip, none straight."""
    c = part.atlas.patch(24, 40).fill(TOOTH)
    c.shade(lambda u, v: 1.06 - 0.3 * (1 - v))
    for x, y, long, r, tilt in ((-0.044, 0.040, 0.027, 0.0065, 0.18), (0.050, 0.041, 0.032, 0.0075, -0.12), (0.028, 0.038, 0.017, 0.0055, 0.2)):
        root = cast(face, _h(x, y, 0.0), np.array([0, 0, 1.0]), 0.4)
        t = np.linspace(0, 1, 5)[:, None]
        part.tube(root + [0, 0, -0.004] + np.array([math.sin(tilt), 1, 0.10]) * long * t, r * np.array([1, 1.05, 0.85, 0.5, 0.04]), c, "head", sides=7)


# --- the face, painted from the front ---------------------------------------------------------------

FW, FH, FLOW, PX = 0.25, 0.23, -0.005, 4200
EYE = "#d9dc62"


def face_part(mood=None):
    """A skin over the front of the head. `mood`: None, "shut", or one of the game's moods."""
    from PIL import Image, ImageDraw

    size = (round(FW * PX), round(FH * PX))
    rgb, mask, alpha = Image.new("RGB", size, "#4a4a30"), Image.new("RGB", size), Image.new("L", size)
    px = lambda q: [((x + FW / 2) * PX, (FLOW + FH - y) * PX) for x, y in q]

    def lay(q, colour, dye=(0, 0, 0), strength=1.0):
        s = Image.new("L", size)
        ImageDraw.Draw(s).polygon(px(q), fill=round(255 * strength))
        rgb.paste(colour if isinstance(colour, tuple) else tuple(int(colour[i : i + 2], 16) for i in (1, 3, 5)), (0, 0, *size), s)
        mask.paste(dye, (0, 0, *size), s)
        alpha.paste(Image.fromarray(np.maximum(np.asarray(alpha), np.asarray(s))))

    def line(q, widths, shade=70, strength=1.0):
        c = spline(np.array(q, float), 40)
        w = np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, len(widths)), widths)[:, None] / 2
        d = unit(np.gradient(c, axis=0))
        n = np.stack([-d[:, 1], d[:, 0]], 1)
        lay(np.vstack([c + n * w, (c - n * w)[::-1]]), (shade,) * 3, (255, 0, 0), strength)

    dark = 34
    for m in (-1, 1):
        at = lambda q: [(m * x, y) for x, y in q]
        # The hollow round the eye.
        lay(spline(np.array(at([(0.018, 0.128), (0.034, 0.147), (0.066, 0.158), (0.090, 0.152), (0.088, 0.130), (0.066, 0.108), (0.036, 0.107), (0.018, 0.128)])), 60), (92,) * 3, (255, 0, 0))
        pressed = mood == "shut" or (mood == "hurt" and m < 0)
        if pressed:
            line(at([(0.024, 0.124), (0.046, 0.119), (0.068, 0.126), (0.086, 0.139)]), [0.001, 0.0045, 0.0045, 0.0006], dark)
        else:
            top = 0.004 if mood == "effort" else 0
            upper = [(0.022, 0.1215), (0.036, 0.1345 - top), (0.060, 0.1440 - top), (0.086, 0.1470)]
            lower = [(0.086, 0.1470), (0.074, 0.1235), (0.050, 0.1125), (0.022, 0.1215)]
            grow = lambda q, k: [(0.054 + (x - 0.054) * k, 0.129 + (y - 0.129) * k * 1.06) for x, y in q]
            lay(at([*spline(np.array(grow(upper, 1.13)), 24), *spline(np.array(grow(lower, 1.13)), 24)]), (dark,) * 3, (255, 0, 0))
            opening = [*spline(np.array(upper), 24), *spline(np.array(lower), 24)]
            lay(at(opening), EYE)
            lay(at([*spline(np.array(upper), 24), (0.080, 0.137 - top), (0.056, 0.1335 - top), (0.036, 0.1260 - top)]), "#a3a43e")
            # A narrow pupil that looks ahead.
            a = np.linspace(0, math.tau, 20)
            lay(at([(0.0500 - 0.002 * m + 0.0042 * math.cos(x), 0.1270 + 0.0088 * math.sin(x)) for x in a]), "#1d1a14")
            lay([(m * 0.0500 - 0.0065 + 0.0024 * math.cos(x), 0.1322 - top + 0.0024 * math.sin(x)) for x in a], "#fbfbd8")
        # Lines under it, and where the brow is drawn together.
        line(at([(0.026, 0.106), (0.050, 0.098), (0.076, 0.104)]), [0.0004, 0.0024, 0.0004], 96)
        line(at([(0.009, 0.150), (0.013, 0.164), (0.010, 0.180)]), [0.0006, 0.0034, 0.0004], 80)
        line(at([(0.022, 0.174), (0.052, 0.187), (0.080, 0.196)]), [0.0004, 0.0028, 0.0004], 104)
        # From the nose round the mouth.
        line(at([(0.032, 0.090), (0.052, 0.076), (0.070 + 0.004 * m, 0.052)]), [0.0008, 0.0034, 0.0006], 84)
        # Nostrils.
        lay(spline(np.array(at([(0.008, 0.077), (0.018, 0.084), (0.029, 0.082), (0.024, 0.074), (0.008, 0.077)])), 30), (46,) * 3, (255, 0, 0))
    line([(-0.020, 0.112), (0, 0.108), (0.020, 0.113)], [0.0004, 0.0022, 0.0004], 100)
    if mood in ("effort", "hurt"):
        up = [(-0.070, 0.050), (-0.034, 0.057), (0.006, 0.054), (0.044, 0.060), (0.078, 0.060)]
        low = [(0.078, 0.060), (0.046, 0.030), (0.0, 0.026 if mood == "effort" else 0.018), (-0.044, 0.027), (-0.070, 0.050)]
        u, l = spline(np.array(up), 40), spline(np.array(low), 40)
        lay([*u, *l], "#3a1a1c")
        rng = np.random.default_rng(5)
        for x in np.arange(-0.056, 0.064, 0.0145):
            x = x + rng.uniform(-0.003, 0.003)
            y1, y0 = np.interp(x, u[:, 0], u[:, 1]), np.interp(x, l[::-1, 0], l[::-1, 1])
            r, long = rng.uniform(0.0044, 0.0066), rng.uniform(0.42, 0.62) * (y1 - y0) * (1 if mood == "effort" else 0.75)
            lay([(x - r, y1), (x + r, y1), (x + r * 0.5, y1 - long)], TOOTH)
            lay([(x + 0.005 - r, y0), (x + 0.005 + r, y0), (x + 0.004, y0 + long)], "#b5a67c")
        line(up, [0.001, 0.0042, 0.0042, 0.001], dark)
        line(low, [0.001, 0.0034, 0.0034, 0.001], dark)
    else:
        # Wide and thin, higher on its left: it knows something you do not.
        mouth = [(-0.076, 0.052), (-0.050, 0.044), (-0.012, 0.047), (0.030, 0.044), (0.062, 0.052), (0.084, 0.068)]
        line(mouth, [0.0012, 0.0052, 0.0046, 0.0058, 0.0044, 0.0008], dark)
        for x, r, long in ((-0.030, 0.0050, 0.012), (-0.012, 0.0042, 0.008), (0.008, 0.0052, 0.013), (0.062, 0.0045, 0.010)):
            y = np.interp(x, *np.array(mouth).T)
            lay([(x - r, y + 0.0012), (x + r, y + 0.0012), (x + r * 0.2, y - long)], TOOTH)
        line([(0.080, 0.060), (0.089, 0.069), (0.088, 0.080)], [0.0006, 0.003, 0.0004], 84)
    line([(-0.022, 0.020), (0.0, 0.016), (0.024, 0.021)], [0.0004, 0.0024, 0.0004], 96)

    part = Part(Atlas(1024, 640))
    p = part.atlas.patch(900, round(900 * FH / FW))
    p.rgb, p.mask, p.alpha = (i.resize((p.w, p.h), Image.LANCZOS) for i in (rgb, mask.convert("RGBA"), alpha))
    # The very net of the head, so that nothing shows through: only its picture falls on it from the front.
    whole = Part(Atlas(64, 64))
    q = head_net()
    r0, r1, c0, c1 = 10, 58, 14, 75
    q = q[r0:r1, c0:c1]
    part.grid(q, p, "head", away=_h(0, 0.088, 0.045))
    flat, n, _, faces, w, l = part.chunks[-1]
    at = flat - HEAD
    uv = np.stack([(at[:, 0] + FW / 2) / FW, (FLOW + FH - at[:, 1]) / FH], 1)
    faces = faces[(n[faces][:, :, 2].min(1) > -0.2) & (np.abs(uv[faces] - 0.5).max((1, 2)) < 0.5)]
    part.chunks[-1] = [flat + n * 0.0008 + [0, 0, 0.0022], n, (p, uv), faces, w, l]
    calm(part, 0.9)
    return part


def head_net():
    return head(Part(Atlas(64, 64)))



# --- what the scout wears ------------------------------------------------------------------------------

_trunk = curve(
    [0.72, 0.80, 0.86, 0.96, 1.06, 1.14, 1.20, 1.25],
    # half width, front, back, how far forward
    [[0.150, 0.112, 0.122, 0], [0.138, 0.104, 0.112, 0], [0.160, 0.120, 0.132, 0], [0.182, 0.136, 0.164, 0], [0.190, 0.128, 0.184, 0], [0.178, 0.108, 0.180, 0.012], [0.136, 0.084, 0.150, 0.035], [0.086, 0.066, 0.096, 0.058]],
)


def trunk(a, y, off=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    half, front, back, ahead = np.moveaxis(_trunk(y), -1, 0)
    s, c = np.sin(a), np.cos(a)
    e = 2 / 2.3
    x = (half + off) * np.sign(s) * np.abs(s) ** e
    z = (np.where(c > 0, front, back) + off) * np.sign(c) * np.abs(c) ** e
    return np.stack([x, y, z + ahead], -1)


def on_trunk(p):
    t = smooth(0.80, 0.92, p[:, 1])
    return {"hips": 1 - t, "chest": t}


def skirt_start():
    """From the rope down, open over the right thigh, longer behind."""
    a, t = np.meshgrid(np.linspace(-38, 326, 49) * D, np.linspace(0, 1, 11))
    y = 0.815 - t * (0.285 + 0.045 * smooth(90, 180, a / D))
    q = trunk(a, np.maximum(y, 0.76), 0.012 + 0.10 * t)
    q[..., 1] = y
    return q


def cowl_start():
    """The hood's cloth goes on over the shoulders, to a point in front and a longer one behind."""
    a, t = np.meshgrid(np.linspace(-180, 180, 49) * D, np.linspace(0, 1, 11))
    peak = lambda at, w: np.exp(-(((np.abs(a / D) - at) / w) ** 2))
    d = t * (0.205 + 0.075 * peak(0, 26) + 0.10 * peak(180, 34) - 0.02 * peak(70, 22))
    r = curve([0, 0.03, 0.07, 0.13, 0.2, 0.31], [[0.100, 0.082, 0.105], [0.142, 0.108, 0.150], [0.200, 0.132, 0.192], [0.262, 0.156, 0.214], [0.290, 0.172, 0.226], [0.318, 0.186, 0.236]])(d)
    c = np.cos(a)
    return np.stack([r[..., 0] * np.sin(a), 1.272 - d, np.where(c > 0, r[..., 1], r[..., 2]) * c + 0.050 - 0.16 * d], -1)


GARMENTS = {
    "skirt": dict(start=skirt_start, net=(8, 37), low=0.30, top=0.90, full=1.5, gather=[7, 0.03], bend=2.5, waves=4, mass=0.4, frames=60, pins=[1, 0.4], lean=0.1, seed=6),
    "cowl": dict(start=cowl_start, net=(9, 37), low=0.86, top=1.34, full=1.3, gather=[5, 0.03], bend=3, waves=3, mass=0.4, frames=70, pins=[1, 0.6], arms=True, gap=0.010, seed=9),
}


def build(p, worn=False):
    return p


def body_under(part):
    p = part.atlas.patch(40, 40)
    y = np.linspace(0.70, 1.25, 24)
    part.grid(trunk(around(37)[None], y[:, None], 0.012), p, on_trunk, away=np.stack([y * 0, y, y * 0], 1))
    m = part.mark()
    x = np.linspace(0.13, 0.86, 26)
    line = np.stack([x, x * 0 + 1.19, x * 0 + 0.03], 1)
    part.grid(skin(limb_arm, line, around(17)) , p, on_arm, away=line)
    y = np.linspace(0.74, 0.08, 24)
    line = np.stack([y * 0 + 0.10, y, y * 0], 1)
    part.grid(skin(limb_leg, line, around(17), up=(0, 0, 1)), p, on_leg, away=line)
    part.mirror(m)


def drape_on(s):
    """What the clothes fall on (drape.py)."""
    body_under(s.part)


class Wear:
    """A part, its picture, and the bones of what swings on it."""

    plain = 1  # 2: with half as many points each way, for those of whom there are several

    def __init__(self, name):
        self.name, self.part, self.bones, self.springs = name, Part(Atlas(2048, 1024, 24)), {}, []

    def patch(self, w, h, colour):
        return self.part.atlas.patch(w, h).fill(colour)

    def swing(self, name, parent, places, **how):
        """A chain of swinging bones; its weights, by which place a point is nearest."""
        own = [f"{self.name}:{name}-{k}" for k in range(len(places))]
        at = np.array(places, float)
        for k, n in enumerate(own):
            self.bones[n] = (parent if k == 0 else own[k - 1], tuple(at[k]))
        self.springs.append({"joints": own, **how})

        def near(p):
            along = at[-1] - at[0]
            t = np.clip((p - at[0]) @ along / (along @ along), 0, 1) * (len(own) - 1)
            held = {parent: smooth(0.25, 0.0, t)}
            for k, n in enumerate(own[:-1]):
                held[n] = np.clip(1 - np.abs(t - k - 0.5), 0, 1) * (1 - held[parent]) + 1e-6
            return held

        return near


def rope(w, path, r, weights, loop=False, colour=ROPE):
    """Two strands laid round each other: slanting strokes all the way along."""
    long = np.linalg.norm(np.diff(np.asarray(path), axis=0), axis=1).sum()
    p = w.patch(64, max(64, int(long * 620)), colour)
    n = max(3, int(long / (r * 1.9)))
    for k in range(n + 1):
        v = k / n
        for u in (0, 0.5):
            tone(p, [[(u, v), (u + 0.5, v + 0.42 / n), (u + 0.5, v + 0.78 / n), (u, v + 0.26 / n)]], (0.52, 0.44, 0.42))
    w.part.tube(path, r, p, weights, sides=8, loop=loop)


def hood(w):
    b = np.linspace(0, 2 * math.pi, 73)
    k = np.linspace(0, 1, 27)
    knots = [0, 0.05, 0.22, 0.45, 0.64, 0.80, 0.92, 1]
    # half width, top, bottom, and how far ahead its top and bottom are
    form = curve(knots, [
        [0.130, 0.262, -0.058, 0.170, 0.066], [0.142, 0.282, -0.074, 0.145, 0.050], [0.156, 0.304, -0.090, 0.056, 0.010], [0.152, 0.286, -0.072, -0.052, -0.050],
        [0.122, 0.240, -0.034, -0.136, -0.100], [0.078, 0.168, 0.010, -0.208, -0.160], [0.044, 0.085, 0.000, -0.250, -0.215], [0.012, -0.010, -0.034, -0.262, -0.250]])(k)
    wide, top, low, za, zb = (form[:, i : i + 1] for i in range(5))
    c = np.cos(b)[None]
    x = wide * np.sign(np.sin(b)) * np.abs(np.sin(b)) ** 0.92
    y = (top + low) / 2 + (top - low) / 2 * c
    z = (za + zb) / 2 + (za - zb) / 2 * c
    # The opening bows back at the sides; the cloth sags between the crown and the nape.
    z = z - 0.030 * np.sin(b)[None] ** 2 * smooth(0.25, 0, k)[:, None]
    kk = k[:, None]
    sag = 0.010 * np.sin(kk * 17 + 2.2 * np.cos(b) + 0.5) * smooth(0.1, 0.4, kk) * smooth(1, 0.8, kk) + 0.006 * np.sin(5 * b + 7 * kk) * smooth(0.0, 0.3, kk) * smooth(1, 0.7, kk)
    x = x * (1 + sag * 5)
    y = y + sag * 1.4 + 0.010 * np.sin(b + 0.7) * smooth(0.5, 1, kk)
    x = x + 0.035 * smooth(0.6, 1, kk) ** 2  # its tip fell to one side
    q = np.stack([x, y, z + 0 * x], -1) + HEAD
    # The edge is torn, most over the brow.
    torn = ragged(73, 11, 0.042, 5) * (0.35 + 0.65 * np.clip(np.cos(b), 0, 1))
    q[0, :, 2] += torn * 0.8
    q[0, :, 1] -= torn * 0.5 * np.cos(b)
    q[0, :, 0] -= torn * 0.4 * np.sin(b)
    q[:, -1] = q[:, 0]
    p = w.patch(900, 700, TRIM)
    weave(p, 4, 0.025)
    folds(p, q[:, :-1], CLOTH, SEAM, wide=4, depth=0.0022, ink_at=0.0035, pen_width=7, least=4)
    tone(p, [wedge(0.10, 0.95, 0.16, 0.30, 0.05, 0.02), wedge(0.88, 0.95, 0.82, 0.25, 0.055, -0.02), [(0.30, 0.0), (0.72, 0.0), (0.70, 0.45), (0.60, 0.80), (0.42, 0.80), (0.32, 0.5)]], CLOTH)
    pen(p, [[(0.10, 0.95), (0.14, 0.6), (0.17, 0.32)], [(0.88, 0.95), (0.85, 0.6), (0.81, 0.28)], [(0.02, 0.22), (0.05, 0.5), (0.03, 0.8)], [(0.21, 0.10), (0.24, 0.35), (0.22, 0.6)], [(0.79, 0.12), (0.76, 0.4), (0.79, 0.6)]], 7, SEAM)
    # A patch sewn on with big stitches.
    sewn(p, quad(0.930, 0.385, 0.075, 0.17, 0.08), "#5c4a35", THREAD, 14)
    seam(p, [(0.5, 0.02), (0.505, 0.4), (0.5, 0.95)], THREAD)
    dark = w.patch(60, 60, (1, 84))
    tip = w.swing("tip", "head", [HEAD + v for v in ((0.01, 0.15, -0.20), (0.03, 0.05, -0.245), (0.045, -0.03, -0.262))], stiff=1.6, gravity=0.5, drag=0.5, radius=0.02)

    def near(p_):
        k_ = smooth(HEAD[2] - 0.15, HEAD[2] - 0.215, p_[:, 2])
        low_ = 0.55 * smooth(HEAD[1] - 0.02, HEAD[1] - 0.08, p_[:, 1]) * (1 - k_)
        got = {n: v * k_ for n, v in tip(p_).items()}
        got["head"] = got.get("head", 0) + (1 - k_) * (1 - low_)
        got["chest"] = low_
        return got

    w.part.sheet(q, 0.007, p, near, away=np.stack([k * 0, HEAD[1] + (form[:, 1] + form[:, 2]) / 2, HEAD[2] + (form[:, 3] + form[:, 4]) / 2], 1), lining_patch=dark, closed=True)
    # Holes cut for the ears, their edges turned out and sewn with rope.
    for side, m in (("left", 1), ("right", -1)):
        path = HEAD + np.array(bent([np.array(EARS[side][0]) * [0.75, 1, 1], *EARS[side]], 60))
        i = int(np.linalg.norm(path[8:40, None, None] - q[None], axis=-1).min((1, 2)).argmin()) + 8  # where it comes through the cloth
        along = unit(path[i + 1] - path[i - 1])
        across = unit(np.cross(along, [0, -0.35, 1.0]))
        out = unit(np.cross(across, along))
        a = np.linspace(0, math.tau, 24, endpoint=False)
        loop = path[i] + np.cos(a)[:, None] * across * 0.068 + np.sin(a)[:, None] * out * 0.026 - out * 0.016 * m
        w.part.tube(loop, 0.010, w.patch(60, 60, (1, 120)), "head", sides=8, loop=True)


def cowl(w):
    from drawn import hung

    q = hung("goblin-cowl", (22, 97))
    q[:, -1] = q[:, 0] = (q[:, 0] + q[:, -1]) / 2
    torn = ragged(97, 3, 0.050, 6)
    torn[-1] = torn[0]
    t = np.linspace(0, 1, 22)[:, None] ** 3
    down = unit(q[-1] - q[-3])
    q = q + (t * torn)[..., None] * down[None]
    p = w.patch(1200, 420, TRIM)
    weave(p, 7, 0.025)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.004, ink_at=0.007, pen_width=7, least=6)
    tone(p, [under(0.12, 0.02, 4)], CLOTH)
    tone(p, [[(u, 1), (u + 0.012, 0.86), (u + 0.02, 1)] for u in (0.07, 0.21, 0.34, 0.47, 0.58, 0.73, 0.9)], SEAM)
    seam(p, [(0.0, 0.70), (0.25, 0.71), (0.5, 0.69), (0.75, 0.71), (1, 0.70)], THREAD)
    sewn(p, quad(0.12, 0.42, 0.085, 0.24, -0.1), "#5c4a35", THREAD, 14)
    stitches(p, [(0.90, 0.25), (0.91, 0.42), (0.895, 0.58)], 7, 26, THREAD, 6)

    def near(p_):
        # Over the shoulder it goes with the arm a little.
        k = 0.55 * smooth(0.17, 0.27, np.abs(p_[:, 0])) * smooth(1.27, 1.12, p_[:, 1])
        up = 0.6 * smooth(1.20, 1.275, p_[:, 1])
        left = p_[:, 0] > 0
        return {"chest": (1 - k) * (1 - up), "neck": (1 - k) * up, "leftUpperArm": k * left, "rightUpperArm": k * ~left}

    w.part.sheet(q, 0.012, p, near, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1) - 0.05, q[..., 0].mean(1) * 0], 1), lining_patch=w.patch(40, 40, (1, 96)), closed=True)


THREAD = "#a8956f"
# Where each has patched its shirt: (u, v, how wide, how high, turned) and with what; and the cuts that were only sewn up.
MENDED = {
    "outfit:scout": ([((0.10, 0.60, 0.085, 0.20, 0.1), "#6b4a33"), ((0.66, 0.70, 0.06, 0.14, -0.15), "#5f5a44")], [[(0.90, 0.46), (0.915, 0.60), (0.90, 0.74)]]),
    "outfit:lookout": ([((0.93, 0.62, 0.09, 0.19, -0.12), "#6d5a3c")], [[(0.08, 0.42), (0.13, 0.52), (0.12, 0.66)], [(0.33, 0.60), (0.36, 0.70), (0.35, 0.80)]]),
    "outfit:poacher": ([((0.05, 0.50, 0.08, 0.17, 0.15), "#4d4a3a"), ((0.93, 0.74, 0.07, 0.17, -0.05), "#7a5a3a"), ((0.36, 0.68, 0.055, 0.15, 0.1), "#4d4a3a")], [[(0.13, 0.70), (0.17, 0.80), (0.16, 0.90)]]),
}


def jerkin(w):
    """Far too wide, gathered by the rope: it bags out over it."""
    y = np.linspace(1.235, 0.800, 30 // w.plain + w.plain - 1)
    a = around(96 // w.plain + 1)
    aa, yy = np.meshgrid(a, y)
    bag = 0.030 * np.exp(-(((yy - 0.875) / 0.045) ** 2))
    pull = np.exp(-(((yy - 0.815) / 0.06) ** 2))
    crease = 0.010 * pull * np.cos(aa * 11 + 0.8 * np.sin(aa * 3)) + 0.007 * np.sin(yy * 34 + 2.4 * np.sin(aa * 2 + 0.6)) * smooth(0.86, 0.95, yy)
    q = trunk(aa, yy, 0.020 + bag + crease)
    q[..., 1] -= bag * 0.7
    q[:, -1] = q[:, 0]
    p = w.patch(1200, 620, MAIN)
    weave(p, 12, 0.02)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.0024, ink_at=0.0045, pen_width=7, least=4)
    tone(p, [wedge(u, 1, u + d, 0.72, 0.022) for u, d in ((0.05, 0.01), (0.17, -0.01), (0.29, 0.012), (0.41, 0.01), (0.56, -0.014), (0.67, 0.01), (0.8, -0.01), (0.93, 0.01))], CLOTH)
    pen(p, [[(0.5, 0.2), (0.505, 0.6), (0.5, 0.98)], [(0.60, 0.42), (0.66, 0.52), (0.72, 0.50)], [(0.40, 0.45), (0.34, 0.56), (0.28, 0.54)], [(0.86, 0.35), (0.92, 0.48), (0.98, 0.5)], [(0.12, 0.35), (0.07, 0.5), (0.02, 0.52)]], 7, SEAM)
    for k in range(5):  # it was cut open and laced again
        v = 0.42 + k * 0.10
        p.line([(0.488, v), (0.516, v + 0.045)], 0.006, ROPE)
        p.line([(0.516, v), (0.488, v + 0.045)], 0.006, ROPE)
    # Cut from something larger: a yoke over the shoulders, a seam down each side, and what has been mended since.
    seam(p, [(0.0, 0.30), (0.15, 0.27), (0.30, 0.31), (0.44, 0.20)], THREAD)
    seam(p, [(1.0, 0.30), (0.85, 0.27), (0.70, 0.31), (0.56, 0.20)], THREAD, -11)
    seam(p, [(0.255, 0.33), (0.25, 0.65), (0.255, 0.98)], THREAD)
    seam(p, [(0.745, 0.33), (0.75, 0.65), (0.745, 0.98)], THREAD, -11)
    for (u, v, wide, high, turn), colour in MENDED.get(w.name, MENDED["outfit:scout"])[0]:
        sewn(p, quad(u, v, wide, high, turn), colour, THREAD, 15)
    for line in MENDED.get(w.name, MENDED["outfit:scout"])[1]:
        pen(p, [line], 9, SEAM)
        stitches(p, line, 6, 26, THREAD, 6)
    w.part.sheet(q, 0.012, p, on_trunk, away=np.stack([y * 0, y, y * 0], 1), lining_patch=w.patch(40, 40, (0, 90)), closed=True)


def skirt(w):
    """What there is of it below the rope."""
    from drawn import hung

    rows, cols = 24 // w.plain, 120 // w.plain + 1
    q = hung("goblin-skirt", (rows, cols))
    t = np.linspace(0, 1, rows)[:, None] ** 2.5
    torn = ragged(cols, 21, 0.060, 6 // w.plain)
    q = q + (t * torn)[..., None] * unit(q[-1] - q[-4])[None]
    p = w.patch(1300, 520, MAIN)
    weave(p, 14, 0.02)
    folds(p, q, CLOTH, SEAM, wide=6, depth=0.004, ink_at=0.007, pen_width=8, least=6)
    tone(p, [under(0.13, 0.02, 5)], CLOTH)
    tone(p, [[(u, 1), (u + 0.01, 0.80 - 0.1 * (k % 3)), (u + 0.018, 1)] for k, u in enumerate((0.05, 0.13, 0.24, 0.31, 0.42, 0.55, 0.63, 0.74, 0.82, 0.93))], SEAM)
    muddy(p, 0.80, 3)
    seam(p, [(0.0, 0.70), (0.2, 0.71), (0.27, 0.70)], THREAD)
    seam(p, [(0.42, 0.71), (0.7, 0.70), (1.0, 0.70)], THREAD)
    for u in (0.19, 0.51, 0.83):
        seam(p, [(u, 0.05), (u + 0.004, 0.4), (u, 0.68)], THREAD)
    sewn(p, quad(0.342, 0.62, 0.085, 0.30, 0.04), "#6b4a33", THREAD, 15)
    if w.name != "outfit:scout":
        sewn(p, quad(0.66 if w.name.endswith("lookout") else 0.92, 0.46, 0.07, 0.22, -0.08), "#5f5a44", THREAD, 15)

    def near(p_):
        # The front goes with the thighs, or a step would push through.
        k = smooth(0.80, 0.60, p_[:, 1]) * (0.22 + 0.48 * smooth(-0.04, 0.10, p_[:, 2]))
        s = smooth(-0.10, 0.10, p_[:, 0])
        return {"hips": 1 - k, "leftUpperLeg": k * s, "rightUpperLeg": k * (1 - s)}

    w.part.sheet(q, 0.012, p, near, away=np.stack([q[..., 0].mean(1) * 0, q[..., 1].mean(1), q[..., 0].mean(1) * 0], 1), lining_patch=w.patch(40, 40, (0, 90)))


def sleeves(w):
    """One sleeve; where the other was, a torn hole."""
    for right, end, wide in ((False, 0.415, 0.030), (True, 0.262, 0.020)):
        x = np.linspace(0.135, end, 16 if not right else 9)
        a = around(49)
        line = np.stack([x, x * 0 + 1.19, x * 0 + 0.03], 1)
        t = np.linspace(0, 1, len(x))[:, None]
        r = 0.072 + wide * smooth(0, 0.6, t) + 0.006 * np.sin(x[:, None] * 60 + 2 * np.cos(a)) * smooth(0.1, 0.4, t) + 0.006 * np.sin(5 * a + 1) * t
        q = line[:, None] + np.stack([0 * a, np.cos(a), np.sin(a)], -1)[None] * r[..., None]
        q[..., 2] += 0.030 * t * np.clip(np.sin(a), 0, 1) * 0
        torn = ragged(49, 31 + right, 0.075 if not right else 0.05, 4)
        q[..., 0] += t**3 * torn
        q[:, -1] = q[:, 0]
        p = w.patch(460, 420 if not right else 220, MAIN)
        weave(p, 16, 0.02)
        folds(p, q, CLOTH, SEAM, wide=4, depth=0.002, ink_at=0.003, pen_width=7, least=4)
        tone(p, [wedge(0.3, 0.3, 0.24, 1, 0.12), wedge(0.72, 0.25, 0.78, 1, 0.12)], CLOTH)
        pen(p, [[(0.3, 0.3), (0.25, 0.7), (0.24, 0.95)], [(0.72, 0.25), (0.78, 0.6), (0.78, 0.95)]], 7, SEAM)
        m = w.part.mark()
        w.part.sheet(q, 0.010, p, on_arm, away=line, lining_patch=w.patch(40, 40, (0, 80)), closed=True)
        if right:
            n = len(w.part.chunks) - m
            w.part.mirror(m)
            del w.part.chunks[m : m + n]


def wound(w, line, r, n, weights, colour, seed, slant=0.10):
    """Strips of cloth wound round a limb, each edge over the one before."""
    rows = n * 4 + 1
    t = np.linspace(0, 1, rows)
    at = np.stack([np.interp(t, np.linspace(0, 1, len(line)), np.asarray(line)[:, k]) for k in range(3)], 1)
    a = around(25)
    saw = (t[:, None] * n + a / math.tau * 0.9 + seed) % 1
    rr = np.interp(t, np.linspace(0, 1, len(r)), r)[:, None] + 0.007 * saw
    way = unit(at[-1] - at[0])
    side = unit(np.cross(way, [0, 0, 1.0]))
    top = np.cross(side, way)
    q = at[:, None] + (top[None, None] * np.cos(a)[None, :, None] + side[None, None] * np.sin(a)[None, :, None]) * rr[..., None]
    q[:, -1] = q[:, 0]
    p = w.patch(260, 220, colour)
    v = np.linspace(0, 1, 30)
    for k in range(-1, n + 1):
        edge = [(u, (k + 1 - u * 0.9 - seed % 1 + 0.45) / n) for u in v]
        tone(p, [[*edge, *((u, q_ + 0.34 / n) for u, q_ in edge[::-1])]], CLOTH)
        pen(p, [[edge[0], edge[15], edge[-1]]], 5, SEAM)
    w.part.grid(q, p, weights, away=at)


def girdle(w):
    """The rope round the waist, its knot, and its ends."""
    a = np.linspace(0, math.tau, 40, endpoint=False)
    for y, tilt, seed in ((0.822, 0.010, 0), (0.800, -0.012, 1)):
        rope(w, trunk(a, y, 0.024) + np.stack([0 * a, tilt * np.sin(a + seed), 0 * a], -1), 0.0125, "hips", loop=True)
    at = trunk(np.array(0.42), np.array(0.81), 0.036)
    kn = w.patch(60, 60, ROPE)
    pen(kn, [[(0.2, 0.2), (0.5, 0.5), (0.8, 0.8)], [(0.6, 0.1), (0.5, 0.5), (0.3, 0.9)]], 8, SEAM)
    w.part.blob(at, (0.026, 0.022, 0.018), kn, "hips", n=8)
    for k, (dx, long) in enumerate(((0.018, 0.17), (-0.012, 0.12))):
        path = np.array(bent([at, at + [dx, -long * 0.4, 0.030], at + [dx * 1.6, -long, 0.030]], 9))
        near = w.swing(f"end{k}", "hips", [path[0], path[4], path[-1]], stiff=0.6, gravity=0.6, drag=0.4, radius=0.02)
        rope(w, path, 0.0095, near)
        w.part.tube(path[-1] + np.array([[0, 0, 0], [0, -0.018, 0], [0.002, -0.042, 0.002]]), [0.010, 0.017, 0.012], kn, near, sides=7)


def baldric(w):
    """The belt for the quiver, over his right shoulder, a hero's buckle on the breast."""
    t = np.linspace(0, 1, 40)
    b = np.interp(t, [0, 0.5, 1], [-0.42, 0.65, 1.45])
    y = np.interp(t, [0, 1], [1.08, 0.84])
    p = w.patch(400, 40, STRAP)
    p.line([(0, 0.15), (1, 0.15)], 0.004, "#7d6a4c").line([(0, 0.85), (1, 0.85)], 0.004, "#7d6a4c")
    front = trunk(b, y, 0.034 + 0.012 * smooth(1.06, 0.98, y))
    band(w, front, 0.040, 0.009, p)
    back = trunk(np.interp(t, [0, 0.5, 1], [-2.3, -3.6, -4.83]), np.interp(t, [0, 1], [1.02, 0.84]), 0.036 + 0.010 * smooth(0, 0.3, t))
    band(w, back, 0.040, 0.009, p)
    c = trunk(np.array(0.05), np.array(0.93), 0.066)
    r = np.linspace(0, math.tau, 5)[:-1] + math.pi / 4
    way, up = unit(np.array([1, -0.32, 0.0])), unit(np.array([0.32, 1, 0.0]))
    corners = c + np.cos(r)[:, None] * way * 0.052 + np.sin(r)[:, None] * up * 0.052
    ring = np.vstack([np.linspace(corners[k], corners[(k + 1) % 4], 6)[:-1] for k in range(4)])
    w.part.tube(ring, 0.0085, w.patch(30, 30, BRASS), on_trunk, sides=7, loop=True)
    w.part.tube([c - way * 0.036, c + way * 0.040 + [0, 0, 0.006]], 0.006, w.patch(30, 30, BRASS), on_trunk, sides=6)


def band(w, line, wide, thick, p):
    along = unit(np.gradient(line, axis=0))
    out = unit(line - np.stack([line[:, 0] * 0, line[:, 1], line[:, 0] * 0], 1))
    side = unit(np.cross(along, out))
    rows = np.stack([line - side * wide / 2, line - side * wide * 0.4 + out * 0.004, line + side * wide * 0.4 + out * 0.004, line + side * wide / 2])
    w.part.sheet(rows, thick, p, on_trunk, away=np.array([0, line[:, 1].mean(), 0]))


def quiver(w):
    """Somebody's boot, hung upside up at his right hip behind; three arrows in it."""
    low, high = np.array([-0.150, 0.655, -0.185]), np.array([-0.235, 0.930, -0.215])
    way = unit(high - low)
    toe = unit(np.array([-0.55, -0.35, -0.55]))
    hold = {"hips": 1.0}
    near = lambda p_: {"hips": np.ones(len(p_))}
    p = w.patch(300, 380, LEATHER)
    p.shade(lambda u, v: 1.05 - 0.12 * v)
    tone(p, [wedge(0.3, 0.2, 0.26, 0.95, 0.12), wedge(0.75, 0.3, 0.7, 0.9, 0.1), [(0, 0.60), (1, 0.66), (1, 0.70), (0, 0.65)], [(0, 0.76), (1, 0.72), (1, 0.75), (0, 0.80)]], CLOTH)
    pen(p, [[(0, 0.60), (0.5, 0.645), (1, 0.66)], [(0, 0.78), (0.5, 0.75), (1, 0.73)], [(0.3, 0.2), (0.28, 0.6), (0.25, 0.9)]], 6, SEAM)
    t = np.linspace(1, 0, 14)
    line = low + (high - low) * t[:, None]
    r = curve([0, 0.12, 0.3, 0.7, 1], [0.052, 0.056, 0.055, 0.066, 0.074])(t)
    side = unit(np.cross(way, [0, 0, 1.0]))
    top = np.cross(side, way)
    a = around(25)
    q = line[:, None] + (top * np.cos(a)[:, None] + side * np.sin(a)[:, None])[None] * r[:, None, None]
    w.part.sheet(q, 0.010, p, near, away=line, lining_patch=w.patch(30, 30, "#1c1512"), closed=True)
    foot = melt(0.02, ball(low + way * 0.02, 0.055), bar(low + toe * 0.03, low + toe * 0.125 - way * 0.006, 0.046, 0.036))
    path = np.array(bent([low + way * 0.055, low + way * 0.01 + toe * 0.012, low + toe * 0.07, low + toe * 0.17], 14))
    q = skin(foot, path, around(21), up=way, far=0.2)
    q[-1] = q[-1].mean(0)
    w.part.grid(q, p, near, uv=(0, 0.4, 1, 0.9), away=path)
    # Its cuff, turned down.
    cuff = w.patch(200, 60, "#6a523c")
    pen(cuff, [[(0.2, 0.1), (0.22, 0.5), (0.2, 0.95)], [(0.7, 0.1), (0.68, 0.5), (0.7, 0.95)]], 6, SEAM)
    c = line[:4]
    q = c[:, None] + (top * np.cos(a)[:, None] + side * np.sin(a)[:, None])[None] * (r[:4, None, None] + np.array([0.003, 0.012, 0.013, 0.014])[:, None, None])
    w.part.sheet(q, 0.006, cuff, near, away=c, closed=True)
    shaft, plume = w.patch(20, 60, "#7a6242"), w.patch(60, 120, "#8d8a72")
    pen(plume, [[(0.1, k), (0.5, k + 0.08), (0.9, k)] for k in (0.1, 0.3, 0.5, 0.7)], 5, SEAM)
    for k, (dx, dz, long, lean) in enumerate(((0.022, 0.02, 0.17, 0.05), (-0.024, 0.012, 0.21, -0.07), (0.0, -0.028, 0.14, 0.01))):
        foot_ = high + side * dx + top * dz - way * 0.03
        tip = foot_ + (way + side * lean) * (long + 0.03)
        w.part.tube([foot_, tip], 0.0055, shaft, near, sides=6)
        d = unit(tip - foot_)
        for b in (0.3 + k, 0.3 + k + math.pi / 2):
            f = unit(np.cross(d, [math.sin(b), 0, math.cos(b)]))
            s = np.linspace(0, 1, 6)[:, None]
            half = 0.024 * np.array([0.15, 0.8, 1, 1, 0.85, 0.3])[:, None]
            mid = tip - d * 0.095 + d * 0.09 * s
            w.part.sheet(np.stack([mid - f * half, mid, mid + f * half]), 0.003, plume, near, away=tip + np.cross(d, f) * -0.3)


def loot(w):
    """Few and large, or they would vanish at the game's distance: a pouch, a spoon, a ring of keys."""
    leather = w.patch(120, 120, LEATHER)
    tone(leather, [wedge(0.3, 0.3, 0.25, 1, 0.12), under(0.2, 0.02, 1)], CLOTH)
    c = trunk(np.array(1.25), np.array(0.755), 0.058)
    w.part.blob(c, (0.036, 0.062, 0.056), leather, "hips", square=(0.6, 0.6), n=8)
    flap = w.patch(60, 60, "#6a523c")
    w.part.blob(c + [0.004, 0.030, 0], (0.040, 0.038, 0.060), flap, "hips", square=(0.6, 0.6), n=8)
    w.part.blob(c + [0.042, 0.010, 0], (0.008, 0.013, 0.013), w.patch(20, 20, BRASS), "hips", n=6)
    steel = w.patch(40, 80, STEEL)
    # The spoon, bowl down.
    at = trunk(np.array(0.95), np.array(0.80), 0.050)
    near = w.swing("spoon", "hips", [at, at + [0.012, -0.09, 0.014], at + [0.018, -0.18, 0.018]], stiff=0.7, gravity=0.7, drag=0.35, radius=0.015)
    w.part.tube(np.array([[0, 0, 0], [0.010, -0.06, 0.012], [0.014, -0.115, 0.016]]) + at, [0.0085, 0.0065, 0.0075], steel, near, sides=6)
    w.part.blob(at + [0.018, -0.148, 0.018], (0.026, 0.038, 0.011), steel, near, n=8)
    # The keys.
    at = trunk(np.array(-0.55), np.array(0.80), 0.044)
    near = w.swing("keys", "hips", [at, at + [-0.006, -0.08, 0.016], at + [-0.008, -0.17, 0.018]], stiff=0.6, gravity=0.8, drag=0.3, radius=0.015)
    a = np.linspace(0, math.tau, 18, endpoint=False)
    c = at + [-0.004, -0.040, 0.016]
    w.part.tube(c + np.stack([np.sin(a) * 0.036, np.cos(a) * 0.036, 0 * a], 1), 0.0055, steel, near, sides=6, loop=True)
    for tilt, long, stuff in ((-0.32, 0.100, BRASS), (0.20, 0.115, STEEL)):
        k = w.patch(24, 24, stuff)
        d = np.array([math.sin(tilt), -math.cos(tilt), 0.03])
        e = np.array([d[1], -d[0], 0])
        s = c + [math.sin(tilt) * 0.036, -0.036, 0.004]
        w.part.tube([s, s + d * long], 0.0068, k, near, sides=6)
        for v in (0.72, 0.92):
            w.part.tube([s + d * long * v, s + d * long * v + e * 0.026], 0.0062, k, near, sides=6)


def scout():
    from pack import Entry

    w = Wear("outfit:scout")
    jerkin(w)
    skirt(w)
    sleeves(w)
    cowl(w)
    hood(w)
    girdle(w)
    baldric(w)
    quiver(w)
    loot(w)
    m = w.part.mark()
    wound(w, [(0.10, 0.175, 0.002), (0.10, 0.12, -0.002), (0.10, 0.070, -0.006)], [0.040, 0.036, 0.040], 3, on_leg, LINEN, 0.2)
    w.part.mirror(m)
    m = w.part.mark()
    wound(w, [ELBOW + [0.15, 0, 0], ELBOW + [0.24, 0, 0], WRIST - [0.01, 0, 0]], [0.043, 0.038, 0.034], 4, on_arm, LINEN, 0.6)
    n = len(w.part.chunks) - m
    w.part.mirror(m)
    del w.part.chunks[m : m + n]
    return Entry("outfit:scout", w.part, ["main", "trim", "skin"], w.bones, w.springs, both=True, kind="monster")


PARTS = ["body", "face:goblin", "face:goblin:shut", "face:goblin:effort", "face:goblin:hurt", "outfit:scout", "outfit:lookout", "outfit:poacher"]
WEARS = {"scout": scout}


def make(name):
    from pack import Entry

    kind, _, rest = name.partition(":")
    if name == "body":
        return body()
    if kind == "face":
        return Entry(name, face_part(rest.partition(":")[2] or None), ["skin"], paint=True, kind="monster")
    import goblinkin

    return {**WEARS, "lookout": goblinkin.lookout, "poacher": goblinkin.poacher}[rest]()
