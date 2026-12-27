"""The one body every look shares: its bones, its shape, its head and faces."""

import math

import numpy as np

from mesh import TAU, Atlas, Ink, Part, blend, curve, smooth, spline, turn, unit

# --- bones: name -> (parent, place) -----------------------------------------------

SHOULDER = (0.143, 1.336, -0.008)
ELBOW = (0.392, 1.336, -0.012)
WRIST = (0.618, 1.336, -0.004)
HIP = (0.086, 0.915, 0.0)
KNEE = (0.092, 0.505, 0.008)
ANKLE = (0.096, 0.088, -0.018)
TOES = (0.098, 0.02, 0.09)
CHIN = 1.452

FINGERS = {
    "Index": (0.027, 0.071, 0.0),
    "Middle": (0.009, 0.077, 0.002),
    "Ring": (-0.009, 0.071, 0.001),
    "Little": (-0.026, 0.057, -0.002),
}
PALM = 0.082


def skeleton():
    b = {
        "hips": (None, (0, 0.955, 0)),
        "spine": ("hips", (0, 1.03, 0)),
        "chest": ("spine", (0, 1.12, 0)),
        "neck": ("chest", (0, 1.405, -0.018)),
        "head": ("neck", (0, 1.452, -0.012)),
    }
    for side, m in (("left", 1), ("right", -1)):
        at = lambda p: (p[0] * m, p[1], p[2])
        b[side + "Shoulder"] = ("chest", at((0.04, 1.36, -0.01)))
        b[side + "UpperArm"] = (side + "Shoulder", at(SHOULDER))
        b[side + "LowerArm"] = (side + "UpperArm", at(ELBOW))
        b[side + "Hand"] = (side + "LowerArm", at(WRIST))
        for finger, (z, long, y) in FINGERS.items():
            x = WRIST[0] + PALM
            for joint, t, parent in (
                ("Proximal", 0, side + "Hand"),
                ("Intermediate", 0.42, f"{side}{finger}Proximal"),
                ("Distal", 0.72, f"{side}{finger}Intermediate"),
            ):
                b[f"{side}{finger}{joint}"] = (parent, at((x + long * t, WRIST[1] + y, WRIST[2] + z)))
        b[side + "UpperLeg"] = ("hips", at(HIP))
        b[side + "LowerLeg"] = (side + "UpperLeg", at(KNEE))
        b[side + "Foot"] = (side + "LowerLeg", at(ANKLE))
        b[side + "Toes"] = (side + "Foot", at(TOES))
    return b


# --- rings: a cross-section, wider or deeper than round ---------------------------------


def ring(a, half, front, back, n):
    """Points (x, z) of a section at angles `a`: 0 is the front, a quarter turn the left side."""
    s, c = np.sin(a), np.cos(a)
    e = 2 / n
    x = half * np.sign(s) * np.abs(s) ** e
    z = np.where(c > 0, front, back) * np.sign(c) * np.abs(c) ** e
    return x, z


# --- the torso --------------------------------------------------------------------------

_torso = curve(
    [0.84, 0.88, 0.93, 1.0, 1.07, 1.14, 1.22, 1.29, 1.335, 1.365, 1.39, 1.41, 1.44],
    # half width, front, back, squareness
    [
        [0.095, 0.075, 0.085, 2.2],
        [0.150, 0.092, 0.108, 2.3],
        [0.160, 0.096, 0.112, 2.3],
        [0.146, 0.092, 0.096, 2.3],
        [0.128, 0.086, 0.082, 2.3],
        [0.134, 0.095, 0.086, 2.4],
        [0.150, 0.108, 0.098, 2.5],
        [0.156, 0.105, 0.104, 2.5],
        [0.150, 0.090, 0.098, 2.4],
        [0.136, 0.072, 0.088, 2.2],
        [0.094, 0.052, 0.072, 2.0],
        [0.058, 0.040, 0.060, 2.0],
        [0.047, 0.036, 0.056, 2.0],
    ],
)


def torso(a, y, off=0.0):
    """The body's surface at angle a and height y, `off` metres out."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    half, front, back, n = np.moveaxis(_torso(y), -1, 0)
    x, z = ring(a, half + off, front + off, back + off, n)
    return np.stack([x, y, z], -1)


def trunk(p):
    """Hips below the waist, chest above."""
    t = smooth(1.02, 1.2, p[:, 1])
    neck = smooth(1.4, 1.46, p[:, 1])
    return {"hips": 1 - t, "chest": t * (1 - neck), "neck": neck}


def angles(n, lo=-math.pi, hi=math.pi):
    return np.linspace(lo, hi, n)


def shell(part, y, off, patch, uv=(0, 0, 1, 1), cols=37, weights=trunk, span=(-math.pi, math.pi), push=None):
    """Clothing that follows the torso. u 0.5 is the front, v 0 the first height in `y`."""
    y = np.asarray(y, float)
    a = angles(cols, *span)
    off = np.broadcast_to(np.asarray(off, float), y.shape)
    aa, yy = np.meshgrid(a, y)
    oo = np.repeat(off[:, None], cols, 1)
    if push is not None:
        oo = oo + push(aa, yy)
    p = torso(aa, yy, oo)
    centre = np.stack([y * 0, y, y * 0], 1)
    part.grid(p, patch, weights, uv, away=centre)
    return p


def with_legs(x, thigh, shin, soft):
    """Weights for a long skirt: shares that go with the thighs and with the shins, from right to left over `soft`.

    A point follows four bones at most, and hips, two thighs and two shins are five: the weakest would be left out, now
    one and now another, and the cloth tears where that changes. So where a point goes with the shins, each half
    follows its own thigh only, and none in the middle.
    """
    side = smooth(-soft, soft, x)
    both = 1 - smooth(0.0, 0.10, shin)
    left = thigh * (side * both + smooth(0.0, soft, x) * (1 - both))
    right = thigh * ((1 - side) * both + smooth(0.0, -soft, x) * (1 - both))
    return {"hips": np.maximum(1 - left - right - shin, 0), "leftUpperLeg": left, "rightUpperLeg": right, "leftLowerLeg": shin * side, "rightLowerLeg": shin * (1 - side)}


def on_torso(a, y, off=0.0):
    """A place on the torso, and its frame: side, up, out."""
    p = torso(a, y, off)
    e = 1e-3
    side = unit(torso(a + e, y, off) - torso(a - e, y, off))
    up = unit(torso(a, y + e, off) - torso(a, y - e, off))
    out = unit(np.cross(side, up))
    if np.dot(out, [math.sin(a), 0, math.cos(a)]) < 0:
        out = -out
    up = np.cross(out, side)
    return p, np.stack([side, up, out])


# --- arms ----------------------------------------------------------------------------------

ARM_X = [0.1, 0.143, 0.186, 0.246, 0.316, 0.371, 0.391, 0.416, 0.466, 0.536, 0.596, 0.618, 0.636]
ARM_R = [0.046, 0.0475, 0.047, 0.044, 0.0405, 0.037, 0.0365, 0.0385, 0.0395, 0.034, 0.0275, 0.026, 0.026]
arm_radius = curve(ARM_X, ARM_R)
arm_z = curve([0.09, SHOULDER[0], ELBOW[0], WRIST[0], 0.72], [SHOULDER[2], SHOULDER[2], ELBOW[2], WRIST[2], WRIST[2]])


def arm(p):
    x = p[:, 0]
    fore = smooth(ELBOW[0] - 0.035, ELBOW[0] + 0.035, x)
    hand = smooth(WRIST[0] - 0.02, WRIST[0] + 0.015, x)
    return {"leftUpperArm": 1 - fore, "leftLowerArm": fore * (1 - hand), "leftHand": hand}


def sleeve(part, x, off, patch, uv=(0, 0, 1, 1), cols=21, weights=arm, push=None, drop=None, cap=True, run=0.0):
    """A tube round the left arm. u 0.5 is the outer side once the arm hangs; v runs to the hand.

    `run`: how much of v the cap over the joint gets, for a pattern that goes on over the shoulder."""
    x = np.asarray(x, float)
    r = arm_radius(x) + np.broadcast_to(np.asarray(off, float), x.shape)
    a = angles(cols)
    aa, xx = np.meshgrid(a, x)
    rr = np.repeat(r[:, None], cols, 1)
    if push is not None:
        rr = rr + push(aa, xx)
    y = SHOULDER[1] + rr * np.cos(aa)
    if drop is not None:
        y = y - np.asarray(drop)[:, None] * (np.cos(aa) < 0) * -np.cos(aa)
    z = arm_z(x)[:, None] + rr * np.sin(aa)
    p = np.stack([xx, y, z], -1)
    centre = np.stack([x, x * 0 + SHOULDER[1], arm_z(x)], 1)
    v = uv[1] + (run + (1 - run) * (x - x[0]) / (x[-1] - x[0])) * (uv[3] - uv[1])
    if cap:
        # Round over the joint, like a doll's shoulder: it turns inside the torso.
        rows = []
        for t in (0.02, 0.2, 0.42, 0.63, 0.82, 0.94):
            ringed = p[0] * 1.0
            c = centre[0]
            ringed = c + (ringed - c) * math.sin(t * math.pi / 2)
            ringed[:, 0] = c[0] - r[0] * math.cos(t * math.pi / 2) * 0.92
            rows.append(ringed)
        p = np.concatenate([np.stack(rows), p])
        v = np.concatenate([uv[1] + run * (uv[3] - uv[1]) * np.array([0.02, 0.2, 0.42, 0.63, 0.82, 0.94]), v])
        centre = np.vstack([np.repeat(centre[:1], 6, 0), centre])
    part.grid(p, patch, weights, uv, away=centre, vs=v)
    return p


# --- hands ------------------------------------------------------------------------------------


def hand(part, patch, grow=0.0, uv=(0.02, 0.02, 0.98, 0.98)):
    """The left hand, palm down, thumb forward."""
    x0, y0, z0 = WRIST
    t = np.array([-0.012, 0.0, 0.02, 0.045, 0.068, 0.086, 0.094])
    wide = np.array([0.024, 0.0245, 0.031, 0.0385, 0.0395, 0.037, 0.026]) + grow
    thick = np.array([0.0205, 0.0195, 0.0175, 0.0165, 0.0145, 0.0118, 0.007]) + grow
    a = angles(17)
    s, c = np.sin(a), np.cos(a)
    f = lambda w, e: np.sign(w) * np.abs(w) ** e
    p = np.stack(
        [
            np.stack([np.full(17, x0 + ti), y0 + th * f(c, 0.8), z0 + w * f(s, 0.8)], -1)
            for ti, w, th in zip(t, wide, thick)
        ]
    )
    end = np.repeat(p[-1].mean(0)[None, None], 17, 1)
    p = np.concatenate([p, end])
    centre = np.stack([[x0 + ti, y0, z0] for ti in t] + [[x0 + 0.09, y0, z0]])
    part.grid(p, patch, "leftHand", uv, away=centre)
    for name, (z, long, y) in FINGERS.items():
        s = np.linspace(-0.12, 1, 11)
        r = np.interp(s, [-0.12, 0, 0.4, 0.75, 0.93, 1], [0.0085, 0.0098, 0.0088, 0.0076, 0.0058, 0.002]) + grow * 0.8
        if name == "Little":
            r = r * 0.86
        path = np.stack([x0 + PALM + s * long, y0 + y - 0.006 * np.maximum(s, 0) ** 2, z0 + z * (1 + 0.12 * s)], 1)
        base = x0 + PALM

        def w(q, name=name, base=base, long=long):
            u = (q[:, 0] - base) / long
            a1, a2, a3 = smooth(-0.08, 0.1, u), smooth(0.33, 0.5, u), smooth(0.64, 0.8, u)
            return {
                "leftHand": 1 - a1,
                f"left{name}Proximal": a1 * (1 - a2),
                f"left{name}Intermediate": a2 * (1 - a3),
                f"left{name}Distal": a3,
            }

        part.tube(path, r, patch, w, uv, sides=8, up=(0, 1, 0))
    # The thumb, folded a little towards the palm, as round a handle.
    path = spline([[x0 + 0.012, y0 - 0.004, z0 + 0.018], [x0 + 0.04, y0 - 0.012, z0 + 0.044], [x0 + 0.066, y0 - 0.024, z0 + 0.05], [x0 + 0.086, y0 - 0.036, z0 + 0.044]], 10)
    r = np.array([0.012, 0.0145, 0.014, 0.0125, 0.0115, 0.0112, 0.0108, 0.0098, 0.0078, 0.003]) + grow * 0.8
    part.tube(path, r, patch, "leftHand", uv, sides=8, up=(0, 1, 0))


# --- legs -----------------------------------------------------------------------------------------

_leg = curve(
    [0.03, 0.06, 0.088, 0.13, 0.2, 0.3, 0.38, 0.45, 0.505, 0.56, 0.65, 0.76, 0.86, 0.93],
    # radius across, front, back, centre z
    [
        [0.036, 0.04, 0.045, -0.02],
        [0.036, 0.04, 0.045, -0.02],
        [0.034, 0.037, 0.042, -0.02],
        [0.035, 0.036, 0.04, -0.018],
        [0.041, 0.04, 0.048, -0.014],
        [0.051, 0.045, 0.062, -0.01],
        [0.054, 0.047, 0.066, -0.006],
        [0.051, 0.049, 0.057, 0.0],
        [0.052, 0.055, 0.052, 0.004],
        [0.055, 0.057, 0.054, 0.004],
        [0.065, 0.068, 0.066, 0.002],
        [0.076, 0.081, 0.08, 0.0],
        [0.083, 0.09, 0.09, 0.0],
        [0.08, 0.088, 0.092, 0.0],
    ],
)
leg_x = curve([0, ANKLE[1], KNEE[1], HIP[1], 1.0], [ANKLE[0], ANKLE[0], KNEE[0], HIP[0], HIP[0]])


def leg(p):
    y = p[:, 1]
    hip = smooth(0.87, 0.96, y)
    shin = 1 - smooth(KNEE[1] - 0.045, KNEE[1] + 0.045, y)
    foot = 1 - smooth(0.075, 0.125, y)
    return {
        "hips": hip,
        "leftUpperLeg": (1 - hip) * (1 - shin),
        "leftLowerLeg": shin * (1 - foot),
        "leftFoot": shin * foot,
    }


def leg_point(a, y, off=0.0):
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    half, front, back, cz = np.moveaxis(_leg(y), -1, 0)
    x, z = ring(a, half + off, front + off, back + off, 2.1)
    return np.stack([x + leg_x(y), y, z + cz], -1)


def trouser(part, y, off, patch, uv=(0, 0, 1, 1), cols=25, push=None, weights=leg):
    y = np.asarray(y, float)
    aa, yy = np.meshgrid(angles(cols), y)
    oo = np.repeat(np.broadcast_to(np.asarray(off, float), y.shape)[:, None], cols, 1)
    if push is not None:
        oo = oo + push(aa, yy)
    p = leg_point(aa, yy, oo)
    centre = np.stack([leg_x(y), y, _leg(y)[:, 3]], 1)
    part.grid(p, patch, weights, uv, away=centre)
    return p


def on_leg(a, y, off=0.0):
    p = leg_point(a, y, off)
    e = 1e-3
    side = unit(leg_point(a + e, y, off) - leg_point(a - e, y, off))
    up = unit(leg_point(a, y + e, off) - leg_point(a, y - e, off))
    out = unit(np.cross(side, up))
    if np.dot(out, [math.sin(a), 0, math.cos(a)]) < 0:
        out = -out
    return p, np.stack([side, np.cross(out, side), out])


_foot = curve(
    [0.0, 0.012, 0.03, 0.045, 0.06, 0.08, 0.105, 0.135],
    # half width, front, back, squareness
    [
        [0.044, 0.168, 0.052, 2.5],
        [0.048, 0.178, 0.056, 2.5],
        [0.0475, 0.176, 0.057, 2.4],
        [0.045, 0.16, 0.056, 2.3],
        [0.042, 0.125, 0.054, 2.1],
        [0.041, 0.078, 0.052, 2.0],
        [0.041, 0.052, 0.05, 2.0],
        [0.0415, 0.045, 0.047, 2.0],
    ],
)


def boot_point(a, y, off=0.0):
    """Foot below the ankle, leg above, in one surface."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    half, front, back, n = np.moveaxis(_foot(np.clip(y, 0, 0.135)), -1, 0)
    # The toe is narrower than the ball of the foot.
    x, z = ring(a, half + off, front + off, back + off, n)
    x = x * (1 - 0.22 * smooth(0.08, 0.18, z))
    low = np.stack([x + ANKLE[0], y, z - 0.02], -1)
    high = leg_point(a, y, off + 0.004)
    t = smooth(0.1, 0.17, y)[..., None]
    return low * (1 - t) + high * t


def boot(part, top, off, patch, uv=(0, 0, 1, 1), cols=25, push=None, rows=22, weights=leg):
    """v 0 is the top of the boot, 1 the sole."""
    low = np.array([0.0, 0.008, 0.02, 0.032, 0.045, 0.057, 0.07, 0.085, 0.1, 0.12])
    y = np.concatenate([low, np.linspace(0.145, top, max(3, rows - 10))])[::-1]
    aa, yy = np.meshgrid(angles(cols), y)
    oo = np.repeat(np.broadcast_to(np.asarray(off(y) if callable(off) else off, float), y.shape)[:, None], cols, 1)
    if push is not None:
        oo = oo + push(aa, yy)
    p = boot_point(aa, yy, oo)
    p = np.concatenate([p, np.repeat(p[-1].mean(0)[None, None], cols, 1)])
    y2 = np.append(y, 0.003)
    centre = np.stack([leg_x(y2), y2, np.where(y2 < 0.1, 0.03, 0.0)], 1)
    part.grid(p, patch, weights, uv, away=centre)
    return p


# --- the head --------------------------------------------------------------------------------------

_head = curve(
    [0.0, 0.005, 0.014, 0.028, 0.045, 0.065, 0.09, 0.12, 0.15, 0.178, 0.203, 0.222, 0.233, 0.237],
    # half width, front, back, squareness; heights from the chin.
    # Broad cheeks that run down to a small chin, a jaw that climbs towards the ear.
    [
        [0.003, 0.060, -0.052, 2.0],
        [0.0150, 0.0675, -0.036, 2.0],
        [0.0300, 0.0725, -0.012, 2.05],
        [0.0480, 0.0755, 0.016, 2.1],
        [0.0635, 0.0775, 0.042, 2.15],
        [0.0745, 0.0785, 0.068, 2.2],
        [0.0815, 0.0790, 0.090, 2.2],
        [0.0855, 0.0845, 0.102, 2.15],
        [0.0855, 0.0865, 0.104, 2.1],
        [0.0790, 0.0800, 0.097, 2.1],
        [0.0640, 0.0640, 0.080, 2.05],
        [0.0430, 0.0425, 0.055, 2.0],
        [0.0210, 0.0210, 0.028, 2.0],
        [0.001, 0.001, 0.001, 2.0],
    ],
)
HEAD_Z = 0.008
# The rows of points from the lower lip to the bridge of the nose, by the height over the chin: close together where the mouth opens and
# at the tip of the nose, which is a point only if a row runs through it.
MOUTH = [0.0170, 0.0200, 0.0230, 0.0255, 0.0280, 0.0305, 0.0330, 0.0356, 0.0376, 0.0396, 0.0418, 0.0444, 0.0475, 0.0520, 0.0565, 0.0610, 0.0645, 0.0670, 0.0705, 0.0760]


JAW = {"mouth": ("head", (0, CHIN + 0.035, 0.075))}  # a bone that draws the skin back between the lips where a mood opens them


def mouth(p):
    """What lies on the head, and goes back with the opening of the mouth: most in its middle, nothing at its corners."""
    h = p[:, 1] - CHIN
    k = smooth(0.0135, 0.0030, np.abs(p[:, 0])) * smooth(0.0285, 0.0320, h) * smooth(0.0400, 0.0366, h) * (p[:, 2] > 0.04)
    return {"head": 1 - k, "mouth": k}


def head_point(a, h, off=0.0):
    """The head's surface: h is the height from the chin."""
    a, h = np.broadcast_arrays(np.asarray(a, float), np.asarray(h, float))
    half, front, back, n = np.moveaxis(_head(h), -1, 0)
    x, z = ring(a, half + off, front + off, back + off, n)
    low = back < 0
    # Under the chin the ring does not reach behind the middle of the head.
    c = np.cos(a)
    z = np.where(low & (c < 0), -(back) + off * c + 0.004 * c, z)
    z = np.where(low & (c >= 0), -back + (front + back + off) * np.maximum(c, 0) ** (2 / n), z)
    g = lambda x0, h0, sx, sh: np.exp(-(((x - x0) / sx) ** 2) - ((h - h0) / sh) ** 2)
    face = smooth(0.2, 0.7, c) * smooth(0.0, 0.014, h)
    z = z + face * (
        0.0145 * g(0, 0.0655, 0.0058, 0.0075)  # the nose, little more than a point
        + 0.0050 * g(0, 0.079, 0.0055, 0.014)
        + 0.0022 * g(0, 0.040, 0.012, 0.0055)  # the lips
        - 0.0016 * g(0, 0.028, 0.018, 0.006)
        + 0.0035 * g(0, 0.012, 0.014, 0.012)  # the chin
        - 0.0052 * (g(0.038, 0.094, 0.023, 0.016) + g(-0.038, 0.094, 0.023, 0.016))  # the eyes
        + 0.003 * (g(0.050, 0.060, 0.02, 0.014) + g(-0.050, 0.060, 0.02, 0.014))  # the cheeks
    )
    return np.stack([x, h + CHIN, z + HEAD_Z], -1)


def front_of_face(x, h):
    """How far forward the face is at (x, h)."""
    a = np.linspace(-1.5, 1.5, 241)
    x, h = np.broadcast_arrays(np.asarray(x, float), np.asarray(h, float))
    out = np.empty(x.shape)
    for i in np.ndindex(x.shape):
        p = head_point(a, h[i])
        out[i] = np.interp(x[i], p[:, 0], p[:, 2])
    return out


def round_face(p, n, begins=(0.02, 0.05)):
    """Light falls on a face as on an egg: no harsh shadows from the nose and the lids."""
    egg = unit((p - np.array([0, CHIN + 0.115, -0.01])) / np.array([0.088, 0.13, 0.1]) ** 2)
    front = smooth(*begins, p[:, 2])[:, None] * smooth(CHIN - 0.004, CHIN + 0.006, p[:, 1])[:, None]
    return n * (1 - front) + egg * front


def head_part(drawn=False, pate=None, chin=None, jaw=None, net=65):
    """The head and its neck. `drawn`: the neck is a little slimmer in the middle and shows two faint muscles. `pate`: paints a bald head, by the angle and the height over the chin. `chin`: closer rows there, for a small one. `jaw`: paints
    the underside of the chin (`planes.under_chin`). `net`: how many points go round it."""
    part = Part(Atlas(1024, 512))
    skin = part.atlas.patch(1000, 600).fill((0, 200))
    # Warm on the cheeks, the tip of the nose lit, shadow under the jaw.
    h = np.concatenate([chin or [0, 0.003, 0.008, 0.0135], MOUTH, np.linspace(0.0820, 0.203, 21), [0.213, 0.222, 0.229, 0.234, 0.237]])
    aa, hh = np.meshgrid(angles(net), h)
    p = head_point(aa, hh)
    # A head's shape lifts the jaw up to the ear and leaves what lies behind it (`head` in heads.py), hair as well: the
    # skull's lower edge would hang there like a flap. So the skin alone goes on in that line to the nape.
    gone = 1 - smooth(-0.045, -0.020, p[..., 2])
    p[..., 1] += 0.036 * gone * smooth(-0.135, -0.075, p[..., 2]) * smooth(0.085, 0.020, hh)
    # Closed under the chin, where the first ring would leave a small dark hole.
    h = np.concatenate([[0], h])
    p = np.concatenate([np.broadcast_to(p[0, net // 2] if chin else p[0].mean(0), (1, net, 3)), p])
    centre = np.stack([h * 0, h + CHIN, np.interp(h, [0, 0.03, 0.05], [0.055, 0.03, 0.0])], 1)
    if pate:
        rows = np.linspace(1, 0, len(h))
        pate(skin, lambda a, high: (0.5 + np.asarray(a) / 360, np.interp(high, h, rows)))
    dry = jaw(skin, p) if jaw else 1
    lit = (lambda q, n: round_face(q + [0, 0.006, 0], n, (-0.050, -0.030))) if chin else round_face  # the light goes round the tip of a small chin
    part.grid(p, skin, mouth, (0.003, 1, 0.997, 0) if pate else (0, 1, 1, 0), away=centre, normals=lit)
    thin = np.repeat(np.concatenate([[1, 1] if jaw else [0, 0.4], h[2:] * 0 + 1])[:, None], net, 1) * dry
    # A thinner line round the lips, or it would fill the crease between them.
    q = p.reshape(-1, net, 3)
    thin = thin * (1 - 0.5 * smooth(0.030, 0.012, np.abs(q[..., 0])) * (q[..., 2] > 0.05) * smooth(0.012, 0.020, h)[:, None] * smooth(0.054, 0.046, h)[:, None])
    part.chunks[-1][5] = thin.reshape(-1)
    if pate:
        # Without hair the seam at the back shows: both its sides take the light alike.
        n = part.chunks[-1][1].reshape(-1, net, 3)
        n[:, 0] = n[:, -1] = unit(n[:, 0] + n[:, -1])
    neck = part.atlas.patch(300, 200).fill((0, 200))
    # The head's shadow on the neck, with an edge, as it would be drawn: lower in front.
    neck.shade(lambda u, v: 1 - 0.24 * smooth(0.02, -0.02, v - 0.5 - 0.1 * np.cos((u - 0.5) * TAU)))
    y = np.linspace(1.53, 1.37, 9)
    r = np.interp(y, [1.37, 1.4, 1.44, 1.53], [0.062, 0.047, 0.0395, 0.038])
    if drawn:
        # From behind the ears to the pit of the throat, thinner at both ends.
        def muscles(u, v):
            t = np.clip((v - 0.40) / 0.44, 0, 1)
            gap = np.abs(np.abs(u - 0.5) - (0.150 - 0.118 * t**0.8))
            wide = 0.0085 * np.sin(np.pi * np.clip(t, 0.02, 0.98)) ** 0.6
            return 1 - 0.17 * smooth(1.0, 0.55, gap / wide) * (v > 0.40) * (v < 0.84)

        neck.shade(muscles)
        r = np.interp(y, [1.37, 1.4, 1.43, 1.47, 1.53], [0.062, 0.0480, 0.0405, 0.0365, 0.0375])
    a = angles(21)
    g = np.stack([np.stack([ri * np.sin(a), np.full(21, yi), ri * 1.05 * np.cos(a) - 0.016 - 0.012 * (1.5 - yi)], -1) for yi, ri in zip(y, r)])
    part.grid(g, neck, lambda q: {"chest": 1 - smooth(1.39, 1.42, q[:, 1]), "neck": smooth(1.39, 1.42, q[:, 1]) * (1 - smooth(1.44, 1.49, q[:, 1])), "head": smooth(1.44, 1.49, q[:, 1])}, away=np.stack([y * 0, y, y * 0 - 0.017], 1))
    # A little of the chest, for open collars.
    chest = part.atlas.patch(300, 200).fill((0, 200))
    shell(part, np.linspace(1.432, 1.27, 8), -0.002, chest)
    return part


def ears_part(kind, drawn=False, at=(0.0785, CHIN + 0.084, -0.004)):
    part = Part(Atlas(512, 256))
    skin = part.atlas.patch(480, 240).fill((0, 200))
    # From its middle (v 0) to the rim and round behind: the hollow is one flat dark shape, with an edge.
    skin.shade(lambda u, v: 1 - 0.3 * smooth(0.27, 0.23, v) - 0.12 * smooth(0.7, 0.8, v))
    if drawn:
        # The fold inside the rim, and a short one in the hollow.
        from drawn import pen

        if kind == "round":
            pen(skin, [[(0.20, 0.40), (0.45, 0.42), (0.68, 0.41), (0.86, 0.38)], [(0.34, 0.30), (0.50, 0.22), (0.62, 0.30)]], 9, (0.62,) * 3)
        else:
            pen(skin, [[(0.56, 0.36), (0.68, 0.40), (0.82, 0.41), (0.93, 0.38)], [(0.14, 0.36), (0.26, 0.40), (0.40, 0.38)], [(0.62, 0.26), (0.76, 0.20), (0.90, 0.26)]], 8, (0.62,) * 3)
    start = part.mark()
    # An outline in the ear's own plane, thickened: height along y, depth along z.
    if kind == "round":
        rim = [(0.0, -0.022), (0.006, -0.027), (0.0, -0.031), (-0.012, -0.02), (-0.021, 0.004), (-0.021, 0.022), (-0.012, 0.031), (0.0, 0.029), (0.006, 0.015)]
        lean = -0.5
    else:
        # A round lobe, from there a line that swings in and out to the tip; the upper edge is one soft bow.
        under = [(0.002, -0.012), (0.001, -0.024), (-0.007, -0.0305), (-0.017, -0.026), (-0.027, -0.012), (-0.042, 0.003), (-0.062, 0.019), (-0.081, 0.036), (-0.099, 0.058)]
        above = [(-0.099, 0.058), (-0.083, 0.0585), (-0.060, 0.0560), (-0.036, 0.0485), (-0.013, 0.0340), (0.003, 0.0145), (0.002, -0.012)]
        lean = -0.62
    outline = spline([*rim, rim[0]], 25) if kind == "round" else np.concatenate([spline(under, 21)[:-1], spline(above, 20)])
    mid = outline[:-1].mean(0) + (np.array([0.006, 0]) if kind == "round" else np.array([0.014, -0.004]))
    base = np.array(at)
    back = turn((0, 1, 0), lean) @ turn((0, 0, 1), -0.12)
    rows = []
    for grow, deep in ((0.02, 0.002), (0.55, -0.003), (0.82, 0.0035), (1.0, 0.0035), (1.0, -0.0035), (0.6, -0.008), (0.02, -0.01)):
        q = mid + (outline - mid) * grow
        # A long one is thin at its tip, and that turns a little back to the head.
        far = q[:, 0] * 0 if kind == "round" else smooth(-0.030, -0.096, q[:, 0])
        row = np.stack([deep * (1 - 0.75 * far) - 0.010 * far**2, q[:, 1], q[:, 0]], -1) @ back.T + base
        # Its front edge lies in the cheek, or a splinter of it would stand off the face at the lobe.
        row[:, 0] -= 0.010 * smooth(-0.012, 0.003, q[:, 0]) * smooth(-0.010, -0.022, q[:, 1])
        rows.append(row)
    c = base + back @ np.array([-0.001, mid[1], mid[0]])
    part.grid(np.stack(rows), skin, "head", away=c)
    part.mirror(start)
    return part
