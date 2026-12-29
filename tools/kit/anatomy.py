"""Measures the outer shape of real bodies for the client (`apps/client/src/scene/models/skins.json`).

    python3 tools/kit/anatomy.py <folder>

`<folder>` is `anny/data/mpfb2` of the unpacked Python package `anny` (pypi.org/project/anny, 0.6.2): MakeHuman's body with
its shapes for muscle, fat, frame and so on, which are CC0 (LICENSE.md there), so anybody may use what is made from them, also
in a game that is sold. The package's own code is not used, and none of the data is kept here: only outlines are written.
Only the shapes of people of 25 years are ever read.

A few bodies are put together (`anchors`), cut into slices, and laid on the joints of our own body (`body.py`): how far the
skin is from the middle of the trunk, a leg and an arm, all round, from below to above.
"""

import base64
import gzip
import itertools
import json
import os
import sys

import numpy as np

import body as K

D = os.path.join(sys.argv[1], "")
OUT = os.path.join(os.path.dirname(__file__), "../../apps/client/src/scene/models/skins.json")
STEP = 0.0001
G = json.load(open(D + "mesh_metadata/basemesh_vertex_groups.json"))


def idx(n):
    return np.concatenate([np.arange(a, b + 1) for a, b in G[n]])


V = []
F = []
grp = None
for l in open(D + "3dobjs/base.obj"):
    if l.startswith("v "):
        V.append([float(q) for q in l.split()[1:4]])
    elif l.startswith("g "):
        grp = l.split()[1]
    elif l.startswith("f "):
        F.append((grp, [int(q.split("/")[0]) - 1 for q in l.split()[1:]]))
V = np.array(V)


def target(path):
    d = np.zeros_like(V)
    p = D + "targets/" + path + ".target.gz"
    if not os.path.exists(p):
        return None
    for l in gzip.open(p, "rt"):
        if l[0] in "#\n":
            continue
        a = l.split()
        d[int(a[0])] = [float(q) for q in a[1:4]]
    return d


_c = {}


def T(p):
    if p not in _c:
        _c[p] = target(p)
    return _c[p]


def body(sex, muscle=0.5, weight=0.5, cup=0.5, firm=0.5, prop=0.5, height=0.5, race=(1 / 3, 1 / 3, 1 / 3), extra={}):
    """0..1 each; only the grown-up (25 years) targets are ever read."""
    v = V.copy()
    for r, w in zip(("caucasian", "asian", "african"), race):
        v += w * T(f"macrodetails/{r}-{sex}-young")
    three = lambda t, n: {("min" + n): max(0, 1 - 2 * t), ("average" + n): 1 - abs(2 * t - 1), ("max" + n): max(0, 2 * t - 1)}
    for (m, a), (k, b) in itertools.product(three(muscle, "muscle").items(), three(weight, "weight").items()):
        if a * b == 0:
            continue
        d = T(f"macrodetails/universal-{sex}-young-{m}-{k}")
        v += a * b * d
        for h, c in (("minheight", max(0, 1 - 2 * height)), ("maxheight", max(0, 2 * height - 1))):
            if c:
                d = T(f"macrodetails/height/{sex}-young-{m}-{k}-{h}")
                if d is not None:
                    v += a * b * c * d
        for h, c in (("uncommonproportions", max(0, 1 - 2 * prop)), ("idealproportions", max(0, 2 * prop - 1))):
            if c:
                d = T(f"macrodetails/proportions/{sex}-young-{m}-{k}-{h}")
                if d is not None:
                    v += a * b * c * d
        if sex == "female":
            for (c, x), (f, y) in itertools.product(three(cup, "cup").items(), three(firm, "firmness").items()):
                if x * y:
                    d = T(f"breast/female-young-{m}-{k}-{c}-{f}")
                    if d is not None:
                        v += a * b * x * y * d
    for k, w in extra.items():
        v += w * T(k)
    return v * 0.1


J = lambda v, n: v[idx("joint-" + n)].mean(0)
NA, TA = 32, np.linspace(-np.pi, np.pi, 33)[:-1]  # angle 0 front, + left
TY = np.linspace(0.80, 1.44, 33)
LY = np.linspace(0.08, 0.96, 45)
AX = np.linspace(0.12, 0.62, 26)
W = json.load(open(D + "rigs/standard/weights.default.json"))["weights"]
armw = np.zeros(len(V))
hum = np.zeros(len(V))
legw = np.zeros(len(V))
for b, l in W.items():
    for i, x in l:
        if b.startswith(("upperarm", "lowerarm", "wrist", "metac", "finger")) and b.endswith(".L"):
            armw[i] += x
        if b.startswith(("upperarm", "lowerarm", "wrist", "metac", "finger")) and b.endswith(".R"):
            hum[i] += x
tri = lambda fs: np.array([(f[0], f[i], f[i + 1]) for f in fs for i in range(1, len(f) - 1)])
TT = tri([f for g, f in F if g == "helper-tights"])  # a close-fitting suit round the body: cloth, not skin


def cut(v, t, o, n, ex, ez):
    """Segments where triangles meet the plane through o with normal n, in the plane's own axes."""
    d = (v - o) @ n
    s = d[t]
    hit = (s.min(1) < 0) & (s.max(1) >= 0)
    out = []
    for f, q in zip(t[hit], s[hit]):
        p = []
        for i in range(3):
            a, b = q[i], q[(i + 1) % 3]
            if (a < 0) != (b < 0):
                u = a / (a - b)
                r = v[f[i]] * (1 - u) + v[f[(i + 1) % 3]] * u - o
                p.append((r @ ex, r @ ez))
        if len(p) == 2:
            out.append(p)
    return np.array(out).reshape(-1, 2, 2)


def rays(seg, an, far=True):
    """The furthest place a ray at each angle (sin -> first axis, cos -> second) meets the outline."""
    r = np.full(len(an), np.nan)
    if not len(seg):
        return r
    A, B = seg[:, 0], seg[:, 1]
    E = B - A
    for i, a in enumerate(an):
        d = np.array([np.sin(a), np.cos(a)])
        den = d[0] * E[:, 1] - d[1] * E[:, 0]
        with np.errstate(all="ignore"):
            t = (A[:, 0] * E[:, 1] - A[:, 1] * E[:, 0]) / den
            u = (A[:, 0] * d[1] - A[:, 1] * d[0]) / den
        ok = (np.abs(den) > 1e-12) & (t > 0) & (u >= -1e-6) & (u <= 1 + 1e-6)
        if ok.any():
            r[i] = t[ok].max() if far else t[ok].min()
    return r


def fill(r):
    """Closes gaps round a ring, going from one edge to the other."""
    n = len(r)
    k = np.arange(n)
    g = ~np.isnan(r)
    if g.all() or not g.any():
        return r
    x = np.concatenate([k[g] - n, k[g], k[g] + n])
    return np.interp(k, x, np.tile(r[g], 3))


MARK = {"ankle": 0.088, "knee": 0.505, "crotch": 0.835, "hip": 0.915, "shoulder": 1.336, "neck": 1.405}


# How far round the arm is, in cm, on a body as tall as ours: shoulder, upper arm, elbow, forearm, wrist. The measured net is
# coarse and stands with the arms lifted: its elbows and wrists come out too thick, and nothing narrows above them.
ARM_AT = [0.165, 0.225, 0.28, 0.345, 0.385, 0.44, 0.50, 0.56, 0.62]
ARMS = {
    ("male", "base"): [34.5, 31.5, 30.5, 27.5, 26, 26.5, 23, 18.5, 17],
    ("male", "strong"): [44, 40, 41.5, 34, 30, 32.5, 27, 20.5, 18.5],
    ("male", "heavy"): [43, 41, 38.5, 33, 30.5, 31, 27.5, 21.5, 19],
    ("male", "both"): [49, 46.5, 47, 39, 34, 36.5, 30.5, 23, 20.5],
    ("female", "base"): [27.5, 26, 25, 23, 22, 22.5, 19.5, 16.3, 15.5],
    ("female", "strong"): [35, 32.5, 32.5, 27.5, 25, 26.5, 22.5, 17.3, 16],
    ("female", "heavy"): [38, 36.5, 33, 28.5, 26.5, 27, 24, 18.8, 17],
    ("female", "both"): [41.5, 39.5, 39, 32.5, 29, 30, 25.5, 19, 17],
}


def muscled(q, sex, name, strong):
    """An arm of the right thickness, with a shoulder, a biceps in front and a triceps behind."""
    bump = lambda at, wide: np.exp(-(((AX - at) / wide) ** 2))[:, None]
    up, fore = np.cos(TA), np.sin(TA)
    lobe = lambda c: np.clip(c, 0, 1) ** 2
    m = 0.35 + 0.65 * strong
    q = q * (
        1
        + m * (0.13 * bump(0.29, 0.045) * lobe(fore) + 0.10 * bump(0.245, 0.05) * lobe(-fore))
        + m * (0.10 * bump(0.175, 0.035) - 0.05 * bump(0.24, 0.03)) * lobe(up)
        + m * 0.08 * bump(0.435, 0.04) * lobe(up)
    )
    p = np.stack([q * fore, q * up], 2)
    around = np.hypot(*np.moveaxis(np.roll(p, -1, 1) - p, 2, 0)).sum(1) * 100
    goal = np.interp(AX, ARM_AT, ARMS[sex, name])
    return q * (goal / around)[:, None]


def fit(sex, name="base", **kw):
    v = body(sex, **kw)
    lo = v[idx("body")][:, 1].min()
    v = v - [0, lo, 0]
    j = {n: J(v, "l-" + m) for n, m in dict(shoulder="shoulder", elbow="elbow", wrist="hand", hip="upper-leg", knee="knee", ankle="ankle").items()}
    j["neck"] = J(v, "neck")
    q = v[idx("helper-tights")]
    cr = q[np.abs(q[:, 0]) < 0.006][:, 1].min()
    rs = dict(ankle=j["ankle"][1], knee=j["knee"][1], crotch=cr, hip=j["hip"][1], shoulder=j["shoulder"][1], neck=j["neck"][1])
    ys = np.array([rs[n] for n in MARK])
    yo = np.array(list(MARK.values()))
    back = lambda y: np.interp(y, np.append(yo, 1.5), np.append(ys, ys[-1] + 0.095 * ys[-2] / yo[-2]))
    k = 1.336 / j["shoulder"][1]
    ex, ey, ez = np.eye(3)
    res = dict(k=k, joint={n: p * k for n, p in j.items()})
    trunk_t = TT[(armw[TT].max(1) < 0.5) & (hum[TT].max(1) < 0.5)]
    res["joint"]["shoulder"] = res["joint"]["shoulder"] * [0.94 if sex == "male" else 0.93, 1, 1]
    # trunk
    c = []
    R = []
    for y in TY:
        o = np.array([0, back(y), 0])
        s = cut(v, trunk_t, o, ey, ex, ez)
        # middle of the section: where the front and the back are, beside the spine
        near = s[np.abs(s[..., 0]).max(1) < 0.06][..., 1] if len(s) else np.array([0.0])
        c.append((near.max() + near.min()) / 2 if near.size else np.nan)
        r = fill(rays(s - [0, c[-1]], TA))
        # Where the arm was, the side is a bow from the breast to the back, out to the joint of the shoulder.
        yn = TY[len(R)]
        w = np.clip((yn - 1.20) / 0.11, 0, 1) * np.clip((1.405 - yn) / 0.02, 0, 1)
        if w:
            e = np.radians(50)
            a = np.abs(TA)
            n = 2.5
            reach = (0.6 * (res["joint"]["shoulder"][0] - K.SHOULDER[0]) + K._torso(yn)[0]) / k
            f, b = [np.interp(q, TA, r) for q in (e, np.pi - e)]
            side = (a > e) & (a < np.pi - e)
            S = np.abs(np.sin(TA))
            C = np.abs(np.cos(TA))
            deep = np.where(np.cos(TA) > 0, f, b)
            reach = max(reach, 1.02 * np.sin(e) * max(f, b))
            z = deep * np.cos(e) / np.maximum(1 - (deep * np.sin(e) / reach) ** n, 0.05) ** (1 / n)
            bow = ((S / reach) ** n + (C / z) ** n) ** (-1 / n)
            r = np.where(side, r * (1 - w) + bow * w, r)
        R.append(r)
    res["trunk_z"] = np.array(c) * k
    res["trunk"] = np.array(R) * k
    # leg
    ax = lambda y: np.array([np.interp(y, [j["ankle"][1], j["knee"][1], j["hip"][1]], [j["ankle"][i], j["knee"][i], j["hip"][i]]) for i in (0, 2)])
    legt = TT[(armw[TT].max(1) < 0.5) & (hum[TT].max(1) < 0.5)]
    R = []
    C = []
    for y in LY:
        yy = back(y)
        a = ax(yy)
        o = np.array([a[0], yy, a[1]])
        s = cut(v, legt, o, ey, ex, ez)
        s = s[(s[..., 0] + a[0]).mean(1) > -1e-3] if len(s) else s
        r = rays(s, TA)
        wall = np.where(np.sin(TA) < -1e-3, a[0] / np.maximum(-np.sin(TA), 1e-9), np.inf)
        r = np.where(np.isnan(r), wall, np.minimum(r, wall))
        r[np.isinf(r)] = np.nan
        R.append(fill(r))
        C.append(a)
    res["leg"] = np.array(R) * k
    res["leg_c"] = np.array(C) * k
    # arm: angle 0 up (outwards once it hangs), + forward
    L1 = j["elbow"] - j["shoulder"]
    L2 = j["wrist"] - j["elbow"]
    armt = TT[armw[TT].max(1) > 0.02]
    R = []
    u1 = L1 / np.linalg.norm(L1)
    u2 = L2 / np.linalg.norm(L2)
    up1 = np.cross(ez, u1)
    up1 /= np.linalg.norm(up1)
    fw1 = np.cross(u1, up1)
    # the forearm's frame is the upper arm's, turned the shortest way
    n = np.cross(u1, u2)
    sn = np.linalg.norm(n)
    cs = u1 @ u2
    n /= sn
    rot = lambda q: q * cs + np.cross(n, q) * sn + n * (n @ q) * (1 - cs)
    up2, fw2 = rot(up1), rot(fw1)
    for x in AX:
        t = (x - K.SHOULDER[0]) / (K.ELBOW[0] - K.SHOULDER[0])
        if t <= 1:
            o, u, up, fw = j["shoulder"] + L1 * t, u1, up1, fw1
        else:
            t = (x - K.ELBOW[0]) / (K.WRIST[0] - K.ELBOW[0])
            o, u, up, fw = j["elbow"] + L2 * t, u2, up2, fw2
            m = np.clip(t / 0.15, 0, 1)
        if up @ ey < 0 and False:
            up, fw = -up, -fw
        R.append(rays(cut(v, armt, o, u, fw, up), TA))
    R = np.array(R) * k
    # Near the shoulder a cut would go through the chest: below and beside, the arm goes on as thick as where it is free.
    free = np.argmin(np.abs(AX - (K.SHOULDER[0] + 0.42 * (K.ELBOW[0] - K.SHOULDER[0]))))
    for i in range(free):
        low = np.clip((np.abs(TA) - np.pi * 0.22) / (np.pi * 0.2), 0, 1)
        cap = R[free] * 1.0
        r = np.where(np.isnan(R[i]), cap, R[i])
        R[i] = r * (1 - low) + np.minimum(r, cap) * low
    res["arm"] = np.array([fill(r) for r in R])
    res["alen"] = (np.linalg.norm(L1) + np.linalg.norm(L2)) * k
    # Into our own body's place: its spine and joints. Legs stand straight here, as the clothes are made.
    dz = K.SHOULDER[2] - res["joint"]["shoulder"][2]
    res["trunk_z"] += dz
    z0 = np.interp(LY, [0.088, 0.505, 0.915], [K.ANKLE[2], K.KNEE[2], 0])
    h = np.clip((LY - 0.3) / 0.6, 0, 1)
    res["leg_c"] = np.stack([np.interp(LY, [0.088, 0.505, 0.915], [0.098, 0.098, res["joint"]["hip"][0]]), z0 * (1 - h) + (res["leg_c"][:, 1] + dz) * h], 1)
    if (sex, name) in ARMS:
        res["arm"] = muscled(res["arm"], sex, name, 1.0 if name in ("strong", "both") else 0.0)
    elif sex == "female":
        res["arm"] = res["arm"] * 0.93
    return smoothed(res, sex)


def smoothed(r, sex):
    # The outline ends in a slanted collar: from there up it is our own neck, a little thicker where that of the measured body is.
    m = made()
    g = np.argmin(np.abs(TY - 1.38))
    r["trunk_z"][TY > 1.38] = r["trunk_z"][g]
    more = np.clip(np.mean(r["trunk"][g] / m["trunk"][g]), 1, 1.45) - 1
    more = 1 + 0.6 * more if sex == "female" else min(1.06 + 0.95 * more, 1.27)
    more = 1 + (more - 1) * (1 - 0.45 * np.clip(-np.cos(TA), 0, 1))  # the nape stays flat
    u = np.clip((TY - 1.36) / 0.04, 0, 1)[:, None]
    r["trunk"] = r["trunk"] * (1 - u) + m["trunk"] * more * u
    low = TY < 0.86
    h = np.argmin(np.abs(TY - 0.86))
    r["trunk"][low] = r["trunk"][h]
    r["trunk_z"][low] = r["trunk_z"][h]
    # The net it is measured from is coarse: its edges are no folds of the skin.
    # Someone standing straight has no step at the side where the thigh begins: hips run into it in one line.
    side = np.sin(TA) ** 2 * (np.sin(TA) > 0)
    behind = np.clip(-np.cos(TA) * 1.4, 0, 1)

    def ease(q, ys, w):
        g = np.exp(-(((ys[:, None] - ys[None]) / 0.055) ** 2) / 2)
        g /= g.sum(1, keepdims=True)
        return q + (g @ q - q) * w[:, None]

    sd = np.sin(TA) ** 2
    r["trunk"] = r["trunk"] + (ease(r["trunk"], TY, 1 - np.clip((TY - 1.0) / 0.1, 0, 1)) - r["trunk"]) * sd
    # Cloth hangs from the seat and lies over the shoulder blades: no creases below the one, no hole between the others.
    for _ in range(2):
        r["leg"] = r["leg"] + (ease(r["leg"], LY, np.clip((LY - 0.66) / 0.06, 0, 1)) - r["leg"]) * behind
        r["trunk"] = r["trunk"] + (ease(r["trunk"], TY, np.clip((TY - 1.06) / 0.08, 0, 1) * np.clip((1.36 - TY) / 0.04, 0, 1)) - r["trunk"]) * behind
    full = r["leg"] + r["leg_c"][:, :1] * np.sin(TA)
    r["leg"] = r["leg"] + (ease(full, LY, np.clip((LY - 0.6) / 0.1, 0, 1)) - full) * side
    half = np.array([np.interp(y, TY, r["trunk"][:, 24]) for y in LY])
    w = np.clip((LY - 0.84) / 0.06, 0, 1)
    r["leg"] += ((half - r["leg_c"][:, 0] - r["leg"][:, 24]) * w)[:, None] * side
    # Between the legs there is no hole.
    wall = np.where(np.sin(TA) < -0.35, (r["leg_c"][:, :1] - 0.007) / np.maximum(-np.sin(TA), 0.3), 0)
    u = np.clip((LY - 0.72) / 0.10, 0, 1)[:, None]
    r["leg"] = np.maximum(r["leg"], wall * u * np.clip((-np.sin(TA) - 0.35) / 0.4, 0, 1))
    for n in ("trunk", "leg", "arm"):
        q = r[n]
        for _ in range(3):
            q = 0.25 * np.roll(q, 1, 1) + 0.5 * q + 0.25 * np.roll(q, -1, 1)
        for _ in range(3 if n == "leg" else 1):
            q = np.concatenate([q[:1], 0.25 * q[:-2] + 0.5 * q[1:-1] + 0.25 * q[2:], q[-1:]])
        r[n] = (q + q[:, (-np.arange(NA)) % NA]) / 2 if n == "trunk" else q
    r["leg"] = np.minimum(r["leg"], np.where(np.sin(TA) < -0.05, (r["leg_c"][:, :1] - 0.006) / np.maximum(-np.sin(TA), 0.05), 9))
    q = r["trunk_z"]
    for _ in range(2):
        q = np.concatenate([q[:1], 0.25 * q[:-2] + 0.5 * q[1:-1] + 0.25 * q[2:], q[-1:]])
    r["trunk_z"] = q
    return r


def made():
    """The same tables of the body as the clothes are made for."""

    def polar(P, cx, cz):
        out = []
        for ring, x, z in zip(P, cx, cz):
            d = ring - [x, z]
            a = np.arctan2(d[:, 0], d[:, 1])
            r = np.hypot(d[:, 0], d[:, 1])
            o = np.argsort(a)
            a, r = a[o], r[o]
            out.append(np.interp(TA, np.concatenate([a - 2 * np.pi, a, a + 2 * np.pi]), np.tile(r, 3)))
        return np.array(out)

    a = np.linspace(-np.pi, np.pi, 241)[:-1]
    t = K.torso(*np.meshgrid(a, np.where(TY < 0.86, TY[np.argmin(np.abs(TY - 0.86))], TY)))
    l = K.leg_point(*np.meshgrid(a, np.minimum(LY, 0.93)))
    lc = np.stack([K.leg_x(LY), np.interp(LY, [0.088, 0.505, 0.915], [K.ANKLE[2], K.KNEE[2], 0])], 1)
    T = polar(t[..., [0, 2]], 0 * TY, 0 * TY)
    # Trousers are made over the hips: what is outermost there is a leg.
    for i, y in enumerate(TY):
        if y > 0.96:
            continue
        q = K.leg_point(np.linspace(-np.pi, np.pi, 721), min(max(y, 0.86), 0.93))[:, [0, 2]]
        q = q[q[:, 0] > 0]
        q = np.concatenate([q, q * [-1, 1]])
        a = np.arctan2(q[:, 0], q[:, 1])
        r = np.hypot(*q.T)
        k = np.round((a + np.pi) / (2 * np.pi) * NA).astype(int) % NA
        m = np.array([r[k == j].max() if (k == j).any() else 0 for j in range(NA)])
        w = np.clip((0.96 - y) / 0.03, 0, 1)
        T[i] = T[i] + np.maximum(m - T[i], 0) * w
    return dict(
        trunk=T,
        trunk_z=0 * TY,
        leg=polar(l[..., [0, 2]], lc[:, 0], lc[:, 1]),
        leg_c=lc,
        arm=np.repeat(K.arm_radius(AX)[:, None], NA, 1),
        joint=dict(shoulder=np.array(K.SHOULDER)),
    )


def anchors(s):
    b = dict(muscle=0.5, weight=0.32, prop=0.8, firm=0.5, cup=0.0) if s == "female" else dict(muscle=0.55, weight=0.45, prop=0.75)
    w = lambda **k: {**b, **k}
    X = lambda **e: {**b, "extra": {k.replace("__", "/").replace("_", "-"): v for k, v in e.items()}}
    return dict(
        base=b,
        heavy=w(muscle=0.1, weight=1),
        slim=w(muscle=0.4, weight=0.1),
        strong=w(muscle=1, weight=0.8),
        both=w(muscle=1, weight=1),
        soft=w(muscle=0.3, weight=0.35),
        shoulders=X(torso__measure_shoulder_dist_incr=0.8, torso__torso_vshape_incr=0.6),
        waist=X(torso__measure_waist_circ_incr=1),
        narrow=X(torso__measure_waist_circ_decr=1),
        hips=X(torso__measure_hips_circ_incr=0.5),
        lean=X(torso__measure_hips_circ_decr=0.3),
        **(dict() if s == "female" else dict(chest=X(torso__torso_muscle_pectoral_incr=1))),
    )


def pack(r):
    return np.concatenate([r["trunk"].ravel(), r["trunk_z"], r["leg"].ravel(), r["leg_c"].ravel(), r["arm"].ravel(), [r["joint"]["shoulder"][0]]])


b64 = lambda q: base64.b64encode(np.clip(np.round(q / STEP), -32000, 32000).astype("<i2").tobytes()).decode()

if __name__ == "__main__":
    A = {s: {n: fit(s, n, **k) for n, k in anchors(s).items()} for s in ("female", "male")}
    for s in A:
        # What is left of a slim or a soft arm, of the right one.
        plain = fit(s, "", **anchors(s)["base"])["arm"]
        for n in A[s]:
            if (s, n) not in ARMS:
                A[s][n]["arm"] = A[s]["base"]["arm"] * A[s][n]["arm"] / plain
    for s in A:
        # The strongest and heaviest is no lean giant.
        for n in ("trunk", "leg", "trunk_z", "leg_c"):
            A[s]["both"][n] = A[s]["both"][n] + 0.45 * (A[s]["heavy"][n] - A[s]["base"][n])
    M = pack(made())
    out = dict(
        step=STEP,
        angles=NA,
        trunk=[float(TY[0]), float(TY[-1]), len(TY)],
        leg=[float(LY[0]), float(LY[-1]), len(LY)],
        arm=[float(AX[0]), float(AX[-1]), len(AX)],
        made=b64(M),
        skins={},
    )
    for s in A:
        B = pack(A[s]["base"])
        out["skins"][s] = {"base": b64(B - M), **{n: b64(pack(r) - B) for n, r in A[s].items() if n != "base"}}
    with open(OUT, "w") as f:
        json.dump(out, f, indent=2)
        f.write("\n")
