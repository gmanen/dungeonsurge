"""Makes the one skin of a bare body, from the neck to the fingers and toes (`skin.npz`, for `mannequin.py`).

    python3 tools/kit/skin.py <folder>

`<folder>` as for `anatomy.py`: MakeHuman's body (CC0), of a man and a woman of 25 years, half of each. It is stood the way our
clothes are made: arms out, legs straight, its joints on ours and its fingers along our finger bones. Arms, legs and breast
get the thickness of the body all clothes are made on, as `skins.json` tells the game how to go on from there; hands and feet stay
as they are. The trunk is as smooth as a tailor's dummy. Which bone pulls how much is MakeHuman's, so it fades over each joint.
"""

import sys

import numpy as np

import anatomy as M
import body as K
from mesh import smooth, unit

OUT = __file__.replace("skin.py", "skin.npz")
FINGERS = ("Index", "Middle", "Ring", "Little")
X = np.eye(3)[0]


def turned(a, b):
    """The shortest turn from direction a to b, as a matrix for rows."""
    a, b = unit(np.asarray(a, float)), unit(np.asarray(b, float))
    v, c = np.cross(a, b), a @ b
    q = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return (np.eye(3) + q + q @ q / (1 + c)).T


def frame(x, z):
    x = unit(x)
    z = unit(z - x * (z @ x))
    return np.stack([x, np.cross(z, x), z])


def about(t):
    return np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])


def posed(sex):
    """All points of one body in our stance, and whose they are: {our bone: share}."""
    v = M.body(sex, **M.anchors(sex)["base"])
    v = v - [0, v[M.idx("body")][:, 1].min(), 0]
    j = lambda n: M.J(v, "l-" + n)
    k = 1.336 / j("shoulder")[1]
    S, E, W, H, N, A = [np.array(q) for q in (K.SHOULDER, K.ELBOW, K.WRIST, K.HIP, K.KNEE, K.ANKLE)]
    bones = {}  # MakeHuman's bone: where its points go, and our bone

    def seg(a, b, to, end, rot, thick=k):
        """Along the bone as long as ours, across it `thick`."""
        d = unit(end - to)
        long = np.linalg.norm(end - to) / np.linalg.norm(b - a)
        return lambda p: (lambda q: to + q * thick + np.outer(q @ d, d) * (long - thick))((p - a) @ rot)

    sh, el, wr = j("shoulder"), j("elbow"), j("hand")
    up = turned(el - sh, E - S)
    low = turned((wr - el) @ up, W - E)
    low = up @ low
    knuckle = [j(f"finger-{n}-1") for n in (2, 3, 4, 5)]
    mine = frame(knuckle[1] - wr, knuckle[0] - knuckle[3])
    hand = mine.T  # its length along x, across the knuckles along z
    # The forearm turns with the hand, by and by.
    roll = low.T @ hand
    t = np.arctan2(roll[1, 2], roll[1, 1])
    bones["upperarm01.L"] = bones["upperarm02.L"] = (seg(sh, el, S, E, up), "leftUpperArm")
    bones["lowerarm01.L"] = (seg(el, wr, E, W, low @ about(0.25 * t)), "leftLowerArm")
    bones["lowerarm02.L"] = (seg(el, wr, E, W, low @ about(0.7 * t)), "leftLowerArm")
    slim = 0.94 * k
    ours = []
    for name in FINGERS:
        z, long, y = K.FINGERS[name]
        ours.append([W + [K.PALM + long * s, y, z * (1 + 0.12 * s)] for s in (0, 0.42, 0.72, 1.0)])
    bones["wrist.L"] = (seg(wr, knuckle[1], W, ours[1][0], hand, slim), "leftHand")
    for i, name in enumerate(FINGERS):
        bones[f"metacarpal{i + 1}.L"] = (seg(wr, knuckle[i], W, ours[i][0], hand @ turned((knuckle[i] - wr) @ hand, ours[i][0] - W), slim), "leftHand")
        for s, part in enumerate(("Proximal", "Intermediate", "Distal")):
            a, b = j(f"finger-{i + 2}-{s + 1}"), j(f"finger-{i + 2}-{s + 2}")
            r = hand @ turned((b - a) @ hand, ours[i][s + 1] - ours[i][s])
            bones[f"finger{i + 2}-{s + 1}.L"] = (seg(a, b, ours[i][s], ours[i][s + 1], r, slim), f"left{name}{part}")
    # The thumb lies a little towards the palm, as round a handle.
    thumb = [W + q for q in ([0.018, -0.006, 0.020], [0.050, -0.016, 0.046], [0.075, -0.026, 0.052], [0.099, -0.036, 0.049])]
    for s in range(3):
        a, b = j(f"finger-1-{s + 1}"), j(f"finger-1-{s + 2}")
        bones[f"finger1-{s + 1}.L"] = (seg(a, b, thumb[s], thumb[s + 1], hand @ turned((b - a) @ hand, thumb[s + 1] - thumb[s]), slim), "leftHand")

    hip, knee, ankle, toe = j("upper-leg"), j("knee"), j("ankle"), j("toe-2-1")
    thigh = turned(knee - hip, N - H)
    bones["upperleg01.L"] = bones["upperleg02.L"] = (seg(hip, knee, H, N, thigh), "leftUpperLeg")
    bones["lowerleg01.L"] = bones["lowerleg02.L"] = (seg(knee, ankle, N, A, turned(ankle - knee, A - N)), "leftLowerLeg")
    d = toe - ankle
    out = np.arctan2(d[0], d[2]) - 0.06
    yaw = np.array([[np.cos(out), 0, np.sin(out)], [0, 1, 0], [-np.sin(out), 0, np.cos(out)]])
    high = K.ANKLE[1] / ankle[1]
    foot = lambda p: ((p - ankle) @ yaw) * [k * 0.97, high, k * 0.94] + A
    bones["foot.L"] = (foot, "leftFoot")
    for a in range(1, 6):
        for b in range(1, 4):
            bones[f"toe{a}-{b}.L"] = (foot, "leftToes")

    # The trunk keeps its place: its heights go to ours.
    ys = [hip[1], j("shoulder")[1], M.J(v, "neck")[1]]
    dz = K.SHOULDER[2] - sh[2] * k
    rest = lambda p: np.stack([p[:, 0] * k, np.interp(p[:, 1], [0, *ys, 3], [0, 0.915, 1.336, 1.405, 1.405 + (3 - ys[2]) * k]), p[:, 2] * k + dz], 1)
    n = len(M.V)
    left = np.zeros((n, 3))
    total = np.zeros(n)
    share = {}
    for b, l in M.W.items():
        i = np.array([q[0] for q in l], int)
        w = np.array([q[1] for q in l], float)
        if b.endswith(".R"):
            continue
        go, our = bones.get(b, (rest, None))
        if our is None:
            our = (
                "neck"
                if b.startswith("neck")
                else "leftShoulder"
                if b.startswith(("clavicle", "shoulder"))
                else "hips"
                if b.startswith(("root", "pelvis", "spine05", "spine04"))
                else "chest"
            )
            if b.startswith("head") or not b.startswith(("neck", "clavicle", "shoulder", "root", "pelvis", "spine", "breast")):
                our = "head"
        left[i] += go(v[i]) * w[:, None]
        total[i] += w
        np.add.at(share.setdefault(our, np.zeros(n)), i, w)
    return left / np.maximum(total, 1e-9)[:, None], total, share


def ringed(tables, name, rows, at, angle):
    """How far the made body's outline is there."""
    t = tables[name]
    i = np.clip((at - rows[0]) / (rows[-1] - rows[0]) * (len(rows) - 1), 0, len(rows) - 1.001)
    a = ((angle / (2 * np.pi) + 0.5) * M.NA) % M.NA
    i0, a0 = i.astype(int), a.astype(int)
    f, g = i - i0, a - a0
    q = lambda r, c: t[r, c % M.NA]
    return (q(i0, a0) * (1 - g) + q(i0, a0 + 1) * g) * (1 - f) + (q(i0 + 1, a0) * (1 - g) + q(i0 + 1, a0 + 1) * g) * f


# From where to where each toe is, from the big one outwards, and how long its nail is.
TOES = ((0.0755, 0.0985, 0.0150), (0.1010, 0.1150, 0.0110), (0.1170, 0.1290, 0.0100), (0.1300, 0.1420, 0.0090), (0.1430, 0.1560, 0.0085))


def raised(p, w, faces):
    """In front the net ends below the chin: from there the neck goes on up, into the head, or one would see into it."""
    from collections import Counter

    open_ = Counter()
    way = {}
    for t in faces:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            open_[min(a, b), max(a, b)] += 1
            way[min(a, b), max(a, b)] = (a, b)
    rim = [way[e] for e, n in open_.items() if n == 1 and all(p[i, 1] > 1.42 and p[i, 2] > -0.02 for i in e) and max(p[i, 0] for i in e) > 1e-4]
    ends = sorted({i for e in rim for i in e})
    for k, top in enumerate((1.462, 1.492)):
        new = p[ends].copy()
        new[:, 1] = np.maximum(new[:, 1] + 0.002, top)
        at = {i: len(p) + j for j, i in enumerate(ends)}
        faces = np.vstack([faces, [t for a, b in rim for t in ((b, a, at[a]), (b, at[a], at[b]))]])
        rim = [(at[a], at[b]) for a, b in rim]
        p, w = np.vstack([p, new]), np.vstack([w, w[ends]])
        ends = [at[i] for i in ends]
    return p, w, faces


def main():
    (p, total, share), (q, _, _) = posed("female"), posed("male")
    p = (p + q) / 2
    quads = [f for g, f in M.F if g == "body"]
    keep = (total > 0.3) & (np.arange(len(p)) < 13380)
    arm = sum(w for b, w in share.items() if b.startswith("left") and any(n in b for n in ("Arm", "Hand", "Index", "Middle", "Ring", "Little")))
    leg = sum(w for b, w in share.items() if b in ("leftUpperLeg", "leftLowerLeg", "leftFoot", "leftToes"))
    made = M.made()
    raw = p.copy()
    # --- as thick as the body the clothes are made on ---
    d = p - np.stack([p[:, 0], np.full(len(p), K.SHOULDER[1]), K.arm_z(np.clip(p[:, 0], 0.1, 0.65))], 1)
    r = np.hypot(d[:, 1], d[:, 2])
    to = K.arm_radius(np.clip(p[:, 0], 0.13, 0.62)) / np.maximum(r, 1e-6)
    onarm = p.copy()
    onarm[:, 1:] += d[:, 1:] * (to - 1)[:, None] * (1 - smooth(0.555, 0.64, p[:, 0]))[:, None]
    lc = np.stack([np.interp(p[:, 1], M.LY, made["leg_c"][:, c]) for c in (0, 1)], 1)
    e = p[:, [0, 2]] - lc
    r = np.hypot(*e.T)
    to = ringed(made, "leg", M.LY, p[:, 1], np.arctan2(*e.T)) / np.maximum(r, 1e-6)
    onleg = p.copy()
    onleg[:, [0, 2]] += e * (to - 1)[:, None] * smooth(0.075, 0.26, p[:, 1])[:, None]
    a = np.arctan2(p[:, 0], p[:, 2] + 0.012 * smooth(1.38, 1.44, p[:, 1]))
    ring = K.torso(a, np.clip(p[:, 1], 0.86, 1.44))
    # Up the neck it narrows to that of the heads, which it covers up to below the jaw.
    y = p[:, 1]
    # At the very top it goes in, under the jaw and the hair.
    slim = 0.0413 * (1 - 0.24 * smooth(1.476, 1.503, y))
    neck = np.stack([slim * np.sin(a), y, slim * 1.05 * np.cos(a) - 0.016 - 0.012 * (1.5 - y)], 1)
    t = smooth(1.395, 1.452, y)[:, None]
    ontrunk = np.stack([ring[:, 0], y, ring[:, 2]], 1) * (1 - t) + neck * t
    u = smooth(0.25, 0.75, arm)[:, None]
    l = smooth(0.3, 0.7, leg)[:, None]
    p = onarm * u + (onleg * l + ontrunk * (1 - l)) * (1 - u)
    # Where the net has no points in the very middle, those beside it go there.
    over = [f for f in quads if raw[f, 0].min() < -0.0005 and raw[f, 0].max() > 0.0005]
    middle = np.abs(raw[:, 0]) < 0.0005
    for f in over:
        middle[[c for c in f if raw[c, 0] > 0]] = True
    p[middle, 0] = 0
    p[middle, 1] = np.where(p[middle, 1] < 0.95, np.maximum(p[middle, 1], 0.825 + 0.1 * np.abs(p[middle, 2])), p[middle, 1])
    # Between breast and arm neither line is right: there the skin is drawn tight between the two.
    side = lambda f: [(f[i], f[(i + 1) % len(f)]) for i in range(len(f))]
    edges = np.unique(np.sort(np.array([s for f in quads for s in side(f)]), 1), axis=0)
    soft = np.maximum(np.clip(4 * arm * (1 - arm) * 1.6, 0, 1) * (p[:, 1] > 1.1), np.clip(4 * leg * (1 - leg) * 1.6, 0, 1) * (p[:, 1] > 0.74) * (p[:, 1] < 1.0))
    soft = np.maximum(soft, 1.0 * middle * (p[:, 1] < 0.92))
    for _ in range(3):
        near = np.zeros((len(p), 1))
        np.maximum.at(near[:, 0], edges[:, 0], soft[edges[:, 1]] * 0.8)
        np.maximum.at(near[:, 0], edges[:, 1], soft[edges[:, 0]] * 0.8)
        soft = np.maximum(soft, near[:, 0])
    deg = np.bincount(edges.ravel(), minlength=len(p))
    low = np.clip((0.94 - p[:, 1]) / 0.05, 0, 1) * smooth(0.075, 0.03, p[:, 0]) * (p[:, 1] > 0.76)
    for turn in range(80):
        soft = np.maximum(soft, low) if turn < 24 else low
        s = np.zeros_like(p)
        np.add.at(s, edges[:, 0], p[edges[:, 1]])
        np.add.at(s, edges[:, 1], p[edges[:, 0]])
        s[middle, 0] = 0
        p = p + (s / np.maximum(deg, 1)[:, None] - p) * (0.5 * soft)[:, None]
    ok = keep & (p[:, 1] < 1.505) & (share["head"] < 0.93 * total) & (raw[:, 0] > -0.0005)
    tris = np.array([(f[0], f[i], f[i + 1]) for f in quads if all(ok[c] for c in f) for i in range(1, len(f) - 1)])
    used = np.unique(tris)
    p[middle, 0] = 0
    names = sorted(share)
    # Points in the middle are pulled by both sides alike.
    share = {b: w / np.maximum(total, 1e-9) for b, w in share.items()}
    w = np.stack([share[b][used] for b in names], 1)
    # Up there it turns with the head just as the neck does that every head brings along.
    q = p[used]
    up = smooth(1.41, 1.45, q[:, 1])[:, None]
    turns = smooth(1.44, 1.49, q[:, 1])
    head = np.zeros_like(w)
    head[:, names.index("head")], head[:, names.index("neck")] = turns, 1 - turns
    w = w * (1 - up) + head * up
    # --- nails: on the back of the last joint ---
    faces = np.searchsorted(used, tris)
    q, w, faces = raised(p[used], w, faces)
    from mesh import weld_normals

    n = weld_normals(q, faces)
    nail = np.zeros(len(q))
    for name in FINGERS:
        z, long, _ = K.FINGERS[name]
        tip = K.WRIST[0] + K.PALM + long
        on = w[:, names.index(f"left{name}Distal")] > 0.6
        nail = np.maximum(nail, on * smooth(tip - 0.0125, tip - 0.0105, q[:, 0]) * smooth(0.55, 0.75, n[:, 1]))
    for lo, hi, long in TOES:
        on = (q[:, 0] > lo) & (q[:, 0] < hi) & (q[:, 1] < 0.05) & (q[:, 2] > 0.09)
        tip = q[on, 2].max()
        side = smooth(0.0, 0.0018, np.minimum(q[:, 0] - lo, hi - q[:, 0]))
        nail = np.maximum(nail, on * side * smooth(tip - long, tip - long + 0.002, q[:, 2]) * smooth(0.45, 0.65, n[:, 1]))
    np.savez_compressed(OUT, points=q.astype("f4"), faces=faces.astype("u2"), weights=np.round(w * 255).astype("u1"), names=names, nail=nail.astype("f4"))
    print(len(q), "points", len(faces), "triangles, of the left half;", names)
    for lo, hi in ((0.6, 1),):
        h = q[q[:, 0] > lo]
        print("hand", h.min(0), h.max(0), len(h))
    f = q[q[:, 1] < 0.12]
    print("foot", f.min(0), f.max(0), len(f))


if __name__ == "__main__":
    main()
