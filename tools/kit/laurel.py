"""The harness of a master of arms, a rare find: worn by the player's own characters.

A smith who thought in leaves. Leaves of bright steel rise from the waist over a breastplate of blued steel, like the cup of a
flower; leaves lie over each other on the shoulders and hang from the belt over a skirt of the player's blue. Every one has a
rib that stands out and an edge of silver. One of those at the hip broke and was joined again with brass.
"""

import math

import numpy as np

import hale
import hide
import legwear
import pleats
import relief
import starter
from body import KNEE, SHOULDER, arm_radius, arm_z, on_torso, torso, trunk
from drawn import tone, under, wedge
from hide import panel
from hunt import SAPPHIRE, SILVER, SILVER_LOW, leaves
from mesh import METALS, curve, smooth, unit, unseen
from outfits import D, weave
from starter import BELT, BLUE_DARK
from vesper import NIGHT, branch

BRIGHT, BRIGHT_LOW, BLUED, BLUED_LOW, BRASS = "#93a1b8", "#66718a", "#4f70ae", "#36497a", "#c9a45c"
METALS.update((BRIGHT, BRIGHT_LOW, BLUED, BLUED_LOW, BRASS))
ROYAL, ROYAL_SHADE = "#3f62a0", (0.66, 0.68, 0.82)
TROUSERS, BOOT, BOOT_DARK, HIDE, HIDE_DARK = "#454354", "#4d3a45", "#392b38", "#6d4a4a", "#553c42"


def ribbed(p, seed, veins=True, dents=2):
    """A leaf of steel: a line cut inside its edge, a rib beaten up from behind, veins to both sides."""
    relief.plated(p, 0.05, seed=seed, dent=dents)
    relief.fluted(p, [[(0.5, 0.98), (0.5, 0.05)]], 0.030, 3.0)
    if veins:
        way = [[(0.5 + m * 0.03, v), (0.5 + m * 0.20, v - 0.075), (0.5 + m * 0.35, v - 0.19)] for v in (0.46, 0.66, 0.86) for m in (-1, 1)]
        relief.engraved(p, way, 5 / p.w, 1.6, 0.58)
    return p


def shape(t, start=0.42, blunt=1.5):
    """How wide a leaf is on its way from its root (0) to its tip (1)."""
    return np.where(t < start, 0.90 + 0.10 * np.sin(math.pi / 2 * t / start), np.clip(1 - ((t - start) / (1 - start)).clip(0, 1) ** blunt, 0, 1) ** 0.72)


def edge(q):
    """Round a leaf from root to tip and back."""
    n = q.shape[1] // 2
    return np.concatenate([q[:-1, 0], q[-1, n : n + 1], q[-2::-1, -1]])


# --- the breast -----------------------------------------------------------------------------------------------------------

LOW = BELT - 0.004


def breast_out(a, y):
    """How far the breastplate stands off the body."""
    a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
    full = np.exp(-((a / 56) ** 2)) * np.exp(-(((y - 1.250) / 0.085) ** 2))
    back = np.exp(-(((180 - np.abs(a)) / 60) ** 2)) * np.exp(-(((y - 1.270) / 0.09) ** 2))
    return 0.026 + 0.020 * full + 0.004 * back + 0.006 * smooth(1.10, 1.02, y) + 0.005 * np.exp(-((a / 7) ** 2)) * smooth(1.03, 1.12, y)


def breast(s):
    p = s.patch(1300, 520, BLUED)
    relief.plated(p, 0.03, seed=9, dent=4)
    # Behind, ridges fan out from the waist to the neck. Before, where the light lies, they would only break it: lines follow the leaves there.
    for c in (0.0, 1.0):
        relief.fluted(p, [[(c + 0.030 * k, 0.70), (c + 0.052 * k, 0.10)] for k in (-3, -2, -1, 1, 2, 3) if 0.01 < c + 0.052 * k < 0.99], 0.0065, 1.4)
    for off in (0.0, 0.035):
        relief.engraved(p, [[(0.5 + m * x, y - off) for x, y in ((0.0, 0.225), (0.030, 0.270), (0.062, 0.40), (0.078, 0.44), (0.105, 0.385), (0.137, 0.37), (0.170, 0.42))] for m in (-1, 1)], 6 / p.w, 1.4, 0.58)
    relief.engraved(p, [[(0, 0.075), (1, 0.075)]], 6 / p.w, 1.4, 0.58)
    p.rect(0, 0, 1, 0.050, BRIGHT)
    hi = lambda a: 1.376 - 0.030 * np.exp(-((a / 26) ** 2)) - 0.050 * np.exp(-(((np.abs(a) - 90) / 34) ** 2)) - 0.010 * np.exp(-(((180 - np.abs(a)) / 40) ** 2))
    out = lambda a, t: breast_out(a, LOW + (hi(a) - LOW) * (1 - t))
    m = len(s.part.chunks)
    q = s.wrap(LOW, hi, out, p, rows=18, cols=81, thick=0.007, lining=s.plain(BLUED_LOW))
    for c in s.part.chunks[m:]:  # what the leaves always cover
        unseen(c, lambda v: v[:, 1] < 1.075)
    unseen(s.part.chunks[m + 1], lambda v: v[:, 1] < 1.300)
    s.part.tube(q[0][:-1], 0.0044, s.plain(SILVER, "metal"), trunk, sides=6, loop=True)


def cup(s):
    """The leaves that rise from the waist: eight, those before and behind the tallest, every other one under its neighbours."""
    silver = s.plain(SILVER, "metal")
    for mid, half, top, off, seed in (
        (100, 27, 1.165, 0.006, 3), (-100, 27, 1.165, 0.006, 4), (50, 26, 1.205, 0.011, 5), (-50, 26, 1.205, 0.011, 6),
        (142, 24, 1.205, 0.011, 7), (-142, 24, 1.205, 0.011, 8), (0, 24, 1.272, 0.017, 9), (180, 24, 1.268, 0.017, 10),
    ):
        u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 13))
        y = LOW + (top - LOW) * t
        a = mid + half * u * shape(t, 0.35)
        turn = (a + 180) % 360 - 180
        q = torso(a * D, y, breast_out(turn, y) + off + 0.007 * (1 - np.abs(u)) * smooth(0.0, 0.25, t) + 0.004 * smooth(0.75, 1, t))
        p = s.patch(300, 520, BRIGHT)
        if mid in (0, 180):
            relief.plated(p, 0.05, seed=seed, dent=2)
            leaves(p, [([(0.5, 0.93), (0.5, 0.55), (0.5, 0.20)], [(k, m, long) for k, long in ((0.08, 0.27), (0.34, 0.26), (0.60, 0.21)) for m in (1, -1)] + [(0.98, 0, 0.17)])], 0.030, 3.0)
        else:
            ribbed(p, seed)
        q = q[::-1]
        m = len(s.part.chunks)
        s.part.sheet(q, 0.006, p, trunk, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(BRIGHT_LOW))
        unseen(s.part.chunks[m + 1], lambda v: v[:, 1] < top - 0.075)
        s.part.tube(edge(q[::-1]), 0.0040, silver, trunk, sides=5)
    at, f = on_torso(0, 1.345, 0.046)
    s.gem(at, f, 0.0155, s.plain(SAPPHIRE, "gem"), silver, trunk)


# --- shoulders and arms ---------------------------------------------------------------------------------------------------


def petal(s, r, turn, half, start, end, steel, seed, lift, follow=60, long=False):
    """One leaf of steel on the shoulder: from the neck outwards, `turn` degrees forwards or back, its tip standing off."""
    u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 13))
    a = (start + (end - start) * t) * D
    phi = (turn * smooth(-0.25, 0.8, t) + half * u * shape(t, 0.40, 1.7)) * D
    q = r * (1 + 0.05 * (1 - np.abs(u)) * smooth(0, 0.3, t) + lift * smooth(0.45, 1.0, t))
    over = np.maximum(a - math.pi / 2, 0)
    a = np.minimum(a, math.pi / 2)
    x, y, z = q * np.sin(a) * np.cos(phi), q * np.cos(a) * np.cos(phi) - r * over, q * np.sin(phi)
    points = s.hang(np.stack([x, y, z], -1) + [0.0, -0.012, 0.0])
    centre = s.hang(np.array([[-0.02, -0.03, 0.0]]))[0]
    p = s.patch(360, 520, steel)
    if long:
        relief.plated(p, 0.05, seed=seed, dent=2)
        leaves(p, [([(0.5, 0.88), (0.5, 0.52), (0.5, 0.14)][::-1], [(k, w, n) for k, n in ((0.08, 0.25), (0.34, 0.25), (0.60, 0.20)) for w in (1, -1)] + [(0.98, 0, 0.16)])], 0.028, 3.2)
    else:
        relief.plated(p, 0.05, seed=seed, dent=2)
        relief.fluted(p, [[(0.5, 0.97), (0.5, 0.05)]], 0.030, 3.0)
        relief.engraved(p, [[(0.5 + m * 0.03, v), (0.5 + m * 0.20, v + 0.075), (0.5 + m * 0.35, v + 0.19)] for v in (0.16, 0.36, 0.56) for m in (-1, 1)], 5 / p.w, 1.6, 0.58)
    bone = s.follower(follow)
    s.part.sheet(points, 0.007, p, bone, away=centre, lining_patch=s.plain(BRIGHT_LOW))
    s.part.tube(edge(points), 0.0044, s.plain(SILVER, "metal"), bone, sides=5)
    return points, centre


def lowered(out, up, ahead):
    q, _, p = np.linalg.svd(np.array([out, up, ahead], float).T)
    return q @ p


# How a follower that goes 60 hundredths of the way lies on the chest, between standing and the guard with a sword: where it
# takes what points outwards, upwards and ahead in the rest pose. The right hand rests on the belt; its shoulder is drawn as a left one.
LEFT = lowered((0.11, -0.99, -0.05), (0.98, 0.10, 0.11), (-0.10, -0.07, 0.98))
RIGHT = lowered((0.34, -0.92, 0.05), (0.85, 0.28, 0.30), (-0.27, -0.08, 0.90))


def buckled(s, edges, centre, turned):
    """A strap before and one behind hold the shoulder's leaf to the breastplate, riveted to both. Each is drawn as it lies
    once the arm hangs, and taken back to the rest pose from there: at rest the leaf stands up beside the neck."""
    arm, joint = s.follower(60), np.asarray(SHOULDER, float)
    strap = s.patch(200, 60, HIDE)
    relief.tooled(strap, SILVER_LOW, 0.14, 12)
    silver = s.plain(SILVER, "metal")
    for q, ahead in edges:
        side = 1 if (q[5, -1][2] > q[5, 0][2]) == ahead else 0
        cols = (-4, -2, -1) if side else (3, 1, 0)
        ups = [unit(q[4, c] - centre) for c in cols]
        on = [joint + turned @ (q[4, c] + u * h - joint) for c, u, h in zip(cols, ups, (0.0075, 0.0095, 0.0210))]
        ups = [turned @ u for u in ups]
        # Straight down from the leaf's edge to the breastplate.
        y = 1.285
        spots = [t if ahead else 180 - t for t in range(12, 46)]
        turn = min(spots, key=lambda t: abs(on_torso(t * D, y, float(breast_out(t, y)))[0][0] - on[2][0] * 0.80))
        b, f = on_torso(turn * D, y, float(breast_out(turn, y)) + 0.003)
        way = np.stack([on[0], on[1], on[2], on[2] * 0.45 + (b + f[1] * 0.024) * 0.55 + unit(ups[2] + f[2]) * 0.024, b + f[1] * 0.024 + f[2] * 0.002, b])
        outs = np.stack([ups[0], ups[1], ups[2], unit(ups[2] + f[2] * 1.5), f[2], f[2]])
        at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(way, axis=0), axis=1))])
        at, k = at / at[-1], np.linspace(0, 1, 17)
        line, out, lip = curve(at, way)(k), curve(at, outs)(k), at[2]
        for _ in range(2):
            line[1:-1] = line[1:-1] * 0.5 + (line[:-2] + line[2:]) * 0.25
            out[1:-1] = out[1:-1] * 0.5 + (out[:-2] + out[2:]) * 0.25
        out = unit(out)
        m = s.part.mark()
        s.band(line, out, 0.027, 0.0045, strap, trunk, whole=True)
        s.knob(b + f[2] * 0.004, f, 0.0062, silver, trunk)
        d = unit(line[2] - line[0])
        s.knob(line[1] + out[1] * 0.004, (unit(np.cross(d, out[1])), d, out[1]), 0.0062, silver, trunk)
        c = int(np.argmin(np.abs(k - (lip + (1 - lip) * 0.60))))
        d = unit(line[c + 1] - line[c - 1])
        s.buckle(line[c] + out[c] * 0.005, (unit(np.cross(d, out[c])), d, out[c]), 0.0160, 0.0125, silver, trunk, 0.0030)
        for chunk in s.part.chunks[m:]:
            v = chunk[0]
            near = k[np.argmin(np.linalg.norm(v[:, None] - line[None], axis=2), axis=1)]
            if len(v) != 6 * len(line):  # metal does not bend
                near[:] = near.mean()
            go = 1 - smooth(lip, lip + (1 - lip) * 0.45, near)
            back = np.linalg.inv(np.eye(3) + (turned - np.eye(3)) * go[:, None, None])
            chunk[0] = joint + np.einsum("nij,nj->ni", back, v - joint)
            chunk[1] = unit(np.einsum("nij,nj->ni", back, chunk[1]))

            def along(p, rest=chunk[0], go=go):
                w = go[np.argmin(np.linalg.norm(p[:, None] - rest[None], axis=2), axis=1)]
                return {**{n: g * (1 - w) for n, g in trunk(p).items()}, arm: w}

            chunk[4] = along


def shoulders(s):
    """Three leaves spread on the left shoulder, which is turned to the enemy, over laps of blued steel; one on the right."""
    for right in (False, True):
        m = s.part.mark()
        lames = ((0.098, 84, 134, 56, 78), (0.112, 46, 104, 62, 70)) if not right else ((0.096, 60, 114, 60, 75),)
        for k, (r, start, end, side, follow) in enumerate(lames):
            p = ribbed(s.patch(460, 230, BLUED), 21 + k + 4 * right, veins=False)
            points, centre = hale.plate(s, p, r, start, end, side, flare=0.07, seed=2.0, follow=follow, edge=SILVER, point=16, grid=(21, 8))
            hale.rivets(s, points, centre, ((5, 3), (5, 17)), r=0.0062, follow=follow)
        r = 0.121 if not right else 0.106
        p = relief.plated(s.patch(520, 360, BLUED), 0.05, seed=31 + right, dent=3)
        hale.plate(s, p, r, -24, 60, 74, flare=0.03, point=8, seed=1.0, follow=60, edge=SILVER, grid=(23, 9))
        if right:
            points, centre = fore, _ = aft, _ = petal(s, r + 0.008, 0, 50, -20, 84, BRIGHT, 33, 0.11)
        else:
            fore, _ = petal(s, r + 0.007, 46, 34, -16, 84, BRIGHT, 34, 0.12)
            aft, _ = petal(s, r + 0.007, -46, 34, -16, 84, BRIGHT, 35, 0.12)
            points, centre = petal(s, r + 0.017, 0, 38, -20, 100, BRIGHT, 36, 0.13, long=True)
        hale.rivets(s, points, centre, ((1, 5),), r=0.0090, follow=60)
        buckled(s, ((fore, True), (aft, False)), centre, RIGHT if right else LEFT)
        legwear.only(s, m, right)


def elbows(s):
    """A leaf bent round each elbow, its rib standing out behind."""
    m = s.part.mark()
    x = 0.398
    at = np.array([x, SHOULDER[1], float(arm_z(np.array(x)))])
    r = float(arm_radius(np.array(x))) + 0.044
    b, k = np.meshgrid(np.linspace(-108, 108, 23), np.linspace(-1, 1, 11))
    half = 0.056 * np.clip(1 - (np.abs(b) / 112) ** 2.0, 0.06, 1) ** 0.7
    rr = r * (1 - 0.20 * k**2) + 0.016 * np.exp(-((b / 24) ** 2)) * (1 - np.abs(k))
    around = (b + 180 - 35) * D + math.pi / 2
    q = at + np.stack([k * half, rr * np.cos(around), rr * np.sin(around)], -1)
    p = relief.plated(s.patch(360, 220, BRIGHT), 0.06, seed=8, dent=2, foot=False)
    relief.fluted(p, [[(0.04, 0.5), (0.5, 0.5), (0.96, 0.5)]], 0.016, 2.6)
    bend = lambda v: {"leftUpperArm": np.full(len(v), 0.5), "leftLowerArm": np.full(len(v), 0.5)}
    s.part.sheet(q, 0.006, p, bend, away=at, lining_patch=s.plain(BRIGHT_LOW))
    s.rim(np.concatenate([q[0], q[1:, -1], q[-1, -2::-1], q[-2:0:-1, 0]]), 0.0036, s.plain(SILVER, "metal"), bend, up=(1, 0, 0))
    b = (np.linspace(100, 260, 11) + 180 - 35) * D + math.pi / 2
    out = np.stack([b * 0, np.cos(b), np.sin(b)], 1)
    s.band(at + out * (r - 0.010), out, 0.017, 0.004, s.plain(HIDE_DARK), bend)
    s.part.mirror(m)


def bracer(p):
    relief.plated(p, 0.04, seed=23, dent=3)
    relief.engraved(p, [[(0, v), (1, v)] for v in (0.13, 0.90)], 4 / p.w, 1.4, 0.6)
    return leaves(p, [([(0.50, 0.86), (0.49, 0.50), (0.50, 0.22)], [(k, w, 0.14) for k in (0.10, 0.45) for w in (1, -1)] + [(0.98, 0, 0.12)])], 0.018, 3.0)


# --- below the belt -------------------------------------------------------------------------------------------------------


def skirt(s, near):
    for k, (lo, hi) in enumerate(((-87, 87), (93, 267))):
        f = s.patch(1000, 440, ROYAL)
        weave(f, 11 + k, 0.010)
        mine = [w for w in hide.FALLS if lo < w[0] < hi]
        at = lambda c, lean, v: (c + lean * v - lo) / (hi - lo)
        tone(f, [*(wedge(at(c, lean, 0), max(0.02, start), at(c, lean, 1) + 0.02, 1.0, 0.075) for c, _, start, _, lean in mine)], ROYAL_SHADE)
        relief.creased(f, [[(at(c, lean, v), v) for v in np.linspace(max(start, 0.03), 0.96, 4)] for c, _, start, _, lean in mine], 10, 1.0, 0.66)
        f.rect(0, 0.80, 1, 1, NIGHT)
        relief.creased(f, [[(0, 0.80), (0.5, 0.80), (1, 0.80)]], 6, 1.2, 0.6)
        n = 12
        branch(f, [(0.01, 0.90), (0.25, 0.885), (0.5, 0.915), (0.75, 0.885), (0.99, 0.90)], [((i + 0.5) / n, w, 0.032) for i in range(n) for w in (1, -1)], 0.0050)
        f.rect(0, 0.965, 1, 1, SILVER_LOW)
        panel(s, near, lo, hi, 0.330, (0.020, 0.028)[k], f, k, mine, BLUE_DARK, thick=0.006)


def hanging(s, near, mid, half, long, off, steel, seed, broken=False):
    """One long leaf of steel that hangs from the belt over the skirt."""
    from body import ring
    from mesh import curve

    u, t = np.meshgrid(np.linspace(-1, 1, 11 if off > 0.035 else 9), np.linspace(0, 1, 13 if off > 0.035 else 10))
    d = long * t
    out = off + 0.150 * d + 0.008 * (1 - np.abs(u)) * smooth(0.02, 0.3, t) + 0.005 * smooth(0.7, 1, t)
    deep = lambda r: curve([0, 0.08, 0.16, 0.6], r)(d) + out
    a = mid + half * u * shape(t, 0.45)
    x, z = ring(a * D, deep([0.140, 0.164, 0.176, 0.182]), deep([0.092, 0.106, 0.114, 0.116]), deep([0.094, 0.116, 0.124, 0.124]), 2.15)
    q = np.stack([x, BELT - d, z], -1)
    p = s.patch(280, 460, steel)
    relief.plated(p, 0.05, seed=seed, dent=2)
    relief.fluted(p, [[(0.5, 0.97), (0.5, 0.05)]], 0.030, 3.0)
    way = [[(0.5 + m * 0.03, v), (0.5 + m * 0.20, v + 0.075), (0.5 + m * 0.35, v + 0.19)] for v in (0.16, 0.36, 0.56) for m in (-1, 1)]
    relief.engraved(p, way, 5 / p.w, 1.6, 0.58)
    if broken:  # joined with three staples of brass
        crack = [(0.03, 0.50), (0.30, 0.56), (0.46, 0.50), (0.70, 0.60), (0.97, 0.55)]
        relief.engraved(p, [crack], 7 / p.w, 2.0, 0.40)
        for (x0, y0), lean in ((crack[0], 0.0), (crack[1], 0.02), (crack[3], -0.02)):
            x0 = max(x0, 0.14)
            p.poly([(x0 - 0.035, y0 - 0.065), (x0 + 0.035, y0 - 0.065), (x0 + 0.035 + lean, y0 + 0.075), (x0 - 0.035 + lean, y0 + 0.075)], BRASS)
            relief.studs(p, [(x0, y0 - 0.045), (x0 + lean, y0 + 0.055)], 0.017, 2.4, BRASS)
    s.part.sheet(q, 0.006, p, near, away=np.stack([t[:, 0] * 0, q[..., 1].mean(1), t[:, 0] * 0], 1), lining_patch=s.plain(BRIGHT_LOW))
    s.part.tube(edge(q), 0.0040, s.plain(SILVER, "metal"), near, sides=5)


def fauld(s, near):
    for m in (1, -1):
        for k, (mid, half, long, off, steel) in enumerate(((52, 17, 0.215, 0.030, BRIGHT), (107, 18, 0.190, 0.030, BLUED), (155, 18, 0.180, 0.035, BLUED), (27, 20, 0.270, 0.040, BLUED), (80, 21, 0.250, 0.040, BRIGHT), (132, 20, 0.215, 0.046, BRIGHT))):
            hanging(s, near, m * mid, half, long, off, steel, 41 + k, broken=m < 0 and k == 4)


def greave(p):
    relief.plated(p, 0.04, seed=33, dent=4)
    p.rect(0, 0.0, 1, 0.07, SILVER)
    relief.engraved(p, [[(0.10, 0.12), (0.17, 0.50), (0.20, 0.95)], [(0.90, 0.12), (0.83, 0.50), (0.80, 0.95)]], 6 / p.w, 1.4, 0.58)
    return relief.engraved(p, [[(0, 0.085), (1, 0.085)]], 5 / p.w, 1.4, 0.58)


def greaves(s):
    """Blued steel round the shin, and down it a long bright leaf with a ridge like a keel."""
    m = len(s.part.chunks)
    hale.shins(s, BLUED, face=greave, cups=False)
    n = (len(s.part.chunks) - m) // 2
    under_leaf = lambda v: (np.abs(np.degrees(np.arctan2(np.abs(v[:, 0]) - hale.leg_x(v[:, 1]), v[:, 2]))) < 30) & (v[:, 1] > 0.17) & (v[:, 1] < 0.42)
    for c in (m, m + n):  # under the leaf, and inside, where the boot is
        unseen(s.part.chunks[c], under_leaf)
        unseen(s.part.chunks[c + 1], lambda v: (v[:, 1] < 0.44) & (v[:, 1] > 0.15))
    k = s.part.mark()
    u, t = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 15))
    y = 0.468 - 0.345 * t
    wide = np.minimum(np.clip(1 - (1 - t / 0.30).clip(0, 1) ** 1.8, 0.0, 1) ** 0.72, np.clip(1 - ((t - 0.30) / 0.70).clip(0, 1) ** 1.6, 0, 1) ** 0.72)
    q = hale.boot_point(u * 62 * wide * D, y, 0.040 + 0.022 * (1 - np.abs(u)) * smooth(0, 0.12, t) * smooth(1.0, 0.8, t) - 0.004 * np.abs(u))
    p = s.patch(300, 700, BRIGHT)
    relief.plated(p, 0.05, seed=35, dent=3)
    relief.engraved(p, [[(0.5 + w * 0.03, v), (0.5 + w * 0.20, v - 0.05), (0.5 + w * 0.36, v - 0.13)] for v in (0.30, 0.45, 0.60, 0.75) for w in (-1, 1)], 5 / p.w, 1.6, 0.58)
    s.part.sheet(q, 0.006, p, hale.leg, away=np.stack([hale.leg_x(y[:, 0]), y[:, 0], y[:, 0] * 0], 1), lining_patch=s.plain(BRIGHT_LOW))
    s.part.tube(np.concatenate([q[:-1, 0], q[-1, 5:6], q[-2:0:-1, -1]]), 0.0042, s.plain(SILVER, "metal"), hale.leg, sides=5)
    s.part.mirror(k)


def knees(s):
    """A leaf over each knee that points up the thigh, a small one standing off to the outside, and the strap behind."""
    m = s.part.mark()
    silver = s.plain(SILVER, "metal")
    half = lambda w: {"leftUpperLeg": np.full(len(w), 0.5), "leftLowerLeg": np.full(len(w), 0.5)}
    c = np.array([KNEE[0], KNEE[1] + 0.012, KNEE[2]])
    u, t = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(0, 1, 12))
    phi = 66 * D * u * shape(t, 0.42, 1.6)
    y = -0.058 + 0.150 * t - 0.012 * (1 - np.abs(u)) * (1 - t)
    r = 0.088 * (0.45 + 0.55 * math.cos(0.45) / np.cos(np.abs(phi) - 0.45)) * (1 - 0.10 * np.abs(2 * t - 0.8) ** 2.4) + 0.010 * (1 - np.abs(u)) * (1 - t) + 0.006 * smooth(0.7, 1, t)
    q = (c + np.stack([r * np.sin(phi), y, r * np.cos(phi) * 1.08], -1))[::-1]
    p = ribbed(s.patch(320, 340, BRIGHT), 31)
    s.part.sheet(q, 0.006, p, half, away=c, lining_patch=s.plain(BRIGHT_LOW))
    s.part.tube(edge(q[::-1]), 0.0038, silver, half, sides=5)
    s.part.tube(q[-1], 0.0038, silver, half, sides=5)
    u, t = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 8))
    phi = (50 + 66 * t) * D
    y = 0.040 * u * shape(t, 0.3, 1.6)
    r = 0.095 + 0.022 * t + 0.006 * (1 - np.abs(u)) * (1 - t)
    q = c + np.stack([r * np.sin(phi), y - 0.012 + 0.030 * t, r * np.cos(phi)], -1)
    p = relief.plated(s.patch(200, 220, BLUED), 0.07, seed=5, dent=1)
    relief.fluted(p, [[(0.5, 0.95), (0.5, 0.05)]], 0.035, 2.6)
    s.part.sheet(q, 0.005, p, half, away=c, lining_patch=s.plain(BLUED_LOW))
    s.part.tube(edge(q), 0.0034, silver, half, sides=5)
    b = np.linspace(62, 298, 15) * D
    way = c + np.stack([0.081 * np.sin(b), b * 0 - 0.02, 0.081 * np.cos(b)], 1)
    s.band(way, unit((way - c) * [1, 0, 1]), 0.020, 0.0045, s.plain(HIDE_DARK), half)
    s.part.mirror(m)


def lower(s):
    top = 0.440
    legwear.tucked(s, TROUSERS, top, loose=0.15, bulge=0.2, thread="#6c6a80")
    for c in s.part.chunks:  # the seat, which the skirt always covers: it would come through when somebody sits
        unseen(c, lambda v: (np.abs(v[:, 0]) < 0.075) & (v[:, 2] < -0.02) & (v[:, 1] > 0.89))
    legwear.each(s, legwear.footwear, BOOT, top, off=0.008, sole="#241b1c", heel=0.022, cap=BRIGHT, counter=BOOT_DARK, flare=0.004, peak=0.010, thread="#a5835c")
    greaves(s)
    knees(s)


def collar(s):
    """A gorget: steel that comes to a point on the breast, over a collar of wool."""
    w = s.patch(420, 90, NIGHT)
    weave(w, 31, 0.012)
    s.collar(w, lo=1.360, hi=1.446, r0=0.083, r1=0.073, gap=9, thick=0.006, lining=s.plain(BLUE_DARK))
    g = relief.plated(s.patch(460, 110, BRIGHT), 0.05, seed=3, dent=1)
    relief.engraved(g, [[(0.02, 0.24), (0.5, 0.24), (0.98, 0.24)]], 5 / g.w, 1.4, 0.58)
    q = s.collar(g, lo=1.356, hi=1.428, r0=0.099, r1=0.090, gap=22, thick=0.006, flare=0.006, lining=s.plain(BLUED_LOW))
    s.part.tube(np.concatenate([q[:0:-1, 0], q[0], q[1:, -1]]), 0.0040, s.plain(SILVER, "metal"), lambda v: {"chest": 1 - 0.6 * smooth(1.40, 1.45, v[:, 1]), "neck": 0.6 * smooth(1.40, 1.45, v[:, 1])}, sides=5)
    u = s.patch(300, 60, BLUE_DARK)
    s.wrap(1.340, lambda a: 1.414 - 0.050 * np.exp(-((a / 16) ** 2)), 0.007, u, rows=6, cols=49)


def belt(s):
    b = s.patch(900, 90, HIDE)
    weave(b, 3, 0.02)
    relief.tooled(b, SILVER_LOW, 0.12, 80)
    s.belt(BELT, 0.050, 0.008, 0.054, b)
    silver = s.plain(SILVER, "metal")
    at, f = on_torso(0, BELT, 0.064)
    s.buckle(at, f, 0.024, 0.027, silver, trunk, 0.0050)
    s.low = "hips"
    s.pouch(-62, BELT - 0.050, 0.085, (0.036, 0.042, 0.022), s.plain(HIDE_DARK), silver, tilt=0.06)


STRAP = (HIDE, HIDE_DARK, SILVER, SILVER_LOW)  # hide, keepers, metal, thread


def under_strap(s):
    """What the strap of a shield lies on."""
    breast(s)
    cup(s)
    collar(s)
    belt(s)


def outfit(s):
    near = s.hinges(BELT, 0.085, 0.10, -0.10, 78)
    lower(s)
    m = len(s.part.chunks)
    hide.sleeves(s)
    for c in s.part.chunks[m:]:  # under the bracer and the shoulder
        unseen(c, lambda v: (np.abs(np.abs(v[:, 0]) - 0.525) < 0.055) | (np.abs(v[:, 0]) < 0.172))
    skirt(s, near)
    fauld(s, near)
    breast(s)
    cup(s)
    shoulders(s)
    elbows(s)
    hale.forearms(s, BRIGHT, SILVER, face=bracer)
    collar(s)
    belt(s)
    starter.frog(s)
    for c in s.part.chunks:  # without the points of what was left out
        kept, corners = np.unique(c[3], return_inverse=True)
        c[5] = c[5][kept] if np.ndim(c[5]) else c[5]
        c[0], c[1], c[2], c[3] = c[0][kept], c[1][kept], (c[2][0], c[2][1][kept]), corners.reshape(-1, 3)
